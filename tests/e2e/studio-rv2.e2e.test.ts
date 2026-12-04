import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { J0_FIXED, J0_SCENE } from "./lib/j0-scene";
import { readPng } from "./lib/png";

// PLAN-RENDU-VIDEO-AAA RV1–RV2 — the player's Studio films what the screen shows but its interface, each frame complete. For a valley
// from the cockpit (Chamonix, raster ground and forests, the F-35's helmet HUD), the sea under a low sun (J0's start, Toulon-Hyères) and a
// traced scene (Gargantua): the screen captured with the interface hidden (its HUD kept), then a 2-second film (48 frames, 1280×720,
// 24 fps) by `__bh.studio` from that instant — each frame's wait for its data and compiles told —, its MP4 read back and probed (its
// frames, its length), its first and last frames kept. The first frame compared to the screen by block colours (the floor: the step
// of 1/24 s between them). Board: docs/progress/rendu-video/rv2-*.jpg (screen | film's first frame | film's last frame). Last (the
// traced scene loaded: the Earth is not reached from it), the image-complete contract's witnesses in the browser (method rule 3): a
// compute pipeline asked of the device is seen compiling by its label, then gone (positive); a settled traced scene reports nothing
// missing over 30 frames (negative, A/A).
// Duration: ~5 min on this Mac.
// Done when: the witnesses pass, the three films are written with 48 frames each and their boards made.

afterAll(stopServer);
const OUT = process.env.RV2_OUT ?? "remote-results/studio-rv2";
const BOARD = "docs/progress/rendu-video";
mkdirSync(OUT, { recursive: true });
mkdirSync(BOARD, { recursive: true });
const W = 1600;
const H = 900;
const FW = 1280;
const FH = 720;
const FRAMES = 48;
/** a film's longest run [s]: past it, stopped and told */
const FILM_CAP_S = 240;

type Px = { width: number; height: number; channels: number; data: Uint8Array | Uint8ClampedArray };
const BW = 16;
const BH = 9;
const blocks = (p: Px) => {
  const out = new Float64Array(BW * BH * 3);
  const n = new Float64Array(BW * BH);
  for (let y = 0; y < p.height; y++)
    for (let x = 0; x < p.width; x++) {
      const b = Math.min(BH - 1, Math.floor((y * BH) / p.height)) * BW + Math.min(BW - 1, Math.floor((x * BW) / p.width));
      const i = (y * p.width + x) * p.channels;
      for (let c = 0; c < 3; c++) out[b * 3 + c]! += p.data[i + c]!;
      n[b]!++;
    }
  for (let b = 0; b < BW * BH; b++) for (let c = 0; c < 3; c++) out[b * 3 + c]! /= Math.max(n[b]!, 1);
  return out;
};
const diff = (a: Float64Array, b: Float64Array) => {
  let sum = 0;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i]! - b[i]!);
    sum += d;
    max = Math.max(max, d);
  }
  return { mean: +(sum / a.length).toFixed(2), max: +max.toFixed(1) };
};

/** the render settings of a film's frame (every pixel, no dynamic resolution, no optics that differ between frames) */
const FILM_SETTINGS = `{ earthRasterShading: "every", realtimeSubsampling: 1, pixelRatio: 1, dynamicResolution: false, dof: false, motionBlur: 0,
  lensFlare: 0, pathInView: false, hudPath: false }`;

/** the view's mount taken while frozen: it moves only with the flight's steps — 1.5 s of them, frozen between (the HUD switched at the
 *  first, the view some frames later: the screen stayed on the chase view and its HUD, the film went to the cockpit's — probe, 4 Dec) */
const MOUNT_STEPS = "for (let i = 0; i < 45; i++) __bh.step(1 / 30); __bh.camera.viewReset();";

