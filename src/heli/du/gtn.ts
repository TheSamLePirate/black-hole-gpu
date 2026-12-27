// The H145's two touch navigators (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): their map, the flight plan, the radio — a touch on their glass
// (pages.ts touchGtn), their knobs.

import type { Ctx } from "../../a320/du/set";
import type { HeliDuData } from "./data";
import { box, C, deg3, line, text } from "./draw";
import { clock } from "./fnd";
import { drawMap, nearFields } from "./map";
import { NAV_PAGES } from "./pages";

const S = 1024;
export function drawGtn(x: Ctx, d: HeliDuData, k: 0 | 1) {
  const g = d.pages.gtn[k];
  box(x, 0, 0, S, S, "#04090d");
  // ---- over: the frequencies, the way to go
  box(x, 0, 0, S, 118, "#0c1a24");
  text(x, "COM", 28, 34, 28, C.grey, "left");
  text(x, g.com[0].toFixed(3), 28, 80, 46, C.green, "left");
  text(x, g.com[1].toFixed(3), 236, 80, 36, C.cyan, "left");
  text(x, "NAV", 430, 34, 28, C.grey, "left");
  text(x, g.nav[0].toFixed(2), 430, 80, 46, C.green, "left");
  text(x, g.nav[1].toFixed(2), 610, 80, 36, C.cyan, "left");
  text(x, "GS", 800, 34, 28, C.grey, "left");
  text(x, `${Math.round(d.gs)} kt`, 800, 80, 40, C.white, "left");
  if (g.page === "MAP") {
    drawMap(x, d, {
      x: 0,
      y: 118,
      w: S,
      h: 772,
      cx: 512,
      cy: 600,
      r: 400,
      range: g.range,
      north: false,
      terrain: true,
      traffic: true,
      fields: true,
      size: 34,
    });
    for (const [s, y] of [
      ["+", 385],
      ["−", 540],
    ] as const) {
      box(x, 868, y - 62, 132, 124, "rgba(12, 26, 36, 0.86)", C.cyan, 3);
      text(x, s, 934, y, 84, C.white);
    }
    text(x, `${(g.range / 1.852).toFixed(1)} NM`, 934, 648, 34, C.white);
    text(x, `${deg3(d.heading)}°`, 90, 170, 46, C.white);
  } else if (g.page === "PLAN") {
    const nd = d.nd;
    const R = nd?.route ?? [];
    text(x, "FLIGHT PLAN", 512, 160, 40, C.white);
    line(x, C.line, 3, 30, 192, S - 30, 192);
    if (R.length > 1) {
      const from = Math.max(Math.min((nd?.active ?? 0) - 1, R.length - 7), 0);
      R.slice(from, from + 7).forEach((w, i) => {
        const on = from + i === nd?.active;
        const y = 236 + 68 * i;
        if (on) box(x, 24, y - 32, S - 48, 62, "#221126", C.magenta, 2);
        text(x, w.name.slice(0, 16), 50, y, 42, on ? C.magenta : C.white, "left");
        if (on)
          text(
            x,
            `${nd!.dist.toFixed(1)} NM  ${deg3(nd!.brg)}°  ${d.gs > 20 ? clock((nd!.dist / d.gs) * 3600) : ""}`,
            S - 44,
            y,
            36,
            C.white,
            "right",
          );
      });
    } else {
      text(x, "NEAREST", 50, 232, 32, C.grey, "left");
      nearFields(d, 6).forEach(({ f, km }, i) => {
        text(x, f.icao, 50, 290 + 66 * i, 42, C.cyan, "left");
        text(x, `${(km / 1.852).toFixed(1)} NM`, S - 44, 290 + 66 * i, 38, C.white, "right");
      });
    }
    box(x, 60, 752, S - 120, 112, "#0f2a18", R.length > 1 ? C.green : C.dim, 4);
    text(x, R.length > 1 ? "FLY THIS PLAN" : "NO PLAN", 512, 810, 44, R.length > 1 ? C.green : C.dim);
  } else {
    for (const [name, f, y] of [
      ["COM", g.com, 130],
      ["NAV", g.nav, 500],
    ] as const) {
      box(x, 40, y + 16, S - 80, 330, "#0b161e", C.line, 3);
      const n = name === "COM" ? 3 : 2;
      text(x, name, 80, y + 62, 40, C.grey, "left");
      text(x, f[0].toFixed(n), 300, y + 170, 84, C.green);
      text(x, "⇄", 512, y + 170, 80, C.white);
      text(x, f[1].toFixed(n), 740, y + 170, 72, C.cyan);
      text(x, "TOUCH TO SWAP", 512, y + 296, 28, C.grey);
    }
  }
  // ---- under: the pages
  NAV_PAGES.forEach((p, i) => {
    const w = S / 3;
    const on = p === g.page;
    box(x, i * w + 6, 898, w - 12, 118, on ? "#173547" : "#0c1a24", on ? C.cyan : C.line, 3);
    text(x, { MAP: "MAP", PLAN: "PLAN", COM: "RADIO" }[p], i * w + w / 2, 958, 44, on ? C.white : C.grey);
  });
}
