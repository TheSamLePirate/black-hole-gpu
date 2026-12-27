// The CameraController — the Space Shuttle's launch aborts flown (docs/PLAN-NAVETTE-HELICOPTERES.md, N6f; src/shuttle/aborts.ts: their
// equations): an engine lost, what the two others still allow — told by Houston as it changes, read on the pad's card —, the mode chosen, by
// the crew or by the guidance once the boosters are gone, and the way flown: back to Kennedy, across to Spain or France, to a low orbit. The
// ascent (controller/ascent.ts) asks here where to push and when to stop; the entry's autopilot lands it (« entry »), but from a low orbit.
import type { CameraController } from "../controls";
import { ECAL_SITES, KENNEDY, ONCE_SITES, type Site, TAL_SITES } from "../game/sites";
import { t, tf } from "../i18n";
import { cross, dot, sub, unit, type Vec3 } from "../math/vec3";
import {
  ABORT_MODES,
  type AbortMode,
  ATO,
  CONTINGENCY,
  GLIDE_COST,
  GLIDE_MOST,
  GLIDE_TURN,
  glideReach,
  cutAcross,
  cutLow,
  leftAt,
  type Out,
  RTLS,
  round,
  steerBack,
  TAL,
} from "../shuttle/aborts";
import { type Cutoff, cutoffFor, ENGINE, type Engines, flyAhead, MASS, type State, type Steer } from "../shuttle/ascent";
import { type RunwayAim, wayTo } from "../shuttle/entry-law";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { bodyFixedOf, fromBodyFixed, toBodyFixed } from "../system/our-surface";
import { M_METRES } from "../system/solar";
import type { Ascent, place } from "./ascent";
import { M_SECONDS } from "../units";
import { spinRate } from "./util";

type Place = NonNullable<ReturnType<typeof place>>;

/** What the engines left allow, by the guidance's last look: the three aborts, and the orbit wanted itself. */
export type Able = Record<Exclude<AbortMode, "contingency"> | "meco", boolean>;
export interface Abort {
  mode: AbortMode;
  /** the runway it goes to (a low orbit: none) */
  site: Site | null;
  /** back to the launch site: still out, the turn about, on the way back */
  leg: "out" | "turn" | "back";
  steer: Steer;
  /** back to the launch site: the nose brought down, the last seconds before the cut-off */
  down?: boolean;
  /** begun at [s of the climb] */
  from: number;
}

const RE = 6_378_137;
/** a push back left to less than this [kg] over what cannot be burnt is no way back */
const NEAR_DRY = 8_000;
/** what the orbiter may leave to its entry across its plane [m] */
const ASIDE = 400e3;
/** from now to a landing after one turn [s]: how far the Earth turns the runways under the orbit meanwhile */
const ONCE_S = 5700;
/** from the cut-off of a TAL to its runway [s] */
const TAL_S = 1500;
const mul = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
const plus = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const clamp = (x: number, m: number) => Math.max(-m, Math.min(m, x));
const COLD: Steer = { a: 0.6, b: -0.001, left: 0 };

/** The engines running, their power: two, or one, at 109 %. */
export const enginesOf = (A: Pick<Ascent, "out" | "out2">, usual: number): Engines =>
  A.out ? { power: ENGINE.max, n: A.out2 ? 1 : 2 } : { power: usual, n: 3 };

/** A runway now, about the Earth's centre on the home axes [m]. */
export function runwayAim(site: Site, time: number, centre: Vec3): RunwayAim {
  const at = (km: number): Vec3 => {
    const h = ((site.rwy ?? 0) * Math.PI) / 180,
      lat = site.lat + (km / 111.2) * Math.cos(h),
      lon = site.lon + ((km / 111.2) * Math.sin(h)) / Math.cos((site.lat * Math.PI) / 180);
    return mul(sub(fromBodyFixed("earth", bodyFixedOf("earth", lat, lon, site.elev ?? 0), time) as Vec3, centre), M_METRES);
  };
  return { p: at(0), ahead: at(10) };
}
/** turned with the Earth `s` seconds on (its rate is a unit of the scene's time) */
export function carried(v: Vec3, pole: Vec3, s: number): Vec3 {
  const a = (spinRate("earth") / M_SECONDS) * s;
  return plus(plus(mul(v, Math.cos(a)), cross(pole, v), Math.sin(a)), pole, dot(pole, v) * (1 - Math.cos(a)));
}
const level = (v: Vec3, up: Vec3): Vec3 => unit(plus(v, up, -dot(v, up)));

