// The GIS viewer's layers in an offline zone (docs/PLAN-GIS-VIEWER-AAA.md G3): the image layers shown when the zone is added are
// kept in its record (their specs, names and access — a WMS pasted today is still asked the same way offline), and their tiles
// join its chains (system/zones.ts zoneChains): the drape's pyramid over the zone's disc — from z 6 to the profile's imagery level
// (its core's within the core), the camera's window round any place of the disc (DRAPE_TILES / 2 tiles) — at most the layer's own
// finest level, a layer held to `MAX_TILES` by dropping its finest levels first. Each URL as the drape asks it (tileRequest, then
// straight or through the game's proxy — net.ts viaAccess): the Service Worker keeps it in the zone's cache. Pure but for the
// proxy's base (the page's location).

import { bodyFigure, type GisBody } from "./body";
import { DRAPE_TILES } from "./drape-math";
import type { Access, ImageLayerSpec } from "./model";
import { viaAccess } from "./net";
import { tileRequest } from "./tiles";

/** a GIS image layer as a zone keeps it */
export interface ZoneGisLayer {
  spec: ImageLayerSpec;
  name: string;
  access: Access;
}

/** the tiles a layer may add to a zone, at most */
export const MAX_TILES = 24_000;
const Z0 = 6;
const D = Math.PI / 180;

/** The tiles [z, x, y] of the drape's pyramid over a disc (radius [m]) from Z0 to `top`, finer than `coreTop`… within `coreM`. */
export function gisZoneTiles(
  lat: number,
  lon: number,
  radiusM: number,
  top: number,
  coreM = 0,
  coreTop = top,
  body: GisBody = "earth",
): [number, number, number][] {
  const out: [number, number, number][] = [];
  const margin = DRAPE_TILES / 2;
  const last = Math.max(top, coreM > 0 ? coreTop : top);
  const bodyA = bodyFigure(body).a;
  for (let z = Z0; z <= last; z++) {
    const r = z <= top ? radiusM : Math.min(coreM, radiusM);
    if (r <= 0) continue;
    const n = 2 ** z,
      tileM = (2 * Math.PI * bodyA * Math.max(0.02, Math.cos(lat * D))) / n;
    const cx = ((lon + 180) / 360) * n,
      cy = ((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * n;
    const rt = r / tileM,
      reach = Math.ceil(rt + margin + 1);
    for (let y = Math.max(0, Math.floor(cy) - reach); y <= Math.min(n - 1, Math.floor(cy) + reach); y++)
      for (let x = Math.floor(cx) - reach; x <= Math.floor(cx) + reach; x++) {
        // (a camera in the disc whose window holds the tile)
        const dx = Math.max(x - margin - cx, 0, cx - (x + 1 + margin)),
          dy = Math.max(y - margin - cy, 0, cy - (y + 1 + margin));
        if (dx * dx + dy * dy > rt * rt) continue;
        out.push([z, ((x % n) + n) % n, y]);
      }
  }
  return out;
}

/** A zone's GIS chains: each layer's tiles, one URL a chain (no fallback: the drape draws a parent while one is missing). */
export function gisZoneChains(
  lat: number,
  lon: number,
  radiusM: number,
  layers: readonly ZoneGisLayer[],
  profileTop: number,
  coreM = 0,
  coreTop = profileTop,
  body: GisBody = "earth",
): string[][] {
  const out: string[][] = [];
  for (const L of layers) {
    let top = Math.min(profileTop, L.spec.maxZ);
    const cTop = Math.min(coreTop, L.spec.maxZ);
    let tiles = gisZoneTiles(lat, lon, radiusM, top, coreM, cTop, body);
    // (held to MAX_TILES: its finest levels dropped first — the drape shows their parents magnified)
    while (tiles.length > MAX_TILES && top > Z0) {
      top--;
      tiles = gisZoneTiles(lat, lon, radiusM, top, coreM, Math.min(cTop, top), body);
    }
    if (tiles.length > MAX_TILES) tiles = tiles.slice(0, MAX_TILES);
    for (const [z, x, y] of tiles) out.push([viaAccess(tileRequest(L.spec, L.name, z, x, y).url, L.access)]);
  }
  return out;
}
