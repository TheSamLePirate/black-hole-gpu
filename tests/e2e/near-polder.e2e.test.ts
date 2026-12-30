// contract — A polder is land under the highest tide (docs/PROBLEMES-A-REGLER.md « les champs sous le niveau de la mer », 30 Dec 2026): the fields of
// Zuidplas and Texel from 160 m, Flevoland from 3 000 m. None of the ground near is the sea; its far fields keep their green, no wet sand's shine on
// them; its ditches and its canals are there; no near sea starts in a canal behind its dyke.
// What a pass teaches: land under the sea's level looks like land. A failure says which: the sea's share, the far fields' blue over their green, the
// inland waters' share, the near sea's state.
// Witness: the code before 30 Dec 2026 — Zuidplas's ditches at 0.0004, Texel's far fields at 1.06 with the near sea drawn; Flevoland passed. Duration: ~1 min 40 s.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

afterAll(stopServer);
const OUT = "remote-results/near-polder";
const W = 1280,
  H = 720;
/** lat, lon [°], heading [°], height [m]; the fields far off [rows of the image]; the least share of ditches, canals and lakes */
const VIEWS = {
  zuidplas: [51.985, 4.62, 60, 160, 340, 380, 0.02],
  texel: [53.05, 4.83, 60, 160, 330, 370, 0.002],
  flevoland: [52.3, 5.55, 0, 3000, 480, 600, 0.002],
} as const;

test.skipIf(!E2E)(
  "a polder is land under the highest tide",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: W, height: H, hash: "scene=game:artemis", tiles: true });
    const got: Record<string, { sea: number; water: number; inland: number; blue: number; near: string }> = {};
    try {
      await app.js(
        `(Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", earthClouds: 0, tide: "high" }), document.body.classList.add("hide-ui"), __bh.game.setDate("2026-07-10T10:30:00Z"), 1)`,
      );
      for (const [name, [lat, lon, heading, up, top, foot]] of Object.entries(VIEWS)) {
        await app.js(
          `(__bh.renderer.liteSkip = 0, __bh.viewAt(${lat}, ${lon}, { altM: ${up} + __bh.sys.geoid(${lat}, ${lon}), heading: ${heading}, pitch: -16, fov: 60 }) ?? null)`,
        );
        await app.dataSettled(name, { maxMs: 20_000 }).catch((e) => console.log(String(e).slice(0, 140)));
        // (the map's dry land is told by the relief's level 12 and finer; the near sea has the time to come, if it would)
        await app.waitFor(
          `(__bh.touch(), __bh.renderer.earthTiles.levels.find((l) => l.z === 12)?.valid && __bh.renderer.earthTiles.standIns === 0 && !/making|reading|again/.test(__bh.renderer.nearSea?.state ?? "none"))`,
          45_000,
        );
        await Bun.sleep(3000);
        await app.shot(`${OUT}/${name}.png`);
        // (the water's pixels, whatever it is — trace.wgsl rasterMark — over the fields on the left: a sea to the horizon while level 12 was coming in)
        const water =
          await app.js<number>(`(async () => { const R = __bh.renderer, D = R.device, T = R.live, b = D.createBuffer({ size: T.moments.size, usage: 9 }), e = D.createCommandEncoder();
          e.copyBufferToBuffer(T.moments, 0, b, 0, T.moments.size); D.queue.submit([e.finish()]); await b.mapAsync(1);
          const m = new Float32Array(b.getMappedRange()), k = T.height / ${H}; let wet = 0, all = 0;
          for (let y = Math.round(330 * k); y < 450 * k; y += 2) for (let x = 0; x < 0.45 * T.width; x += 2) { all++; if (m[2 * (y * T.width + x)] > 3.5e30) wet++; }
          return wet / all; })()`);
        const near = await app.js<string>(`__bh.renderer.nearSea?.state ?? "none"`);
        await app.js(`(__bh.renderer.liteSkip = 512, __bh.touch(), 1)`);
        await Bun.sleep(1500);
        await app.shot(`${OUT}/${name}-kinds.png`);
        const share = async (file: string, y0: number, y1: number, each: (r: number, g: number, b: number) => void) => {
          const p = readPng(await Bun.file(file).bytes()),
            k = p.width / W;
          for (let y = y0; y < y1; y += 2)
            for (let x = 0; x < W; x += 2) {
              const c = p.channels * (Math.floor(y * k) * p.width + Math.floor(x * k));
              each(p.data[c]!, p.data[c + 1]!, p.data[c + 2]!);
            }
        };
        let all = 0,
          sea = 0,
          inland = 0,
          g0 = 0,
          b0 = 0;
        // (liteSkip 512: the sea in red, a river in green, a lake in blue, each far brighter than the ground)
        await share(`${OUT}/${name}-kinds.png`, up > 1000 ? 420 : 340, 700, (r, g, b) => {
          all++;
          if (r > 200 && r > 1.25 * g) sea++;
          else if (Math.max(g, b) > 200 && Math.max(g, b) >= r) inland++;
        });
        await share(`${OUT}/${name}.png`, top, foot, (_r, g, b) => {
          g0 += g;
          b0 += b;
        });
        got[name] = {
          sea: +(sea / all).toFixed(4),
          water: +water.toFixed(4),
          inland: +(inland / all).toFixed(4),
          blue: +(b0 / g0).toFixed(3),
          near,
        };
        console.log(name, JSON.stringify(got[name]));
      }
    } finally {
      app.close();
    }
    for (const [name, v] of Object.entries(VIEWS)) {
      const r = got[name]!;
      expect(r.sea).toBeLessThan(0.004);
      expect(r.inland).toBeGreaterThan(v[6]);
      expect(r.near).toMatch(/no sea near|too high|not here/);
    }
    expect(got.flevoland!.water).toBeLessThan(0.15);
    // (the far fields, haze and all: 1.05 when they shone)
    expect(got.texel!.blue).toBeLessThan(0.92);
  },
  170_000,
);
