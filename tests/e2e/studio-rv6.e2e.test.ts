import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { convergeOptions, type StudioTier, TIERS } from "../../src/studio/tiers";
import { VIDEO_RATES } from "../../src/video";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// PLAN-RENDU-VIDEO-AAA RV6 — the Maximal tier's levers (D3), each alone then together, on the F-35 flown over the Golden Gate (raster:
// the ground, the sea, the bridge; no IGN) and on Gargantua (traced):
// A. Render › Video: Maximal sets its new fields (8 sub-images, water and clouds at full rate) and says so; Balanced's ratio 2 is now
//    drawn whole at 1080p (3840 × 2160, within the film's raster budget).
// B. Golden Gate, 1920×1080, FRAMES frames each: Quick; Balanced (its true ratio 2: the canvas's memory counted — #vram —, the raster
//    drawn every frame, no refusal); Balanced + 8 sub-images; the same with the shutter shut (the witness: the sub-images at one
//    instant — no blur, its grain higher); Balanced + full rate (the water's own kernel compiled before the first frame); Maximal.
//    Each film's time, its ground's grain, its sea's horizontal/vertical detail; after them the renderer's rhythm and budget the game's.
// C. Gargantua: Quick + 8 sub-images (live traced frames accumulated) and Maximal (its converged frames keep one instant: sub 1).
// Boards: docs/progress/rendu-video/rv6-golden-gate.jpg (Balanced, + sub-images, + full rate, Maximal; then a 4× crop of the centre),
// rv6-golden-gate-blur.jpg (sub-images shutter shut | open, the ground), rv6-golden-gate-sea.jpg (the sea, half | full rate, ×3),
// rv6-gargantua.jpg. Duration: ~20–25 min on this Mac. RV6_PART=A,B,C picks parts; RV6_RUNS the runs of B.
// Done when: the dialog's fields follow Maximal; every film is whole, its quality as asked (ratio 2 at 1080p, the sub-images, the full
// rate), the raster never idle; the sub-images blur (grain lower than shut); the full rate's kernel compiled and waited for; the
// renderer's water and clouds rhythm and raster budget the game's after; Gargantua's converged frames one instant; no GPU error.

afterAll(stopServer);
const OUT = process.env.RV6_OUT ?? "remote-results/studio-rv6";
const BOARD = "docs/progress/rendu-video";
mkdirSync(OUT, { recursive: true });
mkdirSync(BOARD, { recursive: true });
const W = 1600;
const H = 900;
const FW = 1920;
const FH = 1080;
const FRAMES = 6;
const FILM_CAP_S = 1800;
const PARTS = (process.env.RV6_PART ?? "A,B,C").split(",");

type Px = { width: number; height: number; channels: number; data: Uint8Array | Uint8ClampedArray };
const lumOf = (p: Px) => (x: number, y: number) => {
  const k = (y * p.width + x) * p.channels;
  return 0.2126 * p.data[k]! + 0.7152 * p.data[k + 1]! + 0.0722 * p.data[k + 2]!;
};
/** the image's grain in a box: each pixel's luminance against its 3 × 3 neighbourhood's mean, averaged (0–255) — a smeared image less */
const grain = (p: Px, box: [number, number, number, number]) => {
  const lum = lumOf(p);
  let sum = 0;
  let n = 0;
  for (let y = Math.max(1, box[1]); y < Math.min(p.height - 1, box[3]); y++)
    for (let x = Math.max(1, box[0]); x < Math.min(p.width - 1, box[2]); x++) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m += lum(x + dx, y + dy);
      sum += Math.abs(lum(x, y) - m / 9);
      n++;
    }
  return +(sum / Math.max(n, 1)).toFixed(3);
};
/** the detail across and along a box: the mean luminance step to the next pixel in x, in y, and their ratio — a half-rate water copies
 *  a pixel to the one beside it in x (its checkerboard's pair): less detail across */
