#!/usr/bin/env bun
// PLAN-LUXEMBOURG-AAA LU-5 — offline builder converting ACT Luxembourg BD-L-Bati3D 2023 footprints / LOD 2.2
// (GeoJSON in EPSG:2169 or WGS84) into content-addressed z 15 KBC1 building cells for samlepirate.org/data/lux/buildings/.
//
// Usage:
//   bun scripts/build-lux-buildings.ts --input bati3d-2023.geojson --out ./out/lux [--manifest assets/lux/manifest.json]

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lurefToWgs84 } from "../src/system/cog";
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
    console.error("Usage: bun scripts/build-lux-buildings.ts --input <file.geojson> --out <dir> [--manifest <path>]");
    process.exit(1);
  }

  const gj = JSON.parse(readFileSync(input, "utf8")) as {
    features?: {
      id?: string | number;
      geometry?: { type?: string; coordinates?: unknown };
      properties?: Record<string, unknown>;
    }[];
  };
  const byCell = new Map<string, LuxBuildingInput[]>();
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
    const eave = Number(p.hauteur ?? p.height ?? p.eave_height ?? p.z_eave ?? 6);
    const roof = Number(p.roof_height ?? p.h_toit ?? 0);
    const groundMsl = p.z_sol !== undefined ? Number(p.z_sol) : p.ground !== undefined ? Number(p.ground) : undefined;
    for (const rawRing of rings) {
      if (!rawRing || rawRing.length < 3) continue;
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
        id: String(p.id ?? p.gml_id ?? f.id ?? idx++),
        ring,
        groundMsl: Number.isFinite(groundMsl) ? groundMsl : undefined,
        eave: Number.isFinite(eave) && eave > 1.5 ? eave : 6,
        roof: Number.isFinite(roof) && roof > 0 ? roof : 0,
      });
    }
  }

  const bldOut = join(outDir, "buildings");
  mkdirSync(bldOut, { recursive: true });
  const manifest: LuxManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  let totalBld = 0,
    totalBytes = 0;

  for (const [k, list] of byCell) {
    const [cx, cy] = k.split("/").map(Number) as [number, number];
    // (EGM2008 geoid in Luxembourg is ~48.0 m if geoid grid not loaded in CLI)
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
