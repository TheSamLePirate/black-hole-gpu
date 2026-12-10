// A drone's package (docs/PLAN-DRONE-AAA.md §5, D0): the KMZ the workshop makes (drone-black-hole, `tools/package`) — its
// `doc.kml` for any GIS (Google Earth reads it), and for the game `kerr-drone.json`, the manifest that says exactly what is in it:
// the flights (each a `track/<id>.bin` of little-endian Float64 records, the columns of track.ts TRACK_FIELDS, heights over the
// WGS84 ellipsoid), the photos posed (their camera, its field), the scans (meshes on a local east-north-up frame about an origin).
// Read as hostile, as the KMZ reader does (gis/zip.ts): a closed, versioned contract; anything out of it refused with its reason,
// never half read. Pure, under `bun test`.

import { makeTrack, type Track, TRACK_FIELDS, TRACK_MAX_SAMPLES, TrackError } from "./track";
import { safePath } from "./zip";

export const DRONE_FORMAT = "kerr-drone";
export const DRONE_VERSION = 1;
export const DRONE_MANIFEST = "kerr-drone.json";

export const DRONE_LIMITS = { flights: 64, photos: 2000, scans: 16, lods: 4, manifestBytes: 8 * 2 ** 20, name: 200 };

export class DroneError extends Error {}

export interface DroneFlight {
  id: string;
  name: string;
  /** its first sample's time (ISO 8601, UTC) */
  start: string;
  /** its samples: `track/<id>.bin`, `count` records of TRACK_FIELDS */
  file: string;
  count: number;
  fields: string[];
  /** the camera's vertical field [°], its picture's width / height */
  camera?: { vfov: number; aspect: number };
  /** what the workshop measured of it: horizontal and vertical [m], heading [°] */
  uncertainty?: { horizontalM?: number; verticalM?: number; yawDeg?: number };
  /** where it took off, the ground there [m over the ellipsoid] and whence */
  takeoff?: { lat: number; lon: number; h: number; ground?: string };
  notes?: string[];
}

export interface DronePhoto {
  id: string;
  name: string;
  file: string;
  thumb?: string;
  /** when (ISO 8601, UTC) */
  time: string;
  flight?: string;
  /** the camera: place [°, m over the ellipsoid], attitude [°], vertical field [°], picture's width / height */
  lat: number;
  lon: number;
  h: number;
  yaw: number;
  pitch: number;
  roll: number;
  vfov: number;
  aspect: number;
  /** its pose from the flight's telemetry, or a reconstruction's (structure from motion) */
  source: "telemetry" | "sfm";
  /** its angles' uncertainty [°] */
  uncertaintyDeg?: number;
  /** (10 Dec 2026) its place's uncertainty [m]: at a few metres from what it shows, the place weighs more than the angles (e2e
   *  drone-scan: 1.3 m at 12 m is 6°) */
  uncertaintyM?: number;
}

export interface DroneScan {
  id: string;
  name: string;
  /** the meshes, finest first (GLB: east, north, up [m] about the origin; no Draco) */
  lods: string[];
  origin: { lat: number; lon: number; h: number };
  /** its outline on the ground (GeoJSON) */
  footprint?: string;
  /** when its pictures were taken (ISO 8601) */
  date?: string;
  triangles?: number;
  /** (D4) each level's geometric error against the finest [m] — the level drawn chosen by its error's size on the screen */
  errors?: number[];
}

export interface DroneManifest {
  format: typeof DRONE_FORMAT;
  version: typeof DRONE_VERSION;
  created: string;
  tool: { name: string; version?: string; commit?: string };
  /** places of someone's life: never sent to a service (the GIS proxy, a distant TARS), its export asked first */
  private: boolean;
  /** the heights' datum: "WGS84" ellipsoid; the geoid used ("EGM2008"); the ground's convention (IGN's NGF-IGN69 taken as the sea…) */
  heights: { reference: "WGS84"; geoid: string; ground?: string };
  flights: DroneFlight[];
  photos: DronePhoto[];
  scans: DroneScan[];
}

// ---- checks, each saying what is wrong where
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