/** The way back to a runway from a place: the direction over the ground, its distance by the alignment cone [m]. */
function homeward(p: Place, site: Site): { out: Vec3; d: number } {
  const aim = runwayAim(site, p.nav.t, p.nav.refPos as Vec3);
  const home = level(sub(aim.p as Vec3, p.x), p.up);
  return { out: mul(home, -1), d: wayTo(p.x, home, aim).range };
}

/** The craft outbound from Kennedy, in the plane of its way back. */
const outFrom = (p: Place, m: number, h: { out: Vec3; d: number }): Out => ({
  s: { r: p.r, vr: dot(p.v, p.up), vt: dot(p.v, h.out), m },
  d: h.d,
  ground: dot(p.g, h.out),
});

/** The runway across the ocean nearest its plane, and that plane, turned to it but for what its entry takes across. */
export function acrossTo(p: Place, N: Vec3, sites: readonly Site[] = TAL_SITES): { site: Site; N: Vec3; aside: number } {
  const all = sites.map((site) => {
    const q = unit(carried(runwayAim(site, p.nav.t, p.nav.refPos as Vec3).p as Vec3, p.pole, 400 + TAL_S));
    return { site, q, aside: Math.asin(dot(q, N)) * RE };
  });
  const best = all.reduce((a, b) => (Math.abs(b.aside) < Math.abs(a.aside) ? b : a));
  const to = unit(plus(best.q, N, -clamp(best.aside, ASIDE) / RE));
  return { site: best.site, N: unit(cross(p.up, to)), aside: best.aside };
}
/** The runway nearest its plane once it comes round again. */
export function onceTo(p: Place, N: Vec3): Site {
  const aside = (site: Site) =>
    Math.abs(Math.asin(dot(unit(carried(runwayAim(site, p.nav.t, p.nav.refPos as Vec3).p as Vec3, p.pole, ONCE_S)), N)));
  return ONCE_SITES.reduce((a, b) => (aside(b) < aside(a) ? b : a));
}
/** The TAL's cut-off, from where it is: the way to its runway once the burn ahead is flown. */
function cutTo(p: Place, s: State, N: Vec3, site: Site, g: Steer, e: Engines): Cutoff {
  const way = cross(N, p.up) as Vec3;
  const spin = dot(p.g, way);
  const range = wayTo(p.x, way, runwayAim(site, p.nav.t, p.nav.refPos as Vec3)).range;
  const ground = p.r - p.h;
  // (the way of the burn itself: guessed, then flown ahead — nothing left of it at its end)
  const slow = s.vt < 5000;
  let to = cutAcross(ground, range - (slow ? 1500e3 : 0), spin);
  for (let i = 0; i < 2; i++) {
    let on = 0;
    if (g.left > 0 || slow) flyAhead(s, g.a, g.b, to.vt, e, (q, dt) => (on += ((q.vt - spin) * dt * RE) / q.r));
    to = cutAcross(ground, range - on, spin);
  }
  return to;
}

