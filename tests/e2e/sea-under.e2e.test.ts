// contract — the ground hidden under the near sea left to its small kernel (trace.wgsl LITE_TILES 3, system/lite-tiles.ts) changes no
// byte of the image. In one same image, the ground's and the water's passes are encoded twice from the same state — that kernel used, then
// not —, and what they leave (colour, distance and mark, stamp of every pixel) is compared bit for bit.
// Six views: the water alone, a beach and its land, clear shallow water, a hollow between waves, under the surface, the F-35's cockpit low over it.
// What a pass teaches: 0 pixel differs in each, the small kernel really takes tiles where water is seen, the land of the beach is there.
// A failure: a tile taken for hidden that was not — a hole in the land or the water at the shore.
// Witnesses: the same encoding twice without the kernel (nothing differs), and the sorting of the tiles left taken out (the beach loses its land).
// Duration: ~1 min 30 s, one page. SEA_UNDER=es,al…: these views; SEA_UNDER_OUT: the images.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.SEA_UNDER_OUT ?? "remote-results/sea-under";
/** lat, lon, metres over the sea, heading, pitch; the swell [m] */
const VIEWS: Record<string, readonly [number, number, number, number, number, number]> = {
  water: [43.0667, 6.1262, 14, 240, -34, 0.7],
  beach: [43.0669, 6.1291, 3.2, 292, -9, 0.7],
  clear: [43.0667, 6.1284, 12, 292, -50, 0.2],
  hollow: [43.0667, 6.1255, 1.6, 240, -4, 2.2],
  under: [43.0667, 6.1262, -1.5, 292, -5, 0.4],
};
const wanted = (process.env.SEA_UNDER ?? [...Object.keys(VIEWS), "cockpit"].join(",")).split(",");
interface Seen {
  differ: number;
  land: number;
  finished: number;
  pixels: number;
  under: number;
  bare: number;
  rest: number;
}
/** the image's buffers may be written back (STORAGE | COPY_SRC made STORAGE | COPY_SRC | COPY_DST): the state before the ground, given twice */
const WRITABLE = `(() => { const P = globalThis.GPUDevice?.prototype, own = P?.createBuffer; if (own) P.createBuffer = function (o) { return own.call(this, o.usage === 132 ? { ...o, usage: 140 } : o); }; })();`;
/** page code: `__twice(a, b)`: the next image's ground encoded as a then as b; the pixels that differ. A way: { under, settle } */
const TWICE = `(() => { const r = __bh.renderer, d = r.device, P = Object.getPrototypeOf(r), own = P.encodeLite; let ask = null, lists = [null, null];
  r.encodeLite = function (enc, t, hint) {
    if (!ask || t !== r.live || !r.liteTiles?.ready) return own.call(r, enc, t, hint);
    const a = ask; ask = null; const n = t.width * t.height, bufs = { accum: 16, moments: 8, stamps: 4 }, before = {}, got = [{}, {}], kept = t.liteTiles;
    const make = (size, usage) => d.createBuffer({ size, usage });
    for (const k in bufs) { before[k] = make(t[k].size, 12); enc.copyBufferToBuffer(t[k], 0, before[k], 0, t[k].size); }
    a.ways.forEach((w, i) => {
      for (const k in bufs) enc.copyBufferToBuffer(before[k], 0, t[k], 0, t[k].size);
      const L = r.liteTiles, settle = L.settle; r.liteUnderOn = w.under; if (!w.settle) L.settle = L.lowLaunch;
      // (each way its own lists: their uniforms are written on the queue, before the whole encoding)
      t.liteTiles = lists[i] ?? undefined; own.call(r, enc, t, hint); lists[i] = t.liteTiles; L.settle = settle;
      for (const k in bufs) { const b = (got[i][k] = make(n * bufs[k], 9)); enc.copyBufferToBuffer(t[k], 0, b, 0, n * bufs[k]); }
      if (i === 0) { got.n = make(16, 9); enc.copyBufferToBuffer(t.liteTiles.out, 32, got.n, 0, 8); enc.copyBufferToBuffer(t.liteTiles.low, 32, got.n, 8, 8); }
    });
    r.liteUnderOn = true; t.liteTiles = kept;
    // (read once the frame that holds it is submitted: the end of this task)
    setTimeout(() => a.done({ got, n, before, bufs }), 0);
  };
  globalThis.__twice = async (x, y) => { const got = await new Promise((done) => { ask = { ways: [x, y], done }; const go = () => { __bh.touch(); if (ask) requestAnimationFrame(go); }; go(); });
    const read = async (b) => { await b.mapAsync(1); const u = new Uint32Array(b.getMappedRange().slice(0)); b.destroy(); return u; };
    const [A, B] = await Promise.all(got.got.map(async (g) => ({ accum: await read(g.accum), moments: await read(g.moments), stamps: await read(g.stamps) })));
    const [bare, rest, under] = await read(got.got.n); for (const k in got.before) got.before[k].destroy();
    let differ = 0, land = 0, finished = 0; const f = new Float32Array(B.accum.buffer), m = new Float32Array(B.moments.buffer);
    for (let i = 0; i < got.n; i++) {
      let same = A.stamps[i] === B.stamps[i] && A.moments[2 * i] === B.moments[2 * i] && A.moments[2 * i + 1] === B.moments[2 * i + 1];
      for (let c = 0; same && c < 4; c++) same = A.accum[4 * i + c] === B.accum[4 * i + c];
      if (!same) differ++;
      const lit = f[4 * i] + f[4 * i + 1] + f[4 * i + 2] > 0, near = m[2 * i + 1] > 0 && m[2 * i + 1] < 1e6;
      if (near && lit) land++; else if (near) finished++;
    }
    return { differ, land, finished, pixels: got.n, under, bare, rest }; };
  return 1; })()`;
