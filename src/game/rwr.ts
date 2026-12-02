// The radar warning receiver (docs/PLAN-GUERRE-AAA.md W13d — the PCD's RWR page, the ESM of the F-35's ASQ-239): the
// radars of the fight that light us — a hostile fighter's, a SAM site's, a frigate's, a gun's fire control —, where
// they are (its bearing off the nose; the F-35 fuses its range from its other sensors), what they do: searching,
// tracking us (a lock: it may shoot), guiding a missile at us (a launch). An infrared missile's launch is no radar's: the
// RWR does not hear it — the DAS sees its motor. Pure, in the fight's frame (local east, north, up [m]).
//
// Limits: no terrain masking (a site behind a ridge still heard); the reach is each kind's, not its power's against our
// signature.

import { AAA, MISSILES, type Missile, type Player, type Target } from "./combat";

type V3 = [number, number, number];

export type RwrMode = "search" | "track" | "launch";
export type RwrClass = "air" | "sam" | "ship" | "aaa";

export interface RwrEmitter {
  /** the target's id in the fight */
  id: number;
  /** the symbol the scope shows (an SA-11 site "11", a fighter "F", a frigate "SH", a gun "A") and its name */
  sym: string;
  name: string;
  cls: RwrClass;
  mode: RwrMode;
  /** heading up (x right, y ahead [m]), its range [m], its bearing off the nose [rad, + right], its true bearing [°] */
  x: number;
  y: number;
  range: number;
  brg: number;
  /** the range it can shoot us from [m] (its missile's, its gun's) */
  lethal: number;
}

/** How far each kind's radar is heard [m]: a fighter's, a SAM site's search, a frigate's, a gun's fire control. */
export const RWR_REACH: Record<RwrClass, number> = { air: 90_000, sam: 75_000, ship: 90_000, aaa: 7_000 };
/** A fighter tracks us (its radar locked) engaging within this [m] and this off its nose [rad]. */
const FIGHTER_TRACK = 45_000;
const FIGHTER_CONE = (60 * Math.PI) / 180;
/** A SAM site tracks us within its missile's reach and a little more (its fire control on us) */
const SITE_TRACK = 1.25;

const RANK: Record<RwrMode, number> = { launch: 0, track: 1, search: 2 };

/** The radar's symbol of a target: a site's type number from its name (« SA-11 CUERS » → 11), else its class's letter. */
export function rwrSymbol(q: Pick<Target, "kind" | "name">): string {
  if (q.kind === "sam") return /SA-?(\d+)/i.exec(q.name)?.[1] ?? "S";
  if (q.kind === "ship") return "SH";
  if (q.kind === "aaa") return "A";
  return "F";
}

/**
 * The emitters lighting the player at P now, the gravest first (a launch, then a track, then a search; the nearest
 * first among each). `agl`: the player's height over the ground [m] (a SAM site does not track what flies under 150 m —
 * its own rule to shoot).
 */
export function rwrScan(targets: readonly Target[], missiles: readonly Missile[], P: Player, agl = Infinity): RwrEmitter[] {
  const psi = Math.atan2(P.fwd[0], P.fwd[1]);
  const cs = Math.cos(psi),
    sn = Math.sin(psi);
  const out: RwrEmitter[] = [];
  for (const q of targets) {
    if (!q.alive || q.friendly || q.neutral || q.hidden || q.falling) continue;
    const cls: RwrClass | null =
      q.kind === "fighter" ? "air" : q.kind === "sam" ? "sam" : q.kind === "ship" && q.site ? "ship" : q.kind === "aaa" ? "aaa" : null;
    if (!cls) continue;
    const r: V3 = [q.p[0] - P.p[0], q.p[1] - P.p[1], q.p[2] - P.p[2]];
    const range = Math.hypot(r[0], r[1], r[2]);
    if (range > RWR_REACH[cls]) continue;
    // (a radar guiding a missile at us: a site's, a frigate's — its SA-11s are radar-guided —; a fighter's radar missile, none
    // here: the aggressors' R-73 is infrared)
    const guiding = missiles.some(
      (m) => m.alive && m.owner === "red" && m.from === q.id && m.target === -1 && MISSILES[m.kind].seeker === "radar",
    );
    let mode: RwrMode = "search";
    let lethal = 0;
    if (cls === "air") {
      lethal = MISSILES.r73.rMax;
      // (engaging us: its nose on us within its radar's cone — its lock)
      const fl = Math.hypot(q.fwd[0], q.fwd[1], q.fwd[2]) || 1;
      const off = Math.acos(Math.max(-1, Math.min(1, -(r[0] * q.fwd[0] + r[1] * q.fwd[1] + r[2] * q.fwd[2]) / (range * fl || 1))));
      // (sent after another — a cargo, W9 — while it lives: its radar on that one)
      const prey = q.ai?.prey !== undefined && targets.some((t) => t.id === q.ai!.prey && t.alive);
      const after = !q.ai || q.ai.mode === "engage" || q.ai.mode === "defend";
      if (after && !prey && range < FIGHTER_TRACK && off < FIGHTER_CONE) mode = "track";
    } else if (cls === "aaa") {
      lethal = AAA.reach;
      mode = range < AAA.reach ? "launch" : "track";
    } else {
      lethal = MISSILES.sam.rMax;
      if (range < MISSILES.sam.rMax * SITE_TRACK && agl > 150) mode = "track";
    }
    if (guiding) mode = "launch";
    const x = r[0] * cs - r[1] * sn,
      y = r[0] * sn + r[1] * cs;
    out.push({
      id: q.id,
      sym: rwrSymbol(q),
      name: q.name,
      cls,
      mode,
      x,
      y,
      range,
      brg: Math.atan2(x, y),
      lethal,
    });
  }
  return out.sort((a, b) => RANK[a.mode] - RANK[b.mode] || a.range - b.range);
}

/** True bearing [°, 0–359] of an emitter from the nose's heading [rad]. */
export const rwrBearing = (e: Pick<RwrEmitter, "brg">, heading: number) =>
  Math.round((((e.brg + heading) * 180) / Math.PI + 720) % 360) % 360;
