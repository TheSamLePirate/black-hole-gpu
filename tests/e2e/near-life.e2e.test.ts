// What lives on the near sea (docs/PLAN-MER-PROCHE-AAA.md MP11 to MP14; Sam, 29 Dec 2026: « ce qui flotte, les phares, les bateaux, porte
// avions, la nuit, la meteo »), from a free camera low over the water. Learned when it passes: a ship rides the waves that are drawn, its
// hull stands in the water; when it fails, by how much the hull and the water disagree.
// Duration: ~9 min. LIFE_VIEWS=ship,carrier,...: some of them; LIFE_JS: page code run at each view; LIFE_SETTLE: how long the relief is waited for [ms].
import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
afterAll(stopServer);
const OUT = process.env.LIFE_OUT ?? "remote-results/near-life";
/** off the Almanarre, in the bay of Giens [°] */
const BAY = { lat: 43.062, lon: 6.1 };
interface View {
  date: string;
  weather: string;
  /** the swell: its height [m], its period [s] */
  swell: [number, number];
  /** page code: what is put there, and where to look from: [lat, lon, metres over the sea, heading, pitch] */
  at: string;
}
const DAY = "2026-07-10T15:30:00Z",
  R = "Math.PI / 180";
/** a place so far [m] at a bearing [°] from another */
const OFF = `const off = (la, lo, b, d) => [la + (d * Math.cos(b * ${R})) / 111100, lo + (d * Math.sin(b * ${R})) / (111300 * Math.cos(la * ${R}))];
  const geo = (p) => { const r = Math.hypot(...p); return [(Math.atan(Math.tan(Math.asin(p[2] / r)) / (1 - 0.00669437999014)) * 180) / Math.PI, (Math.atan2(p[1], p[0]) * 180) / Math.PI]; };`;
const carrier = (d: number, h: number, pitch: number) => `(() => { ${OFF}
  __bh.camera.carrierSpawn("ford", { lat: ${BAY.lat}, lon: ${BAY.lon}, heading: 250 });
  const P = __bh.camera.carrierNow()[0].P, [la, lo] = geo(P.p), [a, o] = off(la, lo, 215, ${d}); return [a, o, ${h}, 35, ${pitch}]; })()`;
/** a ship of an AIS type under way on 250°, reporting every 10 s; seen from its port bow */
const ship = (mmsi: number, type: number, len: number, beam: number, sog: number, d: number, h: number) => `(() => { ${OFF}
  const F = __bh.camera.traffic, now = Date.now() / 1000;
  if (!F.ships.has(${mmsi})) for (let k = -30; k <= 60; k++) { const [la, lo] = off(${BAY.lat}, ${BAY.lon}, 250, ${sog} * 10 * (k + 6));
    F.mergeShip({ mmsi: ${mmsi}, name: "TEST", type: ${type}, len: ${len}, beam: ${beam}, dest: "", sog: ${sog}, cog: 250, hdg: 250, lat: la, lon: lo, t: now + 10 * k }, now); }
  const c = __bh.camera.seaNow().find((x) => x.mmsi === ${mmsi}), [la, lo] = c ? geo(c.p) : [${BAY.lat}, ${BAY.lon}], [a, o] = off(la, lo, 205, ${d}); return [a, o, ${h}, 30, -5]; })()`;
