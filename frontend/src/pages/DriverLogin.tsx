import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Ambulance,
  ArrowLeft,
  ArrowRight,
  Lock,
  Mail,
  MapPin,
  Radio,
  ShieldCheck,
  Siren,
  Truck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { normalizeUserRole, resolvePostLoginRedirect } from '../utils/roleRouting';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import {
  PortalAlert,
  PortalBrandMark,
  PortalField,
} from '../components/ui/portal-auth-primitives';

export const DriverLogin: React.FC = () => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ identifier?: string; password?: string }>({});
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const { user, login, apiFetch, demoModeEnabled, loginAsDemo } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const fromLocation = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const destination = fromLocation?.pathname
    ? `${fromLocation.pathname}${fromLocation.search || ''}`
    : '/driver';

  useEffect(() => {
    if (user && normalizeUserRole(user.role) === 'DRIVER') {
      navigate(resolvePostLoginRedirect(user.role, destination), { replace: true });
    }
  }, [user, navigate, destination]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const nextErrors: { identifier?: string; password?: string } = {};

    const trimmed = identifier.trim();
    if (!trimmed) {
      nextErrors.identifier = 'Enter your driver email address or mobile number.';
    }
    if (!password) {
      nextErrors.password = 'Enter your driver account password.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      const payload = trimmed.includes('@')
        ? { email: trimmed.toLowerCase(), password }
        : { phone: trimmed, password };

      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (!data?.token || !data?.user) {
        setError(data?.message || 'Unable to sign in. Please verify your credentials.');
        return;
      }

      if (normalizeUserRole(data.user.role) !== 'DRIVER') {
        setError(
          'This account is not registered as an Ambulance Driver. Please sign in with a Driver account or register as a driver.'
        );
        return;
      }

      login(data.token, data.user);
      navigate(resolvePostLoginRedirect(data.user.role, destination), { replace: true });
    } catch (err: any) {
      setError(err?.message || 'Invalid email/phone or password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoDriver = async () => {
    if (demoLoading || loading) return;
    setError('');
    setDemoLoading(true);
    try {
      const demoDriver = await loginAsDemo('DRIVER');
      navigate(resolvePostLoginRedirect(demoDriver.role, '/driver'), { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to start demo driver session.');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-[#F8FAFC] text-[#0F172A] dark:bg-[#07090F] dark:text-slate-100">
      {/* Left Column: Full-Height Driver Sign-In Workspace */}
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
              Driver Dispatch
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/register-driver"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:border-rose-300 hover:text-[#F20D3A] dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200"
            >
              <Truck className="h-3.5 w-3.5 text-[#F20D3A]" />
              Driver Onboarding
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
              <PortalBrandMark tone="crimson" />
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/80 bg-rose-50/90 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-[#A90025] dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300">
                <Siren className="h-3.5 w-3.5 text-[#F20D3A]" />
                EMS Responder
              </span>
            </div>

            <div className="mb-6">
              <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50">
                Ambulance Driver Sign In
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Go on duty, receive live SOS dispatches with patient pickup coordinates, and coordinate hospital handovers.
              </p>
            </div>

            {error && (
              <div className="mb-5">
                <PortalAlert type="error" message={error} />
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <PortalField
                id="driver-identifier"
                label="Driver Email or Mobile"
                type="text"
                autoComplete="email"
                accent="crimson"
                icon={<Mail className="h-4 w-4" />}
                placeholder="driver@lifelink.com or +91 98765 43210"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  if (fieldErrors.identifier) {
                    setFieldErrors((prev) => ({ ...prev, identifier: undefined }));
                  }
                }}
                fieldError={fieldErrors.identifier}
                required
              />

              <PortalField
                id="driver-password"
                label="Console Password"
                type="password"
                autoComplete="current-password"
                accent="crimson"
                icon={<Lock className="h-4 w-4" />}
                placeholder="Enter your driver password"
                labelRight={
                  <Link
                    to="/forgot-password"
                    className="text-[11px] font-medium text-[#F20D3A] hover:underline dark:text-rose-400"
                  >
                    Forgot password?
                  </Link>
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
                disabled={loading || demoLoading}
                className="group relative mt-2 flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[#F20D3A] px-5 py-3 text-sm font-semibold text-white shadow-[0_14px_30px_-10px_rgba(242,13,58,0.5)] transition-all duration-150 hover:bg-[#D90B34] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F20D3A]/25 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
              >
                {loading ? (
                  <>
                    <HeartbeatLoader size="small" strokeColor="#ffffff" />
                    <span>Signing Into Dispatch...</span>
                  </>
                ) : (
                  <>
                    <span>Enter Driver Console</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </>
                )}
              </button>
            </form>

            {demoModeEnabled && (
              <div className="mt-5 rounded-2xl border border-slate-200/90 bg-slate-50/90 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
                <button
                  type="button"
                  disabled={loading || demoLoading}
                  onClick={handleDemoDriver}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-800 dark:hover:bg-slate-700"
                >
                  <Truck className="h-3.5 w-3.5" />
                  <span>{demoLoading ? 'Signing in...' : 'Log in as Guest'}</span>
                </button>
              </div>
            )}

            <div className="mt-6 space-y-2.5 border-t border-slate-200/80 pt-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <p>
                New ambulance driver?{' '}
                <Link
                  to="/register-driver"
                  className="font-semibold text-[#F20D3A] transition-colors hover:underline dark:text-rose-400"
                >
                  Register &amp; submit credentials
                </Link>
              </p>
              <div className="flex items-center justify-center gap-3 text-[11px]">
                <Link
                  to="/login"
                  className="font-medium text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Patient Sign In
                </Link>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  •
                </span>
                <Link
                  to="/admin/login"
                  className="font-medium text-slate-500 transition-colors hover:text-[#008F83] dark:text-slate-400 dark:hover:text-teal-400"
                >
                  Hospital Console
                </Link>
              </div>
            </div>
        </motion.div>

        <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-[#F20D3A]" />
          <span>Role-Verified Emergency Responder Access • Real-Time Telemetry Protected</span>
        </div>
      </div>

      {/* Right Column: Full-Viewport Edge-to-Edge EMS Fleet Dispatch Showcase */}
      <div className="relative hidden min-h-screen overflow-hidden bg-[#0B0F17] text-white lg:col-span-7 lg:block">
        <img
          src="/hospital-login-hero.jpg"
          alt="Emergency medical ambulance dispatch unit"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#06080F] via-[#0B101C]/50 to-[#18070D]/35"
        />

        <div className="absolute left-10 right-10 top-10 z-10 flex items-center justify-between">
          <span className="inline-flex items-center gap-2 rounded-full border border-rose-400/35 bg-[#12080C]/80 px-4 py-1.5 text-xs font-semibold tracking-wide text-rose-200 backdrop-blur-md">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Live EMS Dispatch Grid
          </span>
          <span className="rounded-full border border-white/20 bg-[#0A0F18]/75 px-3.5 py-1.5 text-xs font-medium text-slate-100 backdrop-blur-md">
            GPS &amp; Socket Telemetry
          </span>
        </div>

        <div className="absolute bottom-0 left-0 right-0 z-10 space-y-6 bg-gradient-to-t from-[#05080F] via-[#05080F]/85 to-transparent p-10 pt-24 pb-12">
          <div>
            <h2 className="max-w-xl text-4xl font-bold leading-tight tracking-tight text-white drop-shadow-sm">
              Respond Faster. Navigate Direct to Patient &amp; Trauma Bay.
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-200/95">
              Accept verified SOS dispatches in real time, share live unit GPS coordinates, and alert receiving hospital ER teams before arrival.
            </p>
          </div>

          <div className="grid max-w-2xl grid-cols-3 gap-3.5">
            <div className="rounded-2xl border border-white/15 bg-[#0A0F18]/80 p-4 backdrop-blur-md">
              <Radio className="h-5 w-5 text-rose-400" />
              <p className="mt-2.5 text-xs font-semibold text-white">Live SOS Offers</p>
              <p className="mt-0.5 text-[11px] text-slate-300">Instant Socket.IO dispatch</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-[#0A0F18]/80 p-4 backdrop-blur-md">
              <MapPin className="h-5 w-5 text-amber-300" />
              <p className="mt-2.5 text-xs font-semibold text-white">Exact Pickup GPS</p>
              <p className="mt-0.5 text-[11px] text-slate-300">Verified patient coordinates</p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-[#0A0F18]/80 p-4 backdrop-blur-md">
              <Ambulance className="h-5 w-5 text-emerald-300" />
              <p className="mt-2.5 text-xs font-semibold text-white">ER Handover</p>
              <p className="mt-0.5 text-[11px] text-slate-300">Direct hospital coordination</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DriverLogin;
