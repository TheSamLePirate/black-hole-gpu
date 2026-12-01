import { afterEach, describe, expect, test } from "bun:test";
import { gcDist, newPlan } from "../src/game/flightplan";
import { ourGroundPose } from "../src/game/place";
import { add, scale } from "../src/math/vec3";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { C_MPS, M_METRES } from "../src/units";
import { flight, resetFlights } from "./helpers/flight";

// The air fleet's orders (docs/PLAN-GUERRE-AAA.md, W2 — game/fleetorders.ts, controller/airfleet.ts fleetOrder): each member flown on its
// own by the AI — an orbit held about its fix, a point reached then orbited, a flight plan flown point by point at its heights, another
// craft followed, an airfield's runway landed on; the leader's flight orders no longer its; a member flying a plan taken over: its plan
// the pilot's.

afterEach(resetFlights);

type V3 = [number, number, number];
const D = Math.PI / 180;

/** An F-35 at `h` m over the sea south of Toulon (43.0°N, 6.0°E), east at 170 m/s, on its holds; an A320 and an F-35 added. */
function fleetOff(h = 3000) {
  const g = ourGroundPose("earth", 43.0, 6.0, 0);
  const X = add(g.X, scale(g.up, h / M_METRES));
  const east = ourGroundPose("earth", 43.0, 6.0, 90);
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

const geo = (p: readonly number[]) => {
  const g = cartToGeodetic(WGS84_A, WGS84_F, p as V3);
  return { lat: g.lat / D, lon: g.lon / D, alt: g.h };
};
const member = (c: ReturnType<typeof fleetOff>["c"], k: number) => c.wing!.list.find((w) => w.k === k)!;

describe("an orbit, a point", () => {
  test("the A320 holds a 5 km orbit at 3 500 m about its fix (within 15 %, 60 m)", () => {
    const { c, fly } = fleetOff();
    const fix = { lat: 43.0, lon: 6.15 };
    expect(c.fleetOrder(5, { kind: "orbit", fix, radius: 5000, alt: 3500, spd: 160, dir: 1 })).toBeNull();
    fly(300);
    const A = member(c, 5);
    expect(A.role).toBe("auto");
    let lo = Infinity,
      hi = 0,
      dh = 0;
    for (let i = 0; i < 90; i++) {
      fly(1);
      const g = geo(A.jet.p);
      const r = gcDist(fix, g);
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
      dh = Math.max(dh, Math.abs(g.alt - 3500));
    }
    console.log(`  orbit: ${Math.round(lo)}–${Math.round(hi)} m from its fix, height within ${Math.round(dh)} m`);
    expect(lo).toBeGreaterThan(4500);
    expect(hi).toBeLessThan(5500);
    expect(dh).toBeLessThan(60);
    expect(A.jet.crashed).toBeFalse();
  }, 120_000);

  test("the F-35 goes to a point 25 km north at 5 000 m, then orbits there", () => {
    const { c, fly } = fleetOff();
    const to = { lat: 43.25, lon: 6.0 };
    c.fleetOrder(6, { kind: "goto", to, alt: 5000, spd: 220 });
    const F = member(c, 6);
    fly(240);
    expect(F.ord?.phase).toBe("orbit");
    const g = geo(F.jet.p);
    expect(gcDist(to, g)).toBeLessThan(8000);
    expect(Math.abs(g.alt - 5000)).toBeLessThan(150);
  }, 120_000);
});

describe("a flight plan", () => {
  test("the A320 flies three points at their heights, then orbits the last", () => {
    const { c, fly } = fleetOff();
    const plan = newPlan();
    plan.cruiseAlt = 4000;
    plan.cruiseSpd = 190;
    plan.wps = [
      { name: "P1", lat: 43.05, lon: 6.25, alt: 3500 },
      { name: "P2", lat: 43.25, lon: 6.4, alt: 4500 },
      { name: "P3", lat: 43.35, lon: 6.1 },
    ];
    c.fleetOrder(5, { kind: "route", plan });
    const A = member(c, 5);
    const seen = new Set<string>();
    let at2 = Number.NaN;
    for (let i = 0; i < 700 && A.ord?.phase !== "orbit"; i++) {
      fly(1);
      seen.add(A.ord?.phase ?? "");
      if (A.ord?.active === 2 && Number.isNaN(at2)) at2 = geo(A.jet.p).alt;
    }
    console.log(`  phases: ${[...seen].join(" · ")}; leaving P2 at ${Math.round(at2)} m`);
    expect(seen.has("wp 2/3")).toBeTrue();
    expect(seen.has("wp 3/3")).toBeTrue();
    expect(A.ord?.phase).toBe("orbit");
    // (P2's height reached on its leg)
    expect(Math.abs(at2 - 4500)).toBeLessThan(200);
    expect(gcDist(plan.wps[2]!, geo(A.jet.p))).toBeLessThan(9000);
  }, 120_000);

  test("taken over mid-plan: its plan is the pilot's; the craft he left is a wingman in its place", () => {
    const { c, fly } = fleetOff();
    const plan = newPlan();
    plan.wps = [
      { name: "A", lat: 43.05, lon: 6.3 },
      { name: "B", lat: 43.3, lon: 6.4 },
    ];
    c.fleetOrder(5, { kind: "route", plan });
    fly(30);
    c.onPossess = () => null;
    expect(c.possess(5)).toBeNull();
    expect(c.nav.route.wps.map((w) => w.name)).toEqual(["A", "B"]);
    const left = member(c, 5);
    expect(left.role ?? "wing").toBe("wing");
    expect(left.mode).toBe("form");
  }, 120_000);
});

describe("follow, land", () => {
  test("the F-35 follows the A320 2 km behind it", () => {
    const { c, fly } = fleetOff();
    c.fleetOrder(5, { kind: "orbit", fix: { lat: 43.0, lon: 6.2 }, radius: 6000, alt: 3000, spd: 170, dir: 1 });
    c.fleetOrder(6, { kind: "follow", target: 5, dist: 2000 });
    fly(240);
    const A = member(c, 5),
      F = member(c, 6);
    const d = Math.hypot(...[0, 1, 2].map((k) => A.jet.p[k]! - F.jet.p[k]!));
    console.log(`  following at ${Math.round(d)} m`);
    expect(d).toBeGreaterThan(1500);
    expect(d).toBeLessThan(2600);
  }, 120_000);

  test("the A320 lands on a runway at sea level 40 km away: its entry, its final, down on the axis and stopped", () => {
    const { c, fly } = fleetOff(1500);
    const field = { name: "TEST", lat: 43.0, lon: 6.55, elev: 0, hdg: 90 };
    c.fleetOrder(5, { kind: "land", field });
    const A = member(c, 5);
    const phases = new Set<string>();
    for (let i = 0; i < 900 && !(A.jet.gnd && A.jet.V < 2); i++) {
      fly(1);
      phases.add(`${A.mode}/${A.ord?.phase ?? ""}`);
      if (A.jet.crashed) break;
    }
    const g = geo(A.jet.p);
    const across = (g.lat - field.lat) * 111_195;
    console.log(`  phases: ${[...phases].join(" · ")}; stopped ${Math.round(across)} m off the axis, V ${A.jet.V.toFixed(1)}`);
    expect(A.jet.crashed).toBeFalse();
    expect(A.jet.gnd).not.toBeNull();
    expect(Math.abs(across)).toBeLessThan(40);
    expect(A.vis?.gear).toBe(1);
  }, 120_000);

  test("from its cruise (3 000 m, 230 m/s), slowed and configured before its final: down on the axis under 85 m/s, not crashed", () => {
    const { c, fly } = fleetOff(3000);
    const A = member(c, 5);
    A.jet.v = A.jet.v.map((x) => (x / A.jet.V) * 230);
    const field = { name: "TEST", lat: 43.0, lon: 6.7, elev: 0, hdg: 90 };
    c.fleetOrder(5, { kind: "land", field });
    let vFinal = Number.NaN,
      vTouch = Number.NaN;
    for (let i = 0; i < 1200 && !(A.jet.gnd && A.jet.V < 2); i++) {
      fly(1);
      if (A.mode === "approach" && Number.isNaN(vFinal)) vFinal = A.jet.V;
      if (A.jet.gnd && Number.isNaN(vTouch)) vTouch = A.jet.V;
      if (A.jet.crashed) break;
    }
    const g = geo(A.jet.p);
    console.log(
      `  on its final at ${vFinal.toFixed(0)} m/s, touchdown ${vTouch.toFixed(0)} m/s, stopped ${Math.round((g.lat - field.lat) * 111_195)} m off`,
    );
    expect(A.jet.crashed).toBeFalse();
    expect(vFinal).toBeLessThan(110);
    expect(vTouch).toBeLessThan(85);
    expect(Math.abs((g.lat - field.lat) * 111_195)).toBeLessThan(40);
    // (stopped on its runway: within 2 500 m past the threshold)
    const along = (g.lon - field.lon) * 111_195 * Math.cos(field.lat * D);
    expect(along).toBeGreaterThan(0);
    expect(along).toBeLessThan(2500);
  }, 120_000);

  test("near and fast (the field 25 km away, 230 m/s): it joins the axis slowed and at its height first — down under 85 m/s, stopped on the runway", () => {
    const { c, fly } = fleetOff(2000);
    const A = member(c, 5);
    A.jet.v = A.jet.v.map((x) => (x / A.jet.V) * 230);
    const field = { name: "NEAR", lat: 43.0, lon: 6.32, elev: 0, hdg: 90 };
    c.fleetOrder(5, { kind: "land", field });
    const phases = new Set<string>();
    let vTouch = Number.NaN;
    for (let i = 0; i < 1500 && !(A.jet.gnd && A.jet.V < 2); i++) {
      fly(1);
      phases.add(A.ord?.phase ?? "");
      if (A.jet.gnd && Number.isNaN(vTouch)) vTouch = A.jet.V;
      if (A.jet.crashed) break;
    }
    const g = geo(A.jet.p);
    const along = (g.lon - field.lon) * 111_195 * Math.cos(field.lat * D);
    console.log(`  near and fast: ${[...phases].join(" · ")}; touchdown ${vTouch.toFixed(0)} m/s, stopped ${Math.round(along)} m along`);
    expect(A.jet.crashed).toBeFalse();
    expect(phases.has("intercept")).toBeTrue();
    expect(vTouch).toBeLessThan(85);
    expect(along).toBeGreaterThan(0);
    expect(along).toBeLessThan(2500);
  }, 120_000);

  test("the leader's flight orders reach his wingmen, not the craft on their own", () => {
    const { c, fly } = fleetOff();
    c.fleetOrder(5, { kind: "orbit", fix: { lat: 43.0, lon: 6.2 }, radius: 6000, alt: 3000, spd: 170, dir: 1 });
    c.flightOrder("breakL");
    fly(1);
    expect(member(c, 5).mode).toBe("order");
    expect(member(c, 6).mode).toBe("break");
    // (back in the formation)
    c.fleetOrder(5, { kind: "form" });
    expect(member(c, 5).mode).toBe("form");
    expect(member(c, 5).role).toBe("wing");
  }, 120_000);
});
