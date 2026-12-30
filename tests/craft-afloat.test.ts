// A craft on the Earth's water (docs/PLAN-CE-QUI-FLOTTE.md F2, F3), flown by the game's own controller over a made-up sea: a bed 20 m down, a
// swell when asked. Before 30 Dec 2026 the sea was hard ground: they stood and rolled on it on their wheels.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { attitudeOf, axesOf, EARTH, earthFrame, enuOf, onWheels, seaUnder } from "../src/controller/afloat";
import { floatOf, savedFloat } from "../src/sea/float";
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
  // (an exercise that marks touchdowns is told: in the water, no landing)
  expect(run.c.lastTouch).toMatchObject({ gear: "water" });
  expect(run.c.lastTouch!.sink).toBeWithin(1, 6);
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

test("a save keeps it as it was: the water it had taken, its way; one that says nothing sound is none", () => {
  sea();
  const run = over("a320", 1.5, 64, 2);
  drift(run, 20);
  const S = run.c.ourLanded!.sea!;
  const kept = JSON.parse(JSON.stringify(savedFloat(S)));
  const back = floatOf(kept)!;
  expect(back.A.taken).toBeCloseTo(S.A.taken, 9);
  expect([back.way, back.broken, back.put]).toEqual([S.way, false, false]);
  const again = flight(ourGroundPose("earth", AT.lat, AT.lon, 0), false, "a320");
  again.c.setOurLanded({ body: "earth", q: run.c.ourLanded!.q, sea: back });
  drift(again, 10);
  expect(again.c.ourLanded!.sea!.A.taken).toBeGreaterThan(S.A.taken);
  expect(height(again)).toBeLessThan(0);
  for (const bad of [undefined, null, {}, { taken: "1", down: 0, way: [0, 0] }, { taken: 0, down: 0, way: [0, null] }])
    expect(floatOf(bad)).toBeUndefined();
});

/**
 * Flown down to the water by the stick and the throttle alone, from 220 m, gear up: 5 m/s down, 3 under 45 m, 1.2 under 15 m, the speed held;
 * with `flare`, the throttle closed and the nose lifted under 9 m. Until it is on the water (or 90 s).
 */
function approach(vessel: VesselId, o: { from: number; at: number; flaps: number; flare: boolean; power: readonly [number, number] }) {
  sea();
  const g = ourGroundPose("earth", AT.lat, AT.lon, 0);
  const F = earthFrame(0);
  const p = geodeticOf(g.landed!.q as Vec3);
  const X = add(g.X, F.home(enuOf(p.lat, p.lon)[2]), 220 / M_METRES);
  const run = flight({ ...g, X, vel: add(groundVelocity("earth", X, 0), scale(g.fwd, o.from / C_MPS)), landed: undefined }, false, vessel);
  const { c } = run;
  Object.assign(c.s, { wind: 0, flightMode: "plane" });
  c.gearDown = false;
  c.gearExt = 0;
  c.airFlight.cfg.flaps = o.flaps;
  c.pilot.throttle = c.pilot.engineNow = 0.5;
  const own = c.pilotInput.bind(c);
  let trim = 0;
  c.pilotInput = (pad) => {
    const i = own(pad);
    const G = c.geoNow(),
      a = c.attitudeNow() as { pitch?: number; bank?: number };
    if (!G) return i;
    const v = Math.max(c.airFlight.last?.speed ?? o.from, 30);
    const off = ((G.alt > 45 ? -5 : G.alt > 15 ? -3 : -1.2) - G.vs) / v;
    trim = Math.min(Math.max(trim + (off * 0.35) / 30, -0.1), 0.25);
    const low = o.flare && G.alt < 9;
    const nose = low ? 0.13 : Math.min(Math.max(0.05 + trim + 0.7 * off, -0.12), 0.24);
    c.pilot.throttle = low ? 0 : Math.min(Math.max(o.power[0] + o.power[1] * (o.at - v), 0), 1);
    return {
      ...i,
      pitch: Math.min(Math.max(3.5 * (nose - (a.pitch ?? 0)), -0.7), 0.7),
      roll: Math.min(Math.max(-2.2 * (a.bank ?? 0), -0.6), 0.6),
    };
  };
  run.fly(90, () => !!c.ourLanded);
  c.pilotInput = own;
  c.pilot.throttle = 0;
  return run;
}
test("flown down to it by hand, the A320, the F-35 and the Ranger: on the water, whole, slowed; the Ranger off again", () => {
  for (const [vessel, o] of [
    ["a320", { from: 80, at: 68, flaps: 0.5, flare: true, power: [0.35, 0.03] }],
    ["f35", { from: 80, at: 68, flaps: 1, flare: false, power: [0.5, 0.06] }],
    ["ranger", { from: 120, at: 105, flaps: 1, flare: false, power: [0.5, 0.06] }],
  ] as const) {
    const run = approach(vessel, o);
    const S = run.c.ourLanded?.sea;
    console.log(`  ${vessel}: ${run.c.lastTouch?.sink.toFixed(1)} m/s down, ${run.c.lastTouch?.along.toFixed(0)} m/s along`);
    expect([vessel, S?.broken, run.c.airFlight.failure ?? null]).toEqual([vessel, false, null]);
    expect(run.c.lastTouch!.sink).toBeLessThan(2.5);
    run.fly(45);
    expect(Math.hypot(...run.c.ourLanded!.sea!.way)).toBeLessThan(8);
    if (vessel !== "ranger") continue;
    run.c.pilot.setAuto("takeoff");
    run.fly(45);
    expect(run.c.ourLanded).toBeNull();
  }
});
test("the same, the airliner's flaps full and no flare: nose down, it digs in (the witness)", () => {
  const run = approach("a320", { from: 80, at: 72, flaps: 1, flare: false, power: [0.35, 0.03] });
  expect(run.c.ourLanded?.sea?.broken).toBe(true);
  expect(run.c.airFlight.failure).toContain("nose");
});

