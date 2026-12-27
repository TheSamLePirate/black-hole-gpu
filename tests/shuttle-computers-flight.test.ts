// The Space Shuttle's five computers lost in flight, on the real controller (src/controller/orbiter.ts, src/shuttle/computers.ts): one of
// them, its thrusters' manifolds with it; the four that fly together, nothing answering until the backup is engaged — in the glide, in the
// climb, all the way to the orbit, the flight given back to the primaries there.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { captureCraft, checkCraft, restoreCraft } from "../src/controller/craftsave";
import { advanceFrameClock } from "../src/frameclock";
import { ourOrbitPose } from "../src/game/place";
import { launched } from "./helpers/climb";
import { flight, resetFlights } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";

setDefaultTimeout(400_000);
afterEach(resetFlights);

const ON_FINAL = { alongKm: -30, acrossKm: 0, hKm: 9, speed: 230, vs: -60, psiDeg: 0 };

function orbiting() {
  const P = ourOrbitPose({ body: "earth", altKm: 340, inc: 28 } as never, 0);
  const { c, msgs } = flight({ X: P.X, fwd: P.fwd, up: P.up, vel: P.vel } as never, false, "shuttle");
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 30); i++) {
      advanceFrameClock(1000 / 30);
      c.flyShip(1 / 30, null as never);
      if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
    }
  };
  run(0.2);
  return { c, msgs, run };
}

test("on orbit: one of the two that fly lost — half the manifolds with it, its displays —, given back by its checklist's action", () => {
  const { c, run } = orbiting();
  const I = () => c.orbiterInfo()!.computers;
  expect(I().running).toEqual([1, 2, 4]);
  expect(I().systems).toBe(4);
  const jets = () => {
    const V = c.shuttleProp.live();
    return [1, 2, 3, 4, 5].filter((m) => (V[`rcs/mfold-left-rcs-valve-${m}`] ?? 1) > 0);
  };
  expect(jets()).toEqual([1, 2, 3, 4, 5]);
  const S = c.systemsOf("shuttle")!;
  c.systemsFail("gpc");
  S.failures[0]!.unit = 0;
  c.orbiter.state.dps.gpcs[0]!.dead = true;
  run(1);
  expect(I().strings).toEqual([false, true, false, true]);
  expect(jets()).toEqual([2, 4]);
  expect(I().displays).toEqual([null, 2, null, 2]);
  expect(I().votes).toEqual(["1→1"]);
  expect(c.orbiterInfo()!.alarm).toBe(true);
  expect(I().fly).toBe(true);
  c.systemsFix("gpc");
  run(3);
  expect(S.failures.every((f) => f.fixed)).toBe(true);
  expect(I().strings).toEqual([true, true, true, true]);
  expect(I().running).toEqual([2, 3, 4]);
  expect(jets()).toEqual([1, 2, 3, 4, 5]);
  expect(c.orbiterInfo()!.lights).toEqual([]);
});

test("in the glide: the four stopped together, nothing answers the stick; the backup engaged, it does", () => {
  const { c, fly } = glideFrom(ON_FINAL, "shuttle");
  fly(0.5);
  const roll = (s: number) => {
    Object.assign(c, { touchInput: { pitch: 0, yaw: 0, roll: 1 } });
    fly(s);
    const w = Math.abs(c.pilot.omega[2]!);
    Object.assign(c, { touchInput: { pitch: 0, yaw: 0, roll: 0 } });
    return w;
  };
  expect(roll(1)).toBeGreaterThan(0.05);
  fly(2);
  c.systemsFail("gpcSet");
  fly(0.2);
  expect(c.orbiterInfo()!.computers).toMatchObject({ fly: false, running: [5], halted: [1, 2, 3, 4] });
  expect(c.orbiterInfo()!.surfaces).toBe(0);
  const w0 = Math.abs(c.pilot.omega[2]!);
  expect(Math.abs(roll(1) - w0)).toBeLessThan(0.02);
  // (a primary has no programme left to give the flight back to)
  expect(c.orbiterBackup(true)).not.toMatch(/not ready|pas prêt/);
  fly(0.2);
  expect(c.orbiterInfo()!.computers).toMatchObject({ fly: true, backup: true, displays: [5, null, 5, null] });
  expect(c.systemsOf("shuttle")!.failures.every((f) => f.fixed)).toBe(true);
  expect(roll(1)).toBeGreaterThan(0.05);
  expect(c.orbiterBackup(false)).toMatch(/orbit/);
});

test("in the climb: the second lost, the orbit reached on the three others; its string given back there", async () => {
  const run = launched();
  const { c } = run;
  await run.at(20);
  c.systemsFail("gpc");
  c.orbiter.state.dps.gpcs[1]!.dead = true;
  c.systemsOf("shuttle")!.failures[0]!.unit = 1;
  await run.at(21);
  expect(c.orbiterInfo()!.computers).toMatchObject({ strings: [true, false, true, true], votes: ["1→2", "2→2", "3→2", "4→2"] });
  c.systemsFix("gpc");
  await run.at(25);
  expect(c.orbiterInfo()!.computers).toMatchObject({ strings: [true, false, true, true], votes: [], displays: [1, 3, 5, 4] });
  expect(await run.on(700, () => c.orbiterInfo()!.phase === "orbit")).toBe(true);
  await run.on(2, () => false);
  expect(c.orbiterInfo()!.computers.strings).toEqual([true, true, true, true]);
  expect(c.ascent?.cut ?? 1).not.toBeNull();
});

test("in the climb: the four lost at a minute and a half, the backup engaged three seconds later: the orbit all the same; the primaries back there", async () => {
  const run = launched();
  const { c } = run;
  await run.at(90);
  c.systemsFail("gpcSet");
  await run.at(93);
  expect(c.orbiterInfo()!.computers.fly).toBe(false);
  c.systemsFix("gpcSet");
  await run.at(94);
  expect(c.orbiterInfo()!.computers).toMatchObject({ fly: true, backup: true });
  // (saved with it engaged)
  const kept = structuredClone(c.orbiter.state.dps);
  const b = checkCraft(JSON.parse(JSON.stringify(captureCraft(c))));
  restoreCraft(c, b!);
  expect(c.orbiter.state.dps).toEqual(kept);
  expect(await run.on(700, () => c.orbiterInfo()!.phase === "orbit")).toBe(true);
  expect(c.airFlight.failure).toBeFalsy();
  expect(await run.on(400, () => !c.orbiter.state.dps.engaged)).toBe(true);
  await run.on(2, () => false);
  expect(c.orbiterInfo()!.computers).toMatchObject({ backup: false, running: [1, 2, 4], strings: [true, true, true, true] });
  expect(c.orbiterInfo()!.lights).toEqual([]);
});

test("in the climb: nobody engages the backup: the stack is lost to its guidance, its engines run until the tank is dry", async () => {
  const run = launched();
  const { c } = run;
  await run.at(200);
  c.systemsFail("gpcSet");
  await run.at(204);
  const power = c.ascent!.power;
  expect(power).toBeGreaterThan(60);
  const nose = c.pilot.omega.map(Math.abs);
  await run.at(230);
  expect(c.ascent!.power).toBe(power);
  expect(c.orbiterInfo()!.computers.fly).toBe(false);
  // (nothing stops the turn it had)
  expect(Math.max(...c.pilot.omega.map((x, i) => Math.abs(Math.abs(x) - nose[i]!)))).toBeLessThan(0.02);
});
