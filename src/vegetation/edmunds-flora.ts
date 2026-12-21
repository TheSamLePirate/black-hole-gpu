// AAA Edmunds K2 Flora (KTF1 geometry + KTT1 PBR texture array).
// Pure WebGPU runtime codec & metadata — ZERO Three.js dependency.
// Assets are built offline by scripts/build-edmunds-flora.ts from SamG-Coder/ProcThreeTree (MIT).
//
// KTF1 vertex layout (16 bytes, identical stride to KTG1):
//   posQ:   unorm16x4  (xyz quantized in [lo, lo + ext], canonical Z-up height 1; w = wind flex weight [0, 1])
//   nrmOct: snorm16x2  (octahedral unit normal in canonical Z-up frame)
//   attr:   unorm8x4   (u, v, material 0=bark / 1=leaf, voxelized canopy AO shade [0, 1])
// Bark UVs are mapped linearly from [-4, 12] x [-4, 28] into [0, 1]^2 (zero wrap seam).
// Leaf UVs are exact [0, 1]^2.
//
// KTT1 v2 texture pack:
//   albedoAlpha: 32 x 256 x 256 RGBA8 (layers 0..7 = 8 distinct PBR barks, layers 8..31 = 24 species-specific PBR leaves)
//   normRough:   32 x 128 x 128 RGBA8 (tangent normal xy in RG, roughness in B, texture AO in A)
//   impAlbedo:   24 x 256 x 256 RGBA8 (2x2 multi-angle orthographic sprites of all 24 ProcThreeTree species:
//                                      (0,0)=front 0 deg, (1,0)=side 90 deg, (0,1)=elevated 40 deg, (1,1)=top-down 90 deg)
//   impNormAO:   24 x 128 x 128 RGBA8 (relightable canonical normal xyz in RGB + voxelized canopy AO in A)

import { noteAsset } from "../pwa/seen";
import { inflated } from "../util/inflate";
import { octDecode, octEncode } from "./tree-assets";
import { floraGeoUrl, floraTexUrl } from "./edmunds-flora-url";

export const EDMUNDS_FLORA_TREE_COUNT = 24;
export const EDMUNDS_FLORA_ROCK_COUNT = 6;
export const EDMUNDS_FLORA_LOG_COUNT = 2;
export const EDMUNDS_FLORA_COUNT = EDMUNDS_FLORA_TREE_COUNT + EDMUNDS_FLORA_ROCK_COUNT + EDMUNDS_FLORA_LOG_COUNT; // 32 total (24 trees + 6 rocks + 2 fallen logs)
export const EDMUNDS_FLORA_LODS = 2;
export const EDMUNDS_FLORA_VERTEX_BYTES = 16;
export const EDMUNDS_FLORA_BARK_LAYERS = 8;
export const EDMUNDS_FLORA_TEX_LAYERS = EDMUNDS_FLORA_BARK_LAYERS + EDMUNDS_FLORA_TREE_COUNT + EDMUNDS_FLORA_ROCK_COUNT; // 38 (logs reuse bark layers 2 & 6)
export const EDMUNDS_FLORA_ALBEDO_SIZE = 256;
export const EDMUNDS_FLORA_NORM_SIZE = 128;
export const EDMUNDS_FLORA_IMP_SIZE = 256;
export const EDMUNDS_FLORA_IMP_NORM_SIZE = 128;

export const KTF1_MAGIC = 0x3146544b; // "KTF1"
export const KTT1_MAGIC = 0x3154544b; // "KTT1"
const GEO_HEADER = 64;
const GEO_RECORD = 64;
const TEX_HEADER = 64;
const MAX_BYTES = 64 * 1024 * 1024;

