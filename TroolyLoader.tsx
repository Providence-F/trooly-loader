import React, { useEffect, useRef } from 'react';

export type TroolyAgentState =
  | 'idle'
  | 'thinking'
  | 'search'
  | 'write'
  | 'code'
  | 'parallel'
  | 'waiting'
  | 'done'
  | 'error';

export type TroolyTransitionMode = 'hub' | 'direct';
export type TroolyTransitionPhase = 'loop' | 'seam' | 'out' | 'in';

export interface TroolyTuning {
  guideWidth?: number; // default 2.8
  headWidth?: number; // default 5.2
  fadeCurve?: number; // default 1.6
  widthCurve?: number; // default 1.1
  morphMs?: number; // default 520
  speedScale?: number; // default 1.0
}

export interface TroolyLoaderProps {
  /** Current semantic Agent state. */
  state?: TroolyAgentState;
  /** Square canvas size in CSS pixels (recommended ~1.5x adjacent text size, e.g., 24–32px inline). */
  size?: number;
  /** Light or dark surface preset for exact opaque background-ink tone mixing (zero alpha beading). */
  theme?: 'light' | 'dark';
  /** Transition choreography: 'hub' = seam -> crossing-hub -> bloom (inspired by corner-dots), 'direct' = immediate 240-pt morph. */
  transitionMode?: TroolyTransitionMode;
  /** Optional custom ink hex color (defaults to #121926 light / #F0F3F8 dark). */
  inkColor?: string;
  /** Optional custom surface background hex color used for opaque mixing. */
  bgColor?: string;
  /** Optional custom restrained error hex color (defaults to #D92D20 light / #F97066 dark). */
  errorColor?: string;
  /** Optional rendering/motion tuning overrides. */
  tuning?: TroolyTuning;
  /** Optional callback fired when transition phase changes ('loop' | 'seam' | 'out' | 'in'). */
  onPhaseChange?: (phase: TroolyTransitionPhase) => void;
  /** Optional className on wrapper span. */
  className?: string;
  /** Accessible status label announced to screen readers. */
  ariaLabel?: string;
}

// ============================================================================
// trooly Agent Loader v6 — kubai Liquid-Mercury Craft × corner-dots Grammar
//
// Combines:
//   1. Exact kubai-agent-loaders 64x64 HiDPI Canvas opaque-mix rendering (256-LUT, zero GC):
//      2.8u 16% guide rail + silky 2.8->5.2u tapered liquid-mercury trail(s), zero alpha beads.
//   2. Pure Horizontal Lemniscate Family (zero weird shapes, zero ✓/✕, zero flat 2D spin):
//      - idle:     Pristine slender (3.4u) trooly asymmetric ∞
//      - thinking: trooly asymmetric ∞ · 1 steady mercury head (60 u/s, 28% trail)
//      - search:   trooly asymmetric ∞ · monotone time warp (fast left charge, broad right sweep)
//                  + smaller counter-returning carousel bead
//      - write:    trooly asymmetric ∞ · subtle left->right squash-and-stretch keystroke breath
//      - code:     Balanced 3-loop horizontal infinity chain · 2 quintic beat-quantized relay heads
//      - parallel: Balanced symmetric ∞ · 3 equidistant (120°) agile short mercury beads
//      - waiting:  Relaxed horizontal Cassini peanut oval · 60% dimmed guide · slow 42% long trail
//      - done:     Morphs back to trooly ∞ while trail smoothly seals to 100% crisp solid logo
//      - error:    Settles on trooly ∞ in sole restrained crimson + damped shake 1.6·sin(14πt)·e^(-7t)
//   3. corner-dots Seam-Aware Crossing-Hub State Machine:
//      seam (glide cleanly to crossing) -> out (0.16s condense to crossing hub) ->
//      switch -> in (0.22s bloom into new state) -> loop
// ============================================================================

const N_PTS = 240;
const CX = 32;
const CY = 32;
const TAU = Math.PI * 2;

const TROOLY_FIT = {
  sx: 14.20956,
  sy: 12.02479,
  p: 0.55704,
  gamma: 0.23254,
  rot: -0.06327,
  c2x: 1.57943,
  s2x: 0.09574,
  c2y: 1.16119,
  s3y: 0.44491,
  rawW: 41.1,
  midX: 9.8051,
  midY: -1.5552,
} as const;

type RGB = [number, number, number];
type ShapeKey = 'trooly' | 'sym_inf' | 'chain3' | 'cassini_peanut';

