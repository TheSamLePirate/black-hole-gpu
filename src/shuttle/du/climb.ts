// The computers' pages of the climb and of the return to the launch site (docs/PLAN-NAVETTE-HELICOPTERES.md, N9 — the Shuttle Crew Operations
// Manual, 2.6 and 5.2): « LAUNCH TRAJ », « ASCENT TRAJ » 1 under the boosters and 2 on the main engines alone, « RTLS TRAJ ». The craft on
// the height against the speed, over NASA's reference ascent (ascent-data.ts) and the way the guidance sees to the cut-off; on the way back,
// the speed it has towards the runway against the one its distance needs. Characters and strokes through a pen (dps.ts). Pure.

import { type AbortMode, backSpeed } from "../aborts";
import { REFERENCE } from "../ascent-data";

/** The climb's figures (data.ts): feet, feet a second, nautical miles, seconds, percents. */
export interface ClimbData {
  /** the mission's clock: before the lift-off, negative */
  t: number;
  stage: "pad" | "boosters" | "engines" | "coast";
  power: number;
  /** the tank's propellant [%]; what is left of the stage [s] */
  prop: number;
  left: number;
  /** relative to the Earth, inertial; the height over the ground */
  vrel: number;
  vi: number;
  h: number;
  hdot: number;
  q: number;
  nz: number;
  apo: number | null;
  peri: number | null;
  /** the orbit asked: its height [nm], its tilt [°] */
  altNm: number;
  inc: number;
  /** the engine lost: 0 the centre, 1 the left, 2 the right */
  out: readonly number[];
  abort: { mode: AbortMode; leg: string; site: string | null } | null;
  able: { rtls: boolean; tal: boolean; ato: boolean; meco: boolean } | null;
  /** the guidance's way to the cut-off: inertial speed, height */
  ahead: readonly (readonly [number, number])[];
  /** on the way back: the way to the runway, the speed towards it */
  back: { nm: number; v: number } | null;
}

export interface Pen {
  put(c: number, r: number, s: string, bright?: boolean): void;
  seg(...p: number[]): void;
  dashed(on: boolean): void;
  /** the craft's triangle, a prediction's ring, at a column and a row */
  craft(c: number, r: number): void;
  ring(c: number, r: number): void;
}

const FT = 3.28084;
const NM = 1852;
const pad = (v: number, n: number, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : "").padStart(n);
const two = (v: number) => String(Math.floor(v)).padStart(2, "0");
/** the clock before or after the lift-off */
export const met = (t: number) => `${t < 0 ? "-" : "+"}${two(Math.abs(t) / 3600)}:${two((Math.abs(t) / 60) % 60)}:${two(Math.abs(t) % 60)}`;

/** The Earth's own turn eastward at Kennedy [ft/s]: NASA's reference is due east, its speeds over the ground. */
const SPIN = 409 * FT;
const BOX = { x: 4, y: 2, w: 29, h: 18 } as const;

interface Frame {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  dx: number;
  dy: number;
}
/** the box, its scales: a line's place from its figures, clipped */
function graph(p: Pen, f: Frame, sx: (v: number) => string, sy: (v: number) => string) {
  const { x, y, w, h } = BOX;
  p.seg(x, y, x + w, y, x + w, y + h, x, y + h, x, y);
  const at = (a: number, b: number) => [x + ((a - f.x0) / (f.x1 - f.x0)) * w, y + h - ((b - f.y0) / (f.y1 - f.y0)) * h] as const;
  for (let v = f.x0; v <= f.x1 + 1e-6; v += f.dx) {
    const [c] = at(v, f.y0);
    p.seg(c, y + h - 0.35, c, y + h);
    const s = sx(v);
    p.put(Math.min(Math.round(c - s.length / 2), x + w + 1 - s.length), y + h + 0.6, s);
  }
  for (let v = f.y0; v <= f.y1 + 1e-6; v += f.dy) {
    const [, r] = at(f.x0, v);
    p.seg(x, r, x + 0.6, r);
    p.put(0, r - 0.5, sy(v).padStart(3));
  }
  const inside = (a: number, b: number) => a >= f.x0 && a <= f.x1 && b >= f.y0 && b <= f.y1;
  const line = (pts: readonly (readonly [number, number])[]) => {
    let run: number[] = [];
    for (const [a, b] of pts) {
      if (inside(a, b)) run.push(...at(a, b));
      else {
        if (run.length > 2) p.seg(...run);
        run = [];
      }
    }
    if (run.length > 2) p.seg(...run);
  };
  const mark = (a: number, b: number, ring = false) => {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return;
    const [c, r] = at(Math.min(Math.max(a, f.x0), f.x1), Math.min(Math.max(b, f.y0), f.y1));
    if (ring) p.ring(c, r);
    else p.craft(c, r);
  };
  return { line, mark };
}

export const climbTitle = (d: ClimbData): string =>
  d.stage === "pad"
    ? "LAUNCH TRAJ"
    : d.abort?.mode === "rtls" && d.stage !== "boosters"
      ? "RTLS TRAJ"
      : `ASCENT TRAJ ${d.stage === "boosters" ? 1 : 2}`;

const ENGINES = ["C", "L", "R"] as const;

