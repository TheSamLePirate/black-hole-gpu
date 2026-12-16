import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { FILM_CLEAN_JS } from "../lib/director";
import { ENVS, placeEnv } from "../lib/environments";
import { blurred, flicker, flip, fromPixels, type Img, noisy, psnr, sharpness, shifted, ssim } from "../lib/image-quality";
import { readPng } from "../lib/png";

// probe-perf — RM3, the quality probes (PLAN-REGLAGES-MACHINES, Sam's D2 and D24, 16 Dec 2026): in each environment, the game as the
// player has it (Game's automatic mode, the machine's profile), its image measured against a reference — the same view converged: the
// canvas at its full ratio, no dynamic resolution, no TAAU; traced, refined to QP_SPP samples; in raster (which never refines a held
// view), every pixel shaded at scale 1, its history converged over 120 frames — with the four
// measures of the plan:
//   1. perceptive fidelity: FLIP (tests/e2e/lib/image-quality.ts — equal to NVIDIA's reference implementation to 4 decimals) and SSIM
//      of the still image (after the history converged) against the reference; PSNR kept;
//   2. sharpness in motion: the last frame of a slow pan — its first instant at that pose — against the reference at the same pose
//      (FLIP, SSIM, the Laplacian's energy ratio);
//   3. stability in time: the flicker, camera still (12 frames), then in a slow pan (12 frames, each pair aligned by its best shift);
//   4. completeness: read in the engine's state (tiles pending, kernels compiling or stood in, the sky waiting, the scenery), not in the
//      pixels.
// The simulation frozen the while (the same pose for the image and its reference); the page's panels and the HUD hidden (the film's
// clean frame). Rule 3's witnesses, in each environment: A/A — a second still, 10 frames later, against the first: the floor of the
// probe's noise —, and positive — the reference with a noise (2 %) and one frame late (shifted by the pan's own step): each must read
// over the A/A floor; a blur (σ 2 px) written beside, not required (under the floor at the sea's clouds). Env: ENVS (orbit,sea,night — D24's three), QP_MACHINE (label), QP_OUT
// (docs/progress/reglages-machines/qualite), DATA_MAX_S (120), REF_MAX_S (180), QP_SPP (32). Output: <QP_OUT>/<machine>-<day>.json and the
// images in remote-results/quality-probes/<machine>/. Duration: ~3 min an environment. Night over Paris is IGN's: one IGN e2e at a time.
// What it learns: passing, each environment's image measured and its witnesses seen; failing, which witness was not seen (the probe
// is blind there) or a GPU error.

const DATA_MAX_S = Number(process.env.DATA_MAX_S ?? 120);
const REF_MAX_S = Number(process.env.REF_MAX_S ?? 180);
// (the reference's samples: 64 took more than 90 s on the orbit at the full ratio here — 32, its samples reached written)
const SPP = Number(process.env.QP_SPP ?? 32);
// (the machine named by its recognised class — m1max, kerr-mini —, as RM12's films; its host's name stays out of the files)
let MACHINE = process.env.QP_MACHINE ?? "";
const OUT = process.env.QP_OUT ?? "docs/progress/reglages-machines/qualite";
let SHOTS = "";
const picked = (process.env.ENVS ?? "orbit,sea,night").split(",");
const list = ENVS.filter((e) => picked.includes(e.id));
/** the pan's step a frame [°] and its frames */
const PAN_DEG = 0.4;
const PAN_FRAMES = 12;

/** (page JS) the engine's completeness: what is still on its way */
const COMPLETENESS = `(() => {
  const r = __bh.renderer, c = r.frameCompleteness(), missing = [];
  if (c.compiling.length) missing.push("compiling " + c.compiling.join(", "));
  if (c.standIns.length) missing.push("stand-ins " + c.standIns.join(", "));
  if (r.skyWaiting) missing.push("the sky waiting");
  const tiles = r.earthTiles?.pending ?? 0; if (tiles > 0) missing.push(tiles + " tiles pending");
  const sc = r.earthScenery?.stats?.(); const scPending = sc ? Number(!!sc.pending) + Number(!!sc.quick) : 0;
  if (sc?.pending) missing.push("the scenery refreshing"); if (sc?.quick) missing.push("the scenery's quick first scene");
  return { complete: missing.length === 0, missing, tiles, scenery: scPending };
})()`;

/** (page JS) one new image drawn: the renderer's next completed frame (120 animation frames at most) */
const NEXT = `(async () => { const r = __bh.renderer, last = r.lastDoneAt; let k = 0;
  while (r.lastDoneAt === last && k++ < 120) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); } return k; })()`;

/** (page JS) the view turned by d degrees: the head in a cockpit (the free look), else the view's yaw */
const TURN = (d: number) => `(() => { const c = __bh.camera, s = __bh.settings;
  if (c.piloting && !c.spectating) c.setLook(s.shipLookYaw + ${d}, s.shipLookPitch); else { const v = c.viewSettings(); v.yaw = (v.yaw + ${d}) % 360; }
  __bh.touch(); return 1; })()`;

