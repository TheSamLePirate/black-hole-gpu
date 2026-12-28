// The Space Shuttle's glide from Mach 2.5 to the runway, flown frame by frame by the controller (no page, no engine): its aerodynamics, its
// terminal guidance (src/shuttle/taem.ts), its landing, its chute, its stop. Edwards, the hand-overs all round the runway.
import { afterEach, expect, test } from "bun:test";
import { SITES } from "../src/game/sites";
import type { Vec3 } from "../src/math/vec3";

import { setGroundHeights } from "../src/system/our-surface";
import { resetFlights, touchdown } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";

afterEach(resetFlights);

const HANDOVERS = {
  "110 km out, down the runway's axis": { alongKm: -100, acrossKm: 10, hKm: 25, speed: 745, vs: -110, psiDeg: 0 },
  "from beyond the far end, heading back: round the cone": { alongKm: 75, acrossKm: 20, hKm: 25, speed: 745, vs: -110, psiDeg: 170 },
  "85 km aside": { alongKm: 0, acrossKm: 85, hKm: 25, speed: 745, vs: -110, psiDeg: -90 },
  "20 km out of energy to lose: Mach 3.5, 70 km past the threshold": {
    alongKm: 67,
    acrossKm: -6,
    hKm: 24.4,
    speed: 1058,
    vs: -294,
    psiDeg: 180,
  },
  // (too high to come straight in, too low for another turn as the nominal descent counts it: until 26 Dec 2026 it changed its mind 20 km
  // out, then flew the turn all the same — down 18 km short)
  "to Kennedy, down its axis between two ways": { alongKm: -70, acrossKm: 0, hKm: 25, speed: 640, vs: -60, psiDeg: 0 },
  "between two ways, from its side": { alongKm: -37, acrossKm: 11, hKm: 21.3, speed: 558, vs: -60, psiDeg: -60 },
  "to Kennedy, from the west": { alongKm: -60, acrossKm: 60, hKm: 25, speed: 745, vs: -110, psiDeg: -30 },
};

for (const [name, o] of Object.entries(HANDOVERS))
  for (const weather of name.startsWith("85") ? (["fair", "windy"] as const) : (["fair"] as const))
    test(`the Shuttle's glide ${name}${weather === "windy" ? ", a windy day" : ""}: on the runway, stopped on it`, () => {
      const { c, msgs, fly } = glideFrom(o, "shuttle", name.startsWith("to Kennedy") ? "Kennedy" : "Edwards");
      c.s.weather = weather;
      let gMax = 0;
      let chute = 0;
      let air = 0;
      let n = 0;
      fly(900, () => {
        // (the first seconds: the hand-over's own attitude caught)
        if (++n > 300 && !c.airFlight.failure) gMax = Math.max(gMax, c.gearLast?.contact ? 0 : c.airFlight.g);
        chute = Math.max(chute, c.shuttle.canopy);
        if (!c.gearLast?.contact && !c.lastTouch?.n) air = c.airFlight.last?.speed ?? 0;
        return !!c.ourLanded || !!c.airFlight.failure;
      });
      const s = c.entryLog!.summary();
      if (process.env.TRACE) console.log(name, weather, JSON.stringify(s.touchdown), msgs.join(" | "), "g", gMax, c.windNow);
      expect(c.airFlight.failure).toBeNull();
      const td = touchdown(msgs);
      expect(td.said).toMatch(/Touchdown on Earth/);
      expect(td.sink!).toBeLessThanOrEqual(weather === "windy" ? 2.5 : 1.5);
      expect(s.touchdown!.along).toBeWithin(100, 1500);
      expect(Math.abs(s.touchdown!.across)).toBeLessThan(15);
      // (195 to 205 kt the real one's, through the air; its weight and the gusts move it)
      expect(air).toBeWithin(92, 114);
      // (2.5 its limit; at Mach 3.5 the hand-over starts at 640 lb/ft², twice what it flies: a hair past, never near its 3.8 of breaking)
      expect(gMax).toBeLessThan(o.speed > 1000 ? 2.6 : 2.5);
      expect(chute).toBe(1);
      expect(c.shuttle.chute).toBe("gone");
      expect(c.ourLanded).toBeTruthy();
    }, 180_000);

test("the strip on ground 33 m under it to 580 m of its threshold: the flare flown over the runway's level, the gear whole", () => {
  // (White Sands, 26 Dec 2026: the profile read over the ground under the craft from 1.5 km out, the flare 33 m low, down before the strip)
  const K = SITES.find((s) => s.name.includes("Kennedy"))!;
  const D = Math.PI / 180;
  const h = (K.rwy ?? 0) * D;
  // (a relief's direction is geodetic)
  const relief = (up: number) => (q: Vec3) => {
    const n = (Math.asin(q[2]) / D - K.lat) * 111_000;
    const e = (Math.atan2(q[1], q[0]) / D - K.lon) * 111_320 * Math.cos(K.lat * D);
    return n * Math.cos(h) + e * Math.sin(h) < -580 ? 2 : 2 + up;
  };
  for (const up of [0, 33]) {
    setGroundHeights("earth", relief(up));
    const { c, msgs, fly } = glideFrom(HANDOVERS["to Kennedy, down its axis between two ways"], "shuttle", "Kennedy");
    let before = Number.POSITIVE_INFINITY;
    fly(900, () => {
      const a = c.entryRun?.app;
      if (a?.final && a.along < 0) before = Math.min(before, a.agl);
      return !!c.ourLanded || !!c.airFlight.failure;
    });
    expect([up, c.airFlight.failure]).toEqual([up, null]);
    // (over the threshold at some 10 m: 2 m up 400 m short of it, read over the low ground)
    expect(before).toBeWithin(8, 14);
    expect(touchdown(msgs).sink!).toBeLessThanOrEqual(1.5);
    expect(c.entryLog!.summary().touchdown!.along).toBeWithin(100, 1500);
    resetFlights();
  }
  setGroundHeights("earth", null);
}, 180_000);
