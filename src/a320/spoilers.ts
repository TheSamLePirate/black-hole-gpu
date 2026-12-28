// The A320's ground spoilers (FCOM DSC-27-10-20): their arming and when they come out. Armed by the crew (the speed brake lever pulled up, the
// wheel, a crew's console, TARS), or by what flies the approach for it (« auto »). With the levers at idle and the wheels down they come out
// if they are armed, over 72 kt — a landing, a rejected take-off —, or with the reversers whatever their arming. They stay out through a
// bounce and to the end of the roll; the levers advanced, the arming taken off, or the craft 30 m up again puts them in. Pure.
export type SplrArm = "off" | "armed" | "auto";

export interface SplrIn {
  /** the wheels on the ground */
  wheels: boolean;
  /** the thrust levers 0…1 */
  lever: number;
  /** the reversers asked out */
  reverse: boolean;
  /** its speed [kt] */
  kt: number;
  /** the wheels' height over it [m], read only off them */
  agl: number;
}
/** over this speed the wheels' touch, or the levers brought to idle, brings them out [kt] */
export const SPLR_KT = 72;
/** what armed them by itself takes its arming off once the roll is over [kt] */
const DONE_KT = 30;

/** A frame: whether they are out, and the arming after it. */
export function groundSpoilersOf(arm: SplrArm, out: boolean, i: SplrIn): { arm: SplrArm; out: boolean } {
  const idle = i.lever <= 0.05;
  // (the roll over: taken off by what armed them; the crew's own arming is the crew's)
  const kept = arm === "auto" && out && i.wheels && i.kt < DONE_KT ? "off" : arm;
  if (!idle) return { arm: kept, out: false };
  if (kept === "off" && !i.reverse) return { arm: kept, out: false };
  if (!i.wheels) return { arm: kept, out: out && i.agl <= 30 };
  return { arm: kept, out: out || i.reverse || i.kt > SPLR_KT };
}
