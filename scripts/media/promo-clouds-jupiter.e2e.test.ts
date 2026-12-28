import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// Promo film: Jupiter Cloud Lab AAA — three epic cinematic moving-camera shots showcasing giant planet volumetric clouds:
//   1. Sweeping fly-by past a colossal South Equatorial Belt (SEB) supercell tower & sheared ochre bands (16 -> 11 km)
//   2. Deep sub-NH3 canyon glide over billowing amber NH4SH cloud sea (5 -> 2 km over 1 bar)
//   3. Twilight flight over the North Polar Cyclone concentric spiral eyewall (32 -> 22 km, seamless horizon)
// Classification: tool-media. Default 18 s (6 s per shot); PROMO_S scales proportionally.
// Duration: ~4 min at 720p24 (PROMO_S=12).
// Done when: all 3 shots encoded at requested frame count, 0 render drift, 0 failed kernels, MP4 written.

const T0 = 109.6;
const SPM = 492.5490947;
const TURN = (9.925 * 3600) / SPM;
const T_PM = T0 + 49.7 + 0.16 * TURN;

interface JupiterShot {
  id: string;
  name: string;
  seconds: number;
  keys: PathKey[];
}

const SHOTS: JupiterShot[] = [
  {
    id: "01-seb-supercell-flyby",
    name: "Supercellule géante & bandes cisaillées · SEB",
    seconds: 6,
    // Slow epic spacecraft glide (~75 km in 6 s ≈ 0.06 deg on Jupiter — monumental parallax, zero fast-forward)
    keys: [
      { u: 0, at: { lat: -13.48, lon: 126.36, h: 14.8e3 }, look: { lat: -15.2, lon: 131.0, h: 12.0e3 }, fov: 65 },
      { u: 0.5, at: { lat: -13.5, lon: 126.4, h: 14.0e3 }, look: { lat: -15.22, lon: 131.05, h: 11.6e3 }, fov: 66 },
      { u: 1, at: { lat: -13.53, lon: 126.44, h: 13.2e3 }, look: { lat: -15.25, lon: 131.1, h: 11.2e3 }, fov: 68 },
    ],
  },
  {
    id: "02-deep-canyon-glide",
    name: "Canyon profond sous NH₃ · mer ambrée NH₄SH",
    seconds: 6,
    // Slow atmospheric drift (~60 km in 6 s) beneath towering convective columns & glowing amber NH4SH sea
    keys: [
      { u: 0, at: { lat: -12.48, lon: 126.37, h: 4.2e3 }, look: { lat: -13.0, lon: 130.0, h: 800 }, fov: 68 },
      { u: 0.5, at: { lat: -12.5, lon: 126.4, h: 3.4e3 }, look: { lat: -13.02, lon: 130.05, h: 600 }, fov: 69 },
      { u: 1, at: { lat: -12.52, lon: 126.43, h: 2.6e3 }, look: { lat: -13.04, lon: 130.1, h: 400 }, fov: 70 },
    ],
  },
  {
    id: "03-north-polar-cyclone",
    name: "Cyclone polaire Nord · remparts spiraux au crépuscule",
    seconds: 6,
    // Slow majestic polar sweep (~70 km in 6 s) over concentric spiral ridges under starry twilight sky
    keys: [
      { u: 0, at: { lat: 88.58, lon: 23.0, h: 30e3 }, look: { lat: 89.4, lon: 120.0, h: 16e3 }, fov: 63 },
      { u: 0.5, at: { lat: 88.6, lon: 25.0, h: 28e3 }, look: { lat: 89.42, lon: 122.0, h: 15.5e3 }, fov: 64 },
      { u: 1, at: { lat: 88.62, lon: 27.0, h: 26e3 }, look: { lat: 89.44, lon: 124.0, h: 15e3 }, fov: 66 },
    ],
  },
];

const NATURAL_S = SHOTS.reduce((s, p) => s + p.seconds, 0);
const SECONDS = Number(process.env.PROMO_S ?? NATURAL_S);
const R = promoRender();
const DIR = promoDir("clouds-jupiter");
const LIMIT = promoTimeout(3_600_000);

describe.skipIf(!E2E)("promo clouds jupiter — Cloud Lab AAA cinématique", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(DIR, { recursive: true });
    app = await App.boot({ width: R.width, height: R.height, hash: `scene=${encodeURIComponent("Jupiter: from orbit")}` });
    await app.settled(60_000);
  }, 300_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  test(
    `${SECONDS} s · nuages volumétriques Jupiter (Cloud Lab AAA)`,
    async () => {
      await app.scenario(`Vidéo promo · Nuages Jupiter Cloud Lab AAA · ${SECONDS} s · ${promoLabel(R)}`);
      app.steps(["préparation", ...SHOTS.map((p) => p.name), "encodage MP4"]);
      await app.step("préparation");
      await app.js(`(() => {
        __bh.presets.zzjp = {
          ...__bh.presets["Jupiter: from orbit"],
          time: ${T_PM},
          target: "jupiter",
          ship: false,
          fov: 64,
        };
        __bh.game.preset("zzjp");
        Object.assign(__bh.settings, {
          traffic: false, ship: false, dof: false, motionBlur: 0,
          autoExposure: true, exposure: 0, bloom: 0.06,
        });
        __bh.renderer.debugSkipShip = true;
        __bh.freeze(true);
        __bh.refresh();
        return 1;
      })()`);
      await app.settled(60_000);
      await app.stepDone("caméra libre sur Jupiter prête");

      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R, shutter: 0, prerollS: 0 });
      const totalFrames = Math.round(SECONDS * D.fps);
      let doneFrames = 0;
      let weight = 0;

      for (const [i, p] of SHOTS.entries()) {
        const fromFrame = doneFrames;
        weight += p.seconds;
        const toFrame = Math.round((weight / NATURAL_S) * totalFrames);
        const hold = (toFrame - fromFrame) / D.fps;
        if (!(hold > 0)) continue;
        await app.scenario(`promo-clouds-jupiter · ${i + 1}/${SHOTS.length} · ${p.name}`);
        await app.step(p.name);
        await D.compiled();
        await D.play({ kind: "path", body: "jupiter", label: p.name, hold, keys: p.keys });
        await D.roll(hold);
        doneFrames = toFrame;
        await app.stepDone(`${p.id} (${toFrame - fromFrame} images)`);
      }

      const n = D.filmed;
      for (const f of [0.15, 0.5, 0.85]) {
        const k = Math.max(1, Math.min(n, Math.round(f * n)));
        writeFileSync(join(DIR, `still-${f}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
      }

      await app.step("encodage MP4");
      const film = await D.stop();
      console.log(`  film: ${film}`);
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8")) as {
        frames: number;
        render: { drift: unknown[] };
      };
      expect(cuts.frames).toBe(n);
      expect(cuts.render.drift).toEqual([]);
      const kernels = promoKernels(cuts as unknown as Parameters<typeof promoKernels>[0]);
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      await app.stepDone(film);
    },
    LIMIT,
  );
});
