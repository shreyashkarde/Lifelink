"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Activity,
  Ambulance,
  ArrowRight,
  Building2,
  PhoneCall,
  Play,
  Stethoscope,
  Zap,
} from "lucide-react";

/* ------------------------------------------------------------------ types */

export type MascotPortfolioHeroProps = {
  /** Minimum height of the hero stage. */
  height?: string;
  minHeight?: string;

  /* ---- copy props (backward-compatible & LifeLink defaults) ---- */
  eyebrow?: string;
  headlineLine1?: string;
  headlineLine2Prefix?: string;
  headlineLine2Accent?: string;
  description?: string;
  primaryCtaLabel?: string;
  secondaryCtaLabel?: string;

  /** Greeting speech bubble on mascot hover/click. */
  greeting?: string;
  /** Optional portal cards or dock anchored on the hero floor. */
  bottomSlot?: React.ReactNode;
  className?: string;

  onPrimaryAction?: () => void;
  onSecondaryAction?: () => void;

  /* Legacy optional props retained for compatibility */
  index?: string;
  discipline?: string;
  tagline?: string;
  collection?: [string, string];
  reel?: [string, string];
  year?: string;
  initials?: string;
  badge?: string;
  line2?: string;
  location?: string;
  ctaLabel?: string;
  ctaHref?: string;
  skills?: { label: string; top: string; left: string; rotate: number }[];
  onCtaClick?: () => void;
};

/* ------------------------------------------------------------- gaze math */

export function aim(
  px: number,
  py: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
) {
  const dx = px - cx;
  const dy = py - cy;
  const d = Math.hypot(dx, dy);
  if (d < 1e-4) return { x: 0, y: 0 };
  const s = Math.min(1, d / 30);
  return { x: (dx / d) * rx * s, y: (dy / d) * ry * s };
}

export function approach(cur: number, target: number, dt: number, rate: number) {
  return cur + (target - cur) * (1 - Math.exp(-rate * dt));
}

export function pose(x: number, y: number, near: number) {
  return {
    gazeX: x * (1.1 + near * 0.45),
    gazeY: y * (0.9 + near * 0.4),
    headX: x * (0.65 + near * 0.25),
    headY: y * (0.55 + near * 0.2),
    headRot: x * (0.35 + near * 0.16),
    bodyX: x * 0.35,
    bodyRot: x * 0.12,
    browLift: near * -1.4 + (y < 0 ? y * 0.18 : 0),
    shadowX: -x * 1.1,
    crossParallaxX: x * -1.5,
    crossParallaxY: y * -1.1,
  };
}

export function blink(since: number) {
  if (since < 0 || since > 0.16) return 1;
  return Math.max(0.08, Math.abs(since - 0.08) / 0.08);
}

/* --------------------------------------------------- 3D architectural room */

const ROOM_GEOMETRY = (() => {
  const vx = 500;
  const vy = 490;
  const x0 = 158;
  const x1 = 842;
  const y0 = 128;
  const y1 = 822;
  const wallCols = 9;
  const wallRows = 7;
  const depthSteps = [0.1, 0.22, 0.36, 0.52, 0.7, 0.86];

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const rayTo = (bx: number, by: number, scale: number) => ({
    x: vx + (bx - vx) * scale,
    y: vy + (by - vy) * scale,
  });

  const maxCornerScale = 1.68;
  const cTL = rayTo(x0, y0, maxCornerScale);
  const cTR = rayTo(x1, y0, maxCornerScale);
  const cBR = rayTo(x1, y1, maxCornerScale);
  const cBL = rayTo(x0, y1, maxCornerScale);

  const ceilingLines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const floorLines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const leftLines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const rightLines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const depthFrames: string[] = [];

  for (let i = 1; i < wallCols; i++) {
    const t = i / wallCols;
    const bx = lerp(x0, x1, t);
    const ct = rayTo(bx, y0, maxCornerScale);
    ceilingLines.push({ x1: bx, y1: y0, x2: ct.x, y2: ct.y });
    const fb = rayTo(bx, y1, maxCornerScale);
    floorLines.push({ x1: bx, y1: y1, x2: fb.x, y2: fb.y });
  }

  for (let i = 1; i < wallRows; i++) {
    const t = i / wallRows;
    const by = lerp(y0, y1, t);
    const lw = rayTo(x0, by, maxCornerScale);
    leftLines.push({ x1: x0, y1: by, x2: lw.x, y2: lw.y });
    const rw = rayTo(x1, by, maxCornerScale);
    rightLines.push({ x1: x1, y1: by, x2: rw.x, y2: rw.y });
  }

  for (const s of depthSteps) {
    const sc = 1 + (maxCornerScale - 1) * s;
    const p1 = rayTo(x0, y0, sc);
    const p2 = rayTo(x1, y0, sc);
    const p3 = rayTo(x1, y1, sc);
    const p4 = rayTo(x0, y1, sc);
    depthFrames.push(
      `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} L ${p3.x.toFixed(1)} ${p3.y.toFixed(1)} L ${p4.x.toFixed(1)} ${p4.y.toFixed(1)} Z`,
    );
  }

  const backGridV = Array.from({ length: wallCols - 1 }, (_, i) =>
    lerp(x0, x1, (i + 1) / wallCols),
  );
  const backGridH = Array.from({ length: wallRows - 1 }, (_, i) =>
    lerp(y0, y1, (i + 1) / wallRows),
  );

  return {
    x0,
    x1,
    y0,
    y1,
    cTL,
    cTR,
    cBR,
    cBL,
    ceilingLines,
    floorLines,
    leftLines,
    rightLines,
    depthFrames,
    backGridV,
    backGridH,
  };
})();

