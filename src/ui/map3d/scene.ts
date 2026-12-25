// What the 3D map shows of a universe: its bodies now (place, size, colour, pole, sphere of
// influence), each one's orbit (a turn around its primary, drawn where the primary is now), the
// hierarchy (the focus's breadcrumb) and the light each is lit by.
//
// Our universe: the solar system in the home frame (our mouth at the origin, J2000 ecliptic axes).
// Gargantua's: the flat map of Boyer–Lindquist around the hole (its equator z = 0), or the system's
// centre of mass when the companion star is massive.

import type { Settings } from "../../settings";
import { EPOCH_DATE, SOLAR_BODIES, solarState, eclipticOf, M_SECONDS } from "../../system/solar";
import { GARGANTUA_SYSTEM } from "../../system/bodies";
import { bodyState, meanMotion } from "../../system/ephemeris";
import { barycentre, bodyHill, starCentre, starOmega, isNetTarget, netTargets, type Body } from "../../targeting";
import { mouth } from "../../wormhole";
import { isco, horizon, photonOrbits } from "../../physics";
import { OUR_COLOURS } from "../hudkit";
import { issAxes, issOrbit, issTrack } from "../../system/iss";
import { isProbe, PROBE_IDS, PROBES } from "../../system/probes";
import {
  defaultHaloAzM,
  haloOrbitLoop,
  isLagrangeId,
  lagrangeIdsFor,
  lagrangeName,
  lagrangeShortName,
  lagrangeStability,
  lagrangeState,
  parseLagrangeId,
  type LagrangeIndex,
} from "../../system/lagrange";
import { M_METRES, solarBody } from "../../system/solar";
import { fleet } from "../../fleet";
import { ephemerisVersion } from "../../system/de440";
import { keplerProp } from "../../system/our-plan";
import { ourState } from "../../system/our-side";
import { VESSEL_IDS, VESSELS, type VesselId } from "../../vessels";
import { t } from "../../i18n";

const isCraftId = (id: string): id is VesselId => (VESSEL_IDS as readonly string[]).includes(id);
/** a craft of the map: the station, JWST, the fleet's, another player's (R6) */
export const isMapCraft = (id: string) => id === "iss" || isProbe(id) || isCraftId(id) || isNetTarget(id);

/** A place in our universe's home frame at t: a body of the solar system's, the space station's, JWST's, a Lagrange point's, a craft's. */
export function ourPos(id: string, t: number): V3 {
  if (id === "iss") return (issTrack.peek(t)?.X ?? solarState("earth", t).pos) as V3;
  if (isProbe(id)) return (PROBES[id].track.peek(t)?.X ?? solarState("earth", t).pos) as V3;
  if (isLagrangeId(id)) return (lagrangeState(id, t)?.pos ?? solarState("earth", t).pos) as V3;
  // (another player's: where his samples have him — a coasting craft along its orbit)
  if (isNetTarget(id)) return (netTargets.state(id as Body, t)?.pos ?? solarState("earth", t).pos) as V3;
  // (a drawing's: the analytic coast — fleet.ts pose)
  if (isCraftId(id)) return (fleet.pose(id, t, false, false)?.X ?? solarState("earth", t).pos) as V3;
  return solarState(id, t).pos as V3;
}

/** Two minutes [M]: a world's motion is smooth over it (the Earth's 6 mm/s² about the Sun: ~10 m off). */
const TRACK_STEP = 120 / M_SECONDS;

/**
 * A world's places on a fixed lattice of instants (every TRACK_STEP of the scene's time, k·TRACK_STEP), kept across draws and
 * across predictions (audit AR-05, 13 Nov 2026: the mini-map asked the ephemeris ~4 000 new instants a second — each new
 * prediction's times start at "now" —, 6 of them used again the next second; the lattice's are the same from one path to the
 * next). Dropped when the ephemeris changes (DE440 come in) or when it holds too many.
 */
const LATTICE_KEEP = 60_000;
const lattice = new Map<string, Map<number, V3>>();
let latticeSize = 0;
let latticeVersion = -1;
function latticePos(id: string, k: number): V3 {
  if (latticeVersion !== ephemerisVersion || latticeSize > LATTICE_KEEP) {
    latticeVersion = ephemerisVersion;
    lattice.clear();
    latticeSize = 0;
  }
  let m = lattice.get(id);
  if (!m) lattice.set(id, (m = new Map()));
  let q = m.get(k);
  if (!q) {
    q = ourPos(id, k * TRACK_STEP);
    m.set(k, q);
    latticeSize++;
  }
  return q;
}

