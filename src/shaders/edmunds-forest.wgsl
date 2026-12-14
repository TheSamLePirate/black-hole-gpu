// Lot 6: Procedural 3D K2 trees & forests on Edmunds (reusing assets/trees/trees.bin 12 real 3D tree models).
// Rendered with depth testing + sceneDepth occlusion into linear HDR (and TAAU shown image) before bloom.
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
};

@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> sceneDepth: array<f32>;

struct VIn {
  @location(0) posQ: vec4f,    // unorm16x4 within [lo, lo + ext] (canonical Z-up, height 1)
  @location(1) nrmOct: vec2f,  // snorm16x2 octahedral normal
  @location(2) attr: vec4f,    // unorm8x4: u, v, material (0 bark / 1 leaf), crown shade
  // Per-instance (stepMode: instance)
  @location(3) inst0: vec4f,   // footPos (local East, Up, South [m]), height [m]
  @location(4) inst1: vec4f,   // radius [m], yaw [rad], paletteIdx (0..4), seed (0..1)
};

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) camP: vec3f,
  @location(1) camN: vec3f,
  @location(2) uv: vec2f,
  @location(3) matShade: vec2f,  // x = material (0 bark, 1 leaf), y = crown shade
  @location(4) @interpolate(flat) pal: vec2f, // x = paletteIdx, y = seed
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

@vertex
fn vs(v: VIn) -> VOut {
  var o: VOut;
  // Canonical tree frame is Z-up (height 1); map to local [East (x), Up (y), South (z)]
  let raw = u.lo.xyz + u.ext.xyz * v.posQ.xyz;
  let nRaw = octDecode(v.nrmOct);
  let H = v.inst0.w;
  let R = v.inst1.x;
  let yaw = v.inst1.y;
  let cy = cos(yaw);
  let sy = sin(yaw);
  // Rotate canonical XY by yaw: keep trunks slender & realistic, let foliage canopies spread wide & lush!
  let isLeaf = v.attr.z > 0.5;
  let sxEff = select(min(R, H * 0.72), R, isLeaf);
  let lx = (raw.x * cy - raw.y * sy) * sxEff;
  let lz = (raw.x * sy + raw.y * cy) * sxEff;
  let ly = raw.z * H;
  // Wind sway proportional to height^2 (smooth organic canopy motion)
  let windA = clamp(u.sunE.w / 10.0, 0.2, 2.0) * 0.22 * raw.z * raw.z;
  let ph = u.sun.w * (1.4 + 0.5 * v.inst1.w) + v.inst0.x * 0.08 + v.inst0.z * 0.06;
  let swayX = sin(ph) * windA;
  let swayZ = cos(ph * 0.77 + 1.3) * windA * 0.65;
  let localP = vec3f(v.inst0.x + lx + swayX, v.inst0.y + ly, v.inst0.z + lz + swayZ);
  let nx = nRaw.x * cy - nRaw.y * sy;
  let nz = nRaw.x * sy + nRaw.y * cy;
  let localN = normalize(vec3f(nx, nRaw.z, nz));

  let q = toCam(localP, 1.0);
  o.camP = q;
  o.camN = normalize(toCam(localN, 0.0));
  o.uv = v.attr.xy;
  o.matShade = vec2f(v.attr.z, v.attr.w);
  o.pal = vec2f(v.inst1.z, v.inst1.w);
  // Reversed-Z / standard [near, far] clip projection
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
  var N = normalize(in.camN);
  if (dot(N, V) < 0.0) { N = -N; }
  let L = normalize(u.sun.xyz);
  let shade = 0.34 + 0.66 * in.matShade.y;
  let seed = in.pal.y;

  // K2-adapted lush exoplanet foliage & bark palettes (rich chlorophyll emerald/olive/amber contrast)
  var albedo: vec3f;
  if (!isLeaf) {
    // Weathered desert cedar / oak bark
    albedo = mix(vec3f(0.14, 0.10, 0.07), vec3f(0.24, 0.16, 0.10), seed) * (0.55 + 0.45 * shade);
  } else {
    let pIdx = u32(in.pal.x + 0.5);
    if (pIdx == 0u) {
      // K2 oasis deep emerald-olive to sunlit gold broadleaf forest
      albedo = mix(vec3f(0.08, 0.22, 0.06), vec3f(0.26, 0.30, 0.08), seed);
    } else if (pIdx == 1u) {
      // Canyon gallery woodland: rich olive-bronze & warm golden-amber canopies
      albedo = mix(vec3f(0.14, 0.24, 0.06), vec3f(0.38, 0.24, 0.08), seed);
    } else if (pIdx == 2u) {
      // Equatorial turquoise-lagoon lush emerald palm & coastal pine groves
      albedo = mix(vec3f(0.07, 0.25, 0.09), vec3f(0.19, 0.32, 0.10), seed);
    } else if (pIdx == 3u) {
      // Alpine cordillera deep spruce/pine taiga
      albedo = mix(vec3f(0.04, 0.14, 0.08), vec3f(0.10, 0.21, 0.10), seed);
    } else {
      // Highland acacia & savanna woodland
      albedo = mix(vec3f(0.16, 0.22, 0.08), vec3f(0.32, 0.27, 0.11), seed);
    }
    // Deepen interior canopy shadows, brighten sunlit outer crown
    albedo *= mix(0.45, 1.15, in.matShade.y);
  }

  let nl = max(dot(N, L), 0.0);
  // Warm K2 foliage subsurface backlit translucency when looking toward the star through leaves
  let backLit = select(0.0, pow(max(dot(-V, L), 0.0), 2.5) * 0.55 * shade, isLeaf);
  let sunC = u.sunE.rgb;
  let skyAmb = vec3f(0.22, 0.42, 0.76) * 0.20 * shade;
  let bounceAmb = vec3f(0.50, 0.32, 0.15) * 0.12 * (1.0 - 0.5 * shade);
  var col = sunC * (albedo * (nl * 1.05 + backLit * vec3f(1.20, 0.98, 0.42) + skyAmb + bounceAmb));
  // Smooth aerial perspective distance fade into golden desert haze
  let fade = smoothstep(u.view.w * 0.96, u.view.w * 0.70, dist);
  return vec4f(col * u.img.w * fade, fade);
}

