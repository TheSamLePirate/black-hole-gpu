import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame } from "./lib/ui";

// functional — the calibration announced and stopped, the register read in the Labo (PLAN-REGLAGES-MACHINES B4 and C1, 16 Dec 2026).
// A calibration forced with keys not compiled yet (the scene's own key under four cost views, `__bh.loads.calibrate(keys)`): the
// compile meter announces it (« Preparing shaders · k of n », its progress, its Stop) and __bh.loads.calibrationNotice() and TARS's
// `loads` status say the same; the Stop clicked for real (CDP mouse, the meter letting the clicks through to its button only) drops the
// keys left, the line goes, the toast says it, `calibration().stopped.by` is "player". Then the same stop by __bh ("bh") and by TARS's
// `loads` stop_calibration ("tars") — one action, three ways in. Then the Labo, as a player opens it (Escape › Settings › Settings ›
// « Lab › », its Render tab): the « Loads » group shows the register A1 — the frames by class I/V/A/B summing to its frame count, the
// wait now, the recent works, the calibration stopped — and refreshes itself.
// What it learns: passing, a player sees a background shader preparation and can stop it from the screen, TARS or __bh, and an expert
// reads the register in the Labo; failing, which way in or which reading broke.
// Duration: ~1–2 min here (the scene's kernel, then a few cost-view kernels compiled).
// Done when: the three stops each drop keys with their author, the notice shown then gone, and the Labo's « Loads » live.

const OUT = resolve("remote-results/calibration-notice");

