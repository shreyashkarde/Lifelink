import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { RequestStatus, TripLifecycleStatus, AmbulanceType, TripType, Role, DispatchAttemptStatus, VerificationState } from '@prisma/client';
import { authenticate, AuthRequest, authorize } from '../middleware/auth';
import prisma from '../db';
import {
  checkServiceArea,
  discoverAndRankCandidates,
  dispatchOfferToCandidate,
  atomicallyAcceptOffer,
  rejectOrExpireOffer,
  calculateHaversineDistanceKm,
  reassignTripSafely,
  isLocalDevDemoDriverAccount,
} from '../services/dispatchEngine';
import { getIO, emitEmergencyEvent } from '../socket';
import {
  notifyTrustedContactsOfTripMilestone,
  notifyPatientDispatchStatus,
  notifyHospitalEmergency,
} from '../services/notificationService';
import { sendSMS, isSmsProviderConfigured, getCarrierProviderStatus } from '../utils/smsService';
import { normalizeTrustedContactPhone } from '../utils/phoneUtils';
import { rateLimiter } from '../middleware/rateLimiter';

const router = Router();

// Official 112 guidance notice constant
const OFFICIAL_112_NOTICE = {
  nationalEmergencyNumber: '112',
  disclaimer:
    'LifeLink is an emergency care coordination platform currently piloting in Nagpur, Maharashtra and expanding across authorized Indian service areas. For immediate life-threatening emergencies, always dial official National Emergency Number 112 directly. LifeLink coordinates with registered hospital and operator networks and does not replace official state emergency dispatch.',
};

// -------------------------------------------------------------
// 1. Patient SOS Request Creation
// -------------------------------------------------------------
// Only authenticated patients can create patient SOS requests
router.post('/request', rateLimiter(15, 60 * 1000), authenticate, authorize([Role.PATIENT]), async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const {
    pickupLat,
    pickupLng,
    pickupAccuracyMeters,
    accuracy,
    pickupAddress,
    destinationLat,
    destinationLng,
    destinationAddress,
    tripType,
    category,
    urgencyLevel,
    requiredAmbulanceType,
    hospitalId,
    notes,
    idempotencyKey,
    isDemo = false,
  } = req.body;

  // Validate coordinates
  const lat = parseFloat(pickupLat);
  const lng = parseFloat(pickupLng);
  const rawAccuracy = pickupAccuracyMeters !== undefined ? pickupAccuracyMeters : accuracy;
  const parsedAccuracy = rawAccuracy !== undefined && rawAccuracy !== null && rawAccuracy !== ''
    ? parseFloat(rawAccuracy)
    : null;
  const validAccuracy = parsedAccuracy !== null && !isNaN(parsedAccuracy) && parsedAccuracy >= 0
    ? parsedAccuracy
    : null;

  if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({
      message: 'Invalid coordinate values. Latitude must be between -90 and 90, and longitude between -180 and 180.',
      code: 'INVALID_COORDINATES',
    });
  }

  const isDemoReq = Boolean(
    isDemo ||
    req.user?.isDemoSession ||
    req.user?.email?.toLowerCase().endsWith('@lifelink.demo')
  );
  const allowDemoDistanceOverride = Boolean(isDemoReq && process.env.DEMO_MODE === 'true');

  // Dynamic Service Area Check (bypassed only for synthetic demo requests when DEMO_MODE=true)
  const areaCheck = await checkServiceArea(lat, lng);
  if (!areaCheck.inArea && !allowDemoDistanceOverride) {
    const areaName = areaCheck.serviceArea ? `${areaCheck.serviceArea.name} (${areaCheck.serviceArea.city})` : 'active service areas';
    const nearestCity = areaCheck.serviceArea?.city || 'the nearest operational hub';
    return res.status(400).json({
      message: `Requested location is outside active service areas. Nearest configured zone is ${areaName}. Please provide an address within ${nearestCity} or dial national emergency 112 directly.`,
      code: 'OUTSIDE_SERVICE_AREA',
      nearestServiceArea: areaCheck.serviceArea?.name,
      nearestCity: areaCheck.serviceArea?.city,
      distanceFromPilotCenterKm: areaCheck.distanceFromCenterKm,
      officialEmergencyFallback: OFFICIAL_112_NOTICE,
    });
  }

  // Expansion Safety Gatekeeper: Ensure matching service area is operational and not PLANNED
  if (!allowDemoDistanceOverride && areaCheck.serviceArea?.metadata) {
    try {
      const meta = typeof areaCheck.serviceArea.metadata === 'string'
        ? JSON.parse(areaCheck.serviceArea.metadata)
        : areaCheck.serviceArea.metadata;
      if (meta?.status === 'PLANNED') {
        return res.status(403).json({
          message: `Service area "${areaCheck.serviceArea.name}" in ${areaCheck.serviceArea.city} is currently in PLANNED expansion status and is not yet operational for emergency dispatches. Please dial 112 directly.`,
          code: 'SERVICE_AREA_NOT_OPERATIONAL',
          city: areaCheck.serviceArea.city,
          status: 'PLANNED',
          expansionNotice: true,
          officialEmergencyFallback: OFFICIAL_112_NOTICE,
        });
      }
    } catch {
      // Proceed if metadata parse fails
    }
  }

  try {
    // Check explicit idempotency key first (safe network retry replay)
    const normalizedIdemKey = typeof idempotencyKey === 'string' && idempotencyKey.trim()
      ? idempotencyKey.trim()
      : null;

    if (normalizedIdemKey) {
      const existingByKey = await prisma.emergencyRequest.findFirst({
        where: { idempotencyKey: normalizedIdemKey, patientId: req.user.id },
        include: { hospital: true, driver: true, ambulance: true, events: true },
      });
      if (existingByKey) {
        return res.status(200).json({
          message: 'Existing emergency request returned (idempotent replay).',
          request: existingByKey,
          isIdempotentReplay: true,
          officialEmergencyFallback: OFFICIAL_112_NOTICE,
        });
      }
    }

    // Check if patient already has an active non-terminal SOS request (Idempotency / Single-active-request policy)
    const existingActiveRequest = await prisma.emergencyRequest.findFirst({
      where: {
        patientId: req.user.id,
        status: {
          notIn: [
            RequestStatus.COMPLETED,
            RequestStatus.CANCELLED,
            RequestStatus.REJECTED,
            RequestStatus.NO_ELIGIBLE_AMBULANCE,
            RequestStatus.FAILED,
          ],
        },
      },
      include: { hospital: true, driver: true, ambulance: true, events: true },
    });

    if (existingActiveRequest) {
      return res.status(409).json({
        message:
          existingActiveRequest.tripType === TripType.STANDARD
            ? 'You already have an active ambulance booking in progress.'
            : 'You already have an active emergency request in progress.',
        code: 'ACTIVE_REQUEST_EXISTS',
        request: existingActiveRequest,
      });
    }

    const normalizedTripType: TripType =
      String(tripType || '').toUpperCase() === 'STANDARD' ? TripType.STANDARD : TripType.SOS;
    let cleanHospitalId = typeof hospitalId === 'string' && hospitalId.trim() ? hospitalId.trim() : null;
    let resolvedDestLat: number | null =
      destinationLat !== undefined && destinationLat !== null && !Number.isNaN(Number(destinationLat))
        ? Number(destinationLat)
        : null;
    let resolvedDestLng: number | null =
      destinationLng !== undefined && destinationLng !== null && !Number.isNaN(Number(destinationLng))
        ? Number(destinationLng)
        : null;
    let resolvedDestAddress: string | null =
      typeof destinationAddress === 'string' && destinationAddress.trim()
        ? destinationAddress.trim()
        : null;

    if (cleanHospitalId) {
      const targetHospital = await prisma.hospital.findUnique({ where: { id: cleanHospitalId } });
      if (isDemoReq && targetHospital && !targetHospital.isDemo) {
        // Never leak a demo dispatch onto a real hospital's board
        cleanHospitalId = null;
      } else if (targetHospital) {
        if (resolvedDestLat === null && typeof targetHospital.lat === 'number') {
          resolvedDestLat = targetHospital.lat;
        }
        if (resolvedDestLng === null && typeof targetHospital.lng === 'number') {
          resolvedDestLng = targetHospital.lng;
        }
        if (!resolvedDestAddress) {
          resolvedDestAddress = targetHospital.address || targetHospital.name;
        }
      }
    }

    // Determine ambulance type requirement based on category if not explicitly provided
    let ambType: AmbulanceType = AmbulanceType.BASIC_LIFE_SUPPORT;
    if (requiredAmbulanceType === 'ADVANCED_LIFE_SUPPORT' || category === 'CARDIAC' || category === 'TRAUMA') {
      ambType = AmbulanceType.ADVANCED_LIFE_SUPPORT;
    } else if (requiredAmbulanceType === 'OXYGEN_SUPPORT' || category === 'RESPIRATORY') {
      ambType = AmbulanceType.OXYGEN_SUPPORT;
    }

    // Create EmergencyRequest record
    const newRequest = await prisma.emergencyRequest.create({
      data: {
        patientId: req.user.id,
        hospitalId: cleanHospitalId,
        pickupLat: lat,
        pickupLng: lng,
        pickupAccuracyMeters: validAccuracy,
        pickupAddress: pickupAddress || null,
        destinationLat: resolvedDestLat,
        destinationLng: resolvedDestLng,
        destinationAddress: resolvedDestAddress,
        idempotencyKey: normalizedIdemKey,
        status: RequestStatus.SEARCHING,
        tripType: normalizedTripType,
        category: category || 'GENERAL',
        urgencyLevel: urgencyLevel || (normalizedTripType === TripType.STANDARD ? 'MODERATE' : 'HIGH'),
        requiredAmbulanceType: ambType,
        isDemo: isDemoReq,
      },
      include: {
        patient: {
          include: { patientProfile: true },
        },
        hospital: true,
      },
    });

    // Record creation audit event
    await prisma.emergencyEvent.create({
      data: {
        requestId: newRequest.id,
        eventType: normalizedTripType === TripType.STANDARD ? 'AMBULANCE_BOOKING_CREATED' : 'SOS_CREATED',
        actorId: req.user.id,
        actorRole: req.user.role,
        previousState: null,
        newState: RequestStatus.SEARCHING,
        metadata: JSON.stringify({
          tripType: normalizedTripType,
          pickupLat: lat,
          pickupLng: lng,
          pickupAccuracyMeters: validAccuracy,
          destinationLat: resolvedDestLat,
          destinationLng: resolvedDestLng,
          destinationAddress: resolvedDestAddress,
          category,
          urgencyLevel: newRequest.urgencyLevel,
          ambType,
          notes: typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 500) : null,
          isDemo: isDemoReq,
        }),
        isDemo: isDemoReq,
      },
    });

    emitEmergencyEvent(
      'emergency_created',
      {
        patientId: req.user.id,
        hospitalId: newRequest.hospitalId,
        requestId: newRequest.id,
      },
      {
        requestId: newRequest.id,
        status: newRequest.status,
        pickupLat: lat,
        pickupLng: lng,
        pickupAccuracyMeters: validAccuracy,
        pickupAddress: newRequest.pickupAddress,
        category: newRequest.category,
        urgencyLevel: newRequest.urgencyLevel,
        isDemo: isDemoReq,
      }
    );

    // Trigger candidate discovery & ranking
    const { rankedCandidates, rejectedCandidates, rankingPolicyUsed } = await discoverAndRankCandidates({
      id: newRequest.id,
      pickupLat: lat,
      pickupLng: lng,
      requiredAmbulanceType: ambType,
      isDemo: isDemoReq,
      rankingPolicy: req.body.rankingPolicy,
    });

    if (rankedCandidates.length > 0) {
      // Dispatch offer to top ranked candidate
      const topCandidate = rankedCandidates[0];
      await dispatchOfferToCandidate(newRequest.id, topCandidate, 45);

      const updatedRequest = await prisma.emergencyRequest.findUnique({
        where: { id: newRequest.id },
      });

      return res.status(201).json({
        message: 'Emergency SOS initiated. Dispatch offer sent to nearest eligible verified ambulance unit.',
        request: updatedRequest,
        candidateCount: rankedCandidates.length,
        rankingPolicyUsed,
        topCandidateDistanceKm: topCandidate.distanceKm,
        officialEmergencyFallback: OFFICIAL_112_NOTICE,
      });
    } else {
      // No eligible ambulances available
      const updatedRequest = await prisma.emergencyRequest.update({
        where: { id: newRequest.id },
        data: { status: RequestStatus.NO_ELIGIBLE_AMBULANCE },
      });

      const reasonCodes = Array.from(
        new Set((rejectedCandidates || []).flatMap((c: any) => c.denialReasons || [])),
      );

      await prisma.emergencyEvent.create({
        data: {
          requestId: newRequest.id,
          eventType: 'NO_ELIGIBLE_AMBULANCE',
          actorId: 'DISPATCH_ENGINE',
          actorRole: 'SYSTEM',
          previousState: RequestStatus.SEARCHING,
          newState: RequestStatus.NO_ELIGIBLE_AMBULANCE,
          metadata: JSON.stringify({
            reason: 'No eligible hospital or private operator ambulances found in pilot area.',
            isDemo: isDemoReq,
            denialReasons: reasonCodes,
          }),
          isDemo: isDemoReq,
        },
      });

      return res.status(200).json({
        message: isDemoReq
          ? 'No eligible demo ambulance is currently available or On Duty. Ensure demo.driver@lifelink.test is signed in and On Duty in the Driver Portal, then retry.'
          : 'No eligible ambulances are currently available in the pilot zone. Please dial official emergency 112 immediately.',
        code: 'NO_ELIGIBLE_AMBULANCE',
        denialReasons: reasonCodes,
        request: updatedRequest,
        candidateCount: 0,
        officialEmergencyFallback: OFFICIAL_112_NOTICE,
      });
    }
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to create emergency request' });
  }
});

