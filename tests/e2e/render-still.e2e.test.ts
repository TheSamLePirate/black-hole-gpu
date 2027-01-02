import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// contract — Render › image, which drawing makes it (2 Jan 2027; docs/FICHE-ZOOM-PHOTO-FILM-2027-01-02.md): where the raster draws the
// view, the Studio with the game's own drawing (the screen's relief, water, bridges, buildings); higher, the offline tracer, as before.
// By the dialog, its buttons clicked:
// 1. the Golden Gate from the water: the image saved is the screen's (their mean difference small, a traced image's is several times
//    that — the witness), at the size asked, nothing traced, the clock still; Stop gives the game back as it was;
//    The same from the photo mode, where a still view is otherwise refined by the tracer;
// 2. a pause holds the images in, Resume goes on, Restart makes it again, a stop before the end leaves nothing;
// 3. 4K: the file at 3840 × 2160, the dialog says at what size it was drawn;
// 4. the same view at 29 and at 31 km, and over the raster's ceiling: the Studio, then the offline tracer (tiers.ts STILL_GAME_TOP_KM).
// Shots in remote-results/render-still/.

const OUT = process.env.RENDER_STILL_OUT ?? "remote-results/render-still";
mkdirSync(OUT, { recursive: true });
let app: App;
const w = 1280;
let h = 720;
afterAll(stopServer);

/** the images offered as files kept in the page, none downloaded */
const KEEP = `(() => { globalThis.__files = []; const make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (b) => { if (b instanceof Blob && /^image/.test(b.type)) __files.push(b); return make(b); };
  HTMLAnchorElement.prototype.click = new Proxy(HTMLAnchorElement.prototype.click, { apply: (f, a, x) => (a.download ? undefined : Reflect.apply(f, a, x)) }); })()`;

const bytes = async (blob: string) => {
  const s = await app.js<string>(`(async () => { const u = new Uint8Array(await (await ${blob}).arrayBuffer()); let s = "";
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); })()`);
  return new Uint8Array(Buffer.from(s, "base64"));
};
type Px = ReturnType<typeof readPng>;
/** the mean difference of two images of one shape [0–255], over a grid of `n` × `n` blocks' means (the sampling differs, not the scene) */
const apart = (a: Px, b: Px, n = 48) => {
  const mean = (p: Px, i: number, j: number, c: number) => {
    let s = 0;
    let k = 0;
    for (let y = Math.floor((j * p.height) / n); y < Math.floor(((j + 1) * p.height) / n); y += 2)
      for (let x = Math.floor((i * p.width) / n); x < Math.floor(((i + 1) * p.width) / n); x += 2, k++)
        s += p.data[(y * p.width + x) * p.channels + c]!;
    return s / k;
  };
  let d = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) d += Math.abs(mean(a, i, j, c) - mean(b, i, j, c));
  return d / (n * n * 3);
};
const view = async (lat: number, lon: number, altM: number, heading: number, pitch: number, fov: number) => {
  // (twice: the first, from a scene's own camera, leaves its roll)
  for (const _ of [1, 2]) {
    await app.js(`(Object.assign(__bh.settings, { earthClouds: 0, weather: "fair", traffic: false, animate: false, dynamicResolution: false }),
      __bh.game.setDate("2026-07-10T20:00:00Z"),
      __bh.viewAt(${lat}, ${lon}, { altM: ${altM} + __bh.sys.geoid(${lat}, ${lon}), heading: ${heading}, pitch: ${pitch}, fov: ${fov} }), 1)`);
    await app.settled();
  }
};
const start = (w: number, h: number) =>
  app.js(`(() => { __files.length = 0; const q = (i) => document.getElementById(i); if (q("render")?.hidden !== false) q("btn-render").click();
    q("r-res").value = "Custom"; q("r-res").onchange(); q("r-w").value = ${w}; q("r-h").value = ${h}; q("r-w").onchange(); q("r-spp").value = "256";
    if (!q("r-autosave").checked) q("r-autosave").click(); q("r-start").click(); return 1; })()`);
