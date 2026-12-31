// PLAN-REGLAGES-MACHINES B1 — the world of the reachable kernel keys' explorer (tests/verify/keys-explore.test.ts) and of the generated
// list the first launch's calibration reads (src/load/reachable-keys.ts, `bun scripts/reachable-keys.ts --write|--check`).
//
// The tracer's key is composed each frame by composeKernelKey (src/system/kernel-key.ts) from named inputs the renderer's writeParams
// works out from the scene. A renderer cannot run under Bun: this world holds what those inputs are read from — the game's settings
// as the scenes and the player set them, where the camera is (the body near it and how high), the walker, the ground's data arrived —
// and works the inputs out with the game's own functions: the renderer's featuresOf (its prototype's, the real method), sceneBodies
// and nearKindOf (the bodies a scene draws, the near body's kind), bodyHasAir and reliefMax (the body raster's choice), rasterCeiling
// (D16's band), weatherAt and weatherGpu (the weather the tracer reads), presets, defaultSettings and settingKeys (a scene as
// applyPreset sets it), composeKernelKey. Its rules are writeParams's conditions, each written once below beside what it mirrors: the
// runtime check stays B1's (renderer.keyMismatches, the census), and the keys a real walk reached are checked to be in this world's.
//
// The explored state is the scene's settings (as the key reads them), the place, the latitude, the walker, the satellite ground's zone
// and region, the data arrived. The view's free conditions — the weather and the auroras' activity (settings the player changes
// anywhere, any time), the night, an eclipse (the clock), a runway near (the Earth's low flight) — are enumerated at each state
// rather than explored as states: every combination is reachable wherever its condition can hold, the keys the same, the states 64
// times fewer.
//
// The decisions it applies: the near Earth drawn by the raster at the surface (Sam, 15 Dec 2026 — the traced surface, the setting
// `earthPipeline: "trace"`, out of the journeys: its removal is a lot of its own), the orbit traced (D16 — the raster left at 102 km,
// taken back under 98 km). Out of it, said: the Lab's levers (the cost view, the tune — K20, K21), the refining kernel of a still
// view (K22: the calibration compiles the realtime one), the probes' keys (env), the renderer's measuring levers (nearKinds,
// stableProfiles, rasterHold… at their defaults), the scenery or the satellite ground switched off (their keys are those
// before the data arrives, already reached), the Earth's relief switched off.

import surfaceManifest from "../../assets/earth-surface/manifest.json";
import type { ReachableKey } from "../../src/load/reachable";
import { Renderer } from "../../src/renderer";
import { defaultSettings, EARTH_WORLD_SCENE, isGameWorld, type Preset, presets, type Settings, settingKeys } from "../../src/settings";
import { reliefMax } from "../../src/system/body-raster";
import { GARGANTUA_SYSTEM } from "../../src/system/bodies";
import { composeKernelKey, type KeyInputs } from "../../src/system/kernel-key";
import { BODY_STAR, bodyHasAir, type GpuBody, nearKindOf, sceneBodies } from "../../src/system/scene-bodies";
import { daysOf } from "../../src/system/solar";
import { rasterCeiling } from "../../src/system/terrain-cache-layout";
import { type TracerEntry, tracerConstants } from "../../src/system/tracer-kernels";
import { WEATHER_PRESETS, type WeatherPreset, weatherAt, weatherGpu } from "../../src/weather";
import { type ExploreAction, type ExploreReport, explore } from "./explorer";

/** the settings the renderer's featuresOf reads (LOAD-6's « recompile » label: the test checks they are its reads) */
export const BH_KEYS = ["band", "polarization", "jet", "hotSpot", "hotFlow", "wormhole", "diskThickness"] as const;
export type BhSettings = Pick<Settings, (typeof BH_KEYS)[number]>;

/** the renderer's own featuresOf (a method of its prototype, reading the settings only) */
const featuresOfReal = (Renderer.prototype as unknown as { featuresOf(s: BhSettings): number }).featuresOf;
export const featuresOf = (s: BhSettings): number => featuresOfReal.call(null, s);

/** where the camera is over the near body: the Earth's bands at the heights its inputs change (the scenery under 12 km, the satellite
 *  ground under 20 — 30 once its region is in —, the weather under 30, the raster under 98, the runways within 150 km), another
 *  world's (its ground under half a radius: the body raster's), or off any body */
