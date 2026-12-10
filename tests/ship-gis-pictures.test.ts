// The craft pass on a device of 16 sampled textures a stage (the WebGPU minimum — the CI's SwiftShader, 5 Dec 2026: its hull pipeline
// refused with the GIS pictures' array, binding 44, the 17th): ship.wgsl without it, its sampling a white albedo (ship.ts
// shipWithoutGisPictures), and nothing else of the shader touched.
import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";
import { shipWithoutGisPictures } from "../src/ship";

const wgsl = readFileSync(`${import.meta.dir}/../src/shaders/ship.wgsl`, "utf8");

test("ship.wgsl without the GIS objects' maps: bindings 44, 45 and 46 and their reading gone, the rest as it was", () => {
  expect(wgsl).toContain("gisAlbedo");
  expect(wgsl).toContain("gisKtx");
  expect(wgsl).toContain("sunMap");
  const out = shipWithoutGisPictures(wgsl);
  expect(out).not.toContain("gisAlbedo");
  expect(out).not.toContain("gisKtx");
  expect(out).not.toContain("sunMap");
  expect(out).not.toContain("@binding(44)");
  expect(out).not.toContain("@binding(45)");
  expect(out).not.toContain("@binding(46)");
  expect(out).toContain("return vec4f(1.0);");
  // (the Sun's map read as clear: no texel ahead of the point)
  expect(out).toContain("let d = 1.0;");
  // (only those seven lines changed: three declarations, the two arrays' sampling, the map's size and its reading — PLAN-DRONE-AAA
  // D4 added the compressed pictures' array, binding 46)
  const a = wgsl.split("\n"),
    b = out.split("\n");
  expect(b.length).toBe(a.length);
  expect(a.filter((l, i) => l !== b[i]).length).toBe(7);
});

test("a shader without the two lines refused (the variant kept in step with ship.wgsl)", () => {
  expect(() => shipWithoutGisPictures(wgsl.replace("var gisAlbedo", "var gisPictureArray"))).toThrow();
  expect(() => shipWithoutGisPictures(wgsl.replace("var sunMap", "var sunDepthMap"))).toThrow();
  expect(() => shipWithoutGisPictures(wgsl.replace("var gisKtx", "var gisCompressed"))).toThrow();
  expect(() => shipWithoutGisPictures("fn main() {}")).toThrow();
});
