// The Space Shuttle's radios, its dish (src/shuttle/radios.ts), and what its last panels move in its systems (src/shuttle/systems.ts, N31):
// the alternating buses' phases, the control buses, the payload's, the reactants' manifolds, the helium's crossings, what the climb leaves in
// the engines' pipes, the pyrotechnics.
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import {
  freshKu,
  inTouch,
  type KuState,
  kuVoice,
  quadrantOf,
  RADIO_SWITCHES,
  radarHolds,
  type RadioWorld,
  sBand,
  stepKu,
  uhf,
  type Vec3,
} from "../src/shuttle/radios";
import {
  armCut,
  configure,
  controlled,
  cryoPress,
  dumpPipes,
  effectsNow,
  freshOrbiter,
  latchesFed,
  move,
  type OrbiterIn,
  type OrbiterPhase,
  type OrbiterState,
  PIPES,
  power,
  reached,
  settle,
  smokeLights,
  stepOrbiter,
} from "../src/shuttle/systems";
import { launched } from "./helpers/climb";
import { resetFlights } from "./helpers/flight";
import { shuttleByHubble } from "./helpers/hubble";

setDefaultTimeout(400_000);

const world = (sw: Record<string, number> = {}, o: Partial<RadioWorld> = {}): RadioWorld => ({
  at: (k) => sw[k] ?? RADIO_SWITCHES[k] ?? 1,
  power: true,
  out: true,
  ...o,
});
const UP: Vec3 = [0, 1, 0];
const orbit = { h: 350e3, up: UP, blackout: false };

describe("Houston hears it", () => {
  test("through the relay satellites: its amplifiers, its transponder; to the ground's stations: low alone", () => {
    expect(sBand(world(), orbit)).toBe(true);
    for (const k of ["xpndr-sel-switch", "s-pm-power-sel-switch", "s-pm-preamp-sel-switch", "s-pm-preamp-operate-switch"])
      expect([k, sBand(world({ [`antenna/${k}`]: 0 }), orbit)]).toEqual([k, false]);
    const ground = { "antenna/s-pm-mode-selection-switch": 1, "antenna/s-pm-preamp-sel-switch": 0 };
    expect(sBand(world(ground), orbit)).toBe(false);
    expect(sBand(world(ground), { ...orbit, h: 60e3 })).toBe(true);
    expect(sBand(world({}, { power: false }), orbit)).toBe(false);
  });
  test("an antenna chosen by hand is heard where it looks", () => {
    // (lying on its back, its belly to the sky)
    const back: Vec3 = [0.3, -0.9, 0.3];
    expect(quadrantOf(back)).toBe("LLF");
    expect(sBand(world({ "sband/sband-pm": 1 }), { ...orbit, up: back })).toBe(true);
    expect(sBand(world({ "sband/sband-pm": 1 }), orbit)).toBe(false);
    expect(sBand(world({ "sband/sband-pm": 0 }), { ...orbit, up: back })).toBe(true);
    expect(sBand(world({ "sband/sband-pm": 8 }), { ...orbit, up: [-0.3, 0.9, -0.3] })).toBe(true);
  });
  test("the ultra-high frequency near the ground; the glow silences all; none left: not heard", () => {
    expect([10e3, 350e3].map((h) => uhf(world(), { h, blackout: false }))).toEqual([true, false]);
    expect(uhf(world({ "antenna/uhf-sel-switch": 1 }), { h: 10e3, blackout: false })).toBe(false);
    const mute = { "antenna/xpndr-sel-switch": 0, "antenna/uhf-sel-switch": 1 };
    expect(inTouch(freshKu(), world(mute), { ...orbit, h: 10e3 })).toBe(false);
    expect(inTouch(freshKu(), world({ ...mute, "ku/mode": -1 }), orbit)).toBe(true);
    expect(inTouch(freshKu(), world(), { ...orbit, blackout: true })).toBe(false);
  });
});