// -------------------------------------------------------------
// 1a. Public Guest Emergency SOS (No account/password/OTP required; scoped HttpOnly cookie)
// -------------------------------------------------------------
const GUEST_COOKIE_NAME = 'lifelink_guest_sos';
const GUEST_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const GUEST_RELAY_EMAIL = 'guest.dispatch@lifelink.system';

function hashGuestToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function parseGuestCookie(req: Request): { requestId: string; rawToken: string } | null {
  const raw = (req as any).cookies?.[GUEST_COOKIE_NAME];
  if (typeof raw !== 'string') return null;
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return null;
  const requestId = raw.slice(0, dotIdx).trim();
  const rawToken = raw.slice(dotIdx + 1).trim();
  if (!requestId || !/^[a-f0-9]{64}$/i.test(rawToken)) {
    return null;
  }
  return { requestId, rawToken };
}

function verifyGuestTokenHash(storedHash: string | null | undefined, rawToken: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const computed = hashGuestToken(rawToken);
  if (storedHash.length !== computed.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(storedHash, 'utf8'), Buffer.from(computed, 'utf8'));
  } catch {
    return false;
  }
}

function setGuestSessionCookie(res: Response, requestId: string, rawToken: string) {
  res.cookie(GUEST_COOKIE_NAME, `${requestId}.${rawToken}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: GUEST_SESSION_TTL_MS,
    path: '/',
  });
}

function formatGuestStatusPayload(request: any) {
  return {
    id: request.id,
    status: request.status,
    category: request.category,
    urgencyLevel: request.urgencyLevel,
    requiredAmbulanceType: request.requiredAmbulanceType,
    pickupLat: request.pickupLat,
    pickupLng: request.pickupLng,
    pickupAddress: request.pickupAddress,
    etaMinutes: request.etaMinutes ?? null,
    isGuest: true,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    driver: request.driver
      ? {
          name: request.driver.name,
          phone: request.driver.phone || null,
        }
      : null,
    ambulance: request.ambulance
      ? {
          vehicleNumber: request.ambulance.vehicleNumber,
          ambulanceType: request.ambulance.ambulanceType,
          currentLat: request.ambulance.currentLat,
          currentLng: request.ambulance.currentLng,
          lastUpdated: request.ambulance.lastUpdated,
        }
      : null,
    trip: request.trip
      ? {
          status: request.trip.status,
          acceptedAt: request.trip.acceptedAt || null,
          arrivedAt: request.trip.arrivedAt || null,
          pickedUpAt: request.trip.pickedUpAt || null,
        }
      : null,
  };
}

async function getOrCreateGuestRelayUserId(): Promise<string> {
  const existing = await prisma.user.findUnique({ where: { email: GUEST_RELAY_EMAIL } });
  if (existing) return existing.id;

  const created = await prisma.user.create({
    data: {
      name: 'Public Guest Dispatch Relay',
      email: GUEST_RELAY_EMAIL,
      passwordHash: 'GUEST_SYSTEM_RELAY_NO_LOGIN',
      role: Role.PATIENT,
      isActive: false, // Cannot authenticate via login/JWT
      isSuspended: false,
    },
  });
  return created.id;
}

router.post('/guest/request', rateLimiter(3, 5 * 60 * 1000), async (req, res) => {
  const {
    locationConsent,
    pickupLat,
    pickupLng,
    pickupAccuracyMeters,
    pickupAddress,
    category,
    urgencyLevel,
    requiredAmbulanceType,
    contactName,
    contactPhone,
    notes,
  } = req.body || {};

  if (locationConsent !== true) {
    return res.status(400).json({
      status: 'fail',
      code: 'LOCATION_CONSENT_REQUIRED',
      message: 'Explicit consent to share your current location is required to dispatch emergency help.',
    });
  }

  const lat = parseFloat(pickupLat);
  const lng = parseFloat(pickupLng);
  const parsedAccuracy =
    pickupAccuracyMeters !== undefined && pickupAccuracyMeters !== null && pickupAccuracyMeters !== ''
      ? parseFloat(pickupAccuracyMeters)
      : null;
  const validAccuracy =
    parsedAccuracy !== null && !isNaN(parsedAccuracy) && parsedAccuracy >= 0 ? parsedAccuracy : null;

  if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({
      status: 'fail',
      code: 'INVALID_COORDINATES',
      message: 'Valid GPS coordinates are required to dispatch an ambulance.',
    });
  }

  let safeContactPhone: string | null = null;
  if (typeof contactPhone === 'string' && contactPhone.trim()) {
    const phoneRes = normalizeTrustedContactPhone(contactPhone.trim());
    if (!phoneRes.isValid || !phoneRes.normalized) {
      return res.status(400).json({
        status: 'fail',
        code: 'INVALID_CONTACT_PHONE',
        message: phoneRes.error || 'Please provide a valid callback phone number or leave it blank.',
      });
    }
    safeContactPhone = phoneRes.normalized;
  }

  const safeContactName =
    typeof contactName === 'string' && contactName.trim() ? contactName.trim().slice(0, 80) : null;

  try {
    // Idempotently return existing active guest SOS bound to this HttpOnly cookie
    const existingCookie = parseGuestCookie(req);
    if (existingCookie) {
      const existingReq = await prisma.emergencyRequest.findUnique({
        where: { id: existingCookie.requestId },
        include: { driver: true, ambulance: true, trip: true },
      });
      if (
        existingReq &&
        existingReq.isGuest &&
        verifyGuestTokenHash(existingReq.guestTokenHash, existingCookie.rawToken) &&
        existingReq.guestExpiresAt &&
        new Date(existingReq.guestExpiresAt).getTime() > Date.now() &&
        !([RequestStatus.COMPLETED, RequestStatus.CANCELLED, RequestStatus.NO_ELIGIBLE_AMBULANCE] as RequestStatus[]).includes(
          existingReq.status as RequestStatus,
        )
      ) {
        return res.status(200).json({
          status: 'success',
          message: 'Active emergency request restored.',
          request: formatGuestStatusPayload(existingReq),
          officialEmergencyFallback: OFFICIAL_112_NOTICE,
        });
      }
    }

    const areaCheck = await checkServiceArea(lat, lng);
    if (!areaCheck.inArea) {
      const areaName = areaCheck.serviceArea ? `${areaCheck.serviceArea.name} (${areaCheck.serviceArea.city})` : 'active service areas';
      return res.status(400).json({
        status: 'fail',
        code: 'OUTSIDE_SERVICE_AREA',
        message: `Requested location is outside active service areas (${areaName}). Please dial national emergency 112 directly.`,
        officialEmergencyFallback: OFFICIAL_112_NOTICE,
      });
    }

    let ambType: AmbulanceType = AmbulanceType.BASIC_LIFE_SUPPORT;
    if (requiredAmbulanceType === 'ADVANCED_LIFE_SUPPORT' || category === 'CARDIAC' || category === 'TRAUMA') {
      ambType = AmbulanceType.ADVANCED_LIFE_SUPPORT;
    } else if (requiredAmbulanceType === 'OXYGEN_SUPPORT' || category === 'RESPIRATORY') {
      ambType = AmbulanceType.OXYGEN_SUPPORT;
    }

    const relayUserId = await getOrCreateGuestRelayUserId();
    const rawToken = crypto.randomBytes(32).toString('hex');
    const guestTokenHash = hashGuestToken(rawToken);
    const guestExpiresAt = new Date(Date.now() + GUEST_SESSION_TTL_MS);

    const newRequest = await prisma.emergencyRequest.create({
      data: {
        patientId: relayUserId,
        pickupLat: lat,
        pickupLng: lng,
        pickupAccuracyMeters: validAccuracy,
        pickupAddress: typeof pickupAddress === 'string' && pickupAddress.trim() ? pickupAddress.trim().slice(0, 250) : null,
        status: RequestStatus.SEARCHING,
        tripType: TripType.SOS,
        category: typeof category === 'string' && category.trim() ? category.trim().slice(0, 40) : 'GENERAL',
        urgencyLevel: typeof urgencyLevel === 'string' && urgencyLevel.trim() ? urgencyLevel.trim().slice(0, 30) : 'HIGH',
        requiredAmbulanceType: ambType,
        isDemo: false, // Server-enforced: public guest SOS is never trusted to override demo/production flags
        isGuest: true,
        guestTokenHash,
        guestExpiresAt,
        guestContactName: safeContactName,
        guestContactPhone: safeContactPhone,
      },
      include: { driver: true, ambulance: true, trip: true },
    });

    await prisma.emergencyEvent.create({
      data: {
        requestId: newRequest.id,
        eventType: 'GUEST_SOS_CREATED',
        actorId: 'GUEST_SESSION',
        actorRole: 'GUEST',
        previousState: null,
        newState: RequestStatus.SEARCHING,
        metadata: JSON.stringify({
          pickupLat: lat,
          pickupLng: lng,
          pickupAccuracyMeters: validAccuracy,
          category: newRequest.category,
          urgencyLevel: newRequest.urgencyLevel,
          ambType,
          notes: typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 300) : null,
        }),
        isDemo: false,
      },
    });

    emitEmergencyEvent(
      'emergency_created',
      {
        patientId: relayUserId,
        requestId: newRequest.id,
      },
      {
        requestId: newRequest.id,
        status: newRequest.status,
        pickupLat: lat,
        pickupLng: lng,
        pickupAccuracyMeters: validAccuracy,
        pickupAddress: newRequest.pickupAddress,
        category: newRequest.category,
        urgencyLevel: newRequest.urgencyLevel,
        isDemo: false,
        isGuest: true,
      },
    );

    const { rankedCandidates } = await discoverAndRankCandidates({
      id: newRequest.id,
      pickupLat: lat,
      pickupLng: lng,
      requiredAmbulanceType: ambType,
      isDemo: false,
    });

    setGuestSessionCookie(res, newRequest.id, rawToken);

    if (rankedCandidates.length > 0) {
      const topCandidate = rankedCandidates[0];
      await dispatchOfferToCandidate(newRequest.id, topCandidate, 45);
      const updated = await prisma.emergencyRequest.findUnique({
        where: { id: newRequest.id },
        include: { driver: true, ambulance: true, trip: true },
      });
      return res.status(201).json({
        status: 'success',
        message: 'Emergency SOS submitted. Dispatching nearest eligible ambulance.',
        request: formatGuestStatusPayload(updated || newRequest),
        officialEmergencyFallback: OFFICIAL_112_NOTICE,
      });
    }

    const noAmbReq = await prisma.emergencyRequest.update({
      where: { id: newRequest.id },
      data: { status: RequestStatus.NO_ELIGIBLE_AMBULANCE },
      include: { driver: true, ambulance: true, trip: true },
    });

    return res.status(200).json({
      status: 'success',
      code: 'NO_ELIGIBLE_AMBULANCE',
      message: 'No eligible ambulances are currently available nearby. Please dial official emergency 112 immediately.',
      request: formatGuestStatusPayload(noAmbReq),
      officialEmergencyFallback: OFFICIAL_112_NOTICE,
    });
  } catch (error: any) {
    console.error('[Guest SOS] Database/dispatch error:', error?.code || error?.message);
    return res.status(503).json({
      status: 'error',
      code: 'GUEST_SOS_UNAVAILABLE',
      message: 'Unable to save emergency request right now. Please dial official emergency 112 immediately.',
      officialEmergencyFallback: OFFICIAL_112_NOTICE,
    });
  }
});

router.get('/guest/status', rateLimiter(60, 60 * 1000), async (req, res) => {
  const parsed = parseGuestCookie(req);
  if (!parsed) {
    return res.status(401).json({
      status: 'fail',
      code: 'GUEST_SESSION_INVALID',
      message: 'No active guest emergency session found.',
    });
  }

  try {
    const request = await prisma.emergencyRequest.findUnique({
      where: { id: parsed.requestId },
      include: {
        driver: { select: { id: true, name: true, phone: true } },
        ambulance: true,
        trip: true,
      },
    });

    if (
      !request ||
      !request.isGuest ||
      !verifyGuestTokenHash(request.guestTokenHash, parsed.rawToken) ||
      !request.guestExpiresAt ||
      new Date(request.guestExpiresAt).getTime() <= Date.now()
    ) {
      return res.status(401).json({
        status: 'fail',
        code: 'GUEST_SESSION_INVALID',
        message: 'Guest emergency session is invalid or expired.',
      });
    }

    return res.status(200).json({
      status: 'success',
      request: formatGuestStatusPayload(request),
      officialEmergencyFallback: OFFICIAL_112_NOTICE,
    });
  } catch (error: any) {
    return res.status(503).json({
      status: 'error',
      code: 'GUEST_SOS_UNAVAILABLE',
      message: 'Unable to retrieve emergency request status right now.',
    });
  }
});

router.post('/guest/cancel', rateLimiter(10, 60 * 1000), async (req, res) => {
  const parsed = parseGuestCookie(req);
  if (!parsed) {
    return res.status(401).json({
      status: 'fail',
      code: 'GUEST_SESSION_INVALID',
      message: 'No active guest emergency session found.',
    });
  }

  try {
    const request = await prisma.emergencyRequest.findUnique({
      where: { id: parsed.requestId },
    });

    if (
      !request ||
      !request.isGuest ||
      !verifyGuestTokenHash(request.guestTokenHash, parsed.rawToken) ||
      !request.guestExpiresAt ||
      new Date(request.guestExpiresAt).getTime() <= Date.now()
    ) {
      return res.status(401).json({
        status: 'fail',
        code: 'GUEST_SESSION_INVALID',
        message: 'Guest emergency session is invalid or expired.',
      });
    }

    const updated = await prisma.emergencyRequest.update({
      where: { id: request.id },
      data: { status: RequestStatus.CANCELLED },
    });

    await prisma.dispatchAttempt.updateMany({
      where: { requestId: request.id, status: DispatchAttemptStatus.OFFERED },
      data: { status: DispatchAttemptStatus.EXPIRED, respondedAt: new Date() },
    });

    await prisma.emergencyEvent.create({
      data: {
        requestId: request.id,
        eventType: 'GUEST_SOS_CANCELLED',
        actorId: 'GUEST_SESSION',
        actorRole: 'GUEST',
        previousState: request.status,
        newState: RequestStatus.CANCELLED,
        isDemo: false,
      },
    });

    res.clearCookie(GUEST_COOKIE_NAME, { path: '/' });
    return res.status(200).json({
      status: 'success',
      message: 'Emergency request cancelled.',
      request: formatGuestStatusPayload(updated),
    });
  } catch (error: any) {
    return res.status(503).json({
      status: 'error',
      code: 'GUEST_SOS_UNAVAILABLE',
      message: 'Unable to cancel emergency request right now.',
    });
  }
});

// -------------------------------------------------------------
// 1b. Service Area Inspection & Configuration
// -------------------------------------------------------------
router.get('/service-area', async (_req, res) => {
  try {
    const areas = await prisma.serviceArea.findMany();
    const pilotArea = areas.find((a: any) => a.isPilot) || areas[0] || {
      centerLat: 21.1458,
      centerLng: 79.0882,
      city: 'Nagpur',
      state: 'Maharashtra',
      country: 'India',
    };
    const activeCities = Array.from(new Set(areas.filter((a: any) => a.isActive).map((a: any) => a.city)));
    return res.json({
      areas,
      activeCities,
      pilotCenter: {
        lat: pilotArea.centerLat,
        lng: pilotArea.centerLng,
        city: pilotArea.city,
        state: pilotArea.state,
        country: pilotArea.country || 'India',
      },
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to retrieve service areas' });
  }
});

router.put('/service-area/:id', authenticate, authorize([Role.SUPER_ADMIN]), async (req: AuthRequest, res) => {
  const { id } = req.params;
  const { radiusKm, isActive } = req.body;

  try {
    const updated = await prisma.serviceArea.update({
      where: { id },
      data: {
        ...(radiusKm !== undefined && { radiusKm: parseFloat(radiusKm) }),
        ...(isActive !== undefined && { isActive: Boolean(isActive) }),
      },
    });

    return res.json({
      message: 'Service area boundary updated successfully',
      serviceArea: updated,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to update service area' });
  }
});

// -------------------------------------------------------------
// CONTROLLED EMERGENCY WORKFLOW TEST (SANDBOX DRILL)
// -------------------------------------------------------------
const EMERGENCY_TEST_CONTACT_PHONE = process.env.EMERGENCY_TEST_CONTACT_PHONE || '+918669202393';
const EMERGENCY_TEST_CONTACT_NAME = process.env.EMERGENCY_TEST_CONTACT_NAME || 'TEST CONTACT';

/**
 * 1. GET /api/v1/sos/test-workflow/config
 * Retrieves test contact configuration, live carrier readiness, and sandbox constraints.
 */
router.get('/test-workflow/config', authenticate, async (_req: AuthRequest, res) => {
  const carrier = getCarrierProviderStatus();
  return res.json({
    testContact: {
      phone: EMERGENCY_TEST_CONTACT_PHONE,
      name: EMERGENCY_TEST_CONTACT_NAME,
      countryCode: '+91',
      isTest: true,
      label: 'TEST CONTACT',
    },
    carrier: {
      isConfigured: carrier.isConfigured,
      provider: carrier.provider,
      fromNumber: carrier.fromNumber,
      statusMessage: carrier.isConfigured
        ? 'Live SMS carrier configured (Twilio)'
        : 'Automated carrier delivery unavailable (no live Twilio account). Mock simulation is prohibited.',
    },
    safetyGuidelines: {
      isDemoSandbox: true,
      realAmbulanceDispatched: false,
      hospitalErNotified: false,
      officialEmergencyFallback: OFFICIAL_112_NOTICE,
    },
  });
});

/**
 * 2. POST /api/v1/sos/test-workflow/initiate
 * Initiates controlled test SOS: captures coordinates, creates persistent demo record in DB,
 * generates unique test request ID, and prepares standardized test emergency notification payload.
 */
router.post('/test-workflow/initiate', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const {
    pickupLat,
    pickupLng,
    gpsPermission = 'GRANTED',
    gpsAccuracy,
    pickupAddress,
    notes,
  } = req.body;

  const lat = typeof pickupLat === 'number' ? pickupLat : parseFloat(pickupLat);
  const lng = typeof pickupLng === 'number' ? pickupLng : parseFloat(pickupLng);

  if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({
      message: 'Invalid coordinate values. Valid GPS coordinates required for test workflow.',
      code: 'INVALID_COORDINATES',
    });
  }

  try {
    // Create persistent EmergencyRequest record in database (isolated demo record)
    const emergencyRequest = await prisma.emergencyRequest.create({
      data: {
        patientId: req.user.id,
        pickupLat: lat,
        pickupLng: lng,
        pickupAddress: pickupAddress || 'Controlled SOS Test Drill — Nagpur Location',
        category: 'EMERGENCY_TEST_WORKFLOW',
        urgencyLevel: 'TEST_DRILL',
        status: RequestStatus.PENDING,
        isDemo: true, // Strictly isolated demo / test flag
      },
    });

    const shortId = emergencyRequest.id.substring(0, 8).toUpperCase();
    const testEmergencyId = `LL-TEST-${shortId}`;
    const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;
    const requestTimestamp = new Date().toISOString();
    const formattedIST = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
    const accuracyNumber = typeof gpsAccuracy === 'number' && !isNaN(gpsAccuracy) ? Math.round(gpsAccuracy) : null;
    const accuracySuffix = accuracyNumber !== null ? ` (Accuracy: ±${accuracyNumber}m)` : '';

    // Standardized emergency notification payload strictly complying with test format
    const notificationMessage = `[TEST ONLY] LIFELINK SOS TEST\nTest Request ID: ${testEmergencyId}\nCoordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}${accuracySuffix}\nGoogle Maps: ${mapsUrl}\nTimestamp: ${formattedIST} IST\nPatient: ${req.user.name || 'Test Patient'} (ID: ${req.user.id})\nAuthorized Recipient: ${EMERGENCY_TEST_CONTACT_NAME} (${EMERGENCY_TEST_CONTACT_PHONE})\nAmbulance Dispatch: NOT ATTEMPTED — TEST MODE\nNote: Controlled emergency test. No real dispatch triggered.`;

    // Persist audit event
    await prisma.emergencyEvent.create({
      data: {
        requestId: emergencyRequest.id,
        eventType: 'TEST_SOS_INITIATED',
        actorId: req.user.id,
        actorRole: req.user.role,
        newState: 'INITIATED',
        isDemo: true,
        metadata: JSON.stringify({
          testEmergencyId,
          gpsPermission,
          coordinates: { lat, lng },
          accuracy: accuracyNumber,
          mapsUrl,
          requestTimestamp,
          patientId: req.user.id,
          patientName: req.user.name || 'Test Patient',
          recipient: { name: EMERGENCY_TEST_CONTACT_NAME, phone: EMERGENCY_TEST_CONTACT_PHONE },
          ambulanceDispatch: 'NOT ATTEMPTED — TEST MODE',
          notificationPrepared: notificationMessage,
          userNotes: notes || null,
        }),
      },
    });

    const carrier = getCarrierProviderStatus();

    // Safe sanitized console log (no raw coordinates exposed)
    console.log(`[LifeLink Test Workflow] SOS Test Initiated: ${testEmergencyId} for User ${req.user.id} (GPS Permission: ${gpsPermission}, Accuracy: ±${accuracyNumber ?? 'N/A'}m)`);

    return res.status(201).json({
      success: true,
      requestId: emergencyRequest.id,
      testEmergencyId,
      status: 'INITIATED',
      patientId: req.user.id,
      gps: {
        permission: gpsPermission,
        lat,
        lng,
        accuracy: accuracyNumber,
        mapsUrl,
        capturedAt: requestTimestamp,
      },
      notificationPayload: {
        testEmergencyId,
        recipient: {
          name: EMERGENCY_TEST_CONTACT_NAME,
          phone: EMERGENCY_TEST_CONTACT_PHONE,
        },
        mapsUrl,
        coordinates: { lat, lng },
        accuracy: accuracyNumber,
        messageBody: notificationMessage,
        preparedAt: requestTimestamp,
        formattedIST,
        testModeDesignation: 'TEST ONLY',
      },
      carrier: {
        isConfigured: carrier.isConfigured,
        provider: carrier.provider,
      },
      dispatchStatus: 'NOT ATTEMPTED — TEST MODE',
      timestamp: requestTimestamp,
      officialEmergencyFallback: OFFICIAL_112_NOTICE,
    });
  } catch (error: any) {
    console.error('[LifeLink Test Workflow ERROR] Failed to initiate test SOS:', error);
    return res.status(500).json({
      message: error.message || 'Failed to initiate controlled test SOS',
      code: 'TEST_INITIATION_FAILED',
    });
  }
});

/**
 * 3. POST /api/v1/sos/test-workflow/send-location
 * Sends patient-approved test location coordinates to the test contact with explicit confirmation.
 * Strict safety rule: If no SMS carrier is configured, reports delivery UNAVAILABLE and NEVER simulates success.
 */
router.post('/test-workflow/send-location', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const { requestId, confirmedByUser } = req.body;

  if (!requestId) {
    return res.status(400).json({ message: 'requestId is required.', code: 'MISSING_REQUEST_ID' });
  }

  if (!confirmedByUser) {
    return res.status(400).json({
      message: 'Explicit user confirmation is required before dispatching emergency test location.',
      code: 'CONFIRMATION_REQUIRED',
    });
  }

  try {
    const emergencyRequest = await prisma.emergencyRequest.findUnique({
      where: { id: requestId },
    });

    if (!emergencyRequest || !emergencyRequest.isDemo) {
      return res.status(404).json({
        message: 'Active emergency test record not found or not in demo sandbox mode.',
        code: 'TEST_REQUEST_NOT_FOUND',
      });
    }

    if (req.user!.role !== Role.SUPER_ADMIN && emergencyRequest.patientId !== req.user!.id) {
      return res.status(403).json({
        message: 'Forbidden: You can only control your own SOS test workflow.',
        code: 'FORBIDDEN_TEST_WORKFLOW_ACCESS',
      });
    }

    const shortId = emergencyRequest.id.substring(0, 8).toUpperCase();
    const testEmergencyId = `LL-TEST-${shortId}`;
    const lat = emergencyRequest.pickupLat;
    const lng = emergencyRequest.pickupLng;
    const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;
    const formattedIST = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

    // Retrieve accuracy from initiate event if logged
    const initEvent = await prisma.emergencyEvent.findFirst({
      where: { requestId: emergencyRequest.id, eventType: 'TEST_SOS_INITIATED' },
    });
    let accuracyText = '';
    if (initEvent?.metadata) {
      try {
        const meta = JSON.parse(initEvent.metadata);
        if (meta.accuracy) accuracyText = ` (Accuracy: ±${Math.round(meta.accuracy)}m)`;
      } catch { }
    }

    const messageBody = `[TEST ONLY] LIFELINK SOS TEST\nTest Request ID: ${testEmergencyId}\nCoordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}${accuracyText}\nGoogle Maps: ${mapsUrl}\nTimestamp: ${formattedIST} IST\nPatient: ${req.user.name || 'Test Patient'} (ID: ${req.user.id})\nAuthorized Recipient: ${EMERGENCY_TEST_CONTACT_NAME} (${EMERGENCY_TEST_CONTACT_PHONE})\nAmbulance Dispatch: NOT ATTEMPTED — TEST MODE\nNote: Controlled emergency test. No real dispatch triggered.`;

    // Attempt live carrier delivery (requireRealProvider = true to forbid simulated mock success)
    const smsResult = await sendSMS(EMERGENCY_TEST_CONTACT_PHONE, messageBody, {
      requireRealProvider: true,
    });

    const isCarrierLive = isSmsProviderConfigured();
    const cleanPhoneDigits = EMERGENCY_TEST_CONTACT_PHONE.replace(/\+/g, '').replace(/\D/g, '');
    const smsDeepLink = `sms:${EMERGENCY_TEST_CONTACT_PHONE}?body=${encodeURIComponent(messageBody)}`;
    const whatsappDeepLink = `https://wa.me/${cleanPhoneDigits}?text=${encodeURIComponent(messageBody)}`;

    // Log the delivery attempt in audit trail
    await prisma.emergencyEvent.create({
      data: {
        requestId: emergencyRequest.id,
        eventType: 'TEST_LOCATION_DELIVERY_ATTEMPTED',
        actorId: req.user.id,
        actorRole: req.user.role,
        newState: smsResult.success ? 'DELIVERY_SUCCESS' : 'DELIVERY_FAILED',
        isDemo: true,
        metadata: JSON.stringify({
          testEmergencyId,
          recipient: EMERGENCY_TEST_CONTACT_PHONE,
          deliveryMode: smsResult.deliveryMode,
          deliveryStatus: smsResult.deliveryStatus,
          success: smsResult.success,
          error: smsResult.error || null,
          carrierConfigured: isCarrierLive,
          provider: isCarrierLive ? 'Twilio' : 'NONE',
          timestamp: new Date().toISOString(),
        }),
      },
    });

    return res.json({
      success: smsResult.success,
      deliveryStatus: smsResult.deliveryStatus,
      deliveryMode: smsResult.deliveryMode,
      error: smsResult.error || null,
      carrierConfigured: isCarrierLive,
      carrierNotice: smsResult.success
        ? 'Emergency notification accepted by live carrier provider for delivery.'
        : 'Automated carrier delivery is unavailable because no live SMS provider (Twilio) is configured in backend environment. Simulation is prohibited.',
      recipient: {
        name: EMERGENCY_TEST_CONTACT_NAME,
        phone: EMERGENCY_TEST_CONTACT_PHONE,
      },
      location: {
        lat,
        lng,
        mapsUrl,
      },
      messageBody,
      directLinks: {
        sms: smsDeepLink,
        whatsapp: whatsappDeepLink,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('[LifeLink Test Workflow ERROR] Location delivery error:', error);
    return res.status(500).json({
      message: error.message || 'Failed to execute test location delivery',
      code: 'DELIVERY_EXECUTION_ERROR',
    });
  }
});

