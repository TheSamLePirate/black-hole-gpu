// Lot 6 + AAA Botanical PBR K2 Flora (24 ProcThreeTree species x 2 LODs + 32-layer PBR Texture2DArray):
// 1) Unified 2048x2048 Edmunds sun shadow map (vsSun/fsSun with real botanical leaf alpha cutout + vsMeshSun for Brand's Camp & props)
// 2) Fullscreen sceneDepth ground-shadow projection (vsGroundSh/fsGroundSh) draping crisp PCF shadows over every hill, dune & canyon
// 3) AAA volumetric 3D K2 flora (vs/fs) with PBR bark & leaf albedo/alpha/normal/roughness arrays, voxelized canopy AO,
//    per-vertex wind flex & leaf flutter, 5-tap PCF self-shadowing, terrain relief shadows, backlit translucency & cuticle sheen
// 4) Horizon-to-horizon forest billboards (vsFar/fsFar: 430 m -> 18 km, up to 22 000) with mountain relief shadows & atmospheric haze.
// Zero inlining into trace.wgsl -> zero impact on D3D12 kernel budgets.

struct U {
  view: vec4f,    // tan(fov/2)*aspect, tan(fov/2), near [m], far [m]
  img: vec4f,     // fullWidth, fullHeight, mPerM (sceneDepth -> metres), pre-exposure
  sun: vec4f,     // towards K2 star (camera frame), w = timeS [s] (wind sway clock)
  sunE: vec4f,    // K2 irradiance (rgb, tracer units), w = windSpeed [m/s]
  lo: vec4f,      // flora asset quantisation box lo (xyz), w = shownScale (taau / hdr)
  ext: vec4f,     // flora asset quantisation box ext (xyz), w = unused
  row0: vec4f,    // local frame [east, up, south] -> camera affine row 0 (xyz + tx)
  row1: vec4f,    // row 1 (xyz + ty)
  row2: vec4f,    // row 2 (xyz + tz)
  shR: vec4f,     // shadow map right axis (local frame), w = shHalfM [m]
  shU: vec4f,     // shadow map up axis (local frame), w = shDepthM [m]
  shL: vec4f,     // shadow map light dir (local frame), w = dayGate (0..1)
  shC: vec4f,     // snapped shadow center (local frame), w = objShadowOn (0 or 1)
  mat: vec4f,     // x = barkLayer (0..7), y = leafLayer (8..31), z = alphaCutoff, w = k2TintMix
};

// Terrain relief shadow map projection (from bodyRaster drawSun -> terrainRaster.sunDepth)
struct TerShU {
  r: vec4f,       // sun map right axis (body-fixed), w = H [m]
  u: vec4f,       // sun map up axis (body-fixed), w = H [m]
  l: vec4f,       // sun map light dir (body-fixed), w = D [m]
  o0: vec4f,      // forest origin - camBodyM [m] (body-fixed), w = on (0 or 1)
  axE: vec4f,     // forest east axis (body-fixed), w = 0
  axU: vec4f,     // forest up axis (body-fixed), w = 0
  axS: vec4f,     // forest south axis (body-fixed), w = 0
};

@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> sceneDepth: array<f32>;

@group(1) @binding(0) var objShadowTex: texture_depth_2d;
@group(1) @binding(1) var shadowSamp: sampler_comparison;
@group(1) @binding(2) var terShadowTex: texture_depth_2d;
@group(1) @binding(3) var<uniform> tsh: TerShU;
@group(1) @binding(4) var floraAlbTex: texture_2d_array<f32>;
@group(1) @binding(5) var floraNormTex: texture_2d_array<f32>;
@group(1) @binding(6) var floraSamp: sampler;
@group(1) @binding(7) var impAlbTex: texture_2d_array<f32>;
@group(1) @binding(8) var impNormTex: texture_2d_array<f32>;

// Unified logarithmic depth shared by near 3D trees (vs) AND far impostor sprites (vsFar):
// Guarantees strict monotonic depth ordering across 0.25 m -> 25 000 m so far sprites NEVER draw over near 3D trunks!
const DEPTH_NEAR = 0.25;
const DEPTH_FAR = 25000.0;
fn clipDepth(qz: f32) -> f32 {
  return clamp(log2(max(qz, DEPTH_NEAR) / DEPTH_NEAR) / log2(DEPTH_FAR / DEPTH_NEAR), 0.0, 1.0);
}

struct VIn {
  @location(0) posQ: vec4f,    // unorm16x4: xyz in [lo, lo + ext] (canonical Z-up, height 1), w = wind flex weight [0, 1]
  @location(1) nrmOct: vec2f,  // snorm16x2 octahedral normal
  @location(2) attr: vec4f,    // unorm8x4: u, v, material (0 bark / 1 leaf), voxelized canopy AO shade
  // Per-instance (stepMode: instance)
  @location(3) inst0: vec4f,   // footPos (local East, Up, South [m]), height [m]
  @location(4) inst1: vec4f,   // sx [m], yaw [rad], paletteIdx (0..4), seed (0..1)
};

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) camP: vec3f,
  @location(1) camN: vec3f,
  @location(2) uv: vec2f,
  @location(3) matShade: vec2f,               // x = material (0 bark, 0.5 stone, 1 leaf), y = voxelized canopy AO
  @location(4) @interpolate(flat) pal: vec2f, // x = paletteIdx, y = seed
  @location(5) localP: vec3f,                 // world-local [East, Up, South] for exact shadow-map lookup
  @location(6) crownN: vec3f,                 // volumetric 3D canopy sphere normal (camera frame)
  @location(7) rawZ: f32,                     // canonical normalized height [0, 1] for root-flare AO & bark grain
};

fn octDecode(o: vec2f) -> vec3f {
  var v = vec3f(o.x, o.y, 1.0 - abs(o.x) - abs(o.y));
  let t = max(-v.z, 0.0);
  v.x += select(t, -t, v.x >= 0.0);
  v.y += select(t, -t, v.y >= 0.0);
  return normalize(v);
}

fn toCam(x: vec3f, w: f32) -> vec3f {
  let h = vec4f(x, w);
  return vec3f(dot(u.row0, h), dot(u.row1, h), dot(u.row2, h));
}

fn camToLocal(camP: vec3f) -> vec3f {
  let d = camP - vec3f(u.row0.w, u.row1.w, u.row2.w);
  return vec3f(
    u.row0.x * d.x + u.row1.x * d.y + u.row2.x * d.z,
    u.row0.y * d.x + u.row1.y * d.y + u.row2.y * d.z,
    u.row0.z * d.x + u.row1.z * d.y + u.row2.z * d.z,
  );
}

fn srgbToLinear(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

fn decodeUv(uv: vec2f, matVal: f32) -> vec2f {
  if (matVal >= 0.25) {
    // Leaf cards (1.0) and PBR rocks (0.5) use direct [0, 1]^2 UVs
    return clamp(uv, vec2f(0.004), vec2f(0.996));
  }
  // Bark (0.0) maps linearly from [-4, 12] x [-4, 28] with zero wrap seam
  return vec2f(uv.x * 16.0 - 4.0, uv.y * 32.0 - 4.0);
}

// Interleaved gradient noise [0, 1) for artifact-free TAAU dithered LOD crossfade
fn ign(px: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(floor(px), vec2f(0.06711056, 0.00583715))));
}

