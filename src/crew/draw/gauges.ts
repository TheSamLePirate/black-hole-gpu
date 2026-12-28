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
