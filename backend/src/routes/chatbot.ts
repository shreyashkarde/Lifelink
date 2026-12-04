import { Router, Request, Response } from 'express';
import prisma from '../db';
import { redactSensitiveString } from '../utils/privacyRedactor';
import { AuthRequest, authenticateOptional } from '../middleware/auth';
import { aiProviderManager, NaniMessageItem, ProviderHealthStatus } from '../services/aiProvider';
import { evaluateEmergencySafety, EmergencySafetyState } from '../services/naniEmergencyGuard';
import { NANI_TOOLS, executeNaniTool } from '../services/naniTools';
import { NANI_PROMPT_VERSION } from '../services/naniPrompts';
import { modelRegistry } from '../services/naniModelRegistry';
import { taskRouter } from '../services/naniTaskRouter';
import { knowledgeRetrieval } from '../services/naniKnowledgeRetrieval';
import { voiceCoordinator } from '../services/naniVoiceEngine';

const router = Router();

const NANI_HISTORY_RETENTION_DAYS = Math.max(
  1,
  parseInt(process.env.NANI_HISTORY_RETENTION_DAYS || '30', 10) || 30
);
const NANI_HISTORY_RETENTION_MS = NANI_HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000;

// Persistent message record for conversational history inspection & auditing
export interface ChatMessageRecord {
  id: string;
  sender: 'user' | 'nani';
  text: string;
  timestamp: string;
  language?: string;
  provider?: string;
  isEmergency?: boolean;
  toolCall?: any;
  followUpSuggestions?: string[];
  actionLinks?: Array<{ label: string; url: string; type?: 'route' | 'tel' }>;
}

// Ephemeral in-memory store strictly for unauthenticated guest sessions (2-hour TTL)
export interface ChatSessionRecord {
  sessionId: string;
  userId?: string;
  history: NaniMessageItem[];
  messages: ChatMessageRecord[];
  lastActive: number;
}

const guestSessionStore = new Map<string, ChatSessionRecord>();

// Periodic cleanup for expired unauthenticated guest sessions (older than 2 hours TTL)
const GUEST_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
setInterval(() => {
  const now = Date.now();
  for (const [id, session] of guestSessionStore.entries()) {
    if (now - session.lastActive > GUEST_SESSION_TTL_MS) {
      guestSessionStore.delete(id);
    }
  }
}, 30 * 60 * 1000).unref();

async function purgeExpiredAuthenticatedSessions(userId?: string) {
  try {
    await prisma.naniConversationSession.deleteMany({
      where: {
        ...(userId ? { userId } : {}),
        expiresAt: { lt: new Date() },
      },
    });
  } catch {
    // Non-fatal cleanup
  }
}

function mapDbMessagesToChatRecords(dbMessages: any[]): ChatMessageRecord[] {
  return (dbMessages || []).map((m) => ({
    id: m.id,
    sender: m.sender === 'user' ? 'user' : 'nani',
    text: m.text,
    timestamp: m.timestamp instanceof Date ? m.timestamp.toISOString() : String(m.timestamp || new Date().toISOString()),
    language: m.language || undefined,
    provider: m.provider || undefined,
    isEmergency: Boolean(m.isEmergency),
    toolCall: m.toolCall || undefined,
    followUpSuggestions: Array.isArray(m.followUpSuggestions) ? m.followUpSuggestions : undefined,
    actionLinks: Array.isArray(m.actionLinks) ? m.actionLinks : undefined,
  }));
}

// In-memory sliding rate-limiter: max 30 requests per minute per sessionId / IP
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + 60000 });
    return true;
  }
  if (entry.count >= 30) {
    return false;
  }
  entry.count += 1;
  return true;
}

// Auth handled via shared authenticateOptional middleware from ../middleware/auth (supports both Supabase Auth and local JWTs)

/**
 * Generates context-aware follow-up suggestion chips tailored by language and domain.
 */
