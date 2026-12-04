import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ambulance,
  ArrowUpRight,
  BedDouble,
  Bell,
  BellOff,
  CalendarCheck,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  LockKeyhole,
  PhoneCall,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { TimeFormatPreference } from '../../utils/settingsI18n';

export interface PersistedNotification {
  id: string;
  recipientId: string;
  recipientRole: string;
  title: string;
  message: string;
  type: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL' | string;
  channel: string;
  status: string;
  isRead: boolean;
  readAt?: string | null;
  eventSource?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  data?: Record<string, any> | null;
  createdAt: string;
}

interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface PatientNotificationsSectionProps {
  apiFetch: (endpoint: string, options?: RequestInit) => Promise<any>;
  timeFormat: TimeFormatPreference;
  unreadNotificationsCount: number;
  onUnreadCountChange: (count: number) => void;
  onNavigateTab: (tab: string) => void;
  socketConnected?: boolean;
  lastNotificationSignal?: number;
}

type FilterTab = 'ALL' | 'UNREAD' | 'READ';

interface CategoryVisual {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconContainerClass: string;
  badgeClass: string;
  targetTab?: string;
  actionLabel?: string;
}

function getNotificationVisual(notif: PersistedNotification): CategoryVisual {
  const type = (notif.type || '').toUpperCase();
  const entityType = (notif.entityType || '').toUpperCase();

  // 1. Emergency Lifecycle Types
  if (type === 'EMERGENCY_CREATED') {
    return {
      label: 'Emergency Created',
      icon: ShieldAlert,
      iconContainerClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
      badgeClass: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60',
      targetTab: 'SOS',
      actionLabel: 'Open Emergency SOS',
    };
  }

  if (type === 'DRIVER_ASSIGNED') {
    return {
      label: 'Driver Assigned',
      icon: Ambulance,
      iconContainerClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
      badgeClass: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60',
      targetTab: 'SOS',
      actionLabel: 'Track Ambulance',
    };
  }

  if (type === 'DRIVER_ARRIVING') {
    return {
      label: 'Driver Arriving',
      icon: Ambulance,
      iconContainerClass: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20',
      badgeClass: 'bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300 border border-orange-200/80 dark:border-orange-800/60',
      targetTab: 'SOS',
      actionLabel: 'View Live ETA',
    };
  }

  if (type === 'PATIENT_PICKED_UP') {
    return {
      label: 'Patient Picked Up',
      icon: Ambulance,
      iconContainerClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
      badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60',
      targetTab: 'SOS',
      actionLabel: 'Track Transit',
    };
  }

  if (type === 'HOSPITAL_NOTIFIED') {
    return {
      label: 'Hospital Notified',
      icon: BedDouble,
      iconContainerClass: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20',
      badgeClass: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/60',
      targetTab: 'HOSPITAL_BEDS',
      actionLabel: 'View Hospital',
    };
  }

  if (type === 'HOSPITAL_ACKNOWLEDGED') {
    return {
      label: 'Hospital Acknowledged',
      icon: BedDouble,
      iconContainerClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
      badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60',
      targetTab: 'HOSPITAL_BEDS',
      actionLabel: 'ER Trauma Bay Ready',
    };
  }

  if (type === 'EMERGENCY_COMPLETED') {
    return {
      label: 'Emergency Completed',
      icon: CheckCheck,
      iconContainerClass: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20',
      badgeClass: 'bg-slate-50 text-slate-700 dark:bg-slate-900/60 dark:text-slate-300 border border-slate-200 dark:border-slate-800',
      targetTab: 'HISTORY',
      actionLabel: 'View Trip History',
    };
  }

  if (type.includes('DISPATCH') || type.includes('SOS') || entityType === 'EMERGENCY_REQUEST') {
    return {
      label: 'Emergency Dispatch',
      icon: type.includes('DISPATCH') ? Ambulance : ShieldAlert,
      iconContainerClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
      badgeClass: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60',
      targetTab: 'SOS',
      actionLabel: 'Open Emergency SOS',
    };
  }

  // 2. Appointment Lifecycle Types
  if (type === 'APPOINTMENT_BOOKED' || type === 'APPOINTMENT_CONFIRMED') {
    return {
      label: 'Appointment Booked',
      icon: CalendarCheck,
      iconContainerClass: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20',
      badgeClass: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60',
      targetTab: 'APPOINTMENTS',
      actionLabel: 'View Appointment',
    };
  }

  if (type === 'APPOINTMENT_UPDATED' || type.includes('RESCHEDULED') || type.includes('CANCELLED')) {
    return {
      label: 'Appointment Updated',
      icon: CalendarCheck,
      iconContainerClass: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20',
      badgeClass: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60',
      targetTab: 'APPOINTMENTS',
      actionLabel: 'Review Update',
    };
  }

  if (type.includes('APPOINTMENT') || entityType === 'APPOINTMENT') {
    return {
      label: 'Appointment',
      icon: CalendarCheck,
      iconContainerClass: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20',
      badgeClass: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60',
      targetTab: 'APPOINTMENTS',
      actionLabel: 'View Appointments',
    };
  }

  // 3. Verification Types
  if (type === 'DRIVER_VERIFICATION_UPDATED' || type.includes('DRIVER_VERIF')) {
    return {
      label: 'Driver Verification',
      icon: LockKeyhole,
      iconContainerClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
      badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60',
      targetTab: 'PROFILE',
      actionLabel: 'Review Credentials',
    };
  }

  if (type === 'HOSPITAL_VERIFICATION_UPDATED' || type.includes('ORGANIZATION_APPROVAL')) {
    return {
      label: 'Hospital Verification',
      icon: BedDouble,
      iconContainerClass: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20',
      badgeClass: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/60',
      targetTab: 'SETTINGS',
      actionLabel: 'Review Verification',
    };
  }

  // 4. Important Account Alerts
  if (type === 'ACCOUNT_ALERT' || type.includes('SECURITY') || type.includes('PASSWORD') || type.includes('SESSION')) {
    return {
      label: 'Account Alert',
      icon: ShieldAlert,
      iconContainerClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
      badgeClass: 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800',
      targetTab: 'SETTINGS',
      actionLabel: 'Security Settings',
    };
  }

  if (type.includes('MEDICAL_ID') || entityType === 'EMERGENCY_PROFILE') {
    return {
      label: 'Medical ID Access',
      icon: QrCode,
      iconContainerClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
      badgeClass: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60',
      targetTab: 'PROFILE',
      actionLabel: 'Review Medical ID',
    };
  }

  return {
    label: 'Account Update',
    icon: Bell,
    iconContainerClass: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
  };
}

