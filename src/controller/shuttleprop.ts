// The CameraController — the Space Shuttle's propulsion flown (docs/PLAN-NAVETTE-HELICOPTERES.md, N4; src/shuttle/propulsion.ts): each
// frame, what its orbital engines and its 44 thrusters can do now — given to the flight computer as its limits —, then what they did:
// the push its turns leave, the propellant drawn tank by tank, each jet's level for its plume and its sound. Its commands — the engines
// chosen, armed, the valves, the orbital autopilot's buttons —, the same for the panels, __bh and TARS, with what is said.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)

import { timeRate } from "../clock";
import type { CameraController } from "../controls";
import { fuelOn, tank } from "../engine";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import type { FlightOutput, PilotInput } from "../pilot";
import {
  type Burn,
  burnOf,
  type Dap,
  DAP_RATES,
  draw,
  dvLeft,
  type Engines,
  entryJets,
  feedOf,
  FWD_YAW,
  gives,
  newDap,
  RCS,
  type Response,
  responses,
  selectOf,
  type TankId,
  TANKS,
  type Valves,
  VALVES,
  valveOpen,
} from "../shuttle/propulsion";
import { type Cmd, LOADS } from "../shuttle/rcs-data";
import { cameraFrame } from "../camera";
import { cross, dot, sub } from "../math/vec3";
import { ourState } from "../system/our-side";
import { C_MPS } from "../units";

type V3 = [number, number, number];
type Mass = ReturnType<typeof fleet.massProps>;

/** The Shuttle's propulsion as its crew set it, and what it does this frame. */
export class ShuttleProp {
  /** the valves moved off their flight places (propulsion.ts VALVES) */
  valves: Valves = {};
  /** the aft thrusters put on the orbital engines' tanks by the flight engineer (controller/orbiter.ts interconnect) */
  inter = false;
  engines: Engines = "both";
  arm = { left: true, right: true };
  /** the forward module's propellant burnt before the entry (« FWD RCS », items 35 to 37): armed, under way */
  fwd = { arm: false, dump: false };
  dap: Dap = newDap();
  /** the entry's yaw jets shut off by the crew (panel L2, « NO Y JET ») */
  noYaw = false;
  /** the computers' strings lost (computers.ts): each module's manifold on it gives nothing */
  lost: boolean[] = [false, false, false, false];
  /** this frame: the burn at hand, each command's response, the jets' levels (VESSELS.shuttle.jets' order: the two engines, then RCS) */
  burn: Burn | null = null;
  resp: Record<Cmd, Response | null> | null = null;
  levels = new Float32Array(2 + RCS.length + 5);
  /** the pulses under way: a turn's rate held [rad/s] (pitch, yaw, roll left), a push's Δv left [m/s] (left, up, nose) */
  spin: V3 = [0, 0, 0];
  push: V3 = [0, 0, 0];
  private stick = [0, 0, 0, 0, 0, 0];
  private key = "";
  /** the tanks said empty */
  said = new Set<string>();

  /** The valves as the propellant finds them: the crew's, and those without a computer to open them — the first four manifolds of each
   *  module on a string each, the verniers' on the third; no string left, the orbital engines' too. */
  live(): Valves {
    if (!this.lost.some((x) => x)) return this.valves;
    const V = { ...this.valves };
    for (const s of ["fwd", "left", "right"])
      for (const m of [1, 2, 3, 4, 5]) if (this.lost[m === 5 ? 2 : m - 1]) V[`rcs/mfold-${s}-rcs-valve-${m}`] = 0;
    if (this.lost.every((x) => x)) for (const s of ["left", "right"]) for (const v of ["A", "B"]) V[`oms/tank-${s}-oms-valve-${v}`] = 0;
    return V;
  }

  /** The commands' responses, reckoned again when the jets that work, the selection or the mass change. */
  response(sel: string, table: ReturnType<typeof selectOf>, nose: boolean, mp: Mass) {
    const T = fleet.shuttle;
    const V = this.live();
    let on = "";
    for (const j of RCS) on += (nose || j.module !== "F") && feedOf(T, V, j) ? "1" : "0";
    const key = `${sel}|${on}|${mp.com.map((x) => x.toFixed(2)).join()}|${mp.I.map((r, i) => r[i]!.toExponential(2)).join()}`;
    if (key !== this.key || !this.resp) {
      this.key = key;
      this.resp = responses(table, (i) => on[i] === "1", { com: mp.com as V3, I: mp.I as [V3, V3, V3] });
    }
    return this.resp;
  }

