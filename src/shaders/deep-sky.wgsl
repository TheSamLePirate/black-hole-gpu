// Deep-sky telescope survey compositing pass (src/telescope/deep-sky-pass.ts).
// Supports TRUE MULTI-LAYER SPECTRAL COMPOSITING in a single GPU pass:
// - Layer 1 (Base): sharp primary cutout + wide fallback cutout (CDS survey or imported FITS/Astro-TIFF)
// - Layer 2 (Spectral Overlay): simultaneous 2nd CDS survey or imported FITS/Astro-TIFF with independent
//   opacity, intensity, blend mode (screen / add / fade), and optional false-color tint (H-alpha, OIII, SII, IR, UV).
// Reprojects every layer per pixel using CPU-precomputed float64-precision TAN WCS matrices.

struct DeepSkyU {
  out: vec4f,      // output width, height [px], mask on (1), hdrActive (1)
  view: vec4f,     // image rect in output: uv_out = uv * xy + zw
  img: vec4f,      // traced image width, height [px], hasSceneDepth (1), hasPrimary (1)
  ship: vec4f,     // ship box in traced image [px]: x, y, w, h (w=0: none)
  // Layer 1 Primary cutout: colF, colR, colU = [dot(., E), dot(., N), dot(., C), 0]
  pColF: vec4f,
  pColR: vec4f,
  pColU: vec4f,
  pInfo: vec4f,    // cdeltRad, width, height, valid (1)
  // Layer 1 Fallback (wide) cutout
  fColF: vec4f,
  fColR: vec4f,
  fColU: vec4f,
  fInfo: vec4f,    // cdeltRad, width, height, valid (1)
  // Layer 1 Visual parameters
  params: vec4f,   // opacity (0..1), blendMode (0=fade, 1=screen), brightness (0.2..2.5), contrast (0.2..2.5)
  params2: vec4f,  // saturation (0..2), splitX (-1=off, 0..1=curtain X), splitSide (0=left survey, 1=right survey), sdrWhite
  // Layer 2 (Simultaneous Spectral Overlay)
  oColF: vec4f,
  oColR: vec4f,
  oColU: vec4f,
  oInfo: vec4f,    // cdeltRad, width, height, valid (1)
  oParams: vec4f,  // opacity (0..1), blendMode (0=fade, 1=screen, 2=add), intensity (0.2..3.0), enabled (1)
  oTint: vec4f,    // r, g, b, tintStrength (0..1)
};

@group(0) @binding(0) var<uniform> U: DeepSkyU;
@group(0) @binding(1) var<storage, read> moments: array<vec2f>;
@group(0) @binding(2) var<storage, read> sceneDepth: array<f32>;
@group(0) @binding(3) var ship: texture_2d<f32>;
@group(0) @binding(4) var shipScene: texture_2d<f32>;
@group(0) @binding(5) var primaryTex: texture_2d<f32>;
@group(0) @binding(6) var fallbackTex: texture_2d<f32>;
@group(0) @binding(7) var skySamp: sampler;
@group(0) @binding(8) var overlayTex: texture_2d<f32>;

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

fn sampleCutout(
  tex: texture_2d<f32>,
  colF: vec4f,
  colR: vec4f,
  colU: vec4f,
  info: vec4f,
  ndc: vec2f,
) -> vec4f {
  if (info.w < 0.5) {
    return vec4f(0.0);
  }
  let v = colF.xyz + ndc.x * colR.xyz + ndc.y * colU.xyz;
  if (v.z <= 1e-6) {
    return vec4f(0.0);
  }
  let xi = v.x / v.z;
  let eta = v.y / v.z;
  let u = 0.5 - (xi / info.x + 0.5) / info.y;
  let vv = 0.5 - (eta / info.x - 0.5) / info.z;
  let bx = min(u * info.y, (1.0 - u) * info.y);
  let by = min(vv * info.z, (1.0 - vv) * info.z);
  let edge = clamp(min(bx, by) * 0.5, 0.0, 1.0);
  if (edge <= 0.0) {
    return vec4f(0.0);
  }
  let texel = textureSampleLevel(tex, skySamp, vec2f(u, vv), 0.0);
  return vec4f(texel.rgb, edge * texel.a);
}

