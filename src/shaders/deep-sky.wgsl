// Unified N-layer deep-sky survey & FITS/Astro-TIFF compositing pass (src/telescope/deep-sky-pass.ts).
// Each visible layer in the observatory stack is drawn bottom-to-top inside one render pass
// using a 256-byte aligned uniform slice (up to 16 simultaneous layers, zero binding explosion).
// Features per layer:
// - Exact CPU-precomputed float64 2x2 affine TAN WCS reprojection (arbitrary CD/PC/CROTA2/CRPIX)
// - Optional wide fallback cutout (for live CDS HiPS2FITS layers)
// - Real-time GPU astrophotographic stretch (linear / asinh / log / sqrt + black/white points + gamma + invert)
// - Brightness, contrast, saturation, intensity/gain
// - 8 analytical scientific colormaps (Inferno, Magma, Viridis, Plasma, Cyan-Hot, Fire, Cool, Grayscale)
// - Arbitrary custom RGB colorization tint + strength (H-alpha, OIII, SII, RGB, custom hex color)
// - Sky occlusion mask (behind terrain, buildings, Moon, planets, spacecraft) & A/B split curtain.

struct DeepSkyLayerU {
  out: vec4f,      // output width, height [px], maskOn (1), hdrActive (1)
  view: vec4f,     // image rect in output: uv_out = uv * xy + zw
  img: vec4f,      // traced image width, height [px], hasSceneDepth (1), premultiplyOut (1)
  ship: vec4f,     // ship box in traced image [px]: x, y, w, h (w=0: none)
  // Primary cutout exact 2x2 affine TAN WCS:
  //   v = pColF.xyz + ndc.x * pColR.xyz + ndc.y * pColU.xyz
  //   u = pColF.w + v.x / v.z,  vv = pColR.w + v.y / v.z
  pColF: vec4f,
  pColR: vec4f,
  pColU: vec4f,    // .w = invert (1)
  pInfo: vec4f,    // width, height, valid (1), gamma
  // Optional wide fallback cutout (live CDS survey layers; valid=0 for FITS/Astro-TIFF layers)
  fColF: vec4f,
  fColR: vec4f,
  fColU: vec4f,
  fInfo: vec4f,    // width, height, valid (1), colormapId (0..8)
  // Grading & blend
  grade: vec4f,    // opacity (0..1), intensity (0.1..4), brightness (0.2..2.5), contrast (0.2..2.5)
  grade2: vec4f,   // saturation (0..2), splitX (-1=off, 0..1), splitSide (0=left, 1=right), sdrWhite
  // Astrophotographic stretch
  stretch: vec4f,  // blackPoint (0..0.95), whitePoint (0.05..2.0), curve (0=linear, 1=asinh, 2=log, 3=sqrt), softenA (1..100)
  // Custom RGB false-color tint
  colorize: vec4f, // tintR, tintG, tintB, tintStrength (0..1)
};

@group(0) @binding(0) var<uniform> U: DeepSkyLayerU;
@group(0) @binding(1) var<storage, read> moments: array<vec2f>;
@group(0) @binding(2) var<storage, read> sceneDepth: array<f32>;
@group(0) @binding(3) var ship: texture_2d<f32>;
@group(0) @binding(4) var shipScene: texture_2d<f32>;
@group(0) @binding(5) var primaryTex: texture_2d<f32>;
@group(0) @binding(6) var fallbackTex: texture_2d<f32>;
@group(0) @binding(7) var skySamp: sampler;

struct FullOut {
  @builtin(position) pos: vec4f,
};

@vertex
fn vsDeepSky(@builtin(vertex_index) vi: u32) -> FullOut {
  let p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0))[vi];
  var o: FullOut;
  o.pos = vec4f(p, 0.0, 1.0);
  return o;
}

fn srgbToLinear(c: vec3f) -> vec3f {
  let lo = c / 12.92;
  let hi = pow((c + 0.055) / 1.055, vec3f(2.4));
  return select(hi, lo, c <= vec3f(0.04045));
}

fn asinhSafe(x: vec3f) -> vec3f {
  return log(x + sqrt(x * x + vec3f(1.0)));
}

fn sampleCutout(
  tex: texture_2d<f32>,
  colF: vec4f,
  colR: vec4f,
  colU: vec4f,
  info: vec4f,
  ndc: vec2f,
) -> vec4f {
  if (info.z < 0.5) {
    return vec4f(0.0);
  }
  let v = colF.xyz + ndc.x * colR.xyz + ndc.y * colU.xyz;
  if (v.z <= 1e-6) {
    return vec4f(0.0);
  }
  let u = colF.w + v.x / v.z;
  let vv = colR.w + v.y / v.z;
  let bx = min(u * info.x, (1.0 - u) * info.x);
  let by = min(vv * info.y, (1.0 - vv) * info.y);
  let edge = clamp(min(bx, by) * 0.5, 0.0, 1.0);
  if (edge <= 0.0) {
    return vec4f(0.0);
  }
  let texel = textureSampleLevel(tex, skySamp, vec2f(u, vv), 0.0);
  return vec4f(texel.rgb, edge * texel.a);
}

