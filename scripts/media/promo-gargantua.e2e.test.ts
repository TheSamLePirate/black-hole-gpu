import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { defaultSettings, presets } from "../../src/settings";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(7_200_000);

// The wormhole and Gargantua (docs/PLAN-VIDEOS-PROMO.md PV5, film 7 — Sam, 3 Dec 2026: « le trou de ver et le système de Gargantua (des
// belles images avec le trou noir en fond, les animations magnifiques du trou noir de près) »): the game's own scenes of the hole
// (its presets), each a shot filmed frame by frame, the disk turning (`animate`), the camera moving on the game's free camera (the
// director's `free` shot: each frame an orbit's step about the view's target, `orbitBy`, or the throat's coordinate ℓ moved):
//   1. through the wormhole: ℓ from −4 to −0.3 M, our sky giving way to Gargantua's (at the throat, ℓ ≈ 0, the view turns to the
//      far side's empty sky — black but for stars: third test, kerr-mini 3 Dec);
//   2. the Endurance before Gargantua, the eye turning slowly about the hole;
//   3. the Ranger approaching Gargantua, its hull against the disk;
//   4. along the disk (the film's close pass), the eye sliding along it;
//   5. the companion star close to Gargantua;
//   6. Gargantua over Miller's sea, its waves;
//   7. Gargantua over Mann's ice;
//   8. the disk without its shifts, the eye rising over it;
//   9. a hot spot orbiting the hole, its flares and light echoes;
//  10. falling in (the rain frame).
// (First test, kerr-mini 3 Dec: Edmunds at dusk, the extreme spin edge-on and our Milky Way from Gargantua's side came out dark even
// in the game's own thumbnails — replaced by the Ranger, the companion star, Mann and the unshifted disk. Second test: the settings a
// preset carries over from the one before — the ship, its mount, the exposure, `KEEP_ON_PRESET` — kept the Ranger's hull in the next
// scenes: each scene given the preset's own or the default, as the game's thumbnails have them, `carried` below.)
// Each scene's kernels compiled, then its exposure brought to its meter, before its first frame (`Director.scene` → `compiled`, 90 s at
// most, said every 10 s → `exposed`). Each second the
// canvas and the scene's name. Done when the film holds the frames of all its shots, `render.drift` empty, the film encoded.
// Each frame may be rendered to convergence (`PROMO_SPP` samples a pixel, `__bh.film.still`: the renderer's offline path) — 31 s a frame
// at 720p and 16 samples on kerr-mini (3 Dec 2026): left for a still or a hero frame; the film's frames are the live ones, every pixel
// traced (`PROMO_SUBSAMPLING=1`), the camera's blur at 90°.
// Duration: ~6 min (kerr-mini, PROMO_S=25: the shots scaled); the final render ~20 min.

/** the film's length the shots are scaled to [s] */
const SECONDS = Number(process.env.PROMO_S ?? 75);
const K = SECONDS / 75;
/** each frame rendered to convergence, its samples a pixel (Director's `spp`; 0: the live frame, every pixel traced — the default: Sam,
 *  3 Dec 2026, « c'est déjà assez beau en temps réel au max de sous-échantillonnage (×1) »; converged, 31 s a frame at 720p and 16
 *  samples on kerr-mini — some 15 h for the 75 s —, measured that day) */
const SPP = Number(process.env.PROMO_SPP ?? 0);
/** some scenes only, by their numbers from 1 (`PROMO_ONLY=2,4`: a measure's), else all */
const ONLY = process.env.PROMO_ONLY?.split(",").map(Number) ?? null;
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("gargantua");
mkdirSync(DIR, { recursive: true });

/** the view's controller (the free camera's) */
const VC = "__bh.camera.viewController()";
interface Scene {
  preset: string;
  label: string;
  /** its share of 75 s */
  hold: number;
  /** settings over the preset's (the disk turning) */
  set?: Record<string, unknown>;
  /** each frame's move (`u` 0…1 over the shot, `dt` the step) */
  every?: string;
  /** its own shutter (`Director.scene`): 0 on a craft flying low over a world — the world smeared past the sharp hull at 90° */
  shutter?: number;
  /** the live frames' history (`Director.scene`): false — each frame its own, none blended with the last (`PROMO_TAA=0` for all) */
  taa?: boolean;
}
/** (a measure's) the live frames' history off in every scene */
const NO_TAA = process.env.PROMO_TAA === "0";
/** the settings a preset carries over from the one before (main.ts KEEP_ON_PRESET) that change a scene's look: the preset's own, or the
 *  default — each scene as the game's thumbnail has it, the Ranger's hull not left in the next */
