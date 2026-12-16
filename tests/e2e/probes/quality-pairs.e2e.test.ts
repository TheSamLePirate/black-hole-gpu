import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../lib/app";
import { FILM_CLEAN_JS } from "../lib/director";
import { ENVS, placeEnv } from "../lib/environments";
import { cropped, flip, fromPixels, type Img, ssim, toRgbBytes } from "../lib/image-quality";
import { readPng, writePng } from "../lib/png";

// tool-media — RM4's pairs (PLAN-REGLAGES-MACHINES, Sam's D2 and D24, 16 Dec 2026: a blind vote session of about 40 pairs): in each
// environment (orbit, sea, night), the game as the player has it (the machine's profile, Game's automatic mode) — the base — and
// variants of its PRECISION only (D6: the content never), each drawn at the same frozen pose: a 1:1 crop of the still (CROP_W × CROP_H
// at the canvas's centre, after 60 frames) and a 2-second clip of the same crop (a slow pan out and back, 24 frames at 12 a second).
// Each pair is the base against one variant, its sides drawn at random; a few A/A pairs (the base against itself drawn again) are the
// session's controls. The probes' measures of each pair (FLIP, SSIM of the stills) are written beside it — hidden from the voting page
// (scripts/dashboard/votes.ts gives the page the images only; the sides and figures are read back at each vote).
// Env: ENVS (orbit,sea,night), QS_SESSION (the day), CROP_W/CROP_H (512 × 384). Output: remote-results/quality-pairs/<session>/
// (pairs.json, the crops and clips). Needs ffmpeg (the clips). Duration: ~6 min an environment. Night over Paris is IGN's: one IGN
// e2e at a time. What it learns: passing, a session ready to vote (each pair's images and clip written, its figures measured).

const DATA_MAX_S = Number(process.env.DATA_MAX_S ?? 120);
const SESSION = process.env.QS_SESSION ?? new Date().toISOString().slice(0, 10);
const DIR = `remote-results/quality-pairs/${SESSION}`;
const CROP_W = Number(process.env.CROP_W ?? 512);
const CROP_H = Number(process.env.CROP_H ?? 384);
const picked = (process.env.ENVS ?? "orbit,sea,night").split(",");
const list = ENVS.filter((e) => picked.includes(e.id));
/** the crop's centre down the view, per environment (a fraction of its height) */
const CROP_Y: Record<string, number> = { sea: 0.72, night: 0.75 };
const PAN_DEG = 0.4;
const PAN_FRAMES = 12;

/** a variant: its name, what it changes (settings applied over the base, a ratio as a factor of the base's), for which pipeline */
interface Variant {
  id: string;
  label: string;
  set: Record<string, unknown>;
  /** pixelRatio as a factor of the base's */
  ratio?: number;
  only?: "traced" | "raster";
}
// (precision only — D6 —: the resolution, the shading rate, the history, the tracer's samples; heavier variants too, so that « the
// base looks worse » can be voted; « aa » is the base again: the session's control)
const VARIANTS: Variant[] = [
  { id: "aa", label: "the base again (control)", set: {} },
  { id: "aa2", label: "the base again (control)", set: {} },
  // (the profile is applied only in Game's automatic mode — quality-policy.ts profiled: the dynamic resolution on AND the
  // subsampling « auto »: a variant turning either off leaves the WHOLE profile, not one lever — the session of 16 Dec 2026 voted
  // such variants as « no dynamic resolution » when they were the game without its profile. The ratios now stay in the profile: the
  // pixel ratio set by hand over the profile's own — that key alone is the player's —, the dynamic resolution kept; « manual » is the
  // profile left, named so; a value equal to the Game quality's own reads as untouched and the profile takes the key back —
  // the « full ratio » variant, pixelRatio 1, was the profile itself: dropped)
  { id: "ratio85", label: "the profile's ratio × 0.85", set: {}, ratio: 0.85 },
  { id: "ratio75", label: "the profile's ratio × 0.75", set: {}, ratio: 0.75 },
  { id: "ratio50", label: "the profile's ratio × 0.5", set: {}, ratio: 0.5 },
  { id: "manual", label: "Game manual — the machine's profile left (heavier)", set: { dynamicResolution: false } },
  { id: "noHistory", label: "no temporal reprojection", set: { temporalReprojection: false } },
  { id: "blend", label: "less history kept", set: { temporalBlend: 0.5 } },
  {
    id: "sub2",
    label: "subsampling 2 — the profile left (a fixed block stops the automatic mode)",
    set: { realtimeSubsampling: 2 },
    only: "traced",
  },
  {
    id: "sub4",
    label: "subsampling 4 — the profile left (a fixed block stops the automatic mode)",
    set: { realtimeSubsampling: 4 },
    only: "traced",
  },
  { id: "noDenoise", label: "no denoiser", set: { denoise: false }, only: "traced" },
  { id: "steps", label: "fewer tracer steps in motion", set: { realtimeSteps: 120 }, only: "traced" },
  { id: "shadeEvery", label: "every pixel shaded (heavier)", set: { earthRasterShading: "every" }, only: "raster" },
  { id: "shadeHalf", label: "one pixel in two shaded", set: { earthRasterShading: "half" }, only: "raster" },
  { id: "shadeQuarter", label: "one pixel in four shaded", set: { earthRasterShading: "quarter" }, only: "raster" },
  { id: "shadeEighth", label: "one pixel in eight shaded", set: { earthRasterShading: "eighth" }, only: "raster" },
  { id: "rasterScale", label: "raster scale 0.667 in motion", set: { earthRasterScale: 0.667 }, only: "raster" },
];