/**
 * ourPos along a path's times: a world's places on the lattice of instants two minutes apart, linear between (as exact as
 * before — ~10 m —, and the same instants for every path drawn); the space station and the craft, whose orbits bend in
 * minutes, exact at every sample.
 */
export function ourTrack(id: string, times: number[]): V3[] {
  const n = times.length;
  if (isMapCraft(id) || n < 3) return times.map((t) => ourPos(id, t));
  const out: V3[] = new Array(n);
  for (let j = 0; j < n; j++) {
    const u = times[j]! / TRACK_STEP;
    const k = Math.floor(u),
      f = u - k;
    const A = latticePos(id, k);
    if (f === 0) {
      out[j] = A;
      continue;
    }
    const B = latticePos(id, k + 1);
    out[j] = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f];
  }
  return out;
}

/** The closest approach of a path to a world (not a craft), its places on the lattice — the map's figure, within tens of metres;
 *  the same instants as every other path's (audit AR-05: our-predict's ourClosest asked the ephemeris at each new path's times) */
export function ourClosestOnTrack(p: { pts: V3[]; times: number[] }, id: string, from = 0): { d: number; i: number } | null {
  const tr = ourTrack(id, p.times);
  let best = { d: Infinity, i: -1 };
  for (let i = from; i < p.pts.length; i++) {
    const a = p.pts[i]!,
      b = tr[i]!;
    const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (d < best.d) best = { d, i };
  }
  return best.i >= 0 ? best : null;
}
import type { V3 } from "./camera";
import { add, sub } from "../../math/vec3";

export type Universe = "ours" | "gargantua";

export interface MapBody {
  /** the id a click targets (act.select) */
  id: string;
  name: string;
  /** compact map pin label when different from full name (e.g. "SE-L2") */
  shortName?: string;
  kind: "star" | "planet" | "moon" | "craft" | "hole" | "mouth" | "lagrange";
  parent: string | null;
  /** place now (the map's frame), radius [M], colour "r, g, b" */
  pos: V3;
  radius: number;
  col: string;
  /** the pole (the equator's normal) */
  pole: V3;
  /** sphere of influence [M] (Infinity: all of it; 0: none) */
  soi: number;
  /** a turn of its orbit around its primary (cached), and the offset that puts it where the primary is now */
  orbit: V3[] | null;
  orbitOff: V3;
  /** the body lighting it (null: itself, or the disk around the hole) */
  light: string | null;
  rings?: { inner: number; outer: number };
  air?: boolean;
  /** a line for the card: period, distance… */
  period?: number;
  /** Lagrange point metadata (when kind === "lagrange") */
  lagrange?: { primary: string; secondary: string; index: LagrangeIndex; stable: boolean };
  /** 3D Halo orbit loop around this Lagrange point or JWST (home frame at t0) */
  halo?: V3[];
}

export interface MapScene {
  universe: Universe;
  bodies: MapBody[];
  byId: Map<string, MapBody>;
  /** the system's plane: the ecliptic (ours), the hole's equator (theirs) */
  systemPole: V3;
  /** the in-plane reference direction (the vernal equinox; the map's +x) */
  systemX: V3;
  /** the hole (theirs): horizon, ISCO, photon orbit, disk */
  hole: { rH: number; isco: number; photon: number; disk: boolean; diskOuter: number } | null;
  /** the map's origin offset (the centre of mass, theirs) at a time */
  origin: (t: number) => V3;
}

const Z: V3 = [0, 0, 1];

/**
 * Caches the orbits (a turn each: costly for the solar system's ephemeris), sampled again once the
 * scene's time has moved on by a good fraction of their period — a few a frame at most (a frame's
 * budget), the others keep their previous turn a little longer.
 */
const orbitCache = new Map<string, { at: number; pts: V3[]; q?: V3 }>();
let budget = 0;

function cachedOrbit(key: string, t0: number, make: () => V3[], maxDt: number): V3[] {
  const c = orbitCache.get(key);
  if (c && (Math.abs(t0 - c.at) < maxDt || budget <= 0)) return c.pts;
  budget--;
  const pts = make();
  orbitCache.set(key, { at: t0, pts });
  return pts;
}

