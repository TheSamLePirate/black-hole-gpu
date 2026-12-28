// The EC130's displays (docs/PLAN-NAVETTE-HELICOPTERES.md, H8), drawn as a set (src/a320/du/set.ts): the VEMD's two screens — the first limit the
// engine meets, what the craft and its engine are doing —, the navigator's map, its radio's and its transponder's figures, the rotor's turns, the
// altimeter's setting. From the same figures as the H145's (data.ts), its own pages (src/heli/deck130.ts).

import { type Ctx, DisplaySet, type DuDisplay } from "../../a320/du/set";
import { drawObcSurface } from "../../obc/fb-renderer";
import { obc } from "../../obc/runtime";
import { type Pages130, VEMD_PAGES } from "../deck130";
import { EC130 } from "../ec130";
import type { HeliDuData } from "./data";
import { bar, box, C, D, deg3, line, text } from "./draw";
import { clock } from "./fnd";
import { drawMap, nearFields } from "./map";

/** a VEMD screen's picture, the navigator's [px] */
const W = 1024,
  H = 780,
  GH = 560;
export type Data130 = HeliDuData & { pages: Pages130 };

/** What stops the engine first, and how near it is: 10, its limit for take-off; from `cont` on, no more than five minutes. */
export function limits(d: Pick<HeliDuData, "torque" | "sys">) {
  const L = EC130.limits;
  const of = [
    { name: "TRQ", v: (10 * d.torque[0]) / 100, cont: 10 * L.continuous },
    { name: "T4", v: (10 * d.sys.tot[0]) / 925, cont: 9.1 },
    { name: "N1", v: d.sys.n1[0] < 30 ? 0 : (10 * (d.sys.n1[0] - 30)) / 74, cont: 9.4 },
  ];
  return of.reduce((a, b) => (b.v > a.v ? b : a));
}

function drawFli(x: Ctx, d: Data130) {
  const S = d.sys;
  const F = limits(d);
  const [cx, cy, r] = [360, 400, 290];
  const a = (v: number) => (-130 + (260 * Math.min(Math.max(v, 0), 11.5)) / 11.5 - 90) * D;
  const arc = (p: number, q: number, col: string, w: number, rr = r) => {
    x.strokeStyle = col;
    x.lineWidth = w;
    x.beginPath();
    x.arc(cx, cy, rr, a(p), a(q));
    x.stroke();
  };
  arc(0, F.cont, C.white, 5);
  arc(F.cont, 10, C.yellow, 16);
  for (let v = 0; v <= 11; v++) {
    const [c, s] = [Math.cos(a(v)), Math.sin(a(v))];
    line(x, C.white, v % 2 ? 3 : 6, cx + c * (r - 4), cy + s * (r - 4), cx + c * (r - (v % 2 ? 22 : 34)), cy + s * (r - (v % 2 ? 22 : 34)));
    if (v % 2 === 0 || v === 11) text(x, String(v), cx + c * (r - 66), cy + s * (r - 66), 40);
  }
  // (10: the take-off's limit; past it, five seconds)
  const [c1, s1] = [Math.cos(a(10)), Math.sin(a(10))];
  line(x, C.red, 9, cx + c1 * (r + 16), cy + s1 * (r + 16), cx + c1 * (r - 40), cy + s1 * (r - 40));
  const on = d.engines[0];
  const [c, s] = [Math.cos(a(F.v)), Math.sin(a(F.v))];
  const col = F.v > 10.05 ? C.red : F.v > F.cont ? C.yellow : C.white;
  x.fillStyle = on ? col : C.dim;
  x.beginPath();
  x.moveTo(cx + c * (r - 10), cy + s * (r - 10));
  x.lineTo(cx + c * 60 - s * 15, cy + s * 60 + c * 15);
  x.lineTo(cx + c * 60 + s * 15, cy + s * 60 - c * 15);
  x.fill();
  box(x, cx - 84, cy - 44, 168, 88, C.box, col, 4);
  text(x, F.v.toFixed(1), cx, cy + 3, 62, col);
  text(x, "FLI", cx, cy + 130, 34, C.grey);
  if (d.onGround && d.engines[0] && S.sw.engine1 === 1) text(x, "IDLE", cx, cy + 190, 46, C.yellow);
  if (!on) text(x, S.cranking[0] ? "START" : "ENGINE OFF", cx, cy + 190, 46, S.cranking[0] ? C.cyan : C.amber);
  // ---- its three figures, the one that stops it boxed
  const rows: [string, string, string, string][] = [
    ["TRQ", d.torque[0].toFixed(0), "%", d.torque[0] > 100.5 ? C.red : d.torque[0] > 81.3 ? C.yellow : C.white],
    ["T4", String(Math.round(S.tot[0])), "°C", S.tot[0] > 925 ? C.red : S.tot[0] > 840 ? C.yellow : C.white],
    ["N1", S.n1[0].toFixed(1), "%", C.white],
  ];
  rows.forEach(([k, v, u, colour], i) => {
    const y = 130 + 122 * i;
    if (k === F.name && on) box(x, 706, y - 52, 300, 104, null, C.white, 4);
    text(x, k, 724, y, 36, C.grey, "left");
    text(x, v, 930, y, 58, colour, "right");
    text(x, u, 942, y + 6, 28, C.grey, "left");
  });
  line(x, C.line, 3, 706, 480, 1006, 480);
  text(x, "NR", 724, 530, 34, C.grey, "left");
  text(x, String(Math.round(d.nr * 3.86)), 930, 530, 54, d.nr < 97 || d.nr > 105 ? C.yellow : C.green, "right");
  text(x, "OAT", 724, 604, 34, C.grey, "left");
  text(x, `${Math.round(d.oat)} °C`, 1000, 604, 44, C.white, "right");
  // ---- what is over its limits, the worst it was
  const m = d.pages.vemd.most;
  if (m.torque || m.tot) {
    const worst = [m.torque && `TRQ ${m.torque.toFixed(0)} %`, m.tot && `T4 ${Math.round(m.tot)} °C`].filter(Boolean).join("  ");
    text(x, `OVER LIMIT  ${worst}`, W / 2, 742, 36, C.amber);
  }
}

