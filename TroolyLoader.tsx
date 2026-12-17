import React, { useEffect, useRef } from 'react';

export type TroolyAgentState =
  | 'idle'
  | 'thinking'
  | 'working'
  | 'waiting'
  | 'done'
  | 'error';

export interface TroolyTuning {
  guideWidth?: number; // default 2.8
  headWidth?: number; // default 5.2
  fadeCurve?: number; // default 1.6
  widthCurve?: number; // default 1.1
  morphMs?: number; // default 520
  speedScale?: number; // default 1.0
}

export interface TroolyLoaderProps {
  /** Current Agent state. All transitions morph smoothly over 240 arc-length vertices. */
  state?: TroolyAgentState;
  /** Square canvas size in CSS pixels (recommended ~1.5x adjacent text size, e.g., 24–32px inline). */
  size?: number;
  /** Light or dark surface preset for exact opaque background-ink tone mixing (zero alpha beading). */
  theme?: 'light' | 'dark';
  /** Optional custom ink hex color (defaults to #121926 light / #F0F3F8 dark). */
  inkColor?: string;
  /** Optional custom surface background hex color used for opaque mixing. */
  bgColor?: string;
  /** Optional custom restrained error hex color (defaults to #D92D20 light / #F97066 dark). */
  errorColor?: string;
  /** Optional kubai-compatible motion/stroke tuning overrides. */
  tuning?: TroolyTuning;
  /** Optional className on wrapper span. */
  className?: string;
  /** Accessible status label announced to screen readers. */
  ariaLabel?: string;
}

// ============================================================================
// trooly Agent Loader — Pure kubai-agent-loaders Craft × Horizontal Lemniscate Family
//
// Rendering Physics (faithful to kubai-agent-loaders):
//   - 64x64 logical square, center (32, 32), safe radius <= 26, HiDPI 2x–3x Canvas
//   - Full closed curve guide: 2.8 units wide at 16% opaque-mixed ink
//   - Tapered liquid-mercury trail (tail s=0 -> head s=1):
//       tone  = 16% + 84% * s^1.6  (OPAQUE mix of bg & ink — zero dark overlap beads!)
//       width = 2.8 + 2.4 * s^1.1  (grows seamlessly out of guide into 5.2u head)
//   - 240-point uniform arc-length resampling + shortest-path alignment over 520ms ease-out cubic
//   - Zero flat 2D propeller spin, zero cliché checkmarks/crosses, zero garish VFX
//
// Horizontal Lemniscate Family:
//   - Idle:     Pristine slender (3.4u) trooly asymmetric ∞
//   - Thinking: trooly asymmetric ∞ (1 head, 60 u/s, trail 28%, guide 100%)
//   - Working:  Balanced 3-loop horizontal infinity chain (2 heads 180° apart, 96 u/s, trail 22%)
//   - Waiting:  Relaxed horizontal Cassini peanut oval (1 head, 26 u/s, trail 42%, guide 60%)
//   - Done:     Morphs back to trooly ∞ while trail smoothly seals to 100% crisp solid logo
//   - Error:    Settles to trooly ∞ in sole restrained crimson + damped shake 1.6·sin(14πt)·e^(-7t)
// ============================================================================

const N_PTS = 240;
const CX = 32;
const CY = 32;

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

type Pt = { x: number; y: number };
type RGB = [number, number, number];
type ShapeKey = 'trooly' | 'chain3' | 'cassini_peanut';

interface StateSpec {
  shape: ShapeKey;
  speed: number; // logical units / second along arc length
  trail: number; // fraction of total curve [0..1]
  guide: number; // guide strength [0..1]
  head2: number; // secondary 180-deg head prominence [0..1]
  solid: number; // 1 = crisp solid 3.4u trooly logo (Idle/Done/Error), 0 = guided liquid trail
  isError: number; // 1 = sole restrained crimson accent
}

