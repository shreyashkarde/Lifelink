import { Request, Response, NextFunction } from 'express';
import * as jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import prisma from '../db';
import { verifySupabaseToken, isSupabaseServerConfigured } from '../utils/supabaseClient';
import { normalizeTrustedContactPhone } from '../utils/phoneUtils';

export const USER_RELATIONS_INCLUDE = {
  patientProfile: true,
  driverProfile: true,
  doctorProfile: true,
  ambulance: true,
  hospital: true,
  managedOperator: true,
} as const;

const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'lifelink_jwt_secret_key_2026_super_secure');

export interface AuthUser {
  id: string;
  email: string;
  role: string;
  name: string;
  hospitalId?: string;
  operatorId?: string;
  doctorId?: string;
  isDemoSession?: boolean;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

/**
 * Normalizes role aliases between prompt specification and Prisma schema.
 */
export function normalizeRole(role: string): string {
  const upper = String(role || '').trim().toUpperCase();
  if (upper === 'AMBULANCE_DRIVER' || upper === 'DRIVER') return Role.DRIVER;
  if (upper === 'HOSPITAL_ADMIN' || upper === 'ADMIN_HOSPITAL') return Role.ADMIN_HOSPITAL;
  if (upper === 'PRIVATE_OPERATOR_ADMIN' || upper === 'OPERATOR_ADMIN' || upper === 'ADMIN_OPERATOR') {
    return Role.OPERATOR_ADMIN;
  }
  if (upper === 'SUPER_ADMIN') return Role.SUPER_ADMIN;
  if (upper === 'VERIFICATION_ADMIN') return 'VERIFICATION_ADMIN';
  if (upper === 'PATIENT') return Role.PATIENT;
  if (upper === 'DOCTOR') return Role.DOCTOR;
  return role;
}

async function verifyAndAttachAuthUser(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
  options: { optional: boolean }
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    if (options.optional) {
      req.user = undefined;
      return next();
    }
    return res.status(401).json({ status: 'fail', message: 'Authorization token required.' });
  }

  const token = authHeader.split(' ')[1]?.trim();
  if (!token) {
    if (options.optional) {
      req.user = undefined;
      return next();
    }
    return res.status(401).json({ status: 'fail', message: 'Authorization token required.' });
  }

  const unverifiedDecoded = jwt.decode(token) as { iss?: unknown } | null;
  const looksLikeSupabaseToken =
    typeof unverifiedDecoded?.iss === 'string' &&
    unverifiedDecoded.iss.toLowerCase().includes('supabase');

