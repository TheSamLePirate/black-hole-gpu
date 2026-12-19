// The lighthouses about the view each frame (docs/PLAN-PHARES-AAA.md PH3): their tiles asked for about the eye
// (world/lighthouses/tiles.ts), their lamps computed (world/lighthouses/lamps.ts) and handed to the renderer
// (renderer.lighthouseLamps). Their clock: the UTC wall clock (Sam, 19 Dec 2026: the same phase for every player — two players
// of a room see the same flash), held while the game's time is stopped. And (PH4) the towers nearest the eye, made from what the
// sources say of them (world/lighthouses/tower.ts), drawn by the craft's pass as the approach lights' structures; their optics turned
// with their lights' characters; their lamps then at their lanterns.

import type { CameraController } from "../controls";
import type { Settings } from "../settings";
import { geoidDeg } from "../system/geoid-grid";
import { type Lamp, type LampView, lighthouseLamps } from "../world/lighthouses/lamps";
import { type Beam, lighthouseBeams } from "../world/lighthouses/beams";
import { type Lighthouse, lighthousesAbout } from "../world/lighthouses/tiles";
import { beamAzimuths, opticMesh, type TowerProfile, towerMesh, towerProfile } from "../world/lighthouses/tower";
import { bodyFixedOf, groundRelief, reliefKnown } from "../system/our-surface";
import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import type { ShipMeshId } from "../ship";
import type { Vec3 } from "../math/vec3";
import { earthView } from "./netcraft";

/** the lighthouses looked at within this of the eye [m] (a 32 nmi light: 59 km; its geographic range from 2 m: ~40 km) */
export const LIGHTHOUSE_REACH = 80_000;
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
  optics: 0,
  beams: 0,
};

/** (PH5) the beams in the air this frame (lighthouseFrame's, with `lighthouseBeams` on): renderer.lighthouseBeams */
let beamsNow: Beam[] = [];
export function lighthouseBeamsNow(): Beam[] {
  return beamsNow;
}

/** (PH4) the towers drawn within this of the eye [m], the nearest TOWER_MAX; their optics within OPTIC_REACH, the nearest OPTIC_MAX */
export const TOWER_REACH = 6000;
export const TOWER_MAX = 3;
export const OPTIC_REACH = 1500;
export const OPTIC_MAX = 2;
/** a tower's mesh not drawn for this long: dropped [ms] */
const TOWER_KEEP_MS = 60_000;

interface TowerMade {
  profile: TowerProfile;
  /** the ground's height over the sea it was made on [m] (null: not known) */
  ground: number | null;
  at: number;
  seen: number;
  optic: boolean;
}
const towersMade = new Map<string, TowerMade>();
/** the towers drawn last frame: their lamp's focal height and margin (the lamps placed at their lanterns) */
const towersDrawn = new Map<string, { focal: number; margin: number }>();
/** the lighthouses about the eye last frame, and the clock */
let lastAbout: { l: Lighthouse; d: number }[] = [];
let lastT = 0;
let drawnTowers = 0;

let held: number | null = null;

/** The lamps this frame — none off the Earth, with the setting off, or the title screen's. `running`: the game's time runs. */
export function lighthouseFrame(view: CameraController, s: Settings, running: boolean): Lamp[] {
  const t = running || held === null ? Date.now() / 1000 : held;
  held = running ? null : t;
  if (!s.lighthouses) return none();
  const E = earthView(view);
  const g = view.geoNow();
  if (!E || !g) return none();
  const about = lighthousesAbout(g.lat, g.lon, LIGHTHOUSE_REACH);
  lastAbout = about;
  lastT = t;
  const visibility = view.weatherNow?.visibility ?? DEFAULT_VISIBILITY;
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
  Object.assign(lighthouseStats, { about: 0, lamps: 0, lit: 0, beams: 0 });
  lastAbout = [];
  beamsNow = [];
  return [];
}

/** what the towers ask of the craft's pass: its dynamic meshes (ship.ts setDynamicMesh, dropDynamic) */
export interface TowerMeshes {
  hasDynamic(key: string): boolean;
  setDynamicMesh(key: string, verts: Float32Array, idx: Uint32Array): void;
  dropDynamic(key: string): void;
}

const towerKey = (id: string) => `lh:${id}`;
const opticKey = (id: string) => `lho:${id}`;

/** The ground's height over the sea at a lighthouse's foot [m] (null: the relief not known). */
function groundMslAt(l: Lighthouse): number | null {
  if (!reliefKnown("earth")) return null;
  const h = groundRelief("earth", bodyFixedOf("earth", l.lat, l.lon, 0));
  return Number.isFinite(h) ? h - geoidDeg(l.lat, l.lon) : null;
}

