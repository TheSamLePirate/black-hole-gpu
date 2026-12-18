import { expect, test } from "bun:test";
import {
  STAGE0_FADE_MS,
  STAGE0_FLOATS,
  STAGE0_HOLD_MAX_MS,
  STAGE0_HOLD_MIN_MS,
  STAGE0_IN_TAIL,
  STAGE0_OUT_TAIL,
  STAGE0_STYLES,
  STAGE0_SWEEP_MS,
  type Stage0View,
  shadowSine,
  stage0Inputs,
  stage0Look,
  stage0Out,
  stage0RingRadius,
} from "../src/system/stage0";

// PLAN-REGLAGES-MACHINES B2 — stage 0's inputs (system/stage0.ts): the uniform shaders/stage0.wgsl reads, built from the camera, the
// near body and the hole. The GPU side is proved by the e2e `stage0` (the image drawn, class V).

const base: Stage0View = {
  width: 1600,
  height: 1000,
  frame: 7,
  right: [0, 1, 0],
  up: [0, 0, 1],
  fwd: [1, 0, 0],
  tanH: Math.tan((60 * Math.PI) / 360),
  near: null,
  holeR: null,
  gain: 0.25,
  time: 5000,
};

test("the layout: what is drawn in res.w (1 the body, 2 the hole), the axes and their w as the shader reads them", () => {
  const f = stage0Inputs({
    ...base,
    near: {
      centre: [3, 0, 0],
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      light: [0, 0, 1],
      radius: 12,
    },
    body: stage0Look("earth", true),
    holeR: 40,
  });
  expect(f.length).toBe(STAGE0_FLOATS);
  expect([...f.subarray(0, 4)]).toEqual([1600, 1000, 7, 3]);
  expect(f[7]).toBeCloseTo(base.tanH, 6); // right.w: tan(fov/2)
  expect(f[11]).toBeCloseTo(1.6, 6); // up.w: the aspect
  expect(f[15]).toBeCloseTo(0.25, 6); // fwd.w: the gain
  expect([...f.subarray(16, 20)]).toEqual([3, 0, 0, 1]); // the centre, with air
  expect(f[23]).toBeCloseTo((2 * base.tanH) / 1000, 9); // ax0.w: the pixel's angle
  expect(f[31]).toBeCloseTo(5000 % 4096, 3); // ax2.w: the time, wrapped
  expect(f[35]).toBeCloseTo(shadowSine(40), 6); // light.w: the shadow's sine
  expect(f[43]).toBe(12); // tint.w: the radius, the depth's unit
});

test("nothing near, no hole: only the stars (res.w 0)", () => {
  expect(stage0Inputs(base)[3]).toBe(0);
});

test("the shadow's size: 3√3 M seen from afar, the whole sky at the horizon", () => {
  expect(shadowSine(1e6)).toBeCloseTo((3 * Math.sqrt(3)) / 1e6, 9);
  expect(shadowSine(2)).toBe(1);
  // (from the photon sphere, r = 3: sin α = √3 · √(1/3) = 1 — the shadow half the sky)
  expect(shadowSine(3)).toBeCloseTo(1, 9);
  expect(shadowSine(10)).toBeLessThan(shadowSine(5));
});

test("the looks: the Earth blue, Jupiter ochre, an unknown body grey; the air passed through", () => {
  expect(stage0Look("earth", true).tint[2]).toBeGreaterThan(stage0Look("earth", true).tint[0]);
  expect(stage0Look("jupiter", true).tint[0]).toBeGreaterThan(stage0Look("jupiter", true).tint[2]);
  expect(stage0Look("ceres", false)).toEqual({ air: false, albedo: 0.2, tint: [0.62, 0.62, 0.62], ab: 1 });
  expect(stage0Look("moon", false).air).toBe(false);
});

