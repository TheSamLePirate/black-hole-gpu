// The Space Shuttle left in flight by its crew (docs/PLAN-NAVETTE-HELICOPTERES.md, N24): its order and its glide alone (src/shuttle/bailout.ts),
// then the whole story on the real controller — two engines lost at T+150 s, no runway within the glide, the seven gone, down in the sea.
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { gliding as glideTo, loftStep, openSea } from "../src/controller/aborts";
import { place } from "../src/controller/ascent";
import { bailFrame, bailOut, bailRefused, bailWatch } from "../src/controller/bailout";
import { fallAir } from "../src/controller/eject";
import { fleet } from "../src/fleet";
import type { Site } from "../src/game/sites";
import { ejectStep } from "../src/game/eject";
import { aboard, BAILOUT, glideStep, HATCH, onShip, POLE_END, startGlide, startJump } from "../src/shuttle/bailout";
import { advanceFrameClock } from "../src/frameclock";
import { launched } from "./helpers/climb";
import { overPlace, resetFlights } from "./helpers/flight";

setDefaultTimeout(400_000);
afterEach(resetFlights);

type V3 = [number, number, number];
const flat = {
  normal: (): V3 => [0, 0, 1],
  height: (p: V3) => p[2],
  alt: (p: V3) => p[2],
  rho: (h: number) => 1.225 * Math.exp(-h / 8500),
  water: () => true,
};
const gliding = (h: number) => startGlide({ p: [0, 0, h], v: [0, 160, -30], fwd: [0, 1, 0], up: [0, 0, 1] });

describe("the glide", () => {
  test("held wings level at its speed, four times and more as far as down; the surface met once", () => {
    const G = gliding(9000);
    G.up = [0.3, 0, 0.95];
    for (let i = 0; i < 600; i++) glideStep(G, 0.1, flat);
    expect(G.up[0]).toBeWithin(-0.01, 0.01);
    expect(Math.hypot(...G.fwd)).toBeCloseTo(1, 6);
    expect(-G.v[1] / G.v[2]).toBeWithin(4, 4.8);
    // (98 m/s at the sea's density: the air thinner, faster)
    expect(Math.hypot(...G.v) * Math.sqrt(flat.rho(G.p[2]) / 1.225)).toBeWithin(94, 102);
    let ends = 0;
    for (let i = 0; i < 6000; i++) if (glideStep(G, 0.1, flat)) ends++;
    expect(ends).toBe(1);
    expect(G.end![2]).toBeWithin(-3, 0);
  });
  test("the seven out before it is too low, from the lowest it is allowed", () => {
    const G = gliding(BAILOUT.floor);
    for (let t = 0; t < BAILOUT.first + (BAILOUT.crew - 1) * BAILOUT.pace; t += 0.1) glideStep(G, 0.1, flat);
    // (three seconds of fall, the canopy's two and a half to fill: some 250 m)
    expect(G.p[2]).toBeGreaterThan(500);
  });
});

test("one gone: from the pole's end, clear of the wing; the canopy under 4 270 m, slow; down on the water", () => {
  const G = gliding(8000);
  expect(aboard(G).phase).toBe("aboard");
  expect(ejectStep(aboard(G), 1, flat)).toEqual([]);
  expect(onShip(G, HATCH)[0]).toBeLessThan(0); // (its left: west, flying north)
  const E = startJump(G);
  expect(Math.hypot(...E.p.map((x, k) => x - onShip(G, POLE_END)[k]!))).toBeLessThan(1e-9);
  let near = 1e9,
    main = 0;
  const phases: string[] = [];
  for (let i = 0; i < 20_000 && E.landedAt === null; i++) {
    const S = { ...G, p: [...G.p] as V3 };
    for (const ph of ejectStep(E, 0.05, flat)) {
      phases.push(ph);
      if (ph === "main") main = E.p[2];
      if (ph === "chute") expect(E.t - E.mainAt!).toBeWithin(2.4, 2.6);
    }
    glideStep(G, 0.05, flat);
    // (the wing's leading edge, its tip: 12 m out, 3 to 10 m behind the middle)
    if (i > 10 && i < 200)
      for (const w of [
        [8, -1, 0],
        [12, -1, -8],
      ] as V3[])
        near = Math.min(near, Math.hypot(...E.p.map((x, k) => x - onShip(S, w)[k]!)));
  }
  expect(phases).toEqual(["main", "chute", "landed"]);
  expect(main).toBeWithin(4000, 4270);
  expect(near).toBeGreaterThan(3);
  expect(E.water).toBe(true);
  expect(E.landedAt!).toBeWithin(400, 900);
  expect(E.seat).toBeNull();
});

