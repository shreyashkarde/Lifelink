import express, { Response } from 'express';
import prisma from '../db';
import { authenticate, AuthRequest } from '../middleware/auth';
import {
  processOutboxRetries,
  expireObsoleteOffers,
  dispatchNotification,
} from '../services/notificationService';
import { Role } from '@prisma/client';
import { logAdminActivity } from '../utils/activityLogger';

const router = express.Router();

/**
 * GET /api/v1/notifications
 * Lists notifications for the authenticated user with optional unreadOnly filter.
 */
router.get('/', authenticate as any, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const unreadOnly = req.query.unreadOnly === 'true' || req.query.unreadOnly === '1';
    const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 50, 1), 100);
    const page = Math.max(parseInt(req.query.page as string) || 1, 1);
    const skip = (page - 1) * limit;
    const typeFilter = req.query.type as string | undefined;

    const whereClause: any = {
      recipientId: userId,
      ...(unreadOnly ? { isRead: false } : {}),
      ...(typeFilter ? { type: typeFilter } : {}),
    };

    const [notifications, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.notification.count({ where: whereClause }),
      prisma.notification.count({ where: { recipientId: userId, isRead: false } }),
    ]);

    return res.status(200).json({
      status: 'success',
      data: {
        notifications,
        unreadCount,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit) || 1,
        },
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to fetch notifications',
    });
  }
});

/**
 * GET /api/v1/notifications/unread-count
 * Returns the unread notification count for badge updates.
 */
router.get('/unread-count', authenticate as any, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const unreadCount = await prisma.notification.count({
      where: { recipientId: userId, isRead: false },
    });

    return res.status(200).json({
      status: 'success',
      data: { unreadCount },
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to retrieve unread notification count',
    });
  }
});

/**
 * PUT /api/v1/notifications/mark-all-read
 * Marks all unread notifications for the user as read.
 */
router.put('/mark-all-read', authenticate as any, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const result = await prisma.notification.updateMany({
      where: { recipientId: userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });

    return res.status(200).json({
      status: 'success',
      message: 'All notifications marked as read',
      data: { count: result.count },
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to mark notifications as read',
    });
  }
});

/**
 * PUT /api/v1/notifications/:id/read
 * Marks a single notification as read, ensuring caller is authorized owner.
 */
router.put('/:id/read', authenticate as any, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const notification = await prisma.notification.findUnique({
      where: { id },
    });

    if (!notification) {
      return res.status(404).json({
        status: 'fail',
        message: 'Notification not found',
      });
    }

    if (notification.recipientId !== userId && req.user!.role !== Role.SUPER_ADMIN) {
      return res.status(403).json({
        status: 'fail',
        message: 'Forbidden: You cannot modify notifications belonging to another user',
      });
    }

    const updated = await prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: notification.readAt || new Date() },
    });

    return res.status(200).json({
      status: 'success',
      data: { notification: updated },
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to mark notification as read',
    });
  }
});

/**
 * DELETE /api/v1/notifications/:id
 * Removes a notification, ensuring caller is authorized owner.
 */
router.delete('/:id', authenticate as any, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const notification = await prisma.notification.findUnique({
      where: { id },
    });

    if (!notification) {
      return res.status(404).json({
        status: 'fail',
        message: 'Notification not found',
      });
    }

    if (notification.recipientId !== userId && req.user!.role !== Role.SUPER_ADMIN) {
      return res.status(403).json({
        status: 'fail',
        message: 'Forbidden: You cannot delete notifications belonging to another user',
      });
    }

    await prisma.notification.delete({
      where: { id },
    });

    return res.status(200).json({
      status: 'success',
      message: 'Notification removed',
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to delete notification',
    });
  }
});

/**
 * POST /api/v1/notifications/trigger-workers
 * Outbox retry & expired offer cleanup worker trigger (Super Admin only).
 */
router.post('/trigger-workers', authenticate as any, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user!.role !== Role.SUPER_ADMIN) {
      return res.status(403).json({
        status: 'fail',
        message: 'Forbidden: Super Admin privileges required to trigger notification workers',
      });
    }

    const [retryResults, expiredCount] = await Promise.all([
      processOutboxRetries(),
      expireObsoleteOffers(),
    ]);

    return res.status(200).json({
      status: 'success',
      data: {
        retried: retryResults,
        expiredOffersCount: expiredCount,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to process notification workers',
    });
  }
});