const STATE_SPECS: Record<TroolyAgentState, StateSpec> = {
  idle: {
    shape: 'trooly',
    speed: 0,
    trail: 0.28,
    guide: 1.0,
    head2: 0,
    solid: 1.0,
    isError: 0,
  },
  thinking: {
    shape: 'trooly',
    speed: 60,
    trail: 0.28,
    guide: 1.0,
    head2: 0,
    solid: 0,
    isError: 0,
  },
  working: {
    shape: 'chain3',
    speed: 96,
    trail: 0.22,
    guide: 1.0,
    head2: 1.0,
    solid: 0,
    isError: 0,
  },
  waiting: {
    shape: 'cassini_peanut',
    speed: 26,
    trail: 0.42,
    guide: 0.6,
    head2: 0,
    solid: 0,
    isError: 0,
  },
  done: {
    shape: 'trooly',
    speed: 0,
    trail: 1.0,
    guide: 1.0,
    head2: 0,
    solid: 1.0,
    isError: 0,
  },
  error: {
    shape: 'trooly',
    speed: 0,
    trail: 0.28,
    guide: 1.0,
    head2: 0,
    solid: 1.0,
    isError: 1.0,
  },
};

const STATE_LABELS: Record<TroolyAgentState, string> = {
  idle: 'Trooly ready',
  thinking: 'Trooly thinking',
  working: 'Trooly working',
  waiting: 'Trooly waiting for input',
  done: 'Trooly completed',
  error: 'Trooly encountered an error',
};

function parseHex(hex: string): RGB {
  const c = hex.replace('#', '').trim();
  const full = c.length === 3 ? c[0] + c[0] + c[1] + c[1] + c[2] + c[2] : c;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const c = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * c,
    a[1] + (b[1] - a[1]) * c,
    a[2] + (b[2] - a[2]) * c,
  ];
}

function mixRgbStr(bg: RGB, fg: RGB, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const r = Math.round(bg[0] + (fg[0] - bg[0]) * c);
  const g = Math.round(bg[1] + (fg[1] - bg[1]) * c);
  const b = Math.round(bg[2] + (fg[2] - bg[2]) * c);
  return `rgb(${r},${g},${b})`;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/** Resamples any closed dense polyline into N evenly spaced points by arc length. */
function resampleClosed(raw: Pt[], N: number): { pts: Pt[]; totalLen: number } {
  const M = raw.length;
  const cum = new Float64Array(M + 1);
  let total = 0;
  for (let i = 0; i < M; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % M];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cum[i + 1] = total;
  }
  const pts: Pt[] = new Array(N);
  let seg = 0;
  for (let i = 0; i < N; i++) {
    const target = (i / N) * total;
    while (seg < M - 1 && cum[seg + 1] < target) seg++;
    const span = Math.max(1e-8, cum[seg + 1] - cum[seg]);
    const frac = (target - cum[seg]) / span;
    const a = raw[seg];
    const b = raw[(seg + 1) % M];
    pts[i] = { x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac };
  }
  return { pts, totalLen: total };
}

/** 1. Canonical fitted trooly asymmetric infinity (half-width 25.0 inside 64x64). */
function generateTroolyRaw(): Pt[] {
  const M = 720;
  const raw: Pt[] = new Array(M);
  const scale = 50.0 / TROOLY_FIT.rawW;
  const cr = Math.cos(TROOLY_FIT.rot);
  const sr = Math.sin(TROOLY_FIT.rot);
  for (let i = 0; i < M; i++) {
    // Walk backwards from PI -> -PI so the head soars UP-RIGHT out of the crossing
    const u = Math.PI - (i / M) * Math.PI * 2;
    const s = Math.sin(u);
    const c = Math.cos(u);
    const denomB = 1.0 + TROOLY_FIT.gamma * c * c;
    const bx = s / denomB;
    const by = (s * c) / denomB;
    const persp = 1.0 / (1.0 - TROOLY_FIT.p * bx);
    const px =
      TROOLY_FIT.sx * bx * persp +
      TROOLY_FIT.c2x * Math.cos(2 * u) +
      TROOLY_FIT.s2x * Math.sin(2 * u);
    const py =
      TROOLY_FIT.sy * by * persp +
      TROOLY_FIT.c2y * Math.cos(2 * u) +
      TROOLY_FIT.s3y * Math.sin(3 * u);
    const rx = px * cr - py * sr;
    const ry = px * sr + py * cr;
    raw[i] = {
      x: CX + (rx - TROOLY_FIT.midX) * scale,
      y: CY + (ry - TROOLY_FIT.midY) * scale,
    };
  }
  return raw;
}

