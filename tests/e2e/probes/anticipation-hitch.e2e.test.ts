import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";

// probe-perf — PLAN-REGLAGES-MACHINES B3 (the budget, J7-7): do the anticipation's compiles — started in play by a menu, the
// calibration, the title — cost the player a hitch? In low Earth orbit by ship (from the title, the calibration stopped), the frame
// intervals recorded in the page (rAF, 15 s) with no compile (A/A: twice, before and after), then the scenes' keys asked ahead
// (renderer.menuAhead, as the gallery asks them) while the player's hands are on (a key every 400 ms, 20 s), then off (25 s). A hitch:
// an interval over max(50 ms, 2.5 × the phase's median); each set against the compiles' starts (renderer.compileLog startedAt).
// First runs (16 Dec 2026, before D38): on the M1 Max each start froze the image 58–91 ms ~150 ms later, out of the browser's cache
// too; kerr-mini nothing past its noise. Sam's D38: a compile ahead starts at a quiet moment only. Asserted: no compile ahead starts
// while the hands are on (counted held, `renderer.compilesHeldQuiet`), some once they are off (the positive witness, where the M1
// Max's hitches come back); 0 GPU error. The hitches observed. Output: remote-results/anticipation-hitch/<class>.json. ~2 min warm.
//   E2E_HEADED=0 E2E=1 bun test tests/e2e/probes/anticipation-hitch.e2e.test.ts --timeout 600000
// Duration: ~2 min (median of 2 runs that passed, Oct.–Dec. 2026).
const OUT = process.env.AH_OUT ?? "remote-results/anticipation-hitch";
let app: App;
afterAll(async () => {
  await app?.close();
  stopServer();
});

beforeAll(async () => {
  // (a page only under E2E=1: the CI's unit run — bun test, no GPU — booted it, « the page failed », 16–17 Dec 2026)
  if (!E2E) return;
  mkdirSync(OUT, { recursive: true });
  app = await App.boot({ width: 1280, height: 800 });
  await app.waitFor(`!!document.querySelector("[data-testid=title-mode-ship]")`, 30_000);
  await app.click("[data-testid=title-mode-ship]");
  await app.waitFor(`!!document.querySelector("[data-testid=title-ship-dest-earth-orbit]")`, 5000);
  await app.click("[data-testid=title-ship-dest-earth-orbit]");
  await app.waitFor(`__bh.camera.piloting && !document.querySelector("[data-testid=title]")`, 60_000);
  await app.js(`(__bh.loads.calibrationStop(), true)`);
  await app.waitFor(`__bh.renderer.variantReady`, 120_000);
  for (let k = 0; k < 60 && (await app.js<number>(`__bh.renderer.compilesPending`)) > 0; k++) await Bun.sleep(1000);
  await Bun.sleep(2000);
}, 300_000);

interface Phase {
  t: number[];
  dt: number[];
}
// (hands: a key — none the game binds — pressed and let go every 400 ms, as a player's on the controls; one never let go is held, the camera active every frame)
const record = (ms: number, hands = false) =>
  app.js<Phase>(`(async () => { const t = [], frame = () => new Promise((q) => requestAnimationFrame(q));
    let k = 0; const t0 = performance.now(); while (performance.now() - t0 < ${ms}) { __bh.touch(); t.push(await frame());
      if (${hands} && performance.now() - k > 400) { k = performance.now(); dispatchEvent(new KeyboardEvent("keydown", { key: "Unidentified" })); dispatchEvent(new KeyboardEvent("keyup", { key: "Unidentified" })); } }
    return { t: t.slice(1), dt: t.slice(1).map((x, i) => +(x - t[i]).toFixed(2)) }; })()`);
const stats = (p: Phase) => {
  const s = [...p.dt].sort((a, b) => a - b);
  const q = (f: number) => s[Math.min(s.length - 1, Math.floor(f * s.length))]!;
  const med = q(0.5);
  const bar = Math.max(50, 2.5 * med);
  const hitches = p.dt.flatMap((d, i) => (d > bar ? [{ at: p.t[i]!, ms: d }] : []));
  return { frames: s.length, medianMs: med, p95Ms: q(0.95), p99Ms: q(0.99), maxMs: s.at(-1)!, bar, hitches };
};

