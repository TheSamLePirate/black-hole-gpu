// The Shuttle's Multifunction Electronic Display System (docs/PLAN-NAVETTE-HELICOPTERES.md, N9 — the Shuttle Crew Operations Manual, 2.7):
// the ascent/entry primary flight display, the surface position, the orbital and main engines' and the hydraulics' subsystem displays,
// drawn on 1024² canvases as the crew had them: black, white figures in grey boxes, green pointers, magenta errors, their menu at the
// bottom over the six edge keys. Figures from data.ts alone.

import type { Ctx } from "../../a320/du/set";
import { gliding } from "../deck";
import { APU, HYD } from "../systems";
import type { MedsData } from "./data";

export const FONT = `"Menlo", "Consolas", "DejaVu Sans Mono", monospace`;
export const C = {
  w: "#f4f4f4",
  g: "#17e05a",
  c: "#29d8ff",
  y: "#ffe44d",
  m: "#ff52e5",
  r: "#ff3b30",
  o: "#ff9d2e",
  grey: "#8d9196",
  box: "#5c6066",
  dark: "#26292d",
} as const;
const D = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
export const wrap180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

export function text(
  x: Ctx,
  s: string,
  px: number,
  py: number,
  size: number,
  col: string = C.w,
  align: CanvasTextAlign = "left",
  bold = true,
) {
  x.font = `${bold ? "bold " : ""}${size}px ${FONT}`;
  x.fillStyle = col;
  x.textAlign = align;
  x.textBaseline = "middle";
  x.fillText(s, px, py);
}
export function line(x: Ctx, col: string, w: number, ...p: number[]) {
  x.strokeStyle = col;
  x.lineWidth = w;
  x.beginPath();
  x.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) x.lineTo(p[i]!, p[i + 1]!);
  x.stroke();
}
function shape(x: Ctx, col: string, ...p: number[]) {
  x.fillStyle = col;
  x.beginPath();
  x.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) x.lineTo(p[i]!, p[i + 1]!);
  x.closePath();
  x.fill();
}
function box(x: Ctx, px: number, py: number, w: number, h: number, col: string = C.box, fill = "#000") {
  x.fillStyle = fill;
  x.fillRect(px, py, w, h);
  x.strokeStyle = col;
  x.lineWidth = 3;
  x.strokeRect(px, py, w, h);
}

/** The menu over the edge keys: its name, its six labels, the one shown in white. */
export function menu(x: Ctx, title: string, keys: string[], on: number) {
  text(x, title, 512, 928, 22, C.c, "center");
  keys.forEach((k, i) => {
    const px = 112 + i * 160;
    x.strokeStyle = i === on ? C.w : C.c;
    x.lineWidth = 3;
    x.strokeRect(px - 70, 946, 140, 62);
    k.split("|").forEach((s, j, a) => text(x, s, px, 978 + (j - (a.length - 1) / 2) * 24, 20, i === on ? C.w : C.c, "center"));
  });
}

/** A moving tape: its value under the fixed box, its ticks `step` apart, `per` px a unit. */
function tape(
  x: Ctx,
  px: number,
  py: number,
  w: number,
  h: number,
  v: number,
  per: number,
  step: number,
  label: (n: number) => string,
  name: string,
  shown: string,
) {
  x.save();
  x.beginPath();
  x.rect(px, py, w, h);
  x.fillStyle = "#c9cdd1";
  x.fill();
  x.clip();
  const cy = py + h / 2;
  const n0 = Math.floor((v - h / 2 / per) / step),
    n1 = Math.ceil((v + h / 2 / per) / step);
  for (let n = n0; n <= n1; n++) {
    const y = cy - (n * step - v) * per;
    const s = label(n * step);
    line(x, "#101214", s ? 3 : 2, px + w - (s ? 22 : 13), y, px + w, y);
    if (s) text(x, s, px + w - 28, y, 27, "#101214", "right");
  }
  x.restore();
  x.strokeStyle = C.box;
  x.lineWidth = 3;
  x.strokeRect(px, py, w, h);
  box(x, px - 6, cy - 25, w + 12, 50, C.w);
  text(x, shown, px + w / 2, cy, 32, C.w, "center");
  text(x, name, px + w / 2, py - 24, 28, C.w, "center");
}

