import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  Info,
  Languages,
  Mic,
  MicOff,
  MoreVertical,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Stethoscope,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export interface SupportedLanguage {
  code: string;
  name: string;
  nativeName: string;
  bcp47: string;
}

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  { code: 'en-US', name: 'English', nativeName: 'English', bcp47: 'en-US' },
  { code: 'hi-IN', name: 'Hindi', nativeName: 'हिन्दी', bcp47: 'hi-IN' },
  { code: 'mr-IN', name: 'Marathi', nativeName: 'मराठी', bcp47: 'mr-IN' },
  { code: 'bn-IN', name: 'Bengali', nativeName: 'বাংলা', bcp47: 'bn-IN' },
  { code: 'te-IN', name: 'Telugu', nativeName: 'తెలుగు', bcp47: 'te-IN' },
  { code: 'ta-IN', name: 'Tamil', nativeName: 'தமிழ்', bcp47: 'ta-IN' },
  { code: 'es-ES', name: 'Spanish', nativeName: 'Español', bcp47: 'es-ES' },
  { code: 'fr-FR', name: 'French', nativeName: 'Français', bcp47: 'fr-FR' },
  { code: 'de-DE', name: 'German', nativeName: 'Deutsch', bcp47: 'de-DE' },
  { code: 'ar-SA', name: 'Arabic', nativeName: 'العربية', bcp47: 'ar-SA' },
];

export interface ChatMessage {
  id: string;
  sender: 'user' | 'nani';
  text: string;
  timestamp: Date;
  provider?: string;
  isEmergency?: boolean;
  failed?: boolean;
  followUpSuggestions?: string[];
  actionLinks?: Array<{ label: string; url: string; type?: 'route' | 'tel' }>;
  toolExecution?: {
    success?: boolean;
    tool?: string;
    requiresUserConfirmation?: boolean;
    confirmationDetails?: ConfirmationDetails;
  };
}

export interface ConfirmationDetails {
  action: 'CONFIRM_EMERGENCY_DISPATCH' | 'CONFIRM_APPOINTMENT_BOOKING' | string;
  pickupAddress?: string;
  slotId?: string;
}

export interface ModelStatusInfo {
  provider: string;
  activeProvider?: string;
  providerMode?: string;
  model: string;
  available: boolean;
  latencyMs?: number;
  zeroCost: boolean;
  toolsEnabled?: string[];
  installedModels?: string[];
  promptVersion?: string;
  rateLimited?: boolean;
  cooldownRemainingSec?: number;
  groqConfigured?: boolean;
  groqAvailable?: boolean;
  groqModel?: string;
  groqError?: string;
  ollamaConfigured?: boolean;
  ollamaAvailable?: boolean;
  ollamaModel?: string;
  ollamaError?: string;
  localFallbackAvailable?: boolean;
  error?: string;
}

export type MicState =
  | 'idle'
  | 'requesting'
  | 'listening'
  | 'denied'
  | 'unsupported'
  | 'timeout'
  | 'network_error'
  | 'error';

export type NaniWidgetState = 'closed' | 'open' | 'closing';

