#!/usr/bin/env bun
// PLAN-LUXEMBOURG-AAA LU-5 — offline builder converting ACT Luxembourg BD-L-Bati3D 2023v2 footprints
// (GeoPackage .gpkg via bun:sqlite OR GeoJSON, EPSG:2169 or WGS84) into content-addressed z 15 KBC1 far building cells
// AND J8-8 KBM1 near mesh cells for samlepirate.org/data/lux/{buildings,meshes}/.
//
// Real ACT2023v2_Buildings3d_Footprints.gpkg schema:
//   id, geom (EPSG:2169 Polygon/MultiPolygon), buildingid, gml_id, commune, lau2, modelmodificationdate, area, zmin (MSL).
// When --with-mns is passed, fetches MNS_Lidar2024.tif at IFD 0 (0.5 m) per z 15 cell and computes footprint-wide
// percentile statistics + shared lidarRoof() for eave, roof ridge, roof shape (flat for large industrial/commercial
// halls), and materials. Uses the real EGM2008 geoid grid (assets/earth/geoid-egm2008-15.bin) — WGS84 everywhere.
// When --bbox lat0,lon0,lat1,lon1 is passed, snaps to COMPLETE z 15 cells + 100 m margin so no cell is ever partial.
//
// Usage:
//   bun scripts/build-lux-buildings.ts --input ACT2023v2_Buildings3d_Footprints.gpkg --out ./out/lux \
//     [--bbox 49.612,6.175,49.645,6.250 | --commune Luxembourg] [--with-mns] [--manifest assets/lux/manifest.json]

import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CELL_Z, cellBounds, cellOrigin, fromCell, toCell } from "../src/system/building-cells";
import { CogReader, lurefToWgs84, luxMnsCog, wgs84ToLuref } from "../src/system/cog";
import { geoidDeg, loadGeoid } from "../src/system/geoid";
import {
  buildLuxBuildingCell,
  buildLuxMeshCell,
  type LuxBuildingInput,
  maskStructures,
  measureLuxBuildingFromMns,
  type StructureBox,
} from "../src/system/lux-buildings";
import { type LuxManifest, luxCellFilename } from "../src/system/lux-manifest";
import { luxCellOf } from "../src/system/lux-trees";
import { metresPerDegree, parseNotableMeshes } from "../src/system/notable-mesh";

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

/** Polite offline Range fetch with exponential backoff on 429/5xx/transient network errors. */
async function offlineRangeFetch(url: string, start: number, end: number, signal?: AbortSignal): Promise<ArrayBuffer> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const r = await fetch(url, { headers: { Range: `bytes=${start}-${end}` }, signal });
      if (r.status === 206 || r.status === 200) return await r.arrayBuffer();
      if (r.status === 429 || r.status >= 500) {
        lastErr = new Error(`HTTP ${r.status}`);
        await Bun.sleep(250 * 2 ** attempt);
        continue;
      }
      throw new Error(`HTTP ${r.status}`);
    } catch (err) {
      if (signal?.aborted) throw err;
      lastErr = err;
      await Bun.sleep(250 * 2 ** attempt);
    }
  }
  throw lastErr ?? new Error("offlineRangeFetch failed");
}

