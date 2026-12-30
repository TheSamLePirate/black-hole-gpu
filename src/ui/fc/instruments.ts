// The flight computer's instruments (docs/PLAN-CARTES-AAA.md C8): what an orbit is, drawn — the world, the ellipse in its own plane, its
// lowest and highest points, where the craft and its target are on it, the burns to come —, and the target's phase on a dial against the one
// a transfer wants; each operation's sign. Canvas and SVG alone; the figures are the computer's own (fc/kepler.ts).

import { add, dot, type Elements, len, scale, unit, type V3 } from "../../fc/kepler";
import { FONT, MONO } from "../hudkit";

const TAU = 2 * Math.PI;
const CYAN = "#7fdcff",
  AMBER = "#ffb35c",
  TARGET = "#ff9a6c";

/** A canvas ready to draw at its CSS size: its context, scaled. */
function open(cv: HTMLCanvasElement, w: number, h: number) {
  const k = Math.min(devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) {
    cv.width = Math.round(w * k);
    cv.height = Math.round(h * k);
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
  }
  const c = cv.getContext("2d")!;
  c.setTransform(k, 0, 0, k, 0, 0);
  c.clearRect(0, 0, w, h);
  c.lineCap = c.lineJoin = "round";
  return c;
}

/**
 * How a radius is drawn: true to scale for a wide orbit; for a low one the heights over the ground enlarged — 400 km over the Earth would be a
 * hair on its edge — and said so. `k`: by how much (1: true).
 */
export function radial(R: number, rMax: number, px: number): { at: (r: number) => number; k: number } {
  if (!(rMax < 2.4 * R)) return { at: (r) => (r / rMax) * px, k: 1 };
  const ground = 0.66 * px;
  const span = Math.max(rMax - R, 1);
  const f = (px - ground) / span;
  return { at: (r) => Math.max(0, ground + (r - R) * f), k: f / (ground / R) };
}

export interface OrbitPicture {
  el: Elements;
  r: V3;
  v: V3;
  /** the body's radius [m], its name, its colour */
  R: number;
  name: string;
  target?: { name: string; r: V3; el: Elements } | null;
  /** the orbit an operation previewed makes */
  after?: Elements | null;
  /** the burns to come: where the craft will be */
  burns: V3[];
  /** a height written out */
  km: (m: number) => string;
}

const WORLD: Record<string, [string, string]> = {
  Earth: ["#2d6ea8", "#0d2b49"],
  Terre: ["#2d6ea8", "#0d2b49"],
  Moon: ["#a5a7aa", "#3a3c40"],
  Lune: ["#a5a7aa", "#3a3c40"],
  Mars: ["#c77a4c", "#4d2516"],
};

