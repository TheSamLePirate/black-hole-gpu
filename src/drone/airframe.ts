// The flown drone's airframe (PLAN-DRONE-SIM-AAA §4.1, §6, DS0): everything the physics needs to know about one drone — mass,
// inertias, the rotors' layout and spin, the motor, the prop, the pack, the drags, the FPV camera — and the presets of the four
// families (DS-S1). Every preset's number is sourced (docs/analyse-drone-sim/CONSTANTES-5POUCES-2026-12-10.md, and later the
// other families'); a number without a source is written « à établir » in the plan, never invented here (§6). No brand names
// (§11.2 Q5). Pure.
//
// The rotors follow Betaflight's QUADX numbering, seen from above: 1 rear right, 2 front right, 3 rear left, 4 front left, so
// the mixer (DS1) indexes them as the firmware does; `dir` +1 spins counter-clockwise seen from above (ω along +z).

import type { DragAreas } from "./aero";
import type { BatterySpec } from "./battery";
import type { MotorSpec } from "./motor";
import type { PropSpec } from "./prop";
import type { ImuSpec } from "./sensors";

export type AirframeFamily = "fpv5" | "whoop" | "longrange" | "photo";

/** One rotor: its hub in the body frame FLU [m] and its spin. */
export interface RotorSpec {
  x: number;
  y: number;
  z: number;
  /** +1 counter-clockwise seen from above (ω along +z), −1 clockwise */
  dir: 1 | -1;
}

/** The FPV camera (DS-S6: a clean picture, tilted, its field set). */
export interface CameraSpec {
  /** up-tilt [°] */
  tiltDeg: number;
  /** horizontal field [°] */
  fovDeg: number;
}

export interface Airframe {
  id: string;
  family: AirframeFamily;
  /** all-up mass, pack included [kg] */
  mass: number;
  /** principal moments of inertia [kg·m²] (Ixx roll, Iyy pitch, Izz yaw) */
  inertia: readonly [number, number, number];
  rotors: readonly RotorSpec[];
  motor: MotorSpec;
  prop: PropSpec;
  battery: BatterySpec;
  /** the body's drag areas Cd·A [m²]: forward, side, top */
  dragAreas: DragAreas;
  /** the rotors' linear drag k [N per (rad/s · m/s)] (aero.ts) */
  rotorDrag: number;
  /** the electronics' own current (flight controller, video transmitter, camera) [A] */
  auxCurrent: number;
  camera: CameraSpec;
  /** the collision sphere's radius [m] (DS4) */
  radius: number;
  /** how far the frame's underside sits below the centre of mass [m]: the contact points' depth (flight.ts) */
  frameBelow: number;
  /** its flight controller's gyro chip and the frame's vibration (sensors.ts) */
  imu: ImuSpec;
  /** where each number comes from: a key per field, the source's row in the constants' annex */
  sources: Readonly<Record<string, string>>;
}

/**
 * The four rotors of an X quad, Betaflight's order (1 RR, 2 FR, 3 RL, 4 FL), from the motor-to-motor diagonal [m] (the frame's
 * « size », e.g. 0.22 for a 220 mm 5″) and the rotors' height above the centre of mass [m]. Spins: Betaflight's default
 * (props in): 1 CW, 2 CCW, 3 CCW, 4 CW seen from above.
 */
export function quadX(diagonal: number, height = 0, stretch = 1): RotorSpec[] {
  const a = diagonal / 2 / Math.SQRT2;
  const fx = a * stretch;
  return [
    { x: -fx, y: -a, z: height, dir: -1 },
    { x: fx, y: -a, z: height, dir: 1 },
    { x: -fx, y: a, z: height, dir: 1 },
    { x: fx, y: a, z: height, dir: -1 },
  ];
}

/** (DS8) Whether its family flies with a satellite receiver: the long range (its OSD's way home) and the photo drones (their
 *  place held) — a 5″ freestyle and a whoop fly without (Betaflight's OSD shows the way home only with a GPS fix). */
export function hasGps(af: Pick<Airframe, "family">): boolean {
  return af.family === "longrange" || af.family === "photo";
}

/** (DS13) Whether its flight controller carries a barometer — Betaflight's altitude for ALT HOLD: a 5″'s, a cinewhoop's, a 7″'s
 *  and the photo drones' boards do; a tiny whoop's all-in-one 1S board (under 50 g) does not. */
export function hasBaro(af: Pick<Airframe, "family" | "mass">): boolean {
  return af.family !== "whoop" || af.mass > 0.05;
}

const finitePos = (v: number) => Number.isFinite(v) && v > 0;

/** The reasons an airframe cannot fly (empty: it can). Guards the player's own airframes (DS6) and the presets' tests. */
export function airframeProblems(af: Airframe): string[] {
  const bad: string[] = [];
  if (!finitePos(af.mass)) bad.push("mass");
  af.inertia.forEach((v, i) => !finitePos(v) && bad.push(`inertia[${i}]`));
  const [ixx, iyy, izz] = af.inertia;
  if (ixx + iyy < izz || iyy + izz < ixx || izz + ixx < iyy) bad.push("inertia (triangle inequality)");
  if (af.rotors.length !== 4) bad.push("rotors (4)");
  let spin = 0;
  for (const r of af.rotors) {
    if (![r.x, r.y, r.z].every(Number.isFinite)) bad.push("rotor position");
    spin += r.dir;
  }
  if (spin !== 0) bad.push("rotor spins (half each way)");
  const m = af.motor;
  for (const k of ["kv", "rm", "jRotor"] as const) if (!finitePos(m[k])) bad.push(`motor.${k}`);
  if (!(m.i0 >= 0) || !(m.iMax >= 0) || !(m.accelMax >= 0) || !(m.decelMax >= 0)) bad.push("motor.i0/iMax/accel");
  if (!finitePos(af.prop.diameter) || !(af.prop.ct[0] > 0) || !(af.prop.cp[0] > 0)) bad.push("prop");
  const b = af.battery;
  if (!(Number.isInteger(b.cells) && b.cells >= 1) || !finitePos(b.capacityAh) || !(b.r0 >= 0) || !(b.r1 >= 0) || !(b.c1 >= 0))
    bad.push("battery");
  if (b.ocv.length < 2 || b.ocv.some((v, i) => !finitePos(v) || (i > 0 && v < b.ocv[i - 1]!))) bad.push("battery.ocv (rising)");
  if (af.dragAreas.some((v) => !(v >= 0)) || !(af.rotorDrag >= 0) || !(af.auxCurrent >= 0)) bad.push("drag/aux");
  if (!finitePos(af.radius)) bad.push("radius");
  if (!finitePos(af.frameBelow)) bad.push("frameBelow");
  return bad;
}
