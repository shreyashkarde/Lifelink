import { Router } from 'express';
import { Role } from '@prisma/client';
import { authenticate, AuthRequest, USER_RELATIONS_INCLUDE } from '../middleware/auth';
import { normalizeTrustedContactPhone } from '../utils/phoneUtils';
import { executeUserAccountDeletion } from '../services/accountDeletionService';
import prisma from '../db';

const router = Router();

// Get profile (returns detailed info depending on role)
router.get('/', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: USER_RELATIONS_INCLUDE,
    });

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { passwordHash, ...safeUser } = user;
    return res.json(safeUser);
  } catch (error) {
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// Update profile (branches dynamically by Role)
router.put('/', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  try {
    const { phone, name } = req.body;
    let normalizedPhone: string | undefined;
    if (phone !== undefined && phone !== null && String(phone).trim().length > 0) {
      const phoneRes = normalizeTrustedContactPhone(String(phone));
      if (!phoneRes.isValid) {
        return res.status(400).json({ message: phoneRes.error || 'Invalid phone number.' });
      }
      normalizedPhone = phoneRes.normalized;
    }

    if (req.user.role === Role.DRIVER) {
      const { licenseNumber, licenseExpiry, licenseDoc, registrationDoc } = req.body;

      let parsedLicenseExpiry: Date | undefined;
      if (licenseExpiry !== undefined && licenseExpiry !== null && String(licenseExpiry).trim().length > 0) {
        const dt = new Date(String(licenseExpiry));
        if (isNaN(dt.getTime())) {
          return res.status(400).json({ message: 'Invalid driving license expiry date.' });
        }
        if (dt.getTime() <= Date.now()) {
          return res.status(400).json({ message: 'Driving license expiry date must be in the future.' });
        }
        parsedLicenseExpiry = dt;
      }

      const result = await prisma.$transaction(async (tx) => {
        const existingUser = await tx.user.findUnique({ where: { id: req.user!.id } });
        const phoneChanged = normalizedPhone !== undefined && normalizedPhone !== existingUser?.phone;

        const updatedUser = await tx.user.update({
          where: { id: req.user!.id },
          data: {
            name: name ? String(name).trim() : undefined,
            phone: normalizedPhone !== undefined ? normalizedPhone : undefined,
            ...(phoneChanged ? { isPhoneVerified: false } : {}),
          },
        });

        const existingAmb = await tx.ambulance.findUnique({
          where: { driverId: req.user!.id },
        });
        const existingDriverProfile = await tx.driverProfile.findUnique({
          where: { userId: req.user!.id },
        });

        const nextLicenseNumber =
          licenseNumber !== undefined && String(licenseNumber).trim().length > 0
            ? String(licenseNumber).trim().toUpperCase()
            : undefined;

        const driverCredsChanged =
          (nextLicenseNumber !== undefined && nextLicenseNumber !== (existingDriverProfile?.licenseNumber || existingAmb?.licenseNumber)) ||
          (parsedLicenseExpiry !== undefined &&
            (!existingDriverProfile?.licenseExpiry ||
              new Date(existingDriverProfile.licenseExpiry).toISOString().slice(0, 10) !==
                parsedLicenseExpiry.toISOString().slice(0, 10))) ||
          (licenseDoc !== undefined && licenseDoc !== existingAmb?.licenseDoc);

        let updatedDriverProfile = existingDriverProfile;
        if (existingDriverProfile) {
          updatedDriverProfile = await tx.driverProfile.update({
            where: { userId: req.user!.id },
            data: {
              licenseNumber: nextLicenseNumber !== undefined ? nextLicenseNumber : undefined,
              licenseExpiry: parsedLicenseExpiry !== undefined ? parsedLicenseExpiry : undefined,
              ...(driverCredsChanged ? { verificationState: 'PENDING_REVIEW', isDispatchEligible: false } : {}),
            },
          });
        } else if (nextLicenseNumber) {
          updatedDriverProfile = await tx.driverProfile.create({
            data: {
              userId: req.user!.id,
              licenseNumber: nextLicenseNumber,
              licenseExpiry: parsedLicenseExpiry || null,
              verificationState: 'PENDING_REVIEW',
              membershipStatus: 'PENDING',
              isDispatchEligible: false,
            },
          });
        }

        let updatedAmb = null;
        if (existingAmb) {
          const isAmbDocChanged =
            (licenseDoc !== undefined && licenseDoc !== existingAmb.licenseDoc) ||
            (registrationDoc !== undefined && registrationDoc !== existingAmb.registrationDoc) ||
            (nextLicenseNumber !== undefined && nextLicenseNumber !== existingAmb.licenseNumber);

          updatedAmb = await tx.ambulance.update({
            where: { driverId: req.user!.id },
            data: {
              licenseNumber: nextLicenseNumber !== undefined ? nextLicenseNumber : undefined,
              licenseDoc: licenseDoc !== undefined ? licenseDoc : undefined,
              registrationDoc: registrationDoc !== undefined ? registrationDoc : undefined,
              verificationStatus: isAmbDocChanged ? 'PENDING' : undefined,
              verificationState: isAmbDocChanged ? 'PENDING_REVIEW' : undefined,
            },
          });
        }

        const { passwordHash: _, ...safeUser } = updatedUser;
        return { user: safeUser, driverProfile: updatedDriverProfile, ambulance: updatedAmb };
      });

      return res.json(result);
    } else {
      const {
        bloodGroup,
        allergies,
        medicalConditions,
        currentMedications,
        organDonorStatus,
        preferredHospital,
        emergencyContactName,
        emergencyContactPhone,
        medicalNotes,
      } = req.body;

      let normalizedEmergencyPhone = emergencyContactPhone;
      if (emergencyContactPhone !== undefined && emergencyContactPhone !== null && String(emergencyContactPhone).trim().length > 0) {
        const ecRes = normalizeTrustedContactPhone(String(emergencyContactPhone));
        if (!ecRes.isValid) {
          return res.status(400).json({ message: ecRes.error || 'Invalid emergency contact phone number.' });
        }
        normalizedEmergencyPhone = ecRes.normalized;
      }

      const result = await prisma.$transaction(async (tx) => {
        const existingUser = await tx.user.findUnique({ where: { id: req.user!.id } });
        const phoneChanged = normalizedPhone !== undefined && normalizedPhone !== existingUser?.phone;

        const updatedUser = await tx.user.update({
          where: { id: req.user!.id },
          data: {
            name: name ? String(name).trim() : undefined,
            phone: normalizedPhone !== undefined ? normalizedPhone : undefined,
            ...(phoneChanged ? { isPhoneVerified: false } : {}),
          },
        });

        const updatedProfile = await tx.patientProfile.upsert({
          where: { userId: req.user!.id },
          update: {
            bloodGroup: bloodGroup !== undefined ? bloodGroup : undefined,
            allergies: allergies !== undefined ? allergies : undefined,
            medicalConditions: medicalConditions !== undefined ? medicalConditions : undefined,
            currentMedications: currentMedications !== undefined ? currentMedications : undefined,
            organDonorStatus: organDonorStatus !== undefined ? organDonorStatus : undefined,
            preferredHospital: preferredHospital !== undefined ? preferredHospital : undefined,
            emergencyContactName: emergencyContactName !== undefined ? emergencyContactName : undefined,
            emergencyContactPhone: normalizedEmergencyPhone !== undefined ? normalizedEmergencyPhone : undefined,
            medicalNotes: medicalNotes !== undefined ? medicalNotes : undefined,
          },
          create: {
            userId: req.user!.id,
            bloodGroup: bloodGroup || 'UNKNOWN',
            allergies: allergies || '',
            medicalConditions: medicalConditions || '',
            currentMedications: currentMedications || '',
            organDonorStatus: organDonorStatus || 'NOT_SPECIFIED',
            preferredHospital: preferredHospital || '',
            emergencyContactName: emergencyContactName || 'Emergency Contact',
            emergencyContactPhone: normalizedEmergencyPhone || normalizedPhone || '',
            medicalNotes: medicalNotes || '',
          },
        });

        const { passwordHash: _, ...safeUser } = updatedUser;
        return { user: safeUser, patientProfile: updatedProfile };
      });

      return res.json(result);
    }
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Internal server error' });
  }
});

// Explicit "Delete My Data" / "Delete Account" workflow (separate from Logout)
router.delete('/my-data', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const { confirmation, confirmDelete, reason } = req.body || {};
  const isConfirmed =
    confirmDelete === true ||
    (typeof confirmation === 'string' && confirmation.trim().toUpperCase() === 'DELETE');

  if (!isConfirmed) {
    return res.status(400).json({
      status: 'fail',
      code: 'EXPLICIT_CONFIRMATION_REQUIRED',
      message: 'Explicit confirmation is required to delete your account and personal data (send { "confirmation": "DELETE" }).',
    });
  }

  try {
    const deletion = await executeUserAccountDeletion({
      userId: req.user.id,
      actorId: req.user.id,
      actorRole: req.user.role,
      reason: typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 120) : 'USER_DELETE_MY_DATA',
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
    return res.status(500).json({ message: error.message || 'Failed to delete personal data' });
  }
});

export default router;
