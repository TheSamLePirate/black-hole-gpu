// The H145's vehicle display (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): what is wrong, then the engines — their torque, the heat of their gas, its
// speed, their oil, what they drink —, the gearbox's oil, the hydraulics, the fuel in its three tanks, the current, the weights.

import type { Ctx } from "../../a320/du/set";
import { SUPPLY } from "../systems";
import { H145 } from "../h145";
import type { HeliDuData } from "./data";
import { bar, box, C, dial, line, text, W } from "./draw";

/** what is said, the worst first: [its words, warning or caution] */
export function messages(d: HeliDuData): [string, "red" | "amber"][] {
  const S = d.sys;
  const out: [string, "red" | "amber"][] = [];
  const red = (s: string) => out.push([s, "red"]);
  const amb = (s: string) => out.push([s, "amber"]);
  for (const k of [0, 1] as const) if (S.fire[k]) red(`ENG ${k + 1} FIRE`);
  if (d.nr < 94) red("ROTOR RPM LOW");
  if (d.nr > 109) red("ROTOR RPM HIGH");
  if (S.mgb.p < 1) red("MGB OIL PRESS");
  for (const k of [0, 1] as const) if (S.supply[k] < 24) red(`FUEL ${k + 1} LOW`);
  for (const k of [0, 1] as const) if (!d.engines[k]) red(`ENG ${k + 1} FAIL`);
  for (const k of [0, 1] as const) if (S.sw[k ? "engine2" : "engine1"] === 1) amb(`ENG ${k + 1} IDLE`);
  if (S.sw.training) amb("TRAINING");
  for (const k of [0, 1] as const) if (S.volts.gen[k] < 20) amb(`GEN ${k + 1} DISCON`);
  if (!S.sw.battery) amb("BAT DISCON");
  else if (S.battery < 0.5) amb("BAT DISCHARGE");
  for (const k of [0, 1] as const) if (S.hyd[k] < 60) amb(`HYD ${k + 1} PRESS`);
  if (!S.sw.transferAft && !S.sw.transferFwd) amb("FUEL XFER OFF");
  for (const k of [0, 1] as const) if (S.sw[k ? "fadecEmer2" : "fadecEmer1"]) amb(`FADEC ${k + 1} EMER`);
  if (d.oat < 4 && !(S.sw.pitotHeat1 && S.sw.pitotHeat2)) amb("PITOT HEAT OFF");
  if (d.mode === "off") amb("AP OFF");
  if (d.doors.some((v) => v > 0.02)) amb("DOORS");
  if (S.sw.elt) amb("ELT ON");
  return out;
}

const pair = (x: Ctx, y: number, name: string, a: string, b: string, ca: string = C.white, cb: string = C.white) => {
  text(x, a, 318, y, 26, ca, "right");
  text(x, name, 378, y, 19, C.grey);
  text(x, b, 438, y, 26, cb, "left");
};