// High-frequency multi-octave domain-warped bark fissure & wood-grain detail (0..38 m)
fn barkMicroGrain(localP: vec3f, seed: f32) -> vec2f {
  let p = localP * vec3f(8.5, 2.4, 8.5) + vec3f(seed * 19.3);
  let w = sin(p.y * 2.1 + p.x * 1.7) * 0.65;
  let g1 = sin((p.x + w) * 3.4 + p.z * 2.9) * 0.5 + 0.5;
  let g2 = sin((p.z - w) * 6.2 - p.x * 4.7 + p.y * 1.8) * 0.5 + 0.5;
  let ridge = 1.0 - abs(g1 * 2.0 - 1.0);
  return vec2f(ridge * 0.68 + g2 * 0.32, (g1 - g2) * 0.5);
}

// Tri-planar stone pore & mineral micro-detail for close-up PBR boulders (0..40 m)
fn rockMicroGrain(localP: vec3f, seed: f32) -> f32 {
  let p = localP * 5.2 + vec3f(seed * 13.7);
  let n1 = sin(p.x * 2.9 + sin(p.z * 3.1 + p.y * 4.2)) * 0.5 + 0.5;
  let n2 = sin(p.y * 7.3 + p.x * 5.1 - p.z * 4.8) * 0.5 + 0.5;
  return n1 * 0.6 + n2 * 0.4;
}

// K2 warm golden Mie forward-scattering + valley aerial perspective mist
fn applyK2Aerial(col: vec3f, dist: f32, camP: vec3f, localY: f32, sunC: vec3f) -> vec3f {
  let V = normalize(camP);
  let L = normalize(u.sun.xyz);
  let cosT = max(dot(V, L), 0.0);
  // Subtle golden Mie forward-scatter halo when looking towards K2 star through forest mist
  let mie = pow(cosT, 6.0) * 0.42 + pow(cosT, 2.0) * 0.14;
  let valleyFactor = clamp(1.0 - max(localY, 0.0) / 380.0, 0.25, 1.0);
  let mistAmt = (1.0 - exp(-dist / 4200.0)) * (0.28 + 0.28 * valleyFactor);
  let mistCol = sunC * (vec3f(0.26, 0.27, 0.32) * 0.22 + vec3f(1.0, 0.78, 0.46) * mie * 0.32 * u.shL.w);
  return mix(col, mistCol, clamp(mistAmt, 0.0, 0.78));
}

fn k2BiomeLeafTint(pIdx: u32, seed: f32) -> vec3f {
  if (pIdx == 0u) {
    return mix(vec3f(0.07, 0.22, 0.05), vec3f(0.26, 0.30, 0.07), seed);
  } else if (pIdx == 1u) {
    return mix(vec3f(0.14, 0.23, 0.06), vec3f(0.38, 0.23, 0.07), seed);
  } else if (pIdx == 2u) {
    return mix(vec3f(0.06, 0.25, 0.08), vec3f(0.19, 0.32, 0.10), seed);
  } else if (pIdx == 3u) {
    return mix(vec3f(0.04, 0.14, 0.07), vec3f(0.10, 0.21, 0.09), seed);
  }
  return mix(vec3f(0.16, 0.22, 0.07), vec3f(0.32, 0.26, 0.10), seed);
}

// Project localP into the 2048x2048 unified Edmunds object shadow map (trees + camp + arches + props)
fn sampleObjShadow(localP: vec3f, biasM: f32) -> f32 {
  if (u.shC.w < 0.5) { return 1.0; }
  let dp = (localP + u.shL.xyz * biasM) - u.shC.xyz;
  let H = max(u.shR.w, 1.0);
  let D = max(u.shU.w, 1.0);
  let ux = dot(dp, u.shR.xyz) / H;
  let uy = dot(dp, u.shU.xyz) / H;
  let uz = 0.5 - dot(dp, u.shL.xyz) / (2.0 * D);
  if (abs(ux) >= 0.98 || abs(uy) >= 0.98 || uz <= 0.001 || uz >= 0.999) { return 1.0; }
  let uv = vec2f(ux * 0.5 + 0.5, 0.5 - uy * 0.5);
  let texel = 1.0 / 2048.0;
  // 5-tap rotated PCF for crisp yet soft natural shadows
  var vis = textureSampleCompareLevel(objShadowTex, shadowSamp, uv, uz) * 0.28;
  vis += textureSampleCompareLevel(objShadowTex, shadowSamp, uv + vec2f(1.3, 0.5) * texel, uz) * 0.18;
  vis += textureSampleCompareLevel(objShadowTex, shadowSamp, uv + vec2f(-1.3, -0.5) * texel, uz) * 0.18;
  vis += textureSampleCompareLevel(objShadowTex, shadowSamp, uv + vec2f(-0.5, 1.3) * texel, uz) * 0.18;
  vis += textureSampleCompareLevel(objShadowTex, shadowSamp, uv + vec2f(0.5, -1.3) * texel, uz) * 0.18;
  let edge = smoothstep(0.98, 0.86, max(abs(ux), abs(uy)));
  return mix(1.0, vis, edge);
}

// Project localP into Edmunds' 2048x2048 directional terrain relief shadow map (mountains & hills casting shadows on forests!)
fn sampleTerrainShadow(localP: vec3f, biasM: f32) -> f32 {
  if (tsh.o0.w < 0.5) { return 1.0; }
  let relBody = tsh.o0.xyz + tsh.axE.xyz * localP.x + tsh.axU.xyz * localP.y + tsh.axS.xyz * localP.z + tsh.l.xyz * biasM;
  let H = max(tsh.r.w, 1.0);
  let D = max(tsh.l.w, 1.0);
  let ux = dot(relBody, tsh.r.xyz) / H;
  let uy = dot(relBody, tsh.u.xyz) / H;
  let uz = 0.5 - dot(relBody, tsh.l.xyz) / (2.0 * D);
  if (abs(ux) >= 0.98 || abs(uy) >= 0.98 || uz <= 0.001 || uz >= 0.999) { return 1.0; }
  let uv = vec2f((ux * 0.5 + 0.5) * 0.5, 0.5 - uy * 0.5);
  let vis = textureSampleCompareLevel(terShadowTex, shadowSamp, uv, uz);
  let edge = smoothstep(0.98, 0.88, max(abs(ux), abs(uy)));
  return mix(1.0, vis, edge);
}

