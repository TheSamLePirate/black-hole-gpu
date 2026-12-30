// A craft on the Earth's water (docs/PLAN-CE-QUI-FLOTTE.md F2, F3), flown by the game's own controller over a made-up sea: a bed 20 m down, a
// swell when asked. Before 30 Dec 2026 the sea was hard ground: they stood and rolled on it on their wheels.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { attitudeOf, axesOf, EARTH, earthFrame, enuOf, seaUnder } from "../src/controller/afloat";
import { cameraFrame, setHolePose } from "../src/camera";
import { ourGroundPose, theirSitePose } from "../src/game/place";
import { planetFrame, zamoToLocal } from "../src/landing";
import { add, dot, scale, sub, unit } from "../src/math/vec3";
import { presets } from "../src/settings";
import type { Vec3 } from "../src/physics";
import { hullOf } from "../src/sea/hulls";
import { geoidDeg } from "../src/system/geoid";
import { fromBodyFixed, groundVelocity, setGroundRelief, setSeaBed, setSeaWave } from "../src/system/our-surface";
import { C_MPS, M_METRES } from "../src/units";
import { VESSELS, type VesselId } from "../src/vessels";
import { flight, resetFlights, type Run } from "./helpers/flight";

setDefaultTimeout(60_000);
const geodeticOf = (q: Vec3) => EARTH.at(scale(q, M_METRES)) as { lat: number; lon: number; h: number };
/** off Hyères */
const AT = { lat: 43.0, lon: 6.25 };
afterEach(() => {
  setGroundRelief("earth", null);
  setSeaBed(null);
  setSeaWave(null);
  resetFlights();
});

interface Sea {
  high?: number;
  bed?: number | null;
}
let clock = 0;
/** the sea about a place, its swell `high` metres from trough to crest, 120 m long, going north */
function sea({ high = 0, bed = -20 }: Sea = {}, at = AT) {
  clock = 0;
  const N = geoidDeg(at.lat, at.lon);
  const k = (2 * Math.PI) / 120;
  setGroundRelief("earth", () => N);
  setSeaBed(bed === null ? null : () => bed);
  setSeaWave((id, lat) =>
    id === "earth" ? (high / 2) * Math.sin(k * (lat - (at.lat * Math.PI) / 180) * 6_371_000 - Math.sqrt(9.81 * k) * clock) : null,
  );
}
/** a craft over it: its belly `up` metres over the water, going north at `along`, down at `sink` [m/s] */
function over(vessel: VesselId, up: number, along: number, sink: number, at = AT): Run {
  const g = ourGroundPose("earth", at.lat, at.lon, 0);
  const F = earthFrame(0);
  const p = geodeticOf(g.landed!.q as Vec3);
  const E = enuOf(p.lat, p.lon);
  const v = F.home(add(scale(E[1], along / C_MPS), E[2], -sink / C_MPS));
  // (the ground's pose stands on its gear, 6 m up in these flights)
  const X = add(g.X, F.home(E[2]), (up - 6) / M_METRES);
  const run = flight({ ...g, X, vel: add(groundVelocity("earth", X, 0), v), landed: undefined }, false, vessel);
  run.c.s.wind = 0;
  return run;
}
/** frames, the sea's clock with them; its belly over the still water [m] at each */
function drift(run: Run, seconds: number, each?: (h: number) => void) {
  for (let i = 0; i < seconds * 30; i++) {
    clock += 1 / 30;
    run.fly(1 / 30);
    each?.(height(run));
  }
}
function height(run: Run) {
  const { q, t } = run.here();
  const p = geodeticOf(earthFrame(t).fixed(sub(q as Vec3, fromBodyFixed("earth", [0, 0, 0], t))));
  return p.h - geoidDeg((p.lat * 180) / Math.PI, (p.lon * 180) / Math.PI);
}

test("its axes to a heading, a bow, a bank, and back", () => {
  const E = enuOf(0.7, 0.2);
  for (const a of [
    { heading: 0.4, pitch: 0.1, roll: -0.2 },
    { heading: -2.8, pitch: -0.15, roll: 0.3 },
  ]) {
    const ax = axesOf(E, a);
    const b = attitudeOf(ax, E);
    for (const k of ["heading", "pitch", "roll"] as const) expect(b[k]).toBeCloseTo(a[k], 9);
    expect(dot(ax[0], ax[1])).toBeCloseTo(0, 9);
  }
});

