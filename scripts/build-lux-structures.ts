#!/usr/bin/env bun
// PLAN-LUXEMBOURG-AAA LU-6 — offline builder for Luxembourg 3D structures (high-voltage power lines & catenaries
// as visual decor — no collision, per Sam's decision 25 Nov 2026 — and bridges) into content-addressed z 15 cells
// for samlepirate.org/data/lux/structures/.
//
// Usage:
//   bun scripts/build-lux-structures.ts --input ht-lines.geojson --out ./out/lux [--manifest assets/lux/manifest.json]

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lurefToWgs84 } from "../src/system/cog";
import { type LuxManifest, luxCellFilename } from "../src/system/lux-manifest";
import { luxCellOf } from "../src/system/lux-trees";

export interface LuxLineSpan {
  kind: "hv" | "catenary";
  /** WGS84 [lon, lat, zMsl] vertices */
  points: [number, number, number][];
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

  const gj = JSON.parse(readFileSync(input, "utf8")) as {
    features?: { geometry?: { type?: string; coordinates?: unknown } }[];
  };
  const byCell = new Map<string, LuxLineSpan[]>();
  for (const f of gj.features ?? []) {
    const g = f.geometry;
    if (!g) continue;
    const lines: number[][][] =
      g.type === "LineString" ? [g.coordinates as number[][]] : g.type === "MultiLineString" ? (g.coordinates as number[][][]) : [];
    for (const line of lines) {
      if (line.length < 2) continue;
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