/** The orbit seen from above its own plane, the craft going round anticlockwise. */
export function drawOrbit(cv: HTMLCanvasElement, w: number, h: number, p: OrbitPicture) {
  const c = open(cv, w, h);
  const { el } = p;
  const cx = w / 2,
    cy = h / 2;
  // (the plane's axes: the first towards the periapsis, at the right)
  const ax = el.P,
    ay = el.Q;
  const semi = el.rp * (1 + el.e);
  // (a point out of the plane — an inclined target's —: laid into it at its own distance, or its orbit would cross the world)
  const flat = (q: V3): [number, number] => {
    const x = dot(q, ax),
      y = dot(q, ay);
    const k = len(q) / (Math.hypot(x, y) || 1);
    return [x * k, y * k];
  };
  const open1 = !(el.e < 1);
  const far = open1 ? Math.max(3 * el.rp, 1.4 * len(p.r)) : el.ra;
  // (the target's orbit within reach: in the picture; far beyond: its direction alone)
  const tNear = !!p.target && p.target.el.e < 1 && p.target.el.ra < 6 * far;
  const af = p.after && p.after.e < 1 && p.after.ra < 8 * far ? p.after : null;
  const rMax = Math.max(far, af ? af.ra : 0, tNear ? p.target!.el.ra : 0, p.R * 1.02);
  const S = radial(p.R, rMax, Math.min(h / 2 - 13, w / 2 - 74));
  const put = (q: [number, number]): [number, number] => {
    const r = Math.hypot(q[0], q[1]) || 1;
    const d = S.at(r);
    return [cx + (q[0] / r) * d, cy - (q[1] / r) * d];
  };
  // (the screen's own marks: a circle every quarter, the periapsis' line across)
  c.strokeStyle = "rgba(127, 190, 225, 0.1)";
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(6, cy);
  c.lineTo(w - 6, cy);
  c.moveTo(cx, 6);
  c.lineTo(cx, h - 6);
  c.stroke();
  // the world
  const rb = S.at(p.R);
  const [lit, dark] = WORLD[p.name] ?? ["#7f97ab", "#26323d"];
  const g = c.createRadialGradient(cx - rb * 0.4, cy - rb * 0.45, rb * 0.1, cx, cy, rb);
  g.addColorStop(0, lit);
  g.addColorStop(1, dark);
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, Math.max(rb, 2), 0, TAU);
  c.fill();
  if (rb > 30) {
    c.fillStyle = "rgba(240, 248, 255, 0.9)";
    c.font = `600 13px ${FONT}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(p.name, cx, cy - (S.k > 1.05 ? 7 : 0));
    if (S.k > 1.05) {
      c.font = `500 10.5px ${FONT}`;
      c.fillStyle = "rgba(220, 234, 246, 0.75)";
      c.fillText(`↕ × ${S.k < 10 ? S.k.toFixed(1) : Math.round(S.k)}`, cx, cy + 9);
    }
  }
  const ring = (pts: V3[], col: string, lw: number, dash: number[]) => {
    c.beginPath();
    pts.forEach((q, i) => {
      const [x, y] = put(flat(q));
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    });
    c.setLineDash(dash);
    c.strokeStyle = col;
    c.lineWidth = lw;
    c.stroke();
    c.setLineDash([]);
  };
  const dot2 = (q: V3, col: string, r: number, s = "", side = 1) => {
    const [x, y] = put(flat(q));
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fillStyle = col;
    c.strokeStyle = "rgba(4, 10, 16, 0.95)";
    c.lineWidth = 3;
    c.stroke();
    c.fill();
    if (s) word(s, x, y, col, side);
  };
  /** a word outside what it names, inside the picture */
  const word = (s: string, x: number, y: number, col: string, side = 1) => {
    c.font = `600 11.5px ${FONT}`;
    const m = c.measureText(s).width;
    const d = Math.hypot(x - cx, y - cy) || 1;
    let tx = x + ((x - cx) / d) * 11 * side;
    const ty = Math.min(h - 8, Math.max(8, y + ((y - cy) / d) * 12 * side));
    c.textAlign = tx >= cx ? "left" : "right";
    if (c.textAlign === "left") tx = Math.min(tx, w - m - 3);
    else tx = Math.max(tx, m + 3);
    c.textBaseline = "middle";
    c.strokeStyle = "rgba(4, 10, 16, 0.92)";
    c.lineWidth = 3.5;
    c.strokeText(s, tx, ty);
    c.fillStyle = col;
    c.fillText(s, tx, ty);
  };
  if (tNear) ring(turn(p.target!.el), "rgba(255, 154, 108, 0.55)", 1.3, [4, 4]);
  const nu0 = open1
    ? Math.min(Math.acos(Math.max(-1, -1 / el.e)) - 0.05, Math.acos(Math.max(-1, Math.min(1, (semi / far - 1) / el.e))))
    : Math.PI;
  const own: V3[] = [];
  for (let i = 0; i <= 120; i++) {
    const nu = -nu0 + (2 * nu0 * i) / 120;
    const r = semi / (1 + el.e * Math.cos(nu));
    own.push(add(scale(ax, r * Math.cos(nu)), ay, r * Math.sin(nu)));
  }
  if (af) {
    ring(turn(af), "rgba(200, 150, 255, 0.2)", 6, []);
    ring(turn(af), "#c896ff", 2, [6, 4]);
  }
  ring(own, "rgba(127, 220, 255, 0.22)", 6, []);
  ring(own, CYAN, 2, []);
  // its lowest and highest points
  if (el.e > 2e-4) {
    dot2(scale(ax, el.rp), "#dff5ff", 3.2, `Pe ${p.km(el.rp - p.R)}`);
    if (!open1) dot2(scale(ax, -el.ra), "#dff5ff", 3.2, `Ap ${p.km(el.ra - p.R)}`);
  }
  p.burns.forEach((q, i) => {
    const [x, y] = put(flat(q));
    c.save();
    c.translate(x, y);
    c.rotate(Math.PI / 4);
    c.fillStyle = AMBER;
    c.strokeStyle = "rgba(4, 10, 16, 0.95)";
    c.lineWidth = 2.5;
    c.strokeRect(-4, -4, 8, 8);
    c.fillRect(-4, -4, 8, 8);
    c.restore();
    word(String(i + 1), x, y, AMBER, -1);
  });
  if (p.target) {
    if (tNear) dot2(p.target.r, TARGET, 4, p.target.name);
    else {
      const [a, b] = flat(p.target.r);
      const l = Math.hypot(a, b) || 1;
      const e = Math.min(w, h) / 2 - 10;
      const x = cx + (a / l) * e,
        y = cy - (b / l) * e;
      c.beginPath();
      c.moveTo(cx + (a / l) * (e - 9), cy - (b / l) * (e - 9));
      c.lineTo(x, y);
      c.strokeStyle = TARGET;
      c.lineWidth = 2.5;
      c.stroke();
      word(p.target.name, x, y, TARGET);
    }
  }
  // the craft: a dart along its way
  const [x, y] = put(flat(p.r));
  const [x1, y1] = put(flat(add(p.r, unit(p.v), len(p.r) * 0.02)));
  c.save();
  c.translate(x, y);
  c.rotate(Math.atan2(y1 - y, x1 - x));
  c.beginPath();
  c.moveTo(9, 0);
  c.lineTo(-6, 5.5);
  c.lineTo(-3, 0);
  c.lineTo(-6, -5.5);
  c.closePath();
  c.strokeStyle = "rgba(4, 10, 16, 0.95)";
  c.lineWidth = 3.5;
  c.stroke();
  c.fillStyle = "#ffffff";
  c.fill();
  c.restore();
}
/** A closed orbit's points, a turn. */
function turn(el: Elements): V3[] {
  return Array.from({ length: 97 }, (_, i) => {
    const nu = (TAU * i) / 96;
    const r = (el.rp * (1 + el.e)) / (1 + el.e * Math.cos(nu));
    return add(scale(el.P, r * Math.cos(nu)), el.Q, r * Math.sin(nu));
  });
}

/**
 * A precessing orbit's points: from its apsides and its advance a turn, `turns` radial periods back from the true anomaly it is at — a rosette,
 * where Kepler's would close (the shape between the apsides is an ellipse's; the geodesic is the map's to draw).
 */
export function rosette(rp: number, ra: number, advance: number, nu: number, turns: number, n = 220): [number, number][] {
  const e = (ra - rp) / Math.max(ra + rp, 1e-12),
    p = rp * (1 + e);
  const k = 1 + advance / TAU;
  return Array.from({ length: n + 1 }, (_, i) => {
    const v = nu - turns * TAU * (1 - i / n);
    const r = p / (1 + e * Math.cos(v));
    return [r * Math.cos(v * k), r * Math.sin(v * k)];
  });
}

export interface KerrPicture {
  /** [M]: the apsides, where it is, the horizon, the last stable orbit */
  rp: number;
  ra: number;
  r: number;
  horizon: number;
  isco: number;
  /** the periapsis's advance a turn [rad]; the craft falls towards its periapsis */
  advance: number;
  inbound: boolean;
  fate: "bound" | "escape" | "horizon";
}

/** An orbit about Gargantua, from over its plane: the horizon, the last stable orbit, the turns behind it. */
export function drawKerr(cv: HTMLCanvasElement, w: number, h: number, p: KerrPicture) {
  const c = open(cv, w, h);
  const cx = w / 2,
    cy = h / 2;
  const far = p.fate === "bound" ? p.ra : Math.max(p.r, 3 * p.rp);
  const S = (Math.min(h / 2 - 13, w / 2 - 60) || 1) / Math.max(far, p.isco * 1.15);
  const circle = (r: number, col: string, lw: number, dash: number[] = []) => {
    c.beginPath();
    c.arc(cx, cy, r * S, 0, TAU);
    c.setLineDash(dash);
    c.strokeStyle = col;
    c.lineWidth = lw;
    c.stroke();
    c.setLineDash([]);
  };
  // the disk's glow, the hole
  const g = c.createRadialGradient(cx, cy, p.horizon * S, cx, cy, Math.max(p.isco * S * 1.6, p.horizon * S + 12));
  g.addColorStop(0, "rgba(255, 190, 110, 0.75)");
  g.addColorStop(0.35, "rgba(255, 140, 60, 0.28)");
  g.addColorStop(1, "rgba(255, 140, 60, 0)");
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, Math.max(p.isco * S * 1.6, p.horizon * S + 12), 0, TAU);
  c.fill();
  c.fillStyle = "#000000";
  c.beginPath();
  c.arc(cx, cy, Math.max(p.horizon * S, 3), 0, TAU);
  c.fill();
  circle(p.isco, "rgba(255, 110, 80, 0.75)", 1.3, [3, 4]);
  const e = (p.ra - p.rp) / Math.max(p.ra + p.rp, 1e-9);
  const bound = p.fate === "bound" && Number.isFinite(p.ra);
  const cosNu = e > 1e-4 && bound ? Math.min(1, Math.max(-1, ((p.rp * (1 + e)) / p.r - 1) / e)) : 1;
  const nu = Math.acos(cosNu) * (p.inbound ? -1 : 1);
  const P: [number, number][] = bound ? rosette(p.rp, p.ra, p.advance, nu, e > 1e-3 ? 3 : 1) : [[p.r, 0]];
  const put = ([x, y]: [number, number]): [number, number] => [cx + x * S, cy - y * S];
  // (the turns behind: fading)
  for (let i = 1; i < P.length; i++) {
    const [x0, y0] = put(P[i - 1]!),
      [x1, y1] = put(P[i]!);
    c.globalAlpha = 0.12 + 0.88 * (i / P.length) ** 2;
    c.strokeStyle = CYAN;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
  }
  c.globalAlpha = 1;
  const [x, y] = put(P.at(-1)!);
  const q = P.length > 1 ? put(P.at(-2)!) : [x, y + 1];
  c.save();
  c.translate(x, y);
  c.rotate(Math.atan2(y - q[1]!, x - q[0]!));
  c.beginPath();
  c.moveTo(9, 0);
  c.lineTo(-6, 5.5);
  c.lineTo(-3, 0);
  c.lineTo(-6, -5.5);
  c.closePath();
  c.strokeStyle = "rgba(4, 10, 16, 0.95)";
  c.lineWidth = 3.5;
  c.stroke();
  c.fillStyle = "#ffffff";
  c.fill();
  c.restore();
}

/** The time left to what comes next, as an arc that closes. */
export function drawClock(cv: HTMLCanvasElement, size: number, left: number, span: number, burn: boolean) {
  const c = open(cv, size, size);
  const m = size / 2,
    r = m - 5;
  c.lineWidth = 5;
  c.strokeStyle = "rgba(140, 190, 225, 0.2)";
  c.beginPath();
  c.arc(m, m, r, 0, TAU);
  c.stroke();
  const f = Math.min(1, Math.max(0, 1 - left / Math.max(span, 1e-9)));
  c.strokeStyle = burn ? AMBER : CYAN;
  c.beginPath();
  c.arc(m, m, r, -Math.PI / 2, -Math.PI / 2 + Math.max(0.02, f) * TAU);
  c.stroke();
  c.fillStyle = c.strokeStyle;
  c.save();
  c.translate(m, m);
  if (burn) c.rotate(Math.PI / 4);
  c.beginPath();
  if (burn) c.rect(-5, -5, 10, 10);
  else c.arc(0, 0, 4.5, 0, TAU);
  c.fill();
  c.restore();
}

/** The target's phase ahead of the craft, on a dial; the arc a transfer wants, lit when it is there. */
export function drawPhase(cv: HTMLCanvasElement, size: number, phase: number, want: number, col = TARGET) {
  const c = open(cv, size, size);
  const m = size / 2,
    r = m - 7;
  c.strokeStyle = "rgba(140, 190, 225, 0.25)";
  c.lineWidth = 5;
  c.beginPath();
  c.arc(m, m, r, 0, TAU);
  c.stroke();
  const at = (a: number, d: number): [number, number] => [m + Math.sin(a) * d, m - Math.cos(a) * d];
  const off = Math.abs(Math.atan2(Math.sin(phase - want), Math.cos(phase - want)));
  if (Number.isFinite(want)) {
    c.strokeStyle = off < 0.06 ? "#78ffaa" : AMBER;
    c.lineWidth = 5;
    c.beginPath();
    // (clockwise from the top, as the angle is counted)
    c.arc(m, m, r, want - Math.PI / 2 - 0.12, want - Math.PI / 2 + 0.12);
    c.stroke();
  }
  const [x, y] = at(phase, r);
  c.beginPath();
  c.moveTo(m, m);
  c.lineTo(x, y);
  c.strokeStyle = "rgba(255, 154, 108, 0.45)";
  c.lineWidth = 1.5;
  c.stroke();
  c.beginPath();
  c.arc(x, y, 4.5, 0, TAU);
  c.fillStyle = col;
  c.fill();
  const [tx, ty] = at(0, r);
  c.beginPath();
  c.arc(tx, ty, 3.5, 0, TAU);
  c.fillStyle = "#ffffff";
  c.fill();
  c.font = `600 13px ${MONO}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "#eef6ff";
  const deg = (((phase * 180) / Math.PI) % 360) + (phase < 0 ? 360 : 0);
  c.fillText(Number.isFinite(phase) ? `${Math.round(deg)}°` : "—", m, m + 1);
}

