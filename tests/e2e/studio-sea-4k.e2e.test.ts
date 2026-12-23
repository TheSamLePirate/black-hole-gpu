import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { type Pixels, readPng } from "./lib/png";

// The sea of a film larger than a dispatch's 65 535 workgroups: the water's kernels are launched over the screen's 8 × 8 tiles holding
// water, a workgroup each — 129 600 of them for a sea filling 3840 × 2160 —, and WebGPU drops an indirect launch past 65 535 in one
// dimension without an error. The open Atlantic from 300 m, no craft, through the player's Studio: 1080p twice (32 400 tiles, under the
// limit: the reference and its noise), 1080p at the Balanced tier's ratio 2, 4K, 4K with the Maximal tier's full-rate water (129 600,
// past it), 4K at the horizon (under it: the witness that 4K alone is not what drops the water); Porquerolles's shore in 1080p and 4K.
// Each film's tiles are read back while it renders, and its image, brought down to 1080p, is compared with its view's first one.
// SEA4K_OUT: the folder written (default remote-results/studio-sea-4k). SEA4K_CASES=hd,uhd: those alone.
// Duration: ~3 min on an M1 Max, its kernels in Chrome's cache.
// Done when: each film is whole and drawn by the raster at the size asked; the full seas' tiles are over 65 535 and launched, all of
// them; their images are the reference's within SAME_MAX; no GPU error.

const OUT = process.env.SEA4K_OUT ?? "remote-results/studio-sea-4k";
const LIMIT = 65_535;
/** (two seconds: the temporal history keeps the view before the film a while — over 8 frames the lost sea still showed its waves, dimmed) */
const FRAMES = 48;
/** the mean difference of two images' 8 × 8 blocks [of 255], at most: the same sea (the waves' grain out of it) */
const SAME_MAX = 3;
const OPEN = { view: "open sea", at: [38.0, -40.0], altKm: 0.3, off: [0, 45], full: true };
// (Porquerolles's north shore: the coasts' kernel beside the open sea's, land in the image)
const COAST = { view: "coast", at: [42.996, 6.2], altKm: 1.2, off: [0, 45], full: false };
const HD = { width: 1920, height: 1080, ratio: 1 };
const UHD = { width: 3840, height: 2160, ratio: 1 };
const CASES: {
  name: string;
  view: string;
  at: number[];
  altKm: number;
  off: number[];
  full: boolean;
  width: number;
  height: number;
  ratio: number;
  fullRate?: boolean;
}[] = [
  { name: "hd", ...OPEN, ...HD },
  { name: "hd-again", ...OPEN, ...HD },
  { name: "hd-ratio2", ...OPEN, ...HD, ratio: 2 },
  { name: "uhd", ...OPEN, ...UHD },
  // (the Maximal tier's water, a thread a pixel: kernels of its own, the same launch)
  { name: "uhd-full-rate", ...OPEN, ...UHD, fullRate: true },
  // (the look past the zenith: the horizon upside down, the sea two fifths of the image — under the limit)
  { name: "uhd-horizon", ...OPEN, ...UHD, view: "horizon", off: [180, 98], full: false },
  { name: "coast-hd", ...COAST, ...HD },
  { name: "coast-uhd", ...COAST, ...UHD },
].filter((c) => !process.env.SEA4K_CASES || process.env.SEA4K_CASES.split(",").includes(c.name));

type Tiles = { water: number; launched: number; all: number };
type Report = {
  running: boolean;
  frames: number;
  render: [number, number];
  error: string | null;
  wallS: number;
  frame?: number;
  waiting?: string;
};

/** the image's means over blocks of 1/240 × 1/135 of it — the same grid for any size —, its three channels */
const blocks = (p: Pixels) => {
  const nx = 240;
  const ny = 135;
  const sum = new Float64Array(nx * ny * 3);
  const n = new Float64Array(nx * ny);
  for (let y = 0; y < p.height; y++)
    for (let x = 0; x < p.width; x++) {
      const b = Math.floor((y * ny) / p.height) * nx + Math.floor((x * nx) / p.width);
      const k = (y * p.width + x) * p.channels;
      for (let c = 0; c < 3; c++) sum[b * 3 + c]! += p.data[k + c]!;
      n[b]!++;
    }
  return sum.map((v, i) => v / n[Math.floor(i / 3)]!);
};
const apart = (a: Float64Array, b: Float64Array) => a.reduce((s, v, i) => s + Math.abs(v - b[i]!), 0) / a.length;