/** An instrument without its data: its box crossed out in red. */
function flag(x: Ctx, px: number, py: number, w: number, h: number) {
  x.fillStyle = "#000";
  x.fillRect(px, py, w, h);
  x.strokeStyle = C.r;
  x.lineWidth = 5;
  x.strokeRect(px, py, w, h);
  line(x, C.r, 5, px, py, px + w, py + h);
  line(x, C.r, 5, px + w, py, px, py + h);
}

/** The attitude ball: light above the horizon, dark under it, its pitch ladder and roll scale; its body rates on three sides. */
function adi(x: Ctx, d: MedsData, cx: number, cy: number, R: number) {
  x.save();
  x.beginPath();
  x.arc(cx, cy, R, 0, 2 * Math.PI);
  x.clip();
  x.translate(cx, cy);
  const B = d.ball;
  x.rotate(-B.roll * D);
  const k = R / 42;
  // (a sphere seen from ahead: the pitch marks close up to its edge)
  const at = (p: number) => ((-R * Math.sin(clamp(p - B.pitch, -90, 90) * D) * (k * 57.3)) / R) * 0.74;
  const hz = at(0);
  x.fillStyle = "#c9cdd2";
  x.fillRect(-R, -2 * R, 2 * R, 2 * R + hz);
  x.fillStyle = "#3b3f46";
  x.fillRect(-R, hz, 2 * R, 3 * R);
  line(x, "#fff", 4, -R, hz, R, hz);
  for (let p = -90; p <= 90; p += 5) {
    if (!p || Math.abs(p - B.pitch) > 50) continue;
    const y = at(p),
      w = p % 10 ? 26 : 62,
      col = p > 0 ? "#14171a" : "#f2f2f2";
    line(x, col, 3, -w, y, w, y);
    if (p % 10 === 0) {
      const s = String((p + 360) % 360 === 0 ? 0 : p > 0 ? p : 360 + p);
      text(x, s, -w - 8, y, 23, col, "right");
      text(x, s, w + 8, y, 23, col, "left");
    }
  }
  x.restore();
  x.strokeStyle = C.box;
  x.lineWidth = 5;
  x.beginPath();
  x.arc(cx, cy, R, 0, 2 * Math.PI);
  x.stroke();
  // the roll's scale round it, its pointer
  for (let a = 0; a < 360; a += 10) {
    const s = Math.sin(a * D),
      c = -Math.cos(a * D),
      l = a % 30 ? 10 : 18;
    line(x, C.w, a % 30 ? 2 : 4, cx + s * (R + 5), cy + c * (R + 5), cx + s * (R + 5 + l), cy + c * (R + 5 + l));
  }
  const s = Math.sin(B.roll * D),
    c = -Math.cos(B.roll * D);
  shape(
    x,
    C.w,
    cx - s * -(R - 4),
    cy + c * (R - 4),
    cx + s * (R - 32) + c * 13,
    cy + c * (R - 32) - s * 13,
    cx + s * (R - 32) - c * 13,
    cy + c * (R - 32) + s * 13,
  );
  // the craft: fixed wings, its centre
  x.strokeStyle = C.g;
  x.lineWidth = 6;
  x.beginPath();
  x.moveTo(cx - 105, cy);
  x.lineTo(cx - 42, cy);
  x.lineTo(cx - 42, cy + 18);
  x.moveTo(cx + 105, cy);
  x.lineTo(cx + 42, cy);
  x.lineTo(cx + 42, cy + 18);
  x.stroke();
  line(x, C.g, 6, cx - 9, cy, cx + 9, cy);
  // the rates: roll above, pitch at the right, yaw under
  const rate = (v: number, along: "x" | "y", px: number, py: number) => {
    const L = 118;
    if (along === "x") {
      line(x, C.w, 2, px - L, py, px + L, py);
      for (const n of [-1, -0.5, 0, 0.5, 1]) line(x, C.w, 3, px + n * L, py - 8, px + n * L, py + 8);
      const q = px + clamp(v / d.scale.rate, -1, 1) * L;
      shape(x, C.g, q, py + 2, q - 11, py + 24, q + 11, py + 24);
    } else {
      line(x, C.w, 2, px, py - L, px, py + L);
      for (const n of [-1, -0.5, 0, 0.5, 1]) line(x, C.w, 3, px - 8, py + n * L, px + 8, py + n * L);
      const q = py - clamp(v / d.scale.rate, -1, 1) * L;
      shape(x, C.g, px - 2, q, px - 24, q - 11, px - 24, q + 11);
    }
    text(x, String(d.scale.rate), along === "x" ? px + L + 16 : px, along === "x" ? py : py - L - 16, 20, C.w, "center");
  };
  rate(d.rates[0], "x", cx, cy - R - 42);
  rate(d.rates[1], "y", cx + R + 46, cy);
  rate(d.rates[2], "x", cx, cy + R + 30);
  // the errors: by hand on the guidance's cue, the attitude's three needles — flown to: up, right, rolled right; else what it asks of the
  // bank, of the path
  if (d.err) {
    const [p, y, r] = d.err.map((v, k) => v / d.scale.err[k]!).map((v) => clamp(v, -1, 1) * R * 0.55) as [number, number, number];
    line(x, C.m, 6, cx + r, cy - R * 0.82, cx + r, cy - R * 0.42);
    line(x, C.m, 6, cx + R * 0.42, cy - p, cx + R * 0.86, cy - p);
    line(x, C.m, 6, cx + y, cy + R * 0.42, cx + y, cy + R * 0.82);
    return;
  }
  if (d.bankCmd !== null) {
    const q = cx + clamp((d.bankCmd - d.roll) / d.scale.err[2], -1, 1) * R * 0.55;
    line(x, C.m, 6, q, cy - R * 0.82, q, cy - R * 0.42);
  }
  if (d.hRef !== null) {
    const q = cy + clamp(((d.hRwy ?? d.h) - d.hRef) / 1000, -1, 1) * R * 0.5;
    line(x, C.m, 6, cx + R * 0.45, q, cx + R * 0.86, q);
  }
}

