// The Shuttle's last kilometre to the station as NASA flew it (docs/PLAN-NAVETTE-HELICOPTERES.md, N12 — Shuttle Crew Operations Manual,
// 6.11, and the « Rendezvous » handbook's proximity operations): up to 183 m (600 ft) under the station, bay to it; there the whole
// orbiter turned over once, nose first, its belly's tiles shown to the crew's cameras (« R-bar pitch maneuver »); a quarter of a turn round
// it, from under to ahead, twice as fast as it circles the Earth (« TORVA »); then down the port's axis to the contact at 3 cm/s. Pure:
// lengths in metres, times in the scene's seconds, in the station's axes (x its way, y starboard, z the Earth), from the port.

export type V3 = [number, number, number];

export const RDV = {
  /** where it stops under the station, where it meets the port's axis ahead of it [m] */
  under: 183,
  ahead: 110,
  /** the turn over [rad/s]: 0.75 °/s, eight minutes */
  flip: (0.75 * Math.PI) / 180,
  /** the way round [rad/s]: twice the orbit's turn */
  round: 2 * 0.001131,
  /** began nearer than this, or already ahead of the port: straight in */
  far: 160,
} as const;

export type RdvPhase = "join" | "flip" | "round" | "axis";
export interface Rdv {
  phase: RdvPhase;
  /** what is turned of the flip [rad] */
  turned: number;
}

/** What the guidance asks: a velocity past the station's own axes [m/s], the nose and the top (the bay's way), their turn [rad/s: the nose
 *  towards the top > 0], the warp it bears. */
export interface RdvAsk {
  v: V3;
  nose: V3;
  top: V3;
  rate: number;
  warp: number;
}

const D = Math.PI / 180;
/** the round's angle [rad]: 0 under the port, π/2 ahead of it */
export const roundAngle = (p: V3) => Math.atan2(p[0], p[2]);
/** its radius at an angle: from 183 m down to 110 */
export function roundRadius(th: number): number {
  const k = Math.min(Math.max(th / (Math.PI / 2), 0), 1);
  return RDV.under + (RDV.ahead - RDV.under) * k * k * (3 - 2 * k);
}

/** Whether it goes by the whole way: begun far enough, not ahead of the port already. */
export function rdvStart(p: V3): Rdv | null {
  const r = Math.hypot(...p);
  const off = Math.hypot(p[1], p[2]);
  return r < RDV.far || (p[0] > 0 && off < 0.25 * p[0]) ? null : { phase: "join", turned: 0 };
}

/** the bay to the station from an angle of the round, the nose the way it goes, then to the sky; `flip`: turned over by as much */
export function rdvAttitude(th: number, flip = 0): { nose: V3; top: V3 } {
  const a = th + flip;
  // (under: the bay up, −z; the nose ahead, +x. Ahead: the bay back, −x; the nose up)
  return { nose: [Math.cos(a), 0, -Math.sin(a)], top: [-Math.sin(a), 0, -Math.cos(a)] };
}

/** The thrusters fire once its velocity is off by as much [m/s], until a third of it is left: a pulse, then it coasts. */
export function pulsing(on: boolean, err: number, band: number): boolean {
  return err > (on ? band / 3 : band);
}
/** that band by the distance: 3 cm/s far from the station, 8 mm/s at the ring */
export const pulseBand = (range: number) => Math.min(Math.max(0.0004 * range, 0.008), 0.03);

const off = (a: V3, b: V3) => Math.acos(Math.min(Math.max(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1), 1));

/** One step: `p` the ring from the port (its bay to the station), `v` its velocity there, `now` its nose and its top. */
export function rdvStep(R: Rdv, p: V3, v: V3, now: { nose: V3; top: V3 }, dt: number): RdvAsk | null {
  const speed = Math.hypot(...v);
  const at = rdvAttitude(0, R.phase === "flip" ? R.turned : 0);
  const facing = Math.max(off(now.nose, at.nose), off(now.top, at.top));
  const hold = (to: V3): V3 => {
    const d = to.map((x, i) => x - p[i]!) as V3;
    const l = Math.hypot(...d);
    const s = Math.min(1, Math.sqrt(2 * 0.003 * l), 0.03 * l);
    return l > 1e-6 ? (d.map((x) => (x / l) * s) as V3) : [0, 0, 0];
  };
  const under: V3 = [0, 0, RDV.under];
  if (R.phase === "join") {
    const l = Math.hypot(p[0], p[1], p[2] - RDV.under);
    if (l < 6 && speed < 0.12 && facing < 2 * D) R.phase = "flip";
    return { v: hold(under), ...rdvAttitude(0), rate: 0, warp: l > 300 ? 10 : 5 };
  }
  if (R.phase === "flip") {
    // (begun and ended gently; it waits for an orbiter behind it)
    const left = 2 * Math.PI - R.turned;
    const rate = facing > 12 * D ? 0 : Math.max(Math.min(RDV.flip, 0.02 * left + 0.0008, 0.02 * R.turned + 0.0008), 0);
    R.turned += rate * dt;
    if (left <= rate * dt + 1e-4) {
      R.turned = 2 * Math.PI;
      if (facing < 2 * D) R.phase = "round";
    }
    return { v: hold(under), ...rdvAttitude(0, R.turned), rate, warp: 4 };
  }
  if (R.phase === "round") {
    const th = roundAngle(p);
    if (th > 89 * D) {
      R.phase = "axis";
      return null;
    }
    const r = Math.hypot(p[0], p[2]);
    const at = Math.max(th, 0);
    const want = roundRadius(at);
    const slow = Math.min(RDV.round, 0.004 * (Math.PI / 2 - th) + 0.0003);
    const e = 1e-3;
    const dr = ((roundRadius(at + e) - roundRadius(at)) / e) * slow;
    // (round it: along the circle, its radius closing, back into the orbit's plane)
    const out: V3 = [Math.sin(th), 0, Math.cos(th)];
    const along: V3 = [Math.cos(th), 0, -Math.sin(th)];
    const vr = dr + Math.min(Math.max(0.05 * (want - r), -0.4), 0.4);
    const vy = Math.min(Math.max(-0.05 * p[1], -0.4), 0.4);
    return { v: [out[0] * vr + along[0] * slow * r, vy, out[2] * vr + along[2] * slow * r], ...rdvAttitude(at), rate: slow, warp: 10 };
  }
  return null;
}
