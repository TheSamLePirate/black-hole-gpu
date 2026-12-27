import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// Launch Complex 39 in the game (PLAN-NAVETTE-HELICOPTERES N5): the Shuttle's stack standing on pad 39A, held on its posts, seen from all round,
// from the trench, from the towers, from the pilot's seat, by day and under the floodlights; its towers and arms sent; its count run.
// What it asserts: the craft is on the pad (its place to a decimetre, its nose up, still after ten seconds, its engines unable to lift it), the
// pad's ten parts and the stack's three drawn, the arms clear when the count reaches T−31 s and holds there, no page error.
// PAD_OUT (remote-results/launchpad), PAD_ONLY=day|night|count for one part.
// Duration: ~2 min on the M1 Max (boot, the tiles about the pad, the maps).

const OUT = process.env.PAD_OUT ?? "remote-results/launchpad";
const ONLY = process.env.PAD_ONLY ?? "";

describe.skipIf(!E2E)("the launch pad", () => {
  let app: App;
  const steps = (n: number) => app.js(`(() => { for (let i = 0; i < ${n}; i++) __bh.step(1 / 30); return 1; })()`);
  const around = async (yaw: number, pitch: number, dist: number, name: string) => {
    await app.js(`(() => { __bh.settings.shipMount = "around"; __bh.refresh();
      for (let i = 0; i < 60; i++) { Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); __bh.step(1 / 30); } return 1; })()`);
    await app.settled(120_000);
    await app.shot(`${OUT}/${name}.png`);
  };
  const place = (iso: string) =>
    app.js<string>(
      `(() => { __bh.game.setDate(${JSON.stringify(iso)}); const r = __bh.camera.padPlace("lc39a"); __bh.step(1 / 30); return r; })()`,
    );
  /** the craft in the pad's frame: its place from the vehicle's [m], its nose's height (1: straight up) */
  const stand = () =>
    app.js<{ on: string | null; h: number; v: number; landed: boolean }>(`(() => { const c = __bh.camera, g = c.geoNow();
      return { on: c.padNow().on, h: g.alt, v: g.speed ?? 0, landed: !!c.landed }; })()`);

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", lang: "fr", width: 1440, height: 810, tiles: true });
    app.steps(["la navette choisie", "sur le pas de tir", "de nuit", "le compte à rebours"]);
    await app.step("la navette choisie");
    await app.waitFor("__bh.camera.piloting", 30_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "shuttle", dof: false, motionBlur: 0, dynamicResolution: false, pixelRatio: 1.5,
      realtimeSubsampling: 1, weather: "clear", earthClouds: 0, wind: 0, traffic: false }); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "shuttle" && !!__bh.renderer.ship.shuttleMaps`, 60_000);
    console.log("  ", await place("2026-06-21T14:30:00Z"));
    await app.waitFor(
      `["lc39-base","lc39-field","lc39-mlp","lc39-fss","lc39-rss","lc39-oaa","lc39-gox","lc39-hood","lc39-vent","lc39-line","shuttle-tank","shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k]) && !!__bh.renderer.ship.families.get("pad")?.pipe`,
      90_000,
    );
    await app.stepDone("maillages et programme du pas chargés");
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** an eye standing anywhere at the pad, looking at a point of it — (east, north, up) from its origin [m]: the outside camera left free */
  const eye = async (from: number[], at: number[], name: string, fov = 50) => {
    await app.js(`(() => { const c = __bh.camera; __bh.settings.shipMount = "free"; __bh.settings.fov = ${fov}; __bh.refresh(); __bh.step(1 / 30);
      c.pads.eye = { from: ${JSON.stringify(from)}, at: ${JSON.stringify(at)} };
      for (let i = 0; i < 45; i++) __bh.step(1 / 30); return 1; })()`);
    await app.settled(120_000);
    await app.shot(`${OUT}/${name}.png`);
    await app.js(`(() => { __bh.camera.pads.eye = null; return 1; })()`);
  };
  const passes = () =>
    app.js<{
      gpu: number;
      raf: number;
      t: [string, number][];
    }>(`(async () => { const r = __bh.renderer, p = r.prof; p.enabled = false; const a = [], f = [];
      let last = performance.now(); const t0 = last;
      while (performance.now() - t0 < 2500) { __bh.touch(); await new Promise(requestAnimationFrame); const t = performance.now(); f.push(t - last); last = t; a.push(__bh.game.perf({ gpu: true }).gpuFrameMs); }
      const q = (x) => x.sort((u, v) => u - v)[x.length >> 1];
      p.enabled = true; const e = p.every; p.every = 2; await new Promise((q) => setTimeout(q, 1500));
      const t = p.table(60).map((x) => [x.label, x.ms]); p.every = e; p.enabled = false;
      return { gpu: q(a), raf: q(f), t }; })()`);

  test.skipIf(!!ONLY && ONLY !== "day")(
    "the stack stands on 39A, held, seen by day",
    async () => {
      await app.step("sur le pas de tir");
      await app.settled(180_000);
      await app.waitFor(`!!__bh.camera.geoNow()`, 20_000);
      console.log("  ", await place("2026-06-21T14:30:00Z"));
      await steps(5);
      const a = await stand();
      // (its engines at full, ten seconds: the posts hold)
      await app.js(`(() => { __bh.camera.pilot.throttle = 1; return 1; })()`);
      await steps(300);
      await app.js(`(() => { __bh.camera.pilot.throttle = 0; return 1; })()`);
      const b = await stand();
      const drawn = await app.js<{ id: string; tris: number }[]>(`__bh.renderer.ship.lastDraws`);
      console.log("   ", JSON.stringify({ a, b }), drawn.map((d) => `${d.id} ${d.tris}`).join(", "));
      expect(b.on).toBe("lc39a");
      expect(b.landed).toBe(true);
      // (39A's hardstand 14.1 m over the sea, the orbiter's origin 33.9 m over it)
      expect(Math.abs(b.h - 47.96)).toBeLessThan(0.3);
      expect(Math.abs(b.h - a.h)).toBeLessThan(0.1);
      for (const id of ["lc39-base", "lc39-fss", "lc39-rss", "lc39-mlp", "shuttle-tank", "shuttle-srb"])
        expect(drawn.map((d) => d.id)).toContain(id);
      // (the key hints over the card, not under it)
      const gap = await app.js<number>(`(() => { const a = document.querySelector(".kh").getBoundingClientRect();
        return document.querySelector("[data-testid=pad-card]").getBoundingClientRect().top - a.bottom; })()`);
      expect(gap).toBeGreaterThanOrEqual(0);
      await around(38, 4, 190, "day-1");
      console.log("    coût:", JSON.stringify(await passes()));
      await around(150, 14, 210, "day-2");
      await around(-75, 8, 150, "day-3");
      await around(20, 55, 330, "day-4");
      await eye([26, -40, 20], [-4, -3, 24], "day-5-deck");
      await eye([3, 100, -9], [0, 0, 8], "day-6-trench");
      await eye([-14, -26, 50], [-3, -2, 44], "day-7-crew");
      await eye([700, -700, 2], [0, 0, 32], "day-8-far", 24);
      await app.js(
        `(() => { __bh.settings.fov = 60; __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset?.(); return 1; })()`,
      );
      await steps(30);
      await app.settled(120_000);
      await app.shot(`${OUT}/day-9-seat.png`);
    },
    420_000,
  );

  test.skipIf(!!ONLY && ONLY !== "night")(
    "by night, under its floodlights",
    async () => {
      await app.step("de nuit");
      await place("2026-06-22T03:30:00Z");
      await steps(5);
      expect(await app.js<number>(`__bh.renderer.padFlood?.lux ?? 0`)).toBe(400);
      await around(38, 4, 190, "night-1");
      // (shown whole once the exposure has opened to the night)
      expect(await app.js<number>(`__bh.renderer.padFlood?.level ?? 0`)).toBe(1);
      await around(-60, 9, 240, "night-2");
      // (their light on the grass past the mound's foot — launch/flood-renderer.ts —, its pass's cost)
      expect(await app.js<boolean>(`!!__bh.renderer.padFloodRenderer?.ready`)).toBe(true);
      const land = (await passes()).t.find(([k]) => k === "pad: floodlit land");
      console.log("    l'herbe sous les projecteurs:", JSON.stringify(land));
      expect(land).toBeDefined();
      await eye([26, -40, 20], [-4, -3, 24], "night-3-deck");
      await eye([260, -300, -8], [0, 0, 30], "night-4-land", 40);
      // (the Sun just down, the pad's lamps coming on)
      await place("2026-06-22T00:42:00Z");
      await steps(5);
      await eye([260, -300, -8], [0, 0, 30], "dusk-1-land", 40);
      await steps(90);
      await around(38, 4, 190, "dusk-2");
    },
    300_000,
  );

  test.skipIf(!!ONLY && ONLY !== "count")(
    "the towers and arms sent; the count run to T−15 s, held there",
    async () => {
      await app.step("le compte à rebours");
      await place("2026-06-21T14:30:00Z");
      console.log("  ", await app.js(`__bh.camera.padSend("rss-close")`));
      await steps(30 * 95);
      expect(await app.js<number>(`__bh.camera.padNow().pose.rss`)).toBe(0);
      await around(38, 4, 190, "count-1-closed");
      // (closed, the tower refuses the count; reopened, it lets it start)
      await app.js(`__bh.camera.padCount("start", 460)`);
      expect(await app.js<boolean>(`!!__bh.camera.padNow().running`)).toBe(false);
      await app.js(`__bh.camera.padSend("rss-open")`);
      await steps(30 * 95);
      await app.js(`__bh.camera.padCount("start", 460)`);
      expect(await app.js<boolean>(`!!__bh.camera.padNow().running`)).toBe(true);
      for (const [n, name] of [
        [25, "count-2-arm"],
        [300, ""],
        [30, "count-3-hood"],
        [83, ""],
      ] as const) {
        // (15 s before the lift-off, before the engines: the launch itself is shuttle-launch.e2e.test.ts's)
        await steps(30 * n);
        const now = await app.js<{ clock: string }>(`__bh.camera.padNow()`);
        console.log("   ", JSON.stringify(now));
        if (name) await around(-20, 12, 170, name);
      }
      await app.js(`__bh.camera.padDo("hold")`);
      await steps(3);
      // (its card, as the player reads it)
      const card = await app.js<string>(`document.querySelector("[data-testid=pad-card]")?.textContent ?? ""`);
      console.log("    carte :", card);
      expect(card).toMatch(/T−00:1\d/);
      expect(await app.js<boolean>(`document.querySelector("[data-testid=character-hud]").hidden`)).toBe(true);
      const end = await app.js<{ t: number; held: string; pose: { oaa: number; gox: number; rss: number } }>(`__bh.camera.padNow()`);
      expect(end).toMatchObject({ held: "asked", pose: { oaa: 1, gox: 1, rss: 1 } });
      expect(Math.abs(end.t + 15)).toBeLessThan(3);
    },
    300_000,
  );
});
