// The Space Shuttle's systems flown frame by frame (src/controller/orbiter.ts): the flight engineer's phases — the pad, the climb, the
// orbit, the entry —, the crew's own switches without him, each failure on the flight's own controls, an engine starved by its valves, the
// state saved and restored.
import { afterEach, expect, test } from "bun:test";
import { captureCraft, checkCraft, restoreCraft } from "../src/controller/craftsave";
import { fleet } from "../src/fleet";
import { FIX_S } from "../src/game/systems";
import { ourOrbitPose } from "../src/game/place";
import { advanceFrameClock } from "../src/frameclock";
import { launched } from "./helpers/climb";
import { flight, resetFlights } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";

afterEach(resetFlights);

const ON_FINAL = { alongKm: -30, acrossKm: 0, hKm: 9, speed: 230, vs: -60, psiDeg: 0 };
const sys = "mps/engine[2]/helium-isolation-valve-";

function orbiting() {
  const P = ourOrbitPose({ body: "earth", altKm: 340, inc: 28 } as never, 0);
  const { c, msgs, s } = flight({ X: P.X, fwd: P.fwd, up: P.up, vel: P.vel } as never, false, "shuttle");
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 30); i++) {
      advanceFrameClock(1000 / 30);
      c.flyShip(1 / 30, null as never);
      if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
    }
  };
  run(0.1);
  return { c, s, msgs, run };
}

test("the launch: the units started five minutes before, running at the lift-off; stopped on orbit, the belly's doors shut", async () => {
  const run = launched();
  const { c } = run;
  run.fly(0.1);
  expect(c.orbiterInfo()!.phase).toBe("pad");
  await run.at(5);
  let I = c.orbiterInfo()!;
  expect(I.phase).toBe("ascent");
  expect(I.hydraulics).toBe(3);
  expect(I.apus.every((a) => a.speed > 95)).toBe(true);
  expect(I.lights).toEqual([]);
  await run.on(700, () => c.orbiterInfo()!.phase === "orbit" && c.orbiterInfo()!.doors.leftLatch === 1);
  I = c.orbiterInfo()!;
  expect(I.phase).toBe("orbit");
  expect(I.doors.left).toBe(1);
  expect(I.apus.every((a) => a.speed < 60)).toBe(true);
  expect(I.apus[0]!.fuel).toBeWithin(80, 95);
  expect(I.lights).toEqual([]);
}, 300_000);

test("on orbit the aft thrusters drink from the orbital engines' tanks, the fuller first, while those hold the way home; by the engineer alone", () => {
  const o = orbiting();
  const { c } = o;
  const kg = () => ({ ...fleet.shuttle.kg });
  o.run(1);
  expect(c.shuttleProp.inter).toBe(true);
  const full = kg();
  const turn = () => {
    Object.assign(c, { touchInput: { pitch: 0, yaw: 1, roll: 0 } });
    o.run(5);
    Object.assign(c, { touchInput: { pitch: 0, yaw: 0, roll: 0 } });
  };
  turn();
  expect([kg().rcsL, kg().rcsR]).toEqual([full.rcsL, full.rcsR]);
  expect(full.omsL + full.omsR - kg().omsL - kg().omsR).toBeGreaterThan(1);
  expect(Math.abs(kg().omsL - kg().omsR)).toBeLessThan(1);
  // (kept in a save)
  const save = checkCraft(JSON.parse(JSON.stringify(captureCraft(c))))!;
  restoreCraft(c, save);
  expect(c.shuttleProp.inter).toBe(true);
  // (what the way home takes, no more: their own again)
  fleet.shuttle.kg.omsL = fleet.shuttle.kg.omsR = 1500;
  o.run(1);
  expect(c.shuttleProp.inter).toBe(false);
  expect(c.shuttleProp.valves).toEqual({});
  const own = kg();
  turn();
  expect([kg().omsL, kg().omsR]).toEqual([1500, 1500]);
  expect(kg().rcsL + kg().rcsR).toBeLessThan(own.rcsL + own.rcsR);
  // (no engineer: the crew's valves left alone)
  resetFlights();
  const q = orbiting();
  q.c.shuttleProp.inter = false;
  q.c.shuttleProp.valves = {};
  q.s.shuttleEngineer = false;
  q.run(1);
  expect(q.c.shuttleProp.valves).toEqual({});
}, 300_000);

