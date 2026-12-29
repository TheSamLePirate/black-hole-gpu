import { expect, test } from "bun:test";
import { SeaFft, SKY_LAYER } from "../src/sea/fft-gpu";

// PLAN-MER-WEBGPU S5: the sky the sea mirrors lives in the sea's texture array, one layer after the cascades' and the world
// foam's (sea/fft-gpu.ts SKY_LAYER) — the tracer reads it by its own constant (trace.wgsl SEA_SKY_LAYER): the two must agree.
test("the sea's sky layer: the same index in TypeScript and WGSL", async () => {
  const wgsl = await Bun.file(`${import.meta.dir}/../src/shaders/trace.wgsl`).text();
  const m = wgsl.match(/const SEA_SKY_LAYER = (\d+)u;/);
  expect(m).not.toBeNull();
  expect(Number(m![1])).toBe(SKY_LAYER);
});

// (29 Dec 2026 — « En suivant un joueur au sol depuis l'orbite, l'image reste noire »: the copy is stored × the exposure of the frame it
// was taken in, and the sea divided it by its own frame's. The exposure falling 15 stops at a cut, the sea shone 2^15 too bright, the
// meter shut on it. The scale stays with the copy; probes/follow-ground.e2e.test.ts sees the picture)
test("the sky's copy keeps the scale it was stored at, whatever the exposure after it", () => {
  const fft = Object.create(SeaFft.prototype) as SeaFft;
  Object.assign(fft, { texture: {}, skyLevels: 0, skyScale: 0 });
  const copied: number[] = [];
  const enc = { copyTextureToTexture: (_: unknown, to: { mipLevel: number }) => copied.push(to.mipLevel) } as unknown as GPUCommandEncoder;
  const src = { mipLevelCount: 6, width: 256, height: 128 } as GPUTexture;
  fft.takeSky(enc, src, 2 ** 26.9);
  expect([copied.length, fft.skyLevels, fft.skyScale]).toEqual([6, 6, 2 ** 26.9]);
  // (a new copy, a new scale)
  fft.takeSky(enc, src, 2 ** 11.6);
  expect(fft.skyScale).toBe(2 ** 11.6);
});
test("the sea divides that sky by the copy's scale, sent beside it", async () => {
  const wgsl = await Bun.file(`${import.meta.dir}/../src/shaders/trace.wgsl`).text();
  const body = wgsl.slice(wgsl.indexOf("// (seaSkyRadiance begin)"), wgsl.indexOf("// (seaSkyRadiance end)"));
  expect(body).toContain(".rgb / select(apScale(), P.seafft[0].y, P.seafft[0].y > 0.0);");
  const ts = await Bun.file(`${import.meta.dir}/../src/renderer.ts`).text();
  expect(ts).toContain("out.set([1, this.seaFft.skyScale,");
});