export type Band = "low" | "b12" | "b20" | "b30" | "edge" | "orbit" | "surface";
/** a height in each band [m] (the Earth's) */
const BAND_M: Record<Band, number> = { low: 1_000, b12: 15_000, b20: 25_000, b30: 60_000, edge: 120_000, orbit: 400_000, surface: 0 };
export const EARTH_BANDS: readonly Band[] = ["low", "b12", "b20", "b30", "edge", "orbit"];
export const bandHeightM = (b: Band) => BAND_M[b];
/** the latitudes that matter: the raster's limit (70°, TERRAIN_CACHE_MAX_LAT), the scenery's (84°) */
export type Lat = "mid" | "high" | "pole";
const LAT_DEG: Record<Lat, number> = { mid: 45, high: 75, pole: 87 };
const latOf = (deg: number): Lat => (Math.abs(deg) <= 70 ? "mid" : Math.abs(deg) <= 84 ? "high" : "pole");
/** the latitudes of the satellite ground's pilot regions (its manifest: earth-surface.ts surfaceRegion) */
const ZONE_LATS: ReadonlySet<Lat> = new Set(surfaceManifest.regions.flatMap((r) => [latOf(r.north), latOf(r.north - r.rows * r.step)]));

/** the scene's settings the key's inputs read (a projection of the game's Settings: the rest changes no bit), the same object for
 *  every scene that reads the same (`classOf`) */
export interface SceneClass {
  /** what tells it from another: its settings below, its bodies, the hole's metrics at each */
  sig: string;
  /** the first preset that gave it ("" the first launch's defaults) */
  scene: string;
  bh: BhSettings;
  renderMode: Settings["renderMode"];
  earthSurface: Settings["earthSurface"];
  earthScenery: Settings["earthScenery"];
  earthTerrain: boolean;
  earthPipeline: Settings["earthPipeline"];
  /** the bodies it draws (sceneBodies), by id */
  bodies: Map<string, GpuBody>;
  /** the hole's metrics in the kernel with each body near ("" none) */
  metrics: Map<string, boolean>;
  /** the scene's weather and auroras' activity (the view's conditions start there) */
  weather: WeatherPreset;
  aurora: number;
  /** the game's world (settings.ts isGameWorld): a craft placed from the title stays in it */
  gameWorld: boolean;
}

/** the view's free conditions (enumerated at each state) */
export interface View {
  weather: WeatherPreset;
  aurora: number;
  night: boolean;
  eclipse: boolean;
  runway: boolean;
}

export interface KeyWorld {
  c: SceneClass;
  /** the body near the camera (an id of the scene's bodies); null: none within its range */
  near: string | null;
  band: Band;
  lat: Lat;
  walking: boolean;
  /** inside one of the satellite ground's pilot regions */
  zone: boolean;
  /** the satellite ground's region in (it stays up to 30 km once in) */
  region: boolean;
  /** the ground's data arrived since the camera came there (the scenery, the satellite pages: their kernels' bits once in) */
  loaded: boolean;
  /** the device takes the raster's hint texture (renderer.rasterHint: maxSampledTexturesPerShaderStage) */
  hint: boolean;
  /** the actions taken (not part of the state) */
  path: string[];
}

// ———————————————————————————————— the scenes, as applyPreset sets them (main.ts)

const T0 = 109.6;
const KEEP = new Set<string>(settingKeys("pref", "carried"));
const DEFAULTS = defaultSettings();
const DEF = new Map(GARGANTUA_SYSTEM.bodies.map((b) => [b.id, b]));
const universeOf = (id: string) => DEF.get(id)?.universe ?? "gargantua";

/** the hole's metrics traced (writeParams: not the Earth-only tracer, which is when the camera is in our universe beyond the mouth's
 *  Dneg region — 100 ρ — and that region under a pixel); off any body: by the hole or the mouth */
function holeMetricsAt(s: Settings, nb: GpuBody | undefined): boolean {
  if (!s.wormhole || !nb || universeOf(nb.id) !== "ours") return true;
  const dMouth = Math.hypot(...nb.pos);
  const pixelAngle = (2 * Math.tan((s.fov * Math.PI) / 360)) / 1080;
  const reach = 100 * s.whRho;
  return !(dMouth > reach && reach / dMouth < pixelAngle);
}

const classes = new Map<string, SceneClass>();
/** the class of these settings at this scene time (the bodies where they are then) */
export function classOf(scene: string, s: Settings, time: number): SceneClass {
  const list = sceneBodies(s, time);
  const bodies = new Map(list.map((b) => [b.id, b]));
  const metrics = new Map<string, boolean>([["", holeMetricsAt(s, undefined)], ...list.map((b) => [b.id, holeMetricsAt(s, b)] as const)]);
  const bh = Object.fromEntries(BH_KEYS.map((k) => [k, s[k]])) as unknown as BhSettings;
  // (Sam, 15 Dec 2026: the traced surface leaves the game — the raster near the ground, whatever an old preference said)
  const earthPipeline: Settings["earthPipeline"] = "raster";
  const sig = JSON.stringify([
    bh,
    s.renderMode,
    s.earthSurface,
    s.earthScenery,
    s.earthTerrain,
    earthPipeline,
    list.map((b) => [b.id, b.kind, b.surface]),
    [...metrics],
    s.weather,
    s.aurora,
    isGameWorld(s),
  ]);
  let c = classes.get(sig);
  if (!c) {
    c = {
      sig,
      scene,
      bh,
      renderMode: s.renderMode,
      earthSurface: s.earthSurface,
      earthScenery: s.earthScenery,
      earthTerrain: s.earthTerrain,
      earthPipeline,
      bodies,
      metrics,
      weather: s.weather,
      aurora: s.aurora,
      gameWorld: isGameWorld(s),
    };
    classes.set(sig, c);
  }
  return c;
}

