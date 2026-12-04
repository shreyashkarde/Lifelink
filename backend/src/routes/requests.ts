import { Router } from 'express';
import { RequestStatus, DispatchAttemptStatus, TripLifecycleStatus, VerificationState, Role } from '@prisma/client';
import { authenticate, AuthRequest } from '../middleware/auth';
import { rateLimiter } from '../middleware/rateLimiter';
import prisma from '../db';
import { getIO, emitEmergencyEvent } from '../socket';

const router = Router();

// Get active request for patient, driver, or hospital
router.get('/active', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const userId = req.user.id;
  const role = req.user.role;
  const includeDemo = String(req.query.includeDemo || '').toLowerCase() === 'true';

  try {
    let activeRequest: any = null;

    if (role === Role.PATIENT) {
      activeRequest = await prisma.emergencyRequest.findFirst({
        where: {
          patientId: userId,
          category: { not: 'EMERGENCY_TEST_WORKFLOW' },
          status: {
            notIn: [
              RequestStatus.COMPLETED,
              RequestStatus.REJECTED,
              RequestStatus.CANCELLED,
              RequestStatus.EXPIRED,
              RequestStatus.FAILED,
              RequestStatus.NO_ELIGIBLE_AMBULANCE,
            ],
          },
        },
        include: {
          driver: {
            select: {
              id: true,
              name: true,
              phone: true,
              ambulance: true,
            },
          },
          ambulance: true,
          hospital: true,
          trip: true,
          events: true,
          hospitalNotifications: true,
        },
      });
      if (activeRequest?.driver) {
        activeRequest = {
          ...activeRequest,
          driver: {
            id: activeRequest.driver.id,
            name: activeRequest.driver.name,
            phone: activeRequest.driver.phone,
            ambulance: activeRequest.driver.ambulance || activeRequest.ambulance || null,
          },
        };
      }
    } else if (role === Role.DRIVER) {
      const driverProfile = await prisma.driverProfile.findUnique({ where: { userId } });
      const allowDemo = includeDemo || Boolean(driverProfile?.isDemo);
      activeRequest = await prisma.emergencyRequest.findFirst({
        where: {
          driverId: userId,
          ...(allowDemo ? {} : { isDemo: false }),
          status: {
            notIn: [
              RequestStatus.COMPLETED,
              RequestStatus.REJECTED,
              RequestStatus.CANCELLED,
              RequestStatus.EXPIRED,
              RequestStatus.FAILED,
              RequestStatus.NO_ELIGIBLE_AMBULANCE,
            ],
          },
        },
        include: {
          patient: {
            select: {
              id: true,
              name: true,
              phone: true,
              patientProfile: true,
            },
          },
          ambulance: true,
          hospital: true,
          trip: true,
          events: true,
        },
      });
      if (activeRequest?.patient) {
        const pp = activeRequest.patient.patientProfile;
        const canShare = Boolean(pp && pp.consentEmergencySharing !== false);
        activeRequest = {
          ...activeRequest,
          patient: {
            id: activeRequest.patient.id,
            name: activeRequest.patient.name,
            phone: activeRequest.patient.phone,
            patientProfile: canShare
              ? {
                  bloodGroup: pp.bloodGroup || null,
                  allergies: pp.allergies || null,
                  medicalConditions: pp.medicalConditions || null,
                  medicalNotes: pp.medicalNotes || null,
                  consentEmergencySharing: pp.consentEmergencySharing !== false,
                }
              : null,
          },
        };
      }
    } else if (role === Role.ADMIN_HOSPITAL) {
      // Find the hospital managed by this admin
      const hospital = await prisma.hospital.findUnique({
        where: { adminUserId: userId },
      });

      if (hospital) {
        activeRequest = await prisma.emergencyRequest.findFirst({
          where: {
            hospitalId: hospital.id,
            status: {
              notIn: [
                RequestStatus.COMPLETED,
                RequestStatus.REJECTED,
                RequestStatus.CANCELLED,
                RequestStatus.EXPIRED,
                RequestStatus.FAILED,
                RequestStatus.NO_ELIGIBLE_AMBULANCE,
              ],
            },
          },
          include: {
            patient: {
              select: {
                id: true,
                name: true,
                phone: true,
                patientProfile: true,
              },
            },
            driver: {
              select: {
                id: true,
                name: true,
                phone: true,
                ambulance: true,
              },
            },
            ambulance: true,
            hospital: true,
            trip: true,
            events: true,
            hospitalNotifications: true,
          },
        });
        if (activeRequest?.patient) {
          const pp = activeRequest.patient.patientProfile;
          const canShare = Boolean(pp && pp.consentEmergencySharing !== false);
          activeRequest = {
            ...activeRequest,
            patient: {
              id: activeRequest.patient.id,
              name: activeRequest.patient.name,
              phone: activeRequest.patient.phone,
              patientProfile: canShare
                ? {
                    bloodGroup: pp.bloodGroup || null,
                    allergies: pp.allergies || null,
                    medicalConditions: pp.medicalConditions || null,
                    medicalNotes: pp.medicalNotes || null,
                    consentEmergencySharing: pp.consentEmergencySharing !== false,
                  }
                : null,
            },
            driver: activeRequest.driver
              ? {
                  id: activeRequest.driver.id,
                  name: activeRequest.driver.name,
                  phone: activeRequest.driver.phone,
                  ambulance: activeRequest.driver.ambulance || activeRequest.ambulance || null,
                }
              : null,
          };
        }
      }
    }

    return res.json(activeRequest);
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Internal server error' });
  }
});