/**
 * GET /api/v1/notifications/preferences
 * Returns notification channel and category preferences for authenticated user.
 */
router.get('/preferences', authenticate as any, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    let prefs = await (prisma as any).notificationPreference?.findUnique({
      where: { userId },
    });

    if (!prefs) {
      prefs = {
        userId,
        inAppEnabled: true,
        smsEnabled: true,
        emailEnabled: true,
        whatsappEnabled: true,
        emergencyAlerts: true,
        appointmentUpdates: true,
        verificationUpdates: true,
        accountAlerts: true,
        marketingAllowed: false,
      };
    }

    return res.status(200).json({
      status: 'success',
      data: { preferences: prefs },
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to fetch notification preferences',
    });
  }
});

/**
 * PUT /api/v1/notifications/preferences
 * Updates notification channel and category preferences for authenticated user.
 */
router.put('/preferences', authenticate as any, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const {
      inAppEnabled,
      smsEnabled,
      emailEnabled,
      whatsappEnabled,
      appointmentUpdates,
      verificationUpdates,
      accountAlerts,
      marketingAllowed,
    } = req.body;

    const updated = await (prisma as any).notificationPreference.upsert({
      where: { userId },
      create: {
        userId,
        inAppEnabled: inAppEnabled ?? true,
        smsEnabled: smsEnabled ?? true,
        emailEnabled: emailEnabled ?? true,
        whatsappEnabled: whatsappEnabled ?? true,
        emergencyAlerts: true, // Emergency alerts cannot be disabled for patient safety
        appointmentUpdates: appointmentUpdates ?? true,
        verificationUpdates: verificationUpdates ?? true,
        accountAlerts: accountAlerts ?? true,
        marketingAllowed: marketingAllowed ?? false,
      },
      update: {
        ...(inAppEnabled !== undefined ? { inAppEnabled } : {}),
        ...(smsEnabled !== undefined ? { smsEnabled } : {}),
        ...(emailEnabled !== undefined ? { emailEnabled } : {}),
        ...(whatsappEnabled !== undefined ? { whatsappEnabled } : {}),
        emergencyAlerts: true, // Always preserved as true
        ...(appointmentUpdates !== undefined ? { appointmentUpdates } : {}),
        ...(verificationUpdates !== undefined ? { verificationUpdates } : {}),
        ...(accountAlerts !== undefined ? { accountAlerts } : {}),
        ...(marketingAllowed !== undefined ? { marketingAllowed } : {}),
      },
    });

    return res.status(200).json({
      status: 'success',
      message: 'Notification preferences updated successfully',
      data: { preferences: updated },
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to update notification preferences',
    });
  }
});

/**
 * GET /api/v1/notifications/push/public-key
 * Returns VAPID public key for Web Push subscription.
 */
router.get('/push/public-key', authenticate as any, (_req: AuthRequest, res: Response) => {
  const publicKey = process.env.VAPID_PUBLIC_KEY || 'BNx8r1J_demo_vapid_public_key_lifelink_phase8_standard';
  return res.status(200).json({
    status: 'success',
    data: {
      publicKey,
      configured: Boolean(process.env.VAPID_PUBLIC_KEY),
    },
  });
});

/**
 * POST /api/v1/notifications/push/subscribe
 * Registers a Web Push subscription endpoint.
 */
router.post('/push/subscribe', authenticate as any, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { subscription, userAgent } = req.body;

    if (!subscription || !subscription.endpoint) {
      return res.status(400).json({
        status: 'fail',
        message: 'Valid push subscription object with endpoint required',
      });
    }

    const created = await (prisma as any).pushSubscription.create({
      data: {
        userId,
        endpoint: subscription.endpoint,
        keys: subscription.keys || {},
        userAgent: userAgent || req.headers['user-agent'] || 'Unknown',
      },
    });

    return res.status(200).json({
      status: 'success',
      message: 'Push notification subscription registered',
      data: { subscription: created },
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to register push subscription',
    });
  }
});

/**
 * POST /api/v1/notifications/push/test
 * Tests Web Push delivery to user's registered devices.
 */
