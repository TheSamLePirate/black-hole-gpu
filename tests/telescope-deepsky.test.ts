import { describe, expect, test } from "bun:test";
import { findMessier, fmtDecDms, fmtRaHms, MESSIER, parseRaDec, raDecToHome, raDecToIcrs, searchMessier } from "../src/telescope/messier";
import {
  buildTanWcs,
  cutoutCoversView,
  DEEP_SKY_SURVEYS,
  getSurvey,
  hips2fitsUrl,
  projectIcrsToWcsUv,
  renderSyntheticWcsImage,
  surveyCoversDec,
  unprojectWcsUvToIcrs,
} from "../src/telescope/surveys";
import { findObservable, observeCatalog } from "../src/ui/observe";
import { spotOf } from "../src/system/observing";
import { icrsOf } from "../src/skychart";
import {
  composeBandMapping,
  detectBandOrder,
  detectMonoFilterTint,
  floatToHalf,
  halfToFloat,
  parseAstroFile,
  parseAstroTiff,
  parseFits,
} from "../src/telescope/astro-import";
import { buildLegacySurveyFitsUrl, parseSesameResponse } from "../src/telescope/astro-services";
import { TelescopeController } from "../src/telescope/controller";
import type { DeepSkyStackLayerGpu } from "../src/telescope/deep-sky-pass";
import { CameraController } from "../src/controls";
import { defaultSettings, presets } from "../src/settings";
import { setHomePose } from "../src/camera";
import { setSceneTime } from "../src/wormhole";
import { EPOCH_DATE } from "../src/system/solar";
import { eclOf } from "../src/system/orientation";
import { ourGroundPose } from "../src/game/place";
import { dot, lin } from "../src/math/vec3";
import { M_METRES, M_SECONDS } from "../src/units";

describe("Messier 110 offline catalog & coordinate parsing", () => {
  test("contains all 110 unique Messier objects M1..M110 with valid unit vectors", () => {
    expect(MESSIER.length).toBe(110);
    const ids = new Set(MESSIER.map((m) => m.id));
    expect(ids.size).toBe(110);
    for (let i = 1; i <= 110; i++) {
      const m = findMessier(`M${i}`);
      expect(m).not.toBeNull();
      expect(m!.num).toBe(i);
      expect(m!.raDeg).toBeGreaterThanOrEqual(0);
      expect(m!.raDeg).toBeLessThan(360);
      expect(m!.decDeg).toBeGreaterThanOrEqual(-90);
      expect(m!.decDeg).toBeLessThanOrEqual(90);
      const icrsLen = Math.hypot(m!.icrs[0], m!.icrs[1], m!.icrs[2]);
      const homeLen = Math.hypot(m!.v[0], m!.v[1], m!.v[2]);
      expect(Math.abs(icrsLen - 1)).toBeLessThan(1e-9);
      expect(Math.abs(homeLen - 1)).toBeLessThan(1e-9);
      // Round-trip eclOf -> icrsOf matches original ICRS vector
      const back = icrsOf(m!.v);
      expect(Math.hypot(back[0] - m!.icrs[0], back[1] - m!.icrs[1], back[2] - m!.icrs[2])).toBeLessThan(1e-9);
    }
  });

  test("finds M42, M31, M45 by ID, NGC, English and French common names", () => {
    expect(findMessier("M42")?.id).toBe("M42");
    expect(findMessier("m 042")?.id).toBe("M42");
    expect(findMessier("Nébuleuse d'Orion")?.id).toBe("M42");
    expect(findMessier("Orion Nebula")?.id).toBe("M42");
    expect(findMessier("NGC 1976")?.id).toBe("M42");
    expect(findMessier("Galaxie d'Andromède")?.id).toBe("M31");
    expect(findMessier("Pléiades")?.id).toBe("M45");
    expect(searchMessier("Ori").some((m) => m.id === "M42")).toBe(true);
  });

  test("parses sexagesimal and decimal RA/Dec coordinates", () => {
    const a = parseRaDec("05h35m17.3s -05°23'28\"");
    expect(a).not.toBeNull();
    expect(a!.raDeg).toBeCloseTo(83.8221, 3);
    expect(a!.decDeg).toBeCloseTo(-5.3911, 3);

    const b = parseRaDec("83.822, -5.391");
    expect(b).not.toBeNull();
    expect(b!.raDeg).toBeCloseTo(83.822, 4);
    expect(b!.decDeg).toBeCloseTo(-5.391, 4);

    const c = parseRaDec("00:42:44 +41:16:09");
    expect(c).not.toBeNull();
    expect(c!.raDeg).toBeCloseTo(10.6833, 2);
    expect(c!.decDeg).toBeCloseTo(41.269, 2);

    expect(parseRaDec("not a coord")).toBeNull();
    expect(fmtRaHms(83.8221, 0)).toBe("05h 35m 17s");
    expect(fmtDecDms(-5.3911, 0)).toBe("−05° 23′ 28″");
  });
});