  /** The stick's and the hand controller's keys as the autopilot's buttons take them: held, or one pulse a push. */
  pulses(inp: PilotInput, dv: number, turn: number): PilotInput {
    const now = [inp.pitch, inp.yaw, inp.roll, inp.tx, inp.ty, inp.tz];
    const edge = now.map((x, i) => (Math.abs(x) > 0.5 && Math.abs(this.stick[i]!) <= 0.5 ? Math.sign(x) : 0));
    this.stick = now;
    const out = { ...inp };
    const D = this.dap;
    (["pitch", "yaw", "roll"] as const).forEach((k, i) => {
      if (D.rot[i] !== "pulse") {
        if (now[i]) this.spin[i] = 0;
        return;
      }
      // (the flight computer's roll: to the left)
      this.spin[i] = this.spin[i]! + edge[i]! * turn * (i === 2 ? -1 : 1);
      out[k] = 0;
    });
    // (x forward, y right, z down ↔ the keys' right, up, forward)
    for (const [k, axis, ship, sign] of [
      ["tx", 1, 0, -1],
      ["ty", 2, 1, 1],
      ["tz", 0, 2, 1],
    ] as const) {
      if (D.trans[axis] !== "pulse") continue;
      this.push[ship] = this.push[ship]! + edge[3 + (["tx", "ty", "tz"] as const).indexOf(k)]! * dv * sign;
      out[k] = 0;
    }
    return out;
  }
}

/** What the frame gives the flight computer: its limits, in its own units. */
export interface PropFrame {
  /** the most torque about each axis [kg m²·rad/s²]; the least acceleration of the three [rad/s²]; the rate commanded [rad/s] */
  torque: V3;
  accel: number;
  rate: number;
  /** the thrusters' accelerations along the ship's axes [c²/M], each way */
  jets: { pos: V3; neg: V3 };
  /** the engines' way */
  dir: V3;
  /** the error in rate the jets leave alone [rad/s]; the yaw's, in the air [rad] */
  band: number;
  slack: number;
  /** the turn's and the push's pulses [rad/s, m/s] */
  pulse: { turn: number; dv: number };
  /** [m/s²] → [c²/M] */
  unit: number;
  mass: number;
  alpha: V3;
}

declare module "../controls" {
  interface CameraController {
    shuttlePropBegin: typeof shuttlePropBegin;
    shuttlePropInput: typeof shuttlePropInput;
    shuttlePropEnd: typeof shuttlePropEnd;
    shuttleReal: typeof shuttleReal;
    tankNow: typeof tankNow;
    /** the engines a burn uses (both, one, the aft thrusters); each armed or not; a valve; a button of the orbital autopilot: what is said */
    shuttleEngines(e: Engines): string;
    shuttleFwd: typeof shuttleFwd;
    shuttleArm(side: "left" | "right", on: boolean): string;
    shuttleValve(id: string, open: boolean): string;
    shuttleDap(button: DapButton): string;
    /** the entry's yaw jets shut off, or not (panel L2) */
    shuttleNoYaw(off: boolean): string;
    /** what the orbital autopilot's lit button says */
    shuttleDapMode(): "auto" | "inrtl" | "lvlh" | "free";
    shuttlePropInfo: typeof shuttlePropInfo;
  }
}

export type DapButton =
  | "auto"
  | "inrtl"
  | "lvlh"
  | "free"
  | "a"
  | "b"
  | "pri"
  | "alt"
  | "vern"
  | "lowz"
  | "highz"
  | "normz"
  | `${"x" | "y" | "z"}-${"norm" | "pulse"}`
  | `${"pitch" | "yaw" | "roll"}-${"disc" | "pulse"}`;

const D = Math.PI / 180;
/** the attitude its orbital autopilot leaves alone about the one held [rad] */
export const DEADBAND = 0.3 * D;