const presetMemo = new Map<string, { settings: Settings; time: number }>();
/** a preset's settings as applyPreset leaves them over the first launch's (`Object.assign(settings, defaultSettings(), keep, preset)`:
 *  the « pref » and « carried » settings kept — the player's weather; the view's conditions are enumerated anyway) */
export function presetSettings(name: string): { settings: Settings; time: number } {
  let m = presetMemo.get(name);
  if (!m) {
    const { time, mission: _m, pose: _p, issDistance: _d, issOffset: _o, fall: _f, ...preset } = presets[name]! as Preset;
    const keep = Object.fromEntries([...KEEP].map((k) => [k, DEFAULTS[k as keyof Settings]]));
    m = { settings: Object.freeze({ ...DEFAULTS, ...keep, ...preset }) as Settings, time: time ?? T0 };
    presetMemo.set(name, m);
  }
  return m;
}
export const sceneClass = (name: string) => {
  const { settings, time } = presetSettings(name);
  return classOf(name, settings, time);
};
/** the class with the black hole's settings changed (the same bodies) */
export function withBh(c: SceneClass, patch: Partial<BhSettings>): SceneClass {
  const base = c.scene ? presetSettings(c.scene) : { settings: DEFAULTS, time: T0 };
  return classOf(c.scene, { ...base.settings, ...c.bh, ...patch }, base.time);
}

/** the first launch: the defaults (no autosave, no link) — the title over the black hole alone */
export const firstLaunchClass = () => classOf("", DEFAULTS, T0);

/** the game's world, as atlasReady places a craft (main.ts: EARTH_WORLD_SCENE unless the world is already the game's) */
const gameWorld = (c: SceneClass) => c.gameWorld;

/** a body a shadow can fall on or from, in view (shadowParams: our bodies' pairs) — a moon, or a world with moons */
export const shadowed = (id: string) =>
  universeOf(id) === "ours" &&
  (GARGANTUA_SYSTEM.bodies.some((b) => b.parent === id) || !["sun", null].includes(DEF.get(id)?.parent ?? null));
/** the worlds with auroras (writeParams: the Earth's — its live Kp or the setting's —, the giants', Mars's and Venus's: the setting's) */
export const AURORA_BODIES: ReadonlySet<string> = new Set(["earth", "jupiter", "saturn", "uranus", "neptune", "mars", "venus"]);
/** the body's radius [m] (its radius in the hole's units, M = 1 476.625 m per solar mass) */
const radiusM = (b: GpuBody, s: Settings) => b.radius * 1476.625 * s.massSolar;

/** where a preset's pose puts the camera (main.ts applyPreset and its poses: the body, on the ground or in orbit) */
export function placeOf(name: string): { near: string | null; band: Band } {
  const p = presets[name]! as Preset & { target?: string };
  const pose = p.pose as (Record<string, unknown> & { body?: string; altKm?: number; holeEl?: number }) | string | undefined;
  const c = sceneClass(name);
  if (pose === "earthGround") return { near: "earth", band: "low" };
  if (pose === "iss" || pose === "fleet" || pose === "fleetSpin" || pose === "earthMoon" || pose === "earth")
    return { near: "earth", band: "orbit" };
  if (pose === "saturn") return { near: "saturn", band: "orbit" };
  if (pose === undefined || pose === "enduranceHole" || typeof pose !== "object")
    return p.target === "star" && c.bodies.has("star") ? { near: "star", band: "orbit" } : { near: null, band: "orbit" };
  const body = pose.body ?? "earth";
  const nb = c.bodies.get(body);
  if (!nb) return { near: null, band: "orbit" };
  const altKm = pose.holeEl !== undefined ? undefined : pose.altKm;
  if (body === "earth") return { near: body, band: altKm === undefined ? "low" : bandOfKm(altKm) };
  return { near: body, band: altKm === undefined || altKm * 1000 < 0.5 * radiusM(nb, presetSettings(name).settings) ? "surface" : "orbit" };
}
const bandOfKm = (km: number): Band =>
  km < 12 ? "low" : km < 20 ? "b12" : km < 30 ? "b20" : km < 98 ? "b30" : km < 150 ? "edge" : "orbit";

// ———————————————————————————————— the key's inputs (renderer.ts writeParams, condition by condition)

const weatherMemo = new Map<string, boolean>();
const DAY0 = daysOf(T0);
/** the Earth's weather in the kernel there (weatherParams: under 32 km, weatherGpu's weight — none in fair weather); the weather's
 *  state at the game's start (the clock moves it: a draw's changes are the other presets' states) */
