import { afterEach, expect, test } from "bun:test";
import { resetFlights, touchdown } from "./helpers/flight";
import { glideFrom, trace } from "./helpers/glide";

// The Ranger's glide from the entry's hand-over to the runway, flown frame by frame by the controller (no page): the approach's
// energy managed — the air brake only past what the way left asks, the shortest way short of it (computer.ts approach). The
// hand-overs of 26 Nov 2026's live flights (kerr-mini, scripts/live-entry.ts): Edwards 83–101 km aside of the runway, 28 km up at
// 1 000 m/s heading away from it — the circuit's air brake full out for four minutes, down 5 to 20 km beside the runway, 4 of 4.

afterEach(resetFlights);

test("the glide from Edwards's live hand-over — 88 km aside, 61 km past the threshold, 28 km up at 1 000 m/s heading away —: onto the runway", () => {
  const { c, msgs, fly } = glideFrom({ alongKm: 61, acrossKm: -88, hKm: 28, speed: 1000, vs: -240, psiDeg: 180 });
  fly(1500, () => !!c.ourLanded || !!c.airFlight.failure);
  const td = touchdown(msgs);
  const s = c.entryLog!.summary();
  if (process.env.TRACE) trace(c);
  expect(c.airFlight.failure).toBeNull();
  expect(td.said).toMatch(/Touchdown on Earth/);
  expect(td.sink!).toBeLessThanOrEqual(1.5);
  // (on the runway: past its threshold, within its half width of the axis)
  expect(s.touchdown).not.toBeNull();
  expect(s.touchdown!.along).toBeGreaterThan(0);
  expect(Math.abs(s.touchdown!.across)).toBeLessThan(30);
}, 600_000);

for (const h of [
  // (26 Nov 2026 with the first side fixed, live on kerr-mini: 6 km aside, 67 km past the threshold, 24 km up; landed)
  {
    name: "Edwards's hand-over with the guidance's first side fixed",
    alongKm: 67,
    acrossKm: -6,
    hKm: 24.4,
    speed: 1058,
    vs: -294,
    psiDeg: 180,
  },
  // (Kennedy's, live the same day: 64 km aside, 8.5 km short of the threshold, 23 km up, 1 080 m/s, heading back towards the axis —
  // landed after a wide turn)
  { name: "a hand-over 64 km aside, short of the threshold", alongKm: -8.5, acrossKm: 64, hKm: 23.4, speed: 1080, vs: -340, psiDeg: -110 },
  // (between them: 40 km aside past the far end heading back along the runway; 50 km aside, 30 km short, heading down it)
  // (synthetic: a go-around allowed — the 40 km one goes round once, 149 m off the axis at the minima out of its spiral: the final's
  // lateral capture, as before the energy management; landed on the second)
  {
    name: "a hand-over 40 km aside past the far end",
    alongKm: 40,
    acrossKm: 40,
    hKm: 26,
    speed: 1030,
    vs: -260,
    psiDeg: 200,
    goAround: true,
  },
  { name: "a hand-over 50 km aside, 30 km short", alongKm: -30, acrossKm: -50, hKm: 25, speed: 1040, vs: -280, psiDeg: 20, goAround: true },
])
  test(`the glide from ${h.name}: onto the runway${"goAround" in h ? "" : " at the first approach"}`, () => {
    const { c, msgs, fly } = glideFrom(h);
    fly(1500, () => !!c.ourLanded || !!c.airFlight.failure);
    const td = touchdown(msgs);
    const s = c.entryLog!.summary();
    if (process.env.TRACE) trace(c);
    expect(c.airFlight.failure).toBeNull();
    expect(td.said).toMatch(/Touchdown on Earth/);
    expect(td.sink!).toBeLessThanOrEqual(1.5);
    expect(s.touchdown!.along).toBeGreaterThan(0);
    expect(Math.abs(s.touchdown!.across)).toBeLessThan(30);
    if (!("goAround" in h)) expect(msgs.some((m) => /Go-around/.test(m))).toBe(false);
  }, 600_000);
