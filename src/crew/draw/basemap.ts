// The console's map on the game's own chart (docs/PLAN-CARTES-AAA.md C7): the relief, the seas, the roads, the names upright, the terrain at
// the craft's height in amber and red — ui/chart/ground.ts, painted in the same worker, one level up on the site. A part of the console of
// its own, fetched when a map is first drawn: until it is here, or offline, geo.ts keeps the vector land.
import { BODY_RADIUS, type ChartBody } from "../../chart/urls";
import { ChartGround, chartWorker, offThread, Placer } from "../../ui/chart/ground";
import { placesOf } from "../../ui/chart/places";
import { ChartView } from "../../ui/chart/view";
import { lang } from "../lang";
import type { Rect } from "./kit";

export interface BaseAt {
  body: ChartBody;
  lat: number;
  lon: number;
  zoom: number;
  /** the followed craft, its height over the sea and over the ground [m], its speed over it [m/s]: the terrain's warning (null: none) */
  craft: { lat: number; lon: number; alt: number; agl: number; gs: number } | null;
}

export class Basemap {
  private g = new ChartGround();
  private v = new ChartView();
  private put = new Placer();
  private at = 0;
  /** `redraw`: a tile came */
  constructor(redraw: () => void) {
    chartWorker(new URL("../chart-worker.js", location.href).href);
    this.g.onLoad = redraw;
  }
  get credit() {
    return this.g.credit;
  }
  /** what is drawn (the e2e's) */
  state() {
    return { body: this.g.body, complete: this.g.complete, warn: this.g.warn, worker: offThread(), ...this.g.stats() };
  }

  /** The ground over r, about a place; true while a tile fades in. */
  draw(c: CanvasRenderingContext2D, r: Rect, o: BaseAt, dpr: number): boolean {
    const { g, v } = this;
    g.lang = lang();
    if (g.body !== o.body) g.places = o.body === "moon" || o.body === "mars" ? placesOf(o.body) : [];
    g.body = o.body;
    g.radius = BODY_RADIUS[o.body];
    v.k = g.radius / BODY_RADIUS.earth;
    v.w = r.w;
    v.h = r.h;
    v.follow = false;
    v.look(o.lat, o.lon, o.zoom);
    g.warn = o.craft ? g.warnOver(o.craft) : null;
    c.save();
    c.translate(r.x, r.y);
    const more = g.draw(c, v, dpr, performance.now());
    c.restore();
    return more;
  }

  /** Its names over r (just drawn), none over what is already there [px of the canvas]; true while one fades in. */
  names(
    c: CanvasRenderingContext2D,
    r: Rect,
    taken: Iterable<readonly [number, number, number, number]>,
    alt: (m: number) => string,
  ): boolean {
    const now = performance.now();
    const dt = Math.min(0.2, (now - this.at) / 1000);
    this.at = now;
    this.put.clear();
    for (const [x0, y0, x1, y1] of taken) this.put.take(x0 - r.x, y0 - r.y, x1 - r.x, y1 - r.y);
    c.save();
    c.translate(r.x, r.y);
    const more = this.g.names(c, this.v, this.put, dt, { few: r.w < 420, alt });
    c.restore();
    return more;
  }
}
