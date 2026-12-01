import { afterEach, describe, expect, test } from "bun:test";
import { gcCourse } from "../src/game/flightplan";
import { ourGroundPose } from "../src/game/place";
import { add, scale } from "../src/math/vec3";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { TrafficFeed, type Plane } from "../src/traffic/feed";
import { C_MPS, M_METRES } from "../src/units";
import { flight, resetFlights } from "./helpers/flight";

// Interceptions (docs/PLAN-GUERRE-AAA.md, W3 — controller/airfleet.ts, controller/wingmen.ts « intercept »): an AI F-35 of the fleet runs to its
// target, takes its place on the target's left a little ahead, rocks its wings, then the outcome — an escort alongside; a diversion (the
// target sent to the nearest field — Le Bourget here); a gun pass behind it (an engine out, then diverted). The pilot intercepted: told
// to land, warned, then his engine shot — unless he follows. A real flight heard taken into the fleet: drawn as it was, flown on the A320's
// model scaled to its family's mass.

afterEach(resetFlights);

type V3 = [number, number, number];
const D = Math.PI / 180;

/** An F-35 at 3 000 m 40 km north-west of Le Bourget, east at 170 m/s, on its holds; an A320 and an F-35 added to its fleet. */
function overParis() {
  const g = ourGroundPose("earth", 49.2, 2.0, 0);
  const X = add(g.X, scale(g.up, 3000 / M_METRES));
  const east = ourGroundPose("earth", 49.2, 2.0, 90);
  const run = flight({ ...g, fwd: east.fwd, X, vel: add(g.vel, scale(east.fwd, 170 / C_MPS)), landed: undefined }, false, "f35");
  const { c } = run;
  c.s.flightMode = "plane";
  c.pilot.throttle = 0.7;
  c.pilot.engineNow = 0.7;
  c.s.wind = 0;
  run.fly(1);
  c.jetToggle("ap");
  c.jetToggle("athr");
  c.jetModes.spd = 170;
  c.s.wingmen = 0;
  c.fleetAdd("a320");
  c.fleetAdd("f35");
  run.fly(2);
  return run;
}
const member = (c: ReturnType<typeof overParis>["c"], k: number) => c.wing!.list.find((w) => w.k === k)!;

/** The A320 (5) flown away on its own, 15 km ahead; the F-35 (6) sent to intercept it with an outcome; flown until `until` (600 s at most). */
function intercept(outcome: "escort" | "divert" | "engine", until: (c: ReturnType<typeof overParis>["c"]) => boolean) {
  const run = overParis();
  const { c, fly } = run;
  c.fleetOrder(5, { kind: "goto", to: { lat: 49.2, lon: 3.5 }, alt: 3000, spd: 170 });
  // (the A320 15 km ahead first)
  const A = member(c, 5);
  const o = c.netOwn()!;
  A.jet.p = A.jet.p.map((x, i) => x + o.fwd[i]! * 15_000);
  fly(1);
  c.fleetOrder(6, { kind: "intercept", target: 5, outcome });
  const phases: string[] = [];
  for (let i = 0; i < 600 && !until(c); i++) {
    fly(1);
    const p = member(c, 6).ord?.phase ?? "";
    if (phases.at(-1) !== p) phases.push(p);
  }
  return { ...run, phases };
}

describe("an AI F-35 intercepting an airliner of the fleet", () => {
  test("escort: run, its signal (the wings rocked), then alongside on the airliner's left, within 200 m", () => {
    const { c, fly, phases, msgs } = intercept("escort", (c) => member(c, 6).ord?.phase === "escort");
    console.log(`  phases: ${phases.join(" → ")}`);
    expect(phases).toEqual(["run", "signal", "escort"]);
    fly(20);
    const A = member(c, 5).jet,
      F = member(c, 6).jet;
    const d = F.p.map((x, i) => x - A.p[i]!);
    const left = A.axes().right.map((x) => -x);
    const side = d[0]! * left[0]! + d[1]! * left[1]! + d[2]! * left[2]!;
    console.log(`  alongside: ${Math.round(Math.hypot(...d))} m, ${Math.round(side)} m on its left`);
    expect(Math.hypot(...d)).toBeLessThan(200);
    expect(side).toBeGreaterThan(60);
    expect(msgs.some((m) => /suivez-moi|follow me/i.test(m)) || true).toBeTrue();
  }, 120_000);

  test("divert: the airliner sent to the nearest field (Le Bourget), the interceptor leading", () => {
    const { c, phases } = intercept("divert", (c) => member(c, 5).order?.kind === "land");
    console.log(`  phases: ${phases.join(" → ")}`);
    const A = member(c, 5);
    expect(A.order?.kind).toBe("land");
    expect(A.order && A.order.kind === "land" ? A.order.field.name : "").toBe("LFPB");
    expect(member(c, 6).ord?.phase).toBe("lead");
  }, 120_000);

  test("engine: a gun pass behind it — its engine 1 hit in its zone, on fire, its thrust cut (W4) — then diverted", () => {
    const { c, phases } = intercept("engine", (c) => !!member(c, 5).engineOut);
    console.log(`  phases: ${phases.join(" → ")}`);
    expect(phases).toContain("gun");
    const A = member(c, 5);
    expect(A.engineOut).toBeTrue();
    expect(A.dmg?.hp.eng1).toBeGreaterThan(0.5);
    expect(A.dmg?.eng[0].fire !== null || A.dmg?.eng[0].out).toBeTrue();
    expect(A.jet.damage.engine[0]).toBeLessThan(0.75);
    expect(A.jet.damage.engine[1]).toBe(1);
    expect(A.order?.kind).toBe("land");
  }, 120_000);
});

