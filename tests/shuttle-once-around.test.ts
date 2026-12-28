// The Space Shuttle's launch abandoned for one turn of the Earth (docs/PLAN-NAVETTE-HELICOPTERES.md, N25): an engine lost at T+4 min 20, the low
// orbit, made round, then home at once on the first pass — flown whole on the real controller, with its own engines, to the stop. And where the
// Earth will have carried a runway by then: the unit its turn is counted in, wrong until 26 Dec 2026.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { carried, onceTo } from "../src/controller/aborts";
import { place } from "../src/controller/ascent";
import { fleet, fleetStart } from "../src/fleet";
import { ourGroundPose } from "../src/game/place";
import { runwayFrame, setWorldRunways, WHITE_SANDS } from "../src/game/sites";
import type { Vec3 } from "../src/math/vec3";
import { gameTimeOf } from "../src/system/iss";
import { M_SECONDS } from "../src/units";
import { launched } from "./helpers/climb";
import { flight, resetFlights } from "./helpers/flight";

// (40 to 51 s here, 130 to over 200 s on GitHub's runners: a red run on time alone, 27 Dec 2026)
setDefaultTimeout(780_000);
afterEach(() => {
  setWorldRunways([]);
  resetFlights();
});

test("carried by the Earth: a turn in a sidereal day, a quarter in a quarter of it, the pole where it is", () => {
  const pole: Vec3 = [0, 0, 1];
  const x: Vec3 = [1, 0, 0];
  const day = 86_164;
  for (const [s, to] of [
    [day, [1, 0, 0]],
    [day / 4, [0, 1, 0]],
    [day / 2, [-1, 0, 0]],
  ] as const)
    carried(x, pole, s).forEach((v, i) => expect(v).toBeCloseTo(to[i]!, 3));
  expect(carried(pole, pole, 5000)).toEqual(pole);
});

test("one turn from Kennedy: New Mexico for the station's orbit, Kennedy itself for one due east", async () => {
  for (const [inc, name] of [
    [51.6, /White Sands/],
    [28.5, /Kennedy/],
  ] as const) {
    const { c, at } = launched();
    c.launchGoal = { altKm: 300, incDeg: inc };
    await at(5);
    expect(onceTo(place(c)!, c.ascent!.N).name).toMatch(name);
    resetFlights();
  }
});

test("an engine lost at T+4 min 20, once around: its orbit round, the burn on the first pass, landed in New Mexico within two hours", async () => {
  setWorldRunways([{ ...runwayFrame(WHITE_SANDS, WHITE_SANDS.len!, WHITE_SANDS.hw!), world: { field: "KHMN", measuring: false } }]);
  const w = flight(ourGroundPose("earth", 28.615, -80.69, 0), false, "shuttle");
  const { c, s } = w;
  s.autoWarp = true;
  const t0 = gameTimeOf(Date.UTC(2026, 9, 2, 12));
  c.time = c.shipTime = t0;
  fleetStart(t0, "shuttle");
  fleet.active = "shuttle";
  fleet.activePose = () => c.activePoseNow();
  const radio: string[] = [];
  c.onRadio = (m) => radio.push(m);
  c.padPlace("lc39a");
  c.padDo("start", { from: 31 });
  const min = () => ((c.nowTime() - t0) * M_SECONDS) / 60;
  const until = async (done: () => boolean, most: number) => {
    for (let k = 0; k < most * 30 && !done(); k++) {
      const was = c.nowTime();
      w.fly(1 / 30);
      const dt = (c.nowTime() - was) * M_SECONDS;
      c.ascentLoose(dt);
      c.padStep(dt);
      // (the planner's worker answers between two frames)
      if (k % 10 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return done();
  };
  expect(await until(() => (c.ascent?.t ?? 0) > 200, 260)).toBe(true);
  expect(c.padDo("abort-aoa")).toMatch(/speed|vitesse/);
  await until(() => c.ascent!.t > 260, 80);
  c.padDo("engine-out");
  expect(c.padDo("abort-aoa")).toMatch(/White Sands/);
  expect(c.ascentNow()!.abort).toMatchObject({ mode: "aoa", leg: "out" });
  expect(await until(() => !c.ascent, 500)).toBe(true);
  expect(c.pilot.auto).toBe("circularize");
  expect(c.onceHome?.name).toMatch(/White Sands/);
  // (one 195 km up is an orbit, a burn to be planned: taken for a fall until 26 Dec 2026)
  expect(await until(() => c.entryRun?.phase === "wait", 300)).toBe(true);
  expect(c.onceHome).toBeNull();
  expect(await until(() => !!c.ourLanded || !!c.ejection, 1500)).toBe(true);
  const L = c.entryLog!.summary().touchdown!;
  console.log(
    `    ${min().toFixed(0)} min, ${L.along.toFixed(0)} m past the threshold, ${L.across.toFixed(1)} m off, ${L.sink.toFixed(1)} m/s`,
  );
  expect(c.ejection ?? null).toBeNull();
  expect(c.airFlight.failure).toBeNull();
  expect(min()).toBeWithin(90, 120);
  expect(L.along).toBeWithin(100, 1500);
  expect(Math.abs(L.across)).toBeLessThan(15);
  expect(radio.filter((m) => /once around|A O A/i.test(m)).length).toBe(1);
});