/** The horizontal situation: the compass turned under the lubber line, the runway's axis, its bearing, the way off it. */
function hsi(x: Ctx, d: MedsData, cx: number, cy: number, R: number) {
  x.fillStyle = "#c9cdd1";
  x.beginPath();
  x.arc(cx, cy, R, 0, 2 * Math.PI);
  x.arc(cx, cy, R - 50, 0, 2 * Math.PI, true);
  x.fill();
  for (let a = 0; a < 360; a += 5) {
    const b = (a - d.heading) * D,
      s = Math.sin(b),
      c = -Math.cos(b),
      l = a % 10 ? 9 : 15;
    line(x, "#101214", 3, cx + s * R, cy + c * R, cx + s * (R - l), cy + c * (R - l));
    if (a % 30 === 0) {
      x.save();
      x.translate(cx + s * (R - 31), cy + c * (R - 31));
      x.rotate(b);
      text(x, a % 90 ? String(a / 10) : ["N", "E", "S", "W"][a / 90]!, 0, 0, 25, "#101214", "center");
      x.restore();
    }
  }
  shape(x, C.w, cx, cy - R + 6, cx - 14, cy - R - 20, cx + 14, cy - R - 20);
  const ptr = (brg: number, r: number, col: string, k: string) => {
    x.save();
    x.translate(cx, cy);
    x.rotate((brg - d.heading) * D);
    shape(x, col, 0, -r - 20, -17, -r + 6, 17, -r + 6);
    x.fillStyle = "#000";
    x.beginPath();
    x.arc(0, -r + 18, 14, 0, 2 * Math.PI);
    x.fill();
    text(x, k, 0, -r + 19, 22, col, "center");
    x.restore();
  };
  ptr(d.track, R - 62, C.c, "E");
  // (its source: the navigation, a TACAN, a landing system; one that hears nothing: its flag, no course)
  text(x, d.hsi.src === "NAV" ? "NAV" : `${d.hsi.src} ${d.hsi.unit}`, cx + R + 8, cy + R - 14, 22, d.hsi.ok ? C.grey : C.o);
  if (!d.hsi.ok) {
    x.fillStyle = C.r;
    x.fillRect(cx - 62, cy + 44, 124, 36);
    text(x, "OFF", cx, cy + 63, 27, C.w, "center");
  }
  if (d.site && d.hsi.ok) {
    const hdg = d.site.hdg;
    x.save();
    x.translate(cx, cy);
    x.rotate((hdg - d.heading) * D);
    const r = R - 62;
    line(x, C.m, 7, 0, r, 0, r - 46);
    line(x, C.m, 7, 0, -r, 0, -r + 52);
    shape(x, C.m, 0, -r - 8, -15, -r + 20, 15, -r + 20);
    if (d.across !== null && d.along !== null && d.hsi.mode !== "ENTRY") {
      for (const n of [-2, -1, 1, 2]) {
        x.fillStyle = C.w;
        x.beginPath();
        x.arc(n * 30, 0, 5, 0, 2 * Math.PI);
        x.fill();
      }
      // (a dot: 5,000 ft in the terminal area; 1.25° from the far end in approach)
      const off =
        d.hsi.mode === "APPROACH" ? Math.atan2(d.across, Math.max(d.site.len * 3.28084 - d.along, 500)) / D / 1.25 : d.across / 5000;
      const q = clamp(-off, -2.2, 2.2) * 30;
      line(x, C.m, 7, q, -r + 62, q, r - 56);
    }
    x.restore();
    if (d.along !== null && d.across !== null) ptr(hdg + Math.atan2(-d.across, -d.along) / D, R - 62, C.w, "R");
  }
  line(x, C.g, 5, cx, cy - 26, cx, cy + 30);
  line(x, C.g, 5, cx - 26, cy - 2, cx + 26, cy - 2);
  line(x, C.g, 5, cx - 11, cy + 27, cx + 11, cy + 27);
}

