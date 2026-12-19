// The Atlas's lighthouses (docs/PLAN-PHARES-AAA.md PH7): the world's ~20 000 as dots from afar (the names' index), and close —
// a view a few degrees wide — each one as a nautical chart draws it: its sectors as coloured arcs on the light's side (the lists of
// lights give their bearings from seaward), their limits dashed, an all-round light's magenta flare, an unlit tower grey, its
// name and character beside it once close enough. A click picks one: the Atlas's card, from which its own card opens (GIS panel).

import { t } from "../i18n";
import { lighthouseNamesNow } from "../world/lighthouses/api";
import { COLOUR_RGB, type LightColour } from "../world/lighthouses/character";
import { type Lighthouse, loadTile, tileNow } from "../world/lighthouses/tiles";
import type { AtlasPlace } from "./atlas";
import type { ToScreen } from "./mapview";

/** the widest view [° of longitude] whose tiles are fetched and drawn as a chart (≤ ~12 tiles of 5°; the world's cache holds 48) */
export const CHART_SPAN_DEG = 12;
/** the widest view [°] whose lighthouses are named */
export const NAME_SPAN_DEG = 2.5;
const NMI = 1852;

/** A sector's arc as the canvas draws it (north up, x right, y down; clockwise): the light's side of bearings [a, b] from
 *  seaward — a + 180° to b + 180° —, its start and end angles [rad] (end > start; a whole turn when a = b). */
export function sectorAngles(sector: readonly [number, number]): [number, number] {
  const from = sector[0] + 180;
  const sweep = (((sector[1] - sector[0]) % 360) + 360) % 360 || 360;
  const a0 = ((from - 90) * Math.PI) / 180;
  return [a0, a0 + (sweep * Math.PI) / 180];
}

/** a light colour as the chart draws it (white: the charts' pale yellow, to read on the sea) */
function chartColour(c: LightColour | undefined): string {
  if (!c || c === "W") return "rgb(255, 236, 150)";
  const [r, g, b] = COLOUR_RGB[c];
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
}

/** the tiles (5° squares) a box covers, [south, west, north, east] in degrees */
export function tilesOfBox(s: number, w: number, n: number, e: number): string[] {
  const out: string[] = [];
  const e1 = e < w ? e + 360 : e;
  for (let la = Math.floor(Math.max(-90, s) / 5) * 5; la < Math.min(90, n); la += 5)
    for (let lo = Math.floor(w / 5) * 5; lo < e1; lo += 5) {
      const L = ((((lo + 180) % 360) + 360) % 360) - 180;
      out.push(`t${la}_${L}`);
    }
  return out;
}

export class AtlasLighthouseLayer {
  /** drawn (the Atlas's « Lighthouses » button) */
  on = true;
  private ears = new Set<() => void>();
  /** the lighthouses of the chart drawn last (the pick's), and whether the last draw was a chart */
  private shown: Lighthouse[] = [];
  private chart = false;
  /** the last draw's counts (the tests, data-* of the map) */
  stats = { dots: 0, lights: 0, sectors: 0, named: 0 };

  onChange(f: () => void) {
    this.ears.add(f);
    return () => this.ears.delete(f);
  }
  private told = () => {
    for (const f of this.ears) f();
  };

