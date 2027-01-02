import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { Vec3 } from "../src/physics";
import { ourGroundPose } from "../src/game/place";
import { parseSave, type GameSave } from "../src/game/save";
import { runwayGrade, setWorldRunways } from "../src/game/sites";
import { defaultSettings, pickSettings } from "../src/settings";
import { EarthTiles, markFine, TILE, TILE_REACH, Z1, ZG1 } from "../src/system/earth-tiles";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { bodyFixedOf, groundRelief, heightOverGround, setGroundHeights } from "../src/system/our-surface";
import type { PhotoAim } from "../src/system/photo-aim";
import { earthHeightSampler } from "../src/terrain";
import { fieldsNear, loadTile } from "../src/world/runways";
import { REMEASURE_M, worldRunwaysNow, worldRunwaysUpdate } from "../src/world/runways3d";
import { withGpuStubs } from "./lib/gpu-stubs";
import { published } from "./lib/published-tiles";

// What a zoom may not change (docs/FICHE-ZOOM-RELIEF-FIN-2027-01-02.md §4), proved before any finer relief is drawn under it: the ground
// the crafts touch, the runways' levels, a landed craft's save, and when a flying craft's own tiles are asked for.
const D = Math.PI / 180;
const PIX = 1.1e-3; // (the player's field over 844 rows)
const ZOOMED = PIX / 16;
const M_PER_DEG = 111_200;
const PEAK = { lat: 45.833, lon: 6.865 };

const realFetch = globalThis.fetch;
const realNow = performance.now;
(globalThis as { GPUTextureUsage?: unknown }).GPUTextureUsage ??= { TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1, RENDER_ATTACHMENT: 16 };
const alive: EarthTiles[] = [];
beforeAll(async () => {
  globalThis.fetch = (async (u: string) => new Response(readFileSync(`assets/${u}`, "utf8"))) as unknown as typeof fetch;
  await loadTile("9_1");
  globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
});
afterAll(() => {
  for (const t of alive) t.dispose();
  globalThis.fetch = realFetch;
  performance.now = realNow;
  setGroundHeights("earth", null);
  setWorldRunways([]);
});

const camAt = (lat: number, lon: number, h: number): Vec3 => geodeticToCart(1, WGS84_F, lat * D, lon * D, h / WGS84_A);
const dir = (lat: number, lon: number): Vec3 => [
  Math.cos(lat * D) * Math.cos(lon * D),
  Math.cos(lat * D) * Math.sin(lon * D),
  Math.sin(lat * D),
];
/** a mountain's ground; each level its own (+ its number in metres): which one a height comes from is read in it */
let perLevel = 1;
/** the survey's edge, a z 17 tile (none: all of it) */
let border = 2 ** Z1;
/** (0: a smooth ground, an airfield's) */
let rough = 1;
const northSouth = (lat: number) => 900 + 300 * Math.sin(lat * (rough ? 700 : 20)) + rough * 8 * Math.sin(lat * 90_000);
const eastWest = (lon: number) => 200 * Math.cos(lon * (rough ? 500 : 20)) + rough * 6 * Math.cos(lon * 70_000);
const made = new Map<string, Float32Array>();
function tileOf(z: number, x: number, y: number) {
  const k = `${z}/${x}/${y}`;
  let h = made.get(k);
  if (!h) made.set(k, (h = makeTile(z, x, y)));
  return h;
}
function makeTile(z: number, x: number, y: number) {
  const n = 2 ** z,
    h = new Float32Array(TILE * TILE);
  const ew = Float64Array.from({ length: TILE }, (_, i) => eastWest(((x + (i + 0.5) / TILE) / n) * 360 - 180));
  for (let j = 0; j < TILE; j++) {
    const ns = northSouth(Math.atan(Math.sinh((0.5 - (y + (j + 0.5) / TILE) / n) * 2 * Math.PI)) / D) + z * perLevel;
    for (let i = 0; i < TILE; i++) h[j * TILE + i] = ns + ew[i]!;
  }
  // (a national survey past z 14, as far east as `border`; the global data, 4 m higher, under it and past it: joined — tile-seams.ts)
  const survey = z > ZG1 && x + 0.5 < border / 2 ** (Z1 - z);
  if (border < 2 ** Z1 && !survey) for (let i = 0; i < h.length; i++) h[i]! += 4;
  markFine(h, survey);
  return h;
}
/** the ground seen round a place, by an eye */
const aimAt = (lat: number, lon: number, eye: { lat: number; lon: number }): PhotoAim => ({
  seen: Array.from({ length: 144 }, (_, k) => {
    const la = lat + ((k % 12) / 11 - 0.5) * 0.02,
      lo = lon + (Math.floor(k / 12) / 11 - 0.5) * 0.03;
    const far = Math.hypot((la - eye.lat) * M_PER_DEG, (lo - eye.lon) * M_PER_DEG * Math.cos(lat * D));
    return { lat: la * D, lon: lo * D, far };
  }),
  all: 216,
});

