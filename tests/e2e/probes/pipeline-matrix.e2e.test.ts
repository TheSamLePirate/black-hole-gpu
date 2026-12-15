import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { App, E2E, stopServer } from "../lib/app";
import { J0_SCENE } from "../lib/j0-scene";

// probe-perf — the pipeline's matrix (PLAN-REGLAGES-MACHINES A2): each pass of the frame, in each environment of the first set (Q23),
// on the machine it runs on — its GPU time, the frame's, the memory alive by creator, the pipelines and kernels made, the compiles
// the environment asked for and their time. The figures are read, not judged (a measure — QA-08); the script
// `bun scripts/pipeline-matrix.ts --write` joins them to the passes' sites read in the code (pipeline-inventory) and writes the matrix
// into GRAPHICS-PIPELINE.md (annexe C).
//
// Each environment: set, its data and kernels awaited (capped: what is missing is said, the measure goes on and says it), then
//  - the whole frame: FRAMES frames touched with the profiler off — the GPU's completed frames' durations (__bh.gpu.frames()),
//    the intervals between new images;
//  - the passes: FRAMES frames profiled (prof.every = 1) — each pass's median; on Apple the render passes' stamps overlap (BH-API
//    `prof`): the compute passes' times are theirs, a render pass's is an interval;
//  - the memory: __bh.bench.vramCensus() (the address carries #vram), its total and its 12 largest creators;
//  - the compiles: compileReport() since the environment was set (count, cold, seconds) and the pipelines made (pipelineCensus).
//
// Witnesses (rule 3), WITNESS=1: negative — the first environment measured twice (A/A), its frame's p50 within 15 %; positive — the
// orbit's realtime blocks forced from 1 to 2 pixels (a quarter of the rays): the matrix must see the pass named "trace" fall by 30 %
// at least.
//
// Env: ENVS=a,b (the ids below; default all), FRAMES (60), MATRIX_MACHINE (the label, default the host name), MATRIX_OUT
// (default docs/progress/pipeline-matrix), DATA_MAX_S (60: the data's wait cap per environment).
// Duration: ~1 min per environment on this Mac (the data from the lab's cache).

interface Env {
  id: string;
  label: string;
  /** what the plan calls it (§4) */
  code: string;
  setup: string;
  /** a flight over the Earth: its data awaited, the autopilot holding height, heading and speed */
  earth?: boolean;
  /** the placed speed [m/s], the autothrottle's */
  spd?: number;
  /** where it is placed [°] (asserted when measured) */
  at?: [number, number];
}

const fly = (date: string, weather: string, clouds: number, lat: number, lon: number, h: number, hdg: number, spd: number) =>
  `__bh.game.setDate("${date}"); Object.assign(__bh.settings, { vessel: "f35", traffic: false, autosave: false, wind: 0, damage: false,
   crashSpeed: 1e9, f35Invulnerable: true, weather: "${weather}", earthClouds: ${clouds} });
   __bh.game.flyAt(${lat}, ${lon}, ${h}, ${hdg}, ${spd}); __bh.settings.shipMount = "cockpit";
   const c = __bh.camera; c.pilot.throttle = 0.6; c.pilot.engineNow = 0.6;`;
const scene = (name: string) => `__bh.preset(${JSON.stringify(name)});`;
// (Sam's steady flight, E2E-VOLS §5.4: a placing cuts the autopilots — engaged again until they hold (jetToggle refuses until the craft
// flies as a plane), the height and heading of the moment held, the autothrottle at the placed speed, the cockpit view reset. Without
// it the F-35 pitched up and the flight rows of 15 Dec measured mostly sky.)
const HOLD = (spd: number) => `(async () => {
  const c = __bh.camera, frame = () => new Promise((q) => requestAnimationFrame(q)); let note = "";
  for (let i = 0; i < 60; i++) {
    await frame();
    if (c.jetModes.alt === null) note = c.jetToggle("ap");
    if (c.jetModes.spd === null) note = c.jetToggle("athr");
    if (c.jetModes.alt !== null && c.jetModes.spd !== null && i >= 10) break;
  }
  const g = c.geoNow(); if (g) { c.jetModes.alt = g.alt; c.jetModes.hdg = g.track; }
  c.jetModes.spd = ${spd}; __bh.refresh(); c.viewReset();
  return { ap: c.jetModes.alt !== null, athr: c.jetModes.spd !== null, note }; })()`;