const ArchitecturalGridRoom: React.FC = () => {
  const g = ROOM_GEOMETRY;

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Ambient architectural lighting + red reflections */}
      <div className="absolute inset-0 bg-[#ECEBE9] transition-colors duration-500 dark:bg-[#090A0E]" />

      {/* Top ceiling soft studio vignette */}
      <div
        className="absolute inset-x-0 top-0 h-[36%] opacity-85 dark:opacity-95"
        style={{
          background:
            "radial-gradient(ellipse 80% 90% at 50% 0%, rgba(255,255,255,0.68) 0%, transparent 72%)",
        }}
      />
      <div
        className="absolute inset-x-0 top-0 hidden h-[38%] dark:block"
        style={{
          background:
            "radial-gradient(ellipse 85% 95% at 50% 0%, rgba(28,32,46,0.75) 0%, transparent 72%)",
        }}
      />

      {/* Right-center ambient red glow behind cross & doctor */}
      <motion.div
        className="absolute right-[6%] top-[18%] h-[420px] w-[420px] rounded-full blur-[95px]"
        style={{
          background:
            "radial-gradient(circle, rgba(242,13,58,0.22) 0%, rgba(169,0,37,0.12) 45%, transparent 72%)",
        }}
        animate={{ opacity: [0.7, 0.95, 0.7], scale: [0.97, 1.04, 0.97] }}
        transition={{ duration: 6.5, repeat: Infinity, ease: "easeInOut" }}
      />

      {/* Left & bottom red architectural floor reflections */}
      <div
        className="absolute bottom-0 left-0 h-[34%] w-[45%] blur-[70px]"
        style={{
          background:
            "radial-gradient(ellipse at 22% 95%, rgba(242,13,58,0.20) 0%, rgba(169,0,37,0.08) 50%, transparent 75%)",
        }}
      />
      <div
        className="absolute bottom-0 right-0 h-[36%] w-[52%] blur-[80px]"
        style={{
          background:
            "radial-gradient(ellipse at 72% 92%, rgba(242,13,58,0.26) 0%, rgba(169,0,37,0.10) 52%, transparent 76%)",
        }}
      />

      {/* 3D Perspective Room SVG */}
      <svg
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient id="ll-floor-light" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#DCDAD6" stopOpacity="0.55" />
            <stop offset="55%" stopColor="#E6E4E0" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#CFCBC6" stopOpacity="0.78" />
          </linearGradient>
          <linearGradient id="ll-floor-dark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0E1017" stopOpacity="0.72" />
            <stop offset="60%" stopColor="#13151F" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#1D0B12" stopOpacity="0.88" />
          </linearGradient>
          <linearGradient id="ll-wall-l-light" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#D6D4D0" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#EAE9E6" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="ll-wall-r-light" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#EAE9E6" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#D4D1CD" stopOpacity="0.58" />
          </linearGradient>
        </defs>

        {/* Room surfaces (light mode) */}
        <g className="dark:hidden">
          <polygon
            points={`${g.x0},${g.y1} ${g.x1},${g.y1} ${g.cBR.x},${g.cBR.y} ${g.cBL.x},${g.cBL.y}`}
            fill="url(#ll-floor-light)"
          />
          <polygon
            points={`${g.cTL.x},${g.cTL.y} ${g.x0},${g.y0} ${g.x0},${g.y1} ${g.cBL.x},${g.cBL.y}`}
            fill="url(#ll-wall-l-light)"
          />
          <polygon
            points={`${g.x1},${g.y0} ${g.cTR.x},${g.cTR.y} ${g.cBR.x},${g.cBR.y} ${g.x1},${g.y1}`}
            fill="url(#ll-wall-r-light)"
          />
        </g>

        {/* Room surfaces (dark mode) */}
        <g className="hidden dark:block">
          <polygon
            points={`${g.x0},${g.y1} ${g.x1},${g.y1} ${g.cBR.x},${g.cBR.y} ${g.cBL.x},${g.cBL.y}`}
            fill="url(#ll-floor-dark)"
          />
          <polygon
            points={`${g.cTL.x},${g.cTL.y} ${g.x0},${g.y0} ${g.x0},${g.y1} ${g.cBL.x},${g.cBL.y}`}
            fill="rgba(16,18,26,0.52)"
          />
          <polygon
            points={`${g.x1},${g.y0} ${g.cTR.x},${g.cTR.y} ${g.cBR.x},${g.cBR.y} ${g.x1},${g.y1}`}
            fill="rgba(16,18,26,0.56)"
          />
        </g>

        {/* Precision Grid Lines */}
        <g className="stroke-black/[0.085] dark:stroke-white/[0.08]" fill="none" strokeWidth="1">
          {/* Back wall rectangle */}
          <rect
            x={g.x0}
            y={g.y0}
            width={g.x1 - g.x0}
            height={g.y1 - g.y0}
            strokeWidth="1.25"
          />
          {g.backGridV.map((x, idx) => (
            <line key={`bv-${idx}`} x1={x} y1={g.y0} x2={x} y2={g.y1} />
          ))}
          {g.backGridH.map((y, idx) => (
            <line key={`bh-${idx}`} x1={g.x0} y1={y} x2={g.x1} y2={y} />
          ))}

          {/* Corner structural rays */}
          <line x1={g.x0} y1={g.y0} x2={g.cTL.x} y2={g.cTL.y} strokeWidth="1.3" />
          <line x1={g.x1} y1={g.y0} x2={g.cTR.x} y2={g.cTR.y} strokeWidth="1.3" />
          <line x1={g.x0} y1={g.y1} x2={g.cBL.x} y2={g.cBL.y} strokeWidth="1.3" />
          <line x1={g.x1} y1={g.y1} x2={g.cBR.x} y2={g.cBR.y} strokeWidth="1.3" />

          {/* Perspective lines on ceiling, floor, walls */}
          {g.ceilingLines.map((l, idx) => (
            <line key={`cl-${idx}`} {...l} />
          ))}
          {g.floorLines.map((l, idx) => (
            <line key={`fl-${idx}`} {...l} />
          ))}
          {g.leftLines.map((l, idx) => (
            <line key={`ll-${idx}`} {...l} />
          ))}
          {g.rightLines.map((l, idx) => (
            <line key={`rl-${idx}`} {...l} />
          ))}

          {/* Depth rings */}
          {g.depthFrames.map((d, idx) => (
            <path key={`df-${idx}`} d={d} />
          ))}
        </g>

        {/* Reflective floor horizon highlight */}
        <line
          x1={g.x0}
          y1={g.y1}
          x2={g.x1}
          y2={g.y1}
          className="stroke-[#F20D3A]/25 dark:stroke-[#F20D3A]/45"
          strokeWidth="1.5"
        />

        {/* Diagonal architectural red & dark floor hazard stripes bottom-left */}
        <g transform="translate(56, 845) skewX(-36)">
          <rect x="0" y="0" width="9" height="26" fill="#F20D3A" rx="1" />
          <rect x="16" y="0" width="9" height="26" fill="#F20D3A" rx="1" />
          <rect x="32" y="0" width="9" height="26" className="fill-neutral-700 dark:fill-neutral-400" rx="1" />
          <rect x="48" y="0" width="9" height="26" className="fill-neutral-700 dark:fill-neutral-400" rx="1" />
          <rect x="64" y="0" width="9" height="26" className="fill-neutral-500 dark:fill-neutral-500" rx="1" />
        </g>
      </svg>

      {/* Left architectural wall callouts matching reference */}
      <div
        className="hidden lg:flex absolute left-[2.2%] top-[23%] flex-col gap-3 text-[11px] font-semibold tracking-[0.14em] uppercase"
        style={{ transform: "perspective(600px) rotateY(22deg) skewY(6deg)" }}
      >
        <div className="h-14 w-[2px] bg-[#F20D3A]/75 mb-1 rounded-full" />
        <span className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
          <span className="h-1 w-1 rounded-full bg-neutral-400" /> PATIENTS
        </span>
        <span className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
          <span className="h-1 w-1 rounded-full bg-neutral-400" /> HOSPITALS
        </span>
        <span className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
          <span className="h-1 w-1 rounded-full bg-neutral-400" /> RESPONDERS
        </span>
        <span className="flex items-center gap-2 font-bold text-[#F20D3A]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#F20D3A]" /> ONE NETWORK
        </span>
      </div>

      {/* Right architectural wall editorial watermark & barcode */}
      <div
        className="hidden lg:flex absolute right-[2%] top-[19%] flex-col items-end text-right select-none"
        style={{ transform: "perspective(600px) rotateY(-24deg) skewY(-6deg)" }}
      >
        <span className="text-[11px] font-black tracking-[0.18em] text-neutral-700/80 dark:text-neutral-300/80 leading-tight">
          CARE
          <br />
          BEYOND
          <br />
          TIME
        </span>
        <span className="mt-2 h-[2px] w-6 bg-[#F20D3A]" />
      </div>

      {/* Bottom-right architectural barcode stamp */}
      <div
        className="hidden lg:flex absolute right-[2.5%] bottom-[22%] items-end gap-[2px] opacity-65 dark:opacity-55"
        style={{ transform: "perspective(500px) rotateY(-18deg)" }}
      >
        {[3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 3, 1, 2, 1, 4, 2, 1].map((w, idx) => (
          <span
            key={idx}
            className="bg-neutral-800 dark:bg-neutral-300"
            style={{ width: `${w}px`, height: idx % 3 === 0 ? "22px" : "18px" }}
          />
        ))}
      </div>
    </div>
  );
};

