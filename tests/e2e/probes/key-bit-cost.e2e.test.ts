import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";

// probe-perf — PLAN-REGLAGES-MACHINES B5 (Sam's go, 16 Dec 2026): what a key bit's code costs a frame when it has nothing to draw —
// the measure that says whether the bit may become a uniform branch (one kernel instead of two). First bit: the auroras (16384): their
// code kept in the kernel with no aurora (renderer.debugAuroraCode, the activity at 0 — trace.wgsl's runtime gate P.bary.z at 0).
// At fixed traced views (the render scale held), three pairs each measured ABAB (the drift averaged out), the GPU frame time's median
// of the tracer pass (the profiler's « trace », every frame, 4 s):
//   A/A — the same side twice: the probe's noise (negative witness, ~0);
//   code — the bit's code in, nothing to draw: the cost asked;
//   drawn — an aurora at Kp 4 drawn: a known cost (positive witness, aurora-cost: > 0).
// Views: 400 km over Manitoba looking south (the Earth's look, its auroral oval) and 7 000 km over Jupiter's night side (the giants'
// code, AURORA_OTHERS). The frame rate capped at 30 (a pass's time is its own; uncapped, the M1 Max throttled within minutes at
// Gargantua — its trace pass 29 → 100 ms, 16 Dec 2026). Output: remote-results/key-bit-cost/<class>.json, a shot of each view. Fails on a GPU error only.
// Duration: ~6 min warm.
//   E2E_HEADED=0 E2E=1 bun test tests/e2e/probes/key-bit-cost.e2e.test.ts --timeout 1200000
const OUT = process.env.KB_OUT ?? "remote-results/key-bit-cost";
afterAll(stopServer);

