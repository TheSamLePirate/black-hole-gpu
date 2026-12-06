import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import type { TelescopeApi } from "../../src/telescope/controller";
import { App, E2E, stopServer } from "./lib/app";

// E2E verification (local Mac) of:
// 1. True multi-layer spectral compositing (Layer 1 DSS2 + Layer 2 H-alpha Crimson & AllWISE IR)
// 2. Live native FITS import by URL (real binary FITS from CDS Alasky with WCS extraction)
// 3. General Exposure (EV) control on Saturn

const OUT = process.env.E2E_SHOTS || "docs/progress/telescope/multilayer";

describe.skipIf(!E2E)("Telescope Multi-Layer Spectral & FITS Import", () => {
  let app: App;

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1280, height: 800, lang: "fr", tiles: false });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(__bh.game.setDate("2026-01-10T22:00:00Z"), __bh.settings.weather = "fair", __bh.settings.earthClouds = 0, true)`);
    await app.js(
      `__bh.tars.tools().find((t) => t.name === "place_ship").run({ mode: "walk", query: "48.40, 2.70" }, new AbortController().signal)`,
    );
    await app.waitFor("__bh.camera.character.active", 30_000);
    await Bun.sleep(1000);
    await app.press("KeyY", "y");
    await app.waitFor("__bh.telescope.state().open", 10_000);
    await app.js(`(__bh.telescope.setNorthUp(true), __bh.settings.animate = false, true)`);
  }, 200_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("1. Multi-layer composite: Orion DSS2 (Layer 1) + Finkbeiner H-α Crimson (Layer 2)", async () => {
    await app.js(`(() => {
      __bh.telescope.drawer(null);
      __bh.telescope.aimRaDec(85.0, -2.0, "Orion · DSS2 + H-α", 14.0);
      __bh.settings.skyLines = true;
      __bh.settings.skyNames = true;
      __bh.settings.starNames = true;
      return true;
    })()`);
    await app.waitFor(`Math.abs(__bh.telescope.state().fovDeg - 14.0) < 0.5`, 8_000);
    await Bun.sleep(500);

    await app.js(`(() => {
      __bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 0.95, blendMode: "fade" });
      __bh.telescope.overlay({ enabled: true, survey: "halpha", opacity: 0.72, blendMode: "add", intensity: 1.2, tint: "halpha" });
      return true;
    })()`);
    await app.waitFor(`__bh.telescope.state().deepSky.status === "ready" && __bh.telescope.state().overlay.status === "ready"`, 30_000);
    await Bun.sleep(600);
    await app.shot(`${OUT}/orion-dss2-plus-halpha.png`);
  }, 90_000);

  test("2. Multi-layer composite: M42 DSS2 (Layer 1) + AllWISE IR (Layer 2) + UI Drawer", async () => {
    await app.js(`(() => {
      __bh.settings.skyLines = false;
      __bh.settings.skyNames = false;
      __bh.settings.starNames = false;
      __bh.telescope.deepSky({ enabled: false });
      __bh.telescope.overlay({ enabled: false });
      __bh.telescope.aim("M42");
      __bh.telescope.setFov(2.2);
      return true;
    })()`);
    await app.waitFor(`Math.abs(__bh.telescope.state().fovDeg - 2.2) < 0.1`, 8_000);
    await Bun.sleep(500);

    await app.js(`(() => {
      __bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 1.0, blendMode: "fade" });
      __bh.telescope.overlay({ enabled: true, survey: "allwise", opacity: 0.6, blendMode: "screen", intensity: 1.15, tint: "none" });
      __bh.telescope.drawer("deepsky");
      return true;
    })()`);
    await app.waitFor(`__bh.telescope.state().deepSky.status === "ready" && __bh.telescope.state().overlay.status === "ready"`, 30_000);
    await Bun.sleep(600);
    await app.shot(`${OUT}/m42-dss2-plus-allwise-ui.png`);
  }, 90_000);

  test("3. Live native FITS import by URL (real binary FITS with TAN WCS)", async () => {
    const fitsUrl =
      "https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS/P/PanSTARRS/DR1/color-z-zg-g&width=512&height=512&fov=0.3&projection=TAN&coordsys=icrs&ra=202.4696&dec=47.1953&format=fits";
    await app.js(`(() => {
      __bh.game.setDate("2026-05-15T23:00:00Z");
      __bh.telescope.overlay({ enabled: false });
      __bh.telescope.drawer(null);
      return true;
    })()`);
    const meta = await app.js<NonNullable<ReturnType<TelescopeApi["state"]>["imported"]["base"]>>(
      `__bh.telescope.importUrl(${JSON.stringify(fitsUrl)}, "base")`,
    );
    expect(meta.format).toBe("fits");
    expect(meta.hasWcs).toBe(true);
    expect(meta.width).toBe(512);
    expect(meta.height).toBe(512);
    expect(meta.wcs.raDeg).toBeCloseTo(202.4696, 3);
    expect(meta.wcs.decDeg).toBeCloseTo(47.1953, 3);

    await app.js(`(__bh.telescope.aimRaDec(${meta.wcs.raDeg}, ${meta.wcs.decDeg}, "FITS importé · M51", 0.28), true)`);
    await app.waitFor(`Math.abs(__bh.telescope.state().fovDeg - 0.28) < 0.02`, 8_000);
    await Bun.sleep(600);
    await app.shot(`${OUT}/m51-imported-fits.png`);
  }, 90_000);

  test("4. General Exposure (EV) control on Saturn", async () => {
    await app.js(`(() => {
      __bh.game.setDate("2026-01-10T21:00:00Z");
      __bh.settings.animate = true;
      __bh.telescope.deepSky({ enabled: false });
      __bh.telescope.overlay({ enabled: false });
      __bh.telescope.setNorthUp(false);
      __bh.telescope.aim("Saturn", "best");
      __bh.telescope.setFov(0.045);
      __bh.telescope.setExposureEv(-2.2);
      __bh.telescope.drawer("instrument");
      return true;
    })()`);
    await Bun.sleep(2400);
    const st = await app.js<ReturnType<TelescopeApi["state"]>>(`__bh.telescope.state()`);
    expect(st.exposureEv).toBeCloseTo(-2.2, 2);
    await app.shot(`${OUT}/saturn-exposure-ev-ui.png`);
  }, 90_000);
});
