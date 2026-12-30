// The drone's tactical map (PLAN-DRONE-SIM-AAA DS13 — Sam's choices of 11 Dec 2026: a small map in a corner of the OSD, M full
// screen, the trace on the map alone): centred on the drone, heading up, the game's chart under it (ui/chart/ground.ts — the flight map's:
// the relief, the houses, the streets' names upright), the trace coloured by its height over its take-off, the home (H),
// a race's gates (the next one lit), the room's other drones, the north, the range and the tiles' credit. Its range steps are a
// drone's: 50 m to 2 km from the centre to the nearer edge (settings.droneMapRange; the pad's D-pad ← →).
//
// The drawing's geometry is pure (droneMapAt, heightColour, stepRange — tests/dronesim-map.test.ts); the canvas only paints it.

import { mercX, mercY, metresPerPx } from "../chart/mercator";
import { NEXT_GATE_RGB } from "../drone/gate-model";
import { numLocale, t } from "../i18n";
import { ChartGround, Placer } from "./chart/ground";
import { ChartView } from "./chart/view";
import type { Units } from "./unitsys";

/** The ranges: the centre to the nearer edge [m]. */
export const DRONE_MAP_RANGES = [50, 100, 200, 500, 1000, 2000] as const;

/** One point of the trace: where [° geodetic] and its height over the take-off [m]. */
export interface DroneTracePoint {
  lat: number;
  lon: number;
  h: number;
}

/** What the map draws (controller/droneflight.ts droneMapData; the room's drones added by main.ts). */
export interface DroneMapData {
  /** the drone [° geodetic], its heading [rad, clockwise from true north] */
  lat: number;
  lon: number;
  hdg: number;
  trail: readonly DroneTracePoint[];
  /** where it was set down (its relaunch's place) */
  home: { lat: number; lon: number } | null;
  /** a race's or a lesson's gates: centre [°], the way through [° from north], width [m], the next to pass */
  gates: { lat: number; lon: number; hdg: number; w: number; next: boolean }[];
  /** the room's other drones */
  others: { lat: number; lon: number; name: string }[];
}

/** A distance on the OSD and its map, in the units shown: metres (feet) under a kilometre, else kilometres (nautical miles). */
export function mapDistance(m: number, u: Units): string {
  return m < 1000 ? `${Math.round(u.alt(m))}${u.altName}` : `${u.dist(m).toFixed(m < 10_000 ? 2 : 1)}${u.distName}`;
}

/** The trace's step [s of flight] and its longest [points: 10 minutes at 10 a second]. */
export const TRACE_EVERY_S = 0.1;
export const TRACE_MAX = 6000;

/** A point added to the trace unless the drone moved less than `minM` [m] across the ground and less than a metre up or down since
 *  the last (a hover adds nothing; a climb in place keeps its colour true); the oldest dropped past TRACE_MAX. Pure but for the
 *  array. */
export function addTracePoint(trail: DroneTracePoint[], p: DroneTracePoint, minM = 0.3): boolean {
  const q = trail[trail.length - 1];
  if (q) {
    const k = 111_195;
    const dn = (p.lat - q.lat) * k,
      de = (p.lon - q.lon) * k * Math.cos((p.lat * Math.PI) / 180);
    if (Math.hypot(dn, de) < minM && Math.abs(p.h - q.h) < 1) return false;
  }
  trail.push(p);
  if (trail.length > TRACE_MAX) trail.splice(0, trail.length - TRACE_MAX);
  return true;
}

/** The range after `n` steps from `m` (the nearest step first; held at the ends). */
export function stepRange(m: number, n: number): number {
  let i = 0;
  for (let k = 1; k < DRONE_MAP_RANGES.length; k++) if (Math.abs(DRONE_MAP_RANGES[k]! - m) < Math.abs(DRONE_MAP_RANGES[i]! - m)) i = k;
  return DRONE_MAP_RANGES[Math.max(0, Math.min(DRONE_MAP_RANGES.length - 1, i + n))]!;
}

