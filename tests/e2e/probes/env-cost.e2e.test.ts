import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { KNOBS } from "../../../src/quality/knobs";
import { App, E2E, stopServer } from "../lib/app";
import { ENVS, type Env, KERNELS_IN, placeEnv } from "../lib/environments";

// probe-perf — the cost bench v2 (PLAN-REGLAGES-MACHINES D2 = RM2, 15 Dec 2026): in each environment of §4 (the matrix's views,
// tests/e2e/lib/environments.ts), what each PRECISION knob costs the whole frame on this machine — only those: Sam's D6, precision
// alone gives way by itself, content never. Each knob between a lighter value and the game's own, alternated A B B A (the machine's
// heat and clocks drift on both alike), each value applied once first (its kernels compiled, its data in), the governors that would
// absorb the change pinned (dynamic resolution off, the realtime blocks fixed but when they are the knob). The frame: the GPU's
// completed frames' durations (__bh.gpu.frames(), the profiler off), median and 95th centile.
//
// Witnesses (rule 3): negative — A/A, the two A measures of every knob: their gap is the bench's noise, written beside each cost;
// positive — the render scale halved (pixelRatio ×0.5: a quarter of the pixels) must cut the frame by 30 % at least in the first
// environment measured.
//
// What it learns: passing, a sheet per machine — for each environment and knob, the frame's p50/p95 at both values, the saving and
// the noise —, the data D3's optimiser reads; failing, the positive witness not seen (the bench blind) or an environment not set.
// Env: ENVS=a,b (default all), FRAMES (60), COST_MACHINE (the label, default the host's name), COST_OUT (default
// docs/progress/reglages-machines/couts-env), DATA_MAX_S (60). Duration: ~2–3 min per environment (four measures a knob).

type Value = number | boolean | string;
/** a precision knob: its lighter value and the game's own (the heavier, its default) */
type Probe = [key: string, light: Value, heavy: Value];

const ALL: Probe[] = [
  ["pixelRatio", 0.75, 1],
  ["denoise", false, true],
  ["motionDetail", "off", "low"],
];
// (realtimeSubsampling's values: the pinned blocks and one step coarser — set when measured)
const TRACED: Probe[] = [
  ["realtimeSubsampling", 0, 0],
  ["realtimeEps", 0.2, 0.12],
  ["realtimeSteps", 200, 300],
];
const RASTER: Probe[] = [
  ["earthRasterShading", "quarter", "half"],
  ["earthRasterScale", 0.6, 0.75],
  // (the ratio's second step — D's big e2e, 15 Dec 2026: kerr-mini at Tarifa held its floor only at 0.6; the optimiser's ladder)
  ["pixelRatio", 0.6, 1],
];
const probesOf = (e: Env): Probe[] => [
  ...ALL,
  ...(e.earth ? RASTER : TRACED),
  // ("performance": the lighter detail — "low", probed until 15 Dec 2026, is no value of CLOUD_DETAILS: its « −11.7 ms » measured a
  // value the game does not have)
  ...(e.id === "storm" ? ([["cloudDetail", "performance", "balanced"]] as Probe[]) : []),
  ...(e.id === "gargantua" ? ([["farFieldLut", true, false]] as Probe[]) : []),
];

const FRAMES = Number(process.env.FRAMES ?? 60);
const DATA_MAX_S = Number(process.env.DATA_MAX_S ?? 60);
const MACHINE = process.env.COST_MACHINE ?? hostname().replace(/\.local$/, "");
const OUT = process.env.COST_OUT ?? "docs/progress/reglages-machines/couts-env";
const picked = process.env.ENVS ? process.env.ENVS.split(",") : null;
const list = picked ? ENVS.filter((e) => picked.includes(e.id)) : ENVS;

