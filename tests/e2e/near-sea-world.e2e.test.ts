import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
// The near sea on every kind of shore (docs/PLAN-MER-PROCHE-AAA.md; Sam, 29 Dec 2026: « tous les littoraux de France et du monde »): chalk
// cliffs, granite, the great beaches of the Landes, a bay's flats, a harbour, an atoll, black sand, a fjord, a mangrove coast… The test
// finds the water's edge nearest to each place and which way the sea lies, by the coast the game reads itself, then looks at it from the
// shore and from 45 m up. Each: the water drawn, no higher than its swell can throw it, a bed under it; what the coast is, printed.
// A pass teaches that the rules hold where nobody tuned them; a failure names the shore. Duration: ~5 min (WORLD_SPOTS=etretat,bora: some).
afterAll(stopServer);
const OUT = process.env.WORLD_OUT ?? "remote-results/near-sea-world";
/** a place by the sea [°] */
const SPOTS: Record<string, [number, number]> = {
  etretat: [49.7075, 0.1995],
  raz: [48.0395, -4.7385],
  biarritz: [43.4835, -1.5625],
  pilat: [44.5885, -1.216],
  montsaintmichel: [48.6385, -1.5125],
  nice: [43.6945, 7.266],
  bora: [-16.543, -151.741],
  nazare: [39.6055, -9.0755],
  reynisfjara: [63.4035, -19.0445],
  geiranger: [62.1045, 7.1965],
  copacabana: [-22.9735, -43.184],
  sydney: [-33.8915, 151.2775],
  texel: [53.0395, 4.8575],
  // (clear coasts of the Mediterranean, its seagrass: 30 Dec 2026)
  envau: [43.2022, 5.4988],
  porquerolles: [43.0068, 6.2272],
  palombaggia: [41.5588, 9.3265],
};
test.skipIf(!E2E)(
  "the near sea on every kind of shore",
  async () => {
    const app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true });
    const wrong: string[] = [];
    try {
      await app.js(
        `(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, weather: "fair", earthClouds: 0.25 }); document.body.classList.add("hide-ui"); return 1; })()`,
      );
      const names = process.env.WORLD_SPOTS?.split(",") ?? Object.keys(SPOTS);
      for (const name of names) {
        const [lat, lon] = SPOTS[name]!;
        const t0 = Date.now();
        // (its own mid-morning, a swell from the open sea put in once it is known where that lies)
        const hour = String(((((10 - lon / 15) % 24) + 24) % 24) | 0).padStart(2, "0");
        await app.js(`(() => { __bh.game.setDate("2026-07-10T${hour}:30:00Z"); __bh.renderer.seaOverride = null; return 1; })()`);
        const at = (la: number, lo: number, alt: number, heading: number, pitch: number) =>
          app.js(`__bh.viewAt(${la}, ${lo}, { altM: ${alt}, heading: ${heading}, pitch: ${pitch}, fov: 60 }) ?? null`);
        const height = () =>
          app.js<number>(
            "(async () => { for (let i = 0; i < 8; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return __bh.renderer.seaSurf?.hc ?? NaN; })()",
          );
        await at(lat, lon, 220, 0, -40);
        await app
          .dataSettled(`${name}: the relief`, { maxMs: 60_000 })
          .catch((e) => console.log(`(${name} not settled: ${String(e).slice(0, 160)})`));
        // the edge nearest, the way out to sea there [°], its rock, its depths going out
        const shore = await app
          .js<{ lat: number; lon: number; sea: number; rock: number; off: number; depths: number[]; kd: number } | string>(`(async () => {
          const R = __bh.renderer, f = () => new Promise((q) => requestAnimationFrame(q)), D = Math.PI / 180, t0 = performance.now();
          const here = () => { const c = R.nearSea?.coast, w = c?.window; if (!w) return false; const u = ((${lon} * D - c.anchor.lon) * c.anchor.east) / 4 - w.i, v = (-(${lat} * D - c.anchor.lat) * c.anchor.north) / 4 - w.j; return Math.min(u, v, 512 - u, 512 - v) > 180; };
          for (let i = 0; i < 6; i++) { __bh.touch(); await f(); }
          // (the coast of this place, not the one before's still standing)
          while (performance.now() - t0 < 25000 && !(here() && R.nearSea?.coast?.ready && R.nearSea.stamp === R.earthTiles.stamp && R.nearSea.coast.idle)) { __bh.touch(); await f(); }
          const c = R.nearSea?.coast; if (!c?.ready || !here()) return "no coast read: " + R.nearSea?.state;
          const A = c.anchor, x0 = (${lon} * D - A.lon) * A.east, z0 = -(${lat} * D - A.lat) * A.north; let best = null, least = 1e9;
          for (let dz = -900; dz <= 900; dz += 6) for (let dx = -900; dx <= 900; dx += 6) { const d = Math.hypot(dx, dz); if (d >= least) continue;
            const s = c.toShore(x0 + dx, z0 + dz); if (s > 1 && s < 9) { least = d; best = [x0 + dx, z0 + dz]; } }
          if (!best) return "no shore within 900 m, sea " + c.sea;
          // (the open side: the bearing with the most water ahead over 400 m)
          let sea = 0, most = -1; for (let h = 0; h < 360; h += 10) { let w = 0; for (let s = 10; s <= 400; s += 10) { const q = c.toShore(best[0] + Math.sin(h * D) * s, best[1] - Math.cos(h * D) * s); if (q <= 0) break; w += 1 + Math.min(q, 200) / 200; } if (w > most) { most = w; sea = h; } }
          return { lat: (A.lat - best[1] / A.north) / D, lon: (A.lon + best[0] / A.east) / D, sea, off: Math.round(least), rock: +c.rock(best[0], best[1]).toFixed(2),
            depths: [10, 30, 100, 300, 800].map((s) => +(-c.height(best[0] + Math.sin(sea * D) * s, best[1] - Math.cos(sea * D) * s)).toFixed(1)), kd: +(R.nearSeaView(R.live, __bh.settings)?.sea.look.scattering[2] ?? 0) }; })()`)
          .catch((e) => String(e).slice(0, 200));
        if (typeof shore === "string") {
          console.log(JSON.stringify({ name, shore }));
          wrong.push(`${name}: ${shore}`);
          await app.shot(`${OUT}/${name}-none.png`);
          continue;
        }
        const to = ((shore.sea + 180) * Math.PI) / 180;
        await app.js(
          `(() => { __bh.renderer.seaOverride = { wind: { hs: 0.4, tp: 3.5, to: ${to} }, swell: { hs: 1.5, tp: 10, to: ${to} }, source: "marine" }; __bh.renderer.nearSea.release(); return 1; })()`,
        );
        const report: Record<string, unknown> = { name, ...shore };
        let geoid = 0;
        // (from the edge along the shore; from over the water, back at the land)
        for (const [view, h, out, turn, pitch] of [
          ["edge", 3, 2, 55, -8],
          ["above", 45, 130, 165, -24],
        ] as const) {
          const a = (shore.sea * Math.PI) / 180,
            la = shore.lat + (out * Math.cos(a)) / 111_100,
            lo = shore.lon + (out * Math.sin(a)) / (111_300 * Math.cos((shore.lat * Math.PI) / 180));
          for (let k = 0; k < 3; k++) {
            await at(la, lo, h + geoid, (shore.sea + turn) % 360, pitch);
            const hc = await height();
            if (!Number.isFinite(hc) || Math.abs(hc - h) < 0.3) break;
            geoid += h - hc;
          }
          await app.dataSettled(`${name} ${view}`, { maxMs: 40_000 }).catch(() => console.log(`(${name} ${view}: not settled)`));
          const ready =
            "(() => { const n = __bh.renderer.nearSea; __bh.touch(); return n.state === 'drawn' && n.share >= 1 && n.settled && n.stamp === __bh.renderer.earthTiles.stamp; })()";
          for (const since = Date.now(); Date.now() - since < 30_000 && !(await app.js<boolean>(ready)); ) await Bun.sleep(300);
          await Bun.sleep(2500);
          const st = await app.js<{
            state: string;
            busy: number;
          }>(`(async () => { const R = __bh.renderer, f = () => new Promise((q) => requestAnimationFrame(q)); R.prof.enabled = true; R.prof.every = 2; const b = []; let last = -1;
            const t0 = performance.now(); while (performance.now() - t0 < 1500) { __bh.touch(); await f(); if (R.prof.frames !== last) { last = R.prof.frames; b.push(R.prof.busyMs); } } b.sort((x, y) => x - y);
            return { state: R.nearSea.state, busy: +(b[b.length >> 1] ?? 0).toFixed(1) }; })()`);
          await app.shot(`${OUT}/${name}-${view}.png`);
          if (process.env.WORLD_JS) console.log(JSON.stringify(await app.js(await Bun.file(process.env.WORLD_JS).text())));
          // (the game's own sea and ground there, the near sea off: whose fault a wall on the water is)
          if (process.env.WORLD_BEFORE) {
            await app.js("__bh.renderer.nearSea.on = false");
            await Bun.sleep(1500);
            await app.shot(`${OUT}/${name}-${view}-before.png`);
            await app.js("__bh.renderer.nearSea.on = true");
          }
          report[view] = `${st.state} ${st.busy} ms`;
          // (the flats about the Mont-Saint-Michel stand metres over the mean sea: dry while the game has no tide)
          if (st.state !== (name === "montsaintmichel" ? "no sea near" : "drawn")) wrong.push(`${name} ${view}: ${st.state}`);
        }
        console.log(JSON.stringify({ ...report, s: Math.round((Date.now() - t0) / 1000) }));
      }
      expect(wrong).toEqual([]);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  1_200_000,
);
