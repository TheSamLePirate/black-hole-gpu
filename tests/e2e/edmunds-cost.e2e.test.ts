import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { geodeticToCart } from "../../src/system/ellipsoid";
import { App, E2E, stopServer } from "./lib/app";
import { lookFrom } from "./lib/director";

// probe-perf — what Edmunds costs and looks like (PLAN-EDMUNDS-AAA E0, 21 Dec 2026): eleven views of the promo film's places, held
// on the free camera alone (no craft, no traffic, `dynamicResolution` off so lots compare), each measured the same way —
// 120 completed frames' GPU time with the profiler off (median, p95), the presented interval (rAF), then its passes with the
// profiler on for 4 s, the render scale and the counts of Edmunds' layers; a shot of each. Then a flight north over the canyon
// oasis's forest (70 m over the ground, 60 m/s, 25 s): every presented interval, the long ones (> 50 ms, > 100 ms), and the
// forest's rebuilds met (its patches every 140 m, its far ring every 750 m). Figures in $EDC_OUT/edmunds-cost.json.
// `EDC_ONLY=a,b` some views; `EDC_FLIGHT=0` no flight.
// Duration: ~6 min on the M1 Max (its shaders cached).
// Done when: every view measured and shot, the flight's intervals written, no GPU error.

const OUT = process.env.EDC_OUT ?? "remote-results/edmunds-cost";
const ONLY = process.env.EDC_ONLY?.split(",");
const FLIGHT = process.env.EDC_FLIGHT !== "0";
const MR = 6371e3;
const D2R = Math.PI / 180;

/** a view: the eye `e`, `n` of a place [m] at `agl` over the ground there, looking at `le`, `ln`, `lagl`; or `abs`, heights over the sphere */
interface View {
  name: string;
  lat: number;
  lon: number;
  k: [e: number, n: number, agl: number, le: number, ln: number, lagl: number, fov: number];
  abs?: boolean;
  weather?: string;
}
const VIEWS: View[] = [
  { name: "globe", lat: -18, lon: 128, abs: true, k: [0, 0, 1.3e7, 0, 0, -MR + 1, 44] },
  { name: "descente", lat: -15, lon: 127, abs: true, k: [0, 0, 2.5e4, -10000, -290000, 400, 55] },
  { name: "erg", lat: -17.994522, lon: 125.997364, k: [60, -300, 6, 0, 0, 18, 40] },
  { name: "arche", lat: -17.994522, lon: 125.997364, k: [0, -15, 15, -400, -76, 14, 60] },
  { name: "camp", lat: -4, lon: 123, k: [-55, -62, 48, 15, 15, 0, 52] },
  { name: "oasis", lat: -54, lon: 174, k: [150, 0, 70, -700, 60, 0, 55] },
  { name: "sous-bois", lat: -54, lon: 174, k: [-96, 38, 4.4, -96, 70, 2.5, 40] },
  { name: "cote", lat: 0, lon: 195.7023, k: [250, 80, 18, -40, -30, 8, 50] },
  { name: "caldera", lat: -34, lon: 216, k: [95, -80, 45, 25, 55, 15, 52] },
  { name: "cordillere", lat: -66, lon: 160, k: [-1000, -800, 450, 6000, 4000, -200, 55] },
  { name: "crepuscule", lat: -43, lon: 104, k: [-300, 2300, 230, 3800, 4000, 0, 55] },
  { name: "orage", lat: -54, lon: 174, weather: "storm", k: [160, 420, 55, -780, 80, 0, 60] },
];
const views = VIEWS.filter((v) => !ONLY || ONLY.includes(v.name));
const at = (lat: number, lon: number, e: number, n: number) => ({
  lat: lat + n / 111194.9,
  lon: lon + e / (111194.9 * Math.cos(lat * D2R)),
});

