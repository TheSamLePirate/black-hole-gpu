// The lighthouses about the view each frame (docs/PLAN-PHARES-AAA.md PH3): their tiles asked for about the eye
// (world/lighthouses/tiles.ts), their lamps computed (world/lighthouses/lamps.ts) and handed to the renderer
// (renderer.lighthouseLamps). Their clock: the UTC wall clock (Sam, 19 Dec 2026: the same phase for every player — two players
// of a room see the same flash), held while the game's time is stopped. And (PH4) the towers nearest the eye, made from what the
// sources say of them (world/lighthouses/tower.ts), drawn by the craft's pass as the approach lights' structures; their lamps then at
// their lanterns. By day (the Sun over LIGHT_UP_SUN_ALT at the eye) the lights are out: no lamps, no beams.

import type { CameraController } from "../controls";
import type { Settings } from "../settings";
import { geoidDeg } from "../system/geoid-grid";
import { type Lamp, type LampView, lighthouseLamps } from "../world/lighthouses/lamps";
import { type Beam, hazeSigma, lighthouseBeams } from "../world/lighthouses/beams";
import { type Glint, type GlintSea, glintSea, lighthouseGlints } from "../world/lighthouses/glints";
import { compass, type ShoreSea, shoreShare } from "../world/shore-lights/lights";
import { seaTide } from "../sea/tide";
import { type Lighthouse, lighthousesAbout } from "../world/lighthouses/tiles";
import { type TowerProfile, towerMaskRing, towerMesh, towerProfile } from "../world/lighthouses/tower";
import { heritageMesh, heritageOf, heritageProfile } from "../world/lighthouses/heritage";
import { bodyFixedOf, groundRelief, reliefKnown } from "../system/our-surface";
import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import type { ShipMeshId } from "../ship";
import type { Vec3 } from "../math/vec3";
import { earthView } from "./netcraft";
import { altitudeAt } from "../eclipse/earth-moon";
import { daysOf, utcOf } from "../system/solar";
import { weatherHere } from "../weather";
import { geographicRange } from "../world/lighthouses/range";
import type { TrafficMark } from "./traffic";

/** the lighthouses looked at within this of the eye [m] (a 32 nmi light: 59 km; its geographic range from 2 m: ~40 km) */
export const LIGHTHOUSE_REACH = 80_000;
/** the lights lit while the Sun is under this at the eye [°] (a lighthouse lights at sunset — its photocell's dusk —, out at sunrise) */
export const LIGHT_UP_SUN_ALT = 0.5;
/** the visibility taken when no weather is known [m] (a clear day's) */
export const DEFAULT_VISIBILITY = 20_000;

/** What the frame did (the debugger, `__bh.lighthouses.state()`): the lighthouses about, the lamps drawn and lit now. */
export const lighthouseStats = {
  about: 0,
  lamps: 0,
  lit: 0,
  t: 0,
  visibility: DEFAULT_VISIBILITY,
  eyeMsl: 0,
  towers: 0,
  /** (PH6) of them heritage towers */
  heritage: 0,
  /** (PH6) the outlines masking the game's buildings under the towers */
  masks: 0,
  beams: 0,
  /** the lamps reflected on the sea this frame, and the wind at 10 m that roughens it [m/s] */
  glints: 0,
  wind: 5,
  /** the Sun's height at the eye [°] (the lights lit under LIGHT_UP_SUN_ALT) */
  sunAlt: -90,
};

/** (PH5) the beams in the air this frame (lighthouseFrame's, with `lighthouseBeams` on): renderer.lighthouseBeams */
let beamsNow: Beam[] = [];
export function lighthouseBeamsNow(): Beam[] {
  return beamsNow;
}
/** (Sam, 19 Dec 2026) the lamps' glitter on the sea this frame and the sea under the eye (null: none — by day, the eye under the sea,
 *  no lamp showing): renderer.lighthouseGlints */
let glintsNow: { glints: Glint[]; sea: GlintSea } | null = null;
export function lighthouseGlintsNow(): { glints: Glint[]; sea: GlintSea } | null {
  return glintsNow;
}

/** (PH4) the towers drawn within this of the eye [m], the nearest TOWER_MAX */
export const TOWER_REACH = 6000;
export const TOWER_MAX = 3;
/** (PH6) a heritage tower drawn within this of the eye [m] (Cordouan's 68 m stand out at sea from afar) */
export const HERITAGE_REACH = 20_000;
/** a tower's mesh not drawn for this long: dropped [ms] */
const TOWER_KEEP_MS = 60_000;

