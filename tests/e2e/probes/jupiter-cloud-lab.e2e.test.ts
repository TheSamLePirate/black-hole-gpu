import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { GFORM_COUNT, GFORM_LEVELS, GFORM_Z } from "../../../src/noise3d";
import { App, E2E, stopServer } from "../lib/app";

// Probe: Jupiter Cloud Lab volumetric formations (6 sculpted families in noiseTex GFORM_Z..NOISE_DEPTH).
// Verifies the GPU-baked 3D atlas (6 distinct families) and captures five Jovian vistas:
// Great Red Spot spiral collar, Equatorial Zone billow mesas & supercells, SEB jet-shear lanes,
// deep sub-NH3 canyon, and North Polar Cyclone eyewall.
// Class: probe-visual
// Duration: ~2 min on this Mac
// Done when: all 5 vistas captured with 0 JS/WebGPU errors and 6 distinct GPU atlas families verified.

const OUT = "docs/progress/nuages-geantes";
const T0 = 109.6;
const SPM = 492.5490947;
const TURN = (9.925 * 3600) / SPM;
const T_PM = T0 + 49.7 + 0.16 * TURN;

const VISTAS = [
  { name: "01-grs-collar", altKm: 16, at: [-18.5, 126.4] as [number, number], aim: [-22.5, 124.5] as [number, number], fov: 65 },
  { name: "02-eq-zone-supercells", altKm: 16, at: [-4.5, 114.0] as [number, number], aim: [-7.5, 119.0] as [number, number], fov: 65 },
  { name: "03-seb-jet-shear", altKm: 14, at: [-13.5, 126.4] as [number, number], aim: [-15.2, 131.0] as [number, number], fov: 68 },
  { name: "04-deep-canyon", altKm: -4, at: [-12.5, 126.4] as [number, number], aim: [-13.0, 130.0] as [number, number], fov: 68 },
  { name: "05-north-polar-eyewall", altKm: 15, at: [88.6, 25.0] as [number, number], aim: [89.4, 120.0] as [number, number], fov: 68 },
];

afterAll(stopServer);

test.skipIf(!E2E)(
  "Jupiter Cloud Lab: 6 GPU-baked giant families and 5 Jovian vistas",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, hash: `scene=${encodeURIComponent("Jupiter: from orbit")}` });
    try {
      await app.js(`(() => {
        Object.assign(__bh.settings, { animate: false, dynamicResolution: false, showFps: false, dof: false, motionBlur: 0 });
        return 1;
      })()`);
      await app.settled();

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
      if (hashes.length > 0) {
        expect(new Set(hashes).size).toBe(GFORM_COUNT);
      }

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
          return 1;
        })()`);
        await app.settled();
        await app.js(`(async () => {
          for (let i = 0; i < 40; i++) {
            __bh.touch();
            await new Promise((q) => requestAnimationFrame(q));
          }
          return 1;
        })()`);
        await app.settled();
        await app.shot(`${OUT}/${v.name}.png`);
        console.log(`  Captured ${OUT}/${v.name}.png`);
      }
      expect(hashes.length).toBe(GFORM_COUNT);
    } finally {
      app.close();
    }
  },
  600_000,
);
