import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../lib/app";

// probe-perf — PLAN-REGLAGES-MACHINES B4 (16 Dec 2026): a first launch's calibration timed, cold. A fresh Chrome profile (nothing in
// localStorage: no key kept, so the plan is « first » — the most likely reachable keys of B1's list, load/reachable.ts), and with
// FIRST_COLD=1 Chrome's GPU-process Metal cache emptied first (load-walk's WALK_COLD: the true cold of a first launch). The
// calibration started as the title starts it (`__bh.loads.calibrate()`, no keys given), then read every second until every key is in or
// the cap: each key's ready time, the total, the time it announced at its start.
// Asserted: the plan is « first » with keys, the notice shown, every key in before the cap, 0 JS error.
// Writes remote-results/first-launch/<machine>.json. Duration: a few minutes (the kernels' cold compile — this Mac ~2–5 min).
//   E2E_HEADED=0 E2E=1 FIRST_COLD=1 bun test tests/e2e/probes/first-launch.e2e.test.ts --timeout 1200000

const OUT = "remote-results/first-launch";
const CAP_S = Number(process.env.FIRST_CAP_S ?? 900);

function emptyMetalCache() {
  const base = Bun.spawnSync(["getconf", "DARWIN_USER_CACHE_DIR"]).stdout.toString().trim();
  for (const app of ["com.google.Chrome.helper", "com.google.Chrome"])
    for (const sub of ["com.apple.metal", "com.apple.metalfe"]) {
      const dir = join(base, app, sub);
      try {
        for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true });
      } catch {
        /* (none yet) */
      }
    }
}

interface CalState {
  plan: { reason: string; needed: boolean; keys: number[] } | null;
  total: number;
  ready: number;
  left: number;
  dropped?: number;
  estimateS?: number | null;
}

describe.skipIf(!E2E)("a first launch's calibration, cold (B4)", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    if (process.env.FIRST_COLD === "1") emptyMetalCache();
    app = await App.boot({ width: 1280, height: 800 });
    await app.waitFor("!!__bh.loads.stage0().ready", 60_000);
  }, 120_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    "the first keys compiled: each key's time, the total, the time announced",
    async () => {
      const machine = await app.js<string>("__bh.machine().class?.id ?? 'unknown'");
      await app.js("(__bh.loads.calibrate(), true)");
      const t0 = Date.now();
      const first = await app.js<CalState>("__bh.loads.calibration()");
      console.log(`  ${machine}: plan ${first.plan?.reason} — ${first.plan?.keys.length ?? 0} keys, announced ${first.estimateS ?? "?"} s`);
      expect(first.plan?.reason).toBe("first");
      expect(first.plan?.keys.length ?? 0).toBeGreaterThan(0);
      const notice = await app.js<{ shown: boolean; phase: string }>("__bh.loads.calibrationNotice()");
      expect(notice.shown).toBe(true);
      const steps: { s: number; ready: number; left: number; estimateS: number | null }[] = [];
      let s: CalState = first;
      let lastReady = -1;
      while ((Date.now() - t0) / 1000 < CAP_S) {
        s = await app.js<CalState>("__bh.loads.calibration()");
        if (s.ready !== lastReady) {
          const at = Math.round((Date.now() - t0) / 100) / 10;
          steps.push({ s: at, ready: s.ready, left: s.left, estimateS: s.estimateS ?? null });
          console.log(`  ${at} s: ${s.ready}/${s.total} in, ${s.left} left, announced ${s.estimateS ?? "?"} s more`);
          lastReady = s.ready;
        }
        if (s.left === 0) break;
        await Bun.sleep(1000);
      }
      const totalS = Math.round((Date.now() - t0) / 100) / 10;
      // (each tracer compile of the session — the title's first, then the calibration's — its key and seconds: the per-key cold costs
      // of load/key-cost.ts are read from these)
      const compiles = await app.js<{ pipeline: string; key: number; seconds: number; ok: boolean }[]>(
        "__bh.renderer.compileReport().compiles.map(c => ({ pipeline: c.pipeline, key: c.key, seconds: Math.round(c.seconds * 10) / 10, ok: c.ok }))",
      );
      const out = {
        machine,
        cold: process.env.FIRST_COLD === "1",
        at: new Date().toISOString(),
        keys: first.plan?.keys ?? [],
        announcedS: first.estimateS ?? null,
        totalS,
        steps,
        left: s.left,
        compiles,
      };
      writeFileSync(join(OUT, `${machine}.json`), JSON.stringify(out, null, 1));
      console.log(`  ${machine}: ${s.ready}/${s.total} keys in ${totalS} s (announced ${first.estimateS ?? "?"} s), ${s.left} left`);
      expect(s.left).toBe(0);
      expect(app.cdp.errors).toEqual([]);
    },
    CAP_S * 1000 + 120_000,
  );
});
