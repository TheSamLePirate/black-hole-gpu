import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { M_SECONDS } from "../../src/system/solar";
import { App, E2E, stopServer } from "./lib/app";
import { FORMER } from "./lib/former-views";
import { readPng } from "./lib/png";

// probe-perf — The sky's photometry and the auto exposure (15 Dec 2026, Sam: « rendre la luminosité du ciel réaliste et
// exposition automatique AAA : le fond du ciel, les étoiles, la Lune, les planètes, la Terre vue de la Lune, l'ISS ; tester avec
// des vues de l'espace, de la surface terrestre, une conjonction Lune + planètes ; reproduire la vue de la Terre depuis la Lune
// d'Apollo 11 du 20 juillet 1969 » — AS11-44 (magazine V, the Earthrise frames 6547–6564), Earthrise over Mare Smythii, 250 mm, just before the LM's undocking).
// Each view a scene (a built-in one, or one written here: its pose, its date), frozen, its data and kernels in, the exposure
// brought to the meter, the interface hidden (⇧H), shot twice: the sky's photometry lever off (renderer.skyPhotometryOff: the sky
// kept on screen as before) and on. Read: the exposure [EV], the space raise; on the shot: the point sources (isolated bright
// pixels: the stars, the planets), white-saturated pixels, the mean; for Apollo 11 the Earth's lit disc and the Moon's ground,
// against the photograph's (Earth 172, Moon 112, sky 6 — sRGB means, its scan 2000²).
// SKY_VIEWS: a comma list of view names to run (all by default). SKY_ONLY_ON=1: the lever on only.
// Done when: every view shot, no page error (a probe: its numbers are read, then asserted once the lots are in).
// Duration: ~1 min a view and lever state (this Mac).
const OUT = process.env.SKY_OUT ?? "remote-results/sky-photometry";
const EPOCH = Date.UTC(2067, 0, 1);
const timeOf = (iso: string) => (Date.parse(iso) - EPOCH) / 1000 / M_SECONDS;

interface View {
  name: string;
  /** the built-in scene the view starts from */
  base: string;
  /** what the view changes in it (pose, fov, exposure…) */
  over?: Record<string, unknown>;
  /** its UTC date */
  date?: string;
  w?: number;
  h?: number;
  /** the regions read on the shot: name → [x0, y0, x1, y1] in shares of the image, lit pixels only (luma ≥ 20) or all */
  regions?: Record<string, [number, number, number, number, boolean]>;
}

