// The Space Shuttle's systems (src/shuttle/systems.ts): their figures against the Shuttle Crew Operations Manual's, each failure's effect and
// its way out — by the checklist's action, by the crew's own switches —, a save read back.
import { describe, expect, test } from "bun:test";
import {
  alarm,
  APU,
  apuReady,
  at,
  bayPowered,
  bayReady,
  CELL,
  checkOrbiter,
  configure,
  discharge,
  freshOrbiter,
  HYD,
  lights,
  move,
  type OrbiterFault,
  type OrbiterIn,
  type OrbiterPhase,
  type OrbiterState,
  power,
  safe,
  settle,
  silence,
  stepOrbiter,
  strike,
  SWITCHES,
} from "../src/shuttle/systems";

const at0 = (phase: OrbiterPhase): OrbiterIn => ({
  dt: 1,
  phase,
  h: phase === "orbit" ? 350e3 : phase === "ascent" ? 60e3 : phase === "entry" ? 60e3 : 3,
  bay: false,
  effort: 0,
  engines: phase === "ascent" ? [1, 1, 1] : [0, 0, 0],
  faults: [],
  spend: true,
});
const begun = (phase: OrbiterPhase): OrbiterState => {
  const S = freshOrbiter();
  configure(S, phase);
  settle(S);
  return S;
};
/** `s` seconds, `dt` at a time */
const run = (S: OrbiterState, i: OrbiterIn, s: number, dt = 1) => {
  let out = stepOrbiter(S, { ...i, dt });
  for (let t = dt; t < s; t += dt) out = stepOrbiter(S, { ...i, dt });
  return out;
};

describe("the electricity", () => {
  test("a cell: 32.5 V at 2 kW, 27.5 V at 12 kW — 61.5 A, 436 A", () => {
    expect(CELL.open - CELL.drop * 2).toBeCloseTo(32.5, 6);
    expect(CELL.open - CELL.drop * 12).toBeCloseTo(27.5, 6);
  });
  test("about 14 kW on orbit, 21 kW in the climb, the buses within 27 to 32 V, the cells under their 12 kW", () => {
    const orbit = power(begun("orbit"), "orbit");
    const climb = power(begun("ascent"), "ascent");
    expect(orbit.total).toBeGreaterThan(12);
    expect(orbit.total).toBeLessThan(16);
    expect(climb.total).toBeGreaterThan(16);
    expect(climb.total).toBeLessThan(23);
    for (const P of [orbit, climb])
      for (const k of [0, 1, 2]) {
        expect(P.main[k]!).toBeGreaterThan(27);
        expect(P.main[k]!).toBeLessThan(32.5);
        expect(P.ac[k]!).toBe(117);
        expect(P.kW[k]!).toBeLessThan(CELL.max);
      }
  });
  test("a cell shut down kills its bus and what it feeds; tied to its neighbour, the bus lives again", () => {
    const S = begun("orbit");
    move(S, "electrical/fc/reactant-valve-status", 0);
    let o = run(S, at0("orbit"), 2);
    expect(o.power.main[0]).toBe(0);
    expect(o.power.ac[0]).toBe(0);
    expect(o.power.ess[0]!).toBeGreaterThan(24);
    expect(S.lit).toContain("main-bus-undervolt");
    expect(S.lit).toContain("fuel-cell-reac");
    move(S, "electrical/bus/tie-switch", 1);
    move(S, "electrical/bus[1]/tie-switch", 1);
    o = run(S, at0("orbit"), 2);
    expect(o.power.main[0]!).toBeGreaterThan(27);
    expect(o.power.main[0]).toBe(o.power.main[1]);
    expect(o.power.kW[0]).toBe(0);
    expect(S.lit).not.toContain("main-bus-undervolt");
  });
  test("five pairs of tanks: two weeks at the orbit's power", () => {
    const S = begun("orbit");
    bayReady(S, true);
    run(S, { ...at0("orbit"), bay: true }, 10 * 86400, 600);
    const left = S.h2.reduce((a, b) => a + b, 0) / (5 * 41.7);
    expect(left).toBeGreaterThan(0.15);
    expect(left).toBeLessThan(0.45);
    expect(S.lit).toEqual([]);
  });
});

