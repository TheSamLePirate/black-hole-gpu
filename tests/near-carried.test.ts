// The water runs ahead for an eye thrown elsewhere, never for one carried along, however long the images: the loop of 30 Dec 2026 (an image that runs ahead
// takes a second, the eye is far on, it runs ahead again) proved away for a machine of any speed. The water's own part is played as water.js has it:
// a leap past half its live square, or what is owed, asks for a run; a run makes the image longer.
import { expect, test } from "bun:test";
import { Carried } from "../src/sea/near/carried";

/** half the live square of the quality high: 256 cells of 0.25 m, half of it [m] (water.js jumped) */
const HALF = 32;
/** what a run ahead costs [s] */
const RUN = 0.9;
type Rule = { step(eye: readonly [number, number], now: number): boolean; asks(): boolean };

/** flown: metres along at that time [s] (its images' lengths [s], in turn): the times at which the water ran ahead */
function runs(where: (t: number) => number, images: readonly number[], seconds: number, rule: Rule = new Carried()) {
  const at: number[] = [];
  let t = 0,
    last: number | null = null;
  for (let k = 0; t < seconds; k++) {
    const x = where(t),
      owed = rule.step([x, 0], t * 1000),
      jumped = last !== null && Math.abs(x - last) > HALF;
    let ran = false;
    if (last === null || jumped || owed) ran = rule.asks();
    if (ran) at.push(+t.toFixed(3));
    last = x;
    t += images[k % images.length]! + (ran ? RUN : 0);
  }
  return at;
}
/** (as it was: every leap runs ahead) */
const always = (): Rule => ({ step: () => false, asks: () => true });
/** (as it was on 30 Dec 2026 at noon: the pace by the near sea's clock, a tenth of a second an image at most) */
const byItsClock = (): Rule => {
  const own = new Carried();
  let real = 0,
    clock = 0;
  return {
    step(eye, now) {
      clock += Math.min(now - real, 100);
      real = now;
      return own.step(eye, clock);
    },
    asks: () => own.asks(),
  };
};
const LONG = [0.1, 0.5, 1, 2] as const;

for (const speed of [30, 110, 250, 600])
  test(`carried at ${speed} m/s: no run ahead, whatever the images last`, () => {
    for (const image of LONG)
      expect(
        runs((t) => speed * t, [image], 60),
        `${image} s an image`,
      ).toEqual([]);
    // (images of every length in turn, and one that brings no movement: the display came twice)
    expect(runs((t) => speed * t, [0.016, 1, 0.05, 2, 0.1, 0.5, 0.95], 60)).toEqual([]);
    expect(runs((t) => speed * Math.max(t, 0) - (t > 10 && t < 10.15 ? speed * (t - 10) : 0), [0.05], 30)).toEqual([]);
  });

test("the witnesses: as it was it ran ahead again and again, at 110 and at 250 m/s", () => {
  for (const speed of [110, 250]) {
    expect(runs((t) => speed * t, [0.5], 30, always()).length).toBeGreaterThan(15);
    // (by its own clock: from the first long image on, images of 0.1 s too, the run itself being long)
    const x = (t: number) => speed * t;
    expect(runs(x, [1], 30, byItsClock()).length).toBeGreaterThan(10);
  }
});

test("thrown elsewhere it runs ahead, once", () => {
  for (const image of LONG) {
    const at = runs((t) => (t < 10 ? 0 : 450), [image], 30);
    // (once at the beginning, at the second image; once after the leap, within an image or two and the third of a second that tells a stop)
    expect(at.length, `${image} s an image`).toBe(2);
    expect(at[1]!).toBeGreaterThanOrEqual(10);
    expect(at[1]!, `${image} s an image`).toBeLessThan(10 + 3 * image + 0.4);
  }
});

test("a flight that ends: once, when the eye is slow again; and a leap out of a flight", () => {
  for (const image of LONG) {
    const lands = runs((t) => 110 * Math.min(t, 20), [image], 40);
    expect(lands.length, `${image} s an image`).toBe(1);
    expect(lands[0]!).toBeGreaterThanOrEqual(20);
    expect(lands[0]!, `${image} s an image`).toBeLessThan(20 + 3 * image + 0.4);
    const thrown = runs((t) => (t < 20 ? 110 * t : 9000), [image], 40);
    expect(thrown.length, `${image} s an image, thrown`).toBe(1);
  }
});

test("on foot and at rest: at the beginning alone", () => {
  for (const speed of [0, 1.5, 6]) for (const image of [0.016, 0.1, 0.5]) expect(runs((t) => speed * t, [image], 20).length).toBe(1);
});
