"use client";

import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  Truck,
} from "lucide-react";
import { HeartbeatLoader } from "./HeartbeatLoader";
import { ThemeToggle } from "./ThemeToggle";

export type SignInMode = "PASSWORD" | "OTP";

export interface LoginPageProps {
  /** Current auth mode: Password or Passwordless One-Time Code. */
  authMode?: SignInMode;
  onAuthModeChange?: (mode: SignInMode) => void;

  /** Controlled or submitted Password login handler. */
  onPasswordSubmit?: (payload: {
    identifier: string;
    password: string;
  }) => Promise<void> | void;

  /** Controlled OTP request handler. */
  onOtpRequest?: (identifier: string) => Promise<void> | void;

  /** Loading & error states driven by authentication controller. */
  loading?: boolean;
  error?: string;
  infoMessage?: string;

  /** Unverified email workflow helper (Supabase confirmation). */
  unverifiedEmail?: string | null;
  onResendVerification?: (email: string) => Promise<void> | void;
  resendLoading?: boolean;

  /** Optional slot to render OTP verification screen inline on the right panel. */
  otpVerificationSlot?: React.ReactNode;

  /** Custom asset path (defaults to local asset in /public). */
  imageSrc?: string;

  /** Server-gated two-phone demo mode (disabled by default unless backend sets DEMO_MODE=true). */
  demoModeEnabled?: boolean;
  onDemoLogin?: (role: 'PATIENT' | 'DRIVER') => Promise<void> | void;
  onGuestLogin?: () => Promise<void> | void;
  /** Optional portal context when redirected from a specific portal route such as /driver. */
  portalContext?: 'DEFAULT' | 'DRIVER';
}

const LifeLinkCrossBadge: React.FC = () => (
  <span className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-[#10131C]/80 shadow-[0_8px_22px_rgba(242,13,58,0.35)] backdrop-blur-md">
    <span className="absolute inset-0 rounded-xl bg-[#F20D3A]/20 blur-[4px]" />
    <svg viewBox="0 0 24 24" className="relative h-5 w-5" aria-hidden="true">
      <path
        d="M9.5 3.5 H14.5 V9.5 H20.5 V14.5 H14.5 V20.5 H9.5 V14.5 H3.5 V9.5 H9.5 Z"
        fill="#F20D3A"
      />
    </svg>
  </span>
);

function validateIdentifier(value: string, mode: SignInMode): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return mode === "PASSWORD"
      ? "Please enter your email address."
      : "Please enter your registered email address or mobile number.";
  }
  if (trimmed.includes("@")) {
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    if (!emailOk) {
      return "Please enter a valid email address.";
    }
    return null;
  }
  // Allow 10-digit mobile numbers (+91 or plain 10 digits) cleanly for existing local accounts
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 10) {
    return "Please enter a valid email address or 10-digit mobile number.";
  }
  return null;
}

