import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { HOLD, LOAD } from "../lib/held-pages";

// The Sun's own drawing (its disc's layer, the sky's rebuilding round it, no corona off an eclipse): its cost a frame at 1920 × 1080, one
// build against another. Both pages open at once, one drawing at a time, the same constant load before each frame: the whole frame's GPU
// time, by turns (A B, B A…), then the passes' own times. Held views turned to the Sun, no craft.
//   AB_REV_B=<rev> AB_CMD="E2E=1 bun test ./tests/e2e/probes/sun-cost.e2e.test.ts --timeout 900000" \
//     AB_OUT=remote-results/sun-cost bun scripts/ab-commit.ts <rev>
// Each page carries its own bias: run it again with the commits swapped; half the sum of the two differences is that bias.
// (the flight before the Moon: after it, the camera on its tripod stood on the Sahara's ground, not 10 km up)
// Duration: ~4 min on an M1. Done when: each view drawn at 1920 × 1080 on both sides, the held page drawing nothing.
const OUT = process.env.AB_OUT ?? "remote-results/sun-cost";
const ROUNDS = Number(process.env.SC_ROUNDS ?? 8);
const VIEWS = [
  { name: "orbit", pose: { body: "earth", at: [0, 0], altKm: 420, phase: 70, look: "sun" } },
  { name: "flight", pose: { body: "earth", at: [34.9, 0], altKm: 10, phase: 60, look: "sun" } },
  { name: "moon-ground", pose: { body: "moon", at: [2, 23], sunEl: 20, look: "sun" } },
  { name: "ground", pose: { body: "earth", at: [34.9, -117.9], sunEl: 25, look: "sun" } },
].filter((v) => !process.env.SC_VIEWS || process.env.SC_VIEWS.split(",").includes(v.name));
type Side = "A" | "B";
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;

describe.skipIf(!E2E)("the Sun's cost a frame", () => {
  const apps = {} as Record<Side, App>;
  const rows: Record<string, unknown>[] = [];
  afterAll(async () => {
    await Bun.write(`${OUT}/sun-cost.json`, JSON.stringify(rows, null, 1));
    for (const a of Object.values(apps)) a.close();
    stopServer();
  });
  test("one build against the other", async () => {
    mkdirSync(OUT, { recursive: true });
    for (const s of ["A", "B"] as const) {
      const url = process.env[`AB_${s}_URL`];
      if (url) process.env.E2E_URL = url;
      apps[s] = await App.boot({
        hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`,
        width: 1920,
        height: 1080,
        tiles: true,
        initScript: HOLD,
      });
      console.log(`  ${s}: the load alone ${await apps[s].js<number>(LOAD(Number(process.env.SC_LOOPS ?? 18000)))} ms`);
      await apps[s].js("(() => { __wc.held = true; return 1; })()");
    }
    const hold = async (s: Side) => {
      await apps[s].js("(() => { __wc.held = true; return 1; })()");
      await apps[s].waitFor("__bh.renderer.inFlight === 0", 20_000);
    };
    const go = (s: Side) => apps[s].js("(() => { __wc.go(); return 1; })()");
    const frames = async (s: Side, n: number) => {
      const at = await apps[s].js<number>("__bh.renderer.completedFrames");
      await apps[s].waitFor(`__bh.renderer.completedFrames >= ${at + n}`, 60_000);
      return at;
    };
    /** the whole frame's GPU time: the mean of 60 frames' [ms] */
    const whole = async (s: Side) => {
      const from = await frames(s, 60);
      return apps[s].js<number>(`(() => { const r = __bh.renderer, d = r.completedDurations.slice(-(r.completedFrames - ${from}));
        return d.reduce((a, b) => a + b, 0) / d.length; })()`);
    };
    const passes = (s: Side) =>
      apps[s].js<Record<string, number>>(`(async () => { const p = __bh.renderer.prof, got = {}; p.enabled = true; p.every = 1; p.reset();
        let seen = p.frames, n = 0; const t0 = performance.now();
        while (n < 90 && performance.now() - t0 < 10000) { await new Promise((q) => requestAnimationFrame(q)); if (p.frames === seen) continue; seen = p.frames; n++;
          for (const x of p.table()) (got[x.label] ??= []).push(x.last); }
        p.enabled = false; p.every = 8;
        return Object.fromEntries(Object.entries(got).map(([k, a]) => [k, +a.sort((x, y) => x - y)[a.length >> 1].toFixed(3)])); })()`);
    for (const v of VIEWS) {
      const got: Record<Side, number[]> = { A: [], B: [] };
      const more = {} as Record<Side, { info: number[]; passes: Record<string, number> }>;
      for (const s of ["A", "B"] as const) {
        await go(s);
        await apps[s].js(`(() => { document.body.classList.add("hide-ui");
          __bh.presets["SC"] = { ...__bh.presets["Earth: the Blue Marble"], animate: false, ship: false, target: "sun", fov: 50, earthClouds: 0, weather: "clear",
            traffic: false, dynamicResolution: false, pixelRatio: 1, fpsCap: 0, targetSpp: 0, motionBlur: 0, dof: false, lookProfile: "neutral",
            pose: ${JSON.stringify({ ...v.pose, off: [0, 0] })} };
          __bh.preset("SC"); __bh.resize(); __bh.forceScale?.(1); return 1; })()`);
        await frames(s, 60);
        await apps[s].dataSettled(v.name, { maxMs: 60_000 });
        await frames(s, 100);
        const info = await apps[s].js<number[]>(
          "(() => { const r = __bh.renderer; return [r.live.width, r.live.height, r.lastBlock, r.discsDrawn, +r.autoEVDrawn.toFixed(1), r.stage0Now ? 1 : 0]; })()",
        );
        more[s] = { info, passes: await passes(s) };
        await apps[s].shot(`${OUT}/${v.name}-${s}.png`);
        await hold(s);
        expect(info.slice(0, 2)).toEqual([1920, 1080]);
        expect(info[5]).toBe(0);
      }
      for (let k = 0; k < ROUNDS; k++)
        for (const s of k % 2 ? (["B", "A"] as const) : (["A", "B"] as const)) {
          const other = s === "A" ? "B" : "A";
          const idle = await apps[other].js<number>("__bh.renderer.completedFrames");
          await go(s);
          await frames(s, 30);
          got[s].push(+(await whole(s)).toFixed(3));
          await hold(s);
          expect(await apps[other].js<number>("__bh.renderer.completedFrames")).toBe(idle);
        }
      const d = got.B.map((b, i) => b - got.A[i]!).sort((x, y) => x - y);
      const row = {
        view: v.name,
        A: med(got.A),
        B: med(got.B),
        bMinusA: +med(d).toFixed(3),
        spread: [d[1], d.at(-2)].map((x) => +x!.toFixed(2)),
        more,
        got,
      };
      rows.push(row);
      console.log(`  ${JSON.stringify({ ...row, got: undefined })}`);
    }
  }, 900_000);
});
