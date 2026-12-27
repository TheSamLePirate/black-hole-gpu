// The Space Shuttle flown (docs/PLAN-NAVETTE-HELICOPTERES.md, N2): its surfaces and its drag chute each frame (src/shuttle/flight.ts), given
// to its aerodynamics; its own commands — the payload bay doors, the chute — with why each is refused, the same for the wheel, the
// keyboard, __bh and TARS.

import type { CameraController } from "../controls";
import { frameNow } from "../frameclock";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import type { PilotInput } from "../pilot";
import { CHUTE, type ShuttleFlight } from "../shuttle/flight";
import { at } from "../shuttle/systems";
import { bayHeld } from "./arm";
import { bailWatch } from "./bailout";

type Vec3 = [number, number, number];

declare module "../controls" {
  interface CameraController {
    shuttleStep(dt: number, onWheels: boolean): void;
    /** the payload bay doors asked open or shut (toggled without `open`): what is said */
    shuttleBaySet(open?: boolean): string;
    /** the drag chute fired, or let go once out: what is said */
    shuttleChuteToggle(): string;
    shuttleHands: typeof shuttleHands;
    shuttleThrottle: typeof shuttleThrottle;
    shuttleFlap: typeof shuttleFlap;
    shuttleLever: typeof shuttleLever;
  }
}
/** Where « SPD BK/THROT »'s lever stands 0…1: by hand, where it was put; else where the computers would have it. */
function shuttleLever(this: CameraController): number {
  const F = this.shuttle;
  if (F.byHand) return F.lever;
  const A = this.ascent;
  if (A && A.cut === null) return Math.min(Math.max((A.power - HAND.least) / (HAND.most - HAND.least), 0), 1);
  return 1 - Math.min(Math.max(this.airBrake, 0), 1);
}

/** its main engines' least power by hand, their usual one [%] */
export const HAND = { least: 67, most: 104.5 } as const;
/** the power its lever asks [%]; null: the computers' own */
export const handPower = (F: Pick<ShuttleFlight, "byHand" | "lever">, most: number = HAND.most): number | null =>
  F.byHand ? HAND.least + F.lever * (most - HAND.least) : null;

/** Its hand controllers without power (panels F7, F8, A6), or without the computers that read them: nothing of the stick. */
function shuttleHands(this: CameraController, inp: PilotInput) {
  if (this.orbiter.effects.stick || this.arm.hands || !(inp.pitch || inp.yaw || inp.roll || inp.tx || inp.ty || inp.tz)) return;
  inp.pitch = inp.yaw = inp.roll = inp.tx = inp.ty = inp.tz = 0;
  const now = frameNow();
  if (now - this.shuttle.toldHands < 20_000) return;
  this.shuttle.toldHands = now;
  if (this.orbiter.effects.fly) this.onPilotMessage?.(t("Hand controllers: no power — FLT CNTLR PWR, panels F7, F8 or A6"));
}

/** « SPD BK/THROT » taken by hand (`lever` 0…1: the climb's power from its least to its most, or the speed brake from full out to in),
 *  or given back to the computers (null). What to say. */
function shuttleThrottle(this: CameraController, lever: number | null): string {
  if (fleet.active !== "shuttle") return t("Speed brake and throttle by hand: the Space Shuttle's");
  const F = this.shuttle;
  const climbs = !!this.ascent && this.ascent.cut === null;
  if (lever === null) {
    F.byHand = false;
    return climbs ? t("Throttle: the computers'") : t("Speed brake: the computers'");
  }
  F.byHand = true;
  F.lever = Math.min(Math.max(Number.isFinite(lever) ? lever : 1, 0), 1);
  if (climbs) return tf("Throttle by hand: {0} %", Math.round(handPower(F)!));
  this.airBrake = 1 - F.lever;
  return tf("Speed brake by hand: {0} %", Math.round(100 * (1 - F.lever)));
}

