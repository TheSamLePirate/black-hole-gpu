// The Space Shuttle's surfaces and drag chute through a flight (docs/PLAN-NAVETTE-HELICOPTERES.md, N2), each at its actuator's rate: the
// speed brake as commanded, the body flap by its schedule (trimming the elevons near neutral through the entry, trailing the hull under
// the speed of sound), the chute deployed on the wheels, reefed, opened, let go. The elevons trim within the aerodynamics
// (src/shuttle/aero.ts), but on their three wheels: down, to press the craft less on its main tyres. Pure.

import type { Air, V3 } from "../aero";
import { type ShuttleConfig, shuttleAt, trimFlap } from "./aero";
import { ShuttleFx } from "./effects";
import { BODY_FLAP, SPEED_BRAKE_S } from "./pose";

/** The drag chute (Shuttle Crew Operations Manual, 2.14): out under 230 kt, asked at 195 kt once the mains are down; its canopy held to
 *  40 % of its diameter for 3.5 s; let go at 60 kt — before the slack lines and the hot nozzles meet. */
export const CHUTE = { vMax: 118, vAuto: 100, vGo: 31, mortar: 0.9, reef: 0.4, reefed: 3.5, open: 1.2 } as const;
export type ChutePhase = "stowed" | "mortar" | "reefed" | "full" | "gone";

/** the elevons on three wheels [deg]: the load relief */
const ROLL_ELEVON = 10;

export interface ShuttleStep {
  dt: number;
  /** the speed brake's command 0…1 */
  brake: number;
  /** the craft's velocity through the air (ship frame) [m/s], that air; none: in the vacuum */
  v?: V3;
  air?: Air;
  gear: boolean;
  /** the wheels on the ground: the mains at least, all three */
  mains: boolean;
  three: boolean;
  /** the speed over the ground [m/s] */
  speed: number;
  /** the actuators' pace 0…1 by the hydraulics (none given: 1) */
  hydraulics?: number;
}

export class ShuttleFlight {
  /** what it shows of the air and the ground (effects.ts), and when it last did [s] */
  readonly fx = new ShuttleFx();
  fxAt: number | null = null;
  /** the runway end it comes down to, held while it is on the ground (controller/shuttlerunway.ts) */
  runway: string | null = null;
  /** the speed brake 0…1, the body flap [rad] (null: not flown yet — it starts where its schedule has it) */
  brake = 0;
  flap: number | null = null;
  chute: ChutePhase = "stowed";
  /** seconds in that phase */
  chuteT = 0;
  /** « SPD BK/THROT » by hand: the lever between the seats' (0 the engines at their least, the speed brake full out … 1) */
  byHand = false;
  lever = 1;
  /** the body flap by hand: where it is asked [rad] (null: its schedule's); its switch (1 UP, −1 DOWN) */
  flapHand: number | null = null;
  flapSwitch: -1 | 0 | 1 = 0;
  /** when its dead hand controllers were last told of [ms] */
  toldHands = Number.NEGATIVE_INFINITY;

  /** Fires the chute's mortar — true when it did: on the wheels, under its speed, not yet used. */
  deploy(mains: boolean, speed: number): boolean {
    if (this.chute !== "stowed" || !mains || speed > CHUTE.vMax || speed < CHUTE.vGo) return false;
    this.chute = "mortar";
    this.chuteT = 0;
    return true;
  }

  /** Lets the chute go (true when it held one). */
  jettison(): boolean {
    if (this.chute === "stowed" || this.chute === "gone") return false;
    this.chute = "gone";
    this.chuteT = 0;
    return true;
  }

  /** How open the canopy is, 0…1 of its diameter's drag. */
  get canopy(): number {
    if (this.chute === "reefed") return CHUTE.reef * Math.min(this.chuteT / 0.6, 1);
    if (this.chute === "full") return CHUTE.reef + (1 - CHUTE.reef) * Math.min(this.chuteT / CHUTE.open, 1);
    return 0;
  }

  /** The chute as it is seen (none: stowed, or fallen out of the way): how open, how far out its lines, how far behind it has been left [m]. */
  get trail(): { open: number; out: number; away: number } | null {
    const T = this.chuteT;
    if (this.chute === "mortar") return { open: 0.08, out: Math.max(T / CHUTE.mortar, 0.05), away: 0 };
    if (this.chute === "reefed") return { open: Math.max(this.canopy, 0.08), out: 1, away: 0 };
    if (this.chute === "full") return { open: this.canopy, out: 1, away: 0 };
    if (this.chute === "gone" && T < 4) return { open: Math.max(1 - T / 1.5, 0.15), out: 1, away: 6 * T + 3 * T * T };
    return null;
  }

  /** The step's configuration for the aerodynamics: the speed brake where its actuator has it, the flap, the canopy, the elevons. */
  step(i: ShuttleStep): { brake: number; shuttle: ShuttleConfig } {
    const pace = i.hydraulics ?? 1;
    const go = (pace * i.dt) / SPEED_BRAKE_S;
    this.brake += Math.min(Math.max(i.brake - this.brake, -go), go);
    const bf = pace * BODY_FLAP.rate * i.dt;
    if (this.flapSwitch) {
      const to = (this.flapHand ?? this.flap ?? 0) + (this.flapSwitch > 0 ? -bf : bf);
      this.flapHand = Math.min(Math.max(to, BODY_FLAP.up), BODY_FLAP.down);
    }
    const want = this.flapHand ?? this.flapWanted(i);
    if (this.flap === null) this.flap = want;
    this.flap += Math.min(Math.max(want - this.flap, -bf), bf);
    this.chuteT += i.dt;
    if (this.chute === "mortar" && this.chuteT >= CHUTE.mortar) this.next("reefed");
    else if (this.chute === "reefed" && this.chuteT >= CHUTE.reefed) this.next("full");
    if (this.canopy > 0 && i.speed < CHUTE.vGo) this.jettison();
    return {
      brake: this.brake,
      shuttle: { bodyFlap: this.flap, chute: this.canopy, elevon: i.three ? ROLL_ELEVON : undefined },
    };
  }

  private next(p: ChutePhase) {
    this.chute = p;
    this.chuteT = 0;
  }

  /** The body flap's schedule [rad]: the elevons' trim near neutral above Mach 1.2, trailing under Mach 0.9. */
  private flapWanted(i: ShuttleStep): number {
    if (!i.v || !i.air || !(i.air.rho > 0) || i.mains) return 0;
    const mach = Math.hypot(...i.v) / i.air.a;
    const k = Math.min(Math.max((mach - 0.9) / 0.3, 0), 1);
    if (k === 0) return 0;
    return k * trimFlap(shuttleAt(i.v, i.air, this.brake));
  }
}