const axes = (p: Px, box: [number, number, number, number]) => {
  const lum = lumOf(p);
  let dx = 0;
  let dy = 0;
  let n = 0;
  for (let y = box[1]; y < Math.min(p.height - 1, box[3]); y++)
    for (let x = box[0]; x < Math.min(p.width - 1, box[2]); x++) {
      dx += Math.abs(lum(x + 1, y) - lum(x, y));
      dy += Math.abs(lum(x, y + 1) - lum(x, y));
      n++;
    }
  return { dx: +(dx / n).toFixed(3), dy: +(dy / n).toFixed(3), hv: +(dx / Math.max(dy, 1e-9)).toFixed(3) };
};

const GG_UTC = "2026-07-10T19:30:00Z";
const PLAYER = { motionBlur: 0, dof: false, lensFlare: 0, detailReach: "far", lookProfile: "auto" };
const FILM_BASE = `{ earthRasterShading: "every", pixelRatio: 1, dynamicResolution: false, pathInView: false, hudPath: false,
  traffic: false, autosave: false, wind: 0, damage: false, crashSpeed: 1e9, f35Invulnerable: true, f35AutoProtect: false,
  weather: "fair", earthClouds: true, ...${JSON.stringify(PLAYER)} }`;
const FLY = `__bh.game.flyAt(37.795, -122.478, 260, 2, 140); __bh.freeze(true); __bh.settings.shipMount = "cockpit"; __bh.refresh();
  __bh.camera.viewReset(); for (let i = 0; i < 45; i++) __bh.step(1 / 30); __bh.camera.viewReset();`;
const GG = {
  id: "golden-gate",
  label: "F-35 au-dessus du Golden Gate, cockpit, 260 m sol, 140 m/s (raster)",
  setup: `Object.assign(__bh.settings, { vessel: "f35" }); __bh.game.setDate("${GG_UTC}");
    for (let i = 0; i < 400 && __bh.fleet.active !== "f35"; i++) await new Promise((q) => setTimeout(q, 25));
    Object.assign(__bh.settings, ${FILM_BASE}); ${FLY}`,
  again: FLY,
  tiles: true,
};
const GARG = {
  id: "gargantua",
  label: "Gargantua et l'Endurance (traceur seul)",
  setup: `__bh.preset("Interstellar: the Endurance before Gargantua"); Object.assign(__bh.settings, ${FILM_BASE});`,
  again: "",
  tiles: false,
};

type Report = {
  running: boolean;
  frames: number;
  width: number;
  height: number;
  render: [number, number];
  shown: [number, number];
  error: string | null;
  wallS: number;
  quality: {
    ratio: number;
    scale: number;
    ratioLowered: boolean;
    spp: number;
    shutter: number;
    subframes: number;
    rasterBudget: number;
    canvasPixels: number;
    memoryFallback: string | null;
    fullRate: boolean;
  };
  preroll: { ms: number; waits: string[]; incomplete: string[] };
  held: Record<string, unknown>;
  log: { sub?: number; still?: unknown; standIns: string[]; incomplete: string[] }[];
  summary: { median: number; p95: number; converged: number; convergeMs: number; incomplete: number; standIns: number };
};

/** B's runs: a name, its tier, the fields changed */
const RUNS: [string, StudioTier, Record<string, unknown>][] = [
  ["quick", "quick", {}],
  ["balanced", "balanced", {}],
  ["sub8", "balanced", { subframes: 8 }],
  ["sub8-shut", "balanced", { subframes: 8, shutter: 0 }],
  ["full", "balanced", { fullRate: true }],
  ["maximal", "maximal", {}],
];
const RUN_LIST = process.env.RV6_RUNS?.split(",");