const MEASURE = `(async () => {
  const r = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(() => q(performance.now())));
  r.prof.enabled = false;
  for (let i = 0; i < 40; i++) { __bh.touch(); await frame(); }
  const g = [], raf = []; let done = r.completedFrames, last = performance.now(); const t1 = last;
  while (g.length < 120 && performance.now() - t1 < 60000) { __bh.touch(); const t = await frame(); raf.push(t - last); last = t;
    if (r.completedFrames !== done) { done = r.completedFrames; g.push(r.completedDurations[r.completedDurations.length - 1]); } }
  const q = (a, f) => { const s = [...a].sort((x, y) => x - y); return +(s[Math.min(s.length - 1, Math.floor(f * s.length))] ?? 0).toFixed(2); };
  const p0 = __bh.game.perf({ gpu: false });
  r.prof.enabled = true;
  const t2 = performance.now();
  while (performance.now() - t2 < 4000) { __bh.touch(); await frame(); }
  const p = __bh.game.perf();
  const passes = p.gpu.filter((x) => x.ms > 0.05).sort((a, b) => b.ms - a.ms).slice(0, 18).map((x) => ({ pass: x.pass, ms: +x.ms.toFixed(2) }));
  r.prof.enabled = false;
  const f = r.edmundsForest?.stats, pr = r.edmundsProps?.stats;
  return { frames: g.length, gpuMedian: q(g, 0.5), gpuP95: q(g, 0.95), rafMedian: q(raf, 0.5), rafP95: q(raf, 0.95),
    scale: +p0.renderScale.toFixed(3), gpuPassesMs: p.gpuPassesMs, passes,
    trees: f?.trees ?? 0, farTrees: f?.farTrees ?? 0, props: pr?.draws ?? 0, clouds: r.edmundsClouds?.stats?.draws ?? 0, gpuErrors: r.gpuErrors }; })()`;