/** Its real engines: the Shuttle, with the crew's engine — the Cinema engine's stays a fiction of its own. */
function shuttleReal(this: CameraController): boolean {
  return fleet.active === "shuttle" && this.s.engine === "crew";
}

/** Before the flight computer's step: what the engines and the jets can do now. Null: another craft; on its wheels, the jets are shut. */
function shuttlePropBegin(this: CameraController, mp: Mass, onWheels: boolean): PropFrame | null {
  const P = this.shuttleProp;
  P.burn = null;
  if (!this.shuttleReal()) return null;
  const T = fleet.shuttle;
  const com = mp.com as V3;
  const unit = (1476.625 * this.s.massSolar) / C_MPS ** 2;
  P.burn = burnOf(T, P.live(), P.engines, P.arm, com);
  // (the orbital engines dry or shut: the aft thrusters take the burn, once said)
  if (P.engines !== "rcs" && !P.burn.thrust && this.pilot.auto !== "none" && !gives(T, P.valves, "omsL") && !gives(T, P.valves, "omsR")) {
    P.engines = "rcs";
    P.burn = burnOf(T, P.live(), P.engines, P.arm, com);
    if (P.burn.thrust) this.onPilotMessage?.(t("OMS: nothing left to burn — the four aft thrusters take over"));
  }
  const LA = this.airFlight.last;
  const q = LA?.out.q ?? 0;
  const entry = q > 2;
  const rates = DAP_RATES[P.dap.set];
  const vern = P.dap.jets === "vern" && !entry;
  const R = P.response(entry ? "entry" : `${P.dap.jets}${P.dap.z}`, selectOf(P.dap, entry), !entry, mp);
  // (each axis: the weaker way — the flight computer's limit is one number an axis)
  const gate = entry ? entryJets(q, LA!.out.mach) : [true, true, true];
  if (P.noYaw && entry) gate[1] = false;
  const a = (c: Cmd, i: number) => Math.abs(R[c]?.alpha[i] ?? 0);
  const alpha = onWheels
    ? ([0, 0, 0] as V3)
    : ([
        ["+P", "-P"],
        ["+W", "-W"],
        ["+R", "-R"],
      ].map(([p, n], i) => (gate[i] ? Math.min(a(p as Cmd, i), a(n as Cmd, i)) : 0)) as V3);
  const f = (c: Cmd, i: number, s: number) => (onWheels || entry ? 0 : (Math.max(0, (R[c]?.F[i] ?? 0) * s) / mp.mass) * unit);
  // (its tank still on it, its engines out: the stick no faster than its thrusters stop it within ten degrees)
  const hand = fleet.stack && (this.pilot.auto === "none" || this.pilot.assist);
  const hung = hand && !onWheels ? Math.sqrt(2 * Math.min(...alpha) * 10 * D) : Infinity;
  return {
    torque: alpha.map((x, i) => x * mp.I[i]![i]!) as V3,
    accel: Math.min(...alpha),
    // (in the air: 5°/s of the entry's, faster under Mach 2.5)
    rate: Math.min((entry ? (LA!.out.mach > 2.5 ? 5 : 15) : vern ? rates.vern : rates.pri) * D, hung),
    jets: { pos: [f("-Y", 0, 1), f("-Z", 1, 1), f("+X", 2, 1)], neg: [f("+Y", 0, -1), f("+Z", 1, -1), f("-X", 2, -1)] },
    dir: P.burn.dir,
    band: (entry ? 0.2 : vern ? 0.01 : 0.04) * D,
    // (in orbit, no burn under way: held within a third of a degree)
    slack: entry
      ? LA!.out.mach > 1
        ? 0.5 * D
        : 0
      : this.pilot.auto === "none" || this.pilot.auto === "dock" || this.pilot.auto === "keep"
        ? DEADBAND
        : 0,
    pulse: { turn: rates.pulse * D, dv: rates.dv },
    unit,
    mass: mp.mass,
    alpha,
  };
}

