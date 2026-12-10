// The GIS viewer's contract (docs/PLAN-GIS-VIEWER-AAA.md §4 « Contrat partagé »): sources, layers and features, each
// with its identity, its revision and its state — what the explorer, TARS and `__bh.gis` all read and act on through one
// service (gis/service.ts). Plain data: kept in IndexedDB as is, sent to a worker as is.

import type { GisBody } from "./body";
import type { LonLatBox, WmsVersion } from "./crs";
import type { ModelPose } from "./mesh";
import type { LayerStyle } from "./style";

export { GIS_BODIES, isGisBody, type GisBody } from "./body";

/** model: a 3D object's file added alone (glTF/GLB, COLLADA — G4-3D), placed where the view looked */
export type SourceKind = "wms" | "wmts" | "xyz" | "kml" | "geojson" | "model";

/** How the source's bytes are fetched: straight from the page (CORS allowed, HTTPS), or through the game's GIS proxy. */
export type Access = "direct" | "proxy";

export type SourceState = "loading" | "ready" | "error";

/** An image layer's way of being asked (WMS GetMap tile by tile, a WMTS matrix set, an XYZ template). */
export interface ImageLayerSpec {
  /** WMS: the version and endpoint (GetMap's URL as announced), the CRS asked, the format, the style, dimensions (TIME…) */
  wms?: {
    version: WmsVersion;
    getMap: string;
    getFeatureInfo?: string;
    crs: "EPSG:3857" | "EPSG:4326" | "CRS:84";
    format: string;
    style: string;
    infoFormats: string[];
    dims: Record<string, string>;
  };
  /** WMTS: a KVP or RESTful template with {TileMatrix} {TileRow} {TileCol} filled for a Web Mercator or 2:1 equirectangular matrix set */
  wmts?: {
    template: string;
    matrixSet: string;
    matrices: { id: string; z: number }[];
    format: string;
    style: string;
    /** (LM1) `"merc"` (Web Mercator, default when absent) or `"eq"` (2:1 plate carrée: 2^(z+1) × 2^z tiles on [-180..180] × [-90..90], NASA Trek) */
    grid?: "merc" | "eq";
    /** its dimensions at their defaults (`Time`: `current`…) — absent in a project kept before 6 Dec 2026 */
    dims?: Record<string, string>;
  };
  /** XYZ: a {z}/{x}/{y} template — (E4) its `{s}` subdomains taken in turn, its tiles' size (512: asked a level lower for the
   *  same sharpness), its first level (none drawn above it) */
  xyz?: { template: string; subdomains?: string[]; size?: 256 | 512; minZ?: number };
  /** the deepest level worth asking (beyond: magnified) */
  maxZ: number;
}

export interface GisLayer {
  /** `<source id>/<path>`: stable across reloads */
  id: string;
  /** (V1) false: not drawn while a craft flies (with « GIS data » on); unset: drawn there as in the free camera */
  flight?: boolean;
  sourceId: string;
  /** the service's name for it (WMS Name, WMTS Identifier), or the KML folder's path */
  name: string;
  title: string;
  abstract?: string;
  /** a group (WMS layer without a name, KML folder): its children's ids */
  children: string[];
  parent: string | null;
  visible: boolean;
  /** 0…1 */
  opacity: number;
  box: LonLatBox | null;
  /** WMS: whether GetFeatureInfo is announced for it */
  queryable: boolean;
  legend?: string;
  attribution?: string;
  /** an image layer's request (absent for a group and for a vector layer) */
  image?: ImageLayerSpec;
  /** a vector layer (KML folder or document): its features' count */
  features?: number;
  /** read from a network link's document (G4): fetched again when wanted, never kept in the project */
  transient?: boolean;
  /** a KML Region on the folder: its content drawn only while the region is big enough on screen */
  regions?: Region[];
  /** (G5, 4th lot) what the drape lays it on — the ground (by default), the buildings' roofs, the bridges' decks —; unset: its
   *  parent's (gis/service.ts drapeTarget) */
  drape?: DrapeTarget;
  /** (E2) a vector document's look as the player set it: colours, widths, labels, colour by an attribute, filter (gis/style.ts) */
  style?: LayerStyle;
}

/** (G5, 4th lot) The surfaces a layer is draped on: the ground, the roofs (a building's faces turned up), the decks (a bridge's). */
export type DrapeTarget = "ground" | "roofs" | "decks";
export const DRAPE_TARGETS: readonly DrapeTarget[] = ["ground", "roofs", "decks"];