describe("CDS HiPS2FITS TAN WCS projection & surveys", () => {
  test("matches exact CDS FITS CDELT1 scale for fov=2°, width=256", () => {
    const wcs = buildTanWcs(83.8221, -5.3911, 2.0, 256, 256);
    const cdeltDeg = (wcs.cdeltRad * 180) / Math.PI;
    // Measured directly from live CDS HiPS2FITS FITS header: CDELT1 = -0.0078132933712006
    expect(cdeltDeg).toBeCloseTo(0.0078132933712006, 12);
  });

  test("project/unproject round-trip is exact at Orion, RA 359°/0° wrap, and North Celestial Pole", () => {
    const cases = [
      { ra: 83.8221, dec: -5.3911, fov: 2.0, testRa: 84.2, testDec: -5.1 },
      { ra: 359.95, dec: 12.5, fov: 1.5, testRa: 0.15, testDec: 12.7 },
      { ra: 45.0, dec: 89.6, fov: 2.0, testRa: 225.0, testDec: 89.5 },
      { ra: 83.8221, dec: -5.3911, fov: 0.02, testRa: 83.825, testDec: -5.388 },
    ];
    for (const c of cases) {
      const wcs = buildTanWcs(c.ra, c.dec, c.fov, 512, 512);
      const dir = raDecToIcrs(c.testRa, c.testDec);
      const uv = projectIcrsToWcsUv(wcs, dir);
      expect(uv).not.toBeNull();
      const back = unprojectWcsUvToIcrs(wcs, uv![0], uv![1]);
      const err = Math.hypot(back[0] - dir[0], back[1] - dir[1], back[2] - dir[2]);
      expect(err).toBeLessThan(1e-9);
    }
  });

  test("East (+RA) projects to LEFT (u < 0.5) and North (+Dec) projects to TOP (v < 0.5)", () => {
    const wcs = buildTanWcs(83.8221, -5.3911, 4.0, 512, 512);
    const eastStar = projectIcrsToWcsUv(wcs, raDecToIcrs(84.8221, -5.3911))!;
    const northStar = projectIcrsToWcsUv(wcs, raDecToIcrs(83.8221, -4.3911))!;
    expect(eastStar[0]).toBeLessThan(0.4);
    expect(northStar[1]).toBeLessThan(0.4);
  });

  test("synthetic WCS calibration image places star peak at exact pixel and detects inverted-RA negative control", () => {
    const wcs = buildTanWcs(83.8221, -5.3911, 2.0, 256, 256);
    const starIcrs = raDecToIcrs(84.2, -5.1);
    const expectedUv = projectIcrsToWcsUv(wcs, starIcrs)!;
    const expectedX = Math.round(expectedUv[0] * 256 - 0.5);
    const expectedY = Math.round(expectedUv[1] * 256 - 0.5);

    const good = renderSyntheticWcsImage(wcs, [{ icrs: starIcrs, radiusPx: 2 }]);
    const bad = renderSyntheticWcsImage(wcs, [{ icrs: starIcrs, radiusPx: 2 }], { invertRa: true });

    const pixelAt = (buf: Uint8Array, x: number, y: number) => buf[(y * 256 + x) * 4]!;
    expect(pixelAt(good, expectedX, expectedY)).toBeGreaterThan(200);
    // Negative control (RA inverted): star is NOT at expectedX, it moved to the mirror side!
    expect(pixelAt(bad, expectedX, expectedY)).toBeLessThan(20);
  });

  test("survey catalog coverage & URL builder", () => {
    expect(DEEP_SKY_SURVEYS.length).toBe(19);
    const ps = getSurvey("panstarrs");
    expect(surveyCoversDec(ps, -5.4)).toBe(true);
    expect(surveyCoversDec(ps, -45)).toBe(false);
    const dss = getSurvey("dss2");
    expect(surveyCoversDec(dss, -85)).toBe(true);
    const wcs = buildTanWcs(83.8221, -5.3911, 2.0, 512, 512);
    const url = hips2fitsUrl(dss, wcs);
    expect(url).toContain("alasky.cds.unistra.fr/hips-image-services/hips2fits");
    expect(url).toContain("CDS%2FP%2FDSS2%2Fcolor");
    expect(url).toContain("projection=TAN");
    expect(url).toContain("coordsys=icrs");
    expect(cutoutCoversView(wcs, raDecToIcrs(83.8221, -5.3911), (0.5 * Math.PI) / 180, 1.0)).toBe(true);
  });

  test("observeCatalog integrates Messier DSOs and spotOf computes altitude/azimuth", () => {
    const cat = observeCatalog();
    expect(cat.some((it) => it.key === "messier:M42")).toBe(true);
    const m42 = findObservable("M42", cat);
    expect(m42).not.toBeNull();
    expect(m42!.o.kind).toBe("dso");
    // Observe from Paris on a winter night when Orion is high in the south
    const sp = spotOf(m42!.o, 48.8566, 2.3522, Date.UTC(2026, 0, 15, 21, 30, 0));
    expect(sp).not.toBeNull();
    expect(sp!.alt).toBeGreaterThan(30);
    const home = raDecToHome(83.8221, -5.3911);
    expect(Math.hypot(home[0], home[1], home[2])).toBeCloseTo(1, 9);
  });
});