export interface EdmundsSpeciesDef {
  id: number;
  biome: 0 | 1 | 2 | 3 | 4; // 0=oasis, 1=canyon, 2=coast, 3=alpine, 4=savanna
  species: string;
  seed: number;
  role: "emergent" | "canopy" | "understory" | "spire" | "shrub" | "palm" | "conifer" | "gnarled" | "arid" | "rock" | "log";
  barkLayer: number; // 0..7 for trees, 32..37 for rocks
  leafLayer: number; // 8..31 for trees, 32..37 for rocks
  minH: number;
  maxH: number;
  /** How strongly Edmunds K2 biome palette tints the botanical leaf albedo (0 = pure botanical, 1 = full K2 palette). */
  k2TintMix: number;
  alphaCutoff: number;
}

/** 24 curated botanical species from ProcThreeTree mapped across Edmunds' 5 vegetated biomes. */
export const EDMUNDS_FLORA_SPECIES: readonly EdmundsSpeciesDef[] = [
  // Biome 0: K2 Oasis Forests (5) — lush multi-story emergent + broad canopy + tree fern understory
  {
    id: 0,
    biome: 0,
    species: "Australian Boab",
    seed: 101,
    role: "emergent",
    barkLayer: 0,
    leafLayer: 8,
    minH: 13,
    maxH: 22,
    k2TintMix: 0.42,
    alphaCutoff: 0.36,
  },
  {
    id: 1,
    biome: 0,
    species: "Dragon's Blood Tree",
    seed: 102,
    role: "emergent",
    barkLayer: 1,
    leafLayer: 9,
    minH: 10,
    maxH: 17,
    k2TintMix: 0.38,
    alphaCutoff: 0.34,
  },
  {
    id: 2,
    biome: 0,
    species: "Indian Banyan",
    seed: 103,
    role: "canopy",
    barkLayer: 2,
    leafLayer: 10,
    minH: 14,
    maxH: 24,
    k2TintMix: 0.45,
    alphaCutoff: 0.38,
  },
  {
    id: 3,
    biome: 0,
    species: "Wollemi Pine",
    seed: 104,
    role: "canopy",
    barkLayer: 3,
    leafLayer: 11,
    minH: 15,
    maxH: 26,
    k2TintMix: 0.35,
    alphaCutoff: 0.34,
  },
  {
    id: 4,
    biome: 0,
    species: "Tasmanian Tree Fern",
    seed: 105,
    role: "understory",
    barkLayer: 4,
    leafLayer: 12,
    minH: 3.2,
    maxH: 6.5,
    k2TintMix: 0.4,
    alphaCutoff: 0.32,
  },

  // Biome 1: Canyon Gallery Woodland (5) — red-sandstone river corridors & cliff-edge spires
  {
    id: 5,
    biome: 1,
    species: "Ghost Gum",
    seed: 201,
    role: "canopy",
    barkLayer: 5,
    leafLayer: 13,
    minH: 13,
    maxH: 23,
    k2TintMix: 0.46,
    alphaCutoff: 0.35,
  },
  {
    id: 6,
    biome: 1,
    species: "Cedar of Lebanon",
    seed: 202,
    role: "canopy",
    barkLayer: 3,
    leafLayer: 14,
    minH: 15,
    maxH: 25,
    k2TintMix: 0.44,
    alphaCutoff: 0.35,
  },
  {
    id: 7,
    biome: 1,
    species: "Aleppo Pine",
    seed: 203,
    role: "canopy",
    barkLayer: 3,
    leafLayer: 15,
    minH: 12,
    maxH: 20,
    k2TintMix: 0.48,
    alphaCutoff: 0.35,
  },
  {
    id: 8,
    biome: 1,
    species: "Italian Cypress",
    seed: 204,
    role: "spire",
    barkLayer: 6,
    leafLayer: 16,
    minH: 12,
    maxH: 21,
    k2TintMix: 0.4,
    alphaCutoff: 0.36,
  },
  {
    id: 9,
    biome: 1,
    species: "Gum Rockrose",
    seed: 205,
    role: "shrub",
    barkLayer: 7,
    leafLayer: 17,
    minH: 1.8,
    maxH: 3.6,
    k2TintMix: 0.45,
    alphaCutoff: 0.34,
  },

  // Biome 2: Equatorial Turquoise Coast & Lagoons (5) — coastal palms, mangroves & tropical ferns
  {
    id: 10,
    biome: 2,
    species: "Coconut Palm",
    seed: 301,
    role: "palm",
    barkLayer: 4,
    leafLayer: 18,
    minH: 11,
    maxH: 19,
    k2TintMix: 0.32,
    alphaCutoff: 0.32,
  },
  {
    id: 11,
    biome: 2,
    species: "Traveller’s Tree",
    seed: 302,
    role: "palm",
    barkLayer: 4,
    leafLayer: 19,
    minH: 6,
    maxH: 10,
    k2TintMix: 0.3,
    alphaCutoff: 0.32,
  },
  {
    id: 12,
    biome: 2,
    species: "Italian Stone Pine",
    seed: 303,
    role: "canopy",
    barkLayer: 3,
    leafLayer: 20,
    minH: 13,
    maxH: 21,
    k2TintMix: 0.38,
    alphaCutoff: 0.35,
  },
  {
    id: 13,
    biome: 2,
    species: "Red Mangrove",
    seed: 304,
    role: "canopy",
    barkLayer: 2,
    leafLayer: 21,
    minH: 7,
    maxH: 13,
    k2TintMix: 0.4,
    alphaCutoff: 0.36,
  },
  {
    id: 14,
    biome: 2,
    species: "Silver Tree Fern",
    seed: 305,
    role: "understory",
    barkLayer: 4,
    leafLayer: 22,
    minH: 3.0,
    maxH: 5.8,
    k2TintMix: 0.36,
    alphaCutoff: 0.32,
  },

  // Biome 3: Alpine Taiga & High Mountain Valleys (4) — high-elevation conifers, gnarled cloud-forest & snowline shrubs
  {
    id: 15,
    biome: 3,
    species: "Sitka Spruce",
    seed: 401,
    role: "conifer",
    barkLayer: 6,
    leafLayer: 23,
    minH: 16,
    maxH: 28,
    k2TintMix: 0.34,
    alphaCutoff: 0.35,
  },
  {
    id: 16,
    biome: 3,
    species: "European Silver Fir",
    seed: 402,
    role: "conifer",
    barkLayer: 6,
    leafLayer: 24,
    minH: 15,
    maxH: 27,
    k2TintMix: 0.34,
    alphaCutoff: 0.35,
  },
  {
    id: 17,
    biome: 3,
    species: "Andean Polylepis",
    seed: 403,
    role: "gnarled",
    barkLayer: 1,
    leafLayer: 25,
    minH: 4.5,
    maxH: 9.0,
    k2TintMix: 0.4,
    alphaCutoff: 0.36,
  },
  {
    id: 18,
    biome: 3,
    species: "Alpine Rose",
    seed: 404,
    role: "shrub",
    barkLayer: 7,
    leafLayer: 26,
    minH: 1.4,
    maxH: 2.8,
    k2TintMix: 0.38,
    alphaCutoff: 0.35,
  },

  // Biome 4: Highland Savanna & Arid Plateaus (5) — flat-top acacias, joshua/quiver alien-arid flora & desert scrub
  {
    id: 19,
    biome: 4,
    species: "Flat-top Acacia",
    seed: 501,
    role: "canopy",
    barkLayer: 2,
    leafLayer: 27,
    minH: 9,
    maxH: 16,
    k2TintMix: 0.46,
    alphaCutoff: 0.36,
  },
  {
    id: 20,
    biome: 4,
    species: "Joshua Tree",
    seed: 502,
    role: "arid",
    barkLayer: 1,
    leafLayer: 28,
    minH: 5.5,
    maxH: 10.5,
    k2TintMix: 0.34,
    alphaCutoff: 0.34,
  },
  {
    id: 21,
    biome: 4,
    species: "Quiver Tree",
    seed: 503,
    role: "arid",
    barkLayer: 0,
    leafLayer: 29,
    minH: 5.5,
    maxH: 10.0,
    k2TintMix: 0.34,
    alphaCutoff: 0.34,
  },
  {
    id: 22,
    biome: 4,
    species: "Desert Oak",
    seed: 504,
    role: "canopy",
    barkLayer: 7,
    leafLayer: 30,
    minH: 10,
    maxH: 17,
    k2TintMix: 0.44,
    alphaCutoff: 0.35,
  },
  {
    id: 23,
    biome: 4,
    species: "Mulga",
    seed: 505,
    role: "shrub",
    barkLayer: 7,
    leafLayer: 31,
    minH: 3.5,
    maxH: 7.5,
    k2TintMix: 0.45,
    alphaCutoff: 0.35,
  },

  // 6 ProcThreeTree PBR geological boulders & outcrops (ids 24..29, layers 32..37, rigid wind=0)
  {
    id: 24,
    biome: 3,
    species: "Granite Boulder",
    seed: 701,
    role: "rock",
    barkLayer: 32,
    leafLayer: 32,
    minH: 1.2,
    maxH: 3.8,
    k2TintMix: 0,
    alphaCutoff: 0,
  },
  {
    id: 25,
    biome: 0,
    species: "Columnar Basalt",
    seed: 702,
    role: "rock",
    barkLayer: 33,
    leafLayer: 33,
    minH: 1.4,
    maxH: 4.2,
    k2TintMix: 0,
    alphaCutoff: 0,
  },
  {
    id: 26,
    biome: 1,
    species: "Red Sandstone",
    seed: 703,
    role: "rock",
    barkLayer: 34,
    leafLayer: 34,
    minH: 1.1,
    maxH: 3.6,
    k2TintMix: 0,
    alphaCutoff: 0,
  },
  {
    id: 27,
    biome: 2,
    species: "Limestone Outcrop",
    seed: 704,
    role: "rock",
    barkLayer: 35,
    leafLayer: 35,
    minH: 1.0,
    maxH: 3.2,
    k2TintMix: 0,
    alphaCutoff: 0,
  },
  {
    id: 28,
    biome: 3,
    species: "Volcanic Scoria",
    seed: 705,
    role: "rock",
    barkLayer: 36,
    leafLayer: 36,
    minH: 0.9,
    maxH: 2.8,
    k2TintMix: 0,
    alphaCutoff: 0,
  },
  {
    id: 29,
    biome: 4,
    species: "Desert Ironstone",
    seed: 706,
    role: "rock",
    barkLayer: 37,
    leafLayer: 37,
    minH: 1.0,
    maxH: 3.4,
    k2TintMix: 0,
    alphaCutoff: 0,
  },

  // 2 ProcThreeTree uprooted fallen mossy logs (ids 30..31, reuse bark layers 2 & 6 — +0 B to KTT1!)
  {
    id: 30,
    biome: 0,
    species: "Indian Banyan",
    seed: 801,
    role: "log",
    barkLayer: 2,
    leafLayer: 2,
    minH: 2.2,
    maxH: 4.5,
    k2TintMix: 0,
    alphaCutoff: 0,
  },
  {
    id: 31,
    biome: 3,
    species: "Sitka Spruce",
    seed: 802,
    role: "log",
    barkLayer: 6,
    leafLayer: 6,
    minH: 2.0,
    maxH: 4.2,
    k2TintMix: 0,
    alphaCutoff: 0,
  },
] as const;

