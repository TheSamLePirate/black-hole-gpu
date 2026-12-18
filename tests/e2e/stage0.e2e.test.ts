import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — stage 0 in the real page (PLAN-REGLAGES-MACHINES B2): when no tracer kernel of the scene can draw it — its own, the
// general, a covering one, the waiting sky —, stage 0 (shaders/stage0.wgsl, compiled at the device's start) draws a new image each
// frame instead of the last one kept: the near body as a lit wireframe globe, the air, the hole's shadow, the stars.
// Its witnesses (rule 3), in three scenes (the Earth from orbit, an F-35 low over Edwards, Gargantua):
// - positive: the scene's kernels taken as missing 2.5 s (__bh.loads.missKernels) — the register sees V « stage-0 », never A, and the
//   image shows the stand-in (shot);
// - negative, the old path: stage 0 off (__bh.loads.setStage0(false)) and the kernels missing — the register sees A (the image held).
// What it learns: passing, a cold compile no longer freezes the picture in these scenes; failing, which: stage 0 not compiled, not
// dispatched (A seen), or the register blind to it.
// C2 (the cockpit without the world): in a scene with a flown craft, its cockpit is drawn over stage 0 on every sample
// (`renderer.ship.ownDrawn`) — the frame goes on past a trace that found no kernel (resolve, display, the craft).
// C4 (18 Dec, Sam: « surimposée sur la vraie image du jeu ») — the scene's image back, stage 0 is held over it then swept off by a
// ring; the light meter reads neither: the exposure stays within 1 stop of its value before (the defect seen: 14.7 → 6.9 EV, the
// black screen after the stage), the sweep ends.
// Done when: stage 0 compiled at the start, the three scenes V and not A, the cockpit drawn over it, C4's phases seen and ended with
// the exposure kept, the old path A, 0 JS error.
// Duration: ~2 min on this Mac.

const OUT = "remote-results/stage0";
const KERNELS_IN =
  "(() => { const c = __bh.renderer.frameCompleteness(); return c.complete && c.standIns.length === 0 && !__bh.renderer.skyWaiting && __bh.renderer.sceneFresh; })()";

interface Ep {
  cls: string;
  start: number;
  end: number;
  works: string[];
  why: string;
}
interface Rep {
  worst: string;
  frames: number;
  counts: Record<string, number>;
  episodes: Ep[];
  longestFrozenMs: number;
}

const SCENES: { id: string; set: string }[] = [
  { id: "orbit", set: `__bh.preset("Earth: the Himalaya from orbit");` },
  {
    id: "f35-low",
    set: `__bh.freeze(true); __bh.game.setDate("2026-06-21T18:00:00Z"); __bh.settings.vessel = "f35"; __bh.settings.flightMode = "plane";
      __bh.settings.wind = 0; for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      __bh.game.flyAt(34.905, -117.884, 600, 90, 200); __bh.settings.shipMount = "cockpit";
      for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.freeze(false); __bh.refresh(); __bh.camera.viewReset();
      const c = __bh.camera; c.pilot.throttle = 0.7; c.pilot.engineNow = 0.7;`,
  },
  {
    id: "gargantua",
    // (its time running: a still view converges and is not traced again — the realtime path, where a missing kernel shows, is the moving one)
    set: `__bh.preset("Interstellar: along the disk (the film's close pass)"); __bh.game.warp(1);`,
  },
];