interface TowerMade {
  profile: TowerProfile;
  /** the ground's height over the sea it was made on [m] (null: not known) */
  ground: number | null;
  at: number;
  seen: number;
}
const towersMade = new Map<string, TowerMade>();
/** the towers drawn last frame: their lamp's focal height and margin (the lamps placed at their lanterns) */
const towersDrawn = new Map<string, { focal: number; margin: number }>();
/** the outlines the heritage towers drawn mask the game's buildings with (main.ts adds them to the GIS objects': system/building-masks.ts).
 *  Not the generic towers': a mask changed asks the near scene again (system/scenery.ts, its key's `gm`) — a flight along a coast
 *  would ask it at each lighthouse; the ten heritage sites are fixed. */
let maskRings: [number, number][][] = [];
export function lighthouseMaskRings(): readonly [number, number][][] {
  return maskRings;
}
/** (PH6) a generic tower this near a heritage one drawn is not drawn [m] — its site is the model's (Fastnet's 1854 tower, a
 *  Wikidata record of its own, stood as a white tower beside its stump) */
export const HERITAGE_SITE = 250;

/** the lighthouses about the eye last frame */
let lastAbout: { l: Lighthouse; d: number }[] = [];
let drawnTowers = 0;

let held: number | null = null;

/** The lamps this frame — none off the Earth, with the setting off, or the title screen's. `running`: the game's time runs. */
/** the Sun's height at the eye and the weather there, read once a second (the free camera has no weather of its own: the setting's,
 *  as a craft would fly in it) */
/** the sky's state about the eye, read at most once a second: the Sun's height, the visibility [m], the wind at 10 m [m/s] (the sea's
 *  roughness under the glints) — the weather's: the place's, the craft's, the real one */
const sky = { at: -1e9, sunAlt: -90, visibility: DEFAULT_VISIBILITY, wind: 5 };

function readSky(view: CameraController, g: { lat: number; lon: number; alt: number }, s: Settings, simTime: number) {
  const wall = Date.now();
  if (wall - sky.at <= 1000 && wall >= sky.at) return;
  sky.at = wall;
  const D = Math.PI / 180;
  sky.sunAlt = altitudeAt("sun", g.lat * D, g.lon * D, Math.max(g.alt, 0), utcOf(simTime));
  const W = view.weatherNow ?? weatherHere(s, { body: "earth", lat: g.lat, lon: g.lon }, daysOf(simTime), view.weatherReal, wall / 1000);
  sky.visibility = W.visibility ?? DEFAULT_VISIBILITY;
  sky.wind = W.wind?.u10 ?? sky.wind;
}

/** The sea about the eye for the shore's lights on it (world/shore-lights), with the haze's extinction [1/m]; null: off the Earth, by day, from
 *  high up, under the water. The lighthouses' setting has no say in it. */
export function shoreLightsFrame(view: CameraController, s: Settings, simTime: number): { sea: ShoreSea; haze: number } | null {
  const E = earthView(view);
  const g = view.geoNow();
  if (!E || !g) return null;
  readSky(view, g, s, simTime);
  const h = g.alt - seaTide();
  const share = shoreShare(sky.sunAlt, h);
  if (!(share > 0)) return null;
  const toCam = (v: readonly number[]) => E.toCam(E.toHome(v as Vec3)) as [number, number, number];
  const sea = glintSea(g.lat, g.lon, h, sky.wind, toCam);
  return sea && { sea: { ...sea, ...compass(g.lat, g.lon, sea.up, toCam), share }, haze: hazeSigma(sky.visibility) };
}

