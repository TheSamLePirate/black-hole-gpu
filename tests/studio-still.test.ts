// Render › image near the ground (2 Jan 2027): one image of the scene as it stands, made by the Studio with the game's own drawing.
// On the real Studio, its page simulated: nothing steps, the world's data are waited for once, the pause holds, the image stays shown
// until it is let go, and the player's settings come back — a stop included.

import { afterAll, beforeAll, expect, test } from "bun:test";
import { meanSrgb } from "../src/studio/accumulate";
import { Studio, type StudioDeps } from "../src/studio/studio";
import { STILL_GAME_TOP_KM, stillByGame, stillImages } from "../src/studio/tiers";

const G = globalThis as unknown as Record<string, unknown>;
const was = { OffscreenCanvas: G.OffscreenCanvas, ImageData: G.ImageData, document: G.document };
beforeAll(() => {
  G.OffscreenCanvas = class {
    constructor(
      public width: number,
      public height: number,
    ) {}
    getContext = () => ({ putImageData() {}, drawImage() {} });
  };
  G.ImageData = class {};
  G.document = { body: { classList: { toggle() {}, remove() {} } } };
});
afterAll(() => {
  for (const [k, v] of Object.entries(was))
    if (v === undefined) delete G[k];
    else G[k] = v;
});

/** a page: its frames drawn at once; the data never in (`ready` false) or in */
function page(ready: boolean) {
  const seen = { stepped: 0, asked: 0, added: 0, frames: [] as unknown[] };
  const settings = { subsampling: 3, motionBlur: 1, fov: 9 } as Record<string, unknown>;
  const renderer = {
    completedFrames: 0,
    gpuOutOfMemory: 0,
    rasterInView: true,
    exportWords: "words",
    rasterMaxPixels: 0,
    maxRender: { dimension: 16384, pixels: 2 ** 28 },
    size: { width: 3200, height: 1800 },
    earthScenery: { focus: null, paused: false, nextRadius: () => 1 },
    frameCompleteness: () => ({ complete: true, compiling: [], standIns: [] }),
    studioAccumulate: async (_s: unknown, size: unknown, first: boolean) => {
      seen.added = first ? 1 : seen.added + 1;
      return size;
    },
    studioAccumulated: async () => ({ data: new Uint8Array(16), width: 2, height: 2, n: seen.added }),
    studioAccumulateEnd() {},
    stillClock: null as "page" | number | null,
    holdStill: () => void (renderer.stillClock = 7),
  };
  const clock = {
    start() {},
    stop() {},
    converge: () => renderer.completedFrames++,
    frame: () => {
      seen.stepped++;
      return { before: renderer.completedFrames++ };
    },
  };
  const studio = new Studio({
    ...{ renderer, clock, settings: () => settings, hud: () => null, inCockpit: () => false },
    readiness: async () => {
      seen.asked++;
      await tick(1);
      return { ready, why: ready ? [] : ["tiles 1 pending"] };
    },
    frame: (f: unknown) => seen.frames.push(f),
  } as unknown as StudioDeps);
  return { studio, seen, settings, renderer };
}
const JOB = {
  width: 1600,
  height: 900,
  ratio: 2,
  fps: 24,
  frames: 1,
  shutter: 0,
  encode: false,
  sound: false,
  hud: "off",
  wait: "all",
} as const;
const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("an image: its sub-images of the scene as it stands, shown until let go, then the player's settings back", async () => {
  const { studio, seen, settings, renderer } = page(true);
  const before = { ...settings };
  const told: number[] = [];
  const clocks: unknown[] = [];
  let letGo = () => {};
  let shown = false;
  const end = studio.render({
    ...JOB,
    subframes: 8,
    still: {
      progress: (p) => {
        told.push(p.done);
        clocks.push(renderer.stillClock);
      },
      held: async () => {
        shown = true;
        await new Promise<void>((r) => (letGo = r));
      },
    },
  });
  for (let i = 0; i < 200 && !shown; i++) await tick(5);
  expect(shown).toBe(true);
  expect(seen).toMatchObject({ stepped: 0, added: 8 });
  expect(told.at(-1)).toBe(8);
  // (the page's clock while its data come in, held from its first sub-image to the last)
  expect(clocks.slice(0, -8).every((c) => c === "page")).toBe(true);
  expect(clocks.slice(-8)).toEqual(Array(8).fill(7));
  expect(studio.active).toBe(true);
  expect(seen.frames).toMatchObject([{ still: true }]);
  letGo();
  expect(await end).toMatchObject({ error: null, frames: 1, stopped: false });
  expect(settings).toEqual(before);
  expect(seen.frames.at(-1)).toBeNull();
  expect(renderer.exportWords).toBe("words");
  expect(renderer.stillClock).toBeNull();
  expect(studio.active).toBe(false);
});

