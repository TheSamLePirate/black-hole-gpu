// The GIS viewer's vector features on a 2D map (the Atlas's — ui/mapview.ts — PLAN-GIS-VIEWER-AAA G1), or on one of the
// drape's pictures (G2): ground overlays' images first (G4: by their drawOrder, warped by triangles — a rotated box, a quad,
// the map's projection), polygons filled with their holes, lines, points as markers or their icons with their names when there
// is room; the selection outlined. A feature in KML Regions is drawn only while each is active at the size its box has here
// (its Lod: the superoverlays). Canvas 2D, in the map's own projection (`to`); only what falls on the screen drawn, at most
// `max` features.

import { overlayAt, regionActive } from "./kml";
import type { Geometry, GisFeature, GroundOverlay, Region } from "./model";

type ToScreen = (lat: number, lon: number) => [number, number];

/** A Region's size on this map [px] (√ of its box's area on screen), or null when its box is off the screen. */
export function regionPx(r: Region, to: ToScreen, W: number, H: number, worldPx = 0): number | null {
  const a = to(r.n, r.w),
    b = to(r.s, r.e < r.w ? r.e + 360 : r.e);
  let x0 = Math.min(a[0], b[0]),
    x1 = Math.max(a[0], b[0]);
  // (a box drawn on the world's copy beside: brought back)
  if (worldPx > 0 && x1 - x0 > worldPx / 2) [x0, x1] = [x1 - worldPx, x0];
  const y0 = Math.min(a[1], b[1]),
    y1 = Math.max(a[1], b[1]);
  if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) return null;
  return Math.sqrt(Math.max(0, x1 - x0) * Math.max(0, y1 - y0));
}

/**
 * An image warped over the ground: its (u, v) grid mapped by `at` to the screen, each cell's two triangles drawn by an affine
 * transform (a touch enlarged: no seams between them). `grid` cells a side.
 */
export function drawWarped(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource & { width: number; height: number },
  at: (u: number, v: number) => [number, number],
  grid: number,
) {
  const iw = img.width,
    ih = img.height;
  const P: [number, number][][] = [];
  for (let j = 0; j <= grid; j++) {
    const row: [number, number][] = [];
    for (let i = 0; i <= grid; i++) row.push(at(i / grid, j / grid));
    P.push(row);
  }
  const tri = (s: [number, number][], d: [number, number][]) => {
    const [[sx0, sy0], [sx1, sy1], [sx2, sy2]] = s as [[number, number], [number, number], [number, number]];
    const [[dx0, dy0], [dx1, dy1], [dx2, dy2]] = d as [[number, number], [number, number], [number, number]];
    const det = (sx1 - sx0) * (sy2 - sy0) - (sx2 - sx0) * (sy1 - sy0);
    if (Math.abs(det) < 1e-9) return;
    // the affine map source → destination
    const a = ((dx1 - dx0) * (sy2 - sy0) - (dx2 - dx0) * (sy1 - sy0)) / det,
      b = ((dy1 - dy0) * (sy2 - sy0) - (dy2 - dy0) * (sy1 - sy0)) / det,
      c = ((dx2 - dx0) * (sx1 - sx0) - (dx1 - dx0) * (sx2 - sx0)) / det,
      d2 = ((dy2 - dy0) * (sx1 - sx0) - (dy1 - dy0) * (sx2 - sx0)) / det;
    const e = dx0 - a * sx0 - c * sy0,
      f = dy0 - b * sx0 - d2 * sy0;
    // (the destination triangle grown by half a pixel round its centre)
    const cx = (dx0 + dx1 + dx2) / 3,
      cy = (dy0 + dy1 + dy2) / 3;
    const grow = (x: number, y: number): [number, number] => {
      const l = Math.hypot(x - cx, y - cy) || 1;
      return [x + ((x - cx) / l) * 0.6, y + ((y - cy) / l) * 0.6];
    };
    ctx.save();
    ctx.beginPath();
    const g0 = grow(dx0, dy0),
      g1 = grow(dx1, dy1),
      g2 = grow(dx2, dy2);
    ctx.moveTo(g0[0], g0[1]);
    ctx.lineTo(g1[0], g1[1]);
    ctx.lineTo(g2[0], g2[1]);
    ctx.closePath();
    ctx.clip();
    ctx.transform(a, b, c, d2, e, f);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  };
  for (let j = 0; j < grid; j++)
    for (let i = 0; i < grid; i++) {
      const s00: [number, number] = [(i / grid) * iw, (j / grid) * ih],
        s10: [number, number] = [((i + 1) / grid) * iw, (j / grid) * ih],
        s01: [number, number] = [(i / grid) * iw, ((j + 1) / grid) * ih],
        s11: [number, number] = [((i + 1) / grid) * iw, ((j + 1) / grid) * ih];
      tri([s00, s10, s11], [P[j]![i]!, P[j]![i + 1]!, P[j + 1]![i + 1]!]);
      tri([s00, s11, s01], [P[j]![i]!, P[j + 1]![i + 1]!, P[j + 1]![i]!]);
    }
}

const DEFAULT = { line: "rgba(255, 196, 64, 1)", fill: "rgba(255, 196, 64, 0.22)", point: "rgba(255, 224, 120, 1)" };
const SELECTED = "rgba(90, 220, 255, 1)";

