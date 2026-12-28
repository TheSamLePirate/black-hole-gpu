import { expect, test } from "bun:test";
import { CADENCE, type CadenceFrame, HeatCadence } from "../src/quality/cadence";
import { effectiveFpsCap } from "../src/quality-policy";

// The cadence of a hot machine (src/quality/cadence.ts): 60 while the chip follows, a steady 30 when it slows down, 60 again later.

const KEY = "1800x1169:1080x701";
type Chip = { imageMs: number; clockMs: number | null; judged?: boolean; cap?: number };
const COOL: Chip = { imageMs: 16.6, clockMs: 0.86 };

/** `seconds` of a flight: a frame every 16.7 ms (33.3 eased), the fixed pass timed one image in eight */
function fly(
  c: HeatCadence,
  t0: number,
  seconds: number,
  chip: (t: number, c: HeatCadence) => Chip,
  seen?: (cap: number, t: number) => void,
) {
  let t = t0,
    n = 0;
  while (t < t0 + seconds * 1000) {
    const x = chip(t, c);
    const f: CadenceFrame = {
      now: t,
      cap: x.cap ?? 60,
      judged: x.judged ?? true,
      imageMs: x.imageMs,
      clock: x.clockMs !== null && n++ % 8 === 0 ? { key: KEY, ms: x.clockMs } : null,
    };
    const cap = c.tick(f);
    seen?.(cap, t);
    t += Math.max(cap ? 1000 / cap : 8, x.imageMs);
  }
  return t;
}

test("a chip that follows keeps its 60, an hour long", () => {
  const c = new HeatCadence();
  fly(c, 0, 3600, () => COOL);
  expect(c.times).toBe(0);
});

test("the four flights of 24 December: eased as the clock begins to fall, before the cut", () => {
  const c = new HeatCadence();
  let at = 0;
  fly(
    c,
    0,
    300,
    (t) => (t < 240_000 ? COOL : t < 260_000 ? { imageMs: 18.4, clockMs: 0.86 * 1.17 } : { imageMs: 48.3, clockMs: 0.86 * 3 }),
    (cap, t) => {
      if (cap === 30 && !at) at = t;
    },
  );
  expect(at).toBeGreaterThan(240_000);
  expect(at).toBeLessThan(255_000);
});

test("a heavy view on a cool chip keeps its rate: the scene is not the heat", () => {
  const c = new HeatCadence();
  let t = fly(c, 0, 60, () => COOL);
  t = fly(c, t, 300, () => ({ imageMs: 24, clockMs: 0.86 }));
  expect(c.times).toBe(0);
  // (positive witness: the same image time with the clock down is the heat)
  fly(c, t, 10, () => ({ imageMs: 24, clockMs: 0.86 * 1.4 }));
  expect(c.eased).toBe(true);
});

test("a light view whose chip slows down by itself keeps its 60", () => {
  const c = new HeatCadence();
  const t = fly(c, 0, 60, () => COOL);
  fly(c, t, 300, () => ({ imageMs: 11, clockMs: 0.86 * 1.8 }));
  expect(c.times).toBe(0);
});

test("a light view, its chip slowed down by itself, then a heavy one on it, cool: the clock comes back, or is not read: 60 kept", () => {
  // (the Shuttle in orbit, then by the station; the fixed pass still timed — its clock up again within a second —, or run no more)
  for (const after of [(s: number) => 0.86 * (s < 1 ? 1.4 : 1.02), () => null]) {
    const c = new HeatCadence();
    let t = fly(c, 0, 5, () => COOL);
    t = fly(c, t, 60, () => ({ imageMs: 11, clockMs: 0.86 * 1.4 }));
    const from = t;
    fly(c, t, 120, (now) => ({ imageMs: 20, clockMs: after((now - from) / 1000) }));
    expect(c.times).toBe(0);
  }
  // (positive witness: the clock still down a while after, the image late: the heat)
  const c = new HeatCadence();
  let t = fly(c, 0, 5, () => COOL);
  t = fly(c, t, 60, () => ({ imageMs: 11, clockMs: 0.86 * 1.4 }));
  fly(c, t, 10, () => ({ imageMs: 20, clockMs: 0.86 * 1.4 }));
  expect(c.times).toBe(1);
});

test("a game begun on a hot machine, or without the fixed pass: 30 once the image is past it anyway", () => {
  for (const clockMs of [2.6, null]) {
    const c = new HeatCadence();
    fly(c, 0, 19, () => ({ imageMs: 50, clockMs }));
    expect(c.eased).toBe(false);
    fly(c, 19_000, 15, () => ({ imageMs: 50, clockMs }));
    expect(c.eased).toBe(true);
  }
});