/** What two engines still allow, if one is lost now or is already — one, the second lost (`prop` in the tank [kg]). */
export function lookAhead(A: Ascent, p: Place, s: State, prop: number): Able {
  const e: Engines = { power: ENGINE.max, n: A.out2 ? 1 : 2 };
  const site = A.abort?.mode === "rtls" ? A.abort.site! : KENNEDY;
  const B = steerBack(outFrom(p, s.m, homeward(p, site)), A.ways.rtls ?? COLD, e, p.r - p.h + RTLS.h);
  if (B.ok) A.ways.rtls = B;
  const r = p.r - p.h + 110e3;
  const across = A.abort?.mode === "tal" ? { site: A.abort.site!, N: A.N } : acrossTo(p, A.N);
  const along: State = { ...s, vt: dot(p.v, unit(cross(across.N, p.up))) };
  const g = A.steer.left > 0 ? A.steer : COLD;
  const low = leftAt(s, cutLow(r, RE), g, e, prop) > ATO.spare;
  return {
    aoa: low,
    // (on its way back already: whatever brings it there)
    rtls: B.ok && prop - MASS.left - B.burnt > (A.abort?.mode === "rtls" && A.abort.leg !== "out" ? 0 : NEAR_DRY),
    tal: leftAt(along, cutTo(p, along, across.N, across.site, g, e), g, e, prop) > TAL.spare,
    ato: low,
    meco: leftAt(s, cutoffFor(r, RE + A.altKm * 1e3 + A.lift, RE + A.periKm * 1e3), g, e, prop) > ATO.spare,
  };
}

/** What one engine alone would do now: across, the orbit wanted — Houston's « single engine » calls. */
export function lookAlone(A: Ascent, p: Place, s: State, prop: number): { tal: boolean; meco: boolean } {
  const one = lookAhead({ ...A, ways: {}, out: { engine: 0, t: 0 }, out2: { engine: 1, t: 0 } }, p, s, prop);
  return { tal: one.tal, meco: one.meco };
}

/** The way left to each runway of a list for a craft flying as it does, its course's error to it. */
const waysTo = (p: Place, sites: readonly Site[]) => {
  const va = sub(p.v, p.g);
  const way = level(va, p.up);
  const v = Math.hypot(...plus(va, p.up, -dot(va, p.up)));
  return { way, v, all: sites.map((site) => ({ site, ...wayTo(p.x, way, runwayAim(site, p.nav.t, p.nav.refPos as Vec3)) })) };
};
/** Where a glide begun here can land, Kennedy among them: the runway it reaches with the most to spare; null: the sea. */
export function gliding(p: Place, sites: readonly Site[] = [KENNEDY, ...ECAL_SITES, ...TAL_SITES]): Site | null {
  const W = waysTo(p, sites);
  // (neither beyond its reach nor so near that it could not lose its speed, nor too far aside)
  const near = W.all
    .map((w) => ({ site: w.site, k: (w.range / glideReach(W.v)) * (1 + Math.max(Math.abs(w.delaz) - GLIDE_TURN, 0) / GLIDE_COST), w }))
    .filter((q) => q.k > 0.4 && q.k <= 1 && Math.abs(q.w.delaz) < GLIDE_MOST)
    .sort((a, b) => Math.abs(a.k - 0.8) - Math.abs(b.k - 0.8));
  return near[0]?.site ?? null;
}
/** No runway: a stretch of sea straight ahead where its glide ends, headed as it comes. */
export function openSea(p: Place): Site {
  const va = sub(p.v, p.g);
  const v = Math.hypot(...plus(va, p.up, -dot(va, p.up)));
  const way = level(va, p.up);
  const a = (0.8 * glideReach(v)) / p.r;
  const q = plus(mul(p.up, Math.cos(a)), way, Math.sin(a));
  const on = plus(mul(way, Math.cos(a)), p.up, -Math.sin(a));
  const [g, h] = [q, plus(q, on, 1e-3)].map((u) => {
    const b = toBodyFixed("earth", plus(p.nav.refPos as Vec3, u, p.r / M_METRES), p.nav.t);
    return cartToGeodetic(WGS84_A, WGS84_F, mul(b as Vec3, M_METRES));
  }) as [ReturnType<typeof cartToGeodetic>, ReturnType<typeof cartToGeodetic>];
  const rwy = (Math.atan2((h.lon - g.lon) * Math.cos(g.lat), h.lat - g.lat) * 180) / Math.PI;
  const D = 180 / Math.PI;
  return {
    body: "earth",
    name: t("Open sea"),
    lat: g.lat * D,
    lon: g.lon * D,
    rwy: (rwy + 360) % 360,
    elev: 0,
    runway: true,
  };
}
export const isOpenSea = (s: Site | null | undefined) => s?.name === t("Open sea");