function str(o: Obj, k: string, at: string, max = DRONE_LIMITS.name, optional = false): string | undefined {
  const v = o[k];
  if (v === undefined && optional) return undefined;
  if (typeof v !== "string" || !v.length || v.length > max) throw new DroneError(`${at}.${k}: a text of 1…${max} characters`);
  return v;
}
function num(o: Obj, k: string, at: string, lo: number, hi: number, optional = false): number | undefined {
  const v = o[k];
  if (v === undefined && optional) return undefined;
  if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) throw new DroneError(`${at}.${k}: a number in ${lo}…${hi}`);
  return v;
}
function time(o: Obj, k: string, at: string): string {
  const v = str(o, k, at, 40)!;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(v) || !Number.isFinite(Date.parse(v)))
    throw new DroneError(`${at}.${k}: an ISO 8601 time with its zone (${v})`);
  return v;
}
function file(o: Obj, k: string, at: string, ext: RegExp, optional = false): string | undefined {
  const v = str(o, k, at, 200, optional);
  if (v === undefined) return undefined;
  const p = safePath(v);
  if (!p || p !== v) throw new DroneError(`${at}.${k}: a path inside the package (${v})`);
  if (!ext.test(v)) throw new DroneError(`${at}.${k}: ${v} is not a ${ext.source} file`);
  return v;
}
function id(o: Obj, at: string, seen: Set<string>): string {
  const v = o.id;
  if (typeof v !== "string" || !ID.test(v)) throw new DroneError(`${at}.id: letters, digits, _ . - (at most 64)`);
  if (seen.has(v)) throw new DroneError(`${at}.id: ${v} twice`);
  seen.add(v);
  return v;
}
function place(o: Obj, at: string): { lat: number; lon: number; h: number } {
  return { lat: num(o, "lat", at, -90, 90)!, lon: num(o, "lon", at, -180, 180)!, h: num(o, "h", at, -12_000, 100_000)! };
}
/** a scan's levels' errors: one a level, metres, growing (none: none said) */
function errorsOf(v: unknown, n: number, at: string): number[] | undefined {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length !== n || v.some((e, i) => typeof e !== "number" || !(e >= 0 && e <= 1000) || (i > 0 && e < v[i - 1])))
    throw new DroneError(`${at}.errors: ${n} errors [m], one a level, growing`);
  return v as number[];
}
function list(o: Obj, k: string, max: number): unknown[] {
  const v = o[k] ?? [];
  if (!Array.isArray(v)) throw new DroneError(`${k}: a list`);
  if (v.length > max) throw new DroneError(`${k}: ${v.length} (at most ${max})`);
  return v;
}

