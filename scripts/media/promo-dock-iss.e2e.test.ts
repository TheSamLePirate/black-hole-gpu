import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
import { type DockState, dockState, engageDock, playUnfilmed, startLit } from "../../tests/e2e/lib/promo-docking";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(3_600_000);

// Docking to the ISS (docs/PLAN-VIDEOS-PROMO.md PV5 — Sam, 4 Dec 2026: « les scènes existantes avec les automatismes : docking iss … fais
// en des vidéos promo … des vues simples, à vitesse réelle (pas de warp) des manœuvres. Super plans avec la Terre en fond et les deux
// appareils à distance mais visibles, les approches, le minuscule des objets dans l'espace, les scènes d'action (approche, manœuvres) vues
// des caméras docking … des longs mouvements de caméra hyper cinématiques »): the game's scene « Earth: docking to the ISS », the Ranger
// set 400 m off the station's forward port (IDA-2) instead of its 60, the docking autopilot flying it in — every second of film at ×1, the
// warp the pilot's —, at a date whose light is low and falling (the Sun 25–60° up and setting as it flies on), filmed frame by frame in
// four acts cut in time (the holds and the slow middle played unfilmed):
//   1. far out (~400 m): the two craft specks over the Earth — the group's view pulled far back, drifting in; the station from behind
//      the Ranger as it turns to the axis;
//   2. the approach (~100 m): a slow crane behind it, the ISS growing; the station's port camera, the Ranger coming in; beside both;
//   3. the last metres (FINAL, the ports 3 m apart): the Ranger's hatch camera on the port's target, the station's own docking camera
//      (« SEN docking »), beside them — until the latch;
//   4. docked: the pull-back, the joined pair minute over the Earth.
// The group's sides about the station's axes (its x ahead): yaw 0 behind it, 90 on its right, 180 ahead; pitch < 0 above, looking
// down — the Earth under them (> 0: from below, the stars alone — run t3). The outside view's yaw 180 ahead of the Ranger's nose: it
// docks by its aft port, the station beyond it. (Run t3 showed no station anywhere: drawn after the temporal upsampling, the ISS was
// missing from every image rendered under the canvas — meshbox.ts compositeMeshBox, 4 Dec 2026.)
// The game's own views only — the group, the outside view, the mounts, the station's cameras —, each moving slowly over its 7–14 s
// (`group`/`own around` ranges): the director's computed eyes stood some 300 m off at 7.7 km/s (the Ranger's film, run 7).
// Each second the phase, the ports' distance, the closing speed and the warp. Done when it docked on film, the warp ×1 throughout, no
// bounce, `render.drift` empty, the sound as long as the film.
// Duration: ~12 min (kerr-mini, a test's film); the final ~1 h.

const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("dock-iss");
mkdirSync(DIR, { recursive: true });
/** the ISS's elements are the 1 Oct 2026's (the e2e's date): its afternoon, every 20 min */
const DATES = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 9, 1, 8) + i * 20 * 60_000).toISOString());

