import { afterEach, expect, test } from "bun:test";
import { cameraFrame } from "../src/camera";
import { advanceFrameClock } from "../src/frameclock";
import { ourOrbitPose } from "../src/game/place";
import { M_METRES, solarBody, solarState } from "../src/system/solar";
import { C_MPS } from "../src/units";
import { flight, resetFlights } from "./helpers/flight";

// The Endurance from 800 km over the Earth to 100 km over the Moon, planned and flown by the real controller, no page: a burn of
// twenty-two minutes (0.24 g), its departure re-aimed in flight, a correction, the capture. (The plan asked 8.18 km/s, 8.12 of it across
// the orbit's plane, or none was found: the burn aimed as an impulse — 29 Dec 2026, system/our-plan.ts longBurn.)
afterEach(resetFlights);

test("the Endurance to the Moon: planned near 3.1 km/s, flown for that, in orbit about the Moon at the height asked", async () => {
  const { c, s } = flight(ourOrbitPose({ body: "earth", altKm: 800, inc: 51.6 }, 0), false, "endurance");
  s.engine = "crew";
  s.crewG = 2;
  s.animate = true;
  for (let i = 0; i < 3; i++) c.flyShip(1 / 30, null as never);
  const r = await c.missionPlan({ target: "moon", altKm: 100 });
  if (!r.ok) throw new Error(r.note);
  expect(Math.hypot(...r.burns[0]!.dv)).toBeLessThan(3200);
  c.missionCommit();
  expect(c.fcExecute()).toBeNull();
  const spent = () => c.spent * C_MPS;
  let departed = 0;
  for (let i = 0; i < 60_000 && (c.pilot.auto !== "none" || c.plan.nodes.length); i++) {
    // (the re-aims come back from the planner between two frames)
    if (i % 5 === 0) await new Promise((q) => setImmediate(q));
    advanceFrameClock(1000 / 30);
    c.flyShip(1 / 30, null as never);
    if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
    if (!departed && !c.plan.nodes.some((n) => n.role === "depart")) departed = spent();
    // (the capture done: the circle trimmed by its own autopilot — there already)
    if (!c.plan.nodes.length && c.ourNav(cameraFrame(s))?.ref === "moon") break;
  }
  const nav = c.ourNav(cameraFrame(s))!;
  const M = solarState("moon", nav.t);
  const h = (Math.hypot(...nav.X.map((x, k) => x - M.pos[k]!)) - solarBody("moon")!.radius) * (M_METRES / 1e3);
  console.log(`  departed for ${departed.toFixed(0)} m/s, ${spent().toFixed(0)} in all; about ${nav.ref}, ${h.toFixed(0)} km up`);
  expect(nav.ref).toBe("moon");
  expect(Math.abs(h - 100)).toBeLessThan(30);
  expect(departed).toBeLessThan(3250);
  expect(spent()).toBeLessThan(4200);
}, 900_000);