export function lighthouseFrame(view: CameraController, s: Settings, running: boolean, simTime?: number): Lamp[] {
  const t = running || held === null ? Date.now() / 1000 : held;
  held = running ? null : t;
  if (!s.lighthouses) return none();
  const E = earthView(view);
  const g = view.geoNow();
  if (!E || !g) return none();
  if (simTime !== undefined) readSky(view, g, s, simTime);
  lighthouseStats.sunAlt = sky.sunAlt;
  // (by day the lights are out: no lamps, no beams — the towers stand)
  if (simTime !== undefined && sky.sunAlt > LIGHT_UP_SUN_ALT) {
    lastAbout = lighthousesAbout(g.lat, g.lon, LIGHTHOUSE_REACH);
    Object.assign(lighthouseStats, { about: lastAbout.length, lamps: 0, lit: 0, beams: 0, visibility: sky.visibility, eyeMsl: g.alt });
    beamsNow = [];
    glintsNow = null;
    lighthouseStats.glints = 0;
    return [];
  }
  const about = lighthousesAbout(g.lat, g.lon, LIGHTHOUSE_REACH);
  lastAbout = about;
  const visibility = simTime !== undefined ? sky.visibility : (view.weatherNow?.visibility ?? DEFAULT_VISIBILITY);
  const V: LampView = {
    lat: g.lat,
    lon: g.lon,
    eyeMsl: g.alt,
    p0: E.p0 as Vec3 as [number, number, number],
    toCam: (v) => E.toCam(E.toHome(v as Vec3)) as [number, number, number],
    geoid: (la, lo) => geoidDeg(la, lo),
    tower: (id) => towersDrawn.get(id),
  };
  const lamps = lighthouseLamps(about, V, { visibility, t, reach: LIGHTHOUSE_REACH });
  beamsNow = s.lighthouseBeams ? lighthouseBeams(about, V, { t, visibility }) : [];
  // (the lamps on the sea: the brightest showing, the sea's roughness the weather's wind)
  const sea = glintSea(g.lat, g.lon, g.alt - seaTide(), sky.wind, V.toCam);
  const glints = sea ? lighthouseGlints(lamps, hazeSigma(visibility)) : [];
  glintsNow = sea && glints.length ? { glints, sea } : null;
  lighthouseStats.glints = glints.length;
  lighthouseStats.wind = sky.wind;
  Object.assign(lighthouseStats, {
    about: about.length,
    lamps: lamps.length,
    lit: lamps.filter((l) => l.lux > 0).length,
    t,
    visibility,
    eyeMsl: g.alt,
    beams: beamsNow.length,
  });
  return lamps;
}

function none(): Lamp[] {
  Object.assign(lighthouseStats, { about: 0, lamps: 0, lit: 0, beams: 0, glints: 0 });
  lastAbout = [];
  beamsNow = [];
  glintsNow = null;
  return [];
}

/** (PH7) the scanner's lighthouse marks reach [m] and count */
export const MARK_REACH = 40_000;
export const MARK_MAX = 16;

/** A lighthouse's name and its light as the lists of lights write it (« Créac'h · Fl(2) W 10s 32M »): the scanner's label, the card's
 *  head. */
export function lighthouseLabel(l: Lighthouse): string {
  const f = l.lights.find((x) => !x.obscured) ?? l.lights[0];
  if (!f) return l.name;
  const r = f.rangeAssumed ? "" : f.rec.r !== undefined ? ` ${Math.round(f.rec.r)}M` : "";
  return `${l.name} · ${f.ch.text}${r}`;
}

/**
 * (PH7) The lighthouses about the eye as the overlay's marks — the scanner's ident labels (scanner/labels.ts class « lighthouse »,
 * ids `lh:<id>`): the nearest MARK_MAX within MARK_REACH whose lantern stands over the eye's horizon (its geographic range: a light
 * under it is not labelled through the sea), at their lantern, in the camera's axes. By day as by night. Empty off the Earth or
 * with the setting off.
 */
export function lighthouseMarks(view: CameraController, s: Settings): TrafficMark[] {
  if (!s.lighthouses) return [];
  const E = earthView(view);
  const g = view.geoNow();
  if (!E || !g) return [];
  const out: TrafficMark[] = [];
  const eyeMsl = Math.max(g.alt, 0);
  for (const { l, d } of lastAbout) {
    if (d > MARK_REACH) break;
    if (d > geographicRange(l.focal, eyeMsl)) continue;
    const la = (l.lat * Math.PI) / 180,
      lo = (l.lon * Math.PI) / 180;
    const p = geodeticToCart(WGS84_A, WGS84_F, la, lo, l.focal + geoidDeg(l.lat, l.lon));
    const at = E.toCam(E.toHome([p[0] - E.p0[0]!, p[1] - E.p0[1]!, p[2] - E.p0[2]!] as Vec3));
    out.push({ id: `lh:${l.id}`, at, dist: d, label: lighthouseLabel(l), lights: [], r: Math.max(l.height / 2, 5) });
    if (out.length >= MARK_MAX) break;
  }
  return out;
}

/** what the towers ask of the craft's pass: its dynamic meshes (ship.ts setDynamicMesh, dropDynamic) */
export interface TowerMeshes {
  hasDynamic(key: string): boolean;
  setDynamicMesh(key: string, verts: Float32Array, idx: Uint32Array): void;
  dropDynamic(key: string): void;
}

