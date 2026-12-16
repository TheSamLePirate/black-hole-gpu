import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { $ } from "bun";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";

// tool-media — D27 → D32 (PLAN-REGLAGES-MACHINES, Q20, 16 Dec 2026): stage 0's looks — Sam chose the mesh in lines among his mock-ups
// (D32), its edges each drawn once and thinned before the relief is read, the Earth's coastlines and borders over it. For each look
// (`__bh.loads.setStage0Style`: 0 the graticule alone, 1 the mesh in lines — the default), in four scenes (the Earth from orbit, an
// F-35 at 600 m over Edwards, an F-35 at 3 000 m off Toulon — the coast in view —, Gargantua), the wait forced (`loads.missKernels`),
// the frame shot while stage 0 stands in; its GPU cost read from the profiler (« stage 0 », « stage 0 wire ») when the device times
// its passes. The plate: rows the looks, columns the scenes → docs/progress/reglages-machines/d32-filaire-contours-2026-12-16.jpg
// (D27's mock-ups: d27-filaire-maquettes-2026-12-16.jpg, kept).
// Asserted only what makes a shot valid: stage 0 drawing at the shot, the mesh's lines drawn in the low flights (style 1), the Earth's
// outlines loaded, 0 JS error.
// Done when: 8 shots, the plate, the costs in remote-results/stage0-styles/costs.json.
// Duration: ~3 min on this Mac, headless.

const OUT = "remote-results/stage0-styles";
const PLATE = "docs/progress/reglages-machines/d32-filaire-contours-2026-12-16.jpg";
const KERNELS_IN =
  "(() => { const c = __bh.renderer.frameCompleteness(); return c.complete && c.standIns.length === 0 && !__bh.renderer.skyWaiting && __bh.renderer.sceneFresh; })()";
const STYLES = ["grid", "mesh"] as const;

const SCENES: { id: string; set: string; low?: boolean; free?: boolean }[] = [
  // (the free camera taken — wait-rail's way —: in the preset's spacecraft the wait shuts its shutters over the world (C3) and the
  // looks would not show)
  { id: "orbit", free: true, set: `__bh.preset("Earth: the Himalaya from orbit");` },
  {
    id: "f35-low",
    low: true,
    set: `__bh.freeze(true); __bh.game.setDate("2026-06-21T18:00:00Z"); __bh.settings.vessel = "f35"; __bh.settings.flightMode = "plane";
      __bh.settings.wind = 0; for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      __bh.game.flyAt(34.905, -117.884, 600, 90, 200); __bh.settings.shipMount = "cockpit";
      for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.freeze(false); __bh.refresh(); __bh.camera.viewReset();
      const c = __bh.camera; c.pilot.throttle = 0.7; c.pilot.engineNow = 0.7;`,
  },
  {
    // (off Toulon, heading west at 3 000 m: the coast and the Hyères islands in view — D32's coasts over the mesh)
    id: "f35-toulon",
    low: true,
    set: `__bh.freeze(true); __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.vessel = "f35"; __bh.settings.flightMode = "plane";
      __bh.settings.wind = 0; for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      __bh.game.flyAt(42.95, 6.3, 3000, 300, 200); __bh.settings.shipMount = "cockpit";
      for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.freeze(false); __bh.refresh(); __bh.camera.viewReset();
      const c = __bh.camera; c.pilot.throttle = 0.7; c.pilot.engineNow = 0.7;`,
  },
  {
    id: "gargantua",
    free: true,
    set: `__bh.preset("Interstellar: along the disk (the film's close pass)"); __bh.game.warp(1);`,
  },
];

interface Cost {
  scene: string;
  style: string;
  stage0Ms: number | null;
  prepMs: number | null;
  wireMs: number | null;
  frames: number;
  wireNow: boolean;
}

