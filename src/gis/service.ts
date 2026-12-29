// The GIS viewer's one service (docs/PLAN-GIS-VIEWER-AAA.md §4 « Contrat partagé »): every operation on the project —
// add a source (a URL: WMS, WMTS, XYZ, KML, KMZ, GeoJSON; a file: KML, KMZ, GeoJSON — G4), list, show, set the opacity and
// the order, select, frame
// (« Aller à »), remove — done here once, for the explorer (ui/gis-panel.ts), the Atlas's map, TARS (ai/game-tools.ts
// `gis`) and `__bh.gis`. It owns the project's state and its keeping (gis/store.ts); the game's camera, ground and view
// are asked of its host. No DOM: tested under `bun test`.

import { tf } from "../i18n";
import {
  parseWmsCaps,
  parseWmtsCaps,
  parseWfsCaps,
  pickFormat,
  capsKind,
  wmsDrawable,
  ServiceError,
  type CapLayer,
  type WfsCaps,
  wfsGetFeatureUrl,
} from "./capabilities";
import { bodyFigure, sketchSourceOf, type GisBody } from "./body";
import { asGeoJsonText, FormatError, isGpx, isPlacesCsv, sniffText } from "./gpx";
import { boxUnion, boxesMeet, pickCrs, type LonLatBox } from "./crs";
import { boxAround, boxRadius, frameBox, type Framing } from "./frame";
import { isGeoJson, parseGeoJson } from "./geojson";
import { GisImages } from "./images";
import { type KmlLink, maxHeight, parseKml, regionActive } from "./kml";
import {
  DRAPE_TARGETS,
  type DrapeTarget,
  type GisAnimKept,
  type GisBuildingsKept,
  type Geometry,
  type GisFeature,
  type GisLayer,
  type GisProject,
  type GisSource,
  type ImportFormat,
  type ImportOptions,
  type Region,
  type SourceKind,
  type WmsOptions,
  type XyzOptions,
} from "./model";
import { GisFetchError, gisFetch, probeFetch, viaAccess } from "./net";
import type { GisStore } from "./store";
import { featureInfoRequest } from "./tiles";
import { isGlb } from "./gltf";
import { type DroneManifest, type DronePackage, type DroneScan, isDronePackage, readDronePackage } from "./drone-package";
import type { Track } from "./track";
import type { TrackPlayKept } from "./track-play";
import { type PhotoPose, poseOfDronePhoto, poseOfKmlPhoto } from "./photo";
import { type GeoidN, tracksFromKml } from "./track-read";
import { cleanStyle, type LayerStyle, legendOf, passes, type StyleLegend, styled } from "./style";
import { ellipsoidArea, pathLength } from "./measure";
import {
  featuresToGeoJson,
  featuresToKml,
  geoJsonToSketch,
  nearestVertex,
  SKETCH_MIN,
  type SketchItem,
  type SketchKind,
  sketchToGeoJson,
} from "./sketch";
import { isZip, kmzMain, unzip, ZipError, zipResolve } from "./zip";

/** the documents a source's network links may add, at most (a superoverlay's tree read as the view needs it) */
export const MAX_LINK_DOCS = 4000;
/** a network link's depth at most (a link in a linked document…) */
const MAX_LINK_DEPTH = 24;
/** a file or a document at most */
const MAX_DOC = 64 * 2 ** 20;
/** (E5) the player's sketches' source, and a sketch's feature id */
export const SKETCH_SOURCE = "sketch";
export const sketchFeatureId = (i: number) => `${SKETCH_SOURCE}/g#${i}`;

/** A network link followed by the service. */
interface LinkState {
  link: KmlLink;
  sourceId: string;
  depth: number;
  state: "idle" | "loading" | "ready" | "error";
  error?: string;
}

/** a remote resource kept offline up to this [bytes] (a model or a picture: the KMZ reader's own bound for an entry) */
const RESOURCE_KEEP_MAX = 64 * 2 ** 20;
const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
};

export interface GisHost {
  /** why the viewer cannot act now (not in the free camera without a craft), or null */
  why(): string | null;
  /** the free camera put there (the camera's place and its aim, on `body` when given): why not, or null */
  goto(f: Framing, body?: GisBody): string | null;
  /** the view's vertical field [°] and its width over its height */
  view(): { fovV: number; aspect: number };
  /** the ground's height over the figure [m] at a place (on `body` when given), as the game knows it now (0: not known) */
  ground(lat: number, lon: number, body?: GisBody): number;
  /** the geoid's height N over the ellipsoid [m] (Earth KML's heights over the sea; 0 on Moon/Mars); null while its map is not in */
  geoid?(lat: number, lon: number, body?: GisBody): number | null;
  /** the ground at the middle of the view [°] — where a model file added alone is put (G4-3D); null: no ground there */
  aim?(): Promise<{ lat: number; lon: number } | null>;
  /** (E3) the free camera's view now as a framing (its place, a point 1 km ahead looked at), null when not in the free camera */
  pose?(): Framing | null;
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
  if (/\.(glb|gltf|dae)(\?|$)/.test(u)) return "model";
  if (/\.geojson(\?|$)|[?&](f|format|outputformat)=(geo)?json/.test(u)) return "geojson";
  if (/service=wmts|\/wmts|wmtscapabilities/.test(u)) return "wmts";
  if (/service=wms|\/wms|\/ows|mapserv|geoserver/.test(u)) return "wms";
  return null;
}

/** The capabilities' URL of a service endpoint (its own query kept; the request added unless already there). */
export function capabilitiesUrl(url: string, kind: "wms" | "wmts", version?: string): string {
  const u = new URL(url);
  if (kind === "wmts" && /\.xml$/i.test(u.pathname)) return url;
  const has = (k: string) => [...u.searchParams.keys()].some((q) => q.toLowerCase() === k);
  if (!has("service")) u.searchParams.set("SERVICE", kind.toUpperCase());
  if (!has("request")) u.searchParams.set("REQUEST", "GetCapabilities");
  // (E4: the version the player chose asked of the capabilities too)
  if (version) {
    for (const k of [...u.searchParams.keys()]) if (k.toLowerCase() === "version") u.searchParams.delete(k);
    u.searchParams.set("VERSION", version);
  }
  return u.toString();
}

const WMS_CRS = new Set(["EPSG:3857", "EPSG:4326", "CRS:84"]);
/** (E4) A WMS's options checked: known versions and systems only, short strings, a TIME without control characters. */
export function cleanWms(w: WmsOptions): WmsOptions {
  const o: WmsOptions = {};
  if (w.version === "1.1.1" || w.version === "1.3.0") o.version = w.version;
  if (typeof w.format === "string" && /^[\w.+-]+\/[\w.+;= -]+$/.test(w.format.trim())) o.format = w.format.trim().slice(0, 64);
  if (typeof w.style === "string") o.style = w.style.trim().slice(0, 120);
  if (typeof w.crs === "string" && WMS_CRS.has(w.crs)) o.crs = w.crs;
  if (typeof w.time === "string") o.time = w.time.replace(/[^\w:./,+-]/g, "").slice(0, 120);
  return o;
}

/** (E4) An XYZ's options checked: levels 0…22, subdomains as short names, 256 or 512 px, a short credit. */
export function cleanXyz(x: XyzOptions): XyzOptions {
  const o: XyzOptions = {};
  const lv = (v: unknown) => (Number.isFinite(v) ? Math.max(0, Math.min(22, Math.round(v as number))) : undefined);
  const a = lv(x.minZ),
    b = lv(x.maxZ);
  if (a !== undefined) o.minZ = a;
  if (b !== undefined) o.maxZ = Math.max(b, a ?? 0);
  if (Array.isArray(x.subdomains)) {
    const s = x.subdomains.map((v) => String(v).trim()).filter((v) => /^[\w-]{1,32}$/.test(v));
    if (s.length) o.subdomains = s.slice(0, 16);
  }
  if (x.size === 256 || x.size === 512) o.size = x.size;
  if (typeof x.credit === "string") o.credit = x.credit.trim().slice(0, 200);
  return o;
}

/** (E4) An import's options worth keeping (null: none). */
function importOpts(o: ImportOptions): ImportOptions | null {
  const k: ImportOptions = {};
  if (o.kind) k.kind = o.kind;
  if (o.title?.trim()) k.title = o.title.trim().slice(0, 120);
  if (o.proxy) k.proxy = true;
  if (o.wms) k.wms = cleanWms(o.wms);
  if (o.xyz) k.xyz = cleanXyz(o.xyz);
  return Object.keys(k).length ? k : null;
}

