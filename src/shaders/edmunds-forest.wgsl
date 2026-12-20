// Lot 6 + AAA Shadows & Shading:
// 1) Unified 2048x2048 Edmunds sun shadow map (vsSun/fsSun for 3D trees with leafMask cutout + vsMeshSun for Brand's Camp & props)
// 2) Fullscreen sceneDepth ground-shadow projection (vsGroundSh/fsGroundSh) draping crisp PCF shadows over every hill, dune & canyon
// 3) AAA volumetric 3D K2 forests (vs/fs) with crown-sphere normal blending, 4-tap PCF self-shadowing, terrain relief shadow reception,
//    subsurface backlit foliage translucency & glossy leaf cuticle sheen
// 4) Horizon-to-horizon forest billboards (vsFar/fsFar: 430 m -> 18 km, up to 22 000) with mountain relief shadows & atmospheric haze.
// Zero inlining into trace.wgsl -> zero impact on D3D12 kernel budgets.

struct U {
  view: vec4f,    // tan(fov/2)*aspect, tan(fov/2), near [m], far [m]
  img: vec4f,     // fullWidth, fullHeight, mPerM (sceneDepth -> metres), pre-exposure
  sun: vec4f,     // towards K2 star (camera frame), w = timeS [s] (wind sway clock)
  sunE: vec4f,    // K2 irradiance (rgb, tracer units), w = windSpeed [m/s]
  lo: vec4f,      // tree asset quantisation box lo (xyz), w = shownScale (taau / hdr)
  ext: vec4f,     // tree asset quantisation box ext (xyz), w = modelKind (1..6 for leafMask)
  row0: vec4f,    // local frame [east, up, south] -> camera affine row 0 (xyz + tx)
  row1: vec4f,    // row 1 (xyz + ty)
  row2: vec4f,    // row 2 (xyz + tz)
  shR: vec4f,     // shadow map right axis (local frame), w = shHalfM [m]
  shU: vec4f,     // shadow map up axis (local frame), w = shDepthM [m]
  shL: vec4f,     // shadow map light dir (local frame), w = dayGate (0..1)
  shC: vec4f,     // snapped shadow center (local frame), w = objShadowOn (0 or 1)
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

struct VIn {
  @location(0) posQ: vec4f,    // unorm16x4 within [lo, lo + ext] (canonical Z-up, height 1)
  @location(1) nrmOct: vec2f,  // snorm16x2 octahedral normal
  @location(2) attr: vec4f,    // unorm8x4: u, v, material (0 bark / 1 leaf), crown shade
  // Per-instance (stepMode: instance)
  @location(3) inst0: vec4f,   // footPos (local East, Up, South [m]), height [m]
  @location(4) inst1: vec4f,   // sx [m], yaw [rad], paletteIdx (0..4), seed (0..1)
};

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) camP: vec3f,
  @location(1) camN: vec3f,
  @location(2) uv: vec2f,
  @location(3) matShade: vec2f,     // x = material (0 bark, 1 leaf), y = crown shade
  @location(4) @interpolate(flat) pal: vec2f, // x = paletteIdx, y = seed
  @location(5) localP: vec3f,       // world-local [East, Up, South] for exact shadow-map lookup
  @location(6) crownN: vec3f,       // volumetric 3D canopy sphere normal (camera frame)
};

const PI = 3.14159265;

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

