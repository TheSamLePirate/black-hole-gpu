import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// The labels of what flies outside, from a cockpit (docs/PLAN-NAVETTE-HELICOPTERES.md, N22) — class: contract. The renderer reads the
// cockpit's own mask under each mark with the scene's depth (renderer.labelProbeFor): an aircraft behind the panel, the roof or a wall is
// hidden with its label and its lights, one in a window is seen. Only the page draws the mask. Marks put by hand, 2 km out, over the view.
// Witness: the mask left out (its texture not found), all are seen — as before 26 Dec 2026.
// CL_OUT (remote-results/cockpit-labels). Duration: ~40 s on the M1 Max.

const OUT = process.env.CL_OUT ?? "remote-results/cockpit-labels";
/** the marks' directions: a grid over the view, x right, y up (tangents) */
const GRID = [-0.6, -0.3, 0, 0.3, 0.6].flatMap((x) => [-0.4, -0.2, 0, 0.2, 0.4].map((y) => [x, y] as const));

describe.skipIf(!E2E)("labels behind a cockpit's walls", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Earth: the Space Shuttle, 340 km up")}`,
      ...{ lang: "fr", width: 1280, height: 720, tiles: true },
    });
    await app.waitFor(`__bh.camera.piloting && !!__bh.renderer.ship.meshes.shuttle`, 90_000);
  }, 150_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the Shuttle's: hidden over its panels, seen in its windows", async () => {
    await app.js(`(() => { const c = __bh.camera, R = __bh.renderer; Object.assign(__bh.settings, { shipMount: "cockpit", dof: false, dynamicResolution: false });
      __bh.refresh(); c.viewReset?.(); c.mountAnim = null;
      const marks = ${JSON.stringify(GRID)}.map(([x, y], i) => ({ id: "m" + i, at: [2000 * x, 2000 * y, 2000], r: 15 }));
      Object.defineProperty(R, "labelAsk", { configurable: true, get: () => ({ marks, fov: __bh.settings.fov, mPerM: 1476.625 }), set() {} }); return 1; })()`);
    await app.waitFor(`!!__bh.renderer.ship.ownMaskOf(__bh.renderer.live.hdr) && __bh.renderer.labelSeen.size >= ${GRID.length}`, 40_000);
    await Bun.sleep(2500);
    await app.shot(`${OUT}/shuttle.png`);
    const seen = () => app.js<boolean[]>(`${JSON.stringify(GRID)}.map((_, i) => __bh.renderer.labelSeen.get("m" + i))`);
    const a = await seen();
    const rows = [0.4, 0.2, 0, -0.2, -0.4].map((y) => GRID.map(([, v], i) => (v === y ? (a[i] ? "o" : "·") : "")).join(""));
    console.log(rows.join("\n"));
    // (the lowest row: the displays; somewhere over it a window)
    expect(GRID.map(([, y], i) => (y === -0.4 ? a[i] : false)).some(Boolean)).toBe(false);
    expect(a.filter(Boolean).length).toBeWithin(3, 16);
    // ---- the witness: no mask, all seen
    await app.js(`(__bh.renderer.ship.ownMaskOf = () => null, 1)`);
    await Bun.sleep(1200);
    expect((await seen()).every(Boolean)).toBe(true);
    expect(app.cdp.errors).toEqual([]);
  }, 120_000);
});