// Compute local [East, Up, South] vertex position of a 3D tree instance (shared by main pass and shadow-map pass)
fn treeLocalPos(v: VIn) -> vec3f {
  let raw = u.lo.xyz + u.ext.xyz * v.posQ.xyz;
  let H = v.inst0.w;
  let sx = v.inst1.x;
  let cy = cos(v.inst1.y);
  let sy = sin(v.inst1.y);
  let lx = (raw.x * cy - raw.y * sy) * sx;
  let lz = (raw.x * sy + raw.y * cy) * sx;
  let ly = raw.z * H;
  // Macro trunk sway + high-frequency per-vertex leaf flutter (rocks are 100% rigid: matVal ~ 0.5)
  let isRock = v.attr.z >= 0.25 && v.attr.z <= 0.75;
  let isLeaf = v.attr.z > 0.75;
  let windS = select(clamp(u.sunE.w / 10.0, 0.2, 2.0), 0.0, isRock);
  let swayA = windS * 0.18 * raw.z * raw.z * (0.4 + 0.6 * v.posQ.w);
  let ph = u.sun.w * (1.35 + 0.45 * v.inst1.w) + v.inst0.x * 0.08 + v.inst0.z * 0.06;
  let flutter = select(0.0, sin(u.sun.w * 5.2 + raw.x * 11.0 + raw.y * 9.0 + v.inst1.w * 6.28) * 0.045 * windS * v.posQ.w, isLeaf);
  return vec3f(
    v.inst0.x + lx + sin(ph) * swayA + flutter,
    v.inst0.y + ly + flutter * 0.35,
    v.inst0.z + lz + cos(ph * 0.77 + 1.3) * swayA * 0.65 - flutter * 0.6,
  );
}

// ---- Pass 1A: 3D Trees -> 2048x2048 Unified Sun Shadow Map (real botanical leaf alpha cutout!) ----
struct SunVOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) isLeaf: f32,
};

@vertex
fn vsSun(v: VIn) -> SunVOut {
  var o: SunVOut;
  let lp = treeLocalPos(v);
  let dp = lp - u.shC.xyz;
  let H = max(u.shR.w, 1.0);
  let D = max(u.shU.w, 1.0);
  let ux = dot(dp, u.shR.xyz) / H;
  let uy = dot(dp, u.shU.xyz) / H;
  let uz = 0.5 - dot(dp, u.shL.xyz) / (2.0 * D);
  o.pos = vec4f(ux, uy, uz, 1.0);
  o.uv = v.attr.xy;
  o.isLeaf = v.attr.z;
  return o;
}

@fragment
fn fsSun(in: SunVOut) {
  let a = textureSample(floraAlbTex, floraSamp, clamp(in.uv, vec2f(0.004), vec2f(0.996)), i32(u.mat.y + 0.5)).a;
  if (in.isLeaf > 0.75 && a < u.mat.z) { discard; }
}

// ---- Pass 1B: Static 3D Meshes (Brand's Camp, Arches, Basalt, Wolf's Lander, Stations, Rovers) -> Same Shadow Map ----
@vertex
fn vsMeshSun(@location(0) mPos: vec3f) -> @builtin(position) vec4f {
  let lp = toCam(mPos, 1.0);
  let dp = lp - u.shC.xyz;
  let H = max(u.shR.w, 1.0);
  let D = max(u.shU.w, 1.0);
  let ux = dot(dp, u.shR.xyz) / H;
  let uy = dot(dp, u.shU.xyz) / H;
  let uz = 0.5 - dot(dp, u.shL.xyz) / (2.0 * D);
  return vec4f(ux, uy, uz, 1.0);
}

// ---- Pass 2: Fullscreen sceneDepth Ground Shadow Projection (exact pixel-perfect shadows over every hill & dune!) ----
struct GroundShOut {
  @builtin(position) pos: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vsGroundSh(@builtin(vertex_index) vi: u32) -> GroundShOut {
  var o: GroundShOut;
  let xy = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0))[vi];
  o.pos = vec4f(xy, 0.0, 1.0);
  o.ndc = xy;
  return o;
}

@fragment
fn fsGroundSh(in: GroundShOut) -> @location(0) vec4f {
  if (u.shC.w < 0.5 || u.shL.w < 0.02) { discard; }
  let iw = u32(u.img.x);
  let ih = u32(u.img.y);
  let k = max(u.lo.w, 1.0);
  let ip = vec2u(in.pos.xy / k);
  let idx = min(ip.y, ih - 1u) * iw + min(ip.x, iw - 1u);
  let sd = sceneDepth[idx] * u.img.z;
  let maxDist = u.shR.w * 1.15;
  if (sd <= 0.2 || sd > maxDist) { discard; }
  let rayCam = normalize(vec3f(in.ndc.x * u.view.x, in.ndc.y * u.view.y, 1.0));
  let camP = rayCam * sd;
  let localP = camToLocal(camP);
  let vis = sampleObjShadow(localP, 0.65);
  if (vis >= 0.995) { discard; }
  let terVis = sampleTerrainShadow(localP, 2.5);
  let fade = smoothstep(maxDist, maxDist * 0.72, sd);
  let shDepth = mix(0.18, 0.68, terVis);
  let alpha = clamp((1.0 - vis) * shDepth * u.shL.w * fade, 0.0, 0.72);
  return vec4f(0.0, 0.0, 0.0, alpha);
}

// ---- Pass 3: AAA PBR Botanical 3D K2 Flora (0 -> 580 m, Dual-LOD) ----
@vertex
fn vs(v: VIn) -> VOut {
  var o: VOut;
  let H = v.inst0.w;
  let pad = max(H, v.inst1.x) * 1.45;
  let ctr = toCam(v.inst0.xyz + vec3f(0.0, H * 0.5, 0.0), 1.0);
  if (ctr.z < -pad || ctr.z > u.view.w + pad || abs(ctr.x) > ctr.z * u.view.x + pad || abs(ctr.y) > ctr.z * u.view.y + pad) {
    o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
    return o;
  }
  let raw = u.lo.xyz + u.ext.xyz * v.posQ.xyz;
  let nRaw = octDecode(v.nrmOct);
  let cy = cos(v.inst1.y);
  let sy = sin(v.inst1.y);
  let localP = treeLocalPos(v);
  let nx = nRaw.x * cy - nRaw.y * sy;
  let nz = nRaw.x * sy + nRaw.y * cy;
  let localN = normalize(vec3f(nx, nRaw.z, nz));
  // Volumetric 3D crown sphere normal pointing outward from canopy center
  let cDirRaw = normalize(vec3f(raw.x * 2.0, (raw.z - 0.52) * 1.4, raw.y * 2.0) + vec3f(0.0, 0.15, 0.0));
  let cx = cDirRaw.x * cy - cDirRaw.z * sy;
  let cz = cDirRaw.x * sy + cDirRaw.z * cy;
  let localCrownN = normalize(vec3f(cx, cDirRaw.y, cz));

  let q = toCam(localP, 1.0);
  o.camP = q;
  o.camN = normalize(toCam(localN, 0.0));
  o.crownN = normalize(toCam(localCrownN, 0.0));
  o.localP = localP;
  o.uv = v.attr.xy;
  o.matShade = vec2f(v.attr.z, v.attr.w);
  o.pal = vec2f(v.inst1.z, v.inst1.w);
  o.rawZ = raw.z;
  let ndc = vec2f(q.x / (q.z * u.view.x), q.y / (q.z * u.view.y));
  let z = clipDepth(q.z);
  o.pos = vec4f(ndc * q.z, z * q.z, q.z);
  return o;
}