test("both helium valves of the upper engine shut in the climb: it stops, once, and the guidance knows it", async () => {
  const run = launched();
  const { c } = run;
  await run.at(150);
  c.orbiterSwitch(`${sys}A-status`, 0);
  run.fly(0.5);
  expect(c.ascent!.out).toBeNull();
  c.orbiterSwitch(`${sys}B-status`, 0);
  run.fly(0.5);
  expect(c.ascent!.out?.engine).toBe(0);
  expect(run.msgs.filter((m) => /Upper main engine lost/.test(m)).length).toBe(1);
  run.fly(1);
  expect(run.msgs.filter((m) => /engine/i.test(m) && /lost/.test(m)).length).toBe(1);
  expect([...c.orbiter.shut]).toEqual([0]);
  // (the climb over: forgotten, for the next one)
  c.ascent!.cut = c.ascent!.t;
  run.fly(0.1);
  expect(c.orbiter.shut.size).toBe(0);
}, 300_000);

test("on a final: three hydraulic systems from the first frame; two lost, the surfaces weaker, the brakes halved; none, no control", () => {
  const { c, fly } = glideFrom(ON_FINAL, "shuttle");
  fly(1);
  expect(c.orbiterInfo()!.hydraulics).toBe(3);
  expect(c.orbiter.effects.surfaces).toBe(1);
  for (const k of ["", "[2]"]) c.orbiterSwitch(`apu/apu${k}/apu-operate`, 0);
  fly(20);
  expect(c.orbiterInfo()!.hydraulics).toBe(1);
  expect(c.orbiter.effects.surfaces).toBeCloseTo(0.55, 6);
  expect(c.orbiter.effects.brakes).toBe(0.5);
  expect(c.orbiterInfo()!.lights).toContain("hyd-press");
  c.orbiterSwitch("apu/apu[1]/apu-operate", 0);
  fly(20);
  expect(c.orbiter.effects.surfaces).toBe(0);
  // (his switches are the crew's to move back: not set again within the phase)
  c.orbiterSwitch("apu/apu[1]/apu-operate", 1);
  fly(20);
  expect(c.orbiterInfo()!.hydraulics).toBe(1);
});

test("on orbit: a cell fails — its alarm, its checklist's action, two cells for three buses; a Freon pump by the crew's own switch", () => {
  const { c, msgs, run } = orbiting();
  run(1);
  expect(c.systemsInfo()!.shuttle!.lights).toEqual([]);
  c.systemsFail("fuelCell");
  run(1);
  const unit = c.systemsOf("shuttle")!.failures[0]!.unit!;
  expect(c.orbiter.power.main[unit]).toBe(0);
  expect(c.systemsInfo()!.shuttle!.alarm).toBe(true);
  c.orbiterSilence();
  expect(c.systemsInfo()!.shuttle!.alarm).toBe(false);
  c.systemsFix("fuelCell");
  run(FIX_S.fuelCell + 1);
  expect(c.systemsInfo()!.failures).toEqual([]);
  expect(c.orbiter.power.main.every((v) => v > 26.4)).toBe(true);
  expect(c.orbiterInfo()!.cells[unit]!.failed).toBe(true);
  c.systemsFail("freon");
  run(1);
  const loop = c.systemsOf("shuttle")!.failures.find((f) => f.kind === "freon")!.unit! + 1;
  c.orbiterSwitch(`atcs/freon-pump-${loop}-status`, -1);
  run(1);
  expect(c.systemsInfo()!.failures).toEqual([]);
  expect(msgs.some((m) => /set aside/.test(m))).toBe(true);
});

