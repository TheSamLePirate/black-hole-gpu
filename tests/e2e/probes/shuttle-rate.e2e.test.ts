import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "../lib/app";

// The rate the Space Shuttle is flown at (PLAN-NAVETTE, « Perf »): the player's own settings, the governor and the cadence's cap as they come,
// the flight running — in orbit, by the station, with Hubble, on its pad, in its final glide —, from outside, the seat and the aft station:
// the images shown a second, their 95th centile, the GPU's time, and what the governor gave up for it (the block, the scale). Class:
// probe-perf. ~3 min on kerr-mini. Learnt: which view misses the machine's target (kerr-mini 30, floor 24; the M1 Max 60), and at what
// image. What each costs with the governor stopped: shuttle-orbit-cost, shuttle-deck-cost, launch-fx-cost.
// (RATE_QUALITY=game: the Game quality, where the machine's measured profile applies; none: what a new player starts in)
// Duration: ~3 min (median of 2 runs that passed, Oct.–Dec. 2026).
const ONLY = process.env.RATE_ONLY;
const QUALITY = process.env.RATE_QUALITY;
const outside = (yaw: number, pitch: number, dist: number) =>
  `S.shipMount = "around"; Object.assign(c.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} })`;
const SEAT = `S.shipMount = "cockpit"`;
const AFT = `S.shipMount = "cabin"`;
const VIEWS: [scene: string, craft: string, views: [name: string, js: string][]][] = [
  [
    "Earth: docking to the ISS",
    "ranger",
    [
      ["Ranger, orbite, dehors", outside(150, 14, 30)],
      ["Ranger, orbite, siège", SEAT],
    ],
  ],
  [
    "Earth: the Space Shuttle, 340 km up",
    "shuttle",
    [
      ["orbite, dehors", outside(150, 14, 45)],
      ["orbite, siège", SEAT],
      ["orbite, arrière", AFT],
    ],
  ],
  [
    "Earth: the Space Shuttle docking to the ISS",
    "shuttle",
    [
      ["ISS, dehors", outside(150, 14, 45)],
      ["ISS, arrière", AFT],
    ],
  ],
  ["Earth: the Space Shuttle and Hubble", "shuttle", [["Hubble, dehors", outside(150, 14, 45)]]],
  [
    "Kennedy: the Space Shuttle on launch pad 39A",
    "shuttle",
    [
      ["pas de tir, dehors", outside(40, 6, 150)],
      ["pas de tir, siège", SEAT],
    ],
  ],
];

describe.skipIf(!E2E)("the rate the Shuttle is flown at", () => {
  let app: App;
  const out: Record<string, unknown>[] = [];
  beforeAll(async () => {
    app = await App.boot({ hash: `scene=${encodeURIComponent(VIEWS[0]![0])}`, width: 1440, height: 810, tiles: true });
    await app.waitFor(`__bh.camera.piloting`, 60_000);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  for (const [scene, craft, views] of VIEWS)
    test.skipIf(!!ONLY && !scene.includes(ONLY))(
      scene,
      async () => {
        await app.js(`(() => { __bh.freeze(false); __bh.game.preset(${JSON.stringify(scene)}); return 1; })()`);
        await app.waitFor(`__bh.camera.piloting && !!__bh.renderer.ship.meshes[${JSON.stringify(craft)}]`, 60_000);
        for (const [name, js] of views) {
          await app.js(`(() => { const c = __bh.camera, S = __bh.settings; ${js}; __bh.refresh(); return 1; })()`);
          if (/outside/.test(js))
            await app.js(
              `(async () => { const c = __bh.camera, S = __bh.settings; for (let k = 0; k < 30; k++) await new Promise(requestAnimationFrame); ${js}; return 1; })()`,
            );
          if (QUALITY) await app.js(`(__bh.game.quality(${JSON.stringify(QUALITY)}), __bh.refresh(), 1)`);
          await app.settled(45_000).catch(() => {});
          // (the governor's own time to settle, then ten seconds of flight)
          await Bun.sleep(6000);
          const r = await app.js<
            Record<string, unknown>
          >(`(async () => { const R = __bh.renderer, at = []; let n = R.frame ?? 0; const g = [], t0 = performance.now(); let f0 = R.frameCount ?? 0;
            const p0 = __bh.game.perf({ gpu: true }); const rows = [];
            while (performance.now() - t0 < 10_000) { await new Promise((r) => setTimeout(r, 250)); const p = __bh.game.perf({ gpu: true }); rows.push([p.renderFps, p.gpuFrameMs, p.renderScale, p.block, p.quality, p.worstLoopMs]); }
            const med = (k) => rows.map((r) => r[k]).filter(Number.isFinite).sort((a, b) => a - b), q = (a, x) => a[Math.min(a.length - 1, Math.floor(a.length * x))] ?? null;
            const f = med(0); return { fps: q(f, 0.5), low: q(f, 0.05), gpu: q(med(1), 0.5), scale: q(med(2), 0.5), scaleMin: q(med(2), 0), block: q(med(3), 0.5), quality: rows.at(-1)[4], budget: p0.budgetMs, image: p0.image, cap: __bh.settings.fpsCap, env: __bh.env().id, profile: __bh.machine().profile?.settings ?? null, signals: __bh.env().signals }; })()`);
          out.push({ name, ...r });
          if (process.env.RATE_SHOTS) await app.shot(`remote-results/rate-${name.replace(/[^a-zé]+/gi, "-")}-${QUALITY ?? "defaut"}.png`);
          const n = (x: unknown, d = 1) => (typeof x === "number" ? x.toFixed(d) : String(x));
          console.log(
            `    ${name.padEnd(26)} ${n(r.fps)} images/s (${n(r.low)} au 5e centile) · GPU ${n(r.gpu)} ms · échelle ${n(r.scale, 2)} (${n(r.scaleMin, 2)}) · bloc ${n(r.block, 0)} · qualité ${n(r.quality, 2)} · ${r.image} · budget ${n(r.budget)} · cap ${r.cap} · ${r.env} ${JSON.stringify(r.profile)}`,
          );
        }
        expect(out.length).toBeGreaterThan(0);
      },
      200_000,
    );
  test("kept", async () => {
    await Bun.write(process.env.RATE_OUT ?? "remote-results/shuttle-rate.json", JSON.stringify(out, null, 1));
  });
});