/** A KML Region (OGC 12-007r2 §9.27): a box and the sizes on screen [px] between which what it holds is drawn and fetched. */
export interface Region {
  n: number;
  s: number;
  e: number;
  w: number;
  /** minLodPixels (0), maxLodPixels (-1: no maximum) */
  minPx: number;
  maxPx: number;
}

/** A KML GroundOverlay (§11.4): an image on the ground over a box (rotated about its centre) or a quad. */
/**
 * (PLAN-DRONE-AAA D3) A photo as KML's PhotoOverlay gives it: its picture, the camera that took it — place, its height as the
 * altitude mode says, heading [°] clockwise from north, tilt [°] 0 straight down … 90 the horizon, roll [°] —, its fields from the
 * centre [°] (left and bottom negative), where its frame stands ahead [m], when.
 */
export interface GisPhoto {
  href: string;
  lat: number;
  lon: number;
  alt: number;
  altMode: AltitudeMode;
  heading: number;
  tilt: number;
  roll: number;
  left: number;
  right: number;
  bottom: number;
  top: number;
  near: number;
  when?: string;
}

export interface GroundOverlay {
  /** the image: a URL (http/https) or a KMZ entry (`kmz:<archive>:<path>`) */
  href: string;
  n: number;
  s: number;
  e: number;
  w: number;
  /** degrees, anticlockwise from north */
  rot: number;
  /** gx:LatLonQuad: [lon, lat] lower left, lower right, upper right, upper left */
  quad?: number[][];
  /** its colour's alpha [0…1] */
  alpha: number;
  drawOrder: number;
}

export type Geometry =
  | { type: "Point"; c: number[] }
  | { type: "LineString"; c: number[][] }
  | { type: "Polygon"; c: number[][][] }
  | { type: "Multi"; g: Geometry[] };

/**
 * The altitude modes, read once: the ground's (clamp), over it (relative), over the sea (KML's absolute — EGM96 in KML, taken as
 * EGM2008's: approached), over the ellipsoid (GeoJSON's heights, RFC 7946 §4).
 */
export type AltitudeMode = "clampToGround" | "relativeToGround" | "absolute" | "ellipsoid";

export interface FeatureStyle {
  /** CSS colours (KML's aabbggrr read) */
  line?: string;
  lineWidth?: number;
  fill?: string;
  /** whether polygons are filled and outlined */
  filled?: boolean;
  outlined?: boolean;
  icon?: string;
  iconColour?: string;
  iconScale?: number;
  labelColour?: string;
  /** (E2) a point's radius [px] (absent: 4.5) */
  pointSize?: number;
  /** (E2) the text shown as its label (absent: its name) */
  label?: string;
}

export interface GisFeature {
  /** `<layer id>#<index>` (index in document order: stable for the same file) */
  id: string;
  layerId: string;
  /** the KML id attribute, when given */
  srcId?: string;
  name: string;
  /** the description as text (never rendered as HTML: inert data) */
  description?: string;
  props: Record<string, string>;
  geom: Geometry | null;
  alt: AltitudeMode;
  extrude?: boolean;
  tessellate?: boolean;
  style: FeatureStyle;
  box: LonLatBox | null;
  /** a ground overlay's image (its geometry: the outline of its box) */
  overlay?: GroundOverlay;
  /** the Regions it lies in (its own and its folders'): drawn only while every one is active */
  regions?: Region[];
  /** a KML Model (G4-3D): its file (a URL or `kmz:<archive>:<path>`), its pose; its place the geometry's point */
  model?: { href: string; pose: ModelPose };
  /** (PLAN-DRONE-AAA D1) a timed track's (gx:Track's) numbers in its document's order: its line drawn at its height, played (the
   *  service's `tracks` hold the tracks themselves) */
  track?: number[];
  /** (PLAN-DRONE-AAA D3) a KML PhotoOverlay's camera and picture: its frame drawn ahead of where it was taken, « voir depuis » */
  photo?: GisPhoto;
}