test("the figures squashed as the tracer squashes them (trace.wgsl EARTH_AB, JUPITER_AB, SATURN_AB)", async () => {
  const src = await Bun.file(new URL("../src/shaders/trace.wgsl", import.meta.url)).text();
  const read = (name: string) => Number(new RegExp(`const ${name} = ([0-9.]+);`).exec(src)?.[1]);
  expect(stage0Look("earth", true).ab).toBeCloseTo(read("EARTH_AB"), 12);
  expect(stage0Look("jupiter", true).ab).toBe(read("JUPITER_AB"));
  expect(stage0Look("saturn", true).ab).toBe(read("SATURN_AB"));
  expect(stage0Inputs({ ...base, body: stage0Look("earth", true) })[39]).toBeCloseTo(read("EARTH_AB"), 6);
});

test("D27 — the look in anim (y), the mesh's lines bound only for style 1 (z), C4's phase (x), metres per depth unit (w)", () => {
  const f = stage0Inputs({ ...base, style: 1, wire: true, phase: 2, mPerM: 1476.625 });
  expect([...f.subarray(48, 52)].map((x) => Math.round(x * 1000) / 1000)).toEqual([2, 1, 1, 1476.625]);
  // (the lines bound but the graticule alone asked: not read)
  expect(stage0Inputs({ ...base, style: 0, wire: true })[50]).toBe(0);
  // (D32, the default: the mesh in lines — none bound here)
  expect([...stage0Inputs(base).subarray(49, 51)]).toEqual([1, 0]);
  // (D32: the scanner and the hologram removed — Sam's choice)
  expect(STAGE0_STYLES).toEqual(["grid", "mesh"]);
});

test("C4 — the transition in the uniform: the backdrop left (shut.y), the ring (shut.w), the phase (anim.x); the stage alone by default", () => {
  expect([...stage0Inputs(base).subarray(44, 48)]).toEqual([0, 1, 0, 0]);
  expect(stage0Inputs(base)[48]).toBe(0);
  const f = stage0Inputs({ ...base, phase: 1, ring: 0.25 });
  expect(f[47]).toBeCloseTo(0.25, 6);
  expect(f[48]).toBe(1);
  expect(stage0Inputs({ ...base, phase: 2, fade: 0.4, ring: 0 })[45]).toBeCloseTo(0.4, 6);
});

test("C4 — the ring: from the centre, eased out, past the farthest corner by its tail at the end", () => {
  const corner = 0.5 * Math.hypot(16 / 9, 1);
  expect(stage0RingRadius(0, 16 / 9, STAGE0_IN_TAIL)).toBe(0);
  expect(stage0RingRadius(1, 16 / 9, STAGE0_IN_TAIL)).toBeCloseTo(corner + STAGE0_IN_TAIL, 9);
  expect(stage0RingRadius(2, 16 / 9, 0)).toBeCloseTo(corner, 9);
  // (eased out: past halfway at a quarter of its run)
  expect(stage0RingRadius(0.25, 16 / 9, 0)).toBeGreaterThan(corner / 2);
  for (let k = 0; k < 1; k += 0.05) expect(stage0RingRadius(k + 0.05, 1.6, 0.1)).toBeGreaterThan(stage0RingRadius(k, 1.6, 0.1));
});

test("C4 — going off: the backdrop melts first, the lines held until the exposure settles (within its bounds), then swept off", () => {
  const a = 16 / 9;
  // (the backdrop: whole at the scene's return, gone after STAGE0_FADE_MS; the hold — no ring)
  expect(stage0Out(0, true, -1, a)).toEqual({ fade: 1, ring: 0, sweepAt: -1, done: false });
  expect(stage0Out(STAGE0_FADE_MS, false, -1, a).fade).toBe(0);
  // (settled at once: held at least STAGE0_HOLD_MIN_MS; not settled: until STAGE0_HOLD_MAX_MS)
  expect(stage0Out(STAGE0_HOLD_MIN_MS - 1, true, -1, a).sweepAt).toBe(-1);
  expect(stage0Out(STAGE0_HOLD_MIN_MS, true, -1, a).sweepAt).toBe(STAGE0_HOLD_MIN_MS);
  expect(stage0Out(STAGE0_HOLD_MAX_MS - 1, false, -1, a).sweepAt).toBe(-1);
  expect(stage0Out(STAGE0_HOLD_MAX_MS, false, -1, a).sweepAt).toBe(STAGE0_HOLD_MAX_MS);
  // (the sweep: its start kept — the exposure drifting again does not stop it —, a ring above 0 from its first frame, over after
  // STAGE0_SWEEP_MS)
  const s = stage0Out(1000, false, 800, a);
  expect(s.sweepAt).toBe(800);
  expect(stage0Out(800, false, 800, a).ring).toBeGreaterThan(0);
  expect(s.done).toBe(false);
  expect(stage0Out(800 + STAGE0_SWEEP_MS, false, 800, a)).toMatchObject({ done: true });
  expect(stage0Out(800 + STAGE0_SWEEP_MS - 1, false, 800, a).ring).toBeCloseTo(0.5 * Math.hypot(a, 1) + STAGE0_OUT_TAIL, 3);
});

