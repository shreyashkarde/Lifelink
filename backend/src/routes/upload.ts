import { Router, Response } from 'express';
import multer from 'multer';
import path from 'path';
import { authenticate, AuthRequest } from '../middleware/auth';
import { Role } from '@prisma/client';
import prisma from '../db';
import {
  storePrivateDocument,
  readPrivateDocument,
  removePrivateDocument,
} from '../services/objectStorageService';

const router = Router();

// Non-authoritative compatibility shim for tests seeding fixtures directly;
// authoritative document ownership & storage metadata lives in Prisma UploadedDocument.
export interface DocumentRecord {
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByUserId: string;
  uploadedByUserRole: string;
  uploadedAt: Date;
}
export const documentRegistry = new Map<string, DocumentRecord>();

// Strict whitelist of permitted identity and clinical document MIME types
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

function guessMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB maximum file size limit
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
      return cb(new Error('INVALID_FILE_TYPE: Only JPEG, PNG, WebP, and PDF documents are allowed.'));
    }
    cb(null, true);
  },
});

// POST /api/upload - Upload private document to durable storage & persist DB ownership metadata
router.post('/', authenticate, (req: AuthRequest, res: Response) => {
  upload.single('file')(req as any, res as any, async (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          status: 'fail',
          code: 'FILE_TOO_LARGE',
          message: 'File size exceeds 5 MB limit.',
        });
      }
      return res.status(400).json({
        status: 'fail',
        code: 'INVALID_FILE_TYPE',
        message: err.message || 'File upload failed.',
      });
    }

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ status: 'fail', message: 'No file uploaded.' });
    }

    try {
      const rawExt = path.extname(req.file.originalname).toLowerCase();
      const ext = ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : '.bin';
      const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      const safeFilename = `doc-${uniqueSuffix}${ext}`;

      const stored = await storePrivateDocument({
        ownerUserId: req.user!.id,
        filename: safeFilename,
        buffer: req.file.buffer,
        contentType: req.file.mimetype,
      });

      const fileUrl = `/uploads/${safeFilename}`;
      const category =
        typeof req.body?.category === 'string' && req.body.category.trim()
          ? req.body.category.trim().slice(0, 64)
          : undefined;

      // Associate organization IDs cleanly if uploader is scoped to a hospital or operator
      let hospitalId = req.user!.hospitalId || null;
      let operatorId = req.user!.operatorId || null;
      if (!hospitalId && req.user!.role === Role.ADMIN_HOSPITAL) {
        const hosp = await prisma.hospital.findUnique({ where: { adminUserId: req.user!.id } });
        if (hosp) hospitalId = hosp.id;
      }
      if (!operatorId && req.user!.role === Role.OPERATOR_ADMIN) {
        const op = await prisma.ambulanceOperator.findUnique({ where: { adminUserId: req.user!.id } });
        if (op) operatorId = op.id;
      }

      const dbDoc = await prisma.uploadedDocument.create({
        data: {
          filename: safeFilename,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
          storageProvider: stored.storageProvider,
          storageBucket: stored.storageBucket,
          storageKey: stored.storageKey,
          fileUrl,
          uploadedByUserId: req.user!.id,
          uploadedByUserRole: req.user!.role,
          hospitalId,
          operatorId,
          category: category || null,
        },
      });

      documentRegistry.set(safeFilename, {
        filename: safeFilename,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        uploadedByUserId: req.user!.id,
        uploadedByUserRole: req.user!.role,
        uploadedAt: new Date(),
      });

      return res.status(201).json({
        status: 'success',
        documentId: dbDoc.id,
        filename: safeFilename,
        fileUrl,
        sizeBytes: req.file.size,
        mimeType: req.file.mimetype,
        storageProvider: stored.storageProvider,
      });
    } catch (uploadErr: any) {
      return res.status(500).json({
        status: 'error',
        code: 'DOCUMENT_STORAGE_FAILED',
        message: uploadErr?.message || 'Failed to store uploaded document durably.',
      });
    }
  });
});

