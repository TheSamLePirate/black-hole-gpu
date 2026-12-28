// The CameraController — the Space Shuttle's systems flown (docs/PLAN-NAVETTE-HELICOPTERES.md, N10; src/shuttle/systems.ts): stepped with the
// flight's time — its phase, its height, its engines —, their switches set phase by phase by the flight engineer unless the crew keeps them
// (the setting « Flight engineer »), its failures (game/systems.ts) struck on their unit and ended by its checklist's action or by the
// switches themselves, what they do to the flight: the surfaces, the brakes, the nose wheel, the main engines, the thrusters.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)

import type { CameraController } from "../controls";
import { secondsPerM } from "../clock";
import { fleet } from "../fleet";
import { CHECKLISTS, type Failure, type SystemsState } from "../game/systems";
import { t, tf } from "../i18n";
import { lostOf, round } from "../shuttle/aborts";
import { radarHolds } from "../shuttle/radios";
import { armJettison, freeOnShip } from "./arm";
import { alignInfo, alignWatch, skyFor } from "./startrack";
import { place } from "./ascent";
import { BACKUP, disengage, engage, feeds, giveCrt, loadDps, PRIMARIES, RECOVER_S, statusMatrix, works } from "../shuttle/computers";
import {
  alarm,
  APU,
  armCut,
  at,
  bayPowered,
  bayReady,
  CABIN,
  configure,
  CRYO,
  discharge,
  dpsWorld,
  dumpPipes,
  enter,
  freonFlow,
  freshOrbiter,
  move,
  navWorld,
  type OrbiterConfig,
  type OrbiterEffects,
  type OrbiterFault,
  type OrbiterFaultKind,
  type OrbiterPhase,
  type OrbiterState,
  type Power,
  power,
  radioWorld,
  REACTANT,
  safe,
  settle,
  silence,
  stepOrbiter,
  strike,
  SWITCHES,
} from "../shuttle/systems";
import { ShuttleEar } from "../shuttle/sound";
import { airDataFrom, dialled, imuWorks, mlsChannel, type NavIn, onAxis, radarAlt } from "../shuttle/navigation";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import type { Vec3 } from "../math/vec3";
import { bayLamps, type Lamp, lampLevel, STATION_LAMPS } from "../shuttle/baylights";
import { dvLeft } from "../shuttle/propulsion";
import { sunInSight, toBodyFixed } from "../system/our-surface";
import { M_METRES } from "../units";
import { cameraFrame } from "../camera";

/** The Shuttle's systems as they stand, and this frame's figures. */
export class Orbiter {
  state: OrbiterState = freshOrbiter();
  phase: OrbiterPhase = "orbit";
  power: Power = power(this.state, "orbit");
  effects: OrbiterEffects = {
    hyd: 3,
    surfaces: 1,
    brakes: 1,
    steer: true,
    dark: false,
    fly: true,
    stick: true,
    strings: [true, true, true, true],
    shut: [false, false, false],
    gimbals: true,
    valves: [true, true, true],
    safed: [],
    rang: [],
  };
  /** on its way back to the launch site: from that abort to the wheels' stop, for its computers */
  rtls = false;
  /** when it left its pad, on the flight's clock [s]; null: this flight began in orbit, or in the air */
  liftoff: number | null = null;
  /** what was last said of the radio: Houston hears it */
  heard = true;
  /** the seconds it has stood still on its wheels */
  still = 0;
  /** « set the inertial units right by the stars » asked, until it is done (startrack.ts) */
  aligning = false;
  /** the attitude it turns to for that (the ship's left, up and nose in the fixed stars' frame); null: the stars as they pass */
  toStars: Vec3[] | null = null;
  /** its machinery as it is heard (controller/shuttlenoise.ts) */
  readonly ear = new ShuttleEar();
  /** the engines the systems have shut down already told */
  shut = new Set<number>();
  /** the attitude its « ATT REF » buttons kept for its displays' ball (the ship's axes by column: controls.ts shipMatrix); null: none yet */
  ref: [Vec3, Vec3, Vec3] | null = null;
  /** its aft station's SENSE switch as set by hand (0 X, −1 −X, 1 −Z); null: the way its eye looks */
  sense: Sense | null = null;
}
/** The aft hand controllers' sense (panel A6): along the nose (0), the way the bay's windows look (−1), up through the overhead ones (1). */
export type Sense = -1 | 0 | 1;
/** A push as the eye has it — right, up, ahead — on the ship's own: right, up, to the nose. */
export const sensed = (s: Sense, [r, u, f]: Vec3): Vec3 => (s === 0 ? [r, u, f] : s < 0 ? [-r, u, -f] : [-r, f, u]);