/** the whole frame, the profiler off: the GPU's completed frames [ms] */
const FRAME = `(async (frames) => {
  const r = __bh.renderer, frame = () => new Promise((res) => requestAnimationFrame(() => res(null)));
  const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))] : 0; };
  r.prof.enabled = false;
  for (let i = 0; i < 15; i++) { __bh.touch(); await frame(); }
  const f0 = __bh.gpu.frames().completedFrames;
  for (let i = 0; i < frames; i++) { __bh.touch(); await frame(); }
  const g = __bh.gpu.frames().durationsMs.slice(-Math.min(frames, __bh.gpu.frames().completedFrames - f0));
  return { p50: +q(g, 0.5).toFixed(2), p95: +q(g, 0.95).toFixed(2), n: g.length };
})`;
/** the governors pinned: what they would do with a knob's change is not the knob's cost */
// (the realtime blocks pinned where the governor had them — kerr-mini's orbit at blocks of 2, not its own, measured 129 ms a frame:
// not the game's state; its first run, 15 Dec)
// (on the raster Earth the blocks stay « auto »: there the sky's rays go at 16 × 16 only under « auto » — RASTER_SKY_BLOCK —, a pinned
// value would measure another frame)
const PIN = (raster: boolean) => `(() => { const s = __bh.settings, r = __bh.renderer;
  const b = [1, 2, 3, 4, 6, 8].filter((x) => x <= (r.lastBlock || 2)).pop() ?? 1;
  Object.assign(s, { dynamicResolution: false, fpsCap: 0, autosave: false });
  if (!${raster} && s.realtimeSubsampling === "auto") s.realtimeSubsampling = b;
  __bh.touch(); return typeof s.realtimeSubsampling === "number" ? s.realtimeSubsampling : r.lastBlock || 0; })()`;
/** the blocks one step coarser than the pinned ones (the knob's lighter value) */
const BLOCKS = [1, 2, 3, 4, 6, 8];
const coarser = (b: number) => BLOCKS.find((x) => x > b) ?? 8;
const set = (k: string, v: Value) => `(() => { __bh.game.set(${JSON.stringify(k)}, ${JSON.stringify(v)}); __bh.touch(); return 1; })()`;

interface Cost {
  key: string;
  light: Value;
  heavy: Value;
  /** the frame at each value: A (light) twice, B (heavy) twice — p50 [ms] */
  a: [number, number];
  b: [number, number];
  /** p95s, the same order */
  a95: [number, number];
  b95: [number, number];
  /** what the light value saves the frame [ms] (B − A, medians averaged), and the A/A gap [ms] — the noise */
  saving: number;
  noise: number;
}
interface Row {
  id: string;
  code: string;
  /** the environment the game read (quality/environment.ts) */
  seen: string | null;
  label: string;
  missing: string[];
  /** the realtime blocks the governor had, pinned for the measure */
  pinnedBlock: number;
  base: { p50: number; p95: number };
  costs: Cost[];
}