interface Craft {
  lat: number;
  lon: number;
  agl: number;
}
interface View {
  lat: number;
  lon: number;
  /** the eye over its ground [m] */
  agl: number;
  pix: number;
  aim: { lat: number; lon: number } | null;
}
type Asked = { at: number; key: string; craft: boolean };
type Inside = {
  load(L: { z: number; n: number }, x: number, y: number, ahead?: boolean): Promise<void>;
  keyOf(L: unknown, x: number, y: number): string;
  inflight: Map<string, AbortController>;
  anchorTiles: Map<string, unknown>;
  orthoInflight: Map<string, unknown>;
};
/** the page's Earth tiles, each arriving `late` images after it was asked; the photographs never answered */
function page(late: number) {
  const device = withGpuStubs({
    createTexture: (d: { size: number[] }) => ({ width: d.size[0], depthOrArrayLayers: d.size[2], size: d.size, destroy() {} }),
    pushErrorScope() {},
    popErrorScope: () => Promise.resolve(null),
    queue: { writeTexture() {}, onSubmittedWorkDone: () => Promise.resolve() },
  } as unknown as GPUDevice);
  device.createCommandEncoder = () =>
    ({
      copyTextureToTexture() {},
      beginRenderPass: () => ({ setPipeline() {}, setBindGroup() {}, setViewport() {}, setScissorRect() {}, draw() {}, end() {} }),
      finish: () => ({}),
    }) as unknown as GPUCommandEncoder;
  const t = published(new EarthTiles(device, true));
  alive.push(t);
  t.orthoOn = true;
  t.setReach(TILE_REACH.far);
  const inside = t as unknown as Inside;
  const asked: Asked[] = [];
  const due: { at: number; z: number; x: number; y: number; key: string; ctl: AbortController }[] = [];
  let image = 0;
  inside.load = async (L, x, y, ahead = false) => {
    const key = inside.keyOf(L, x, y),
      ctl = new AbortController();
    inside.inflight.set(key, ctl);
    asked.push({ at: image, key, craft: ahead });
    due.push({ at: image + late, z: L.z, x, y, key, ctl });
  };
  const arrive = () => {
    for (let k = due.length - 1; k >= 0; k--) {
      const d = due[k]!;
      if (d.at > image) continue;
      due.splice(k, 1);
      if (inside.inflight.get(d.key) !== d.ctl) continue;
      inside.inflight.delete(d.key);
      t.put(d.z, d.x, d.y, tileOf(d.z, d.x, d.y));
    }
  };
  const frame = (craft: Craft | null, v: View) => {
    image++;
    arrive();
    const ground = northSouth(v.lat) + eastWest(v.lon);
    const c = camAt(v.lat, v.lon, ground + v.agl);
    const to = v.aim && camAt(v.aim.lat, v.aim.lon, ground);
    const far = to ? Math.hypot(...to.map((x, i) => x - c[i]!)) : 1;
    const gaze = (to ? to.map((x, i) => ((x - c[i]!) / far) * Math.min(far, 6000 / WGS84_A)) : [0, 0, 0]) as Vec3;
    // (the renderer's order: the crafts' ground first)
    t.setAnchors(
      craft
        ? [{ c: camAt(craft.lat, craft.lon, northSouth(craft.lat) + eastWest(craft.lon) + craft.agl), agl: craft.agl, id: "ship" }]
        : [],
    );
    t.photoAim = v.aim && v.pix < PIX ? aimAt(v.aim.lat, v.aim.lon, v) : null;
    t.update(c, v.pix, [0, 0, 0], gaze, v.agl);
  };
  /** images until nothing is on its way */
  const settle = async (craft: Craft | null, v: View, most = 400) => {
    for (let k = 0; k < most; k++) {
      frame(craft, v);
      if (k % 8 === 0) await Bun.sleep(0);
      if (k > 3 && !inside.inflight.size) return k;
    }
    return most;
  };
  return { t, inside, asked, frame, settle, now: () => image };
}

const WHERE: ((c: Craft) => { lat: number; lon: number; agl: number })[] = [
  (c) => ({ lat: c.lat - 0.0006, lon: c.lon, agl: 40 }),
  (c) => ({ lat: c.lat - 0.018, lon: c.lon, agl: 300 }),
  (c) => ({ lat: c.lat, lon: c.lon, agl: 4000 }),
];
/** the same eye: the player's field, zoomed on a peak, zoomed on the craft, the player's field again looking elsewhere */
const views = (at: { lat: number; lon: number; agl: number }, c: { lat: number; lon: number }): View[] => [
  { ...at, pix: PIX, aim: null },
  { ...at, pix: ZOOMED, aim: PEAK },
  { ...at, pix: ZOOMED, aim: { lat: c.lat, lon: c.lon } },
  { ...at, pix: PIX, aim: { lat: c.lat + 0.1, lon: c.lon - 0.1 } },
];

