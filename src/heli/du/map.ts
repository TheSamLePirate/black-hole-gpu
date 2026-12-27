// The H145's maps (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): the navigation display — the craft low in it, ahead most of it — and the digital map,
// the craft in its middle; under both the ground coloured by the height left over it (relief.ts), over it the airfields and their runways, the
// plan, the traffic, the way flown. A touch navigator's map is the same, smaller (gtn.ts).

import type { Ctx } from "../../a320/du/set";
import { gcDist } from "../../game/flightplan";
import { geoidN } from "../../system/geoid-grid";
import type { HeliDuData } from "./data";
import { box, C, clipped, D, deg3, line, poly, text } from "./draw";
import { clock } from "./fnd";
import { N, type Relief, reliefImage } from "./relief";

const KM = 111.2;
/** the ground's picture: made again as the grid is read, as the craft climbs, not every frame */
class ReliefPicture {
  private canvas: OffscreenCanvas | null = null;
  private img: ImageData | null = null;
  private key = "";
  of(R: Relief, height: number): OffscreenCanvas {
    this.canvas ??= new OffscreenCanvas(N, N);
    const ctx = this.canvas.getContext("2d")!;
    this.img ??= ctx.createImageData(N, N);
    const key = `${R.lat},${R.lon},${R.half},${R.rows},${Math.round(height / 8)}`;
    if (key !== this.key) {
      this.key = key;
      reliefImage(R, height, geoidN((R.lat * Math.PI) / 180, (R.lon * Math.PI) / 180), this.img.data);
      ctx.putImageData(this.img, 0, 0);
    }
    return this.canvas;
  }
}
const PICTURE = new ReliefPicture();

export interface MapView {
  /** its window [px], the craft's place in it, the pixels of its range, the range [km] */
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  r: number;
  range: number;
  north: boolean;
  terrain: boolean;
  traffic: boolean;
  fields: boolean;
  /** its texts' size [px] */
  size: number;
}

export function drawMap(x: Ctx, d: HeliDuData, v: MapView) {
  const k = v.r / v.range;
  const up = v.north ? 0 : d.heading;
  const c = Math.cos(d.lat * D);
  const [s0, c0] = [Math.sin(up * D), Math.cos(up * D)];
  /** a place [km east, north of the craft] on the picture */
  const on = (e: number, n: number): [number, number] => [v.cx + (e * c0 - n * s0) * k, v.cy - (e * s0 + n * c0) * k];
  const at = (lat: number, lon: number) => on((lon - d.lon) * KM * c, (lat - d.lat) * KM);
  clipped(x, v.x, v.y, v.w, v.h, () => {
    box(x, v.x, v.y, v.w, v.h, "#03060a");
    const R = v.terrain ? d.relief : null;
    if (R) {
      const h = d.alt / 3.28084 - (d.baro - 1013.25) * 8.32 + geoidN(d.lat * D, d.lon * D);
      x.save();
      x.translate(...at(R.lat, R.lon));
      x.rotate(-up * D);
      x.imageSmoothingEnabled = true;
      const s = 2 * R.half * k;
      x.drawImage(PICTURE.of(R, h), -s / 2, -s / 2, s, s);
      x.restore();
    }
    // (the range's rings, the half one)
    x.strokeStyle = "rgba(255, 255, 255, 0.55)";
    x.lineWidth = 2;
    for (const q of [1, 0.5]) {
      x.beginPath();
      x.arc(v.cx, v.cy, v.r * q, 0, 7);
      x.stroke();
    }
    const nm = v.range / 1.852;
    text(x, `${nm < 10 ? nm.toFixed(1) : Math.round(nm)}`, v.cx + v.r * 0.72, v.cy - v.r * 0.72, v.size * 0.85, C.white);
    // (the rose: a tick each thirty degrees, the four letters)
    for (let a = 0; a < 360; a += 30) {
      const q = (a - up) * D;
      const [s, cc] = [Math.sin(q), -Math.cos(q)];
      line(x, C.white, 2, v.cx + s * v.r, v.cy + cc * v.r, v.cx + s * (v.r - 10), v.cy + cc * (v.r - 10));
      const n = { 0: "N", 90: "E", 180: "S", 270: "W" }[a];
      if (n) text(x, n, v.cx + s * (v.r - 24), v.cy + cc * (v.r - 24), v.size, a ? C.white : C.yellow);
    }
    const nd = d.nd;
    if (nd && v.fields)
      for (const f of nd.fields) {
        const [px, py] = at(f.lat, f.lon);
        if (px < v.x - 40 || px > v.x + v.w + 40 || py < v.y - 40 || py > v.y + v.h + 40) continue;
        for (const [a, b, e, g] of f.rwys) line(x, "#e8edf0", Math.max(0.045 * k, 2.5), ...at(a, b), ...at(e, g));
        if (f.major || v.range <= 15 || !f.rwys.length) {
          x.strokeStyle = C.cyan;
          x.lineWidth = 2;
          x.beginPath();
          x.arc(px, py, 8, 0, 7);
          x.stroke();
          text(x, f.icao, px + 14, py - 14, v.size * 0.85, C.cyan, "left");
        }
      }
    if (nd && nd.route.length > 1) {
      x.strokeStyle = nd.nav || d.go ? C.magenta : C.white;
      x.lineWidth = 3.5;
      x.beginPath();
      nd.route.forEach((w, i) => {
        const p = at(w.lat, w.lon);
        if (i) x.lineTo(...p);
        else x.moveTo(...p);
      });
      x.stroke();
      nd.route.forEach((w, i) => {
        const [px, py] = at(w.lat, w.lon);
        const col = i === nd.active ? C.magenta : C.white;
        poly(x, "#000", null, px, py - 9, px + 9, py, px, py + 9, px - 9, py);
        x.lineWidth = 2.5;
        poly(x, null, col, px, py - 9, px + 9, py, px, py + 9, px - 9, py);
        text(x, w.name.slice(0, 10), px + 15, py + 14, v.size * 0.85, col, "left");
      });
    }
    if (nd && v.traffic)
      for (const t of nd.traffic) {
        const [px, py] = on(t.e * 1.852, t.n * 1.852);
        const col = t.level === "RA" ? C.red : t.level === "TA" ? C.amber : C.white;
        x.lineWidth = 2;
        poly(x, t.level === "other" ? null : col, col, px, py - 9, px + 8, py, px, py + 9, px - 8, py);
        const z = Math.round(t.dz / 100);
        text(x, `${z >= 0 ? "+" : "-"}${String(Math.abs(z)).padStart(2, "0")}`, px, py + (z >= 0 ? -20 : 20), v.size * 0.75, col);
      }
    // (its track, ten minutes long at the most; the craft)
    const turn = v.north ? d.heading : 0;
    if (d.gs > 5) {
      const q = (d.track - up) * D;
      const l = Math.min((d.gs * 1.852 * k) / 30, v.r);
      line(x, C.green, 2.5, v.cx, v.cy, v.cx + Math.sin(q) * l, v.cy - Math.cos(q) * l);
    }
    x.save();
    x.translate(v.cx, v.cy);
    x.rotate(turn * D);
    line(x, C.yellow, 5, 0, -16, 0, 22);
    line(x, C.yellow, 5, -9, 22, 9, 22);
    x.strokeStyle = C.yellow;
    x.lineWidth = 3;
    x.beginPath();
    x.arc(0, -6, 17, 0, 7);
    x.stroke();
    x.restore();
  });
}