describe.skipIf(!E2E)("B4/C1: the calibration announced and stopped, the register in the Labo", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: false });
    await app.waitFor("__bh.renderer.firstFrameDoneAt > 0", 60_000);
  }, 120_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** the scene's own key (the most seen) under cost views `views`: valid keys of this scene, not compiled yet */
  const keysFor = (views: number[]) =>
    app.js<number[]>(
      `(() => { const k = __bh.renderer.keyCensus.list().sort((a, b) => b.frames - a.frames)[0].key; return ${JSON.stringify(views)}.map((v) => ((k & ~(15 << 16)) | (v << 16)) >>> 0); })()`,
    );
  const notice = () =>
    app.js<{ phase: string; shown: boolean; total: number; ready: number; left: number; etaS: number | null }>(
      "__bh.loads.calibrationNotice()",
    );
  const tars = (action: string) =>
    app.js<Record<string, unknown>>(
      `Promise.resolve(__bh.tars.tools().find((t) => t.name === "loads").run({ action: ${JSON.stringify(action)} }, new AbortController().signal)).then((r) => r.result ?? r)`,
    );
  /** a calibration of these keys asked, its notice waited for on the screen */
  const start = async (views: number[]) => {
    const keys = await keysFor(views);
    const asked = await app.js<number>(`__bh.loads.calibrate(${JSON.stringify(keys)})`);
    console.log(`  keys ${keys.join(", ")}: ${asked} asked`);
    expect(asked).toBeGreaterThan(1);
    await app.waitFor(
      `(() => { const e = document.querySelector("[data-testid=calib-notice]"); return e && !e.hidden && e.dataset.phase === "running" && !document.querySelector("[data-testid=compile-meter]").hidden; })()`,
      5000,
    );
    return asked;
  };

  test("the scene settled: nothing compiling, no calibration announced", async () => {
    await app.step("the scene settled");
    await app.settled(120_000);
    await assertInGame(app, "after the boot");
    const n = await notice();
    expect(n.phase).toBe("idle");
    expect(await app.js<boolean>(`document.querySelector("[data-testid=calib-notice]").hidden`)).toBe(true);
    await app.stepDone("rien en cours, rien annoncé");
  }, 150_000);

  test("announced in the compile meter, the same for __bh and TARS; its Stop clicked: the keys left dropped, by the player", async () => {
    await app.step("announced, stopped by the player");
    await app.scenario("the player's Stop");
    const asked = await start([1, 2, 3, 4]);
    const n = await notice();
    const text = await app.js<string>(`document.querySelector("[data-testid=calib-notice]").textContent`);
    console.log(`  notice: ${JSON.stringify(n)} — « ${text} »`);
    await app.snap(`${OUT}/1-announced.png`);
    expect(n).toMatchObject({ phase: "running", shown: true, total: asked });
    expect(n.left).toBeGreaterThan(0);
    expect(text).toContain("Preparing shaders");
    expect(text).toContain(`of ${asked}`);
    expect(text).toContain("Stop");
    // (TARS's status says the same notice)
    const st = (await tars("status")) as { calibration: { phase: string; total: number }; frames: { total: number } };
    expect(st.calibration).toMatchObject({ phase: "running", total: asked });
    expect(st.frames.total).toBeGreaterThan(0);
    // (the real click: the meter lets the clicks through, its button takes them — app.click proves the point reaches it)
    await app.click("[data-testid=calib-notice-stop]");
    await app.waitFor(`__bh.loads.calibration().stopped?.by === "player"`, 3000);
    await app.waitFor(`document.querySelector("[data-testid=calib-notice]").hidden`, 3000);
    await app.waitFor(`[...document.querySelectorAll(".sp-toast")].some((e) => /Shader preparation stopped/.test(e.textContent))`, 3000);
    await app.snap(`${OUT}/2-stopped-by-player.png`);
    const c = await app.js<{ stopped: { by: string; keys: number }; left: number; dropped: number }>("__bh.loads.calibration()");
    console.log(`  stopped: ${JSON.stringify(c.stopped)}, left ${c.left}, dropped ${c.dropped}`);
    expect(c.stopped.keys).toBeGreaterThan(0);
    expect(c.left).toBe(0);
    expect((await notice()).phase).toBe("stopped");
    await app.stepDone(`${asked} clés annoncées, ${c.stopped.keys} arrêtées au clic`);
  }, 60_000);

  test("the same stop by __bh: its keys left dropped, by bh", async () => {
    await app.step("stopped by __bh");
    await app.scenario("__bh.loads.calibrationStop()");
    await start([5, 6, 7]);
    const dropped = await app.js<number>("__bh.loads.calibrationStop()");
    expect(dropped).toBeGreaterThan(0);
    await app.waitFor(`__bh.loads.calibration().stopped?.by === "bh"`, 3000);
    await app.waitFor(`document.querySelector("[data-testid=calib-notice]").hidden`, 3000);
    expect((await notice()).left).toBe(0);
    await app.stepDone(`${dropped} clés arrêtées par __bh`);
  }, 60_000);

  test("the same stop by TARS's `loads` stop_calibration: by tars", async () => {
    await app.step("stopped by TARS");
    await app.scenario("TARS loads stop_calibration");
    await start([8, 9, 10]);
    const r = (await tars("stop_calibration")) as { stopped: number; note: string };
    console.log(`  TARS: ${JSON.stringify(r)}`);
    expect(r.stopped).toBeGreaterThan(0);
    await app.waitFor(`__bh.loads.calibration().stopped?.by === "tars"`, 3000);
    await app.waitFor(`document.querySelector("[data-testid=calib-notice]").hidden`, 3000);
    // (nothing left: a second stop says so)
    expect(((await tars("stop_calibration")) as { stopped: number }).stopped).toBe(0);
    await app.stepDone(`${r.stopped} clés arrêtées par TARS`);
  }, 60_000);

  test("the Labo's Render tab: « Loads » shows the register — the classes summing to its frames, the wait, the works — live", async () => {
    await app.step("the Labo's « Loads »");
    await assertInGame(app, "before the Labo");
    // (the player's way to the Lab: the pause menu's Settings drawer, Settings, its « Lab › »)
    await app.press("Escape");
    await app.waitFor(`!!document.querySelector("[data-testid=pause-group-settings]")`, 5000);
    await app.click("[data-testid=pause-group-settings]");
    await app.waitFor(`!!document.querySelector("[data-testid=pause-settings]")`, 3000);
    await app.click("[data-testid=pause-settings]");
    await app.waitFor(`!!document.querySelector("[data-testid=settings-lab]")`, 5000);
    await app.click("[data-testid=settings-lab]");
    await app.waitFor(
      `!document.getElementById("panel").classList.contains("collapsed") && !document.querySelector("[data-testid=pause]")`,
      5000,
    );
    await app.click("[data-testid=lab-tab-render]");
    await app.waitFor(`!!document.querySelector("[data-testid=lab-loads]")`, 3000);
    await app.js(`document.querySelector("[data-testid=lab-loads]").scrollIntoView({ block: "center" })`);
    await app.snap(`${OUT}/3-lab-loads.png`);
    const read = () =>
      app.js<{ frames: number; worst: string; counts: Record<string, number>; wait: string; text: string; cal: string }>(`(() => {
        const e = document.querySelector("[data-testid=lab-loads]");
        const counts = {};
        for (const k of e.querySelectorAll(".ll-key")) counts[k.dataset.cls] = Number(k.dataset.count);
        return { frames: Number(e.dataset.frames), worst: e.dataset.worst, counts, wait: e.querySelector(".ll-wait").textContent,
          text: e.textContent, cal: e.querySelector("[data-testid=lab-loads-calibration]")?.textContent ?? "" };
      })()`);
    const a = await read();
    console.log(`  Labo: ${a.frames} frames, worst ${a.worst}, ${JSON.stringify(a.counts)}; « ${a.wait} »; calibration « ${a.cal} »`);
    expect(a.frames).toBeGreaterThan(0);
    expect(Object.values(a.counts).reduce((x, y) => x + y, 0)).toBe(a.frames);
    expect(["I", "V", "A", "B"]).toContain(a.worst);
    expect(a.text).toContain("Recent works");
    expect(a.cal).toContain("stopped");
    // (the same register as __bh's)
    const s = await app.js<{ frames: number; worst: string }>("__bh.loads.summary()");
    expect(s.worst).toBe(a.worst);
    expect(s.frames).toBeGreaterThanOrEqual(a.frames);
    // (live: refreshed with the meters, twice a second)
    await app.waitFor(`Number(document.querySelector("[data-testid=lab-loads]").dataset.frames) > ${a.frames}`, 5000);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone(`${a.frames} images, pire ${a.worst}, vue vivante`);
  }, 60_000);
});
