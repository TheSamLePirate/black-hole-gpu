import { buildingMasks, maskRequest } from "./building-masks";
import { detailOrigin } from "./detail-scans";
import type { Vec3 } from "../physics";
import { forestKindTable, forestSeason } from "./forest";
import { SceneryContact } from "./scenery-contact";
import type { TreeScene } from "./tree-feet";
import { swControls } from "./earth-tiles";
import { sceneryBox, sceneryChains } from "./scenery-sources";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "./ellipsoid";
import { gradedGrounds, runwayLevelMovesSince, runwayLevelsRev } from "../game/sites";
import { GRADE_REACH, type GradeRunway, RUNWAY_GRADE } from "../game/runway-grade";
import { geoidN } from "./geoid-grid";
import { tilesWithin } from "./ign-canopy";
import { PIECE_M, TRAFFIC_REACH_M, trafficRunwayMask } from "./traffic";
import {
  D,
  sceneryBudget,
  SCENERY_STORAGE_LIMIT,
  SCENERY_VEC4S,
  sceneryCentre,
  sceneryFrame,
  wrapLon,
  type SceneryMode,
  type SceneryProgress,
  type SceneryReply,
  type SceneryRequest,
} from "./scenery-data";
import notableMeshUrl from "./notable-mesh-url";

/** the surveyed bridges' asset, absolute (the worker resolves it against its own script's place) — none where there is no page */
const notableMeshes = (() => {
  try {
    return new URL(notableMeshUrl, location.href).href;
  } catch {
    return undefined;
  }
})();

export function sceneryShader(code: string, supported: boolean) {
  return supported
    ? code
    : code.replace(
        /\/\/ BEGIN_WORLD_SCENERY[\s\S]*?\/\/ END_WORLD_SCENERY/,
        "fn sceneryImage(q:vec3f)->SurfaceImage{return SurfaceImage(vec3f(0.0),0.0,0u);}\nfn worldScenery(d:vec3f,t:f32,r:f32)->f32{return t;}\nfn sceneryShadow(l:vec3f,n:vec3f)->f32{return 1.0;}\nfn sceneryMirror(r:vec3f,l:vec3f,e:vec3f,s:vec3f)->vec4f{return vec4f(0.0,0.0,0.0,-1.0);}\nfn sceneryMirrorWet(r:vec3f,t:f32,f:f32)->bool{return false;}\nstruct ScenerySurface {color:vec3f,cover:f32,kind:f32};\nfn scenerySurface(f:f32)->ScenerySurface{return ScenerySurface(vec3f(0.0),0.0,0.0);}\nfn sceneryWaterAt(p:vec3f,f:f32,d:f32)->vec2f{return vec2f(0.0);}\nfn sceneryTreeGeometry(d:vec3f,i:u32,t:f32,b:u32,s:f32)->f32{return -1.0;}\nfn sceneryTreeLite(d:vec3f,i:u32,t:f32,r:vec4f)->f32{return -1.0;}\nfn sceneryTreeFinish(){}\nfn canopyTile(x:vec2f,f:f32,t:i32)->vec4f{return vec4f(1.0,0.0,0.0,0.0);}\nconst IMPOSTOR_BOUND=false;\nfn sceneryDeckBefore(d:vec3f,t:f32)->bool{return false;}\nfn rasterBuilding(l:u32,d:vec3f,t:f32,a:vec3f)->RasterBuilding{return RasterBuilding(a,vec3f(0.0,0.0,1.0),0.0,vec3f(0.0),1.0);}\nfn nearMirror(p:vec3f,d:vec3f,r:f32,e:vec3f,l:vec3f,s:vec3f,u:vec3f)->vec4f{return vec4f(0.0,0.0,0.0,-1.0);}\nfn sceneryRoadLight(r:ScenerySurface,t:f32,x:vec2f)->f32{return CITY_WASH_FAR;}\nfn sceneryLampLight(x:vec2f)->vec2f{return vec2f(0.0);}\nconst STREET_POOL_GAIN=4.0;\nfn sceneryGround(d:vec3f,t:f32,f:f32)->ScenerySurface{return ScenerySurface(vec3f(0.0),0.0,0.0);}\nfn sceneryDecal(x:vec2f,f:f32,d:f32)->vec4f{return vec4f(0.0);}",
      );
}

/** the scenery's centre held while the point wanted stays this near it [m, × the detail's reach] — a box 13 km wide at the very
 *  far reach (scenery-sources.ts sceneryBox): led 3 km, the view still in it; the buildings' detail made round the camera
 *  too (SceneryRequest.eye) */
const CENTRE_HOLD_M = 1500;
/** (review A3) a scene made again for the street cells it lacked at most this often [ms] */
const STREET_REBUILD_MS = 20_000;
/** (lightSceneryOnce, PLAN-REGLAGES-MACHINES M2, Sam's decision of 9 Dec 2026: small machines only) the street cells a full scene
 *  waits for about its centre: within its roads' reach (scenery-worker.ts CELL_ROAD_REACH_M, a square of ±2.5 km — its corners at
 *  3.54 km) and a margin, as a film's first scene (readiness.ts NEAR_FIRST_M) [m]; and how long it waits for them at most [ms] */
export const STREETS_FIRST_M = 3700;
export const STREETS_FIRST_CAP_MS = 120_000;
/** How many of the street cells about a full scene's centre [° WGS84] are still to come from the streets' pool (lightSceneryOnce):
 *  `coming` — wanted, not handed, not failed (CellPool.coming). A cell the pool does not want never comes: not waited for (on the
 *  iPad over KLAX, 9 Dec 2026, 15 such cells held the scene to the 120 s cap). */
export function streetsFirstMissing(lat: number, lon: number, coming: (x: number, y: number) => boolean): number {
  let n = 0;
  for (const { x, y } of tilesWithin(15, lat, lon, STREETS_FIRST_M)) if (coming(x, y)) n++;
  return n;
}
/** the quick first scene's box, a share of the reach's (~2 km round its centre at the very far reach), asked while no drawn
 *  scene covers the camera — the camera outside the square, or none drawn: a first arrival, a jump —:
 *  the near buildings, roads and trees in a fraction of the full scene's time, the full one right after; not when a flight
 *  re-centres a scene that still covers it (each re-centring's work twice) */
const QUICK_SHARE = 0.35;

/** the runways that grade any of a scene's ground (its box ≤ 20 km out, their funnel's reach): as the worker needs them (PLAN-J7 J7-1) */
function runwaysAround(lat: number, lon: number): GradeRunway[] {
  const D = Math.PI / 180;
  const c = geodeticToCart(WGS84_A, WGS84_F, lat * D, lon * D, 0);
  return gradedGrounds()
    .filter((r) => Math.hypot(c[0] - r.origin[0], c[1] - r.origin[1], c[2] - r.origin[2]) <= 20000 + r.len + GRADE_REACH)
    .map((r) => ({
      origin: r.origin,
      along: r.along,
      across: r.across,
      len: r.len,
      halfWidth: r.halfWidth,
      flags: r.flags,
      elev: r.elev,
      world: r.world ? { measuring: r.world.measuring } : undefined,
    }));
}
/**
 * (RV8, 5 Dec 2026) Whether a runway's level grades any of a scene's ground — its centre [° WGS84], its box's radius [m] (the box
 * `radius + 650` each way, sceneryBox) —, and its threshold's distance from the centre [m]: within the box's half diagonal, the runway's
 * length and how far past its ends its level reaches (runway-grade.ts gradeAt: `level` 0 past levelPast + levelEase; the approach
 * funnel's cut does not read the level). Unknown — no centre, no runway —: it does. With the funnel's reach (GRADE_REACH), a level
 * moving 0.9 m at Chavenay, 23 km off, made a film's first scene over Paris again: 20 s at its first frame, studio-rv8.
 */
