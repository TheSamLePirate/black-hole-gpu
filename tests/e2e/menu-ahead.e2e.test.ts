import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// journey — PLAN-REGLAGES-MACHINES B3 (Sam's D36, 16 Dec 2026): a menu's choices compiled ahead while it is open. In the game (by
// ship, low Earth orbit, from the title), each menu opened by the pointer (CDP): the scenes' gallery asks its scenes' kernels in the
// anticipation queue (source « menu »), two compiled at a time — one comes in while it is open —, and closed, those not in are
// dropped; the weather panel asks the kernel of the near weather's bit turned the other way (none under the Earth-raster profile);
// a save keeps the live key, and the load screen asks the saves' keys — none when the save's key is the live one (negative), one
// when it is another (positive: the stored save given a reachable key not compiled yet).
// Asserted: the asks and the drops above, read in `__bh.loads.anticipation()`; 0 JS error.
// Duration: ~2 min here (one kernel compiled while the gallery is open).
//   E2E_HEADED=0 E2E=1 bun test tests/e2e/menu-ahead.e2e.test.ts --timeout 300000

interface Entry {
  key: number;
  source: string;
  readyAt: number | null;
  droppedAt: number | null;
}
// (the menu's asks since the step's mark: a key compiled by an earlier menu and not played stays in the queue — in time if the player
// then picks it, a compile for nothing once dropped)
const menu = (app: App) =>
  app
    .js<Entry[]>(`__bh.loads.anticipation().entries.filter((e) => e.source === "menu" && e.askedAt >= (window.__menuMark ?? 0))`)
    .then((x) => x ?? []);
const live = (es: Entry[]) => es.filter((e) => e.readyAt === null && e.droppedAt === null);