test("two engines lost at T+150 s: up on the last one, no runway, the crew out by itself, the seven in the sea, told once each", async () => {
  const w = launched();
  const { c } = w;
  let view = 0,
    landed: boolean | null = null;
  c.onEjectView = () => void view++;
  c.onEjectLanded = (water) => (landed = water);
  await w.at(150);
  expect(c.eject()).toMatch(/tank|réservoir/);
  c.ascentOut();
  c.ascentOut();
  expect(c.ascentNow()!.enginesOut).toEqual([1, 2]);
  await w.on(400, () => !c.ascent);
  expect(await w.on(30, () => !!c.entryRun)).toBe(true);
  expect(c.eject()).toMatch(/under|sous/i);
  expect(await w.on(600, () => !!c.ejection)).toBe(true);
  expect(c.pilot.auto).toBe("none");
  expect(c.ejectInfo()!.start.alt).toBeWithin(8000, 8500);
  expect(c.eject()).toMatch(/already|déjà/);
  // (from here the page steps the run itself — controller/lens.ts —, the craft placed as it glides)
  const seen = { canopies: 0, far: 0 };
  for (let i = 0; i < 30 * 900 && landed === null; i++) {
    advanceFrameClock(1000 / 30);
    c.ejectFrame(1 / 30);
    const I = c.ejectInfo()!;
    seen.canopies = Math.max(seen.canopies, I.crew!.canopies);
    if (i === 30 * 40) {
      expect(I.crew!.out).toBe(4);
      expect(I.phase).toBe("aboard");
      expect(c.ejection!.bail!.crew.filter((q) => q.phase === "fall").length).toBeGreaterThan(0);
    }
  }
  expect(landed as unknown as boolean).toBe(true);
  expect(view).toBe(1);
  const I = c.ejectInfo()!;
  expect(I.crew).toMatchObject({ of: 7, out: 7, canopies: 7, down: 7 });
  expect(I.crash).not.toBeNull();
  expect(I.water).toBe(true);
  // (no one harder down than a parachute lets him)
  const env = fallAir();
  for (const q of c.ejection!.bail!.crew) expect(env.height(q.p)).toBeWithin(-1, 1);
  for (const x of [/hatch|panneau/i, /bail out — |évacuation — /i, /commander is out|commandant est sorti/i])
    expect(w.msgs.filter((m) => x.test(m)).length).toBe(1);
  expect(w.radio.filter((m) => /no runway within|aucune piste à portée/i.test(m)).length).toBe(1);
  // (a new flight: nothing of it left)
  c.newFlight();
  expect(c.ejection).toBeNull();
  expect(c.entrySite).toBeNull();
});

/** a Shuttle alone over the Atlantic, `km` up, at `v` m/s */
const over = (km: number, v = 160, place: [string, number, number] = ["earth", 30, -70]) => {
  const w = overPlace(place[0], place[1], place[2], km, false, "shuttle");
  w.c.airFlight.last = { speed: v } as never;
  return w;
};

test("why the crew cannot leave: each reason, and none under 9 km, slow, over 2.5 km", () => {
  const why = (km: number, v?: number, more: (c: ReturnType<typeof over>["c"]) => void = () => {}, place?: [string, number, number]) => {
    const { c } = over(km, v, place);
    more(c);
    const no = bailRefused(c);
    resetFlights();
    return no;
  };
  for (const [no, km, v, more] of [
    [/crew only/, 8, 160, () => (fleet.active = "f35")],
    [/tank is gone/, 8, 160, () => (fleet.stack = {} as never)],
    [/on the ground/, 8, 160, (c: { rolling: unknown }) => (c.rolling = { body: "earth" })],
    [/on the ground/, 8, 160, (c: { ourLanded: unknown }) => (c.ourLanded = { body: "earth" })],
    [/under .* only/, 9.4, 160],
    [/under .*(m\/s|km\/h|kt) only/, 8, 300],
    [/too low/, 2.3, 160],
  ] as const)
    expect([String(no), why(km, v, more as never) ?? "gone"]).toEqual([String(no), expect.stringMatching(no)]);
  expect(why(8)).toBeNull();
  expect(why(2.7, 260)).toBeNull();
  expect(why(9)).toBeNull();
});