/** the page's characters and strokes (`accel`: the speed gained a second [ft/s²], for where it will be) */
export function climbPage(d: ClimbData, accel: number, p: Pen) {
  const row = (r: number, k: string, s: string, bright = false) => {
    p.put(35, r, k);
    p.put(50 - s.length, r, s, bright);
  };
  const back = climbTitle(d) === "RTLS TRAJ";
  if (back) {
    // (the way to the runway across, the speed towards it up: the line asked — cut where the craft meets it)
    const g = graph(
      p,
      { x0: 0, x1: 450, y0: -6000, y1: 9000, dx: 90, dy: 3000 },
      (v) => String(v),
      (v) => String(v / 1000),
    );
    p.dashed(true);
    g.line(Array.from({ length: 31 }, (_, i) => [140 + 10 * i, backSpeed((140 + 10 * i) * NM) * FT] as const));
    p.dashed(false);
    p.seg(BOX.x, BOX.y + BOX.h * 0.6, BOX.x + BOX.w, BOX.y + BOX.h * 0.6);
    if (d.back) g.mark(d.back.nm, d.back.v);
    p.put(5, 21.6, "NM TO RWY");
  } else {
    const one = d.stage === "pad" || d.stage === "boosters";
    const g = one
      ? graph(
          p,
          { x0: 0, x1: 5000, y0: 0, y1: 180_000, dx: 1000, dy: 30_000 },
          (v) => String(v / 1000),
          (v) => String(v / 1000),
        )
      : graph(
          p,
          { x0: 5000, x1: 29_000, y0: 120_000, y1: 420_000, dx: 6000, dy: 60_000 },
          (v) => String(v / 1000),
          (v) => String(v / 1000),
        );
    p.dashed(true);
    g.line(REFERENCE.map(([, v, h]) => [v * FT + (one ? 0 : SPIN), h * 1000 * FT] as const));
    p.dashed(false);
    if (!one && d.ahead.length) {
      g.line(d.ahead);
      g.mark(...(d.ahead[d.ahead.length - 1] as [number, number]), true);
    }
    const v = one ? d.vrel : d.vi;
    // (where it will be in 30 s, in 60 s)
    if (d.stage === "boosters" && d.t > 5) for (const s of [15, 30]) g.mark(v + accel * s, d.h + d.hdot * s, true);
    g.mark(v, d.h);
    p.put(5, 21.6, one ? "V REL KFPS" : "V INRTL KFPS");
  }
  p.put(BOX.x + 1, BOX.y + 0.3, back ? "KFPS" : "KFT");
  // ---- the figures
  row(2, "MET", met(d.t));
  row(3, "V REL", pad(d.vrel, 6));
  row(4, "V INRTL", pad(d.vi, 6));
  row(5, "H KFT", pad(d.h / 1000, 5, 1));
  row(6, "Ḣ", pad(d.hdot, 5));
  row(7, "Q PSF", pad(d.q, 4));
  row(8, "NZ", d.nz.toFixed(2), d.nz > 3.05);
  row(10, "THROT %", pad(d.power, 3));
  row(11, "PRPLT %", pad(d.prop, 3), d.prop < 2 && d.stage === "engines");
  if (d.stage === "boosters") row(12, "SRB SEP", `${pad(Math.max(d.left, 0), 3)}S`, d.left < 10);
  else if (d.stage === "engines") row(12, "MECO", `${pad(Math.max(d.left, 0), 3)}S`, d.left < 15);
  else if (d.stage === "coast") row(12, "ET SEP", d.left > 0 ? `${pad(d.left, 3)}S` : "DONE", true);
  else row(12, "SRB IGN", `${pad(Math.max(-d.t, 0), 3)}S`);
  p.put(35, 13, "SSME");
  [1, 0, 2].forEach((k, i) => p.put(41 + i * 3, 13, d.out.includes(k) ? `${ENGINES[k]}*` : ENGINES[k]!, d.out.includes(k)));
  if (back) {
    row(15, "RWY NM", d.back ? pad(d.back.nm, 4) : "");
    row(16, "V TO RWY", d.back ? pad(d.back.v, 6) : "");
    row(17, "V REQD", d.back ? pad(backSpeed(d.back.nm * NM) * FT, 6) : "");
    row(
      18,
      "PHASE",
      { out: "OUTBOUND", turn: "PPA", back: "FLYBACK", tank: "ET SEP" }[d.abort?.leg ?? ""] ??
        (d.abort?.leg ?? "").slice(0, 8).toUpperCase(),
      true,
    );
  } else {
    row(15, "HA NM", d.apo === null ? "" : pad(d.apo, 4));
    row(16, "HP NM", d.peri === null || d.peri < -999 ? "----" : pad(d.peri, 4));
    row(17, "TGT HA", pad(d.altNm, 4));
    row(18, "TGT INC", d.inc.toFixed(1));
  }
  // ---- the aborts: what two engines still allow, the one under way
  p.put(35, 20, "ABORT");
  if (d.abort) p.put(41, 20, d.abort.mode === "contingency" ? "CONT" : d.abort.mode.toUpperCase(), true);
  if (d.abort?.site) p.put(35, 21, d.abort.site.slice(0, 15).toUpperCase());
  else if (d.able)
    (["rtls", "tal", "ato", "meco"] as const).forEach((k, i) =>
      p.put(35 + (i % 2) * 8, 21 + Math.floor(i / 2), `${k.toUpperCase()}${d.able![k] ? "*" : ""}`),
    );
}
