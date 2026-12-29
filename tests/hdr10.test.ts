import { expect, test } from "bun:test";
import { hdr10Frame, pq16, pqDecode, pqEncode, resample, SDR_WHITE_NITS, srgbDecodeExt, x265Hdr10Params } from "../src/hdr10";

/** a float's half (round to nearest, normal range only — the tests' values) */
const half = (f: number) => {
  const b = new DataView(new ArrayBuffer(4));
  b.setFloat32(0, f);
  const x = b.getUint32(0);
  const s = (x >>> 16) & 0x8000;
  const e = ((x >>> 23) & 0xff) - 127 + 15;
  if (f === 0) return s;
  return s | (e << 10) | Math.round((x & 0x7fffff) / 8192);
};

const image = (w: number, h: number, rgb: (x: number, y: number) => [number, number, number]) => {
  const d = new Uint16Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = rgb(x, y);
      const i = (y * w + x) * 4;
      d[i] = half(r);
      d[i + 1] = half(g);
      d[i + 2] = half(b);
      d[i + 3] = half(1);
    }
  return d;
};

test("PQ: ST 2084's known points, its inverse", () => {
  expect(pqEncode(0)).toBeCloseTo(0, 5);
  expect(pqEncode(10000)).toBeCloseTo(1, 6);
  // (100 cd/m² ≈ 0.508, 203 ≈ 0.581, 1000 ≈ 0.752 — BT.2100 / BT.2408)
  expect(pqEncode(100)).toBeCloseTo(0.5081, 3);
  expect(pqEncode(203)).toBeCloseTo(0.5807, 3);
  expect(pqEncode(1000)).toBeCloseTo(0.7518, 3);
  for (const n of [0.5, 10, 203, 812, 4000]) expect(pqDecode(pqEncode(n)) / n).toBeCloseTo(1, 4);
});

test("PQ by its table: within one step of 65 535 of the powers, from black to 10 000 cd/m²", () => {
  let worst = 0;
  for (let n = 1e-5; n < 12000; n *= 1.0007) worst = Math.max(worst, Math.abs(pq16(n) - Math.round(pqEncode(n) * 65535)));
  expect(worst).toBeLessThanOrEqual(1);
  expect(pq16(10000)).toBe(65535);
  expect(pq16(0)).toBe(0);
  expect(pq16(-1)).toBe(0);
});

test("extended sRGB: the curve continued past 1 (display.wgsl srgbEncode's inverse)", () => {
  expect(srgbDecodeExt(1)).toBeCloseTo(1, 6);
  expect(srgbDecodeExt(0.5)).toBeCloseTo(0.214, 3);
  const enc = (l: number) => 1.055 * l ** (1 / 2.4) - 0.055;
  expect(srgbDecodeExt(enc(4))).toBeCloseTo(4, 4);
});

test("HDR10 frame: SDR white at 203 cd/m², a highlight at hdrPeak × it, BT.2020 neutral greys kept neutral", () => {
  const enc = (l: number) => 1.055 * l ** (1 / 2.4) - 0.055;
  const src = image(2, 1, (x) => (x === 0 ? [1, 1, 1] : [enc(4), enc(4), enc(4)]));
  const f = hdr10Frame(src, 2, 1, 2, 1);
  const nits = (i: number) => pqDecode(f.data[i]! / 65535);
  expect(nits(0) / SDR_WHITE_NITS).toBeCloseTo(1, 2);
  expect(nits(1)).toBeCloseTo(nits(0), 6);
  expect(nits(3) / (4 * SDR_WHITE_NITS)).toBeCloseTo(1, 2);
  expect(f.maxNits / (4 * SDR_WHITE_NITS)).toBeCloseTo(1, 2);
  // (a pure BT.709 red: BT.2020's red less than 1, green and blue above 0 — the wider primaries)
  const red = hdr10Frame(
    image(1, 1, () => [1, 0, 0]),
    1,
    1,
    1,
    1,
  );
  expect(pqDecode(red.data[0]! / 65535) / SDR_WHITE_NITS).toBeCloseTo(0.6274, 2);
  expect(pqDecode(red.data[1]! / 65535) / SDR_WHITE_NITS).toBeCloseTo(0.0691, 2);
});

test("HDR10 frame: the overlay over the image at SDR white, by its alpha", () => {
  const src = image(1, 1, () => [0, 0, 0]);
  const ui = new Uint8ClampedArray([255, 255, 255, 128]);
  const f = hdr10Frame(src, 1, 1, 1, 1, ui);
  expect(pqDecode(f.data[0]! / 65535) / SDR_WHITE_NITS).toBeCloseTo(128 / 255, 2);
  // (none: black stays black)
  expect(hdr10Frame(src, 1, 1, 1, 1).data[0]).toBe(0);
});

test("resample: an area mean when it shrinks (a pixel ratio of 2: each 2 × 2 averaged), bilinear when it grows", () => {
  const src = new Float32Array(4 * 2 * 3);
  // (a 4 × 2 image: columns 0 and 1 at 1, 2 and 3 at 3)
  for (let i = 0; i < 8; i++) src.fill(i % 4 < 2 ? 1 : 3, i * 3, i * 3 + 3);
  const half2 = resample(src, 4, 2, 2, 1);
  expect([...half2]).toEqual([1, 1, 1, 3, 3, 3]);
  // (a ratio of 1.5: 3 × 1 → 2 × 1, the middle pixel shared)
  const s3 = new Float32Array([0, 0, 0, 3, 3, 3, 6, 6, 6]);
  const r = resample(s3, 3, 1, 2, 1);
  expect(r[0]).toBeCloseTo((0 * 1 + 3 * 0.5) / 1.5, 6);
  expect(r[3]).toBeCloseTo((3 * 0.5 + 6 * 1) / 1.5, 6);
  const up = resample(new Float32Array([0, 0, 0, 4, 4, 4]), 2, 1, 4, 1);
  expect([up[0], up[3], up[6], up[9]]).toEqual([0, 1, 3, 4]);
});

test("x265's HDR10 parameters: PQ, BT.2020, the display's bound as the light level", () => {
  const p = x265Hdr10Params(812);
  expect(p).toContain("transfer=smpte2084");
  expect(p).toContain("colorprim=bt2020");
  expect(p).toContain("L(8120000,1)");
  expect(p).toContain("max-cll=812,0");
});
