// contract — by day the sky is never black over the sea (Sam, 30 Dec 2026, kerr-mini: « on voyait encore la mer, le sol, l'avion, les nuages (blanc)
// mais le ciel noir »): the F-35 put at 120 m off Bormes on a page just opened, then again three times, the near sea thrown away before each: one after
// the other four of them appear in the page. The darkest quarter of the image's upper part read from the first drawn image on, until each sea has been
// there for three seconds.
// What a pass teaches: neither the start (the waiting sky, the traced one) nor a near sea that appears leaves the sky black. What a failure says: which
// sea, how dark against the sky before it. SKY_WITNESS=1 keeps the veil of spray a sea was prepared with, as until then: the test must fail.
// Duration: ~2 min. SKY_OUT: an image of each sea.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.SKY_OUT ?? "remote-results/sky-lit";
const SEAS = 4;
/** page code: the mean of the darkest quarter of the image's upper quarter (0 … 255); null: the canvas not read in time */
const DARK = `(async () => { const R = __bh.renderer, c = (window.__skyRead ??= Object.assign(document.createElement("canvas"), { width: 96, height: 54 })), x = c.getContext("2d");
  for (let k = 0; k < 12; k++) { __bh.touch(); const n = R.completedFrames; await new Promise((f) => requestAnimationFrame(f)); if (R.completedFrames === n && k < 11) continue;
    x.drawImage(R.canvas ?? document.querySelector("canvas"), 0, 0, 96, 54); const d = x.getImageData(0, 0, 96, 13).data, v = []; for (let i = 0; i < d.length; i += 4) v.push(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    if (!v.some((q) => q > 0)) continue; v.sort((a, b) => a - b); const q = v.slice(0, v.length >> 2); return +(q.reduce((a, b) => a + b, 0) / q.length).toFixed(1); } return null; })()`;
/** page code: each sea ready held ten images more before it shows — what a slow machine does, its programs or its bed still awaited: with no spray in
 *  the air the water has then stopped drawing its veil. `kept`: the defect put back, that veil not asked for again */
const HELD = (
  kept: boolean,
) => `(() => { setInterval(() => { const s = __bh.renderer.nearSea?.sea; if (!s || s.__held || s.shown) return; s.__held = 1; const own = s.water.arrive;
  s.water.arrive = (c, t) => { if (!own(c, t)) return false; const veil = s.water.water.below.picture.air.target; if (${kept} && !veil.__kept) { veil.__kept = 1; veil.textureNeedsUpdate = false; Object.defineProperty(veil, "textureNeedsUpdate", { get: () => false, set: () => {} }); }
    return ++s.__held > 12; }; }, 0); return 1; })()`;

test.skipIf(!E2E)(
  "by day, no black sky at the start nor when a near sea appears",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
    const wrong: string[] = [];
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true,
        flightMode: "plane", f35AutoProtect: false, vessel: "f35" }); __bh.game.setDate("2026-07-10T15:30:00Z"); document.body.classList.add("hide-ui");
        __bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3, to: 1.2 }, swell: { hs: 0.7, tp: 8, to: 1.2 }, source: "marine" }; return 1; })()`);
      await app.waitFor(`__bh.fleet.active === "f35"`, 60_000);
      await app.js(HELD(!!process.env.SKY_WITNESS));
      for (let sea = 1; sea <= SEAS; sea++) {
        await app.js(
          `(__bh.renderer.nearSea?.release(), __bh.game.flyAt(43.06, 6.4, 120, 340, 110), __bh.camera.pilot.throttle = 0.45, __bh.settings.shipMount = "chase", __bh.refresh(), __bh.camera.viewReset?.(), 1)`,
        );
        // (the stage in lines while no kernel is there yet, Sam's choice, is dark: the first image of the scene waited for)
        await app.waitFor("(__bh.touch(), !__bh.renderer.stage0Phase && !__bh.renderer.sceneMissing)", 30_000);
        await Bun.sleep(600);
        const before: number[] = [],
          after: number[] = [];
        const read = async (to: number[]) => {
          const l = await app.js<number | null>(DARK);
          if (l !== null) to.push(l);
        };
        const drawn = () => app.js<boolean>(`__bh.renderer.nearSea?.state === "drawn"`);
        for (const since = Date.now(); Date.now() - since < 45_000 && !(await drawn()); await Bun.sleep(200)) await read(before);
        expect(await drawn(), `sea ${sea}: there`).toBe(true);
        for (const since = Date.now(); Date.now() - since < 3_000; await Bun.sleep(100)) await read(after);
        const usual = Math.max(...before),
          least = Math.min(...before, ...after);
        console.log(
          `sky, sea ${sea}: ${Math.min(...before)} to ${usual} before it (${before.length} readings), ${Math.min(...after)} to ${Math.max(...after)} once there (${after.length})`,
        );
        await app.shot(`${OUT}/sea-${sea}.png`);
        expect(usual, "a sky of day").toBeGreaterThan(50);
        if (least < 0.4 * usual) wrong.push(`sea ${sea}: ${least} against ${usual}`);
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
    expect(wrong, "a black sky by day").toEqual([]);
  },
  400_000,
);