/** the flown craft's attitude when measured: pitch and bank [°], height over the sea [m] (null off a flight) */
const ATTITUDE = `(() => { const a = __bh.camera.attitudeNow(); if (a.pitch === undefined) return null;
  const g = __bh.camera.geoNow();
  return { pitchDeg: +(a.pitch * 57.2958).toFixed(1), bankDeg: +(a.bank * 57.2958).toFixed(1), altSea: Math.round(g?.alt ?? NaN),
    lat: +(g?.lat ?? NaN).toFixed(3), lon: +(g?.lon ?? NaN).toFixed(3) }; })()`;

const ENVS: Env[] = [
  { id: "orbit", code: "E-ORB", label: "low orbit, the Himalaya", setup: scene("Earth: the Himalaya from orbit") },
  {
    id: "high",
    code: "E-HAUT",
    label: "high flight, 9 km over the Alps",
    setup: fly("2026-07-10T11:00:00Z", "fair", 0.2, 45.85, 6.75, 9000, 200, 230),
    earth: true,
    spd: 230,
    at: [45.85, 6.75],
  },
  {
    id: "relief",
    code: "E-RELIEF",
    label: "low flight over the Alps",
    setup: fly("2026-07-10T11:00:00Z", "fair", 0, 45.85, 6.75, 2500, 200, 110),
    earth: true,
    spd: 110,
    at: [45.85, 6.75],
  },
  {
    id: "j0",
    code: "E-VILLE/E-MER",
    label: "J0 Toulon-Hyères, the coast",
    setup: fly(
      J0_SCENE.date,
      "fair",
      J0_SCENE.earthClouds,
      J0_SCENE.start[0],
      J0_SCENE.start[1],
      J0_SCENE.start[2],
      J0_SCENE.start[3],
      J0_SCENE.start[4],
    ),
    earth: true,
    spd: J0_SCENE.start[4],
    at: [J0_SCENE.start[0], J0_SCENE.start[1]],
  },
  {
    id: "sea",
    code: "E-MER",
    label: "sea at Tarifa",
    setup: fly("2026-07-10T10:00:00Z", "cloudy", 0.3, 36.1, -5.55, 900, 210, 200),
    earth: true,
    spd: 200,
    at: [36.1, -5.55],
  },
  {
    id: "night",
    code: "E-NUIT",
    label: "Paris by night, 600 m",
    setup: fly("2026-12-10T21:00:00Z", "fair", 0, 48.8584, 2.2945, 600, 90, 120),
    earth: true,
    spd: 120,
    at: [48.8584, 2.2945],
  },
  {
    id: "storm",
    code: "E-METEO",
    label: "a storm over Tarifa",
    setup: fly("2026-07-10T15:00:00Z", "storm", 0.9, 36.1, -5.55, 1500, 210, 180),
    earth: true,
    spd: 180,
    at: [36.1, -5.55],
  },
  { id: "moon", code: "E-ASTRE", label: "the Moon's plains", setup: scene("Moon: an afternoon on the plains") },
  { id: "jupiter", code: "E-ASTRE", label: "Jupiter from orbit", setup: scene("Jupiter: from orbit") },
  {
    id: "gargantua",
    code: "E-ESP",
    label: "Gargantua, the disk's close pass",
    setup: scene("Interstellar: along the disk (the film's close pass)"),
  },
];

/** this machine's thermal line (scripts/thermal.ts: pressure, GPU clock, temperatures), "" when it cannot say */
const thermal = () =>
  Bun.spawnSync(["bun", "scripts/thermal.ts"], { stderr: "pipe" })
    .stdout.toString()
    .split("\n")[0]!
    .replace(/^this Mac\s+/, "")
    .trim();
let thermalStart = "";
const FRAMES = Number(process.env.FRAMES ?? 60);
const DATA_MAX_S = Number(process.env.DATA_MAX_S ?? 60);
const MACHINE = process.env.MATRIX_MACHINE ?? hostname().replace(/\.local$/, "");
const OUT = process.env.MATRIX_OUT ?? "docs/progress/pipeline-matrix";
const WITNESS = process.env.WITNESS === "1";
const picked = process.env.ENVS ? process.env.ENVS.split(",") : null;
const list = picked ? ENVS.filter((e) => picked.includes(e.id)) : ENVS;

