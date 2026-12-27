import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";

// The cockpits put together at the canvas's size by the temporal upsampling (renderer.ts cockpitFine — GRAPHICS-PIPELINE « Le poste de
// pilotage à la résolution de l'écran ») — class: probe-perf. Each craft at its seat in flight at the « Game » quality, the lever off and
// on in turn (A B B A): the images still, then while the head turns; the passes' GPU times. What it learns: how much sharper the small print
// is, that nothing ghosts in a turn, what the motion pass drawn from inside costs.
// CF_OUT (remote-results/cockpit-fine), CF_CRAFT (shuttle,a320,f35,ranger). Duration: ~1 min a craft on the M1 Max.

const OUT = process.env.CF_OUT ?? "remote-results/cockpit-fine";
const CRAFTS = (process.env.CF_CRAFT ?? "shuttle,a320,f35,ranger").split(",");
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
const PASSES = ["ship: shading (MSAA)", "ship: motion", "ship: into the scene", "temporal", "taau"];

describe.skipIf(!E2E)("the cockpits at the canvas's size", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", lang: "fr", width: 1440, height: 810, tiles: true });
    app.steps(CRAFTS);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(Object.assign(__bh.settings, { fpsCap: "off", weather: "clear", traffic: false }), 1)`);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  /** the « Game » quality's scale on a hot M1 Max, held */
  const SCALE = 0.6;
  const fine = (on: boolean) => app.js(`(__bh.renderer.cockpitFine = ${on}, 1)`);
  const cost = () =>
    app.js<{ gpu: number; raf: number; t: [string, number][] }>(`(async () => { const r = __bh.renderer, p = r.prof; p.enabled = false;
      const a = [], f = []; let last = performance.now(); const t0 = last;
      while (performance.now() - t0 < 1500) { __bh.touch(); await new Promise(requestAnimationFrame); const t = performance.now(); f.push(t - last); last = t; a.push(__bh.game.perf({ gpu: true }).gpuFrameMs); }
      const q = (x) => x.sort((u, v) => u - v)[x.length >> 1];
      p.enabled = true; const e = p.every; p.every = 2; await new Promise((q) => setTimeout(q, 1500));
      const t = p.table(60).map((x) => [x.label, x.ms]); p.every = e; p.enabled = false; return { gpu: q(a), raf: q(f), t }; })()`);

  /** the displays' fine print: the Laplacian's energy of the scene's colour in their box over twenty images (src/frame-probes.ts) */
  const BOX: Record<string, number[]> = {
    shuttle: [0.3, 0.72, 0.68, 0.95],
    a320: [0.36, 0.62, 0.64, 0.9],
    f35: [0.2, 0.86, 0.8, 0.98],
    ranger: [0.4, 0.75, 0.6, 0.95],
  };
  const sharp = async (craft: string) => {
    await app.js(`(() => { const r = __bh.renderer; r.sharpBox = ${JSON.stringify(BOX[craft])}; r.sharpProbe = true; return 1; })()`);
    await Bun.sleep(600);
    const a = await app.js<number[]>(
      `(() => { const r = __bh.renderer, a = r.sharpLog.slice(-20).map((x) => x.sharp); r.sharpProbe = false; return a; })()`,
    );
    return med(a);
  };

  for (const craft of CRAFTS)
    test(craft, async () => {
      await app.step(craft);
      await app.js(`(__bh.settings.vessel = ${JSON.stringify(craft)}, 1)`);
      await app.waitFor(`__bh.fleet.active === ${JSON.stringify(craft)}`, 30_000);
      await app.js(`(() => { __bh.game.setDate("2026-06-21T17:30:00Z"); ${craft === "shuttle" ? `__bh.game.glideTo("Edwards", 60, 24, 420)` : `__bh.game.lineUp("Edwards", 600)`};
        __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset?.(); return 1; })()`);
      await app.waitFor(`!__bh.camera.mountAnim`, 20_000);
      await app.settled(60_000).catch(() => {});
      await app.js(`(__bh.forceScale(${SCALE}), 1)`);
      await Bun.sleep(2500);
      const scale = await app.js<number>(`__bh.renderer.live.width / document.querySelector("canvas").width`);
      expect(scale).toBeWithin(SCALE - 0.05, SCALE + 0.05);
      const rows: Record<string, { gpu: number[]; raf: number[]; pass: Record<string, number[]> }> = {};
      const print: Record<"on" | "off", number[]> = { on: [], off: [] };
      for (const [k, on] of [false, true, true, false].entries()) {
        await fine(on);
        await Bun.sleep(800);
        print[on ? "on" : "off"].push(await sharp(craft));
        if (k < 2) await app.shot(`${OUT}/${craft}-${on ? "on" : "off"}.png`);
        const m = await cost();
        const o = (rows[on ? "on" : "off"] ??= { gpu: [], raf: [], pass: {} });
        o.gpu.push(m.gpu);
        o.raf.push(m.raf);
        for (const [l, x] of m.t) (o.pass[l] ??= []).push(x);
        // (the head turning: the image in the middle of it)
        if (k < 2) {
          await app.js(
            `(async () => { for (let a = -12; a <= 0; a += 0.25) { __bh.camera.setLook(a, -14); __bh.touch(); await new Promise(requestAnimationFrame); } return 1; })()`,
          );
          await app.shot(`${OUT}/${craft}-turn-${on ? "on" : "off"}.png`);
          await app.js(`(__bh.camera.setLook(0, 0), 1)`);
          await Bun.sleep(500);
        }
      }
      for (const k of ["off", "on"])
        console.log(
          `  ${craft} ${k.padEnd(3)} GPU ${med(rows[k]!.gpu).toFixed(1)} [${rows[k]!.gpu.map((x) => x.toFixed(1)).join(" ")}] image ${med(rows[k]!.raf).toFixed(1)} · ${PASSES.map((l) => `${l} ${med(rows[k]!.pass[l] ?? [0]).toFixed(2)}`).join(" · ")}`,
        );
      console.log(
        `  ${craft} fine print: off ${print.off.map((x) => x.toFixed(1)).join(" ")} · on ${print.on.map((x) => x.toFixed(1)).join(" ")}`,
      );
      // (the Shuttle's and the A320's displays: small white print on black — sharper than either image without it)
      if (craft === "shuttle" || craft === "a320") expect(Math.min(...print.on)).toBeGreaterThan(1.15 * Math.max(...print.off));
      await fine(true);
      expect(app.cdp.errors).toEqual([]);
      await app.stepDone("vu");
    }, 200_000);
});