describe("its dish", () => {
  const run = (K: KuState, W: RadioWorld, s: number, target = true) => {
    for (let t = 0; t < s; t += 0.1) stepKu(K, W, { dt: 0.1, target });
    return K;
  };
  test("a radar, or a voice, not both; stowed, neither", () => {
    const K = run(freshKu(), world(), 1);
    expect([radarHolds(K, world()), kuVoice(K, world(), orbit)]).toEqual([true, false]);
    const talk = world({ "ku/mode": -1 });
    run(K, talk, 1);
    expect([radarHolds(K, talk), kuVoice(K, talk, orbit)]).toEqual([false, true]);
    expect(radarHolds(run(freshKu(), world({}, { out: false }), 1), world({}, { out: false }))).toBe(false);
    expect(radarHolds(run(freshKu(), world(), 1, false), world())).toBe(false);
  });
  test("slewed by hand it loses its target; AUTO TRACK does not find it again, its search does, the computers do", () => {
    const K = freshKu();
    run(K, world({ "ku/function": 3, "antenna/ku-antenna-slew-azimuth-cmd": 1 }), 10);
    expect(K.off).toBeWithin(3.9, 4.1);
    expect(K.track).toBe(false);
    expect(run({ ...K }, world({ "ku/function": 2 }), 30).track).toBe(false);
    expect(run({ ...K }, world({ "ku/function": 2, "antenna/ku-antenna-search-switch": 1 }), 11).track).toBe(false);
    expect(run({ ...K }, world({ "ku/function": 2, "antenna/ku-antenna-search-switch": 1 }), 13).track).toBe(true);
    expect(run({ ...K }, world(), 2).track).toBe(true);
    expect(run(freshKu(), world({ "ku/function": 3, "ku/slew-rate": 1, "antenna/ku-antenna-slew-elevation-cmd": -1 }), 1).off).toBeWithin(
      19,
      23,
    );
  });
  test("cut away: armed, fired, one of its two breakers at least; for good", () => {
    const fire = { "mechanical/ku-antenna-arm-switch": 1, "mechanical/ku-antenna-jett-switch": 1 };
    const none = { ...fire, "mechanical/ku-antenna-jett-A-cb": 0, "mechanical/ku-antenna-jett-B-cb": 0 };
    expect(run(freshKu(), world({ "mechanical/ku-antenna-jett-switch": 1 }), 1).gone).toBe(false);
    expect(run(freshKu(), world(none), 1).gone).toBe(false);
    const K = run(freshKu(), world({ ...none, "mechanical/ku-antenna-jett-B-cb": 1 }), 1);
    expect(K.gone).toBe(true);
    expect(run(K, world(), 5)).toMatchObject({ gone: true, track: false });
  });
});

const frame = (phase: OrbiterPhase): OrbiterIn => ({
  ...{ dt: 1, phase, h: phase === "orbit" ? 350e3 : 60e3, bay: false, effort: 0, faults: [], spend: true },
  engines: phase === "ascent" ? [1, 1, 1] : [0, 0, 0],
});
const begun = (phase: OrbiterPhase): OrbiterState => {
  const S = freshOrbiter();
  configure(S, phase);
  settle(S);
  return S;
};
const run = (S: OrbiterState, i: OrbiterIn, s: number) => {
  let out = stepOrbiter(S, i);
  for (let t = i.dt; t < s; t += i.dt) out = stepOrbiter(S, i);
  return out;
};

