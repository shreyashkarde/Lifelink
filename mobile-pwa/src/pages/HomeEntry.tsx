import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Ambulance,
  ArrowRight,
  Bell,
  Download,
  HeartPulse,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from '../components/ui/ThemeToggle';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const HomeEntry: React.FC = () => {
  const { user, demoModeEnabled } = useAuth();
  const navigate = useNavigate();
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
    setIsStandalone(standalone);

    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  };

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))]">
      {/* Top Bar */}
      <header className="max-w-md w-full mx-auto flex items-center justify-between py-2 mb-5">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-rose-600 to-red-600 flex items-center justify-center text-white shadow-lg shadow-rose-500/25">
            <HeartPulse className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-base tracking-tight">LifeLink Mobile</div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Patient &amp; Driver Emergency PWA
            </div>
          </div>
        </div>
        <ThemeToggle />
      </header>

      <main className="max-w-md w-full mx-auto flex-1 flex flex-col gap-4">
        {/* Active Session Shortcut */}
        {user && (user.role === 'PATIENT' || user.role === 'DRIVER') && (
          <button
            type="button"
            onClick={() => navigate(user.role === 'DRIVER' ? '/driver' : '/patient')}
            className="w-full text-left rounded-2xl bg-emerald-600/10 dark:bg-emerald-500/15 border border-emerald-500/40 p-4 flex items-center justify-between gap-3 active:scale-[0.99] transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <UserCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Signed In ({user.role})
                </div>
                <div className="text-sm font-bold truncate">{user.name || user.email}</div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
              Resume <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        )}

        {/* Primary Portal Cards */}
        <section className="space-y-3">
          <Link
            to={user?.role === 'PATIENT' ? '/patient' : '/login'}
            className="block rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm hover:border-rose-500/50 active:scale-[0.99] transition"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-rose-600/15 border border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold">Patient Portal</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    Emergency SOS with real GPS, live ambulance tracking, hospital &amp; bed finder, doctor booking, Medical ID, health records, and NANI AI.
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-slate-400 shrink-0 mt-1" />
            </div>
          </Link>

          <Link
            to={user?.role === 'DRIVER' ? '/driver' : '/driver/login'}
            className="block rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm hover:border-emerald-500/50 active:scale-[0.99] transition"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-600/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                  <Ambulance className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold">Ambulance Driver Portal</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    Duty status, live GPS telemetry, incoming SOS dispatch offers, pickup map, trip status updates, vehicle info, and reconnect recovery.
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-slate-400 shrink-0 mt-1" />
            </div>
          </Link>
        </section>

        {/* Client Demo & Guest SOS */}
        <section className="grid grid-cols-1 gap-2.5">
          {demoModeEnabled && (
            <Link
              to="/demo"
              className="rounded-2xl bg-amber-500/10 border border-amber-500/35 px-4 py-3.5 flex items-center justify-between gap-3 active:scale-[0.99] transition"
            >
              <div className="flex items-center gap-3">
                <Sparkles className="w-5 h-5 text-amber-500 shrink-0" />
                <div>
                  <div className="text-sm font-bold text-amber-700 dark:text-amber-300">
                    Client Demo Mode (Patient &amp; Driver)
                  </div>
                  <div className="text-[11px] text-amber-700/80 dark:text-amber-200/80">
                    Stable synthetic demo accounts, real GPS, works across ~100 km
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-amber-500 shrink-0" />
            </Link>
          )}

          <Link
            to="/sos/guest"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-3 text-sm font-semibold hover:border-rose-400/50"
          >
            <span>Emergency Guest SOS (No Login)</span>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </Link>
        </section>

        {/* PWA Install & Foreground Alert Disclosure */}
        <section className="mt-auto space-y-2.5 pt-2">
          {!isStandalone && (
            <div className="rounded-2xl bg-slate-100 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-3.5 text-xs text-slate-600 dark:text-slate-400 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Download className="w-4 h-4 text-rose-500" />
                  Install LifeLink Mobile
                </span>
                {installEvent && (
                  <button
                    type="button"
                    onClick={handleInstall}
                    className="px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold text-xs"
                  >
                    Install
                  </button>
                )}
              </div>
              <p className="leading-relaxed">
                <strong>iPhone (Safari):</strong> Tap Share → <em>Add to Home Screen</em>.{' '}
                <strong>Android (Chrome):</strong> Tap Menu → <em>Install App</em>.
              </p>
            </div>
          )}

          <div className="rounded-2xl bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-2">
            <Bell className="w-4 h-4 shrink-0 mt-0.5 text-sky-500" />
            <span>
              Real-time SOS and dispatch alerts use live in-app Socket.IO while the app is open in the foreground. Background Web Push notifications are not configured.
            </span>
          </div>
        </section>
      </main>
    </div>
  );
};

export default HomeEntry;
