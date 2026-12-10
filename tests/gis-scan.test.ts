// A drone's scan in the GIS (docs/PLAN-DRONE-AAA.md D4), read as the game reads it: the workshop's synthetic scan
// (tests/fixtures/drone/eiffel-scan.kmz — a BD TOPO building at the Champ-de-Mars rebuilt as a scanned mesh, T4):
//   - its manifest: three levels, their errors growing;
//   - each level's GLB by the game's glTF reader: KHR_texture_basisu required and read (its picture a KTX2 beside it, by URI), unlit,
//     its box the building's footprint in east, north (the workshop's glTF axes turned back), its foot under the ground;
//   - a compressed picture's material (800 + layer + 128 × addressing) and the GIS materials' ranges;
//   - Draco still refused, saying what to do.
import { describe, expect, test } from "bun:test";
import { readDronePackage } from "../src/gis/drone-package";
import { readGltf } from "../src/gis/gltf";
import { MeshError } from "../src/gis/mesh";
import { isGisMaterial, KTX_LAYER_BASE, KTX_MATERIAL, pictureMaterial } from "../src/gis/model-mesh";
import { unzip } from "../src/gis/zip";

const files = await unzip(new Uint8Array(await Bun.file(`${import.meta.dir}/fixtures/drone/eiffel-scan.kmz`).arrayBuffer()));
const pkg = readDronePackage(files);
const S = pkg.manifest.scans[0]!;
/** the footprint (BD TOPO BATIMENT0000000241925404), lon/lat */
const fp = JSON.parse(new TextDecoder().decode(files.get(S.footprint!)!)).features[0].geometry.coordinates[0] as [number, number][];
const D = Math.PI / 180;