test("C4 — the shader's tails are the module's (shaders/stage0.wgsl IN_TAIL, OUT_TAIL)", async () => {
  const src = await Bun.file(new URL("../src/shaders/stage0.wgsl", import.meta.url)).text();
  const read = (name: string) => Number(new RegExp(`const ${name} = ([0-9.]+);`).exec(src)?.[1]);
  expect(read("IN_TAIL")).toBe(STAGE0_IN_TAIL);
  expect(read("OUT_TAIL")).toBe(STAGE0_OUT_TAIL);
});

test("C4 — the under image's scale (scale.x, float 52): 1 by default, the view's otherwise", () => {
  expect(stage0Inputs(base)[52]).toBe(1);
  expect(stage0Inputs({ ...base, underScale: 1 / 4096 })[52]).toBe(1 / 4096);
});

test("C4 — the shader's craft test is surface-id's (CRAFT_OBJECTS, FAR_GENERATION): the craft kept, the scenery outlined", async () => {
  const { CRAFT_OBJECTS, FAR_GENERATION, craftInstanceOf, craftSurfaceId, packSurfaceId } = await import("../src/system/surface-id");
  const src = await Bun.file(new URL("../src/shaders/stage0.wgsl", import.meta.url)).text();
  const m = /fn isCraft[\s\S]*?< 0x([0-9a-f]+)u && object > 0xfffffu - (\d+)u/.exec(src);
  expect(Number.parseInt(m?.[1] ?? "", 16)).toBe(FAR_GENERATION);
  expect(Number(m?.[2])).toBe(CRAFT_OBJECTS);
  // (the shader's test, written again here, agrees with craftInstanceOf over the edges)
  const isCraft = (id: number) => id !== 0 && ((id >>> 20) & 0xfff) < FAR_GENERATION && (id & 0xfffff) > 0xfffff - CRAFT_OBJECTS;
  for (const id of [craftSurfaceId(0, 5), craftSurfaceId(63, 7), packSurfaceId(0xfffff - 64, 5), packSurfaceId(12, 3), 0]) {
    expect(isCraft(id)).toBe(craftInstanceOf(id) !== null);
  }
});

test("D32 — the Earth's outlines drawn (shut.z) only on the Earth with their map loaded", () => {
  expect(stage0Inputs({ ...base, earth: true, outlines: true })[46]).toBe(1);
  expect(stage0Inputs({ ...base, earth: true, outlines: false })[46]).toBe(0);
  expect(stage0Inputs({ ...base, earth: false, outlines: true })[46]).toBe(0);
  expect(stage0Inputs(base)[46]).toBe(0);
});