/** The pilot's hands as the engines and the autopilot's buttons take them: the engine lit or not, a push of the stick a pulse. */
function shuttlePropInput(this: CameraController, W: PropFrame, inp: PilotInput, dt: number): PilotInput {
  const P = this.shuttleProp;
  const R = P.resp!;
  const real = P.pulses(inp, W.pulse.dv, W.pulse.turn);
  // (the engine: lit or not — no throttle; a hand's lever past its middle)
  const flown = this.pilot.auto === "none" || this.pilot.assist;
  if (flown) {
    const lever = this.pilot.throttle;
    this.pilot.throttle = inp.throttle > 0.05 ? 1 : inp.throttle < -0.05 ? 0 : lever >= 0.5 ? 1 : 0;
    real.throttle = 0;
  }
  // (the pulses of push under way)
  const sec = this.s.animate ? timeRate(this.s) * dt * 4.925490947e-6 * this.s.massSolar : 0;
  if (sec > 0 && flown) {
    const acc = (c: Cmd, i: number) => Math.abs(R[c]?.F[i] ?? 0) / W.mass;
    const cmd: [Cmd, Cmd][] = [
      ["-Y", "+Y"],
      ["-Z", "+Z"],
      ["+X", "-X"],
    ];
    for (let i = 0; i < 3; i++) {
      const left = P.push[i]!;
      if (!left) continue;
      const lim = acc(cmd[i]![left > 0 ? 0 : 1], i) * sec;
      const share = lim > 0 ? Math.sign(left) * Math.min(1, Math.abs(left) / lim) : 0;
      if (i === 0) real.tx = -share;
      else if (i === 1) real.ty = share;
      else real.tz = share;
      P.push[i] = Math.abs(share) < 1 ? 0 : left - share * lim;
    }
  }
  return real;
}

/** The orbit's own turn while the attitude is held on the horizon (home, rad per M), beside the pilot's rates; null: not held so. (Keeping
 *  station too: a station turns with its orbit; the Shuttle held on the stars beside it swept its ring, ten metres over its middle, aside.) */
export function shuttleRound(c: CameraController): V3 | null {
  const A = c.shuttleProp.dap;
  const P = c.pilot;
  if (!A.lvlh || !P.sas || P.hold !== "none" || (P.auto !== "none" && P.auto !== "keep" && !P.assist)) return null;
  const nav = c.ourNav(cameraFrame(c.s));
  if (!nav || nav.ref === "sun") return null;
  const B = ourState(nav.ref, nav.t);
  const r = sub(nav.X, B.pos),
    v = sub(nav.V, B.vel);
  return cross(r, v).map((x) => x / dot(r, r)) as V3;
}
/** The turn of an attitude held on the horizon over the frame [rad], about the ship's axes as the flight computer counts them. */
function lvlhTurn(c: CameraController, dt: number): V3 | null {
  const w = shuttleRound(c);
  const pose = w && c.activePoseNow();
  if (!w || !pose) return null;
  const k = (c.s.animate ? timeRate(c.s) : 0) * dt;
  return pose.ax.map((a) => -dot(w, a) * k) as V3;
}

/**
 * After the flight computer's step: what fired — each jet's share of the frame —, the push it leaves beside what was asked (added to the
 * craft's acceleration), the propellant drawn; the turn of the attitude held on the orbit. `dt`: the attitude's seconds, `sec` the flight's.
 */