test("the ground a craft touches is the same in a hundred places, zoomed or not, looked at or not", async () => {
  const G = page(0);
  let most = 0,
    drawn = 0;
  for (let k = 0; k < 100; k++) {
    const c = { lat: 45.9 + (k % 10) * 0.0037, lon: 6.1 + Math.floor(k / 10) * 0.0053, agl: 3 };
    const q = dir(c.lat, c.lon);
    const hs: number[] = [],
      ds: number[] = [];
    for (const v of views(WHERE[k % 3]!(c), c)) {
      expect(await G.settle(c, v)).toBeLessThan(400);
      const g = G.t.groundAt(q, 0.05);
      expect([k, g.z, g.rem]).toEqual([k, Z1, 0]);
      hs.push(g.h);
      ds.push(G.t.heightAt(q, 0.05).h);
    }
    most = Math.max(most, Math.max(...hs) - Math.min(...hs));
    if (Math.max(...ds) - Math.min(...ds) > 0.5) drawn++;
  }
  // (the same texels read from the window's corner or from the tile's: the last digits of a double, some nanometres)
  expect(most).toBeLessThan(1e-7);
  // (the witness: the ground drawn there does change with the view — what the contact would do if it read it)
  expect(drawn).toBeGreaterThan(20);
}, 60_000);

test("beside a survey's edge too: the ground held under a craft is joined to its neighbour as the drawn one is", async () => {
  border = Math.floor((6.16 / 360 + 0.5) * 2 ** Z1);
  made.clear();
  try {
    let lifted = 0;
    for (const texels of [2, 20, 40, 90]) {
      const c = { lat: 45.9123, lon: ((border - texels / TILE) / 2 ** Z1 - 0.5) * 360, agl: 3 };
      const q = dir(c.lat, c.lon);
      const hs: number[] = [];
      for (const where of WHERE) {
        // (another visit: nothing held from before)
        const G = page(0);
        for (const v of views(where(c), c)) {
          await G.settle(c, v);
          hs.push(G.t.groundAt(q, 0.05).h);
        }
      }
      expect([texels, Math.max(...hs) - Math.min(...hs) < 1e-6]).toEqual([texels, true]);
      lifted = Math.max(lifted, hs[0]! - (northSouth(c.lat) + eastWest(c.lon) + Z1));
    }
    // (the witness: the join is there, 4 m at the edge)
    expect(lifted).toBeGreaterThan(3);
  } finally {
    border = 2 ** Z1;
    made.clear();
  }
}, 60_000);

const sampler = (t: EarthTiles) => earthHeightSampler(new Int16Array(64 * 32), 64, 32, (q, foot) => t.groundAt(q, foot), runwayGrade);

test("ten runways keep their level, zoomed or not, looked at or not, near and from above", async () => {
  // (the level one relief's tiles give a strip against another's, z 13 to z 17: 0.3 m at most for 64 of 67 French strips read on the disk's
  // tiles, 2 Jan 2027 — 1.0 m at Megève. Taken at 0.05 m a level; 1 m a level: the witness)
  const spread = async (step: number) => {
    perLevel = step;
    made.clear();
    const G = page(0);
    setGroundHeights("earth", sampler(G.t));
    const fields = fieldsNear(
      46.5,
      6.8,
      120_000,
      (f) => f.kind !== "heliport" && f.runways.some((w) => w.len > 600 && w.surface !== "water"),
    );
    let most = 0;
    for (const [i, f] of fields.slice(0, 10).entries()) {
      const at = { lat: f.lat, lon: f.lon + 0.01, agl: i % 2 ? 300 : 4000 };
      const levels: number[] = [];
      for (const v of views(at, f)) {
        await G.settle(null, v);
        // (away, then back: measured anew)
        worldRunwaysUpdate(0, 0, 1e6, true);
        worldRunwaysUpdate(at.lat, at.lon, 2e6, true);
        levels.push(worldRunwaysNow().find((r) => r.world!.field === (f.icao || f.ident))!.elev);
      }
      most = Math.max(most, Math.max(...levels) - Math.min(...levels));
    }
    return most;
  };
  try {
    rough = 0;
    // (under what moves a strip: runways3d.ts REMEASURE_M)
    expect(await spread(0.05)).toBeLessThan(REMEASURE_M);
    expect(await spread(1)).toBeGreaterThan(1);
  } finally {
    rough = 1;
    perLevel = 1;
    made.clear();
  }
}, 60_000);