const KINDS: OrbiterFaultKind[] = ["bus", "fuelCell", "apu", "freon", "cabinLeak", "avFire", "scrubber", "gpc", "gpcSet"];
const faultOf = (f: Failure): OrbiterFault => ({ kind: f.kind as OrbiterFaultKind, unit: f.unit ?? 0 });
const ours = (S: SystemsState) => S.failures.filter((f) => !f.fixed && KINDS.includes(f.kind as OrbiterFaultKind));

declare module "../controls" {
  interface CameraController {
    orbiterStep: typeof orbiterStep;
    orbiterSwitch: typeof orbiterSwitch;
    orbiterBackup: typeof orbiterBackup;
    orbiterCrt: typeof orbiterCrt;
    orbiterDischarge: typeof orbiterDischarge;
    orbiterSilence: typeof orbiterSilence;
    orbiterBay: typeof orbiterBay;
    orbiterInfo: typeof orbiterInfo;
    orbiterNavError: typeof orbiterNavError;
    orbiterDump: typeof orbiterDump;
    houstonHears: typeof houstonHears;
  }
}

/** the air's edge, 400,000 ft [m]; the height the two last units are started under on the way there */
const INTERFACE = 122e3;
const UNITS_AT = 230e3;
/** the count's clock from which its crew starts the auxiliary power units [s] (the manual: five minutes before the lift-off) */
const APU_START = -300;
/** the bay's doors opened by the flight engineer when the evaporator has drunk this share of its water */
const BAY_BY = 0.45;

/** Where the flight stands for the systems; and what their switches are set for (the units started on the pad, before the climb). */
function phaseOf(c: CameraController, h: number): { phase: OrbiterPhase; config: OrbiterConfig } {
  if (c.pads.on) {
    const n = c.pads.count;
    return { phase: "pad", config: n?.running && n.t >= APU_START ? "ascent" : "pad" };
  }
  const A = c.ascent;
  if (A && A.cut === null) return { phase: "ascent", config: "ascent" };
  if (c.ourLanded || c.rolling) {
    const p = c.orbiter.still > 60 ? "ground" : "entry";
    return { phase: p, config: p };
  }
  if (h < INTERFACE || (A?.abort && !round(A.abort.mode))) return { phase: "entry", config: "entry" };
  // (its deorbit: the first unit five minutes before the burn, the two others some thirteen minutes before the air)
  const R = c.entryRun;
  if (R && (R.phase !== "wait" || (Number.isFinite(R.tBurn) && R.tBurn - c.time * secondsPerM(c.s) < 300)) && R.phase !== "plan")
    return { phase: "orbit", config: R.phase !== "wait" && R.phase !== "burn" && h < UNITS_AT ? "entry" : "deorbit" };
  return { phase: "orbit", config: "orbit" };
}

/** the height over the ellipsoid [m]; away from the Earth: far */
function heightOf(c: CameraController): number {
  const nav = c.ourNav(cameraFrame(c.s));
  if (nav?.ref !== "earth") return 1e9;
  const q = toBodyFixed("earth", nav.X, nav.t);
  return Math.max(cartToGeodetic(WGS84_A, WGS84_F, [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES]).h, 0);
}

