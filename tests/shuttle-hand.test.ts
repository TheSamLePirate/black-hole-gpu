// The Space Shuttle's climb and its return to Kennedy flown by hand (docs/PLAN-NAVETTE-HELICOPTERES.md, N28), assisted: the pilot's stick on
// the guidance's ring all the way — the turn about with the engines running, the glide, the landing —, the engines on their own schedule.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { launched } from "./helpers/climb";
import { resetFlights, touchdown } from "./helpers/flight";
import { follow, stick } from "./helpers/hand";

setDefaultTimeout(400_000);
afterEach(resetFlights);

/** flown by hand until `until`; how far the nose strayed from the ring [deg]: its worst, its mean */
async function byHand(w: ReturnType<typeof launched>, s: number, until: () => boolean) {
  let worst = 0,
    sum = 0,
    n = 0,
    slip = 0;
  const came = await w.on(s, () => {
    w.c.pilot.assist = true;
    const off = follow(w.c);
    if (off === null) stick(w.c, 0, 0);
    else if (w.c.ascent) {
      worst = Math.max(worst, off);
      sum += off;
      n++;
    }
    slip = Math.max(slip, w.c.ascent || (w.c.airFlight.last?.out.mach ?? 0) < 1.5 ? 0 : Math.abs(w.c.airFlight.last!.out.beta));
    return until();
  });
  return { came, worst: worst * 57.3, mean: (sum / Math.max(n, 1)) * 57.3, slip: slip * 57.3 };
}

test("the climb by hand from the tower to the cut-off: the orbit", async () => {
  const w = launched();
  const { c } = w;
  await w.at(8);
  const r = await byHand(w, 700, () => (c.ascentNow()?.stage ?? "coast") === "coast");
  console.log(`    off the ring: ${r.worst.toFixed(1)}° at worst, ${r.mean.toFixed(1)}° on average`);
  expect(r.came).toBe(true);
  const n = c.ascentNow()!;
  expect(n.apoapsis / 1e3).toBeWithin(280, 320);
  expect(n.periapsis / 1e3).toBeGreaterThan(-200);
  expect(w.seen.g).toBeLessThan(3.1);
});

test("an engine lost at T+20 s, back to Kennedy by hand: the turn about, the cut-off, the glide, the stop on the runway", async () => {
  const w = launched();
  const { c } = w;
  await w.at(20);
  c.ascentOut(1);
  await w.at(30);
  let cut: { h: number; v: number; tank: number } | null = null;
  let down = 0; // (the powered pitch-down's length, to the cut-off [s])
  const r = await byHand(w, 1500, () => {
    const n = c.ascentNow();
    if (c.ascent?.abort?.down && !cut && n?.stage !== "coast") down += 1 / 30;
    if (n?.stage === "coast") cut ??= { h: n.height, v: n.speed, tank: n.tank };
    return !!c.ourLanded;
  });
  const td = touchdown(w.msgs);
  const s = c.entryLog?.summary();
  const C = cut as unknown as { h: number; v: number; tank: number } | null;
  console.log(
    `    off the ring: ${r.worst.toFixed(1)}° at worst, ${r.mean.toFixed(1)}° on average · cut ${((C?.h ?? 0) / 1e3).toFixed(0)} km, ${C?.v.toFixed(0)} m/s, the nose brought down over ${down.toFixed(0)} s · ${w.seen.g.toFixed(2)} g · ${td.sink} m/s, ${s?.touchdown?.along.toFixed(0)} m past the threshold, ${s?.touchdown?.across.toFixed(1)} m off · ${c.airFlight.failure}`,
  );
  expect(c.airFlight.failure).toBeNull();
  expect(r.came).toBe(true);
  expect(C!.h).toBeWithin(65e3, 75e3);
  expect(down).toBeWithin(5, 25);
  // (its roll no quicker than its yaw thrusters follow: at Mach 5, over a degree of sideslip was the end of it)
  expect(r.slip).toBeLessThan(1.5);
  expect(td.sink!).toBeLessThanOrEqual(2.5);
  expect(s!.touchdown!.along).toBeWithin(50, 1800);
  expect(Math.abs(s!.touchdown!.across)).toBeLessThan(20);
});
