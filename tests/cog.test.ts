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

/** a synthetic 1-IFD BigTIFF over a Web-Mercator tile: 4×4 tiles of 128² Float64, each pixel its column + 1 (`axis` 0) or its
 *  row + 1 (`axis` 1) — the reader takes values ≥ 9 000 for no-data, so a pixel's whole index cannot be stored (scale [m/px]) */
function indexedCog(z: number, x: number, y: number, scale: number, axis: 0 | 1) {
  const n2 = 2 ** z,
    D = Math.PI / 180;
  const lat = (t: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * t) / n2))) / D;
  const lon = (t: number) => (t / n2) * 360 - 180;
  const c = [
    wgs84ToLuref(lat(y), lon(x)),
    wgs84ToLuref(lat(y), lon(x + 1)),
    wgs84ToLuref(lat(y + 1), lon(x)),
    wgs84ToLuref(lat(y + 1), lon(x + 1)),
  ];
  const tieX = Math.floor(Math.min(...c.map((p) => p[0])) / scale) * scale - 4 * scale;
  const tieY = Math.ceil(Math.max(...c.map((p) => p[1])) / scale) * scale + 4 * scale;
  const T = 128,
    TX = 4,
    W = T * TX;
  expect(Math.max(...c.map((p) => p[0])) - tieX).toBeLessThan(W * scale);
  expect(tieY - Math.min(...c.map((p) => p[1]))).toBeLessThan(W * scale);
  const tileBytes = T * T * 8;
  const offsArr = 1024,
    cntsArr = offsArr + TX * TX * 8,
    scaleOff = 1400,
    tieOff = 1440,
    dataOff = 2048;
  const buf = new ArrayBuffer(dataOff + TX * TX * tileBytes);
  const dv = new DataView(buf);
  dv.setUint16(0, 0x4949, false);
  dv.setUint16(2, 43, true);
  dv.setUint16(4, 8, true);
  dv.setBigUint64(8, 16n, true);
  dv.setFloat64(scaleOff, scale, true);
  dv.setFloat64(scaleOff + 8, scale, true);
  dv.setFloat64(tieOff + 24, tieX, true);
  dv.setFloat64(tieOff + 32, tieY, true);
  for (let t = 0; t < TX * TX; t++) {
    dv.setBigUint64(offsArr + t * 8, BigInt(dataOff + t * tileBytes), true);
    dv.setUint32(cntsArr + t * 4, tileBytes, true);
    const tx = t % TX,
      ty = Math.floor(t / TX);
    for (let j = 0; j < T; j++)
      for (let i = 0; i < T; i++) dv.setFloat64(dataOff + t * tileBytes + (j * T + i) * 8, (axis ? ty * T + j : tx * T + i) + 1, true);
  }
  const tags: [number, number, number, number][] = [
    [256, 4, 1, W],
    [257, 4, 1, W],
    [258, 3, 1, 64],
    [259, 3, 1, 1],
    [322, 4, 1, T],
    [323, 4, 1, T],
    [324, 16, TX * TX, offsArr],
    [325, 4, TX * TX, cntsArr],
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
    if (type === 3 && count === 1) dv.setUint16(pos + 12, val, true);
    else if (type === 4 && count === 1) dv.setUint32(pos + 12, val, true);
    else dv.setBigUint64(pos + 12, BigInt(val), true);
    pos += 20;
  }
  dv.setBigUint64(pos, 0n, true);
  /** the exact pixel's column or row + 1 under a place (no grid): the reference the sampler must match */
  const exact = (la: number, lo: number) => {
    const [E, N] = wgs84ToLuref(la, lo);
    return (axis ? Math.floor((tieY - N) / scale) : Math.floor((E - tieX) / scale)) + 1;
  };
  return { buf, lat, lon, exact };
}

test("sampleWebMercator: the 17×17 LUREF grid picks the exact pixel everywhere — bit-exact against the exact projection (3 Dec 2026)", async () => {
  // (Luxembourg-Ville's z 13 tile at IFD 4's 8 m, and its z 11 tile at IFD 6's 32 m — the coarsest, where the grid's error is largest)
  for (const [z, x, y, scale, n, axis] of [
    [13, 4236, 2791, 8, 256, 0],
    [13, 4236, 2791, 8, 256, 1],
    [11, 1058, 697, 32, 512, 0],
    [11, 1058, 697, 32, 512, 1],
  ] as const) {
    const { buf, lat, lon, exact } = indexedCog(z, x, y, scale, axis);
    const cog = new CogReader(LUX_MNT_COG_URL, async (_u, s, e) => buf.slice(s, Math.min(e + 1, buf.byteLength)), {
      rate: 0,
      maxTiles: 64,
    });
    expect(await cog.init()).toBe(true);
    const grid = (await cog.sampleWebMercator(z, x, y, n, 0))!;
    expect(grid).not.toBeNull();
    let diff = 0,
      offByHalf = 0;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const la = lat(y + (j + 0.5) / n),
          lo = lon(x + (i + 0.5) / n);
        if (grid[j * n + i] !== exact(la, lo)) diff++;
        // (positive witness of the comparison: the pixel corners instead of their centres — a half-pixel slip — is seen)
        if (grid[j * n + i] !== exact(lat(y + j / n), lon(x + i / n))) offByHalf++;
      }
    expect(diff).toBe(0);
    expect(offByHalf).toBeGreaterThan(n);
  }
});
