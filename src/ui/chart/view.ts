// The chart's view (docs/PLAN-CARTES-AAA.md C1): a Web Mercator map looked at from above at any zoom, turned any way, following the
// craft or let go — pure mathematics, no canvas. Its centre is held as the craft's place plus an offset that dies away: locked, the
// craft never lags; called back from afar, the map glides to it.

import { mercX, mercY, metresPerPx, unMercX, unMercY } from "../../chart/mercator";

export const MIN_ZOOM = 2.2;
export const MAX_ZOOM = 18;

const wrap = (x: number) => x - Math.round(x);
const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);

export class ChartView {
  /** the canvas [CSS px] */
  w = 1;
  h = 1;
  /** the panels over its edges [CSS px] */
  inset = { l: 0, r: 0, t: 0, b: 0 };
  /** the centre (Mercator 0…1), the zoom (log2 of the world's width / 256 px), the turn [rad]: a place's way on the screen is its true way + rot */
  mx = 0.5;
  my = 0.5;
  zoom = 9;
  rot = 0;
  /** the zoom and the turn gone to */
  zoomTo = 9;
  rotTo = 0;
  /** the world's size to the Earth's */
  k = 1;
  /** held on the craft */
  follow = true;
  /** the craft's place under the middle, a share of the free height (heading up: more of what is ahead) */
  drop = 0;
  private dropNow = 0;
  /** the point a zoom is about [CSS px] (null: the anchor) */
  private about: [number, number] | null = null;
  /** the centre's offset from the craft while it glides back */
  private off: [number, number] = [0, 0];
  /** the fling [CSS px/s] */
  private vel: [number, number] = [0, 0];
  private craft: [number, number] = [0.5, 0.5];

  /** The world's width [CSS px]. */
  get scale() {
    return 256 * 2 ** this.zoom;
  }
  /** Where the centre stands on the screen [CSS px]. */
  get anchor(): [number, number] {
    const i = this.inset;
    const fh = this.h - i.t - i.b;
    return [i.l + (this.w - i.l - i.r) / 2, i.t + fh * (0.5 + this.dropNow)];
  }
  /** the nearer edge's distance from the middle of the free part [CSS px] */
  get half() {
    const i = this.inset;
    return Math.max(20, Math.min(this.w - i.l - i.r, this.h - i.t - i.b) / 2);
  }
  get lat() {
    return unMercY(this.my);
  }
  get lon() {
    return unMercX(((this.mx % 1) + 1) % 1);
  }
  /** Metres a CSS pixel at the centre. */
  get mpp() {
    return metresPerPx(this.lat, this.zoom) * this.k;
  }
  /** The zoom at which `km` reach from the middle to the nearer edge, at a latitude. */
  zoomForRange(km: number, lat = this.lat) {
    return Math.log2((metresPerPx(lat, 0) * this.k * this.half) / (km * 1000));
  }
  get rangeKm() {
    return (this.mpp * this.half) / 1000;
  }

  project(lat: number, lon: number): [number, number] {
    return this.projectM(mercX(lon), mercY(lat));
  }
  projectM(x: number, y: number): [number, number] {
    const S = this.scale;
    const dx = wrap(x - this.mx) * S,
      dy = (y - this.my) * S;
    const c = Math.cos(this.rot),
      s = Math.sin(this.rot);
    const [ax, ay] = this.anchor;
    return [ax + dx * c - dy * s, ay + dx * s + dy * c];
  }
  unproject(px: number, py: number): [number, number] {
    const S = this.scale;
    const [ax, ay] = this.anchor;
    const c = Math.cos(this.rot),
      s = Math.sin(this.rot);
    const X = px - ax,
      Y = py - ay;
    const x = this.mx + (X * c + Y * s) / S,
      y = this.my + (-X * s + Y * c) / S;
    return [unMercY(y), unMercX((((x % 1) + 1) % 1) as number)];
  }

  /** The craft's place now; the turn asked (heading up: −heading; north up: 0). */
  track(lat: number, lon: number, rot: number) {
    this.craft = [mercX(lon), mercY(lat)];
    this.rotTo = rot;
    if (this.follow) this.settle();
  }
  private settle() {
    this.mx = this.craft[0] + this.off[0];
    this.my = this.craft[1] + this.off[1];
  }