const VIEWS: Record<string, View> = {
  carrier: { date: DAY, weather: "fair", swell: [1.6, 10], at: carrier(420, 22, -4) },
  hull: { date: DAY, weather: "fair", swell: [1.6, 10], at: carrier(230, 5, 2) },
  ferry: { date: DAY, weather: "fair", swell: [1.6, 10], at: ship(211000001, 60, 140, 22, 9, 190, 12) },
  boat: { date: DAY, weather: "fair", swell: [2, 8], at: ship(211000002, 30, 18, 5.5, 5, 40, 5) },
  night: { date: "2026-07-29T22:30:00Z", weather: "fair", swell: [0.8, 8], at: `[43.0669, 6.1262, 4, 200, -3]` },
  // (a ferry's lamps on the water, stopped: it stays in the image)
  lamps: { date: "2026-01-14T21:30:00Z", weather: "fair", swell: [0.8, 8], at: ship(211000003, 60, 140, 22, 0, 190, 6) },
  lighthouse: { date: "2026-01-14T21:30:00Z", weather: "fair", swell: [1.5, 11], at: `[48.3245, -4.784, 7, 58, -1]` },
  storm: { date: DAY, weather: "storm", swell: [4, 12], at: `[43.0669, 6.1262, 5, 290, -4]` },
  rain: { date: DAY, weather: "rain", swell: [1, 8], at: `[43.0669, 6.1262, 4, 290, -6]` },
  fog: { date: DAY, weather: "fog", swell: [0.6, 8], at: `[43.0669, 6.1262, 4, 290, -4]` },
};
/** page code: how far the ship nearest stands over the water about it, reading after reading [m] */
const RIDES = `(async () => { const out = [], R = __bh.renderer, D = Math.PI / 180; ${OFF}
  for (let k = 0; k < 10; k++) {
    for (const t = performance.now(); performance.now() - t < 500; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); }
    const c = __bh.camera.seaNow().find((x) => x.name === "TEST"); if (!c) continue;
    const [la, lo] = geo(c.p), N = R.earthGroundOf([Math.cos(la * D) * Math.cos(lo * D), Math.cos(la * D) * Math.sin(lo * D), Math.sin(la * D)], 2) - R.tide;
    const a = 6378137, e2 = 0.00669437999014, s = Math.sin(la * D), n = a / Math.sqrt(1 - e2 * s * s), h = Math.hypot(c.p[0], c.p[1]) / Math.cos(la * D) - n - N;
    let sum = 0, m = 0; for (let u = -4; u <= 4; u++) { const w = R.nearSea.waveAt((la + (u / 10) * c.len * Math.cos(250 * D) / 111100) * D, (lo + (u / 10) * c.len * Math.sin(250 * D) / (111300 * Math.cos(la * D))) * D); if (w !== null) { sum += w; m++; } }
    if (m) out.push(+(h - sum / m).toFixed(2)); }
  return out; })()`;
/** the light Saint-Mathieu's lamp brings to the eye now [lux] (the fixed lights about would hide its eclipse) */
const LUX = '(__bh.renderer.lighthouseLamps.find((l) => l.id === "w33092586")?.lux ?? 0)';
/** a whole turn read image by image: the images the flash is on, and its biggest step from an image to the next [share of its
 *  brightest] (images over 40 ms apart left out: a slow image is not a switch) */
const FLASH = `(async () => { const all = [];
  for (const since = performance.now(); performance.now() - since < 16000; ) { __bh.touch();
    all.push([await new Promise((r) => requestAnimationFrame(r)), ${LUX}]); }
  const top = Math.max(...all.map((x) => x[1])); let step = 0;
  for (let i = 1; i < all.length; i++) if (all[i][0] - all[i - 1][0] < 40) step = Math.max(step, Math.abs(all[i][1] - all[i - 1][1]) / top);
  return { seen: all.filter((x) => x[1] > top * 0.01).length, step: +step.toFixed(3) }; })()`;
/** the next flash's first light waited for */
const RISING = `(async () => { let was = true;
  for (const since = performance.now(); performance.now() - since < 32000; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r));
    const on = ${LUX} > 0; if (on && !was) return true; was = on; } return false; })()`;

/** the shore's lamps in and gathered (they come after its relief): the light the ring holds [lux] */
const SHINES = `(async () => { const R = __bh.renderer, D = R.device; let lux = 0;
  for (const t = performance.now(); performance.now() - t < 45000 && lux < 0.006; ) { for (let i = 0; i < 20; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); }
    const g = R.shoreLightRenderer?.ring; if (!g) continue; const b = D.createBuffer({ size: 262144, usage: 9 }), e = D.createCommandEncoder(); e.copyBufferToBuffer(g, 0, b, 0, 262144);
    D.queue.submit([e.finish()]); await b.mapAsync(1); const f = new Float32Array(b.getMappedRange()); lux = 0; for (let i = 3; i < f.length; i += 8) lux += f[i]; b.destroy(); }
  return lux; })()`;
