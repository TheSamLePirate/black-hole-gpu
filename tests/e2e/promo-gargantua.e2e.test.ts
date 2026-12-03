import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "./lib/app";
import { Director } from "./lib/director";
import { promoDir, promoLabel, promoRender } from "./lib/promo-settings";

// The wormhole and Gargantua (docs/PLAN-VIDEOS-PROMO.md PV5, film 7 — Sam, 3 Dec 2026: « le trou de ver et le système de Gargantua (des
// belles images avec le trou noir en fond, les animations magnifiques du trou noir de près) »): the game's own scenes of the hole
// (its presets), each a shot filmed frame by frame, the disk turning (`animate`), the camera moving on the game's free camera (the
// director's `free` shot: each frame an orbit's step about the view's target, `orbitBy`, or the throat's coordinate ℓ moved):
//   1. through the wormhole: ℓ from −4 to +1.5 M, our sky giving way to Gargantua's (past +2 the eye looks back at the dark throat);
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
// in the game's own thumbnails — replaced by the Ranger, the companion star, Mann and the unshifted disk.)
// Each scene's kernels compiled, then its exposure brought to its meter, before its first frame (`Director.scene` → `compiled`, 90 s at
// most, said every 10 s → `exposed`). Each second the
// canvas and the scene's name. Done when the film holds the frames of all its shots, `render.drift` empty, the film encoded.
// Duration: ~15 min (kerr-mini, PROMO_S=25: the shots scaled); the final render ~1 h.

/** the film's length the shots are scaled to [s] */
const SECONDS = Number(process.env.PROMO_S ?? 75);
const K = SECONDS / 75;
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
}
const SCENES: Scene[] = [
  {
    preset: "Interstellar: wormhole to Gargantua",
    label: "through the wormhole",
    hold: 10,
    set: { animate: true },
    every: `__bh.settings.whL = ${VC}.s.whL = -4 + 5.5 * u * u * (3 - 2 * u)`,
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
    set: { animate: true },
    every: `${VC}.orbitBy(0.8 * dt, 0)`,
  },
  { preset: "Miller: Gargantua over the sea", label: "Gargantua over Miller's sea", hold: 7, set: { animate: true } },
  { preset: "Mann: Gargantua over the ice", label: "Gargantua over Mann's ice", hold: 6, set: { animate: true } },
  {
    preset: "Interstellar (no shifts)",
    label: "the disk, rising over it",
    hold: 8,
    set: { animate: true },
    every: `${VC}.orbitBy(0.8 * dt, -1.6 * dt)`,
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

  test(`~${SECONDS} s: the wormhole, Gargantua, its worlds`, async () => {
    await app.scenario(`Vidéo promo · PV5-7 · le trou de ver et Gargantua, ~${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["la première scène", "les scènes du trou noir", "le film encodé"]);
    await app.step("la première scène");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R, audio: false });
    await app.stepDone(SCENES[0]!.preset);

    await app.step("les scènes du trou noir");
    const shot: { label: string; frames: number }[] = [];
    const checks: { t: number; canvas: number[]; scene: string }[] = [];
    for (const [i, s] of SCENES.entries()) {
      // (the preset — every setting to its default, then its own —, the disk turning, the film's settings put back, its kernels in)
      await D.scene(`__bh.preset(${JSON.stringify(s.preset)}); Object.assign(__bh.settings, ${JSON.stringify(s.set ?? {})})`);
      const hold = Math.max(2, Math.round(s.hold * K * D.fps) / D.fps);
      console.log(`  ▶ ${i + 1}/${SCENES.length} · ${s.label} · ${hold.toFixed(2)} s`);
      const f0 = (await app.js<{ frames: number }>(`__bh.film.state()`)).frames;
      await D.play({ kind: "free", label: s.label, hold, preroll: 0, every: s.every });
      await D.roll(hold, async (t) => {
        if (Math.round(t * D.fps) % D.fps !== 0) return;
        const c = await app.js<number[]>(`(() => { const c = document.querySelector("#view"); return [c.width, c.height]; })()`);
        checks.push({ t, canvas: c, scene: s.label });
        console.log(`  t ${t.toFixed(0)} s · ${s.label}`);
      });
      const f1 = (await app.js<{ frames: number }>(`__bh.film.state()`)).frames;
      shot.push({ label: s.label, frames: f1 - f0 });
      // (its middle frame kept)
      const k = Math.max(1, Math.round((f0 + f1) / 2));
      writeFileSync(join(DIR, `scene-${i + 1}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
    }
    await app.stepDone(`${shot.length} scènes`);

    await app.step("le film encodé");
    const n = (await app.js<{ frames: number }>(`__bh.film.state()`)).frames;
    const film = await D.stop();
    console.log(`  film: ${film}`);
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8")) as { frames: number; render: { drift: unknown[] } };
    writeFileSync(join(DIR, "scenes.json"), `${JSON.stringify(shot, null, 1)}\n`);
    expect(shot.every((s) => s.frames > 0)).toBe(true);
    expect(cuts.frames).toBe(n);
    expect(cuts.render.drift).toEqual([]);
    expect(film).toBeTruthy();
    await app.stepDone(`${cuts.frames} images`);
  }, 7_200_000);
});