const twice = (app: App, a: string, b: string) => app.js<Seen>(`__twice(${a}, ${b})`);
const WITH = "{ under: true, settle: true }",
  WITHOUT = "{ under: false, settle: true }",
  BROKEN = "{ under: true, settle: false }";

test.skipIf(!E2E)(
  "the ground hidden under the near sea: the same image, bit for bit",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const all: Record<string, { same: Seen[]; none: Seen; broken: Seen }> = {};
    const app = await App.boot({ width: 1440, height: 810, hash: "scene=game:artemis", tiles: true, initScript: WRITABLE });
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, damage: false, crashSpeed: 1e9, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true });
        __bh.game.setDate("2026-07-10T15:30:00Z"); document.body.classList.add("hide-ui"); __bh.renderer.debugSkipShip = true; return 1; })()`);
      for (const name of wanted) {
        const V = VIEWS[name];
        const swell = V?.[5] ?? 0.7;
        await app.js(
          `(__bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3, to: 1.2 }, swell: { hs: ${swell}, tp: 8, to: 1.2 }, source: "marine" }, 1)`,
        );
        if (V) {
          const N = await app.js<number>(`__bh.sys.geoid(${V[0]}, ${V[1]})`);
          const eye = `__bh.film.eye(${V[0]}, ${V[1]}, ${V[2] + N}, ${V[3]}, ${V[4]}, 55)`;
          await app.waitFor(`(${eye}, __bh.touch(), __bh.renderer.nearSea?.state === "drawn" && __bh.renderer.nearSea.share >= 1)`, 60_000);
        } else {
          await app.js(`(__bh.settings.vessel = "f35", __bh.settings.flightMode = "plane", 1)`);
          await app.waitFor(`__bh.fleet.active === "f35"`, 60_000);
          await app.js(
            `(__bh.camera.spectator = null, __bh.renderer.debugSkipShip = false, __bh.settings.shipMount = "cockpit", __bh.game.flyAt(43.0669, 6.1012, 25, 70, 70), __bh.camera.pilot.throttle = 0.5, __bh.settings.animate = false, __bh.refresh(), __bh.camera.viewReset?.(), 1)`,
          );
          await app.waitFor(`(__bh.touch(), __bh.renderer.nearSea?.covers > 0)`, 60_000);
        }
        // (the small kernel in, and really launched: its tiles counted)
        await app.waitFor(
          `(async () => { __bh.touch(); const r = __bh.renderer; return r.kernelsSettled && !r.compilesPending && ((await r.liteTileCounts())?.under ?? 0) > 0; })()`,
          60_000,
        );
        await app.js(`(globalThis.__twice || ${TWICE}, 1)`);
        const same: Seen[] = [];
        for (let i = 0; i < 4; i++) same.push(await twice(app, WITH, WITHOUT));
        const seen = { same, none: await twice(app, WITHOUT, WITHOUT), broken: await twice(app, BROKEN, WITHOUT) };
        all[name] = seen;
        console.log(
          `${name}: differ ${same.map((s) => s.differ)}; witness A/A ${seen.none.differ}, broken ${seen.broken.differ}; ${JSON.stringify(same[0])}`,
        );
        await app.shot(`${OUT}/${name}.png`);
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
    for (const [name, { same, none, broken }] of Object.entries(all)) {
      expect(none.differ, `${name}: the same encoding twice`).toBe(0);
      for (const s of same) {
        expect(s.differ, `${name}: pixels that differ`).toBe(0);
        expect(s.under, `${name}: the small kernel's tiles`).toBeGreaterThan(50);
      }
      if (name === "beach") {
        expect(broken.differ, "the beach without its tiles left: the fault is seen").toBeGreaterThan(200);
        expect(same[0]!.land, "the beach's land").toBeGreaterThan(5000);
      }
    }
  },
  400_000,
);