describe("the auxiliary power units", () => {
  test("started, they carry 3 000 psi in seconds; ready only with their switches set", () => {
    const S = begun("pad");
    expect(apuReady(S, 0)).toBe(false);
    for (const k of ["apu-controller-power", "fuel-valve-status", "boiler-power-status", "boiler-N2-valve-status"])
      move(S, `apu/apu/${k}`, 1);
    expect(apuReady(S, 0)).toBe(true);
    move(S, "apu/apu/apu-operate", 1);
    run(S, at0("pad"), 15);
    expect(S.apus[0].speed).toBeGreaterThan(APU.low);
    expect(S.hyd[0].psi).toBeCloseTo(HYD.low, -2);
    move(S, "apu/apu/hyd-pump-pressure-select", 1);
    run(S, at0("pad"), 15);
    expect(S.hyd[0].psi).toBeGreaterThan(2900);
    expect(S.hyd[1].psi).toBeLessThan(100);
  });
  test("ninety minutes and more of hydrazine; without its boiler the oil passes 290 °F in minutes, the unit is lost", () => {
    const S = begun("entry");
    S.apus[0].fuel = APU.fuel;
    run(S, at0("entry"), 90 * 60, 10);
    expect(S.apus[0].fuel).toBeGreaterThan(5);
    expect(S.apus[0].oil).toBeLessThan(270);
    const T = begun("entry");
    move(T, "apu/apu/boiler-power-status", 0);
    run(T, at0("entry"), 90);
    expect(T.lit).toContain("apu-temp");
    run(T, at0("entry"), 300);
    expect(T.apus[0].dead).toBe(true);
    expect(T.hyd[0].psi).toBeLessThan(HYD.ok);
  });
  test("three systems, two, one, none: the surfaces' authority, the brakes, the nose wheel", () => {
    const S = begun("entry");
    let e = run(S, at0("entry"), 5).effects;
    expect([e.hyd, e.surfaces, e.brakes, e.steer]).toEqual([3, 1, 1, true]);
    for (const [k, want] of [
      [2, [2, 0.9, 1, true]],
      [1, [1, 0.55, 0.5, true]],
      [0, [0, 0, 0, false]],
    ] as const) {
      move(S, `apu/apu${k ? `[${k}]` : ""}/apu-operate`, 0);
      e = run(S, at0("entry"), 30).effects;
      expect([e.hyd, e.surfaces, e.brakes, e.steer]).toEqual([...want] as never);
    }
    expect(S.lit).toContain("hyd-press");
  });
});

describe("the heat", () => {
  test("the radiators hold the orbit's heat; the doors shut, the evaporator drinks the water, and then the loops warm", () => {
    const S = begun("orbit");
    bayReady(S, true);
    const w0 = S.supply;
    run(S, { ...at0("orbit"), bay: true }, 6 * 3600, 30);
    expect(S.freon[0].out).toBeLessThan(45);
    expect(S.supply).toBeGreaterThanOrEqual(w0);
    const T = begun("orbit");
    move(T, "atcs/fes-hi-load-status", 1);
    run(T, at0("orbit"), 6 * 3600, 30);
    expect(T.freon[0].out).toBeLessThan(45);
    expect(T.supply).toBeLessThan(w0);
    T.supply = 0;
    run(T, at0("orbit"), 1800, 10);
    expect(T.lit).toContain("freon-loop");
  });
  test("low in the air the ammonia takes over, half an hour a tank", () => {
    const S = begun("entry");
    const i = { ...at0("entry"), h: 5000 };
    run(S, i, 20 * 60, 10);
    expect(S.freon[0].out).toBeLessThan(45);
    expect(S.nh3[0]).toBeGreaterThan(0);
    run(S, i, 40 * 60, 10);
    expect(S.nh3[0]).toBe(0);
  });
  test("without a heater, half a day of cold keeps a unit from starting", () => {
    const S = begun("orbit");
    bayReady(S, true);
    for (const s of ["A", "B"]) move(S, `apu/apu/tank-heater-${s}-status`, 0);
    run(S, { ...at0("orbit"), bay: true }, 6 * 3600, 60);
    expect(S.warm.apuTank[0]).toBeLessThan(35);
    expect(S.warm.apuTank[1]).toBeGreaterThan(60);
    expect(S.lit).toContain("apu-temp");
    for (const k of ["apu-controller-power", "fuel-valve-status", "apu-operate"]) move(S, `apu/apu/${k}`, 1);
    run(S, at0("orbit"), 20);
    expect(S.apus[0].speed).toBe(0);
  });
});

