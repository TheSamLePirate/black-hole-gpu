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
import { LuxForestCellAccumulator, type LuxTreeRecord, luxCellOf } from "../src/system/lux-trees";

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
  if (s.includes("conif") || s.includes("evergreen") || s.includes("resineux") || s.includes("résineux") || s === "2") return "conifer";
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

  const byCell = new Map<string, LuxForestCellAccumulator>();
  let streamed = 0;
  const t0 = performance.now();
  const addTree = (lat: number, lon: number, height: number, kind: LuxTreeRecord["kind"]) => {
    if (!Number.isFinite(height) || height < 1.5) return;
    const [cx, cy] = luxCellOf(lat, lon);
    const k = `${cx}/${cy}`;
    let acc = byCell.get(k);
    if (!acc) {
      acc = new LuxForestCellAccumulator(cx, cy);
      byCell.set(k, acc);
    }
    acc.add(lat, lon, height, kind);
    streamed++;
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
    const cols = (db.query(`PRAGMA table_info("${tbl.table_name}")`).all() as { name: string }[]).map((c) => c.name);
    const hCol = cols.find((c) => /^(tree_height|height|h_tree|z_max|hauteur)$/i.test(c)) ?? cols.find((c) => /height/i.test(c));
    const tCol = cols.find((c) => /^(tree_type|type|species|classe|class)$/i.test(c)) ?? cols.find((c) => /type/i.test(c));
    if (!hCol) throw new Error(`No height column in ${tbl.table_name} (cols: ${cols.join(", ")})`);
    const hasLurefCols = cols.includes("luref_x") && cols.includes("luref_y");
    const sel = hasLurefCols
      ? `luref_x AS lx, luref_y AS ly, "${hCol}" AS h${tCol ? `, "${tCol}" AS tp` : ", NULL AS tp"}`
      : `"${tbl.column_name}" AS geom, "${hCol}" AS h${tCol ? `, "${tCol}" AS tp` : ", NULL AS tp"}`;
    const stmt = db.query(`SELECT ${sel} FROM "${tbl.table_name}"`);
    let rows = 0;
    for (const r of stmt.iterate() as Iterable<{ geom?: Uint8Array; lx?: unknown; ly?: unknown; h: unknown; tp: unknown }>) {
      rows++;
      let lat: number, lon: number;
      if (hasLurefCols) {
        const ex = Number(r.lx);
        const ny = Number(r.ly);
        if (!Number.isFinite(ex) || !Number.isFinite(ny)) continue;
        [lat, lon] = lurefToWgs84(ex, ny);
      } else {
        const pt = r.geom ? parseGpkgPoint(r.geom) : null;
        if (!pt) continue;
        [lat, lon] = tbl.srs_id === 2169 ? lurefToWgs84(pt[0], pt[1]) : [pt[1], pt[0]];
      }
      const h = Number(r.h);
      if (!Number.isFinite(h) || h < 1.5) continue;
      addTree(lat, lon, h, classifyKind(r.tp, h));
      if (rows % 1_000_000 === 0) {
        console.log(
          `LU-4: ${(rows / 1e6).toFixed(1)}M rows -> ${streamed} trees in ${byCell.size} cells (${((performance.now() - t0) / 1000).toFixed(1)}s)`,
        );
      }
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
      addTree(lat!, lon!, h, classifyKind(f.properties?.tree_type, h));
    }
  }

  const treesOut = join(outDir, "trees");
  mkdirSync(treesOut, { recursive: true });
  const manifest: LuxManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  let totalTrees = 0,
    totalBytes = 0;

  for (const k of [...byCell.keys()].sort()) {
    const acc = byCell.get(k)!;
    if (!acc.count) continue;
    const buf = acc.encode();
    const hasher = new Bun.CryptoHasher("sha256");
    hasher.update(new Uint8Array(buf));
    const hash = hasher.digest("hex").slice(0, 8);
    const file = luxCellFilename(acc.x, acc.y, hash, "kfc");
    writeFileSync(join(treesOut, file), new Uint8Array(buf));
    manifest.trees[k] = { file, hash, bytes: buf.byteLength, count: acc.count };
    totalTrees += acc.count;
    totalBytes += buf.byteLength;
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
  console.log(
    `LU-4 DONE in ${elapsed}s: wrote ${byCell.size} tree cells (${totalTrees} trees, ${(totalBytes / 1e6).toFixed(2)} MB) -> ${treesOut}`,
  );
}

if (import.meta.main) main();
