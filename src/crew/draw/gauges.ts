// The gauges the systems' screens share (moved out of systems.ts as they were): a dial, a bar, a lamp, a card.
import { C, clamp, type Pen, type Rect } from "./kit";

export const ok = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);

export function arc(
  p: Pen,
  cx: number,
  cy: number,
  R: number,
  v: number | null,
  lo: number,
  hi: number,
  bands: [number, number, string][],
  col = C.white,
) {
  const a0 = Math.PI * 0.75,
    a1 = Math.PI * 2.25;
  const at = (x: number) => a0 + ((clamp(x, lo, hi) - lo) / (hi - lo)) * (a1 - a0);
  p.c.beginPath();
  p.c.arc(cx, cy, R, a0, a1);
  p.stroke("#1d3340", R * 0.16);
  for (const [b0, b1, bc] of bands) {
    p.c.beginPath();
    p.c.arc(cx, cy, R, at(b0), at(b1));
    p.stroke(bc, R * 0.16);
  }
  if (ok(v)) {
    p.c.beginPath();
    p.c.arc(cx, cy, R * 0.82, a0, at(v));
    p.glow(col, R * 0.07, 0.2);
    const a = at(v);
    p.seg(cx, cy, cx + Math.cos(a) * R * 0.92, cy + Math.sin(a) * R * 0.92, col, 2.5);
  }
  p.circle(cx, cy, 4);
  p.fill(C.white);
}

export function bar(p: Pen, x: number, y: number, w: number, h: number, f: number | null, col: string, label: string, value: string) {
  p.text(label, x, y - 5, { col: C.dim, size: 10, weight: 600 });
  p.text(value, x + w, y - 5, { col: C.text, size: 10, align: "right", weight: 700 });
  p.round(x, y, w, h, h / 2);
  p.fill("#14242e");
  if (ok(f) && f > 0) {
    p.round(x, y, Math.max(h, w * clamp(f, 0, 1)), h, h / 2);
    p.fill(col);
  }
}

export function lamp(p: Pen, x: number, y: number, w: number, on: boolean, text: string, col = C.green) {
  p.round(x, y, w, 22, 4);
  p.fill(on ? `${col}26` : "#0c161d");
  p.stroke(on ? col : "#22333d", 1.2);
  p.text(text, x + w / 2, y + 15, { col: on ? col : "#4c616c", size: 10, align: "center", weight: 700 });
}

export type Card = { title: string; h: number; draw: (r: Rect) => void };

/** a card of a page: how high it needs to be, how many columns it takes */
export type PageCard = Card & { span?: number };
/** Where a page's cards go in a width — rows of the columns it has, each as high as its highest — and how high they stand in all; higher
 *  (`fill`), its rows share what is left. */
export function flow(w: number, cards: readonly PageCard[], fill = 0): { at: Rect[]; h: number } {
  const gap = 10;
  const cols = w > 1000 ? 4 : w > 640 ? 3 : w > 420 ? 2 : 1;
  const cw = (w - gap * (cols + 1)) / cols;
  const rows: { from: number; to: number; h: number }[] = [];
  const place: { col: number; span: number; row: number }[] = [];
  let col = cols;
  cards.forEach((c, i) => {
    const span = Math.min(c.span ?? 1, cols);
    if (col + span > cols) {
      rows.push({ from: i, to: i, h: 0 });
      col = 0;
    }
    const row = rows.at(-1)!;
    row.to = i;
    row.h = Math.max(row.h, c.h);
    place.push({ col, span, row: rows.length - 1 });
    col += span;
  });
  const need = rows.reduce((a, q) => a + q.h + gap, gap);
  const more = Math.max(0, fill - need) / Math.max(1, rows.length);
  // (a last row not full: its last card takes what is left of it)
  const ends = rows.map((q) => q.to);
  const y: number[] = [];
  let at = gap;
  for (const q of rows) {
    y.push(at);
    at += q.h + more + gap;
  }
  return {
    at: place.map((q, i) => {
      const span = ends.includes(i) ? cols - q.col : q.span;
      return { x: gap + q.col * (cw + gap), y: y[q.row]!, w: span * cw + (span - 1) * gap, h: rows[q.row]!.h + more };
    }),
    h: Math.max(at, fill),
  };
}
/** a page of cards drawn in r */
export function drawPage(p: Pen, r: Rect, cards: readonly PageCard[]) {
  const F = flow(r.w, cards, r.h);
  cards.forEach((c, i) => {
    const a = F.at[i]!;
    const q = { x: r.x + a.x, y: r.y + a.y, w: a.w, h: a.h };
    p.panel(q, c.title, 10);
    p.c.save();
    p.clip(q);
    c.draw({ x: q.x + 12, y: q.y + 28, w: q.w - 24, h: q.h - 38 });
    p.c.restore();
  });
}
/** rows of a name and its figure, down a card */
export function rowsOf(p: Pen, r: Rect, rows: readonly (readonly [string, string, string?] | null | false)[], step = 20) {
  let y = r.y + 10;
  for (const a of rows) {
    if (!a) continue;
    if (y > r.y + r.h + 4) return;
    p.text(a[0], r.x, y, { col: C.dim, size: 11 });
    p.text(a[1], r.x + r.w, y, { col: a[2] ?? C.text, size: 12, align: "right", weight: 700 });
    y += step;
  }
}
