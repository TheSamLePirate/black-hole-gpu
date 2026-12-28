// The pilot's autopilot as the pilot sees it (docs/PLAN-CREW-TOUS-APPAREILS.md L3; net/instruments-guide.ts the block): its phase, what comes
// next, its figures, its graph — the best way, the corridor about it, what was flown, where it is now —, the same for every craft that has
// one: a climb, an entry, a glide, a burn, a docking. Pure: the snapshot in, the canvas out.
import type { InstrumentGuide } from "../../net/instruments-guide";
import { L, Lp } from "../lang";
import { C, clamp, dur, fmt, type Pen, type Point, type Rect } from "./kit";
import type { Scene } from "./scene";

/** round marks for an axis: about `n` of them */
export function ticks(lo: number, hi: number, n = 5): number[] {
  const span = hi - lo;
  if (!(span > 0) || !Number.isFinite(span)) return [];
  const raw = span / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let x = Math.ceil(lo / step) * step; x <= hi + step * 1e-6 && out.length < 12; x += step)
    out.push(Math.abs(x) < step * 1e-6 ? 0 : x);
  return out;
}
type Axis = NonNullable<InstrumentGuide["graph"]>["x"];
/** a figure of an axis in the console's units */
const say = (sc: Scene, a: Axis, x: number): string => {
  switch (a.unit) {
    case "s":
      return Math.abs(x) >= 3600
        ? dur(x)
        : `${x < 0 ? "−" : ""}${Math.floor(Math.abs(x) / 60)}:${String(Math.round(Math.abs(x)) % 60).padStart(2, "0")}`;
    case "m":
      return sc.u.fAlt(x);
    case "km":
      return sc.u.fDist(x * 1000, Math.abs(x) < 10 && x % 1 ? 1 : 0);
    case "m/s":
      return sc.u.fSpd(x);
    case "km/s":
      return `${fmt(x, 1)} km/s`;
    case "°":
      return `${fmt(x, x % 1 ? 1 : 0)}°`;
    default:
      return `${fmt(x, x % 1 ? 1 : 0)}${a.unit === "g" ? " g" : ""}`;
  }
};

export function drawGraph(p: Pen, r: Rect, sc: Scene, G: NonNullable<InstrumentGuide["graph"]>) {
  p.text(Lp(G.title).toUpperCase(), r.x, r.y + 12, { col: C.dim, size: 11, weight: 600 });
  const word = {
    on: L("DANS LE COULOIR", "IN THE CORRIDOR"),
    off: L("HORS DU COULOIR", "OUT OF THE CORRIDOR"),
    wait: L("PAS ENCORE", "NOT YET"),
  };
  const hue = { on: C.green, off: C.amber, wait: C.dim }[G.state];
  p.text(word[G.state], r.x + r.w, r.y + 12, { col: hue, size: 11, weight: 700, align: "right" });
  const q: Rect = { x: r.x + 62, y: r.y + 26, w: Math.max(40, r.w - 74), h: Math.max(40, r.h - 62) };
  const X = (x: number) => q.x + ((x - G.x.min) / (G.x.max - G.x.min || 1)) * q.w;
  const Y = (y: number) => q.y + q.h - ((y - G.y.min) / (G.y.max - G.y.min || 1)) * q.h;
  for (const x of ticks(G.x.min, G.x.max, Math.max(2, Math.floor(q.w / 110)))) {
    p.seg(X(x), q.y, X(x), q.y + q.h, C.grid);
    p.text(say(sc, G.x, x), X(x), q.y + q.h + 14, { col: C.dim, size: 10, align: "center" });
  }
  for (const y of ticks(G.y.min, G.y.max, Math.max(2, Math.floor(q.h / 46)))) {
    p.seg(q.x, Y(y), q.x + q.w, Y(y), C.grid);
    p.text(say(sc, G.y, y), q.x - 6, Y(y) + 3, { col: C.dim, size: 10, align: "right" });
  }
  p.text(Lp(G.x.label), q.x + q.w, q.y + q.h + 28, { col: C.dim, size: 10, align: "right" });
  p.text(Lp(G.y.label), q.x + 6, q.y + 12, { col: C.dim, size: 10 });
  const at = (l: number[][]): Point[] => l.filter((a) => a.length > 1).map((a) => [X(a[0]!), Y(a[1]!)]);
  p.c.save();
  p.c.beginPath();
  p.c.rect(q.x, q.y, q.w, q.h);
  p.c.clip();
  if (G.lo.length > 1 && G.hi.length > 1) {
    p.path([...at(G.lo), ...at(G.hi).reverse()]);
    p.c.closePath();
    p.fill(`${C.green}1c`);
    for (const e of [G.lo, G.hi]) {
      p.path(at(e));
      p.stroke(`${C.green}66`, 1);
    }
  }
  for (const m of G.levels) {
    p.seg(q.x, Y(m.at), q.x + q.w, Y(m.at), C.cyan, 1, [5, 4]);
    p.text(Lp(m.label), q.x + q.w - 4, Y(m.at) - 4, { col: C.cyan, size: 10, align: "right" });
  }
  for (const m of G.marks) {
    p.seg(X(m.at), q.y, X(m.at), q.y + q.h, C.amber, 1, [3, 4]);
    p.text(Lp(m.label), X(m.at) + 4, q.y + q.h - 6, { col: C.amber, size: 10 });
  }
  if (G.ideal.length > 1) {
    p.path(at(G.ideal));
    p.stroke(C.magenta, 1.6, [7, 5]);
  }
  if (G.flown.length > 1) {
    p.path(at(G.flown));
    p.glow(C.white, 2);
  }
  p.c.restore();
  if (G.now.length > 1) {
    const [x, y] = [clamp(X(G.now[0]!), q.x, q.x + q.w), clamp(Y(G.now[1]!), q.y, q.y + q.h)];
    p.circle(x, y, 6);
    p.fill(hue);
    p.stroke("#000", 1.5);
  }
}