/** the sky's way on the ship's axes — left, up, nose — */
function skyward(c: CameraController): [number, number, number] {
  const p = place(c);
  const ax = c.activePoseNow()?.ax;
  return p && ax ? (ax.map((a) => a[0]! * p.up[0] + a[1]! * p.up[1] + a[2]! * p.up[2]) as [number, number, number]) : [0, 1, 0];
}
/** Something its radar can hold: the station about, Hubble let go, within 20 km. */
export function radarTarget(c: CameraController): boolean {
  if (c.docked) return false;
  if (c.dockInfo?.kind === "iss") return true;
  const H = c.arm.state.load === "free" ? freeOnShip(c) : null;
  return !!H && Math.hypot(...H.at) < 20e3;
}
/** Houston hears the craft flown, and is heard: always, but the Shuttle whose crew has cut its radios. */
function houstonHears(this: CameraController): boolean {
  return fleet.active !== "shuttle" || this.orbiter.state.voice.touch || this.orbiter.state.phase === null;
}
/** « MPS PRPLT DUMP SEQUENCE START » (panel R2): what to say. */
function orbiterDump(this: CameraController): string {
  if (fleet.active !== "shuttle") return t("Systems' switches: the Space Shuttle's");
  if (this.ascent && this.ascent.cut === null) return t("Propellant dump: once the main engines are cut");
  return dumpPipes(this.orbiter.state) ? t("Propellant dump: two minutes") : t("Propellant dump: the engines' pipes are empty");
}

/** under this speed it glows no more: its receivers hear [m/s]; the Mach number its probes go out under */
const GLOWS = 4500;
const PROBES = 5;
/** What its receivers have about it: the runway it comes down to — its way there by the entry's law, then the approach's figures. */
function heard(c: CameraController, h: number): Pick<NavIn, "mach" | "blackout" | "runway"> {
  const L = c.airFlight.last,
    R = c.entryRun;
  const site = R?.site;
  const to = R?.app ?? (R?.law ? { along: -R.law.range, across: 0 } : null);
  return {
    mach: L?.out.mach ?? 0,
    blackout: h > 50e3 && h < 95e3 && (L?.speed ?? 0) > GLOWS,
    runway: site && to ? { along: to.along, across: to.across, len: site.len ?? 3000, hdg: site.rwy ?? 0 } : null,
  };
}
/** What it believes of its place, less where it is, on a runway's axis (`hdg` [°]) [m]; its height over the ground by a radar altimeter: true. */
function orbiterNavError(this: CameraController, hdg: number): ReturnType<typeof onAxis> & { radar: boolean } {
  const X = this.orbiter.state,
    W = navWorld(X, this.orbiter.power);
  return { ...onAxis(X.nav.err, (hdg * Math.PI) / 180), radar: radarAlt(W, 1) || radarAlt(W, 2) };
}

