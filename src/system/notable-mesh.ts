// (3 Dec 2026 — Sam: « enrichis les modèles des ponts importants de Luxembourg ») The famous bridges' surveyed meshes: in place of the
// catalogue's parametric structure (bridge-notable.ts notableParts: a girder, piers, one arch), a bridge's own 3D model where a public
// survey publishes one — the Luxembourg Administration du cadastre et de la topographie's LOD3 bridges (ACT 2019, CityGML, CC0;
// scripts/build-lux-bridges.ts): the Pont Adolphe's twin arches, its side arches, its arcades over the piers, its balustrades and its
// suspended cycle footbridge; the Passerelle's arcades; the Pont Rouge's inclined struts and glass screens.
//
// The asset (KNM1, little-endian): its bridges, each its catalogue id, an origin (lat, lon [°]) and its pieces. A piece is one paint's
// triangles within one contact box: the box an oriented rectangle in plan (four corners, east/north [m] from the origin) between a
// bottom and a top over the mean sea level [m]; its vertices east/north [m] from the origin, height over the mean sea level [m]. The
// plan offsets are the script's flat map of the origin's tangent (`metresPerDegree`): the same constants both ways — exact.
// The drivable deck stays the catalogue's (scenery-worker.ts deckBridge): the survey's roadway is cut out of the mesh where the
// catalogue's deck lies, and the contact boxes under that deck end 0.6 m under its top (the walker and the cars stand on the deck).
//
// Data: © ACT Luxembourg — Modèles 3D des ponts (LOD3, 2019), CC0, data.public.lu.

import { WGS84_A, WGS84_F } from "./ellipsoid";
import type { Vec3 } from "../physics";

export const NOTABLE_MESH_MAGIC = 0x314d4e4b; // "KNM1"

export interface NotableMeshPiece {
  paint: number;
  /** the contact box's plan: four corners [east, north] from the origin [m] */
  ring: [number, number][];
  /** the box's bottom and top over the mean sea level [m] */
  bottom: number;
  top: number;
  /** east, north from the origin [m], height over the mean sea level [m] — packed by three */
  positions: Float32Array;
  triangles: Uint32Array;
}

export interface NotableMesh {
  id: string;
  lat: number;
  lon: number;
  pieces: NotableMeshPiece[];
}

/** the flat map's metres per degree of latitude and of longitude at a latitude [°] (WGS84: the meridian's and the parallel's radii) */
export function metresPerDegree(latDeg: number): [number, number] {
  const e2 = WGS84_F * (2 - WGS84_F);
  const s = Math.sin((latDeg * Math.PI) / 180);
  const w = Math.sqrt(1 - e2 * s * s);
  const M = (WGS84_A * (1 - e2)) / (w * w * w);
  const N = WGS84_A / w;
  return [(M * Math.PI) / 180, (N * Math.cos((latDeg * Math.PI) / 180) * Math.PI) / 180];
}

/** the asset's bridges (throws on a wrong magic or a truncated file) */
export function parseNotableMeshes(buf: ArrayBuffer): NotableMesh[] {
  const v = new DataView(buf);
  let o = 0;
  const u32 = () => {
    const x = v.getUint32(o, true);
    o += 4;
    return x;
  };
  const f32 = () => {
    const x = v.getFloat32(o, true);
    o += 4;
    return x;
  };
  const f64 = () => {
    const x = v.getFloat64(o, true);
    o += 8;
    return x;
  };
  if (u32() !== NOTABLE_MESH_MAGIC) throw new Error("not a KNM1 notable mesh asset");
  const n = u32();
  const out: NotableMesh[] = [];
  for (let b = 0; b < n; b++) {
    const idLen = u32();
    const id = new TextDecoder().decode(new Uint8Array(buf, o, idLen));
    o += (idLen + 3) & ~3;
    const lat = f64(),
      lon = f64();
    const np = u32();
    const pieces: NotableMeshPiece[] = [];
    for (let k = 0; k < np; k++) {
      const paint = u32();
      const ring: [number, number][] = [];
      for (let c = 0; c < 4; c++) ring.push([f32(), f32()]);
      const bottom = f32(),
        top = f32();
      const nv = u32(),
        nt = u32();
      const positions = new Float32Array(buf.slice(o, o + nv * 12));
      o += nv * 12;
      const triangles = new Uint32Array(buf.slice(o, o + nt * 12));
      o += nt * 12;
      pieces.push({ paint, ring, bottom, top, positions, triangles });
    }
    out.push({ id, lat, lon, pieces });
  }
  if (o !== buf.byteLength) throw new Error(`KNM1: ${buf.byteLength - o} bytes left over`);
  return out;
}