/** the image's mean light under the town (its lights along the left half of the horizon) and where nothing shines, with the shore's lights on
 *  the water and without */
const TOWN = `(async () => { const R = __bh.renderer, D = R.device, f = () => new Promise((q) => requestAnimationFrame(q));
  const half = (x) => { const e = (x >> 10) & 31, m = x & 1023; return (x >> 15 ? -1 : 1) * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24); };
  const read = async () => { const t = R.live, T = t.taau?.on ? t.taau.out : t.hdr, W = T.width, H = T.height, row = Math.ceil((W * 8) / 256) * 256;
    const b = D.createBuffer({ size: row * H, usage: 9 }), e = D.createCommandEncoder(); e.copyTextureToBuffer({ texture: T }, { buffer: b, bytesPerRow: row }, [W, H]);
    D.queue.submit([e.finish()]); await b.mapAsync(1); const u = new Uint16Array(b.getMappedRange().slice(0)); b.destroy();
    const box = (x0, x1, y0, y1) => { let a = 0, n = 0; for (let y = Math.floor(y0 * H); y < y1 * H; y++) for (let x = Math.floor(x0 * W); x < x1 * W; x += 2, n++) a += half(u[(y * row) / 2 + x * 4 + 1]); return a / n; };
    return [box(0.15, 0.4, 0.47, 0.6), box(0.75, 0.98, 0.47, 0.6), box(0.05, 0.4, 0.43, 0.455)]; };
  const mean = async (on) => { R.shoreLightsOn = on; for (let i = 0; i < 25; i++) { __bh.touch(); await f(); } const s = [0, 0];
    for (let k = 0; k < 4; k++) { const a = await read(); s[0] += a[0] / 4; s[1] += a[1] / 4; for (let i = 0; i < 6; i++) { __bh.touch(); await f(); } } return s.map((x) => +x.toPrecision(3)); };
  const off = await mean(false); const on = await mean(true); return { on, off }; })()`;

