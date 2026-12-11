// PLAN-DRONE-SIM-AAA DS8: the way home on the OSD of a drone with a GPS (drone/airframe.ts hasGps — the long range, the photo
// drones): Betaflight's home direction (an arrow from the nose, clockwise) and home distance, read where the drone is on the
// WGS84 ellipsoid (controller/droneflight.ts homeWay); none on a 5″ or a whoop, which fly without a GPS.
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { homeWay } from "../src/controller/droneflight";
import { droneApi } from "../src/drone/api";
import { hasGps } from "../src/drone/airframe";
import { ourGroundPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import { type DroneOsdState, osdDistance, osdModel } from "../src/ui/drone-osd";
import { unitsFor } from "../src/ui/unitsys";
import { flight, resetFlights } from "./helpers/flight";

afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

/** a drone of that preset taken at Edwards, on the ground */
function taken(preset: "photo-720" | "fpv5-freestyle") {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.s.wind = 0;
  run.c.s.dronePreset = preset;
  run.c.onJetStart = () => {};
  run.fly(0.2);
  droneApi(run.c).fly();
  run.fly(0.5);
  return { run, R: run.c.droneRun! };
}

const M = unitsFor({ units: "metric" } as never);

describe("the way home (DS8)", () => {
  test("which families have a GPS", () => {
    expect(["fpv5", "whoop", "longrange", "photo"].map((f) => hasGps({ family: f as never }))).toEqual([false, false, true, true]);
  });

  test("100 m north of its take-off, nose east: home 100 m away, on its right; nose north: behind; nose west: on its left", () => {
    const { R } = taken("photo-720");
    const s = R.flight.state;
    s.p[1] = s.p[1]! + 100;
    // (the body's forward along the local east: no rotation)
    s.q.set([1, 0, 0, 0]);
    const a = homeWay(R);
    expect(Math.abs(a.distM - 100)).toBeLessThan(0.5);
    expect(Math.abs(a.relDeg - 90)).toBeLessThan(0.5);
    const c = Math.SQRT1_2;
    // (yawed 90° left: its nose north)
    s.q.set([c, 0, 0, c]);
    expect(Math.abs(Math.abs(homeWay(R).relDeg) - 180)).toBeLessThan(0.5);
    // (yawed 180°: its nose west — home, south, on its left)
    s.q.set([0, 0, 0, 1]);
    expect(Math.abs(homeWay(R).relDeg + 90)).toBeLessThan(0.5);
    // (its nose straight down, its top towards the east: the way read on its top — home on its right)
    s.q.set([c, 0, c, 0]);
    expect(Math.abs(homeWay(R).relDeg - 90)).toBeLessThan(0.5);
  });

  test("the OSD: the arrow and the distance on a GPS drone, nothing on a 5″", () => {
    const photo = taken("photo-720");
    photo.R.flight.state.p[0] = photo.R.flight.state.p[0]! + 40;
    const st = photo.run.c.droneOsdState()!;
    expect(st.home).toBeDefined();
    expect(Math.abs(st.home!.distM - 40)).toBeLessThan(0.5);
    resetFlights();
    const fpv = taken("fpv5-freestyle");
    expect(fpv.run.c.droneOsdState()!.home).toBeUndefined();
  });

  test("its words: metres under a kilometre, then kilometres; no arrow within 2 m; nothing without a GPS", () => {
    const base = {
      armed: true,
      angle: false,
      horizon: false,
      airmode: true,
      crashFlip: false,
      reasons: [],
      voltage: 24,
      cells: 6,
      usedMah: 100,
      throttle: 0.4,
      heightM: 10,
      groundMs: 5,
      armedS: 20,
      rollDeg: 0,
      pitchDeg: 0,
    } satisfies DroneOsdState;
    expect([osdModel(base, M).homeDist, osdModel(base, M).homeTurn]).toEqual(["", null]);
    const near = osdModel({ ...base, home: { distM: 523.4, relDeg: -35 } }, M);
    expect([near.homeDist, near.homeTurn]).toEqual(["523M", -35]);
    expect(osdModel({ ...base, home: { distM: 1500, relDeg: 10 } }, M).homeDist).toBe("1.50KM");
    expect(osdModel({ ...base, home: { distM: 1.5, relDeg: 10 } }, M).homeTurn).toBe(null);
    expect(osdModel({ ...base, home: { distM: 2, relDeg: 10 } }, M).homeTurn).toBe(10);
    expect(osdDistance(999.4, M)).toBe("999M");
    expect(osdDistance(1000, M)).toBe("1.00KM");
  });
});
