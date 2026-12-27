// The Space Shuttle flown by the hands that its panels give, on the real controller (docs/PLAN-NAVETTE-HELICOPTERES.md, N30): the main engines'
// power on the lever, the boosters and the tank let go by their buttons, the speed brake on the same lever, the body flap by its switch, the
// hand controllers without power, the aft station's SENSE.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { checkAscent } from "../src/controller/ascent";
import { enginePower } from "../src/shuttle/aborts";
import { sensed } from "../src/controller/orbiter";
import { handPower } from "../src/controller/shuttle";
import { fleet } from "../src/fleet";
import { launched } from "./helpers/climb";
import { resetFlights } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";

setDefaultTimeout(400_000);
afterEach(resetFlights);

test("the climb: its power by hand, held as asked, the computers' again; the boosters let go early, the tank waiting for its button; the orbit", async () => {
  const run = launched();
  const { c } = run;
  await run.at(30);
  expect(c.shuttleLever()).toBeCloseTo(1, 2);
  // (its least on the lever's stop)
  c.shuttleThrottle(0);
  await run.at(33);
  expect(c.ascent!.power).toBe(67);
  c.shuttleThrottle(0.8);
  await run.at(35);
  expect(c.ascent!.power).toBeCloseTo(handPower({ byHand: true, lever: 0.8 })!, 9);
  c.shuttleThrottle(null);
  await run.at(36);
  expect(c.ascent!.power).toBeCloseTo(104.5, 6);
  // ---- the boosters: their switch, their thrust, then theirs
  expect(c.ascentSeparate("tank")).toMatch(/boosters/);
  expect(c.ascentSeparate("boosters")).toMatch(/MAN\/AUTO/);
  c.orbiterSwitch("sep/srb-mode", 1);
  await run.at(80);
  expect(c.ascentSeparate("boosters")).toMatch(/burn/);
  await run.at(119);
  c.ascentSeparate("boosters");
  await run.at(119.2);
  expect(fleet.stack!.boost).toBeNull();
  expect(c.ascentSeparate("boosters")).toMatch(/gone/);
  // ---- the tank: held while they burn, then until its button
  c.orbiterSwitch("sep/et-mode", 1);
  expect(c.ascentSeparate("tank")).toMatch(/burn/);
  expect(await run.on(500, () => c.ascent?.cut != null)).toBe(true);
  const cut = c.ascent!.t;
  await run.at(cut + 40);
  expect(fleet.stack?.tank).not.toBeNull();
  c.ascentSeparate("tank");
  await run.on(1, () => !c.ascent);
  expect(c.ascent).toBeNull();
  expect(c.airFlight.failure).toBeFalsy();
  expect(run.seen.g).toBeLessThan(3.2);
});

test("by hand nobody holds the three g: said", async () => {
  const run = launched();
  const { c, radio } = run;
  await run.at(400);
  c.shuttleThrottle(1);
  await run.on(110, () => c.ascent?.cut != null);
  expect(radio.join()).toMatch(/three g: throttle back|trois g : réduisez/);
  expect(run.seen.g).toBeGreaterThan(3.1);
});

test("without a computer the boosters stay: nobody lets them go, until the backup flies", async () => {
  const run = launched();
  const { c } = run;
  await run.at(110);
  c.systemsFail("gpcSet");
  await run.at(128);
  expect(fleet.stack!.boost).not.toBeNull();
  c.orbiterBackup(true);
  await run.at(129);
  expect(fleet.stack!.boost).toBeNull();
});