/** `sec` seconds of them. */
function orbiterStep(this: CameraController, S: SystemsState, sec: number) {
  const O = this.orbiter;
  const h = heightOf(this);
  O.still = (this.ourLanded || this.rolling) && (this.airFlight.last?.speed ?? 0) < 1 ? O.still + sec : 0;
  const { phase, config } = phaseOf(this, h);
  O.phase = phase;
  if (this.ascent) O.rtls = this.ascent.abort?.mode === "rtls";
  else if (phase !== "entry") O.rtls = false;
  const X = O.state;
  const auto = this.s.shuttleEngineer !== false;
  if (X.phase === null) {
    // (a flight begun in the middle: its switches set, its units already as they would be)
    if ((this.ourLanded || this.rolling) && config === "entry") O.still = 61;
    configure(X, O.still > 60 ? "ground" : config);
    if (this.shuttleBay) bayReady(X, true);
    settle(X);
    if (phase === "entry" && (this.airFlight.last?.out.mach ?? 0) < PROBES) {
      probesOut(X);
      X.nav.probes = [1, 1];
    }
  } else if (X.phase !== config) {
    if (auto) {
      configure(X, config);
      if (config === "orbit") bayReady(X, this.shuttleBay);
      if (config === "deorbit" && this.shuttleBay) this.onPilotMessage?.(this.shuttleBaySet(false));
    } else enter(X, config);
  }
  const level = this.ascentPush && !this.ascent?.cut ? 1 : 0;
  const live = ours(S);
  for (const f of live)
    if (f.unit === undefined) {
      f.unit = unitFor(X, f.kind as OrbiterFaultKind, S, O.power);
      strike(X, faultOf(f));
    }
  // (a warp's great step cut: the evaporator, the cells follow the heat they make)
  const n = Math.min(Math.max(Math.ceil(sec / 60), 1), 40);
  const rang: string[] = [];
  const nav = heard(this, h);
  const radio = { up: skyward(this), target: radarTarget(this) };
  const stars = phase === "orbit" ? skyFor(this) : undefined;
  const touched = X.voice.touch;
  let out = { power: O.power, effects: O.effects };
  for (let k = 0; k < n; k++) {
    out = stepOrbiter(X, {
      dt: sec / n,
      phase,
      h,
      bay: this.shuttleBay,
      effort: Math.max(this.pilot.fired.rcs, this.pilot.fired.turn),
      engines: [level, level, level],
      faults: live.map(faultOf),
      spend: this.s.spaceConsumables !== false,
      nav,
      radio,
      stars,
    });
    rang.push(...out.effects.rang);
  }
  O.power = out.power;
  O.effects = { ...out.effects, rang };
  // (the radio lost by the crew's switches, found again; the entry's glow is Houston's to tell — game/capcom.ts)
  if (X.voice.touch !== touched && !nav.blackout && O.heard !== X.voice.touch) {
    O.heard = X.voice.touch;
    this.onPilotMessage?.(
      X.voice.touch ? t("Houston hears you again") : t("Houston no longer hears you: S-band and UHF (panels A1, C3, O6), or the Ku dish"),
    );
  }
  // (the arm's pyrotechnics, the dish's: gone for good)
  if (armCut(X) && !this.arm.state.gone && !O.effects.dark) this.onPilotMessage?.(armJettison(this));
  // (a failure ended by the crew's own switches: no longer one)
  for (const f of live)
    if (out.effects.safed.some((q) => q.kind === f.kind && q.unit === f.unit)) {
      f.fixed = true;
      // (the backup's button says so itself)
      if (f.kind !== "gpcSet") this.onPilotMessage?.(tf("{0}: set aside, its switches made", t(CHECKLISTS[f.kind].title)));
    }
  if (auto) engineer(this, X, phase);
  alignWatch(this, auto && config === "orbit");
  // ---- the generic figures (the HUD, the tablet, the crew's consoles): the reactants' energy, the oxygen
  Object.assign(S, reactantsOf(X));
  // (no electricity, or no computer: neither its thrusters nor its surfaces answer; the manifolds of a string lost, shut to them)
  S.flat = O.effects.dark || !O.effects.fly;
  this.shuttleProp.lost = O.effects.strings.map((x) => !x);
  // ---- a main engine whose controllers, helium or prevalves are gone: shut down
  const A = this.ascent;
  if (!A || A.cut !== null) O.shut.clear();
  else if (level)
    out.effects.shut.forEach((off, k) => {
      if (!off || O.shut.has(k)) return;
      O.shut.add(k);
      if (!lostOf(A).includes(k)) this.onPilotMessage?.(this.ascentOut(k));
    });
}
const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);

