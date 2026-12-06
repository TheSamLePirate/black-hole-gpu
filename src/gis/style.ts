// A vector layer's look as the player sets it (docs/PLAN-GIS-VIEWER-AAA.md §10, E2): its colours, line width, fill, point size,
// its labels by an attribute, its colour by an attribute (classes, or the ramp the buildings' joins use — gis/building-join.ts
// rampAt) and a filter of its features by an attribute. Set on a vector document (its root layer: gis/service.ts orderOf), kept
// with the project; the service gives every reader — the drape, the 3D marks, the 2D map, the picker, the attribute table — the
// features as styled and filtered here (service.shownFeatures), so they all agree.

import { rampAt } from "./building-join";
import type { FeatureStyle, GisFeature } from "./model";

export type FilterOp = "=" | "!=" | "<" | ">" | "<=" | ">=" | "contains" | "!contains";
export const FILTER_OPS: readonly FilterOp[] = ["=", "!=", "<", ">", "<=", ">=", "contains", "!contains"];

export interface LayerStyle {
  /** lines' and outlines' colour (CSS) */
  line?: string;
  /** lines' width [px] */
  lineWidth?: number;
  /** areas' fill colour (CSS, its opacity apart) */
  fill?: string;
  /** areas' fill opacity 0…1 */
  fillOpacity?: number;
  /** areas filled (false: outlines only) */
  filled?: boolean;
  /** points' colour (CSS) and radius [px] */
  pointColour?: string;
  pointSize?: number;
  /** the attribute shown as label ("name": the feature's name; absent: its name as before) */
  label?: string;
  /** the colour by an attribute: its distinct values (classes) or its numbers along the ramp */
  by?: { field: string; mode: "classes" | "ramp" } | null;
  /** the features kept: those whose attribute passes */
  filter?: { field: string; op: FilterOp; value: string } | null;
}

/** what a colour by an attribute found over the layer's features: its classes (value → colour, count) or its range */
export interface StyleLegend {
  field: string;
  mode: "classes" | "ramp";
  classes: { value: string; colour: string; count: number }[];
  min: number;
  max: number;
}

/** ten colours told apart (Tableau 10), then grey for the other values */
export const CLASS_COLOURS = ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#b07aa1", "#ff9da7", "#9c755f", "#bab0ac"];
const OTHER = "#888888";

/** a feature's attribute as text ("name": its name) */
export function fieldValue(f: GisFeature, field: string): string | undefined {
  if (field === "name") return f.name || f.props.name;
  return f.props[field];
}

const num = (s: string | undefined) => {
  if (s === undefined || s.trim() === "") return null;
  const v = Number(s.replace(",", "."));
  return Number.isFinite(v) ? v : null;
};

/** whether a feature passes a filter (numbers compared as numbers when both sides are) */
export function passes(f: GisFeature, flt: LayerStyle["filter"]): boolean {
  if (!flt?.field) return true;
  const v = fieldValue(f, flt.field);
  const a = num(v),
    b = num(flt.value);
  const s = (v ?? "").toLowerCase(),
    w = flt.value.toLowerCase();
  switch (flt.op) {
    case "=":
      return a !== null && b !== null ? a === b : s === w;
    case "!=":
      return a !== null && b !== null ? a !== b : s !== w;
    case "contains":
      return s.includes(w);
    case "!contains":
      return !s.includes(w);
    default: {
      if (a === null || b === null) return false;
      if (flt.op === "<") return a < b;
      if (flt.op === ">") return a > b;
      if (flt.op === "<=") return a <= b;
      return a >= b;
    }
  }
}

/** the legend of a colour by an attribute over a layer's features */
export function legendOf(features: Iterable<GisFeature>, by: NonNullable<LayerStyle["by"]>): StyleLegend {
  const L: StyleLegend = { field: by.field, mode: by.mode, classes: [], min: Infinity, max: -Infinity };
  const counts = new Map<string, number>();
  for (const f of features) {
    const v = fieldValue(f, by.field);
    if (v === undefined) continue;
    if (by.mode === "ramp") {
      const x = num(v);
      if (x === null) continue;
      L.min = Math.min(L.min, x);
      L.max = Math.max(L.max, x);
    } else counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  if (by.mode === "classes") {
    // (the most frequent values first; ties by their text, numbers in order)
    const vals = [...counts].sort((p, q) => q[1] - p[1] || p[0].localeCompare(q[0], undefined, { numeric: true }));
    vals.forEach(([value, count], i) => L.classes.push({ value, count, colour: CLASS_COLOURS[i] ?? OTHER }));
  }
  return L;
}

const hex = (c: [number, number, number]) =>
  `#${c
    .map((x) =>
      Math.round(Math.max(0, Math.min(1, x)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** a colour by an attribute for one feature (null: no value — its own colour kept) */
export function colourBy(f: GisFeature, L: StyleLegend): string | null {
  const v = fieldValue(f, L.field);
  if (v === undefined) return null;
  if (L.mode === "classes") return L.classes.find((c) => c.value === v)?.colour ?? OTHER;
  const x = num(v);
  if (x === null || !(L.max >= L.min)) return null;
  return hex(rampAt(L.max > L.min ? (x - L.min) / (L.max - L.min) : 0.5));
}

/** a CSS colour with an opacity (#rgb, #rrggbb, rgb(), rgba()) — the colour unchanged when it cannot be read */
export function withAlpha(c: string, a: number): string {
  const x = c.trim();
  let m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(x);
  if (m) return `rgba(${parseInt(m[1]! + m[1], 16)}, ${parseInt(m[2]! + m[2], 16)}, ${parseInt(m[3]! + m[3], 16)}, ${a})`;
  m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})(?:[0-9a-f]{2})?$/i.exec(x);
  if (m) return `rgba(${parseInt(m[1]!, 16)}, ${parseInt(m[2]!, 16)}, ${parseInt(m[3]!, 16)}, ${a})`;
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(x);
  if (m) return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${a})`;
  return c;
}

