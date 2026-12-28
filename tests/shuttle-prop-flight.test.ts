// The Space Shuttle's propulsion flown frame by frame (docs/PLAN-NAVETTE-HELICOPTERES.md, N4; src/controller/shuttleprop.ts): its rates
// and its pulses, its attitude held on the stars or on the horizon, its orbital engines pushing off its nose, what each draws from which
// tank, its valves shut, its tanks dry, its state saved.
import { afterEach, expect, test } from "bun:test";
import { captureCraft, checkCraft, restoreCraft } from "../src/controller/craftsave";
import { fleet } from "../src/fleet";
import { advanceFrameClock } from "../src/frameclock";
import { ourOrbitPose } from "../src/game/place";
import { dot, sub } from "../src/math/vec3";
import { fullTanks, PROP_FULL, propLeft } from "../src/shuttle/propulsion";
import { ourState } from "../src/system/our-side";
import { flight, resetFlights } from "./helpers/flight";

afterEach(resetFlights);

const DEG = 180 / Math.PI;
type Stick = Partial<Record<"pitch" | "yaw" | "roll", number>>;

/** The Shuttle on a circular orbit 340 km up. */
function orbiter() {
  const P = ourOrbitPose({ body: "earth", altKm: 340, inc: 28 } as never, 0);
  const { c, msgs, s } = flight({ X: P.X, fwd: P.fwd, up: P.up, vel: P.vel } as never, false, "shuttle");
  // (its valves the crew's alone: the flight engineer puts the aft thrusters on the orbital engines' tanks — shuttle-systems-flight.test.ts)
  s.shuttleEngineer = false;
  const run = (seconds: number, stick: Stick = {}) => {
    for (let i = 0; i < Math.round(seconds * 30); i++) {
      Object.assign(c, { touchInput: { pitch: 0, yaw: 0, roll: 0, ...stick } });
      advanceFrameClock(1000 / 30);
      c.flyShip(1 / 30, null as never);
      if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
    }
  };
  const nav = () => {
    const N = c.activePoseNow()!;
    const B = ourState("earth", N.t);
    return { ax: N.ax, r: sub(N.X, B.pos), v: sub(N.V, B.vel) };
  };
  /** its axes' angles to the vertical [°]; its speed [m/s]; its rates [°/s] */
  const tilt = () => {
    const { ax, r } = nav();
    return ax.map((a) => Math.acos(dot(a, r) / Math.hypot(...r)) * DEG);
  };
  /** its nose off its way [°] */
  const off = () => {
    const { ax, v } = nav();
    return Math.acos(dot(ax[2]!, v) / Math.hypot(...v)) * DEG;
  };
  const speed = () => Math.hypot(...nav().v) * 299792458;
  const rates = () => c.pilot.omega.map((x) => x * DEG);
  run(0.1);
  return { c, msgs, run, tilt, off, speed, rates, kg: () => ({ ...fleet.shuttle.kg }) };
}

test("the stick: 2°/s about each axis, stopped dead once let go, by the jets of the right modules; B: 0.5°/s; the verniers: 0.2°/s", () => {
  const { c, run, rates, kg } = orbiter();
  const full = kg();
  for (const [i, k] of (["pitch", "yaw", "roll"] as const).entries()) {
    run(4, { [k]: 1 });
    expect(Math.abs(rates()[i]!)).toBeCloseTo(2, 1);
    run(6);
    expect(Math.abs(rates()[i]!)).toBeLessThan(0.05);
  }
  const used = kg();
  for (const k of ["rcsF", "rcsL", "rcsR"] as const) expect(full[k] - used[k]).toBeWithin(1, 60);
  expect([used.omsL, used.omsR]).toEqual([full.omsL, full.omsR]);
  c.shuttleDap("b");
  run(4, { roll: 1 });
  expect(Math.abs(rates()[2]!)).toBeCloseTo(0.5, 1);
  run(4);
  c.shuttleDap("a");
  c.shuttleDap("vern");
  const before = kg();
  run(25, { pitch: 1 });
  expect(Math.abs(rates()[0]!)).toBeCloseTo(0.2, 1);
  // (24 lbf against 870: thirty times less propellant)
  expect(before.rcsL - kg().rcsL).toBeLessThan(2);
  // (none of its primaries lit)
  expect(c.shuttlePropInfo()!.firing.every((j) => j[1] === "5")).toBe(true);
});

test("a rotation in pulses: one a push of the stick, held or not, they add up; free drift: nothing stops it", () => {
  const { c, run, rates } = orbiter();
  c.shuttleDap("pitch-pulse");
  run(3, { pitch: 1 });
  const one = rates()[0]!;
  expect(Math.abs(one)).toBeWithin(0.02, 0.5);
  run(1);
  expect(rates()[0]!).toBeCloseTo(one, 1);
  run(1, { pitch: 1 });
  run(1);
  expect(rates()[0]! / one).toBeWithin(1.6, 2.4);
  c.shuttleDap("free");
  expect(c.shuttleDapMode()).toBe("free");
  run(20);
  expect(Math.abs(rates()[0]!)).toBeGreaterThan(Math.abs(one));
});

