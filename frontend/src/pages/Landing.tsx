import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useAuth } from "../context/AuthContext";
import {
  Activity,
  Ambulance,
  ArrowRight,
  Bot,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardPlus,
  HeartPulse,
  Hospital,
  IdCard,
  Lock,
  Menu,
  Navigation,
  PhoneCall,
  Radio,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import { MascotPortfolioHero } from "../components/ui/mascot-portfolio-hero";
import { SystemHealthModal } from "../components/ui/SystemHealthModal";
import { ThemeToggle } from "../components/ui/ThemeToggle";

/* ----------------------------------------------------- Decorative Sketch Icons */

const BackgroundMedicalMarks: React.FC<{ variant?: "light" | "subtle" }> = ({
  variant = "subtle",
}) => {
  const strokeClass =
    variant === "light"
      ? "stroke-neutral-400/35 dark:stroke-white/10"
      : "stroke-neutral-500/25 dark:stroke-white/[0.08]";

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Top-left subtle stethoscope curve */}
      <svg
        viewBox="0 0 80 80"
        className={`absolute -left-2 top-10 h-16 w-16 -rotate-12 fill-none ${strokeClass}`}
        strokeWidth="1.6"
      >
        <path d="M22 14 V34 C22 46 32 54 42 54 C52 54 58 46 58 34 V26" />
        <circle cx="58" cy="22" r="5" />
        <path d="M40 54 V66 C40 70 46 72 52 70" />
      </svg>

      {/* Top-right medical cross outline */}
      <svg
        viewBox="0 0 64 64"
        className={`absolute right-8 top-12 h-12 w-12 rotate-12 fill-none ${strokeClass}`}
        strokeWidth="1.6"
      >
        <path d="M26 10 H38 V26 H54 V38 H38 V54 H26 V38 H10 V26 H26 Z" />
      </svg>

      {/* Bottom-right ECG line sketch */}
      <svg
        viewBox="0 0 120 40"
        className={`hidden md:block absolute right-14 bottom-10 h-10 w-28 fill-none stroke-[#F20D3A]/20 dark:stroke-[#F20D3A]/25`}
        strokeWidth="1.6"
      >
        <path
          d="M4 22 H34 L42 10 L50 32 L59 6 L68 28 L75 22 H116"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

/* ----------------------------------------------------- Brand Emblem */

const LifeLinkMark: React.FC<{ size?: "sm" | "md" }> = ({ size = "md" }) => {
  const dim = size === "sm" ? "h-8 w-8 rounded-lg" : "h-9 w-9 rounded-xl";
  return (
    <span
      className={`relative inline-flex ${dim} items-center justify-center bg-gradient-to-br from-[#2B0A12] via-[#171820] to-[#0D0E13] border border-white/15 shadow-[0_6px_18px_rgba(242,13,58,0.28)]`}
    >
      <span className="absolute inset-0 rounded-xl bg-[#F20D3A]/15 blur-[4px]" />
      <svg viewBox="0 0 24 24" className="relative h-5 w-5">
        <path
          d="M9.5 3.5 H14.5 V9.5 H20.5 V14.5 H14.5 V20.5 H9.5 V14.5 H3.5 V9.5 H9.5 Z"
          fill="#F20D3A"
        />
      </svg>
    </span>
  );
};

/* ----------------------------------------------------- Reveal Wrapper */

const RevealSection: React.FC<{
  children: React.ReactNode;
  id?: string;
  className?: string;
}> = ({ children, id, className = "" }) => (
  <motion.section
    id={id}
    initial={{ opacity: 0, y: 26 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: 0.14 }}
    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
    className={`relative ${className}`}
  >
    {children}
  </motion.section>
);

/* ----------------------------------------------------- Main Landing Page */

export default function Landing() {
  const navigate = useNavigate();
  const { loginAsGuest } = useAuth();
  const [guestLoading, setGuestLoading] = useState(false);
  const [demoError, setDemoError] = useState('');

  const handleGuestEntry = async () => {
    if (guestLoading) return;
    setDemoError('');
    setGuestLoading(true);
    try {
      await loginAsGuest();
      navigate('/patient');
    } catch (err: unknown) {
      setDemoError(err instanceof Error ? err.message : 'Unable to start guest session.');
    } finally {
      setGuestLoading(false);
    }
  };
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [activeSolutionIdx, setActiveSolutionIdx] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 28);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const openNaniAssistant = () => {
    window.dispatchEvent(new CustomEvent("lifelink:open-nani"));
  };

  /* ---- Data Definitions (Zero fabricated metrics) ---- */

  const heroPortals = [
    {
      title: "Patient Portal",
      description:
        "Trigger emergency SOS, manage records and book appointments.",
      route: "/patient",
      featured: true,
      icon: Users,
    },
    {
      title: "Ambulance Driver",
      description:
        "Accept requests, update status and coordinate with hospitals.",
      route: "/driver",
      featured: false,
      icon: Ambulance,
    },
    {
      title: "Hospital Admin",
      description:
        "Manage wards, admissions and coordinate emergency care.",
      route: "/hospital",
      featured: false,
      icon: Building2,
    },
    {
      title: "Doctor Portal",
      description:
        "Manage OPD consultations, digital prescriptions, and on-call cases.",
      route: "/doctor/dashboard",
      featured: false,
      icon: Stethoscope,
    },
    {
      title: "Super Administrator",
      description:
        "Oversee platform operations, access and system diagnostics.",
      route: "/super-admin",
      featured: false,
      icon: ShieldCheck,
    },
  ];

  const workflowSteps = [
    {
      step: "01",
      title: "Emergency Initiation",
      summary:
        "Patients or bystanders trigger SOS directly with location and essential clinical context from any device.",
      icon: PhoneCall,
      accent: "#F20D3A",
    },
    {
      step: "02",
      title: "Responder Dispatch",
      summary:
        "Available ambulance drivers receive structured incident briefs, navigation guidance, and live status controls.",
      icon: Ambulance,
      accent: "#F20D3A",
    },
    {
      step: "03",
      title: "Hospital Coordination",
      summary:
        "Receiving hospitals review incoming trauma notes and align emergency wards ahead of arrival.",
      icon: Hospital,
      accent: "#008F83",
    },
    {
      step: "04",
      title: "Continuity of Care",
      summary:
        "Digital Medical ID, OPD scheduling, and admission tracking keep patients and clinicians synchronized.",
      icon: HeartPulse,
      accent: "#008F83",
    },
  ];

  const coordinationSolutions = [
    {
      tag: "SOS RESPONSE",
      title: "Guided Emergency SOS Intake",
      detail:
        "Single-tap emergency activation routes directly into Patient SOS with medical profile visibility and live dispatch handoff.",
      bullets: [
        "Direct emergency SOS workflow launch",
        "Medical ID summary for first responders",
        "Synchronized incident updates across portals",
      ],
      cta: "Launch Emergency SOS",
      action: () => navigate("/patient?sos=open"),
      icon: PhoneCall,
    },
    {
      tag: "FLEET & RESPONDERS",
      title: "Ambulance Dispatch & Field Updates",
      detail:
        "Built for rapid roadside execution — clear trip acceptance, status progression, and destination hospital visibility.",
      bullets: [
        "Structured request acceptance and handoff",
        "Operator & driver coordination workflows",
        "Direct hospital destination visibility",
      ],
      cta: "Open Driver Portal",
      action: () => navigate("/driver"),
      icon: Navigation,
    },
    {
      tag: "HOSPITAL INTAKE",
      title: "Emergency Ward & Bed Coordination",
      detail:
        "Hospital administrators manage incoming cases, ward readiness, staff sign-in, and department admissions in one workspace.",
      bullets: [
        "Incoming SOS and ambulance arrival board",
        "Ward and intake resource oversight",
        "Dedicated onboarding for partner hospitals",
      ],
      cta: "Open Hospital Admin",
      action: () => navigate("/hospital"),
      icon: Building2,
    },
    {
      tag: "CLINICAL CONTINUITY",
      title: "Medical ID & OPD Appointments",
      detail:
        "Patients retain portable allergies, blood group, emergency contacts, and scheduled consultations alongside emergency care.",
      bullets: [
        "Portable emergency Medical ID card",
        "Appointment scheduling and visit records",
        "Role-verified patient account security",
      ],
      cta: "Open Medical ID",
      action: () => navigate("/medical-id"),
      icon: IdCard,
    },
  ];

  const fullDirectoryLinks = [
    {
      label: "Patient Portal",
      sub: "Emergency SOS, Medical ID & OPD bookings",
      to: "/patient",
      icon: Users,
      accent: "text-[#F20D3A]",
    },
    {
      label: "Ambulance Driver Portal",
      sub: "Accept dispatches & field route updates",
      to: "/driver",
      icon: Ambulance,
      accent: "text-[#F20D3A]",
    },
    {
      label: "Hospital Admin Portal",
      sub: "Admissions, ward coordination & triage",
      to: "/hospital",
      icon: Building2,
      accent: "text-[#008F83]",
    },
    {
      label: "Doctor Workstation",
      sub: "OPD appointments, clinical charts & prescriptions",
      to: "/doctor/dashboard",
      icon: Stethoscope,
      accent: "text-teal-600",
    },
    {
      label: "Dispatch Operator Console",
      sub: "Central dispatch & fleet coordination",
      to: "/operator",
      icon: Radio,
      accent: "text-[#F20D3A]",
    },
    {
      label: "Super Administrator",
      sub: "Platform governance & hospital approvals",
      to: "/super-admin",
      icon: ShieldCheck,
      accent: "text-[#101010] dark:text-white",
    },
    {
      label: "Register Partner Hospital",
      sub: "Onboard clinical facilities to LifeLink",
      to: "/register-hospital",
      icon: ClipboardPlus,
      accent: "text-[#008F83]",
    },
  ];

  const activeSolution = coordinationSolutions[activeSolutionIdx];
  const ActiveSolutionIcon = activeSolution.icon;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#ECEBE9] text-[#101010] transition-colors duration-300 dark:bg-[#090A0E] dark:text-white">
        {/* ============================================================
            FLOATING DARK GLASS NAVBAR (Matches Reference Header)
           ============================================================ */}
        <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-6 lg:px-10">
          <nav
            aria-label="Primary Navigation"
            className={`mx-auto flex max-w-[1320px] items-center justify-between rounded-2xl border px-4 py-2.5 transition-all duration-300 ${scrolled
                ? "border-white/15 bg-neutral-950/90 shadow-[0_18px_45px_rgba(0,0,0,0.42)] backdrop-blur-xl"
                : "border-white/20 bg-neutral-900/72 shadow-[0_12px_34px_rgba(0,0,0,0.22)] backdrop-blur-lg"
              }`}
          >
            {/* Brand Left */}
            <Link
              to="/"
              className="flex shrink-0 items-center gap-2.5 text-left group focus:outline-none"
            >
              <LifeLinkMark />
              <div className="leading-none whitespace-nowrap">
                <span className="block text-sm font-black tracking-[0.06em] text-white">
                  LIFELINK
                </span>
                <span className="block text-[9px] font-medium tracking-[0.2em] text-neutral-300/80 uppercase mt-0.5">
                  CARE BEYOND TIME
                </span>
              </div>
            </Link>

            {/* Center Links */}
            <div className="hidden lg:flex items-center gap-6 text-xs font-medium text-neutral-200 whitespace-nowrap">
              <button
                type="button"
                onClick={() => scrollToSection("solutions")}
                className="transition-colors hover:text-white cursor-pointer whitespace-nowrap"
              >
                Solutions
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("portals")}
                className="transition-colors hover:text-white cursor-pointer whitespace-nowrap"
              >
                Portals
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("documentation")}
                className="transition-colors hover:text-white cursor-pointer whitespace-nowrap"
              >
                Docs
              </button>
            </div>

            {/* Right Actions */}
            <div className="hidden md:flex shrink-0 items-center gap-2.5 whitespace-nowrap">
              {/* System Health */}
              <button
                type="button"
                onClick={() => setHealthModalOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[11px] font-medium text-neutral-200 transition-colors hover:bg-white/[0.12] hover:text-white cursor-pointer whitespace-nowrap"
                title="System Health"
              >
                <Activity className="h-3.5 w-3.5 text-[#F20D3A]" />
                <span className="hidden xl:inline">Health</span>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </button>

              {/* Theme Toggle inside dark bar */}
              <div className="shrink-0 [&_button]:border-white/15 [&_button]:bg-white/10 [&_button]:text-white [&_button]:hover:bg-white/20">
                <ThemeToggle variant="dropdown" />
              </div>

              {/* Crisp White Sign In + Direct Guest */}
              <button
                type="button"
                disabled={guestLoading}
                onClick={handleGuestEntry}
                className="shrink-0 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {guestLoading ? 'Entering...' : 'Guest Access'}
              </button>
              <Link
                to="/login"
                className="shrink-0 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-[#101010] shadow-sm transition-transform hover:scale-[1.03] whitespace-nowrap"
              >
                Sign In
              </Link>

              {/* Vivid Emergency Help Pill */}
              <Link
                to="/sos/guest"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#F20D3A] px-4 py-1.5 text-xs font-bold text-white shadow-[0_8px_20px_rgba(242,13,58,0.45)] transition-all hover:bg-[#D90B34] hover:scale-[1.03] whitespace-nowrap"
              >
                <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                <span>Emergency Help</span>
              </Link>
            </div>

            {/* Mobile Controls */}
            <div className="flex md:hidden items-center gap-2">
              <div className="[&_button]:border-white/15 [&_button]:bg-white/10 [&_button]:text-white">
                <ThemeToggle variant="icon-toggle" />
              </div>
              <Link
                to="/patient?sos=open"
                className="inline-flex items-center gap-1 rounded-full bg-[#F20D3A] px-3 py-1.5 text-[11px] font-bold text-white"
              >
                <PhoneCall className="h-3 w-3" />
                <span>SOS</span>
              </Link>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle Menu"
                className="rounded-lg border border-white/15 bg-white/10 p-1.5 text-white"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" />
                ) : (
                  <Menu className="h-4 w-4" />
                )}
              </button>
            </div>
          </nav>

          {/* Mobile Dropdown Drawer */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="mx-auto mt-2 max-w-[1320px] rounded-2xl border border-white/15 bg-neutral-950/95 p-4 text-white shadow-2xl backdrop-blur-xl md:hidden"
              >
                <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => scrollToSection("solutions")}
                    className="rounded-xl bg-white/5 px-3 py-2.5 text-left hover:bg-white/10"
                  >
                    Solutions
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection("portals")}
                    className="rounded-xl bg-white/5 px-3 py-2.5 text-left hover:bg-white/10"
                  >
                    Portals
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection("documentation")}
                    className="rounded-xl bg-white/5 px-3 py-2.5 text-left hover:bg-white/10"
                  >
                    Documentation
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setHealthModalOpen(true);
                    }}
                    className="rounded-xl bg-white/5 px-3 py-2.5 text-left hover:bg-white/10"
                  >
                    System Health
                  </button>
                  <Link
                    to="/register-hospital"
                    className="rounded-xl bg-white/5 px-3 py-2.5 hover:bg-white/10"
                  >
                    Register Hospital
                  </Link>
                  <Link
                    to="/admin/login"
                    className="rounded-xl bg-white/5 px-3 py-2.5 hover:bg-white/10"
                  >
                    Hospital Staff
                  </Link>
                  <Link
                    to="/login"
                    className="col-span-2 rounded-xl bg-white px-3 py-2.5 text-center font-bold text-[#101010]"
                  >
                    Sign In to LifeLink
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        {/* ============================================================
            1. HERO SECTION + 4 FLOATING PORTAL CARDS ON FLOOR
           ============================================================ */}
        <main>
          <MascotPortfolioHero
            onPrimaryAction={() => navigate("/sos/guest")}
            onSecondaryAction={() => scrollToSection("how-it-works")}
            bottomSlot={
              <>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                {heroPortals.map((card, idx) => {
                  const Icon = card.icon;
                  return (
                    <motion.button
                      key={card.title}
                      type="button"
                      onClick={() => navigate(card.route)}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.45,
                        delay: 0.35 + idx * 0.08,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      whileHover={{ y: -5, scale: 1.012 }}
                      whileTap={{ scale: 0.99 }}
                      className={`group relative flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left backdrop-blur-xl transition-all duration-300 cursor-pointer ${card.featured
                          ? "border-[#F20D3A]/35 bg-gradient-to-br from-white/92 via-rose-50/88 to-rose-100/80 shadow-[0_14px_34px_rgba(242,13,58,0.16)] dark:border-[#F20D3A]/45 dark:from-[#260912]/90 dark:via-[#190910]/90 dark:to-[#12080D]/95 dark:shadow-[0_14px_34px_rgba(242,13,58,0.22)]"
                          : "border-white/75 bg-white/82 shadow-[0_14px_30px_rgba(16,16,16,0.08)] hover:border-neutral-900/20 dark:border-white/12 dark:bg-white/[0.06] dark:shadow-[0_14px_30px_rgba(0,0,0,0.38)] dark:hover:border-white/25"
                        }`}
                    >
                      {/* Subtle bottom sheen glow on featured Patient card */}
                      {card.featured && (
                        <span className="pointer-events-none absolute inset-x-5 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#F20D3A] to-transparent opacity-80" />
                      )}

                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-105 ${card.featured
                              ? "bg-[#F20D3A]/12 text-[#F20D3A] dark:bg-[#F20D3A]/20"
                              : "bg-neutral-900/[0.05] text-[#101010] dark:bg-white/10 dark:text-white"
                            }`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <div>
                          <h2 className="text-sm font-bold tracking-tight text-[#101010] dark:text-white">
                            {card.title}
                          </h2>
                          <p className="mt-1 text-[11px] leading-snug text-[#667085] dark:text-neutral-400">
                            {card.description}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 group-hover:translate-x-0.5 ${card.featured
                            ? "bg-[#F20D3A] text-white shadow-[0_6px_14px_rgba(242,13,58,0.4)]"
                            : "bg-neutral-800/80 text-white dark:bg-white/15"
                          }`}
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </motion.button>
                  );
                })}
              </div>
              {demoError && (
                <p className="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {demoError}
                </p>
              )}
              </>
            }
          />

          {/* ============================================================
              2. HOW LIFELINK WORKS
             ============================================================ */}
          <RevealSection
            id="how-it-works"
            className="border-t border-black/8 bg-white/75 py-20 sm:py-24 dark:border-white/10 dark:bg-[#0D0F16]"
          >
            <BackgroundMedicalMarks />
            <div className="relative mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-12">
              <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-12">
                <div>
                  <span className="inline-flex items-center gap-2 rounded-full border border-[#F20D3A]/25 bg-[#F20D3A]/8 px-3 py-1 text-[11px] font-bold tracking-[0.14em] uppercase text-[#F20D3A]">
                    COORDINATED WORKFLOW
                  </span>
                  <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-[#101010] dark:text-white">
                    How LifeLink Works
                  </h2>
                </div>
                <p className="max-w-lg text-sm sm:text-base text-[#667085] dark:text-neutral-400">
                  Every participant operates in a shared emergency loop — removing
                  blind handoffs between citizens, dispatchers, ambulances, and
                  hospitals.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {workflowSteps.map((item, index) => {
                  const StepIcon = item.icon;
                  return (
                    <motion.div
                      key={item.step}
                      initial={{ opacity: 0, y: 18 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ duration: 0.45, delay: index * 0.08 }}
                      whileHover={{ y: -4 }}
                      className="group relative rounded-3xl border border-black/8 bg-[#ECEBE9]/60 p-6 shadow-sm transition-all hover:border-[#F20D3A]/35 hover:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.07]"
                    >
                      <div className="mb-5 flex items-center justify-between">
                        <span className="text-xs font-black tracking-[0.18em] text-[#667085] dark:text-neutral-400">
                          STEP {item.step}
                        </span>
                        <span
                          className="flex h-10 w-10 items-center justify-center rounded-2xl text-white shadow-sm transition-transform group-hover:scale-105"
                          style={{ backgroundColor: item.accent }}
                        >
                          <StepIcon className="h-5 w-5" />
                        </span>
                      </div>
                      <h3 className="text-lg font-bold tracking-tight text-[#101010] dark:text-white">
                        {item.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-[#667085] dark:text-neutral-400">
                        {item.summary}
                      </p>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </RevealSection>

          {/* ============================================================
              3. EMERGENCY COORDINATION (#solutions)
             ============================================================ */}
          <RevealSection
            id="solutions"
            className="border-t border-black/8 bg-[#ECEBE9] py-20 sm:py-24 dark:border-white/10 dark:bg-[#090A0E]"
          >
            <div className="relative mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-12">
              <div className="mb-10 max-w-2xl">
                <span className="inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.16em] uppercase text-[#F20D3A]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#F20D3A]" />
                  PLATFORM CAPABILITIES
                </span>
                <h2 className="mt-2.5 text-3xl sm:text-4xl font-black tracking-tight text-[#101010] dark:text-white">
                  Integrated Emergency Coordination
                </h2>
                <p className="mt-3 text-sm sm:text-base text-[#667085] dark:text-neutral-400">
                  Switch across the core LifeLink workflows designed for calm,
                  predictable coordination under pressure.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Interactive Selector Tabs */}
                <div className="lg:col-span-5 flex flex-col gap-3">
                  {coordinationSolutions.map((sol, idx) => {
                    const isActive = idx === activeSolutionIdx;
                    const Icon = sol.icon;
                    return (
                      <button
                        key={sol.title}
                        type="button"
                        onClick={() => setActiveSolutionIdx(idx)}
                        className={`flex items-center justify-between gap-4 rounded-2xl border p-4 text-left transition-all cursor-pointer ${isActive
                            ? "border-[#F20D3A]/45 bg-white shadow-[0_12px_30px_rgba(242,13,58,0.12)] dark:bg-white/[0.08] dark:shadow-[0_12px_30px_rgba(242,13,58,0.18)]"
                            : "border-black/8 bg-white/55 hover:bg-white/90 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
                          }`}
                      >
                        <div className="flex items-center gap-3.5">
                          <span
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${isActive
                                ? "bg-[#F20D3A] text-white"
                                : "bg-neutral-900/5 text-[#101010] dark:bg-white/10 dark:text-neutral-200"
                              }`}
                          >
                            <Icon className="h-4.5 w-4.5" />
                          </span>
                          <div>
                            <div className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#667085] dark:text-neutral-400">
                              {sol.tag}
                            </div>
                            <div className="text-sm font-bold text-[#101010] dark:text-white">
                              {sol.title}
                            </div>
                          </div>
                        </div>
                        <ArrowRight
                          className={`h-4 w-4 transition-transform ${isActive
                              ? "translate-x-0.5 text-[#F20D3A]"
                              : "text-neutral-400"
                            }`}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Active Detail Card */}
                <div className="lg:col-span-7">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeSolution.title}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -12 }}
                      transition={{ duration: 0.25 }}
                      className="relative flex h-full flex-col justify-between overflow-hidden rounded-3xl border border-black/8 bg-white p-7 sm:p-9 shadow-[0_20px_50px_rgba(16,16,16,0.06)] dark:border-white/12 dark:bg-[#12141E]"
                    >
                      <div
                        className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full blur-3xl"
                        style={{
                          background:
                            "radial-gradient(circle, rgba(242,13,58,0.16), transparent 70%)",
                        }}
                      />
                      <div>
                        <div className="mb-5 inline-flex items-center gap-2.5 rounded-xl bg-[#F20D3A]/10 px-3.5 py-2 text-[#F20D3A]">
                          <ActiveSolutionIcon className="h-5 w-5" />
                          <span className="text-xs font-bold tracking-[0.12em] uppercase">
                            {activeSolution.tag}
                          </span>
                        </div>
                        <h3 className="text-2xl sm:text-3xl font-black tracking-tight text-[#101010] dark:text-white">
                          {activeSolution.title}
                        </h3>
                        <p className="mt-3 text-base leading-relaxed text-[#667085] dark:text-neutral-300">
                          {activeSolution.detail}
                        </p>

                        <ul className="mt-6 space-y-3">
                          {activeSolution.bullets.map((b) => (
                            <li
                              key={b}
                              className="flex items-center gap-3 text-sm font-medium text-[#101010] dark:text-neutral-200"
                            >
                              <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-[#008F83]" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="mt-8 pt-6 border-t border-black/8 dark:border-white/10">
                        <button
                          type="button"
                          onClick={activeSolution.action}
                          className="inline-flex items-center gap-2 rounded-full bg-[#101010] px-5 py-3 text-xs font-bold text-white transition-transform hover:scale-[1.03] dark:bg-white dark:text-[#101010] cursor-pointer"
                        >
                          <span>{activeSolution.cta}</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </RevealSection>

          {/* ============================================================
              4. PATIENT PORTAL + 5. AMBULANCE NETWORK + 6. HOSPITAL NETWORK
             ============================================================ */}
          <RevealSection className="border-t border-black/8 bg-white/80 py-20 sm:py-24 dark:border-white/10 dark:bg-[#0D0F16]">
            <div className="mx-auto max-w-[1320px] space-y-8 px-5 sm:px-8 lg:px-12">
              {/* Patient Portal Row */}
              <div
                id="patient-portal"
                className="grid grid-cols-1 items-center gap-8 rounded-3xl border border-[#F20D3A]/20 bg-gradient-to-br from-[#FFF6F7] via-white to-[#ECEBE9]/60 p-7 sm:p-10 shadow-sm lg:grid-cols-12 dark:border-[#F20D3A]/25 dark:from-[#1B0B11] dark:via-[#12141D] dark:to-[#0E1018]"
              >
                <div className="lg:col-span-7">
                  <span className="inline-flex items-center gap-2 rounded-full bg-[#F20D3A]/12 px-3 py-1 text-[11px] font-bold tracking-[0.14em] uppercase text-[#F20D3A]">
                    PATIENT PORTAL
                  </span>
                  <h3 className="mt-3 text-2xl sm:text-3xl font-black tracking-tight text-[#101010] dark:text-white">
                    Immediate SOS, Medical ID & Consultations
                  </h3>
                  <p className="mt-3 max-w-xl text-sm sm:text-base leading-relaxed text-[#667085] dark:text-neutral-300">
                    One unified portal for citizens to request emergency dispatch,
                    carry verified emergency health records via Digital Medical ID,
                    and schedule OPD care.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                      to="/patient"
                      className="inline-flex items-center gap-2 rounded-full bg-[#F20D3A] px-5 py-2.5 text-xs font-bold text-white shadow-[0_10px_24px_rgba(242,13,58,0.3)] hover:bg-[#D50A32]"
                    >
                      <span>Open Patient Portal</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      to="/medical-id"
                      className="inline-flex items-center gap-2 rounded-full border border-black/15 bg-white px-5 py-2.5 text-xs font-bold text-[#101010] hover:bg-neutral-50 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/15"
                    >
                      <IdCard className="h-3.5 w-3.5 text-[#008F83]" />
                      <span>Access Medical ID</span>
                    </Link>
                  </div>
                </div>

                <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-black/8 bg-white/90 p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.05]">
                    <PhoneCall className="h-5 w-5 text-[#F20D3A]" />
                    <div className="mt-3 text-sm font-bold">Emergency SOS</div>
                    <p className="mt-1 text-xs text-[#667085] dark:text-neutral-400">
                      Guided emergency alert and responder handoff.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-black/8 bg-white/90 p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.05]">
                    <CalendarClock className="h-5 w-5 text-[#008F83]" />
                    <div className="mt-3 text-sm font-bold">OPD Appointments</div>
                    <p className="mt-1 text-xs text-[#667085] dark:text-neutral-400">
                      Schedule specialist visits and follow-up slots.
                    </p>
                  </div>
                  <div className="col-span-2 rounded-2xl border border-black/8 bg-white/90 p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.05]">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold">
                        Digital Medical ID
                      </span>
                      <span className="rounded-full bg-[#008F83]/12 px-2.5 py-0.5 text-[10px] font-bold text-[#008F83]">
                        PATIENT OWNED
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#667085] dark:text-neutral-400">
                      Allergies, blood profile, and emergency contacts accessible
                      when responders arrive.
                    </p>
                  </div>
                </div>
              </div>

              {/* Dual Row: Ambulance Network + Hospital Network */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* 5. Ambulance Network */}
                <div
                  id="ambulance-network"
                  className="flex flex-col justify-between rounded-3xl border border-black/8 bg-[#ECEBE9]/85 p-7 sm:p-9 dark:border-white/10 dark:bg-[#12141E]"
                >
                  <div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F20D3A] text-white shadow-[0_8px_20px_rgba(242,13,58,0.3)]">
                      <Ambulance className="h-5 w-5" />
                    </div>
                    <h3 className="mt-5 text-2xl font-black tracking-tight text-[#101010] dark:text-white">
                      Ambulance Network
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#667085] dark:text-neutral-300">
                      Dedicated mobile-ready driver & dispatcher interface for
                      request acceptance, incident routing, and arrival handoffs to
                      receiving emergency wards.
                    </p>
                  </div>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                      to="/driver"
                      className="inline-flex items-center gap-2 rounded-full bg-[#101010] px-4 py-2.5 text-xs font-bold text-white hover:opacity-90 dark:bg-white dark:text-[#101010]"
                    >
                      <span>Driver Portal</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      to="/register-driver"
                      className="inline-flex items-center gap-2 rounded-full border border-[#F20D3A]/35 bg-[#F20D3A]/10 px-4 py-2.5 text-xs font-bold text-[#F20D3A] hover:bg-[#F20D3A] hover:text-white transition-colors"
                    >
                      <span>Register as Driver</span>
                    </Link>
                    <Link
                      to="/operator"
                      className="inline-flex items-center gap-2 rounded-full border border-black/15 bg-white/80 px-4 py-2.5 text-xs font-bold text-[#101010] hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-white"
                    >
                      <span>Operator Console</span>
                    </Link>
                  </div>
                </div>

                {/* 6. Hospital Network */}
                <div
                  id="hospital-network"
                  className="flex flex-col justify-between rounded-3xl border border-black/8 bg-[#ECEBE9]/85 p-7 sm:p-9 dark:border-white/10 dark:bg-[#12141E]"
                >
                  <div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#008F83] text-white shadow-[0_8px_20px_rgba(0,143,131,0.28)]">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <h3 className="mt-5 text-2xl font-black tracking-tight text-[#101010] dark:text-white">
                      Hospital Network
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#667085] dark:text-neutral-300">
                      Equip emergency departments and hospital administrators with
                      live triage visibility, ward admission control, and rapid
                      facility registration.
                    </p>
                  </div>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                      to="/hospital"
                      className="inline-flex items-center gap-2 rounded-full bg-[#101010] px-4 py-2.5 text-xs font-bold text-white hover:opacity-90 dark:bg-white dark:text-[#101010]"
                    >
                      <span>Hospital Admin</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      to="/register-hospital"
                      className="inline-flex items-center gap-2 rounded-full border border-black/15 bg-white/80 px-4 py-2.5 text-xs font-bold text-[#101010] hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-white"
                    >
                      <span>Register Hospital</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </RevealSection>

          {/* ============================================================
              7. NANI MEDICAL ASSISTANT
             ============================================================ */}
          <RevealSection
            id="nani-assistant"
            className="border-t border-black/8 bg-[#ECEBE9] py-20 sm:py-24 dark:border-white/10 dark:bg-[#090A0E]"
          >
            <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-12">
              <div className="relative overflow-hidden rounded-3xl border border-black/10 bg-white p-8 sm:p-12 shadow-[0_20px_60px_rgba(16,16,16,0.06)] dark:border-white/12 dark:bg-[#11131C]">
                <div
                  className="pointer-events-none absolute -right-20 -bottom-20 h-72 w-72 rounded-full blur-[90px]"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(242,13,58,0.20), rgba(0,143,131,0.12), transparent 70%)",
                  }}
                />
                <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
                  <div className="lg:col-span-8">
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#008F83]/30 bg-[#008F83]/10 px-3 py-1 text-[11px] font-bold tracking-[0.14em] uppercase text-[#008F83]">
                      <Sparkles className="h-3.5 w-3.5" />
                      GUIDED HEALTH COMPANION
                    </span>
                    <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-[#101010] dark:text-white">
                      Meet NANI — Your Care Navigation Assistant
                    </h2>
                    <p className="mt-3 max-w-2xl text-sm sm:text-base leading-relaxed text-[#667085] dark:text-neutral-300">
                      Ask NANI to guide you through LifeLink portals, explain
                      emergency preparation steps, or point you to the right
                      clinical workflow in seconds.
                    </p>
                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={openNaniAssistant}
                        className="inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#F20D3A] to-[#B8062B] px-6 py-3 text-xs font-bold text-white shadow-[0_12px_28px_rgba(242,13,58,0.34)] transition-transform hover:scale-[1.03] cursor-pointer"
                      >
                        <Bot className="h-4 w-4" />
                        <span>Ask NANI Assistant</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <span className="text-xs font-medium text-[#667085] dark:text-neutral-400">
                        Available anytime from the bottom corner of this page.
                      </span>
                    </div>
                  </div>

                  {/* Animated NANI Orb Visual */}
                  <div className="lg:col-span-4 flex justify-center">
                    <button
                      type="button"
                      onClick={openNaniAssistant}
                      className="group relative flex h-44 w-44 items-center justify-center rounded-full border border-[#F20D3A]/25 bg-gradient-to-br from-[#F20D3A]/10 via-white to-[#008F83]/10 shadow-xl transition-transform hover:scale-105 dark:from-[#F20D3A]/20 dark:via-[#161822] dark:to-[#008F83]/20 cursor-pointer"
                      aria-label="Open NANI Assistant"
                    >
                      <motion.span
                        className="absolute inset-3 rounded-full border border-dashed border-[#F20D3A]/40"
                        animate={{ rotate: 360 }}
                        transition={{
                          duration: 24,
                          repeat: Infinity,
                          ease: "linear",
                        }}
                      />
                      <div className="flex flex-col items-center gap-1.5">
                        <Stethoscope className="h-9 w-9 text-[#F20D3A] transition-transform group-hover:-rotate-6" />
                        <span className="text-xs font-black tracking-[0.2em] text-[#101010] dark:text-white">
                          NANI AI
                        </span>
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </RevealSection>

          {/* ============================================================
              8. PLATFORM FEATURES / ROLE PORTALS DIRECTORY (#portals)
             ============================================================ */}
          <RevealSection
            id="portals"
            className="border-t border-black/8 bg-white/80 py-20 sm:py-24 dark:border-white/10 dark:bg-[#0D0F16]"
          >
            <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-12">
              <div className="mb-10 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                <div>
                  <span className="text-[11px] font-bold tracking-[0.16em] uppercase text-[#F20D3A]">
                    ROLE-BASED ACCESS
                  </span>
                  <h2 className="mt-2 text-3xl sm:text-4xl font-black tracking-tight text-[#101010] dark:text-white">
                    Portals & Platform Operations
                  </h2>
                </div>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 text-xs font-bold text-[#F20D3A] hover:underline"
                >
                  <span>Create a Patient Account</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {fullDirectoryLinks.map((entry, idx) => {
                  const Icon = entry.icon;
                  return (
                    <motion.div
                      key={entry.to}
                      initial={{ opacity: 0, y: 14 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ duration: 0.35, delay: idx * 0.05 }}
                    >
                      <Link
                        to={entry.to}
                        className="group flex h-full items-center justify-between gap-4 rounded-2xl border border-black/8 bg-[#ECEBE9]/60 p-5 transition-all hover:-translate-y-1 hover:border-[#F20D3A]/35 hover:bg-white hover:shadow-lg dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                      >
                        <div className="flex items-start gap-3.5">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm dark:bg-neutral-900">
                            <Icon className={`h-5 w-5 ${entry.accent}`} />
                          </span>
                          <div>
                            <div className="text-sm font-bold text-[#101010] dark:text-white">
                              {entry.label}
                            </div>
                            <div className="mt-1 text-xs text-[#667085] dark:text-neutral-400">
                              {entry.sub}
                            </div>
                          </div>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-hover:translate-x-1 group-hover:text-[#F20D3A]" />
                      </Link>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </RevealSection>

          {/* ============================================================
              9. EMERGENCY READINESS CTA (#documentation)
             ============================================================ */}
          <RevealSection
            id="documentation"
            className="border-t border-black/8 bg-[#ECEBE9] py-16 sm:py-20 dark:border-white/10 dark:bg-[#090A0E]"
          >
            <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-12">
              <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#101219] px-7 py-12 sm:px-12 sm:py-16 text-white shadow-[0_24px_64px_rgba(0,0,0,0.28)]">
                <div
                  className="pointer-events-none absolute -left-16 -top-16 h-64 w-64 rounded-full blur-[90px]"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(242,13,58,0.34), transparent 70%)",
                  }}
                />
                <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
                  <div className="max-w-2xl">
                    <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-bold tracking-[0.16em] uppercase text-rose-300">
                      EMERGENCY READINESS
                    </span>
                    <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-white">
                      Ready When Every Moment Counts.
                    </h2>
                    <p className="mt-3 text-sm sm:text-base text-neutral-300">
                      Prepare your digital Medical ID ahead of an emergency, check
                      live platform service readiness, or enter Emergency SOS
                      directly.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      to="/patient?sos=open"
                      className="inline-flex items-center gap-2 rounded-full bg-[#F20D3A] px-6 py-3.5 text-xs font-bold text-white shadow-[0_12px_28px_rgba(242,13,58,0.42)] hover:bg-[#D90B34]"
                    >
                      <PhoneCall className="h-4 w-4" />
                      <span>Open Emergency SOS</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setHealthModalOpen(true)}
                      className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-3.5 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
                    >
                      <Activity className="h-4 w-4 text-[#F20D3A]" />
                      <span>System Health</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </RevealSection>
        </main>

        {/* ============================================================
            10. FOOTER
           ============================================================ */}
        <footer className="border-t border-black/10 bg-[#E4E2DF] py-12 text-xs text-[#475467] dark:border-white/10 dark:bg-[#07080B] dark:text-neutral-400">
          <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-12">
            <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
              <div className="md:col-span-5">
                <div className="flex items-center gap-2.5">
                  <LifeLinkMark size="sm" />
                  <div>
                    <div className="text-sm font-black tracking-[0.06em] text-[#101010] dark:text-white">
                      LIFELINK
                    </div>
                    <div className="text-[10px] tracking-[0.18em] uppercase text-[#667085]">
                      CARE BEYOND TIME
                    </div>
                  </div>
                </div>
                <p className="mt-3 max-w-sm leading-relaxed">
                  India&apos;s coordinated emergency healthcare platform uniting
                  patients, ambulance responders, and clinical hospitals.
                </p>
              </div>

              <div className="md:col-span-2 space-y-2">
                <div className="font-bold uppercase tracking-wider text-[#101010] dark:text-white">
                  Platform
                </div>
                <div className="flex flex-col gap-1.5">
                  <Link to="/patient?sos=open" className="hover:text-[#F20D3A]">
                    Emergency SOS
                  </Link>
                  <Link to="/medical-id" className="hover:text-[#F20D3A]">
                    Medical ID
                  </Link>
                  <Link to="/register" className="hover:text-[#F20D3A]">
                    Patient Registration
                  </Link>
                  <Link to="/login" className="hover:text-[#F20D3A]">
                    Sign In
                  </Link>
                </div>
              </div>

              <div className="md:col-span-2 space-y-2">
                <div className="font-bold uppercase tracking-wider text-[#101010] dark:text-white">
                  Portals
                </div>
                <div className="flex flex-col gap-1.5">
                  <Link to="/patient" className="hover:text-[#F20D3A]">
                    Patient Portal
                  </Link>
                  <Link to="/driver" className="hover:text-[#F20D3A]">
                    Ambulance Driver
                  </Link>
                  <Link to="/hospital" className="hover:text-[#F20D3A]">
                    Hospital Admin
                  </Link>
                  <Link to="/operator" className="hover:text-[#F20D3A]">
                    Dispatch Operator
                  </Link>
                </div>
              </div>

              <div className="md:col-span-3 space-y-2">
                <div className="font-bold uppercase tracking-wider text-[#101010] dark:text-white">
                  Clinical &amp; Governance
                </div>
                <div className="flex flex-col gap-1.5">
                  <Link to="/register-hospital" className="hover:text-[#F20D3A]">
                    Register Partner Hospital
                  </Link>
                  <Link to="/admin/login" className="hover:text-[#F20D3A]">
                    Hospital Staff Login
                  </Link>
                  <Link
                    to="/super-admin/login"
                    className="inline-flex items-center gap-1 hover:text-[#F20D3A]"
                  >
                    <Lock className="h-3 w-3" />
                    <span>Super Admin Access</span>
                  </Link>
                </div>
              </div>
            </div>

            <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-t border-black/10 pt-6 dark:border-white/10">
              <span>© {new Date().getFullYear()} LifeLink Emergency Network.</span>
              <div className="flex items-center gap-4">
                <ThemeToggle variant="segmented" />
              </div>
            </div>
          </div>
        </footer>

        {/* Live System Health Modal */}
        <SystemHealthModal
          isOpen={healthModalOpen}
          onClose={() => setHealthModalOpen(false)}
        />
      </div>
    </MotionConfig>
  );
}
