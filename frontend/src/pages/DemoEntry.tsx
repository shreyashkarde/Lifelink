import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Ambulance,
  ArrowRight,
  HeartPulse,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';

export const DemoEntry: React.FC = () => {
  const { user, loginAsDemo, logout } = useAuth();
  const navigate = useNavigate();
  const [loadingRole, setLoadingRole] = useState<'PATIENT' | 'DRIVER' | null>(null);
  const [error, setError] = useState('');

  const handleEnterRole = async (role: 'PATIENT' | 'DRIVER') => {
    if (loadingRole) return;
    setError('');
    setLoadingRole(role);
    try {
      if (user) {
        await logout();
      }
      await loginAsDemo(role);
      navigate(role === 'PATIENT' ? '/patient' : '/driver', { replace: true });
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to start demo session. Please check backend and database readiness.',
      );
    } finally {
      setLoadingRole(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#0B0F14] text-slate-900 dark:text-slate-100 flex flex-col justify-between p-4 sm:p-8 transition-colors">
      {/* Top Bar */}
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F20D3A] text-white shadow-md">
            <HeartPulse className="h-5 w-5" />
          </span>
          <div>
            <div className="text-base font-black tracking-tight">LifeLink</div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Two-Phone Demo Mode
            </div>
          </div>
        </div>
        <ThemeToggle variant="icon-toggle" />
      </header>

      {/* Main Demo Choice Card */}
      <main className="mx-auto my-8 w-full max-w-2xl">
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-9 shadow-xl dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-200">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>Synthetic Demo Environment — Not Real Medical Data</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
            Choose Your Demo Role
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Tap a role below to enter directly without passwords or OTPs. Open Patient on one phone and Ambulance Driver on a second phone to test live SOS dispatch.
          </p>

          {error && (
            <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-xs font-medium text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Enter as Demo Patient */}
            <button
              type="button"
              disabled={loadingRole !== null}
              onClick={() => handleEnterRole('PATIENT')}
              className="group flex flex-col justify-between rounded-2xl border border-[#F20D3A]/30 bg-gradient-to-br from-rose-50 to-white p-5 text-left shadow-sm transition-all hover:border-[#F20D3A] hover:shadow-md disabled:opacity-60 dark:border-[#F20D3A]/40 dark:from-[#260912]/80 dark:to-slate-900 cursor-pointer"
            >
              <div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F20D3A] text-white shadow-sm">
                  <UserCheck className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">
                  Enter as Demo Patient
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Opens the Patient Portal to send a demo SOS with live location and track ambulance acceptance.
                </p>
              </div>
              <div className="mt-5 flex items-center gap-2 text-xs font-bold text-[#F20D3A]">
                {loadingRole === 'PATIENT' ? (
                  <>
                    <HeartbeatLoader size="small" />
                    <span>Starting Demo Patient...</span>
                  </>
                ) : (
                  <>
                    <span>Enter Patient Portal</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </div>
            </button>

            {/* Enter as Demo Ambulance Driver */}
            <button
              type="button"
              disabled={loadingRole !== null}
              onClick={() => handleEnterRole('DRIVER')}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-5 text-left shadow-sm transition-all hover:border-slate-400 hover:shadow-md disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-slate-500 cursor-pointer"
            >
              <div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900">
                  <Ambulance className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">
                  Enter as Demo Ambulance Driver
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Opens the Driver Portal as unit DEMO-MH31-108 to receive and accept demo SOS dispatches in real time.
                </p>
              </div>
              <div className="mt-5 flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                {loadingRole === 'DRIVER' ? (
                  <>
                    <HeartbeatLoader size="small" />
                    <span>Starting Demo Driver...</span>
                  </>
                ) : (
                  <>
                    <span>Enter Driver Portal</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </div>
            </button>
          </div>

          <p className="mt-6 text-center text-[11px] text-slate-500 dark:text-slate-400">
            Hospital, Doctor, Operator, and Admin portals remain disabled in demo mode.
          </p>
        </div>
      </main>

      <footer className="text-center text-[11px] text-slate-400 dark:text-slate-500">
        LifeLink Two-Phone Demo • Server-authorized synthetic sessions only
      </footer>
    </div>
  );
};

export default DemoEntry;
