import { afterEach, expect, test } from "bun:test";
import { cameraFrame } from "../src/camera";
import { advanceFrameClock } from "../src/frameclock";
import { ourOrbitPose } from "../src/game/place";
import { PROBES } from "../src/system/probes";
import { M_METRES } from "../src/system/solar";
import { C_MPS } from "../src/units";
import { flight, resetFlights } from "./helpers/flight";

// The Endurance from 800 km over the Earth to JWST, planned and flown by the real controller, no page: the wait for the day the telescope
// crosses the orbit's plane, a burn of twenty minutes (0.24 g) along the velocity, two corrections, the meeting, the station kept. (The
// plan asked 7.7 km/s, 7 of it across the orbit's plane; and flown, its one correction left the ship 10 km off, out of the station
// keeping's reach — 29 Dec 2026, system/lagrange-plan.ts leaveAlong, leaveAgain.)
afterEach(resetFlights);

test("the Endurance to JWST: planned near 3.2 km/s, flown for that, beside it and holding", async () => {
  const { c, s } = flight(ourOrbitPose({ body: "earth", altKm: 800, inc: 51.6 }, 0), false, "endurance");
  s.engine = "crew";
  s.crewG = 2;
  s.animate = true;
  for (let i = 0; i < 3; i++) c.flyShip(1 / 30, null as never);
  const r = await c.missionPlan({ target: "jwst" });
  if (!r.ok) throw new Error(r.note);
  expect(Math.hypot(...r.burns[0]!.dv)).toBeLessThan(3250);
  c.missionCommit();
  expect(c.fcExecute()).toBeNull();
  const spent = () => c.spent * C_MPS;
  let departed = 0;
  for (let i = 0; i < 60_000 && c.plan.nodes.length; i++) {
    // (the re-aims come back from the planner between two frames)
    if (i % 5 === 0) await new Promise((q) => setImmediate(q));
    advanceFrameClock(1000 / 30);
    c.flyShip(1 / 30, null as never);
    if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
    if (!departed && !c.plan.nodes.some((n) => n.role === "depart")) departed = spent();
  }
  const nav = c.ourNav(cameraFrame(s))!;
  const J = PROBES.jwst.orbit(nav.t)!;
  const d = (Math.hypot(...nav.X.map((x, k) => x - J.X[k]!)) * M_METRES) / 1e3;
  console.log(`  departed for ${departed.toFixed(0)} m/s, ${spent().toFixed(0)} in all; ${d.toFixed(1)} km from JWST, ${c.pilot.auto}`);
  expect(departed).toBeLessThan(3300);
  expect(spent()).toBeLessThan(3900);
  expect(d).toBeLessThan(5);
  expect(c.pilot.auto).toBe("keep");
}, 900_000);
