// The flight controller's attitude (PLAN-DRONE-SIM-AAA §4.2, DS1): Betaflight's imuComputeRotationMatrix and
// imuUpdateEulerAngles (src/main/flight/imu.c, master e1187fde5), in float32 like the firmware, read from the simulated drone's
// true attitude. Pure.
//
// What is ported, what is not:
//   - the rotation matrix's « up » row (body → earth, earth NWU in the firmware, ENU here: the up row is the same in both)
//     and the Euler angles in decidegrees, as attitude.raw gives them to the PID (Angle, Horizon, Acro Trainer, launch);
//   - the tilt's cosine (getCosTiltAngle: the arming's small angle, the crash flip, the mixer's tilt);
//   - the firmware's estimator itself (Mahony: gyro integrated, the accelerometer's slow correction, its drift and its errors
//     under sustained acceleration) is NOT ported: the attitude is the true one. Its errors belong to the sensors (DS1's
//     sensors, later), declared here so that no one reads this as the firmware's estimate.
// The attitude task runs at 100 Hz in the firmware (tasks.c TASK_ATTITUDE): the flight controller calls this at that rate.

import { acosApprox, atan2Approx, cosApprox, f, PI_F, RAD_F } from "./f32";
import { lrintf } from "./mixer";

/** The attitude as the firmware holds it (attitude.values): decidegrees, integers. */
export interface Attitude {
  /** roll [decidegrees], + right side down */
  roll: number;
  /** pitch [decidegrees], + nose down */
  pitch: number;
  /** heading [decidegrees, 0…3599], clockwise from north */
  yaw: number;
  /** the tilt's cosine (rMat[U][Z]): +1 level, −1 inverted */
  cosTilt: number;
}

const DECI = f(1800 / PI_F);
const HALF_PI = f(f(0.5) * PI_F);

/**
 * Betaflight's attitude from a quaternion body (FLU) → local (ENU), (w, x, y, z). The quaternion is rounded to float32 as the
 * firmware holds it; the earth frame's horizontal axes only change the heading, taken NWU like the firmware (north = +y,
 * west = −x of the local frame).
 */
export function attitudeOf(q: ArrayLike<number>, out: Attitude): Attitude {
  const w = f(q[0]!);
  const x = f(q[1]!);
  const y = f(q[2]!);
  const z = f(q[3]!);
  // imuQuaternionComputeProducts
  const wx = f(w * x);
  const wy = f(w * y);
  const wz = f(w * z);
  const xx = f(x * x);
  const xy = f(x * y);
  const xz = f(x * z);
  const yy = f(y * y);
  const yz = f(y * z);
  const zz = f(z * z);
  // the up row (identical for NWU and ENU)
  const uX = f(2 * f(xz + -wy));
  const uY = f(2 * f(yz - -wx));
  const uZ = f(f(1 - f(2 * xx)) - f(2 * yy));
  // the body's x axis in ENU: east (1 − 2yy − 2zz), north 2(xy + wz); in NWU: north = ENU north, west = −ENU east
  const eX = f(f(1 - f(2 * yy)) - f(2 * zz));
  const nX = f(2 * f(xy - -wz));
  const wX = f(-eX);
  out.roll = lrintf(f(atan2Approx(uY, uZ) * DECI));
  out.pitch = lrintf(f(f(HALF_PI - acosApprox(-uX)) * DECI));
  let yaw = lrintf(f(-atan2Approx(wX, nX) * DECI));
  if (yaw < 0) yaw += 3600;
  out.yaw = yaw;
  out.cosTilt = uZ;
  return out;
}

/** The arming's small angle as the firmware compares it (imu.c smallAngleCosZ = cos_approx(degreesToRadians(small_angle))). */
export function smallAngleCos(deg: number): number {
  return cosApprox(f(Math.trunc(deg) * RAD_F));
}

export function newAttitude(): Attitude {
  return { roll: 0, pitch: 0, yaw: 0, cosTilt: 1 };
}