/** The unit a failure strikes: one that still works, by the flight's own draw. */
function unitFor(X: OrbiterState, kind: OrbiterFaultKind, S: SystemsState, P: Power): number {
  const n = kind === "freon" ? 2 : kind === "gpc" ? 5 : kind === "gpcSet" ? 1 : 3;
  const first = Math.floor(S.t) % n;
  const well = (i: number) =>
    kind === "fuelCell"
      ? !X.cells[i]!.dead
      : kind === "apu"
        ? !X.apus[i]!.dead
        : kind === "freon"
          ? !X.freon[i]!.dead
          : kind === "avFire"
            ? !X.bays[i]!.halon
            : kind === "gpc"
              ? works(X.dps, dpsWorld(X, P), i + 1)
              : true;
  for (let k = 0; k < n; k++) if (well((first + k) % n)) return (first + k) % n;
  return first;
}

/** the Δv kept in the orbital engines' tanks for the way home before their propellant goes to the thrusters [m/s] */
const HOME_DV = 170;
/** On orbit, the aft thrusters fed by the orbital engines' tanks while those hold more than the way home takes, their own kept for the entry —
 *  the crew's « OMS to RCS interconnect » —: the valves of panels O7 and O8, back in their places before the deorbit. */
function interconnect(c: CameraController, orbit: boolean) {
  const P = c.shuttleProp;
  const { dv } = dvLeft(fleet.shuttle, "both", fleet.massProps("shuttle").mass);
  const want = orbit && !c.ascent && dv > (P.inter ? HOME_DV : HOME_DV + 15);
  if (want === P.inter) return;
  P.inter = want;
  for (const s of ["left", "right"]) {
    for (const v of ["12", "345A", "345B"]) c.shuttleValve(`rcs/tank-${s}-rcs-valve-${v}`, !want);
    for (const v of ["12", "345"]) c.shuttleValve(`rcs/crossfeed-${s}-rcs-valve-${v}`, want);
    for (const v of ["A", "B"]) c.shuttleValve(`oms/crossfeed-${s}-oms-valve-${v}`, want);
  }
}

/** the two air data probes sent out, heated */
const probesOut = (X: OrbiterState) => void (["left", "right"] as const).map((s) => move(X, `navigation/air-data-deploy-${s}-switch`, 2));
/** What the flight engineer watches between the phases: on orbit, the radiators before the evaporator's water is gone; a purge a day. */
function engineer(c: CameraController, X: OrbiterState, phase: OrbiterPhase) {
  const water = X.supply / 305;
  interconnect(c, phase === "orbit" && X.phase === "orbit");
  // (coming down: the probes under Mach 5, the landing system on its runway's channel)
  if (phase === "entry") {
    const m = X.nav.mach;
    if (m > 1 && m < PROBES && !at(X, "navigation/air-data-deploy-left-switch") && !at(X, "navigation/air-data-deploy-right-switch")) {
      probesOut(X);
      c.onPilotMessage?.(t("Flight engineer: air data probes deployed"));
    }
    const hdg = c.entryRun?.site?.rwy;
    if (hdg !== undefined) for (const [k, v] of Object.entries(dialled(mlsChannel(hdg)))) move(X, k, v);
  } else if (phase === "orbit") for (const s of ["left", "right"]) move(X, `navigation/air-data-deploy-${s}-switch`, 0);
  if (phase === "orbit" && X.phase === "orbit" && X.dps.engaged && X.dps.since > RECOVER_S) recover(c, X);
  if (phase === "orbit") {
    // (the dish a radar near what it can hold, else a voice)
    move(X, "ku/mode", radarTarget(c) ? 0 : -1);
    const hot = c.shuttleBay ? 2 : 1;
    move(X, "atcs/fes-hi-load-status", hot);
    if (!c.shuttleBay && water < BAY_BY && !c.dockAuto) {
      c.shuttleBaySet(true);
      c.onPilotMessage?.(
        t("Flight engineer: payload bay doors opening — the radiators must take the heat, the evaporator's water runs low"),
      );
    }
  }
  // (the ammonia: its second tank once the first is empty)
  if (at(X, "atcs/nh3-controller-A-switch") && X.nh3[0] <= 0) {
    move(X, "atcs/nh3-controller-A-switch", 0);
    move(X, "atcs/nh3-controller-B-switch", 1);
  }
  const foul = Math.max(...X.cells.map((q) => q.foul));
  if (foul > 0.1 || (foul > 0.005 && at(X, "electrical/purge-heater-switch"))) {
    move(X, "electrical/purge-heater-switch", 1);
    for (const i of ["", "[1]", "[2]"]) move(X, `electrical/fc${i}/purge-valve-status`, 1);
  } else if (at(X, "electrical/purge-heater-switch") && foul <= 0.005) {
    move(X, "electrical/purge-heater-switch", 0);
    for (const i of ["", "[1]", "[2]"]) move(X, `electrical/fc${i}/purge-valve-status`, 0);
  }
}

