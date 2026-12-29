import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { captureCraft, checkCraft, restoreCraft } from "../src/controller/craftsave";
import { planeOf } from "../src/controller/ascent";
import { fleet } from "../src/fleet";
import { ourGroundPose } from "../src/game/place";
import { boosterLeft, fullStack, stackPieces, stackPush, withStack } from "../src/shuttle/stack";
import { MASS } from "../src/shuttle/ascent";
import { VESSELS } from "../src/vessels";
import { flight, resetFlights } from "./helpers/flight";

// The Space Shuttle launched in the game (docs/PLAN-NAVETTE-HELICOPTERES.md N6b — src/controller/ascent.ts): the real controller, frame by
// frame, from the count to the cut-off, the tank let go, its orbital engines asked for the rest — to several orbits, by hand, saved on the way.
setDefaultTimeout(400_000);
afterAll(resetFlights);

type V3 = [number, number, number];
const launch = (goal: { altKm: number | null; incDeg: number | null } = { altKm: null, incDeg: null }) => {
  const run = flight(ourGroundPose("earth", 28.615, -80.69, 0), false, "shuttle");
  const radio: string[] = [];
  run.c.onRadio = (m) => radio.push(m);
  run.c.launchGoal = goal;
  run.c.padPlace("lc39a");
  run.c.padDo("start", { from: 31 });
  return { ...run, radio };
};
type L = ReturnType<typeof launch>;
/** frames of 1/30 s, the pad's and the pieces' with them, as the scene steps them (sim.ts); stops once `until` */
const fly = (w: L, s: number, until?: () => boolean) => {
  for (let i = 0; i < Math.round(s * 30); i++) {
    w.fly(1 / 30);
    w.c.padStep(1 / 30);
    w.c.ascentLoose(1 / 30);
    if (until?.()) return true;
  }
  return false;
};
const circling = (w: L) => w.msgs.find((m) => /^(Circularize|Circulariser)/.test(m));

describe("the Shuttle's stack", () => {
  test("its mass at the lift-off, the boosters' propellant gone at their burn-out", () => {
    const kg = stackPieces(fullStack()).reduce((a, p) => a + p.m, 0);
    // (NASA's reference: 2 030 t with an orbiter of 98 t)
    expect(kg / 1000 + 98.5).toBeGreaterThan(2015);
    expect(kg / 1000 + 98.5).toBeLessThan(2050);
    expect(boosterLeft(0) / 1000).toBeCloseTo(1013, -1);
    expect(boosterLeft(121)).toBe(0);
    expect(stackPieces({ tank: null, boost: null })).toEqual([]);
  });
  test("the push goes through the centre of mass; the engines' cant is under the nose", () => {
    const own = {
      mass: 98.5e3,
      com: [0, 2.6, -2.7] as V3,
      I: [
        [9e6, 0, 0],
        [0, 9e6, 0],
        [0, 0, 1.2e6],
      ],
    };
    for (const s of [
      { tank: MASS.propellant * 0.75, boost: null },
      { tank: 40e3, boost: null },
    ]) {
      const w = withStack(own, s);
      const p = stackPush(s, 3, 100, 0, w.com);
      const cant = (Math.atan2(-p.dir[1], p.dir[2]) * 180) / Math.PI;
      expect(cant).toBeGreaterThan(8);
      expect(cant).toBeLessThan(18);
      // (the tensor symmetric, larger than the orbiter's)
      expect(w.I[1][2]).toBeCloseTo(w.I[2][1], 3);
      expect(w.I[0][0]).toBeGreaterThan(9e6);
    }
    expect(stackPush({ tank: 0, boost: null }, 3, 100, 0, [0, 0, 0]).F).toBe(0);
  });
  test("an orbit's plane through the pad: its tilt, north-east; under the pad's latitude, due east", () => {
    const up: V3 = [Math.cos(0.5), 0, Math.sin(0.5)],
      north: V3 = [-Math.sin(0.5), 0, Math.cos(0.5)],
      east: V3 = [0, 1, 0],
      g: V3 = [0, 408, 0];
    const P = planeOf({ up, north, east, g }, [0, 0, 1], 51.6);
    expect((Math.acos(P.N[2]) * 180) / Math.PI).toBeCloseTo(51.6, 6);
    expect(P.az).toBeGreaterThan(0);
    expect(P.az).toBeLessThan(Math.PI / 4);
    const least = planeOf({ up, north, east, g }, [0, 0, 1], 10);
    expect(least.incDeg).toBeCloseTo((0.5 * 180) / Math.PI, 6);
    expect(least.az).toBeCloseTo(Math.PI / 2, 6);
  });
});

