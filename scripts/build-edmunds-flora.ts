// Offline Bun build script: generates Edmunds' 24-species AAA K2 flora (KTF1 geometry + KTT1 PBR textures)
// from SamG-Coder/ProcThreeTree (MIT). ZERO Three.js enters the runtime WebGPU bundle.
//
// Usage:
//   PROCTHREETREE_DIR=/tmp/ProcThreeTree bun scripts/build-edmunds-flora.ts
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { MeshoptEncoder } from "meshoptimizer";
import {
  EDMUNDS_FLORA_ALBEDO_SIZE,
  EDMUNDS_FLORA_BARK_LAYERS,
  EDMUNDS_FLORA_NORM_SIZE,
  EDMUNDS_FLORA_SPECIES,
  EDMUNDS_FLORA_TEX_LAYERS,
  EDMUNDS_FLORA_VERTEX_BYTES,
  encodeEdmundsFlora,
  encodeEdmundsFloraTex,
  encodeFloraVertex,
  type PackedFloraModel,
} from "../src/vegetation/edmunds-flora";

await MeshoptEncoder.ready;

const pttDir = process.env.PROCTHREETREE_DIR ?? "/tmp/ProcThreeTree";
const ptt = await import(join(pttDir, "src/index.js"));
const { ThreeJSTreeGen, createMeshLOD, generateMaps } = ptt;

// 8 representative bark species for bark layers 0..7
const BARK_REPS: readonly { layer: number; species: string; seed: number }[] = [
  { layer: 0, species: "Australian Boab", seed: 101 }, // smooth pale bulbous bark
  { layer: 1, species: "Dragon's Blood Tree", seed: 102 }, // rugged pale grey-silver arid bark
  { layer: 2, species: "Indian Banyan", seed: 103 }, // fluted tropical grey-brown bark
  { layer: 3, species: "Cedar of Lebanon", seed: 202 }, // plated reddish-brown conifer/pine bark
  { layer: 4, species: "Coconut Palm", seed: 301 }, // ringed fibrous palm/tree-fern trunk
  { layer: 5, species: "Ghost Gum", seed: 201 }, // luminous white-cream eucalypt bark
  { layer: 6, species: "Sitka Spruce", seed: 401 }, // dark scaly alpine conifer bark
  { layer: 7, species: "Desert Oak", seed: 504 }, // deeply fissured dark arid bark
];

interface RawVert {
  px: number;
  py: number;
  pz: number;
  wind: number;
  nx: number;
  ny: number;
  nz: number;
  u: number;
  v: number;
  isLeaf: boolean;
  ao: number;
}

interface RawModel {
  speciesId: number;
  lod: number;
  barkLayer: number;
  leafLayer: number;
  radius: number;
  verts: RawVert[];
  indices: Uint32Array;
}

/** Pick a `createMeshLOD` factor that lands near `targetTris` using a fast binary search. */
function buildLodMesh(tree: any, targetTris: number) {
  const fullTris = (tree.children[0].geometry.index.count + tree.children[1].geometry.index.count) / 3;
  if (fullTris <= targetTris * 1.1) return tree;
  let lo = 0.002;
  let hi = 0.45;
  let best = createMeshLOD(tree, 0.05);
  let bestErr = Math.abs((best.children[0].geometry.index.count + best.children[1].geometry.index.count) / 3 - targetTris);
  for (let i = 0; i < 8; i++) {
    const mid = Math.sqrt(lo * hi);
    const cand = createMeshLOD(tree, mid);
    const tris = (cand.children[0].geometry.index.count + cand.children[1].geometry.index.count) / 3;
    const err = Math.abs(tris - targetTris);
    if (err < bestErr) {
      best = cand;
      bestErr = err;
    }
    if (tris > targetTris) hi = mid;
    else lo = mid;
  }
  return best;
}

