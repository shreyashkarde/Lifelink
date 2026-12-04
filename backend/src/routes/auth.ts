import { Router, Response } from 'express';
import crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { Role, AmbulanceType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { authenticate, AuthRequest, normalizeRole, USER_RELATIONS_INCLUDE } from '../middleware/auth';
import { rateLimiter } from '../middleware/rateLimiter';
import { verifyTOTP } from '../utils/totp';
import prisma from '../db';
import {
  generateTokens,
  verifyAndRotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserTokens,
  getUserActiveSessions,
  revokeOtherUserTokens,
} from '../services/tokenService';
import { logSecurityEvent } from '../utils/securityLogger';
import { dispatchNotification } from '../services/notificationService';
import { normalizeIndianPhone, normalizeTrustedContactPhone } from '../utils/phoneUtils';
import {
  sendPhoneOTP,
  verifyPhoneOTP,
  requestOtp,
  verifyOtp,
  normalizeOtpIdentifier,
  OTP_CONFIG,
  OtpChannel,
  OtpPurpose,
} from '../utils/otpService';
import { evaluateDriverDispatchEligibility } from '../services/dispatchEligibility';
import { isLocalDevDemoDriverAccount } from '../services/dispatchEngine';
import { executeUserAccountDeletion } from '../services/accountDeletionService';
import { VerificationState } from '@prisma/client';

const router = Router();

function sanitizeAuthUser<T extends { passwordHash?: unknown; role?: unknown }>(user: T) {
  const { passwordHash: _, ...rest } = user;
  return {
    ...rest,
    role: normalizeRole(String(user.role || '')),
  };
}

const JWT_SECRET =
  process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'lifelink_jwt_secret_key_2026_super_secure');
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const SUPER_ADMIN_TOTP_SECRET =
  process.env.SUPER_ADMIN_TOTP_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'SUPERADMINSECRET123');

const oauthClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

// Failed login attempt tracking (throttles repeated brute force attempts)
interface FailedAttemptRecord {
  count: number;
  lockedUntil?: number;
}
const failedLoginTracker = new Map<string, FailedAttemptRecord>();

// Cleanup failed tracker entries after 30 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of failedLoginTracker.entries()) {
    if (record.lockedUntil && now > record.lockedUntil) {
      failedLoginTracker.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

// Helper to set refresh token in secure httpOnly cookie
function setRefreshTokenCookie(res: Response, token: string) {
  res.cookie('lifelink_refresh_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: '/',
  });
}

async function getPendingHospitalRegistrationMessage(email: string): Promise<string | null> {
  try {
    const reg = await prisma.hospitalRegistration.findUnique({ where: { email } });
    if (!reg) return null;
    if (reg.status === 'PENDING') {
      return `Hospital registration for "${reg.hospitalName}" is pending Super Administrator approval. You can log in once approved.`;
    }
    if (reg.status === 'REJECTED') {
      return `Hospital registration for "${reg.hospitalName}" was rejected${reg.rejectionReason ? `: ${reg.rejectionReason}` : '.'}`;
    }
  } catch {
    // Ignore lookup failure
  }
  return null;
}

// -----------------------------------------------------------------------------
// 1. PUBLIC REGISTRATION (Patient Accounts Only)
// -----------------------------------------------------------------------------
router.post('/register', rateLimiter(5, 60 * 1000), async (req, res) => {
  const {
    name,
    email,
    password,
    confirmPassword,
    phone,
    role,
    acceptedTerms,
    // Patient Profile details
    bloodGroup,
    allergies,
    emergencyContactName,
    emergencyContactPhone,
    medicalNotes,
  } = req.body;

  // 1. Input presence validation
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ status: 'fail', message: 'Full name is required (minimum 2 characters).' });
  }

  if (!email || typeof email !== 'string') {
    return res.status(400).json({ status: 'fail', message: 'Valid email address is required.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(normalizedEmail)) {
    return res.status(400).json({ status: 'fail', message: 'Invalid email address format.' });
  }

  // 2. Password policy validation (Minimum 12 characters)
  if (!password || typeof password !== 'string' || password.length < 12) {
    return res.status(400).json({
      status: 'fail',
      message: 'Password must be at least 12 characters long.',
    });
  }

  if (confirmPassword !== undefined && password !== confirmPassword) {
    return res.status(400).json({ status: 'fail', message: 'Password confirmation does not match.' });
  }

  // Phone number normalization (+91 standard E.164 or international +... E.164)
  let normalizedPhone: string | null = null;
  if (phone && typeof phone === 'string' && phone.trim().length > 0) {
    const phoneRes = normalizeTrustedContactPhone(phone);
    if (!phoneRes.isValid) {
      return res.status(400).json({ status: 'fail', message: phoneRes.error });
    }
    normalizedPhone = phoneRes.normalized!;
  }

  // 3. Accepted terms acknowledgement
  if (acceptedTerms === false) {
    return res.status(400).json({ status: 'fail', message: 'You must acknowledge and accept the terms of service.' });
  }

  // 4. PUBLIC REGISTRATION SECURITY: Only PATIENT accounts are permitted for public signup
  if (role && normalizeRole(String(role)) !== Role.PATIENT) {
    await logSecurityEvent('PRIVILEGE_ESCALATION_ATTEMPT', undefined, {
      attemptedRole: role,
      email: normalizedEmail,
      ip: req.ip,
    });
    return res.status(400).json({
      status: 'fail',
      message: 'Public registration is restricted to PATIENT accounts only. Administrative and driver accounts must be provisioned.',
    });
  }

  try {
    // 5. Unique email & phone check (recover/sign-in existing PATIENT if credentials match)
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: USER_RELATIONS_INCLUDE,
    });
    if (existingUser) {
      const canRecoverExisting =
        normalizeRole(String(existingUser.role)) === Role.PATIENT &&
        existingUser.isActive &&
        !existingUser.isSuspended &&
        existingUser.passwordHash &&
        existingUser.passwordHash !== 'SUPABASE_MANAGED_AUTH' &&
        bcrypt.compareSync(password, existingUser.passwordHash);

      if (canRecoverExisting) {
        if (!existingUser.patientProfile) {
          await prisma.patientProfile.upsert({
            where: { userId: existingUser.id },
            create: {
              userId: existingUser.id,
              bloodGroup: bloodGroup || 'UNKNOWN',
              bloodGroupProvenance: bloodGroup && bloodGroup !== 'UNKNOWN' ? 'PATIENT_REPORTED' : 'UNKNOWN',
              allergies: allergies || '',
              allergiesProvenance: 'PATIENT_REPORTED',
              emergencyContactName: emergencyContactName || 'Emergency Contact',
              emergencyContactPhone: emergencyContactPhone || existingUser.phone || normalizedPhone || '',
              medicalNotes: medicalNotes || '',
            },
            update: {},
          });
        }

        const recoveredUser = await prisma.user.findUnique({
          where: { id: existingUser.id },
          include: USER_RELATIONS_INCLUDE,
        });
        const activeUser = recoveredUser || existingUser;
        const { accessToken, refreshToken } = generateTokens({
          id: activeUser.id,
          email: activeUser.email,
          role: activeUser.role,
          name: activeUser.name,
        });
        setRefreshTokenCookie(res, refreshToken);
        await logSecurityEvent('USER_REGISTRATION_RECOVERED_LOGIN', activeUser.id, {
          role: activeUser.role,
          email: normalizedEmail,
          ip: req.ip,
        });
        const safeUser = sanitizeAuthUser(activeUser);
        return res.status(200).json({
          status: 'success',
          recovered: true,
          token: accessToken,
          user: safeUser,
        });
      }

      await logSecurityEvent('REGISTRATION_DUPLICATE_ATTEMPT', existingUser.id, {
        email: normalizedEmail,
        ip: req.ip,
      });
      return res.status(409).json({
        status: 'fail',
        message: 'An account with this email address already exists. Please sign in with your password or email verification code.',
      });
    }
    if (normalizedPhone) {
      const existingPhoneUser = await prisma.user.findFirst({ where: { phone: normalizedPhone } });
      if (existingPhoneUser) {
        return res.status(400).json({ status: 'fail', message: 'An account with this phone number already exists.' });
      }
    }

    // 6. Secure password hashing with bcrypt (cost factor 12)
    const salt = bcrypt.genSaltSync(12);
    const passwordHash = bcrypt.hashSync(password, salt);

    // 7. Create user and patient profile atomically
    const newUser = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          name: name.trim(),
          phone: normalizedPhone,
          isPhoneVerified: false, // Never claim verified without OTP verification
          role: Role.PATIENT,
        },
      });

      await tx.patientProfile.create({
        data: {
          userId: created.id,
          bloodGroup: bloodGroup || 'UNKNOWN',
          bloodGroupProvenance: bloodGroup && bloodGroup !== 'UNKNOWN' ? 'PATIENT_REPORTED' : 'UNKNOWN',
          allergies: allergies || '',
          allergiesProvenance: allergies ? 'PATIENT_REPORTED' : 'PATIENT_REPORTED',
          emergencyContactName: emergencyContactName || 'Emergency Contact',
          emergencyContactPhone: emergencyContactPhone || normalizedPhone || '',
          medicalNotes: medicalNotes || '',
        },
      });

      return created;
    });

    const freshUser = await prisma.user.findUnique({
      where: { id: newUser.id },
      include: { patientProfile: true },
    });

    if (!freshUser) {
      return res.status(500).json({ status: 'error', message: 'User registration failed.' });
    }

    // 8. Generate session tokens & cookie
    const { accessToken, refreshToken } = generateTokens({
      id: freshUser.id,
      email: freshUser.email,
      role: freshUser.role,
      name: freshUser.name,
    });

    setRefreshTokenCookie(res, refreshToken);

    await logSecurityEvent('USER_REGISTERED', freshUser.id, {
      role: freshUser.role,
      email: normalizedEmail,
      ip: req.ip,
    });

    const { passwordHash: _, ...safeUser } = freshUser;
    return res.status(201).json({
      status: 'success',
      token: accessToken,
      user: safeUser,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Internal server error' });
  }
});