describe("the Shuttle's launch, on the real controller", () => {
  for (const [altKm, incDeg] of [
    [230, 28.6],
    [300, 51.6],
    [550, 28.6],
  ] as const)
    test(`to ${altKm} km, ${incDeg}°: 3 g at most, the orbit within 3 km, the tank and the boosters let go`, () => {
      const w = launch({ altKm, incDeg });
      const { c } = w;
      let g = 0,
        q = 0,
        loose = 0;
      const gone = new Set<string>();
      let last = c.ascentNow();
      expect(
        fly(w, 640, () => {
          const n = c.ascentNow();
          if (n) (last = n), (g = Math.max(g, n.g)), (q = Math.max(q, n.q));
          loose = Math.max(loose, c.loose.length);
          for (const x of c.loose) gone.add(x.id);
          return !!circling(w);
        }),
      ).toBe(true);
      const said = circling(w)!;
      console.log(
        `    ${said} · ${g.toFixed(2)} g · ${(q / 1e3).toFixed(1)} kPa · cut at ${(last!.t - 18).toFixed(0)} s, ${(100 * last!.tank).toFixed(1)} % left · ${(last!.apoapsis / 1e3).toFixed(1)} × ${(last!.periapsis / 1e3).toFixed(1)} km`,
      );
      expect(Math.abs(Number(/\((\d+) km\)/.exec(said)![1]) - altKm)).toBeLessThanOrEqual(3);
      expect(last!.incDeg).toBeCloseTo(incDeg, 0);
      expect(g).toBeLessThan(3.05);
      expect(q).toBeLessThan(33e3);
      expect(last!.tank).toBeGreaterThan(0.005);
      // (the two boosters, in the sea by then; the tank)
      expect(loose).toBe(2);
      expect([...gone].sort()).toEqual(["shuttle-srb", "shuttle-tank"]);
      expect(c.airFlight.failure).toBeNull();
      expect(fleet.stack).toBeNull();
      expect(c.pilot.auto).toBe("node");
      // (Houston's calls, once each, in their order)
      const calls = [
        "tower",
        "roll programme",
        "throttling down",
        "throttle up",
        "booster separation",
        "press to MECO",
        "heads up",
        "three g",
        "MECO: main",
        "tank separation",
      ];
      const at = calls.map((x) => w.radio.findIndex((m) => m.toLowerCase().includes(x.toLowerCase())));
      expect(at.every((i) => i >= 0)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      resetFlights();
    });

  test("let go (⌫) and taken up again: the pilot's attitude held, the engines on their schedule, the orbit still met", () => {
    const w = launch();
    const { c } = w;
    fly(w, 31 + 200);
    c.releaseFlight();
    expect(c.pilot.auto).toBe("none");
    expect(c.ascentNow()).toMatchObject({ auto: false, stage: "engines" });
    const was = c.ascentNow()!;
    fly(w, 10);
    const n = c.ascentNow()!;
    expect(n.speed).toBeGreaterThan(was.speed + 80);
    expect(c.pilotAutoCmd("hover").said).toMatch(/climbing|monte/);
    expect(c.pilot.auto).toBe("none");
    c.pilotAutoCmd("takeoff");
    expect(c.ascentNow()!.auto).toBe(true);
    expect(c.switchVessel("ranger")).toMatch(/climbing|monte/);
    expect(fly(w, 400, () => !!circling(w))).toBe(true);
    expect(Math.abs(Number(/\((\d+) km\)/.exec(circling(w)!)![1]) - 300)).toBeLessThanOrEqual(5);
    resetFlights();
  });

  test("the bolts gone: what the pad left is put away, the guidance has it; the pieces go one after another", () => {
    const w = launch();
    const { c } = w;
    fly(w, 5);
    // (whatever a player had set on the pad)
    Object.assign(c, {
      gearDown: true,
      gearExt: 1,
      landed: true,
      rolling: { runway: null } as never,
      loose: [{ id: "shuttle-tank" }] as never,
    });
    Object.assign(c.pilot, { throttle: 0.7, hold: "prograde", auto: "takeoff" });
    fleet.stack = null;
    c.ascentStart();
    expect(c.ascent).toMatchObject({ t: 0.3, cut: null, altKm: 300, down: 0 });
    expect(fleet.stack as unknown).toEqual({ ...fullStack(), boost: 0.3 });
    expect(c.ourLanded).toBeNull();
    expect([c.landed, c.rolling, c.gearDown, c.gearExt, c.loose.length]).toEqual([false, null, false, 0, 0]);
    expect([c.pilot.throttle, c.pilot.hold, c.pilot.auto] as unknown[]).toEqual([0, "none", "takeoff"]);
    // (a frame of no time burns nothing; one of a second burns a second's flow, its own share)
    const f = { att: null, push: { F: 1, flow: 1000 } as never, level: 0.5, rate: 0 };
    const S = () => fleet.stack!;
    const full = S().tank!;
    c.ascentBurnt(f, 0);
    c.ascentBurnt(f, -1);
    expect([c.ascent!.t, S().tank]).toEqual([0.3, full]);
    c.ascentBurnt(f, 1);
    expect(c.ascent!.t).toBeCloseTo(1.3, 9);
    expect(S().boost).toBeCloseTo(1.3, 9);
    expect(S().tank).toBeCloseTo(full - 500, 6);
    // (the boosters at 123.5 s: two of them, out to their own sides; the tank stays — each parting heard aboard at once)
    const { air } = c.pads;
    const heard = () => air.ear.takeAll(air.t);
    c.ascentBurnt(f, 122);
    expect(c.loose.length).toBe(0);
    air.ear.step({ t: air.t, at: [0, 0, 0], srb: 1, ssme: 1, air: 1 });
    c.ascentBurnt(f, 0.3);
    expect(heard()).toEqual(["separation"]);
    expect(S().boost).toBeNull();
    expect(c.loose.map((x) => x.id)).toEqual(["shuttle-srb", "shuttle-srb"]);
    expect(S().tank).toBeGreaterThan(0);
    // (the tank 18 s after the cut-off, then the way round the orbit is the autopilot's)
    c.ascent!.cut = c.ascent!.t;
    c.pilot.throttle = 0.4;
    c.ascentBurnt(f, 17.9);
    expect(c.ascent).not.toBeNull();
    expect(heard()).toEqual([]);
    c.ascentBurnt(f, 0.2);
    expect(heard()).toEqual(["tank"]);
    expect(c.loose.map((x) => x.id)).toEqual(["shuttle-srb", "shuttle-srb", "shuttle-tank"]);
    expect([c.ascent, fleet.stack, c.pilot.throttle] as unknown[]).toEqual([null, null, 0]);
    expect(c.heightGoal).toEqual({ body: "earth", altKm: 300 });
    expect(["circularize", "node"]).toContain(c.pilot.auto);
    resetFlights();
  });

  test("each piece goes at its instant, not in a frame of no time; the view about it stays where it is", () => {
    const w = launch();
    const { c } = w;
    fly(w, 31 + 1);
    const f = { att: null, push: { F: 0, flow: 0 } as never, level: 0, rate: 0 };
    c.ascent!.t = 124;
    c.ascentBurnt(f, 0);
    expect(c.loose.length).toBe(0);
    c.ascent!.t = 123;
    c.ascentBurnt(f, 0.5);
    expect(c.loose.length).toBe(2);
    Object.assign(c.ascent!, { cut: 200, t: 217 });
    // (the eye 100 m to the craft's left, level with its middle: yaw 90° on its own axes)
    c.s.shipMount = "around";
    Object.assign(c.outside, { yaw: 12, pitch: 34, dist: 56 });
    const at = VESSELS.shuttle.centre as V3;
    c.lastPose = { eye: [at[0] + 100, at[1], at[2]], aim: at };
    c.ascentBurnt(f, 1);
    expect(c.ascent).toBeNull();
    expect(c.outside.dist).toBeCloseTo(100, 6);
    expect(c.outside.yaw).toBeCloseTo(90, 6);
    expect(c.outside.pitch).toBeCloseTo(0, 6);
    resetFlights();
  });

  test("the tank let go under the pilot's hand: no autopilot takes over", () => {
    const w = launch();
    const { c } = w;
    fly(w, 31 + 1);
    c.releaseFlight();
    Object.assign(c.ascent!, { cut: 1, t: 60 });
    fleet.stack!.boost = null;
    c.ascentBurnt({ att: null, push: { F: 0, flow: 0 } as never, level: 0, rate: 0 }, 0.1);
    expect([c.ascent, c.pilot.auto] as unknown[]).toEqual([null, "none"]);
    resetFlights();
  });

  test("the stack's pieces: the tank's shell with what is left in it, the boosters while they hang", () => {
    const shell = stackPieces({ tank: 0, boost: null });
    expect(shell.length).toBe(1);
    const half = stackPieces({ tank: 100e3, boost: null });
    expect(half.length).toBe(3);
    expect(half.reduce((a, p) => a + p.m, 0) - shell[0]!.m).toBeCloseTo(100e3, 3);
    // (the oxygen, six parts in seven, forward of the hydrogen)
    expect(half[1]!.m / half[2]!.m).toBeGreaterThan(5);
    expect(half[1]!.com[2]).toBeGreaterThan(half[2]!.com[2]);
    expect(stackPieces({ tank: 0, boost: 10 }).length).toBe(3);
    expect(stackPieces({ tank: null, boost: 10 }).length).toBe(2);
  });

  test("saved on the boosters and after them, taken up where it was; a save not an ascent's is refused", () => {
    for (const s of [60, 240]) {
      const w = launch();
      const { c } = w;
      fly(w, 31 + s);
      const b = JSON.parse(JSON.stringify(captureCraft(c)));
      const before = { t: c.ascent!.t, stack: { ...fleet.stack! } };
      expect(checkCraft(b)).not.toBeNull();
      c.ascentEnd();
      restoreCraft(c, b);
      expect(c.ascent!.t).toBeCloseTo(before.t, 6);
      expect(fleet.stack).toEqual(before.stack);
      c.pilot.auto = "none";
      c.ascentFly(true);
      expect(fly(w, 560, () => !!circling(w))).toBe(true);
      expect(Math.abs(Number(/\((\d+) km\)/.exec(circling(w)!)![1]) - 300)).toBeLessThanOrEqual(5);
      for (const [k, v] of [
        ["t", -3],
        ["altKm", 100],
        ["N", [2, 0, 0]],
        ["cut", -5],
        ["stack", { tank: 1e5, boost: b.ascent.t - 0.5 }],
        ["stack", { tank: 1e9, boost: null }],
        ["stack", { tank: 1e5, boost: 90 }],
      ] as const)
        expect(checkCraft({ ...b, ascent: { ...b.ascent, [k]: v } })).toBeNull();
      // (its bounds are its own)
      for (const altKm of [185, 600]) expect(checkCraft({ ...b, ascent: { ...b.ascent, altKm } })).not.toBeNull();
      const exact = { ...b.ascent, t: 60.5, cut: null };
      expect(checkCraft({ ...b, ascent: { ...exact, stack: { tank: 1e5, boost: 60 } } })).toBeNull();
      expect(checkCraft({ ...b, ascent: { ...exact, stack: { tank: 1e5, boost: 60.25 } } })).not.toBeNull();
      resetFlights();
    }
  });
});
