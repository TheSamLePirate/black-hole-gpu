import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
import { type DockState, dockState, engageDock, playUnfilmed, startLit } from "../../tests/e2e/lib/promo-docking";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(3_600_000);

// Docking to the tumbling Endurance (docs/PLAN-VIDEOS-PROMO.md PV5 — Sam, 4 Dec 2026: « les scènes existantes avec les automatismes :
// … docking endurance … des vues simples, à vitesse réelle (pas de warp) … la Terre en fond et les deux appareils à distance mais visibles,
// les approches, le minuscule des objets dans l'espace, les scènes d'action vues des caméras docking … des longs mouvements de caméra
// hyper cinématiques »): the game's scene « Earth: the Endurance tumbling, 300 km up » — the Endurance turning at 3 rpm (18°/s) about
// its hub, the Lander on its aft port, the Ranger 150 m ahead on its fore port's axis —, the docking autopilot flying the Ranger in and
// matching the turn in the last metres — every second of film at ×1 —, at a date whose light is low and falling, in four acts cut in
// time:
//   1. far out (150 m): the turning wheel and the Ranger, small over the Earth — the group pulled far back, drifting in;
//   2. the approach (~60 m): behind the Ranger, the wheel turning ahead; the Endurance's hub camera on the Ranger; beside both;
//   3. the last metres (FINAL): the Ranger's hatch camera on the turning port as it rolls to match it; the hub's camera; beside them —
//      until the latch;
//   4. docked, turning together: a camera fixed beside their way (the game's « tower » in space), the pair turning over the Earth.
// The group's views keep the Ranger first: their sides are about its axes — about the Endurance's they would turn with it (docked, the
// Ranger turns too: the last act is the tower's, fixed in space). Pitch < 0 above them, looking down (see promo-dock-iss). The game's
// own views only, moving slowly.
// Done when it docked on film (the flown assembly holds the Endurance), the warp ×1 throughout, no bounce, `render.drift` empty, the
// sound as long as the film.
// Duration: ~12 min (kerr-mini, a test's film); the final ~1 h.

const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("dock-endurance");
mkdirSync(DIR, { recursive: true });
const DATES = Array.from({ length: 36 }, (_, i) => new Date(Date.UTC(2026, 9, 1, 6) + i * 20 * 60_000).toISOString());