const SCENES = [
  {
    id: "chamonix",
    label: "Chamonix, cockpit du F-35, 260 m sol (raster, forêts, HUD du casque)",
    setup: `Object.assign(__bh.settings, ${J0_FIXED}); __bh.game.setDate("2026-07-10T16:40:00Z");
      for (let i = 0; i < 400 && __bh.fleet.active !== "f35"; i++) await new Promise((q) => setTimeout(q, 25));
      __bh.game.flyAt(45.89, 6.83, 260, 50, 170); __bh.freeze(true); __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();
      ${MOUNT_STEPS}`,
    tiles: true,
  },
  {
    id: "toulon-mer",
    label: "Toulon-Hyères, 500 m sur la mer (raster + eau), cockpit",
    setup: `Object.assign(__bh.settings, ${J0_FIXED}); __bh.game.setDate("${J0_SCENE.date}"); __bh.refresh();
      for (let i = 0; i < 400 && __bh.fleet.active !== "f35"; i++) await new Promise((q) => setTimeout(q, 25));
      __bh.game.flyAt(${J0_SCENE.start.join(", ")}); __bh.freeze(true); __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();
      ${MOUNT_STEPS}`,
    tiles: true,
  },
  {
    id: "gargantua",
    label: "Gargantua, l'Endurance (traceur seul)",
    setup: `__bh.preset("Interstellar: the Endurance before Gargantua");`,
    tiles: false,
  },
];

type Report = {
  running: boolean;
  frame?: number;
  frames: number;
  width: number;
  height: number;
  render: [number, number];
  shown: [number, number];
  format: string | null;
  bytes: number;
  stopped: boolean;
  error: string | null;
  wallS: number;
  kept: number[];
  summary: {
    frames: number;
    median: number;
    p95: number;
    max: number;
    waited: number;
    held: number;
    incomplete: number;
    standIns: number;
    waits: Record<string, number>;
  };
  log: { i: number; ms: number; drawMs: number; held: number; waitMs: number; waits: string[]; incomplete: string[]; standIns: string[] }[];
};

