import { Server, Socket } from 'socket.io';
import { RequestStatus, TripType, AmbulanceType, Role, DispatchAttemptStatus, TripLifecycleStatus } from '@prisma/client';
import * as jwt from 'jsonwebtoken';
import prisma from './db';
import { sendEmergencyAlertToContacts } from './utils/smsService';
import { normalizeRole } from './middleware/auth';
import { metrics } from './utils/metrics';
import { logger } from './utils/logger';
import { verifySupabaseToken, isSupabaseServerConfigured } from './utils/supabaseClient';

// Haversine formula to compute distance in km
function getDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth's radius in km
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function deg2rad(deg: number): number {
  return deg * (Math.PI / 180);
}

// Maps driver userId to socket ID
const driverSockets = new Map<string, string>();
// Maps patient userId to socket ID
const patientSockets = new Map<string, string>();
// Maps hospital admin userId to socket ID
const hospitalSockets = new Map<string, string>();
// Telemetry sockets list
const telemetrySockets = new Set<string>();

interface DispatchQueue {
  requestId: string;
  candidates: string[];
  currentIndex: number;
  payload: any;
}
const dispatchQueues = new Map<string, DispatchQueue>();

const ALLOWED_SOCKET_DRIVER_STATUSES = new Set<string>([
  RequestStatus.ACCEPTED,
  RequestStatus.ARRIVING,
  RequestStatus.AMBULANCE_ARRIVING,
  RequestStatus.PATIENT_PICKED_UP,
  RequestStatus.IN_TRANSIT,
  RequestStatus.AT_HOSPITAL,
  RequestStatus.AT_DESTINATION,
  RequestStatus.COMPLETED,
  RequestStatus.REJECTED,
]);

const TERMINAL_REQUEST_STATUSES = new Set<string>([
  RequestStatus.COMPLETED,
  RequestStatus.CANCELLED,
  RequestStatus.REJECTED,
  RequestStatus.NO_ELIGIBLE_AMBULANCE,
  RequestStatus.FAILED,
]);

function sanitizePatientForParticipant(patient: any) {
  if (!patient) return null;
  const pp = patient.patientProfile;
  const canShareMedical = Boolean(pp && pp.consentEmergencySharing !== false);
  return {
    id: patient.id,
    name: patient.name,
    phone: patient.phone,
    patientProfile: canShareMedical
      ? {
          bloodGroup: pp.bloodGroup || null,
          allergies: pp.allergies || null,
          medicalConditions: pp.medicalConditions || null,
          medicalNotes: pp.medicalNotes || null,
          consentEmergencySharing: pp.consentEmergencySharing !== false,
        }
      : null,
  };
}

function sanitizeRequestForSocket(req: any) {
  if (!req) return null;
  return {
    ...req,
    ...(req.patient ? { patient: sanitizePatientForParticipant(req.patient) } : {}),
  };
}

async function verifyActiveDriverUser(authUser: any) {
  if (!authUser || !authUser.id) {
    return { ok: false as const, code: 'UNAUTHORIZED', message: 'Unauthorized: Authentication required' };
  }
  if (authUser.role !== Role.DRIVER) {
    return {
      ok: false as const,
      code: 'FORBIDDEN_ROLE',
      message: 'Forbidden: Only authenticated ambulance drivers can perform this action',
    };
  }
  const driverUser = await prisma.user.findUnique({ where: { id: authUser.id } });
  if (!driverUser || normalizeRole(driverUser.role) !== Role.DRIVER || !driverUser.isActive || driverUser.isSuspended) {
    return {
      ok: false as const,
      code: 'FORBIDDEN_DRIVER_STATUS',
      message: 'Forbidden: Driver account is inactive, suspended, or unauthorized',
    };
  }
  return { ok: true as const, driverId: driverUser.id, driverUser };
}

let ioInstance: Server | null = null;

export function getIO(): Server | null {
  return ioInstance;
}

export function broadcastToHospital(hospitalIdOrAdminId: string, event: string, data: any) {
  if (!ioInstance) return;
  const socketId = hospitalSockets.get(hospitalIdOrAdminId);
  if (socketId) {
    ioInstance.to(socketId).emit(event, data);
  }
  ioInstance.to(`hospital:${hospitalIdOrAdminId}`).emit(event, data);
}

export function broadcastToOperator(operatorId: string, event: string, data: any) {
  if (!ioInstance) return;
  ioInstance.to(`operator:${operatorId}`).emit(event, data);
}

export function broadcastToDriver(driverId: string, event: string, data: any) {
  if (!ioInstance) return;
  const socketId = driverSockets.get(driverId);
  if (socketId) {
    ioInstance.to(socketId).emit(event, data);
  }
  ioInstance.to(`driver:${driverId}`).emit(event, data);
}

export function broadcastToPatient(patientId: string, event: string, data: any) {
  if (!ioInstance) return;
  const socketId = patientSockets.get(patientId);
  if (socketId) {
    ioInstance.to(socketId).emit(event, data);
  }
  ioInstance.to(`patient:${patientId}`).emit(event, data);
}

export function broadcastToDoctor(doctorId: string, event: string, data: any) {
  if (!ioInstance) return;
  ioInstance.to(`doctor:${doctorId}`).emit(event, data);
}

export function broadcastToUser(userId: string, event: string, data: any) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, data);
}

export function broadcastToSuperAdmin(event: string, data: any) {
  if (!ioInstance) return;
  ioInstance.to('super_admin_room').to('telemetry_room').emit(event, data);
}

export function broadcastToCity(city: string, event: string, data: any) {
  if (!ioInstance || !city) return;
  const normalizedCity = city.trim().toLowerCase();
  ioInstance.to(`city:${normalizedCity}`).emit(event, data);
}

export function broadcastToHospitalScoped(hospitalId: string, event: string, data: any) {
  if (!ioInstance || !hospitalId) return;
  ioInstance.to(`hospital:${hospitalId}`).emit(event, data);
}

export type CanonicalEmergencyRealtimeEvent =
  | 'emergency_created'
  | 'driver_notified'
  | 'driver_accepted'
  | 'driver_rejected'
  | 'driver_assigned'
  | 'driver_location_updated'
  | 'patient_picked_up'
  | 'hospital_notified'
  | 'hospital_acknowledged'
  | 'hospital_rejected'
  | 'emergency_completed'
  | 'emergency_cancelled';

export interface EmergencyEventTargets {
  patientId?: string | null;
  driverId?: string | null;
  hospitalId?: string | null;
  operatorId?: string | null;
  requestId?: string | null;
}

export function emitEmergencyEvent(
  eventName: CanonicalEmergencyRealtimeEvent,
  targets: EmergencyEventTargets,
  payload: Record<string, any>
) {
  if (!ioInstance) return;
  const enriched = {
    event: eventName,
    requestId: targets.requestId || payload.requestId || null,
    timestamp: new Date().toISOString(),
    ...payload,
  };

  if (targets.patientId) {
    ioInstance.to(`patient:${targets.patientId}`).emit(eventName, enriched);
    const pSock = patientSockets.get(targets.patientId);
    if (pSock) ioInstance.to(pSock).emit(eventName, enriched);
  }
  if (targets.driverId) {
    ioInstance.to(`driver:${targets.driverId}`).emit(eventName, enriched);
    const dSock = driverSockets.get(targets.driverId);
    if (dSock) ioInstance.to(dSock).emit(eventName, enriched);
  }
  if (targets.hospitalId) {
    ioInstance.to(`hospital:${targets.hospitalId}`).emit(eventName, enriched);
  }
  if (targets.operatorId) {
    ioInstance.to(`operator:${targets.operatorId}`).emit(eventName, enriched);
  }
  ioInstance.to('super_admin_room').to('telemetry_room').emit(eventName, enriched);
}

export function broadcastToServiceArea(serviceAreaId: string, event: string, data: any) {
  if (!ioInstance || !serviceAreaId) return;
  ioInstance.to(`service_area:${serviceAreaId}`).emit(event, data);
}

