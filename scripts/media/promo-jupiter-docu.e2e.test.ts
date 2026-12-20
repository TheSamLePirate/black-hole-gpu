import { afterAll, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// tool-media · « This is Jupiter » — 12-shot, 4-chapter AAA documentary (84 s raw, ~86 s mounted with
// `scripts/media/this-is-earth-montage.ts --film this-is-jupiter`):
//   I.   La géante et ses lunes    — io, europa, orbite
//   II.  Les grandes tempêtes      — tache, supercellules, cisaillement, abime
//   III. La déferlante de 155 km   — echelle, deferlante, crete
//   IV.  Aux confins des pôles     — pole, aurores
// PROMO_JUP_DOC=io,europa,... selects a subset; PROMO_JUP_PREVIEW=1 captures 3 key frames per shot (~60 s)
// to verify framing, lighting and exposure before the 1080p24 HDR10 final render.
const PREVIEW = process.env.PROMO_JUP_PREVIEW === "1";
const LIMIT = promoTimeout(10_800_000);
const T0 = 109.6;
const SPM = 492.5490947;
const DAY = 86400 / SPM;
const TURN = (9.925 * 3600) / SPM;
const T_PM = T0 + 49.7 + 0.16 * TURN;
const T_AURORA = (Date.UTC(2026, 11, 21, 10, 1, 52) - Date.UTC(2067, 0, 1)) / 1000 / SPM;

interface ShotSpec {
  name: string;
  label: string;
  hold: number;
  body: "io" | "europa" | "jupiter";
  time: number;
  warp: number;
  exposure: number;
  bloom: number;
  aurora?: number;
  /** Moon surface glides auto-place on the sunlit limb where Jupiter hovers ~11-15° over the horizon. */
  moonLook?: {
    /** Target elevation of Jupiter's center above the moon's local horizon [°]. */
    jupiterEl: number;
    lat: [number, number];
    lonDrift: [number, number];
    altOverRelief: [number, number];
    pitchOffset: [number, number];
    yawOffset: [number, number];
    fov: [number, number];
    roll: [number, number];
  };
  keys?: PathKey[];
}

const SHOTS: ShotSpec[] = [
  // ── CHAPITRE I : LA GÉANTE ET SES LUNES ──
  {
    name: "io",
    label: "Io — Jupiter domine le ciel sulfureux",
    hold: 9.0,
    body: "io",
    time: T0 + 0.93 * DAY,
    warp: 120,
    exposure: 0.4,
    bloom: 0.045,
    moonLook: {
      jupiterEl: 11.5,
      lat: [6.0, 7.6],
      lonDrift: [-1.4, 1.4],
      altOverRelief: [3_500, 8_500],
      pitchOffset: [-3.8, -3.2],
      yawOffset: [-2.5, 2.5],
      fov: [38, 29],
      roll: [-2.5, 2],
    },
  },
  {
    name: "europa",
    label: "Europe — Sous la banquise fracturée",
    hold: 6.0,
    body: "europa",
    time: T0 + 0.54 * DAY,
    warp: 120,
    exposure: 0.4,
    bloom: 0.045,
    moonLook: {
      jupiterEl: 9.0,
      lat: [-5.5, -4.0],
      lonDrift: [1.2, -1.2],
      altOverRelief: [2_200, 6_000],
      pitchOffset: [-3.8, -3.0],
      yawOffset: [2.5, -2.0],
      fov: [32, 24],
      roll: [2.5, -2],
    },
  },
  {
    name: "orbite",
    label: "Jupiter — L'échelle planétaire",
    hold: 7.0,
    body: "jupiter",
    time: T_PM,
    warp: 1,
    exposure: -0.75,
    bloom: 0.045,
    keys: [
      { u: 0, at: { lat: -12.0, lon: 92.0, h: 46_000_000 }, look: { lat: -18.5, lon: 124.0, h: 0 }, fov: 44, roll: -6 },
      { u: 0.5, at: { lat: -15.8, lon: 106.0, h: 17_500_000 }, look: { lat: -19.2, lon: 126.0, h: 0 }, fov: 40, roll: -1 },
      { u: 1, at: { lat: -18.4, lon: 118.0, h: 5_200_000 }, look: { lat: -19.8, lon: 127.0, h: 0 }, fov: 36, roll: 3 },
    ],
  },

  // ── CHAPITRE II : LES GRANDES TEMPÊTES ──
  {
    name: "tache",
    label: "Grande Tache Rouge — Collier spiralé",
    hold: 6.5,
    body: "jupiter",
    time: T_PM,
    warp: 1.5,
    exposure: -0.75,
    bloom: 0.045,
    keys: [
      { u: 0, at: { lat: -18.8, lon: 127.4, h: 72_000 }, look: { lat: -22.5, lon: 124.2, h: 12_000 }, fov: 62, roll: -4 },
      { u: 0.5, at: { lat: -19.5, lon: 126.3, h: 61_000 }, look: { lat: -22.6, lon: 124.5, h: 10_000 }, fov: 58, roll: 0 },
      { u: 1, at: { lat: -20.2, lon: 125.1, h: 52_000 }, look: { lat: -22.8, lon: 124.8, h: 8_000 }, fov: 54, roll: 4 },
    ],
  },
  {
    name: "supercellules",
    label: "Zone Équatoriale — Supercellules de 30 km",
    hold: 6.0,
    body: "jupiter",
    time: T_PM,
    warp: 2.0,
    exposure: -0.75,
    bloom: 0.045,
    keys: [
      { u: 0, at: { lat: -4.0, lon: 113.0, h: 58_000 }, look: { lat: -7.5, lon: 119.5, h: 20_000 }, fov: 62, roll: 5 },
      { u: 0.5, at: { lat: -5.2, lon: 114.6, h: 51_000 }, look: { lat: -8.3, lon: 120.5, h: 18_000 }, fov: 58, roll: 1 },
      { u: 1, at: { lat: -6.6, lon: 116.4, h: 46_000 }, look: { lat: -9.4, lon: 121.6, h: 16_000 }, fov: 54, roll: -4 },
    ],
  },
  {
    name: "cisaillement",
    label: "Ceinture Équatoriale Sud — Courants-jets à 540 km/h",
    hold: 6.0,
    body: "jupiter",
    time: T_PM,
    warp: 2.0,
    exposure: -0.75,
    bloom: 0.045,
    keys: [
      { u: 0, at: { lat: -13.1, lon: 125.6, h: 44_000 }, look: { lat: -15.0, lon: 130.6, h: 14_000 }, fov: 62, roll: -4 },
      { u: 0.5, at: { lat: -13.5, lon: 126.4, h: 38_000 }, look: { lat: -15.2, lon: 131.0, h: 12_000 }, fov: 58, roll: 0 },
      { u: 1, at: { lat: -14.0, lon: 127.4, h: 34_000 }, look: { lat: -15.6, lon: 131.6, h: 10_000 }, fov: 54, roll: 4 },
    ],
  },
  {
    name: "abime",
    label: "Sous les nuages d'ammoniac — Couches profondes",
    hold: 6.5,
    body: "jupiter",
    time: T_PM,
    warp: 1.5,
    exposure: -0.75,
    bloom: 0.045,
    keys: [
      { u: 0, at: { lat: -12.45, lon: 126.25, h: 6_200 }, look: { lat: -13.0, lon: 130.0, h: -6_000 }, fov: 64, roll: 3 },
      { u: 0.5, at: { lat: -12.6, lon: 126.62, h: 4_400 }, look: { lat: -13.12, lon: 130.3, h: -7_000 }, fov: 60, roll: 0 },
      { u: 1, at: { lat: -12.72, lon: 127.0, h: 3_500 }, look: { lat: -13.22, lon: 130.6, h: -7_500 }, fov: 56, roll: -3 },
    ],
  },

  // ── CHAPITRE III : LA DÉFERLANTE DE 155 KM ──
  {
    name: "echelle",
    label: "La Vallée d'Ammoniac — Un mur de 155 km devant l'espace",
    hold: 7.5,
    body: "jupiter",
    time: T0,
    warp: 2.5,
    exposure: -0.12,
    bloom: 0.038,
    keys: [
      { u: 0, at: { lat: 0.24, lon: 77.84, h: 58_000 }, heading: 124, pitch: -8, fov: 60, roll: -4 },
      { u: 0.48, at: { lat: 0.165, lon: 77.875, h: 78_000 }, heading: 117, pitch: 4, fov: 49, roll: 1 },
      { u: 1, at: { lat: 0.126, lon: 77.905, h: 92_000 }, heading: 112, pitch: 11, fov: 41, roll: 0 },
    ],
  },
  {
    name: "deferlante",
    label: "La Déferlante — Convection turbulente et contreforts",
    hold: 7.5,
    body: "jupiter",
    time: T0,
    warp: 2.5,
    exposure: -0.12,
    bloom: 0.038,
    keys: [
      { u: 0, at: { lat: 0.136, lon: 77.882, h: 82_000 }, heading: 120, pitch: 8, fov: 46, roll: 6 },
      { u: 0.5, at: { lat: 0.13, lon: 77.91, h: 88_000 }, heading: 111, pitch: 10, fov: 43, roll: 2 },
      { u: 1, at: { lat: 0.122, lon: 77.94, h: 80_000 }, heading: 102, pitch: 7, fov: 46, roll: -4 },
    ],
  },
  {
    name: "crete",
    label: "La Crête des Sommets — Panaches au-dessus du gouffre",
    hold: 7.5,
    body: "jupiter",
    time: T0,
    warp: 2.5,
    exposure: -0.12,
    bloom: 0.038,
    keys: [
      { u: 0, at: { lat: 0.114, lon: 33.88, h: 84_000 }, heading: 95, pitch: 10, fov: 52, roll: -5 },
      { u: 0.5, at: { lat: 0.106, lon: 33.905, h: 112_000 }, heading: 103, pitch: 1, fov: 48, roll: 1 },
      { u: 1, at: { lat: 0.098, lon: 33.932, h: 140_000 }, heading: 114, pitch: -9, fov: 56, roll: 5 },
    ],
  },

  // ── CHAPITRE IV : AUX CONFINS DES PÔLES ──
  {
    name: "pole",
    label: "Cyclone Polaire Nord — Tourbillons au crépuscule",
    hold: 6.5,
    body: "jupiter",
    time: T_PM,
    warp: 2.0,
    exposure: -0.75,
    bloom: 0.045,
    keys: [
      { u: 0, at: { lat: 88.62, lon: 18.0, h: 64_000 }, look: { lat: 89.4, lon: 120.0, h: 0 }, fov: 64, roll: 4 },
      { u: 0.5, at: { lat: 88.58, lon: 28.0, h: 58_000 }, look: { lat: 89.4, lon: 120.0, h: 0 }, fov: 59, roll: 0 },
      { u: 1, at: { lat: 88.54, lon: 38.0, h: 52_000 }, look: { lat: 89.4, lon: 120.0, h: 0 }, fov: 54, roll: -3 },
    ],
  },
  {
    name: "aurores",
    label: "Aurores Polaires — La magnétosphère géante",
    hold: 8.0,
    body: "jupiter",
    time: T_AURORA,
    warp: 60,
    exposure: 0,
    bloom: 0.075,
    aurora: 8,
    keys: [
      { u: 0, at: { lat: 46.5, lon: -172.0, h: 7_200_000 }, heading: 7, pitch: -21, fov: 66, roll: -3 },
      { u: 0.5, at: { lat: 44.5, lon: -165.0, h: 8_800_000 }, heading: 0, pitch: -22, fov: 62, roll: 0 },
      { u: 1, at: { lat: 42.5, lon: -157.0, h: 11_200_000 }, heading: -8, pitch: -23, fov: 58, roll: 3 },
    ],
  },
];

const selectedNames = process.env.PROMO_JUP_DOC?.split(",").filter(Boolean) ?? SHOTS.map((s) => s.name);
const PARTS = selectedNames.map((n) => {
  const s = SHOTS.find((x) => x.name === n);
  if (!s) throw Error(`Unknown shot "${n}". Valid: ${SHOTS.map((x) => x.name).join(", ")}`);
  return s;
});

const R = promoRender();
if (R.fps === "game") throw Error("This is Jupiter requires a fixed frame rate.");
const DIR = promoDir(PREVIEW ? "jupiter-docu-preview" : `jupiter-docu${process.env.PROMO_JUP_DOC ? `-${selectedNames.join("-")}` : ""}`);
mkdirSync(DIR, { recursive: true });

afterAll(stopServer);

/** Build a smooth 3-key PathKey[] gliding over the sunlit limb of Io or Europa with Jupiter hovering right over the horizon. */
async function buildMoonKeys(app: App, s: ShotSpec): Promise<PathKey[]> {
  const m = s.moonLook!;
  const keys = await app.js<PathKey[]>(`(() => {
    const body = ${JSON.stringify(s.body)};
    const t = ${s.time};
    const jPos = __bh.sys.bodyState("jupiter", t).pos;
    const sPos = __bh.sys.bodyState("sun", t).pos;
    const jFix = __bh.sys.bodyFixed(body, jPos, t);
    const sFix = __bh.sys.bodyFixed(body, sPos, t);
    const jLen = Math.hypot(jFix[0], jFix[1], jFix[2]) || 1;
    const sLen = Math.hypot(sFix[0], sFix[1], sFix[2]) || 1;
    const jU = [jFix[0] / jLen, jFix[1] / jLen, jFix[2] / jLen];
    const sU = [sFix[0] / sLen, sFix[1] / sLen, sFix[2] / sLen];
    const jLon = (Math.atan2(jU[1], jU[0]) * 180) / Math.PI;
    const sLon = (Math.atan2(sU[1], sU[0]) * 180) / Math.PI;
    // Choose the limb ~ (90 - jupiterEl) deg from sub-Jovian longitude that faces the Sun for golden relief shadows
    const offset = 90 - ${m.jupiterEl};
    const candA = jLon + offset;
    const candB = jLon - offset;
    const ang = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
    const baseLon = ang(candA, sLon) <= ang(candB, sLon) ? candA : candB;
    const out = [];
    for (const u of [0, 0.5, 1]) {
      const lat = ${m.lat[0]} + (${m.lat[1]} - ${m.lat[0]}) * u;
      const lon = baseLon + ${m.lonDrift[0]} + (${m.lonDrift[1]} - ${m.lonDrift[0]}) * u;
      const rel = __bh.relief(body, lat, lon);
      const baseH = Number.isFinite(rel) ? Math.max(0, rel) : 0;
      const h = baseH + ${m.altOverRelief[0]} + (${m.altOverRelief[1]} - ${m.altOverRelief[0]}) * u;
      const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
      const cl = Math.cos(la), sl = Math.sin(la), co = Math.cos(lo), so = Math.sin(lo);
      const up = [cl * co, cl * so, sl];
      const east = [-so, co, 0];
      const north = [-sl * co, -sl * so, cl];
      const dE = jU[0] * east[0] + jU[1] * east[1] + jU[2] * east[2];
      const dN = jU[0] * north[0] + jU[1] * north[1] + jU[2] * north[2];
      const dU = jU[0] * up[0] + jU[1] * up[1] + jU[2] * up[2];
      const hdg = ((Math.atan2(dE, dN) * 180) / Math.PI) + ${m.yawOffset[0]} + (${m.yawOffset[1]} - ${m.yawOffset[0]}) * u;
      const pit = ((Math.asin(Math.max(-1, Math.min(1, dU))) * 180) / Math.PI) + ${m.pitchOffset[0]} + (${m.pitchOffset[1]} - ${m.pitchOffset[0]}) * u;
      const fov = ${m.fov[0]} + (${m.fov[1]} - ${m.fov[0]}) * u;
      const roll = ${m.roll[0]} + (${m.roll[1]} - ${m.roll[0]}) * u;
      out.push({ u, at: { lat, lon, h }, heading: hdg, pitch: pit, fov, roll });
    }
    return out;
  })()`);
  return keys;
}

test.skipIf(!E2E)(
  PREVIEW ? "This is Jupiter — 36-frame documentary preview" : `This is Jupiter — ${PARTS.length}-shot AAA documentary`,
  async () => {
    const app = await App.boot({
      width: PREVIEW ? 960 : R.width,
      height: PREVIEW ? 540 : R.height,
      hash: `scene=${encodeURIComponent("Jupiter: from orbit")}`,
    });
    try {
      await app.scenario(`This is Jupiter · ${PARTS.length} plans (${promoLabel(R)}) · ${selectedNames.join(",")}`);
      await app.js(`(() => {
        __bh.presets.zzJupDoc = { ...__bh.presets["Jupiter: from orbit"], ship: false, animate: true, time: ${T_PM} };
        __bh.game.preset("zzJupDoc");
        Object.assign(__bh.settings, {
          ship: false,
          animate: true,
          dynamicResolution: false,
          showFps: false,
          dof: false,
          motionBlur: 0,
          exposure: -0.75,
          bloom: 0.045,
          aurora: 0,
          auroraLive: false,
        });
        __bh.freeze(true);
        document.body.classList.add("hide-ui", "film-clean");
        return 1;
      })()`);
      await app.settled();

      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });

      const settleFrames = async (count: number) => {
        if (PREVIEW) {
          const base = await app.js<number>("__bh.renderer.completedFrames");
          await app.waitFor(`__bh.renderer.completedFrames >= ${base + count}`, 30_000);
        } else {
          for (let n = 0; n < count; n++) {
            const { before } = await app.js<{ before: number }>(`__bh.film.frame({ take: false, dt: 1 / ${R.fps} })`);
            await app.waitFor(`__bh.renderer.completedFrames > ${before}`, 30_000);
          }
        }
      };

      const setupShot = async (s: ShotSpec) => {
        const aurora = s.aurora ?? 0;
        await app.js(`(() => {
          __bh.game.warp(1);
          __bh.setTime(${s.time});
          __bh.freeze(true);
          Object.assign(__bh.settings, {
            ship: false,
            animate: true,
            dynamicResolution: false,
            dof: false,
            motionBlur: 0,
            exposure: ${s.exposure},
            bloom: ${s.bloom},
            aurora: ${aurora},
            auroraLive: false,
            camBlend: "cut",
          });
          __bh.step(0);
          __bh.refresh();
          return 1;
        })()`);
        const keys = s.moonLook ? await buildMoonKeys(app, s) : s.keys!;
        if (s.moonLook) console.log(`  [${s.name}] moon keys:`, JSON.stringify(keys));
        await D.play({ kind: "path", body: s.body, keys, ease: true, hold: s.hold, label: s.label });
        await D.tick();
        // In recordPromo mode the loop only draws on demand: kick one frame so renderer updates featureKey & starts any needed compile.
        if (aurora > 0) {
          await settleFrames(1);
          await app.waitFor(`(__bh.renderer.featureKey & 16384) === 16384`, 90_000);
        }
        // Wait for any kernel compile (e.g. aurora variant or moon surface kernel) before rolling
        for (let k = 0; k < 60 && (await app.js<number>(`__bh.renderer.compilesPending`)) > 0; k++) {
          if (k % 6 === 0) console.log(`  [${s.name}] compiling ${k * 5} s: ${JSON.stringify(await app.js(`__bh.renderer.compilingNow`))}`);
          await Bun.sleep(5_000);
        }
        await app.waitFor(`__bh.renderer.compilesPending === 0`, 60_000);
        // Settle auto-exposure & temporal history cleanly on the opening pose of the shot
        await settleFrames(aurora > 0 ? 28 : 14);
        await app.js(`(__bh.game.warp(${s.warp}), true)`);
        return keys;
      };

      if (PREVIEW) {
        const previewShots: { name: string; files: string[] }[] = [];
        for (const [idx, s] of PARTS.entries()) {
          const keys = await setupShot(s);
          const files: string[] = [];
          for (const [ki, u] of [0, 0.5, 1].entries()) {
            await D.play({ kind: "path", body: s.body, keys: [keys[ki]!], ease: false, hold: 1, label: `${s.name}-k${ki}` });
            await D.tick();
            await settleFrames(ki === 0 ? 6 : 10);
            const fname = `${String(idx + 1).padStart(2, "0")}-${s.name}-${ki}.png`;
            await app.shot(join(DIR, fname));
            files.push(fname);
            const ev = await app.js<number>(`+(__bh.renderer.autoEVDrawn ?? 0).toFixed(2)`);
            console.log(`  preview ${fname} (u=${u}, autoEV=${ev})`);
          }
          previewShots.push({ name: s.name, files });
        }
        writeFileSync(join(DIR, "preview.json"), `${JSON.stringify({ shots: previewShots }, null, 2)}\n`);
        expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
        return;
      }

      await D.recordPromo({ ...R, audio: false, shutter: 0 });
      const sheet: { name: string; frames: number[] }[] = [];
      let done = 0;

      for (const s of PARTS) {
        await setupShot(s);
        const first = Math.round(done * D.fps) + 1;
        await D.roll(s.hold);
        done += s.hold;
        const last = Math.round(done * D.fps);
        sheet.push({ name: s.name, frames: [first, Math.round((first + last) / 2), last] });
        console.log(`  ✔ ${s.name}: frames ${first}..${last} (${s.hold} s)`);
      }

      await app.js(`(__bh.game.warp(1), true)`);
      const gpuErrors = await app.js<number>("__bh.renderer.gpuErrors");
      writeFileSync(join(DIR, "shots.json"), `${JSON.stringify({ shots: sheet, fps: D.fps }, null, 1)}\n`);
      for (const { name, frames } of sheet) {
        for (const [j, f] of frames.entries()) {
          writeFileSync(join(DIR, `${name}-${j}.png`), readFileSync(join(DIR, "frames", `${String(f).padStart(5, "0")}.png`)));
        }
      }

      const film = await D.stop();
      console.log(`  film: ${film}`);
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8")) as {
        frames: number;
        render: { drift: unknown[] };
        compiles?: { pending?: number };
      };
      const expectedFrames = Math.round(PARTS.reduce((a, b) => a + b.hold, 0) * D.fps);
      expect(cuts.frames).toBe(expectedFrames);
      expect(cuts.render.drift).toEqual([]);
      expect(gpuErrors).toBe(0);
      expect(cuts.compiles?.pending ?? 0).toBe(0);
      expect(film).toBeTruthy();
    } finally {
      app.close();
    }
  },
  LIMIT,
);