/** The manifest checked: the contract's fields, nothing else trusted. Returns it typed, or throws DroneError with the reason. */
export function readDroneManifest(json: unknown): DroneManifest {
  if (!isObj(json)) throw new DroneError("the manifest is not an object");
  if (json.format !== DRONE_FORMAT) throw new DroneError(`format: "${String(json.format)}", not "${DRONE_FORMAT}"`);
  if (json.version !== DRONE_VERSION)
    throw new DroneError(`version ${String(json.version)}: this game reads version ${DRONE_VERSION} (update the game or the workshop)`);
  if (!isObj(json.tool)) throw new DroneError("tool: an object");
  if (!isObj(json.heights)) throw new DroneError("heights: an object");
  if (json.heights.reference !== "WGS84") throw new DroneError(`heights.reference: "WGS84" (not ${String(json.heights.reference)})`);
  if (typeof json.private !== "boolean") throw new DroneError("private: true or false");
  const ids = new Set<string>();
  const flights = list(json, "flights", DRONE_LIMITS.flights).map((f, i): DroneFlight => {
    const at = `flights[${i}]`;
    if (!isObj(f)) throw new DroneError(`${at}: an object`);
    const fields = f.fields;
    if (!Array.isArray(fields) || fields.length !== TRACK_FIELDS.length || fields.some((x, k) => x !== TRACK_FIELDS[k]))
      throw new DroneError(`${at}.fields: exactly ${TRACK_FIELDS.join(", ")}`);
    const cam = f.camera;
    if (cam !== undefined && !isObj(cam)) throw new DroneError(`${at}.camera: an object`);
    const unc = f.uncertainty;
    if (unc !== undefined && !isObj(unc)) throw new DroneError(`${at}.uncertainty: an object`);
    const to = f.takeoff;
    if (to !== undefined && !isObj(to)) throw new DroneError(`${at}.takeoff: an object`);
    const notes = f.notes;
    if (notes !== undefined && (!Array.isArray(notes) || notes.length > 50 || notes.some((x) => typeof x !== "string" || x.length > 500)))
      throw new DroneError(`${at}.notes: at most 50 texts`);
    return {
      id: id(f, at, ids),
      name: str(f, "name", at)!,
      start: time(f, "start", at),
      file: file(f, "file", at, /\.bin$/)!,
      count: num(f, "count", at, 2, TRACK_MAX_SAMPLES)!,
      fields: [...TRACK_FIELDS],
      camera: cam && { vfov: num(cam, "vfov", `${at}.camera`, 1, 170)!, aspect: num(cam, "aspect", `${at}.camera`, 0.2, 5)! },
      uncertainty: unc && {
        horizontalM: num(unc, "horizontalM", `${at}.uncertainty`, 0, 1e4, true),
        verticalM: num(unc, "verticalM", `${at}.uncertainty`, 0, 1e4, true),
        yawDeg: num(unc, "yawDeg", `${at}.uncertainty`, 0, 180, true),
      },
      takeoff: to && { ...place(to, `${at}.takeoff`), ground: str(to, "ground", `${at}.takeoff`, 200, true) },
      notes: notes as string[] | undefined,
    };
  });
  const flightIds = new Set(flights.map((f) => f.id));
  const photos = list(json, "photos", DRONE_LIMITS.photos).map((p, i): DronePhoto => {
    const at = `photos[${i}]`;
    if (!isObj(p)) throw new DroneError(`${at}: an object`);
    const fl = str(p, "flight", at, 64, true);
    if (fl !== undefined && !flightIds.has(fl)) throw new DroneError(`${at}.flight: no flight ${fl}`);
    if (p.source !== "telemetry" && p.source !== "sfm") throw new DroneError(`${at}.source: "telemetry" or "sfm"`);
    return {
      id: id(p, at, ids),
      name: str(p, "name", at)!,
      file: file(p, "file", at, /\.(jpe?g|png|webp)$/i)!,
      thumb: file(p, "thumb", at, /\.(jpe?g|png|webp)$/i, true),
      time: time(p, "time", at),
      flight: fl,
      ...place(p, at),
      yaw: num(p, "yaw", at, -360, 360)!,
      pitch: num(p, "pitch", at, -90, 90)!,
      roll: num(p, "roll", at, -180, 180)!,
      vfov: num(p, "vfov", at, 1, 170)!,
      aspect: num(p, "aspect", at, 0.2, 5)!,
      source: p.source,
      uncertaintyDeg: num(p, "uncertaintyDeg", at, 0, 180, true),
      uncertaintyM: num(p, "uncertaintyM", at, 0, 1000, true),
    };
  });
  const scans = list(json, "scans", DRONE_LIMITS.scans).map((s, i): DroneScan => {
    const at = `scans[${i}]`;
    if (!isObj(s)) throw new DroneError(`${at}: an object`);
    const lods = s.lods;
    if (!Array.isArray(lods) || !lods.length || lods.length > DRONE_LIMITS.lods)
      throw new DroneError(`${at}.lods: 1…${DRONE_LIMITS.lods} meshes, finest first`);
    if (!isObj(s.origin)) throw new DroneError(`${at}.origin: an object`);
    return {
      id: id(s, at, ids),
      name: str(s, "name", at)!,
      lods: lods.map((_, k) => file(lods as unknown as Obj, String(k), `${at}.lods`, /\.glb$/i)!),
      origin: place(s.origin, `${at}.origin`),
      footprint: file(s, "footprint", at, /\.(geo)?json$/i, true),
      date: s.date === undefined ? undefined : time(s, "date", at),
      triangles: num(s, "triangles", at, 0, 1e8, true),
      errors: errorsOf(s.errors, lods.length, at),
    };
  });
  return {
    format: DRONE_FORMAT,
    version: DRONE_VERSION,
    created: time(json, "created", "manifest"),
    tool: {
      name: str(json.tool, "name", "tool")!,
      version: str(json.tool, "version", "tool", 64, true),
      commit: str(json.tool, "commit", "tool", 64, true),
    },
    private: json.private,
    heights: {
      reference: "WGS84",
      geoid: str(json.heights, "geoid", "heights", 64)!,
      ground: str(json.heights, "ground", "heights", 300, true),
    },
    flights,
    photos,
    scans,
  };
}

