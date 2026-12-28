import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { readPng } from "../lib/png";

// The sky just over a flat horizon: a ray in 16 × 16 pixels over the raster's ground, its row the same for the whole image. The frame where
// that row falls on the horizon's own line, past what the raster covers, its rays met the far ground, and their colour was spread over the
// sky above — a dark band sixteen pixels high, one frame in so many (27 Dec 2026: the film's « half-drawn sky » before a launch).
// And a cut from one view to another: the new view's first image whole, nothing of it hidden by what stood in the one before.
// The launch pad seen from a held camera, N images: the mean of the sky's rows within a block over the horizon, the row of the frame's rays.
// What a pass says: no image's band differs from the others' by more than 4/255. A fail lists them with their rays' row.
// SKH_OUT (remote-results/sky-horizon), SKH_SCALE (0.5). Duration: ~1 min on the M1 Max.

const OUT = process.env.SKH_OUT ?? "remote-results/sky-horizon";
const SCALE = Number(process.env.SKH_SCALE ?? 0.5);
const N = 64;
describe.skipIf(!E2E)("the sky over the horizon", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      ...{ width: 1440, height: 810, tiles: true },
    });
    app.steps(["sur le pas", "image par image"]);
    await app.step("sur le pas");
    await app.waitFor(`__bh.camera.pads.on && !!__bh.renderer.ship.meshes["shuttle-tank"]`, 90_000);
    await app.settled(60_000).catch(() => {});
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  test("never takes the ground's colour", async () => {
    await app.step("image par image");
    await app.js(`(async () => { document.body.classList.add("hide-ui"); __bh.freeze(true); __bh.forceScale(${SCALE});
      const c = __bh.camera; __bh.settings.shipMount = "free"; c.pads.eye = { from: [70, -75, 30], at: [0, -3, 28] }; __bh.refresh();
      for (let k = 0; k < 60; k++) { __bh.step(1 / 60); await new Promise(requestAnimationFrame); } return 1; })()`);
    await app.settled(30_000).catch(() => {});
    await app.js(`(() => { const on = () => { __bh.touch(); requestAnimationFrame(on); }; on(); return 1; })()`);
    // (the scale just changed, its first frames aside)
    await app.js(
      `(async () => { for (let k = 0; k < 24; k++) { __bh.step(1 / 60); await new Promise(requestAnimationFrame); } return 1; })()`,
    );
    const rows: { i: number; off: number[]; sky: number[] }[] = [];
    for (let i = 0; i < N; i++) {
      const off = await app.js<number[]>(
        `(async () => { __bh.step(1 / 60); await new Promise(requestAnimationFrame); return [...(__bh.renderer.lastOffset ?? [])]; })()`,
      );
      const f = `${OUT}/${String(i).padStart(2, "0")}.png`;
      await app.shot(f);
      const p = readPng(new Uint8Array(await Bun.file(f).arrayBuffer()));
      // (each row's mean luminance over the right half, clear of the pad)
      const sky: number[] = [];
      for (let y = 0; y < p.height; y++) {
        let s = 0,
          n = 0;
        for (let x = Math.floor(p.width * 0.6); x < p.width * 0.95; x += 2, n++) {
          const k = p.channels * (y * p.width + x);
          s += 0.2126 * p.data[k]! + 0.7152 * p.data[k + 1]! + 0.0722 * p.data[k + 2]!;
        }
        sky.push(s / n);
      }
      rows.push({ i, off, sky });
    }
    const H = rows[0]!.sky.length;
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
    const base = Array.from({ length: H }, (_, y) => med(rows.map((r) => r.sky[y]!)));
    // (the horizon: the steepest step down of the still image's rows, in its middle third)
    let line = 0,
      steep = 0;
    for (let y = Math.floor(H * 0.3); y < H * 0.7; y++)
      if (base[y - 2]! - base[y + 2]! > steep) (steep = base[y - 2]! - base[y + 2]!), (line = y);
    const band = rows.map((r) => {
      let d = 0;
      for (let y = line - 32; y < line - 4; y++) d = Math.max(d, Math.abs(r.sky[y]! - base[y]!));
      return { i: r.i, off: r.off, d: +d.toFixed(1) };
    });
    console.log("horizon at row", line, "of", H, "step", steep.toFixed(1));
    console.log("over 4/255:", JSON.stringify(band.filter((b) => b.d > 4)));
    console.log("offsets seen", JSON.stringify(band.map((b) => [b.off[1], b.d])));
    await Bun.write(`${OUT}/band.json`, JSON.stringify(band));
    expect(band.filter((b) => b.d > 4)).toEqual([]);
  }, 300_000);
  test("a cut to another view keeps nothing of the one before", async () => {
    // (from the ground filling the image to the sky filling it, and back, the image of each frame after the cut against the settled one)
    const VIEW = { ground: { from: [160, -160, 170], at: [0, 0, 0] }, sky: { from: [160, -160, 12], at: [0, 0, 110] } };
    const seen: Record<string, number[]> = {};
    for (const [a, b] of [
      ["ground", "sky"],
      ["sky", "ground"],
    ] as const) {
      await app.js(
        `(async () => { __bh.camera.pads.eye = ${JSON.stringify(VIEW[a])}; for (let k = 0; k < 40; k++) { __bh.step(1 / 60); await new Promise(requestAnimationFrame); } return 1; })()`,
      );
      // (each frame's image kept as the canvas gives it, read once all are there)
      const shots = await app.js<string[]>(`(async () => { const cv = __bh.canvas ?? document.querySelector("canvas"), out = [];
        const grab = async () => { const o = new OffscreenCanvas(320, 180); o.getContext("2d").drawImage(cv, 0, 0, 320, 180); const d = o.getContext("2d").getImageData(0, 0, 320, 180).data; let t = ""; for (let i = 0; i < d.length; i += 4) t += String.fromCharCode((d[i] * 0.21 + d[i + 1] * 0.72 + d[i + 2] * 0.07) | 0); return btoa(t); };
        __bh.camera.pads.eye = ${JSON.stringify(VIEW[b])}; __bh.renderer.resetTemporal();
        for (let k = 0; k < 40; k++) { __bh.step(1 / 60); await new Promise(requestAnimationFrame); if (k < 20) out.push(await grab()); }
        return out; })()`);
      const im = shots.map((x) => Buffer.from(x, "base64"));
      // (a page's frame with no image drawn reads black: left out)
      const drawn = im.filter((x) => x.some((v) => v > 0));
      const last = drawn.at(-1)!;
      // (the first drawn is still the view before when the cut waits a frame: the new view's first is the first that is not it)
      const off = (x: Buffer, y: Buffer) => (100 * x.reduce((q, v, k) => q + (Math.abs(v - y[k]!) > 24 ? 1 : 0), 0)) / x.length;
      seen[`${a} to ${b}`] = drawn.map((x) => +off(x, last).toFixed(2)).filter((v) => v < 25);
    }
    console.log("the image's share unlike the settled one [%], frame by frame after the cut:", JSON.stringify(seen));
    await Bun.write(`${OUT}/cut.json`, JSON.stringify(seen));
    // (2.1 % with the launch tower half hidden by the view before's ground, 27 Dec 2026)
    for (const x of Object.values(seen)) {
      expect(x.length).toBeGreaterThan(5);
      expect(Math.max(...x)).toBeLessThan(1);
    }
  }, 120_000);
});
