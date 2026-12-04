import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Info,
  LayoutDashboard,
  Loader2,
  LogOut,
  Navigation,
  Power,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { ThemeToggle } from '../ui/ThemeToggle';
import type { DriverTab, VerificationState } from './DriverTypes';
import { getVerificationBadgeMeta } from './DriverTypes';

interface DriverHeaderProps {
  activeTab: DriverTab;
  onSelectTab: (tab: DriverTab) => void;
  driverName: string;
  verificationState?: VerificationState | null;
  vehicleNumber?: string | null;
  isOnDuty: boolean;
  dutyUpdating: boolean;
  dutyError: string | null;
  onClearDutyError: () => void;
  onToggleDuty: (targetDuty: boolean) => Promise<void>;
  isOnline: boolean;
  isServerReachable: boolean;
  socketConnected: boolean;
  lastSyncFormatted: string;
  onRefreshSync: () => Promise<void>;
  refreshing: boolean;
  hasActiveAlert: boolean;
  isDispatchEligible: boolean;
  onLogout: () => void;
}

const NAV_ITEMS: { id: DriverTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'DASHBOARD', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'DISPATCH', label: 'Active Dispatches', shortLabel: 'Dispatch', icon: Navigation },
  { id: 'PROFILE', label: 'My Profile', shortLabel: 'Profile', icon: UserCheck },
  { id: 'VEHICLE', label: 'Vehicle & Documents', shortLabel: 'Vehicle', icon: Ambulance },
  { id: 'MORE_INFO', label: 'More Information', shortLabel: 'Info', icon: Info },
];

export const DriverHeader: React.FC<DriverHeaderProps> = ({
  activeTab,
  onSelectTab,
  driverName,
  verificationState,
  vehicleNumber,
  isOnDuty,
  dutyUpdating,
  dutyError,
  onClearDutyError,
  onToggleDuty,
  isOnline,
  isServerReachable,
  socketConnected,
  lastSyncFormatted,
  onRefreshSync,
  refreshing,
  hasActiveAlert,
  isDispatchEligible,
  onLogout,
}) => {
  const [confirmOffDutyOpen, setConfirmOffDutyOpen] = useState(false);

  const badge = getVerificationBadgeMeta(verificationState);

  const badgeStyles =
    badge.tone === 'verified'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
      : badge.tone === 'pending'
      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70'
      : badge.tone === 'rejected'
      ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/70'
      : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

  const handleDutyClick = async () => {
    onClearDutyError();
    if (isOnDuty) {
      setConfirmOffDutyOpen(true);
      return;
    }
    await onToggleDuty(true);
  };

  const confirmGoOffDuty = async () => {
    setConfirmOffDutyOpen(false);
    await onToggleDuty(false);
  };

  const isHealthyConnection = isOnline && isServerReachable && socketConnected;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="min-h-[68px] py-2.5 flex flex-wrap items-center justify-between gap-3">
            {/* Brand + Driver Identity */}
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <Ambulance className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[15px] sm:text-base font-semibold tracking-tight text-slate-900 dark:text-white">
                    LifeLink Driver
                  </span>
                  <span
                    title={badge.description}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${badgeStyles}`}
                  >
                    {badge.tone === 'verified' ? (
                      <BadgeCheck className="w-3 h-3" />
                    ) : badge.tone === 'rejected' ? (
                      <ShieldAlert className="w-3 h-3" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                    {badge.label}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                  <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                    {driverName}
                  </span>
                  {vehicleNumber && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        {vehicleNumber}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Right Utility Cluster */}
            <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
              {/* Connection + Real Sync */}
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 text-xs">
                {isHealthyConnection ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <Wifi className="w-3.5 h-3.5" />
                    Live Sync
                  </span>
                ) : !isOnline ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-red-600 dark:text-red-400">
                    <WifiOff className="w-3.5 h-3.5" />
                    Offline
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
                    <Activity className="w-3.5 h-3.5" />
                    {socketConnected ? 'API Reconnecting' : 'Socket Standby'}
                  </span>
                )}
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap" title="Last confirmed backend synchronization">
                  Synced {lastSyncFormatted}
                </span>
                <button
                  type="button"
                  onClick={onRefreshSync}
                  disabled={refreshing}
                  title="Refresh operations state"
                  className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {/* Duty Toggle */}
              <button
                type="button"
                onClick={handleDutyClick}
                disabled={dutyUpdating}
                title={
                  !isDispatchEligible && !isOnDuty
                    ? 'Requires completed verification and assigned vehicle before going On Duty'
                    : isOnDuty
                    ? 'Switch Off Duty'
                    : 'Switch On Duty to receive SOS dispatches'
                }
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60 ${
                  isOnDuty
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-sm'
                    : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                }`}
              >
                {dutyUpdating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Power className={`w-4 h-4 ${isOnDuty ? 'text-white' : 'text-slate-400'}`} />
                )}
                <span>{isOnDuty ? 'On Duty' : 'Off Duty'}</span>
              </button>

              {/* Theme Selector */}
              <div className="hidden sm:block">
                <ThemeToggle variant="segmented" />
              </div>
              <div className="sm:hidden">
                <ThemeToggle variant="icon-toggle" />
              </div>

              {/* Logout */}
              <button
                type="button"
                onClick={onLogout}
                title="Sign out of LifeLink Driver"
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-900/60 hover:bg-red-50/50 dark:hover:bg-red-950/30 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden lg:inline">Logout</span>
              </button>
            </div>
          </div>

          {/* Desktop 5-Item Navigation Bar */}
          <nav
            aria-label="Driver Operations Navigation"
            className="hidden md:flex items-center gap-1.5 border-t border-slate-100 dark:border-slate-800/80 py-2 overflow-x-auto"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative min-h-[40px] px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/80'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'DISPATCH' && hasActiveAlert && (
                    <span className="inline-flex h-2 w-2 rounded-full bg-red-600" aria-label="Active dispatch or offer" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Duty Error Inline Strip */}
        {dutyError && (
          <div className="border-t border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 sm:px-6 lg:px-8 py-2.5">
            <div className="max-w-[1600px] mx-auto flex items-start justify-between gap-3 text-xs sm:text-sm text-red-800 dark:text-red-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <span>{dutyError}</span>
              </div>
              <button
                type="button"
                onClick={onClearDutyError}
                className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/50 cursor-pointer"
                aria-label="Dismiss duty status error"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Driver Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md px-1.5 py-1.5"
      >
        <div className="grid grid-cols-5 gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative min-h-[48px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-full">{item.shortLabel}</span>
                {item.id === 'DISPATCH' && hasActiveAlert && (
                  <span className="absolute top-1.5 right-2.5 h-2 w-2 rounded-full bg-red-600" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Confirm Off-Duty Modal */}
      {confirmOffDutyOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Power className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Go Off Duty?
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Switching to Off Duty removes your vehicle from live emergency dispatch routing until you go back On Duty.
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmOffDutyOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Stay On Duty
              </button>
              <button
                type="button"
                onClick={confirmGoOffDuty}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold hover:bg-slate-800 dark:hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Confirm Off Duty
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

