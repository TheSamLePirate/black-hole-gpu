// The board tilted as a stick (docs/PLAN-PUPITRE-CPX.md §2): only while a finger is on A7 — a dead man's switch —, its pose at that touch the
// middle, so it is flown lying on a table as well as in the hand. A dead zone, then a gentle curve.
// The finger lifted, the board mute, Backspace: nothing. Pure.
import type { BoardState } from "./protocol";

/** no order under this tilt [g·100: 5°], all of it from this one (32°) */
const DEAD = 9;
const FULL = 53;

export interface Stick {
  /** nose up +, −1…1 */
  pitch: number;
  /** right + */
  roll: number;
}

const shaped = (x: number) => {
  const m = Math.min(Math.max((Math.abs(x) - DEAD) / (FULL - DEAD), 0), 1);
  return Math.sign(x) * m * (0.55 + 0.45 * m * m);
};

export class Tilt {
  private rest: { ax: number; ay: number } | null = null;

  /** `held`: the finger on A7 counts, and the switch lets fly. */
  read(held: boolean, s: Pick<BoardState, "ax" | "ay"> | null): Stick | null {
    if (!held || !s) {
      this.rest = null;
      return null;
    }
    this.rest ??= { ax: s.ax, ay: s.ay };
    // (the board's right side down: its x reads less; its socket's side raised, as a stick pulled back: its y reads more)
    return { pitch: shaped(s.ay - this.rest.ay), roll: shaped(this.rest.ax - s.ax) };
  }
}