describe("Native FITS & Astro-TIFF parser with WCS extraction", () => {
  test("parses 16-bit monochrome scientific FITS with TAN WCS and auto-stretches", () => {
    const cards = [
      "SIMPLE  =                    T / FITS standard",
      "BITPIX  =                   16 / 16-bit signed integer",
      "NAXIS   =                    2",
      "NAXIS1  =                    8",
      "NAXIS2  =                    8",
      "BZERO   =                32768",
      "BSCALE  =                    1",
      "CRVAL1  =              83.8221",
      "CRVAL2  =              -5.3911",
      "CDELT1  =               -0.025",
      "CDELT2  =                0.025",
      "OBJECT  = 'M42 Test'",
      "END",
    ];
    const header = cards
      .map((c) => c.padEnd(80, " "))
      .join("")
      .padEnd(2880, " ");
    const buf = new ArrayBuffer(2880 + 8 * 8 * 2);
    const u8 = new Uint8Array(buf);
    for (let i = 0; i < 2880; i++) u8[i] = header.charCodeAt(i);
    const dv = new DataView(buf, 2880);
    // Gradient ramp + bright star at pixel (4, 4)
    for (let i = 0; i < 64; i++) dv.setInt16(i * 2, -32768 + i * 200, false);
    dv.setInt16((4 * 8 + 4) * 2, 30000, false);

    const img = parseFits(buf, "m42.fits");
    expect(img.format).toBe("fits");
    expect(img.width).toBe(8);
    expect(img.height).toBe(8);
    expect(img.hasWcs).toBe(true);
    expect(img.objectName).toBe("M42 Test");
    expect(img.wcs.raDeg).toBeCloseTo(83.8221, 4);
    expect(img.wcs.decDeg).toBeCloseTo(-5.3911, 4);
    // Vertical flip: FITS y=4 -> top-down y=3
    const starR = img.rgba[(3 * 8 + 4) * 4]!;
    expect(starR).toBeGreaterThan(240);
  });

  test("parses uncompressed 16-bit Astro-TIFF with embedded ImageDescription WCS", () => {
    const desc = "CRVAL1 = 10.6847\nCRVAL2 = 41.2687\nCDELT1 = -0.05\nCDELT2 = 0.05\nOBJECT = 'M31 TIFF'\nEND\0";
    const descBytes = new TextEncoder().encode(desc);
    const w = 4;
    const h = 4;
    const pixelBytes = w * h * 2;
    const ifdOff = 8;
    const numEntries = 9;
    const afterIfd = ifdOff + 2 + numEntries * 12 + 4;
    const descOff = afterIfd;
    const pixOff = descOff + descBytes.length;
    const buf = new ArrayBuffer(pixOff + pixelBytes);
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    // Little-endian TIFF header
    u8[0] = 0x49;
    u8[1] = 0x49;
    dv.setUint16(2, 42, true);
    dv.setUint32(4, ifdOff, true);
    dv.setUint16(ifdOff, numEntries, true);

    const writeEntry = (idx: number, tag: number, type: number, count: number, val: number) => {
      const p = ifdOff + 2 + idx * 12;
      dv.setUint16(p, tag, true);
      dv.setUint16(p + 2, type, true);
      dv.setUint32(p + 4, count, true);
      dv.setUint32(p + 8, val, true);
    };
    writeEntry(0, 256, 4, 1, w); // ImageWidth
    writeEntry(1, 257, 4, 1, h); // ImageLength
    writeEntry(2, 258, 3, 1, 16); // BitsPerSample
    writeEntry(3, 259, 3, 1, 1); // Compression = none
    writeEntry(4, 270, 2, descBytes.length, descOff); // ImageDescription (Astro-TIFF WCS)
    writeEntry(5, 273, 4, 1, pixOff); // StripOffsets
    writeEntry(6, 277, 3, 1, 1); // SamplesPerPixel
    writeEntry(7, 278, 4, 1, h); // RowsPerStrip
    writeEntry(8, 279, 4, 1, pixelBytes); // StripByteCounts
    dv.setUint32(ifdOff + 2 + numEntries * 12, 0, true);
    u8.set(descBytes, descOff);
    for (let i = 0; i < w * h; i++) dv.setUint16(pixOff + i * 2, i * 4000, true);

    const img = parseAstroFile(buf, "m31.tif");
    expect(img.format).toBe("tiff");
    expect(img.width).toBe(4);
    expect(img.height).toBe(4);
    expect(img.hasWcs).toBe(true);
    expect(img.objectName).toBe("M31 TIFF");
    expect(img.wcs.raDeg).toBeCloseTo(10.6847, 4);
    expect(img.wcs.decDeg).toBeCloseTo(41.2687, 4);
    // Brightest pixel at bottom-right
    expect(img.rgba[15 * 4]!).toBeGreaterThan(240);
    // Also test parseAstroTiff directly
    expect(parseAstroTiff(buf, "m31.tiff").hasWcs).toBe(true);
  });
});

describe("Keyless public astronomy services (Sesame, Legacy Survey, 19 HiPS surveys)", () => {
  test("parses CDS Sesame plain-text response with J2000 RA/Dec, object type and canonical name", () => {
    const sample = [
      "#=S=SIMBAD (via CDS)",
      "%C HII",
      "%J 314.6834167 +44.3298889 = 20 58 44.02 +44 19 47.6",
      "%M.V 4.0",
      "%I.0 NGC  7000",
    ].join("\n");
    const r = parseSesameResponse("NGC 7000", sample);
    expect(r).not.toBeNull();
    expect(r!.name).toBe("NGC 7000");
    expect(r!.raDeg).toBeCloseTo(314.6834167, 5);
    expect(r!.decDeg).toBeCloseTo(44.3298889, 5);
    expect(r!.otype).toBe("HII");
    expect(r!.magV).toBeCloseTo(4.0, 1);
    expect(r!.resolver).toBe("SIMBAD");
    expect(parseSesameResponse("not-a-thing", "# nothing found")).toBeNull();
  });

  test("builds valid DESI Legacy Survey 32-bit FITS cutout URLs", () => {
    const u = buildLegacySurveyFitsUrl(202.4696, 47.1953, 0.5, "ls-dr10", 512);
    expect(u).toContain("https://www.legacysurvey.org/viewer/cutout.fits?");
    expect(u).toContain("layer=ls-dr10");
    expect(u).toContain("size=512");
    expect(u).toContain("ra=202.469600");
  });

  test("registers all 19 verified multi-wavelength & space-telescope HiPS surveys", () => {
    expect(DEEP_SKY_SURVEYS.length).toBe(19);
    const ids = new Set(DEEP_SKY_SURVEYS.map((s) => s.id));
    for (const id of [
      "dss2",
      "desi",
      "decaps",
      "mellinger",
      "gaia",
      "galex",
      "rosat",
      "xmm",
      "fermi",
      "haslam",
      "nvss",
      "hst",
      "euclid",
      "jwst",
    ]) {
      expect(ids.has(id as never)).toBe(true);
    }
  });
});