test.skipIf(!E2E)(
  "the near sea and what lives on it: ships, a carrier, the night, the weather",
  async () => {
    const app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true });
    const wrong: string[] = [];
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: true, autosave: false, earthClouds: 0.25, tide: "mean" });
        document.body.classList.add("hide-ui"); return 1; })()`);
      let geoid = 48;
      for (const name of process.env.LIFE_VIEWS?.split(",") ?? Object.keys(VIEWS)) {
        const V = VIEWS[name]!,
          t0 = Date.now();
        await app.js(`(() => { __bh.game.setDate("${V.date}"); __bh.settings.weather = "${V.weather}"; __bh.camera.carrierClear();
          __bh.renderer.seaOverride = { wind: { hs: ${Math.min(V.swell[0], 1) / 2}, tp: 3.5, to: 1.2 }, swell: { hs: ${V.swell[0]}, tp: ${V.swell[1]}, to: 1.2 }, source: "marine" }; return 1; })()`);
        const place = async () => {
          const [la, lo, h, heading, pitch] = await app.js<number[]>(`((v) => v)(${V.at})`);
          for (let k = 0; k < 3; k++) {
            const hc =
              await app.js<number>(`(async () => { __bh.viewAt(${la}, ${lo}, { altM: ${h! + geoid}, heading: ${heading}, pitch: ${pitch}, fov: 55 });
              for (let i = 0; i < 8; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return __bh.renderer.seaSurf?.hc ?? NaN; })()`);
            if (!Number.isFinite(hc) || Math.abs(hc - h!) < 0.3) break;
            geoid += h! - hc;
          }
        };
        await place();
        await app
          .dataSettled(name, { maxMs: Number(process.env.LIFE_SETTLE ?? 60_000) })
          .catch((e) => console.log(`(not settled: ${String(e).slice(0, 160)})`));
        const ready =
          "(() => { const n = __bh.renderer.nearSea; __bh.touch(); return n?.state === 'drawn' && n.share >= 1 && n.settled; })()";
        for (const since = Date.now(); Date.now() - since < 40_000 && !(await app.js<boolean>(ready)); ) await Bun.sleep(300);
        // (what steams has gone on meanwhile: seen from its side again)
        await place();
        // (the foam laid, the light probe read, the exposure settled: two hundred images of it)
        await app.js(
          `(async () => { for (let i = 0; i < 200; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
        );
        // (what steams: caught up with again, the image settled on it)
        if (/geo\(/.test(V.at)) {
          await place();
          await Bun.sleep(1200);
        }
        if (name === "night" || name === "lamps") console.log(JSON.stringify({ name, lux: await app.js<number>(SHINES) }));
        await app.shot(`${OUT}/${name}.png`);
        // (the town's lights on the water: Sam, 29 Dec 2026)
        if (name === "night") {
          const { on, off } = await app.js<{ on: number[]; off: number[] }>(TOWN);
          console.log(JSON.stringify({ name, on, off }));
          if (!(on[0]! > 1.4 * off[0]!) || on[1]! > off[1]! + 0.1 * on[0]!)
            wrong.push(`${name}: the town's lights on the water ${on} against ${off}`);
          await app.js("__bh.renderer.shoreLightsOn = false");
          await app.shot(`${OUT}/${name}-off.png`);
          await app.js("__bh.renderer.shoreLightsOn = true");
        }
        if (name === "lamps") {
          const ships = await app.js<number>("__bh.renderer.shipLamps.length");
          if (ships < 4) wrong.push(`${name}: ${ships} lamps of the ferry told to the sea`);
        }
        // (a light that turns: its beam caught four times; then one whole flash, the lamp and its reflection rising and falling —
        // Sam, 29 Dec 2026: they came on and went out at once)
        if (name === "lighthouse") {
          for (let k = 0; k < 4; k++) {
            await Bun.sleep(1100);
            await app.snap(`${OUT}/lighthouse-${k}.png`);
          }
          const flash = await app.js<{ seen: number; step: number }>(FLASH);
          console.log(JSON.stringify({ name, flash }));
          if (flash.seen < 20 || flash.step > 0.2)
            wrong.push(`${name}: its flash seen on ${flash.seen} images, its biggest step ${flash.step} of its light`);
          await app.js(RISING);
          for (let k = 0; k < 8; k++) {
            const lux = await app.js<number>(LUX);
            await app.snap(`${OUT}/flash-${k}.png`);
            console.log(JSON.stringify({ flash: k, lux }));
          }
        }
        if (process.env.LIFE_JS) {
          console.log(JSON.stringify(await app.js(await Bun.file(process.env.LIFE_JS).text())));
        }
        // (a hull stands on the water that is drawn: ten readings over five seconds, the waves going by under it)
        if (name === "ferry" || name === "boat") {
          const off = await app.js<number[]>(RIDES);
          const mean = off.reduce((a, b) => a + Math.abs(b), 0) / Math.max(off.length, 1);
          console.log(JSON.stringify({ name, hull: off, mean: +mean.toFixed(2) }));
          if (off.length < 8 || mean > 0.35) wrong.push(`${name}: its hull ${mean.toFixed(2)} m off the water (${off.length} readings)`);
        }
        const state = await app.js<string>("__bh.renderer.nearSea?.state ?? 'none'");
        console.log(JSON.stringify({ name, state, s: Math.round((Date.now() - t0) / 1000) }));
        if (state !== "drawn") wrong.push(`${name}: ${state}`);
      }
      expect(wrong).toEqual([]);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  600_000,
);
