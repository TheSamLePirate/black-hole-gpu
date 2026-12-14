// The Atlas's map (PLAN-MODES-AAA M6): a world on a canvas, panned and zoomed as a map is — dragged, the wheel and
// a pinch zooming about the pointer, a double click closer, a click picking a place —, flown to a place eased. The
// Earth on Web Mercator from its imagery's tiles (NASA GIBS's Blue Marble to level 8, EOX's Sentinel-2 cloudless
// beyond, to 13 — the same live public sources as the scenery; the parent tile shown while a tile comes), the Moon
// and Mars on the plate carrée from their maps (the 2048 px one at once, the 8192 px one once loaded). Drawn on
// demand (an animation frame when something changed), its overlays by its owner (game/mapproj.ts for the math).

import { dayUrl, eoxUrl, nightUrl } from "../system/earth-tiles";
import { project, tilesFor, unproject, worldHeight, type ProjKind } from "../game/mapproj";
import { edmundsSample } from "../terrain";
import moonLo from "../../assets/planets/moon.jpg";
import marsLo from "../../assets/planets/mars.jpg";
import moonHd from "../../assets/planets-hd/moon-color.jpg";
import marsHd from "../../assets/planets-hd/mars-color.jpg";

export type MapBody = "earth" | "moon" | "mars" | "edmunds";

/** The tiles kept (the oldest dropped first). */
const MAX_TILES = 360;
/** The Earth's deepest level (EOX's, ~19 m a pixel), its last of the Blue Marble. */
const EARTH_MAX_Z = 13;
const GIBS_MAX_Z = 8;

/** Where a place falls on the screen: its point [CSS px] (the nearest copy of the wrapped world). */
export type ToScreen = (lat: number, lon: number) => [number, number];

import { eqTilesForMerc } from "../gis/tiles";

/** An image layer drawn over a body's ground (MapView.extra). */
export interface MapLayer {
  /** its tiles' cache key (changes when its request does: style, time, source revision) */
  key: string;
  request(z: number, x: number, y: number): { url: string; warp: "merc" | "geo" };
  maxZ: number;
  opacity: number;
  /** (LM1) 2:1 equirectangular WMTS grid (NASA Moon/Mars Trek default028mm) */
  eq?: boolean;
}

export class MapView {
  readonly canvas = document.createElement("canvas");
  private ctx = this.canvas.getContext("2d")!;
  body: MapBody = "earth";
  kind: ProjKind = "mercator";
  /** the view: its centre on the world's square, its zoom (log2 of the pixels per 256 of the world's width) */
  cx = 0.5;
  cy = 0.5;
  zoom = 2;
  private tiles = new Map<string, HTMLImageElement | "error">();
  private sheets = new Map<string, HTMLImageElement>();
  private edmundsSheet: HTMLCanvasElement | null = null;
  private raf = 0;
  private fly: { from: [number, number, number]; to: [number, number, number]; t0: number; T: number } | null = null;
  /** the night's outline (the owner's path, built on the context; false: none) — the ground darkened in it, the
   *  Earth's city lights (NASA's Black Marble, VIIRS) shown through */
  night: ((ctx: CanvasRenderingContext2D, toScreen: ToScreen, W: number, H: number) => boolean) | null = null;
  /** the owner's overlays, drawn over the ground */
  overlay: (ctx: CanvasRenderingContext2D, toScreen: ToScreen, W: number, H: number) => void = () => {};
  /** image layers over the Earth's ground (the GIS viewer's — gis/service.ts, PLAN-GIS-VIEWER-AAA G1), bottom first: each a
   *  tile's request on the Web Mercator grid, its pixels straight or in degrees (`geo`: rows linear in latitude, warped) */
  extra: () => readonly MapLayer[] = () => [];
  /** a deeper zoom than the ground's imagery allows, for those layers' own detail (0: none) */
  deepZoom = 0;
  /** a click (not a drag): the place under it */
  onPick: (lat: number, lon: number) => void = () => {};
  /** a press on something its owner moves (a point dragged — the map not panned then): its mover, else null */
  grab: (px: number, py: number) => ((lat: number, lon: number) => void) | null = () => null;
  /** a dragged thing let go */
  onDrop: () => void = () => {};
  /** the view moved (by the hand or a flight) */
  onMove: () => void = () => {};