// -----------------------------------------------------------------------------
// 2. UNIFIED USER LOGIN
// -----------------------------------------------------------------------------
router.post('/login', rateLimiter(10, 60 * 1000), async (req, res) => {
  const { email, phone, password } = req.body;
  const rawIdentifier = (email || phone || '').trim();

  if (!rawIdentifier || !password || typeof password !== 'string') {
    return res.status(400).json({ status: 'fail', message: 'Email or phone and password are required.' });
  }

  let userWhere: any;
  let normalizedIdentifier: string;

  if (rawIdentifier.includes('@')) {
    normalizedIdentifier = rawIdentifier.toLowerCase();
    userWhere = { email: normalizedIdentifier };
  } else {
    const phoneRes = normalizeTrustedContactPhone(rawIdentifier);
    if (!phoneRes.isValid) {
      return res.status(400).json({ status: 'fail', message: phoneRes.error });
    }
    normalizedIdentifier = phoneRes.normalized!;
    userWhere = { phone: normalizedIdentifier };
  }

  const clientKey = `${req.ip}:${normalizedIdentifier}`;
  const now = Date.now();

  // Check temporary failed login throttling
  const attempt = failedLoginTracker.get(clientKey);
  if (attempt && attempt.lockedUntil && now < attempt.lockedUntil) {
    const remainingMins = Math.ceil((attempt.lockedUntil - now) / 60000);
    return res.status(429).json({
      status: 'fail',
      message: `Too many failed login attempts. Please wait ${remainingMins} minute(s) before trying again.`,
    });
  }

  try {
    const user = await prisma.user.findUnique({
      where: userWhere,
      include: USER_RELATIONS_INCLUDE,
    });

    if (!user) {
      // Check if an unapproved hospital registration exists for this email
      if (rawIdentifier.includes('@')) {
        const regMsg = await getPendingHospitalRegistrationMessage(normalizedIdentifier);
        if (regMsg) {
          return res.status(403).json({ status: 'fail', message: regMsg });
        }
      }

      // Record failed attempt
      const current = attempt ? attempt.count + 1 : 1;
      const lockedUntil = current >= 5 ? now + 15 * 60 * 1000 : undefined;
      failedLoginTracker.set(clientKey, { count: current, lockedUntil });

      await logSecurityEvent('LOGIN_FAILED_UNKNOWN_USER', undefined, { identifier: normalizedIdentifier, ip: req.ip });
      return res.status(401).json({ status: 'fail', message: 'Invalid email or password.' });
    }

    if (normalizeRole(String(user.role)) === Role.SUPER_ADMIN) {
      return res.status(403).json({
        status: 'fail',
        message: 'Super Administrator accounts must sign in via the /super-admin/login portal with 2FA TOTP verification.',
      });
    }

    if (user.isSuspended) {
      await logSecurityEvent('LOGIN_SUSPENDED_USER', user.id, { identifier: normalizedIdentifier, ip: req.ip });
      return res.status(403).json({
        status: 'fail',
        message: 'Your account has been suspended. Please contact an administrator.',
      });
    }

    if (!user.isActive) {
      await logSecurityEvent('LOGIN_DEACTIVATED_USER', user.id, { identifier: normalizedIdentifier, ip: req.ip });
      return res.status(403).json({
        status: 'fail',
        message: 'Your account has been deactivated. Please contact an administrator.',
      });
    }

    const isValidPassword = bcrypt.compareSync(password, user.passwordHash);
    if (!isValidPassword) {
      const current = attempt ? attempt.count + 1 : 1;
      const lockedUntil = current >= 5 ? now + 15 * 60 * 1000 : undefined;
      failedLoginTracker.set(clientKey, { count: current, lockedUntil });

      await logSecurityEvent('LOGIN_FAILED_BAD_PASSWORD', user.id, { identifier: normalizedIdentifier, ip: req.ip });
      return res.status(401).json({ status: 'fail', message: 'Invalid email or password.' });
    }

    // Reset failed counter on successful authentication
    failedLoginTracker.delete(clientKey);

    const canonicalRole = normalizeRole(String(user.role));
    const { accessToken, refreshToken } = generateTokens({
      id: user.id,
      email: user.email,
      role: canonicalRole,
      name: user.name,
    });

    setRefreshTokenCookie(res, refreshToken);

    await logSecurityEvent('LOGIN_SUCCESS', user.id, { role: canonicalRole, identifier: normalizedIdentifier, ip: req.ip });

    const safeUser = sanitizeAuthUser(user);
    return res.status(200).json({
      status: 'success',
      token: accessToken,
      accessToken,
      refreshToken,
      tokens: { accessToken, refreshToken },
      user: safeUser,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
});

// -----------------------------------------------------------------------------
// 2B. GOOGLE OAUTH IDENTITY GATEWAY (Module I3 & I4)
// -----------------------------------------------------------------------------
router.post('/google', rateLimiter(10, 60 * 1000), async (req, res) => {
  const { credential, idToken } = req.body;
  const tokenToVerify = credential || idToken;

  if (!tokenToVerify) {
    return res.status(400).json({
      status: 'fail',
      code: 'MISSING_GOOGLE_CREDENTIAL',
      message: 'Google ID token or credential is required.',
    });
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return res.status(400).json({
      status: 'fail',
      code: 'GOOGLE_OAUTH_NOT_CONFIGURED',
      message: 'Google OAuth Client ID is not configured on the backend server. Please configure GOOGLE_CLIENT_ID in backend/.env.',
      instructions: [
        'Navigate to Google Cloud Console (https://console.cloud.google.com/) -> APIs & Services -> Credentials',
        'Create an OAuth 2.0 Client ID for Web application',
        'Configure authorized JavaScript origins (e.g. http://localhost:5173)',
        'Define GOOGLE_CLIENT_ID in backend/.env and VITE_GOOGLE_CLIENT_ID in frontend/.env',
      ],
      setupGuide: {
        step1: 'Navigate to Google Cloud Console (https://console.cloud.google.com/) -> APIs & Services -> Credentials',
        step2: 'Create an OAuth 2.0 Client ID for Web application',
        step3: 'Configure authorized JavaScript origins (e.g. http://localhost:5173)',
        step4: 'Define GOOGLE_CLIENT_ID in backend/.env and VITE_GOOGLE_CLIENT_ID in frontend/.env',
      },
    });
  }

  try {
    const client = new OAuth2Client(clientId);
    const ticket = await client.verifyIdToken({
      idToken: tokenToVerify,
      audience: clientId,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      return res.status(401).json({
        status: 'fail',
        code: 'INVALID_GOOGLE_TOKEN',
        message: 'Could not verify Google identity or extract email from token.',
      });
    }

    const email = payload.email.toLowerCase().trim();
    const name = payload.name || payload.given_name || 'Google User';

    let user = await prisma.user.findUnique({
      where: { email },
      include: { patientProfile: true },
    });

    if (user) {
      if (user.isSuspended) {
        return res.status(403).json({
          status: 'fail',
          code: 'ACCOUNT_SUSPENDED',
          message: 'Your account has been administratively suspended.',
        });
      }
      if (!user.isActive) {
        return res.status(403).json({
          status: 'fail',
          code: 'ACCOUNT_DEACTIVATED',
          message: 'Your account has been deactivated.',
        });
      }
    } else {
      // Safe auto-provisioning for public Google OAuth: strictly PATIENT role only (mitigate privilege escalation)
      const randomPassword = crypto.randomUUID();
      const salt = bcrypt.genSaltSync(10);
      const passwordHash = bcrypt.hashSync(randomPassword, salt);

      user = await prisma.user.create({
        data: {
          email,
          name,
          passwordHash,
          role: Role.PATIENT,
          isActive: true,
          isPhoneVerified: false,
        },
        include: { patientProfile: true },
      });

      await prisma.patientProfile.create({
        data: {
          userId: user.id,
          bloodGroup: 'UNKNOWN',
          emergencyContactName: 'Primary Emergency Contact',
          emergencyContactPhone: '',
        },
      });
    }

    const { accessToken, refreshToken } = generateTokens({
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });

    setRefreshTokenCookie(res, refreshToken);

    await logSecurityEvent('GOOGLE_LOGIN_SUCCESS', user.id, { email });

    const safeUser = sanitizeAuthUser(user);
    return res.status(200).json({
      status: 'success',
      token: accessToken,
      user: safeUser,
    });
  } catch (err: any) {
    return res.status(401).json({
      status: 'fail',
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'Google authentication failed: ' + (err.message || 'Invalid token'),
    });
  }
});

// -----------------------------------------------------------------------------
// 2C. SUPABASE IDENTITY & PROFILE SYNCHRONIZATION GATEWAY
// -----------------------------------------------------------------------------
router.post('/supabase/sync', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) {
    return res.status(401).json({ status: 'fail', message: 'Authentication required' });
  }

  const {
    name,
    phone,
    bloodGroup,
    allergies,
    emergencyContactName,
    emergencyContactPhone,
    medicalNotes,
  } = req.body || {};

  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: USER_RELATIONS_INCLUDE,
    });

    if (!user) {
      return res.status(404).json({ status: 'fail', message: 'User record not found.' });
    }

    // Safely persist supplied phone or name without clobbering existing verified fields
    const userUpdates: any = {};
    if (typeof name === 'string' && name.trim().length >= 2) {
      userUpdates.name = name.trim();
    }
    if (typeof phone === 'string' && phone.trim().length > 0) {
      const phoneRes = normalizeTrustedContactPhone(phone);
      if (phoneRes.isValid && phoneRes.normalized && user.phone !== phoneRes.normalized) {
        const phoneOwner = await prisma.user.findFirst({
          where: { phone: phoneRes.normalized, id: { not: user.id } },
          select: { id: true },
        });
        if (!phoneOwner) {
          userUpdates.phone = phoneRes.normalized;
        }
      }
    }
    if (Object.keys(userUpdates).length > 0) {
      await prisma.user.update({
        where: { id: user.id },
        data: userUpdates,
      });
    }

    let safeEmergencyPhone = emergencyContactPhone;
    if (typeof emergencyContactPhone === 'string' && emergencyContactPhone.trim().length > 0) {
      const ecRes = normalizeTrustedContactPhone(emergencyContactPhone);
      if (ecRes.isValid && ecRes.normalized) {
        safeEmergencyPhone = ecRes.normalized;
      }
    }

    // Ensure patient profile exists and update supplied medical profile information idempotently
    if (
      user.role === Role.PATIENT &&
      (!user.patientProfile || bloodGroup || allergies || emergencyContactName || safeEmergencyPhone || medicalNotes || userUpdates.phone)
    ) {
      await prisma.patientProfile.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          bloodGroup: bloodGroup || 'O+',
          allergies: allergies || undefined,
          emergencyContactName: emergencyContactName || undefined,
          emergencyContactPhone: safeEmergencyPhone || userUpdates.phone || user.phone || undefined,
          medicalNotes: medicalNotes || undefined,
        },
        update: {
          bloodGroup: bloodGroup || undefined,
          allergies: allergies || undefined,
          emergencyContactName: emergencyContactName || undefined,
          emergencyContactPhone: safeEmergencyPhone || undefined,
          medicalNotes: medicalNotes || undefined,
        },
      });
    }

    // Generate local JWT tokens as well for hybrid compatibility with existing APIs and cookies
    const { accessToken, refreshToken } = generateTokens({
      id: user.id,
      email: user.email,
      role: user.role,
      name: userUpdates.name || user.name,
    });

    setRefreshTokenCookie(res, refreshToken);

    const updatedUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: USER_RELATIONS_INCLUDE,
    });

    const safeUser = sanitizeAuthUser(updatedUser || user);
    return res.status(200).json({
      status: 'success',
      token: accessToken,
      accessToken,
      refreshToken,
      user: safeUser,
    });
  } catch (error: any) {
    console.error('Supabase sync error:', error);
    return res.status(500).json({ status: 'error', message: 'Failed to synchronize Supabase profile.' });
  }
});

// -----------------------------------------------------------------------------
// 3. HOSPITAL ADMIN LOGIN GATEWAY
// -----------------------------------------------------------------------------
router.post('/admin-login', rateLimiter(5, 60 * 1000), async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ status: 'fail', message: 'Email and password are required.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();

  try {
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: USER_RELATIONS_INCLUDE,
    });

    if (!user) {
      const regMsg = await getPendingHospitalRegistrationMessage(normalizedEmail);
      if (regMsg) {
        return res.status(403).json({ status: 'fail', message: regMsg });
      }
      return res.status(401).json({ status: 'fail', message: 'Invalid email or password.' });
    }

    if (normalizeRole(String(user.role)) !== Role.ADMIN_HOSPITAL) {
      return res.status(401).json({ status: 'fail', message: 'Invalid email or password.' });
    }

    if (user.isSuspended) {
      return res.status(403).json({ status: 'fail', message: 'Account suspended. Please contact administrator.' });
    }

    if (!user.isActive) {
      return res.status(403).json({ status: 'fail', message: 'Account deactivated.' });
    }

    // Check if hospital is still pending verification review
    if (user.hospital && user.hospital.verificationState !== 'VERIFIED') {
      return res.status(403).json({
        status: 'fail',
        message: 'Your hospital registration is currently pending administrator verification. You will be able to sign in once approved.',
      });
    }

    const regMsg = await getPendingHospitalRegistrationMessage(normalizedEmail);
    if (regMsg) {
      return res.status(403).json({ status: 'fail', message: regMsg });
    }

    const isValid = bcrypt.compareSync(password, user.passwordHash);
    if (!isValid) {
      return res.status(401).json({ status: 'fail', message: 'Invalid email or password.' });
    }

    const { accessToken, refreshToken } = generateTokens({
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });

    setRefreshTokenCookie(res, refreshToken);
    await logSecurityEvent('HOSPITAL_ADMIN_LOGIN', user.id, { hospitalId: user.hospitalId, ip: req.ip });

    const safeUser = sanitizeAuthUser(user);
    return res.status(200).json({
      status: 'success',
      token: accessToken,
      refreshToken,
      user: safeUser,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
});

// -----------------------------------------------------------------------------
// 3B. DOCTOR AUTHENTICATION & ONBOARDING GATEWAYS
// -----------------------------------------------------------------------------

// POST /api/v1/auth/doctor/register - Secure doctor onboarding
router.post('/doctor/register', rateLimiter(5, 60 * 1000), async (req, res) => {
  const {
    name,
    email,
    password,
    phone,
    specialization,
    qualifications,
    registrationNumber,
    registrationAuthority,
    experienceYears,
    consultationFee,
    languagesSpoken,
    clinicAddress,
    bio,
    hospitalId,
  } = req.body;

  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ status: 'fail', message: 'Doctor name is required (minimum 2 characters).' });
  }

  if (!email || typeof email !== 'string') {
    return res.status(400).json({ status: 'fail', message: 'Valid email address is required.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(normalizedEmail)) {
    return res.status(400).json({ status: 'fail', message: 'Invalid email address format.' });
  }

  if (!password || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ status: 'fail', message: 'Password must be at least 8 characters.' });
  }

  if (!specialization || typeof specialization !== 'string' || specialization.trim().length < 2) {
    return res.status(400).json({ status: 'fail', message: 'Medical specialization is required.' });
  }

  if (!registrationNumber || typeof registrationNumber !== 'string' || registrationNumber.trim().length < 3) {
    return res.status(400).json({ status: 'fail', message: 'Medical registration council number is required.' });
  }

  let normalizedPhone = phone ? String(phone).trim() : null;
  if (normalizedPhone) {
    const phoneRes = normalizeTrustedContactPhone(normalizedPhone);
    if (phoneRes.isValid && phoneRes.normalized) {
      normalizedPhone = phoneRes.normalized;
    }
  }

  try {
    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(400).json({ status: 'fail', message: 'An account with this email address already exists.' });
    }

    const salt = bcrypt.genSaltSync(10);
    const passwordHash = bcrypt.hashSync(password, salt);

    const languages = Array.isArray(languagesSpoken)
      ? languagesSpoken
      : (typeof languagesSpoken === 'string' && languagesSpoken.trim()
        ? languagesSpoken.split(',').map((s: string) => s.trim())
        : ['English', 'Hindi']);

    const primaryHospitalId = hospitalId || 'fac-gmch-nagpur';

    const newUser = await prisma.$transaction(async (tx) => {
      const formattedName = name.trim().startsWith('Dr.') ? name.trim() : `Dr. ${name.trim()}`;
      const user = await tx.user.create({
        data: {
          name: formattedName,
          email: normalizedEmail,
          passwordHash,
          phone: normalizedPhone,
          role: Role.DOCTOR,
          isEmailVerified: true,
          verificationMethod: 'EMAIL_VERIFIED',
          hospitalId: primaryHospitalId,
          isActive: true,
        },
      });

      const doctor = await tx.doctor.create({
        data: {
          userId: user.id,
          hospitalId: primaryHospitalId,
          name: user.name,
          specialization: specialization.trim(),
          qualifications: qualifications ? String(qualifications).trim() : 'MBBS',
          registrationNumber: registrationNumber.trim(),
          registrationAuthority: registrationAuthority ? String(registrationAuthority).trim() : 'Maharashtra Medical Council',
          experienceYears: experienceYears ? parseInt(String(experienceYears), 10) : 5,
          consultationFee: consultationFee ? parseFloat(String(consultationFee)) : 500,
          languagesSpoken: languages,
          clinicAddress: clinicAddress ? String(clinicAddress).trim() : null,
          bio: bio ? String(bio).trim() : null,
          verificationStatus: 'PENDING_REVIEW',
          bookingEnabled: true,
          isActive: true,
          defaultSlotDuration: 15,
        },
      });

      if (primaryHospitalId) {
        await tx.hospitalDoctor.create({
          data: {
            hospitalId: primaryHospitalId,
            doctorId: doctor.id,
            affiliationStatus: 'PENDING',
            affiliationSource: 'DOCTOR_REQUEST',
            department: specialization.trim(),
          },
        });
      }

      return { user, doctor };
    });

    const { accessToken, refreshToken } = generateTokens({
      id: newUser.user.id,
      email: newUser.user.email,
      role: Role.DOCTOR,
      name: newUser.user.name,
      doctorId: newUser.doctor.id,
      hospitalId: newUser.doctor.hospitalId,
    });

    setRefreshTokenCookie(res, refreshToken);

    const safeUser = {
      id: newUser.user.id,
      name: newUser.user.name,
      email: newUser.user.email,
      role: Role.DOCTOR,
      phone: newUser.user.phone,
      isEmailVerified: true,
      doctorProfile: newUser.doctor,
    };

    return res.status(201).json({
      status: 'success',
      token: accessToken,
      accessToken,
      refreshToken,
      user: safeUser,
      doctor: newUser.doctor,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to register doctor' });
  }
});