  // 1. Supabase Token Verification (if Supabase credentials are configured)
  if (isSupabaseServerConfigured()) {
    let supabaseUser: any = null;
    let supabaseVerifyError: string | null = null;

    try {
      const result = await verifySupabaseToken(token);
      supabaseUser = result.user;
      supabaseVerifyError = result.error;
    } catch (sbEx: any) {
      supabaseVerifyError = sbEx?.message || 'Supabase token verification exception.';
    }

    if (supabaseUser && supabaseUser.id && supabaseUser.email) {
      try {
        const metadata = supabaseUser.user_metadata || {};
        const normalizedMetaPhone = metadata.phone
          ? normalizeTrustedContactPhone(String(metadata.phone))
          : null;
        const safeMetaPhone = normalizedMetaPhone?.isValid ? normalizedMetaPhone.normalized! : undefined;

        // Find existing user by supabaseId or email
        let userRecord = await prisma.user.findUnique({
          where: { supabaseId: supabaseUser.id },
          include: USER_RELATIONS_INCLUDE,
        });

        if (!userRecord) {
          userRecord = await prisma.user.findUnique({
            where: { email: supabaseUser.email.toLowerCase().trim() },
            include: USER_RELATIONS_INCLUDE,
          });

          if (userRecord) {
            const patchData: any = {};
            if (!userRecord.supabaseId) {
              patchData.supabaseId = supabaseUser.id;
              patchData.isEmailVerified = true;
              patchData.verificationMethod = 'SUPABASE_EMAIL_OTP';
            }
            if (!userRecord.phone && safeMetaPhone) {
              patchData.phone = safeMetaPhone;
            }
            if (Object.keys(patchData).length > 0) {
              try {
                userRecord = await prisma.user.update({
                  where: { id: userRecord.id },
                  data: patchData,
                  include: USER_RELATIONS_INCLUDE,
                });
              } catch {
                // Ignore update conflict
              }
            }
          }
        }

        // Idempotently initialize patient record if not found (safe under concurrent requests)
        if (!userRecord) {
          const userName = metadata.name || metadata.full_name || 'Patient';
          const normalizedSbEmail = supabaseUser.email.toLowerCase().trim();
          try {
            userRecord = await prisma.user.create({
              data: {
                name: userName,
                email: normalizedSbEmail,
                phone: safeMetaPhone || null,
                passwordHash: 'SUPABASE_MANAGED_AUTH',
                role: Role.PATIENT,
                isEmailVerified: true,
                verificationMethod: 'SUPABASE_EMAIL_OTP',
                supabaseId: supabaseUser.id,
                patientProfile: {
                  create: {
                    bloodGroup: metadata.bloodGroup || 'O+',
                    allergies: metadata.allergies || null,
                    emergencyContactName: metadata.emergencyContactName || null,
                    emergencyContactPhone: metadata.emergencyContactPhone || safeMetaPhone || null,
                    medicalNotes: metadata.medicalNotes || null,
                  },
                },
              },
              include: USER_RELATIONS_INCLUDE,
            });
          } catch (createErr: any) {
            if (createErr?.code === 'P2002') {
              userRecord =
                (await prisma.user.findUnique({
                  where: { supabaseId: supabaseUser.id },
                  include: USER_RELATIONS_INCLUDE,
                })) ||
                (await prisma.user.findUnique({
                  where: { email: normalizedSbEmail },
                  include: USER_RELATIONS_INCLUDE,
                }));
              if (!userRecord) {
                throw createErr;
              }
            } else {
              throw createErr;
            }
          }
        }

        if (userRecord.isSuspended) {
          return res.status(403).json({
            status: 'fail',
            message: 'Account suspended. Please contact administrator.',
          });
        }
        if (!userRecord.isActive) {
          return res.status(403).json({
            status: 'fail',
            message: 'Account deactivated.',
          });
        }

        req.user = {
          id: userRecord.id,
          email: userRecord.email,
          role: normalizeRole(userRecord.role),
          name: userRecord.name,
          hospitalId: userRecord.hospitalId || undefined,
          operatorId: userRecord.operatorId || undefined,
        };
        return next();
      } catch (dbErr: any) {
        console.error('[Auth] Database error while syncing verified Supabase user:', {
          endpoint: req.originalUrl,
          code: dbErr?.code || 'DB_SYNC_ERROR',
          reason: dbErr?.message || 'Database unavailable',
        });
        return res.status(503).json({
          status: 'error',
          code: 'SYNC_DATABASE_UNAVAILABLE',
          message:
            'Your email was verified, but the LifeLink database is unavailable right now. Please retry without requesting a new OTP.',
        });
      }
    }

    if (looksLikeSupabaseToken) {
      console.error('[Auth] Supabase token verification failed:', {
        endpoint: req.originalUrl,
        reason: supabaseVerifyError || 'Unknown verification failure',
      });
      return res.status(401).json({
        status: 'fail',
        code: 'SUPABASE_TOKEN_INVALID',
        message:
          'Supabase session verification failed on the server. Confirm backend SUPABASE_URL and SUPABASE_ANON_KEY match the frontend Supabase project, or retry with a fresh OTP.',
      });
    }
  } else if (looksLikeSupabaseToken) {
    console.error('[Auth] Received Supabase token but backend Supabase configuration is missing:', {
      endpoint: req.originalUrl,
    });
    return res.status(503).json({
      status: 'error',
      code: 'SUPABASE_NOT_CONFIGURED',
      message:
        'Your email was verified, but the backend Supabase configuration (SUPABASE_URL / SUPABASE_ANON_KEY) is missing. Configure backend/.env, restart the server, and retry.',
    });
  }

  // 2. Legacy / Local LifeLink JWT verification fallback
  if (!JWT_SECRET) {
    return res.status(500).json({ status: 'error', message: 'Authentication service configuration error.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (!decoded || !decoded.id || !decoded.role) {
      return res.status(401).json({ status: 'fail', message: 'Malformed authorization token.' });
    }

    // Verify account is not suspended or deactivated
    const userRecord = await prisma.user.findUnique({ where: { id: decoded.id } });
    if (userRecord) {
      if (userRecord.isSuspended) {
        return res.status(403).json({
          status: 'fail',
          message: 'Account suspended. Please contact administrator.',
        });
      }
      if (!userRecord.isActive) {
        return res.status(403).json({
          status: 'fail',
          message: 'Account deactivated.',
        });
      }
    }

    req.user = {
      id: decoded.id,
      email: decoded.email,
      role: normalizeRole(decoded.role),
      name: decoded.name,
      hospitalId: userRecord?.hospitalId || decoded.hospitalId,
      operatorId: userRecord?.operatorId || decoded.operatorId,
      doctorId: decoded.doctorId || (userRecord as any)?.doctorId,
      isDemoSession: Boolean(decoded.isDemoSession),
    };
    next();
  } catch (error: any) {
    return res.status(401).json({ status: 'fail', message: 'Invalid or expired authorization token.' });
  }
}

/**
 * Authentication middleware: Validates JWT access token (or Supabase token) from Authorization header.
 * Fails closed with 401 if token is missing, expired, or invalid.
 * Fails closed with 403 if account is suspended or deactivated.
 */
export async function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  return verifyAndAttachAuthUser(req, res, next, { optional: false });
}