/** Draws the features (`worldPx`: the world's width on screen, for rings across ±180°); how many were looked at. */
export function drawFeatures(
  ctx: CanvasRenderingContext2D,
  to: ToScreen,
  W: number,
  H: number,
  features: Iterable<GisFeature>,
  o: {
    /** the feature selected, or (E3) the features selected */
    selected?: string | null | ReadonlySet<string>;
    labels?: boolean;
    /** (E2) lines' and areas' labels (style.label) drawn too, at their middle */
    shapeLabels?: boolean;
    max?: number;
    worldPx?: number;
    /** a feature's picture (icon, ground overlay) by its resolved href, or null while it comes */
    image?: (f: GisFeature, href: string) => (CanvasImageSource & { width: number; height: number }) | null;
  } = {},
): number {
  const max = o.max ?? 20_000;
  let n = 0;
  const active = (f: GisFeature) => !f.regions || f.regions.every((r) => regionActive(r, regionPx(r, to, W, H, o.worldPx) ?? -1));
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
      if (st.label && o.shapeLabels) shapeLabels.push({ text: st.label, at: ps[Math.floor(ps.length / 2)]! });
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
    if (st.label && o.shapeLabels) {
      // (an area's label at its outer ring's box centre)
      let x0 = Infinity,
        x1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity;
      for (const [x, y] of rings[0]!) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      if (x1 - x0 > 30) shapeLabels.push({ text: st.label, at: [(x0 + x1) / 2, (y0 + y1) / 2] });
    }
  };
  const shapeLabels: { text: string; at: [number, number] }[] = [];
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const isSel = (f: GisFeature) =>
    typeof o.selected === "string" ? f.id === o.selected : o.selected ? (o.selected as ReadonlySet<string>).has(f.id) : false;
  const selectedList: GisFeature[] = [];
  const list: GisFeature[] = [];
  const overlays: { f: GisFeature; o: GroundOverlay }[] = [];
  for (const f of features) {
    if (!f.geom) continue;
    if (!active(f)) continue;
    if (++n > max) break;
    if (f.overlay) overlays.push({ f, o: f.overlay });
    list.push(f);
  }
  // the ground overlays' images under the rest, by their drawOrder (a superoverlay's finer tiles over their parents)
  if (o.image && overlays.length) {
    overlays.sort((a, b) => a.o.drawOrder - b.o.drawOrder);
    for (const { f, o: ov } of overlays) {
      const img = o.image(f, ov.href);
      if (!img) continue;
      const at = (u: number, v: number) => {
        const [lon, lat] = overlayAt(ov, u, v);
        return to(lat, lon);
      };
      const a = at(0, 0),
        b = at(1, 1);
      const size = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (size < 1) continue;
      const xs = [a[0], b[0], at(1, 0)[0], at(0, 1)[0]],
        ys = [a[1], b[1], at(1, 0)[1], at(0, 1)[1]];
      if (Math.max(...xs) < 0 || Math.min(...xs) > W || Math.max(...ys) < 0 || Math.min(...ys) > H) continue;
      ctx.globalAlpha = ov.alpha;
      // (a cell every ~48 px: the map's projection and the rotation followed; 1 for a small one)
      drawWarped(ctx, img, at, Math.max(1, Math.min(16, Math.round(size / 48))));
      ctx.globalAlpha = 1;
    }
  }
  for (const f of list) {
    if (isSel(f)) {
      selectedList.push(f);
      continue;
    }
    draw(f, f.geom!, false);
  }
  for (const s of selectedList) draw(s, s.geom!, true);
  // the points last, over the lines; their names when not crowded
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  const crowded = pts.length > 300;
  for (const { f, x, y } of pts) {
    const sel = isSel(f);
    const icon = f.style.icon && o.image ? o.image(f, f.style.icon) : null;
    if (icon) {
      // (its icon, 24 px at scale 1, its colour's alpha; the selection ringed)
      const s = 24 * (f.style.iconScale ?? 1);
      ctx.drawImage(icon, x - s / 2, y - s / 2, s, s);
      if (sel) {
        ctx.beginPath();
        ctx.arc(x, y, s / 2 + 3, 0, Math.PI * 2);
        ctx.strokeStyle = SELECTED;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      const r = f.style.pointSize ?? 4.5;
      ctx.arc(x, y, sel ? r + 1.5 : r, 0, Math.PI * 2);
      ctx.fillStyle = sel ? SELECTED : (f.style.iconColour ?? DEFAULT.point);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(0, 0, 0, 0.75)";
      ctx.stroke();
    }
    const text = f.style.label ?? f.name;
    if (text && o.labels !== false && (!crowded || sel)) {
      const dx = (f.style.pointSize ?? 4.5) + 4;
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(0, 0, 0, 0.8)";
      ctx.strokeText(text, x + dx, y);
      ctx.fillStyle = sel ? SELECTED : "#fff";
      ctx.fillText(text, x + dx, y);
    }
  }
  // (E2) the lines' and areas' labels, centred, over everything
  ctx.textAlign = "center";
  for (const { text, at } of shapeLabels.length > 400 ? [] : shapeLabels) {
    if (!text) continue;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.8)";
    ctx.strokeText(text, at[0], at[1]);
    ctx.fillStyle = "#fff";
    ctx.fillText(text, at[0], at[1]);
  }
  ctx.restore();
  return n;
}
