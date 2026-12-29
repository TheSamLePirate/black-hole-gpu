import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
// The near sea (docs/PLAN-MER-PROCHE-AAA.md, src/sea/near-sea.ts) in the game: off the Almanarre (Hyères), a 1.6 m swell of 10 s
// imposed; the free camera at the water's edge, in the breakers, over the bar and under water. Each view: the water drawn (its state),
// no GPU error, a shot, the frame's GPU time with it and without. What a pass teaches: the module loads, runs on the game's device and
// stands in its image; a failure: the state says which step it stopped at.
// Duration: ~2 min. NEAR_VIEWS=edge,under: some of them; NEAR_COST=0: no timings; NEAR_JS: a file of page code run at each view,
// its answer printed.
afterAll(stopServer);
const OUT = process.env.NEAR_OUT ?? "remote-results/near-sea";
/** metres off the shore, height over the sea [m], the heading's turn from the open sea [°], pitch [°] */
const VIEWS: Record<string, [number, number, number, number]> = {
  edge: [-3, 2.8, 22, -9],
  along: [6, 2.2, 78, -7],
  breakers: [34, 1.6, 60, -1],
  drone: [-25, 40, 15, -26],
  under: [120, -1.9, 25, 3],
  // (on foot, there: the walker wades)
  foot: [7, 0, 60, 0],
};
/** the beach: a place on it, the open sea's heading there [°] */
const BEACH = { lat: 43.0669, lon: 6.1296, sea: 268 };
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
      const at = async (lat: number, lon: number, altM: number, heading: number, pitch: number) => {
        const why = await app.js(`__bh.viewAt(${lat}, ${lon}, { altM: ${altM}, heading: ${heading}, pitch: ${pitch}, fov: 55 }) ?? null`);
        if (why) throw new Error(`viewAt: ${why}`);
      };
      /** the place so far off the shore, on the line from the beach to the open sea */
      const offShore = async (off: number) => {
        const p = await app.js<[number, number] | null>(`(() => {
          const c = __bh.renderer.nearSea.coast, A = c.anchor, R = Math.PI / 180, a = ${BEACH.sea} * R;
          const x0 = (${BEACH.lon} * R - A.lon) * A.east, z0 = -(${BEACH.lat} * R - A.lat) * A.north;
          let best = null, least = 1e9, from = 900;
          while (from > -200 && c.toShore(x0 + Math.sin(a) * from, z0 - Math.cos(a) * from) > 0) from -= 1;
          for (let s = from - 60; s < from + 600; s += 0.5) { const x = x0 + Math.sin(a) * s, z = z0 - Math.cos(a) * s, d = Math.abs(c.toShore(x, z) - ${off}); if (d < least) { least = d; best = [x, z]; } }
          return best && [(A.lat - best[1] / A.north) / R, (A.lon + best[0] / A.east) / R]; })()`);
        if (!p) throw new Error("no shore found");
        return p;
      };
      const place = async ([off, h, turn, pitch]: [number, number, number, number]) => {
        const p = await offShore(off);
        await at(p[0], p[1], h + geoid, BEACH.sea + turn, pitch);
      };
      /** the walker put on the dry sand, then walked to so far off the shore */
      const walk = async (off: number, turn: number) => {
        const from = await offShore(-6),
          to = await offShore(off);
        const why = await app.js(`__bh.camera.character.start("earth", ${from[0]}, ${from[1]}) ?? null`);
        if (why) throw new Error(`walk: ${why}`);
        const r = await app.js<{ off: number; bed: number; state: string; at: number; stopped: string | null }>(`(async () => {
          const c = __bh.camera.character, R = __bh.renderer, n = R.nearSea, D = Math.PI / 180, f = () => new Promise((q) => requestAnimationFrame(q));
          const t0 = performance.now(); while (performance.now() - t0 < 20000 && !(n.drawn && n.share >= 1 && performance.now() - t0 > 2500)) { __bh.touch(); await f(); }
          // (east and north there, body-fixed: the way to the mark; then he turns along the shore)
          const la = ${from[0]} * D, lo = ${from[1]} * D, a = Math.atan2((${to[1]} - ${from[1]}) * Math.cos(la), ${to[0]} - ${from[0]});
          const way = (a) => { const e = [-Math.sin(lo), Math.cos(lo), 0], m = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)]; return e.map((x, k) => x * Math.sin(a) + m[k] * Math.cos(a)); };
          const geo = () => { const [x, y, z] = c.q, p = Math.hypot(x, y); return [Math.atan2(z, p * (1 - 0.00669438)), Math.atan2(y, x)]; };
          const off = () => { const [la, lo] = geo(), A = n.coast.anchor; return n.coast.toShore((lo - A.lon) * A.east, -(la - A.lat) * A.north); };
          c.heading = way(a); c.yaw = 0; let stopped = null; const t1 = performance.now();
          while (performance.now() - t1 < 25000 && off() < ${off}) { stopped = c.move(1, 0, 0.3) ?? stopped; __bh.touch(); await f(); }
          c.heading = way(a + ${turn} * D); c.move(0.6, 0, 1.2); const t2 = performance.now(); while (performance.now() - t2 < 1000) { __bh.touch(); await f(); }
          const [la2, lo2] = geo(); return { off: +off().toFixed(2), bed: +(n.groundAt(la2, lo2) ?? NaN).toFixed(2), state: n.state, at: Math.round(t2 - t1), stopped }; })()`);
        console.log(JSON.stringify({ walk: r }));
        // (he wades: past the water's edge, on the bed under the sea's level)
        expect(r.off).toBeGreaterThan(off - 1.5);
        expect(r.bed).toBeLessThan(0);
      };
      const stats = () => app.js<Stats | null>(`(() => { __bh.touch(); return __bh.renderer.nearSea?.stats() ?? null; })()`);
      const wanted = process.env.NEAR_VIEWS?.split(",");
      let first = true,
        geoid = 0;
      for (const [name, v] of Object.entries(VIEWS)) {
        if (wanted && !wanted.includes(name)) continue;
        // (viewAt's height is over the ellipsoid: the sea's own there is asked of the game once the camera is there)
        if (first) {
          await at(BEACH.lat, BEACH.lon - 0.0006, 60, BEACH.sea, -10);
          await app
            .dataSettled(`near sea ${name}`, { maxMs: 90_000 })
            .catch((e) => console.log(`(not settled: ${String(e).slice(0, 200)})`));
          const hc = await app.js<number>(
            "(async () => { for (let i = 0; i < 6; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return __bh.renderer.seaSurf?.hc ?? NaN; })()",
          );
          expect(Number.isFinite(hc)).toBe(true);
          geoid = 60 - hc;
          first = false;
        }
        if (name === "foot") await walk(v[0], v[2]);
        else await place(v);
        const t0 = Date.now();
        let st = await stats();
        while (Date.now() - t0 < 45_000 && !(st?.state === "drawn" && st.share >= 1)) {
          await Bun.sleep(400);
          st = await stats();
        }
        // (the coast read on the relief that is in now)
        const read = () =>
          app.js<boolean>(
            "(() => { const n = __bh.renderer.nearSea; __bh.touch(); return n.stamp === __bh.renderer.earthTiles.stamp && n.coast.idle; })()",
          );
        for (let since = Date.now(); Date.now() - since < 25_000 && !(await read()); ) await Bun.sleep(300);
        await Bun.sleep(3000);
        st = await stats();
        console.log(
          JSON.stringify({
            name,
            ms: Date.now() - t0,
            state: st?.state,
            share: st?.share,
            sea: st?.sea,
            under: st?.under,
            hc: await app.js("__bh.renderer.seaSurf?.hc"),
          }),
        );
        await app.shot(`${OUT}/${name}.png`);
        if (process.env.NEAR_JS) console.log(JSON.stringify(await app.js(await Bun.file(process.env.NEAR_JS).text())));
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
            console.log(
              JSON.stringify({
                name,
                near: on,
                images: s.length,
                p50: s[s.length >> 1],
                p95: s[Math.floor(s.length * 0.95)],
                passes: r.passes,
              }),
            );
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