  /** Moved by the hand [CSS px]: the craft let go. */
  panBy(dx: number, dy: number) {
    this.release();
    const S = this.scale;
    const c = Math.cos(this.rot),
      s = Math.sin(this.rot);
    this.mx -= (dx * c + dy * s) / S;
    this.my = clamp(this.my - (-dx * s + dy * c) / S, 0.02, 0.98);
    this.mx = ((this.mx % 1) + 1) % 1;
  }
  /** Let go with a speed [CSS px/s]. */
  fling(vx: number, vy: number) {
    this.vel = Math.hypot(vx, vy) > 60 ? [vx, vy] : [0, 0];
  }
  hold() {
    this.vel = [0, 0];
  }
  private release() {
    if (!this.follow) return;
    this.follow = false;
    // (the anchor goes back to the middle: the map does not jump under the hand)
    this.off = [0, 0];
  }
  /** Back on the craft, gliding. */
  recentre() {
    this.vel = [0, 0];
    this.off = [wrap(this.mx - this.craft[0]), this.my - this.craft[1]];
    this.follow = true;
    this.settle();
  }
  /** Gone to a place (let go of the craft), gliding. */
  goTo(lat: number, lon: number, zoom = this.zoomTo) {
    this.follow = false;
    this.vel = [0, 0];
    this.glide = { x: mercX(lon), y: mercY(lat) };
    this.about = null;
    this.zoomTo = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  }
  private glide: { x: number; y: number } | null = null;

  /** Zoomed by `dz` about a point of the screen (following: about the craft), eased. */
  zoomBy(dz: number, px?: number, py?: number) {
    this.zoomTo = clamp(this.zoomTo + dz, MIN_ZOOM, MAX_ZOOM);
    this.about = this.follow || px === undefined ? null : [px, py!];
    this.glide = null;
  }

  /** Over a place at a zoom, turned: there at once — a map whose owner holds its view (the drone's, the crew's), any zoom. */
  look(lat: number, lon: number, zoom: number, rot = 0) {
    this.mx = mercX(lon);
    this.my = mercY(lat);
    this.zoom = this.zoomTo = zoom;
    this.rot = this.rotTo = rot;
  }

  /** A zoom, now. */
  setZoom(z: number) {
    this.zoom = this.zoomTo = clamp(z, MIN_ZOOM, MAX_ZOOM);
  }

  /** the closest range, the ground's: come to under 25 m/s and 30 m, let go of past 30 m/s or 60 m — never at the edge of one */
  private low = false;
  /**
   * The zoom gone to for a craft's range by itself (autoRange; on foot: footRange), only once it is a third off: never breathing. Its
   * height over the ground: its own figure, else over `under`, the chart's relief there (null: its tiles on their way — the closest range is
   * then kept, the craft not taken by its altitude for one in the air). Asked for here: the range was chosen before the relief was read, by
   * the altitude at every new datum, by the height at its redrawing, and parked at 66 m the map went in and out twenty times a second
   * (30 Dec 2026).
   */
  rangeItself(d: { gs: number; alt: number; agl?: number; lat: number; foot?: boolean; body?: string }, under: number | null) {
    const agl = d.agl ?? (under === null ? undefined : d.alt - Math.max(0, under));
    this.low = this.low ? d.gs < 30 && (agl ?? 0) < 60 : d.gs < 25 && (agl ?? d.alt) < 30;
    const km = d.foot ? footRange(d.body ?? "earth") : this.low ? LOW_KM : autoRange(d.gs, agl ?? d.alt);
    const want = clamp(this.zoomForRange(km, d.lat), MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(want - this.zoomTo) > 0.45) this.zoomBy(want - this.zoomTo);
  }