/** The body flap moved by hand (1 up, −1 down, 0 held where it is), or given back to its schedule (null). What to say. */
function shuttleFlap(this: CameraController, way: -1 | 0 | 1 | null): string {
  if (fleet.active !== "shuttle") return t("Body flap: the Space Shuttle's");
  const F = this.shuttle;
  F.flapSwitch = way ?? 0;
  if (way === null) F.flapHand = null;
  else F.flapHand ??= F.flap ?? 0;
  return way === null
    ? t("Body flap: the computers'")
    : way > 0
      ? t("Body flap by hand: up")
      : way < 0
        ? t("Body flap by hand: down")
        : t("Body flap by hand");
}

/** The dynamic pressure past which the doors stay shut, and shut themselves [Pa]: the air of 100 km at orbital speed. */
const BAY_Q = 5;

/** Its mains on the ground, its gear down. */
const mainsDown = (c: CameraController) => !!c.rolling && c.gearExt >= 1 && (c.gearLast?.contact ?? 0) >= 2;

/** The surfaces and the chute this frame: the chute fires by itself on the wheels under 195 kt; the speed brake where its actuator is. */
function shuttleStep(this: CameraController, dt: number, onWheels: boolean) {
  const LA = this.airFlight.last;
  const cfg = this.airFlight.cfg;
  const contact = onWheels ? (this.gearLast?.contact ?? 0) : 0;
  const mains = contact >= 2 && this.gearExt >= 1;
  const speed = LA?.speed ?? 0;
  bailWatch(this);
  // (away from the aft station, its sense is the eye's again)
  if (this.s.shipMount !== "cabin") this.orbiter.sense = null;
  if (this.shuttleBay && (LA?.out.q ?? 0) > BAY_Q) {
    this.shuttleBay = false;
    this.onPilotMessage?.(t("Payload bay doors: closing — the air is here"));
  }
  if (mains && speed < CHUTE.vAuto && this.pilot.throttle <= 0 && this.shuttle.deploy(mains, speed)) this.onPilotMessage?.(t("Drag chute"));
  const out = this.shuttle.step({
    dt,
    brake: cfg.brake ?? 0,
    v: LA ? (LA.u.map((x) => x * LA.speed) as Vec3) : undefined,
    air: LA?.air,
    gear: !!cfg.gear,
    mains,
    three: contact >= 3,
    speed,
    // (the speed brake and the body flap by their hydraulics: slower on one system, held without any)
    hydraulics: [0, 0.5, 1, 1][this.orbiter.effects.hyd],
  });
  cfg.brake = out.brake;
  cfg.shuttle = fleet.stack && this.ascent ? { ...out.shuttle, stack: true } : out.shuttle;
}

function shuttleBaySet(this: CameraController, open = !this.shuttleBay): string {
  if (fleet.active !== "shuttle") return t("Payload bay: the Space Shuttle's");
  if (open && ((this.airFlight.last?.out.q ?? 0) > BAY_Q || this.landed || this.rolling)) return t("Payload bay doors: in orbit only");
  // (its docking ring is between them)
  if (!open && fleet.links.some((l) => l.a === "shuttle" || l.b === "shuttle")) return t("Payload bay doors: docked — undock first");
  const held = open ? null : bayHeld(this);
  if (held) return held;
  if (open !== this.shuttleBay) {
    const no = this.orbiterBay(open);
    if (no) return no;
  }
  this.shuttleBay = open;
  return open ? t("Payload bay doors: opening") : t("Payload bay doors: closing");
}

function shuttleChuteToggle(this: CameraController): string {
  if (fleet.active !== "shuttle") return t("Drag chute: the Space Shuttle's");
  if (this.shuttle.jettison()) return t("Drag chute let go");
  if (this.shuttle.chute === "gone") return t("Drag chute: already used");
  const speed = this.airFlight.last?.speed ?? 0;
  if ([1, 2].every((k) => !at(this.orbiter.state, `circuit-breakers/drag-chute-sys${k}`)))
    return t("Drag chute: its two breakers are open");
  if (this.shuttle.deploy(mainsDown(this), speed)) return t("Drag chute");
  if (!mainsDown(this)) return t("Drag chute: on the main wheels only");
  return speed > CHUTE.vMax ? t("Drag chute: too fast, under 230 kt") : t("Drag chute: too slow to open");
}

export function installShuttle(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { shuttleStep, shuttleBaySet, shuttleChuteToggle, shuttleHands, shuttleThrottle, shuttleFlap, shuttleLever });
}