// POST /api/v1/auth/doctor/login - Dedicated doctor login gateway
router.post('/doctor/login', rateLimiter(10, 60 * 1000), async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ status: 'fail', message: 'Email and password are required.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();

  try {
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: USER_RELATIONS_INCLUDE,
    });

    if (!user || normalizeRole(String(user.role)) !== Role.DOCTOR) {
      return res.status(401).json({ status: 'fail', message: 'Invalid email or password.' });
    }

    if (user.isSuspended) {
      return res.status(403).json({ status: 'fail', message: 'Your doctor account has been suspended.' });
    }

    if (!user.isActive) {
      return res.status(403).json({ status: 'fail', message: 'Your doctor account has been deactivated.' });
    }

    const isValid = bcrypt.compareSync(password, user.passwordHash);
    if (!isValid) {
      return res.status(401).json({ status: 'fail', message: 'Invalid email or password.' });
    }

    const doctorProfile = await prisma.doctor.findFirst({
      where: { userId: user.id },
      include: { hospital: true, affiliations: true },
    });

    const { accessToken, refreshToken } = generateTokens({
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      doctorId: doctorProfile?.id,
      hospitalId: doctorProfile?.hospitalId || user.hospitalId || undefined,
    });

    setRefreshTokenCookie(res, refreshToken);

    const safeUser = sanitizeAuthUser(user);
    return res.status(200).json({
      status: 'success',
      token: accessToken,
      accessToken,
      refreshToken,
      user: {
        ...safeUser,
        doctorProfile,
      },
      doctor: doctorProfile,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Internal server error' });
  }
});

// -----------------------------------------------------------------------------
// 4. SUPER ADMIN LOGIN GATEWAY (With 2FA TOTP Verification)
// -----------------------------------------------------------------------------
router.post('/super-admin-login', rateLimiter(3, 60 * 1000), async (req, res) => {
  const { email, password, totpCode } = req.body;
  if (!email || !password) {
    return res.status(400).json({ status: 'fail', message: 'Email and password are required.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const clientKey = `${req.ip}:superadmin:${normalizedEmail}`;
  const now = Date.now();
  const attempt = failedLoginTracker.get(clientKey);
  if (attempt && attempt.lockedUntil && now < attempt.lockedUntil) {
    const remainingMins = Math.ceil((attempt.lockedUntil - now) / 60000);
    return res.status(429).json({
      status: 'fail',
      message: `Too many failed attempts. Please wait ${remainingMins} minute(s) before trying again.`,
    });
  }

  try {
    if (!SUPER_ADMIN_TOTP_SECRET) {
      return res.status(503).json({
        status: 'error',
        message: 'Super admin two-factor authentication is not configured on this server.',
      });
    }

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: USER_RELATIONS_INCLUDE,
    });
    if (!user || normalizeRole(String(user.role)) !== Role.SUPER_ADMIN) {
      const current = attempt ? attempt.count + 1 : 1;
      failedLoginTracker.set(clientKey, {
        count: current,
        lockedUntil: current >= 5 ? now + 15 * 60 * 1000 : undefined,
      });
      return res.status(401).json({ status: 'fail', message: 'Invalid credentials.' });
    }

    if (user.isSuspended) {
      return res.status(403).json({ status: 'fail', message: 'Account suspended.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ status: 'fail', message: 'Account deactivated.' });
    }

    const isValid = bcrypt.compareSync(password, user.passwordHash);
    if (!isValid) {
      const current = attempt ? attempt.count + 1 : 1;
      failedLoginTracker.set(clientKey, {
        count: current,
        lockedUntil: current >= 5 ? now + 15 * 60 * 1000 : undefined,
      });
      return res.status(401).json({ status: 'fail', message: 'Invalid credentials.' });
    }

    if (!totpCode || !verifyTOTP(SUPER_ADMIN_TOTP_SECRET, String(totpCode))) {
      const current = attempt ? attempt.count + 1 : 1;
      failedLoginTracker.set(clientKey, {
        count: current,
        lockedUntil: current >= 5 ? now + 15 * 60 * 1000 : undefined,
      });
      await logSecurityEvent('SUPER_ADMIN_2FA_FAILED', user.id, { email: normalizedEmail, ip: req.ip });
      return res.status(400).json({ status: 'fail', message: 'Invalid 2FA authentication code.' });
    }

    failedLoginTracker.delete(clientKey);

    const { accessToken, refreshToken } = generateTokens({
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });

    setRefreshTokenCookie(res, refreshToken);
    await logSecurityEvent('SUPER_ADMIN_LOGIN_SUCCESS', user.id, { ip: req.ip });

    const safeUser = sanitizeAuthUser(user);
    return res.status(200).json({
      status: 'success',
      token: accessToken,
      refreshToken,
      user: safeUser,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
});

// -----------------------------------------------------------------------------
// 5. SESSION REFRESH (With Token Rotation & Revocation Tracking)
// -----------------------------------------------------------------------------
router.post('/refresh', async (req, res) => {
  const tokenFromCookie = req.cookies?.lifelink_refresh_token;
  const tokenFromBody = req.body?.refreshToken;
  const rawToken = tokenFromCookie || tokenFromBody;

  if (!rawToken || typeof rawToken !== 'string') {
    return res.status(401).json({ status: 'fail', message: 'Session expired. Refresh token required.' });
  }

  try {
    const rotated = await verifyAndRotateRefreshToken(rawToken);
    setRefreshTokenCookie(res, rotated.refreshToken);

    return res.status(200).json({
      status: 'success',
      token: rotated.accessToken,
      accessToken: rotated.accessToken,
      refreshToken: rotated.refreshToken,
      tokens: { accessToken: rotated.accessToken, refreshToken: rotated.refreshToken },
      user: rotated.user,
    });
  } catch (err: any) {
    res.clearCookie('lifelink_refresh_token', { path: '/' });
    return res.status(401).json({ status: 'fail', message: err.message || 'Session invalid or expired.' });
  }
});

// -----------------------------------------------------------------------------
// 6. SESSION LOGOUT (Revokes Refresh Token & Clears Cookie Only; Never Deletes Account Data)
// -----------------------------------------------------------------------------
router.post('/logout', async (req, res) => {
  const rawToken = req.cookies?.lifelink_refresh_token || req.body?.refreshToken;
  if (rawToken && typeof rawToken === 'string') {
    await revokeRefreshToken(rawToken);
  }

  res.clearCookie('lifelink_refresh_token', { path: '/' });
  await logSecurityEvent('LOGOUT_SUCCESS', undefined, { ip: req.ip });

  return res.status(200).json({ status: 'success', message: 'Logged out successfully.' });
});

// -----------------------------------------------------------------------------
// 6B. EXPLICIT DELETE ACCOUNT / DELETE MY DATA WORKFLOW
// -----------------------------------------------------------------------------
const handleDeleteOwnAccount = async (req: AuthRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ status: 'fail', message: 'Authentication required.' });
  }

  const { confirmation, confirmDelete, reason } = req.body || {};
  const isConfirmed =
    confirmDelete === true ||
    (typeof confirmation === 'string' && confirmation.trim().toUpperCase() === 'DELETE');

  if (!isConfirmed) {
    return res.status(400).json({
      status: 'fail',
      code: 'EXPLICIT_CONFIRMATION_REQUIRED',
      message: 'Explicit confirmation is required to permanently delete your account (send { "confirmation": "DELETE" }).',
    });
  }

  try {
    const deletion = await executeUserAccountDeletion({
      userId: req.user.id,
      actorId: req.user.id,
      actorRole: req.user.role,
      reason: typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 120) : 'USER_REQUESTED_DELETION',
      isSelfService: true,
    });

    if (!deletion.deleted) {
      const statusCode = deletion.code === 'ACTIVE_EMERGENCY_IN_PROGRESS' ? 409 : 404;
      return res.status(statusCode).json({
        status: 'fail',
        code: deletion.code,
        message: deletion.message,
      });
    }

    res.clearCookie('lifelink_refresh_token', { path: '/' });
    return res.status(200).json({
      status: 'success',
      message: deletion.message,
      summary: deletion.summary,
    });
  } catch (error: any) {
    return res.status(500).json({
      status: 'error',
      message: error?.message || 'Failed to delete user account and personal data.',
    });
  }
};

router.delete('/account', authenticate, handleDeleteOwnAccount);
router.post('/delete-account', authenticate, handleDeleteOwnAccount);

// -----------------------------------------------------------------------------
// 7. GET AUTHENTICATED PROFILE (GET /api/v1/auth/me)
// -----------------------------------------------------------------------------
router.get('/me', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) {
    return res.status(401).json({ status: 'fail', message: 'Unauthorized.' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: USER_RELATIONS_INCLUDE,
    });

    if (!user) {
      return res.status(404).json({ status: 'fail', message: 'User not found.' });
    }

    const safeUser = {
      ...sanitizeAuthUser(user),
      ...(req.user.isDemoSession ? { isDemoSession: true } : {}),
    };
    return res.status(200).json({ status: 'success', user: safeUser });
  } catch (error) {
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
});

// -----------------------------------------------------------------------------
// 8. UPDATE AUTHENTICATED PROFILE (PATCH /api/v1/auth/me)
// -----------------------------------------------------------------------------
router.patch('/me', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) {
    return res.status(401).json({ status: 'fail', message: 'Unauthorized.' });
  }

  // Explicit mass-assignment protection: reject role/id/email changes
  if (req.body.role !== undefined && normalizeRole(req.body.role) !== req.user.role) {
    await logSecurityEvent('PRIVILEGE_ESCALATION_ATTEMPT', req.user.id, {
      attemptedRole: req.body.role,
      ip: req.ip,
    });
    return res.status(403).json({ status: 'fail', message: 'Role modifications are prohibited.' });
  }

  const { name, phone, bloodGroup, allergies, emergencyContactName, emergencyContactPhone, medicalNotes } = req.body;

  let normalizedPhone: string | null | undefined = undefined;
  if (phone !== undefined) {
    if (phone === null || String(phone).trim() === '') {
      normalizedPhone = null;
    } else {
      const phoneRes = normalizeTrustedContactPhone(String(phone));
      if (!phoneRes.isValid) {
        return res.status(400).json({ status: 'fail', message: phoneRes.error || 'Invalid phone number.' });
      }
      normalizedPhone = phoneRes.normalized!;
    }
  }

  let normalizedEmergencyPhone: string | undefined = undefined;
  if (emergencyContactPhone !== undefined && emergencyContactPhone !== null && String(emergencyContactPhone).trim().length > 0) {
    const ecRes = normalizeTrustedContactPhone(String(emergencyContactPhone));
    if (!ecRes.isValid) {
      return res.status(400).json({ status: 'fail', message: ecRes.error || 'Invalid emergency contact phone.' });
    }
    normalizedEmergencyPhone = ecRes.normalized!;
  } else if (emergencyContactPhone === '') {
    normalizedEmergencyPhone = '';
  }

  try {
    if (normalizedPhone) {
      const existingWithPhone = await prisma.user.findFirst({ where: { phone: normalizedPhone } });
      if (existingWithPhone && existingWithPhone.id !== req.user.id) {
        return res.status(400).json({ status: 'fail', message: 'This phone number is already linked to another account.' });
      }
    }

    await prisma.$transaction(async (tx) => {
      const currentUser = await tx.user.findUnique({ where: { id: req.user!.id } });
      const userUpdate: any = {};
      if (name !== undefined && typeof name === 'string' && name.trim().length >= 2) {
        userUpdate.name = name.trim();
      }
      if (normalizedPhone !== undefined) {
        userUpdate.phone = normalizedPhone;
        if (normalizedPhone !== currentUser?.phone) {
          userUpdate.isPhoneVerified = false;
        }
      }

      if (Object.keys(userUpdate).length > 0) {
        await tx.user.update({
          where: { id: req.user!.id },
          data: userUpdate,
        });
      }

      if (req.user!.role === Role.PATIENT) {
        await tx.patientProfile.upsert({
          where: { userId: req.user!.id },
          update: {
            bloodGroup: bloodGroup !== undefined ? bloodGroup : undefined,
            allergies: allergies !== undefined ? allergies : undefined,
            emergencyContactName: emergencyContactName !== undefined ? emergencyContactName : undefined,
            emergencyContactPhone: normalizedEmergencyPhone !== undefined ? normalizedEmergencyPhone : undefined,
            medicalNotes: medicalNotes !== undefined ? medicalNotes : undefined,
          },
          create: {
            userId: req.user!.id,
            bloodGroup: bloodGroup || 'O+',
            allergies: allergies || '',
            emergencyContactName: emergencyContactName || 'Emergency Contact',
            emergencyContactPhone: normalizedEmergencyPhone || normalizedPhone || '',
            medicalNotes: medicalNotes || '',
          },
        });
      }
    });

    const freshUser = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: USER_RELATIONS_INCLUDE,
    });

    await logSecurityEvent('PROFILE_UPDATED', req.user.id, { ip: req.ip });

    const { passwordHash: _, ...safeUser } = freshUser!;
    return res.status(200).json({ status: 'success', user: safeUser });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Internal server error' });
  }
});