test("the bay's doors: the engineer powers them; alone, the crew must; no electricity, no thruster, no doors", () => {
  const { c, s, run } = orbiting();
  expect(c.shuttleBaySet(true)).toMatch(/opening/);
  run(0.5);
  expect(c.orbiterInfo()!.moved["atcs/flow-bypass-1-status"]).toBe(0);
  c.shuttleBaySet(false);
  s.shuttleEngineer = false;
  for (const k of [1, 2]) c.orbiterSwitch(`mechanical/pb-door-sys${k}-enable`, 0);
  expect(c.shuttleBaySet(true)).toMatch(/R13/);
  expect(c.shuttleBay).toBe(false);
  c.orbiterSwitch("mechanical/pb-door-sys2-enable", 1);
  expect(c.shuttleBaySet(true)).toMatch(/opening/);
  c.shuttleBaySet(false);
  for (const k of ["", "[1]", "[2]"]) c.orbiterSwitch(`electrical/fc${k}/reactant-valve-status`, 0);
  run(0.5);
  expect(c.systemsEffects().powerOut).toBe(true);
  expect(c.shuttleBaySet(true)).toMatch(/no electricity/);
  expect(c.orbiterSwitch("nothing/here", 1)).toMatch(/No such switch/);
  expect(c.orbiterSwitch("cws/cw-mode", Number.NaN)).toMatch(/No such switch/);
});

test("days with the bay shut: the engineer opens it before the evaporator's water is gone; without him, the loops warm", () => {
  for (const engineer of [true, false]) {
    const { c, s, msgs } = orbiting();
    s.shuttleEngineer = engineer;
    const S = c.systemsOf("shuttle")!;
    for (let i = 0; i < 24 * 60; i++) c.orbiterStep(S, 60);
    expect([engineer, c.shuttleBay]).toEqual([engineer, engineer]);
    expect([engineer, c.orbiterInfo()!.lights.includes("freon-loop")]).toEqual([engineer, !engineer]);
    expect(msgs.some((m) => /radiators/.test(m))).toBe(engineer);
    resetFlights();
  }
});

test("a deorbit's switches: the first unit alone and the bay shut, all three nearer the air; the ammonia's second tank; a purge a day", () => {
  const { c } = orbiting();
  const S = c.systemsOf("shuttle")!;
  c.shuttleBaySet(true);
  c.entryRun = { phase: "wait", tBurn: 1e9 } as never;
  c.orbiterStep(S, 1);
  expect(c.orbiter.state.phase).toBe("orbit");
  c.entryRun = { phase: "burn", tBurn: 0 } as never;
  c.orbiterStep(S, 30);
  expect(c.orbiter.state.phase).toBe("deorbit");
  expect(c.shuttleBay).toBe(false);
  expect(c.orbiterInfo()!.apus.map((a) => a.speed > 90)).toEqual([true, false, false]);
  expect(c.orbiterInfo()!.lights).toEqual([]);
  c.entryRun = null as never;
  c.orbiterStep(S, 1);
  expect(c.orbiter.state.phase).toBe("orbit");
  // (its reactants, its oxygen and its electricity: the generic figures the tablet reads)
  expect(S.battery).toBeWithin(4500, 5000);
  expect(S.o2).toBeWithin(1700, 1771);
  expect(S.flat).toBe(false);
  for (const q of c.orbiter.state.cells) q.foul = 0.2;
  c.orbiterStep(S, 10);
  expect(c.orbiter.state.sw["electrical/fc/purge-valve-status"]).toBe(1);
  for (let i = 0; i < 30; i++) c.orbiterStep(S, 10);
  expect(c.orbiter.state.sw["electrical/fc/purge-valve-status"]).toBeUndefined();
  expect(c.orbiter.state.sw["electrical/purge-heater-switch"]).toBeUndefined();
  expect(c.orbiter.state.cells[0].foul).toBeLessThan(0.01);
});

