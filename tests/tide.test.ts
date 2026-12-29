import { describe, expect, test } from "bun:test";
import {
  CONSTITUENTS,
  fitTide,
  parseTide,
  pickedTide,
  setSeaTide,
  seaTide,
  standsAt,
  TideFeed,
  tideAt,
  tideRange,
  tideReach,
  tideStep,
} from "../src/sea/tide";

const HOUR = 3600e3,
  T0 = Date.UTC(2026, 11, 1);
/** a made-up tide: Saint-Malo's size, with a mean and a surge on it */
const level = (t: number) => {
  const w = (d: number, a: number, p: number) => a * Math.cos(((d * (t - T0)) / HOUR + p) * (Math.PI / 180));
  return w(CONSTITUENTS.M2, 3.7, 40) + w(CONSTITUENTS.S2, 1.4, 90) + w(CONSTITUENTS.N2, 0.7, 10) + w(CONSTITUENTS.K1, 0.1, 5);
};
const hours = Array.from({ length: 33 * 24 }, (_, i) => T0 + i * HOUR);

describe("the tide", () => {
  test("taken apart from a month of hours, it gives the hours of another year", () => {
    const tide = fitTide(
      hours,
      hours.map((t) => level(t) - 0.55),
    )!;
    for (const t of [T0 + 5.5 * HOUR, T0 + 90 * 24 * HOUR, Date.UTC(2031, 5, 3, 7)]) expect(tideAt(tide, t)).toBeCloseTo(level(t), 1);
    const [low, high] = tideRange(tide, T0 + 15 * 24 * HOUR);
    expect(high).toBeGreaterThan(4.4);
    expect(low).toBeLessThan(-4.4);
  });
  test("a few days of it, or none, tell nothing", () => {
    expect(fitTide(hours.slice(0, 200), hours.slice(0, 200).map(level))).toBeNull();
    expect(
      fitTide(
        hours,
        hours.map(() => null),
      ),
    ).toBeNull();
    expect(parseTide({ error: true })).toBeNull();
  });
  test("the player's choice: the real one, the fortnight's highest and lowest, the mean sea", () => {
    const tide = fitTide(hours, hours.map(level))!,
      at = T0 + 3 * HOUR;
    expect(pickedTide("auto", tide, at)).toBeCloseTo(level(at), 1);
    expect(pickedTide("high", tide, at)!).toBeGreaterThan(pickedTide("low", tide, at)! + 9);
    expect(pickedTide("mean", tide, at)).toBe(0);
    // (not known yet: wait; none there: the mean sea)
    expect(pickedTide("auto", undefined, at)).toBeNull();
    expect(pickedTide("high", null, at)).toBe(0);
  });
  test("one request a cell, and a failure tried again later", async () => {
    let asked = 0,
      now = 0,
      fail = true;
    const feed = new TideFeed(
      () => {
        asked++;
        return fail
          ? Promise.reject(new Error("503"))
          : Promise.resolve({
              hourly: { time: hours.map((t) => new Date(t).toISOString().slice(0, 16)), sea_level_height_msl: hours.map(level) },
            });
      },
      () => now,
    );
    expect(feed.peek(48.6, -1.5)).toBeUndefined();
    expect(await feed.ask(48.6, -1.5)).toBeNull();
    expect(feed.peek(48.6, -1.5)).toBeUndefined();
    expect(asked).toBe(1);
    fail = false;
    now = 700e3;
    expect(tideReach(await feed.ask(48.6, -1.5))).toBeCloseTo(5.9, 1);
    expect(tideAt(feed.peek(48.6, -1.5)!, T0)).toBeCloseTo(level(T0), 1);
    expect(asked).toBe(2);
  });
  test("the level follows by steps, and jumps when it is far off", () => {
    expect(tideStep(1, 1.03, 1e9)).toBeNull();
    expect(tideStep(1, 1.12, 1000)).toBeNull();
    expect(tideStep(1, 1.12, 5000)).toBeCloseTo(1.1, 6);
    expect(tideStep(1, -3, 0)).toBeCloseTo(-3, 6);
    expect(tideStep(0.05, 0, 5000)).toBe(0);
    setSeaTide(1.5);
    expect(seaTide()).toBe(1.5);
    setSeaTide(0);
  });
  test("what stands there: the bared flat, the flooded one, the polder, the bed nobody measured", () => {
    const dry = () => true,
      wet = () => false;
    // (low water: the flat at −2 stands bare, the channel at −7 is water)
    expect(standsAt(-2, 5, -5, wet)).toBe(-2);
    expect(standsAt(-7, 5, -5, wet)).toBe(-5);
    // (high water: the flat under it, the polder behind its dyke not)
    expect(standsAt(3, 5, 5, wet)).toBe(5);
    expect(standsAt(3, 5, 5, dry)).toBe(3);
    expect(standsAt(8, 5, 5, wet)).toBe(8);
    // (a polder under the mean sea, the sea low: as at a mean one)
    expect(standsAt(-3, 5, -4, dry)).toBe(standsAt(-3, 5, 0, dry));
    // (a coarse relief's flat sea at 0 is no plateau four metres over the water)
    expect(standsAt(0, 150, -4, wet)).toBe(-4);
    expect(standsAt(12, 150, -4, wet)).toBe(12);
  });
});