describe.skipIf(!E2E)("B3 — a menu's kernels compiled ahead while it is open", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1280, height: 800 });
    await app.waitFor(`!!document.querySelector("[data-testid=title-mode-ship]")`, 30_000);
    await app.click("[data-testid=title-mode-ship]");
    await app.waitFor(`!!document.querySelector("[data-testid=title-ship-dest-earth-orbit]")`, 5000);
    await app.click("[data-testid=title-ship-dest-earth-orbit]");
    await app.waitFor(`__bh.camera.piloting && !document.querySelector("[data-testid=title]")`, 60_000);
    // (the calibration left out: the menus' asks alone)
    await app.js(`(__bh.loads.calibrationStop(), true)`);
    await app.waitFor(`__bh.renderer.variantReady`, 120_000);
    await Bun.sleep(1500);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the scenes' gallery: its scenes asked, one compiled while it is open, the rest dropped when it closes", async () => {
    await app.js(`(__bh.loads.anticipationReset(), (window.__menuMark = performance.now()), true)`);
    await app.click("#btn-scenes");
    await app.waitFor(`!!document.querySelector(".sg-backdrop:not([hidden])")`, 5000);
    await app.waitFor(`__bh.loads.anticipation().entries.some((e) => e.source === "menu" && e.askedAt >= window.__menuMark)`, 5000);
    const asked = await menu(app);
    console.log(`  gallery open: ${asked.length} kernels asked (${asked.map((e) => e.key).join(", ")})`);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.length).toBeLessThanOrEqual(8);
    const t0 = Date.now();
    await app.waitFor(
      `__bh.loads.anticipation().entries.some((e) => e.source === "menu" && e.readyAt !== null && e.askedAt >= window.__menuMark)`,
      120_000,
    );
    console.log(`  the first in after ${((Date.now() - t0) / 1000).toFixed(1)} s, the gallery still open`);
    await app.press("Escape");
    await app.waitFor(`!document.querySelector(".sg-backdrop.show")`, 5000);
    const after = await menu(app);
    console.log(
      `  closed: ${after.filter((e) => e.readyAt !== null).length} in, ${after.filter((e) => e.droppedAt !== null).length} dropped`,
    );
    expect(live(after)).toEqual([]);
    expect(after.some((e) => e.readyAt !== null)).toBe(true);
  }, 180_000);

  test("the weather panel: the near weather's other kernel asked (none under the Earth-raster profile), dropped on closing", async () => {
    await app.js(`(__bh.loads.anticipationReset(), (window.__menuMark = performance.now()), true)`);
    const want = await app.js<number[]>(`__bh.renderer.weatherKeysAhead()`);
    const liveKey = await app.js<number>(`__bh.renderer.kernelKey`);
    await app.click("#btn-weather");
    await app.waitFor(`!!document.querySelector("[data-testid=weather-panel]")`, 5000);
    await Bun.sleep(300);
    const asked = await menu(app);
    console.log(`  weather panel: live key ${liveKey}, asked ${asked.map((e) => e.key).join(", ") || "none"}`);
    // (the one key the weather moves: its bit 1024 turned — asked unless already compiled)
    if (want.length) expect(want).toEqual([liveKey ^ 1024]);
    for (const e of asked) expect(want).toContain(e.key);
    await app.press("Escape");
    await app.waitFor(`!document.querySelector("[data-testid=weather-panel]")`, 5000);
    expect(live(await menu(app))).toEqual([]);
  }, 60_000);

  test("the load screen: a save keeps the live key — nothing asked (negative); a save of another key — that key asked (positive)", async () => {
    // (a save made by the menu, by the pointer)
    await app.press("Escape");
    await app.waitFor(`!!document.querySelector("[data-testid=pause] [data-testid=pause-resume]")`, 5000);
    await app.click("[data-testid=pause-save]");
    await app.waitFor(`!!document.querySelector("[data-testid=pause-save-new]")`, 5000);
    await app.click("[data-testid=pause-save-new]");
    await app.waitFor(`!!document.querySelector("[data-testid=pause-resume]")`, 5000);
    const saved = await app.js<{ name: string; kernelKey?: { v: number; key: number } } | null>(`(() => {
      const k = Object.keys(localStorage).filter((x) => x.startsWith("kerr.save:"))[0];
      return k ? { name: k, kernelKey: JSON.parse(localStorage.getItem(k)).kernelKey } : null;
    })()`);
    const liveKey = await app.js<number>(`__bh.renderer.kernelKey >>> 0`);
    console.log(`  saved ${saved?.name}: kernelKey ${JSON.stringify(saved?.kernelKey)}, live ${liveKey}`);
    expect(saved?.kernelKey).toEqual({ v: 2, key: liveKey });
    // (negative: its key is the live one — nothing to compile)
    await app.js(`(__bh.loads.anticipationReset(), (window.__menuMark = performance.now()), true)`);
    await app.click("[data-testid=pause-load]");
    await app.waitFor(`!!document.querySelector("[data-testid=pause-load-auto], .pz-save")`, 5000);
    await Bun.sleep(300);
    expect(await menu(app)).toEqual([]);
    await app.press("Escape");
    await app.waitFor(`!!document.querySelector("[data-testid=pause-resume]")`, 5000);
    // (positive: the save given a reachable key this session has not compiled — the gallery's last, dropped unready, or a scene's)
    const other = await app.js<number | null>(`(() => {
      const r = __bh.renderer;
      // (the least likely scene not compiled — past the eight the gallery asked: a compile it started finishes even dropped)
      const k = r.sceneKeysAhead(__bh.scenes()).filter((x) => x !== r.kernelKey);
      return k.length ? k[k.length - 1] : null;
    })()`);
    expect(other).not.toBeNull();
    await app.js(`(() => {
      const k = ${JSON.stringify(saved!.name)};
      const g = JSON.parse(localStorage.getItem(k));
      g.kernelKey = { v: 2, key: ${other} };
      localStorage.setItem(k, JSON.stringify(g));
      return true;
    })()`);
    await app.js(`(__bh.loads.anticipationReset(), (window.__menuMark = performance.now()), true)`);
    await app.click("[data-testid=pause-load]");
    await app.waitFor(`__bh.loads.anticipation().entries.some((e) => e.source === "menu" && e.askedAt >= window.__menuMark)`, 5000);
    const asked = await menu(app);
    console.log(`  load screen with the save's key ${other}: asked ${asked.map((e) => e.key).join(", ")}`);
    expect(asked.map((e) => e.key)).toContain(other!);
    // (left — back to the menu —: dropped if not in)
    await app.press("Escape");
    await app.waitFor(`!!document.querySelector("[data-testid=pause-resume]")`, 5000);
    expect(live(await menu(app))).toEqual([]);
    await app.press("Escape");
    expect(app.cdp.errors).toEqual([]);
  }, 90_000);
});