export function levelGradesScene(
  at: { lat: number; lon: number } | null,
  radius: number,
  r: { origin: readonly number[]; len: number } | null,
): { grades: boolean; m: number } {
  if (!at || !r) return { grades: true, m: 0 };
  const c = geodeticToCart(WGS84_A, WGS84_F, at.lat * (Math.PI / 180), at.lon * (Math.PI / 180), 0);
  const m = Math.hypot(c[0] - r.origin[0]!, c[1] - r.origin[1]!, c[2] - r.origin[2]!);
  return { grades: m <= (radius + 650) * Math.SQRT2 + r.len + RUNWAY_GRADE.levelPast + RUNWAY_GRADE.levelEase, m };
}
export class EarthScenery {
  contact: SceneryContact | null = null;
  buffer: GPUBuffer;
  onChange: (() => void) | null = null;
  onContent: (() => void) | null = null;
  /** PLAN-J8 J8-8 lot (2b): the buffer made again (another size, the placeholder) — the region past the scene's bytes lost with it: its
   *  owner (near-meshes.ts) writes it again */
  onRegion: (() => void) | null = null;
  /** PLAN-J8 J8-8 lot (2b): the bytes asked past the scene's budget, at the buffer's end — the near mesh cells' records, which the
   *  tracer's near material reads as the scene's own (rasterBuilding: no binding more); kept across the scenes of one size */
  private regionBytes = 0;
  stamp = 0;
  readonly supported: boolean;
  private worker: Worker | null = null;
  /** (T8m) the craft's speed over the ground [m/s] (the renderer's, each frame): a fast flight chains quick scenes */
  speed = 0;
  /** (T8m) the last full and quick scenes' preparation in the worker [ms] (0: none yet) */
  private lastMs = { full: 0, quick: 0 };
  private data: SceneryReply | null = null;
  private trafficRunwayRevision = 0;
  /** (RV8, 5 Dec 2026) the runways' levels as this scene knows them: the revision read (sites.ts runwayLevelsRev) and the scene's own
   *  generation — bumped only when a level that grades its ground moved (in its key: `lv`); the moves read and set aside, and the last
   *  one (tests: which runway, its distance [km], from → to [m], whether it graded the scene) */
  private levelsRevSeen = runwayLevelsRev();
  levelsGen = 0;
  levelsIgnored = 0;
  levelsLast: { runway: string; km: number; from: number; to: number; graded: boolean } | null = null;
  private levelsCheck(at: { lat: number; lon: number } | null, radius: number) {
    const rev = runwayLevelsRev();
    if (rev === this.levelsRevSeen) return;
    const moves = runwayLevelMovesSince(this.levelsRevSeen);
    this.levelsRevSeen = rev;
    let graded = false;
    for (const m of moves) {
      const { grades: g, m: d } = levelGradesScene(at, radius, m.frame);
      graded ||= g;
      this.levelsLast = { runway: m.frame?.site.name ?? "?", km: Math.round(d / 100) / 10, from: m.from, to: m.to, graded: g };
    }
    if (graded) this.levelsGen++;
    else this.levelsIgnored += moves.length;
  }
  trafficRunwaysChanged(runways: readonly GradeRunway[]) {
    const centre = this.requestedCentre;
    if (centre && trafficRunwayMask(sceneryFrame(centre.lat, centre.lon), runways, TRAFFIC_REACH_M + PIECE_M)) this.trafficRunwayRevision++;
  }
  /** the bridges drawn (their decks the rays' kernel's: renderer — shade — not skipped while there are) */
  get bridgeCount() {
    return this.data?.bridges ?? 0;
  }
  /** bumped whenever the buffer's contents change (a new upload, the season's trees): what is drawn from it — the trees'
   *  shadow map — drawn again */
  revision = 0;
  private camera: Vec3 | null = null;
  private cameraGeo: ReturnType<typeof cartToGeodetic> | null = null;
  private allocated = false;
  /** the drawn buffer's size (the placeholder's 64 bytes, else a scene's budget) */
  private bufferBytes = 64;
  /** the detail's reach (DETAIL_REACH: 1, 1.5, 2): the box, its raster, its rays this many times the normal ones */
  private reach = 1;
  private requested = "";
  private id = 0;
  private mode: SceneryMode = "off";
  private satellite = false;
  private terrain = false;
  shadows = true;
  /** the IGN's survey over France for the trees and the buildings' ground (settings.earthIgnRelief — I4) */
  ign = false;
  /** Overture Maps' buildings near the centre, outside France (settings.earthOverture — B7) */
  overture = true;
  /** (Q8 L10) the streets' lamps and their light's pools (settings.earthStreetLamps) */
  lamps = true;
  // (the IGN's surveyed trees kept off the footprints of the buildings the cap left out too — Paris's trees on cut blocks 1 366 347 →
  // 680 567, +1.4–2.0 s of a warm scene's worker, PROBLEMES-A-REGLER 12 Nov 2026 —: always; the lever clearCut retired, lot R1)
  /** the buildings' cap kept along the corridor the craft flies — from the eye at the request to as far past the scene's centre as
   *  the centre is past it — not round the centre alone (PLAN-J2 §9 undecies, Sam's decision 13 Nov 2026: in flight over Paris the
   *  craft outran the 2.5 km disc its 32 000 buildings filled, 0 building in view); a change asks a new scene */
  corridor = true;
  private started = 0;
  private attempted = -Infinity;
  private busy = false;
  /** the worker's step under way (the loading status: the interface's data meter), null when none is preparing */
  progress: SceneryProgress | null = null;
  private reason = "off";
  private lastError: string | null = null;
  private disposed = false;
  private uploaded = 0;
  private retiredBytes = 0;
  private requestedCentre: ReturnType<typeof sceneryCentre> | null = null;
  private failures = 0;
  private retryAt = 0;
  /** the scene wanted here is neither drawn nor given up on for now (pending: the settled frame waits for it) */
  private wanted = false;
  /** the key of the scene drawn (centre, mode, satellite) */
  private applied = "";
  /** the drawn scene's forest section (vec4 index, 0: none), and the season its kinds' table was written for */
  private forestAt = 0;
  private seasonKey = "";
  constructor(
    private device: GPUDevice,
    private makeWorker: () => Worker = () => new Worker(new URL("scenery-worker.js", location.href), { type: "module" }),
  ) {
    this.supported = device.limits.maxStorageBuffersPerShaderStage >= SCENERY_STORAGE_LIMIT;
    this.buffer = device.createBuffer({
      size: 64,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      label: "world scenery placeholder",
    });
  }
  /** the bytes a scene of this reach may take: its budget, within the device's largest storage binding (the region's room left) */
  private budget() {
    const max = this.device.limits.maxStorageBufferBindingSize ?? Number.POSITIVE_INFINITY;
    return Math.min(sceneryBudget(this.reach), max - this.regionBytes);
  }
  /** the buffer's size: the scene's budget and the region past it */
  private bufferSize() {
    return this.budget() + this.regionBytes;
  }
  /** PLAN-J8 J8-8 lot (2b): `bytes` asked past the scene's budget (0: none) — the buffer made again at once when allocated (the scene's
   *  bytes copied into the new one), the region's owner told (onRegion) */
  setRegion(bytes: number) {
    const b = Math.max(0, Math.ceil(bytes / 16) * 16);
    if (b === this.regionBytes) return;
    this.regionBytes = b;
    if (!this.allocated) return;
    const size = this.bufferSize();
    const old = this.buffer;
    const oldBytes = this.bufferBytes;
    this.buffer = this.device.createBuffer({
      size,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
      label: "world forests and OSM scenery",
    });
    const enc = this.device.createCommandEncoder({ label: "scenery region" });
    enc.copyBufferToBuffer(old, 0, this.buffer, 0, Math.min(oldBytes, size, this.budget()));
    this.device.queue.submit([enc.finish()]);
    this.bufferBytes = size;
    this.retire(old, oldBytes);
    this.onChange?.();
    this.onRegion?.();
  }
  /** the region past the scene's bytes: its first vec4's index in the buffer and its bytes; null: none (not asked, no scene) */
  region(): { base: number; bytes: number } | null {
    if (!this.allocated || !this.regionBytes) return null;
    return { base: (this.bufferBytes - this.regionBytes) / 16, bytes: this.regionBytes };
  }
  private clear() {
    this.worker?.terminate();
    this.worker = null;
    this.busy = false;
    this.releaseBuild();
    this.requested = "";
    this.requestedCentre = null;
    // (a new place: its scene asked at once, not after the throttle)
    this.attempted = -Infinity;
    this.failures = 0;
    this.lastError = null;
    this.id++;
    this.data = null;
    this.applied = "";
    this.contact = null;
    if (this.allocated) {
      const old = this.buffer;
      this.allocated = false;
      this.buffer = this.device.createBuffer({ size: 64, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      this.retire(old, this.bufferBytes);
      this.bufferBytes = 64;
      this.onChange?.();
      this.onRegion?.();
    }
    this.stamp++;
  }
  /** A buffer the bind groups still hold, destroyed once the work submitted with them is done (as clear()
   *  had it; the placeholder was destroyed at once: a frame encoded before the rebinding would use it) */
  private retire(old: GPUBuffer, bytes: number) {
    this.retiredBytes += bytes;
    void this.device.queue
      .onSubmittedWorkDone()
      .catch(() => {})
      .then(() => {
        old.destroy();
        this.retiredBytes -= bytes;
        if (bytes > 0) this.onContent?.();
      });
  }

  /**
   * camera: the tracer's eye on the Earth's axes [its equatorial radii] — the rays' origin in worldScenery
   * (params: P.scenery[3]) and the 12 km gate; priority: where the scene is centred (the eye led by its motion).
   */
  update(
    camera: Vec3 | null,
    mode: SceneryMode,
    satellite: boolean,
    terrain: boolean,
    exclusions: SceneryRequest["exclusions"] = [],
    priority: Vec3 | null = null,
    reach = 1,
  ) {
    if (this.disposed) return;
    const changed =
      this.mode !== mode ||
      this.satellite !== satellite ||
      this.reach !== reach ||
      this.meshCells !== this.meshCellsApplied ||
      this.forestPrepared !== this.forestPreparedApplied ||
      this.parkedCars !== this.parkedCarsApplied ||
      this.furniture !== this.furnitureApplied ||
      this.cellRoads !== this.cellRoadsApplied ||
      this.barriers !== this.barriersApplied ||
      this.barriersPlausible !== this.barriersPlausibleApplied;
    this.barriersApplied = this.barriers;
    this.barriersPlausibleApplied = this.barriersPlausible;
    this.meshCellsApplied = this.meshCells;
    this.forestPreparedApplied = this.forestPrepared;
    this.parkedCarsApplied = this.parkedCars;
    this.furnitureApplied = this.furniture;
    this.cellRoadsApplied = this.cellRoads;
    this.reach = reach;
    this.mode = mode;
    this.satellite = satellite;
    this.terrain = terrain;
    this.camera = camera;
    const geo = camera ? cartToGeodetic(1, WGS84_F, camera) : null;
    this.cameraGeo = geo;
    this.reason = !this.supported
      ? "unsupported-storage-limit"
      : mode === "off"
        ? "off"
        : !geo
          ? "away-from-earth"
          : geo.h * WGS84_A > 12000
            ? "altitude"
            : Math.abs(geo.lat / D) > 84
              ? "polar-limit"
              : "loading";
    if (this.reason !== "loading") {
      this.wanted = false;
      if (this.data || this.busy) this.clear();
      return;
    }
    if (!geo) return;
    // (RV8: a film's focus — its route's stretch, studio.ts — in place of the craft's lead: none in a film, its speed held at 0)
    const F = this.focus;
    const wanted = F ? { lat: F[0] * D, lon: F[1] * D } : priority ? cartToGeodetic(1, WGS84_F, priority) : geo;
    let c = sceneryCentre(wanted.lat / D, wanted.lon / D);
    // (the centre asked kept while the point wanted stays within CENTRE_HOLD_M × reach of it: led along the view, that point
    // crossed a 556 m cell at each turn of the head — the camera looked down, a new scene of 35–180 s asked, the old one with
    // its boxes under the craft kept meanwhile: a scene rebuilt over and over, never the one in view)
    const held = this.requestedCentre;
    this.streetRebuildCheck();
    // (the levels' moves read against the scene asked — else the one drawn —: only those grading its ground ask it again)
    this.levelsCheck(
      held ?? (this.data?.lat != null && this.data?.lon != null ? { lat: this.data.lat, lon: this.data.lon } : null),
      sceneryBox(0, 0, mode, reach).radius,
    );
    const settingsKey = `:${mode}:${satellite}:${reach}:${this.ign}:${this.overture}:${this.lamps}:${this.corridor}:m${this.meshCells ? 1 : 0}:f${this.forestPrepared ? 1 : 0}:p${this.parkedCars ? 1 : 0}:u${this.furniture ? 1 : 0}:r${this.cellRoads ? 1 : 0}:bw${this.barriers ? 1 : 0}${this.barriersPlausible ? "" : "o"}:sb${this.surveyedBridges ? 1 : 0}:rw${this.trafficRunwayRevision}:lv${this.levelsGen}:sr${this.streetRevision}:gm${buildingMasks().revision}`;
    if (held && !F && this.requested.endsWith(settingsKey)) {
      const off = Math.hypot((held.lat - wanted.lat / D) * 111320, wrapLon(held.lon - wanted.lon / D) * 111320 * Math.cos(held.lat * D));
      if (off < CENTRE_HOLD_M * reach * (this.fastFlight() ? QUICK_SHARE : 1)) c = held;
    }
    const distance = (v: { lat: number; lon: number }) =>
      Math.hypot((c.lat - v.lat) * 111320, wrapLon(c.lon - v.lon) * 111320 * Math.cos(c.lat * D));
    const dist = this.data ? distance(this.data) : Infinity;
    if (dist > 8000 * reach && this.data) {
      this.clear();
      this.onContent?.();
    }
    if ((changed || (this.requestedCentre && distance(this.requestedCentre) > 8000 * reach)) && this.busy) {
      // (the scene under way given up — the worker told, which drops it at its next step —, the worker kept: its network's
      // answers and its buildings' plans with it for the next scene; terminated, a flight's every re-centring lost them)
      this.giveUpBuild();
    }
    // Keep making full scenes while the eye is covered. The published scene is a square, including at its corners.
    // (RV8, 5 Dec 2026: a film's focus wants the full scene only — its stretch of the route is held still; a quick one under way,
    // asked as the game flew fast before the film, given up: studio-rv8 over Luxembourg-ville, its first frame waited for three quick
    // scenes, 20 s, then for the full one, ≈ 25 s)
    const quick = !F && (this.fastFlight() || (!this.fullSceneCoversEye() && !this.applied.endsWith(":q")));
    if (this.busy && (this.paused || (F && this.requested.endsWith(":q")))) this.giveUpBuild();
    // (PLAN-J8 J8-5: the near scene's reach left to the far layer in its key — a new one changes the scene, asked again)
    const key = `${c.key}${settingsKey}${quick ? ":q" : ""}`;
    // (waited for — the settled frame, an offline render — until drawn, or failed and waiting to be tried again)
    this.wanted = key !== this.applied && !(key === this.requested && this.lastError);
    // (in flight: the next scene's data fetched ahead — the network idle otherwise until the craft leaves the hold, or while the
    // worker computes the scene under way)
    if (this.data && this.prefetchOn) this.prefetchAhead(geo.lat / D, geo.lon / D, mode, satellite, reach);
    if (
      this.busy ||
      this.paused ||
      this.retiredBytes ||
      (key === this.requested && (!this.lastError || performance.now() < this.retryAt)) ||
      performance.now() - this.attempted < 3000
    )
      return;
    // (lightSceneryOnce: a full scene asked once its street cells are in — made without them, it was made whole again when they came,
    // the old one still held: on the iPad over KLAX, that second build closed Safari's GPU process, two runs of two, 9 Dec 2026; the
    // quick scene drawn meanwhile; 120 s at most, then made as it stands. A film's focus prepares its own cells. The 120 s counted from
    // the hold's start, not from each centre: in flight the centre moves every few seconds — counted per centre, the iPad's approach
    // to KLAX, 9 Dec 2026, held the full scene the whole way, the quick one drawn 5 min.)
    if (this.streetsFirst && !quick && !F && this.cellRoads) {
      const now = performance.now();
      if (!this.holding) {
        this.holding = true;
        this.holdSince = now;
      }
      // (the streets' pool not yet made, or not yet asked for any cell: waited for — it asks within seconds of the quick scene)
      const coming = this.streetComing;
      this.streetsFirstWaiting = now - this.holdSince < STREETS_FIRST_CAP_MS ? (coming ? streetsFirstMissing(c.lat, c.lon, coming) : 1) : 0;
      if (this.streetsFirstWaiting > 0) return;
    } else this.streetsFirstWaiting = 0;
    // (a scene asked now: the next hold counts afresh)
    this.holding = false;
    if (key !== this.requested) this.failures = 0;
    this.requested = key;
    this.requestedCentre = c;
    this.busy = true;
    this.attempted = performance.now();
    const id = ++this.id;
    try {
      this.worker ??= this.makeWorker();
      this.progress = { step: "start" };
      this.worker.onmessage = (e: MessageEvent<SceneryReply>) => {
        if (this.disposed || e.data.id !== this.id) return;
        // (the worker's progress — the step under way, the buildings' tiles —: kept for the loading status, the scene not yet)
        if (e.data.progress) {
          this.progress = e.data.progress;
          return;
        }
        this.progress = null;
        this.busy = false;
        this.releaseBuild();
        // (drawn, or failed and waiting to be tried again: no longer waited for — the worker kept for the next scene, its
        // network's answers with it: T8m)
        this.wanted = false;
        // (lightSceneryWorker: the worker ended once its scene is handed — its heap given back at once: a full scene's build left
        //  ~250 MiB more in Safari's page on the iPad, 10 Dec 2026, the GPU process killed at the approach's start —; made again for
        //  the next scene, its network's answers read again from the browser's cache)
        if (this.endWorker) {
          this.worker?.terminate();
          this.worker = null;
          this.workersEnded++;
        }
        const r = e.data;
        if (r.workerMs) this.lastMs[this.requested.endsWith(":q") ? "quick" : "full"] = r.workerMs;
        if (r.error || !r.buffer || r.buffer.byteLength > this.budget()) {
          this.lastError = r.error ?? "invalid scene size";
          this.failures++;
          this.retryAt = performance.now() + this.backoff();
          this.reason = "degraded";
          this.onContent?.();
          return;
        }
        // (a scene rebuilt with a source missing — the land cover's raster, a tile — while the same one is drawn here: the
        // drawn one kept, its trees and its contacts, the rebuild tried again later — before the buffer is made again
        // for a new reach: the drawn scene stays in the buffer the shader reads. Another place's scene is taken, an error in
        // it or not — the drawn one is elsewhere, the view's not in it; tried again later the same)
        if (r.errors?.length && this.data && this.applied === key) {
          this.lastError = r.errors[0]!;
          this.failures++;
          this.retryAt = performance.now() + this.backoff();
          this.onContent?.();
          return;
        }
        // (the buffer the scene's budget, made again when a farther reach's scene needs more — or comes back to less)
        const size = this.bufferSize();
        if (!this.allocated || this.bufferBytes !== size) {
          const old = this.buffer;
          const oldBytes = this.allocated ? this.bufferBytes : 0;
          this.allocated = true;
          this.bufferBytes = size;
          this.buffer = this.device.createBuffer({
            size,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
            label: "world forests and OSM scenery",
          });
          this.retire(old, oldBytes); // (the placeholder: not counted — the next scene is not held back for it)
          this.onChange?.();
          this.onRegion?.();
        }
        const t = performance.now();
        this.device.queue.writeBuffer(this.buffer, 0, r.buffer);
        this.revision++;
        this.forestAt = new Float32Array(r.buffer, 0, 16)[8] ?? 0;
        // (its BVH's nodes — the header's first float —: the raster's box culling dispatched over them, SceneryRaster.encodeCull)
        this.nodeCount = new Float32Array(r.buffer, 0, 16)[0] ?? 0;
        // (G5: its geometries' first vec4 — a pixel's leaf counted from it, scenery-raster.ts: the near cells' named back from it)
        this.geomOffset = new Float32Array(r.buffer, 0, 16)[1] ?? 0;
        // (PLAN-J8 J8-0 (c): a building's leaf — the envelope bench's material —, the first node's whose primitive is a building's)
        this.buildingLeaf = -1;
        {
          const f = new Float32Array(r.buffer);
          const base = f[1] ?? 0;
          for (let k = 0; k < this.nodeCount && 4 * (5 + 2 * k) + 3 < f.length; k++) {
            const leaf = f[4 * (5 + 2 * k) + 3]!;
            const w = leaf >= 0 ? f[4 * (base + leaf) + 3] : undefined;
            if (w !== undefined && w > 0.5 && w < 1.5) {
              this.buildingLeaf = leaf;
              break;
            }
          }
        }
        this.seasonKey = "";
        // (review A3: the street cells it lacked — asked again once the pool hands them)
        this.streetMissing = new Set(r.streetMissing ?? []);
        this.streetMissingDrawn = this.streetMissing.size;
        this.streetArrivedAt = 0;
        this.streetPending.clear();
        // (those the pool handed while the scene was made: arrived already)
        for (const k of [...this.streetMissing]) {
          const [x, y] = k.split("/").map(Number) as [number, number];
          if (this.streetHas?.(x, y)) this.streetCellArrived(x, y);
        }
        this.contact = new SceneryContact(r, r.buffer);
        this.uploaded += performance.now() - t;
        this.data = { ...r, buffer: undefined };
        this.applied = key;
        this.started = performance.now();
        this.lastError = r.errors?.[0] ?? null;
        if (this.lastError) {
          this.failures++;
          this.retryAt = performance.now() + this.backoff();
        }
        this.stamp++;
        this.onContent?.();
      };
      this.worker.onerror = () => {
        this.wanted = false;
        this.lastError = "scenery worker unavailable";
        this.failures++;
        this.retryAt = performance.now() + this.backoff();
        this.reason = "degraded";
        this.busy = false;
        this.releaseBuild();
        this.worker?.terminate();
        this.worker = null;
        this.onContent?.();
      };
      const msg = {
        id,
        lat: c.lat,
        lon: c.lon,
        mode,
        satellite,
        exclusions,
        reach,
        budget: this.budget(),
        geoid: geoidPlane(c.lat, c.lon),
        ign: this.ign,
        overture: this.overture,
        lamps: this.lamps,
        corridor: this.corridor,
        ...(this.meshCells ? { meshCells: true } : {}),
        ...(this.fetchCacheMiB > 0 ? { fetchCacheMiB: this.fetchCacheMiB } : {}),
        ...maskRequest(buildingMasks().masks),
        ...(this.forestPrepared ? { forestPrepared: true } : {}),
        ...(this.parkedCars ? { parkedCars: true } : {}),
        ...(this.furniture ? { furniture: true } : {}),
        ...(this.cellRoads ? { cellRoads: true } : {}),
        ...(this.barriers ? {} : { barriers: false }),
        ...(this.barriersPlausible ? {} : { barriersPlausible: false }),
        eye: [geo.lat / D, geo.lon / D],
        ...(quick ? { quick: QUICK_SHARE } : {}),
        swGate: swControls(),
        ...(notableMeshes && this.surveyedBridges ? { notableMeshes } : {}),
        runways: runwaysAround(c.lat, c.lon),
      } satisfies SceneryRequest;
      this.send(id, msg);
    } catch (e) {
      this.lastError = String(e);
      this.failures++;
      this.retryAt = performance.now() + this.backoff();
      this.reason = "degraded";
      this.busy = false;
      this.releaseBuild();
    }
  }
  /** The forest's season at the sim's date (UTC ms): the kinds' table rewritten when it moves two days. */
  season(utcMs: number) {
    if (!this.data || !this.forestAt || !this.allocated) return;
    const key = `${Math.round(utcMs / 172800000)}:${Math.round(this.data.lat)}`;
    if (key === this.seasonKey) return;
    this.seasonKey = key;
    this.device.queue.writeBuffer(this.buffer, (this.forestAt + 7) * 16, forestKindTable(forestSeason(utcMs, this.data.lat)));
    this.revision++;
  }
  /** (the scenery's loading, Sam, 6 Nov 2026: « le voyant net passe au gris » — a scene drawn, nothing asked until the craft
   *  has flown out of its hold, ~30 s at an approach's speed, the network idle) the craft's track (two places 2 s apart at
   *  least), the last centre prefetched */
  private track: { lat: number; lon: number; t: number } | null = null;
  private heading: [number, number] | null = null;
  private prefetched = "";
  /**
   * The next scene's data fetched ahead: its centre where the craft will ask it — its hold's distance twice along its track —,
   * every fetch of it (scenery-sources.ts sceneryChains: the land cover, the vector tiles, the relief, the surveys; Overture's
   * byte ranges left to the scene) from the page, four at a time, into the browser's HTTP cache (OpenFreeMap's a day, the
   * relief's and the land cover's alike) — the worker's own fetches then answered from it —, while the worker computes the
   * scene under way: none computed here; in flight only (over 15 m/s), each new cell once, the older given up.
   */
  private prefetchAhead(lat: number, lon: number, mode: SceneryMode, satellite: boolean, reach: number) {
    const now = performance.now();
    if (!this.track || now - this.track.t > 2000) {
      if (this.track) {
        const de = wrapLon(lon - this.track.lon) * Math.cos(lat * D),
          dn = lat - this.track.lat,
          l = Math.hypot(de, dn);
        this.heading = l > 1e-6 ? [de / l, dn / l] : this.heading;
      }
      this.track = { lat, lon, t: now };
    }
    if (this.speed < 15 || !this.heading) return;
    const ahead = (2 * CENTRE_HOLD_M * reach) / 111320;
    const c = sceneryCentre(lat + this.heading[1] * ahead, lon + (this.heading[0] * ahead) / Math.cos(lat * D));
    const key = `${c.key}:${mode}:${satellite}:${reach}:${this.ign}:${this.overture}`;
    if (key === this.prefetched) return;
    this.prefetched = key;
    const gen = ++this.prefetchGen;
    const urls = sceneryChains({ lat: c.lat, lon: c.lon, mode, satellite, reach, ign: this.ign, overture: this.overture })
      .map((ch) => ch[0]!)
      .filter((u) => !u.includes("overture") && !u.includes(".pmtiles"));
    let k = 0;
    const run = async () => {
      while (k < urls.length && gen === this.prefetchGen && !this.disposed) {
        const u = urls[k++]!;
        try {
          await (await fetch(u, { signal: AbortSignal.timeout(20_000) })).arrayBuffer();
          this.prefetchedCount++;
        } catch {
          /* (a miss ahead: the scene asks it again) */
        }
      }
    };
    for (let i = 0; i < 4; i++) void run();
  }
  private prefetchGen = 0;
  /** (off by default: measured on an approach to JFK, 670 MB against 280 without it — the worker's own fetches not answered
   *  by the HTTP cache, the data asked twice —; kept for the streaming plan's measures — docs/ANALYSE-STREAMING-2026-11-06.md) */
  prefetchOn = false;
  /** the fetches made ahead since the start (a scene's data the next one finds in the HTTP cache) */
  prefetchedCount = 0;
  /** the wait before trying again after a failure [ms]: 30 s, doubled each time, 5 min at most (never given up) */
  private backoff() {
    return Math.min(300000, 30000 * 2 ** Math.max(0, this.failures - 1));
  }
  /** the drawn scene's forest grid: its cells (w × h, one tree at most each; 0: none) — the raster's cull walks them */
  /** the scenery's BVH nodes uploaded (their boxes culled for the raster — scenery-raster.ts cullBoxes) */
  nodeCount = 0;
  /** PLAN-J8 J8-8 lot (4): the BD TOPO's buildings drawn from their mesh cells (renderer.nearCellsOn) — left out of the scene; changed,
   *  the scene made again */
  meshCells = false;
  private meshCellsApplied = false;
  /** (PLAN-REGLAGES-MACHINES M2, lightSceneryStream) the scene worker's network cache bound [MiB] (0: its own) — taken at the next scene */
  fetchCacheMiB = 0;
  /** (PLAN-REGLAGES-MACHINES M2, lightSceneryBuild — renderer.ts, cell-workers.ts cellGate) the gate the scene's build takes its turn
   *  at alone — no cell prepared meanwhile —; null: built at once, as before */
  buildGate: { enter(rank: number, signal: AbortSignal, alone: boolean): Promise<void>; leave(alone: boolean): void } | null = null;
  /** the build's turn: waited for, then held from the request's sending to its answer; given back when the build is given up */
  private buildTurn: { gate: NonNullable<EarthScenery["buildGate"]>; held: boolean; done: boolean; abort: AbortController } | null = null;
  private send(id: number, msg: SceneryRequest) {
    const gate = this.buildGate;
    if (!gate) return this.worker!.postMessage(msg);
    const turn = { gate, held: false, done: false, abort: new AbortController() };
    this.buildTurn = turn;
    gate.enter(-1, turn.abort.signal, true).then(
      () => {
        // (given up, or another asked, while it waited: the turn given back at once)
        if (turn.done || this.buildTurn !== turn || this.disposed || id !== this.id || !this.worker) {
          turn.done = true;
          if (this.buildTurn === turn) this.buildTurn = null;
          return gate.leave(true);
        }
        turn.held = true;
        this.worker.postMessage(msg);
      },
      () => {},
    );
  }
  /** the build's turn given back (its answer in, given up, the worker ended); a turn still waited for, its wait ended */
  private releaseBuild() {
    const turn = this.buildTurn;
    if (!turn || turn.done) return;
    turn.done = true;
    this.buildTurn = null;
    if (turn.held) turn.gate.leave(true);
    else turn.abort.abort();
  }
  /** PLAN-J8 J8-8b lot (2): the forest assembled from its prepared cells where they are (renderer.forestCellsOn); changed, the scene made
   *  again */
  forestPrepared = false;
  private forestPreparedApplied = false;
  /** PLAN-J8 VB4: the parked cars on the street cells' places (renderer.parkedCarsOn); changed, the scene made again */
  parkedCars = false;
  /** PLAN-CLOTURES-PISCINES-AAA CP3: the walls, fences, hedges and pools (renderer.barriersOn, a lever — the A/B's); changed, the scene
   *  made again */
  barriers = true;
  private barriersApplied = true;
  /** CP6: the cadastre's plausible barriers over France (renderer.barriersPlausibleOn, a lever); changed, the scene asked again */
  barriersPlausible = true;
  private barriersPlausibleApplied = true;
  /** (3 Dec 2026) the famous bridges a survey publishes drawn from its mesh (notable-mesh.ts — renderer.surveyedBridgesOn); off,
   *  their parametric parts; changed, the scene made again */
  surveyedBridges = true;
  private parkedCarsApplied = false;
  /** PLAN-J8 VB7: the junctions' furniture (renderer.furnitureOn); changed, the scene made again */
  furniture = false;
  private furnitureApplied = false;
  /** PLAN-J8 J8-RP RP2: the roads from the street cells (renderer.cellRoadsOn); changed, the scene made again */
  cellRoads = false;
  /** (review A3, 24 Nov 2026) the street cells the drawn scene wanted and lacked; the revision in its key — bumped when the pool has
   *  handed some of them (all, or the first 4 s ago), at most every STREET_REBUILD_MS: the scene made again with the cells' roads and
   *  bridges (it built OpenMapTiles' there, and kept them while the cells came — the cause of e633d82b's missing near bridges) */
  private streetMissing = new Set<string>();
  /** (RV8, a measure's reading) how many street cells the drawn scene lacked as it was drawn (studio-rv8's scene samples) */
  streetMissingDrawn = 0;
  /** the street cells a revision was asked for already (streetCellArrived) */
  private streetAsked = new Set<string>();
  // An arrival during assembly can be newer than the worker's snapshot. Only
  // consume it when it actually triggers a revision, never on notification.
  private streetPending = new Set<string>();
  private streetArrivedAt = 0;
  private streetRevision = 0;
  private streetRebuiltAt = -Infinity;
  /** whether the streets' pool has handed a cell already (renderer: CellPool.has) */
  streetHas: ((x: number, y: number) => boolean) | null = null;
  /** (lightSceneryOnce — renderer.ts from settings) a full scene asked only once the street cells about its centre are in */
  streetsFirst = false;
  /** (lightSceneryWorker — renderer.ts from settings) the scene's worker ended once each scene is handed, made again for the next */
  endWorker = false;
  /** the workers ended so (lightSceneryWorker) */
  workersEnded = 0;
  /** (lightSceneryOnce) whether a street cell is still to come from the streets' pool (renderer: CellPool.coming, every cell while
   *  the pool has been asked for none); null: the pool not made yet */
  streetComing: ((x: number, y: number) => boolean) | null = null;
  /** (lightSceneryOnce) the street cells the next full scene waits for (0: none, or not held) */
  streetsFirstWaiting = 0;
  /** (lightSceneryOnce) a full scene held for its street cells, since `holdSince` [ms] — until a scene is asked */
  private holding = false;
  private holdSince = 0;
  /** (PLAN-RENDU-VIDEO-AAA RV8) the clock the streets' rebuilds keep their rhythm by [ms]: the wall's (performance.now) as the game
   *  plays; a film's (frameclock.ts frameNow — one step a frame) while one is captured — renderer.ts sets it. On the wall, a film's
   *  frame of 20–30 s made each frame a street revision, so a new full scene (~30 s with Luxembourg-ville's forests), its frames held
   *  to the 30 s cap one after the other (studio-rv8, 4 Dec 2026): 20 s of the film's time now, as a player flying it sees */
  private rhythm: () => number = () => performance.now();
  private rhythmFilm = false;
  /** a measure's lever (studio-rv8 `RV8_RHYTHM=wall`): false keeps the wall's clock during a film too — the old path, the witness */
  filmRhythm = true;
  /** (PLAN-RENDU-VIDEO-AAA RV8, 5 Dec 2026) where a film wants its scene centred [° WGS84 latitude, longitude] — its route's stretch
   *  (studio.ts, route.ts sceneFoci) —, the craft's lead and the centre's hold set aside; null: the game's own (set back after a film) */
  focus: [number, number] | null = null;
  /** (RV8, 5 Dec 2026) no scene asked — one under way given up — while a film's route prepares the cells about its first centre
   *  (studio.ts, readiness.ts prepareRoute `near`): made without them, the first full scene was made again once they came */
  paused = false;
  setRhythm(film: boolean, clock: () => number) {
    film &&= this.filmRhythm;
    if (film === this.rhythmFilm) return;
    this.rhythmFilm = film;
    this.rhythm = film ? clock : () => performance.now();
    // (the two clocks apart: the marks made on the other one let go)
    this.streetRebuiltAt = -Infinity;
    if (this.streetArrivedAt) this.streetArrivedAt = this.rhythm() || 1;
  }
  /** the streets' pool handed a cell (renderer: streetPool().listen) */
  streetCellArrived(x: number, y: number) {
    const k = `${x}/${y}`;
    if (!this.cellRoads || !this.streetMissing.delete(k)) return;
    // (once a cell: one handed and still read as lacking by the next scene — incomplete as the pool keeps it — asks no more; it
    // made a new full scene every 20 s, studio-rv8 over Luxembourg-ville 5 Dec 2026: 2 such cells, the film's first frame waited
    // three scenes for them)
    if (this.streetAsked.has(k)) return;
    this.streetPending.add(k);
    if (!this.streetArrivedAt) this.streetArrivedAt = this.rhythm() || 1;
  }
  /** The scene under way given up — the worker told, which drops it at its next step —, the worker kept: its network's answers
   *  and its buildings' plans with it for the next scene (terminated, a flight's every re-centring lost them); the next scene
   *  asked at once, not after the throttle. */
  private giveUpBuild() {
    this.worker?.postMessage({ cancel: this.id });
    this.busy = false;
    // (its turn given back now: the worker drops the scene at its next step, a short while — not waited for)
    this.releaseBuild();
    this.requested = "";
    this.id++;
    this.attempted = -Infinity;
  }

  private streetRebuildCheck() {
    if (!this.streetArrivedAt || this.busy) return;
    const now = this.rhythm();
    if ((this.streetMissing.size === 0 || now - this.streetArrivedAt > 4000) && now - this.streetRebuiltAt > STREET_REBUILD_MS) {
      if (this.streetAsked.size > 4096) this.streetAsked.clear();
      for (const key of this.streetPending) this.streetAsked.add(key);
      this.streetPending.clear();
      this.streetRevision++;
      this.streetRebuiltAt = now;
      this.streetArrivedAt = 0;
    }
  }
  private cellRoadsApplied = false;
  /** a building's leaf in the drawn scene (−1: none) — the envelope bench's material (PLAN-J8 J8-0 (c)) */
  buildingLeaf = -1;
  /** (PLAN-GIS-VIEWER-AAA G5) the uploaded scene's geometries' first vec4 (its header's second float): a pixel's leaf is counted from it */
  geomOffset = 0;
  /** the drawn scene's trees as the page holds them, and where the buffer has them (tree-feet.ts); null: none */
  get trees(): TreeScene | null {
    const c = this.contact;
    if (!this.forestAt || !this.allocated || !c?.forest) return null;
    return { buffer: this.buffer, at: this.forestAt, forest: c.forest, frame: c.frame };
  }
  get forestCells() {
    return this.data?.forestCells ?? 0;
  }
  /** the tracer's params (P.scenery), one array written again each frame (none allocated per frame) */
  private paramsOut = new Float32Array(SCENERY_VEC4S * 4);
  params() {
    const o = this.paramsOut;
    const r = this.data;
    if (!r || !this.camera || this.mode === "off") return o.fill(0);
    const frame = sceneryFrame(r.lat, r.lon);
    const c = this.camera;
    const dx = c[0] * WGS84_A - frame.origin[0]!,
      dy = c[1] * WGS84_A - frame.origin[1]!,
      dz = c[2] * WGS84_A - frame.origin[2]!;
    const b = r.bounds!;
    const axes = [frame.east, frame.north, frame.up];
    for (let i = 0; i < 3; i++) {
      const v = axes[i]!;
      o[4 * i] = v[0];
      o[4 * i + 1] = v[1];
      o[4 * i + 2] = v[2];
      o[12 + i] = v[0] * dx + v[1] * dy + v[2] * dz;
    }
    o[3] = this.terrain ? 1 : 0;
    o[7] = (this.mode === "high" ? 3500 : 2500) * this.reach;
    o[11] = 1;
    o[15] = Math.min(1, (performance.now() - this.started) / 600);
    o[16] = b[0] * D;
    o[17] = b[3] * D;
    o[18] = 1 / ((b[2] - b[0]) * D);
    o[19] = 1 / ((b[3] - b[1]) * D);
    o[20] = this.mode === "high" ? 1 : 0;
    o[21] = this.satellite ? 1 : 0;
    o[22] = r.rgbPixels ? 1 : 0;
    o[23] = this.shadows ? 1 : 0;
    // (Q7 L8: the detail scans' world origin — the frame's centre's, modulo their period — and on)
    const dO = detailOrigin(r.lat, r.lon);
    o[24] = dO[0];
    o[25] = dO[1];
    o[26] = this.detailOn ? 1 : 0;
    o[27] = this.impostorsOn ? (this.nearGeometryOn ? 2 : 1) : 0;
    // (V2e — F1: the wind the near trees sway in — towards on the frame's axes, strength, the clock; renderer.ts sets it)
    o[28] = this.sway[0];
    o[29] = this.sway[1];
    o[30] = this.sway[2];
    o[31] = this.sway[3];
    return o;
  }
  /** (Q7 L8) the ground's detail scans drawn (settings.earthDetail, their texture in) */
  detailOn = false;
  /** (PLAN-VEGETATION-V2 V2c) the far trees read from their impostors (baked, renderer.treeImpostorsOn): P.scenery[6].w */
  impostorsOn = false;
  /** (J9-4) near trees drawn as 3D geometry: P.scenery[6].w = 2 bridges impostors right to the near geometry reach */
  nearGeometryOn = false;
  /** (V2e — F1) the wind the near trees sway in: towards east, north (unit), strength (0 calm … 2), the game's clock [s] */
  sway: [number, number, number, number] = [0, 0, 0, 0];
  /** the scene's buildings Overture Maps' (B7: credited while drawn) */
  get overtureBuildings() {
    return this.data?.overtureBuildings ?? 0;
  }
  /** the scene's centre [°] (null: none yet) */
  get place(): { lat: number; lon: number } | null {
    return this.data ? { lat: this.data.lat, lon: this.data.lon } : null;
  }
  /** (Q8 D1) the wind turbines drawn — Overture's too (its credit shown) */
  get turbines() {
    return (this.data?.turbines ?? 0) + (this.data?.pylons ?? 0);
  }
  /** (PLAN-CLOTURES-PISCINES-AAA) Overture's walls, fences, hedges and pools drawn — its credit's — and the cadastre's plausible ones */
  get overtureDetails() {
    return (this.data?.barriers ?? 0) - (this.data?.plausibleBarriers ?? 0) + (this.data?.pools ?? 0);
  }
  get plausibleBarriers() {
    return this.data?.plausibleBarriers ?? 0;
  }
  get active() {
    return !!this.data && this.mode !== "off";
  }
  get pending() {
    return this.busy || this.wanted || (!!this.data && performance.now() - this.started < 600);
  }
  /** Why the scene is pending — a data wait's diagnosis (flightReady; PLAN-VIDEOS-PROMO PV4: a film near a carrier waited 60 s on
   *  « near scene refreshing » with nothing more said): the worker at work (its step, the scene's kind), a new scene wanted (the
   *  drawn one's kind, the next's, since when asked or its error), drawn under 600 ms ago. "" when not pending. */
  pendingWhy(): string {
    const kind = (k: string) => (k.endsWith(":q") ? "quick" : "full");
    const P = this.progress;
    if (this.busy)
      return `building a ${kind(this.requested)} scene (${P?.step ?? "?"}${P?.of ? ` ${P.done ?? 0}/${P.of}` : ""}, ${((performance.now() - this.attempted) / 1000).toFixed(1)} s)`;
    if (this.wanted && this.streetsFirstWaiting > 0)
      return `the full scene waits for ${this.streetsFirstWaiting} street cell(s) (lightSceneryOnce, ${((performance.now() - this.holdSince) / 1000).toFixed(0)} s)`;
    if (this.wanted)
      return `a new scene wanted (${this.applied ? `${kind(this.applied)} drawn` : "none drawn"}, next ${this.fastFlight() ? "quick" : "full"}, ${this.lastError ? `error: ${this.lastError}` : `last asked ${((performance.now() - this.attempted) / 1000).toFixed(1)} s ago`})`;
    return this.pending ? "just drawn" : "";
  }
  /** (T8m) how long a scene takes to be ready here [s]: the last one's preparation in the worker, a third more for the
   *  request's throttle and the upload (35 s before any) — where a scene asked now is to be centred along the track */
  buildS() {
    const ms = this.fastFlight() ? this.lastMs.quick : this.lastMs.full || this.data?.workerMs;
    return ms ? (ms / 1000) * 1.35 + 3 : this.fastFlight() ? 15 : 35;
  }
  private fullSceneCoversEye() {
    const box = this.drawnBox();
    const geo = this.cameraGeo;
    if (!box || !geo || this.applied.endsWith(":q")) return false;
    const north = (box.lat - geo.lat / D) * 111320;
    const east = wrapLon(box.lon - geo.lon / D) * 111320 * Math.cos(box.lat * D);
    // The outer margin serves source reads. The content itself reaches to the nominal half-side.
    return Math.max(Math.abs(north), Math.abs(east)) <= box.half - 650;
  }
  /** (T8m) outside full coverage and too fast for a full scene: the craft would cross half its radius while one is made */
  fastFlight() {
    const full = this.lastMs.full ? (this.lastMs.full / 1000) * 1.35 + 3 : 35;
    return this.speed > 120 && this.speed * full > 0.5 * sceneryBox(0, 0, this.mode, this.reach).radius && !this.fullSceneCoversEye();
  }
  /** (T8m) the box's radius the next scene will have [m] (a quick one's share in a fast flight) */
  /**
   * The drawn scene's square — its centre [°], its half-side [m]: its box's radius (a quick one's QUICK_SHARE of it) and the bounds'
   * margin (scenery-sources.ts sceneryBox) — where its buildings and trees stand; null: none drawn. PLAN-J8 J8-1: the far levels'
   * overground (earth-tiles.ts setOverMask) left out there.
   */
  drawnBox(): { lat: number; lon: number; half: number } | null {
    const d = this.data;
    if (!d || d.lat === null || d.lat === undefined || d.lon === null || d.lon === undefined) return null;
    const r = sceneryBox(0, 0, this.mode, this.reach).radius * (this.applied.endsWith(":q") ? QUICK_SHARE : 1);
    return { lat: d.lat, lon: d.lon, half: r + 650 };
  }
  nextRadius() {
    return sceneryBox(0, 0, this.mode, this.reach).radius * (this.fastFlight() ? QUICK_SHARE : 1);
  }
  stats() {
    const d = this.data;
    return {
      mode: this.mode,
      contactBytes: this.contact?.bytes ?? 0,
      supported: this.supported,
      status: d
        ? this.pending
          ? "refreshing"
          : this.lastError
            ? "degraded"
            : "ready"
        : this.busy
          ? "loading"
          : this.lastError
            ? "degraded"
            : this.reason,
      pending: this.pending,
      progress: this.progress,
      /** (T8m) the scene drawn is a quick first one — its box QUICK_SHARE of the reach's, its budgets as much squared —, the full
       *  one to follow: a test counting the buildings waits for `!quick` */
      quick: this.applied.endsWith(":q"),
      budgetLimited: d?.budgetLimited ?? false,
      lat: d?.lat ?? null,
      lon: d?.lon ?? null,
      trees: d?.trees ?? 0,
      /** of them, placed and sized by the IGN's canopy over France (I4), and the survey's requests */
      surveyedTrees: d?.surveyedTrees ?? 0,
      surveyRequests: d?.surveyRequests ?? 0,
      surveyError: d?.surveyError ?? null,
      /** the buildings the cap left out, the farthest kept one's distance from the centre [m]; the survey's tree candidates
       *  their footprints refused, and that grid's time [ms] */
      cutBuildings: d?.cutBuildings ?? 0,
      /** (PLAN-J8 J8-8 lot 4) the BD TOPO's buildings left to their mesh cells */
      meshLeft: d?.meshLeft ?? 0,
      /** (G4-3D) the street lamps and the wind turbines left out under the GIS objects */
      lampsMasked: d?.lampsMasked ?? 0,
      turbinesMasked: d?.turbinesMasked ?? 0,
      treesMasked: d?.treesMasked ?? 0,
      /** (PLAN-J8 J8-8b lot 2) the forest's prepared cells read, missing, the cases they covered (null: not asked) */
      forestPrepared: d?.forestPrepared ?? null,
      /** (PLAN-J8 VB4) the parked cars drawn */
      parkedCars: d?.parkedCars ?? 0,
      runwayCarsRejected: d?.runwayCarsRejected ?? 0,
      /** (PLAN-J8 VB7) the pieces of furniture drawn */
      furniture: d?.furniture ?? 0,
      /** (PLAN-J8 J8-RP RP2) the road segments from the street cells, their cells */
      cellRoads: d?.cellRoads ?? 0,
      /** (25 Nov 2026) the kerbed cell roads widened to their façades (pavement-reach.ts) */
      pavementsWidened: d?.pavementsWidened ?? 0,
      cellRoadCells: d?.cellRoadCells ?? 0,
      /** (PLAN-J8 J8-RP RP4) the bridges from the street cells */
      cellBridges: d?.cellBridges ?? 0,
      /** (25 Nov 2026) the decks considered, left out past their share of the scene's bytes, their bytes and share; those on a
       *  surveyed profile (street cells' format 6) */
      bridgeCandidates: d?.bridgeCandidates ?? 0,
      bridgesDropped: d?.bridgesDropped ?? 0,
      bridgeBytes: d?.bridgeBytes ?? 0,
      bridgeShare: d?.bridgeShare ?? 0,
      measuredBridges: d?.measuredBridges ?? 0,
      /** (PLAN-PONT-ROUTES-AAA B3) the catalogue's notable bridges built (bridge-catalogue.ts) */
      notableBridges: d?.notableBridges ?? 0,
      /** (3 Dec 2026) of them, those drawn from a survey's mesh (notable-mesh.ts), their pieces and triangles kept */
      surveyedBridges: d?.surveyedBridges ?? 0,
      surveyedPieces: d?.surveyedPieces ?? 0,
      surveyedTriangles: d?.surveyedTriangles ?? 0,
      /** (3 Dec 2026) the data's bridges (decks, areas) left out along a famous bridge built (bridge-catalogue.ts doublesNotable) */
      notableDoubles: d?.notableDoubles ?? 0,
      /** (19 Dec 2026) the data decks' ends joined to a famous bridge's end, the roads carried on at its height from one */
      notableJoins: d?.notableJoins ?? 0,
      notableLinks: d?.notableLinks ?? 0,
      /** (20 Dec 2026) the surveyed pieces' contact boxes lowered under a deck built after them */
      surveyedLowered: d?.surveyedLowered ?? 0,

      /** (20 Dec 2026) the decks' ends set on the ground drawn (the IGN's z 17), and the tiles asked for them */
      fineEnds: d?.fineEnds ?? 0,
      fineTiles: d?.fineTiles ?? 0,
      /** (20 Dec 2026) the data decks' closed ends carried on to their bank */
      abutMoved: d?.abutMoved ?? 0,
      /** (19 Dec 2026) OpenMapTiles' footways on a bridge left out inside a road's twin decks (their sidewalk) */
      twinSidewalks: d?.twinSidewalks ?? 0,
      /** (19 Dec 2026) the decks on their twin carriageway's profile where they overlap */
      twinFollowed: d?.twinFollowed ?? 0,
      /** (review A3) the street cells the drawn scene wanted and lacked, still awaited; the scene's street revision (bumped as they come) */
      streetMissing: this.streetMissing.size,
      streetRevision: this.streetRevision,
      /** (lightSceneryOnce) the street cells the next full scene waits for */
      streetsFirstWaiting: this.streetsFirstWaiting,
      /** (lightSceneryWorker) the scene's workers ended once their scene was handed */
      workersEnded: this.workersEnded,
      /** (PLAN-J8 J8-RP RP9) the catenary masts */
      catenaryMasts: d?.catenaryMasts ?? 0,
      keptReachM: d?.keptReachM ?? 0,
      /** the corridor the cap kept the buildings along, its half-length [m] (0: the centre's disc — a craft at rest, or off) */
      corridorM: d?.corridorM ?? 0,
      /** (PLAN-J8 J8-5) its end at the eye from the centre [m east, m north] (null: the centre's disc) — the far layer's mask */
      corridorA: d?.corridorA ?? null,
      clearedTrees: d?.clearedTrees ?? 0,
      cutHousesMs: d?.cutHousesMs ?? 0,
      /** of the buildings, the IGN's BD TOPO's (I5), and its tiles */
      bdtopoBuildings: d?.bdtopoBuildings ?? 0,
      bdtopoTiles: d?.bdtopoTiles ?? 0,
      /** (3 Dec 2026) of its tiles, those left unasked: all under the sea */
      bdtopoSea: d?.bdtopoSea ?? 0,
      /** of the buildings, Overture Maps' (B7), and its tiles */
      overtureBuildings: d?.overtureBuildings ?? 0,
      overtureTiles: d?.overtureTiles ?? 0,
      /** (Q8 D1) the wind turbines drawn */
      turbines: d?.turbines ?? 0,
      /** (PLAN-CLOTURES-PISCINES-AAA CP1) the walls, fences and hedges drawn (their lines), the swimming pools, their triangles, and
       *  the reach round the scene's centre they are drawn within [m] */
      barriers: d?.barriers ?? 0,
      pools: d?.pools ?? 0,
      detailTriangles: d?.detailTriangles ?? 0,
      barrierReachM: d?.barrierReachM ?? 0,
      /** (CP5) the gates cut in their lines; the barriers' solid pieces (the walker's and the drone's) */
      gates: d?.gates ?? 0,
      barrierSolids: (d?.barrierSolids?.length ?? 0) / 7,
      /** (CP6) of the barriers, those made plausible from the cadastre's plots; its tiles read */
      plausibleBarriers: d?.plausibleBarriers ?? 0,
      cadastreTiles: d?.cadastreTiles ?? 0,
      /** (Q8 D1) the high-voltage pylons drawn */
      pylons: d?.pylons ?? 0,
      /** (Q8 D1) the spans of conductors drawn */
      cables: d?.cables ?? 0,
      /** (Q8 D1) the cars on the main roads */
      cars: d?.cars ?? 0,
      /** (Q8 D1) the main roads' lines the traffic read, their pieces */
      trafficRoads: d?.trafficRoads ?? 0,
      roadPieces: d?.roadPieces ?? 0,
      /** (Q8 L10) the streets' lamps drawn */
      lamps: d?.lamps ?? 0,
      /** (PLAN-J8 J8-L) the reach round the scene's centre it keeps its own lamps, its cars within [m] (shorter where their caps cut;
       *  0: none) — street-far.ts leaves its own out within it */
      lampReachM: d?.lampReachM ?? 0,
      trafficReachM: d?.trafficReachM ?? 0,
      /** (Q8 D1) the vineyards' and orchards' polygons drawn as rows */
      rowCrops: d?.rowCrops ?? 0,
      /** the procedural forest's grid: its cells (one tree at most each), a cell's side [m] */
      forestCells: d?.forestCells ?? 0,
      forestCellM: d?.forestCellM ?? 0,
      buildings: d?.buildings ?? 0,
      footprintEdges: d?.vertices ?? 0,
      /** the roofs by shape (roofs.ts), the buildings with triangles for the raster and their bytes */
      roofShapes: d?.roofShapes ?? {},
      meshedBuildings: d?.meshedBuildings ?? 0,
      lidarRoofs: d?.lidarRoofs ?? 0,
      stacks: d?.stacks ?? 0,
      meshBytes: d?.meshBytes ?? 0,
      bytes: d?.bytes ?? null,
      roads: d?.roads ?? 0,
      railways: d?.railways ?? 0,
      waterways: d?.waterways ?? 0,
      waterPolygons: d?.waterPolygons ?? 0,
      pavedPolygons: d?.pavedPolygons ?? 0,
      bridges: d?.bridges ?? 0,
      bridgePiers: d?.bridgePiers ?? 0,
      osmLayers: d?.osmLayers ?? {},
      shadows: this.shadows,
      shadowReceiverRangeM: this.mode === "high" ? 2000 : 1200,
      shadowRayRangeM: this.mode === "high" ? 900 : 500,
      gpuBytes: this.bufferBytes,
      reach: this.reach,
      retiringGpuBytes: this.retiredBytes,
      coverPixels: d?.coverPixels ?? 0,
      rgbPixels: d?.rgbPixels ?? 0,
      workerMs: d?.workerMs ?? 0,
      phases: d?.phases ?? null,
      fetchCache: d?.fetchCache ?? null,
      tileNetworkBytes: d?.networkBytes ?? 0,
      /** the scene's responses from an offline zone, and from elsewhere (I8a) */
      zoneResponses: d?.zoneResponses ?? 0,
      otherResponses: d?.otherResponses ?? 0,
      uploadCpuMs: Math.round(this.uploaded * 100) / 100,
      lastError: this.lastError,
      coverage:
        "WorldCover 2021 land; OSM buildings, roads, railways, water and estimated bridges through OpenMapTiles; |latitude| ≤ 84°; coverage varies with source data",
      credit:
        "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021), CC BY 4.0; © OpenMapTiles, Data from OpenStreetMap (ODbL), served by OpenFreeMap",
      sources: [
        "https://esa-worldcover.org/en/data-access",
        "https://docs.terrascope.be/Developers/WebServices/OGC/MapProxy.html",
        "https://openfreemap.org",
        "https://www.openstreetmap.org/copyright",
      ],
    };
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.worker?.terminate();
    this.worker = null;
    this.releaseBuild();
    this.id++;
    this.buffer.destroy();
    this.data = null;
    this.busy = false;
  }
}

/** The geoid round a scenery's centre [°] as a plane (SceneryRequest.geoid): N and its slopes per degree. */
export function geoidPlane(lat: number, lon: number): [number, number, number] {
  const n = (a: number, b: number) => geoidN(a * D, b * D);
  const e = 0.05;
  return [n(lat, lon), (n(lat + e, lon) - n(lat - e, lon)) / (2 * e), (n(lat, lon + e) - n(lat, lon - e)) / (2 * e)];
}