/**
 * Optional authentication middleware: allows anonymous access when no Bearer token
 * is sent, and uses the exact shared Supabase/JWT verification when a Bearer token is present.
 */
export async function authenticateOptional(req: AuthRequest, res: Response, next: NextFunction) {
  return verifyAndAttachAuthUser(req, res, next, { optional: true });
}

export const requireDoctor = authorize([Role.DOCTOR, Role.SUPER_ADMIN]);

/**
 * Centralized authorization middleware: Enforces role-based permissions.
 * Rejects unauthorized users with HTTP 403.
 */
export function authorize(allowedRoles: (Role | string)[]) {
  const normalizedAllowed = new Set(allowedRoles.map((r) => normalizeRole(String(r))));

  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ status: 'fail', message: 'Authentication required.' });
    }

    const userRole = normalizeRole(req.user.role);
    if (req.user.isDemoSession && userRole !== Role.PATIENT && userRole !== Role.DRIVER) {
      return res.status(403).json({
        status: 'fail',
        code: 'DEMO_ROLE_FORBIDDEN',
        message: 'Forbidden: Demo sessions are strictly restricted to Patient or Driver roles.',
      });
    }
    if (!normalizedAllowed.has(userRole)) {
      return res.status(403).json({
        status: 'fail',
        message: 'Forbidden: Insufficient privileges for this role.',
      });
    }

    next();
  };
}

/**
 * Horizontal privilege protection: Ensures a user can only view or modify their own resource,
 * unless granted SUPER_ADMIN privileges.
 */
export function requireSelfOrAdmin(targetUserIdParam = 'userId') {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ status: 'fail', message: 'Authentication required.' });
    }

    const targetUserId = req.params[targetUserIdParam] || req.body[targetUserIdParam] || req.query[targetUserIdParam];
    if (req.user.role === Role.SUPER_ADMIN || req.user.id === targetUserId) {
      return next();
    }

    return res.status(403).json({
      status: 'fail',
      message: 'Forbidden: You do not have permission to access another user\'s records.',
    });
  };
}

/**
 * Hospital isolation middleware: Restricts hospital administrators to operations
 * within their assigned hospital facility.
 */
export function requireHospitalScope(hospitalIdParam = 'hospitalId') {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ status: 'fail', message: 'Authentication required.' });
    }

    // Super admin has global hospital management scope
    if (req.user.role === Role.SUPER_ADMIN) {
      return next();
    }

    const targetHospitalId =
      req.params[hospitalIdParam] || req.body[hospitalIdParam] || req.query[hospitalIdParam];

    if (req.user.role === Role.ADMIN_HOSPITAL) {
      if (req.user.hospitalId && req.user.hospitalId === targetHospitalId) {
        return next();
      }
    }

    return res.status(403).json({
      status: 'fail',
      message: 'Forbidden: You are not authorized to manage operations for another hospital facility.',
    });
  };
}

/**
 * Private Operator isolation middleware: Restricts operator administrators to operations
 * within their assigned private ambulance operator organization.
 */
export function requireOperatorScope(operatorIdParam = 'operatorId') {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ status: 'fail', message: 'Authentication required.' });
    }

    if (req.user.role === Role.SUPER_ADMIN) {
      return next();
    }

    const targetOperatorId =
      req.params[operatorIdParam] || req.body[operatorIdParam] || req.query[operatorIdParam];

    if (req.user.role === Role.OPERATOR_ADMIN) {
      if (req.user.operatorId && req.user.operatorId === targetOperatorId) {
        return next();
      }
    }

    return res.status(403).json({
      status: 'fail',
      message: 'Forbidden: You are not authorized to manage operations for another private ambulance operator.',
    });
  };
}