describe.skipIf(!E2E)("stage 0's looks (D32): the graticule alone, the mesh in lines with the Earth's outlines — shots and costs", () => {
  let app: App;
  const costs: Cost[] = [];
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.waitFor("__bh.loads.stage0().ready", 10_000);
    await app.waitFor("__bh.loads.stage0().outlines", 20_000);
  }, 120_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  for (const sc of SCENES)
    test(`${sc.id}: each look while stage 0 stands in`, async () => {
      await app.js(`(() => { ${sc.set} return 1; })()`);
      if (sc.free) {
        await Bun.sleep(1000);
        const why = await app.js<string | null>(`__bh.mode.set("free")`);
        if (why) console.log(`  ${sc.id}: free camera refused: ${why}`);
        await app.waitFor(`__bh.mode.get() === "free"`, 10_000);
      }
      if ((await app.waitOptional(KERNELS_IN, 60_000)) === null) console.log(`  ${sc.id}: kernels not all in at 60 s`);
      if (sc.low) await app.dataSettled(`${sc.id}: the place's data`, { maxMs: 90_000 });
      await Bun.sleep(1000);
      await app.shot(`${OUT}/${sc.id}-scene.png`);
      for (let s = 0; s < STYLES.length; s++) {
        await app.js(`(__bh.loads.setStage0Style(${s}), true)`);
        // (the mesh's lines' pipeline asked by the look: compiled before the wait it draws in)
        if (s === 1 && sc.low) await app.waitFor("__bh.loads.stage0().wire.ready", 60_000);
        await app.js("(__bh.loads.missKernels(4000), true)");
        await app.waitFor("__bh.loads.stage0().now", 5_000);
        // (the profiler on — every frame — over a second of the wait: the stage's passes timed if the device has timestamps)
        await app.js("(() => { const r = __bh.renderer; r.prof.enabled = true; r.prof.every = 1; r.prof.reset(); return 1; })()");
        await Bun.sleep(1200);
        const st = await app.js<{ now: boolean; wireNow: boolean; style: number }>("__bh.loads.stage0()");
        await app.snap(`${OUT}/${sc.id}-${s}-${STYLES[s]}.png`);
        const t = await app.js<{ label: string; ms: number; n: number }[]>(
          "(() => { const r = __bh.renderer; const t = r.prof.table().filter((p) => p.label.startsWith('stage 0')).map((p) => ({ label: p.label, ms: p.ms, n: p.n })); r.prof.enabled = false; return t; })()",
        );
        const of = (label: string) => t.find((p) => p.label === label);
        const c: Cost = {
          scene: sc.id,
          style: STYLES[s]!,
          stage0Ms: of("stage 0")?.ms ?? null,
          prepMs: of("stage 0 wire prep")?.ms ?? null,
          wireMs: of("stage 0 wire")?.ms ?? null,
          frames: of("stage 0")?.n ?? 0,
          wireNow: st.wireNow,
        };
        costs.push(c);
        console.log(
          `  ${sc.id} · ${STYLES[s]}: stage 0 now ${st.now}, style ${st.style}, mesh lines ${st.wireNow}; GPU stage 0 ${c.stage0Ms?.toFixed(3) ?? "not timed"} ms, wire prep ${c.prepMs?.toFixed(3) ?? "—"} ms, wire ${c.wireMs?.toFixed(3) ?? "—"} ms (${c.frames} frames)`,
        );
        expect(st.now).toBe(true);
        expect(st.style).toBe(s);
        // (the low flight's mesh in lines: the raster's own triangles drawn again — not the globe's stand-in)
        if (s === 1 && sc.low) expect(st.wireNow).toBe(true);
        await app.waitFor("!__bh.loads.stage0().now && !__bh.loads.stage0().fading", 10_000);
      }
      await app.js("(__bh.loads.setStage0Style(1), true)");
    }, 300_000);

  test("the plate: rows the looks, columns the scenes; the costs written", async () => {
    writeFileSync(`${OUT}/costs.json`, JSON.stringify(costs, null, 1));
    const inputs = STYLES.flatMap((_, s) => SCENES.flatMap((sc) => ["-i", `${OUT}/${sc.id}-${s}-${STYLES[s]}.png`]));
    const n = STYLES.length * SCENES.length;
    const scale = Array.from({ length: n }, (_, k) => `[${k}:v]scale=640:400[v${k}]`).join(";");
    const layout = Array.from({ length: n }, (_, k) => `${(k % SCENES.length) * 640}_${Math.floor(k / SCENES.length) * 400}`).join("|");
    const stack = `${Array.from({ length: n }, (_, k) => `[v${k}]`).join("")}xstack=inputs=${n}:layout=${layout}`;
    await $`/opt/homebrew/bin/ffmpeg -y -loglevel error ${inputs} -filter_complex ${`${scale};${stack}`} -q:v 3 ${PLATE}`;
    console.log(`  plate → ${PLATE}`);
    expect(await Bun.file(PLATE).exists()).toBe(true);
    expect(app.cdp.errors).toEqual([]);
  }, 60_000);
});