/** The trace's colour for a height over the take-off [m]: on the ground green, up to 120 m (the open category's ceiling) through
 *  yellow to red; below the take-off blue. */
export function heightColour(h: number): string {
  if (h < -0.5) return "rgb(90, 170, 255)";
  const k = Math.max(0, Math.min(1, h / 120));
  const r = Math.round(80 + 175 * Math.min(1, 2 * k)),
    g = Math.round(230 - 150 * Math.max(0, 2 * k - 1));
  return `rgb(${r}, ${g}, 70)`;
}

/** The projection: a point [°] onto the map [px] about its centre (cx, cy), at `S` pixels the Mercator turn, turned by `rot`
 *  [rad] (heading up: −hdg). Pure. */
export function droneMapAt(
  lat: number,
  lon: number,
  c: { lat: number; lon: number },
  S: number,
  rot: number,
  cx: number,
  cy: number,
): [number, number] {
  let dx = (mercX(lon) - mercX(c.lon)) * S;
  if (dx > S / 2) dx -= S;
  if (dx < -S / 2) dx += S;
  const dy = (mercY(lat) - mercY(c.lat)) * S;
  const cs = Math.cos(rot),
    sn = Math.sin(rot);
  return [cx + dx * cs - dy * sn, cy + dx * sn + dy * cs];
}

/** The scale: pixels the Mercator turn for a range [m] over a half-size [px] at a latitude [°]. */
export function droneMapScale(rangeM: number, halfPx: number, lat: number): number {
  const z = Math.log2(metresPerPx(lat, 0) / (rangeM / halfPx));
  return 256 * 2 ** z;
}