/** Pre-fetch only the IFD 0 (0.5 m) MNS COG tiles overlapping actual building footprints in `list`. */
async function loadCellMnsSampler(
  cog: CogReader,
  cx: number,
  cy: number,
  list: readonly LuxBuildingInput[],
): Promise<((east: number, north: number) => number) | null> {
  if (!(await cog.init())) return null;
  const ifdIdx = 0; // IFD 0 = 0.5 m native ACT 2024 LiDAR MNS
  const ifd = cog.ifds[ifdIdx];
  if (!ifd) return null;
  const origin = cellOrigin(cx, cy, CELL_Z);

  const neededSet = new Set<string>();
  const needed: [number, number][] = [];
  for (const b of list) {
    let minE = Infinity,
      maxE = -Infinity,
      minN = Infinity,
      maxN = -Infinity;
    for (const [lon, lat] of b.ring) {
      const [e, n] = wgs84ToLuref(lat, lon);
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
      if (n < minN) minN = n;
      if (n > maxN) maxN = n;
    }
    const tx0 = Math.max(0, Math.floor((minE - ifd.tieX) / ifd.scaleX / ifd.tileW));
    const tx1 = Math.min(ifd.tilesX - 1, Math.floor((maxE - ifd.tieX) / ifd.scaleX / ifd.tileW));
    const ty0 = Math.max(0, Math.floor((ifd.tieY - maxN) / ifd.scaleY / ifd.tileH));
    const ty1 = Math.min(ifd.tilesY - 1, Math.floor((ifd.tieY - minN) / ifd.scaleY / ifd.tileH));
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const key = `${tx}/${ty}`;
        if (!neededSet.has(key)) {
          neededSet.add(key);
          needed.push([tx, ty]);
        }
      }
    }
  }
  if (!needed.length) return null;

  const loaded = await Promise.all(needed.map(([tx, ty]) => cog.readTile(ifdIdx, tx, ty)));
  const gridMap = new Map<number, Float32Array>();
  for (let k = 0; k < needed.length; k++) {
    const g = loaded[k];
    if (g) gridMap.set(needed[k]![1] * ifd.tilesX + needed[k]![0], g);
  }
  if (!gridMap.size) return null;

  return (east: number, north: number) => {
    const g = fromCell(origin, east, north);
    const [E, N] = wgs84ToLuref(g.lat, g.lon);
    const ix = Math.floor((E - ifd.tieX) / ifd.scaleX);
    const iy = Math.floor((ifd.tieY - N) / ifd.scaleY);
    if (ix < 0 || iy < 0 || ix >= ifd.width || iy >= ifd.height) return Number.NaN;
    const tx = Math.floor(ix / ifd.tileW),
      ty = Math.floor(iy / ifd.tileH);
    const t = gridMap.get(ty * ifd.tilesX + tx);
    if (!t) return Number.NaN;
    return t[(iy - ty * ifd.tileH) * ifd.tileW + (ix - tx * ifd.tileW)]!;
  };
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
  const noMeshes = has("--no-meshes");
  const resume = has("--resume");
  const concurrency = Math.max(1, Math.min(16, Number(arg("--concurrency") ?? "6") || 6));
  // (LU-V V6) the ACT's surveyed structures, whose decks the MNS sees over what stands under them: their contact boxes
  // (lat/lon corners, bottom over the sea) by z 15 cell — `--structures <KNM1>` (default: the bundle's asset), `--no-structures`
  // off; `--under-structures` rebuilds only the cells a structure touches
  const structuresPath =
    has("--no-structures") || !withMns
      ? null
      : (arg("--structures") ?? [...new Bun.Glob("assets/lux/bridges/lux-bridges-*.bin").scanSync(".")].sort().pop() ?? null);
  const structureCells = new Map<string, { corners: [number, number][]; bottom: number }[]>();
  if (structuresPath) {
    const raw = readFileSync(structuresPath);
    const meshes = parseNotableMeshes(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
    let boxes = 0;
    for (const m of meshes) {
      const [mLat, mLon] = metresPerDegree(m.lat);
      for (const p of m.pieces) {
        const corners = p.ring.map(([e, n]) => [m.lat + n / mLat, m.lon + e / mLon] as [number, number]);
        // (and the cells about them: a building's cell is its centroid's, its footprint may reach under a box next door)
        const keys = new Set<string>();
        for (const [la, lo] of corners) {
          const [cx, cy] = luxCellOf(la, lo);
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) keys.add(`${cx + dx}/${cy + dy}`);
        }
        for (const k of keys) {
          let arr = structureCells.get(k);
          if (!arr) structureCells.set(k, (arr = []));
          arr.push({ corners, bottom: p.bottom });
        }
        boxes++;
      }
    }
    console.log(`LU-V V6: ${meshes.length} surveyed structures, ${boxes} boxes over ${structureCells.size} cells (${structuresPath})`);
  }
  const underStructures = has("--under-structures");
  if (!input) {
    console.error(
      "Usage: bun scripts/build-lux-buildings.ts --input <file.gpkg|file.geojson> --out <dir> [--bbox lat0,lon0,lat1,lon1] [--with-mns]",
    );
    process.exit(1);
  }

  // WGS84 everywhere: load the real EGM2008 geoid grid (no constant fallback)
  await loadGeoid(async () => new Response(await Bun.file("assets/earth/geoid-egm2008-15.bin").arrayBuffer()));
  const testN = geoidDeg(49.6233, 6.2044);
  if (!(testN > 45 && testN < 52)) {
    console.error(`Failed to load EGM2008 geoid grid (got N=${testN} at ELLX)`);
    process.exit(1);
  }

  // If --bbox is given, snap to COMPLETE z 15 cell bounds so no emitted cell is ever partial (review #5)
  let allowedCells: Set<string> | null = null;
  let queryBbox: [number, number, number, number] | null = null;
  if (bboxStr) {
    const [lat0, lon0, lat1, lon1] = bboxStr.split(",").map(Number);
    const [cx0, cy1] = luxCellOf(Math.min(lat0!, lat1!), Math.min(lon0!, lon1!));
    const [cx1, cy0] = luxCellOf(Math.max(lat0!, lat1!), Math.max(lon0!, lon1!));
    allowedCells = new Set<string>();
    let south = Infinity,
      north = -Infinity,
      west = Infinity,
      east = -Infinity;
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        allowedCells.add(`${cx}/${cy}`);
        const b = cellBounds(cx, cy, CELL_Z);
        if (b.south < south) south = b.south;
        if (b.north > north) north = b.north;
        if (b.west < west) west = b.west;
        if (b.east > east) east = b.east;
      }
    }
    // +100 m margin (~0.001 deg) for party-wall neighbor detection
    queryBbox = [south - 0.0012, west - 0.0018, north + 0.0012, east + 0.0018];
    console.log(`LU-5: snapped --bbox to ${allowedCells.size} complete z 15 cells (${cx0}..${cx1} × ${cy0}..${cy1})`);
  }

  const byCell = new Map<string, LuxBuildingInput[]>();
  const addPoly = (
    id: string,
    rawRing: number[][],
    groundMsl: number | undefined,
    area: number | undefined,
    eave: number,
    roof: number,
  ) => {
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
      area: Number.isFinite(area) && area! > 0 ? area : undefined,
      eave: Number.isFinite(eave) && eave > 1.5 ? eave : 7,
      roof: Number.isFinite(roof) && roof >= 0 ? roof : 0,
      measured: false,
    });
  };

  if (input.endsWith(".gpkg")) {
    const db = new Database(input, { readonly: true });
    const tbl = db.query("SELECT table_name, column_name FROM gpkg_geometry_columns").get() as {
      table_name: string;
      column_name: string;
    };
    const lim = limit ? ` LIMIT ${limit}` : "";
    let rows: { id: number; geom: Uint8Array; buildingid: string; zmin: number; area: number }[];
    if (queryBbox) {
      const [s, w, n, e] = queryBbox;
      const [x0, y0] = wgs84ToLuref(s, w);
      const [x1, y1] = wgs84ToLuref(n, e);
      const rtree = `rtree_${tbl.table_name}_${tbl.column_name}`;
      const sql = `SELECT b.id, b."${tbl.column_name}" AS geom, b.buildingid, b.zmin, b.area FROM "${tbl.table_name}" b JOIN "${rtree}" r ON b.id = r.id WHERE r.minx <= ? AND r.maxx >= ? AND r.miny <= ? AND r.maxy >= ?${lim}`;
      rows = db.query(sql).all(Math.max(x0, x1), Math.min(x0, x1), Math.max(y0, y1), Math.min(y0, y1)) as typeof rows;
    } else {
      const where = commune ? ` WHERE LOWER(commune) = LOWER(?)` : "";
      const sql = `SELECT id, "${tbl.column_name}" AS geom, buildingid, zmin, area FROM "${tbl.table_name}"${where}${lim}`;
      rows = (commune ? db.query(sql).all(commune) : db.query(sql).all()) as typeof rows;
    }
    db.close();
    let idx = 0;
    for (const r of rows) {
      for (const rawRing of parseGpkgPolygons(r.geom)) {
        addPoly(r.buildingid || String(r.id ?? idx++), rawRing, Number(r.zmin), Number(r.area), 7, 0);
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
      const area = p.area !== undefined ? Number(p.area) : undefined;
      for (const rawRing of rings) addPoly(String(p.buildingid ?? p.id ?? p.gml_id ?? f.id ?? idx++), rawRing, groundMsl, area, eave, roof);
    }
  }

  const outBldDir = join(outDir, "buildings");
  const outMeshDir = join(outDir, "meshes");
  mkdirSync(outBldDir, { recursive: true });
  if (!noMeshes) mkdirSync(outMeshDir, { recursive: true });

  const manifest: LuxManifest = (() => {
    try {
      return JSON.parse(readFileSync(manifestPath, "utf8")) as LuxManifest;
    } catch {
      return { version: 1, base: "https://samlepirate.org/data/lux", trees: {}, buildings: {}, meshes: {}, structures: {} };
    }
  })();
  manifest.meshes ??= {};
  manifest.airportNets ??= {};

  const targetKeys = [...byCell.keys()]
    .filter(
      (k) =>
        (!allowedCells || allowedCells.has(k)) &&
        (!underStructures || structureCells.has(k)) &&
        (!resume || !manifest.buildings[k] || (!noMeshes && !manifest.meshes![k])),
    )
    .sort();
  let totalBldBytes = 0,
    totalMeshBytes = 0,
    totalCount = 0,
    totalMeasured = 0,
    totalTris = 0;

  const cog = withMns
    ? new CogReader(luxMnsCog.url, offlineRangeFetch, {
        maxTiles: 4096,
        rate: 0,
        maxInflight: Math.max(16, concurrency * 4),
      })
    : null;
  const geoidAt = (la: number, lo: number) => geoidDeg(la, lo);
  const generation = 20240101;
  const t0 = performance.now();

  const processCell = async (k: string) => {
    const [cx, cy] = k.split("/").map(Number) as [number, number];
    const list = byCell.get(k)!;
    const origin = cellOrigin(cx, cy, CELL_Z);
    let measured = 0;

    if (cog) {
      const rawMns = await loadCellMnsSampler(cog, cx, cy, list);
      const boxes: StructureBox[] = (structureCells.get(k) ?? []).map((b) => ({
        ring: b.corners.map(([la, lo]) => {
          const m = toCell(origin, la, lo);
          return [m.east, m.north] as [number, number];
        }),
        bottom: b.bottom,
      }));
      const sampleMns = rawMns && maskStructures(rawMns, boxes);
      if (sampleMns) {
        for (const b of list) {
          if (b.groundMsl === undefined) continue;
          const local = b.ring.map(([lon, lat]) => {
            const m = toCell(origin, lat, lon);
            return [m.east, m.north] as [number, number];
          });
          const res = measureLuxBuildingFromMns(local, b.groundMsl, sampleMns, b.usage);
          b.eave = res.eave;
          b.roof = res.roof;
          b.roofShape = res.roofShape;
          b.usage = res.usage;
          b.measured = res.measured;
          if (res.measured) measured++;
        }
      }
    }

    const { buf, records } = buildLuxBuildingCell(cx, cy, list, geoidAt, generation);
    if (!records.length) return null;

    const hash = new Bun.CryptoHasher("sha256").update(new Uint8Array(buf)).digest("hex").slice(0, 8);
    const file = luxCellFilename(cx, cy, hash, "kbc");
    writeFileSync(join(outBldDir, file), new Uint8Array(buf));
    const bldEntry = { file, hash, bytes: buf.byteLength, count: records.length };

    let meshEntry: { file: string; hash: string; bytes: number; count: number } | null = null;
    let tris = 0;
    if (!noMeshes) {
      const neighborRings: (readonly [number, number][])[] = [];
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (dx === 0 && dy === 0) continue;
          const adj = byCell.get(`${cx + dx}/${cy + dy}`);
          if (adj) for (const nb of adj) neighborRings.push(nb.ring);
        }
      }
      const mesh = buildLuxMeshCell(cx, cy, list, neighborRings, geoidAt, generation);
      const mHash = new Bun.CryptoHasher("sha256").update(new Uint8Array(mesh.buf)).digest("hex").slice(0, 8);
      const mFile = luxCellFilename(cx, cy, mHash, "kbm");
      writeFileSync(join(outMeshDir, mFile), new Uint8Array(mesh.buf));
      meshEntry = { file: mFile, hash: mHash, bytes: mesh.buf.byteLength, count: mesh.count };
      tris = mesh.triangles;
    }
    return { k, bldEntry, meshEntry, measured, tris };
  };

  let done = 0;
  for (let i = 0; i < targetKeys.length; i += concurrency) {
    const batch = targetKeys.slice(i, i + concurrency);
    const results = await Promise.all(batch.map(processCell));
    for (const r of results) {
      if (!r) continue;
      manifest.buildings[r.k] = r.bldEntry;
      totalBldBytes += r.bldEntry.bytes;
      totalCount += r.bldEntry.count;
      totalMeasured += r.measured;
      if (r.meshEntry) {
        manifest.meshes[r.k] = r.meshEntry;
        totalMeshBytes += r.meshEntry.bytes;
        totalTris += r.tris;
      }
    }
    done = Math.min(targetKeys.length, i + batch.length);
    if (done % 50 < concurrency || done === targetKeys.length) {
      writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
      const sec = (performance.now() - t0) / 1000;
      const eta = done > 0 ? ((targetKeys.length - done) * sec) / done : 0;
      console.log(
        `LU-5: ${done}/${targetKeys.length} cells (${totalCount} bld, ${totalMeasured} MNS-IFD0, ${(totalBldBytes / 1e6).toFixed(2)} MB .kbc, ${(totalMeshBytes / 1e6).toFixed(2)} MB .kbm, ${Math.round(totalTris / 1e3)}k tris, ${sec.toFixed(0)}s elapsed, ETA ${eta.toFixed(0)}s)`,
      );
    }
  }

  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
  console.log(
    `LU-5 DONE in ${elapsed}s: ${targetKeys.length} cells, ${totalCount} buildings (${totalMeasured} measured at IFD 0 0.5 m), ${(totalBldBytes / 1e6).toFixed(2)} MB KBC1 + ${(totalMeshBytes / 1e6).toFixed(2)} MB KBM1 (${totalTris} tris)`,
  );
}

main();