function shuttlePropEnd(this: CameraController, W: PropFrame, out: FlightOutput, dt: number, sec: number) {
  const P = this.shuttleProp;
  const T = fleet.shuttle;
  const R = P.resp;
  const held = lvlhTurn(this, dt);
  if (held) {
    const M = this.shipMatrix();
    for (let i = 0; i < 3; i++) out.rot[i] = out.rot[i]! + M[i]![0]! * held[0] + M[i]![1]! * held[1] + M[i]![2]! * held[2];
  }
  const L = P.levels.fill(0);
  this.pilot.fired.levels = L;
  if (!R || !P.burn) return;
  const F = this.pilot.fired;
  const turn = new Float64Array(RCS.length);
  const push = new Float64Array(RCS.length);
  let Fr: V3 = [0, 0, 0],
    Fp: V3 = [0, 0, 0];
  const plus = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  // the turns
  const rot: [Cmd, Cmd, number][] = [
    ["+P", "-P", F.turns[0]],
    ["+W", "-W", F.turns[1]],
    ["+R", "-R", -F.turns[2]],
  ];
  rot.forEach(([p, n, x], i) => {
    const r = R[x > 0 ? p : n];
    const lim = W.alpha[i]!;
    if (!r || !x || !lim) return;
    const k = (Math.abs(x) * lim) / Math.abs(r.alpha[i]!);
    r.duty.forEach((d, j) => (turn[j]! += k * d));
    Fr = plus(Fr, r.F, k);
  });
  // the pushes
  const tr: [Cmd, Cmd][] = [
    ["-Y", "+Y"],
    ["-Z", "+Z"],
    ["+X", "-X"],
  ];
  tr.forEach(([p, n], i) => {
    const x = F.force[i]!;
    const r = R[x > 0 ? p : n];
    const lim = (x > 0 ? W.jets.pos : W.jets.neg)[i]!;
    if (!r || !x || !lim) return;
    const k = Math.min(Math.abs(x), 1);
    r.duty.forEach((d, j) => (push[j]! += k * d));
    Fp = plus(Fp, r.F, k);
    Fp[i] = Fp[i]! - x * (lim / W.unit) * W.mass;
  });
  // the burn: the engines, or the aft jets
  // (shut, a valve closes: no long tail)
  const lit = F.throttle < 0.01 ? 0 : F.throttle;
  if (P.burn.lit.left) L[0] = lit;
  if (P.burn.lit.right) L[1] = lit;
  for (const j of P.burn.lit.jets) push[j] = push[j]! + lit;
  // (the forward module emptied: its yaw jets of both sides at once — above the entry interface only, until it is empty)
  if (P.fwd.dump) {
    const alive = FWD_YAW.map((j) => !!feedOf(T, P.live(), RCS[j]!));
    // (in pairs, or it would turn the ship)
    const pairs = [alive[0]! && alive[1]!, alive[2]! && alive[3]!];
    if (!(pairs[0] || pairs[1]) || fwdNo(this)) this.shuttleFwd("off");
    else {
      FWD_YAW.forEach((j, i) => pairs[i >> 1] && (push[j] = 1));
      // (they push nothing together, yet they burn: their plumes drawn, their noise heard)
      F.rcs = 1;
    }
  }
  for (let j = 0; j < RCS.length; j++) L[2 + j] = Math.min(turn[j]! + push[j]!, 1);
  if (sec > 0) {
    // (what is left beside: given to the craft's acceleration, a turn's impulse over the frame's flight time)
    const left = plus(Fp, Fr, dt / sec);
    const h = left.map((x) => (x / W.mass) * W.unit) as V3;
    if (Math.hypot(...h) > 0) {
      const ax = this.shipAxesLocal(cameraFrame(this.s));
      for (let i = 0; i < 3; i++) out.acc[i] = out.acc[i]! + ax[0]![i]! * h[0] + ax[1]![i]! * h[1] + ax[2]![i]! * h[2];
    }
    if (fuelOn(this.s) && !this.s.spaceInfinitePropellant) {
      const V = P.live();
      for (let j = 0; j < RCS.length; j++) {
        const s = Math.min(turn[j]!, 1) * dt + Math.min(push[j]!, 1) * sec;
        const k = s > 0 ? feedOf(T, V, RCS[j]!) : null;
        if (k) draw(T, P.valves, k, RCS[j]!.flow * s);
      }
      if (P.burn.lit.left || P.burn.lit.right)
        for (const [k, f] of Object.entries(P.burn.flow)) draw(T, P.valves, k as TankId, f * lit * sec);
      for (const k of TANKS)
        if (T.kg[k] <= 1e-6 && !P.said.has(k)) {
          P.said.add(k);
          this.onPilotMessage?.(tf("Propellant: the {0} tank is empty", t(TANK_NAMES[k])));
        }
    }
  }
}

export const TANK_NAMES: Record<TankId, string> = {
  omsL: "left OMS",
  omsR: "right OMS",
  rcsF: "forward RCS",
  rcsL: "left RCS",
  rcsR: "right RCS",
};