/** Extract wood + foliage BufferGeometries into canonical Z-up height-1 frame (foot at z=0). */
function extractCanonical(meshGroup: any, speciesId: number, lod: number, barkLayer: number, leafLayer: number): RawModel {
  const wood = meshGroup.children[0].geometry;
  const foliage = meshGroup.children[1].geometry;

  // Compute exact Y extent across wood + foliage in Three.js Y-up space
  let minY = Infinity,
    maxY = -Infinity;
  for (const g of [wood, foliage]) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const H = Math.max(maxY - minY, 0.05);
  const invH = 1 / H;

  const verts: RawVert[] = [];
  const rawIndices: number[] = [];
  let maxR = 0.05;

  const pushGeo = (g: any, isLeaf: boolean) => {
    const pos = g.attributes.position;
    const nrm = g.attributes.normal;
    const uv = g.attributes.uv;
    const col = g.attributes.color;
    const wind = g.attributes.wind;
    const idx = g.index;
    const base = verts.length;

    for (let i = 0; i < pos.count; i++) {
      // Three.js Y-up (x, y, z) -> Canonical Z-up (x, -z, y - minY) / H
      const px = pos.getX(i) * invH;
      const py = -pos.getZ(i) * invH;
      const pz = (pos.getY(i) - minY) * invH;
      const r = Math.hypot(px, py);
      if (r > maxR) maxR = r;

      let nx = nrm ? nrm.getX(i) : 0;
      let ny = nrm ? -nrm.getZ(i) : 0;
      let nz = nrm ? nrm.getY(i) : 1;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;

      const u = uv ? uv.getX(i) : 0.5;
      const v = uv ? uv.getY(i) : 0.5;

      // ProcThreeTree bakes voxelized canopy AO into vertex `color`
      let ao = 0.85;
      if (col) {
        const cr = col.getX(i),
          cg = col.getY(i),
          cb = col.getZ(i);
        ao = Math.min(1, Math.max(0.15, 0.2126 * cr + 0.7152 * cg + 0.0722 * cb));
      }

      // Per-vertex wind flex weight: leaf-wind attribute (component X) or trunk sway (pz^2)
      let w = Math.min(1, pz * pz);
      if (isLeaf && wind) {
        w = Math.min(1, Math.max(0, 0.35 * pz * pz + 0.65 * wind.getX(i)));
      }

      verts.push({ px, py, pz, wind: w, nx, ny, nz, u, v, isLeaf, ao });
    }

    if (idx) {
      for (let i = 0; i < idx.count; i++) rawIndices.push(base + idx.getX(i));
    } else {
      for (let i = 0; i < pos.count; i++) rawIndices.push(base + i);
    }
  };

  pushGeo(wood, false);
  pushGeo(foliage, true);

  if (verts.length > 65535) {
    throw new Error(`Species ${speciesId} LOD ${lod} exceeds uint16 vertex limit (${verts.length})`);
  }

  // Reorder triangles & vertices for GPU vertex-cache locality with meshoptimizer
  const indices = new Uint32Array(rawIndices);
  const [remap, newCount] = MeshoptEncoder.reorderMesh(indices, true, false);
  const reordered = new Array<RawVert>(newCount);
  for (let i = 0; i < remap.length; i++) {
    const to = remap[i]!;
    if (to !== 0xffffffff) reordered[to] = verts[i]!;
  }

  return { speciesId, lod, barkLayer, leafLayer, radius: maxR, verts: reordered, indices };
}

/** Box-filter downsample RGBA8 image (512 -> 256 or 128) with coverage-weighted RGB for cutout leaves. */
function downsampleRgba(src: Uint8Array, srcW: number, dstW: number, cutout: boolean): Uint8Array {
  const step = srcW / dstW;
  const out = new Uint8Array(dstW * dstW * 4);
  for (let y = 0; y < dstW; y++) {
    for (let x = 0; x < dstW; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        wSum = 0;
      for (let dy = 0; dy < step; dy++) {
        for (let dx = 0; dx < step; dx++) {
          const i = ((y * step + dy) * srcW + (x * step + dx)) * 4;
          const ca = src[i + 3]!;
          const w = cutout ? Math.max(ca / 255, 0.01) : 1;
          r += src[i]! * w;
          g += src[i + 1]! * w;
          b += src[i + 2]! * w;
          a += ca;
          wSum += w;
        }
      }
      const o = (y * dstW + x) * 4;
      out[o] = Math.round(r / wSum);
      out[o + 1] = Math.round(g / wSum);
      out[o + 2] = Math.round(b / wSum);
      out[o + 3] = Math.round(a / (step * step));
    }
  }
  return out;
}

