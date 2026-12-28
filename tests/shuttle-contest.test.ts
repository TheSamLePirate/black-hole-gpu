import { afterEach, expect, test } from "bun:test";
import { rangerStatus } from "../src/game/status";
import type { FlightReport } from "../src/game/report";
import { glideFrom } from "./helpers/glide";
import { resetFlights } from "./helpers/flight";

// The Shuttle's landing contest (PLAN-RESEAU-APPAREILS A6): its glide flown down to Edwards by its autopilot, the challenge's result the marks
// its landing's own report takes off — the board ranks them as every challenge's, the least first.
afterEach(resetFlights);
test("the landing graded, the challenge's result the same mark", () => {
  const run = glideFrom({ alongKm: -30, acrossKm: 0, hKm: 9, speed: 230, vs: -60, psiDeg: 0 }, "shuttle");
  const { c } = run;
  const said: FlightReport[] = [];
  c.onFlightReport = (r) => void (r && said.push(r));
  c.spaceChallengeBegin("shuttle-glide");
  let k = 0;
  run.fly(400, () => {
    if (k++ % 3 === 0) c.spaceChallengeFrame(0.1, rangerStatus(c.s, c, c.flightInfo(), c.time));
    return c.spaceChal === null;
  });
  const landing = said.find((r) => r.kind === "landing")!;
  const contest = said.find((r) => r.kind === "challenge")!;
  console.log(`  ${landing?.score} · ${contest?.metric?.text} ${contest?.medal}`);
  expect(landing.score).toBeGreaterThan(8);
  expect(contest.metric!.value).toBeCloseTo(20 - landing.score, 6);
  expect(contest.metric!.text).toBe(`${landing.score.toFixed(1)}/20`);
}, 120_000);