function buildSyntheticFitsBuffer(opts: {
  width: number;
  height: number;
  bands?: number;
  bitpix?: 16 | -32;
  extraCards?: string[];
  fill?: (b: number, x: number, y: number) => number;
}): ArrayBuffer {
  const bands = opts.bands ?? 1;
  const bitpix = opts.bitpix ?? -32;
  const cards = [
    "SIMPLE  =                    T / FITS standard",
    `BITPIX  = ${String(bitpix).padStart(20, " ")}`,
    `NAXIS   = ${String(bands > 1 ? 3 : 2).padStart(20, " ")}`,
    `NAXIS1  = ${String(opts.width).padStart(20, " ")}`,
    `NAXIS2  = ${String(opts.height).padStart(20, " ")}`,
    ...(bands > 1 ? [`NAXIS3  = ${String(bands).padStart(20, " ")}`] : []),
    ...(opts.extraCards ?? []),
    "END",
  ];
  const headerRaw = cards.map((c) => c.padEnd(80, " ")).join("");
  const headerLen = Math.ceil(headerRaw.length / 2880) * 2880;
  const header = headerRaw.padEnd(headerLen, " ");
  const bytesPerSample = Math.abs(bitpix) / 8;
  const dataBytes = opts.width * opts.height * bands * bytesPerSample;
  const buf = new ArrayBuffer(headerLen + dataBytes);
  const u8 = new Uint8Array(buf);
  for (let i = 0; i < headerLen; i++) u8[i] = header.charCodeAt(i);
  const dv = new DataView(buf, headerLen);
  let idx = 0;
  for (let b = 0; b < bands; b++) {
    for (let y = 0; y < opts.height; y++) {
      for (let x = 0; x < opts.width; x++) {
        const val = opts.fill ? opts.fill(b, x, y) : (b + 1) * 0.1 + (x + y) / (opts.width + opts.height);
        if (bitpix === -32) dv.setFloat32(idx * 4, val, false);
        else dv.setInt16(idx * 2, Math.round(val), false);
        idx++;
      }
    }
  }
  return buf;
}

function buildMultiDescAstroTiff(descriptions: string[], w = 4, h = 4): ArrayBuffer {
  const enc = new TextEncoder();
  const descBufs = descriptions.map((d) => enc.encode(d));
  const pixelBytes = w * h * 3;
  const ifdOff = 8;
  const numEntries = 8 + descBufs.length;
  let cursor = ifdOff + 2 + numEntries * 12 + 4;
  const descOffs: number[] = [];
  for (const b of descBufs) {
    descOffs.push(cursor);
    cursor += b.length;
  }
  const bpsOff = cursor;
  cursor += 6;
  const pixOff = cursor;
  const buf = new ArrayBuffer(pixOff + pixelBytes);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  u8[0] = 0x49;
  u8[1] = 0x49;
  dv.setUint16(2, 42, true);
  dv.setUint32(4, ifdOff, true);
  dv.setUint16(ifdOff, numEntries, true);
  let eIdx = 0;
  const writeEntry = (tag: number, type: number, count: number, val: number) => {
    const p = ifdOff + 2 + eIdx * 12;
    dv.setUint16(p, tag, true);
    dv.setUint16(p + 2, type, true);
    dv.setUint32(p + 4, count, true);
    dv.setUint32(p + 8, val, true);
    eIdx++;
  };
  writeEntry(256, 4, 1, w);
  writeEntry(257, 4, 1, h);
  writeEntry(258, 3, 3, bpsOff); // BitsPerSample = [8, 8, 8]
  writeEntry(259, 3, 1, 1); // Compression = none
  for (let i = 0; i < descBufs.length; i++) {
    writeEntry(270, 2, descBufs[i]!.length, descOffs[i]!);
  }
  writeEntry(273, 4, 1, pixOff);
  writeEntry(277, 3, 1, 3); // RGB chunky
  writeEntry(278, 4, 1, h);
  writeEntry(279, 4, 1, pixelBytes);
  dv.setUint32(ifdOff + 2 + numEntries * 12, 0, true);
  for (let i = 0; i < descBufs.length; i++) u8.set(descBufs[i]!, descOffs[i]!);
  dv.setUint16(bpsOff, 8, true);
  dv.setUint16(bpsOff + 2, 8, true);
  dv.setUint16(bpsOff + 4, 8, true);
  for (let i = 0; i < pixelBytes; i++) u8[pixOff + i] = (i * 17) & 255;
  return buf;
}

