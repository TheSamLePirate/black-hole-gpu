// contract — The near sea first shows on the ground as it is (docs/PROBLEMES-A-REGLER.md « une bande de sable au large », 30 Dec 2026): come at once to
// 26 m over the sea off Porquerolles, the relief still coming in: at the first image that has the near sea, nearly none of its squares has a dry bed
// where the coast has metres of water, or the reverse. Laid on the first, coarse relief, they stood for forty seconds as a bank of sand a kilometre off.
// Witness: the waiting taken away, the first image has them.
// What a pass teaches: one never sees a shore that is not there; a failure says how many of the places read are wrong.
// Duration: ~1 min 10 s. FIRST_WITNESS=0: without the witness.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = "remote-results/near-first";
const AT = [43.01206, 6.23107] as const;

/** page code: waits for the first image with the near sea, then compares its squares' bed with the coast's, fifty places a square */
const FIRST = (held: boolean) => `(async () => { const R = __bh.renderer, t0 = performance.now();
  while (performance.now() - t0 < 45000) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); const w = R.nearSea?.sea?.water; if (w && !${held}) Object.defineProperty(w, "astray", { value: false, configurable: true }); if (R.nearSea?.share > 0) break; }
  const n = R.nearSea; if (!(n?.share > 0)) return { state: n?.state ?? "none" };
  let all = 0, off = 0; for (const t of n.sea.water.water.pager.tiles.values()) { const r = t.water?.region; if (!r) continue;
    for (let j = r.height >> 4; j < r.height; j += r.height >> 3) for (let i = r.width >> 4; i < r.width; i += r.width >> 3) { const is = n.coast.height(r.origin[0] + (i + 0.5) * r.cell, r.origin[1] + (j + 0.5) * r.cell), has = r.bed[j * r.width + i] / 1000; all++; if (Math.min(has, is) < 0.5 && Math.abs(has - is) > 3) off++; } }
  return { state: n.state, after: Math.round(performance.now() - t0), places: all, off: +(off / Math.max(all, 1)).toFixed(4) }; })()`;

async function first(held: boolean) {
  const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
  try {
    await app.js(
      `(Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", tide: "mean" }), __bh.game.setDate("2026-07-10T15:30:00Z"), 1)`,
    );
    await app.js(
      `__bh.viewAt(${AT[0]}, ${AT[1]}, { altM: 26 + __bh.sys.geoid(${AT[0]}, ${AT[1]}), heading: 5, pitch: -14, fov: 45 }) ?? null`,
    );
    const r = await app.js<{ state: string; after?: number; places?: number; off?: number }>(FIRST(held));
    await Bun.sleep(1200);
    await app.shot(`${OUT}/${held ? "first" : "witness"}.png`);
    console.log(JSON.stringify({ held, ...r }));
    return r;
  } finally {
    app.close();
  }
}

test.skipIf(!E2E)(
  "the near sea's first image lies on the ground as it is",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const r = await first(true);
    expect(r.state).toBe("drawn");
    expect(r.places!).toBeGreaterThan(500);
    expect(r.off!).toBeLessThan(0.01);
    if (process.env.FIRST_WITNESS !== "0") expect((await first(false)).off!).toBeGreaterThan(0.015);
  },
  150_000,
);
