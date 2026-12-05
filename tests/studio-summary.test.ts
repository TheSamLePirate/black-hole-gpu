// PLAN-RENDU-VIDEO-AAA RV3 — a film's report counts its converged frames: the ones rendered offline (their median time), the ones
// left live because the raster was in their view, the ones whose convergence failed.
import { expect, test } from "bun:test";
import { type StudioFrame, studioSummary } from "../src/studio/studio";

const frame = (i: number, still?: StudioFrame["still"]): StudioFrame => ({
  i,
  ms: 100 + i,
  drawMs: 10,
  held: 0,
  waitMs: 0,
  waits: [],
  waitBy: {},
  incomplete: [],
  standIns: [],
  ...(still ? { still } : {}),
});

test("the converged frames counted: offline, left live by the raster, failed", () => {
  const s = studioSummary([
    frame(0, { ms: 900, spp: 16 }),
    frame(1, { ms: 1100, spp: 16 }),
    frame(2, { ms: 1000, spp: 16 }),
    frame(3, "raster"),
    frame(4, { error: "film.still: not converged in 120 s (3.0/16 samples)" }),
    frame(5),
  ]);
  expect(s.frames).toBe(6);
  expect(s.converged).toBe(3);
  expect(s.convergeMs).toBe(1000);
  expect(s.liveRaster).toBe(1);
  expect(s.convergeFailed).toBe(1);
});

test("a live film: nothing converged", () => {
  const s = studioSummary([frame(0), frame(1)]);
  expect(s.converged).toBe(0);
  expect(s.convergeMs).toBe(0);
  expect(s.liveRaster).toBe(0);
  expect(s.convergeFailed).toBe(0);
});