export function earthWeather(weather: WeatherPreset, lat: Lat, altM: number): boolean {
  const id = `${weather}|${lat}|${altM}`;
  let v = weatherMemo.get(id);
  if (v === undefined) {
    const altKm = altM / 1000;
    const st = weatherAt({ ...DEFAULTS, weather }, { body: "earth", lat: LAT_DEG[lat], lon: 6 }, DAY0);
    v = altKm < 32 && weatherGpu(st, 0, altKm).params[0]! > 0;
    weatherMemo.set(id, v);
  }
  return v;
}
/** Mars's dust (renderer.marsDust): none in fair weather; Mars near — the weather's dust at the place —; else the Dust preset's */
export function marsDust(weather: WeatherPreset, near: string | null): boolean {
  if (weather === "fair") return false;
  if (near === "mars") {
    const id = `mars|${weather}`;
    let v = weatherMemo.get(id);
    if (v === undefined) {
      v = weatherAt({ ...DEFAULTS, weather }, { body: "mars", lat: 0, lon: 0 }, DAY0).dust > 0;
      weatherMemo.set(id, v);
    }
    return v;
  }
  return weather === "dust";
}

/** the inputs writeParams works out for the live realtime frame of this world in this view (the renderer's levers at their defaults) */
export function keyInputsOf(w: KeyWorld, v: View): KeyInputs {
  const c = w.c;
  const nb = w.near ? c.bodies.get(w.near) : undefined;
  const earth = nb?.id === "earth";
  const altM = earth ? BAND_M[w.band] : Number.POSITIVE_INFINITY;
  const rasterWanted = c.earthPipeline === "raster";
  const plainImage = !c.bh.polarization && c.bh.band === "visible" && c.renderMode === "physical";
  const metrics = c.metrics.get(w.near ?? "") ?? true;
  // (terrainRasterEligible — the Earth's raster: its relief, a plain image, not walking — walkRasterOn false —, under 70°, under the
  // raster's ceiling — D16, 98/102 km)
  const terrainRaster =
    earth && rasterWanted && c.earthTerrain && plainImage && !w.walking && w.lat === "mid" && altM < rasterCeiling(false);
  // (bodyRasterEligible — another world's ground under half a radius: airless, or Mars, Titan, Venus; a relief to march)
  const bodyRaster =
    !!nb &&
    !earth &&
    rasterWanted &&
    nb.kind !== BODY_STAR &&
    (!bodyHasAir(nb.kind, nb.surface) || nb.id === "mars" || nb.id === "titan" || nb.id === "venus") &&
    reliefMax(nb.surface) > 0 &&
    w.band === "surface" &&
    plainImage;
  // (the hints: the device's texture, the interleaved realtime frames)
  const hinting = (terrainRaster || bodyRaster) && w.hint;
  // (rasterGround: the choice — the raster's — and not walking: the runways' code then the material's, no bit)
  const rasterGround = rasterWanted && !w.walking;
  const kp = Math.min(Math.max(v.aurora, 0), 9);
  return {
    features: featuresOf(c.bh),
    costView: 0,
    tune: 0,
    holeMetrics: metrics,
    bodies: c.bodies.size > 0,
    nearKind: nb ? nearKindOf(nb) : 4,
    runways: earth && v.runway && altM < 150_000 && !rasterGround,
    shadow: v.eclipse,
    storm: (earth && earthWeather(v.weather, w.lat, altM)) || marsDust(v.weather, w.near),
    aurora: v.night && kp > 0 && !!nb && AURORA_BODIES.has(nb.id),
    // (terrainCacheEligible: the Earth's raster with the hole's metrics out of the kernel)
    terrainCache: terrainRaster && !metrics,
    terrainRaster: hinting,
    rasterPrimary: hinting && rasterWanted,
    // (the satellite ground: its region in — a pilot zone under 20 km, kept to 30 —, its pages arrived; the scenery: under 12 km,
    // within 84°, arrived)
    surface: earth && c.earthSurface !== "off" && w.region && altM < 30_000 && w.loaded,
    scenery: earth && c.earthScenery !== "off" && altM < 12_000 && w.lat !== "pole" && w.loaded,
  };
}

/** the weather's presets, one per distinct effect on the key (the Earth's at each latitude and band, Mars's, elsewhere): the scene's
 *  own first */
export function weatherGroups(): { rep: WeatherPreset; names: WeatherPreset[] }[] {
  const groups = new Map<string, WeatherPreset[]>();
  for (const p of WEATHER_PRESETS) {
    const sig: boolean[] = [];
    for (const lat of ["mid", "high", "pole"] as Lat[]) for (const band of EARTH_BANDS) sig.push(earthWeather(p, lat, BAND_M[band]));
    sig.push(marsDust(p, null), marsDust(p, "mars"));
    const id = JSON.stringify(sig);
    groups.set(id, [...(groups.get(id) ?? []), p]);
  }
  return [...groups.values()].map((names) => ({ rep: names[0]!, names }));
}

