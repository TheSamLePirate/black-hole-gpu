import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// The Space Shuttle launched in the game (PLAN-NAVETTE-HELICOPTERES N6b): the title's scene, the count from T−40 s, the lift-off, the roll,
// the boosters let go, the guidance to the cut-off, the tank let go — seen from about it, from its seat, from the pad.
// What it asserts: it leaves the pad at T−0 and not before, its stack drawn with it, 3 g at most, the orbit asked at the cut-off, its card and
// Houston's words, no page error, no craft lost. LAUNCH_OUT (remote-results/shuttle-launch).
// Duration: ~2 min on the M1 Max (boot, the pad's tiles, 9 min of flight stepped).

const OUT = process.env.LAUNCH_OUT ?? "remote-results/shuttle-launch";
interface Now {
  said: string;
  on: string | null;
  t: number | null;
  ascent: { t: number; stage: string; height: number; speed: number; apoapsis: number; periapsis: number; g: number; tank: number } | null;
}

describe.skipIf(!E2E)("the Shuttle's launch", () => {
  let app: App;
  const now = () => app.js<Now>("__bh.game.pad()");
  /** the scene's seconds stepped at 30 a second, a frame drawn each two of them: the ground below asked for on the way (flown without a
   *  frame, 200 s of it, the Earth was missing from the next picture) */
  const steps = async (s: number) => {
    for (let left = Math.round(s * 30); left > 0; left -= 600)
      await app.js(`(async () => { for (let i = 0; i < ${Math.min(left, 600)}; i++) {
        __bh.step(1 / 30); if (i % 60 === 59) await new Promise((r) => requestAnimationFrame(r)); }
        await new Promise((r) => requestAnimationFrame(r)); return 1; })()`);
  };
  let changed = false;
  const view = async (name: string, o: { yaw?: number; pitch?: number; dist?: number; mount?: string; settle?: number } = {}) => {
    await app.js(`(() => { __bh.settings.shipMount = ${JSON.stringify(o.mount ?? "around")}; __bh.refresh(); __bh.step(1 / 30);
      Object.assign(__bh.camera.outside, { yaw: ${o.yaw ?? 38}, pitch: ${o.pitch ?? 4}, dist: ${o.dist ?? 190} });
      // (a change of view takes 1.2 s: seen once it is over)
      for (let i = 0; i < ${o.mount || changed ? 80 : 20}; i++) __bh.step(1 / 60); return 1; })()`);
    changed = !!o.mount;
    await app.settled(o.settle ?? 8000).catch(() => {});
    await app.shot(`${OUT}/${name}.png`);
  };

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      lang: "fr",
      width: 1440,
      height: 810,
      tiles: true,
    });
    app.steps(["sur le pas", "allumage et décollage", "la montée", "l'orbite"]);
    await app.step("sur le pas");
    await app.waitFor(
      `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k]) && !!__bh.renderer.ship.families.get("pad")?.pipe`,
      90_000,
    );
    await app.settled(120_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the count, the engines, the lift-off", async () => {
    await app.step("allumage et décollage");
    await app.js(`__bh.freeze(true)`);
    await app.js(`__bh.game.pad("start", { from: 40 })`);
    await steps(37);
    let n = await now();
    expect(n).toMatchObject({ on: "lc39a", ascent: null });
    await view("1-moteurs", { dist: 120, yaw: 30 });
    n = await now();
    expect(n.on === null || n.t! < 0).toBe(true);
    while ((await now()).on) await steps(0.2);
    await steps(1.2);
    await view("2-decollage", { dist: 170, pitch: 2 });
    await steps(3);
    await view("3-tour", { dist: 260, pitch: 3 });
    n = await now();
    expect(n.ascent!.stage).toBe("boosters");
    expect(n.ascent!.height).toBeGreaterThan(60);
    const drawn = await app.js<string[]>(`__bh.renderer.ship.lastDraws.map((d) => d.id)`);
    expect(drawn).toContain("shuttle-tank");
    expect(drawn.filter((d) => d === "shuttle-srb").length).toBe(2);
    expect(await app.js<string>(`document.querySelector("[data-testid=pad-card]").textContent`)).toContain("T+00:");
  }, 200_000);

  test("the climb: the roll, max q, the boosters let go, the cut-off, the tank let go", async () => {
    await app.step("la montée");
    const at = async (t: number) => {
      const n = await now();
      if (n.ascent && n.ascent.t < t) await steps(t - n.ascent.t);
      return now();
    };
    await at(22);
    await view("4-roulis", { dist: 160, yaw: 60 });
    await at(55);
    await view("5-max-q", { dist: 180, yaw: 80, pitch: -6 });
    await view("5b-siege", { mount: "cockpit" });
    await at(110);
    await view("6-haut", { dist: 180, yaw: 90 });
    let n = await at(125.5);
    expect(n.ascent!.stage).toBe("engines");
    await view("7-separation", { dist: 150, yaw: 110, pitch: 6 });
    n = await at(320);
    await view("8-reservoir", { dist: 130, yaw: 90 });
    let g = 0;
    while ((n = await now()).ascent && n.ascent!.stage === "engines") {
      g = Math.max(g, n.ascent!.g);
      await steps(5);
    }
    expect(g).toBeLessThan(3.05);
    expect(n.ascent!.stage).toBe("coast");
    console.log("   ", JSON.stringify(n.ascent));
    expect(Math.abs(n.ascent!.apoapsis / 1e3 - 300)).toBeLessThan(12);
    expect(Math.abs(n.ascent!.periapsis / 1e3 - 60)).toBeLessThan(5);
    while ((await now()).ascent) await steps(1);
    await steps(6);
    await app.step("l'orbite");
    // (its sunlit side)
    await view("9-largage", { dist: 110, yaw: 285, pitch: 12 });
    const end = await app.js<{ auto: string; lost: string | null }>(
      `({ auto: __bh.camera.pilot.auto, lost: __bh.camera.airFlight.failure })`,
    );
    expect(end.lost).toBeNull();
    expect(["circularize", "node"]).toContain(end.auto);
  }, 300_000);
});
