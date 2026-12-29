// The integration in the vacuum of our universe, shared by those who fly it — the flight (controller/motion.ts), the fleet's craft
// (our-coast.ts), the map's paths and the plans (our-predict.ts) —: the step's law, and the long step of a cruise.
import type { Vec3 } from "../physics";
import { add, dot, sub } from "../math/vec3";
import { M_SECONDS, mouthAccel, solarState, sunAccel } from "./solar";

/** Yoshida's fourth-order weights for a composition of velocity-Verlet steps (sum 1). */
const Y1 = 1 / (2 - Math.cbrt(2));
export const YOSHIDA = [Y1, 1 - 2 * Y1, Y1];

/**
 * A step a fraction s of the fall time tDyn, symmetrised in time (audit P6: a step chosen at its start
 * alone breaks the composition's symplecticity — an eccentric orbit's energy drifted 2e-5 over 200 turns):
 * the mean of the fall times at the step's two ends, the end's from the rate it changes at (tDot) — the
 * drift 1e-9, for no more pulls.
 */
export const symmetricStep = (s: number, tDyn: number, tDot: number) => (s * tDyn) / Math.max(1 - 0.5 * s * tDot, 0.5);

const PASS = 2.5;
const PULLS = 1e-4;
/**
 * A body passed at v at a distance r pulls for a time about r/v: its share of the fall time (2.5: a parabola's own fall time is
 * shorter — nothing bound is stepped finer), for the bodies whose pull counts (over 10⁻⁴ of the strongest, `most`). Leaving the Earth's
 * sphere for Saturn, the Sun's fall time alone gave steps of 1.2 days, 540 000 km: the Earth's last pull was missed by m/s, tens of
 * millions of km at Saturn, at random from one trial of an aim to the next (29 Dec 2026). `g`: the shortest time yet and its rate,
 * shortened in place; `d`: from the craft to the body, `w`: its velocity from the body's.
 */
export function shortenForPass(g: { tDyn: number; tDot: number }, mass: number, d: Vec3, w: Vec3, r: number, most: number): void {
  if (mass / (r * r) <= PULLS * most) return;
  const v = Math.hypot(w[0], w[1], w[2]);
  if (PASS * r >= g.tDyn * v) return;
  g.tDyn = (PASS * r) / v;
  g.tDot = (-PASS * dot(d, w)) / (r * v);
}
/** The strongest pull at X among bodies [1/M]. */
export function strongestPull(bodies: readonly { id: string; mass: number }[], X: Vec3, t: number): number {
  let most = 0;
  for (const b of bodies) {
    const P = solarState(b.id, t).pos;
    most = Math.max(most, b.mass / ((P[0] - X[0]) ** 2 + (P[1] - X[1]) ** 2 + (P[2] - X[2]) ** 2));
  }
  return most;
}

/** The steps past which a coast is integrated about the Sun [M]: 0.05 day. The frame's own acceleration follows Saturn's centre,
 *  shaken by its moons (Titan: 1.3 m/s in 16 days, the inner ones in 1 to 5): steps of days sampled it at random — the same noise. */
export const CRUISE_STEP = (0.05 * 86400) / M_SECONDS;
/** A step of a cruise, from t to tn: Yoshida's composition about the Sun, back in the frame at its end. `a0`: the acceleration at the
 *  start, `acc`: that at a place and time — in the frame both, its own acceleration taken off, as the short steps have them. */
export function cruiseStep(
  X: Vec3,
  V: Vec3,
  t: number,
  tn: number,
  a0: Vec3,
  acc: (X: Vec3, V: Vec3, t: number) => Vec3,
): { X: Vec3; V: Vec3 } {
  const S = solarState("sun", t);
  let x = sub(X, S.pos),
    v = sub(V, S.vel),
    a = a0,
    Q = S;
  const dt = tn - t;
  // (the frame's acceleration given back, the Sun's taken)
  const about = () => add(add(a, mouthAccel(t)), sunAccel(t), -1);
  for (let k = 0; k < 3; k++) {
    const h = YOSHIDA[k]! * dt;
    v = add(v, about(), h / 2);
    x = add(x, v, h);
    // (the last substep lands on the step's end exactly: the weights' sum is 1 only to rounding)
    t = k === 2 ? tn : t + h;
    Q = solarState("sun", t);
    a = acc(add(x, Q.pos), add(v, Q.vel), t);
    v = add(v, about(), h / 2);
  }
  return { X: add(x, Q.pos), V: add(v, Q.vel) };
}