/** 2. Balanced Horizontal 3-Loop Infinity Chain (loop widths ~16.9 : 18.2 : 16.9, half-width 25.5). */
function generateChain3Raw(): Pt[] {
  const M = 720;
  const raw: Pt[] = new Array(M);
  for (let i = 0; i < M; i++) {
    const t = (i / M) * Math.PI * 2;
    const x = 25.5 * ((Math.cos(t) + 0.11 * Math.cos(3 * t)) / 1.11);
    const y = 12.6 * Math.sin(3 * t);
    raw[i] = { x: CX + x, y: CY + y };
  }
  return raw;
}

/** 3. Authentic Horizontal Cassini Peanut Oval (c = 1.15a, relaxed open-waisted infinity cradle). */
function generateCassiniPeanutRaw(): Pt[] {
  const M = 720;
  const raw: Pt[] = new Array(M);
  const ratio = 1.15;
  const r4 = Math.pow(ratio, 4);
  const maxR = Math.sqrt(1 + ratio * ratio);
  const scale = 24.8 / maxR;
  for (let i = 0; i < M; i++) {
    const th = (i / M) * Math.PI * 2;
    const cos2 = Math.cos(2 * th);
    const sin2 = Math.sin(2 * th);
    const r = Math.sqrt(Math.max(0, cos2 + Math.sqrt(Math.max(0, r4 - sin2 * sin2)))) * scale;
    raw[i] = {
      x: CX + r * Math.cos(th),
      y: CY + r * Math.sin(th),
    };
  }
  return raw;
}

const SHAPES: Record<ShapeKey, { pts: Pt[]; totalLen: number }> = {
  trooly: resampleClosed(generateTroolyRaw(), N_PTS),
  chain3: resampleClosed(generateChain3Raw(), N_PTS),
  cassini_peanut: resampleClosed(generateCassiniPeanutRaw(), N_PTS),
};

/** Finds cyclic index shift & orientation minimizing squared vertex travel during morphs. */
function findOptimalAlignment(from: Pt[], to: Pt[]): { aligned: Pt[]; shift: number; rev: boolean } {
  const N = from.length;
  let bestShift = 0;
  let bestRev = false;
  let bestCost = Infinity;

  for (const rev of [false, true]) {
    for (let k = 0; k < N; k += 4) {
      let cost = 0;
      for (let i = 0; i < N; i += 4) {
        const idx = rev ? (k - i + N) % N : (i + k) % N;
        const dx = from[i].x - to[idx].x;
        const dy = from[i].y - to[idx].y;
        cost += dx * dx + dy * dy;
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestShift = k;
        bestRev = rev;
      }
    }
  }

  let refined = bestShift;
  bestCost = Infinity;
  for (let dk = -4; dk <= 4; dk++) {
    const k = (bestShift + dk + N) % N;
    let cost = 0;
    for (let i = 0; i < N; i += 2) {
      const idx = bestRev ? (k - i + N) % N : (i + k) % N;
      const dx = from[i].x - to[idx].x;
      const dy = from[i].y - to[idx].y;
      cost += dx * dx + dy * dy;
    }
    if (cost < bestCost) {
      bestCost = cost;
      refined = k;
    }
  }

  const aligned: Pt[] = new Array(N);
  for (let i = 0; i < N; i++) {
    const idx = bestRev ? (refined - i + N) % N : (i + refined) % N;
    aligned[i] = { x: to[idx].x, y: to[idx].y };
  }
  return { aligned, shift: refined, rev: bestRev };
}

function samplePolyline(pts: Pt[], fIdx: number): Pt {
  const N = pts.length;
  const w = ((fIdx % N) + N) % N;
  const i0 = Math.floor(w);
  const i1 = (i0 + 1) % N;
  const t = w - i0;
  return {
    x: pts[i0].x + (pts[i1].x - pts[i0].x) * t,
    y: pts[i0].y + (pts[i1].y - pts[i0].y) * t,
  };
}