// Shared alpha-cutout leaf card mask (matching src/vegetation/tree-leaf.ts)
fn leafMask(uv: vec2f, kind: f32) -> bool {
  let c = uv * 2.0 - 1.0;
  if (kind == 2.0 || kind == 4.0) {
    let blades = abs(fract(c.y * 3.5 + 0.5 * c.x * c.x) - 0.5);
    return blades < 0.32 * (1.0 - c.x * c.x) && abs(c.x) < 0.98;
  }
  var hit = false;
  for (var i = 0; i < 5; i++) {
    let a = f32(i) * 1.2566 + 0.3;
    let ctr = vec2f(cos(a), sin(a)) * 0.42;
    let dd = c - ctr;
    let ax = vec2f(cos(a), sin(a));
    let along = dot(dd, ax);
    let across = dot(dd, vec2f(-ax.y, ax.x));
    if ((along * along) / 0.2 + (across * across) / 0.07 < 1.0) { hit = true; }
  }
  return hit || dot(c, c) < 0.12;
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
  // Offset from camera on Edmunds' body-fixed axes [m]
  let relBody = tsh.o0.xyz + tsh.axE.xyz * localP.x + tsh.axU.xyz * localP.y + tsh.axS.xyz * localP.z + tsh.l.xyz * biasM;
  let H = max(tsh.r.w, 1.0);
  let D = max(tsh.l.w, 1.0);
  let ux = dot(relBody, tsh.r.xyz) / H;
  let uy = dot(relBody, tsh.u.xyz) / H;
  let uz = 0.5 - dot(relBody, tsh.l.xyz) / (2.0 * D);
  if (abs(ux) >= 0.98 || abs(uy) >= 0.98 || uz <= 0.001 || uz >= 0.999) { return 1.0; }
  let uv = vec2f((ux * 0.5 + 0.5) * 0.5, 0.5 - uy * 0.5);
  // Single hardware 2x2 bilinear comparison tap (5x less bandwidth than manual 5-tap, naturally smooth over terrain relief)
  let vis = textureSampleCompareLevel(terShadowTex, shadowSamp, uv, uz);
  let edge = smoothstep(0.98, 0.88, max(abs(ux), abs(uy)));
  return mix(1.0, vis, edge);
}

// Compute local [East, Up, South] vertex position of a 3D tree instance (shared by main pass and shadow-map pass)
fn treeLocalPos(v: VIn) -> vec3f {
  let raw = u.lo.xyz + u.ext.xyz * v.posQ.xyz;
  let H = v.inst0.w;
  let R = v.inst1.x;
  let cy = cos(v.inst1.y);
  let sy = sin(v.inst1.y);
  let isLeaf = v.attr.z > 0.5;
  let sxEff = select(min(R, H * 0.72), R, isLeaf);
  let lx = (raw.x * cy - raw.y * sy) * sxEff;
  let lz = (raw.x * sy + raw.y * cy) * sxEff;
  let ly = raw.z * H;
  let windA = clamp(u.sunE.w / 10.0, 0.2, 2.0) * 0.22 * raw.z * raw.z;
  let ph = u.sun.w * (1.4 + 0.5 * v.inst1.w) + v.inst0.x * 0.08 + v.inst0.z * 0.06;
  return vec3f(v.inst0.x + lx + sin(ph) * windA, v.inst0.y + ly, v.inst0.z + lz + cos(ph * 0.77 + 1.3) * windA * 0.65);
}

// ---- Pass 1A: 3D Trees -> 2048x2048 Unified Sun Shadow Map (with exact leafMask alpha-cutout!) ----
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
  if (in.isLeaf > 0.5 && !leafMask(in.uv, u.ext.w)) { discard; }
}

// ---- Pass 1B: Static 3D Meshes (Brand's Camp, Arches, Basalt, Wolf's Lander, Stations, Rovers) -> Same Shadow Map ----
// Uses u.row0..row2 as affine transform from mesh-local [East, Up, South] into forest-local [East, Up, South]!
@vertex
fn vsMeshSun(@location(0) mPos: vec3f, @location(2) mCol: vec4f) -> @builtin(position) vec4f {
  // (a soaring Sky-Manta — kind 6, wheeled by jwst.wgsl glide —: no shadow of the bird where it was built, outside the map)
  if (u32(mCol.a * 255.0 + 0.5) == 6u) { return vec4f(0.0, 0.0, -1.0, 1.0); }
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
  // Reconstruct exact camera-space terrain point from ray direction & exact distance sd
  let rayCam = normalize(vec3f(in.ndc.x * u.view.x, in.ndc.y * u.view.y, 1.0));
  let camP = rayCam * sd;
  let localP = camToLocal(camP);
  let vis = sampleObjShadow(localP, 0.65);
  if (vis >= 0.995) { discard; }
  let terVis = sampleTerrainShadow(localP, 2.5);
  let fade = smoothstep(maxDist, maxDist * 0.72, sd);
  // Darken sunlit ground cleanly (~68% depth); inside mountain shadows leave only subtle 18% contact AO (zero double-darkening!)
  let shDepth = mix(0.18, 0.68, terVis);
  let alpha = clamp((1.0 - vis) * shDepth * u.shL.w * fade, 0.0, 0.72);
  return vec4f(0.0, 0.0, 0.0, alpha);
}