const towerKey = (id: string) => `lh:${id}`;

/** two lighthouses apart [m] (flat: a few hundred metres) */
function metresApart(a: Lighthouse, b: Lighthouse): number {
  const k = Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(b.lat - a.lat, (b.lon - a.lon) * k) * 111_320;
}

/** The ground's height over the sea at a lighthouse's foot [m] (null: the relief not known). */
function groundMslAt(l: Lighthouse): number | null {
  if (!reliefKnown("earth")) return null;
  const h = groundRelief("earth", bodyFixedOf("earth", l.lat, l.lon, 0));
  return Number.isFinite(h) ? h - geoidDeg(l.lat, l.lon) : null;
}

/** The towers' instances about the view this frame — the nearest TOWER_MAX within TOWER_REACH of the eye (a heritage tower within HERITAGE_REACH), from
 *  the lighthouses lighthouseFrame found —, their meshes made once (again when the relief under them has changed by over half a
 *  metre, at most every 10 s) and dropped a minute after last drawn. `now` [ms]. */
export function lighthouseTowers(view: CameraController, s: Settings, meshes: TowerMeshes, now: number) {
  const out: { id: ShipMeshId; rel: Vec3; axes: [Vec3, Vec3, Vec3]; hidden: boolean; far: boolean }[] = [];
  towersDrawn.clear();
  const E = s.lighthouses ? earthView(view) : null;
  if (E) {
    const cam = (b: readonly number[]) => E.toCam(E.toHome(b as Vec3));
    const cands = lastAbout.filter((a) => a.d < TOWER_REACH || (a.d < HERITAGE_REACH && heritageOf(a.l)));
    const sites = cands.filter((a) => heritageOf(a.l)).map((a) => a.l);
    const near = cands
      .filter((a) => heritageOf(a.l) || !sites.some((h) => metresApart(h, a.l) < HERITAGE_SITE))
      .sort((a, b) => a.d - b.d)
      .slice(0, TOWER_MAX);
    maskRings = [];
    drawnTowers = near.length;
    let heritage = 0;
    for (const { l } of near) {
      const ground = groundMslAt(l);
      const key = towerKey(l.id);
      let m = towersMade.get(l.id);
      const stale = m && Math.abs((m.ground ?? -1e9) - (ground ?? -1e9)) > 0.5 && now - m.at > 10_000;
      if (!m || !meshes.hasDynamic(key) || stale) {
        const H = heritageOf(l);
        const profile = H ? heritageProfile(H, ground) : towerProfile(l, ground);
        const mesh = H ? heritageMesh(H) : towerMesh(profile);
        meshes.setDynamicMesh(key, mesh.verts, mesh.idx);
        m = { profile, ground, at: now, seen: now };
        towersMade.set(l.id, m);
      }
      m.seen = now;
      const P = m.profile;
      if (P.heritage) heritage++;
      // (its frame: the foot on the ground — over the sea when not known; a heritage tower's own when it says it —, x west, y up,
      // z north)
      const la = (l.lat * Math.PI) / 180,
        lo = (l.lon * Math.PI) / 180;
      const foot = geodeticToCart(WGS84_A, WGS84_F, la, lo, P.focal - P.lanternAt + geoidDeg(l.lat, l.lon));
      const up: Vec3 = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
      const north: Vec3 = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
      const west: Vec3 = [Math.sin(lo), -Math.cos(lo), 0];
      const rel = cam([foot[0] - E.p0[0]!, foot[1] - E.p0[1]!, foot[2] - E.p0[2]!]);
      out.push({ id: key as ShipMeshId, rel, axes: [cam(west), cam(up), cam(north)], hidden: false, far: true });
      if (l.lit) towersDrawn.set(l.id, { focal: P.focal, margin: P.lr + 0.6 });
      if (P.heritage) maskRings.push(towerMaskRing(l.lat, l.lon, P.footprint + 1));
    }
    lighthouseStats.heritage = heritage;
  }
  lighthouseStats.towers = E ? drawnTowers : 0;
  if (!E) maskRings = [];
  lighthouseStats.masks = maskRings.length;
  if (!E) lighthouseStats.heritage = 0;
  // (the meshes not drawn for a minute: dropped)
  for (const [id, m] of towersMade)
    if (now - m.seen > TOWER_KEEP_MS) {
      meshes.dropDynamic(towerKey(id));
      towersMade.delete(id);
    }
  return out;
}