// (the shader's measure — shaders/stage0.wgsl cellDistance — over the decoded buffers: a point's distance [°] to a kind's lines in its
// cell, 0 the coasts, 1 the borders)
async function outlineDistance(geo: { cells: Uint32Array; pieces: Uint32Array }, lat: number, lon: number, kind: 0 | 1) {
  const { SEG_COLS, SEG_ROWS, SEG_UNIT } = await import("../src/system/stage0-geo");
  const row = Math.min(SEG_ROWS - 1, Math.floor(90 - lat));
  const col = Math.min(SEG_COLS - 1, Math.floor(lon + 180));
  const c = Math.cos((lat * Math.PI) / 180);
  const qx = (lon + 180 - (col + 0.5)) * c;
  const qy = lat - (90 - (row + 0.5));
  const cell = kind * SEG_COLS * SEG_ROWS + row * SEG_COLS + col;
  const s16 = (x: number) => (x << 16) >> 16;
  let best = Infinity;
  for (let i = geo.cells[cell]!; i < geo.cells[cell + 1]!; i++) {
    const x = geo.pieces[2 * i]!;
    const y = geo.pieces[2 * i + 1]!;
    const a = [s16(x) * c * SEG_UNIT, (x >> 16) * SEG_UNIT];
    const b = [s16(y) * c * SEG_UNIT, (y >> 16) * SEG_UNIT];
    const e = [b[0]! - a[0]!, b[1]! - a[1]!];
    const ll = e[0]! ** 2 + e[1]! ** 2;
    const t = Math.min(1, Math.max(0, ((qx - a[0]!) * e[0]! + (qy - a[1]!) * e[1]!) / Math.max(ll, 1e-12)));
    best = Math.min(best, Math.hypot(qx - a[0]! - t * e[0]!, qy - a[1]! - t * e[1]!));
  }
  return best;
}

test("D32 — the outlines cut into cells: a meridian's pieces in its cells and their margins, measured as the shader measures", async () => {
  const { cellPieces, encodeSegs, simplify } = await import("../scripts/build-stage0-geo");
  const { decodeSegs, SEG_COLS, SEG_ROWS } = await import("../src/system/stage0-geo");
  const line = [
    [0.3, -70],
    [0.3, 70],
  ];
  const geo = decodeSegs(encodeSegs(cellPieces([line]), cellPieces([])));
  expect(geo.cells.length).toBe(2 * SEG_COLS * SEG_ROWS + 1);
  // (on the equator, 0.2° east of the line: 0.2°; at 60.5° N, 0.4° east: 0.4° × cos 60.5°)
  expect(await outlineDistance(geo, 0.5, 0.5, 0)).toBeCloseTo(0.2, 3);
  expect(await outlineDistance(geo, 60.5, 0.7, 0)).toBeCloseTo(0.4 * Math.cos((60.5 * Math.PI) / 180), 3);
  // (the cell west of the line: the line 0.3° past its edge, beyond its 0.1° margin — not held; a line 0.05° past it, held)
  expect(await outlineDistance(geo, 10.5, -0.05, 0)).toBe(Infinity);
  const near = decodeSegs(
    encodeSegs(
      cellPieces([
        [
          [0.05, -70],
          [0.05, 70],
        ],
      ]),
      cellPieces([]),
    ),
  );
  expect(await outlineDistance(near, 10.5, -0.05, 0)).toBeCloseTo(0.1 * Math.cos((10.5 * Math.PI) / 180), 3);
  // (none past the line's end, none among the borders)
  expect(await outlineDistance(geo, 80.5, 0.3, 0)).toBe(Infinity);
  expect(await outlineDistance(geo, 0.5, 0.3, 1)).toBe(Infinity);
  // (simplified: the points within 0.01° of the chord dropped, a bend kept)
  expect(
    simplify([
      [0, 0],
      [1, 0.005],
      [2, 0],
    ]).length,
  ).toBe(2);
  expect(
    simplify([
      [0, 0],
      [1, 0.5],
      [2, 0],
    ]).length,
  ).toBe(3);
});

test("D32 — the committed outlines: the coast at Brest, the Pyrenees' border, the open Atlantic empty", async () => {
  const { gunzipSync } = await import("node:zlib");
  const { decodeSegs } = await import("../src/system/stage0-geo");
  const file = gunzipSync(await Bun.file(new URL("../assets/stage0/earth-outline-segments.bin", import.meta.url)).arrayBuffer());
  const geo = decodeSegs(new Uint8Array(file));
  expect(await outlineDistance(geo, 48.36, -4.55, 0)).toBeLessThan(0.05); // Brest's roadstead
  expect(await outlineDistance(geo, 42.55, 1.5, 1)).toBeLessThan(0.1); // Andorra
  expect(await outlineDistance(geo, 40.5, -40.5, 0)).toBe(Infinity);
  expect(await outlineDistance(geo, 40.5, -40.5, 1)).toBe(Infinity);
});