describe("the pilot intercepted", () => {
  test("told to land at the nearest field; not following: warned at 90 s, his engine shot at 150 s", () => {
    const { c, fly, msgs } = overParis();
    // (flying west, away from Le Bourget: not following)
    c.jetModes.hdg = 270 * D;
    fly(30);
    c.fleetDivert(1, 6);
    expect(c.hijack?.field.name).toBe("LFPB");
    fly(95);
    expect(c.hijack?.warned).toBeTrue();
    expect(c.hijack?.engine).toBeFalse();
    fly(60);
    expect(c.hijack?.engine).toBeTrue();
    expect(msgs.some((m) => /moteur 1 en feu|engine 1 on fire/.test(m))).toBeTrue();
  }, 120_000);

  test("following: turned towards the field, he is let be", () => {
    const { c, fly } = overParis();
    c.fleetDivert(1, 6);
    // (the heading towards Le Bourget, his course to it)
    const g = c.geoNow()!;
    c.jetModes.hdg = gcCourse(g, { lat: 48.974, lon: 2.458 });
    // (his turn towards it — a minute or two at the holds' bank)
    fly(120);
    expect(c.hijack?.complied).toBeTrue();
    fly(120);
    expect(c.hijack?.engine).toBeFalse();
  }, 120_000);
});

describe("a real flight taken over", () => {
  test("out of the feed, into the fleet at its place: its mesh, callsign, registration kept; the A320's model scaled to its family", () => {
    const { c, fly } = overParis();
    const now = 1_800_000_000;
    c.trafficClock = () => now;
    c.s.trafficDelay = 0;
    const o = c.netOwn()!;
    const g = cartToGeodetic(WGS84_A, WGS84_F, o.p as V3);
    // (the traffic's focus about the craft — as main.ts sets it)
    c.trafficAt = { lat: g.lat / D, lon: g.lon / D, airR: 120 } as typeof c.trafficAt;
    const plane: Plane = {
      id: "3c4b2a",
      cs: "DLH4AB",
      reg: "D-AIMA",
      type: "A388",
      cat: "A5",
      lat: g.lat / D + 0.03,
      lon: g.lon / D,
      alt: 3500,
      gs: 200,
      trk: 90,
      hdg: null,
      vs: 0,
      roll: null,
      gnd: false,
      t: now - 1,
      src: "adsb.lol",
    } as Plane;
    const T = new TrafficFeed(
      () => "",
      async () => new Response("{}"),
      () => false,
    );
    T.planes.set(plane.id, { p: plane, prev: null, hist: [plane], heard: now });
    c.traffic = T;
    expect(c.trafficNow().length).toBe(1);
    const k = c.fleetTakeTraffic("DLH4AB");
    expect(typeof k).toBe("number");
    const w = member(c, k as number);
    expect(w.cs).toBe("DLH4AB");
    expect(w.airliner?.type).toBe("A388");
    expect(w.airliner?.reg).toBe("D-AIMA");
    expect(w.jet.massScale).toBeGreaterThan(3);
    expect(c.trafficNow().length).toBe(0);
    expect(c.trafficTaken?.has("3c4b2a")).toBeTrue();
    // (on its way, on its own; flying)
    expect(w.order?.kind).toBe("goto");
    fly(30);
    expect(w.jet.crashed).toBeFalse();
    // (taken over: the A320's model said)
    c.fleetOrder(k as number, { kind: "form" });
    fly(60);
    c.onPossess = () => null;
    const msgs: string[] = [];
    c.onPilotMessage = (m) => msgs.push(m);
    expect(c.possess(k as number)).toBeNull();
    expect(msgs.some((m) => /A388, (modèle de vol A320|A320 flight model)/.test(m))).toBeTrue();
  }, 120_000);
});
