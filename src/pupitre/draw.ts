// The ten lights as a drawing (docs/PLAN-PUPITRE-CPX.md §2): the few strokes every page is made of, so that a gauge, a horizon, a direction
// look the same in every craft. The ring as a clock, the USB socket at noon: 0° up, clockwise. Pure.
import { LED_X, LED_Y } from "./board";
import { darkRing, LEDS, type Ring } from "./protocol";

export type Rgb = readonly [number, number, number];
/** the colours' meaning, one everywhere */
export const C = {
  white: [255, 255, 255],
  green: [0, 230, 80],
  blue: [40, 120, 255],
  sky: [30, 90, 230],
  ground: [10, 70, 20],
  amber: [255, 140, 0],
  /** an alarm, and nothing else */
  red: [255, 0, 0],
  violet: [150, 50, 255],
  dim: [16, 20, 28],
} as const satisfies Record<string, Rgb>;

/** where each light lies on the clock [°] */
export const ANGLE: readonly number[] = LED_X.map((x, i) => ((Math.atan2(x, LED_Y[i]!) * 180) / Math.PI + 360) % 360);
/** a dial's lights in their order: from seven o'clock over noon to five */
const DIAL = [4, 3, 2, 1, 0, 9, 8, 7, 6, 5] as const;
const LEFT_UP = [4, 3, 2, 1, 0] as const;
const RIGHT_UP = [5, 6, 7, 8, 9] as const;

/** how high each light lies, −1 the bottom, 1 the top */
export const LED_ORDER = { height: LED_Y.map((y) => y / 110) } as const;

const clamp01 = (x: number) => (x > 0 ? Math.min(x, 1) : 0);
/** a number to be drawn: what is not one is nothing */
const fin = (x: number) => (Number.isFinite(x) ? x : 0);
/** the angle between two directions, 0…180 */
const apart = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** 0…1, `hz` times a second at the most three (the eye's comfort: photosensitivity), softly */
export const beat = (t: number, hz: number) => 0.5 - 0.5 * Math.cos(2 * Math.PI * Math.min(hz, 3) * t);

export class Paint {
  readonly ring: Ring = darkRing();

  /** a light mixed toward a colour, `k` 0…1 */
  mix(i: number, c: Rgb, k = 1) {
    const w = clamp01(k);
    for (let j = 0; j < 3; j++) this.ring[i * 3 + j] = Math.round(this.ring[i * 3 + j]! * (1 - w) + c[j]! * w);
  }
  all(c: Rgb, k = 1) {
    for (let i = 0; i < LEDS; i++) this.mix(i, c, k);
  }
  /** each light by its own strength */
  each(c: Rgb, k: (i: number) => number) {
    for (let i = 0; i < LEDS; i++) this.mix(i, c, k(i));
  }
  private run(order: readonly number[], frac: number, c: Rgb | ((at: number) => Rgb), rest: Rgb | null) {
    const n = order.length;
    const f = clamp01(fin(frac)) * n;
    order.forEach((i, at) => {
      if (rest) this.mix(i, rest);
      this.mix(i, typeof c === "function" ? c((at + 0.5) / n) : c, clamp01(f - at));
    });
  }
  /** a dial filled to `frac`, from seven o'clock round to five; the colour may depend on the place */
  gauge(frac: number, c: Rgb | ((at: number) => Rgb), rest: Rgb | null = C.dim) {
    this.run(DIAL, frac, c, rest);
  }
  /** half a ring filled upward: two engines, two tanks, two brakes */
  half(side: "left" | "right", frac: number, c: Rgb | ((at: number) => Rgb), rest: Rgb | null = C.dim) {
    this.run(side === "left" ? LEFT_UP : RIGHT_UP, frac, c, rest);
  }
  /** a mark on a dial at `frac` */
  mark(frac: number, c: Rgb) {
    const at = clamp01(fin(frac)) * (DIAL.length - 1);
    DIAL.forEach((i, k) => this.mix(i, c, 1 - Math.abs(at - k)));
  }
  /** a direction, clockwise from the front [°]: between two lights, both lit */
  toward(deg: number, c: Rgb, k = 1, width = 42) {
    this.each(c, (i) => k * clamp01(1.25 - apart(ANGLE[i]!, fin(deg)) / width));
  }
  /** where something is, right and up in −1…1: the middle is no direction, the ring then green */
  offset(x: number, y: number, c: Rgb, ok: Rgb = C.green) {
    const m = Math.min(Math.hypot(fin(x), fin(y)), 1);
    this.all(ok, 0.35 * clamp01(1 - m * 3));
    if (m > 0.02) this.toward((Math.atan2(fin(x), fin(y)) * 180) / Math.PI, c, clamp01(m * 1.6));
  }
  /** the sky above, the ground below, tilted as they are seen from the seat */
  horizon(pitchDeg: number, rollDeg: number) {
    const a = (fin(rollDeg) * Math.PI) / 180;
    const off = Math.min(Math.max(fin(pitchDeg) / 30, -1.4), 1.4);
    for (let i = 0; i < LEDS; i++) {
      // (banked to the right, the right of the view looks at the ground)
      const y = (LED_Y[i]! * Math.cos(a) - LED_X[i]! * Math.sin(a)) / 127 + off;
      this.mix(i, C.ground);
      this.mix(i, C.sky, clamp01(y * 2.2 + 0.5));
    }
  }
}

/** a gauge's colour: right up to `amber`, then attention */
export const until =
  (amber: number, c: Rgb = C.green) =>
  (at: number): Rgb =>
    at < amber ? c : C.amber;
