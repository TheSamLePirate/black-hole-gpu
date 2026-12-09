import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// When no new GPU device can be made in the page, the game reloads on the flight saved at the loss (src/gpu-loss.ts,
// PLAN-REGLAGES-MACHINES §0 ter, 9 Dec 2026). Safari on the iPad, after a real loss, gives the page no adapter any more
// (none in 8 s of asking; a healthy page gets them at once): the in-page recovery gave up on « No WebGPU adapter found »,
// the image frozen. Here the iPad's case is made in Chrome: `navigator.gpu.requestAdapter` answering null, then a loss
// the page did not ask for (`__bh.gpu.lose("browser")`) → after the ~8 s of asking, the page reloads with `#resume=1`
// and the saved flight comes back at once (no title), the address cleaned. Negative witness: the autosave off, nothing
// saved — no reload, the reload offered (`gpu-lost`).
// Done when: a new page (timeOrigin changed) draws the same orbit (± 50 km), its diagnostic says `device-recovery-resumed`,
// the address has no hash; then, autosave off, the same page 20 s later with `gpu-lost`. Duration: ~1 min 30.

const NO_ADAPTER = `(navigator.gpu.requestAdapter = async () => null, true)`;

describe.skipIf(!E2E)("a GPU loss with no new device possible in the page (Safari after a real loss)", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis" });
    app.steps([
      "the scene drawn",
      "no adapter after the loss: reloaded on the saved flight",
      "autosave off: no reload, the reload offered",
    ]);
  }, 180_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("reloaded on the saved flight; not when nothing was saved", async () => {
    await app.step("the scene drawn");
    await app.waitFor("__bh.gpu.frames().completedFrames > 30", 60_000);
    const before = await app.js<{ origin: number; altKm: number }>(`({ origin: performance.timeOrigin, altKm: __bh.game.status().altKm })`);
    await app.stepDone(`orbit ${before.altKm.toFixed(0)} km`);

    await app.step("no adapter after the loss: reloaded on the saved flight");
    await app.js(NO_ADAPTER);
    await app.js(`(__bh.gpu.lose("browser"), true)`);
    // (~8 s of asking for an adapter, then the reload and the new page's first image)
    const t0 = Date.now();
    for (;;) {
      const s = await app
        .js<{ origin: number; frames: number } | null>(
          `window.__bh && __bh.gpu ? { origin: performance.timeOrigin, frames: __bh.gpu.frames().completedFrames } : null`,
        )
        .catch(() => null);
      if (s && s.origin !== before.origin && s.frames > 30) break;
      const el = Math.round((Date.now() - t0) / 1000);
      if (el > 60) throw new Error("no new page drawing 60 s after the loss: the reload did not happen or the flight did not come back");
      await app.progress(
        `${el} / 60 s · ${s ? (s.origin !== before.origin ? `new page, ${s.frames} frames` : "same page, asking for an adapter") : "loading"}`,
      );
      await Bun.sleep(1000);
    }
    const after = await app.js<{ altKm: number; hash: string; events: string[]; lost: boolean }>(
      `({ altKm: __bh.game.status().altKm, hash: location.hash, events: __bh.graphicsDiagnostic().events.map((e) => e.kind),
         lost: document.body.classList.contains("gpu-lost") })`,
    );
    console.log(
      `  after the reload: ${after.altKm.toFixed(0)} km, hash « ${after.hash} », ${after.events.filter((k) => /device/.test(k)).join(", ")}`,
    );
    expect(after.events).toContain("device-recovery-resumed");
    expect(after.hash).toBe("");
    expect(after.lost).toBe(false);
    expect(Math.abs(after.altKm - before.altKm)).toBeLessThan(50);
    await app.shot("remote-results/gpu-loss-reload-resumed.png");
    await app.stepDone(`new page, ${after.altKm.toFixed(0)} km, the flight back`);

    await app.step("autosave off: no reload, the reload offered");
    const origin = await app.js<number>("performance.timeOrigin");
    await app.waitFor("__bh.gpu.frames().completedFrames > 30", 60_000);
    await app.js(`(__bh.settings.autosave = false, true)`);
    await app.js(NO_ADAPTER);
    await app.js(`(__bh.gpu.lose("browser"), true)`);
    await app.waitFor(`document.body.classList.contains("gpu-lost")`, 30_000);
    expect(await app.js<number>("performance.timeOrigin")).toBe(origin);
    await app.stepDone("the same page, gpu-lost: the reload offered");
  }, 240_000);
});