// ---- Far-distance forest canopy impostors (460 m -> 3 600 m): 3-card crossed canopy + organic multi-lobe cutout ----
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
};

@vertex
fn vsFar(v: FarVIn) -> FarVOut {
  var o: FarVOut;
  let H = v.inst0.w;
  let R = v.inst1.x;
  let cy = cos(v.inst1.y);
  let sy = sin(v.inst1.y);
  let lx = (v.pos.x * cy - v.pos.z * sy) * R;
  let lz = (v.pos.x * sy + v.pos.z * cy) * R;
  let ly = v.pos.y * H;
  let localP = vec3f(v.inst0.x + lx, v.inst0.y + ly, v.inst0.z + lz);
  let q = toCam(localP, 1.0);
  o.camP = q;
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
  // Organic multi-lobe billowy crown silhouette + short trunk stem
  let c = vec2f(in.uv.x * 2.0 - 1.0, (in.uv.y - 0.56) * 2.25);
  let seed = in.pal.y;
  let ang = atan2(c.y, c.x);
  let lobe = 0.84 + 0.16 * sin(ang * 5.0 + seed * 12.56) + 0.08 * cos(ang * 9.0 - seed * 6.28);
  let inCrown = dot(c, c) < lobe * lobe && in.uv.y > 0.18;
  let inTrunk = !inCrown && abs(in.uv.x - 0.5) < 0.065 && in.uv.y <= 0.34;
  if (!inCrown && !inTrunk) { discard; }

  // Exact terrain occlusion via sceneDepth
  let iw = u32(u.img.x);
  let ih = u32(u.img.y);
  let k = max(u.lo.w, 1.0);
  let ip = vec2u(in.pos.xy / k);
  let idx = min(ip.y, ih - 1u) * iw + min(ip.x, iw - 1u);
  let sd = sceneDepth[idx] * u.img.z;
  if (sd > 0.0 && sd < dist * 0.996) { discard; }

  // Spherical dome shading across the crown silhouette
  let domeY = clamp(in.uv.y * 1.15 - 0.12, 0.0, 1.0);
  let shade = mix(0.42, 1.12, domeY);
  let L = normalize(u.sun.xyz);
  let N = normalize(vec3f(c.x * 0.55, 0.45 + 0.55 * domeY, 0.65));
  let nl = max(dot(N, L), 0.15);

  var albedo: vec3f;
  if (inTrunk) {
    albedo = vec3f(0.16, 0.11, 0.08) * 0.7;
  } else {
    let pIdx = u32(in.pal.x + 0.5);
    if (pIdx == 0u) {
      albedo = mix(vec3f(0.08, 0.22, 0.06), vec3f(0.26, 0.30, 0.08), seed);
    } else if (pIdx == 1u) {
      albedo = mix(vec3f(0.14, 0.24, 0.06), vec3f(0.38, 0.24, 0.08), seed);
    } else if (pIdx == 2u) {
      albedo = mix(vec3f(0.07, 0.25, 0.09), vec3f(0.19, 0.32, 0.10), seed);
    } else if (pIdx == 3u) {
      albedo = mix(vec3f(0.04, 0.14, 0.08), vec3f(0.10, 0.21, 0.10), seed);
    } else {
      albedo = mix(vec3f(0.16, 0.22, 0.08), vec3f(0.32, 0.27, 0.11), seed);
    }
    albedo *= shade;
  }
  let sunC = u.sunE.rgb;
  let skyAmb = vec3f(0.22, 0.42, 0.76) * 0.20 * shade;
  let bounceAmb = vec3f(0.50, 0.32, 0.15) * 0.12 * (1.0 - 0.5 * shade);
  var col = sunC * (albedo * (nl * 1.0 + skyAmb + bounceAmb));
  // Aerial perspective blend into Edmunds' horizon atmospheric haze for 4-18 km mountain forests
  let hazeF = 1.0 - exp(-dist / 18000.0);
  let hazeCol = sunC * vec3f(0.32, 0.30, 0.28) * 0.35;
  col = mix(col, hazeCol, hazeF * 0.55);
  // Seamless crossfade in from 420 -> 560 m (hand-over from 3D trees) and out into horizon 14 -> 21 km
  let fadeIn = smoothstep(420.0, 560.0, dist);
  let fadeOut = smoothstep(u.view.w * 0.96, u.view.w * 0.65, dist);
  let fade = fadeIn * fadeOut;
  return vec4f(col * u.img.w * fade, fade);
}

