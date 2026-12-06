// The GIS viewer's image requests (docs/PLAN-GIS-VIEWER-AAA.md §3, §6): a layer asked on the Web Mercator tile grid —
// WMS GetMap tile by tile (its box in the CRS chosen, the axis order its version wants), WMTS GetTile (KVP or RESTful
// template), XYZ. One grid for every source: the 2D map and the drape ask the same tiles, the cache keeps the same
// keys (§6.2: a stable logical key). Pure.

import { tileLonLat, tileMerc, wmsBbox } from "./crs";
import type { ImageLayerSpec } from "./model";

export const TILE_PX = 256;

/** A URL with parameters added (an endpoint may end with "?" or "&", or carry its own query). */
export function withParams(base: string, params: Record<string, string>): string {
  const u = new URL(base);
  // (a WMS endpoint's own parameters are kept; ours replace the same names, case-insensitively)
  const lower = new Set(Object.keys(params).map((k) => k.toLowerCase()));
  for (const k of [...u.searchParams.keys()]) if (lower.has(k.toLowerCase())) u.searchParams.delete(k);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

/** (E4) What a layer's requests depend on beyond its source: its WMS options, its XYZ options — part of its tiles' cache key. */
export function specKey(spec: ImageLayerSpec): string {
  if (spec.wms) return JSON.stringify([spec.wms.version, spec.wms.format, spec.wms.style, spec.wms.crs, spec.wms.dims]);
  if (spec.xyz) return JSON.stringify([spec.xyz.subdomains ?? null, spec.xyz.size ?? 256, spec.xyz.minZ ?? 0, spec.maxZ]);
  return spec.wmts ? JSON.stringify([spec.wmts.style, spec.wmts.dims ?? {}]) : "";
}

/** (E4) A layer's levels as the drape and the map ask them: its first (none above) and how many levels lower its tiles are asked
 *  (512 px tiles: one — the same sharpness for half the requests). */
export function levelsOf(spec: ImageLayerSpec): { minZ: number; shift: number } {
  return { minZ: spec.xyz?.minZ ?? 0, shift: spec.xyz?.size === 512 ? 1 : 0 };
}

/** How a tile's image lies on the Web Mercator tile: straight, or in degrees (rows linear in latitude — warped when drawn). */
export type TileWarp = "merc" | "geo";

/** A layer's tile: its URL and how its pixels lie. */
export function tileRequest(spec: ImageLayerSpec, name: string, z: number, x: number, y: number): { url: string; warp: TileWarp } {
  if (spec.xyz) {
    // (E4: `{s}` by tile, the subdomains in turn — the same tile always on the same one, for the caches)
    const S = spec.xyz.subdomains?.length ? spec.xyz.subdomains : ["a", "b", "c"];
    return {
      url: spec.xyz.template
        .replace("{s}", S[(x + y) % S.length]!)
        .replace("{z}", String(z))
        .replace("{x}", String(x))
        .replace("{y}", String(y))
        .replace("{-y}", String(2 ** z - 1 - y)),
      warp: "merc",
    };
  }
  if (spec.wmts) {
    const W = spec.wmts;
    const m = W.matrices.find((q) => q.z === z)?.id ?? String(z);
    const fill = (t: string) => {
      let u = t
        .replace(/\{TileMatrixSet\}/gi, W.matrixSet)
        .replace(/\{TileMatrix\}/gi, m)
        .replace(/\{TileRow\}/gi, String(y))
        .replace(/\{TileCol\}/gi, String(x))
        .replace(/\{Style\}/gi, W.style)
        .replace(/\{Layer\}/gi, name);
      // (the layer's dimensions — Time and the like — at their defaults)
      for (const [k, v] of Object.entries(W.dims ?? {})) u = u.replace(new RegExp(`\\{${k}\\}`, "gi"), encodeURIComponent(v));
      return u;
    };
    if (/\{TileMatrix\}/i.test(W.template)) return { url: fill(W.template), warp: "merc" };
    return {
      url: withParams(W.template, {
        SERVICE: "WMTS",
        REQUEST: "GetTile",
        VERSION: "1.0.0",
        LAYER: name,
        STYLE: W.style,
        TILEMATRIXSET: W.matrixSet,
        TILEMATRIX: m,
        TILEROW: String(y),
        TILECOL: String(x),
        FORMAT: W.format,
        ...(W.dims ?? {}),
      }),
      warp: "merc",
    };
  }
  const S = spec.wms!;
  let box: { minx: number; miny: number; maxx: number; maxy: number };
  let warp: TileWarp = "merc";
  if (S.crs === "EPSG:3857") {
    const [a, b, c, d] = tileMerc(z, x, y);
    box = { minx: a, miny: b, maxx: c, maxy: d };
  } else {
    const g = tileLonLat(z, x, y);
    box = { minx: g.w, miny: g.s, maxx: g.e, maxy: g.n };
    warp = "geo";
  }
  const p: Record<string, string> = {
    SERVICE: "WMS",
    VERSION: S.version,
    REQUEST: "GetMap",
    LAYERS: name,
    STYLES: S.style,
    FORMAT: S.format,
    TRANSPARENT: "TRUE",
    WIDTH: String(TILE_PX),
    HEIGHT: String(TILE_PX),
    BBOX: wmsBbox(S.version, S.crs, box),
  };
  p[S.version === "1.3.0" ? "CRS" : "SRS"] = S.crs;
  for (const [k, v] of Object.entries(S.dims)) p[k === "TIME" || k === "ELEVATION" ? k : `DIM_${k}`] = v;
  return { url: withParams(S.getMap, p), warp };
}

/** A WMS GetFeatureInfo for a point of a tile drawn (the tile's own request repeated, I/J or X/Y its pixel). */
export function featureInfoRequest(
  spec: ImageLayerSpec,
  name: string,
  z: number,
  x: number,
  y: number,
  px: number,
  py: number,
  infoFormat: string,
): string | null {
  const S = spec.wms;
  if (!S?.getFeatureInfo) return null;
  const map = new URL(tileRequest(spec, name, z, x, y).url);
  const p: Record<string, string> = {};
  for (const [k, v] of map.searchParams) p[k] = v;
  p.REQUEST = "GetFeatureInfo";
  p.QUERY_LAYERS = name;
  p.INFO_FORMAT = infoFormat;
  p.FEATURE_COUNT = "10";
  const i = String(Math.max(0, Math.min(TILE_PX - 1, Math.floor(px)))),
    j = String(Math.max(0, Math.min(TILE_PX - 1, Math.floor(py))));
  if (S.version === "1.3.0") {
    p.I = i;
    p.J = j;
  } else {
    p.X = i;
    p.Y = j;
  }
  return withParams(S.getFeatureInfo, p);
}
