// Duration: at most 10 min — a budget, never timed.
import { afterAll, beforeAll, expect, test, describe } from "bun:test";
import { App, E2E, stopServer } from "../lib/app";
const LEVERS: [string, string, string][] = [
  ["rien (A/A)", "0", "0"],
  ["sans le pas (maillages)", "c.padShips = () => []", "delete c.padShips"],
  [
    "sans la pile ni le pas",
    "window.G ??= c.padShips; c.padShips = () => []; S.ship = false; __bh.refresh()",
    "delete c.padShips; S.ship = true; __bh.refresh()",
  ],
  ["ombres de l'appareil en petit", "S.lightCraftShadow = 'on'; __bh.refresh()", "S.lightCraftShadow = 'auto'; __bh.refresh()"],
  ["sans le décor (arbres, routes, bâtiments)", "S.earthScenery = 'off'; __bh.refresh()", "S.earthScenery = 'balanced'; __bh.refresh()"],
  ["sans ombres du décor", "S.earthSceneryShadows = false; __bh.refresh()", "S.earthSceneryShadows = true; __bh.refresh()"],
  ["sans nuages", "S.earthCloudStyle = S.earthCloudStyle; S.weather = 'clear'; __bh.refresh()", "S.weather = 'fair'; __bh.refresh()"],
];
describe.skipIf(!E2E)("pad levers", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      width: 1440,
      height: 810,
      tiles: true,
    });
    await app.waitFor(`__bh.camera.pads.on && !!__bh.renderer.ship.meshes["lc39-base"]`, 60_000);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  test("levers", async () => {
    await app.js(
      `(async () => { const c = __bh.camera, S = __bh.settings; console.log(S.earthScenery, S.weather, S.lightCraftShadow); S.fpsCap = "off"; S.dynamicResolution = false; S.shipMount = "around"; __bh.refresh(); for (let k = 0; k < 20; k++) await new Promise(requestAnimationFrame); Object.assign(c.outside, { yaw: 40, pitch: 6, dist: 150 }); return 1; })()`,
    );
    await app.settled(45_000).catch(() => {});
    await Bun.sleep(3000);
    await app.js(`(__bh.freeze(true), 1)`);
    console.log(
      "   ",
      JSON.stringify(
        await app.js(
          `(() => { const S = __bh.settings; return { sc: S.earthScenery, w: S.weather, l: S.lightCraftShadow, scale: __bh.game.perf().renderScale, block: __bh.game.perf().block, img: __bh.game.perf().image }; })()`,
        ),
      ),
    );
    const one = async () =>
      app.js<number>(
        `(async () => { const a = [], t0 = performance.now(); while (performance.now() - t0 < 2500) { __bh.touch(); await new Promise(requestAnimationFrame); if (performance.now() - t0 > 1000) a.push(__bh.game.perf({ gpu: true }).gpuFrameMs); } return a.sort((x, y) => x - y)[a.length >> 1]; })()`,
      );
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
    for (const [name, on, off] of LEVERS) {
      const g: [number[], number[]] = [[], []];
      for (const v of [0, 1, 1, 0, 0, 1] as const) {
        await app.js(`(() => { const c = __bh.camera, S = __bh.settings; ${v ? on : off}; return 1; })()`);
        if (/décor/.test(name)) await app.settled(30_000).catch(() => {});
        await Bun.sleep(600);
        g[v].push(await one());
      }
      await app.js(`(() => { const c = __bh.camera, S = __bh.settings; ${off}; return 1; })()`);
      if (/décor/.test(name)) await app.settled(30_000).catch(() => {});
      console.log(
        `>> ${name.padEnd(44)} ${med(g[0]).toFixed(1)} -> ${med(g[1]).toFixed(1)} ms : ${(med(g[1]) - med(g[0])).toFixed(1)}   ${g.map((q) => q.map((x) => x.toFixed(1)).join(" ")).join(" | ")}`,
      );
    }
    expect(1).toBe(1);
  }, 500_000);
});
