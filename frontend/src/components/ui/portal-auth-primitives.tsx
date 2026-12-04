"use client";

import * as React from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

/* ----------------------------------------------------- Brand Mark */

export const PortalBrandMark: React.FC<{
  tone?: "teal" | "crimson";
}> = ({ tone = "teal" }) => {
  const accentBg =
    tone === "crimson"
      ? "from-[#B8062B] to-[#F20D3A] shadow-[0_8px_22px_rgba(242,13,58,0.28)]"
      : "from-[#007368] to-[#008F83] shadow-[0_8px_22px_rgba(0,143,131,0.25)]";

  return (
    <span
      className={`relative inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${accentBg} text-white`}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path
          d="M9.5 3.5 H14.5 V9.5 H20.5 V14.5 H14.5 V20.5 H9.5 V14.5 H3.5 V9.5 H9.5 Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
};

/* ----------------------------------------------------- Ambient Backdrop */

export const PortalAmbientBackdrop: React.FC<{
  tone?: "teal" | "crimson";
}> = ({ tone = "teal" }) => {
  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Subtle top glow */}
      <motion.div
        animate={{ opacity: [0.55, 0.85, 0.55], scale: [0.98, 1.03, 0.98] }}
        transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
        className="absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full blur-[120px]"
        style={{
          background:
            tone === "crimson"
              ? "radial-gradient(circle, rgba(242,13,58,0.12), transparent 72%)"
              : "radial-gradient(circle, rgba(0,143,131,0.13), transparent 72%)",
        }}
      />
      <motion.div
        animate={{ opacity: [0.45, 0.75, 0.45], scale: [1.02, 0.98, 1.02] }}
        transition={{
          duration: 11,
          repeat: Infinity,
          ease: "easeInOut",
          delay: 1,
        }}
        className="absolute -bottom-24 -right-24 h-[420px] w-[420px] rounded-full blur-[120px]"
        style={{
          background:
            tone === "crimson"
              ? "radial-gradient(circle, rgba(15,23,42,0.18), transparent 72%)"
              : "radial-gradient(circle, rgba(242,13,58,0.08), transparent 72%)",
        }}
      />

      {/* Fine clinical grid overlay */}
      <div
        className="absolute inset-0 opacity-[0.35] dark:opacity-[0.14]"
        style={{
          backgroundImage:
            "radial-gradient(rgba(15,23,42,0.08) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      />

      {/* Restrained floating outline medical symbols */}
      <motion.svg
        viewBox="0 0 40 40"
        className="hidden md:block absolute left-[8%] top-[24%] h-9 w-9 fill-none stroke-slate-400/30 dark:stroke-white/10"
        strokeWidth="1.5"
        animate={{ y: [0, -7, 0] }}
        transition={{ duration: 6.5, repeat: Infinity, ease: "easeInOut" }}
      >
        <path d="M16 6 H24 V16 H34 V24 H24 V34 H16 V24 H6 V16 H16 Z" />
      </motion.svg>

      <motion.svg
        viewBox="0 0 120 36"
        className="hidden md:block absolute right-[7%] top-[22%] h-8 w-24 fill-none stroke-teal-600/20 dark:stroke-teal-400/15"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{ opacity: [0.4, 0.85, 0.4] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
      >
        <path d="M4 20 H34 L42 10 L50 28 L58 6 L66 26 L73 20 H116" />
      </motion.svg>

      <motion.svg
        viewBox="0 0 40 40"
        className="hidden lg:block absolute right-[10%] bottom-[16%] h-9 w-9 fill-none stroke-rose-500/20 dark:stroke-rose-400/15"
        strokeWidth="1.5"
        animate={{ y: [0, 6, 0] }}
        transition={{
          duration: 7.2,
          repeat: Infinity,
          ease: "easeInOut",
          delay: 0.8,
        }}
      >
        <path d="M20 5 L33 10 V19 C33 27 27.5 33 20 35 C12.5 33 7 27 7 19 V10 Z" />
      </motion.svg>
    </div>
  );
};

/* ----------------------------------------------------- Shell & Top Header */

export const PortalShell: React.FC<{
  children: React.ReactNode;
  tone?: "teal" | "crimson";
  topRight?: React.ReactNode;
  portalLabel?: string;
}> = ({ children, tone = "teal", topRight, portalLabel }) => {
  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen flex flex-col justify-between bg-[#F4F6F8] text-[#0F172A] transition-colors duration-300 dark:bg-[#07090F] dark:text-slate-100">
        <PortalAmbientBackdrop tone={tone} />

        {/* Consistent Top Utility Bar */}
        <header className="relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="group inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/85 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur-md transition-colors hover:bg-white hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/12"
            >
              <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
              <span className="hidden sm:inline">Overview</span>
            </Link>

            {portalLabel && (
              <div className="hidden sm:flex items-center gap-2 text-xs font-bold tracking-tight text-slate-700 dark:text-slate-300 truncate">
                <span className="h-4 w-px bg-slate-300 dark:bg-white/15" />
                <span className="truncate">{portalLabel}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {topRight}
            <ThemeToggle variant="dropdown" />
          </div>
        </header>

        {/* Main Content */}
        <main className="relative z-10 flex flex-1 flex-col justify-center px-4 py-4 sm:px-6 sm:py-8">
          {children}
        </main>

        {/* Footer */}
        <footer className="relative z-10 border-t border-slate-200/80 py-5 px-4 text-center text-[11px] text-slate-500 dark:border-white/10 dark:text-slate-500">
          LifeLink Emergency Care Platform &bull; Role-Verified Clinical Infrastructure
        </footer>
      </div>
    </MotionConfig>
  );
};

/* ----------------------------------------------------- Alert Banner */

export const PortalAlert: React.FC<{
  type?: "error" | "success";
  message: string;
}> = ({ type = "error", message }) => (
  <AnimatePresence>
    {message && (
      <motion.div
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        role={type === "error" ? "alert" : "status"}
        className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed ${
          type === "error"
            ? "border-[#F20D3A]/30 bg-rose-50 text-[#A90025] dark:border-[#F20D3A]/35 dark:bg-rose-950/35 dark:text-rose-300"
            : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
        }`}
      >
        {type === "error" ? (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F20D3A]" />
        ) : (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        )}
        <span className="font-medium">{message}</span>
      </motion.div>
    )}
  </AnimatePresence>
);

/* ----------------------------------------------------- Shared Field */

export interface PortalFieldProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  optionalTag?: string;
  icon?: React.ReactNode;
  accent?: "teal" | "crimson";
  labelRight?: React.ReactNode;
  fieldError?: string;
}

export const PortalField = React.forwardRef<HTMLInputElement, PortalFieldProps>(
  (
    {
      id,
      label,
      optionalTag,
      icon,
      accent = "teal",
      labelRight,
      fieldError,
      type = "text",
      className = "",
      ...props
    },
    ref,
  ) => {
    const [showPwd, setShowPwd] = React.useState(false);
    const isPassword = type === "password";
    const resolvedType = isPassword ? (showPwd ? "text" : "password") : type;

    const focusClasses =
      accent === "crimson"
        ? "focus:border-[#F20D3A] focus:ring-4 focus:ring-[#F20D3A]/12"
        : "focus:border-[#008F83] focus:ring-4 focus:ring-[#008F83]/12";

    return (
      <div className="w-full">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label
            htmlFor={id}
            className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
          >
            {label}{" "}
            {optionalTag && (
              <span className="font-normal normal-case tracking-normal text-slate-400">
                ({optionalTag})
              </span>
            )}
          </label>
          {labelRight}
        </div>

        <div className="relative">
          {icon && (
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
              {icon}
            </span>
          )}

          <input
            ref={ref}
            id={id}
            type={resolvedType}
            aria-invalid={Boolean(fieldError)}
            className={`h-11 w-full rounded-xl border bg-slate-50/80 text-sm text-[#0F172A] placeholder:text-slate-400 outline-none transition-all duration-200 focus:bg-white dark:bg-[#0D111A] dark:text-white dark:placeholder:text-slate-500 dark:focus:bg-[#121724] ${
              icon ? "pl-10" : "pl-3.5"
            } ${isPassword ? "pr-11" : "pr-3.5"} ${
              fieldError
                ? "border-[#F20D3A] ring-4 ring-[#F20D3A]/12"
                : `border-slate-200 dark:border-white/12 ${focusClasses}`
            } ${className}`}
            {...props}
          />

          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPwd((v) => !v)}
              aria-label={showPwd ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={showPwd ? "off" : "on"}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.14 }}
                  className="block"
                >
                  {showPwd ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </motion.span>
              </AnimatePresence>
            </button>
          )}
        </div>

        {fieldError && (
          <p className="mt-1.5 text-xs font-medium text-[#F20D3A]">
            {fieldError}
          </p>
        )}
      </div>
    );
  },
);

PortalField.displayName = "PortalField";

