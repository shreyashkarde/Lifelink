import prisma from '../db';
import { removePrivateDocument } from './objectStorageService';
import { getSupabaseServiceRoleClient } from '../utils/supabaseClient';
import { logSecurityEvent } from '../utils/securityLogger';

export interface AccountDeletionResult {
  deleted: boolean;
  code?: string;
  message: string;
  summary?: {
    documentsRemoved: number;
    sessionsRevoked: number;
    naniSessionsDeleted: number;
    retentionPolicyApplied: string;
  };
}

const ACTIVE_EMERGENCY_STATUSES = [
  'REQUESTED',
  'OFFERED',
  'ACCEPTED',
  'ARRIVING',
  'AMBULANCE_ARRIVING',
  'PATIENT_PICKED_UP',
  'IN_TRANSIT',
  'AT_DESTINATION',
  'AT_HOSPITAL',
];

/**
 * Permanently deletes a user account and all personal user-owned records
 * (profile, medical records, emergency contacts, NANI history, notifications,
 * uploaded private document blobs & metadata, refresh tokens, and onboarding apps)
 * in accordance with explicit user Delete Account / DPDP erasure policy.
 */
export async function executeUserAccountDeletion(params: {
  userId: string;
  actorId: string;
  actorRole: string;
  reason?: string;
  isSelfService?: boolean;
}): Promise<AccountDeletionResult> {
  const { userId, actorId, actorRole, reason = 'EXPLICIT_ACCOUNT_DELETION', isSelfService = true } = params;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    return { deleted: false, code: 'USER_NOT_FOUND', message: 'User account not found.' };
  }

  if (isSelfService) {
    const activeEmergency = await prisma.emergencyRequest.findFirst({
      where: {
        OR: [{ patientId: userId }, { driverId: userId }],
        status: { in: ACTIVE_EMERGENCY_STATUSES as any },
      },
    });
    if (activeEmergency) {
      return {
        deleted: false,
        code: 'ACTIVE_EMERGENCY_IN_PROGRESS',
        message: 'Cannot delete account while an active emergency dispatch is in progress. Cancel or complete the active request first.',
      };
    }
  }

  // 1. Delete uploaded private document blobs from remote object storage and local uploads
  const docs = await prisma.uploadedDocument.findMany({
    where: { uploadedByUserId: userId },
  });
  for (const doc of docs) {
    await removePrivateDocument({
      storageProvider: doc.storageProvider,
      storageBucket: doc.storageBucket,
      storageKey: doc.storageKey,
      filename: doc.filename,
    });
  }

  // 2. Delete DB rows atomically (cascading Prisma relations + explicit scrubbing of SetNull/non-FK tables)
  const deletedCounts = await prisma.$transaction(async (tx: any) => {
    await tx.hospitalBed.updateMany({
      where: { patientId: userId },
      data: { patientId: null, patientName: null },
    });

    const userBookings = await tx.hospitalBooking.findMany({
      where: { patientId: userId },
    });
    for (const bk of userBookings) {
      await tx.hospitalBooking.delete({ where: { id: bk.id } });
    }

    const naniRes = await tx.naniConversationSession.deleteMany({
      where: { userId },
    });
    await tx.naniConversationMessage.deleteMany({
      where: { userId },
    });
    await tx.uploadedDocument.deleteMany({
      where: { uploadedByUserId: userId },
    });

    const refreshDeleted = await tx.refreshToken.findMany?.({ where: { userId } }).catch(() => []);
    if (tx.refreshToken.deleteMany) {
      await tx.refreshToken.deleteMany({ where: { userId } });
    } else if (tx.refreshToken.updateMany) {
      await tx.refreshToken.updateMany({ where: { userId }, data: { isRevoked: true } });
    }

    if (user.email) {
      const reg = await tx.hospitalRegistration.findUnique?.({ where: { email: user.email } }).catch(() => null);
      if (reg && tx.hospitalRegistration.delete) {
        await tx.hospitalRegistration.delete({ where: { id: reg.id } });
      }
    }

    await tx.user.delete({ where: { id: userId } });

    return {
      naniSessionsDeleted: naniRes?.count || 0,
      sessionsRevoked: Array.isArray(refreshDeleted) ? refreshDeleted.length : 0,
    };
  });

  // 3. Remove Supabase Auth identity if configured with service-role key
  if (user.supabaseId) {
    const sbAdmin = getSupabaseServiceRoleClient();
    if (sbAdmin?.auth?.admin?.deleteUser) {
      await sbAdmin.auth.admin.deleteUser(user.supabaseId).catch(() => {});
    }
  }

  // Record anonymized audit marker (deliberately excludes erased user ID, name, phone, and email)
  await logSecurityEvent('USER_ACCOUNT_ERASED', undefined, {
    actorRole,
    selfService: isSelfService,
    reason,
    documentsRemoved: docs.length,
    naniSessionsDeleted: deletedCounts.naniSessionsDeleted,
  }).catch(() => {});

  return {
    deleted: true,
    message: 'Account and associated personal records permanently deleted.',
    summary: {
      documentsRemoved: docs.length,
      sessionsRevoked: deletedCounts.sessionsRevoked,
      naniSessionsDeleted: deletedCounts.naniSessionsDeleted,
      retentionPolicyApplied:
        'All account records, private uploaded documents, NANI conversation history, medical profile, contacts, and active tokens purged; only anonymized hospital capacity counters and non-PII security event counts remain.',
    },
  };
}