/** the views possible at this state, the scene's own first, then by how many conditions differ from it (the likelier first) */
export function viewsOf(w: KeyWorld): { view: View; rarity: number }[] {
  const near = w.near;
  const weathers = [w.c.weather, ...weatherGroups().map((g) => g.rep)].filter((x, i, a) => a.indexOf(x) === i);
  const auroras = [...new Set([w.c.aurora, w.c.aurora > 0 ? 0 : 5])];
  const nights = near && AURORA_BODIES.has(near) ? [false, true] : [false];
  const eclipses = near && shadowed(near) ? [false, true] : [false];
  const runways = near === "earth" && w.band === "low" ? [false, true] : [false];
  const out: { view: View; rarity: number }[] = [];
  for (const weather of weathers)
    for (const aurora of auroras)
      for (const night of nights)
        for (const eclipse of eclipses)
          for (const runway of runways)
            out.push({
              view: { weather, aurora, night, eclipse, runway },
              rarity: +(weather !== w.c.weather) + +(aurora !== w.c.aurora) + +night + +eclipse + +runway,
            });
  return out.sort((a, b) => a.rarity - b.rarity);
}

// ———————————————————————————————— the player's actions

export function newWorld(hint: boolean, c: SceneClass = firstLaunchClass()): KeyWorld {
  return { c, near: null, band: "orbit", lat: "mid", walking: false, zone: false, region: false, loaded: false, hint, path: [] };
}

/** the camera moved to a new place: what belonged to the old one let go */
function moveTo(w: KeyWorld, near: string | null, band: Band) {
  w.near = near;
  w.band = band;
  w.lat = "mid";
  w.walking = w.zone = w.region = false;
  w.loaded = false;
}

/** the world flown a moment: the ground's data in (the scenery's scene, the satellite ground's region and pages) */
export function settle(w: KeyWorld) {
  if (w.near === "earth" && w.zone && w.c.earthSurface !== "off" && BAND_M[w.band] < 20_000) w.region = true;
  w.loaded = true;
}

const act = (id: string, run: (w: KeyWorld) => void): ExploreAction<KeyWorld> => ({
  id,
  run: (w) => {
    w.path.push(id);
    run(w);
  },
});

/** the scenes, one per distinct effect (the settings the key reads, the place): each group's representative the first in the game's
 *  order */
export function sceneGroups(): { rep: string; names: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const name of Object.keys(presets)) {
    const id = JSON.stringify([sceneClass(name).sig, placeOf(name)]);
    groups.set(id, [...(groups.get(id) ?? []), name]);
  }
  return [...groups.values()].map((names) => ({ rep: names[0]!, names }));
}

/** the bodies in a declared order of likelihood: the Earth, the Moon, Mars, then the system's order, the companion star */
const BODY_ORDER = [...new Set(["earth", "moon", "mars", ...GARGANTUA_SYSTEM.bodies.map((b) => b.id), "star"])];

/** the scenes' order: the Earth's, the Moon's, our worlds', Gargantua's, then the black hole's, each as the game lists them */
function sceneRank(name: string): number {
  const near = placeOf(name).near;
  return near === "earth" ? 0 : near === "moon" ? 1 : near && universeOf(near) === "ours" ? 2 : near ? 3 : 4;
}

/** the title's launches and the scenes: the starts (setting the scene's settings and its place) */
export function startActions(): ExploreAction<KeyWorld>[] {
  const toWorld = (w: KeyWorld) => {
    if (!gameWorld(w.c)) w.c = sceneClass(EARTH_WORLD_SCENE);
  };
  const title: ExploreAction<KeyWorld>[] = [
    // (By ship to Gargantua's side — out of the wormhole, Gargantua ahead, off every body: the title's own view and A3's reference
    // launch, load-walk's —, declared the likeliest by Sam's choice of 17 Dec 2026 (the first launch's calibration compiles it first;
    // the flight has its own anticipation at the title, renderer.prewarmEarthFlight). Missing from the census until then, its kernel
    // was never compiled ahead: 12.6 s of kerr-mini's cold launch under stage 0 (the wireframe; the general kernel starts only once the queue is idle), PLAN-REGLAGES-MACHINES « Fin de B »)
    act("title:gargantua", (w) => (toWorld(w), moveTo(w, null, "orbit"))),
    // (the title's flights — By plane, the jet: placeShip, a runway lined up)
    act("title:flight", (w) => (toWorld(w), moveTo(w, "earth", "low"))),
    // (a walk on the Earth — the title's stroll)
    act("title:walk", (w) => {
      toWorld(w);
      moveTo(w, "earth", "low");
      w.walking = true;
    }),
    // (By ship: the free destinations — an orbit, a landing, near Saturn — title/ship.ts DESTINATIONS, each its `via`)
    act("title:orbit-earth", (w) => (toWorld(w), moveTo(w, "earth", "orbit"))),
    act("title:land-moon", (w) => (toWorld(w), moveTo(w, "moon", "surface"))),
    act("title:orbit-moon", (w) => (toWorld(w), moveTo(w, "moon", "orbit"))),
    act("title:land-mars", (w) => (toWorld(w), moveTo(w, "mars", "surface"))),
    act("title:orbit-mars", (w) => (toWorld(w), moveTo(w, "mars", "orbit"))),
    act("title:near-saturn", (w) => (toWorld(w), moveTo(w, "saturn", "orbit"))),
  ];
  const reps = sceneGroups()
    .map((g, i) => ({ name: g.rep, i, r: sceneRank(g.rep) }))
    .sort((a, b) => a.r - b.r || a.i - b.i);
  const scenes = reps.map(({ name }) =>
    act(`scene:${name}`, (w) => {
      w.c = sceneClass(name);
      const p = placeOf(name);
      moveTo(w, p.near, p.band);
    }),
  );
  return [...title, ...scenes];
}

