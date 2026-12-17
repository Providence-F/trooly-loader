# trooly Agent Loader

Zero-dependency, ultra-fast Agent loading animation system built around **trooly's asymmetric lemniscate (`∞`)**, featuring liquid-mercury opaque-mixed HiDPI Canvas rendering and 240-point arc-length topological morphing across the Horizontal Lemniscate Family.

## Live Demo
https://providence-f.github.io/trooly-loader/

## States
- **Idle** — Canonical slender (`3.4u`) trooly asymmetric infinity
- **Thinking** — Canonical trooly `∞` with 1 liquid-mercury head (`60 u/s`, `28%` trail)
- **Working** — Morphs (`520ms`, 240-pt ease-out cubic) into a balanced Horizontal 3-Loop Infinity Chain with 2 opposing heads (`96 u/s`, `22%` trail)
- **Waiting** — Relaxes into a Horizontal Cassini Peanut Oval (`c = 1.15a`, dimmed `60%` guide, `42%` trail at `26 u/s`)
- **Done** — Morphs back to trooly `∞` while the trail smoothly seals to 100% solid brand mark
- **Error** — Settles on trooly `∞` with sole restrained crimson accent and damped horizontal shake (`1.6·sin(14πt)·e^(-7t)`)

## Files
- `index.html` — Zero-external-request standalone interactive studio & Agent turn preview
- `TroolyLoader.tsx` — Zero-dependency React + TypeScript production component