test("the crew told once, under eleven kilometres; gone by itself under 8 400 m, on the autopilot alone", () => {
  for (const [km, auto, told, out] of [
    [12, "entry", 0, false],
    [10, "entry", 1, false],
    [8, "none", 1, false],
    [8, "entry", 1, true],
  ] as const) {
    const { c } = over(km);
    const radio: string[] = [];
    c.onRadio = (m) => void radio.push(m);
    c.pilot.auto = auto;
    c.entryRun = { phase: "glide", site: openSea(place(c)!) } as never;
    for (let i = 0; i < 3 && !c.ejection; i++) bailWatch(c);
    expect([km, auto, radio.filter((m) => /No runway ahead/.test(m)).length, !!c.ejection]).toEqual([km, auto, told, out]);
    resetFlights();
  }
  // (a runway within its glide: nothing said)
  const { c } = over(8);
  c.pilot.auto = "entry";
  c.entryRun = { phase: "glide", site: { ...openSea(place(c)!), name: "Somewhere", lat: 30, lon: -70.1 } } as never;
  bailWatch(c);
  expect([c.ejection ?? null, (c.entryRun as { told?: boolean } | null)!.told]).toEqual([null, undefined]);
  // (none near the Earth, nothing to say)
  const m = over(8, 160, ["moon", 0.7, 23.5]).c;
  m.entryRun = { phase: "glide", site: openSea(place(c)!) } as never;
  expect(() => bailWatch(m)).not.toThrow();
});