/** Combine ProcThreeTree normal (RG) + ORM (roughness=G, AO=R) into compact 128x128 RGBA8. */
function packNormRough(norm: Uint8Array, orm: Uint8Array, srcW: number, dstW: number): Uint8Array {
  const step = srcW / dstW;
  const out = new Uint8Array(dstW * dstW * 4);
  const inv = 1 / (step * step);
  for (let y = 0; y < dstW; y++) {
    for (let x = 0; x < dstW; x++) {
      let nx = 0,
        ny = 0,
        rough = 0,
        ao = 0;
      for (let dy = 0; dy < step; dy++) {
        for (let dx = 0; dx < step; dx++) {
          const i = ((y * step + dy) * srcW + (x * step + dx)) * 4;
          nx += norm[i]!;
          ny += norm[i + 1]!;
          ao += orm[i]!;
          rough += orm[i + 1]!;
        }
      }
      const o = (y * dstW + x) * 4;
      out[o] = Math.round(nx * inv);
      out[o + 1] = Math.round(ny * inv);
      out[o + 2] = Math.round(rough * inv);
      out[o + 3] = Math.round(ao * inv);
    }
  }
  return out;
}

const t0 = performance.now();
console.log(`Building Edmunds AAA Flora (24 species x 2 LODs + 32 PBR texture layers) from ${pttDir}...`);

const rawModels: RawModel[] = [];
const manifestSpecies: Record<string, unknown>[] = [];

// Texture pack buffers
const albedoPack = new Uint8Array(EDMUNDS_FLORA_TEX_LAYERS * EDMUNDS_FLORA_ALBEDO_SIZE * EDMUNDS_FLORA_ALBEDO_SIZE * 4);
const normPack = new Uint8Array(EDMUNDS_FLORA_TEX_LAYERS * EDMUNDS_FLORA_NORM_SIZE * EDMUNDS_FLORA_NORM_SIZE * 4);

// 1. Generate 8 distinct PBR bark layers (0..7)
for (const b of BARK_REPS) {
  const maps = generateMaps({ species: b.species, seed: b.seed }, "bark");
  const w = maps.albedo.image.width;
  const alb = downsampleRgba(maps.albedo.image.data, w, EDMUNDS_FLORA_ALBEDO_SIZE, false);
  // Ensure bark alpha = 255
  for (let i = 3; i < alb.length; i += 4) alb[i] = 255;
  const nr = packNormRough(maps.normal.image.data, maps.orm.image.data, w, EDMUNDS_FLORA_NORM_SIZE);
  albedoPack.set(alb, b.layer * EDMUNDS_FLORA_ALBEDO_SIZE * EDMUNDS_FLORA_ALBEDO_SIZE * 4);
  normPack.set(nr, b.layer * EDMUNDS_FLORA_NORM_SIZE * EDMUNDS_FLORA_NORM_SIZE * 4);
}
console.log(`  Baked ${EDMUNDS_FLORA_BARK_LAYERS} PBR bark layers.`);

