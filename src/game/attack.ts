// The air-to-ground attack's solution (docs/PLAN-GUERRE-AAA.md W13d — the PCD's ATK page): a GBU-32 released now, flown
// to its aim by its own guidance (game/combat.ts guideBomb — the one the bombs in flight use): its time of fall, how far
// it lands from the aim; the release's reach along the line to the aim (the nearest and the farthest points it can
// still glide to, at the aim's height). Pure, in the fight's frame (local east, north, up [m]).

import { guideBomb, JDAM, type Player } from "./combat";

type V3 = [number, number, number];

/** A bomb's step for the solution [s] (the world steps the real ones at the frame's; 0.2 s lands within a few m of it) */
const STEP = 0.2;
/** the longest fall flown [s] */
const MAX_T = 150;
/** a release counted in reach when the bomb lands this close to its aim [m] (a third of the blast's radius) */
export const IN_REACH = JDAM.blast / 3;

export interface JdamFall {
  /** its time of fall [s] */
  tof: number;
  /** where it lands, how far from the aim [m] */
  impact: V3;
  miss: number;
  inReach: boolean;
}

/** A GBU-32 released now from P (off the bay, 1.5 m under), guided to `aim`, flown to the ground (`groundZ`) or its aim. */
export function jdamFall(P: Player, aim: V3, groundZ: (e: number, n: number) => number): JdamFall {
  const b = {
    p: [P.p[0] - P.up[0] * 1.5, P.p[1] - P.up[1] * 1.5, P.p[2] - P.up[2] * 1.5] as V3,
    v: [...P.v] as V3,
    aim,
  };
  let t = 0;
  for (; t < MAX_T; t += STEP) {
    const was = b.p;
    guideBomb(b, STEP);
    // (its aim passed — it fell through the aim's height near it —, or the ground met)
    if (b.p[2] <= aim[2] && was[2] > aim[2]) {
      const k = (was[2] - aim[2]) / Math.max(was[2] - b.p[2], 1e-6);
      b.p = [was[0] + (b.p[0] - was[0]) * k, was[1] + (b.p[1] - was[1]) * k, aim[2]];
      t += STEP * k;
      break;
    }
    if (b.p[2] <= groundZ(b.p[0], b.p[1])) {
      t += STEP;
      break;
    }
  }
  const miss = Math.hypot(b.p[0] - aim[0], b.p[1] - aim[1], b.p[2] - aim[2]);
  return { tof: t, impact: b.p, miss, inReach: miss < IN_REACH };
}

export interface JdamReach {
  /** the nearest and farthest points it reaches along the line to the aim [m from the craft, level] (null: none — out of
   *  reach whatever the range) */
  rMin: number | null;
  rMax: number | null;
}

/**
 * The release's reach now (its launch acceptability region along the line to the aim): the points at the aim's height,
 * along the bearing from the craft to it, that a bomb released now lands on — the farthest and the nearest, each found by
 * halving (`iters` falls each). `groundZ` stops a fall on the relief before.
 */
export function jdamReach(P: Player, aim: V3, groundZ: (e: number, n: number) => number, iters = 7): JdamReach {
  const de = aim[0] - P.p[0],
    dn = aim[1] - P.p[1];
  const d = Math.hypot(de, dn);
  const ue = d > 1 ? de / d : P.fwd[0] / (Math.hypot(P.fwd[0], P.fwd[1]) || 1),
    un = d > 1 ? dn / d : P.fwd[1] / (Math.hypot(P.fwd[0], P.fwd[1]) || 1);
  const at = (r: number): V3 => [P.p[0] + ue * r, P.p[1] + un * r, aim[2]];
  const ok = (r: number) => jdamFall(P, at(r), groundZ).inReach;
  // (a point it reaches: the aim's own range, else the unguided fall's along the line, else a few tried)
  const h = Math.max(P.p[2] - aim[2], 0);
  const sp = Math.hypot(P.v[0], P.v[1]);
  const ballistic = sp * Math.sqrt((2 * h) / 9.80665);
  let inside: number | null = null;
  for (const r of [d, ballistic, ballistic * 0.6, ballistic * 1.4])
    if (r > 0 && ok(r)) {
      inside = r;
      break;
    }
  if (inside === null) return { rMin: null, rMax: null };
  // (the farthest: stepped out until it fails — 150 km at most —, then halved between)
  let lo = inside,
    hi = Math.max(inside * 1.6, 2000);
  while (hi < 150_000 && ok(hi)) {
    lo = hi;
    hi *= 1.6;
  }
  if (hi >= 150_000 && ok(150_000)) lo = 150_000;
  else
    for (let k = 0; k < iters; k++) {
      const m = (lo + hi) / 2;
      if (ok(m)) lo = m;
      else hi = m;
    }
  const rMax = lo;
  // (the nearest: under it — a point behind is none —; 0 when it reaches the point under the craft)
  let a = 0,
    b = inside;
  if (ok(0)) b = 0;
  else
    for (let k = 0; k < iters; k++) {
      const m = (a + b) / 2;
      if (ok(m)) b = m;
      else a = m;
    }
  return { rMin: b, rMax };
}