async function authorizeDocumentAccess(req: AuthRequest, safeFilename: string) {
  const user = req.user!;
  const dbDoc = await prisma.uploadedDocument.findUnique({
    where: { filename: safeFilename },
  });

  if (dbDoc?.deletedAt) {
    return { allowed: false, notFound: true, dbDoc: null };
  }

  const isSuperOrVerifier = user.role === Role.SUPER_ADMIN || user.role === 'VERIFICATION_ADMIN';
  if (isSuperOrVerifier) {
    return { allowed: true, notFound: false, dbDoc };
  }

  // 1. Direct uploader / owner in durable database metadata (or test shim)
  const memDoc = documentRegistry.get(safeFilename);
  let isAuthorized = false;

  if (dbDoc) {
    isAuthorized = dbDoc.uploadedByUserId === user.id;

    if (!isAuthorized && user.role === Role.ADMIN_HOSPITAL && dbDoc.hospitalId) {
      const adminHosp =
        (await prisma.hospital.findUnique({ where: { adminUserId: user.id } })) ||
        (user.hospitalId ? await prisma.hospital.findUnique({ where: { id: user.hospitalId } }) : null);
      if (adminHosp && dbDoc.hospitalId === adminHosp.id) {
        isAuthorized = true;
      }
    } else if (!isAuthorized && user.role === Role.OPERATOR_ADMIN && dbDoc.operatorId) {
      const adminOp = await prisma.ambulanceOperator.findUnique({ where: { adminUserId: user.id } });
      if (adminOp && dbDoc.operatorId === adminOp.id) {
        isAuthorized = true;
      }
    }
  } else if (memDoc) {
    isAuthorized = memDoc.uploadedByUserId === user.id;
  }

  // 2. Fallback ownership check against driver KYC/ambulance records
  if (!isAuthorized && user.role === Role.DRIVER) {
    const targetSuffix = `/${safeFilename}`;
    const [amb, app] = await Promise.all([
      prisma.ambulance.findFirst({ where: { driverId: user.id } }),
      prisma.driverVerificationApplication.findFirst({
        where: { driverUserId: user.id },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const docsMap =
      app?.documents && typeof app.documents === 'object' && !Array.isArray(app.documents)
        ? (app.documents as Record<string, any>)
        : {};
    const ownedUrls = [
      amb?.licenseDoc,
      amb?.registrationDoc,
      docsMap.licenseDoc,
      docsMap.identityDoc,
      docsMap.registrationDoc,
      docsMap.insuranceDoc,
      docsMap.fitnessDoc,
    ].filter((u): u is string => typeof u === 'string' && u.length > 0);
    isAuthorized = ownedUrls.some((url) => url === targetSuffix || url.endsWith(targetSuffix));
  }

  return { allowed: isAuthorized, notFound: false, dbDoc };
}

/**
 * Access-controlled document retrieval handler.
 * Prevents unauthorized public browsing, prevents directory traversal,
 * reads ownership from durable UploadedDocument metadata, and streams bytes
 * from private object storage or local fallback.
 */
export async function handleSecureDocumentDownload(req: AuthRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ status: 'fail', message: 'Authentication required to access documents.' });
  }

  const rawFilename = req.params.filename || (req.params as any)[0] || (req.query.file as string) || '';
  const decodedUrl = decodeURIComponent(req.originalUrl || rawFilename);
  if (!rawFilename) {
    return res.status(400).json({ status: 'fail', message: 'Filename parameter is required.' });
  }

  // Path Traversal Mitigation
  if (
    rawFilename.includes('..') ||
    rawFilename.includes('/') ||
    rawFilename.includes('\\') ||
    decodedUrl.includes('..') ||
    (req.query.file && String(req.query.file).includes('..'))
  ) {
    return res.status(400).json({ status: 'fail', message: 'Invalid filename: Path traversal is blocked.' });
  }

  const safeFilename = path.basename(rawFilename);
  const { allowed, notFound, dbDoc } = await authorizeDocumentAccess(req, safeFilename);

  if (notFound) {
    return res.status(404).json({ status: 'fail', message: 'Document not found.' });
  }

  if (!allowed) {
    return res.status(403).json({
      status: 'fail',
      code: 'UNAUTHORIZED_DOCUMENT_ACCESS',
      message: 'Forbidden: You do not have permission to access this private document.',
    });
  }

  const fileBytes = await readPrivateDocument({
    storageProvider: dbDoc?.storageProvider || 'LOCAL_DISK',
    storageBucket: dbDoc?.storageBucket,
    storageKey: dbDoc?.storageKey || safeFilename,
    filename: safeFilename,
  });

  if (!fileBytes) {
    return res.status(404).json({ status: 'fail', message: 'Document not found.' });
  }

  const memDoc = documentRegistry.get(safeFilename);
  const contentType = dbDoc?.mimeType || memDoc?.mimeType || guessMimeType(safeFilename);

  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'");
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', `inline; filename="${safeFilename}"`);

  return res.status(200).send(fileBytes);
}

// DELETE /api/upload/:filename - Authenticated document deletion
router.delete('/:filename', authenticate, async (req: AuthRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ status: 'fail', message: 'Authentication required.' });
  }
  const safeFilename = path.basename(req.params.filename || '');
  if (!safeFilename || safeFilename.includes('..')) {
    return res.status(400).json({ status: 'fail', message: 'Invalid filename.' });
  }

  const dbDoc = await prisma.uploadedDocument.findUnique({ where: { filename: safeFilename } });
  const memDoc = documentRegistry.get(safeFilename);
  if (!dbDoc && !memDoc) {
    return res.status(404).json({ status: 'fail', message: 'Document not found.' });
  }

  const ownerId = dbDoc?.uploadedByUserId || memDoc?.uploadedByUserId;
  if (ownerId !== req.user.id && req.user.role !== Role.SUPER_ADMIN) {
    return res.status(403).json({ status: 'fail', message: 'Forbidden: You can only delete your own documents.' });
  }

  await removePrivateDocument({
    storageProvider: dbDoc?.storageProvider || 'LOCAL_DISK',
    storageBucket: dbDoc?.storageBucket,
    storageKey: dbDoc?.storageKey || safeFilename,
    filename: safeFilename,
  });

  if (dbDoc) {
    await prisma.uploadedDocument.update({
      where: { id: dbDoc.id },
      data: { deletedAt: new Date() },
    });
  }
  documentRegistry.delete(safeFilename);

  return res.status(200).json({ status: 'success', message: 'Private document permanently deleted.' });
});

// GET /api/upload/:filename - Access-controlled document retrieval endpoint
router.get('/:filename', authenticate, handleSecureDocumentDownload);

export default router;
