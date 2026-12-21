import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { geodeticToCart } from "../../src/system/ellipsoid";
import { App, E2E, stopServer } from "./lib/app";
import { lookFrom } from "./lib/director";

// contract — one depth for Edmunds' raster layers (PLAN-EDMUNDS-AAA E1, 21 Dec 2026; src/layer-depth.ts, layer-depth.wgsl). Each
// opaque layer — the decors (striders, arches, basalt), the forest, Brand's camp — writes its distance into `sceneDepth` once drawn,
// so the layers after it, the grass and the astronaut test against it: before, each saw the ground alone — a tree behind a strider
// covered it, the grass covered the trunks and the legs standing in it (the film's sous-bois, 21 Dec 2026).
// Read: `sceneDepth` on a grid of 32 × 20 points of the view (`renderer.sceneDepthGrid`; `surfaceAt` reads the raster's own target) with
// the merge and without it (`renderer.edmundsSkip` 64, the negative witness), the scene held. Proved:
//   - the positive witness: with the merge, points nearer than the ground (a layer there), beyond the measure's own A/A by the
//     view's count —
//     the points « nearer » between the two captures without it (the occlusion depth is noisy frame to frame by construction: the
//     render's jitter at every silhouette, the pixels rebuilt from their fresh neighbours, the foliage's dithered edges);
//   - never farther: no point where both captures with the merge are farther than both without it (the merge keeps the nearer);
//   - the merges counted (`layerDepth.stats`, over 3 frames rendered) on, none with the lever; shots of both.
// Read on, off, off, on.
// Duration: ~2 min on the M1 Max (its shaders cached).
// Done when: each view's grid read four times (on, off, off, on), its shots taken, no GPU error.

const OUT = process.env.EDD_OUT ?? "remote-results/edmunds-depth";
const MR = 6371e3;
const D2R = Math.PI / 180;
const NX = 32;
const NY = 20;

interface View {
  name: string;
  lat: number;
  lon: number;
  k: [e: number, n: number, agl: number, le: number, ln: number, lagl: number, fov: number];
  /** the layers that must show nearer than the ground there */
  minNear: number;
}
const VIEWS: View[] = [
  { name: "sous-bois", lat: -54, lon: 174, k: [-96, 38, 4.4, -96, 70, 2.5, 40], minNear: 40 },
  { name: "camp", lat: -4, lon: 123, k: [-55, -62, 48, 15, 15, 0, 52], minNear: 10 },
  { name: "arche", lat: -17.994522, lon: 125.997364, k: [0, -15, 15, -400, -76, 14, 60], minNear: 3 },
];
const at = (lat: number, lon: number, e: number, n: number) => ({
  lat: lat + n / 111194.9,
  lon: lon + e / (111194.9 * Math.cos(lat * D2R)),
});

/** the grid's depths [m] (0 nothing there), the scene held, after a few frames of the lever set */
const GRID = (skip: number) => `(async () => {
  const r = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(q));
  r.edmundsSkip = ${skip};
  for (let i = 0; i < 6; i++) { __bh.touch(); await frame(); }
  const s0 = { ...r.layerDepth.stats }, f0 = r.completedFrames, t0 = performance.now();
  while (r.completedFrames - f0 < 3 && performance.now() - t0 < 10000) { __bh.touch(); await frame(); }
  const s1 = { ...r.layerDepth.stats };
  const d = (await r.sceneDepthGrid(${NX}, ${NY})).map((x) => +x.toFixed(3));
  return { d, box: s1.box - s0.box, log: s1.log - s0.log, blades: r.characterRenderer.stats().roots, gpuErrors: r.gpuErrors };
})()`;