describe.skipIf(!E2E)("stage 0: an image when no tracer kernel can draw the scene", () => {
  let app: App;
  const report = () => app.js<Rep>("__bh.loads.report()");
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: false });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 120_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("stage 0 compiled at the start, its time said", async () => {
    await app.waitFor("__bh.loads.stage0().ready", 10_000);
    const s = await app.js<{ ready: boolean; compileMs: number; failed: boolean }>("__bh.loads.stage0()");
    console.log(`  stage 0: ready ${s.ready}, compiled in ${s.compileMs} ms`);
    expect(s.failed).toBe(false);
  }, 30_000);

  for (const sc of SCENES)
    test(`${sc.id}: the kernels missing 2.5 s — stage 0 draws, the register sees V « stage-0 », never A`, async () => {
      await app.js(`(() => { ${sc.set} return 1; })()`);
      if ((await app.waitOptional(KERNELS_IN, 60_000)) === null) console.log(`  ${sc.id}: kernels not all in at 60 s`);
      await Bun.sleep(1500);
      await app.shot(`${OUT}/${sc.id}-0-scene.png`);
      // (C2: the craft flown before — its cockpit drawn this frame: the own mask's stamp the frame's —, read again each 100 ms while
      // stage 0 stands in for the world)
      const DRAWN = "__bh.renderer.ownMaskStamp === __bh.renderer.frameStamp";
      const flown = await app.js<boolean>(DRAWN);
      // (C4: the exposure before stage 0 — the light meter must not read the stage: it once dropped 14.7 → 6.9 EV, the black screen)
      const EV = "__bh.renderer.autoExposureEV";
      const ev0 = await app.js<number>(EV);
      const evs: number[] = [];
      await app.js("(__bh.loads.reset(), __bh.loads.missKernels(2500), true)");
      const cockpit: boolean[] = [];
      const phases = new Set<string>();
      for (let i = 0; i < 8; i++) {
        await Bun.sleep(100);
        cockpit.push(await app.js<boolean>(`__bh.loads.stage0().now && ${DRAWN}`));
        phases.add(String(await app.js<string | null>("__bh.loads.stage0().phase")));
        evs.push(await app.js<number>(EV));
      }
      const mid = await app.js<{ now: boolean }>("__bh.loads.stage0()");
      // (C5 — D7: the flight held by the wait while stage 0 stands in — the scene's time still, 300 ms apart)
      const held = await app.js<{ h: string | null; t: number }>("({ h: __bh.held(), t: __bh.time() })");
      await Bun.sleep(300);
      const held2 = await app.js<{ h: string | null; t: number }>("({ h: __bh.held(), t: __bh.time() })");
      await app.shot(`${OUT}/${sc.id}-1-stage0.png`);
      // (its negative witness — rule 3: the craft's passes left out, the probe sees no cockpit)
      const skipped: boolean[] = [];
      if (flown) {
        await app.js("(__bh.renderer.debugSkipShip = true, true)");
        for (let i = 0; i < 3; i++) {
          await Bun.sleep(100);
          skipped.push(await app.js<boolean>(DRAWN));
        }
        await app.js("(__bh.renderer.debugSkipShip = false, true)");
      }
      // (C4: the scene's image back — stage 0 held over it, then swept off by a ring: its phases read each 100 ms, at most 8 s —
      // hold ≤ 2.5 s, sweep 1.5 s —, the exposure with them)
      const fades: boolean[] = [];
      for (let i = 0; i < 80; i++) {
        const f = await app.js<{ fading: boolean; phase: string | null }>("__bh.loads.stage0()");
        fades.push(f.fading);
        phases.add(String(f.phase));
        evs.push(await app.js<number>(EV));
        if (i > 10 && f.phase === null) break;
        await Bun.sleep(100);
      }
      const heldAfter = await app.js<string | null>("__bh.held()");
      const r = await report();
      const kinds = r.episodes.map((e) => `${e.cls} ${e.why} ${Math.round(e.end - e.start)} ms`);
      console.log(`  ${sc.id}: C5 held mid-wait ${held.h} → ${held2.h} (time ${held.t} → ${held2.t}), after ${heldAfter ?? "nothing"}`);
      expect(held.h).toBe("wait");
      expect(held2.h).toBe("wait");
      expect(held2.t).toBe(held.t);
      expect(heldAfter).not.toBe("wait");
      console.log(
        `  ${sc.id}: stage 0 drawing mid-way ${mid.now}; cockpit drawn over it ${cockpit.filter(Boolean).length}/${cockpit.length} (flown before: ${flown}); worst ${r.worst}; episodes ${kinds.join(" · ") || "—"}`,
      );
      const drift = Math.max(...evs.map((e) => Math.abs(e - ev0)));
      console.log(
        `  ${sc.id}: C4 phases ${[...phases].join(" → ")}; fading in ${fades.filter(Boolean).length}/${fades.length} samples; EV ${ev0.toFixed(2)}, drift ≤ ${drift.toFixed(2)}`,
      );
      // (seen, and over: a sweep that never ended, stage 0 starting itself again, fills every sample)
      expect(fades.some(Boolean)).toBe(true);
      expect(fades.at(-1)).toBe(false);
      expect(phases.has("stage") || phases.has("appearing")).toBe(true);
      expect(phases.has("holding") || phases.has("sweeping")).toBe(true);
      // (the exposure kept: the old stage, too bright into accum, dropped it by 8 stops)
      expect(drift).toBeLessThan(1);
      // (C2 — the cockpit without the world: a craft drawn before stage 0 is drawn over it, every sample)
      if (flown) {
        expect(cockpit.every(Boolean)).toBe(true);
        expect(skipped.some(Boolean)).toBe(false);
      }
      writeFileSync(`${OUT}/${sc.id}.json`, JSON.stringify(r, null, 1));
      expect(mid.now).toBe(true);
      expect(r.counts.A ?? 0).toBe(0);
      expect(r.episodes.some((e) => e.cls === "V" && e.why === "stage-0" && e.end - e.start >= 1500)).toBe(true);
      // (the scene's own image back after it)
      expect(await app.js<boolean>("__bh.loads.stage0().now")).toBe(false);
    }, 240_000);

  test("C3: a Ranger in the chase view — the world missing: the cockpit taken, the shutters shut, then the chase view given back", async () => {
    await app.js(`(() => { __bh.preset("Earth: the Himalaya from orbit"); __bh.settings.vessel = "ranger"; __bh.settings.ship = true;
      __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.camera.viewReset(); return 1; })()`);
    if ((await app.waitOptional(KERNELS_IN, 60_000)) === null) console.log("  C3: kernels not all in at 60 s");
    await Bun.sleep(1500);
    await app.shot(`${OUT}/c3-0-chase.png`);
    const before = await app.js<string>("__bh.settings.shipMount");
    await app.js("(__bh.loads.reset(), __bh.loads.missKernels(2500), true)");
    await Bun.sleep(1400);
    const mid = await app.js<{ phase: string; shutters: number; shuttersDrawn: number; mount: string }>(
      "({ ...__bh.loads.waitView(), mount: __bh.settings.shipMount })",
    );
    await app.shot(`${OUT}/c3-1-shut.png`);
    await Bun.sleep(2200);
    const after = await app.js<{ phase: string; shutters: number; shuttersDrawn: number; mount: string }>(
      "({ ...__bh.loads.waitView(), mount: __bh.settings.shipMount })",
    );
    await app.shot(`${OUT}/c3-2-back.png`);
    console.log(
      `  C3: before ${before}; mid-wait ${mid.mount}, ${mid.phase}, shutters ${mid.shutters} (drawn ${mid.shuttersDrawn.toFixed(2)}); after ${after.mount}, ${after.phase}, shutters drawn ${after.shuttersDrawn.toFixed(2)}`,
    );
    expect(before).toBe("chase");
    expect(mid).toMatchObject({ phase: "forced", mount: "cockpit", shutters: 1 });
    expect(mid.shuttersDrawn).toBeGreaterThan(0.9);
    expect(after).toMatchObject({ phase: "free", mount: "chase", shutters: 0 });
    expect(after.shuttersDrawn).toBeLessThan(0.05);
  }, 120_000);

  test("the old path (stage 0 off): the kernels missing 2.5 s — the image held, A", async () => {
    await app.js("(__bh.loads.setStage0(false), __bh.loads.reset(), __bh.loads.missKernels(2500), true)");
    await Bun.sleep(3500);
    const r = await report();
    await app.js("(__bh.loads.setStage0(true), true)");
    console.log(`  stage 0 off: worst ${r.worst}, longest frozen ${Math.round(r.longestFrozenMs)} ms`);
    writeFileSync(`${OUT}/off.json`, JSON.stringify(r, null, 1));
    expect(r.worst).toBe("A");
    expect(r.longestFrozenMs).toBeGreaterThanOrEqual(2000);
    expect(app.cdp.errors).toEqual([]);
  }, 30_000);
});