// Cancel active emergency request by patient
router.post('/cancel', rateLimiter(15, 60 * 1000), authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });
  if (req.user.role !== Role.PATIENT) {
    return res.status(403).json({ message: 'Forbidden: Only patient accounts can cancel a patient emergency request' });
  }

  const userId = req.user.id;
  const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
    ? req.body.reason.trim()
    : 'Cancelled by patient';

  try {
    const activeRequest = await prisma.emergencyRequest.findFirst({
      where: {
        patientId: userId,
        status: {
          notIn: [
            RequestStatus.COMPLETED,
            RequestStatus.REJECTED,
            RequestStatus.CANCELLED,
            RequestStatus.EXPIRED,
            RequestStatus.FAILED,
            RequestStatus.NO_ELIGIBLE_AMBULANCE,
          ],
        },
      },
      include: { trip: true },
    });

    if (!activeRequest) {
      return res.status(400).json({ message: 'No active request found to cancel' });
    }

    const nonCancellableStates: RequestStatus[] = [
      RequestStatus.PATIENT_PICKED_UP,
      RequestStatus.IN_TRANSIT,
      RequestStatus.AT_HOSPITAL,
      RequestStatus.AT_DESTINATION,
    ];
    if (nonCancellableStates.includes(activeRequest.status)) {
      return res.status(400).json({
        message: `Request cannot be cancelled in state ${activeRequest.status}`,
        code: 'CANCELLATION_NOT_ALLOWED',
      });
    }

    const pendingOfferedAttempts = await prisma.dispatchAttempt.findMany({
      where: { requestId: activeRequest.id, status: DispatchAttemptStatus.OFFERED },
    });

    const updatedRequest = await prisma.$transaction(async (tx: any) => {
      const reqUpdate = await tx.emergencyRequest.update({
        where: { id: activeRequest.id },
        data: {
          status: RequestStatus.CANCELLED,
        },
      });

      if (activeRequest.ambulanceId) {
        await tx.ambulance.update({
          where: { id: activeRequest.ambulanceId },
          data: { isAvailable: true },
        }).catch(() => { });
      } else if (activeRequest.driverId) {
        await tx.ambulance.update({
          where: { driverId: activeRequest.driverId },
          data: { isAvailable: true },
        }).catch(() => { });
      }

      await tx.dispatchAttempt.updateMany({
        where: { requestId: activeRequest.id, status: DispatchAttemptStatus.OFFERED },
        data: { status: DispatchAttemptStatus.CANCELLED, respondedAt: new Date() },
      });

      if (activeRequest.trip) {
        await tx.emergencyTrip.update({
          where: { id: activeRequest.trip.id },
          data: { status: TripLifecycleStatus.CANCELLED, cancelledAt: new Date(), cancelReason: reason },
        });
      }

      if (tx.hospitalNotification) {
        await tx.hospitalNotification.updateMany({
          where: { requestId: activeRequest.id },
          data: { status: 'CANCELLED' },
        });
      }

      await tx.emergencyEvent.create({
        data: {
          requestId: activeRequest.id,
          tripId: activeRequest.trip?.id || null,
          eventType: 'REQUEST_CANCELLED',
          actorId: userId,
          actorRole: req.user!.role,
          previousState: activeRequest.status,
          newState: RequestStatus.CANCELLED,
          metadata: JSON.stringify({ reason }),
          isDemo: activeRequest.isDemo,
        },
      });

      return reqUpdate;
    });

    const io = getIO();
    if (io) {
      io.to(`patient:${userId}`).emit('emergency:cancelled', { requestId: activeRequest.id, reason });
      const notifiedDriverIds = new Set<string>();
      if (activeRequest.driverId) {
        notifiedDriverIds.add(activeRequest.driverId);
        io.to(`driver:${activeRequest.driverId}`).emit('emergency:cancelled', { requestId: activeRequest.id, reason });
      }
      for (const att of pendingOfferedAttempts) {
        if (att.driverId && !notifiedDriverIds.has(att.driverId)) {
          io.to(`driver:${att.driverId}`).emit('dispatch:revoked', {
            requestId: activeRequest.id,
            attemptId: att.id,
            reason,
          });
          io.to(`driver:${att.driverId}`).emit('emergency:cancelled', { requestId: activeRequest.id, reason });
        }
      }
      if (activeRequest.hospitalId) {
        io.to(`hospital:${activeRequest.hospitalId}`).emit('emergency:cancelled', { requestId: activeRequest.id, reason });
      }
      if (activeRequest.operatorId) {
        io.to(`operator:${activeRequest.operatorId}`).emit('emergency:cancelled', { requestId: activeRequest.id, reason });
      }
      io.to('super_admin_room').emit('telemetry:update');
    }

    emitEmergencyEvent(
      'emergency_cancelled',
      {
        patientId: userId,
        driverId: activeRequest.driverId,
        hospitalId: activeRequest.hospitalId,
        operatorId: activeRequest.operatorId,
        requestId: activeRequest.id,
      },
      { requestId: activeRequest.id, reason, status: RequestStatus.CANCELLED }
    );

    res.json({ message: 'Emergency request cancelled successfully', request: updatedRequest });
  } catch (err: any) {
    res.status(500).json({ message: err.message || 'Failed to cancel request' });
  }
});