interface Measure {
  flip: number;
  ssim: number;
  psnr: number;
  /** the Laplacian's energy over the reference's */
  sharp: number;
}
interface Row {
  id: string;
  missing: string[];
  env: string | null;
  profile: unknown;
  completeness: { complete: boolean; missing: string[]; tiles: number; scenery: number };
  converged: boolean;
  /** the reference's samples reached and its seconds */
  ref: { samples: number; seconds: number };
  still: Measure;
  moving: Measure;
  flickerStill: { mean: number; p99: number };
  flickerPan: { mean: number; p99: number; stepPx: number };
  witnesses: { aa: number; blur: number; noise: number; late: number; seen: boolean; blurSeen: boolean };
  gpuErrors: number;
}

const measure = (ref: Img, a: Img): Measure => ({
  flip: +flip(ref, a).mean.toFixed(4),
  ssim: +ssim(ref, a).toFixed(4),
  psnr: +psnr(ref, a).toFixed(2),
  sharp: +(sharpness(a) / Math.max(1e-12, sharpness(ref))).toFixed(3),
});

describe.skipIf(!E2E)("RM3 — the quality probes: the image as the player has it against its converged reference", () => {
  let app: App;
  const rows: Row[] = [];
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.renderer.firstFrameDoneAt > 0 && !!__bh.machine().fingerprint", 120_000);
    MACHINE ||= (await app.js<string | null>("__bh.machine().class?.id ?? null")) ?? "unknown";
    SHOTS = `remote-results/quality-probes/${MACHINE}`;
    mkdirSync(SHOTS, { recursive: true });
    await app.js(
      `(Object.assign(__bh.settings, { quality: "game", dynamicResolution: true, realtimeSubsampling: "auto", realtimeBudget: 16, fpsCap: 0 }), __bh.touch(), true)`,
    );
  }, 300_000);
  afterAll(() => {
    if (rows.length) {
      const day = new Date().toISOString().slice(0, 10);
      const commit = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"]).stdout.toString().trim() || (process.env.KERR_COMMIT ?? "");
      writeFileSync(
        `${OUT}/${MACHINE}-${day}.json`,
        JSON.stringify({ machine: MACHINE, commit, at: new Date().toISOString(), envs: rows }, null, 1),
      );
    }
    app?.close();
    stopServer();
  });

  for (const e of list)
    test(`${e.id}: ${e.label}`, async () => {
      const { missing } = await placeEnv(app, e, DATA_MAX_S);
      // (the environment taken and the governors settled from the load)
      await Bun.sleep(4000);
      const env = await app.js<string | null>("__bh.env().id");
      const profile = await app.js<unknown>("__bh.machine().profile?.settings ?? null");
      const completeness = await app.js<Row["completeness"]>(COMPLETENESS);
      // (frozen: the image and its reference at one pose — the clock held too: the sky's clouds run on it, RM12's sea moved between
      // two stills —; the clean frame)
      const animate = await app.js<boolean>("__bh.settings.animate");
      await app.js(
        `(() => { __bh.freeze(true); __bh.settings.animate = false; ${FILM_CLEAN_JS}; document.body.classList.add("hide-ui", "film-clean"); const o = document.getElementById("overlay"); if (o) o.style.visibility = "hidden"; return 1; })()`,
      );
      const shot = async (name: string): Promise<Img> => {
        const f = `${SHOTS}/${e.id}-${name}.png`;
        await app.shot(f);
        return fromPixels(readPng(new Uint8Array(readFileSync(f))));
      };
      // (a pan out and back first, thrown away: the first one did not come back to the same pose as the later ones — in RM4's pairs
      // the orbit's first take sat 8 px off the others —: the still and the reference then at one pose)
      for (let i = 0; i < 2 * PAN_FRAMES; i++) {
        await app.js(TURN(i < PAN_FRAMES ? PAN_DEG : -PAN_DEG));
        await app.js(NEXT);
      }
      // (3. the flicker, camera still: 12 frames, each a new image)
      for (let i = 0; i < 30; i++) await app.js(NEXT);
      const stillRun: Img[] = [];
      for (let i = 0; i < 12; i++) {
        await app.js(NEXT);
        stillRun.push(await shot(`flicker-${i}`));
      }
      const fs = flicker(stillRun);
      // (the still: the realtime image at a held pose — each frame drawn anew, as in flight — after its history converged, 60 more
      // frames; its A/A 10 frames later)
      for (let i = 0; i < 60; i++) await app.js(NEXT);
      const still = await shot("still");
      for (let i = 0; i < 10; i++) await app.js(NEXT);
      const still2 = await shot("still-aa");
      // (3 bis and 2: a slow pan out and back — its frames' flicker, aligned —; its last frame back at the still's pose, the first
      // instant there: one reference serves the still and the motion)
      const panRun: Img[] = [];
      for (let i = 0; i < 2 * PAN_FRAMES; i++) {
        await app.js(TURN(i < PAN_FRAMES ? PAN_DEG : -PAN_DEG));
        await app.js(NEXT);
        panRun.push(await shot(`pan-${i}`));
      }
      const fp = flicker(panRun, 32);
      const moving = panRun.at(-1)!;
      const stepPx = Math.round(fp.shifts.reduce((s, d) => s + Math.hypot(d[0], d[1]), 0) / Math.max(1, fp.shifts.length));
      // (the reference at that pose: the canvas at its full ratio, no dynamic resolution, no TAAU, the raster at scale 1, refined
      // to QP_SPP samples — REF_MAX_S at most, the samples reached said —, then the player's settings given back)
      const keep = await app.js<Record<string, unknown>>(
        `(() => { const s = __bh.settings; return { pixelRatio: s.pixelRatio, dynamicResolution: s.dynamicResolution, earthRasterScale: s.earthRasterScale, earthRasterShading: s.earthRasterShading, targetSpp: s.targetSpp }; })()`,
      );
      // (the raster never refines a held view — renderer.rasterHold, Sam's decision of 15 Dec: no traced mode at the surface —: its
      // reference is the raster at its finest — every pixel shaded, scale 1, the full ratio, no TAAU — its history converged over
      // 120 frames drawn anew; the tracer's is its own still, refined)
      const raster = await app.js<boolean>("!!__bh.renderer.rasterPrimaryNow");
      await app.js(
        `(() => { const s = __bh.settings; Object.assign(s, { pixelRatio: devicePixelRatio || 1, dynamicResolution: false, earthRasterScale: 1, earthRasterShading: "every", targetSpp: ${SPP} }); __bh.forceScale(null); __bh.renderer.taauOn = false; __bh.resize(); __bh.touch(); return 1; })()`,
      );
      // (the traced view left alone while it refines: a touch would restart its samples — the first runs touched each frame and
      // never passed 0 samples in 180 s)
      let converged = false;
      const t0 = Date.now();
      if (raster) {
        for (let i = 0; i < 120; i++) await app.js(NEXT);
        converged = true;
      }
      while (!converged && Date.now() - t0 < REF_MAX_S * 1000) {
        await Bun.sleep(500);
        converged = await app.js<boolean>(`__bh.renderer.lastPhase === "converged"`);
      }
      // (the raster's: -1 — its frames, not samples)
      const refSamples = raster ? -1 : await app.js<number>("__bh.renderer.sampleIndex ?? -1");
      const refS = Math.round((Date.now() - t0) / 1000);
      if (!converged) console.log(`  ${e.id}: the reference not converged after ${REF_MAX_S} s (${refSamples} samples) — compared anyway`);
      const ref = await shot("ref");
      await app.js(
        `(() => { Object.assign(__bh.settings, ${JSON.stringify(keep)}); __bh.renderer.taauOn = true; __bh.forceScale(null); __bh.resize(); __bh.touch(); return 1; })()`,
      );
      const refStillPose = ref;
      const mStill = measure(refStillPose, still);
      const mMove = measure(ref, moving);
      // (rule 3: the A/A floor — the still against itself 10 frames later — and the defects injected into the reference, a clean
      // image: each must read over the floor. Injected into the still instead, they hid where the still was already far from its
      // reference — Paris by night at the M1 Max's profile, FLIP 0.141, a 2 px blur 0.1407)
      const aa = +flip(still, still2).mean.toFixed(4);
      const wBlur = +flip(refStillPose, blurred(refStillPose, 2)).mean.toFixed(4);
      const wNoise = +flip(refStillPose, noisy(refStillPose, 0.02, 11)).mean.toFixed(4);
      const wLate = +flip(refStillPose, shifted(refStillPose, Math.max(1, stepPx), 0)).mean.toFixed(4);
      // (the noise and the late frame must be seen everywhere; the blur is written, not required: at the sea, a view of clouds with
      // little detail, a 2 px blur of the reference read 0.0196 against the clouds' own noise from frame to frame, 0.0229 — what the
      // probe cannot tell there, said in the sheet: blurSeen)
      const seen = wNoise > aa && wLate > aa;
      const blurSeen = wBlur > aa;
      const gpuErrors = await app.js<number>("__bh.renderer.gpuErrors");
      await app.js(
        `(() => { __bh.freeze(false); __bh.settings.animate = ${animate}; document.body.classList.remove("hide-ui", "film-clean"); const o = document.getElementById("overlay"); if (o) o.style.visibility = ""; return 1; })()`,
      );
      const row: Row = {
        id: e.id,
        missing,
        env,
        profile,
        completeness,
        converged,
        ref: { samples: refSamples, seconds: refS },
        still: mStill,
        moving: mMove,
        flickerStill: { mean: +fs.mean.toFixed(5), p99: +fs.p99.toFixed(4) },
        flickerPan: { mean: +fp.mean.toFixed(5), p99: +fp.p99.toFixed(4), stepPx },
        witnesses: { aa, blur: wBlur, noise: wNoise, late: wLate, seen, blurSeen },
        gpuErrors,
      };
      rows.push(row);
      console.log(`  ${e.id}: ${JSON.stringify(row)}`);
      // (the probe sees: each injected defect reads worse than the image; the pan was a pan — its frames moved)
      expect(seen).toBe(true);
      expect(stepPx).toBeGreaterThan(0);
      expect(gpuErrors).toBe(0);
    }, 900_000);
});
