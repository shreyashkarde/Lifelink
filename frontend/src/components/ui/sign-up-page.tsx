"use client";

import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  FileText,
  Heart,
  Lock,
  Mail,
  Phone,
  Shield,
  ShieldCheck,
  Smartphone,
  User,
} from "lucide-react";
import { HeartbeatLoader } from "./HeartbeatLoader";
import { ThemeToggle } from "./ThemeToggle";

export type VerificationMethod = "EMAIL" | "PHONE";

export interface CountryCodeOption {
  code: string;
  label: string;
  flag: string;
}

export interface SignUpFormValues {
  name: string;
  email: string;
  countryCode: string;
  rawPhone: string;
  verificationMethod: VerificationMethod;
  password: string;
  confirmPassword: string;
  bloodGroup: string;
  allergies: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  medicalNotes: string;
  acceptedTerms: boolean;
}

export interface SignUpPageProps {
  values: SignUpFormValues;
  countryCodes: CountryCodeOption[];
  onChange: <K extends keyof SignUpFormValues>(
    field: K,
    value: SignUpFormValues[K],
  ) => void;
  onSubmit: (e: React.FormEvent) => void;
  loading?: boolean;
  error?: string;
  /** Optional inline stage replacement (e.g. OtpScreen or VerificationSuccess) */
  stageSlot?: React.ReactNode;
  imageSrc?: string;
}

const BLOOD_GROUPS = [
  { value: "", label: "Select blood group (optional)" },
  { value: "A+", label: "A+" },
  { value: "A-", label: "A-" },
  { value: "B+", label: "B+" },
  { value: "B-", label: "B-" },
  { value: "AB+", label: "AB+" },
  { value: "AB-", label: "AB-" },
  { value: "O+", label: "O+" },
  { value: "O-", label: "O-" },
  { value: "UNKNOWN", label: "Unknown" },
];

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

function getPasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3;
  label: string;
  colorClass: string;
} {
  if (!password) {
    return {
      score: 0,
      label: "Enter password",
      colorClass: "bg-neutral-200 dark:bg-white/10",
    };
  }
  if (password.length < 12) {
    return {
      score: 1,
      label: "Too short (12+ chars required)",
      colorClass: "bg-[#F20D3A]",
    };
  }
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasNumberOrSymbol = /[\d\W]/.test(password);
  const variety = [hasLower, hasUpper, hasNumberOrSymbol].filter(Boolean).length;

  if (password.length >= 14 && variety >= 2) {
    return {
      score: 3,
      label: "Strong clinical password",
      colorClass: "bg-emerald-500",
    };
  }
  return {
    score: 2,
    label: "Meets 12-character policy",
    colorClass: "bg-amber-500",
  };
}