describe.skipIf(!E2E)("the cost bench v2: each precision knob, each environment, this machine", () => {
  let app: App;
  const rows: Row[] = [];
  let witness: { full: number; half: number } | null = null;
  let seenMachine: unknown = null;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera && __bh.renderer.firstFrameDoneAt > 0", 120_000);
    // (the machine as the game sees it — its fingerprint, the class recognised —: kept with the sheet, the machine kit's input, RM13)
    await app.waitFor("!!__bh.machine().fingerprint", 30_000).catch(() => {});
    seenMachine = await app.js<unknown>("(({ fingerprint, class: c }) => ({ fingerprint, class: c?.id ?? null }))(__bh.machine())");
  }, 300_000);
  afterAll(() => {
    if (rows.length) {
      const day = new Date().toISOString().slice(0, 10);
      // (a remote job's copy has no .git: the commit it was sent from — scripts/remote.ts KERR_COMMIT)
      const commit = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"]).stdout.toString().trim() || (process.env.KERR_COMMIT ?? "");
      // (COST_TAG: a partial sheet beside the day's whole one — scripts/profiles.ts takes each environment from its newest sheet)
      const file = `${OUT}/${MACHINE}-${day}${process.env.COST_TAG ? `-${process.env.COST_TAG}` : ""}.json`;
      writeFileSync(
        file,
        JSON.stringify(
          { machine: MACHINE, commit, at: new Date().toISOString(), frames: FRAMES, seen: seenMachine, witness, envs: rows },
          null,
          1,
        ),
      );
      console.log(`  written: ${file}`);
    }
    app?.close();
    stopServer();
  });

  /** one value applied, its kernels and data in, the frame measured */
  const at = async (k: string, v: Value) => {
    await app.js(set(k, v));
    await app.waitOptional(KERNELS_IN, 60_000);
    await Bun.sleep(400);
    return app.js<{ p50: number; p95: number; n: number }>(`${FRAME}(${FRAMES})`);
  };

  for (const e of list)
    test(`${e.id}: ${e.label}`, async () => {
      const { missing } = await placeEnv(app, e, DATA_MAX_S);
      // (the governors' own settling first — a load leaves the blocks coarse; they come back finer after 1.5 s of room)
      await app.js(
        "(async () => { const f = () => new Promise((q) => requestAnimationFrame(q)); const t = performance.now(); while (performance.now() - t < 4000) { __bh.touch(); await f(); } return 1; })()",
      );
      const pinned = await app.js<number>(PIN(!!e.earth));
      const base = await app.js<{ p50: number; p95: number }>(`${FRAME}(${FRAMES})`);
      // (the positive witness, once: the render scale halved — a quarter of the pixels)
      if (!witness) {
        const pr = await app.js<number>("__bh.settings.pixelRatio");
        const full = (await at("pixelRatio", pr)).p50;
        const half = (await at("pixelRatio", pr * 0.5)).p50;
        await at("pixelRatio", pr);
        witness = { full, half };
        console.log(`  witness: render scale ×0.5 — frame ${full} → ${half} ms`);
      }
      const costs: Cost[] = [];
      for (const probe of probesOf(e)) {
        const [key] = probe;
        const [light, heavy] = key === "realtimeSubsampling" ? [coarser(pinned), pinned] : [probe[1], probe[2]];
        if (!KNOBS[key as keyof typeof KNOBS] || KNOBS[key as keyof typeof KNOBS]!.cls !== "precision")
          throw new Error(`${key} is no precision knob (src/quality/knobs.ts) — D6: only precision is measured here`);
        const was = await app.js<Value>(`__bh.settings[${JSON.stringify(key)}]`);
        // (each value once first: its kernels compiled, its data in — and taken: a value the game refuses or does not have is no measure)
        await at(key, light);
        const took = await app.js<Value>(`__bh.settings[${JSON.stringify(key)}]`);
        if (key !== "realtimeSubsampling" && took !== light) throw new Error(`${key}: ${String(light)} asked, ${String(took)} taken`);
        await at(key, heavy);
        const a1 = await at(key, light);
        const b1 = await at(key, heavy);
        const b2 = await at(key, heavy);
        const a2 = await at(key, light);
        await app.js(set(key, was));
        const saving = +((b1.p50 + b2.p50) / 2 - (a1.p50 + a2.p50) / 2).toFixed(2);
        const noise = +Math.abs(a1.p50 - a2.p50).toFixed(2);
        costs.push({
          key,
          light,
          heavy,
          a: [a1.p50, a2.p50],
          b: [b1.p50, b2.p50],
          a95: [a1.p95, a2.p95],
          b95: [b1.p95, b2.p95],
          saving,
          noise,
        });
        console.log(
          `    ${e.id} ${key} ${String(light)} → ${String(heavy)}: ${a1.p50}/${a2.p50} vs ${b1.p50}/${b2.p50} ms — saves ${saving} ms (noise ${noise})`,
        );
      }
      // (the environment the game itself read there — the profile it will look up — beside the plan's)
      const seen = await app.js<string | null>("__bh.env().id");
      rows.push({ id: e.id, code: e.code, seen, label: e.label, missing, pinnedBlock: pinned, base, costs });
      console.log(`  ${e.id}: frame ${base.p50} / ${base.p95} ms${missing.length ? ` — MISSING: ${missing.join("; ")}` : ""}`);
      await app.shot(`${OUT}/${MACHINE}-${e.id}.png`);
      expect(costs.length).toBeGreaterThan(0);
    }, 1_200_000);

  // (20 %: a quarter of the pixels cut kerr-mini's orbit frame by 61 % (23 → 9 ms), the M1 Max's by 30 % (10 → 7 ms — its 10 ms frame
  // holds ~3 ms of work that does not scale with the pixels), 15 Dec 2026; a bench blind to the pixels would see ~0)
  test("the positive witness seen: the render scale halved cuts the frame by 20 % at least", () => {
    expect(witness).not.toBeNull();
    expect(witness!.half).toBeLessThan(witness!.full * 0.8);
  });
});