// ---- Pass 3: AAA Volumetric 3D K2 Trees (0 -> 580 m) ----
@vertex
fn vs(v: VIn) -> VOut {
  var o: VOut;
  // Fast view-frustum cull per tree instance (~75% of 6 500 trees behind/outside camera skipped before trig & raster!)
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
  // Volumetric 3D crown sphere normal pointing outward from canopy center (eliminates flat leaf-card look!)
  let cDirRaw = normalize(vec3f(raw.x * 2.2, (raw.z - 0.52) * 1.4, raw.y * 2.2) + vec3f(0.0, 0.15, 0.0));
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
  let ndc = vec2f(q.x / (q.z * u.view.x), q.y / (q.z * u.view.y));
  let z = clamp((q.z - u.view.z) / (u.view.w - u.view.z), 0.0, 1.0);
  o.pos = vec4f(ndc * q.z, z * q.z, q.z);
  return o;
}

@fragment
fn fs(in: VOut) -> @location(0) vec4f {
  let isLeaf = in.matShade.x > 0.5;
  if (isLeaf && !leafMask(in.uv, u.ext.w)) { discard; }
  let dist = length(in.camP);
  if (dist > u.view.w * 0.98) { discard; }
  // Exact terrain occlusion via sceneDepth
  let iw = u32(u.img.x);
  let ih = u32(u.img.y);
  let k = max(u.lo.w, 1.0);
  let ip = vec2u(in.pos.xy / k);
  let idx = min(ip.y, ih - 1u) * iw + min(ip.x, iw - 1u);
  let sd = sceneDepth[idx] * u.img.z;
  if (sd > 0.0 && sd < dist * 0.998) { discard; }

  let V = -in.camP / max(dist, 1e-4);
  var cardN = normalize(in.camN);
  if (dot(cardN, V) < 0.0) { cardN = -cardN; }
  let sphN = normalize(in.crownN);
  // Blend card normal with volumetric 3D canopy sphere normal for sculptural sunlit crowns & shaded undersides
  let N = select(cardN, normalize(mix(cardN, sphN, 0.62)), isLeaf);
  let L = normalize(u.sun.xyz);
  let H = normalize(L + V);
  let crownAO = mix(0.56, 1.08, in.matShade.y);
  let ambAO = mix(0.64, 1.05, in.matShade.y);
  let seed = in.pal.y;

  // Real 3D shadow reception: tree-on-tree + arch/camp-on-tree (objShadow) AND mountain/hill-on-tree (terrainShadow)!
  let shObj = sampleObjShadow(in.localP, select(0.55, 1.15, isLeaf));
  let shTer = sampleTerrainShadow(in.localP, 2.5);
  let sunVis = shObj * shTer;

  var albedo: vec3f;
  if (!isLeaf) {
    albedo = mix(vec3f(0.16, 0.11, 0.07), vec3f(0.26, 0.17, 0.10), seed) * (0.65 + 0.35 * ambAO);
  } else {
    let pIdx = u32(in.pal.x + 0.5);
    if (pIdx == 0u) {
      albedo = mix(vec3f(0.07, 0.21, 0.05), vec3f(0.25, 0.29, 0.07), seed);
    } else if (pIdx == 1u) {
      albedo = mix(vec3f(0.13, 0.23, 0.06), vec3f(0.37, 0.23, 0.07), seed);
    } else if (pIdx == 2u) {
      albedo = mix(vec3f(0.06, 0.24, 0.08), vec3f(0.18, 0.31, 0.09), seed);
    } else if (pIdx == 3u) {
      albedo = mix(vec3f(0.04, 0.13, 0.07), vec3f(0.09, 0.20, 0.09), seed);
    } else {
      albedo = mix(vec3f(0.15, 0.21, 0.07), vec3f(0.31, 0.26, 0.10), seed);
    }
  }

  // Wrapped foliage diffuse + warm backlit leaf subsurface translucency + subtle sunlit leaf cuticle sheen
  let nlRaw = dot(N, L);
  let nl = select(max(nlRaw, 0.0), max((nlRaw + 0.28) / 1.28, 0.0), isLeaf);
  let backLit = select(0.0, pow(max(dot(-V, L), 0.0), 2.5) * 0.62 * (0.35 + 0.65 * in.matShade.y) * shTer, isLeaf);
  let spec = select(0.0, pow(max(dot(N, H), 0.0), 18.0) * 0.16 * max(nlRaw, 0.0), isLeaf);
  let sunC = u.sunE.rgb;
  // Crisp AAA sun-to-sky contrast without black underside voids: cool Rayleigh-blue sky + warm desert bounce + canopy translucency!
  let skyUp = 0.35 + 0.65 * clamp(sphN.y * 0.5 + 0.5, 0.0, 1.0);
  let skyAmb = vec3f(0.18, 0.36, 0.74) * 0.15 * ambAO * skyUp;
  let bounceAmb = vec3f(0.56, 0.35, 0.16) * 0.14 * (0.45 + 0.55 * clamp(-sphN.y, 0.0, 1.0));
  let canopyTrans = select(vec3f(0.0), vec3f(0.18, 0.28, 0.08) * 0.14 * shTer * (1.0 - sunVis), isLeaf);
  let direct = (albedo * (nl * 1.30 * crownAO + backLit * vec3f(1.25, 0.96, 0.38)) + vec3f(spec) * vec3f(1.0, 0.94, 0.78)) * sunVis;
  var col = sunC * (direct + albedo * (skyAmb + bounceAmb + canopyTrans));
  let fade = smoothstep(u.view.w * 0.96, u.view.w * 0.70, dist);
  return vec4f(col * u.img.w * fade, fade);
}

