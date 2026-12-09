import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame } from "./lib/ui";

// The capture that goes on behind the game and the interface hidden while flying (docs/PLAN-MENU-HAUT.md MH2; Sam's decisions
// M5 and M7 of 9 Dec 2026) — class: contract. From the Ranger flying in the ship mode, in the real page, by real clicks and
// keys: the bar's Capture starts an offline render in its box; Escape closes the box, the render goes on and its chip stands in
// the bar (« Render n % · ✕ »); once converged, the PNG is saved and the game resumes by itself (the chip gone, the camera
// back). A second capture: its chip opens the box again; its ✕ stops it at once. Then ⇧H hides the whole interface while the
// craft flies — H stays the RCS — and brings it back; the bar's own entry (in ⋯ until Image ▾, MH3) does the same.
// What it learns: passing, M5 and M7 hold in the page; failing, which step — the render held after the box was closed (the
// finding « render-held » of V10 lot 5), the chip missing, no PNG, the game not resumed, ⇧H flying or doing nothing.
// Done when: the steps below pass, 0 JS error. Duration: ~2 min (a capture converging at the box's default size).

const OUT = "remote-results/topbar-capture";

describe.skipIf(!E2E)("topbar-capture: the capture goes on behind the game, the interface hidden flying (MH2)", () => {
  let app: App;
  const log: Record<string, unknown> = {};
  const frames = (n = 4) =>
    app.js(
      `new Promise((r) => { let n = ${n}; const f = () => (--n <= 0 ? r(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
    );
  const chip = () =>
    app.js<{ shown: boolean; text: string }>(
      `(() => { const c = document.querySelector("#tb-render-open"); const w = c?.parentElement; return { shown: !!w && !w.hidden && w.getBoundingClientRect().width > 0, text: c?.textContent ?? "" }; })()`,
    );
  const offline = () => app.js<boolean>(`document.body.classList.contains("offline")`);
  const boxOpen = () => app.js<boolean>(`__bh.ui.state().openSurfaces.includes("render-dialog")`);

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: false });
    app.steps([
      "Artemis (Ranger), mode vaisseau",
      "Capture : Escape, le rendu continue, sa puce",
      "Fin du rendu : PNG enregistré, le jeu reprend seul",
      "La puce rouvre la fenêtre, ✕ arrête",
      "⇧H en vol, puis l'entrée de la barre",
      "F-35 : capture longue, Escape, reprise seule",
    ]);
    app.estimate(210);
    await app.step("Artemis (Ranger), mode vaisseau");
    await app.waitFor("__bh.camera.piloting && !__bh.menu.state().entry", 60_000);
    await assertInGame(app, "setup");
    // (the PNGs the page saves: its download links clicked, their names kept)
    await app.js(
      `(() => { window.__dl = []; const o = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dl.push(this.download); return o.call(this); }; return 1; })()`,
    );
    await app.shot(`${OUT}/setup.png`);
    await app.stepDone(`en jeu, ${await app.js<string>("__bh.fleet.active")}`);
  }, 180_000);

  afterAll(() => {
    writeFileSync(`${OUT}/report.json`, JSON.stringify({ log, errors: app?.cdp.errors ?? [] }, null, 1));
    app?.close();
    stopServer();
  });

  test("1. Escape closes the box, the render goes on, its chip in the bar", async () => {
    await app.step("Capture : Escape, le rendu continue, sa puce");
    await app.click("[data-testid=topbar-capture]");
    await app.waitFor(`document.body.classList.contains("offline")`, 10_000);
    expect(await boxOpen()).toBe(true);
    await app.press("Escape");
    await frames();
    const c = await chip();
    log.afterEscape = { offline: await offline(), box: await boxOpen(), chip: c };
    await app.shot(`${OUT}/escape-chip.png`);
    expect(await boxOpen()).toBe(false);
    expect(await offline()).toBe(true);
    expect(c.shown).toBe(true);
    expect(c.text).toMatch(/\d+ %|✔/);
    await app.stepDone(`fenêtre fermée, rendu en cours, puce « ${c.text} »`);
  }, 60_000);

  test("2. converged: the PNG saved, the game resumes by itself", async () => {
    await app.step("Fin du rendu : PNG enregistré, le jeu reprend seul");
    const t0 = performance.now();
    await app.waitFor(`!document.body.classList.contains("offline")`, 90_000);
    const s = Math.round((performance.now() - t0) / 100) / 10;
    const dl = await app.js<string[]>("window.__dl");
    const c = await chip();
    log.resumed = { seconds: s, downloads: dl, chip: c };
    await app.shot(`${OUT}/resumed.png`);
    expect(dl.some((n) => n.endsWith(".png"))).toBe(true);
    expect(c.shown).toBe(false);
    await assertInGame(app, "after the capture");
    await app.stepDone(`repris seul après ${s} s, ${dl.join(", ")}`);
  }, 120_000);

  test("3. a second capture: its chip opens the box again, ✕ stops it at once", async () => {
    await app.step("La puce rouvre la fenêtre, ✕ arrête");
    await app.click("[data-testid=topbar-capture]");
    await app.waitFor(`document.body.classList.contains("offline")`, 10_000);
    await app.press("Escape");
    await frames();
    expect((await chip()).shown).toBe(true);
    await app.click("[data-testid=tb-render-open]");
    await frames();
    expect(await boxOpen()).toBe(true);
    expect((await chip()).shown).toBe(false);
    await app.press("Escape");
    await frames();
    await app.click("[data-testid=tb-render-stop]");
    await app.waitFor(`!document.body.classList.contains("offline")`, 5_000);
    const c = await chip();
    log.stopped = { chip: c, box: await boxOpen() };
    expect(c.shown).toBe(false);
    await assertInGame(app, "after ✕");
    await app.stepDone("rouverte par la puce, arrêtée par ✕");
  }, 60_000);

  test("4. ⇧H hides the interface while the craft flies, the bar's entry too; no JS error", async () => {
    await app.step("⇧H en vol, puis l'entrée de la barre");
    const hidden = () => app.js<boolean>(`document.body.classList.contains("hide-ui")`);
    expect(await app.js<boolean>("__bh.camera.piloting")).toBe(true);
    await app.press("KeyH", "H", { shift: true });
    await frames();
    const byKey = await hidden();
    await app.shot(`${OUT}/hidden-shift-h.png`);
    await app.press("KeyH", "H", { shift: true });
    await frames();
    const back = !(await hidden());
    await app.click("[data-testid=topbar-hide-ui]");
    await frames();
    const byEntry = await hidden();
    await app.press("KeyH", "H", { shift: true });
    await frames();
    log.hide = { byKey, back, byEntry, after: await hidden() };
    expect(byKey).toBe(true);
    expect(back).toBe(true);
    expect(byEntry).toBe(true);
    expect(await hidden()).toBe(false);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("⇧H et l'entrée masquent, ⇧H ramène");
  }, 60_000);

  test("5. the F-35 (piloted, on its runway): a longer capture, converged, Escape — the game resumes by itself too", async () => {
    // (topbar-map, 9 Dec: the first capture of the F-35 and of the A320 in the ship mode — 31 s and 18 s to converge — still
    //  ran 5 s after Escape. Its timeline after Escape: the render, its convergence, the PNG, the chip — every 250 ms)
    await app.step("F-35 : capture longue, Escape, reprise seule");
    await app.js(`__bh.settings.vessel = "f35"`);
    await app.waitFor(`__bh.fleet.active === "f35" && __bh.camera.piloting`, 30_000);
    await frames(10);
    await app.js("window.__dl = []");
    await app.click("[data-testid=topbar-capture]");
    await app.waitFor(`document.body.classList.contains("offline")`, 10_000);
    const t0 = performance.now();
    await app.waitOptional(`!!__bh.renderer.offlineState?.done`, 90_000);
    const converged = Math.round((performance.now() - t0) / 100) / 10;
    await app.press("Escape");
    const line: { t: number; offline: boolean; done: boolean; dl: number; chip: string }[] = [];
    const t1 = performance.now();
    while (performance.now() - t1 < 20_000) {
      const s = await app.js<{ offline: boolean; done: boolean; dl: number; chip: string }>(
        `({ offline: document.body.classList.contains("offline"), done: !!__bh.renderer.offlineState?.done, dl: window.__dl.length, chip: document.querySelector("#tb-render-open")?.parentElement?.hidden ? "" : (document.querySelector("#tb-render-open")?.textContent ?? "") })`,
      );
      line.push({ t: Math.round(performance.now() - t1), ...s });
      if (!s.offline) break;
      await Bun.sleep(250);
    }
    log.f35 = { converged, line, downloads: await app.js<string[]>("window.__dl") };
    const last = line[line.length - 1]!;
    await app.shot(`${OUT}/f35-after.png`);
    expect(last.offline).toBe(false);
    expect(last.dl).toBeGreaterThan(0);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone(`convergé en ${converged} s, repris ${last.t} ms après Escape`);
  }, 150_000);
});
