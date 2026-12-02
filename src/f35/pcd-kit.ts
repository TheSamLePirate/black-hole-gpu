// The PCD's common language (docs/PLAN-GUERRE-AAA.md W14a — Sam, 2 Dec 2026: « interface PRO, cohérente, high tech »): one set of tones,
// faces and widgets every page of the F-35's panoramic display draws with — a page's head (its name, its state in a filled chip, its data
// on the right, a hairline under, its ticks), chips by gravity, labelled fields, tables with touchable rows, bars with their marks, frames
// with corner brackets. Pure drawing on a 2D context; nothing read from the flight.

type G = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export const FONT = `"Eurostile", "DIN Alternate", "Arial Narrow", sans-serif`;

/** The tones, by meaning: nominal (green), information and what the pilot set (cyan), caution (amber), warning (red), data (white), idle
 *  (grey), the team (magenta: another player). */
export const TONE = {
  ok: "#4dff7a",
  info: "#5fe7ff",
  caution: "#ffb03a",
  warning: "#ff4a3a",
  data: "#e8f2f4",
  idle: "#7d8b90",
  dim: "#24343a",
  frame: "#33454c",
  team: "#ff5cf4",
} as const;
export type Tone = keyof typeof TONE;

/** The faces: a page's title, a state, a big figure, a value, a label, a table's cells. */
export const SIZE = { title: 28, state: 22, big: 34, value: 20, label: 14, cell: 16 } as const;

export function text(g: G, s: string, x: number, y: number, colour: string, size: number, align: CanvasTextAlign = "left", bold = false) {
  g.font = `${bold ? "700 " : "500 "}${size}px ${FONT}`;
  g.fillStyle = colour;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillText(s, x, y);
}

/** A text's width at a size [px]. */
export function width(g: G, s: string, size: number, bold = true): number {
  g.font = `${bold ? "700 " : "500 "}${size}px ${FONT}`;
  return g.measureText(s).width;
}

/** A chip: a state in its tone — filled (an alert, a mode engaged) or outlined. Its right edge [px]. */
export function chip(g: G, s: string, x: number, y: number, tone: Tone, filled = true, size: number = SIZE.state): number {
  const w = Math.max(width(g, s, size) + 16, 40),
    h = size + 10;
  if (filled) {
    g.fillStyle = TONE[tone];
    g.fillRect(x, y - h / 2, w, h);
  } else {
    g.strokeStyle = TONE[tone];
    g.lineWidth = 2;
    g.strokeRect(x + 1, y - h / 2 + 1, w - 2, h - 2);
  }
  text(g, s, x + w / 2, y + 1, filled ? "#000" : TONE[tone], size, "center", true);
  return x + w;
}

/** A page's head: its name (cyan), its state chips after it, its data on the right (white), a hairline under with ticks. The y under it. */
export function head(
  g: G,
  r: { x: number; y: number; w: number },
  title: string,
  states: { text: string; tone: Tone; filled?: boolean }[] = [],
  right = "",
  rightTone: Tone = "data",
): number {
  const y = r.y + 24;
  text(g, title, r.x + 18, y, TONE.info, SIZE.title, "left", true);
  let x = r.x + 30 + width(g, title, SIZE.title);
  for (const S of states) x = chip(g, S.text, x, y, S.tone, S.filled ?? true) + 8;
  if (right) text(g, right, r.x + r.w - 18, y, TONE[rightTone], SIZE.value, "right", true);
  // (the hairline, its ticks every 40 px — the display's grain)
  const yl = r.y + 44;
  g.strokeStyle = TONE.frame;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(r.x + 12, yl);
  g.lineTo(r.x + r.w - 12, yl);
  for (let t = r.x + 12; t <= r.x + r.w - 12; t += 40) {
    g.moveTo(t, yl);
    g.lineTo(t, yl + 4);
  }
  g.stroke();
  return yl + 8;
}

/** A labelled field: its label small and grey above, its value below in its tone. */
export function field(
  g: G,
  label: string,
  value: string,
  x: number,
  y: number,
  tone: Tone = "data",
  size: number = SIZE.value,
  align: CanvasTextAlign = "left",
) {
  text(g, label, x, y, TONE.idle, SIZE.label, align, true);
  text(g, value, x, y + size * 0.5 + 12, TONE[tone], size, align, true);
}