// ---- Pass 4: Horizon-to-Horizon Forest Billboards (430 m -> 18 km, up to 22 000) ----
struct FarVIn {
  @location(0) pos: vec3f,     // canonical card vertex in [-1,1] x [0,1] x [-1,1]
  @location(1) uv: vec2f,      // card UV in [0,1]^2 (v=0 base, v=1 crown top)
  @location(2) inst0: vec4f,   // footPos (local East, Up, South [m]), height [m]
  @location(3) inst1: vec4f,   // crownRadius [m], yaw [rad], paletteIdx (0..4), seed (0..1)
};

struct FarVOut {
  @builtin(position) pos: vec4f,
  @location(0) camP: vec3f,
  @location(1) uv: vec2f,
  @location(2) @interpolate(flat) pal: vec2f,
  @location(3) localP: vec3f,
  @location(4) camUp: vec3f,
};

@vertex
fn vsFar(v: FarVIn) -> FarVOut {
  var o: FarVOut;
  let H = v.inst0.w;
  let R = v.inst1.x;
  // Fast view-frustum cull for up to 22 000 horizon billboards (~75% rejected before trig & triangle setup!)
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
  o.camUp = normalize(toCam(vec3f(0.0, 1.0, 0.0), 0.0));
  o.uv = v.uv;
  o.pal = vec2f(v.inst1.z, v.inst1.w);
  let ndc = vec2f(q.x / (q.z * u.view.x), q.y / (q.z * u.view.y));
  let z = clamp((q.z - u.view.z) / (u.view.w - u.view.z), 0.0, 1.0);
  o.pos = vec4f(ndc * q.z, z * q.z, q.z);
  return o;
}