describe("the cabin", () => {
  test("held at 14.7 psi, 3.2 of oxygen, for a day", () => {
    const S = begun("orbit");
    bayReady(S, true);
    run(S, { ...at0("orbit"), bay: true }, 86400, 60);
    expect(S.cabin.o2 + S.cabin.n2).toBeCloseTo(14.7, 1);
    expect(S.cabin.o2).toBeCloseTo(3.2, 1);
    expect(S.cabin.co2).toBeCloseTo(2.5, 1);
  });
  test("a leak outruns the regulators, its light comes on; the supply shut, the oxygen alone sinks slowly", () => {
    const S = begun("orbit");
    run(S, { ...at0("orbit"), faults: [{ kind: "cabinLeak", unit: 0 }] }, 1800, 5);
    expect(S.lit).toContain("cabin-atm");
    expect(S.cabin.rate).toBeLessThan(0);
    const T = begun("orbit");
    move(T, "eclss/oxygen/sys1-o2-supply-valve-status", 0);
    move(T, "eclss/nitrogen/sys1-n2-supply-valve-status", 0);
    run(T, at0("orbit"), 12 * 3600, 60);
    expect(T.cabin.o2).toBeLessThan(2.8);
    expect(T.cabin.n2).toBeCloseTo(11.5, 3);
  });
});

describe("the failures", () => {
  const cases: [OrbiterFault, OrbiterPhase, string][] = [
    [{ kind: "fuelCell", unit: 1 }, "orbit", "main-bus-undervolt"],
    [{ kind: "apu", unit: 0 }, "entry", "hyd-press"],
    [{ kind: "freon", unit: 0 }, "orbit", "freon-loop"],
    [{ kind: "avFire", unit: 2 }, "orbit", "avbay-cabin-air"],
    [{ kind: "gpc", unit: 1 }, "entry", "gpc-hardware-fault"],
    [{ kind: "gpc", unit: 0 }, "orbit", "gpc-hardware-fault"],
  ];
  for (const [f, phase, light] of cases)
    test(`${f.kind}: its light and the master alarm; its action ends it, the light goes`, () => {
      const S = begun(phase);
      const i = { ...at0(phase), bay: phase === "orbit" };
      if (i.bay) bayReady(S, true);
      run(S, i, 30);
      expect(S.lit).toEqual([]);
      strike(S, f);
      let o = run(S, { ...i, faults: [f] }, 120);
      expect(S.lit).toContain(light);
      expect(alarm(S)).toBe(true);
      silence(S);
      expect(alarm(S)).toBe(false);
      expect(o.effects.safed).toEqual([]);
      safe(S, o.power, f);
      o = run(S, { ...i, faults: [f] }, 5);
      expect(o.effects.safed).toEqual([f]);
      run(S, i, 1800);
      // (a unit lost stays lost: its system's pressure, two others carrying the craft)
      expect(S.lit).toEqual(f.kind === "apu" ? ["hyd-press"] : []);
    });
  test("a bottle is fired armed only, once", () => {
    const S = begun("orbit");
    expect(discharge(S, 0)).toBe(false);
    move(S, "fire-suppression/avbay-1-arm-switch", 1);
    expect(discharge(S, 0)).toBe(true);
    expect(discharge(S, 0)).toBe(false);
  });
  test("a short pulls its bus under its limit", () => {
    const S = begun("orbit");
    const o = run(S, { ...at0("orbit"), faults: [{ kind: "bus", unit: 0 }] }, 2);
    expect(o.power.main[0]!).toBeLessThan(26.4);
    expect(o.power.main[1]!).toBeGreaterThan(29);
  });
});