/** The two map pages of a tall display: `mid` the digital map (the craft in its middle). */
export function drawMapPage(
  x: Ctx,
  d: HeliDuData,
  m: { range: number; north: boolean; terrain: boolean; traffic: boolean; fields: boolean },
  mid: boolean,
) {
  const v = { x: 64, y: 62, w: 628, h: 898 };
  const cy = mid || m.north ? 510 : 740;
  drawMap(x, d, { ...v, ...m, cx: 378, cy, r: mid || m.north ? 290 : 540, size: 25 });
  box(x, v.x, v.y, v.w, v.h, null, C.line, 2);
  // ---- the heading, over; the point flown to; the wind; the colours' key
  if (!m.north) {
    box(x, 334, 70, 88, 40, C.box, C.white);
    text(x, deg3(d.heading), 378, 91, 30);
  }
  text(x, `GS ${Math.round(d.gs)}`, 76, 84, 23, C.white, "left");
  if (d.wind && d.wind.kt > 0.5) text(x, `${deg3(d.wind.from)}/${Math.round(d.wind.kt)}`, 76, 112, 23, C.white, "left");
  const nd = d.nd;
  const P = nd && nd.active >= 0 ? nd.route[nd.active] : null;
  if (P && nd) {
    text(x, P.name.slice(0, 10), 680, 84, 24, C.magenta, "right");
    text(x, `${nd.dist < 10 ? nd.dist.toFixed(1) : Math.round(nd.dist)} NM  ${deg3(nd.brg)}°`, 680, 112, 22, C.white, "right");
    if (d.gs > 20) text(x, clock((nd.dist / d.gs) * 3600), 680, 140, 22, C.white, "right");
  }
  if (m.terrain) {
    const say: [string, string][] = [
      ["#be160e", "ABOVE"],
      ["#cd6000", "< 100 ft"],
      ["#968a0a", "< 500 ft"],
      ["#22681e", "< 1000 ft"],
    ];
    say.forEach(([col, s], k) => {
      box(x, 76, 936 - 24 * k, 22, 18, col);
      text(x, s, 106, 946 - 24 * k, 17, C.white, "left");
    });
    const hit = d.relief && lowAhead(d);
    if (hit) text(x, "TERRAIN AHEAD", 378, 150, 32, C.red);
  }
}
/** Whether the ground within a minute ahead stands over the craft. */
export function lowAhead(d: HeliDuData): boolean {
  const R = d.relief;
  if (!R || d.gs < 40) return false;
  const h = d.alt / 3.28084 - (d.baro - 1013.25) * 8.32 + geoidN(d.lat * D, d.lon * D);
  const km = (d.gs * 1.852) / 60;
  for (let q = 0.1; q <= 1; q += 0.1) {
    const lat = d.lat + (Math.cos(d.track * D) * km * q) / KM,
      lon = d.lon + (Math.sin(d.track * D) * km * q) / KM / Math.cos(d.lat * D);
    const j = Math.floor(((1 - ((lat - R.lat) * KM) / R.half) / 2) * N),
      i = Math.floor(((1 + ((lon - R.lon) * KM * Math.cos(R.lat * D)) / R.half) / 2) * N);
    if (i < 0 || j < 0 || i >= N || j >= N) continue;
    if (R.h[j * N + i]! > h + (Math.min(d.vs, 0) / 196.85) * 60 * q) return true;
  }
  return false;
}
/** the fields a navigator lists: the nearest first, their way and distance */
export function nearFields(d: HeliDuData, n: number) {
  return (d.nd?.fields ?? [])
    .map((f) => ({ f, km: gcDist(d, f) / 1000 }))
    .sort((a, b) => a.km - b.km)
    .slice(0, n);
}