export interface MatrixEnv {
  id: string;
  code: string;
  label: string;
  /** what the wait left missing (empty: all in) */
  missing: string[];
  /** a flight's attitude when measured (a level flight, its view on the ground ahead: a pitch within ±10°) */
  attitude?: { pitchDeg: number; bankDeg: number; altSea: number; lat: number; lon: number } | null;
  frame: { gpuP50: number; gpuP95: number; ivP50: number; ivP95: number; n: number };
  passes: { label: string; ms: number; n: number }[];
  vram: { totalMiB: number; top: { label: string; count: number; mib: number }[] } | null;
  compiles: { count: number; cold: number; seconds: number; list: { label: string; seconds: number; cached: boolean }[] };
  pipelines: { pipelines: number; shaders: number; shaderKiB: number; ms: number } | null;
  scale: number;
  canvas: [number, number];
}

const KERNELS_IN =
  "(() => { const r = __bh.renderer, c = r.frameCompleteness(); return c.complete && c.standIns.length === 0 && !r.skyWaiting && r.sceneFresh; })()";
const COMPILING =
  "(() => { const c = __bh.renderer.frameCompleteness(); return [...c.compiling, ...c.standIns.map((s) => 'stand-in ' + s)].join(', ') || 'the waiting sky'; })()";

const MEASURE = `(async (frames) => {
  const r = __bh.renderer, frame = () => new Promise((res) => requestAnimationFrame(() => res(null)));
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
  const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))] : 0; };
  for (let i = 0; i < 20; i++) { __bh.touch(); await frame(); }
  // the whole frame, the profiler off
  r.prof.enabled = false;
  const f0 = __bh.gpu.frames().completedFrames;
  const iv = []; let tl = performance.now(), done = r.completedFrames;
  for (let i = 0; i < frames; i++) {
    __bh.touch(); await frame();
    const now = performance.now();
    if (r.completedFrames !== done) { iv.push((now - tl) / (r.completedFrames - done)); done = r.completedFrames; tl = now; }
  }
  const g = __bh.gpu.frames().durationsMs.slice(-Math.min(frames, __bh.gpu.frames().completedFrames - f0));
  // the passes, profiled
  r.prof.enabled = true; r.prof.every = 1; r.prof.reset();
  const all = {}; let seen = r.prof.frames; const t0 = performance.now(); let n = 0;
  while (n < frames && performance.now() - t0 < 30000) {
    __bh.touch(); await frame();
    if (r.prof.frames === seen) continue;
    seen = r.prof.frames; n++;
    for (const p of r.prof.table(1)) (all[p.label] ??= []).push(p.last);
  }
  r.prof.enabled = false; r.prof.every = 8;
  const passes = Object.entries(all).map(([label, v]) => ({ label, ms: +med(v).toFixed(3), n: v.length })).sort((a, b) => b.ms - a.ms);
  const census = __bh.bench.vramCensus ? __bh.bench.vramCensus(400) : null;
  const vram = census ? {
    totalMiB: +census.reduce((a, e) => a + e.mib, 0).toFixed(1),
    top: census.slice(0, 12).map((e) => ({ label: e.label, count: e.n, mib: +e.mib.toFixed(1) })),
  } : null;
  return {
    frame: { gpuP50: +q(g, 0.5).toFixed(2), gpuP95: +q(g, 0.95).toFixed(2), ivP50: +q(iv.slice(2), 0.5).toFixed(2), ivP95: +q(iv.slice(2), 0.95).toFixed(2), n: g.length },
    passes, vram,
    scale: devicePixelRatio,
    canvas: [document.querySelector('canvas')?.width ?? 0, document.querySelector('canvas')?.height ?? 0],
  };
})`;

