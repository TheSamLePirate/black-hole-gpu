#!/usr/bin/env bun
// PLAN-LUXEMBOURG-AAA LU-4 — offline builder converting ACT Luxembourg LiDAR 2024 tree centroids
// (GeoPackage SQLite or GeoJSON) into content-addressed z 15 KFC1 forest cells for samlepirate.org/data/lux/trees/.
//
// Usage:
//   bun scripts/build-lux-trees.ts --input lidar-2024-arbres.gpkg --out ./out/lux [--manifest assets/lux/manifest.json]

import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lurefToWgs84 } from "../src/system/cog";
import { type LuxManifest, luxCellFilename } from "../src/system/lux-manifest";
import { buildLuxForestCell, type LuxTreeRecord, luxCellOf } from "../src/system/lux-trees";

/** Parse GeoPackage binary header + WKB Point (EPSG:2169 or EPSG:4326) -> [x, y] */
function parseGpkgPoint(blob: Uint8Array): [number, number] | null {
  if (blob.byteLength < 29 || blob[0] !== 0x47 || blob[1] !== 0x50) return null; // "GP"
  const flags = blob[3]!;
  const envType = (flags >> 1) & 0x07;
  const envBytes = envType === 0 ? 0 : envType === 1 ? 32 : envType === 2 || envType === 3 ? 48 : envType === 4 ? 64 : 0;
  const wkbOff = 8 + envBytes;
  if (wkbOff + 21 > blob.byteLength) return null;
  const dv = new DataView(blob.buffer, blob.byteOffset + wkbOff);
  const le = dv.getUint8(0) === 1;
  const x = dv.getFloat64(5, le);
  const y = dv.getFloat64(13, le);
  return [x, y];
}

function classifyKind(raw: unknown, h: number): LuxTreeRecord["kind"] {
  if (h < 4) return "shrub";
  const s = String(raw ?? "").toLowerCase();
  if (s.includes("conif") || s.includes("resineux") || s.includes("résineux") || s === "2") return "conifer";
  return "broadleaf";
}

function main() {
  const args = process.argv.slice(2);
  const arg = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const input = arg("--input");
  const outDir = arg("--out") ?? "out/lux";
  const manifestPath = arg("--manifest") ?? "assets/lux/manifest.json";
  if (!input) {
    console.error("Usage: bun scripts/build-lux-trees.ts --input <file.gpkg|file.geojson> --out <dir> [--manifest <path>]");
    process.exit(1);
  }

  const byCell = new Map<string, LuxTreeRecord[]>();
  const addTree = (t: LuxTreeRecord) => {
    const [cx, cy] = luxCellOf(t.lat, t.lon);
    const k = `${cx}/${cy}`;
    let arr = byCell.get(k);
    if (!arr) {
      arr = [];
      byCell.set(k, arr);
    }
    arr.push(t);
  };

  if (input.endsWith(".gpkg")) {
    const db = new Database(input, { readonly: true });
    const tables = db.query("SELECT table_name, column_name, srs_id FROM gpkg_geometry_columns").all() as {
      table_name: string;
      column_name: string;
      srs_id: number;
    }[];
    const tbl = tables[0];
    if (!tbl) throw new Error("No geometry table in GeoPackage");
    const rows = db.query(`SELECT "${tbl.column_name}" AS geom, tree_height, tree_type FROM "${tbl.table_name}"`).all() as {
      geom: Uint8Array;
      tree_height: number;
      tree_type: unknown;
    }[];
    for (const r of rows) {
      const pt = parseGpkgPoint(r.geom);
      if (!pt) continue;
      const [lat, lon] = tbl.srs_id === 2169 ? lurefToWgs84(pt[0], pt[1]) : [pt[1], pt[0]];
      const h = Number(r.tree_height);
      if (!Number.isFinite(h) || h < 1.5) continue;
      addTree({ lat, lon, height: h, kind: classifyKind(r.tree_type, h) });
    }
    db.close();
  } else {
    const gj = JSON.parse(readFileSync(input, "utf8")) as {
      features?: { geometry?: { coordinates?: number[] }; properties?: Record<string, unknown> }[];
    };
    for (const f of gj.features ?? []) {
      const c = f.geometry?.coordinates;
      if (!c || c.length < 2) continue;
      const [lon, lat] = c[0]! > 1000 ? lurefToWgs84(c[0]!, c[1]!).reverse() : [c[0]!, c[1]!];
      const h = Number(f.properties?.tree_height ?? f.properties?.height ?? 0);
      if (!Number.isFinite(h) || h < 1.5) continue;
      addTree({ lat: lat!, lon: lon!, height: h, kind: classifyKind(f.properties?.tree_type, h) });
    }
  }

  const treesOut = join(outDir, "trees");
  mkdirSync(treesOut, { recursive: true });
  const manifest: LuxManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  let totalTrees = 0,
    totalBytes = 0;

  for (const [k, list] of byCell) {
    const [cx, cy] = k.split("/").map(Number) as [number, number];
    const buf = buildLuxForestCell(cx, cy, list);
    const hasher = new Bun.CryptoHasher("sha256");
    hasher.update(new Uint8Array(buf));
    const hash = hasher.digest("hex").slice(0, 8);
    const file = luxCellFilename(cx, cy, hash, "kfc");
    writeFileSync(join(treesOut, file), new Uint8Array(buf));
    manifest.trees[k] = { file, hash, bytes: buf.byteLength, count: list.length };
    totalTrees += list.length;
    totalBytes += buf.byteLength;
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`LU-4: wrote ${byCell.size} tree cells (${totalTrees} trees, ${(totalBytes / 1e6).toFixed(2)} MB) -> ${treesOut}`);
}

if (import.meta.main) main();