describe.skipIf(!E2E)("docking to the tumbling Endurance — the approach, the turn matched, the latch, at real time", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    "from 150 m to the latch on the turning wheel: far out, the approach, the last metres, turning together",
    async () => {
      await app.scenario(`Vidéo promo · PV5 · amarrage à l'Endurance en rotation, à vitesse réelle, ${promoLabel(R)}`);
      app.steps([
        "la scène à la bonne lumière",
        "1 · au loin",
        "2 · l'approche",
        "3 · les derniers mètres",
        "4 · amarrés",
        "le son et le bilan",
      ]);

      await app.step("la scène à la bonne lumière");
      await app.js(
        `(() => { Object.assign(__bh.settings, { vessel: "ranger", damage: false, sound: true, earthClouds: 0.35 }); return 1; })()`,
      );
      const lit = await startLit(app, "Earth: the Endurance tumbling, 300 km up", DATES);
      console.log(`  ● ${lit.date}: the Sun ${lit.sunEl.toFixed(1)}° up, ${lit.falling ? "setting" : "rising"}`);
      expect(lit.sunEl).toBeGreaterThan(15);
      const auto = await engageDock(app, "endurance");
      const s0 = await dockState(app, "endurance");
      console.log(`  autopilot ${auto} · ${JSON.stringify(s0)}`);
      expect(s0.range).toBeGreaterThan(100);
      await app.settled(90_000);
      await app.stepDone(`${lit.date.slice(11, 16)}Z, Soleil ${lit.sunEl.toFixed(0)}°, ${s0.range.toFixed(0)} m`);

      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      const seen: (DockState & { t: number; act: string })[] = [];
      const check = async (t: number, act: string) => {
        if (Math.round(t * D.fps) % D.fps !== 0) return;
        const s = await dockState(app, "endurance");
        seen.push({ t, act, ...s });
        console.log(
          `  t ${t.toFixed(0)} s · ${act} · ${s.phase || "—"} · ${s.range.toFixed(1)} m (along ${s.along.toFixed(2)}, off ${s.lateral.toFixed(2)}) · ${s.closing.toFixed(2)} m/s · ×${s.warp.toFixed(2)}${s.docked ? " · DOCKED" : ""}`,
        );
      };

      await app.step("1 · au loin");
      await D.program([
        {
          kind: "group",
          targets: ["self", "endurance"],
          yaw: [150, 115],
          pitch: [-16, -26],
          zoom: [7, 2.4],
          fov: [38, 34],
          hold: 14,
          label: "far out: the turning wheel and the Ranger, small over the Earth — drifting in",
        },
        {
          kind: "own",
          mount: "around",
          yaw: [165, 200],
          pitch: [12, 4],
          dist: [60, 42],
          hold: 10,
          label: "behind the Ranger: the wheel turning ahead",
        },
      ]);
      await D.roll(24, (t) => check(t, "far"));
      await app.stepDone(`24 s filmés, ${seen.at(-1)?.range.toFixed(0)} m`);

      await app.step("2 · l'approche");
      const toApproach = await playUnfilmed(app, `g && g.along < 65 && String(c.dockAuto?.phase ?? "").startsWith("APPROACH")`, 900);
      console.log(`  played unfilmed ${toApproach.s.toFixed(0)} s → ${toApproach.phase} (${toApproach.hit ? "there" : "CAP"})`);
      expect(toApproach.hit).toBe(true);
      await D.program([
        {
          kind: "own",
          mount: "around",
          yaw: [210, 160],
          pitch: [3, 20],
          dist: [50, 36],
          hold: 12,
          label: "a slow crane behind it: the wheel growing",
        },
        { kind: "own", mount: "station", hold: 8, label: "the Endurance's hub camera: the Ranger coming in, the Earth turning behind it" },
        {
          kind: "group",
          targets: ["self", "endurance"],
          yaw: [100, 60],
          pitch: [-6, -14],
          zoom: [1.6, 1.15],
          fov: 40,
          hold: 12,
          label: "beside them both: the wheel turning, the Earth below",
        },
      ]);
      await D.roll(32, (t) => check(t, "approach"));
      await app.stepDone(`${seen.at(-1)?.along.toFixed(1)} m de l'axe du port`);

      await app.step("3 · les derniers mètres");
      const toFinal = await playUnfilmed(
        app,
        `__bh.fleet.flownAssembly().includes("endurance") || (g && g.along < 3.2 && String(c.dockAuto?.phase ?? "") === "FINAL")`,
        900,
      );
      console.log(`  played unfilmed ${toFinal.s.toFixed(0)} s → ${toFinal.phase} (${toFinal.hit ? "there" : "CAP"})`);
      expect(toFinal.hit).toBe(true);
      await D.program([
        { kind: "own", mount: "dock", hold: 8, label: "the Ranger's docking camera: the turning port, matched" },
        { kind: "own", mount: "station", hold: 7, label: "the hub's camera: the Ranger rolling with it" },
        {
          kind: "own",
          mount: "around",
          yaw: [120, 60],
          pitch: [6, 14],
          dist: [32, 18],
          hold: 30,
          label: "beside them: the last metre, the latch",
        },
      ]);
      let docked = false;
      for (let k = 0; k < 120 && !docked; k++) {
        await D.roll(1, async (t) => {
          await check(t, "final");
          if (seen.at(-1)?.docked) docked = true;
        });
      }
      console.log(`  ● docked: ${docked ? "yes" : "NO"} · ${JSON.stringify(seen.at(-1))}`);
      expect(docked).toBe(true);
      await D.roll(2.5, (t) => check(t, "latched"));
      await app.stepDone(`amarrés · ${seen.at(-1)?.said}`);

      await app.step("4 · amarrés");
      await D.program([
        {
          kind: "subject",
          target: "endurance",
          view: "tower",
          hold: 18,
          label: "docked: turning together, from a camera fixed beside their way, the lens on them",
        },
      ]);
      await D.roll(18, (t) => check(t, "docked"));
      await app.stepDone("18 s amarrés");

      await app.step("le son et le bilan");
      const out = await D.stop();
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      writeFileSync(join(DIR, "dock-states.json"), `${JSON.stringify(seen, null, 1)}\n`);
      expect(cuts.render.drift).toEqual([]);
      const kernels = promoKernels(cuts);
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      expect(cuts.audio?.frames).toBe(cuts.frames);
      expect(seen.every((s) => Math.abs(s.warp - 1) < 0.01)).toBe(true);
      expect(seen.some((s) => s.said.startsWith("Bounced"))).toBe(false);
      expect(out).toBeTruthy();
      await app.stepDone(`${out} · ${(cuts.frames / cuts.fps).toFixed(1)} s`);
    },
    LIMIT,
  );
});