/** On orbit, the backup flying: the primaries loaded again — HALT, their programme from the mass memory, RUN —, then the flight given back to
 *  them (the crew's « PASS recovery after BFS engage »). */
function recover(c: CameraController, X: OrbiterState) {
  const D = X.dps;
  const left = PRIMARIES.filter((g) => !D.gpcs[g - 1]!.dead && !X.bays[[0, 1, 2, 0][g - 1]!]!.lost);
  const moded = (m: Record<string, number>) => {
    for (const k in m) move(X, k, m[k]!);
  };
  if (!left.length || left.some((g) => D.gpcs[g - 1]!.load > 0)) return;
  if (left.some((g) => D.gpcs[g - 1]!.halt)) return moded(Object.fromEntries(left.map((g) => [`dps/gpc${g}-mode-switch`, -1])));
  moded(loadDps(D, true));
  if (!disengage(D, dpsWorld(X, c.orbiter.power))) return;
  moded(loadDps(D, true));
  c.onPilotMessage?.(t("Flight engineer: the primary computers loaded again, the backup disengaged"));
}

/** The bay's lamps lit now (shuttle/baylights.ts), how they show by the Sun; null: none — by day, the bay shut, no electricity. */
export function orbiterLamps(c: CameraController): { level: number; lamps: Lamp[]; station: Lamp[] } | null {
  const near = c.dockInfo?.kind === "iss" || !!c.docked;
  if (fleet.active !== "shuttle" && !near) return null;
  const nav = c.ourNav(cameraFrame(c.s));
  if (nav?.ref !== "earth") return null;
  const level = lampLevel(sunInSight(nav.X, nav.t));
  if (level < 0.01) return null;
  const O = c.orbiter;
  const lit = fleet.active === "shuttle" && c.shuttleBay && !O.effects.dark;
  const lamps = lit ? bayLamps((k) => at(O.state, k) !== 0) : [];
  const station = near ? STATION_LAMPS : [];
  return lamps.length || station.length ? { level, lamps, station } : null;
}

/** One of the systems' switches moved (its panel, __bh, TARS): what to say. */
function orbiterSwitch(this: CameraController, id: string, value: number): string {
  if (fleet.active !== "shuttle") return t("Systems' switches: the Space Shuttle's");
  if (!(id in SWITCHES) || !Number.isFinite(value) || Math.abs(value) > 9) return t("No such switch");
  move(this.orbiter.state, id, value);
  return t("Switch set");
}