describe.skipIf(!E2E)("RV2 — the Studio films the screen but its interface", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: W, height: H, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => app?.close());

  const results: Record<string, unknown>[] = [];
  const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
  const fp = Bun.which("ffprobe") ?? "/opt/homebrew/bin/ffprobe";

  test("three scenes: the screen, then a 2 s film from it", async () => {
    app.steps(
      SCENES.flatMap((s) => [
        `${s.id} : la scène posée`,
        `${s.id} : l'écran`,
        `${s.id} : le film (${FRAMES} images)`,
        `${s.id} : le fichier`,
      ]),
    );
    for (const sc of SCENES) {
      await app.scenario(`RV2 · ${sc.label}`);
      await app.step(`${sc.id} : la scène posée`);
      await app.js(
        `(async () => { ${sc.setup} __bh.freeze(true); Object.assign(__bh.settings, ${FILM_SETTINGS}); __bh.forceScale?.(1); __bh.touch(); return 1; })()`,
      );
      if (sc.tiles)
        await app.dataSettled(`RV2 ${sc.id}`, { maxMs: 90_000 }).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
      await app.settled(120_000);
      await app.js(`(async () => { const f = () => new Promise((q) => requestAnimationFrame(q));
        for (let i = 0; i < 20; i++) { __bh.touch(); await f(); }
        __bh.renderer.settleExposure?.(); const ev = __bh.renderer.ev(__bh.settings);
        Object.assign(__bh.settings, { autoExposure: false, exposure: ev }); document.body.classList.add("hide-ui");
        for (let i = 0; i < 60; i++) { __bh.touch(); await f(); } return 1; })()`);
      await app.stepDone("posée");

      await app.step(`${sc.id} : l'écran`);
      await app.shot(`${OUT}/${sc.id}-screen.png`);
      const screen = readPng(new Uint8Array(await Bun.file(`${OUT}/${sc.id}-screen.png`).arrayBuffer()));
      await app.stepDone(`${screen.width}×${screen.height}`);

      await app.step(`${sc.id} : le film (${FRAMES} images)`);
      const started = await app.js<boolean>(
        `__bh.studio.start({ width: ${FW}, height: ${FH}, fps: 24, frames: ${FRAMES}, shutter: 0.5, keep: [0, ${FRAMES - 1}], waitCapS: 30 })`,
      );
      expect(started).toBe(true);
      const t0 = performance.now();
      let rep: Report | null = null;
      let during: { bar: boolean; text: string; topbarHidden: boolean; panelHidden: boolean } | null = null;
      for (;;) {
        await Bun.sleep(1000);
        const st = await app.js<Report | { running: true; frame: number; frames: number; elapsedS: number } | null>("__bh.studio.state()");
        const s = (performance.now() - t0) / 1000;
        if (st && !st.running) {
          rep = st as Report;
          break;
        }
        if (s > FILM_CAP_S) {
          await app.js("__bh.studio.stop()");
          console.log(`  (film ${sc.id} stopped at the cap: ${FILM_CAP_S} s, frame ${st?.frame ?? "?"})`);
        }
        await app.progress(`image ${(st?.frame ?? 0) + 1} / ${st?.frames || FRAMES} · ${s.toFixed(0)} / ${FILM_CAP_S} s`);
        // (the page while it films, once: the frames seen as they are made, the Studio's bar alone — Sam, D7)
        if (st?.running && !during) {
          during = await app.js<{ bar: boolean; text: string; topbarHidden: boolean; panelHidden: boolean }>(`(() => {
            const b = document.getElementById("studio-bar"); const v = (s) => { const e = document.querySelector(s); return !e || getComputedStyle(e).visibility === "hidden" || getComputedStyle(e).display === "none"; };
            return { bar: !!b && !b.hidden, text: b?.textContent?.trim() ?? "", topbarHidden: v("#topbar"), panelHidden: v("#panel") }; })()`);
          await app.shot(`${OUT}/${sc.id}-during.png`);
        }
      }
      const sum = rep.summary;
      await app.stepDone(
        `${rep.frames} images en ${rep.wallS} s · médiane ${sum.median} ms, p95 ${sum.p95} ms · ${sum.waited} ont attendu, ${sum.incomplete} incomplètes${rep.error ? ` — ${rep.error}` : ""}`,
        !rep.error && rep.frames === FRAMES,
      );

      await app.step(`${sc.id} : le fichier`);
      const parts: Uint8Array[] = [];
      for (let off = 0; off < rep.bytes; off += 4 << 20) {
        const b64 = await app.js<string>(`__bh.studio.videoPart(${off}, ${4 << 20})`);
        parts.push(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      }
      const mp4 = `${OUT}/rv2-${sc.id}.${rep.format === "webm" ? "webm" : "mp4"}`;
      await Bun.write(mp4, new Blob(parts as BlobPart[]));
      const probe = Bun.spawnSync([
        fp,
        "-v",
        "error",
        "-count_frames",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=nb_read_frames,width,height,codec_name:format=duration",
        "-of",
        "json",
        mp4,
      ]);
      const pj = JSON.parse(probe.stdout.toString() || "{}") as {
        streams?: { nb_read_frames?: string; width?: number; height?: number; codec_name?: string }[];
        format?: { duration?: string };
      };
      const vs = pj.streams?.[0];
      for (const k of rep.kept) {
        const b64 = await app.js<string>(`__bh.studio.framePng(${k})`);
        await Bun.write(
          `${OUT}/${sc.id}-film-${k}.png`,
          Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
        );
      }
      const first = readPng(new Uint8Array(await Bun.file(`${OUT}/${sc.id}-film-0.png`).arrayBuffer()));
      const r = {
        scene: sc.id,
        film: {
          size: [rep.width, rep.height],
          render: rep.render,
          shown: rep.shown,
          format: rep.format,
          bytes: rep.bytes,
          wallS: rep.wallS,
        },
        probe: {
          frames: Number(vs?.nb_read_frames ?? 0),
          size: [vs?.width, vs?.height],
          codec: vs?.codec_name,
          s: Number(pj.format?.duration ?? 0),
        },
        perFrame: { median: sum.median, p95: sum.p95, max: sum.max },
        waited: sum.waited,
        held: sum.held,
        incomplete: sum.incomplete,
        standIns: sum.standIns,
        waits: sum.waits,
        frameMs: rep.log.map((f) => Math.round(f.ms)),
        firstIncomplete: rep.log.find((f) => f.incomplete.length)?.incomplete ?? null,
        screenVsFirstFrame: diff(blocks(screen), blocks(first)),
        during,
      };
      results.push(r);
      console.log(`  RV2 ${JSON.stringify({ ...r, frameMs: undefined })}`);
      const b = Bun.spawnSync([
        ff,
        "-y",
        "-loglevel",
        "error",
        "-i",
        `${OUT}/${sc.id}-screen.png`,
        "-i",
        `${OUT}/${sc.id}-film-0.png`,
        "-i",
        `${OUT}/${sc.id}-film-${FRAMES - 1}.png`,
        "-filter_complex",
        "[0]scale=640:-2[a];[1]scale=640:-2[b];[2]scale=640:-2[c];[a][b][c]hstack=3",
        "-q:v",
        "3",
        `${BOARD}/rv2-${sc.id}.jpg`,
      ]);
      if (b.exitCode !== 0) console.log(`  (board ${sc.id}: ffmpeg ${b.stderr.toString().slice(0, 200)})`);
      await app.stepDone(
        `${r.probe.codec} ${r.probe.frames} images, ${r.probe.s.toFixed(2)} s, ${(rep.bytes / 1e6).toFixed(1)} Mo`,
        r.probe.frames === FRAMES,
      );
      await app.js(
        `(() => { document.body.classList.remove("hide-ui"); Object.assign(__bh.settings, { autoExposure: true, exposure: 0 }); __bh.forceScale?.(null); __bh.freeze(false); return 1; })()`,
      );
    }
    await Bun.write(`${OUT}/rv2.json`, `${JSON.stringify(results, null, 1)}\n`);
    expect(results.length).toBe(SCENES.length);
    for (const r of results) expect((r.probe as { frames: number }).frames).toBe(FRAMES);
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  }, 1_500_000);

  test("RV1 witnesses: a pipeline compiling is seen (positive), a settled scene reports nothing (negative)", async () => {
    app.steps(["témoin positif : un pipeline en compilation vu", "témoin négatif : 30 images complètes sur une scène posée"]);
    await app.step("témoin positif : un pipeline en compilation vu");
    const pos = await app.js<{ during: string[]; after: string[]; failed: string[] }>(`(async () => {
      const d = __bh.renderer.device;
      const code = "@group(0) @binding(0) var<storage, read_write> o: array<f32>;\\n@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { o[g.x] = sin(f32(g.x)); }";
      const p = d.createComputePipelineAsync({ label: "rv1 witness", layout: "auto", compute: { module: d.createShaderModule({ code }), entryPoint: "main" } });
      const during = __bh.renderer.frameCompleteness().compiling;
      await p;
      const c = __bh.renderer.frameCompleteness();
      return { during, after: c.compiling, failed: c.failed };
    })()`);
    console.log(`  RV1 positive ${JSON.stringify(pos)}`);
    expect(pos.during).toContain("rv1 witness");
    expect(pos.after).not.toContain("rv1 witness");
    await app.stepDone(`vu pendant (${pos.during.length} en cours), parti après`);

    await app.step("témoin négatif : 30 images complètes sur une scène posée");
    await app.js(`(async () => { __bh.preset("Interstellar: the Endurance before Gargantua"); __bh.freeze(true); return 1; })()`);
    await app.settled(120_000);
    const neg = await app.js<{ incomplete: number; samples: string[] }>(`(async () => {
      const f = () => new Promise((q) => requestAnimationFrame(q)); let incomplete = 0; const samples = [];
      for (let i = 0; i < 30; i++) { __bh.touch(); await f(); const c = __bh.renderer.frameCompleteness();
        if (!c.complete || c.standIns.length) { incomplete++; if (samples.length < 5) samples.push(JSON.stringify(c)); } }
      return { incomplete, samples }; })()`);
    console.log(`  RV1 negative ${JSON.stringify(neg)}`);
    expect(neg.incomplete).toBe(0);
    await app.stepDone(`${30 - neg.incomplete} / 30 complètes`);
    await app.js(`(__bh.freeze(false), 1)`);
  }, 300_000);
});
