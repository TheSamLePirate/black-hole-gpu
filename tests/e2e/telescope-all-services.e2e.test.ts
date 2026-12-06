// Local Mac 1080p E2E verification of ALL keyless astronomy services:
// 1. CDS Sesame Name Resolver (IC 434 Horsehead Nebula, outside Messier)
// 2. CDS MocServer live coverage detection (Hubble, JWST, XMM-Newton, DESI DR10 on M42)
// 3. Multi-wavelength & Space Telescopes (Hubble HST, DESI DR10, GALEX UV, XMM X-Ray, Fermi Gamma, NVSS Radio)
// 4. SIMBAD TAP field identification & DESI Legacy Survey 32-bit FITS direct import.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, stopServer } from "./lib/app";

const OUT = "docs/progress/telescope/all-services";

describe.skipIf(!process.env.E2E)("Telescope All Keyless Astronomy Services (1080p)", () => {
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

  async function waitCutout() {
    await app.waitFor("__bh.telescope.state().deepSky.status === 'ready'", 45_000);
    await app.settled();
    await Bun.sleep(300);
  }

  test("1. CDS Sesame resolves NGC 4565 (Needle Galaxy) + DESI Legacy DR10 ultra-deep optical", async () => {
    const resolved = await app.js<{ name: string; raDeg: number; decDeg: number; resolver: string } | null>(
      `__bh.telescope.aimOnline("NGC 4565", 0.35)`,
    );
    expect(resolved).not.toBeNull();
    expect(resolved!.raDeg).toBeCloseTo(189.08, 0);
    expect(resolved!.decDeg).toBeCloseTo(25.99, 0);

    await app.js(`(__bh.telescope.deepSky({ enabled: true, survey: "desi", opacity: 0.92 }), __bh.telescope.drawer(null), true)`);
    await waitCutout();
    await app.snap(`${OUT}/01-sesame-ic434-desi-dr10.png`);
  }, 90_000);

  test("2. CDS MocServer coverage + Hubble (HST) + SIMBAD TAP field identification on M42", async () => {
    await app.js(`(__bh.telescope.aim("M42"), __bh.telescope.setFov(0.32), true)`);
    await app.settled();

    const cov = await app.js<string[]>(`__bh.telescope.coverage()`);
    expect(cov).toContain("hst");
    expect(cov).toContain("desi");
    expect(cov).toContain("xmm");

    const simbad = await app.js<{ id: string; otype: string }[]>(`__bh.telescope.identifyField(10)`);
    expect(simbad.length).toBeGreaterThan(2);

    await app.js(`(__bh.telescope.deepSky({ enabled: true, survey: "hst", opacity: 0.92 }), __bh.telescope.drawer("deepsky"), true)`);
    await waitCutout();
    await app.snap(`${OUT}/02-hubble-m42-mocserver.png`);
  }, 90_000);

  test("3. Full Spectrum: GALEX UV (M31), XMM-Newton X-Ray (M42), NVSS Radio 1.4 GHz (M1 Crab)", async () => {
    // M31 in GALEX Ultraviolet
    await app.js(`(
      __bh.telescope.aim("M31"),
      __bh.telescope.setFov(2.2),
      __bh.telescope.deepSky({ enabled: true, survey: "galex", opacity: 0.9 }),
      __bh.telescope.drawer(null),
      true
    )`);
    await waitCutout();
    await app.snap(`${OUT}/03-galex-uv-m31.png`);

    // M42 in DSS2 + XMM-Newton X-Ray Overlay (Multi-layer!)
    await app.js(`(
      __bh.telescope.aim("M42"),
      __bh.telescope.setFov(0.8),
      __bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 0.85 }),
      __bh.telescope.overlay({ enabled: true, survey: "xmm", opacity: 0.78, blendMode: "screen", intensity: 1.5, tint: "none" }),
      true
    )`);
    await waitCutout();
    await app.waitFor("__bh.telescope.state().overlay.status === 'ready'", 45_000);
    await app.settled();
    await Bun.sleep(300);
    await app.snap(`${OUT}/04-dss2-plus-xmm-xray-m42.png`);

    // M1 Crab Nebula in NVSS 1.4 GHz Radio + DSS2
    await app.js(`(
      __bh.telescope.aim("M1"),
      __bh.telescope.setFov(0.35),
      __bh.telescope.overlay({ enabled: false }),
      __bh.telescope.deepSky({ enabled: true, survey: "nvss", opacity: 0.9 }),
      true
    )`);
    await waitCutout();
    await app.snap(`${OUT}/05-nvss-radio-m1-crab.png`);
  }, 150_000);

  test("4. DESI Legacy Survey 32-bit scientific FITS direct import on M51 (Whirlpool Galaxy)", async () => {
    const res = await app.js<{ name: string; raDeg: number; decDeg: number } | null>(`__bh.telescope.aimOnline("NGC 5194", 0.28)`);
    expect(res).not.toBeNull();
    await app.settled();

    const imp = await app.js<{ format: string; hasWcs: boolean; width: number; height: number }>(
      `__bh.telescope.importLegacyFits("base", "ls-dr10")`,
    );
    expect(imp.format).toBe("fits");
    expect(imp.hasWcs).toBe(true);
    expect(imp.width).toBe(512);
    await app.settled();
    await Bun.sleep(300);
    await app.snap(`${OUT}/06-legacy-fits-32bit-ngc2024.png`);
  }, 90_000);
});
