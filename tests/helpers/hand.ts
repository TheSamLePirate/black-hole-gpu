// A pilot's hand for a test: an analogue stick that keeps the assisted autopilot's ring on the nose, its top with it.
import type { CameraController } from "../../src/controls";
import { add, cross, dot } from "../../src/math/vec3";

type V3 = [number, number, number];
export const stick = (c: CameraController, pitch: number, roll: number, yaw = 0) => Object.assign(c, { touchInput: { pitch, yaw, roll } });

/** One frame of it (as tests/e2e/assist-entry.e2e.test.ts's); the nose off its ring [rad], null without one. */
export function follow(c: CameraController): number | null {
  const d = c.pilot.director;
  if (!d?.nose) return null;
  const S = c.shipMatrix();
  const Z: V3 = [S[0][2]!, S[1][2]!, S[2][2]!],
    Y: V3 = [S[0][1]!, S[1][1]!, S[2][1]!];
  const ep = Math.atan2(dot(d.nose as V3, Y), dot(d.nose as V3, Z));
  // (the nose aside: the pilot's until the air is felt, its flight computer's then)
  const X: V3 = [S[0][0]!, S[1][0]!, S[2][0]!];
  const ey = (c.airFlight.last?.out.q ?? 0) < 20 || c.ascent ? -Math.atan2(dot(d.nose as V3, X), dot(d.nose as V3, Z)) : 0;
  let er = 0;
  if (d.up) {
    const up = add(d.up as V3, Z, -dot(d.up as V3, Z)) as V3;
    er = Math.atan2(dot(cross(Y, up) as V3, Z), dot(Y, up));
  }
  const k = (x: number) => Math.min(Math.max(x, -1), 1);
  // (its thrusters alone, in thin air: started gently, stopped early)
  const thin = (c.airFlight.last?.out.q ?? 0) < 3e3 && !c.ascentPush;
  const soft = (x: number) => (thin ? Math.sign(x) * Math.min(1, Math.sqrt(1.5 * Math.abs(x))) * Math.min(1, 6 * Math.abs(x)) : k(4 * x));
  stick(c, soft(ep), k(-3 * er), soft(ey));
  return Math.acos(Math.min(dot(d.nose as V3, Z), 1));
}
