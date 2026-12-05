import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { J0_FIXED } from "./lib/j0-scene";
import { readPng } from "./lib/png";

// PLAN-RENDU-VIDEO-AAA RV3 — the Studio's traced frames converged: the same short film rendered live (one sample a pixel, blended)
// and converged (each frame, complete, rendered offline at 16 samples a pixel — film-clock.ts `still`), for two traced scenes —
// Gargantua with the Endurance, and the Endurance tumbling 300 km over the Earth — and one raster scene, Chamonix from the F-35's
// cockpit, whose frames must stay live (the raster has no offline path). For each: the frames' times, which frames converged, the
// noise (a pixel's distance to its 3 × 3 neighbourhood's mean, luminance) and what the converged frame keeps of the live one (block
// colours: the craft, the disk, the HUD). Board: docs/progress/rendu-video/rv3-<scene>.jpg (live | converged, whole and a 4× crop).
// Duration: ~10 min on this Mac (the quality kernel's compile at the first converged frame).
// Done when: every traced frame converged, every raster frame left live, both films whole, their boards made.

afterAll(stopServer);
const OUT = process.env.RV3_OUT ?? "remote-results/studio-rv3";
const BOARD = "docs/progress/rendu-video";
mkdirSync(OUT, { recursive: true });
mkdirSync(BOARD, { recursive: true });
const W = 1600;
const H = 900;
const FW = 1280;
const FH = 720;
const FRAMES = 8;
const KEEP = [0, 4, 7];
const SPP = 16;
/** a converged frame's longest render [s] (the first compiles the quality kernel) */
const CONVERGE_CAP_S = 240;
/** a film's longest run [s] */
const FILM_CAP_S = 900;
const ONLY = process.env.RV3_ONLY;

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
/** the image's grain: each pixel's luminance against its 3 × 3 neighbourhood's mean, averaged (0–255) */
const grain = (p: Px) => {
  const L = new Float32Array(p.width * p.height);
  for (let i = 0; i < L.length; i++) {
    const k = i * p.channels;
    L[i] = 0.2126 * p.data[k]! + 0.7152 * p.data[k + 1]! + 0.0722 * p.data[k + 2]!;
  }
  let sum = 0;
  let n = 0;
  for (let y = 1; y < p.height - 1; y++)
    for (let x = 1; x < p.width - 1; x++) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m += L[(y + dy) * p.width + x + dx]!;
      sum += Math.abs(L[y * p.width + x]! - m / 9);
      n++;
    }
  return +(sum / n).toFixed(3);
};

const FILM_SETTINGS = `{ earthRasterShading: "every", realtimeSubsampling: 1, pixelRatio: 1, dynamicResolution: false, dof: false, motionBlur: 0,
  lensFlare: 0, pathInView: false, hudPath: false }`;
const MOUNT_STEPS = "for (let i = 0; i < 45; i++) __bh.step(1 / 30); __bh.camera.viewReset();";

const SCENES = [
  {
    id: "gargantua",
    label: "Gargantua et l'Endurance (traceur seul)",
    setup: `__bh.preset("Interstellar: the Endurance before Gargantua");`,
    tiles: false,
    want: "converged" as const,
  },
  {
    id: "endurance-orbit",
    label: "L'Endurance qui tourne, 300 km au-dessus de la Terre",
    setup: `__bh.preset("Earth: the Endurance tumbling, 300 km up");`,
    tiles: true,
    want: "converged" as const,
  },
  {
    id: "chamonix",
    label: "Chamonix, cockpit du F-35, 260 m sol (raster : doit rester vivant)",
    setup: `Object.assign(__bh.settings, ${J0_FIXED}); __bh.game.setDate("2026-07-10T16:40:00Z");
      for (let i = 0; i < 400 && __bh.fleet.active !== "f35"; i++) await new Promise((q) => setTimeout(q, 25));
      __bh.game.flyAt(45.89, 6.83, 260, 50, 170); __bh.freeze(true); __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();
      ${MOUNT_STEPS}`,
    tiles: true,
    again: true,
    want: "raster" as const,
  },
].filter((s) => !ONLY || ONLY.split(",").includes(s.id));

