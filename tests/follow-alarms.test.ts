import { afterEach, expect, test } from "bun:test";
import { fleet, fleetStart } from "../src/fleet";
import { droneApi } from "../src/drone/api";
import { ourGroundPose, ourOrbitPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import { gpwsOf } from "../src/game/gpws";
import { alertsOf } from "../src/ui/hud/alerts";
import { flight, type Run, resetFlights } from "./helpers/flight";

// Another player's craft followed: no alarm of ours on it — « MASTER CAUTION · REACTANTS 1 % · 15.4 DAYS » lit over another's Space Shuttle in
// orbit (28 Dec 2026, net-follow): our own systems, never stepped while his view is followed, their battery the generic 30 kWh.

afterEach(() => {
  setGroundRelief("earth", null);
  resetFlights();
  fleetStart(0, "ranger");
});

const orbit = (v: "ranger" | "lander" | "endurance" | "shuttle"): Run =>
  flight(ourOrbitPose({ body: "earth", altKm: 400, inc: 28.5, raan: 90, nu: 0 }, 0), false, v);
/** what the HUD, the alarms' desk, the crew and the jet's display light */
const lit = (run: Run) =>
  alertsOf({ ...run.c.flightInfo(), animate: true, fmtM: () => "" })
    .filter((a) => a.level !== "advisory")
    .map((a) => a.id);
/** another player's craft of the same kind followed: placed as the session does (ui/netsession.ts puppetFrame) */
const follow = (run: Run, on: boolean) => {
  const P = run.c.activePoseNow()!;
  run.c.puppet = on ? () => ({ X: P.X, vel: P.V, fwd: P.ax[2], up: P.ax[1] }) : null;
  run.c.followsOther = on;
};

for (const v of ["ranger", "lander", "endurance", "shuttle"] as const) {
  test(`a fresh ${v}: its battery — the Shuttle's reactants — full before its first step, as after; nothing lit`, () => {
    const run = orbit(v);
    fleet.systems = {};
    const share = () => {
      const S = run.c.systemsInfo()!;
      return S.battery / S.batteryKWh;
    };
    expect(share()).toBeGreaterThan(0.999);
    expect(share()).toBeLessThanOrEqual(1 + 1e-9);
    expect(lit(run)).toEqual([]);
    const o2 = run.c.systemsInfo()!.o2Kg;
    run.fly(0.5);
    expect(share()).toBeGreaterThan(0.99);
    expect(Math.abs(run.c.systemsInfo()!.o2Kg / o2 - 1)).toBeLessThan(0.01);
    expect(lit(run)).toEqual([]);
  });

  test(`our ${v} in trouble, another's followed: nothing of ours on his; back in ours: told again`, () => {
    const run = orbit(v);
    run.fly(0.2);
    run.c.systemsFail("gyro");
    run.c.systemsOf(v)!.battery *= 0.01;
    expect(lit(run)).toContain("sys-gyro");
    expect(lit(run)).toContain("sys-power");
    follow(run, true);
    expect(run.c.puppetStep()).toBe(true);
    expect(lit(run)).toEqual([]);
    expect(run.c.systemsInfo()).toBeNull();
    follow(run, false);
    expect(lit(run)).toContain("sys-gyro");
  });
}

/** a jet parked at Edwards, on a flat ground */
const parked = (): Run => {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.1);
  return run;
};

test("our F-35 on fire, another's followed: his jet not burning", () => {
  const run = parked();
  run.s.damage = true;
  run.c.damageHit("eng1", 1, "gun", { fire: true });
  expect(lit(run)).toContain("dmg-fire0");
  follow(run, true);
  expect(lit(run)).toEqual([]);
  follow(run, false);
  expect(lit(run)).toContain("dmg-fire0");
});

test("our drone on the ground, another's followed: neither its OSD nor its rotors over his flight", () => {
  const run = parked();
  expect(droneApi(run.c).fly()).toBeNull();
  run.fly(0.5);
  expect(run.c.droneOsdState()).not.toBeNull();
  expect(run.c.droneSound()).not.toBeNull();
  follow(run, true);
  expect([run.c.droneOsdState(), run.c.droneSound()]).toEqual([null, null]);
  follow(run, false);
  expect(run.c.droneOsdState()).not.toBeNull();
});

test("our jet on fire, then ejected from: its warnings lit, then none to the man under his canopy", () => {
  const run = parked();
  run.s.damage = true;
  run.c.damageHit("eng1", 1, "gun", { fire: true });
  expect(lit(run)).toContain("dmg-fire0");
  expect(run.c.eject()).toBeNull();
  expect(lit(run)).toEqual([]);
});

test("the ground's warnings: his heights called, no « pull up » of ours over his dive", () => {
  const dive = {
    surface: { alt: 300, vVert: -90 },
    air: { inAir: true, q: 20_000, stalled: false, flaps: 0 },
    terrainAhead: 3,
  };
  expect(gpwsOf(dive, "full")).toMatchObject({ low: true, pullUp: true, terrain: true, sinkRate: true, heights: true });
  expect(gpwsOf({ ...dive, followed: true }, "full")).toEqual({ low: true, pullUp: false, terrain: false, sinkRate: false, heights: true });
  // (its pilot under his canopy: « PULL UP » over his raft, 29 Dec 2026, net-held-craft on kerr-mini)
  expect(gpwsOf({ ...dive, left: true }, "full")).toEqual({ low: false, pullUp: false, terrain: false, sinkRate: false, heights: false });
});