// 2. Generate 24 species geometries (LOD 0 hero + LOD 1 mid-range) + 24 species-specific PBR leaf textures (layers 8..31)
for (const sp of EDMUNDS_FLORA_SPECIES) {
  const tree = new ThreeJSTreeGen({ species: sp.species, seed: sp.seed });
  // Tight AAA budgets: Hero LOD 0 ~4 500 tris (0..135 m), Mid LOD 1 ~1 800 tris (135..580 m & shadows)
  const targetLod0 = sp.role === "shrub" || sp.role === "understory" ? 2600 : 4600;
  const targetLod1 = sp.role === "shrub" || sp.role === "understory" ? 1100 : 1850;
  const m0 = buildLodMesh(tree, targetLod0);
  const m1 = buildLodMesh(tree, targetLod1);

  const r0 = extractCanonical(m0, sp.id, 0, sp.barkLayer, sp.leafLayer);
  const r1 = extractCanonical(m1, sp.id, 1, sp.barkLayer, sp.leafLayer);
  rawModels.push(r0, r1);

  const lMaps = generateMaps({ species: sp.species, seed: sp.seed }, "leaf");
  const lw = lMaps.albedo.image.width;
  const lAlb = downsampleRgba(lMaps.albedo.image.data, lw, EDMUNDS_FLORA_ALBEDO_SIZE, true);
  const lNr = packNormRough(lMaps.normal.image.data, lMaps.orm.image.data, lw, EDMUNDS_FLORA_NORM_SIZE);
  albedoPack.set(lAlb, sp.leafLayer * EDMUNDS_FLORA_ALBEDO_SIZE * EDMUNDS_FLORA_ALBEDO_SIZE * 4);
  normPack.set(lNr, sp.leafLayer * EDMUNDS_FLORA_NORM_SIZE * EDMUNDS_FLORA_NORM_SIZE * 4);

  manifestSpecies.push({
    id: sp.id,
    biome: sp.biome,
    species: sp.species,
    role: sp.role,
    barkLayer: sp.barkLayer,
    leafLayer: sp.leafLayer,
    radius: Number(r0.radius.toFixed(4)),
    lod0Tris: r0.indices.length / 3,
    lod1Tris: r1.indices.length / 3,
    lod0Verts: r0.verts.length,
    lod1Verts: r1.verts.length,
  });
  console.log(
    `  [${String(sp.id).padStart(2)}] ${sp.species.padEnd(22)} LOD0=${String(r0.indices.length / 3).padStart(5)} tris  LOD1=${String(r1.indices.length / 3).padStart(4)} tris  r=${r0.radius.toFixed(2)}`,
  );
}

// 3. Quantize all 48 models into one shared KTF1 vertex + index blob
const lo: [number, number, number] = [Infinity, Infinity, Infinity];
const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
for (const m of rawModels) {
  for (const v of m.verts) {
    if (v.px < lo[0]) lo[0] = v.px;
    if (v.py < lo[1]) lo[1] = v.py;
    if (v.pz < lo[2]) lo[2] = v.pz;
    if (v.px > hi[0]) hi[0] = v.px;
    if (v.py > hi[1]) hi[1] = v.py;
    if (v.pz > hi[2]) hi[2] = v.pz;
  }
}
const ext: [number, number, number] = [
  Math.fround(Math.max(hi[0] - lo[0], 1e-5) * (1 + 1e-5)),
  Math.fround(Math.max(hi[1] - lo[1], 1e-5) * (1 + 1e-5)),
  Math.fround(Math.max(hi[2] - lo[2], 1e-5) * (1 + 1e-5)),
];
lo[0] = Math.fround(lo[0]);
lo[1] = Math.fround(lo[1]);
lo[2] = Math.fround(lo[2]);

const totalVerts = rawModels.reduce((s, m) => s + m.verts.length, 0);
const totalIndices = rawModels.reduce((s, m) => s + m.indices.length, 0);
const vertices = new Uint8Array(totalVerts * EDMUNDS_FLORA_VERTEX_BYTES);
const indices = new Uint16Array(totalIndices + (totalIndices & 1));
const vDv = new DataView(vertices.buffer);

