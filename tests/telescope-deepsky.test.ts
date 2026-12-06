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
import { parseAstroFile, parseAstroTiff, parseFits } from "../src/telescope/astro-import";
import { buildLegacySurveyFitsUrl, parseSesameResponse } from "../src/telescope/astro-services";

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