export interface GisSource {
  /** content- or URL-derived, stable (gis/service.ts sourceIdOf) */
  id: string;
  kind: SourceKind;
  /** the URL as given (a file: `file:<name>`) */
  url: string;
  title: string;
  access: Access;
  state: SourceState;
  error?: string;
  /** what was read but not supported (shown before use) */
  notes: string[];
  /** bumped when its content is read again */
  rev: number;
  added: number;
  /** its layers' ids, top level first (order: drawn bottom to top) */
  layers: string[];
  /** a model file added alone (G4-3D): where it was put [°] */
  place?: [number, number];
  attribution?: string;
  /** (E4) what it was read from when not its kind's own format: a GPX, a CSV, WKT, a WFS, pasted text — read as GeoJSON */
  format?: ImportFormat;
  /** (E4) the import's choices, kept: the title, the proxy forced, a WMS's or an XYZ's options, a WFS's type */
  opts?: ImportOptions;
  /** (LM0) which body this source belongs to (absent: `"earth"`, backwards-compatible with projects saved before 6 Dec 2026) */
  body?: GisBody;
}

/** (E4) The formats read into GeoJSON. */
export type ImportFormat = "gpx" | "csv" | "wkt" | "wfs" | "text" | "sketch";

/** (E4) A WMS's options as the player sets them (each, when given, replacing what the capabilities chose). */
export interface WmsOptions {
  version?: "1.1.1" | "1.3.0";
  format?: string;
  style?: string;
  crs?: "EPSG:3857" | "EPSG:4326" | "CRS:84";
  /** the TIME dimension (ISO 8601: a date, a period); "" taken off */
  time?: string;
}

/** (E4) An XYZ template's options. */
export interface XyzOptions {
  minZ?: number;
  maxZ?: number;
  /** `{s}`'s values, taken in turn by tile (a, b, c by default) */
  subdomains?: string[];
  size?: 256 | 512;
  /** its credit, shown with the others */
  credit?: string;
}

/** (E4) An import's choices: the kind forced, a title, the proxy forced, a WMS's or an XYZ's options, a WFS's feature type. */
export interface ImportOptions {
  kind?: SourceKind | "wfs" | "gpx" | "csv";
  title?: string;
  proxy?: boolean;
  wms?: WmsOptions;
  xyz?: XyzOptions;
  /** a WFS's feature type (its Name) */
  wfsType?: string;
  /** (LM0) which body this source belongs to (default: the service's active body) */
  body?: GisBody;
}

/** The whole project: what is kept across reloads. */
export interface GisProject {
  v: 1;
  sources: GisSource[];
  layers: GisLayer[];
  /** the layers' order, bottom first: image layers and vector documents (E1: hidden ones keep their place) */
  order: string[];
  /** (E1) the whole GIS's opacity (absent: 1) */
  opacity?: number;
  /** (E3, LM0) the named views: the free camera's place and aim (gis/frame.ts Framing), with its body (absent: `"earth"`) */
  views?: { name: string; body?: GisBody; f: import("./frame").Framing }[];
  /** (G5, 5th lot) the game's building selected and the layers joined to the buildings, kept with the project */
  buildings?: GisBuildingsKept;
  /** (G4-3D, animations) the 3D objects' animations as the player set them, by feature */
  animations?: Record<string, GisAnimKept>;
  /** (PLAN-DRONE-AAA D2) the tracks' playbacks as the player set them (time, speed, loop, view, « heure du vol »), by feature */
  trackPlays?: Record<string, import("./track-play").TrackPlayKept>;
  /** the features hidden one by one by their own switch (a document's objects: a drone package's track, photos, scans) */
  hiddenFeatures?: string[];
  /** Shipped examples already introduced to this project, including ones later removed by the player. */
  introducedExamples?: string[];
}

/**
 * (G4-3D, animations) How a 3D object's animations play (gis/models3d.ts): the clip (its index; null: all of them together), looped,
 * once (held at its end; played back to its start when its trigger lets go) or back and forth, at a speed; what starts it — always,
 * the camera within `near` metres, the object selected, or only the player (play / pause) —; whether it is playing, its time [s].
 */
export interface GisAnimKept {
  clip: number | null;
  mode: "loop" | "once" | "pingpong";
  speed: number;
  trigger: "always" | "near" | "select" | "manual";
  near: number;
  playing: boolean;
  t: number;
}

/** (G5, 5th lot) What the project keeps of the game's buildings: the one selected (its J8 cell, rank, generation, source and place —
 *  to go back to it), the layers joined (how, coloured by what). */
export interface GisBuildingsKept {
  selected: { x: number; y: number; rank: number; generation: number; source: number; at: { lat: number; lon: number } | null } | null;
  joins: { layerId: string; by?: "auto" | "cleabs" | "rnb" | "space"; field?: string | null }[];
}
