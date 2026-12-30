// contract — The shore's lights never blacken the sea (docs/PROBLEMES-A-REGLER.md « une colonne noire sur l'eau, la nuit devant une ville », found by
// the film's reviewer, 30 Dec 2026): low over the bay of Nice at the blue hour, at the minutes round the film's own; the ring of directions the town's
// lights are gathered in is read back (shaders/shore-lights.wgsl): each bin's distance and height lie within what it can hold, and the sea has no black.
// Positive witness: the weight cut short of its products put back in the shader, a bin lies many times past the farthest distance (five times is
// enough for its light to come out undefined, so black; whether one does in view at that instant is the facades' luck: told, not asked).
// What a pass teaches: a wall just lit counts for what it is; a failure says at which minute, how far past, which way, how much of the sea is black.
// Duration: ~1 min 30 s. RING_WITNESS=0: without the witness.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

afterAll(stopServer);
const OUT = "remote-results/shore-ring";
const NICE = { lat: 43.6945, lon: 7.266, sea: 165 };
const MINUTES = ["20:00:56", "20:02:56", "20:04:56", "20:09:56"];

/** page code: the ring's bins lit, the farthest and the highest of them as shares of what they can hold, where */
const RING = `(async () => { const R = __bh.renderer, D = R.device, g = R.shoreLightRenderer?.ring; if (!g) return null;
  const b = D.createBuffer({ size: g.size, usage: 9 }), e = D.createCommandEncoder(); e.copyBufferToBuffer(g, 0, b, 0, g.size); D.queue.submit([e.finish()]); await b.mapAsync(1);
  const a = new Float32Array(b.getMappedRange()); let lit = 0, far = 0, high = 0, at = 0;
  for (let i = 0; i < 8192; i++) { const w = a[8 * i + 3]; if (!(w > 1e-10)) continue; lit++; const y = a[8 * i + 5] / w; if (!(y <= far)) { far = y; at = i % 4096; } high = Math.max(high, Math.abs(a[8 * i + 4] / w) / 0.3); }
  b.unmap(); b.destroy(); return { lit, far: +far.toFixed(3), high: +high.toFixed(3), azimuth: Math.round((at / 4096) * 360) }; })()`;
/** the defect put back (the page's shaders, as they are compiled) */
const DEFECT = `(() => { const P = GPUDevice.prototype, make = P.createShaderModule; window.__cut = 0;
  P.createShaderModule = function (o) { let code = o.code; if (o.label === "shore lights") code = code
    .replace(/max\\(ceil\\((dot\\(l, vec3f\\(0\\.2126, 0\\.7152, 0\\.0722\\)\\) \\* WEIGHT)\\), 1\\.0\\)/, (_, a) => (window.__cut++, a))
    .replace(/min\\((vec3f\\(c\\[4\\], c\\[5\\], c\\[6\\]\\) \\* per \\/ vec3f\\(255\\.0, 1023\\.0, 255\\.0\\)), vec3f\\(1\\.0\\)\\)/, (_, a) => (window.__cut++, a));
    return make.call(this, { ...o, code }); }; })()`;

async function seen(defect: boolean) {
  const app = await App.boot({
    width: 1920,
    height: 1080,
    hash: "scene=game:artemis",
    tiles: true,
    ...(defect ? { initScript: DEFECT } : {}),
  });
  const out: { minute: string; lit: number; far: number; high: number; azimuth: number; black: number }[] = [];
  try {
    await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "custom", cloudForm: "cumulus", wxFogTop: 0, wxVisibility: 30000,
        wxSpeed: 4, wxGust: 0, wxTurbulence: 0, wxShear: 0, wxRain: 0, wxLightning: 0, wx1Base: 1500, wx1Depth: 800, wx1Cover: 26, wx2Cover: 0, wx3Cover: 0 });
      __bh.game.setDate("2026-07-10T20:02:56Z"); document.body.classList.add("hide-ui");
      __bh.renderer.seaOverride = { wind: { hs: 0.2, tp: 3, to: 0.8 }, swell: { hs: 0.35, tp: 6, to: 0 }, source: "marine" }; return 1; })()`);
    const at = async (off: number, along: number, h: number) => {
      const s = (NICE.sea * Math.PI) / 180,
        north = off * Math.cos(s) - along * Math.sin(s),
        east = off * Math.sin(s) + along * Math.cos(s);
      const why = await app.js(
        `__bh.viewAt(${NICE.lat + north / 111_100}, ${NICE.lon + east / 80_400}, { altM: ${h + 48}, heading: ${NICE.sea + 180}, pitch: 2, fov: 50 }) ?? null`,
      );
      if (why) throw new Error(`viewAt: ${why}`);
    };
    await at(400, 190, 60);
    await app.dataSettled("shore-ring", { maxMs: 60_000 }).catch((e) => console.log(`(not settled: ${String(e).slice(0, 160)})`));
    await at(255, 190, 6);
    await app.waitFor("(__bh.touch(), __bh.renderer.nearSea?.state === 'drawn' && __bh.renderer.nearSea.share >= 1)", 60_000);
    for (const minute of defect ? ["20:02:56"] : MINUTES) {
      await app.js(
        `(async () => { __bh.game.setDate("2026-07-10T${minute}Z"); for (const t = performance.now(); performance.now() - t < 4000; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
      );
      const ring = await app.js<{ lit: number; far: number; high: number; azimuth: number } | null>(RING);
      if (!ring) throw new Error("no ring: the shore's lights are not made");
      const file = `${OUT}/${minute.slice(0, 5).replace(":", "")}${defect ? "-defect" : ""}.png`;
      await app.shot(file);
      const p = readPng(await Bun.file(file).bytes());
      // (the sea from under the shore to the credits' own lines: its share quite black — a night's trough comes to 1 or 2 of 765)
      let black = 0,
        all = 0;
      for (let y = Math.floor(0.6 * p.height); y < 0.9 * p.height; y += 3)
        for (let x = 0; x < p.width; x += 3) {
          const i = (y * p.width + x) * p.channels;
          all++;
          if (p.data[i]! + p.data[i + 1]! + p.data[i + 2]! === 0) black++;
        }
      const r = { minute, ...ring, black: +(black / all).toFixed(4) };
      console.log(JSON.stringify({ ...r, defect }));
      out.push(r);
    }
    if (defect) expect(await app.js<number>("window.__cut")).toBeGreaterThan(1);
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  } finally {
    app.close();
  }
  return out;
}

test.skipIf(!E2E)(
  "the shore's lights lie where they are, and leave no black on the sea",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const wrong: string[] = [];
    for (const r of await seen(false)) {
      if (r.lit < 100) wrong.push(`${r.minute}: no town in the ring (${r.lit} bins)`);
      if (!(r.far <= 1.001)) wrong.push(`${r.minute}: a light ${r.far} times past the farthest, at ${r.azimuth}°`);
      if (!(r.high <= 1.001)) wrong.push(`${r.minute}: a light ${r.high} times past the highest`);
      if (r.black > 0.002) wrong.push(`${r.minute}: ${(100 * r.black).toFixed(1)} % of the sea is black`);
    }
    if (process.env.RING_WITNESS !== "0") {
      const [d] = await seen(true);
      if (!(d!.far > 2)) wrong.push(`the defect put back is not seen in the ring (${d!.far})`);
    }
    expect(wrong).toEqual([]);
  },
  300_000,
);
