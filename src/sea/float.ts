// What floats, once for every craft and every world (docs/PLAN-CE-QUI-FLOTTE.md): a hull set on the water that is drawn. It follows the
// waves as fast as its own weight lets it — a long swell carries it, a chop shorter than it only makes it tremble —, it is slowed, it takes
// water when it is not made for it, and goes down. Pure: the water's height, the time and the hull are given.
import { rideWaves } from "../game/shiptypes";

const G = 9.81;

/** A craft as the water sees it [m, s]. */
export interface Hull {
  len: number;
  beam: number;
  /** how deep its lowest point sits, at rest */
  draught: number;
  /** its reference point over that lowest point */
  foot: number;
  /** how long it stays up before it goes down: Infinity, its hull is tight */
  afloat: number;
  /** the way it goes on the water while its speed falls to 1/e: v = v₀ e^(−x / skim); the water's rub under it besides [m/s²] */
  skim: number;
  rub: number;
  /** how much it rises on its wake, its bow up, once it planes [rad] */
  trim: number;
  /** what it takes without breaking: down, along [m/s], a wing's bank [rad] */
  sink: number;
  along: number;
  bank: number;
}

export interface Afloat {
  /** its rest line over the water's mean level [m] and how fast it moves [m/s]; up + */
  heave: number;
  vz: number;
  /** its bow up +, its starboard down + [rad], their rates [rad/s] */
  pitch: number;
  roll: number;
  wp: number;
  wr: number;
  /** the water taken: 0 … 1, then it goes down; how deep it has gone [m] */
  taken: number;
  down: number;
}
export const freshAfloat = (at: Partial<Afloat> = {}): Afloat => ({
  ...{ heave: 0, vz: 0, pitch: 0, roll: 0, wp: 0, wr: 0, taken: 0, down: 0 },
  ...at,
});

/** On the water: how it rides, its way over it [m/s: east, north], whether the blow broke it. */
export interface Floating {
  A: Afloat;
  way: [number, number];
  broken: boolean;
  /** where its nose points [rad, clockwise from the north] */
  heading?: number;
  /** put there, not come down there — an old save, a scene, a tool —: whole, it takes no water and its engine runs */
  put?: boolean;
}
/** Of it, what a save keeps. */
export interface SavedFloat {
  taken: number;
  down: number;
  broken: boolean;
  way: [number, number];
  put: boolean;
}
export const savedFloat = (S: Floating | undefined): SavedFloat | undefined =>
  S ? { taken: S.A.taken, down: S.A.down, broken: S.broken, way: [...S.way], put: !!S.put } : undefined;
/** From a save; undefined when it is not one. */
export function floatOf(s: unknown): Floating | undefined {
  const q = s as Partial<SavedFloat> | undefined;
  const ok = q && [q.taken, q.down, q.way?.[0], q.way?.[1]].every((x) => typeof x === "number" && Number.isFinite(x));
  if (!ok) return undefined;
  const A = freshAfloat({ taken: Math.min(Math.max(q.taken!, 0), 1), down: Math.max(q.down!, 0) });
  return { A, way: [q.way![0], q.way![1]], broken: !!q.broken, put: !!q.put };
}

/** The hull's own periods [s]: up and down — its draught's spring, half as much water again moved with it —, about its length, about its beam. */
export function periods(H: Hull) {
  const heave = 2 * Math.PI * Math.sqrt((1.5 * H.draught) / G);
  // (a flat, light hull is stiff: its metacentre some beam² / 12 over a draught)
  const stiff = (width: number) => 2 * Math.PI * 0.4 * width * Math.sqrt(1 / (G * Math.max(width ** 2 / (12 * H.draught), 0.3)));
  return { heave, pitch: Math.max(heave, stiff(H.len)), roll: Math.max(heave, stiff(H.beam)) };
}

/** Its damping by the waves it makes: a share of the critical one. */
const DAMP = 0.45;
/** its fastest way down once full [m/s]; how much of its draught it has lost when it goes */
const DOWN = 1.2;
const LOW = 0.8;
/** the longest step its springs are taken at [s] */
const STEP = 1 / 60;

/**
 * A frame of `dt` seconds afloat. `water`: the drawn water's height over the mean sea [m] at a place [rad], null where it is not known;
 * `calm`: how a hull of its size goes there then (the level, no waves by default); `chop`: what the wind's short waves add to the drawn ones.
 */
export function floatStep(
  A: Afloat,
  H: Hull,
  at: { lat: number; lon: number; heading: number },
  water: (lat: number, lon: number) => number | null,
  dt: number,
  calm: { heave: number; pitch: number; roll: number } = { heave: 0, pitch: 0, roll: 0 },
  speed = 0,
  chop = calm,
): Afloat {
  const w = rideWaves(water, at.lat, at.lon, at.heading, H.len, H.beam);
  // (planing: up on its belly, its bow over its wake)
  const p = planing(speed);
  const on = w ? { heave: w.level + chop.heave, pitch: w.pitch + chop.pitch, roll: w.roll + chop.roll } : calm;
  const to = { heave: on.heave + 0.8 * p * H.draught, pitch: on.pitch + p * H.trim, roll: on.roll };
  const T = periods(H);
  const N = Math.max(1, Math.ceil(dt / STEP)),
    h = dt / N;
  const B = { ...A };
  const spring = (x: number, v: number, goal: number, period: number) => {
    const o = (2 * Math.PI) / period;
    const u = v + (o * o * (goal - x) - 2 * DAMP * o * v) * h;
    return [x + u * h, u] as const;
  };
  for (let i = 0; i < N; i++) {
    [B.heave, B.vz] = spring(B.heave, B.vz, to.heave, T.heave);
    [B.pitch, B.wp] = spring(B.pitch, B.wp, to.pitch, T.pitch);
    [B.roll, B.wr] = spring(B.roll, B.wr, to.roll, T.roll);
  }
  B.taken = Math.min(1, B.taken + dt / H.afloat);
  if (B.taken >= 1) B.down += DOWN * dt;
  return B;
}

/** How high its reference point is over the mean sea [m]: on its rest line, lower as it fills, then down. */
export const floatHeight = (A: Afloat, H: Hull) => A.heave + H.foot - H.draught * (1 + LOW * A.taken) - A.down;
/** Gone: nothing of it left over the water. */
export const sunk = (A: Afloat, H: Hull, tall: number) => A.down > tall + H.draught;

/** Its speed over the water after `dt` seconds [m/s]: braked as its square, and rubbed — the less the slower —, to a stop. */
export const skimmed = (v: number, H: Hull, dt: number) => Math.max(v / (1 + (v * dt) / H.skim) - H.rub * Math.min(1, v / 8) * dt, 0);
/** How much it planes at a speed [m/s]: 0 low in the water, 1 on its belly. */
export const planing = (v: number) => {
  const x = Math.min(Math.max((v - 12) / 28, 0), 1);
  return x * x * (3 - 2 * x);
};

/** What the water does to it as it comes down on it: it holds, or it breaks — and why. */
export function ditching(H: Hull, sink: number, along: number, bank: number, pitch = 0.1): "afloat" | "sink" | "speed" | "wing" | "nose" {
  if (sink > H.sink) return "sink";
  if (Math.abs(bank) > H.bank) return "wing";
  // (its nose under the horizon at speed: it digs in — come down flat or nose up)
  if (along > 25 && pitch < -0.01) return "nose";
  return along > H.along ? "speed" : "afloat";
}