@fragment
fn fs(in: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let isLeaf = in.matShade.x > 0.75;
  let isRock = in.matShade.x >= 0.25 && in.matShade.x <= 0.75;
  let uv = decodeUv(in.uv, in.matShade.x);
  let layer = i32(select(u.mat.x, u.mat.y, isLeaf) + 0.5);
  let albSample = textureSample(floraAlbTex, floraSamp, uv, layer);
  let nrSample = textureSample(floraNormTex, floraSamp, uv, layer);
  if (isLeaf && albSample.a < u.mat.z) { discard; }

  let dist = length(in.camP);
  if (dist > u.view.w * 0.98) { discard; }
  // Smooth dithered crossfade at outer 440..560 m boundary (matches far impostor fadeIn without semi-transparent ghosting!)
  let nearFade = smoothstep(u.view.w * 0.96, u.view.w * 0.74, dist);
  if (nearFade < 0.99 && ign(in.pos.xy) > nearFade) { discard; }
  // Exact terrain occlusion via sceneDepth
  let iw = u32(u.img.x);
  let ih = u32(u.img.y);
  let k = max(u.lo.w, 1.0);
  let ip = vec2u(in.pos.xy / k);
  let idx = min(ip.y, ih - 1u) * iw + min(ip.x, iw - 1u);
  let sd = sceneDepth[idx] * u.img.z;
  if (sd > 0.0 && sd < dist * 0.998) { discard; }

  let rough = clamp(nrSample.b, 0.18, 0.96);
  let texAO = mix(0.62, 1.0, nrSample.a);

  let V = -in.camP / max(dist, 1e-4);
  var cardN = normalize(in.camN);
  if (dot(cardN, V) < 0.0) { cardN = -cardN; }
  // Perturb normal with PBR normal map (bark crevices, stone facets & leaf veins)
  let refUp = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(cardN.y) > 0.92);
  let T = normalize(cross(refUp, cardN));
  let B = cross(cardN, T);
  let nXY = (nrSample.rg * 2.0 - 1.0) * select(0.95, 0.48, isLeaf);
  let closeW = smoothstep(38.0, 4.0, dist);
  let seed = in.pal.y;
  let pIdx = u32(in.pal.x + 0.5);
  let bGrain = barkMicroGrain(in.localP, seed);
  let extraBarkN = select(0.0, bGrain.y * 0.55 * closeW, !isLeaf && !isRock);
  let pertN = normalize(cardN + T * (nXY.x + extraBarkN) + B * nXY.y);
  let sphN = normalize(in.crownN);
  // Blend perturbed leaf normal with volumetric canopy sphere normal for sculptural sunlit crowns
  let N = select(pertN, normalize(mix(pertN, sphN, 0.52)), isLeaf);
  let L = normalize(u.sun.xyz);
  let H = normalize(L + V);

  // Combine ProcThreeTree voxelized canopy AO with PBR texture AO + ground-contact root-flare AO darkening
  let voxAO = clamp(in.matShade.y, 0.22, 1.0);
  let rootAO = select(mix(0.50, 1.0, smoothstep(0.0, 0.16, in.rawZ)), 1.0, isLeaf);
  let crownAO = mix(0.42, 1.12, voxAO) * texAO * rootAO;
  let ambAO = mix(0.55, 1.05, voxAO) * texAO * rootAO;

  // Real 3D shadow reception: tree-on-tree + arch/camp-on-tree (objShadow) AND mountain/hill-on-tree (terrainShadow)!
  let shObj = sampleObjShadow(in.localP, select(0.55, 1.15, isLeaf));
  let shTer = sampleTerrainShadow(in.localP, 2.5);
  let sunVis = shObj * shTer;

  let baseLin = srgbToLinear(albSample.rgb);
  var albedo: vec3f;
  if (isRock) {
    // Authentic ProcThreeTree PBR stone + close-up tri-planar mineral grain + obsidian caldera integration
    let rGrain = mix(1.0, 0.82 + 0.34 * rockMicroGrain(in.localP, seed), closeW);
    let rockVar = mix(vec3f(0.84, 0.82, 0.80), vec3f(1.14, 1.08, 1.02), seed);
    let isVolc = u32(u.ext.w + 0.5) == 1u;
    let humidBiome = f32(pIdx == 0u || pIdx == 2u || (pIdx == 3u && !isVolc));
    var stoneCol = baseLin * rockVar * rGrain;
    if (isVolc) {
      // Dark wet obsidian-basalt with subtle mineral sulfur/turquoise crust in the geothermal caldera
      let obs = vec3f(0.05, 0.052, 0.06) * (0.75 + 0.55 * rGrain);
      let crust = smoothstep(0.55, 0.92, cardN.y) * smoothstep(0.35, 0.85, seed) * 0.22;
      stoneCol = mix(mix(stoneCol * 0.35, obs, 0.72), vec3f(0.22, 0.20, 0.10), crust);
    }
    let mossMask = humidBiome * smoothstep(0.45, 0.88, cardN.y) * smoothstep(0.12, 0.65, in.rawZ) * 0.36;
    let dustMask = (1.0 - humidBiome) * select(1.0, 0.0, isVolc) * smoothstep(0.35, 0.0, in.rawZ) * 0.28;
    albedo = mix(stoneCol, vec3f(0.08, 0.16, 0.05), mossMask);
    albedo = mix(albedo, vec3f(0.34, 0.22, 0.12), dustMask);
  } else if (!isLeaf) {
    // Authentic botanical bark + close-up domain-warped bark fissure relief + root moss/dust grounding
    let barkVar = mix(vec3f(0.86, 0.84, 0.82), vec3f(1.12, 1.06, 0.98), seed);
    let grain = mix(1.0, 0.76 + 0.42 * bGrain.x, closeW);
    let humidBiome = f32(pIdx == 0u || pIdx == 2u || pIdx == 3u);
    let baseTint = mix(vec3f(0.30, 0.20, 0.11), vec3f(0.07, 0.14, 0.05), humidBiome);
    let baseW = smoothstep(0.24, 0.0, in.rawZ) * 0.30;
    albedo = mix(baseLin * barkVar * grain, baseTint, baseW);
  } else {
    // Harmonize botanical leaf albedo with Edmunds' K2 biome palette + two-sided underside subtlety
    let k2Col = k2BiomeLeafTint(pIdx, seed);
    let lum = max(dot(baseLin, vec3f(0.2126, 0.7152, 0.0722)), 0.04);
    let tinted = k2Col * clamp(lum * 3.8, 0.55, 1.45);
    var leafCol = mix(baseLin * mix(0.88, 1.15, seed), tinted, u.mat.w);
    // Undersides of real botanical leaves are slightly lighter & more yellow-green transmissive
    if (!front) { leafCol = mix(leafCol, leafCol * vec3f(1.12, 1.16, 0.94), 0.38); }
    albedo = leafCol;
  }

  // Wrapped foliage diffuse + warm backlit leaf subsurface translucency + Fresnel golden rim + cuticle specular
  let nlRaw = dot(N, L);
  let nl = select(max(nlRaw, 0.0), max((nlRaw + 0.28) / 1.28, 0.0), isLeaf);
  let backLit = select(0.0, pow(max(dot(-V, L), 0.0), 2.5) * 0.68 * (0.35 + 0.65 * voxAO) * shTer, isLeaf);
  let fres = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  let rimGlow = select(0.0, fres * (0.18 + 0.45 * max(dot(-V, L), 0.0)) * voxAO * shTer, isLeaf);
  let specPow = mix(42.0, 8.0, rough);
  let specStr = select(select(0.05, 0.12, isRock), 0.24, isLeaf) * (1.0 - rough * 0.7);
  let spec = pow(max(dot(N, H), 0.0), specPow) * specStr * max(nlRaw, 0.0);
  let sunC = u.sunE.rgb;
  let skyUp = 0.35 + 0.65 * clamp(sphN.y * 0.5 + 0.5, 0.0, 1.0);
  let skyAmb = vec3f(0.18, 0.36, 0.74) * 0.16 * ambAO * skyUp;
  let bounceAmb = vec3f(0.56, 0.35, 0.16) * 0.14 * (0.45 + 0.55 * clamp(-sphN.y, 0.0, 1.0));
  let canopyTrans = select(vec3f(0.0), vec3f(0.18, 0.28, 0.08) * 0.15 * shTer * (1.0 - sunVis), isLeaf);
  let direct = (albedo * (nl * 1.32 * crownAO + (backLit + rimGlow) * vec3f(1.28, 0.98, 0.40)) + vec3f(spec) * vec3f(1.0, 0.94, 0.78)) * sunVis;
  var col = sunC * (direct + albedo * (skyAmb + bounceAmb + canopyTrans));
  col = applyK2Aerial(col, dist, in.camP, in.localP.y, sunC);
  return vec4f(col * u.img.w, 1.0);
}