test("held on the horizon it turns with the orbit; on the stars, the orbit turns under it: 4° a minute", () => {
  const { c, run, tilt } = orbiter();
  c.shuttleDap("lvlh");
  expect(c.shuttleDapMode()).toBe("lvlh");
  const a = tilt();
  run(60);
  const b = tilt();
  for (let i = 0; i < 3; i++) expect(Math.abs(b[i]! - a[i]!)).toBeLessThan(0.2);
  c.shuttleDap("inrtl");
  run(60);
  const d = tilt();
  expect(Math.max(...d.map((x, i) => Math.abs(x - b[i]!)))).toBeWithin(3, 4.5);
});

test("prograde: its thrust on the way, its nose 15° off it; both engines 0.54 m/s², their pods drained alike; one, half", () => {
  const { c, run, speed, off, kg } = orbiter();
  c.pilot.setHold("prograde");
  expect(c.shuttleDapMode()).toBe("auto");
  run(40);
  expect(off()).toBeWithin(12, 18);
  const v0 = speed(),
    k0 = kg();
  c.pilot.throttle = 1;
  run(20);
  // (53.4 kN on 98.5 t)
  expect(speed() - v0).toBeWithin(10, 11.4);
  expect(k0.omsL - kg().omsL).toBeWithin(165, 180);
  expect(k0.omsR - kg().omsR).toBeWithin(165, 180);
  expect(c.shuttlePropInfo()!.oms).toEqual([1, 1]);
  // (no throttle: half a lever is lit or cut)
  c.pilot.throttle = 0.4;
  run(4);
  expect(c.shuttlePropInfo()!.oms).toEqual([0, 0]);
  c.shuttleEngines("left");
  run(30);
  const v1 = speed(),
    k1 = kg();
  c.pilot.throttle = 1;
  run(20);
  expect(speed() - v1).toBeWithin(4.8, 5.8);
  expect(k1.omsR - kg().omsR).toBe(0);
  // (disarmed: nothing lights it)
  c.shuttleArm("left", false);
  run(4);
  expect(c.shuttlePropInfo()!.oms).toEqual([0, 0]);
});

test("its valves shut, no turn; the pods dry, the aft thrusters take the burn, said once; a tank empty, said once", () => {
  const { c, run, rates, msgs } = orbiter();
  for (const s of ["fwd", "left", "right"]) for (const i of [1, 2, 3, 4]) c.shuttleValve(`rcs/mfold-${s}-rcs-valve-${i}`, false);
  run(3, { pitch: 1 });
  expect(Math.abs(rates()[0]!)).toBeLessThan(0.01);
  for (const s of ["fwd", "left", "right"]) for (const i of [1, 2, 3, 4]) c.shuttleValve(`rcs/mfold-${s}-rcs-valve-${i}`, true);
  expect(c.shuttleProp.valves).toEqual({});
  run(3, { pitch: 1 });
  expect(Math.abs(rates()[0]!)).toBeGreaterThan(1.5);
  expect(c.shuttleValve("rcs/none", false)).toMatch(/No such valve/);
  fleet.shuttle.kg.omsL = fleet.shuttle.kg.omsR = 0;
  c.pilot.setAuto("circularize");
  run(1);
  expect(c.shuttleProp.engines).toBe("rcs");
  expect(msgs.filter((m) => /aft thrusters take over/.test(m)).length).toBe(1);
  c.pilot.auto = "none";
  c.pilot.setHold("none");
  fleet.shuttle.kg.rcsF = 0.5;
  run(5, { yaw: 1 });
  run(5, { yaw: -1 });
  expect(msgs.filter((m) => /forward RCS tank is empty/.test(m)).length).toBe(1);
});

test("saved and taken back: its tanks, its valves, its engines, its autopilot; a save out of bounds refused", () => {
  const { c, run } = orbiter();
  run(2, { roll: 1 });
  c.shuttleEngines("right");
  c.shuttleArm("left", false);
  c.shuttleValve("oms/helium-left-oms-valve-A", false);
  c.shuttleDap("b");
  c.shuttleDap("lowz");
  c.shuttleDap("x-pulse");
  const b = captureCraft(c);
  const kg = { ...fleet.shuttle.kg };
  fleet.shuttle = fullTanks();
  c.newFlight();
  expect(c.shuttleProp.engines).toBe("both");
  const ok = checkCraft(JSON.parse(JSON.stringify(b)))!;
  expect(ok).not.toBeNull();
  restoreCraft(c, ok);
  expect(fleet.shuttle.kg).toEqual(kg);
  expect(c.shuttlePropInfo()).toMatchObject({
    engines: "right",
    arm: { left: false, right: true },
    valves: { "oms/helium-left-oms-valve-A": 0 },
    dap: { set: "B", z: "low", trans: ["pulse", "norm", "norm"] },
  });
  for (const bad of [{ kg: { ...kg, rcsF: 9e9 } }, { valves: { "x/y": 1 } }, { engines: "all" }, { dap: { ...b.shuttle!.dap, set: "C" } }])
    expect(checkCraft(JSON.parse(JSON.stringify({ ...b, shuttle: { ...b.shuttle, ...bad } })))).toBeNull();
});

