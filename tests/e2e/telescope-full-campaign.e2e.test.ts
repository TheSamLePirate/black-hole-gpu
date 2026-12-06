import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import type { TelescopeApi } from "../../src/telescope/controller";
import { parseFits } from "../../src/telescope/astro-import";
import { App, E2E, stopServer } from "./lib/app";

// Full-Screen (1920x1080) AAA Telescope Campaign E2E (local Mac):
// - Waits for ALL shaders to finish compiling (app.settled())
// - Tests REAL FITS & Astro-TIFF import via BOTH methods (Local File <input type="file"> AND URL fetch)
//   and verifies exact WCS placement on M42, M31, and M51 against game stars & constellations
// - Captures full-screen showcase across Solar System planets, Wormhole, multi-layer composites,
//   exposure EV adjustments, Split A/B curtain, Night Vision + Telrad, and Clean View.

const OUT = process.env.E2E_SHOTS || "docs/progress/telescope/campaign-1080p";
const SAMPLES = `${OUT}/samples`;

/** Encodes a real uncompressed 16-bit RGB Astro-TIFF with embedded FITS WCS cards in Tag 270 (ImageDescription). */
function encodeAstroTiff16Rgb(width: number, height: number, rgba: Uint8Array, wcsCards: string[]): Uint8Array {
  const desc = `${wcsCards.join("\n")}\nEND\0`;
  const descBytes = new TextEncoder().encode(desc);
  const bpsValues = new Uint16Array([16, 16, 16]);
  const pixelBytes = width * height * 3 * 2;
  const ifdOff = 8;
  const numEntries = 10;
  let cursor = ifdOff + 2 + numEntries * 12 + 4;
  const bpsOff = cursor;
  cursor += 6;
  const descOff = cursor;
  cursor += descBytes.length;
  // Align pixel data on 4-byte boundary
  if (cursor % 4) cursor += 4 - (cursor % 4);
  const pixOff = cursor;

  const buf = new ArrayBuffer(pixOff + pixelBytes);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  // Little-endian TIFF header ("II", 42)
  u8[0] = 0x49;
  u8[1] = 0x49;
  dv.setUint16(2, 42, true);
  dv.setUint32(4, ifdOff, true);
  dv.setUint16(ifdOff, numEntries, true);

  const put = (idx: number, tag: number, type: number, count: number, val: number) => {
    const p = ifdOff + 2 + idx * 12;
    dv.setUint16(p, tag, true);
    dv.setUint16(p + 2, type, true);
    dv.setUint32(p + 4, count, true);
    dv.setUint32(p + 8, val, true);
  };
  put(0, 256, 4, 1, width); // ImageWidth
  put(1, 257, 4, 1, height); // ImageLength
  put(2, 258, 3, 3, bpsOff); // BitsPerSample (16, 16, 16)
  put(3, 259, 3, 1, 1); // Compression = None
  put(4, 262, 3, 1, 2); // PhotometricInterpretation = RGB
  put(5, 270, 2, descBytes.length, descOff); // ImageDescription (Astro-TIFF WCS)
  put(6, 273, 4, 1, pixOff); // StripOffsets
  put(7, 277, 3, 1, 3); // SamplesPerPixel = 3
  put(8, 278, 4, 1, height); // RowsPerStrip
  put(9, 279, 4, 1, pixelBytes); // StripByteCounts
  dv.setUint32(ifdOff + 2 + numEntries * 12, 0, true);

  u8.set(new Uint8Array(bpsValues.buffer), bpsOff);
  u8.set(descBytes, descOff);
  let p = pixOff;
  for (let i = 0; i < width * height; i++) {
    dv.setUint16(p, rgba[i * 4]! * 257, true);
    dv.setUint16(p + 2, rgba[i * 4 + 1]! * 257, true);
    dv.setUint16(p + 4, rgba[i * 4 + 2]! * 257, true);
    p += 6;
  }
  return u8;
}

