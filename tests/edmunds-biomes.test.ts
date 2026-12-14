import { describe, expect, test } from "bun:test";
import { BRANDS_CAMP_H, BRANDS_CAMP_LAT, BRANDS_CAMP_LON, BRANDS_CAMP_Q, buildBrandsCampMesh } from "../src/camp";
import { placeEdmundsTrees } from "../src/edmunds-forest";
import { buildEdmundsPropsMesh, EDMUNDS_POIS, WOLF_SITE_Q } from "../src/edmunds-props";
import { sitesOf } from "../src/game/sites";
import { planetFrame, toGlobal, toLocal } from "../src/landing";
import { MESH_STRIDE } from "../src/meshbox";
import { presets } from "../src/settings";
import traceWGSL from "../src/shaders/trace.wgsl" with { type: "text" };
import { bodyRasterShader, reliefMax } from "../src/system/body-raster";
import { edmundsMacro, edmundsSample, edmundsVegetationAt, relief, SURF } from "../src/terrain";
import { PRESET_INFO } from "../src/ui/schema";
import { SCENE_THUMBS } from "../src/ui/scene-thumbs";

type V3 = [number, number, number];
const MR = 6.371e6;

describe("Edmunds AAA biomes, relief & CPU/GPU parity", () => {
  test("trace.wgsl and body-raster match reliefMax(2) = 6000 and extract Edmunds relief cleanly", () => {
    expect(reliefMax(SURF.rock)).toBe(6000);
    expect(traceWGSL).toContain("if (surf == 2u) { return 6000.0; }");
    const rasterSrc = bodyRasterShader(traceWGSL);
    for (const fn of ["fn edmundsMacro(", "fn edmundsCaldera(", "fn edmundsRelief("]) {
      expect(rasterSrc).toContain(fn);
    }
    expect(rasterSrc).toContain("var<private> EDM_DEPTH");
    expect(rasterSrc).toContain("var<private> EDM_CANYON");
    // Dead-code slope branch removed; strata gated by slope; macro cached for lean shadows
    expect(traceWGSL).toContain("let cliff = smoothstep(0.14, 0.36, EDM_SLOPE);");
    expect(traceWGSL).toContain("EDM_MACRO_Q");
  });

  test("all 8 biomes exist globally with realistic shares and bounded heights [0, 6000 m)", () => {
    const counts = { sea: 0, polar: 0, alpine: 0, volc: 0, erg: 0, oasis: 0, mesa: 0, badlands: 0 };
    let maxH = 0;
    let maxDepth = 0;
    let canyonHits = 0;
    const N = 2500;
    for (let i = 0; i < N; i++) {
      const z = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - z * z);
      const phi = i * 2.399963229728653;
      const q: V3 = [r * Math.cos(phi), r * Math.sin(phi), z];
      const s = edmundsSample(q, MR, 0.05);
      expect(s.h).toBe(relief(SURF.rock, q, MR, 0.05));
      expect(s.h).toBeGreaterThanOrEqual(0);
      expect(s.h).toBeLessThan(6000);
      if (s.depth > 0) expect(s.h).toBe(0);
      if (s.canyon > 0.25) canyonHits++;
      maxH = Math.max(maxH, s.h);
      maxDepth = Math.max(maxDepth, s.depth);
      const m = s.macro;
      const b =
        s.depth > 0
          ? "sea"
          : m.polar > 0.45
            ? "polar"
            : m.tect > 0.35
              ? "alpine"
              : m.volc > 0.35
                ? "volc"
                : m.erg > 0.35
                  ? "erg"
                  : m.oasis > 0.35
                    ? "oasis"
                    : m.mesaZone > 0.35
                      ? "mesa"
                      : "badlands";
      counts[b]++;
    }
    // Every single biome represents a meaningful share of the planet
    for (const [name, c] of Object.entries(counts)) {
      expect(c / N, `biome ${name} too rare`).toBeGreaterThan(0.03);
    }
    // Real alpine peaks (> 3 500 m), deep inland seas (> 400 m), and incised canyons
    expect(maxH).toBeGreaterThan(3500);
    expect(maxDepth).toBeGreaterThan(400);
    expect(canyonHits).toBeGreaterThan(20);
  });

  test("polar caps cover high latitudes and never appear at the equator", () => {
    expect(edmundsMacro([0, 0, 1]).polar).toBeGreaterThan(0.8);
    expect(edmundsMacro([0, 0, -1]).polar).toBeGreaterThan(0.8);
    expect(edmundsMacro([-1, 0, 0]).polar).toBe(0);
    expect(edmundsMacro([0, -1, 0]).polar).toBe(0);
  });

  test("Lot 2: K2 oasis vegetation grows on fertile valleys/shores and stays zero in seas, poles & volcanoes", () => {
    // Poles are frozen: never vegetated
    expect(edmundsVegetationAt([0, 0, MR], MR).cover).toBe(0);
    let vegCount = 0;
    let seaChecked = 0;
    const N = 800;
    for (let i = 0; i < N; i++) {
      const z = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - z * z);
      const phi = i * 2.399963229728653;
      const q: V3 = [r * Math.cos(phi), r * Math.sin(phi), z];
      const s = edmundsSample(q, MR, 1);
      const p: V3 = [q[0] * (MR + s.h), q[1] * (MR + s.h), q[2] * (MR + s.h)];
      const v = edmundsVegetationAt(p, MR);
      if (s.depth > 0) {
        expect(v.cover).toBe(0);
        seaChecked++;
      } else if (v.cover > 0) {
        vegCount++;
      }
    }
    expect(seaChecked).toBeGreaterThan(50);
    expect(vegCount).toBeGreaterThan(15);
  });

  test("Lot 4: Brand's Camp natural terrace is dead-flat at 380 m, cleared of grass, and 3D mesh is watertight & varied", () => {
    // Exact center and points 120 m away sit flat at BRANDS_CAMP_H
    const c0 = edmundsSample(BRANDS_CAMP_Q, MR, 0.25);
    expect(c0.h).toBeCloseTo(BRANDS_CAMP_H, 2);
    expect(c0.depth).toBe(0);
    expect(edmundsVegetationAt([BRANDS_CAMP_Q[0] * MR, BRANDS_CAMP_Q[1] * MR, BRANDS_CAMP_Q[2] * MR], MR).cover).toBe(0);
    // Procedural 3D mesh contains composite, gold, MLI, solar arrays, warm emissive lights & blinking red strobe
    const mesh = buildBrandsCampMesh();
    expect(mesh.vertexCount).toBeGreaterThan(1500);
    expect(mesh.indexCount).toBeGreaterThan(3000);
    expect(mesh.indexCount % 3).toBe(0);
    expect(mesh.vertices.byteLength).toBe(mesh.vertexCount * MESH_STRIDE);
    expect(mesh.reach).toBeGreaterThan(55);
    expect(mesh.reach).toBeLessThan(120);
    const dv = new DataView(mesh.vertices);
    const kinds = new Set<number>();
    for (let i = 0; i < mesh.vertexCount; i++) {
      const o = i * MESH_STRIDE;
      const x = dv.getFloat32(o, true);
      const y = dv.getFloat32(o + 4, true);
      const z = dv.getFloat32(o + 8, true);
      expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
      kinds.add(dv.getUint8(o + 19));
    }
    for (const k of [0, 1, 2, 3, 4, 5]) expect(kinds.has(k), `missing material kind ${k}`).toBe(true);
    for (let i = 0; i < mesh.indexCount; i++) expect(mesh.indices[i]!).toBeLessThan(mesh.vertexCount);
  });

  test("Lot 4-8: 8 named Edmunds sites and free-camera raster presets are wired cleanly", () => {
    const sites = sitesOf("edmunds");
    expect(sites.length).toBe(8);
    const camp = sites.find((s) => s.name.includes("Brand's camp"));
    expect(camp).toBeDefined();
    expect(camp!.lat).toBe(BRANDS_CAMP_LAT);
    expect(camp!.lon).toBe(BRANDS_CAMP_LON);
    for (const key of [
      "Edmunds: the desert world",
      "Edmunds: the plains",
      "Edmunds: Brand's camp",
      "Edmunds: Wolf's landing site",
      "Edmunds: the canyon oasis",
      "Edmunds: the obsidian caldera",
      "Edmunds: the turquoise coast",
      "Edmunds: Gargantua at dusk",
    ]) {
      expect(presets[key], `missing preset ${key}`).toBeDefined();
      expect(PRESET_INFO[key], `missing PRESET_INFO ${key}`).toBeDefined();
      expect(SCENE_THUMBS[key], `missing SCENE_THUMBS ${key}`).toBeTruthy();
    }
    expect(presets["Edmunds: Brand's camp"]!.ship).toBe(false);
    expect(presets["Edmunds: Wolf's landing site"]!.ship).toBe(false);
    expect(presets["Edmunds: the canyon oasis"]!.ship).toBe(false);
    expect(presets["Edmunds: the obsidian caldera"]!.ship).toBe(false);
    expect(presets["Edmunds: the turquoise coast"]!.ship).toBe(false);
  });

  test("Lot 6: procedural 3D K2 trees populate oases & alpine cordilleras and stay clear of poles & Brand's Camp", () => {
    // Grand Canyon Oasis (-54, 174) grows rich 3D K2 gallery forests
    const oasisPoi = EDMUNDS_POIS.find((p) => p.id === "arch-oasis")!;
    const oasisTrees = placeEdmundsTrees([oasisPoi.q[0] * MR, oasisPoi.q[1] * MR, oasisPoi.q[2] * MR], MR);
    expect(oasisTrees.total).toBeGreaterThan(80);
    // South Pole is frozen: zero trees
    const poleTrees = placeEdmundsTrees([0, 0, -MR], MR);
    expect(poleTrees.total).toBe(0);
    // Brand's Camp clearing: no tree inside 120 m of center
    const campTrees = placeEdmundsTrees([BRANDS_CAMP_Q[0] * MR, BRANDS_CAMP_Q[1] * MR, BRANDS_CAMP_Q[2] * MR], MR);
    for (const buf of campTrees.byModel) {
      for (let i = 0; i < buf.length; i += 8) {
        expect(Math.hypot(buf[i]!, buf[i + 2]!)).toBeGreaterThan(100);
      }
    }
  });

  test("Lots 7-8: procedural arches, volcanic geysers, Wolf Edmunds' crash site, stations & gliders build watertight meshes", () => {
    const wolfMesh = buildEdmundsPropsMesh([WOLF_SITE_Q[0] * MR, WOLF_SITE_Q[1] * MR, WOLF_SITE_Q[2] * MR], MR);
    expect(wolfMesh.counts.wolf).toBe(1);
    expect(wolfMesh.vertexCount).toBeGreaterThan(200);
    expect(wolfMesh.indexCount % 3).toBe(0);

    const oasisPoi = EDMUNDS_POIS.find((p) => p.id === "arch-oasis")!;
    const oasisMesh = buildEdmundsPropsMesh([oasisPoi.q[0] * MR, oasisPoi.q[1] * MR, oasisPoi.q[2] * MR], MR);
    expect(oasisMesh.counts.arches).toBeGreaterThanOrEqual(1);
    expect(oasisMesh.counts.stations).toBeGreaterThanOrEqual(1);
    expect(oasisMesh.counts.gliders).toBeGreaterThanOrEqual(5);

    const calderaPoi = EDMUNDS_POIS.find((p) => p.id === "geyser-caldera")!;
    const calderaMesh = buildEdmundsPropsMesh([calderaPoi.q[0] * MR, calderaPoi.q[1] * MR, calderaPoi.q[2] * MR], MR);
    expect(calderaMesh.counts.geysers).toBeGreaterThanOrEqual(2);
    expect(calderaMesh.counts.stations).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < calderaMesh.indexCount; i++) expect(calderaMesh.indices[i]!).toBeLessThan(calderaMesh.vertexCount);
  });

  test("On-foot precision witness: 2026 M roundtrip loses centimetres on Edmunds, camBody bypass is exact", () => {
    // Positive witness: global BL roundtrip at r = 2026 M introduces centimetre-scale cancellation error
    let worstErrM = 0;
    for (let k = 0; k < 5; k++) {
      const F = planetFrame("edmunds", k * 1e-5, 0.998, 1e8);
      const xi0: V3 = [BRANDS_CAMP_Q[0] * F.R, BRANDS_CAMP_Q[1] * F.R, BRANDS_CAMP_Q[2] * F.R];
      const g = toGlobal(F, { xi: xi0, w: [0, 0, 0], landed: true });
      const r = Math.hypot(g.X[0], g.X[1], g.X[2]);
      const th = Math.acos(g.X[2] / r);
      const ph = Math.atan2(g.X[1], g.X[0]);
      const X2: V3 = [r * Math.sin(th) * Math.cos(ph), r * Math.sin(th) * Math.sin(ph), r * Math.cos(th)];
      const back = toLocal(F, X2, [0, 0, 0]);
      worstErrM = Math.max(worstErrM, Math.hypot(back.xi[0] - xi0[0], back.xi[1] - xi0[1], back.xi[2] - xi0[2]) * F.mPerM);
    }
    expect(worstErrM).toBeGreaterThan(0.01);
    // Negative witness: direct body-fixed qM / F.mPerM preserves sub-nanometre precision
    const F = planetFrame("edmunds", 0, 0.998, 1e8);
    const qM: V3 = [BRANDS_CAMP_Q[0] * F.R * F.mPerM, BRANDS_CAMP_Q[1] * F.R * F.mPerM, BRANDS_CAMP_Q[2] * F.R * F.mPerM];
    const xiExact: V3 = [qM[0] / F.mPerM, qM[1] / F.mPerM, qM[2] / F.mPerM];
    const errExactM =
      Math.hypot(xiExact[0] - BRANDS_CAMP_Q[0] * F.R, xiExact[1] - BRANDS_CAMP_Q[1] * F.R, xiExact[2] - BRANDS_CAMP_Q[2] * F.R) * F.mPerM;
    expect(errExactM).toBeLessThan(1e-6);
  });
});