const VIEWS: View[] = [
  // AS11-44 (magazine V, the Earthrise frames 6547–6564): from the CSM/LM's orbit (~110 km) at 2° N 101.3° E, the Earth 68 % lit 1.4° over the limb at Mare Smythii,
  // the Sun high (« sun angle high »); 250 mm on 55 mm film: 12.6°. The look 1.93° under the Earth's centre: the limb at the
  // photograph's place (the photograph turned a quarter: its Moon on the right — up here)
  {
    name: "apollo11",
    base: "Moon: Earthrise",
    over: { ship: false, fov: 12.6, exposure: 0, pose: { body: "moon", at: [2, 101.6], altKm: 110, look: "earth", off: [0, -1.93] } },
    date: "1969-07-20T17:45:00Z",
    w: 900,
    h: 900,
    regions: { earth: [0.42, 0.2, 0.58, 0.5, true], moon: [0.1, 0.72, 0.9, 0.98, false], sky: [0.05, 0.03, 0.3, 0.2, false] },
  },
  // the same, exposed as the film was: 2 EV over the incident meter's (the photograph's scan: its clouds at white, its ground 112)
  {
    name: "apollo11-film",
    base: "Moon: Earthrise",
    over: { ship: false, fov: 12.6, exposure: 2, pose: { body: "moon", at: [2, 101.6], altKm: 110, look: "earth", off: [0, -1.93] } },
    date: "1969-07-20T17:45:00Z",
    w: 900,
    h: 900,
    regions: { earth: [0.42, 0.2, 0.58, 0.5, true], moon: [0.1, 0.72, 0.9, 0.98, false], sky: [0.05, 0.03, 0.3, 0.2, false] },
  },
  // on the Moon's plains in the afternoon: the sunlit ground and the black sky over it (Apollo's surface photographs: no stars)
  { name: "moon-plains", base: "Moon: an afternoon on the plains", over: FORMER.moonPlains },
  // in lunar orbit, the Sun high behind, looking into empty space (the eye's to adapt: the stars when nothing sunlit is seen)
  {
    name: "lunar-orbit-space",
    base: "Moon: Earthrise",
    over: { ship: false, fov: 60, exposure: 0, pose: { body: "moon", at: [2, 101.3], altKm: 110, look: "earth", off: [-40, 50] } },
    date: "1969-07-20T17:45:00Z",
  },
  // low Earth orbit over the Amazon, the day side, the limb and space above it (the ISS's photographs: no stars)
  { name: "leo-day", base: "Earth: low orbit over the Amazon" },
  // over Japan at midnight, in the Earth's shadow: the cities and the stars
  { name: "leo-night", base: "Earth: the night side, Japan's lights", over: FORMER.nightSide },
  // Paranal past midnight near the new Moon: the Milky Way
  { name: "atacama-night", base: "Earth: the Milky Way over the Atacama", over: FORMER.atacama },
  // Uluru under the full Moon
  { name: "uluru-moon", base: "Earth: moonlit night at Uluru" },
  // a winter afternoon: the blue sky (no stars)
  { name: "brittany-day", base: "Earth: a winter afternoon in Brittany", over: FORMER.brittany },
  // the Moon, Jupiter and Mars within 4° in the dusk over the Île-de-France, 15 Apr 2027 19:30 UTC (the Sun 8° down)
  {
    name: "conjunction-2027",
    base: "Earth: a winter afternoon in Brittany",
    over: {
      ship: false,
      weather: "fair",
      earthClouds: 0,
      fov: 40,
      exposure: 0,
      target: "moon",
      pose: { at: [48.4, 2.7], look: "moon", off: [0, -8] },
    },
    date: "2027-04-15T19:30:00Z",
  },
  // the Moon and Venus in the dusk, 27 Apr 2028 19:50 UTC
  {
    name: "conjunction-2028",
    base: "Earth: a winter afternoon in Brittany",
    over: {
      ship: false,
      weather: "fair",
      earthClouds: 0,
      fov: 30,
      exposure: 0,
      target: "moon",
      pose: { at: [48.4, 2.7], look: "moon", off: [0, -6] },
    },
    date: "2028-04-27T19:50:00Z",
  },
  // an ISS pass over Paris before dawn, 16 Dec 2026 06:22 UTC: WSW 248°, 36° up, 686 km away, −3.5 (photo/iss-pass.ts issSight);
  // the Sun ~13° down. The station a point among the stars (renderer.issPointNow); the camera 80 m over the Luxembourg garden
  {
    name: "iss-pass",
    base: "Earth: a winter afternoon in Brittany",
    over: {
      weather: "fair",
      earthClouds: 0,
      fov: 50,
      exposure: 0,
      pose: { at: [48.8462, 2.3372], standM: 80, heading: 248, off: [0, 30] },
    },
    date: "2026-12-16T06:22:00Z",
  },
];

interface Read {
  name: string;
  lever: "off" | "on";
  ev: number;
  raise: number;
  /** the exposure the sky's absolute scale is set at (renderer.skyAnchorEV), the ISS's point (renderer.issPointNow) */
  anchor: number;
  iss: { mag: number; ratio: number } | null;
  points: number;
  sat: number;
  mean: number;
  regions: Record<string, number>;
  shot: string;
}

function measure(file: string, v: View) {
  const p = readPng(new Uint8Array(readFileSync(file)));
  const W = p.width,
    H = p.height;
  const Y = new Float32Array(W * H);
  let sat = 0,
    sum = 0;
  for (let i = 0; i < W * H; i++) {
    const r = p.data[i * p.channels]!,
      g = p.data[i * p.channels + 1]!,
      b = p.data[i * p.channels + 2]!;
    Y[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += Y[i]!;
    if (r >= 250 && g >= 250 && b >= 250) sat++;
  }
  // (a point source: a pixel the brightest of its 5×5, ≥ 25, its ring 2 px out under half of it)
  let points = 0;
  for (let y = 2; y < H - 2; y++)
    for (let x = 2; x < W - 2; x++) {
      const c = Y[y * W + x]!;
      if (c < 25) continue;
      let top = true,
        ring = 0;
      for (let dy = -2; dy <= 2 && top; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const q = Y[(y + dy) * W + x + dx]!;
          if (q > c) {
            top = false;
            break;
          }
          if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) ring = Math.max(ring, q);
        }
      if (top && ring < 0.5 * c) points++;
    }
  const regions: Record<string, number> = {};
  for (const [k, [x0, y0, x1, y1, litOnly]] of Object.entries(v.regions ?? {})) {
    let s = 0,
      n = 0;
    for (let y = Math.floor(y0 * H); y < Math.floor(y1 * H); y++)
      for (let x = Math.floor(x0 * W); x < Math.floor(x1 * W); x++) {
        const q = Y[y * W + x]!;
        if (litOnly && q < 20) continue;
        s += q;
        n++;
      }
    regions[k] = n ? Math.round((10 * s) / n) / 10 : 0;
  }
  return { points, sat, mean: Math.round((10 * sum) / (W * H)) / 10, regions };
}