/** The primary flight display on orbit: the attitude alone, its rates, the orbit's figures. */
export class OrbitPfd {
  draw(x: Ctx, d: MedsData) {
    adi(x, d, 512, 420, 262);
    [
      ["ROLL", d.ball.roll],
      ["PITCH", d.ball.pitch],
      ["YAW", d.ball.yaw],
    ].forEach(([k, v], i) => {
      text(x, k as string, 60, 60 + i * 44, 26, C.grey);
      text(x, (((v as number) + 360) % 360).toFixed(1).padStart(5, "0"), 250, 60 + i * 44, 30, C.w, "right");
    });
    text(x, d.ball.ref, 60, 196, 26, C.g);
    d.rates.forEach((v, i) => {
      text(x, `${["R", "P", "Y"][i]} RATE`, 740, 60 + i * 44, 24, C.grey);
      text(x, `${v < 0 ? "-" : "+"}${Math.abs(v).toFixed(2)}`, 990, 60 + i * 44, 28, C.w, "right");
    });
    const row = (k: string, v: string, px: number, y: number) => {
      text(x, k, px, y, 26, C.grey);
      text(x, v, px + 250, y, 30, C.w, "right");
    };
    row("H NM", (d.h / 6076.1).toFixed(1), 60, 800);
    row("VI FPS", d.vi.toFixed(0), 60, 846);
    // (no orbit any more once the air holds it: 1 lb/ft²)
    const orbit = d.q < 1 ? d.orbit : null;
    row("HA NM", orbit ? orbit.ha.toFixed(0) : "---", 700, 800);
    row("HP NM", orbit ? orbit.hp.toFixed(0) : "---", 700, 846);
  }
}

