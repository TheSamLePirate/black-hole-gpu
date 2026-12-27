// What the H145's displays are drawn with (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): the Helionix's colours, its texts, its tapes, its dials.

import type { Ctx } from "../../a320/du/set";

/** a tall display's picture (its canvas is 1024²: the left of it) */
export const W = 756;
export const H = 1024;
export const C = {
  ...{ white: "#f2f4f5", grey: "#8c949a", dim: "#4a5157", line: "#2b3136", green: "#2fe25b", cyan: "#3fd2ff", magenta: "#ff5bff" },
  ...{ amber: "#ffb52a", red: "#ff3b30", yellow: "#ffe83b", sky: "#1f6fd0", ground: "#7a4a1e", box: "#05080a" },
} as const;
const FONT = '"Helvetica Neue", Arial, "Liberation Sans", sans-serif';
export const D = Math.PI / 180;

export function text(
  x: Ctx,
  s: string,
  px: number,
  py: number,
  size: number,
  col: string = C.white,
  align: CanvasTextAlign = "center",
  bold = true,
) {
  x.font = `${bold ? "600" : "400"} ${size}px ${FONT}`;
  x.fillStyle = col;
  x.textAlign = align;
  x.textBaseline = "middle";
  x.fillText(s, px, py);
}
export function line(x: Ctx, col: string, width: number, ...p: number[]) {
  x.strokeStyle = col;
  x.lineWidth = width;
  x.beginPath();
  x.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) x.lineTo(p[i]!, p[i + 1]!);
  x.stroke();
}
export function poly(x: Ctx, fill: string | null, stroke: string | null, ...p: number[]) {
  x.beginPath();
  x.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) x.lineTo(p[i]!, p[i + 1]!);
  x.closePath();
  if (fill) {
    x.fillStyle = fill;
    x.fill();
  }
  if (stroke) {
    x.strokeStyle = stroke;
    x.stroke();
  }
}
export function box(x: Ctx, px: number, py: number, w: number, h: number, fill: string | null, stroke: string | null = null, width = 2) {
  if (fill) {
    x.fillStyle = fill;
    x.fillRect(px, py, w, h);
  }
  if (stroke) {
    x.strokeStyle = stroke;
    x.lineWidth = width;
    x.strokeRect(px, py, w, h);
  }
}
export function clipped(x: Ctx, px: number, py: number, w: number, h: number, draw: () => void) {
  x.save();
  x.beginPath();
  x.rect(px, py, w, h);
  x.clip();
  draw();
  x.restore();
}

/** A tape: its value's box in its middle, its marks each `step` (a number each `every`), `k` pixels a unit. */
export function tape(
  x: Ctx,
  o: {
    x: number;
    y: number;
    w: number;
    h: number;
    v: number;
    step: number;
    every: number;
    k: number;
    right?: boolean;
    say?(n: number): string;
  },
  over: (at: (v: number) => number) => void = () => {},
) {
  const mid = o.y + o.h / 2;
  const at = (v: number) => mid - (v - o.v) * o.k;
  clipped(x, o.x, o.y, o.w, o.h, () => {
    box(x, o.x, o.y, o.w, o.h, "rgba(6, 10, 14, 0.62)");
    const lo = Math.floor((o.v - o.h / 2 / o.k) / o.step) * o.step;
    for (let v = lo; at(v) > o.y - 20; v += o.step) {
      const n = Math.round(v / o.step);
      const big = n % Math.round(o.every / o.step) === 0;
      const l = big ? 16 : 9;
      const e = o.right ? o.x : o.x + o.w;
      line(x, C.white, big ? 2.5 : 1.6, e, at(v), o.right ? e + l : e - l, at(v));
      if (big) text(x, o.say?.(v) ?? String(Math.round(v)), o.right ? e + 22 : e - 22, at(v), 21, C.white, o.right ? "left" : "right");
    }
    over(at);
  });
}
/** a value in its window, the tape's index beside it */
export function window(x: Ctx, px: number, py: number, w: number, h: number, s: string, size = 30, col: string = C.white) {
  box(x, px, py - h / 2, w, h, C.box, C.white, 2);
  text(x, s, px + w / 2, py + 1, size, col);
}

/** A dial round (cx, cy): its arc's ends [°, 0 up, clockwise], coloured bands [from, to, colour], its needle at `v` (all 0 … 1). */
export function dial(
  x: Ctx,
  o: {
    cx: number;
    cy: number;
    r: number;
    a0: number;
    a1: number;
    v: number;
    bands?: [number, number, string][];
    col?: string;
    width?: number;
  },
) {
  const a = (k: number) => (o.a0 + (o.a1 - o.a0) * k - 90) * D;
  x.lineWidth = o.width ?? 3;
  x.strokeStyle = C.white;
  x.beginPath();
  x.arc(o.cx, o.cy, o.r, a(0), a(1), o.a1 < o.a0);
  x.stroke();
  for (const [p, q, col] of o.bands ?? []) {
    x.strokeStyle = col;
    x.lineWidth = 8;
    x.beginPath();
    x.arc(o.cx, o.cy, o.r + 5, a(p), a(q), o.a1 < o.a0);
    x.stroke();
  }
  const v = Math.min(Math.max(o.v, 0), 1);
  const [s, c] = [Math.sin(a(v)), Math.cos(a(v))];
  line(x, o.col ?? C.white, 5, o.cx + c * o.r * 0.2, o.cy + s * o.r * 0.2, o.cx + c * (o.r - 4), o.cy + s * (o.r - 4));
}
/** an upright bar: how full, its bands */
export function bar(x: Ctx, px: number, py: number, w: number, h: number, v: number, col: string, marks: [number, string][] = []) {
  box(x, px, py, w, h, "#0c1114", C.grey, 1.5);
  const k = Math.min(Math.max(v, 0), 1);
  box(x, px + 2, py + h - (h - 4) * k - 2, w - 4, (h - 4) * k, col);
  for (const [m, c] of marks) line(x, c, 3, px - 6, py + h * (1 - m), px + w + 6, py + h * (1 - m));
}
export const deg3 = (v: number) => String(((Math.round(v) % 360) + 360) % 360 || 360).padStart(3, "0");
export const rel = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