describe("its electricity", () => {
  test("an alternating bus: turns on two phases, its light says the third; none on one; its sensor OFF says nothing", () => {
    const S = begun("orbit");
    move(S, "electrical/ac[1]/ac-cont-2b", 0);
    let o = run(S, frame("orbit"), 2);
    expect(o.power.ac).toEqual([117, 117, 117]);
    expect(S.lit).toContain("ac-voltage");
    move(S, "electrical/ac[1]/ac-cont-2c", 0);
    o = run(S, frame("orbit"), 2);
    expect(o.power.ac).toEqual([117, 0, 117]);
    move(S, "electrical/ac[1]/ac-bus-snsr", -1);
    run(S, frame("orbit"), 2);
    expect(S.lit).not.toContain("ac-voltage");
  });
  test("the control buses: one is enough; without any, no motor moves — the belly's doors, the dish", () => {
    const S = begun("orbit");
    const P = power(S, "orbit");
    for (const k of ["a", "b"]) move(S, `dummy/switch/cont-bus-pwr-mn-${k}`, 0);
    expect(controlled(S, P)).toBe(true);
    move(S, "dummy/switch/cont-bus-pwr-mn-c", 0);
    expect(controlled(S, P)).toBe(false);
    move(S, "mechanical/ku-antenna-deploy-switch", 1);
    run(S, { ...frame("orbit"), bay: true }, 40);
    expect(S.doors.ku).toBe(0);
    move(S, "dummy/switch/cont-bus-pwr-mn-c", 1);
    run(S, { ...frame("orbit"), bay: true }, 40);
    expect(S.doors.ku).toBe(1);
  });
  test("the payload's feeds: the same half kilowatt, on the bus chosen; its berth's latches want them, and their logic", () => {
    const S = begun("orbit");
    const kW = power(S, "orbit");
    move(S, "dummy/R1-panel-dummy/pl-pri-mn-b", 0);
    move(S, "dummy/R1-panel-dummy/pl-pri-mn-c", 1);
    const other = power(S, "orbit");
    expect(other.total).toBeCloseTo(kW.total, 6);
    expect(other.kW[1]).toBeCloseTo(kW.kW[1] - 0.6, 6);
    expect(latchesFed(S, other)).toBe(true);
    move(S, "dummy/R1-panel-dummy/pl-pri-mn-c", 0);
    expect(latchesFed(S, power(S, "orbit"))).toBe(false);
    move(S, "dummy/R1-panel-dummy/pl-pri-fc3", 1);
    move(S, "rms/retention-power-1-switch", 0);
    expect(latchesFed(S, power(S, "orbit"))).toBe(true);
    move(S, "rms/retention-power-2-switch", 0);
    expect(latchesFed(S, power(S, "orbit"))).toBe(false);
  });
  test("the reactants' manifolds shut: each cell on its own tanks; an empty one stops its cell alone", () => {
    const S = begun("orbit");
    expect([0, 1, 2].map((k) => reached(S, "o2", k))).toEqual([0, 1, 2].map(() => [0, 1, 2, 3, 4]));
    move(S, "dummy/R1-panel-dummy/o2-man-valve-1", 0);
    expect([0, 1, 2].map((k) => reached(S, "o2", k))).toEqual([[0], [1, 2, 3, 4], [1, 2, 3, 4]]);
    move(S, "dummy/R1-panel-dummy/o2-man-valve-2", 0);
    expect([0, 1, 2].map((k) => reached(S, "o2", k))).toEqual([[0], [1], [2, 3, 4]]);
    S.o2[0] = 0;
    const o = run(S, frame("orbit"), 5);
    expect(o.power.kW[0]).toBe(0);
    expect(o.power.kW[1]).toBeGreaterThan(2);
    move(S, "dummy/R1-panel-dummy/o2-man-valve-1", 1);
    move(S, "electrical/fc/fc-start-cmd", 1);
    expect(run(S, frame("orbit"), 5).power.kW[0]).toBeGreaterThan(2);
  });
  test("an oxygen tank's detector: tried, its heaters cut; reset, warm again; its lever sprung back", () => {
    const S = begun("orbit");
    S.o2[0] = 100;
    const warm = cryoPress(S, "o2", 0);
    move(S, "dummy/switch/o2-tank1-r-t", 0);
    run(S, frame("orbit"), 1);
    expect([S.tripped[0], S.sw["dummy/switch/o2-tank1-r-t"]]).toEqual([true, undefined]);
    expect(cryoPress(S, "o2", 0)).toBeLessThan(0.6 * warm);
    move(S, "dummy/switch/o2-tank1-r-t", 2);
    run(S, frame("orbit"), 1);
    expect(cryoPress(S, "o2", 0)).toBe(warm);
  });
  test("the smoke detectors' circuit test lights all six", () => {
    const S = begun("orbit");
    expect(smokeLights(S)).toEqual([]);
    move(S, "dummy/switch/sd-circuit-test", 1);
    expect(smokeLights(S)).toHaveLength(6);
  });
});