const only = (process.env.SKY_VIEWS ?? "").split(",").filter(Boolean);
const runViews = only.length ? VIEWS.filter((v) => only.includes(v.name)) : VIEWS;

describe.skipIf(!E2E)("the sky's photometry and the auto exposure", () => {
  const reads: Read[] = [];

  test("views shot with the lever off and on", async () => {
    mkdirSync(OUT, { recursive: true });
    for (const v of runViews) {
      const app = await App.boot({ hash: `scene=${encodeURIComponent(v.base)}`, width: v.w ?? 1280, height: v.h ?? 800, tiles: true });
      try {
        await app.press("KeyH", undefined, { shift: true });
        await app.waitFor("document.body.classList.contains('hide-ui')", 5000);
        {
          // (without the craft: no HUD over the sky — the scene its camera alone)
          const p = { ship: false, ...(v.over ?? {}), ...(v.date ? { time: timeOf(v.date) } : {}) };
          await app.js(`(() => { const k = "sky-photometry ${v.name}"; __bh.presets[k] = { ...__bh.presets[${JSON.stringify(v.base)}],
              ...${JSON.stringify(p)} }; __bh.preset(k); __bh.touch(); return true; })()`);
        }
        for (const lever of process.env.SKY_ONLY_ON ? (["on"] as const) : (["off", "on"] as const)) {
          await app.scenario(`${v.name} (${lever})`);
          await app.js(`(() => { __bh.renderer.skyPhotometryOff = ${lever === "off"}; __bh.freeze(true);
              for (let i = 0; i < 3; i++) __bh.step(0); __bh.touch(); return true; })()`);
          await app.dataSettled(v.name, { maxMs: 240_000 });
          await app.settled();
          await app.exposureSettled(8000);
          await app.exposureSettled(8000);
          await app.waitFor("document.querySelectorAll('.sp-toast').length === 0", 12_000);
          const r = await app.js<{ ev: number; raise: number; date: string; anchor: number; iss: { mag: number; ratio: number } | null }>(
            `({ ev: __bh.renderer.autoExposureEV, raise: __bh.renderer.spaceRaiseNow ?? 1, date: __bh.game.date(),
              anchor: __bh.renderer.skyAnchorEV ?? 0, iss: __bh.renderer.issPointNow ?? null })`,
          );
          const shot = `${OUT}/${v.name}-${lever}.png`;
          await app.shot(shot);
          const m = measure(shot, v);
          const read: Read = {
            name: v.name,
            lever,
            ev: Math.round(r.ev * 100) / 100,
            raise: r.raise,
            anchor: Math.round(r.anchor * 100) / 100,
            iss: r.iss,
            ...m,
            shot,
          };
          reads.push(read);
          console.log(`  ${v.name} ${lever}: ${r.date} ${JSON.stringify({ ...read, shot: undefined })}`);
          // (a diagnosis — SKY_JS: an expression read in the page after the shot)
          if (process.env.SKY_JS) console.log(`  js ${v.name} ${lever}: ${JSON.stringify(await app.js(process.env.SKY_JS))}`);
          // (a diagnosis — SKY_DIAG "x,y": the brightest pixel near there as the stars' brightness, hence the points' gain, falls)
          const diag = (process.env.SKY_DIAG ?? "").split(",").map(Number);
          if (lever === "on" && diag.length === 2) {
            for (const f of [1, 0.25, 1 / 14]) {
              await app.js(`(() => { __bh.settings.starBrightness = ${f}; __bh.touch(); return true; })()`);
              await app.settled();
              const ds = `${OUT}/${v.name}-diag-${f.toFixed(3)}.png`;
              await app.shot(ds);
              const p = readPng(new Uint8Array(readFileSync(ds)));
              let top = 0;
              for (let y = diag[1]! - 6; y <= diag[1]! + 6; y++)
                for (let x = diag[0]! - 6; x <= diag[0]! + 6; x++) {
                  const i = (y * p.width + x) * p.channels;
                  top = Math.max(top, p.data[i]! + p.data[i + 1]! + p.data[i + 2]!);
                }
              const g = await app.js<number>(`__bh.renderer.autoExposureEV`);
              console.log(`  diag ${v.name} starBrightness ${f.toFixed(3)}: brightest ${(top / 3).toFixed(0)} ev ${g.toFixed(2)}`);
            }
            await app.js(`(() => { __bh.settings.starBrightness = 1; __bh.touch(); return true; })()`);
          }
        }
        expect(app.cdp.errors).toEqual([]);
      } finally {
        app.close();
      }
    }
    writeFileSync(`${OUT}/reads.json`, JSON.stringify(reads, null, 1));
  }, 1_800_000);
});

afterAll(() => stopServer());