test("given and received: its tanks lose and gain their shares, none past full, none under empty", () => {
  orbiter();
  const F = fullTanks().kg;
  fleet.setPropellant("shuttle", PROP_FULL / 2);
  expect(propLeft(fleet.shuttle)).toBeCloseTo(PROP_FULL / 2, 6);
  expect(fleet.shuttle.kg.rcsF / F.rcsF).toBeCloseTo(0.5, 9);
  fleet.shuttle.kg.rcsL = 0;
  fleet.setPropellant("shuttle", 2 * PROP_FULL);
  expect(fleet.shuttle.kg).toEqual(F);
  fleet.setPropellant("shuttle", -5);
  expect(propLeft(fleet.shuttle)).toBe(0);
  fleet.shuttle = fullTanks();
});

test("the forward module emptied before the entry (ITEM 35 to 37): both sides at once, nothing turned nor pushed, its centre aft, ended dry", () => {
  const { c, run, rates, speed, kg, msgs } = orbiter();
  run(2);
  const v = speed(),
    com = fleet.massProps("shuttle").com[2],
    full = kg();
  expect(c.shuttleFwd("dump")).toMatch(/arm it first/);
  expect(c.shuttleFwd("arm")).toMatch(/armed/);
  expect(c.shuttleFwd("dump")).toMatch(/both sides at once/);
  run(10);
  // (four primaries: 5.6 kg a second)
  expect(full.rcsF - kg().rcsF).toBeWithin(54, 60);
  expect([kg().rcsL, kg().rcsR, kg().omsL]).toEqual([full.rcsL, full.rcsR, full.omsL]);
  expect(Math.max(...rates().map(Math.abs))).toBeLessThan(0.02);
  expect(c.shuttleProp.levels.filter((x) => x === 1).length).toBe(4);
  expect(c.pilot.fired.rcs).toBe(1);
  // (a manifold shut on the left: its pair stands, or it would turn)
  c.shuttleValve("rcs/mfold-fwd-rcs-valve-1", false);
  run(1);
  expect(c.shuttleProp.levels.filter((x) => x === 1).length).toBe(2);
  c.shuttleValve("rcs/mfold-fwd-rcs-valve-1", true);
  run(1);
  expect(c.shuttleFwd("off")).toMatch(/ended, 1?0?\d+ kg left/);
  const left = kg().rcsF;
  run(3);
  expect(left - kg().rcsF).toBeLessThan(0.5);
  c.shuttleFwd("arm");
  c.shuttleFwd("dump");
  run(200);
  expect(kg().rcsF).toBeLessThan(1);
  expect(c.shuttleProp.fwd).toEqual({ arm: false, dump: false });
  expect(msgs.some((m) => /^Forward RCS dump: ended, [01] kg left/.test(m))).toBe(true);
  // (a tonne gone from the nose: its centre of gravity some twenty centimetres aft)
  expect(com - fleet.massProps("shuttle").com[2]).toBeWithin(0.15, 0.3);
  expect(Math.abs(speed() - v)).toBeLessThan(1);
  // (armed again: not; the propellant without limit: nothing to empty; held by the station: not)
  const h = orbiter();
  h.c.shuttleFwd("arm");
  h.c.shuttleFwd("dump");
  expect(h.c.shuttleFwd("arm")).toMatch(/off/);
  expect(h.c.shuttleProp.fwd).toEqual({ arm: false, dump: false });
  h.c.shuttleFwd("arm");
  h.c.s.spaceInfinitePropellant = true;
  expect(h.c.shuttleFwd("dump")).toMatch(/without limit/);
  h.c.s.spaceInfinitePropellant = false;
  fleet.links.push({ a: "iss", pa: 0, b: "shuttle", pb: 0 } as never);
  expect(h.c.shuttleFwd("dump")).toMatch(/not while docked/);
  fleet.links.length = 0;
  // (⌫ stops it; not in the air, nor for another craft)
  const g = orbiter();
  g.c.shuttleFwd("arm");
  g.c.shuttleFwd("dump");
  expect(g.c.releaseFlight()).toContain("the forward RCS dump");
  // (at the station's door: its jets would blow at it; held by it: not at all)
  g.c.dockInfo = { range: 120 } as never;
  expect(g.c.shuttleFwd("arm")).toMatch(/too near/);
  g.c.dockInfo = null;
  g.c.airFlight.last = { out: { q: 900 } } as never;
  expect(g.c.shuttleFwd("arm")).toMatch(/before the entry interface/);
  fleet.active = "ranger";
  expect(g.c.shuttleFwd("arm")).toMatch(/Space Shuttle's/);
}, 120_000);