/** Its names: for the card, Houston, the pilot. */
export const ABORT_NAMES: Record<AbortMode, () => string> = {
  rtls: () => t("Return to the launch site"),
  tal: () => t("Across the Atlantic"),
  aoa: () => t("Once around the Earth"),
  ato: () => t("A low orbit"),
  contingency: () => t("Contingency abort"),
};

/** Begins an abort: its runway, its plane, its orbit. */
export function beginAbort(c: CameraController, A: Ascent, p: Place, mode: AbortMode) {
  const x = mode === "tal" ? acrossTo(p, A.N) : null;
  const site = mode === "ato" || mode === "contingency" ? null : c.runwayInUse(x?.site ?? (mode === "aoa" ? onceTo(p, A.N) : KENNEDY));
  A.abort = { mode, site, leg: "out", steer: A.ways.rtls ?? COLD, from: A.t };
  A.next = 0;
  A.lift = 0;
  if (x) A.N = x.N;
  if (round(mode)) {
    A.altKm = ATO.altKm;
    A.periKm = ATO.periKm;
  }
}

/** Where the TAL's guidance is to be cut. */
export const talCut = (A: Ascent, p: Place, s: State, e: Engines): Cutoff => cutTo(p, s, A.N, A.abort!.site!, A.steer, e);

/** A frame of the return to the launch site: the push's slope over the horizon outbound [rad: over 90°, backwards], outbound over the ground,
 *  how much across it [sine]; the speed still wanted back [m/s]. */
export function returnStep(
  A: Ascent,
  p: Place,
  m: number,
  prop: number,
  e: Engines,
  acc: number,
  sec: number,
  back: (d: number) => number,
): { th: number; out: Vec3; side: number; short: number } {
  const B = A.abort!;
  const H = homeward(p, B.site!);
  const o = outFrom(p, m, H);
  if (A.t >= A.next) {
    const g = steerBack(o, B.steer, e, p.r - p.h + RTLS.h);
    if (g.ok || (B.leg === "back" && g.left > 15)) B.steer = { a: g.a, b: g.b, left: g.left };
    // (out until what the way back burns leaves no more than the tank may keep)
    if (B.leg === "out" && g.ok && prop - MASS.left - g.burnt < RTLS.left + RTLS.spare) B.leg = "turn";
    A.next = A.t + 2;
  }
  const behind = Math.PI - Math.atan(B.steer.a);
  let { th } = A;
  if (B.leg === "out") th += clamp(RTLS.out - th, 5 * (Math.PI / 180) * sec);
  else if (B.leg === "turn") {
    th = Math.min(behind, th + RTLS.turn * sec);
    if (th >= behind) B.leg = "back";
  } else {
    // (the last seconds, the nose brought down onto its way while the engines still turn it: cut, the empty tank on it, its thrusters alone
    //  would — NASA's « powered pitch-down »)
    const down = Math.PI - Math.atan2(dot(sub(p.v, p.g), p.up), Math.max(o.ground - o.s.vt, 1)) + RTLS.under;
    B.down ||= (back(H.d) + o.s.vt - o.ground) / Math.max(acc, 1) < Math.abs(down - th) / RTLS.down + RTLS.settle;
    th = B.down ? th + clamp(down - th, RTLS.down * sec) : behind;
    B.steer = {
      ...B.steer,
      a: B.steer.a + B.steer.b * sec,
      left: B.steer.left - sec,
    };
  }
  A.th = th;
  // (what drifts across its way back, taken off over half a minute)
  const across = unit(cross(H.out, p.up));
  const drift = dot(sub(p.v, p.g), across);
  return {
    th,
    out: H.out,
    side: clamp(-drift / 30 / Math.max(acc, 1), 0.35),
    short: back(H.d) + o.s.vt - o.ground,
  };
}