// ---- Pass 4: Horizon-to-Horizon ProcThreeTree Impostor Sprites (430 m -> 18 km, up to 22 000) ----
struct FarVIn {
  @location(0) pos: vec3f,     // canonical 3-card billboard vertex in [-1,1] x [0,1] x [-1,1]
  @location(1) uv: vec2f,      // 2x2 impostor atlas UV (Card1=Front, Card2=Side90, Card3=TopDown)
  @location(2) inst0: vec4f,   // footPos (local East, Up, South [m]), height [m]
  @location(3) inst1: vec4f,   // crownRadius [m], yaw [rad], packed(pal + speciesId*8), seed (0..1)
};

struct FarVOut {
  @builtin(position) pos: vec4f,
  @location(0) camP: vec3f,
  @location(1) uv: vec2f,
  @location(2) @interpolate(flat) pal: vec2f,
  @location(3) localP: vec3f,
  @location(4) @interpolate(flat) yawSinCos: vec2f,
};

@vertex
fn vsFar(v: FarVIn) -> FarVOut {
  var o: FarVOut;
  let H = v.inst0.w;
  let R = v.inst1.x;
  let pad = max(H, R) * 1.5;
  let ctr = toCam(v.inst0.xyz + vec3f(0.0, H * 0.5, 0.0), 1.0);
  if (ctr.z < 370.0 || ctr.z > u.view.w + pad || abs(ctr.x) > ctr.z * u.view.x + pad || abs(ctr.y) > ctr.z * u.view.y + pad) {
    o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
    return o;
  }
  let cy = cos(v.inst1.y);
  let sy = sin(v.inst1.y);
  let lx = (v.pos.x * cy - v.pos.z * sy) * R;
  let lz = (v.pos.x * sy + v.pos.z * cy) * R;
  let ly = v.pos.y * H;
  let localP = vec3f(v.inst0.x + lx, v.inst0.y + ly, v.inst0.z + lz);
  let q = toCam(localP, 1.0);
  o.camP = q;
  o.localP = localP;
  o.yawSinCos = vec2f(sy, cy);
  // Select Elevated 35° tile (0, 1) on vertical cards when viewing from a hillside/aerial angle (> 20° pitch)
  let camLocalPos = camToLocal(vec3f(0.0));
  let toEye = camLocalPos - (v.inst0.xyz + vec3f(0.0, H * 0.5, 0.0));
  let viewElev = toEye.y / max(length(toEye), 1.0);
  var uv = v.uv;
  if (uv.y < 0.5 && viewElev > 0.34) {
    // Remap Card 1 (u in 0..0.5) or Card 2 (u in 0.5..1) onto Tile (0, 1) [u: 0.004..0.496, v: 0.504..0.996]
    let localU = select(uv.x, uv.x - 0.5, uv.x >= 0.5);
    uv = vec2f(clamp(localU, 0.004, 0.496), uv.y + 0.5);
  }
  o.uv = uv;
  o.pal = vec2f(v.inst1.z, v.inst1.w);
  let ndc = vec2f(q.x / (q.z * u.view.x), q.y / (q.z * u.view.y));
  let z = clipDepth(q.z);
  o.pos = vec4f(ndc * q.z, z * q.z, q.z);
  return o;
}