export interface PackedFloraModel {
  speciesId: number;
  lod: number;
  barkLayer: number;
  leafLayer: number;
  radius: number;
  vertexCount: number;
  indexCount: number;
  baseVertex: number;
  firstIndex: number;
}

export interface PackedEdmundsFlora {
  lo: [number, number, number];
  ext: [number, number, number];
  models: PackedFloraModel[];
  vertices: Uint8Array<ArrayBuffer>;
  indices: Uint16Array<ArrayBuffer>;
}

export interface PackedEdmundsFloraTex {
  layers: number;
  albedoSize: number;
  normSize: number;
  impLayers: number;
  impSize: number;
  impNormSize: number;
  /** layers * albedoSize * albedoSize * 4 bytes (RGBA8) */
  albedo: Uint8Array<ArrayBuffer>;
  /** layers * normSize * normSize * 4 bytes (RGBA8: RG=normal.xy, B=roughness, A=AO) */
  normRough: Uint8Array<ArrayBuffer>;
  /** impLayers * impSize * impSize * 4 bytes (RGBA8: 2x2 multi-angle botanical sprites) */
  impAlbedo: Uint8Array<ArrayBuffer>;
  /** impLayers * impNormSize * impNormSize * 4 bytes (RGBA8: RGB=canonical normal, A=canopy AO) */
  impNormAO: Uint8Array<ArrayBuffer>;
}