/** The flown craft's tank as the planners and the gauges read it (engine.ts tank): the Shuttle's, what its chosen engines burn. */
function tankNow(this: CameraController): ReturnType<typeof tank> {
  if (!this.shuttleReal()) return tank(this.s, this.spent);
  const g = dvLeft(fleet.shuttle, this.shuttleProp.engines, fleet.massProps().mass);
  const left = g.dv / C_MPS;
  return { budget: g.full / C_MPS, left, dvLeft: left, fraction: g.share, empty: g.share <= 0 };
}

function shuttleEngines(this: CameraController, e: Engines): string {
  if (fleet.active !== "shuttle") return t("OMS: the Space Shuttle's");
  this.shuttleProp.engines = e;
  return {
    both: t("Burns: both orbital engines"),
    left: t("Burns: the left orbital engine"),
    right: t("Burns: the right orbital engine"),
    rcs: t("Burns: the four aft thrusters"),
  }[e];
}
/** past this pressure of the air [Pa] the entry's own thrusters have it, all aft; nothing nearer than this to blow at [m] */
const FWD = { q: 20, station: 300, hubble: 60 } as const;
/** Why the forward module cannot be emptied now: before the entry interface only, held by nothing, the station and Hubble well away. */
function fwdNo(c: CameraController): string | null {
  if (c.ascent || c.pads.on || c.ourLanded || c.rolling || (c.airFlight.last?.out.q ?? 0) > FWD.q)
    return t("Forward RCS dump: before the entry interface only");
  if (c.docked || fleet.links.some((l) => l.a === "shuttle" || l.b === "shuttle")) return t("Forward RCS dump: not while docked");
  const H = c.arm.seen;
  if ((c.dockInfo && c.dockInfo.range < FWD.station) || (H && Math.hypot(...H.at) < FWD.hubble))
    return t("Forward RCS dump: too near — its jets would blow at it");
  return null;
}
/** The forward module's propellant burnt before the entry: armed (again: not), begun, stopped. What to say. */
function shuttleFwd(this: CameraController, o: "arm" | "dump" | "off"): string {
  if (fleet.active !== "shuttle") return t("Forward RCS: the Space Shuttle's");
  const F = this.shuttleProp.fwd;
  if (o === "off") {
    const was = F.dump;
    F.arm = F.dump = false;
    const said = was ? tf("Forward RCS dump: ended, {0} kg left", Math.round(fleet.shuttle.kg.rcsF)) : t("Forward RCS dump: off");
    if (was) this.onPilotMessage?.(said);
    return said;
  }
  const no = fwdNo(this);
  if (no) return no;
  if (o === "arm") {
    F.arm = !F.arm;
    if (!F.arm) F.dump = false;
    return F.arm ? t("Forward RCS dump: armed") : t("Forward RCS dump: off");
  }
  if (!F.arm) return t("Forward RCS dump: arm it first (ITEM 35)");
  if (!fuelOn(this.s) || this.s.spaceInfinitePropellant) return t("Forward RCS dump: the propellant is without limit here (Settings)");
  F.dump = true;
  return t("Forward RCS dump: its yaw thrusters, both sides at once");
}
function shuttleArm(this: CameraController, side: "left" | "right", on: boolean): string {
  if (fleet.active !== "shuttle") return t("OMS: the Space Shuttle's");
  this.shuttleProp.arm[side] = on;
  return side === "left"
    ? on
      ? t("Left OMS engine: armed")
      : t("Left OMS engine: off")
    : on
      ? t("Right OMS engine: armed")
      : t("Right OMS engine: off");
}
function shuttleValve(this: CameraController, id: string, open: boolean): string {
  if (fleet.active !== "shuttle") return t("Valves: the Space Shuttle's");
  if (!VALVES.includes(id)) return t("No such valve");
  const V = this.shuttleProp.valves;
  V[id] = open ? 1 : 0;
  // (at its flight place again: nothing to keep)
  if (valveOpen({}, id) === open) delete V[id];
  return open ? t("Valve open") : t("Valve shut");
}