@fragment
fn fsFar(in: FarVOut) -> @location(0) vec4f {
  // Sample real 24-species ProcThreeTree multi-angle impostor sprites in uniform control flow
  let packed = u32(in.pal.x + 0.5);
  let pIdx = packed & 7u;
  let spId = i32((packed >> 3u) % 24u);
  let impAlb = textureSample(impAlbTex, floraSamp, in.uv, spId);
  let impNr = textureSample(impNormTex, floraSamp, in.uv, spId);

  if (impAlb.a < 0.34) { discard; }
  let dist = length(in.camP);
  if (dist < 420.0 || dist > u.view.w * 0.98) { discard; }

  let iw = u32(u.img.x);
  let ih = u32(u.img.y);
  let k = max(u.lo.w, 1.0);
  let ip = vec2u(in.pos.xy / k);
  let idx = min(ip.y, ih - 1u) * iw + min(ip.x, iw - 1u);
  let sd = sceneDepth[idx] * u.img.z;
  if (sd > 0.0 && sd < dist * 0.996) { discard; }

  // Relight object-space canonical Z-up normal rotated by instance yaw -> camera space
  let nCanon = normalize(impNr.rgb * 2.0 - 1.0);
  let sy = in.yawSinCos.x;
  let cy = in.yawSinCos.y;
  let localN = normalize(vec3f(nCanon.x * cy - nCanon.y * sy, nCanon.z, nCanon.x * sy + nCanon.y * cy));
  let N = normalize(toCam(localN, 0.0));
  let L = normalize(u.sun.xyz);
  let V = -in.camP / max(dist, 1e-4);
  let nl = max((dot(N, L) + 0.28) / 1.28, 0.0);
  let voxAO = clamp(impNr.a, 0.28, 1.0);
  let crownAO = mix(0.48, 1.08, voxAO);
  let shTer = sampleTerrainShadow(in.localP, 4.0);

  // Harmonize botanical impostor albedo with Edmunds' K2 biome palette (identical to near 3D trees!)
  let seed = in.pal.y;
  let baseLin = srgbToLinear(impAlb.rgb);
  let k2Col = k2BiomeLeafTint(pIdx, seed);
  let lum = max(dot(baseLin, vec3f(0.2126, 0.7152, 0.0722)), 0.04);
  let tinted = k2Col * clamp(lum * 3.8, 0.55, 1.45);
  let albedo = mix(baseLin * mix(0.88, 1.15, seed), tinted, 0.40);

  let backLit = pow(max(dot(-V, L), 0.0), 2.5) * 0.42 * voxAO * shTer;
  let sunC = u.sunE.rgb;
  let skyUp = 0.35 + 0.65 * clamp(localN.y * 0.5 + 0.5, 0.0, 1.0);
  let skyAmb = vec3f(0.18, 0.36, 0.74) * 0.16 * mix(0.55, 1.05, voxAO) * skyUp;
  let bounceAmb = vec3f(0.56, 0.35, 0.16) * 0.14 * (0.45 + 0.55 * clamp(-localN.y, 0.0, 1.0));
  var col = sunC * (albedo * ((nl * 1.28 * crownAO + backLit * vec3f(1.25, 0.96, 0.38)) * shTer + skyAmb + bounceAmb));
  col = applyK2Aerial(col, dist, in.camP, in.localP.y, sunC);
  let fadeIn = smoothstep(420.0, 540.0, dist);
  let fadeOut = smoothstep(u.view.w * 0.96, u.view.w * 0.68, dist);
  let fade = fadeIn * fadeOut;
  if (fade < 0.99 && ign(in.pos.xy + vec2f(17.0, 31.0)) > fade) { discard; }
  return vec4f(col * u.img.w, 1.0);
}

// ---- Pass 5: GPU Volumetric Atmospheric Particles (pollen, bioluminescent spores, volcanic embers, desert dust) ----
// 900 instanced bokeh motes wrapped toroidally in 64x24x64 m around the camera — 0 CPU cost per frame!
struct PartOut {
  @builtin(position) pos: vec4f,
  @location(0) camP: vec3f,
  @location(1) uv: vec2f,
  @location(2) @interpolate(flat) col: vec3f,
  @location(3) @interpolate(flat) alpha: f32,
};

fn hash1(n: f32) -> f32 {
  return fract(sin(n * 127.1 + 311.7) * 43758.5453);
}

@vertex
fn vsPart(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> PartOut {
  var o: PartOut;
  let mode = u32(u.ext.w + 0.5); // 0=forest pollen/spores, 1=volcanic embers, 2=desert dust, 3=coastal mist
  let id = f32(ii);
  let rx = hash1(id * 1.13 + 0.1);
  let ry = hash1(id * 2.37 + 0.7);
  let rz = hash1(id * 3.71 + 1.3);
  let r4 = hash1(id * 5.19 + 2.9);
  let t = u.sun.w;
  let wind = max(u.sunE.w, 2.0);
  let camL = camToLocal(vec3f(0.0));
  let spanXZ = 64.0;
  let spanY = 24.0;
  // Toroidal drift around camera so particles never pop or leave empty zones
  if (mode == 1u && (ii % 3u) != 0u) {
    // Keep caldera embers delicate and sparse (300 embers instead of 900)
    o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
    return o;
  }
  let driftX = t * (0.35 + 0.08 * wind) * (0.6 + 0.8 * r4) + sin(t * 0.7 + id) * 1.1;
  let driftZ = t * (0.20 + 0.06 * wind) * (0.5 + 0.7 * rx) + cos(t * 0.6 + id * 1.7) * 1.1;
  let driftY = select(sin(t * 0.9 + id * 2.3) * 0.6 - t * 0.14, t * (0.42 + 0.35 * r4), mode == 1u);
  let px = camL.x + (fract(rx + (driftX - camL.x) / spanXZ) - 0.5) * spanXZ;
  let py = camL.y + (fract(ry + (driftY - camL.y) / spanY) - 0.35) * spanY;
  let pz = camL.z + (fract(rz + (driftZ - camL.z) / spanXZ) - 0.5) * spanXZ;

  let q0 = toCam(vec3f(px, py, pz), 1.0);
  if (q0.z < 2.0 || q0.z > 48.0) {
    o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
    return o;
  }
  let quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
    vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0),
  )[vi];
  let sz = select(mix(0.024, 0.062, r4), mix(0.014, 0.032, r4), mode == 1u);
  let q = q0 + vec3f(quad.x * sz, quad.y * sz, 0.0);
  let ndc = vec2f(q.x / (q.z * u.view.x), q.y / (q.z * u.view.y));
  o.pos = vec4f(ndc * q.z, clipDepth(q.z) * q.z, q.z);
  o.camP = q;
  o.uv = quad;

  let day = u.shL.w;
  let V = normalize(q0);
  let mie = pow(max(dot(V, normalize(u.sun.xyz)), 0.0), 4.0);
  let pulse = 0.65 + 0.35 * sin(t * 2.4 + id * 4.1);
  if (mode == 1u) {
    // Delicate glowing volcanic embers & fine ash sparks drifting softly above the caldera
    o.col = mix(vec3f(0.85, 0.22, 0.04), vec3f(1.25, 0.58, 0.12), r4) * pulse * 0.48;
    o.alpha = 0.58 * smoothstep(42.0, 8.0, q0.z) * smoothstep(2.0, 5.5, q0.z);
  } else if (mode == 2u) {
    // Sunlit golden desert dust motes skimming with the wind
    o.col = u.sunE.rgb * vec3f(1.1, 0.82, 0.48) * (0.25 + 0.9 * mie) * day;
    o.alpha = 0.45 * day * smoothstep(42.0, 6.0, q0.z) * smoothstep(1.5, 3.5, q0.z);
  } else {
    // Sunlit golden forest pollen by day + soft bioluminescent cyan-emerald spores at dusk/night!
    let dayPollen = u.sunE.rgb * vec3f(1.25, 1.02, 0.42) * (0.35 + 1.45 * mie);
    let nightSpore = vec3f(0.18, 1.35, 1.15) * (0.55 + 0.45 * pulse);
    o.col = mix(nightSpore, dayPollen, smoothstep(0.08, 0.45, day));
    o.alpha = mix(0.68, 0.55, day) * smoothstep(45.0, 6.0, q0.z) * smoothstep(1.5, 3.5, q0.z);
  }
  return o;
}