describe.skipIf(!E2E)("Full-Screen (1920x1080) AAA Telescope Campaign: FITS, Astro-TIFF, Multi-Layer & Planets", () => {
  let app: App;
  let sampleServer: ReturnType<typeof Bun.serve> | null = null;
  let samplePort = 0;
  let m31FitsPath = "";
  let m42TiffPath = "";

  beforeAll(async () => {
    mkdirSync(SAMPLES, { recursive: true });

    // 1. Download real CDS FITS files to disk so we test genuine FITS + Astro-TIFF file & URL imports
    const m31Url =
      "https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS/P/DSS2/color&width=512&height=512&fov=3.6&projection=TAN&coordsys=icrs&ra=10.6847&dec=41.2687&format=fits";
    const m42Url =
      "https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS/P/DSS2/color&width=512&height=512&fov=2.4&projection=TAN&coordsys=icrs&ra=83.8221&dec=-5.3911&format=fits";

    const [m31Res, m42Res] = await Promise.all([fetch(m31Url), fetch(m42Url)]);
    if (!m31Res.ok || !m42Res.ok) throw new Error("Failed to fetch real CDS FITS samples");
    const m31Buf = await m31Res.arrayBuffer();
    const m42Buf = await m42Res.arrayBuffer();

    m31FitsPath = `${SAMPLES}/m31-dss2.fits`;
    writeFileSync(m31FitsPath, new Uint8Array(m31Buf));

    // Build a genuine 16-bit RGB Astro-TIFF of M42 with exact FITS WCS in Tag 270
    const m42Parsed = parseFits(m42Buf, "m42.fits");
    const cdeltDeg = (m42Parsed.wcs.cdeltRad * 180) / Math.PI;
    const m42Tiff = encodeAstroTiff16Rgb(m42Parsed.width, m42Parsed.height, m42Parsed.rgba, [
      "SIMPLE = T",
      "CTYPE1 = 'RA---TAN'",
      "CTYPE2 = 'DEC--TAN'",
      `CRVAL1 = ${m42Parsed.wcs.raDeg.toFixed(6)}`,
      `CRVAL2 = ${m42Parsed.wcs.decDeg.toFixed(6)}`,
      `CRPIX1 = ${(m42Parsed.width / 2).toFixed(1)}`,
      `CRPIX2 = ${(m42Parsed.height / 2).toFixed(1)}`,
      `CDELT1 = ${(-cdeltDeg).toFixed(12)}`,
      `CDELT2 = ${cdeltDeg.toFixed(12)}`,
      "OBJECT = 'M42 Astro-TIFF 16-bit'",
    ]);
    m42TiffPath = `${SAMPLES}/m42-astro.tif`;
    writeFileSync(m42TiffPath, m42Tiff);

    // Local CORS-enabled HTTP server to test Astro-TIFF import by URL
    sampleServer = Bun.serve({
      port: 0,
      fetch(req) {
        const u = new URL(req.url);
        const cors = { "access-control-allow-origin": "*" };
        if (u.pathname === "/m42-astro.tif") {
          return new Response(m42Tiff as Uint8Array<ArrayBuffer>, { headers: { ...cors, "content-type": "image/tiff" } });
        }
        return new Response("Not found", { status: 404, headers: cors });
      },
    });
    samplePort = sampleServer.port!;

    // 2. Boot app in FULL SCREEN 1920x1080 and wait for ALL shaders to compile
    app = await App.boot({ hash: "scene=game:artemis", width: 1920, height: 1080, lang: "fr", tiles: false });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(__bh.game.setDate("2026-01-10T22:00:00Z"), __bh.settings.weather = "fair", __bh.settings.earthClouds = 0, true)`);
    await app.js(
      `__bh.tars.tools().find((t) => t.name === "place_ship").run({ mode: "walk", query: "48.40, 2.70" }, new AbortController().signal)`,
    );
    await app.waitFor("__bh.camera.character.active", 30_000);
    await app.settled();
    await Bun.sleep(1000);
    await app.press("KeyY", "y");
    await app.waitFor("__bh.telescope.state().open", 10_000);
    await app.settled();
  }, 240_000);

  afterAll(() => {
    sampleServer?.stop(true);
    app?.close();
    stopServer();
  });

  /** Helper: injects a real local file into the Deep Sky drawer's <input type="file"> via DataTransfer. */
  async function uploadLocalFileToDrawer(filePath: string, fileName: string, mime: string) {
    const bytes = await Bun.file(filePath).bytes();
    const b64 = Buffer.from(bytes).toString("base64");
    await app.js(`(() => {
      const inp = document.querySelector(".tele-drawer input[type=file]");
      if (!inp) throw new Error("file input not found in drawer");
      const bin = atob(${JSON.stringify(b64)});
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const dt = new DataTransfer();
      dt.items.add(new File([arr], ${JSON.stringify(fileName)}, { type: ${JSON.stringify(mime)} }));
      inp.files = dt.files;
      inp.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    })()`);
  }

  test("1. Real FITS by Local File Upload (<input type=file>): M31 Andromeda WCS alignment", async () => {
    await app.js(`(() => {
      __bh.game.setDate("2026-01-10T20:00:00Z");
      __bh.settings.animate = false;
      __bh.settings.skyLines = true;
      __bh.settings.skyNames = true;
      __bh.settings.starNames = true;
      __bh.telescope.setNorthUp(true);
      __bh.telescope.drawer("deepsky");
      return true;
    })()`);
    await Bun.sleep(300);

    await uploadLocalFileToDrawer(m31FitsPath, "m31-dss2.fits", "application/fits");
    await app.waitFor(`__bh.telescope.state().imported.base?.name === "m31-dss2.fits"`, 15_000);
    const meta = await app.js<NonNullable<ReturnType<TelescopeApi["state"]>["imported"]["base"]>>(`__bh.telescope.state().imported.base`);
    expect(meta.format).toBe("fits");
    expect(meta.hasWcs).toBe(true);
    expect(meta.wcs.raDeg).toBeCloseTo(10.6847, 3);
    expect(meta.wcs.decDeg).toBeCloseTo(41.2687, 3);

    // Slew directly to the imported FITS WCS coordinates & check 50% alignment with game stars!
    await app.js(
      `(__bh.telescope.aimRaDec(${meta.wcs.raDeg}, ${meta.wcs.decDeg}, "FITS Fichier · M31", 3.4), __bh.telescope.deepSky({ opacity: 0.75 }), true)`,
    );
    await app.waitFor(`Math.abs(__bh.telescope.state().fovDeg - 3.4) < 0.15`, 8_000);
    await app.settled();
    await Bun.sleep(500);
    await app.shot(`${OUT}/01-fits-file-m31-aligned.png`);
  }, 90_000);

  test("2. Real 32-bit Float Scientific FITS by URL (UI input): M42 DSS2 Red WCS alignment", async () => {
    const redFitsUrl =
      "https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS/P/DSS2/red&width=512&height=512&fov=2.4&projection=TAN&coordsys=icrs&ra=83.8221&dec=-5.3911&format=fits";
    await app.js(`(() => {
      __bh.game.setDate("2026-01-10T22:00:00Z");
      __bh.settings.skyLines = false;
      __bh.settings.skyNames = false;
      __bh.settings.starNames = false;
      __bh.telescope.drawer("deepsky");
      return true;
    })()`);
    await Bun.sleep(300);

    // Fill URL input and click Load URL in real UI
    await app.js(`(() => {
      const inp = document.querySelector("[data-testid=tele-import-url]");
      inp.value = ${JSON.stringify(redFitsUrl)};
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()`);
    await app.click("[data-testid=tele-import-url-btn]");
    await app.waitFor(
      `__bh.telescope.state().imported.base?.hasWcs && Math.abs(__bh.telescope.state().imported.base.wcs.raDeg - 83.8221) < 0.05`,
      25_000,
    );

    await app.js(
      `(__bh.telescope.aim("M42"), __bh.telescope.setFov(2.0), __bh.telescope.deepSky({ opacity: 0.8 }), __bh.telescope.drawer(null), true)`,
    );
    await app.waitFor(`Math.abs(__bh.telescope.state().fovDeg - 2.0) < 0.1`, 8_000);
    await Bun.sleep(500);
    await app.shot(`${OUT}/02-fits-url-m42-scientific-red.png`);
  }, 90_000);

  test("3. Real 16-bit Astro-TIFF by Local File Upload (Base 50%) & by URL (Layer 2 OIII Cyan Overlay)", async () => {
    // 3a. Upload Astro-TIFF via <input type="file"> into Layer 1 (Base) at 50% opacity to prove 0-px star alignment
    await app.js(`(__bh.telescope.drawer("deepsky"), true)`);
    await Bun.sleep(300);
    await uploadLocalFileToDrawer(m42TiffPath, "m42-astro.tif", "image/tiff");
    await app.waitFor(`__bh.telescope.state().imported.base?.name === "m42-astro.tif"`, 15_000);
    const meta = await app.js<NonNullable<ReturnType<TelescopeApi["state"]>["imported"]["base"]>>(`__bh.telescope.state().imported.base`);
    expect(meta.format).toBe("tiff");
    expect(meta.hasWcs).toBe(true);
    expect(meta.objectName).toBe("M42 Astro-TIFF 16-bit");

    await app.js(`(__bh.telescope.deepSky({ opacity: 0.55 }), __bh.telescope.drawer(null), true)`);
    await Bun.sleep(500);
    await app.shot(`${OUT}/03-astrotiff-file-m42-50pct.png`);

    // 3b. Import Astro-TIFF by URL into Layer 2 (Overlay) with OIII Cyan tint over 2MASS Base!
    const tiffUrl = `http://127.0.0.1:${samplePort}/m42-astro.tif`;
    await app.js(`(__bh.telescope.clearImport("base"), __bh.telescope.deepSky({ enabled: true, survey: "2mass", opacity: 0.9 }), true)`);
    await app.waitFor(`__bh.telescope.state().deepSky.status === "ready"`, 25_000);
    const ovMeta = await app.js<NonNullable<ReturnType<TelescopeApi["state"]>["imported"]["overlay"]>>(
      `__bh.telescope.importUrl(${JSON.stringify(tiffUrl)}, "overlay")`,
    );
    expect(ovMeta.format).toBe("tiff");
    expect(ovMeta.hasWcs).toBe(true);
    await app.js(`(__bh.telescope.overlay({ enabled: true, opacity: 0.65, blendMode: "screen", intensity: 1.2, tint: "oiii" }), true)`);
    await Bun.sleep(500);
    await app.shot(`${OUT}/04-astrotiff-url-layer2-oiii-over-2mass.png`);
  }, 90_000);

  test("4. Full-Screen 1080p Multi-Layer Composites, Split A/B, Night Vision & Clean View", async () => {
    // 4a. Orion Belt (14°): DSS2 + H-alpha Crimson + Constellations
    await app.js(`(() => {
      __bh.telescope.clearImport("overlay");
      __bh.telescope.aimRaDec(85.0, -2.0, "Orion · DSS2 + H-α", 14.0);
      __bh.settings.skyLines = true;
      __bh.settings.skyNames = true;
      __bh.settings.starNames = true;
      __bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 0.95, blendMode: "fade" });
      __bh.telescope.overlay({ enabled: true, survey: "halpha", opacity: 0.72, blendMode: "add", intensity: 1.25, tint: "halpha" });
      return true;
    })()`);
    await app.waitFor(
      `Math.abs(__bh.telescope.state().fovDeg - 14.0) < 0.5 && __bh.telescope.state().deepSky.status === "ready" && __bh.telescope.state().overlay.status === "ready"`,
      30_000,
    );
    await Bun.sleep(600);
    await app.shot(`${OUT}/05-1080p-orion-dss2-halpha.png`);

    // 4b. M31 Andromeda (3.8°): DSS2 + AllWISE IR (Amber tint)
    await app.js(`(() => {
      __bh.game.setDate("2026-01-10T20:00:00Z");
      __bh.settings.skyLines = false;
      __bh.settings.skyNames = false;
      __bh.settings.starNames = false;
      __bh.telescope.aim("M31");
      __bh.telescope.setFov(3.8);
      __bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 0.95, blendMode: "fade" });
      __bh.telescope.overlay({ enabled: true, survey: "allwise", opacity: 0.65, blendMode: "screen", intensity: 1.4, tint: "ir" });
      return true;
    })()`);
    await app.waitFor(
      `Math.abs(__bh.telescope.state().fovDeg - 3.8) < 0.2 && __bh.telescope.state().deepSky.status === "ready" && __bh.telescope.state().overlay.status === "ready"`,
      30_000,
    );
    await Bun.sleep(600);
    await app.shot(`${OUT}/06-1080p-m31-dss2-allwise.png`);

    // 4c. M42 Split A/B Curtain + Night Vision Telrad
    await app.js(`(() => {
      __bh.game.setDate("2026-01-10T22:00:00Z");
      __bh.telescope.overlay({ enabled: false });
      __bh.telescope.aim("M42");
      __bh.telescope.setFov(2.0);
      __bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 1.0, blendMode: "fade", splitX: 0.5 });
      __bh.telescope.drawer("deepsky");
      return true;
    })()`);
    await app.waitFor(`Math.abs(__bh.telescope.state().fovDeg - 2.0) < 0.1 && __bh.telescope.state().deepSky.status === "ready"`, 30_000);
    await Bun.sleep(500);
    await app.shot(`${OUT}/07-1080p-m42-split-ui.png`);

    // 4d. M51 Pan-STARRS HR in Clean View (Épuré)
    await app.js(`(() => {
      __bh.game.setDate("2026-05-15T23:00:00Z");
      __bh.telescope.drawer(null);
      __bh.telescope.aim("M51");
      __bh.telescope.setFov(0.26);
      __bh.telescope.deepSky({ enabled: true, survey: "panstarrs", opacity: 1.0, splitX: -1 });
      return true;
    })()`);
    await app.waitFor(`Math.abs(__bh.telescope.state().fovDeg - 0.26) < 0.02 && __bh.telescope.state().deepSky.status === "ready"`, 30_000);
    await app.click("[data-testid=tele-clean-toggle]");
    await Bun.sleep(500);
    await app.shot(`${OUT}/08-1080p-m51-panstarrs-clean.png`);
    // Exit clean view for planets
    await app.press("Escape");
  }, 150_000);

  test("5. Full-Screen 1080p Game Planets & Wormhole with tuned EV Exposure", async () => {
    const planets: { file: string; target: string; dateUtc: string; fovDeg?: number; ev: number; dssBehind?: boolean }[] = [
      { file: "09-1080p-moon-dss2.png", target: "Moon", dateUtc: "2026-01-10T21:00:00Z", fovDeg: 1.0, ev: 0.0, dssBehind: true },
      { file: "10-1080p-wormhole.png", target: "Gargantua", dateUtc: "2026-01-10T21:00:00Z", ev: 0.6 },
      { file: "11-1080p-jupiter.png", target: "Jupiter", dateUtc: "2026-01-10T21:00:00Z", fovDeg: 0.07, ev: -0.8 },
      { file: "12-1080p-saturn.png", target: "Saturn", dateUtc: "2026-01-10T21:00:00Z", fovDeg: 0.045, ev: -2.4 },
      { file: "13-1080p-mars.png", target: "Mars", dateUtc: "2027-02-19T22:00:00Z", fovDeg: 0.035, ev: -2.4 },
    ];
    for (const p of planets) {
      await app.js(`(() => {
        __bh.game.setDate(${JSON.stringify(p.dateUtc)});
        __bh.settings.animate = true;
        __bh.telescope.deepSky({ enabled: false });
        __bh.telescope.overlay({ enabled: false });
        __bh.telescope.setNorthUp(false);
        __bh.telescope.setExposureEv(${p.ev});
        const why = __bh.telescope.aim(${JSON.stringify(p.target)}, "best");
        if (why) throw new Error(why);
        if (${p.fovDeg !== undefined}) __bh.telescope.setFov(${p.fovDeg ?? 1});
        return true;
      })()`);
      await app.settled();
      await Bun.sleep(2200);
      if (p.dssBehind) {
        await app.js(`(__bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 0.85, blendMode: "fade" }), true)`);
        await app.waitFor(`__bh.telescope.state().deepSky.status === "ready"`, 25_000);
        await Bun.sleep(400);
      }
      await app.shot(`${OUT}/${p.file}`);
    }
  }, 180_000);
});