describe("its figures, one by one", () => {
  const orbit = (S: OrbiterState, s: number, dt = 10, over: Partial<OrbiterIn> = {}) =>
    run(S, { ...at0("orbit"), bay: true, ...over }, s, dt);
  const open = () => {
    const S = begun("orbit");
    bayReady(S, true);
    return S;
  };
  const drawn = (S: OrbiterState) => 5 * 354 - S.o2.reduce((a, b) => a + b, 0);

  test("a cell's volts and amperes follow its load; off, neither; a bus with no source, nothing", () => {
    const S = open();
    const P = power(S, "orbit");
    for (const k of [0, 1, 2]) {
      expect(P.volts[k]!).toBeCloseTo(33.5 - P.kW[k]! / 2, 9);
      expect(P.amps[k]!).toBeCloseTo((P.kW[k]! * 1000) / P.volts[k]!, 6);
      expect(P.main[k]!).toBeCloseTo(P.volts[k]! - CELL.line, 9);
    }
    S.cells[1].on = false;
    const Q = power(S, "orbit");
    expect([Q.volts[1], Q.amps[1], Q.kW[1], Q.main[1], Q.ac[1]]).toEqual([0, 0, 0, 0, 0]);
  });
  test("an hour at 14 kW: 4.7 kg of oxygen and what seven people breathe, 0.6 of hydrogen, 5.3 of water made; nothing counted, nothing gone", () => {
    const S = open();
    S.supply = 100;
    const kW = power(S, "orbit").total;
    orbit(S, 3600);
    expect(drawn(S)).toBeCloseTo(kW * 0.339 + (7 * 0.84) / 24, 1);
    expect(5 * 41.7 - S.h2.reduce((a, b) => a + b, 0)).toBeCloseTo(kW * 0.0425, 2);
    expect(S.supply).toBeCloseTo(100 + kW * 0.3815, 1);
    const T = open();
    const was = structuredClone(T);
    orbit(T, 3600, 10, { spend: false });
    expect([T.o2, T.h2, T.supply, T.n2]).toEqual([was.o2, was.h2, was.supply, was.n2]);
  });
  test("the radiators' outlet: 38 °F, 57 on HI, the loop's own by-passed", () => {
    const S = open();
    orbit(S, 1800);
    expect(S.freon[0].rad).toBeCloseTo(38, 1);
    move(S, "atcs/out-temp-hi-status", 1);
    orbit(S, 1800);
    expect(S.freon[1].rad).toBeCloseTo(57, 1);
    move(S, "atcs/flow-bypass-1-status", 1);
    orbit(S, 1800);
    expect(S.freon[0].rad).toBeCloseTo(S.freon[0].out + 25, 0);
  });
  test("a cell without its cooling pump heats past 243.7 °F, then stops; one off cools down", () => {
    const S = open();
    move(S, "electrical/ac/inv-ac-switch", 0);
    orbit(S, 60);
    expect(S.lit).toEqual(["ac-voltage", "fuel-cell-pump", "freon-loop"]);
    orbit(S, 600);
    expect(S.lit).toContain("fuel-cell-stack-temp");
    orbit(S, 1500);
    expect(S.cells[0].on).toBe(false);
    // (its cooling back: it waits for its START)
    move(S, "electrical/ac/inv-ac-switch", 1);
    orbit(S, 3600);
    expect(S.cells[0].on).toBe(false);
    move(S, "electrical/fc/fc-start-cmd", 1);
    orbit(S, 60);
    expect(S.cells[0].on).toBe(true);
    const T = open();
    move(T, "electrical/fc[2]/reactant-valve-status", 0);
    orbit(T, 3600);
    expect(T.cells[2].stack).toBeLessThan(150);
  });
  test("a unit: its boiler's water after its oil is hot, 40 kg an hour; its fluid warmed; stopped, at rest", () => {
    const S = begun("entry");
    run(S, at0("entry"), 3600, 10);
    expect(APU.water - S.apus[0].water).toBeWithin(36, 41);
    expect(S.hyd[0].oil).toBeCloseTo(190, 0);
    move(S, "apu/apu/apu-operate", 0);
    run(S, at0("entry"), 60);
    expect(S.apus[0].speed).toBe(0);
    const cold = begun("entry");
    cold.apus[1].oil = 100;
    run(cold, at0("entry"), 60);
    expect(cold.apus[1].water).toBe(APU.water);
    expect(cold.apus[0].water).toBeLessThan(APU.water);
  });
  test("the regulators: nitrogen back to 14.7 psi from its bottle, at most 34 kg an hour, their flows shown", () => {
    const S = open();
    S.cabin.n2 -= 1;
    const o = orbit(S, 60, 1);
    expect(S.cabin.inN2).toBeCloseTo(34 * 2.205, 0);
    expect(S.cabin.rate).toBeCloseTo(34 / 60 / 5.2, 2);
    expect(o.effects.dark).toBe(false);
    orbit(S, 1800, 1);
    expect(S.cabin.o2 + S.cabin.n2).toBeCloseTo(14.7, 2);
    expect(61 - S.n2[0]).toBeCloseTo(5.2, 1);
    expect(S.n2[1]).toBe(61);
    S.cabin.o2 = 2.5;
    const was = drawn(S);
    orbit(S, 1800, 1);
    expect(S.cabin.o2).toBeCloseTo(3.2, 2);
    // (from the cells' tanks: 0.7 psi, 4.2 kg, over what half an hour of the cells and of the crew takes)
    expect(drawn(S) - was).toBeWithin(6.2, 6.8);
    expect(S.cabin.inO2).toBeCloseTo((7 * 0.84 * 2.205) / 24, 1);
  });
  test("no fan: the carbon dioxide rises 1.7 mmHg an hour, the cabin warms; the scrubbers' failure, the same air", () => {
    const S = open();
    move(S, "eclss/cabin/fan-A-switch", 0);
    orbit(S, 4 * 3600, 60);
    expect(S.cabin.co2).toBeCloseTo(2.5 + 6.8, 1);
    expect(S.cabin.temp).toBeGreaterThan(95);
    expect(S.lit).toEqual(["cabin-atm", "avbay-cabin-air"]);
    const T = open();
    orbit(T, 3600, 60, { faults: [{ kind: "scrubber", unit: 0 }] });
    expect(T.cabin.co2).toBeCloseTo(4.2, 1);
  });
  test("a bay on fire: smoke at once, the bay and its bus lost after six minutes; put out before, neither", () => {
    const fire = [{ kind: "avFire" as const, unit: 1 }];
    const S = open();
    orbit(S, 60, 1, { faults: fire });
    expect(S.bays[1].smoke).toBeGreaterThan(0.9);
    expect(S.bays[1].lost).toBe(false);
    safe(S, power(S, "orbit"), fire[0]!);
    orbit(S, 1200, 1, { faults: fire });
    expect(S.bays[1].lost).toBe(false);
    expect(S.bays[1].smoke).toBeLessThan(0.05);
    const T = open();
    const o = orbit(T, 420, 1, { faults: fire });
    expect(T.bays[1].lost).toBe(true);
    expect(o.power.ac[1]).toBe(0);
  });
  test("the main engines' helium: 4 psi a second each while it burns; low, its light", () => {
    const S = begun("ascent");
    run(S, { ...at0("ascent"), engines: [1, 0, 1] }, 100);
    expect(S.he.map(Math.round)).toEqual([3930, 4350, 3930, 4300]);
    S.he[1] = 900;
    run(S, at0("ascent"), 1);
    expect(S.lit).toEqual(["mps"]);
  });
  test("the lights of a hand: a valve, the pumps, the fans, the breakers — each its own, off again with its cause", () => {
    for (const [moves, light] of [
      [["electrical/fc[1]/reactant-valve-status"], "fuel-cell-reac"],
      [["electrical/ac[2]/inv-ac-switch"], "ac-voltage"],
      [["atcs/water-pump-2-status"], "h2o-loop"],
      [["atcs/freon-pump-2-status"], "freon-loop"],
      [["eclss/avbay/imu-fan-B-switch"], "imu-dlma"],
      [[1, 2, 3, 4].map((k) => `circuit-breakers/adta${k}`), "air-data"],
    ] as const) {
      const S = open();
      for (const k of moves) move(S, k, 0);
      orbit(S, 5, 1);
      expect([light, S.lit.includes(light)]).toEqual([light, true]);
      silence(S);
      for (const k of moves) move(S, k, SWITCHES[k]!);
      orbit(S, 60, 1);
      expect([light, S.lit, S.heard]).toEqual([light, [], []]);
      // (on again: it rings again)
      for (const k of moves) move(S, k, 0);
      orbit(S, 5, 1);
      expect(alarm(S)).toBe(true);
    }
  });
  test("a unit asked to run with its valve shut: APU UNDERSPEED after its ten seconds, not before", () => {
    const S = begun("orbit");
    bayReady(S, true);
    move(S, "apu/apu/apu-operate", 1);
    orbit(S, 8, 1);
    expect(S.lit).toEqual([]);
    orbit(S, 4, 1);
    expect(S.lit).toEqual(["apu-underspeed"]);
  });
  test("its doors: the star trackers' open on orbit; the antenna out with the bay, in on its own switch; none without electricity", () => {
    const S = begun("ascent");
    configure(S, "orbit");
    bayReady(S, true);
    orbit(S, 30, 1);
    expect([S.doors.y, S.doors.z, S.doors.ku]).toEqual([1, 1, 1]);
    move(S, "mechanical/star-tracker-sys1-switch", -1);
    move(S, "mechanical/star-tracker-y-switch", 0);
    move(S, "mechanical/ku-antenna-elec-cb", 0);
    move(S, "mechanical/ku-antenna-direct-stow-switch", 1);
    orbit(S, 30, 1);
    expect([S.doors.y, S.doors.z, S.doors.ku]).toEqual([1, 0, 1]);
    move(S, "mechanical/ku-antenna-elec-cb", 1);
    for (const k of ["", "[1]", "[2]"]) move(S, `electrical/fc${k}/bus-connector-status`, 0);
    orbit(S, 30, 1);
    expect(S.doors.ku).toBe(1);
    for (const k of ["", "[1]", "[2]"]) move(S, `electrical/fc${k}/bus-connector-status`, 1);
    orbit(S, 30, 1);
    expect(S.doors.ku).toBe(0);
  });
});

