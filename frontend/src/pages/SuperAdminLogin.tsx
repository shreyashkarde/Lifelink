import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { KeyRound, Lock, Mail, ShieldAlert, ShieldCheck, Unlock } from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { resolvePostLoginRedirect } from '../utils/roleRouting';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';
import {
  PortalAlert,
  PortalBrandMark,
  PortalField,
  PortalShell,
} from '../components/ui/portal-auth-primitives';

export const SuperAdminLogin: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
    totpCode?: string;
  }>({});
  const [loading, setLoading] = useState(false);

  const { user, login, apiFetch } = useAuth();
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

    const normalizedEmail = email.trim();
    const cleanedTotp = totpCode.replace(/\D/g, '').slice(0, 6);
    const nextFieldErrors: { email?: string; password?: string; totpCode?: string } = {};

    if (!normalizedEmail) {
      nextFieldErrors.email = 'Enter your authorized super user identifier.';
    }
    if (!password) {
      nextFieldErrors.password = 'Enter your master vault password.';
    }
    if (!/^\d{6}$/.test(cleanedTotp)) {
      nextFieldErrors.totpCode = 'Enter the 6-digit authenticator verification code.';
    }

    if (nextFieldErrors.email || nextFieldErrors.password || nextFieldErrors.totpCode) {
      setFieldErrors(nextFieldErrors);
      setError('Complete all dual-factor security credentials to unlock the control vault.');
      return;
    }

    setFieldErrors({});
    setLoading(true);

    try {
      const data = await apiFetch('/auth/super-admin-login', {
        method: 'POST',
        body: JSON.stringify({
          email: normalizedEmail,
          password,
          totpCode: cleanedTotp,
        }),
      });

      login(data.token, data.user);
      navigate(resolvePostLoginRedirect(data.user?.role, destination), { replace: true });
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Vault authentication failed. Verify credentials and current authenticator token.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <PortalShell
      tone="crimson"
      portalLabel="System Control Vault • Dual-Factor Auth"
      topRight={
        <Link
          to="/admin/login"
          className="hidden items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/85 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs backdrop-blur-sm transition-colors hover:border-rose-300 hover:text-[#F20D3A] dark:border-slate-700/80 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:border-rose-800 dark:hover:text-rose-400 sm:inline-flex"
        >
          Hospital Staff Portal
        </Link>
      }
    >
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-[465px]"
      >
        <div className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white/95 shadow-[0_26px_68px_-24px_rgba(15,23,42,0.18)] backdrop-blur-xl dark:border-slate-800/90 dark:bg-[#0D131F]/95 dark:shadow-[0_30px_76px_-24px_rgba(0,0,0,0.72)]">
          {/* Restrained Deep-Navy Security Vault Header */}
          <div className="relative border-b border-slate-800/80 bg-[#0B1220] px-6 py-5 text-white sm:px-8">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#F20D3A] via-[#FB7185] to-[#0F172A]"
            />
            <div className="flex items-center justify-between gap-3">
              <div className="[&_span]:text-white [&_.text-slate-500]:text-slate-400">
                <PortalBrandMark tone="crimson" />
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-rose-200">
                <ShieldAlert className="h-3.5 w-3.5 text-[#F20D3A]" />
                Restricted Vault
              </span>
            </div>

            <div className="mt-5">
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                Super Admin Governance Access
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-300/90">
                High-privilege platform telemetry, hospital onboarding approval, and audit controls.
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-8">
            {error && (
              <div className="mb-5">
                <PortalAlert type="error" message={error} />
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <PortalField
                id="superadmin-email"
                label="Super User Email"
                type="email"
                autoComplete="username"
                accent="crimson"
                icon={<Mail className="h-4 w-4" />}
                placeholder="Authorized governance email"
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
                id="superadmin-password"
                label="Master Password"
                type="password"
                autoComplete="current-password"
                accent="crimson"
                icon={<Lock className="h-4 w-4" />}
                placeholder="Enter master passphrase"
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

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="superadmin-totp"
                    className="text-[13px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    2FA TOTP Security Token
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <KeyRound className="h-3 w-3 text-[#F20D3A]" />
                    6-digit code
                  </span>
                </div>

                <div className="relative flex items-center">
                  <input
                    id="superadmin-totp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="000000"
                    value={totpCode}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setTotpCode(digits);
                      if (fieldErrors.totpCode) {
                        setFieldErrors((prev) => ({ ...prev, totpCode: undefined }));
                      }
                    }}
                    aria-invalid={fieldErrors.totpCode ? 'true' : 'false'}
                    className="w-full rounded-xl border border-slate-200/90 bg-slate-50/75 px-4 py-3 text-center font-mono text-lg font-bold tracking-[0.55em] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all placeholder:tracking-[0.45em] placeholder:text-slate-300 focus:border-[#F20D3A] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#F20D3A]/15 dark:border-slate-700/80 dark:bg-slate-900/90 dark:text-slate-50 dark:placeholder:text-slate-600 dark:focus:border-[#F20D3A] dark:focus:bg-slate-900"
                    required
                  />
                </div>

                {fieldErrors.totpCode && (
                  <p className="mt-1.5 text-xs font-medium text-[#E11D48] dark:text-rose-400">
                    {fieldErrors.totpCode}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="group relative mt-2 flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[#0F172A] px-5 py-3 text-sm font-semibold text-white shadow-[0_14px_30px_-14px_rgba(15,23,42,0.65)] transition-all duration-150 hover:bg-[#192642] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F20D3A]/25 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65 dark:bg-[#F20D3A] dark:shadow-[0_14px_30px_-14px_rgba(242,13,58,0.5)] dark:hover:bg-[#E10B36]"
              >
                {loading ? (
                  <>
                    <HeartbeatLoader size="small" strokeColor="#ffffff" />
                    <span>Verifying Dual-Factor Session...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="h-4 w-4 text-rose-400 transition-transform duration-150 group-hover:scale-110 dark:text-white" />
                    <span>Authenticate &amp; Unlock</span>
                  </>
                )}
              </button>
            </form>

            <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-[11px] leading-snug text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#0F172A] dark:text-slate-300" />
              <span>
                All governance authentication attempts and IP signatures are recorded to the audit
                ledger.
              </span>
            </div>

            <div className="mt-5 flex items-center justify-center gap-3 border-t border-slate-200/80 pt-4 text-[11px] dark:border-slate-800">
              <Link
                to="/admin/login"
                className="font-medium text-slate-500 transition-colors hover:text-[#008F83] dark:text-slate-400 dark:hover:text-teal-400"
              >
                Hospital Staff Login
              </Link>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                •
              </span>
              <Link
                to="/login"
                className="font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Main Portal Sign In
              </Link>
            </div>
          </div>
        </div>
      </motion.div>
    </PortalShell>
  );
};

export default SuperAdminLogin;