export interface LoadedEdmundsFlora {
  geo: PackedEdmundsFlora;
  tex: PackedEdmundsFloraTex;
  decodeMs: number;
}

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);

/** Encode a single 16-byte KTF1 vertex (matKind: 0 = bark, 1 = stone, 2 = leaf). */
export function encodeFloraVertex(
  out: DataView,
  at: number,
  lo: readonly number[],
  ext: readonly number[],
  px: number,
  py: number,
  pz: number,
  windWeight: number,
  nx: number,
  ny: number,
  nz: number,
  u: number,
  v: number,
  matKind: 0 | 1 | 2,
  aoShade: number,
): void {
  out.setUint16(at + 0, Math.round(clamp01((px - lo[0]!) / ext[0]!) * 65535), true);
  out.setUint16(at + 2, Math.round(clamp01((py - lo[1]!) / ext[1]!) * 65535), true);
  out.setUint16(at + 4, Math.round(clamp01((pz - lo[2]!) / ext[2]!) * 65535), true);
  out.setUint16(at + 6, Math.round(clamp01(windWeight) * 65535), true);
  const [ox, oy] = octEncode(nx, ny, nz);
  out.setInt16(at + 8, Math.round(Math.max(-1, Math.min(1, ox)) * 32767), true);
  out.setInt16(at + 10, Math.round(Math.max(-1, Math.min(1, oy)) * 32767), true);
  const uq = matKind === 0 ? clamp01((u + 4) / 16) : clamp01(u);
  const vq = matKind === 0 ? clamp01((v + 4) / 32) : clamp01(v);
  out.setUint8(at + 12, Math.round(uq * 255));
  out.setUint8(at + 13, Math.round(vq * 255));
  out.setUint8(at + 14, matKind === 2 ? 255 : matKind === 1 ? 128 : 0);
  out.setUint8(at + 15, Math.round(clamp01(aoShade) * 255));
}