test("the hatch blown: the craft let go of, held as it glides, seen from its left; each gone at his time, moved from the next frame on", () => {
  const { c, msgs } = over(8);
  const radio: string[] = [];
  c.onRadio = (m) => void radio.push(m);
  c.pilot.throttle = 1;
  c.pilot.engineNow = 1;
  c.pilot.auto = "entry";
  c.entryRun = { phase: "glide" } as never;
  c.jetModes = { ...c.jetModes, ap: true } as never;
  c.s.shipMount = "cockpit";
  let cleared = 0;
  const clear = c.clearAircraftModes.bind(c);
  c.clearAircraftModes = (...a: never[]) => (cleared++, clear(...(a as [])));
  expect(bailOut(c)).toBeNull();
  expect<unknown[]>([cleared, c.pilot.auto, c.pilot.throttle, c.pilot.engineNow, c.entryRun, c.s.shipMount, c.outside.yaw]).toEqual([
    1,
    "none",
    0,
    0,
    null,
    "around",
    62,
  ]);
  expect(radio.length).toBe(1);
  const R = c.ejection!;
  const B = R.bail!;
  expect(typeof c.puppet).toBe("function");
  // (where the frame draws it: on its glide)
  c.puppetStep();
  expect(Math.hypot(...c.netOwn()!.p.map((x, k) => x - B.G.p[k]!))).toBeLessThan(1);
  const env = fallAir();
  const dt = 1 / 30;
  const out: number[] = [];
  let hatch = 0;
  let first: V3 | null = null;
  for (let i = 0; i < 30 * 75; i++) {
    c.pilot.throttle = c.pilot.engineNow = 0.5;
    const gone = B.gone;
    bailFrame(c, R, dt);
    expect(c.pilot.throttle + c.pilot.engineNow).toBe(0);
    if (B.hatch && !hatch) hatch = R.t;
    if (B.hatch && R.t > hatch + 5 && !first) first = [...B.hatch.p];
    for (const q of B.crew.slice(B.gone)) {
      expect(q.phase).toBe("aboard");
      expect(q.p).toEqual(onShip(B.G, HATCH));
      expect(q.v).toEqual(B.G.v);
    }
    if (B.gone > gone) {
      expect(B.gone).toBe(gone + 1);
      out.push(R.t);
      // (at the pole's end this frame, not yet moved)
      const l = onShip(B.G, POLE_END);
      expect(Math.hypot(...B.crew[gone]!.p.map((x, k) => x - l[k]!))).toBeLessThan(1e-6);
      expect(B.crew[gone]!.t).toBe(0);
    }
  }
  expect(hatch).toBeWithin(BAILOUT.hatch, BAILOUT.hatch + 0.05);
  out.forEach((x, k) => expect(x).toBeWithin(BAILOUT.first + k * BAILOUT.pace, BAILOUT.first + k * BAILOUT.pace + 0.05));
  expect(out.length).toBe(7);
  expect(R.E).toBe(B.crew[6]!);
  // (the hatch five seconds on: well under the glide, not carried with it)
  expect(env.alt(B.hatch!.p)).toBeLessThan(env.alt(B.G.p) - 1000);
  expect(first).not.toBeNull();
  // (down to the sea: the commander's canopy and his landing said, not the others'; the time sped up under it, once the last is out)
  let slow = 0,
    fast = 0;
  for (let i = 0; i < 30 * 600 && R.E.landedAt === null; i++) {
    const was = R.E.t;
    bailFrame(c, R, dt);
    const x = (R.E.t - was) / dt;
    const up = env.height(R.E.p);
    if (R.E.mainAt !== null && R.E.t - R.E.mainAt < 14) slow = Math.max(slow, x);
    if (R.E.mainAt !== null && R.E.t - R.E.mainAt > 20 && up > 200) fast = Math.max(fast, x);
    if (up < 100 && R.E.landedAt === null) slow = Math.max(slow, x);
  }
  expect([Math.round(slow), Math.round(fast), R.fast]).toEqual([1, 8, true]);
  for (let i = 0; i < 30 * 300 && !B.G.end; i++) bailFrame(c, R, dt);
  expect(R.crash!.p).toEqual(B.G.p);
  const said = (x: RegExp) => msgs.filter((m) => x.test(m)).length;
  expect(
    [/Canopy out/, /In the water/, /On the ground/, /Under the canopy/, /orbiter is in the sea/, /orbiter crashed/, /\d of 7 out/].map(
      said,
    ),
  ).toEqual([1, 1, 0, 1, 1, 0, 6]);
  // (gone under the sea with its glide's end)
  c.puppetStep();
  expect(Math.hypot(...c.netOwn()!.p.map((x, k) => x - B.G.p[k]!))).toBeWithin(55, 65);
});

test("the surface near, those left all go at once — not before the pole is out", () => {
  const { c } = over(3);
  expect(bailOut(c)).toBeNull();
  const R = c.ejection!;
  const B = R.bail!;
  const env = fallAir();
  const down = env.normal(B.G.p).map((x) => -x * (env.height(B.G.p) - 390)) as V3;
  B.G.p = B.G.p.map((x, k) => x + down[k]!) as V3;
  B.G.v = [0, 0, 0];
  for (let i = 0; i < 30 * 3.9; i++) bailFrame(c, R, 1 / 30);
  expect([B.gone, env.height(B.G.p) < 400]).toEqual([0, true]);
  for (let i = 0; i < 9; i++) bailFrame(c, R, 1 / 30);
  expect(B.gone).toBe(7);
});

test("the glide's nose ten degrees over its way, square to its top; its clock", () => {
  const G = gliding(6000);
  G.fwd = [0.4, 0.9, 0.1];
  for (let i = 0; i < 400; i++) {
    glideStep(G, 0.1, flat);
    expect(Math.abs(G.fwd[0] * G.up[0] + G.fwd[1] * G.up[1] + G.fwd[2] * G.up[2])).toBeLessThan(1e-9);
  }
  expect(G.t).toBeCloseTo(40, 6);
  const v = Math.hypot(...G.v);
  expect((Math.acos((G.fwd[0] * G.v[0] + G.fwd[1] * G.v[1] + G.fwd[2] * G.v[2]) / v) * 180) / Math.PI).toBeWithin(9, 11);
  expect(glideStep(G, 0, flat)).toBe(false);
});