describe.skipIf(!E2E)("a film's sea past a dispatch's 65 535 workgroups", () => {
  let app: App;
  const rows: Record<string, unknown>[] = [];
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, width: 1600, height: 900, tiles: true });
  }, 300_000);
  afterAll(async () => {
    await Bun.write(`${OUT}/sea-4k.json`, JSON.stringify(rows, null, 1));
    app?.close();
    stopServer();
  });

  test("the open sea in 1080p, at ratio 2, in 4K, at the horizon", async () => {
    app.steps(CASES.map((c) => c.name));
    const references = new Map<string, Float64Array>();
    const evs = new Map<string, number>();
    for (const c of CASES) {
      await app.step(c.name);
      await app.js(`(() => { __bh.game.setDate("2026-06-21T14:00:00Z");
        __bh.presets["SEA4K"] = {...__bh.presets["Earth: the Blue Marble"], animate: false, ship: false, time: __bh.sim.time, earthClouds: 0,
          dynamicResolution: false, realtimeSubsampling: 1, pixelRatio: 1, fpsCap: 0, targetSpp: 0, traffic: false, motionBlur: 0, dof: false,
          lensFlare: 0, lookProfile: "neutral", weather: "fair", earthPipeline: "raster", earthSurface: "satellite", earthRasterShading: "every",
          autoExposure: true, exposure: 0, pose: { body: "earth", at: ${JSON.stringify(c.at)}, altKm: ${c.altKm}, look: "earth", off: ${JSON.stringify(c.off)} } };
        __bh.preset("SEA4K"); __bh.resize(); document.body.classList.add("hide-ui"); return 1; })()`);
      // (a new place's data asked over the next frames: settled at once otherwise, the shore filmed over 457 tiles to come, 23 Dec 2026)
      await app.js(
        `(async () => { for (let i = 0; i < 90; i++) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); } return 1; })()`,
      );
      await app.dataSettled(`the sea (${c.name})`, { maxMs: 90_000 });
      // (the exposure settled on the first view, then held: the same for every image)
      const ev = evs.get(c.view);
      const held = await app.js<number>(`(async () => { const f = () => new Promise((q) => requestAnimationFrame(q));
        for (let i = 0; i < 40; i++) { __bh.touch(); await f(); }
        __bh.renderer.settleExposure?.(); const ev = ${ev ?? "__bh.renderer.ev(__bh.settings)"};
        Object.assign(__bh.settings, { autoExposure: false, exposure: ev });
        for (let i = 0; i < 20; i++) { __bh.touch(); await f(); } return ev; })()`);
      evs.set(c.view, held);
      await app.shot(`${OUT}/${c.name}-live.png`);
      // (the water's list read back as the film renders, from the page: its largest)
      await app.js(`(() => { const got = window.__sea4k = { best: null, on: true };
        (async () => { while (got.on) { const t = await __bh.renderer.waterTileCounts().catch(() => null);
          if (t && t.all === ${Math.ceil((c.width * c.ratio) / 8) * Math.ceil((c.height * c.ratio) / 8)} && (!got.best || t.water > got.best.water)) got.best = t;
          await new Promise((q) => setTimeout(q, 30)); } })(); return 1; })()`);
      // (its data in already: no frame waits for a cover the open sea has none of — up to 30 s each)
      const job = {
        width: c.width,
        height: c.height,
        ratio: c.ratio,
        fps: 24,
        frames: FRAMES,
        keep: [FRAMES - 1],
        sound: false,
        encode: false,
        wait: "shaders",
        waitCapS: 20,
        fullRate: !!c.fullRate,
      };
      expect(await app.js<boolean>(`__bh.studio.start(${JSON.stringify(job)})`)).toBe(true);
      const t0 = Date.now();
      let rep: Report;
      for (;;) {
        await Bun.sleep(500);
        rep = await app.js<Report>("__bh.studio.state()");
        if (!rep.running) break;
        await app.progress(`image ${(rep.frame ?? 0) + 1} / ${FRAMES} · ${rep.waiting ?? ""} · ${Math.round((Date.now() - t0) / 1000)} s`);
        if (Date.now() - t0 > 180_000) throw new Error(`${c.name}: the film not done in 180 s (image ${rep.frame}, ${rep.waiting})`);
      }
      const tiles = await app.js<Tiles | null>("(() => { window.__sea4k.on = false; return window.__sea4k.best; })()");
      const png = Uint8Array.from(atob(await app.js<string>(`__bh.studio.framePng(${FRAMES - 1})`)), (ch) => ch.charCodeAt(0));
      await Bun.write(`${OUT}/${c.name}.png`, png);
      const mean = blocks(readPng(png));
      const reference = references.get(c.view);
      if (!reference) references.set(c.view, mean);
      const diff = reference ? +apart(mean, reference).toFixed(3) : null;
      const gpuErrors = await app.js<number>("__bh.renderer.gpuErrors");
      const row = { case: c.name, fullRate: !!c.fullRate, render: rep.render, tiles, diff, wallS: rep.wallS, error: rep.error, gpuErrors };
      rows.push(row);
      console.log(`  ${JSON.stringify(row)}`);
      const past = !!tiles && tiles.all > LIMIT;
      const ok =
        !rep.error &&
        gpuErrors === 0 &&
        rep.render[0] === c.width * c.ratio &&
        !!tiles &&
        tiles.launched >= tiles.water &&
        (diff === null || diff <= SAME_MAX) &&
        (c.full ? tiles.water === tiles.all : tiles.water > 0 && (c.view !== "horizon" || tiles.water < LIMIT));
      await app.stepDone(`${tiles?.water} tuiles d'eau${past ? "" : " (sous la limite)"}, lancées ${tiles?.launched}, écart ${diff}`, ok);
    }
    for (const r of rows) {
      const c = CASES.find((k) => k.name === r.case)!;
      const tiles = r.tiles as Tiles;
      expect(r.error).toBeNull();
      expect(r.gpuErrors).toBe(0);
      expect(r.render).toEqual([c.width * c.ratio, c.height * c.ratio]);
      expect(tiles.launched).toBeGreaterThanOrEqual(tiles.water);
      if (c.full) {
        expect(tiles.water).toBe(tiles.all);
      } else expect(tiles.water).toBeGreaterThan(0);
      if (c.view === "horizon") expect(tiles.water).toBeLessThan(LIMIT);
      if (c.name === "coast-uhd") expect(tiles.water).toBeGreaterThan(LIMIT);
      if (r.diff !== null) expect(r.diff as number).toBeLessThanOrEqual(SAME_MAX);
    }
  }, 900_000);
});
