// The GIS viewer's one service (docs/PLAN-GIS-VIEWER-AAA.md §4 « Contrat partagé »): every operation on the project —
// add a source (a URL: WMS, WMTS, XYZ, KML; a file: KML), list, show, set the opacity and the order, select, frame
// (« Aller à »), remove — done here once, for the explorer (ui/gis-panel.ts), the Atlas's map, TARS (ai/game-tools.ts
// `gis`) and `__bh.gis`. It owns the project's state and its keeping (gis/store.ts); the game's camera, ground and view
// are asked of its host. No DOM: tested under `bun test`.

import { parseWmsCaps, parseWmtsCaps, pickFormat, capsKind, wmsDrawable, ServiceError, type CapLayer } from "./capabilities";
import { boxUnion, boxesMeet, pickCrs, type LonLatBox } from "./crs";
import { boxAround, frameBox, type Framing } from "./frame";
import { maxHeight, parseKml } from "./kml";
import type { GisFeature, GisLayer, GisProject, GisSource, SourceKind } from "./model";
import { GisFetchError, gisFetch, probeFetch } from "./net";
import type { GisStore } from "./store";
import { featureInfoRequest } from "./tiles";

export interface GisHost {
  /** why the viewer cannot act now (not in the free camera without a craft), or null */
  why(): string | null;
  /** the free camera put there (the camera's place and its aim): why not, or null */
  goto(f: Framing): string | null;
  /** the view's vertical field [°] and its width over its height */
  view(): { fovV: number; aspect: number };
  /** the ground's height over the ellipsoid [m] at a place, as the game knows it now (0: not known) */
  ground(lat: number, lon: number): number;
}

/** A source's id: stable for the same URL (or the same file's bytes). */
export function sourceIdOf(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `s${(h >>> 0).toString(36)}`;
}

/** What a URL is, before fetching it (null: to be sniffed from its answer). */
export function guessKind(url: string): SourceKind | null {
  if (/\{z\}/.test(url) && /\{x\}/.test(url) && /\{-?y\}/.test(url)) return "xyz";
  const u = url.toLowerCase();
  if (/\.km[lz](\?|$)/.test(u)) return "kml";
  if (/service=wmts|\/wmts|wmtscapabilities/.test(u)) return "wmts";
  if (/service=wms|\/wms|\/ows|mapserv|geoserver/.test(u)) return "wms";
  return null;
}

/** The capabilities' URL of a service endpoint (its own query kept; the request added unless already there). */
export function capabilitiesUrl(url: string, kind: "wms" | "wmts"): string {
  const u = new URL(url);
  if (kind === "wmts" && /\.xml$/i.test(u.pathname)) return url;
  const has = (k: string) => [...u.searchParams.keys()].some((q) => q.toLowerCase() === k);
  if (!has("service")) u.searchParams.set("SERVICE", kind.toUpperCase());
  if (!has("request")) u.searchParams.set("REQUEST", "GetCapabilities");
  return u.toString();
}

export type GisEvent = "changed" | "selected";

export interface GisSummary {
  sources: {
    id: string;
    kind: SourceKind;
    title: string;
    state: string;
    error?: string;
    access: string;
    notes: string[];
    layers: number;
  }[];
  visible: { id: string; title: string; kind: "image" | "vector"; opacity: number; features?: number }[];
  selected: {
    id: string;
    name: string;
    layer: string;
    props: Record<string, string>;
    description?: string;
    at: [number, number] | null;
  } | null;
}

export class GisService {
  readonly sources = new Map<string, GisSource>();
  readonly layers = new Map<string, GisLayer>();
  readonly features = new Map<string, GisFeature>();
  /** the image layers' order, bottom first */
  order: string[] = [];
  selected: string | null = null;
  /** whether the viewer is open (its drawing and its requests asked only then) */
  open = false;
  private listeners = new Set<(e: GisEvent) => void>();
  private saving: Promise<void> = Promise.resolve();
  /** bumped at every change: the drawers' cache key */
  rev = 0;

  constructor(
    private store: GisStore,
    public host: GisHost | null = null,
  ) {}

  on(f: (e: GisEvent) => void) {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }
  private emit(e: GisEvent) {
    this.rev++;
    for (const f of this.listeners) f(e);
  }

  // ---------------------------------------------------------------- keeping