function generateFollowUpSuggestions(
  prompt: string,
  toolName?: string,
  language = 'Hinglish',
  isEmergency = false
): string[] {
  const isHindi = language.toLowerCase().includes('hindi') || /[\u0900-\u097F]/.test(prompt);
  const isHinglish = !isHindi && (language.toLowerCase().includes('hinglish') || /(karo|hai|kaise|batao|kahan|chahiye|dhundho|dikhao|madad)/i.test(prompt));

  if (isEmergency) {
    if (isHindi) {
      return ['112 पर तुरंत कॉल करें', 'आपातकालीन SOS खोलें', 'नजदीकी ट्रॉमा सेंटर दिखाएं'];
    }
    if (isHinglish) {
      return ['Call 112 Now', 'Emergency SOS trigger karo', 'Nearby trauma centers'];
    }
    return ['Dial 112 Now', 'Launch Emergency SOS', 'Find Nearby Trauma Centers'];
  }

  if (toolName === 'search_hospitals' || /(hospital|aspataal|clinic|admit|bed|icu)/i.test(prompt)) {
    if (isHindi) {
      return ['ICU बेड की उपलब्धता दिखाएं', 'इमरजेंसी संपर्क नंबर दें', 'नागपुर के सरकारी अस्पताल'];
    }
    if (isHinglish) {
      return ['ICU bed availability check karo', 'Hospital emergency desk number', 'Nagpur ke Govt hospitals'];
    }
    return ['Check ICU bed availability', 'Show hospital contact numbers', 'Find Government hospitals'];
  }

  if (toolName === 'search_doctors' || toolName === 'check_doctor_slots' || /(doctor|dr|specialist|appointment|cardiologist|neurologist)/i.test(prompt)) {
    if (isHindi) {
      return ['डॉक्टर अपॉइंटमेंट बुक करें', 'कार्डियोलॉजिस्ट खोजें', 'एम्स नागपुर के डॉक्टर'];
    }
    if (isHinglish) {
      return ['Doctor appointment book karo', 'Nagpur ke top Cardiologists', 'AIIMS Nagpur doctors'];
    }
    return ['Book doctor appointment', 'Find Cardiologists in Nagpur', 'AIIMS Nagpur specialists'];
  }

  if (toolName === 'get_confirmed_dispatch_status' || toolName === 'search_ambulance_providers' || /(ambulance|tracking|dispatch)/i.test(prompt)) {
    if (isHindi) {
      return ['लाइव ट्रैकिंग मैप खोलें', 'एंबुलेंस हेल्पलाइन 108', 'इमरजेंसी SOS ट्रिगर'];
    }
    if (isHinglish) {
      return ['Live tracking map open karo', 'Ambulance helpline 108', 'Emergency SOS trigger'];
    }
    return ['Open live ambulance tracking', 'Call 108 ambulance', 'Launch Emergency SOS'];
  }

  if (toolName === 'get_app_guidance' || /(help|kaise|features|madad|guide|kahan)/i.test(prompt)) {
    if (isHindi) {
      return ['अस्पताल कैसे खोजें?', 'SOS बटन कहां है?', 'मेडिकल आईडी कैसे बनाएं?'];
    }
    if (isHinglish) {
      return ['Hospitals kaise dhundhe?', 'SOS button kahan hai?', 'Medical ID kaise banaye?'];
    }
    return ['How to find hospitals?', 'Where is the SOS button?', 'How to set up Medical ID?'];
  }

  // Default suggestions
  if (isHindi) {
    return ['नजदीकी अस्पताल खोजें', 'डॉक्टर खोजें', 'एंबुलेंस का स्टेटस'];
  }
  if (isHinglish) {
    return ['Nearby hospitals dhundho', 'Doctor appointment book karna hai', 'Ambulance status check karo'];
  }
  return ['Find nearby hospitals', 'Search verified doctors', 'Check ambulance status'];
}

/**
 * Generates verified deep-link action buttons for rapid in-app navigation and immediate dialing.
 */
function generateActionLinks(
  prompt: string,
  toolName?: string,
  isEmergency = false,
  toolData?: any
): Array<{ label: string; url: string; type?: 'route' | 'tel' }> {
  if (isEmergency) {
    return [
      { label: '🚨 Launch SOS Dispatch', url: '/patient?sos=open', type: 'route' },
      { label: '📞 Call 112', url: 'tel:112', type: 'tel' },
      { label: '🚑 Call 108', url: 'tel:108', type: 'tel' },
    ];
  }

  if (toolName === 'get_app_guidance' && toolData?.actionLink) {
    return [
      { label: `Open ${toolData.title || 'Feature'}`, url: toolData.actionLink, type: 'route' },
      { label: '🏥 Nagpur Directory', url: '/directory', type: 'route' },
    ];
  }

  if (toolName === 'search_hospitals' || /(hospital|aspataal|clinic)/i.test(prompt)) {
    return [
      { label: '🏥 Nagpur Hospital Directory', url: '/directory', type: 'route' },
      { label: '🗺️ Map View', url: '/patient', type: 'route' },
    ];
  }

  if (toolName === 'search_doctors' || toolName === 'check_doctor_slots' || /(doctor|appointment)/i.test(prompt)) {
    return [
      { label: '👨‍⚕️ Book Doctor', url: '/patient/doctors', type: 'route' },
      { label: '🏥 Hospital Directory', url: '/directory', type: 'route' },
    ];
  }

  if (toolName === 'get_confirmed_dispatch_status' || /(ambulance|tracking)/i.test(prompt)) {
    return [
      { label: '🚑 Live Tracking', url: '/patient/tracking', type: 'route' },
      { label: '🚨 Emergency SOS', url: '/patient?sos=open', type: 'route' },
    ];
  }

  if (/(record|medical id|history|report|prescription)/i.test(prompt)) {
    return [
      { label: '📋 Health Records & Medical ID', url: '/patient/records', type: 'route' },
    ];
  }

  return [
    { label: '🏥 Hospitals', url: '/directory', type: 'route' },
    { label: '👨‍⚕️ Doctors', url: '/patient/doctors', type: 'route' },
    { label: '🚨 Emergency SOS', url: '/patient?sos=open', type: 'route' },
  ];
}