type Still = { ms: number; spp: number } | "raster" | { error: string } | undefined;
type Report = {
  running: boolean;
  frames: number;
  bytes: number;
  format: string | null;
  error: string | null;
  wallS: number;
  quality: { spp: number };
  summary: {
    median: number;
    p95: number;
    converged: number;
    convergeMs: number;
    liveRaster: number;
    convergeFailed: number;
    incomplete: number;
  };
  log: { i: number; ms: number; still?: Still }[];
};

describe.skipIf(!E2E)("RV3 — the Studio's traced frames converged", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: W, height: H, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => app?.close());

  const results: Record<string, unknown>[] = [];
  const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";

  /** a film from the scene as it stands (frozen between films), its report and its kept frames */
  const film = async (id: string, kind: "live" | "converged") => {
    const conv = kind === "converged" ? `, converge: { spp: ${SPP}, capS: ${CONVERGE_CAP_S} }` : "";
    const started = await app.js<boolean>(
      `__bh.studio.start({ width: ${FW}, height: ${FH}, fps: 24, frames: ${FRAMES}, shutter: 0.5, keep: ${JSON.stringify(KEEP)}, waitCapS: 30, sound: false${conv} })`,
    );
    expect(started).toBe(true);
    const t0 = performance.now();
    let rep: Report | null = null;
    for (;;) {
      await Bun.sleep(1000);
      const st = await app.js<Report | { running: true; frame: number; frames: number; waiting?: string } | null>("__bh.studio.state()");
      const s = (performance.now() - t0) / 1000;
      if (st && !st.running) {
        rep = st as Report;
        break;
      }
      if (s > FILM_CAP_S) {
        await app.js("__bh.studio.stop()");
        throw new Error(`${id} ${kind}: not done in ${FILM_CAP_S} s`);
      }
      const r = st as { frame?: number; waiting?: string } | null;
      await app.progress(
        `${id} ${kind === "live" ? "vivant" : `convergé ${SPP} éch.`} · image ${(r?.frame ?? 0) + 1} / ${FRAMES}${r?.waiting ? ` · ${r.waiting}` : ""} · ${s.toFixed(0)} / ${FILM_CAP_S} s`,
      );
    }
    for (const k of KEEP) {
      const b64 = await app.js<string>(`__bh.studio.framePng(${k})`);
      await Bun.write(
        `${OUT}/${id}-${kind}-${k}.png`,
        Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
      );
    }
    return rep;
  };

  test("two traced scenes converged, one raster scene left live", async () => {
    app.steps(SCENES.flatMap((s) => [`${s.id} : la scène posée`, `${s.id} : le film vivant`, `${s.id} : le film convergé`]));
    for (const sc of SCENES) {
      await app.scenario(`RV3 · ${sc.label}`);
      await app.step(`${sc.id} : la scène posée`);
      /** the scene posed, its data and compiles in, its exposure fixed (the first's kept for the second film: the same image scale) */
      const pose = async (ev?: number) => {
        await app.js(
          `(async () => { document.body.classList.remove("hide-ui"); Object.assign(__bh.settings, { autoExposure: true, exposure: 0 });
            ${sc.setup} __bh.freeze(true); Object.assign(__bh.settings, ${FILM_SETTINGS}); __bh.forceScale?.(1); __bh.touch(); return 1; })()`,
        );
        if (sc.tiles)
          await app.dataSettled(`RV3 ${sc.id}`, { maxMs: 90_000 }).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
        // (a craft flown at a height over the ground: placed again on the relief now loaded — the first flyAt took the coarse one,
        // E2E-VOLS §7; both films then start from the same place)
        if (sc.again) {
          await app.js(`(async () => { ${sc.setup} __bh.freeze(true); __bh.touch(); return 1; })()`);
          await app
            .dataSettled(`RV3 ${sc.id} (again)`, { maxMs: 60_000 })
            .catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
        }
        await app.settled(120_000);
        return app.js<number>(`(async () => { const f = () => new Promise((q) => requestAnimationFrame(q));
          for (let i = 0; i < 20; i++) { __bh.touch(); await f(); }
          __bh.renderer.settleExposure?.(); const ev = ${ev ?? "__bh.renderer.ev(__bh.settings)"};
          Object.assign(__bh.settings, { autoExposure: false, exposure: ev }); document.body.classList.add("hide-ui");
          for (let i = 0; i < 60; i++) { __bh.touch(); await f(); } return ev; })()`);
      };
      const ev = await pose();
      await app.stepDone(`exposition ${ev.toFixed(2)} · raster dans la vue : ${await app.js<boolean>("__bh.renderer.rasterInView")}`);

      await app.step(`${sc.id} : le film vivant`);
      const live = await film(sc.id, "live");
      await app.stepDone(
        `${live.frames} images en ${live.wallS} s · médiane ${live.summary.median} ms${live.error ? ` — ${live.error}` : ""}`,
        !live.error,
      );

      await app.step(`${sc.id} : le film convergé`);
      await pose(ev);
      const conv = await film(sc.id, "converged");
      const cs = conv.summary;
      await app.stepDone(
        `${conv.frames} images en ${conv.wallS} s · ${cs.converged} convergées (médiane ${cs.convergeMs} ms), ${cs.liveRaster} laissées au raster, ${cs.convergeFailed} en échec${conv.error ? ` — ${conv.error}` : ""}`,
        !conv.error && (sc.want === "raster" ? cs.liveRaster === FRAMES : cs.converged === FRAMES),
      );

      const mid = KEEP[1]!;
      const a = readPng(new Uint8Array(await Bun.file(`${OUT}/${sc.id}-live-${mid}.png`).arrayBuffer()));
      const b = readPng(new Uint8Array(await Bun.file(`${OUT}/${sc.id}-converged-${mid}.png`).arrayBuffer()));
      const r = {
        scene: sc.id,
        want: sc.want,
        live: { wallS: live.wallS, median: live.summary.median, p95: live.summary.p95, grain: grain(a) },
        converged: {
          wallS: conv.wallS,
          median: cs.median,
          p95: cs.p95,
          converged: cs.converged,
          convergeMs: cs.convergeMs,
          liveRaster: cs.liveRaster,
          failed: cs.convergeFailed,
          grain: grain(b),
          stills: conv.log.map((f) => f.still ?? null),
        },
        liveVsConverged: diff(blocks(a), blocks(b)),
      };
      results.push(r);
      console.log(`  RV3 ${JSON.stringify(r)}`);
      // (the board: live | converged, whole, then a 4× crop of the centre)
      const crop = "crop=iw/4:ih/4:iw*3/8:ih*3/8,scale=640:-2:flags=neighbor";
      const bd = Bun.spawnSync([
        ff,
        "-y",
        "-loglevel",
        "error",
        "-i",
        `${OUT}/${sc.id}-live-${mid}.png`,
        "-i",
        `${OUT}/${sc.id}-converged-${mid}.png`,
        "-filter_complex",
        `[0]split[a0][a1];[1]split[b0][b1];[a0]scale=640:-2[a];[b0]scale=640:-2[b];[a1]${crop}[ac];[b1]${crop}[bc];[a][b]hstack[top];[ac][bc]hstack[bot];[top][bot]vstack`,
        "-q:v",
        "3",
        `${BOARD}/rv3-${sc.id}.jpg`,
      ]);
      if (bd.exitCode !== 0) console.log(`  (board ${sc.id}: ffmpeg ${bd.stderr.toString().slice(0, 200)})`);
      await app.js(
        `(() => { document.body.classList.remove("hide-ui"); Object.assign(__bh.settings, { autoExposure: true, exposure: 0 }); __bh.forceScale?.(null); __bh.freeze(false); return 1; })()`,
      );
    }
    await Bun.write(`${OUT}/rv3.json`, `${JSON.stringify(results, null, 1)}\n`);
    for (const r of results as { want: string; converged: { converged: number; liveRaster: number } }[]) {
      if (r.want === "raster") expect(r.converged.liveRaster).toBe(FRAMES);
      else expect(r.converged.converged).toBe(FRAMES);
    }
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  }, 2_400_000);
});