export const NaniChat: React.FC = () => {
  const { apiFetch, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // Core visibility & transition states: 'closed' | 'open' | 'closing'
  const [isOpen, setIsOpen] = useState(false);
  const [widgetState, setWidgetState] = useState<NaniWidgetState>('closed');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const [inputMessage, setInputMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [micState, setMicState] = useState<MicState>('idle');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isEmergencyDetected, setIsEmergencyDetected] = useState(false);
  const [aiProvider, setAiProvider] = useState<string>('local_fallback');
  const [modelStatus, setModelStatus] = useState<ModelStatusInfo | null>(null);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<ConfirmationDetails | null>(null);
  const [confirmationExecuting, setConfirmationExecuting] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showSpeechInfoModal, setShowSpeechInfoModal] = useState(false);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Attempt non-blocking GPS capture for location-aware hospital discovery
  useEffect(() => {
    if (typeof window !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (pos?.coords) {
            setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          }
        },
        () => {},
        { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 }
      );
    }
  }, []);

  // External AI (Groq cloud) Consent state
  const [allowExternalAi, setAllowExternalAi] = useState<boolean>(() => {
    return localStorage.getItem('nani_allow_external_ai') === 'true';
  });

  const handleToggleExternalAi = (val: boolean) => {
    setAllowExternalAi(val);
    localStorage.setItem('nani_allow_external_ai', String(val));
  };

  // Selected language state (persisted)
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>(() => {
    const saved = localStorage.getItem('nani_language');
    if (saved) {
      const found = SUPPORTED_LANGUAGES.find((l) => l.code === saved);
      if (found) return found;
    }
    return SUPPORTED_LANGUAGES[0];
  });

  // Audio mute preference (persisted)
  const [isMuted, setIsMuted] = useState<boolean>(() => {
    return localStorage.getItem('nani_muted') === 'true';
  });

  // Session ID
  const [sessionId, setSessionId] = useState<string>(() => {
    const existing = sessionStorage.getItem('nani_session_id');
    if (existing) return existing;
    const newId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    sessionStorage.setItem('nani_session_id', newId);
    return newId;
  });

  // Welcome message generator
  const getWelcomeMessage = (lang: SupportedLanguage): string => {
    if (lang.code.startsWith('hi')) {
      return 'नमस्ते! मैं नानी हूँ, आपकी लाइफलिंक स्वास्थ्य सहायक। मैं आपातकालीन एम्बुलेंस, अस्पताल के बेड और डॉक्टर की जानकारी में आपकी सहायता कर सकती हूँ। आज मैं आपकी क्या मदद करूँ?';
    }
    if (lang.code.startsWith('mr')) {
      return 'नमस्कार! मी नानी, तुमची लाइफलिंक आरोग्य सहाय्यक. मी रुग्णवाहिका, हॉस्पिटल बेड्स आणि डॉक्टरांच्या भेटीबाबत मदत करू शकते.';
    }
    return 'Namaste! I am Nani, your LifeLink healthcare coordinator. How can I help you with emergency ambulance dispatch, hospital beds, or navigating the platform today?';
  };

  // Conversation messages
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      sender: 'nani',
      text: getWelcomeMessage(selectedLang),
      timestamp: new Date(),
      provider: 'local_fallback',
    },
  ]);

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const speechRecognitionRef = useRef<any>(null);

  const isSpeechRecognitionSupported =
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  // Cleanly open NANI
  const handleOpen = useCallback((initialPrompt?: string) => {
    setWidgetState('open');
    setIsOpen(true);
    setMobileMoreOpen(false);
    if (initialPrompt) {
      setInputMessage(initialPrompt);
    }
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }, []);

  // Safe, guaranteed non-blocking close (wraps Web Speech cleanup in try/catch so exceptions never block closing)
  const handleClose = useCallback(() => {
    setWidgetState('closing');
    setMobileMoreOpen(false);
    setShowPrivacyModal(false);
    setShowSpeechInfoModal(false);

    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore synthesis cancellation errors during teardown
    }

    try {
      if (speechRecognitionRef.current) {
        speechRecognitionRef.current.abort();
      }
    } catch {
      // Prevent InvalidStateError on already-stopped SpeechRecognition from blocking close
    }

    setIsSpeaking(false);
    setSpeakingMessageId(null);
    setIsListening(false);
    setMicState('idle');
    setInterimTranscript('');
    setIsOpen(false);
  }, []);

  const handleToggle = useCallback(() => {
    if (isOpen) {
      handleClose();
    } else {
      handleOpen();
    }
  }, [isOpen, handleClose, handleOpen]);

  // Escape key closes open modals first, then NANI itself
  useEffect(() => {
    if (!isOpen && !showPrivacyModal && !showSpeechInfoModal) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showPrivacyModal) {
        setShowPrivacyModal(false);
        return;
      }
      if (showSpeechInfoModal) {
        setShowSpeechInfoModal(false);
        return;
      }
      if (mobileMoreOpen) {
        setMobileMoreOpen(false);
        return;
      }
      if (isOpen) {
        handleClose();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, showPrivacyModal, showSpeechInfoModal, mobileMoreOpen, handleClose]);

  // Stop transient speech/menus if user navigates across LifeLink routes
  useEffect(() => {
    setMobileMoreOpen(false);
    setShowPrivacyModal(false);
    setShowSpeechInfoModal(false);
  }, [location.pathname]);

  // Auto-grow composer textarea safely (max 112px height)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [inputMessage, isOpen]);

  // Auto-scroll to bottom of messages
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, loading, interimTranscript]);

  // Reset transient UI state cleanly on logout or account switch so prior account chats never linger
  const prevUserIdRef = useRef<string | undefined>(user?.id);
  useEffect(() => {
    if (prevUserIdRef.current !== user?.id) {
      prevUserIdRef.current = user?.id;
      const freshId =
        sessionStorage.getItem('nani_session_id') ||
        `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      sessionStorage.setItem('nani_session_id', freshId);
      setSessionId(freshId);
      setIsEmergencyDetected(false);
      setPendingConfirmation(null);
      setLastFailedMessage(null);
      setMessages([
        {
          id: 'welcome',
          sender: 'nani',
          text: getWelcomeMessage(selectedLang),
          timestamp: new Date(),
          provider: 'local_fallback',
        },
      ]);
    }
  }, [user?.id]);

  // Load persisted account history (or active guest session) on open
  useEffect(() => {
    let isSubscribed = true;

    const loadHistory = async () => {
      try {
        const res = await apiFetch(`/chatbot/history?sessionId=${sessionId}`);
        if (
          isSubscribed &&
          res?.data &&
          Array.isArray(res.data.messages) &&
          res.data.messages.length > 0
        ) {
          const loaded: ChatMessage[] = res.data.messages.map((m: any) => ({
            id: m.id || `hist_${Math.random()}`,
            sender: m.sender,
            text: m.text,
            timestamp: new Date(m.timestamp || Date.now()),
            provider: m.provider,
            isEmergency: m.isEmergency,
            followUpSuggestions: Array.isArray(m.followUpSuggestions) ? m.followUpSuggestions : undefined,
            actionLinks: Array.isArray(m.actionLinks) ? m.actionLinks : undefined,
          }));
          setMessages(loaded);
          if (res.data.sessionId && res.data.sessionId !== 'none' && res.data.sessionId !== sessionId) {
            sessionStorage.setItem('nani_session_id', res.data.sessionId);
            setSessionId(res.data.sessionId);
          }
          if (loaded.some((m) => m.isEmergency)) {
            setIsEmergencyDetected(true);
          }
        }
      } catch {
        // Fall back gracefully to local default welcome message
      }
    };

    if (isOpen) {
      loadHistory();
    }

    return () => {
      isSubscribed = false;
    };
  }, [isOpen, sessionId, user?.id, apiFetch]);

  const fetchChatbotStatus = useCallback(async () => {
    try {
      const res = await apiFetch('/chatbot/status');
      if (res?.data) {
        setModelStatus(res.data);
      }
    } catch {
      // Preserve truthful offline local fallback state if status check cannot reach backend
    }
  }, [apiFetch]);

  // Load backend model status on mount and whenever chat opens
  useEffect(() => {
    fetchChatbotStatus();
  }, [fetchChatbotStatus]);

  useEffect(() => {
    if (isOpen) {
      fetchChatbotStatus();
    }
  }, [isOpen, fetchChatbotStatus]);

  // Load and cache SpeechSynthesis voices
  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;

    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices();
      if (available && available.length > 0) {
        setVoices(available);
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // Ignore cleanup failures
      }
    };
  }, []);

  // Listen for global lifelink:open-nani events
  useEffect(() => {
    const handleOpenNani = (e: Event) => {
      const customEvent = e as CustomEvent<{ prompt?: string }>;
      handleOpen(customEvent.detail?.prompt);
    };
    window.addEventListener('lifelink:open-nani', handleOpenNani);
    return () => {
      window.removeEventListener('lifelink:open-nani', handleOpenNani);
    };
  }, [handleOpen]);

  // Persist language selection
  useEffect(() => {
    localStorage.setItem('nani_language', selectedLang.code);
  }, [selectedLang]);

  // Persist mute state
  useEffect(() => {
    localStorage.setItem('nani_muted', String(isMuted));
    if (isMuted && typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancellation failures
      }
      setIsSpeaking(false);
      setSpeakingMessageId(null);
    }
  }, [isMuted]);

  const speakReply = (text: string, msgId?: string) => {
    if (isMuted || typeof window === 'undefined' || !window.speechSynthesis) {
      return;
    }

    try {
      window.speechSynthesis.cancel();

      if (msgId && speakingMessageId === msgId && isSpeaking) {
        setIsSpeaking(false);
        setSpeakingMessageId(null);
        return;
      }

      const sanitized = text
        .replace(/[*_#`~]/g, '')
        .replace(/\n+/g, ' ')
        .trim();
      if (!sanitized) return;

      const utterance = new SpeechSynthesisUtterance(sanitized);
      utterance.lang = selectedLang.bcp47;
      utterance.rate = 1.0;
      utterance.pitch = 1.05;

      const targetLang = selectedLang.bcp47.toLowerCase();
      const langPrefix = selectedLang.bcp47.split('-')[0].toLowerCase();

      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase() === targetLang) ||
        voices.find((v) => v.lang.toLowerCase().replace('_', '-') === targetLang) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));

      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onstart = () => {
        setIsSpeaking(true);
        if (msgId) setSpeakingMessageId(msgId);
      };
      utterance.onend = () => {
        setIsSpeaking(false);
        setSpeakingMessageId(null);
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        setSpeakingMessageId(null);
      };

      window.speechSynthesis.speak(utterance);
    } catch {
      setIsSpeaking(false);
      setSpeakingMessageId(null);
    }
  };

  const stopSpeech = () => {
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore synthesis cancel failure
    }
    setIsSpeaking(false);
    setSpeakingMessageId(null);
  };

  // Send message to backend
  const handleSendMessage = async (textToSend?: string) => {
    const rawText = textToSend ?? inputMessage;
    if (!rawText.trim() || loading) return;

    stopSpeech();
    if (speechRecognitionRef.current && isListening) {
      try {
        speechRecognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      setIsListening(false);
      setMicState('idle');
      setInterimTranscript('');
    }

    const userText = rawText.trim();
    if (!textToSend) {
      setInputMessage('');
    }
    setLastFailedMessage(null);

    const userMsg: ChatMessage = {
      id: `msg_${Date.now()}`,
      sender: 'user',
      text: userText,
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const payload: any = {
        message: userText,
        language: selectedLang.name,
        sessionId,
        allowExternalAi,
      };
      if (userCoords) {
        payload.lat = userCoords.lat;
        payload.lng = userCoords.lng;
      }

      const data = await apiFetch('/chatbot/message', {
        method: 'POST',
        timeoutMs: 45000,
        body: JSON.stringify(payload),
      });

      const replyText =
        data?.reply ||
        'I am here to help you with LifeLink emergency services. Could you please rephrase your request?';

      if (data?.isEmergency) {
        setIsEmergencyDetected(true);
      }
      if (data?.provider) {
        setAiProvider(data.provider);
      }

      if (
        data?.toolExecution?.requiresUserConfirmation &&
        data?.toolExecution?.confirmationDetails
      ) {
        setPendingConfirmation(data.toolExecution.confirmationDetails);
      } else {
        setPendingConfirmation(null);
      }

      const replyId = `reply_${Date.now()}`;
      const naniMsg: ChatMessage = {
        id: replyId,
        sender: 'nani',
        text: replyText,
        timestamp: new Date(),
        provider: data?.provider || 'local_fallback',
        isEmergency: Boolean(data?.isEmergency),
        toolExecution: data?.toolExecution,
        followUpSuggestions: Array.isArray(data?.followUpSuggestions) ? data.followUpSuggestions : undefined,
        actionLinks: Array.isArray(data?.actionLinks) ? data.actionLinks : undefined,
      };
      setMessages((prev) => [...prev, naniMsg]);

      speakReply(replyText, replyId);
    } catch (err: any) {
      setLastFailedMessage(userText);
      const errText =
        err?.status === 401
          ? 'Your login session expired or could not be verified. Please sign in again and tap Retry, or use the LifeLink SOS button for emergencies.'
          : err?.code === 'NETWORK_TIMEOUT'
            ? 'Nani took too long to respond from the local or cloud AI service. Tap Retry below, or use the LifeLink SOS button immediately for acute emergencies.'
            : 'I am experiencing connection difficulty with the health response network. Tap Retry below, or for acute emergencies use the LifeLink SOS button immediately.';
      const errorMsg: ChatMessage = {
        id: `err_${Date.now()}`,
        sender: 'nani',
        text: errText,
        timestamp: new Date(),
        failed: true,
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  // Confirmation action handler for explicit user authorization
  const handleConfirmAction = async (details: ConfirmationDetails) => {
    if (!details || confirmationExecuting) return;
    setConfirmationExecuting(true);
    try {
      if (details.action === 'CONFIRM_EMERGENCY_DISPATCH') {
        handleTriggerEmergencySOS();
        setMessages((prev) => [
          ...prev,
          {
            id: `conf_${Date.now()}`,
            sender: 'nani',
            text: `Verified Dispatch Triggered: Emergency ambulance request initiated for ${details.pickupAddress || 'current patient location'}. Please keep your phone accessible.`,
            timestamp: new Date(),
            provider: 'system',
          },
        ]);
        setPendingConfirmation(null);
      } else if (details.action === 'CONFIRM_APPOINTMENT_BOOKING') {
        try {
          const res = await apiFetch('/appointments', {
            method: 'POST',
            body: JSON.stringify({
              slotId: details.slotId,
              symptoms: (details as any).symptoms || 'General consultation',
              notes: (details as any).notes || 'Booked via Nani AI Assistant',
            }),
          });
          const tokenNumber = res?.appointment?.tokenNumber || res?.tokenNumber || 'Confirmed';
          const doctorName = res?.appointment?.doctor?.name || 'Doctor';
          setMessages((prev) => [
            ...prev,
            {
              id: `conf_${Date.now()}`,
              sender: 'nani',
              text: `✅ Appointment Confirmed with ${doctorName}!\n• Token: #${tokenNumber}\n• Slot: ${details.slotId}\nYour OPD consultation token has been generated. You can view it in your Health Records & Appointments tab.`,
              timestamp: new Date(),
              provider: 'system',
              actionLinks: [{ label: '📅 View Appointments', url: '/patient/appointments', type: 'route' }],
            },
          ]);
        } catch (err: any) {
          setMessages((prev) => [
            ...prev,
            {
              id: `conf_err_${Date.now()}`,
              sender: 'nani',
              text: `⚠️ Appointment booking could not be completed: ${err.message || 'Slot may no longer be available'}. Please try selecting another slot.`,
              timestamp: new Date(),
              provider: 'system',
              actionLinks: [{ label: '👨‍⚕️ Search Doctors', url: '/patient/doctors', type: 'route' }],
            },
          ]);
        }
        setPendingConfirmation(null);
      }
    } finally {
      setConfirmationExecuting(false);
    }
  };

  const handleRetry = () => {
    if (lastFailedMessage) {
      handleSendMessage(lastFailedMessage);
    }
  };

  // Voice Input (Web Speech API)
  const toggleVoiceInput = async () => {
    setMicError(null);
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setMicState('unsupported');
      setMicError(
        'Voice recognition is not supported in this browser (e.g. Firefox). You can type your message below, or use Google Chrome, Microsoft Edge, or Safari for voice input.',
      );
      return;
    }

    if (isListening && speechRecognitionRef.current) {
      try {
        speechRecognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      setIsListening(false);
      setMicState('idle');
      setInterimTranscript('');
      return;
    }

    if (navigator?.permissions?.query) {
      try {
        const permissionStatus = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        if (permissionStatus.state === 'denied') {
          setMicState('denied');
          setMicError(
            'Microphone access is blocked in your browser settings. Please allow microphone permissions in your browser address bar to speak with Nani.',
          );
          return;
        }
      } catch {
        // Ignore unsupported permissions queries
      }
    }

    try {
      setMicState('requesting');
      const recognition = new SpeechRecognition();
      recognition.lang = selectedLang.bcp47;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onstart = () => {
        setIsListening(true);
        setMicState('listening');
        setInterimTranscript('');
        setMicError(null);
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        let final = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            final += event.results[i][0].transcript;
          } else {
            interim += event.results[i][0].transcript;
          }
        }

        if (interim) {
          setInterimTranscript(interim);
        }

        if (final && final.trim()) {
          setInputMessage((prev) =>
            prev ? `${prev} ${final.trim()}` : final.trim(),
          );
          setInterimTranscript('');
        }
      };

      recognition.onerror = (event: any) => {
        setIsListening(false);
        setInterimTranscript('');

        if (
          event.error === 'not-allowed' ||
          event.error === 'service-not-allowed'
        ) {
          setMicState('denied');
          setMicError(
            'Microphone access was denied. Please allow microphone permissions in your browser address bar or continue typing below.',
          );
        } else if (event.error === 'no-speech') {
          setMicState('timeout');
          setMicError(
            'No speech was detected before timeout. Tap the microphone again to retry.',
          );
        } else if (event.error === 'network') {
          setMicState('network_error');
          setMicError(
            'Speech recognition network error. Check your internet connection or type your question below.',
          );
        } else {
          setMicState('error');
          setMicError(
            `Voice recognition error (${event.error}). You can type your question directly below.`,
          );
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setMicState((prev) =>
          prev === 'listening' || prev === 'requesting' ? 'idle' : prev,
        );
        setInterimTranscript('');
      };

      speechRecognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setMicState('error');
      setMicError(
        'Could not start microphone. Please verify device permissions or type your message below.',
      );
    }
  };

  // Clear conversation history cleanly and rotate session ID so stale remote history doesn't return on reopen
  const handleClearHistory = async () => {
    stopSpeech();
    const oldSessionId = sessionId;
    try {
      await apiFetch(`/chatbot/history?sessionId=${oldSessionId}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore remote reset failure in offline mode
    }

    const freshId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    sessionStorage.setItem('nani_session_id', freshId);
    setSessionId(freshId);

    setIsEmergencyDetected(false);
    setPendingConfirmation(null);
    setLastFailedMessage(null);
    setMobileMoreOpen(false);
    setMessages([
      {
        id: `welcome_${Date.now()}`,
        sender: 'nani',
        text: `Conversation history cleared. ${getWelcomeMessage(selectedLang)}`,
        timestamp: new Date(),
        provider: 'local_fallback',
      },
    ]);
  };

  // Direct action: Trigger Emergency SOS workflow using SPA router (no forced full-page reload)
  const handleTriggerEmergencySOS = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('lifelink:open-sos'));
    }
    if (!location.pathname.startsWith('/patient')) {
      navigate('/patient?sos=open');
    }
    handleClose();
  };

  const resolveEffectiveProvider = (): 'groq' | 'ollama' | 'gemini' | 'local_fallback' => {
    if (allowExternalAi) {
      if (modelStatus?.groqAvailable && !modelStatus?.rateLimited) {
        return 'groq';
      }
      if (!modelStatus && aiProvider === 'groq') {
        return 'groq';
      }
    }
    if (modelStatus?.ollamaAvailable) {
      return 'ollama';
    }
    if (modelStatus?.activeProvider === 'gemini' && modelStatus?.available) {
      return 'gemini';
    }
    return 'local_fallback';
  };

  const effectiveProvider = resolveEffectiveProvider();

  // Short header-safe provider label + verbose modal label
  const getCompactProviderLabel = () => {
    if (allowExternalAi && modelStatus?.rateLimited) {
      return `Groq 429 (${modelStatus.cooldownRemainingSec || 30}s)`;
    }
    if (effectiveProvider === 'groq') {
      return 'Groq Cloud';
    }
    if (effectiveProvider === 'ollama') {
      return `${modelStatus?.ollamaModel || modelStatus?.model || 'Ollama'} Local`;
    }
    if (effectiveProvider === 'gemini') return 'Gemini Flash';
    return 'Zero-Cost Local Guide';
  };

  const getFullProviderLabel = () => {
    if (allowExternalAi && modelStatus?.rateLimited) {
      return `Groq Rate-Limited (${modelStatus.cooldownRemainingSec || 30}s)`;
    }
    if (effectiveProvider === 'groq') {
      return `Groq Cloud (${modelStatus?.groqModel || modelStatus?.model || 'gpt-oss-20b'})`;
    }
    if (effectiveProvider === 'ollama') {
      return `${modelStatus?.ollamaModel || modelStatus?.model || 'Ollama'} (Local CPU ₹0)`;
    }
    if (effectiveProvider === 'gemini') return 'Gemini 1.5 Flash (Cloud)';
    return 'Zero-Cost Local Guide (₹0)';
  };

  return (
    <MotionConfig reducedMotion="user">
      {/* Top-layer floating root: pointer-events-none prevents ANY invisible overlay from blocking page clicks */}
      <div
        data-nani-state={widgetState}
        className="pointer-events-none fixed bottom-4 right-4 z-[1100] flex flex-col items-end font-sans sm:bottom-6 sm:right-6"
      >
        {/* ============================================================
            OPEN CHAT PANEL
           ============================================================ */}
        <AnimatePresence
          onExitComplete={() => {
            setWidgetState('closed');
          }}
        >
          {isOpen && (
            <motion.section
              key="nani-chat-panel"
              role="dialog"
              aria-modal="false"
              aria-label="NANI Healthcare Assistant"
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.96 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto fixed inset-0 sm:static sm:mb-3 flex h-[100dvh] w-screen max-w-full flex-col overflow-hidden bg-white dark:bg-[#0D1017] sm:h-[min(660px,calc(100dvh-7.5rem))] sm:w-[440px] lg:w-[468px] sm:max-w-[calc(100vw-2rem)] sm:rounded-3xl sm:border sm:border-neutral-200/90 sm:shadow-[0_24px_65px_rgba(16,16,16,0.22)] dark:sm:border-white/12 dark:sm:shadow-[0_24px_65px_rgba(0,0,0,0.62)]"
            >
              {/* ---- PREMIUM NON-CRAMPED HEALTHCARE HEADER ---- */}
              <header className="relative shrink-0 bg-gradient-to-r from-[#D00831] via-[#E50D3A] to-[#B8062B] px-4 py-3.5 text-white shadow-sm dark:from-[#9F0525] dark:via-[#B8072C] dark:to-[#82041E]">
                <div className="flex items-center justify-between gap-2.5 min-w-0">
                  {/* Left: Avatar + Name + Supporting Subtitle + Compact Guide Badge */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15 shadow-inner backdrop-blur-sm">
                      <Stethoscope className="h-5 w-5 text-white" />
                      {isSpeaking ? (
                        <span className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-75" />
                          <span className="relative h-2.5 w-2.5 rounded-full border border-white bg-emerald-400" />
                        </span>
                      ) : (
                        <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#D00831] bg-emerald-400" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <h3 className="text-sm font-black tracking-tight text-white shrink-0">
                          NANI
                        </h3>
                        <button
                          type="button"
                          onClick={() => setShowPrivacyModal(true)}
                          className="inline-flex min-w-0 max-w-[145px] items-center gap-1 truncate rounded-full border border-white/25 bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white/95 transition-colors hover:bg-white/25 cursor-pointer"
                          title="Click for AI provider, zero-cost, and privacy details"
                        >
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-300" />
                          <span className="truncate">{getCompactProviderLabel()}</span>
                        </button>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-rose-100/95">
                        {isSpeaking
                          ? 'Speaking response...'
                          : isListening
                            ? 'Listening to voice...'
                            : 'LifeLink Healthcare Assistant'}
                      </p>
                    </div>
                  </div>

                  {/* Right Controls: Clean fit on Desktop + Condensed Menu on Mobile */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Compact Language Selector */}
                    <div className="relative flex h-8 items-center rounded-xl border border-white/25 bg-black/20 px-2 transition-colors hover:bg-black/30">
                      <Languages className="mr-1 h-3.5 w-3.5 shrink-0 text-white/90" />
                      <select
                        value={selectedLang.code}
                        onChange={(e) => {
                          const found = SUPPORTED_LANGUAGES.find(
                            (l) => l.code === e.target.value,
                          );
                          if (found) setSelectedLang(found);
                        }}
                        aria-label="Select conversation language"
                        title="Select conversation language"
                        className="max-w-[74px] sm:max-w-[84px] truncate bg-transparent text-[11px] font-semibold text-white focus:outline-none cursor-pointer"
                      >
                        {SUPPORTED_LANGUAGES.map((lang) => (
                          <option
                            key={lang.code}
                            value={lang.code}
                            className="bg-white text-neutral-900"
                          >
                            {lang.nativeName}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Stop Speaking Button when active */}
                    {isSpeaking && (
                      <button
                        type="button"
                        onClick={stopSpeech}
                        aria-label="Stop speaking"
                        title="Stop voice output"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-neutral-950 transition-transform hover:scale-105 cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" />
                      </button>
                    )}

                    {/* Desktop Secondary Controls */}
                    <div className="hidden sm:flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsMuted((m) => !m)}
                        aria-label={isMuted ? 'Unmute audio replies' : 'Mute audio replies'}
                        title={isMuted ? 'Unmute voice replies' : 'Mute voice replies'}
                        className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                          isMuted
                            ? 'bg-black/35 text-rose-200 hover:bg-black/45'
                            : 'bg-white/15 text-white hover:bg-white/25'
                        }`}
                      >
                        {isMuted ? (
                          <VolumeX className="h-4 w-4" />
                        ) : (
                          <Volume2 className="h-4 w-4" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowSpeechInfoModal(true)}
                        aria-label="Assistant and speech capabilities information"
                        title="Assistant & Voice Information"
                        className="flex h-8 w-8 items-center justify-center rounded-xl bg-black/20 text-white transition-colors hover:bg-black/35 cursor-pointer"
                      >
                        <Info className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={handleClearHistory}
                        aria-label="Reset conversation"
                        title="Reset conversation"
                        className="flex h-8 w-8 items-center justify-center rounded-xl bg-black/20 text-white transition-colors hover:bg-black/35 cursor-pointer"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Mobile Compact Overflow Menu */}
                    <div className="relative sm:hidden">
                      <button
                        type="button"
                        onClick={() => setMobileMoreOpen((v) => !v)}
                        aria-label="More NANI options"
                        aria-expanded={mobileMoreOpen}
                        className="flex h-8 w-8 items-center justify-center rounded-xl bg-black/20 text-white hover:bg-black/35 cursor-pointer"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>

                      {mobileMoreOpen && (
                        <div className="absolute right-0 top-10 z-30 w-48 rounded-2xl border border-neutral-200 bg-white p-1.5 text-xs font-semibold text-neutral-800 shadow-xl dark:border-white/12 dark:bg-[#161A24] dark:text-neutral-100">
                          <button
                            type="button"
                            onClick={() => {
                              setIsMuted((m) => !m);
                              setMobileMoreOpen(false);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-neutral-100 dark:hover:bg-white/10"
                          >
                            {isMuted ? (
                              <VolumeX className="h-4 w-4 text-[#F20D3A]" />
                            ) : (
                              <Volume2 className="h-4 w-4 text-[#008F83]" />
                            )}
                            <span>{isMuted ? 'Unmute Voice' : 'Mute Voice'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMobileMoreOpen(false);
                              setShowSpeechInfoModal(true);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-neutral-100 dark:hover:bg-white/10"
                          >
                            <Info className="h-4 w-4 text-neutral-500" />
                            <span>Voice &amp; Privacy Info</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleClearHistory}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[#F20D3A] hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <RotateCcw className="h-4 w-4" />
                            <span>Reset Conversation</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Far-Right Always-Accessible Close Button */}
                    <button
                      type="button"
                      onClick={handleClose}
                      aria-label="Close Nani chat"
                      title="Close Nani (Esc)"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/25 text-white transition-colors hover:bg-black/45 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </header>

              {/* ---- EMERGENCY 112 ALERT OR STANDARD DISCLAIMER ---- */}
              {isEmergencyDetected ? (
                <div className="shrink-0 border-b border-rose-700 bg-rose-600 px-4 py-3 text-white">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold tracking-tight">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
                      <span>Acute Emergency Symptoms Detected</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsEmergencyDetected(false)}
                      aria-label="Dismiss emergency banner"
                      className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-rose-100">
                    Severe symptoms require immediate emergency care. Nani cannot
                    diagnose or substitute clinical dispatch.
                  </p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <a
                      href="tel:112"
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-white py-2 text-xs font-extrabold text-rose-700 shadow-sm hover:bg-rose-50"
                    >
                      <PhoneCall className="h-3.5 w-3.5 text-rose-600" />
                      <span>Call 112</span>
                    </a>
                    <a
                      href="tel:108"
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-white/95 py-2 text-xs font-extrabold text-rose-800 shadow-sm hover:bg-white"
                    >
                      <PhoneCall className="h-3.5 w-3.5 text-rose-600" />
                      <span>Call 108</span>
                    </a>
                    <button
                      type="button"
                      onClick={handleTriggerEmergencySOS}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-amber-400 py-2 text-xs font-black text-neutral-950 shadow-sm hover:bg-amber-300 cursor-pointer"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>Open SOS</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-50/90 px-4 py-2 text-[11px] font-medium text-amber-900 dark:border-amber-500/20 dark:bg-amber-950/35 dark:text-amber-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="truncate">
                      For acute emergencies, immediately tap{' '}
                      <strong className="font-bold text-[#F20D3A] dark:text-[#FF5C7D]">
                        SOS
                      </strong>{' '}
                      or dial 112.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleTriggerEmergencySOS}
                    className="shrink-0 rounded-lg bg-[#F20D3A]/10 px-2.5 py-1 text-[11px] font-bold text-[#D00831] transition-colors hover:bg-[#F20D3A]/20 dark:bg-[#F20D3A]/20 dark:text-[#FF6B88] cursor-pointer"
                  >
                    Open SOS
                  </button>
                </div>
              )}

              {/* Microphone Warning Banner */}
              {micError && (
                <div className="flex shrink-0 items-start justify-between gap-2 border-b border-amber-300 bg-amber-100/90 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-200">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span className="leading-snug">{micError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMicError(null)}
                    aria-label="Dismiss microphone notification"
                    className="shrink-0 rounded p-0.5 hover:bg-black/10 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* ---- MESSAGES SCROLLABLE VIEWPORT ---- */}
              <div
                role="log"
                aria-live="polite"
                className="flex-1 min-h-0 overflow-y-auto bg-[#F8F8FA] px-4 py-4 space-y-4 dark:bg-[#0D1017]"
              >
                {messages.map((msg) => {
                  const isUser = msg.sender === 'user';
                  const isCurrentlySpeaking =
                    speakingMessageId === msg.id && isSpeaking;

                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className={`flex items-start gap-2.5 ${
                        isUser ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {!isUser && (
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-[#D00831] shadow-sm dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-[#FF5C7D]">
                          <Stethoscope className="h-4 w-4" />
                        </div>
                      )}

                      <div
                        className={`min-w-0 max-w-[82%] rounded-2xl px-4 py-3 text-[13px] leading-[1.55] shadow-sm break-words ${
                          isUser
                            ? 'rounded-tr-sm bg-[#E10B36] text-white shadow-rose-600/15'
                            : msg.isEmergency
                              ? 'rounded-tl-sm border border-rose-300 bg-rose-50 text-neutral-900 dark:border-rose-800 dark:bg-rose-950/35 dark:text-neutral-100'
                              : 'rounded-tl-sm border border-neutral-200/90 bg-white text-neutral-900 dark:border-white/10 dark:bg-[#161A24] dark:text-neutral-100'
                        }`}
                      >
                        {!isUser && msg.isEmergency && (
                          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>Clinical Guardrail Notice</span>
                          </div>
                        )}

                        {!isUser && msg.toolExecution?.success && (
                          <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <Check className="h-3 w-3 shrink-0 text-emerald-600" />
                            <span className="truncate">
                              Verified Sourced Medical Data ({msg.toolExecution.tool})
                            </span>
                          </div>
                        )}

                        <p className="whitespace-pre-wrap break-words font-normal">
                          {msg.text}
                        </p>

                        {!isUser && msg.isEmergency && (
                          <div className="mt-3 flex flex-col gap-2 border-t border-rose-200/80 pt-2.5 sm:flex-row dark:border-rose-800/60">
                            <button
                              type="button"
                              onClick={handleTriggerEmergencySOS}
                              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F20D3A] px-3 py-2 text-[11px] font-bold text-white shadow-sm hover:bg-[#D00831] cursor-pointer"
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                              <span>Launch LifeLink SOS</span>
                            </button>
                            <a
                              href="tel:112"
                              className="flex items-center justify-center gap-1 rounded-xl border border-rose-300 bg-white px-3 py-2 text-[11px] font-bold text-rose-700 dark:border-rose-700 dark:bg-neutral-900 dark:text-rose-300"
                            >
                              <PhoneCall className="h-3.5 w-3.5" />
                              <span>112</span>
                            </a>
                          </div>
                        )}

                        {!isUser && msg.actionLinks && msg.actionLinks.length > 0 && !msg.isEmergency && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-neutral-100 pt-2 dark:border-white/5">
                            {msg.actionLinks.map((action, aIdx) =>
                              action.type === 'tel' ? (
                                <a
                                  key={aIdx}
                                  href={action.url}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                                >
                                  <PhoneCall className="h-3 w-3" />
                                  <span>{action.label}</span>
                                </a>
                              ) : (
                                <button
                                  key={aIdx}
                                  type="button"
                                  onClick={() => {
                                    navigate(action.url);
                                    if (window.innerWidth < 640) handleClose();
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-100 px-2.5 py-1 text-[11px] font-semibold text-neutral-800 hover:bg-neutral-200 dark:border-white/10 dark:bg-white/10 dark:text-neutral-200 dark:hover:bg-white/20 cursor-pointer"
                                >
                                  <span>{action.label}</span>
                                </button>
                              )
                            )}
                          </div>
                        )}

                        {!isUser && msg.followUpSuggestions && msg.followUpSuggestions.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5 pt-1">
                            {msg.followUpSuggestions.map((suggestion, sIdx) => (
                              <button
                                key={sIdx}
                                type="button"
                                onClick={() => handleSendMessage(suggestion)}
                                className="inline-flex items-center gap-1 rounded-full border border-rose-200/80 bg-rose-50/70 px-2.5 py-1 text-[10px] font-medium text-rose-800 transition-colors hover:border-rose-300 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/60 cursor-pointer"
                              >
                                <span>💬 {suggestion}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {msg.failed && (
                          <div className="mt-2.5 flex items-center justify-between border-t border-rose-200/80 pt-2 dark:border-rose-800">
                            <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                              Delivery failed
                            </span>
                            <button
                              type="button"
                              onClick={handleRetry}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#F20D3A] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#D00831] cursor-pointer"
                            >
                              <RefreshCw className="h-3 w-3" />
                              <span>Retry</span>
                            </button>
                          </div>
                        )}

                        {/* Metadata & Speech Playback Row */}
                        <div
                          className={`mt-2 flex items-center justify-between gap-3 pt-1 text-[10px] ${
                            isUser
                              ? 'text-rose-100/90'
                              : 'text-neutral-500 dark:text-neutral-400'
                          }`}
                        >
                          <span className="font-mono">
                            {new Date(msg.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>

                          {!isUser && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => speakReply(msg.text, msg.id)}
                                aria-label={
                                  isCurrentlySpeaking
                                    ? 'Stop speaking message'
                                    : 'Play message audio'
                                }
                                title={
                                  isCurrentlySpeaking
                                    ? 'Stop speaking this message'
                                    : 'Listen to this message'
                                }
                                className={`flex h-6 w-6 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                                  isCurrentlySpeaking
                                    ? 'bg-rose-100 text-[#D00831] dark:bg-rose-900/60 dark:text-rose-200'
                                    : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-white/10 dark:hover:text-neutral-200'
                                }`}
                              >
                                {isCurrentlySpeaking ? (
                                  <Square className="h-3 w-3 fill-current" />
                                ) : (
                                  <Volume2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <span className="text-[9px] font-medium uppercase tracking-wider opacity-75">
                                {msg.provider === 'groq'
                                  ? 'Groq LPU'
                                  : msg.provider === 'gemini'
                                    ? 'Gemini'
                                    : msg.provider === 'ollama'
                                      ? 'Ollama'
                                      : msg.provider === 'emergency_guardrail'
                                        ? 'Safety Guard'
                                        : msg.provider === 'local_model'
                                          ? 'Local LLM'
                                          : 'Local'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}

                {/* Listening Live Transcript Banner */}
                {isListening && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="relative flex h-2.5 w-2.5 shrink-0">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-600" />
                      </span>
                      <div className="truncate">
                        <span className="font-bold">
                          Listening ({selectedLang.nativeName})...
                        </span>{' '}
                        <span className="italic opacity-90">
                          {interimTranscript || 'Speak clearly'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          speechRecognitionRef.current?.stop();
                        } catch {
                          // Ignore stop errors
                        }
                        setIsListening(false);
                        setMicState('idle');
                        setInterimTranscript('');
                      }}
                      className="shrink-0 rounded-lg bg-[#F20D3A] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#D00831] cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                )}

                {/* Typing Indicator */}
                {loading && (
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-[#D00831] shadow-sm dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-[#FF5C7D]">
                      <Stethoscope className="h-4 w-4" />
                    </div>
                    <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-neutral-200 bg-white px-4 py-3 shadow-sm dark:border-white/10 dark:bg-[#161A24]">
                      <span className="flex items-center gap-1">
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#F20D3A] [animation-delay:-0.3s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#F20D3A] [animation-delay:-0.15s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#F20D3A]" />
                      </span>
                      <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
                        Nani is preparing guidance...
                      </span>
                    </div>
                  </div>
                )}

                {/* Pending Confirmation Card */}
                {pendingConfirmation && (
                  <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-3.5 text-xs shadow-sm dark:border-amber-600 dark:bg-amber-950/40">
                    <div className="mb-1 flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-300">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      <span>Action Confirmation Required</span>
                    </div>
                    <p className="mb-3 text-neutral-800 dark:text-neutral-200">
                      {pendingConfirmation.action === 'CONFIRM_EMERGENCY_DISPATCH'
                        ? `Dispatch emergency ambulance to "${pendingConfirmation.pickupAddress || 'your location'}"?`
                        : pendingConfirmation.action ===
                            'CONFIRM_APPOINTMENT_BOOKING'
                          ? `Confirm appointment booking (Slot: ${pendingConfirmation.slotId})?`
                          : 'Confirm this action?'}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={confirmationExecuting}
                        onClick={() => handleConfirmAction(pendingConfirmation)}
                        className="flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        {confirmationExecuting ? 'Confirming...' : 'Yes, Confirm'}
                      </button>
                      <button
                        type="button"
                        disabled={confirmationExecuting}
                        onClick={() => setPendingConfirmation(null)}
                        className="rounded-xl bg-neutral-200 px-3.5 py-2 text-xs font-bold text-neutral-800 hover:bg-neutral-300 dark:bg-white/10 dark:text-neutral-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} className="h-1" />
              </div>

              {/* ---- CLEAN AUTO-EXPANDING COMPOSER BAR ---- */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="shrink-0 border-t border-neutral-200 bg-white px-3.5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-white/10 dark:bg-[#11141D]"
              >
                {/* Quick Topic Chips Carousel */}
                <div className="mb-2.5 flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px] no-scrollbar">
                  <button
                    type="button"
                    onClick={handleTriggerEmergencySOS}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-1 font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 cursor-pointer"
                  >
                    <ShieldAlert className="h-3 w-3" />
                    <span>Emergency SOS</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendMessage(selectedLang.code.startsWith('hi') ? 'नागपुर के प्रमुख अस्पताल दिखाएं' : 'Nagpur ke top hospitals dikhao')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-1 font-medium text-neutral-700 hover:bg-neutral-200 dark:border-white/10 dark:bg-white/5 dark:text-neutral-300 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <span>🏥 Hospitals</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendMessage(selectedLang.code.startsWith('hi') ? 'नागपुर में डॉक्टर और विशेषज्ञ खोजें' : 'Nagpur verified doctors')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-1 font-medium text-neutral-700 hover:bg-neutral-200 dark:border-white/10 dark:bg-white/5 dark:text-neutral-300 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <span>👨‍⚕️ Doctors</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendMessage('Check my ambulance dispatch status')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-1 font-medium text-neutral-700 hover:bg-neutral-200 dark:border-white/10 dark:bg-white/5 dark:text-neutral-300 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <span>🚑 Ambulance Status</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendMessage('Medical ID aur health records kaise view kare?')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-1 font-medium text-neutral-700 hover:bg-neutral-200 dark:border-white/10 dark:bg-white/5 dark:text-neutral-300 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <span>📋 Records</span>
                  </button>
                  <a
                    href="tel:112"
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-200 bg-rose-50/70 px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900/40 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    <PhoneCall className="h-3 w-3" />
                    <span>112 Helpline</span>
                  </a>
                </div>

                <div className="flex items-end gap-2">
                  {/* Microphone Input */}
                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    aria-label={
                      isListening ? 'Stop voice input' : 'Start voice input'
                    }
                    title={
                      !isSpeechRecognitionSupported
                        ? 'Speech recognition not supported in this browser'
                        : isListening
                          ? 'Listening... Tap to stop'
                          : `Voice input (${selectedLang.name})`
                    }
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all cursor-pointer ${
                      isListening
                        ? 'border-[#F20D3A] bg-[#F20D3A] text-white ring-2 ring-rose-400/50 animate-pulse'
                        : isSpeechRecognitionSupported
                          ? 'border-neutral-200 bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:border-white/12 dark:bg-white/[0.06] dark:text-neutral-200 dark:hover:bg-white/12'
                          : 'border-neutral-200 bg-neutral-100 text-neutral-400 opacity-60 dark:border-white/10 dark:bg-white/[0.04]'
                    }`}
                  >
                    {isListening ? (
                      <MicOff className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4" />
                    )}
                  </button>

                  {/* Auto-Expanding Multiline Input */}
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={inputMessage}
                    onChange={(e) => setInputMessage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder={`Ask Nani in ${selectedLang.nativeName}...`}
                    aria-label="Message for Nani"
                    className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-[13px] leading-snug text-neutral-900 placeholder:text-neutral-400 focus:border-[#F20D3A] focus:bg-white focus:outline-none dark:border-white/12 dark:bg-[#0B0D14] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#F20D3A]"
                  />

                  {/* Send Button */}
                  <button
                    type="submit"
                    disabled={!inputMessage.trim() || loading}
                    aria-label="Send message"
                    title="Send message"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F20D3A] text-white shadow-[0_6px_16px_rgba(242,13,58,0.28)] transition-all hover:bg-[#D00831] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </form>
            </motion.section>
          )}
        </AnimatePresence>

        {/* ============================================================
            PERSISTENT TOGGLE LAUNCHER (Always reachable on Desktop; visible when closed on Mobile)
           ============================================================ */}
        <motion.button
          type="button"
          onClick={handleToggle}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.96 }}
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Close Nani AI Assistant' : 'Open Nani AI Assistant'}
          className={`pointer-events-auto group relative items-center gap-2.5 rounded-full border border-white/25 bg-gradient-to-tr from-[#B8062B] via-[#E50D3A] to-[#F22952] px-4 py-3 text-white shadow-[0_14px_34px_rgba(242,13,58,0.38)] transition-shadow hover:shadow-[0_18px_42px_rgba(242,13,58,0.5)] cursor-pointer ${
            isOpen ? 'hidden sm:flex' : 'flex'
          }`}
        >
          {!isOpen && (
            <span className="pointer-events-none absolute -inset-1 rounded-full bg-[#F20D3A]/25 animate-ping opacity-55" />
          )}

          <span className="relative flex h-6 w-6 items-center justify-center">
            {isOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <Stethoscope className="h-5 w-5" />
            )}
          </span>

          <span className="relative text-xs font-bold tracking-wide">
            {isOpen ? 'Close NANI' : 'Talk to NANI'}
          </span>

          {!isOpen && isSpeaking && (
            <span className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-400 animate-pulse" />
          )}
        </motion.button>

        {/* ============================================================
            MODAL 1: PRIVACY, AI PROVIDER & ZERO-COST ARCHITECTURE
           ============================================================ */}
        <AnimatePresence>
          {showPrivacyModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowPrivacyModal(false)}
              className="pointer-events-auto fixed inset-0 z-[1150] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 8 }}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-neutral-200 bg-white p-5 text-neutral-800 shadow-2xl dark:border-white/12 dark:bg-[#11141D] dark:text-neutral-100"
              >
                <div className="flex items-center justify-between border-b border-neutral-200 pb-3 dark:border-white/10">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-emerald-600" />
                    <h4 className="text-sm font-extrabold">
                      Privacy &amp; Architecture
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPrivacyModal(false)}
                    aria-label="Close privacy details"
                    className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3 py-4 text-xs leading-relaxed">
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-white/10 dark:bg-white/[0.04]">
                    <span className="mb-1 block font-bold text-neutral-900 dark:text-white">
                      Active Provider: {getFullProviderLabel()}
                    </span>
                    <p className="text-neutral-600 dark:text-neutral-300">
                      {effectiveProvider === 'groq'
                        ? 'Connected to Groq Cloud LPU acceleration with pre-transmission PII scrubbing.'
                        : effectiveProvider === 'gemini'
                          ? 'Connected to Google Gemini 1.5 Flash adapter with PII scrubbing prior to transmission.'
                          : effectiveProvider === 'ollama'
                            ? 'Connected to local Ollama runtime on-device.'
                            : modelStatus?.ollamaError
                              ? `Operating in Zero-Cost Local Guide mode (${modelStatus.ollamaError}).`
                              : 'Operating in Zero-Cost Local Guide mode on-device without remote API calls.'}
                    </p>
                  </div>

                  {/* External Cloud AI Consent Toggle */}
                  <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-900/60 dark:bg-rose-950/35">
                    <div className="flex-1">
                      <span className="block text-xs font-extrabold text-neutral-900 dark:text-white">
                        Allow External Cloud AI (Groq LPUs)
                      </span>
                      <p className="mt-0.5 text-[11px] leading-snug text-neutral-600 dark:text-neutral-300">
                        Enables Groq cloud inference when configured. Personal
                        identifiers are scrubbed before transmission.
                      </p>
                      <span className="mt-1 block text-[10px] font-semibold text-rose-700 dark:text-rose-400">
                        {allowExternalAi
                          ? 'Consent granted: Groq cloud eligible.'
                          : 'Disabled: Local/offline response rules only.'}
                      </span>
                    </div>
                    <label className="relative mt-1 inline-flex shrink-0 cursor-pointer items-center">
                      <input
                        type="checkbox"
                        checked={allowExternalAi}
                        onChange={(e) => handleToggleExternalAi(e.target.checked)}
                        className="peer sr-only"
                      />
                      <div className="h-5 w-9 rounded-full bg-neutral-300 after:absolute after:left-[2px] after:top-[2px] after:h-4 after:w-4 after:rounded-full after:border after:border-neutral-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-[#F20D3A] peer-checked:after:translate-x-full peer-checked:after:border-white dark:bg-neutral-700" />
                    </label>
                  </div>

                  <div>
                    <span className="mb-0.5 block font-bold">
                      Audio Privacy &amp; Voice Processing
                    </span>
                    <p className="text-neutral-600 dark:text-neutral-300">
                      Voice recognition and speech playback use your browser&apos;s
                      built-in Web Speech APIs cleanly on demand.
                    </p>
                  </div>

                  <div>
                    <span className="mb-0.5 block font-bold">
                      Emergency &amp; 112 Clarification
                    </span>
                    <p className="text-neutral-600 dark:text-neutral-300">
                      For acute emergencies, dial 112 directly or launch LifeLink
                      SOS. Chat guidance alone does not dispatch an ambulance.
                    </p>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPrivacyModal(false)}
                    className="rounded-xl bg-[#F20D3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#D00831] cursor-pointer"
                  >
                    Understood
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ============================================================
            MODAL 2: SPEECH CAPABILITIES & LIMITATIONS
           ============================================================ */}
        <AnimatePresence>
          {showSpeechInfoModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSpeechInfoModal(false)}
              className="pointer-events-auto fixed inset-0 z-[1150] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 8 }}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-neutral-200 bg-white p-5 text-neutral-800 shadow-2xl dark:border-white/12 dark:bg-[#11141D] dark:text-neutral-100"
              >
                <div className="flex items-center justify-between border-b border-neutral-200 pb-3 dark:border-white/10">
                  <div className="flex items-center gap-2">
                    <Volume2 className="h-5 w-5 text-[#F20D3A]" />
                    <h4 className="text-sm font-extrabold">
                      Speech Engine Capabilities
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSpeechInfoModal(false)}
                    aria-label="Close speech info"
                    className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3 py-4 text-xs leading-relaxed">
                  <div>
                    <span className="mb-0.5 block font-bold">
                      Speech-to-Text (Microphone)
                    </span>
                    <p className="text-neutral-600 dark:text-neutral-300">
                      Uses your browser&apos;s Web Speech API when supported (Chrome,
                      Edge, Safari) on localhost or HTTPS with microphone
                      permission.
                    </p>
                  </div>
                  <div>
                    <span className="mb-0.5 block font-bold">
                      Text-to-Speech Playback
                    </span>
                    <p className="text-neutral-600 dark:text-neutral-300">
                      Uses your operating system&apos;s installed voices via Web
                      Speech Synthesis and can be muted anytime from the header.
                    </p>
                  </div>
                  <div>
                    <span className="mb-0.5 block font-bold">
                      Acute Emergency Notice
                    </span>
                    <p className="text-neutral-600 dark:text-neutral-300">
                      Never wait for voice playback in an emergency — tap Open SOS
                      or call 112 immediately.
                    </p>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setShowSpeechInfoModal(false)}
                    className="rounded-xl bg-[#F20D3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#D00831] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};

export default NaniChat;