// ------------------------------------------------------------------------------------ ours
export function ourScene(
  t0: number,
  mouthRadius = 0.05,
  o: { lagrange?: boolean; jwst?: boolean; soho?: boolean; target?: string; focus?: string | null } = {},
): MapScene {
  budget = 3;
  const bodies: MapBody[] = [];
  const pos = new Map<string, V3>();
  for (const b of SOLAR_BODIES) pos.set(b.id, solarState(b.id, t0).pos);
  for (const b of SOLAR_BODIES) {
    const P = pos.get(b.id)!;
    const moon = !!b.parent && b.parent !== "sun";
    const parent = b.parent ? SOLAR_BODIES.find((q) => q.id === b.parent)! : null;
    const a = parent ? Math.hypot(...sub(P, pos.get(parent.id)!)) : 0;
    const days = b.circle ? Math.abs(b.circle.period) : b.id === "moon" ? 27.32 : b.elements ? 365.25 * b.elements[0]![0]! ** 1.5 : 0;
    const T = (days * 86400) / M_SECONDS;
    const orbit =
      parent && T > 0
        ? cachedOrbit(
            `ours:${b.id}`,
            t0,
            () => {
              const pts: V3[] = [];
              const q0 = pos.get(parent.id)!;
              const n = moon ? 96 : 160;
              for (let j = 0; j <= n; j++) {
                const t = t0 + (T * j) / n;
                const p = solarState(b.id, t).pos,
                  q = solarState(parent.id, t).pos;
                pts.push(add(sub(p, q), q0));
              }
              return pts;
            },
            T / 40,
          )
        : null;
    // (the orbit cached a while ago: moved to the primary's place now)
    let off: V3 = [0, 0, 0];
    if (orbit && parent) {
      const c = orbitCache.get(`ours:${b.id}`)!;
      off = sub(pos.get(parent.id)!, c.q ?? (c.q = solarState(parent.id, c.at).pos));
    }
    bodies.push({
      id: b.id,
      name: t(b.name),
      kind: b.kind === "star" ? "star" : moon ? "moon" : "planet",
      parent: b.parent,
      pos: P,
      radius: b.radius,
      col: OUR_COLOURS[b.id] ?? "200, 200, 200",
      pole: b.kind === "star" ? Z : eclipticOf(b.pole[0], b.pole[1]),
      soi: parent ? a * (b.mass / parent.mass) ** 0.4 : Infinity,
      orbit,
      orbitOff: off,
      light: b.kind === "star" ? null : "sun",
      rings: b.rings,
      // (the giants' air: their limb drawn as before — their discs are their clouds, PLAN-PLANETES-AAA P11 D2 to come)
      air: !!b.atmosphere && b.surface !== "gas",
      period: T || undefined,
    });
  }
  bodies.push({
    id: "wormhole",
    name: t("Wormhole"),
    kind: "mouth",
    parent: "sun",
    pos: [0, 0, 0],
    radius: mouthRadius,
    col: "200, 140, 255",
    pole: Z,
    soi: 0,
    orbit: null,
    orbitOff: [0, 0, 0],
    light: null,
  });
  // the space station: its place (SGP4, or near the ship its own fall), a turn of its orbit around the
  // Earth (SGP4: 92 minutes), its orbit's normal for a pole
  const iss = issTrack.peek(t0);
  if (iss) {
    const E = pos.get("earth")!;
    const T = (92.9 * 60) / M_SECONDS;
    const orbit = cachedOrbit(
      "ours:iss",
      t0,
      () => {
        const pts: V3[] = [];
        for (let j = 0; j <= 96; j++) {
          const t = t0 + (T * j) / 96;
          const o = issOrbit(t);
          if (o) pts.push(add(sub(o.X as V3, solarState("earth", t).pos as V3), E));
        }
        return pts;
      },
      T / 40,
    );
    const c = orbitCache.get("ours:iss")!;
    const off = sub(E, (c.q ??= solarState("earth", c.at).pos as V3));
    const A = issAxes(iss.X, iss.V, t0);
    bodies.push({
      id: "iss",
      name: "ISS",
      kind: "craft",
      parent: "earth",
      pos: iss.X as V3,
      radius: 55 / M_METRES,
      col: "95, 255, 208",
      pole: [-A[1][0], -A[1][1], -A[1][2]],
      soi: 0,
      orbit,
      orbitOff: off,
      light: "sun",
      period: T,
    });
  }
  // the space probes on their Halo orbits: JWST about Sun–Earth L2, SOHO about L1
  for (const pid of PROBE_IDS) {
    if (o[pid] === false) continue;
    const P = PROBES[pid];
    const jw = P.track.peek(t0);
    if (jw) {
      const halo = P.loop(t0, 72) as V3[];
      bodies.push({
        id: pid,
        name: P.name,
        kind: "craft",
        parent: "earth",
        pos: jw.X as V3,
        radius: P.radiusM / M_METRES,
        col: P.colour,
        pole: Z,
        soi: 0,
        orbit: halo,
        orbitOff: [0, 0, 0],
        light: "sun",
        period: (P.periodDays * 86400) / M_SECONDS,
      });
    }
  }
  // Lagrange points (L1–L5) for Earth, Moon, Mars, Jupiter, Saturn (+ focused/targeted secondary)
  if (o.lagrange !== false || isLagrangeId(o.target) || isLagrangeId(o.focus)) {
    const secs = new Set<string>(["earth", "moon", "mars", "jupiter", "saturn"]);
    for (const id of [o.target, o.focus]) {
      if (id && isLagrangeId(id)) secs.add(parseLagrangeId(id)!.secondary);
      else if (id && solarBody(id)?.parent) secs.add(id);
    }
    for (const sec of secs) {
      const sb = solarBody(sec);
      if (!sb?.parent) continue;
      for (const lid of lagrangeIdsFor(sec)) {
        if (o.lagrange === false && lid !== o.target && lid !== o.focus) continue;
        const ls = lagrangeState(lid, t0);
        if (!ls) continue;
        const stab = lagrangeStability(lid, t0);
        const stable = !!stab?.linearlyStable;
        const col = stable ? "105, 235, 175" : ls.index >= 4 ? "255, 130, 120" : "255, 196, 92";
        const showHalo =
          ls.index <= 2 &&
          (lid === "lag:earth:2" || lid === o.target || lid === o.focus || o.focus === sec || o.target === "jwst" || o.target === "soho");
        const halo = showHalo ? (haloOrbitLoop(lid, t0, { azM: defaultHaloAzM(lid, t0), branch: -1 }, 64) as V3[]) : undefined;
        bodies.push({
          id: lid,
          name: lagrangeName(lid),
          shortName: lagrangeShortName(lid),
          kind: "lagrange",
          parent: ls.index <= 2 ? sec : sb.parent,
          pos: ls.pos as V3,
          radius: 0,
          col,
          pole: ls.frame.ez as V3,
          soi: 0,
          orbit: null,
          orbitOff: [0, 0, 0],
          light: null,
          period: stab ? (stab.inPlanePeriodDays * 86400) / M_SECONDS : undefined,
          lagrange: { primary: sb.parent, secondary: sec, index: ls.index, stable },
          halo,
        });
      }
    }
  }
  // the fleet's craft not flown (fleet.ts): where they are, a turn of their Kepler orbit around the Earth
  const mu = solarBody("earth")!.mass;
  for (const id of VESSEL_IDS) {
    if (fleet.activePose?.() && fleet.flownAssembly().includes(id)) continue;
    const p = fleet.pose(id, t0);
    if (!p) continue;
    const E = pos.get("earth")!;
    const Es = solarState("earth", t0);
    const r0 = sub(p.X as V3, Es.pos as V3),
      v0 = sub(p.V as V3, Es.vel as V3);
    const eps = (v0[0] ** 2 + v0[1] ** 2 + v0[2] ** 2) / 2 - mu / Math.hypot(...r0);
    if (!(eps < 0)) continue;
    const T = 2 * Math.PI * Math.sqrt((-mu / (2 * eps)) ** 3 / mu);
    const orbit = cachedOrbit(
      `ours:${id}`,
      t0,
      () => {
        const pts: V3[] = [];
        for (let j = 0; j <= 96; j++) {
          const k = keplerProp(mu, r0, v0, (T * j) / 96);
          pts.push(add(k.r as V3, E));
        }
        return pts;
      },
      T / 40,
    );
    const c = orbitCache.get(`ours:${id}`)!;
    const off = sub(E, (c.q ??= solarState("earth", c.at).pos as V3));
    const n = [r0[1] * v0[2] - r0[2] * v0[1], r0[2] * v0[0] - r0[0] * v0[2], r0[0] * v0[1] - r0[1] * v0[0]];
    const nl = Math.hypot(...n) || 1;
    bodies.push({
      id,
      name: VESSELS[id].name,
      kind: "moon",
      parent: "earth",
      pos: p.X as V3,
      radius: 40 / M_METRES,
      col: OUR_COLOURS[id] ?? "255, 255, 255",
      pole: [n[0]! / nl, n[1]! / nl, n[2]! / nl],
      soi: 0,
      orbit,
      orbitOff: off,
      light: "sun",
      period: T,
    });
  }
  // the other players' craft in a room (docs/PLAN-RESEAU.md R6): each where his samples have him, his orbit about
  // the Earth when he is bound to it, his name and colour
  for (const id of netTargets.list()) {
    const st = netTargets.state(id, t0);
    if (!st) continue;
    // (about the Earth as the game flies it — its ephemeris —, drawn about the map's Earth)
    const E = pos.get("earth")!;
    const Es = ourState("earth", t0);
    const r0 = sub(st.pos as V3, Es.pos as V3),
      v0 = sub(st.vel as V3, Es.vel as V3);
    const eps = (v0[0] ** 2 + v0[1] ** 2 + v0[2] ** 2) / 2 - mu / Math.hypot(...r0);
    const bound = eps < 0 && Math.hypot(...r0) * M_METRES > 6.45e6;
    const T = bound ? 2 * Math.PI * Math.sqrt((-mu / (2 * eps)) ** 3 / mu) : 0;
    const orbit = bound ? Array.from({ length: 97 }, (_, j) => add(keplerProp(mu, r0, v0, (T * j) / 96).r as V3, E)) : [];
    const n = [r0[1] * v0[2] - r0[2] * v0[1], r0[2] * v0[0] - r0[0] * v0[2], r0[0] * v0[1] - r0[1] * v0[0]];
    const nl = Math.hypot(...n) || 1;
    bodies.push({
      id,
      name: netTargets.name(id),
      kind: "moon",
      parent: "earth",
      pos: add(E, r0),
      radius: 40 / M_METRES,
      col: netTargets.colour(id),
      pole: [n[0]! / nl, n[1]! / nl, n[2]! / nl],
      soi: 0,
      orbit,
      orbitOff: [0, 0, 0],
      light: "sun",
      period: T || 1,
    });
  }
  return {
    universe: "ours",
    bodies,
    byId: new Map(bodies.map((b) => [b.id, b])),
    systemPole: Z,
    systemX: [1, 0, 0],
    hole: null,
    origin: () => [0, 0, 0],
  };
}