/* ------------------------------------------- Volumetric 3D Medical Doctor */

type GazeProps = {
  bodyRef: React.RefObject<SVGGElement | null>;
  headRef: React.RefObject<SVGGElement | null>;
  eyesRef: React.RefObject<SVGGElement | null>;
  browsRef: React.RefObject<SVGGElement | null>;
  eyeLRef: React.RefObject<SVGGElement | null>;
  eyeRRef: React.RefObject<SVGGElement | null>;
  shadowRef: React.RefObject<SVGEllipseElement | null>;
  greeting: string;
  showGreeting: boolean;
  onGreetClick: () => void;
};

const DoctorMascot3D: React.FC<GazeProps> = ({
  bodyRef,
  headRef,
  eyesRef,
  browsRef,
  eyeLRef,
  eyeRRef,
  shadowRef,
  greeting,
  showGreeting,
  onGreetClick,
}) => {
  return (
    <motion.div
      className="relative flex flex-col items-center justify-end cursor-pointer select-none"
      onClick={onGreetClick}
      animate={{ y: [0, -5, 0] }}
      transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut" }}
      role="img"
      aria-label="LifeLink Medical Coordination Assistant"
    >
      {/* Interactive speech bubble */}
      {showGreeting && (
        <motion.div
          initial={{ opacity: 0, y: 8, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 4, scale: 0.95 }}
          className="absolute -top-3 left-1/2 -translate-x-1/2 z-30 whitespace-nowrap rounded-2xl border border-black/10 bg-white/95 px-4 py-2 text-xs font-semibold text-[#101010] shadow-xl backdrop-blur-md dark:border-white/15 dark:bg-neutral-900/95 dark:text-white"
        >
          {greeting}
        </motion.div>
      )}

      <svg
        viewBox="0 0 360 390"
        className="w-[290px] sm:w-[340px] lg:w-[375px] h-auto overflow-visible drop-shadow-[0_24px_38px_rgba(0,0,0,0.22)] dark:drop-shadow-[0_24px_42px_rgba(0,0,0,0.68)]"
      >
        <defs>
          {/* Volumetric skin shading */}
          <radialGradient id="doc-skin-3d" cx="38%" cy="34%" r="68%">
            <stop offset="0%" stopColor="#FFE1CE" />
            <stop offset="58%" stopColor="#F5BA96" />
            <stop offset="100%" stopColor="#D68863" />
          </radialGradient>
          <linearGradient id="doc-neck-3d" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#C87D58" />
            <stop offset="100%" stopColor="#EEAE89" />
          </linearGradient>
          {/* Sculpted 3D hair */}
          <radialGradient id="doc-hair-3d" cx="35%" cy="22%" r="74%">
            <stop offset="0%" stopColor="#3B4254" />
            <stop offset="48%" stopColor="#171A24" />
            <stop offset="100%" stopColor="#090A0F" />
          </radialGradient>
          {/* White lab coat 3D shading */}
          <linearGradient id="doc-coat-3d" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="52%" stopColor="#F1F3F6" />
            <stop offset="100%" stopColor="#D6DBE4" />
          </linearGradient>
          <linearGradient id="doc-coat-fold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#DCE1EA" />
            <stop offset="100%" stopColor="#BFC7D6" />
          </linearGradient>
          {/* Dark navy scrub inner shirt */}
          <linearGradient id="doc-scrub-3d" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          {/* Metallic stethoscope */}
          <linearGradient id="doc-metal" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="45%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <radialGradient id="doc-floor-shadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(16,16,16,0.34)" />
            <stop offset="100%" stopColor="rgba(16,16,16,0)" />
          </radialGradient>
        </defs>

        {/* Floor ground shadow */}
        <ellipse
          ref={shadowRef}
          cx="180"
          cy="366"
          rx="116"
          ry="16"
          fill="url(#doc-floor-shadow)"
        />

        {/* Upper torso & crossed arms */}
        <g ref={bodyRef}>
          {/* Navy V-neck scrubs */}
          <path
            d="M 122 206 L 238 206 L 246 312 L 114 312 Z"
            fill="url(#doc-scrub-3d)"
          />
          <path
            d="M 150 202 L 180 248 L 210 202 Z"
            fill="url(#doc-neck-3d)"
            opacity="0.92"
          />

          {/* Main white clinical coat shoulders & torso */}
          <path
            d="M 74 260 C 78 214 114 196 150 198 L 180 264 L 210 198 C 246 196 282 214 286 260 L 294 358 C 294 364 288 366 280 366 L 80 366 C 72 366 66 364 66 358 Z"
            fill="url(#doc-coat-3d)"
            stroke="#CBD5E1"
            strokeWidth="1.2"
          />

          {/* Coat 3D lapels */}
          <path
            d="M 148 198 L 122 232 L 146 246 L 132 266 L 180 296 L 178 258 Z"
            fill="#FFFFFF"
            stroke="#CBD5E1"
            strokeWidth="1"
          />
          <path
            d="M 212 198 L 238 232 L 214 246 L 228 266 L 180 296 L 182 258 Z"
            fill="#F8FAFC"
            stroke="#CBD5E1"
            strokeWidth="1"
          />

          {/* Stethoscope tubing around collar */}
          <path
            d="M 136 198 C 122 230 120 266 130 282 C 138 295 162 296 176 284"
            fill="none"
            stroke="#1E293B"
            strokeWidth="8.5"
            strokeLinecap="round"
          />
          <path
            d="M 224 198 C 238 230 242 266 230 286 C 218 302 208 298 205 280"
            fill="none"
            stroke="#1E293B"
            strokeWidth="8.5"
            strokeLinecap="round"
          />
          {/* Stethoscope chestpiece & metallic highlights */}
          <circle
            cx="132"
            cy="285"
            r="13"
            fill="url(#doc-metal)"
            stroke="#475569"
            strokeWidth="1.5"
          />
          <circle cx="132" cy="285" r="7" fill="#0F172A" />
          <circle
            cx="236"
            cy="279"
            r="14"
            fill="url(#doc-metal)"
            stroke="#475569"
            strokeWidth="1.5"
          />
          <circle cx="236" cy="279" r="8" fill="#E2E8F0" />
          <circle cx="236" cy="279" r="3" fill="#0F172A" />

          {/* ID Pocket Badge with LifeLink red cross */}
          <g transform="translate(226, 304) rotate(-5)">
            <rect
              x="0"
              y="0"
              width="34"
              height="40"
              rx="5"
              fill="#FFFFFF"
              stroke="#CBD5E1"
              strokeWidth="1.2"
            />
            <rect x="4" y="4" width="26" height="6" rx="2" fill="#0F172A" />
            <rect x="14.5" y="14" width="5" height="15" rx="1.2" fill="#F20D3A" />
            <rect x="9.5" y="19" width="15" height="5" rx="1.2" fill="#F20D3A" />
            <rect x="7" y="32" width="20" height="2.5" rx="1" fill="#94A3B8" />
          </g>

          {/* Confident Crossed Forearms */}
          {/* Right arm underneath */}
          <path
            d="M 74 252 C 62 284 64 316 88 326 L 198 336 C 218 338 228 318 220 302 L 122 292 Z"
            fill="url(#doc-coat-fold)"
            stroke="#CBD5E1"
            strokeWidth="1.2"
          />
          {/* Left arm over top */}
          <path
            d="M 284 252 C 296 286 290 320 264 330 L 146 336 C 128 336 122 316 132 302 L 236 292 Z"
            fill="url(#doc-coat-3d)"
            stroke="#CBD5E1"
            strokeWidth="1.2"
          />

          {/* Left hand & smartwatch resting cleanly */}
          <rect
            x="162"
            y="296"
            width="28"
            height="32"
            rx="11"
            fill="url(#doc-skin-3d)"
          />
          {/* Smartwatch band + face */}
          <rect x="200" y="302" width="11" height="32" rx="4" fill="#111827" />
          <rect
            x="197"
            y="307"
            width="17"
            height="22"
            rx="5"
            fill="#1F2937"
            stroke="#64748B"
            strokeWidth="1"
          />
          <circle cx="205.5" cy="318" r="2.2" fill="#F20D3A" />

          {/* Right hand tucked under arm */}
          <rect
            x="120"
            y="302"
            width="28"
            height="24"
            rx="10"
            fill="url(#doc-skin-3d)"
          />
        </g>

        {/* Neck */}
        <rect
          x="161"
          y="168"
          width="38"
          height="42"
          rx="14"
          fill="url(#doc-neck-3d)"
        />

        {/* Sculpted Head Group (tracks cursor) */}
        <g ref={headRef}>
          {/* Ears */}
          <ellipse cx="116" cy="126" rx="11" ry="16" fill="url(#doc-skin-3d)" />
          <ellipse cx="244" cy="126" rx="11" ry="16" fill="url(#doc-skin-3d)" />
          <path
            d="M 114 121 C 111 124 111 130 115 132"
            fill="none"
            stroke="#C77B58"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M 246 121 C 249 124 249 130 245 132"
            fill="none"
            stroke="#C77B58"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Head sphere with soft jawline */}
          <path
            d="M 118 112 C 118 68 144 48 180 48 C 216 48 242 68 242 112 C 242 152 218 184 180 184 C 142 184 118 152 118 112 Z"
            fill="url(#doc-skin-3d)"
          />

          {/* Soft 3D cheek blush */}
          <ellipse
            cx="141"
            cy="138"
            rx="12"
            ry="7"
            fill="#F20D3A"
            opacity="0.14"
          />
          <ellipse
            cx="219"
            cy="138"
            rx="12"
            ry="7"
            fill="#F20D3A"
            opacity="0.14"
          />

          {/* Sculpted 3D Hair */}
          <path
            d="M 113 114 C 107 78 124 38 168 31 C 206 25 247 46 248 95 C 248 106 244 116 241 119 C 238 98 228 83 206 78 C 185 73 162 84 140 82 C 127 81 121 97 119 116 Z"
            fill="url(#doc-hair-3d)"
          />
          {/* Subtle hair sheen lock */}
          <path
            d="M 142 48 C 166 37 195 39 216 53"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="4"
            strokeLinecap="round"
          />

          {/* Nose (subtle 3D bridge) */}
          <path
            d="M 176 116 C 174 127 175 136 181 137 C 185 137 187 134 186 130"
            fill="none"
            stroke="#C97C5A"
            strokeWidth="2.8"
            strokeLinecap="round"
          />

          {/* Warm friendly smile */}
          <path
            d="M 164 152 C 173 160 189 160 198 151"
            fill="none"
            stroke="#8B4535"
            strokeWidth="3.2"
            strokeLinecap="round"
          />

          {/* Eyebrows */}
          <g ref={browsRef}>
            <path
              d="M 140 99 C 147 93 158 93 165 98"
              fill="none"
              stroke="#14161F"
              strokeWidth="4.8"
              strokeLinecap="round"
            />
            <path
              d="M 195 98 C 202 93 213 93 220 99"
              fill="none"
              stroke="#14161F"
              strokeWidth="4.8"
              strokeLinecap="round"
            />
          </g>

          {/* Tracking Eyes with blink transform */}
          <g ref={eyesRef}>
            <g ref={eyeLRef} transform="translate(154, 118)">
              <ellipse cx="0" cy="0" rx="8.2" ry="9.8" fill="#11131A" />
              <circle cx="2.6" cy="-3.2" r="2.6" fill="#FFFFFF" />
              <circle cx="-2" cy="3.2" r="1.2" fill="rgba(255,255,255,0.55)" />
            </g>
            <g ref={eyeRRef} transform="translate(206, 118)">
              <ellipse cx="0" cy="0" rx="8.2" ry="9.8" fill="#11131A" />
              <circle cx="2.6" cy="-3.2" r="2.6" fill="#FFFFFF" />
              <circle cx="-2" cy="3.2" r="1.2" fill="rgba(255,255,255,0.55)" />
            </g>
          </g>
        </g>
      </svg>
    </motion.div>
  );
};