export function setupSocketHandlers(io: Server) {
  ioInstance = io;

  // Socket.IO Authentication Middleware (Supporting both Supabase Auth tokens and local JWTs)
  io.use(async (socket: Socket, next: (err?: Error) => void) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.split(' ')[1]
          : null);

      if (token) {
        // 1. Check Supabase Auth Token first
        if (isSupabaseServerConfigured()) {
          try {
            const { user: supabaseUser } = await verifySupabaseToken(token);
            if (supabaseUser && (supabaseUser.id || supabaseUser.email)) {
              let user = await prisma.user.findUnique({
                where: { supabaseId: supabaseUser.id },
              });
              if (!user && supabaseUser.email) {
                user = await prisma.user.findUnique({
                  where: { email: supabaseUser.email.toLowerCase().trim() },
                });
                if (user && !user.supabaseId) {
                  try {
                    user = await prisma.user.update({
                      where: { id: user.id },
                      data: { supabaseId: supabaseUser.id },
                    });
                  } catch {
                    // Ignore concurrency update race
                  }
                }
              }
              if (user && user.isActive && !user.isSuspended) {
                (socket as any).user = {
                  id: user.id,
                  role: normalizeRole(user.role),
                  name: user.name,
                  email: user.email,
                };
              }
            }
          } catch {
            // Supabase token verification fallback
          }
        }

        // 2. Fall back to local JWT verification
        if (!(socket as any).user) {
          const JWT_SECRET =
            process.env.JWT_SECRET ||
            (process.env.NODE_ENV === 'production' ? '' : 'lifelink_jwt_secret_key_2026_super_secure');

          if (JWT_SECRET) {
            try {
              const decoded = jwt.verify(token, JWT_SECRET) as any;
              if (decoded && decoded.id && decoded.type !== 'refresh') {
                const user = await prisma.user.findUnique({ where: { id: decoded.id } });
                if (user && user.isActive && !user.isSuspended) {
                  (socket as any).user = {
                    id: user.id,
                    role: normalizeRole(user.role),
                    name: user.name,
                    email: user.email,
                  };
                }
              }
            } catch {
              // Ignore invalid local JWT token
            }
          }
        }
      }
      next();
    } catch (err) {
      // Allow unauthenticated connection for fallback/demo, but socket.user remains null
      next();
    }
  });

  io.on('connection', async (socket: Socket) => {
    metrics.recordSocketConnect();
    const authUser = (socket as any).user;
    console.log(`Socket connected: ${socket.id} (Authenticated User: ${authUser ? authUser.id + ' / ' + authUser.role : 'Guest/Unauthenticated'})`);

    // Automatic secure room assignment based on verified token identity
    if (authUser) {
      socket.join(`user:${authUser.id}`);

      if (authUser.role === Role.PATIENT) {
        patientSockets.set(authUser.id, socket.id);
        socket.join(`patient:${authUser.id}`);
      } else if (authUser.role === Role.DRIVER) {
        driverSockets.set(authUser.id, socket.id);
        socket.join(`driver:${authUser.id}`);
      } else if (authUser.role === Role.ADMIN_HOSPITAL) {
        hospitalSockets.set(authUser.id, socket.id);
        socket.join('hospital_room');
        prisma.hospital.findUnique({ where: { adminUserId: authUser.id } }).then((hospital) => {
          if (hospital) {
            socket.join(`hospital:${hospital.id}`);
            if (hospital.city) socket.join(`city:${hospital.city.trim().toLowerCase()}`);
          }
        }).catch(() => {});
      } else if (authUser.role === Role.OPERATOR_ADMIN) {
        prisma.ambulanceOperator.findUnique({ where: { adminUserId: authUser.id } }).then((operator) => {
          if (operator) {
            socket.join(`operator:${operator.id}`);
            if (operator.city) socket.join(`city:${operator.city.trim().toLowerCase()}`);
          }
        }).catch(() => {});
      } else if (authUser.role === Role.SUPER_ADMIN) {
        telemetrySockets.add(socket.id);
        socket.join('super_admin_room');
        socket.join('telemetry_room');
      }

      // Allow authenticated or telemetry sockets to join city-specific event streams
      socket.on('join:city', (data: { city?: string }) => {
        if (data?.city) {
          socket.join(`city:${data.city.trim().toLowerCase()}`);
        }
      });

      socket.on('leave:city', (data: { city?: string }) => {
        if (data?.city) {
          socket.leave(`city:${data.city.trim().toLowerCase()}`);
        }
      });

      // Synchronize unread notification count on connection
      try {
        if (prisma.notification) {
          prisma.notification.count({
            where: { recipientId: authUser.id, isRead: false },
          }).then((unreadCount: number) => {
            socket.emit('notifications:unread_count', { unreadCount });
          }).catch(() => {});
        }
      } catch (err) {
        // Ignore
      }
    }

    // Register Patient (Strict authentication, role & ownership check)
    socket.on('patient:register', (patientId: string) => {
      if (
        !authUser ||
        (authUser.role !== Role.PATIENT && authUser.role !== Role.SUPER_ADMIN) ||
        (authUser.id !== patientId && authUser.role !== Role.SUPER_ADMIN)
      ) {
        socket.emit('error:unauthorized', { message: 'Unauthorized: Cannot subscribe to another patient emergency stream' });
        return;
      }
      patientSockets.set(patientId, socket.id);
      socket.join(`patient:${patientId}`);
      console.log(`Registered Patient: ${patientId} on socket ${socket.id}`);
    });

    // Register Driver (Strict authentication, role & ownership check)
    socket.on('driver:register', (driverId: string) => {
      if (
        !authUser ||
        (authUser.role !== Role.DRIVER && authUser.role !== Role.SUPER_ADMIN) ||
        (authUser.id !== driverId && authUser.role !== Role.SUPER_ADMIN)
      ) {
        socket.emit('error:unauthorized', { message: 'Unauthorized: Cannot register for another driver dispatch stream' });
        return;
      }
      driverSockets.set(driverId, socket.id);
      socket.join(`driver:${driverId}`);
      console.log(`Registered Driver: ${driverId} on socket ${socket.id}`);
    });

    // Register Hospital Admin (Strict authentication & facility scope check)
    socket.on('hospital:register', async (adminUserId: string) => {
      if (!authUser) {
        socket.emit('error:unauthorized', { message: 'Unauthorized: Authentication required' });
        return;
      }
      if (authUser.role !== Role.ADMIN_HOSPITAL && authUser.role !== Role.SUPER_ADMIN) {
        socket.emit('error:unauthorized', { message: 'Forbidden: Hospital admin role required' });
        return;
      }
      if (authUser.role === Role.ADMIN_HOSPITAL && authUser.id !== adminUserId) {
        socket.emit('error:unauthorized', { message: 'Forbidden: Cannot access another hospital facility stream' });
        return;
      }
      hospitalSockets.set(adminUserId, socket.id);
      socket.join('hospital_room');
      const hospital = await prisma.hospital.findUnique({ where: { adminUserId } });
      if (hospital) {
        socket.join(`hospital:${hospital.id}`);
      }
      console.log(`Registered Hospital Admin: ${adminUserId} on socket ${socket.id}`);
    });

    // Register Operator Admin (Strict authentication & operator fleet scope check)
    socket.on('operator:register', async (adminUserId: string) => {
      if (!authUser) {
        socket.emit('error:unauthorized', { message: 'Unauthorized: Authentication required' });
        return;
      }
      if (authUser.role !== Role.OPERATOR_ADMIN && authUser.role !== Role.SUPER_ADMIN) {
        socket.emit('error:unauthorized', { message: 'Forbidden: Operator admin role required' });
        return;
      }
      if (authUser.role === Role.OPERATOR_ADMIN && authUser.id !== adminUserId) {
        socket.emit('error:unauthorized', { message: 'Forbidden: Cannot access another private operator stream' });
        return;
      }
      const operator = await prisma.ambulanceOperator.findUnique({ where: { adminUserId } });
      if (operator) {
        socket.join(`operator:${operator.id}`);
      }
      console.log(`Registered Operator Admin: ${adminUserId} on socket ${socket.id}`);
    });

    // Register Doctor (Strict authorization check)
    socket.on('doctor:register', async (doctorId: string) => {
      if (!authUser) {
        socket.emit('error:unauthorized', { message: 'Unauthorized: Authentication required' });
        return;
      }
      let isAuthorized = authUser.role === Role.SUPER_ADMIN;
      if (!isAuthorized) {
        const doctor = await prisma.doctor.findUnique({ where: { id: doctorId } });
        if (doctor) {
          if (doctor.hospitalId) {
            const hospital = await prisma.hospital.findUnique({ where: { id: doctor.hospitalId } });
            if (hospital && hospital.adminUserId === authUser.id) {
              isAuthorized = true;
            }
          }
          if (doctor.userId === authUser.id || authUser.id === doctorId) {
            isAuthorized = true;
          }
        }
      }
      if (!isAuthorized) {
        socket.emit('error:unauthorized', { message: 'Forbidden: You are not authorized to subscribe to this doctor stream' });
        return;
      }
      socket.join(`doctor:${doctorId}`);
      console.log(`Registered Doctor room: ${doctorId} on socket ${socket.id}`);
    });

    // Register Super Admin Telemetry (Strictly requires SUPER_ADMIN)
    socket.on('telemetry:register', () => {
      if (!authUser || authUser.role !== Role.SUPER_ADMIN) {
        socket.emit('error:unauthorized', { message: 'Forbidden: Super Admin privileges required to access telemetry stream' });
        return;
      }
      telemetrySockets.add(socket.id);
      socket.join('telemetry_room');
      socket.join('super_admin_room');
      console.log(`Registered Telemetry listener: ${socket.id}`);
    });

    socket.on('superadmin:register', () => {
      if (!authUser || authUser.role !== Role.SUPER_ADMIN) {
        socket.emit('error:unauthorized', { message: 'Forbidden: Super Admin privileges required to access super admin room' });
        return;
      }
      telemetrySockets.add(socket.id);
      socket.join('super_admin_room');
      socket.join('telemetry_room');
      console.log(`Registered Super Admin room listener: ${socket.id}`);
    });

    // Notification Reconnection Recovery (Sync missed unread notifications)
    socket.on('notifications:sync', async () => {
      if (!authUser) {
        socket.emit('error:unauthorized', { message: 'Unauthorized: Authentication required' });
        return;
      }
      try {
        const unread = await prisma.notification.findMany({
          where: { recipientId: authUser.id, isRead: false },
          orderBy: { createdAt: 'desc' },
          take: 50,
        });
        const unreadCount = await prisma.notification.count({
          where: { recipientId: authUser.id, isRead: false },
        });
        socket.emit('notifications:synced', { notifications: unread, unreadCount });
      } catch (err: any) {
        socket.emit('notifications:error', { message: err?.message || 'Failed to sync notifications' });
      }
    });

    // Subscribe to Emergency Trip Share Stream (Protected by unguessable token)
    socket.on('trip_share:subscribe', async (token: string) => {
      if (!token || typeof token !== 'string') return;
      try {
        const share = await prisma.emergencyTripShare.findUnique({
          where: { shareToken: token },
        });
        if (!share || share.status === 'REVOKED' || share.revokedAt) {
          socket.emit('trip_share:error', { code: 'SHARE_REVOKED_OR_INVALID', message: 'Trip share is revoked or invalid' });
          return;
        }
        if (new Date(share.expiresAt).getTime() <= Date.now()) {
          socket.emit('trip_share:error', { code: 'SHARE_EXPIRED', message: 'Trip share session has expired' });
          return;
        }
        socket.join(`trip_share:${share.shareToken}`);
        socket.emit('trip_share:subscribed', { shareToken: share.shareToken, status: share.status });
      } catch {
        socket.emit('trip_share:error', { code: 'SERVER_ERROR', message: 'Failed to subscribe to trip share' });
      }
    });

    // Mark Notification Read via Socket
    socket.on('notifications:mark_read', async (data: { notificationId?: string; markAll?: boolean }) => {
      if (!authUser) {
        socket.emit('error:unauthorized', { message: 'Unauthorized: Authentication required' });
        return;
      }
      try {
        if (data && data.markAll) {
          await prisma.notification.updateMany({
            where: { recipientId: authUser.id, isRead: false },
            data: { isRead: true },
          });
        } else if (data && data.notificationId) {
          const existing = await prisma.notification.findUnique({ where: { id: data.notificationId } });
          if (existing && existing.recipientId === authUser.id) {
            await prisma.notification.update({
              where: { id: data.notificationId },
              data: { isRead: true },
            });
          }
        }
        const unreadCount = await prisma.notification.count({
          where: { recipientId: authUser.id, isRead: false },
        });
        socket.emit('notifications:unread_count', { unreadCount });
      } catch (err) {
        // Fail silently
      }
    });

    // Handle SOS and standard dispatches
    socket.on('sos:trigger', async (data: {
      patientId?: string;
      lat: number;
      lng: number;
      accuracy?: number;
      tripType: 'SOS' | 'STANDARD';
      ambulanceType?: string;
      category?: string;
      hospitalId?: string;
      pickupAddress?: string;
      idempotencyKey?: string;
      isDemo?: boolean;
      isSimulated?: boolean;
    }) => {
      const payloadData = (data || {}) as any;
      const { lat, lng, accuracy, tripType, ambulanceType, category, hospitalId, pickupAddress, idempotencyKey } = payloadData;

      try {
        if (!authUser || !authUser.id) {
          socket.emit('sos:error', { message: 'Unauthorized: Authentication required' });
          return;
        }
        if (authUser.role !== Role.PATIENT) {
          socket.emit('sos:error', { message: 'Forbidden: Only patient accounts can initiate emergency SOS requests' });
          return;
        }
        if (
          payloadData.patientId &&
          String(payloadData.patientId) !== String(authUser.id)
        ) {
          socket.emit('sos:error', { message: 'Unauthorized: Cannot trigger emergency for another patient' });
          return;
        }

        const patientId = authUser.id;
        console.log(`SOS/Standard Triggered by ${patientId} at (${lat}, ${lng})`);

        // Fetch patient details and medical profile
        const patient = await prisma.user.findUnique({
          where: { id: patientId },
          include: { patientProfile: true, emergencyContacts: true },
        });

        if (!patient || !patient.isActive || patient.isSuspended) {
          socket.emit('sos:error', { message: 'Patient account not found or inactive' });
          return;
        }

        // 1. Validate real coordinates and service area
        if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
          socket.emit('sos:error', { message: 'Invalid GPS coordinates provided' });
          return;
        }

        // Idempotency key check
        if (idempotencyKey) {
          const existingByKey = await prisma.emergencyRequest.findFirst({
            where: { idempotencyKey },
            include: { patient: { include: { patientProfile: true } }, hospital: true },
          });
          if (existingByKey) {
            socket.emit('sos:initiated', {
              request: existingByKey,
              hospital: existingByKey.hospital,
              isIdempotentReplay: true,
            });
            return;
          }
        }

        // Check for existing active emergency request (Idempotency & Double-tap protection)
        const existingActive = await prisma.emergencyRequest.findFirst({
          where: {
            patientId,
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
          include: {
            patient: {
              include: { patientProfile: true },
            },
            hospital: true,
          },
        });

        if (existingActive) {
          console.log(`[Idempotent SOS] Patient ${patientId} already has active request ${existingActive.id}. Re-emitting state.`);
          socket.emit('sos:initiated', {
            request: existingActive,
            hospital: existingActive.hospital,
            isIdempotentReplay: true,
          });
          return;
        }

        const isDemoMode = Boolean(data.isDemo || data.isSimulated);
        const dispatchMod = await import('./services/dispatchEngine');

        if (!isDemoMode) {
          const areaCheck = await dispatchMod.checkServiceArea(lat, lng);
          if (!areaCheck.inArea) {
            socket.emit('sos:error', {
              message: `Requested location is outside active service areas (${areaCheck.serviceArea?.city || 'Nagpur'}). Please dial 112 immediately.`,
              code: 'OUTSIDE_SERVICE_AREA',
            });
            return;
          }
        }

        // 2. Resolve preferred/nearest hospital if specified
        let targetHospital = null;
        let minHospitalDist = 0;

        if (hospitalId) {
          targetHospital = await prisma.hospital.findUnique({ where: { id: hospitalId } });
          if (targetHospital) {
            minHospitalDist = getDistance(lat, lng, targetHospital.lat, targetHospital.lng);
          }
        }

        if (!targetHospital) {
          const allHospitals = await prisma.hospital.findMany({ where: { isDemo: isDemoMode } });
          const hospitalPool = allHospitals.length > 0 ? allHospitals : (isDemoMode ? [] : await prisma.hospital.findMany());
          if (hospitalPool.length > 0) {
            let closestHospital = hospitalPool[0];
            minHospitalDist = getDistance(lat, lng, closestHospital.lat, closestHospital.lng);
            for (let i = 1; i < hospitalPool.length; i++) {
              const dist = getDistance(lat, lng, hospitalPool[i].lat, hospitalPool[i].lng);
              if (dist < minHospitalDist) {
                minHospitalDist = dist;
                closestHospital = hospitalPool[i];
              }
            }
            targetHospital = closestHospital;
          }
        }

        const etaMinutes = minHospitalDist > 0 ? Math.max(3, Math.round(minHospitalDist * 2.0 + 2)) : null;

        // Determine ambulance type
        let ambType: AmbulanceType = AmbulanceType.BASIC_LIFE_SUPPORT;
        if (ambulanceType === 'ADVANCED_LIFE_SUPPORT' || category === 'CARDIAC' || category === 'TRAUMA') {
          ambType = AmbulanceType.ADVANCED_LIFE_SUPPORT;
        } else if (ambulanceType === 'OXYGEN_SUPPORT' || category === 'RESPIRATORY') {
          ambType = AmbulanceType.OXYGEN_SUPPORT;
        } else if (ambulanceType && Object.values(AmbulanceType).includes(ambulanceType as AmbulanceType)) {
          ambType = ambulanceType as AmbulanceType;
        }

        // 3. Create the EmergencyRequest in database
        const emergencyRequest = await prisma.emergencyRequest.create({
          data: {
            patientId,
            hospitalId: targetHospital?.id || null,
            pickupLat: lat,
            pickupLng: lng,
            pickupAccuracyMeters: accuracy !== undefined && !isNaN(Number(accuracy)) && Number(accuracy) >= 0 ? Number(accuracy) : null,
            pickupAddress: pickupAddress || null,
            idempotencyKey: idempotencyKey || null,
            status: isDemoMode ? RequestStatus.PENDING : RequestStatus.SEARCHING,
            tripType: (tripType || 'SOS') as TripType,
            category: category || 'GENERAL',
            requiredAmbulanceType: ambType,
            etaMinutes,
            isDemo: isDemoMode,
          },
          include: {
            patient: {
              include: {
                patientProfile: true,
              },
            },
            hospital: true,
          },
        });

        await prisma.emergencyEvent.create({
          data: {
            requestId: emergencyRequest.id,
            eventType: 'SOS_CREATED',
            actorId: patientId,
            actorRole: authUser?.role || 'PATIENT',
            previousState: null,
            newState: emergencyRequest.status,
            metadata: JSON.stringify({
              pickupLat: lat,
              pickupLng: lng,
              accuracy,
              category: category || 'GENERAL',
              source: 'SOCKET',
              isDemo: isDemoMode,
            }),
            isDemo: isDemoMode,
          },
        }).catch(() => {});

        // 4. Send response to patient & emit canonical emergency_created
        socket.emit('sos:initiated', {
          request: emergencyRequest,
          hospital: targetHospital,
        });
        emitEmergencyEvent(
          'emergency_created',
          {
            patientId,
            hospitalId: targetHospital?.id || null,
            requestId: emergencyRequest.id,
          },
          {
            requestId: emergencyRequest.id,
            status: emergencyRequest.status,
            pickupLat: lat,
            pickupLng: lng,
            pickupAccuracyMeters: emergencyRequest.pickupAccuracyMeters,
            category: emergencyRequest.category,
            isDemo: isDemoMode,
          }
        );

        // 4b. Dispatch Emergency SMS alert to patient's emergency contacts (real emergencies only)
        if (!isDemoMode && patient.emergencyContacts && patient.emergencyContacts.length > 0) {
          sendEmergencyAlertToContacts(
            patient.emergencyContacts.map((c: any) => ({ name: c.name, phone: c.phone })),
            patient.name,
            patient.patientProfile?.customAlertMessage,
            { lat, lng }
          ).catch((err) => console.error('[SMS SOS Dispatch Error]', err));
        }

        // 5. Real production dispatch via DispatchEngine (9-point eligibility + DispatchAttempt)
        if (!isDemoMode) {
          const { rankedCandidates } = await dispatchMod.discoverAndRankCandidates({
            id: emergencyRequest.id,
            pickupLat: lat,
            pickupLng: lng,
            requiredAmbulanceType: ambType,
            isDemo: false,
          });

          if (rankedCandidates.length > 0) {
            const topCandidate = rankedCandidates[0];
            await dispatchMod.dispatchOfferToCandidate(emergencyRequest.id, topCandidate, 45);
          } else {
            await prisma.emergencyRequest.update({
              where: { id: emergencyRequest.id },
              data: { status: RequestStatus.NO_ELIGIBLE_AMBULANCE },
            });
            await prisma.emergencyEvent.create({
              data: {
                requestId: emergencyRequest.id,
                eventType: 'NO_ELIGIBLE_AMBULANCE',
                actorId: 'DISPATCH_ENGINE',
                actorRole: 'SYSTEM',
                previousState: RequestStatus.SEARCHING,
                newState: RequestStatus.NO_ELIGIBLE_AMBULANCE,
                metadata: JSON.stringify({ reason: 'No eligible ambulance units available' }),
                isDemo: false,
              },
            }).catch(() => {});

            const patientSocketId = patientSockets.get(patientId);
            if (patientSocketId) {
              io.to(patientSocketId).emit('sos:no_ambulance', {
                requestId: emergencyRequest.id,
                message: 'No active LifeLink ambulances are currently available within dispatch range. Please dial 112 directly.',
                officialEmergencyNumber: '112',
              });
            }
          }

          if (targetHospital) {
            io.to(`hospital:${targetHospital.id}`).emit('hospital:new_emergency', {
              request: sanitizeRequestForSocket(emergencyRequest),
              patientProfile: patient.patientProfile?.consentEmergencySharing !== false ? patient.patientProfile : null,
              patientName: patient.name,
              patientPhone: patient.phone,
            });
          }
          io.to('telemetry_room').emit('telemetry:update');
          return;
        }

        // 5. Send dispatch to the closest available candidate first (Sequential Dispatch)
        // Strictly minimize pre-acceptance patient/medical details until a driver accepts the offer.
        const payloadForDrivers = {
          id: emergencyRequest.id,
          requestId: emergencyRequest.id,
          pickupLat: lat,
          pickupLng: lng,
          pickupAddress: emergencyRequest.pickupAddress,
          tripType: emergencyRequest.tripType,
          emergencyType: emergencyRequest.category || emergencyRequest.tripType || 'Emergency SOS',
          createdAt: emergencyRequest.createdAt,
          patientName: patient.name,
          hospitalId: targetHospital?.id || null,
          hospitalName: targetHospital?.name || 'Local Emergency Center',
          hospital: targetHospital
            ? {
                id: targetHospital.id,
                name: targetHospital.name,
                address: targetHospital.address,
                lat: targetHospital.lat,
                lng: targetHospital.lng,
              }
            : null,
          distanceKm: parseFloat(minHospitalDist.toFixed(2)),
        };

        // Query available ambulances without artificial coordinate mutations
        const allAvailableAmbulances = await prisma.ambulance.findMany({
          where: { isAvailable: true },
          include: { driver: true },
        });

        // Sort available nearby drivers by distance (excluding inactive/suspended/out-of-service)
        const sortedNearbyDrivers = allAvailableAmbulances
          .filter((amb: any) =>
            (!ambulanceType || amb.ambulanceType === ambulanceType) &&
            amb.maintenanceStatus !== 'OUT_OF_SERVICE' &&
            (!amb.driver || (amb.driver.isActive && !amb.driver.isSuspended))
          )
          .map((amb: any) => {
            const dist = getDistance(lat, lng, amb.currentLat, amb.currentLng);
            return { amb, dist };
          })
          .sort((a: any, b: any) => a.dist - b.dist);

        const candidateDriverIds = sortedNearbyDrivers
          .map((item: any) => item.amb.driverId)
          .filter((id: any): id is string => !!id);

        if (candidateDriverIds.length > 0) {
          const firstDriverId = candidateDriverIds[0];

          dispatchQueues.set(emergencyRequest.id, {
            requestId: emergencyRequest.id,
            candidates: candidateDriverIds,
            currentIndex: 0,
            payload: payloadForDrivers
          });

          console.log(`SOS Dispatching: Request ${emergencyRequest.id} sent to first candidate driver ${firstDriverId}`);
          io.to(`driver:${firstDriverId}`).emit('request:new', payloadForDrivers);
        } else {
          console.log(`No available ambulance drivers within range for SOS request ${emergencyRequest.id}`);
          io.to(`patient:${patientId}`).emit('sos:no_ambulance', {
            requestId: emergencyRequest.id,
            message: 'No active LifeLink ambulances are currently available within dispatch range. Please dial 112 directly.',
            officialEmergencyNumber: '112',
          });
        }

        // 6. Broadcast strictly to the assigned hospital ER board (never global hospital_room)
        if (targetHospital) {
          io.to(`hospital:${targetHospital.id}`).emit('hospital:new_emergency', {
            request: sanitizeRequestForSocket(emergencyRequest),
            patientProfile: patient.patientProfile?.consentEmergencySharing !== false ? patient.patientProfile : null,
            patientName: patient.name,
            patientPhone: patient.phone,
          });
        }

        // 7. Update Super Admin telemetry
        io.to('telemetry_room').emit('telemetry:update');

      } catch (err: any) {
        console.error('SOS triggering error:', err);
        socket.emit('sos:error', { message: 'Failed to initiate dispatch request' });
      }
    });

    // Driver Slide to Accept Emergency Request (Authenticated, Offered Driver, Concurrency-Safe)
    socket.on('request:accept', async (data: { requestId?: string; attemptId?: string; driverId?: string } | null) => {
      try {
        const authCheck = await verifyActiveDriverUser(authUser);
        if (!authCheck.ok) {
          socket.emit('request:accept_error', {
            code: authCheck.code,
            message: authCheck.message,
          });
          return;
        }

        const payload = (data && typeof data === 'object' ? data : {}) as any;

        // Derive driverId strictly from verified socket identity; reject conflicting client-supplied ID
        if (
          payload.driverId !== undefined &&
          payload.driverId !== null &&
          String(payload.driverId).trim() !== '' &&
          String(payload.driverId) !== String(authCheck.driverId)
        ) {
          socket.emit('request:accept_error', {
            code: 'DRIVER_IDENTITY_MISMATCH',
            message: 'Unauthorized: Driver identity mismatch',
          });
          return;
        }

        const driverId = authCheck.driverId;
        const driverUser = authCheck.driverUser;
        const rawRequestId = typeof payload.requestId === 'string' ? payload.requestId.trim() : '';
        const rawAttemptId = typeof payload.attemptId === 'string' ? payload.attemptId.trim() : '';

        if (!rawRequestId && !rawAttemptId) {
          socket.emit('request:accept_error', {
            code: 'INVALID_REQUEST',
            message: 'requestId or attemptId is required',
          });
          return;
        }

        console.log(`Driver ${driverId} attempting to accept request ${rawRequestId || rawAttemptId}`);
        const dispatchMod = await import('./services/dispatchEngine');

        const acceptWithAttempt = async (
          targetAttemptId: string,
          targetRequestId: string,
          candidateAttempts?: any[]
        ) => {
          const acceptResult = await dispatchMod.atomicallyAcceptOffer(targetAttemptId, driverId);
          if (!acceptResult.success) {
            socket.emit('request:accept_error', {
              code: acceptResult.code || 'ACCEPT_FAILED',
              message: acceptResult.error || 'Failed to accept emergency offer.',
            });
            return;
          }

          const updatedRequest = await prisma.emergencyRequest.findUnique({
            where: { id: targetRequestId },
            include: {
              patient: { select: { id: true, name: true, phone: true, patientProfile: true } },
              driver: { select: { id: true, name: true, phone: true } },
              ambulance: true,
              hospital: true,
              trip: true,
            },
          });

          const attemptsList =
            candidateAttempts ||
            (await prisma.dispatchAttempt.findMany({ where: { requestId: targetRequestId } }));
          for (const att of attemptsList) {
            if (att.driverId && att.driverId !== driverId) {
              io.to(`driver:${att.driverId}`).emit('request:claimed', {
                requestId: targetRequestId,
                claimerDriverId: driverId,
              });
            }
          }

          socket.emit('request:accept_success', {
            request: sanitizeRequestForSocket(updatedRequest),
            trip: acceptResult.trip,
          });
        };

        // Path A: Direct DispatchAttempt ID provided
        if (rawAttemptId) {
          const targetAttempt = await prisma.dispatchAttempt.findUnique({ where: { id: rawAttemptId } });
          if (!targetAttempt) {
            socket.emit('request:accept_error', { code: 'OFFER_NOT_FOUND', message: 'Dispatch offer not found' });
            return;
          }
          if (rawRequestId && targetAttempt.requestId !== rawRequestId) {
            socket.emit('request:accept_error', { code: 'REQUEST_MISMATCH', message: 'Offer does not match request' });
            return;
          }
          await acceptWithAttempt(rawAttemptId, targetAttempt.requestId);
          return;
        }

        // Path B: Check if this request belongs to the DispatchEngine DispatchAttempt pipeline
        const requestAttempts = await prisma.dispatchAttempt.findMany({
          where: { requestId: rawRequestId },
        });

        if (requestAttempts.length > 0) {
          const offeredAttempt = requestAttempts.find(
            (a: any) => a.driverId === driverId && a.status === DispatchAttemptStatus.OFFERED
          );

          if (!offeredAttempt) {
            const anyDriverAttempt = requestAttempts.find((a: any) => a.driverId === driverId);
            const existingRequest = await prisma.emergencyRequest.findUnique({ where: { id: rawRequestId } });
            if (
              existingRequest &&
              existingRequest.status !== RequestStatus.OFFERED &&
              existingRequest.status !== RequestStatus.SEARCHING
            ) {
              socket.emit('request:accept_error', {
                code: 'REQUEST_ALREADY_ASSIGNED',
                message: 'This request has already been claimed by another driver or closed.',
              });
            } else if (!anyDriverAttempt) {
              socket.emit('request:accept_error', {
                code: 'UNAUTHORIZED_DRIVER',
                message: 'Unauthorized: offer was not addressed to this driver',
              });
            } else {
              socket.emit('request:accept_error', {
                code: 'OFFER_NOT_OFFERED',
                message: `Offer is no longer valid (status: ${anyDriverAttempt.status})`,
              });
            }
            return;
          }

          await acceptWithAttempt(offeredAttempt.id, rawRequestId, requestAttempts);
          return;
        }

        // Path C: Legacy socket-* dispatch queue acceptance (serialized & atomic)
        await dispatchMod.withRequestLock(rawRequestId, async () => {
          const request = await prisma.emergencyRequest.findUnique({
            where: { id: rawRequestId },
          });

          if (!request) {
            socket.emit('request:accept_error', {
              code: 'OFFER_NOT_FOUND',
              message: 'Emergency request not found',
            });
            return;
          }

          if (request.status !== RequestStatus.PENDING) {
            socket.emit('request:accept_error', {
              code: 'REQUEST_ALREADY_ASSIGNED',
              message:
                request.driverId === driverId
                  ? 'This request has already been accepted.'
                  : 'This request has already been claimed by another driver.',
            });
            return;
          }

          // Strict offer check: only the authenticated driver currently offered the request may accept
          const queue = dispatchQueues.get(rawRequestId);
          const currentOfferedDriverId = queue ? queue.candidates[queue.currentIndex] : null;
          if (!queue || currentOfferedDriverId !== driverId) {
            socket.emit('request:accept_error', {
              code: 'UNAUTHORIZED_DRIVER',
              message: 'Unauthorized: You do not hold an active offer for this emergency request.',
            });
            return;
          }

          const ambulance = await prisma.ambulance.findUnique({
            where: { driverId },
            include: { driver: true, hospital: true, operator: true },
          });

          if (!ambulance) {
            socket.emit('request:accept_error', {
              code: 'AMBULANCE_NOT_FOUND',
              message: 'Ambulance vehicle details not configured.',
            });
            return;
          }

          if (!ambulance.isAvailable || ambulance.maintenanceStatus === 'OUT_OF_SERVICE') {
            socket.emit('request:accept_error', {
              code: 'VEHICLE_UNAVAILABLE',
              message: 'Your ambulance is currently unavailable or out of service.',
            });
            return;
          }

          // Reject if driver already holds an active non-terminal emergency assignment
          const existingDriverAssignment = await prisma.emergencyRequest.findFirst({
            where: {
              driverId,
              status: {
                in: [
                  RequestStatus.ACCEPTED,
                  RequestStatus.ARRIVING,
                  RequestStatus.AMBULANCE_ARRIVING,
                  RequestStatus.PATIENT_PICKED_UP,
                  RequestStatus.IN_TRANSIT,
                  RequestStatus.AT_DESTINATION,
                  RequestStatus.AT_HOSPITAL,
                ],
              },
            },
          });
          if (existingDriverAssignment) {
            socket.emit('request:accept_error', {
              code: 'DRIVER_BUSY',
              message: 'You already have an active emergency assignment.',
            });
            return;
          }

          // Non-demo requests must never bypass full dispatch eligibility checks
          if (!request.isDemo) {
            const driverProfile = await prisma.driverProfile.findUnique({ where: { userId: driverId } });
            let org: any = null;
            if (ambulance.hospitalId && ambulance.hospital) {
              org = {
                type: 'HOSPITAL' as const,
                id: ambulance.hospital.id,
                name: ambulance.hospital.name,
                verificationState: ambulance.hospital.verificationState,
                isDemo: ambulance.hospital.isDemo,
              };
            } else if (ambulance.operatorId && ambulance.operator) {
              org = {
                type: 'PRIVATE_OPERATOR' as const,
                id: ambulance.operator.id,
                name: ambulance.operator.name,
                verificationState: ambulance.operator.verificationState,
                isDemo: ambulance.operator.isDemo,
              };
            }
            const eligibility = await dispatchMod.evaluateCandidateEligibility(
              { ambulance, driver: driverUser, driverProfile, organization: org },
              { requiredAmbulanceType: request.requiredAmbulanceType, isDemoRequest: false }
            );
            if (!eligibility.eligible) {
              socket.emit('request:accept_error', {
                code: 'ELIGIBILITY_RECHECK_FAILED',
                message: `Driver or ambulance is not eligible: ${eligibility.denialReasons.join(', ')}`,
              });
              return;
            }
          }

          // Atomic conditional claim inside transaction
          const txResult = await prisma.$transaction(async (tx: any) => {
            const ambClaim = await tx.ambulance.updateMany({
              where: { id: ambulance.id, isAvailable: true },
              data: { isAvailable: false },
            });
            if (!ambClaim || ambClaim.count === 0) {
              return { conflict: 'VEHICLE_UNAVAILABLE' as const };
            }

            const reqClaim = await tx.emergencyRequest.updateMany({
              where: { id: rawRequestId, status: RequestStatus.PENDING },
              data: {
                status: RequestStatus.ACCEPTED,
                driverId,
                ambulanceId: ambulance.id,
                operatorId: request.operatorId || ambulance.operatorId || null,
              },
            });
            if (!reqClaim || reqClaim.count === 0) {
              // Compensate in case underlying transaction engine does not auto-rollback on return
              await tx.ambulance.update({
                where: { id: ambulance.id },
                data: { isAvailable: true },
              }).catch(() => {});
              return { conflict: 'REQUEST_ALREADY_ASSIGNED' as const };
            }

            const reqRecord = await tx.emergencyRequest.findUnique({
              where: { id: rawRequestId },
              include: {
                patient: { include: { patientProfile: true } },
                driver: { select: { id: true, name: true, phone: true } },
                ambulance: true,
                hospital: true,
              },
            });

            return { updatedRequest: reqRecord };
          });

          if (!txResult || 'conflict' in txResult || !txResult.updatedRequest) {
            socket.emit('request:accept_error', {
              code: (txResult as any)?.conflict || 'REQUEST_ALREADY_ASSIGNED',
              message:
                (txResult as any)?.conflict === 'VEHICLE_UNAVAILABLE'
                  ? 'Ambulance vehicle is no longer available.'
                  : 'This request has already been claimed by another driver.',
            });
            return;
          }

          const sanitizedRequest = sanitizeRequestForSocket({
            ...txResult.updatedRequest,
            driver: {
              id: driverUser.id,
              name: driverUser.name,
              phone: driverUser.phone,
              ambulance,
            },
            ambulance,
          });

          const lastAmbPing = ambulance.lastUpdated ? new Date(ambulance.lastUpdated).getTime() : 0;
          const hasValidFreshLoc =
            !sanitizedRequest.isDemo &&
            lastAmbPing > 0 &&
            Date.now() - lastAmbPing <= 30 * 60 * 1000 &&
            typeof ambulance.currentLat === 'number' &&
            typeof ambulance.currentLng === 'number' &&
            !Number.isNaN(ambulance.currentLat) &&
            !Number.isNaN(ambulance.currentLng) &&
            (ambulance.currentLat !== 0 || ambulance.currentLng !== 0);

          // Broadcast strictly to intended authenticated patient room
          io.to(`patient:${sanitizedRequest.patientId}`).emit('request:accepted', {
            request: sanitizedRequest,
            driverName: ambulance?.driver?.name || driverUser.name || 'Unknown',
            driverPhone: ambulance?.driver?.phone || driverUser.phone || '',
            vehicleNumber: ambulance?.vehicleNumber,
            ambulanceType: ambulance?.ambulanceType,
            lat: hasValidFreshLoc ? ambulance.currentLat : null,
            lng: hasValidFreshLoc ? ambulance.currentLng : null,
            isDemo: Boolean(sanitizedRequest.isDemo),
          });

          // Broadcast dismiss event only to candidate drivers in the queue + super admin
          for (const candId of queue.candidates) {
            if (candId !== driverId) {
              io.to(`driver:${candId}`).emit('request:claimed', {
                requestId: rawRequestId,
                claimerDriverId: driverId,
              });
            }
          }

          // Broadcast update strictly to the assigned Hospital ER room (never global hospital_room)
          if (sanitizedRequest.hospitalId) {
            io.to(`hospital:${sanitizedRequest.hospitalId}`).emit('hospital:emergency_claimed', {
              request: sanitizedRequest,
              driverName: ambulance?.driver?.name || driverUser.name || 'Unknown',
              driverPhone: ambulance?.driver?.phone || driverUser.phone || '',
              vehicleNumber: ambulance?.vehicleNumber,
            });
          }

          // Emit success back to the claiming driver
          socket.emit('request:accept_success', { request: sanitizedRequest });

          // Update Super Admin telemetry
          io.to('telemetry_room').emit('telemetry:update');

          // Delete matching queue from in-memory dispatch queues
          dispatchQueues.delete(rawRequestId);
        });
      } catch (err: any) {
        console.error('Accepting request error:', err);
        socket.emit('request:accept_error', { message: 'Failed to process request acceptance.' });
      }
    });

    // Driver Slide to Decline/Reject Emergency Request (Authenticated & Offered Driver Only)
    socket.on('request:reject', async (data: { requestId?: string; driverId?: string; reason?: string } | null) => {
      try {
        const authCheck = await verifyActiveDriverUser(authUser);
        if (!authCheck.ok) {
          socket.emit('request:reject_error', { code: authCheck.code, message: authCheck.message });
          return;
        }

        const payload = (data && typeof data === 'object' ? data : {}) as any;
        if (
          payload.driverId !== undefined &&
          payload.driverId !== null &&
          String(payload.driverId).trim() !== '' &&
          String(payload.driverId) !== String(authCheck.driverId)
        ) {
          socket.emit('request:reject_error', {
            code: 'DRIVER_IDENTITY_MISMATCH',
            message: 'Unauthorized: Driver identity mismatch',
          });
          return;
        }

        const driverId = authCheck.driverId;
        const requestId = typeof payload.requestId === 'string' ? payload.requestId.trim() : '';
        if (!requestId) return;

        console.log(`Driver ${driverId} rejected request ${requestId}`);
        const dispatchMod = await import('./services/dispatchEngine');

        await dispatchMod.withRequestLock(requestId, async () => {
          const offeredAttempt = await prisma.dispatchAttempt.findFirst({
            where: { requestId, driverId, status: DispatchAttemptStatus.OFFERED },
          });
          if (offeredAttempt) {
            await dispatchMod.rejectOrExpireOffer(offeredAttempt.id, driverId, 'REJECT', payload.reason);
            return;
          }

          const currentRequest = await prisma.emergencyRequest.findUnique({ where: { id: requestId } });
          if (!currentRequest || currentRequest.status !== RequestStatus.PENDING) {
            return;
          }

          const queue = dispatchQueues.get(requestId);
          if (queue && queue.candidates[queue.currentIndex] === driverId) {
            queue.currentIndex++;
            if (queue.currentIndex < queue.candidates.length) {
              const nextDriverId = queue.candidates[queue.currentIndex];
              console.log(`Request ${requestId} passed to next closest driver ${nextDriverId}`);
              io.to(`driver:${nextDriverId}`).emit('request:new', queue.payload);
            } else {
              console.log(`All candidate drivers declined request ${requestId}`);
              const updated = await prisma.emergencyRequest.updateMany({
                where: { id: requestId, status: RequestStatus.PENDING },
                data: { status: RequestStatus.REJECTED },
              });

              if (updated && updated.count > 0) {
                io.to(`patient:${currentRequest.patientId}`).emit('sos:error', {
                  message: 'All nearby emergency ambulances are currently engaged. Please hold, dispatch command is routing out-of-network responders.',
                });
              }
              dispatchQueues.delete(requestId);
            }
          }
        });
      } catch (err) {
        console.error('Rejecting request error:', err);
      }
    });

    // Driver Update Trip Status in Real-Time (Authenticated Assigned Driver Only)
    socket.on('trip:status_update', async (data: {
      requestId?: string;
      driverId?: string;
      status?: string;
    } | null) => {
      try {
        const authCheck = await verifyActiveDriverUser(authUser);
        if (!authCheck.ok) {
          socket.emit('trip:status_error', { code: authCheck.code, message: authCheck.message });
          return;
        }

        const payload = (data && typeof data === 'object' ? data : {}) as any;
        if (
          payload.driverId !== undefined &&
          payload.driverId !== null &&
          String(payload.driverId).trim() !== '' &&
          String(payload.driverId) !== String(authCheck.driverId)
        ) {
          socket.emit('trip:status_error', {
            code: 'DRIVER_IDENTITY_MISMATCH',
            message: 'Unauthorized: Driver identity mismatch',
          });
          return;
        }

        const driverId = authCheck.driverId;
        const requestId = typeof payload.requestId === 'string' ? payload.requestId.trim() : '';
        const status = typeof payload.status === 'string' ? payload.status.trim() : '';

        if (!requestId || !ALLOWED_SOCKET_DRIVER_STATUSES.has(status)) {
          socket.emit('trip:status_error', {
            code: 'INVALID_STATUS_UPDATE',
            message: 'Valid requestId and allowed trip status are required.',
          });
          return;
        }

        console.log(`Driver ${driverId} updating request ${requestId} to status ${status}`);
        const dispatchMod = await import('./services/dispatchEngine');

        await dispatchMod.withRequestLock(requestId, async () => {
          const reqStatus = status as RequestStatus;
          const request = await prisma.emergencyRequest.findUnique({
            where: { id: requestId },
            include: { trip: true },
          });

          if (!request) {
            socket.emit('trip:status_error', { code: 'TRIP_NOT_FOUND', message: 'Trip not found' });
            return;
          }

          if (request.driverId !== driverId) {
            socket.emit('trip:status_error', {
              code: 'FORBIDDEN_DRIVER',
              message: 'Forbidden: You are not the assigned driver for this emergency request.',
            });
            return;
          }

          if (TERMINAL_REQUEST_STATUSES.has(request.status)) {
            socket.emit('trip:status_error', {
              code: 'TERMINAL_STATE',
              message: `Trip is already in terminal state (${request.status})`,
            });
            return;
          }

          const isCompleted = reqStatus === RequestStatus.COMPLETED;
          const isRejected = reqStatus === RequestStatus.REJECTED;

          const updatedRequest = await prisma.$transaction(async (tx: any) => {
            const req = await tx.emergencyRequest.update({
              where: { id: requestId },
              data: {
                status: reqStatus,
                completedAt: isCompleted ? new Date() : null,
              },
              include: {
                patient: { select: { id: true, name: true, phone: true, patientProfile: true } },
                driver: { select: { id: true, name: true, phone: true } },
                ambulance: true,
                hospital: true,
                trip: true,
              },
            });

            if (request.trip) {
              let tripStatus: TripLifecycleStatus | null = null;
              if (reqStatus === RequestStatus.ARRIVING || reqStatus === RequestStatus.AMBULANCE_ARRIVING) {
                tripStatus = TripLifecycleStatus.AMBULANCE_ARRIVING;
              } else if (reqStatus === RequestStatus.PATIENT_PICKED_UP) {
                tripStatus = TripLifecycleStatus.PATIENT_PICKED_UP;
              } else if (reqStatus === RequestStatus.IN_TRANSIT) {
                tripStatus = TripLifecycleStatus.IN_TRANSIT;
              } else if (reqStatus === RequestStatus.AT_HOSPITAL || reqStatus === RequestStatus.AT_DESTINATION) {
                tripStatus = TripLifecycleStatus.AT_DESTINATION;
              } else if (reqStatus === RequestStatus.COMPLETED) {
                tripStatus = TripLifecycleStatus.COMPLETED;
              } else if (reqStatus === RequestStatus.REJECTED) {
                tripStatus = TripLifecycleStatus.CANCELLED;
              }
              if (tripStatus) {
                await tx.emergencyTrip.update({
                  where: { id: request.trip.id },
                  data: {
                    status: tripStatus,
                    ...(isCompleted ? { completedAt: new Date() } : {}),
                  },
                });
              }
            }

            // If completed or rejected, free up the driver ambulance
            if (isCompleted || isRejected) {
              await tx.ambulance.update({
                where: request.ambulanceId ? { id: request.ambulanceId } : { driverId },
                data: { isAvailable: true },
              });
            }

            return req;
          });

          const sanitizedRequest = sanitizeRequestForSocket(updatedRequest);

          // Fetch driver vehicle details for status broadcasts
          const ambulance = await prisma.ambulance.findUnique({
            where: { driverId },
            include: { driver: true },
          });

          // Broadcast to patient room
          io.to(`patient:${sanitizedRequest.patientId}`).emit('trip:status_changed', {
            request: sanitizedRequest,
            driverName: ambulance?.driver?.name || authCheck.driverUser.name || 'Unknown',
            vehicleNumber: ambulance?.vehicleNumber,
          });

          // Broadcast strictly to assigned hospital ER board
          if (sanitizedRequest.hospitalId) {
            io.to(`hospital:${sanitizedRequest.hospitalId}`).emit('hospital:emergency_status_changed', {
              request: sanitizedRequest,
              driverName: ambulance?.driver?.name || authCheck.driverUser.name || 'Unknown',
              vehicleNumber: ambulance?.vehicleNumber,
            });
          }

          // Emit back to the driver
          socket.emit('trip:status_success', { request: sanitizedRequest });

          // Update Super Admin telemetry
          io.to('telemetry_room').emit('telemetry:update');

          if (reqStatus === RequestStatus.COMPLETED || reqStatus === RequestStatus.REJECTED || reqStatus === RequestStatus.AT_HOSPITAL) {
            stopRouteSimulation(requestId);
          }
        });
      } catch (err: any) {
        console.error('Updating trip status error:', err);
        socket.emit('trip:status_error', { message: 'Failed to update trip status.' });
      }
    });

    // Driver periodic location update (Authenticated Driver Only)
    socket.on('driver:location_update', async (data: {
      driverId?: string;
      lat: number;
      lng: number;
      accuracy?: number;
      speedKmH?: number;
      requestId?: string;
    } | null) => {
      try {
        if (!authUser || !authUser.id || authUser.role !== Role.DRIVER) {
          return;
        }
        const payload = (data && typeof data === 'object' ? data : {}) as any;
        if (
          payload.driverId !== undefined &&
          payload.driverId !== null &&
          String(payload.driverId).trim() !== '' &&
          String(payload.driverId) !== String(authUser.id)
        ) {
          return;
        }

        const driverId = authUser.id;
        const { lat, lng, accuracy, speedKmH, requestId } = payload;

        if (isNaN(Number(lat)) || isNaN(Number(lng)) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
          return;
        }

        const driverUser = await prisma.user.findUnique({ where: { id: driverId } });
        if (!driverUser || normalizeRole(driverUser.role) !== Role.DRIVER || !driverUser.isActive || driverUser.isSuspended) {
          return;
        }

        // 1. Update ambulance coordinates in database
        const parsedSpeed = speedKmH !== undefined && !isNaN(Number(speedKmH)) ? Number(speedKmH) : undefined;
        const ambulance = await prisma.ambulance.update({
          where: { driverId },
          data: {
            currentLat: Number(lat),
            currentLng: Number(lng),
            movementStatus: parsedSpeed !== undefined ? (parsedSpeed > 3.0 ? 'MOVING' : 'STOPPED') : 'STOPPED',
            ...(parsedSpeed !== undefined ? { speedKmH: parsedSpeed } : {}),
            lastUpdated: new Date(),
          },
          include: { driver: true },
        });

        let activeRequest: any = null;
        if (requestId) {
          const foundReq = await prisma.emergencyRequest.findUnique({
            where: { id: requestId },
            include: { trip: true },
          });
          if (foundReq && foundReq.driverId === driverId) {
            activeRequest = foundReq;
          }
        } else {
          activeRequest = await prisma.emergencyRequest.findFirst({
            where: {
              driverId,
              status: {
                in: [
                  RequestStatus.ACCEPTED,
                  RequestStatus.ARRIVING,
                  RequestStatus.AMBULANCE_ARRIVING,
                  RequestStatus.PATIENT_PICKED_UP,
                  RequestStatus.IN_TRANSIT,
                  RequestStatus.AT_DESTINATION,
                  RequestStatus.AT_HOSPITAL,
                ],
              },
            },
            include: { trip: true },
          });
        }

        await prisma.liveAmbulanceLocation.create({
          data: {
            vehicleId: ambulance.id,
            tripId: activeRequest?.trip?.id || null,
            latitude: lat,
            longitude: lng,
            gpsAccuracy: accuracy !== undefined && !isNaN(Number(accuracy)) && Number(accuracy) >= 0 ? Number(accuracy) : null,
            speedKmH: speedKmH !== undefined && !isNaN(Number(speedKmH)) ? Number(speedKmH) : ((ambulance as any).speedKmH ?? 0),
            movementStatus: (ambulance as any).movementStatus || 'UNKNOWN',
          },
        }).catch(() => {});

        // 2. Broadcast coordinates to the active patient with timestamp for freshness evaluation
        const locationPayload = {
          driverId,
          ambulanceId: ambulance.id,
          requestId: activeRequest?.id || requestId || null,
          tripId: activeRequest?.trip?.id || null,
          lat,
          lng,
          gpsAccuracy: accuracy ?? null,
          vehicleNumber: ambulance.vehicleNumber,
          isDemo: Boolean(activeRequest?.isDemo || ambulance.isDemo),
          isSimulated: false,
          timestamp: new Date().toISOString(),
          speedKmH: speedKmH ?? (ambulance as any).speedKmH ?? 0,
        };

        if (activeRequest) {
          io.to(`patient:${activeRequest.patientId}`).emit('driver:location_changed', locationPayload);

          emitEmergencyEvent(
            'driver_location_updated',
            {
              patientId: activeRequest.patientId,
              driverId,
              hospitalId: activeRequest.hospitalId,
              operatorId: activeRequest.operatorId,
              requestId: activeRequest.id,
            },
            locationPayload
          );
        } else {
          emitEmergencyEvent(
            'driver_location_updated',
            { driverId, hospitalId: ambulance.hospitalId, operatorId: ambulance.operatorId },
            locationPayload
          );
        }

        // 3. Broadcast strictly to the assigned or owning hospital board
        if (activeRequest?.hospitalId) {
          io.to(`hospital:${activeRequest.hospitalId}`).emit('driver:location_changed', locationPayload);
        } else if (ambulance.hospitalId) {
          io.to(`hospital:${ambulance.hospitalId}`).emit('driver:location_changed', locationPayload);
        }

        // 4. Update Telemetry room
        io.to('telemetry_room').emit('telemetry:driver_moved', {
          driverId,
          lat,
          lng,
          vehicleNumber: ambulance.vehicleNumber,
        });

      } catch (err) {
        // Fail silently on periodic GPS updates to avoid flooding logs
      }
    });

    // Cleanup on disconnect
    socket.on('disconnect', () => {
      metrics.recordSocketDisconnect();
      console.log(`Socket disconnected: ${socket.id}`);

      // Remove socket maps
      for (const [key, value] of driverSockets.entries()) {
        if (value === socket.id) driverSockets.delete(key);
      }
      for (const [key, value] of patientSockets.entries()) {
        if (value === socket.id) patientSockets.delete(key);
      }
      for (const [key, value] of hospitalSockets.entries()) {
        if (value === socket.id) hospitalSockets.delete(key);
      }
      telemetrySockets.delete(socket.id);
    });
  });
}