export function decodeFloraVertex(p: PackedEdmundsFlora, i: number) {
  const v = new DataView(p.vertices.buffer, p.vertices.byteOffset + i * EDMUNDS_FLORA_VERTEX_BYTES, EDMUNDS_FLORA_VERTEX_BYTES);
  const px = p.lo[0] + p.ext[0] * (v.getUint16(0, true) / 65535);
  const py = p.lo[1] + p.ext[1] * (v.getUint16(2, true) / 65535);
  const pz = p.lo[2] + p.ext[2] * (v.getUint16(4, true) / 65535);
  const wind = v.getUint16(6, true) / 65535;
  const n = octDecode(Math.max(v.getInt16(8, true) / 32767, -1), Math.max(v.getInt16(10, true) / 32767, -1));
  const u = v.getUint8(12) / 255;
  const tv = v.getUint8(13) / 255;
  const isLeaf = v.getUint8(14) > 127;
  const ao = v.getUint8(15) / 255;
  return { pos: [px, py, pz] as [number, number, number], wind, n, u, v: tv, isLeaf, ao };
}

export function encodeEdmundsFlora(p: PackedEdmundsFlora): Uint8Array<ArrayBuffer> {
  const recBytes = p.models.length * GEO_RECORD;
  const vOff = GEO_HEADER + recBytes;
  const iOff = vOff + p.vertices.byteLength;
  const total = iOff + p.indices.byteLength;
  const buf = new ArrayBuffer(total);
  const dv = new DataView(buf);
  dv.setUint32(0, KTF1_MAGIC, true);
  dv.setUint32(4, 1, true); // version 1
  dv.setUint32(8, p.models.length, true);
  dv.setUint32(12, EDMUNDS_FLORA_VERTEX_BYTES, true);
  dv.setUint32(16, vOff, true);
  dv.setUint32(20, p.vertices.byteLength, true);
  dv.setUint32(24, iOff, true);
  dv.setUint32(28, p.indices.length, true);
  for (let a = 0; a < 3; a++) dv.setFloat32(32 + a * 4, p.lo[a]!, true);
  for (let a = 0; a < 3; a++) dv.setFloat32(44 + a * 4, p.ext[a]!, true);
  let at = GEO_HEADER;
  for (const m of p.models) {
    dv.setUint32(at + 0, m.speciesId, true);
    dv.setUint32(at + 4, m.lod, true);
    dv.setUint32(at + 8, m.barkLayer, true);
    dv.setUint32(at + 12, m.leafLayer, true);
    dv.setFloat32(at + 16, m.radius, true);
    dv.setUint32(at + 20, m.vertexCount, true);
    dv.setUint32(at + 24, m.indexCount, true);
    dv.setUint32(at + 28, m.baseVertex, true);
    dv.setUint32(at + 32, m.firstIndex, true);
    at += GEO_RECORD;
  }
  new Uint8Array(buf, vOff, p.vertices.byteLength).set(p.vertices);
  new Uint16Array(buf, iOff, p.indices.length).set(p.indices);
  return new Uint8Array(buf);
}

