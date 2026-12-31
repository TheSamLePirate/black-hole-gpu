// contract — the image's first row and first column hold their own ground: over 40 images a view, the distances the ground's and the water's kernels leave
// (`moments.y`), the first row's against the second's and the last's, the first column's likewise. Four views: the near sea at the Almanarre, the ground behind it looked
// down on, the F-35's cockpit banked over it, Edmunds' ground at Brand's camp.
// What a pass teaches: no pixel of an edge has the distance of the opposite one. A failure: a kernel reads the ground at a point out of the image — a read at
// −1 gives the last row (trace.wgsl liteJitter, terrain-raster-hint.ts rasterTexelAt; 30 Dec 2026: the water mirrored a cliff that was not there).
// Witness: with both as they were, 100 to 200 pixels of the first row an image. EDGE_OUT: two images a view, the world held, to compare builds.
// Duration: ~70 s and ~45 s, a page each (bun test -t Edmunds: the second alone).
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.EDGE_OUT ?? "remote-results/raster-edge";
/** page code: over the images, the pixels an image whose distance is the opposite edge's and not their neighbour's: the first row's, the first column's */
const STRAY = `(async () => { const r = __bh.renderer, d = r.device; let row = 0, column = 0, n = 0, ground = 0;
  const other = (own, beside, across) => own > 0 && own < 1e6 && beside > 0 && across > 0 && Math.abs(own / beside - 1) > 0.3 && Math.abs(own / across - 1) < 0.1;
  // (the rows inside, held to the same question: how often two far rows agree by chance — a cockpit, a slope)
  let chance = 0;
  while (n < 40) { await new Promise((q) => requestAnimationFrame(q)); __bh.touch(); const t = r.live, W = t.width, H = t.height;
    const b = d.createBuffer({ size: W * H * 8, usage: 9 }), e = d.createCommandEncoder(); e.copyBufferToBuffer(t.moments, 0, b, 0, W * H * 8); d.queue.submit([e.finish()]); await b.mapAsync(1);
    const m = new Float32Array(b.getMappedRange()), at = (x, y) => m[(y * W + x) * 2 + 1];
    for (let x = 0; x < W; x++) { if (other(at(x, 0), at(x, 1), at(x, H - 1))) row++; if (other(at(x, 2), at(x, 3), at(x, H - 1))) chance++; if (at(x, 1) > 0) ground++; }
    for (let y = 0; y < H; y++) if (other(at(0, y), at(1, y), at(W - 1, y))) column++;
    b.unmap(); b.destroy(); n++; }
  return { row: row / n, column: column / n, chance: chance / n, ground: ground / n }; })()`;
const SET = `(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, damage: false, crashSpeed: 1e9, weather: "fair", wind: 0, dynamicResolution: false, animate: true });
  document.body.classList.add("hide-ui"); return 1; })()`;

type Seen = Awaited<ReturnType<typeof look>>;
function judge(all: Seen[]) {
  for (const v of all) {
    expect(v.ground, `${v.name}: pixels of the second row that have a distance`).toBeGreaterThan(100);
    expect(v.row, `${v.name}: pixels of the first row with the last row's distance, an image`).toBeLessThan(2 + 1.5 * v.chance);
    expect(v.column, `${v.name}: pixels of the first column with the last column's distance, an image`).toBeLessThan(2);
  }
}

async function look(app: App, name: string) {
  const seen = await app.js<{ row: number; column: number; chance: number; ground: number }>(STRAY);
  console.log(`${name}: ${JSON.stringify(seen)}`);
  // (the world held: the same image twice, then another build's)
  await app.js(`(__bh.settings.animate = false, __bh.refresh(), 1)`);
  await app.settled(20_000).catch(() => {});
  // (two builds compared: the same ground in both)
  if (process.env.EDGE_OUT) {
    const all = await app.waitFor("(__bh.touch(), !__bh.renderer.earthTiles?.pending && !__bh.renderer.scenery?.pending)", 45_000).then(
      () => true,
      () => false,
    );
    await Bun.sleep(4000);
    console.log(`${name}: ${all ? "everything in" : "STILL LOADING"}`);
  }
  await app.shot(`${OUT}/${name}-1.png`);
  await Bun.sleep(500);
  await app.shot(`${OUT}/${name}-2.png`);
  await app.js(`(__bh.settings.animate = true, 1)`);
  return { name, ...seen };
}

test.skipIf(!E2E)(
  "the distances along the image's first row and first column",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const all: Seen[] = [];
    const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
    try {
      await app.js(
        `(${SET}, __bh.settings.vessel = "f35", __bh.settings.flightMode = "plane", __bh.game.setDate("2026-07-10T11:00:00Z"), 1)`,
      );
      await app.waitFor(`__bh.fleet.active === "f35"`, 60_000);
      const N = await app.js<number>(`__bh.sys.geoid(43.0669, 6.1296)`);
      await app.js(
        `(__bh.renderer.seaOverride = { wind: { hs: 0.1, tp: 3, to: 1.2 }, swell: { hs: 0.2, tp: 8, to: 1.2 }, source: "marine" }, 1)`,
      );
      await app.waitFor(
        `(__bh.film.eye(43.0669, 6.1287, ${25 + N}, 153, -35, 55), __bh.touch(), __bh.renderer.nearSea?.state === "drawn")`,
        60_000,
      );
      all.push(await look(app, "near sea"));
      await app.waitFor(`(__bh.film.eye(43.085, 6.12, ${150 + N}, 330, -40, 55), __bh.touch(), !__bh.renderer.earthTiles.pending)`, 40_000);
      all.push(await look(app, "ground"));
      await app.js(
        `(__bh.camera.spectator = null, __bh.settings.shipMount = "cockpit", __bh.settings.animate = ${!process.env.EDGE_OUT}, __bh.game.flyAt(43.09, 6.12, 150, 330, 110), __bh.camera.pilot.throttle = 0.5, __bh.refresh(), __bh.camera.viewReset?.(), 1)`,
      );
      await Bun.sleep(3000);
      all.push(await look(app, "cockpit"));
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
    judge(all);
  },
  240_000,
);

test.skipIf(!E2E)(
  "the same on Edmunds' ground",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, hash: `scene=${encodeURIComponent("Edmunds: Brand's camp")}` });
    try {
      await app.js(`(${SET}, __bh.settings.ship = false, __bh.renderer.debugSkipShip = true, __bh.refresh(), 1)`);
      await app.settled(40_000);
      const seen = await look(app, "edmunds");
      judge([seen]);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  240_000,
);
