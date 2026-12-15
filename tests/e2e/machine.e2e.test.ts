import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { App, E2E, stopServer } from "./lib/app";

// contract — the machine as the game sees it (PLAN-REGLAGES-MACHINES D4 = RM7, 15 Dec 2026): `__bh.machine()` on the lab's Macs — its
// fingerprint, the class recognised, the governors' budget it gives in Game's automatic mode (the M1 Max: 60 images/s; kerr-mini:
// 25), and none of it once a budget is set by hand (the player's, audit M8). Its negative: an unknown class leaves the Game quality's.
// What it learns: passing, the machine told and its profile read by the governors; failing, the fingerprint logged (a class to fit).
// Env: MACHINE_CLASS (the class expected: m1max on this Mac, kerr-mini on the mini; default from the host's name).
// Duration: ~30 s.

const HOST = hostname().replace(/\.local$/, "");
const WANT = process.env.MACHINE_CLASS ?? (HOST.includes("mini") ? "kerr-mini" : "m1max");
const OUT = "remote-results/machine";

interface M {
  fingerprint: Record<string, unknown> | null;
  class: { id: string; aimFps: number; floorFps: number } | null;
  profile: unknown;
  budgetMs: number;
}

describe.skipIf(!E2E)("D4: the machine recognised, its budget read by the governors", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: false });
    await app.waitFor("__bh.renderer.firstFrameDoneAt > 0 && !!__bh.machine().fingerprint", 60_000);
  }, 120_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`this machine is ${WANT}; its budget the governors' in Game automatic, the player's once set by hand`, async () => {
    await app.js(`(__bh.settings.quality = "game", __bh.settings.dynamicResolution = true, __bh.settings.realtimeBudget = 16, true)`);
    // (the refresh a display's, not the boot's slow frame — kerr-mini read 50 ms with the loop's median, 15 Dec 2026: the budget then
    // followed the slow frame; quality-policy displayRefresh)
    await app.waitFor("__bh.renderer.refreshMs > 4 && __bh.renderer.refreshMs < 25", 30_000);
    await Bun.sleep(500);
    const m = await app.js<M>("__bh.machine()");
    writeFileSync(`${OUT}/${HOST}.json`, JSON.stringify(m, null, 1));
    console.log(`  ${HOST}: ${JSON.stringify(m.fingerprint)} → ${m.class?.id ?? "unknown"}, budget ${m.budgetMs.toFixed(1)} ms`);
    expect(m.class?.id).toBe(WANT);
    const refresh = m.fingerprint!.refreshMs as number;
    console.log(`  the display's refresh: ${refresh.toFixed(2)} ms`);
    // (the class's aim fitted to whole refreshes, a tenth under — renderer.frameBudget)
    const aim = 1000 / m.class!.aimFps;
    const want = Math.max(1, Math.round(Math.round(aim) / refresh)) * refresh * 0.9;
    expect(m.budgetMs).toBeCloseTo(want, 0);
    // (the floor's guard, D5: the governors never aim under the floor — kerr-mini's 40 ms on a drifted 15.6 ms refresh was 42 ms)
    expect(m.budgetMs).toBeLessThanOrEqual(1000 / m.class!.floorFps);
    // (negative: a budget set by hand is the player's — the profile no longer governs it)
    // (50 ms: three refreshes at 60 Hz — the profile's is one on the M1 Max, two on kerr-mini: told apart on both; 30 was the mini's own)
    await app.js(`(__bh.settings.realtimeBudget = 50, true)`);
    const hand = await app.js<number>("__bh.machine().budgetMs");
    const wantHand = Math.max(1, Math.round(50 / refresh)) * refresh * 0.9;
    console.log(`  by hand 50 ms: budget ${hand.toFixed(1)} ms (want ${wantHand.toFixed(1)})`);
    expect(hand).toBeCloseTo(wantHand, 0);
    expect(Math.abs(hand - m.budgetMs)).toBeGreaterThan(refresh / 2);
    await app.js(`(__bh.settings.realtimeBudget = 16, true)`);
    expect(app.cdp.errors).toEqual([]);
  }, 60_000);
});
