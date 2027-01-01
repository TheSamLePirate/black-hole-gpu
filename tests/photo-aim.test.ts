import { afterAll, expect, test } from "bun:test";
import { EarthTiles, TILE_REACH } from "../src/system/earth-tiles";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import {
  AIM_SPAN,
  type PhotoAim,
  type PhotoPlace,
  photoPlace,
  samePlace,
  type TileRect,
  tilesSeen,
  wantedLevel,
} from "../src/system/photo-aim";
import { withGpuStubs } from "./lib/gpu-stubs";

// The ground's fine photographs under a narrow field (src/system/photo-aim.ts, earth-tiles.ts): two windows more where the image looks. Before
// (1 Jan 2027) every fine level stood round the camera: at 10 km a point of photograph covered 3 to 6 pixels.
const D = Math.PI / 180,
  TAU = 2 * Math.PI;
const EYE = { lat: 43.751, lon: -110.62 }; // (the Tetons from the plain: the USGS's photographs, z 16 at most)
/** the ground seen round a place, `n` × `n` places over `km`, its distance from the eye as it is */
const seen = (lat: number, lon: number, km: number, n = 12) =>
  Array.from({ length: n * n }, (_, k) => {
    const la = lat + (((k % n) / (n - 1) - 0.5) * km) / 111.2,
      lo = lon + ((Math.floor(k / n) / (n - 1) - 0.5) * km) / (111.2 * Math.cos(lat * D));
    const far = Math.hypot((la - EYE.lat) * 111_200, (lo - EYE.lon) * 111_200 * Math.cos(lat * D));
    return { lat: la * D, lon: lo * D, far };
  });
const PIX = 2.08e-4; // (10° over 844 rows)
const MOUNTAIN: PhotoAim = { seen: seen(43.74, -110.76, 3), all: 216 };
const none = () => null;
const tile = (lat: number, lon: number, z: number) => ({
  x: (lon / 360 + 0.5) * 2 ** z,
  y: (0.5 - Math.asinh(Math.tan(lat * D)) / TAU) * 2 ** z,
});
const round = (lat: number, lon: number, z: number, span = 4): TileRect => {
  const c = tile(lat, lon, z),
    x0 = Math.round(c.x) - span / 2,
    y0 = Math.round(c.y) - span / 2;
  return { x0, y0, x1: x0 + span, y1: y0 + span };
};
const holds = (w: TileRect, lat: number, lon: number, z: number) => {
  const c = tile(lat, lon, z);
  return c.x > w.x0 && c.x < w.x1 && c.y > w.y0 && c.y < w.y1;
};

test("the two windows stand where the image looks: the level a pixel is worth, as far as the source goes, the coarser round it", () => {
  const p = photoPlace(MOUNTAIN, PIX, null, none, () => 18)!;
  expect(p.z).toBe(wantedLevel({ lat: 43.74 * D, lon: 0, far: 11_300 }, PIX));
  // (a texel a pixel or finer there — the promise: 1.5 pixels at most)
  expect((TAU * 6378137 * Math.cos(43.74 * D)) / (256 * 2 ** p.z) / (11_300 * PIX)).toBeLessThan(1.01);
  expect(holds(p.fine, 43.74, -110.76, p.z)).toBe(true);
  expect(holds(p.wide!, 43.74, -110.76, p.z - 1)).toBe(true);
  expect([p.fine.x1 - p.fine.x0, p.wide!.y1 - p.wide!.y0]).toEqual([AIM_SPAN, AIM_SPAN]);
  expect(photoPlace(MOUNTAIN, PIX, null, none, () => 15)).toMatchObject({ z: 15, wide: null });
  // (no photographs there, or too far for any finer than z 14: nothing)
  expect(photoPlace(MOUNTAIN, PIX, null, none, () => 0)).toBeNull();
  expect(photoPlace({ ...MOUNTAIN, seen: MOUNTAIN.seen.map((q) => ({ ...q, far: 2e5 })) }, PIX, null, none, () => 18)).toBeNull();
});