test("a craft landed on a slope, saved and loaded under a zoom: on its ground", async () => {
  const c = { lat: 45.9513, lon: 6.1437, agl: 0 };
  const at = WHERE[1]!(c);
  const G = page(0);
  setGroundHeights("earth", sampler(G.t));
  await G.settle(c, { ...at, pix: PIX, aim: null });
  const pose = ourGroundPose("earth", c.lat, c.lon, 0);
  const save: GameSave = {
    v: 2,
    name: "slope",
    savedAt: 1,
    summary: "",
    scene: "game:artemis",
    settings: pickSettings(defaultSettings(), "carried", "scene"),
    time: 0,
    ship: {
      piloting: true,
      sas: true,
      hold: "off",
      auto: "none",
      throttle: 0,
      precision: false,
      speedMode: "surface",
      landed: pose.landed!,
      spent: 0,
      properTime: 0,
    },
    plan: null,
  } as unknown as GameSave;
  const stands = heightOverGround("earth", pose.landed!.q);
  // (the witness: a slope of 20 %, where a ground a level coarser would show)
  const slope =
    Math.abs(groundRelief("earth", bodyFixedOf("earth", c.lat + 1e-4, c.lon, 0)) - groundRelief("earth", pose.landed!.q)) / 11.1;
  expect(slope).toBeGreaterThan(0.1);
  for (const v of views(at, c)) {
    await G.settle(c, v);
    const back = parseSave(JSON.stringify(save)).ship.landed!;
    expect(back.q).toEqual(pose.landed!.q);
    // (another visit: nothing held from before)
    const N = page(0);
    setGroundHeights("earth", sampler(N.t));
    await N.settle(c, v);
    expect(Math.abs(heightOverGround("earth", back.q) - stands)).toBeLessThan(0.002);
    setGroundHeights("earth", sampler(G.t));
  }
}, 60_000);

/** a craft at 250 m/s for seven seconds, its tiles `late` images on their way: the images its contact's level was not under it, and when each of
 *  its tiles was asked for. `hog`: so many loads of something else always on their way in the common queue (the witness) */
async function fly(where: (typeof WHERE)[number], late: number, zoom: boolean, hog = 0) {
  let clock = 1e6;
  performance.now = () => clock;
  try {
    const G = page(late);
    const c = { lat: 45.9, lon: 6.1, agl: 120 };
    const image = async () => {
      clock += 1000 / 60;
      for (let k = 0; k < hog; k++) G.inside.inflight.set(`hog/${k}`, new AbortController());
      G.frame(c, { ...where(c), pix: zoom ? ZOOMED : PIX, aim: PEAK });
      // (the zoom's texture made aside: its windows come)
      if (G.now() < 20) await new Promise((ok) => setImmediate(ok));
    };
    for (let k = 0; k < 150; k++) await image();
    const from = G.now(),
      tiles = new Map<string, number>();
    let missing = 0;
    for (let k = 0; k < 400; k++) {
      c.lat += 250 / 60 / M_PER_DEG;
      await image();
      if (G.t.groundAt(dir(c.lat, c.lon), 0.05).z < Z1) missing++;
      const x = Math.floor((c.lon / 360 + 0.5) * 2 ** Z1),
        y = Math.floor((0.5 - Math.asinh(Math.tan(c.lat * D)) / (2 * Math.PI)) * 2 ** Z1);
      const key = `${Z1}/${x}/${y}`;
      if (!tiles.has(key)) tiles.set(key, (G.asked.find((a) => a.key === key)?.at ?? Number.POSITIVE_INFINITY) - from);
    }
    return { missing, tiles, photos: G.inside.orthoInflight.size };
  } finally {
    performance.now = realNow;
  }
}

test("a flying craft's own tiles are asked for no later under a zoom, and are under it as soon", async () => {
  for (const [w, where] of WHERE.entries())
    for (const late of [20, 60]) {
      const plain = await fly(where, late, false),
        zoomed = await fly(where, late, true);
      // (the photographs of the place looked at asked for meanwhile, and never answered: their own queue)
      expect(zoomed.photos).toBeGreaterThan(0);
      expect(plain.tiles.size).toBeGreaterThan(6);
      for (const [key, at] of plain.tiles) expect([w, late, key, zoomed.tiles.get(key)! <= at]).toEqual([w, late, key, true]);
      expect(zoomed.missing).toBeLessThanOrEqual(plain.missing);
      // (a third of a second a tile: never without its ground)
      if (late === 20) expect(zoomed.missing).toBe(0);
    }
  // (the witness: what would happen if the zoom's requests took the common queue's places)
  expect((await fly(WHERE[1]!, 20, true, 12)).missing).toBeGreaterThan(200);
}, 60_000);
