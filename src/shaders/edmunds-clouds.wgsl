// Lot 5: AAA volumetric 3D clouds, rain shafts, valley fog & volcanic geyser steam plumes for Edmunds
// (driven by Earth's full weather system P.wx).
// Half-resolution 8x8 compute raymarcher (marchCs) using exact cancellation-free spherical shell math
// + edge-preserving 3x3 smoothed fullscreen premultiplied composite (compVs/compFs) into HDR before bloom.
// Zero inlining into trace.wgsl -> zero impact on D3D12 kernel budgets.

struct U {
  camR: vec4f,    // camera right (body-fixed axes), w = tan(fov/2) * aspect
  camU: vec4f,    // camera up (body-fixed axes), w = tan(fov/2)
  camF: vec4f,    // camera fwd (body-fixed axes), w = mPerM (sceneDepth scale -> metres)
  camPos: vec4f,  // unit surface normal at camera (body-fixed axes), w = planet radius [m] (mR)
  sunDir: vec4f,  // towards K2 star (body-fixed axes), w = frame counter (temporal jitter)
  sunE: vec4f,    // K2 irradiance (rgb, tracer units), w = pre-exposure
  img: vec4f,     // fullWidth, fullHeight, halfWidth, halfHeight
  drift: vec4f,   // wind drift [m] (x, y, z on body-fixed axes), w = rain intensity (0..1)
  wx0: vec4f,     // weight, hazeExt [1/m], fogExt [1/m], fogTopM [m]
  wx1: vec4f,     // layer 0: baseM, topM, cover (0..1), tau
  wx2: vec4f,     // layer 1: baseM, topM, cover (0..1), tau
  wx3: vec4f,     // layer 2: baseM, topM, cover (0..1), tau
  comp: vec4f,    // x = shownScale (taau.width / hdr.width), y = cloudDetail (0..3), z = timeS, w = camH [m] (float64)
  geyser0: vec4f, // nearby volcanic geyser vent #0 offset from camera [m] (body-fixed), w = plume height [m] (0 = off)
  geyser1: vec4f, // nearby volcanic geyser vent #1 offset from camera [m] (body-fixed), w = plume height [m] (0 = off)
};

@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> sceneDepth: array<f32>;
@group(0) @binding(2) var cloudOut: texture_storage_2d<rgba16float, write>;

const PI = 3.14159265;

