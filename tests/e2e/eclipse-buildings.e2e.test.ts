import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// functional — The buildings in a total eclipse (15 Dec 2026, Sam: « règle le problème des immeubles très lumineux pendant
// l'éclipse »). Burgos, 12 Aug 2026 at 18:29 UTC, in totality: the walls lit only by the sky of the Moon's shadow, they cannot be much
// brighter than that sky. The defect: the light the ground sends back onto the walls (the raster's `bounce`, the tracer's ground's)
// and the traced scenery's (`windsockShade`) took the full Sun — the walls bright orange under the eye opened to the dark (walls ÷ sky
// 5.3 on the shot of 0e7f563a9). Read on the shot: the mean luma of the walls (the town's façades, [0.26, 0.62]–[0.65, 0.82]) over
// the sky's (between the tower and the trees, [0.65, 0.03]–[0.75, 0.28]). Asserted: under 1.5 (0.40 fixed). Positive witness: the
// raster's plain light (renderer.liteSkip 4096: the Sun's light with no transmittance — and no eclipse —) makes the walls glow:
// the measure over 3. No page error. (Not traced: settings.earthPipeline "trace" draws no building in this view — its walls' box is
// the ground there —, so windsockShade's share of the fix is not held here.)
// Done when: the two shots read and asserted. Duration: ~2 min (this Mac, the tiles from earth-data).
const SCENE = "Earth: total eclipse over Burgos, 12 Aug 2026";
const OUT = process.env.ECLIPSE_BLD_OUT ?? "remote-results/eclipse-buildings";
const W = 900,
  H = 584;

/** The walls' mean luma over the sky's, on a shot. */
export function wallsOverSky(file: string) {
  const p = readPng(new Uint8Array(readFileSync(file)));
  const box = ([x0, y0, x1, y1]: [number, number, number, number]) => {
    let s = 0,
      n = 0;
    for (let y = Math.floor(y0 * p.height); y < Math.floor(y1 * p.height); y++)
      for (let x = Math.floor(x0 * p.width); x < Math.floor(x1 * p.width); x++) {
        const i = (y * p.width + x) * p.channels;
        s += 0.2126 * p.data[i]! + 0.7152 * p.data[i + 1]! + 0.0722 * p.data[i + 2]!;
        n++;
      }
    return s / n;
  };
  const walls = box([0.26, 0.62, 0.65, 0.82]),
    sky = box([0.65, 0.03, 0.75, 0.28]);
  return { walls: Math.round(walls * 10) / 10, sky: Math.round(sky * 10) / 10, ratio: Math.round((walls / sky) * 100) / 100 };
}

describe.skipIf(!E2E)("the buildings in a total eclipse", () => {
  test("Burgos in totality: the walls no brighter than the sky of the Moon's shadow", async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ hash: `scene=${encodeURIComponent(SCENE)}`, width: W, height: H, tiles: true });
    const reads: Record<string, unknown>[] = [];
    try {
      await app.press("KeyH", undefined, { shift: true });
      await app.waitFor("document.body.classList.contains('hide-ui')", 5000);
      await app.js(`(__bh.game.setDate("2026-08-12T18:29:00Z"), true)`);
      await app.js(`(() => { __bh.freeze(true); for (let i = 0; i < 3; i++) __bh.step(0); return true; })()`);
      for (const [label, skip] of [
        ["totality", 0],
        ["witness-plain-light", 4096],
      ] as const) {
        await app.scenario(label);
        await app.js(`(() => { __bh.renderer.liteSkip = ${skip}; __bh.touch(); return true; })()`);
        await app.dataSettled(label, { maxMs: 240_000 });
        await app.settled();
        await app.exposureSettled(8000);
        await app.exposureSettled(8000);
        await app.waitFor("document.querySelectorAll('.sp-toast').length === 0", 12_000);
        const r = await app.js<{ ev: number; date: string }>(`({ ev: __bh.renderer.autoExposureEV, date: __bh.game.date() })`);
        const shot = `${OUT}/${label}.png`;
        await app.shot(shot);
        const m = wallsOverSky(shot);
        const read = { label, date: r.date, ev: Math.round(r.ev * 100) / 100, ...m, shot };
        reads.push(read);
        console.log(`  ${label}: ${JSON.stringify({ ...read, shot: undefined })}`);
      }
      await app.js(`(() => { __bh.renderer.liteSkip = 0; __bh.touch(); return true; })()`);
      writeFileSync(`${OUT}/reads.json`, JSON.stringify(reads, null, 1));
      expect(reads[0]!.date).toBe("2026-08-12 18:29");
      expect(reads[0]!.ratio as number).toBeLessThan(1.5);
      // (the witness: the measure sees walls lit by an uneclipsed Sun)
      expect(reads[1]!.ratio as number).toBeGreaterThan(3);
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
    }
  }, 900_000);
});

afterAll(() => stopServer());