/**
 * The player's actions, most likely first (the order is the likelihood's, declared: the title's launches — a flight, a walk, an
 * orbit, the Moon —, the scenes — the Earth's first —, the voyages, the heights, the walker, the latitudes, the satellite ground).
 */
export function journeyActions(): ExploreAction<KeyWorld>[] {
  // (the voyages: to any body of the scene's — travelTo, a ship's voyage, the wormhole's crossing —, or off them all)
  const go = BODY_ORDER.map((id) =>
    act(`go:${id}`, (w) => {
      if (w.c.bodies.has(id) && !(w.near === id && (w.band === "orbit" || w.band === "edge"))) moveTo(w, id, "orbit");
    }),
  );
  go.push(act("go:away", (w) => void (w.near !== null && moveTo(w, null, "orbit"))));
  const step = (dir: 1 | -1) => (w: KeyWorld) => {
    if (!w.near || w.walking) return;
    if (w.near === "earth") {
      const i = EARTH_BANDS.indexOf(w.band) - dir;
      if (i < 0 || i >= EARTH_BANDS.length) return;
      w.band = EARTH_BANDS[i]!;
      w.loaded = false;
      const m = BAND_M[w.band];
      if (m >= 30_000) w.region = false;
      if (m >= 20_000 && !w.region) w.zone = false;
      if (m >= 100_000) w.lat = "mid";
      return;
    }
    const nb = w.c.bodies.get(w.near)!;
    // (down to a ground: a world with one — not a star, not a giant)
    if (dir === 1 && w.band === "orbit" && nb.kind !== BODY_STAR && reliefMax(nb.surface) > 0) (w.band = "surface"), (w.loaded = false);
    if (dir === -1 && w.band === "surface") (w.band = "orbit"), (w.loaded = false);
  };
  const earthUnder = (w: KeyWorld, m: number) => w.near === "earth" && BAND_M[w.band] < m;
  return [
    ...startActions(),
    ...go,
    act("down", step(1)),
    act("up", step(-1)),
    // (on foot — the Earth's walker: the raster stands aside, the runways' bit kept; elsewhere the body raster draws on, the key as it
    // was: not explored)
    act("walk", (w) => void (earthUnder(w, 12_000) && (w.walking = true))),
    act("board", (w) => void (w.walking = false)),
    ...(["high", "pole", "mid"] as Lat[]).map((lat) =>
      act(`lat:${lat}`, (w) => {
        if (w.lat === lat || (lat !== "mid" && !earthUnder(w, 100_000))) return;
        w.lat = lat;
        w.loaded = false;
        if (!ZONE_LATS.has(lat)) w.zone = w.region = false;
      }),
    ),
    act("zone", (w) => void (earthUnder(w, 20_000) && ZONE_LATS.has(w.lat) && !w.zone && ((w.zone = true), (w.loaded = false)))),
    act("no-zone", (w) => void (w.zone && ((w.zone = false), (w.region = false), (w.loaded = false)))),
  ];
}

/** the black hole's settings changed in play (T15: the scene panel — the band, the polarisation, the jet, the hot spot, the hot flow,
 *  the disk's thickness; the wormhole is a scene's) */
export function settingActions(): ExploreAction<KeyWorld>[] {
  const set = (id: string, patch: Partial<BhSettings>) => act(id, (w) => void (w.c = withBh(w.c, patch)));
  return [
    set("band:visible", { band: "visible" }),
    set("band:230GHz", { band: "230GHz" }),
    set("band:multi", { band: "multi" }),
    set("polarization:on", { polarization: true }),
    set("polarization:off", { polarization: false }),
    set("jet:on", { jet: true }),
    set("jet:off", { jet: false }),
    set("hotSpot:on", { hotSpot: true }),
    set("hotSpot:off", { hotSpot: false }),
    set("hotFlow:on", { hotFlow: true }),
    set("hotFlow:off", { hotFlow: false }),
    set("thickDisk:on", { diskThickness: 0.02 }),
    set("thickDisk:off", { diskThickness: 0 }),
  ];
}