/** A frame of a contingency: up along its way over the ground, pushed as far as 45° aside towards the runway it could best reach, the last
 *  engine holding it up while it falls back, until there is just the height left to let the tank go in — its nose then on its way, 60° up on
 *  it: nothing turns the stack once the engine is cut, and the air is met at the angle its pull-up begins with. */
export function loftStep(A: Ascent, p: Place, sec: number): { th: number; out: Vec3; over: boolean } {
  const C = CONTINGENCY;
  const vr = dot(p.v, p.up);
  const { way, v, all } = waysTo(p, ECAL_SITES);
  // (its tank light, late in the climb, one engine alone could hold it up for good: no higher than the air's edge, down no slower than this)
  const want =
    vr > 0
      ? C.up * Math.min(Math.max((C.top - p.h) / 10e3, 0), 1)
      : Math.min(C.fall, Math.atan2(vr, v) + C.alpha) * Math.min(Math.max((C.down - vr) / 150 + 1, 0), 1);
  A.th += clamp(want - A.th, 5 * (Math.PI / 180) * sec);
  // (what is left to fall before the cut [m])
  const left = p.h + C.tank * vr - (9 * C.tank ** 2) / 2 - C.floor;
  let to = 0,
    least = Number.POSITIVE_INFINITY;
  for (const w of all) {
    const k = w.range / glideReach(v + C.gain) + 3 * Math.max(Math.abs(w.delaz) - 1.5 * GLIDE_TURN, 0);
    if (k < least && k < 3) [least, to] = [k, clamp(1.5 * w.delaz, C.aside)];
  }
  if (vr <= 0) to *= Math.min(Math.max((left - 4e3) / 10e3, 0), 1);
  return { th: A.th, out: plus(mul(way, Math.cos(to)), cross(p.up, way), Math.sin(to)), over: vr <= 0 && left < 0 };
}

/** On the way back to the launch site: how far its runway is by the alignment cone [m], the speed over the ground towards it [m/s]. */
export function homeNow(A: Ascent, p: Place): { d: number; v: number } | null {
  if (A.abort?.mode !== "rtls" || !A.abort.site) return null;
  const H = homeward(p, A.abort.site);
  return { d: H.d, v: -dot(sub(p.v, p.g), H.out) };
}

/** The mode the guidance takes by itself with an engine lost, the boosters gone: the orbit wanted, a low one, across, back; null: none left. */
export const bestOf = (a: Able): AbortMode | "meco" | null => (["meco", "ato", "tal", "rtls"] as const).find((k) => a[k]) ?? null;

/** Why this mode is refused now; null: it may be taken. */
export function abortRefused(A: Ascent | null, mode: AbortMode, boosters: boolean): string | null {
  if (!A) return t("Abort: the Shuttle is not climbing");
  if (A.cut !== null) return t("Abort: the engines are already cut");
  if (A.abort?.mode === mode) return tf("{0}: already under way", ABORT_NAMES[mode]());
  if (mode === "contingency") return A.out2 && !boosters ? null : t("Contingency abort: only with two engines lost and nothing else left");
  if (A.abort?.mode === "contingency" && !A.able?.[mode]) return t("Abort: no other way is left");
  if (A.abort?.mode === "rtls" && A.abort.leg !== "out") return t("Abort: already on the way back");
  if (boosters) return mode === "rtls" ? null : tf("{0}: once the boosters are gone", ABORT_NAMES[mode]());
  if (A.able && !A.able[mode])
    return mode === "rtls"
      ? t("Return to the launch site: too far out, too fast now")
      : tf("{0}: not enough speed for it yet", ABORT_NAMES[mode]());
  return null;
}

export const isAbort = (x: unknown): x is AbortMode => ABORT_MODES.includes(x as AbortMode);