describe("its main propulsion", () => {
  test("helium: an engine filled from the pneumatic bottle; starved, shut down — but with its limits inhibited", () => {
    const S = begun("ascent");
    S.he[0] = 300;
    expect(effectsNow(S, power(S, "ascent")).shut).toEqual([false, true, false]);
    move(S, "mps/limit-shutdown-enable", 0);
    expect(effectsNow(S, power(S, "ascent")).shut).toEqual([false, false, false]);
    move(S, "mps/limit-shutdown-enable", 1);
    move(S, "mps/engine/helium-interconnect-valve-status", 1);
    run(S, frame("ascent"), 20);
    expect(S.he[0]).toBeGreaterThan(650);
    expect(S.he[3]).toBeLessThan(3900);
  });
  test("what the climb leaves in the pipes: dumped by the computers two minutes after the cut-off; by the button at once; by hand by its drains", () => {
    const climbed = () => {
      const S = begun("ascent");
      run(S, frame("ascent"), 2);
      return S;
    };
    const S = climbed();
    expect([S.pipes.lo2, S.pipes.lh2]).toEqual([PIPES.lo2, PIPES.lh2]);
    expect(dumpPipes(S)).toBe(false);
    configure(S, "orbit");
    run(S, frame("orbit"), PIPES.dump - 5);
    expect(S.pipes.lo2).toBe(PIPES.lo2);
    run(S, frame("orbit"), PIPES.dump + 10);
    expect([S.pipes.lo2, S.pipes.lh2]).toEqual([0, 0]);
    expect(dumpPipes(S)).toBe(false);

    const B = climbed();
    configure(B, "orbit");
    expect(dumpPipes(B)).toBe(true);
    run(B, frame("orbit"), PIPES.dump + 2);
    expect(B.pipes.lo2 + B.pipes.lh2).toBe(0);

    const H = climbed();
    configure(H, "orbit");
    move(H, "propellant/LO2-outboard-status", 1);
    move(H, "propellant/LO2-inboard-status", 1);
    run(H, frame("orbit"), 60);
    expect(H.pipes.lo2).toBeWithin(0.45 * PIPES.lo2, 0.55 * PIPES.lo2);
    expect(H.pipes.lh2).toBe(PIPES.lh2);
  });
  test("the nozzles want one hydraulic system behind an open valve", () => {
    const S = begun("ascent");
    const steer = () => effectsNow(S, power(S, "ascent")).gimbals;
    for (const i of ["", "[1]"]) move(S, `apu/apu${i}/tvc-isolation-valve-status`, 0);
    expect(steer()).toBe(true);
    move(S, "apu/apu[2]/tvc-isolation-valve-status", 0);
    expect(steer()).toBe(false);
  });
});

describe("in flight", () => {
  afterEach(resetFlights);
  test("the radios cut on orbit: said once, Houston silent; back: said; the arm cut away: no longer drawn, its orders refused, the bay shuts", () => {
    const f = shuttleByHubble();
    const { c, msgs } = f;
    const on = (s: number) => {
      for (let t = 0; t < s; t += 0.2) f.step(0.2);
    };
    c.s.shuttleEngineer = false;
    on(1);
    expect(c.houstonHears()).toBe(true);
    c.orbiterSwitch("antenna/xpndr-sel-switch", 0);
    c.orbiterSwitch("ku/mode", 0);
    on(2);
    expect(c.houstonHears()).toBe(false);
    expect(msgs.filter((m) => /no longer hears|ne vous entend plus/.test(m))).toHaveLength(1);
    c.orbiterSwitch("antenna/xpndr-sel-switch", 1);
    on(1);
    expect(c.houstonHears()).toBe(true);

    c.armFit("none");
    for (const k of ["arm", "shl", "fwd", "mid"]) c.orbiterSwitch(`rms/rms-port-jett-${k}-switch`, 1);
    on(1);
    expect(armCut(c.orbiter.state)).toBe(false);
    expect(c.arm.state.gone).toBeFalsy();
    c.orbiterSwitch("rms/rms-port-jett-aft-switch", 1);
    on(1);
    expect(c.arm.state.gone).toBe(true);
    expect(c.armOrder("deploy")).toMatch(/jettisoned|largué/);
    c.shuttleBaySet(false);
    expect(c.shuttleBay).toBe(false);
  });
  test("the climb with its nozzles' three valves shut after the boosters: nothing steers it any more", async () => {
    const run = launched();
    const { c } = run;
    await run.at(150);
    c.s.shuttleEngineer = false;
    for (const i of ["", "[1]", "[2]"]) c.orbiterSwitch(`apu/apu${i}/tvc-isolation-valve-status`, 0);
    await run.at(152);
    expect(c.orbiter.effects.gimbals).toBe(false);
    const f = c.ascentStep(0)!;
    expect(f.att).toBeNull();
    c.orbiterSwitch("apu/apu/tvc-isolation-valve-status", 1);
    await run.at(153);
    expect(c.ascentStep(0)!.att).not.toBeNull();
  });
});