// Get user history (completed requests by default, or all past/terminal requests when includeAll=true)
router.get('/history', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const userId = req.user.id;
  const role = req.user.role;
  const includeAll = String(req.query.includeAll || '').toLowerCase() === 'true';

  const statusFilter = includeAll
    ? {
      in: [
        RequestStatus.COMPLETED,
        RequestStatus.CANCELLED,
        RequestStatus.REJECTED,
        RequestStatus.NO_ELIGIBLE_AMBULANCE,
        RequestStatus.FAILED,
      ],
    }
    : RequestStatus.COMPLETED;

  try {
    let requests: any[] = [];

    if (role === 'PATIENT') {
      requests = await prisma.emergencyRequest.findMany({
        where: {
          patientId: userId,
          status: statusFilter,
        },
        include: {
          driver: {
            select: {
              id: true,
              name: true,
              phone: true,
            },
          },
          hospital: true,
          ambulance: true,
          trip: true,
        },
        orderBy: { createdAt: 'desc' },
      });
    } else if (role === 'DRIVER') {
      const driverRequests = await prisma.emergencyRequest.findMany({
        where: {
          driverId: userId,
          status: statusFilter,
        },
        include: {
          patient: {
            select: {
              id: true,
              name: true,
            },
          },
          hospital: true,
          ambulance: true,
          trip: true,
        },
        orderBy: { createdAt: 'desc' },
      });

      // Strictly minimize patient identity and strip clinical records from historical trips
      requests = driverRequests.map((reqItem: any) => ({
        id: reqItem.id,
        status: reqItem.status,
        emergencyType: reqItem.emergencyType,
        ambulanceType: reqItem.ambulanceType,
        priority: reqItem.priority,
        pickupAddress: reqItem.pickupAddress,
        destinationAddress: reqItem.destinationAddress,
        pickupLat: reqItem.pickupLat,
        pickupLng: reqItem.pickupLng,
        createdAt: reqItem.createdAt,
        updatedAt: reqItem.updatedAt,
        completedAt: reqItem.completedAt || reqItem.trip?.completedAt || null,
        patient: reqItem.patient
          ? {
            id: reqItem.patient.id,
            name: reqItem.patient.name,
          }
          : null,
        hospital: reqItem.hospital
          ? {
            id: reqItem.hospital.id,
            name: reqItem.hospital.name,
            address: reqItem.hospital.address,
            city: reqItem.hospital.city,
          }
          : null,
        ambulance: reqItem.ambulance
          ? {
            id: reqItem.ambulance.id,
            vehicleNumber: reqItem.ambulance.vehicleNumber,
            ambulanceType: reqItem.ambulance.ambulanceType,
          }
          : null,
        trip: reqItem.trip
          ? {
            id: reqItem.trip.id,
            status: reqItem.trip.status,
            startedAt: reqItem.trip.startedAt,
            pickedUpAt: reqItem.trip.pickedUpAt,
            completedAt: reqItem.trip.completedAt,
            cancelledAt: reqItem.trip.cancelledAt,
            pickupAddress: reqItem.trip.pickupAddress,
            destinationAddress: reqItem.trip.destinationAddress,
          }
          : null,
      }));
    } else if (role === 'ADMIN_HOSPITAL') {
      const hospital = await prisma.hospital.findUnique({
        where: { adminUserId: userId },
      });
      if (hospital) {
        requests = await prisma.emergencyRequest.findMany({
          where: {
            hospitalId: hospital.id,
            status: statusFilter,
          },
          include: {
            patient: {
              select: {
                id: true,
                name: true,
                phone: true,
              },
            },
            driver: {
              select: {
                id: true,
                name: true,
                phone: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        });
      }
    }

    return res.json(requests);
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Internal server error' });
  }
});

// POST: Analyze symptoms and recommend specialist + hospital + ambulance tier (Health-Q style)
router.post('/symptom-triage', rateLimiter(30, 60 * 1000), authenticate, async (req: AuthRequest, res) => {
  const { symptoms, lat, lng } = req.body;

  if (!symptoms || lat === undefined || lng === undefined) {
    return res.status(400).json({ message: 'Symptoms, lat, and lng are required parameters.' });
  }

  try {
    const text = symptoms.toLowerCase();
    let specialty = 'General Medicine';
    let recommendedTier = 'BASIC_LIFE_SUPPORT';
    let analysis = 'Symptoms suggest general illness. BASIC LIFE SUPPORT vehicle is sufficient.';

    // Rule-based symptom analyzer (Health-Q matching logic)
    if (
      text.includes('chest') ||
      text.includes('heart') ||
      text.includes('cardiac') ||
      text.includes('radiat') ||
      text.includes('palpitation') ||
      text.includes('breath')
    ) {
      specialty = 'Cardiology';
      recommendedTier = 'ADVANCED_LIFE_SUPPORT';
      analysis = 'Symptoms match acute cardiovascular patterns. ADVANCED LIFE SUPPORT vehicle is strongly recommended.';
    } else if (
      text.includes('stroke') ||
      text.includes('seizure') ||
      text.includes('headache') ||
      text.includes('numb') ||
      text.includes('vision') ||
      text.includes('speech') ||
      text.includes('paraly')
    ) {
      specialty = 'Neurology';
      recommendedTier = 'ADVANCED_LIFE_SUPPORT';
      analysis = 'Symptoms correlate with neurological events. ADVANCED LIFE SUPPORT vehicle is recommended.';
    } else if (
      text.includes('fracture') ||
      text.includes('bone') ||
      text.includes('fall') ||
      text.includes('sprain') ||
      text.includes('joint') ||
      text.includes('broken') ||
      text.includes('dislocat')
    ) {
      specialty = 'Orthopedics';
      recommendedTier = 'BASIC_LIFE_SUPPORT';
      analysis = 'Symptoms indicate musculoskeletal trauma. BASIC LIFE SUPPORT vehicle with splints is recommended.';
    }

    // Retrieve verified hospitals with doctors from DB
    const allHospitals = await prisma.hospital.findMany({
      where: {
        verificationState: { notIn: [VerificationState.SUSPENDED, VerificationState.REJECTED] },
      },
      include: {
        doctors: {
          where: { isActive: true },
          select: { specialization: true },
        },
      },
    });

    // Map each hospital to include distance & verified specialties list
    const scoredHospitals = allHospitals
      .filter((h) => h.lat != null && h.lng != null && !isNaN(h.lat) && !isNaN(h.lng))
      .map((h) => {
        // Haversine distance calculator
        const R = 6371; // Earth radius in km
        const dLat = ((h.lat - lat) * Math.PI) / 180;
        const dLon = ((h.lng - lng) * Math.PI) / 180;
        const a =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos((lat * Math.PI) / 180) * Math.cos((h.lat * Math.PI) / 180) *
          Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distanceKm = R * c;

        // Verified doctor specializations from DB
        const docSpecialties = Array.from(new Set(h.doctors.map((d: any) => d.specialization)));
        const specialties: string[] = docSpecialties.length > 0
          ? docSpecialties
          : ['General Medicine', 'Emergency & Trauma'];

        const supportsSpecialty = specialties.some((s: string) => s.toLowerCase().includes(specialty.toLowerCase()));

        return {
          id: h.id,
          name: h.name,
          lat: h.lat,
          lng: h.lng,
          availableBeds: h.availableBeds,
          address: h.address,
          distanceKm: parseFloat(distanceKm.toFixed(2)),
          specialties,
          supportsSpecialty,
        };
      })
      // Filter only hospitals with available beds
      .filter((h) => h.availableBeds > 0)
      // Sort: prioritize those supporting the specialty, then sort by distance
      .sort((a, b) => {
        if (a.supportsSpecialty && !b.supportsSpecialty) return -1;
        if (!a.supportsSpecialty && b.supportsSpecialty) return 1;
        return a.distanceKm - b.distanceKm;
      });

    return res.json({
      specialty,
      recommendedTier,
      analysis,
      hospitals: scoredHospitals,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Internal server error' });
  }
});

export default router;