/** Each operation's sign: the orbit before (thin) and after (bright), its burn (a dot). */
const G = (body: string) => `<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="3" class="b"/>${body}</svg>`;
export const GLYPH = {
  launch: G('<path d="M14 11c0-5 4-7 9-7" class="a"/><path d="M20 1.5L23.5 4 20 6.7" class="a"/>'),
  circ: G('<ellipse cx="16" cy="14" rx="11" ry="7"/><circle cx="14" cy="14" r="9.5" class="a"/><circle cx="4.5" cy="14" r="2" class="n"/>'),
  ap: G(
    '<circle cx="14" cy="14" r="7"/><ellipse cx="10.5" cy="14" rx="10" ry="8" class="a"/><path d="M.8 10v8" class="a"/><circle cx="21" cy="14" r="2" class="n"/>',
  ),
  pe: G(
    '<circle cx="14" cy="14" r="10.5"/><ellipse cx="11" cy="14" rx="7.5" ry="7.6" class="a"/><circle cx="3.5" cy="14" r="2" class="n"/>',
  ),
  hohmann: G(
    '<circle cx="14" cy="14" r="6"/><circle cx="14" cy="14" r="11.5"/><path d="M20 14a8.7 8.7 0 0 0-17.5 0" class="a"/><circle cx="20" cy="14" r="2" class="n"/><circle cx="2.5" cy="14" r="2" class="n"/>',
  ),
  inc: G(
    '<ellipse cx="14" cy="14" rx="11.5" ry="3.6"/><ellipse cx="14" cy="14" rx="11.5" ry="3.6" transform="rotate(-32 14 14)" class="a"/><circle cx="3.8" cy="17" r="2" class="n"/>',
  ),
  res: G('<circle cx="14" cy="14" r="7"/><ellipse cx="11" cy="14" rx="10.5" ry="8.5" class="a"/><path d="M22 4l3 2.5L22 9" class="a"/>'),
  target: G(
    '<circle cx="14" cy="14" r="9.5"/><circle cx="21" cy="7.5" r="2.6" class="n"/><path d="M5 17a9.6 9.6 0 0 1 12.5-12" class="a"/>',
  ),
  hold: G('<circle cx="14" cy="14" r="8.5" class="a"/><path d="M14 1.5v5M14 21.5v5M1.5 14h5M21.5 14h5" class="a"/>'),
  land: G('<path d="M4 4c7 0 9 3 9.6 6.6" class="a"/><path d="M10.5 8.5l3.2 3 2.4-3.8" class="a"/><path d="M3 24h22"/>'),
  mission: G('<path d="M5 22C8 8 16 6 23 6" class="a"/><circle cx="23" cy="6" r="2.6" class="n"/><circle cx="5" cy="22" r="2"/>'),
};
export type Glyph = keyof typeof GLYPH;