/**
 * 4. POST /api/v1/sos/test-workflow/call-action
 * Records initiation of the telephone dialer link action.
 * Accurately logs that dialer was triggered without falsely claiming the call completed.
 */
router.post('/test-workflow/call-action', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const { requestId } = req.body;

  if (!requestId) {
    return res.status(400).json({ message: 'requestId is required.', code: 'MISSING_REQUEST_ID' });
  }

  try {
    const emergencyRequest = await prisma.emergencyRequest.findUnique({
      where: { id: requestId },
    });

    if (!emergencyRequest || !emergencyRequest.isDemo) {
      return res.status(404).json({
        message: 'Active emergency test record not found or not in demo sandbox mode.',
        code: 'TEST_REQUEST_NOT_FOUND',
      });
    }

    if (req.user!.role !== Role.SUPER_ADMIN && emergencyRequest.patientId !== req.user!.id) {
      return res.status(403).json({
        message: 'Forbidden: You can only control your own SOS test workflow.',
        code: 'FORBIDDEN_TEST_WORKFLOW_ACCESS',
      });
    }

    const timestamp = new Date().toISOString();

    // Persist dialer trigger event
    await prisma.emergencyEvent.create({
      data: {
        requestId: emergencyRequest.id,
        eventType: 'TEST_CALL_DIALER_INITIATED',
        actorId: req.user.id,
        actorRole: req.user.role,
        newState: 'DIALER_LAUNCHED',
        isDemo: true,
        metadata: JSON.stringify({
          recipient: EMERGENCY_TEST_CONTACT_PHONE,
          recipientName: EMERGENCY_TEST_CONTACT_NAME,
          dialerUri: `tel:${EMERGENCY_TEST_CONTACT_PHONE}`,
          status: 'DIALER_LAUNCHED',
          note: 'Device telephone dialer launched via tel: protocol. Actual call completion depends on physical user placement on device.',
          timestamp,
        }),
      },
    });

    return res.json({
      success: true,
      status: 'DIALER_LAUNCHED',
      dialerUri: `tel:${EMERGENCY_TEST_CONTACT_PHONE}`,
      recipient: {
        name: EMERGENCY_TEST_CONTACT_NAME,
        phone: EMERGENCY_TEST_CONTACT_PHONE,
      },
      disclaimer:
        'Telephone dialer launched on device. Web security policies prevent automatic detection of physical call duration or connection.',
      timestamp,
    });
  } catch (error: any) {
    return res.status(500).json({
      message: error.message || 'Failed to record call action',
      code: 'CALL_ACTION_LOG_FAILED',
    });
  }
});

