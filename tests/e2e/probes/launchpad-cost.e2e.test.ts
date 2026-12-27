import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "../lib/app";

// What the launch pad costs (PLAN-NAVETTE N5): the same view of the Shuttle on 39A with and without its parts, their shadow, their shading,
// the traced image under them — alternated, the whole frame's GPU time end to end (perf.gpuFrameMs), medians over ABBA rounds.
// Duration: ~1 min on the M1 Max. Learnt: each part's share; nothing asserted but that it was measured.
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;

describe.skipIf(!E2E)("the launch pad's cost", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ hash: "scene=game:artemis", width: 1440, height: 810, tiles: true });
    app.steps(["le pas prêt", "mesures alternées"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(() => { Object.assign(__bh.settings, { vessel: "shuttle", dof: false, motionBlur: 0, dynamicResolution: false, pixelRatio: 1.5,
      realtimeSubsampling: 1, fpsCap: "off", weather: "clear", earthClouds: 0, wind: 0, traffic: false }); return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "shuttle" && !!__bh.renderer.ship.shuttleMaps`, 60_000);
    await app.js(
      `(() => { __bh.game.setDate("2026-06-21T14:30:00Z"); __bh.camera.padPlace("lc39a"); __bh.settings.shipMount = "around"; __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`!!__bh.renderer.ship.meshes["shuttle-tank"] && !!__bh.renderer.ship.families.get("pad")?.pipe`, 90_000);
    await app.settled(180_000);
    await Bun.sleep(4000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  const VARIANTS: Record<string, string> = {
    all: "",
    "no pad": "S.debugOthers = (o) => !o.pad",
    "no other pad": "S.debugOthers = (o) => !o.pad || o.pad.id === 0",
    "no pad shadow": "S.debugOthers = (o) => { if (o.pad) o.pad = undefined; return true; }",
    "no shadow": "S.debugSkip.add('shadow')",
    "flat shading": "S.debugFs = 8",
    "no hull": "S.debugSkip.add('hull')",
    "no field": "S.debugOthers = (o) => o.id !== 'lc39-field'",
  };
  test("its parts, alternated", async () => {
    const out: Record<string, number[]> = {};
    const names = Object.keys(VARIANTS);
    for (const round of [names, [...names].reverse(), names, [...names].reverse()])
      for (const n of round) {
        const g =
          await app.js<number>(`(async () => { const S = __bh.renderer.ship; S.debugOthers = null; S.debugFs = 0; S.debugSkip.clear(); ${VARIANTS[n]};
          __bh.renderer.prof.enabled = false; const a = []; const t0 = performance.now(); while (performance.now() - t0 < 1100) { __bh.touch(); await new Promise(requestAnimationFrame); if (performance.now() - t0 > 350) a.push(__bh.game.perf({ gpu: true }).gpuFrameMs); }
          S.debugOthers = null; S.debugFs = 0; S.debugSkip.clear(); return a.sort((x, y) => x - y)[a.length >> 1]; })()`);
        (out[n] ??= []).push(g);
      }
    const base = med(out.all!);
    for (const n of names)
      console.log(
        `    ${n.padEnd(16)} ${med(out[n]!).toFixed(1)} ms  (${(med(out[n]!) - base).toFixed(1)})  ${out[n]!.map((x) => x.toFixed(1)).join(" ")}`,
      );
    expect(base).toBeGreaterThan(0);
  }, 200_000);
  // (N16: the lamps' light on the land about it, by night — launch/flood-renderer.ts —: with and without, from round it, over the grass)
  test("by night, the land under its lamps, alternated", async () => {
    await app.js(`(() => { __bh.game.setDate("2026-06-22T03:30:00Z"); __bh.camera.padPlace("lc39a"); __bh.refresh(); return 1; })()`);
    await app.waitFor(`!!__bh.renderer.padFloodRenderer?.ready`, 30_000);
    for (const [name, yaw, pitch, dist] of [
      ["round it", 38, 4, 190],
      ["over the grass", -60, 40, 420],
    ] as const) {
      await app.js(
        `(() => { Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); __bh.refresh(); return 1; })()`,
      );
      await app.settled(120_000);
      const out: [number[], number[]] = [[], []];
      for (const off of [0, 1, 1, 0, 0, 1, 1, 0, 0, 1])
        out[off as 0 | 1].push(
          await app.js<number>(`(async () => { const r = __bh.renderer; r.padFloodOff = ${!!off}; r.prof.enabled = false; const a = [], t0 = performance.now();
            while (performance.now() - t0 < 1300) { __bh.touch(); await new Promise(requestAnimationFrame); if (performance.now() - t0 > 450) a.push(__bh.game.perf({ gpu: true }).gpuFrameMs); }
            r.padFloodOff = false; return a.sort((x, y) => x - y)[a.length >> 1]; })()`),
        );
      // (the first round thrown away: the view just reached)
      const [on, no] = out.map((a) => med(a.slice(1)));
      console.log(
        `    ${name}: ${on!.toFixed(1)} ms with, ${no!.toFixed(1)} without (${(on! - no!).toFixed(1)})  ${out.map((a) => a.map((x) => x.toFixed(1)).join(" ")).join(" | ")}`,
      );
      expect(no).toBeGreaterThan(0);
    }
  }, 200_000);
});
