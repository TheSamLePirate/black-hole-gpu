// The H145's flight and navigation display (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): over, the control system's three axes; the attitude, the
// airspeed's and the altitude's tapes, the first limit's dial (ten: a limit reached — which, of the torque, the heat, the gas's speed),
// the rotor's speed; under, the heading's rose, the way to the active point, the wind, the hover's own speeds.

import type { Ctx } from "../../a320/du/set";
import type { HeliDuData } from "./data";
import { C, clipped, box, D, deg3, dial, line, poly, rel, tape, text, W, window } from "./draw";

const TOP = 112;
const BOT = 592;
const MID = (TOP + BOT) / 2;
/** pixels a degree of pitch */
const PITCH = 8.4;
const CX = 382;

/** the control system's three axes: what holds each (green: held; white: the hand's) */
export function axes(d: HeliDuData): [string, string][] {
  const g = (s: string): [string, string] => [s, C.green];
  const free = d.mode === "gtc" ? "GTC" : d.mode === "att" ? "ATT" : d.mode === "sas" ? "SAS" : "";
  if (d.go) {
    const v = d.go.phase === "down" ? "LAND" : d.go.phase === "over" ? "HOV" : "NAV";
    return [g(d.go.phase === "climb" ? "CLB" : v === "LAND" ? "V.LD" : "ALT"), g(v), g(v === "NAV" ? "IAS" : v)];
  }
  const U = d.ap;
  const lever: [string, string] =
    U?.alt != null
      ? g(`ALT ${Math.round(U.alt)}`)
      : U?.vs != null
        ? g(`V/S ${U.vs > 0 ? "+" : ""}${Math.round(U.vs / 10) * 10}`)
        : U?.crht != null
          ? g(`CR.HT ${Math.round(U.crht)}`)
          : d.holds.height
            ? g("GTC.H")
            : [d.mode === "gtc" ? "GTC" : "", C.white];
  const roll: [string, string] = U?.hdg != null ? g(`HDG ${deg3(U.hdg)}`) : d.holds.place ? g("GTC.H") : [free, C.white];
  const pitch: [string, string] = U?.ias != null ? g(`IAS ${Math.round(U.ias)}`) : d.holds.place ? g("GTC.H") : [free, C.white];
  return [lever, roll, pitch];
}

export function drawFnd(x: Ctx, d: HeliDuData) {
  attitude(x, d);
  // ---- the three axes
  axes(d).forEach(([s, col], k) => {
    const w = (W - 20) / 3;
    box(x, 10 + k * w, 62, w - 6, 42, C.box, C.line);
    text(x, s, 10 + k * w + w / 2 - 3, 84, 26, col);
  });
  speed(x, d);
  altitude(x, d);
  limit(x, d);
  rose(x, d);
}

function attitude(x: Ctx, d: HeliDuData) {
  clipped(x, 6, TOP, W - 70, BOT - TOP, () => {
    x.save();
    x.translate(CX, MID);
    x.rotate(-d.roll * D);
    const y = d.pitch * PITCH;
    box(x, -900, -1400 + y, 1800, 1400, C.sky);
    box(x, -900, y, 1800, 1400, C.ground);
    line(x, C.white, 3, -900, y, 900, y);
    for (let p = -80; p <= 80; p += 5) {
      const q = y - p * PITCH;
      if (p === 0 || Math.abs(q) > 190) continue;
      const w = p % 10 ? 26 : 58;
      line(x, C.white, 2.4, -w, q, w, q);
      if (p % 10 === 0) for (const s of [-1, 1]) text(x, String(Math.abs(p)), s * (w + 22), q, 20);
    }
    // (the bank's pointer, its scale)
    poly(x, C.white, null, 0, -196, -11, -176, 11, -176);
    x.restore();
    x.save();
    x.translate(CX, MID);
    for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const l = a % 30 ? 12 : 22;
      const [s, c] = [Math.sin(a * D), -Math.cos(a * D)];
      line(x, C.white, 2.4, s * 200, c * 200, s * (200 + l), c * (200 + l));
    }
    // (the ball: the slip)
    box(x, -34, -168, 68, 14, null, C.white, 1.6);
    const s = Math.min(Math.max(d.slip * 4, -28), 28);
    x.fillStyle = C.white;
    x.beginPath();
    x.arc(s, -161, 6.5, 0, 7);
    x.fill();
    x.restore();
    // (the craft)
    for (const s of [-1, 1])
      poly(x, C.box, C.yellow, CX + s * 34, MID - 4, CX + s * 96, MID - 4, CX + s * 96, MID + 4, CX + s * 34, MID + 4);
    x.fillStyle = C.yellow;
    x.fillRect(CX - 4, MID - 4, 8, 8);
  });
  box(x, 6, TOP, W - 70, BOT - TOP, null, C.line, 2);
}