interface StateSpec {
  shape: ShapeKey;
  speed: number; // logical units / second along arc length
  trail: number; // fraction of curve [0..1]
  guide: number; // guide strength [0..1]
  heads: number; // 1, 2, or 3 active heads
  solid: number; // 1 = crisp solid 3.4u logo, 0 = liquid trail
  isError: number;
  timeWarp: number; // Search monotone time warp strength
  carousel: number; // Search smaller counter-head prominence
  squash: number; // Write keycap-like left->right elastic squash-stretch
  beatRelay: number; // Code quintic beat-quantized alternating escapement
  seams: number[]; // Clean loop fractions [0..1) for Hub transitions
}

const STATE_SPECS: Record<TroolyAgentState, StateSpec> = {
  idle: {
    shape: 'trooly', speed: 0, trail: 0.28, guide: 1.0, heads: 0, solid: 1.0,
    isError: 0, timeWarp: 0, carousel: 0, squash: 0, beatRelay: 0, seams: [0],
  },
  thinking: {
    shape: 'trooly', speed: 60, trail: 0.28, guide: 1.0, heads: 1, solid: 0,
    isError: 0, timeWarp: 0, carousel: 0, squash: 0, beatRelay: 0, seams: [0, 0.70],
  },
  search: {
    shape: 'trooly', speed: 78, trail: 0.24, guide: 1.0, heads: 1, solid: 0,
    isError: 0, timeWarp: 1.0, carousel: 1.0, squash: 0, beatRelay: 0, seams: [0, 0.5],
  },
  write: {
    shape: 'trooly', speed: 74, trail: 0.25, guide: 1.0, heads: 1, solid: 0,
    isError: 0, timeWarp: 0.25, carousel: 0, squash: 1.0, beatRelay: 0, seams: [0, 0.5],
  },
  code: {
    shape: 'chain3', speed: 92, trail: 0.21, guide: 1.0, heads: 2, solid: 0,
    isError: 0, timeWarp: 0, carousel: 0, squash: 0, beatRelay: 1.0, seams: [0, 0.25, 0.5, 0.75],
  },
  parallel: {
    shape: 'sym_inf', speed: 104, trail: 0.13, guide: 1.0, heads: 3, solid: 0,
    isError: 0, timeWarp: 0, carousel: 0, squash: 0, beatRelay: 0, seams: [0, 0.333, 0.667],
  },
  waiting: {
    shape: 'cassini_peanut', speed: 26, trail: 0.42, guide: 0.6, heads: 1, solid: 0,
    isError: 0, timeWarp: 0, carousel: 0, squash: 0, beatRelay: 0, seams: [0, 0.5],
  },
  done: {
    shape: 'trooly', speed: 0, trail: 1.0, guide: 1.0, heads: 0, solid: 1.0,
    isError: 0, timeWarp: 0, carousel: 0, squash: 0, beatRelay: 0, seams: [0],
  },
  error: {
    shape: 'trooly', speed: 0, trail: 0.28, guide: 1.0, heads: 0, solid: 1.0,
    isError: 1.0, timeWarp: 0, carousel: 0, squash: 0, beatRelay: 0, seams: [0],
  },
};

const STATE_LABELS: Record<TroolyAgentState, string> = {
  idle: 'Trooly ready',
  thinking: 'Trooly thinking',
  search: 'Trooly searching',
  write: 'Trooly writing',
  code: 'Trooly coding',
  parallel: 'Trooly running parallel tools',
  waiting: 'Trooly waiting for approval',
  done: 'Trooly completed',
  error: 'Trooly encountered an error',
};

function parseHex(hex: string): RGB {
  const c = hex.replace('#', '').trim();
  const full = c.length === 3 ? c[0] + c[0] + c[1] + c[1] + c[2] + c[2] : c;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function buildLUT(bg: RGB, fg: RGB): string[] {
  const lut = new Array<string>(256);
  const br = bg[0], bgc = bg[1], bb = bg[2];
  const dr = fg[0] - br, dg = fg[1] - bgc, db = fg[2] - bb;
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    lut[i] = `rgb(${(br + dr * t + 0.5) | 0},${(bgc + dg * t + 0.5) | 0},${(bb + db * t + 0.5) | 0})`;
  }
  return lut;
}

function mixDynamicStr(bg: RGB, ink: RGB, err: RGB, errMix: number, tone: number): string {
  const t = tone < 0 ? 0 : tone > 1 ? 1 : tone;
  const fr = ink[0] + (err[0] - ink[0]) * errMix;
  const fg = ink[1] + (err[1] - ink[1]) * errMix;
  const fb = ink[2] + (err[2] - ink[2]) * errMix;
  return `rgb(${(bg[0] + (fr - bg[0]) * t + 0.5) | 0},${(bg[1] + (fg - bg[1]) * t + 0.5) | 0},${(bg[2] + (fb - bg[2]) * t + 0.5) | 0})`;
}