// -----------------------------------------------------------------------------
// 9. CHANGE PASSWORD (POST /api/v1/auth/change-password)
// -----------------------------------------------------------------------------
router.post('/change-password', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) {
    return res.status(401).json({ status: 'fail', message: 'Unauthorized.' });
  }

  const { currentPassword, newPassword, confirmPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ status: 'fail', message: 'Current password and new password are required.' });
  }

  if (typeof newPassword !== 'string' || newPassword.length < 12) {
    return res.status(400).json({ status: 'fail', message: 'New password must be at least 12 characters long.' });
  }

  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    return res.status(400).json({ status: 'fail', message: 'New password and confirmation do not match.' });
  }

  if (currentPassword === newPassword) {
    return res.status(400).json({ status: 'fail', message: 'New password cannot be identical to the current password.' });
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) {
      return res.status(404).json({ status: 'fail', message: 'User not found.' });
    }

    const isMatch = bcrypt.compareSync(currentPassword, user.passwordHash);
    if (!isMatch) {
      await logSecurityEvent('PASSWORD_CHANGE_BAD_CURRENT_PASSWORD', user.id, { ip: req.ip });
      return res.status(400).json({ status: 'fail', message: 'Current password is incorrect.' });
    }

    // Hash new password with bcrypt (12 rounds)
    const salt = bcrypt.genSaltSync(12);
    const newPasswordHash = bcrypt.hashSync(newPassword, salt);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newPasswordHash },
    });

    // Invalidate all existing refresh tokens for security
    await revokeAllUserTokens(user.id);
    res.clearCookie('lifelink_refresh_token', { path: '/' });

    await logSecurityEvent('PASSWORD_CHANGED_SUCCESS', user.id, { ip: req.ip });
    await dispatchNotification({
      recipientId: user.id,
      recipientRole: user.role,
      title: 'Password Changed',
      message: 'Your account password was changed and other active sessions were signed out for security.',
      type: 'ACCOUNT_SECURITY',
      priority: 'HIGH',
      eventSource: 'auth_security',
      entityType: 'USER_SECURITY',
      entityId: user.id,
      data: { event: 'PASSWORD_CHANGED_SUCCESS' },
    }).catch(() => { });

    return res.status(200).json({ status: 'success', message: 'Password changed successfully. Please log in with your new credentials.' });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
});

// -----------------------------------------------------------------------------
// 9b. ACTIVE SESSIONS (GET /api/v1/auth/sessions & POST /sessions/revoke-others)
// -----------------------------------------------------------------------------
router.get('/sessions', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) {
    return res.status(401).json({ status: 'fail', message: 'Unauthorized.' });
  }

  try {
    const currentRefreshToken = req.cookies?.lifelink_refresh_token;
    const sessions = await getUserActiveSessions(req.user.id, currentRefreshToken);
    return res.status(200).json({
      status: 'success',
      sessions,
    });
  } catch {
    return res.status(500).json({ status: 'error', message: 'Failed to load active sessions' });
  }
});

router.post('/sessions/revoke-others', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) {
    return res.status(401).json({ status: 'fail', message: 'Unauthorized.' });
  }

  try {
    const currentRefreshToken = req.cookies?.lifelink_refresh_token || req.body?.refreshToken;
    const revokedCount = await revokeOtherUserTokens(req.user.id, currentRefreshToken);
    await logSecurityEvent('OTHER_SESSIONS_REVOKED', req.user.id, { ip: req.ip, revokedCount });
    if (revokedCount > 0) {
      await dispatchNotification({
        recipientId: req.user.id,
        recipientRole: (req.user.role as Role) || Role.PATIENT,
        title: 'Other Sessions Signed Out',
        message: `${revokedCount} other active session(s) on your account were signed out.`,
        type: 'ACCOUNT_SECURITY',
        priority: 'NORMAL',
        eventSource: 'auth_security',
        entityType: 'USER_SECURITY',
        entityId: req.user.id,
        data: { event: 'OTHER_SESSIONS_REVOKED', revokedCount },
      }).catch(() => { });
    }
    return res.status(200).json({
      status: 'success',
      revokedCount,
      message:
        revokedCount > 0
          ? `Signed out ${revokedCount} other active session(s).`
          : 'No other active sessions needed to be revoked.',
    });
  } catch {
    return res.status(500).json({ status: 'error', message: 'Failed to revoke other sessions' });
  }
});

