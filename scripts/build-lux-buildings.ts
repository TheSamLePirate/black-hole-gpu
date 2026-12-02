#!/usr/bin/env bun
// PLAN-LUXEMBOURG-AAA LU-5 — offline builder converting ACT Luxembourg BD-L-Bati3D 2023v2 footprints
// (GeoPackage .gpkg via bun:sqlite OR GeoJSON, EPSG:2169 or WGS84) into content-addressed z 15 KBC1 building cells
// for samlepirate.org/data/lux/buildings/. Optionally samples MNS_Lidar2024.tif COG for exact building heights
// (MNS - zmin) when footprints lack an explicit height attribute.
//
// Usage:
//   bun scripts/build-lux-buildings.ts --input ACT2023v2_Buildings3d_Footprints.gpkg --out ./out/lux \
//     [--commune Luxembourg] [--with-mns] [--manifest assets/lux/manifest.json]

import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lurefToWgs84, luxMnsCog, wgs84ToLuref } from "../src/system/cog";
import { geoidDeg } from "../src/system/geoid-grid";
import { buildLuxBuildingCell, type LuxBuildingInput } from "../src/system/lux-buildings";
import { type LuxManifest, luxCellFilename } from "../src/system/lux-manifest";
import { luxCellOf } from "../src/system/lux-trees";

function toWgs84Ring(coords: number[][]): [number, number][] {
  return coords.map(([x, y]) => {
    if (Math.abs(x!) > 180 || Math.abs(y!) > 90) {
      const [lat, lon] = lurefToWgs84(x!, y!);
      return [lon, lat];
    }
    return [x!, y!];
  });
}

