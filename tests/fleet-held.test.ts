import { afterEach, expect, test } from "bun:test";
import { fleet, fleetStart, type Pose } from "../src/fleet";
import { ourOrbitPose } from "../src/game/place";
import { ourState } from "../src/system/our-side";
import { altitudeOver, groundVelocity, setGroundRelief, toBodyFixed } from "../src/system/our-surface";
import { M_METRES, M_SECONDS } from "../src/system/solar";
import type { VesselId } from "../src/vessels";
import type { Vec3 } from "../src/physics";
import { C_MPS } from "../src/units";
import { add, scale, sub } from "../src/math/vec3";
import { overPlace, resetFlights } from "./helpers/flight";

// A craft left in the air — another flown, another player followed — stays with its world (fleet.ts fallsOn, heldOver): in the Earth's frame, where it
// was, as it was. Until 29 Dec 2026 its fall could not be reckoned so low, and it was left still in the Sun's frame: the Earth went on without it,
// an F-35 left at 1 500 m was 34 km under the sea five seconds on, and a thousand kilometres away when taken back. An orbit still coasts.

afterEach(() => {
  setGroundRelief("earth", null);
  fleet.free = {};
  resetFlights();
});
const at = (body: string, P: Pose, t: number) => toBodyFixed(body, P.X, t).map((x) => x * M_METRES) as Vec3;
const off = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((x, k) => x - b[k]!));
const own = (body: string, P: Pose, t: number) => scale(sub(P.V, groundVelocity(body, P.X, t)), C_MPS) as Vec3;

/** left in the air at 1 500 m, its nose at 200 m/s over the ground */
const left = (id: VesselId, body = "earth", km = 1.5) => {
  const run = overPlace(body, body === "earth" ? 43.12 : 0.67, 5.1, km, false, id);
  const P = run.c.activePoseNow()!;
  const t0 = run.c.nowTime();
  const pose: Pose = { X: P.X, V: add(P.V, scale(P.ax[2], 200 / C_MPS)) as Vec3, ax: P.ax };
  fleet.active = id === "ranger" ? "lander" : "ranger";
  fleet.activePose = null;
  fleet.setFree(id, pose, t0);
  return { pose, t0 };
};

for (const id of ["f35", "a320", "shuttle", "ranger"] as const)
  test(`a ${id} left in the air at 1 500 m: where it was over the Earth, a second, a minute, six hours on; its speed over the ground kept`, () => {
    setGroundRelief("earth", () => 49);
    const { pose, t0 } = left(id);
    for (const s of [0, 1, 5, 60, 6 * 3600]) {
      const t = t0 + s / M_SECONDS;
      fleet.stepFree(t);
      const P = fleet.pose(id, t)!;
      expect(off(at("earth", P, t), at("earth", pose, t0))).toBeLessThan(0.5);
      expect(Math.abs(Math.hypot(...own("earth", P, t)) - 200)).toBeLessThan(0.5);
      // (still along its nose, its axes as square as they were)
      const dot = (Q: Pose, a: 0 | 1 | 2, b: 0 | 1 | 2) => Q.ax[a].reduce((x, y, k) => x + y * Q.ax[b][k]!, 0);
      expect(own("earth", P, t).reduce((a, x, k) => a + x * P.ax[2][k]!, 0)).toBeGreaterThan(199);
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [2, 0],
      ] as const)
        expect(Math.abs(dot(P, a, b) - dot(pose, a, b))).toBeLessThan(1e-9);
      // (its axes over the ground's: turned with the Earth)
      const tip = (Q: Pose, u: number) => at("earth", { ...Q, X: add(Q.X, scale(Q.ax[1], 1e-4)) as Vec3 }, u);
      expect(off(tip(P, t), tip(pose, t0))).toBeLessThan(1);
    }
  });

test("our F-35 left in flight for the Ranger, taken back a minute later: at its place, at its speed, flying on", () => {
  setGroundRelief("earth", () => 49);
  const run = overPlace("earth", 43.12, 5.1, 3, false, "f35");
  const { c } = run;
  c.onJetStart = () => {};
  const nav = c.activePoseNow()!;
  c.placeOnPose({ X: nav.X, V: add(nav.V, scale(nav.ax[2], 200 / C_MPS)) as Vec3, ax: nav.ax });
  const p = c.netOwn()!;
  expect(Math.abs(Math.hypot(...p.v) - 200)).toBeLessThan(2);
  const starts = fleetStart(c.nowTime(), "f35");
  expect(starts.ranger).toBeDefined();
  expect(c.switchVessel("ranger")).toBeNull();
  expect(fleet.active).toBe("ranger");
  c.time = c.shipTime = c.nowTime() + 60 / M_SECONDS;
  expect(c.switchVessel("f35")).toBeNull();
  expect(fleet.active).toBe("f35");
  const q = c.netOwn()!;
  expect(off(q.p, p.p)).toBeLessThan(10);
  expect(Math.abs(Math.hypot(...q.v) - Math.hypot(...p.v))).toBeLessThan(2);
  run.fly(1);
  const r = c.netOwn()!;
  expect(off(r.p, q.p)).toBeGreaterThan(150);
  expect(off(r.p, q.p)).toBeLessThan(250);
});

test("the witness: left still in the Sun's frame, as before, the Earth is a hundred kilometres on in five seconds", () => {
  setGroundRelief("earth", () => 49);
  const { pose, t0 } = left("f35");
  const t = t0 + 5 / M_SECONDS;
  expect(off(at("earth", pose, t), at("earth", pose, t0))).toBeGreaterThan(90_000);
});

test("a low orbit still coasts: the Earth's at 400 km a quarter of the way round in 23 minutes; at 1 500 m over the Moon, held", () => {
  const p = ourOrbitPose({ body: "earth", altKm: 400, inc: 28.5 }, 0);
  const P: Pose = { X: p.X, V: p.vel, ax: [p.up, p.up, p.fwd] };
  fleet.active = "ranger";
  fleet.activePose = null;
  fleet.setFree("shuttle", P, 0);
  const t = (23 * 60) / M_SECONDS;
  const Q = fleet.pose("shuttle", t)!;
  const E0 = ourState("earth", 0).pos,
    E1 = ourState("earth", t).pos;
  const [a, b] = [sub(P.X, E0), sub(Q.X, E1)];
  expect(Math.abs(a.reduce((x, y, k) => x + y * b[k]!, 0) / (Math.hypot(...a) * Math.hypot(...b)))).toBeLessThan(0.05);
  expect(Math.abs(altitudeOver("earth", Q.X, t) / 1e3 - 400)).toBeLessThan(40);
  const m = left("ranger", "moon");
  const u = m.t0 + 600 / M_SECONDS;
  expect(off(at("moon", fleet.pose("ranger", u)!, u), at("moon", m.pose, m.t0))).toBeLessThan(0.5);
});