/** The ascent and entry primary flight display. */
export class Pfd {
  draw(x: Ctx, d: MedsData) {
    // the computers' modes, in the corner
    const row = (k: string, v: string, y: number, col: string = C.w) => {
      text(x, `${k}:`, 128, y, 25, C.grey, "right");
      text(x, v, 138, y, 25, col);
    };
    row("DAP", d.auto ? "Auto" : "CSS", 24);
    // (the main engines keep their schedule, the stick by hand or not)
    row("Throt", d.auto || d.climb ? "Auto" : "Man", 54);
    text(x, "MM:", 800, 24, 25, C.grey, "right");
    text(x, `${d.mode}${gliding(d.mode) ? "T" : d.climb?.abort ? "R" : ""}`, 810, 24, 25);
    text(x, "ATT:", 800, 54, 25, C.grey, "right");
    text(x, d.ball.ref, 810, 54, 25);
    [
      ["R", d.ball.roll],
      ["P", d.ball.pitch],
      ["Y", d.beta],
    ].forEach(([k, v], i) =>
      text(x, `${k}: ${String(Math.round(((v as number) + 360) % 360)).padStart(3, "0")}`, 740, 92 + i * 25, 23, C.w),
    );
    adi(x, d, 505, 300, 172);
    // left: the Mach number or the inertial speed, the angle of attack
    const fast = d.mach > 27 || d.q < 0.5;
    if (fast)
      tape(
        x,
        28,
        130,
        118,
        370,
        d.vi / 1000,
        90,
        0.2,
        (n) => (Math.abs(n - Math.round(n)) < 0.01 ? n.toFixed(0) : ""),
        "VI",
        `${(d.vi / 1000).toFixed(1)}K`,
      );
    else
      tape(
        x,
        28,
        130,
        118,
        370,
        d.mach,
        d.mach > 3 ? 90 : 300,
        d.mach > 3 ? 0.5 : 0.1,
        (n) => n.toFixed(1),
        "M/VR",
        d.mach.toFixed(d.mach < 4 ? 2 : 1),
      );
    tape(x, 172, 130, 96, 370, d.alpha, 13, 5, (n) => (n % 10 ? "" : String(Math.round(n))), "α", d.alpha.toFixed(1));
    // (the probe asked gives nothing: both its tapes flagged; worked out of the navigation under Mach 5: said)
    if (!d.air)
      for (const [fx, fw] of [
        [28, 118],
        [172, 96],
      ] as const)
        flag(x, fx, 130, fw, 370);
    else if (d.air === "nav" && !fast && d.mach < 5) text(x, "NAV", 87, 520, 22, C.o, "center");
    // right: the height, its rate
    const hk = d.h > 400e3;
    const hs = d.h > 100e3 ? 1000 : 1;
    tape(
      x,
      742,
      200,
      128,
      300,
      hk ? d.h / 6076.1 : d.h / hs,
      hk ? 5 : hs > 1 ? 9 : d.h > 2000 ? 0.09 : 0.6,
      hk ? 10 : hs > 1 ? 5 : d.h > 2000 ? 500 : 50,
      (n) => (hk ? String(n) : hs > 1 ? `${n % 10 ? "" : n}` : d.h > 2000 ? (n % 1000 ? "" : String(n)) : n % 100 ? "" : String(n)),
      hk ? "H NM" : hs > 1 ? "H K" : "H",
      hk ? (d.h / 6076.1).toFixed(0) : hs > 1 ? `${(d.h / 1000).toFixed(0)}K` : String(Math.round(d.h / 10) * 10),
    );
    tape(x, 896, 200, 104, 300, d.hdot, 0.42, 50, (n) => (n % 200 ? "" : String(Math.abs(n))), "Ḣ", String(Math.round(d.hdot)));
    if (d.ra !== null) {
      box(x, 742, 512, 128, 40, C.g);
      text(x, `R ${Math.round(d.ra)}`, 806, 533, 27, C.g, "center");
    }
    hsi(x, d, 505, 742, 164);
    // left under: the equivalent airspeed, the load, the acceleration
    const fig = (k: string, v: string, px: number, y: number, col: string = C.w) => {
      text(x, k, px, y, 26, C.grey);
      box(x, px + 104, y - 21, 132, 42);
      text(x, v, px + 226, y + 1, 29, col, "right");
    };
    // (no figure without its air data: the flag's)
    fig("KEAS", d.air ? String(Math.round(d.keas)) : "OFF", 28, 600, d.air ? C.w : C.r);
    fig("Nz", d.nz.toFixed(1), 28, 654, d.nz > 2.5 ? C.o : C.w);
    fig("β", d.beta.toFixed(1), 28, 708);
    fig("SB %", String(Math.round(d.brake)), 28, 762);
    // right under: the runway, the way left, the azimuth's error, the energy
    const r = (k: string, v: string, y: number, col: string = C.w) => {
      text(x, k, 742, y, 25, C.grey);
      text(x, v, 1000, y, 28, col, "right");
    };
    // (climbing: the orbit asked, what is left of the stage, of the tank, the engines' power)
    const K = d.climb;
    if (K) {
      r("TGT HA", `${K.altNm.toFixed(0)}NM`, 600, C.g);
      r(
        K.stage === "boosters" ? "SRB SEP" : K.stage === "engines" ? "MECO" : K.stage === "pad" ? "SRB IGN" : "ET SEP",
        `${Math.max(Math.round(K.stage === "pad" ? -K.t : K.left), 0)}S`,
        644,
      );
      r("PRPLT %", K.prop.toFixed(0), 688, K.prop < 2 && K.stage === "engines" ? C.o : C.w);
      r("THROT %", K.power.toFixed(0), 732);
      r(K.abort ? "ABORT" : "Q PSF", K.abort ? K.abort.mode.toUpperCase() : K.q.toFixed(0), 776, C.m);
      return;
    }
    r("SITE", d.site ? d.site.name.slice(0, 9).toUpperCase() : "----", 600, C.g);
    r("RWY NM", d.range === null ? "---" : d.range.toFixed(d.range < 100 ? 1 : 0), 644);
    r(
      "ΔAZ",
      d.delaz === null
        ? d.across === null
          ? "---"
          : `${Math.round(Math.abs(d.across))}FT`
        : `${Math.abs(d.delaz).toFixed(1)}${d.delaz > 0 ? "R" : "L"}`,
      688,
    );
    r(
      "E/W FT",
      d.energy === null ? "---" : String(Math.round(d.energy / 100) * 100),
      732,
      d.energy !== null && d.energy < -3000 ? C.o : C.w,
    );
    r("TURN", d.leg ? d.leg.toUpperCase() : d.phase ? d.phase.slice(0, 7).toUpperCase() : "---", 776, C.m);
  }
}

