import { afterEach, expect, test } from "bun:test";
import type { CameraController } from "../src/controls";
import { azimuthDeg, greatCircle } from "../src/game/geo";
import { ourGroundPose } from "../src/game/place";
import { cross, dot, len, scale, sub, type Vec3 } from "../src/math/vec3";
import { M_METRES } from "../src/system/solar";
import { setGroundRelief, toBodyFixed } from "../src/system/our-surface";
import { footSnapshot } from "../src/ui/crew-local";
import type { VesselId } from "../src/vessels";
import { setSceneTime } from "../src/wormhole";
import { flight, resetFlights } from "./helpers/flight";

// On foot, the way back to the craft is its way aboard (controller/character.ts access), the same for the compass, the card, the maps and the
// crew's console: followed, it leads where one boards. Until 31 Dec 2026 the compass and the maps led to the craft's middle, 8 to 75 m from
// there (seen on the Moon: the walker stopped at 9 m of the Ranger's hatch).
afterEach(() => {
  for (const b of ["earth", "moon", "mars"]) setGroundRelief(b, null);
  setSceneTime(0);
  resetFlights();
});

/** Out of a craft set down, on ground that rises so much to the east. */
function out(vessel: VesselId, body = "earth", slope = 0) {
  setGroundRelief(body, (q) => 700 + slope * ((Math.atan2(q[1], q[0]) * 180) / Math.PI + 117.884) * 91_300);
  const { c, fly } = flight(ourGroundPose(body, 34.905, -117.884, 20), false, vessel);
  c.s.wind = 0;
  fly(0.3);
  setSceneTime(c.nowTime());
  expect(c.character.disembark()).toBeNull();
  for (let i = 0; i < 30; i++) c.character.step(1 / 60, 0, null);
  return c;
}
/** The craft's middle seen from the walker: the old way. */
const middle = (c: CameraController) => {
  const ch = c.character;
  const ship = scale(toBodyFixed(ch.body, c.activePoseNow()!.X, c.viewTime()), M_METRES) as Vec3;
  const d = sub(ship, ch.q);
  return { m: len(d), deg: azimuthDeg(ch.up(), sub(d, scale(ch.up(), dot(d, ch.up())))) };
};
/** Walked the way it says until it is `near`, a minute at most; how far the hatch is then. */
function follow(c: CameraController, way: () => { m: number; deg: number }, near = 1) {
  const ch = c.character;
  for (let i = 0; i < 60 * 60 && way().m > near; i++) {
    ch.yaw += (((way().deg - ch.place()!.viewDeg + 540) % 360) - 180) * (Math.PI / 180);
    ch.move(1, 0, 1 / 30);
    ch.step(1 / 60, 0, null);
  }
  return ch.accessDistance();
}
/** Put so far off, on one side of the craft or the other. */
function away(c: CameraController, ahead: number, right: number) {
  const ch = c.character;
  const r = cross(ch.forward, ch.up());
  const f = ch.forward;
  ch.q = ch.q.map((x, i) => x + f[i]! * ahead + r[i]! * right) as Vec3;
  for (let i = 0; i < 30; i++) ch.step(1 / 60, 0, null);
}

const CRAFT = ["ranger", "lander", "endurance", "f35", "a320", "shuttle"] as const;
const PLACES = [
  ...CRAFT.flatMap((v) => [[v, "earth", 0] as const, [v, "earth", 0.15] as const]),
  ...(["ranger", "lander"] as const).flatMap((v) => [[v, "moon", 0] as const, [v, "moon", 0.15] as const, [v, "mars", 0.15] as const]),
];
test.each(PLACES)(
  "%s on %s, a slope of %d: the way said leads aboard, from both sides",
  (vessel, body, slope) => {
    for (const [ahead, right] of [
      [35, 20],
      [-30, -45],
    ] as const) {
      const c = out(vessel, body, slope);
      away(c, ahead, right);
      expect(c.character.accessDistance()).toBeGreaterThan(10);
      expect(follow(c, () => c.character.access()!)).toBeLessThan(3);
      expect(c.character.board()).toBeNull();
      resetFlights();
    }
  },
  60_000,
);

test("the witness: the craft's middle, as before, leads where one does not board", () => {
  const c = out("ranger", "moon");
  away(c, 35, 20);
  expect(follow(c, () => middle(c))).toBeGreaterThan(5);
  expect(c.character.board()).not.toBeNull();
}, 60_000);

test("the console, the compass and the maps: one distance, one direction", () => {
  for (const [vessel, slope] of [
    ["ranger", 0],
    ["f35", 0.15],
    ["a320", 0],
  ] as const) {
    const c = out(vessel, "earth", slope);
    away(c, 60, 25);
    const A = c.character.access()!;
    const p = c.character.place()!;
    const foot = footSnapshot(c, 0, { craft: null } as never)!.foot!;
    expect(foot.dist).toBeCloseTo(A.m, 0);
    const heading = footSnapshot(c, 0, { craft: null } as never)!.geo!.heading!;
    expect(Math.abs(((foot.rel! + heading * (180 / Math.PI) - A.deg + 540) % 360) - 180)).toBeLessThan(1.5);
    // (the place marked on the maps: over the ground, a slope apart)
    const g = greatCircle(p.lat, p.lon, A.lat, A.lon, p.radiusM);
    expect(Math.abs(g.dist / A.m - 1)).toBeLessThan(slope ? 0.03 : 0.01);
    expect(Math.abs(((g.bearingDeg - A.deg + 540) % 360) - 180)).toBeLessThan(0.6);
    resetFlights();
  }
});