  /** drawn over the map: `placeAt(x, y)` the map's inverse, `worldPx` its world's width in pixels */
  draw(
    ctx: CanvasRenderingContext2D,
    to: ToScreen,
    W: number,
    H: number,
    worldPx: number,
    placeAt: (x: number, y: number) => [number, number],
  ) {
    this.stats = { dots: 0, lights: 0, sectors: 0, named: 0 };
    this.shown = [];
    this.chart = false;
    if (!this.on) return;
    const span = (W * 360) / worldPx;
    const inView = (x: number, y: number, m = 40) => x > -m && x < W + m && y > -m && y < H + m;
    if (span > CHART_SPAN_DEG) {
      const all = lighthouseNamesNow(this.told);
      if (!all) return;
      ctx.fillStyle = "rgba(255, 226, 122, 0.85)";
      const r = span > 120 ? 0.9 : 1.4;
      for (const [, , lat, lon] of all) {
        const [x, y] = to(lat, lon);
        if (!inView(x, y, 2)) continue;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
        this.stats.dots++;
      }
      return;
    }
    this.chart = true;
    const [n, w] = placeAt(0, 0);
    const [s, e] = placeAt(W, H);
    for (const k of tilesOfBox(s, w, n, e)) {
      const items = tileNow(k);
      if (!items) {
        void loadTile(k).then((x) => x.length && this.told());
        continue;
      }
      for (const l of items) {
        const [x, y] = to(l.lat, l.lon);
        if (inView(x, y)) this.shown.push(l);
      }
    }
    const pxPerM = worldPx / (2 * Math.PI * 6_378_137);
    const named = span <= NAME_SPAN_DEG && this.shown.length <= 80;
    for (const l of this.shown) {
      const [x, y] = to(l.lat, l.lon);
      const k = 1 / Math.max(0.05, Math.cos((l.lat * Math.PI) / 180));
      const lit = l.lit && l.lights.length > 0;
      let flare = false;
      for (const L of l.lights) {
        if (!L.sector) {
          flare = true;
          continue;
        }
        if (!lit) continue;
        const R = Math.min(46, Math.max(16, L.rec.r != null ? L.rec.r * NMI * pxPerM * k * 0.15 : 18));
        const [a0, a1] = sectorAngles(L.sector);
        ctx.beginPath();
        ctx.arc(x, y, R, a0, a1);
        ctx.lineWidth = L.obscured ? 1 : 3.2;
        ctx.setLineDash(L.obscured ? [3, 3] : []);
        ctx.strokeStyle = L.obscured ? "rgba(200, 205, 215, 0.6)" : chartColour(L.ch.colours[0]);
        ctx.stroke();
        // (the sector's limits, dashed from the light: the bearings a navigator reads)
        ctx.beginPath();
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = "rgba(20, 20, 30, 0.7)";
        for (const a of [a0, a1]) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(a) * R * 1.3, y + Math.sin(a) * R * 1.3);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        this.stats.sectors++;
      }
      // (an all-round light: the charts' magenta flare, pointing north-east from the light)
      if (lit && flare) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-Math.PI / 4);
        ctx.beginPath();
        ctx.ellipse(0, -8, 3.2, 8, 0, 0, 2 * Math.PI);
        ctx.fillStyle = "rgba(230, 60, 190, 0.85)";
        ctx.fill();
        ctx.restore();
      }
      // (the tower: a star when lit — its first colour —, a grey dot when not)
      ctx.beginPath();
      ctx.arc(x, y, lit ? 3.6 : 2.6, 0, 2 * Math.PI);
      ctx.fillStyle = lit ? chartColour(l.lights[0]?.ch.colours[0]) : "rgba(160, 165, 175, 0.9)";
      ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
      ctx.lineWidth = 1.4;
      ctx.fill();
      ctx.stroke();
      if (lit) this.stats.lights++;
      if (named && l.name) {
        const L = l.lights.find((q) => !q.obscured);
        const sub = L ? `${L.ch.text}${L.rangeAssumed || L.rec.r == null ? "" : ` ${L.rec.r}M`}` : t("unlit");
        ctx.font = "600 11px Rajdhani, Inter, sans-serif";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(0, 0, 0, 0.75)";
        ctx.fillStyle = "#fff4c4";
        ctx.strokeText(l.name, x + 9, y - 2);
        ctx.fillText(l.name, x + 9, y - 2);
        ctx.font = "500 10px 'JetBrains Mono', monospace";
        ctx.fillStyle = "#e9d98f";
        ctx.strokeText(sub, x + 9, y + 10);
        ctx.fillText(sub, x + 9, y + 10);
        this.stats.named++;
      }
    }
  }

  /** the lighthouse nearest a click within `tolM` [m]: the Atlas's place (its id in `lighthouse`), or null */
  pick(lat: number, lon: number, tolM: number): (AtlasPlace & { lighthouse: string }) | null {
    if (!this.on) return null;
    const c = Math.cos((lat * Math.PI) / 180);
    const dist = (la: number, lo: number) => {
      let d = lo - lon;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      return Math.hypot((la - lat) * 111_195, d * 111_195 * c);
    };
    let best: { id: string; name: string; lat: number; lon: number; detail: string } | null = null;
    let bd = tolM;
    if (this.chart) {
      for (const l of this.shown) {
        const d = dist(l.lat, l.lon);
        if (d < bd) {
          bd = d;
          const L = l.lights.find((q) => !q.obscured);
          best = { id: l.id, name: l.name || t("Lighthouse"), lat: l.lat, lon: l.lon, detail: L ? L.ch.text : t("unlit") };
        }
      }
    } else
      for (const [id, name, la, lo] of lighthouseNamesNow() ?? []) {
        const d = dist(la, lo);
        if (d < bd) [bd, best] = [d, { id, name: name || t("Lighthouse"), lat: la, lon: lo, detail: t("Lighthouse") }];
      }
    return best
      ? { body: "earth", lat: best.lat, lon: best.lon, name: best.name, detail: best.detail, kind: "lighthouse", lighthouse: best.id }
      : null;
  }
}
