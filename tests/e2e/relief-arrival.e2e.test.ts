// contract — a shore come to for the first time stands right once its relief is all in, whatever order it came in. Two things:
// - no ramp on the water: where the finest tiles (z 16, 17: the LiDAR) stand 5 m over what RGE ALTI has at the sea's level (z 15), ten metres round;
// - no tile drawn joined to what a neighbour no longer is (tile-seams.ts), worked out again from the neighbours as they are.
// What a pass teaches: the shore does not depend on which tile was first. A failure names the tiles, how high, and where. The first: a LiDAR interpolated
// over the water taken for land (earth-tiles.ts judgedBy; 31 Dec 2026: a dark spike in the sea at the end of the Almanarre's beach, one page in two to
// four pages in five). The second: heights corrected in place, the neighbours not drawn again (writeHeights).
// Witness: the code of cf0e26cfc, ARRIVAL_PAGES=5. ARRIVAL_AT=almanarre,porquerolles,bora: some; ARRIVAL_OUT: an image a page. Duration: ~35 s a page.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.ARRIVAL_OUT ?? "remote-results/relief-arrival";
const PLACES: Record<string, readonly [number, number, { altM: number; heading: number; pitch: number }]> = {
  almanarre: [43.0702, 6.1286, { altM: 9, heading: 335, pitch: -14 }],
  porquerolles: [43.0135, 6.2235, { altM: 110, heading: 160, pitch: -20 }],
  bora: [-16.543, -151.75, { altM: 45, heading: 90, pitch: -8 }],
};
/** page code: the tiles drawn otherwise than their neighbours ask for now; `__again`: them */
const WRONG = `(() => { const T = __bh.renderer.earthTiles, out = [], D = 180 / Math.PI; window.__again = []; let joined = 0;
  for (const L of T.levels) { const v = L.valid; if (!v) continue;
    for (let y = v.y0; y < v.y1; y++) for (let x = v.x0; x < v.x1; x++) { const s = T.slotOf(L, x, y), own = L.pubOwn[s], drawn = L.pubData[s]; if (!own || !drawn) continue;
      if (drawn !== own) joined++;
      // (worked out anew, its own accounts left as they are)
      const slot = L.z + "/" + s, was = T.seams.get(slot), kept = { ...T.seamStats }, right = T.joined(L, s, x, y, own); if (was === undefined) T.seams.delete(slot); else T.seams.set(slot, was); Object.assign(T.seamStats, kept);
      let most = 0, at = 0, n = 0; for (let c = 0; c < 65536; c++) { const d = Math.abs(drawn[c] - right[c]); if (d > 0.5) n++; if (d > most) { most = d; at = c; } }
      if (!n) continue;
      const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + ((at >> 8) + 0.5) / 256)) / L.n))) * D, lon = ((x + ((at & 255) + 0.5) / 256) / L.n) * 360 - 180;
      out.push(L.z + "/" + x + "/" + y + ": " + n + " texels, " + drawn[at].toFixed(1) + " m for " + right[at].toFixed(1) + " at " + lat.toFixed(4) + ", " + lon.toFixed(4)); window.__again.push([L.z, x, y]); } }
  return { joined, out }; })()`;