export function SignUpPage({
  values,
  countryCodes,
  onChange,
  onSubmit,
  loading = false,
  error = "",
  stageSlot,
  imageSrc = "/signup-emergency-hero.jpg",
}: SignUpPageProps) {
  const navigate = useNavigate();

  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [showMedicalProfile, setShowMedicalProfile] = React.useState(false);
  const [showPrivacySummary, setShowPrivacySummary] = React.useState(false);

  const isPasswordLongEnough = values.password.length >= 12;
  const doPasswordsMatch =
    values.password.length > 0 && values.password === values.confirmPassword;
  const allPasswordReqsMet = isPasswordLongEnough && doPasswordsMatch;
  const strength = getPasswordStrength(values.password);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen w-full flex flex-col lg:flex-row bg-[#F7F7F8] text-[#101010] dark:bg-[#0B0D14] dark:text-white transition-colors duration-300">
        {/* ================================================================
            LEFT PANEL — STICKY ON DESKTOP, COMPACT HERO ON MOBILE
           ================================================================ */}
        <aside className="relative w-full h-64 sm:h-72 lg:w-[46%] xl:w-[47%] lg:sticky lg:top-0 lg:h-screen shrink-0 overflow-hidden bg-[#0A0D15]">
          <motion.img
            src={imageSrc}
            alt="Emergency clinicians preparing patient care inside hospital department"
            initial={{ opacity: 0, scale: 1.05 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />

          {/* Cinematic Dark Navy + Subtle Red Vignette */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(8,11,18,0.72) 0%, rgba(9,12,20,0.42) 42%, rgba(8,10,16,0.95) 100%)",
            }}
          />
          <div
            className="pointer-events-none absolute -bottom-24 -left-16 h-80 w-80 rounded-full blur-[95px]"
            style={{
              background:
                "radial-gradient(circle, rgba(242,13,58,0.34), rgba(169,0,37,0.14), transparent 72%)",
            }}
          />

          {/* Top Bar: Back Button + Brand */}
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

          {/* Subtle Restrained Floating Medical Outline Symbols */}
          <div
            className="pointer-events-none hidden lg:block"
            aria-hidden="true"
          >
            {/* Medical Cross */}
            <motion.svg
              viewBox="0 0 36 36"
              className="absolute right-10 top-28 h-8 w-8 stroke-white/35 fill-none"
              strokeWidth="1.6"
              animate={{ y: [0, -6, 0], opacity: [0.35, 0.58, 0.35] }}
              transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
            >
              <path d="M14 5 H22 V14 H31 V22 H22 V31 H14 V22 H5 V14 H14 Z" />
            </motion.svg>

            {/* Shield */}
            <motion.svg
              viewBox="0 0 36 36"
              className="absolute left-9 top-32 h-7 w-7 stroke-[#FF4D70]/45 fill-none"
              strokeWidth="1.6"
              animate={{ y: [0, 5, 0], opacity: [0.38, 0.65, 0.38] }}
              transition={{
                duration: 6.2,
                repeat: Infinity,
                ease: "easeInOut",
                delay: 0.7,
              }}
            >
              <path d="M18 4 L30 9 V17 C30 24.5 24.8 30.2 18 32 C11.2 30.2 6 24.5 6 17 V9 Z" />
            </motion.svg>

            {/* Minimal Ambulance Outline */}
            <motion.svg
              viewBox="0 0 48 32"
              className="absolute right-12 top-[44%] h-7 w-10 stroke-white/30 fill-none"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              animate={{ x: [0, 4, 0], opacity: [0.28, 0.48, 0.28] }}
              transition={{
                duration: 6.8,
                repeat: Infinity,
                ease: "easeInOut",
                delay: 1.1,
              }}
            >
              <path d="M4 22 V10 C4 8.5 5.2 7 7 7 H27 V22" />
              <path d="M27 12 H36 L42 17 V22 H27" />
              <circle cx="13" cy="24" r="3.2" />
              <circle cx="35" cy="24" r="3.2" />
              <path d="M15.5 11.5 V17.5 M12.5 14.5 H18.5" />
            </motion.svg>
          </div>

          {/* Bottom Editorial Overlay */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.22 }}
            className="absolute inset-x-0 bottom-0 z-10 p-5 sm:p-8 lg:p-11"
          >
            <div className="mb-2.5 hidden sm:inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-[#F20D3A] shadow-[0_0_8px_rgba(242,13,58,0.9)] animate-pulse" />
              <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-white/90">
                LIFELINK — CARE BEYOND TIME.
              </span>
            </div>

            <h2 className="text-xl sm:text-2xl lg:text-[2rem] font-black leading-[1.15] tracking-tight text-white">
              Your Health. Your Safety.
              <br />
              <span className="text-[#FF365E]">One Connected Network.</span>
            </h2>

            <p className="mt-2.5 hidden sm:block max-w-md text-xs sm:text-sm leading-relaxed text-neutral-200/90">
              Create your secure medical identity and stay connected to
              emergency healthcare services.
            </p>

            {/* Animated Heartbeat / ECG Pulse Waveform */}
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
                  initial={{ pathLength: 0, opacity: 0.45 }}
                  animate={{
                    pathLength: [0, 1, 1],
                    opacity: [0.6, 1, 0.28],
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
        </aside>

        {/* ================================================================
            RIGHT PANEL — NATURAL DOCUMENT SCROLL REGISTRATION WORKSPACE
           ================================================================ */}
        <main className="flex-1 flex flex-col justify-between px-4 py-6 sm:px-8 sm:py-9 lg:px-12 xl:px-16">
          {/* Top Utility Row */}
          <div className="mx-auto flex w-full max-w-2xl items-center justify-between pb-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#F20D3A]/20 bg-[#F20D3A]/[0.06] px-3 py-1 text-[11px] font-bold tracking-[0.05em] text-[#C8062D] dark:border-[#F20D3A]/30 dark:bg-[#F20D3A]/12 dark:text-[#FF5C7D]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#F20D3A]" />
              <span>Secure Patient Registration</span>
            </div>

            <div className="flex items-center gap-3">
              <ThemeToggle variant="icon-toggle" />
              <Link
                to="/login"
                className="text-xs font-bold text-[#101010] hover:text-[#F20D3A] dark:text-neutral-200 dark:hover:text-[#FF4D70]"
              >
                Sign In
              </Link>
            </div>
          </div>

          {/* Main Registration / OTP / Success Card */}
          <div className="mx-auto w-full max-w-2xl py-2">
            {stageSlot ? (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
                className="mx-auto max-w-lg"
              >
                {stageSlot}
              </motion.div>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="rounded-3xl border border-neutral-200/90 bg-white p-5 sm:p-9 shadow-[0_20px_50px_rgba(16,16,16,0.06)] dark:border-white/10 dark:bg-[#11131C] dark:shadow-[0_20px_55px_rgba(0,0,0,0.45)]"
              >
                {/* Heading */}
                <div className="mb-7">
                  <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[#101010] dark:text-white">
                    Create Your LifeLink Account
                  </h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#667085] dark:text-neutral-400">
                    Join a connected healthcare network designed to support you
                    when every second matters.
                  </p>
                </div>

                {/* Global Form Error Banner */}
                <AnimatePresence>
                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      role="alert"
                      className="mb-6 flex items-start gap-2.5 rounded-xl border border-[#F20D3A]/30 bg-rose-50 p-3.5 text-xs sm:text-sm text-[#A90025] dark:border-[#F20D3A]/35 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F20D3A]" />
                      <span className="leading-relaxed font-medium">{error}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                <form onSubmit={onSubmit} noValidate className="space-y-6">
                  {/* SECTION 1: PERSONAL INFORMATION */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-neutral-100 pb-2 dark:border-white/10">
                      <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#667085] dark:text-neutral-400">
                        Personal Information
                      </span>
                      <span className="text-[11px] text-neutral-400">
                        * Required fields
                      </span>
                    </div>

                    {/* Full Legal Name (Full Width) */}
                    <div>
                      <label
                        htmlFor="reg-full-name"
                        className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300"
                      >
                        Full Legal Name *
                      </label>
                      <div className="relative">
                        <input
                          id="reg-full-name"
                          type="text"
                          required
                          autoComplete="name"
                          value={values.name}
                          onChange={(e) => onChange("name", e.target.value)}
                          placeholder="Enter your full legal name"
                          className="h-11 w-full rounded-xl border border-neutral-300 bg-neutral-50/70 pl-10 pr-4 text-sm text-[#101010] placeholder:text-neutral-400 outline-none transition-all duration-200 focus:border-[#F20D3A] focus:bg-white focus:ring-4 focus:ring-[#F20D3A]/12 dark:border-white/15 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#F20D3A] dark:focus:bg-white/[0.07]"
                        />
                        <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                      </div>
                    </div>

                    {/* Email & Mobile Grid */}
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {/* Email Address */}
                      <div>
                        <label
                          htmlFor="reg-email"
                          className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300"
                        >
                          Email Address *
                        </label>
                        <div className="relative">
                          <input
                            id="reg-email"
                            type="email"
                            required
                            autoComplete="email"
                            value={values.email}
                            onChange={(e) => onChange("email", e.target.value)}
                            placeholder="name@example.com"
                            className="h-11 w-full rounded-xl border border-neutral-300 bg-neutral-50/70 pl-10 pr-4 text-sm text-[#101010] placeholder:text-neutral-400 outline-none transition-all duration-200 focus:border-[#F20D3A] focus:bg-white focus:ring-4 focus:ring-[#F20D3A]/12 dark:border-white/15 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#F20D3A] dark:focus:bg-white/[0.07]"
                          />
                          <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                        </div>
                      </div>

                      {/* Mobile Phone with Country Code */}
                      <div>
                        <label
                          htmlFor="reg-phone"
                          className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300"
                        >
                          Mobile Phone{" "}
                          {values.verificationMethod === "PHONE"
                            ? "*"
                            : "(Recommended)"}
                        </label>
                        <div className="flex gap-2">
                          <select
                            aria-label="Country code"
                            value={values.countryCode}
                            onChange={(e) =>
                              onChange("countryCode", e.target.value)
                            }
                            className="h-11 shrink-0 rounded-xl border border-neutral-300 bg-neutral-50/70 px-2.5 text-xs font-mono text-[#101010] outline-none transition-all focus:border-[#F20D3A] focus:ring-4 focus:ring-[#F20D3A]/12 dark:border-white/15 dark:bg-white/[0.04] dark:text-white"
                          >
                            {countryCodes.map((c) => (
                              <option
                                key={c.code}
                                value={c.code}
                                className="dark:bg-[#11131C]"
                              >
                                {c.flag} {c.code}
                              </option>
                            ))}
                          </select>
                          <div className="relative flex-1 min-w-0">
                            <input
                              id="reg-phone"
                              type="tel"
                              autoComplete="tel-national"
                              required={values.verificationMethod === "PHONE"}
                              value={values.rawPhone}
                              onChange={(e) =>
                                onChange(
                                  "rawPhone",
                                  e.target.value.replace(/[^0-9]/g, ""),
                                )
                              }
                              placeholder="10-digit mobile"
                              className="h-11 w-full rounded-xl border border-neutral-300 bg-neutral-50/70 pl-9 pr-3 text-sm font-mono text-[#101010] placeholder:text-neutral-400 outline-none transition-all duration-200 focus:border-[#F20D3A] focus:bg-white focus:ring-4 focus:ring-[#F20D3A]/12 dark:border-white/15 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#F20D3A] dark:focus:bg-white/[0.07]"
                            />
                            <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SECTION 2: VERIFICATION METHOD */}
                  <div>
                    <span
                      id="verification-method-label"
                      className="mb-2.5 block text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300"
                    >
                      Choose Preferred Verification Method *
                    </span>
                    <div
                      role="radiogroup"
                      aria-labelledby="verification-method-label"
                      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                    >
                      {/* Email OTP */}
                      <motion.button
                        type="button"
                        role="radio"
                        aria-checked={values.verificationMethod === "EMAIL"}
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.99 }}
                        onClick={() => onChange("verificationMethod", "EMAIL")}
                        className={`relative flex items-start gap-3 rounded-2xl border p-4 text-left transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F20D3A] ${
                          values.verificationMethod === "EMAIL"
                            ? "border-[#F20D3A] bg-rose-50/75 ring-4 ring-[#F20D3A]/12 shadow-sm dark:border-[#F20D3A] dark:bg-[#F20D3A]/12"
                            : "border-neutral-200 bg-neutral-50/60 hover:border-neutral-300 hover:bg-neutral-50 dark:border-white/12 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                            values.verificationMethod === "EMAIL"
                              ? "bg-[#F20D3A] text-white"
                              : "bg-neutral-200 text-neutral-600 dark:bg-white/10 dark:text-neutral-300"
                          }`}
                        >
                          <Mail className="h-4.5 w-4.5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-[#101010] dark:text-white">
                              Email OTP
                            </span>
                            {values.verificationMethod === "EMAIL" && (
                              <span className="rounded-full bg-[#F20D3A]/12 px-2 py-0.5 text-[10px] font-bold text-[#C8062D] dark:bg-[#F20D3A]/25 dark:text-[#FF708D]">
                                Selected
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-normal text-[#667085] dark:text-neutral-400">
                            Receive a 6-digit verification code in your email.
                          </p>
                        </div>
                      </motion.button>

                      {/* SMS Phone OTP */}
                      <motion.button
                        type="button"
                        role="radio"
                        aria-checked={values.verificationMethod === "PHONE"}
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.99 }}
                        onClick={() => onChange("verificationMethod", "PHONE")}
                        className={`relative flex items-start gap-3 rounded-2xl border p-4 text-left transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#008F83] ${
                          values.verificationMethod === "PHONE"
                            ? "border-[#008F83] bg-teal-50/75 ring-4 ring-[#008F83]/15 shadow-sm dark:border-[#008F83] dark:bg-[#008F83]/15"
                            : "border-neutral-200 bg-neutral-50/60 hover:border-neutral-300 hover:bg-neutral-50 dark:border-white/12 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                            values.verificationMethod === "PHONE"
                              ? "bg-[#008F83] text-white"
                              : "bg-neutral-200 text-neutral-600 dark:bg-white/10 dark:text-neutral-300"
                          }`}
                        >
                          <Smartphone className="h-4.5 w-4.5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-[#101010] dark:text-white">
                              SMS Phone OTP
                            </span>
                            {values.verificationMethod === "PHONE" && (
                              <span className="rounded-full bg-[#008F83]/15 px-2 py-0.5 text-[10px] font-bold text-[#007368] dark:bg-[#008F83]/25 dark:text-teal-300">
                                Selected
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-normal text-[#667085] dark:text-neutral-400">
                            Receive a 6-digit verification code on your mobile.
                          </p>
                        </div>
                      </motion.button>
                    </div>
                  </div>

                  {/* SECTION 3: PASSWORD SETUP */}
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {/* Create Password */}
                      <div>
                        <label
                          htmlFor="reg-password"
                          className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300"
                        >
                          Create Password *
                        </label>
                        <div className="relative">
                          <input
                            id="reg-password"
                            type={showPassword ? "text" : "password"}
                            required
                            autoComplete="new-password"
                            value={values.password}
                            onChange={(e) =>
                              onChange("password", e.target.value)
                            }
                            placeholder="Minimum 12 characters"
                            className="h-11 w-full rounded-xl border border-neutral-300 bg-neutral-50/70 pl-10 pr-11 text-sm text-[#101010] placeholder:text-neutral-400 outline-none transition-all duration-200 focus:border-[#F20D3A] focus:bg-white focus:ring-4 focus:ring-[#F20D3A]/12 dark:border-white/15 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#F20D3A] dark:focus:bg-white/[0.07]"
                          />
                          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                          <button
                            type="button"
                            onClick={() => setShowPassword((p) => !p)}
                            aria-label={
                              showPassword ? "Hide password" : "Show password"
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
                          >
                            <AnimatePresence mode="wait" initial={false}>
                              <motion.span
                                key={showPassword ? "hide-1" : "show-1"}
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
                      </div>

                      {/* Confirm Password */}
                      <div>
                        <label
                          htmlFor="reg-confirm-password"
                          className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300"
                        >
                          Confirm Password *
                        </label>
                        <div className="relative">
                          <input
                            id="reg-confirm-password"
                            type={showConfirmPassword ? "text" : "password"}
                            required
                            autoComplete="new-password"
                            value={values.confirmPassword}
                            onChange={(e) =>
                              onChange("confirmPassword", e.target.value)
                            }
                            placeholder="Re-enter password"
                            className="h-11 w-full rounded-xl border border-neutral-300 bg-neutral-50/70 pl-10 pr-11 text-sm text-[#101010] placeholder:text-neutral-400 outline-none transition-all duration-200 focus:border-[#F20D3A] focus:bg-white focus:ring-4 focus:ring-[#F20D3A]/12 dark:border-white/15 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#F20D3A] dark:focus:bg-white/[0.07]"
                          />
                          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword((p) => !p)}
                            aria-label={
                              showConfirmPassword
                                ? "Hide confirm password"
                                : "Show confirm password"
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
                          >
                            <AnimatePresence mode="wait" initial={false}>
                              <motion.span
                                key={showConfirmPassword ? "hide-2" : "show-2"}
                                initial={{ opacity: 0, scale: 0.85 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.85 }}
                                transition={{ duration: 0.14 }}
                                className="block"
                              >
                                {showConfirmPassword ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </motion.span>
                            </AnimatePresence>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Password Strength & Requirement Feedback */}
                    <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50/80 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                      <div className="mb-2 flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-neutral-600 dark:text-neutral-400">
                          Password Strength
                        </span>
                        <span
                          className={`font-bold ${
                            strength.score === 3
                              ? "text-emerald-600 dark:text-emerald-400"
                              : strength.score === 2
                                ? "text-amber-600 dark:text-amber-400"
                                : strength.score === 1
                                  ? "text-[#F20D3A]"
                                  : "text-neutral-400"
                          }`}
                        >
                          {strength.label}
                        </span>
                      </div>

                      <div className="mb-3 grid grid-cols-3 gap-1.5">
                        {[1, 2, 3].map((lvl) => (
                          <span
                            key={lvl}
                            className={`h-1.5 rounded-full transition-colors duration-300 ${
                              strength.score >= lvl
                                ? strength.colorClass
                                : "bg-neutral-200 dark:bg-white/10"
                            }`}
                          />
                        ))}
                      </div>

                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 text-xs">
                        <div
                          className={`flex items-center gap-1.5 ${
                            isPasswordLongEnough
                              ? "font-semibold text-emerald-600 dark:text-emerald-400"
                              : "text-neutral-500 dark:text-neutral-400"
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>12+ characters</span>
                        </div>
                        <div
                          className={`flex items-center gap-1.5 ${
                            doPasswordsMatch
                              ? "font-semibold text-emerald-600 dark:text-emerald-400"
                              : "text-neutral-500 dark:text-neutral-400"
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Passwords match</span>
                        </div>
                        <div
                          className={`flex items-center gap-1.5 ${
                            allPasswordReqsMet
                              ? "font-semibold text-emerald-600 dark:text-emerald-400"
                              : "text-neutral-500 dark:text-neutral-400"
                          }`}
                        >
                          <Shield className="h-3.5 w-3.5 shrink-0" />
                          <span>Policy satisfied</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SECTION 4: COLLAPSIBLE EMERGENCY HEALTH PROFILE (OPTIONAL) */}
                  <div className="overflow-hidden rounded-2xl border border-neutral-200/90 bg-neutral-50/60 dark:border-white/12 dark:bg-white/[0.03]">
                    <button
                      type="button"
                      aria-expanded={showMedicalProfile}
                      onClick={() => setShowMedicalProfile((prev) => !prev)}
                      className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-neutral-100/70 dark:hover:bg-white/[0.05] cursor-pointer"
                    >
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F20D3A]/12 text-[#F20D3A]">
                          <Heart className="h-4.5 w-4.5" />
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[#101010] dark:text-white">
                              Emergency Health Profile
                            </span>
                            <span className="rounded-full bg-neutral-200/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                              Optional
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-[#667085] dark:text-neutral-400">
                            Help emergency responders access important medical
                            information when needed.
                          </p>
                        </div>
                      </div>
                      <motion.span
                        animate={{ rotate: showMedicalProfile ? 180 : 0 }}
                        transition={{ duration: 0.2 }}
                        className="shrink-0 text-neutral-500"
                      >
                        <ChevronDown className="h-4.5 w-4.5" />
                      </motion.span>
                    </button>

                    <AnimatePresence initial={false}>
                      {showMedicalProfile && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="space-y-4 border-t border-neutral-200/80 p-4 sm:p-5 dark:border-white/10">
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                              {/* Blood Group */}
                              <div>
                                <label
                                  htmlFor="reg-blood-group"
                                  className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                                >
                                  Blood Group{" "}
                                  <span className="font-normal text-neutral-400">
                                    (Optional)
                                  </span>
                                </label>
                                <select
                                  id="reg-blood-group"
                                  value={values.bloodGroup}
                                  onChange={(e) =>
                                    onChange("bloodGroup", e.target.value)
                                  }
                                  className="h-10 w-full rounded-xl border border-neutral-300 bg-white px-3 text-xs font-medium text-[#101010] outline-none focus:border-[#F20D3A] focus:ring-2 focus:ring-[#F20D3A]/15 dark:border-white/15 dark:bg-[#171A24] dark:text-white"
                                >
                                  {BLOOD_GROUPS.map((bg) => (
                                    <option key={bg.value} value={bg.value}>
                                      {bg.label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {/* Known Drug/Food Allergies */}
                              <div>
                                <label
                                  htmlFor="reg-allergies"
                                  className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                                >
                                  Known Drug/Food Allergies{" "}
                                  <span className="font-normal text-neutral-400">
                                    (Optional)
                                  </span>
                                </label>
                                <input
                                  id="reg-allergies"
                                  type="text"
                                  value={values.allergies}
                                  onChange={(e) =>
                                    onChange("allergies", e.target.value)
                                  }
                                  placeholder="List any known allergies"
                                  className="h-10 w-full rounded-xl border border-neutral-300 bg-white px-3 text-xs text-[#101010] placeholder:text-neutral-400 outline-none focus:border-[#F20D3A] focus:ring-2 focus:ring-[#F20D3A]/15 dark:border-white/15 dark:bg-[#171A24] dark:text-white"
                                />
                              </div>

                              {/* Emergency Contact Name */}
                              <div>
                                <label
                                  htmlFor="reg-ec-name"
                                  className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                                >
                                  Emergency Contact Name{" "}
                                  <span className="font-normal text-neutral-400">
                                    (Optional)
                                  </span>
                                </label>
                                <input
                                  id="reg-ec-name"
                                  type="text"
                                  value={values.emergencyContactName}
                                  onChange={(e) =>
                                    onChange(
                                      "emergencyContactName",
                                      e.target.value,
                                    )
                                  }
                                  placeholder="Contact full name"
                                  className="h-10 w-full rounded-xl border border-neutral-300 bg-white px-3 text-xs text-[#101010] placeholder:text-neutral-400 outline-none focus:border-[#F20D3A] focus:ring-2 focus:ring-[#F20D3A]/15 dark:border-white/15 dark:bg-[#171A24] dark:text-white"
                                />
                              </div>

                              {/* Emergency Contact Phone */}
                              <div>
                                <label
                                  htmlFor="reg-ec-phone"
                                  className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                                >
                                  Emergency Contact Phone{" "}
                                  <span className="font-normal text-neutral-400">
                                    (Optional)
                                  </span>
                                </label>
                                <input
                                  id="reg-ec-phone"
                                  type="tel"
                                  value={values.emergencyContactPhone}
                                  onChange={(e) =>
                                    onChange(
                                      "emergencyContactPhone",
                                      e.target.value,
                                    )
                                  }
                                  placeholder="Phone number with country code"
                                  className="h-10 w-full rounded-xl border border-neutral-300 bg-white px-3 text-xs font-mono text-[#101010] placeholder:text-neutral-400 outline-none focus:border-[#F20D3A] focus:ring-2 focus:ring-[#F20D3A]/15 dark:border-white/15 dark:bg-[#171A24] dark:text-white"
                                />
                              </div>
                            </div>

                            {/* Medical Notes */}
                            <div>
                              <label
                                htmlFor="reg-medical-notes"
                                className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                              >
                                <FileText className="h-3.5 w-3.5 text-[#008F83]" />
                                <span>
                                  Medical Notes (Conditions, Inhalers, Implants){" "}
                                  <span className="font-normal text-neutral-400">
                                    (Optional)
                                  </span>
                                </span>
                              </label>
                              <input
                                id="reg-medical-notes"
                                type="text"
                                value={values.medicalNotes}
                                onChange={(e) =>
                                  onChange("medicalNotes", e.target.value)
                                }
                                placeholder="Important chronic conditions or medical devices"
                                className="h-10 w-full rounded-xl border border-neutral-300 bg-white px-3 text-xs text-[#101010] placeholder:text-neutral-400 outline-none focus:border-[#F20D3A] focus:ring-2 focus:ring-[#F20D3A]/15 dark:border-white/15 dark:bg-[#171A24] dark:text-white"
                              />
                            </div>

                            {/* Clear Storage & Usage Explanation */}
                            <p className="rounded-xl border border-neutral-200/80 bg-white/80 p-3 text-[11px] leading-relaxed text-[#667085] dark:border-white/10 dark:bg-white/[0.03] dark:text-neutral-400">
                              <strong className="text-[#101010] dark:text-neutral-200">
                                How emergency data is stored &amp; used:
                              </strong>{" "}
                              Provided details are saved as patient-reported entries on
                              your LifeLink Patient Profile and can be viewed or
                              updated anytime in your Medical ID. When you initiate
                              SOS, permitted emergency dispatchers, paramedics, and
                              the receiving hospital receive this context alongside
                              your request.
                            </p>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* SECTION 5: TERMS CONSENT */}
                  <div className="space-y-2">
                    <div className="flex items-start gap-2.5 pt-1">
                      <input
                        type="checkbox"
                        id="acceptedTerms"
                        checked={values.acceptedTerms}
                        onChange={(e) =>
                          onChange("acceptedTerms", e.target.checked)
                        }
                        className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-[#F20D3A] accent-[#F20D3A] focus:ring-[#F20D3A] cursor-pointer"
                      />
                      <label
                        htmlFor="acceptedTerms"
                        className="text-xs leading-relaxed text-[#667085] dark:text-neutral-400 cursor-pointer"
                      >
                        I agree to the{" "}
                        <button
                          type="button"
                          onClick={() => setShowPrivacySummary((v) => !v)}
                          className="font-bold text-[#F20D3A] underline hover:text-[#A90025] dark:text-[#FF4D70] cursor-pointer"
                        >
                          LifeLink Emergency Terms of Service &amp; Privacy
                          Notice
                        </button>{" "}
                        and consent to my emergency health data being shared with
                        verified dispatchers and clinical responders during
                        critical medical coordination.
                      </label>
                    </div>

                    <AnimatePresence>
                      {showPrivacySummary && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-[11px] leading-relaxed text-[#667085] dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-400"
                        >
                          LifeLink collects only your registration identity,
                          verification details, and optional Medical ID fields
                          needed to coordinate emergency response, hospital admission,
                          and OPD booking requests. You control optional medical
                          disclosures from your Patient Dashboard after signup.
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* SUBMIT CTA */}
                  <motion.button
                    type="submit"
                    disabled={loading}
                    whileHover={loading ? undefined : { y: -1 }}
                    whileTap={loading ? undefined : { scale: 0.99 }}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F20D3A] to-[#C8062D] px-5 text-sm font-bold text-white shadow-[0_12px_28px_rgba(242,13,58,0.28)] transition-all hover:shadow-[0_16px_34px_rgba(242,13,58,0.42)] disabled:cursor-not-allowed disabled:opacity-65 cursor-pointer"
                  >
                    {loading ? (
                      <div className="flex items-center gap-2.5">
                        <HeartbeatLoader size="small" />
                        <span>Preparing Verification...</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span>Create My Account</span>
                        <ArrowRight className="h-4 w-4" />
                      </div>
                    )}
                  </motion.button>
                </form>

                {/* LOGIN LINK FOOTER */}
                <p className="mt-7 border-t border-neutral-100 pt-5 text-center text-sm text-[#667085] dark:border-white/10 dark:text-neutral-400">
                  Already have a LifeLink account?{" "}
                  <Link
                    to="/login"
                    className="font-bold text-[#F20D3A] hover:text-[#A90025] hover:underline dark:text-[#FF4D70]"
                  >
                    Sign In
                  </Link>
                </p>
              </motion.div>
            )}
          </div>

          {/* Bottom Legal Footer */}
          <div className="mx-auto w-full max-w-2xl pt-6 text-center text-[11px] text-neutral-400 dark:text-neutral-600">
            &copy; {new Date().getFullYear()} LifeLink Emergency Network.
            Certified DPDP &amp; HIPAA aligned clinical access.
          </div>
        </main>
      </div>
    </MotionConfig>
  );
}

export default SignUpPage;