describe.skipIf(!E2E)("docking to the ISS — the approach and the latch, at real time", () => {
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
    "from 400 m to the latch: far out, the approach, the last metres, docked",
    async () => {
      await app.scenario(`Vidéo promo · PV5 · amarrage à l'ISS, à vitesse réelle, ${promoLabel(R)}`);
      app.steps([
        "la scène à la bonne lumière",
        "1 · au loin",
        "2 · l'approche",
        "3 · les derniers mètres",
        "4 · amarré",
        "le son et le bilan",
      ]);

      await app.step("la scène à la bonne lumière");
      await app.js(
        `(() => { Object.assign(__bh.settings, { vessel: "ranger", damage: false, sound: true, earthClouds: 0.35 }); return 1; })()`,
      );
      const lit = await startLit(app, "Earth: docking to the ISS", DATES, `__bh.presets["Earth: docking to the ISS"].issDistance = 400;`);
      console.log(`  ● ${lit.date}: the Sun ${lit.sunEl.toFixed(1)}° up, ${lit.falling ? "setting" : "rising"}`);
      expect(lit.sunEl).toBeGreaterThan(15);
      const auto = await engageDock(app, "iss");
      const s0 = await dockState(app, "iss");
      console.log(`  autopilot ${auto} · ${JSON.stringify(s0)}`);
      expect(s0.range).toBeGreaterThan(300);
      await app.settled(90_000);
      await app.stepDone(`${lit.date.slice(11, 16)}Z, Soleil ${lit.sunEl.toFixed(0)}°, ${s0.range.toFixed(0)} m`);

      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      const seen: (DockState & { t: number; act: string })[] = [];
      const check = async (t: number, act: string) => {
        if (Math.round(t * D.fps) % D.fps !== 0) return;
        const s = await dockState(app, "iss");
        seen.push({ t, act, ...s });
        console.log(
          `  t ${t.toFixed(0)} s · ${act} · ${s.phase || "—"} · ${s.range.toFixed(1)} m (along ${s.along.toFixed(2)}, off ${s.lateral.toFixed(2)}) · ${s.closing.toFixed(2)} m/s · ×${s.warp.toFixed(2)}${s.docked ? " · DOCKED" : ""}`,
        );
      };

      await app.step("1 · au loin");
      await D.program([
        {
          kind: "group",
          targets: ["iss", "self"],
          yaw: [130, 100],
          pitch: [-14, -24],
          zoom: [9, 3.2],
          fov: [38, 34],
          hold: 14,
          label: "far out: the station and the Ranger, two specks over the Earth — drifting in",
        },
        {
          kind: "own",
          mount: "around",
          yaw: [160, 200],
          pitch: [14, 6],
          dist: [70, 48],
          hold: 10,
          label: "behind the Ranger: the station far off",
        },
      ]);
      await D.roll(24, (t) => check(t, "far"));
      await app.stepDone(`24 s filmés, ${seen.at(-1)?.range.toFixed(0)} m`);

      await app.step("2 · l'approche");
      const toApproach = await playUnfilmed(app, `g && g.along < 95 && String(c.dockAuto?.phase ?? "").startsWith("APPROACH")`, 900);
      console.log(`  played unfilmed ${toApproach.s.toFixed(0)} s → ${toApproach.phase} (${toApproach.hit ? "there" : "CAP"})`);
      expect(toApproach.hit).toBe(true);
      await D.program([
        {
          kind: "own",
          mount: "around",
          yaw: [215, 165],
          pitch: [4, 22],
          dist: [55, 40],
          hold: 12,
          label: "a slow crane behind it: the ISS growing",
        },
        { kind: "own", mount: "station", hold: 8, label: "the station's port camera: the Ranger coming in" },
        {
          kind: "group",
          targets: ["iss", "self"],
          yaw: [80, 40],
          pitch: [-8, -14],
          zoom: [1.6, 1.15],
          fov: 40,
          hold: 12,
          label: "beside them both: the Earth's limb beyond",
        },
      ]);
      await D.roll(32, (t) => check(t, "approach"));
      await app.stepDone(`${seen.at(-1)?.along.toFixed(1)} m de l'axe du port`);

      await app.step("3 · les derniers mètres");
      const toFinal = await playUnfilmed(app, `c.docked || (g && g.along < 3.2 && String(c.dockAuto?.phase ?? "") === "FINAL")`, 900);
      console.log(`  played unfilmed ${toFinal.s.toFixed(0)} s → ${toFinal.phase} (${toFinal.hit ? "there" : "CAP"})`);
      expect(toFinal.hit).toBe(true);
      await D.program([
        { kind: "own", mount: "dock", hold: 8, label: "the Ranger's docking camera: the port's target, centred" },
        { kind: "own", mount: "station", hold: 7, label: "the station's port camera: the Ranger's hatch filling it" },
        {
          kind: "own",
          mount: "around",
          yaw: [120, 60],
          pitch: [6, 14],
          dist: [34, 18],
          hold: 30,
          label: "beside them: the last metre, the latch",
        },
      ]);
      let dockedAt = -1;
      for (let k = 0; k < 120 && dockedAt < 0; k++) {
        await D.roll(1, async (t) => {
          await check(t, "final");
          if (dockedAt < 0 && seen.at(-1)?.docked) dockedAt = t;
        });
      }
      if (dockedAt < 0) dockedAt = (await dockState(app, "iss")).docked ? D.fps : -1;
      console.log(`  ● docked: ${dockedAt >= 0 ? "yes" : "NO"} · ${JSON.stringify(seen.at(-1))}`);
      expect(seen.at(-1)?.docked).toBe(true);
      await D.roll(2.5, (t) => check(t, "latched"));
      await app.stepDone(`amarré · ${seen.at(-1)?.said}`);

      await app.step("4 · amarré");
      await D.program([
        {
          kind: "group",
          targets: ["iss", "self"],
          yaw: [60, 110],
          pitch: [-8, -30],
          zoom: [1.15, 8],
          fov: [40, 36],
          hold: 14,
          label: "docked: the pull-back — the joined pair, minute over the Earth",
        },
      ]);
      await D.roll(14, (t) => check(t, "docked"));
      await app.stepDone("14 s de recul");

      await app.step("le son et le bilan");
      const out = await D.stop();
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      writeFileSync(join(DIR, "dock-states.json"), `${JSON.stringify(seen, null, 1)}\n`);
      expect(cuts.render.drift).toEqual([]);
      const kernels = promoKernels(cuts);
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      expect(cuts.audio?.frames).toBe(cuts.frames);
      // (real time throughout: the autopilot never raised the warp)
      expect(seen.every((s) => Math.abs(s.warp - 1) < 0.01)).toBe(true);
      expect(seen.some((s) => s.said.startsWith("Bounced"))).toBe(false);
      expect(out).toBeTruthy();
      await app.stepDone(`${out} · ${(cuts.frames / cuts.fps).toFixed(1)} s`);
    },
    LIMIT,
  );
});