describe.skipIf(!E2E)("Edmunds: cost and look (PLAN-EDMUNDS-AAA E0)", () => {
  let app: App;
  const results: Record<string, unknown> = {};
  const save = () => writeFileSync(`${OUT}/edmunds-cost.json`, JSON.stringify(results, null, 1));
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: `scene=${encodeURIComponent("Edmunds: Brand's camp")}` });
    await app.js(
      `(() => { Object.assign(__bh.settings, { ship: false, damage: false, crashSpeed: 1e9, traffic: false, dynamicResolution: false, animate: true });
        __bh.renderer.debugSkipShip = true; __bh.refresh(); return 1; })()`,
    );
    await app.settled(90_000);
  }, 300_000);
  afterAll(() => {
    save();
    app?.close();
    stopServer();
  });

  /** Edmunds' layers built, every kernel compiled, five frames in a row (≤ 120 s) */
  const settle = async (name: string) => {
    let stable = 0;
    const start = Date.now();
    while (stable < 5) {
      if (Date.now() - start > 120_000) throw Error(`« ${name} »: the scene still incomplete after 120 s`);
      const ok =
        await app.js<boolean>(`(async () => { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); const r = __bh.renderer;
        return !r.camp?.preparing && !r.edmundsClouds?.preparing && !r.edmundsForest?.preparing && !r.edmundsProps?.preparing
          && r.kernelsSettled && !r.compilesPending && !(r.compilingNow?.length); })()`);
      stable = ok ? stable + 1 : 0;
    }
  };
  const place = async (v: View) => {
    const [e, n, agl, le, ln, lagl, fov] = v.k;
    const a = at(v.lat, v.lon, e, n);
    const b = at(v.lat, v.lon, le, ln);
    const ga = v.abs ? 0 : Math.max(0, await app.js<number>(`__bh.relief("edmunds", ${a.lat}, ${a.lon})`));
    const gb = v.abs ? 0 : Math.max(0, await app.js<number>(`__bh.relief("edmunds", ${b.lat}, ${b.lon})`));
    const eye = geodeticToCart(MR, 0, a.lat * D2R, a.lon * D2R, ga + agl) as [number, number, number];
    const tgt = geodeticToCart(MR, 0, b.lat * D2R, b.lon * D2R, gb + lagl) as [number, number, number];
    const l = lookFrom(eye, tgt, { a: MR, f: 0 });
    await app.js(`(() => { __bh.game.set("weather", ${JSON.stringify(v.weather ?? "fair")}); return 1; })()`);
    await app.js(`__bh.film.eye(${a.lat}, ${a.lon}, ${ga + agl}, ${l.heading}, ${l.pitch}, ${fov}, 0, "edmunds")`);
  };

  for (const v of views)
    test(v.name, async () => {
      await place(v);
      await settle(v.name);
      const m = await app.js<Record<string, unknown> & { gpuErrors: number }>(MEASURE);
      console.log(`  ${v.name}: ${JSON.stringify(m)}`);
      results[v.name] = m;
      save();
      await app.js(`(() => { document.body.classList.add("hide-ui"); return 1; })()`);
      await app.shot(`${OUT}/${v.name}.png`);
      await app.js(`(() => { document.body.classList.remove("hide-ui"); return 1; })()`);
      expect(m.gpuErrors).toBe(0);
    }, 300_000);

  // (the ground held still under a still eye — Sam, 21 Dec 2026, « le sol de la planète tremble un peu »: the ground patch's camera
  // place read each frame, the eye placed again each frame as the film places it; its spread [m] nil with the place held exactly,
  // and the witness: the controller's exact place taken away — the map's coordinates' round trip, 2 026 M from the hole — shakes it)
  test("a still eye: the ground under it holds still (and the round trip's witness shakes it)", async () => {
    const v = VIEWS.find((x) => x.name === "erg")!;
    await place(v);
    await settle(v.name);
    const spread = (witness: boolean) =>
      app.js<{ n: number; spreadM: number }>(`(async () => {
        const r = __bh.renderer, c = __bh.camera, frame = () => new Promise((q) => requestAnimationFrame(q));
        if (${witness}) c.cameraBodyPos = () => null;
        const P = [];
        for (let i = 0; i < 40; i++) {
          __bh.film.eye(${at(v.lat, v.lon, v.k[0], v.k[1]).lat}, ${at(v.lat, v.lon, v.k[0], v.k[1]).lon}, __bh.relief("edmunds", ${at(v.lat, v.lon, v.k[0], v.k[1]).lat}, ${at(v.lat, v.lon, v.k[0], v.k[1]).lon}) + 6, 0, -5, 40, 0, "edmunds");
          __bh.touch(); await frame();
          // (the camera's place on the body's own axes [m]: the patch's centre is the body's, seen on the camera's turning axes)
          const n = r.lastNear, k = n ? n.radius * 1476.625 * __bh.settings.massSolar : 0;
          if (n) P.push(n.axes.map((a) => -(a[0] * n.centre[0] + a[1] * n.centre[1] + a[2] * n.centre[2]) * k));
        }
        delete c.cameraBodyPos;
        let m = 0; for (const p of P) for (const q of P) m = Math.max(m, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
        return { n: P.length, spreadM: m }; })()`);
    const held = await spread(false);
    const shaken = await spread(true);
    console.log(
      `  still eye: spread ${held.spreadM.toExponential(2)} m held, ${shaken.spreadM.toExponential(2)} m by the round trip (${held.n} frames)`,
    );
    results.stillEye = { held, shaken };
    save();
    expect(held.n).toBeGreaterThan(30);
    expect(held.spreadM).toBeLessThan(1e-3);
    expect(shaken.spreadM).toBeGreaterThan(held.spreadM);
  }, 300_000);

  // (each layer's share by A/B on the whole frame — on Apple a render pass's stamps overlap, GRAPHICS-PIPELINE §8.3 —, the
  // ground's parts by the `body lite (raster)` compute pass's own stamps; the base measured first and last: its A/A)
  const LEVERS: [string, string][] = [
    ["base", ""],
    ["clouds", "r.edmundsSkip = 1;"],
    ["objShadows", "r.edmundsSkip = 2;"],
    ["props", "r.edmundsSkip = 4;"],
    ["nearTrees", "r.edmundsSkip = 8;"],
    ["farTrees", "r.edmundsSkip = 16;"],
    ["camp", "r.edmundsSkip = 32;"],
    ["allLayers", "r.edmundsSkip = 63;"],
    // (E1: the layers' depths not merged into sceneDepth — the merge's own cost)
    ["layerDepth", "r.edmundsSkip = 64;"],
    ["rocks", "r.liteSkip = 512;"],
    ["reliefShadowMap", "r.liteSkip = 8192;"],
    ["skyBounce", "r.liteSkip = 32768;"],
    ["base2", ""],
  ];
  const ABL = `(async (set) => {
    const r = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(() => q(null)));
    r.edmundsSkip = 0; r.liteSkip = 0; eval(set);
    r.prof.enabled = false;
    for (let i = 0; i < 30; i++) { __bh.touch(); await frame(); }
    const g = []; let done = r.completedFrames; const t1 = performance.now();
    while (g.length < 90 && performance.now() - t1 < 30000) { __bh.touch(); await frame();
      if (r.completedFrames !== done) { done = r.completedFrames; g.push(r.completedDurations[r.completedDurations.length - 1]); } }
    g.sort((a, b) => a - b);
    r.prof.reset?.(); r.prof.enabled = true;
    const t2 = performance.now(); while (performance.now() - t2 < 2500) { __bh.touch(); await frame(); }
    const lite = r.prof.table(4).find((x) => x.label === "body lite (raster)")?.ms ?? 0;
    r.prof.enabled = false; r.edmundsSkip = 0; r.liteSkip = 0;
    return { gpu: +g[Math.floor(g.length / 2)].toFixed(2), lite: +lite.toFixed(2) }; })`;
  const ablate = process.env.EDC_ABLATE?.split(",") ?? [];
  for (const name of ablate)
    test(`ablations at ${name}: each layer's share of the frame, the ground's parts`, async () => {
      const v = VIEWS.find((x) => x.name === name)!;
      await place(v);
      await settle(v.name);
      const out: Record<string, { gpu: number; lite: number }> = {};
      for (const [k, set] of LEVERS) out[k] = await app.js(`${ABL}(${JSON.stringify(set)})`);
      const base = (out.base!.gpu + out.base2!.gpu) / 2;
      const lb = (out.base!.lite + out.base2!.lite) / 2;
      const rows = LEVERS.map(
        ([k]) => `${k} ${out[k]!.gpu} (${(out[k]!.gpu - base).toFixed(1)}) lite ${out[k]!.lite} (${(out[k]!.lite - lb).toFixed(1)})`,
      );
      console.log(`  ablations ${name}:\n    ${rows.join("\n    ")}`);
      results[`ablate-${name}`] = out;
      save();
    }, 600_000);

  test.skipIf(!FLIGHT)(
    "a flight north over the oasis forest: the presented intervals, the forest's rebuilds",
    async () => {
      const lat0 = -54.012;
      const lon0 = 173.995;
      await app.js(`(() => { __bh.game.set("weather", "fair"); return 1; })()`);
      const g0 = Math.max(0, await app.js<number>(`__bh.relief("edmunds", ${lat0}, ${lon0})`));
      await app.js(`__bh.film.eye(${lat0}, ${lon0}, ${g0 + 70}, 0, -8, 60, 0, "edmunds")`);
      await settle("flight");
      const r = await app.js<{
        n: number;
        median: number;
        p95: number;
        max: number;
        over50: number;
        over100: number;
        long: number[][];
        place: unknown[];
        dist: number;
      }>(
        `(async () => { const r = __bh.renderer, f = r.edmundsForest; const r0 = f?.stats?.rebuilds ?? 0, fr0 = f?.stats?.farRebuilds ?? 0; const place = [];
          const frame = () => new Promise((q) => requestAnimationFrame(() => q(performance.now())));
          const iv = [], long = []; const t0 = performance.now(); let last = t0, d = 0;
          while (last - t0 < 25000) {
            const s = (last - t0) / 1000; d = 60 * s;
            const lat = ${lat0} + d / 111194.9;
            const g = __bh.relief("edmunds", lat, ${lon0});
            __bh.film.eye(lat, ${lon0}, Math.max(0, g) + 70, 0, -8, 60, 0, "edmunds"); __bh.touch();
            const nb = f?.stats?.rebuilds ?? 0, nf = f?.stats?.farRebuilds ?? 0;
            const t = await frame(); const dt = t - last; iv.push(dt); if (dt > 50) long.push([+(s).toFixed(2), +dt.toFixed(1)]); last = t;
            if ((f?.stats?.rebuilds ?? 0) !== nb) place.push(["near", +s.toFixed(2), +f.stats.placeMs.toFixed(1)]);
            if ((f?.stats?.farRebuilds ?? 0) !== nf) place.push(["far", +s.toFixed(2), +f.stats.farPlaceMs.toFixed(1)]); }
          const s = [...iv].sort((a, b) => a - b), q = (x) => +s[Math.min(s.length - 1, Math.floor(x * s.length))].toFixed(2);
          return { n: iv.length, median: q(0.5), p95: q(0.95), max: +s[s.length - 1].toFixed(1), over50: iv.filter((x) => x > 50).length,
            over100: iv.filter((x) => x > 100).length, long, place, rebuilds: (f?.stats?.rebuilds ?? 0) - r0,
            farRebuilds: (f?.stats?.farRebuilds ?? 0) - fr0, dist: Math.round(d) }; })()`,
      );
      console.log(`  flight: ${JSON.stringify(r)}`);
      results.flight = r;
      save();
      expect(r.n).toBeGreaterThan(50);
    },
    300_000,
  );
});