export function decodeEdmundsFlora(raw: ArrayBuffer | Uint8Array): PackedEdmundsFlora {
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  if (bytes.byteLength < GEO_HEADER || bytes.byteLength > MAX_BYTES) throw new Error("Invalid KTF1 size");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== KTF1_MAGIC) throw new Error("Bad KTF1 magic");
  if (dv.getUint32(4, true) !== 1) throw new Error("Unsupported KTF1 version");
  const count = dv.getUint32(8, true);
  const stride = dv.getUint32(12, true);
  if (count < 1 || count > 256 || stride !== EDMUNDS_FLORA_VERTEX_BYTES) throw new Error("Invalid KTF1 header");
  const vOff = dv.getUint32(16, true);
  const vBytes = dv.getUint32(20, true);
  const iOff = dv.getUint32(24, true);
  const iCount = dv.getUint32(28, true);
  if (vOff < GEO_HEADER + count * GEO_RECORD || vOff + vBytes > bytes.byteLength || iOff + iCount * 2 > bytes.byteLength) {
    throw new Error("KTF1 section out of bounds");
  }
  const lo: [number, number, number] = [dv.getFloat32(32, true), dv.getFloat32(36, true), dv.getFloat32(40, true)];
  const ext: [number, number, number] = [dv.getFloat32(44, true), dv.getFloat32(48, true), dv.getFloat32(52, true)];
  const models: PackedFloraModel[] = [];
  let at = GEO_HEADER;
  for (let i = 0; i < count; i++) {
    models.push({
      speciesId: dv.getUint32(at + 0, true),
      lod: dv.getUint32(at + 4, true),
      barkLayer: dv.getUint32(at + 8, true),
      leafLayer: dv.getUint32(at + 12, true),
      radius: dv.getFloat32(at + 16, true),
      vertexCount: dv.getUint32(at + 20, true),
      indexCount: dv.getUint32(at + 24, true),
      baseVertex: dv.getUint32(at + 28, true),
      firstIndex: dv.getUint32(at + 32, true),
    });
    at += GEO_RECORD;
  }
  const vertices = new Uint8Array(vBytes);
  vertices.set(bytes.subarray(vOff, vOff + vBytes));
  const idxBytes = new Uint8Array(iCount * 2);
  idxBytes.set(bytes.subarray(iOff, iOff + iCount * 2));
  const indices = new Uint16Array(idxBytes.buffer);
  return { lo, ext, models, vertices, indices };
}