const click = (id: string) => app.js(`(document.getElementById("${id}").click(), 1)`);
const at = () =>
  app.js<{ studio: boolean; traced: boolean; offline: boolean; done: boolean; spp: number; files: number; film: number; said: string }>(
    `({ studio: !!__bh.studio.state()?.running, traced: !!__bh.renderer.offlineScene, offline: __bh.renderer.offlineActive,
      done: !!__bh.renderer.offlineState?.done, spp: __bh.renderer.offlineState?.spp ?? 0, files: __files.length,
      film: __bh.studio.state()?.running ? (__bh.studio.state().frames ?? 0) : 0,
      said: document.getElementById("r-status").textContent })`,
  );
const until = async (what: string, ok: (s: Awaited<ReturnType<typeof at>>) => boolean, ms = 60_000) => {
  for (const t0 = Date.now(); ; await Bun.sleep(40)) {
    const s = await at();
    if (ok(s)) return s;
    if (Date.now() - t0 > ms) throw new Error(`${what}: not in ${ms / 1000} s — ${JSON.stringify(s)}`);
  }
};
const game = () =>
  app.js<string>(`JSON.stringify([__bh.sim.time, __bh.settings.fov, __bh.settings.motionBlur, __bh.settings.realtimeSubsampling,
    __bh.renderer.rasterMaxPixels, document.body.className])`);

beforeAll(async () => {
  if (!E2E) return;
  app = await App.boot({
    ...{ width: 1280, height: 720, dpr: 1, hash: `scene=${encodeURIComponent("Earth: Yosemite Valley from Tunnel View")}` },
    ...{ tiles: true, telemetry: false, initScript: KEEP },
  });
  await app.settled();
  // (the page's own shape: the image the screen's whole view)
  const [iw, ih] = await app.js<[number, number]>(`[innerWidth, innerHeight]`);
  h = Math.round((w * ih) / iw) & ~1;
}, 300_000);
afterAll(() => app?.close());

test.skipIf(!E2E)(
  "near the ground: the screen's own image, at the size asked, the game given back",
  async () => {
    await view(37.8235, -122.468, 24, 290, -1, 24);
    // (the witness: the same view by the tracer, as the dialog did)
    await app.js(`(async () => { const r = __bh.renderer; r.startOffline(__bh.settings, __bh.sim.time, { width: 640, height: 360, spp: 16, tolerance: 1e-5,
      eps: 0.03, maxSteps: 6000, noiseThreshold: 0.01, minSpp: 16, shutter: 0, budgetMs: 250 }); for (const t0 = performance.now(); !r.offlineState.done && performance.now() - t0 < 60000; )
      await new Promise((q) => setTimeout(q, 50)); return 1; })()`);
    const traced = readPng(await bytes(`__bh.renderer.exportPNG(__bh.settings)`));
    await app.js(`(__bh.renderer.cancelOffline(), 1)`);
    await app.settled();
    const before = await game();
    await start(w, h);
    const s = await until("the image", (q) => q.files > 0);
    expect(s).toMatchObject({ studio: true, traced: false, offline: true, done: true, spp: 8 });
    const png = await bytes("__files[0]");
    await Bun.write(`${OUT}/golden-gate.png`, png);
    await app.snap(`${OUT}/dialog.png`);
    const made = readPng(png);
    expect([made.width, made.height]).toEqual([w, h]);
    // (its 16 bits and its linear light too — by the sea, whose water cuts the frame in two —: no error of the GPU)
    await click("r-png16");
    await click("r-exr");
    await until("the two other files", (q) => q.files === 3, 20_000);
    expect(await app.js<number[]>(`__files.map((b) => b.size > 100000 ? 1 : 0)`)).toEqual([1, 1, 1]);
    expect(await app.js<number>(`__bh.renderer.gpuErrors`)).toBe(0);
    await click("r-stop");
    await until("the game back", (q) => !q.studio && !q.offline);
    expect(await game()).toBe(before);
    // (the screen after it: with the data it waited for)
    await app.settled();
    const shot = await bytes(`__bh.renderer.exportPNG(__bh.settings)`);
    await Bun.write(`${OUT}/screen.png`, shot);
    const screen = readPng(shot);
    const d = { made: apart(screen, made), traced: apart(screen, traced) };
    console.log("differences from the screen [0–255]", d);
    expect(d.made).toBeLessThan(3);
    expect(d.traced).toBeGreaterThan(d.made * 4);
  },
  180_000,
);

