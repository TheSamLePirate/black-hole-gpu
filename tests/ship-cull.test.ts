// What the cockpit's view does not hold is not sent (src/ship-cull.ts), on the game's own meshes: the A320's flight deck and its hull,
// for views all round the captain's seat. Proves that no triangle left out has a point in the image (each one tested against the view,
// posed as the shader poses it), that the kept ones stay in the mesh's order, and that most are left out. The witness: a view narrower
// than the test's leaves out triangles that show, and the test sees it.
import { describe, expect, test } from "bun:test";
import { gunzipSync } from "node:zlib";
import { DeckPoser, type DeckInputs, parseDeck } from "../src/a320/deck";
import { type A320Mesh, parseA320, rigMatrices } from "../src/a320/rig";
import { ShipCull } from "../src/ship-cull";

const posed = (m: number) => m > 99.5 && m < 139.5;
const PARTS = 5;
const buf = async (f: string) => {
  const b = gunzipSync(new Uint8Array(await Bun.file(f).arrayBuffer()));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
/** the instance records (20 numbers each): the craft's map — the eye at `eye`, looking yaw (to the left), pitch (up) —, then its parts' */
const records = (mats: Float32Array, eye: number[], yaw: number, pitch: number) => {
  const inst = new Float32Array((PARTS + mats.length / 12) * 20);
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  // (the camera's axes in the ship's frame: x to the image's right, y up, z ahead)
  const z = [sy * cp, sp, cy * cp];
  const x = [-cy, 0, sy];
  const y = [z[1]! * x[2]! - z[2]! * x[1]!, z[2]! * x[0]! - z[0]! * x[2]!, z[0]! * x[1]! - z[1]! * x[0]!];
  [x, y, z].forEach((a, r) => {
    for (let c = 0; c < 3; c++) inst[4 * c + r] = a[c]!;
    inst[12 + r] = -(a[0]! * eye[0]! + a[1]! * eye[1]! + a[2]! * eye[2]!);
  });
  for (let p = 0; p < mats.length / 12; p++)
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) inst[(PARTS + p) * 20 + 4 * c + r] = mats[12 * p + 4 * r + c]!;
  return inst;
};
/** the triangles with a point the view may hold, beyond doubt out when all three corners are past one of its sides */
const shown = (m: A320Mesh, inst: Float32Array, tx: number, ty: number) => {
  const n = m.verts.length / 10;
  const P = new Float64Array(3 * n);
  const map = (at: number, q: number[]) =>
    [0, 1, 2].map((r) => inst[at + r]! * q[0]! + inst[at + 4 + r]! * q[1]! + inst[at + 8 + r]! * q[2]! + inst[at + 12 + r]!);
  for (let i = 0; i < n; i++) {
    const v = 10 * i;
    P.set(map(0, map((PARTS + Math.floor(m.verts[v + 7]!)) * 20, [m.verts[v]!, m.verts[v + 1]!, m.verts[v + 2]!])), 3 * i);
  }
  const out = new Uint8Array(m.idx.length / 3);
  for (let t = 0; t < out.length; t++) {
    const c = [m.idx[3 * t]!, m.idx[3 * t + 1]!, m.idx[3 * t + 2]!];
    const all = (g: (x: number, y: number, z: number) => boolean) => c.every((i) => g(P[3 * i]!, P[3 * i + 1]!, P[3 * i + 2]!));
    out[t] =
      all((_, __, z) => z <= 0) ||
      all((x, _, z) => x > tx * z) ||
      all((x, _, z) => -x > tx * z) ||
      all((_, y, z) => y > ty * z) ||
      all((_, y, z) => -y > ty * z)
        ? 0
        : 1;
  }
  return out;
};
const inputs: DeckInputs = {
  dt: 1 / 60,
  stick: [0.4, -0.3],
  pedals: 0.2,
  tiller: 0,
  gearDown: true,
  fcs: null,
  lever: 0.5,
  reverse: 0,
  flapLever: 1,
  speedBrake: 0,
  spoilersArmed: false,
  parkBrake: false,
  powered: true,
};
const ty = Math.tan((60 * Math.PI) / 360);
const tx = ty * 1.6;
const VIEWS = [
  [0, 0],
  [0.6, -0.4],
  [-0.9, -0.5],
  [0, 1.1],
  [2.6, -0.2],
];

describe("the craft one sits in: what the view holds", async () => {
  const deck = parseDeck(await buf("assets/a320/a320-cockpit.bin"));
  const hull = parseA320(await buf("assets/a320/a320.bin"));
  const eye = [0, 1, 2].map((j) => (deck.lo[j]! + deck.hi[j]!) / 2);
  const deckMats = rigMatrices(deck, new DeckPoser().step(inputs));
  const hullMats = rigMatrices(hull, {});
  for (const [name, m, mats] of [
    ["the flight deck", deck, deckMats],
    ["the hull", hull, hullMats],
  ] as const)
    test(`${name}: nothing that shows is left out, in the mesh's order`, () => {
      const cull = new ShipCull(m.verts, m.idx, m.idx.length, posed);
      let sent = 0;
      let blind = 0;
      for (const [yaw, pitch] of VIEWS) {
        const inst = records(mats, eye, yaw!, pitch!);
        const see = shown(m, inst, tx, ty);
        const kept = (w: number) => {
          const k = new Uint8Array(see.length);
          const runs = cull.visible(inst, 0, PARTS, tx * w, ty * w);
          for (let i = 0; i < runs.length; i += 2) {
            if (i) expect(runs[i]!).toBeGreaterThan(runs[i - 2]! + runs[i - 1]! - 1);
            k.fill(1, runs[i]! / 3, (runs[i]! + runs[i + 1]!) / 3);
          }
          return k;
        };
        const k = kept(1);
        let lost = 0;
        for (let t = 0; t < see.length; t++) if (see[t] && !k[t]) lost++;
        expect(lost).toBe(0);
        sent += k.reduce((a, b) => a + b, 0) / see.length / VIEWS.length;
        // (the witness)
        const narrow = kept(0.5);
        for (let t = 0; t < see.length; t++) if (see[t] && !narrow[t]) blind++;
      }
      console.log(`${name}: ${cull.count} runs, ${(100 * sent).toFixed(1)} % of its triangles sent`);
      expect(sent).toBeLessThan(0.6);
      expect(blind).toBeGreaterThan(0);
    });
  test("the flight deck's materials are all its own pipeline's (ship.wgsl deckMat), its glass apart", () => {
    const mats = new Set<number>();
    for (const i of deck.idx) mats.add(Math.round(deck.verts[10 * i + 6]!));
    expect([...mats].filter((k) => !((k >= 120 && k <= 126) || (k >= 127 && k <= 129) || (k >= 130 && k <= 134)))).toEqual([]);
  });
  test("a triangle no part's map poses alone is always sent", () => {
    const v = new Float32Array(30);
    for (let i = 0; i < 3; i++) v.set([i, 0, -50, 0, 1, 0, 72, 0, 0, 0], 10 * i);
    const idx = new Uint32Array([0, 1, 2]);
    const inst = records(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]), [0, 0, 0], 0, 0);
    expect(new ShipCull(v, idx, 3, posed).visible(inst, 0, PARTS, tx, ty)).toEqual([0, 3]);
    for (let i = 0; i < 3; i++) v[10 * i + 6] = 120;
    expect(new ShipCull(v, idx, 3, posed).visible(inst, 0, PARTS, tx, ty)).toEqual([]);
  });
});