export function encodeEdmundsFloraTex(t: PackedEdmundsFloraTex): Uint8Array<ArrayBuffer> {
  const total = TEX_HEADER + t.albedo.byteLength + t.normRough.byteLength + t.impAlbedo.byteLength + t.impNormAO.byteLength;
  const buf = new ArrayBuffer(total);
  const dv = new DataView(buf);
  dv.setUint32(0, KTT1_MAGIC, true);
  dv.setUint32(4, 2, true); // version 2: includes 24-species multi-angle impostor sprites
  dv.setUint32(8, t.layers, true);
  dv.setUint32(12, t.albedoSize, true);
  dv.setUint32(16, t.normSize, true);
  dv.setUint32(20, t.albedo.byteLength, true);
  dv.setUint32(24, t.normRough.byteLength, true);
  dv.setUint32(28, t.impLayers, true);
  dv.setUint32(32, t.impSize, true);
  dv.setUint32(36, t.impNormSize, true);
  dv.setUint32(40, t.impAlbedo.byteLength, true);
  dv.setUint32(44, t.impNormAO.byteLength, true);
  let off = TEX_HEADER;
  new Uint8Array(buf, off, t.albedo.byteLength).set(t.albedo);
  off += t.albedo.byteLength;
  new Uint8Array(buf, off, t.normRough.byteLength).set(t.normRough);
  off += t.normRough.byteLength;
  new Uint8Array(buf, off, t.impAlbedo.byteLength).set(t.impAlbedo);
  off += t.impAlbedo.byteLength;
  new Uint8Array(buf, off, t.impNormAO.byteLength).set(t.impNormAO);
  return new Uint8Array(buf);
}

export function decodeEdmundsFloraTex(raw: ArrayBuffer | Uint8Array): PackedEdmundsFloraTex {
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  if (bytes.byteLength < TEX_HEADER || bytes.byteLength > MAX_BYTES) throw new Error("Invalid KTT1 size");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== KTT1_MAGIC) throw new Error("Bad KTT1 magic");
  if (dv.getUint32(4, true) !== 2) throw new Error("Unsupported KTT1 version");
  const layers = dv.getUint32(8, true);
  const albedoSize = dv.getUint32(12, true);
  const normSize = dv.getUint32(16, true);
  const aBytes = dv.getUint32(20, true);
  const nBytes = dv.getUint32(24, true);
  const impLayers = dv.getUint32(28, true);
  const impSize = dv.getUint32(32, true);
  const impNormSize = dv.getUint32(36, true);
  const iaBytes = dv.getUint32(40, true);
  const inBytes = dv.getUint32(44, true);
  if (
    layers < 1 ||
    layers > 64 ||
    impLayers < 1 ||
    impLayers > 64 ||
    aBytes !== layers * albedoSize * albedoSize * 4 ||
    nBytes !== layers * normSize * normSize * 4 ||
    iaBytes !== impLayers * impSize * impSize * 4 ||
    inBytes !== impLayers * impNormSize * impNormSize * 4 ||
    TEX_HEADER + aBytes + nBytes + iaBytes + inBytes > bytes.byteLength
  ) {
    throw new Error("Invalid KTT1 payload");
  }
  let off = TEX_HEADER;
  const albedo = new Uint8Array(aBytes);
  albedo.set(bytes.subarray(off, off + aBytes));
  off += aBytes;
  const normRough = new Uint8Array(nBytes);
  normRough.set(bytes.subarray(off, off + nBytes));
  off += nBytes;
  const impAlbedo = new Uint8Array(iaBytes);
  impAlbedo.set(bytes.subarray(off, off + iaBytes));
  off += iaBytes;
  const impNormAO = new Uint8Array(inBytes);
  impNormAO.set(bytes.subarray(off, off + inBytes));
  return { layers, albedoSize, normSize, impLayers, impSize, impNormSize, albedo, normRough, impAlbedo, impNormAO };
}

/**
 * Downsample one RGBA8 layer into a full mip chain.
 * When `preserveAlphaCutoff > 0`, applies Castaño (2010) alpha-coverage preservation so distant leaf cards never thin out.
 */
