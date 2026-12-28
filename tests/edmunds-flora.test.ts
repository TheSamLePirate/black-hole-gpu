import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { placeEdmundsTrees } from "../src/edmunds-placement";
import {
  buildMipChain,
  decodeEdmundsFlora,
  decodeEdmundsFloraTex,
  decodeFloraVertex,
  EDMUNDS_FLORA_ALBEDO_SIZE,
  EDMUNDS_FLORA_BARK_LAYERS,
  EDMUNDS_FLORA_COUNT,
  EDMUNDS_FLORA_IMP_NORM_SIZE,
  EDMUNDS_FLORA_IMP_SIZE,
  EDMUNDS_FLORA_LODS,
  EDMUNDS_FLORA_NORM_SIZE,
  EDMUNDS_FLORA_SPECIES,
  EDMUNDS_FLORA_TEX_LAYERS,
  EDMUNDS_FLORA_TREE_COUNT,
  EDMUNDS_FLORA_VERTEX_BYTES,
  encodeEdmundsFlora,
  encodeEdmundsFloraTex,
  encodeFloraVertex,
} from "../src/vegetation/edmunds-flora";

describe("Edmunds AAA K2 Flora (KTF1 + KTT1 + 24 species dual-LOD)", () => {
  test("KTF1 vertex quantization and container round-trip preserve position, wind, normal, UV & AO", () => {
    const lo: [number, number, number] = [-1.5, -1.5, -0.2];
    const ext: [number, number, number] = [3.0, 3.0, 1.4];
    const verts = new Uint8Array(2 * EDMUNDS_FLORA_VERTEX_BYTES);
    const dv = new DataView(verts.buffer);
    encodeFloraVertex(dv, 0, lo, ext, 0.25, -0.5, 0.8, 0.72, 0, 0, 1, 0.4, 0.6, 2, 0.85);
    encodeFloraVertex(dv, EDMUNDS_FLORA_VERTEX_BYTES, lo, ext, -0.1, 0.1, 0.1, 0.05, 1, 0, 0, 2.0, 6.0, 0, 0.55);
    const indices = new Uint16Array([0, 1, 0, 0]);
    const packed = {
      lo,
      ext,
      models: [
        {
          speciesId: 0,
          lod: 0,
          barkLayer: 0,
          leafLayer: 8,
          radius: 0.7,
          vertexCount: 2,
          indexCount: 3,
          baseVertex: 0,
          firstIndex: 0,
        },
      ],
      vertices: verts,
      indices,
    };
    const decoded = decodeEdmundsFlora(encodeEdmundsFlora(packed));
    expect(decoded.models.length).toBe(1);
    const v0 = decodeFloraVertex(decoded, 0);
    expect(v0.pos[0]).toBeCloseTo(0.25, 3);
    expect(v0.pos[1]).toBeCloseTo(-0.5, 3);
    expect(v0.pos[2]).toBeCloseTo(0.8, 3);
    expect(v0.wind).toBeCloseTo(0.72, 3);
    expect(v0.isLeaf).toBe(true);
    expect(v0.ao).toBeCloseTo(0.85, 2);
    const v1 = decodeFloraVertex(decoded, 1);
    expect(v1.isLeaf).toBe(false);
    expect(v1.u * 16 - 4).toBeCloseTo(2.0, 1);
    expect(v1.v * 32 - 4).toBeCloseTo(6.0, 1);
  });

  test("KTT1 texture pack round-trip and Castaño mipmap alpha-coverage preservation", () => {
    const aSize = 16;
    const nSize = 8;
    const albedo = new Uint8Array(2 * aSize * aSize * 4);
    // Checkerboard leaf alpha (~50% coverage) on layer 1
    for (let y = 0; y < aSize; y++) {
      for (let x = 0; x < aSize; x++) {
        const i = (aSize * aSize + y * aSize + x) * 4;
        const on = (x + y) % 2 === 0;
        albedo[i] = 90;
        albedo[i + 1] = 150;
        albedo[i + 2] = 60;
        albedo[i + 3] = on ? 230 : 0;
      }
    }
    const normRough = new Uint8Array(2 * nSize * nSize * 4).fill(128);
    const impAlbedo = new Uint8Array(2 * aSize * aSize * 4).fill(200);
    const impNormAO = new Uint8Array(2 * nSize * nSize * 4).fill(128);
    const dec = decodeEdmundsFloraTex(
      encodeEdmundsFloraTex({
        layers: 2,
        albedoSize: aSize,
        normSize: nSize,
        impLayers: 2,
        impSize: aSize,
        impNormSize: nSize,
        albedo,
        normRough,
        impAlbedo,
        impNormAO,
      }),
    );
    expect(dec.layers).toBe(2);
    expect(dec.albedoSize).toBe(aSize);
    expect(dec.normSize).toBe(nSize);
    expect(dec.impLayers).toBe(2);
    expect(dec.impSize).toBe(aSize);
    expect(dec.impNormSize).toBe(nSize);

    const layer1 = dec.albedo.subarray(aSize * aSize * 4);
    const mips = buildMipChain(layer1, aSize, 0.35);
    expect(mips.length).toBe(5); // 16, 8, 4, 2, 1
    // Mip 1 (8x8) should preserve ~50% coverage above cutoff instead of fading out
    let pass = 0;
    for (let i = 3; i < mips[1]!.length; i += 4) if (mips[1]![i]! >= 0.35 * 255) pass++;
    expect(pass / 64).toBeGreaterThanOrEqual(0.45);
  });

  test("built KTF1 + KTT1 assets decode cleanly with all 24 species x 2 LODs and 32 PBR texture layers", () => {
    const manifest = JSON.parse(readFileSync(join(process.cwd(), "assets/vegetation/edmunds-flora-v1.json"), "utf8"));
    const geoGz = readFileSync(join(process.cwd(), "assets/vegetation", manifest.geoFile));
    const texGz = readFileSync(join(process.cwd(), "assets/vegetation", manifest.texFile));
    const geo = decodeEdmundsFlora(Bun.gunzipSync(geoGz));
    const tex = decodeEdmundsFloraTex(Bun.gunzipSync(texGz));

    expect(EDMUNDS_FLORA_SPECIES.length).toBe(EDMUNDS_FLORA_COUNT);
    expect(geo.models.length).toBe(EDMUNDS_FLORA_COUNT * EDMUNDS_FLORA_LODS);
    expect(tex.layers).toBe(EDMUNDS_FLORA_TEX_LAYERS);
    expect(tex.albedoSize).toBe(EDMUNDS_FLORA_ALBEDO_SIZE);
    expect(tex.normSize).toBe(EDMUNDS_FLORA_NORM_SIZE);
    expect(tex.impLayers).toBe(EDMUNDS_FLORA_TREE_COUNT);
    expect(tex.impSize).toBe(EDMUNDS_FLORA_IMP_SIZE);
    expect(tex.impNormSize).toBe(EDMUNDS_FLORA_IMP_NORM_SIZE);
    // Verify every tree species impostor sprite has real non-empty opaque pixels baked
    const impLayerBytes = EDMUNDS_FLORA_IMP_SIZE * EDMUNDS_FLORA_IMP_SIZE * 4;
    for (let s = 0; s < EDMUNDS_FLORA_TREE_COUNT; s++) {
      let opaque = 0;
      const base = s * impLayerBytes;
      for (let i = 3; i < impLayerBytes; i += 4) if (tex.impAlbedo[base + i]! > 100) opaque++;
      expect(opaque, `species ${s} impostor sprite empty`).toBeGreaterThan(2500);
    }

    for (const m of geo.models) {
      expect(m.speciesId).toBeGreaterThanOrEqual(0);
      expect(m.speciesId).toBeLessThan(EDMUNDS_FLORA_COUNT);
      expect(m.lod === 0 || m.lod === 1).toBe(true);
      const role = EDMUNDS_FLORA_SPECIES[m.speciesId]!.role;
      if (role === "rock") {
        expect(m.barkLayer).toBeGreaterThanOrEqual(EDMUNDS_FLORA_BARK_LAYERS + EDMUNDS_FLORA_TREE_COUNT);
      } else if (role === "log") {
        expect(m.barkLayer).toBeLessThan(EDMUNDS_FLORA_BARK_LAYERS);
      } else {
        expect(m.barkLayer).toBeLessThan(EDMUNDS_FLORA_BARK_LAYERS);
        expect(m.leafLayer).toBeGreaterThanOrEqual(EDMUNDS_FLORA_BARK_LAYERS);
      }
      expect(m.leafLayer).toBeLessThan(EDMUNDS_FLORA_TEX_LAYERS);
      expect(m.vertexCount).toBeGreaterThan(10);
      expect(m.vertexCount).toBeLessThanOrEqual(65535);
      expect(m.indexCount % 3).toBe(0);
      expect(m.indexCount).toBeGreaterThan(30);
    }
  });

  test("placeEdmundsTrees populates multiple botanical species and splits Hero LOD 0 vs Mid LOD 1", () => {
    const MR = 6.371e6;
    // Canyon oasis (-54° S, 174° E) — lush vegetated valley
    const lat = (-54 * Math.PI) / 180;
    const lon = (174 * Math.PI) / 180;
    const cam: [number, number, number] = [Math.cos(lat) * Math.cos(lon) * MR, Math.cos(lat) * Math.sin(lon) * MR, Math.sin(lat) * MR];
    const p = placeEdmundsTrees(cam, MR);
    expect(p.byModel.length).toBe(EDMUNDS_FLORA_COUNT * 2);
    expect(p.total).toBeGreaterThan(200);
    let lod0Total = 0;
    let lod1Total = 0;
    let activeSpecies = 0;
    for (let s = 0; s < EDMUNDS_FLORA_COUNT; s++) {
      const c0 = p.counts[s * 2]!;
      const c1 = p.counts[s * 2 + 1]!;
      lod0Total += c0;
      lod1Total += c1;
      if (c0 + c1 > 0) activeSpecies++;
    }
    expect(activeSpecies).toBeGreaterThanOrEqual(4);
    expect(lod0Total).toBeGreaterThan(10);
    expect(lod1Total).toBeGreaterThan(100);
  });
});