// ------------------------------------------------------------------------------------ Gargantua's
const THEIR_COLOURS: Record<string, string> = {
  miller: "120, 210, 225",
  mann: "215, 228, 245",
  edmunds: "220, 170, 120",
  k2: "255, 190, 120",
};

export function theirScene(s: Settings, t0: number, cm: boolean): MapScene {
  budget = 4;
  const B = (t: number): V3 => (cm ? barycentre(s, t) : [0, 0, 0]);
  const at = (X: V3, t: number): V3 => sub(X, B(t));
  const bodies: MapBody[] = [];
  const span = (key: string, fn: (t: number) => V3, period: number, n = 160) =>
    cachedOrbit(
      key,
      t0,
      () =>
        Array.from({ length: n + 1 }, (_, j) => {
          const t = t0 + (period * j) / n;
          return at(fn(t), t);
        }),
      period / 50,
    );
  bodies.push({
    id: "hole",
    name: "Gargantua",
    kind: "hole",
    parent: null,
    pos: at([0, 0, 0], t0),
    radius: horizon(s.spin),
    col: "255, 170, 90",
    pole: Z,
    soi: Infinity,
    orbit: null,
    orbitOff: [0, 0, 0],
    light: null,
  });
  if (s.sun) {
    const w = Math.max(starOmega(s), 1e-9);
    bodies.push({
      id: "star",
      name: t("Companion star"),
      kind: "star",
      parent: "hole",
      pos: at(starCentre(s, t0), t0),
      radius: s.sunRadius,
      col: "255, 211, 107",
      pole: Z,
      soi: s.sunMass > 0 ? bodyHill(s, "star", t0) : 0,
      orbit: span(`star:${s.sunOrbit}:${s.sunRadius}`, (t) => starCentre(s, t), (2 * Math.PI) / w, 180),
      orbitOff: [0, 0, 0],
      light: null,
      period: (2 * Math.PI) / w,
    });
  }
  if (s.system === "gargantua") {
    for (const b of GARGANTUA_SYSTEM.bodies) {
      if (b.universe !== "gargantua" || b.kind === "hole" || b.kind === "mouth") continue;
      const w = meanMotion(GARGANTUA_SYSTEM, b);
      const turn = w > 0 ? (2 * Math.PI) / w : 0;
      const pos = (t: number) => bodyState(GARGANTUA_SYSTEM, b.id, t).pos;
      // (a moon of a star — Edmunds — around its star, drawn where the star is now)
      let orbit: V3[] | null = null;
      let orbitOff: V3 = [0, 0, 0];
      if (turn > 0 && b.parent === "gargantua") orbit = span(`sys:${b.id}`, pos, turn);
      else if (turn > 0 && b.parent) {
        const par = b.parent;
        const rel = cachedOrbit(
          `sysrel:${b.id}`,
          t0,
          () =>
            Array.from({ length: 121 }, (_, j) => {
              const t = t0 + (turn * j) / 120;
              return sub(pos(t), bodyState(GARGANTUA_SYSTEM, par, t).pos);
            }),
          turn / 20,
        );
        orbit = rel;
        orbitOff = at(bodyState(GARGANTUA_SYSTEM, par, t0).pos, t0);
      }
      bodies.push({
        id: b.id,
        name: t(b.name),
        kind: b.kind === "star" ? "star" : "planet",
        parent: b.parent === "gargantua" ? "hole" : b.parent,
        pos: at(pos(t0), t0),
        radius: b.radius,
        col: THEIR_COLOURS[b.id] ?? "220, 220, 220",
        pole: Z,
        soi: bodyHill(s, b.id as never, t0),
        orbit,
        orbitOff,
        light: b.kind === "star" ? null : b.parent === "gargantua" ? "hole" : b.parent,
        air: !!b.surface?.atmosphere,
        period: turn || undefined,
      });
    }
  }
  if (s.wormhole) {
    const m0 = mouth(s, t0);
    const orbit = s.whOrbit && m0.omega > 0 ? span(`mouth:${s.whDist}`, (t) => mouth(s, t).C as V3, (2 * Math.PI) / m0.omega) : null;
    bodies.push({
      id: "wormhole",
      name: t("Wormhole"),
      kind: "mouth",
      parent: "hole",
      pos: at(m0.C as V3, t0),
      radius: m0.w.rho,
      col: "200, 140, 255",
      pole: Z,
      soi: 0,
      orbit,
      orbitOff: [0, 0, 0],
      light: null,
    });
  }
  return {
    universe: "gargantua",
    bodies,
    byId: new Map(bodies.map((b) => [b.id, b])),
    systemPole: Z,
    systemX: [1, 0, 0],
    hole: { rH: horizon(s.spin), isco: isco(s.spin), photon: photonOrbits(s.spin).pro, disk: s.disk, diskOuter: s.diskOuter },
    origin: B,
  };
}