test("the Ranger stood on the sea floats: its hull in the water to its line, still on a still sea", () => {
  sea();
  const g = ourGroundPose("earth", AT.lat, AT.lon, 0);
  const run = flight({ ...g }, false, "ranger");
  run.c.s.wind = 0;
  drift(run, 40);
  const hull = hullOf("ranger", VESSELS.ranger.mass)!;
  expect(run.c.ourLanded?.sea).toBeDefined();
  expect(height(run)).toBeCloseTo(-hull.draught, 0);
  let lo = Infinity,
    hi = -Infinity;
  drift(run, 5, (h) => ((lo = Math.min(lo, h)), (hi = Math.max(hi, h))));
  expect(hi - lo).toBeLessThan(0.02);
});

test("a swell carries it, leans it, and it lifts off when asked", () => {
  sea({ high: 1.4 });
  const run = flight({ ...ourGroundPose("earth", AT.lat, AT.lon, 0) }, false, "ranger");
  run.c.s.wind = 0;
  drift(run, 30);
  let lo = Infinity,
    hi = -Infinity;
  const lean: number[] = [];
  drift(run, 20, (h) => {
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
    lean.push(run.c.ourLanded!.sea!.A.pitch, run.c.ourLanded!.sea!.A.roll);
  });
  expect(hi - lo).toBeWithin(1.0, 1.9);
  expect(Math.max(...lean.map(Math.abs))).toBeWithin(0.02, 0.09);
  run.c.pilot.setAuto("takeoff");
  let off = 0;
  drift(run, 45, () => void (off += run.c.ourLanded ? 1 / 30 : 0));
  expect(run.c.ourLanded).toBeNull();
  expect(run.c.airFlight.failure ?? null).toBeNull();
  expect(height(run)).toBeGreaterThan(20);
  // (on its belly over the water, as a flying boat: seconds, not a leap)
  expect(off).toBeWithin(5, 30);
});

test("the Lander, its engine under it: set down gently, afloat, up again", () => {
  sea({ high: 1 });
  const run = over("lander", 3, 0, 0.5);
  drift(run, 30);
  expect(run.c.ourLanded?.sea).toBeDefined();
  run.c.pilot.setAuto("takeoff");
  drift(run, 25);
  expect(run.c.ourLanded).toBeNull();
  expect(height(run)).toBeGreaterThan(20);
});

test("the A320 ditched as the Hudson's: afloat, slowed to a drift within half a minute, filling", () => {
  sea();
  const run = over("a320", 1.5, 64, 2);
  drift(run, 2);
  const S = run.c.ourLanded?.sea;
  expect(run.msgs.join(" ")).toContain("On the water");
  expect(S?.broken).toBe(false);
  drift(run, 30);
  expect(Math.hypot(...S!.way)).toBeLessThan(6);
  expect(S!.A.taken).toBeWithin(0.01, 0.05);
  expect(run.c.airFlight.failure ?? null).toBeNull();
  // (filled: it goes down)
  S!.A.taken = 0.9999;
  drift(run, 12);
  expect(run.c.airFlight.failure).toContain("went down");
  expect(height(run)).toBeLessThan(-3);
});

