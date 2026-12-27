// The Space Shuttle's moving parts from the flight (docs/PLAN-NAVETTE-HELICOPTERES.md, N1): the properties FlightGear's animations read
// (assets/shuttle/orbiter.bin, its rig evaluated by src/a320/rig.ts) — the gear and its doors, the elevons, the body flap, the rudder's
// two halves opening as the speed brake, the payload bay doors, the engines' gimbals, the arm, the antenna —, each at its actuator's
// rate. Pure.

import type { Props } from "../a320/rig";

/** The Shuttle as ship.ts draws it: its rig's properties and spins, its drag chute (ShuttleFlight.trail). */
export interface ShuttlePose {
  props: Props;
  spins: Props;
  chute?: { open: number; out: number; away: number } | null;
  /** the payload bay's doors open 0…1 */
  bay?: number;
}
const DOOR = "fdm/jsbsim/systems/mechanical/pb-door-left-animation";
/** How dark its payload bay is, 0 (open) … 1 (shut), by its doors as drawn: the light comes in with the first of their travel. None said:
 *  shut, as at rest. */
export const bayDark = (p?: Pick<ShuttlePose, "props"> | null) => Math.min(Math.max((Number(p?.props[DOOR] ?? 1) - 0.2) / 0.8, 0), 1) ** 6;
/** where the chute's riser leaves the tail's foot (ship frame [m]) */
export const CHUTE_AT = [0, 6.5, -17.7] as const;

/** What the flight gives each frame. */
export interface ShuttleInputs {
  /** seconds since the last frame (real time: the actuators move in it) */
  dt: number;
  /** the elevons' trim [deg, trailing edge down > 0]; the surfaces' commands past it −1…1: the nose up, a roll to the right */
  trim?: number;
  pitch: number;
  roll: number;
  /** the speed brake 0…1, the gear out 0…1 */
  speedBrake: number;
  gear: number;
  /** the body flap [rad, down > 0]; the payload bay doors open 0…1 */
  bodyFlap?: number;
  bayDoors?: number;
  /** where they are, when the flight moves them itself (controller/arm.ts); the arm's joints for its rig */
  bayAt?: number | null;
  arm?: Record<string, number>;
  /** the Ku-band antenna swung out 0…1 */
  antenna?: number;
  /** the air data probes out 0…1: left, right */
  probes?: readonly [number, number];
  /** cut away for good: the arm, the dish */
  gone?: { arm: boolean; ku: boolean };
  /** the docking system's ring asked out, for an approach */
  ring?: boolean;
  groundSpeed: number;
  onGround: boolean;
}

/** The elevons' travel [deg, trailing edge down > 0], their rate [°/s]: 33.5° up, 18° down, 20 °/s (Shuttle Crew Operations Manual, FCS). */
export const ELEVON = { up: -33.5, down: 18, rate: 20 } as const;
/** The body flap's travel [rad] (11.7° up, 22.5° down), its rate [rad/s: 1.3 °/s] */
export const BODY_FLAP = { up: -0.204, down: 0.393, rate: 0.0227 } as const;
/** the speed brake's full travel [s], the payload bay doors' [s] (63 s a side on two motors) */
export const SPEED_BRAKE_S = 8;
export const BAY_DOOR_S = 63;
/** the docking ring's (the real one's five minutes: too slow to be seen) */
export const RING_S = 25;
/** the wheels' radii [m]: nose 0.40, main 0.56 (their models') */
const WHEEL = [0.4, 0.56, 0.56] as const;

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const toward = (x: number, want: number, step: number) => x + clamp(want - x, -step, step);

/** At rest: the gear as asked, the surfaces neutral, the bay shut (FlightGear's 1), its arm, antenna and airlock aboard. */
export function restShuttle(gear = 1, bay = 0): ShuttlePose {
  return {
    props: {
      "fdm/jsbsim/gear/gear-pos-norm": gear,
      [DOOR]: 1 - 0.8 * bay,
      "fdm/jsbsim/systems/mechanical/pb-door-right-animation": 1 - 0.8 * bay,
      "shuttle/arm-fitted": 1,
      "shuttle/ku-fitted": 1,
      "shuttle/airlock-fitted": 1,
    },
    spins: {},
  };
}

export class ShuttlePoser {
  /** the inboard and outboard elevons, left then right [deg]; the body flap [rad]; the speed brake, the bay doors 0…1 */
  elevon: [number, number] = [0, 0];
  bodyFlap = 0;
  brake = 0;
  bay = 0;
  ring = 0;
  private spin = [0, 0, 0];

  step(i: ShuttleInputs): ShuttlePose {
    const e = ELEVON.rate * i.dt;
    // (the elevons: together for the pitch — nose up, trailing edges up —, against each other for the roll — right: the left's down)
    const at = i.trim ?? 0;
    const pitch = at + (i.pitch > 0 ? i.pitch * (ELEVON.up - at) : -i.pitch * (ELEVON.down - at));
    [1, -1].forEach((side, k) => {
      this.elevon[k] = toward(this.elevon[k]!, clamp(pitch + side * i.roll * 10, ELEVON.up, ELEVON.down), e);
    });
    this.bodyFlap = toward(this.bodyFlap, clamp(i.bodyFlap ?? 0, BODY_FLAP.up, BODY_FLAP.down), BODY_FLAP.rate * i.dt);
    this.brake = toward(this.brake, clamp(i.speedBrake, 0, 1), i.dt / SPEED_BRAKE_S);
    this.bay = i.bayAt ?? toward(this.bay, clamp(i.bayDoors ?? 0, 0, 1), i.dt / BAY_DOOR_S);
    this.ring = toward(this.ring, i.ring ? 1 : 0, i.dt / RING_S);
    if (i.onGround) this.spin = this.spin.map((a, k) => (a + (i.groundSpeed * i.dt) / WHEEL[k]!) % (2 * Math.PI));
    const p = restShuttle(i.gear, this.bay);
    p.bay = this.bay;
    Object.assign(p.props, {
      "fdm/jsbsim/fcs/inboard-elevon-left-pos-deg": this.elevon[0],
      "fdm/jsbsim/fcs/outboard-elevon-left-pos-deg": this.elevon[0],
      "fdm/jsbsim/fcs/inboard-elevon-right-pos-deg": this.elevon[1],
      "fdm/jsbsim/fcs/outboard-elevon-right-pos-deg": this.elevon[1],
      "fdm/jsbsim/fcs/bodyflap-pos-rad": this.bodyFlap,
      "fdm/jsbsim/fcs/speedbrake-pos-norm": this.brake,
      "fdm/jsbsim/systems/mechanical/ku-antenna-pos": i.antenna ?? 0,
      "fdm/jsbsim/systems/navigation/air-data-left-pos": i.probes?.[0] ?? 0,
      "fdm/jsbsim/systems/navigation/air-data-right-pos": i.probes?.[1] ?? 0,
      "shuttle/arm-fitted": i.gone?.arm ? 0 : 1,
      "shuttle/ku-fitted": i.gone?.ku ? 0 : 1,
      "shuttle/ods-ring": this.ring,
      ...i.arm,
    });
    this.spin.forEach((a, k) => (p.spins[`gear/gear[${k}]/rollspeed-ms`] = a));
    return p;
  }
}