describe("Astro-TIFF duplicate Tag 270, exact 2×2 affine TAN WCS & multi-band FITS", () => {
  test("selects Astro-TIFF WCS Tag 270 even when followed by tifffile JSON Tag 270 (with negative witness)", () => {
    const fitsWcs = [
      "SIMPLE  = T",
      "CRVAL1  = 299.9015",
      "CRVAL2  = 22.7211",
      "CRPIX1  = 2.5",
      "CRPIX2  = 2.5",
      "CD1_1   = 0.0",
      "CD1_2   = 0.01",
      "CD2_1   = -0.01",
      "CD2_2   = 0.0",
      "OBJECT  = 'M27 Mayall'",
      "END\0",
    ].join("\n");
    const jsonShape = '{"shape": [4, 4, 3]}\0';

    const goodBuf = buildMultiDescAstroTiff([fitsWcs, jsonShape], 4, 4);
    const img = parseAstroTiff(goodBuf, "m27_kpno_mayall_4m.tif");
    expect(img.hasWcs).toBe(true);
    expect(img.objectName).toBe("M27 Mayall");
    expect(img.wcs.raDeg).toBeCloseTo(299.9015, 4);
    expect(img.wcs.decDeg).toBeCloseTo(22.7211, 4);
    expect(img.wcs.affine).toBeDefined();
    expect(img.isLinear).toBe(false);

    // Negative witness: JSON Tag 270 alone must NOT report WCS
    const noWcsBuf = buildMultiDescAstroTiff([jsonShape], 4, 4);
    const noWcs = parseAstroTiff(noWcsBuf, "plain.tif");
    expect(noWcs.hasWcs).toBe(false);
  });

  test("exact 2×2 affine CD matrix + non-square aspect + off-center CRPIX round-trips below 1e-10", () => {
    const buf = buildSyntheticFitsBuffer({
      width: 16,
      height: 10,
      bitpix: -32,
      extraCards: [
        "CRVAL1  = 299.9015",
        "CRVAL2  = 22.7211",
        "CRPIX1  = 6.5",
        "CRPIX2  = 4.25",
        "CD1_1   = 0.0",
        "CD1_2   = 0.012",
        "CD2_1   = -0.015",
        "CD2_2   = 0.0",
      ],
    });
    const img = parseFits(buf, "rotated_aniso.fits");
    expect(img.hasWcs).toBe(true);
    expect(img.wcs.affine).toBeDefined();

    // CRVAL must project to exact CRPIX (FITS 1-based bottom-up -> top-down UV)
    const centerUv = projectIcrsToWcsUv(img.wcs, raDecToIcrs(299.9015, 22.7211))!;
    expect(centerUv[0]).toBeCloseTo((6.5 - 0.5) / 16, 8);
    expect(centerUv[1]).toBeCloseTo(1 - (4.25 - 0.5) / 10, 8);

    // Round-trip across corners and center
    for (const [u, v] of [
      [0.1, 0.1],
      [0.9, 0.2],
      [0.25, 0.85],
      [0.5, 0.5],
      [centerUv[0], centerUv[1]],
    ]) {
      const dir = unprojectWcsUvToIcrs(img.wcs, u!, v!);
      const back = projectIcrsToWcsUv(img.wcs, dir)!;
      expect(Math.hypot(back[0] - u!, back[1] - v!)).toBeLessThan(1e-10);
    }
  });

  test("multi-band DESI grz & griz band order, float16 linear preservation, band remapping & mono auto-tint", () => {
    expect(detectBandOrder(["g", "r", "z"], 3)).toEqual([2, 1, 0]);
    expect(detectBandOrder(["g", "r", "i", "z"], 4)).toEqual([3, 1, 0]);

    for (const v of [0, 0.001, 0.25, 0.5, 1.0, 2.5, 100.0]) {
      const h = floatToHalf(v);
      const back = halfToFloat(h);
      expect(Math.abs(back - v)).toBeLessThan(Math.max(1e-4, v * 2e-3));
    }

    const grizBuf = buildSyntheticFitsBuffer({
      width: 8,
      height: 8,
      bands: 4,
      bitpix: -32,
      extraCards: [
        "CRVAL1  = 53.4016",
        "CRVAL2  = -36.1404",
        "CDELT1  = -0.001",
        "CDELT2  = 0.001",
        "BANDS   = 'griz'",
        "BAND0   = 'g'",
        "BAND1   = 'r'",
        "BAND2   = 'i'",
        "BAND3   = 'z'",
      ],
      fill: (b, x, y) => (b === 3 ? 10 : b === 1 ? 5 : 1) + (x + y) * 0.01,
    });
    const img = parseFits(grizBuf, "ngc1365_desi_dr10_griz.fits");
    expect(img.channels).toBe(4);
    expect(img.bandNames).toEqual(["g", "r", "i", "z"]);
    expect(img.bandMapping).toEqual([3, 1, 0]);
    expect(img.isLinear).toBe(true);
    expect(img.rawPlanes?.length).toBe(4);
    expect(img.float16?.length).toBe(8 * 8 * 4);

    // Remapping planes via composeBandMapping swaps channels deterministically
    const remapped = composeBandMapping(img.rawPlanes!, [0, 2, 3]);
    expect(remapped.length).toBe(8 * 8 * 4);
    expect(remapped[0]).toBe(img.rawPlanes![0]![0]);
    expect(remapped[1]).toBe(img.rawPlanes![2]![0]);
    expect(remapped[2]).toBe(img.rawPlanes![3]![0]);

    // Auto-tint detection for monochrome filter files
    expect(detectMonoFilterTint("m27_ztf_dr7_g.fits")).toBe("blue");
    expect(detectMonoFilterTint("m27_ztf_dr7_r.fits")).toBe("green");
    expect(detectMonoFilterTint("m27_ztf_dr7_i.fits")).toBe("red");
    expect(detectMonoFilterTint("ngc7000_ha.fits")).toBe("halpha");
    expect(detectMonoFilterTint("veil_oiii.fits")).toBe("oiii");
    expect(detectMonoFilterTint("rosette_sii.fits")).toBe("sii");
  });
});