function formatNotificationTimestamp(isoDate: string, timeFormat: TimeFormatPreference): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 'Timestamp unavailable';

  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  const timeStr = date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: timeFormat === '12h',
  });

  if (sameDay) return `Today, ${timeStr}`;
  if (isYesterday) return `Yesterday, ${timeStr}`;

  const dateStr = date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
  return `${dateStr}, ${timeStr}`;
}

export const PatientNotificationsSection: React.FC<PatientNotificationsSectionProps> = ({
  apiFetch,
  timeFormat,
  unreadNotificationsCount,
  onUnreadCountChange,
  onNavigateTab,
  socketConnected = false,
  lastNotificationSignal = 0,
}) => {
  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [page, setPage] = useState(1);
  const [notifications, setNotifications] = useState<PersistedNotification[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(
    async (opts?: { silent?: boolean; targetPage?: number; targetFilter?: FilterTab }) => {
      const activeFilter = opts?.targetFilter ?? filter;
      const activePage = opts?.targetPage ?? page;

      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const params = new URLSearchParams();
        if (activeFilter === 'UNREAD') {
          params.set('unreadOnly', 'true');
          params.set('page', String(activePage));
          params.set('limit', '20');
        } else if (activeFilter === 'READ') {
          params.set('page', '1');
          params.set('limit', '50');
        } else {
          params.set('page', String(activePage));
          params.set('limit', '20');
        }

        const res = await apiFetch(`/api/v1/notifications?${params.toString()}`);
        const rawList: PersistedNotification[] = Array.isArray(res?.data?.notifications)
          ? res.data.notifications
          : [];
        const serverUnread =
          typeof res?.data?.unreadCount === 'number' ? res.data.unreadCount : unreadNotificationsCount;
        const serverPagination: PaginationMeta = res?.data?.pagination || {
          total: rawList.length,
          page: activePage,
          limit: 20,
          totalPages: 1,
        };

        const filteredList = activeFilter === 'READ' ? rawList.filter((n) => n.isRead) : rawList;
        setNotifications(filteredList);
        setPagination(
          activeFilter === 'READ'
            ? { total: filteredList.length, page: 1, limit: 50, totalPages: 1 }
            : serverPagination
        );
        onUnreadCountChange(serverUnread);
      } catch (err: any) {
        setError(err?.message || 'Unable to load notifications right now.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiFetch, filter, page, onUnreadCountChange, unreadNotificationsCount]
  );

  useEffect(() => {
    loadNotifications();
  }, [filter, page, lastNotificationSignal]);

  const handleFilterChange = (nextFilter: FilterTab) => {
    setActionError(null);
    setPage(1);
    setFilter(nextFilter);
  };

  const handleMarkAsRead = async (notif: PersistedNotification) => {
    if (notif.isRead || busyIds[notif.id]) return;
    setActionError(null);
    setBusyIds((prev) => ({ ...prev, [notif.id]: true }));
    try {
      const res = await apiFetch(`/api/v1/notifications/${notif.id}/read`, { method: 'PUT' });
      const updated = res?.data?.notification;
      setNotifications((prev) => {
        if (filter === 'UNREAD') {
          return prev.filter((item) => item.id !== notif.id);
        }
        return prev.map((item) =>
          item.id === notif.id
            ? { ...item, isRead: true, readAt: updated?.readAt || new Date().toISOString() }
            : item
        );
      });
      onUnreadCountChange(Math.max(0, unreadNotificationsCount - 1));
    } catch (err: any) {
      setActionError(err?.message || 'Could not mark notification as read.');
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[notif.id];
        return next;
      });
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadNotificationsCount === 0 || markingAll) return;
    setActionError(null);
    setMarkingAll(true);
    try {
      await apiFetch('/api/v1/notifications/mark-all-read', { method: 'PUT' });
      const nowIso = new Date().toISOString();
      setNotifications((prev) => {
        if (filter === 'UNREAD') return [];
        return prev.map((item) => ({ ...item, isRead: true, readAt: item.readAt || nowIso }));
      });
      onUnreadCountChange(0);
    } catch (err: any) {
      setActionError(err?.message || 'Could not mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDeleteNotification = async (notif: PersistedNotification) => {
    if (busyIds[notif.id]) return;
    setActionError(null);
    setBusyIds((prev) => ({ ...prev, [notif.id]: true }));
    try {
      await apiFetch(`/api/v1/notifications/${notif.id}`, { method: 'DELETE' });
      setNotifications((prev) => prev.filter((item) => item.id !== notif.id));
      if (!notif.isRead) {
        onUnreadCountChange(Math.max(0, unreadNotificationsCount - 1));
      }
      setPagination((prev) => ({
        ...prev,
        total: Math.max(0, prev.total - 1),
      }));
    } catch (err: any) {
      setActionError(err?.message || 'Could not delete notification.');
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[notif.id];
        return next;
      });
    }
  };

  const handleOpenDestination = async (notif: PersistedNotification, targetTab: string) => {
    if (!notif.isRead) {
      await handleMarkAsRead(notif);
    }
    onNavigateTab(targetTab);
  };

  const emptyStateCopy = useMemo(() => {
    if (filter === 'UNREAD') {
      return {
        title: "You're all caught up",
        description:
          'There are no unread notifications waiting for your attention. New updates will appear here as activity occurs.',
      };
    }
    if (filter === 'READ') {
      return {
        title: 'No read notifications',
        description:
          'Notifications you mark as read will remain organized here for your reference until dismissed.',
      };
    }
    return {
      title: "You're all caught up",
      description:
        "You don't have any notifications yet. Updates about your emergency requests, appointments, hospital activity and account security will appear here when relevant.",
    };
  }, [filter]);

  return (
    <div className="max-w-[1280px] mx-auto w-full space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
              Activity Feed
            </span>
            {socketConnected && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[11px] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Live Sync
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-slate-900 dark:text-white">
            Notifications
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Important updates about your healthcare activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadNotifications({ silent: true })}
            disabled={loading || refreshing}
            aria-label="Refresh notifications"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={unreadNotificationsCount === 0 || markingAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>{markingAll ? 'Marking...' : 'Mark all as read'}</span>
          </button>
        </div>
      </header>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter notifications"
          className="inline-flex items-center p-1 rounded-xl bg-slate-100/90 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 w-fit"
        >
          {(
            [
              { id: 'ALL', label: 'All' },
              { id: 'UNREAD', label: 'Unread' },
              { id: 'READ', label: 'Read' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => handleFilterChange(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                {tab.id === 'UNREAD' && unreadNotificationsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums bg-rose-500 text-white">
                    {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {unreadNotificationsCount === 0
            ? 'No unread notifications'
            : `${unreadNotificationsCount} unread notification${unreadNotificationsCount === 1 ? '' : 's'}`}
        </p>
      </div>

      {/* Inline Action Error */}
      {actionError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="underline hover:no-underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Content States */}
      {loading ? (
        <div className="space-y-3" aria-label="Loading notifications">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 animate-pulse flex items-start gap-4"
            >
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0" />
              <div className="flex-1 space-y-2.5">
                <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
                <div className="h-4 w-2/3 bg-slate-100 dark:bg-slate-800 rounded" />
                <div className="h-3 w-4/5 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/50 p-8 sm:p-10 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Unable to load notifications
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => loadNotifications()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : notifications.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 py-14 px-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto mb-4">
            <BellOff className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {emptyStateCopy.title}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
            {emptyStateCopy.description}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((notif) => {
            const visual = getNotificationVisual(notif);
            const Icon = visual.icon;
            const isBusy = Boolean(busyIds[notif.id]);
            const formattedTime = formatNotificationTimestamp(notif.createdAt, timeFormat);

            return (
              <article
                key={notif.id}
                className={`group relative rounded-2xl border p-4 sm:p-5 transition-all ${
                  notif.isRead
                    ? 'bg-white/75 dark:bg-slate-900/55 border-slate-200/80 dark:border-slate-800/80'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/90 shadow-sm ring-1 ring-teal-500/10'
                }`}
              >
                {!notif.isRead && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-4 bottom-4 w-[3px] rounded-r-full bg-teal-600 dark:bg-teal-400"
                  />
                )}

                <div className="flex items-start gap-3.5 sm:gap-4">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${visual.iconContainerClass}`}
                  >
                    <Icon className="w-4.5 h-4.5" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${visual.badgeClass}`}
                        >
                          {visual.label}
                        </span>
                        {!notif.isRead && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-teal-600 dark:bg-teal-400" />
                            Unread
                          </span>
                        )}
                        {notif.priority === 'HIGH' || notif.priority === 'CRITICAL' ? (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-rose-600 dark:text-rose-400">
                            Priority
                          </span>
                        ) : null}
                      </div>

                      <time
                        dateTime={notif.createdAt}
                        title={new Date(notif.createdAt).toLocaleString()}
                        className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0"
                      >
                        {formattedTime}
                      </time>
                    </div>

                    <h3
                      className={`mt-1.5 text-sm leading-snug ${
                        notif.isRead
                          ? 'font-medium text-slate-800 dark:text-slate-200'
                          : 'font-semibold text-slate-900 dark:text-white'
                      }`}
                    >
                      {notif.title}
                    </h3>

                    <p className="mt-1 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {notif.message}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                      <div className="flex flex-wrap items-center gap-2">
                        {visual.targetTab && visual.actionLabel && (
                          <button
                            type="button"
                            onClick={() => handleOpenDestination(notif, visual.targetTab!)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 transition-colors cursor-pointer"
                          >
                            <span>{visual.actionLabel}</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {notif.data?.dialerAction && (
                          <a
                            href={notif.data.dialerAction.telUrl}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors"
                          >
                            <PhoneCall className="w-3.5 h-3.5" />
                            <span>{notif.data.dialerAction.label || 'Call'}</span>
                          </a>
                        )}

                        {notif.data?.whatsappShare && (
                          <a
                            href={notif.data.whatsappShare.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
                          >
                            <span>💬 WhatsApp</span>
                          </a>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!notif.isRead && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleMarkAsRead(notif)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                            <span>Mark read</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteNotification(notif)}
                          aria-label="Delete notification"
                          title="Delete notification"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {!loading && !error && filter !== 'READ' && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

