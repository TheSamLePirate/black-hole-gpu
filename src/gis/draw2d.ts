// The GIS viewer's vector features on a 2D map (the Atlas's — ui/mapview.ts — PLAN-GIS-VIEWER-AAA G1): polygons filled
// with their holes, lines, points as markers with their names when there is room; the selection outlined. Canvas 2D,
// in the map's own projection (`to`); only what falls on the screen drawn, at most `max` features.

import type { Geometry, GisFeature } from "./model";

type ToScreen = (lat: number, lon: number) => [number, number];

const DEFAULT = { line: "rgba(255, 196, 64, 1)", fill: "rgba(255, 196, 64, 0.22)", point: "rgba(255, 224, 120, 1)" };
const SELECTED = "rgba(90, 220, 255, 1)";

/** Draws the features (`worldPx`: the world's width on screen, for rings across ±180°); how many were looked at. */
export function drawFeatures(
  ctx: CanvasRenderingContext2D,
  to: ToScreen,
  W: number,
  H: number,
  features: Iterable<GisFeature>,
  o: { selected?: string | null; labels?: boolean; max?: number; worldPx?: number } = {},
): number {
  const max = o.max ?? 20_000;
  let n = 0;
  const pts: { f: GisFeature; x: number; y: number }[] = [];
  // (a ring's points on screen: unwrapped against its first, so a ring near ±180° is not torn across the map)
  const ring = (r: readonly number[][]) => {
    if (!r.length) return [] as [number, number][];
    const first = to(r[0]![1]!, r[0]![0]!);
    const out: [number, number][] = [first];
    let prev = first;
    for (let i = 1; i < r.length; i++) {
      let q = to(r[i]![1]!, r[i]![0]!);
      // (a jump of over half the world's width on screen: the copy of the world next to the previous point's)
      const wp = o.worldPx ?? 0;
      if (wp > 0 && Math.abs(q[0] - prev[0]) > wp / 2) q = [q[0] + (q[0] > prev[0] ? -wp : wp), q[1]];
      out.push(q);
      prev = q;
    }
    return out;
  };
  const onScreen = (ps: [number, number][]) => {
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const [x, y] of ps) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return x1 >= -20 && x0 <= W + 20 && y1 >= -20 && y0 <= H + 20;
  };
  const draw = (f: GisFeature, g: Geometry, sel: boolean) => {
    const st = f.style;
    if (g.type === "Multi") {
      for (const q of g.g) draw(f, q, sel);
      return;
    }
    if (g.type === "Point") {
      const [x, y] = to(g.c[1]!, g.c[0]!);
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) return;
      pts.push({ f, x, y });
      return;
    }
    if (g.type === "LineString") {
      const ps = ring(g.c);
      if (!onScreen(ps)) return;
      ctx.beginPath();
      ps.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (sel) {
        ctx.strokeStyle = SELECTED;
        ctx.lineWidth = (st.lineWidth ?? 2) + 4;
        ctx.stroke();
      }
      ctx.strokeStyle = st.line ?? DEFAULT.line;
      ctx.lineWidth = Math.max(1, st.lineWidth ?? 2);
      ctx.stroke();
      return;
    }
    const rings = g.c.map(ring);
    if (!onScreen(rings[0]!)) return;
    ctx.beginPath();
    for (const r of rings) {
      r.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
    }
    if (st.filled !== false) {
      ctx.fillStyle = st.fill ?? DEFAULT.fill;
      ctx.fill("evenodd");
    }
    if (st.outlined !== false || sel) {
      ctx.strokeStyle = sel ? SELECTED : (st.line ?? DEFAULT.line);
      ctx.lineWidth = sel ? 3 : Math.max(1, st.lineWidth ?? 1.5);
      ctx.stroke();
    }
  };
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  let selected: GisFeature | null = null;
  for (const f of features) {
    if (!f.geom) continue;
    if (++n > max) break;
    if (f.id === o.selected) {
      selected = f;
      continue;
    }
    draw(f, f.geom, false);
  }
  if (selected) draw(selected, selected.geom!, true);
  // the points last, over the lines; their names when not crowded
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  const crowded = pts.length > 300;
  for (const { f, x, y } of pts) {
    const sel = f.id === o.selected;
    ctx.beginPath();
    ctx.arc(x, y, sel ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = sel ? SELECTED : (f.style.iconColour ?? DEFAULT.point);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.75)";
    ctx.stroke();
    if (f.name && o.labels !== false && (!crowded || sel)) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(0, 0, 0, 0.8)";
      ctx.strokeText(f.name, x + 8, y);
      ctx.fillStyle = sel ? SELECTED : "#fff";
      ctx.fillText(f.name, x + 8, y);
    }
  }
  ctx.restore();
  return n;
}