describe("Motorized telescope mount tracking, scroll zoom & Earth-rotation compensation", () => {
  const simTime = (utcMs: number) => (utcMs - EPOCH_DATE) / (1000 * M_SECONDS);
  const mkCam = (tUtc: number, onTripod = true, altM = 100) => {
    const t = simTime(tUtc);
    setSceneTime(t);
    const s = { ...defaultSettings(), ...presets["Earth: the Blue Marble"]!, animate: false, ship: false };
    const canvas = { clientWidth: 1280, clientHeight: 720 } as HTMLCanvasElement;
    const cam = new CameraController(canvas, s, () => {}, true);
    cam.time = t;
    const pose = ourGroundPose("earth", 48.8566, 2.3522, t);
    const X = lin(pose.X, 1, pose.up, altM / M_METRES);
    setHomePose(s, X, pose.fwd, pose.up);
    s.anchor = "wormhole";
    cam.rig.cut = true;
    cam.setRotation(onTripod ? "tripod" : "free");
    cam.update(0.016, t);
    return cam;
  };

  test("TEL-TRACK-1: DSO sidereal lock survives drag + scroll + 10 min Earth rotation (with ground-fixed negative witness)", () => {
    const t0 = Date.UTC(2026, 0, 15, 21, 30, 0);
    const cam = mkCam(t0, true);
    const t0Sim = simTime(t0);
    cam.setTelescope(true);
    const m42 = findMessier("M42")!;
    cam.s.lookAt = false;
    cam.s.fov = 2.0;
    cam.rig.cut = true;
    cam.rig.star = m42.v;
    cam.rig.northUp = true;
    cam.rig.siderealMount = true;
    cam.update(0.016, t0Sim);

    // Drag (slews equatorial mount) + scroll zoom in/out
    cam.dragBy(15, -10, 0.016, false);
    cam.zoomStep(-180, false);
    cam.zoomStep(60, false);
    cam.update(0.016, t0Sim);
    expect(cam.rig.star).not.toBeNull();
    expect(cam.rig.siderealMount).toBe(true);
    const lockedBefore = cam.rigWorld()!.fwd;

    // Advance Earth rotation by 10 minutes (2.5° rotation)
    const t1 = simTime(t0 + 10 * 60_000);
    setSceneTime(t1);
    cam.update(0.016, t1);
    const lockedAfter = cam.rigWorld()!.fwd;
    const siderealDriftDeg = (Math.acos(Math.min(1, Math.max(-1, dot(lockedBefore, lockedAfter)))) * 180) / Math.PI;
    expect(siderealDriftDeg).toBeLessThan(0.01);

    // Negative witness: ground-fixed mount (siderealMount = false, star = null) MUST drift > 1.5° in 10 minutes
    cam.rig.siderealMount = false;
    cam.rig.star = null;
    cam.update(0.016, t1);
    const fixedBefore = cam.rigWorld()!.fwd;
    const t2 = simTime(t0 + 20 * 60_000);
    setSceneTime(t2);
    cam.update(0.016, t2);
    const fixedAfter = cam.rigWorld()!.fwd;
    const fixedDriftDeg = (Math.acos(Math.min(1, Math.max(-1, dot(fixedBefore, fixedAfter)))) * 180) / Math.PI;
    expect(fixedDriftDeg).toBeGreaterThan(1.5);
  });

  test("TEL-TRACK-2: planet lock (Jupiter) with northUp survives scroll + 10 min Earth rotation with zero field rotation", () => {
    const t0 = Date.UTC(2026, 0, 15, 22, 0, 0);
    const t0Sim = simTime(t0);
    const cam = mkCam(t0, true);
    cam.setTelescope(true);
    cam.rig.cut = true;
    cam.rig.northUp = true;
    cam.rig.star = null;
    cam.s.target = "jupiter";
    cam.s.lookAt = true;
    cam.s.fov = 0.5;
    cam.update(0.016, t0Sim);

    // Scroll zoom in and out
    cam.zoomStep(-240, false);
    cam.zoomStep(120, false);
    cam.update(0.016, t0Sim);

    const checkJupiter = (tSim: number) => {
      const w = cam.rigWorld()!;
      const jPos = cam.rigBody("jupiter", true, tSim)!.C;
      const dx = jPos[0] - w.X[0];
      const dy = jPos[1] - w.X[1];
      const dz = jPos[2] - w.X[2];
      const d = Math.hypot(dx, dy, dz);
      const toJ: [number, number, number] = [dx / d, dy / d, dz / d];
      const errDeg = (Math.acos(Math.min(1, Math.max(-1, dot(w.fwd, toJ)))) * 180) / Math.PI;
      const ncp = eclOf([0, 0, 1]);
      // Projection of celestial north onto camera plane should align with camera up (right · ncp ≈ 0)
      const projRight = dot(w.right, ncp);
      const projUp = dot(w.up, ncp);
      const fieldRotDeg = Math.abs((Math.atan2(projRight, projUp) * 180) / Math.PI);
      return { errDeg, fieldRotDeg };
    };

    const a = checkJupiter(t0Sim);
    expect(a.errDeg).toBeLessThan(0.05);
    expect(a.fieldRotDeg).toBeLessThan(0.05);

    const t1 = simTime(t0 + 10 * 60_000);
    setSceneTime(t1);
    cam.update(0.016, t1);
    const b = checkJupiter(t1);
    expect(b.errDeg).toBeLessThan(0.05);
    expect(b.fieldRotDeg).toBeLessThan(0.05);
  });

  test("TEL-TRACK-3: high-altitude free camera DSO lock survives scroll zoom", () => {
    const t0 = Date.UTC(2026, 0, 15, 21, 30, 0);
    const t0Sim = simTime(t0);
    // Position free camera at 500 km altitude above Paris (no ground tripod fixed point)
    const cam = mkCam(t0, false, 500_000);
    cam.s.lookAt = false;
    cam.rig.fixed = null;
    cam.setTelescope(true);
    const m42 = findMessier("M42")!;
    cam.s.fov = 1.5;
    cam.rig.cut = true;
    cam.rig.star = m42.v;
    cam.rig.northUp = true;
    cam.rig.siderealMount = true;
    cam.update(0.016, t0Sim);

    cam.zoomStep(-300, false);
    cam.zoomStep(120, false);
    cam.update(0.016, t0Sim);

    const w = cam.rigWorld()!;
    const errDeg = (Math.acos(Math.min(1, Math.max(-1, dot(w.fwd, m42.v)))) * 180) / Math.PI;
    expect(errDeg).toBeLessThan(0.02);
  });

  test("TEL-TRACK-4 & TEL-TRACK-5: opening telescope on Earth captures sky instead of Earth center, and spectatorFollow never hijacks telescope wheel", () => {
    const t0 = Date.UTC(2026, 0, 15, 21, 30, 0);
    const t0Sim = simTime(t0);
    const cam = mkCam(t0, true);
    cam.s.target = "earth";
    cam.s.lookAt = false;
    cam.rig.star = null;
    cam.setTelescope(true);
    cam.update(0.016, t0Sim);
    expect(cam.rig.siderealMount).toBe(true);
    expect(cam.rig.star).not.toBeNull();

    // Spectator with spectatorFollow=true + telescope=true: wheel zooms telescope FOV, never specOff
    const sp = mkCam(t0, true);
    sp.setTelescope(true);
    sp.update(0.016, t0Sim);
    const fovTargetBefore = (sp as unknown as { fovTarget: number | null }).fovTarget ?? sp.s.fov;
    cam.spectator = sp;
    cam.spectatorFollow = true;
    const specOffBefore: [number, number, number] = [...cam.specOff];
    const fakeWheel = {
      deltaY: -120,
      deltaMode: 0,
      ctrlKey: false,
      preventDefault() {},
    } as unknown as WheelEvent;
    (cam as unknown as { onWheel(e: WheelEvent): void }).onWheel(fakeWheel);
    const fovTargetAfter = (sp as unknown as { fovTarget: number | null }).fovTarget ?? sp.s.fov;
    expect(fovTargetAfter).toBeLessThan(fovTargetBefore);
    expect(cam.specOff).toEqual(specOffBefore);
  });
});