/**
 * 5. GET /api/v1/sos/test-workflow/results/:requestId
 * Retrieves complete audit summary and timeline for a given controlled test SOS drill.
 */
router.get('/test-workflow/results/:requestId', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const { requestId } = req.params;

  try {
    const emergencyRequest = await prisma.emergencyRequest.findUnique({
      where: { id: requestId },
      include: {
        events: {
          orderBy: { timestamp: 'asc' },
        },
      },
    });

    if (!emergencyRequest || !emergencyRequest.isDemo) {
      return res.status(404).json({
        message: 'Controlled test record not found.',
        code: 'TEST_RECORD_NOT_FOUND',
      });
    }

    if (req.user!.role !== Role.SUPER_ADMIN && emergencyRequest.patientId !== req.user!.id) {
      return res.status(403).json({
        message: 'Forbidden: You can only inspect your own SOS test workflow results.',
        code: 'FORBIDDEN_TEST_WORKFLOW_ACCESS',
      });
    }

    const shortId = emergencyRequest.id.substring(0, 8).toUpperCase();
    const testEmergencyId = `LL-TEST-${shortId}`;
    const lat = emergencyRequest.pickupLat;
    const lng = emergencyRequest.pickupLng;
    const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;

    const initiateEvent = emergencyRequest.events.find((e) => e.eventType === 'TEST_SOS_INITIATED');
    const deliveryEvent = emergencyRequest.events.find((e) => e.eventType === 'TEST_LOCATION_DELIVERY_ATTEMPTED');
    const callEvent = emergencyRequest.events.find((e) => e.eventType === 'TEST_CALL_DIALER_INITIATED');

    let initMeta: any = {};
    if (initiateEvent?.metadata) {
      try { initMeta = JSON.parse(initiateEvent.metadata); } catch { }
    }

    let deliveryMeta: any = {};
    if (deliveryEvent?.metadata) {
      try { deliveryMeta = JSON.parse(deliveryEvent.metadata); } catch { }
    }

    let callMeta: any = {};
    if (callEvent?.metadata) {
      try { callMeta = JSON.parse(callEvent.metadata); } catch { }
    }

    const carrier = getCarrierProviderStatus();

    return res.json({
      testEmergencyId,
      requestId: emergencyRequest.id,
      createdAt: emergencyRequest.createdAt,
      status: emergencyRequest.status,
      isDemo: true,
      patientId: emergencyRequest.patientId,
      // 6 Core Statuses
      sosRecordCreated: {
        status: 'CREATED',
        requestId: emergencyRequest.id,
        testEmergencyId,
        isDemo: true,
        patientId: emergencyRequest.patientId,
        createdAt: emergencyRequest.createdAt,
      },
      gpsCaptured: {
        status: 'CAPTURED',
        lat,
        lng,
        accuracy: initMeta.accuracy ?? null,
        permission: initMeta.gpsPermission || 'GRANTED',
        mapsUrl,
        timestamp: initMeta.requestTimestamp || emergencyRequest.createdAt,
      },
      notificationPrepared: {
        status: 'PREPARED',
        recipient: {
          name: EMERGENCY_TEST_CONTACT_NAME,
          phone: EMERGENCY_TEST_CONTACT_PHONE,
        },
        mapsUrl,
        messageBody: initMeta.notificationPrepared || `[TEST ONLY] LIFELINK SOS TEST\nTest Request ID: ${testEmergencyId}\nCoordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}\nGoogle Maps: ${mapsUrl}`,
        testModeDesignation: 'TEST ONLY',
        preparedAt: initMeta.requestTimestamp || emergencyRequest.createdAt,
      },
      notificationDelivered: {
        status: deliveryEvent
          ? (deliveryMeta.success ? 'DELIVERED' : 'FAILED')
          : 'NOT_ATTEMPTED',
        attempted: Boolean(deliveryEvent),
        success: deliveryMeta.success ?? false,
        deliveryStatus: deliveryMeta.deliveryStatus || 'NOT_ATTEMPTED',
        deliveryMode: deliveryMeta.deliveryMode || 'NONE',
        carrierConfigured: carrier.isConfigured,
        carrierProvider: carrier.provider,
        error: deliveryMeta.error || (!carrier.isConfigured ? 'Automatic delivery requires an integration. No live SMS carrier configured.' : null),
        timestamp: deliveryMeta.timestamp || null,
      },
      callActionInitiated: {
        status: callEvent ? 'DIALER_LAUNCHED' : 'NOT_INITIATED',
        dialerLaunched: Boolean(callEvent),
        statusLabel: callMeta.status || (callEvent ? 'DIALER_LAUNCHED' : 'NOT_INITIATED'),
        dialerUri: `tel:${EMERGENCY_TEST_CONTACT_PHONE}`,
        recipient: EMERGENCY_TEST_CONTACT_PHONE,
        timestamp: callMeta.timestamp || null,
        disclaimer: 'Device dialer triggered. Call completion requires physical placement by user on device.',
      },
      ambulanceDispatch: {
        status: 'NOT ATTEMPTED — TEST MODE',
        realAmbulanceDispatched: false,
        fakeVehiclePositionsCreated: false,
        note: 'Controlled test mode active. Real fleet dispatch strictly disabled.',
      },
      // Backwards compatible fields
      gps: {
        lat,
        lng,
        accuracy: initMeta.accuracy ?? null,
        mapsUrl,
        permission: initMeta.gpsPermission || 'GRANTED',
        capturedAt: initMeta.requestTimestamp || emergencyRequest.createdAt,
      },
      notification: {
        recipient: {
          name: EMERGENCY_TEST_CONTACT_NAME,
          phone: EMERGENCY_TEST_CONTACT_PHONE,
        },
        mapsUrl,
        preparedAt: initMeta.requestTimestamp || emergencyRequest.createdAt,
        testModeDesignation: 'TEST ONLY',
      },
      delivery: {
        attempted: Boolean(deliveryEvent),
        success: deliveryMeta.success ?? false,
        deliveryStatus: deliveryMeta.deliveryStatus || 'NOT_ATTEMPTED',
        deliveryMode: deliveryMeta.deliveryMode || 'NONE',
        carrierConfigured: carrier.isConfigured,
        carrierProvider: carrier.provider,
        error: deliveryMeta.error || null,
        timestamp: deliveryMeta.timestamp || null,
      },
      calling: {
        dialerLaunched: Boolean(callEvent),
        status: callMeta.status || (callEvent ? 'DIALER_LAUNCHED' : 'NOT_INITIATED'),
        timestamp: callMeta.timestamp || null,
        recipient: EMERGENCY_TEST_CONTACT_PHONE,
      },
      timeline: emergencyRequest.events.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        newState: e.newState,
        timestamp: e.timestamp,
        metadata: e.metadata ? JSON.parse(e.metadata) : null,
      })),
      safetyStatus: {
        zeroRealAmbulancesDispatched: true,
        zeroHospitalErNotified: true,
        nationalEmergencyFallback: OFFICIAL_112_NOTICE,
      },
    });
  } catch (error: any) {
    return res.status(500).json({
      message: error.message || 'Failed to retrieve test workflow results',
      code: 'RESULTS_FETCH_FAILED',
    });
  }
});

