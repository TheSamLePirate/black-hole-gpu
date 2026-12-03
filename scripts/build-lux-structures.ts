#!/usr/bin/env bun
// PLAN-LUXEMBOURG-AAA LU-6 — offline builder for Luxembourg 3D structures (high-voltage power lines & catenaries
// as visual decor — no collision, per Sam's decision 25 Nov 2026 — and bridges) into content-addressed z 15 cells
// for samlepirate.org/data/lux/structures/.
//
// Usage:
//   bun scripts/build-lux-structures.ts --input act2019-powerlines-insertlines.gpkg --out ./out/lux [--manifest assets/lux/manifest.json]

import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lurefToWgs84 } from "../src/system/cog";
import { type LuxManifest, luxCellFilename } from "../src/system/lux-manifest";
import { luxCellOf } from "../src/system/lux-trees";

export interface LuxLineSpan {
  kind: "hv" | "catenary";
  /** WGS84 [lon, lat, zMslOrAgl] vertices */
  points: [number, number, number][];
}

/** Parse GeoPackage binary header + WKB LineString / MultiLineString (2D or 3D) -> array of lines [x, y, z?][]. */
function parseGpkgLines(blob: Uint8Array, defaultZ: number): number[][][] {
  if (blob.byteLength < 16 || blob[0] !== 0x47 || blob[1] !== 0x50) return [];
  const flags = blob[3]!;
  const envType = (flags >> 1) & 0x07;
  const envBytes = envType === 0 ? 0 : envType === 1 ? 32 : envType === 2 || envType === 3 ? 48 : envType === 4 ? 64 : 0;
  let off = 8 + envBytes;
  const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const out: number[][][] = [];

  const readLine = (): void => {
    if (off + 9 > blob.byteLength) return;
    const le = dv.getUint8(off) === 1;
    const rawType = dv.getUint32(off + 1, le);
    const geomType = rawType % 1000;
    const hasZ = Math.floor(rawType / 1000) === 1 || Math.floor(rawType / 1000) === 3 || (rawType & 0x80000000) !== 0;
    const hasM = Math.floor(rawType / 1000) === 2 || Math.floor(rawType / 1000) === 3 || (rawType & 0x40000000) !== 0;
    const stride = (2 + (hasZ ? 1 : 0) + (hasM ? 1 : 0)) * 8;
    off += 5;
    if (geomType === 2) {
      const nPts = dv.getUint32(off, le);
      off += 4;
      const pts: number[][] = [];
      for (let i = 0; i < nPts; i++) {
        const x = dv.getFloat64(off, le);
        const y = dv.getFloat64(off + 8, le);
        const z = hasZ ? dv.getFloat64(off + 16, le) : defaultZ;
        pts.push([x, y, z]);
        off += stride;
      }
      if (pts.length >= 2) out.push(pts);
    } else if (geomType === 5) {
      const nLines = dv.getUint32(off, le);
      off += 4;
      for (let l = 0; l < nLines; l++) readLine();
    }
  };
  readLine();
  return out;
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
  const kind = (arg("--kind") === "catenary" ? "catenary" : "hv") as "hv" | "catenary";
  if (!input) {
    console.error("Usage: bun scripts/build-lux-structures.ts --input <file.geojson> --out <dir> [--kind hv|catenary]");
    process.exit(1);
  }

  const byCell = new Map<string, LuxLineSpan[]>();
  const addLine = (line: number[][]) => {
    if (line.length < 2) return;
    const pts: [number, number, number][] = line.map(([x, y, z]) => {
      if (Math.abs(x!) > 180 || Math.abs(y!) > 90) {
        const [lat, lon] = lurefToWgs84(x!, y!);
        return [lon, lat, Number(z ?? 0)];
      }
      return [x!, y!, Number(z ?? 0)];
    });
    const mid = pts[Math.floor(pts.length / 2)]!;
    const [cx, cy] = luxCellOf(mid[1], mid[0]);
    const k = `${cx}/${cy}`;
    let arr = byCell.get(k);
    if (!arr) {
      arr = [];
      byCell.set(k, arr);
    }
    arr.push({ kind, points: pts });
  };

  if (input.endsWith(".gpkg")) {
    const db = new Database(input, { readonly: true });
    const tables = db.query("SELECT table_name, column_name, geometry_type_name FROM gpkg_geometry_columns").all() as {
      table_name: string;
      column_name: string;
      geometry_type_name: string;
    }[];
    const tbl = tables.find((t) => t.geometry_type_name.toUpperCase().includes("LINE")) ?? tables[0];
    if (!tbl) throw new Error("No line geometry table in GeoPackage");
    const cols = (db.query(`PRAGMA table_info("${tbl.table_name}")`).all() as { name: string }[]).map((c) => c.name);
    const hCol = cols.find((c) => /height/i.test(c));
    const sel = hCol ? `"${tbl.column_name}" AS geom, "${hCol}" AS h` : `"${tbl.column_name}" AS geom, 0 AS h`;
    const rows = db.query(`SELECT ${sel} FROM "${tbl.table_name}"`).all() as { geom: Uint8Array; h: number }[];
    db.close();
    for (const r of rows) {
      const dz = Number.isFinite(Number(r.h)) ? Number(r.h) : 0;
      for (const line of parseGpkgLines(r.geom, dz)) addLine(line);
    }
  } else {
    const gj = JSON.parse(readFileSync(input, "utf8")) as {
      features?: { geometry?: { type?: string; coordinates?: unknown } }[];
    };
    for (const f of gj.features ?? []) {
      const g = f.geometry;
      if (!g) continue;
      const lines: number[][][] =
        g.type === "LineString" ? [g.coordinates as number[][]] : g.type === "MultiLineString" ? (g.coordinates as number[][][]) : [];
      for (const line of lines) addLine(line);
    }
  }

  const outSub = join(outDir, "structures");
  mkdirSync(outSub, { recursive: true });
  const manifest: LuxManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  let totalBytes = 0;
  for (const [k, spans] of byCell) {
    const [cx, cy] = k.split("/").map(Number) as [number, number];
    const data = new TextEncoder().encode(JSON.stringify({ version: 1, spans }));
    const hasher = new Bun.CryptoHasher("sha256");
    hasher.update(data);
    const hash = hasher.digest("hex").slice(0, 8);
    const file = luxCellFilename(cx, cy, hash, "json");
    writeFileSync(join(outSub, file), data);
    manifest.structures[k] = { file, hash, bytes: data.byteLength, count: spans.length };
    totalBytes += data.byteLength;
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`LU-6: wrote ${byCell.size} structure cells (${(totalBytes / 1e6).toFixed(2)} MB) -> ${outSub}`);
}

if (import.meta.main) main();