/** Project, selection, imagery, view, or playback controls for the selected 3D object. */
export type GisEvent = "changed" | "selected" | "image" | "view" | "animation-ready";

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
  /** the layers' order, bottom first: image layers and vector documents (E1 — a hidden one keeps its place; one shown that is not
   *  in it yet drawn on top, as before: stack()) */
  order: string[] = [];
  /** (E1) the whole GIS's opacity, over every layer's (the drape and the marks); kept with the project */
  globalOpacity = 1;
  selected: string | null = null;
  /** the 3D objects' extents once made (gis/models3d.ts GisModels.extent): their outline on the ground (lon, lat [°]) and heights
   *  over the ellipsoid [m] — « Aller à » frames an object by them, the drape outlines the one selected */
  objects: ((featureId: string) => { rings: [number, number][][]; hLow: number; hHigh: number } | null) | null = null;
  /** whether the viewer is open (its drawing and its requests asked only then) */
  open = false;
  private listeners = new Set<(e: GisEvent) => void>();
  private saving: Promise<void> = Promise.resolve();
  private restoring: Promise<void> = Promise.resolve();
  private introducedExamples = new Set<string>();
  private loadingExamples = new Map<string, Promise<string>>();
  /** bumped at every change: the drawers' cache key */
  rev = 0;
  /** the KMZ archives read: their entries (a source's, a linked KMZ's `<source>~<n>`) */
  private archives = new Map<string, Map<string, Uint8Array>>();
  /** the blob URLs made of their entries (revoked with the source) */
  private blobs = new Map<string, string>();
  /** the network links, by their folder's layer id */
  readonly links = new Map<string, LinkState>();
  private linkLoads = 0;
  private linkQueue: string[] = [];
  /** icons and ground overlays' pictures */
  readonly images: GisImages;
  private imageTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private store: GisStore,
    public host: GisHost | null = null,
  ) {
    // (pictures come in bursts — a superoverlay's tiles —: the drawers told at most every 150 ms)
    this.images = new GisImages(() => {
      this.imageTimer ??= setTimeout(() => {
        this.imageTimer = null;
        this.emit("image");
      }, 150);
    });
  }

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
    // (a network link's documents are fetched again when wanted: not kept)
    const layers = [...this.layers.values()].filter((l) => !l.transient);
    return {
      v: 1,
      sources: [...this.sources.values()],
      layers,
      order: this.order.filter((id) => !this.layers.get(id)?.transient),
      opacity: this.globalOpacity,
      buildings: this.buildings,
      animations: this.animations,
      trackPlays: this.trackPlays,
      hiddenFeatures: [...this.hiddenFeatures],
      views: this.views,
      introducedExamples: [...this.introducedExamples],
    };
  }
  /** (G4-3D, animations) the 3D objects' animations as the player set them (gis/models3d.ts GisAnimations), by feature */
  animations: Record<string, GisAnimKept> = {};
  animationReady(featureId: string) {
    if (this.selected === featureId) this.emit("animation-ready");
  }
  /** (G4-3D, animations) a feature's animation settings kept with the project (null: its own again — its attributes, the defaults) */
  keepAnimation(featureId: string, k: GisAnimKept | null) {
    const was = JSON.stringify(this.animations[featureId] ?? null);
    if (was === JSON.stringify(k)) return;
    if (k) this.animations[featureId] = { ...k };
    else delete this.animations[featureId];
    void this.save();
  }
  /** (PLAN-DRONE-AAA D2) the tracks' playbacks as the player set them (gis/track-play.ts TrackPlayKept), by feature */
  trackPlays: Record<string, TrackPlayKept> = {};
  /** (D2) a track's playback settings kept with the project (null: the defaults again); the time kept at a tenth of a second */
  keepTrackPlay(featureId: string, k: TrackPlayKept | null) {
    const v = k ? { ...k, t: Math.round(k.t * 10) / 10 } : null;
    if (JSON.stringify(this.trackPlays[featureId] ?? null) === JSON.stringify(v)) return;
    if (v) this.trackPlays[featureId] = v;
    else delete this.trackPlays[featureId];
    void this.save();
  }
  /** (G5, 5th lot) the game's building selected and the layers joined, kept with the project (gis/building-keep.ts) */
  buildings: GisBuildingsKept = { selected: null, joins: [] };
  /** (G5, 5th lot) what the project keeps of the buildings set: written with it (no redraw) */
  keepBuildings(k: GisBuildingsKept) {
    if (JSON.stringify(k) === JSON.stringify(this.buildings)) return;
    this.buildings = k;
    void this.save();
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
  load() {
    this.restoring = this.restore();
    return this.restoring;
  }

  private async restore() {
    let p: GisProject | null = null;
    try {
      p = await this.store.loadProject();
    } catch (e) {
      console.warn("[gis] project not read", e);
    }
    if (!p) return;
    this.introducedExamples = new Set(p.introducedExamples ?? []);
    for (const s of p.sources) this.sources.set(s.id, s);
    for (const l of p.layers) this.layers.set(l.id, l);
    if (p.buildings) this.buildings = { selected: p.buildings.selected ?? null, joins: p.buildings.joins ?? [] };
    if (p.animations && typeof p.animations === "object") this.animations = { ...p.animations };
    if (p.trackPlays && typeof p.trackPlays === "object") this.trackPlays = { ...p.trackPlays };
    if (Array.isArray(p.hiddenFeatures)) this.hiddenFeatures = new Set(p.hiddenFeatures.filter((x) => typeof x === "string"));
    if (Array.isArray(p.views))
      this.views = p.views.filter((v) => v && typeof v.name === "string" && v.f && Number.isFinite(v.f.lat) && Number.isFinite(v.f.aimLat));
    this.order = p.order.filter((id) => this.layers.has(id));
    this.globalOpacity = Number.isFinite(p.opacity) ? Math.max(0, Math.min(1, p.opacity!)) : 1;
    for (const s of p.sources)
      if (s.kind === "kml" || s.kind === "geojson" || s.kind === "model") {
        const doc = await this.store.loadDoc(s.id).catch(() => null);
        try {
          // (a model by URL: its file read again from its server, else the kept bytes — resourceBytes)
          if (s.kind === "model" && s.place && /^https?:/.test(s.url)) this.readModelUrl(s);
          else if (s.kind === "model" && doc && s.place)
            this.readModelFile(s, s.url.slice(5), typeof doc === "string" ? new TextEncoder().encode(doc) : new Uint8Array(doc));
          else if (typeof doc === "string") {
            if (s.kind === "geojson") {
              this.readGeoJson(s, doc, true);
              // (E5, LM0) the player's sketches: the kept GeoJSON is theirs (per body)
              if (s.id === sketchSourceOf(s.body ?? "earth")) this.sketches[s.body ?? "earth"] = geoJsonToSketch(doc);
            } else this.readKml(s, doc, { keepSettings: true, base: s.url });
          } else if (doc) await this.readKmz(s, new Uint8Array(doc), true);
          else {
            s.state = "error";
            s.error = tf("document not kept: add it again");
          }
        } catch (e) {
          s.state = "error";
          s.error = (e as Error).message;
        }
      }
    this.emit("changed");
  }

  /** Adds a shipped sample through the normal KMZ importer, sharing a concurrent installation. */
  async addExample(sample: { id: string; file: string; body?: GisBody }, read: () => Promise<ArrayBuffer>, automatic = false) {
    await this.restoring;
    if (automatic && this.introducedExamples.has(sample.id)) return null;
    const pending = this.loadingExamples.get(sample.id);
    if (pending) return pending;
    const install = async () => {
      const body = sample.body ?? "earth";
      const existing = this.bodySources(body).find((s) => s.url === `file:${sample.file}` && s.state === "ready");
      const id = existing?.id ?? (await this.addFile(sample.file, await read(), { body }));
      if (this.sources.get(id)?.state === "ready" && !this.introducedExamples.has(sample.id)) {
        this.introducedExamples.add(sample.id);
        await this.save();
      }
      return id;
    };
    const task = install().finally(() => this.loadingExamples.delete(sample.id));
    this.loadingExamples.set(sample.id, task);
    return task;
  }

  // ---------------------------------------------------------------- resources

  /** An href of a document at `base` resolved: an absolute http(s) URL, or "" (none reachable — a file's relative path). */
  private urlResolver(base: string) {
    return (href: string): string => {
      const h = href.trim();
      if (/^data:image\//i.test(h)) return h;
      try {
        const u = new URL(h, /^https?:/.test(base) ? base : undefined);
        return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
      } catch {
        return "";
      }
    };
  }

  /** An href of an archive's entry `from` resolved: in the archive (`kmz:<archive>:<path>`), or an absolute URL. */
  private kmzResolver(archive: string, from: string, base: string) {
    const outside = this.urlResolver(base);
    return (href: string): string => {
      const h = href.trim();
      if (/^(https?:|data:)/i.test(h)) return outside(h);
      const p = zipResolve(from, h);
      if (p && this.archives.get(archive)?.has(p)) return `kmz:${archive}:${p}`;
      // (not in the archive: beside the KMZ on its server, when it came from one)
      return /^https?:/.test(base) ? outside(h) : "";
    };
  }

  /** A resource's URL to fetch (a KMZ entry's blob URL; a URL by its source's access), or null. */
  resourceUrl(ref: string, sourceId: string): string | null {
    if (ref.startsWith("kmz:")) {
      const cached = this.blobs.get(ref);
      if (cached) return cached;
      const i = ref.indexOf(":", 4);
      const bytes = this.archives.get(ref.slice(4, i))?.get(ref.slice(i + 1));
      if (!bytes || typeof URL.createObjectURL !== "function") return null;
      const ext = ref.slice(ref.lastIndexOf(".") + 1).toLowerCase();
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: MIME[ext] ?? "application/octet-stream" }));
      this.blobs.set(ref, url);
      return url;
    }
    if (ref.startsWith("data:")) return ref;
    const s = this.sources.get(sourceId);
    return /^https?:/.test(ref) ? viaAccess(ref, s?.access ?? "direct") : null;
  }

  /**
   * A source's resource's bytes (a model, its pictures — G4-3D): a KMZ's entry or a data URL as they are; a URL on a server asked
   * (by its source's access), its bytes kept in the project's store beside the source's document (`${source}#r:${url}`) — offline
   * (refused, failed, no network), the kept ones. Null when neither: noted on the source.
   */
  async resourceBytes(ref: string, sourceId: string, timeoutMs = 20_000): Promise<Uint8Array | null> {
    const url = this.resourceUrl(ref, sourceId);
    if (!url) return null;
    if (!/^https?:/.test(ref)) {
      try {
        const r = await fetch(url);
        return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
      } catch {
        return null;
      }
    }
    const key = `${sourceId}#r:${ref}`;
    try {
      const r = await fetch(url, { mode: "cors", credentials: "omit", signal: AbortSignal.timeout(timeoutMs) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (bytes.length <= RESOURCE_KEEP_MAX)
        await this.store
          .saveDoc(key, bytes.slice().buffer as ArrayBuffer)
          .catch(() => this.noteOn(sourceId, "models: a file not kept offline (storage refused)"));
      return bytes;
    } catch {
      const kept = await this.store.loadDoc(key).catch(() => null);
      if (kept instanceof ArrayBuffer) {
        this.resourcesKept++;
        return new Uint8Array(kept);
      }
      return null;
    }
  }
  /** the resources read from the project's store for want of the network since the start (resourceBytes) */
  resourcesKept = 0;

  /** A path relative to a resource (a model's picture beside its file): in the same KMZ, or on the same server; "" none. */
  resolveBeside(href: string, path: string): string {
    const p = path.trim();
    if (/^(https?:|data:)/i.test(p)) return p;
    if (href.startsWith("kmz:")) {
      const i = href.indexOf(":", 4);
      const archive = href.slice(4, i);
      const q = zipResolve(href.slice(i + 1), p);
      return q && this.archives.get(archive)?.has(q) ? `kmz:${archive}:${q}` : "";
    }
    try {
      return /^https?:/.test(href) ? new URL(p, href).toString() : "";
    } catch {
      return "";
    }
  }

  /** A note on a source (what could not be drawn, found while drawing — a 3D object), once. */
  noteOn(sourceId: string, note: string) {
    const s = this.sources.get(sourceId);
    if (!s || s.notes.includes(note)) return;
    s.notes.push(note);
    this.emit("changed");
  }

  /** A feature's picture (its icon, its ground overlay's image), or null while it comes. */
  image(f: GisFeature, ref: string): ImageBitmap | null {
    const url = this.resourceUrl(ref, f.layerId.slice(0, f.layerId.indexOf("/")));
    return url ? this.images.get(url) : null;
  }

  private dropArchives(sourceId: string) {
    for (const k of [...this.archives.keys()]) if (k === sourceId || k.startsWith(`${sourceId}~`)) this.archives.delete(k);
    const urls: string[] = [];
    for (const [ref, url] of this.blobs)
      if (ref.startsWith(`kmz:${sourceId}:`) || ref.startsWith(`kmz:${sourceId}~`)) {
        urls.push(url);
        this.blobs.delete(ref);
        URL.revokeObjectURL?.(url);
      }
    this.images.drop(urls);
  }

  // ---------------------------------------------------------------- network links

  private addLinks(sourceId: string, links: KmlLink[], depth: number) {
    for (const l of links) this.links.set(l.layerId, { link: l, sourceId, depth, state: "idle" });
    // (a link outside any Region: read at once, as Google Earth does; a superoverlay's when the view wants it)
    for (const l of links) if (!l.regions.length) this.queueLink(l.layerId);
  }

  /**
   * The links the view wants read: shown, each of their Regions active at the size `px` its box has on screen (null: not on
   * screen) — called by the drawers (the drape's levels, the Atlas's map) with their own projection.
   */
  wantLinks(px: (r: Region) => number | null) {
    for (const [id, L] of this.links) {
      if (L.state !== "idle" || !L.link.regions.length) continue;
      if (
        !L.link.regions.every((r) => {
          const p = px(r);
          return p !== null && regionActive(r, p);
        })
      )
        continue;
      if (this.shown(id)) this.queueLink(id);
    }
  }

  /** Whether a shown network link waits for the view (a superoverlay before its first document). */
  linksWaiting(): boolean {
    // (asked every frame by the drape: worked out again only when the project changed)
    if (this.waitingRev !== this.rev) {
      this.waitingRev = this.rev;
      this.waiting = false;
      for (const [id, L] of this.links)
        if (L.state === "idle" && this.shown(id)) {
          this.waiting = true;
          break;
        }
    }
    return this.waiting;
  }
  private waitingRev = -1;
  private waiting = false;

  private queueLink(id: string) {
    const L = this.links.get(id);
    if (L?.state !== "idle") return;
    L!.state = "loading";
    this.linkQueue.push(id);
    this.pumpLinks();
  }

  private pumpLinks() {
    while (this.linkLoads < 4 && this.linkQueue.length) {
      const id = this.linkQueue.shift()!;
      this.linkLoads++;
      void this.readLink(id).finally(() => {
        this.linkLoads--;
        this.pumpLinks();
      });
    }
  }

  private async readLink(id: string) {
    const L = this.links.get(id);
    const s = L && this.sources.get(L.sourceId);
    const folder = this.layers.get(id);
    if (!L || !s || !folder) return;
    const fail = (why: string) => {
      L.state = "error";
      L.error = why;
      if (!s.notes.includes(`network links not read (${why})`)) s.notes.push(`network links not read (${why})`);
    };
    const docs = [...this.links.values()].filter((q) => q.sourceId === s.id && q.state === "ready").length;
    if (docs >= MAX_LINK_DOCS) return fail(tf("over {0} documents", MAX_LINK_DOCS));
    if (L.depth >= MAX_LINK_DEPTH) return fail(tf("deeper than {0}", MAX_LINK_DEPTH));
    try {
      let text: string;
      let resolve: (h: string) => string;
      const href = L.link.href;
      if (href.startsWith("kmz:")) {
        const i = href.indexOf(":", 4);
        const archive = href.slice(4, i),
          path = href.slice(i + 1);
        const bytes = this.archives.get(archive)?.get(path);
        if (!bytes) return fail(tf("missing in the archive"));
        text = new TextDecoder().decode(bytes);
        resolve = this.kmzResolver(archive, path, s.url);
      } else {
        const res = await gisFetch(href, s.access);
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.length > MAX_DOC) return fail(tf("document over 64 MB"));
        if (isZip(bytes)) {
          const archive = `${s.id}~${this.archives.size}`;
          const files = await unzip(bytes);
          const main = kmzMain(files.keys());
          if (!main) return fail("a KMZ without a KML");
          this.archives.set(archive, files);
          text = new TextDecoder().decode(files.get(main)!);
          resolve = this.kmzResolver(archive, main, href);
        } else {
          text = new TextDecoder().decode(bytes);
          resolve = this.urlResolver(href);
        }
      }
      // (the source removed meanwhile: dropped)
      if (!this.layers.has(id)) return;
      const r = parseKml(text, s.id, { rootId: `${id}/n`, parent: id, resolve, regions: L.link.regions });
      for (const l of r.layers) this.layers.set(l.id, l);
      for (const f of r.features) this.features.set(f.id, f);
      folder.children = [r.layers[0]!.id];
      folder.box = r.layers[0]!.box;
      // (its ancestors' boxes grown with it: the 2D map and « Aller à » frame what a link brought — e2e gis-formats, 5 Dec)
      for (let p = folder.parent ? this.layers.get(folder.parent) : undefined; p; p = p.parent ? this.layers.get(p.parent) : undefined)
        p.box = boxUnion(p.box, folder.box);
      for (const n of r.notes) if (!s.notes.includes(n)) s.notes.push(n);
      L.state = "ready";
      this.addLinks(s.id, r.links, L.depth + 1);
      this.emit("changed");
    } catch (e) {
      fail(e instanceof ZipError || e instanceof GisFetchError ? e.message : tf("could not read it ({0})", (e as Error).message));
    }
  }

  // ---------------------------------------------------------------- adding

  /** A source added from a URL (its kind guessed, else sniffed). The source's id; its state says how it went. */
  async addUrl(raw: string, o: ImportOptions & { signal?: AbortSignal } = {}): Promise<string> {
    const url = raw.trim();
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      throw new GisFetchError("not a URL");
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new GisFetchError("only http and https URLs");
    // (E4) a WFS: its feature type asked by GetFeature in GeoJSON
    if (o.kind === "wfs") {
      if (!o.wfsType) throw new GisFetchError("a WFS: choose its feature type first");
      return this.addWfs(url, o.wfsType, o);
    }
    const fmt: ImportFormat | null = o.kind === "gpx" || o.kind === "csv" ? o.kind : null;
    const kind: SourceKind | null = fmt ? "geojson" : ((o.kind as SourceKind | undefined) ?? guessKind(url));
    // (a 3D model's file by its URL: put where the view looks, read from its server — G4-3D)
    if (kind === "model") return this.addModelUrl(url, o.signal);
    const id = sourceIdOf(url);
    const existing = this.sources.get(id);
    const opts = importOpts(o);
    const body: GisBody = o.body ?? this.body;
    if (existing && existing.state === "ready" && !opts && (existing.body ?? "earth") === body) return id;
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
      ...(opts ? { opts } : {}),
      ...(body !== "earth" ? { body } : {}),
    };
    this.sources.set(id, s);
    this.emit("changed");
    let skipped = 0;
    try {
      if (kind === "xyz") this.readXyz(s);
      else {
        const target =
          kind === "kml" || kind === "geojson" ? url : capabilitiesUrl(url, kind ?? "wms", kind === "wms" ? o.wms?.version : undefined);
        const { access, res } = await probeFetch(target, { signal: o.signal, proxy: o.proxy });
        s.access = access;
        if (!res.ok) throw new GisFetchError(`HTTP ${res.status}`, res.status);
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.length > MAX_DOC) throw new GisFetchError("document over 64 MB");
        let body = isZip(bytes) ? "" : new TextDecoder().decode(bytes);
        // (E4) a GPX or a CSV of places — forced, or seen in the answer —: read as GeoJSON, kept as such
        const asText =
          fmt ?? (isZip(bytes) ? null : isGpx(body) ? "gpx" : !isGeoJson(body) && !capsKind(body) && isPlacesCsv(body) ? "csv" : null);
        if (asText) {
          const r = asGeoJsonText(body, asText);
          body = r.text;
          s.format = asText;
          skipped = r.skipped ?? 0;
        }
        const sniffed = isZip(bytes) ? "kml" : isGeoJson(body) ? "geojson" : (capsKind(body) ?? kind);
        if (sniffed === "wfs") {
          const c = parseWfsCaps(body);
          throw new ServiceError(
            `a WFS: choose its feature type in Import (${c.types
              .slice(0, 6)
              .map((t) => t.name)
              .join(", ")})`,
          );
        }
        if (isZip(bytes)) {
          s.kind = "kml";
          await this.readKmz(s, bytes);
          await this.store
            .saveDoc(id, bytes.slice().buffer as ArrayBuffer)
            .catch(() => s.notes.push("document not kept offline (storage refused)"));
        } else if (sniffed === "geojson") {
          s.kind = "geojson";
          this.readGeoJson(s, body);
          await this.store.saveDoc(id, body).catch(() => s.notes.push("document not kept offline (storage refused)"));
        } else if (sniffed === "kml") {
          s.kind = "kml";
          this.readKml(s, body, { base: url });
          await this.store.saveDoc(id, body).catch(() => s.notes.push("document not kept offline (storage refused)"));
        } else if (sniffed === "wmts") {
          s.kind = "wmts";
          this.readWmts(s, body, target);
        } else {
          s.kind = "wms";
          this.readWms(s, body);
        }
      }
      // (E4) the import's options laid over what was read: a WMS's, the title; rows left out said (after the reading, which sets the notes)
      if (skipped) s.notes.push(`${skipped} rows without a place left out`);
      if (s.kind === "wms" && o.wms) this.applyWms(s, o.wms);
      if (o.title?.trim()) this.retitle(s, o.title);
      s.state = "ready";
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        this.sources.delete(id);
        this.emit("changed");
        throw e;
      }
      s.state = "error";
      s.error =
        e instanceof ServiceError || e instanceof GisFetchError || e instanceof ZipError || e instanceof FormatError
          ? e.message
          : tf("could not read it ({0})", (e as Error).message);
    }
    await this.save();
    this.emit("changed");
    return id;
  }

  // ---------------------------------------------------------------- (E4) import: WFS, pasted text, options

  /** (E4) A WFS's feature types read from its capabilities (straight, else through the proxy; `proxy`: through it at once). */
  async wfsTypes(raw: string, o: { proxy?: boolean; signal?: AbortSignal } = {}): Promise<WfsCaps & { endpoint: string; access: string }> {
    const url = raw.trim();
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(service|request|version|typename|typenames)$/i.test(k)) u.searchParams.delete(k);
    u.searchParams.set("SERVICE", "WFS");
    u.searchParams.set("REQUEST", "GetCapabilities");
    const { access, res } = await probeFetch(u.toString(), { signal: o.signal, proxy: o.proxy });
    if (!res.ok) throw new GisFetchError(`HTTP ${res.status}`, res.status);
    const c = parseWfsCaps(await res.text());
    return { ...c, endpoint: c.getFeature ?? url, access };
  }

  /** (E4) A WFS feature type added: its GetFeature in GeoJSON, read as a GeoJSON source titled by the type. */
  async addWfs(raw: string, typeName: string, o: ImportOptions & { signal?: AbortSignal } = {}): Promise<string> {
    let endpoint = raw.trim();
    let format: string | null = "application/json";
    let title = o.title?.trim() || typeName;
    try {
      const c = await this.wfsTypes(endpoint, o);
      endpoint = c.endpoint;
      format = c.json ?? format;
      if (!o.title?.trim()) title = c.types.find((t) => t.name === typeName)?.title || typeName;
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      // (capabilities not read: GetFeature asked at the URL given, in GeoJSON)
    }
    const id = await this.addUrl(wfsGetFeatureUrl(endpoint, typeName, { format }), {
      kind: "geojson",
      title,
      proxy: o.proxy,
      signal: o.signal,
    });
    const s = this.sources.get(id);
    if (s) {
      s.format = "wfs";
      s.opts = { ...(s.opts ?? {}), kind: "wfs", wfsType: typeName, ...(o.proxy ? { proxy: true } : {}) };
      await this.save();
      this.emit("changed");
    }
    return id;
  }

  /** (E4) Text pasted (GeoJSON, KML, GPX, CSV of places, WKT lines) added as a document: its source's id. */
  async addText(text: string, o: { kind?: "geojson" | "kml" | "gpx" | "csv" | "wkt"; title?: string } = {}): Promise<string> {
    const kind = o.kind ?? sniffText(text);
    if (!kind) throw new FormatError("not a GeoJSON, KML, GPX, CSV of places nor WKT");
    const title = o.title?.trim() || `${({ geojson: "GeoJSON", kml: "KML", gpx: "GPX", csv: "CSV", wkt: "WKT" } as const)[kind]} collé`;
    const id = await this.addFile(`${title}.${kind}`, text, { kind, title });
    const s = this.sources.get(id);
    if (s && s.state === "ready") {
      s.format = kind === "geojson" || kind === "kml" ? "text" : kind;
      await this.save();
      this.emit("changed");
    }
    return id;
  }

  /** (E4) A WMS source's options (version, format, style, CRS, TIME) laid over its layers' requests, kept. */
  setWmsOptions(sourceId: string, w: WmsOptions): boolean {
    const s = this.sources.get(sourceId);
    if (!s || s.kind !== "wms") return false;
    this.applyWms(s, w);
    void this.save();
    this.emit("changed");
    return true;
  }

  /** (E4) An XYZ source's options (levels, `{s}`, tile size, credit), kept. */
  setXyzOptions(sourceId: string, x: XyzOptions): boolean {
    const s = this.sources.get(sourceId);
    if (!s || s.kind !== "xyz") return false;
    s.opts = { ...(s.opts ?? {}), xyz: { ...(s.opts?.xyz ?? {}), ...cleanXyz(x) } };
    this.applyXyz(s);
    void this.save();
    this.emit("changed");
    return true;
  }

  private applyWms(s: GisSource, w: WmsOptions) {
    const W = { ...(s.opts?.wms ?? {}), ...cleanWms(w) };
    s.opts = { ...(s.opts ?? {}), wms: W };
    for (const l of this.layers.values()) {
      const m = l.sourceId === s.id ? l.image?.wms : undefined;
      if (!m) continue;
      if (W.version) m.version = W.version;
      if (W.format) m.format = W.format;
      if (W.style !== undefined) m.style = W.style;
      if (W.crs) m.crs = W.crs;
      if (W.time !== undefined) {
        const dims = { ...m.dims };
        if (W.time) dims.TIME = W.time;
        else delete dims.TIME;
        m.dims = dims;
      }
    }
    s.rev++;
  }

  private applyXyz(s: GisSource) {
    const X = s.opts?.xyz ?? {};
    for (const id of s.layers) {
      const l = this.layers.get(id);
      if (!l?.image?.xyz) continue;
      l.image.xyz = {
        template: l.image.xyz.template,
        ...(X.subdomains?.length ? { subdomains: X.subdomains } : {}),
        ...(X.size ? { size: X.size } : {}),
        ...(X.minZ ? { minZ: X.minZ } : {}),
      };
      l.image.maxZ = X.maxZ ?? 19;
    }
    if (X.credit !== undefined) s.attribution = X.credit || undefined;
    s.rev++;
  }

  /** A source and its top layer titled as the player chose. */
  private retitle(s: GisSource, title: string) {
    const t = title.trim().slice(0, 120);
    s.title = t;
    s.opts = { ...(s.opts ?? {}), title: t };
    const top = this.layers.get(s.layers[0] ?? "");
    if (top) top.title = t;
  }

  /** A source added from a file the player chose: KML, KMZ (a ZIP archive), GeoJSON — (E4) GPX, CSV of places, WKT lines. */
  async addFile(
    name: string,
    data: ArrayBuffer | Uint8Array | string,
    o: { kind?: "geojson" | "kml" | "gpx" | "csv" | "wkt"; title?: string; body?: GisBody } = {},
  ): Promise<string> {
    const bytes = typeof data === "string" ? null : data instanceof Uint8Array ? data : new Uint8Array(data);
    if ((bytes?.length ?? (data as string).length) > MAX_DOC) throw new GisFetchError("file over 64 MB");
    const zip = !!bytes && isZip(bytes);
    // (a 3D object's file alone: put where the view looks — G4-3D)
    if (/\.(glb|gltf|dae)$/i.test(name) || (bytes && isGlb(bytes)))
      return this.addModelFile(name, bytes ?? new TextEncoder().encode(data as string));
    let text = typeof data === "string" ? data : zip ? "" : new TextDecoder().decode(bytes!);
    let h = 0;
    if (bytes) for (let i = 0; i < bytes.length; i += Math.max(1, bytes.length >> 12)) h = (Math.imul(h, 31) + bytes[i]!) | 0;
    const id = sourceIdOf(`file:${name}:${bytes?.length ?? text.length}:${bytes ? h : text.slice(0, 4096)}`);
    // (E4) a GPX, a CSV of places, WKT lines: read as GeoJSON (kept as such)
    const fmt =
      o.kind === "gpx" || o.kind === "csv" || o.kind === "wkt"
        ? o.kind
        : zip || o.kind
          ? null
          : /\.gpx$/i.test(name) || isGpx(text)
            ? "gpx"
            : /\.(csv|tsv)$/i.test(name) || (/\.txt$/i.test(name) && isPlacesCsv(text))
              ? "csv"
              : /\.wkt$/i.test(name)
                ? "wkt"
                : null;
    let skipped = 0;
    let readErr: string | null = null;
    if (fmt)
      try {
        const r = asGeoJsonText(text, fmt);
        text = r.text;
        skipped = r.skipped ?? 0;
      } catch (e) {
        readErr = (e as Error).message;
      }
    const geo = !zip && o.kind !== "kml" && (!!fmt || o.kind === "geojson" || /\.(geo)?json$/i.test(name) || isGeoJson(text));
    const body: GisBody = o.body ?? this.body;
    const s: GisSource = {
      id,
      kind: geo ? "geojson" : "kml",
      url: `file:${name}`,
      title: name,
      access: "direct",
      state: "loading",
      notes: [],
      rev: 1,
      added: Date.now(),
      layers: [],
      ...(body !== "earth" ? { body } : {}),
    };
    if (fmt) s.format = fmt;
    this.sources.set(id, s);
    try {
      if (readErr) throw new FormatError(readErr);
      if (zip) await this.readKmz(s, bytes!);
      else if (geo) this.readGeoJson(s, text);
      else {
        if (capsKind(text) !== "kml") throw new GisFetchError("not a KML, KMZ, GeoJSON, GPX, CSV of places nor WKT document");
        this.readKml(s, text, {});
      }
      if (skipped) s.notes.push(`${skipped} rows without a place left out`);
      if (o.title?.trim()) this.retitle(s, o.title);
      s.state = "ready";
      const keep = zip ? (bytes!.slice().buffer as ArrayBuffer) : text;
      await this.store.saveDoc(id, keep).catch(() => s.notes.push("document not kept for the next session (storage refused)"));
    } catch (e) {
      s.state = "error";
      s.error = (e as Error).message;
    }
    await this.save();
    this.emit("changed");
    return id;
  }

  /** A model file added alone: kept whole (its bytes as an archive of one entry: offline), placed at the view's aim. */
  private async addModelFile(name: string, bytes: Uint8Array): Promise<string> {
    const at = (await this.host?.aim?.()) ?? null;
    const id = sourceIdOf(`model:${name}:${bytes.length}:${at ? at.lat.toFixed(6) + at.lon.toFixed(6) : ""}`);
    const s: GisSource = {
      id,
      kind: "model",
      url: `file:${name}`,
      title: name,
      access: "direct",
      state: "loading",
      notes: [],
      rev: 1,
      added: Date.now(),
      layers: [],
      place: at ? [at.lat, at.lon] : undefined,
    };
    this.sources.set(id, s);
    if (!at) {
      s.state = "error";
      s.error = tf("no ground in the middle of the view to put it on");
    } else {
      this.readModelFile(s, name, bytes);
      s.state = "ready";
      await this.store
        .saveDoc(id, bytes.slice().buffer as ArrayBuffer)
        .catch(() => s.notes.push("not kept for the next session (storage refused)"));
    }
    await this.save();
    this.emit("changed");
    return id;
  }

  /**
   * A model file by its URL (`.glb`, `.gltf` — its buffers and pictures beside it on its server —, `.dae`): put at the view's aim,
   * its file asked once here (straight, else through the proxy: the access kept) and kept with the project like a KML's models'
   * files (resourceBytes) — offline, the kept bytes.
   */
  private async addModelUrl(url: string, signal?: AbortSignal): Promise<string> {
    const at = (await this.host?.aim?.()) ?? null;
    const id = sourceIdOf(`model:${url}:${at ? at.lat.toFixed(6) + at.lon.toFixed(6) : ""}`);
    const name = decodeURIComponent(new URL(url).pathname.split("/").pop() || "model");
    const s: GisSource = {
      id,
      kind: "model",
      url,
      title: name,
      access: "direct",
      state: "loading",
      notes: [],
      rev: 1,
      added: Date.now(),
      layers: [],
      place: at ? [at.lat, at.lon] : undefined,
    };
    this.sources.set(id, s);
    this.emit("changed");
    try {
      if (!at) throw new ServiceError("no ground in the middle of the view to put it on");
      const { access, res } = await probeFetch(url, { signal });
      s.access = access;
      if (!res.ok) throw new GisFetchError(`HTTP ${res.status}`, res.status);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length > MAX_DOC) throw new GisFetchError("model over 64 MB");
      // (kept now as its resource: the reader's ask may come offline)
      if (bytes.length <= RESOURCE_KEEP_MAX)
        await this.store
          .saveDoc(`${id}#r:${url}`, bytes.slice().buffer as ArrayBuffer)
          .catch(() => s.notes.push("not kept for the next session (storage refused)"));
      this.readModelUrl(s);
      s.state = "ready";
    } catch (e) {
      s.state = "error";
      s.error = (e as Error).message;
    }
    await this.save();
    this.emit("changed");
    return id;
  }

  private readModelUrl(s: GisSource) {
    const name = s.title;
    this.readModelFile(s, name, null, s.url);
  }

  private readModelFile(s: GisSource, name: string, bytes: Uint8Array | null, href?: string) {
    this.dropLayers(s);
    if (bytes) this.archives.set(s.id, new Map([[name, bytes]]));
    const [lat, lon] = s.place!;
    const layer: GisLayer = {
      id: `${s.id}/m`,
      sourceId: s.id,
      name,
      title: name,
      children: [],
      parent: null,
      visible: true,
      opacity: 1,
      box: { w: lon - 0.001, s: lat - 0.001, e: lon + 0.001, n: lat + 0.001 },
      queryable: true,
      features: 1,
    };
    this.layers.set(layer.id, layer);
    const f: GisFeature = {
      id: `${layer.id}#0`,
      layerId: layer.id,
      name,
      props: {},
      geom: { type: "Point", c: [lon, lat] },
      alt: "clampToGround",
      style: {},
      box: layer.box,
      model: { href: href ?? `kmz:${s.id}:${name}`, pose: { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] } },
    };
    this.features.set(f.id, f);
    s.layers = [layer.id];
    if (!href && /\.gltf$/i.test(name))
      s.notes.push("a .gltf alone: its external buffers and pictures are not reachable (a GLB, a KMZ or its URL holds them)");
  }

  // ---- (PLAN-DRONE-AAA D1) timed tracks: the drone packages' exact ones (kerr-drone.json), else the KML's gx:Track read again
  /** each source's tracks' origin: its drone package read (its flights in its KML's order), or its KML's text */
  private trackSrc = new Map<string, { pkg?: DronePackage; kml?: string; read?: Map<number, Track> }>();
  /** the tracks made, by `<feature id>:<k>` (k: the track's number in its document) */
  private trackMade = new Map<string, Track | null>();

  /** The features of the shown layers that hold a timed track (gx:Track), on the body shown. */
  trackFeatures(): GisFeature[] {
    return [...this.shownFeatures()].filter((f) => !!f.track?.length);
  }

  /** (PLAN-DRONE-AAA D3) the photos shown (KML PhotoOverlays, a drone package's) */
  photoFeatures(): GisFeature[] {
    return [...this.shownFeatures()].filter((f) => !!f.photo);
  }

  /**
   * (D3) A photo's pose: its drone package's (the manifest's photo of its id: exact), else its KML's — its camera's height over the
   * sea + N (`geoid`: null until its map is in), over the ground (`ground`) for a relative one. null: not a photo, or not placed yet.
   */
  photoOf(featureId: string, geoid: GeoidN | null, ground: (lat: number, lon: number) => number | null): PhotoPose | null {
    const f = this.features.get(featureId);
    const ph = f?.photo;
    if (!f || !ph) return null;
    const pkg = this.trackSrc.get(f.layerId.split("/")[0]!)?.pkg;
    const m = pkg && f.srcId ? pkg.manifest.photos.find((x) => x.id === f.srcId) : undefined;
    if (m) return poseOfDronePhoto(m, ph.href);
    let h: number | null;
    if (ph.altMode === "absolute") h = geoid ? ph.alt + geoid(ph.lat, ph.lon) : null;
    else {
      const g = ground(ph.lat, ph.lon);
      h = g === null ? null : g + (ph.altMode === "relativeToGround" ? ph.alt : 0);
    }
    return h === null ? null : poseOfKmlPhoto(ph, f.name, h);
  }

  /** (PLAN-DRONE-AAA D4) A drone scan's manifest entry, for the feature of its KML Model (the Placemark of its id); null: none. */
  scanOf(featureId: string): DroneScan | null {
    const f = this.features.get(featureId);
    if (!f?.srcId) return null;
    return this.trackSrc.get(f.layerId.split("/")[0]!)?.pkg?.manifest.scans.find((x) => x.id === f.srcId) ?? null;
  }
  private scanFeet = new Map<string, Promise<[number, number][][] | null>>();
  /**
   * (D4) A drone scan's footprint — its package's GeoJSON, each polygon's outer ring (lon, lat [°]): the pieces it stands on, as the
   * workshop drew them (T4) —, the buildings, lamps and turbines it masks; null: not a package's scan, or none given (its mesh's
   * hull then).
   */
  scanFootprint(featureId: string): Promise<[number, number][][] | null> {
    const had = this.scanFeet.get(featureId);
    if (had) return had;
    const p = (async () => {
      const f = this.features.get(featureId);
      const href = (f as (GisFeature & { model?: { href: string } }) | undefined)?.model?.href;
      const s = this.scanOf(featureId);
      if (!f || !s?.footprint || !href?.startsWith("kmz:")) return null;
      const sid = f.layerId.split("/")[0]!;
      const b = await this.resourceBytes(`kmz:${href.slice(4, href.indexOf(":", 4))}:${s.footprint}`, sid);
      if (!b) return null;
      try {
        const j = JSON.parse(new TextDecoder().decode(b)) as { features?: { geometry?: { type: string; coordinates: unknown } }[] };
        const out: [number, number][][] = [];
        for (const ft of j.features ?? []) {
          const g = ft.geometry;
          const polys = g?.type === "Polygon" ? [g.coordinates] : g?.type === "MultiPolygon" ? (g.coordinates as unknown[]) : [];
          for (const poly of polys as number[][][][]) {
            const ring = poly[0]
              ?.filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1]))
              .map((c) => [c[0]!, c[1]!] as [number, number]);
            if (ring && ring.length >= 3) out.push(ring);
          }
        }
        return out.length ? out : null;
      } catch {
        return null;
      }
    })();
    this.scanFeet.set(featureId, p);
    return p;
  }

  /** A drone package's manifest for a source (null: none — a KML or GPX track). */
  droneOf(sourceId: string): DroneManifest | null {
    return this.trackSrc.get(sourceId)?.pkg?.manifest ?? null;
  }

  /**
   * A feature's track (its first, or its k-th gx:Track): from its source's drone package — the flight of the same number, its name
   * and its first place checked against the KML's —, else read from its KML (its heights over the sea need the geoid: null until
   * its map is in, `geoid`). null: none, or not joined (said in its source's notes).
   */
  trackOf(featureId: string, geoid: GeoidN | null, k = 0): Track | null {
    const f = this.features.get(featureId);
    const n = f?.track?.[k];
    // (a track hidden by its own switch: none — not played, its playback stopped at its next frame)
    if (!f || n === undefined || this.hiddenFeatures.has(featureId)) return null;
    const key = `${featureId}:${k}`;
    if (this.trackMade.has(key)) return this.trackMade.get(key)!;
    const sid = f.layerId.split("/")[0]!;
    const src = this.trackSrc.get(sid);
    if (!src) return null;
    let T: Track | null = null;
    if (src.pkg) {
      // (a flight is a Placemark — one gx:Track, or a gx:MultiTrack of its pieces between gaps —: the package's flights in the
      // order of the source's track Placemarks; the whole flight, gaps and all, whichever piece is asked)
      const rank = [...this.features.values()].filter((x) => x.track?.length && x.layerId.split("/")[0] === sid).indexOf(f);
      T = src.pkg.tracks[rank] ?? null;
      // (the KML's line and the package's flight must be the same: its first place within 1 m)
      const g = f.geom?.type === "Multi" ? f.geom.g[0] : f.geom;
      const first = g?.type === "LineString" ? g.c[0] : undefined;
      if (T && first) {
        const dLat = (T.lat[0]! - first[1]!) * 111_320,
          dLon = (T.lon[0]! - first[0]!) * 111_320 * Math.cos((first[1]! * Math.PI) / 180);
        if (Math.hypot(dLat, dLon) > 1) {
          this.noteOn(sid, `track ${n + 1}: the KML's line and the package's flight differ — not played`);
          T = null;
        }
      }
    } else if (src.kml) {
      if (!geoid) return null;
      // (the document's tracks read once, by their numbers)
      src.read ??= (() => {
        const r = tracksFromKml(src.kml, geoid);
        for (const note of r.notes) this.noteOn(sid, note);
        return new Map(r.tracks.map((t) => [Number(t.id.slice(4)), t]));
      })();
      T = src.read.get(n) ?? null;
    }
    this.trackMade.set(key, T);
    return T;
  }

  private dropTracks(sourceId: string) {
    this.trackSrc.delete(sourceId);
    for (const k of [...this.trackMade.keys()]) if (k.startsWith(`${sourceId}/`)) this.trackMade.delete(k);
  }

  private dropLayers(s: GisSource) {
    this.dropTracks(s.id);
    for (const [id, l] of this.layers) if (l.sourceId === s.id) this.layers.delete(id);
    for (const [id, f] of this.features) if (f.layerId.startsWith(`${s.id}/`)) this.features.delete(id);
    for (const [id, L] of this.links) if (L.sourceId === s.id) this.links.delete(id);
    this.linkQueue = this.linkQueue.filter((id) => this.links.has(id));
    this.dropArchives(s.id);
    this.order = this.order.filter((id) => this.layers.has(id));
    s.layers = [];
  }

  /** A document's layers and features taken in (`keepSettings`: a reload — the layers' switches and opacities kept). */
  private take(s: GisSource, r: { title: string; layers: GisLayer[]; features: GisFeature[]; notes: string[] }, keepSettings: boolean) {
    const kept = keepSettings ? new Map([...this.layers].filter(([, l]) => l.sourceId === s.id)) : new Map<string, GisLayer>();
    if (!keepSettings) this.dropLayers(s);
    else {
      for (const [id, f] of this.features) if (f.layerId.startsWith(`${s.id}/`)) this.features.delete(id);
      for (const [id, L] of this.links) if (L.sourceId === s.id) this.links.delete(id);
    }
    s.title = r.title || s.title;
    s.notes = r.notes;
    for (const l of r.layers) {
      const k = kept.get(l.id);
      this.layers.set(l.id, k ? { ...l, visible: k.visible, opacity: k.opacity, drape: k.drape, style: k.style, flight: k.flight } : l);
    }
    for (const f of r.features) this.features.set(f.id, f);
    s.layers = [r.layers[0]!.id];
    // (E4) a title given at the import outlives the document's own, at every reading
    if (s.opts?.title) this.retitle(s, s.opts.title);
  }

  private readKml(s: GisSource, doc: string, o: { keepSettings?: boolean; base?: string; resolve?: (h: string) => string } = {}) {
    const resolve = o.resolve ?? this.urlResolver(o.base ?? s.url);
    const r = parseKml(doc, s.id, { resolve });
    this.take(s, r, !!o.keepSettings);
    this.addLinks(s.id, r.links, 0);
    // (PLAN-DRONE-AAA D1: its gx:Tracks read when first played — a drone package's come from its manifest, set by readKmz)
    if (r.features.some((f) => f.track?.length)) {
      const cur = this.trackSrc.get(s.id);
      this.trackSrc.set(s.id, { pkg: cur?.pkg, kml: doc });
      for (const k of [...this.trackMade.keys()]) if (k.startsWith(`${s.id}/`)) this.trackMade.delete(k);
    }
  }

  /** A KMZ: its archive read (hostile: zip.ts's guards), its main KML with its entries (icons, overlays, linked KML). */
  private async readKmz(s: GisSource, bytes: Uint8Array, keepSettings = false) {
    const files = await unzip(bytes);
    const main = kmzMain(files.keys());
    if (!main) throw new ZipError("a KMZ without a KML document");
    // (PLAN-DRONE-AAA D0/D1: a drone's package — its manifest read as hostile, the whole archive refused on a flaw)
    const pkg = isDronePackage(files.keys()) ? readDronePackage(files) : null;
    if (!keepSettings) this.dropLayers(s);
    else this.dropArchives(s.id);
    this.dropTracks(s.id);
    if (pkg) this.trackSrc.set(s.id, { pkg });
    this.archives.set(s.id, files);
    const base = /^https?:/.test(s.url) ? s.url : "";
    this.readKml(s, new TextDecoder().decode(files.get(main)!), { keepSettings: true, resolve: this.kmzResolver(s.id, main, base) });
  }

  private readGeoJson(s: GisSource, doc: string, keepSettings = false) {
    const title = s.url.startsWith("file:") ? s.url.slice(5) : undefined;
    this.take(s, parseGeoJson(doc, s.id, { title }), keepSettings);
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
        const top = Math.max(...set.matrices.map((m) => m.z));
        l.image = {
          wmts: {
            template,
            matrixSet: set.id,
            matrices: set.matrices,
            format: pickFormat(wl.formats),
            style,
            ...(set.grid === "eq" ? { grid: "eq" as const } : {}),
            dims: wl.dims,
          },
          // (LM1) an EQ 2:1 matrix at level ez has the same column width as Mercator z = ez + 1
          maxZ: set.grid === "eq" ? top + 1 : top,
        };
      } else s.notes.push(`${wl.id}: no Web Mercator or equirectangular matrix set`);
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
    // (E4: the proxy forced for its tiles too)
    s.access = s.opts?.proxy ? "proxy" : "direct";
    // (E4: `{s}` kept, filled by tile — tiles.ts —, the subdomains a, b, c unless given)
    const template = s.url;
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
    if (s.opts?.xyz) this.applyXyz(s);
    this.setVisible(l.id, true, false);
  }

  // ---------------------------------------------------------------- settings

  remove(sourceId: string) {
    const s = this.sources.get(sourceId);
    if (!s) return false;
    this.dropLayers(s);
    this.sources.delete(sourceId);
    for (const id of [...this.hiddenFeatures]) if (id.startsWith(`${sourceId}/`)) this.hiddenFeatures.delete(id);
    const sb = s.body ?? "earth";
    if (sourceId === sketchSourceOf(sb)) {
      this.sketches[sb] = [];
      this.sketchHists[sb] = [];
      if (sb === this.body) this.grab = null;
    }
    this.selection = this.selection.filter((id) => this.features.has(id));
    if (this.selected && !this.features.has(this.selected)) this.selected = this.selection.at(-1) ?? null;
    void this.store.dropDoc(sourceId).catch(() => {});
    void this.store.dropDocs(`${sourceId}#r:`).catch(() => {});
    void this.save();
    this.emit("changed");
    return true;
  }

  /** A layer shown or hidden (a layer of the order shown the first time joins its top — hidden, it keeps its place: E1; a group: its
   *  children too). */
  setVisible(layerId: string, on: boolean, notify = true) {
    const l = this.layers.get(layerId);
    if (!l) return false;
    const walk = (x: GisLayer) => {
      x.visible = on;
      if (on && this.orderable(x) && !this.order.includes(x.id)) this.order.push(x.id);
      // (a WMS/WMTS group shows its children; a KML folder only itself — its children keep their own switch)
      if (!x.image && this.sources.get(x.sourceId)?.kind !== "kml") for (const c of x.children) walk(this.layers.get(c)!);
    };
    walk(l);
    // (a layer turned on turns on its groups — their switches only, their other children unchanged — as QGIS does: else a
    // layer chosen under a hidden group stayed unseen; e2e gis-catalogue, 6 Dec)
    if (on)
      for (let p = l.parent ? this.layers.get(l.parent) : undefined; p; p = p.parent ? this.layers.get(p.parent) : undefined)
        p.visible = true;
    if (notify) {
      void this.save();
      this.emit("changed");
    }
    return true;
  }

  /** Features hidden one by one — a document's objects (a drone package's track, photos, scans; a KML's placemarks) — by their
   *  switch in the explorer, `__bh.gis.show` or TARS's show; kept with the project (their ids are stable for the same file). */
  hiddenFeatures = new Set<string>();

  /** Whether a feature is drawn on `body`: its own switch on, its layer shown. */
  featureShown(featureId: string, body: GisBody = this.body): boolean {
    const f = this.features.get(featureId);
    return !!f && !this.hiddenFeatures.has(featureId) && this.shown(f.layerId, body);
  }

  /** A feature shown or hidden by its own switch; shown, its layer and groups are switched on too (as a layer turned on turns on
   *  its groups). A track hidden is not played (its playback stops at its next frame: gis/track-playback.ts). */
  setFeatureVisible(featureId: string, on: boolean) {
    return this.setFeaturesVisible([featureId], on);
  }

  /** Features shown or hidden together (« all the photos » of a document): false if one is not a feature (none changed). */
  setFeaturesVisible(featureIds: readonly string[], on: boolean) {
    const fs = featureIds.map((id) => this.features.get(id));
    if (!fs.length || fs.some((f) => !f)) return false;
    for (const f of fs as GisFeature[]) {
      if (on) this.hiddenFeatures.delete(f.id);
      else this.hiddenFeatures.add(f.id);
      if (on && !this.layers.get(f.layerId)?.visible) this.setVisible(f.layerId, true, false);
      const s = this.sources.get(this.layers.get(f.layerId)?.sourceId ?? "");
      if (s) s.rev++;
    }
    this.rev++;
    void this.save();
    this.emit("changed");
    return true;
  }

  /** A layer, a feature or several features shown or hidden (`__bh.gis.show`, TARS's show: the explorer's switches, one action). */
  show(id: string | readonly string[], on: boolean) {
    if (typeof id !== "string") return this.setFeaturesVisible(id, on);
    return this.layers.has(id) ? this.setVisible(id, on) : this.setFeatureVisible(id, on);
  }

  setOpacity(layerId: string, opacity: number) {
    const l = this.layers.get(layerId);
    if (!l) return false;
    l.opacity = Math.max(0, Math.min(1, opacity));
    void this.save();
    this.emit("changed");
    return true;
  }

  /** (G5, 4th lot) What a layer is draped on — its own setting, else its parent's, else the ground. */
  drapeTarget(layerId: string): DrapeTarget {
    for (let l = this.layers.get(layerId); l; l = l.parent ? this.layers.get(l.parent) : undefined) if (l.drape) return l.drape;
    return "ground";
  }

  /** (G5, 4th lot) A layer draped on the ground, the roofs or the decks (its children unset follow it); kept with the project. */
  setDrapeTarget(layerId: string, target: DrapeTarget) {
    const l = this.layers.get(layerId);
    if (!l || !DRAPE_TARGETS.includes(target)) return false;
    l.drape = target;
    void this.save();
    this.emit("changed");
    return true;
  }

  /** A layer of the order moved up (towards the top: drawn over the others) or down, among the layers listed. */
  move(layerId: string, by: number) {
    const i = this.orderList().findIndex((l) => l.id === layerId);
    return i >= 0 && this.reorder(layerId, i + by);
  }

  /** (E1) A layer of the order put at a place of the list (bottom first: orderList's index); kept with the project. */
  reorder(layerId: string, to: number) {
    const list = this.orderList().map((l) => l.id);
    const i = list.indexOf(layerId);
    if (i < 0) return false;
    const j = Math.max(0, Math.min(list.length - 1, Math.round(to)));
    if (i !== j) {
      list.splice(i, 1);
      list.splice(j, 0, layerId);
      // (the layers kept in the order but not listed — a source being read again — stay under)
      this.order = [...this.order.filter((id) => !list.includes(id)), ...list];
      void this.save();
      this.emit("changed");
    }
    return true;
  }

  /** (E1) The order set whole (bottom first); the layers left out keep their places under. */
  setOrder(ids: string[]) {
    const list = this.orderList().map((l) => l.id);
    const want = ids.filter((id, k) => list.includes(id) && ids.indexOf(id) === k);
    this.order = [
      ...this.order.filter((id) => !want.includes(id) && !list.includes(id)),
      ...list.filter((id) => !want.includes(id)),
      ...want,
    ];
    void this.save();
    this.emit("changed");
    return true;
  }

  /** (E1) A layer taken out of the order (hidden; listed again once shown, on top). */
  unlist(layerId: string) {
    if (!this.layers.has(layerId)) return false;
    this.setVisible(layerId, false, false);
    this.order = this.order.filter((id) => id !== layerId);
    void this.save();
    this.emit("changed");
    return true;
  }

  /** (E1) The whole GIS's opacity (0…1), kept with the project. */
  setGlobalOpacity(v: number) {
    const o = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1));
    if (o === this.globalOpacity) return true;
    this.globalOpacity = o;
    void this.save();
    this.emit("changed");
    return true;
  }

  /** (E1) Whether a layer takes a place in the order: an image layer, or a vector document (its root: a KML, a GeoJSON, a model). */
  orderable(l: GisLayer): boolean {
    return !l.transient && (!!l.image || (l.features !== undefined && l.parent === null));
  }

  /** (E1) The layer of the order a layer belongs to: itself, or its nearest ancestor that is one (a KML folder → its document). */
  orderOf(layerId: string): string | null {
    for (let l = this.layers.get(layerId); l; l = l.parent ? this.layers.get(l.parent) : undefined) if (this.orderable(l)) return l.id;
    return null;
  }

  // ---------------------------------------------------------------- (LM0) active planetary body

  /** (LM0) the planetary body currently viewed/edited (`"earth"` by default) */
  body: GisBody = "earth";

  /** (LM0) Switch the active body: the explorer, drape, marks, models and 2D map show that body's sources only. */
  setBody(b: GisBody) {
    if (this.body === b) return;
    this.body = b;
    this.draw = { mode: null, pts: [] };
    this.vertexMode = false;
    this.grab = null;
    this.measure = { mode: null, pts: [] };
    this.rev++;
    this.emit("changed");
  }

  /** (LM0) Which body a source, layer or feature belongs to (`"earth"` when unset). */
  bodyOf(id: string | null | undefined): GisBody {
    if (!id) return this.body;
    const s = this.sources.get(id);
    if (s) return s.body ?? "earth";
    const l = this.layers.get(id);
    if (l) return this.sources.get(l.sourceId)?.body ?? "earth";
    const f = this.features.get(id);
    if (f) {
      const lf = this.layers.get(f.layerId);
      if (lf) return this.sources.get(lf.sourceId)?.body ?? "earth";
    }
    return this.body;
  }

  /** (LM0) The sources belonging to `body` (active body by default). */
  bodySources(body: GisBody = this.body): GisSource[] {
    return [...this.sources.values()].filter((s) => (s.body ?? "earth") === body);
  }

  /** (E1, LM0) The layers of the order for `body`, bottom first: the kept order (hidden ones too), then those shown not in it yet. */
  orderList(body: GisBody = this.body): GisLayer[] {
    const out: GisLayer[] = [];
    const seen = new Set<string>();
    for (const id of this.order) {
      const l = this.layers.get(id);
      if (l && this.orderable(l) && this.bodyOf(l.id) === body && !seen.has(id)) {
        out.push(l);
        seen.add(id);
      }
    }
    for (const l of this.layers.values())
      if (!seen.has(l.id) && this.orderable(l) && this.bodyOf(l.id) === body && this.shown(l.id, body)) out.push(l);
    return out;
  }

  /** (E1, LM0) The layers drawn for `body`, bottom first (orderList's shown ones). */
  stack(body: GisBody = this.body): GisLayer[] {
    return this.orderList(body).filter((l) => this.shown(l.id, body));
  }

  // ---------------------------------------------------------------- reading

  /** Whether a layer is shown on `body` (active body by default): belongs to `body`, itself and every parent visible. */
  shown(layerId: string, body: GisBody = this.body): boolean {
    if (this.bodyOf(layerId) !== body) return false;
    for (let l = this.layers.get(layerId); l; l = l.parent ? this.layers.get(l.parent) : undefined)
      if (!l.visible || (this.flying && l.flight === false)) return false;
    return true;
  }

  // ---------------------------------------------------------------- (V1) the GIS in flight

  /** (V1) whether a craft flies (the host's, each frame): the layers whose ✈ is off are then not shown */
  flying = false;

  /** (V1) A craft flying or not (the host's): what is shown changes with it. */
  setFlying(on: boolean) {
    if (this.flying === on) return;
    this.flying = on;
    this.rev++;
    this.emit("changed");
  }

  /** (V1) A layer drawn in flight or not (its ✈; a group's for its layers), kept with the project. */
  setLayerFlight(layerId: string, on: boolean): boolean {
    const l = this.layers.get(layerId);
    if (!l) return false;
    if (on) delete l.flight;
    else l.flight = false;
    const s = this.sources.get(l.sourceId);
    if (s) s.rev++;
    this.rev++;
    void this.save();
    this.emit("changed");
    return true;
  }

  /** The image layers drawn on `body` (active body by default), bottom first. */
  imageLayers(body: GisBody = this.body): GisLayer[] {
    return this.stack(body).filter((l) => l.image);
  }

  /** The features of the vector layers shown on `body` (active body by default). */
  *shownFeatures(box?: LonLatBox, body: GisBody = this.body): Generator<GisFeature> {
    for (const f of this.features.values()) {
      if (!f.geom || this.hiddenFeatures.has(f.id) || !this.shown(f.layerId, body)) continue;
      if (box && f.box && !boxesMeet(box, f.box)) continue;
      if (!this.keeps(f)) continue;
      yield this.styledFeature(f);
    }
  }

  // ---------------------------------------------------------------- (E2) the vector layers' looks

  /** the features as styled, and the legends, made again at each change (rev) */
  private styledRev = -1;
  private styledOf = new Map<string, GisFeature>();
  private legends = new Map<string, StyleLegend | null>();

  /** (E2) A vector document's look (its root's: a KML folder's is its document's), or null. */
  styleOf(layerId: string): LayerStyle | null {
    const id = this.orderOf(layerId);
    return (id && this.layers.get(id)?.style) || null;
  }

  /** (E2) A vector document's look changed (merged; null: its own again), kept with the project. */
  setStyle(layerId: string, patch: Partial<LayerStyle> | null) {
    const id = this.orderOf(layerId);
    const l = id ? this.layers.get(id) : undefined;
    if (!l || l.image) return false;
    if (patch === null) delete l.style;
    else {
      const next = cleanStyle({ ...l.style, ...patch });
      // (a key set to null or "" taken off)
      for (const [k, v] of Object.entries(patch)) if (v === null || v === "") delete (next as Record<string, unknown>)[k];
      l.style = next;
    }
    void this.save();
    this.emit("changed");
    return true;
  }

  /** (E2) A vector document's colour by an attribute over its features (null: none). */
  legend(layerId: string): StyleLegend | null {
    this.freshLooks();
    const id = this.orderOf(layerId);
    if (!id) return null;
    if (!this.legends.has(id)) {
      const by = this.layers.get(id)?.style?.by;
      this.legends.set(id, by ? legendOf(this.featuresOf(id), by) : null);
    }
    return this.legends.get(id)!;
  }

  /** (E2) Whether a feature passes its document's filter. */
  keeps(f: GisFeature): boolean {
    const s = this.styleOf(f.layerId);
    return !s?.filter || passes(f, s.filter);
  }

  /** (E2) A feature as its document's look draws it (itself when the document has none). */
  styledFeature(f: GisFeature): GisFeature {
    const s = this.styleOf(f.layerId);
    if (!s) return f;
    this.freshLooks();
    let x = this.styledOf.get(f.id);
    if (!x) {
      x = { ...f, style: styled(f, s, this.legend(f.layerId)) };
      this.styledOf.set(f.id, x);
    }
    return x;
  }

  private freshLooks() {
    if (this.styledRev === this.rev) return;
    this.styledRev = this.rev;
    this.styledOf.clear();
    this.legends.clear();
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
      if (!this.keeps(f)) continue;
      out.push(f);
      if (out.length >= max) break;
    }
    return out;
  }

  /** The features shown nearest a place, within `tolM` [m] (a click on the map or the view), nearest first. */
  pick(lat: number, lon: number, tolM: number, max = 8, body: GisBody = this.body): GisFeature[] {
    const box = boxAround(lat, lon, tolM, body);
    const mPerDeg = bodyFigure(body).a * (Math.PI / 180);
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
    for (const f of this.shownFeatures(box, body)) {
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
    this.selection = featureId ? [featureId] : [];
    this.emit("selected");
    return true;
  }

  /** (E3) the features selected (Shift adds or takes off one), in the order chosen — `selected` the last, whose card shows */
  selection: string[] = [];

  /** (E3) A feature added to the selection, or taken off when in it (Shift + click). */
  toggleSelect(featureId: string) {
    if (!this.features.has(featureId)) return false;
    const i = this.selection.indexOf(featureId);
    if (i >= 0) this.selection.splice(i, 1);
    else this.selection.push(featureId);
    this.selected = this.selection.at(-1) ?? null;
    this.emit("selected");
    return true;
  }

  /** (E3) One of the selection's features whose card is shown (the selection kept). */
  focus(featureId: string) {
    if (!this.selection.includes(featureId)) return false;
    this.selected = featureId;
    this.emit("selected");
    return true;
  }

  /** (E3) Several features selected at once (unknown ids left out). */
  selectMany(ids: readonly string[]) {
    this.selection = [...new Set(ids.filter((id) => this.features.has(id)))];
    this.selected = this.selection.at(-1) ?? null;
    this.emit("selected");
    return this.selection.length;
  }

  /** What « Aller à » frames for a source, a layer or a feature: its box and its heights. */
  targetOf(id: string): { box: LonLatBox; hLow: number; hHigh: number } | null {
    const f = this.features.get(id);
    let box: LonLatBox | null = null;
    let dataH: number | null = null;
    // (a 3D object made: its own outline and heights — a model's Location is a point, its tower 300 m over it)
    const ob = f ? this.objects?.(id) : null;
    if (ob) {
      let w = Infinity,
        s = Infinity,
        e = -Infinity,
        n = -Infinity;
      for (const r of ob.rings)
        for (const [lon, lat] of r) {
          w = Math.min(w, lon);
          e = Math.max(e, lon);
          s = Math.min(s, lat);
          n = Math.max(n, lat);
        }
      if (Number.isFinite(w)) return { box: { w, s, e, n }, hLow: ob.hLow, hHigh: ob.hHigh };
    }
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
    if (dataH !== null)
      hi = Math.max(
        hi,
        dataH + (f?.alt === "relativeToGround" ? hi : 0) + (f?.alt === "absolute" ? (this.host?.geoid?.(box.s, box.w) ?? 0) : 0),
      );
    return { box, hLow: lo, hHigh: hi };
  }

  /** « Aller à »: the free camera framed on a source, a layer or a feature. Why not, or null. */
  goto(id: string): string | null {
    if (!this.host) return "no view";
    const why = this.host.why();
    if (why) return why;
    const t = this.targetOf(id);
    if (!t) return "nothing to frame (no extent known)";
    const b = this.bodyOf(id);
    const v = this.host.view();
    // (a 3D object made: framed whole from beside it, at the distance it asks — a tower taller than it is wide seen nearly level
    // (15°), anything else at 30° —, the camera kept 20 m over its ground, not over its top; e2e gis-eiffel: the 45° from 900 m
    // over the top's 150 m left the Eiffel Tower 21 % of the frame's height)
    if (this.features.has(id) && this.objects?.(id)) {
      const r = boxRadius(t.box, b);
      const f = frameBox(t.box, {
        fovV: v.fovV,
        aspect: v.aspect,
        hLow: t.hLow,
        hHigh: t.hHigh,
        minDist: 30,
        pitch: t.hHigh - t.hLow > r ? 15 : 30,
        over: t.hLow,
        clearance: 20,
        body: b,
      });
      return this.go(f, b);
    }
    const f = frameBox(t.box, { fovV: v.fovV, aspect: v.aspect, hLow: t.hLow, hHigh: t.hHigh, minDist: 900, body: b });
    return this.go(f, b);
  }

  // ---------------------------------------------------------------- (E3) framing, places, views, their history

  /** (E3) The free camera framed on several sources, layers or features together (their boxes and heights): why not, or null. */
  frameIds(ids: readonly string[]): string | null {
    if (!this.host) return "no view";
    const why = this.host.why();
    if (why) return why;
    if (ids.length === 1) return this.goto(ids[0]!);
    let box: LonLatBox | null = null;
    let hLow = Infinity,
      hHigh = -Infinity;
    for (const id of ids) {
      const t = this.targetOf(id);
      if (!t) continue;
      box = boxUnion(box, t.box);
      hLow = Math.min(hLow, t.hLow);
      hHigh = Math.max(hHigh, t.hHigh);
    }
    if (!box) return "nothing to frame (no extent known)";
    const b = ids.length ? this.bodyOf(ids[0]) : this.body;
    const v = this.host.view();
    return this.go(frameBox(box, { fovV: v.fovV, aspect: v.aspect, hLow, hHigh, minDist: 900, body: b }), b);
  }

  /** (E3) The selection framed whole. */
  frameSelection(): string | null {
    return this.selection.length ? this.frameIds(this.selection) : "nothing selected";
  }

  /** (E3) Everything shown framed: the layers of the order shown. */
  frameAll(): string | null {
    const ids = this.stack()
      .filter((l) => l.box)
      .map((l) => l.id);
    return ids.length ? this.frameIds(ids) : "nothing shown";
  }

  /** (E3) The free camera over a place [°], `dist` m from it on the south, looking at it: why not, or null. */
  gotoPlace(lat: number, lon: number, dist = 3000): string | null {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return "not a place";
    return this.lookOver({ lat, lon, dist, bearing: 180, up: dist * 0.6 });
  }

  /** (E3, LM0) the views left by « Aller à », the framings and the places (the latest last), and those gone back over */
  private backViews: { f: Framing; body: GisBody }[] = [];
  private nextViews: { f: Framing; body: GisBody }[] = [];
  /** (E3, LM0) the named views, kept with the project */
  views: { name: string; body?: GisBody; f: Framing }[] = [];

  /** (E3, LM0) The camera sent somewhere: the view it leaves kept for « back ». */
  private go(f: Framing, body: GisBody = this.body): string | null {
    if (!this.host) return "no view";
    const here = this.host.pose?.() ?? null;
    const prevBody = this.body;
    const why = this.host.goto(f, body);
    if (!why && here) {
      this.backViews.push({ f: here, body: prevBody });
      if (this.backViews.length > 50) this.backViews.shift();
      this.nextViews = [];
      this.emit("view");
    }
    return why;
  }

  /** (E3, LM0) The view before the last move (back) or after it (forward): why not, or null. */
  stepView(dir: -1 | 1): string | null {
    if (!this.host) return "no view";
    const why = this.host.why();
    if (why) return why;
    const from = dir < 0 ? this.backViews : this.nextViews;
    const to = dir < 0 ? this.nextViews : this.backViews;
    const v = from.pop();
    if (!v) return dir < 0 ? "no view before" : "no view after";
    const here = this.host.pose?.();
    const prevBody = this.body;
    const no = this.host.goto(v.f, v.body);
    if (no) {
      from.push(v);
      return no;
    }
    if (here) to.push({ f: here, body: prevBody });
    this.emit("view");
    return null;
  }

  /** (E3) How many views back and forward. */
  viewSteps(): { back: number; forward: number } {
    return { back: this.backViews.length, forward: this.nextViews.length };
  }

  /** (E3, LM0) The view as it is kept under a name (replaced when the name is taken), with the project: why not, or null. */
  saveView(name: string): string | null {
    const f = this.host?.pose?.();
    if (!f) return "no view";
    const n = name.trim().slice(0, 80) || `Vue ${this.views.length + 1}`;
    const entry = this.body === "earth" ? { name: n, f } : { name: n, body: this.body, f };
    const i = this.views.findIndex((v) => v.name === n);
    if (i >= 0) this.views[i] = entry;
    else this.views.push(entry);
    void this.save();
    this.emit("changed");
    return null;
  }

  /** (E3, LM0) A named view gone to (back keeps where one was): why not, or null. */
  gotoView(name: string): string | null {
    const v = this.views.find((x) => x.name === name);
    if (!v) return "no such view";
    if (!this.host) return "no view";
    const why = this.host.why();
    return why ?? this.go(v.f, v.body ?? "earth");
  }

  /** (E3) A named view forgotten. */
  dropView(name: string) {
    const n = this.views.length;
    this.views = this.views.filter((v) => v.name !== name);
    if (this.views.length === n) return false;
    void this.save();
    this.emit("changed");
    return true;
  }

  // ---------------------------------------------------------------- (E3) the measure: a distance along a path, an area

  /** (E3) the measure being drawn: its kind, its points [lon, lat] (clicked on the ground) */
  measure: { mode: "distance" | "area" | null; pts: [number, number][] } = { mode: null, pts: [] };

  /** (E3) The measure's kind set (null: off; its points forgotten when it changes). */
  setMeasure(mode: "distance" | "area" | null) {
    if (this.measure.mode !== mode) this.measure = { mode, pts: [] };
    if (mode) {
      this.draw = { mode: null, pts: [] };
      this.vertexMode = false;
      this.grab = null;
    }
    this.emit("changed");
  }

  /** (E3) A point added to the measure (a click on the ground). (E5: the sketch's draft and the vertices' mode put off by a measure) */
  measureAdd(lat: number, lon: number) {
    if (!this.measure.mode) return false;
    this.measure.pts.push([lon, lat]);
    this.emit("changed");
    return true;
  }

  /** (E3) The measure's last point taken back, or all of them. */
  measureUndo(all = false) {
    if (all) this.measure.pts = [];
    else this.measure.pts.pop();
    this.emit("changed");
  }

  /** (E3, LM0) The measure as figures on the active body's figure: the path's length, or the area and its perimeter [m, m²]. */
  measureResult(): { mode: "distance" | "area" | null; points: number; length: number; area: number | null } {
    const { mode, pts } = this.measure;
    if (mode === "area") {
      const ring = pts.length >= 3 ? [...pts, pts[0]!] : pts;
      return {
        mode,
        points: pts.length,
        length: pathLength(ring, this.body),
        area: pts.length >= 3 ? ellipsoidArea(pts, this.body) : null,
      };
    }
    return { mode, points: pts.length, length: pathLength(pts, this.body), area: null };
  }

  // ---------------------------------------------------------------- (E5, LM0) the player's sketches: per body

  private sketches: Record<GisBody, SketchItem[]> = { earth: [], moon: [], mars: [] };
  private sketchHists: Record<GisBody, string[]> = { earth: [], moon: [], mars: [] };
  /** (E5) the sketches of the active body (feature `<sketchSource>/g#i` is item i) */
  get sketch(): SketchItem[] {
    return this.sketches[this.body];
  }
  set sketch(v: SketchItem[]) {
    this.sketches[this.body] = v;
  }
  private get sketchHist(): string[] {
    return this.sketchHists[this.body];
  }
  /** (E5) the sketch being drawn: its kind (null: none), its vertices [lon, lat] */
  draw: { mode: SketchKind | null; pts: [number, number][] } = { mode: null, pts: [] };
  /** (E5) moving vertices: on, and the vertex grabbed (its next click its new place) */
  vertexMode = false;
  grab: { item: number; vertex: number } | null = null;

  /** (E5) The sketch's kind to draw set (null: off — a draft left unfinished dropped); the measure and the vertices' mode off. */
  setDraw(mode: SketchKind | null) {
    this.draw = { mode, pts: [] };
    if (mode) {
      this.measure = { mode: null, pts: [] };
      this.vertexMode = false;
      this.grab = null;
    }
    this.emit("changed");
  }

  /** (E5) A vertex added to the sketch being drawn (a click on the ground); a point is made at once. Its item's index when made. */
  drawAdd(lat: number, lon: number): number | null {
    if (!this.draw.mode) return null;
    this.draw.pts.push([lon, lat]);
    if (this.draw.mode === "point") return this.drawFinish();
    this.emit("changed");
    return null;
  }

  /** (E5) The draft's last vertex taken back. */
  drawUndo() {
    this.draw.pts.pop();
    this.emit("changed");
  }

  /** (E5) The sketch being drawn made (its kind's fewest vertices at least; named by its kind and rank): its index, or null. */
  drawFinish(): number | null {
    const { mode, pts } = this.draw;
    if (!mode || pts.length < SKETCH_MIN[mode]) return null;
    this.snapSketch();
    const n = this.sketch.filter((s) => s.kind === mode).length + 1;
    const name = `${{ point: "Point", line: "Line", area: "Area" }[mode]} ${n}`;
    this.sketch.push({ kind: mode, pts: pts.map((p) => [p[0], p[1]] as [number, number]), props: { name } });
    this.draw = { mode, pts: [] };
    this.commitSketch();
    const i = this.sketch.length - 1;
    this.select(sketchFeatureId(i));
    return i;
  }

  /** (E5) Moving vertices on or off (a draft dropped). */
  setVertexMode(on: boolean) {
    this.vertexMode = on;
    this.grab = null;
    if (on) {
      this.draw = { mode: null, pts: [] };
      this.measure = { mode: null, pts: [] };
    }
    this.emit("changed");
  }

  /** (E5) A click while moving vertices: the vertex within `tolM` grabbed, else — one grabbed — moved there. What it did. */
  vertexClick(lat: number, lon: number, tolM: number): "grabbed" | "moved" | "none" {
    if (this.grab) {
      const { item, vertex } = this.grab;
      this.grab = null;
      this.moveVertex(item, vertex, lat, lon);
      return "moved";
    }
    const v = nearestVertex(this.sketch, lat, lon, tolM);
    if (!v) return "none";
    this.grab = { item: v.item, vertex: v.vertex };
    this.select(sketchFeatureId(v.item));
    this.emit("changed");
    return "grabbed";
  }

  /** (E5) A sketch's vertex put at a place. */
  moveVertex(item: number, vertex: number, lat: number, lon: number): boolean {
    const s = this.sketch[item];
    if (!s?.pts[vertex] || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90) return false;
    this.snapSketch();
    s.pts[vertex] = [lon, lat];
    this.commitSketch();
    return true;
  }

  /** (E5) A sketch's attributes replaced (its name among them; keys and values as text, 64 and 2000 characters at most). */
  setSketchProps(item: number, props: Record<string, string>): boolean {
    const s = this.sketch[item];
    if (!s) return false;
    this.snapSketch();
    const P: Record<string, string> = {};
    for (const [k, v] of Object.entries(props).slice(0, 100)) {
      const key = String(k).trim().slice(0, 64);
      if (key) P[key] = String(v ?? "").slice(0, 2000);
    }
    s.props = P;
    this.commitSketch();
    return true;
  }

  /** (E5) A sketch deleted. */
  deleteSketch(item: number): boolean {
    if (!this.sketch[item]) return false;
    this.snapSketch();
    this.sketch.splice(item, 1);
    this.select(null);
    this.commitSketch();
    return true;
  }

  /** (E5) The sketches as they were before their last change; whether there was one. */
  undoSketch(): boolean {
    const prev = this.sketchHist.pop();
    if (prev === undefined) return false;
    this.sketch = geoJsonToSketch(prev);
    this.grab = null;
    const sid = sketchSourceOf(this.body);
    if (this.selected?.startsWith(`${sid}/`)) this.select(null);
    this.commitSketch();
    return true;
  }

  /** (E5, LM0) The sketch index of a feature on the active body (null: not a sketch). */
  sketchIndex(featureId: string | null): number | null {
    const sid = sketchSourceOf(this.body);
    if (!featureId || !featureId.startsWith(`${sid}/g#`)) return null;
    const i = Number(featureId.slice(sid.length + 3));
    return Number.isInteger(i) && this.sketch[i] ? i : null;
  }

  private snapSketch() {
    this.sketchHist.push(sketchToGeoJson(this.sketch));
    if (this.sketchHist.length > 50) this.sketchHist.shift();
  }

  /** the sketches written into their source (made the first time: « Mes croquis », a GeoJSON kept with the project), drawn */
  private commitSketch() {
    const sid = sketchSourceOf(this.body);
    const text = sketchToGeoJson(this.sketch);
    let s = this.sources.get(sid);
    if (!s) {
      s = {
        id: sid,
        kind: "geojson",
        format: "sketch",
        url: "file:Mes croquis",
        title: "Mes croquis",
        access: "direct",
        state: "ready",
        notes: [],
        rev: 1,
        added: Date.now(),
        layers: [],
        ...(this.body !== "earth" ? { body: this.body } : {}),
      };
      this.sources.set(sid, s);
    }
    const sel = this.selected;
    this.readGeoJson(s, text, true);
    s.rev++;
    this.selection = this.selection.filter((id) => this.features.has(id));
    this.selected = sel && this.features.has(sel) ? sel : (this.selection.at(-1) ?? null);
    void this.store.saveDoc(sid, text).catch(() => s.notes.push("not kept for the next session (storage refused)"));
    void this.save();
    this.rev++;
    this.emit("changed");
    // (the card of a sketch selected told again: its name, attributes and vertices as now)
    if (this.sketchIndex(this.selected) !== null) this.emit("selected");
  }

  /** (E5) A vector layer's features (its sub-layers' too) written as GeoJSON or KML: the file's name, its text, its type. */
  exportLayer(layerId: string, format: "geojson" | "kml"): { name: string; text: string; type: string } | null {
    const l = this.layers.get(layerId);
    if (!l) return null;
    const under = (id: string) => {
      for (let x: string | null = id; x; x = this.layers.get(x)?.parent ?? null) if (x === layerId) return true;
      return false;
    };
    const fs = [...this.features.values()].filter((f) => under(f.layerId));
    const base = (l.title || "layer").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80);
    return format === "kml"
      ? { name: `${base}.kml`, text: featuresToKml(fs, l.title), type: "application/vnd.google-earth.kml+xml" }
      : { name: `${base}.geojson`, text: featuresToGeoJson(fs, l.title), type: "application/geo+json" };
  }

  /** (E5) What is drawn over everything while editing: the measure, the sketch being drawn and its vertices, the vertices of the
   *  sketch selected while moving them (the grabbed one larger). */
  overlayFeatures(): GisFeature[] {
    const out: GisFeature[] = [];
    const m = this.measureFeature();
    if (m) out.push(m);
    const mk = (id: string, geom: Geometry, style: Record<string, unknown>) =>
      ({ id, layerId: "overlay", name: "", props: {}, geom, style, box: null, alt: "clampToGround" }) as unknown as GisFeature;
    const { mode, pts } = this.draw;
    if (mode && pts.length) {
      const st = { line: "#ffcc00", lineWidth: 3, fill: "rgba(255, 204, 0, 0.2)" };
      if (mode === "area" && pts.length >= 3) out.push(mk("draft#0", { type: "Polygon", c: [[...pts, pts[0]!]] }, st));
      else if (pts.length >= 2) out.push(mk("draft#0", { type: "LineString", c: pts.map((p) => [...p]) }, st));
      pts.forEach((p, i) => out.push(mk(`draft#v${i}`, { type: "Point", c: [...p] }, { iconColour: "#ffcc00", pointSize: 5 })));
    }
    const si = this.vertexMode ? this.sketchIndex(this.selected) : null;
    if (si !== null)
      this.sketch[si]!.pts.forEach((p, j) => {
        const g = this.grab?.item === si && this.grab.vertex === j;
        out.push(mk(`vertex#${j}`, { type: "Point", c: [...p] }, { iconColour: g ? "#ff3355" : "#ffffff", pointSize: g ? 8 : 5 }));
      });
    return out;
  }

  /** (E3) The measure drawn as a feature (the drape's and the 2D map's), null when nothing to draw. */
  measureFeature(): GisFeature | null {
    const { mode, pts } = this.measure;
    if (!mode || pts.length < 2) return null;
    const style = { line: "#ffffff", lineWidth: 3, fill: "rgba(255, 255, 255, 0.18)" };
    const geom: Geometry =
      mode === "area" && pts.length >= 3 ? { type: "Polygon", c: [[...pts, pts[0]!]] } : { type: "LineString", c: pts.map((p) => [...p]) };
    return { id: "measure#0", layerId: "measure", name: "", props: {}, geom, style, box: null } as unknown as GisFeature;
  }

  /**
   * The free camera put at a place, looking at another — each [°] with its height over the ground [m] (the relief over the
   * ellipsoid, the host's): a point of view chosen (TARS, the automation), as « Aller à » puts it. Why not, or null.
   */
  look(
    from: { lat: number; lon: number; agl: number },
    aim: { lat: number; lon: number; agl: number },
    body: GisBody = this.body,
  ): string | null {
    if (!this.host) return "no view";
    const why = this.host.why();
    if (why) return why;
    const hM = this.host.ground(from.lat, from.lon, body) + from.agl,
      aimH = this.host.ground(aim.lat, aim.lon, body) + aim.agl;
    const D = Math.PI / 180;
    const fig = bodyFigure(body);
    const latM = fig.f === 0 ? fig.a * D : 111_132;
    const lonM = fig.f === 0 ? fig.a * D : 111_320;
    const k = Math.cos(((from.lat + aim.lat) / 2) * D);
    const flat = Math.hypot((aim.lat - from.lat) * latM, (aim.lon - from.lon) * lonM * k);
    const dist = Math.hypot(flat, hM - aimH);
    const pitch = (Math.atan2(hM - aimH, flat) * 180) / Math.PI;
    return this.go({ lat: from.lat, lon: from.lon, hM, aimLat: aim.lat, aimLon: aim.lon, aimH, dist, pitch }, body);
  }

  /** The free camera `dist` m from a place on a bearing [°] from it, `up` m over the place's ground (at least 5 m over its own),
   *  looking at the place (`aim` m over its ground) — the catalogue's views (gis/catalogue.ts): why not, or null. */
  lookOver(
    v: { lat: number; lon: number; dist: number; bearing: number; up: number; aim?: number },
    body: GisBody = this.body,
  ): string | null {
    if (!this.host) return "no view";
    const D = Math.PI / 180;
    const fig = bodyFigure(body);
    const latM = fig.f === 0 ? fig.a * D : 111_132;
    const lonM = fig.f === 0 ? fig.a * D : 111_320;
    const from = {
      lat: v.lat + (v.dist * Math.cos(v.bearing * D)) / latM,
      lon: v.lon + (v.dist * Math.sin(v.bearing * D)) / (lonM * Math.max(0.01, Math.cos(v.lat * D))),
    };
    const agl = Math.max(5, this.host.ground(v.lat, v.lon, body) + v.up - this.host.ground(from.lat, from.lon, body));
    return this.look({ ...from, agl }, { lat: v.lat, lon: v.lon, agl: v.aim ?? 0 }, body);
  }

  /** A layer shown alone: every other image layer of every source hidden, this one (and its groups) shown. */
  solo(layerId: string) {
    const l = this.layers.get(layerId);
    if (!l) return false;
    for (const id of this.orderList().map((x) => x.id))
      if (id !== layerId && !this.isAncestor(id, layerId)) this.setVisible(id, false, false);
    return this.setVisible(layerId, true);
  }

  /** A source's title and credit given (the catalogue's — gis/catalogue.ts —, over a template's host or a GeoJSON's « GeoJSON »);
   *  kept with the project. */
  describe(sourceId: string, d: { title?: string; attribution?: string }) {
    const s = this.sources.get(sourceId);
    if (!s) return false;
    if (d.title) s.title = d.title;
    if (d.attribution && !s.attribution) s.attribution = d.attribution;
    void this.save();
    this.emit("changed");
    return true;
  }

  /** A source's layers all shown or all hidden (its top-level layers and what they hold). */
  showSource(sourceId: string, on: boolean) {
    const s = this.sources.get(sourceId);
    if (!s) return false;
    for (const r of s.layers) this.setVisible(r, on, false);
    void this.save();
    this.emit("changed");
    return true;
  }

  /** Whether `id` lies under the layer `of` (a group's child, at any depth). */
  private isAncestor(id: string, of: string) {
    for (let l = this.layers.get(id)?.parent; l; l = this.layers.get(l)?.parent ?? null) if (l === of) return true;
    return false;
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

  /**
   * The box of everything shown: the image layers drawn and the vector documents shown — not a service's root group, whose
   * box is often the world's (the 2D map opened on the whole Earth, e2e gis-viewer of 5 Dec 2026).
   */
  shownBox(): LonLatBox | null {
    let b: LonLatBox | null = null;
    for (const l of this.imageLayers()) b = boxUnion(b, l.box);
    for (const l of this.layers.values())
      if (l.parent === null && !l.image && l.features !== undefined && this.shown(l.id)) b = boxUnion(b, l.box);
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
