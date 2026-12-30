// near-cost.js's runs told: medians, and with the thermal service's clock (scripts/lib/thermal.ts) millions of GPU cycles an image.
import { thermalWindow } from "../../../scripts/lib/thermal";

interface Run {
  from: number;
  to: number;
  /** an image's time, the GPU at work all along; the passes' own time as they overlap [ms] */
  gpu: number;
  busy?: number;
  p50: number;
  p95: number;
  images: number;
  passes: Record<string, number>;
}
export interface NearCost {
  cost: 1;
  on: Run[];
  off: Run[];
  stalled: [number, number];
}
const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
const r2 = (x: number) => +x.toFixed(2);
/** An image that waits for its turn — 60 or 30 a second, the screen's 120 — says nothing of what it costs. */
const paced = (ms: number) => [1000 / 120, 1000 / 60, 1000 / 30].some((p) => Math.abs(ms - p) < 0.004 * p);

/** The GPU's clock over a run [MHz]. The service tells every five seconds the mean of the five that ended 2.6 s before: of its snapshots
 *  the one that lies the most within the run. */
export function clockOver(
  from: number,
  to: number,
  at = (a: number, b: number) => thermalWindow(a, b)?.gpuMHz?.median ?? null,
): number | null {
  const best = (from + to) / 2 + 2500 + 2600;
  for (const off of [900, 1800, 2700]) {
    const mhz = at(best - off, best + off);
    if (mhz !== null) return mhz;
  }
  return null;
}
export function costTold(c: NearCost, clock: (a: number, b: number) => number | null = clockOver) {
  const side = (runs: Run[]) => {
    const mhz = runs.map((r) => clock(r.from, r.to));
    const cycles = runs.map((r, i) => (mhz[i] ? r2((r.gpu * mhz[i]!) / 1000) : null));
    const known = cycles.filter((x): x is number => x !== null);
    const names = [...new Set(runs.flatMap((r) => Object.keys(r.passes)))];
    return {
      ms: runs.map((r) => r2(r.gpu)),
      busy: runs.map((r) => r.busy ?? 0),
      paced: runs.filter((r) => paced(r.gpu)).length,
      mhz,
      cycles: known.length ? mid(known) : null,
      // (A/A: how far the same state lies from itself)
      spread: known.length ? r2(Math.max(...known) - Math.min(...known)) : null,
      images: { p50: mid(runs.map((r) => r.p50)), p95: mid(runs.map((r) => r.p95)) },
      passes: Object.fromEntries(
        names.map((n) => [n, r2(mid(runs.map((r, i) => (mhz[i] ? ((r.passes[n] ?? 0) * mhz[i]!) / 1000 : (r.passes[n] ?? 0)))))]),
      ),
    };
  };
  const on = side(c.on),
    off = side(c.off);
  const passes = [...new Set([...Object.keys(on.passes), ...Object.keys(off.passes)])]
    .map((n) => [n, on.passes[n] ?? 0, off.passes[n] ?? 0] as const)
    .filter(([, a, b]) => Math.abs(a - b) > 0.04)
    .sort((x, y) => y[1] - y[2] - (x[1] - x[2]));
  const { passes: _a, ...A } = on,
    { passes: _b, ...B } = off;
  return {
    on: A,
    off: B,
    more: on.cycles !== null && off.cycles !== null && on.paced + off.paced < 2 ? r2(on.cycles - off.cycles) : null,
    stalled: c.stalled,
    passes,
  };
}
