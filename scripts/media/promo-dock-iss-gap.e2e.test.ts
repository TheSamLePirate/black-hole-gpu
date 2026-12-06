import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
import { type DockState, dockState, engageDock, playUnfilmed, startLit } from "../../tests/e2e/lib/promo-docking";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(2_400_000);

// The ISS's docking seen from over it (docs/PLAN-VIDEOS-PROMO.md PV5 — Sam, 5 Dec 2026, a shot of its own, to be cut in later: « quand
// le ranger est proche du docking (quelques mètres) un plan qui regarde la Terre (de haut : direct vers la surface) attaché à l'ISS qui
// regarde le gap entre la navette diminuer avec la Terre qui passe en dessous »): the scene « Earth: docking to the ISS » at its own 60 m,
// at a date whose light is low and falling (promo-dock-iss's), the docking autopilot at ×1 played unfilmed to the last metres (FINAL,
// the rings `GAP_FROM` m apart, else 6), then one shot filmed frame by frame until the latch and `GAP_AFTER` s more (else 5): the
// station's port camera moved over the docking (`__bh.film.stationOver`: `GAP_H` m over the port on the zenith side, else 14, `GAP_AHEAD`
// m out along its axis, else 2.5), straight down at the Earth, the docking axis across the picture — fixed on the station: its port still,
// the Ranger closing across, the ground streaming under them at 7 km/s, 400 km down; the lens `GAP_FOV`° high (else 55). The cloud
// cover full (`earthClouds` 1 — Sam, 5 Dec 2026: « couverture nuageuse à 1 »).
// Each second the phase, the rings' distance, the closing speed and the warp. Done when it docked on film, the warp ×1 throughout, no
// bounce, `render.drift` empty, the sound as long as the film.
// Duration: ~6 min (kerr-mini, a test's film); the final ~25 min.

const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("dock-iss-gap");
mkdirSync(DIR, { recursive: true });
const num = (k: string, d: number) => (Number.isFinite(Number(process.env[k])) && process.env[k] !== "" ? Number(process.env[k]) : d);
const FROM = num("GAP_FROM", 6),
  AFTER = num("GAP_AFTER", 5),
  H = num("GAP_H", 14),
  AHEAD = num("GAP_AHEAD", 2.5),
  FOV = num("GAP_FOV", 55);
/** the ISS's elements are the 1 Oct 2026's (the e2e's date): its afternoon, every 20 min */
const DATES = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 9, 1, 8) + i * 20 * 60_000).toISOString());

describe.skipIf(!E2E)("docking to the ISS — the gap closing, seen from over the port", () => {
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
    "the last metres from over the port: the Earth streaming under the gap, to the latch",
    async () => {
      await app.scenario(`Vidéo promo · PV5 · l'écart qui se ferme, vu d'au-dessus du port de l'ISS, ${promoLabel(R)}`);
      app.steps([
        "la scène à la bonne lumière",
        `l'approche hors champ, jusqu'à ${FROM} m`,
        "le plan, jusqu'au verrou",
        "le son et le bilan",
      ]);

      await app.step("la scène à la bonne lumière");
      await app.js(
        `(() => { Object.assign(__bh.settings, { vessel: "ranger", damage: false, sound: true, earthClouds: 1 }); return 1; })()`,
      );
      const lit = await startLit(app, "Earth: docking to the ISS", DATES);
      console.log(`  ● ${lit.date}: the Sun ${lit.sunEl.toFixed(1)}° up, ${lit.falling ? "setting" : "rising"}`);
      expect(lit.sunEl).toBeGreaterThan(15);
      const auto = await engageDock(app, "iss");
      const s0 = await dockState(app, "iss");
      console.log(`  autopilot ${auto} · ${JSON.stringify(s0)}`);
      expect(s0.range).toBeGreaterThan(FROM);
      await app.stepDone(`${lit.date.slice(11, 16)}Z, Soleil ${lit.sunEl.toFixed(0)}°, ${s0.range.toFixed(0)} m`);

      await app.step(`l'approche hors champ, jusqu'à ${FROM} m`);
      const toGap = await playUnfilmed(app, `c.docked || (g && g.along < ${FROM} && String(c.dockAuto?.phase ?? "") === "FINAL")`, 900);
      console.log(`  played unfilmed ${toGap.s.toFixed(0)} s → ${toGap.phase} (${toGap.hit ? "there" : "CAP"})`);
      expect(toGap.hit).toBe(true);
      const s1 = await dockState(app, "iss");
      expect(s1.docked).toBe(false);
      await app.settled(90_000);
      await app.stepDone(`${s1.along.toFixed(1)} m · ${s1.closing.toFixed(2)} m/s`);

      await app.step("le plan, jusqu'au verrou");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      const seen: (DockState & { t: number })[] = [];
      const check = async (t: number) => {
        if (Math.round(t * D.fps) % D.fps !== 0) return;
        const s = await dockState(app, "iss");
        seen.push({ t, ...s });
        console.log(
          `  t ${t.toFixed(0)} s · ${s.phase || "—"} · ${s.range.toFixed(2)} m (along ${s.along.toFixed(2)}, off ${s.lateral.toFixed(2)}) · ${s.closing.toFixed(2)} m/s · ×${s.warp.toFixed(2)}${s.docked ? " · DOCKED" : ""}`,
        );
      };
      // (the game's own station camera — the mount `station` —, moved over the port: fixed on the station's axes, nothing computed per
      // frame by the director)
      await D.program([
        {
          kind: "free",
          js: `__bh.film.stationOver(${H}, ${AHEAD}); if (__bh.camera.spectating) __bh.spectate(false);
            __bh.settings.shipMount = "station"; __bh.refresh(); __bh.camera.viewReset(); __bh.camera.setFov(${FOV})`,
          hold: 180,
          label: `over the port: the gap closing, the Earth streaming under it (${H} m up, ${AHEAD} m out, ${FOV}°)`,
        },
      ]);
      let dockedAt = -1;
      for (let k = 0; k < 150 && dockedAt < 0; k++) {
        await D.roll(1, async (t) => {
          await check(t);
          if (dockedAt < 0 && seen.at(-1)?.docked) dockedAt = t;
        });
      }
      console.log(`  ● docked: ${dockedAt >= 0 ? `yes, at ${dockedAt.toFixed(1)} s` : "NO"} · ${JSON.stringify(seen.at(-1))}`);
      expect(seen.at(-1)?.docked).toBe(true);
      await D.roll(AFTER, (t) => check(t));
      await app.stepDone(`amarré à ${dockedAt.toFixed(0)} s · ${seen.at(-1)?.said}`);

      await app.step("le son et le bilan");
      const out = await D.stop();
      await app.js(`__bh.film.stationOver(null)`);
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