export function drawVms(x: Ctx, d: HeliDuData) {
  const S = d.sys;
  // ---- what is wrong: six lines at most, two columns
  box(x, 10, 62, W - 20, 116, C.box, C.line);
  const M = messages(d);
  M.slice(0, 8).forEach(([s, k], i) =>
    text(x, s, i % 2 ? 396 : 26, 82 + 27 * Math.floor(i / 2), 22, k === "red" ? C.red : C.amber, "left"),
  );
  if (!M.length) text(x, "NO FAULT", W / 2, 120, 24, C.dim);
  // ---- the engines: torque, heat, the gas's speed
  const one = d.engines[0] !== d.engines[1];
  const full = one ? 160 : 110;
  const lim = one ? H145.limits.oei30s : H145.limits.takeoff;
  const cont = one ? H145.limits.oeiContinuous : H145.limits.continuous;
  for (const k of [0, 1] as const) {
    const cx = k ? 632 : 124;
    const q = d.torque[k];
    const over = q > lim * 100 + 1;
    dial(x, {
      ...{ cx, cy: 302, r: 80, a0: -130, a1: 130, v: q / full },
      bands: [
        [(cont * 100) / full, (lim * 100) / full, C.yellow],
        [(lim * 100) / full, (lim * 100 + 3) / full, C.red],
      ],
      col: d.engines[k] ? C.white : C.dim,
    });
    text(x, q.toFixed(0), cx, 342, 40, over ? C.red : q > cont * 100 + 0.5 ? C.yellow : C.white);
    text(x, "TRQ %", cx, 372, 17, C.grey);
    text(x, `ENG ${k + 1}`, cx, 200, 22, d.engines[k] ? C.green : C.amber);
  }
  const hot = (v: number) => (v > 925 ? C.red : v > 840 ? C.yellow : C.white);
  pair(x, 262, "TOT °C", String(Math.round(S.tot[0])), String(Math.round(S.tot[1])), hot(S.tot[0]), hot(S.tot[1]));
  pair(x, 300, "N1 %", S.n1[0].toFixed(1), S.n1[1].toFixed(1));
  text(x, "NR", 378, 344, 19, C.grey);
  text(x, `${d.nr.toFixed(0)} %`, 378, 376, 32, d.nr < 94 || d.nr > 108.5 ? C.red : C.green);
  line(x, C.line, 2, 12, 410, W - 12, 410);
  pair(x, 438, "OIL °C", String(Math.round(S.oilT[0])), String(Math.round(S.oilT[1])));
  pair(
    x,
    472,
    "OIL bar",
    S.oilP[0].toFixed(1),
    S.oilP[1].toFixed(1),
    S.oilP[0] < 1.5 ? C.amber : C.white,
    S.oilP[1] < 1.5 ? C.amber : C.white,
  );
  pair(x, 506, "FF kg/h", String(Math.round(S.flow[0] / 5) * 5), String(Math.round(S.flow[1] / 5) * 5));
  text(x, "MGB", 90, 438, 19, C.grey);
  text(x, `${Math.round(S.mgb.t)} °C`, 90, 472, 24);
  text(x, `${S.mgb.p.toFixed(1)} bar`, 90, 506, 24, S.mgb.p < 1 ? C.red : C.white);
  text(x, "HYD bar", 666, 438, 19, C.grey);
  S.hyd.forEach((p, k) => text(x, String(Math.round(p)), 666, 472 + 34 * k, 24, p < 60 ? C.amber : C.white));
  line(x, C.line, 2, 12, 534, W - 12, 534);
  // ---- the fuel: the two supply tanks, the main one between
  const main = Math.max(d.fuel - S.supply[0] - S.supply[1], 0);
  const low = (v: number) => (v < 24 ? C.red : C.green);
  bar(x, 96, 584, 54, 140, S.supply[0] / SUPPLY[0], low(S.supply[0]), [[24 / SUPPLY[0], C.red]]);
  bar(x, 230, 584, 130, 140, main / 429, C.green);
  bar(x, 440, 584, 54, 140, S.supply[1] / SUPPLY[1], low(S.supply[1]), [[24 / SUPPLY[1], C.red]]);
  text(x, String(Math.round(S.supply[0])), 123, 748, 24);
  text(x, String(Math.round(main)), 295, 748, 24);
  text(x, String(Math.round(S.supply[1])), 467, 748, 24);
  text(x, "SUPPLY 1", 123, 564, 16, C.grey);
  text(x, "MAIN", 295, 564, 16, C.grey);
  text(x, "SUPPLY 2", 467, 564, 16, C.grey);
  for (const [k, px, on] of [
    [0, 190, S.sw.transferAft],
    [1, 400, S.sw.transferFwd],
  ] as const) {
    // (a pump: its arrow, green while it runs)
    const run = on > 0 && d.bus[k];
    const col = run ? C.green : C.amber;
    x.strokeStyle = col;
    x.lineWidth = 3;
    x.beginPath();
    x.arc(px, 690, 17, 0, 7);
    x.stroke();
    text(x, k ? "→" : "←", px, 690, 24, col);
  }
  text(x, `${Math.round(d.fuel)} kg`, 640, 610, 36, C.white);
  text(x, "FUEL", 640, 578, 17, C.grey);
  const ff = S.flow[0] + S.flow[1];
  text(x, ff > 30 ? `${Math.floor((d.fuel / ff) * 60)} min` : "--", 640, 668, 28);
  text(x, "ENDURANCE", 640, 698, 16, C.grey);
  line(x, C.line, 2, 12, 776, W - 12, 776);
  // ---- the current
  const V = S.volts;
  const cell = (px: number, name: string, a: string, b: string, ok: boolean) => {
    box(x, px, 796, 136, 88, C.box, ok ? C.green : C.amber, 2);
    text(x, name, px + 68, 814, 17, C.grey);
    text(x, a, px + 68, 840, 24);
    text(x, b, px + 68, 868, 20, C.grey);
  };
  cell(22, "GEN 1", `${V.gen[0].toFixed(1)} V`, `${Math.round(S.amps[0])} A`, V.gen[0] > 20);
  cell(166, "BUS 1", `${V.bus[0].toFixed(1)} V`, S.sw.busTie1 ? "TIED" : "OPEN", V.bus[0] > 20);
  cell(310, "BATTERY", `${V.battery.toFixed(1)} V`, `${Math.round(S.battery * 100)} %`, S.sw.battery > 0 && S.battery > 0.5);
  cell(454, "BUS 2", `${V.bus[1].toFixed(1)} V`, S.sw.busTie2 ? "TIED" : "OPEN", V.bus[1] > 20);
  cell(598, "GEN 2", `${V.gen[1].toFixed(1)} V`, `${Math.round(S.amps[1])} A`, V.gen[1] > 20);
  // ---- the weights
  text(x, `MASS ${Math.round(d.mass)} kg`, 26, 926, 23, d.mass > H145.limits.mass ? C.red : C.white, "left");
  text(x, `MAX ${H145.limits.mass}`, 270, 926, 19, C.grey, "left");
  text(x, `OAT ${Math.round(d.oat)} °C`, W - 26, 926, 23, C.white, "right");
  const lights = [
    S.sw.beacon && "A-COLL",
    S.sw.position && "POS",
    S.sw.strobe && "STROBE",
    S.sw.hisl && "HISL",
    S.sw.wiper && "WIPER",
  ].filter(Boolean);
  text(x, lights.join("   "), 26, 960, 19, C.green, "left");
}