test.skipIf(!E2E)(
  "the anticipation's compiles in play: frame intervals with none, then while the scenes' keys compile ahead",
  async () => {
    const machine = await app.js<string>(`__bh.machine().class?.id ?? "unknown"`);
    const before = stats(await record(15_000));
    const log0 = await app.js<number>(`__bh.renderer.compileLog.length`);
    const held0 = await app.js<number>(`__bh.renderer.compilesHeldQuiet`);
    // (the player's hands on — a key every 400 ms — from just before the ask: D38 holds the compiles ahead)
    const tAsk = await app.js<number>(
      `(dispatchEvent(new KeyboardEvent("keydown", { key: "Unidentified" })), dispatchEvent(new KeyboardEvent("keyup", { key: "Unidentified" })), performance.now())`,
    );
    const asked = await app.js<number>(`__bh.renderer.menuAhead(__bh.renderer.sceneKeysAhead(__bh.scenes()))`);
    const active = stats(await record(20_000, true));
    const tIdle = await app.js<number>(`performance.now()`);
    const held = (await app.js<number>(`__bh.renderer.compilesHeldQuiet`)) - held0;
    // (then the hands off: the compiles ahead start — on the M1 Max, the hitches seen before D38: the positive witness)
    const during = stats(await record(25_000));
    const t1 = await app.js<number>(`performance.now()`);
    await app.js(`(__bh.renderer.menuAheadStop(), true)`);
    for (let k = 0; k < 90 && (await app.js<number>(`__bh.renderer.compilesPending`)) > 0; k++) await Bun.sleep(1000);
    // (the log has a compile once ended: read after those under way finished)
    const all = await app.js<{ pipeline: string; key: number; startedAt: number; seconds: number }[]>(
      `__bh.renderer.compileLog.slice(${log0}).map((c) => ({ pipeline: c.pipeline, key: c.key, startedAt: c.startedAt, seconds: c.seconds }))`,
    );
    const startsActive = all.filter((c) => c.startedAt >= tAsk && c.startedAt < tIdle);
    const starts = all.filter((c) => c.startedAt >= tIdle && c.startedAt < t1);
    await Bun.sleep(1500);
    const after = stats(await record(15_000));
    // (a hitch is the starts' when it falls within 400 ms after one)
    const near = during.hitches.filter((h) => starts.some((s) => h.at >= s.startedAt && h.at - s.startedAt < 400));
    const placed = during.hitches.map((h) => {
      const st = starts.filter((s) => s.startedAt <= h.at).map((s) => h.at - s.startedAt);
      return { ms: h.ms, afterStartMs: st.length ? +Math.min(...st).toFixed(0) : null };
    });
    const result = {
      machine,
      at: new Date().toISOString(),
      asked,
      held,
      before: { ...before, hitches: before.hitches.length },
      active: { ...active, hitches: active.hitches.length, compilesStarted: startsActive.length },
      idle: { ...during, hitches: during.hitches.length, compilesStarted: starts.length, nearStart: near.length, placed },
      after: { ...after, hitches: after.hitches.length },
      starts: all,
    };
    await Bun.write(`${OUT}/${machine}.json`, JSON.stringify(result, null, 1));
    const line = (n: string, s: ReturnType<typeof stats>) =>
      `  ${n}: ${s.frames} frames, median ${s.medianMs} ms, p95 ${s.p95Ms}, p99 ${s.p99Ms}, max ${s.maxMs}, hitches (> ${s.bar.toFixed(0)} ms) ${s.hitches.length}`;
    console.log(line("before (no compile)", before));
    console.log(
      `${line("hands on (keys ahead asked)", active)} — ${startsActive.length} compiles started, ${held} held for a quiet moment`,
    );
    console.log(
      `${line("hands off", during)} — ${starts.length} compiles started, ${near.length} hitches within 400 ms of a start (${near.map((h) => h.ms).join(", ")} ms)`,
    );
    console.log(line("after (no compile)", after));
    for (const p of placed) console.log(`    hitch ${p.ms} ms: ${p.afterStartMs} ms after a start`);
    // (D38: no compile ahead starts while the player's hands are on; once off, they do)
    expect(asked).toBeGreaterThan(0);
    expect(startsActive).toEqual([]);
    expect(held).toBeGreaterThan(0);
    expect(starts.length).toBeGreaterThan(0);
    expect(await app.js<number>(`__bh.renderer.gpuErrors`)).toBe(0);
  },
  300_000,
);