/** A button of the orbital autopilot (panels C3 and A6). */
function shuttleDap(this: CameraController, b: DapButton): string {
  if (fleet.active !== "shuttle") return t("Orbital autopilot: the Space Shuttle's");
  const A = this.shuttleProp.dap;
  const P = this.pilot;
  const free = () => {
    if (P.auto !== "none") P.setAuto("none");
    P.hold = "none";
    this.shuttleProp.spin = [0, 0, 0];
  };
  const [axis, how] = b.split("-") as [string, string | undefined];
  if (how) {
    const i = ["pitch", "yaw", "roll"].indexOf(axis);
    if (i >= 0) A.rot[i] = how as "disc";
    else A.trans[["x", "y", "z"].indexOf(axis)] = how as "norm";
    return how === "pulse" ? t("One pulse a push of the stick") : t("As long as the stick is held");
  }
  switch (b) {
    case "auto":
      if (P.hold === "none" && P.auto === "none") P.setHold("prograde");
      return t("Attitude: automatic — the hold points it");
    case "inrtl":
      free();
      P.sas = true;
      A.lvlh = false;
      return t("Attitude held on the stars");
    case "lvlh":
      free();
      P.sas = true;
      A.lvlh = true;
      return t("Attitude held on the horizon");
    case "free":
      free();
      P.sas = false;
      A.lvlh = false;
      return t("Free drift: no thruster holds it");
    case "a":
    case "b":
      A.set = b === "a" ? "A" : "B";
      return b === "a" ? t("Autopilot A: 2°/s") : t("Autopilot B: 0.5°/s");
    case "pri":
    case "alt":
    case "vern":
      A.jets = b;
      return { pri: t("Turns: the primary thrusters"), alt: t("Turns: the tail's primaries alone"), vern: t("Turns: the verniers") }[b];
    case "normz":
      A.z = "norm";
      return t("Translation: normal");
    case "lowz":
    case "highz": {
      const z = b === "lowz" ? "low" : "high";
      A.z = A.z === z ? "norm" : z;
      return A.z === "low"
        ? t("Low Z: nothing fired upwards")
        : A.z === "high"
          ? t("High Z: all nine upward thrusters")
          : t("Translation: normal");
    }
  }
  return "";
}

function shuttleDapMode(this: CameraController): "auto" | "inrtl" | "lvlh" | "free" {
  const P = this.pilot;
  if (P.auto !== "none" || P.hold !== "none") return "auto";
  return !P.sas ? "free" : this.shuttleProp.dap.lvlh ? "lvlh" : "inrtl";
}
function shuttleNoYaw(this: CameraController, off: boolean): string {
  if (fleet.active !== "shuttle") return t("Valves: the Space Shuttle's");
  this.shuttleProp.noYaw = off;
  return off ? t("Entry: yaw jets off — the rudder alone, under Mach 3.5") : t("Entry: yaw jets on");
}

/** The propulsion's figures: the tanks, what is set, what fires. */
function shuttlePropInfo(this: CameraController) {
  if (fleet.active !== "shuttle") return null;
  const P = this.shuttleProp;
  const T = fleet.shuttle;
  const g = dvLeft(T, P.engines, fleet.massProps().mass);
  return {
    kg: { ...T.kg },
    share: Object.fromEntries(TANKS.map((k) => [k, T.kg[k] / LOADS[k]])) as Record<TankId, number>,
    dv: g.dv,
    engines: P.engines,
    arm: { ...P.arm },
    thrust: P.burn?.thrust ?? 0,
    dap: structuredClone(P.dap),
    mode: this.shuttleDapMode(),
    noYaw: P.noYaw,
    valves: { ...P.valves },
    firing: RCS.filter((_, i) => P.levels[2 + i]! > 0.001).map((j) => j.id),
    oms: [P.levels[0]!, P.levels[1]!] as [number, number],
  };
}

export function installShuttleProp(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    shuttlePropBegin,
    shuttlePropInput,
    shuttlePropEnd,
    shuttleReal,
    tankNow,
    shuttleEngines,
    shuttleFwd,
    shuttleArm,
    shuttleValve,
    shuttleDap,
    shuttleDapMode,
    shuttleNoYaw,
    shuttlePropInfo,
  });
}