function easeOutCubic(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  const inv = 1 - c;
  return 1 - inv * inv * inv;
}

function easeInCubic(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * c;
}

/** Quintic smootherstep (6t^5 - 15t^4 + 10t^3) used by corner-dots 'code' beat swaps. */
function quinticEase(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * c * (c * (6 * c - 15) + 10);
}

function resampleToF32(rx: Float64Array, ry: Float64Array, M: number, N: number) {
  const cum = new Float64Array(M + 1);
  let total = 0;
  for (let i = 0; i < M; i++) {
    const j = (i + 1) % M;
    total += Math.hypot(rx[j] - rx[i], ry[j] - ry[i]);
    cum[i + 1] = total;
  }
  const pts = new Float32Array(N * 2);
  let seg = 0;
  for (let i = 0; i < N; i++) {
    const target = (i / N) * total;
    while (seg < M - 1 && cum[seg + 1] < target) seg++;
    const span = cum[seg + 1] - cum[seg];
    const frac = span > 1e-8 ? (target - cum[seg]) / span : 0;
    const nxt = (seg + 1) % M;
    pts[i * 2] = rx[seg] + (rx[nxt] - rx[seg]) * frac;
    pts[i * 2 + 1] = ry[seg] + (ry[nxt] - ry[seg]) * frac;
  }
  return { pts, totalLen: total };
}

function buildShapes() {
  const M = 720;
  const rx = new Float64Array(M);
  const ry = new Float64Array(M);

  // 1. Canonical trooly asymmetric infinity (index 0 = exact crossing heading UP-RIGHT)
  const scale = 50.0 / TROOLY_FIT.rawW;
  const cr = Math.cos(TROOLY_FIT.rot);
  const sr = Math.sin(TROOLY_FIT.rot);
  for (let i = 0; i < M; i++) {
    const u = Math.PI - (i / M) * TAU;
    const s = Math.sin(u), c = Math.cos(u);
    const denom = 1.0 + TROOLY_FIT.gamma * c * c;
    const bx = s / denom, by = (s * c) / denom;
    const persp = 1.0 / (1.0 - TROOLY_FIT.p * bx);
    const px = TROOLY_FIT.sx * bx * persp + TROOLY_FIT.c2x * Math.cos(2 * u) + TROOLY_FIT.s2x * Math.sin(2 * u);
    const py = TROOLY_FIT.sy * by * persp + TROOLY_FIT.c2y * Math.cos(2 * u) + TROOLY_FIT.s3y * Math.sin(3 * u);
    rx[i] = CX + (px * cr - py * sr - TROOLY_FIT.midX) * scale;
    ry[i] = CY + (px * sr + py * cr - TROOLY_FIT.midY) * scale;
  }
  const trooly = resampleToF32(rx, ry, M, N_PTS);
  const hubX = trooly.pts[0];
  const hubY = trooly.pts[1];

  // 2. Balanced Symmetric Infinity (Lemniscate of Bernoulli for 3-bead Parallel tools)
  for (let i = 0; i < M; i++) {
    const u = Math.PI - (i / M) * TAU;
    const s = Math.sin(u), c = Math.cos(u);
    const denom = 1.0 + 0.35 * c * c;
    rx[i] = CX + 25.0 * (s / denom);
    ry[i] = CY + 23.5 * ((s * c) / denom);
  }
  const sym_inf = resampleToF32(rx, ry, M, N_PTS);

  // 3. Balanced Horizontal 3-Loop Infinity Chain (Code)
  for (let i = 0; i < M; i++) {
    const t = (i / M) * TAU;
    rx[i] = CX + 25.5 * ((Math.cos(t) + 0.11 * Math.cos(3 * t)) / 1.11);
    ry[i] = CY + 12.6 * Math.sin(3 * t);
  }
  const chain3 = resampleToF32(rx, ry, M, N_PTS);

  // 4. Horizontal Cassini Peanut Oval (Waiting)
  const ratio = 1.15;
  const r4 = ratio * ratio * ratio * ratio;
  const cScale = 24.8 / Math.sqrt(1 + ratio * ratio);
  for (let i = 0; i < M; i++) {
    const th = (i / M) * TAU;
    const c2 = Math.cos(2 * th), s2 = Math.sin(2 * th);
    const r = Math.sqrt(Math.max(0, c2 + Math.sqrt(Math.max(0, r4 - s2 * s2)))) * cScale;
    rx[i] = CX + r * Math.cos(th);
    ry[i] = CY + r * Math.sin(th);
  }
  const cassini_peanut = resampleToF32(rx, ry, M, N_PTS);

  return { trooly, sym_inf, chain3, cassini_peanut, hubX, hubY };
}