  constructor() {
    this.canvas.className = "mv-canvas";
    this.canvas.style.touchAction = "none";
    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const r = this.canvas.getBoundingClientRect();
        this.zoomAbout(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022), e.clientX - r.left, e.clientY - r.top);
      },
      { passive: false },
    );
    const ptrs = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch = 0;
    let mover: ((lat: number, lon: number) => void) | null = null;
    this.canvas.addEventListener("pointerdown", (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      this.fly = null;
      if (ptrs.size === 1) {
        const r = this.canvas.getBoundingClientRect();
        mover = this.grab(e.clientX - r.left, e.clientY - r.top);
      } else mover = null;
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      }
    });
    this.canvas.addEventListener("pointermove", (e) => {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        const r = this.canvas.getBoundingClientRect();
        if (pinch > 0) this.zoomAbout(Math.log2(d / pinch), (a!.x + b!.x) / 2 - r.left, (a!.y + b!.y) / 2 - r.top);
        pinch = d;
        moved += 10;
        return;
      }
      moved += Math.abs(dx) + Math.abs(dy);
      if (mover) {
        if (moved < 5) return;
        const r = this.canvas.getBoundingClientRect();
        const [lat, lon] = this.placeAt(e.clientX - r.left, e.clientY - r.top);
        mover(lat, lon);
        this.request();
        return;
      }
      const s = this.scale();
      this.cx -= dx / s;
      this.cy -= dy / s;
      this.clamp();
      this.request();
      this.onMove();
    });
    const up = (e: PointerEvent) => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = 0;
      if (mover && moved >= 5) {
        mover = null;
        this.onDrop();
        return;
      }
      mover = null;
      if (moved < 5 && ptrs.size === 0) {
        const r = this.canvas.getBoundingClientRect();
        const [lat, lon] = this.placeAt(e.clientX - r.left, e.clientY - r.top);
        this.onPick(lat, lon);
      }
    };
    this.canvas.addEventListener("pointerup", up);
    this.canvas.addEventListener("pointercancel", (e) => ptrs.delete(e.pointerId));
    this.canvas.addEventListener("dblclick", (e) => {
      const r = this.canvas.getBoundingClientRect();
      this.zoomAbout(1, e.clientX - r.left, e.clientY - r.top);
    });
    new ResizeObserver(() => this.request()).observe(this.canvas);
  }

  /** The pixels per unit of the world's width. */
  scale() {
    return 256 * 2 ** this.zoom;
  }
  /** The widest: the world filling the view (its width, and its height). */
  minZoom() {
    const W = this.canvas.clientWidth || 800,
      H = this.canvas.clientHeight || 600;
    return Math.max(0, Math.log2(W / 256), Math.log2(H / worldHeight(this.kind) / 256));
  }
  /** The deepest zoom the world's imagery holds (a little beyond, magnified). */
  maxZoom() {
    return this.body === "earth" ? Math.max(EARTH_MAX_Z + 2, this.deepZoom) : 7;
  }

  /** Another world: its projection, its whole face in view. */
  setBody(b: MapBody) {
    this.body = b;
    this.kind = b === "earth" ? "mercator" : "equirect";
    this.cx = 0.5;
    this.cy = worldHeight(this.kind) / 2;
    this.zoom = this.minZoom();
    this.fly = null;
    this.request();
  }

  /** The place under a point of the canvas [CSS px]. */
  placeAt(px: number, py: number): [number, number] {
    const s = this.scale();
    return unproject(this.kind, this.cx + (px - this.canvas.clientWidth / 2) / s, this.cy + (py - this.canvas.clientHeight / 2) / s);
  }

  /** The point of a place on the canvas [CSS px] — the copy of the wrapped world nearest the centre. */
  toScreen: ToScreen = (lat, lon) => {
    const [x, y] = project(this.kind, lat, lon);
    const dx = x - this.cx - Math.round(x - this.cx);
    const s = this.scale();
    return [this.canvas.clientWidth / 2 + dx * s, this.canvas.clientHeight / 2 + (y - this.cy) * s];
  };

  /** Zoomed by `dz` about a point of the canvas (it stays under the pointer). */
  zoomAbout(dz: number, px: number, py: number) {
    const z = Math.max(this.minZoom(), Math.min(this.maxZoom(), this.zoom + dz));
    if (z === this.zoom) return;
    const s0 = this.scale();
    const ox = (px - this.canvas.clientWidth / 2) / s0,
      oy = (py - this.canvas.clientHeight / 2) / s0;
    this.zoom = z;
    const s1 = this.scale();
    this.cx += ox - (ox * s0) / s1;
    this.cy += oy - (oy * s0) / s1;
    this.clamp();
    this.request();
    this.onMove();
  }

  /** Flown to a place, at a zoom (eased: out, across and in as a map's flight). */
  flyTo(lat: number, lon: number, zoom = this.zoom, ms = 900) {
    const [x, y] = project(this.kind, lat, lon);
    // (the shorter way round)
    const tx = this.cx + (x - this.cx - Math.round(x - this.cx));
    this.fly = { from: [this.cx, this.cy, this.zoom], to: [tx, y, Math.min(this.maxZoom(), zoom)], t0: performance.now(), T: ms };
    this.request();
  }

  private clamp() {
    if (this.zoom < this.minZoom()) this.zoom = this.minZoom();
    const H = worldHeight(this.kind);
    this.cx = ((this.cx % 1) + 1) % 1;
    const half = this.canvas.clientHeight / 2 / this.scale();
    this.cy = half * 2 >= H ? H / 2 : Math.max(half, Math.min(H - half, this.cy));
  }

  /** A redraw asked (one per animation frame). */
  request() {
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = () => {
    this.raf = 0;
    if (this.fly) {
      const f = this.fly;
      const u = Math.min(1, (performance.now() - f.t0) / f.T);
      const e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
      // (out and in: the zoom dips between two places far apart)
      const far = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]) * 2 ** Math.min(f.from[2], f.to[2]);
      const dip = far > 2 ? Math.min(3, Math.log2(far)) * Math.sin(Math.PI * u) : 0;
      this.cx = f.from[0] + (f.to[0] - f.from[0]) * e;
      this.cy = f.from[1] + (f.to[1] - f.from[1]) * e;
      this.zoom = f.from[2] + (f.to[2] - f.from[2]) * e - dip;
      this.clamp();
      if (u >= 1) this.fly = null;
      this.onMove();
      this.request();
    }
    this.draw();
  };

  private image(key: string, url: string, onload: () => void): HTMLImageElement | "error" | null {
    const have = this.tiles.get(key);
    if (have) {
      // (used: to the back of the queue)
      this.tiles.delete(key);
      this.tiles.set(key, have);
      // (a failed load is complete too, but broken: drawImage throws on it, so it is an error here)
      if (have === "error" || (have.complete && !have.naturalWidth)) return "error";
      return have.complete ? have : null;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = onload;
    img.onerror = () => this.tiles.set(key, "error");
    img.src = url;
    this.tiles.set(key, img);
    while (this.tiles.size > MAX_TILES) this.tiles.delete(this.tiles.keys().next().value!);
    return null;
  }

  private draw() {
    const cv = this.canvas;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = cv.clientWidth,
      H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    this.clamp();
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#04070d";
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingQuality = "high";
    const s = this.scale();
    const url = (zz: number, x: number, y: number) => (zz <= GIBS_MAX_Z ? dayUrl(zz, x, y) : eoxUrl(zz, x, y));
    if (this.body === "earth") this.drawTiles(ctx, W, H, s, url, EARTH_MAX_Z, "d");
    else this.drawSheet(ctx, W, H, s);
    if (this.night) {
      ctx.save();
      ctx.beginPath();
      if (this.night(ctx, this.toScreen, W, H)) {
        ctx.clip();
        ctx.fillStyle = "rgba(1, 4, 16, 0.66)";
        ctx.fillRect(0, 0, W, H);
        if (this.body === "earth") {
          ctx.globalCompositeOperation = "lighter";
          this.drawTiles(ctx, W, H, s, nightUrl, GIBS_MAX_Z, "n");
        }
      }
      ctx.restore();
    }
    for (const L of this.extra()) {
      ctx.globalAlpha = L.opacity;
      this.drawLayer(ctx, W, H, s, L);
      ctx.globalAlpha = 1;
    }
    this.overlay(ctx, this.toScreen, W, H);
  }

  /** A GIS layer's tiles at the zoom's level (its parents cut down while they come; degrees warped in strips). */
  private drawLayer(ctx: CanvasRenderingContext2D, W: number, H: number, s: number, L: MapLayer) {
    const { z, n, tiles } = tilesFor(this.cx, this.cy, s, W, H, L.maxZ);
    const size = s / n;
    const D = Math.PI / 180;
    const mercY = (lat: number) => (1 - Math.log(Math.tan(lat * D) + 1 / Math.cos(lat * D)) / Math.PI) / 2;
    if (L.eq) {
      const maxEqZ = Math.max(0, L.maxZ - 1);
      const latOfM = (yy: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / n))) * 180) / Math.PI;
      for (const t of tiles) {
        const px = W / 2 + (t.tx / n - this.cx) * s;
        const wM = -180 + (t.x / n) * 360,
          eM = -180 + ((t.x + 1) / n) * 360;
        const nM = latOfM(t.y),
          sM = latOfM(t.y + 1);
        for (const eq of eqTilesForMerc(z, t.x, t.y, maxEqZ)) {
          let img: HTMLImageElement | null = null;
          let pEz = eq.ez,
            pCol = eq.col,
            pRow = eq.row;
          for (let up = 0; up <= Math.min(6, eq.ez); up++) {
            const ez = eq.ez - up,
              col = eq.col >> up,
              row = eq.row >> up;
            const req = L.request(ez, col, row);
            const got =
              up === 0
                ? this.image(`ge${L.key}/${ez}/${col}/${row}`, req.url, () => this.request())
                : this.tiles.get(`ge${L.key}/${ez}/${col}/${row}`);
            if (got && got !== "error" && got.complete && got.naturalWidth) {
              img = got;
              pEz = ez;
              pCol = col;
              pRow = row;
              break;
            }
          }
          if (!img) continue;
          const deg = 180 / 2 ** pEz;
          const pw = -180 + pCol * deg,
            pe = pw + deg;
          const pn = 90 - pRow * deg,
            ps = pn - deg;
          const loW = Math.max(wM, eq.w),
            loE = Math.min(eM, eq.e);
          const laN = Math.min(nM, eq.n),
            laS = Math.max(sM, eq.s);
          if (loE <= loW || laN <= laS) continue;
          const sx = ((loW - pw) / (pe - pw)) * img.naturalWidth;
          const sw = Math.max(0.01, ((loE - loW) / (pe - pw)) * img.naturalWidth);
          const dx = px + ((loW - wM) / (eM - wM)) * size;
          const dw = ((loE - loW) / (eM - wM)) * size + 0.5;
          const strips = 12;
          for (let i = 0; i < strips; i++) {
            const a = laN - ((laN - laS) * i) / strips;
            const b = laN - ((laN - laS) * (i + 1)) / strips;
            const sy = ((pn - a) / (pn - ps)) * img.naturalHeight;
            const sh = Math.max(0.01, ((a - b) / (pn - ps)) * img.naturalHeight);
            const dy0 = H / 2 + (mercY(a) - this.cy) * s;
            const dy1 = H / 2 + (mercY(b) - this.cy) * s;
            ctx.drawImage(img, sx, sy, sw, sh, dx, dy0, dw, dy1 - dy0 + 0.5);
          }
        }
      }
      return;
    }
    for (const t of tiles) {
      const px = W / 2 + (t.tx / n - this.cx) * s,
        py = H / 2 + (t.y / n - this.cy) * s;
      let drawn = false;
      for (let up = 0; up <= Math.min(6, z) && !drawn; up++) {
        const k = 2 ** up;
        const pz = z - up,
          xT = Math.floor(t.x / k),
          yT = Math.floor(t.y / k);
        const req = L.request(pz, xT, yT);
        const img =
          up === 0
            ? this.image(`g${L.key}/${pz}/${xT}/${yT}`, req.url, () => this.request())
            : this.tiles.get(`g${L.key}/${pz}/${xT}/${yT}`);
        if (!img || img === "error" || !img.complete || !img.naturalWidth) continue;
        drawn = true;
        // (the part of the parent over this tile, in the parent's own pixels)
        const sub = 1 / k,
          ox = (t.x % k) * sub,
          oy = (t.y % k) * sub;
        if (req.warp === "merc") {
          const iw = img.naturalWidth,
            ih = img.naturalHeight;
          ctx.drawImage(img, ox * iw, oy * ih, sub * iw, sub * ih, px, py, size + 0.5, size + 0.5);
          continue;
        }
        // degrees: the parent's rows are linear in latitude; this tile cut in strips placed by their latitudes
        const pn = 2 ** pz;
        const latOf = (yy: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / pn))) * 180) / Math.PI;
        const latN = latOf(yT),
          latS = latOf(yT + 1);
        const strips = 16;
        for (let i = 0; i < strips; i++) {
          // (this tile's strip i, from its Mercator rows to latitudes, then to the parent image's rows)
          const y0 = (t.y + i / strips) / n,
            y1 = (t.y + (i + 1) / strips) / n;
          const la0 = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y0))) * 180) / Math.PI,
            la1 = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y1))) * 180) / Math.PI;
          const r0 = ((latN - la0) / (latN - latS)) * img.naturalHeight,
            r1 = ((latN - la1) / (latN - latS)) * img.naturalHeight;
          const dy0 = H / 2 + (mercY(la0) - this.cy) * s,
            dy1 = H / 2 + (mercY(la1) - this.cy) * s;
          ctx.drawImage(
            img,
            ox * img.naturalWidth,
            r0,
            sub * img.naturalWidth,
            Math.max(0.01, r1 - r0),
            px,
            dy0,
            size + 0.5,
            dy1 - dy0 + 0.5,
          );
        }
      }
    }
  }

  /** A layer of the Earth's tiles at the level of the zoom (at most `maxZ`, magnified beyond), the coarser ones
   *  under them while they come; `layer` names its cache's keys. */
  private drawTiles(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    s: number,
    url: (z: number, x: number, y: number) => string,
    maxZ: number,
    layer: string,
  ) {
    const { z, n, tiles } = tilesFor(this.cx, this.cy, s, W, H, maxZ);
    const size = s / n;
    for (const t of tiles) {
      const px = W / 2 + (t.tx / n - this.cx) * s,
        py = H / 2 + (t.y / n - this.cy) * s;
      const img = this.image(`${layer}${t.z}/${t.x}/${t.y}`, url(t.z, t.x, t.y), () => this.request());
      if (img && img !== "error") {
        ctx.drawImage(img, px, py, size + 0.5, size + 0.5);
        continue;
      }
      // (a coarser tile cut down while this one comes — up to six levels up)
      for (let up = 1; up <= Math.min(6, z); up++) {
        const k = 2 ** up;
        const pz = z - up,
          pxT = Math.floor(t.x / k),
          pyT = Math.floor(t.y / k);
        const p = this.tiles.get(`${layer}${pz}/${pxT}/${pyT}`);
        if (p && p !== "error" && p.complete && p.naturalWidth) {
          const sub = 256 / k;
          ctx.drawImage(p, (t.x % k) * sub, (t.y % k) * sub, sub, sub, px, py, size + 0.5, size + 0.5);
          break;
        }
      }
    }
  }

  /** Procedurally bake a 1024×512 shaded-relief satellite map of Edmunds once from edmundsSample. */
  private getEdmundsSheet(): HTMLCanvasElement {
    if (this.edmundsSheet) return this.edmundsSheet;
    const w = 1024,
      h = 512;
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const R = 6_371_000;
    const heights = new Float32Array(w * h);
    const rgb = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      const lat = (0.5 - (y + 0.5) / h) * Math.PI;
      const clat = Math.cos(lat),
        slat = Math.sin(lat);
      for (let x = 0; x < w; x++) {
        const lon = ((x + 0.5) / w - 0.5) * Math.PI * 2;
        const q: [number, number, number] = [clat * Math.cos(lon), clat * Math.sin(lon), slat];
        const s = edmundsSample(q, R, 3);
        const m = s.macro;
        const idx = y * w + x;
        heights[idx] = s.depth > 0 ? -s.depth : s.h;
        let r = 0.52,
          g = 0.36,
          b = 0.24;
        if (m.polar > 0.45) {
          r = 0.84;
          g = 0.88;
          b = 0.93;
        } else if (s.depth > 0) {
          const sh = Math.exp(-s.depth / 38);
          r = 0.04 + 0.14 * sh;
          g = 0.12 + 0.42 * sh;
          b = 0.28 + 0.36 * sh;
        } else {
          // Base arid red-ochre rock & mesas
          r = 0.56 + 0.14 * m.mesaZone;
          g = 0.36 + 0.08 * m.erg;
          b = 0.22 + 0.05 * m.erg;
          // Golden sand ergs
          if (m.erg > 0.2) {
            const k = Math.min(1, m.erg * 1.4);
            r = r * (1 - k) + 0.78 * k;
            g = g * (1 - k) + 0.62 * k;
            b = b * (1 - k) + 0.36 * k;
          }
          // Volcanic obsidian basalt provinces
          if (m.volc > 0.22) {
            const k = Math.min(1, (m.volc - 0.22) * 2.2);
            r = r * (1 - k) + 0.18 * k;
            g = g * (1 - k) + 0.17 * k;
            b = b * (1 - k) + 0.19 * k;
          }
          // Fertile K2 olive-emerald oases & gallery forests
          const fert = Math.max(m.oasis, s.canyon * Math.max(0, (290 - s.h) / 240));
          if (fert > 0.16) {
            const k = Math.min(1, (fert - 0.16) * 2.2);
            r = r * (1 - k) + 0.26 * k;
            g = g * (1 - k) + 0.42 * k;
            b = b * (1 - k) + 0.16 * k;
          }
          // Snow-capped alpine peaks (> 2 900 m)
          if (s.h > 2600) {
            const k = Math.min(1, (s.h - 2600) / 1400);
            r = r * (1 - k) + 0.86 * k;
            g = g * (1 - k) + 0.88 * k;
            b = b * (1 - k) + 0.91 * k;
          }
        }
        rgb[idx * 3] = Math.min(255, Math.max(0, Math.round(r * 255)));
        rgb[idx * 3 + 1] = Math.min(255, Math.max(0, Math.round(g * 255)));
        rgb[idx * 3 + 2] = Math.min(255, Math.max(0, Math.round(b * 255)));
      }
    }
    // Crisp NW hillshading for relief legibility
    for (let y = 0; y < h; y++) {
      const y1 = Math.min(h - 1, y + 1);
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const h0 = heights[idx]!;
        const dx = (heights[y * w + ((x + 1) % w)]! - h0) * 0.00055;
        const dy = (heights[y1 * w + x]! - h0) * 0.00055;
        const shade = h0 < 0 ? 1.0 : Math.max(0.58, Math.min(1.28, 1.0 - dx * 0.8 + dy * 0.6));
        const o = idx * 4;
        data[o] = Math.min(255, Math.round(rgb[idx * 3]! * shade));
        data[o + 1] = Math.min(255, Math.round(rgb[idx * 3 + 1]! * shade));
        data[o + 2] = Math.min(255, Math.round(rgb[idx * 3 + 2]! * shade));
        data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    this.edmundsSheet = cv;
    return cv;
  }

  /** The Moon's, Mars's or Edmunds' map, repeated east and west; the coarse one until the fine one is in. */
  private drawSheet(ctx: CanvasRenderingContext2D, W: number, H: number, s: number) {
    let img: HTMLImageElement | HTMLCanvasElement | null = null;
    let iw = 0,
      ih = 0;
    if (this.body === "edmunds") {
      const cv = this.getEdmundsSheet();
      img = cv;
      iw = cv.width;
      ih = cv.height;
    } else {
      const hd = this.body === "moon" ? moonHd : marsHd;
      const lo = this.body === "moon" ? moonLo : marsLo;
      const load = (u: string) => {
        let im = this.sheets.get(u);
        if (!im) {
          im = new Image();
          im.decoding = "async";
          im.onload = () => this.request();
          im.src = u;
          this.sheets.set(u, im);
        }
        return im.complete && im.naturalWidth ? im : null;
      };
      // (the fine map only once looked at closely: 9 MB)
      const fine = this.zoom > Math.log2(W / 256) + 0.6 ? load(hd) : this.sheets.get(hd)?.complete ? this.sheets.get(hd)! : null;
      const loaded = fine ?? load(lo);
      if (!loaded) return;
      img = loaded;
      iw = loaded.naturalWidth;
      ih = loaded.naturalHeight;
    }
    const top = H / 2 - this.cy * s;
    for (let k = Math.floor(this.cx - W / 2 / s) - 1; k <= Math.ceil(this.cx + W / 2 / s); k++) {
      const left = W / 2 + (k - this.cx) * s;
      if (left > W || left + s < 0) continue;
      // (only the part on the screen: an 8192 px image drawn whole at zoom 7 is slow)
      const x0 = Math.max(0, -left),
        x1 = Math.min(s, W - left),
        y0 = Math.max(0, -top),
        y1 = Math.min(s / 2, H - top);
      if (x1 <= x0 || y1 <= y0) continue;
      ctx.drawImage(
        img,
        (x0 / s) * iw,
        (y0 / (s / 2)) * ih,
        ((x1 - x0) / s) * iw,
        ((y1 - y0) / (s / 2)) * ih,
        left + x0,
        top + y0,
        x1 - x0,
        y1 - y0,
      );
    }
  }
}
