import { afterEach, expect, test } from "bun:test";
import { fleetStart } from "../src/fleet";
import { ourGroundPose } from "../src/game/place";
import { Simulation } from "../src/sim";
import { setGroundRelief } from "../src/system/our-surface";
import { M_SECONDS } from "../src/units";
import { flight, resetFlights, type Run } from "./helpers/flight";

// A craft placed each frame — another player's followed, a wreck falling: controls.ts `puppet` — stands where it is said to be in the picture:
// at the instant the frame is drawn, its end. Placed for the frame's start until 28 Dec 2026, while the scene's clock moved on: the Earth had
// gone some 500 m along its orbit by then, and the eye was drawn that far off its place — under the sea, or hundreds of metres over it.

afterEach(() => {
  setGroundRelief("earth", null);
  resetFlights();
  fleetStart(0, "ranger");
});

type V3 = [number, number, number];
const AT = { lat: 43.12, lon: 5.4 };

/** an F-35 over the sea, then placed as a puppet at the same body-fixed place, at rest */
function followed(): { run: Run; sim: Simulation; p: V3 } {
  setGroundRelief("earth", () => 49);
  const g = ourGroundPose("earth", AT.lat, AT.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.1);
  const own = run.c.netOwn()!;
  const [p, fwd, up] = [[...own.p] as V3, [...own.fwd] as V3, [...own.up] as V3];
  run.c.puppet = () => run.c.netPlaceEarth(p, [0, 0, 0], fwd, up);
  const sim = new Simulation(run.s, run.c, { water: { clock: 0 } } as never);
  sim.setTime(run.c.nowTime());
  run.s.animate = true;
  return { run, sim, p };
}
/** how far the craft is, at the instant drawn, from where it was said to be [m] */
const off = (run: Run, sim: Simulation, p: V3) => {
  run.c.time = run.c.shipTime = sim.time;
  const q = run.c.netOwn()!.p;
  return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
};

test("the witness: placed for the frame's start, as before, it is seen hundreds of metres off", () => {
  const { run, sim, p } = followed();
  const step = run.c.puppetStep.bind(run.c);
  run.c.puppetStep = () => step();
  sim.step(1 / 60);
  expect(off(run, sim, p)).toBeGreaterThan(300);
});

test("paused: it stays, and the clock with it", () => {
  const { run, sim, p } = followed();
  sim.step(1 / 60);
  run.s.animate = false;
  const t0 = sim.time;
  for (let k = 0; k < 3; k++) sim.step(1 / 60);
  expect(sim.time).toBe(t0);
  expect(off(run, sim, p)).toBeLessThan(0.1);
});

for (const dt of [1 / 60, 1 / 20])
  test(`a craft placed each frame, ${Math.round(1 / dt)} images/s: where it is said to be when the frame is drawn`, () => {
    const { run, sim, p } = followed();
    for (let k = 0; k < 5; k++) {
      const t0 = sim.time;
      sim.step(dt);
      expect((sim.time - t0) * M_SECONDS).toBeCloseTo(dt, 5);
      expect(off(run, sim, p)).toBeLessThan(0.1);
    }
  });
