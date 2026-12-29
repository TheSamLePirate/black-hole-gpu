import { afterEach, expect, test } from "bun:test";
import { fleetStart } from "../src/fleet";
import { ourOrbitPose } from "../src/game/place";
import { freshSystems, lasting, stepSystems, SYSTEMS } from "../src/game/systems";
import { alertsOf } from "../src/ui/hud/alerts";
import { flight, type Run, resetFlights } from "./helpers/flight";

// A voyage longer than what the craft carries is said: by the flight computer's plan, as it is executed — before the time is sped up —, and
// by an alert all the way. The Lander for JWST, 57 days on twelve and a half of battery, drifted from its burn 79° off, its wheels dead, and
// nothing had warned (29 Dec 2026). The systems' own figures are not touched.
afterEach(() => {
  resetFlights();
  fleetStart(0, "ranger");
});

const orbit = (v: "ranger" | "lander" | "endurance" | "shuttle"): Run => {
  const run = flight(ourOrbitPose({ body: "earth", altKm: 400, inc: 28.5 }, 0), false, v);
  Object.assign(run.s, { engine: "crew", crewG: 2, animate: true });
  run.c.flyShip(1 / 30, null as never);
  return run;
};
const lit = (run: Run) => alertsOf({ ...run.c.flightInfo(), animate: true, fmtM: () => "" }).find((a) => a.id === "sys-trip");

test("how long each stock lasts: the Lander's battery 12.5 days, as stepping it empties it; what the generators keep up never named", () => {
  const S = freshSystems(SYSTEMS.lander);
  const battery = lasting(SYSTEMS.lander, S).find((l) => l.what === "battery")!.days;
  expect(battery).toBeCloseTo(12.5, 6);
  let h = 0;
  while (S.battery > 0 && h < 1000) stepSystems(SYSTEMS.lander, S, 3600, { effort: 0 }, { consumables: true, rate: "off" }), h++;
  expect(h / 24).toBeCloseTo(battery, 1);
  for (const v of ["ranger", "endurance"] as const)
    expect(lasting(SYSTEMS[v], freshSystems(SYSTEMS[v])).map((l) => l.what)).not.toContain("battery");
});

test("the Lander to JWST: the plan warns, the execution says it again, the alert is lit; to the Moon's L1, five days: nothing", async () => {
  const { c } = orbit("lander");
  const said: string[] = [];
  c.onPilotMessage = (m: string) => said.push(m);
  const far = await c.missionPlan({ target: "jwst" });
  if (!far.ok) throw new Error(far.note);
  expect(far.warn).toContain("its battery lasts 12 days");
  expect(c.tripWarning(12)?.includes("battery") ?? false).toBe(false);
  c.missionCommit();
  const run = { c } as Run;
  const a = lit(run);
  expect(a?.level).toBe("caution");
  expect(a?.text).toStartWith("BATTERY FOR 12 D");
  expect(a?.todo).toContain("the Endurance");
  said.length = 0;
  expect(c.fcExecute()).toBeNull();
  expect(said.some((m) => m.includes("its battery lasts"))).toBe(true);

  c.clearPlan();
  expect(lit(run)).toBeUndefined();
  const near = await c.missionPlan({ target: "lag:moon:1", arrival: "station" });
  if (!near.ok) throw new Error(near.note);
  expect(near.warn).toBeNull();
}, 120_000);

test("the Endurance, two years of air, is not warned; nor anyone with the consumables off", () => {
  const e = orbit("endurance").c;
  expect(e.tripWarning(700)).toBeNull();
  expect(e.tripWarning(800)).toContain("scrubbers");
  resetFlights();
  const { c, s } = orbit("lander");
  expect(c.tripWarning(60)).toContain("battery");
  s.spaceConsumables = false;
  expect(c.tripWarning(60)).toBeNull();
});