describe.skipIf(!E2E)("Edmunds: one depth for the raster layers (PLAN-EDMUNDS-AAA E1)", () => {
  let app: App;
  const results: Record<string, unknown> = {};
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: `scene=${encodeURIComponent("Edmunds: Brand's camp")}` });
    await app.js(
      `(() => { Object.assign(__bh.settings, { ship: false, damage: false, crashSpeed: 1e9, traffic: false, dynamicResolution: false, animate: true, earthGrass: "balanced" });
        __bh.renderer.debugSkipShip = true; __bh.refresh(); return 1; })()`,
    );
    await app.settled(90_000);
  }, 300_000);
  afterAll(() => {
    writeFileSync(`${OUT}/edmunds-depth.json`, JSON.stringify(results, null, 1));
    app?.close();
    stopServer();
  });

  /** Edmunds' layers built, the layer depth's pipelines made, every kernel compiled, five frames in a row (≤ 120 s; what is busy said) */
  const settle = async (name: string) => {
    let stable = 0;
    let busy = "";
    const start = Date.now();
    while (stable < 5) {
      if (Date.now() - start > 120_000) throw Error(`« ${name} »: the scene still incomplete after 120 s — ${busy}`);
      busy = await app.js<string>(`(async () => { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); const r = __bh.renderer;
        const b = [];
        if (r.camp?.preparing) b.push("camp"); if (r.edmundsClouds?.preparing) b.push("clouds");
        if (r.edmundsForest?.preparing) b.push("forest"); if (r.edmundsProps?.preparing) b.push("props");
        if (!r.layerDepth?.ready) b.push("layer depth"); if (!r.kernelsSettled) b.push("kernels");
        if (r.characterRenderer?.stats().pending) b.push("grass");
        if (r.compilesPending) b.push("compiles " + r.compilesPending); if (r.compilingNow?.length) b.push("compiling " + r.compilingNow.join("/"));
        return b.join(", "); })()`);
      stable = busy === "" ? stable + 1 : 0;
    }
  };
  const place = async (v: View) => {
    const [e, n, agl, le, ln, lagl, fov] = v.k;
    const a = at(v.lat, v.lon, e, n);
    const b = at(v.lat, v.lon, le, ln);
    const ga = Math.max(0, await app.js<number>(`__bh.relief("edmunds", ${a.lat}, ${a.lon})`));
    const gb = Math.max(0, await app.js<number>(`__bh.relief("edmunds", ${b.lat}, ${b.lon})`));
    const eye = geodeticToCart(MR, 0, a.lat * D2R, a.lon * D2R, ga + agl) as [number, number, number];
    const tgt = geodeticToCart(MR, 0, b.lat * D2R, b.lon * D2R, gb + lagl) as [number, number, number];
    const l = lookFrom(eye, tgt, { a: MR, f: 0 });
    await app.js(`(() => { __bh.game.set("weather", "fair"); return 1; })()`);
    await app.js(`__bh.film.eye(${a.lat}, ${a.lon}, ${ga + agl}, ${l.heading}, ${l.pitch}, ${fov}, 0, "edmunds")`);
  };

  for (const v of VIEWS)
    test(v.name, async () => {
      await place(v);
      await settle(v.name);
      type G = { d: number[]; box: number; log: number; blades: number; gpuErrors: number };
      const on = await app.js<G>(GRID(0));
      await app.shot(`${OUT}/${v.name}-on.png`);
      const off = await app.js<G>(GRID(64));
      await app.shot(`${OUT}/${v.name}-off.png`);
      const off2 = await app.js<G>(GRID(64));
      const on2 = await app.js<G>(GRID(0));
      await app.js(`(() => { __bh.renderer.edmundsSkip = 0; return 1; })()`);
      // a point: the ground's distance there (off, twice), the merged one (on, twice); 0 nothing (the sky)
      const all = on.d.map((x, i) => ({ on: x, off: off.d[i]!, off2: off2.d[i]!, on2: on2.d[i]! }));
      /** b nearer than a: a layer there (0 is nothing: the sky) */
      const near = (b: number, a: number) => b > 0 && (a <= 0 || b < a * 0.97);
      const nearer = all.filter((p) => near(p.on, p.off)).length;
      const nearer2 = all.filter((p) => near(p.on2, p.off2)).length;
      const jitter = all.filter((p) => near(p.off2, p.off)).length;
      const far = (x: number) => (x > 0 ? x : Number.POSITIVE_INFINITY);
      const farther = all.filter((p) => Math.min(far(p.on), far(p.on2)) > Math.max(far(p.off), far(p.off2)) * 1.01 + 0.05).length;
      const r = {
        grid: all.length,
        nearer,
        nearer2,
        jitter,
        farther,
        merges: { on: on.box + on.log, off: off.box + off.log },
        blades: on.blades,
      };
      results[v.name] = { ...r, gpuErrors: on2.gpuErrors };
      console.log(`  ${v.name}: ${JSON.stringify(r)}`);
      expect(all.length).toBe(NX * NY);
      // (beyond the noise by at least the view's own count: the drifting clouds — in the occlusion depth — and the flying
      // Sky-Mantas move points between captures; the sous-bois's layers are still: there the noise is ~nil)
      expect(Math.min(nearer, nearer2)).toBeGreaterThanOrEqual(jitter + v.minNear);
      expect(farther).toBe(0);
      expect(on.box + on.log).toBeGreaterThan(0);
      expect(off.box + off.log).toBe(0);
      expect(on2.gpuErrors).toBe(0);
    }, 300_000);
});
