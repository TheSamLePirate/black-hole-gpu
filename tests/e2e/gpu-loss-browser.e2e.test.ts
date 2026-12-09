import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// A GPU loss the page did not ask for is recovered, whatever the browser calls it; the page's own release is not
// (src/gpu-loss.ts, PLAN-REGLAGES-MACHINES §0 ter, 9 Dec 2026). Safari on the iPad reports a real loss as "destroyed"
// with no message; the renderer read "destroyed" as its own release and stayed on the dead device — image frozen, top
// bar see-through. Here the iPad's case is made in Chrome: `__bh.gpu.lose("browser")` destroys the device with no mark
// (Chrome too then reports "destroyed") → a new renderer, the flight going on. Then `lose("released")`, the pagehide
// path (renderer.release()): no new renderer, the loss told as "released".
// Done when: the browser's loss recovered (generation + 1, frames drawn, the diagnostic reads `device-lost:destroyed:lost`);
// the release not recovered (generation unchanged 8 s later). Duration: ~1 min.

describe.skipIf(!E2E)("a GPU loss the page did not ask for (Safari's « destroyed »)", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis" });
    app.steps(["the scene drawn", "the browser's loss: recovered", "the page's release: not recovered"]);
  }, 180_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("recovered after the browser's loss, not after the page's own release", async () => {
    await app.step("the scene drawn");
    await app.waitFor("__bh.gpu.frames().completedFrames > 30", 60_000);
    const gen0 = await app.js<number>("__bh.gpu.generation()");
    await app.stepDone(`generation ${gen0}, frames drawn`);

    await app.step("the browser's loss: recovered");
    await app.js(`(__bh.gpu.lose("browser"), true)`);
    await app.waitFor(
      `__bh.gpu.generation() === ${gen0 + 1} && __bh.gpu.lost() === null && __bh.gpu.frames().completedFrames > 30`,
      45_000,
    );
    const diag = await app.js<string[]>(`__bh.graphicsDiagnostic().events.map((e) => e.kind)`);
    console.log(`  diagnostic: ${diag.filter((k) => /device/.test(k)).join(", ")}`);
    expect(diag).toContain("device-lost:destroyed:lost");
    expect(diag).toContain("device-recovered");
    expect(await app.js<boolean>(`document.body.classList.contains("gpu-lost")`)).toBe(false);
    await app.shot("remote-results/gpu-loss-browser-recovered.png");
    await app.stepDone(`generation ${gen0 + 1}, drawing again`);

    await app.step("the page's release: not recovered");
    await app.js(`(__bh.gpu.lose("released"), true)`);
    await app.waitFor(`__bh.gpu.lost() === "released"`, 10_000);
    for (let s = 1; s <= 8; s++) {
      await Bun.sleep(1000);
      await app.progress(`${s} / 8 s after the release`);
    }
    expect(await app.js<number>("__bh.gpu.generation()")).toBe(gen0 + 1);
    expect(await app.js<boolean>(`document.body.classList.contains("gpu-recovering")`)).toBe(false);
    await app.stepDone("still released, no new renderer");
  }, 240_000);
});
