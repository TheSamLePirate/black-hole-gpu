import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { gpuTimes, passesJs } from "../lib/bridge-views";

// probe-perf — the world's lighthouses' GPU cost (PLAN-PHARES-AAA PH8, 19 Dec 2026), pass by pass, an A/B in the page on the same
// commit: each view measured with the lighthouses on, off, off, on (A B B A — the two « off » and the two « on » are the A/A, the
// noise), then at night the beams alone off and on again. Views: the Créac'h (Ouessant) at night 3 km out and 30 m up — its lamp,
// its beams, its heritage tower —; 15 km out at 50 m (the coast's lamps, the beams far); by day its tower close (the heritage mesh,
// no lamp, no beam); Cordouan by day (the heaviest heritage mesh). Each side: the render scale pinned (__bh.forceScale, PHC_SCALE —
// 0.75 by default), the scene settled, then the profiler on every frame for 40 frames (each label's median: « lighthouse lamps »,
// « lighthouse beams », the craft passes where the towers draw, the summed passes) and the completion interval over 90 frames
// (renderer.lastGpuMs p50/p95). The towers have no pass of their own: their cost is read in the summed passes' difference.
// Positive witness: at night the « lighthouse beams » pass is there with the beams on and gone with them off; negative: off vs off.
// Run on both Macs (one IGN-heavy job at a time across the lab: Ouessant and Cordouan are IGN). Results: <OUT>/phc-<side>.json and a
// shot per view and side (<OUT>/<side>-<view>-<lever>.png). PHC_VIEWS=key,key: some views only. At night, the beams at half resolution
// vs whole (renderer.lighthouseBeamsHalf, 20 Dec 2026): half, full, full, half — PHC_HALF_ONLY=1 that alone. PHC_GLINTS=1: at night, a wind
// of 10 m/s (the FFT's waves drawn), the sea's glints alone — on the waves, statistical, statistical, on the waves
// (renderer.lighthouseGlintWaves), then off (renderer.lighthouseGlintsOn) and on again.
// Duration: ~6–8 min (this Mac, headless, tiles on the disk).
// Done when: each view measured on every side with ≥ 20 profiled frames, the beams' pass seen only with them on at night, no GPU error.

const OUT = process.env.PHC_OUT ?? process.env.AB_OUT ?? "docs/progress/phares/cost";
const SIDE = `${process.env.AB_SIDE ?? "X"}${process.env.AB_RUN ?? ""}`;
const SCALE = Number(process.env.PHC_SCALE ?? 0.75);
/** PHC_HALF_ONLY=1: at night only the beams' half-resolution A/B (half, full, full, half) — the night views alone then */
const HALF_ONLY = process.env.PHC_HALF_ONLY === "1" || process.env.PHC_GLINTS === "1";
/** PHC_GLINTS=1: at night only the glints' A/B (waves, stat, stat2, waves2, off, on) — the beams' half A/B not run */
const GLINTS = process.env.PHC_GLINTS === "1";
const NIGHT = "2026-12-19T22:30:00Z";
const DAY = "2026-12-19T12:00:00Z";

interface View {
  key: string;
  label: string;
  query: string;
  when: string;
  look: { dist?: number; up?: number };
}
const ALL: View[] = [
  { key: "night-near", label: "Créac'h at night, 3 km out", query: "Créac'h", when: NIGHT, look: { dist: 3000, up: 30 } },
  { key: "night-far", label: "Créac'h at night, 15 km out", query: "Créac'h", when: NIGHT, look: { dist: 15000, up: 50 } },
  { key: "day-creach", label: "Créac'h by day, its tower close", query: "Créac'h", when: DAY, look: {} },
  { key: "day-cordouan", label: "Cordouan by day, its tower close", query: "Cordouan", when: DAY, look: {} },
];
const only = process.env.PHC_VIEWS?.split(",");
const VIEWS = (only ? ALL.filter((v) => only.includes(v.key)) : ALL).filter((v) => !HALF_ONLY || v.when === NIGHT);

type Prof = { frames: number; sum: number; passes: Record<string, number>; w: number; h: number };
type Side = { lever: string; prof: Prof; gpu: { p50: number; p95: number; n: number; fps: number }; state: Record<string, unknown> };

