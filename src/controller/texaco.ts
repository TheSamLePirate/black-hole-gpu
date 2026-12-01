// The CameraController — TEXACO 11 as an A320 of the air fleet (docs/PLAN-GUERRE-AAA.md, W8: « A320 IA ravitailleur à la place du point
// matériel TEXACO »): the tanker the rendezvous sets (controller/jetmodes.ts tankerStart) flown by the AI on the A320's own aerodynamics and
// engines (game/aijet.ts) — its racetrack's legs and turns (game/racetrack.ts: 40 km legs, its turns at 25° of bank, rolled into at 3°/s as
// the point-mass tanker was: the refuelling's station-keeping was tuned on that roll) —; the fight's target the refuelling and the radar read
// (its pods' frame — game/aar.ts —, its mesh the MRTT's) placed from it each frame, no longer flown by the fight; taken over like any member
// of the fleet (controller/airfleet.ts possess): the pilot then the tanker's captain — its hoses trailed, its racetrack on its autopilot,
// the F-35 he left sent to its basket (controller/a320tanker.ts).
// (Plain functions on the controller and its prototype — `this` the controller.)
import { holdRadius, type Racetrack, racetrackHeading } from "../game/racetrack";
import type { V3 } from "../game/combat";
import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import type { AiCmd } from "../game/aijet";
import { enuAxes, fightPoint, geoOfP, memberDown, type Wingman } from "./wingmen";

const D = Math.PI / 180;
/** the racetrack's legs [m], its turns' bank [rad] and roll rate [rad/s] (the point-mass tanker's: 25°, 3°/s) */
const LEG = 40_000;
const BANK = 25 * D;
const ROLL = 3 * D;

/** A member flying as the tanker: its racetrack about its fix, its height and speed held, its bank now (eased) */
export interface TexacoState {
  fix: { lat: number; lon: number };
  R: Racetrack;
  alt: number;
  spd: number;
  bank: number;
  /** the fight's target standing for it (the refuelling's, the radar's); the heading held while refuelling [rad]; its place before
   *  the step (the steady leg's) */
  target: number;
  held?: number;
  lastP?: number[];
}

/** its heading now [rad, clockwise from north] */
function headingOfV(w: Wingman): number {
  const E = enuAxes(w.jet.p);
  const v = w.jet.v;
  return Math.atan2(v[0]! * E.E[0]! + v[1]! * E.E[1]! + v[2]! * E.E[2]!, v[0]! * E.N[0]! + v[1]! * E.N[1]! + v[2]! * E.N[2]!);
}

declare module "./wingmen" {
  interface Wingman {
    /** TEXACO (W8): flown as the tanker — controller/texaco.ts */
    texaco?: TexacoState;
  }
}

declare module "../controls" {
  interface CameraController {
    texacoAdd: typeof texacoAdd;
    texacoSync: typeof texacoSync;
    texacoTaken: typeof texacoTaken;
    texacoCaptain: typeof texacoCaptain;
    /** TEXACO just taken over: its member's number (the hoses set once the A320 flies) */
    texacoTakenK?: number | null;
  }
}

/**
 * TEXACO set in the fleet: an A320 added (its callsign the tanker's), placed at a geodetic point (lat, lon [°], its height over the
 * ellipsoid [m]) flying `hdg` [rad] at `spd` [m/s] — the start of its racetrack's inbound leg —, its fight target `target`. Its number;
 * null: the fleet full (the tanker left to the fight's own flight).
 */
/**
 * An A320 added to the fleet and set at a geodetic point (lat, lon [°], its height over the ellipsoid [m]) flying `hdg` [rad] at `spd`
 * [m/s], its callsign `name`: its member; null: the fleet full. (TEXACO's, a mission's cargo's — W9.)
 */