test("what the camera's own windows paint finely already counts for nothing; what they paint coarsely, for what it gains", () => {
  const near: PhotoAim = { seen: seen(EYE.lat, EYE.lon, 0.3).map((p) => ({ ...p, far: 150 })), all: 216 };
  const own = (z: number) => round(EYE.lat, EYE.lon, z);
  expect(photoPlace(near, PIX, null, own, () => 18)).toBeNull();
  // (the same plain in the image's bottom, the mountain over it: they go to the mountain)
  const both = { seen: [...near.seen, ...MOUNTAIN.seen], all: 432 };
  expect(holds(photoPlace(both, PIX, null, own, () => 18)!.fine, 43.74, -110.76, photoPlace(both, PIX, null, own, () => 18)!.z)).toBe(true);
  // (the witness: without the camera's windows counted, they stay at its feet)
  const fooled = photoPlace({ seen: [...near.seen, ...near.seen, ...MOUNTAIN.seen], all: 432 }, PIX, null, none, () => 18)!;
  expect(holds(fooled.fine, EYE.lat, EYE.lon, fooled.z)).toBe(true);
});

test("they stay while they are worth nearly as much; only the tiles the image shows are wanted", () => {
  const p = photoPlace(MOUNTAIN, PIX, null, none, () => 18)!;
  const on = (dLon: number): PhotoAim => ({ seen: seen(43.74, -110.76 + dLon, 3), all: 216 });
  expect(photoPlace(on(0.002), PIX, p, none, () => 18)).toBe(p);
  const away = photoPlace(on(0.2), PIX, p, none, () => 18)!;
  expect(samePlace(away, p)).toBe(false);
  expect(samePlace(null, null)).toBe(true);
  expect(samePlace(p, null)).toBe(false);
  const one = tilesSeen({ seen: [MOUNTAIN.seen[70]!], all: 216 }, p.z, p.fine);
  expect(one.size).toBe(9);
  expect(tilesSeen(MOUNTAIN, p.z, p.fine).size).toBeLessThanOrEqual(AIM_SPAN ** 2);
});

// (the loads counted; `hold`: never answered — else « none there », at once)
let hold = true;
const realFetch = globalThis.fetch;
const asked: { url: string; signal?: AbortSignal | null }[] = [];
globalThis.fetch = ((url: string, init?: RequestInit) => {
  asked.push({ url: String(url), signal: init?.signal });
  return hold ? new Promise(() => {}) : Promise.resolve(new Response(null, { status: 404 }));
}) as unknown as typeof fetch;
const alive: EarthTiles[] = [];
afterAll(() => {
  for (const t of alive) t.dispose();
  globalThis.fetch = realFetch;
});
(globalThis as { GPUTextureUsage?: unknown }).GPUTextureUsage ??= { TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1, RENDER_ATTACHMENT: 16 };
/** a page's tiles on a stub device over the Tetons: its 2048² textures made, what was copied; `refuse`: no room for the next one */
function page() {
  const made: { layers: number; destroyed: boolean }[] = [];
  const log = { copies: 0, refuse: false };
  const device = withGpuStubs({
    createTexture: (d: { size: number[]; label?: string }) => {
      const t = {
        width: d.size[0],
        depthOrArrayLayers: d.size[2],
        layers: d.size[2]!,
        destroyed: false,
        destroy: () => (t.destroyed = true),
      };
      if (d.label === "imagery 2048") made.push(t);
      return t;
    },
    pushErrorScope() {},
    popErrorScope: () => Promise.resolve(log.refuse ? { message: "no room" } : null),
    queue: { writeTexture() {}, onSubmittedWorkDone: () => Promise.resolve() },
  } as unknown as GPUDevice);
  device.createCommandEncoder = () =>
    ({
      copyTextureToTexture: () => log.copies++,
      beginRenderPass: () => ({ setPipeline() {}, setBindGroup() {}, setViewport() {}, setScissorRect() {}, draw() {}, end() {} }),
      finish: () => ({}),
    }) as unknown as GPUCommandEncoder;
  const t = new EarthTiles(device, true);
  alive.push(t);
  t.orthoOn = true;
  t.setReach(TILE_REACH.far);
  t.frame.limit = Number.POSITIVE_INFINITY;
  const c = geodeticToCart(1, WGS84_F, EYE.lat * D, EYE.lon * D, 2100 / WGS84_A);
  const frame = (aim?: PhotoAim | null) => {
    if (aim !== undefined) t.photoAim = aim && { ...aim };
    t.update(c, PIX, [0, 0, 0], [0, 0, 0], 20);
    t.publish(Number.POSITIVE_INFINITY);
  };
  const turn = async () => void (await Bun.sleep(0));
  const inside = t as unknown as { zoomOver(): void; place: PhotoPlace | null; zoomed: { z: number; want: TileRect | null }[] };
  return { t, made, log, frame, turn, inside };
}