// ---- Ground-projected dappled tree canopy shadows (stretched away from K2 star, dramatic at golden hour!) ----
struct ShVIn {
  @location(0) corner: vec2f,  // unit quad [-1, 1]^2
  @location(1) inst0: vec4f,   // footPos (local East, Up, South [m]), height [m]
  @location(2) inst1: vec4f,   // sx, yaw, pal, seed
};

struct ShVOut {
  @builtin(position) pos: vec4f,
  @location(0) camP: vec3f,
  @location(1) uv: vec2f,
  @location(2) @interpolate(flat) seed: f32,
};

@vertex
fn vsShadow(v: ShVIn) -> ShVOut {
  var o: ShVOut;
  let H = v.inst0.w;
  // Convert camera-space sun direction back to local [East, Up, South] using rows 0..2 transpose
  let sunCam = normalize(u.sun.xyz);
  let sunLoc = normalize(vec3f(
    u.row0.x * sunCam.x + u.row1.x * sunCam.y + u.row2.x * sunCam.z,
    u.row0.y * sunCam.x + u.row1.y * sunCam.y + u.row2.y * sunCam.z,
    u.row0.z * sunCam.x + u.row1.z * sunCam.y + u.row2.z * sunCam.z,
  ));
  let sunEl = max(sunLoc.y, 0.14);
  let horiz = vec2f(sunLoc.x, sunLoc.z);
  let hl = max(length(horiz), 1e-4);
  let sDir = -horiz / hl; // direction shadow stretches along ground [East, South]
  let sPerp = vec2f(-sDir.y, sDir.x);
  // Shadow length grows dramatically at low sun (golden hour!), capped at 2.8*H
  let crownR = clamp(H * 0.40, 2.5, 11.5);
  let shLen = min(H * 0.62 / sunEl, H * 2.8);
  let along = (v.corner.x * 0.5 + 0.5) * (shLen + crownR) - crownR * 0.35;
  let across = v.corner.y * crownR * 1.12;
  let px = v.inst0.x + sDir.x * along + sPerp.x * across;
  let pz = v.inst0.z + sDir.y * along + sPerp.y * across;
  // Lift slightly (+0.45 m) above local foot so shadow hugs undulating ground cleanly
  let py = v.inst0.y + 0.45;
  let q = toCam(vec3f(px, py, pz), 1.0);
  o.camP = q;
  o.uv = v.corner;
  o.seed = v.inst1.w;
  let ndc = vec2f(q.x / (q.z * u.view.x), q.y / (q.z * u.view.y));
  let z = clamp((q.z - u.view.z) / (u.view.w - u.view.z), 0.0, 1.0);
  o.pos = vec4f(ndc * q.z, z * q.z, q.z);
  return o;
}

@fragment
fn fsShadow(in: ShVOut) -> @location(0) vec4f {
  let dist = length(in.camP);
  if (dist > u.view.w * 0.92) { discard; }
  // Soft organic dappled elliptical canopy shadow
  let r2 = dot(in.uv, in.uv);
  if (r2 >= 1.0) { discard; }
  let iw = u32(u.img.x);
  let ih = u32(u.img.y);
  let k = max(u.lo.w, 1.0);
  let ip = vec2u(in.pos.xy / k);
  let idx = min(ip.y, ih - 1u) * iw + min(ip.x, iw - 1u);
  let sd = sceneDepth[idx] * u.img.z;
  // Project cleanly only onto terrain within ±4.5 m of the shadow plane (prevents floating over cliffs/water)
  if (sd <= 0.0 || abs(sd - dist) > 4.5 + dist * 0.04) { discard; }
  let ang = atan2(in.uv.y, in.uv.x);
  let dapple = 0.85 + 0.15 * sin(ang * 5.0 + in.seed * 12.56);
  let soft = smoothstep(1.0, 0.22, sqrt(r2) / dapple);
  let fade = smoothstep(u.view.w * 0.90, u.view.w * 0.55, dist);
  // Multiplicative darkening via premultiplied alpha (rgb=0, alpha=shadowStrength -> dst * (1 - alpha))
  let alpha = clamp(soft * 0.54 * fade, 0.0, 0.58);
  return vec4f(0.0, 0.0, 0.0, alpha);
}