const packedModels: PackedFloraModel[] = [];
let baseVertex = 0;
let firstIndex = 0;
for (const m of rawModels) {
  for (let i = 0; i < m.verts.length; i++) {
    const v = m.verts[i]!;
    encodeFloraVertex(
      vDv,
      (baseVertex + i) * EDMUNDS_FLORA_VERTEX_BYTES,
      lo,
      ext,
      v.px,
      v.py,
      v.pz,
      v.wind,
      v.nx,
      v.ny,
      v.nz,
      v.u,
      v.v,
      v.isLeaf,
      v.ao,
    );
  }
  for (let i = 0; i < m.indices.length; i++) indices[firstIndex + i] = m.indices[i]!;
  packedModels.push({
    speciesId: m.speciesId,
    lod: m.lod,
    barkLayer: m.barkLayer,
    leafLayer: m.leafLayer,
    radius: m.radius,
    vertexCount: m.verts.length,
    indexCount: m.indices.length,
    baseVertex,
    firstIndex,
  });
  baseVertex += m.verts.length;
  firstIndex += m.indices.length;
}

const geoRaw = encodeEdmundsFlora({ lo, ext, models: packedModels, vertices, indices });
const geoGz = Bun.gzipSync(geoRaw, { level: 9 });
const geoHash = createHash("sha256").update(geoGz).digest("hex").slice(0, 16);

const texRaw = encodeEdmundsFloraTex({
  layers: EDMUNDS_FLORA_TEX_LAYERS,
  albedoSize: EDMUNDS_FLORA_ALBEDO_SIZE,
  normSize: EDMUNDS_FLORA_NORM_SIZE,
  albedo: albedoPack,
  normRough: normPack,
});
const texGz = Bun.gzipSync(texRaw, { level: 9 });
const texHash = createHash("sha256").update(texGz).digest("hex").slice(0, 16);

const outDir = "assets/vegetation";
mkdirSync(outDir, { recursive: true });
// Clean previous content-addressed edmunds-flora binaries
for (const f of readdirSync(outDir)) {
  if (/^edmunds-flora-(v1|tex-v1)-[0-9a-f]+\.bin$/.test(f)) rmSync(join(outDir, f));
}

const geoFile = `edmunds-flora-v1-${geoHash}.bin`;
const texFile = `edmunds-flora-tex-v1-${texHash}.bin`;
await Bun.write(join(outDir, geoFile), geoGz);
await Bun.write(join(outDir, texFile), texGz);
await Bun.write(
  join(outDir, "edmunds-flora-v1.json"),
  JSON.stringify(
    {
      format: "KTF1+KTT1",
      source: "SamG-Coder/ProcThreeTree (MIT)",
      geoFile,
      geoRawBytes: geoRaw.byteLength,
      geoBytes: geoGz.byteLength,
      texFile,
      texRawBytes: texRaw.byteLength,
      texBytes: texGz.byteLength,
      albedoSize: EDMUNDS_FLORA_ALBEDO_SIZE,
      normSize: EDMUNDS_FLORA_NORM_SIZE,
      layers: EDMUNDS_FLORA_TEX_LAYERS,
      box: { lo, ext },
      totalVerts,
      totalTris: totalIndices / 3,
      species: manifestSpecies,
    },
    null,
    2,
  ) + "\n",
);

await Bun.write(
  "src/vegetation/edmunds-flora-url.ts",
  `// Generated by scripts/build-edmunds-flora.ts; content-addressed Edmunds AAA flora assets.\nimport floraGeoUrl from "../../assets/vegetation/${geoFile}" with { type: "file" };\nimport floraTexUrl from "../../assets/vegetation/${texFile}" with { type: "file" };\nexport { floraGeoUrl, floraTexUrl };\n`,
);

console.log(
  `\nDone in ${((performance.now() - t0) / 1000).toFixed(2)}s:` +
    `\n  ${geoFile}: ${(geoGz.byteLength / 1e6).toFixed(2)} MB gz (${(geoRaw.byteLength / 1e6).toFixed(2)} MB raw, ${totalVerts} verts, ${Math.round(totalIndices / 3)} tris)` +
    `\n  ${texFile}: ${(texGz.byteLength / 1e6).toFixed(2)} MB gz (${(texRaw.byteLength / 1e6).toFixed(2)} MB raw, ${EDMUNDS_FLORA_TEX_LAYERS} PBR layers)`,
);
