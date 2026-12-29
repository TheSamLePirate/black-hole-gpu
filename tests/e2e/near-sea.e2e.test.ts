import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
// The near sea (docs/PLAN-MER-PROCHE-AAA.md, src/sea/near-sea.ts) in the game: off the Almanarre (Hyères), a 1.6 m swell of 10 s
// imposed; the free camera at the water's edge, in the breakers, over the bar and under water. Each view: the water drawn (its state),
// no GPU error, a shot, the frame's GPU time with it and without. What a pass teaches: the module loads, runs on the game's device and
// stands in its image; a failure: the state says which step it stopped at.
// Duration: ~2 min. NEAR_VIEWS=edge,under: some of them; NEAR_COST=0: no timings.
afterAll(stopServer);
const OUT = process.env.NEAR_OUT ?? "remote-results/near-sea";
/** place [°], height over the sea [m], heading and pitch [°] */
const VIEWS: Record<string, [number, number, number, number, number]> = {
  edge: [43.0669, 6.1296, 2.6, 250, -9],
  along: [43.0669, 6.1294, 2.4, 345, -7],
  breakers: [43.0669, 6.1285, 1.9, 300, -2],
  drone: [43.0665, 6.1302, 38, 285, -24],
  under: [43.0669, 6.1272, -1.9, 285, 2],
};
interface Stats {
  state: string;
  share: number;
  sea: number;
  under: number | null;
}
test.skipIf(!E2E)(
  "the near sea off the Almanarre: the edge, the breakers, under water",
  async () => {
    const app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true });
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, weather: "fair", earthClouds: 0.25 });
        __bh.game.setDate("2026-07-10T15:30:00Z");
        __bh.renderer.seaOverride = { wind: { hs: 0.4, tp: 3.5, to: 0.785 }, swell: { hs: 1.6, tp: 10, to: 1.2 }, source: "marine" };
        document.body.classList.add("hide-ui"); return 1; })()`);
      const place = async (v: [number, number, number, number, number], h = v[2]) => {
        const why = await app.js(`__bh.viewAt(${v[0]}, ${v[1]}, { altM: ${h}, heading: ${v[3]}, pitch: ${v[4]}, fov: 55 }) ?? null`);
        if (why) throw new Error(`viewAt: ${why}`);
      };
      const stats = () => app.js<Stats | null>(`(() => { __bh.touch(); return __bh.renderer.nearSea?.stats() ?? null; })()`);
      const wanted = process.env.NEAR_VIEWS?.split(",");
      let first = true,
        geoid = 0;
      for (const [name, v] of Object.entries(VIEWS)) {
        if (wanted && !wanted.includes(name)) continue;
        // (viewAt's height is over the ellipsoid: the sea's own there is asked of the game once the camera is there)
        await place(v, first ? 60 : v[2] + geoid);
        if (first) {
          await app.dataSettled(`near sea ${name}`, { maxMs: 90_000 }).catch((e) => console.log(`(not settled: ${String(e).slice(0, 200)})`));
          const hc = await app.js<number>("(async () => { for (let i = 0; i < 6; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return __bh.renderer.seaSurf?.hc ?? NaN; })()");
          expect(Number.isFinite(hc)).toBe(true);
          geoid = 60 - hc;
          await place(v, v[2] + geoid);
          first = false;
        }
        const t0 = Date.now();
        let st = await stats();
        while (Date.now() - t0 < 45_000 && !(st?.state === "drawn" && st.share >= 1)) {
          await Bun.sleep(400);
          st = await stats();
        }
        await Bun.sleep(3500);
        st = await stats();
        console.log(JSON.stringify({ name, ms: Date.now() - t0, state: st?.state, share: st?.share, sea: st?.sea, under: st?.under, hc: await app.js("__bh.renderer.seaSurf?.hc") }));
        await app.shot(`${OUT}/${name}.png`);
        expect(st?.state).toBe("drawn");
        if (process.env.NEAR_COST !== "0")
          for (const on of [true, false]) {
            const r = await app.js<{ gpu: number[]; passes: [string, number][] }>(`(async () => {
              const R = __bh.renderer, f = () => new Promise((q) => requestAnimationFrame(q)); R.nearSea.on = ${on};
              const t1 = performance.now(); while (performance.now() - t1 < 1500) { __bh.touch(); await f(); }
              const gpu = []; let last = R.completedFrames; const t0 = performance.now();
              while (performance.now() - t0 < 3500) { __bh.touch(); await f(); if (R.completedFrames !== last) { last = R.completedFrames; gpu.push(+R.lastGpuMs.toFixed(2)); } }
              const passes = (R.prof?.table?.() ?? []).filter((p) => p.ms > 0.15).sort((a, b) => b.ms - a.ms).slice(0, 40).map((p) => [p.label, +p.ms.toFixed(2)]);
              return { gpu, passes }; })()`);
            const s = [...r.gpu].sort((a, b) => a - b);
            console.log(JSON.stringify({ name, near: on, images: s.length, p50: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)], passes: r.passes }));
            if (!on) await app.shot(`${OUT}/${name}-before.png`);
            await app.js("__bh.renderer.nearSea.on = true");
          }
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  600_000,
);
