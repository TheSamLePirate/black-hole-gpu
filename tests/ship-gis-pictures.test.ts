// The craft pass on a device of 16 sampled textures a stage (the WebGPU minimum — the CI's SwiftShader, 5 Dec 2026: its hull pipeline
// refused with the GIS pictures' array, binding 44, the 17th): ship.wgsl without it, its sampling a white albedo (ship.ts
// shipWithoutGisPictures), and nothing else of the shader touched.
import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";
import { shipWithoutGisPictures } from "../src/ship";

const wgsl = readFileSync(`${import.meta.dir}/../src/shaders/ship.wgsl`, "utf8");

test("ship.wgsl without the GIS pictures: binding 44 and its sampling gone, the rest as it was", () => {
  expect(wgsl).toContain("gisAlbedo");
  const out = shipWithoutGisPictures(wgsl);
  expect(out).not.toContain("gisAlbedo");
  expect(out).not.toContain("@binding(44)");
  expect(out).toContain("albedo = vec3f(1.0);");
  // (only those two lines changed)
  const a = wgsl.split("\n"),
    b = out.split("\n");
  expect(b.length).toBe(a.length);
  expect(a.filter((l, i) => l !== b[i]).length).toBe(2);
});

test("a shader without the two lines refused (the variant kept in step with ship.wgsl)", () => {
  expect(() => shipWithoutGisPictures(wgsl.replace("var gisAlbedo", "var gisPictureArray"))).toThrow();
  expect(() => shipWithoutGisPictures("fn main() {}")).toThrow();
});