/** a craft over Edmunds's lagoon, off its turquoise coast, `up` metres over the water */
function onEdmunds(vessel: VesselId, up: number, lon = 195.7035) {
  const run = flight({ ...ourGroundPose("earth", AT.lat, AT.lon, 0) }, false, vessel);
  const { c, s } = run;
  Object.assign(s, structuredClone(presets["Edmunds: the turquoise coast"]!), { ship: true, vessel, timeSpeed: s.timeSpeed });
  const p = theirSitePose("edmunds", 0, lon, up, 90, 0, s.spin, s.massSolar);
  setHolePose(s, p.X, p.fwd, p.up, p.vel);
  s.motion = "geodesic";
  c.setPilot(true);
  c.newFlight();
  c.setOurLanded(null);
  if (p.localLanded) {
    c.local = {
      F: planetFrame("edmunds", 0, s.spin, s.massSolar),
      L: { xi: [...p.localLanded.xi], w: [0, 0, 0], landed: true },
      key: c.poseKeyNow(),
    };
    c.landed = true;
  }
  c.sync();
  const belly = () => (Math.hypot(...c.local!.L.xi) - c.local!.F.R) * c.local!.F.mPerM;
  const go = (seconds: number, each?: () => void) => {
    for (let i = 0; i < seconds * 30; i++) {
      clock += 1 / 30;
      run.fly(1 / 30);
      each?.();
    }
  };
  return { run, c, belly, go };
}
test("Edmunds: the Ranger on the lagoon, carried by its swell, the view leaning with it; off again; its shore still ground", () => {
  clock = 0;
  const k = (2 * Math.PI) / 120;
  setSeaWave((id, _lat, lon) => (id === "edmunds" ? 0.6 * Math.sin(k * lon * 6_371_000 - Math.sqrt(9.81 * k) * clock) : null));
  const { c, belly, go } = onEdmunds("ranger", 3);
  go(20);
  expect(c.local?.L.sea).toBeDefined();
  let lo = Infinity,
    hi = -Infinity,
    lean = 0;
  go(20, () => {
    lo = Math.min(lo, belly());
    hi = Math.max(hi, belly());
    lean = Math.max(lean, Math.abs(c.local!.L.sea!.A.pitch));
  });
  expect(hi - lo).toBeWithin(0.9, 1.7);
  expect((hi + lo) / 2).toBeWithin(-1, -0.3);
  expect(lean).toBeWithin(0.02, 0.09);
  // (what is seen is what is held: its nose over the horizon as its hull is)
  const up = unit(c.local!.L.xi);
  const nose = zamoToLocal(unit(c.shipAxesLocal(cameraFrame(c.s))[2] as Vec3), c.local!.F);
  expect(Math.asin(dot(nose, up))).toBeCloseTo(c.local!.L.sea!.A.pitch, 2);
  c.pilot.setAuto("takeoff");
  go(45);
  expect(c.local?.L.sea).toBeUndefined();
  expect(belly()).toBeGreaterThan(20);
  const ashore = onEdmunds("ranger", 3, 195.70235);
  ashore.go(3);
  expect(ashore.c.local?.L.sea).toBeUndefined();
  expect(ashore.c.local?.L.landed).toBe(true);
});
test("Edmunds: the Lander let go a metre over the lagoon, afloat; let go from 10 m, broken", () => {
  const drop = (up: number) => {
    const { run, c, belly, go } = onEdmunds("lander", 10);
    const L = c.local ?? (go(1 / 30), c.local!);
    const k = (L.F.R + up / L.F.mPerM) / Math.hypot(...L.L.xi);
    L.L.xi = scale(L.L.xi, k);
    L.L.w = [0, 0, 0];
    c.seaHs = 0;
    go(15);
    return { sea: c.local?.L.sea, said: run.msgs.join(" "), h: belly() };
  };
  const soft = drop(1);
  expect(soft.said).toContain("On the water");
  expect(soft.sea?.broken).toBe(false);
  expect(soft.h).toBeWithin(-1.2, -0.3);
  expect(drop(10).sea?.broken).toBe(true);
});

test("too hard, it breaks up (the witness of its limits)", () => {
  sea();
  const run = over("a320", 1.5, 64, 9);
  drift(run, 2);
  expect(run.c.ourLanded?.sea?.broken).toBe(true);
  expect(run.c.airFlight.failure).toContain("broke up");
});

test("no water known there — low ground alone, or a runway —: the ground, as before", () => {
  sea({ bed: null });
  const run = flight({ ...ourGroundPose("earth", AT.lat, AT.lon, 0) }, false, "ranger");
  drift(run, 5);
  expect(run.c.ourLanded?.sea).toBeUndefined();
  // (Edwards's, its ground put at the sea's level, a bed under it: still a runway)
  const EDW = { lat: 34.9053, lon: -117.8837 };
  sea({}, EDW);
  const p = ourGroundPose("earth", EDW.lat, EDW.lon, 0);
  const jet = flight(p, false, "f35");
  expect(seaUnder(jet.here().q as Vec3, 0, 0)).toBeNull();
  sea();
  const wet = flight(ourGroundPose("earth", AT.lat, AT.lon, 0), false, "f35");
  expect(seaUnder(wet.here().q as Vec3, 0, 0)).not.toBeNull();
});
