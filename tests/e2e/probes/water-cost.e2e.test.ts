import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";

// The water's cost a frame at 1080p, and what a commit changes of it: the open Atlantic (every tile water), Porquerolles's shore, the
// Alps (some hundred tiles of lakes: the near-null witness), no craft, held views. The builds open at once, one drawing at a time (the
// other's requestAnimationFrame held), so that the machine's heat is the same for both: by turns the whole frame's GPU time with the
// water's passes and without them (the renderer's water kernel withheld: no list, no surface, no kernel). A constant load is submitted
// before each frame, on every side: without it the open sea without its water waits on the display's 60 Hz and its cost reads too low.
//   AB_REV_B=<rev> AB_CMD="E2E=1 bun test ./tests/e2e/probes/water-cost.e2e.test.ts --timeout 1500000" \
//     AB_OUT=remote-results/water-cost bun scripts/ab-commit.ts <rev>          (A <rev>, B AB_REV_B; alone: this tree, twice — the A/A)
// Each page carries its own bias (~0.7 ms, 23 Dec 2026): run it again with the commits swapped before reading a difference under 2 ms.
// Duration: ~8 min on an M1 Max.
// Done when: each view drawn at 1920 × 1080 on both sides, over the 60 Hz's 16.7 ms in every state, the held page drawing nothing.

const OUT = process.env.WC_OUT ?? process.env.AB_OUT ?? "remote-results/water-cost";
const ROUNDS = Number(process.env.WC_ROUNDS ?? 6);
const NOON = "2026-06-21T11:00:00Z";
const VIEWS = [
  { name: "open-sea", at: [38.0, -40.0], altKm: 0.3, off: [0, 45], date: "2026-06-21T14:00:00Z" },
  { name: "coast", at: [42.996, 6.2], altKm: 1.2, off: [0, 45], date: NOON },
  { name: "alps", at: [45.9, 6.95], altKm: 3, off: [0, 82], date: NOON },
].filter((v) => !process.env.WC_VIEWS || process.env.WC_VIEWS.split(",").includes(v.name));

// (the page's frames held or let go, touched while they go; the load before the frame's first submission)
const HOLD = `(() => { const raf = window.requestAnimationFrame.bind(window); let kept = []; const w = (window.__wc = { held: false, load: null, fresh: false });
  window.requestAnimationFrame = (f) => (w.held ? (kept.push(f), 0) : raf(f));
  w.go = () => { w.held = false; const k = kept; kept = []; for (const f of k) raf(f); }; })()`;
const LOAD = (loops: number) => `(async () => { const d = __bh.renderer.device, q = d.queue, w = window.__wc;
  const m = d.createShaderModule({ code: \`@group(0) @binding(0) var<storage, read_write> o: array<f32>;
    @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { var x = f32(g.x) * 1e-6 + 0.5;
      for (var i = 0u; i < ${loops}u; i++) { x = fract(sin(x * 12.9898) * 43758.5453) + 0.1; } o[g.x] = x; }\` });
  const p = d.createComputePipeline({ layout: "auto", compute: { module: m, entryPoint: "main" } });
  const b = d.createBuffer({ size: 4 * 65536, usage: 128 }), g = d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: b } }] });
  const own = q.submit.bind(q);
  w.load = () => { const e = d.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(p); c.setBindGroup(0, g); c.dispatchWorkgroups(1024); c.end(); own([e.finish()]); };
  // (its time with the GPU busy: forty in a row, the clock up — one alone reads the GPU's waking)
  const run = async (n) => { const a = performance.now(); for (let i = 0; i < n; i++) w.load(); await q.onSubmittedWorkDone(); return (performance.now() - a) / n; };
  await run(40); const alone = await run(40);
  q.submit = (l) => { if (w.fresh) { w.fresh = false; w.load(); } return own(l); };
  const tick = () => { w.fresh = true; __bh.touch(); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  return +alone.toFixed(2); })()`;

type Side = "A" | "B";
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
/** the median, and the half spread of the middle half */
const sum = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return {
    med: +med(a).toFixed(2),
    iqr: +(s[Math.floor(s.length * 0.75)]! - s[Math.floor(s.length * 0.25)]!).toFixed(2),
  };
};