describe.skipIf(!E2E)("lighthouses: the GPU's cost pass by pass", () => {
  let app: App;
  const results: { view: string; sides: Side[] }[] = [];

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true });
    app.steps(VIEWS.map((v) => v.label));
    app.estimate(VIEWS.length * 120);
    await app.waitFor("!!__bh.lighthouses && !!__bh.game", 60_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0, weather: "fair", wind: 0, earthClouds: 0 }); __bh.game.set("lighthouses", true); __bh.game.set("lighthouseBeams", true); return 1; })()`,
    );
    // (the glints' A/B: the custom weather's 10 m/s wind, the sea's waves drawn — clear air, no rain)
    if (GLINTS)
      await app.js(
        `(() => { __bh.game.set("weather", "custom"); __bh.game.set("wxSpeed", 10); __bh.game.set("wxVisibility", 30000); __bh.game.set("wxFogTop", 0); __bh.game.set("wxRain", 0); __bh.touch(); return 1; })()`,
      );
  }, 180_000);

  afterAll(async () => {
    await Bun.write(`${OUT}/phc-${SIDE}.json`, JSON.stringify({ side: SIDE, scale: SCALE, results }, null, 1));
    app?.close();
    stopServer();
  });

  const set = (k: string, v: boolean) => app.js(`(() => { __bh.game.set(${JSON.stringify(k)}, ${v}); __bh.touch(); return 1; })()`);
  const settle = async () => {
    await app.settled(90_000).catch((e) => console.log(`  (not settled: ${(e as Error).message})`));
    await Bun.sleep(2000);
  };

  for (const v of VIEWS)
    test(
      v.label,
      async () => {
        await app.step(v.label);
        const hit = await app.js<{ id: string }[]>(`__bh.lighthouses.find(${JSON.stringify(v.query)}, 1)`);
        expect(hit?.length).toBe(1);
        const id = hit[0]!.id;
        await app.js(`(() => { __bh.game.setDate(${JSON.stringify(v.when)}); __bh.touch(); return 1; })()`);
        await set("lighthouses", true);
        await set("lighthouseBeams", true);
        const why = await app.js<string | null>(`__bh.lighthouses.look(${JSON.stringify(id)}, ${JSON.stringify(v.look)})`);
        expect(why).toBeNull();
        await app.js(`(() => { __bh.forceScale(${SCALE}); __bh.touch(); return 1; })()`);
        await settle();
        const night = v.when === NIGHT;
        const half = (on: boolean) => app.js(`(() => { __bh.renderer.lighthouseBeamsHalf = ${on}; __bh.touch(); return 1; })()`);
        const levers: [string, () => Promise<unknown>][] = HALF_ONLY
          ? []
          : [
              ["on", () => set("lighthouses", true)],
              ["off", () => set("lighthouses", false)],
              ["off2", async () => {}],
              ["on2", () => set("lighthouses", true)],
            ];
        if (night && !HALF_ONLY)
          levers.push(["beams-off", () => set("lighthouseBeams", false)], ["beams-on", () => set("lighthouseBeams", true)]);
        // (20 Dec 2026: the beams at half resolution vs whole — B A A B, the two « half » and the two « full » the A/A)
        const rr = (k: string, on: boolean) => app.js(`(() => { __bh.renderer.${k} = ${on}; __bh.touch(); return 1; })()`);
        if (night && GLINTS)
          levers.push(
            ["waves", () => rr("lighthouseGlintWaves", true)],
            ["stat", () => rr("lighthouseGlintWaves", false)],
            ["stat2", async () => {}],
            ["waves2", () => rr("lighthouseGlintWaves", true)],
            ["glints-off", () => rr("lighthouseGlintsOn", false)],
            ["glints-on", () => rr("lighthouseGlintsOn", true)],
          );
        else if (night)
          levers.push(["half", () => half(true)], ["full", () => half(false)], ["full2", async () => {}], ["half2", () => half(true)]);
        const sides: Side[] = [];
        for (const [lever, apply] of levers) {
          await apply();
          await settle();
          const prof = await app.js<Prof>(passesJs(40));
          const gpu = await gpuTimes(app);
          const state = await app.js<Record<string, unknown>>(
            `(() => { const s = __bh.lighthouses.state(); return { on: s.on, beams: s.beams, lamps: s.lamps, towers: s.towers, heritage: s.heritage, masks: s.masks, beamsDrawn: s.beamsDrawn, sunAlt: s.sunAlt }; })()`,
          );
          await app.shot(`${OUT}/${SIDE}-${v.key}-${lever}.png`);
          const lh = Object.fromEntries(Object.entries(prof.passes).filter(([k]) => /lighthouse/.test(k)));
          console.log(
            `  [${v.key} ${lever}] sum ${prof.sum} ms (${prof.frames} f, ${prof.w}×${prof.h}) gpu p50 ${gpu.p50} p95 ${gpu.p95} · ${JSON.stringify(lh)} · ${JSON.stringify(state)}`,
          );
          sides.push({ lever, prof, gpu, state });
          expect(prof.frames).toBeGreaterThanOrEqual(20);
        }
        results.push({ view: v.key, sides });
        // (the witnesses: the beams' pass at night only with the beams on; none with the lighthouses off)
        const by = (l: string) => sides.find((s) => s.lever === l)!;
        if (!HALF_ONLY) {
          expect(by("off").prof.passes["lighthouse lamps"] ?? 0).toBe(0);
          expect(by("off").prof.passes["lighthouse beams"] ?? 0).toBe(0);
        }
        if (night && !HALF_ONLY) {
          expect(by("on").prof.passes["lighthouse beams"]).toBeGreaterThan(0);
          expect(by("beams-off").prof.passes["lighthouse beams"] ?? 0).toBe(0);
        }
        // (the half's witnesses: « lighthouse beams: up » drawn at half resolution only)
        // (the glints' witnesses: their pass drawn when on, none when off)
        if (night && GLINTS) {
          expect(by("glints-on").prof.passes["lighthouse glints"]).toBeGreaterThan(0);
          expect(by("glints-off").prof.passes["lighthouse glints"] ?? 0).toBe(0);
        } else if (night) {
          expect(by("half").prof.passes["lighthouse beams: up"]).toBeGreaterThan(0);
          expect(by("full").prof.passes["lighthouse beams: up"] ?? 0).toBe(0);
          await half(true);
        }
      },
      10 * 60_000,
    );

  test("no GPU error", async () => {
    expect(await app.js<number>(`__bh.renderer.gpuErrors`)).toBe(0);
  });
});
