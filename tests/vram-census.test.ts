// The VRAM census's split (src/bench/vram.ts, 9 Dec 2026): the textures the GPU writes — render attachments, storage — counted
// apart (`gpuWrittenMiB`), an unlabelled one named by its size; rule 3: a render target seen (positive), an uploaded texture
// not counted there and a created-then-destroyed one leaving nothing (negative).
import { afterAll, beforeAll, expect, test } from "bun:test";

const g = globalThis as Record<string, unknown>;
const saved = ["GPUDevice", "GPUQueue", "GPUTexture", "GPUBuffer", "GPUTextureUsage"].map((k) => [k, g[k]] as const);

class FakeTexture {
  destroy() {}
}
class FakeBuffer {
  destroy() {}
}
class FakeDevice {
  createTexture(_d: unknown) {
    return new FakeTexture();
  }
  createBuffer(_d: unknown) {
    return new FakeBuffer();
  }
  createShaderModule(_d: unknown) {
    return {};
  }
}
class FakeQueue {
  submit() {}
  writeBuffer() {}
  writeTexture() {}
  copyExternalImageToTexture() {}
}

let mod: typeof import("../src/bench/vram");
beforeAll(async () => {
  Object.assign(g, {
    GPUDevice: FakeDevice,
    GPUQueue: FakeQueue,
    GPUTexture: FakeTexture,
    GPUBuffer: FakeBuffer,
    GPUTextureUsage: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 },
  });
  mod = await import("../src/bench/vram");
  mod.installVramHook();
});
afterAll(() => {
  for (const [k, v] of saved) g[k] = v;
});

test("render targets and storage textures counted apart, uploaded ones not, destroyed ones gone", () => {
  const d = new FakeDevice() as unknown as GPUDevice;
  const MiB = 2 ** 20;
  const base = mod.vram()!;
  // (an uploaded 1024² rgba8 — 4 MiB —: in the total, not the GPU's)
  d.createTexture({ size: [1024, 1024], format: "rgba8unorm", usage: 2 | 4 });
  let v = mod.vram()!;
  expect(v.mib - base.mib).toBeCloseTo(4, 6);
  expect(v.gpuWrittenMiB - base.gpuWrittenMiB).toBeCloseTo(0, 6);
  // (an unlabelled 1024×512 rgba16float render target — 4 MiB —: the GPU's)
  const rt = d.createTexture({ size: [1024, 512], format: "rgba16float", usage: 16 | 4 });
  v = mod.vram()!;
  expect(v.gpuWrittenMiB - base.gpuWrittenMiB).toBeCloseTo(4, 6);
  const row = mod.vramCensus(100)!.find((e) => e.label.startsWith("texture rgba16float 1024×512"));
  expect(row?.label.endsWith(" · gpu")).toBe(true);
  expect(row?.mib).toBeCloseTo(4, 6);
  // (a storage texture, labelled: its label kept, marked)
  const st = d.createTexture({ label: "probe storage", size: [256, 256], format: "r32float", usage: 8 });
  expect(mod.vramCensus(100)!.some((e) => e.label === "probe storage · gpu")).toBe(true);
  expect(mod.vram()!.gpuWrittenMiB - base.gpuWrittenMiB).toBeCloseTo(4 + (256 * 256 * 4) / MiB, 6);
  // (destroyed: nothing left of them)
  rt.destroy();
  st.destroy();
  expect(mod.vram()!.gpuWrittenMiB - base.gpuWrittenMiB).toBeCloseTo(0, 6);
});
