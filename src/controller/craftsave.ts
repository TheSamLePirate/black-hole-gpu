// The craft's own state in a save (audit 2026-11-10, FX-09/AR-09; wave 3.3): what a load's new flight (newFlight)
// would otherwise reset — every craft's fuel and payload, the spacecraft's consumables and failures, and the flown
// craft's configuration: the gear, the flaps, the speed brakes, the engine, the jet's holds (altitude, heading, speed,
// afterburner), the F-35B's STOVL, the skin's temperatures. Before 13 Nov 2026 a save gave back the place and the
// throttle only: F5 then F9 in an F-35 gave full tanks, the gear by the height, the flaps up, the holds off.
//
// Its own version (`v`), in a v2 save as an optional block: an older game ignores it, a malformed one is left out
// (the flight still loads). Not in it: the A320's systems bag (since 15 Nov 2026 its start state — cold, APU, ready —, `a320`), its FMGC and MCDU, armed failures (made anew — the A320's
// fuel comes back through the fleet's), a formation, an intercept, a refuelling, an ILS or a deck's recovery under way.

import type { ArmState } from "../shuttle/armdrive";
import { type FreeLoad, ShuttleArm } from "./arm";
import type { Thermal } from "../aero";
import { fleet } from "../fleet";
import { t, tr } from "../i18n";
import type { SystemsState } from "../game/systems";
import { noStovl, type StovlState } from "./stovl";
import { noJetModes } from "../game/jet";
import { noNav } from "./fplan";
import { VESSEL_IDS, type VesselId } from "../vessels";
import type { CameraController } from "../controls";
import { type Dap, type Engines, fullTanks, newDap, TANKS, VALVES } from "../shuttle/propulsion";
import { checkOrbiter, type OrbiterState } from "../shuttle/systems";
import { Orbiter } from "./orbiter";
import { ShuttleProp } from "./shuttleprop";
import { type AscentSave, checkAscent } from "./ascent";
import { checkPad, type PadSave } from "./launchpad";
import { LOADS } from "../shuttle/rcs-data";

export interface CraftSave {
  v: 1;
  /** every craft's fuel left [kg] and payload [kg] (none: full, none) */
  fuel: Partial<Record<VesselId, number>>;
  payload: Partial<Record<VesselId, number>>;
  /** the spacecraft's consumables and failures */
  systems?: Partial<Record<VesselId, SystemsState>>;
  /** the flown craft: the gear (down, its extension 0…1), the flaps (0…1), the brake (the A320's spoilers' lever),
   *  the air brake (0…1), the engine's thrust now (0…1) */
  gear: { down: boolean; ext: number };
  flaps: number;
  brake: number;
  airBrake: number;
  engine: number;
  /** the jet's holds: altitude over the sea [m], heading [rad], speed through the air [m/s], afterburner, bank limit */
  jet: { alt: number | null; hdg: number | null; spd: number | null; ab: boolean; bankMax?: number };
  /** the F-35B's STOVL */
  stovl?: StovlState;
  /** the skin's temperatures [K] */
  skin?: Thermal;
  /** the approach chosen (PLAN-APPROCHES AP1: controller/approach.ts) — its parts « auto » or named */
  approach?: { field: string; rwy: string; approach: string; entry: string; via?: string };
  /** (PLAN-J6 J6-4) the A320 on the ground: its systems' start state (cold and dark, the APU's, ready) — its bag itself not saved */
  a320?: "cold" | "apu" | "ready";
  /** the Space Shuttle's propulsion (controller/shuttleprop.ts): its tanks [kg], its valves, its engines, its orbital autopilot */
  shuttle?: {
    kg: Record<string, number>;
    valves: Record<string, number>;
    engines: Engines;
    arm: [boolean, boolean];
    dap: Dap;
    /** its systems (shuttle/systems.ts), its payload bay open — since N10 */
    systems?: OrbiterState;
    bay?: boolean;
    /** its arm, what it holds, Hubble let go beside it — since N11 */
    rms?: { state: ArmState; free: FreeLoad | null };
  };
  /** the Space Shuttle climbing (controller/ascent.ts): its clock, its orbit wanted, what still hangs under it */
  ascent?: AscentSave;
  /** the Space Shuttle on its launch pad (controller/launchpad.ts): which, its towers and arms, its count's clock (held once loaded) */
  pad?: PadSave;
}

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const numOrNull = (x: unknown) => x === null || num(x);
const kgMap = (x: unknown) =>
  !!x &&
  typeof x === "object" &&
  !Array.isArray(x) &&
  Object.entries(x as Record<string, unknown>).every(([k, v]) => VESSEL_IDS.includes(k as VesselId) && num(v) && v >= 0);

