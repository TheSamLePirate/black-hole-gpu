// contract — what the near sea mirrors holds still when the eye does: the camera held 25 m over the Almanarre's water, 100 images at each of two places, and
// in each the share of the image every piece of water mirrors (vendor/overclock picture.js `seens`), against its median over the hundred.
// What a pass teaches: no image has a slab — a stretch of water that mirrors for one image what the others do not — and no pixel of the scene's upper edge
// stands nearer than the water there. A failure: something is read at the image's edge that is not there (shaders/near-sea.wgsl sceneIn, 30 Dec 2026).
// Witness: with sceneIn's edge taken as it was (`vec2u(0u)`), one image in four has one. Duration: ~2 min, most of it the relief and the water of the coast coming in; both read back from the card, headless too.
import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const IMAGES = 100;
const R = 6371e3,
  D = Math.PI / 180;
/** off the Almanarre's beach, looking along it and down on the water */
const BEACH = { lat: 43.0669, lon: 6.1296, out: 268, along: 178 };
const place = (off: number, way: number): [number, number] => [
  BEACH.lat + (off * Math.cos(BEACH.out * D) + way * Math.cos(BEACH.along * D)) / R / D,
  BEACH.lon + (off * Math.sin(BEACH.out * D) + way * Math.sin(BEACH.along * D)) / (R * Math.cos(BEACH.lat * D)) / D,
];
/** page code, before the near sea is made: its answers of the mirror can be read back */
const KEEP = `(() => { const P = GPUDevice.prototype, own = P.createTexture; P.createTexture = function (d) { const ours = d.label === "water seens"; const t = own.call(this, ours ? { ...d, usage: d.usage | 1 } : d);
  if (ours && t.width > 1) globalThis.__seens = t; return t; }; return 1; })()`;
/** page code: over the images, those with a slab, and the pixels of the scene's first row that say they are nearer than 60 m */
const LOOK = `(async () => { const r = __bh.renderer, d = r.device, all = []; let near = 0;
  const read = async (T, bytes, rows) => { const W = T.width, row = Math.ceil((W * bytes) / 256) * 256, b = d.createBuffer({ size: row * rows, usage: 9 }), e = d.createCommandEncoder();
    e.copyTextureToBuffer({ texture: T }, { buffer: b, bytesPerRow: row }, [W, rows]); d.queue.submit([e.finish()]); await b.mapAsync(1); return { b, W, H: rows, row }; };
  while (all.length < ${IMAGES}) { await new Promise((q) => requestAnimationFrame(q)); __bh.touch(); const n = r.nearSea; if (!n?.target) continue;
    const A = await read(__seens, 4, __seens.height), B = await read(n.target.scene, 16, 1), q = new Uint32Array(A.b.getMappedRange()), g = new Float32Array(B.b.getMappedRange()), pieces = [];
    for (let y = 0; y < A.H; y += 40) for (let x = 0; x < A.W; x += 40) { let s = 0, c = 0;
      for (let j = y; j < Math.min(y + 40, A.H); j += 4) for (let i = x; i < Math.min(x + 40, A.W); i += 4) { s += ((q[(j * A.row) / 4 + i] >>> 16) & 255) / 255; c++; } pieces.push(s / c); }
    all.push(pieces); for (let x = 0; x < B.W; x++) { const w = g[x * 4 + 3]; if (w > 0 && w < 60) near++; } for (const X of [A, B]) { X.b.unmap(); X.b.destroy(); } }
  const usual = all[0].map((_, i) => all.map((c) => c[i]).sort((p, q) => p - q)[${IMAGES >> 1}]);
  return { slabs: all.filter((c) => c.filter((v, i) => Math.abs(v - usual[i]) > 0.25).length > 8).length, near: near / ${IMAGES}, mirrors: Math.max(...usual) }; })()`;

test.skipIf(!E2E)(
  "what the water mirrors, image after image, under an eye that holds still",
  async () => {
    const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
    try {
      await app.js(KEEP);
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true, ship: false });
        __bh.game.setDate("2026-07-10T11:00:00Z"); document.body.classList.add("hide-ui"); __bh.renderer.debugSkipShip = true;
        __bh.renderer.seaOverride = { wind: { hs: 0.1, tp: 3, to: 1.2 }, swell: { hs: 0.2, tp: 8, to: 1.2 }, source: "marine" }; return 1; })()`);
      const N = await app.js<number>(`__bh.sys.geoid(${BEACH.lat}, ${BEACH.lon})`);
      for (const way of [-232, -97]) {
        const [lat, lon] = place(70, way),
          eye = `__bh.film.eye(${lat}, ${lon}, ${25 + N}, ${BEACH.along - 25}, -35, 55)`;
        // (put back at every look: the scene's own beginning takes the camera until it is over)
        await app.waitFor(`(${eye}, __bh.touch(), __bh.renderer.nearSea?.state === "drawn" && !!globalThis.__seens)`, 60_000);
        // (the relief and the bed in: what arrives in the scene changes what is mirrored, once, and that is no slab — 30 Dec 2026, on a loaded Mac)
        await app.dataSettled(`${way} m`, { maxMs: 60_000 });
        await app.waitFor(`(__bh.touch(), __bh.renderer.nearSea.settled)`, 90_000);
        await Bun.sleep(2000);
        const seen = await app.js<{ slabs: number; near: number; mirrors: number }>(LOOK);
        console.log(`${way} m: ${JSON.stringify(seen)}`);
        // (it does mirror: a mirror that is off has no slab either)
        expect(seen.mirrors, `${way} m: the most a piece of water mirrors`).toBeGreaterThan(0.5);
        expect(seen.slabs, `${way} m: images with a slab, of ${IMAGES}`).toBe(0);
        expect(seen.near, `${way} m: pixels of the upper edge nearer than 60 m, an image`).toBeLessThan(3);
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  240_000,
);
