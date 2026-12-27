import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "../lib/app";

// What a launch's effects cost (PLAN-NAVETTE N6c, N6d): the same frozen instants with and without them, alternated, the whole frame's GPU
// time end to end (perf.gpuFrameMs), medians over ABBA rounds — the pad drowned in smoke seen from 330 m and from inside the cloud, the
// climb seen from about the craft, the column seen from the sea, the pad before the count (nothing on: 0 expected, the negative witness).
// The player's own settings. Duration: ~1 min on the M1 Max. Learnt: the worst instant's cost, against the plan's budget (6 ms, 3 far off).
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;

const AT: [name: string, t: number, view: string][] = [
  ["le pas, avant le compte", -30, `P.eye = { from: [330, 210, 30], at: [0, 0, 60] }`],
  ["l'eau et les étincelles, à 100 m", -8, `P.eye = { from: [70, -75, 30], at: [0, -3, 28] }`],
  ["le nuage, à 390 m, T+6", 6, `P.eye = { from: [330, 210, 30], at: [0, 0, 110] }`],
  // (the flames mirrored in the waves, the shore lit under the horizon)
  ["la mer et son reflet, à 1,7 km, T+8", 8, `P.eye = { from: [1250, 1150, 6], at: [0, 0, 70] }`],
  ["dans le nuage, T+9", 9, `P.eye = { from: [60, 150, 15], at: [0, 0, 60] }`],
  // (the sky's clouds lit by the flames: overcast for this one, seen from the lagoon)
  ["les nuages allumés, T+16", 16, `S.weather = "overcast"; P.eye = { from: [1500, 1300, 8], at: [0, 0, 900] }`],
  [
    "autour de la navette, T+20",
    20,
    `S.weather = "fair"; P.eye = null; S.shipMount = "around"; Object.assign(c.outside, { yaw: 40, pitch: 6, dist: 230 })`,
  ],
  ["la colonne, de la mer, T+30", 30, `P.eye = { from: [3200, 3600, 3], at: [0, 0, 1600] }`],
  ["l'anneau de Mach 1, T+49", 49, `P.eye = null; S.shipMount = "around"; Object.assign(c.outside, { yaw: 80, pitch: 6, dist: 160 })`],
];

describe.skipIf(!E2E)("the launch's effects' cost", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      width: 1440,
      height: 810,
      tiles: true,
    });
    app.steps(["le pas prêt", "mesures alternées"]);
    await app.waitFor(
      `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k])`,
      90_000,
    );
    await app.js(
      `(() => { __bh.freeze(true); __bh.settings.fpsCap = "off"; __bh.game.pad("start", { from: 31 }); __bh.step(1 / 30); return 1; })()`,
    );
    await app.settled(60_000).catch(() => {});
    await app.waitFor(`__bh.renderer.launchFxRenderer?.ready ?? true`, 20_000);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  test("with and without, alternated", async () => {
    const out: Record<string, number> = {};
    for (const [name, t, view] of AT) {
      await app.js(`(async () => { const c = __bh.camera, P = c.pads, S = __bh.settings, T = () => c.ascent ? c.ascent.t : (P.count?.t ?? 0);
        S.shipMount = "free"; ${view}; __bh.refresh(); let i = 0;
        while (T() < ${t}) { __bh.step(1 / 30); if (i++ % 20 === 19) await new Promise(requestAnimationFrame); }
        for (let k = 0; k < 45; k++) { __bh.step(1 / 120); await new Promise(requestAnimationFrame); } return 1; })()`);
      await app.settled(2500).catch(() => {});
      const g: Record<"on" | "off", number[]> = { on: [], off: [] };
      // (FXC_SEA=1: against the same without the flames in the water)
      const lever = process.env.FXC_SEA === "1" ? "R.launchFxRenderer.seaOff" : "R.launchFxOff";
      for (const v of ["on", "off", "off", "on", "on", "off"] as const)
        g[v].push(
          await app.js<number>(`(async () => { const R = __bh.renderer; ${lever} = ${v === "off"}; R.prof.enabled = false; const a = [], t0 = performance.now();
            while (performance.now() - t0 < 900) { __bh.touch(); await new Promise(requestAnimationFrame); if (performance.now() - t0 > 300) a.push(__bh.game.perf({ gpu: true }).gpuFrameMs); }
            ${lever} = false; return a.sort((x, y) => x - y)[a.length >> 1]; })()`),
        );
      // (its computed passes one by one; its drawn ones, on this tiled GPU, are stamped with the frame's waits: left out)
      const passes = await app.js<
        { label: string; ms: number }[]
      >(`(async () => { const p = __bh.renderer.prof; p.enabled = true; p.every = 1;
        for (let k = 0; k < 40; k++) { __bh.touch(); await new Promise(requestAnimationFrame); }
        const t = p.table(); p.enabled = false; return t.filter((x) => /^launch: (volume|smoke|far)/.test(x.label)); })()`);
      console.log("      ", passes.map((p) => `${p.label.slice(8)} ${p.ms.toFixed(2)}`).join(" · "));
      out[name] = med(g.on) - med(g.off);
      console.log(
        `    ${name.padEnd(36)} ${med(g.on).toFixed(1)} contre ${med(g.off).toFixed(1)} ms : ${out[name]!.toFixed(1)} ms   ${g.on.map((x) => x.toFixed(1)).join(" ")} | ${g.off.map((x) => x.toFixed(1)).join(" ")}`,
      );
    }
    expect(Math.abs(out[AT[0]![0]]!)).toBeLessThan(1.5);
  }, 200_000);
});
