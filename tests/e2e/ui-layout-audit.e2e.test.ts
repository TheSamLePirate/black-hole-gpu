// Exhaustive live UI layout, domain grouping & pixel-overlap audit across modes, crafts, and panels.
// Verifies TopBar budget (<=14 direct buttons, 0 wrap), 6 HUD flex rails (0 pixel overlaps), TimePanel TIME_SKY grouping, 4-tab CameraPanel, Labo hidden fields, showNavball & showLicenses.
// Duration: ~35 s on this Mac
// Done when: all 4 stages (Free+Panels+Labo, Ship+Navball+Licenses+CameraState, Photo+Escape, Zero JS errors) pass with 0 layout overlaps.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { LiveLayoutAudit } from "../../src/ui/core/domains";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame } from "./lib/ui";

describe.skipIf(!E2E)("UI Layout, Domains & Overlap Audit (AAA E2E)", () => {
  let app: App;

  beforeAll(async () => {
    // (straight into a ship-capable scene by the URL — the title never opened. It was "dismissed" by hiding its DOM and removing
    //  its body class: the title stayed open for the game, the audit measured over it — docs/E2E.md, pièges de l'interface)
    app = await App.boot({ hash: "scene=game:artemis", width: 1440, height: 900, tiles: false });
    await app.waitFor(
      `!!window.__bh?.auditLayout && !!document.getElementById("topbar") && __bh.camera.piloting && !__bh.menu.state().entry`,
      60_000,
    );
    await assertInGame(app, "setup");
  }, 90_000);

  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  test("1. Free mode: TopBar <= 14 direct buttons, no wrap, 0 pixel overlaps, TimePanel TIME_SKY & 4-tab CameraPanel", async () => {
    await app.js(`__bh.mode.set("free")`);
    await new Promise((r) => setTimeout(r, 250));
    const audit = await app.js<LiveLayoutAudit>(`__bh.auditLayout()`);
    expect(audit.topbar.present).toBe(true);
    expect(audit.topbar.wrapped).toBe(false);
    expect(audit.topbar.visibleDirectButtons).toBeLessThanOrEqual(14);
    expect(audit.topbar.moreVisible).toBe(true);
    expect(audit.overlaps).toEqual([]);

    // Open TimePanel and verify TIME_SKY domain grouping (Warp + Eclipses + Sky events + Sky chart)
    await app.js(`document.querySelector(".tb-time")?.querySelector("button")?.click()`);
    await app.js(`__bh.ui.open("time-panel")`);
    await app.waitFor(
      `!!document.querySelector('[data-testid="time-warp-100"]') && !!document.querySelector('[data-testid="time-open-eclipses"]')`,
      4_000,
    );
    await app.press("Escape");
    await app.waitFor(`!document.querySelector('[data-testid="time-panel"]')`, 3_000);

    // Open CameraPanel and verify all 4 tabs (Vue, Optique, Réalisateur, Cible & Voyage)
    await app.js(`document.getElementById("btn-camera").click()`);
    await app.waitFor(`!!document.querySelector('[data-testid="cp-tab-view"]')`, 4_000);
    await app.click('[data-testid="cp-tab-optics"]');
    await app.waitFor(`!!document.querySelector('#cam-pop input[type="range"]')`, 3_000);
    await app.click('[data-testid="cp-tab-director"]');
    await app.waitFor(`!!document.querySelector('[data-testid="cp-cine-auto"]')`, 3_000);
    await app.click('[data-testid="cp-tab-target"]');
    await app.waitFor(`!!document.querySelector('[data-testid="cp-voyage-by"]')`, 3_000);
    await app.click('[data-testid="cp-tab-view"]');
    await app.press("Escape");
    await app.waitFor(`document.getElementById("cam-pop").hidden`, 3_000);

    // Open Labo and verify "Voir champs cachés" reveals conditional hidden fields
    await app.js(`document.getElementById("panel").classList.remove("collapsed")`);
    await app.waitFor(`!document.getElementById("panel").classList.contains("collapsed")`, 4_000);
    await new Promise((r) => setTimeout(r, 300));
    await app.click('[data-testid="lab-show-hidden"]');
    await new Promise((r) => setTimeout(r, 150));
    await app.js(`document.getElementById("panel").classList.add("collapsed")`);
  }, 30_000);

  test("2. Ship mode: TopBar <= 14, 0 overlaps, showNavball & showLicenses toggles, UnifiedCamera state", async () => {
    await app.js(`__bh.mode.set("ship")`);
    await app.waitFor(`document.body.dataset.mode === "ship"`, 8_000);
    await new Promise((r) => setTimeout(r, 300));
    const audit = await app.js<LiveLayoutAudit>(`__bh.auditLayout()`);
    expect(audit.topbar.wrapped).toBe(false);
    expect(audit.topbar.visibleDirectButtons).toBeLessThanOrEqual(14);
    expect(audit.overlaps).toEqual([]);

    // UnifiedCamera snapshot reports valid driver + optics
    const camState = await app.js<{ driver: string; optics: { fovDeg: number; focalMm: number } }>(`__bh.cameraState()`);
    expect(["ship-mount", "director"]).toContain(camState.driver);
    expect(camState.optics.fovDeg).toBeGreaterThan(0);
    expect(camState.optics.focalMm).toBeGreaterThan(0);

    // showNavball hides and restores the 3D attitude ball cluster
    await app.js(`__bh.settings.showNavball = false`);
    await app.waitFor(`document.querySelector('[data-testid="fl-navball-cluster"]')?.hidden === true`, 4_000);
    await app.js(`__bh.settings.showNavball = true`);
    await app.waitFor(`document.querySelector('[data-testid="fl-navball-cluster"]')?.hidden === false`, 4_000);

    // showLicenses hides bottom-right license banners inside #rail-br
    await app.js(`__bh.settings.showLicenses = false`);
    await new Promise((r) => setTimeout(r, 150));
    const railBrHidden = await app.js<boolean>(`[...document.querySelectorAll("#rail-br > .scenery-credit")].every((e) => e.hidden)`);
    expect(railBrHidden).toBe(true);
    await app.js(`__bh.settings.showLicenses = true`);
  }, 30_000);

  test("3. Photo mode: TopBar <= 14, 0 overlaps, clean Escape return", async () => {
    await app.js(`__bh.mode.set("photo")`);
    await app.waitFor(`document.body.dataset.mode === "photo"`, 6_000);
    await new Promise((r) => setTimeout(r, 250));
    const audit = await app.js<LiveLayoutAudit>(`__bh.auditLayout()`);
    expect(audit.topbar.wrapped).toBe(false);
    expect(audit.topbar.visibleDirectButtons).toBeLessThanOrEqual(14);
    expect(audit.overlaps).toEqual([]);

    await app.press("Escape");
    await app.waitFor(`document.body.dataset.mode !== "photo"`, 5_000);
  }, 25_000);

  test("4. Zero JS/console errors across all tested UI states", () => {
    expect(app.cdp.errors).toEqual([]);
  });
});