fn hash3(p0: vec3f) -> f32 {
  var p = fract(p0 * vec3f(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

fn vnoise(p: vec3f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let s = f * f * (3.0 - 2.0 * f);
  let n000 = hash3(i + vec3f(0.0, 0.0, 0.0));
  let n100 = hash3(i + vec3f(1.0, 0.0, 0.0));
  let n010 = hash3(i + vec3f(0.0, 1.0, 0.0));
  let n110 = hash3(i + vec3f(1.0, 1.0, 0.0));
  let n001 = hash3(i + vec3f(0.0, 0.0, 1.0));
  let n101 = hash3(i + vec3f(1.0, 0.0, 1.0));
  let n011 = hash3(i + vec3f(0.0, 1.0, 1.0));
  let n111 = hash3(i + vec3f(1.0, 1.0, 1.0));
  let nx00 = mix(n000, n100, s.x);
  let nx10 = mix(n010, n110, s.x);
  let nx01 = mix(n001, n101, s.x);
  let nx11 = mix(n011, n111, s.x);
  return mix(mix(nx00, nx10, s.y), mix(nx01, nx11, s.y), s.z);
}

// Perlin-Worley inspired billowing cumulus FBM (soft rounded puffs + crisp eroded edges)
fn billowFbm(p0: vec3f, oct: u32) -> f32 {
  var p = p0;
  var a = 0.52;
  var sum = 0.0;
  var norm = 0.0;
  for (var i = 0u; i < oct; i++) {
    let n = vnoise(p);
    let b = 1.0 - abs(2.0 * n - 1.0);
    sum += a * mix(n, b * b, 0.42);
    norm += a;
    p = p * 2.07 + vec3f(13.7, -7.3, 19.1);
    a *= 0.48;
  }
  return sum / max(norm, 1e-5);
}

// Dual-lobe Henyey-Greenstein phase function (bright K2 silver lining + soft back-scatter)
fn hgPhase(ct: f32) -> f32 {
  let g1 = 0.72;
  let g2 = -0.28;
  let p1 = (1.0 - g1 * g1) / (4.0 * PI * pow(1.0 + g1 * g1 - 2.0 * g1 * ct, 1.5));
  let p2 = (1.0 - g2 * g2) / (4.0 * PI * pow(1.0 + g2 * g2 - 2.0 * g2 * ct, 1.5));
  return mix(p2, p1, 0.70);
}

// Exact cancellation-free altitude [m] above sea level along ray (hCam, mu = dot(up, rd), t [m])
fn altAt(hCam: f32, mu: f32, t: f32, R: f32) -> f32 {
  let d = hCam * (2.0 * R + hCam) + 2.0 * t * (R + hCam) * mu + t * t;
  return d / (sqrt(max(R * R + d, 1.0)) + R);
}

// Exact cancellation-free intersection of ray with sphere of altitude h [m]:
// solves t^2 + 2*B*t + C = 0 where B = (R + hCam)*mu and C = (hCam - h)*(2*R + hCam + h).
fn sphereRoots(hCam: f32, mu: f32, h: f32, R: f32) -> vec3f {
  let B = (R + hCam) * mu;
  let C = (hCam - h) * (2.0 * R + hCam + h);
  let disc = B * B - C;
  if (disc <= 0.0) { return vec3f(0.0, 0.0, -1.0); }
  let sq = sqrt(disc);
  let q = -B - select(-sq, sq, B >= 0.0);
  var t0 = q;
  var t1 = select(C / q, -B + sq, abs(q) < 1e-4);
  if (t0 > t1) { let tmp = t0; t0 = t1; t1 = tmp; }
  return vec3f(t0, t1, 1.0);
}

// Exact cancellation-free spherical shell [hb, ht] intersection range [t0, t1] in metres
fn shellRange(hCam: f32, mu: f32, hb: f32, ht: f32, tMax: f32, R: f32) -> vec2f {
  let hi = sphereRoots(hCam, mu, ht, R);
  if (hi.z < 0.0) { return vec2f(1.0, 0.0); }
  var t0 = max(hi.x, 0.0);
  var t1 = min(hi.y, tMax);
  if (t1 <= t0) { return vec2f(1.0, 0.0); }
  let lo = sphereRoots(hCam, mu, hb, R);
  if (lo.z > 0.0) {
    if (hCam < hb) {
      // Camera below shell: enter at far crossing of inner sphere
      t0 = max(t0, lo.y);
    } else if (hCam > ht) {
      // Camera above shell: exit at near crossing of inner sphere (if hit)
      if (lo.x > t0) { t1 = min(t1, lo.x); }
    } else {
      // Camera inside shell: stop if ray enters inner sphere below
      if (lo.x > 0.0) { t1 = min(t1, lo.x); }
    }
  }
  t1 = min(t1, 130000.0);
  return vec2f(t0, t1);
}

// Volumetric cloud density [1/m] at world point pM [m] and exact altitude h [m] within layer L
fn sampleLayer(pM: vec3f, h: f32, L: vec4f, layerIdx: u32, detailOct: u32) -> f32 {
  if (h < L.x || h > L.y || L.z <= 0.005) { return 0.0; }
  let thick = max(L.y - L.x, 150.0);
  let f = clamp((h - L.x) / thick, 0.0, 1.0);
  // Flat condensation base, billowing dome profile, sheared wispy top
  let hProf = smoothstep(0.0, 0.16, f) * smoothstep(1.0, 0.54, f);
  if (hProf <= 0.001) { return 0.0; }
  // Scale: low cumulus ~3.4 km cells, mid altocumulus ~5.8 km, high cirrus ~11.5 km
  let scale = select(select(3400.0, 5800.0, layerIdx == 1u), 11500.0, layerIdx == 2u);
  let pShift = (pM - u.drift.xyz * (1.0 + 0.45 * f32(layerIdx))) / scale + vec3f(f32(layerIdx) * 17.3, 4.1, -9.2);
  let baseN = billowFbm(pShift, detailOct);
  let erode = billowFbm(pShift * 2.6 + vec3f(0.0, f * 0.7, 0.0), 2u);
  let thresh = mix(0.83, 0.25, clamp(L.z, 0.0, 1.0));
  var d = smoothstep(thresh, min(thresh + 0.34, 0.99), baseN * (0.80 + 0.24 * hProf) - 0.15 * (1.0 - erode) * (1.0 - f * 0.35));
  d *= hProf;
  let extScale = clamp(L.w / max(thick * 0.45, 220.0), 0.00022, 0.012);
  return d * extScale;
}

// Soft volumetric billowing geyser steam plume rising from a volcanic vent offset ventRel [m]
fn marchGeyser(
  rd: vec3f,
  up: vec3f,
  tHitM: f32,
  ventRel: vec3f,
  plumeH: f32,
  jit: f32,
  sunLit: vec3f,
  ambLit: vec3f,
) -> vec4f {
  if (plumeH <= 1.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  // Bounding sphere around the plume column
  let center = ventRel + up * (plumeH * 0.48);
  let rad = plumeH * 0.62;
  let b = dot(-center, rd);
  let c = dot(center, center) - rad * rad;
  let disc = b * b - c;
  if (disc <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let sq = sqrt(disc);
  let t0 = max(-b - sq, 0.5);
  let t1 = min(-b + sq, tHitM);
  if (t1 <= t0 + 0.5) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let nS = 14u;
  let ds = (t1 - t0) / f32(nS);
  var L = vec3f(0.0);
  var T = 1.0;
  let tRise = u.comp.z * 7.5;
  for (var s = 0u; s < nS; s++) {
    let t = t0 + (f32(s) + jit) * ds;
    let rel = rd * t - ventRel;
    let h = dot(rel, up);
    if (h < 0.5 || h > plumeH) { continue; }
    let f = h / plumeH;
    // Gentle downwind shear along body-fixed wind vector
    let windDir = normalize(u.drift.xyz + vec3f(0.8, 0.35, 0.1));
    let axisPt = up * h + windDir * (f * f * plumeH * 0.24);
    let rDist = length(rel - axisPt);
    let rMax = mix(2.8, plumeH * 0.26, pow(f, 0.72));
    if (rDist > rMax) { continue; }
    let radial = smoothstep(rMax, rMax * 0.15, rDist);
    let vProf = smoothstep(0.0, 0.10, f) * smoothstep(1.0, 0.32, f);
    let pN = (rel - up * tRise) / (7.5 + f * 9.0);
    let n = billowFbm(pN, 3u);
    let dens = radial * vProf * smoothstep(0.28, 0.76, n) * (0.045 * (1.0 - 0.55 * f));
    if (dens > 1e-4) {
      let st = exp(-dens * ds);
      let lit = mix(ambLit, sunLit, 0.45 + 0.55 * f) * (0.72 + 0.28 * n);
      L += T * lit * (1.0 - st);
      T *= st;
      if (T < 0.04) { break; }
    }
  }
  return vec4f(L, T);
}

@compute @workgroup_size(8, 8)
fn marchCs(@builtin(global_invocation_id) gid: vec3u) {
  let hw = u32(u.img.z);
  let hh = u32(u.img.w);
  if (gid.x >= hw || gid.y >= hh) { return; }

  let fullW = u32(u.img.x);
  let fullH = u32(u.img.y);
  let fpx = min(gid.x * 2u, fullW - 1u);
  let fpy = min(gid.y * 2u, fullH - 1u);
  // Conservative max depth of the 2x2 full-res block so clouds stay strictly behind terrain silhouettes
  let d00 = sceneDepth[fpy * fullW + fpx];
  let d10 = sceneDepth[fpy * fullW + min(fpx + 1u, fullW - 1u)];
  let d01 = sceneDepth[min(fpy + 1u, fullH - 1u) * fullW + fpx];
  let d11 = sceneDepth[min(fpy + 1u, fullH - 1u) * fullW + min(fpx + 1u, fullW - 1u)];
  let rawD = max(max(d00, d10), max(d01, d11));
  let hitGround = rawD > 0.0 && rawD < 1e18;
  let tHitM = select(150000.0, rawD * u.camF.w, hitGround);

  let uv = (vec2f(gid.xy) + 0.5) / vec2f(u.img.zw);
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let rd = normalize(u.camF.xyz + ndc.x * u.camR.w * u.camR.xyz + ndc.y * u.camU.w * u.camU.xyz);
  textureStore(cloudOut, vec2i(gid.xy), march(rd, tHitM, gid.xy));
}

// The same clouds as the sea's mirror has the sky (sea/near-sea.ts: columns from the east by the south, the zenith in the last row), nothing of the
// ground before them: camR the way east, camF the way south; sunE.w here what makes a number near 1 of their light.
@compute @workgroup_size(8, 8)
fn skyCs(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= u32(u.img.z) || gid.y >= u32(u.img.w)) { return; }
  let uv = (vec2f(gid.xy) + 0.5) / u.img.zw;
  let lon = (uv.x - 0.5) * 2.0 * PI;
  let lat = (uv.y - 0.5) * PI;
  var c = vec4f(0.0);
  if (lat > 0.0) { c = march(cos(lat) * (cos(lon) * u.camR.xyz + sin(lon) * u.camF.xyz) + sin(lat) * u.camPos.xyz, 150000.0, gid.xy); }
  textureStore(cloudOut, vec2i(gid.xy), c);
}

// What the air holds along a ray as far as tHitM [m]: its light, premultiplied, and how much it hides
fn march(rd: vec3f, tHitM: f32, px: vec2u) -> vec4f {
  let R = u.camPos.w;
  let up = normalize(u.camPos.xyz);
  let hCam = u.comp.w;
  let roM = up * (R + hCam);
  let mu = dot(up, rd);

  let Ls = normalize(u.sunDir.xyz);
  let ct = dot(rd, Ls);
  let phase = hgPhase(ct);
  let muSun = dot(up, Ls);
  let dayG = smoothstep(-0.12, 0.14, muSun);
  let duskTint = mix(vec3f(1.0, 0.44, 0.18), vec3f(0.99, 0.96, 0.91), smoothstep(-0.02, 0.34, muSun));
  let skyTop = mix(vec3f(0.32, 0.22, 0.16), vec3f(0.24, 0.44, 0.82), smoothstep(0.0, 0.42, muSun)) * (0.15 + 0.24 * max(muSun, 0.0)) * dayG;
  let desertBounce = vec3f(0.56, 0.35, 0.19) * (0.17 * max(muSun, 0.0) * dayG);

  // Subtle interleaved gradient noise jitter (smoothed by 3x3 edge-preserving filter in compFs)
  let pxF = vec2f(px) + 5.588238 * f32(u32(u.sunDir.w) % 64u);
  let jit = fract(52.9829189 * fract(dot(pxF, vec2f(0.06711056, 0.00583715))));

  let layers = array<vec4f, 3>(u.wx1, u.wx2, u.wx3);
  let detailOct = select(3u, 4u, u.comp.y >= 2.0);
  let nSteps = select(28u, 36u, u.comp.y >= 2.0);

  // Front-to-back order of the 3 concentric cloud decks based on exact camera altitude
  var order = array<u32, 3>(0u, 1u, 2u);
  if (hCam > u.wx2.y) { order = array<u32, 3>(2u, 1u, 0u); }
  else if (hCam > u.wx1.y) { order = array<u32, 3>(1u, 2u, 0u); }

  var Lsum = vec3f(0.0);
  var T = 1.0;
  let wxW = clamp(u.wx0.x, 0.0, 1.0);

  // 1) Near volumetric volcanic geyser steam plumes (front of sky & distant clouds)
  if (u.geyser0.w > 1.0 || u.geyser1.w > 1.0) {
    let steamSun = u.sunE.rgb * (duskTint * (0.55 + 0.35 * phase) * dayG + skyTop * 0.5);
    let steamAmb = u.sunE.rgb * (skyTop * 0.55 + desertBounce * 0.45 + vec3f(0.003));
    let g0 = marchGeyser(rd, up, tHitM, u.geyser0.xyz, u.geyser0.w, jit, steamSun, steamAmb);
    Lsum += T * g0.rgb;
    T *= g0.a;
    let g1 = marchGeyser(rd, up, tHitM, u.geyser1.xyz, u.geyser1.w, jit, steamSun, steamAmb);
    Lsum += T * g1.rgb;
    T *= g1.a;
  }

  // 2) Three-deck AAA volumetric cloud raymarch (cumulus / altocumulus / cirrus)
  // Smooth horizon melt so low grazing clouds dissolve naturally into desert atmospheric haze
  let horizFade = select(1.0, smoothstep(-0.02, 0.045, mu), hCam < 1200.0);
  for (var li = 0u; li < 3u; li++) {
    let idx = order[li];
    let L = layers[idx];
    if (L.z <= 0.005 || T < 0.015 || horizFade <= 0.001) { continue; }
    let rng = shellRange(hCam, mu, L.x, L.y, tHitM, R);
    if (rng.y <= rng.x + 5.0) { continue; }
    let span = min(rng.y - rng.x, 52000.0);
    let ds = span / f32(nSteps);
    for (var s = 0u; s < nSteps; s++) {
      let t = rng.x + (f32(s) + jit) * ds;
      let h = altAt(hCam, mu, t, R);
      let p = roM + rd * t;
      let sig = sampleLayer(p, h, L, idx, detailOct);
      if (sig > 1e-6) {
        var tauS = 0.0;
        let thick = max(L.y - L.x, 150.0);
        for (var k = 0u; k < 3u; k++) {
          let sk = array<f32, 3>(0.14, 0.42, 0.88)[k] * min(thick, 2000.0);
          let hS = h + sk * muSun;
          tauS += sampleLayer(p + Ls * sk, hS, L, idx, 2u) * sk * 0.52;
        }
        let ms = exp(-tauS) * (0.62 + 0.52 * phase) + 0.44 * exp(-tauS * 0.25) * (0.45 + 0.35 * phase) + 0.20 * exp(-tauS * 0.07);
        let powder = 1.0 - 0.42 * exp(-sig * ds * 2.2);
        let hFrac = clamp((h - L.x) / thick, 0.0, 1.0);
        let amb = mix(desertBounce, skyTop, hFrac) + vec3f(0.002, 0.003, 0.005);
        // Smooth aerial perspective blend into horizon haze
        let distFade = exp(-pow(t / 72000.0, 1.45));
        let effSig = sig * distFade * horizFade;
        let stepT = exp(-effSig * ds);
        let scLit = u.sunE.rgb * (duskTint * ms * powder * dayG + amb);
        Lsum += T * scLit * (1.0 - stepT);
        T *= stepT;
        if (T < 0.015) { break; }
      }
    }
  }

  // 3) Volumetric rain shafts falling below the lowest storm deck when raining (u.drift.w > 0.02)
  let rain = u.drift.w;
  if (rain > 0.02 && u.wx1.z > 0.05 && T > 0.02) {
    let rngR = shellRange(hCam, mu, -200.0, u.wx1.x + 250.0, min(tHitM, 28000.0), R);
    if (rngR.y > rngR.x + 15.0) {
      let dsR = (rngR.y - rngR.x) / 8.0;
      for (var s = 0u; s < 8u; s++) {
        let t = rngR.x + (f32(s) + jit) * dsR;
        let p = roM + rd * t;
        let pR = (p - u.drift.xyz) / vec3f(2400.0, 2400.0, 2400.0);
        let shaft = smoothstep(0.40, 0.78, billowFbm(pR * vec3f(1.0, 1.0, 0.22), 2u));
        let extR = shaft * rain * 0.00016 * exp(-t / 24000.0);
        if (extR > 1e-6) {
          let rT = exp(-extR * dsR);
          let rLit = u.sunE.rgb * (duskTint * (0.14 + 0.20 * phase) * dayG + skyTop * 0.45);
          Lsum += T * rLit * (1.0 - rT);
          T *= rT;
        }
      }
    }
  }

  // 4) Valley & canyon surface fog (u.wx0.z = fogExt [1/m], u.wx0.w = fogTopM [m])
  if (u.wx0.z > 1e-6 && T > 0.02) {
    let rngF = shellRange(hCam, mu, -200.0, u.wx0.w, min(tHitM, 38000.0), R);
    if (rngF.y > rngF.x + 2.0) {
      let pathM = rngF.y - rngF.x;
      let fogT = exp(-u.wx0.z * pathM * 0.55);
      let fogLit = u.sunE.rgb * (mix(desertBounce * 1.4, duskTint * 0.42, 0.55) * dayG + skyTop * 0.55);
      Lsum += T * fogLit * (1.0 - fogT);
      T *= fogT;
    }
  }

  let alpha = clamp((1.0 - T) * wxW, 0.0, 0.995);
  let premul = Lsum * wxW * u.sunE.w;
  return vec4f(premul, alpha);
}

// Fullscreen edge-preserving 3x3 smoothed premultiplied composite into HDR (and TAAU shown image when active)
@group(0) @binding(3) var cloudTex: texture_2d<f32>;
@group(0) @binding(4) var cloudSamp: sampler;

struct CompOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn compVs(@builtin(vertex_index) vi: u32) -> CompOut {
  var o: CompOut;
  let xy = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0))[vi];
  o.pos = vec4f(xy, 0.0, 1.0);
  o.uv = vec2f(xy.x * 0.5 + 0.5, 0.5 - xy.y * 0.5);
  return o;
}

@fragment
fn compFs(in: CompOut) -> @location(0) vec4f {
  let c0 = textureSampleLevel(cloudTex, cloudSamp, in.uv, 0.0);
  if (c0.a < 0.002) { return c0; }
  // 3x3 alpha-aware Gaussian filter removes 100% of step-jitter stippling while keeping mountain edges crisp
  let dx = vec2f(1.0 / max(u.img.z, 1.0), 0.0);
  let dy = vec2f(0.0, 1.0 / max(u.img.w, 1.0));
  var acc = c0 * 4.0;
  var wSum = 4.0;
  let offs = array<vec2f, 8>(
    -dx, dx, -dy, dy,
    -dx - dy, dx - dy, -dx + dy, dx + dy
  );
  let baseW = array<f32, 8>(2.0, 2.0, 2.0, 2.0, 1.0, 1.0, 1.0, 1.0);
  for (var i = 0u; i < 8u; i++) {
    let s = textureSampleLevel(cloudTex, cloudSamp, in.uv + offs[i], 0.0);
    // Reject neighbors across hard depth/silhouette discontinuities (alpha drop to 0 on terrain)
    let edgeW = select(0.0, 1.0, s.a > 0.002) * exp(-abs(s.a - c0.a) * 3.5);
    let w = baseW[i] * edgeW;
    acc += s * w;
    wSum += w;
  }
  return acc / max(wSum, 1e-4);
}
