import { afterEach, expect, test } from "bun:test";
import { eyeOverGround } from "../src/controller/piloting";
import { fleet, fleetStart } from "../src/fleet";
import { ourGroundPose } from "../src/game/place";
import type { Vec3 } from "../src/math/vec3";
import { heightOverGround, toBodyFixed } from "../src/system/our-surface";
import { M_METRES } from "../src/units";
import { VESSELS } from "../src/vessels";
import { flight, resetFlights } from "./helpers/flight";

// The view about a craft (piloting.ts eyeOverGround): never under the ground, whatever the craft, and placed without asking for the craft's
// pose — which asks for the view's place: without a shake nor a soft mount between them, the two called each other without end, and the page
// crashed (27 Dec 2026, the F-35's own view; the Shuttle's, shaken by its flight, had hidden it).
afterEach(() => {
  resetFlights();
  fleetStart(0, "ranger");
});

for (const id of ["ranger", "lander", "shuttle", "f35", "a320"] as const)
  test(`${id}: about it near the ground, no shake: from under it, the eye over the ground, its distance kept`, () => {
    const { c, s } = flight(ourGroundPose("earth", 34.9, -117.86, 0), false, id);
    fleet.activePose = () => c.activePoseNow();
    Object.assign(s, { shipMount: "around", flightShake: 0, camSoft: "none" });
    // (the view just changed: its own place taken first)
    for (let i = 0; i < 90; i++) c.stepMount(1 / 30);
    for (const pitch of [12, -60]) {
      Object.assign(c.outside, { yaw: 30, pitch, dist: 140 });
      for (let i = 0; i < 90; i++) c.stepMount(1 / 30);
      const P = c.activePoseNow()!;
      const { eye, aim } = c.mountTarget();
      const X = [0, 1, 2].map((k) => P.X[k]! + (P.ax[0][k]! * eye[0] + P.ax[1][k]! * eye[1] + P.ax[2][k]! * eye[2]) / M_METRES) as Vec3;
      const h = heightOverGround("earth", toBodyFixed("earth", X, P.t));
      if (pitch < 0) expect([id, h > 2.4 && h < 2.7]).toEqual([id, true]);
      // (some of these stand nose up: 12° over their back is not over the horizon)
      else expect(h).toBeGreaterThan(2.4);
      expect(Math.hypot(...eye.map((x, k) => x - aim[k]!))).toBeCloseTo(140, 3);
    }
    // (nothing drawn yet: as asked)
    c.lastPose = null;
    expect(eyeOverGround(c, [0, -50, 0], VESSELS[id].centre)).toEqual([0, -50, 0]);
  });