/**
 * GET /api/v1/chatbot/status
 * Returns real-time model readiness, Ollama daemon status, Groq cloud status, and active tools.
 */
router.get('/status', async (_req: Request, res: Response) => {
  try {
    const health = await aiProviderManager.healthCheck();
    const activeProvider = aiProviderManager.getActiveProviderType();
    const providerMode = aiProviderManager.getProviderMode();
    const groqAdapter = aiProviderManager.getGroqAdapter();
    const ollamaAdapter = aiProviderManager.getOllamaAdapter();
    const nvidiaAdapter = aiProviderManager.getNvidiaAdapter();
    const voiceStatus = await voiceCoordinator.getStatus();
    const knowledgeStatus = await knowledgeRetrieval.checkEmbeddingModelAvailability();

    const ollamaAvailable = health.provider === 'ollama' ? Boolean(health.available) : false;
    const ollamaError =
      health.provider === 'ollama' ? health.error : health.provider === 'local_fallback' ? health.error : undefined;

    let groqHealth: ProviderHealthStatus | null = null;
    if (providerMode === 'groq') {
      groqHealth = health;
    } else if (groqAdapter.isConfigured() && process.env.NODE_ENV !== 'test') {
      groqHealth = await groqAdapter.healthCheck();
    }

    const groqAvailable = Boolean(groqHealth?.available);
    const groqError = groqHealth?.error;

    // Reflect current probed provider readiness in modelRegistry entries
    modelRegistry.updateHealth(`ollama/${ollamaAdapter.modelIdentifier}`, ollamaAvailable, health.latencyMs, ollamaError);
    modelRegistry.updateHealth(
      `groq/${groqAdapter.modelIdentifier}`,
      groqAvailable,
      groqHealth?.latencyMs,
      groqError
    );

    return res.status(200).json({
      status: 'success',
      data: {
        provider: health.provider,
        activeProvider,
        providerMode,
        model: health.model,
        available: health.available,
        latencyMs: health.latencyMs,
        installedModels: health.installedModels || [],
        zeroCost: aiProviderManager.isZeroCost(),
        promptVersion: NANI_PROMPT_VERSION,
        toolsEnabled: NANI_TOOLS.map((t: any) => t.function.name),
        rateLimited: groqHealth?.rateLimited ?? health.rateLimited,
        cooldownRemainingSec: groqHealth?.cooldownRemainingSec ?? health.cooldownRemainingSec,
        groqConfigured: groqAdapter.isConfigured(),
        groqAvailable,
        groqModel: groqAdapter.modelIdentifier,
        groqError,
        ollamaConfigured: ollamaAdapter.isConfigured(),
        ollamaAvailable,
        ollamaModel: ollamaAdapter.modelIdentifier,
        ollamaError,
        localFallbackAvailable: true,
        nvidiaConfigured: nvidiaAdapter.isConfigured(),
        modelRegistry: modelRegistry.getAll().map((m) => ({
          id: m.id,
          displayName: m.displayName,
          provider: m.provider,
          privacyClassification: m.privacyClassification,
          costMode: m.costMode,
          isAvailable: m.isAvailable,
          taskCapabilities: m.taskCapabilities,
        })),
        voiceEngineStatus: voiceStatus,
        knowledgeEngineStatus: knowledgeStatus,
        error: health.error,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'error',
      message: err.message || 'Failed to check model status',
    });
  }
});

/**
 * GET /api/v1/chatbot/config
 * Returns current AI provider configuration, model info, emergency numbers,
 * speech synthesis/recognition limitations, zero-cost mode, and privacy retention policy.
 */
router.get('/config', (_req: Request, res: Response) => {
  const activeProvider = aiProviderManager.getActiveProviderType();
  const providerMode = aiProviderManager.getProviderMode();
  const isLive = aiProviderManager.isLiveAiConfigured();
  const isZeroCost = aiProviderManager.isZeroCost();
  const activeModel = aiProviderManager.getActiveModelName();
  const groq = aiProviderManager.getGroqAdapter();

  return res.status(200).json({
    status: 'success',
    data: {
      provider: activeProvider,
      providerMode,
      isLiveAiConfigured: isLive,
      model: activeModel,
      groqConfigured: groq.isConfigured(),
      groqModel: groq.modelIdentifier,
      promptVersion: NANI_PROMPT_VERSION,
      voiceSupported: true,
      emergencyNumber: '112',
      nationalAmbulanceNumber: '108',
      zeroCostMode: isZeroCost,
      pricingNotes: isZeroCost
        ? 'Zero-cost local-first operation active via Ollama. No external cloud API fees or per-token charges.'
        : 'External cloud model active (Groq / Gemini). Usage limits and cloud policies apply.',
      integrationDisclaimer:
        'LifeLink provides rapid one-tap dialing assistance for National Emergency 112 and Ambulance 108. LifeLink does not claim an official government backend dispatch integration with 112.',
      privacyPolicy: {
        audioRetention:
          'LifeLink does NOT record, stream, or store user microphone audio on any server. Voice recognition operates client-side via browser Web Speech API.',
        retentionDays: NANI_HISTORY_RETENTION_DAYS,
        retentionPolicy: `Authenticated accounts: persisted in PostgreSQL by account ID (${NANI_HISTORY_RETENTION_DAYS}-day inactivity retention; immediate delete via DELETE /api/v1/chatbot/history or Delete Account). Unauthenticated guests: ephemeral 2-hour TTL session memory only.`,
        piiHandling:
          'Client and server sanitize phone numbers, emails, Aadhaar IDs, and credentials before any external or local model dispatch.',
        authenticatedTenantIsolation:
          'Conversation history is strictly partitioned by authenticated user ID or private session key.',
        externalAiPolicy:
          'Groq cloud inference is only utilized when explicit user consent (allowExternalAi) is granted. Otherwise, queries remain strictly on private local models.',
      },
      speechCapabilities: {
        supported: true,
        speechSynthesis: 'Browser-native Web Speech API SpeechSynthesis running 100% on-device with zero network latency.',
        speechRecognition:
          'Browser-native Web Speech API SpeechRecognition supported in Google Chrome, Microsoft Edge, and Safari; unsupported by default in Mozilla Firefox.',
        limitations:
          'Microphone permissions require secure context (HTTPS) in production. SpeechRecognition is limited or unsupported in Firefox without experimental flags.',
        offlineVoiceSupport: 'Local browser synthetic voices execute 100% on-device with zero network latency or cost.',
        httpsRequired: 'Microphone permissions require secure context (HTTPS) in production deployments.',
      },
    },
  });
});

/**
 * GET /api/v1/chatbot/history
 * Retrieves stored conversation messages for the current session or authenticated user.
 */
router.get('/history', authenticateOptional, async (req: AuthRequest, res: Response) => {
  const authUser = req.user || null;

  const queryUserId = (req.query.userId as string) || undefined;
  const sessionId = (req.query.sessionId as string) || undefined;

  if (authUser) {
    if (queryUserId && queryUserId !== authUser.id && authUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({
        status: 'fail',
        message: "Forbidden: You do not have permission to access another user's conversation history.",
      });
    }

    const targetUserId = queryUserId || authUser.id;
    await purgeExpiredAuthenticatedSessions(targetUserId);

    let matchedDbSession: any = null;
    if (sessionId) {
      const bySession = await prisma.naniConversationSession.findUnique({
        where: { sessionId },
        include: { messages: true },
      });
      if (bySession) {
        if (bySession.userId && bySession.userId !== authUser.id && authUser.role !== 'SUPER_ADMIN') {
          return res.status(403).json({
            status: 'fail',
            message: "Forbidden: You do not have permission to access another user's conversation session.",
          });
        }
        if (
          !bySession.clearedAt &&
          (!bySession.expiresAt || new Date(bySession.expiresAt).getTime() > Date.now())
        ) {
          matchedDbSession = bySession;
        }
      }
    }

    if (!matchedDbSession && (!sessionId || !guestSessionStore.has(sessionId))) {
      const latestForUser = await prisma.naniConversationSession.findFirst({
        where: { userId: targetUserId, clearedAt: null },
        include: { messages: true },
        orderBy: { lastActiveAt: 'desc' },
      });
      if (
        latestForUser &&
        (!latestForUser.expiresAt || new Date(latestForUser.expiresAt).getTime() > Date.now())
      ) {
        matchedDbSession = latestForUser;
      }
    }

    const messages = matchedDbSession
      ? mapDbMessagesToChatRecords(matchedDbSession.messages)
      : sessionId && guestSessionStore.get(sessionId)?.userId === targetUserId
        ? guestSessionStore.get(sessionId)!.messages
        : [];

    return res.status(200).json({
      status: 'success',
      data: {
        sessionId: matchedDbSession?.sessionId || sessionId || 'none',
        messages,
        count: messages.length,
        persisted: true,
        retentionDays: NANI_HISTORY_RETENTION_DAYS,
        retentionPolicy: `Account-scoped database persistence (${NANI_HISTORY_RETENTION_DAYS}-day inactivity retention; immediate wipe on clear or account deletion)`,
      },
    });
  }

  // Unauthenticated guest path
  if (queryUserId) {
    return res.status(401).json({
      status: 'fail',
      message: 'Authentication required to inspect patient conversation history.',
    });
  }

  if (sessionId) {
    const dbSession = await prisma.naniConversationSession.findUnique({ where: { sessionId } });
    if (dbSession?.userId) {
      return res.status(401).json({
        status: 'fail',
        message: 'Authentication required to inspect user conversation session.',
      });
    }
  }

  let matchedGuest: ChatSessionRecord | undefined;
  if (sessionId && guestSessionStore.has(sessionId)) {
    const candidate = guestSessionStore.get(sessionId)!;
    if (Date.now() - candidate.lastActive <= GUEST_SESSION_TTL_MS && !candidate.userId) {
      matchedGuest = candidate;
    } else if (!candidate.userId) {
      guestSessionStore.delete(sessionId);
    }
  }

  return res.status(200).json({
    status: 'success',
    data: {
      sessionId: matchedGuest?.sessionId || sessionId || 'none',
      messages: matchedGuest?.messages || [],
      count: matchedGuest?.messages?.length || 0,
      persisted: false,
      retentionPolicy: 'Ephemeral session-only memory (2-hour TTL; never persisted to account storage)',
    },
  });
});

/**
 * DELETE /api/v1/chatbot/history
 * Clears stored conversation messages for the current session or authenticated user.
 */
router.delete('/history', authenticateOptional, async (req: AuthRequest, res: Response) => {
  const authUser = req.user || null;

  const targetUserId = (req.query.userId as string) || (req.body?.userId as string) || undefined;
  const sessionId = (req.query.sessionId as string) || (req.body?.sessionId as string) || undefined;

  if (authUser) {
    if (targetUserId && targetUserId !== authUser.id && authUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({
        status: 'fail',
        message: "Forbidden: You do not have permission to clear another user's conversation history.",
      });
    }

    if (sessionId) {
      const existing = await prisma.naniConversationSession.findUnique({ where: { sessionId } });
      if (existing?.userId && existing.userId !== authUser.id && authUser.role !== 'SUPER_ADMIN') {
        return res.status(403).json({
          status: 'fail',
          message: "Forbidden: You do not have permission to clear another user's conversation session.",
        });
      }
      guestSessionStore.delete(sessionId);
    }

    const effectiveUserId = targetUserId || authUser.id;
    await prisma.naniConversationSession.deleteMany({
      where: sessionId
        ? { OR: [{ userId: effectiveUserId }, { sessionId }] }
        : { userId: effectiveUserId },
    });
    await prisma.naniConversationMessage.deleteMany({
      where: { userId: effectiveUserId },
    });

    for (const [sId, record] of Array.from(guestSessionStore.entries())) {
      if (record.userId === effectiveUserId || (sessionId && sId === sessionId)) {
        guestSessionStore.delete(sId);
      }
    }
  } else {
    if (targetUserId) {
      return res.status(401).json({
        status: 'fail',
        message: 'Authentication required to clear user conversation history.',
      });
    }
    if (sessionId) {
      const dbSession = await prisma.naniConversationSession.findUnique({ where: { sessionId } });
      if (dbSession?.userId) {
        return res.status(401).json({
          status: 'fail',
          message: 'Authentication required to clear authenticated user conversation history.',
        });
      }
      guestSessionStore.delete(sessionId);
    }
  }

  return res.status(200).json({
    status: 'success',
    message: 'Conversation history cleared successfully in compliance with privacy retention guidelines.',
  });
});

/**
 * POST /api/v1/chatbot/message
 * Primary conversational entry point.
 * Body: { message: string, language?: string, sessionId?: string }
 */
router.post('/message', authenticateOptional, async (req: AuthRequest, res: Response) => {
  try {
    const authUser = req.user || null;

    const { message, language = 'Hinglish', sessionId = `session_${Date.now()}`, allowExternalAi, lat, lng } = req.body;
    const userLat = typeof lat === 'number' && !isNaN(lat) ? lat : undefined;
    const userLng = typeof lng === 'number' && !isNaN(lng) ? lng : undefined;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Message content is required.' });
    }

    // Input length limit check
    if (message.length > 1500) {
      return res.status(400).json({
        error: 'Message length exceeds maximum allowable limit of 1500 characters. Please provide a more concise inquiry.',
        code: 'MESSAGE_TOO_LONG',
      });
    }

    // Rate limit check
    const rateLimitKey = authUser?.id || req.ip || sessionId;
    if (!checkRateLimit(rateLimitKey)) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment before sending another message to Nani.',
        code: 'RATE_LIMIT_EXCEEDED',
      });
    }

    const trimmedMessage = message.trim();
    const sanitizedPrompt = redactSensitiveString(trimmedMessage);
    const nowDate = new Date();
    const nextExpiry = new Date(nowDate.getTime() + NANI_HISTORY_RETENTION_MS);

    let session: ChatSessionRecord;
    const existingDbSession = await prisma.naniConversationSession.findUnique({
      where: { sessionId },
      include: { messages: true },
    });

    if (existingDbSession?.userId) {
      if (!authUser) {
        return res.status(401).json({
          status: 'fail',
          message: 'Authentication required to continue this user conversation session.',
        });
      }
      if (existingDbSession.userId !== authUser.id && authUser.role !== 'SUPER_ADMIN') {
        return res.status(403).json({
          status: 'fail',
          message: "Forbidden: You cannot post into another user's NANI session.",
        });
      }
    }

    if (authUser) {
      await purgeExpiredAuthenticatedSessions(authUser.id);
      await prisma.naniConversationSession.upsert({
        where: { sessionId },
        create: {
          sessionId,
          userId: authUser.id,
          lastActiveAt: nowDate,
          expiresAt: nextExpiry,
          clearedAt: null,
        },
        update: {
          userId: authUser.id,
          lastActiveAt: nowDate,
          expiresAt: nextExpiry,
          clearedAt: null,
        },
      });

      const priorMsgs = mapDbMessagesToChatRecords(existingDbSession?.messages || []);
      const priorAiHistory: NaniMessageItem[] = (existingDbSession?.messages || [])
        .slice(-20)
        .map((m: any) => ({
          role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
          content: m.sanitizedPrompt || m.text,
        }));

      session = {
        sessionId,
        userId: authUser.id,
        history: priorAiHistory,
        messages: priorMsgs,
        lastActive: nowDate.getTime(),
      };

      const dbUserMsg = await prisma.naniConversationMessage.create({
        data: {
          sessionId,
          userId: authUser.id,
          sender: 'user',
          text: sanitizedPrompt,
          sanitizedPrompt,
          language,
          isEmergency: false,
          timestamp: nowDate,
        },
      });
      session.messages.push({
        id: dbUserMsg.id,
        sender: 'user',
        text: sanitizedPrompt,
        timestamp: nowDate.toISOString(),
        language,
      });
    } else {
      let guest = guestSessionStore.get(sessionId);
      if (!guest) {
        guest = {
          sessionId,
          history: [],
          messages: [],
          lastActive: Date.now(),
        };
        guestSessionStore.set(sessionId, guest);
      } else {
        guest.lastActive = Date.now();
      }
      session = guest;
      session.messages.push({
        id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        sender: 'user',
        text: sanitizedPrompt,
        timestamp: nowDate.toISOString(),
        language,
      });
    }

    // =========================================================================
    // STEP 1: DETERMINISTIC EMERGENCY SAFETY GUARDRAIL
    // Clinical Rule: Runs BEFORE any model invocation. Zero conversational delay.
    // =========================================================================
    const emergencyState: EmergencySafetyState = evaluateEmergencySafety(trimmedMessage, language);

    if (emergencyState.requiresUrgentGuidance) {
      const guardrailProvider = aiProviderManager.isLiveAiConfigured() ? 'emergency_guardrail' : 'local_fallback';
      const emergencySuggestions = generateFollowUpSuggestions(trimmedMessage, undefined, language, true);
      const emergencyActions = generateActionLinks(trimmedMessage, undefined, true);
      const replyTimestamp = new Date();

      if (authUser) {
        await prisma.naniConversationMessage.create({
          data: {
            sessionId,
            userId: authUser.id,
            sender: 'nani',
            text: emergencyState.guidance,
            sanitizedPrompt: emergencyState.guidance,
            language,
            provider: guardrailProvider,
            isEmergency: true,
            followUpSuggestions: emergencySuggestions,
            actionLinks: emergencyActions,
            timestamp: replyTimestamp,
          },
        });
      } else {
        session.messages.push({
          id: `bot_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          sender: 'nani',
          text: emergencyState.guidance,
          timestamp: replyTimestamp.toISOString(),
          language,
          provider: guardrailProvider,
          isEmergency: true,
          followUpSuggestions: emergencySuggestions,
          actionLinks: emergencyActions,
        });
      }

      return res.status(200).json({
        reply: emergencyState.guidance,
        sessionId,
        language,
        isEmergency: true,
        safetyLevel: emergencyState.safetyLevel,
        requiresUrgentGuidance: true,
        detectedKeywords: emergencyState.detectedKeywords,
        provider: guardrailProvider,
        emergencyContact: '112',
        followUpSuggestions: emergencySuggestions,
        actionLinks: emergencyActions,
        emergencyGuidance: {
          nationalEmergency: emergencyState.emergencyNumber,
          ambulanceMedicalService: emergencyState.ambulanceNumber,
          action: 'DIAL_112_OR_TRIGGER_SOS',
          ambulanceType: 'ADVANCED_LIFE_SUPPORT',
          dispatchAvailable: emergencyState.dispatchAvailable,
          autoDispatch: false,
          disclaimer:
            'Nani is an AI assistant, not a doctor or diagnostic service. Immediate professional medical care is required.',
          integrationNote:
            'LifeLink provides direct 112 calling assistance and does not claim official government backend dispatch integration with National Emergency 112.',
        },
      });
    }

    // =========================================================================
    // STEP 2: TASK-AWARE & PRIVACY-AWARE MULTI-MODEL ROUTING
    // =========================================================================
    const aiResult = await taskRouter.routeAndExecute({
      prompt: trimmedMessage,
      language,
      sessionId,
      history: session.history,
      tools: NANI_TOOLS,
      authUser,
      allowExternalAi: Boolean(allowExternalAi),
      lat: userLat,
      lng: userLng,
    });

    let finalReply = aiResult.reply;
    let toolExecutionData: any = null;
    let executedToolName: string | undefined = undefined;

    // =========================================================================
    // STEP 3: STRICT TOOL CALL HANDLING
    // =========================================================================
    if (aiResult.toolCalls && aiResult.toolCalls.length > 0) {
      const toolCall = aiResult.toolCalls[0];
      executedToolName = toolCall.function.name;
      const toolArgs = { ...(toolCall.function.arguments || {}) };
      if (executedToolName === 'search_hospitals' && userLat !== undefined && userLng !== undefined) {
        if (toolArgs.lat === undefined) toolArgs.lat = userLat;
        if (toolArgs.lng === undefined) toolArgs.lng = userLng;
      }
      const toolExec = await executeNaniTool(toolCall.function.name, toolArgs, authUser);
      toolExecutionData = toolExec;

      if (toolExec.requiresUserConfirmation) {
        finalReply = `${finalReply ? finalReply + '\n\n' : ''}⚠️ I have prepared the ${toolCall.function.name === 'book_doctor_appointment' ? 'appointment booking' : 'ambulance dispatch'} request. Please confirm to proceed.`;
      } else if (!toolExec.success) {
        const retrievedNotes = (aiResult.retrievedDocuments || [])
          .slice(0, 2)
          .map((d) => `• **${d.title}**: ${d.snippet}`)
          .join('\n');
        const cleanErr = toolExec.error || 'Live directory lookup is temporarily unavailable.';
        finalReply = [
          finalReply,
          `ℹ️ ${cleanErr}`,
          retrievedNotes ? `Verified reference information:\n${retrievedNotes}` : '',
          'You can browse facilities directly in the Hospital Directory or dial 112 / 108 in an emergency.',
        ]
          .filter(Boolean)
          .join('\n\n');
      } else if (toolExec.success && toolExec.data) {
        // Incorporate tool output into conversation
        if (toolCall.function.name === 'search_hospitals') {
          const count = toolExec.data.count || 0;
          const facList = (toolExec.data.facilities || []).slice(0, 3).map((f: any) => {
            const dist = typeof f.distanceKm === 'number' ? ` [${f.distanceKm.toFixed(1)} km away]` : '';
            return `• **${f.name}**${dist} (${f.locality || f.tehsil || 'Nagpur'}) - 📞 ${f.emergencyPhone || '112'}`;
          }).join('\n');
          finalReply = count > 0
            ? `${finalReply ? finalReply + '\n\n' : ''}Found ${count} hospital(s):\n${facList}`
            : `${finalReply ? finalReply + '\n\n' : ''}No matching hospitals were found for that filter. You can browse the Nagpur Hospital Directory or dial 112 / 108 for immediate assistance.`;
        } else if (toolCall.function.name === 'get_hospital_contact') {
          const d = toolExec.data;
          finalReply = `🏥 **${d.name}**\n📍 ${d.address || d.locality}\n🚨 24x7 Emergency Desk: **${d.emergencyPhone}**\n🚑 Ambulance Helpdesk: **${d.ambulancePhone}**`;
        } else if (toolCall.function.name === 'check_bed_capacity') {
          const d = toolExec.data;
          finalReply = `🛏️ **${d.hospitalName} Bed Capacity:**\n• Available Beds: **${d.availableBeds} / ${d.totalBeds}**\n• ICU Available: **${d.icuAvailable}**\n• Status: **${d.dataFreshness}** (${d.ageMinutes} mins ago)`;
        } else if (toolCall.function.name === 'check_doctor_slots') {
          const doc = toolExec.data.doctors?.[0];
          if (doc) {
            const slotsText = doc.slots.map((s: any) => `• ${s.date} ${s.time} (${s.remainingCapacity} slots left)`).join('\n');
            finalReply = `👨‍⚕️ **${doc.name}** (${doc.specialization})\n🏥 ${doc.hospital}\nAvailable Slots:\n${slotsText || 'No open slots on this date.'}`;
          } else {
            finalReply = `${finalReply ? finalReply + '\n\n' : ''}No open OPD slots matched right now. You can browse doctors in the Appointments section to view upcoming dates.`;
          }
        } else if (toolCall.function.name === 'search_doctors') {
          const docs = toolExec.data.doctors || [];
          if (docs.length === 0) {
            finalReply = `${finalReply ? finalReply + '\n\n' : ''}Nagpur district me is specialty ke liye doctor match nahi hue. Aap dusri specialty ya direct hospital consultation try kar sakte hain.`;
          } else {
            const list = docs.slice(0, 3).map((d: any) => `• **${d.name}** (${d.specialization || d.specialty || 'Specialist'}) - 🏥 ${d.facilityName || d.hospitalName || d.tehsil || 'Nagpur'} (${d.verificationStatus || 'Verified'})`).join('\n');
            finalReply = `${finalReply ? finalReply + '\n\n' : ''}Found ${docs.length} verified doctor(s) in Nagpur:\n${list}`;
          }
        } else if (toolCall.function.name === 'get_confirmed_dispatch_status') {
          const d = toolExec.data;
          if (!d.hasActiveDispatch) {
            finalReply = `ℹ️ ${d.message}\n\nAap jab LifeLink Emergency SOS trigger karenge, tab aapka real-time ambulance dispatch status yahan dikhega. Immediate emergency me seedhe **112 / 108** par call karein.`;
          } else {
            finalReply = `🚑 **Active Ambulance Dispatch:**\n• Request ID: \`${d.requestId}\`\n• Status: **${d.status}**\n• Ambulance Type: **${d.ambulance?.ambulanceType || d.ambulanceType || 'Ambulance'}**\n• Driver: **${d.driver?.name || d.driverName || 'En route'}** (${d.driver?.phone || d.driverPhone || 'Contacting'})\n• ETA: **${d.etaMinutes || 'Arriving'} mins**`;
          }
        } else if (toolCall.function.name === 'get_app_guidance') {
          const g = toolExec.data;
          finalReply = `🧭 **${g.title}**\n${g.instructions}`;
        } else if (toolCall.function.name === 'query_verified_health_knowledge') {
          const recs = toolExec.data.records || [];
          if (recs.length > 0) {
            const kbText = recs.slice(0, 2).map((r: any) => `• **${r.title}**: ${r.snippet}`).join('\n');
            finalReply = `${finalReply ? finalReply + '\n\n' : ''}${kbText}`;
          }
        } else if (toolCall.function.name === 'search_ambulance_providers') {
          const providers = toolExec.data.providers || [];
          if (providers.length === 0) {
            finalReply = `${finalReply ? finalReply + '\n\n' : ''}National Emergency 108 / 112 is active 24x7 across all Nagpur district talukas.`;
          } else {
            const list = providers.slice(0, 3).map((p: any) => `• **${p.serviceName || p.name}** (${p.tehsil || p.operatingArea || 'Nagpur'}) - 📞 ${p.contactNumber || p.phone || '108'} (${p.vehicleType || p.operatorType || 'Ambulance'})`).join('\n');
            finalReply = `${finalReply ? finalReply + '\n\n' : ''}Verified Ambulance Providers in Nagpur:\n${list}\n🚨 24x7 Toll-Free: **108**`;
          }
        }
      }
    }

    if (!finalReply || !finalReply.trim()) {
      finalReply = 'I am Nani, your LifeLink healthcare assistant. You can search Nagpur hospitals, find verified doctors, check active ambulance status, or dial 112 in an emergency.';
    }

    // Update rolling history for context window (last 10 exchanges = 20 items)
    session.history.push({
      role: 'user',
      content: sanitizedPrompt,
    });
    session.history.push({
      role: 'assistant',
      content: finalReply,
    });

    if (session.history.length > 20) {
      session.history = session.history.slice(-20);
    }

    const followUpSuggestions = generateFollowUpSuggestions(trimmedMessage, executedToolName, language, false);
    const actionLinks = generateActionLinks(trimmedMessage, executedToolName, false, toolExecutionData?.data);
    const replyTimestamp = new Date();

    if (authUser) {
      await prisma.naniConversationMessage.create({
        data: {
          sessionId,
          userId: authUser.id,
          sender: 'nani',
          text: finalReply,
          sanitizedPrompt: finalReply,
          language,
          provider: aiResult.provider,
          isEmergency: false,
          toolCall: toolExecutionData || null,
          followUpSuggestions,
          actionLinks,
          timestamp: replyTimestamp,
        },
      });
    } else {
      session.messages.push({
        id: `bot_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        sender: 'nani',
        text: finalReply,
        timestamp: replyTimestamp.toISOString(),
        language,
        provider: aiResult.provider,
        isEmergency: false,
        toolCall: toolExecutionData,
        followUpSuggestions,
        actionLinks,
      });
    }

    return res.status(200).json({
      reply: finalReply,
      sessionId,
      language,
      isEmergency: false,
      safetyLevel: 'NON_EMERGENCY',
      provider: aiResult.provider,
      modelName: aiResult.modelName,
      costMode: aiResult.costMode,
      pricingNote: aiResult.pricingNote,
      disclaimer: aiResult.disclaimer,
      toolExecution: toolExecutionData,
      followUpSuggestions,
      actionLinks,
      taskCategory: aiResult.taskCategory,
      selectedModelId: aiResult.selectedModelId,
      retrievedDocuments: aiResult.retrievedDocuments,
      reviewedBySecondModel: aiResult.reviewedBySecondModel,
      routingLatencyMs: aiResult.routingLatencyMs,
      latencyMs: aiResult.latencyMs,
      error: aiResult.error,
    });
  } catch (error: any) {
    console.error('Error in Nani Chatbot API:', error);

    const userFallback =
      'I apologize, but I am experiencing connection difficulty with the health response network. Operating in zero-cost safe fallback. If you have an urgent medical need, please tap the SOS button or call 112 immediately!';

    return res.status(200).json({
      reply: userFallback,
      sessionId: req.body?.sessionId || 'default',
      isEmergency: false,
      safetyLevel: 'NON_EMERGENCY',
      provider: 'local_fallback',
      error: error.message || 'Processing error',
    });
  }
});

export default router;
