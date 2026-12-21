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
  EDMUNDS_FLORA_IMP_NORM_SIZE,
  EDMUNDS_FLORA_IMP_SIZE,
  EDMUNDS_FLORA_NORM_SIZE,
  EDMUNDS_FLORA_SPECIES,
  EDMUNDS_FLORA_TEX_LAYERS,
  EDMUNDS_FLORA_TREE_COUNT,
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
  matKind: 0 | 1 | 2;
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
function extractCanonical(
  meshGroup: any,
  speciesId: number,
  lod: number,
  barkLayer: number,
  leafLayer: number,
  isRock = false,
  woodOnly = false,
): RawModel {
  const wood = meshGroup.children[0].geometry;
  const foliage = meshGroup.children[1].geometry;

  // Compute exact Y extent across wood + foliage in Three.js Y-up space
  let minY = Infinity,
    maxY = -Infinity;
  for (const g of isRock || woodOnly ? [wood] : [wood, foliage]) {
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

  const pushGeo = (g: any, matKind: 0 | 1 | 2) => {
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

      // Per-vertex wind flex weight: rocks & fallen logs are 100% rigid (0), bark sways with pz^2, leaves use leaf-wind
      let w = matKind === 1 || woodOnly ? 0 : Math.min(1, pz * pz);
      if (matKind === 2 && wind) {
        w = Math.min(1, Math.max(0, 0.35 * pz * pz + 0.65 * wind.getX(i)));
      }

      verts.push({ px, py, pz, wind: w, nx, ny, nz, u, v, matKind, ao });
    }

    if (idx) {
      for (let i = 0; i < idx.count; i++) rawIndices.push(base + idx.getX(i));
    } else {
      for (let i = 0; i < pos.count; i++) rawIndices.push(base + i);
    }
  };

  pushGeo(wood, isRock ? 1 : 0);
  if (!isRock && !woodOnly && foliage.attributes.position.count > 0) pushGeo(foliage, 2);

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

/**
 * Software-rasterize 4 orthographic views (2x2 atlas) of a canonical Z-up ProcThreeTree model using its exact
 * bark & leaf PBR textures, 2x supersampled + border-dilated to eliminate black alpha fringes:
 *   Tile (0, 0): Front 0 deg  (px in [-R, R], pz in [0, 1])
 *   Tile (1, 0): Side 90 deg  (py in [-R, R], pz in [0, 1])
 *   Tile (0, 1): Elevated 35 deg (azimuth 45 deg, pitch 35 deg)
 *   Tile (1, 1): Top-down 90 deg (px in [-R, R], py in [-R, R])
 */
function bakeSpeciesImpostor(
  m: RawModel,
  barkAlb: Uint8Array,
  leafAlb: Uint8Array,
  texSize: number,
  alphaCutoff: number,
): { impAlb: Uint8Array; impNorm: Uint8Array } {
  const tileOut = EDMUNDS_FLORA_IMP_SIZE / 2; // 128
  const tileNorm = EDMUNDS_FLORA_IMP_NORM_SIZE / 2; // 64
  const SS = tileOut * 2; // 256 (2x supersampled)
  const impAlb = new Uint8Array(EDMUNDS_FLORA_IMP_SIZE * EDMUNDS_FLORA_IMP_SIZE * 4);
  const impNorm = new Uint8Array(EDMUNDS_FLORA_IMP_NORM_SIZE * EDMUNDS_FLORA_IMP_NORM_SIZE * 4);
  const R = Math.max(m.radius * 1.04, 0.12);
  const cut255 = alphaCutoff * 255;

  const sampleTex = (tex: Uint8Array, u: number, v: number, repeat: boolean) => {
    let uu = repeat ? u - Math.floor(u) : Math.min(Math.max(u, 0), 0.9999);
    let vv = repeat ? v - Math.floor(v) : Math.min(Math.max(v, 0), 0.9999);
    if (uu < 0) uu += 1;
    if (vv < 0) vv += 1;
    const x = Math.min(texSize - 1, Math.floor(uu * texSize));
    const y = Math.min(texSize - 1, Math.floor(vv * texSize));
    return (y * texSize + x) * 4;
  };

  // Project canonical (px, py, pz) into [sx, sy, depth] for view 0..3
  const project = (view: number, px: number, py: number, pz: number): [number, number, number] => {
    if (view === 0) {
      // Front 0 deg
      return [(px / R) * 0.5 + 0.5, 1 - pz, py];
    }
    if (view === 1) {
      // Side 90 deg
      return [(py / R) * 0.5 + 0.5, 1 - pz, -px];
    }
    if (view === 2) {
      // Elevated 35 deg, azimuth 45 deg
      const c45 = 0.70710678;
      const rx = px * c45 - py * c45;
      const ry = px * c45 + py * c45;
      const cz = pz - 0.5;
      const c35 = 0.819152;
      const s35 = 0.573576;
      const ey = cz * c35 - ry * s35;
      const ez = cz * s35 + ry * c35;
      const span = Math.max(R * 1.12, 0.62);
      return [(rx / span) * 0.5 + 0.5, 0.5 - ey / (span * 2), ez];
    }
    // Top-down 90 deg
    return [(px / R) * 0.5 + 0.5, 0.5 - (py / R) * 0.5, pz];
  };

  const zBuf = new Float32Array(SS * SS);
  const cBuf = new Uint8Array(SS * SS * 4);
  const nBuf = new Uint8Array(SS * SS * 4);

  for (let view = 0; view < 4; view++) {
    zBuf.fill(-1e9);
    cBuf.fill(0);
    nBuf.fill(0);

    for (let t = 0; t < m.indices.length; t += 3) {
      const v0 = m.verts[m.indices[t]!]!;
      const v1 = m.verts[m.indices[t + 1]!]!;
      const v2 = m.verts[m.indices[t + 2]!]!;
      const p0 = project(view, v0.px, v0.py, v0.pz);
      const p1 = project(view, v1.px, v1.py, v1.pz);
      const p2 = project(view, v2.px, v2.py, v2.pz);

      const x0 = p0[0] * SS,
        y0 = p0[1] * SS;
      const x1 = p1[0] * SS,
        y1 = p1[1] * SS;
      const x2 = p2[0] * SS,
        y2 = p2[1] * SS;
      const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (Math.abs(den) < 1e-4) continue;
      const invDen = 1 / den;

      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(SS - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(SS - 1, Math.ceil(Math.max(y0, y1, y2)));
      const isLeaf = v0.matKind === 2;
      const tex = isLeaf ? leafAlb : barkAlb;

      for (let py = minY; py <= maxY; py++) {
        const cy = py + 0.5;
        for (let px = minX; px <= maxX; px++) {
          const cx = px + 0.5;
          const w0 = ((y1 - y2) * (cx - x2) + (x2 - x1) * (cy - y2)) * invDen;
          const w1 = ((y2 - y0) * (cx - x2) + (x0 - x2) * (cy - y2)) * invDen;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;

          const z = w0 * p0[2] + w1 * p1[2] + w2 * p2[2];
          const pIdx = py * SS + px;
          if (z <= zBuf[pIdx]!) continue;

          const u = w0 * v0.u + w1 * v1.u + w2 * v2.u;
          const v = w0 * v0.v + w1 * v1.v + w2 * v2.v;
          const ti = sampleTex(tex, u, v, !isLeaf);
          const a = isLeaf ? tex[ti + 3]! : 255;
          if (isLeaf && a < cut255) continue;

          zBuf[pIdx] = z;
          const o = pIdx * 4;
          cBuf[o] = tex[ti]!;
          cBuf[o + 1] = tex[ti + 1]!;
          cBuf[o + 2] = tex[ti + 2]!;
          cBuf[o + 3] = 255;

          // Blend vertex normal with volumetric crown normal for lush spherical relighting
          let nx = w0 * v0.nx + w1 * v1.nx + w2 * v2.nx;
          let ny = w0 * v0.ny + w1 * v1.ny + w2 * v2.ny;
          let nz = w0 * v0.nz + w1 * v1.nz + w2 * v2.nz;
          if (isLeaf) {
            const bx = (w0 * v0.px + w1 * v1.px + w2 * v2.px) * 2.0;
            const by = (w0 * v0.py + w1 * v1.py + w2 * v2.py) * 2.0;
            const bz = (w0 * v0.pz + w1 * v1.pz + w2 * v2.pz - 0.52) * 1.4 + 0.15;
            const bl = Math.hypot(bx, by, bz) || 1;
            nx = nx * 0.45 + (bx / bl) * 0.55;
            ny = ny * 0.45 + (by / bl) * 0.55;
            nz = nz * 0.45 + (bz / bl) * 0.55;
          }
          const nl = Math.hypot(nx, ny, nz) || 1;
          const ao = Math.min(1, Math.max(0.15, w0 * v0.ao + w1 * v1.ao + w2 * v2.ao));
          nBuf[o] = Math.round(((nx / nl) * 0.5 + 0.5) * 255);
          nBuf[o + 1] = Math.round(((ny / nl) * 0.5 + 0.5) * 255);
          nBuf[o + 2] = Math.round(((nz / nl) * 0.5 + 0.5) * 255);
          // Encode bark vs leaf slightly in AO floor (kept in [0.15, 1.0])
          nBuf[o + 3] = Math.round(ao * 255);
        }
      }
    }

    // 2x2 coverage-weighted downsample into 128x128 tile + 4x4 into 64x64 normal tile
    const tx0 = (view & 1) * tileOut;
    const ty0 = (view >> 1) * tileOut;
    const tileC = new Uint8Array(tileOut * tileOut * 4);
    for (let y = 0; y < tileOut; y++) {
      for (let x = 0; x < tileOut; x++) {
        let r = 0,
          g = 0,
          b = 0,
          a = 0,
          cnt = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const i = ((y * 2 + dy) * SS + (x * 2 + dx)) * 4;
            const ca = cBuf[i + 3]!;
            if (ca > 0) {
              r += cBuf[i]!;
              g += cBuf[i + 1]!;
              b += cBuf[i + 2]!;
              cnt++;
            }
            a += ca;
          }
        }
        const o = (y * tileOut + x) * 4;
        if (cnt > 0) {
          tileC[o] = Math.round(r / cnt);
          tileC[o + 1] = Math.round(g / cnt);
          tileC[o + 2] = Math.round(b / cnt);
          tileC[o + 3] = Math.round(a * 0.25);
        }
      }
    }
    // 2-pass RGB border dilation so transparent edge texels carry neighboring leaf/bark color (no dark halo!)
    for (let pass = 0; pass < 2; pass++) {
      const snap = tileC.slice();
      for (let y = 0; y < tileOut; y++) {
        for (let x = 0; x < tileOut; x++) {
          const o = (y * tileOut + x) * 4;
          if (snap[o + 3]! > 0) continue;
          let r = 0,
            g = 0,
            b = 0,
            cnt = 0;
          for (const [dx, dy] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ] as const) {
            const nx = x + dx,
              ny = y + dy;
            if (nx < 0 || nx >= tileOut || ny < 0 || ny >= tileOut) continue;
            const ni = (ny * tileOut + nx) * 4;
            if (snap[ni + 3]! > 0 || (pass > 0 && (snap[ni]! | snap[ni + 1]! | snap[ni + 2]!) > 0)) {
              r += snap[ni]!;
              g += snap[ni + 1]!;
              b += snap[ni + 2]!;
              cnt++;
            }
          }
          if (cnt > 0) {
            tileC[o] = Math.round(r / cnt);
            tileC[o + 1] = Math.round(g / cnt);
            tileC[o + 2] = Math.round(b / cnt);
          }
        }
      }
    }
    for (let y = 0; y < tileOut; y++) {
      impAlb.set(tileC.subarray(y * tileOut * 4, (y + 1) * tileOut * 4), ((ty0 + y) * EDMUNDS_FLORA_IMP_SIZE + tx0) * 4);
    }

    // 4x4 downsample normal+AO into 64x64 tile
    const nx0 = (view & 1) * tileNorm;
    const ny0 = (view >> 1) * tileNorm;
    for (let y = 0; y < tileNorm; y++) {
      for (let x = 0; x < tileNorm; x++) {
        let sx = 0,
          sy = 0,
          sz = 0,
          sao = 0,
          cnt = 0;
        for (let dy = 0; dy < 4; dy++) {
          for (let dx = 0; dx < 4; dx++) {
            const i = ((y * 4 + dy) * SS + (x * 4 + dx)) * 4;
            if (cBuf[i + 3]! > 0) {
              sx += nBuf[i]!;
              sy += nBuf[i + 1]!;
              sz += nBuf[i + 2]!;
              sao += nBuf[i + 3]!;
              cnt++;
            }
          }
        }
        const o = ((ny0 + y) * EDMUNDS_FLORA_IMP_NORM_SIZE + (nx0 + x)) * 4;
        if (cnt > 0) {
          impNorm[o] = Math.round(sx / cnt);
          impNorm[o + 1] = Math.round(sy / cnt);
          impNorm[o + 2] = Math.round(sz / cnt);
          impNorm[o + 3] = Math.round(sao / cnt);
        } else {
          impNorm[o] = 128;
          impNorm[o + 1] = 128;
          impNorm[o + 2] = 255;
          impNorm[o + 3] = 200;
        }
      }
    }
  }
  return { impAlb, impNorm };
}

