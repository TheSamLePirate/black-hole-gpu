// contract — the near sea never stands over the sea (docs/PROBLEMES-A-REGLER.md, 30 Dec 2026): put at the end of the Almanarre's beach on a page
// just opened, its relief still coming in, the height of every water tile read against the ground of now, from the sea's first image on for 12 s.
// What a pass teaches: no tile is shown on a hill of the coarse relief that the fine one has put under the sea (a dark spike, up to 16 m high, seen
// for 3 to 8 s). What a failure says: which tile, how high, where, and whether it was known to be out of date.
// Duration: ~45 s a page. NEAR_STANDING=4: so many pages (the spike comes or not by the order the relief arrives in); NEAR_STANDING_OUT: images.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const PAGES = Number(process.env.NEAR_STANDING ?? 2);
const OUT = process.env.NEAR_STANDING_OUT ?? "remote-results/near-standing";
interface Standing {
  tile: string;
  cell: number;
  stale: boolean;
  /** m² of it, metres at most, and where [m] */
  area: number;
  high: number;
  at: [number, number];
}
/** page code: the water tiles' surface where the ground of now is under the sea, three metres over it and more (the swell here: 0.7 m) */
const STANDING = `(() => { __bh.touch(); const s = __bh.renderer.nearSea.sea, out = []; for (const [tile, t] of s.water.water.pager.tiles) { const r = t.water?.region; if (!r) continue; let n = 0, high = 0, at = [0, 0];
  for (let j = 1; j < r.height; j += 2) for (let i = 1; i < r.width; i += 2) { const k = j * r.width + i, top = (r.bed[k] + r.depth[k]) / 1000; if (top < 3) continue;
    const x = r.origin[0] + (i + 0.5) * r.cell, z = r.origin[1] + (j + 0.5) * r.cell; if (s.coast.height(x, z, r.cell <= 2) > -0.3) continue; n++; if (top > high) { high = top; at = [Math.round(x), Math.round(z)]; } }
  if (n) out.push({ tile, cell: r.cell, stale: !!t.stale, area: Math.round(n * 4 * r.cell * r.cell), high: +high.toFixed(1), at }); } return out; })()`;

test.skipIf(!E2E)(
  "the near sea of a coast whose relief is still coming in stands nowhere over the sea",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const seen: string[] = [];
    for (let page = 1; page <= PAGES; page++) {
      const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
      try {
        await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true });
          __bh.game.setDate("2026-07-10T15:30:00Z"); document.body.classList.add("hide-ui"); __bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3, to: 1.2 }, swell: { hs: 0.7, tp: 8, to: 1.2 }, source: "marine" };
          __bh.viewAt(43.0702, 6.1286, { altM: 9, heading: 335, pitch: -14, fov: 60 }); return 1; })()`);
        const since = Date.now();
        // (15 s on a quiet Mac, 45 under load)
        await app
          .waitFor(`(__bh.touch(), __bh.renderer.nearSea.state === "drawn" && __bh.renderer.nearSea.share >= 1)`, 110_000)
          .catch(async (e) => {
            throw new Error(`page ${page}: the near sea did not come, « ${await app.js<string>("__bh.renderer.nearSea.state")} »\n${e}`);
          });
        const came = Math.round((Date.now() - since) / 100) / 10;
        for (const at of [0, 4, 12]) {
          await Bun.sleep(at === 4 ? 4000 : at === 12 ? 8000 : 0);
          const standing = await app.js<Standing[]>(STANDING);
          console.log(`standing, page ${page}, came after ${came} s, at ${at} s: ${JSON.stringify(standing)}`);
          // (half a hectare and more: single cells four kilometres off are nobody's to see)
          for (const s of standing.filter((q) => q.area >= 5000))
            seen.push(`page ${page}, ${at} s: ${s.high} m high, ${s.area} m², tile ${s.tile}${s.stale ? ", out of date" : ""}`);
          if (at === 0 || standing.length) await app.shot(`${OUT}/page${page}-${at}s.png`);
        }
        expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
      } finally {
        app.close();
      }
    }
    expect(seen, "water over the sea").toEqual([]);
  },
  150_000 * PAGES,
);
