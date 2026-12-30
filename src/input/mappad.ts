// A gamepad over the full-screen map (docs/PLAN-CARTES-AAA.md C8): the craft flies on under the left stick, the bumpers and the triggers; the
// right stick — it turned a head no longer seen — moves the map, the cross zooms it and changes its view, A picks what is under the sight,
// B goes back, X calls the map back to the craft, Y gives the pad to the onboard computer: the cross then moves among its keys (held, it
// repeats) and draws its figures, A presses, B gives the pad back to the map, Y puts the computer away. What the map takes is taken out of
// what the craft's own layouts read. Pure: tests/mappad.test.ts.

import type { PadAction, PadState } from "../gamepad";

export type MapPadKey = "pick" | "back" | "me" | "tablet" | "prev" | "next" | "up" | "down";

export interface MapPadOut {
  /** the right stick [right, up], the cross held up or down (closer +1, farther −1) */
  pan: [number, number];
  zoom: number;
  pressed: MapPadKey[];
  /** the pad as the craft may read it */
  rest: PadState;
}

/** The standard mapping's buttons the map takes: A, B, X, Y, the right stick's press, the cross. */
const TAKEN = [0, 1, 2, 3, 11, 12, 13, 14, 15];
const KEYS: [number, MapPadKey][] = [
  [0, "pick"],
  [1, "back"],
  [2, "me"],
  [3, "tablet"],
  [14, "prev"],
  [15, "next"],
  [12, "up"],
  [13, "down"],
];
/** The computer's cross held: before it repeats, then between two [s]. */
const HOLD = 0.4,
  AGAIN = 0.09;
const TAKEN_ACTIONS: ReadonlySet<PadAction> = new Set([
  "focus",
  "gravity",
  "auto",
  "rotation",
  "recentre",
  "dpadUp",
  "dpadDown",
  "prevTarget",
  "nextTarget",
]);

export class MapPad {
  /** the buttons held at the last look (null: the map has just opened — what is held then is not a press) */
  private was: boolean[] | null = null;
  /** the onboard computer has the cross, A and B (the right stick still moves the map) */
  panel = false;
  /** the cross's button held in the computer, for how long [s] */
  private hold = { i: -1, s: 0 };

  step(p: PadState, dt = 0): MapPadOut {
    const held = p.held ?? [];
    const was = this.was ?? held;
    this.was = held.slice();
    const pressed = KEYS.filter(([i]) => held[i] && !was[i]).map(([, k]) => k);
    const i = this.panel ? [12, 13, 14, 15].findIndex((b) => held[b] && was[b]) + 12 : 11;
    if (i < 12 || i !== this.hold.i) this.hold = { i: i < 12 ? -1 : i, s: 0 };
    else if ((this.hold.s += dt) >= HOLD) {
      this.hold.s -= AGAIN;
      pressed.push(KEYS.find(([b]) => b === i)![1]);
    }
    return {
      pan: [p.look[0], p.look[1]],
      zoom: this.panel ? 0 : p.zoom,
      pressed,
      rest: {
        ...p,
        look: [0, 0],
        zoom: 0,
        actions: p.actions.filter((a) => !TAKEN_ACTIONS.has(a)),
        ...(p.held ? { held: held.map((v, i) => v && !TAKEN.includes(i)) } : {}),
        ...(p.values ? { values: p.values.map((v, i) => (TAKEN.includes(i) ? 0 : v)) } : {}),
      },
    };
  }
  /** The map closed. */
  reset() {
    this.was = null;
    this.panel = false;
    this.hold = { i: -1, s: 0 };
  }
}