describe("the synthetic scan", () => {
  test("its manifest: three levels, coarser, their errors growing; its footprint", () => {
    expect(pkg.manifest.flights.length).toBe(0);
    expect(S.lods).toEqual(["scans/s1/lod0.glb", "scans/s1/lod1.glb", "scans/s1/lod2.glb"]);
    expect(S.errors).toEqual([0, 0.04, 1.5]);
    expect(fp.length).toBe(10);
  });
  test("each level read by the game: its KTX2 picture by URI, unlit, the building's box, its foot under the ground", async () => {
    const mLat = 111_132.954 - 559.822 * Math.cos(2 * S.origin.lat * D),
      mLon = 111_319.49 * Math.cos(S.origin.lat * D);
    const xs = fp.map((p) => (p[0] - S.origin.lon) * mLon),
      ys = fp.map((p) => (p[1] - S.origin.lat) * mLat);
    let tris = Infinity;
    for (const l of S.lods) {
      const m = await readGltf(files.get(l)!, { resolve: (u) => `scans/s1/${u}` });
      expect(m.images.length).toBe(1);
      expect(m.images[0]).toEqual({ ref: "scans/s1/albedo.ktx2", mime: "image/ktx2" });
      expect(m.materials[0]!.image).toBe(0);
      expect(m.materials[0]!.unlit).toBe(true);
      // (east, north, up: the footprint's box within the 4 cm nudge; the walls 0.6 m under the origin)
      expect(Math.abs(m.min[0] - Math.min(...xs))).toBeLessThan(0.06);
      expect(Math.abs(m.max[0] - Math.max(...xs))).toBeLessThan(0.06);
      expect(Math.abs(m.min[1] - Math.min(...ys))).toBeLessThan(0.06);
      expect(Math.abs(m.max[1] - Math.max(...ys))).toBeLessThan(0.06);
      expect(m.min[2]).toBeCloseTo(-0.6, 1);
      const n = m.idx.length / 3;
      expect(n).toBeLessThan(tris);
      tris = n;
    }
  });
  test("its faces outward: each triangle's winding agrees with its normals, the roof's look up", async () => {
    // (the workshop's glTF axes — east, north, up → −x, z, y — are a rotation: turned back as a mirror, every face was inside out,
    // the roof lit as if it looked down, its cross unseen: e2e drone-scan, 10 Dec 2026)
    for (const l of S.lods) {
      const m = await readGltf(files.get(l)!, { resolve: (u) => `scans/s1/${u}` });
      let ok = 0,
        n = 0,
        up = 0,
        roof = 0;
      for (let t = 0; t < m.idx.length; t += 3) {
        const [a, b, c] = [m.idx[t]!, m.idx[t + 1]!, m.idx[t + 2]!].map((i) => i * 3) as [number, number, number];
        const u = [0, 1, 2].map((k) => m.pos[b + k]! - m.pos[a + k]!),
          v = [0, 1, 2].map((k) => m.pos[c + k]! - m.pos[a + k]!);
        const g = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        const s = [0, 1, 2].reduce((acc, k) => acc + g[k]! * (m.nrm[a + k]! + m.nrm[b + k]! + m.nrm[c + k]!), 0);
        n++;
        if (s > 0) ok++;
        // (a flat face near the roof's height: its geometric normal up)
        const len = Math.hypot(g[0]!, g[1]!, g[2]!);
        if (len > 0 && Math.abs(g[2]!) > 0.99 * len && m.pos[a + 2]! > m.max[2] - 3) {
          roof++;
          if (g[2]! > 0) up++;
        }
      }
      expect(ok / n).toBeGreaterThan(0.99);
      expect(roof).toBeGreaterThan(0);
      expect(up / roof).toBeGreaterThan(0.99);
    }
  });
  test("its footprint masks the game's buildings, though it is placed by its absolute height", async () => {
    // (an object placed absolute masked nothing — only those on the ground did —: the scan's building stood inside it; e2e
    // drone-scan, 10 Dec 2026. The negative witness: the same model, not known as a scan, masks nothing still.)
    const { GisService } = await import("../src/gis/service");
    const { memoryStore } = await import("../src/gis/store");
    const { GisModels } = await import("../src/gis/models3d");
    const { geodeticToCart, WGS84_A, WGS84_F } = await import("../src/system/ellipsoid");
    const at = { lat: S.origin.lat, lon: S.origin.lon };
    const masksOf = async (asScan: boolean) => {
      const g = new GisService(memoryStore(), {
        why: () => null,
        goto: () => null,
        view: () => ({ fovV: 60, aspect: 16 / 9 }),
        ground: () => 33,
        aim: async () => at,
      });
      if (!asScan) g.scanFootprint = async () => null;
      await g.addFile("eiffel-scan.kmz", await Bun.file(`${import.meta.dir}/fixtures/drone/eiffel-scan.kmz`).arrayBuffer());
      const made = new Map<string, Float32Array>();
      const models = new GisModels(
        g,
        { hasDynamic: (k) => made.has(k), setDynamicMesh: (k, v) => void made.set(k, v) },
        { ground: () => 33, geoid: () => 44 },
      );
      const p0 = geodeticToCart(WGS84_A, WGS84_F, at.lat * D, at.lon * D, S.origin.h + 100) as [number, number, number];
      const V = { p0, toCam: (v: [number, number, number]) => v };
      models.instances(V);
      for (let k = 0; k < 200 && !made.size; k++) await new Promise((r) => setTimeout(r, 10));
      expect(models.stats.made).toBe(1);
      expect(models.instances(V)).toHaveLength(1);
      // (a scan's masks by overlap — building-masks.ts, Sam's decision of 10 Dec 2026 —; another object's by their centres)
      expect(models.maskOverlap).toEqual(models.masks.map(() => asScan));
      return models.masks;
    };
    const masks = await masksOf(true);
    expect(masks).toHaveLength(1);
    expect(masks[0]!.length).toBe(fp.length);
    for (let i = 0; i < fp.length; i++) {
      expect(masks[0]![i]![0]).toBeCloseTo(fp[i]![0], 9);
      expect(masks[0]![i]![1]).toBeCloseTo(fp[i]![1], 9);
    }
    expect(await masksOf(false)).toEqual([]);
  });
  test("a compressed picture's material and the GIS materials' ranges", () => {
    expect(pictureMaterial(KTX_LAYER_BASE + 3, [1, 1])).toBe(KTX_MATERIAL + 3 + 128 * 4);
    expect(pictureMaterial(5, [0, 1])).toBe(200 + 5 + 64);
    for (const m of [90, 199, 200, 775, 800, 1951]) expect(isGisMaterial(m)).toBe(true);
    for (const m of [0, 89, 198, 776, 799, 1952]) expect(isGisMaterial(m)).toBe(false);
  });
  test("Draco still refused, saying to decode it first", async () => {
    const j = JSON.stringify({ asset: { version: "2.0" }, extensionsRequired: ["KHR_draco_mesh_compression"] });
    await expect(readGltf(j)).rejects.toThrow(MeshError);
    await expect(readGltf(j)).rejects.toThrow(/decode it first/);
  });
});