test("in a room, what the others are sent: its place on the wave, its lean, its way — then its way down", () => {
  sea({ high: 1.4 });
  const run = over("a320", 1.5, 60, 2);
  drift(run, 1);
  /** what is sent: its height over the still water, its speed, its lean */
  const sent = () => {
    const s = run.c.netOwnState()!;
    const p = EARTH.at(s.p as Vec3) as { lat: number; lon: number; h: number };
    const u = enuOf(p.lat, p.lon)[2];
    return {
      frame: s.frame,
      h: p.h - geoidDeg((p.lat * 180) / Math.PI, (p.lon * 180) / Math.PI),
      v: Math.hypot(...s.v),
      lean: Math.acos(dot(s.up as Vec3, u)),
    };
  };
  expect(sent().v).toBeGreaterThan(20);
  drift(run, 40);
  const seen = { lo: Infinity, hi: -Infinity, lean: 0 };
  drift(run, 15, (h) => {
    const s = sent();
    expect(s.frame).toBe(0);
    expect(Math.abs(s.h - h)).toBeLessThan(0.02);
    seen.lo = Math.min(seen.lo, s.h);
    seen.hi = Math.max(seen.hi, s.h);
    seen.lean = Math.max(seen.lean, s.lean);
  });
  expect(seen.hi - seen.lo).toBeGreaterThan(0.4);
  expect(seen.lean).toBeWithin(0.01, 0.12);
  run.c.ourLanded!.sea!.A.taken = 0.9999;
  drift(run, 12);
  expect(sent().h).toBeLessThan(-3);
});

test("an old save, an airliner standing on the sea: afloat, whole, it takes no water", () => {
  sea();
  const run = flight(ourGroundPose("earth", AT.lat, AT.lon, 0), false, "a320");
  drift(run, 60);
  const S = run.c.ourLanded!.sea!;
  expect([S.put, S.broken, S.A.taken]).toEqual([true, false, 0]);
  expect(run.c.airFlight.failure ?? null).toBeNull();
  expect(height(run)).toBeWithin(-1.2, -0.3);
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

test("ditched, an A320 is not on an apron: no tower's way to a stand, no tug, no reversers, no easy take-off; on land, all of them", () => {
  const asked = (bed: number | null) => {
    sea({ bed });
    const run = over("a320", 1.5, 64, 2),
      { c } = run;
    const told: boolean[] = [];
    const own = c.a320TaxiStep;
    c.a320TaxiStep = function (onWheels) {
      told.push(onWheels);
      own.call(this, onWheels);
    };
    drift(run, 20);
    return {
      afloat: !!c.ourLanded?.sea,
      wheels: onWheels(c),
      tower: told.at(-1),
      tug: c.a320PushCmd("call"),
      reversers: c.a320ReverseToggle(),
      easy: c.a320EasyTakeoff(),
    };
  };
  const wet = asked(-20);
  expect([wet.afloat, wet.wheels, wet.tower]).toEqual([true, false, false]);
  expect(wet.tug).toBe("Pushback: on the ground only");
  expect(wet.reversers).toBe("Reversers: on the ground only");
  expect(wet.easy).toBe("Easy take-off: on a runway, lined up");
  // (the witness: the same descent onto ground)
  const dry = asked(null);
  expect([dry.afloat, dry.wheels, dry.tower]).toEqual([false, true, true]);
  expect(dry.reversers).toBe("Reverse thrust: full");
  expect(dry.tug).not.toBe(wet.tug);
});
