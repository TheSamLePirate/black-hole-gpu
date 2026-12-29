import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — What surrounds a craft seen from outside is the scene, nothing of the box its image is drawn in (the guides' findings, lot 3,
// docs/PROBLEMES-A-REGLER.md, 29 Dec 2026):
//   1 the F-35 before the Mont Blanc: no straight line a pixel wide along its box, darker than the pixels on both its sides;
//   2 the F-35's ejection, its first two seconds: the seat's flame and smoke, looked at;
//   3 the H145 on its floats, off Hyères: the sea about it one sea, no square patch.
// PROBE=1 takes each with one thing off at a time (what draws the line, the patch), a shot each: the way to the cause, not a test.
// Shots in remote-results/craft-box/. Duration: ~2 min on kerr-mini, ~6 with PROBE=1. Done when: all three looked at.
const OUT = "remote-results/craft-box";

describe.skipIf(!E2E)("a craft from outside: its box unseen", () => {
  let app: App;
  const shot = (n: string) => app.shot(`${OUT}/${n}.png`);
  const PROBE = process.env.PROBE === "1";
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1920, height: 1080, hash: "scene=game:artemis", tiles: true, lang: "fr" });
    app.steps(["F-35 devant le mont Blanc", "éjection du F-35", "H145 sur ses flotteurs"]);
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(Object.assign(__bh.settings, { sound: false, traffic: false, seaLife: false, wind: 0, weather: "fair", earthClouds: 0, dynamicResolution: false, pixelRatio: 1, showFps: false }), 1)`,
    );
  }, 400_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  /** How much darker than the picture 3 pixels away on both sides (of 255, the mean along the box) each edge of the craft's box is: the
   *  worst within 2 pixels of it; and the same for the picture's other columns and rows, the most of them (their 95th centile). */
  const rim = async () => {
    const { data } = await app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "png" });
    return app.js<{ left: number; right: number; top: number; bottom: number; cols: number; rows: number; box: number[] }>(`(async () => {
      const im = await createImageBitmap(new Blob([Uint8Array.from(atob("${data}"), (c) => c.charCodeAt(0))], { type: "image/png" }));
      const W = im.width, H = im.height, g = new OffscreenCanvas(W, H).getContext("2d"); g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, W, H).data, L = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) L[i] = 0.3 * d[4 * i] + 0.6 * d[4 * i + 1] + 0.1 * d[4 * i + 2];
      const [bx, by, bw, bh, BW, BH] = __bh.renderer.ship.lastBox, k = W / BW, q = H / BH;
      const x0 = bx * k, x1 = (bx + bw) * k, y0 = by * q, y1 = (by + bh) * q;
      const col = (x) => { let s = 0, n = 0; for (let y = Math.ceil(y0) + 4; y < y1 - 4; y++) { const i = y * W + x; s += (L[i - 3] + L[i + 3]) / 2 - L[i]; n++; } return s / n; };
      const row = (y) => { let s = 0, n = 0; for (let x = Math.ceil(x0) + 4; x < x1 - 4; x++) { const i = y * W + x; s += (L[i - 3 * W] + L[i + 3 * W]) / 2 - L[i]; n++; } return s / n; };
      const at = (f, p, max) => Math.max(...[-2, -1, 0, 1, 2].map((j) => f(Math.min(Math.max(Math.round(p) + j, 3), max - 4))));
      const usual = (f, from, to) => { const a = []; for (let p = from; p < to; p++) a.push(Math.abs(f(p))); return a.sort((u, v) => u - v)[Math.floor(a.length * 0.95)]; };
      const r = (v) => Math.round(v * 100) / 100;
      return { left: r(at(col, x0, W)), right: r(at(col, x1, W)), top: r(at(row, y0, H)), bottom: r(at(row, y1, H)), cols: r(usual(col, 8, x0 - 6)), rows: r(usual(row, 100, y0 - 6)), box: [x0, y0, x1, y1].map(r) }; })()`);
  };
  /** the picture's lower part in 16 × 6 cells: their mean red, green, blue */
  const colours = async () => {
    const { data } = await app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "png" });
    return app.js<number[]>(`(async () => {
      const im = await createImageBitmap(new Blob([Uint8Array.from(atob("${data}"), (c) => c.charCodeAt(0))], { type: "image/png" }));
      const g = new OffscreenCanvas(16, 9).getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(im, 0, 0, 16, 9);
      return [...g.getImageData(0, 3, 16, 6).data].filter((_, i) => i % 4 < 3); })()`);
  };
  const bare = (on: boolean) => app.js(`(document.body.classList.toggle("hide-ui", ${on}), 1)`);
  /** each change made alone, looked at, undone */
  const each = async (name: string, list: Record<string, [on: string, off: string]>, look: (n: string) => Promise<unknown>) => {
    for (const [k, [on, off]] of Object.entries(list)) {
      await app.js(`(${on}, __bh.refresh(), 1)`);
      await Bun.sleep(2500);
      await app.settled(20_000).catch(() => {});
      await look(`${name}-${k}`);
      await app.js(`(${off}, __bh.refresh(), 1)`);
    }
    await Bun.sleep(1500);
  };
  const set = (k: string, v: string, was: string): [string, string] => [`__bh.settings.${k} = ${v}`, `__bh.settings.${k} = ${was}`];
  const skip = (k: string): [string, string] => [`__bh.renderer.ship.debugSkip.add("${k}")`, `__bh.renderer.ship.debugSkip.delete("${k}")`];

  test("the F-35 before the Mont Blanc: no line along its box", async () => {
    await app.step("F-35 devant le mont Blanc");
    await app.js(`(Object.assign(__bh.settings, { vessel: "f35", shipMount: "cockpit", f35Variant: "B" }), __bh.refresh(), 1)`);
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    // (frozen from here, flown by hand: left to itself while the ground comes, it hit its limits and was lost)
    await app.js("(__bh.freeze(true), Object.assign(__bh.settings, { damage: false, f35Invulnerable: true }), 1)");
    await app.js(`(__bh.game.setDate("2026-07-10T17:20:00Z"), __bh.game.flyAt(45.97, 6.81, 2000, 17, 230), 1)`);
    await app.js(
      `(() => { const c = __bh.camera; c.pilot.throttle = c.pilot.engineNow = 0.55; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0.3, spd: 230 }); c.jetToggle("ab"); return 1; })()`,
    );
    await app.js("((() => { for (let i = 0; i < 40; i++) __bh.step(1 / 30); __bh.touch(); })(), 1)");
    await app.settled(60_000);
    await Bun.sleep(1000);
    await shot("f35-poste");
    const steps = async () => {
      for (let k = 0; k < 5; k++) {
        await app.js("((() => { for (let i = 0; i < 9; i++) __bh.step(1 / 30); __bh.touch(); })(), 1)");
        await Bun.sleep(300);
      }
    };
    await app.js(`(__bh.settings.shipMount = "around", __bh.refresh(), __bh.camera.viewReset(), 1)`);
    await steps();
    await app.js(`(__bh.settings.fov = 42, Object.assign(__bh.camera.outside, { yaw: 148, pitch: 5, dist: 19 }), __bh.refresh(), 1)`);
    await steps();
    expect(await app.js<boolean>("!!__bh.camera.airFlight.failure")).toBe(false);
    await app.waitFor(`__bh.settings.shipMount === "around" && __bh.renderer.ship.lastBox[2] < __bh.renderer.ship.lastBox[4]`, 15_000);
    await app.settled(90_000);
    await bare(true);
    await Bun.sleep(3000);
    const look = async (n: string) => {
      const r = await rim();
      console.log(`  ${n}: ${JSON.stringify(r)}`);
      await shot(n);
      return r;
    };
    await look("f35");
    if (PROBE) {
      await each(
        "f35",
        {
          bloom: set("bloom", "0", "0.04"),
          coque: skip("hull"),
          ombre: skip("shadow"),
          vaisseau: [`__bh.renderer.debugSkipShip = true`, `__bh.renderer.debugSkipShip = false`],
          "sans-pc": [`__bh.camera.jetToggle("ab")`, `__bh.camera.jetToggle("ab")`],
          "ratio-08": set("pixelRatio", "0.8", "1"),
        },
        look,
      );
    }
    // (beside its box the craft's image keeps an older view: the seat's dark panels, or nothing — it hangs on how the camera went out.
    // Here the worst of them, put there by hand: black, opaque, all over; the game then writes its box alone)
    const older = async () => {
      await app.js(`(() => { const R = __bh.renderer, d = R.device, enc = d.createCommandEncoder();
        enc.beginRenderPass({ colorAttachments: [{ view: R.ship.target(R.live.hdr).resolved.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }] }).end();
        d.queue.submit([enc.finish()]); __bh.refresh(); return 1; })()`);
      await Bun.sleep(2500);
    };
    await older();
    const now = await look("f35-cadre");
    // (the witness: the box read to its very edges, as before 29 Dec 2026)
    await app.js(`(__bh.renderer.ship.debugSkip.add("box-rim"), 1)`);
    await older();
    const before = await look("f35-cadre-temoin");
    await app.js(`(__bh.renderer.ship.debugSkip.delete("box-rim"), __bh.refresh(), 1)`);
    await bare(false);
    await app.js(`(__bh.freeze(false), 1)`);
    await app.js("(Object.assign(__bh.settings, { damage: true, f35Invulnerable: false }), 1)");
    const dark = (r: { left: number; right: number; top: number; bottom: number }) => Math.max(r.left, r.right, r.top, r.bottom);
    expect(dark(before)).toBeGreaterThan(2 * dark(now));
    expect(dark(now)).toBeLessThan(Math.max(now.cols, now.rows) + 1);
  }, 400_000);

  test("the F-35's ejection, frame by frame: its flame and its smoke with soft edges", async () => {
    await app.step("éjection du F-35");
    await app.js(`(Object.assign(__bh.settings, { vessel: "f35", shipMount: "cockpit", fov: 50 }), __bh.refresh(), 1)`);
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(
      `(__bh.game.setDate("2026-07-10T16:00:00Z"), __bh.game.flyAt(43.02, 6.05, 1100, 60, 170), __bh.camera.pilot.throttle = __bh.camera.pilot.engineNow = 0.55, 1)`,
    );
    await app.settled(90_000);
    await app.js(`(__bh.freeze(true), __bh.camera.eject(), 1)`);
    await bare(true);
    for (const t of [0.22, 0.3, 0.42, 0.6, 1, 2]) {
      await app.js(
        `(async () => { for (let k = 0; k < 400 && (__bh.camera.ejectInfo()?.t ?? 9) < ${t}; k++) { __bh.step(1 / 60); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
      );
      await Bun.sleep(700);
      console.log(
        `  ${t} s: ${await app.js("JSON.stringify([__bh.camera.ejectInfo()?.phase, __bh.settings.shipMount, __bh.renderer.ship.lastBox])")}`,
      );
      await shot(`ejection-${String(t).replace(".", "s")}`);
    }
    await bare(false);
    await app.js("(__bh.freeze(false), 1)");
  }, 200_000);

  test("the H145 on the sea: no patch about it", async () => {
    await app.step("H145 sur ses flotteurs");
    await app.js(`(__bh.game.setDate("2026-07-10T15:30:00Z"), __bh.settings.earthClouds = 0.2, 1)`);
    expect(await app.js<string | null>("__bh.heli.fly()")).toBeNull();
    await app.waitFor("__bh.renderer.ship.meshes.h145 && !!__bh.heli.state()", 60_000);
    await app.js(`__bh.heli.air({ lat: 42.97, lon: 6.3, h: 70, hdg: 200, speed: 0 })`);
    await app.js(
      `(__bh.settings.shipMount = "around", __bh.settings.fov = 50, Object.assign(__bh.camera.outside, { yaw: 60, pitch: 6, dist: 17 }), __bh.refresh(), __bh.heli.switch("floats", 1), __bh.camera.keys.add("ArrowDown"), 1)`,
    );
    await app.waitFor(`__bh.heli.state().on === "water"`, 60_000).finally(() => app.js("(__bh.camera.keys.clear(), 1)"));
    await app.settled(90_000);
    await bare(true);
    await Bun.sleep(4000);
    const about = await app.js(
      `(() => { const F = __bh.camera.heliRun.flight; return [0, 10, 20, 30, 40, 60, 90, 150].map((e) => [e, F.floorAt(e, 0), F.floorAt(0, e), F.floorAt(-e, 0), F.floorAt(0, -e)].map((x) => (x === null ? null : +x.toFixed(2)))); })()`,
    );
    console.log(`  the floor about it (east, north, west, south): ${JSON.stringify(about)}`);
    console.log(`  the view: ${await app.js("JSON.stringify([__bh.settings.shipMount, __bh.renderer.ship.lastBox])")}`);
    await shot("h145-mer");
    // (the shader given a rotor's mark that presses on nothing: the same sea as with none — and a fighter's, fast and low, seen: the
    // measure's witness)
    console.log(`  its own mark: ${await app.js("JSON.stringify(__bh.renderer.seaWakes.slice(0, 1))")}`);
    const mark = (w: { len: number; U: number } | null) =>
      app.js(`(() => { const R = __bh.renderer, near = ${JSON.stringify(w)}, E = R.seaWakes;
        Object.defineProperty(R, "seaWakes", { configurable: true, set: () => {}, get: () => near ? [{ p: [0, 0, 0], fwd: [0.68, 0.07, -0.73], beam: 10.8, ...near }] : [] });
        __bh.refresh(); return E.length; })()`);
    const sea: number[][] = [];
    for (const [n, w] of [
      ["sans", null],
      ["rotor", { len: -3, U: 0.3 }],
      ["chasseur", { len: -1, U: 60 }],
    ] as const) {
      await mark(w);
      await Bun.sleep(2500);
      sea.push(await colours());
      await shot(`h145-marque-${n}`);
    }
    await app.js(
      `(Object.defineProperty(__bh.renderer, "seaWakes", { value: [], writable: true, configurable: true, enumerable: true }), __bh.refresh(), 1)`,
    );
    const off = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i]!)));
    console.log(
      `  the sea's cells off by: a rotor unloaded ${off(sea[0]!, sea[1]!).toFixed(1)}, a fighter ${off(sea[0]!, sea[2]!).toFixed(1)} (of 255)`,
    );
    expect(off(sea[0]!, sea[2]!)).toBeGreaterThan(8);
    expect(off(sea[0]!, sea[1]!)).toBeLessThan(4);
    if (PROBE)
      await each(
        "h145",
        {
          ortho: set("earthOrtho", "false", "true"),
          relief: set("earthIgnRelief", "false", "true"),
          decor: set("earthScenery", `"off"`, `"high"`),
          photo: set("earthSurface", `"off"`, `"satellite"`),
          detail: set("earthDetail", "false", "true"),
          fft: set("seaFft", "false", "true"),
          ombre: skip("shadow"),
          vaisseau: [`__bh.renderer.debugSkipShip = true`, `__bh.renderer.debugSkipShip = false`],
          cache: set("earthTerrainCache", "false", "true"),
        },
        shot,
      );
    await bare(false);
  }, 500_000);
});