@fragment
fn fsPart(in: PartOut) -> @location(0) vec4f {
  let r2 = dot(in.uv, in.uv);
  if (r2 > 1.0) { discard; }
  let dist = length(in.camP);
  let iw = u32(u.img.x);
  let ih = u32(u.img.y);
  let k = max(u.lo.w, 1.0);
  let ip = vec2u(in.pos.xy / k);
  let idx = min(ip.y, ih - 1u) * iw + min(ip.x, iw - 1u);
  let sd = sceneDepth[idx] * u.img.z;
  if (sd > 0.0 && sd < dist * 0.995) { discard; }
  let soft = exp(-r2 * 3.8) * in.alpha;
  return vec4f(in.col * u.img.w * soft, soft);
}

// ---- Pass 6: GPU 4-Species Avian / Bird Ecosystem (Murmuration Nuées, Soaring Eagles, Coastal Gulls, V-Cranes) ----
// 342 birds rendered in ONE instanced draw call (12-triangle articulated wing-flapping bird mesh, 0 CPU per-frame cost!)
struct BirdOut {
  @builtin(position) pos: vec4f,
  @location(0) camP: vec3f,
  @location(1) camN: vec3f,
  @location(2) @interpolate(flat) col: vec3f,
  @location(3) wingTip: f32,
};

// Analytical 3D trajectory in local [East, Up, South] metres for bird `ii` at time `t`
fn birdTrajectory(ii: u32, t: f32, camL: vec3f) -> vec4f {
  // Returns xyz = local pos, w = flap phase multiplier (0 = pure glide, 1 = active flap)
  let id = f32(ii);
  if (ii < 240u) {
    // Species 0: MURMURATION STARLINGS ("Nuées" — 2 huge undulating flocks of 120 birds!)
    let flockId = f32(ii / 120u);
    let member = f32(ii % 120u);
    let u0 = member / 120.0;
    let phi = u0 * 6.283185 * 3.0;
    let ring = hash1(member * 7.13 + flockId * 31.0);
    let spread = hash1(member * 13.37 + flockId * 17.0);
    // Cohesive flock center weaving smoothly across the mid-sky valley corridor (visible above trees & lakes!)
    let ft = t * 0.14 + flockId * 3.14159 + 0.9;
    let cx = camL.x + sin(ft) * 95.0 + cos(ft * 2.1 + flockId) * 35.0;
    let cz = camL.z + cos(ft * 0.82) * 95.0 + sin(ft * 1.7) * 32.0;
    let cy = camL.y + 10.0 + flockId * 14.0 + sin(ft * 1.9 + flockId) * 9.0;
    // Ribbon-vortex murmuration wave: density pulses & twists cohesively as the flock turns!
    let wave = t * 0.95 + u0 * 6.283185;
    let rad = (9.0 + 15.0 * ring) * (0.65 + 0.35 * sin(t * 0.65 + u0 * 4.0));
    let ox = cos(wave) * rad + sin(wave * 2.3 + phi) * 5.5 * spread;
    let oz = sin(wave * 0.9 + flockId) * rad + cos(wave * 1.9 - phi) * 5.5 * spread;
    let oy = sin(wave * 1.6 + phi) * (4.0 + 6.0 * spread);
    return vec4f(cx + ox, cy + oy, cz + oz, 1.0);
  } else if (ii < 258u) {
    // Species 1: THERMAL SOARING EAGLES / K2 CONDORS (18 large raptors in wide high circular thermals)
    let k = f32(ii - 240u);
    let r1 = hash1(k * 9.17 + 4.1);
    let r2 = hash1(k * 15.3 + 8.7);
    let r3 = hash1(k * 23.7 + 1.9);
    let rad = 55.0 + 85.0 * r1;
    let ang = t * (0.09 + 0.05 * r2) * select(-1.0, 1.0, (ii & 1u) == 0u) + r3 * 6.283185;
    let ox = (r1 - 0.5) * 140.0;
    let oz = (r2 - 0.5) * 140.0;
    let px = camL.x + ox + cos(ang) * rad;
    let pz = camL.z + oz + sin(ang) * rad;
    let py = camL.y + 18.0 + 48.0 * r3 + sin(t * 0.25 + k) * 7.0;
    // Long serene thermal glides interrupted by occasional deep flaps
    let glide = smoothstep(0.62, 0.85, sin(t * 0.45 + k * 2.7));
    return vec4f(px, py, pz, glide);
  } else if (ii < 306u) {
    // Species 2: COASTAL GULLS / SEABIRDS (48 agile figure-8 skimming & swooping birds)
    let k = f32(ii - 258u);
    let r1 = hash1(k * 6.31 + 2.3);
    let r2 = hash1(k * 11.9 + 5.7);
    let r3 = hash1(k * 19.1 + 9.1);
    let ft = t * (0.22 + 0.10 * r1) + r3 * 6.283185;
    let span = 45.0 + 65.0 * r2;
    let px = camL.x + (r1 - 0.5) * 120.0 + sin(ft) * span;
    let pz = camL.z + (r2 - 0.5) * 120.0 + sin(ft * 2.0) * span * 0.55;
    let py = camL.y - 4.0 + 24.0 * r3 + sin(ft * 3.0 + k) * 4.5;
    let flap = 0.35 + 0.65 * smoothstep(-0.1, 0.5, sin(t * 0.9 + k * 1.9));
    return vec4f(px, py, pz, flap);
  } else {
    // Species 3: V-FORMATION MIGRATORY CRANES (36 birds in 3 classic synchronized V-echelons of 12!)
    let vId = f32((ii - 306u) / 12u);
    let slot = i32((ii - 306u) % 12u);
    let side = select(-1.0, 1.0, (slot & 1) == 0);
    let rank = f32((slot + 1) / 2); // 0 = leader, 1..6 = wingmen
    let speed = 13.5 + vId * 2.0;
    let hdg = vId * 2.094 + 0.4; // 3 different migration corridors
    let dirX = cos(hdg);
    let dirZ = sin(hdg);
    let rightX = -dirZ;
    let rightZ = dirX;
    // Wrap V-formation smoothly across a 420 m sky corridor around the camera
    let travel = (fract((t * speed + vId * 140.0 + 60.0) / 420.0) - 0.5) * 420.0;
    let latOff = (vId - 1.0) * 50.0;
    let lx = camL.x + dirX * travel + rightX * latOff;
    let lz = camL.z + dirZ * travel + rightZ * latOff;
    let ly = camL.y + 14.0 + vId * 14.0;
    // Classic 35° chevron V spacing with subtle living bob
    let back = rank * 4.8;
    let out = rank * 3.4 * side;
    let bob = sin(t * 2.2 + rank * 0.9 + vId) * 0.55;
    return vec4f(lx - dirX * back + rightX * out, ly + bob, lz - dirZ * back + rightZ * out, 0.95);
  }
}