  private project(): GisProject {
    return { v: 1, sources: [...this.sources.values()], layers: [...this.layers.values()], order: this.order };
  }
  private save() {
    this.saving = this.saving.then(() => this.store.saveProject(this.project())).catch((e) => console.warn("[gis] not kept", e));
    return this.saving;
  }
  /** Waits for the project to be written (the tests; before a reload). */
  flush() {
    return this.saving;
  }

  /** The project read back (after a reload): the sources, their layers, the KML documents parsed again. */
  async load() {
    let p: GisProject | null = null;
    try {
      p = await this.store.loadProject();
    } catch (e) {
      console.warn("[gis] project not read", e);
    }
    if (!p) return;
    for (const s of p.sources) this.sources.set(s.id, s);
    for (const l of p.layers) this.layers.set(l.id, l);
    this.order = p.order.filter((id) => this.layers.has(id));
    for (const s of p.sources)
      if (s.kind === "kml") {
        const doc = await this.store.loadDoc(s.id).catch(() => null);
        if (typeof doc === "string") this.readKml(s, doc, true);
        else {
          s.state = "error";
          s.error = "document not kept: add it again";
        }
      }
    this.emit("changed");
  }

  // ---------------------------------------------------------------- adding

  /** A source added from a URL (its kind guessed, else sniffed). The source's id; its state says how it went. */
  async addUrl(raw: string, o: { kind?: SourceKind; signal?: AbortSignal } = {}): Promise<string> {
    const url = raw.trim();
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      throw new GisFetchError("not a URL");
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new GisFetchError("only http and https URLs");
    const kind = o.kind ?? guessKind(url);
    const id = sourceIdOf(url);
    const existing = this.sources.get(id);
    if (existing && existing.state === "ready") return id;
    const s: GisSource = {
      id,
      kind: kind ?? "wms",
      url,
      title: u.host,
      access: "direct",
      state: "loading",
      notes: [],
      rev: (existing?.rev ?? 0) + 1,
      added: Date.now(),
      layers: [],
    };
    this.sources.set(id, s);
    this.emit("changed");
    try {
      if (kind === "xyz") this.readXyz(s);
      else {
        const target = kind === "kml" ? url : capabilitiesUrl(url, kind ?? "wms");
        const { access, res } = await probeFetch(target, { signal: o.signal });
        s.access = access;
        if (!res.ok) throw new GisFetchError(`HTTP ${res.status}`, res.status);
        const ct = res.headers.get("content-type") ?? "";
        if (/kmz|zip/.test(ct) || /\.kmz(\?|$)/i.test(url)) throw new GisFetchError("KMZ archives arrive with lot G4 (KML works now)");
        const body = await res.text();
        const sniffed = capsKind(body) ?? kind;
        if (sniffed === "kml") {
          s.kind = "kml";
          this.readKml(s, body);
          await this.store.saveDoc(id, body).catch(() => s.notes.push("document not kept offline (storage refused)"));
        } else if (sniffed === "wmts") {
          s.kind = "wmts";
          this.readWmts(s, body, target);
        } else {
          s.kind = "wms";
          this.readWms(s, body);
        }
      }
      s.state = "ready";
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        this.sources.delete(id);
        this.emit("changed");
        throw e;
      }
      s.state = "error";
      s.error = e instanceof ServiceError || e instanceof GisFetchError ? e.message : `could not read it (${(e as Error).message})`;
    }
    await this.save();
    this.emit("changed");
    return id;
  }

  /** A source added from a file the player chose (KML now; KMZ, GeoJSON: lot G4). */
  async addFile(name: string, bytes: ArrayBuffer | string): Promise<string> {
    const text = typeof bytes === "string" ? bytes : new TextDecoder().decode(bytes);
    if (/\.kmz$/i.test(name) || (typeof bytes !== "string" && new Uint8Array(bytes.slice(0, 2)).join() === "80,75"))
      throw new GisFetchError("KMZ archives arrive with lot G4 (KML works now)");
    if (text.length > 64 * 2 ** 20) throw new GisFetchError("file over 64 MB");
    const id = sourceIdOf(`file:${name}:${text.length}:${text.slice(0, 4096)}`);
    const s: GisSource = {
      id,
      kind: "kml",
      url: `file:${name}`,
      title: name,
      access: "direct",
      state: "loading",
      notes: [],
      rev: 1,
      added: Date.now(),
      layers: [],
    };
    this.sources.set(id, s);
    try {
      if (capsKind(text) !== "kml") throw new GisFetchError("not a KML document");
      this.readKml(s, text);
      s.state = "ready";
      await this.store.saveDoc(id, text).catch(() => s.notes.push("document not kept for the next session (storage refused)"));
    } catch (e) {
      s.state = "error";
      s.error = (e as Error).message;
    }
    await this.save();
    this.emit("changed");
    return id;
  }

  private dropLayers(s: GisSource) {
    for (const [id, l] of this.layers) if (l.sourceId === s.id) this.layers.delete(id);
    for (const [id, f] of this.features) if (f.layerId.startsWith(`${s.id}/`)) this.features.delete(id);
    this.order = this.order.filter((id) => this.layers.has(id));
    s.layers = [];
  }

  private readKml(s: GisSource, doc: string, keepSettings = false) {
    const kept = keepSettings ? new Map([...this.layers].filter(([, l]) => l.sourceId === s.id)) : new Map<string, GisLayer>();
    if (!keepSettings) this.dropLayers(s);
    else for (const [id, f] of this.features) if (f.layerId.startsWith(`${s.id}/`)) this.features.delete(id);
    const r = parseKml(doc, s.id);
    s.title = s.url.startsWith("file:") ? r.title || s.title : r.title || s.title;
    s.notes = r.notes;
    for (const l of r.layers) {
      const k = kept.get(l.id);
      this.layers.set(l.id, k ? { ...l, visible: k.visible, opacity: k.opacity } : l);
    }
    for (const f of r.features) this.features.set(f.id, f);
    s.layers = [r.layers[0]!.id];
  }

  private readWms(s: GisSource, xml: string) {
    const c = parseWmsCaps(xml);
    this.dropLayers(s);
    s.title = c.title;
    const format = pickFormat(c.getMapFormats);
    const infoFormats = c.infoFormats;
    let drawable = 0;
    const add = (cl: CapLayer, parent: string | null, path: string): string => {
      const id = `${s.id}/${path}`;
      const crs = pickCrs(cl.crs);
      const l: GisLayer = {
        id,
        sourceId: s.id,
        name: cl.name ?? "",
        title: cl.title || cl.name || "—",
        abstract: cl.abstract,
        children: [],
        parent,
        // (a group is a folder: open; a layer waits to be switched on)
        visible: !cl.name,
        opacity: 1,
        box: cl.box,
        queryable: cl.queryable && !!c.getFeatureInfo,
        legend: cl.styles[0]?.legend,
        attribution: cl.attribution,
      };
      if (wmsDrawable(cl) && crs) {
        const dims: Record<string, string> = {};
        for (const [k, v] of Object.entries(cl.dims)) if (v.default) dims[k] = v.default;
        l.image = {
          wms: {
            version: c.version,
            getMap: c.getMap,
            getFeatureInfo: c.getFeatureInfo,
            crs,
            format,
            style: cl.styles[0]?.name ?? "",
            infoFormats,
            dims,
          },
          maxZ: 20,
        };
        drawable++;
      } else if (cl.name && !crs) s.notes.push(`${cl.name}: no system the viewer draws (${cl.crs.slice(0, 4).join(", ")})`);
      this.layers.set(id, l);
      l.children = cl.children.map((k, i) => add(k, id, `${path}.${i}`));
      return id;
    };
    s.layers = [add(c.root, null, "0")];
    if (!drawable) s.notes.push("no layer drawable in EPSG:3857, EPSG:4326 or CRS:84");
    // (a service of a single drawable layer: shown at once)
    const leaves = [...this.layers.values()].filter((l) => l.sourceId === s.id && l.image);
    if (leaves.length === 1) this.setVisible(leaves[0]!.id, true, false);
  }

  private readWmts(s: GisSource, xml: string, capsUrl: string) {
    const c = parseWmtsCaps(xml);
    this.dropLayers(s);
    s.title = c.title;
    const root: GisLayer = {
      id: `${s.id}/0`,
      sourceId: s.id,
      name: "",
      title: c.title,
      children: [],
      parent: null,
      visible: true,
      opacity: 1,
      box: null,
      queryable: false,
    };
    this.layers.set(root.id, root);
    c.layers.forEach((wl, i) => {
      const set = wl.sets[0];
      const id = `${s.id}/0.${i}`;
      const l: GisLayer = {
        id,
        sourceId: s.id,
        name: wl.id,
        title: wl.title,
        abstract: wl.abstract,
        children: [],
        parent: root.id,
        visible: false,
        opacity: 1,
        box: wl.box,
        queryable: false,
        legend: wl.styles[0]?.legend,
      };
      if (set) {
        const style = wl.styles.find((q) => q.isDefault)?.id ?? wl.styles[0]?.id ?? "default";
        const template = wl.template ?? c.getTile ?? capsUrl.split("?")[0]!;
        l.image = {
          wmts: { template, matrixSet: set.id, matrices: set.matrices, format: pickFormat(wl.formats), style },
          maxZ: Math.max(...set.matrices.map((m) => m.z)),
        };
      } else s.notes.push(`${wl.id}: no Web Mercator matrix set`);
      root.children.push(id);
      root.box = boxUnion(root.box, wl.box);
      this.layers.set(id, l);
    });
    s.layers = [root.id];
    const leaves = root.children.map((id) => this.layers.get(id)!).filter((l) => l.image);
    if (leaves.length === 1) this.setVisible(leaves[0]!.id, true, false);
  }

  private readXyz(s: GisSource) {
    this.dropLayers(s);
    const u = new URL(s.url.replace(/\{[^}]+\}/g, "0"));
    s.title = u.host;
    s.access = "direct";
    const template = s.url.replace("{s}", "a");
    const l: GisLayer = {
      id: `${s.id}/0`,
      sourceId: s.id,
      name: "",
      title: u.host,
      children: [],
      parent: null,
      visible: false,
      opacity: 1,
      box: { w: -180, s: -85.05, e: 180, n: 85.05 },
      queryable: false,
      image: { xyz: { template }, maxZ: 19 },
    };
    this.layers.set(l.id, l);
    s.layers = [l.id];
    this.setVisible(l.id, true, false);
  }

  // ---------------------------------------------------------------- settings

  remove(sourceId: string) {
    const s = this.sources.get(sourceId);
    if (!s) return false;
    this.dropLayers(s);
    this.sources.delete(sourceId);
    if (this.selected && !this.features.has(this.selected)) this.selected = null;
    void this.store.dropDoc(sourceId).catch(() => {});
    void this.save();
    this.emit("changed");
    return true;
  }

  /** A layer shown or hidden (an image layer joins the top of the order; a group: its children too). */
  setVisible(layerId: string, on: boolean, notify = true) {
    const l = this.layers.get(layerId);
    if (!l) return false;
    const walk = (x: GisLayer) => {
      x.visible = on;
      if (x.image) {
        this.order = this.order.filter((id) => id !== x.id);
        if (on) this.order.push(x.id);
      }
      // (a WMS/WMTS group shows its children; a KML folder only itself — its children keep their own switch)
      if (!x.image && this.sources.get(x.sourceId)?.kind !== "kml") for (const c of x.children) walk(this.layers.get(c)!);
    };
    walk(l);
    if (notify) {
      void this.save();
      this.emit("changed");
    }
    return true;
  }

  setOpacity(layerId: string, opacity: number) {
    const l = this.layers.get(layerId);
    if (!l) return false;
    l.opacity = Math.max(0, Math.min(1, opacity));
    void this.save();
    this.emit("changed");
    return true;
  }

  /** An image layer moved up (towards the top: drawn over the others) or down. */
  move(layerId: string, by: number) {
    const i = this.order.indexOf(layerId);
    if (i < 0) return false;
    const j = Math.max(0, Math.min(this.order.length - 1, i + by));
    this.order.splice(i, 1);
    this.order.splice(j, 0, layerId);
    void this.save();
    this.emit("changed");
    return true;
  }

  // ---------------------------------------------------------------- reading

  /** Whether a layer is shown: itself and every parent. */
  shown(layerId: string): boolean {
    for (let l = this.layers.get(layerId); l; l = l.parent ? this.layers.get(l.parent) : undefined) if (!l.visible) return false;
    return true;
  }

  /** The image layers drawn, bottom first. */
  imageLayers(): GisLayer[] {
    return this.order.map((id) => this.layers.get(id)!).filter((l) => l?.image && this.shown(l.id));
  }

  /** The features of the vector layers shown. */
  *shownFeatures(box?: LonLatBox): Generator<GisFeature> {
    for (const f of this.features.values()) {
      if (!f.geom || !this.shown(f.layerId)) continue;
      if (box && f.box && !boxesMeet(box, f.box)) continue;
      yield f;
    }
  }

  /** A layer's features (its subtree's). */
  featuresOf(layerId: string): GisFeature[] {
    const out: GisFeature[] = [];
    for (const f of this.features.values()) if (f.layerId === layerId || f.layerId.startsWith(`${layerId}/`)) out.push(f);
    return out;
  }

  /** Features found by a text (their name, description, attributes), at most `max`. */
  search(q: string, max = 200): GisFeature[] {
    const k = q.trim().toLowerCase();
    const out: GisFeature[] = [];
    for (const f of this.features.values()) {
      if (k && !`${f.name} ${f.description ?? ""} ${Object.values(f.props).join(" ")}`.toLowerCase().includes(k)) continue;
      out.push(f);
      if (out.length >= max) break;
    }
    return out;
  }

  /** The features shown nearest a place, within `tolM` [m] (a click on the map or the view), nearest first. */
  pick(lat: number, lon: number, tolM: number, max = 8): GisFeature[] {
    const box = boxAround(lat, lon, tolM);
    const mPerDeg = 111_320;
    const cosl = Math.cos((lat * Math.PI) / 180);
    const dist = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * cosl, a[1] - b[1]) * mPerDeg;
    const segDist = (p: [number, number], a: [number, number], b: [number, number]) => {
      const ax = (a[0] - p[0]) * cosl,
        ay = a[1] - p[1],
        bx = (b[0] - p[0]) * cosl,
        by = b[1] - p[1];
      const dx = bx - ax,
        dy = by - ay;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(ax + t * dx, ay + t * dy) * mPerDeg;
    };
    const P: [number, number] = [lon, lat];
    const found: { f: GisFeature; d: number }[] = [];
    const near = (g: NonNullable<GisFeature["geom"]>): number => {
      switch (g.type) {
        case "Point":
          return dist(P, [g.c[0]!, g.c[1]!]);
        case "LineString": {
          let d = Infinity;
          for (let i = 1; i < g.c.length; i++) d = Math.min(d, segDist(P, g.c[i - 1] as [number, number], g.c[i] as [number, number]));
          return d;
        }
        case "Polygon": {
          if (inRing(P, g.c[0]!) && !g.c.slice(1).some((h) => inRing(P, h))) return 0;
          let d = Infinity;
          for (const r of g.c)
            for (let i = 1; i < r.length; i++) d = Math.min(d, segDist(P, r[i - 1] as [number, number], r[i] as [number, number]));
          return d;
        }
        case "Multi":
          return Math.min(...g.g.map(near));
      }
    };
    for (const f of this.shownFeatures(box)) {
      const d = near(f.geom!);
      // (a polygon under the point: behind the points and lines over it)
      if (d <= tolM) found.push({ f, d: f.geom!.type === "Polygon" && d === 0 ? tolM * 0.99 : d });
    }
    return found
      .sort((a, b) => a.d - b.d)
      .slice(0, max)
      .map((x) => x.f);
  }

  /** A feature's place to show it: its point, its line's middle vertex, its polygon's box centre. */
  anchorOf(f: GisFeature): [number, number] | null {
    const g = f.geom;
    if (!g) return null;
    if (g.type === "Point") return [g.c[1]!, g.c[0]!];
    if (g.type === "LineString") {
      const p = g.c[Math.floor(g.c.length / 2)]!;
      return [p[1]!, p[0]!];
    }
    if (!f.box) return null;
    return [(f.box.s + f.box.n) / 2, f.box.e >= f.box.w ? (f.box.w + f.box.e) / 2 : (((f.box.w + f.box.e + 360) / 2 + 540) % 360) - 180];
  }

  // ---------------------------------------------------------------- acting

  select(featureId: string | null) {
    if (featureId && !this.features.has(featureId)) return false;
    this.selected = featureId;
    this.emit("selected");
    return true;
  }

  /** What « Aller à » frames for a source, a layer or a feature: its box and its heights. */
  targetOf(id: string): { box: LonLatBox; hLow: number; hHigh: number } | null {
    const f = this.features.get(id);
    let box: LonLatBox | null = null;
    let dataH: number | null = null;
    if (f) {
      box = f.box;
      dataH = f.geom ? maxHeight(f.geom) : null;
      if (f.alt === "clampToGround") dataH = null;
    } else {
      const l = this.layers.get(id);
      const s = this.sources.get(id);
      const ls = l ? [l] : s ? s.layers.map((x) => this.layers.get(x)!).filter(Boolean) : [];
      for (const x of ls) box = boxUnion(box, x.box);
      if (!box) {
        const fs = ls.flatMap((x) => this.featuresOf(x.id));
        box = fs.reduce<LonLatBox | null>((b, q) => boxUnion(b, q.box), null);
      }
    }
    if (!box) return null;
    // the ground's heights over the box (a grid of samples), the data's own over them
    let lo = Infinity,
      hi = -Infinity;
    const g = this.host;
    if (g) {
      const ew = box.e >= box.w ? box.e - box.w : box.e + 360 - box.w;
      for (let i = 0; i <= 6; i++)
        for (let j = 0; j <= 6; j++) {
          let lon = box.w + (ew * i) / 6;
          if (lon > 180) lon -= 360;
          const h = g.ground(box.s + ((box.n - box.s) * j) / 6, lon);
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
    }
    if (!Number.isFinite(lo)) lo = hi = 0;
    if (dataH !== null) hi = Math.max(hi, dataH + (f?.alt === "relativeToGround" ? hi : 0));
    return { box, hLow: lo, hHigh: hi };
  }

  /** « Aller à »: the free camera framed on a source, a layer or a feature. Why not, or null. */
  goto(id: string): string | null {
    if (!this.host) return "no view";
    const why = this.host.why();
    if (why) return why;
    const t = this.targetOf(id);
    if (!t) return "nothing to frame (no extent known)";
    const v = this.host.view();
    const f = frameBox(t.box, { fovV: v.fovV, aspect: v.aspect, hLow: t.hLow, hHigh: t.hHigh, minDist: 900 });
    return this.host.goto(f);
  }

  /** A WMS layer asked what is at a place (GetFeatureInfo on the tile drawn there, at level z): the service's answer as text. */
  async featureInfo(layerId: string, lat: number, lon: number, z: number, signal?: AbortSignal): Promise<string> {
    const l = this.layers.get(layerId);
    const s = l && this.sources.get(l.sourceId);
    if (!l?.image?.wms || !s) return "image layer: no query";
    if (!l.queryable) return "image layer: the service answers no query";
    const n = 2 ** z;
    const xf = ((lon + 180) / 360) * n;
    const la = (lat * Math.PI) / 180;
    const yf = ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n;
    const fmt =
      ["text/plain", "application/json", "application/geo+json", "text/html", "application/vnd.ogc.gml"].find((q) =>
        l.image!.wms!.infoFormats.includes(q),
      ) ??
      l.image.wms.infoFormats[0] ??
      "text/plain";
    const url = featureInfoRequest(l.image, l.name, z, Math.floor(xf), Math.floor(yf), (xf % 1) * 256, (yf % 1) * 256, fmt);
    if (!url) return "image layer: no query";
    const res = await gisFetch(url, s.access, signal);
    const body = await res.text();
    if (/ServiceException/.test(body.slice(0, 500)))
      throw new ServiceError(
        body
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 300),
      );
    return fmt === "text/html"
      ? body
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
      : body.trim();
  }

  /** The project told shortly (TARS, `__bh.gis.state()`). */
  summary(): GisSummary {
    const sel = this.selected ? this.features.get(this.selected) : null;
    return {
      sources: [...this.sources.values()].map((s) => ({
        id: s.id,
        kind: s.kind,
        title: s.title,
        state: s.state,
        error: s.error,
        access: s.access,
        notes: s.notes,
        layers: [...this.layers.values()].filter((l) => l.sourceId === s.id).length,
      })),
      visible: [
        ...this.imageLayers().map((l) => ({ id: l.id, title: l.title, kind: "image" as const, opacity: l.opacity })),
        ...[...this.layers.values()]
          .filter((l) => !l.image && l.features !== undefined && l.parent === null && this.shown(l.id))
          .map((l) => ({ id: l.id, title: l.title, kind: "vector" as const, opacity: l.opacity, features: l.features })),
      ],
      selected: sel
        ? { id: sel.id, name: sel.name, layer: sel.layerId, props: sel.props, description: sel.description, at: this.anchorOf(sel) }
        : null,
    };
  }

  /** The box of everything shown. */
  shownBox(): LonLatBox | null {
    let b: LonLatBox | null = null;
    for (const l of this.layers.values()) if (l.parent === null && this.shown(l.id)) b = boxUnion(b, l.box);
    return b;
  }
}

/** Whether a point [lon, lat] is inside a ring (even–odd). */
export function inRing(p: readonly [number, number], ring: readonly number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as [number, number],
      [xj, yj] = ring[j] as [number, number];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
