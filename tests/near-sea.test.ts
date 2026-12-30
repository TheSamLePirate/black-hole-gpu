import { describe, expect, test } from "bun:test";
import type { NearSeaState, Vec3 } from "../src/sea/near/frame";
import { coastAnchor, toGeodetic } from "../src/sea/near-coast";
import type { SeaWorld } from "../src/sea/world";
import { WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import {
  beachAlbedo,
  coastLevel,
  coastWater,
  glided,
  matchSky,
  skyStale,
  inMediterranean,
  NEAR_SEA_TOP,
  NearSeaLayer,
  type NearSeaView,
  seaChanged,
  swellJumped,
  NEAR_SEA_SIZES,
  nearSize,
} from "../src/sea/near-sea";
import { seaTide, setSeaTide } from "../src/sea/tide";
import { pickedSea, windSea } from "../src/sea/marine";
import { coastKd, kdOfByte, WATER_H, WATER_W, waterTable } from "../src/system/water-kd";
import { splitEncoder } from "../src/util/split-encoder";

// The near sea's decisions (src/sea/near-sea.ts; docs/PLAN-MER-PROCHE-AAA.md): when it is drawn, on what coast, what it leaves of the
// game's own sea, what the walker stands on. The GPU and the water itself are stubs here; its image is the e2e near-sea's.
Object.assign(globalThis, {
  GPUBufferUsage: { UNIFORM: 1, COPY_DST: 2, STORAGE: 4, COPY_SRC: 8, MAP_READ: 16 },
  GPUTextureUsage: { STORAGE_BINDING: 1, TEXTURE_BINDING: 2, COPY_SRC: 4, COPY_DST: 8 },
  GPUMapMode: { READ: 1 },
});
const device = {
  createBuffer: () => ({}),
  createSampler: () => ({}),
  createTexture: () => ({ destroy() {} }),
  createShaderModule: () => ({}),
  createComputePipelineAsync: async () => ({}),
} as unknown as GPUDevice;

const CALM: NearSeaState = {
  wind: [4, 0],
  swell: [{ height: 1.6, period: 10, towards: [1, 0] }],
  look: coastWater(0.08),
};
const A = coastAnchor(0.75, 0.1);
/** a straight shore along the meridian: land west of it, `at` [m] east of the anchor, rising 1 in 20 */
const shore = { at: 0 };
const source = {
  land: (lat: number, lon: number) => {
    const x = (lon - A.lon) * A.east;
    void lat;
    return x < shore.at ? 0.8 + (shore.at - x) / 20 : seaTide();
  },
  depth: () => ({ depth: 8, sure: 1 }),
};
const EARTH: SeaWorld = { id: "earth", a: WGS84_A, f: WGS84_F, tide: seaTide, flat: false, source };
const view = (x: number, h: number, now: number, more: Partial<NearSeaView> = {}): NearSeaView => {
  const [lat, lon] = toGeodetic(A, x, 0);
  return {
    world: EARTH,
    ...{ drawable: true, bodies: [], press: null, lat, lon, h, time: now / 1000, now, sun: [0, 1, 0] as Vec3, sunlight: [1, 1, 1] as Vec3 },
    ...{
      camera: { right: [1, 0, 0], up: [0, 1, 0], ahead: [0, 0, -1], fov: 1, jitter: [0, 0] },
      sea: CALM,
      quality: "medium",
      scale: 1,
      mPerM: 1476,
    },
    probe: {
      texture: {} as GPUTexture,
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      scale: 1,
      at: 0,
    },
    pre: 1,
    ...more,
  };
};
/** a layer whose water is a stub, its making held until `made` is called */
function layer() {
  const L = new NearSeaLayer(device, EARTH);
  const calls = { changed: 0, disposed: 0, steps: 0, arrived: 0, asked: [] as unknown[] };
  let made = () => {};
  const water = {
    under: -2 as number | null,
    groundChanged: () => void calls.changed++,
    arrive: () => ++calls.arrived > calls.steps,
    sand() {},
    dispose: () => void calls.disposed++,
    stats: () => 0,
  };
  (L as unknown as { module: unknown }).module = Promise.resolve({
    createNearSea: (_: unknown, o: { quality: string }) => {
      calls.asked.push(o.quality);
      return new Promise((done) => (made = () => done(water)));
    },
  });
  return { L, calls, water, finish: async () => (await Bun.sleep(0), made(), await Bun.sleep(0)) };
}
/** frames from `now` on, until `done` or so many */
const run = (L: NearSeaLayer, x: number, h: number, now: number, frames: number, more: Partial<NearSeaView> = {}) => {
  for (let i = 0; i < frames; i++) L.update(view(x, h, now + i * 100, more));
  return now + frames * 100;
};

test("by a shore: the coast read, the water made, then drawn; the game's own sea left out only once it is whole", async () => {
  shore.at = 0;
  const { L, finish } = layer();
  expect(L.covers).toBe(0);
  let t = run(L, 30, 2, 1000, 400);
  expect(L.near).toBe(true);
  expect(L.state).toBe("making the water");
  await finish();
  L.update(view(30, 2, t));
  expect(L.state).toBe("drawn");
  // (coming in: the game's water still shaded under it)
  expect(L.covers).toBe(0);
  t = run(L, 30, 2, t + 100, 10);
  expect(L.covers).toBe(700);
});

test("its past is worked out behind the game's own sea: not drawn, nothing left out, until it has run up to now; then once and for all", async () => {
  shore.at = 0;
  const { L, finish, calls } = layer();
  calls.steps = 5;
  let t = run(L, 30, 2, 1000, 400);
  await finish();
  t = run(L, 30, 2, t, 5);
  expect([L.state, L.covers]).toEqual(["the water running up to now", 0]);
  t = run(L, 30, 2, t, 12);
  expect(L.state).toBe("drawn");
  expect(L.covers).toBe(700);
  // (away and back: it has gone on)
  t = run(L, 30, NEAR_SEA_TOP[1] + 1, t, 5);
  L.update(view(30, 2, t));
  expect([L.state, calls.arrived]).toEqual(["drawn", 6]);
});

test("not by the raster: known near, never drawn, nothing of the game's sea left out", async () => {
  const { L, finish } = layer();
  const t = run(L, 30, 2, 1000, 400, { drawable: false });
  await finish();
  run(L, 30, 2, t, 10, { drawable: false });
  expect(L.near).toBe(true);
  expect(L.state).toBe("not drawn by the raster");
  expect(L.covers).toBe(0);
});

test("high over it, far inland, switched off: none", () => {
  const { L } = layer();
  run(L, 30, NEAR_SEA_TOP[1] + 1, 1000, 5);
  expect([L.state, L.near]).toEqual(["too high", false]);
  run(L, -5000, 2, 2000, 400);
  expect([L.state, L.near]).toEqual(["no sea near", false]);
  L.on = false;
  run(L, 30, 2, 90_000, 5);
  expect([L.state, L.near]).toEqual(["off", false]);
});

test("the relief finer while the water is made: the water told, once made", async () => {
  shore.at = 0;
  const { L, calls, finish } = layer();
  let t = run(L, 30, 2, 1000, 400);
  // (a new stamp, the shore 40 m farther out)
  shore.at = 40;
  L.groundStamp(1, t);
  t = run(L, 30, 2, t, 400);
  await finish();
  expect(calls.changed).toBe(1);
  // (the same relief again: read again, nothing to tell)
  L.groundStamp(2, t + 5000);
  run(L, 30, 2, t + 5000, 400);
  expect(calls.changed).toBe(1);
  shore.at = 0;
});

test("the walker: the beach underfoot before the water is in, the bed only where it is drawn; the sink is the difference", async () => {
  shore.at = 0;
  const { L, finish } = layer();
  const at = (x: number) => toGeodetic(A, x, 0);
  let t = run(L, 30, 2, 1000, 400);
  expect(L.groundAt(...at(-20))).toBeGreaterThan(1);
  expect(L.groundAt(...at(12))).toBeNull();
  expect(L.sinkAt(...at(12))).toBe(0);
  await finish();
  t = run(L, 30, 2, t, 10);
  const bed = L.groundAt(...at(12))!;
  expect(bed).toBeLessThan(0);
  expect(bed).toBeGreaterThan(-1.05);
  expect(L.sinkAt(...at(12))).toBeCloseTo(-bed, 6);
  expect(L.sinkAt(...at(-20))).toBe(0);
  expect(L.groundAt(...at(-200))).toBeNull();
});

test("another quality, or a swell altogether other: made anew at once; the weather's drift: only one a watcher would see, and not too often", async () => {
  const { L, calls, finish } = layer();
  let t = run(L, 30, 2, 1000, 400);
  await finish();
  t = run(L, 30, 2, t, 5, { quality: "high" });
  await finish();
  expect(calls.asked).toEqual([NEAR_SEA_SIZES.medium, "high"]);
  const of = (height: number) => ({ ...CALM, swell: [{ height, period: 10, towards: [1, 0] as [number, number] }] });
  t = run(L, 30, 2, t, 200, { quality: "high", sea: of(2.1) });
  await Bun.sleep(0);
  expect(calls.asked.length).toBe(2);
  t = run(L, 30, 2, t + 31_000, 3, { quality: "high", sea: of(2.1) });
  await finish();
  expect(calls.asked.length).toBe(3);
  run(L, 30, 2, t + 3000, 3, { quality: "high", sea: of(6) });
  await Bun.sleep(0);
  expect(calls.asked.length).toBe(4);
});

test("seaChanged: a knot more is the same sea; a storm, a turned swell, a murky bay are not", () => {
  const sea = (o: Partial<NearSeaState>) => ({ ...CALM, ...o });
  expect(seaChanged(CALM, CALM)).toBe(false);
  expect(seaChanged(CALM, sea({ wind: [4.5, 0.3] }))).toBe(false);
  expect(seaChanged(CALM, sea({ wind: [9, 0] }))).toBe(true);
  expect(seaChanged(CALM, sea({ wind: [0, 4] }))).toBe(true);
  expect(seaChanged(CALM, sea({ swell: [] }))).toBe(true);
  expect(seaChanged(CALM, sea({ swell: [{ height: 1.7, period: 10.4, towards: [1, 0.1] }] }))).toBe(false);
  expect(seaChanged(CALM, sea({ swell: [{ height: 1.6, period: 10, towards: [1, 1] }] }))).toBe(true);
  expect(seaChanged(CALM, sea({ look: coastWater(0.4) }))).toBe(true);
});

test("coastWater: murkier with Kd490, bounded, a clear coast when unknown", () => {
  const blue = (k: number) => coastWater(k).absorption[2];
  expect(blue(0.05)).toBeLessThan(blue(0.1));
  expect(blue(0.1)).toBeLessThan(blue(0.4));
  expect(coastWater(3)).toEqual(coastWater(0.5));
  expect(coastWater(0)).toEqual(coastWater(0.063));
  expect(coastWater(0.07)).toEqual({ absorption: [0.36, 0.062, 0.034], scattering: [0.0015, 0.004, 0.0052] });
  // (the Channel off Étretat, 0.16, the Raz, 0.13: not the clear coasts' change)
  expect(coastWater(0.16).scattering).toEqual([0.0469, 0.068, 0.0603]);
  expect(coastWater(0.118).scattering).toEqual([0.014, 0.022, 0.023]);
});

test("coastKd: one clear cell does not clear a murky bay, nor one murky cell a clear coast; 0 before the map is in", () => {
  const all = (byte: (n: number) => number) => {
    const b = new Uint8Array(WATER_W * WATER_H);
    for (let n = 0; n < b.length; n++) b[n] = byte(n);
    return waterTable(b);
  };
  const at = Math.floor(WATER_H / 4) * WATER_W + 2000,
    lat = (0.5 - (Math.floor(at / WATER_W) + 0.5) / WATER_H) * Math.PI,
    lon = (((at % WATER_W) + 0.5) / WATER_W - 0.5) * 2 * Math.PI;
  expect(coastKd(lat, lon, null)).toBe(0);
  expect(
    coastKd(
      lat,
      lon,
      all((n) => (n === at + 1 ? 40 : 150)),
    ),
  ).toBeCloseTo(kdOfByte(150), 6);
  expect(
    coastKd(
      lat,
      lon,
      all((n) => (n === at ? 200 : 50)),
    ),
  ).toBeCloseTo(kdOfByte(50), 6);
});

test("inMediterranean: its shores, not the Atlantic's, the Black Sea's, the Channel's", () => {
  const D = Math.PI / 180;
  for (const [a, o] of [
    [43.1, 5.8],
    [36.7, -4.4],
    [31.3, 30],
    [35.2, 33.5],
    [45.4, 12.4],
  ] as const)
    expect(inMediterranean(a * D, o * D)).toBe(true);
  for (const [a, o] of [
    [43.5, -1.6],
    [36.5, -6.3],
    [41.2, 29.1],
    [49.7, 0.2],
    [27.2, 34],
  ] as const)
    expect(inMediterranean(a * D, o * D)).toBe(false);
});

test("beachAlbedo: the sand found again under its light; a lawn is not taken for one", () => {
  const sun: Vec3 = [4, 3.6, 3],
    sky: Vec3 = [0.3, 0.4, 0.6],
    lit = (a: Vec3) => a.map((c, i) => (c * (sun[i]! * 0.6 + sky[i]!)) / Math.PI) as Vec3;
  const sand: Vec3 = [0.42, 0.35, 0.26];
  beachAlbedo(lit(sand), sky, 0.6, sun).forEach((c, i) => expect(c).toBeCloseTo(sand[i]!, 6));
  const [r, g] = beachAlbedo(lit([0.05, 0.2, 0.03]), sky, 0.6, sun);
  expect(g).toBeLessThan(1.15 * r);
});

test("splitEncoder: what is encoded before the cut is submitted before the guest's, the rest after, in one encoder's hands", () => {
  const log: string[] = [];
  let n = 0;
  const dev = {
    createCommandEncoder: () => {
      const id = ++n;
      return { clearBuffer: () => log.push(`clear ${id}`), finish: () => (log.push(`finish ${id}`), id) };
    },
    queue: { submit: (b: unknown[]) => log.push(`submit ${b.join()}`) },
  } as unknown as Pick<GPUDevice, "createCommandEncoder" | "queue">;
  const s = splitEncoder(dev);
  s.encoder.clearBuffer({} as GPUBuffer);
  s.split();
  log.push("guest");
  s.encoder.clearBuffer({} as GPUBuffer);
  s.encoder.finish();
  expect(log).toEqual(["clear 1", "finish 1", "submit 1", "guest", "clear 2", "finish 2"]);
});

test("pickedSea: the player's own swell on the weather's wind waves; a flat calm takes those too; auto changes nothing", () => {
  const sea = windSea(8, 1);
  expect(pickedSea(sea, "auto", 270)).toBe(sea);
  const rough = pickedSea(sea, "rough", 270);
  expect(rough.wind).toEqual(sea.wind);
  expect(rough.swell.hs).toBe(3);
  // (from the west: it goes east)
  expect(rough.swell.to).toBeCloseTo(Math.PI / 2, 6);
  const calm = pickedSea(sea, "calm", 0);
  expect(Math.hypot(calm.wind.hs, calm.swell.hs)).toBeLessThan(0.06);
});

test("swellJumped: the player's other sea at once; the weather's drift waits", () => {
  const with_ = (height: number, towards: [number, number] = [1, 0]) => ({ ...CALM, swell: [{ height, period: 10, towards }] });
  expect(swellJumped(with_(1.5), with_(3))).toBe(true);
  expect(swellJumped({ ...CALM, swell: [] }, with_(0.6))).toBe(true);
  expect(swellJumped(with_(1.5), with_(1.5, [0, 1]))).toBe(true);
  expect(swellJumped(with_(1.5), with_(1.9))).toBe(false);
});

test("the tide jumps: the game's own sea at once, never the water of the other shore; a small one, the water rises on its own coast", async () => {
  shore.at = 0;
  const { L, water, finish } = layer();
  const rises: number[] = [];
  Object.assign(water, { rise: (m: number) => rises.push(m) });
  let t = run(L, 30, 2, 1000, 400);
  await finish();
  t = run(L, 30, 2, t, 10);
  expect(L.covers).toBe(700);
  const was = L.coast;
  // (a hand's width: the same coast)
  setSeaTide(0.3);
  t = run(L, 30, 2.3, t, 10, { tide: 0.3 });
  expect(L.covers).toBe(700);
  expect(L.coast).toBe(was);
  // (metres: asked before the frame's update already, it covers nothing — black, 29 Dec 2026)
  setSeaTide(-5);
  expect(L.covers).toBe(0);
  t = run(L, 30, -3, t, 400, { tide: -5 });
  expect(L.state).toBe("another tide");
  expect(L.covers).toBe(0);
  expect(L.coast!.level).toBe(-5);
  await finish();
  t = run(L, 30, -3, t, 10, { tide: -5 });
  expect(L.state).toBe("drawn");
  expect(L.covers).toBe(700);
  setSeaTide(0);
});

test("the level its coast is read at: kept while the water can rise to the tide", () => {
  expect(coastLevel(0.12, null)).toBe(0);
  expect(coastLevel(-0.15, 0)).toBe(-0.5);
  expect(coastLevel(-0.03, 0)).toBe(0);
  expect(coastLevel(0.6, 0)).toBe(0);
  expect(coastLevel(0.7, 0)).toBe(0.5);
  for (let tide = -6; tide <= 6; tide += 0.05) expect(Math.abs(tide - coastLevel(tide, null))).toBeLessThan(0.55);
});

// (Sam's near sea under a grey sky, 29 Dec 2026: the water black in the rain, a storm's match kept after the storm)
test("the sky it mirrors is made anew when it has changed, not by the clock alone", () => {
  const sun: Vec3 = [0, Math.sin(0.6), Math.cos(0.6)],
    was = { light: [0.2, 0.2, 0.25] as Vec3, sun, at: 1000 };
  expect(skyStale(null, was.light, sun, 0)).toBe(true);
  expect(skyStale(was, [0.202, 0.199, 0.252], sun, 9000)).toBe(false);
  expect(skyStale(was, [0.22, 0.2, 0.25], sun, 2500)).toBe(true);
  expect(skyStale(was, was.light, [0, Math.sin(0.612), Math.cos(0.612)], 2500)).toBe(true);
  expect(skyStale(was, was.light, [0, Math.sin(0.602), Math.cos(0.602)], 2500)).toBe(false);
  expect(skyStale(was, was.light, sun, 32_000)).toBe(true);
  // (night to dawn: a dark sky's own changes count, whatever their size)
  expect(skyStale({ ...was, light: [1e-5, 1e-5, 1e-5] }, [2e-5, 1e-5, 1e-5], sun, 2500)).toBe(true);
});

describe("the sky it mirrors matched to the one that is seen", () => {
  test("a first reading goes there at once, the next ones a share of the way, and it stays where it is right", () => {
    expect(matchSky(1, 1, 0.1, 1)).toBeCloseTo(0.1, 9);
    expect(matchSky(0.1, 0.1, 1, 0.6)).toBeCloseTo(0.1, 9);
    const half = matchSky(0.1, 0.1, 4, 0.6);
    expect(half).toBeGreaterThan(0.1);
    expect(half).toBeLessThan(0.4);
  });
  test("readings that come late do not make it swing: they count from the sky they saw", () => {
    let now = 1;
    for (let k = 0; k < 12; k++) now = matchSky(now, 1, 0.2, 0.6); // (the same old sky read twelve times)
    expect(now).toBeCloseTo(0.2, 3);
  });
  test("from a storm back to a fair day; nothing without a reading; never dark for good", () => {
    let now = 0.015;
    for (let k = 0; k < 12; k++) now = matchSky(now, now, 1 / now, 0.6);
    expect(now).toBeCloseTo(1, 2);
    expect(matchSky(0.3, 0.3, 0, 1)).toBe(0.3);
    expect(matchSky(0.3, 0.3, Number.NaN, 1)).toBe(0.3);
    expect(matchSky(0.02, 0.02, 1e-6, 1)).toBe(0.015);
  });
});

test("the water's image: a share of the game's, whole at 100 %, never larger, never nothing", () => {
  expect([0.6, 0.75, 1].map((k) => nearSize(1200, 675, k))).toEqual([
    [720, 405],
    [900, 506],
    [1200, 675],
  ]);
  for (const k of [-1, 0, 0.01, 2, Number.NaN, Number.POSITIVE_INFINITY])
    for (const [w, h] of [
      [8, 8],
      [1200, 675],
    ] as const) {
      const [a, b] = nearSize(w, h, k);
      expect(a > 0 && a <= w && b > 0 && b <= h).toBe(true);
    }
});

test("a craft sliding at 60 m/s takes the water along at 2 m/s, not at the 6 m/s of a ship's displacement", async () => {
  const { waterMovers } = await import("../vendor/overclock/src/water/movers.js" as string);
  const slid = (told: boolean) => {
    const M = waterMovers({ at: () => ({ level: 0, depth: 20, flow: [0, 0] }), push() {}, toss() {} });
    const f = { position: { x: 0, y: 0.5, z: 0 }, yaw: 0.6, ...(told ? { velocity: glided(60, 0.6) } : {}) };
    M.follow(f, { size: [14, 2, 8], solid: 0.25 });
    let b: { vx: number; vz: number }[] = [];
    for (let i = 0; i < 40; i++) {
      f.position.x += (60 / 30) * Math.cos(f.yaw);
      f.position.z += (60 / 30) * Math.sin(f.yaw);
      b = M.update(i / 30, 1 / 30);
    }
    return Math.hypot(b[0]!.vx, b[0]!.vz);
  };
  expect(slid(true)).toBeCloseTo(2, 2);
  // (the witness: left to the library, the wall of water)
  expect(slid(false)).toBeCloseTo(6, 1);
  expect(Math.hypot(...Object.values(glided(3, 1)))).toBeCloseTo(1, 6);
});
