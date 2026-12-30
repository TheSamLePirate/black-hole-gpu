// What a craft comes down on, asked once for all of them (docs/PLAN-CE-QUI-FLOTTE.md §3): is it water there, how high it stands, how deep
// it is — and its surface this instant where the game draws its waves. The Earth: the scenery's own waters (a lake, a river, the sea's
// polygon), else the sea's level where nothing is known of the ground — a polder is no sea. Edmunds: its lagoons and canyon rivers.
import { runwayPaved } from "../game/sites";
import { edmundsSample } from "../terrain";
import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { geoidN } from "../system/geoid";
import { bodyFixedOf, groundRelief, reliefKnown, seaBedAt, seaWaveAt } from "../system/our-surface";
import { sceneryContact } from "../system/scenery-contact";
import { seaTide } from "./tide";

/** the sea is no higher than this over its level [m]: its relief is read to that */
const SEA_M = 0.3;
const DEG = 180 / Math.PI;

export interface WaterHere {
  /** its mean surface over the figure [m] */
  level: number;
  /** its depth [m]; null: not known (taken as deep) */
  depth: number | null;
  /** said by the scenery's waters or by a bed measured under it — not only by the ground being low: a runway by the sea is no sea */
  sure: boolean;
}

/** The water at a geodetic place [rad] of a world; null: dry ground, or nothing known of it yet. */
export function waterHere(world: string, lat: number, lon: number): WaterHere | null {
  if (world === "edmunds") {
    const c = Math.cos(lat);
    const s = edmundsSample([c * Math.cos(lon), c * Math.sin(lon), Math.sin(lat)]);
    return s.depth > 0 ? { level: 0, depth: s.depth, sure: true } : null;
  }
  if (world !== "earth" || !reliefKnown("earth")) return null;
  const h = groundRelief("earth", bodyFixedOf("earth", lat * DEG, lon * DEG, 0));
  if (!Number.isFinite(h)) return null;
  const at = geodeticToCart(WGS84_A, WGS84_F, lat, lon, h);
  // (a runway is no water, whatever a satellite's class or a low ground says of it: Nice's, San Francisco's lie on the sea's edge)
  if (runwayPaved(at)) return null;
  const S = sceneryContact();
  const sea = h - geoidN(lat, lon) - seaTide() <= SEA_M;
  if (!(S ? S.water(at) : sea)) return null;
  const bed = sea ? seaBedAt("earth", lat, lon) : null;
  const depth = bed === null ? null : seaTide() - bed;
  return { level: h, depth, sure: !!S || (depth !== null && depth > SEA_M) };
}

/** The drawn water's surface at a place [rad], its waves with it, over the figure [m]; null where the game draws no waves one by one. */
export function surfaceHere(world: string, lat: number, lon: number): number | null {
  const w = seaWaveAt(world, lat, lon);
  return w === null ? null : world === "earth" ? w + geoidN(lat, lon) : w;
}