const carried = (name: string) => {
  const d = defaultSettings();
  const p = (presets[name] ?? {}) as Partial<typeof d>;
  return {
    ship: p.ship ?? d.ship,
    shipMount: p.shipMount ?? d.shipMount,
    exposure: p.exposure ?? d.exposure,
    bgIntensity: p.bgIntensity ?? d.bgIntensity,
  };
};
const SCENES: Scene[] = [
  {
    preset: "Interstellar: wormhole to Gargantua",
    label: "through the wormhole",
    hold: 10,
    set: { animate: true },
    every: `__bh.settings.whL = ${VC}.s.whL = -4 + 3.7 * u * u * (3 - 2 * u)`,
  },
  {
    preset: "Interstellar: the Endurance before Gargantua",
    label: "the Endurance before Gargantua",
    hold: 7,
    set: { animate: true },
    every: `${VC}.orbitBy(2.5 * dt, 0)`,
  },
  {
    preset: "Ranger: approaching Gargantua",
    label: "the Ranger approaching Gargantua",
    hold: 7,
    set: { animate: true },
    every: `${VC}.orbitBy(1.2 * dt, 0)`,
  },
  {
    preset: "Interstellar: along the disk (the film's close pass)",
    label: "along the disk",
    hold: 9,
    set: { animate: true },
    every: `${VC}.orbitBy(1.6 * dt, 0.25 * dt)`,
  },
  {
    preset: "Companion star close-up",
    label: "the companion star by Gargantua",
    hold: 7,
    // (at 0 EV the star burnt white — third test —; its spots shown three stops under)
    set: { animate: true, exposure: -3 },
    every: `${VC}.orbitBy(0.8 * dt, 0)`,
  },
  // (its meter settled, the disk still burnt white over the sea at 0 EV — kerr-mini, 3 Dec —: a stop and a half under it)
  {
    preset: "Miller: Gargantua over the sea",
    label: "Gargantua over Miller's sea",
    hold: 7,
    set: { animate: true, exposure: -1.5 },
    // (until 31 Dec 2026 a craft flew here, low and fast — the scene has none since, the eye still over the sea. The frames' blending
    // smeared all but its hull — Sam, 3 Dec —; each frame its own, its
    // grain averaged by the final's pixel ratio 2 — VIDEOS-PROMO §8.1, docs/progress/promo/pv5-gargantua-taa.jpg)
    shutter: 0,
    taa: false,
  },
  {
    preset: "Mann: Gargantua over the ice",
    label: "Gargantua over Mann's ice",
    hold: 6,
    set: { animate: true },
    shutter: 0,
    taa: false,
  },
  {
    preset: "Interstellar (no shifts)",
    label: "the disk, rising over it",
    hold: 8,
    set: { animate: true },
    every: `${VC}.orbitBy(0.8 * dt, -0.6 * dt)`,
  },
  {
    preset: "Orbiting hot spot (flare, light echoes)",
    label: "a hot spot's flares",
    hold: 6,
    set: { animate: true },
    every: `${VC}.orbitBy(3 * dt, 0)`,
  },
  { preset: "Falling in (rain frame)", label: "falling in", hold: 8, set: { animate: true } },
];

describe.skipIf(!E2E)("the wormhole and Gargantua — the hole's scenes, filmed", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: `scene=${encodeURIComponent(SCENES[0]!.preset)}`, tiles: false });
    await app.settled(90_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    `~${SECONDS} s: the wormhole, Gargantua, its worlds`,
    async () => {
      await app.scenario(`Vidéo promo · PV5-7 · le trou de ver et Gargantua, ~${SECONDS} s en ${promoLabel(R)}`);
      app.steps(["la première scène", "les scènes du trou noir", "le film encodé"]);
      await app.step("la première scène");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R, audio: false, spp: SPP });
      await app.stepDone(SCENES[0]!.preset);

      await app.step("les scènes du trou noir");
      const shot: { label: string; frames: number }[] = [];
      const checks: { t: number; canvas: number[]; scene: string }[] = [];
      for (const [i, s] of SCENES.entries()) {
        if (ONLY && !ONLY.includes(i + 1)) continue;
        // (the preset — every setting to its default, then its own —, the disk turning, the film's settings put back, its kernels in)
        await D.scene(
          `__bh.preset(${JSON.stringify(s.preset)}); Object.assign(__bh.settings, ${JSON.stringify({ ...carried(s.preset), ...s.set })})`,
          undefined,
          { shutter: s.shutter, taa: NO_TAA ? false : s.taa },
        );
        const hold = Math.max(2, Math.round(s.hold * K * D.fps) / D.fps);
        // (its exposure said: the setting, the meter's when it leads — a scene's look told from the one before it, 3 Dec 2026)
        const ev = await app.js<{ auto: boolean; bias: number; meter: number }>(
          `({ auto: !!__bh.settings.autoExposure, bias: __bh.settings.exposure, meter: __bh.renderer.autoExposureEV })`,
        );
        console.log(
          `  ▶ ${i + 1}/${SCENES.length} · ${s.label} · ${hold.toFixed(2)} s · exposure ${ev.bias} EV${ev.auto ? ` + meter ${ev.meter.toFixed(2)} EV` : " (fixed)"}`,
        );
        const f0 = D.filmed;
        await D.play({ kind: "free", label: s.label, hold, preroll: 0, every: s.every });
        await D.roll(hold, async (t) => {
          if (Math.round(t * D.fps) % D.fps !== 0) return;
          const c = await app.js<number[]>(`(() => { const c = document.querySelector("#view"); return [c.width, c.height]; })()`);
          checks.push({ t, canvas: c, scene: s.label });
          console.log(`  t ${t.toFixed(0)} s · ${s.label}`);
        });
        const f1 = D.filmed;
        shot.push({ label: s.label, frames: f1 - f0 });
        // (its middle frame kept)
        const k = Math.max(1, Math.round((f0 + f1) / 2));
        writeFileSync(join(DIR, `scene-${i + 1}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
      }
      await app.stepDone(`${shot.length} scènes`);

      await app.step("le film encodé");
      const n = D.filmed;
      const film = await D.stop();
      console.log(`  film: ${film}`);
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8")) as { frames: number; render: { drift: unknown[] } };
      writeFileSync(join(DIR, "scenes.json"), `${JSON.stringify(shot, null, 1)}\n`);
      expect(shot.every((s) => s.frames > 0)).toBe(true);
      expect(cuts.frames).toBe(n);
      expect(cuts.render.drift).toEqual([]);
      expect(film).toBeTruthy();
      await app.stepDone(`${cuts.frames} images`);
    },
    LIMIT,
  );
});