/** the fuel in the unit asked: its figure, its unit */
export function fuelIn(kg: number, unit: "kg" | "%" | "L"): [string, string] {
  return [String(Math.round(unit === "%" ? (100 * kg) / EC130.tank : unit === "L" ? kg / 0.787 : kg)), unit];
}
/** The most it can hover with here [kg], in the ground effect and out of it: its published ceilings (3 429 m, 2 957 m at 2 500 kg), the air's
 *  density between — an estimate, no manual's chart. */
export function hoverMass(alt: number, oat: number): [number, number] {
  const sigma = (h: number, tC: number) => ((1 - 2.25577e-5 * Math.max(h, -400)) ** 5.25588 * 288.15) / (tC + 273.15);
  const here = sigma(alt, oat);
  const at = (h: number) => Math.min((2500 * here) / sigma(h, 15 - 0.0065 * h), 2500);
  return [at(3429), at(2957)];
}

function drawVehicle(x: Ctx, d: Data130) {
  const S = d.sys;
  // ---- the fuel: its tank, how long it lasts
  const [n, u] = fuelIn(d.fuel, d.pages.vemd.fuel);
  const low = d.fuel < 48;
  bar(x, 60, 110, 96, 430, d.fuel / EC130.tank, low ? C.red : C.green, [[48 / EC130.tank, C.red]]);
  text(x, "FUEL", 108, 72, 34, C.grey);
  text(x, n, 108, 588, 60, low ? C.red : C.white);
  text(x, u, 108, 640, 32, C.grey);
  const ff = S.flow[0];
  const min = ff > 20 ? (d.fuel / ff) * 60 : null;
  const rows: [string, string, string, string][] = [
    ["FLOW", ff > 5 ? String(Math.round(ff)) : "--", "kg/h", C.white],
    ["ENDURANCE", min === null ? "--" : `${Math.floor(min / 60)}:${String(Math.floor(min % 60)).padStart(2, "0")}`, "h", C.white],
    ["GEN", String(Math.round(S.amps[0])), "A", S.volts.gen[0] < 20 ? C.amber : C.white],
    ["BUS", S.volts.bus[0].toFixed(1), "V", S.volts.bus[0] < 25 ? C.amber : C.white],
    ["ENG OIL", String(Math.round(S.oilT[0])), "°C", C.white],
    ["", S.oilP[0].toFixed(1), "bar", S.oilP[0] < 1.3 ? C.red : C.white],
    ["GEARBOX", String(Math.round(S.mgb.t)), "°C", S.mgb.t > 115 ? C.red : C.white],
  ];
  rows.forEach(([k, v, unit, col], i) => {
    const y = 96 + 82 * i;
    text(x, k, 260, y, 34, C.grey, "left");
    text(x, v, 820, y, 54, col, "right");
    text(x, unit, 840, y + 5, 30, C.grey, "left");
    line(x, C.line, 2, 260, y + 41, 980, y + 41);
  });
}
function drawEngine(x: Ctx, d: Data130) {
  const S = d.sys;
  const rows: [string, string, string][] = [
    ["Engine", d.engines[0] ? (S.sw.engine1 === 1 ? "IDLE" : "FLIGHT") : S.cranking[0] ? "START" : "OFF", d.engines[0] ? C.green : C.amber],
    ["Torque", `${d.torque[0].toFixed(1)} %   ${Math.round((d.torque[0] * EC130.torque100) / 1e5)} kW`, C.white],
    ["Gas generator N1", `${S.n1[0].toFixed(1)} %`, C.white],
    ["Gas after it T4", `${Math.round(S.tot[0])} °C`, S.tot[0] > 925 ? C.red : C.white],
    ["Control", S.sw.fadecEmer1 ? "BACKUP" : "FADEC", S.sw.fadecEmer1 ? C.amber : C.green],
    ["Hydraulics", `${Math.round(S.hyd[0])}   ${Math.round(S.hyd[1])} bar`, Math.min(...S.hyd) < 60 ? C.amber : C.white],
    ["Gearbox oil", `${S.mgb.p.toFixed(1)} bar`, S.mgb.p < 1 ? C.red : C.white],
    ["Battery", `${S.volts.battery.toFixed(1)} V   ${Math.round(S.battery * 100)} %`, S.battery < 0.5 ? C.amber : C.white],
  ];
  rows.forEach(([k, v, col], i) => {
    const y = 90 + 76 * i;
    text(x, k.toUpperCase(), 50, y, 30, C.grey, "left");
    text(x, v, 980, y, 44, col, "right");
    line(x, C.line, 2, 50, y + 38, 980, y + 38);
  });
}
function drawWeight(x: Ctx, d: Data130) {
  const [ige, oge] = hoverMass(d.alt / 3.28084, d.oat);
  const rows: [string, number, string][] = [
    ["EMPTY, EQUIPPED", EC130.empty, C.white],
    ["FUEL", d.fuel, C.white],
    ["ABOARD", d.mass - d.fuel - EC130.empty, C.white],
    ["NOW", d.mass, d.mass > EC130.limits.mass ? C.red : C.green],
    ["MOST ALLOWED", EC130.limits.mass, C.white],
    ["HOVER, GROUND EFFECT", ige, d.mass > ige ? C.red : C.white],
    ["HOVER, OUT OF IT", oge, d.mass > oge ? C.amber : C.white],
  ];
  rows.forEach(([k, v, col], i) => {
    const y = 96 + 82 * i;
    text(x, k, 50, y, 32, C.grey, "left");
    text(x, String(Math.round(v)), 900, y, 52, col, "right");
    text(x, "kg", 916, y + 5, 30, C.grey, "left");
    line(x, C.line, 2, 50, y + 41, 980, y + 41);
  });
}
function drawVemd(x: Ctx, d: Data130, k: 0 | 1) {
  const V = d.pages.vemd;
  box(x, 0, 0, W, H, "#020304");
  if ((k === 0) !== V.swapped) drawFli(x, d);
  else {
    ({ VEHICLE: drawVehicle, ENGINE: drawEngine, WEIGHT: drawWeight })[V.page](x, d);
    VEMD_PAGES.forEach((p, i) => text(x, p, 300 + 212 * i, 736, 30, p === V.page ? C.cyan : C.dim));
  }
  if (V.bright < 1) box(x, 0, 0, W, H, `rgba(0, 0, 0, ${(1 - V.bright ** 1.6).toFixed(3)})`);
}

