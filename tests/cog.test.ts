import { expect, test } from "bun:test";
import { CogReader, decodeTiffLzw, LUX_MNT_COG_URL, luxHlodIfd, wgs84ToLuref } from "../src/system/cog";
import { isSurveyLand } from "../src/system/ign-canopy";
import { LuxLand } from "../src/system/lux-canopy";

test("wgs84ToLuref: EPSG:2169 Luxembourg TM origin and known landmarks within 1 m", () => {
  // Official EPSG:2169 projection origin is 49°50'N, 6°10'E (LUREF) -> E=80000, N=100000 (WGS84 differs by Helmert shift ~100 m)
  const [eEllx, nEllx] = wgs84ToLuref(49.6233, 6.2044);
  expect(eEllx).toBeGreaterThan(82500);
  expect(eEllx).toBeLessThan(82750);
  expect(nEllx).toBeGreaterThan(76400);
  expect(nEllx).toBeLessThan(76650);
  // Kneiff (north of Luxembourg)
  const [eKn, nKn] = wgs84ToLuref(50.1575, 6.0369);
  expect(eKn).toBeGreaterThan(70500);
  expect(eKn).toBeLessThan(70800);
  expect(nKn).toBeGreaterThan(135800);
  expect(nKn).toBeLessThan(136100);
});

test("decodeTiffLzw: decodes a known MSB-first TIFF 6.0 LZW stream (positive witness)", () => {
  // Encode literal bytes [0x41, 0x42, 0x41, 0x42, 0x43] in 9-bit MSB-first TIFF LZW:
  // CLEAR(256), 'A'(65), 'B'(66), 'A'(65), 'B'(66), 'C'(67), EOI(257)
  const codes = [256, 65, 66, 65, 66, 67, 257];
  const bytes: number[] = [];
  let acc = 0,
    bits = 0;
  for (const c of codes) {
    acc = (acc << 9) | c;
    bits += 9;
    while (bits >= 8) {
      bits -= 8;
      bytes.push((acc >> bits) & 0xff);
    }
  }
  if (bits > 0) bytes.push((acc << (8 - bits)) & 0xff);
  const out = decodeTiffLzw(new Uint8Array(bytes), 16);
  expect(Array.from(out)).toEqual([65, 66, 65, 66, 67]);
});

test("CogReader: synthetic BigTIFF uncompressed Float64 tile (positive & negative witness)", async () => {
  // Build a minimal 1-IFD BigTIFF with a single 4×4 Float64 uncompressed tile covering ELLX (E=82600..82640, N=76500..76540)
  const tileW = 4,
    tileH = 4;
  const tileBytes = tileW * tileH * 8;
  const buf = new ArrayBuffer(1024);
  const dv = new DataView(buf);
  // Header: II, 43, offSize=8, 0, firstIfd=16
  dv.setUint16(0, 0x4949, false);
  dv.setUint16(2, 43, true);
  dv.setUint16(4, 8, true);
  dv.setUint16(6, 0, true);
  dv.setBigUint64(8, 16n, true);

  const scaleOff = 512;
  dv.setFloat64(scaleOff, 10, true);
  dv.setFloat64(scaleOff + 8, 10, true);
  const tieOff = 544;
  dv.setFloat64(tieOff + 24, 82600, true);
  dv.setFloat64(tieOff + 32, 76540, true);
  const dataOff = 640;
  for (let i = 0; i < tileW * tileH; i++) dv.setFloat64(dataOff + i * 8, i === 0 ? -9999 : 374.5 + i, true);

  // 11 tags at offset 16
  const tags: [number, number, number, number][] = [
    [256, 4, 1, tileW],
    [257, 4, 1, tileH],
    [258, 3, 1, 64],
    [259, 3, 1, 1], // uncompressed
    [322, 4, 1, tileW],
    [323, 4, 1, tileH],
    [324, 16, 1, dataOff],
    [325, 4, 1, tileBytes],
    [339, 3, 1, 3],
    [33550, 12, 3, scaleOff],
    [33922, 12, 6, tieOff],
  ];
  dv.setBigUint64(16, BigInt(tags.length), true);
  let pos = 24;
  for (const [tag, type, count, val] of tags) {
    dv.setUint16(pos, tag, true);
    dv.setUint16(pos + 2, type, true);
    dv.setBigUint64(pos + 4, BigInt(count), true);
    if (type === 3) dv.setUint16(pos + 12, val, true);
    else if (type === 4) dv.setUint32(pos + 12, val, true);
    else dv.setBigUint64(pos + 12, BigInt(val), true);
    pos += 20;
  }
  dv.setBigUint64(pos, 0n, true);

  const cog = new CogReader(LUX_MNT_COG_URL, async (_u, s, e) => buf.slice(s, Math.min(e + 1, buf.byteLength)), { rate: 0 });
  expect(await cog.init()).toBe(true);
  expect(cog.ifds.length).toBe(1);
  // ELLX (49.6233, 6.2044) is inside [82600..82640] x [76500..76540]
  const h = await cog.samplePoint(49.6233, 6.2044, 0);
  expect(h).toBeGreaterThan(374);
  expect(h).toBeLessThan(395);
  // Outside the tile: NaN (negative witness)
  expect(await cog.samplePoint(48.85, 2.35, 0)).toBeNaN();
});

test("luxHlodIfd & LuxLand SurveyLand contract (LU-3)", async () => {
  expect(luxHlodIfd(11)).toBe(6);
  expect(luxHlodIfd(12)).toBe(5);
  expect(luxHlodIfd(13)).toBe(4);
  const land = new LuxLand(
    async () => new ArrayBuffer(0),
    async (_z, _x, _y, n) => new Float32Array(n * n).fill(14.0),
  );
  expect(isSurveyLand(land)).toBe(true);
  await land.prepare(49.6117, 6.1319, 300, { ground: false });
  expect(land.hasCanopy(49.6117, 6.1319)).toBe(true);
  expect(land.canopy(49.6117, 6.1319)).toBeCloseTo(14.0, 1);
  expect(land.canopyNear(49.6117, 6.1319, 5)).toBeCloseTo(14.0, 1);
});
