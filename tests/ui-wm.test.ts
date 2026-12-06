import { describe, expect, test } from "bun:test";
import { applyEdgeResize, clampRect, gridTileRects, snapRect, WM_EDGES } from "../src/ui/wm/geometry.ts";

const VP = { w: 1440, h: 900 };

describe("WindowManager pure geometry (Lot L1)", () => {
  test("clampRect keeps any off-screen window inside viewport below topbar", () => {
    const r = clampRect({ x: -500, y: -100, w: 400, h: 300 }, VP, 280, 180, 58);
    expect(r.x).toBe(10);
    expect(r.y).toBe(58);
    expect(r.w).toBe(400);
    expect(r.h).toBe(300);

    const far = clampRect({ x: 5000, y: 5000, w: 2000, h: 2000 }, VP, 280, 180, 58);
    expect(far.x + far.w).toBeLessThanOrEqual(VP.w - 10);
    expect(far.y + far.h).toBeLessThanOrEqual(VP.h - 10);
    expect(far.y).toBeGreaterThanOrEqual(58);
  });

  test("applyEdgeResize handles all 8 edges/corners without violating min size or viewport", () => {
    const start = { x: 200, y: 150, w: 500, h: 400 };
    for (const edge of WM_EDGES) {
      const grown = applyEdgeResize(start, edge, 60, 50, VP, 280, 180, 58);
      expect(grown.w).toBeGreaterThanOrEqual(280);
      expect(grown.h).toBeGreaterThanOrEqual(180);
      expect(grown.x).toBeGreaterThanOrEqual(10);
      expect(grown.y).toBeGreaterThanOrEqual(58);
      expect(grown.x + grown.w).toBeLessThanOrEqual(VP.w - 10);
      expect(grown.y + grown.h).toBeLessThanOrEqual(VP.h - 10);

      const shrunk = applyEdgeResize(start, edge, -800, -800, VP, 280, 180, 58);
      expect(shrunk.w).toBeGreaterThanOrEqual(280);
      expect(shrunk.h).toBeGreaterThanOrEqual(180);
    }
  });

  test("snapRect produces valid left/right/bottom/center docked rects", () => {
    for (const z of ["left", "right", "bottom", "center"] as const) {
      const r = snapRect(z, VP, 58);
      expect(r.x).toBeGreaterThanOrEqual(10);
      expect(r.y).toBeGreaterThanOrEqual(58);
      expect(r.x + r.w).toBeLessThanOrEqual(VP.w - 10);
      expect(r.y + r.h).toBeLessThanOrEqual(VP.h - 10);
    }
  });

  test("gridTileRects produces non-overlapping grid cells for 1..6 windows", () => {
    for (let n = 1; n <= 6; n++) {
      const rects = gridTileRects(n, VP, 58, 10);
      expect(rects.length).toBe(n);
      for (let i = 0; i < rects.length; i++) {
        const a = rects[i]!;
        expect(a.x).toBeGreaterThanOrEqual(10);
        expect(a.y).toBeGreaterThanOrEqual(58);
        expect(a.x + a.w).toBeLessThanOrEqual(VP.w - 10);
        expect(a.y + a.h).toBeLessThanOrEqual(VP.h - 10);
        for (let j = i + 1; j < rects.length; j++) {
          const b = rects[j]!;
          const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
          expect(overlap).toBe(false);
        }
      }
    }
  });
});