fn ramp5(t: f32, c0: vec3f, c1: vec3f, c2: vec3f, c3: vec3f, c4: vec3f) -> vec3f {
  let s = clamp(t, 0.0, 1.0) * 4.0;
  if (s < 1.0) {
    return mix(c0, c1, s);
  }
  if (s < 2.0) {
    return mix(c1, c2, s - 1.0);
  }
  if (s < 3.0) {
    return mix(c2, c3, s - 2.0);
  }
  return mix(c3, c4, s - 3.0);
}

fn applyColormap(t: f32, id: f32) -> vec3f {
  let k = u32(id + 0.5);
  if (k == 1u) {
    // Inferno
    return ramp5(
      t,
      vec3f(0.001, 0.000, 0.014),
      vec3f(0.258, 0.039, 0.406),
      vec3f(0.578, 0.148, 0.404),
      vec3f(0.937, 0.427, 0.130),
      vec3f(0.988, 0.998, 0.645),
    );
  }
  if (k == 2u) {
    // Magma
    return ramp5(
      t,
      vec3f(0.001, 0.000, 0.014),
      vec3f(0.232, 0.059, 0.437),
      vec3f(0.550, 0.161, 0.506),
      vec3f(0.929, 0.365, 0.365),
      vec3f(0.987, 0.991, 0.749),
    );
  }
  if (k == 3u) {
    // Viridis
    return ramp5(
      t,
      vec3f(0.267, 0.005, 0.329),
      vec3f(0.230, 0.322, 0.546),
      vec3f(0.128, 0.567, 0.551),
      vec3f(0.369, 0.789, 0.383),
      vec3f(0.993, 0.906, 0.144),
    );
  }
  if (k == 4u) {
    // Plasma
    return ramp5(
      t,
      vec3f(0.050, 0.030, 0.528),
      vec3f(0.494, 0.012, 0.658),
      vec3f(0.798, 0.280, 0.470),
      vec3f(0.973, 0.580, 0.254),
      vec3f(0.940, 0.975, 0.131),
    );
  }
  if (k == 5u) {
    // Cyan-Hot (OIII / X-ray aesthetic)
    return ramp5(
      t,
      vec3f(0.000, 0.000, 0.000),
      vec3f(0.020, 0.180, 0.340),
      vec3f(0.060, 0.580, 0.780),
      vec3f(0.420, 0.920, 1.000),
      vec3f(1.000, 1.000, 1.000),
    );
  }
  if (k == 6u) {
    // Fire / Heat (H-alpha / IR aesthetic)
    return ramp5(
      t,
      vec3f(0.000, 0.000, 0.000),
      vec3f(0.420, 0.030, 0.040),
      vec3f(0.880, 0.220, 0.040),
      vec3f(1.000, 0.720, 0.120),
      vec3f(1.000, 0.980, 0.850),
    );
  }
  if (k == 7u) {
    // Cool-Blue
    return ramp5(
      t,
      vec3f(0.000, 0.000, 0.000),
      vec3f(0.040, 0.110, 0.380),
      vec3f(0.140, 0.420, 0.860),
      vec3f(0.550, 0.800, 1.000),
      vec3f(0.960, 0.990, 1.000),
    );
  }
  // 8: Grayscale
  return vec3f(clamp(t, 0.0, 1.0));
}