test("begun in the middle: stopped on the runway, its units off; on orbit with its bay open, its radiators flowing; without the engineer, the phase still followed", () => {
  const { c, fly } = glideFrom(ON_FINAL, "shuttle");
  fly(0.1);
  c.rolling = {} as never;
  c.orbiter = new (c.orbiter.constructor as new () => typeof c.orbiter)();
  c.orbiterStep(c.systemsOf("shuttle")!, 1);
  expect(c.orbiter.state.phase).toBe("ground");
  expect(c.orbiterInfo()!.hydraulics).toBe(0);
  const o = orbiting();
  const S = o.c.systemsOf("shuttle")!;
  o.c.shuttleBay = true;
  o.c.orbiter = new (o.c.orbiter.constructor as new () => typeof o.c.orbiter)();
  o.c.orbiterStep(S, 1);
  expect(o.c.orbiterInfo()!.moved["atcs/flow-bypass-1-status"]).toBe(0);
  // (back from a deorbit given up, the bay reopened: the radiators again)
  o.c.orbiter.state.phase = "deorbit";
  o.c.orbiterSwitch("atcs/flow-bypass-1-status", 1);
  o.c.orbiterStep(S, 1);
  expect(o.c.orbiterInfo()!.moved["atcs/flow-bypass-1-status"]).toBe(0);
  o.s.shuttleEngineer = false;
  o.c.entryRun = { phase: "burn", tBurn: 0 } as never;
  o.c.orbiterStep(S, 1);
  expect(o.c.orbiter.state.phase).toBe("deorbit");
  expect(o.c.orbiterInfo()!.moved["apu/apu/apu-operate"]).toBeUndefined();
  expect(o.c.shuttleBay).toBe(true);
  // (a light that came on within a long step is told with it)
  o.c.orbiterSwitch("eclss/avbay/imu-fan-B-switch", 0);
  o.c.orbiterStep(S, 600);
  expect(o.c.orbiter.effects.rang).toContain("imu-dlma");
});

test("on the runway: rolling, still the entry's; a minute stopped, the units off, the ammonia then its second tank", () => {
  const { c, fly } = glideFrom(ON_FINAL, "shuttle");
  fly(0.2);
  const S = c.systemsOf("shuttle")!;
  c.rolling = {} as never;
  c.orbiterStep(S, 40);
  expect(c.orbiterInfo()!.phase).toBe("entry");
  c.airFlight.last = { ...c.airFlight.last!, speed: 0 };
  c.orbiterStep(S, 40);
  expect(c.orbiterInfo()!.phase).toBe("entry");
  c.orbiterStep(S, 40);
  expect(c.orbiterInfo()!.phase).toBe("ground");
  c.orbiterStep(S, 60);
  expect(c.orbiterInfo()!.hydraulics).toBe(0);
  expect(c.orbiterInfo()!.lights).toEqual([]);
  c.orbiter.state.nh3[0] = 0;
  c.orbiterStep(S, 1);
  expect(c.orbiter.state.sw["atcs/nh3-controller-B-switch"]).toBe(1);
  expect(c.orbiter.state.sw["atcs/nh3-controller-A-switch"]).toBeUndefined();
});

test("the state saved: switches, tanks, the bay — back as they were", () => {
  const { c, run } = orbiting();
  c.shuttleBaySet(true);
  c.orbiterSwitch("electrical/bus/tie-switch", 1);
  run(5);
  c.orbiter.state.apus[1].fuel = 50;
  const b = checkCraft(JSON.parse(JSON.stringify(captureCraft(c))));
  expect(b).not.toBeNull();
  const want = structuredClone(c.orbiter.state);
  c.newFlight();
  expect(c.orbiter.state.apus[1].fuel).toBeGreaterThan(100);
  expect(c.shuttleBay).toBe(false);
  restoreCraft(c, b!);
  expect(c.orbiter.state).toEqual(want);
  expect(c.shuttleBay).toBe(true);
  expect(checkCraft({ ...b, shuttle: { ...b!.shuttle, systems: { sw: {} } } })).toBeNull();
});