fn gradeSurvey(rgb: vec3f) -> vec3f {
  let bright = U.params.z;
  let contrast = U.params.w;
  let sat = U.params2.x;
  var c = (rgb - vec3f(0.5)) * contrast + vec3f(0.5);
  c = max(c * bright, vec3f(0.0));
  let luma = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  c = mix(vec3f(luma), c, sat);
  return clamp(c, vec3f(0.0), vec3f(1.0));
}

@fragment
fn fsDeepSky(i: FullOut) -> @location(0) vec4f {
  let baseOp = U.params.x;
  let ovOn = U.oParams.w > 0.5 && U.oParams.x > 0.001;
  if (baseOp <= 0.001 && !ovOn) {
    discard;
  }

  let uvOut = i.pos.xy / U.out.xy;
  if (U.params2.y >= 0.0) {
    let showRight = U.params2.z > 0.5;
    if (!showRight && uvOut.x > U.params2.y) {
      discard;
    }
    if (showRight && uvOut.x < U.params2.y) {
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

  // Sample Layer 1 (Base: sharp primary + wide fallback)
  let pri = sampleCutout(primaryTex, U.pColF, U.pColR, U.pColU, U.pInfo, ndc);
  let fb = sampleCutout(fallbackTex, U.fColF, U.fColR, U.fColU, U.fInfo, ndc);

  var rgb = vec3f(0.0);
  var baseCover = 0.0;
  if (baseOp > 0.001) {
    if (pri.a >= 0.999) {
      rgb = gradeSurvey(pri.rgb);
      baseCover = baseOp;
    } else if (pri.a > 0.0 && fb.a > 0.0) {
      rgb = gradeSurvey(mix(fb.rgb, pri.rgb, pri.a));
      baseCover = baseOp * max(pri.a, fb.a);
    } else if (pri.a > 0.0) {
      rgb = gradeSurvey(pri.rgb);
      baseCover = baseOp * pri.a;
    } else if (fb.a > 0.0) {
      rgb = gradeSurvey(fb.rgb);
      baseCover = baseOp * fb.a;
    }
  }

  // Sample & composite Layer 2 (Simultaneous Spectral Overlay)
  var totalCover = baseCover;
  if (ovOn) {
    let ov = sampleCutout(overlayTex, U.oColF, U.oColR, U.oColU, U.oInfo, ndc);
    if (ov.a > 0.0) {
      var oCol = clamp(ov.rgb * U.oParams.z, vec3f(0.0), vec3f(1.0));
      if (U.oTint.w > 0.001) {
        let luma = dot(oCol, vec3f(0.2126, 0.7152, 0.0722));
        let tinted = vec3f(luma) * U.oTint.rgb;
        oCol = mix(oCol, tinted, U.oTint.w);
      }
      let ow = U.oParams.x * ov.a;
      if (baseCover <= 0.001) {
        rgb = oCol;
        totalCover = ow;
      } else if (U.oParams.y > 1.5) {
        // Additive spectral overlay (2)
        rgb = clamp(rgb + oCol * ow, vec3f(0.0), vec3f(1.0));
        totalCover = max(baseCover, ow);
      } else if (U.oParams.y > 0.5) {
        // Screen spectral overlay (1)
        let scr = vec3f(1.0) - (vec3f(1.0) - rgb) * (vec3f(1.0) - oCol);
        rgb = mix(rgb, scr, ow);
        totalCover = max(baseCover, ow);
      } else {
        // Fade spectral overlay (0)
        rgb = mix(rgb, oCol, ow);
        totalCover = max(baseCover, ow);
      }
    }
  }

  if (totalCover <= 0.001) {
    discard;
  }

  let w = totalCover * vis;
  var outRgb = rgb;
  if (U.out.w > 0.5) {
    outRgb = srgbToLinear(rgb) * U.params2.w;
  }

  if (U.params.y > 0.5) {
    return vec4f(outRgb * w, w);
  }
  return vec4f(outRgb, w);
}