test("without a zoom: no texture, no request, nothing for the tracer", async () => {
  const G = page(),
    was = G.made.length;
  for (let k = 0; k < 20; k++) G.frame(null);
  await G.turn();
  expect(G.made.length).toBe(was);
  expect(G.t.zoomStats).toEqual({ made: 0, freed: 0, loaded: 0, moves: 0, makeMs: 0 });
  expect([G.t.zoomBytes, G.t.zoomParams().finest]).toEqual([0, 0]);
});

test("zoomed in and out ten times: one texture, its old layers carried over, the windows back at once; given back after", async () => {
  const G = page(),
    layers = G.made.at(-1)!.layers;
  for (let k = 0; k < 10; k++) {
    G.frame(MOUNTAIN);
    await G.turn();
    G.frame(MOUNTAIN);
    G.frame(MOUNTAIN);
    expect(G.t.zoomParams().finest).toBe(16);
    G.frame(null);
    expect(G.t.zoomParams().finest).toBe(0);
  }
  expect(G.t.zoomStats).toMatchObject({ made: 1, freed: 0, moves: 1 });
  expect(G.made.at(-1)!.layers).toBe(layers + 2);
  expect(G.log.copies).toBe(5);
  G.inside.zoomOver();
  await G.turn();
  expect(G.made.at(-1)!.layers).toBe(layers);
  expect(G.made.filter((m) => !m.destroyed).length).toBe(1);
  expect([G.t.zoomBytes, G.t.zoomStats.freed]).toEqual([0, 1]);
});

test("the windows move when two readings agree; the loads of the place left are given up; at most 128 asked for, the image's", async () => {
  const G = page();
  // (the camera's own photographs first, all in: the loads' places free for the zoom's)
  hold = false;
  for (let k = 0; k < 40 && (k < 2 || G.t.orthoPending); k++) {
    G.frame(null);
    await G.turn();
  }
  hold = true;
  expect(G.t.orthoPending).toBe(0);
  G.frame(MOUNTAIN);
  await G.turn();
  G.frame(MOUNTAIN);
  G.frame(MOUNTAIN);
  const z16 = () => asked.filter((a) => /\/1[56]\//.test(a.url));
  const first = { ...G.inside.place!.fine };
  for (const k of [1, 2, 3, 4, -1, -2, -3, -4]) G.frame({ seen: seen(43.74 + 0.035 * k, -110.76, 3), all: 216 });
  // (a sweep: no two readings alike, they have not moved)
  expect(G.inside.place!.fine).toEqual(first);
  const there: PhotoAim = { seen: seen(43.84, -110.72, 3), all: 216 };
  const before = z16().length;
  G.frame(there);
  G.frame(there);
  expect(G.inside.place!.fine).not.toEqual(first);
  await Bun.sleep(260);
  G.frame(there);
  expect(G.t.dropped.ortho).toBeGreaterThan(0);
  expect(asked.some((a) => a.signal?.aborted)).toBe(true);
  expect(z16().length - before).toBeLessThanOrEqual(128);
});

test("no room on the device: drawn as before, not asked for again; another world: nothing left of them", async () => {
  const G = page();
  G.log.refuse = true;
  const was = G.t.imagery2k;
  for (let k = 0; k < 4; k++) {
    G.frame(MOUNTAIN);
    await G.turn();
  }
  expect(G.t.imagery2k).toBe(was);
  expect([G.t.zoomBytes, G.t.zoomParams().finest]).toEqual([0, 0]);

  const W = page();
  W.frame(MOUNTAIN);
  await W.turn();
  W.frame(MOUNTAIN);
  W.frame(MOUNTAIN);
  W.t.clear();
  expect([W.t.photoAim, W.t.zoomParams().finest, W.inside.zoomed.map((O) => O.want)]).toEqual([null, 0, [null, null]]);
});