/** a feature's style once its layer's is laid over its own */
export function styled(f: GisFeature, s: LayerStyle, L: StyleLegend | null): FeatureStyle {
  const st: FeatureStyle = { ...f.style };
  const by = L ? colourBy(f, L) : null;
  const line = by ?? s.line;
  if (line) st.line = line;
  if (s.lineWidth !== undefined) st.lineWidth = s.lineWidth;
  const fill = by ?? s.fill;
  if (fill || s.fillOpacity !== undefined) st.fill = withAlpha(fill ?? f.style.fill ?? "#ffb000", s.fillOpacity ?? (fill ? 0.6 : 0.6));
  if (s.filled !== undefined) st.filled = s.filled;
  const pc = by ?? s.pointColour;
  if (pc) {
    st.iconColour = pc;
    // (a coloured point drawn as a dot: an icon would hide its colour)
    if (by) st.icon = undefined;
  }
  if (s.pointSize !== undefined) st.pointSize = s.pointSize;
  if (s.label) {
    const v = fieldValue(f, s.label);
    st.label = v ?? "";
  }
  return st;
}

/** a style checked: only its known keys, in range (a project's, TARS's, the API's) */
export function cleanStyle(x: unknown): LayerStyle {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const s: LayerStyle = {};
  const str = (v: unknown, n = 64) => (typeof v === "string" && v.length <= n ? v : undefined);
  const nr = (v: unknown, a: number, b: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : undefined);
  if (str(o.line)) s.line = str(o.line);
  if (nr(o.lineWidth, 0.5, 24) !== undefined) s.lineWidth = nr(o.lineWidth, 0.5, 24);
  if (str(o.fill)) s.fill = str(o.fill);
  if (nr(o.fillOpacity, 0, 1) !== undefined) s.fillOpacity = nr(o.fillOpacity, 0, 1);
  if (typeof o.filled === "boolean") s.filled = o.filled;
  if (str(o.pointColour)) s.pointColour = str(o.pointColour);
  if (nr(o.pointSize, 1, 30) !== undefined) s.pointSize = nr(o.pointSize, 1, 30);
  if (str(o.label, 200)) s.label = str(o.label, 200);
  const by = o.by as Record<string, unknown> | null | undefined;
  if (by && str(by.field, 200) && (by.mode === "classes" || by.mode === "ramp")) s.by = { field: by.field as string, mode: by.mode };
  const fl = o.filter as Record<string, unknown> | null | undefined;
  if (fl && str(fl.field, 200) && FILTER_OPS.includes(fl.op as FilterOp) && typeof fl.value === "string")
    s.filter = { field: fl.field as string, op: fl.op as FilterOp, value: fl.value.slice(0, 200) };
  return s;
}

/** the attributes of a layer's features, the most common first (at most 2 000 features read) */
export function fieldsOf(features: Iterable<GisFeature>): string[] {
  const n = new Map<string, number>();
  let k = 0;
  for (const f of features) {
    if (++k > 2000) break;
    for (const key of Object.keys(f.props)) n.set(key, (n.get(key) ?? 0) + 1);
  }
  return [
    "name",
    ...[...n]
      .sort((a, b) => b[1] - a[1])
      .map(([key]) => key)
      .filter((key) => key !== "name"),
  ];
}

/** a CSS colour as #rrggbb (a colour field's value), undefined when it cannot be read */
export function toHex(c: string | undefined): string | undefined {
  if (!c) return undefined;
  const m = /^rgba\((\d+), (\d+), (\d+), /.exec(withAlpha(c, 1));
  return m ? `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("")}` : undefined;
}