/** Parse GeoPackage binary header + WKB Polygon / MultiPolygon -> outer rings as [x, y][]. */
function parseGpkgPolygons(blob: Uint8Array): number[][][] {
  if (blob.byteLength < 16 || blob[0] !== 0x47 || blob[1] !== 0x50) return [];
  const flags = blob[3]!;
  const envType = (flags >> 1) & 0x07;
  const envBytes = envType === 0 ? 0 : envType === 1 ? 32 : envType === 2 || envType === 3 ? 48 : envType === 4 ? 64 : 0;
  let off = 8 + envBytes;
  const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const out: number[][][] = [];

  const readPoly = (): void => {
    if (off + 9 > blob.byteLength) return;
    const le = dv.getUint8(off) === 1;
    const rawType = dv.getUint32(off + 1, le);
    const geomType = rawType % 1000;
    const hasZ = Math.floor(rawType / 1000) === 1 || Math.floor(rawType / 1000) === 3 || (rawType & 0x80000000) !== 0;
    const hasM = Math.floor(rawType / 1000) === 2 || Math.floor(rawType / 1000) === 3 || (rawType & 0x40000000) !== 0;
    const stride = (2 + (hasZ ? 1 : 0) + (hasM ? 1 : 0)) * 8;
    off += 5;
    if (geomType === 3) {
      const nRings = dv.getUint32(off, le);
      off += 4;
      for (let r = 0; r < nRings; r++) {
        const nPts = dv.getUint32(off, le);
        off += 4;
        const pts: number[][] = [];
        for (let i = 0; i < nPts; i++) {
          pts.push([dv.getFloat64(off, le), dv.getFloat64(off + 8, le)]);
          off += stride;
        }
        if (r === 0 && pts.length >= 3) out.push(pts);
      }
    } else if (geomType === 6) {
      const nPolys = dv.getUint32(off, le);
      off += 4;
      for (let p = 0; p < nPolys; p++) readPoly();
    }
  };
  readPoly();
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const arg = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const has = (name: string) => args.includes(name);
  const input = arg("--input");
  const outDir = arg("--out") ?? "out/lux";
  const manifestPath = arg("--manifest") ?? "assets/lux/manifest.json";
  const commune = arg("--commune");
  const bboxStr = arg("--bbox");
  const limit = arg("--limit") ? Number(arg("--limit")) : undefined;
  const withMns = has("--with-mns");
  if (!input) {
    console.error("Usage: bun scripts/build-lux-buildings.ts --input <file.gpkg|file.geojson> --out <dir> [--commune <name>] [--with-mns]");
    process.exit(1);
  }

  const byCell = new Map<string, LuxBuildingInput[]>();
  const addPoly = (id: string, rawRing: number[][], groundMsl: number | undefined, eave: number, roof: number) => {
    if (rawRing.length < 3) return;
    const ring = toWgs84Ring(rawRing);
    const lat = ring.reduce((s, v) => s + v[1], 0) / ring.length;
    const lon = ring.reduce((s, v) => s + v[0], 0) / ring.length;
    const [cx, cy] = luxCellOf(lat, lon);
    const k = `${cx}/${cy}`;
    let arr = byCell.get(k);
    if (!arr) {
      arr = [];
      byCell.set(k, arr);
    }
    arr.push({
      id,
      ring,
      groundMsl: Number.isFinite(groundMsl) ? groundMsl : undefined,
      eave: Number.isFinite(eave) && eave > 1.5 ? eave : 7,
      roof: Number.isFinite(roof) && roof > 0 ? roof : 0,
    });
  };

  if (input.endsWith(".gpkg")) {
    const db = new Database(input, { readonly: true });
    const tbl = db.query("SELECT table_name, column_name FROM gpkg_geometry_columns").get() as {
      table_name: string;
      column_name: string;
    };
    const lim = limit ? ` LIMIT ${limit}` : "";
    let rows: { id: number; geom: Uint8Array; buildingid: string; zmin: number }[];
    if (bboxStr) {
      const [lat0, lon0, lat1, lon1] = bboxStr.split(",").map(Number);
      const [x0, y0] = wgs84ToLuref(lat0!, lon0!);
      const [x1, y1] = wgs84ToLuref(lat1!, lon1!);
      const rtree = `rtree_${tbl.table_name}_${tbl.column_name}`;
      const sql = `SELECT b.id, b."${tbl.column_name}" AS geom, b.buildingid, b.zmin FROM "${tbl.table_name}" b JOIN "${rtree}" r ON b.id = r.id WHERE r.minx <= ? AND r.maxx >= ? AND r.miny <= ? AND r.maxy >= ?${lim}`;
      rows = db.query(sql).all(Math.max(x0, x1), Math.min(x0, x1), Math.max(y0, y1), Math.min(y0, y1)) as typeof rows;
    } else {
      const where = commune ? ` WHERE LOWER(commune) = LOWER(?)` : "";
      const sql = `SELECT id, "${tbl.column_name}" AS geom, buildingid, zmin FROM "${tbl.table_name}"${where}${lim}`;
      rows = (commune ? db.query(sql).all(commune) : db.query(sql).all()) as typeof rows;
    }
    db.close();
    let idx = 0;
    for (const r of rows) {
      for (const rawRing of parseGpkgPolygons(r.geom)) {
        addPoly(r.buildingid || String(r.id ?? idx++), rawRing, Number(r.zmin), 7, 2);
      }
    }
  } else {
    const gj = JSON.parse(readFileSync(input, "utf8")) as {
      features?: {
        id?: string | number;
        geometry?: { type?: string; coordinates?: unknown };
        properties?: Record<string, unknown>;
      }[];
    };
    let idx = 0;
    for (const f of gj.features ?? []) {
      const g = f.geometry;
      if (!g) continue;
      const rings: number[][][] =
        g.type === "Polygon"
          ? [(g.coordinates as number[][][])[0]!]
          : g.type === "MultiPolygon"
            ? (g.coordinates as number[][][][]).map((p) => p[0]!)
            : [];
      const p = f.properties ?? {};
      const eave = Number(p.hauteur ?? p.height ?? p.eave_height ?? p.z_eave ?? 7);
      const roof = Number(p.roof_height ?? p.h_toit ?? 0);
      const groundMsl = p.zmin !== undefined ? Number(p.zmin) : p.z_sol !== undefined ? Number(p.z_sol) : undefined;
      for (const rawRing of rings) addPoly(String(p.buildingid ?? p.id ?? p.gml_id ?? f.id ?? idx++), rawRing, groundMsl, eave, roof);
    }
  }

  if (withMns) {
    await luxMnsCog.init();
    let sampled = 0;
    for (const list of byCell.values()) {
      for (const b of list) {
        if (b.groundMsl === undefined) continue;
        const lat = b.ring.reduce((s, v) => s + v[1], 0) / b.ring.length;
        const lon = b.ring.reduce((s, v) => s + v[0], 0) / b.ring.length;
        const mns = await luxMnsCog.samplePoint(lat, lon, 2);
        if (Number.isFinite(mns) && mns - b.groundMsl > 2.5 && mns - b.groundMsl < 180) {
          const totalH = mns - b.groundMsl;
          b.eave = Math.max(2.5, totalH * 0.82);
          b.roof = Math.max(0, totalH * 0.18);
          sampled++;
        }
      }
    }
    console.log(`LU-5: sampled MNS_Lidar2024 heights for ${sampled} buildings`);
  }

  const bldOut = join(outDir, "buildings");
  mkdirSync(bldOut, { recursive: true });
  const manifest: LuxManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  let totalBld = 0,
    totalBytes = 0;

  for (const [k, list] of byCell) {
    const [cx, cy] = k.split("/").map(Number) as [number, number];
    const { buf, records } = buildLuxBuildingCell(cx, cy, list, (la, lo) => geoidDeg(la, lo) || 48.0);
    const hasher = new Bun.CryptoHasher("sha256");
    hasher.update(new Uint8Array(buf));
    const hash = hasher.digest("hex").slice(0, 8);
    const file = luxCellFilename(cx, cy, hash, "kbc");
    writeFileSync(join(bldOut, file), new Uint8Array(buf));
    manifest.buildings[k] = { file, hash, bytes: buf.byteLength, count: records.length };
    totalBld += records.length;
    totalBytes += buf.byteLength;
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`LU-5: wrote ${byCell.size} building cells (${totalBld} buildings, ${(totalBytes / 1e6).toFixed(2)} MB) -> ${bldOut}`);
}

if (import.meta.main) main();