describe("Unified N-layer Observatory stack (TelescopeController + GPU stack sync)", () => {
  class MiniEl {
    hidden = false;
    className = "";
    textContent = "";
    innerHTML = "";
    value = "";
    type = "";
    title = "";
    checked = false;
    disabled = false;
    multiple = false;
    accept = "";
    min = "";
    max = "";
    step = "";
    placeholder = "";
    tabIndex = 0;
    dataset: Record<string, string> = {};
    style: Record<string, string> = {};
    children: MiniEl[] = [];
    classList = {
      _s: new Set<string>(),
      add(...c: string[]) {
        for (const x of c) this._s.add(x);
      },
      remove(...c: string[]) {
        for (const x of c) this._s.delete(x);
      },
      toggle(c: string, on?: boolean) {
        const next = on ?? !this._s.has(c);
        if (next) this._s.add(c);
        else this._s.delete(c);
        return next;
      },
      contains(c: string) {
        return this._s.has(c);
      },
    };
    append(...nodes: MiniEl[]) {
      this.children.push(...nodes);
    }
    appendChild(n: MiniEl) {
      this.children.push(n);
      return n;
    }
    replaceChildren(...nodes: MiniEl[]) {
      this.children = [...nodes];
    }
    remove() {}
    setAttribute() {}
    addEventListener() {}
    removeEventListener() {}
    querySelector() {
      return null;
    }
    querySelectorAll() {
      return [];
    }
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 1280, height: 720 };
    }
  }

  test("manages 4+ imported layers, per-layer color/colormap/stretch, multi-band split, reorder, solo, presets & mount modes", () => {
    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;
    const prevLs = globalThis.localStorage;
    const store = new Map<string, string>();
    const body = new MiniEl();
    (globalThis as unknown as { document: unknown }).document = {
      documentElement: { lang: "fr" },
      body,
      createElement: () => new MiniEl(),
      addEventListener() {},
      removeEventListener() {},
    };
    (globalThis as unknown as { window: unknown }).window = {
      innerWidth: 1280,
      innerHeight: 720,
      addEventListener() {},
      removeEventListener() {},
    };
    (globalThis as unknown as { localStorage: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    };

    try {
      const t = (Date.UTC(2026, 0, 15, 21, 30, 0) - EPOCH_DATE) / (1000 * M_SECONDS);
      setSceneTime(t);
      const s = { ...defaultSettings(), ...presets["Earth: the Blue Marble"]!, animate: false };
      const cam = new CameraController({ clientWidth: 1280, clientHeight: 720 } as HTMLCanvasElement, s, () => {}, true);
      cam.time = t;
      const pose = ourGroundPose("earth", 48.8566, 2.3522, t);
      setHomePose(s, lin(pose.X, 1, pose.up, 100 / M_METRES), pose.fwd, pose.up);
      s.anchor = "wormhole";
      cam.setRotation("tripod");
      cam.step(0.016);
      cam.setTelescope(true);

      let pushedStack: DeepSkyStackLayerGpu[] | null = null;
      const fakeDeepSky = {
        params: {
          enabled: false,
          opacity: 0.85,
          blendMode: "fade" as const,
          brightness: 0,
          contrast: 1,
          saturation: 1,
          splitX: -1,
          splitRight: false,
          overlayEnabled: false,
          overlayOpacity: 0.6,
          overlayBlendMode: "screen" as const,
          overlayIntensity: 1,
          overlayTint: "none" as const,
        },
        setCutout() {},
        clearSlot() {},
        createCutout(wcs: unknown) {
          return { wcs, texture: { destroy() {} }, view: {} };
        },
        destroyCutout() {},
        getSlotCutout() {
          return null;
        },
        setStack(layers: DeepSkyStackLayerGpu[] | null) {
          pushedStack = layers;
        },
      };

      const tc = new TelescopeController({
        camera: cam,
        renderer: { deepSky: fakeDeepSky, markDeepSkyDirty() {} } as never,
        canvas: { width: 1280, height: 720 } as never,
        getTime: () => Date.UTC(2026, 0, 15, 21, 30, 0),
        getPlace: () => ({ lat: 48.8566, lon: 2.3522 }),
        observeAt: () => null,
        toggleTelescope: () => cam.setTelescope(!cam.s.telescope),
        setSkyOption() {},
        setSkyOpacity() {},
        onSettingsChanged() {},
        downloadBlob() {},
        touch() {},
      });

      const mkMono = (filter: string) =>
        buildSyntheticFitsBuffer({
          width: 4,
          height: 4,
          bitpix: -32,
          extraCards: ["CRVAL1  = 299.9015", "CRVAL2  = 22.7211", "CDELT1  = -0.005", "CDELT2  = 0.005", `FILTER  = '${filter}'`],
        });

      // Import 4 independent layers (exceeds old 2-slot limit)
      const api = tc.api();
      const l1 = api.importLayerBytes(mkMono("g"), "m27_ztf_g.fits");
      const l2 = api.importLayerBytes(mkMono("r"), "m27_ztf_r.fits");
      const l3 = api.importLayerBytes(mkMono("i"), "m27_ztf_i.fits");
      const l4 = api.importLayerBytes(
        buildSyntheticFitsBuffer({
          width: 4,
          height: 4,
          bands: 3,
          bitpix: -32,
          extraCards: [
            "CRVAL1  = 299.9015",
            "CRVAL2  = 22.7211",
            "CDELT1  = -0.005",
            "CDELT2  = 0.005",
            "BANDS   = 'grz'",
            "BAND0   = 'g'",
            "BAND1   = 'r'",
            "BAND2   = 'z'",
          ],
        }),
        "m27_desi_grz.fits",
      );

      expect(l1.style.tint).toBe("blue");
      expect(l2.style.tint).toBe("green");
      expect(l3.style.tint).toBe("red");
      expect(l2.style.blendMode).toBe("add");
      expect(l4.canSplitBands).toBe(true);
      expect(api.layers().filter((l) => l.kind === "import").length).toBe(4);
      expect(pushedStack).not.toBeNull();
      expect(pushedStack!.length).toBe(4);

      // Per-layer custom hex color, scientific colormap, stretch & invert
      api.updateLayer(l1.id, {
        tint: "custom",
        tintColor: "#ff44cc",
        tintStrength: 0.9,
        colormap: "inferno",
        stretchCurve: "log",
        blackPoint: 0.05,
        whitePoint: 0.9,
        gamma: 1.3,
        invert: true,
        blendMode: "lighten",
      });
      const updated = api.layers().find((l) => l.id === l1.id)!;
      expect(updated.style.tintColor).toBe("#ff44cc");
      expect(updated.style.colormap).toBe("inferno");
      expect(updated.style.stretchCurve).toBe("log");
      expect(updated.style.invert).toBe(true);
      expect(updated.style.blendMode).toBe("lighten");

      // Split 3-band FITS into 3 independent colorizable mono layers -> 7 imported layers total
      const split = api.splitLayerBands(l4.id);
      expect(split.length).toBe(3);
      expect(api.layers().filter((l) => l.kind === "import").length).toBe(7);

      // Reorder Z-stack & Solo
      const beforeIdx = api.layers().findIndex((l) => l.id === l1.id);
      api.moveLayer(l1.id, 1);
      const afterIdx = api.layers().findIndex((l) => l.id === l1.id);
      expect(afterIdx).toBe(beforeIdx + 1);

      api.soloLayer(l2.id);
      expect(api.state().soloLayerId).toBe(l2.id);
      expect(pushedStack!.length).toBe(1);
      api.soloLayer(null);
      // Parent composite l4 was auto-hidden on split so 3 original + 3 split = 6 visible GPU layers
      expect(api.layers().find((l) => l.id === l4.id)!.style.visible).toBe(false);
      expect(pushedStack!.length).toBe(6);

      // Hubble SHO preset across imported layers (OIII -> Cyan, Hα -> Green, SII -> Gold/Red)
      api.applyStackPreset("sho");
      const impsAfterSho = api.layers().filter((l) => l.kind === "import");
      expect(impsAfterSho[0]!.style.tint).toBe("oiii");
      expect(impsAfterSho[1]!.style.tint).toBe("green");
      expect(impsAfterSho[2]!.style.tint).toBe("sii");

      // Mount modes: equatorial -> altaz -> ground -> equatorial
      api.setMountMode("altaz");
      expect(api.state().mountMode).toBe("altaz");
      expect(cam.rig.siderealMount).toBe(true);
      expect(cam.rig.northUp).toBe(false);

      api.setMountMode("ground");
      expect(api.state().mountMode).toBe("ground");
      expect(cam.rig.siderealMount).toBe(false);

      api.setMountMode("equatorial");
      expect(api.state().mountMode).toBe("equatorial");
      expect(cam.rig.siderealMount).toBe(true);
      expect(cam.rig.northUp).toBe(true);

      // Clear imported layers
      api.clearImportedLayers();
      expect(api.layers().filter((l) => l.kind === "import").length).toBe(0);
    } finally {
      const g = globalThis as unknown as Record<string, unknown>;
      if (prevDoc === undefined) delete g.document;
      else g.document = prevDoc;
      if (prevWin === undefined) delete g.window;
      else g.window = prevWin;
      if (prevLs === undefined) delete g.localStorage;
      else g.localStorage = prevLs;
    }
  });
});