export class DroneMap {
  readonly root: HTMLDivElement;
  private cv: HTMLCanvasElement;
  private ground = new ChartGround();
  private view = new ChartView();
  private put = new Placer();
  private painted = 0;
  private label: HTMLDivElement;
  private last: DroneMapData | null = null;
  private lastU: Units | null = null;
  private at = 0;
  /** full screen (M) or in the OSD's corner */
  big = false;
  rangeM = 200;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "dosd-map";
    this.root.dataset.testid = "drone-map";
    this.cv = document.createElement("canvas");
    this.label = document.createElement("div");
    this.label.className = "dosd-map-range";
    const credit = document.createElement("div");
    credit.className = "dosd-map-credit";
    credit.textContent = this.ground.credit;
    this.root.append(this.cv, this.label, credit);
    parent.append(this.root);
    this.view.follow = false;
    this.ground.onLoad = () => this.paint();
  }

  /** Shown or hidden (the setting, the pad's L3), full screen or not (M). */
  set(shown: boolean, big: boolean) {
    this.root.hidden = !shown;
    if (big !== this.big) {
      this.big = big;
      this.root.classList.toggle("big", big);
      this.at = 0;
    }
  }

  /** Drawn at most 15 times a second in the corner, 30 full screen. */
  update(now: number, d: DroneMapData, u: Units, rangeM: number) {
    if (this.root.hidden) return;
    if (now - this.at < (this.big ? 33 : 66) && rangeM === this.rangeM) return;
    this.at = now;
    this.last = d;
    this.lastU = u;
    this.rangeM = rangeM;
    this.paint();
  }

  private paint() {
    const d = this.last,
      U = this.lastU;
    if (!d || !U || this.root.hidden) return;
    const cv = this.cv;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(40, this.root.clientWidth),
      h = Math.max(40, this.root.clientHeight);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const c = cv.getContext("2d");
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = "#05090e";
    c.fillRect(0, 0, w, h);
    const cx = w / 2,
      cy = h / 2;
    const half = Math.min(w, h) / 2;
    const S = droneMapScale(this.rangeM, half, d.lat);
    const z = Math.log2(S / 256);
    const rot = -d.hdg;
    const at = (lat: number, lon: number) => droneMapAt(lat, lon, d, S, rot, cx, cy);
    // the ground turned about the centre, its names upright, none under the drone (drawn again 15 times a second: what fades in does)
    const V = this.view;
    V.w = w;
    V.h = h;
    V.look(d.lat, d.lon, z, rot);
    const now = performance.now();
    this.ground.lang = numLocale() === "fr-FR" ? "fr" : "en";
    this.ground.draw(c, V, dpr, now);
    this.put.clear();
    this.put.take(cx - 14, cy - 14, cx + 14, cy + 14);
    this.ground.names(c, V, this.put, Math.min(0.2, (now - this.painted) / 1000), {
      few: !this.big,
      alt: (m) => `${Math.round(U.alt(m))}`,
    });
    this.painted = now;
    // the range: a ring at half
    c.strokeStyle = "rgba(95, 210, 255, 0.3)";
    c.lineWidth = 1;
    c.beginPath();
    c.arc(cx, cy, half * 0.5, 0, 2 * Math.PI);
    c.stroke();
    // the gates: a bar across the way through, the next one lit
    for (const g of d.gates) {
      const [x, y] = at(g.lat, g.lon);
      const a = (g.hdg * Math.PI) / 180 + rot;
      const L = Math.max(4, (g.w / this.rangeM) * half * 0.5);
      c.strokeStyle = g.next ? `rgb(${NEXT_GATE_RGB.join(", ")})` : "rgba(255, 140, 60, 0.75)";
      c.lineWidth = g.next ? 3 : 2;
      c.beginPath();
      c.moveTo(x - Math.cos(a) * L, y - Math.sin(a) * L);
      c.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L);
      c.stroke();
    }
    // the trace: its segments coloured by the height, fading into the past
    const T = d.trail;
    c.lineWidth = this.big ? 3 : 2.2;
    c.lineCap = "round";
    for (let k = 1; k < T.length; k++) {
      const a = T[k - 1]!,
        b = T[k]!;
      const [x0, y0] = at(a.lat, a.lon);
      const [x1, y1] = at(b.lat, b.lon);
      c.globalAlpha = 0.3 + 0.7 * (k / T.length);
      c.strokeStyle = heightColour(b.h);
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
    }
    c.globalAlpha = 1;
    // the home: an H in a ring
    if (d.home) {
      const [x, y] = at(d.home.lat, d.home.lon);
      c.strokeStyle = "#5fd2ff";
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(x, y, 7, 0, 2 * Math.PI);
      c.stroke();
      c.fillStyle = "#5fd2ff";
      c.font = "700 10px Rajdhani, sans-serif";
      c.textAlign = "center";
      c.fillText("H", x, y + 3.5);
    }
    // the room's drones: a dot and a name
    c.font = "600 10px Rajdhani, sans-serif";
    c.textAlign = "left";
    for (const o of d.others) {
      const [x, y] = at(o.lat, o.lon);
      c.fillStyle = "#ff5ce1";
      c.beginPath();
      c.arc(x, y, 3.5, 0, 2 * Math.PI);
      c.fill();
      c.fillText(o.name, x + 6, y + 3);
    }
    // the drone: an arrow at the centre, its nose up
    c.fillStyle = "#ffffff";
    c.strokeStyle = "rgba(0, 0, 0, 0.7)";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(cx, cy - 8);
    c.lineTo(cx + 5.5, cy + 6);
    c.lineTo(cx, cy + 3);
    c.lineTo(cx - 5.5, cy + 6);
    c.closePath();
    c.fill();
    c.stroke();
    // the north: an N on the edge
    c.fillStyle = "rgba(255, 255, 255, 0.9)";
    c.font = "700 11px Rajdhani, sans-serif";
    c.textAlign = "center";
    c.fillText("N", cx + Math.sin(rot) * half * 0.86, cy - Math.cos(rot) * half * 0.86 + 4);
    this.label.textContent = `${t("RANGE")} ${mapDistance(this.rangeM, U)}`;
  }
}
