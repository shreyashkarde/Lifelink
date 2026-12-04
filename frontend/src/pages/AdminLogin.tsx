import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Activity, Ambulance, ArrowLeft, ArrowRight, BedDouble, Building2, Lock, Mail, ShieldCheck } from 'lucide-react';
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

export const AdminLogin: React.FC = () => {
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
      nextFieldErrors.email = 'Enter your official hospital administrator email.';
    }
    if (!password) {
      nextFieldErrors.password = 'Enter your console password.';
    }

    if (nextFieldErrors.email || nextFieldErrors.password) {
      setFieldErrors(nextFieldErrors);
      setError('Please complete all required credentials to continue.');
      return;
    }

    setFieldErrors({});
    setLoading(true);

    try {
      const data = await apiFetch('/auth/admin-login', {
        method: 'POST',
        body: JSON.stringify({ email: normalizedEmail, password }),
      });

      login(data.token, data.user);
      navigate(resolvePostLoginRedirect(data.user?.role, destination), { replace: true });
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to verify hospital staff credentials. Please try again.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleGuestHospitalLogin = async () => {
    if (guestLoading || loading) return;
    setError('');
    setGuestLoading(true);
    try {
      const guestAdmin = await loginAsGuest('ADMIN_HOSPITAL');
      navigate(resolvePostLoginRedirect(guestAdmin.role, '/hospital'), { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to start guest hospital session.');
    } finally {
      setGuestLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-[#F8FAFC] text-[#0F172A] dark:bg-[#07090F] dark:text-slate-100">
      {/* Left Column: Full-Height Sign-In Workspace */}
      <div className="relative flex flex-col justify-between px-6 py-6 sm:px-10 lg:col-span-5 lg:px-12 xl:px-16">
        {/* Top Navigation Bar */}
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
              Hospital Portal
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/register-hospital"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:border-teal-300 hover:text-teal-700 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200"
            >
              <Building2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              Register Facility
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
              <ShieldCheck className="h-3.5 w-3.5 text-[#008F83] dark:text-teal-400" />
              Staff Console
            </span>
          </div>

          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50">
              Hospital Staff Sign In
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Coordinate ICU bed availability, incoming emergency dispatches, and live ward triage.
            </p>
          </div>

          {error && (
            <div className="mb-5">
              <PortalAlert type="error" message={error} />
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <PortalField
              id="admin-email"
              label="Official Hospital Email"
              type="email"
              autoComplete="email"
              accent="teal"
              icon={<Mail className="h-4 w-4" />}
              placeholder="admin.gmch@lifelink.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }
              }}
              fieldError={fieldErrors.email}
              required
            />

            <PortalField
              ref={passwordInputRef}
              id="admin-password"
              label="Console Password"
              type="password"
              autoComplete="current-password"
              accent="teal"
              icon={<Lock className="h-4 w-4" />}
              placeholder="Enter your staff password"
              labelRight={
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  Authorized personnel
                </span>
              }
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              fieldError={fieldErrors.password}
              required
            />

            <button
              type="submit"
              disabled={loading || guestLoading}
              className="group relative mt-2 flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[#0F172A] px-5 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_-12px_rgba(15,23,42,0.55)] transition-all duration-150 hover:bg-[#17233B] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#008F83]/25 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65 dark:bg-[#008F83] dark:shadow-[0_12px_28px_-12px_rgba(0,143,131,0.45)] dark:hover:bg-[#00A194]"
            >
              {loading ? (
                <>
                  <HeartbeatLoader size="small" strokeColor="#ffffff" />
                  <span>Verifying Console Access...</span>
                </>
              ) : (
                <>
                  <span>Enter Hospital Console</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                </>
              )}
            </button>
          </form>

          {demoModeEnabled && (
            <div className="mt-4 rounded-2xl border border-slate-200/90 bg-slate-50/90 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              <button
                type="button"
                disabled={loading || guestLoading}
                onClick={handleGuestHospitalLogin}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 shadow-xs transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <Building2 className="h-3.5 w-3.5 text-[#008F83]" />
                <span>{guestLoading ? 'Signing in...' : 'Log in as Guest'}</span>
              </button>
            </div>
          )}

          <div className="mt-6 space-y-2.5 border-t border-slate-200/80 pt-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <p>
              Hospital not onboarded yet?{' '}
              <Link
                to="/register-hospital"
                className="font-semibold text-[#008F83] transition-colors hover:text-[#00746A] dark:text-teal-400 dark:hover:text-teal-300"
              >
                Register your facility
              </Link>
            </p>
            <div className="flex items-center justify-center gap-3 text-[11px]">
              <Link
                to="/login"
                className="font-medium text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Patient &amp; Driver Sign In
              </Link>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                •
              </span>
              <Link
                to="/super-admin/login"
                className="font-medium text-slate-500 transition-colors hover:text-[#F20D3A] dark:text-slate-400 dark:hover:text-rose-400"
              >
                System Vault
              </Link>
            </div>
          </div>
        </motion.div>

        <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
          LifeLink Emergency Care Platform &bull; Role-Verified Clinical Infrastructure
        </p>
      </div>

      {/* Right Column: Full-Viewport Edge-to-Edge Hospital Showcase */}
      <div className="relative hidden min-h-screen overflow-hidden bg-[#07111B] text-white lg:col-span-7 lg:flex lg:flex-col lg:justify-between">
        <img
          src="/hospital-login-hero.jpg"
          alt="Modern hospital emergency entrance and ambulance bay"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#050E17] via-[#071521]/40 to-[#06121C]/25"
        />

        <div className="relative z-10 flex items-center justify-between p-10">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-[#061621]/75 px-4 py-1.5 text-xs font-semibold tracking-wide text-emerald-200 backdrop-blur-md">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Hospital Command Network
          </span>
          <span className="rounded-full border border-white/20 bg-[#061621]/65 px-3.5 py-1.5 text-xs font-medium text-slate-100 backdrop-blur-md">
            Role-Verified Access
          </span>
        </div>

        <div className="relative z-10 space-y-6 p-10 pb-12">
          <div>
            <h2 className="max-w-xl text-4xl font-bold leading-tight tracking-tight text-white drop-shadow-sm">
              Coordinate Trauma Beds &amp; Incoming Ambulances in Real Time
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-200/95">
              Receive live ambulance telemetry, prepare emergency bays before arrival, and synchronize ICU &amp; ward capacity across your facility.
            </p>
          </div>

          <div className="grid max-w-2xl grid-cols-3 gap-3.5">
            <div className="rounded-2xl border border-white/15 bg-[#06131E]/75 p-4 backdrop-blur-md">
              <BedDouble className="h-5 w-5 text-teal-300" />
              <p className="mt-2.5 text-xs font-semibold text-white">ICU &amp; ER Sync</p>
              <p className="mt-0.5 text-[11px] text-slate-300">Live bed &amp; trauma bay status</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-[#06131E]/75 p-4 backdrop-blur-md">
              <Ambulance className="h-5 w-5 text-rose-300" />
              <p className="mt-2.5 text-xs font-semibold text-white">Inbound Dispatch</p>
              <p className="mt-0.5 text-[11px] text-slate-300">Real-time ETA &amp; pickup feed</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-[#06131E]/75 p-4 backdrop-blur-md">
              <Activity className="h-5 w-5 text-emerald-300" />
              <p className="mt-2.5 text-xs font-semibold text-white">Ward Triage</p>
              <p className="mt-0.5 text-[11px] text-slate-300">Instant handover readiness</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;