function speed(x: Ctx, d: HeliDuData) {
  const o = { x: 172, y: TOP + 44, w: 78, h: BOT - TOP - 88 };
  tape(x, { ...o, v: d.ias, step: 10, every: 20, k: 3.1, say: (v) => (v < 0 ? "" : String(Math.round(v))) }, (at) => {
    // (past the speed never exceeded)
    x.fillStyle = C.red;
    x.fillRect(o.x + o.w - 8, o.y, 8, Math.max(at(d.vne) - o.y, 0));
    if (d.ap?.ias != null)
      poly(x, C.cyan, null, o.x + o.w, at(d.ap.ias), o.x + o.w - 14, at(d.ap.ias) - 10, o.x + o.w - 14, at(d.ap.ias) + 10);
  });
  window(x, o.x - 4, MID, o.w + 4, 44, String(Math.round(d.ias)), 32, d.ias > d.vne ? C.red : C.white);
  text(x, "KT", o.x + o.w / 2, o.y - 16, 18, C.white);
  text(x, `GS ${Math.round(d.gs)}`, o.x + o.w / 2, o.y + o.h + 18, 21, C.white);
}

function altitude(x: Ctx, d: HeliDuData) {
  const o = { x: 536, y: TOP + 44, w: 98, h: BOT - TOP - 88 };
  tape(x, { ...o, v: d.alt, step: 100, every: 500, k: 0.23, right: true }, (at) => {
    if (d.ra !== null) {
      // (the ground)
      const y = at(d.alt - d.ra);
      box(x, o.x, y, o.w, 400, "rgba(150, 88, 30, 0.85)");
      line(x, C.yellow, 3, o.x, y, o.x + o.w, y);
    }
    if (d.ap?.alt != null) poly(x, C.cyan, null, o.x, at(d.ap.alt), o.x + 14, at(d.ap.alt) - 10, o.x + 14, at(d.ap.alt) + 10);
  });
  window(x, o.x, MID, o.w + 2, 44, String(Math.round(d.alt / 10) * 10), 31);
  const std = Math.round(d.baro) === 1013;
  text(x, std ? "STD" : `${Math.round(d.baro)} hPa`, o.x + o.w / 2, o.y + o.h + 18, 21, C.cyan);
  if (d.ap?.alt != null) text(x, String(Math.round(d.ap.alt)), o.x + o.w / 2, o.y - 16, 22, C.cyan);
  // ---- the climb: ±2 000 ft/min
  const vx = 642;
  box(x, vx, o.y + 40, 52, o.h - 80, "rgba(6, 10, 14, 0.62)");
  const k = (o.h - 100) / 2 / Math.sqrt(2000);
  const y = (v: number) => MID - Math.sign(v) * Math.sqrt(Math.min(Math.abs(v), 2100)) * k;
  for (const v of [-2000, -1000, -500, 0, 500, 1000, 2000]) {
    line(x, C.white, 2, vx, y(v), vx + 12, y(v));
    if (v % 1000 === 0 && v) text(x, String(Math.abs(v / 1000)), vx + 24, y(v), 18);
  }
  line(x, C.green, 5, vx + 50, MID, vx + 14, y(d.vs));
  const fall = d.vs < -1000 && d.ra !== null && d.ra < 400;
  if (Math.abs(d.vs) > 90)
    text(x, String(Math.round(d.vs / 50) * 50), vx + 26, d.vs > 0 ? o.y + 24 : o.y + o.h - 22, 20, fall ? C.amber : C.green);
  // ---- the radio altimeter, under the attitude
  if (d.ra !== null) {
    const r = d.ra < 100 ? Math.round(d.ra) : Math.round(d.ra / 10) * 10;
    box(x, CX - 52, BOT - 62, 104, 42, C.box, C.line);
    text(x, String(r), CX, BOT - 40, 32, C.green);
  }
}

