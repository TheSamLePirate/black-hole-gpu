// Vector tiles include large name and tag dictionaries unrelated to the
// infrastructure we draw. Read only the requested layer with Mapbox's usual decoder.
import { VectorTileLayer } from "@mapbox/vector-tile";
import { TileReader } from "./tile-reader";

export function mvtLayer(bytes: Uint8Array | ArrayBuffer, name: string): VectorTileLayer | undefined {
  const p = new TileReader(bytes);
  let result: VectorTileLayer | undefined;
  while (p.pos < p.length) {
    const tag = p.readVarint();
    if (tag !== 26) {
      p.skip(tag);
      continue;
    }
    const size = p.readVarint();
    const start = p.pos,
      end = start + size;
    if (end > p.length) throw new Error("Truncated vector tile layer");
    // Layer.name may follow the features. Skipping a length-delimited field is O(1).
    while (p.pos < end) {
      const field = p.readVarint();
      if (field !== 10) {
        p.skip(field);
        continue;
      }
      if (p.readString() === name) {
        p.pos = start;
        const layer = new VectorTileLayer(p, end);
        if (layer.length) result = layer;
      }
      break;
    }
    p.pos = end;
  }
  return result;
}

import { lineVolts, PYLON_MIN_VOLTS } from "./pylons";
import { turbineOf } from "./turbines";

type Point = { x: number; y: number };
type Infrastructure = Array<
  { extent: number; volts: number; lines: Point[][] } | { extent: number; point: Point; hub: number; rotor: number }
>;

// Only source-space coordinates and dimensions survive a change of scene.
// Holding a VectorTileFeature would retain the entire decompressed base tile.
export function infrastructureTile(raw: Uint8Array): Infrastructure {
  const layer = mvtLayer(raw, "infrastructure");
  const out: Infrastructure = [];
  if (!layer) return out;
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i),
      extent = f.extent;
    if (f.type === 2 && f.properties.class === "power_line") {
      let tags: Record<string, unknown> = {};
      try {
        tags = JSON.parse(String(f.properties.source_tags ?? "{}"));
      } catch {
        /* no voltage */
      }
      const volts = lineVolts(tags);
      if (volts >= PYLON_MIN_VOLTS) out.push({ extent, volts, lines: f.loadGeometry() });
    } else if (f.type === 1 && f.properties.class === "generator") {
      const turbine = turbineOf(f.properties, 0, 0);
      if (!turbine) continue;
      const point = f.loadGeometry()[0]?.[0];
      if (point) out.push({ extent, point, hub: turbine.hub, rotor: turbine.rotor });
    }
  }
  return out;
}

// Bound both many empty tiles and long power lines. Never cache a failed read.
export class InfrastructureCache {
  private entries = new Map<string, { features: Infrastructure; cost: number }>();
  private used = 0;
  constructor(private limit = 65536) {}
  async read(key: string, load: () => Promise<Uint8Array | null>) {
    const hit = this.entries.get(key);
    if (hit) {
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.features;
    }
    const raw = await load();
    const features = raw ? infrastructureTile(raw) : [];
    let cost = 256;
    for (const f of features) {
      cost += 4;
      if ("lines" in f) for (const l of f.lines) cost += l.length + 2;
    }
    if (cost <= this.limit && !this.entries.has(key)) {
      this.entries.set(key, { features, cost });
      this.used += cost;
      for (const [k, v] of this.entries) {
        if (this.used <= this.limit) break;
        this.entries.delete(k);
        this.used -= v.cost;
      }
    }
    return features;
  }
}

// A single immutable payload is shared by the road, inland water, sea and
// bridge masks. Never cache by coordinates: a fresh tile means fresh layers.
// Cache misses too, especially common for waterways. Lifetime follows the bytes.
type TileBytes = Uint8Array | ArrayBuffer;
const layersByPayload = new WeakMap<TileBytes, Map<string, VectorTileLayer | undefined>>();
export function maskLayer(raw: TileBytes, name: "water" | "waterway" | "transportation" | "landcover") {
  let layers = layersByPayload.get(raw);
  if (!layers) {
    layers = new Map();
    layersByPayload.set(raw, layers);
  }
  if (!layers.has(name)) layers.set(name, mvtLayer(raw, name));
  return layers.get(name);
}
