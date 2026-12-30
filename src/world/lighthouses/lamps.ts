// The lighthouses' lamps this frame (docs/PLAN-PHARES-AAA.md PH3): for each lighthouse about the eye, which of its lights faces
// the eye (its sectors, read from seaward), whether it shows now (its timeline at the game's clock and its phase — a rotating
// optic's at the eye's bearing), and the illuminance it brings to the eye [lux] (Allard's law in the day's visibility) — the
// renderer turns that into a point of the sky's photometry (renderer.ts lighthouseLamps). Culled beyond the geographic range (a
// margin over the mean refraction's); the image's depth hides it behind the sea's horizon, the relief, a cape, a building.
// Pure (tests/lighthouses-lamps.test.ts).

import { geodeticToCart, WGS84_A, WGS84_F } from "../../system/ellipsoid";
import { COLOUR_RGB, lampAt } from "./character";
import { E_THRESHOLD, geographicRange, illuminanceAt } from "./range";
import type { Light, Lighthouse } from "./tiles";

type V3 = [number, number, number];
const D = Math.PI / 180;

/** a lamp under this illuminance is not drawn [lux] (a tenth of the night threshold: the exposure still decides what is seen) */
export const LAMP_FLOOR = E_THRESHOLD / 10;
/** the lens a lamp is drawn as [m] (the halo's size when near: renderer.ts lighthouseLamps) */
export const LIGHTHOUSE_LENS_M = 0.6;
/** the lamps drawn at most (the renderer's buffer) */
export const MAX_LAMPS = 256;

export interface LampView {
  /** the eye [°, WGS84] and its height over the sea [m] */
  lat: number;
  lon: number;
  eyeMsl: number;
  /** the view frame's origin, body-fixed [m] (the positions are taken relative to it, as the traffic's) */
  p0: V3;
  /** a body-fixed vector [m] → the camera's axes [right, up, forward, m] */
  toCam: (v: V3) => V3;
  /** the geoid's height over the ellipsoid [m] at a place (0 unknown) */
  geoid: (lat: number, lon: number) => number;
  /** (PH4) a lighthouse whose tower is drawn: its lantern's focal height over the sea [m] (the tower's, on the relief read) and the
   *  depth's margin [m] (its lantern's radius) — none: the record's focal height, no margin */
  tower?: (id: string) => { focal: number; margin: number } | undefined;
}

export interface LampOpts {
  /** the meteorological visibility [m] */
  visibility: number;
  /** the game's clock [s] */
  t: number;
  /** the cull's reach [m] (the farthest a lighthouse is looked at) */
  reach: number;
}

export interface Lamp {
  id: string;
  /** on the camera's axes, relative to the view's origin [m] */
  at: V3;
  /** the illuminance at the eye [lux] — 0 in an eclipse (kept: the beams still turn) */
  lux: number;
  /** the colour, its luminance 1 (linear RGB) */
  rgb: V3;
  /** [m] */
  distance: number;
  /** the bearing of the eye from the light [°, true] */
  bearing: number;
  /** the light showing now (0…1): it rises and falls with the beam that passes (character.ts lampAt) */
  level: number;
  /** the depth's margin [m] (the lantern's radius, when its tower is drawn: set by the frame) */
  margin?: number;
}

/** A colour scaled to luminance 1 (a red light and a white one of the same lux carry the same light). */
export function unitLuminance(c: readonly number[]): V3 {
  const y = 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  return [c[0]! / y, c[1]! / y, c[2]! / y];
}

/** Whether a bearing from seaward lies in a sector (clockwise from its start to its end). */
export function inSector(b: number, s: [number, number]): boolean {
  const w = (((s[1] - s[0]) % 360) + 360) % 360 || 360;
  const x = (((b - s[0]) % 360) + 360) % 360;
  return x <= w;
}

/** The light of a lighthouse that faces an eye at `bearing` (true, from the light): the one whose sector holds the bearing from
 *  seaward; an all-round one otherwise — the turning optic before a fixed light of its size: Saint-Mathieu's directional light, its
 *  sector missing in the data, hid its flash and its beam (Sam, 29 Dec 2026) —; none in an obscured sector or outside every sector. */
const weight = (l: Light) => l.intensity * (l.ch.rotating ? 4 : 1);
export function lightFacing(L: readonly Light[], bearing: number): Light | null {
  const seaward = (bearing + 180) % 360;
  let allRound: Light | null = null;
  for (const l of L) {
    if (!l.sector) {
      if (!l.obscured && (!allRound || weight(l) > weight(allRound))) allRound = l;
      continue;
    }
    if (inSector(seaward, l.sector)) return l.obscured ? null : l;
  }
  return L.some((l) => l.sector && !l.obscured) && !allRound ? null : allRound;
}

/** The light's place, body-fixed [m]: its focal height over the sea, the geoid's height added. */
export function lightPlace(l: Lighthouse, geoid: (lat: number, lon: number) => number, focal = l.focal): V3 {
  return geodeticToCart(WGS84_A, WGS84_F, l.lat * D, l.lon * D, focal + geoid(l.lat, l.lon)) as V3;
}

/** The true bearing [°] from a place (lat, lon) to a body-fixed point. */
export function bearingTo(lat: number, lon: number, from: V3, to: V3): number {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const la = lat * D,
    lo = lon * D;
  const east = [-Math.sin(lo), Math.cos(lo), 0];
  const north = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const e = d[0]! * east[0]! + d[1]! * east[1]! + d[2]! * east[2]!;
  const n = d[0]! * north[0]! + d[1]! * north[1]! + d[2]! * north[2]!;
  return (((Math.atan2(e, n) / D) % 360) + 360) % 360;
}

/** The lamps of the lighthouses given (about the eye, from tiles.ts lighthousesAbout), the brightest first, MAX_LAMPS at most. */
export function lighthouseLamps(about: readonly { l: Lighthouse; d: number }[], V: LampView, o: LampOpts): Lamp[] {
  const eye = geodeticToCart(WGS84_A, WGS84_F, V.lat * D, V.lon * D, V.eyeMsl + V.geoid(V.lat, V.lon)) as V3;
  const out: Lamp[] = [];
  for (const { l, d: flat } of about) {
    if (!l.lit || flat > o.reach) continue;
    // (beyond the sea's horizon with a 15 % margin: culled; the image's depth decides nearer)
    const T = V.tower?.(l.id);
    const focal = T?.focal ?? l.focal;
    if (flat > geographicRange(focal, Math.max(V.eyeMsl, 0)) * 1.15 + 500) continue;
    const P = lightPlace(l, V.geoid, focal);
    const distance = Math.hypot(P[0] - eye[0], P[1] - eye[1], P[2] - eye[2]);
    const bearing = bearingTo(l.lat, l.lon, P, eye);
    const light = lightFacing(l.lights, bearing);
    if (!light) continue;
    const now = lampAt(light.ch, o.t + l.phase, bearing);
    const full = illuminanceAt(light.intensity, distance, o.visibility);
    if (full < LAMP_FLOOR) continue;
    const colour = light.ch.colours[now.colour] ?? light.ch.colours[0] ?? "W";
    out.push({
      id: l.id,
      at: V.toCam([P[0] - V.p0[0], P[1] - V.p0[1], P[2] - V.p0[2]]),
      lux: full * now.level,
      rgb: unitLuminance(COLOUR_RGB[colour]),
      distance,
      bearing,
      level: now.level,
      ...(T ? { margin: T.margin } : {}),
    });
  }
  out.sort((a, b) => b.lux - a.lux);
  return out.length > MAX_LAMPS ? out.slice(0, MAX_LAMPS) : out;
}
