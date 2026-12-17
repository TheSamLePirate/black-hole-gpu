import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// gate — the automatic block's governor reads the frames (17 Dec 2026, found by tests/e2e/probes/launch-saccade). The frames after a
// reset of the craft's light probe are left out of its timing (renderer.eventFrames); the reset flag stayed up whenever no probe was
// traced — a free camera without a craft, or the probe's kernel still compiling —, and the frames were left out forever: the block held
// at its finest, the image at 30–35 ms on the M1 Max at Gargantua (17 ms once the governor chose its block), 300 ms on kerr-mini during
// ten seconds of the cold launch. Now only the frames a reset is traced in are left out (renderer dispatchEnv).
// Here: a free camera at Gargantua (« Interstellar (no shifts) », no craft), 15 s, the dynamic resolution and the block automatic (the
// defaults): eventFrames read every half second — nearly always 0 (positive: the old flag kept it at 1–2 on every read, the
// negative witness run on 17 Dec 2026) —, and the governor's block read (observed). 0 GPU error.
// Duration: ~40 s warm.
//   E2E_HEADED=0 E2E=1 bun test tests/e2e/auto-block.e2e.test.ts --timeout 120000
afterAll(stopServer);

test.skipIf(!E2E)(
  "the automatic block's governor reads the frames in a free camera without a craft",
  async () => {
    const app = await App.boot({ width: 1400, height: 900, hash: "scene=Interstellar (no shifts)", tiles: false });
    try {
      for (let k = 0; k < 120 && (await app.js<number>(`__bh.renderer.compilesPending`)) > 0; k++) await Bun.sleep(500);
      await Bun.sleep(2000);
      const reads: { ev: number; block: number; gpu: number }[] = [];
      for (let i = 0; i < 30; i++) {
        await Bun.sleep(500);
        reads.push(
          await app.js(`({ ev: __bh.renderer.eventFrames, block: __bh.renderer.realtimeBlock, gpu: Math.round(__bh.renderer.lastGpuMs) })`),
        );
      }
      const left = reads.filter((r) => r.ev > 0).length;
      const blocks = [...new Set(reads.map((r) => r.block))];
      console.log(
        `  ${reads.length} reads: frames left out on ${left}; blocks ${blocks.join(", ")}; GPU ${reads.map((r) => r.gpu).join(" ")} ms`,
      );
      expect(await app.js<boolean>(`__bh.settings.ship`)).toBe(false);
      expect(left).toBeLessThanOrEqual(3);
      expect(await app.js<number>(`__bh.renderer.gpuErrors`)).toBe(0);
    } finally {
      await app.close();
    }
  },
  120_000,
);