test("data that never come are waited for once, not at each sub-image", async () => {
  const { studio, seen } = page(false);
  const t0 = performance.now();
  let missing: readonly string[] = [];
  const still = { progress() {}, stallS: 0.3, held: async (_: unknown, m: readonly string[]) => void (missing = m) };
  const res = await studio.render({ ...JOB, subframes: 8, still });
  expect(res.error).toBeNull();
  expect(missing).toEqual(["tiles 1 pending"]);
  expect(seen.added).toBe(8);
  // (waited for at every one: 2.4 s)
  expect(performance.now() - t0).toBeLessThan(1500);
});

test("an image waits for the sea round the eye too; a film does not", async () => {
  for (const still of [true, false]) {
    const { studio, seen } = page(true);
    let made = false;
    setTimeout(() => (made = true), 250);
    (studio as unknown as { d: StudioDeps }).d.awaited = () => (made ? null : "near sea: making the water");
    let at: boolean | null = null;
    const progress = (p: { done: number }) => {
      if (p.done === 1) at ??= made;
    };
    const res = await studio.render({ ...JOB, subframes: 4, ...(still ? { still: { progress, held: async () => {} } } : {}) });
    expect(res.error).toBeNull();
    expect(seen.added).toBe(4);
    if (still) expect(at as boolean | null).toBe(true);
    else expect(made).toBe(false);
  }
});

test("data that keep coming in are waited for past the stall, and told as none missing", async () => {
  const { studio } = page(false);
  let left = 40;
  (studio as unknown as { d: StudioDeps }).d.readiness = async () => {
    await tick(20);
    left--;
    return { ready: left <= 0, why: left > 0 ? [`tiles ${left} pending`] : [] };
  };
  let missing: readonly string[] | null = null;
  const still = { progress() {}, stallS: 0.3, held: async (_: unknown, m: readonly string[]) => void (missing = m) };
  await studio.render({ ...JOB, subframes: 4, still });
  expect(left).toBeLessThanOrEqual(0);
  expect(missing as unknown).toEqual([]);
});

test("the pause holds between two sub-images; a stop under a pause ends it, no image shown", async () => {
  const { studio, seen } = page(true);
  let shown = false;
  const end = studio.render({
    ...JOB,
    subframes: 8,
    still: {
      progress: (p) => p.done === 3 && studio.pause(true),
      held: async () => {
        shown = true;
      },
    },
  });
  await tick(300);
  expect(seen.added).toBe(3);
  studio.stop();
  expect(await end).toMatchObject({ stopped: true, error: null });
  expect(shown).toBe(false);
  expect(studio.active).toBe(false);
});

test("the game's drawing near the ground and on other worlds; the tracer's from higher and where no raster draws", () => {
  const v = { raster: true, earth: true, altKm: 1 };
  expect(stillByGame(v)).toBe(true);
  expect(stillByGame({ ...v, altKm: STILL_GAME_TOP_KM - 0.1 })).toBe(true);
  expect(stillByGame({ ...v, altKm: STILL_GAME_TOP_KM })).toBe(false);
  expect(stillByGame({ ...v, earth: false, altKm: 1e4 })).toBe(true);
  for (const altKm of [1, 90]) expect(stillByGame({ raster: false, earth: true, altKm })).toBe(false);
});

test("the sub-images grow with the samples asked, within the Studio's sixteen", () => {
  expect([16, 64, 256, 512, 1024, 4096].map(stillImages)).toEqual([4, 4, 8, 16, 16, 16]);
});

test("the 16-bit image: the sum's mean, the sRGB curve given back", () => {
  const px = meanSrgb(new Float32Array([0, 2 * 0.214041, 8, 2, 0.002, 0, 0, 1]));
  for (const [i, v] of [0, 0.5, 1, 1, 0.02584, 0, 0, 1].entries()) expect(px[i]!).toBeCloseTo(v, 4);
});