const NEXT = `(async () => { const r = __bh.renderer, last = r.lastDoneAt; let k = 0;
  while (r.lastDoneAt === last && k++ < 120) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); } return k; })()`;
const TURN = (d: number) => `(() => { const c = __bh.camera, s = __bh.settings;
  if (c.piloting && !c.spectating) c.setLook(s.shipLookYaw + ${d}, s.shipLookPitch); else { const v = c.viewSettings(); v.yaw = (v.yaw + ${d}) % 360; }
  __bh.touch(); return 1; })()`;

export interface Pair {
  id: string;
  env: string;
  variant: string;
  label: string;
  /** which side the base is on */
  baseSide: "A" | "B";
  a: { still: string; clip: string };
  b: { still: string; clip: string };
  /** the probes' measures of the variant's still against the base's (hidden from the page) */
  flip: number;
  ssim: number;
}

const ffmpeg = () => Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";

describe.skipIf(!E2E)("RM4 — the pairs of a blind vote session", () => {
  let app: App;
  const pairs: Pair[] = [];
  let machine = "unknown";
  // (the sides drawn from the session's name: the same session, the same draw)
  let seed = [...SESSION].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
  const coin = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) % 2 === 0;
  };
  beforeAll(async () => {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.renderer.firstFrameDoneAt > 0 && !!__bh.machine().fingerprint", 120_000);
    await app.js(
      `(Object.assign(__bh.settings, { quality: "game", dynamicResolution: true, realtimeSubsampling: "auto", realtimeBudget: 16, fpsCap: 0 }), __bh.touch(), true)`,
    );
    machine = (await app.js<string | null>("__bh.machine().class?.id ?? null")) ?? "unknown";
  }, 300_000);
  afterAll(() => {
    // (the pairs shuffled across environments: the voter sees no run of one place; the controls among them)
    const order = pairs.map((p, i) => ({ p, k: (i * 2654435761 + seed) >>> 0 })).sort((x, y) => x.k - y.k);
    writeFileSync(
      join(DIR, "pairs.json"),
      JSON.stringify(
        { session: SESSION, machine, at: new Date().toISOString(), crop: [CROP_W, CROP_H], pairs: order.map((o) => o.p) },
        null,
        1,
      ),
    );
    app?.close();
    stopServer();
  });

  for (const e of list)
    test(`${e.id}: ${e.label}`, async () => {
      const { missing } = await placeEnv(app, e, DATA_MAX_S);
      if (missing.length) console.log(`  ${e.id}: MISSING ${missing.join("; ")}`);
      await Bun.sleep(4000);
      const animate = await app.js<boolean>("__bh.settings.animate");
      await app.js(
        `(() => { __bh.freeze(true); __bh.settings.animate = false; ${FILM_CLEAN_JS}; document.body.classList.add("hide-ui", "film-clean"); const o = document.getElementById("overlay"); if (o) o.style.visibility = "hidden"; return 1; })()`,
      );
      const traced = !(await app.js<boolean>("!!__bh.renderer.rasterPrimaryNow"));
      const base = await app.js<Record<string, unknown>>(
        `(() => { const s = __bh.settings; return Object.fromEntries(${JSON.stringify([
          "pixelRatio",
          "dynamicResolution",
          "temporalReprojection",
          "temporalBlend",
          "realtimeSubsampling",
          "denoise",
          "targetSpp",
          "realtimeSteps",
          "earthRasterShading",
          "earthRasterScale",
        ])}.map((k) => [k, s[k]])); })()`,
      );
      const dpr = await app.js<number>("devicePixelRatio || 1");
      const profileRatio = await app.js<number>("__bh.machine().profile?.settings?.pixelRatio ?? __bh.settings.pixelRatio");
      const box = await app.js<[number, number]>("[innerWidth, innerHeight]");
      // (the crop where the view has its detail: the centre; the sea's lower — its centre is haze, the coast below —; the night's
      // the city's lights, at the bottom of the view)
      const yFrac = CROP_Y[e.id] ?? 0.5;
      const x0 = Math.round((box[0] - CROP_W) / 2),
        y0 = Math.max(0, Math.min(box[1] - CROP_H, Math.round(yFrac * box[1] - CROP_H / 2)));
      const crop = async (name: string): Promise<{ file: string; img: Img }> => {
        const tmp = join(DIR, `${name}-full.png`);
        await app.shot(tmp);
        const img = cropped(fromPixels(readPng(new Uint8Array(readFileSync(tmp)))), x0, y0, CROP_W, CROP_H);
        rmSync(tmp);
        const file = join(DIR, `${name}.png`);
        writeFileSync(file, writePng(img.w, img.h, toRgbBytes(img)));
        return { file, img };
      };
      // (one take: the settings applied, 60 frames, the still's crop, then the pan out and back, its crops made a 2 s clip)
      const take = async (name: string, v: Variant | null) => {
        const set = { ...(v?.set ?? {}) } as Record<string, unknown>;
        // (the ratio the frame is drawn with: the profile's when it routes one, else the player's)
        if (v?.ratio !== undefined) set.pixelRatio = v.ratio === 0 ? dpr : Number(profileRatio) * v.ratio;
        await app.js(`(() => { Object.assign(__bh.settings, ${JSON.stringify(set)}); __bh.resize(); __bh.touch(); return 1; })()`);
        for (let i = 0; i < 60; i++) await app.js(NEXT);
        const still = await crop(`${name}-still`);
        const frames: string[] = [];
        for (let i = 0; i < 2 * PAN_FRAMES; i++) {
          await app.js(TURN(i < PAN_FRAMES ? PAN_DEG : -PAN_DEG));
          await app.js(NEXT);
          frames.push((await crop(`${name}-f${String(i).padStart(2, "0")}`)).file);
        }
        const clip = join(DIR, `${name}.mp4`);
        const r = Bun.spawnSync([
          ffmpeg(),
          "-y",
          "-loglevel",
          "error",
          "-framerate",
          "12",
          "-i",
          join(DIR, `${name}-f%02d.png`),
          "-c:v",
          "libx264",
          "-crf",
          "12",
          "-pix_fmt",
          "yuv420p",
          clip,
        ]);
        if (r.exitCode !== 0) throw new Error(`ffmpeg: ${r.stderr.toString()}`);
        for (const f of frames) rmSync(f);
        // (the base given back)
        await app.js(`(() => { Object.assign(__bh.settings, ${JSON.stringify(base)}); __bh.resize(); __bh.touch(); return 1; })()`);
        return { still: still.file, clip, img: still.img };
      };
      // (a first take thrown away: the first pan out and back did not come back to the same pose as the later ones — the orbit's
      // base 8 px off its A/A controls, FLIP 0.10 —; from the second on, every take starts where the last one ended)
      const warm = await take(`${e.id}-warm`, null);
      rmSync(warm.still);
      rmSync(warm.clip);
      const b = await take(`${e.id}-base`, null);
      const mine = VARIANTS.filter((v) => !v.only || v.only === (traced ? "traced" : "raster"));
      for (const v of mine) {
        const t = await take(`${e.id}-${v.id}`, v);
        const baseSide: "A" | "B" = coin() ? "A" : "B";
        const bs = { still: b.still, clip: b.clip },
          vs = { still: t.still, clip: t.clip };
        pairs.push({
          id: `${e.id}-${v.id}`,
          env: e.id,
          variant: v.id,
          label: v.label,
          baseSide,
          a: baseSide === "A" ? bs : vs,
          b: baseSide === "A" ? vs : bs,
          flip: +flip(b.img, t.img).mean.toFixed(4),
          ssim: +ssim(b.img, t.img).toFixed(4),
        });
      }
      await app.js(
        `(() => { __bh.freeze(false); __bh.settings.animate = ${animate}; document.body.classList.remove("hide-ui", "film-clean"); const o = document.getElementById("overlay"); if (o) o.style.visibility = ""; return 1; })()`,
      );
      console.log(
        `  ${e.id} (${traced ? "traced" : "raster"}): ${mine.length} pairs — ${pairs
          .filter((p) => p.env === e.id)
          .map((p) => `${p.variant} ${p.flip}`)
          .join(", ")}`,
      );
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    }, 1_200_000);
});
