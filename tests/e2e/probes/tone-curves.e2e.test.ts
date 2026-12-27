import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { M709_2020, pqEncode, SDR_WHITE_NITS, srgbDecodeExt } from "../../../src/hdr10";
import { App, E2E, stopServer } from "../lib/app";
import { placeLow } from "../lib/place";
import { EARTH_SETTINGS, EARTH_VIEWS, sceneryReady } from "../lib/plan-views";
import { writePng } from "../lib/png";

// (a measure) The dark drawn alike in SDR and in the extended range (display.wgsl agxExt, 27 Dec 2026): one frozen image, drawn again by
// the display pass alone in SDR (exportPNG's way) and in the extended range (renderer.exportHDR: 1 = SDR white, up to hdrPeak), by the
// game's curve, « AgX punchy », and by ACES, whose extended range is hdrMap alone, its shadows linear — the witness, as AgX's was. For
// each scene and curve: how far the extended range's dark parts stand from the SDR image's own (sRGB levels of 255, over the pixels SDR
// draws at 1 to 60), and the image's share over SDR white. Scenes: a launch by night over the sea, Paris by night, the Alps under a low
// Sun, Paris by day, the sea at sunset (all by day without clouds); TC_ONLY=name,name some of them. TC_OUT (remote-results/tone-curves):
// <scene>-<curve>-sdr.png, -hdr.png (what of the extended range an SDR screen can show: over white clipped), -hdr-pq.png (16 bits,
// PQ BT.2020, its cICP chunk: an HDR screen shows it whole), figures.json.
// Duration: ~1 min a scene on an M1.
// Done when: AgX's dark within 3 levels of SDR's in every scene, ACES's seen apart by night.
const OUT = process.env.TC_OUT ?? "remote-results/tone-curves";
const ONLY = process.env.TC_ONLY?.split(",");
const CURVES = ["agx", "aces"] as const;
const view = (n: string) => EARTH_VIEWS.find((v) => v.name === n)!;
const SCENES = [
  { name: "launch-night", date: "2026-06-22T04:00:00Z" },
  { name: "paris-night", date: "2026-07-10T22:30:00Z", at: view("paris-low").at },
  { name: "alps-low-sun", date: view("chamonix-low-sun").date, at: view("chamonix-low-sun").at },
  { name: "paris-day", date: view("paris-low").date, at: view("paris-low").at },
  { name: "sunset", date: view("biarritz-sunset").date, at: view("biarritz-sunset").at },
].filter((s) => !ONLY || ONLY.includes(s.name));

const half = (h: number) => {
  const e = (h >> 10) & 31,
    m = h & 1023,
    v = e === 0 ? 2 ** -14 * (m / 1024) : e === 31 ? 0 : 2 ** (e - 15) * (1 + m / 1024);
  return h & 0x8000 ? -v : v;
};
/** a 16-bit PQ BT.2020 PNG (cICP 9, 16, 0, 1) of an extended-sRGB image, 1 = SDR white */
function pqPng(w: number, h: number, v: Float32Array): Uint8Array {
  const raw = Buffer.alloc(h * (1 + 6 * w));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 3 * (y * w + x);
      const l = [0, 1, 2].map((k) => Math.max(srgbDecodeExt(v[i + k]!), 0));
      for (let k = 0; k < 3; k++) {
        const n = M709_2020[3 * k]! * l[0]! + M709_2020[3 * k + 1]! * l[1]! + M709_2020[3 * k + 2]! * l[2]!;
        raw.writeUInt16BE(Math.round(65535 * pqEncode(n * SDR_WHITE_NITS)), y * (1 + 6 * w) + 1 + 6 * x + 2 * k);
      }
    }
  const chunk = (type: string, data: Uint8Array) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, "latin1");
    b.set(data, 8);
    b.writeUInt32BE(Bun.hash.crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([16, 2, 0, 0, 0], 8);
  const sign = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [
    chunk("IHDR", head),
    chunk("cICP", new Uint8Array([9, 16, 0, 1])),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array()),
  ];
  return Buffer.concat([sign, ...parts]);
}