@vertex
fn vsBird(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BirdOut {
  var o: BirdOut;
  // Hide birds in the volcanic caldera (mode == 1) or at deep night
  let mode = u32(u.ext.w + 0.5);
  if (mode == 1u || u.shL.w < 0.03) {
    o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
    return o;
  }
  let t = u.sun.w;
  let camL = camToLocal(vec3f(0.0));
  let p0 = birdTrajectory(ii, t, camL);
  let p1 = birdTrajectory(ii, t + 0.08, camL);
  let p2 = birdTrajectory(ii, t + 0.16, camL);

  let fwd = normalize(p1.xyz - p0.xyz + vec3f(1e-4, 0.0, 0.0));
  let fwd2 = normalize(p2.xyz - p1.xyz + vec3f(1e-4, 0.0, 0.0));
  var right = normalize(cross(vec3f(0.0, 1.0, 0.0), fwd) + vec3f(1e-5, 0.0, 0.0));
  var up = cross(fwd, right);
  // Natural aerodynamic bank angle into turns
  let turn = clamp(dot(fwd2 - fwd, right) * 14.0, -0.85, 0.85);
  let cr = cos(turn);
  let sr = sin(turn);
  let bRight = right * cr + up * sr;
  let bUp = up * cr - right * sr;

  // Species wingspan, flap frequency & plumage palette
  let id = f32(ii);
  var scale = 0.55;
  var freq = 7.5;
  var baseCol = vec3f(0.05, 0.07, 0.10);
  if (ii < 240u) {
    // Murmuration starlings / K2 swifts: sleek, fast, dark iridescent indigo-emerald
    scale = 0.66 + 0.20 * hash1(id * 3.1);
    freq = 7.6 + 1.2 * hash1(id * 5.7);
    baseCol = mix(vec3f(0.03, 0.05, 0.08), vec3f(0.06, 0.11, 0.10), hash1(id * 11.3));
  } else if (ii < 258u) {
    // Thermal soaring eagles / condors: majestic 2.4 m wingspan, warm bronze-ochre
    scale = 1.95 + 0.45 * hash1(id * 4.3);
    freq = 1.85;
    baseCol = vec3f(0.24, 0.16, 0.09);
  } else if (ii < 306u) {
    // Coastal gulls: crisp white-silver with dark wingtips
    scale = 0.92 + 0.22 * hash1(id * 6.7);
    freq = 3.9;
    baseCol = vec3f(0.76, 0.78, 0.80);
  } else {
    // V-formation cranes: graceful 1.6 m wingspan, warm ivory & terracotta
    scale = 1.45;
    freq = 2.8;
    baseCol = vec3f(0.68, 0.62, 0.52);
  }

  // 12-triangle articulated bird mesh (36 vertices):
  //   0..5: sleek fusiform body (beak -> torso -> tail)
  //   6..17: left inner wing + left outer tapered wingtip (2 articulated segments!)
  //   18..29: right inner wing + right outer tapered wingtip
  //   30..35: fanned tail
  let flap = sin(t * freq * 6.283185 + hash1(id * 9.7) * 6.283185) * p0.w;
  let innerY = flap * 0.32 + 0.08 * (1.0 - p0.w); // slight soaring dihedral when gliding!
  let outerY = flap * 0.62 - cos(t * freq * 6.283185 + hash1(id * 9.7) * 6.283185) * 0.14 * p0.w + 0.14 * (1.0 - p0.w);

  // Local bird coordinates: x = right, y = up, z = forward
  let beak = vec3f(0.0, 0.01, 0.58);
  let chestL = vec3f(-0.10, 0.0, 0.12);
  let chestR = vec3f(0.10, 0.0, 0.12);
  let hipL = vec3f(-0.07, 0.0, -0.26);
  let hipR = vec3f(0.07, 0.0, -0.26);
  let tailL = vec3f(-0.16, 0.02, -0.62);
  let tailR = vec3f(0.16, 0.02, -0.62);
  let tailC = vec3f(0.0, 0.01, -0.50);

  let lMidF = vec3f(-0.56, innerY, 0.18);
  let lMidB = vec3f(-0.52, innerY, -0.14);
  let lTip = vec3f(-1.12, outerY, -0.16);
  let rMidF = vec3f(0.56, innerY, 0.18);
  let rMidB = vec3f(0.52, innerY, -0.14);
  let rTip = vec3f(1.12, outerY, -0.16);

  let verts = array<vec3f, 36>(
    // Body (2 tris)
    beak, chestL, chestR,
    chestL, hipL, chestR,
    chestR, hipL, hipR,
    // Tail (2 tris)
    hipL, tailL, tailC,
    hipR, tailC, tailR,
    hipL, tailC, hipR,
    // Left inner wing (2 tris)
    chestL, lMidF, lMidB,
    chestL, lMidB, hipL,
    // Left outer wingtip (1 tri)
    lMidF, lTip, lMidB,
    // Right inner wing (2 tris)
    chestR, rMidB, rMidF,
    chestR, hipR, rMidB,
    // Right outer wingtip (1 tri)
    rMidF, rMidB, rTip,
  );
  let bp = verts[vi] * scale;
  let localP = p0.xyz + bRight * bp.x + bUp * bp.y + fwd * bp.z;
  let q = toCam(localP, 1.0);
  if (q.z < 1.0 || q.z > 900.0) {
    o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
    return o;
  }
  let ndc = vec2f(q.x / (q.z * u.view.x), q.y / (q.z * u.view.y));
  o.pos = vec4f(ndc * q.z, clipDepth(q.z) * q.z, q.z);
  o.camP = q;
  // Approximate wing normal tilted by flap angle for dynamic sunlight flashes as the flock banks!
  let wingSide = sign(bp.x);
  let localN = normalize(bUp + bRight * (-wingSide * flap * 0.45));
  o.camN = normalize(toCam(localN, 0.0));
  o.col = baseCol;
  o.wingTip = smoothstep(0.55, 1.05, abs(verts[vi].x));
  return o;
}

@fragment
fn fsBird(in: BirdOut) -> @location(0) vec4f {
  let dist = length(in.camP);
  let iw = u32(u.img.x);
  let ih = u32(u.img.y);
  let k = max(u.lo.w, 1.0);
  let ip = vec2u(in.pos.xy / k);
  let idx = min(ip.y, ih - 1u) * iw + min(ip.x, iw - 1u);
  let sd = sceneDepth[idx] * u.img.z;
  if (sd > 0.0 && sd < dist * 0.996) { discard; }

  let V = -in.camP / max(dist, 1e-4);
  var N = normalize(in.camN);
  if (dot(N, V) < 0.0) { N = -N; }
  let L = normalize(u.sun.xyz);
  let nl = max((dot(N, L) + 0.25) / 1.25, 0.0);
  let backLit = pow(max(dot(-V, L), 0.0), 3.0) * 0.45;
  // Darker primary wingtip feathers for realistic silhouette contrast (gulls, eagles, cranes)
  let alb = mix(in.col, in.col * 0.28, in.wingTip * 0.85);
  let sunC = u.sunE.rgb;
  var col = sunC * alb * (nl * 1.35 + backLit * vec3f(1.2, 0.95, 0.5) + vec3f(0.18, 0.24, 0.36) * 0.35);
  col = applyK2Aerial(col, dist, in.camP, 40.0, sunC);
  let fade = smoothstep(880.0, 620.0, dist);
  return vec4f(col * u.img.w * fade, fade);
}