/** the asset written (scripts/build-lux-bridges.ts) */
export function writeNotableMeshes(list: NotableMesh[]): Uint8Array {
  let size = 8;
  for (const m of list) {
    size += 4 + ((new TextEncoder().encode(m.id).length + 3) & ~3) + 16 + 4;
    for (const p of m.pieces) size += 4 + 32 + 8 + 8 + p.positions.length * 4 + p.triangles.length * 4;
  }
  const buf = new ArrayBuffer(size);
  const v = new DataView(buf);
  let o = 0;
  const u32 = (x: number) => {
    v.setUint32(o, x, true);
    o += 4;
  };
  const f32 = (x: number) => {
    v.setFloat32(o, x, true);
    o += 4;
  };
  u32(NOTABLE_MESH_MAGIC);
  u32(list.length);
  for (const m of list) {
    const id = new TextEncoder().encode(m.id);
    u32(id.length);
    new Uint8Array(buf, o, id.length).set(id);
    o += (id.length + 3) & ~3;
    v.setFloat64(o, m.lat, true);
    v.setFloat64(o + 8, m.lon, true);
    o += 16;
    u32(m.pieces.length);
    for (const p of m.pieces) {
      u32(p.paint);
      for (const [e, n] of p.ring) {
        f32(e);
        f32(n);
      }
      f32(p.bottom);
      f32(p.top);
      u32(p.positions.length / 3);
      u32(p.triangles.length / 3);
      new Float32Array(buf, o, p.positions.length).set(p.positions);
      o += p.positions.length * 4;
      new Uint32Array(buf, o, p.triangles.length).set(p.triangles);
      o += p.triangles.length * 4;
    }
  }
  return new Uint8Array(buf);
}

/** a scene-built piece: its mesh, its footprint ring and its box in the scene's frame, its paint (scenery-worker.ts addSolid) */
export interface PlacedPiece {
  positions: number[];
  triangles: number[];
  ring: Vec3[];
  bottom: number;
  top: number;
  paint: number;
}

/**
 * A surveyed bridge's pieces in the scene's frame: each vertex's place (the flat map back to latitude and longitude, its height over
 * the sea plus the geoid's N there) through `local`; the box's bottom and top at its centre's. WGS84 everywhere.
 */
export function placeNotableMesh(
  m: NotableMesh,
  local: (lat: number, lon: number, h: number) => Vec3,
  geoid: (lat: number, lon: number) => number,
): PlacedPiece[] {
  const [kLat, kLon] = metresPerDegree(m.lat);
  const N0 = geoid(m.lat, m.lon);
  // (the geoid's slope over a few hundred metres: its N at the origin and its gradient, not a lookup a vertex)
  const dNe = (geoid(m.lat, m.lon + 0.01) - N0) / (0.01 * kLon),
    dNn = (geoid(m.lat + 0.01, m.lon) - N0) / (0.01 * kLat);
  const place = (e: number, n: number, h: number) => local(m.lat + n / kLat, m.lon + e / kLon, h + N0 + dNe * e + dNn * n);
  const out: PlacedPiece[] = [];
  for (const p of m.pieces) {
    const positions: number[] = new Array(p.positions.length);
    for (let i = 0; i < p.positions.length; i += 3) {
      const q = place(p.positions[i]!, p.positions[i + 1]!, p.positions[i + 2]!);
      positions[i] = q[0];
      positions[i + 1] = q[1];
      positions[i + 2] = q[2];
    }
    const ring = p.ring.map(([e, n]) => {
      const q = place(e, n, 0);
      return [q[0], q[1], 0] as Vec3;
    });
    ring.push(ring[0]!);
    const ce = (p.ring[0]![0] + p.ring[2]![0]) / 2,
      cn = (p.ring[0]![1] + p.ring[2]![1]) / 2;
    out.push({
      positions,
      triangles: Array.from(p.triangles),
      ring,
      bottom: place(ce, cn, p.bottom)[2],
      top: place(ce, cn, p.top)[2],
      paint: p.paint,
    });
  }
  return out;
}
