import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Stethoscope, Lock, Mail, ShieldCheck, CalendarClock, FileText, Activity } from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { resolvePostLoginRedirect } from '../utils/roleRouting';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import {
  PortalAlert,
  PortalBrandMark,
  PortalField,
} from '../components/ui/portal-auth-primitives';

export const DoctorLogin: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);

  const passwordInputRef = useRef<HTMLInputElement>(null);
  const { user, login, apiFetch, demoModeEnabled, loginAsGuest } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromLocation = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const destination = fromLocation?.pathname
    ? `${fromLocation.pathname}${fromLocation.search || ''}`
    : undefined;

  useEffect(() => {
    if (!user) return;
    navigate(resolvePostLoginRedirect(user.role, destination), { replace: true });
  }, [user, navigate, destination]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const nextFieldErrors: { email?: string; password?: string } = {};
    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      nextFieldErrors.email = 'Enter your registered doctor email address.';
    }
    if (!password) {
      nextFieldErrors.password = 'Enter your portal password.';
    }

    if (nextFieldErrors.email || nextFieldErrors.password) {
      setFieldErrors(nextFieldErrors);
      setError('Please provide all credentials to sign in.');
      return;
    }

    setFieldErrors({});
    setLoading(true);

    try {
      const data = await apiFetch('/api/v1/auth/doctor/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, password }),
      });

      if (data.status === 'success' && data.token && data.user) {
        login(data.token, data.user);
        navigate(resolvePostLoginRedirect(data.user.role, destination), { replace: true });
      } else {
        setError(data.message || 'Unable to sign in. Please verify your credentials.');
      }
    } catch (err: any) {
      setError(err.message || 'Network error occurred while contacting the server.');
    } finally {
      setLoading(false);
    }
  };

  const handleGuestDoctorLogin = async () => {
    if (guestLoading || loading) return;
    setError('');
    setGuestLoading(true);
    try {
      const guestDoctor = await loginAsGuest('DOCTOR');
      navigate(resolvePostLoginRedirect(guestDoctor.role, '/doctor/dashboard'), { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to start guest doctor session.');
    } finally {
      setGuestLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-[#F8FAFC] text-[#0F172A] dark:bg-[#07090F] dark:text-slate-100">
      {/* Left Column: Full-Height Doctor Sign-In Workspace */}
      <div className="relative flex flex-col justify-between px-6 py-6 sm:px-10 lg:col-span-5 lg:px-12 xl:px-16">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Overview</span>
            </Link>
            <span className="hidden sm:inline text-xs font-semibold text-slate-500 dark:text-slate-400">
              Doctor Console
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/doctor/register"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:border-teal-300 hover:text-teal-700 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200"
            >
              <Stethoscope className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              Register Practice
            </Link>
            <ThemeToggle variant="dropdown" />
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto my-8 w-full max-w-[420px]"
        >

            <div className="mb-6 flex items-start justify-between gap-4">
              <PortalBrandMark tone="teal" />
              <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200/80 bg-teal-50/90 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-teal-800 dark:border-teal-900/70 dark:bg-teal-950/50 dark:text-teal-300">
                <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                Medical Portal
              </span>
            </div>

            <div className="mb-6">
              <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50">
                Doctor Console Sign In
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Access your OPD queue, verified patient records, digital prescriptions, and emergency trauma standby.
              </p>
            </div>

            {error && (
              <div className="mb-5">
                <PortalAlert type="error" message={error} />
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <PortalField
                id="doctor-email"
                label="Registered Doctor Email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }}
                placeholder="doctor.rajesh@lifelink.com"
                autoComplete="email"
                autoFocus
                required
                accent="teal"
                icon={<Mail className="h-4 w-4" />}
                fieldError={fieldErrors.email}
              />

              <PortalField
                id="doctor-password"
                ref={passwordInputRef}
                label="Portal Password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }}
                placeholder="Enter password"
                autoComplete="current-password"
                required
                accent="teal"
                icon={<Lock className="h-4 w-4" />}
                fieldError={fieldErrors.password}
              />

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading || guestLoading}
                  className="group relative flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3 font-semibold text-white shadow-lg shadow-teal-500/20 transition-all hover:bg-teal-700 hover:shadow-teal-500/30 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 disabled:opacity-60 cursor-pointer"
                >
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <HeartbeatLoader size="small" />
                      <span>Authenticating Credentials...</span>
                    </span>
                  ) : (
                    <>
                      <span>Sign In to Doctor Console</span>
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </>
                  )}
                </button>
              </div>
            </form>

            {demoModeEnabled && (
              <div className="mt-4 rounded-2xl border border-slate-200/90 bg-slate-50/90 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                <button
                  type="button"
                  disabled={loading || guestLoading}
                  onClick={handleGuestDoctorLogin}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 shadow-xs transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Stethoscope className="h-3.5 w-3.5 text-teal-600" />
                  <span>{guestLoading ? 'Signing in...' : 'Log in as Guest'}</span>
                </button>
              </div>
            )}

            <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p>
                Are you a licensed doctor?{' '}
                <Link
                  to="/doctor/register"
                  className="font-semibold text-teal-600 hover:text-teal-700 dark:text-teal-400 underline underline-offset-2"
                >
                  Register practice
                </Link>
              </p>
              <Link
                to="/forgot-password"
                className="hover:text-slate-700 dark:hover:text-slate-300 underline underline-offset-2"
              >
                Forgot password?
              </Link>
            </div>
        </motion.div>

        <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
          <span>DPDP Act 2023 Compliant • Verified MMC Registered Practitioners Only</span>
        </div>
      </div>

      {/* Right Column: Full-Viewport Edge-to-Edge Doctor Clinical Showcase */}
      <div className="relative hidden min-h-screen overflow-hidden bg-[#07111B] text-white lg:col-span-7 lg:flex lg:flex-col lg:justify-between">
        <img
          src="/doctor-login-hero.jpg"
          alt="Physician at modern clinical consultation workstation"
          className="absolute inset-0 h-full w-full object-cover object-top"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#050E17] via-[#071521]/40 to-[#06121C]/25"
        />

        <div className="relative z-10 flex items-center justify-between p-10">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-[#061621]/75 px-4 py-1.5 text-xs font-semibold tracking-wide text-emerald-200 backdrop-blur-md">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Doctor Clinical Console
          </span>
          <span className="rounded-full border border-white/20 bg-[#061621]/65 px-3.5 py-1.5 text-xs font-medium text-slate-100 backdrop-blur-md">
            MMC Verified Practitioners
          </span>
        </div>

        <div className="relative z-10 space-y-6 p-10 pb-12">
          <div>
            <h2 className="max-w-xl text-4xl font-bold leading-tight tracking-tight text-white drop-shadow-sm">
              Manage OPD Queues, Digital Rx &amp; Trauma Standby
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-200/95">
              Review verified patient histories, issue instant digital prescriptions, and coordinate emergency handoffs from a single clinical workspace.
            </p>
          </div>

          <div className="grid max-w-2xl grid-cols-3 gap-3.5">
            <div className="rounded-2xl border border-white/15 bg-[#06131E]/75 p-4 backdrop-blur-md">
              <CalendarClock className="h-5 w-5 text-teal-300" />
              <p className="mt-2.5 text-xs font-semibold text-white">OPD Queue</p>
              <p className="mt-0.5 text-[11px] text-slate-300">Live slot &amp; token flow</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-[#06131E]/75 p-4 backdrop-blur-md">
              <FileText className="h-5 w-5 text-emerald-300" />
              <p className="mt-2.5 text-xs font-semibold text-white">Digital Rx</p>
              <p className="mt-0.5 text-[11px] text-slate-300">Instant verified records</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-[#06131E]/75 p-4 backdrop-blur-md">
              <Activity className="h-5 w-5 text-rose-300" />
              <p className="mt-2.5 text-xs font-semibold text-white">Trauma Standby</p>
              <p className="mt-0.5 text-[11px] text-slate-300">Pre-arrival triage sync</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DoctorLogin;