type ShuttleSave = NonNullable<CraftSave["shuttle"]>;
/** The flown Shuttle's own: its tanks, its valves, its engines, its autopilot, its systems, its bay, its arm. */
export const captureShuttle = (c: CameraController): ShuttleSave => ({
  kg: { ...fleet.shuttle.kg },
  valves: { ...c.shuttleProp.valves },
  engines: c.shuttleProp.engines,
  arm: [c.shuttleProp.arm.left, c.shuttleProp.arm.right],
  dap: structuredClone(c.shuttleProp.dap),
  systems: structuredClone(c.orbiter.state),
  bay: c.shuttleBay,
  rms: structuredClone({ state: c.arm.state, free: c.arm.free }),
});

/** The craft's state now. */
export function captureCraft(c: CameraController): CraftSave {
  const j = c.jetModes;
  const cfg = c.airFlight.cfg;
  return {
    v: 1,
    fuel: { ...fleet.fuel },
    payload: { ...fleet.payload },
    pad: c.padSave() ?? undefined,
    ascent: c.ascentSave() ?? undefined,
    systems: Object.keys(fleet.systems).length ? structuredClone(fleet.systems) : undefined,
    gear: { down: c.gearDown, ext: c.gearExt },
    flaps: cfg.flaps ?? 0,
    brake: cfg.brake ?? 0,
    airBrake: c.airBrake,
    engine: c.pilot.engineNow,
    jet: { alt: j.alt, hdg: j.hdg, spd: j.spd, ab: j.ab, ...(j.bankMax !== undefined ? { bankMax: j.bankMax } : {}) },
    stovl: c.stovl.on ? structuredClone(c.stovl) : undefined,
    skin: { ...c.airFlight.skin },
    approach: { ...c.approachSel },
    ...(a320State(c) ? { a320: a320State(c)! } : {}),
    ...(fleet.active === "shuttle" ? { shuttle: captureShuttle(c) } : {}),
  };
}

/** The Shuttle's propulsion read from a save: its tanks within their loads, its valves its own, its autopilot's buttons known. */
export function checkShuttle(x: ShuttleSave): boolean {
  if (!x || typeof x !== "object" || !x.kg || !x.valves || !x.dap) return false;
  if (!TANKS.every((k) => num(x.kg[k]) && x.kg[k]! >= 0 && x.kg[k]! <= LOADS[k] + 1e-6)) return false;
  if (!Object.entries(x.valves).every(([k, v]) => VALVES.includes(k) && (v === 0 || v === 1))) return false;
  if (!["both", "left", "right", "rcs"].includes(x.engines)) return false;
  if (!Array.isArray(x.arm) || x.arm.length !== 2 || !x.arm.every((a) => typeof a === "boolean")) return false;
  if (x.systems !== undefined && !checkOrbiter(x.systems)) return false;
  if (x.bay !== undefined && typeof x.bay !== "boolean") return false;
  const d = x.dap;
  return (
    ["A", "B"].includes(d.set) &&
    ["pri", "alt", "vern"].includes(d.jets) &&
    ["norm", "low", "high"].includes(d.z) &&
    Array.isArray(d.rot) &&
    d.rot.length === 3 &&
    d.rot.every((r) => r === "disc" || r === "pulse") &&
    Array.isArray(d.trans) &&
    d.trans.length === 3 &&
    d.trans.every((r) => r === "norm" || r === "pulse") &&
    typeof d.lvlh === "boolean"
  );
}

/** (PLAN-J6 J6-4) the A320 on the ground: its systems' start state now — the engines running: ready; the APU available: the APU's;
 *  else cold and dark (its whole bag is not saved: the load starts its systems from that state, not from the player's setting) */