const SHAPES = buildShapes();

function alignToBuffer(from: Float32Array, to: Float32Array, dst: Float32Array) {
  let bestShift = 0, bestRev = false, bestCost = Infinity;
  for (let r = 0; r < 2; r++) {
    const rev = r === 1;
    for (let k = 0; k < N_PTS; k += 4) {
      let cost = 0;
      for (let i = 0; i < N_PTS; i += 4) {
        const idx = rev ? (k - i + N_PTS) % N_PTS : (i + k) % N_PTS;
        const dx = from[i * 2] - to[idx * 2];
        const dy = from[i * 2 + 1] - to[idx * 2 + 1];
        cost += dx * dx + dy * dy;
      }
      if (cost < bestCost) { bestCost = cost; bestShift = k; bestRev = rev; }
    }
  }
  let refined = bestShift;
  bestCost = Infinity;
  for (let dk = -4; dk <= 4; dk++) {
    const k = (bestShift + dk + N_PTS) % N_PTS;
    let cost = 0;
    for (let i = 0; i < N_PTS; i += 2) {
      const idx = bestRev ? (k - i + N_PTS) % N_PTS : (i + k) % N_PTS;
      const dx = from[i * 2] - to[idx * 2];
      const dy = from[i * 2 + 1] - to[idx * 2 + 1];
      cost += dx * dx + dy * dy;
    }
    if (cost < bestCost) { bestCost = cost; refined = k; }
  }
  for (let i = 0; i < N_PTS; i++) {
    const idx = bestRev ? (refined - i + N_PTS) % N_PTS : (i + refined) % N_PTS;
    dst[i * 2] = to[idx * 2];
    dst[i * 2 + 1] = to[idx * 2 + 1];
  }
  return { shift: refined, rev: bestRev };
}

/** Monotone smooth time warp (inspired by corner-dots search): quick charge on left small loop, expansive glide across right large loop. */
function applyTimeWarp(u01: number, strength: number): number {
  if (strength <= 0.005) return u01;
  const a = u01 * TAU;
  const warped = (a + 0.34 * (1 - Math.cos(a)) - 0.16 * Math.sin(a)) / TAU;
  return ((u01 + (warped - u01) * strength) % 1 + 1) % 1;
}

/** Beat-quantized alternating escapement (inspired by corner-dots code): 2 beats per lap, head 0 leaps on beat 0 while head 1 coasts, then swap! */
function applyBeatRelay(u01: number, isSecondHead: boolean, strength: number): number {
  const linear = (u01 + (isSecondHead ? 0.5 : 0)) % 1;
  if (strength <= 0.005) return linear;
  const phase2 = u01 * 2; // [0..2) -> 2 alternating beats
  const beat = Math.floor(phase2) % 2;
  const frac = phase2 - Math.floor(phase2);
  const myBeat = isSecondHead ? 1 : 0;
  // Active head leaps 0.42 of the loop with crisp quintic easing; resting head gently coasts 0.08
  const baseHalf = isSecondHead ? 0.5 : 0.0;
  let rel = 0;
  if (beat === myBeat) {
    rel = (beat === 1 && !isSecondHead ? 0.5 : 0) + 0.42 * quinticEase(frac);
  } else {
    const prevDone = beat === 1 && !isSecondHead ? 0.42 : beat === 0 && isSecondHead ? 0.42 : 0;
    rel = prevDone + 0.08 * frac;
  }
  // Exact continuous wrap across both halves:
  // On beat 0: head 0 advances [0 -> 0.42], head 1 coasts [0.50 -> 0.58]
  // On beat 1: head 0 coasts [0.42 -> 0.50], head 1 advances [0.58 -> 1.00]
  const beatPos = isSecondHead
    ? (beat === 0 ? 0.5 + 0.08 * frac : 0.58 + 0.42 * quinticEase(frac))
    : (beat === 0 ? 0.42 * quinticEase(frac) : 0.42 + 0.08 * frac);
  // Short modular lerp between linear and beatPos
  let diff = beatPos - linear;
  if (diff > 0.5) diff -= 1;
  if (diff < -0.5) diff += 1;
  return ((linear + diff * strength) % 1 + 1) % 1;
}

