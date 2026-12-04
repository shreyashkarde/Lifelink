import React, { useState, useEffect, useRef } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Database,
  Droplets,
  Eye,
  Globe,
  HeartPulse,
  KeyRound,
  Laptop,
  Lock,
  MapPin,
  Moon,
  Phone,
  QrCode,
  RefreshCw,
  Search,
  Server,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  Trash2,
  Users,
  Wifi,
  Wind,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useTheme, type ThemeMode } from '../../context/ThemeContext';
import { useSocket } from '../../context/SocketContext';
import { getBackendBaseUrl } from '../../config/apiConfig';
import { type SupportedLanguage } from '../../utils/localization';
import {
  formatClockWithPreference,
  getSettingsCopy,
  type NotificationPreferences,
  type TimeFormatPreference,
} from '../../utils/settingsI18n';

interface HospitalOption {
  id: string;
  name: string;
  city?: string | null;
  state?: string | null;
  address?: string | null;
  verificationState?: string | null;
  availableBeds?: number | null;
}

interface SessionItem {
  id: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

interface DiagnosticReport {
  state: 'IDLE' | 'TESTING' | 'COMPLETE';
  checkedAt: string | null;
  browserOnline: boolean;
  wsConnected: boolean;
  apiStatus: 'IDLE' | 'HEALTHY' | 'FAILED';
  apiHttpStatus?: number;
  apiLatencyMs?: number;
  apiError?: string;
  dbStatus: 'IDLE' | 'CONNECTED' | 'DEGRADED' | 'FAILED';
  dbType?: string;
  dbLatencyMs?: number;
  dbMessage?: string;
  appVersion?: string;
  environment?: string;
  uptimeSeconds?: number;
}

export interface PatientSettingsSectionProps {
  user: any;
  lang: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  timeFormat: TimeFormatPreference;
  onTimeFormatChange: (fmt: TimeFormatPreference) => void;
  notificationPrefs: NotificationPreferences;
  onNotificationPrefsChange: (prefs: NotificationPreferences) => void;
  apiFetch: (url: string, options?: any) => Promise<any>;
  preferredHospital: string;
  onSavePreferredHospital: (hospitalName: string) => Promise<boolean>;
  consentEmergencySharing: boolean;
  onToggleEmergencyConsent: (nextValue: boolean) => Promise<boolean>;
  emergencyAccessToken: string;
  contacts: any[];
  deletingProfile: boolean;
  onDeleteProfile: () => Promise<void>;
  onOpenMedicalId: () => void;
  onOpenAuditLogs: () => void;
  onNavigateTab: (tab: any) => void;
  unreadNotificationsCount: number;
  onNotificationsCleared?: () => void;
}

const SwitchToggle: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  label: string;
}> = ({ checked, disabled = false, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={onChange}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
      checked ? 'bg-teal-600 dark:bg-teal-500' : 'bg-slate-300 dark:bg-slate-700'
    }`}
  >
    <span
      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
        checked ? 'translate-x-6' : 'translate-x-1'
      }`}
    />
  </button>
);