test.skipIf(!E2E)(
  "from the photo mode — a still view there is refined by the tracer —: the same image, by the game's drawing",
  async () => {
    const made = readPng(new Uint8Array(await Bun.file(`${OUT}/golden-gate.png`).arrayBuffer()));
    expect(await app.js<string>(`(__bh.mode.set("photo"), __bh.mode.get())`)).toBe("photo");
    await Bun.sleep(1500);
    await start(w, h);
    const s = await until("the image", (q) => q.files > 0);
    expect(s).toMatchObject({ studio: true, traced: false });
    const png = await bytes("__files[0]");
    await Bun.write(`${OUT}/golden-gate-photo.png`, png);
    await click("r-stop");
    await until("the game back", (q) => !q.studio && !q.offline);
    await app.js(`(__bh.mode.set("free"), 1)`);
    const d = apart(made, readPng(png));
    console.log("photo mode, difference", d);
    expect(d).toBeLessThan(1);
  },
  90_000,
);

test.skipIf(!E2E)(
  "paused, gone on with, started again, stopped",
  async () => {
    await start(1280, 720);
    await until("two images in", (q) => q.spp >= 2 && !q.done, 20_000);
    await click("r-pause");
    await Bun.sleep(400);
    const held = await at();
    await Bun.sleep(800);
    expect(await at()).toEqual(held);
    expect(held.done).toBe(false);
    await click("r-pause");
    await until("its end", (q) => q.files === 1);
    await click("r-start");
    await until("made again", (q) => q.files === 2);
    await click("r-start");
    await until("under way", (q) => q.spp >= 1 && !q.done, 20_000);
    await click("r-stop");
    const s = await until("stopped", (q) => !q.studio && !q.offline);
    expect(s.files).toBe(2);
    // (a video asked while an image is shown: the image gives way, the film is made)
    await start(1280, 720);
    await until("shown and saved", (q) => q.files === 1);
    await app.js(`(document.getElementById("v-duration").value = 1, document.getElementById("v-draft").click(), 1)`);
    const film = await until("the film under way", (q) => q.film > 1 || /⚠/.test(q.said), 60_000);
    expect(film.said).not.toContain("⚠");
    await click("v-stop");
    await until("the game back", (q) => !q.studio && !q.offline);
  },
  120_000,
);

test.skipIf(!E2E)(
  "4K: the file at its size, what it was drawn at said",
  async () => {
    await start(3840, 2160);
    const s = await until("the image", (q) => q.files > 0, 90_000);
    expect(s.studio).toBe(true);
    const png = readPng(await bytes("__files[0]"));
    expect([png.width, png.height]).toEqual([3840, 2160]);
    console.log(s.said);
    expect(await app.js<number>(`__bh.renderer.gpuErrors`)).toBe(0);
    await click("r-stop");
    await until("the game back", (q) => !q.studio && !q.offline);
  },
  150_000,
);

test.skipIf(!E2E)(
  "the limit, 30 km: the Studio under it, the offline tracer above it",
  async () => {
    for (const [km, studio] of [
      [29, true],
      [31, false],
      [103, false],
    ] as const) {
      await view(46, 7.6, km * 1000, 200, -35, 45);
      await start(640, 360);
      const s = await until(`${km} km`, (q) => q.files > 0);
      expect({ km, studio: s.studio, traced: s.traced }).toEqual({ km, studio, traced: !studio });
      await Bun.write(`${OUT}/${km}-km.png`, await bytes("__files[0]"));
      await click("r-stop");
      await until("the game back", (q) => !q.studio && !q.offline);
    }
  },
  120_000,
);
