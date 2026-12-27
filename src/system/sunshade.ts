// The Sun's light left at a place in space by the Earth before it: the share of its disc not hidden (1: none hidden; 0: in the shadow).
// For the probes (JWST, SOHO), lit by their own renderers — SOHO's parking orbit crosses the Earth's night before it leaves.
// (The Earth a sphere of its mean radius: its air's red ring, ~1/10 000 of the Sun's light, left out.)

import type { Vec3 } from "../physics";
import { len, sub } from "../math/vec3";
import { solarBody, solarState } from "./solar";

/** The share of a disc of angular radius `a` left by one of radius `b`, their centres `d` apart (all in radians, small or not). */
export function discLeft(a: number, b: number, d: number): number {
  if (d + a <= b) return 0;
  if (d >= a + b) return 1;
  // (the small one within the large: the arcs' angles clamped give it too)
  const x = (d * d + a * a - b * b) / (2 * Math.max(d, 1e-15));
  const y = Math.sqrt(Math.max(0, a * a - x * x));
  const over = a * a * Math.acos(Math.min(1, Math.max(-1, x / a))) + b * b * Math.acos(Math.min(1, Math.max(-1, (d - x) / b))) - d * y;
  return 1 - over / (Math.PI * a * a);
}

/** The Sun's share at a place X [M, home frame] at a scene time. */
export function sunLeft(X: Vec3, t: number): number {
  const S = sub(solarState("sun", t).pos, X);
  const E = sub(solarState("earth", t).pos, X);
  const dS = len(S);
  const dE = len(E);
  if (dE >= dS) return 1;
  const cos = (S[0] * E[0] + S[1] * E[1] + S[2] * E[2]) / (dS * dE);
  const a = Math.asin(Math.min(1, solarBody("sun")!.radius / dS));
  const b = Math.asin(Math.min(1, solarBody("earth")!.radius / dE));
  return discLeft(a, b, Math.acos(Math.min(1, Math.max(-1, cos))));
}