/** A vertical bar with its scale, its pointer and its figure. */
function gauge(
  x: Ctx,
  px: number,
  y0: number,
  h: number,
  v: number,
  lo: number,
  hi: number,
  marks: number[],
  shown: string,
  name: string,
  green?: [number, number],
) {
  const at = (q: number) => y0 + h - (h * (clamp(q, lo, hi) - lo)) / (hi - lo);
  x.fillStyle = C.dark;
  x.fillRect(px - 13, y0, 26, h);
  if (green) {
    x.fillStyle = C.g;
    x.fillRect(px + 13, at(green[1]), 6, at(green[0]) - at(green[1]));
  }
  const ok = !green || (v >= green[0] && v <= green[1]);
  x.fillStyle = ok ? C.g : C.y;
  x.fillRect(px - 13, at(v), 26, y0 + h - at(v));
  x.strokeStyle = C.w;
  x.lineWidth = 2;
  x.strokeRect(px - 13, y0, 26, h);
  for (const m of marks) {
    line(x, C.w, 2, px - 25, at(m), px - 13, at(m));
    text(x, String(m), px - 29, at(m), 17, C.w, "right", false);
  }
  text(x, name, px, y0 - 22, 23, C.w, "center");
  box(x, px - 47, y0 + h + 14, 94, 40, ok ? C.box : C.y);
  text(x, shown, px, y0 + h + 35, 26, ok ? C.w : C.y, "center");
}