// -------------------------------------------------------------
// 2. View Emergency Request Details with Role Authorization
// -------------------------------------------------------------
router.get('/:id', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const { id } = req.params;
  const user = req.user;

  try {
    const request = await prisma.emergencyRequest.findUnique({
      where: { id },
      include: {
        patient: {
          select: { id: true, name: true, phone: true, patientProfile: true },
        },
        driver: {
          select: { id: true, name: true, phone: true },
        },
        ambulance: true,
        hospital: true,
        operator: true,
        trip: {
          include: { events: true },
        },
        dispatchAttempts: true,
        events: true,
        hospitalNotifications: true,
      },
    });

    if (!request) {
      return res.status(404).json({ message: 'Emergency request not found' });
    }

    // Role Authorization Boundaries (Section 10 & 16)
    let isAuthorized = false;
    let hospitalIdForAdmin: string | null = null;

    if (user.role === Role.SUPER_ADMIN) {
      isAuthorized = true;
    } else if (user.role === Role.PATIENT && request.patientId === user.id) {
      isAuthorized = true;
    } else if (user.role === Role.DRIVER) {
      // Driver is authorized only if currently assigned to the request OR holding an active PENDING offer
      if (request.driverId === user.id) {
        isAuthorized = true;
      } else {
        const hasPendingAttempt = request.dispatchAttempts?.some(
          (a: any) => a.driverId === user.id && String(a.status) === 'OFFERED'
        );
        if (hasPendingAttempt) isAuthorized = true;
      }
    } else if (user.role === Role.ADMIN_HOSPITAL) {
      // Hospital admin is authorized only if linked to the request's hospital
      const hospital = await prisma.hospital.findUnique({
        where: { adminUserId: user.id },
      });
      if (hospital && request.hospitalId === hospital.id) {
        isAuthorized = true;
        hospitalIdForAdmin = hospital.id;
      }
    } else if (user.role === Role.OPERATOR_ADMIN) {
      // Operator admin is authorized only if linked to the request's operator
      const operator = await prisma.ambulanceOperator.findUnique({
        where: { adminUserId: user.id },
      });
      if (operator && request.operatorId === operator.id) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return res.status(403).json({
        message: 'Access forbidden: You do not have permission to view this emergency record.',
        code: 'FORBIDDEN_EMERGENCY_ACCESS',
      });
    }

    // Apply role-based data minimization so drivers/hospitals/operators never receive unnecessary PII/clinical records
    let sanitizedRequest: any = request;
    if (user.role === Role.DRIVER) {
      const terminalStatuses = new Set([
        'COMPLETED',
        'CANCELLED',
        'REJECTED',
        'EXPIRED',
        'FAILED',
        'NO_ELIGIBLE_AMBULANCE',
      ]);
      const isActiveAssignedDriver =
        request.driverId === user.id && !terminalStatuses.has(String(request.status));
      const pp = (request.patient as any)?.patientProfile;
      const canShareClinical =
        isActiveAssignedDriver && Boolean(pp && pp.consentEmergencySharing !== false);

      sanitizedRequest = {
        ...request,
        dispatchAttempts: (request.dispatchAttempts || []).filter((a: any) => a.driverId === user.id),
        hospitalNotifications: [],
        patient: request.patient
          ? {
            id: request.patient.id,
            name: request.patient.name,
            ...(isActiveAssignedDriver ? { phone: request.patient.phone } : {}),
            patientProfile: canShareClinical
              ? {
                bloodGroup: pp.bloodGroup || null,
                allergies: pp.allergies || null,
                medicalConditions: pp.medicalConditions || null,
                medicalNotes: pp.medicalNotes || null,
                consentEmergencySharing: true,
              }
              : null,
          }
          : null,
      };
    } else if (user.role === Role.ADMIN_HOSPITAL || user.role === Role.OPERATOR_ADMIN) {
      const pp = (request.patient as any)?.patientProfile;
      const canShareClinical = Boolean(pp && pp.consentEmergencySharing !== false);
      sanitizedRequest = {
        ...request,
        ...(user.role === Role.ADMIN_HOSPITAL && hospitalIdForAdmin
          ? {
            hospitalNotifications: (request.hospitalNotifications || []).filter(
              (n: any) => n.hospitalId === hospitalIdForAdmin
            ),
          }
          : {}),
        patient: request.patient
          ? {
            id: request.patient.id,
            name: request.patient.name,
            phone: request.patient.phone,
            patientProfile: canShareClinical
              ? {
                bloodGroup: pp.bloodGroup || null,
                allergies: pp.allergies || null,
                medicalConditions: pp.medicalConditions || null,
                medicalNotes: pp.medicalNotes || null,
                consentEmergencySharing: true,
              }
              : null,
          }
          : null,
      };
    }

    return res.json({
      request: sanitizedRequest,
      officialEmergencyFallback: OFFICIAL_112_NOTICE,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to retrieve emergency details' });
  }
});

// -------------------------------------------------------------
// 3. Patient Cancellation with Explicit Lifecycle Rules
// -------------------------------------------------------------
router.post('/:id/cancel', rateLimiter(20, 60 * 1000), authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const { id } = req.params;
  const { reason = 'Cancelled by patient' } = req.body;

  try {
    const request = await prisma.emergencyRequest.findUnique({
      where: { id },
      include: { ambulance: true, trip: true },
    });

    if (!request) {
      return res.status(404).json({ message: 'Emergency request not found' });
    }

    // Only requesting patient or super admin can cancel
    if (request.patientId !== req.user.id && req.user.role !== Role.SUPER_ADMIN) {
      return res.status(403).json({ message: 'Only the requesting patient may cancel this SOS request' });
    }

    // State rule: CANNOT cancel once patient is picked up, in transit, or completed
    const nonCancellableStates: RequestStatus[] = [
      RequestStatus.PATIENT_PICKED_UP,
      RequestStatus.IN_TRANSIT,
      RequestStatus.AT_HOSPITAL,
      RequestStatus.AT_DESTINATION,
      RequestStatus.COMPLETED,
      RequestStatus.CANCELLED,
    ];

    if (nonCancellableStates.includes(request.status)) {
      return res.status(400).json({
        message: `Request cannot be cancelled in its current state: ${request.status}`,
        code: 'CANCELLATION_NOT_ALLOWED',
      });
    }

    const pendingOfferedAttempts = await prisma.dispatchAttempt.findMany({
      where: { requestId: id, status: DispatchAttemptStatus.OFFERED },
    });

    // Transactional cancellation
    const updated = await prisma.$transaction(async (tx: any) => {
      const updatedReq = await tx.emergencyRequest.update({
        where: { id },
        data: {
          status: RequestStatus.CANCELLED,
        },
      });

      // Free up assigned ambulance if one was committed
      if (request.ambulanceId) {
        await tx.ambulance.update({
          where: { id: request.ambulanceId },
          data: { isAvailable: true },
        });
      }

      // Update pending dispatch attempts & hospital notifications
      await tx.dispatchAttempt.updateMany({
        where: { requestId: id, status: DispatchAttemptStatus.OFFERED },
        data: { status: DispatchAttemptStatus.CANCELLED, respondedAt: new Date() },
      });

      if (tx.hospitalNotification) {
        await tx.hospitalNotification.updateMany({
          where: { requestId: id },
          data: { status: 'CANCELLED' },
        });
      }

      // Update trip if active
      if (request.trip) {
        await tx.emergencyTrip.update({
          where: { id: request.trip.id },
          data: {
            status: TripLifecycleStatus.CANCELLED,
            cancelledAt: new Date(),
            cancelReason: reason,
          },
        });
      }

      // Record cancellation event
      await tx.emergencyEvent.create({
        data: {
          requestId: id,
          tripId: request.trip?.id || null,
          eventType: 'REQUEST_CANCELLED',
          actorId: req.user!.id,
          actorRole: req.user!.role,
          previousState: request.status,
          newState: RequestStatus.CANCELLED,
          metadata: JSON.stringify({ reason }),
          isDemo: request.isDemo,
        },
      });

      return updatedReq;
    });

    // Broadcast cancellation (legacy + canonical)
    const io = getIO();
    if (io) {
      io.to(`patient:${request.patientId}`).emit('emergency:cancelled', {
        requestId: id,
        reason,
      });
      const notifiedDriverIds = new Set<string>();
      if (request.driverId) {
        notifiedDriverIds.add(request.driverId);
        io.to(`driver:${request.driverId}`).emit('emergency:cancelled', {
          requestId: id,
          reason,
        });
      }
      for (const att of pendingOfferedAttempts) {
        if (att.driverId && !notifiedDriverIds.has(att.driverId)) {
          io.to(`driver:${att.driverId}`).emit('dispatch:revoked', {
            requestId: id,
            attemptId: att.id,
            reason,
          });
          io.to(`driver:${att.driverId}`).emit('emergency:cancelled', {
            requestId: id,
            reason,
          });
        }
      }
      if (request.hospitalId) {
        io.to(`hospital:${request.hospitalId}`).emit('emergency:cancelled', {
          requestId: id,
          reason,
        });
      }
      if (request.operatorId) {
        io.to(`operator:${request.operatorId}`).emit('emergency:cancelled', {
          requestId: id,
          reason,
        });
      }
      io.to('super_admin_room').emit('telemetry:update');
    }

    emitEmergencyEvent(
      'emergency_cancelled',
      {
        patientId: request.patientId,
        driverId: request.driverId,
        hospitalId: request.hospitalId,
        operatorId: request.operatorId,
        requestId: id,
      },
      { requestId: id, reason, status: RequestStatus.CANCELLED }
    );

    return res.json({
      message: 'Emergency request successfully cancelled.',
      request: updated,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to cancel emergency request' });
  }
});

// -------------------------------------------------------------
// 4. Driver Offer Acceptance (Atomic & Concurrency-Safe)
// -------------------------------------------------------------
router.post('/offers/:attemptId/accept', rateLimiter(30, 60 * 1000), authenticate, authorize([Role.DRIVER]), async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const { attemptId } = req.params;

  try {
    const result = await atomicallyAcceptOffer(attemptId, req.user.id);
    if (!result.success) {
      if (result.code === 'OFFER_NOT_OFFERED') {
        const attempt = await prisma.dispatchAttempt.findUnique({ where: { id: attemptId } });
        if (attempt && attempt.driverId === req.user.id && attempt.status === DispatchAttemptStatus.ACCEPTED) {
          const existingTrip = await prisma.emergencyTrip.findFirst({
            where: { requestId: attempt.requestId, driverId: req.user.id },
            include: { ambulance: true, driver: true, request: true },
          });
          if (existingTrip) {
            return res.json({
              message: 'Offer already accepted. Reconnecting to active trip.',
              trip: existingTrip,
              isIdempotentReplay: true,
            });
          }
        }
      }
      const statusCode =
        result.code === 'UNAUTHORIZED_DRIVER'
          ? 403
          : result.code === 'OFFER_NOT_FOUND'
            ? 404
            : result.code === 'CONCURRENCY_LOCK' || result.code === 'REQUEST_ALREADY_ASSIGNED'
              ? 409
              : 400;
      return res.status(statusCode).json({
        message: result.error,
        code: result.code,
      });
    }

    return res.json({
      message: 'Offer accepted successfully. Proceed to patient pickup.',
      trip: result.trip,
      isIdempotentReplay: false,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to accept offer' });
  }
});

// -------------------------------------------------------------
// 5. Driver Offer Rejection / Timeout Escalation
// -------------------------------------------------------------
router.post('/offers/:attemptId/reject', rateLimiter(30, 60 * 1000), authenticate, authorize([Role.DRIVER]), async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const { attemptId } = req.params;
  const { reason = 'Driver declined' } = req.body;

  try {
    const attempt = await prisma.dispatchAttempt.findUnique({
      where: { id: attemptId },
    });

    if (!attempt) {
      return res.status(404).json({ message: 'Offer not found' });
    }

    if (attempt.driverId !== req.user.id) {
      return res.status(403).json({ message: 'You are not authorized to reject this offer' });
    }

    const escalationResult = await rejectOrExpireOffer(attemptId, req.user.id, 'REJECT', reason);

    return res.json({
      message: 'Offer rejected. Candidate escalation initiated.',
      escalation: escalationResult,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to reject offer' });
  }
});

// -------------------------------------------------------------
// 6. Driver Trip Lifecycle State Transition
// -------------------------------------------------------------
router.post('/trips/:tripId/status', rateLimiter(60, 60 * 1000), authenticate, authorize([Role.DRIVER]), async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

  const { tripId } = req.params;
  const { status } = req.body;

  const validStatuses: TripLifecycleStatus[] = [
    TripLifecycleStatus.AMBULANCE_ARRIVING,
    TripLifecycleStatus.PATIENT_PICKED_UP,
    TripLifecycleStatus.IN_TRANSIT,
    TripLifecycleStatus.AT_DESTINATION,
    TripLifecycleStatus.COMPLETED,
  ];

  if (!validStatuses.includes(status)) {
    return res.status(400).json({
      message: `Invalid trip status. Allowed values: ${validStatuses.join(', ')}`,
      code: 'INVALID_TRIP_STATUS',
    });
  }

  try {
    const trip = await prisma.emergencyTrip.findUnique({
      where: { id: tripId },
      include: { ambulance: true, request: true },
    });

    if (!trip) {
      return res.status(404).json({ message: 'Emergency trip not found' });
    }

    if (trip.driverId !== req.user.id) {
      return res.status(403).json({ message: 'You are not authorized to update this trip' });
    }

    const isCompleted = status === TripLifecycleStatus.COMPLETED;
    const isArrived = status === TripLifecycleStatus.AMBULANCE_ARRIVING;
    const isPickedUp = status === TripLifecycleStatus.PATIENT_PICKED_UP;

    const updated = await prisma.$transaction(async (tx: any) => {
      // 1. Update trip record
      const updateData: any = {
        status,
        updatedAt: new Date(),
      };
      if (isArrived && !trip.arrivedAt) updateData.arrivedAt = new Date();
      if (isPickedUp && !trip.pickedUpAt) updateData.pickedUpAt = new Date();
      if (isCompleted) updateData.completedAt = new Date();

      const updatedTrip = await tx.emergencyTrip.update({
        where: { id: tripId },
        data: updateData,
      });

      // 2. Synchronize EmergencyRequest status
      let reqStatus: RequestStatus = RequestStatus.IN_TRANSIT;
      if (status === TripLifecycleStatus.AMBULANCE_ARRIVING) reqStatus = RequestStatus.AMBULANCE_ARRIVING;
      if (status === TripLifecycleStatus.PATIENT_PICKED_UP) reqStatus = RequestStatus.PATIENT_PICKED_UP;
      if (status === TripLifecycleStatus.AT_DESTINATION) reqStatus = RequestStatus.AT_DESTINATION;
      if (status === TripLifecycleStatus.COMPLETED) reqStatus = RequestStatus.COMPLETED;

      const reqUpdateData: any = {
        status: reqStatus,
        completedAt: isCompleted ? new Date() : null,
      };
      if (status === TripLifecycleStatus.AT_DESTINATION) {
        reqUpdateData.hospitalHandoverStatus = 'ARRIVED_AT_ER';
      } else if (isCompleted) {
        reqUpdateData.hospitalHandoverStatus = 'HANDOVER_COMPLETE';
      }

      const updatedRequest = await tx.emergencyRequest.update({
        where: { id: trip.requestId },
        data: reqUpdateData,
        include: {
          driver: { select: { id: true, name: true, phone: true } },
          ambulance: true,
          hospital: true,
          trip: true,
        },
      });

      // 3. If trip completed, free up the vehicle
      if (isCompleted) {
        await tx.ambulance.update({
          where: { id: trip.ambulanceId },
          data: { isAvailable: true },
        });
      }

      // 4. Record event
      await tx.emergencyEvent.create({
        data: {
          requestId: trip.requestId,
          tripId: trip.id,
          eventType: `TRIP_${status}`,
          actorId: req.user!.id,
          actorRole: 'DRIVER',
          previousState: trip.status,
          newState: status,
          metadata: JSON.stringify({ timestamp: new Date() }),
          isDemo: trip.isDemo,
        },
      });

      return { updatedTrip, updatedRequest };
    });

    const safeUpdatedRequest = {
      ...updated.updatedRequest,
      driver: updated.updatedRequest?.driver
        ? {
          id: updated.updatedRequest.driver.id,
          name: updated.updatedRequest.driver.name,
          phone: updated.updatedRequest.driver.phone,
          ambulance: updated.updatedRequest.ambulance || trip.ambulance,
        }
        : undefined,
    };

    // Persist patient trip status notification reliably (independent of live socket state)
    await notifyPatientDispatchStatus(trip.request.patientId, trip.requestId, status, {
      driverName: req.user.name,
      vehicleNumber: trip.ambulance?.vehicleNumber,
      isDemo: Boolean(trip.isDemo),
    }).catch(() => { });

    const targets = {
      patientId: trip.request.patientId,
      driverId: req.user.id,
      hospitalId: trip.hospitalId,
      operatorId: trip.operatorId,
      requestId: trip.requestId,
    };

    if (status === TripLifecycleStatus.PATIENT_PICKED_UP) {
      emitEmergencyEvent('patient_picked_up', targets, {
        tripId,
        requestId: trip.requestId,
        status,
        driverId: req.user.id,
        driverName: req.user.name,
        vehicleNumber: trip.ambulance?.vehicleNumber,
      });
    } else if (status === TripLifecycleStatus.COMPLETED) {
      emitEmergencyEvent('emergency_completed', targets, {
        tripId,
        requestId: trip.requestId,
        status,
        completedAt: updated.updatedTrip.completedAt || new Date().toISOString(),
        driverId: req.user.id,
        vehicleNumber: trip.ambulance?.vehicleNumber,
      });
    }

    if (trip.hospitalId && (status === TripLifecycleStatus.IN_TRANSIT || status === TripLifecycleStatus.AT_DESTINATION)) {
      await notifyHospitalEmergency({
        hospitalId: trip.hospitalId,
        requestId: trip.requestId,
        tripId,
        patientId: trip.request.patientId,
        driverId: req.user.id,
        operatorId: trip.operatorId,
        severity: status === TripLifecycleStatus.AT_DESTINATION ? 'CRITICAL' : 'HIGH',
        title: status === TripLifecycleStatus.AT_DESTINATION ? 'Ambulance Arrived at ER' : 'Patient In Transit to ER',
        message:
          status === TripLifecycleStatus.AT_DESTINATION
            ? `Ambulance ${trip.ambulance?.vehicleNumber || ''} has arrived at your emergency entrance with patient.`
            : `Ambulance ${trip.ambulance?.vehicleNumber || ''} has picked up the patient and is en route to your ER.`,
        metadata: {
          status,
          vehicleNumber: trip.ambulance?.vehicleNumber,
          driverName: req.user.name,
          isDemo: Boolean(trip.isDemo),
        },
      }).catch(() => { });
    }

    // Real-time broadcast
    const io = getIO();
    if (io) {
      io.to(`patient:${trip.request.patientId}`).emit('trip:status_changed', {
        tripId,
        requestId: trip.requestId,
        status: safeUpdatedRequest.status,
        request: safeUpdatedRequest,
        driverId: req.user.id,
        driverName: req.user.name,
        vehicleNumber: trip.ambulance?.vehicleNumber,
        isDemo: trip.isDemo,
      });

      if (trip.hospitalId) {
        io.to(`hospital:${trip.hospitalId}`).emit('trip:status_changed', {
          tripId,
          status,
          isDemo: trip.isDemo,
        });

        // Dedicated Hospital Arrival Notification (Module D4 & F4)
        io.to(`hospital:${trip.hospitalId}`).emit('hospital:incoming_ambulance', {
          tripId,
          requestId: trip.requestId,
          status,
          driverId: req.user.id,
          ambulanceId: trip.ambulanceId,
          vehicleNumber: trip.ambulance.vehicleNumber,
          isDemo: trip.isDemo,
          timestamp: new Date().toISOString(),
        });
      }

      if (trip.operatorId) {
        io.to(`operator:${trip.operatorId}`).emit('trip:status_changed', {
          tripId,
          status,
          isDemo: trip.isDemo,
        });
      }

      io.to('super_admin_room').emit('telemetry:update');

      // Propagate milestone to active emergency trip share rooms
      try {
        const isTerminal = status === TripLifecycleStatus.COMPLETED || status === 'CANCELLED';
        if (isTerminal) {
          await prisma.emergencyTripShare.updateMany({
            where: { requestId: trip.requestId, status: 'ACTIVE' },
            data: { status: status === TripLifecycleStatus.COMPLETED ? 'COMPLETED' : 'CANCELLED' },
          });
        }

        const activeShares = await prisma.emergencyTripShare.findMany({
          where: { requestId: trip.requestId },
        });

        for (const s of activeShares) {
          io.to(`trip_share:${s.shareToken}`).emit('trip_share:milestone_updated', {
            shareToken: s.shareToken,
            status,
            milestone: status,
            isTerminal,
            timestamp: new Date().toISOString(),
          });
        }

        // Notify trusted contacts of milestones
        const patientUser = await prisma.user.findUnique({ where: { id: trip.request.patientId } });
        if (patientUser) {
          await notifyTrustedContactsOfTripMilestone({
            patientId: patientUser.id,
            patientName: patientUser.name,
            requestId: trip.requestId,
            milestone: status,
            message: `Emergency trip status updated to ${status}.`,
            shareToken: activeShares.length > 0 ? activeShares[0].shareToken : undefined,
          });
        }
      } catch {
        // Non-blocking for primary dispatch lifecycle
      }
    }

    return res.json({
      message: `Trip lifecycle updated to ${status}`,
      trip: updated.updatedTrip,
      request: safeUpdatedRequest,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to update trip status' });
  }
});

// -------------------------------------------------------------
// 6b. Emergency Trip Reassignment (Auditable & Escalating)
// -------------------------------------------------------------
router.post(
  '/trips/:tripId/reassign',
  authenticate,
  authorize([Role.SUPER_ADMIN, Role.ADMIN_HOSPITAL, Role.OPERATOR_ADMIN]),
  async (req: AuthRequest, res) => {
    if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

    const { tripId } = req.params;
    const { reason = 'Emergency reassignment requested' } = req.body;

    try {
      const trip = await prisma.emergencyTrip.findUnique({
        where: { id: tripId },
      });

      if (!trip) {
        return res.status(404).json({ message: 'Emergency trip not found' });
      }

      // Check tenant isolation
      if (req.user.role === Role.ADMIN_HOSPITAL) {
        const hosp = await prisma.hospital.findUnique({ where: { adminUserId: req.user.id } });
        if (!hosp || trip.hospitalId !== hosp.id) {
          return res.status(403).json({ message: 'Forbidden: You can only reassign trips belonging to your hospital' });
        }
      } else if (req.user.role === Role.OPERATOR_ADMIN) {
        const op = await prisma.ambulanceOperator.findUnique({ where: { adminUserId: req.user.id } });
        if (!op || trip.operatorId !== op.id) {
          return res.status(403).json({ message: 'Forbidden: You can only reassign trips belonging to your private operator' });
        }
      }

      const result = await reassignTripSafely(tripId, req.user.id, req.user.role, reason);

      if (!result.success) {
        return res.status(400).json({ message: result.error });
      }

      return res.json({
        message: result.message,
        newOfferDispatched: result.newOfferDispatched,
      });
    } catch (error: any) {
      return res.status(500).json({ message: error.message || 'Failed to reassign trip' });
    }
  }
);

// -------------------------------------------------------------
// 7. Driver Location Ping (Authenticated & Validated with Movement Calculation)
// -------------------------------------------------------------
const handleTripLocationPing = async (req: AuthRequest, res: any) => {
  if (!req.user) return res.status(401).json({ success: false, message: 'Unauthorized' });

  // Only drivers can push location pings
  if (req.user.role !== Role.DRIVER) {
    return res.status(403).json({ success: false, message: 'Forbidden: Only drivers can push location telemetry' });
  }

  const { tripId } = req.params;
  const rawLat = req.body.latitude !== undefined ? req.body.latitude : req.body.lat;
  const rawLng = req.body.longitude !== undefined ? req.body.longitude : req.body.lng;

  const latitude = parseFloat(rawLat);
  const longitude = parseFloat(rawLng);

  if (isNaN(latitude) || isNaN(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return res.status(400).json({ success: false, message: 'Invalid GPS coordinates', error: 'Invalid GPS coordinates', code: 'INVALID_COORDINATES' });
  }

  try {
    const trip = await prisma.emergencyTrip.findUnique({
      where: { id: tripId },
      include: { ambulance: true, request: true },
    });

    if (!trip) {
      return res.status(404).json({ success: false, error: 'Emergency trip not found', message: 'Emergency trip not found' });
    }

    if (trip.driverId !== req.user.id) {
      return res.status(403).json({ success: false, error: 'Forbidden', message: 'You are not the assigned driver for this trip' });
    }

    // Calculate movement status based on successive GPS observations (Module E1 & E2)
    const prevLat = trip.ambulance?.currentLat ?? latitude;
    const prevLng = trip.ambulance?.currentLng ?? longitude;
    const prevTime = trip.ambulance?.lastUpdated ? new Date(trip.ambulance.lastUpdated).getTime() : 0;
    const nowTime = Date.now();

    const clientSpeed = req.body.speedKmH !== undefined ? parseFloat(req.body.speedKmH) : undefined;
    let movementStatus = 'UNKNOWN';
    let speedKmH = 0;

    if (clientSpeed !== undefined && !isNaN(clientSpeed)) {
      speedKmH = clientSpeed;
      movementStatus = speedKmH > 3.0 ? 'MOVING' : 'STOPPED';
    } else if (prevTime > 0) {
      const elapsedMs = nowTime - prevTime;
      if (elapsedMs > 30 * 60 * 1000) {
        // Telemetry is stale (> 30 min) -> OFFLINE/UNKNOWN, never falsely inferred as STOPPED
        movementStatus = 'UNKNOWN';
        speedKmH = 0;
      } else if (elapsedMs >= 1000) {
        const timeHours = elapsedMs / (1000 * 3600);
        const distKm = calculateHaversineDistanceKm(prevLat, prevLng, latitude, longitude);
        if (timeHours > 0) {
          speedKmH = Math.round((distKm / timeHours) * 10) / 10;
          movementStatus = speedKmH > 3.0 ? 'MOVING' : 'STOPPED';
        }
      }
    } else {
      // First observation without speed sensor data: cannot infer STOPPED
      movementStatus = 'UNKNOWN';
    }

    const rawAccuracy = req.body.gpsAccuracy !== undefined ? req.body.gpsAccuracy : req.body.accuracy;
    const parsedAccuracy =
      rawAccuracy !== undefined && rawAccuracy !== null && rawAccuracy !== ''
        ? parseFloat(rawAccuracy)
        : null;
    const gpsAccuracy = parsedAccuracy !== null && !isNaN(parsedAccuracy) && parsedAccuracy >= 0 ? parsedAccuracy : null;

    // Update ambulance location, movement status, and speed in DB
    const updatedAmbulance = await prisma.ambulance.update({
      where: { id: trip.ambulanceId },
      data: {
        currentLat: latitude,
        currentLng: longitude,
        movementStatus,
        speedKmH,
        lastUpdated: new Date(),
      },
    });

    // Persist breadcrumb in LiveAmbulanceLocation
    const recordedPoint = await prisma.liveAmbulanceLocation.create({
      data: {
        vehicleId: trip.ambulanceId,
        tripId: trip.id,
        latitude,
        longitude,
        gpsAccuracy,
        speedKmH,
        movementStatus,
      },
    });

    const locationTimestamp = new Date().toISOString();
    const locationPayload = {
      driverId: req.user.id,
      ambulanceId: trip.ambulanceId,
      tripId: trip.id,
      requestId: trip.requestId,
      lat: latitude,
      lng: longitude,
      gpsAccuracy,
      vehicleNumber: updatedAmbulance.vehicleNumber,
      isDemo: trip.isDemo,
      isSimulated: false,
      movementStatus,
      speedKmH,
      timestamp: locationTimestamp,
    };

    // Broadcast location ping (legacy + canonical)
    const io = getIO();
    if (io) {
      io.to(`patient:${trip.request.patientId}`).emit('ambulance:location', locationPayload);

      if (trip.hospitalId) {
        io.to(`hospital:${trip.hospitalId}`).emit('ambulance:location', locationPayload);
      }
      if (trip.operatorId) {
        io.to(`operator:${trip.operatorId}`).emit('ambulance:location', locationPayload);
      }
      io.to('super_admin_room').emit('telemetry:driver_moved', locationPayload);

      // Broadcast to active authorized emergency trip share rooms
      try {
        const activeShares = await prisma.emergencyTripShare.findMany({
          where: { requestId: trip.requestId, status: 'ACTIVE' },
        });
        for (const s of activeShares) {
          if (s.allowLiveLocation) {
            io.to(`trip_share:${s.shareToken}`).emit('trip_share:location_updated', {
              lat: latitude,
              lng: longitude,
              movementStatus,
              speedKmH,
              timestamp: locationTimestamp,
            });
          }
        }
      } catch {
        // Non-blocking
      }
    }

    emitEmergencyEvent(
      'driver_location_updated',
      {
        patientId: trip.request.patientId,
        driverId: req.user.id,
        hospitalId: trip.hospitalId,
        operatorId: trip.operatorId,
        requestId: trip.requestId,
      },
      locationPayload
    );

    return res.json({
      success: true,
      lat: latitude,
      lng: longitude,
      gpsAccuracy,
      movementStatus,
      speedKmH,
      lastUpdated: locationTimestamp,
      locationRecordId: recordedPoint.id,
      isDemo: trip.isDemo,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message || 'Failed to update driver location' });
  }
};

router.post(['/trips/:tripId/location', '/trips/:tripId/location/ping'], authenticate, handleTripLocationPing);
router.patch(['/trips/:tripId/location', '/trips/:tripId/location/ping'], authenticate, handleTripLocationPing);

// 8. Authorized Trip Location Retrieval (Patient & Involved Stakeholders)
router.get('/trips/:tripId/location', authenticate, async (req: AuthRequest, res) => {
  if (!req.user) return res.status(401).json({ success: false, message: 'Unauthorized' });

  const { tripId } = req.params;

  try {
    const trip = await prisma.emergencyTrip.findUnique({
      where: { id: tripId },
      include: {
        ambulance: true,
        request: true,
      },
    });

    if (!trip) {
      return res.status(404).json({ success: false, error: 'Emergency trip not found' });
    }

    // Authorization: Patient involved, Assigned Driver, Hospital Admin, Operator Admin, or Super Admin
    const isPatient = trip.request.patientId === req.user.id;
    const isDriver = trip.driverId === req.user.id;
    const isSuperAdmin = req.user.role === Role.SUPER_ADMIN;
    let isHospitalAdmin = false;
    let isOperatorAdmin = false;

    if (req.user.role === Role.ADMIN_HOSPITAL && trip.hospitalId) {
      const hosp = await prisma.hospital.findUnique({ where: { adminUserId: req.user.id } });
      isHospitalAdmin = !!hosp && hosp.id === trip.hospitalId;
    }
    if (req.user.role === Role.OPERATOR_ADMIN && trip.operatorId) {
      const op = await prisma.ambulanceOperator.findUnique({ where: { adminUserId: req.user.id } });
      isOperatorAdmin = !!op && op.id === trip.operatorId;
    }

    if (!isPatient && !isDriver && !isSuperAdmin && !isHospitalAdmin && !isOperatorAdmin) {
      return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to track this trip' });
    }

    // Telemetry freshness
    const lastUpdatedMs = trip.ambulance.lastUpdated ? new Date(trip.ambulance.lastUpdated).getTime() : 0;
    const nowMs = Date.now();
    const ageSeconds = lastUpdatedMs > 0 ? Math.round((nowMs - lastUpdatedMs) / 1000) : 999999;
    const isStale = ageSeconds > 1800; // >30m

    const trail = await prisma.liveAmbulanceLocation.findMany({
      where: { vehicleId: trip.ambulanceId },
      orderBy: { recordedAt: 'desc' },
      take: 20,
    });
    const latestPoint = trail[0] || null;

    return res.json({
      success: true,
      tripId: trip.id,
      status: trip.status,
      vehicleNumber: trip.ambulance.vehicleNumber,
      ambulanceType: trip.ambulance.ambulanceType,
      currentLat: trip.ambulance.currentLat,
      currentLng: trip.ambulance.currentLng,
      gpsAccuracy: latestPoint?.gpsAccuracy ?? null,
      pickupLat: trip.request.pickupLat,
      pickupLng: trip.request.pickupLng,
      destinationLat: trip.destinationLat ?? trip.request.destinationLat ?? null,
      destinationLng: trip.destinationLng ?? trip.request.destinationLng ?? null,
      movementStatus: isStale ? 'UNKNOWN' : (trip.ambulance.movementStatus || 'STOPPED'),
      speedKmH: isStale ? 0 : (trip.ambulance.speedKmH || 0),
      dataFreshness: trip.isDemo ? 'SIMULATED' : (isStale ? 'STALE' : 'LIVE'),
      lastUpdated: trip.ambulance.lastUpdated,
      ageSeconds,
      trail,
      isDemo: trip.isDemo,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message || 'Failed to retrieve trip location' });
  }
});

// -------------------------------------------------------------

// -------------------------------------------------------------
// 9. Fleet Dashboards: Hospital & Operator Supply Channels
// -------------------------------------------------------------
router.get('/fleet/hospital', authenticate, authorize([Role.ADMIN_HOSPITAL, Role.SUPER_ADMIN]), async (req: AuthRequest, res) => {
  try {
    const hospital = await prisma.hospital.findUnique({
      where: { adminUserId: req.user!.id },
    });

    if (!hospital && req.user!.role !== Role.SUPER_ADMIN) {
      return res.status(404).json({ message: 'No hospital organization linked to this administrator' });
    }

    const hospitalId = hospital?.id;
    const ambulances = await prisma.ambulance.findMany({
      where: hospitalId ? { hospitalId } : undefined,
      include: {
        driver: {
          include: { driverProfile: true },
        },
        assignments: true,
      },
    });

    const activeRequests = await prisma.emergencyRequest.findMany({
      where: {
        hospitalId: hospitalId || undefined,
        status: {
          notIn: [RequestStatus.COMPLETED, RequestStatus.CANCELLED, RequestStatus.REJECTED],
        },
      },
      include: {
        patient: { select: { name: true, phone: true } },
        driver: { select: { name: true, phone: true } },
      },
    });

    return res.json({
      hospital,
      ambulances,
      activeRequests,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to load hospital fleet' });
  }
});

router.get('/fleet/operator', authenticate, authorize([Role.OPERATOR_ADMIN, Role.SUPER_ADMIN]), async (req: AuthRequest, res) => {
  try {
    const operator = await prisma.ambulanceOperator.findUnique({
      where: { adminUserId: req.user!.id },
    });

    if (!operator && req.user!.role !== Role.SUPER_ADMIN) {
      return res.status(404).json({ message: 'No ambulance operator linked to this administrator' });
    }

    const operatorId = operator?.id;
    const ambulances = await prisma.ambulance.findMany({
      where: operatorId ? { operatorId } : undefined,
      include: {
        driver: {
          include: { driverProfile: true },
        },
        assignments: true,
      },
    });

    const drivers = await prisma.user.findMany({
      where: {
        role: Role.DRIVER,
        ...(operatorId ? { operatorId } : {}),
      },
      include: {
        driverProfile: true,
        ambulance: true,
      },
    });

    const activeRequests = await prisma.emergencyRequest.findMany({
      where: {
        operatorId: operatorId || undefined,
        status: {
          notIn: [RequestStatus.COMPLETED, RequestStatus.CANCELLED, RequestStatus.REJECTED],
        },
      },
      include: {
        patient: { select: { name: true, phone: true } },
        driver: { select: { name: true, phone: true } },
      },
    });

    const pastRequests = await prisma.emergencyRequest.findMany({
      where: {
        operatorId: operatorId || undefined,
        status: {
          in: [RequestStatus.COMPLETED, RequestStatus.CANCELLED, RequestStatus.REJECTED],
        },
      },
      take: 30,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { name: true, phone: true } },
        driver: { select: { name: true, phone: true } },
        hospital: { select: { name: true, address: true } },
      },
    });

    return res.json({
      operator,
      ambulances,
      drivers,
      activeRequests,
      pastRequests,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to load operator fleet' });
  }
});

// POST /api/v1/sos/fleet/operator/ambulances - Private Operator registers an ambulance
router.post('/fleet/operator/ambulances', authenticate, authorize([Role.OPERATOR_ADMIN, Role.SUPER_ADMIN]), async (req: AuthRequest, res) => {
  const { vehicleNumber, ambulanceType, lat, lng } = req.body;

  if (!vehicleNumber || !ambulanceType) {
    return res.status(400).json({ message: 'vehicleNumber and ambulanceType are required' });
  }

  try {
    let operator = null;
    if (req.user!.role === Role.OPERATOR_ADMIN) {
      operator = await prisma.ambulanceOperator.findUnique({
        where: { adminUserId: req.user!.id },
      });
      if (!operator) {
        return res.status(404).json({ message: 'Ambulance operator organization not found' });
      }
    } else {
      const opId = req.body.operatorId;
      operator = await prisma.ambulanceOperator.findUnique({ where: { id: opId } });
      if (!operator) {
        return res.status(404).json({ message: 'Target operator organization not found' });
      }
    }

    const existing = await prisma.ambulance.findFirst({ where: { vehicleNumber } });
    if (existing) {
      return res.status(400).json({ message: 'Vehicle number already registered' });
    }

    const newAmbulance = await prisma.ambulance.create({
      data: {
        vehicleNumber,
        ambulanceType,
        operatorId: operator.id,
        isAvailable: false,
        currentLat: lat !== undefined ? parseFloat(lat) : 21.1458,
        currentLng: lng !== undefined ? parseFloat(lng) : 79.0882,
        verificationState: VerificationState.PENDING_REVIEW,
      },
    });

    return res.status(201).json(newAmbulance);
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to register operator ambulance' });
  }
});

// PUT /api/v1/sos/fleet/operator/ambulances/:id - Private Operator updates vehicle / assigns driver
router.put('/fleet/operator/ambulances/:id', authenticate, authorize([Role.OPERATOR_ADMIN, Role.SUPER_ADMIN]), async (req: AuthRequest, res) => {
  const { id } = req.params;
  const { driverId, maintenanceStatus, isAvailable } = req.body;

  try {
    const ambulance = await prisma.ambulance.findUnique({ where: { id } });
    if (!ambulance) {
      return res.status(404).json({ message: 'Ambulance not found' });
    }

    // Operator Tenant Isolation: Operator Admin cannot modify vehicles of another operator or hospital
    if (req.user!.role === Role.OPERATOR_ADMIN) {
      const operator = await prisma.ambulanceOperator.findUnique({
        where: { adminUserId: req.user!.id },
      });
      if (!operator || ambulance.operatorId !== operator.id) {
        return res.status(403).json({
          status: 'fail',
          code: 'UNAUTHORIZED_OPERATOR_ACCESS',
          message: 'Forbidden: You are not authorized to manage operations for another private ambulance operator.',
        });
      }

      // If assigning a driver, verify driver belongs to this operator's roster
      if (driverId) {
        const driver = await prisma.user.findFirst({
          where: { id: driverId, operatorId: operator.id, role: Role.DRIVER },
        });
        if (!driver) {
          return res.status(400).json({
            status: 'fail',
            code: 'DRIVER_NOT_IN_ROSTER',
            message: 'Target driver is not in your private operator roster.',
          });
        }
      }
    }

    const updated = await prisma.ambulance.update({
      where: { id },
      data: {
        ...(driverId !== undefined && { driverId: driverId || null }),
        ...(maintenanceStatus !== undefined && { maintenanceStatus }),
        ...(isAvailable !== undefined && { isAvailable: Boolean(isAvailable) }),
      },
    });

    return res.json(updated);
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to update operator ambulance' });
  }
});

// PUT /api/v1/sos/fleet/operator/drivers/:id - Private Operator manages driver roster
router.put('/fleet/operator/drivers/:id', authenticate, authorize([Role.OPERATOR_ADMIN, Role.SUPER_ADMIN]), async (req: AuthRequest, res) => {
  const { id } = req.params;
  const { membershipStatus } = req.body;

  try {
    const driverProfile = await prisma.driverProfile.findUnique({ where: { id } });
    if (!driverProfile) {
      return res.status(404).json({ message: 'Driver profile not found' });
    }

    // Operator Tenant Isolation
    if (req.user!.role === Role.OPERATOR_ADMIN) {
      const operator = await prisma.ambulanceOperator.findUnique({
        where: { adminUserId: req.user!.id },
      });
      if (!operator || driverProfile.operatorId !== operator.id) {
        return res.status(403).json({
          status: 'fail',
          code: 'UNAUTHORIZED_OPERATOR_ACCESS',
          message: 'Forbidden: You are not authorized to manage drivers for another private operator.',
        });
      }
    }

    const updated = await prisma.driverProfile.update({
      where: { id },
      data: {
        ...(membershipStatus !== undefined && { membershipStatus }),
      },
    });

    return res.json(updated);
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to update operator driver' });
  }
});

// -------------------------------------------------------------
// 10. Driver Dashboard Operational Status
// -------------------------------------------------------------
router.get('/driver/dashboard', authenticate, authorize([Role.DRIVER]), async (req: AuthRequest, res) => {
  try {
    const driverId = req.user!.id;

    // Driver Profile & Verification
    const profile = await prisma.driverProfile.findUnique({
      where: { userId: driverId },
      include: {
        hospital: true,
        operator: true,
        assignments: {
          where: { isCurrent: true },
          include: { ambulance: { include: { hospital: true, operator: true } } },
        },
      },
    });

    // Assigned Ambulance (direct driverId or current assignment)
    let ambulance = await prisma.ambulance.findUnique({
      where: { driverId },
      include: { hospital: true, operator: true },
    });
    if (!ambulance && profile?.assignments && profile.assignments.length > 0) {
      ambulance = profile.assignments[0].ambulance || null;
    }

    // Pending incoming offers for this driver (unexpired only)
    const nowMs = Date.now();
    const rawOffers = await prisma.dispatchAttempt.findMany({
      where: {
        driverId,
        status: DispatchAttemptStatus.OFFERED,
      },
      include: {
        request: {
          include: {
            patient: {
              select: { name: true },
            },
            hospital: true,
          },
        },
      },
    });
    const pendingOffers = rawOffers
      .filter((o: any) => !o.expiresAt || new Date(o.expiresAt).getTime() > nowMs)
      .map((o: any) => ({
        ...o,
        request: o.request
          ? {
            ...o.request,
            // Minimize patient details before driver acceptance (no phone/clinical record yet)
            patient: o.request.patient ? { name: o.request.patient.name } : undefined,
          }
          : o.request,
      }));

    // Active Trip (if any)
    const activeTrip = await prisma.emergencyTrip.findFirst({
      where: {
        driverId,
        status: {
          in: [
            TripLifecycleStatus.ACCEPTED,
            TripLifecycleStatus.AMBULANCE_ARRIVING,
            TripLifecycleStatus.PATIENT_PICKED_UP,
            TripLifecycleStatus.IN_TRANSIT,
            TripLifecycleStatus.AT_DESTINATION,
          ],
        },
      },
      include: {
        request: {
          include: {
            patient: {
              select: {
                id: true,
                name: true,
                phone: true,
                patientProfile: true,
              },
            },
            hospital: true,
          },
        },
        ambulance: true,
      },
    });

    // Clinical Data Minimization: expose essential emergency triage fields (bloodGroup, allergies)
    // ONLY during active dispatch AND when patient emergency sharing consent is enabled.
    if (activeTrip?.request?.patient) {
      const rawPatient: any = activeTrip.request.patient;
      const pp: any = rawPatient.patientProfile || null;
      const canShareEmergencyFields = pp && pp.consentEmergencySharing !== false;
      (activeTrip.request as any).patient = {
        id: rawPatient.id,
        name: rawPatient.name,
        phone: rawPatient.phone,
        patientProfile: canShareEmergencyFields
          ? {
            bloodGroup: pp.bloodGroup || null,
            allergies: pp.allergies || null,
            consentEmergencySharing: pp.consentEmergencySharing !== false,
          }
          : null,
      };
    }

    const isDevDemoDriver = isLocalDevDemoDriverAccount(req.user!.email);
    const effectiveProfile =
      isDevDemoDriver && profile
        ? {
            ...profile,
            verificationState: VerificationState.VERIFIED,
            membershipStatus: 'APPROVED',
            isDispatchEligible: true,
          }
        : profile;
    const effectiveAmbulance =
      isDevDemoDriver && ambulance
        ? {
            ...ambulance,
            verificationState: VerificationState.VERIFIED,
            verificationStatus: 'APPROVED',
          }
        : ambulance;

    return res.json({
      driver: {
        id: req.user!.id,
        name: req.user!.name,
        phone: (req.user as any).phone || '',
        email: req.user!.email,
      },
      profile: effectiveProfile,
      ambulance: effectiveAmbulance,
      pendingOffers,
      activeTrip,
      officialEmergencyFallback: OFFICIAL_112_NOTICE,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || 'Failed to load driver dashboard' });
  }
});

export default router;