/** the Linux on-board computer's page on the navigator [px of its 1 024 × 560]: right of the frequencies (main.ts gives the pointer there) */
export const OBC_ON_GPS = { x: 274, y: 2, w: W - 276, h: GH - 4 } as const;

/** The navigator: its frequencies on the left, its page — the map, the plan, its needle's source and course. */
function drawGps(x: Ctx, d: Data130) {
  const g = d.pages.gtn[0];
  const nd = d.nd;
  box(x, 0, 0, W, GH, "#04090d");
  const L = 270;
  text(x, "COM", 18, 32, 28, C.grey, "left");
  text(x, g.com[0].toFixed(3), 18, 82, 54, C.white, "left");
  text(x, g.com[1].toFixed(3), 18, 142, 46, C.cyan, "left");
  line(x, C.line, 3, 0, 182, L, 182);
  text(x, "VLOC", 18, 214, 28, C.grey, "left");
  text(x, g.nav[0].toFixed(2), 18, 264, 54, C.white, "left");
  text(x, g.nav[1].toFixed(2), 18, 324, 46, C.cyan, "left");
  line(x, C.line, 3, 0, 364, L, 364);
  text(x, `GS ${Math.round(d.gs)}`, 18, 404, 40, C.white, "left");
  text(x, `TK ${deg3(d.track)}°`, 18, 456, 40, C.white, "left");
  const G = d.pages.gps;
  text(x, G.needle === "GPS" ? "GPS" : `OBS ${deg3(G.course)}°`, 18, 522, 40, C.green, "left");
  line(x, C.line, 3, L, 0, L, GH);
  if (g.page === "OBC") {
    const { x: l, y, w, h } = OBC_ON_GPS;
    drawObcSurface(x, obc.drawSource(), l, y, w, h, "a320", { hint: "CDI: ORDERS · RNG: PICTURE" });
    return;
  }
  if (g.page === "MAP") {
    const show = { north: false, terrain: false, traffic: true, fields: true };
    drawMap(x, d, { x: L + 2, y: 0, w: W - L - 2, h: GH, cx: 648, cy: 400, r: 350, range: g.range, ...show, size: 32 });
    text(x, `${(g.range / 1.852).toFixed(1)} NM`, 1008, 528, 34, C.white, "right");
    const P = nd && nd.active >= 0 ? nd.route[nd.active] : null;
    if (P && nd) {
      box(x, L + 2, 0, W - L - 2, 58, "rgba(8, 16, 22, 0.85)");
      text(x, P.name.slice(0, 12), 290, 30, 36, C.magenta, "left");
      const eta = d.gs > 20 ? clock((nd.dist / d.gs) * 3600) : "";
      text(x, `${nd.dist.toFixed(1)} NM  ${deg3(nd.brg)}°  ${eta}`, 1008, 30, 34, C.white, "right");
    }
    return;
  }
  const R = nd?.route ?? [];
  if (g.page === "PLAN" && R.length > 1) {
    text(x, "FLIGHT PLAN", 648, 34, 34, C.grey);
    const from = Math.max(Math.min((nd?.active ?? 0) - 1, R.length - 6), 0);
    R.slice(from, from + 6).forEach((w, i) => {
      const on = from + i === nd?.active;
      if (on) box(x, L + 12, 70 + 60 * i, W - L - 24, 56, "#221126", C.magenta, 2);
      text(x, w.name.slice(0, 16), L + 30, 99 + 60 * i, 38, on ? C.magenta : C.white, "left");
      if (on) text(x, `${nd!.dist.toFixed(1)} NM`, 990, 99 + 60 * i, 36, C.white, "right");
    });
    box(x, L + 40, 456, W - L - 80, 84, "#0f2a18", C.green, 4);
    text(x, "FLY THIS PLAN", 648, 499, 40, C.green);
    return;
  }
  text(x, g.page === "PLAN" ? "NO PLAN · NEAREST" : "NEAREST", 648, 34, 34, C.grey);
  nearFields(d, 6).forEach(({ f, km }, i) => {
    text(x, f.icao, L + 30, 99 + 72 * i, 42, C.cyan, "left");
    text(x, `${(km / 1.852).toFixed(1)} NM`, 990, 99 + 72 * i, 40, C.white, "right");
  });
}
const LED = "#ff5a24";
function drawRadio(x: Ctx, d: Data130) {
  const g = d.pages.gtn[0];
  box(x, 0, 0, W, 130, "#080303");
  text(x, g.com[0].toFixed(3), 18, 68, 66, LED, "left");
  text(x, g.com[1].toFixed(3), 300, 68, 66, LED, "left");
  line(x, LED, 4, 572, 14, 572, 116);
  text(x, g.nav[0].toFixed(2), 600, 68, 58, LED, "left");
  text(x, g.nav[1].toFixed(2), 812, 68, 58, LED, "left");
}
function drawXpdr(x: Ctx, d: Data130) {
  const X = d.pages.xpdr;
  box(x, 0, 0, W, 226, "#050505");
  if (X.mode === "OFF") return;
  text(x, X.mode, 40, 66, 58, C.amber, "left");
  if (d.sys.t < X.ident) text(x, "IDENT", 40, 160, 50, C.amber, "left");
  else if (X.mode === "ALT")
    text(
      x,
      `FL ${String(Math.max(Math.round((d.alt - (d.baro - 1013.25) * 27.3) / 100), 0)).padStart(3, "0")}`,
      40,
      160,
      50,
      C.amber,
      "left",
    );
  text(x, X.typed ? X.typed.padEnd(4, "_") : X.code, 940, 116, 170, C.amber, "right");
}
const plain = (hz: number, draw: (x: Ctx, d: Data130) => void): DuDisplay<Data130> => ({ hz, ready: () => true, draw });