  /** `dt` seconds on: true while something still moves. */
  step(dt: number): boolean {
    let moving = false;
    const k = 1 - Math.exp(-dt / 0.09);
    if (Math.abs(this.zoomTo - this.zoom) > 0.002) {
      const at = this.about;
      const before = at ? this.unprojectM(at[0], at[1]) : null;
      this.zoom += (this.zoomTo - this.zoom) * k;
      if (before && at) {
        const after = this.unprojectM(at[0], at[1]);
        this.mx += before[0] - after[0];
        this.my = clamp(this.my + before[1] - after[1], 0.02, 0.98);
      }
      moving = true;
    } else this.zoom = this.zoomTo;
    const dr = wrapA(this.rotTo - this.rot);
    if (Math.abs(dr) > 0.0005) {
      this.rot = wrapA(this.rot + dr * (1 - Math.exp(-dt / 0.14)));
      moving ||= Math.abs(dr) > 0.004;
    } else this.rot = this.rotTo;
    const drop = this.follow ? this.drop : 0;
    if (Math.abs(drop - this.dropNow) > 0.0005) {
      const was = this.anchor[1];
      this.dropNow += (drop - this.dropNow) * k;
      // (let go of the craft: the ground stays where it is as the anchor moves)
      if (!this.follow) this.shift(0, was - this.anchor[1]);
      moving = true;
    } else this.dropNow = drop;
    if (this.follow && (this.off[0] || this.off[1])) {
      const e = Math.exp(-dt / 0.16);
      this.off = [this.off[0] * e, this.off[1] * e];
      if (Math.hypot(this.off[0], this.off[1]) * this.scale < 0.4) this.off = [0, 0];
      this.settle();
      moving = true;
    }
    if (this.glide) {
      const g = this.glide;
      const e = 1 - Math.exp(-dt / 0.16);
      this.mx += wrap(g.x - this.mx) * e;
      this.my += (g.y - this.my) * e;
      if (Math.hypot(wrap(g.x - this.mx), g.y - this.my) * this.scale < 0.5) this.glide = null;
      moving = true;
    }
    if (this.vel[0] || this.vel[1]) {
      this.shift(this.vel[0] * dt, this.vel[1] * dt);
      const e = Math.exp(-dt / 0.28);
      this.vel = [this.vel[0] * e, this.vel[1] * e];
      if (Math.hypot(this.vel[0], this.vel[1]) < 12) this.vel = [0, 0];
      moving = true;
    }
    return moving;
  }
  private shift(dx: number, dy: number) {
    const S = this.scale;
    const c = Math.cos(this.rot),
      s = Math.sin(this.rot);
    this.mx = (((this.mx - (dx * c + dy * s) / S) % 1) + 1) % 1;
    this.my = clamp(this.my - (-dx * s + dy * c) / S, 0.02, 0.98);
  }
  private unprojectM(px: number, py: number): [number, number] {
    const S = this.scale;
    const [ax, ay] = this.anchor;
    const c = Math.cos(this.rot),
      s = Math.sin(this.rot);
    const X = px - ax,
      Y = py - ay;
    return [this.mx + (X * c + Y * s) / S, this.my + (-X * s + Y * c) / S];
  }
}

/** A round distance of the rings, of the scale: 0.2 km is 200 m. */
export const stepWords = (q: number, U: { distM: number; distName: string }) =>
  U.distM === 1000 && q < 1 ? `${Math.round(q * 1000)} m` : `${q} ${U.distName.toLowerCase()}`;

/** A world whose ground is known to some 100 m only: the Moon's and Mars's pictures (the Earth's streets, Gargantua's worlds computed: finer). */
const coarse = (body: string) => body === "moon" || body === "mars";
/** A walker's range [km]: the streets about them; where the ground's picture is coarse, the craters about them. */
export const footRange = (body: string) => (coarse(body) ? 8 : 0.3);
/** The walker's small map: its zoom as set, five levels wider where the ground's picture is coarse. */
export const footZoom = (zoom: number, body: string) => (coarse(body) ? zoom - 5 : zoom);

/** The range rolling, parked, or low and slow [km]. */
const LOW_KM = 1.2;
/** The range [km] that suits a flight: some 80 s ahead, the ground close when rolling or low and slow. */
export function autoRange(gs: number, agl: number): number {
  // (out of the air: the ground under the orbit)
  if (agl > 60_000) return clamp(agl / 400, 300, 3000);
  if (gs < 25 && agl < 30) return LOW_KM;
  const bySpeed = (gs * 80) / 1000;
  const byHeight = Math.max(0, agl) / 400;
  return clamp(Math.max(bySpeed, byHeight), 2, 60);
}