const t0 = performance.now();
console.log(`Building Edmunds AAA Flora (24 species x 2 LODs + 32 PBR layers + 24x4-view impostors) from ${pttDir}...`);

const rawModels: RawModel[] = [];
const manifestSpecies: Record<string, unknown>[] = [];

// Texture pack buffers
const albedoPack = new Uint8Array(EDMUNDS_FLORA_TEX_LAYERS * EDMUNDS_FLORA_ALBEDO_SIZE * EDMUNDS_FLORA_ALBEDO_SIZE * 4);
const normPack = new Uint8Array(EDMUNDS_FLORA_TEX_LAYERS * EDMUNDS_FLORA_NORM_SIZE * EDMUNDS_FLORA_NORM_SIZE * 4);
const impAlbPack = new Uint8Array(EDMUNDS_FLORA_TREE_COUNT * EDMUNDS_FLORA_IMP_SIZE * EDMUNDS_FLORA_IMP_SIZE * 4);
const impNormPack = new Uint8Array(EDMUNDS_FLORA_TREE_COUNT * EDMUNDS_FLORA_IMP_NORM_SIZE * EDMUNDS_FLORA_IMP_NORM_SIZE * 4);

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

// 2. Generate 24 botanical species (2 LODs + 24x4-view impostors) + 6 PBR rocks + 2 uprooted fallen mossy logs
for (const sp of EDMUNDS_FLORA_SPECIES) {
  const isRock = sp.role === "rock";
  const isLog = sp.role === "log";
  const tree = new ThreeJSTreeGen(
    isRock
      ? { asset: "rock", species: sp.species, seed: sp.seed }
      : isLog
        ? { species: sp.species, seed: sp.seed, habit: "uprooted" }
        : { species: sp.species, seed: sp.seed },
  );
  const targetLod0 = isRock || isLog ? 1100 : sp.role === "shrub" || sp.role === "understory" ? 2600 : 4600;
  const targetLod1 = isRock || isLog ? 450 : sp.role === "shrub" || sp.role === "understory" ? 1100 : 1850;
  const m0 = buildLodMesh(tree, targetLod0);
  const m1 = buildLodMesh(tree, targetLod1);

  const r0 = extractCanonical(m0, sp.id, 0, sp.barkLayer, sp.leafLayer, isRock, isLog);
  const r1 = extractCanonical(m1, sp.id, 1, sp.barkLayer, sp.leafLayer, isRock, isLog);
  rawModels.push(r0, r1);

  if (isRock) {
    const sMaps = generateMaps({ asset: "rock", species: sp.species, seed: sp.seed }, "stone");
    const sw = sMaps.albedo.image.width;
    const sAlb = downsampleRgba(sMaps.albedo.image.data, sw, EDMUNDS_FLORA_ALBEDO_SIZE, false);
    for (let i = 3; i < sAlb.length; i += 4) sAlb[i] = 255;
    const sNr = packNormRough(sMaps.normal.image.data, sMaps.orm.image.data, sw, EDMUNDS_FLORA_NORM_SIZE);
    albedoPack.set(sAlb, sp.barkLayer * EDMUNDS_FLORA_ALBEDO_SIZE * EDMUNDS_FLORA_ALBEDO_SIZE * 4);
    normPack.set(sNr, sp.barkLayer * EDMUNDS_FLORA_NORM_SIZE * EDMUNDS_FLORA_NORM_SIZE * 4);
  } else if (!isLog) {
    const lMaps = generateMaps({ species: sp.species, seed: sp.seed }, "leaf");
    const lw = lMaps.albedo.image.width;
    const lAlb = downsampleRgba(lMaps.albedo.image.data, lw, EDMUNDS_FLORA_ALBEDO_SIZE, true);
    const lNr = packNormRough(lMaps.normal.image.data, lMaps.orm.image.data, lw, EDMUNDS_FLORA_NORM_SIZE);
    albedoPack.set(lAlb, sp.leafLayer * EDMUNDS_FLORA_ALBEDO_SIZE * EDMUNDS_FLORA_ALBEDO_SIZE * 4);
    normPack.set(lNr, sp.leafLayer * EDMUNDS_FLORA_NORM_SIZE * EDMUNDS_FLORA_NORM_SIZE * 4);

    // Bake 2x2 multi-angle botanical impostor sprites directly from r0 + PBR bark/leaf textures!
    const barkSlice = albedoPack.subarray(
      sp.barkLayer * EDMUNDS_FLORA_ALBEDO_SIZE * EDMUNDS_FLORA_ALBEDO_SIZE * 4,
      (sp.barkLayer + 1) * EDMUNDS_FLORA_ALBEDO_SIZE * EDMUNDS_FLORA_ALBEDO_SIZE * 4,
    );
    const { impAlb, impNorm } = bakeSpeciesImpostor(r0, barkSlice, lAlb, EDMUNDS_FLORA_ALBEDO_SIZE, sp.alphaCutoff);
    impAlbPack.set(impAlb, sp.id * EDMUNDS_FLORA_IMP_SIZE * EDMUNDS_FLORA_IMP_SIZE * 4);
    impNormPack.set(impNorm, sp.id * EDMUNDS_FLORA_IMP_NORM_SIZE * EDMUNDS_FLORA_IMP_NORM_SIZE * 4);
  }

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
      v.matKind,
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
  impLayers: EDMUNDS_FLORA_TREE_COUNT,
  impSize: EDMUNDS_FLORA_IMP_SIZE,
  impNormSize: EDMUNDS_FLORA_IMP_NORM_SIZE,
  albedo: albedoPack,
  normRough: normPack,
  impAlbedo: impAlbPack,
  impNormAO: impNormPack,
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
