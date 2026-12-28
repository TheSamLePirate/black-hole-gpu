import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { readPng } from "../lib/png";

// The Sun in the sky of an orbit: drawn on every image (docs/PLAN-NAVETTE-HELICOPTERES.md — the film « ATLANTIS » had it missing on 18 of
// 144 images from the payload bay). The Shuttle's scene by the station, the Sun near the middle of the view from outside, the flight played
// image by image: on each, the brightest pixel of the Sun's place, and how the renderer draws it (its disc's own rectangle, or the sky's rays).
// What a pass says: the Sun is there on each of the 48 images; its witness, the disc left to the sky's sparse rays (sparseDiscs), misses it on
// some. A fail names the images.
// SSU_OUT (remote-results/shuttle-sun). Duration: ~1 min on the M1 Max.

const OUT = process.env.SSU_OUT ?? "remote-results/shuttle-sun";
const N = 48;
/** SSU_LOW: the lowest the view from outside may stand [°] — 4 on a ground, or it is under it */
const LOW = Number(process.env.SSU_LOW ?? -90);
/** SSU_SCENE: another of the game's scenes — the Moon's sky takes the same way */
const SCENE = process.env.SSU_SCENE ?? "Earth: the Space Shuttle docking to the ISS";
/** a ray in so many pixels a side: the coarsest the game takes by itself when an orbit's image costs too much */
const BLOCK = Number(process.env.SSU_BLOCK ?? 8);
describe.skipIf(!E2E)("the Sun, from orbit", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1280, height: 720, tiles: true });
    app.steps(["en orbite", "image par image"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  test("is on every image", async () => {
    await app.step("en orbite");
    await app.js(`(() => { Object.assign(__bh.settings, { weather: "fair", traffic: false, dynamicResolution: false, pixelRatio: 1, realtimeSubsampling: ${BLOCK}, dof: false });
      __bh.game.preset(${JSON.stringify(SCENE)}); return 1; })()`);
    await app.waitFor("!!__bh.renderer.ship.meshes[__bh.fleet.active]", 60_000);
    await app.settled(60_000);
    // (the orbit's morning: the Sun over the Earth's edge, wherever the scene began)
    await app.js(
      `(() => { document.body.classList.add("hide-ui"); __bh.freeze(true); __bh.settings.shipMount = "around"; __bh.refresh(); return 1; })()`,
    );
    // (the Sun brought near the middle: the renderer's own places of the discs — skyDiscs —, the view from outside turned till it is there)
    const at = await app.js<{ x: number; y: number; r: number; best: number[]; v: number }>(`(async () => {
      const o = __bh.camera.outside, sun = () => __bh.renderer.skyDiscs.find((d) => !d.moon);
      const go = async (y, p) => { o.yaw = y; o.pitch = p; for (let k = 0; k < 3; k++) { __bh.step(1 / 600); __bh.touch(); await new Promise(requestAnimationFrame); } const s = sun(); return s ? Math.hypot(s.x, s.y) : 99; };
      let best = [99, 0, 0];
      for (let y = -180; y < 180; y += 20) for (let p = -80; p <= 80; p += 20) { const v = await go(y, p); if (v < best[0]) best = [v, y, p]; }
      for (const [w, d] of [[12, 4], [3, 1]]) { const [, y0, p0] = best; for (let y = y0 - w; y <= y0 + w; y += d) for (let p = p0 - w; p <= p0 + w; p += d) { const v = await go(y, p); if (v < best[0]) best = [v, y, p]; } }
      // (off the craft, which hides the middle)
      __bh.camera.setFov(84); for (let k = 0; k < 40; k++) await go(best[1] + 12, Math.max(best[2] + 9, ${LOW})); const v = await go(best[1] + 12, Math.max(best[2] + 9, ${LOW})); return { ...sun(), best, v }; })()`);
    console.log("the Sun at", JSON.stringify(at));
    expect(Math.hypot(at.x, at.y)).toBeLessThan(0.9);
    // (between two steps the view is still: kept to the game's moving frames, not refined as a photo's)
    await app.js(`(() => { const on = () => { __bh.touch(); requestAnimationFrame(on); }; on(); return 1; })()`);
    const report: Record<string, { i: number; max: number; area: number; discs: number; block: number }[]> = {};
    await app.step("image par image");
    for (const own of [false, true]) {
      await app.js(`(__bh.renderer.sparseDiscs = ${own}, 1)`);
      const seen: (typeof report)[string] = [];
      for (let i = 0; i < N; i++) {
        const s = await app.js<{ x: number; y: number; discs: number; block: number }>(`(async () => {
          __bh.step(1 / 24); for (let k = 0; k < 2; k++) await new Promise(requestAnimationFrame);
          const r = __bh.renderer, d = r.skyDiscs.find((q) => !q.moon); return { x: 0.5 + 0.5 * d.x, y: 0.5 - 0.5 * d.y, discs: r.discsDrawn, block: r.lastBlock }; })()`);
        const f = `${OUT}/${own ? "own" : "sky"}-${String(i).padStart(2, "0")}.png`;
        await app.shot(f);
        const p = readPng(new Uint8Array(await Bun.file(f).arrayBuffer()));
        const cx = Math.round(s.x * p.width),
          cy = Math.round(s.y * p.height);
        let max = 0,
          area = 0;
        for (let y = Math.max(cy - 3, 0); y < Math.min(cy + 4, p.height); y++)
          for (let x = Math.max(cx - 3, 0); x < Math.min(cx + 4, p.width); x++)
            max = Math.max(max, p.data[p.channels * (y * p.width + x) + 1]!);
        for (let y = Math.max(cy - 16, 0); y < Math.min(cy + 17, p.height); y++)
          for (let x = Math.max(cx - 16, 0); x < Math.min(cx + 17, p.width); x++)
            if (p.data[p.channels * (y * p.width + x) + 1]! > 200) area++;
        seen.push({ i, max, area, discs: s.discs, block: s.block });
      }
      report[own ? "own" : "sky"] = seen;
      console.log(
        own ? "own" : "sky",
        "missing",
        JSON.stringify(seen.filter((x) => x.max < 200).map((x) => x.i)),
        JSON.stringify(seen[N - 1]),
      );
    }
    // (its cost: the trace's passes, with and without, in turn)
    const cost = await app.js<number[][]>(`(async () => { const r = __bh.renderer, p = r.prof, out = [[], []]; const e = p.every;
      for (const on of [0, 1, 1, 0, 0, 1, 1, 0]) { r.sparseDiscs = !!on; p.enabled = false; for (let k = 0; k < 20; k++) await new Promise(requestAnimationFrame); p.enabled = true; p.every = 2;
        const t0 = performance.now(); while (performance.now() - t0 < 1500) { __bh.step(1 / 60); await new Promise(requestAnimationFrame); }
        out[on].push(+p.table(40).filter((x) => /^trace/.test(x.label)).reduce((a, x) => a + x.ms, 0).toFixed(2)); }
      p.every = e;
      p.enabled = false; return out; })()`);
    console.log("the trace [ms], without", JSON.stringify(cost[0]), "with", JSON.stringify(cost[1]));
    await Bun.write(`${OUT}/sun.json`, JSON.stringify(report, null, 1));
    // (the witness: left to the sky's rays, a square blob several times larger or smaller from one image to the next; its own rays: the same
    // disc, the first images aside — the light meter's)
    const spread = (k: string) => ((a) => Math.max(...a) / Math.max(Math.min(...a), 1))(report[k]!.slice(8).map((x) => x.area));
    console.log("its largest over its smallest: sky", spread("sky").toFixed(2), "own", spread("own").toFixed(2));
    expect(spread("sky")).toBeGreaterThan(2.5);
    expect(spread("own")).toBeLessThan(1.35);
    expect(report.own!.filter((x) => x.max < 200).map((x) => x.i)).toEqual([]);
  }, 400_000);
});