export const TroolyLoader: React.FC<TroolyLoaderProps> = ({
  state = 'thinking',
  size = 30,
  theme = 'light',
  inkColor,
  bgColor,
  errorColor,
  tuning,
  className,
  ariaLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ state, size, theme, inkColor, bgColor, errorColor, tuning });
  propsRef.current = { state, size, theme, inkColor, bgColor, errorColor, tuning };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let prevState: TroolyAgentState = propsRef.current.state;
    const initSpec = STATE_SPECS[prevState];

    let activeShape: ShapeKey = initSpec.shape;
    let fromPts: Pt[] = SHAPES[activeShape].pts.map((p) => ({ ...p }));
    let toPts: Pt[] = SHAPES[activeShape].pts.map((p) => ({ ...p }));
    let currentPts: Pt[] = toPts.map((p) => ({ ...p }));
    let morphProgress = 1;
    let currentArcLen = SHAPES[activeShape].totalLen;

    let speed = initSpec.speed;
    let trail = initSpec.trail;
    let guide = initSpec.guide;
    let head2Weight = initSpec.head2;
    let solidMix = initSpec.solid;
    let errorMix = initSpec.isError;
    let headPos = 0;

    // One-shot closure sweep when entering Done & damped shake when entering Error
    let doneSealProgress = prevState === 'done' ? 1 : 0;
    let errorShakeTime = 99;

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

      // Sync HiDPI canvas
      const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 2));
      const px = Math.round(cfg.size * dpr);
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
      }

      const bgRgb = parseHex(cfg.bgColor ?? (cfg.theme === 'dark' ? '#13161E' : '#FFFFFF'));
      const inkRgb = parseHex(cfg.inkColor ?? (cfg.theme === 'dark' ? '#F0F3F8' : '#121926'));
      const errRgb = parseHex(cfg.errorColor ?? (cfg.theme === 'dark' ? '#F97066' : '#D92D20'));

      // Detect state transitions
      if (cfg.state !== prevState) {
        const nextSpec = STATE_SPECS[cfg.state];
        if (nextSpec.shape !== activeShape) {
          const rawTarget = SHAPES[nextSpec.shape].pts;
          const { aligned, shift, rev } = findOptimalAlignment(currentPts, rawTarget);
          fromPts = currentPts.map((p) => ({ ...p }));
          toPts = aligned;
          headPos = rev
            ? ((shift - headPos) % N_PTS + N_PTS) % N_PTS
            : ((headPos - shift) % N_PTS + N_PTS) % N_PTS;
          activeShape = nextSpec.shape;
          morphProgress = reducedMotion ? 1 : 0;
        }
        if (cfg.state === 'done') {
          doneSealProgress = reducedMotion ? 1 : 0;
        }
        if (cfg.state === 'error') {
          errorShakeTime = reducedMotion ? 99 : 0;
        }
        prevState = cfg.state;
      }

      const spec = STATE_SPECS[cfg.state];
      // Exact kubai-agent-loaders follow rates: x7 normal, x16 into Error, x4 into Done
      const rate =
        cfg.state === 'error'
          ? Math.min(1, dt * 16)
          : cfg.state === 'done'
            ? Math.min(1, dt * 4)
            : Math.min(1, dt * 7);

      const targetSpeed = spec.speed * speedMul;
      speed += (targetSpeed - speed) * rate;
      guide += (spec.guide - guide) * rate;
      head2Weight += (spec.head2 - head2Weight) * Math.min(1, dt * 8);
      errorMix += (spec.isError - errorMix) * Math.min(1, dt * 11);

      // In Done: smoothly expand trail from current % -> 100% over 460ms, then blend solidMix cleanly to 1
      if (cfg.state === 'done') {
        doneSealProgress = Math.min(1, doneSealProgress + dt / 0.46);
        const sealEase = easeOutCubic(doneSealProgress);
        trail += (1.0 - trail) * Math.min(1, dt * 9.5);
        solidMix += (sealEase - solidMix) * Math.min(1, dt * 10);
      } else {
        trail += (spec.trail - trail) * rate;
        solidMix += (spec.solid - solidMix) * Math.min(1, dt * 8);
      }

      // 240-point morph update (520ms ease-out cubic)
      if (morphProgress < 1) {
        morphProgress = Math.min(1, morphProgress + dt / morphSec);
      }
      const mEase = easeOutCubic(morphProgress);
      let lenSum = 0;
      for (let i = 0; i < N_PTS; i++) {
        currentPts[i].x = fromPts[i].x + (toPts[i].x - fromPts[i].x) * mEase;
        currentPts[i].y = fromPts[i].y + (toPts[i].y - fromPts[i].y) * mEase;
      }
      for (let i = 0; i < N_PTS; i++) {
        const a = currentPts[i];
        const b = currentPts[(i + 1) % N_PTS];
        lenSum += Math.hypot(b.x - a.x, b.y - a.y);
      }
      currentArcLen = Math.max(10, lenSum);

      if (!reducedMotion) {
        headPos = (headPos + (speed * dt / currentArcLen) * N_PTS) % N_PTS;
      }

      // Exact kubai damped horizontal micro-shake on Error: 1.6 * sin(2π * 7t) * e^(-7t)
      let shakeX = 0;
      if (errorShakeTime < 0.85) {
        errorShakeTime += dt;
        shakeX = 1.6 * Math.sin(Math.PI * 2 * 7 * errorShakeTime) * Math.exp(-7 * errorShakeTime);
      }

      // =====================================================================
      // Render on 64x64 Logical Canvas (Pure Opaque bg->ink Mixing)
      // =====================================================================
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, px, px);
      const sc = px / 64;
      ctx.setTransform(sc, 0, 0, sc, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const activeInk = mixRgb(inkRgb, errRgb, errorMix);

      ctx.save();
      if (Math.abs(shakeX) > 1e-4) ctx.translate(shakeX, 0);

      // 1. Complete closed curve guide (2.8u at 16% ink) — or crisp solid 3.4u trooly mark in Idle/Done/Error
      const baseTone = 0.16 * guide;
      const curveTone = baseTone + (1.0 - baseTone) * solidMix;
      const curveWidth = guideW + (3.4 - guideW) * solidMix;

      ctx.beginPath();
      ctx.moveTo(currentPts[0].x, currentPts[0].y);
      for (let i = 1; i < N_PTS; i++) {
        ctx.lineTo(currentPts[i].x, currentPts[i].y);
      }
      ctx.closePath();
      ctx.strokeStyle = mixRgbStr(bgRgb, activeInk, curveTone);
      ctx.lineWidth = curveWidth;
      ctx.stroke();

      // 2. Silky Opaque-Mixed Liquid-Mercury Tapered Trail(s)
      //    Grows seamlessly out of the 16% 2.8u guide into a 100% 5.2u head!
      const drawMercuryHead = (offsetFrac: number, weight: number) => {
        const eff = weight * (1 - solidMix);
        if (eff <= 0.01 || trail <= 0.01) return;

        const headIdx = headPos + offsetFrac * N_PTS;
        const trailVerts = Math.min(0.99, trail) * N_PTS;
        const steps = Math.max(28, Math.round(trail * 130));
        const baseT = 0.16 * guide;

        for (let i = 0; i < steps; i++) {
          const s0 = i / steps;
          const s1 = (i + 1) / steps;
          const sMid = (s0 + s1) * 0.5;
          const pA = samplePolyline(currentPts, headIdx - (1 - s0) * trailVerts);
          const pB = samplePolyline(currentPts, headIdx - (1 - s1) * trailVerts);

          const tone = baseT + (1.0 - baseT) * Math.pow(sMid, fadePow) * eff;
          const w = guideW + (headW - guideW) * Math.pow(sMid, widthPow) * eff;

          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.strokeStyle = mixRgbStr(bgRgb, activeInk, tone);
          ctx.lineWidth = w;
          ctx.stroke();
        }
      };

      drawMercuryHead(0, 1.0);
      if (head2Weight > 0.01) {
        drawMercuryHead(0.5, head2Weight);
      }

      ctx.restore();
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