@fragment
fn fsFar(in: FarVOut) -> @location(0) vec4f {
  let dist = length(in.camP);
  if (dist < 420.0 || dist > u.view.w * 0.98) { discard; }
  let c = vec2f(in.uv.x * 2.0 - 1.0, (in.uv.y - 0.56) * 2.25);
  let seed = in.pal.y;
  let ang = atan2(c.y, c.x);
  let lobe = 0.84 + 0.16 * sin(ang * 5.0 + seed * 12.56) + 0.08 * cos(ang * 9.0 - seed * 6.28);
  let inCrown = dot(c, c) < lobe * lobe && in.uv.y > 0.18;
  let inTrunk = !inCrown && abs(in.uv.x - 0.5) < 0.065 && in.uv.y <= 0.34;
  if (!inCrown && !inTrunk) { discard; }

  let iw = u32(u.img.x);
  let ih = u32(u.img.y);
  let k = max(u.lo.w, 1.0);
  let ip = vec2u(in.pos.xy / k);
  let idx = min(ip.y, ih - 1u) * iw + min(ip.x, iw - 1u);
  let sd = sceneDepth[idx] * u.img.z;
  if (sd > 0.0 && sd < dist * 0.996) { discard; }

  let domeY = clamp(in.uv.y * 1.15 - 0.12, 0.0, 1.0);
  let canopyOcc = mix(0.42, 0.96, domeY);
  let V = -in.camP / max(dist, 1e-4);
  let upC = normalize(in.camUp);
  let rightC = normalize(cross(upC, V) + vec3f(1e-5, 0.0, 0.0));
  let L = normalize(u.sun.xyz);
  // Camera-space volumetric dome normal so far forest lighting & contrast match near 3D trees seamlessly
  let N = normalize(rightC * (c.x * 0.65) + upC * (0.32 + 0.68 * domeY) + V * 0.42);
  let nl = max((dot(N, L) + 0.24) / 1.24, 0.0);
  // Receive real mountain & hill shadows across 430 m -> 15 km!
  let shTer = sampleTerrainShadow(in.localP, 4.0);

  var albedo: vec3f;
  if (inTrunk) {
    albedo = vec3f(0.16, 0.11, 0.07) * 0.72;
  } else {
    let pIdx = u32(in.pal.x + 0.5);
    if (pIdx == 0u) {
      albedo = mix(vec3f(0.07, 0.21, 0.05), vec3f(0.25, 0.29, 0.07), seed);
    } else if (pIdx == 1u) {
      albedo = mix(vec3f(0.13, 0.23, 0.06), vec3f(0.37, 0.23, 0.07), seed);
    } else if (pIdx == 2u) {
      albedo = mix(vec3f(0.06, 0.24, 0.08), vec3f(0.18, 0.31, 0.09), seed);
    } else if (pIdx == 3u) {
      albedo = mix(vec3f(0.04, 0.13, 0.07), vec3f(0.09, 0.20, 0.09), seed);
    } else {
      albedo = mix(vec3f(0.15, 0.21, 0.07), vec3f(0.31, 0.26, 0.10), seed);
    }
  }
  let sunC = u.sunE.rgb;
  let skyAmb = vec3f(0.18, 0.36, 0.74) * 0.14 * mix(0.60, 1.05, domeY);
  let bounceAmb = vec3f(0.56, 0.35, 0.16) * 0.11 * (1.0 - 0.5 * domeY);
  var col = sunC * (albedo * (nl * 1.15 * canopyOcc * shTer + skyAmb + bounceAmb));
  let hazeF = 1.0 - exp(-dist / 18000.0);
  let hazeCol = sunC * vec3f(0.28, 0.28, 0.32) * 0.26;
  col = mix(col, hazeCol, hazeF * 0.55);
  let fadeIn = smoothstep(420.0, 560.0, dist);
  let fadeOut = smoothstep(u.view.w * 0.96, u.view.w * 0.65, dist);
  let fade = fadeIn * fadeOut;
  return vec4f(col * u.img.w * fade, fade);
}