export function buildMipChain(base: Uint8Array, size: number, preserveAlphaCutoff = 0): Uint8Array<ArrayBuffer>[] {
  const mips: Uint8Array<ArrayBuffer>[] = [new Uint8Array(base)];
  let targetCov = 0;
  if (preserveAlphaCutoff > 0) {
    const cut = preserveAlphaCutoff * 255;
    let pass = 0;
    for (let i = 3; i < base.length; i += 4) if (base[i]! >= cut) pass++;
    targetCov = pass / (size * size);
  }
  let curW = size;
  let cur = mips[0]!;
  while (curW > 1) {
    const nextW = curW >> 1;
    const next = new Uint8Array(nextW * nextW * 4);
    for (let y = 0; y < nextW; y++) {
      for (let x = 0; x < nextW; x++) {
        let r = 0,
          g = 0,
          b = 0,
          a = 0,
          wSum = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const idx = ((y * 2 + dy) * curW + (x * 2 + dx)) * 4;
            const ca = cur[idx + 3]!;
            const w = preserveAlphaCutoff > 0 ? Math.max(ca / 255, 0.01) : 1;
            r += cur[idx]! * w;
            g += cur[idx + 1]! * w;
            b += cur[idx + 2]! * w;
            a += ca;
            wSum += w;
          }
        }
        const out = (y * nextW + x) * 4;
        next[out] = Math.round(r / wSum);
        next[out + 1] = Math.round(g / wSum);
        next[out + 2] = Math.round(b / wSum);
        next[out + 3] = Math.round(a * 0.25);
      }
    }
    if (preserveAlphaCutoff > 0 && targetCov > 0.01 && nextW >= 4) {
      // Binary search alpha scale so fraction of texels >= cutoff matches mip 0 coverage
      const cut = preserveAlphaCutoff * 255;
      let lo = 0.5,
        hi = 4.0;
      for (let iter = 0; iter < 8; iter++) {
        const mid = 0.5 * (lo + hi);
        let pass = 0;
        for (let i = 3; i < next.length; i += 4) if (next[i]! * mid >= cut) pass++;
        if (pass / (nextW * nextW) < targetCov) lo = mid;
        else hi = mid;
      }
      const scale = 0.5 * (lo + hi);
      for (let i = 3; i < next.length; i += 4) next[i] = Math.min(255, Math.round(next[i]! * scale));
    }
    mips.push(next);
    cur = next;
    curW = nextW;
  }
  return mips;
}

if (typeof location !== "undefined") {
  try {
    noteAsset(new URL(floraGeoUrl, location.href).href);
    noteAsset(new URL(floraTexUrl, location.href).href);
  } catch {
    /* non-browser environment */
  }
}

let pending: Promise<LoadedEdmundsFlora> | null = null;

/** Lazily fetch & decode Edmunds' KTF1 flora geometry + KTT1 PBR texture pack (only called when approaching Edmunds). */
export function loadEdmundsFlora(): Promise<LoadedEdmundsFlora> {
  pending ??= (async () => {
    const t0 = performance.now();
    const gHref = typeof location !== "undefined" ? new URL(floraGeoUrl, location.href).href : floraGeoUrl;
    const tHref = typeof location !== "undefined" ? new URL(floraTexUrl, location.href).href : floraTexUrl;
    const [gRes, tRes] = await Promise.all([fetch(gHref), fetch(tHref)]);
    if (!gRes.ok) throw new Error(`edmunds flora geo: ${gRes.status}`);
    if (!tRes.ok) throw new Error(`edmunds flora tex: ${tRes.status}`);
    const [gBuf, tBuf] = await Promise.all([inflated(gRes), inflated(tRes)]);
    return {
      geo: decodeEdmundsFlora(gBuf),
      tex: decodeEdmundsFloraTex(tBuf),
      decodeMs: performance.now() - t0,
    };
  })().catch((e) => {
    pending = null;
    throw e;
  });
  return pending;
}

export function forgetEdmundsFlora(): void {
  pending = null;
}