export class HeliDu130 extends DisplaySet<Data130> {
  protected override wordsAt(name: string): [number, number, number] | null {
    return name.startsWith("VEMD") ? [W / 2, H / 2, 76] : name === "GPS" ? super.wordsAt(name) : null;
  }
  constructor(cells: Record<string, [number, number, number, number]>, atlas: number) {
    super(
      cells,
      {
        VEMD1: () => plain(15, (x, d) => drawVemd(x, d, 0)),
        VEMD2: () => plain(8, (x, d) => drawVemd(x, d, 1)),
        GPS: () => plain(8, drawGps),
        RADIO: () => plain(4, drawRadio),
        XPDR: () => plain(4, drawXpdr),
        NR: () =>
          plain(5, (x, d) => {
            box(x, 0, 0, 260, 120, "#040605");
            text(x, String(Math.round(d.nr * 3.86)), 246, 63, 104, "#4dff9a", "right");
          }),
        BARO: () =>
          plain(4, (x, d) => {
            box(x, 0, 0, 256, 318, "#0a0b0c");
            text(x, String(Math.round(d.baro)), 128, 162, 104);
          }),
      },
      atlas,
      Promise.resolve(),
      lit130,
      "EC130 display",
    );
  }
}
/** Whether a display has its power: the VEMD on the bus itself, each of its screens on; the others behind the avionics' switch; the altimeter's
 *  drum needs none. */
export function lit130(d: Data130, name: string): boolean {
  const o = d.pages.out;
  if (name === "BARO") return true;
  if (name === "NR") return d.bus[0];
  if (name.startsWith("VEMD")) return d.bus[0] && !o.vemd && d.pages.vemd.on[name === "VEMD1" ? 0 : 1];
  return d.power[0] && !(name === "GPS" ? o.gps : name === "RADIO" && o.radio);
}
