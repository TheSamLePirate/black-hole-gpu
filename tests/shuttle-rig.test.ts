// The Space Shuttle's orbiter (assets/shuttle/orbiter.bin, its rig evaluated by src/a320/rig.ts) and its moving parts (src/shuttle/pose.ts): the
// mesh's size against NASA's figures, every property its rig reads driven by the pose or known at rest, each part moved the right way, at its
// actuator's rate.
import { describe, expect, test } from "bun:test";
import { gunzipSync } from "node:zlib";
import { type A320Mesh, partCount, parseA320, rigMatrices } from "../src/a320/rig";
import { BAY_DOOR_S, bayDark, ELEVON, restShuttle, RING_S, SPEED_BRAKE_S, ShuttlePoser } from "../src/shuttle/pose";

const load = async (): Promise<A320Mesh> => {
  const b = gunzipSync(new Uint8Array(await Bun.file("assets/shuttle/orbiter.bin").arrayBuffer()));
  return parseA320(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, "SHTL");
};
const still = { dt: 1 / 30, pitch: 0, roll: 0, speedBrake: 0, gear: 0, groundSpeed: 0, onGround: false };
/** the lowest and highest y, the widest |x| of the parts moved by a pose */
function box(m: A320Mesh, props: Record<string, number | string>) {
  const M = rigMatrices(m, props as never, {});
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < m.verts.length; i += 10) {
    const o = Math.floor(m.verts[i + 7]!) * 12;
    const p = [m.verts[i]!, m.verts[i + 1]!, m.verts[i + 2]!];
    if (Math.abs(M[o]!) + Math.abs(M[o + 1]!) + Math.abs(M[o + 2]!) < 1e-6) continue; // (a part not fitted)
    for (let r = 0; r < 3; r++) {
      const v = M[o + r * 4]! * p[0]! + M[o + r * 4 + 1]! * p[1]! + M[o + r * 4 + 2]! * p[2]! + M[o + r * 4 + 3]!;
      lo[r] = Math.min(lo[r]!, v);
      hi[r] = Math.max(hi[r]!, v);
    }
  }
  return { lo, hi };
}

describe("the Space Shuttle's orbiter", () => {
  test("its size: 23.79 m of span, 37.2 m long", async () => {
    const m = await load();
    expect(partCount(m)).toBeLessThanOrEqual(192);
    const b = box(m, restShuttle(0).props as never);
    expect(b.hi[0]! - b.lo[0]!).toBeCloseTo(23.79, 0);
    expect(Math.abs(b.hi[2]! - b.lo[2]! - 37.2)).toBeLessThan(1);
  });

  test("the gear out: the wheels under the belly; up: nothing below it", async () => {
    const m = await load();
    const up = box(m, restShuttle(0).props as never).lo[1]!;
    const down = box(m, restShuttle(1).props as never).lo[1]!;
    expect(down).toBeLessThan(up - 1.5);
  });

  test("the bay's doors open outwards: the craft wider at their height", async () => {
    const m = await load();
    const shut = box(m, restShuttle(0, 0).props as never),
      open = box(m, restShuttle(0, 1).props as never);
    expect(open.hi[1]!).toBeCloseTo(shut.hi[1]!, 1); // (the fin the highest either way)
    // (the doors' parts alone: they swing out past the fuselage's sides, 2.6 m)
    const at = (bay: number) => Float32Array.from(rigMatrices(m, restShuttle(0, bay).props, {}));
    const A = at(0),
      B = at(1);
    let widest = 0;
    for (let i = 0; i < m.verts.length; i += 10) {
      const o = Math.floor(m.verts[i + 7]!) * 12;
      if (Math.abs(A[o]! - B[o]!) < 0.1) continue;
      const x = B[o]! * m.verts[i]! + B[o + 1]! * m.verts[i + 1]! + B[o + 2]! * m.verts[i + 2]! + B[o + 3]!;
      widest = Math.max(widest, Math.abs(x));
    }
    expect(widest).toBeGreaterThan(4);
  });

  test("the surfaces at their actuators' rates, within their travel", () => {
    const P = new ShuttlePoser();
    P.step({ ...still, pitch: 1 });
    expect(P.elevon[0]).toBeCloseTo(-ELEVON.rate / 30, 5); // (nose up: trailing edges up)
    for (let i = 0; i < 300; i++) P.step({ ...still, pitch: 1, roll: 1 });
    expect(P.elevon[0]).toBeGreaterThan(P.elevon[1]!); // (a roll to the right: the left's down)
    expect(P.elevon[1]).toBeGreaterThanOrEqual(ELEVON.up);
    let n = 0;
    while (P.brake < 1 && n < 1e5) P.step({ ...still, speedBrake: 1 }), n++;
    expect(n / 30).toBeCloseTo(SPEED_BRAKE_S, 0);
    n = 0;
    while (P.bay < 1 && n < 1e5) P.step({ ...still, bayDoors: 1 }), n++;
    expect(n / 30).toBeCloseTo(BAY_DOOR_S, 0);
    // (its light: none with the doors shut, all of it open, most of it from the first third of their travel)
    expect(bayDark(null)).toBe(1);
    expect(bayDark(restShuttle())).toBe(1);
    expect(bayDark(P.step({ ...still, bayDoors: 1 }))).toBeCloseTo(0, 9);
    expect(bayDark(restShuttle(0, 0.33))).toBeLessThan(0.1);
    n = 0;
    while (P.ring < 1 && n < 1e5) P.step({ ...still, ring: true }), n++;
    expect(n / 30).toBeCloseTo(RING_S, 0);
    expect(P.step({ ...still, ring: true }).props["shuttle/ods-ring"]).toBe(1);
    expect(P.step(still).props["shuttle/ods-ring"]).toBeLessThan(1);
  });
});