export function fleetAirliner(
  c: CameraController,
  at: { lat: number; lon: number; h: number },
  hdg: number,
  spd: number,
  name: string,
): Wingman | null {
  if (c.fleetAdd("a320", name) !== null) return null;
  const w = c.wing?.list.filter((x) => x.jet.prof.id === "a320" && x.cs === name).at(-1);
  if (!w) return null;
  const p = geodeticToCart(WGS84_A, WGS84_F, at.lat * D, at.lon * D, at.h);
  const E = enuAxes(p);
  w.jet.p = [...p];
  w.jet.v = [0, 1, 2].map((i) => (E.E[i]! * Math.sin(hdg) + E.N[i]! * Math.cos(hdg)) * spd);
  w.jet.phi = 0;
  w.jet.throttle = 0.65;
  return w;
}

function texacoAdd(
  this: CameraController,
  at: { lat: number; lon: number; h: number },
  hdg: number,
  spd: number,
  name: string,
  target: number,
): number | null {
  const w = fleetAirliner(this, at, hdg, spd, name);
  if (!w) return null;
  const p = w.jet.p;
  w.role = "auto";
  w.mode = "tanker";
  // (its racetrack: the fix at the inbound leg's end, 40 km ahead — it starts at the leg's far end, where it is set)
  const fix = { lat: at.lat + (LEG * Math.cos(hdg)) / 111_195, lon: at.lon + (LEG * Math.sin(hdg)) / (111_195 * Math.cos(at.lat * D)) };
  w.texaco = { fix, R: { inbound: hdg, leg: LEG, radius: holdRadius(spd, BANK) }, alt: geoOfP(p).alt, spd, bank: 0, target };
  return w.k;
}

/** A frame of TEXACO's own flight (wingmen.ts, its mode « tanker »): the racetrack's heading, its height and speed, its bank eased. */
export function texacoCmd(
  w: Wingman,
  holdCmd: (w: Wingman, hdg: number, alt: number, spd: number, bankMax?: number) => AiCmd,
  dt: number,
  straight = false,
): AiCmd {
  const T = w.texaco!;
  T.lastP = [...w.jet.p];
  const g = geoOfP(w.jet.p);
  const e = (g.lon - T.fix.lon) * D * 6_371_008.8 * Math.cos(T.fix.lat * D),
    n = (g.lat - T.fix.lat) * D * 6_371_008.8;
  // (refuelling — the refuelling holds its stand-in straight, controller/aar.ts —: the heading it had, held, its racetrack left aside
  // until let go)
  if (straight) T.held ??= headingOfV(w);
  else T.held = undefined;
  const hdg = T.held ?? racetrackHeading(T.R, [e, n], 3000).hdg;
  const c = holdCmd(w, hdg, T.alt, T.spd, BANK);
  T.bank += Math.max(-ROLL * dt, Math.min(ROLL * dt, c.bank - T.bank));
  return { ...c, bank: T.bank };
}

/**
 * After its step, refuelling: its leg flown steady — its autopilot's straight and level, as a tanker's is while a receiver is on its hose:
 * the heading held, its height and speed exact, wings level (the A320's own law, its altitude's and speed's small swings, moved the basket
 * by decimetres — the assisted contact, tuned on the point-mass tanker's steadiness, missed it, 1 Dec 2026). Off the hose: its own flight.
 */
export function texacoSteady(w: Wingman, dt: number) {
  const T = w.texaco;
  if (!T || T.held === undefined || !T.lastP) return;
  const E = enuAxes(T.lastP);
  const v = [0, 1, 2].map((i) => (E.E[i]! * Math.sin(T.held!) + E.N[i]! * Math.cos(T.held!)) * T.spd);
  const p = [0, 1, 2].map((i) => T.lastP![i]! + v[i]! * dt);
  const dz = T.alt - geoOfP(p).alt;
  const U = enuAxes(p).U;
  w.jet.p = [0, 1, 2].map((i) => p[i]! + U[i]! * dz);
  w.jet.v = v;
  w.jet.phi = 0;
  T.bank = 0;
}

/**
 * A member of the fleet given a stand-in in the fight (W9 — a cargo, an airliner of a mission: the bandits' prey, the escort's charge): the
 * fight's target `target` placed from it each frame (texacoSync), hit and shot down there — its member down with it —, drawn by the
 * fleet (its own A320). The member found by its number.
 */
