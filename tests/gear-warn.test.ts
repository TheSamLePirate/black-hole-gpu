import { afterEach, expect, test } from "bun:test";
import { GEAR_WARN, GearWarn } from "../src/game/gear-warn";
import { MasterCaution } from "../src/ui/hud/alerts";
import { resetFlights } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";

afterEach(resetFlights);

// The gear's alarm (« GEAR UP · TOO LOW », « Too low, gear! » — src/game/gear-warn.ts): the GPWS's mode 4A, as the A320's own
// voice has it — the gear up, under 500 ft and 190 kt, coming down, not in the take-off's climb. Before 16 Nov 2026 every aeroplane
// under 300 m and 150 m/s with its gear up was warned: the F-35 climbing out of Toulon-Hyères at 34 m and cruising level 275 m over
// the hills at 140 m/s (the render session's parcours-*). Each case below: the old rule's verdict, the new one's.

const air = { inAir: true, gearDown: false, agl: 100, speed: 80, vs: -4 };
/** the old rule (computer.ts until 16 Nov 2026) */
const old = (i: typeof air) => i.inAir && !i.gearDown && i.agl < 300 && i.speed < 150;

test("the take-off's climb: no alarm from the lift-off to 1 500 ft, the gear up — then armed", () => {
  const w = new GearWarn();
  expect(w.step({ ...air, inAir: false, agl: 0, speed: 60, vs: 0 })).toBe(false);
  // (the wheels off: 2 m up)
  expect(w.step({ ...air, agl: 2, speed: 75, vs: 2 })).toBe(false);
  // (34 m, climbing at 9 m/s, 98 m/s — parcours-debarquer's: the old rule warned)
  const climb = { ...air, agl: 34, speed: 98, vs: 9 };
  expect(old(climb)).toBe(true);
  expect(w.step(climb)).toBe(false);
  // (a dip in the climb: still the take-off's — no alarm)
  expect(w.step({ ...air, agl: 120, speed: 90, vs: -1 })).toBe(false);
  expect(w.step({ ...air, agl: GEAR_WARN.climbOut + 5, speed: 120, vs: 5 })).toBe(false);
  // (past 1 500 ft: armed — back down low and slow, coming down, the gear up: warned)
  expect(w.step({ ...air, agl: 120, speed: 80, vs: -4 })).toBe(true);
});

test("cruising level or fast over the hills: no alarm; low, slow and coming down: the alarm; the gear lowered: none", () => {
  const w = new GearWarn();
  // (placed in the air — flyAt —: no take-off's climb, armed at once)
  // (275 m over the hills, 140 m/s, level — parcours-camera's: the old rule warned)
  const cruise = { ...air, agl: 275, speed: 140, vs: 0 };
  expect(old(cruise)).toBe(true);
  expect(w.step(cruise)).toBe(false);
  // (130 m, 120 m/s, coming down: too fast for mode 4A's « gear »)
  expect(w.step({ ...air, agl: 130, speed: 120, vs: -3 })).toBe(false);
  // (130 m, 80 m/s, level: not coming down)
  expect(w.step({ ...air, agl: 130, speed: 80, vs: 0.5 })).toBe(false);
  // (130 m, 80 m/s, coming down, the gear up: warned)
  expect(w.step({ ...air, agl: 130, speed: 80, vs: -4 })).toBe(true);
  // (the gear lowered: silent)
  expect(w.step({ ...air, agl: 130, speed: 80, vs: -4, gearDown: true })).toBe(false);
});

// (31 Dec 2026: from 16 Nov on, the airliner's 98 m/s for all — the Ranger touches at 133 m/s, the Shuttle at 116: silent to the belly)
for (const [craft, from] of [
  ["ranger", { alongKm: -40, acrossKm: 0, hKm: 14, speed: 400, vs: -60, psiDeg: 0 }],
  ["shuttle", { alongKm: -25, acrossKm: 0, hKm: 9, speed: 260, vs: -60, psiDeg: 0 }],
] as const)
  test(`the ${craft} gliding to Edwards, its gear forgotten: warned at 500 ft, time enough to lower it; lowered, none`, () => {
    /** the final flown, the gear held up or lowered at 600 m: the first alarm's height [m], and the seconds from it to the ground */
    const land = (lowered: boolean) => {
      const { c, s, fly } = glideFrom(from, craft);
      s.autoGear = false;
      s.wind = 0;
      let n = 0;
      const first: { h: number; n: number }[] = [];
      fly(600, () => {
        n++;
        const h = c.airFlight.cfg.agl ?? Infinity;
        const down = lowered && h < 600;
        c.gearDown = down;
        c.gearExt = down ? 1 : 0;
        if (c.airInfo().gearWarn && !first.length) first.push({ h, n });
        return !!c.ourLanded || !!c.airFlight.failure || !!c.rolling;
      });
      return first.map((a) => ({ h: a.h, left: (n - a.n) / 30 }));
    };
    const [up] = land(false);
    expect(up).toBeDefined();
    expect(up!.h).toBeWithin(140, 160);
    // (its legs out in 8 s)
    expect(up!.left).toBeGreaterThan(16);
    expect(land(true)).toEqual([]);
  }, 60_000);

test("an aeroplane keeps its own speed: a glider's 150 m/s, coming down low, says nothing for the F-35", () => {
  const i = { ...air, agl: 130, speed: 150 };
  expect(new GearWarn().step(i)).toBe(false);
  expect(new GearWarn().step({ ...i, glider: true })).toBe(true);
  // (a fast low pass, or level: none for a glider either)
  expect(new GearWarn().step({ ...i, glider: true, speed: 230 })).toBe(false);
  expect(new GearWarn().step({ ...i, glider: true, vs: 0.5 })).toBe(false);
});

test("low and fast, level or climbing: silence, for the gliders as for the aeroplanes — a level pass wavering about zero too", () => {
  for (const [glider, speeds] of [
    [true, [120, 160, 199]],
    [false, [70, 97, 140]],
  ] as const)
    for (const speed of speeds)
      for (const agl of [15, 60, 150])
        for (const vs of [0, 0.5, 4, 20]) expect(new GearWarn().step({ ...air, glider, speed, agl, vs })).toBe(false);
  const w = new GearWarn();
  for (let k = 0; k < 600; k++) expect(w.step({ ...air, glider: true, speed: 180, agl: 60, vs: 0.8 * Math.sin(k / 9) })).toBe(false);
});

test("a low pass wanted, the alarm silenced: it does not ring again while the pass goes on, but does for the next descent", () => {
  const w = new GearWarn(),
    m = new MasterCaution();
  let rings = 0;
  const fly = (vs: number, agl = 60) => {
    const on = w.step({ ...air, glider: true, speed: 180, agl, vs });
    const { sound } = m.update(on ? [{ id: "gear", level: "warning" }] : []);
    if (sound) rings++;
    return sound;
  };
  expect(fly(-6)).toBe(true);
  // (the pilot's Enter)
  m.acknowledge();
  rings = 0;
  for (let k = 0; k < 600; k++) fly(0.9 * Math.sin(k / 9), 60 + 5 * Math.sin(k / 30));
  expect(rings).toBe(0);
  // (up and away, then down again: a new one)
  fly(12, 400);
  expect(fly(-6)).toBe(true);
});

test("a placing in the air straight from the ground is no take-off: the alarm armed at once", () => {
  const w = new GearWarn();
  expect(w.step({ ...air, inAir: false, agl: 0 })).toBe(false);
  // (the next frame 140 m up — flyAt from the runway —: not a lift-off)
  expect(w.step({ ...air, agl: 140, speed: 80, vs: -4 })).toBe(true);
});
