import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — __bh.loads in the real page (PLAN-REGLAGES-MACHINES A1 = PLAN-VERIFICATION-CHARGEMENTS VC5): the loads' register fed by the
// frame loop judges each frame I / V / A / B from the game's own signals (the scene's image renewed or not, the waiting sky, the
// stand-ins, the veil, the GPU's recovery) and keeps which works ran (the compiles, the loading stages, the tiles).
// Its witnesses on the live game (rule 3):
// - negative (A/A): an F-35 flying over Edwards, steady, 4 s — no episode worse than I;
// - positive A: the scene's image held 2.5 s on purpose (__bh.loads.holdImage, the frame drawn without the tracer as when its kernel
//   still compiles) while the flight runs — one blind episode of ≥ 2 s seen, its work named ("held image");
// - positive B: the GPU device lost (__bh.gpu.lose) — the recovery seen as B, then I again.
// What it learns: passing, the register sees what the player suffers and the walks (A3) can read it; failing, which signal broke
// (the image's freshness, the session's hold, the works' list).
// Done when: the three witnesses as above, 0 JS error. Duration: ~1 min on this Mac.

const OUT = "remote-results/load-register";

interface Ep {
  cls: string;
  start: number;
  end: number;
  works: string[];
  why: string;
}
interface Rep {
  now: string;
  worst: string;
  frames: number;
  counts: Record<string, number>;
  episodes: Ep[];
  works: { id: string; start: number; end: number | null; worst: string }[];
  longestFrozenMs: number;
  longestHitchMs: number;
}

describe.skipIf(!E2E)("__bh.loads: the loads' register in the real page", () => {
  let app: App;
  const report = () => app.js<Rep>("__bh.loads.report()");
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: false });
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(() => {
      __bh.game.setDate("2026-06-21T18:00:00Z"); __bh.settings.vessel = "f35"; __bh.settings.wind = 0;
      __bh.game.flyAt(34.905, -117.884, 3000, 90, 200);
      const c = __bh.camera; c.pilot.throttle = 0.7; c.pilot.engineNow = 0.7;
      return true;
    })()`);
    // (the kernels of the low flight compiled, no stand-in, no waiting sky, the image renewed: the register's base — compileReport's
    // pending alone is not enough: the water's, the ground's rays' and the scene's own kernels are asked after it reads 0 — first run,
    // 15 Dec: 2.6 s of V frames after it)
    await app.waitFor(
      "(() => { const c = __bh.renderer.frameCompleteness(); return c.complete && c.standIns.length === 0 && !__bh.renderer.skyWaiting && __bh.renderer.sceneFresh; })()",
      120_000,
    );
    await Bun.sleep(1500);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("1. negative witness: 4 s of a steady flight — nothing worse than I", async () => {
    await app.js("__bh.loads.reset()");
    await Bun.sleep(4000);
    const r = await report();
    console.log(`  steady: ${r.frames} frames, counts ${JSON.stringify(r.counts)}, worst ${r.worst}, longest hitch ${r.longestHitchMs} ms`);
    writeFileSync(`${OUT}/1-steady.json`, JSON.stringify(r, null, 1));
    expect(r.frames).toBeGreaterThan(30);
    expect(r.counts.A ?? 0).toBe(0);
    expect(r.counts.B ?? 0).toBe(0);
    await app.shot(`${OUT}/1-steady.png`);
  }, 30_000);

  test("2. positive witness A: the image held 2.5 s while the flight runs — one blind episode, its work named", async () => {
    await app.js("(__bh.loads.reset(), __bh.loads.holdImage(2500), true)");
    await Bun.sleep(3500);
    const r = await report();
    const a = r.episodes.filter((e) => e.cls === "A");
    console.log(
      `  held: worst ${r.worst}, A episodes ${a.map((e) => `${Math.round(e.end - e.start)} ms [${e.works.join(", ")}]`).join(" · ")}`,
    );
    writeFileSync(`${OUT}/2-held.json`, JSON.stringify(r, null, 1));
    expect(r.worst).toBe("A");
    expect(a.length).toBeGreaterThanOrEqual(1);
    expect(Math.max(...a.map((e) => e.end - e.start))).toBeGreaterThanOrEqual(1400);
    expect(a.some((e) => e.works.includes("held image"))).toBe(true);
    expect(r.longestFrozenMs).toBeGreaterThanOrEqual(2000);
    // (and the image renewed again after it)
    expect(await app.js<boolean>("__bh.renderer.sceneFresh")).toBe(true);
  }, 30_000);

  test("3. positive witness B: the GPU lost — the recovery held the inputs, then I again", async () => {
    const gen0 = await app.js<number>("__bh.gpu.generation()");
    await app.js(`(__bh.loads.reset(), __bh.gpu.lose("browser"), true)`);
    await app.waitFor(`__bh.gpu.generation() === ${gen0 + 1} && __bh.renderer.sceneFresh && __bh.loads.report().now === "I"`, 60_000);
    const r = await report();
    const b = r.episodes.filter((e) => e.cls === "B");
    console.log(`  lost: worst ${r.worst}, B episodes ${b.map((e) => `${Math.round(e.end - e.start)} ms`).join(" · ")}, now ${r.now}`);
    writeFileSync(`${OUT}/3-lost.json`, JSON.stringify(r, null, 1));
    expect(r.worst).toBe("B");
    expect(b.length).toBeGreaterThanOrEqual(1);
    await app.shot(`${OUT}/3-recovered.png`);
    // (the loss itself is said by the browser: that message only)
    expect(app.cdp.errors.filter((e) => !/WebGPU device lost/i.test(e))).toEqual([]);
  }, 90_000);
});