export function standIn(c: CameraController, k: number, target: number) {
  const q = c.combat?.world.target(target);
  if (!q) return;
  q.fleetK = k;
  q.fleetDrawn = false;
  // (an airliner's hull: some 40 rounds of 25 mm, a missile's burst and a half — an airliner target's 80 went in a second's burst of
  // two fighters, the escort lost before it could act)
  q.hp = 300;
}

/** Each frame before the fight's step: the fight's TEXACO placed where the fleet's flies (its place, velocity, nose and top). */
function texacoSync(this: CameraController, dt = 0) {
  const W = this.combat?.world;
  if (!W) return;
  for (const q of W.targets) {
    if (q.fleetK === undefined) continue;
    const w = this.wing?.list.find((x) => x.k === q.fleetK && x.alive && (x.texaco || !q.fleetDrawn));
    // (shot down in the fight — W9: the cargo the bandits got —: its member down with it, its wreck the fleet's; the stand-in gone)
    if (w && !q.alive) {
      memberDown(this, w);
      W.targets = W.targets.filter((x) => x !== q);
      continue;
    }
    // (its member gone — taken over, lost —: the fight's stand-in gone with it)
    if (!w) {
      W.targets = W.targets.filter((x) => x !== q);
      continue;
    }
    const P = fightPoint(this, w.jet.p);
    if (!P) continue;
    const E = enuAxes(w.jet.p);
    const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    const loc = (x: readonly number[]): V3 => [dot(x, E.E), dot(x, E.N), dot(x, E.U)];
    const A = w.jet.axes();
    // (where it will be at the frame's end — the fight steps before the fleet: placed where it was, it lagged a frame behind the
    // receiver, 2.3 m at 140 m/s, more or less as the frames' lengths went: the contact missed)
    // (its velocity the fight frame's own — the difference of its places there over the step: the frame maps east and north as the
    // anchor's latitude and longitude, its local axes' components off it by some 0.3 % 25 km away, 0.4 m/s at 140 m/s — the closing
    // speed of a contact is a quarter of that)
    const ahead =
      dt > 0
        ? fightPoint(
            this,
            [0, 1, 2].map((i) => w.jet.p[i]! + w.jet.v[i]! * dt),
          )
        : null;
    q.v = ahead ? [(ahead[0] - P[0]) / dt, (ahead[1] - P[1]) / dt, (ahead[2] - P[2]) / dt] : loc(w.jet.v);
    q.p = ahead ?? P;
    // (on its steady leg — refuelling —: its nose along its way, its top the vertical, as the point-mass tanker's were: its frame — the
    // pods', the baskets' — not swayed by the A320's angle of attack as its law trims it)
    if (w.texaco?.held !== undefined) {
      const sp = Math.hypot(...q.v) || 1;
      q.fwd = [q.v[0] / sp, q.v[1] / sp, q.v[2] / sp];
      q.up = [0, 0, 1];
    } else {
      q.fwd = loc(A.fwd);
      q.up = loc(A.up);
    }
  }
}

/**
 * TEXACO taken over (controller/airfleet.ts possess, its member `k` now the craft the pilot left): the refuelling he flew let go, the
 * tanker's — his A320's — hoses trailed, its racetrack on its autopilot at its height, the F-35 he left sent to its basket.
 */
function texacoTaken(this: CameraController, k: number) {
  if (this.aar) this.aarOff();
  this.tankerPending = null;
  // (the A320 flown from the next frame on — its flight set then —: its hoses trailed there, texacoCaptain)
  this.texacoTakenK = k;
}

/** A frame after TEXACO was taken over, once the A320 flies: its hoses, its racetrack, the F-35 left sent to its basket. */
function texacoCaptain(this: CameraController) {
  const k = this.texacoTakenK;
  if (k == null || fleet.active !== "a320" || !this.airFlight.inAir) return;
  this.texacoTakenK = null;
  const g = this.geoNow();
  this.tankerTrail({ on: true, orbit: true, alt: g ? Math.round(g.alt) : undefined, spd: Math.round(Math.max(130, g?.gs ?? 150)) });
  const w = this.wing?.list.find((x) => x.k === k);
  if (w && w.jet.prof.id === "f35") this.tankerRefuel(k);
}

export function installTexaco(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { texacoAdd, texacoSync, texacoTaken, texacoCaptain });
}