describe.skipIf(!E2E)("the water's cost a frame at 1080p", () => {
  const apps = {} as Record<Side, App>;
  const rows: Record<string, unknown>[] = [];
  afterAll(async () => {
    await Bun.write(`${OUT}/water-cost.json`, JSON.stringify(rows, null, 1));
    for (const a of Object.values(apps)) a.close();
    stopServer();
  });
  test("with and without its passes, on both builds", async () => {
    mkdirSync(OUT, { recursive: true });
    for (const s of ["A", "B"] as const) {
      const url = process.env[`AB_${s}_URL`];
      if (url) process.env.E2E_URL = url;
      const app = await App.boot({
        hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`,
        width: 1920,
        height: 1080,
        tiles: true,
        initScript: HOLD,
      });
      apps[s] = app;
      app.steps(VIEWS.map((v) => v.name));
      const load = await app.js<number>(LOAD(Number(process.env.WC_LOOPS ?? 18000)));
      console.log(`  ${s}: the load alone ${load} ms · ${await app.js<string>("location.href")}`);
      await app.js("(() => { __wc.held = true; return 1; })()");
    }
    // (held, and its frames in flight done)
    const hold = async (s: Side) => {
      await apps[s].js("(() => { __wc.held = true; return 1; })()");
      await apps[s].waitFor("__bh.renderer.inFlight === 0", 20_000);
    };
    const go = (s: Side) => apps[s].js("(() => { __wc.go(); return 1; })()");
    /** n frames done by the GPU */
    const frames = async (s: Side, n: number) => {
      const at = await apps[s].js<number>("__bh.renderer.completedFrames");
      await apps[s].waitFor(`__bh.renderer.completedFrames >= ${at + n}`, 60_000);
    };
    /** the whole frame's GPU time, the profiler off: the mean of 80 frames' [ms] (every frame's; the median jumps by a refresh of the
     *  display, 39 or 60 ms for one same view, as the frames fall on two or three of them — seen 23 Dec 2026) */
    const whole = async (s: Side) => {
      const from = await apps[s].js<number>("__bh.renderer.completedFrames");
      await apps[s].waitFor(`__bh.renderer.completedFrames >= ${from + 80}`, 60_000);
      return apps[
        s
      ].js<number>(`(() => { const r = __bh.renderer, d = r.completedDurations.slice(-Math.min(r.completedFrames - ${from}, 500));
        return +(d.reduce((a, b) => a + b, 0) / d.length).toFixed(3); })()`);
    };
    const water = (s: Side, on: boolean) =>
      apps[s].js(`(() => { const r = __bh.renderer; if (${on}) delete r.waterKernel; else r.waterKernel = () => null; return 1; })()`);
    const passes = (s: Side) =>
      apps[s].js<Record<string, number>>(`(async () => { const p = __bh.renderer.prof, got = {}; p.enabled = true; p.every = 1; p.reset();
        let seen = p.frames, n = 0; const t0 = performance.now();
        while (n < 90 && performance.now() - t0 < 10000) { await new Promise((q) => requestAnimationFrame(q)); if (p.frames === seen) continue; seen = p.frames; n++;
          for (const x of p.table()) if (/water|sea/.test(x.label)) (got[x.label] ??= []).push(x.last); }
        p.enabled = false; p.every = 8; const med = (a) => { const b = [...a].sort((x, y) => x - y); return +b[b.length >> 1].toFixed(3); };
        return Object.fromEntries(Object.entries(got).map(([k, a]) => [k, med(a)])); })()`);
    for (const v of VIEWS) {
      const got = { A: { on: [], off: [] }, B: { on: [], off: [] } } as Record<Side, { on: number[]; off: number[] }>;
      const more = {} as Record<Side, Record<string, unknown>>;
      for (const s of ["A", "B"] as const) {
        const app = apps[s];
        await go(s);
        await app.step(v.name);
        await app.js(`(() => { __bh.game.setDate(${JSON.stringify(v.date)});
          __bh.presets["WC"] = {...__bh.presets["Earth: the Blue Marble"], animate: false, ship: false, time: __bh.sim.time, earthClouds: 0,
            dynamicResolution: false, realtimeSubsampling: 4, pixelRatio: 1, fpsCap: 0, targetSpp: 0, traffic: false, motionBlur: 0, dof: false,
            weather: "fair", earthPipeline: "raster", earthSurface: "satellite", earthRasterShading: "every",
            pose: { body: "earth", at: ${JSON.stringify(v.at)}, altKm: ${v.altKm}, look: "earth", off: ${JSON.stringify(v.off)} } };
          __bh.preset("WC"); __bh.resize(); __bh.forceScale?.(1); return 1; })()`);
        await frames(s, 60);
        await app.dataSettled(v.name, { maxMs: 90_000 });
        await frames(s, 150);
        const size = await app.js<[number, number]>("[__bh.renderer.live.width, __bh.renderer.live.height]");
        // (the list's count, whichever build's head: the old one's first word, the new one's fourth)
        const tiles =
          await app.js<number>(`(async () => { const r = __bh.renderer; if (r.waterTileCounts) return (await r.waterTileCounts())?.water ?? 0;
          const w = r.live.waterTiles; if (!w) return 0; const b = r.device.createBuffer({ size: 4, usage: 9 }), e = r.device.createCommandEncoder();
          e.copyBufferToBuffer(w.out, 0, b, 0, 4); r.device.queue.submit([e.finish()]); await b.mapAsync(1);
          const n = new Uint32Array(b.getMappedRange())[0]; b.destroy(); return n; })()`);
        await app.shot(`${OUT}/${v.name}-${s}.png`);
        const on = await passes(s);
        await water(s, false);
        await frames(s, 140);
        await app.shot(`${OUT}/${v.name}-${s}-off.png`);
        more[s] = { size, tiles, passes: on, passesOff: await passes(s) };
        await water(s, true);
        await hold(s);
        expect(size).toEqual([1920, 1080]);
        if (v.name === "alps") expect(tiles).toBeLessThan(1000);
        else expect(tiles).toBeGreaterThan(20_000);
      }
      for (let k = 0; k < ROUNDS; k++)
        for (const s of k % 2 ? (["B", "A"] as const) : (["A", "B"] as const)) {
          const other = s === "A" ? "B" : "A";
          const idle = await apps[other].js<number>("__bh.renderer.completedFrames");
          await go(s);
          // (with, without, without, with — or the reverse: a drift falls on both; a turn's figure the mean of its two)
          const turn = { on: 0, off: 0 };
          const first = k % 4 < 2;
          for (const on of [first, !first, !first, first]) {
            await water(s, on);
            await frames(s, 40);
            turn[on ? "on" : "off"] += (await whole(s)) / 2;
          }
          got[s].on.push(+turn.on.toFixed(2));
          got[s].off.push(+turn.off.toFixed(2));
          await water(s, true);
          await hold(s);
          expect(await apps[other].js<number>("__bh.renderer.completedFrames")).toBe(idle);
          await apps[s].progress(`${v.name} · tour ${k + 1} / ${ROUNDS} · ${s} avec ${got[s].on.join(" ")} · sans ${got[s].off.join(" ")}`);
        }
      const cost = (s: Side) => got[s].on.map((x, i) => x - got[s].off[i]!);
      const row = {
        view: v.name,
        more,
        got,
        A: { on: sum(got.A.on), off: sum(got.A.off), water: sum(cost("A")) },
        B: { on: sum(got.B.on), off: sum(got.B.off), water: sum(cost("B")) },
        bMinusA: { frame: sum(got.B.on.map((x, i) => x - got.A.on[i]!)), water: sum(cost("B").map((x, i) => x - cost("A")[i]!)) },
      };
      rows.push(row);
      console.log(`  ${JSON.stringify(row)}`);
      expect(Math.min(...got.A.on, ...got.A.off, ...got.B.on, ...got.B.off)).toBeGreaterThan(17.5);
    }
  }, 1_500_000);
});