test("the glide: the speed brake on the lever under the autopilot; the body flap moved, held, given back; the stick without power", () => {
  const { c, fly } = glideFrom({ alongKm: -60, acrossKm: 5, hKm: 21, speed: 600, vs: -90, psiDeg: 0 }, "shuttle", "Edwards");
  fly(2);
  c.shuttleThrottle(0.4);
  fly(6);
  expect(c.airBrake).toBeCloseTo(0.6, 6);
  expect(c.shuttle.brake).toBeCloseTo(0.6, 2);
  c.shuttleThrottle(null);
  fly(4);
  expect(c.airBrake).not.toBeCloseTo(0.6, 3);

  const was = c.shuttle.flap!;
  c.shuttleFlap(-1);
  fly(3);
  const down = c.shuttle.flap!;
  expect(down).toBeGreaterThan(was + 0.03);
  c.shuttleFlap(0);
  fly(3);
  expect(c.shuttle.flap!).toBeCloseTo(down, 3);
  c.shuttleFlap(null);
  fly(8);
  expect(c.shuttle.flap!).toBeLessThan(down - 0.02);

  c.pilot.setAuto("none");
  const roll = () => {
    Object.assign(c, { touchInput: { pitch: 0, yaw: 0, roll: 1 } });
    fly(1);
    Object.assign(c, { touchInput: { pitch: 0, yaw: 0, roll: 0 } });
    const w = Math.abs(c.pilot.omega[2]!);
    fly(2);
    return w;
  };
  expect(roll()).toBeGreaterThan(0.05);
  for (const k of ["cdr", "plt", "aft"]) c.orbiterSwitch(`fcs/controller-power-${k}`, 0);
  fly(0.2);
  expect(c.orbiter.effects.stick).toBe(false);
  expect(roll()).toBeLessThan(0.02);
});

test("SENSE: ahead, aft, up through the overhead windows — each a turn of the same push", () => {
  const push: [number, number, number] = [1, 2, 3];
  expect(sensed(0, push)).toEqual([1, 2, 3]);
  expect(sensed(-1, push)).toEqual([-1, 2, -3]);
  expect(sensed(1, push)).toEqual([-1, 3, 2]);
});

test("a main engine without its hydraulics: held at the power it had, the two others give way at three g; the orbit all the same", async () => {
  const run = launched();
  const { c } = run;
  const told: string[] = [];
  c.onPilotMessage = (m) => told.push(m);
  await run.at(50);
  c.s.shuttleEngineer = false;
  const at = c.ascent!.power;
  expect(at).toBeLessThan(100);
  // ---- throttled down about the greatest dynamic pressure: held there, the two others up again
  c.orbiterSwitch("apu/apu/tvc-isolation-valve-status", 0);
  await run.at(75);
  const A = () => c.ascent!;
  expect(Math.abs(A().held[0]! - at)).toBeLessThan(1.5);
  expect(A().held.slice(1)).toEqual([null, null]);
  expect(enginePower(A(), 1)).toBeCloseTo(104.5, 6);
  expect(A().power).toBeCloseTo((A().held[0]! + 209) / 3, 6);
  expect(told.filter((m) => /hydraul/.test(m)).length).toBe(1);
  // ---- its valve open again, it answers; shut again at full power, for good
  c.orbiterSwitch("apu/apu/tvc-isolation-valve-status", 1);
  await run.at(76);
  expect(A().power).toBeCloseTo(104.5, 6);
  c.orbiterSwitch("apu/apu/tvc-isolation-valve-status", 0);
  await run.at(80);
  // (a save keeps it)
  expect(c.ascentSave()!.held).toEqual([A().held[0], null, null]);
  expect(checkAscent(JSON.parse(JSON.stringify(c.ascentSave())))).toBe(true);
  expect(await run.on(500, () => c.ascent?.cut != null || (fleet.stack!.boost === null && enginePower(A(), 1) < 90))).toBe(true);
  expect(A().cut).toBeNull();
  expect(enginePower(A(), 0)).toBeCloseTo(104.5, 1);
  expect(enginePower(A(), 1)).toBeLessThan(90);
  expect(await run.on(500, () => c.ascent?.cut != null)).toBe(true);
  await run.at(A().t + 0.1);
  expect(A().held).toEqual([null, null, null]);
  expect(await run.on(60, () => !c.ascent)).toBe(true);
  expect(c.airFlight.failure).toBeFalsy();
  // (the two others at 67 % at the least: past three g by the end, as it would)
  expect(run.seen.g).toBeLessThan(3.7);
  console.log(`    a locked engine: ${run.seen.g.toFixed(2)} g at most, off by ${told.at(-1)}`);
});