export function LoginPage({
  authMode: controlledMode,
  onAuthModeChange,
  onPasswordSubmit,
  onOtpRequest,
  loading = false,
  error = "",
  infoMessage = "",
  unverifiedEmail = null,
  onResendVerification,
  resendLoading = false,
  otpVerificationSlot,
  imageSrc = "/login-emergency-hero.jpg",
  demoModeEnabled = false,
  onDemoLogin,
  onGuestLogin,
  portalContext = 'DEFAULT',
}: LoginPageProps) {
  const isDriverPortal = portalContext === 'DRIVER';
  const navigate = useNavigate();

  const [internalMode, setInternalMode] = React.useState<SignInMode>("PASSWORD");
  const authMode = controlledMode ?? internalMode;

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);

  const [fieldErrors, setFieldErrors] = React.useState<{
    email?: string;
    password?: string;
  }>({});

  const switchMode = (nextMode: SignInMode) => {
    setFieldErrors({});
    if (onAuthModeChange) {
      onAuthModeChange(nextMode);
    } else {
      setInternalMode(nextMode);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    const identifierErr = validateIdentifier(email, authMode);
    const passwordErr =
      authMode === "PASSWORD" && !password ? "Please enter your password." : undefined;

    if (identifierErr || passwordErr) {
      setFieldErrors({
        email: identifierErr ?? undefined,
        password: passwordErr,
      });
      return;
    }

    setFieldErrors({});

    if (authMode === "PASSWORD") {
      await onPasswordSubmit?.({
        identifier: email.trim(),
        password,
      });
    } else {
      await onOtpRequest?.(email.trim());
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen w-full flex flex-col lg:flex-row bg-white text-[#101010] dark:bg-[#0B0D14] dark:text-white transition-colors duration-300">
        {/* ================================================================
            LEFT PANEL — CLINICAL VISUAL & LIFELINK BRANDING
           ================================================================ */}
        <div className="relative w-full h-64 sm:h-72 lg:w-1/2 lg:h-auto lg:min-h-screen overflow-hidden bg-[#0A0D15] shrink-0">
          {/* Smooth image fade & subtle settle entrance */}
          <motion.img
            src={imageSrc}
            alt="LifeLink emergency department clinicians coordinating care"
            initial={{ opacity: 0, scale: 1.05 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />

          {/* Cinematic Dark Navy + Emergency Red Overlay */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(8,11,18,0.68) 0%, rgba(9,12,20,0.42) 40%, rgba(8,10,16,0.94) 100%)",
            }}
          />
          <div
            className="pointer-events-none absolute -bottom-24 -left-16 h-80 w-80 rounded-full blur-[95px]"
            style={{
              background:
                "radial-gradient(circle, rgba(242,13,58,0.34), rgba(169,0,37,0.14), transparent 72%)",
            }}
          />

          {/* Top Bar: Back Button + Brand Mark */}
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.12 }}
            className="relative z-10 flex items-center justify-between p-5 sm:p-7"
          >
            <button
              type="button"
              onClick={() => navigate("/")}
              aria-label="Back to LifeLink Home"
              className="group inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/35 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-all hover:bg-black/55 hover:border-white/35 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
              <span className="hidden sm:inline">Back to Home</span>
            </button>

            <Link
              to="/"
              className="inline-flex items-center gap-2.5 focus:outline-none"
            >
              <LifeLinkCrossBadge />
              <div className="leading-none text-white">
                <span className="block text-sm font-black tracking-[0.08em]">
                  LIFELINK
                </span>
                <span className="block text-[9px] font-medium tracking-[0.2em] uppercase text-white/75 mt-0.5">
                  Care Beyond Time.
                </span>
              </div>
            </Link>
          </motion.div>

          {/* Bottom Editorial Statement & Animated Heartbeat Line */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.22 }}
            className="absolute inset-x-0 bottom-0 z-10 p-5 sm:p-8 lg:p-12"
          >
            <div className="mb-3 hidden sm:inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-[#F20D3A] shadow-[0_0_8px_rgba(242,13,58,0.9)] animate-pulse" />
              <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-white/90">
                EMERGENCY HEALTHCARE NETWORK
              </span>
            </div>

            <div className="hidden lg:block mb-1 text-xs font-extrabold tracking-[0.2em] uppercase text-[#FF4D70]">
              LIFELINK — CARE BEYOND TIME.
            </div>

            <h2 className="text-xl sm:text-2xl lg:text-[2.15rem] font-black leading-[1.12] tracking-tight text-white">
              Every Second Matters.
              <br />
              <span className="text-[#FF365E]">Every Life Counts.</span>
            </h2>

            <p className="mt-2.5 hidden sm:block max-w-md text-xs sm:text-sm leading-relaxed text-neutral-200/90">
              Connecting patients, hospitals and emergency responders through one
              intelligent healthcare network.
            </p>

            {/* Subtle Animated Heartbeat / ECG Pulse Line */}
            <div className="mt-4 lg:mt-6 flex items-center gap-3">
              <svg
                viewBox="0 0 280 34"
                className="h-7 w-56 sm:w-72 overflow-visible"
                aria-hidden="true"
              >
                <path
                  d="M 0 18 H 64 L 74 18 L 82 10 L 90 25 L 100 4 L 110 29 L 118 15 L 125 18 H 280"
                  fill="none"
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <motion.path
                  d="M 0 18 H 64 L 74 18 L 82 10 L 90 25 L 100 4 L 110 29 L 118 15 L 125 18 H 280"
                  fill="none"
                  stroke="#F20D3A"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0, opacity: 0.4 }}
                  animate={{
                    pathLength: [0, 1, 1],
                    opacity: [0.6, 1, 0.25],
                  }}
                  transition={{
                    duration: 2.8,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }}
                />
              </svg>
            </div>
          </motion.div>
        </div>

        {/* ================================================================
            RIGHT PANEL — CLEAN AUTHENTICATION INTERFACE
           ================================================================ */}
        <div className="relative flex-1 lg:w-1/2 flex flex-col justify-between bg-white px-5 py-6 sm:px-10 sm:py-8 lg:px-14 dark:bg-[#0B0D14]">
          {/* Subtle Top Utility Row */}
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#F20D3A]/20 bg-[#F20D3A]/[0.06] px-3 py-1 text-[11px] font-bold tracking-[0.06em] text-[#C8062D] dark:border-[#F20D3A]/30 dark:bg-[#F20D3A]/12 dark:text-[#FF5C7D]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#F20D3A]" />
              <span>Secure LifeLink Authentication</span>
            </div>
            <ThemeToggle variant="icon-toggle" />
          </div>

          {/* Center Form / OTP Container */}
          <div className="mx-auto my-auto w-full max-w-md py-6">
            {otpVerificationSlot ? (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
              >
                {otpVerificationSlot}
              </motion.div>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              >
                {/* Heading & Subtitle */}
                <div className="mb-7">
                  <h1 className="text-3xl sm:text-[2rem] font-black tracking-tight text-[#101010] dark:text-white">
                    {isDriverPortal ? 'Ambulance Driver Sign In' : 'Welcome Back'}
                  </h1>
                  <p className="mt-1.5 text-sm text-[#667085] dark:text-neutral-400">
                    {isDriverPortal
                      ? 'Sign in to open the Ambulance Driver Dispatch Console.'
                      : 'Sign in to continue to your LifeLink account.'}
                  </p>
                </div>

                {/* Auth Mode Toggle (Password vs OTP) */}
                <div className="mb-6 flex rounded-xl border border-neutral-200/80 bg-neutral-100/85 p-1 dark:border-white/10 dark:bg-white/[0.05]">
                  <button
                    type="button"
                    onClick={() => switchMode("PASSWORD")}
                    className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all cursor-pointer ${
                      authMode === "PASSWORD"
                        ? "bg-white text-[#101010] shadow-sm dark:bg-[#171A24] dark:text-white"
                        : "text-[#667085] hover:text-[#101010] dark:text-neutral-400 dark:hover:text-white"
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5 text-[#F20D3A]" />
                    <span>Password</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode("OTP")}
                    className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all cursor-pointer ${
                      authMode === "OTP"
                        ? "bg-white text-[#101010] shadow-sm dark:bg-[#171A24] dark:text-white"
                        : "text-[#667085] hover:text-[#101010] dark:text-neutral-400 dark:hover:text-white"
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5 text-[#F20D3A]" />
                    <span>One-Time Code</span>
                  </button>
                </div>

                {/* Info Alert */}
                <AnimatePresence>
                  {infoMessage && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{infoMessage}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Error Alert + Optional Unverified Email Action */}
                <AnimatePresence>
                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      role="alert"
                      className="mb-5 rounded-xl border border-[#F20D3A]/30 bg-rose-50 p-3.5 text-xs text-[#A90025] dark:border-[#F20D3A]/35 dark:bg-rose-950/35 dark:text-rose-300"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F20D3A]" />
                        <div className="flex-1">
                          <p className="font-medium leading-relaxed">{error}</p>
                          {unverifiedEmail && onResendVerification && (
                            <button
                              type="button"
                              disabled={resendLoading}
                              onClick={() => onResendVerification(unverifiedEmail)}
                              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#F20D3A] px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-[#D50A32] disabled:opacity-60 cursor-pointer"
                            >
                              <span>
                                {resendLoading
                                  ? "Sending verification code..."
                                  : "Verify Email with 6-Digit Code"}
                              </span>
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Authentication Form */}
                <form onSubmit={handleSubmit} noValidate className="space-y-5">
                  {/* Email Address Field */}
                  <div>
                    <label
                      htmlFor="login-email"
                      className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300"
                    >
                      {authMode === "PASSWORD"
                        ? "Email Address"
                        : "Email Address or Mobile"}
                    </label>
                    <div className="relative">
                      <input
                        id="login-email"
                        type={authMode === "PASSWORD" ? "email" : "text"}
                        name="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (fieldErrors.email) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              email: undefined,
                            }));
                          }
                        }}
                        placeholder={
                          authMode === "PASSWORD"
                            ? "Enter your email address"
                            : "Enter your email address or 10-digit mobile"
                        }
                        aria-invalid={Boolean(fieldErrors.email)}
                        className={`w-full rounded-xl border bg-neutral-50/70 py-3 pl-10 pr-4 text-sm text-[#101010] placeholder:text-neutral-400 outline-none transition-all duration-200 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-neutral-500 ${
                          fieldErrors.email
                            ? "border-[#F20D3A] ring-4 ring-[#F20D3A]/12"
                            : "border-neutral-300 focus:border-[#F20D3A] focus:bg-white focus:ring-4 focus:ring-[#F20D3A]/12 dark:border-white/15 dark:focus:border-[#F20D3A] dark:focus:bg-white/[0.07]"
                        }`}
                      />
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                    </div>
                    {fieldErrors.email && (
                      <p className="mt-1.5 text-xs font-medium text-[#F20D3A]">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  {/* Password Field (Password Mode Only) */}
                  {authMode === "PASSWORD" ? (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label
                          htmlFor="login-password"
                          className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300"
                        >
                          Password
                        </label>
                        <Link
                          to="/forgot-password"
                          className="text-xs font-semibold text-[#F20D3A] hover:text-[#A90025] hover:underline dark:text-[#FF4D70]"
                        >
                          Forgot password?
                        </Link>
                      </div>
                      <div className="relative">
                        <input
                          id="login-password"
                          type={showPassword ? "text" : "password"}
                          name="password"
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (fieldErrors.password) {
                              setFieldErrors((prev) => ({
                                ...prev,
                                password: undefined,
                              }));
                            }
                          }}
                          placeholder="Enter your password"
                          aria-invalid={Boolean(fieldErrors.password)}
                          className={`w-full rounded-xl border bg-neutral-50/70 py-3 pl-10 pr-11 text-sm text-[#101010] placeholder:text-neutral-400 outline-none transition-all duration-200 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-neutral-500 ${
                            fieldErrors.password
                              ? "border-[#F20D3A] ring-4 ring-[#F20D3A]/12"
                              : "border-neutral-300 focus:border-[#F20D3A] focus:bg-white focus:ring-4 focus:ring-[#F20D3A]/12 dark:border-white/15 dark:focus:border-[#F20D3A] dark:focus:bg-white/[0.07]"
                          }`}
                        />
                        <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword ? "Hide password" : "Show password"
                          }
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
                        >
                          <AnimatePresence mode="wait" initial={false}>
                            <motion.span
                              key={showPassword ? "eye-off" : "eye"}
                              initial={{ opacity: 0, scale: 0.85 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.85 }}
                              transition={{ duration: 0.14 }}
                              className="block"
                            >
                              {showPassword ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </motion.span>
                          </AnimatePresence>
                        </button>
                      </div>
                      {fieldErrors.password && (
                        <p className="mt-1.5 text-xs font-medium text-[#F20D3A]">
                          {fieldErrors.password}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs leading-relaxed text-[#667085] dark:border-white/10 dark:bg-white/[0.03] dark:text-neutral-400">
                      We will send a 6-digit verification code to sign you in
                      passwordlessly without exposing your password.
                    </p>
                  )}

                  {/* Submit Button */}
                  <motion.button
                    type="submit"
                    disabled={loading}
                    whileHover={loading ? undefined : { y: -1 }}
                    whileTap={loading ? undefined : { scale: 0.99 }}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F20D3A] to-[#C8062D] px-4 text-sm font-bold text-white shadow-[0_12px_28px_rgba(242,13,58,0.28)] transition-all hover:shadow-[0_16px_34px_rgba(242,13,58,0.42)] disabled:cursor-not-allowed disabled:opacity-65 cursor-pointer"
                  >
                    {loading ? (
                      <div className="flex items-center gap-2.5">
                        <HeartbeatLoader size="small" />
                        <span>
                          {authMode === "PASSWORD"
                            ? "Signing In..."
                            : "Sending Code..."}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span>
                          {authMode === "PASSWORD"
                            ? "Sign In"
                            : "Send One-Time Code"}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </div>
                    )}
                  </motion.button>
                </form>

                {!isDriverPortal && onGuestLogin && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onGuestLogin()}
                    className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:hover:bg-white/[0.12] cursor-pointer"
                  >
                    <span>Continue as Guest (No Email / Password / OTP)</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}

                {demoModeEnabled && onDemoLogin && (
                  <div className="mt-5 rounded-2xl border border-amber-300/80 bg-amber-50/90 p-3.5 dark:border-amber-700/60 dark:bg-amber-950/30">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                        Two-Phone Demo Mode
                      </span>
                      <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
                        Synthetic Data Only
                      </span>
                    </div>
                    <p className="mb-2.5 text-[11px] leading-snug text-amber-900/85 dark:text-amber-200/85">
                      One-tap demo access without password or OTP. Not real medical or emergency data.
                    </p>
                    <div className={`grid gap-2 ${isDriverPortal ? 'grid-cols-1' : 'grid-cols-2'}`}>
                      {!isDriverPortal && (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => onDemoLogin('PATIENT')}
                          className="flex items-center justify-center gap-1.5 rounded-xl bg-[#F20D3A] px-3 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#D90B34] disabled:opacity-60 cursor-pointer"
                        >
                          <span>Demo Patient</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => onDemoLogin('DRIVER')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold shadow-sm transition-colors disabled:opacity-60 cursor-pointer ${
                          isDriverPortal
                            ? 'bg-[#F20D3A] text-white hover:bg-[#D90B34]'
                            : 'border border-amber-400 bg-white text-slate-900 hover:bg-amber-100/70 dark:border-amber-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800'
                        }`}
                      >
                        <Truck className={`h-3.5 w-3.5 ${isDriverPortal ? 'text-white' : 'text-[#F20D3A]'}`} />
                        <span>Demo Ambulance Driver</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Divider */}
                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-neutral-200 dark:border-white/10" />
                  </div>
                  <div className="relative flex justify-center text-[11px] font-semibold uppercase tracking-widest">
                    <span className="bg-white px-3 text-neutral-400 dark:bg-[#0B0D14] dark:text-neutral-500">
                      Or Access Role Portal
                    </span>
                  </div>
                </div>

                {/* Role / Network Access Links */}
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <Link
                    to="/admin/login"
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 px-2.5 py-2.5 font-semibold text-neutral-700 transition-colors hover:border-neutral-300 hover:bg-neutral-50 dark:border-white/12 dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                  >
                    <Building className="h-3.5 w-3.5 shrink-0 text-[#008F83]" />
                    <span className="truncate">Hospital</span>
                  </Link>
                  <Link
                    to="/register-driver"
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 px-2.5 py-2.5 font-semibold text-neutral-700 transition-colors hover:border-neutral-300 hover:bg-neutral-50 dark:border-white/12 dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                  >
                    <Truck className="h-3.5 w-3.5 shrink-0 text-[#F20D3A]" />
                    <span className="truncate">Driver Signup</span>
                  </Link>
                  <Link
                    to="/register-hospital"
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 px-2.5 py-2.5 font-semibold text-neutral-700 transition-colors hover:border-neutral-300 hover:bg-neutral-50 dark:border-white/12 dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                  >
                    <Building className="h-3.5 w-3.5 shrink-0 text-[#F20D3A]" />
                    <span className="truncate">Add Hospital</span>
                  </Link>
                </div>

                {/* Direct Guest Emergency Access (No email, password, or OTP required) */}
                {!isDriverPortal && (
                  <Link
                    to="/sos/guest"
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#F20D3A]/30 bg-[#F20D3A]/[0.06] px-3 py-2.5 text-xs font-bold text-[#C8062D] transition-colors hover:bg-[#F20D3A]/15 dark:border-[#F20D3A]/40 dark:bg-[#F20D3A]/12 dark:text-[#FF5C7D]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-[#F20D3A]" />
                    <span>Continue as Guest — Request Emergency Help (No Login/OTP)</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}

                {/* Registration Footer */}
                <p className="mt-7 text-center text-sm text-[#667085] dark:text-neutral-400">
                  {isDriverPortal ? 'New ambulance driver? ' : 'New to LifeLink? '}
                  <Link
                    to={isDriverPortal ? '/register-driver' : '/register'}
                    className="font-bold text-[#F20D3A] hover:text-[#A90025] hover:underline dark:text-[#FF4D70]"
                  >
                    {isDriverPortal ? 'Register as Driver' : 'Create an account'}
                  </Link>
                </p>
              </motion.div>
            )}
          </div>

          {/* Bottom Legal Stamp */}
          <div className="text-center text-[11px] text-neutral-400 dark:text-neutral-600">
            &copy; {new Date().getFullYear()} LifeLink Emergency Network.
            Protected clinical access.
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}

export default LoginPage;

