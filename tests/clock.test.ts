// The scene's clock as the player reads it (src/clock.ts): the warp's ladder, its steps both ways, the room's pace over the warp
// asked, the multiples and durations printed, the date in the game's world. (The proofs' map's debt, 9 Dec 2026.)
import { afterEach, expect, test } from "bun:test";
import {
  fmtClock,
  fmtFactor,
  fmtSeconds,
  realTimeSpeed,
  roomPace,
  secondsPerM,
  stepWarp,
  timeRate,
  warpFactor,
  warpLadder,
} from "../src/clock";
import { setLang } from "../src/i18n";
import { fmtS } from "../src/ui/gametools";

const sun = { massSolar: 1 };
const garg = { massSolar: 1e8 };
afterEach(() => Object.assign(roomPace, { cap: Infinity, ease: 1, note: "" }));

test("real time: one second a second, for any mass", () => {
  for (const s of [sun, garg, { massSolar: 4.3e6 }]) {
    expect(realTimeSpeed(s) * secondsPerM(s)).toBeCloseTo(1, 12);
    expect(warpFactor({ ...s, timeSpeed: realTimeSpeed(s) })).toBeCloseTo(1, 12);
  }
});

test("the ladder: rising, its steps up then down come back, its ends held", () => {
  for (const s of [sun, garg]) {
    const L = warpLadder(s);
    for (let i = 1; i < L.length; i++) expect(L[i]!).toBeGreaterThan(L[i - 1]!);
    for (let i = 0; i < L.length - 1; i++) {
      const up = stepWarp({ ...s, timeSpeed: L[i]! }, 1);
      expect(up).toBe(L[i + 1]!);
      expect(stepWarp({ ...s, timeSpeed: up }, -1)).toBe(L[i]!);
    }
    expect(stepWarp({ ...s, timeSpeed: L[0]! }, -1)).toBe(L[0]!);
    expect(stepWarp({ ...s, timeSpeed: L.at(-1)! }, 1)).toBe(L.at(-1)!);
    // (between two rungs: the next one in each direction)
    const mid = (L[3]! + L[4]!) / 2;
    expect(stepWarp({ ...s, timeSpeed: mid }, 1)).toBe(L[4]!);
    expect(stepWarp({ ...s, timeSpeed: mid }, -1)).toBe(L[3]!);
  }
});

test("in a room the room's pace rules, eased; alone the warp asked", () => {
  expect(timeRate({ timeSpeed: 50 })).toBe(50);
  Object.assign(roomPace, { cap: 12, ease: 0.9 });
  expect(timeRate({ timeSpeed: 50 })).toBeCloseTo(10.8, 12);
});

test("the multiples and durations printed", () => {
  expect(fmtFactor(0)).toBe("×0");
  expect(fmtFactor(2.5)).toBe("×2.5");
  expect(fmtFactor(250)).toBe("×250");
  expect(fmtFactor(12_000)).toBe("×12k");
  expect(fmtFactor(3.2e6)).toBe("×3.2M");
  expect(fmtSeconds(42)).toBe("42 s");
  expect(fmtSeconds(200)).toBe("3 min 20 s");
  expect(fmtSeconds(5 * 3600 + 12 * 60)).toBe("5 h 12 min");
  expect(fmtSeconds(-3.5)).toBe("−3.5 s");
  // (days and years in the player's words: « 7.1 y » in a French map until 29 Dec 2026)
  const day = 86400;
  const read = () => [fmtSeconds(12 * day + 4 * 3600), fmtSeconds(3.2 * 365.25 * day), fmtS(7.1 * 365.25 * day)];
  expect(read()).toEqual(["12 d 4 h", "3.20 y", "7.10 y"]);
  setLang("fr");
  try {
    expect(read()).toEqual(["12 j 4 h", "3.20 ans", "7.10 ans"]);
  } finally {
    setLang("en");
  }
});

test("the clock: a date in the game's world (Gargantua's 10⁸ M☉), a time in M elsewhere", () => {
  const g = fmtClock({ system: "gargantua", massSolar: 1e8 } as never, 0);
  expect(g.sub).toMatch(/^\d{4}-\d{2}-\d{2} UTC$/);
  expect(g.main).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  const o = fmtClock({ system: "kerr", massSolar: 10 } as never, 100);
  expect(o.main).toBe("t = 100.0 M");
});
