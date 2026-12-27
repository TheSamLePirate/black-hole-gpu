// What the Space Shuttle shows of the air and the ground as it lands (docs/PLAN-NAVETTE-HELICOPTERES.md, N17): the trails' sources
// (contrails.ts, drawn by ship.wgsl) of a frame, in the ship's frame — its tyres' smoke as they spin up from nothing to 195 knots, its
// wingtips' vortices in humid air at the flare, what its wheels throw up off a wet runway, the breath of its auxiliary power units by the
// fin's foot, a puff a second each as their fuel valve pulses. Pure but for its own memory of the gear's loads.

import type { FxSource } from "../a320/effects";
import { GEARS } from "../gear";

type V3 = [number, number, number];
/** A frame's figures. */
export interface ShuttleFxIn {
  dt: number;
  /** the lift coefficient, the air's density [kg/m³] and temperature [K], the airspeed [m/s], the relative humidity 0 … 1 */
  cl: number;
  rho: number;
  T: number;
  speed: number;
  humidity: number;
  /** on its wheels; the speed over the ground [m/s], the vertical speed [m/s, up > 0] */
  onGround: boolean;
  gs: number;
  vz: number;
  /** the runway wet 0 … 1 */
  wet: number;
  /** each leg's load [N] — the nose's, the left main's, the right main's —, none in the air */
  legs: readonly number[] | null;
  /** each auxiliary power unit's speed 0 … 1 */
  apus: readonly number[];
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** its wheels on the ground, two a leg: the legs' (gear.ts), the wheels either side of them [m] */
const LEGS = GEARS.shuttle!.legs;
const WHEELS = LEGS.map((l, k) => [-1, 1].map((s): V3 => [l.at[0] + s * (k === 0 ? 0.28 : 0.45), l.at[1] + 0.2, l.at[2]]));
/** the elevons' outer corners */
const TIP: V3 = [11.8, 0.75, -10.9];
/** the units' exhausts, through the fuselage's top either side of the fin's foot (the third by the second) */
const EXHAUST: V3[] = [
  [0.95, 5.85, -11.6],
  [-0.95, 5.85, -11.6],
  [-0.95, 5.85, -12.4],
];
/** a unit's fuel valve opens this often [s], for this share of it */
const PULSE = 1.1,
  OPEN = 0.35;

export class ShuttleFx {
  /** each leg: how long its wheels have been off the ground [s], the smoke left to it [s], how thick */
  private legs = [0, 1, 2].map(() => ({ off: 10, on: 0, left: 0, str: 0 }));
  private clock = 0;

  step(i: ShuttleFxIn): FxSource[] {
    this.clock += i.dt;
    const out: FxSource[] = [];
    // ---- its tyres: from rest to the runway's speed in under a second, four on the mains, then the nose's two, slower
    for (const [k, S] of this.legs.entries()) {
      const down = (i.legs?.[k] ?? 0) > 0;
      // (a skip back on the wheels, still turning: none)
      if (down && S.off > 1.5 && i.gs > 25) {
        S.left = k === 0 ? 0.6 : 1.1;
        S.on = 0;
        S.str = smooth(25, 75, i.gs) * (0.8 + 0.2 * smooth(0.3, 2.5, -i.vz)) * (k === 0 ? 0.6 : 1);
      }
      S.off = down ? 0 : S.off + i.dt;
      if (S.left <= 0) continue;
      // (thin at both ends: at a hundred metres a second a puff begun whole is a slab)
      S.on += i.dt;
      const str = S.str * smooth(0, 0.25, S.on) * smooth(0, 0.5, S.left);
      for (const [w, q] of WHEELS[k]!.entries()) out.push({ key: `sts-s${k}${w}`, q, kind: 8, str });
      S.left -= i.dt;
    }
    // ---- its tips' vortices: heavy, slow, its nose high in the sea's air
    if (!i.onGround) {
      const v =
        smooth(0.32, 0.6, i.cl) * smooth(50, 80, i.speed) * smooth(0.55, 0.85, i.humidity) * smooth(0.6, 1, i.rho) * smooth(262, 272, i.T);
      if (v > 0.01) for (const sx of [1, -1]) out.push({ key: `sts-t${sx}`, q: [TIP[0] * sx, TIP[1], TIP[2]], kind: 3, str: v });
    }
    // ---- the spray off a wet runway
    if (i.onGround && i.wet > 0.02) {
      const w = smooth(0.02, 0.4, i.wet) * smooth(15, 55, i.gs);
      if (w > 0.01)
        for (let k = 0; k < 3; k++) {
          if ((i.legs?.[k] ?? 0) <= 0) continue;
          const [x, y, z] = LEGS[k]!.at;
          out.push({ key: `sts-w${k}`, q: [x, y + 0.35, z - 1.2], kind: 7, str: w * (k === 0 ? 0.6 : 1) });
        }
    }
    // ---- the units' breath: hydrazine's ammonia and steam, white where the air is thick; seen standing, torn away at speed
    const air = i.onGround ? smooth(0.25, 0.9, i.rho) * smooth(30, 8, i.gs) : 0;
    for (const [k, q] of EXHAUST.entries()) {
      const n = i.apus[k] ?? 0;
      if (n < 0.5 || air <= 0) continue;
      const u = (this.clock / PULSE + k * 0.37) % 1;
      if (u < OPEN)
        out.push({ key: `sts-a${k}`, q: [q[0], q[1] + 1.6 * (u / OPEN), q[2]], kind: 7, str: 0.3 * air * Math.sin((Math.PI * u) / OPEN) });
    }
    return out;
  }
}
