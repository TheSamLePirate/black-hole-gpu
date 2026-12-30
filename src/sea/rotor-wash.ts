// A rotor's wash on the water, what the CPU has to know of it: src/shaders/rotor-wash.wgsl draws it (the same formulas there, tests/rotor-wash.test.ts).

/** a helicopter's rotor over its feet [m] */
export const ROTOR_OVER_M = 3;
/** how fast its column goes down [m/s] */
const DOWN = 20;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
/** Where the air runs hardest along the water, from the column's foot [m]: a rotor of radius `R`, `h` over it. */
export const washRing = (R: number, h: number) => R * (0.95 + 0.22 * Math.min(h / R, 2.5));
/** How hard it presses there: 1 close over the water, `share` of its weight on the rotor. */
export const washHold = (R: number, h: number, share: number) => {
  const x = h / (6.5 * R);
  return share / (1 + x * x * (1 + x));
};
/** How far out the ring lies towards `dir`, of what it is in still air, the air going by the rotor at `past` [m/s]. */
export const washReach = (dir: readonly number[], past: readonly number[]) => {
  const speed = Math.hypot(past[0]!, past[1]!);
  return 1 + Math.min(speed / 14, 1) * ((0.55 * (dir[0]! * past[0]! + dir[1]! * past[1]!)) / Math.max(speed, 0.1) + 0.12);
};
/** What is left of it at an airspeed [m/s]: past 7 m/s the rotor flies in new air, a third of the push reaches the water, and none at 45. */
export const washShare = (speed: number) => (0.32 + 0.68 * smooth(22, 7, speed)) * smooth(45, 28, speed);
/** How far the column's foot is carried from under the rotor [m]. */
export const washBack = (height: number, past: readonly number[]): [number, number] => [
  (past[0]! * height) / DOWN,
  (past[1]! * height) / DOWN,
];
/** How much of the water it tears off into the air (0 … 1). */
export const washTorn = (hold: number) => smooth(0.38, 0.88, hold);