/** The first limit's dial, each engine's needle; the rotor's speed. */
function limit(x: Ctx, d: HeliDuData) {
  const [cx, cy, r] = [88, TOP + 112, 72];
  box(x, 10, TOP + 6, 156, BOT - TOP - 12, "rgba(4, 7, 9, 0.8)");
  const m = Math.max(d.fli[0], d.fli[1]);
  const a = (v: number) => v / 12;
  dial(x, {
    cx,
    cy,
    r,
    a0: -140,
    a1: 140,
    v: a(d.fli[0]),
    bands: [
      [a(9), a(10), C.yellow],
      [a(10), a(10.6), C.red],
    ],
    col: C.white,
  });
  dial(x, { cx, cy, r, a0: -140, a1: 140, v: a(d.fli[1]), col: C.cyan });
  for (let n = 0; n <= 10; n += 2) {
    const q = (-140 + (280 * n) / 12 - 90) * D;
    text(x, String(n), cx + Math.cos(q) * (r - 22), cy + Math.sin(q) * (r - 22), 17);
  }
  text(x, "FLI", cx, cy + 34, 18, C.grey);
  text(x, m.toFixed(1), cx, cy + 64, 30, m > 10 ? C.red : m > 9 ? C.yellow : C.white);
  // (which limit it is)
  const k = d.fli[0] >= d.fli[1] ? 0 : 1;
  const n1 = (d.sys.n1[k] - 30) / 7.4,
    tot = d.sys.tot[k] / 92.5;
  text(x, m <= Math.max(n1, tot) + 1e-6 ? (tot >= n1 ? "TOT" : "N1") : "TRQ", cx, cy + 92, 19, C.cyan);
  d.engines.forEach((on, j) => {
    const px = 50 + 76 * j;
    text(x, on ? `${Math.round(d.torque[j]!)}` : "OFF", px, TOP + 238, 24, on ? (j ? C.cyan : C.white) : C.amber);
    text(x, `TRQ ${j + 1}`, px, TOP + 262, 15, C.grey);
  });
  // ---- the rotor's speed: its bar, its bounds
  const y0 = TOP + 290,
    h = 138;
  const y = (v: number) => y0 + h - ((v - 60) / 60) * h;
  box(x, 34, y0, 20, h, "#0c1114", C.grey, 1.5);
  x.fillStyle = C.green;
  x.fillRect(34, y(107.5), 20, y(94) - y(107.5));
  x.fillStyle = C.red;
  x.fillRect(34, y(112), 20, 4);
  x.fillRect(34, y(85), 20, 4);
  poly(
    x,
    C.white,
    null,
    56,
    y(Math.min(Math.max(d.nr, 60), 120)),
    74,
    y(Math.min(Math.max(d.nr, 60), 120)) - 9,
    74,
    y(Math.min(Math.max(d.nr, 60), 120)) + 9,
  );
  const bad = d.nr < 94 || d.nr > 108.5;
  text(x, String(Math.round(d.nr)), 118, y0 + 54, 38, bad ? C.red : C.green);
  text(x, "NR %", 118, y0 + 86, 17, C.grey);
}