/** the abstract state (the path left out; the scene by its class) */
export function stateKey(w: KeyWorld): string {
  return `${w.c.sig}|${w.near}|${w.band}|${w.lat}|${+w.walking}${+w.zone}${+w.region}${+w.loaded}${+w.hint}`;
}

// ———————————————————————————————— the kernels: two keys whose constants are the same are one compile

const ENTRIES: TracerEntry[] = [
  "main",
  "env",
  "lut",
  "aerial",
  "shadeMark",
  "shadeLite",
  "shadeLiteFinish",
  "shadeLiteBare",
  "shadeLiteUnder",
  "shadeLiteLight",
  "shadeLiteLightBare",
  "shadeWater",
  "shadeWaterOpen",
  "shadeWaterFinish",
  "shadeStars",
  "discs",
  "clouds",
  "skyFill",
];
/** a key's kernels' constants, every entry (tracerConstants with the device's hint): equal for two keys — one source, one compile */
export const kernelOf = (key: number) => JSON.stringify(ENTRIES.map((e) => tracerConstants(key, e, { rasterHint: true })));

// ———————————————————————————————— the exploration (the explorer's test and the generator share it)

/** a key the actions reached: when first (by how rare its view, then its order of discovery), by which actions and view */
export interface Reached {
  key: number;
  rarity: number;
  order: number;
  path: string[];
  view: View;
  inputs: KeyInputs;
}

export type Invariants = (w: KeyWorld, v: View, key: number, inputs: KeyInputs) => { id: string; why: string }[];

/** every view of a state: its keys noted (once a state), the invariants judged on each */
function noter(keys: Map<number, Reached>, invariants: Invariants) {
  let order = 0;
  const seen = new Map<string, { id: string; why: string }[]>();
  return (w: KeyWorld) => {
    const sk = stateKey(w);
    const had = seen.get(sk);
    if (had) return had;
    const out: { id: string; why: string }[] = [];
    for (const { view, rarity } of viewsOf(w)) {
      const inputs = keyInputsOf(w, view);
      const key = composeKernelKey(inputs);
      const e = keys.get(key);
      if (!e || rarity < e.rarity)
        keys.set(key, { key, rarity, order: e && rarity >= e.rarity ? e.order : order++, path: [...w.path], view, inputs });
      out.push(...invariants(w, view, key, inputs));
    }
    seen.set(sk, out);
    return out;
  };
}

/** the journeys explored from the first launch's title, breadth first, until no new state comes (`closed`) or `depth` */
export function exploreJourneys(hint: boolean, invariants: Invariants = () => [], depth = 24) {
  const keys = new Map<number, Reached>();
  const note = noter(keys, invariants);
  const report = explore<KeyWorld>({
    setup: () => newWorld(hint),
    actions: journeyActions(),
    key: stateKey,
    check: (w) => note(w),
    settle,
    depth,
  });
  const longest = Math.max(0, ...[...report.reached.values()].map((p) => p.length));
  return { keys, report, closed: longest < depth };
}

/** the black hole's settings changed from each start (the title's launches, the scenes), one or two of them */
export function exploreSettings(hint: boolean, invariants: Invariants = () => [], depth = 2) {
  const keys = new Map<number, Reached>();
  const note = noter(keys, invariants);
  const reports: ExploreReport[] = [];
  for (const start of [{ id: "title", run: () => {} }, ...startActions()])
    reports.push(
      explore<KeyWorld>({
        setup: () => {
          const w = newWorld(hint);
          start.run(w);
          settle(w);
          return w;
        },
        actions: settingActions(),
        key: stateKey,
        check: (w) => note(w),
        settle,
        depth,
      }),
    );
  return { keys, reports };
}

const viewWords = (v: View, base: { weather: WeatherPreset; aurora: number }) =>
  [
    v.weather !== base.weather ? `weather ${v.weather}` : "",
    v.aurora !== base.aurora ? `aurora ${v.aurora}` : "",
    v.night ? "night" : "",
    v.eclipse ? "eclipse" : "",
    v.runway ? "runway near" : "",
  ].filter(Boolean);

/**
 * The list: the journeys' keys (src/load/reachable.ts ReachableKey), each with its rank on each device — by how rare its view, then its
 * order of discovery (the actions' declared likelihood, breadth first) —, its kernel (the row of the first key with the same constants:
 * one compile), the actions that first reached it; then the keys only the black hole's settings changed in play reach (`bySettings`).
 */
