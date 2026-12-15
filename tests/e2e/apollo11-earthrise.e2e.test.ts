import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// functional — The gallery's scene « Apollo 11's Earthrise, 20 July 1969 » (15 Dec 2026, Sam: « crée la scène Lever de Terre depuis
// la Lune basée sur la photo d'Apollo » — AS11-44, magazine V, frames 6547–6564, Mare Smythii, 250 mm). Booted by its URL
// (#scene=…), the interface hidden (⇧H), frozen, its data and kernels in, the exposure settled; shot at the scene's start
// (17:44:30 UTC), then stepped 30 s (the photograph's moment, 17:45:00) and 30 s more. Read on each shot: the horizon's row (the
// Moon's ground, the columns clear of the Earth) and the Earth's top edge (its blue) → the Earth's top over the limb [°] (the
// field 12.6° on 900 px). Asserted: the Earth over the horizon in all three, rising 1.2–1.9° each 30 s (Apollo's westward orbit at
// 110 km: 0.051°/s — tests/earth-view.test.ts; the eastward orbit set it), no page error. The gallery's picture captured
// (__bh.captureScenes → snapshots/, then bun scripts/scene-thumbs.ts).
// Done when: three shots read, the rise in the range, the picture posted. Duration: ~2–4 min (this Mac, the kernels' compile).
const SCENE = "Moon: Apollo 11's Earthrise, 20 July 1969";
const OUT = process.env.EARTHRISE_OUT ?? "remote-results/apollo11-earthrise";
const W = 900,
  H = 900,
  FOV = 12.6;

interface Read {
  label: string;
  date: string;
  ev: number;
  /** the horizon's row, the Earth's top row and its columns [px]; the Earth's top over the limb [°] */
  horizon: number;
  earthTop: number;
  earthX: [number, number];
  topOverLimb: number;
  shot: string;
}

/** The horizon (the median row, over the columns clear of the Earth, where the grey ground begins from the top) and the Earth's
 *  top edge (the highest row of blue pixels over the horizon). */
function measure(file: string) {
  const p = readPng(new Uint8Array(readFileSync(file)));
  const at = (x: number, y: number) => {
    const i = (y * p.width + x) * p.channels;
    return [p.data[i]!, p.data[i + 1]!, p.data[i + 2]!] as const;
  };
  const blue = (x: number, y: number) => {
    const [r, g, b] = at(x, y);
    return b > 60 && b > r + 15 && b >= g;
  };
  let earthTop = p.height,
    x0 = p.width,
    x1 = -1;
  for (let y = 0; y < p.height; y++)
    for (let x = 0; x < p.width; x++)
      if (blue(x, y)) {
        earthTop = Math.min(earthTop, y);
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
      }
  const rows: number[] = [];
  for (let x = 4; x < p.width - 4; x += 6) {
    if (x1 >= 0 && x > x0 - 30 && x < x1 + 30) continue;
    for (let y = 0; y < p.height; y++) {
      const [r, g, b] = at(x, y);
      if (0.2126 * r + 0.7152 * g + 0.0722 * b > 40 && !blue(x, y)) {
        rows.push(y);
        break;
      }
    }
  }
  rows.sort((a, b) => a - b);
  const horizon = rows.length ? rows[rows.length >> 1]! : -1;
  return { horizon, earthTop, earthX: [x0, x1] as [number, number], topOverLimb: ((horizon - earthTop) * FOV) / p.height };
}

describe.skipIf(!E2E)("Apollo 11's Earthrise: the gallery's scene", () => {
  test("the Earth rises over Mare Smythii as Apollo's orbit carries the camera west", async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ hash: `scene=${encodeURIComponent(SCENE)}`, width: W, height: H, tiles: true });
    const reads: Read[] = [];
    try {
      await app.press("KeyH", undefined, { shift: true });
      await app.waitFor("document.body.classList.contains('hide-ui')", 5000);
      await app.js(`(() => { __bh.freeze(true); __bh.touch(); return true; })()`);
      for (const [label, dt] of [
        ["start", 0],
        ["photo", 30],
        ["later", 30],
      ] as const) {
        await app.scenario(`${label} (+${dt} s)`);
        // (30 s of the orbit in half-second steps: the camera's geodesic as the loop would step it)
        if (dt) await app.js(`(() => { for (let i = 0; i < ${dt * 2}; i++) __bh.step(0.5); __bh.touch(); return true; })()`);
        await app.dataSettled(label, { maxMs: 240_000 });
        await app.settled();
        await app.exposureSettled(8000);
        await app.exposureSettled(8000);
        await app.waitFor("document.querySelectorAll('.sp-toast').length === 0", 12_000);
        const r = await app.js<{ ev: number; date: string }>(`({ ev: __bh.renderer.autoExposureEV, date: __bh.game.date() })`);
        const shot = `${OUT}/${label}.png`;
        await app.shot(shot);
        const m = measure(shot);
        const read: Read = {
          label,
          date: r.date,
          ev: Math.round(r.ev * 100) / 100,
          ...m,
          topOverLimb: Math.round(m.topOverLimb * 1000) / 1000,
          shot,
        };
        reads.push(read);
        console.log(`  ${label}: ${JSON.stringify({ ...read, shot: undefined })}`);
      }
      writeFileSync(`${OUT}/reads.json`, JSON.stringify(reads, null, 1));
      // (the gallery's picture: the scene from its start, as a first visit shows it)
      const n = await app.js<number>(`__bh.captureScenes([${JSON.stringify(SCENE)}])`);
      expect(n).toBe(1);
      for (const r of reads) {
        expect(r.horizon).toBeGreaterThan(0);
        expect(r.earthTop).toBeLessThan(r.horizon);
      }
      for (let i = 1; i < reads.length; i++) {
        const rise = reads[i]!.topOverLimb - reads[i - 1]!.topOverLimb;
        expect(rise).toBeGreaterThan(1.2);
        expect(rise).toBeLessThan(1.9);
      }
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
    }
  }, 900_000);
});

afterAll(() => stopServer());