/** The chain of primaries of a body, from the top: ["sun", "earth", "moon"]. */
export function lineage(sc: MapScene, id: string): MapBody[] {
  const out: MapBody[] = [];
  let b = sc.byId.get(id);
  for (let guard = 0; b && guard < 6; guard++) {
    out.unshift(b);
    b = b.parent ? sc.byId.get(b.parent) : undefined;
  }
  return out;
}

/** The date of a scene time (our side's calendar). */
export const dateOf = (t: number) => new Date(EPOCH_DATE + t * M_SECONDS * 1000);

/** Where a body of the map is at a time (the map's frame) — for the preview's trails. */
export function bodyPosAt(sc: MapScene, s: Settings, id: string, t: number): V3 | null {
  if (sc.universe === "ours") {
    if (id === "wormhole") return [0, 0, 0];
    return SOLAR_BODIES.some((b) => b.id === id) || isMapCraft(id) || isLagrangeId(id) ? ourPos(id, t) : null;
  }
  const o = sc.origin(t);
  if (id === "hole") return sub([0, 0, 0], o);
  if (id === "star") return s.sun ? sub(starCentre(s, t), o) : null;
  if (id === "wormhole") return s.wormhole ? sub(mouth(s, t).C as V3, o) : null;
  return GARGANTUA_SYSTEM.bodies.some((b) => b.id === id) ? sub(bodyState(GARGANTUA_SYSTEM, id, t).pos, o) : null;
}