export const TroolyLoader: React.FC<TroolyLoaderProps> = ({
  state = 'thinking',
  size = 30,
  theme = 'light',
  transitionMode = 'hub',
  inkColor,
  bgColor,
  errorColor,
  tuning,
  onPhaseChange,
  className,
  ariaLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    state,
    size,
    theme,
    transitionMode,
    inkColor,
    bgColor,
    errorColor,
    tuning,
    onPhaseChange,
  });
  propsRef.current = {
    state,
    size,
    theme,
    transitionMode,
    inkColor,
    bgColor,
    errorColor,
    tuning,
    onPhaseChange,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let displayedState: TroolyAgentState = propsRef.current.state;
    let queuedState: TroolyAgentState | null = null;
    let lastRequested: TroolyAgentState = propsRef.current.state;

    let transPhase: TroolyTransitionPhase = 'loop';
    let transElapsed = 0;
    let seamWait = 0;
    const OUT_DUR = 0.16;
    const IN_DUR = 0.22;

    const setPhase = (p: TroolyTransitionPhase) => {
      if (p !== transPhase) {
        transPhase = p;
        propsRef.current.onPhaseChange?.(p);
      }
    };

    const initSpec = STATE_SPECS[displayedState];
    let activeShape: ShapeKey = initSpec.shape;
    const fromPts = new Float32Array(SHAPES[activeShape].pts);
    const toPts = new Float32Array(SHAPES[activeShape].pts);
    const curPts = new Float32Array(SHAPES[activeShape].pts);
    const drawPts = new Float32Array(SHAPES[activeShape].pts);
    let morphProgress = 1;
    let currentArcLen = SHAPES[activeShape].totalLen;

    let speed = initSpec.speed;
    let trail = initSpec.trail;
    let guide = initSpec.guide;
    let h2Weight = initSpec.heads >= 2 ? 1 : 0;
    let h3Weight = initSpec.heads >= 3 ? 1 : 0;
    let carouselWeight = initSpec.carousel;
    let timeWarpWeight = initSpec.timeWarp;
    let squashWeight = initSpec.squash;
    let beatWeight = initSpec.beatRelay;
    let solidMix = initSpec.solid;
    let errorMix = initSpec.isError;

    // Track active crossing-hub anchor (trooly crossing vs symmetric center)
    const hubForShape = (s: ShapeKey): [number, number] =>
      s === 'trooly' ? [SHAPES.hubX, SHAPES.hubY] : [CX, CY];
    let [curHubX, curHubY] = hubForShape(activeShape);

    let headPos = 0; // [0..N_PTS)
    let writeClock = 0;
    let doneSealProgress = displayedState === 'done' ? 1 : 0;
    let errorShakeTime = 99;

    // Cached LUTs
    let cachedKey = '';
    let inkLUT: string[] = [];
    let errLUT: string[] = [];
    let bgRgb: RGB = [255, 255, 255];
    let inkRgb: RGB = [18, 25, 38];
    let errRgb: RGB = [217, 45, 32];

    const commitState = (next: TroolyAgentState) => {
      const nextSpec = STATE_SPECS[next];
      if (nextSpec.shape !== activeShape) {
        fromPts.set(curPts);
        const { shift, rev } = alignToBuffer(fromPts, SHAPES[nextSpec.shape].pts, toPts);
        headPos = rev
          ? ((shift - headPos) % N_PTS + N_PTS) % N_PTS
          : ((headPos - shift) % N_PTS + N_PTS) % N_PTS;
        activeShape = nextSpec.shape;
        morphProgress = reducedMotion ? 1 : 0;
      }
      if (next === 'done') doneSealProgress = reducedMotion ? 1 : 0;
      if (next === 'error') errorShakeTime = reducedMotion ? 99 : 0;
      displayedState = next;
    };

    let lastNow = performance.now();
    let rafId = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const cfg = propsRef.current;
      const t = cfg.tuning ?? {};
      const guideW = t.guideWidth ?? 2.8;
      const headW = t.headWidth ?? 5.2;
      const fadePow = t.fadeCurve ?? 1.6;
      const widthPow = t.widthCurve ?? 1.1;
      const morphSec = Math.max(0.05, (t.morphMs ?? 520) / 1000);
      const speedMul = t.speedScale ?? 1.0;

      // Refresh LUT only if theme/colors changed
      const bgHex = cfg.bgColor ?? (cfg.theme === 'dark' ? '#13161E' : '#FFFFFF');
      const inkHex = cfg.inkColor ?? (cfg.theme === 'dark' ? '#F0F3F8' : '#121926');
      const errHex = cfg.errorColor ?? (cfg.theme === 'dark' ? '#F97066' : '#D92D20');
      const key = `${bgHex}|${inkHex}|${errHex}`;
      if (key !== cachedKey) {
        cachedKey = key;
        bgRgb = parseHex(bgHex);
        inkRgb = parseHex(inkHex);
        errRgb = parseHex(errHex);
        inkLUT = buildLUT(bgRgb, inkRgb);
        errLUT = buildLUT(bgRgb, errRgb);
      }

      const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 2));
      const px = Math.round(cfg.size * dpr);
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
      }

      // Detect new target state request
      if (cfg.state !== lastRequested) {
        lastRequested = cfg.state;
        if (reducedMotion || cfg.transitionMode === 'direct' || cfg.state === 'error' || displayedState === 'idle') {
          queuedState = null;
          setPhase('loop');
          commitState(cfg.state);
        } else {
          queuedState = cfg.state;
          if (transPhase === 'loop') {
            setPhase('seam');
            seamWait = 0;
          }
        }
      }

      // Seam -> Out -> Crossing-Hub -> In -> Loop state machine (corner-dots choreography)
      let hubCondense = 0; // 0 = normal, 1 = gathered at crossing hub
      if (transPhase === 'seam') {
        seamWait += dt;
        const u01 = headPos / N_PTS;
        const seams = STATE_SPECS[displayedState].seams;
        let nearSeam = false;
        for (let i = 0; i < seams.length; i++) {
          let d = Math.abs(u01 - seams[i]);
          if (d > 0.5) d = 1 - d;
          if (d < 0.045) { nearSeam = true; break; }
        }
        // Cap seam wait at 0.28s so UI responsiveness always feels instantaneous!
        if (nearSeam || seamWait > 0.28 || speed < 5) {
          setPhase('out');
          transElapsed = 0;
        }
      } else if (transPhase === 'out') {
        transElapsed += dt;
        const p = Math.min(1, transElapsed / OUT_DUR);
        hubCondense = easeInCubic(p);
        if (p >= 1) {
          if (queuedState) {
            commitState(queuedState);
            queuedState = null;
          }
          // Reset head cleanly at crossing hub (phase 0) so the new state blooms straight out of the crossing!
          headPos = 0;
          setPhase('in');
          transElapsed = 0;
          hubCondense = 1;
        }
      } else if (transPhase === 'in') {
        transElapsed += dt;
        const p = Math.min(1, transElapsed / IN_DUR);
        hubCondense = 1 - easeOutCubic(p);
        if (p >= 1) {
          hubCondense = 0;
          if (queuedState && queuedState !== displayedState) {
            setPhase('seam');
            seamWait = 0;
          } else {
            queuedState = null;
            setPhase('loop');
          }
        }
      }

      const spec = STATE_SPECS[displayedState];
      const rate =
        displayedState === 'error'
          ? Math.min(1, dt * 16)
          : displayedState === 'done'
            ? Math.min(1, dt * 4)
            : Math.min(1, dt * 7);

      speed += (spec.speed * speedMul - speed) * rate;
      guide += (spec.guide - guide) * rate;
      h2Weight += ((spec.heads >= 2 ? 1 : 0) - h2Weight) * Math.min(1, dt * 8);
      h3Weight += ((spec.heads >= 3 ? 1 : 0) - h3Weight) * Math.min(1, dt * 8);
      carouselWeight += (spec.carousel - carouselWeight) * Math.min(1, dt * 8);
      timeWarpWeight += (spec.timeWarp - timeWarpWeight) * Math.min(1, dt * 7);
      squashWeight += (spec.squash - squashWeight) * Math.min(1, dt * 7);
      beatWeight += (spec.beatRelay - beatWeight) * Math.min(1, dt * 7);
      errorMix += (spec.isError - errorMix) * Math.min(1, dt * 11);

      if (displayedState === 'done') {
        doneSealProgress = Math.min(1, doneSealProgress + dt / 0.46);
        trail += (1.0 - trail) * Math.min(1, dt * 9.5);
        solidMix += (easeOutCubic(doneSealProgress) - solidMix) * Math.min(1, dt * 10);
      } else {
        trail += (spec.trail - trail) * rate;
        solidMix += (spec.solid - solidMix) * Math.min(1, dt * 8);
      }

      // 240-pt base morph
      if (morphProgress < 1) {
        morphProgress = Math.min(1, morphProgress + dt / morphSec);
        const m = easeOutCubic(morphProgress);
        for (let i = 0; i < N_PTS * 2; i++) curPts[i] = fromPts[i] + (toPts[i] - fromPts[i]) * m;
        let lenSum = 0;
        for (let i = 0; i < N_PTS; i++) {
          const j = (i + 1) % N_PTS;
          lenSum += Math.hypot(curPts[j * 2] - curPts[i * 2], curPts[j * 2 + 1] - curPts[i * 2 + 1]);
        }
        currentArcLen = lenSum > 10 ? lenSum : 10;
      }

      if (!reducedMotion) {
        headPos = (headPos + (speed * dt / currentArcLen) * N_PTS) % N_PTS;
        writeClock += dt * speedMul;
      }

      // Smoothly track active crossing-hub anchor so condensed hub droplet always sits dead-on the curve's center/crossing
      const [tgtHubX, tgtHubY] = hubForShape(activeShape);
      curHubX += (tgtHubX - curHubX) * Math.min(1, dt * 10);
      curHubY += (tgtHubY - curHubY) * Math.min(1, dt * 10);

      // Apply Write squash-and-stretch wave & subtle Hub breathing into drawPts
      const hubScale = 1 - hubCondense * 0.085;
      const hx = curHubX, hy = curHubY;
      if (squashWeight > 0.005 || hubCondense > 0.005) {
        // Left-to-right keystroke ripple: left small loop charges (compresses), right big loop hops & stretches!
        const cyc = (writeClock * 0.95) % 1;
        const leftPulse = cyc < 0.42 ? Math.pow(Math.sin(Math.PI * (cyc / 0.42)), 1.35) : 0;
        const rightCyc = (cyc - 0.22 + 1) % 1;
        const rightPulse = rightCyc < 0.48 ? Math.pow(Math.sin(Math.PI * (rightCyc / 0.48)), 1.35) : 0;

        for (let i = 0; i < N_PTS; i++) {
          let x = curPts[i * 2];
          let y = curPts[i * 2 + 1];

          if (squashWeight > 0.005) {
            const isLeft = x < hx;
            const distNorm = Math.min(1, Math.abs(x - hx) / 26);
            if (isLeft) {
              // Subtle horizontal charge compression + vertical lift on left small loop
              x = hx + (x - hx) * (1 - 0.11 * leftPulse * squashWeight);
              y = hy + (y - hy) * (1 + 0.16 * leftPulse * squashWeight) - 1.3 * leftPulse * distNorm * squashWeight;
            } else {
              // Expansive elastic bounce on right big loop
              x = hx + (x - hx) * (1 + 0.055 * rightPulse * squashWeight);
              y = hy + (y - hy) * (1 + 0.13 * rightPulse * squashWeight) - 1.8 * rightPulse * distNorm * squashWeight;
            }
          }

          if (hubCondense > 0.005) {
            x = hx + (x - hx) * hubScale;
            y = hy + (y - hy) * hubScale;
          }
          drawPts[i * 2] = x;
          drawPts[i * 2 + 1] = y;
        }
      } else {
        drawPts.set(curPts);
      }

      let shakeX = 0;
      if (errorShakeTime < 0.85) {
        errorShakeTime += dt;
        shakeX = 1.6 * Math.sin(TAU * 7 * errorShakeTime) * Math.exp(-7 * errorShakeTime);
      }

      // =====================================================================
      // Render on 64x64 Logical Canvas (Zero-GC 256-LUT Opaque Mixing)
      // =====================================================================
      const sc = px / 64;
      ctx.setTransform(sc, 0, 0, sc, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const pureInk = errorMix < 0.005;
      const pureErr = errorMix > 0.995;
      const lut = pureInk ? inkLUT : pureErr ? errLUT : null;

      ctx.fillStyle = inkLUT[0];
      ctx.fillRect(0, 0, 64, 64);

      if (Math.abs(shakeX) > 1e-4) { ctx.save(); ctx.translate(shakeX, 0); }

      // 1. Guide / Solid Curve
      const baseTone = 0.16 * guide * (1 - hubCondense * 0.35);
      const curveTone = baseTone + (1.0 - baseTone) * solidMix;
      const curveW = guideW + (3.4 - guideW) * solidMix;

      ctx.beginPath();
      ctx.moveTo(drawPts[0], drawPts[1]);
      for (let i = 1; i < N_PTS; i++) ctx.lineTo(drawPts[i * 2], drawPts[i * 2 + 1]);
      ctx.closePath();
      ctx.strokeStyle = lut
        ? lut[(curveTone * 255 + 0.5) | 0]
        : mixDynamicStr(bgRgb, inkRgb, errRgb, errorMix, curveTone);
      ctx.lineWidth = curveW;
      ctx.stroke();

      // 2. Silky Opaque-Mixed Liquid-Mercury Head(s)
      const effBase = (1 - solidMix) * (1 - hubCondense * 0.88);
      const maxSteps = cfg.size <= 28 ? 28 : cfg.size <= 48 ? 44 : 76;

      if (effBase > 0.01 && trail > 0.01) {
        const drawHeadAt = (uCenter: number, weight: number, trailShare: number, maxW: number) => {
          const eff = weight * effBase;
          if (eff <= 0.01 || trailShare <= 0.01) return;
          const headIdx = uCenter * N_PTS;
          const trailVerts = Math.min(0.99, trailShare) * N_PTS;
          const steps = Math.max(16, Math.round(trailShare * maxSteps * 2.2));
          let prevX = 0, prevY = 0;
          for (let i = 0; i <= steps; i++) {
            const s = i / steps;
            let fIdx = headIdx - (1 - s) * trailVerts;
            fIdx = ((fIdx % N_PTS) + N_PTS) % N_PTS;
            const i0 = fIdx | 0;
            const i1 = (i0 + 1) % N_PTS;
            const lt = fIdx - i0;
            const x = drawPts[i0 * 2] + (drawPts[i1 * 2] - drawPts[i0 * 2]) * lt;
            const y = drawPts[i0 * 2 + 1] + (drawPts[i1 * 2 + 1] - drawPts[i0 * 2 + 1]) * lt;
            if (i > 0) {
              const sm = (i - 0.5) / steps;
              const tone = baseTone + (1.0 - baseTone) * Math.pow(sm, fadePow) * eff;
              ctx.strokeStyle = lut
                ? lut[(tone * 255 + 0.5) | 0]
                : mixDynamicStr(bgRgb, inkRgb, errRgb, errorMix, tone);
              ctx.lineWidth = guideW + (maxW - guideW) * Math.pow(sm, widthPow) * eff;
              ctx.beginPath();
              ctx.moveTo(prevX, prevY);
              ctx.lineTo(x, y);
              ctx.stroke();
            }
            prevX = x; prevY = y;
          }
        };

        const rawU = headPos / N_PTS;
        const primaryU = beatWeight > 0.02
          ? applyBeatRelay(rawU, false, beatWeight)
          : applyTimeWarp(rawU, timeWarpWeight);

        if (h3Weight > 0.02) {
          // 3 equidistant (120°) agile beads (Parallel Tools)
          const off2 = 0.5 + (1 / 3 - 0.5) * h3Weight;
          drawHeadAt(primaryU, 1.0, trail, headW);
          drawHeadAt((primaryU + off2) % 1, Math.max(h2Weight, h3Weight), trail, headW);
          drawHeadAt((primaryU + 2 / 3) % 1, h3Weight, trail, headW);
        } else {
          drawHeadAt(primaryU, 1.0, trail, headW);
          if (h2Weight > 0.01) {
            const u2 = beatWeight > 0.02
              ? applyBeatRelay(rawU, true, beatWeight)
              : (primaryU + 0.5) % 1;
            drawHeadAt(u2, h2Weight, trail, headW);
          }
          if (carouselWeight > 0.01) {
            // Smaller counter-returning carousel bead (Search depth counterpoint!)
            const uBack = applyTimeWarp((rawU + 0.52) % 1, timeWarpWeight * 0.7);
            drawHeadAt(uBack, carouselWeight * 0.72, trail * 0.58, guideW + (headW - guideW) * 0.55);
          }
        }
      }

      // 3. Crossing-Hub Condensed Droplet during Seam->Out->Hub->In bloom
      if (hubCondense > 0.03 && solidMix < 0.8) {
        const dotR = (guideW * 0.5 + (headW * 0.58 - guideW * 0.5) * hubCondense);
        const dotTone = baseTone + (1.0 - baseTone) * hubCondense;
        ctx.beginPath();
        ctx.arc(hx, hy, dotR, 0, TAU);
        ctx.fillStyle = lut
          ? lut[(dotTone * 255 + 0.5) | 0]
          : mixDynamicStr(bgRgb, inkRgb, errRgb, errorMix, dotTone);
        ctx.fill();
      }

      if (Math.abs(shakeX) > 1e-4) ctx.restore();
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={ariaLabel ?? STATE_LABELS[state]}
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        flexShrink: 0,
        verticalAlign: 'middle',
      }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{ width: size, height: size, display: 'block' }}
      />
    </span>
  );
};

export default TroolyLoader;