/** The orbital manoeuvring engines and the main ones. */
export class OmsMps {
  draw(x: Ctx, d: MedsData) {
    text(x, "OMS/MPS", 512, 32, 34, C.w, "center");
    text(x, "OMS", 256, 84, 30, C.c, "center");
    text(x, "MPS", 768, 84, 30, C.c, "center");
    line(x, C.box, 3, 512, 70, 512, 890);
    for (const [i, n] of (["L", "R"] as const).entries()) {
      // (the helium as the propellant goes: it drives it out)
      const { he } = d.tanks[i ? "omsR" : "omsL"];
      const pc = d.pc[i as 0 | 1];
      gauge(x, 128 + i * 150, 160, 250, he, 0, 5000, [0, 1500, 5000], he.toFixed(0), `He ${n}`, [1500, 5000]);
      gauge(x, 128 + i * 150, 540, 250, pc, 0, 120, [0, 80, 100], pc.toFixed(0), `Pc% ${n}`, pc > 0 ? [80, 120] : undefined);
    }
    text(x, `N2 TANK  L 2280   R 2290`, 256, 866, 21, C.w, "center", false);
    // (what the climb left in the engines' pipes, their pressure)
    const Q = d.systems.pipes;
    text(
      x,
      `MANF ${Q.psi.toFixed(0)} PSI   LO2 ${Q.lo2.toFixed(0)}  LH2 ${Q.lh2.toFixed(0)} KG`,
      768,
      866,
      21,
      Q.lo2 + Q.lh2 > 0 ? C.y : C.w,
      "center",
      false,
    );
    // (the state's order: left, right, centre, the pneumatic one)
    for (const [i, n] of ["PNEU", "L", "C", "R"].entries()) {
      const he = d.systems.he[[3, 0, 2, 1][i]!]!;
      gauge(x, 588 + i * 116, 160, 250, he, 0, 5000, [0, 3000], he.toFixed(0), n);
    }
    for (const [i, n] of ["L", "C", "R"].entries())
      gauge(x, 640 + i * 140, 540, 250, d.mps[i]!, 0, 109, [0, 65, 100], d.mps[i]!.toFixed(0), `Pc% ${n}`);
  }
}

/** The auxiliary power units and the hydraulics. */
export class HydApu {
  draw(x: Ctx, d: MedsData) {
    text(x, "HYD/APU", 512, 32, 34, C.w, "center");
    text(x, "APU", 90, 84, 30, C.c, "center");
    text(x, "HYDRAULIC", 120, 494, 30, C.c, "center");
    const { apus, hyd } = d.systems;
    const run = apus.some((a) => a.speed > APU.low);
    const rows = (y: number, sets: [string, number, number, number[], [number, number] | undefined, (k: number) => number][]) =>
      sets.forEach(([name, lo, hi, marks, ok, v], g) => {
        text(x, name, 196 + g * 330, y - 62, 23, C.w, "center");
        for (let k = 0; k < 3; k++) {
          const q = v(k);
          gauge(x, 98 + g * 330 + k * 104, y, 220, q, lo, hi, k ? [] : marks, q >= 1000 ? q.toFixed(0) : q.toFixed(0), String(k + 1), ok);
        }
      });
    rows(180, [
      ["FUEL QTY %", 0, 100, [0, 50, 100], undefined, (k) => (100 * apus[k as 0].fuel) / APU.fuel],
      // (the tank's nitrogen drives it out: its pressure falls as it empties)
      ["FUEL PRESS PSIA", 0, 500, [0, 250, 500], [80, 400], (k) => 95 + 235 * (apus[k as 0].fuel / APU.fuel) ** 1.4],
      ["OIL TEMP °F", 0, 500, [0, 250, 500], [45, 290], (k) => apus[k as 0].oil],
    ]);
    rows(590, [
      ["QTY %", 0, 100, [0, 50, 100], [40, 95], (k) => (hyd[k as 0].psi > 500 ? 68 : 71)],
      ["PRESS PSIA", 0, 4000, [0, 2000, 4000], run ? [HYD.ok, 3300] : undefined, (k) => hyd[k as 0].psi],
      ["H2O QTY %", 0, 100, [0, 50, 100], undefined, (k) => (100 * apus[k as 0].water) / APU.water],
    ]);
  }
}