// -----------------------------------------------------------------------------
// 10. PUBLIC HOSPITAL FACILITY REGISTRATION (Pending Verification)
// -----------------------------------------------------------------------------
router.post('/register-hospital', rateLimiter(5, 60 * 1000), async (req, res) => {
  const {
    hospitalName,
    services,
    contactNumber,
    address,
    email,
    password,
    lat,
    lng,
    registrationNumber,
    facilityType,
    documents,
    specialties,
    city,
    state,
  } = req.body;

  if (!hospitalName || !contactNumber || !email || !password) {
    return res.status(400).json({ status: 'fail', message: 'Hospital name, contact number, email, and password are required.' });
  }

  if (typeof password !== 'string' || password.length < 12) {
    return res.status(400).json({ status: 'fail', message: 'Password must be at least 12 characters long.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const phoneRes = normalizeTrustedContactPhone(String(contactNumber));
  if (!phoneRes.isValid) {
    return res.status(400).json({ status: 'fail', message: phoneRes.error || 'Valid hospital contact phone number is required.' });
  }
  const normalizedServices = Array.isArray(services)
    ? services.map((s) => String(s).trim()).filter(Boolean).join(', ')
    : typeof services === 'string' && services.trim().length > 0
      ? services.trim()
      : 'Emergency ER, General Medicine';

  const specialtiesArray = Array.isArray(specialties)
    ? specialties.map((s) => String(s).trim()).filter(Boolean)
    : Array.isArray(services)
      ? services.map((s) => String(s).trim()).filter(Boolean)
      : ['Emergency & Trauma', 'ICU / Critical Care'];

  const hospLat = lat !== undefined && !isNaN(parseFloat(lat)) ? parseFloat(lat) : 21.1458;
  const hospLng = lng !== undefined && !isNaN(parseFloat(lng)) ? parseFloat(lng) : 79.0882;

  try {
    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(400).json({ status: 'fail', message: 'An account with this email address already exists.' });
    }
    const existingReg = await prisma.hospitalRegistration.findUnique({ where: { email: normalizedEmail } });
    if (existingReg) {
      return res.status(400).json({ status: 'fail', message: `A hospital registration with this email already exists (${existingReg.status.toLowerCase()}).` });
    }

    const salt = bcrypt.genSaltSync(12);
    const passwordHash = bcrypt.hashSync(password, salt);

    const registration = await prisma.hospitalRegistration.create({
      data: {
        hospitalName: String(hospitalName).trim(),
        services: normalizedServices || 'Emergency ER, General Medicine',
        contactNumber: phoneRes.normalized!,
        address: String(address || '').trim(),
        email: normalizedEmail,
        passwordHash,
        status: 'PENDING',
      },
    });

    // Create user and hospital record in PENDING_REVIEW status
    const adminUser = await prisma.user.create({
      data: {
        name: `${String(hospitalName).trim()} Desk`,
        email: normalizedEmail,
        phone: phoneRes.normalized!,
        passwordHash,
        role: Role.ADMIN_HOSPITAL,
        isActive: true,
        isSuspended: false,
      },
    });

    const configuredCategories = {
      facilityType: facilityType || 'Multi-Specialty Hospital',
      registrationNumber: registrationNumber || null,
      documents: Array.isArray(documents) ? documents : [],
      emergencyDeskPhone: phoneRes.normalized!,
    };

    const hospital = await prisma.hospital.create({
      data: {
        name: String(hospitalName).trim(),
        address: String(address || '').trim(),
        contactNumber: phoneRes.normalized!,
        city: city ? String(city).trim() : 'Nagpur',
        state: state ? String(state).trim() : 'Maharashtra',
        lat: hospLat,
        lng: hospLng,
        adminUserId: adminUser.id,
        availableBeds: 0,
        totalBeds: 0,
        verificationState: VerificationState.PENDING_REVIEW,
        specialties: specialtiesArray,
        configuredCategories,
        isDemo: false,
      },
    });

    await prisma.user.update({
      where: { id: adminUser.id },
      data: { hospitalId: hospital.id },
    });

    // Create Onboarding Application for Admin Review Workflow
    let onboardingApp: any = null;
    try {
      if ((prisma as any).hospitalOnboardingApplication) {
        onboardingApp = await (prisma as any).hospitalOnboardingApplication.create({
          data: {
            hospitalName: String(hospitalName).trim(),
            registrationNumber: registrationNumber ? String(registrationNumber).trim() : 'CEA-PENDING-REVIEW',
            contactPersonName: `${String(hospitalName).trim()} Admin`,
            designation: 'Hospital Administrator',
            contactPhone: phoneRes.normalized!,
            email: normalizedEmail,
            address: String(address || '').trim(),
            city: city ? String(city).trim() : 'Nagpur',
            district: 'Nagpur',
            state: state ? String(state).trim() : 'Maharashtra',
            lat: hospLat,
            lng: hospLng,
            servicesOffered: specialtiesArray,
            bedCapacityTotal: 0,
            bedCapacityIcu: 0,
            bedCapacityEr: 0,
            documents: Array.isArray(documents) ? documents : [],
            status: 'SUBMITTED',
            applicantUserId: adminUser.id,
          },
        });
      }
    } catch {
      // Continue if onboarding table unavailable
    }

    await logSecurityEvent('HOSPITAL_REGISTRATION_SUBMITTED', adminUser.id, {
      hospitalName,
      email: normalizedEmail,
      hospitalId: hospital.id,
      applicationId: onboardingApp?.id,
      ip: req.ip,
    });

    return res.status(201).json({
      status: 'success',
      message: 'Hospital facility registration submitted successfully. Pending administrative review.',
      registrationId: registration.id,
      hospitalId: hospital.id,
      applicationId: onboardingApp?.id,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Internal server error' });
  }
});

// -----------------------------------------------------------------------------
// 11. PHONE OTP DISPATCH (Development simulation with explicit banner)
// -----------------------------------------------------------------------------
router.post('/send-phone-otp', rateLimiter(5, 60 * 1000), async (req, res) => {
  const { phone } = req.body;
  if (!phone) {
    return res.status(400).json({ status: 'fail', message: 'Indian phone number is required.' });
  }

  const phoneRes = normalizeIndianPhone(phone);
  if (!phoneRes.isValid) {
    return res.status(400).json({ status: 'fail', message: phoneRes.error });
  }

  const result = await sendPhoneOTP(phoneRes.normalized!);
  return res.status(200).json({
    status: 'success',
    ...result,
  });
});

// -----------------------------------------------------------------------------
// 12. PHONE OTP VERIFICATION (Genuinely updates isPhoneVerified)
// -----------------------------------------------------------------------------
router.post('/verify-phone-otp', rateLimiter(5, 60 * 1000), async (req, res) => {
  const { phone, code } = req.body;
  if (!phone || !code) {
    return res.status(400).json({ status: 'fail', message: 'Phone number and 6-digit OTP code are required.' });
  }

  const phoneRes = normalizeIndianPhone(phone);
  if (!phoneRes.isValid) {
    return res.status(400).json({ status: 'fail', message: phoneRes.error });
  }

  const result = verifyPhoneOTP(phoneRes.normalized!, String(code));
  if (!result.verified) {
    return res.status(400).json({ status: 'fail', message: result.message });
  }

  // Update user record if an account exists for this phone
  const user = await prisma.user.findFirst({ where: { phone: phoneRes.normalized! } });
  if (user) {
    await prisma.user.update({
      where: { id: user.id },
      data: { isPhoneVerified: true },
    });
    await logSecurityEvent('PHONE_VERIFIED_SUCCESS', user.id, { phone: phoneRes.normalized!, ip: req.ip });
  }

  return res.status(200).json({
    status: 'success',
    verified: true,
    phone: phoneRes.normalized!,
    message: 'Phone number successfully verified.',
  });
});

// -----------------------------------------------------------------------------
// 12A. UNIFIED OTP DISPATCH (Email OTP & Phone OTP)
// -----------------------------------------------------------------------------
router.post('/otp/send', rateLimiter(10, 60 * 1000), async (req, res) => {
  const { identifier, channel, purpose } = req.body;

  if (!identifier || typeof identifier !== 'string') {
    return res.status(400).json({ status: 'fail', message: 'Identifier (email or mobile number) is required.' });
  }

  const validPurposes: OtpPurpose[] = ['REGISTRATION', 'LOGIN', 'PASSWORD_RESET', 'PHONE_VERIFY'];
  const assignedPurpose: OtpPurpose = validPurposes.includes(purpose) ? purpose : 'REGISTRATION';

  const norm = normalizeOtpIdentifier(identifier, channel);
  if (!norm.valid) {
    return res.status(400).json({ status: 'fail', message: norm.error });
  }

  try {
    // Purpose-specific pre-checks
    if (assignedPurpose === 'REGISTRATION') {
      const userWhere = norm.channel === 'EMAIL' ? { email: norm.normalized } : { phone: norm.normalized };
      const existingUser = await prisma.user.findFirst({ where: userWhere });
      if (existingUser) {
        return res.status(400).json({
          status: 'fail',
          message: `An account with this ${norm.channel === 'EMAIL' ? 'email address' : 'phone number'} already exists. Please log in.`,
        });
      }
    } else if (assignedPurpose === 'LOGIN') {
      const userWhere = norm.channel === 'EMAIL' ? { email: norm.normalized } : { phone: norm.normalized };
      const existingUser = await prisma.user.findFirst({ where: userWhere });
      if (!existingUser) {
        return res.status(404).json({
          status: 'fail',
          message: 'No registered LifeLink account found for this recipient. Please create an account.',
        });
      }
      if (existingUser.role === Role.SUPER_ADMIN) {
        return res.status(403).json({
          status: 'fail',
          message: 'Super Administrator accounts must sign in via /super-admin/login with 2FA verification.',
        });
      }
      if (existingUser.isSuspended) {
        return res.status(403).json({ status: 'fail', message: 'Your account has been suspended. Please contact an administrator.' });
      }
      if (!existingUser.isActive) {
        return res.status(403).json({ status: 'fail', message: 'Your account has been deactivated. Please contact an administrator.' });
      }
    }

    const result = await requestOtp({
      identifier: norm.normalized,
      channel: norm.channel,
      purpose: assignedPurpose,
    });

    await logSecurityEvent('OTP_DISPATCH_REQUESTED', undefined, {
      channel: result.channel,
      purpose: assignedPurpose,
      ip: req.ip,
    });

    return res.status(200).json({
      status: 'success',
      ...result,
    });
  } catch (error: any) {
    if (error.message?.includes('second(s) before requesting')) {
      return res.status(429).json({ status: 'fail', message: error.message });
    }
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to dispatch verification code.' });
  }
});

// -----------------------------------------------------------------------------
// 12B. UNIFIED OTP VERIFICATION & ACCOUNT ACTIVATION
// -----------------------------------------------------------------------------
router.post('/otp/verify', rateLimiter(15, 60 * 1000), async (req, res) => {
  const { identifier, channel, purpose, code, registrationData } = req.body;

  if (!identifier || !code) {
    return res.status(400).json({ status: 'fail', message: 'Identifier and 6-digit verification code are required.' });
  }

  const validPurposes: OtpPurpose[] = ['REGISTRATION', 'LOGIN', 'PASSWORD_RESET', 'PHONE_VERIFY'];
  const assignedPurpose: OtpPurpose = validPurposes.includes(purpose) ? purpose : 'REGISTRATION';

  const verifyResult = verifyOtp({
    identifier,
    channel,
    purpose: assignedPurpose,
    code: String(code),
  });

  if (!verifyResult.verified) {
    return res.status(400).json({
      status: 'fail',
      message: verifyResult.message,
      remainingAttempts: verifyResult.remainingAttempts,
    });
  }

  try {
    // 1. REGISTRATION VERIFICATION
    if (assignedPurpose === 'REGISTRATION') {
      const regData = registrationData || {};
      const name = (regData.name || '').trim();
      const email = (regData.email || (verifyResult.channel === 'EMAIL' ? verifyResult.identifier : '')).trim().toLowerCase();
      const phone = (regData.phone || (verifyResult.channel === 'PHONE' ? verifyResult.identifier : '')).trim();
      const password = regData.password;
      const confirmPassword = regData.confirmPassword;

      if (!name || name.length < 2) {
        return res.status(400).json({ status: 'fail', message: 'Full legal name is required.' });
      }

      if (!email || !email.includes('@')) {
        return res.status(400).json({ status: 'fail', message: 'A valid email address is required for LifeLink emergency records.' });
      }

      let normalizedPhone: string | null = null;
      if (phone) {
        const phoneRes = normalizeTrustedContactPhone(phone);
        if (!phoneRes.isValid) {
          return res.status(400).json({ status: 'fail', message: phoneRes.error });
        }
        normalizedPhone = phoneRes.normalized!;
      }

      // Check duplicates
      const existingEmail = await prisma.user.findUnique({ where: { email } });
      if (existingEmail) {
        return res.status(400).json({ status: 'fail', message: 'An account with this email address already exists.' });
      }
      if (normalizedPhone) {
        const existingPhone = await prisma.user.findFirst({ where: { phone: normalizedPhone } });
        if (existingPhone) {
          return res.status(400).json({ status: 'fail', message: 'An account with this phone number already exists.' });
        }
      }

      // Password validation (min 12 chars if provided, or generated secure default for passwordless)
      let passwordToHash = password;
      if (!passwordToHash) {
        passwordToHash = crypto.randomBytes(24).toString('base64');
      } else {
        if (passwordToHash.length < 12) {
          return res.status(400).json({ status: 'fail', message: 'Password must be at least 12 characters long.' });
        }
        if (confirmPassword && passwordToHash !== confirmPassword) {
          return res.status(400).json({ status: 'fail', message: 'Password confirmation does not match.' });
        }
      }

      const salt = bcrypt.genSaltSync(12);
      const passwordHash = bcrypt.hashSync(passwordToHash, salt);

      const isEmailVerified = verifyResult.channel === 'EMAIL';
      const isPhoneVerified = verifyResult.channel === 'PHONE';

      const newUser = await prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email,
            passwordHash,
            name,
            phone: normalizedPhone,
            isEmailVerified,
            isPhoneVerified,
            verificationMethod: verifyResult.channel,
            role: Role.PATIENT,
          },
        });

        await tx.patientProfile.create({
          data: {
            userId: created.id,
            bloodGroup: regData.bloodGroup || 'UNKNOWN',
            bloodGroupProvenance: regData.bloodGroup && regData.bloodGroup !== 'UNKNOWN' ? 'PATIENT_REPORTED' : 'UNKNOWN',
            allergies: regData.allergies || '',
            allergiesProvenance: regData.allergies ? 'PATIENT_REPORTED' : 'PATIENT_REPORTED',
            emergencyContactName: regData.emergencyContactName || 'Emergency Contact',
            emergencyContactPhone: regData.emergencyContactPhone || normalizedPhone || '',
            medicalNotes: regData.medicalNotes || '',
          },
        });

        return created;
      });

      const freshUser = await prisma.user.findUnique({
        where: { id: newUser.id },
        include: { patientProfile: true },
      });

      if (!freshUser) {
        return res.status(500).json({ status: 'error', message: 'Account activation failed.' });
      }

      const { accessToken, refreshToken } = generateTokens({
        id: freshUser.id,
        email: freshUser.email,
        role: freshUser.role,
        name: freshUser.name,
      });

      setRefreshTokenCookie(res, refreshToken);

      await logSecurityEvent('USER_REGISTERED_VERIFIED', freshUser.id, {
        channel: verifyResult.channel,
        email: freshUser.email,
        ip: req.ip,
      });

      const { passwordHash: _, ...safeUser } = freshUser;
      return res.status(201).json({
        status: 'success',
        token: accessToken,
        user: safeUser,
        verifiedChannel: verifyResult.channel,
        message: 'Account successfully verified and activated.',
      });
    }

    // 2. LOGIN VERIFICATION (Passwordless OTP Login)
    if (assignedPurpose === 'LOGIN') {
      const userWhere =
        verifyResult.channel === 'EMAIL'
          ? { email: verifyResult.identifier }
          : { phone: verifyResult.identifier };

      const user = await prisma.user.findFirst({
        where: userWhere,
        include: {
          patientProfile: true,
          driverProfile: true,
          ambulance: true,
          hospital: true,
          managedOperator: true,
        },
      });

      if (!user) {
        return res.status(404).json({ status: 'fail', message: 'Account not found.' });
      }

      if (normalizeRole(String(user.role)) === Role.SUPER_ADMIN) {
        return res.status(403).json({
          status: 'fail',
          message: 'Super Administrator accounts must sign in via /super-admin/login with 2FA verification.',
        });
      }

      if (user.isSuspended) {
        return res.status(403).json({ status: 'fail', message: 'Your account has been suspended. Please contact an administrator.' });
      }

      if (!user.isActive) {
        return res.status(403).json({ status: 'fail', message: 'Your account has been deactivated. Please contact an administrator.' });
      }

      // Automatically mark verified for this channel
      const updateData: any = {};
      if (verifyResult.channel === 'EMAIL' && !user.isEmailVerified) {
        updateData.isEmailVerified = true;
      }
      if (verifyResult.channel === 'PHONE' && !user.isPhoneVerified) {
        updateData.isPhoneVerified = true;
      }
      if (Object.keys(updateData).length > 0) {
        await prisma.user.update({
          where: { id: user.id },
          data: updateData,
        });
      }

      const { accessToken, refreshToken } = generateTokens({
        id: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
      });

      setRefreshTokenCookie(res, refreshToken);

      await logSecurityEvent('USER_LOGIN_OTP_SUCCESS', user.id, {
        channel: verifyResult.channel,
        identifier: verifyResult.identifier,
        ip: req.ip,
      });

      const safeUser = sanitizeAuthUser(user);
      return res.status(200).json({
        status: 'success',
        token: accessToken,
        user: safeUser,
        message: 'Login successful via OTP verification.',
      });
    }

    // 3. PASSWORD RESET VERIFICATION
    if (assignedPurpose === 'PASSWORD_RESET') {
      const userWhere =
        verifyResult.channel === 'EMAIL'
          ? { email: verifyResult.identifier }
          : { phone: verifyResult.identifier };

      const user = await prisma.user.findFirst({ where: userWhere });
      if (!user) {
        return res.status(404).json({ status: 'fail', message: 'Account not found for password reset.' });
      }

      const resetToken = jwt.sign(
        {
          id: user.id,
          purpose: 'PASSWORD_RESET',
          identifier: verifyResult.identifier,
        },
        JWT_SECRET,
        { expiresIn: '15m' }
      );

      return res.status(200).json({
        status: 'success',
        resetToken,
        message: 'OTP verified. You may now reset your password.',
      });
    }

    // 4. PHONE VERIFY
    if (assignedPurpose === 'PHONE_VERIFY') {
      const user = await prisma.user.findFirst({ where: { phone: verifyResult.identifier } });
      if (user) {
        await prisma.user.update({
          where: { id: user.id },
          data: { isPhoneVerified: true },
        });
        await logSecurityEvent('PHONE_VERIFIED_SUCCESS', user.id, { phone: verifyResult.identifier, ip: req.ip });
      }
      return res.status(200).json({
        status: 'success',
        verified: true,
        phone: verifyResult.identifier,
        message: 'Phone number verified successfully.',
      });
    }

    return res.status(200).json({
      status: 'success',
      ...verifyResult,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Internal server error during verification.' });
  }
});

// -----------------------------------------------------------------------------
// 12C. FORGOT PASSWORD WORKFLOW
// -----------------------------------------------------------------------------
router.post('/forgot-password/request', rateLimiter(5, 60 * 1000), async (req, res) => {
  const { identifier } = req.body;
  if (!identifier || typeof identifier !== 'string') {
    return res.status(400).json({ status: 'fail', message: 'Email or mobile number is required.' });
  }

  const norm = normalizeOtpIdentifier(identifier);
  if (!norm.valid) {
    return res.status(400).json({ status: 'fail', message: norm.error });
  }

  try {
    const userWhere = norm.channel === 'EMAIL' ? { email: norm.normalized } : { phone: norm.normalized };
    const user = await prisma.user.findFirst({ where: userWhere });

    if (!user) {
      return res.status(200).json({
        status: 'success',
        maskedRecipient: norm.channel === 'EMAIL' ? 'recipient@***' : '+91 ***** *****',
        channel: norm.channel,
        deliveryFeedback: 'If an account is associated with this contact, a reset verification code has been dispatched.',
      });
    }

    const result = await requestOtp({
      identifier: norm.normalized,
      channel: norm.channel,
      purpose: 'PASSWORD_RESET',
    });

    return res.status(200).json({
      status: 'success',
      ...result,
    });
  } catch (error: any) {
    if (error.message?.includes('second(s) before requesting')) {
      return res.status(429).json({ status: 'fail', message: error.message });
    }
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to request password reset code.' });
  }
});

router.post('/forgot-password/reset', rateLimiter(5, 60 * 1000), async (req, res) => {
  const { resetToken, newPassword, confirmPassword } = req.body;

  if (!resetToken || !newPassword) {
    return res.status(400).json({ status: 'fail', message: 'Reset token and new password are required.' });
  }

  if (typeof newPassword !== 'string' || newPassword.length < 12) {
    return res.status(400).json({ status: 'fail', message: 'Password must be at least 12 characters long.' });
  }

  if (confirmPassword && newPassword !== confirmPassword) {
    return res.status(400).json({ status: 'fail', message: 'Password confirmation does not match.' });
  }

  try {
    let decoded: any;
    try {
      decoded = jwt.verify(resetToken, JWT_SECRET);
    } catch {
      return res.status(400).json({ status: 'fail', message: 'Invalid or expired password reset token. Please request a new code.' });
    }

    if (decoded.purpose !== 'PASSWORD_RESET' || !decoded.id) {
      return res.status(400).json({ status: 'fail', message: 'Invalid token purpose.' });
    }

    const user = await prisma.user.findUnique({ where: { id: decoded.id } });
    if (!user) {
      return res.status(404).json({ status: 'fail', message: 'User account not found.' });
    }

    const salt = bcrypt.genSaltSync(12);
    const passwordHash = bcrypt.hashSync(newPassword, salt);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    await revokeAllUserTokens(user.id);
    await logSecurityEvent('PASSWORD_RESET_SUCCESS', user.id, { ip: req.ip });

    return res.status(200).json({
      status: 'success',
      message: 'Password has been successfully updated. You may now log in with your new password.',
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to reset password.' });
  }
});

// -----------------------------------------------------------------------------
// 13. SEPARATE ONBOARDING: DRIVER ONBOARDING
// -----------------------------------------------------------------------------
router.post('/onboard/driver', rateLimiter(5, 60 * 1000), async (req, res) => {
  const {
    name,
    email,
    phone,
    password,
    confirmPassword,
    licenseNumber,
    licenseExpiry,
    organizationType,
    organizationId,
    badgeNumber,
    documents,
  } = req.body;

  if (!name || name.trim().length < 2) {
    return res.status(400).json({ status: 'fail', message: 'Driver full name is required.' });
  }
  if (!email || !email.includes('@')) {
    return res.status(400).json({ status: 'fail', message: 'Valid email address is required.' });
  }
  if (!phone) {
    return res.status(400).json({ status: 'fail', message: 'Mobile number is required.' });
  }
  const phoneRes = normalizeTrustedContactPhone(phone);
  if (!phoneRes.isValid) {
    return res.status(400).json({ status: 'fail', message: phoneRes.error });
  }
  if (!password || password.length < 12) {
    return res.status(400).json({ status: 'fail', message: 'Password must be at least 12 characters long.' });
  }
  if (confirmPassword && password !== confirmPassword) {
    return res.status(400).json({ status: 'fail', message: 'Password confirmation does not match.' });
  }
  if (!licenseNumber || licenseNumber.trim().length < 5) {
    return res.status(400).json({ status: 'fail', message: 'Valid driving license number is required.' });
  }
  if (!licenseExpiry) {
    return res.status(400).json({ status: 'fail', message: 'Driving license expiry date is required.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: USER_RELATIONS_INCLUDE,
  });
  if (existing) {
    const canRecoverDriver =
      normalizeRole(String(existing.role)) === Role.DRIVER &&
      existing.isActive &&
      !existing.isSuspended &&
      existing.passwordHash &&
      existing.passwordHash !== 'SUPABASE_MANAGED_AUTH' &&
      bcrypt.compareSync(password, existing.passwordHash);

    if (canRecoverDriver) {
      const normalizedOrgType = organizationType || 'INDEPENDENT';
      const resolvedOrgId =
        normalizedOrgType !== 'INDEPENDENT' && organizationId && String(organizationId).trim().length > 0
          ? String(organizationId).trim()
          : null;

      let driverProfile = existing.driverProfile;
      if (!driverProfile) {
        driverProfile = await prisma.driverProfile.create({
          data: {
            userId: existing.id,
            licenseNumber: licenseNumber.trim().toUpperCase(),
            licenseExpiry: new Date(licenseExpiry),
            verificationState: VerificationState.PENDING_REVIEW,
            organizationType: normalizedOrgType,
            hospitalId: normalizedOrgType === 'HOSPITAL' ? resolvedOrgId : null,
            operatorId: normalizedOrgType === 'PRIVATE_OPERATOR' ? resolvedOrgId : null,
            membershipStatus: 'PENDING',
            isDispatchEligible: false,
            isDemo: false,
          },
        });
      }

      const freshDriverUser = await prisma.user.findUnique({
        where: { id: existing.id },
        include: USER_RELATIONS_INCLUDE,
      });
      const activeDriver = freshDriverUser || { ...existing, driverProfile };
      const { accessToken, refreshToken } = generateTokens({
        id: activeDriver.id,
        email: activeDriver.email,
        role: activeDriver.role,
        name: activeDriver.name,
      });

      setRefreshTokenCookie(res, refreshToken);
      await logSecurityEvent('DRIVER_REGISTRATION_RECOVERED_LOGIN', activeDriver.id, { email: normalizedEmail, ip: req.ip });

      const safeUser = sanitizeAuthUser(activeDriver);
      return res.status(200).json({
        status: 'success',
        recovered: true,
        message: 'Existing driver account found and signed in.',
        token: accessToken,
        user: safeUser,
        driverProfile,
        isDispatchEligible: Boolean(driverProfile?.isDispatchEligible),
      });
    }

    return res.status(409).json({
      status: 'fail',
      message: 'An account with this email address already exists. Please sign in on the Login page.',
    });
  }
  const existingPhone = await prisma.user.findFirst({ where: { phone: phoneRes.normalized! } });
  if (existingPhone) {
    return res.status(400).json({ status: 'fail', message: 'An account with this phone number already exists.' });
  }

  const normalizedOrgType = organizationType || 'INDEPENDENT';
  const resolvedOrgId =
    normalizedOrgType !== 'INDEPENDENT' && organizationId && String(organizationId).trim().length > 0
      ? String(organizationId).trim()
      : null;

  if (normalizedOrgType === 'HOSPITAL' && resolvedOrgId) {
    const targetHospital = await prisma.hospital.findUnique({ where: { id: resolvedOrgId } });
    if (!targetHospital) {
      return res.status(400).json({ status: 'fail', message: 'Selected hospital organization does not exist.' });
    }
  } else if (normalizedOrgType === 'PRIVATE_OPERATOR' && resolvedOrgId) {
    const targetOperator = await prisma.ambulanceOperator.findUnique({ where: { id: resolvedOrgId } });
    if (!targetOperator) {
      return res.status(400).json({ status: 'fail', message: 'Selected ambulance operator organization does not exist.' });
    }
  }

  const salt = bcrypt.genSaltSync(12);
  const passwordHash = bcrypt.hashSync(password, salt);

  const { newUser, driverProfile } = await prisma.$transaction(async (tx) => {
    const createdUser = await tx.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        phone: phoneRes.normalized!,
        isPhoneVerified: false,
        passwordHash,
        role: Role.DRIVER,
        isActive: true,
        isSuspended: false,
        hospitalId: normalizedOrgType === 'HOSPITAL' ? resolvedOrgId : null,
        operatorId: normalizedOrgType === 'PRIVATE_OPERATOR' ? resolvedOrgId : null,
      },
    });

    const createdProfile = await tx.driverProfile.create({
      data: {
        userId: createdUser.id,
        licenseNumber: licenseNumber.trim().toUpperCase(),
        licenseExpiry: new Date(licenseExpiry),
        verificationState: VerificationState.PENDING_REVIEW,
        organizationType: normalizedOrgType,
        hospitalId: normalizedOrgType === 'HOSPITAL' ? resolvedOrgId : null,
        operatorId: normalizedOrgType === 'PRIVATE_OPERATOR' ? resolvedOrgId : null,
        membershipStatus: 'PENDING',
        isDispatchEligible: false,
        isDemo: false,
      },
    });

    if (tx.driverVerificationApplication) {
      await tx.driverVerificationApplication.create({
        data: {
          driverUserId: createdUser.id,
          fullName: name.trim(),
          phone: phoneRes.normalized!,
          licenseNumber: licenseNumber.trim().toUpperCase(),
          licenseExpiry: new Date(licenseExpiry),
          badgeNumber: badgeNumber ? String(badgeNumber).trim() : null,
          organizationType: normalizedOrgType,
          organizationId: resolvedOrgId || 'INDEPENDENT',
          documents: documents && typeof documents === 'object' ? documents : {},
          status: 'SUBMITTED',
        },
      });
    }

    return { newUser: createdUser, driverProfile: createdProfile };
  });

  const freshDriverUser = await prisma.user.findUnique({
    where: { id: newUser.id },
    include: USER_RELATIONS_INCLUDE,
  });

  const { accessToken, refreshToken } = generateTokens({
    id: newUser.id,
    email: newUser.email,
    role: newUser.role,
    name: newUser.name,
  });

  setRefreshTokenCookie(res, refreshToken);
  await logSecurityEvent('DRIVER_ONBOARDING_SUBMITTED', newUser.id, { email: normalizedEmail, ip: req.ip });

  const { passwordHash: _, ...safeUser } = freshDriverUser || { ...newUser, driverProfile };
  return res.status(201).json({
    status: 'success',
    message: 'Driver onboarding submitted. Account is pending document verification and organization approval.',
    token: accessToken,
    user: safeUser,
    driverProfile,
    isDispatchEligible: false,
  });
});

// -----------------------------------------------------------------------------
// 14. SEPARATE ONBOARDING: HOSPITAL ONBOARDING
// -----------------------------------------------------------------------------
router.post('/onboard/hospital', rateLimiter(5, 60 * 1000), async (req, res) => {
  const hospitalName = req.body.hospitalName;
  const address = req.body.address;
  const city = req.body.city;
  const state = req.body.state;
  const contactPhone = req.body.contactPhone || req.body.phone;
  const adminName = req.body.adminName || req.body.name;
  const adminEmail = req.body.adminEmail || req.body.email;
  const password = req.body.password;
  const confirmPassword = req.body.confirmPassword;

  if (!hospitalName || !address || !contactPhone || !adminName || !adminEmail || !password) {
    return res.status(400).json({ status: 'fail', message: 'All hospital facility and administrator fields are required.' });
  }

  const phoneRes = normalizeIndianPhone(contactPhone);
  if (!phoneRes.isValid) {
    return res.status(400).json({ status: 'fail', message: phoneRes.error });
  }

  if (password.length < 12) {
    return res.status(400).json({ status: 'fail', message: 'Password must be at least 12 characters long.' });
  }

  if (confirmPassword && password !== confirmPassword) {
    return res.status(400).json({ status: 'fail', message: 'Password confirmation does not match.' });
  }

  const normalizedEmail = adminEmail.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existing) {
    return res.status(400).json({ status: 'fail', message: 'An account with this administrator email already exists.' });
  }

  const salt = bcrypt.genSaltSync(12);
  const passwordHash = bcrypt.hashSync(password, salt);

  const user = await prisma.user.create({
    data: {
      name: adminName.trim(),
      email: normalizedEmail,
      phone: phoneRes.normalized!,
      passwordHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
      isSuspended: false,
    },
  });

  const hospLat = req.body.lat !== undefined && !isNaN(parseFloat(req.body.lat)) ? parseFloat(req.body.lat) : 21.1458;
  const hospLng = req.body.lng !== undefined && !isNaN(parseFloat(req.body.lng)) ? parseFloat(req.body.lng) : 79.0882;
  const registrationNumber = req.body.registrationNumber;
  const facilityType = req.body.facilityType || 'Multi-Specialty Hospital';
  const documents = Array.isArray(req.body.documents) ? req.body.documents : [];
  const specialties = Array.isArray(req.body.specialties) ? req.body.specialties : ['Emergency & Trauma', 'ICU / Critical Care'];

  const configuredCategories = {
    facilityType,
    registrationNumber: registrationNumber || null,
    documents,
    emergencyDeskPhone: phoneRes.normalized!,
    operatingHours: {
      emergency: '24x7 Emergency Services Active',
      opd: '08:00 AM - 08:00 PM (Mon - Sat)',
      traumaDesk: '24x7 Continuous Standby',
    },
    supportedFacilities: ['24x7 Emergency ER', 'ICU / Critical Care', 'Blood Bank Access', 'Diagnostic CT/X-Ray'],
  };

  const hospital = await prisma.hospital.create({
    data: {
      name: hospitalName.trim(),
      address: address.trim(),
      contactNumber: phoneRes.normalized!,
      city: city ? city.trim() : 'Nagpur',
      state: state ? state.trim() : 'Maharashtra',
      lat: hospLat,
      lng: hospLng,
      adminUserId: user.id,
      availableBeds: 0,
      totalBeds: 0,
      verificationState: VerificationState.PENDING_REVIEW,
      specialties,
      configuredCategories,
      isDemo: false,
    },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { hospitalId: hospital.id },
  });

  try {
    if ((prisma as any).hospitalOnboardingApplication) {
      await (prisma as any).hospitalOnboardingApplication.create({
        data: {
          hospitalName: hospitalName.trim(),
          registrationNumber: registrationNumber ? String(registrationNumber).trim() : 'CEA-PENDING-REVIEW',
          contactPersonName: adminName.trim(),
          designation: 'Hospital Administrator',
          contactPhone: phoneRes.normalized!,
          email: normalizedEmail,
          address: address.trim(),
          city: city ? city.trim() : 'Nagpur',
          district: 'Nagpur',
          state: state ? state.trim() : 'Maharashtra',
          lat: hospLat,
          lng: hospLng,
          servicesOffered: specialties,
          bedCapacityTotal: 0,
          bedCapacityIcu: 0,
          bedCapacityEr: 0,
          documents,
          status: 'SUBMITTED',
          applicantUserId: user.id,
        },
      });
    }
  } catch {
    // Continue
  }

  const { accessToken, refreshToken } = generateTokens({
    id: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
  });

  setRefreshTokenCookie(res, refreshToken);
  await logSecurityEvent('HOSPITAL_ONBOARDING_SUBMITTED', user.id, { hospitalId: hospital.id, ip: req.ip });

  const { passwordHash: _, ...safeUser } = user;
  return res.status(201).json({
    status: 'success',
    message: 'Hospital facility onboarding submitted. Status is pending administrative verification.',
    token: accessToken,
    tokens: { accessToken, refreshToken },
    user: { ...safeUser, hospitalId: hospital.id },
    hospital,
  });
});

