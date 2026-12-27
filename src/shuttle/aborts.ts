// The Space Shuttle's launch aborts (docs/PLAN-NAVETTE-HELICOPTERES.md, N6f): an engine lost, or the crew's choice — back to the launch site
// (RTLS: on up and out until what is left in the tank is just enough to come back, a turn about with the engines running, the engines cut
// 450 km out at Mach 6 towards the runway), across the ocean (TAL: cut short of an orbit, the entry flown to a runway in Europe) or a low
// orbit (ATO). Which of them the propellant still allows, flown ahead by the same equations as the ascent's own guidance (ascent.ts).
// Flown in a plane, over the ground: the site's own speed with the Earth is taken out. Pure, SI.
import { type Cutoff, cutoffFor, type Engines, flyAhead, mainEngines, MASS, type State, type Steer, steer, throttle } from "./ascent";

/** `contingency`: two engines lost where nothing else is left — up as long as the last one can, then a glide to whatever runway is near. */
export type AbortMode = "rtls" | "tal" | "aoa" | "ato" | "contingency";
export const ABORT_MODES: readonly AbortMode[] = ["rtls", "tal", "aoa", "ato", "contingency"];
/** the two that go round: to a low orbit, for good or for one turn */
export const round = (m: AbortMode | null | undefined) => m === "ato" || m === "aoa";

/** The engines a climb has lost, in the order they were (0 the upper one, 1 the left, 2 the right). */
export const lostOf = (A: { out: { engine: number } | null; out2: { engine: number } | null }): number[] =>
  [A.out, A.out2].flatMap((x) => (x ? [x.engine] : []));
/** An engine's own power [%] while it runs: what is asked, or what its lost hydraulics hold it at. */
export const enginePower = (A: { asked: number; held: readonly (number | null)[] }, k: number): number => A.held[k] ?? A.asked;

const MU = 3.986004418e14;

/** The return to the launch site: the cut-off's height [m] and climb [m/s]; what must be left in the tank then for it to go cleanly (2 % of
 *  it) and what is kept for the turn about [kg]; the thrust's slope on the way out, the turn's rate [rad, rad/s]; the tank gone after [s]. */
export const RTLS = {
  h: 70e3,
  climb: 60,
  left: 14_700,
  spare: 9_000,
  out: (60 * Math.PI) / 180,
  turn: (10 * Math.PI) / 180,
  tank: 14,
  // (the pitch-down before the cut-off: its rate, how far under its way the nose ends, the seconds it is held there)
  settle: 4,
  down: (8 * Math.PI) / 180,
  under: (2 * Math.PI) / 180,
} as const;

/** The speed over the ground, back, that the glide from RTLS.h needs at a distance of the runway by the alignment cone [m → m/s]: its
 *  pull-up, its glide to Mach 2.5, the terminal area (ShuttleEntryLaw flown from it: tests/shuttle-aborts.test.ts). */
const BACK: readonly (readonly [d: number, v: number])[] = [
  [265e3, 1400],
  [361e3, 1700],
  [470e3, 2000],
  [570e3, 2300],
  [690e3, 2600],
];
/** The way over the ground an entry flies from the cut-off of a TAL to the runway, nominal [m], by the speed over the ground there [m/s]. */
const ACROSS: readonly (readonly [v: number, d: number])[] = [
  [5500, 2500e3],
  [6000, 3140e3],
  [6400, 3780e3],
  [6700, 4500e3],
  [6900, 5370e3],
  [7050, 6300e3],
  [7200, 7910e3],
];
/** a table read along a column, its ends' slopes carried on */
function along(t: readonly (readonly [number, number])[], x: number, by: 0 | 1): number {
  const to = by ? 0 : 1;
  let i = 1;
  while (i < t.length - 1 && x > t[i]![by]) i++;
  const [a, b] = [t[i - 1]!, t[i]!];
  return a[to] + ((b[to] - a[to]) * (x - a[by])) / (b[by] - a[by]);
}
export const backSpeed = (d: number) => Math.max(along(BACK, d, 0), 600);
export const acrossSpeed = (d: number) => Math.min(Math.max(along(ACROSS, d, 1), 4500), 7300);

/** The TAL's cut-off: its height over the ground [m], its climb [m/s]; what must be foreseen left for it to be begun [kg] — taken as soon as
 *  foreseen, it ended with 700 kg, the forecast some two tonnes too good from the boosters' end. */
export const TAL = { h: 105e3, climb: 30, spare: 8_000 } as const;
/** The low orbit: its high point [km], its low point at the cut-off [km] — the orbital engines raise it. */
export const ATO = { altKm: 195, periKm: -200, spare: 2_500 } as const;

/** Two engines lost, nothing else possible: the last one's push over the horizon while it climbs, as it falls back at most, over its way then
 *  [rad]; aside of its way at most [rad], the speed still to come it counts on [m/s]; the tank gone after [s], no lower than [m]. */
export const CONTINGENCY = {
  up: (30 * Math.PI) / 180,
  fall: (85 * Math.PI) / 180,
  alpha: (60 * Math.PI) / 180,
  aside: (45 * Math.PI) / 180,
  gain: 500,
  tank: 10,
  floor: 60e3,
  top: 105e3,
  down: -250,
} as const;
/** How far it then glides, by the alignment cone [m], from its speed over the ground at the tank's going [m/s] — flown to the runways of
 *  the east coast by its own autopilot: the farthest it landed on, a little short of the nearest it missed. */
