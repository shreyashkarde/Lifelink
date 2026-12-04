-- Additive, non-destructive migration for durable document storage metadata
-- and account-scoped persistent NANI conversation history.

-- 1. Durable Document Ownership & Object Storage Metadata
CREATE TABLE IF NOT EXISTS "UploadedDocument" (
  "id" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "storageProvider" TEXT NOT NULL DEFAULT 'LOCAL_DISK',
  "storageBucket" TEXT,
  "storageKey" TEXT NOT NULL,
  "fileUrl" TEXT NOT NULL,
  "uploadedByUserId" TEXT NOT NULL,
  "uploadedByUserRole" TEXT NOT NULL,
  "hospitalId" TEXT,
  "operatorId" TEXT,
  "category" TEXT,
  "deletedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "UploadedDocument_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UploadedDocument_uploadedByUserId_fkey"
    FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "UploadedDocument_filename_key" ON "UploadedDocument"("filename");
CREATE INDEX IF NOT EXISTS "UploadedDocument_uploadedByUserId_idx" ON "UploadedDocument"("uploadedByUserId");
CREATE INDEX IF NOT EXISTS "UploadedDocument_hospitalId_idx" ON "UploadedDocument"("hospitalId");
CREATE INDEX IF NOT EXISTS "UploadedDocument_operatorId_idx" ON "UploadedDocument"("operatorId");
CREATE INDEX IF NOT EXISTS "UploadedDocument_deletedAt_idx" ON "UploadedDocument"("deletedAt");

-- 2. Account-Scoped NANI Conversation History & Retention Control
CREATE TABLE IF NOT EXISTS "NaniConversationSession" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "userId" TEXT,
  "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3),
  "clearedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "NaniConversationSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NaniConversationSession_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "NaniConversationSession_sessionId_key" ON "NaniConversationSession"("sessionId");
CREATE INDEX IF NOT EXISTS "NaniConversationSession_userId_idx" ON "NaniConversationSession"("userId");
CREATE INDEX IF NOT EXISTS "NaniConversationSession_expiresAt_idx" ON "NaniConversationSession"("expiresAt");
CREATE INDEX IF NOT EXISTS "NaniConversationSession_lastActiveAt_idx" ON "NaniConversationSession"("lastActiveAt");

CREATE TABLE IF NOT EXISTS "NaniConversationMessage" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "userId" TEXT,
  "sender" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "sanitizedPrompt" TEXT,
  "language" TEXT,
  "provider" TEXT,
  "isEmergency" BOOLEAN NOT NULL DEFAULT false,
  "toolCall" JSONB,
  "followUpSuggestions" JSONB,
  "actionLinks" JSONB,
  "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "NaniConversationMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NaniConversationMessage_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "NaniConversationSession"("sessionId") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "NaniConversationMessage_sessionId_idx" ON "NaniConversationMessage"("sessionId");
CREATE INDEX IF NOT EXISTS "NaniConversationMessage_userId_idx" ON "NaniConversationMessage"("userId");
CREATE INDEX IF NOT EXISTS "NaniConversationMessage_timestamp_idx" ON "NaniConversationMessage"("timestamp");