/** A flight's samples (`track/<id>.bin`) → its columns: exactly `count` records of the fields, little-endian Float64. */
export function decodeTrackBin(bytes: Uint8Array, count: number, at = "track"): Record<(typeof TRACK_FIELDS)[number], Float64Array> {
  const F = TRACK_FIELDS.length;
  if (bytes.byteLength !== count * F * 8) throw new DroneError(`${at}: ${bytes.byteLength} bytes, ${count} samples need ${count * F * 8}`);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const cols = Object.fromEntries(TRACK_FIELDS.map((k) => [k, new Float64Array(count)])) as Record<
    (typeof TRACK_FIELDS)[number],
    Float64Array
  >;
  for (let i = 0; i < count; i++) for (let k = 0; k < F; k++) cols[TRACK_FIELDS[k]!][i] = dv.getFloat64((i * F + k) * 8, true);
  return cols;
}

/** A package's files (the KMZ unzipped: gis/zip.ts `unzip`) holds a drone's manifest. */
export const isDronePackage = (names: Iterable<string>) => [...names].includes(DRONE_MANIFEST);

export interface DronePackage {
  manifest: DroneManifest;
  tracks: Track[];
  /** what was not read and why (none: all of it) */
  notes: string[];
}

/**
 * A package read: its manifest checked, each flight's samples decoded into a track (track.ts makeTrack), each file it names present.
 * A flaw anywhere refuses the whole package (DroneError): a package is the workshop's, made at once — half of it would lie.
 */
export function readDronePackage(files: ReadonlyMap<string, Uint8Array>): DronePackage {
  const raw = files.get(DRONE_MANIFEST);
  if (!raw) throw new DroneError(`no ${DRONE_MANIFEST}: not a drone package`);
  if (raw.byteLength > DRONE_LIMITS.manifestBytes) throw new DroneError(`${DRONE_MANIFEST}: ${raw.byteLength} bytes (at most 8 MiB)`);
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  } catch (e) {
    throw new DroneError(`${DRONE_MANIFEST}: not JSON (${(e as Error).message})`);
  }
  const manifest = readDroneManifest(json);
  const need = (path: string, what: string) => {
    if (!files.has(path)) throw new DroneError(`${what}: ${path} is not in the package`);
  };
  for (const p of manifest.photos) {
    need(p.file, `photo ${p.id}`);
    if (p.thumb) need(p.thumb, `photo ${p.id}`);
  }
  for (const s of manifest.scans) {
    for (const l of s.lods) need(l, `scan ${s.id}`);
    if (s.footprint) need(s.footprint, `scan ${s.id}`);
  }
  const tracks = manifest.flights.map((f) => {
    need(f.file, `flight ${f.id}`);
    const cols = decodeTrackBin(files.get(f.file)!, f.count, `flight ${f.id}`);
    try {
      return makeTrack({
        id: f.id,
        name: f.name,
        start: Date.parse(f.start) - cols.t[0]! * 1000,
        source: "kerr-drone",
        heights: "exact",
        vfov: f.camera?.vfov,
        aspect: f.camera?.aspect,
        ...cols,
      });
    } catch (e) {
      if (e instanceof TrackError) throw new DroneError(`flight ${f.id}: ${e.message}`);
      throw e;
    }
  });
  return { manifest, tracks, notes: [] };
}