// -------------------------------------------------------------
// Real-Time Road Routing Simulator (OSRM Integration)
// -------------------------------------------------------------

interface ActiveSimulation {
  requestId: string;
  driverId: string;
  points: [number, number][];
  currentIndex: number;
  interval: NodeJS.Timeout;
}

const activeSimulations = new Map<string, ActiveSimulation>();

async function fetchDirectionsRoute(startLat: number, startLng: number, endLat: number, endLng: number): Promise<[number, number][]> {
  const mapboxToken = process.env.MAPBOX_ACCESS_TOKEN || process.env.MAPBOX_TOKEN || '';

  // 1. Try Mapbox Directions API v5 if token is present
  if (mapboxToken) {
    try {
      const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${startLng},${startLat};${endLng},${endLat}?geometries=geojson&overview=full&access_token=${mapboxToken}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as any;
        if (data.routes && data.routes.length > 0) {
          return data.routes[0].geometry.coordinates.map((c: [number, number]) => [c[1], c[0]]);
        }
      }
    } catch (error) {
      console.error('Error fetching route from Mapbox Directions API:', error);
    }
  }

  // 2. Fallback to OSRM OpenStreetMap routing
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?geometries=geojson&overview=full`;
    const res = await fetch(url);
    const data = (await res.json()) as any;
    if (data.routes && data.routes.length > 0) {
      return data.routes[0].geometry.coordinates.map((c: [number, number]) => [c[1], c[0]]);
    }
  } catch (error) {
    console.error('Error fetching route from OSRM:', error);
  }

  // Robust Fallback: straight-line geometry split into 15 steps
  const steps = 15;
  const points: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const lat = startLat + (endLat - startLat) * (i / steps);
    const lng = startLng + (endLng - startLng) * (i / steps);
    points.push([lat, lng]);
  }
  return points;
}

async function startRouteSimulation(
  io: Server,
  requestId: string,
  driverId: string,
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number
) {
  // Reset any active simulation on request or driver
  stopRouteSimulation(requestId);
  for (const [reqId, sim] of activeSimulations.entries()) {
    if (sim.driverId === driverId) {
      stopRouteSimulation(reqId);
    }
  }

  const points = await fetchDirectionsRoute(startLat, startLng, endLat, endLng);
  if (points.length === 0) return;

  console.log(`Starting backend turn-by-turn simulation for request ${requestId} (${points.length} nodes)`);

  let currentIndex = 0;
  const interval = setInterval(async () => {
    const sim = activeSimulations.get(requestId);
    if (!sim) {
      clearInterval(interval);
      return;
    }

    if (currentIndex >= points.length) {
      clearInterval(interval);
      activeSimulations.delete(requestId);
      console.log(`Simulation reached target end for request ${requestId}`);
      return;
    }

    const [currentLat, currentLng] = points[currentIndex];
    currentIndex++;

    try {
      // 1. Update coordinates in DB
      const ambulance = await prisma.ambulance.update({
        where: { driverId },
        data: {
          currentLat,
          currentLng,
          lastUpdated: new Date(),
        },
        include: { driver: true },
      });

      const simPayload = {
        driverId,
        lat: currentLat,
        lng: currentLng,
        vehicleNumber: ambulance.vehicleNumber,
        isSimulated: true,
        isDemo: true,
        notice: 'DEMO SIMULATION ONLY - NOT A REAL GPS MOVEMENT',
      };

      // 2. Broadcast coordinates to patient
      const request = await prisma.emergencyRequest.findUnique({
        where: { id: requestId },
      });

      if (request) {
        io.to(`patient:${request.patientId}`).emit('driver:location_changed', simPayload);

        // 3. Broadcast strictly to the assigned hospital board
        if (request.hospitalId) {
          io.to(`hospital:${request.hospitalId}`).emit('driver:location_changed', simPayload);
        }
      }

      // 4. Update Telemetry room
      io.to('telemetry_room').emit('telemetry:driver_moved', simPayload);

      // 5. Broadcast to driver socket to synchronize driver dashboard view
      const driverSocketId = driverSockets.get(driverId);
      if (driverSocketId) {
        io.to(driverSocketId).emit('driver:coordinates_simulated', simPayload);
      }

    } catch (err) {
      // Fail silently
    }
  }, 3500); // Step every 3.5 seconds
  interval.unref();

  activeSimulations.set(requestId, {
    requestId,
    driverId,
    points,
    currentIndex,
    interval,
  });
}

function stopRouteSimulation(requestId: string) {
  const sim = activeSimulations.get(requestId);
  if (sim) {
    clearInterval(sim.interval);
    activeSimulations.delete(requestId);
    console.log(`Stopped simulation for request ${requestId}`);
  }
}