describe("where a glide goes, one engine left", () => {
  /** a craft `h` m up, `v` m/s over the ground on `course` [°], climbing at `vr` */
  const at = (lat: number, lon: number, h: number, v: number, course: number, vr = 0) => {
    const { c } = over(h / 1000, 160, ["earth", lat, lon]);
    const p = place(c)!;
    const a = (course * Math.PI) / 180;
    const way = p.north.map((x, k) => x * Math.cos(a) + p.east[k]! * Math.sin(a));
    return { ...p, h, v: p.g.map((x, k) => x + way[k]! * v + p.up[k]! * vr) as V3 };
  };
  const here = (d: number, course: number): Site => {
    const a = (course * Math.PI) / 180;
    return {
      body: "earth",
      name: `${d}`,
      lat: 35 + (d * Math.cos(a)) / 111e3,
      lon: -70 + (d * Math.sin(a)) / (111e3 * 0.819),
      rwy: 45,
      runway: true,
      elev: 0,
    };
  };
  test("a runway neither beyond its reach, nor under it, nor too far aside; the one with the most to spare", () => {
    const p = at(35, -70, 70e3, 2130, 45);
    // (its reach: 370 km)
    const ok = (d: number, off: number) => glideTo(p, [here(d, 45 + off)])?.name ?? null;
    expect([ok(300e3, 0), ok(600e3, 0), ok(90e3, 0), ok(300e3, 60), ok(200e3, 28), ok(200e3, 40)]).toEqual([
      "300000",
      null,
      null,
      null,
      "200000",
      null,
    ]);
    expect(glideTo(p, [here(200e3, 45), here(300e3, 45), here(355e3, 45)])?.name).toBe("300000");
    const S = openSea(p);
    expect(S.name).toBe("Open sea");
    expect((S.lat - 35) * 111).toBeWithin(180, 230);
    expect(S.rwy!).toBeWithin(44, 49);
  });
  test("its way in a contingency: up while it climbs, turned towards a runway within reach, straight again before the cut", () => {
    const ship = () => ({ th: 0.5 }) as never as Parameters<typeof loftStep>[0];
    const run = (p: Parameters<typeof loftStep>[1], s = 200) => {
      const A = ship();
      let r = loftStep(A, p, 0);
      for (let i = 0; i < s; i++) r = loftStep(A, p, 0.1);
      const flat3 = p.v.map((x, k) => x - p.g[k]! - (p.v[0] * p.up[0] + p.v[1] * p.up[1] + p.v[2] * p.up[2]) * p.up[k]!);
      const l = Math.hypot(...flat3);
      return {
        ...r,
        aside:
          (Math.acos(
            Math.min(
              1,
              flat3.reduce((t, x, k) => t + (x / l) * r.out[k]!, 0),
            ),
          ) *
            180) /
          Math.PI,
      };
    };
    // (off Carolina, flying north-east: Cherry Point and the coast on its left)
    const up = run(at(33.5, -74, 80e3, 1850, 45, 300));
    expect((up.th * 180) / Math.PI).toBeCloseTo(30, 1);
    expect(up.aside).toBeWithin(5, 45.1);
    expect(up.over).toBe(false);
    // (at the air's edge it climbs no more)
    expect(run(at(33.5, -74, 105e3, 1850, 45, 300)).th).toBeCloseTo(0, 3);
    // (mid-ocean: no runway to turn to)
    expect(run(at(35, -40, 80e3, 1850, 45, 300)).aside).toBeLessThan(0.1);
    // (falling, far over the height of the cut: still turned; near it: straight)
    const high = run(at(33.5, -74, 100e3, 1850, 45, -50));
    expect(high.aside).toBeGreaterThan(5);
    expect(high.over).toBe(false);
    const near = run(at(33.5, -74, 63e3, 1850, 45, -60));
    expect([near.aside < 1, near.over]).toEqual([true, false]);
    expect(run(at(33.5, -74, 60.5e3, 1850, 45, -200)).over).toBe(true);
    // (climbing at that height: not over)
    expect(run(at(33.5, -74, 55e3, 1850, 45, 10)).over).toBe(false);
  });
});
