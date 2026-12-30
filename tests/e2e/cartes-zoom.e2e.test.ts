import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The chart holds still (Sam, 30 Dec 2026: « la carte et mini carte quand zoom au max (et c'est par defaut), elle vibre/blink »): nothing asked and
// nothing moving, its zoom, its level of tiles and its picture change no more once settled — parked at an airfield 66 m up (its range by itself:
// the closest), at the closest by hand, over the whole screen, in a helicopter, on foot; in steady flight, its zoom asked changes no more either.
// The zoom asked, the zoom shown and the level read at every image for four seconds.
// Duration: ~3 min on kerr-mini
// Done when: the helicopter's chart, on the ground, has been watched. (E2E_SHOTS=<dir>: images in a row.)

describe.skipIf(!E2E)("the chart holds still", () => {
  let a: App;
  const shots = process.env.E2E_SHOTS;
  interface Watch {
    n: number;
    /** the zoom asked changed so many times, between; the zoom shown, between; the levels of tiles; images whose picture jumped */
    asked: number;
    askedIn: [number, number];
    shownIn: [number, number];
    levels: number[];
    jumps: number;
  }
  const watch = (s = 4, canvas = "null") =>
    a.js<Watch>(
      `new Promise((ok) => {
        const M = __bh.flight.hud.tacMap, V = M.view, G = M.ground, mini = ${canvas};
        const small = document.createElement("canvas"); small.width = small.height = 32;
        const g = small.getContext("2d", { willReadFrequently: true });
        const z = [], t = [], lv = new Set(); let was = null, jumps = 0; const t0 = performance.now();
        const step = () => {
          z.push(V.zoom); t.push(V.zoomTo); lv.add(G.stats().level);
          g.drawImage(mini ?? M.cv, 0, 0, 32, 32);
          const p = g.getImageData(0, 0, 32, 32).data;
          if (was) { let d = 0; for (let i = 0; i < p.length; i++) d += Math.abs(p[i] - was[i]); if (d / p.length > 1) jumps++; }
          was = p;
          if (performance.now() - t0 < ${s * 1000}) requestAnimationFrame(step);
          else ok({ n: z.length, asked: t.filter((x, i) => i && x !== t[i - 1]).length, askedIn: [Math.min(...t), Math.max(...t)],
            shownIn: [Math.min(...z), Math.max(...z)], levels: [...lv].sort(), jumps });
        };
        step();
      })`,
    );
  const settled = async (what: string) => {
    await a.scenario(what);
    await a.waitFor(`__bh.flight.hud.tacMap.state().complete`, 45_000);
    await Bun.sleep(1500);
  };
  const say = (what: string, w: Watch) =>
    console.log(
      `  ${what}: ${w.n} images; zoom asked changed ${w.asked}×, ${w.askedIn.map((x) => x.toFixed(2)).join("–")}; shown ${w.shownIn.map((x) => x.toFixed(2)).join("–")}; tiles z${w.levels.join(", z")}; ${w.jumps} jumps`,
    );
  const still = (w: Watch) =>
    expect({ asked: w.asked, moved: w.shownIn[1] - w.shownIn[0] > 0.01, levels: w.levels.length, jumps: w.jumps }).toEqual({
      ...{ asked: 0, moved: false, levels: 1, jumps: 0 },
    });
  const strip = async (n: string) => {
    if (!shots) return;
    for (let k = 0; k < 4; k++) await a.shot(`${shots}/${n}-${k}.png`);
  };

  beforeAll(async () => {
    a = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await a.js(`(() => { __bh.settings.vessel = "f35"; __bh.settings.traffic = false; return 1; })()`);
    await a.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await a.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); return 1; })()`);
    await a.waitFor(`!!document.querySelector("[data-testid=jetmap]")?.getBoundingClientRect().width`, 20_000);
    await a.waitFor(`__bh.camera.geoNow()?.gs < 0.5`, 60_000);
  }, 300_000);
  afterAll(() => {
    a?.close();
    stopServer();
  });

  test("parked, the panel's, its range by itself", async () => {
    await settled("parked, the panel");
    const w = await watch();
    say(`parked, ${(await a.js<number>(`__bh.camera.geoNow().alt`)).toFixed(0)} m up, by itself`, w);
    await strip("parked");
    still(w);
  }, 90_000);

  test("parked, over the whole screen, its range by itself", async () => {
    await a.click("[data-testid=map-full]");
    await a.waitFor(`document.body.classList.contains("map-open")`, 5000);
    await settled("parked, the whole screen");
    const w = await watch();
    say("parked, whole screen, by itself", w);
    await strip("whole");
    still(w);
  }, 90_000);

  test("the closest by hand: whole screen, then the panel", async () => {
    for (const where of ["whole screen", "panel"]) {
      for (let k = 0; k < 12; k++) await a.js(`(() => { __bh.flight.hud.tacMap.padZoom(1); return 1; })()`);
      await settled(`the closest by hand, ${where}`);
      const w = await watch();
      say(`the closest by hand, ${where}`, w);
      still(w);
      if (where === "whole screen") await a.js(`(() => { __bh.flight.hud.toggleMapView(); return 1; })()`);
      await a.waitFor(`!document.body.classList.contains("map-open")`, 5000);
    }
    // (the panel's buttons shown under the mouse)
    const m = await a.js<number[]>(
      `(() => { const r = document.querySelector("[data-testid=jetmap]").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`,
    );
    await a.mouse("move", m[0]!, m[1]!);
    await Bun.sleep(400);
    await a.click("[data-testid=jm-auto]");
    expect(await a.js<boolean>(`__bh.flight.hud.tacMap.state().auto`)).toBe(true);
  }, 120_000);

  test("a steady flight: over the mountains, its range by itself", async () => {
    await a.js(`(() => { __bh.game.flyAt(45.9, 6.55, 3200, 80, 200); const c = __bh.camera;
      if (c.jetModes.alt === null) c.jetToggle("ap"); if (c.jetModes.spd === null) c.jetToggle("athr"); return 1; })()`);
    await a.scenario("a steady flight");
    await Bun.sleep(4000);
    const w = await watch(6);
    say("steady flight", w);
    expect(w.asked).toBeLessThan(2);
  }, 90_000);

  test("a helicopter on the ground", async () => {
    await a.js(`(() => { __bh.settings.vessel = "h145"; return 1; })()`);
    await a.waitFor(`__bh.fleet.active === "h145" && __bh.camera.geoNow()?.gs < 0.5`, 60_000);
    await settled("a helicopter on the ground");
    const w = await watch();
    say(`helicopter, ${(await a.js<number>(`__bh.camera.geoNow().alt`)).toFixed(0)} m up`, w);
    still(w);
  }, 120_000);
});