/** page code: the places at sea (RGE ALTI's, z 15) where a finer tile stands high, gathered by tile */
const RAMPS = `(() => { const T = __bh.renderer.earthTiles, D = 180 / Math.PI, by = {}; const P = T.levels.find((l) => l.z === 15); if (!P?.valid) return [];
  const low = (X, Y) => { const x = Math.floor(X), y = Math.floor(Y), v = P.valid; if (x < v.x0 || x >= v.x1 || y < v.y0 || y >= v.y1) return false; const h = P.pubData[T.slotOf(P, x, y)]; return !!h && h[Math.floor((Y - y) * 256) * 256 + Math.floor((X - x) * 256)] <= 0.5; };
  for (const L of T.levels) { const v = L.valid; if (!v || L.z < 16) continue; const k = 2 ** (L.z - 15), r = 3 / 256;
    for (let y = v.y0; y < v.y1; y++) for (let x = v.x0; x < v.x1; x++) { const h = L.pubData[T.slotOf(L, x, y)]; if (!h) continue;
      for (let j = 4; j < 256; j += 8) for (let i = 4; i < 256; i += 8) { const m = h[j * 256 + i]; if (m < 5) continue; const X = (x + (i + 0.5) / 256) / k, Y = (y + (j + 0.5) / 256) / k;
        let sea = true; for (const a of [-r, 0, r]) for (const b of [-r, 0, r]) sea &&= low(X + a, Y + b); if (!sea) continue;
        const b = (by[L.z + "/" + x + "/" + y] ??= { n: 0, most: 0, at: "" }); b.n++; if (m > b.most) { b.most = m; b.at = (Math.atan(Math.sinh(Math.PI * (1 - (2 * Y) / P.n))) * D).toFixed(4) + ", " + ((X / P.n) * 360 - 180).toFixed(4); } } } }
  return Object.entries(by).filter(([, b]) => b.n >= 4).map(([k, b]) => k + ": " + b.n + " places, up to " + b.most.toFixed(1) + " m over the sea, at " + b.at); })()`;

for (const [name, [lat, lon, eye]] of Object.entries(PLACES))
  test.skipIf(!E2E || !(process.env.ARRIVAL_AT?.split(",").includes(name) ?? true))(
    name,
    async () => {
      mkdirSync(OUT, { recursive: true });
      const wrong: string[] = [],
        ramps: string[] = [];
      for (let page = 0; page < Number(process.env.ARRIVAL_PAGES ?? 1) && !wrong.length && !ramps.length; page++) {
        const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
        try {
          await app.js(
            `(window.__ign = {}, window.__own = window.fetch, window.fetch = (u, o) => { const s = String(u?.url ?? u), k = s.includes("LIDAR-HD_MNT") ? "LiDAR" : s.includes("ELEVATIONGRIDCOVERAGE.HIGHRES") ? "RGE ALTI" : ""; if (k) window.__ign[k] = (window.__ign[k] ?? 0) + 1; return window.__own(u, o); }, Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, ship: false, weather: "fair", wind: 0 }), __bh.renderer.debugSkipShip = true, __bh.game.setDate("2026-07-10T15:30:00Z"), document.body.classList.add("hide-ui"), __bh.viewAt(${lat}, ${lon}, ${JSON.stringify({ ...eye, fov: 60 })}), 1)`,
          );
          await Bun.sleep(4000);
          await app.waitFor("(__bh.touch(), !__bh.renderer.earthTiles.pending)", 60_000);
          // (the depths come after the tiles they correct)
          await Bun.sleep(4000);
          await app.waitFor("(__bh.touch(), !__bh.renderer.earthTiles.pending)", 30_000);
          const seen = await app.js<{ joined: number; out: string[] }>(WRONG);
          wrong.push(...seen.out);
          console.log(`${name}, page ${page}: asked of the IGN: ${JSON.stringify(await app.js("window.__ign"))}`);
          const high = await app.js<string[]>(RAMPS);
          ramps.push(...high);
          console.log(`${name}, page ${page}: ${high.length} tiles with a ramp on the water${high.map((l) => `\n    ${l}`).join("")}`);
          console.log(
            `${name}, page ${page}: ${seen.joined} tiles joined, ${seen.out.length} to what is no more${seen.out.map((l) => `\n    ${l}`).join("")}`,
          );
          await app.shot(`${OUT}/${name}-${page}.png`);
          if (seen.out.length) {
            await app.js(
              `(() => { const T = __bh.renderer.earthTiles; for (const [z, x, y] of window.__again) { const L = T.levels.find((l) => l.z === z), s = T.slotOf(L, x, y); T.writeHeights(L, s, x, y, L.pubKey[s], L.pubOwn[s], L.col[s] ?? null); } T.stamp++; __bh.touch(); return 1; })()`,
            );
            await Bun.sleep(3000);
            await app.shot(`${OUT}/${name}-${page}-again.png`);
          }
          expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
        } finally {
          app.close();
        }
      }
      expect(ramps).toEqual([]);
      expect(wrong).toEqual([]);
    },
    420_000,
  );
