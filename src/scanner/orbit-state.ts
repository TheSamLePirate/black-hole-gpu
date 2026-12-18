// PLAN-SCANNER-AAA SC6 — the craft's state about its body for the scanner's space mode (scanner/space.ts orbitFigures), read as
// game/status.ts reads it for the HUD. main.ts gives it to the renderer each frame the scan shows.

import type { CameraController } from "../controls";
import { equatorAxes, frameRate } from "../game/place";
import { soiOf } from "../system/our-side";
import { solarBody, solarState } from "../system/solar";
import type { ScanOrbitState, V3 } from "./space";

/**
 * The craft's state about its body, as game/status.ts reads it for the HUD: on our side its position and velocity from the body's
 * (the home frame), μ its mass, its pole of the date, its sphere of influence; on Gargantua's, the planet's frame's (its inertial
 * velocity: w + Ω ẑ × ξ), no sphere drawn. null elsewhere (the hole's side's free fall, the throat).
 */
export function scanOrbitState(
  cam: Pick<CameraController, "local">,
  info: { ref: string | null; X: ArrayLike<number> | null; V: ArrayLike<number> | null } | null,
  t: number,
): ScanOrbitState | null {
  if (info?.ref && info.X && info.V) {
    const b = solarBody(info.ref);
    if (!b) return null;
    const B = solarState(info.ref, t);
    return {
      body: info.ref,
      r: [info.X[0]! - B.pos[0]!, info.X[1]! - B.pos[1]!, info.X[2]! - B.pos[2]!],
      v: [info.V[0]! - B.vel[0]!, info.V[1]! - B.vel[1]!, info.V[2]! - B.vel[2]!],
      mu: b.mass,
      pole: equatorAxes(info.ref, t)[2] as V3,
      soi: soiOf(info.ref, t),
    };
  }
  const loc = cam.local;
  if (!loc) return null;
  const { F, L } = loc;
  const W = frameRate(F);
  return {
    body: F.id,
    r: [L.xi[0], L.xi[1], L.xi[2]],
    v: [L.w[0] - W * L.xi[1], L.w[1] + W * L.xi[0], L.w[2]],
    mu: F.m,
    pole: [0, 0, 1],
    soi: Number.POSITIVE_INFINITY,
  };
}