/** A frame with corner brackets (the display's sub-areas: a scope, a picture, a block). */
export function frame(g: G, x: number, y: number, w: number, h: number, colour: string = TONE.frame, k = 14) {
  g.strokeStyle = colour;
  g.lineWidth = 2;
  g.beginPath();
  for (const [cx, cy, sx, sy] of [
    [x, y, 1, 1],
    [x + w, y, -1, 1],
    [x, y + h, 1, -1],
    [x + w, y + h, -1, -1],
  ] as const) {
    g.moveTo(cx + sx * k, cy);
    g.lineTo(cx, cy);
    g.lineTo(cx, cy + sy * k);
  }
  g.stroke();
  g.strokeStyle = TONE.dim;
  g.lineWidth = 1;
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

/** A bar: its share filled in its tone, its marks (shares where a tick stands), its label on the left, its value on the right. */
export function bar(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  frac: number,
  tone: Tone,
  marks: number[] = [],
  label = "",
  value = "",
) {
  const lw = label ? 70 : 0,
    vw = value ? 70 : 0;
  const bx = x + lw,
    bw = w - lw - vw;
  if (label) text(g, label, x, y + h / 2, TONE.idle, SIZE.label, "left", true);
  g.strokeStyle = TONE.frame;
  g.lineWidth = 1.5;
  g.strokeRect(bx, y, bw, h);
  g.fillStyle = TONE[tone];
  g.fillRect(bx + 2, y + 2, Math.max(0, Math.min(1, frac)) * (bw - 4), h - 4);
  g.strokeStyle = TONE.data;
  g.beginPath();
  for (const m of marks) {
    g.moveTo(bx + m * bw, y - 3);
    g.lineTo(bx + m * bw, y + h + 3);
  }
  g.stroke();
  if (value) text(g, value, x + w, y + h / 2, TONE[tone], SIZE.cell, "right", true);
}

/** A table's column: its head, its share of the width, its alignment. */
export interface Col {
  head: string;
  w: number;
  align?: CanvasTextAlign;
}
/** A table's cell: its text, its tone, bold. */
export type Cell = string | { t: string; tone?: Tone; bold?: boolean; colour?: string };

/**
 * A table: its heads grey, its rows (every other one faintly lit; the one `selected` framed in cyan); each row's rectangle given back for
 * its touch. Draws as many rows as fit in `maxH`.
 */
export function table(
  g: G,
  x: number,
  y: number,
  w: number,
  cols: Col[],
  rows: Cell[][],
  opts: { rowH?: number; maxH?: number; selected?: number } = {},
): { x: number; y: number; w: number; h: number }[] {
  const rh = opts.rowH ?? 30;
  const xs: number[] = [];
  let cx = x;
  for (const c of cols) {
    xs.push(cx);
    cx += c.w * w;
  }
  const at = (i: number) => {
    const c = cols[i]!;
    return c.align === "right" ? xs[i]! + c.w * w - 6 : c.align === "center" ? xs[i]! + (c.w * w) / 2 : xs[i]! + 6;
  };
  cols.forEach((c, i) => text(g, c.head, at(i), y + 10, TONE.idle, SIZE.label, c.align ?? "left", true));
  g.strokeStyle = TONE.frame;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x, y + 22);
  g.lineTo(x + w, y + 22);
  g.stroke();
  const out: { x: number; y: number; w: number; h: number }[] = [];
  const n = Math.max(0, Math.min(rows.length, Math.floor(((opts.maxH ?? 1e9) - 26) / rh)));
  for (let k = 0; k < n; k++) {
    const ry = y + 26 + k * rh;
    if (k % 2) {
      g.fillStyle = "rgba(95, 231, 255, 0.05)";
      g.fillRect(x, ry, w, rh);
    }
    if (opts.selected === k) {
      g.strokeStyle = TONE.info;
      g.lineWidth = 2;
      g.strokeRect(x + 1, ry + 1, w - 2, rh - 2);
    }
    rows[k]!.forEach((cell, i) => {
      const c = typeof cell === "string" ? { t: cell } : cell;
      text(g, c.t, at(i), ry + rh / 2, c.colour ?? TONE[c.tone ?? "data"], SIZE.cell, cols[i]!.align ?? "left", c.bold ?? false);
    });
    out.push({ x, y: ry, w, h: rh });
  }
  if (rows.length > n && n > 0) text(g, `+${rows.length - n}`, x + w - 6, y + 26 + n * rh + 8, TONE.idle, SIZE.label, "right", true);
  return out;
}

/** An arrow from (x, y) along a screen bearing [rad, 0 up, clockwise], `len` long: the way to turn to. */
export function arrow(g: G, x: number, y: number, brg: number, len: number, colour: string, w = 4) {
  const ex = x + Math.sin(brg) * len,
    ey = y - Math.cos(brg) * len;
  g.strokeStyle = colour;
  g.fillStyle = colour;
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(ex, ey);
  g.stroke();
  const a = 0.45,
    k = 16;
  g.beginPath();
  g.moveTo(ex, ey);
  g.lineTo(ex - Math.sin(brg - a) * k, ey + Math.cos(brg - a) * k);
  g.lineTo(ex - Math.sin(brg + a) * k, ey + Math.cos(brg + a) * k);
  g.closePath();
  g.fill();
}