/** its card: what it does, what comes next, its figures; its graph beside (a tablet) or under (a phone) */
export function drawGuide(p: Pen, r: Rect, sc: Scene) {
  const G = sc.snap?.guide;
  if (!G) {
    p.text(L("AUCUN PILOTE AUTOMATIQUE EN COURS", "NO AUTOPILOT AT WORK"), r.x + r.w / 2, r.y + r.h / 2 - 8, {
      ...{ col: C.dim, size: 13, align: "center", weight: 700 },
    });
    p.text(
      L("Engagez-en un : ses chiffres et sa trajectoire s’affichent ici.", "Engage one: its figures and its path show here."),
      r.x + r.w / 2,
      r.y + r.h / 2 + 14,
      {
        ...{ col: C.dim, size: 12, align: "center" },
      },
    );
    return;
  }
  const wide = r.w > 640;
  const side = wide ? Math.min(340, r.w * 0.4) : r.w - 28;
  let y = r.y + 26;
  const x = r.x + 14;
  p.text(fit(p, Lp(G.title).toUpperCase(), side, 14, 800), x, y, { col: C.cyan, size: 14, weight: 800 });
  y += 8;
  for (const l of lines(p, Lp(G.phase), side, 13).slice(0, 2)) p.text(l, x, (y += 17), { col: C.white, size: 13, weight: 700 });
  if (G.bar !== null) {
    y += 10;
    p.round(x, y, side, 6, 3);
    p.fill("#14242e");
    if (G.bar > 0) {
      p.round(x, y, Math.max(6, side * G.bar), 6, 3);
      p.fill(C.cyan);
    }
    y += 6;
  }
  for (const l of lines(p, Lp(G.next), side, 12).slice(0, 3)) p.text(l, x, (y += 16), { col: C.dim, size: 12 });
  y += 8;
  const cols = wide ? 1 : 2;
  const cw = (side - (cols - 1) * 14) / cols;
  const rows = G.graph && !wide ? G.rows.slice(0, 6) : G.rows;
  rows.forEach((a, i) => {
    const cx = x + (i % cols) * (cw + 14);
    if (i % cols === 0) y += 20;
    if (y > r.y + r.h - 8) return;
    const v = fit(p, a.v, cw * 0.62, 12, 700);
    p.text(v, cx + cw, y, { col: C.white, size: 12, align: "right", weight: 700 });
    p.text(fit(p, Lp(a.l), cw - p.width(v, 12, 700) - 8, 11), cx, y, { col: C.dim, size: 11 });
  });
  if (!G.graph) return;
  const g: Rect = wide
    ? { x: x + side + 24, y: r.y + 14, w: r.w - side - 52, h: r.h - 28 }
    : { x: r.x + 12, y: y + 20, w: r.w - 24, h: r.y + r.h - y - 30 };
  if (g.h > 90) drawGraph(p, g, sc, G.graph);
}

/** a text cut to a width, an ellipsis said */
export function fit(p: Pen, s: string, w: number, size = 12, weight = 500): string {
  if (p.width(s, size, weight) <= w) return s;
  let n = s.length;
  while (n > 1 && p.width(`${s.slice(0, n)}…`, size, weight) > w) n--;
  return `${s.slice(0, n).trimEnd()}…`;
}
/** a text in lines of a width */
export function lines(p: Pen, s: string, w: number, size = 12): string[] {
  const out: string[] = [];
  let at = "";
  for (const word of s.split(" ")) {
    const next = at ? `${at} ${word}` : word;
    if (at && p.width(next, size) > w) {
      out.push(at);
      at = word;
    } else at = next;
  }
  return at ? [...out, at] : out;
}
