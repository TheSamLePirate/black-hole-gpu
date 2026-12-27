import type { Props } from "../a320/rig";
import { H145_MAIN } from "./h145";

// The H145 as ship.ts draws it (docs/PLAN-NAVETTE-HELICOPTERES.md, H1): its rig's properties (assets/h145/h145.bin — scripts/build-h145.py —,
// evaluated by src/a320/rig.ts) from its flight's state — each blade where the disc's cone and tilt put it at its place of the turn, its
// pitch by the controls there, the swashplate, the Fenestron, the doors —, and the blur of a rotor turning faster than an image can hold.
// Pure.

export interface HeliPose {
  props: Props;
  /** the turns [rad]: the rotor's, the fan's */
  spins: Props;
  /** the way a blade turns while an image is taken [rad]: the main rotor's, the fan's (0: drawn still) */
  smear: [number, number];
}
export interface HeliPoseIn {
  /** the rotor's place in its turn, the fan's [rad]; their speeds [rad/s] */
  turn: number;
  fan: number;
  omega: number;
  fanOmega: number;
  /** the disc's cone and tilt (rotor.ts RotorState) [rad] */
  b0: number;
  bx: number;
  by: number;
  /** the blades' pitch [rad]: collective, cyclic (rotor.ts RotorIn) */
  collective: number;
  fore: number;
  left: number;
  /** the pedals −1 … 1; the doors 0 … 1: front, sliding, rear — left, right —; the landing light turned out 0 … 1 */
  pedal: number;
  doors?: readonly number[];
  landing?: number;
}

const DEG = 180 / Math.PI;
/** how long an image takes its light [s]: half of a sixtieth */
export const EXPOSURE = 1 / 120;
/** past this smear [rad] the blades are drawn as their blur */
const BLURRED = 0.07;
/** a blade's droop, the rotor stopped [rad]: held by its root alone; and the pitch of a stopped rotor's */
export const DROOP = -0.035;
const DOORS = ["frontL", "frontR", "slideL", "slideR", "rearL", "rearR"] as const;
const BLADES = H145_MAIN.blades;

/** `slow`: the images' own time against the flight's (a film's, a pause: 0 — nothing blurs) */
export function heliPose(i: HeliPoseIn, slow = 1): HeliPose {
  const smear = Math.abs(i.omega) * EXPOSURE * slow;
  const fan = Math.abs(i.fanOmega) * EXPOSURE * slow;
  // (the turn's pull holds the blades out: at a tenth of its speed they still hang)
  const lift = Math.min(1, (i.omega / (0.35 * H145_MAIN.omega)) ** 2);
  const props: Props = {
    "h145/disc": smear > BLURRED ? 1 : 0,
    "h145/fan-disc": fan > 0.12 ? 1 : 0,
    // (about the axis to the right: + raises the nose's side; about the axis aft: + raises the left's)
    "h145/tilt-fore": i.bx * DEG,
    "h145/tilt-left": i.by * DEG,
    "h145/swash-fore": -i.fore * DEG,
    "h145/swash-left": -i.left * DEG,
    "h145/swash-up": (i.collective - 0.15) * 0.12,
    "h145/pedal": i.pedal,
    "h145/landing-light": i.landing ?? 0,
  };
  for (let k = 0; k < BLADES; k++) {
    const psi = i.turn + (2 * Math.PI * k) / BLADES;
    const c = Math.cos(psi),
      s = Math.sin(psi);
    const flap = (i.b0 + i.bx * c + i.by * s) * lift + DROOP * (1 - lift);
    props[`h145/flap-${k}`] = flap * DEG;
    props[`h145/pitch-${k}`] = (i.collective + i.fore * s - i.left * c) * DEG;
  }
  DOORS.forEach((d, k) => {
    props[`h145/door-${d}`] = i.doors?.[k] ?? 0;
  });
  return { props, spins: { "h145/rotor": i.turn, "h145/fan": i.fan }, smear: [smear > BLURRED ? smear : 0, fan > 0.12 ? fan : 0] };
}
/** On the ground, everything stopped and shut */
export const restHeli = (): HeliPose =>
  heliPose({ turn: 0.3, fan: 0, omega: 0, fanOmega: 0, b0: 0, bx: 0, by: 0, collective: 0.03, fore: 0, left: 0, pedal: 0 });