function a320State(c: CameraController): "cold" | "apu" | "ready" | null {
  if (fleet.active !== "a320" || !c.a320 || !(c.rolling || c.ourLanded)) return null;
  if (c.a320.engines.some((e) => e.running)) return "ready";
  return Number(c.a320Props?.["systems/apu/available"] ?? 0) > 0 ? "apu" : "cold";
}

/** A block read from a save: checked, null when it is not one (told by the caller). */
export function checkCraft(x: unknown): CraftSave | null {
  if (!x || typeof x !== "object") return null;
  const b = x as CraftSave;
  if (b.v !== 1) return null;
  if (!kgMap(b.fuel) || !kgMap(b.payload)) return null;
  if (b.systems !== undefined && (!b.systems || typeof b.systems !== "object")) return null;
  if (!b.gear || typeof b.gear.down !== "boolean" || !num(b.gear.ext)) return null;
  if (![b.flaps, b.brake, b.airBrake, b.engine].every((v) => num(v) && v >= 0 && v <= 1)) return null;
  const J = b.jet;
  if (!J || !numOrNull(J.alt) || !numOrNull(J.hdg) || !numOrNull(J.spd) || typeof J.ab !== "boolean") return null;
  if (J.bankMax !== undefined && !num(J.bankMax)) return null;
  if (b.stovl !== undefined && (!b.stovl || typeof b.stovl.on !== "boolean")) return null;
  if (b.skin !== undefined && (!b.skin || !num(b.skin.shield) || !num(b.skin.hull))) return null;
  const A = b.approach;
  if (
    A !== undefined &&
    (!A ||
      ![A.field, A.rwy, A.approach, A.entry].every((v) => typeof v === "string" && v.length <= 12) ||
      (A.via !== undefined && (typeof A.via !== "string" || A.via.length > 12)))
  )
    return null;
  if (b.a320 !== undefined && !["cold", "apu", "ready"].includes(b.a320)) return null;
  if (b.shuttle !== undefined && !checkShuttle(b.shuttle)) return null;
  if (b.pad !== undefined && !checkPad(b.pad)) return null;
  if (b.ascent !== undefined && !checkAscent(b.ascent)) return null;
  return b;
}

/** The Shuttle's own as saved, or as another player hands it over; none: full, as a flight sets them. */
export function restoreShuttle(c: CameraController, b?: ShuttleSave) {
  fleet.shuttle = fullTanks();
  const P = (c.shuttleProp = new ShuttleProp());
  c.orbiter = new Orbiter();
  if (b?.systems) c.orbiter.state = structuredClone(b.systems);
  c.shuttleBay = b?.bay ?? false;
  c.arm = new ShuttleArm();
  if (b?.rms) Object.assign(c.arm, structuredClone(b.rms));
  if (!b) return;
  for (const k of TANKS) fleet.shuttle.kg[k] = b.kg[k]!;
  P.valves = { ...b.valves };
  P.inter = P.valves["rcs/crossfeed-left-rcs-valve-12"] === 1 && P.valves["rcs/tank-left-rcs-valve-12"] === 0;
  P.engines = b.engines;
  P.arm = { left: b.arm[0], right: b.arm[1] };
  P.dap = { ...newDap(), ...structuredClone(b.dap) };
}

