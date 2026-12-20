import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { GFORM_COUNT, GFORM_LEVELS, GFORM_Z } from "../../../src/noise3d";
import { App, E2E, stopServer } from "../lib/app";
import { type Pixels, readPng } from "../lib/png";

// A successful atlas readback can still give a blank view inside a cloud.
// Check the central 80% without the UI, ignoring isolated hot pixels.
function hasRelief({ width, height, channels, data }: Pixels) {
  const values: number[] = [];
  for (let y = Math.floor(height / 10); y < height * 0.9; y += 5) {
    for (let x = Math.floor(width / 10); x < width * 0.9; x += 5) {
      const i = channels * (y * width + x);
      values.push((data[i]! + 2 * data[i + 1]! + data[i + 2]!) / 4);
    }
  }
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length * 0.95)]! - values[Math.floor(values.length * 0.05)]! > 12;
}

test("Jovian vista rejects blank fog and preserves a shaded bank", () => {
  const image = { width: 100, height: 100, channels: 3, data: new Uint8Array(30000).fill(255) };
  expect(hasRelief(image)).toBe(false);
  image.data.fill(105);
  image.data[0] = 255;
  expect(hasRelief(image)).toBe(false);
  image.data.fill(175, 15000);
  expect(hasRelief(image)).toBe(true);
});

// Probe: Jupiter Cloud Lab volumetric formations (6 sculpted families in noiseTex GFORM_Z..NOISE_DEPTH).
// Verifies the GPU-baked 3D atlas (6 distinct families, 0 GPU errors), captures five Jovian vistas,
// and profiles GPU frame time (ms), trace pass time (ms) and real completed FPS on each vista.
// Class: probe-perf
// Duration: ~3 min on M1 Max / ~5 min on kerr-mini
// Done when: all 5 vistas captured & profiled with 0 GPU errors and 6 distinct GPU atlas families verified.

const OUT = process.env.JUPITER_OUT ?? "docs/progress/nuages-geantes";
const T0 = 109.6;
const SPM = 492.5490947;
const TURN = (9.925 * 3600) / SPM;
const T_PM = T0 + 49.7 + 0.16 * TURN;

const VISTAS = [
  { name: "01-grs-collar", altKm: 61, at: [-19.5, 126.4] as [number, number], aim: [-22.5, 124.5] as [number, number], fov: 64 },
  { name: "02-eq-zone-supercells", altKm: 49, at: [-4.5, 114.0] as [number, number], aim: [-7.5, 119.0] as [number, number], fov: 64 },
  { name: "03-seb-jet-shear", altKm: 26, at: [-13.5, 126.4] as [number, number], aim: [-15.2, 131.0] as [number, number], fov: 68 },
  { name: "04-deep-canyon", altKm: -4, at: [-12.5, 126.4] as [number, number], aim: [-13.0, 130.0] as [number, number], fov: 68 },
  { name: "05-north-polar-eyewall", altKm: 58, at: [88.6, 25.0] as [number, number], aim: [89.4, 120.0] as [number, number], fov: 65 },
];

afterAll(stopServer);