test("the browser's 0.1 ms steps do not pass for heat, and heat is seen through them", () => {
  let k = 0;
  // (the pass begins anywhere between two steps: its rounded time is one or the other, right on average)
  const coarse = (ms: number) => Math.floor(ms * 10 + ((k += 0.618) % 1)) / 10;
  const c = new HeatCadence();
  const t = fly(c, 0, 600, () => ({ imageMs: 18, clockMs: coarse(0.86) }));
  expect(c.times).toBe(0);
  fly(c, t, 15, () => ({ imageMs: 21, clockMs: coarse(0.86 * 1.3) }));
  expect(c.times).toBe(1);
});

/** a chip that heats at 60 and cools at 30, cut to a third at the top — the M1 Max's shape, not its figures */
function heating(rate: { heat: number; cool: number }) {
  let T = 0,
    last = 0;
  return (t: number, c: HeatCadence): Chip => {
    const dt = (t - last) / 1000;
    last = t;
    T = Math.max(0, Math.min(1.3, T + (c.eased ? -rate.cool : rate.heat) * dt));
    const slow = T < 1 ? 1 : T < 1.15 ? 1 + (T - 1) * 2.7 : 3;
    return { imageMs: 16.6 * slow, clockMs: 0.86 * slow };
  };
}

test("an hour on a chip that heats: out of the cut, the holds bounded, the 60 tried again", () => {
  for (const r of [
    { heat: 1 / 240, cool: 1 / 240, cutS: 0 },
    { heat: 1 / 240, cool: 1 / 1500, cutS: 0 },
    // (hot within a minute, the cut nine seconds after the first sign)
    { heat: 1 / 60, cool: 1 / 600, cutS: 2 },
  ]) {
    const c = new HeatCadence();
    const chip = heating(r);
    let cut = 0,
      eased = 0,
      n = 0;
    fly(c, 0, 3600, (t, k) => {
      const x = chip(t, k);
      if (!k.eased && x.imageMs > 40) cut += x.imageMs / 1000;
      if (k.eased) eased++;
      n++;
      return x;
    });
    expect(c.times).toBeGreaterThan(1);
    expect(cut / c.times).toBeLessThanOrEqual(r.cutS);
    expect(eased).toBeGreaterThan(0);
    expect(eased).toBeLessThan(n);
    expect(c.holdMs).toBeLessThanOrEqual(CADENCE.holdMaxMs);
  }
  // (positive witness: the same chip with nothing easing it goes into the cut)
  const never = { eased: false } as HeatCadence;
  const chip = heating({ heat: 1 / 240, cool: 1 / 240 });
  let cut = 0;
  for (let t = 0; t < 600_000; t += 50) if (chip(t, never).imageMs > 40) cut++;
  expect(cut).toBeGreaterThan(0);
});

test("every order of what may happen: 30 only over a cap of 60, each hold whole, the 60 always tried again", () => {
  const EVENTS: Record<string, Chip> = {
    cool: COOL,
    hot: { imageMs: 21, clockMs: 1.2 },
    cut: { imageMs: 50, clockMs: 2.6 },
    paused: { imageMs: 16.6, clockMs: null, judged: false },
    free: { ...COOL, cap: 0 },
  };
  const names = Object.keys(EVENTS);
  const LEN = [8, 25, 100];
  let orders = 0,
    easings = 0;
  const walk = (path: [string, number][]) => {
    if (path.length === 4) {
      orders++;
      const c = new HeatCadence();
      let t = 0,
        from = -1,
        wasCap = 60;
      for (const [e, s] of path) {
        const began = t;
        t = fly(
          c,
          t,
          s,
          () => EVENTS[e]!,
          (cap, now) => {
            const given = EVENTS[e]!.cap ?? 60;
            if (cap !== given && !(cap === 30 && given === 60)) throw new Error(`${JSON.stringify(path)}: ${cap} for ${given}`);
            if (cap === 30 && from < 0) {
              from = now;
              easings++;
              // (the averages follow a change within two or three seconds)
              if (e === "paused" || (e === "cool" && now - began > 3000)) throw new Error(`${JSON.stringify(path)}: eased while ${e}`);
            }
            if (cap === 30 && now - from > CADENCE.holdMaxMs + 50) throw new Error(`${JSON.stringify(path)}: held too long`);
            if (cap !== 30 && from >= 0) {
              if (given === 60 && wasCap === 60 && now - from < CADENCE.holdMs)
                throw new Error(`${JSON.stringify(path)}: a hold cut short`);
              from = -1;
            }
            wasCap = given;
          },
        );
      }
      return;
    }
    for (const e of names) for (const s of LEN) walk([...path, [e, s]]);
  };
  // (the paths of four steps begun by the two the rule starts from; the rest follows from them)
  for (const e of ["cool", "cut"]) for (const s of [25]) walk([[e, s]]);
  expect(orders).toBe(2 * 15 ** 3);
  expect(easings).toBeGreaterThan(1000);
}, 60_000);

test("the player's own cap wins over it", () => {
  expect(effectiveFpsCap({ fpsCap: 60 }, CADENCE.eased)).toBe(60);
  expect(effectiveFpsCap({ fpsCap: 0 }, CADENCE.eased)).toBe(30);
});