describe.skipIf(!E2E)("the pipeline's matrix: each pass, each environment, this machine", () => {
  let app: App;
  const rows: MatrixEnv[] = [];
  beforeAll(async () => {
    mkdirSync(`${OUT}/${MACHINE}`, { recursive: true });
    thermalStart = thermal();
    app = await App.boot({ width: 1600, height: 1000, hash: `scene=game:artemis&vram`, tiles: true });
    await app.waitFor("__bh.camera && __bh.renderer.firstFrameDoneAt > 0", 120_000);
  }, 300_000);
  afterAll(() => {
    if (rows.length) {
      const day = new Date().toISOString().slice(0, 10);
      const commit = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"]).stdout.toString().trim();
      const file = `${OUT}/${MACHINE}/matrix-${day}.json`;
      // (the machine's thermal state at the start and the end — scripts/thermal.ts: a measure under pressure is a map, not a verdict)
      const thermalEnd = thermal();
      writeFileSync(
        file,
        JSON.stringify(
          { machine: MACHINE, commit, at: new Date().toISOString(), frames: FRAMES, thermal: [thermalStart, thermalEnd], envs: rows },
          null,
          1,
        ),
      );
      console.log(`  written: ${file}`);
    }
    app?.close();
    stopServer();
  });

  const measureEnv = async (e: Env): Promise<MatrixEnv> => {
    const missing: string[] = [];
    // (E2E-VOLS rule 3: the craft changed first, fleet.active awaited, then placed — the first change to a plane lines it up on a
    // runway after a placing made before it; the 15 Dec rows placed before measured a Ranger or the F-35 at Le Bourget)
    // (E2E-VOLS §5.3: frozen, the change applied by 5 steps — its runway's line-up done before the placing —, placed, 10 steps in the
    // air as a plane — the holds accepted —, then the clock back)
    if (e.earth) {
      await app.js(`(() => { __bh.freeze(true); __bh.settings.vessel = "f35"; __bh.settings.flightMode = "plane";
        for (let i = 0; i < 5; i++) __bh.step(1 / 30); return 1; })()`);
      if ((await app.waitOptional(`__bh.fleet.active === "f35"`, 30_000)) === null)
        missing.push(`the F-35 not active at 30 s (${await app.js<string>("String(__bh.fleet.active)")})`);
    }
    const since = await app.js<number>(
      `(() => { const t = performance.now(); ${e.setup} ${e.earth ? "for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.freeze(false);" : ""} return t; })()`,
    );
    const hold = async () => {
      if (!e.earth) return;
      const h = await app.js<{ ap: boolean; athr: boolean; note: string }>(HOLD(e.spd ?? 200));
      if (!h.ap || !h.athr) missing.push(`autopilot ${h.ap} / autothrottle ${h.athr} — ${h.note}`);
    };
    await hold();
    // (the kernels first, then the data; capped and said — complete: nothing compiling, no stand-in, no waiting sky; compileReport's
    // pending alone reads 0 before the water's, the ground's rays' and the stars' kernels are asked — A1, 15 Dec 2026)
    const kernels = await app.waitOptional(KERNELS_IN, 240_000);
    if (kernels === null) missing.push(`kernels still compiling at 240 s: ${await app.js<string>(COMPILING)}`);
    if (e.earth) {
      const data = await app.waitOptional("__bh.renderer.earthSettled", DATA_MAX_S * 1000);
      if (data === null) missing.push(`Earth data not settled at ${DATA_MAX_S} s`);
    } else await Bun.sleep(2000);
    // (the data in may have asked kernels again: once more, shorter)
    if ((await app.waitOptional(KERNELS_IN, 60_000)) === null && kernels !== null)
      missing.push(`kernels asked after the data, still compiling at 60 s: ${await app.js<string>(COMPILING)}`);
    const attitude = await app.js<MatrixEnv["attitude"]>(ATTITUDE);
    // (the place asserted — E2E-VOLS §7: a test over Chamonix measured a hull on the stars): the F-35 flown, near its placing
    if (e.earth && e.at && attitude) {
      const craft = await app.js<string>("String(__bh.fleet.active)");
      const off = Math.hypot(attitude.lat - e.at[0], (attitude.lon - e.at[1]) * Math.cos((e.at[0] * Math.PI) / 180)) * 111;
      if (craft !== "f35" || off > 60)
        missing.push(`placed wrong: ${craft} at ${attitude.lat}, ${attitude.lon} (${off.toFixed(0)} km off)`);
    }
    const m = await app.js<Omit<MatrixEnv, "id" | "code" | "label" | "missing" | "compiles" | "pipelines" | "attitude">>(
      `${MEASURE}(${FRAMES})`,
    );
    const compiles = await app.js<MatrixEnv["compiles"]>(`(() => {
      const r = __bh.renderer.compileReport(); const mine = r.compiles.filter((c) => c.startedAt >= ${since});
      return { count: mine.length, cold: mine.filter((c) => !c.cached).length, seconds: +mine.reduce((a, c) => a + c.seconds, 0).toFixed(1), list: mine.map((c) => ({ label: c.pipeline + " · " + c.key, seconds: +c.seconds.toFixed(2), cached: c.cached })) };
    })()`);
    const pipelines = await app.js<MatrixEnv["pipelines"]>(`(() => {
      const c = __bh.renderer.pipelineCensus(${since});
      return c ? { pipelines: c.pipelines, shaders: c.shaders, shaderKiB: +c.shaderKiB.toFixed(0), ms: Math.round(c.ms) } : null;
    })()`);
    return { id: e.id, code: e.code, label: e.label, missing, attitude, ...m, compiles, pipelines };
  };

  for (const e of list)
    test(`${e.id}: ${e.label}`, async () => {
      const row = await measureEnv(e);
      rows.push(row);
      const top = row.passes
        .slice(0, 6)
        .map((p) => `${p.label} ${p.ms}`)
        .join(" · ");
      console.log(
        `  ${e.id}: GPU p50 ${row.frame.gpuP50} / p95 ${row.frame.gpuP95} ms, images p50 ${row.frame.ivP50} ms; VRAM ${row.vram?.totalMiB ?? "?"} MiB; compiles ${row.compiles.count} (${row.compiles.cold} cold, ${row.compiles.seconds} s)${row.attitude ? `; pitch ${row.attitude.pitchDeg}°, bank ${row.attitude.bankDeg}°, ${row.attitude.altSea} m over the sea` : ""}${row.missing.length ? ` — MISSING: ${row.missing.join("; ")}` : ""}`,
      );
      console.log(`    passes: ${top}`);
      await app.shot(`${OUT}/${MACHINE}/${e.id}.png`);
      expect(row.passes.length).toBeGreaterThan(0);
    }, 420_000);

  test.skipIf(!WITNESS)(
    "witnesses: A/A back to back on the first environment; the orbit's trace pass cut by blocks of 2 pixels",
    async () => {
      // (back to back: the first environment's own row came right after the boot, its data and the other kernels still coming —
      // kerr-mini, 15 Dec 2026: orbit 22.3 then 17.2 ms at the run's end; the A/A compares two measures in a row)
      const first = list[0]!;
      const once = await measureEnv(first);
      const again = await measureEnv(first);
      const a = once.frame.gpuP50,
        b = again.frame.gpuP50;
      console.log(`  A/A ${first.id}: ${a} → ${b} ms (images ${once.frame.ivP50} → ${again.frame.ivP50} ms)`);
      expect(Math.abs(b - a) / Math.max(a, 1e-3)).toBeLessThan(0.15);
      const orbit = ENVS.find((x) => x.id === "orbit")!;
      await app.js(`(__bh.settings.realtimeSubsampling = 1, true)`);
      const base = await measureEnv(orbit);
      await app.js(`(__bh.settings.realtimeSubsampling = 2, __bh.touch(), true)`);
      await Bun.sleep(1000);
      const light = await app.js<{ passes: { label: string; ms: number }[] }>(`${MEASURE}(${FRAMES})`);
      await app.js(`(__bh.settings.realtimeSubsampling = "auto", __bh.touch(), true)`);
      const tr = (ps: { label: string; ms: number }[]) => ps.find((p) => p.label === "trace")?.ms ?? 0;
      console.log(`  positive: trace ${tr(base.passes)} → ${tr(light.passes)} ms with blocks of 2 pixels (a quarter of the rays)`);
      expect(tr(base.passes)).toBeGreaterThan(0);
      expect(tr(light.passes)).toBeLessThan(tr(base.passes) * 0.7);
    },
    900_000,
  );
});