// -----------------------------------------------------------------------------
// 15. SEPARATE ONBOARDING: PRIVATE AMBULANCE OPERATOR ONBOARDING
// -----------------------------------------------------------------------------
router.post('/onboard/operator', rateLimiter(5, 60 * 1000), async (req, res) => {
  const operatorName = req.body.operatorName;
  const tradeLicense = req.body.tradeLicense;
  const contactPhone = req.body.contactPhone || req.body.phone;
  const email = req.body.email || req.body.adminEmail;
  const address = req.body.address;
  const city = req.body.city;
  const state = req.body.state;
  const adminName = req.body.adminName || req.body.name;
  const password = req.body.password;
  const confirmPassword = req.body.confirmPassword;

  if (!operatorName || !tradeLicense || !contactPhone || !email || !adminName || !password) {
    return res.status(400).json({ status: 'fail', message: 'All operator organization and administrator fields are required.' });
  }

  const phoneRes = normalizeIndianPhone(contactPhone);
  if (!phoneRes.isValid) {
    return res.status(400).json({ status: 'fail', message: phoneRes.error });
  }

  if (password.length < 12) {
    return res.status(400).json({ status: 'fail', message: 'Password must be at least 12 characters long.' });
  }

  if (confirmPassword && password !== confirmPassword) {
    return res.status(400).json({ status: 'fail', message: 'Password confirmation does not match.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existing) {
    return res.status(400).json({ status: 'fail', message: 'An account with this administrator email already exists.' });
  }

  const salt = bcrypt.genSaltSync(12);
  const passwordHash = bcrypt.hashSync(password, salt);

  const user = await prisma.user.create({
    data: {
      name: adminName.trim(),
      email: normalizedEmail,
      phone: phoneRes.normalized!,
      passwordHash,
      role: Role.OPERATOR_ADMIN,
      isActive: true,
      isSuspended: false,
    },
  });

  const operator = await prisma.ambulanceOperator.create({
    data: {
      name: operatorName.trim(),
      tradeLicense: tradeLicense.trim().toUpperCase(),
      contactPhone: phoneRes.normalized!,
      email: normalizedEmail,
      address: address ? address.trim() : (city ? `${city.trim()} Fleet Operations Base` : 'Fleet Operations Yard'),
      city: city ? city.trim() : 'Nagpur',
      state: state ? state.trim() : 'Maharashtra',
      adminUserId: user.id,
      verificationState: VerificationState.PENDING_REVIEW,
      isDemo: false,
    },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { operatorId: operator.id },
  });

  const { accessToken, refreshToken } = generateTokens({
    id: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
  });

  setRefreshTokenCookie(res, refreshToken);
  await logSecurityEvent('OPERATOR_ONBOARDING_SUBMITTED', user.id, { operatorId: operator.id, ip: req.ip });

  const { passwordHash: _, ...safeUser } = user;
  return res.status(201).json({
    status: 'success',
    message: 'Private ambulance operator onboarding submitted. Status is pending administrative verification.',
    token: accessToken,
    tokens: { accessToken, refreshToken },
    user: { ...safeUser, operatorId: operator.id },
    operator,
  });
});

// -----------------------------------------------------------------------------
// 16. ONBOARDING STATUS (Role-Specific Progress & Incomplete Checklist)
// -----------------------------------------------------------------------------
router.get('/onboarding-status', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) {
    return res.status(401).json({ status: 'fail', message: 'Unauthorized.' });
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    include: {
      driverProfile: {
        include: { assignments: { where: { isCurrent: true } } },
      },
      hospital: true,
      managedOperator: true,
      patientProfile: true,
    },
  });

  if (!user) {
    return res.status(404).json({ status: 'fail', message: 'User not found.' });
  }

  const missingSteps: string[] = [];

  if (user.role === Role.DRIVER) {
    const dp = user.driverProfile;
    const isDevDemoDriver = isLocalDevDemoDriverAccount(user.email);
    const isVerified = isDevDemoDriver || dp?.verificationState === VerificationState.VERIFIED;
    const isMembershipApproved = isDevDemoDriver || dp?.membershipStatus === 'APPROVED';
    const hasVehicle = isDevDemoDriver || (dp?.assignments?.length || 0) > 0;

    if (!isVerified) missingSteps.push('Official driving license and identity verification pending review.');
    if (!isMembershipApproved) missingSteps.push('Organization (Hospital/Operator) membership approval pending.');
    if (!hasVehicle) missingSteps.push('No verified ambulance vehicle currently assigned.');

    return res.status(200).json({
      status: 'success',
      role: 'DRIVER',
      verificationState: isVerified ? VerificationState.VERIFIED : (dp?.verificationState || VerificationState.NOT_SUBMITTED),
      membershipStatus: isMembershipApproved ? 'APPROVED' : (dp?.membershipStatus || 'PENDING'),
      isDispatchEligible: isVerified && isMembershipApproved && hasVehicle && !user.isSuspended,
      checklist: {
        accountActive: user.isActive && !user.isSuspended,
        phoneVerified: isDevDemoDriver || user.isPhoneVerified,
        licenseSubmitted: isDevDemoDriver || !!dp?.licenseNumber,
        driverVerified: isVerified,
        organizationApproved: isMembershipApproved,
        vehicleAssigned: hasVehicle,
      },
      missingSteps,
    });
  }

  if (user.role === Role.ADMIN_HOSPITAL) {
    const hosp = user.hospital;
    const isVerified = hosp?.verificationState === VerificationState.VERIFIED;
    if (!isVerified) missingSteps.push('Hospital establishment registration certificate verification pending.');

    return res.status(200).json({
      status: 'success',
      role: 'ADMIN_HOSPITAL',
      hospitalName: hosp?.name,
      hospital: hosp,
      verificationState: hosp?.verificationState || VerificationState.NOT_SUBMITTED,
      isOperationallyReady: isVerified,
      checklist: {
        accountActive: user.isActive && !user.isSuspended,
        hospitalLinked: !!hosp,
        hospitalVerified: isVerified,
      },
      missingSteps,
    });
  }

  if (user.role === Role.OPERATOR_ADMIN) {
    const op = user.managedOperator;
    const isVerified = op?.verificationState === VerificationState.VERIFIED;
    if (!isVerified) missingSteps.push('Private ambulance operator trade license verification pending.');

    return res.status(200).json({
      status: 'success',
      role: 'OPERATOR_ADMIN',
      operatorName: op?.name,
      operator: op,
      verificationState: op?.verificationState || VerificationState.NOT_SUBMITTED,
      isOperationallyReady: isVerified,
      checklist: {
        accountActive: user.isActive && !user.isSuspended,
        operatorLinked: !!op,
        operatorVerified: isVerified,
      },
      missingSteps,
    });
  }

  // Default: PATIENT
  if (!user.isPhoneVerified) missingSteps.push('Verify Indian phone number via OTP.');
  return res.status(200).json({
    status: 'success',
    role: 'PATIENT',
    isPhoneVerified: user.isPhoneVerified,
    checklist: {
      accountActive: user.isActive && !user.isSuspended,
      phoneVerified: user.isPhoneVerified,
      profileComplete: !!user.patientProfile,
    },
    missingSteps,
  });
});