function rose(x: Ctx, d: HeliDuData) {
  const [cx, cy, r] = [CX, 806, 168];
  clipped(x, 6, BOT + 2, W - 12, 984 - BOT, () => {
    x.save();
    x.translate(cx, cy);
    for (let a = 0; a < 360; a += 5) {
      const q = (a - d.heading) * D;
      const [s, c] = [Math.sin(q), -Math.cos(q)];
      const l = a % 10 ? 8 : 15;
      line(x, C.white, 2, s * r, c * r, s * (r - l), c * (r - l));
      if (a % 30 === 0) {
        x.save();
        x.rotate(q);
        const n = { 0: "N", 90: "E", 180: "S", 270: "W" }[a] ?? String(a / 10);
        text(x, n, 0, -r + 32, 25, a % 90 ? C.white : C.yellow);
        x.restore();
      }
    }
    x.restore();
    const at = (a: number) => rel(a - d.heading) * D;
    const mark = (a: number, col: string, inner: number) => {
      const [s, c] = [Math.sin(at(a)), -Math.cos(at(a))];
      line(x, col, 4, cx + s * inner, cy + c * inner, cx + s * (r - 18), cy + c * (r - 18));
      const [px, py] = [cx + s * (r - 4), cy + c * (r - 4)];
      poly(x, col, null, px, py, px - s * 20 + c * 9, py - c * 20 - s * 9, px - s * 20 - c * 9, py - c * 20 + s * 9);
    };
    // (the way to the active point; the heading held; the track)
    const N = d.nd;
    const to = N && N.active >= 0 ? N : null;
    if (to) mark(to.brg, C.magenta, 46);
    if (d.ap?.hdg != null) {
      const [s, c] = [Math.sin(at(d.ap.hdg)), -Math.cos(at(d.ap.hdg))];
      poly(
        x,
        C.cyan,
        null,
        cx + s * (r + 2),
        cy + c * (r + 2),
        cx + s * (r + 22) + c * 12,
        cy + c * (r + 22) - s * 12,
        cx + s * (r + 22) - c * 12,
        cy + c * (r + 22) + s * 12,
      );
    }
    if (d.gs > 5) {
      const [s, c] = [Math.sin(at(d.track)), -Math.cos(at(d.track))];
      x.lineWidth = 3;
      poly(
        x,
        null,
        C.green,
        cx + s * r,
        cy + c * r,
        cx + s * (r - 14) + c * 9,
        cy + c * (r - 14) - s * 9,
        cx + s * (r - 28),
        cy + c * (r - 28),
        cx + s * (r - 14) - c * 9,
        cy + c * (r - 14) + s * 9,
      );
    }
    // (slow: where it slides — a vector, its circle ten knots)
    if (d.gs < 30) {
      x.strokeStyle = C.grey;
      x.lineWidth = 2;
      x.beginPath();
      x.arc(cx, cy, 45, 0, 7);
      x.stroke();
      line(x, C.green, 5, cx, cy, cx + d.right * 4.5, cy - d.ahead * 4.5);
      x.fillStyle = C.green;
      x.beginPath();
      x.arc(cx + d.right * 4.5, cy - d.ahead * 4.5, 7, 0, 7);
      x.fill();
      if (d.holds.place) box(x, cx - 9, cy - 9, 18, 18, null, C.magenta, 3);
    } else poly(x, C.yellow, null, cx, cy - 26, cx + 9, cy + 8, cx + 24, cy + 14, cx, cy + 10, cx - 24, cy + 14, cx - 9, cy + 8);
    window(x, cx - 42, cy - r - 24, 84, 38, deg3(d.heading), 30);
    // ---- in the corners: the point flown to, the wind, the fuel, the place's height
    const P = to?.route[to.active];
    const name = d.go?.name ?? P?.name;
    if (name) {
      text(x, name.slice(0, 11), 24, 622, 24, C.magenta, "left");
      const nm = d.go ? d.go.dist / 1852 : (to?.dist ?? 0);
      text(x, `${nm < 10 ? nm.toFixed(1) : Math.round(nm)} NM`, 24, 652, 23, C.white, "left");
      if (d.gs > 20) text(x, clock((nm / d.gs) * 3600), 24, 681, 23, C.white, "left");
    }
    if (d.wind && d.wind.kt > 0.5) {
      text(x, `${deg3(d.wind.from)}° ${Math.round(d.wind.kt)} KT`, W - 24, 622, 23, C.white, "right");
      const q = (d.wind.from + 180 - d.heading) * D;
      const [s, c] = [Math.sin(q), -Math.cos(q)];
      const [px, py] = [W - 52, 668];
      line(x, C.white, 3, px - s * 22, py - c * 22, px + s * 22, py + c * 22);
      poly(x, C.white, null, px + s * 26, py + c * 26, px + s * 10 + c * 9, py + c * 10 - s * 9, px + s * 10 - c * 9, py + c * 10 + s * 9);
    }
    const low = Math.min(...d.sys.supply) < 24;
    text(x, `FUEL ${Math.round(d.fuel)} kg`, 24, 962, 22, low ? C.red : C.white, "left");
    text(x, `OAT ${Math.round(d.oat)}°C`, W - 24, 962, 22, C.white, "right");
  });
}
export const clock = (s: number) => {
  const m = Math.max(Math.round(s / 60), 0);
  return m >= 600 ? "--:--" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