/** The backup computer: engaged by the button of a hand controller, disengaged by panel F6's switch. What to say. */
function orbiterBackup(this: CameraController, on: boolean): string {
  if (fleet.active !== "shuttle") return t("Systems' switches: the Space Shuttle's");
  const X = this.orbiter.state;
  const D = X.dps,
    W = dpsWorld(X, this.orbiter.power);
  if (on) {
    if (D.engaged) return t("Backup computer: engaged already");
    return engage(D, W)
      ? t("Backup computer engaged: it flies, the four primaries have stopped")
      : t("Backup computer: not ready — GPC 5 on, in RUN, its output in BACKUP (panel O6)");
  }
  if (!D.engaged) return t("Backup computer: not engaged");
  if (this.orbiter.phase !== "orbit") return t("Backup computer: disengaged on orbit only");
  return disengage(D, W)
    ? t("Backup computer disengaged: the primaries fly")
    : t("Backup computer: no primary to give the flight back to — each to HALT until loaded, then RUN (panel O6)");
}
/** « GPC/CRT »: a computers' display given to a computer. What to say. */
function orbiterCrt(this: CameraController, gpc: number, crt: number): string {
  if (fleet.active !== "shuttle") return t("Systems' switches: the Space Shuttle's");
  return giveCrt(this.orbiter.state.dps, gpc, crt) ? tf("CRT {0}: computer {1}", crt, gpc) : t("No such computer or display");
}

/** An avionics bay's extinguisher (1…3): what to say. */
function orbiterDischarge(this: CameraController, bay: number): string {
  if (fleet.active !== "shuttle") return t("Systems' switches: the Space Shuttle's");
  const X = this.orbiter.state;
  if (X.bays[bay - 1]?.halon) return t("Fire suppression: the bottle is empty");
  return discharge(X, bay - 1) ? tf("Avionics bay {0}: extinguisher discharged", bay) : t("Fire suppression: ARM first");
}

/** The master alarm's button. */
function orbiterSilence(this: CameraController) {
  silence(this.orbiter.state);
}

/** The payload bay's doors asked: why they cannot move (null: they can) — the flight engineer powers them, or the crew does. */
function orbiterBay(this: CameraController, open: boolean): string | null {
  const X = this.orbiter.state;
  if (this.s.shuttleEngineer !== false) bayReady(X, open);
  else if (!bayPowered(X)) return t("Payload bay doors: power and enable one of their two systems first (panel R13)");
  return this.orbiter.effects.dark ? t("Payload bay doors: no electricity") : null;
}

/** Everything of them in figures (null: another craft): __bh, TARS, the tablet, the displays. */
function orbiterInfo(this: CameraController) {
  if (fleet.active !== "shuttle") return null;
  const O = this.orbiter,
    X = O.state,
    P = O.power;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const kwh = Math.min(sum(X.h2) / REACTANT.h2, sum(X.o2) / REACTANT.o2);
  return {
    phase: O.phase,
    engineer: this.s.shuttleEngineer !== false,
    kW: r1(P.total),
    daysLeft: r1(kwh / Math.max(P.total, 0.1) / 24),
    mainVolts: P.main.map(r1),
    acVolts: [...P.ac],
    cells: X.cells.map((q, i) => ({ on: q.on, kW: r1(P.kW[i]!), stackF: Math.round(q.stack), failed: q.dead })),
    apus: X.apus.map((a, i) => ({
      speed: Math.round(a.speed),
      fuel: Math.round((100 * a.fuel) / APU.fuel),
      water: Math.round((100 * a.water) / APU.water),
      oilF: Math.round(a.oil),
      psi: Math.round(X.hyd[i]!.psi),
      failed: a.dead,
    })),
    hydraulics: O.effects.hyd,
    surfaces: O.effects.surfaces,
    freon: X.freon.map((f, k) => ({ outF: Math.round(f.out), flow: freonFlow(X, P, k) })),
    waterKg: Math.round(X.supply),
    ammoniaKg: X.nh3.map((x) => Math.round(x)),
    cabin: {
      psi: r1(X.cabin.o2 + X.cabin.n2),
      ppO2: Math.round(X.cabin.o2 * 100) / 100,
      co2: r1(X.cabin.co2),
      tempF: Math.round(X.cabin.temp),
    },
    smoke: X.bays.map((b) => Math.round(b.smoke * 100) / 100),
    doors: { ...X.doors },
    navigation: navigationInfo(O),
    alignment: alignInfo(O),
    radio: { ...X.voice, dish: X.ku.gone ? "gone" : X.doors.ku > 0.98 ? (radarHolds(X.ku, radioWorld(X, P)) ? "holds" : "out") : "in" },
    pipesKg: Math.round(X.pipes.lo2 + X.pipes.lh2),
    computers: computersInfo(O),
    lights: [...X.lit],
    alarm: alarm(X),
    moved: { ...X.sw },
  };
}
export type OrbiterInfo = NonNullable<ReturnType<typeof orbiterInfo>>;