test("an engine needs a controller's bus, its helium, its prevalves", () => {
  const S = begun("ascent");
  expect(run(S, at0("ascent"), 2).effects.shut).toEqual([false, false, false]);
  move(S, "mps/engine[2]/helium-isolation-valve-A-status", 0);
  expect(run(S, at0("ascent"), 1).effects.shut).toEqual([false, false, false]);
  move(S, "mps/engine[2]/helium-isolation-valve-B-status", 0);
  expect(run(S, at0("ascent"), 1).effects.shut).toEqual([true, false, false]);
  move(S, "propellant/LH2-right-prevalve-status", 0);
  expect(run(S, at0("ascent"), 1).effects.shut).toEqual([true, false, true]);
});

test("each phase set by the flight engineer lights nothing for a quarter of an hour", () => {
  for (const phase of ["pad", "ascent", "orbit", "entry", "ground"] as const) {
    const S = begun(phase);
    if (phase === "orbit") bayReady(S, true);
    const o = run(S, { ...at0(phase), bay: phase === "orbit" }, phase === "ascent" ? 510 : 900);
    expect([phase, S.lit]).toEqual([phase, []]);
    expect(lights(S, o.power, phase)).toEqual([]);
  }
});

test("the belly's doors close and latch after the tank; the bay asks its power", () => {
  const S = begun("ascent");
  configure(S, "orbit");
  run(S, at0("orbit"), 60);
  expect([S.doors.left, S.doors.right, S.doors.leftLatch, S.doors.rightLatch, S.doors.centre]).toEqual([1, 1, 1, 1, 0]);
  expect(S.doors.y).toBe(1);
  // (by hand: open again, its latches first)
  move(S, "mechanical/et-umbilical-door-mode", 1);
  move(S, "mechanical/et-door-left-cmd", 0);
  move(S, "mechanical/et-door-left-latch-cmd", 0);
  run(S, at0("orbit"), 60);
  expect([S.doors.left, S.doors.leftLatch, S.doors.right]).toEqual([0, 0, 1]);
  expect(bayPowered(S)).toBe(false);
  bayReady(S, true);
  expect(bayPowered(S)).toBe(true);
});