const GLIDE: readonly (readonly [d: number, v: number])[] = [
  [230e3, 1850],
  [370e3, 2130],
  [470e3, 2410],
  [510e3, 2700],
  [740e3, 3030],
  [890e3, 3410],
  [1000e3, 4120],
  // (and those of a crossing's)
  [2500e3, 5500],
  [3780e3, 6400],
];
export const glideReach = (v: number) => Math.max(along(GLIDE, v, 1), 50e3);
/** … turned aside by no more than this [rad]; beyond, the way costs as much again every so many more [rad]. */
export const GLIDE_TURN = (20 * Math.PI) / 180;
export const GLIDE_COST = (25 * Math.PI) / 180;
/** … farther aside than this, however near: missed [rad] */
export const GLIDE_MOST = (32 * Math.PI) / 180;

/** Outbound from the site: the craft, its way over the ground from the runway [m], the ground's own speed along its way [m/s]. */
export interface Out {
  s: State;
  d: number;
  ground: number;
}
/** The way back flown ahead in vacuum, the push behind on tan θ = a + b t, to the speed the glide needs where it then is. */
export function flyBack(p: Out, a: number, b: number, e: Engines): { end: State; d: number; left: number } {
  const s = { ...p.s };
  let { d } = p,
    t = 0;
  while (t < 900) {
    const E = mainEngines(throttle(1e3, s.m, e.power, e.n), 0, e.n);
    const th = Math.atan(a + b * t);
    let dt = 2;
    const ar = (E.F * Math.sin(th)) / s.m - MU / s.r ** 2 + s.vt ** 2 / s.r,
      at = (-E.F * Math.cos(th)) / s.m - (s.vr * s.vt) / s.r;
    const v = s.vt - p.ground;
    // (how much too slow it still is, now and at the step's end)
    const now = backSpeed(d) + v,
      then = backSpeed(d + v * dt) + v + at * dt;
    const last = then <= 0;
    if (last) dt *= Math.max(0, Math.min(1, now / (now - then)));
    s.r += s.vr * dt + (ar * dt * dt) / 2;
    s.vr += ar * dt;
    d += v * dt + (at * dt * dt) / 2;
    s.vt += at * dt;
    s.m -= E.flow * dt;
    t += dt;
    if (last) break;
  }
  return { end: s, d, left: t };
}

/** The way back's steering, for where it is now: found, or not (`ok`); the propellant it burns [kg]. */
export function steerBack(p: Out, g: Steer, e: Engines, rTo: number): Steer & { ok: boolean; burnt: number } {
  let { a, b } = g;
  const at = (x: number, y: number) => {
    const o = flyBack(p, x, y, e);
    return { h: o.end.r - rTo, c: o.end.vr - RTLS.climb, o };
  };
  const cl = (x: number, m: number) => Math.max(-m, Math.min(m, x));
  let o = at(a, b);
  for (let i = 0; i < 12; i++) {
    const T = Math.max(o.o.left, 10);
    if ((Math.abs(o.h) < 20 || T < 40) && Math.abs(o.c) < 0.2) break;
    const da = 1e-3,
      A = at(a + da, b);
    // (near the end the height can no longer be moved: the climb alone)
    if (T < 40) a -= cl((o.c * da) / (A.c - o.c || 1e-9), 0.2);
    else {
      const db = 1e-3 / T,
        B = at(a, b + db);
      const [ha, hb, ca, cb] = [(A.h - o.h) / da, (B.h - o.h) / db, (A.c - o.c) / da, (B.c - o.c) / db];
      const det = ha * cb - hb * ca;
      if (Math.abs(det) < 1e-9) break;
      a += cl((o.c * hb - o.h * cb) / det, 0.4);
      b += cl((o.h * ca - o.c * ha) / det, 0.4 / T);
    }
    o = at(a, b);
  }
  return {
    a,
    b,
    left: o.o.left,
    ok: Math.abs(o.h) < 500 && Math.abs(o.c) < 5 && o.o.left < 890,
    burnt: p.s.m - o.o.end.m,
  };
}

/** The TAL's cut-off from a radius: `ground` [m] under it, `range` [m] of way to the runway once there, `spin` the ground's speed on its way. */
export const cutAcross = (ground: number, range: number, spin: number): Cutoff => ({
  r: ground + TAL.h,
  vr: TAL.climb,
  vt: acrossSpeed(range) + spin,
});
/** The low orbit's cut-off, `r` from the Earth's centre, `re` its equator's radius [m]. */
export const cutLow = (r: number, re: number): Cutoff => cutoffFor(r, re + ATO.altKm * 1e3, re + ATO.periKm * 1e3);

/** What a burn to a cut-off leaves in the tank above what cannot be burnt [kg], `n` engines at a power; −∞: not reached. `prop`: in it now. */
export function leftAt(s: State, to: Cutoff, g: Steer, e: Engines, prop: number): number {
  const q = steer(s, to, g, e);
  const o = flyAhead(s, q.a, q.b, to.vt, e);
  if (Math.abs(o.end.r - to.r) > 2000 || Math.abs(o.end.vr - to.vr) > 20 || o.end.vt < to.vt - 1) return Number.NEGATIVE_INFINITY;
  return prop - MASS.left - (s.m - o.end.m);
}