export const PatientSettingsSection: React.FC<PatientSettingsSectionProps> = ({
  user,
  lang,
  onLanguageChange,
  timeFormat,
  onTimeFormatChange,
  notificationPrefs,
  onNotificationPrefsChange,
  apiFetch,
  preferredHospital,
  onSavePreferredHospital,
  consentEmergencySharing,
  onToggleEmergencyConsent,
  emergencyAccessToken,
  contacts,
  deletingProfile,
  onDeleteProfile,
  onOpenMedicalId,
  onOpenAuditLogs,
  onNavigateTab,
  unreadNotificationsCount,
  onNotificationsCleared,
}) => {
  const { mode, theme, setMode } = useTheme();
  const { connected: socketConnected } = useSocket();
  const copy = getSettingsCopy(lang);

  // Live IST clock preview updated each second when section is mounted
  const [nowClock, setNowClock] = useState(() => formatClockWithPreference(new Date(), timeFormat));
  useEffect(() => {
    setNowClock(formatClockWithPreference(new Date(), timeFormat));
    const interval = setInterval(() => {
      setNowClock(formatClockWithPreference(new Date(), timeFormat));
    }, 1000);
    return () => clearInterval(interval);
  }, [timeFormat]);

  // Notifications: mark all read & feedback
  const [markingRead, setMarkingRead] = useState(false);
  const [notifFeedback, setNotifFeedback] = useState('');

  // Privacy & Security: Change password state
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Privacy & Security: Active sessions
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [sessionStatus, setSessionStatus] = useState('');
  const [savingConsent, setSavingConsent] = useState(false);

  // Emergency Preferences: Real hospital search selector
  const [hospitalSearch, setHospitalSearch] = useState('');
  const [hospitalOptions, setHospitalOptions] = useState<HospitalOption[]>([]);
  const [loadingHospitals, setLoadingHospitals] = useState(false);
  const [hospitalOpen, setHospitalOpen] = useState(false);
  const [savingHospital, setSavingHospital] = useState(false);
  const [hospitalSavedMsg, setHospitalSavedMsg] = useState('');
  const hospitalRef = useRef<HTMLDivElement | null>(null);

  // Diagnostics: real live health & readiness check
  const [diagnostic, setDiagnostic] = useState<DiagnosticReport>({
    state: 'IDLE',
    checkedAt: null,
    browserOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    wsConnected: socketConnected,
    apiStatus: 'IDLE',
    dbStatus: 'IDLE',
  });

  // First-Aid expandable guideline panels
  const [expandedFirstAid, setExpandedFirstAid] = useState<'cardiac' | 'bleeding' | 'respiratory' | null>('cardiac');

  useEffect(() => {
    setDiagnostic((prev) => ({
      ...prev,
      wsConnected: socketConnected,
      browserOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    }));
  }, [socketConnected]);

  // Load real active sessions on mount
  const fetchActiveSessions = async () => {
    setLoadingSessions(true);
    try {
      const res = await apiFetch('/api/v1/auth/sessions');
      if (Array.isArray(res?.sessions)) {
        setSessions(res.sessions);
      }
    } catch {
      // Fail gracefully without fabricating sessions
      setSessions([]);
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    fetchActiveSessions();
  }, []);

  // Search real registered hospitals
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingHospitals(true);
      try {
        const searchQ = hospitalSearch.trim()
          ? `&search=${encodeURIComponent(hospitalSearch.trim())}`
          : '';
        const res = await apiFetch(`/api/v1/hospitals?limit=20${searchQ}`);
        if (cancelled) return;
        const rows = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
        setHospitalOptions(rows);
      } catch {
        if (!cancelled) setHospitalOptions([]);
      } finally {
        if (!cancelled) setLoadingHospitals(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [hospitalSearch, apiFetch]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (hospitalRef.current && !hospitalRef.current.contains(e.target as Node)) {
        setHospitalOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleToggleNotificationPref = (key: keyof NotificationPreferences) => {
    const next = { ...notificationPrefs, [key]: !notificationPrefs[key] };
    onNotificationPrefsChange(next);
  };

  const handleMarkAllNotificationsRead = async () => {
    setMarkingRead(true);
    setNotifFeedback('');
    try {
      await apiFetch('/api/v1/notifications/mark-all-read', { method: 'PUT' });
      onNotificationsCleared?.();
      setNotifFeedback(copy.notifications.markedReadDone);
      setTimeout(() => setNotifFeedback(''), 3500);
    } catch (err: any) {
      setNotifFeedback(err?.message || 'Failed to update notifications');
    } finally {
      setMarkingRead(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);
    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: 'error', msg: 'New password and confirmation do not match.' });
      return;
    }
    setSavingPassword(true);
    try {
      const res = await apiFetch('/api/v1/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      setPasswordStatus({ type: 'success', msg: res?.message || 'Password updated successfully.' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      fetchActiveSessions();
    } catch (err: any) {
      setPasswordStatus({ type: 'error', msg: err?.message || 'Failed to change password.' });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setRevokingSessions(true);
    setSessionStatus('');
    try {
      const res = await apiFetch('/api/v1/auth/sessions/revoke-others', {
        method: 'POST',
      });
      setSessionStatus(res?.message || 'Other sessions signed out.');
      await fetchActiveSessions();
      setTimeout(() => setSessionStatus(''), 4000);
    } catch (err: any) {
      setSessionStatus(err?.message || 'Unable to revoke sessions.');
    } finally {
      setRevokingSessions(false);
    }
  };

  const handleConsentChange = async () => {
    setSavingConsent(true);
    try {
      await onToggleEmergencyConsent(!consentEmergencySharing);
    } finally {
      setSavingConsent(false);
    }
  };

  const handleSelectHospital = async (name: string) => {
    setHospitalOpen(false);
    setHospitalSearch('');
    setSavingHospital(true);
    setHospitalSavedMsg('');
    try {
      const ok = await onSavePreferredHospital(name);
      if (ok) {
        setHospitalSavedMsg(copy.emergency.hospitalSaved);
        setTimeout(() => setHospitalSavedMsg(''), 3500);
      }
    } finally {
      setSavingHospital(false);
    }
  };

  const runLiveDiagnostics = async () => {
    const baseUrl = getBackendBaseUrl();
    const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

    setDiagnostic({
      state: 'TESTING',
      checkedAt: null,
      browserOnline,
      wsConnected: socketConnected,
      apiStatus: 'IDLE',
      dbStatus: 'IDLE',
    });

    let apiStatus: DiagnosticReport['apiStatus'] = 'FAILED';
    let apiHttpStatus: number | undefined;
    let apiLatencyMs: number | undefined;
    let apiError: string | undefined;
    let appVersion: string | undefined;
    let environment: string | undefined;
    let uptimeSeconds: number | undefined;

    let dbStatus: DiagnosticReport['dbStatus'] = 'FAILED';
    let dbType: string | undefined;
    let dbLatencyMs: number | undefined;
    let dbMessage: string | undefined;

    // 1. Live /api/v1/health check with real performance.now() timing
    try {
      const t0 = performance.now();
      const healthRes = await fetch(`${baseUrl}/api/v1/health`, {
        method: 'GET',
        cache: 'no-store',
      });
      apiLatencyMs = Math.max(1, Math.round(performance.now() - t0));
      apiHttpStatus = healthRes.status;
      if (healthRes.ok) {
        const healthData = await healthRes.json();
        apiStatus = 'HEALTHY';
        appVersion = healthData?.version;
        environment = healthData?.environment;
        uptimeSeconds = healthData?.uptimeSeconds;
      } else {
        apiStatus = 'FAILED';
        apiError = `HTTP ${healthRes.status}`;
      }
    } catch (err: any) {
      apiStatus = 'FAILED';
      apiError = err?.message || 'Network request failed';
    }

    // 2. Live /api/v1/health/ready database check
    try {
      const readyRes = await fetch(`${baseUrl}/api/v1/health/ready`, {
        method: 'GET',
        cache: 'no-store',
      });
      const readyData = await readyRes.json();
      if (readyData?.database?.status === 'connected') {
        dbStatus = 'CONNECTED';
        dbType = readyData.database.type;
        dbLatencyMs = readyData.database.latencyMs;
        dbMessage = readyData.database.message;
      } else {
        dbStatus = 'DEGRADED';
        dbMessage = readyData?.database?.message || `HTTP ${readyRes.status}`;
      }
    } catch (err: any) {
      dbStatus = 'FAILED';
      dbMessage = err?.message || 'Database check unreachable';
    }

    setDiagnostic({
      state: 'COMPLETE',
      checkedAt: new Date().toISOString(),
      browserOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      wsConnected: socketConnected,
      apiStatus,
      apiHttpStatus,
      apiLatencyMs,
      apiError,
      dbStatus,
      dbType,
      dbLatencyMs,
      dbMessage,
      appVersion,
      environment,
      uptimeSeconds,
    });
  };

  const verifiedContactsCount = contacts.filter((c) => c.isVerified).length;

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-[1280px] mx-auto w-full space-y-6 transition-colors duration-200">
        {/* Compact Swiss Editorial Page Header */}
        <header className="pb-5 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200/70 dark:border-teal-800/60 flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
                {copy.header.title}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                {copy.header.subtitle}
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 self-start sm:self-center shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
            <span>{copy.header.activeSynced}</span>
          </div>
        </header>

        {/* Balanced 2-Column Responsive Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN (7/12): General, Notifications, Privacy & Security, Emergency Preferences */}
          <div className="lg:col-span-7 space-y-6 min-w-0">
            {/* A. General Settings */}
            <section className="bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-6 transition-colors duration-200">
              <div className="flex items-start gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-teal-600 dark:text-teal-400">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {copy.categories.generalTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {copy.categories.generalSubtitle}
                  </p>
                </div>
              </div>

              {/* 1. Appearance & Theme */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {copy.general.appearanceLabel}
                    </span>
                    {mode === 'system' && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {copy.general.followingOs}: {theme === 'dark' ? copy.general.dark : copy.general.light}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                    {copy.general.appearanceDesc}
                  </p>
                </div>

                <div
                  role="radiogroup"
                  aria-label={copy.general.appearanceLabel}
                  className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 shrink-0 self-start sm:self-center"
                >
                  {(
                    [
                      { id: 'light' as ThemeMode, label: copy.general.light, Icon: Sun },
                      { id: 'dark' as ThemeMode, label: copy.general.dark, Icon: Moon },
                      { id: 'system' as ThemeMode, label: copy.general.system, Icon: Laptop },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const selected = mode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setMode(id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          selected
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <Icon className={`w-3.5 h-3.5 ${selected ? 'text-teal-600 dark:text-teal-400' : ''}`} />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Language Preferences */}
              <div className="pt-5 border-t border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    {copy.general.languageLabel}
                  </span>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                    {copy.general.languageDesc}
                  </p>
                </div>

                <div
                  role="radiogroup"
                  aria-label={copy.general.languageLabel}
                  className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 shrink-0 self-start sm:self-center"
                >
                  {(
                    [
                      { code: 'en' as SupportedLanguage, label: 'English' },
                      { code: 'hi' as SupportedLanguage, label: 'हिन्दी' },
                      { code: 'mr' as SupportedLanguage, label: 'मराठी' },
                    ] as const
                  ).map((item) => {
                    const active = lang === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onLanguageChange(item.code)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          active
                            ? 'bg-teal-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Regional Preferences */}
              <div className="pt-5 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      {copy.general.clockFormatLabel}
                    </span>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {copy.general.regionalDesc}
                    </p>
                  </div>

                  <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 shrink-0 self-start sm:self-center">
                    {(
                      [
                        { id: '12h' as TimeFormatPreference, label: copy.general.clock12 },
                        { id: '24h' as TimeFormatPreference, label: copy.general.clock24 },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onTimeFormatChange(opt.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          timeFormat === opt.id
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                      {copy.general.timezoneLabel}
                    </span>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Asia/Kolkata (IST)
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                      {copy.general.regionalStandardLabel}
                    </span>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {copy.general.regionalStandardValue}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                      {copy.general.liveClockLabel}
                    </span>
                    <span className="text-xs font-mono font-semibold text-teal-600 dark:text-teal-400">
                      {nowClock}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* B. Notifications Settings */}
            <section className="bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5 transition-colors duration-200">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-teal-600 dark:text-teal-400">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {copy.categories.notificationsTitle}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {copy.categories.notificationsSubtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 font-mono">
                    {unreadNotificationsCount} {copy.notifications.unreadBadge}
                  </span>
                  <button
                    type="button"
                    onClick={handleMarkAllNotificationsRead}
                    disabled={markingRead || unreadNotificationsCount === 0}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45"
                  >
                    {markingRead ? copy.notifications.markingRead : copy.notifications.markAllRead}
                  </button>
                </div>
              </div>

              {notifFeedback && (
                <div className="px-3.5 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-xs font-medium text-teal-700 dark:text-teal-300 flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{notifFeedback}</span>
                </div>
              )}

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(
                  [
                    {
                      key: 'emergencyAlerts' as const,
                      title: copy.notifications.emergencyAlerts,
                      desc: copy.notifications.emergencyAlertsDesc,
                    },
                    {
                      key: 'appointmentNotifications' as const,
                      title: copy.notifications.appointments,
                      desc: copy.notifications.appointmentsDesc,
                    },
                    {
                      key: 'ambulanceStatusUpdates' as const,
                      title: copy.notifications.ambulanceUpdates,
                      desc: copy.notifications.ambulanceUpdatesDesc,
                    },
                    {
                      key: 'systemNotifications' as const,
                      title: copy.notifications.systemUpdates,
                      desc: copy.notifications.systemUpdatesDesc,
                    },
                  ] as const
                ).map((item) => (
                  <div key={item.key} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                    <div className="space-y-0.5 pr-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {item.desc}
                      </p>
                    </div>
                    <SwitchToggle
                      checked={notificationPrefs[item.key]}
                      onChange={() => handleToggleNotificationPref(item.key)}
                      label={item.title}
                    />
                  </div>
                ))}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>{copy.notifications.savedLocally}</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('NOTIFICATIONS')}
                  className="font-semibold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  {copy.notifications.openCenter} →
                </button>
              </div>
            </section>

            {/* C. Privacy & Security */}
            <section className="bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5 transition-colors duration-200">
              <div className="flex items-start gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-teal-600 dark:text-teal-400">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {copy.categories.privacyTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {copy.categories.privacySubtitle}
                  </p>
                </div>
              </div>

              {/* Account verification status + Change Password toggle */}
              <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 block">
                      {copy.privacy.accountSecurity}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                          user?.isEmailVerified
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {user?.isEmailVerified ? copy.privacy.emailVerified : copy.privacy.emailRegistered}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                          user?.isPhoneVerified
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                        }`}
                      >
                        {user?.isPhoneVerified ? copy.privacy.phoneVerified : copy.privacy.phoneUnverified}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowPasswordForm((prev) => !prev);
                      setPasswordStatus(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>{copy.privacy.changePassword}</span>
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {showPasswordForm && (
                    <motion.form
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      onSubmit={handleChangePassword}
                      className="overflow-hidden pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="password"
                          required
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder={copy.privacy.currentPassword}
                          className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                        />
                        <input
                          type="password"
                          required
                          minLength={12}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder={copy.privacy.newPassword}
                          className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                        />
                        <input
                          type="password"
                          required
                          minLength={12}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder={copy.privacy.confirmPassword}
                          className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                        />
                      </div>

                      {passwordStatus && (
                        <p
                          className={`text-xs font-medium ${
                            passwordStatus.type === 'success'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {passwordStatus.msg}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {copy.privacy.passwordHint}
                        </span>
                        <button
                          type="submit"
                          disabled={savingPassword}
                          className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {savingPassword ? copy.privacy.updatingPassword : copy.privacy.updatePasswordBtn}
                        </button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>
              </div>

              {/* Active Sessions */}
              <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {copy.privacy.activeSessions} ({sessions.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleRevokeOtherSessions}
                    disabled={revokingSessions || sessions.length <= 1}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-45"
                  >
                    {revokingSessions ? copy.privacy.signingOutOthers : copy.privacy.signOutOthers}
                  </button>
                </div>

                {sessionStatus && (
                  <p className="text-xs font-medium text-teal-600 dark:text-teal-400">{sessionStatus}</p>
                )}

                {loadingSessions ? (
                  <p className="text-xs text-slate-400">{copy.privacy.loadingSessions}</p>
                ) : sessions.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{copy.privacy.noOtherSessions}</p>
                ) : (
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {sessions.map((sess) => (
                      <div
                        key={sess.id}
                        className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {copy.privacy.activeSessionLabel} · {sess.id.slice(0, 8)}
                            </span>
                            {sess.isCurrent && (
                              <span className="px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-[10px] font-bold">
                                {copy.privacy.currentSessionBadge}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {copy.privacy.expiresLabel}: {formatClockWithPreference(sess.expiresAt, timeFormat)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Privacy Preferences & DPDP Data Controls */}
              <div className="pt-2 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-0.5 pr-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {copy.privacy.emergencyConsent}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {copy.privacy.emergencyConsentDesc}
                    </p>
                  </div>
                  <SwitchToggle
                    checked={consentEmergencySharing}
                    disabled={savingConsent}
                    onChange={handleConsentChange}
                    label={copy.privacy.emergencyConsent}
                  />
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenAuditLogs}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>{copy.privacy.viewAccessHistory}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onDeleteProfile}
                    disabled={deletingProfile}
                    className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 hover:bg-rose-100 dark:hover:bg-rose-950/40 text-xs font-semibold text-rose-700 dark:text-rose-400 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{deletingProfile ? copy.privacy.erasingProfile : copy.privacy.eraseProfile}</span>
                  </button>
                </div>
              </div>
            </section>

            {/* D. Emergency Preferences */}
            <section className="bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5 transition-colors duration-200">
              <div className="flex items-start gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-teal-600 dark:text-teal-400">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {copy.categories.emergencyTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {copy.categories.emergencySubtitle}
                  </p>
                </div>
              </div>

              {/* Preferred Emergency Hospital (real API selector) */}
              <div ref={hospitalRef} className="space-y-2 relative">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {copy.emergency.preferredHospital}
                  </label>
                  {savingHospital && (
                    <span className="text-xs text-teal-600 dark:text-teal-400 font-medium">
                      {copy.emergency.savingHospital}
                    </span>
                  )}
                  {hospitalSavedMsg && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                      {hospitalSavedMsg}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {copy.emergency.preferredHospitalDesc}
                </p>

                <div className="flex items-center gap-2 pt-1">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={hospitalOpen ? hospitalSearch : preferredHospital}
                      onFocus={() => {
                        setHospitalOpen(true);
                        setHospitalSearch('');
                      }}
                      onChange={(e) => {
                        setHospitalOpen(true);
                        setHospitalSearch(e.target.value);
                      }}
                      placeholder={copy.emergency.searchHospitalPlaceholder}
                      className="h-10 w-full pl-10 pr-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                    />
                  </div>
                  {preferredHospital && (
                    <button
                      type="button"
                      onClick={() => handleSelectHospital('')}
                      disabled={savingHospital}
                      className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 transition-colors cursor-pointer"
                    >
                      {copy.emergency.clearHospital}
                    </button>
                  )}
                </div>

                {hospitalOpen && (
                  <div className="mt-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 z-20 relative">
                    {loadingHospitals ? (
                      <div className="p-3 text-xs text-slate-400 text-center">Loading hospitals...</div>
                    ) : hospitalOptions.length === 0 ? (
                      <div className="p-3 text-xs text-slate-400 text-center">{copy.emergency.noHospitalsFound}</div>
                    ) : (
                      hospitalOptions.map((hosp) => (
                        <button
                          key={hosp.id}
                          type="button"
                          onClick={() => handleSelectHospital(hosp.name)}
                          className={`w-full px-3.5 py-2.5 text-left flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                            preferredHospital === hosp.name
                              ? 'bg-teal-50/80 dark:bg-teal-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-900'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {hosp.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 shrink-0" />
                              {[hosp.address, hosp.city, hosp.state].filter(Boolean).join(', ')}
                            </p>
                          </div>
                          {typeof hosp.availableBeds === 'number' && (
                            <span className="text-[11px] font-mono text-slate-500 shrink-0">
                              {hosp.availableBeds} beds
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Emergency Contacts & Medical ID summary cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      <Users className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <span>{copy.emergency.contactsSummary}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      <strong className="text-slate-800 dark:text-slate-200 font-mono">{contacts.length}</strong> {copy.emergency.contactsSavedOf3} ·{' '}
                      <strong className="text-slate-800 dark:text-slate-200 font-mono">{verifiedContactsCount}</strong> {copy.emergency.phoneVerifiedCount}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('PROFILE')}
                    className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline self-start cursor-pointer"
                  >
                    {copy.emergency.manageContactsBtn} →
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      <QrCode className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <span>{copy.emergency.medicalIdStatus}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {emergencyAccessToken
                        ? consentEmergencySharing
                          ? copy.emergency.sharingActive
                          : copy.emergency.sharingPaused
                        : copy.emergency.idNotGenerated}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenMedicalId}
                    className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline self-start cursor-pointer"
                  >
                    {copy.emergency.openMedicalId} →
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN (5/12, Sticky on Desktop): System Diagnostics + First-Aid Emergency Guidelines */}
          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-6 min-w-0">
            {/* E. System Diagnostics (Strictly live telemetry, zero fake latency) */}
            <section className="bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5 transition-colors duration-200">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-teal-600 dark:text-teal-400">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {copy.categories.diagnosticsTitle}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {copy.categories.diagnosticsSubtitle}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={runLiveDiagnostics}
                  disabled={diagnostic.state === 'TESTING'}
                  className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${diagnostic.state === 'TESTING' ? 'animate-spin' : ''}`} />
                  <span>{diagnostic.state === 'TESTING' ? copy.diagnostics.runningTest : copy.diagnostics.runTest}</span>
                </button>

                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  {diagnostic.checkedAt
                    ? `${copy.diagnostics.lastChecked}: ${formatClockWithPreference(diagnostic.checkedAt, timeFormat)}`
                    : copy.diagnostics.neverTested}
                </span>
              </div>

              <div className="space-y-2.5">
                {/* 1. Connection & Socket */}
                <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Wifi className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {copy.diagnostics.connectionStatus}
                    </span>
                  </div>
                  <div className="text-right text-xs font-mono">
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold ${
                        diagnostic.browserOnline && diagnostic.wsConnected
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          diagnostic.browserOnline && diagnostic.wsConnected ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                      {diagnostic.browserOnline ? copy.diagnostics.browserOnline : copy.diagnostics.browserOffline} ·{' '}
                      {diagnostic.wsConnected ? copy.diagnostics.websocketConnected : copy.diagnostics.websocketDisconnected}
                    </span>
                  </div>
                </div>

                {/* 2. API Connectivity */}
                <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Server className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {copy.diagnostics.apiConnectivity}
                    </span>
                  </div>
                  <div className="text-right text-xs font-mono">
                    {diagnostic.apiStatus === 'IDLE' ? (
                      <span className="text-slate-400">{copy.diagnostics.notCheckedYet}</span>
                    ) : diagnostic.apiStatus === 'HEALTHY' ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        {copy.diagnostics.statusHealthy} · HTTP {diagnostic.apiHttpStatus} · {diagnostic.apiLatencyMs} ms
                      </span>
                    ) : (
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">
                        {copy.diagnostics.statusFailed} ({diagnostic.apiError || 'Error'})
                      </span>
                    )}
                  </div>
                </div>

                {/* 3. Database Connectivity */}
                <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Database className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {copy.diagnostics.databaseConnectivity}
                    </span>
                  </div>
                  <div className="text-right text-xs font-mono">
                    {diagnostic.dbStatus === 'IDLE' ? (
                      <span className="text-slate-400">{copy.diagnostics.notCheckedYet}</span>
                    ) : diagnostic.dbStatus === 'CONNECTED' ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        {copy.diagnostics.statusHealthy} ({diagnostic.dbType || 'DB'}
                        {typeof diagnostic.dbLatencyMs === 'number' ? ` · ${diagnostic.dbLatencyMs} ms` : ''})
                      </span>
                    ) : (
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">
                        {diagnostic.dbStatus === 'DEGRADED' ? copy.diagnostics.statusDegraded : copy.diagnostics.statusFailed}
                      </span>
                    )}
                  </div>
                </div>

                {/* 4. Application Build / Version */}
                <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {copy.diagnostics.appVersion}
                  </span>
                  <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
                    {diagnostic.appVersion
                      ? `v${diagnostic.appVersion}${diagnostic.environment ? ` (${diagnostic.environment})` : ''}${
                          typeof diagnostic.uptimeSeconds === 'number'
                            ? ` · ${copy.diagnostics.uptimeLabel}: ${Math.floor(diagnostic.uptimeSeconds)}s`
                            : ''
                        }`
                      : copy.diagnostics.notCheckedYet}
                  </span>
                </div>
              </div>
            </section>

            {/* F. First-Aid Emergency Guidelines */}
            <section className="bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4 transition-colors duration-200">
              <div className="pb-3 border-b border-slate-100 dark:border-slate-800/80">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {copy.categories.firstAidTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {copy.categories.firstAidSubtitle}
                </p>
              </div>

              {/* Emergency Disclaimer + Direct 112 / SOS Links */}
              <div className="p-3.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/70 dark:border-rose-900/50 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-rose-700 dark:text-rose-300">
                      {copy.firstAid.disclaimerTitle}
                    </p>
                    <p className="text-[11px] text-rose-800/80 dark:text-rose-200/80 leading-relaxed">
                      {copy.firstAid.disclaimerBody}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pl-6">
                  <a
                    href="tel:112"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{copy.firstAid.call112}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('SOS')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>{copy.firstAid.openSos}</span>
                  </button>
                </div>
              </div>

              {/* Compact Expandable Protocol Cards */}
              <div className="space-y-2.5">
                {copy.firstAid.protocols.map((item) => {
                  const isOpen = expandedFirstAid === item.id;
                  const Icon =
                    item.id === 'cardiac'
                      ? HeartPulse
                      : item.id === 'bleeding'
                      ? Droplets
                      : Wind;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 overflow-hidden transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedFirstAid(isOpen ? null : item.id)}
                        aria-expanded={isOpen}
                        className="w-full p-3.5 text-left flex items-start justify-between gap-3 hover:bg-slate-100/70 dark:hover:bg-slate-900/60 transition-colors cursor-pointer"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </h3>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                              {item.summary}
                            </p>
                          </div>
                        </div>

                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 shrink-0 mt-1 transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden"
                          >
                            <ol className="px-4 pb-3.5 pt-2 border-t border-slate-200/60 dark:border-slate-800/80 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 list-decimal list-inside">
                              {item.steps.map((step, stepIdx) => (
                                <li key={stepIdx} className="leading-relaxed">
                                  {step}
                                </li>
                              ))}
                            </ol>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      </div>
    </MotionConfig>
  );
};
