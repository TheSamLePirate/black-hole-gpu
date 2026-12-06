import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import type { TelescopeApi } from "../../src/telescope/controller";
import { App, E2E, stopServer } from "./lib/app";

// AAA Deep-Sky Telescope E2E verification (local Mac):
// - Non-modal eyepiece UI (Targets drawer with Messier M42, Deep Sky drawer with 6 CDS surveys,
//   Instrument drawer, A/B split curtain, Night Vision red mode, Telrad reticle)
// - Visual alignment recipe §4 (frozen frame, identical framing):
//   * M42 tight field: A (game only), B (DSS2 100%), C (DSS2 50%), B2 (2MASS 100%)
//   * Orion Belt wide field (8°) with constellation figure: D-A (game), D-B (DSS2 100%), D-C (DSS2 50%)
// - Synthetic WCS calibration + inverted-RA negative control
// - Clean shutdown (zero GPU pass when telescope closed)

const OUT = process.env.E2E_SHOTS || "docs/progress/telescope";

describe.skipIf(!E2E)("AAA Deep-Sky Telescope", () => {
  let app: App;

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1280, height: 800, lang: "fr", tiles: false });
    await app.waitFor("__bh.camera.piloting", 120_000);
    // Clear winter night in Paris: Orion & M42 high in the southern sky (~36° altitude)
    await app.js(`(__bh.game.setDate("2026-01-10T22:00:00Z"), __bh.settings.weather = "fair", __bh.settings.earthClouds = 0, true)`);
    await app.js(
      `__bh.tars.tools().find((t) => t.name === "place_ship").run({ mode: "walk", query: "48.40, 2.70" }, new AbortController().signal)`,
    );
    await app.waitFor("__bh.camera.character.active", 30_000);
    await Bun.sleep(1500);
  }, 200_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("1. AAA Eyepiece UI, Messier M42 search & sidereal tracking inside telescope", async () => {
    await app.press("KeyY", "y");
    await app.waitFor("__bh.telescope.state().open", 10_000);

    // Open Targets drawer and search M42
    await app.click("[data-testid=tele-tab-targets]");
    await app.waitFor(`!!document.querySelector("[data-testid=tele-target-search]")`, 5_000);
    await app.click("[data-testid=tele-target-search]");
    await app.type("M42");
    await app.waitFor(`!!document.querySelector("[data-testid='tele-item-messier:M42']")`, 5_000);
    await app.click("[data-testid='tele-item-messier:M42']");
    await app.waitFor(`!!document.querySelector("[data-testid=tele-point-now]")`, 5_000);
    await app.shot(`${OUT}/ui-targets-m42.png`);

    // Point now: must keep telescope OPEN and track sidereally
    await app.click("[data-testid=tele-point-now]");
    await Bun.sleep(2000);
    const st = await app.js<ReturnType<TelescopeApi["state"]>>(`__bh.telescope.state()`);
    expect(st.open).toBe(true);
    expect(st.tracking).toBe("sidereal");
    expect(st.target).toContain("M42");
    expect(Math.abs((st.raDeg ?? 0) - 83.8221)).toBeLessThan(0.25);
    expect(Math.abs((st.decDeg ?? 0) - -5.3911)).toBeLessThan(0.25);
  }, 90_000);

  test("2. M42 tight field (2.2°): A (game), B (DSS2 100%), C (DSS2 50%), B2 (2MASS 100%) + UI showcase", async () => {
    // Freeze simulation time & set exact framing on M42
    await app.js(`(() => {
      __bh.telescope.drawer(null);
      __bh.telescope.setFov(2.2);
      __bh.telescope.setNorthUp(true);
      __bh.settings.animate = false;
      __bh.settings.skyLines = false;
      __bh.settings.skyNames = false;
      __bh.settings.starNames = false;
      return true;
    })()`);
    await Bun.sleep(1500);

    // A: Game only (deep sky off)
    await app.js(`(__bh.telescope.deepSky({ enabled: false }), true)`);
    await Bun.sleep(500);
    await app.shot(`${OUT}/m42-A-game.png`);

    // B: DSS2 Color 100% (wait for real CDS HiPS2FITS cutout)
    await app.js(`(__bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 1.0, blendMode: "fade" }), true)`);
    await app.waitFor(`__bh.telescope.state().deepSky.status === "ready"`, 30_000);
    await Bun.sleep(600);
    await app.shot(`${OUT}/m42-B-dss2-100.png`);

    // C: DSS2 Color 50% (star superposition check)
    await app.js(`(__bh.telescope.deepSky({ opacity: 0.5 }), true)`);
    await Bun.sleep(500);
    await app.shot(`${OUT}/m42-C-dss2-50.png`);

    // UI Showcase: Deep Sky drawer + A/B split curtain at 50%
    await app.js(`(__bh.telescope.deepSky({ opacity: 1.0, splitX: 0.5 }), __bh.telescope.drawer("deepsky"), true)`);
    await Bun.sleep(500);
    await app.shot(`${OUT}/ui-deepsky-split.png`);

    // UI Showcase: Night Vision red mode + Telrad reticle
    await app.js(
      `(__bh.telescope.deepSky({ splitX: -1, opacity: 0.85, blendMode: "screen" }), __bh.telescope.setReticle("telrad"), __bh.telescope.setNightVision(true), __bh.telescope.drawer(null), true)`,
    );
    await Bun.sleep(500);
    await app.shot(`${OUT}/ui-nightvision-telrad.png`);

    // Reset night vision & reticle for clean 2MASS comparison
    await app.js(
      `(__bh.telescope.setNightVision(false), __bh.telescope.setReticle("cross"), __bh.telescope.deepSky({ blendMode: "fade", opacity: 1.0, survey: "2mass" }), true)`,
    );
    await app.waitFor(`__bh.telescope.state().deepSky.status === "ready"`, 30_000);
    await Bun.sleep(600);
    await app.shot(`${OUT}/m42-B-2mass-100.png`);
  }, 120_000);

  test("3. Orion Belt wide field (9°) + constellation lines: D-A (game), D-B (DSS2 100%), D-C (DSS2 50%)", async () => {
    // Center on Alnilam (center star of Orion's belt: RA 84.0534°, Dec -1.2019°)
    await app.js(`(() => {
      __bh.telescope.deepSky({ enabled: false });
      __bh.telescope.aimRaDec(84.0534, -1.2019, "Ceinture d'Orion (Alnilam)", 9.0);
      __bh.telescope.setNorthUp(true);
      __bh.settings.skyLines = true;
      __bh.settings.skyNames = true;
      __bh.settings.starNames = true;
      return true;
    })()`);
    await Bun.sleep(1500);

    // D-A: Game stars + Orion constellation figure
    await app.shot(`${OUT}/orion-D-game-constellations.png`);

    // D-B: DSS2 100% + Orion constellation figure
    await app.js(`(__bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 1.0, blendMode: "fade" }), true)`);
    await app.waitFor(`__bh.telescope.state().deepSky.status === "ready"`, 30_000);
    await Bun.sleep(600);
    await app.shot(`${OUT}/orion-D-dss2-constellations.png`);

    // D-C: DSS2 50% + Orion constellation figure
    await app.js(`(__bh.telescope.deepSky({ opacity: 0.5 }), true)`);
    await Bun.sleep(500);
    await app.shot(`${OUT}/orion-D-dss2-50-constellations.png`);
  }, 120_000);

  test("4. Synthetic WCS alignment check & inverted-RA negative control + clean exit", async () => {
    // Three Orion Belt stars (Mintaka, Alnilam, Alnitak)
    const stars = [
      { raDeg: 83.0017, decDeg: -0.2991, color: [0, 255, 120], radiusPx: 4 },
      { raDeg: 84.0534, decDeg: -1.2019, color: [0, 255, 120], radiusPx: 4 },
      { raDeg: 85.1897, decDeg: -1.9426, color: [0, 255, 120], radiusPx: 4 },
    ];
    await app.js(`(() => {
      __bh.telescope.injectSynthetic({ raDeg: 84.0534, decDeg: -1.2019, fovDeg: 14, size: 512, stars: ${JSON.stringify(stars)}, invertRa: false });
      __bh.telescope.deepSky({ opacity: 0.7, blendMode: "screen" });
      return true;
    })()`);
    await Bun.sleep(500);
    await app.shot(`${OUT}/orion-synthetic-aligned.png`);

    // Negative control: inverted RA shifts Mintaka & Alnitak to opposite sides
    await app.js(`(() => {
      __bh.telescope.injectSynthetic({ raDeg: 84.0534, decDeg: -1.2019, fovDeg: 14, size: 512, stars: ${JSON.stringify(stars)}, invertRa: true });
      return true;
    })()`);
    await Bun.sleep(500);
    await app.shot(`${OUT}/orion-synthetic-inverted-control.png`);

    // Exit telescope: deepSky must turn off cleanly
    await app.js(`(__bh.telescope.close(), true)`);
    await Bun.sleep(500);
    const closed = await app.js<ReturnType<TelescopeApi["state"]>>(`__bh.telescope.state()`);
    expect(closed.open).toBe(false);
    expect(closed.deepSky.enabled).toBe(false);
  }, 60_000);
});