fn processLayerColor(rawRgb: vec3f) -> vec3f {
  // 1. Black / white level normalization
  let lo = U.stretch.x;
  let hi = max(U.stretch.y, lo + 1e-4);
  var c = clamp((rawRgb - vec3f(lo)) / (hi - lo), vec3f(0.0), vec3f(1.0));

  // 2. Astrophotographic non-linear stretch curve (0=linear, 1=asinh, 2=log, 3=sqrt)
  let curve = U.stretch.z;
  let a = max(U.stretch.w, 1.0);
  if (curve > 2.5) {
    c = sqrt(c);
  } else if (curve > 1.5) {
    c = log(vec3f(1.0) + c * a) / log(1.0 + a);
  } else if (curve > 0.5) {
    c = asinhSafe(c * a) / log(a + sqrt(a * a + 1.0));
  }

  // 3. Gamma correction
  let gamma = max(U.pInfo.w, 0.1);
  if (abs(gamma - 1.0) > 1e-3) {
    c = pow(max(c, vec3f(0.0)), vec3f(1.0 / gamma));
  }

  // 4. Contrast, brightness, intensity/gain, saturation
  let intensity = U.grade.y;
  let bright = U.grade.z;
  let contrast = U.grade.w;
  let sat = U.grade2.x;
  c = (c - vec3f(0.5)) * contrast + vec3f(0.5);
  c = max(c * bright * intensity, vec3f(0.0));
  let luma0 = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  c = mix(vec3f(luma0), c, sat);
  c = clamp(c, vec3f(0.0), vec3f(1.0));

  // 5. Optional invert (inverted B&W sky chart)
  if (U.pColU.w > 0.5) {
    c = vec3f(1.0) - c;
  }

  // 6. Optional scientific colormap
  let cmId = U.fInfo.w;
  if (cmId > 0.5) {
    let lumaCm = dot(c, vec3f(0.2126, 0.7152, 0.0722));
    c = applyColormap(lumaCm, cmId);
  }

  // 7. Optional custom RGB false-color tint
  if (U.colorize.w > 0.001) {
    let lumaT = dot(c, vec3f(0.2126, 0.7152, 0.0722));
    let tinted = vec3f(lumaT) * U.colorize.rgb;
    c = mix(c, tinted, U.colorize.w);
  }

  return clamp(c, vec3f(0.0), vec3f(1.0));
}

@fragment
fn fsDeepSky(i: FullOut) -> @location(0) vec4f {
  let op = U.grade.x;
  if (op <= 0.001) {
    discard;
  }

  let uvOut = i.pos.xy / U.out.xy;
  if (U.grade2.y >= 0.0) {
    let showRight = U.grade2.z > 0.5;
    if (!showRight && uvOut.x > U.grade2.y) {
      discard;
    }
    if (showRight && uvOut.x < U.grade2.y) {
      discard;
    }
  }

  let uv = (uvOut - U.view.zw) / U.view.xy;
  if (any(uv < vec2f(0.0)) || any(uv >= vec2f(1.0))) {
    discard;
  }

  // Occlusion mask: sky only (behind terrain, buildings, Moon, planets, spacecraft)
  var vis = 1.0;
  if (U.out.z > 0.5) {
    let W = u32(U.img.x);
    let H = u32(U.img.y);
    let p = min(vec2u(uv * U.img.xy), vec2u(W - 1u, H - 1u));
    let idx = p.y * W + p.x;
    // Check 2x2 aligned block max in moments to avoid checkerboard/subsampling staleness right after a slew
    let b = min(p & vec2u(0xfffffffeu), vec2u(W - 2u, H - 2u));
    let dm = max(
      max(moments[b.y * W + b.x].y, moments[b.y * W + b.x + 1u].y),
      max(moments[(b.y + 1u) * W + b.x].y, moments[(b.y + 1u) * W + b.x + 1u].y),
    );
    if (dm < 1e8) {
      discard;
    }
    if (U.img.z > 0.5) {
      let sd = sceneDepth[idx];
      if (sd > 0.0 && sd < 1e8) {
        discard;
      }
    }
    let q = vec2f(p) - U.ship.xy;
    if (U.ship.z > 0.0 && all(q >= vec2f(0.0)) && all(q < U.ship.zw)) {
      let sa = clamp(textureLoad(ship, vec2i(p), 0).a + textureLoad(shipScene, vec2i(p), 0).r, 0.0, 1.0);
      vis *= 1.0 - sa;
      if (vis <= 0.001) {
        discard;
      }
    }
  }

  let ndc = vec2f(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y);

  let pri = sampleCutout(primaryTex, U.pColF, U.pColR, U.pColU, U.pInfo, ndc);
  let fb = sampleCutout(fallbackTex, U.fColF, U.fColR, U.fColU, U.fInfo, ndc);

  var rawRgb = vec3f(0.0);
  var cover = 0.0;
  if (pri.a >= 0.999) {
    rawRgb = pri.rgb;
    cover = op;
  } else if (pri.a > 0.0 && fb.a > 0.0) {
    rawRgb = mix(fb.rgb, pri.rgb, pri.a);
    cover = op * max(pri.a, fb.a);
  } else if (pri.a > 0.0) {
    rawRgb = pri.rgb;
    cover = op * pri.a;
  } else if (fb.a > 0.0) {
    rawRgb = fb.rgb;
    cover = op * fb.a;
  }

  if (cover <= 0.001) {
    discard;
  }

  let rgb = processLayerColor(rawRgb);
  let w = cover * vis;
  var outRgb = rgb;
  if (U.out.w > 0.5) {
    outRgb = srgbToLinear(rgb) * U.grade2.w;
  }

  if (U.img.w > 0.5) {
    return vec4f(outRgb * w, w);
  }
  return vec4f(outRgb, w);
}