/* ----------------------------------------------------- Floating Glass Nodes */

const FloatingVisualCluster: React.FC<{
  gazeProps: GazeProps;
  crossRef: React.RefObject<HTMLDivElement | null>;
}> = ({ gazeProps, crossRef }) => {
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative flex w-full items-end justify-center pt-6 lg:pt-4">
      {/* Orbital Dashed Medical Network Ring */}
      <motion.div
        className="pointer-events-none absolute top-[6%] h-[330px] w-[330px] sm:h-[395px] sm:w-[395px] rounded-full border border-dashed border-neutral-500/30 dark:border-white/15"
        animate={prefersReduced ? undefined : { rotate: 360 }}
        transition={{ duration: 68, repeat: Infinity, ease: "linear" }}
        aria-hidden="true"
      >
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 flex h-5 w-5 items-center justify-center rounded-full bg-neutral-900 text-[10px] font-bold text-white shadow dark:bg-white dark:text-neutral-900">
          +
        </span>
        <span className="absolute bottom-[14%] -left-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-neutral-900 text-[10px] font-bold text-white shadow dark:bg-white dark:text-neutral-900">
          +
        </span>
      </motion.div>

      {/* Dimensional 3D Glowing Red Medical Cross behind doctor */}
      <div
        ref={crossRef}
        className="pointer-events-none absolute top-[14%] z-0 flex items-center justify-center"
        aria-hidden="true"
      >
        <motion.div
          animate={
            prefersReduced
              ? undefined
              : {
                  scale: [1, 1.022, 1],
                  filter: [
                    "drop-shadow(0 24px 44px rgba(242,13,58,0.42))",
                    "drop-shadow(0 26px 58px rgba(242,13,58,0.62))",
                    "drop-shadow(0 24px 44px rgba(242,13,58,0.42))",
                  ],
                }
          }
          transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
        >
          <svg
            viewBox="0 0 260 220"
            className="w-[265px] sm:w-[325px] lg:w-[360px] h-auto"
          >
            <defs>
              <linearGradient id="hero-cross-bevel" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FF365E" />
                <stop offset="48%" stopColor="#F20D3A" />
                <stop offset="100%" stopColor="#8A001E" />
              </linearGradient>
              <linearGradient id="hero-cross-rim" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgba(255,255,255,0.6)" />
                <stop offset="100%" stopColor="rgba(255,255,255,0.08)" />
              </linearGradient>
            </defs>
            {/* Outer subtle translucent frame */}
            <path
              d="M95 16 H165 V68 H222 C233 68 242 77 242 88 V132 C242 143 233 152 222 152 H165 V204 H95 V152 H38 C27 152 18 143 18 132 V88 C18 77 27 68 38 68 H95 V16 Z"
              fill="url(#hero-cross-bevel)"
              stroke="url(#hero-cross-rim)"
              strokeWidth="2.2"
            />
            {/* Embedded subtle ECG pulse across lower left arm */}
            <path
              d="M 28 132 H 58 L 65 118 L 72 142 L 79 109 L 87 136 L 93 132 H 124"
              fill="none"
              stroke="rgba(255,255,255,0.75)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </motion.div>
      </div>

      {/* Floating Glass Panel 1: Ambulance Dispatch */}
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.92 }}
        animate={{ opacity: 1, y: [0, -7, 0], scale: 1 }}
        transition={{
          opacity: { duration: 0.55, delay: 0.25 },
          scale: { duration: 0.55, delay: 0.25 },
          y: { duration: 4.4, repeat: Infinity, ease: "easeInOut" },
        }}
        className="absolute left-0 sm:left-[4%] top-[8%] z-20 flex items-center gap-2.5 rounded-2xl border border-white/60 bg-white/55 px-3.5 py-2.5 shadow-[0_14px_32px_rgba(16,16,16,0.10)] backdrop-blur-md dark:border-white/15 dark:bg-white/[0.08] dark:shadow-[0_14px_32px_rgba(0,0,0,0.45)]"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/80 text-[#F20D3A] shadow-sm dark:bg-neutral-900/90">
          <Ambulance className="h-5 w-5" />
        </div>
        <div className="hidden sm:block pr-1">
          <div className="text-[11px] font-bold tracking-tight text-[#101010] dark:text-white">
            Responder Unit
          </div>
          <div className="text-[10px] font-medium text-[#667085] dark:text-neutral-400">
            Route Coordination
          </div>
        </div>
      </motion.div>

      {/* Floating Glass Panel 2: Hospital Readiness */}
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.92 }}
        animate={{ opacity: 1, y: [0, 8, 0], scale: 1 }}
        transition={{
          opacity: { duration: 0.55, delay: 0.38 },
          scale: { duration: 0.55, delay: 0.38 },
          y: { duration: 5.1, repeat: Infinity, ease: "easeInOut", delay: 0.4 },
        }}
        className="absolute right-0 sm:right-[2%] top-[16%] z-20 flex items-center gap-2.5 rounded-2xl border border-white/60 bg-white/55 px-3.5 py-2.5 shadow-[0_14px_32px_rgba(16,16,16,0.10)] backdrop-blur-md dark:border-white/15 dark:bg-white/[0.08] dark:shadow-[0_14px_32px_rgba(0,0,0,0.45)]"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/80 text-[#008F83] shadow-sm dark:bg-neutral-900/90">
          <Building2 className="h-5 w-5" />
        </div>
        <div className="hidden sm:block pr-1">
          <div className="text-[11px] font-bold tracking-tight text-[#101010] dark:text-white">
            Hospital Ward
          </div>
          <div className="text-[10px] font-medium text-[#667085] dark:text-neutral-400">
            Emergency Intake
          </div>
        </div>
      </motion.div>

      {/* Floating Glass Panel 3: Live ECG Telemetry Card */}
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.92 }}
        animate={{ opacity: 1, y: [0, -6, 0], scale: 1 }}
        transition={{
          opacity: { duration: 0.55, delay: 0.48 },
          scale: { duration: 0.55, delay: 0.48 },
          y: { duration: 4.8, repeat: Infinity, ease: "easeInOut", delay: 0.8 },
        }}
        className="absolute right-[2%] sm:right-[4%] bottom-[22%] z-20 rounded-2xl border border-white/55 bg-gradient-to-br from-white/55 to-rose-500/15 px-3.5 py-2.5 shadow-[0_14px_32px_rgba(242,13,58,0.14)] backdrop-blur-md dark:border-white/15 dark:from-white/[0.09] dark:to-[#F20D3A]/20"
      >
        <div className="mb-1 flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#101010] dark:text-neutral-200">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F20D3A] animate-pulse" />
            SOS Signal
          </span>
          <Activity className="h-3 w-3 text-[#F20D3A]" />
        </div>
        <svg viewBox="0 0 116 28" className="h-7 w-28">
          <motion.path
            d="M 2 16 H 24 L 30 10 L 36 22 L 44 4 L 52 24 L 58 14 L 64 16 H 114"
            fill="none"
            stroke="#F20D3A"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0.2, opacity: 0.7 }}
            animate={{ pathLength: [0.25, 1, 1], opacity: [0.65, 1, 0.7] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
          />
        </svg>
      </motion.div>

      {/* Main Foreground 3D Doctor */}
      <div className="relative z-10">
        <DoctorMascot3D {...gazeProps} />
      </div>
    </div>
  );
};

