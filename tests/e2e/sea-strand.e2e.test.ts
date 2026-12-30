// contract — where Edmunds' beach meets the near sea, seen from the sea: the eye held 500 m off the surf beach, 120 m up, 40 images; what the near sea
// takes for its own of the ground (its `scene`'s distance −1: vendored water, bed or strand drawn there instead of the game's), and the sand's colour.
// What a pass teaches: from one image to the next the same ground is the game's — no pool of the near sea's sand comes and goes on the beach —, and the
// near sea's sand is the beach's: read from it. A failure: near-sea.wgsl sceneIn (what is the sea on a world whose sea is not marked) or beachIn.
// Witness: with sceneIn's « far off, the mark is enough » put back, thousands of pixels change; with beachIn's 20 cm, no sand is read (30 Dec 2026, Sam).
// What it leaves out, seen on maps of what changed (30 Dec 2026, nine measures in a row): the flocks, whose birds cross the beach (up to 0.75 % of the
// pixels, on the old code as on the new), so the forest and its birds are not drawn; and the water's edge itself, one pixel thick, which the raster's
// jitter moves: a pixel between steady sea above or below and steady ground on its other side. That edge has its own limit, 0.3 %: twenty-three
// measures on two codes gave 0.12 to 0.22 % (two edges cross the image, 0.46 % each if every column trembled). Thicker than a pixel, it is a change.
// Duration: ~35 s; read back from the card.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.STRAND_OUT ?? "remote-results/sea-strand";
const SURF = { lat: 35.34287, lon: 158.99147, in: 137.5 };
const D = Math.PI / 180;
const [lat, lon] = [-500].map((m) => [
  SURF.lat + (m * Math.cos(SURF.in * D)) / 6371e3 / D,
  SURF.lon + (m * Math.sin(SURF.in * D)) / (6371e3 * Math.cos(SURF.lat * D)) / D,
])[0]!;
/** page code: over 40 images, the pixels of the middle of the image that are the near sea's in some of them and the game's in others */
const LOOK = `(async () => { const r = __bh.renderer, d = r.device; let seen = null, n = 0, W = 0, y0 = 0, y1 = 0;
  while (n < 40) { await new Promise((q) => requestAnimationFrame(q)); __bh.touch(); const T = r.nearSea?.target?.scene; if (!T) continue; W = T.width; y0 = (T.height * 0.3) | 0; y1 = (T.height * 0.55) | 0;
    const row = Math.ceil((W * 16) / 256) * 256, b = d.createBuffer({ size: row * (y1 - y0), usage: 9 }), e = d.createCommandEncoder();
    e.copyTextureToBuffer({ texture: T, origin: [0, y0] }, { buffer: b, bytesPerRow: row }, [W, y1 - y0]); d.queue.submit([e.finish()]); await b.mapAsync(1);
    const f = new Float32Array(b.getMappedRange()); seen ??= new Uint16Array(W * (y1 - y0)); for (let y = 0; y < y1 - y0; y++) for (let x = 0; x < W; x++) if (f[(y * row) / 4 + x * 4 + 3] < 0) seen[y * W + x]++; b.unmap(); b.destroy(); n++; }
  let change = 0, rim = 0, ours = 0; seen.forEach((k, i) => { if (k >= 38) ours++; if (k <= 2 || k >= 38) return;
    const up = seen[i - W] ?? 20, down = seen[i + W] ?? 20; if ((up <= 2 && down >= 38) || (up >= 38 && down <= 2)) rim++; else change++; });
  return { change: change / seen.length, rim: rim / seen.length, ours: ours / seen.length, sand: r.nearSea.sand }; })()`;

test.skipIf(!E2E)(
  "Edmunds' beach from the sea: the same ground in every image, one sand",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, hash: `scene=${encodeURIComponent("Edmunds: the surf beach")}` });
    try {
      await app.js(
        `(Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, dynamicResolution: false, animate: true, ship: false }), __bh.renderer.debugSkipShip = true, __bh.renderer.edmundsForest.encodeTrees = () => null, document.body.classList.add("hide-ui"), 1)`,
      );
      await app.waitFor(`(__bh.touch(), __bh.renderer.nearSea?.state === "drawn")`, 60_000);
      await app.js(`(__bh.film.eye(${lat}, ${lon}, 120, ${SURF.in}, -12, 60, 0, "edmunds"), __bh.touch(), 1)`);
      await Bun.sleep(1000);
      await app.waitFor(`(__bh.touch(), __bh.renderer.nearSea.settled)`, 45_000);
      const seen = await app.js<{ change: number; rim: number; ours: number; sand: number[] | null }>(LOOK);
      await app.shot(`${OUT}/beach.png`);
      console.log(JSON.stringify(seen));
      expect(seen.ours, "the share that is the near sea's in every image").toBeGreaterThan(0.02);
      expect(seen.change, "the share that is the near sea's in some images and the game's in others").toBeLessThan(0.002);
      expect(seen.rim, "the water's edge, one pixel thick, that trembles").toBeLessThan(0.003);
      expect(seen.sand, "the beach's sand, read").not.toBeNull();
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  180_000,
);