/** The craft as saved — after the load's new flight and its placing (which reset all of it). */
export function restoreCraft(c: CameraController, b: CraftSave) {
  // (on its launch pad: set on it first — a placing, which resets the rest)
  if (b.pad && fleet.active === "shuttle") c.padRestore(b.pad);
  if (b.ascent && fleet.active === "shuttle") c.ascentRestore(b.ascent);
  fleet.fuel = { ...b.fuel };
  fleet.payload = { ...b.payload };
  // (none saved: none — not the systems of the flight flown before the load)
  fleet.systems = b.systems ? structuredClone(b.systems) : {};
  // (the gear as saved, not decided again by the height at the flight's first frame)
  c.gearInit = true;
  c.gearDown = b.gear.down;
  c.gearExt = b.gear.ext;
  c.airFlight.cfg.flaps = b.flaps;
  c.airFlight.cfg.brake = b.brake;
  c.airBrake = b.airBrake;
  c.pilot.engineNow = b.engine;
  // (the holds: taken up by the jet's law once it flies as a plane — its first frames after the placing would wipe them)
  const modes = { alt: b.jet.alt, hdg: b.jet.hdg, spd: b.jet.spd, ab: b.jet.ab, bankMax: b.jet.bankMax };
  c.jetModes = { ...c.jetModes, ...modes };
  c.jetResume = modes.alt !== null || modes.hdg !== null || modes.spd !== null || modes.ab ? { modes, frames: 90 } : null;
  if (b.stovl) c.stovl = structuredClone(b.stovl);
  if (b.skin) c.airFlight.skin = { ...c.airFlight.skin, ...b.skin };
  // (the approach chosen as saved — none saved: automatic; its generation counted, the screens follow)
  c.approachSel = b.approach
    ? {
        field: b.approach.field,
        rwy: b.approach.rwy,
        approach: b.approach.approach,
        entry: b.approach.entry as "auto",
        via: b.approach.via ?? "auto",
      }
    : { field: "auto", rwy: "auto", approach: "auto", entry: "auto", via: "auto" };
  c.approachGen++;
  // (the A320's systems from their saved state at their next creation — newFlight dropped them)
  c.a320StartLoad = b.a320 ?? null;
  restoreShuttle(c, b.shuttle);
}

/** A craft's own configuration, kept for it while another is flown (audit FX-14: one set of gear, flaps, brakes, air brake
 *  served every craft — the Ranger came in orbit with the F-35's gear and flaps, the F-35 back on its runway gear up). */
export interface CraftConfig {
  gear: { down: boolean; ext: number };
  flaps: number;
  brake: number;
  airBrake: number;
  stovl: StovlState;
}

/** The flown craft's configuration now (fleet.config keeps it while another is flown). */
export function captureConfig(c: CameraController): CraftConfig {
  const cfg = c.airFlight.cfg;
  return {
    gear: { down: c.gearDown, ext: c.gearExt },
    flaps: cfg.flaps ?? 0,
    brake: cfg.brake ?? 0,
    airBrake: c.airBrake,
    stovl: structuredClone(c.stovl),
  };
}

/** The craft now flown given its own configuration — as it was left, or, never flown, its gear decided by its height at
 *  the next frame (down on a ground, up in the air), its flaps and brakes in; the jet's holds, the NAV and the spoilers
 *  let go (they flew the craft left). */
export function applyConfig(c: CameraController, k: CraftConfig | undefined) {
  if (k) {
    c.gearInit = true;
    c.gearDown = k.gear.down;
    c.gearExt = k.gear.ext;
  } else c.gearInit = false;
  c.airFlight.cfg.flaps = k?.flaps ?? 0;
  c.airFlight.cfg.brake = k?.brake ?? 0;
  c.airBrake = k?.airBrake ?? 0;
  c.stovl = k ? structuredClone(k.stovl) : noStovl();
  c.jetModes = noJetModes();
  c.jetResume = null;
  c.nav = noNav();
  c.groundSpoilers = false;
  c.a320Splr = "off";
}

/** An activity under way when the game is saved — an air mission, a fight, a challenge, a lesson: named in the save, it
 *  is not in it (its units, its gates, its timeline): the load says so rather than resume it half. */
export interface SavedActivity {
  kind: "mission" | "combat" | "challenge" | "space-mission" | "space-challenge" | "space-lesson";
  title: string;
}

/** The activity under way (null: none, or one over). */
export function activityNow(c: CameraController): SavedActivity | null {
  if (c.mission) return { kind: "mission", title: c.mission.run.spec.title };
  if (c.combat?.status === "run") return { kind: "combat", title: tr(c.combat.def.title) };
  if (c.chal?.status === "run") return { kind: "challenge", title: tr(c.chal.def.title) };
  if (c.spaceMission) return { kind: "space-mission", title: t(c.spaceMission.M.title) };
  if (c.spaceChal) return { kind: "space-challenge", title: t(c.spaceChal.C.title) };
  if (c.spaceCourse) return { kind: "space-lesson", title: t(c.spaceCourse.lesson.title) };
  return null;
}