describe.skipIf(!E2E)("RV6 — the Maximal tier's levers", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: W, height: H, hash: "scene=game:artemis&vram", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => app?.close());
  const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
  const results: Record<string, unknown> = {};

  /** the scene posed, its data and compiles in, its exposure fixed — `ev` given: that one (the same image scale for every run) */
  const pose = async (sc: typeof GG, ev?: number) => {
    await app.js(
      `(async () => { document.body.classList.remove("hide-ui"); Object.assign(__bh.settings, { autoExposure: true, exposure: 0 });
        ${sc.setup} __bh.freeze(true); __bh.forceScale?.(1); __bh.touch(); return 1; })()`,
    );
    if (sc.tiles) {
      await app.dataSettled(`RV6 ${sc.id}`, { maxMs: 90_000 }).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
      if (sc.again) {
        await app.js(`(async () => { ${sc.again} __bh.freeze(true); __bh.touch(); return 1; })()`);
        await app
          .dataSettled(`RV6 ${sc.id} (again)`, { maxMs: 60_000 })
          .catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
      }
    }
    await app.settled(120_000);
    return app.js<number>(`(async () => { const f = () => new Promise((q) => requestAnimationFrame(q));
      for (let i = 0; i < 20; i++) { __bh.touch(); await f(); }
      __bh.renderer.settleExposure?.(); const ev = ${ev ?? "__bh.renderer.ev(__bh.settings)"};
      Object.assign(__bh.settings, { autoExposure: false, exposure: ev }); document.body.classList.add("hide-ui");
      for (let i = 0; i < 30; i++) { __bh.touch(); await f(); } return ev; })()`);
  };
  const unpose = () =>
    app.js(
      `(() => { document.body.classList.remove("hide-ui"); Object.assign(__bh.settings, { autoExposure: true, exposure: 0 }); __bh.forceScale?.(null); return 1; })()`,
    );
  /** the film done (started by __bh.studio.start): its report; meanwhile the page's GPU memory's peak [MiB] and the raster's state each
   *  second (idle once: when, why) */
  const waitFilm = async (what: string, frames: number) => {
    const t0 = performance.now();
    let peak = 0;
    const idle: string[] = [];
    for (;;) {
      await Bun.sleep(1000);
      const st = await app.js<
        Report | { running: true; frame: number; waiting?: string; vram: number; raster: { primary: boolean; reason?: string } } | null
      >(`(() => { const s = __bh.studio.state(); if (!s?.running) return s;
          const v = __bh.bench.vram?.(); const t = __bh.renderer.terrainRasterStats;
          return { ...s, vram: v ? v.mib : 0, raster: { primary: !!t.primary, reason: t.reason } }; })()`);
      const s = (performance.now() - t0) / 1000;
      if (st && !st.running) return { rep: st as Report, peak: Math.round(peak), idle };
      const r = st as { frame?: number; waiting?: string; vram?: number; raster?: { primary: boolean; reason?: string } } | null;
      peak = Math.max(peak, r?.vram ?? 0);
      if (r?.raster && !r.raster.primary && (r.frame ?? 0) > 0) idle.push(`${r.frame}:${r.raster.reason ?? "?"}`);
      if (s > FILM_CAP_S) {
        await app.js("__bh.studio.stop()");
        throw new Error(`${what}: not done in ${FILM_CAP_S} s`);
      }
      await app.progress(
        `${what} · image ${(r?.frame ?? 0) + 1} / ${frames}${r?.waiting ? ` · ${r.waiting}` : ""} · ${Math.round(r?.vram ?? 0)} Mio · ${s.toFixed(0)} s`,
      );
    }
  };
  /** the Studio's job for a tier (the render dialog's mapping: renderdialog.ts runVideo, studio/tiers.ts), fields changed by `extra` */
  const jobFor = (tier: StudioTier, extra: Record<string, unknown> = {}, frames = FRAMES) => {
    const q = TIERS[tier];
    return {
      width: FW,
      height: FH,
      fps: 24,
      frames,
      keep: [0, frames - 1],
      sound: false,
      shutter: q.shutter,
      waitCapS: 30,
      subsampling: q.subsampling,
      ratio: q.ratio,
      wait: q.wait,
      converge: typeof q.traced === "number" ? convergeOptions(q.traced, q.integrator) : null,
      view: q.detailReach ? { detailReach: q.detailReach } : {},
      rate: VIDEO_RATES[q.bitrate],
      subframes: q.subframes,
      fullRate: q.fullRate,
      ...extra,
    };
  };
  /** a film of a scene: started, waited for, its kept frames saved; its numbers */
  const film = async (sc: typeof GG, name: string, tier: StudioTier, extra: Record<string, unknown>, frames = FRAMES) => {
    const vram0 = await app.js<number>("Math.round(__bh.bench.vram?.()?.mib ?? 0)");
    const started = await app.js<boolean>(`__bh.studio.start(${JSON.stringify(jobFor(tier, extra, frames))})`);
    expect(started).toBe(true);
    const { rep, peak, idle } = await waitFilm(`${sc.id} ${name}`, frames);
    for (const k of [0, frames - 1]) {
      const b64 = await app.js<string>(`__bh.studio.framePng(${k})`);
      await Bun.write(
        `${OUT}/${sc.id}-${name}-${k}.png`,
        Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
      );
    }
    const last = readPng(new Uint8Array(await Bun.file(`${OUT}/${sc.id}-${name}-${frames - 1}.png`).arrayBuffer()));
    const w = last.width;
    const h = last.height;
    return {
      rep,
      r: {
        scene: sc.id,
        run: name,
        size: [rep.width, rep.height],
        render: rep.render,
        shown: rep.shown,
        quality: rep.quality,
        preroll: rep.preroll,
        wallS: rep.wallS,
        median: rep.summary.median,
        p95: rep.summary.p95,
        converged: rep.summary.converged,
        convergeMs: rep.summary.convergeMs,
        incomplete: rep.summary.incomplete,
        standIns: [...new Set(rep.log.flatMap((f) => f.standIns))],
        sub: rep.log.map((f) => f.sub ?? 1),
        vram0,
        vramPeak: peak,
        rasterIdle: idle,
        // (the ground: the slope with its trees and houses right of the cockpit's frame, no HUD; the sea: the bay left of the bridge,
        //  under the far hills, between the radar, THR and the pitch ladder — boxes read on the frames of 5 Dec, the first ones fixed)
        grainLow: grain(last, [Math.round(w * 0.58), Math.round(h * 0.74), Math.round(w * 0.84), Math.round(h * 0.89)]),
        sea: axes(last, [Math.round(w * 0.3125), Math.round(h * 0.67), Math.round(w * 0.4375), Math.round(h * 0.795)]),
        error: rep.error,
      },
    };
  };
  /** a board: the frames side by side (480 px wide each), then a crop of each (scaled to 480 px wide) */
  const board = (out: string, files: string[], crop = "crop=iw/4:ih/4:iw*0.36:ih*0.48,scale=480:270:flags=neighbor") => {
    const ins = files.flatMap((f) => ["-i", f]);
    const top = files.map((_, i) => `[${i}]split[a${i}][b${i}];[a${i}]scale=480:270[w${i}];[b${i}]${crop}[c${i}]`).join(";");
    const fc = `${top};${files.map((_, i) => `[w${i}]`).join("")}hstack=${files.length}[t];${files.map((_, i) => `[c${i}]`).join("")}hstack=${files.length}[b];[t][b]vstack`;
    const bd = Bun.spawnSync([ff, "-y", "-loglevel", "error", ...ins, "-filter_complex", fc, "-q:v", "3", out]);
    if (bd.exitCode !== 0) console.log(`  (board ${out}: ffmpeg ${bd.stderr.toString().slice(0, 300)})`);
  };

  test("the Maximal tier's levers: the dialog, each lever alone then together, the traced frames", async () => {
    const runs = RUNS.filter(([n]) => !RUN_LIST || RUN_LIST.includes(n));
    const steps: string[] = [];
    if (PARTS.includes("A")) steps.push("A · Maximal dans Rendu › Vidéo");
    if (PARTS.includes("B")) steps.push(...runs.map(([n]) => `B · Golden Gate : ${n}`), "B · après : le rythme et le budget du jeu");
    if (PARTS.includes("C")) steps.push("C · Gargantua : rapide + 8 sous-images", "C · Gargantua : maximal (2 images convergées)");
    app.steps(steps);

    if (PARTS.includes("A")) {
      await app.scenario("RV6 · les leviers du Maximal, dialogue");
      await app.step("A · Maximal dans Rendu › Vidéo");
      const f = await app.js<Record<string, Record<string, string>>>(`(() => {
        const $ = (id) => document.getElementById(id);
        const set = (id, v) => { const e = $(id); e.value = v; e.dispatchEvent(new Event("change")); };
        const read = () => ({ ratio: $("v-ratio").value, sub: $("v-subimg").value, full: $("v-fullrate").value, note: $("v-tier-note").textContent });
        set("r-res", "Full HD 1920×1080");
        const out = {};
        for (const t of ["quick", "balanced", "maximal"]) { set("v-tier", t); out[t] = read(); }
        set("v-tier", "maximal"); set("v-subimg", "4"); out.edited = { tier: $("v-tier").value };
        set("v-subimg", "8"); out.back = { tier: $("v-tier").value };
        set("v-tier", "quick");
        return out; })()`);
      console.log(`  RV6 dialog ${JSON.stringify(f)}`);
      results.dialog = f;
      const ok =
        f.quick!.sub === "1" &&
        f.quick!.full === "game" &&
        f.balanced!.sub === "1" &&
        f.maximal!.sub === "8" &&
        f.maximal!.full === "full" &&
        /3840 × 2160/.test(f.balanced!.note ?? "") &&
        !/budget/.test(f.balanced!.note ?? "") &&
        /8 /.test(f.maximal!.note ?? "") &&
        f.edited!.tier === "custom" &&
        f.back!.tier === "maximal";
      await app.stepDone(
        `équilibré : ${f.balanced!.note} | maximal : ${f.maximal!.note} · retouche → ${f.edited!.tier}, remise → ${f.back!.tier}`,
        ok,
      );
      expect(ok).toBe(true);
    }

    if (PARTS.includes("B")) {
      await app.scenario(`RV6 · ${GG.label}`);
      const rows: Record<string, unknown>[] = [];
      let ev: number | undefined;
      for (const [name, tier, extra] of runs) {
        await app.step(`B · Golden Gate : ${name}`);
        ev = await pose(GG, ev);
        const { rep, r } = await film(GG, name, tier, extra);
        rows.push(r);
        console.log(`  RV6 ${JSON.stringify(r)}`);
        const q = rep.quality;
        const want = { ...TIERS[tier], ...extra } as { ratio: number; subframes: number; fullRate: boolean };
        const ok =
          rep.frames === FRAMES &&
          !rep.error &&
          r.rasterIdle.length === 0 &&
          q.memoryFallback === null &&
          q.subframes === want.subframes &&
          q.fullRate === want.fullRate &&
          // (ratio 2 at 1080p now drawn whole: 3840 × 2160)
          (want.ratio < 2 || (q.ratio === 2 && rep.render[0] === 3840)) &&
          r.sub.every((k) => k === want.subframes) &&
          rep.summary.incomplete === 0;
        await app.stepDone(
          `rendu ${rep.render.join("×")} (ratio ${q.ratio}) · ${q.subframes} sous-image(s)${q.fullRate ? " · pleine cadence" : ""} · ${rep.wallS} s, médiane ${r.median} ms, p95 ${r.p95} ms · avant la 1ʳᵉ ${rep.preroll.ms} ms${rep.preroll.waits.length ? ` (${rep.preroll.waits.slice(0, 2).join(", ")})` : ""} · mémoire ${r.vram0} → ${r.vramPeak} Mio · grain sol ${r.grainLow} · mer x/y ${r.sea.hv}${r.rasterIdle.length ? ` · raster au repos ${r.rasterIdle.join(" ")}` : ""}${rep.error ? ` — ${rep.error}` : ""}`,
          ok,
        );
        expect(ok).toBe(true);
        await unpose();
      }
      results.goldenGate = rows;
      await app.step("B · après : le rythme et le budget du jeu");
      const after = await app.js<Record<string, unknown>>(
        `(() => { const r = __bh.renderer; return { water: r.waterFullRate, csm: r.csmEvery, clv: r.clvEvery, budget: r.rasterMaxPixels, played: __bh.studio.played(), motionBlur: __bh.settings.motionBlur }; })()`,
      );
      results.after = after;
      const backOk =
        after.water === false &&
        after.csm === 4 &&
        after.clv === 4 &&
        after.budget === 4_194_304 &&
        after.played === null &&
        after.motionBlur === 0;
      await app.stepDone(JSON.stringify(after), backOk);
      expect(backOk).toBe(true);
      const by = (n: string) => rows.find((x) => x.run === n) as { grainLow: number; sea: { hv: number } } | undefined;
      // (the sub-images' witness: shut, at one instant — no blur —; open, the ground smeared)
      if (by("sub8") && by("sub8-shut")) {
        console.log(`  RV6 blur: grain sol ${by("sub8-shut")!.grainLow} obturateur fermé → ${by("sub8")!.grainLow} à 180°`);
        expect(by("sub8")!.grainLow).toBeLessThan(by("sub8-shut")!.grainLow);
      }
      const have = (n: string) => Bun.file(`${OUT}/golden-gate-${n}-${FRAMES - 1}.png`).size > 0;
      const pick = ["balanced", "sub8", "full", "maximal"].filter(have);
      if (pick.length >= 2)
        board(
          `${BOARD}/rv6-golden-gate.jpg`,
          pick.map((n) => `${OUT}/golden-gate-${n}-${FRAMES - 1}.png`),
        );
      if (have("sub8") && have("sub8-shut"))
        board(
          `${BOARD}/rv6-golden-gate-blur.jpg`,
          ["sub8-shut", "sub8"].map((n) => `${OUT}/golden-gate-${n}-${FRAMES - 1}.png`),
          "crop=iw*0.26:ih*0.15:iw*0.58:ih*0.74,scale=480:300:flags=neighbor",
        );
      if (have("balanced") && have("full"))
        board(
          `${BOARD}/rv6-golden-gate-sea.jpg`,
          ["balanced", "full"].map((n) => `${OUT}/golden-gate-${n}-${FRAMES - 1}.png`),
          "crop=iw/8:ih/8:iw*0.3125:ih*0.67,scale=480:270:flags=neighbor",
        );
    }

    if (PARTS.includes("C")) {
      await app.scenario(`RV6 · ${GARG.label}`);
      const rows: Record<string, unknown>[] = [];
      await app.step("C · Gargantua : rapide + 8 sous-images");
      let ev = await pose(GARG);
      {
        const { rep, r } = await film(GARG, "quick-sub8", "quick", { subframes: 8 });
        rows.push(r);
        console.log(`  RV6 ${JSON.stringify(r)}`);
        const ok = rep.frames === FRAMES && !rep.error && r.sub.every((k) => k === 8);
        await app.stepDone(
          `${rep.wallS} s, médiane ${r.median} ms · sous-images ${r.sub.join(",")}${rep.error ? ` — ${rep.error}` : ""}`,
          ok,
        );
        expect(ok).toBe(true);
        await unpose();
      }
      await app.step("C · Gargantua : maximal (2 images convergées)");
      ev = await pose(GARG, ev);
      {
        const { rep, r } = await film(GARG, "maximal", "maximal", {}, 2);
        rows.push(r);
        console.log(`  RV6 ${JSON.stringify(r)}`);
        // (a converged traced frame keeps its one instant: sub 1, converged)
        const ok = rep.frames === 2 && !rep.error && r.sub.every((k) => k === 1) && rep.summary.converged === 2;
        await app.stepDone(
          `${rep.wallS} s · ${rep.summary.converged} convergées (médiane ${rep.summary.convergeMs} ms) · sous-images ${r.sub.join(",")}${rep.error ? ` — ${rep.error}` : ""}`,
          ok,
        );
        expect(ok).toBe(true);
        await unpose();
      }
      results.gargantua = rows;
      const files = [`${OUT}/gargantua-quick-sub8-${FRAMES - 1}.png`, `${OUT}/gargantua-maximal-1.png`].filter((f) => Bun.file(f).size > 0);
      if (files.length === 2) board(`${BOARD}/rv6-gargantua.jpg`, files, "crop=iw/4:ih/4:iw*0.5:ih*0.06,scale=480:270:flags=neighbor");
    }
    await Bun.write(`${OUT}/rv6.json`, `${JSON.stringify(results, null, 1)}\n`);
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  }, 4_800_000);
});
