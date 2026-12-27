// The Space Shuttle flown (docs/PLAN-NAVETTE-HELICOPTERES.md, N2): its surfaces and its drag chute each frame (src/shuttle/flight.ts), given
// to its aerodynamics; its own commands — the payload bay doors, the chute — with why each is refused, the same for the wheel, the
// keyboard, __bh and TARS.

import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { t } from "../i18n";
import { CHUTE } from "../shuttle/flight";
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
  }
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
  Object.assign(C.prototype, { shuttleStep, shuttleBaySet, shuttleChuteToggle });
}