/** The towers' (and their optics') instances about the view this frame — the nearest TOWER_MAX within TOWER_REACH of the eye, from
 *  the lighthouses lighthouseFrame found —, their meshes made once (again when the relief under them has changed by over half a
 *  metre, at most every 10 s) and dropped a minute after last drawn. `now` [ms]. */
export function lighthouseTowers(view: CameraController, s: Settings, meshes: TowerMeshes, now: number) {
  const out: { id: ShipMeshId; rel: Vec3; axes: [Vec3, Vec3, Vec3]; hidden: boolean; far: boolean }[] = [];
  towersDrawn.clear();
  const E = s.lighthouses ? earthView(view) : null;
  if (E) {
    const cam = (b: readonly number[]) => E.toCam(E.toHome(b as Vec3));
    const near = lastAbout
      .filter((a) => a.d < TOWER_REACH)
      .sort((a, b) => a.d - b.d)
      .slice(0, TOWER_MAX);
    let optics = 0;
    drawnTowers = near.length;
    for (const { l, d } of near) {
      const ground = groundMslAt(l);
      const key = towerKey(l.id);
      let m = towersMade.get(l.id);
      const stale = m && Math.abs((m.ground ?? -1e9) - (ground ?? -1e9)) > 0.5 && now - m.at > 10_000;
      if (!m || !meshes.hasDynamic(key) || stale) {
        const profile = towerProfile(l, ground);
        const mesh = towerMesh(profile);
        meshes.setDynamicMesh(key, mesh.verts, mesh.idx);
        if (m?.optic) meshes.dropDynamic(opticKey(l.id));
        m = { profile, ground, at: now, seen: now, optic: false };
        towersMade.set(l.id, m);
      }
      m.seen = now;
      const P = m.profile;
      // (its frame: the foot on the ground — over the sea when not known —, x west, y up, z north)
      const la = (l.lat * Math.PI) / 180,
        lo = (l.lon * Math.PI) / 180;
      const foot = geodeticToCart(WGS84_A, WGS84_F, la, lo, Math.max(ground ?? 0, 0) + geoidDeg(l.lat, l.lon));
      const up: Vec3 = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
      const east: Vec3 = [-Math.sin(lo), Math.cos(lo), 0];
      const north: Vec3 = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
      const west: Vec3 = [-east[0], -east[1], -east[2]];
      const rel = cam([foot[0] - E.p0[0]!, foot[1] - E.p0[1]!, foot[2] - E.p0[2]!]);
      out.push({ id: key as ShipMeshId, rel, axes: [cam(west), cam(up), cam(north)], hidden: false, far: true });
      if (l.lit) towersDrawn.set(l.id, { focal: P.focal, margin: P.lr + 0.6 });
      // (its optic: the drum turned with the light — the main light's beams now —, a fixed lens standing)
      if (d < OPTIC_REACH && optics < OPTIC_MAX && l.rec.L?.length) {
        const main = l.lights.find((x) => !x.obscured) ?? l.lights[0];
        const beams = main && l.lit ? beamAzimuths(main.ch, lastT + l.phase) : [];
        const okey = opticKey(l.id);
        if (!m.optic || !meshes.hasDynamic(okey)) {
          const om = opticMesh(
            P,
            beams.map((b) => b.azimuth - beams[0]!.azimuth),
          );
          meshes.setDynamicMesh(okey, om.verts, om.idx);
          m.optic = true;
        }
        const psi = ((beams[0]?.azimuth ?? 0) * Math.PI) / 180;
        const c = Math.cos(psi),
          sn = Math.sin(psi);
        const z: Vec3 = [north[0] * c + east[0] * sn, north[1] * c + east[1] * sn, north[2] * c + east[2] * sn];
        const x: Vec3 = [north[0] * sn + west[0] * c, north[1] * sn + west[1] * c, north[2] * sn + west[2] * c];
        const o = foot.map((v, i) => v + up[i]! * P.lanternAt - E.p0[i]!);
        out.push({ id: okey as ShipMeshId, rel: cam(o), axes: [cam(x), cam(up), cam(z)], hidden: false, far: true });
        optics++;
      }
    }
    lighthouseStats.optics = optics;
  }
  lighthouseStats.towers = E ? drawnTowers : 0;
  // (the meshes not drawn for a minute: dropped)
  for (const [id, m] of towersMade)
    if (now - m.seen > TOWER_KEEP_MS) {
      meshes.dropDynamic(towerKey(id));
      if (m.optic) meshes.dropDynamic(opticKey(id));
      towersMade.delete(id);
    }
  return out;
}