describe.skipIf(!E2E)("the dark in both ranges", () => {
  let app: App | undefined;
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** the frozen image by one curve: SDR's 8 bits, the extended range's floats (RGB, sRGB curve) */
  const grab = async (a: App, tonemap: string) => {
    const o = await a.js<{ w: number; h: number; sdr: string; hdr: string }>(`(async () => {
      const r = __bh.renderer, s = __bh.settings, was = s.tonemap; s.tonemap = "${tonemap}";
      const b64 = async (u) => { const d = await new Promise((q) => { const f = new FileReader(); f.onload = () => q(f.result); f.readAsDataURL(new Blob([u])); });
        return d.slice(d.indexOf(",") + 1); };
      const x = await r.exportRGBA(s, true), y = await r.exportHDR(s, x.width, x.height); s.tonemap = was;
      return { w: x.width, h: x.height, sdr: await b64(x.data), hdr: await b64(y.data) }; })()`);
    const n = o.w * o.h,
      s8 = Buffer.from(o.sdr, "base64"),
      hb = Buffer.from(o.hdr, "base64");
    const sdr = new Uint8Array(3 * n),
      hdr = new Float32Array(3 * n);
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 3; c++) {
        sdr[3 * i + c] = s8[4 * i + c]!;
        hdr[3 * i + c] = half(hb.readUInt16LE(8 * i + 2 * c));
      }
    return { w: o.w, h: o.h, sdr, hdr };
  };

  const figures: Record<string, Record<string, { dark: number; over: number; median: [number, number] }>> = {};
  test.each(SCENES)(
    "$name",
    async (S) => {
      mkdirSync(OUT, { recursive: true });
      app?.close();
      const pad = !S.at;
      const scene = pad ? "Kennedy: the Space Shuttle on launch pad 39A" : "Earth: the Blue Marble";
      const a = (app = await App.boot({ hash: `scene=${encodeURIComponent(scene)}`, width: 1440, height: 810, tiles: true }));
      a.steps([S.name]);
      await a.step(S.name);
      if (pad) {
        await a.waitFor(
          `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k]) && __bh.renderer.launchFxRenderer?.ready`,
          120_000,
        );
        await a.js(`(async () => { const c = __bh.camera, T = () => c.ascent ? c.ascent.t : (c.pads.count?.t ?? -99); __bh.freeze(true);
          __bh.game.setDate("${S.date}"); c.padPlace("lc39a"); Object.assign(__bh.settings, { dynamicResolution: false, shipMount: "free", weather: "clear" });
          c.pads.eye = { from: [1250, 1150, 6], at: [0, 0, 70] }; __bh.step(1 / 30); __bh.game.pad("start", { from: 31 }); __bh.refresh();
          for (let k = 0; T() < 9 && k < 3000; k++) { __bh.step(1 / 30); if (T() > -8 && k % 2 === 0) await new Promise(requestAnimationFrame); } return 1; })()`);
      } else {
        await a.js(
          `(() => { Object.assign(__bh.settings, ${EARTH_SETTINGS}, { ship: true, vessel: "f35", dynamicResolution: false, weather: "clear", earthClouds: 0 }); __bh.game.setDate("${S.date}"); return 1; })()`,
        );
        await a.waitFor(`__bh.fleet.active === "f35"`, 60_000);
        console.log(`  ${JSON.stringify(await placeLow(a, S.at!))}`);
        await a.dataSettled(S.name, { maxMs: 120_000 }).catch((e) => console.log(`  ⚠ ${String(e).slice(0, 200)}`));
        console.log(`  ${JSON.stringify(await sceneryReady(a, 90_000))}`);
      }
      await a.js(`(document.body.classList.add("hide-ui"), 1)`);
      await a.settled(90_000);
      // (the meter at rest: its exposure the same for 2 s)
      await a.js(`(async () => { let e = NaN, t = performance.now(); const t0 = t; while (performance.now() - t < 2000 && performance.now() - t0 < 30000) { __bh.touch();
        await new Promise(requestAnimationFrame); const n = __bh.renderer.autoEVDrawn; if (!(Math.abs(n - e) < 0.02)) { e = n; t = performance.now(); } } return 1; })()`);
      await a.shot(`${OUT}/${S.name}-screen.png`);
      figures[S.name] = {};
      for (const name of CURVES) {
        const { w, h, sdr, hdr } = await grab(a, name === "agx" ? "AgX punchy" : "ACES");
        const clip = Uint8Array.from(hdr, (x) => Math.round(255 * Math.min(Math.max(x, 0), 1)));
        writeFileSync(`${OUT}/${S.name}-${name}-sdr.png`, writePng(w, h, sdr));
        writeFileSync(`${OUT}/${S.name}-${name}-hdr.png`, writePng(w, h, clip));
        writeFileSync(`${OUT}/${S.name}-${name}-hdr-pq.png`, pqPng(w, h, hdr));
        const lum = (v: ArrayLike<number>, i: number) => 0.2126 * v[3 * i]! + 0.7152 * v[3 * i + 1]! + 0.0722 * v[3 * i + 2]!;
        let dark = 0,
          nd = 0,
          over = 0;
        const all: [number[], number[]] = [[], []];
        for (let i = 0; i < w * h; i++) {
          const s = lum(sdr, i),
            e = lum(hdr, i) * 255;
          if (s >= 1 && s <= 60) (dark += e - s), nd++;
          if (Math.max(hdr[3 * i]!, hdr[3 * i + 1]!, hdr[3 * i + 2]!) > 1.005) over++;
          if (i % 7 === 0) all[0].push(s), all[1].push(e);
        }
        const med = (v: number[]) => +v.sort((x, y) => x - y)[v.length >> 1]!.toFixed(1);
        figures[S.name]![name] = {
          dark: +(dark / Math.max(nd, 1)).toFixed(2),
          over: +((100 * over) / (w * h)).toFixed(2),
          median: [med(all[0]), med(all[1])],
        };
      }
      writeFileSync(`${OUT}/figures.json`, `${JSON.stringify(figures, null, 1)}\n`);
      const f = figures[S.name]!;
      console.log(`  ${S.name}: ${JSON.stringify(f)}`);
      expect(a.cdp.errors).toEqual([]);
      if (S.name.endsWith("night")) expect(f.aces!.dark).toBeGreaterThan(8);
      expect(Math.abs(f.agx!.dark)).toBeLessThan(3);
    },
    900_000,
  );
});