test("a long step and many short ones agree", () => {
  const a = begun("orbit"),
    b = begun("orbit");
  for (const S of [a, b]) bayReady(S, true);
  const i = { ...at0("orbit"), bay: true };
  run(a, i, 3600, 1);
  run(b, i, 3600, 60);
  expect(b.o2[0]!).toBeCloseTo(a.o2[0]!, 2);
  expect(b.cabin.o2).toBeCloseTo(a.cabin.o2, 1);
  expect(b.freon[0].out).toBeCloseTo(a.freon[0].out, 0);
});

test("a save: read back as it was; a bad one refused", () => {
  const S = begun("entry");
  move(S, "electrical/bus/tie-switch", 1);
  run(S, at0("entry"), 60);
  const back = JSON.parse(JSON.stringify(S));
  expect(checkOrbiter(back)).toBe(true);
  expect(back).toEqual(S);
  expect(at(back, "electrical/bus/tie-switch")).toBe(1);
  const bad = (f: (x: OrbiterState) => void) => {
    const x = structuredClone(back) as OrbiterState;
    f(x);
    return checkOrbiter(x);
  };
  expect(bad((x) => void (x.o2[0] = -1))).toBe(false);
  expect(bad((x) => void (x.sw["not/a-switch"] = 1))).toBe(false);
  expect(bad((x) => void (x.apus[1].fuel = 1e6))).toBe(false);
  expect(bad((x) => void delete (x as Partial<OrbiterState>).doors)).toBe(false);
  expect(bad((x) => void (x.cabin.o2 = Number.NaN))).toBe(false);
  expect(checkOrbiter(null)).toBe(false);
  expect(Object.keys(SWITCHES).length).toBeGreaterThan(160);
});