test.skipIf(!E2E)(
  "the auroras' code with nothing to draw: A/A, code, drawn",
  async () => {
    mkdirSync(OUT, { recursive: true });
    // (KB_SET=lab: the hole's Lab bits — band, polarisation, jet, hot spot, hot flow — at Gargantua, renderer.debugFeatureBits, each
    // alone and the four last together (30): data in docs/progress/reglages-machines/key-bits/. Lesson of 16 Dec 2026: each alone
    // read free, the four together cost +21 % of the trace pass on kerr-mini — the register-bound kernel pays the sum past a
    // threshold —, Sam's D37 undone after its check (key-bits/ab-d37): a bit's removal is judged with the others it joins)
    const LAB = process.env.KB_SET === "lab";
    const app = await App.boot({
      width: 1400,
      height: 900,
      hash: LAB ? "scene=Interstellar (no shifts)" : "scene=game:artemis",
      tiles: !LAB,
    });
    const cost: Record<string, unknown> = {};
    let gpuErrors = -1;
    let machine = "unknown";
    const settle = async () => {
      await Bun.sleep(2500);
      for (let k = 0; k < 60 && (await app.js<number>(`__bh.renderer.compilesPending`)) > 0; k++) await Bun.sleep(5000);
      await Bun.sleep(3000);
    };
    // (the tracer's own pass's GPU time — the profiler's « trace », every frame, 4 s —: the frame's interval is the screen's, capped at
    // its refresh — kerr-mini's first run read 16.7 ms on every side and missed the drawn aurora, the positive witness)
    const sample = () =>
      app.js<number>(`(async () => { const r = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(q));
        r.prof.enabled = true; r.prof.every = 1; for (let i = 0; i < 20; i++) { __bh.touch(); await frame(); }
        r.prof.reset(); const t0 = performance.now();
        while (performance.now() - t0 < 4000) { __bh.touch(); await frame(); }
        const p = r.prof.table().find((x) => x.label === "trace"); r.prof.enabled = false; r.prof.every = 8;
        return p ? +p.ms.toFixed(3) : -1; })()`);
    const OFF = `__bh.renderer.debugAuroraCode = false; __bh.settings.aurora = 0`;
    const pair = async (a: string, b: string) => {
      const r = { a: [] as number[], b: [] as number[] };
      for (let k = 0; k < 2; k++) {
        await app.js(`(() => { ${a}; return 1; })()`);
        await settle();
        r.a.push(await sample());
        await app.js(`(() => { ${b}; return 1; })()`);
        await settle();
        r.b.push(await sample());
      }
      const m = (x: number[]) => x.reduce((s, y) => s + y, 0) / x.length;
      return { ...r, deltaMs: +(m(r.b) - m(r.a)).toFixed(3), aMs: +m(r.a).toFixed(3) };
    };
    // (KB_SET=weather: the near weather's bit, 1024 — renderer.debugWeatherCode, fair weather —, a dust storm drawn the witness)
    const WX = process.env.KB_SET === "weather";
    const off = WX ? `__bh.renderer.debugWeatherCode = false; __bh.game.set("weather", "fair")` : OFF;
    const codeOn = WX
      ? `__bh.renderer.debugWeatherCode = true; __bh.game.set("weather", "fair")`
      : `__bh.renderer.debugAuroraCode = true; __bh.settings.aurora = 0`;
    const drawnOn = WX
      ? `__bh.renderer.debugWeatherCode = false; __bh.game.set("weather", "dust")`
      : `__bh.renderer.debugAuroraCode = false; __bh.settings.aurora = 4`;
    const view = async (name: string, place: string) => {
      await app.js(`(() => { __bh.settings.dynamicResolution = false; __bh.settings.fpsCap = 30; ${off}; ${place}; return 1; })()`);
      await settle();
      const key = await app.js<number>(`__bh.renderer.kernelKey >>> 0`);
      const aa = await pair(off, off);
      const code = await pair(off, codeOn);
      const drawn = await pair(off, drawnOn);
      await app.shot(`${OUT}/${machine}-${WX ? "wx-" : ""}${name}.png`);
      await app.js(`(() => { ${off}; return 1; })()`);
      cost[name] = { key, aa, code, drawn };
      console.log(`  ${name} (key ${key}, ${aa.aMs} ms): A/A ${aa.deltaMs} ms · code ${code.deltaMs} ms · drawn ${drawn.deltaMs} ms`);
    };
    try {
      if (LAB) {
        machine = await app.js<string>(`__bh.machine().class?.id ?? "unknown"`);
        const LOFF = `__bh.renderer.debugFeatureBits = 0; Object.assign(__bh.settings, { hotSpot: false })`;
        await app.js(
          `(() => { __bh.settings.dynamicResolution = false; __bh.settings.fpsCap = 30; __bh.freeze(true); ${LOFF}; return 1; })()`,
        );
        await settle();
        const key = await app.js<number>(`__bh.renderer.kernelKey >>> 0`);
        const row: Record<string, unknown> = { key, aa: await pair(LOFF, LOFF) };
        // (KB_BITS: those bits alone, comma-separated — a short run while the M1 Max stays cool)
        for (const [bit, name] of [
          [1, "band"],
          [2, "polarisation"],
          [4, "jet"],
          [8, "hotSpot"],
          [16, "hotFlow"],
          [30, "fourTogether"],
        ] as const)
          if (!process.env.KB_BITS || process.env.KB_BITS.split(",").includes(String(bit)))
            row[name] = await pair(LOFF, `__bh.renderer.debugFeatureBits = ${bit}`);
        row.drawn = await pair(LOFF, `__bh.renderer.debugFeatureBits = 0; __bh.settings.hotSpot = true`);
        await app.shot(`${OUT}/${machine}-lab.png`);
        cost.lab = row;
        console.log(
          `  lab (key ${key}): ${Object.entries(row)
            .filter(([k]) => k !== "key")
            .map(([k, v]) => `${k} ${(v as { deltaMs: number }).deltaMs} ms`)
            .join(" · ")}`,
        );
        gpuErrors = await app.js<number>(`__bh.renderer.gpuErrors`);
        expect(gpuErrors).toBe(0);
        return;
      }
      await app.waitProgress("__bh.camera.piloting", "the flight");
      machine = await app.js<string>(`__bh.machine().class?.id ?? "unknown"`);
      await app.js(`(() => { __bh.game.set("weather", "fair"); __bh.settings.auroraLive = false; return 1; })()`);
      await view(
        "orbit-south",
        `__bh.game.setDate("2026-12-21T07:00:00Z"); __bh.viewAt(58, -95, { altM: 400_000, heading: 180, pitch: -20, fov: 90 })`,
      );
      if (WX)
        await view(
          "mars-orbit",
          `__bh.game.setDate("2026-12-21T12:00:00Z"); const ss = __bh.sys.subsolar("mars"); __bh.viewAt(ss[0], ss[1], { body: "mars", altM: 1.5e6, heading: 0, pitch: -30, fov: 70 })`,
        );
      else
        await view(
          "jupiter-night",
          `__bh.game.setDate("2026-12-21T10:02:00Z"); const ss = __bh.sys.subsolar("jupiter"); __bh.viewAt(45, ss[1] + 180, { body: "jupiter", altM: 7.15e6, heading: 0, pitch: -22, fov: 70 })`,
        );
      gpuErrors = await app.js<number>(`__bh.renderer.gpuErrors`);
    } finally {
      await Bun.write(
        `${OUT}/${machine}${LAB ? "-lab" : WX ? "-weather" : ""}.json`,
        JSON.stringify({ machine, at: new Date().toISOString(), cost }, null, 1),
      );
      await app.close();
    }
    expect(gpuErrors).toBe(0);
  },
  20 * 60_000,
);