// -----------------------------------------------------------------------------
// 17. DRIVER DISPATCH ELIGIBILITY CHECK
// -----------------------------------------------------------------------------
router.get('/driver-eligibility/:driverId', authenticate, async (req: AuthRequest, res) => {
  const { driverId } = req.params;
  if (!req.user) {
    return res.status(401).json({ status: 'fail', message: 'Authentication required' });
  }

  let isAuthorized = req.user.role === Role.SUPER_ADMIN || (req.user.role === Role.DRIVER && req.user.id === driverId);

  if (!isAuthorized && req.user.role === Role.ADMIN_HOSPITAL) {
    const adminHospital =
      (await prisma.hospital.findUnique({ where: { adminUserId: req.user.id } })) ||
      (req.user.hospitalId ? await prisma.hospital.findUnique({ where: { id: req.user.hospitalId } }) : null);
    if (adminHospital) {
      const [driverUser, assignedAmb] = await Promise.all([
        prisma.user.findUnique({ where: { id: driverId }, select: { hospitalId: true } }),
        prisma.ambulance.findFirst({ where: { driverId, hospitalId: adminHospital.id } }),
      ]);
      if (assignedAmb || driverUser?.hospitalId === adminHospital.id) {
        isAuthorized = true;
      }
    }
  } else if (!isAuthorized && req.user.role === Role.OPERATOR_ADMIN) {
    const operator = await prisma.ambulanceOperator.findUnique({ where: { adminUserId: req.user.id } });
    if (operator) {
      const [driverProfile, assignedAmb] = await Promise.all([
        prisma.driverProfile.findUnique({ where: { userId: driverId } }),
        prisma.ambulance.findFirst({ where: { driverId, operatorId: operator.id } }),
      ]);
      if (assignedAmb || (driverProfile as any)?.operatorId === operator.id) {
        isAuthorized = true;
      }
    }
  }

  if (!isAuthorized) {
    return res.status(403).json({
      status: 'fail',
      code: 'FORBIDDEN_DRIVER_ELIGIBILITY',
      message: 'Forbidden: You are not authorized to inspect this driver eligibility status.',
    });
  }

  const result = await evaluateDriverDispatchEligibility(driverId);
  return res.status(200).json({
    status: 'success',
    ...result,
  });
});

// -----------------------------------------------------------------------------
// 19. LOGIN-FREE TWO-PHONE DEMO MODE (Strictly gated by DEMO_MODE=true)
// -----------------------------------------------------------------------------
const DEMO_PATIENT_EMAIL = 'demo.patient@lifelink.demo';
const DEMO_DRIVER_EMAIL = 'demo.driver@lifelink.demo';
const DEMO_OPERATOR_EMAIL = 'demo.fleet@lifelink.demo';

function isDemoModeEnabled(): boolean {
  return process.env.DEMO_MODE === 'true';
}

router.get('/demo/status', (_req, res) => {
  const enabled = isDemoModeEnabled();
  return res.status(200).json({
    status: 'success',
    enabled,
    roles: enabled ? [Role.PATIENT, Role.DRIVER] : [],
    notice: enabled
      ? 'Demo mode active: synthetic test data only — not real medical or emergency data.'
      : 'Demo mode is disabled.',
  });
});

