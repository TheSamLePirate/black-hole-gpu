// The GIS viewer's tiles in the Service Worker's cache (docs/PLAN-GIS-VIEWER-AAA.md G3): the player's own services are not among
// the hosts the worker knows (pwa/rules.ts classify) — a WMS pasted today would pass by the cache and be lost offline. The page
// sends the worker the rules of its shown sources' tiles (`gis-rules`): a WMS's GetMap endpoint, a WMTS's GetTile endpoint or
// its RESTful template's fixed head, an XYZ template's; the worker keeps them (its meta store) and classifies a request matching
// one — straight to the service, or through the game's proxy (`/gis-proxy?url=…`) — as a tile: the tiles' budget, its LRU, the
// zones' cache first. Capabilities, KML and GetFeatureInfo are not tiles (an answer of the moment). Pure.

import type { ImageLayerSpec } from "./model";

export interface GisTileRule {
  /** the endpoint's origin and path (WMS GetMap, WMTS GetTile in KVP), or a template's fixed head (RESTful WMTS, XYZ) */
  at: string;
  /** what a match needs: the REQUEST parameter (KVP), or only the head */
  kind: "GetMap" | "GetTile" | "head";
}

/** The part of a template before its first placeholder (none: the whole URL is fixed — its path's directory). */
function head(template: string): string {
  const i = template.search(/\{/);
  return i >= 0 ? template.slice(0, i) : template;
}

const endpoint = (raw: string): string | null => {
  try {
    const u = new URL(raw);
    return `${u.origin}${u.pathname}`;
  } catch {
    return null;
  }
};

/** The rules of the layers' tiles (each image layer's spec). */
export function gisTileRules(specs: Iterable<ImageLayerSpec>): GisTileRule[] {
  const out = new Map<string, GisTileRule>();
  const add = (r: GisTileRule | null) => {
    // (a head too short to name a service — a bare host — is no rule: it would take every request to that host)
    if (r && r.at.length > 12 && /^https?:\/\/[^/]+\/./.test(r.at)) out.set(`${r.kind} ${r.at}`, r);
  };
  for (const s of specs) {
    if (s.wms) {
      const at = endpoint(s.wms.getMap);
      add(at ? { at, kind: "GetMap" } : null);
    }
    if (s.wmts) {
      if (/\{TileMatrix\}/i.test(s.wmts.template)) add({ at: head(s.wmts.template), kind: "head" });
      else {
        const at = endpoint(s.wmts.template);
        add(at ? { at, kind: "GetTile" } : null);
      }
    }
    if (s.xyz) add({ at: head(s.xyz.template), kind: "head" });
  }
  return [...out.values()];
}

/** the REQUEST parameter, whatever its case */
function requestOf(u: URL): string {
  for (const [k, v] of u.searchParams) if (k.toUpperCase() === "REQUEST") return v.toLowerCase();
  return "";
}

/** Whether a URL is one of the rules' tiles: straight, or through the game's proxy (its `url` parameter judged). */
export function isGisTile(url: string, rules: readonly GisTileRule[]): boolean {
  if (!rules.length) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.pathname.endsWith("/gis-proxy")) {
    const inner = u.searchParams.get("url");
    return !!inner && isGisTile(inner, rules);
  }
  const at = `${u.origin}${u.pathname}`;
  for (const r of rules) {
    if (r.kind === "head") {
      if (url.startsWith(r.at)) return true;
    } else if (at === r.at && requestOf(u) === r.kind.toLowerCase()) return true;
  }
  return false;
}