/* ----------------------------------------------------------- Main Component */

export function MascotPortfolioHero({
  height,
  minHeight = "100vh",
  eyebrow = "INDIA'S EMERGENCY CARE PLATFORM",
  headlineLine1 = "Emergency Care",
  headlineLine2Prefix = "Without",
  headlineLine2Accent = "Delay.",
  description = "Connecting patients, hospitals and emergency responders through intelligent emergency coordination.",
  primaryCtaLabel = "Get Emergency Help",
  secondaryCtaLabel = "Explore LifeLink",
  greeting = "Emergency network ready — how can we help?",
  bottomSlot,
  className = "",
  onPrimaryAction,
  onSecondaryAction,
  ctaLabel,
  onCtaClick,
}: MascotPortfolioHeroProps) {
  const rootRef = React.useRef<HTMLElement>(null);
  const bodyRef = React.useRef<SVGGElement>(null);
  const headRef = React.useRef<SVGGElement>(null);
  const eyesRef = React.useRef<SVGGElement>(null);
  const browsRef = React.useRef<SVGGElement>(null);
  const eyeLRef = React.useRef<SVGGElement>(null);
  const eyeRRef = React.useRef<SVGGElement>(null);
  const shadowRef = React.useRef<SVGEllipseElement>(null);
  const crossRef = React.useRef<HTMLDivElement>(null);

  const [showGreeting, setShowGreeting] = React.useState(false);

  const primaryText = ctaLabel ?? primaryCtaLabel;
  const handlePrimary = onPrimaryAction ?? onCtaClick;

  // Live pointer gaze + blinking rAF loop
  React.useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let rafId = 0;
    let pointerX = 0;
    let pointerY = 0;
    let hasPointer = false;
    let curX = 0;
    let curY = 0;
    let curNear = 0;
    let lastTime = performance.now();
    let blinkTimer = 2.8;
    let blinkProgress = -1;

    const onMove = (e: PointerEvent) => {
      hasPointer = true;
      pointerX = e.clientX;
      pointerY = e.clientY;
    };
    const onLeave = () => {
      hasPointer = false;
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave, { passive: true });

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      let targetX = 0;
      let targetY = 0;
      let targetNear = 0;

      const bodyEl = headRef.current;
      if (hasPointer && bodyEl) {
        const rect = bodyEl.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const clamped = aim(pointerX, pointerY, cx, cy, 8.5, 5.2);
        targetX = clamped.x;
        targetY = clamped.y;
        const dist = Math.hypot(pointerX - cx, pointerY - cy);
        targetNear = Math.max(0, 1 - dist / 460);
      }

      curX = approach(curX, targetX, dt, 10);
      curY = approach(curY, targetY, dt, 10);
      curNear = approach(curNear, targetNear, dt, 6);

      const p = pose(curX, curY, curNear);

      if (bodyRef.current) {
        bodyRef.current.setAttribute(
          "transform",
          `translate(${p.bodyX.toFixed(2)}, 0) rotate(${p.bodyRot.toFixed(2)}, 180, 310)`,
        );
      }
      if (headRef.current) {
        headRef.current.setAttribute(
          "transform",
          `translate(${p.headX.toFixed(2)}, ${p.headY.toFixed(2)}) rotate(${p.headRot.toFixed(2)}, 180, 130)`,
        );
      }
      if (eyesRef.current) {
        eyesRef.current.setAttribute(
          "transform",
          `translate(${p.gazeX.toFixed(2)}, ${p.gazeY.toFixed(2)})`,
        );
      }
      if (browsRef.current) {
        browsRef.current.setAttribute(
          "transform",
          `translate(${(p.gazeX * 0.35).toFixed(2)}, ${p.browLift.toFixed(2)})`,
        );
      }
      if (shadowRef.current) {
        shadowRef.current.setAttribute("cx", (180 + p.shadowX).toFixed(2));
      }
      if (crossRef.current) {
        crossRef.current.style.transform = `translate3d(${p.crossParallaxX.toFixed(2)}px, ${p.crossParallaxY.toFixed(2)}px, 0)`;
      }

      // Natural blinking
      blinkTimer -= dt;
      if (blinkTimer <= 0 && blinkProgress < 0) {
        blinkProgress = 0;
        blinkTimer = 2.6 + Math.random() * 2.8;
      }
      if (blinkProgress >= 0) {
        blinkProgress += dt;
        const sy = blink(blinkProgress);
        if (eyeLRef.current) {
          eyeLRef.current.setAttribute(
            "transform",
            `translate(154, 118) scale(1, ${sy.toFixed(2)})`,
          );
        }
        if (eyeRRef.current) {
          eyeRRef.current.setAttribute(
            "transform",
            `translate(206, 118) scale(1, ${sy.toFixed(2)})`,
          );
        }
        if (blinkProgress > 0.17) {
          blinkProgress = -1;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <section
      ref={rootRef}
      style={{ height, minHeight }}
      className={`relative flex w-full flex-col justify-between overflow-x-clip pt-24 pb-8 sm:pt-28 sm:pb-10 ${className}`}
    >
      {/* 3D Architectural Grid Room */}
      <ArchitecturalGridRoom />

      {/* Main Hero Content Container */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 flex-col justify-center px-5 sm:px-8 lg:px-12">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-6">
          {/* Left Side: Editorial Typography + CTAs + Capability Strip */}
          <div className="lg:col-span-7 flex flex-col items-start">
            {/* Eyebrow Pill */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="mb-5 inline-flex items-center gap-2.5 rounded-full border border-neutral-900/15 bg-white/75 px-3.5 py-1.5 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-white/[0.08]"
            >
              <span className="h-2 w-2 rounded-full bg-[#F20D3A] shadow-[0_0_8px_rgba(242,13,58,0.8)] animate-pulse" />
              <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#101010] dark:text-neutral-200">
                {eyebrow}
              </span>
            </motion.div>

            {/* Masked Staggered Display Headline */}
            <h1 className="text-[clamp(2.5rem,5.4vw,4.65rem)] font-black leading-[1.01] tracking-[-0.035em] text-[#101010] dark:text-white">
              <span className="block overflow-hidden pb-1">
                <motion.span
                  className="block"
                  initial={{ y: "105%", opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                >
                  {headlineLine1}
                </motion.span>
              </span>

              <span className="block overflow-hidden pb-2">
                <motion.span
                  className="block"
                  initial={{ y: "105%", opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{
                    duration: 0.65,
                    delay: 0.1,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  {headlineLine2Prefix}{" "}
                  <span className="relative inline-block text-[#F20D3A]">
                    {headlineLine2Accent}
                    {/* Brushed underline stroke */}
                    <svg
                      viewBox="0 0 180 14"
                      className="pointer-events-none absolute -bottom-1 left-0 w-full h-3 overflow-visible"
                      aria-hidden="true"
                    >
                      <motion.path
                        d="M 3 8 Q 92 2 177 7"
                        fill="none"
                        stroke="#F20D3A"
                        strokeWidth="5"
                        strokeLinecap="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.7, delay: 0.45, ease: "easeOut" }}
                      />
                    </svg>
                  </span>
                </motion.span>
              </span>
            </h1>

            {/* Supporting Copy */}
            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.22 }}
              className="mt-4 max-w-xl text-base sm:text-lg leading-relaxed text-[#475467] dark:text-neutral-300"
            >
              {description}
            </motion.p>

            {/* Primary & Secondary CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.32 }}
              className="mt-7 flex flex-wrap items-center gap-3.5"
            >
              <motion.button
                type="button"
                onClick={handlePrimary}
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.98 }}
                className="group inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#F20D3A] to-[#C8062D] px-6 py-3.5 text-sm font-bold text-white shadow-[0_14px_30px_rgba(242,13,58,0.34)] transition-shadow hover:shadow-[0_18px_38px_rgba(242,13,58,0.48)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F20D3A] focus-visible:ring-offset-2 cursor-pointer"
              >
                <PhoneCall className="h-4 w-4 transition-transform group-hover:-rotate-12" />
                <span>{primaryText}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </motion.button>

              <motion.button
                type="button"
                onClick={onSecondaryAction}
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.98 }}
                className="group inline-flex items-center gap-2.5 rounded-full border border-neutral-900/20 bg-white/65 px-5 py-3.5 text-sm font-semibold text-[#101010] shadow-sm backdrop-blur-md transition-colors hover:bg-white/95 dark:border-white/20 dark:bg-white/[0.08] dark:text-white dark:hover:bg-white/[0.15] cursor-pointer"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full border border-neutral-900/40 dark:border-white/40">
                  <Play className="h-2.5 w-2.5 fill-current ml-0.5" />
                </span>
                <span>{secondaryCtaLabel}</span>
              </motion.button>
            </motion.div>

            {/* Capability Micro-Items Strip */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.42 }}
              className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs font-medium text-[#475467] dark:text-neutral-400"
            >
              <span className="inline-flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-[#F20D3A]" />
                SOS Coordination
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-[#F20D3A]" />
                Hospital Readiness
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Ambulance className="h-3.5 w-3.5 text-[#F20D3A]" />
                Responder Dispatch
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Stethoscope className="h-3.5 w-3.5 text-[#008F83]" />
                Clinical Access
              </span>
            </motion.div>
          </div>

          {/* Right Side: Volumetric 3D Doctor + Glowing Cross + Floating Panels */}
          <div className="lg:col-span-5 flex items-end justify-center">
            <FloatingVisualCluster
              crossRef={crossRef}
              gazeProps={{
                bodyRef,
                headRef,
                eyesRef,
                browsRef,
                eyeLRef,
                eyeRRef,
                shadowRef,
                greeting,
                showGreeting,
                onGreetClick: () => {
                  setShowGreeting((prev) => !prev);
                },
              }}
            />
          </div>
        </div>
      </div>

      {/* Bottom Floating Portal Cards Anchored on the Reflective Floor */}
      {bottomSlot && (
        <div className="relative z-20 mx-auto mt-6 w-full max-w-[1320px] px-5 sm:px-8 lg:px-12">
          {bottomSlot}
        </div>
      )}
    </section>
  );
}

export default MascotPortfolioHero;