test.skipIf(!E2E)(
  "Jupiter Cloud Lab: 6 GPU-baked giant families, 5 Jovian vistas and GPU perf profile",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, hash: `scene=${encodeURIComponent("Jupiter: from orbit")}` });
    try {
      await app.js(`(() => {
        __bh.presets.zzOrbit = { ...__bh.presets["Jupiter: from orbit"], ship: false, animate: false };
        __bh.game.preset("zzOrbit");
        Object.assign(__bh.settings, { animate: false, dynamicResolution: false, showFps: false, dof: false, motionBlur: 0 });
        return 1;
      })()`);
      await app.settled();

      await app.js('(document.body.classList.add("hide-ui", "film-clean"), true)');
      await app.shot(`${OUT}/00-orbit.png`);

      // Verify all 6 giant cloud families baked into noiseTex are distinct and non-zero
      const hashes = await app.js<number[]>(`(async () => {
        const r = __bh.renderer;
        const device = r.device;
        const tex = r.noiseTex ?? r.noiseTexture;
        if (!tex) return [];
        const stride = 128 * 128 * 8 * ${GFORM_LEVELS};
        const read = device.createBuffer({ size: stride * ${GFORM_COUNT}, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        const enc = device.createCommandEncoder();
        enc.copyTextureToBuffer(
          { texture: tex, origin: [0, 0, ${GFORM_Z}] },
          { buffer: read, bytesPerRow: 1024, rowsPerImage: 128 },
          [128, 128, ${GFORM_LEVELS * GFORM_COUNT}],
        );
        device.queue.submit([enc.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const u32 = new Uint32Array(read.getMappedRange());
        const words = stride / 4;
        const out = [];
        for (let f = 0; f < ${GFORM_COUNT}; f++) {
          let h = 2166136261 >>> 0;
          const base = f * words;
          for (let i = 0; i < words; i += 64) {
            h = Math.imul(h ^ u32[base + i], 16777619) >>> 0;
          }
          out.push(h);
        }
        read.unmap();
        read.destroy();
        return out;
      })()`);
      console.log("  Giant atlas family hashes:", hashes);
      expect(hashes.length).toBe(GFORM_COUNT);
      expect(new Set(hashes).size).toBe(GFORM_COUNT);

      const perf: Record<
        string,
        { gpuMs: number; traceMs: number; fps: number; frames: number; gpuErrors: number; size: [number, number] }
      > = {};
      const blank: string[] = [];
      for (const v of VISTAS) {
        await app.js(`(() => {
          __bh.presets.zzj = {
            ...__bh.presets["Jupiter: from orbit"],
            time: ${T_PM},
            target: "jupiter",
            ship: false,
            fov: ${v.fov},
            pose: { body: "jupiter", altKm: ${v.altKm}, at: [${v.at}], aim: [${v.aim}] },
          };
          __bh.game.preset("zzj");
          __bh.freeze(true);
          Object.assign(__bh.settings, { animate: false, dynamicResolution: false, dof: false, exposure: -0.75, bloom: 0.045, motionBlur: 0 });
          return 1;
        })()`);
        await app.settled();
        const m = await app.js<{
          gpuMs: number;
          traceMs: number;
          fps: number;
          frames: number;
          gpuErrors: number;
          size: [number, number];
        }>(`(async () => {
          const r = __bh.renderer;
          const step = () => new Promise((q) => { __bh.touch(); requestAnimationFrame(q); });
          for (let i = 0; i < 32; i++) await step();
          r.prof.enabled = true;
          r.prof.reset();
          const done0 = r.completedFrames;
          const t0 = performance.now();
          while (performance.now() - t0 < 2000) await step();
          const elapsed = (performance.now() - t0) / 1000;
          const frames = r.completedFrames - done0;
          const rows = r.prof.table();
          const traceMs = rows.filter((p) => p.label.startsWith("trace")).reduce((s, p) => s + p.ms, 0);
          const gpuMs = r.prof.frameMs;
          r.prof.enabled = false;
          return { gpuMs, traceMs, fps: frames / Math.max(elapsed, 0.001), frames, gpuErrors: r.gpuErrors, size: [r.size.width, r.size.height] };
        })()`);
        perf[v.name] = m;
        console.log(
          `  ${v.name}: gpu=${m.gpuMs.toFixed(2)} ms · trace=${m.traceMs.toFixed(2)} ms · fps=${m.fps.toFixed(1)} (${m.frames} f) · err=${m.gpuErrors} · ${m.size[0]}x${m.size[1]}`,
        );
        expect(m.gpuErrors).toBe(0);
        expect(m.frames).toBeGreaterThan(2);
        await app.settled();
        const path = `${OUT}/${v.name}.png`;
        await app.shot(path);
        if (!hasRelief(readPng(await Bun.file(path).bytes()))) blank.push(v.name);
      }

      // The same body-fixed shot twice at the same time and once 12 s later.
      // Compare the green channel averaged in 16 × 16 blocks to separate motion from ray jitter.
      const views: number[][] = [];
      for (const [label, dt] of [
        ["hold", 0],
        ["repeat", 0],
        ["flow", 12],
      ] as const) {
        expect(
          await app.js(`(() => {
          __bh.setTime(${T0 + dt / SPM});
          Object.assign(__bh.settings, { exposure: -0.12, camBlend: "cut", temporalBlend: 0.045 });
          return __bh.viewAt(0.12,77.89265,{body:"jupiter",altM:75000,heading:113,pitch:11,fov:45});
        })()`),
        ).toBeNull();
        await app.settled();
        const n = await app.js<number>("__bh.renderer.completedFrames");
        await app.waitFor(`(__bh.touch(), __bh.renderer.completedFrames >= ${n + 28})`, 30000);
        const file = `${OUT}/06-${label}.png`;
        await app.shot(file);
        const pixels = readPng(await Bun.file(file).bytes());
        expect(hasRelief(pixels)).toBe(true);
        const blocks: number[] = [];
        for (let y = 16; y + 16 <= pixels.height; y += 16) {
          for (let x = 16; x + 16 <= pixels.width; x += 16) {
            let sum = 0;
            for (let j = 0; j < 16; j++)
              for (let i = 0; i < 16; i++) {
                const k = ((y + j) * pixels.width + x + i) * pixels.channels;
                sum += pixels.data[k + 1]!;
              }
            blocks.push(sum / 256);
          }
        }
        views.push(blocks);
      }
      const delta = (b: number[]) => b.reduce((sum, v, i) => sum + Math.abs(v - views[0]![i]!), 0) / b.length;
      const repeat = delta(views[1]!);
      const motion = delta(views[2]!);
      console.log({ repeat, motion });
      expect(motion).toBeGreaterThan(Math.max(1, repeat * 2));
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);

      const host = hostname().replace(/[^a-zA-Z0-9_-]/g, "_");
      writeFileSync(`${OUT}/perf-${host}.json`, JSON.stringify({ host, date: new Date().toISOString(), vistas: perf }, null, 2));
      console.log(`  Wrote ${OUT}/perf-${host}.json`);
      expect(blank).toEqual([]);
    } finally {
      app.close();
    }
  },
  600_000,
);
