// The flown drone's attitude as Betaflight's flight controller reads it (drone/fc/imu.ts: imu.c imuComputeRotationMatrix and
// imuUpdateEulerAngles, float32, from the true attitude; PLAN-DRONE-SIM-AAA DS1). Its signs are the PID's: roll + right side
// down, pitch + nose down, heading clockwise from north; decidegrees within the fast trigonometry's error of the exact angles.
import { describe, expect, test } from "bun:test";
import { attitudeOf, newAttitude, smallAngleCos } from "../src/drone/fc/imu";

/** body → ENU quaternion of a rotation by `deg` about the unit axis (x, y, z) */
const rot = (deg: number, x: number, y: number, z: number) => {
  const h = (deg * Math.PI) / 360;
  return [Math.cos(h), x * Math.sin(h), y * Math.sin(h), z * Math.sin(h)];
};
/** q1 ⊗ q2 */
const mul = (a: number[], b: number[]) => [
  a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]! - a[3]! * b[3]!,
  a[0]! * b[1]! + a[1]! * b[0]! + a[2]! * b[3]! - a[3]! * b[2]!,
  a[0]! * b[2]! - a[1]! * b[3]! + a[2]! * b[0]! + a[3]! * b[1]!,
  a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]! + a[3]! * b[0]!,
];

describe("the flight controller's attitude", () => {
  test("level, facing north (the body's x along +y of ENU): zero roll and pitch, heading 0", () => {
    const a = attitudeOf(rot(90, 0, 0, 1), newAttitude());
    expect(a).toEqual({ roll: 0, pitch: 0, yaw: 0, cosTilt: 1 });
  });

  test("the signs: right side down +roll, nose down +pitch, nose east 90°", () => {
    // a rotation about the body's +x (forward) lifts the left side: right side down
    expect(attitudeOf(rot(20, 1, 0, 0), newAttitude()).roll).toBeCloseTo(200, -1);
    // about the body's +y (left): the nose goes down
    expect(attitudeOf(rot(15, 0, 1, 0), newAttitude()).pitch).toBeCloseTo(150, -1);
    // identity: the body's x along ENU's east
    expect(attitudeOf([1, 0, 0, 0], newAttitude()).yaw).toBe(900);
    // facing west
    expect(attitudeOf(rot(180, 0, 0, 1), newAttitude()).yaw).toBe(2700);
  });

  test("decidegrees within the firmware's fast trigonometry of the exact Euler angles", () => {
    let worst = 0;
    for (let i = 0; i < 2000; i++) {
      const r = ((i * 37) % 340) - 170;
      const p = ((i * 53) % 170) - 85;
      const y = (i * 71) % 360;
      // ZYX: heading about up, then pitch about the body's y, then roll about its x
      const q = mul(mul(rot(90 - y, 0, 0, 1), rot(p, 0, 1, 0)), rot(r, 1, 0, 0));
      const a = attitudeOf(q, newAttitude());
      worst = Math.max(worst, Math.abs(a.roll - r * 10), Math.abs(a.pitch - p * 10));
      const dy = Math.abs(((a.yaw - y * 10 + 5400) % 3600) - 1800);
      worst = Math.max(worst, dy);
      expect(a.cosTilt).toBeCloseTo(Math.cos((r * Math.PI) / 180) * Math.cos((p * Math.PI) / 180), 5);
    }
    expect(worst).toBeLessThanOrEqual(2);
  });

  test("upside down: cosTilt −1; the small angle's cosine as the firmware compares it", () => {
    expect(attitudeOf([0, 1, 0, 0], newAttitude()).cosTilt).toBe(-1);
    expect(smallAngleCos(25)).toBeCloseTo(Math.cos((25 * Math.PI) / 180), 5);
    expect(smallAngleCos(180)).toBeLessThan(-0.99);
  });
});