/** Its navigation: what it is wrong by [m], what corrects it, its inertial units, its probes. */
function navigationInfo(O: Orbiter) {
  const N = O.state.nav,
    W = navWorld(O.state, O.power);
  const sets = (x: readonly boolean[]) => x.flatMap((on, k) => (on ? [k + 1] : []));
  return {
    error: { level: Math.round(Math.hypot(N.err[0], N.err[1])), up: Math.round(N.err[2]) },
    gps: N.gps,
    tacan: sets(N.tacan),
    mls: sets(N.mls),
    imus: [1, 2, 3].filter((k) => imuWorks(W, k)),
    probes: N.probes.map((x) => Math.round(x * 100) / 100),
    airData: airDataFrom(N, W, 0) ?? "navigation",
    radarAltimeters: ([1, 2] as const).filter((k) => radarAlt(W, k)),
  };
}

/** The systems' computer runs: on orbit its own, else the backup. */
export const smRuns = (O: Orbiter): boolean =>
  works(O.state.dps, dpsWorld(O.state, O.power), O.state.phase === "orbit" ? O.state.dps.sm : BACKUP);

/** Its five computers: those that run, those lost, whether the backup flies, the strings alive, the votes, the one feeding each display. */
function computersInfo(O: Orbiter) {
  const D = O.state.dps,
    W = dpsWorld(O.state, O.power);
  const all = [...PRIMARIES, BACKUP];
  return {
    running: all.filter((g) => works(D, W, g)),
    failed: all.filter((g) => D.gpcs[g - 1]!.dead),
    halted: all.filter((g) => D.gpcs[g - 1]!.halt),
    backup: D.engaged,
    fly: O.effects.fly,
    strings: [...O.effects.strings],
    votes: statusMatrix(D, W).flatMap((r, i) => r.flatMap((x, j) => (x ? [`${i + 1}→${j + 1}`] : []))),
    displays: [1, 2, 3, 4].map((k) => feeds(D, W, k, false, O.state.phase === "orbit")),
    systems: feeds(D, W, 1, true, O.state.phase === "orbit"),
  };
}

/** Its tanks as the generic systems count them: what its reactants would give [kWh] for a battery, its oxygen [kg]. */
export const reactantsOf = (X: OrbiterState): { battery: number; o2: number } => ({
  battery: Math.min(sum(X.h2) / REACTANT.h2, sum(X.o2) / REACTANT.o2),
  o2: sum(X.o2),
});

/** a full craft's reactants, in kWh (the generic systems' « battery ») */
export const REACTANT_KWH = Math.min((CRYO.sets * CRYO.h2) / REACTANT.h2, (CRYO.sets * CRYO.o2) / REACTANT.o2);
export const cabinNominal = CABIN.total;

export function installOrbiter(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    orbiterStep,
    orbiterSwitch,
    orbiterBackup,
    orbiterCrt,
    orbiterDischarge,
    orbiterSilence,
    orbiterBay,
    orbiterInfo,
    orbiterNavError,
    orbiterDump,
    houstonHears,
  });
}

/** The failure's action on the switches (controller/systems.ts systemsFix). */
export function orbiterSafe(c: CameraController, f: Failure) {
  if (KINDS.includes(f.kind as OrbiterFaultKind)) safe(c.orbiter.state, c.orbiter.power, faultOf(f));
}
