import fs from 'fs';
import path from 'path';
import { getSupabaseServiceRoleClient } from '../utils/supabaseClient';

export type ObjectStorageProvider = 'SUPABASE_STORAGE' | 'LOCAL_DISK';

export interface StoredObjectResult {
  storageProvider: ObjectStorageProvider;
  storageBucket: string | null;
  storageKey: string;
}

export interface StorageBackendAdapter {
  isRemoteConfigured: () => boolean;
  putObject: (
    bucket: string,
    key: string,
    buffer: Buffer,
    contentType: string
  ) => Promise<void>;
  getObject: (bucket: string, key: string) => Promise<Buffer | null>;
  deleteObject: (bucket: string, key: string) => Promise<void>;
}

const DEFAULT_PRIVATE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'lifelink-private-documents';
const localUploadDir = path.resolve(__dirname, '../../uploads');
const checkedBuckets = new Set<string>();

function ensureLocalUploadDir(): string {
  if (!fs.existsSync(localUploadDir)) {
    fs.mkdirSync(localUploadDir, { recursive: true });
  }
  return localUploadDir;
}

const defaultRemoteAdapter: StorageBackendAdapter = {
  isRemoteConfigured: () => getSupabaseServiceRoleClient() !== null,
  putObject: async (bucket, key, buffer, contentType) => {
    const sb = getSupabaseServiceRoleClient();
    if (!sb) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for private object storage.');

    if (!checkedBuckets.has(bucket)) {
      const { data: existing } = await sb.storage.getBucket(bucket);
      if (!existing) {
        const { error: bucketErr } = await sb.storage.createBucket(bucket, {
          public: false,
          fileSizeLimit: 5 * 1024 * 1024,
        });
        if (bucketErr && !String(bucketErr.message || '').toLowerCase().includes('already exists')) {
          throw new Error(`Failed to provision private storage bucket "${bucket}": ${bucketErr.message}`);
        }
      }
      checkedBuckets.add(bucket);
    }

    const { error } = await sb.storage.from(bucket).upload(key, buffer, {
      contentType,
      upsert: false,
    });
    if (error) {
      throw new Error(`Object storage upload failed: ${error.message}`);
    }
  },
  getObject: async (bucket, key) => {
    const sb = getSupabaseServiceRoleClient();
    if (!sb) return null;
    const { data, error } = await sb.storage.from(bucket).download(key);
    if (error || !data) return null;
    const arrayBuf = await data.arrayBuffer();
    return Buffer.from(arrayBuf);
  },
  deleteObject: async (bucket, key) => {
    const sb = getSupabaseServiceRoleClient();
    if (!sb) return;
    await sb.storage.from(bucket).remove([key]);
  },
};

let activeAdapter: StorageBackendAdapter = defaultRemoteAdapter;

export function setObjectStorageAdapterForTest(adapter: StorageBackendAdapter | null) {
  checkedBuckets.clear();
  activeAdapter = adapter || defaultRemoteAdapter;
}

export function getLocalUploadDirectory(): string {
  return ensureLocalUploadDir();
}

export function isRemoteObjectStorageConfigured(): boolean {
  return activeAdapter.isRemoteConfigured();
}

export async function storePrivateDocument(params: {
  ownerUserId: string;
  filename: string;
  buffer: Buffer;
  contentType: string;
}): Promise<StoredObjectResult> {
  const storageKey = `${params.ownerUserId}/${params.filename}`;
  const requireObjectStorage = process.env.REQUIRE_OBJECT_STORAGE === 'true';

  if (activeAdapter.isRemoteConfigured()) {
    await activeAdapter.putObject(DEFAULT_PRIVATE_BUCKET, storageKey, params.buffer, params.contentType);
    return {
      storageProvider: 'SUPABASE_STORAGE',
      storageBucket: DEFAULT_PRIVATE_BUCKET,
      storageKey,
    };
  }

  if (requireObjectStorage) {
    throw new Error('Private object storage is required (SUPABASE_SERVICE_ROLE_KEY not configured).');
  }

  const dir = ensureLocalUploadDir();
  const safePath = path.join(dir, path.basename(params.filename));
  fs.writeFileSync(safePath, params.buffer);

  return {
    storageProvider: 'LOCAL_DISK',
    storageBucket: null,
    storageKey: path.basename(params.filename),
  };
}

export async function readPrivateDocument(params: {
  storageProvider: string;
  storageBucket?: string | null;
  storageKey: string;
  filename: string;
}): Promise<Buffer | null> {
  if (params.storageProvider === 'SUPABASE_STORAGE') {
    const bucket = params.storageBucket || DEFAULT_PRIVATE_BUCKET;
    const remoteBuf = await activeAdapter.getObject(bucket, params.storageKey);
    if (remoteBuf) return remoteBuf;
  }

  const dir = ensureLocalUploadDir();
  const localPath = path.join(dir, path.basename(params.filename));
  if (!localPath.startsWith(dir) || !fs.existsSync(localPath)) {
    return null;
  }
  return fs.readFileSync(localPath);
}

export async function removePrivateDocument(params: {
  storageProvider: string;
  storageBucket?: string | null;
  storageKey: string;
  filename: string;
}): Promise<void> {
  if (params.storageProvider === 'SUPABASE_STORAGE') {
    try {
      await activeAdapter.deleteObject(params.storageBucket || DEFAULT_PRIVATE_BUCKET, params.storageKey);
    } catch {
      // Best-effort remote deletion cleanup
    }
  }

  const dir = ensureLocalUploadDir();
  const localPath = path.join(dir, path.basename(params.filename));
  if (localPath.startsWith(dir) && fs.existsSync(localPath)) {
    try {
      fs.unlinkSync(localPath);
    } catch {
      // Ignore if already removed
    }
  }
}