/** The surfaces' places. */
export class Spi {
  draw(x: Ctx, d: MedsData) {
    text(x, "SURFACE POSITION", 512, 32, 34, C.w, "center");
    const y0 = 170,
      h = 420;
    text(x, "ELEVONS DEG", 232, 92, 27, C.w, "center");
    const at = (v: number) => y0 + (h * (clamp(v, -35, 25) + 35)) / 60;
    (["L OB", "L IB", "R IB", "R OB"] as const).forEach((n, i) => {
      const px = 90 + i * 96,
        v = d.elevon[i < 2 ? 0 : 1];
      text(x, n, px, 132, 21, C.w, "center");
      line(x, C.w, 3, px, y0, px, y0 + h);
      for (let q = -30; q <= 20; q += 10) line(x, C.w, 2, px - 10, at(q), px + 10, at(q));
      const y = at(v);
      shape(x, C.g, px + 3, y, px + 27, y - 13, px + 27, y + 13);
      text(x, v.toFixed(0), px, y0 + h + 28, 25, C.w, "center");
    });
    for (let q = -30; q <= 20; q += 10) text(x, q < 0 ? `U${-q}` : q ? `D${q}` : "0", 34, at(q), 19, C.w, "center", false);
    // the body flap
    text(x, "BODY FLAP %", 620, 92, 27, C.w, "center");
    const by = (v: number) => y0 + (h * clamp(v, 0, 100)) / 100;
    line(x, C.w, 3, 620, y0, 620, y0 + h);
    for (let q = 0; q <= 100; q += 20) {
      line(x, C.w, 2, 610, by(q), 630, by(q));
      text(x, String(q), 600, by(q), 20, C.w, "right", false);
    }
    line(x, C.c, 5, 632, by(34), 660, by(34));
    shape(x, C.g, 623, by(d.flap), 649, by(d.flap) - 14, 649, by(d.flap) + 14);
    text(x, d.flap.toFixed(0), 620, y0 + h + 28, 25, C.w, "center");
    // the rudder, the ailerons, the speed brake: across
    const across = (name: string, y: number, v: number, lim: number, marks: number[]) => {
      text(x, name, 850, y - 48, 25, C.w, "center");
      line(x, C.w, 3, 725, y, 975, y);
      for (const m of marks) {
        const px = 850 + (m / lim) * 125;
        line(x, C.w, 2, px, y - 9, px, y + 9);
        text(x, String(Math.abs(m)), px, y + 24, 18, C.w, "center", false);
      }
      const px = 850 + clamp(v / lim, -1, 1) * 125;
      shape(x, C.g, px, y - 3, px - 13, y - 26, px + 13, y - 26);
    };
    across("RUDDER DEG", 210, d.rudder, 30, [-30, -15, 0, 15, 30]);
    across("AILERON DEG", 350, (d.elevon[0] - d.elevon[1]) / 2, 5, [-5, 0, 5]);
    text(x, "SPEEDBRAKE %", 850, 442, 25, C.w, "center");
    for (const [n, v, y, col] of [
      ["ACTUAL", d.brake, 486, C.g],
      ["COMMAND", d.brakeCmd, 566, C.c],
    ] as const) {
      box(x, 725, y, 250, 24, C.w);
      x.fillStyle = col;
      x.fillRect(727, y + 2, 246 * clamp(v / 100, 0, 1), 20);
      text(x, `${n} ${v.toFixed(0)}`, 850, y + 42, 22, C.w, "center");
    }
  }
}
