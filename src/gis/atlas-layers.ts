// The GIS viewer on the Atlas's map (PLAN-GIS-VIEWER-AAA G1): the service's image layers as the map's tiles (by their
// access: straight, or through the GIS proxy), its vector features drawn, a click picking one.

import { t } from "../i18n";
import type { AtlasGis, AtlasPlace } from "../ui/atlas";
import type { MapBody, MapLayer } from "../ui/mapview";
import { drawFeatures, regionPx } from "./draw2d";
import type { GisFeature } from "./model";
import { viaAccess } from "./net";
import { GIS_SAMPLES } from "./samples";
import type { GisService } from "./service";
import { specKey, tileRequest } from "./tiles";

/** the 3D examples that come with the game, added by themselves: their sources' addresses */
const SHIPPED = new Set(GIS_SAMPLES.filter((s) => s.defaultOn).map((s) => `file:${s.file}`));

/** A feature's name as read: OpenStreetMap's own number is none (« Tower crane · node/322037858 »). */
export function featureName(name: string): string {
  const m = /^(.*?) · (?:node|way|relation)\/\d+$/.exec(name);
  return m ? t(m[1]!) : name;
}

export function atlasGis(g: GisService): AtlasGis {
  // (the Eiffel Tower, 349 cranes, 41 monuments: 3D objects to fly by; their points over the map only once asked for — 29 Dec 2026,
  // the cranes read as the lighthouses' own)
  let objects = false;
  const shown = function* (body: MapBody): Generator<GisFeature> {
    if (body === "edmunds") return;
    for (const f of g.shownFeatures(undefined, body)) {
      if (!objects && SHIPPED.has(g.sources.get(g.layers.get(f.layerId)?.sourceId ?? "")?.url ?? "")) continue;
      const name = featureName(f.name ?? "");
      yield name === f.name ? f : { ...f, name };
    }
  };
  const cache = new Map<MapBody, { rev: number; layers: MapLayer[] }>();
  return {
    layers(body: MapBody = "earth") {
      if (body === "edmunds") return [];
      const c = cache.get(body);
      if (c && c.rev === g.rev) return c.layers;
      const out: MapLayer[] = [];
      for (const l of g.imageLayers(body)) {
        const s = g.sources.get(l.sourceId);
        if (s?.state !== "ready" || !l.image) continue;
        const spec = l.image;
        out.push({
          key: `${l.id}@${s.rev}${specKey(spec)}`,
          maxZ: spec.maxZ,
          opacity: l.opacity,
          eq: spec.wmts?.grid === "eq",
          request: (z, x, y) => {
            const r = tileRequest(spec, l.name, z, x, y);
            return { url: viaAccess(r.url, s.access), warp: r.warp };
          },
        });
      }
      cache.set(body, { rev: g.rev, layers: out });
      return out;
    },
    deepZoom: (body: MapBody = "earth") => {
      if (body === "edmunds") return 0;
      let z = 0;
      for (const l of g.imageLayers(body)) z = Math.max(z, Math.min(20, l.image?.maxZ ?? 0) + 1);
      // (vectors: close enough to read a path)
      if (!shown(body).next().done) return Math.max(z, 18);
      return z;
    },
    draw: (ctx, to, W, H, worldPx, body: MapBody = "earth") => {
      if (body === "edmunds") return 0;
      // (the network links the map wants at its scale — a superoverlay's tiles —, then the features and their pictures)
      if (body === g.body) g.wantLinks((r) => regionPx(r, to, W, H, worldPx));
      const n = drawFeatures(ctx, to, W, H, shown(body), {
        selected: new Set(g.selection),
        worldPx,
        shapeLabels: true,
        image: (f, href) => g.image(f, href),
      });
      // (E3, E5) the measure, the sketch being drawn, the vertices being moved: over everything
      if (body === g.body) {
        const over = g.overlayFeatures();
        if (over.length) drawFeatures(ctx, to, W, H, over, { worldPx, image: () => null });
      }
      return n;
    },
    pick(lat, lon, tolM, body: MapBody = "earth"): AtlasPlace | null {
      if (body === "edmunds") return null;
      const f = g
        .pick(lat, lon, tolM, 8, body)
        .find((x) => objects || !SHIPPED.has(g.sources.get(g.layers.get(x.layerId)?.sourceId ?? "")?.url ?? ""));
      if (!f) return null;
      g.select(f.id);
      const at = g.anchorOf(f) ?? [lat, lon];
      const src = g.sources.get(g.layers.get(f.layerId)?.sourceId ?? "");
      return {
        body,
        lat: f.geom?.type === "Point" ? at[0] : lat,
        lon: f.geom?.type === "Point" ? at[1] : lon,
        name: featureName(f.name ?? "") || "—",
        detail: [f.description, ...Object.entries(f.props).map(([k, v]) => `${k}: ${v}`), src ? `(${src.title})` : ""]
          .filter(Boolean)
          .join(" · ")
          .slice(0, 400),
        kind: "point",
      };
    },
    onChange: (f) => g.on(() => f()),
    objects: {
      any: (body: MapBody = "earth") => {
        for (const s of body === "edmunds" ? [] : g.bodySources(body)) if (SHIPPED.has(s.url)) return true;
        return false;
      },
      get on() {
        return objects;
      },
      set on(v: boolean) {
        objects = v;
      },
    },
  };
}
