// Local Mac E2E verification of Telescope Grids, Optical Measurements, Reticle toggles & Clean View [U] / [H] in 1920×1080.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, stopServer } from "./lib/app";

const OUT = "docs/progress/telescope/grids-clean";

describe.skipIf(!process.env.E2E)("Telescope Grids, Measures, Reticle & Clean View (1080p)", () => {
  let app: App;

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1920, height: 1080, lang: "fr", tiles: false });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(__bh.game.setDate("2026-01-10T22:00:00Z"), __bh.settings.weather = "fair", __bh.settings.earthClouds = 0, true)`);
    await app.js(
      `__bh.tars.tools().find((t) => t.name === "place_ship").run({ mode: "walk", query: "48.40, 2.70" }, new AbortController().signal)`,
    );
    await app.waitFor("__bh.camera.character.active", 30_000);
    await app.settled();
    await Bun.sleep(800);
    await app.press("KeyY", "y");
    await app.waitFor("__bh.telescope.state().open", 10_000);
    await app.settled();
  }, 240_000);

  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  async function settle() {
    await app.settled();
    await Bun.sleep(250);
  }

  async function aimOrion(fovDeg = 12) {
    await app.js(`(__bh.telescope.open(), __bh.telescope.aim("M42"), __bh.telescope.setFov(${fovDeg}), true)`);
    await app.waitFor("__bh.telescope.state().open", 15_000);
    await settle();
  }

  test("1. All sky grids & guides + Instrument drawer (Equatorial, Azimuthal, Ecliptic, Constellations, Stars)", async () => {
    await aimOrion(16);
    await app.js(`(
      __bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 0.72 }),
      __bh.telescope.setSkyOption("gridEquatorial", true),
      __bh.telescope.setSkyOption("gridHorizontal", true),
      __bh.telescope.setSkyOption("skyEcliptic", true),
      __bh.telescope.setSkyOption("skyLines", true),
      __bh.telescope.setSkyOption("starNames", true),
      __bh.telescope.setSkyOpacity(0.85),
      __bh.telescope.drawer("instrument"),
      true
    )`);
    await app.waitFor("__bh.telescope.state().deepSky.status === 'ready'", 45_000);
    await settle();

    const st = await app.js<{
      grids: { equatorial: boolean; horizontal: boolean; ecliptic: boolean; constellations: boolean; starNames: boolean; opacity: number };
      measures: boolean;
      vignette: boolean;
      cleanView: boolean;
    }>("__bh.telescope.state()");

    expect(st.grids.equatorial).toBe(true);
    expect(st.grids.horizontal).toBe(true);
    expect(st.grids.ecliptic).toBe(true);
    expect(st.grids.constellations).toBe(true);
    expect(st.grids.starNames).toBe(true);
    expect(st.grids.opacity).toBeCloseTo(0.85, 2);
    expect(st.measures).toBe(true);
    expect(st.vignette).toBe(true);
    expect(st.cleanView).toBe(false);

    await app.snap(`${OUT}/01-all-grids-instrument-drawer.png`);
  }, 90_000);

  test("2. Independent Reticle (Telrad / Off) & Optical Measurements (N/E compass + scale bar)", async () => {
    await aimOrion(5);
    await app.js(`(
      __bh.telescope.setSkyOption("gridHorizontal", false),
      __bh.telescope.setSkyOption("skyEcliptic", false),
      __bh.telescope.setSkyOption("skyLines", false),
      __bh.telescope.setSkyOption("starNames", false),
      __bh.telescope.setSkyOption("gridEquatorial", true),
      __bh.telescope.setReticle("telrad"),
      __bh.telescope.setMeasures(true),
      __bh.telescope.drawer(null),
      true
    )`);
    await app.waitFor("__bh.telescope.state().deepSky.status === 'ready'", 45_000);
    await settle();
    await app.snap(`${OUT}/02-telrad-and-measures-eq-grid.png`);

    // Turn OFF reticle while keeping optical measurements (N/E + scale bar) ON
    await app.js(
      `(__bh.telescope.setReticle("off"), __bh.telescope.setMeasures(true), __bh.telescope.setSkyOption("gridEquatorial", false), true)`,
    );
    await settle();
    const stNoRet = await app.js<{ reticle: string; measures: boolean }>("__bh.telescope.state()");
    expect(stNoRet.reticle).toBe("off");
    expect(stNoRet.measures).toBe(true);
    await app.snap(`${OUT}/03-no-reticle-measures-only.png`);

    // Turn OFF measures too while keeping minimal reticle ON
    await app.js(`(__bh.telescope.setReticle("minimal"), __bh.telescope.setMeasures(false), true)`);
    await settle();
    const stNoMeas = await app.js<{ reticle: string; measures: boolean }>("__bh.telescope.state()");
    expect(stNoMeas.reticle).toBe("minimal");
    expect(stNoMeas.measures).toBe(false);
    await app.snap(`${OUT}/04-minimal-reticle-no-measures.png`);
  }, 90_000);

  test("3. Clean View [U] (hides UI + reticle + measures + vignette, shows discreet recall pill) & Global [H] (0 UI)", async () => {
    await aimOrion(2.2);
    await app.js(`(
      __bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 0.88 }),
      __bh.telescope.setReticle("cross"),
      __bh.telescope.setMeasures(true),
      __bh.telescope.setVignette(true),
      true
    )`);
    await app.waitFor("__bh.telescope.state().deepSky.status === 'ready'", 45_000);
    await settle();

    // Activate Clean View via UI button / API
    await app.js(`(__bh.telescope.setCleanView(true), true)`);
    await settle();
    const cleanCheck = await app.js<{
      cleanView: boolean;
      topBarHidden: boolean;
      dockHidden: boolean;
      recallVisible: boolean;
    }>(`(() => {
      const root = document.querySelector('[data-testid="telescope-eyepiece"]');
      const top = root?.querySelector('.tele-topbar');
      const dock = root?.querySelector('.tele-dock');
      const recall = root?.querySelector('[data-testid="tele-recall"]');
      return {
        cleanView: __bh.telescope.state().cleanView,
        topBarHidden: !!top && getComputedStyle(top).display === "none",
        dockHidden: !!dock && getComputedStyle(dock).display === "none",
        recallVisible: !!recall && getComputedStyle(recall).display !== "none",
      };
    })()`);

    expect(cleanCheck.cleanView).toBe(true);
    expect(cleanCheck.topBarHidden).toBe(true);
    expect(cleanCheck.dockHidden).toBe(true);
    expect(cleanCheck.recallVisible).toBe(true);
    await app.snap(`${OUT}/05-clean-view-u.png`);

    // Global H (body.hide-ui) hides even the recall pill for 100% pure frame
    await app.js(`(document.body.classList.add("hide-ui"), true)`);
    await settle();
    const hideUiHidden = await app.js<boolean>(
      `getComputedStyle(document.querySelector('[data-testid="telescope-eyepiece"]')).display === 'none'`,
    );
    expect(hideUiHidden).toBe(true);
    await app.snap(`${OUT}/06-total-hide-ui-h.png`);

    // Restore cleanly
    await app.js(`(document.body.classList.remove("hide-ui"), __bh.telescope.setCleanView(false), true)`);
    await settle();
    expect(await app.js<boolean>("__bh.telescope.state().cleanView")).toBe(false);
  }, 90_000);
});