router.post('/demo-login', rateLimiter(20, 60 * 1000), async (req, res) => {
  if (!isDemoModeEnabled()) {
    return res.status(403).json({
      status: 'fail',
      code: 'DEMO_MODE_DISABLED',
      message: 'Demo mode is disabled on this server.',
    });
  }

  if (!JWT_SECRET) {
    return res.status(500).json({ status: 'error', message: 'Authentication service configuration error.' });
  }

  const requestedRole = normalizeRole(String(req.body?.role || ''));
  if (requestedRole !== Role.PATIENT && requestedRole !== Role.DRIVER) {
    return res.status(403).json({
      status: 'fail',
      code: 'DEMO_ROLE_FORBIDDEN',
      message: 'Demo mode only allows Demo Patient or Demo Ambulance Driver access. Hospital, doctor, and admin portals remain restricted.',
    });
  }

  try {
    let demoUser: any;

    if (requestedRole === Role.PATIENT) {
      const existing = await prisma.user.findUnique({
        where: { email: DEMO_PATIENT_EMAIL },
        include: USER_RELATIONS_INCLUDE,
      });

      if (existing) {
        demoUser = existing;
      } else {
        demoUser = await prisma.user.create({
          data: {
            name: 'Demo Patient (Two-Phone Demo)',
            email: DEMO_PATIENT_EMAIL,
            passwordHash: 'DEMO_MODE_NO_PASSWORD_LOGIN',
            role: Role.PATIENT,
            phone: '+919900000001',
            isEmailVerified: true,
            isPhoneVerified: true,
            verificationMethod: 'DEMO_MODE',
            isActive: true,
            isSuspended: false,
            patientProfile: {
              create: {
                bloodGroup: 'O+',
                allergies: 'None (Synthetic Demo Record)',
                emergencyContactName: 'Demo Contact',
                emergencyContactPhone: '+919900000009',
                medicalNotes: 'Synthetic demo patient profile — not real medical or emergency data.',
              },
            },
          },
          include: USER_RELATIONS_INCLUDE,
        });
      }
    } else {
      // Ensure isolated demo fleet operator + verified demo driver + demo ALS ambulance
      let demoDriver = await prisma.user.findUnique({
        where: { email: DEMO_DRIVER_EMAIL },
        include: USER_RELATIONS_INCLUDE,
      });

      if (!demoDriver) {
        demoDriver = await prisma.user.create({
          data: {
            name: 'Demo Ambulance Driver (DEMO-108)',
            email: DEMO_DRIVER_EMAIL,
            passwordHash: 'DEMO_MODE_NO_PASSWORD_LOGIN',
            role: Role.DRIVER,
            phone: '+919900000002',
            isEmailVerified: true,
            isPhoneVerified: true,
            verificationMethod: 'DEMO_MODE',
            isActive: true,
            isSuspended: false,
          },
          include: USER_RELATIONS_INCLUDE,
        });
      }

      let demoOperatorAdmin = await prisma.user.findUnique({
        where: { email: DEMO_OPERATOR_EMAIL },
      });

      if (!demoOperatorAdmin) {
        demoOperatorAdmin = await prisma.user.create({
          data: {
            name: 'Demo Fleet Coordinator',
            email: DEMO_OPERATOR_EMAIL,
            passwordHash: 'DEMO_MODE_NO_PASSWORD_LOGIN',
            role: Role.OPERATOR_ADMIN,
            isActive: true,
            isSuspended: false,
          },
        });
      }

      let demoOperator = await prisma.ambulanceOperator.findFirst({
        where: { adminUserId: demoOperatorAdmin.id },
      });

      if (!demoOperator) {
        demoOperator = await prisma.ambulanceOperator.create({
          data: {
            name: 'LifeLink Demo Ambulance Fleet (Nagpur)',
            tradeLicense: 'DEMO-MH31-OP-001',
            contactPhone: '+919900000002',
            email: DEMO_OPERATOR_EMAIL,
            city: 'Nagpur',
            state: 'Maharashtra',
            address: 'Sitabuldi, Nagpur (Demo)',
            verificationState: 'VERIFIED',
            adminUserId: demoOperatorAdmin.id,
            isDemo: true,
          },
        });
      }

      if (demoDriver.operatorId !== demoOperator.id) {
        await prisma.user.update({
          where: { id: demoDriver.id },
          data: { operatorId: demoOperator.id },
        });
      }

      let savedDriverProfile = await prisma.driverProfile.findUnique({
        where: { userId: demoDriver.id },
      });

      if (!savedDriverProfile) {
        savedDriverProfile = await prisma.driverProfile.create({
          data: {
            userId: demoDriver.id,
            operatorId: demoOperator.id,
            licenseNumber: 'DEMO-MH31-2026',
            licenseExpiry: new Date('2028-12-31T00:00:00.000Z'),
            verificationState: 'VERIFIED',
            membershipStatus: 'APPROVED',
            isDispatchEligible: true,
            isDemo: true,
          },
        });
      } else if (
        !savedDriverProfile.isDispatchEligible ||
        !savedDriverProfile.isDemo ||
        savedDriverProfile.verificationState !== 'VERIFIED' ||
        savedDriverProfile.membershipStatus !== 'APPROVED'
      ) {
        savedDriverProfile = await prisma.driverProfile.update({
          where: { userId: demoDriver.id },
          data: {
            operatorId: demoOperator.id,
            verificationState: 'VERIFIED',
            membershipStatus: 'APPROVED',
            isDispatchEligible: true,
            isDemo: true,
          },
        });
      }

      let savedAmb = await prisma.ambulance.findFirst({
        where: { driverId: demoDriver.id },
      });

      // Ensure no stale seeded demo ambulance steals offers from the active one-tap demo driver
      await prisma.ambulance.updateMany({
        where: {
          isDemo: true,
          driverId: { not: demoDriver.id },
        },
        data: { isAvailable: false },
      });

      if (!savedAmb) {
        savedAmb = await prisma.ambulance.create({
          data: {
            vehicleNumber: 'DEMO-MH31-108',
            ambulanceType: 'ADVANCED_LIFE_SUPPORT',
            operatorId: demoOperator.id,
            driverId: demoDriver.id,
            isAvailable: true,
            currentLat: 21.1458,
            currentLng: 79.0882,
            lastUpdated: new Date(),
            verificationState: 'VERIFIED',
            verificationStatus: 'APPROVED',
            maintenanceStatus: 'OPERATIONAL',
            isDemo: true,
          },
        });
      } else {
        savedAmb = await prisma.ambulance.update({
          where: { id: savedAmb.id },
          data: {
            isDemo: true,
            isAvailable: true,
            lastUpdated: new Date(),
            verificationState: 'VERIFIED',
            verificationStatus: 'APPROVED',
            maintenanceStatus: 'OPERATIONAL',
          },
        });
      }

      const existingAssignment = await prisma.driverVehicleAssignment.findFirst({
        where: {
          driverId: savedDriverProfile.id,
          ambulanceId: savedAmb.id,
          isCurrent: true,
        },
      });

      if (!existingAssignment) {
        await prisma.driverVehicleAssignment.create({
          data: {
            driverId: savedDriverProfile.id,
            ambulanceId: savedAmb.id,
            isCurrent: true,
          },
        });
      }

      demoUser = await prisma.user.findUnique({
        where: { id: demoDriver.id },
        include: USER_RELATIONS_INCLUDE,
      });
    }

    const demoToken = jwt.sign(
      {
        id: demoUser.id,
        email: demoUser.email,
        role: normalizeRole(demoUser.role),
        name: demoUser.name,
        operatorId: demoUser.operatorId || undefined,
        isDemoSession: true,
      },
      JWT_SECRET,
      { expiresIn: '2h' }
    );

    await logSecurityEvent('DEMO_SESSION_ISSUED', demoUser.id, {
      role: normalizeRole(demoUser.role),
      ip: req.ip,
    });

    return res.status(200).json({
      status: 'success',
      isDemoSession: true,
      expiresInSeconds: 7200,
      notice: 'Demo session active (synthetic data only — not real medical or emergency data).',
      token: demoToken,
      user: {
        ...sanitizeAuthUser(demoUser),
        isDemoSession: true,
      },
    });
  } catch (error: any) {
    console.error('[Demo Mode] Failed to create demo session:', error);
    return res.status(500).json({
      status: 'error',
      message: error?.message || 'Unable to start demo session.',
    });
  }
});

// -----------------------------------------------------------------------------
// 20. DIRECT GUEST PATIENT LOGIN (No email, password, or OTP required)
// -----------------------------------------------------------------------------
router.post('/guest-login', rateLimiter(15, 60 * 1000), async (req, res) => {
  if (!JWT_SECRET) {
    return res.status(500).json({ status: 'error', message: 'Authentication service configuration error.' });
  }

  const requestedRole = req.body?.role ? normalizeRole(String(req.body.role)) : Role.PATIENT;

  try {
    if (requestedRole === Role.ADMIN_HOSPITAL || requestedRole === Role.DOCTOR) {
      if (!isDemoModeEnabled() || process.env.NODE_ENV === 'production') {
        return res.status(403).json({
          status: 'fail',
          message: 'Guest portal preview for Hospital and Doctor consoles is only available in local Demo Mode.',
        });
      }

      let portalUser: any = null;

      if (requestedRole === Role.ADMIN_HOSPITAL) {
        portalUser =
          (await prisma.user.findFirst({
            where: { role: Role.ADMIN_HOSPITAL, isActive: true, isSuspended: false, hospital: { isNot: null } },
            include: USER_RELATIONS_INCLUDE,
          })) ||
          (await prisma.user.findFirst({
            where: { role: Role.ADMIN_HOSPITAL, isActive: true, isSuspended: false },
            include: USER_RELATIONS_INCLUDE,
          }));

        if (!portalUser) {
          portalUser = await prisma.user.create({
            data: {
              name: 'Demo Hospital Admin',
              email: 'demo.hospital@lifelink.demo',
              passwordHash: 'GUEST_DIRECT_ACCESS_NO_PASSWORD',
              role: Role.ADMIN_HOSPITAL,
              isEmailVerified: true,
              isActive: true,
              isSuspended: false,
            },
            include: USER_RELATIONS_INCLUDE,
          });
        }
      } else {
        portalUser = await prisma.user.findFirst({
          where: { role: Role.DOCTOR, isActive: true, isSuspended: false, doctorProfile: { isNot: null } },
          include: USER_RELATIONS_INCLUDE,
        });

        if (!portalUser) {
          const fallbackHospital = await prisma.hospital.findFirst({
            where: { verificationState: VerificationState.VERIFIED },
            select: { id: true },
          }) || (await prisma.hospital.findFirst({ select: { id: true } }));

          if (!fallbackHospital) {
            return res.status(503).json({
              status: 'error',
              message: 'No hospital record exists yet to attach a demo doctor profile.',
            });
          }

          const existingDemoDocUser = await prisma.user.findUnique({
            where: { email: 'demo.doctor@lifelink.demo' },
            include: USER_RELATIONS_INCLUDE,
          });

          if (existingDemoDocUser) {
            portalUser = existingDemoDocUser;
          } else {
            portalUser = await prisma.user.create({
              data: {
                name: 'Dr. Demo Specialist',
                email: 'demo.doctor@lifelink.demo',
                passwordHash: 'GUEST_DIRECT_ACCESS_NO_PASSWORD',
                role: Role.DOCTOR,
                hospitalId: fallbackHospital.id,
                isEmailVerified: true,
                isActive: true,
                isSuspended: false,
                doctorProfile: {
                  create: {
                    hospitalId: fallbackHospital.id,
                    name: 'Dr. Demo Specialist',
                    specialization: 'Emergency Medicine',
                    qualifications: 'MBBS, MD (Emergency Medicine)',
                    registrationNumber: 'DEMO-MMC-2026-108',
                    registrationAuthority: 'Maharashtra Medical Council',
                    experienceYears: 8,
                    consultationFee: 500,
                    verificationStatus: 'VERIFIED',
                    bookingEnabled: true,
                    isActive: true,
                  },
                },
              },
              include: USER_RELATIONS_INCLUDE,
            });
          }
        }
      }

      const { refreshToken } = generateTokens({
        id: portalUser.id,
        email: portalUser.email,
        role: portalUser.role,
        name: portalUser.name,
        hospitalId: portalUser.hospital?.id || portalUser.hospitalId || undefined,
        doctorId: portalUser.doctorProfile?.id || undefined,
      });
      setRefreshTokenCookie(res, refreshToken);

      const guestToken = jwt.sign(
        {
          id: portalUser.id,
          email: portalUser.email,
          role: portalUser.role,
          name: portalUser.name,
          hospitalId: portalUser.hospital?.id || portalUser.hospitalId || undefined,
          doctorId: portalUser.doctorProfile?.id || undefined,
          isGuestSession: true,
        },
        JWT_SECRET,
        { expiresIn: '4h' },
      );

      await logSecurityEvent('GUEST_PORTAL_LOGIN', portalUser.id, {
        role: portalUser.role,
        ip: req.ip,
      });

      return res.status(200).json({
        status: 'success',
        isGuestSession: true,
        expiresInSeconds: 14400,
        token: guestToken,
        user: {
          ...sanitizeAuthUser(portalUser),
          isGuestSession: true,
        },
      });
    }

    const guestTag = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const guestEmail = `guest.${guestTag}@lifelink.guest`;

    const guestUser = await prisma.user.create({
      data: {
        name: 'Guest Patient',
        email: guestEmail,
        passwordHash: 'GUEST_DIRECT_ACCESS_NO_PASSWORD',
        role: Role.PATIENT,
        isEmailVerified: true,
        isPhoneVerified: false,
        verificationMethod: 'GUEST_DIRECT_SESSION',
        isActive: true,
        isSuspended: false,
      },
      include: USER_RELATIONS_INCLUDE,
    });

    const guestToken = jwt.sign(
      {
        id: guestUser.id,
        email: guestUser.email,
        role: Role.PATIENT,
        name: guestUser.name,
        isGuestSession: true,
      },
      JWT_SECRET,
      { expiresIn: '4h' },
    );

    await logSecurityEvent('GUEST_DIRECT_LOGIN', guestUser.id, {
      role: Role.PATIENT,
      ip: req.ip,
    });

    return res.status(200).json({
      status: 'success',
      isGuestSession: true,
      expiresInSeconds: 14400,
      token: guestToken,
      user: {
        ...sanitizeAuthUser(guestUser),
        isGuestSession: true,
      },
    });
  } catch (error: any) {
    console.error('[Guest Login] Failed to create guest session:', error?.code || error?.message);
    return res.status(503).json({
      status: 'error',
      message: 'Unable to start guest session right now. Please check database readiness.',
    });
  }
});

export default router;