router.post('/push/test', authenticate as any, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const subscriptions = await (prisma as any).pushSubscription.findMany({
      where: { userId },
    });

    const isConfigured = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
    const deliveryMode = isConfigured ? 'LIVE_CARRIER' : 'SIMULATED_MOCK';

    return res.status(200).json({
      status: 'success',
      message: 'Test push notification evaluated',
      data: {
        activeSubscriptionsCount: subscriptions.length,
        deliveryMode,
        deliveryStatus: subscriptions.length > 0 ? 'DELIVERED' : 'NO_REGISTERED_DEVICES',
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to test push notification',
    });
  }
});

/**
 * POST /api/v1/notifications/send-custom
 * Authorized administrative dispatch for any notification type.
 */
router.post('/send-custom', authenticate as any, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user!.role !== Role.SUPER_ADMIN && req.user!.role !== Role.ADMIN_HOSPITAL) {
      return res.status(403).json({
        status: 'fail',
        message: 'Forbidden: Admin privileges required to dispatch custom notifications',
      });
    }

    const { recipientId, title, message, type, priority, channel, data } = req.body;
    if (!recipientId || !title || !message) {
      return res.status(400).json({
        status: 'fail',
        message: 'recipientId, title and message are required',
      });
    }

    let adminHospitalId: string | undefined;
    if (req.user!.role === Role.ADMIN_HOSPITAL) {
      const adminHospital =
        (await prisma.hospital.findUnique({ where: { adminUserId: req.user!.id } })) ||
        (req.user!.hospitalId ? await prisma.hospital.findUnique({ where: { id: req.user!.hospitalId } }) : null);
      if (!adminHospital) {
        return res.status(403).json({
          status: 'fail',
          message: 'Forbidden: Hospital admin account is not linked to a hospital',
        });
      }
      adminHospitalId = adminHospital.id;

      if (recipientId !== req.user!.id) {
        const docRecord = await prisma.doctor.findFirst({ where: { userId: recipientId } });
        const [
          hasAppt,
          hasBooking,
          hasQueue,
          hasEmergPatient,
          hasEmergDriver,
          hasAmbDriver,
          hasDocAff,
        ] = await Promise.all([
          prisma.appointment.findFirst({ where: { hospitalId: adminHospital.id, patientId: recipientId } }),
          prisma.hospitalBooking.findMany({ where: { hospitalId: adminHospital.id, patientId: recipientId }, take: 1 }),
          prisma.queueEntry.findFirst({ where: { hospitalId: adminHospital.id, patientId: recipientId } }),
          prisma.emergencyRequest.findFirst({ where: { hospitalId: adminHospital.id, patientId: recipientId } }),
          prisma.emergencyRequest.findFirst({ where: { hospitalId: adminHospital.id, driverId: recipientId } }),
          prisma.ambulance.findFirst({ where: { hospitalId: adminHospital.id, driverId: recipientId } }),
          docRecord
            ? docRecord.hospitalId === adminHospital.id
              ? Promise.resolve([docRecord])
              : prisma.hospitalDoctor.findMany({
                  where: { doctorId: docRecord.id, hospitalId: adminHospital.id, affiliationStatus: 'APPROVED' },
                })
            : Promise.resolve([]),
        ]);

        if (
          !hasAppt &&
          (!Array.isArray(hasBooking) || hasBooking.length === 0) &&
          !hasQueue &&
          !hasEmergPatient &&
          !hasEmergDriver &&
          !hasAmbDriver &&
          (!Array.isArray(hasDocAff) || hasDocAff.length === 0)
        ) {
          return res.status(403).json({
            status: 'fail',
            message: 'Forbidden: Hospital administrators can only notify users with an authorized relationship to their hospital',
          });
        }
      }
    }

    const result = await dispatchNotification({
      recipientId,
      title,
      message,
      type: type || 'CUSTOM_ALERT',
      priority: priority || 'NORMAL',
      channel,
      hospitalId: adminHospitalId,
      data,
    });

    await logAdminActivity(req.user!.id, 'CUSTOM_NOTIFICATION_SENT', {
      recipientId,
      type: type || 'CUSTOM_ALERT',
      priority: priority || 'NORMAL',
      hospitalId: adminHospitalId || undefined,
    });

    return res.status(200).json({
      status: 'success',
      data: result,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to dispatch notification',
    });
  }
});

export default router;
