// Pure geometry primitives for the unified AAA WindowManager (Lot L1).
// Zero DOM dependencies: 100% unit-testable in Bun.

export interface WmRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WmViewport {
  w: number;
  h: number;
}

export type WmEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export type WmDockZone = "left" | "right" | "bottom" | "center";

export const WM_EDGES: readonly WmEdge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

const PAD = 10;

/** Clamps a window rectangle so it stays usable inside the viewport below topInset. */
export function clampRect(r: WmRect, vp: WmViewport, minW = 280, minH = 180, topInset = 58): WmRect {
  const maxW = Math.max(minW, vp.w - PAD * 2);
  const maxH = Math.max(minH, vp.h - topInset - PAD);
  const w = Math.max(minW, Math.min(maxW, Math.round(r.w)));
  const h = Math.max(minH, Math.min(maxH, Math.round(r.h)));
  const minX = PAD;
  const maxX = Math.max(minX, vp.w - w - PAD);
  const minY = topInset;
  const maxY = Math.max(minY, vp.h - h - PAD);
  const x = Math.max(minX, Math.min(maxX, Math.round(r.x)));
  const y = Math.max(minY, Math.min(maxY, Math.round(r.y)));
  return { x, y, w, h };
}

/** Applies an 8-way edge/corner resize delta from a starting rect, clamped to min size & viewport. */
export function applyEdgeResize(
  start: WmRect,
  edge: WmEdge,
  dx: number,
  dy: number,
  vp: WmViewport,
  minW = 280,
  minH = 180,
  topInset = 58,
): WmRect {
  let { x, y, w, h } = start;
  const right = start.x + start.w;
  const bottom = start.y + start.h;

  if (edge.includes("e")) {
    w = Math.max(minW, Math.min(vp.w - PAD - start.x, start.w + dx));
  }
  if (edge.includes("w")) {
    const nx = Math.max(PAD, Math.min(right - minW, start.x + dx));
    w = right - nx;
    x = nx;
  }
  if (edge.includes("s")) {
    h = Math.max(minH, Math.min(vp.h - PAD - start.y, start.h + dy));
  }
  if (edge.includes("n")) {
    const ny = Math.max(topInset, Math.min(bottom - minH, start.y + dy));
    h = bottom - ny;
    y = ny;
  }
  return clampRect({ x, y, w, h }, vp, minW, minH, topInset);
}

/** Computes a snapped/docked rectangle for 1-click docking. */
export function snapRect(zone: WmDockZone, vp: WmViewport, topInset = 58): WmRect {
  const usableW = Math.max(320, vp.w - PAD * 2);
  const usableH = Math.max(240, vp.h - topInset - PAD);
  switch (zone) {
    case "left":
      return { x: PAD, y: topInset, w: Math.min(440, Math.round(usableW * 0.42)), h: usableH };
    case "right": {
      const w = Math.min(440, Math.round(usableW * 0.42));
      return { x: vp.w - PAD - w, y: topInset, w, h: usableH };
    }
    case "bottom": {
      const w = Math.min(820, usableW);
      const h = Math.min(340, Math.round(usableH * 0.42));
      return { x: Math.round((vp.w - w) / 2), y: vp.h - PAD - h, w, h };
    }
    case "center": {
      const w = Math.min(720, Math.round(usableW * 0.65));
      const h = Math.min(560, Math.round(usableH * 0.72));
      return { x: Math.round((vp.w - w) / 2), y: topInset + Math.round((usableH - h) / 2), w, h };
    }
  }
}

/** Computes non-overlapping grid rectangles for N open windows (AAA grid layout). */
export function gridTileRects(count: number, vp: WmViewport, topInset = 58, gap = 10): WmRect[] {
  if (count <= 0) return [];
  if (count === 1) return [snapRect("center", vp, topInset)];
  const cols = count <= 2 ? 2 : count <= 4 ? 2 : 3;
  const rows = Math.ceil(count / cols);
  const usableW = Math.max(320, vp.w - PAD * 2 - gap * (cols - 1));
  const usableH = Math.max(240, vp.h - topInset - PAD - gap * (rows - 1));
  const cellW = Math.floor(usableW / cols);
  const cellH = Math.floor(usableH / rows);
  const out: WmRect[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    out.push({
      x: PAD + col * (cellW + gap),
      y: topInset + row * (cellH + gap),
      w: cellW,
      h: cellH,
    });
  }
  return out;
}