export function reachableList(invariants: Invariants = () => []): {
  list: ReachableKey[];
  bySettings: number[];
  closed: boolean;
  states: number;
  violations: { id: string; why: string; path: string[] }[];
  thrown: unknown[];
} {
  const violations: { id: string; why: string; path: string[] }[] = [];
  const watch: Invariants = (w, v, k, i) => {
    const out = invariants(w, v, k, i);
    for (const x of out) violations.push({ ...x, path: [...w.path, ...viewWords(v, { weather: w.c.weather, aurora: w.c.aurora })] });
    return out;
  };
  const runs = [true, false].map((hint) => ({ hint, j: exploreJourneys(hint, watch), s: exploreSettings(hint, watch) }));
  const at = new Map<number, { hint: number; noHint: number; via: string }>();
  for (const { hint, j } of runs) {
    const mine = [...j.keys.values()].sort((a, b) => a.rarity - b.rarity || a.order - b.order || a.key - b.key);
    mine.forEach((r, rank) => {
      const e = at.get(r.key) ?? { hint: -1, noHint: -1, via: "" };
      if (hint) e.hint = rank;
      else e.noHint = rank;
      // (the path the device with the hint took, else the other's)
      e.via ||= [...r.path, ...viewWords(r.view, { weather: DEFAULTS.weather, aurora: DEFAULTS.aurora })].join(" › ") || "title";
      at.set(r.key, e);
    });
  }
  const first = (e: { hint: number; noHint: number }) => Math.min(...[e.hint, e.noHint].filter((x) => x >= 0));
  const sorted = [...at].sort((a, b) => first(a[1]) - first(b[1]) || a[1].hint - b[1].hint || a[0] - b[0]);
  const kernels = new Map<string, number>();
  const list = sorted.map(([key, e], row) => {
    const c = kernelOf(key);
    if (!kernels.has(c)) kernels.set(c, row);
    return { key, hint: e.hint, noHint: e.noHint, kernel: kernels.get(c)!, via: e.via };
  });
  const bySettings = [...new Set(runs.flatMap((r) => [...r.s.keys.keys()]))].filter((k) => !at.has(k)).sort((a, b) => a - b);
  return {
    list,
    bySettings,
    closed: runs.every((r) => r.j.closed),
    states: runs.reduce((n, r) => n + r.j.report.states, 0),
    violations,
    thrown: runs.flatMap((r) => [...r.j.report.thrown, ...r.s.reports.flatMap((x) => x.thrown)]),
  };
}

/** each start's own key (the title's launches, the scenes — `startActions`), on a device with the raster's hint and on one without:
 *  the launch's first view (the scene's weather and aurora, by day). A key keeps in the list the path that first reached it — the title's
 *  orbit of the Earth was a scene's —: a menu that compiles its launches ahead finds them here (src/load/reachable.ts keysOfVias) */
export function startKeys(): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  for (const a of startActions())
    out[a.id] = [true, false].map((hint) => {
      const w = newWorld(hint);
      a.run(w);
      settle(w);
      return composeKernelKey(keyInputsOf(w, viewsOf(w)[0]!.view));
    }) as [number, number];
  return out;
}

/** the generated module's text (before Biome's formatting) */
export function renderReachable(
  list: readonly ReachableKey[],
  bySettings: readonly number[],
  starts: Record<string, [number, number]> = {},
): string {
  const rows = list.map(
    (k) => `  { key: ${k.key}, hint: ${k.hint}, noHint: ${k.noHint}, kernel: ${k.kernel}, via: ${JSON.stringify(k.via)} },`,
  );
  const kernels = new Set(list.map((k) => k.kernel)).size;
  return `// GENERATED by \`bun scripts/reachable-keys.ts --write\` from the reachable keys' world (tests/verify/key-world.ts) — do not edit by hand.
// PLAN-REGLAGES-MACHINES B1: the tracer's kernel keys the player's journeys reach — the title's launches, the scenes, the voyages, the
// heights, the walker, the weather, the auroras, the eclipses — (${list.length} keys, ${kernels} distinct kernels), the most likely first;
// then the ${bySettings.length} more keys the black hole's settings changed in play reach (one or two changes from each start). Read by the
// first launch's calibration (B4: load/reachable.ts firstLaunchKeys). \`bun scripts/reachable-keys.ts --check\` fails when it is stale,
// and so does tests/verify/keys-explore.test.ts.

import type { ReachableKey } from "./reachable";

export const REACHABLE_KEYS: readonly ReachableKey[] = [
${rows.join("\n")}
];

export const REACHABLE_BY_SETTINGS: readonly number[] = [${bySettings.join(", ")}];

/** each start's own key — the title's launches (\`title:<…>\`), the scenes (\`scene:<name>\`) —: [with the raster's hint, without] */
export const START_KEYS: Readonly<Record<string, readonly [number, number]>> = {
${Object.entries(starts)
  .map(([id, [a, b]]) => `  ${JSON.stringify(id)}: [${a}, ${b}],`)
  .join("\n")}
};
`;
}
