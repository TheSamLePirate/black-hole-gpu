// Post-processing: resolve the accumulation buffer to an HDR mip chain and build an
// energy-conserving multi-scale bloom (approximation of the optical point-spread function of
// a real camera/eye), following the dual-filter scheme of Jimenez (2014).

@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var addTex: texture_2d<f32>;
@group(0) @binding(4) var<storage, read> accum: array<vec4f>;
// u: realtime block size, interleave offset x (low byte; the frame's stamp above), y, epoch; f.x: pre-exposure (the radiance is scaled
// before it is stored in half floats: our side's sunlit Saturn is ~10⁻⁷ of the disk's radiance)
// discs: the sky's discs' rectangles drawn this frame, the Sun's and the Moon's (x0, y0, x1, y1; none: zeros)
struct Resolve { u: vec4u, f: vec4f, discs: array<vec4u, 2> };
@group(0) @binding(5) var<uniform> R: Resolve;
@group(0) @binding(6) var<storage, read> stamps: array<u32>;
@group(0) @binding(7) var<storage, read> polAcc: array<vec2f>;         // Σ Stokes Q, U
@group(0) @binding(8) var<storage, read_write> polGrid: array<vec4f>;  // per tick cell: Σ I, Q, U, n
@group(0) @binding(9) var<uniform> G: vec4u;                           // cell px, grid W, grid H, image W

@group(0) @binding(10) var<uniform> B: vec4f; // beam: σ [px of this level], kernel radius [px]
@group(0) @binding(11) var<storage, read> moments: array<vec2f>; // Σ luminance², depth [M] per pixel
@group(0) @binding(12) var<uniform> AT: vec4f; // à-trous: step [px], σ (standard errors), iteration, unused
@group(0) @binding(13) var<storage, read_write> gatherBuf: array<vec4f>; // Σ w·c, Σ w (horizontal pass)

// Realtime reconstruction of stale pixels by normalized convolution (Knutsson & Westin 1993): a
// Gaussian (σ = block/2) of the valid samples divided by the same Gaussian of the validity mask,
// separable in two passes. Valid = taken with the current camera and within the sample-age window
// (R.u.w), so stale pixels are interpolated smoothly from the recent sparse samples around them.
fn gatherWeight(d: i32, block: u32) -> f32 {
  let sg = max(0.5 * f32(block), 0.8);
  return exp(-f32(d * d) / (2.0 * sg * sg));
}

// A disc's body — the Sun's, the Moon's, trace.wgsl DISC_BODY_DEPTH — left by an earlier frame: drawn whole each frame, its rectangle has
// moved off it. Its light, 10⁵ times the sky's, is not the sky's to rebuild from, nor its own pixel's to keep: kept, a bar and two
// lines of it stood beside the Sun (27 Dec 2026)
fn discBody(i: u32) -> bool {
  let m = moments[i];
  return m.x > 1e29 && m.y > 9e7 && m.y < 1.1e8;
}
// (a pixel within m of a disc's rectangle of this frame: the others look for no body round them — nine reads a pixel over the whole image,
// 1.5 ms at 1080p on an M1, 28 Dec 2026)
fn nearDisc(p: vec2u, m: u32) -> bool {
  let a = R.discs[0];
  let b = R.discs[1];
  return (all(p + m >= a.xy) && all(p < a.zw + m) && a.z > 0u) || (all(p + m >= b.xy) && all(p < b.zw + m) && b.z > 0u);
}

@compute @workgroup_size(8, 8)
fn gatherH(@builtin(global_invocation_id) gid: vec3u) {
  let W = R.u.x >> 16u;
  let H = arrayLength(&stamps) / max(W, 1u);
  if (gid.x >= W || gid.y >= H) { return; }
  let block = max(R.u.x & 0xffu, 1u);
  if (block <= 1u) { return; }
  // (the sky's block over the raster's ground — 16, quality-policy.ts skyBlockFloor —: the sky alone rebuilt, smooth, from the
  // frame's rays bilinearly — resolve —, the history refining it; its 33 taps a pixel cost more than the trace saved)
  if (block >= 16u) { return; }
  // (a pixel the raster shaded: fresh, never rebuilt — its row's sum read only by the sky's pixels rebuilt above or below it,
  // the normalized convolution then over the other rows: its ±block taps not walked over the ground's half of the image —
  // 33 a pixel at the sky's block of 16, TERRE-UNREAL U6)
  if (moments[gid.y * W + gid.x].x > 1e29) {
    gatherBuf[gid.y * W + gid.x] = vec4f(0.0);
    return;
  }
  let h = i32(block);
  var acc = vec4f(0.0);
  for (var dx = -h; dx <= h; dx++) {
    let x = i32(gid.x) + dx;
    if (x < 0 || x >= i32(W)) { continue; }
    let qi = gid.y * W + u32(x);
    if (stamps[qi] < R.u.w) { continue; }
    // (a pixel the raster's primary visibility shaded — trace.wgsl shade, RASTER_MARK —: fresh itself, never rebuilt,
    // and kept out of the sky's pixels rebuilt round it — its dense samples outweighed the sky's one a block)
    // (but a disc's sky — trace.wgsl main's layers, the sky round the Moon at one ray a pixel, depth 1e9 —: a sky sample)
    if (moments[qi].x > 1e29 && moments[qi].y < 5e8) { continue; }
    let a = accum[qi];
    acc += gatherWeight(dx, block) * vec4f(a.rgb / max(a.a, 1e-6), 1.0);
  }
  gatherBuf[gid.y * W + gid.x] = acc;
}

// Variance-guided edge-avoiding à-trous wavelet filter (Dammertz et al. 2010), with a statistical
// edge-stopping test: the resolve pass stores in alpha the variance of each pixel's Monte Carlo
// estimate, Var = (Σl²/n − l̄²)/n. A neighbour q is averaged into p with the B3-spline weight
// h × exp(−(l_p − l_q)² / (2σ²(Var_p + Var_q))): only when the two estimates are statistically
// compatible. Pixels whose relative standard error is already below 2 % are left untouched, so
// converged detail, stars and the photon ring are never blurred; genuinely noisy Monte Carlo
// estimates (returning radiation, thin volumes at low spp) are averaged with compatible
// neighbours. Variances are propagated (Σw² Var / (Σw)²) so wider iterations filter less.
@compute @workgroup_size(8, 8)
fn atrous(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(dst);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let p = vec2i(gid.xy);
  let hi = vec2i(size) - 1;
  let c = textureLoad(src, p, 0);
  let lp = luminance(c.rgb);
  let varP = c.a;
  if (varP < 0.0 || varP < (0.02 * lp) * (0.02 * lp) + 1e-12) {
    textureStore(dst, gid.xy, c);
    return;
  }
  let h = array<f32, 5>(0.0625, 0.25, 0.375, 0.25, 0.0625);
  let step = i32(AT.x);
  let s2 = 2.0 * AT.y * AT.y;
  var wsum = 0.0;
  var col = vec3f(0.0);
  var vsum = 0.0;
  for (var j = -2; j <= 2; j++) {
    for (var i = -2; i <= 2; i++) {
      let q = textureLoad(src, clamp(p + vec2i(i, j) * step, vec2i(0), hi), 0);
      let dl = lp - luminance(q.rgb);
      let vq = select(q.a, varP, q.a < 0.0);
      let w = h[i + 2] * h[j + 2] * exp(-dl * dl / (s2 * (varP + vq) + 1e-20));
      wsum += w;
      col += w * q.rgb;
      vsum += w * w * vq;
    }
  }
  textureStore(dst, gid.xy, vec4f(col / wsum, vsum / (wsum * wsum)));
}

// Instrument beam (e.g. the EHT's ≈ 20 µas restoring beam): separable Gaussian on one mip level.
fn beamBlur(gid: vec2u, dir: vec2i) {
  let size = textureDimensions(dst);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let n = i32(B.y);
  let hi = vec2i(textureDimensions(src)) - 1;
  var acc = vec3f(0.0);
  var wsum = 0.0;
  for (var i = -n; i <= n; i++) {
    let w = exp(-0.5 * f32(i * i) / (B.x * B.x));
    acc += w * textureLoad(src, clamp(vec2i(gid) + i * dir, vec2i(0), hi), 0).rgb;
    wsum += w;
  }
  textureStore(dst, gid, vec4f(acc / wsum, 1.0));
}
@compute @workgroup_size(8, 8)
fn beamH(@builtin(global_invocation_id) gid: vec3u) { beamBlur(gid.xy, vec2i(1, 0)); }
@compute @workgroup_size(8, 8)
fn beamV(@builtin(global_invocation_id) gid: vec3u) { beamBlur(gid.xy, vec2i(0, 1)); }

fn luminance(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
// The ground's albedo a raster pixel carries in moments.x (trace.wgsl rasterMark, rasterStale — RASTER_DETAIL; 0: none)
fn rasterAlb(mx: f32) -> f32 {
  // (a raster pixel on water — Q6d —: its mark 4 + a, the same albedo)
  if (mx > 3.5e30) { return clamp(mx * 1e-30 - 4.0, 0.0, 1.0); }
  if (mx > 1e29) { return clamp(mx * 1e-30 - 1.0, 0.0, 1.0); }
  if (mx < -2.5 && mx > -3.5) { return clamp((-3.0 - mx) / 0.45, 0.0, 1.0); }
  return 0.0;
}
// a colour taken at albedo b brought to albedo a — the texture swapped, the light kept (either none: as it is; bounded: a
// texel's error, a coast's sea and land, not a blow-up)
fn albSwap(a: f32, b: f32) -> f32 { return select(1.0, clamp(a / b, 0.25, 4.0), a > 0.0 && b > 0.0); }
// the share of a frame's jittered albedo read in the accumulated one (post.wgsl temporal: ~5 frames — antialiased, still sharp
// under the motion's resampling)
const ALB_ALPHA = 0.2;
// the temporal pass's least weight of a fresh raster pixel that barely moves on the image (the far ground — renderer's
// RASTER_LITE_ALPHA, a third, where it moves)
const RASTER_FAR_ALPHA = 1.0 / 16.0;

// Polarization ticks: mean Stokes I, Q, U (luminance) over each cell of the tick grid.
@compute @workgroup_size(8, 8)
fn polgrid(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= G.y || gid.y >= G.z) { return; }
  let W = G.w;
  let H = arrayLength(&accum) / W;
  var s = vec4f(0.0);
  for (var y = gid.y * G.x; y < min((gid.y + 1u) * G.x, H); y++) {
    for (var x = gid.x * G.x; x < min((gid.x + 1u) * G.x, W); x++) {
      let i = y * W + x;
      let a = accum[i];
      let n = max(a.a, 1e-6);
      s += vec4f(luminance(a.rgb) / n, polAcc[i] / n, 1.0);
    }
  }
  polGrid[gid.y * G.y + gid.x] = s;
}

// (a pixel the raster shaded, or a disc's body (trace.wgsl DISC_BODY_DEPTH): not the sky's to rebuild from)
fn rasterCorner(i: u32) -> bool {
  let m = moments[i];
  return m.x > 1e29 && m.y < 5e8;
}

fn loadAvg(x: u32, y: u32, W: u32) -> vec3f {
  let s = accum[y * W + x];
  return s.rgb / max(s.a, 1e-6);
}

@compute @workgroup_size(8, 8)
fn resolve(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(dst);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let W = size.x;
  let block = max(R.u.x & 0xffu, 1u);
  if (((R.u.x >> 8u) & 0xffu) == 1u) {
    // polarized intensity P = √(Q² + U²), shown as grey radiance
    let a = accum[gid.y * W + gid.x];
    let q = polAcc[gid.y * W + gid.x] / max(a.a, 1e-6);
    textureStore(dst, gid.xy, vec4f(vec3f(length(q)), 1.0));
    return;
  }
  let idx = gid.y * W + gid.x;
  var c: vec3f;
  var variance = -1.0; // variance of the pixel's estimate (−1: unknown)
  let own = moments[idx];
  let mx = own.x;
  let stamp = stamps[idx];
  // (a disc's body of an earlier frame — discBody —: its marks and its stamp read once)
  let left = mx > 1e29 && own.y > 9e7 && own.y < 1.1e8 && (stamp & 0xffffffu) != (R.u.y >> 8u);
  // (only while the raster shades at a rate this frame — R.f.y —: a mark left from before it stopped is not this frame's)
  if (R.f.y > 1.5 && mx < -2.5 && mx > -3.5) {
    // A pixel the raster covers and its shading left this frame (trace.wgsl shadeMark, RASTER_STALE — the rate of
    // earthRasterShading above 1): rebuilt from the fresh shaded pixels round it (RASTER_MARK) on the same surface — their
    // depths within a few per cent of its own nearest surface's, so a crown does not bleed into the ground behind it nor
    // the ground into a trunk —, Gaussian in the distance; no fresh pixel round it at all: its own last colour.
    let dp = moments[idx].y;
    var acc = vec4f(0.0);
    // (1 in 8 or 16 — R.f.y the rate —: the fresh samples two to four pixels apart: a window of 7 × 7, a wider Gaussian)
    let wide = R.f.y > 6.0;
    let rr = select(2, 3, wide);
    let gk = select(0.5, 0.22, wide);
    // (RASTER_DETAIL — R.f.z —: each sample's colour brought to this pixel's own albedo, the texture sharp between them)
    let ap = select(0.0, rasterAlb(mx), R.f.z > 0.5);
    for (var j = -rr; j <= rr; j++) {
      for (var i = -rr; i <= rr; i++) {
        let q = vec2i(gid.xy) + vec2i(i, j);
        if (any(q < vec2i(0)) || q.x >= i32(W) || q.y >= i32(size.y)) { continue; }
        let qi = u32(q.y) * W + u32(q.x);
        let m = moments[qi];
        // (nor a sky disc's: the Sun on the skyline lit the ground's stale pixels under it)
        if (m.x < 1e29 || m.y > 9e7 || stamps[qi] < R.u.w) { continue; }
        let rel = (m.y - dp) / (0.05 * dp + 1e-12);
        // (a floor under the depths' likeness: where none is alike — a grazing ground's depth changes by more than 5 % a
        // row, a silhouette —, the nearest fresh samples still decide; the pixel's own old colour, the camera turned since,
        // put the sky's colour on the ground and the history's clamp then let its ghosts through)
        acc += exp(-gk * f32(i * i + j * j)) * max(exp(-rel * rel), 0.002) * vec4f(loadAvg(u32(q.x), u32(q.y), W) * albSwap(ap, rasterAlb(m.x)), 1.0);
      }
    }
    c = select(loadAvg(gid.x, gid.y, W), acc.rgb / acc.w, acc.w > 0.0);
  } else if (block <= 1u || (!left && (stamp >= R.u.w || ((u32(R.f.w) & 1u) != 0u && mx > 1e29 && own.y < 5e8 && stamp + 2u >= R.u.w)))) {
    // sample taken with the current camera (possibly a few frames old while animating) — or a pixel of the raster's ground
    // (RASTER_MARK, written within the last two frames — a pixel the raster has left, the view pitched up, is the sky's to
    // rebuild again) the tracer's stamp calls stale this frame: its own colour, the raster's last, never rebuilt from the
    // tracer's samples round it. Those were the sky's alone within a block of the skyline (the raster's corners left out
    // below): the ground under the horizon took more or less of the sky as the frame's offset moved the corners — a band a
    // block high blinking along the whole horizon at random (docs/progress/HORIZON-FLICKER.md)
    c = loadAvg(gid.x, gid.y, W);
    let n = accum[idx].a;
    if (n >= 2.0) {
      let l = luminance(c);
      variance = max(moments[idx].x / n - l * l, 0.0) / n;
    }
  } else {
    // Stale pixel (older than the camera change, or than the sample-age window while time runs):
    // Gaussian-weighted gather of the valid (recent) samples around it; they include the latest
    // frame's, one per block. Fallback: bilinear reconstruction from the latest frame.
    let o = vec2f(f32(R.u.y & 0xffu), f32(R.u.z)) + 0.5;
    let nb = vec2i((size + block - 1u) / block);
    let f = (vec2f(gid.xy) + 0.5 - o) / f32(block);
    let b0 = vec2i(floor(f));
    let t = f - floor(f);
    let lo = vec2i(0);
    let hi = nb - 1;
    let maxP = vec2i(size) - 1;
    let off = vec2i(i32(R.u.y & 0xffu), i32(R.u.z));
    let p00 = vec2u(min(clamp(b0, lo, hi) * i32(block) + off, maxP));
    let p11 = vec2u(min(clamp(b0 + 1, lo, hi) * i32(block) + off, maxP));
    let c00 = loadAvg(p00.x, p00.y, W);
    let c10 = loadAvg(p11.x, p00.y, W);
    let c01 = loadAvg(p00.x, p11.y, W);
    let c11 = loadAvg(p11.x, p11.y, W);
    // (the corners the raster shaded left out — the ground's colour bled over the skyline otherwise —; none left: the
    // pixel's own last colour. A disc's sky — depth 1e9, trace.wgsl main's layers — kept: a fresh sky sample, the sky's
    // own skipped there — left out, the pixels round a rectangle kept the disc's light, a bright frame round the eclipse)
    // (at every block: from an orbit, the Sun's disc in one corner put a line of its light over or under it, a fiftieth of it
    // still far past white — 27 Dec 2026)
    var bil = vec4f(mix(mix(c00, c10, t.x), mix(c01, c11, t.x), t.y), 1.0);
    // (marks there: a raster's this frame — R.f.w's bit 2 —, or a disc's within a block)
    if ((u32(R.f.w) & 4u) != 0u || nearDisc(gid.xy, block)) {
      let ok = vec4f(
        select(1.0, 0.0, rasterCorner(p00.y * W + p00.x)),
        select(1.0, 0.0, rasterCorner(p00.y * W + p11.x)),
        select(1.0, 0.0, rasterCorner(p11.y * W + p00.x)),
        select(1.0, 0.0, rasterCorner(p11.y * W + p11.x)),
      );
      let wq = vec4f((1.0 - t.x) * (1.0 - t.y), t.x * (1.0 - t.y), (1.0 - t.x) * t.y, t.x * t.y) * ok;
      let ws = wq.x + wq.y + wq.z + wq.w;
      bil = vec4f((c00 * wq.x + c10 * wq.y + c01 * wq.z + c11 * wq.w) / max(ws, 1e-6), select(0.0, 1.0, ws > 1e-4));
    }
    // vertical pass of the normalized convolution (horizontal sums in gatherBuf); the sky's block of 16: the bilinear alone
    // (gatherH: none)
    if (block >= 16u) {
      if (bil.w > 0.0) { c = bil.rgb; } else { c = loadAvg(gid.x, gid.y, W); }
    } else {
      let h = i32(block);
      var acc = vec4f(bil.rgb, 1.0) * (0.02 * bil.w);
      for (var dy = -h; dy <= h; dy++) {
        let y = i32(gid.y) + dy;
        if (y < 0 || y > maxP.y) { continue; }
        acc += gatherWeight(dy, block) * gatherBuf[u32(y) * W + gid.x];
      }
      if (acc.w > 1e-9) { c = acc.rgb / acc.w; } else { c = loadAvg(gid.x, gid.y, W); }
    }
  }
  let pre = R.f.x;
  c = min(c * pre, vec3f(60000.0));
  textureStore(dst, gid.xy, vec4f(c, select(variance, variance * pre * pre, variance >= 0.0)));
}

// 13-tap downsample (box-filtered 4×4 with overlapping bilinear fetches)
@compute @workgroup_size(8, 8)
fn down(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(dst);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let texel = 1.0 / vec2f(textureDimensions(src));
  let uv = (vec2f(gid.xy) + 0.5) / vec2f(size);
  let a = textureSampleLevel(src, samp, uv + texel * vec2f(-2.0, -2.0), 0.0).rgb;
  let b = textureSampleLevel(src, samp, uv + texel * vec2f(0.0, -2.0), 0.0).rgb;
  let c = textureSampleLevel(src, samp, uv + texel * vec2f(2.0, -2.0), 0.0).rgb;
  let d = textureSampleLevel(src, samp, uv + texel * vec2f(-2.0, 0.0), 0.0).rgb;
  let e = textureSampleLevel(src, samp, uv, 0.0).rgb;
  let f = textureSampleLevel(src, samp, uv + texel * vec2f(2.0, 0.0), 0.0).rgb;
  let g = textureSampleLevel(src, samp, uv + texel * vec2f(-2.0, 2.0), 0.0).rgb;
  let h = textureSampleLevel(src, samp, uv + texel * vec2f(0.0, 2.0), 0.0).rgb;
  let i = textureSampleLevel(src, samp, uv + texel * vec2f(2.0, 2.0), 0.0).rgb;
  let j = textureSampleLevel(src, samp, uv + texel * vec2f(-1.0, -1.0), 0.0).rgb;
  let k = textureSampleLevel(src, samp, uv + texel * vec2f(1.0, -1.0), 0.0).rgb;
  let l = textureSampleLevel(src, samp, uv + texel * vec2f(-1.0, 1.0), 0.0).rgb;
  let m = textureSampleLevel(src, samp, uv + texel * vec2f(1.0, 1.0), 0.0).rgb;
  var o = e * 0.125;
  o += (a + c + g + i) * 0.03125;
  o += (b + d + f + h) * 0.0625;
  o += (j + k + l + m) * 0.125;
  textureStore(dst, gid.xy, vec4f(o, 1.0));
}

// The first level: the Ranger (premultiplied, same scale — its image holds only its box, x y w h in
// px; w = 0: not drawn) and its jets taken over the traced image, as the display composites them — so
// the glare is the whole picture's: the hull hides the disk behind it from the bloom too (else the
// blurred disk, mixed back in, shows through it), and the exhaust glows.
@group(0) @binding(14) var shipTex: texture_2d<f32>;
@group(0) @binding(15) var plumeTex: texture_2d<f32>;
@group(0) @binding(16) var<uniform> SR: vec4f;
fn withShip(uv: vec2f) -> vec3f {
  var c = textureSampleLevel(src, samp, uv, 0.0).rgb;
  if (SR.z <= 0.0) { return c; }
  let dim = vec2f(textureDimensions(src));
  let px = uv * dim;
  if (all(px >= SR.xy) && all(px < SR.xy + SR.zw)) {
    // (the filter's texels kept within the box: beyond it the image is stale)
    let pc = clamp(px, SR.xy + 0.5, SR.xy + SR.zw - 0.5);
    // (PLAN-J1 J1-5: where the craft is in the scene's colour already, its image cleared — nothing over it here)
    let sp = textureSampleLevel(shipTex, samp, pc / dim, 0.0);
    c = min(sp.rgb, vec3f(60000.0)) + (1.0 - sp.a) * c;
  }
  let pl = textureSampleLevel(plumeTex, samp, uv, 0.0);
  return c * (1.0 - clamp(pl.a, 0.0, 1.0)) + min(pl.rgb, vec3f(60000.0));
}

const BLOOM_CAP = 6.0;
@compute @workgroup_size(8, 8)
fn downShip(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(dst);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let texel = 1.0 / vec2f(textureDimensions(src));
  let uv = (vec2f(gid.xy) + 0.5) / vec2f(size);
  // (a 4 × 4 box — four bilinear taps —, not the 13-tap filter of the levels below: each tap here reads the image, the craft
  // and its flames — over the whole view from the cockpit, 39 reads a pixel, ~1.4 ms on an M1; the halo is soft, its
  // input the temporal pass's, antialiased — TERRE-UNREAL U6)
  var o = (withShip(uv + texel * vec2f(-1.0, -1.0)) + withShip(uv + texel * vec2f(1.0, -1.0))
      + withShip(uv + texel * vec2f(-1.0, 1.0)) + withShip(uv + texel * vec2f(1.0, 1.0))) * 0.25;
  // (the glare of what is far brighter than white — the Sun's disk, 10⁵ times the lit ground —
  // softly capped: its halo a camera's, not a blinding blob; white is ≈ 1/16 here, pre-exposed)
  let lo = dot(o, vec3f(0.2126, 0.7152, 0.0722));
  o *= 1.0 / (1.0 + lo / BLOOM_CAP);
  textureStore(dst, gid.xy, vec4f(o, 1.0));
}

// Depth of field (a thin lens): each pixel's circle of confusion from its depth (moments.y, the ray's
// length where what it shows became opaque; the sky, the shadow: 1e9), c = A |1 − F/d| (at most 2A,
// near), gathered as a scatter: a tap within its own circle's reach of this pixel adds its light over
// the circle's area — so a blurred foreground spreads over a sharp background, not the reverse (a tap
// farther than this pixel reaches no further than this pixel's own circle). F: the focus, or the
// depth at the image's centre (autofocus). Taps on a golden spiral, read from the image's mips (each
// covers the space between taps). At half resolution (the blur has no fine detail), its circle kept in
// alpha: the display mixes it over the sharp image where the circle is over a pixel or two. The
// Ranger, composited later, stays sharp.
struct Dof { f: vec4f, u: vec4u, box: vec4f }; // f: focus [M] (0: auto), largest circle A [px], taps, unused; u: W, H; box: the Endurance's [px] (w = 0: none)
@group(0) @binding(17) var<uniform> DF: Dof;
@group(0) @binding(20) var endDepth: texture_2d<f32>; // the Endurance's box: distance, coverage
fn dofDepth(p: vec2i) -> f32 {
  let q = clamp(p, vec2i(0), vec2i(DF.u.xy) - 1);
  var d = min(moments[u32(q.y) * DF.u.x + u32(q.x)].y, 1e5);
  if (DF.box.z > 0.0) {
    let b = q - vec2i(DF.box.xy);
    if (all(b >= vec2i(0)) && all(b < vec2i(textureDimensions(endDepth)))) {
      let e = textureLoad(endDepth, b, 0);
      if (e.y > 0.5) { d = min(d, e.x / e.y); }
    }
  }
  return d;
}
fn cocOf(d: f32, F: f32, A: f32) -> f32 { return A * min(abs(1.0 - F / max(d, 1e-3)), 2.0); }
@compute @workgroup_size(8, 8)
fn dof(@builtin(global_invocation_id) gid: vec3u) {
  let half = textureDimensions(dst);
  if (gid.x >= half.x || gid.y >= half.y) { return; }
  let size = DF.u.xy;
  // (the full-resolution pixel this one stands for)
  let p = min(vec2i(gid.xy) * 2, vec2i(size) - 1);
  let A = DF.f.y;
  var F = DF.f.x;
  if (F <= 0.0) {
    // autofocus: the harmonic mean of the finite depths around the centre — the sky and the shadow
    // are left out (focused on them, everything else would blur); a wider grid when the centre is all
    // shadow (the hole framed in the middle: focus on the disk around it)
    let c = vec2i(size / 2u);
    var inv = 0.0;
    var nf = 0.0;
    for (var ring = 1; ring <= 3; ring++) {
      let s = i32(max(size.y / 40u, 2u)) * ring * ring;
      for (var j = -1; j <= 1; j++) {
        for (var i = -1; i <= 1; i++) {
          let d = dofDepth(c + vec2i(i, j) * s);
          if (d < 1e4) {
            inv += 1.0 / d;
            nf += 1.0;
          }
        }
      }
      if (nf >= 3.0) { break; }
    }
    F = select(1e5, nf / max(inv, 1e-9), nf > 0.0);
  }
  // (this half-resolution pixel: the mean of its four)
  let c0 = textureSampleLevel(src, samp, (vec2f(p) + 1.0) / vec2f(size), 1.0).rgb;
  let dp = dofDepth(p);
  let cp = cocOf(dp, F, A);
  let R = 2.0 * A;
  if (R < 0.75) {
    textureStore(dst, gid.xy, vec4f(c0, 0.0));
    return;
  }
  let n = i32(DF.f.z);
  let texel = 1.0 / vec2f(size);
  // (each tap stands for the area between taps: read at the mip that covers it)
  let lod = clamp(log2(R * 1.77 / sqrt(f32(n))) - 0.5, 1.0, 4.0);
  var sum = c0 / max(cp * cp, 1.0);
  var wsum = 1.0 / max(cp * cp, 1.0);
  // (how blurred this pixel shows: its own circle, or a nearer blurred one spreading over it)
  var blur = cp;
  for (var i = 0; i < n; i++) {
    let rr = R * sqrt((f32(i) + 0.5) / f32(n));
    let ang = f32(i) * 2.39996323;
    let o = rr * vec2f(cos(ang), sin(ang));
    let q = p + vec2i(round(o));
    let dq = dofDepth(q);
    var cq = cocOf(dq, F, A);
    // (farther than this pixel: hidden behind it beyond its own circle)
    if (dq > dp) { cq = min(cq, max(cp, 0.5)); }
    let cover = clamp(cq - rr + 0.5, 0.0, 1.0);
    if (cover <= 0.0) { continue; }
    let w = cover / max(cq * cq, 1.0);
    if (dq < dp) { blur = max(blur, cq * cover); }
    sum += w * textureSampleLevel(src, samp, (vec2f(p) + 0.5 + o) * texel, lod).rgb;
    wsum += w;
  }
  textureStore(dst, gid.xy, vec4f(sum / wsum, blur));
}

// The lens flare's meter: where the light that burns out (beyond SDR white, after exposure) is on
// the image, and how much of it — its centroid and its mean excess over white, from a coarse level of
// the image, one workgroup summing it. The display draws the aperture's ghosts from these.
struct FlareU { k: f32, level: f32, pad: vec2f }; // exposure (linear), level read
@group(0) @binding(18) var<uniform> FU: FlareU;
@group(0) @binding(19) var<storage, read_write> flareOut: array<vec4f>; // [0]: mean excess, centroid (uv), unused
var<workgroup> flareSum: array<vec4f, 256>;
@compute @workgroup_size(16, 16)
fn flareMeter(@builtin(local_invocation_index) li: u32, @builtin(local_invocation_id) lid: vec3u) {
  let lvl = u32(FU.level);
  let size = textureDimensions(src, lvl);
  var acc = vec4f(0.0);
  for (var y = lid.y; y < size.y; y += 16u) {
    for (var x = lid.x; x < size.x; x += 16u) {
      let w = max(luminance(textureLoad(src, vec2u(x, y), lvl).rgb * FU.k) - 0.5, 0.0);
      let uv = (vec2f(f32(x), f32(y)) + 0.5) / vec2f(size);
      acc += vec4f(w, w * uv.x, w * uv.y, 0.0);
    }
  }
  flareSum[li] = acc;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) {
    if (li < s) { flareSum[li] += flareSum[li + s]; }
    workgroupBarrier();
  }
  if (li == 0u) {
    let t = flareSum[0];
    flareOut[0] = vec4f(t.x / f32(size.x * size.y), t.yz / max(t.x, 1e-9), 0.0);
  }
}

// 3×3 tent upsample of the coarser level, added to this level's downsampled image.
@compute @workgroup_size(8, 8)
fn up(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(dst);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let texel = 1.0 / vec2f(textureDimensions(src));
  let uv = (vec2f(gid.xy) + 0.5) / vec2f(size);
  var o = textureSampleLevel(src, samp, uv, 0.0).rgb * 4.0;
  o += (textureSampleLevel(src, samp, uv + texel * vec2f(-1.0, 0.0), 0.0).rgb
      + textureSampleLevel(src, samp, uv + texel * vec2f(1.0, 0.0), 0.0).rgb
      + textureSampleLevel(src, samp, uv + texel * vec2f(0.0, -1.0), 0.0).rgb
      + textureSampleLevel(src, samp, uv + texel * vec2f(0.0, 1.0), 0.0).rgb) * 2.0;
  o += textureSampleLevel(src, samp, uv + texel * vec2f(-1.0, -1.0), 0.0).rgb
     + textureSampleLevel(src, samp, uv + texel * vec2f(1.0, -1.0), 0.0).rgb
     + textureSampleLevel(src, samp, uv + texel * vec2f(-1.0, 1.0), 0.0).rgb
     + textureSampleLevel(src, samp, uv + texel * vec2f(1.0, 1.0), 0.0).rgb;
  let here = textureLoad(addTex, gid.xy, 0).rgb;
  textureStore(dst, gid.xy, vec4f(here + o / 16.0, 1.0));
}

// ---------------------------------------------------------------------------------------------
// Light meter (auto exposure): the luminance of a 64 × 64 grid of the image (pre-exposed radiance)
// as a histogram of log₂ — bin b holds log₂ L ∈ [b/1.5 − 48, (b+1)/1.5 − 48); bin 0: black
// ---------------------------------------------------------------------------------------------
@group(0) @binding(20) var<storage, read_write> hist: array<atomic<u32>, 128>;
// the spot meter (the telescope's): the disc read alone — its centre (fractions of the width, the height), its
// radius (a fraction of the height); w > 0: on — the grid laid over the disc's square, the cells out of it not counted
@group(0) @binding(22) var<uniform> spot: vec4f;

@compute @workgroup_size(8, 8)
fn meter(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= 64u || gid.y >= 64u) { return; }
  let size = textureDimensions(src, 0);
  let on = spot.w > 0.0;
  let sz = vec2f(size);
  // (the cell's place in the image [px]: the whole of it, or the spot's square)
  let cellOf = select(
    (vec2f(gid.xy) + 0.5) / 64.0 * sz,
    spot.xy * sz + ((vec2f(gid.xy) + 0.5) / 64.0 * 2.0 - 1.0) * spot.z * sz.y,
    on,
  );
  if (on && length(cellOf - spot.xy * sz) > spot.z * sz.y) { return; }
  let cell = select(sz / 64.0, vec2f(2.0 * spot.z * sz.y / 64.0), on);
  // (each cell's mean over 4 × 4 points spread across it — not one point: a star or the Sun landing on
  // a grid point made the exposure pump)
  // (a point under the cockpit's mask — mask.wgsl, moments.x < 0: not traced, the cabin over it — not counted)
  var l = 0.0;
  var n = 0.0;
  for (var j = 0u; j < 16u; j++) {
    let o = (vec2f(f32(j & 3u), f32(j >> 2u)) + 0.5) / 4.0 - 0.5;
    let p = vec2u(clamp(cellOf + o * cell, vec2f(0.0), sz - 1.0));
    if (moments[p.y * size.x + p.x].x < 0.0) { continue; }
    l += dot(textureLoad(src, p, 0).rgb, vec3f(0.2126, 0.7152, 0.0722));
    n += 1.0;
  }
  if (n == 0.0) { return; }
  l /= n;
  var b = 0u;
  if (l > 0.0) { b = u32(clamp((log2(l) + 48.0) * 1.5, 1.0, 127.0)); }
  atomicAdd(&hist[b], 1u);
}
// ---------------------------------------------------------------------------------------------
// Temporal reprojection (realtime): the image kept from frame to frame. Each pixel's view direction is
// found in the previous frame's image by the camera's rotation alone — exact for everything far (the
// sky, the lensed images: a photon's arrival direction does not depend on how the camera is turned),
// and for what is near the neighbourhood clamp rejects what moved. The history is clamped to the
// range the current frame's samples span around the pixel (at the scale of the block: the current
// frame is a reconstruction from one ray a block, its own 3×3 would crush the history's detail), then
// blended: a pixel a ray landed on this frame takes more of it than one reconstructed between rays.
// ---------------------------------------------------------------------------------------------
// the catalogue stars a realtime frame splatted where they fall (trace.wgsl: splatStar, R8): 3 × u32 per
// pixel, the pre-exposed radiance × 2¹⁶
@group(0) @binding(23) var<storage, read> starAcc: array<u32>;
fn starsAt(i: u32) -> vec3f {
  return vec3f(f32(starAcc[3u * i]), f32(starAcc[3u * i + 1u]), f32(starAcc[3u * i + 2u])) * (1.0 / 65536.0);
}

// The realtime image with its stars: the reprojected one (the history, which keeps none: its stars,
// absent from the frame's range, clipped), the splatted stars over it
@compute @workgroup_size(8, 8)
fn stars(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(dst);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let c = textureLoad(src, vec2i(gid.xy), 0);
  textureStore(dst, gid.xy, vec4f(c.rgb + starsAt(gid.y * size.x + gid.x), c.a));
}

struct Temporal {
  right: vec4f,   // current camera axes (w: tan of the half vertical field, aspect, unused)
  up: vec4f,
  fwd: vec4f,     // (w: the clamp's width, in standard deviations)
  pRight: vec4f,  // the previous frame's (w: its tan, aspect)
  pUp: vec4f,
  pFwd: vec4f,
  k: vec4f,       // history's exposure ratio (current / previous pre-exposure), on (0: copy; 2: the camera held, the
                  // history handed over to the refinement), the least α of a fresh
                  // pixel (1 / (n_max + 1): the history's weight capped at n_max), a pixel between rays' weight
  drift: vec4f,   // the camera's displacement since the previous frame [M], in these axes (the near body's frame);
                  // w: under this depth [M] a pixel shows the near body's ground — drawn afresh (0: none)
  cc: vec4f,      // the near body's centre from the camera now [M]; w: its ground reprojected rigidly (1) — R4
  m0: vec4f,      // its turn since the previous frame, as rows: a point's offset from the centre now → then
  m1: vec4f,
  m2: vec4f,
  mb: vec4f,      // the motion blur's shutter (a fraction of the frame; 0: none); y: the camera held, the history's
                  // weight left (1 → 0 over the refinement's first passes), z: its first frame stamp (bits), unused
};
@group(0) @binding(21) var<uniform> TA: Temporal;

fn rgbToYcocg(c: vec3f) -> vec3f {
  return vec3f(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b);
}
fn ycocgToRgb(y: vec3f) -> vec3f {
  return vec3f(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z);
}
// a reversible tone map (Karis): the clamp and its statistics where a bright sample does not dominate
// (a history's colour held to what its half floats hold: brought to each frame's exposure, the Sun's pixel could pass their greatest
// number as the exposure opens — an infinity there would go through the bloom into the whole image. A guard: none was seen)
fn kept16(c: vec3f) -> vec3f { return clamp(c, vec3f(0.0), vec3f(60000.0)); }
fn tmFwd(c: vec3f) -> vec3f { return c / (1.0 + luminance(c)); }
fn tmInv(c: vec3f) -> vec3f { return c / max(1.0 - luminance(c), 1e-4); }

// The history read with a Catmull–Rom filter (9 bilinear taps): a bilinear read blurs it a little at
// every frame's sub-pixel shift — over the 16 frames a block's rays take to cover it, as much as the
// reconstruction it should sharpen
fn historyAt(uv: vec2f, size: vec2f) -> vec3f {
  let sp = uv * size;
  let t1 = floor(sp - 0.5) + 0.5;
  let f = sp - t1;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let t0 = (t1 - 1.0) / size;
  let t3 = (t1 + 2.0) / size;
  let t12 = (t1 + w2 / w12) / size;
  var c = vec3f(0.0);
  c += textureSampleLevel(addTex, samp, vec2f(t0.x, t0.y), 0.0).rgb * w0.x * w0.y;
  c += textureSampleLevel(addTex, samp, vec2f(t12.x, t0.y), 0.0).rgb * w12.x * w0.y;
  c += textureSampleLevel(addTex, samp, vec2f(t3.x, t0.y), 0.0).rgb * w3.x * w0.y;
  c += textureSampleLevel(addTex, samp, vec2f(t0.x, t12.y), 0.0).rgb * w0.x * w12.y;
  c += textureSampleLevel(addTex, samp, vec2f(t12.x, t12.y), 0.0).rgb * w12.x * w12.y;
  c += textureSampleLevel(addTex, samp, vec2f(t3.x, t12.y), 0.0).rgb * w3.x * w12.y;
  c += textureSampleLevel(addTex, samp, vec2f(t0.x, t3.y), 0.0).rgb * w0.x * w3.y;
  c += textureSampleLevel(addTex, samp, vec2f(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  c += textureSampleLevel(addTex, samp, vec2f(t3.x, t3.y), 0.0).rgb * w3.x * w3.y;
  return max(c, vec3f(0.0));
}

// The ground's albedo history (RASTER_DETAIL: r its luminance, g its coverage — 0 the sky's, a tree's), read as historyAt
// reads the colour's — the same Catmull–Rom, so blurred alike — and written beside it each frame
@group(0) @binding(28) var albPrev: texture_2d<f32>;
// (PLAN-J1 J1-2: the raster's moving meshes' motion since the frame before [px of the internal image] — xy, z 1 where given —; a
// 1 × 1 stand-in when no raster: none)
@group(0) @binding(49) var motionTex: texture_2d<f32>;
// (PLAN-J1 J1-5) the least weight of this frame at the craft's pixels (w 1 in the motion): its image antialiased already (4× MSAA)
const CRAFT_ALPHA = 0.5;
// (the frame before's motion — copied after its passes —: a pixel a moving mesh covered then and does not now is disoccluded —
// the history there holds the car that left: none taken, the trail a car drew in the history before J1-2's own)
@group(0) @binding(50) var motionPrevTex: texture_2d<f32>;
fn meshMotionPrev(ip: vec2i) -> vec4f {
  let md = textureDimensions(motionPrevTex);
  if (md.x < 2u || ip.x < 0 || ip.y < 0 || u32(ip.x) >= md.x || u32(ip.y) >= md.y) { return vec4f(0.0); }
  return textureLoad(motionPrevTex, ip, 0);
}
// a moving mesh's motion at an internal pixel (z 1), or none
fn meshMotion(ip: vec2i) -> vec4f {
  let md = textureDimensions(motionTex);
  if (md.x < 2u || ip.x < 0 || ip.y < 0 || u32(ip.x) >= md.x || u32(ip.y) >= md.y) { return vec4f(0.0); }
  return textureLoad(motionTex, ip, 0);
}
// (PLAN-J1, after J1-5 — the history's rejection by identity: the surface's word now — object 20 bits | generation 12; the Earth's
// visibility's, the craft's — and the frame before's — copied at its end; 1 × 1 stand-ins when off or without them)
@group(0) @binding(51) var identTex: texture_2d<u32>;
@group(0) @binding(52) var identPrevTex: texture_2d<u32>;
// (the pixels whose history the identity alone turned away this frame — temporal [0], taau [1] — and since the boot — [2], [3] —;
// whose history's weight it cut, a publication's — [4], [5]; since the boot [6], [7]: renderer.identityRejects())
@group(0) @binding(53) var<storage, read_write> idRejects: array<atomic<u32>, 8>;
// how much of the history taken at `up` (the frame before's internal pixel) this pixel's surface ip keeps — 1 all, 0 none —, the
// identity judging only what the reprojection cannot hold (Sam, 12 Nov 2026, piste (b): the still scenery's silhouettes, carried by
// the camera and the depth, keep theirs — all rejected, the near forest went soft):
// · a mobile surface (`mobile`: the craft, a car — its motion z 1): its word in the 3 × 3 about `up` in the frame before's identity
//   (a silhouette's jittered coverage kept), else none — another object came there, the craft's mount changed (its generation);
// · the frame a new publication of the scenery is drawn (TA.pFwd.w 1: the generation changed): what appeared — an object where the
//   3 × 3 held none — or vanished — nothing where it held only objects —: its weight cut to ID_REPUBLISHED, not dropped (dropped,
//   flying 30 m over the Maures, a publication turned away 75 000–113 000 pixels at once, one or two a second, and one with nothing
//   changed 5 000–12 000: pulses of a softer forest); an object still an object (renumbered: its word changed with the generation)
//   keeps it all
const ID_OBJECT = 0xfffffu;
const ID_REPUBLISHED = 0.25;
fn identityKept(ip: vec2i, up: vec2i, mobile: bool) -> f32 {
  let republished = TA.pFwd.w > 0.5;
  if (!mobile && !republished) { return 1.0; }
  let d = textureDimensions(identTex);
  if (d.x < 2u || any(textureDimensions(identPrevTex) != d)) { return 1.0; }
  let hi = vec2i(d) - 1;
  let now = textureLoad(identTex, clamp(ip, vec2i(0), hi), 0).r;
  let c = clamp(up, vec2i(0), hi);
  var anyObj = false;
  var allObj = true;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let p = textureLoad(identPrevTex, clamp(c + vec2i(i, j), vec2i(0), hi), 0).r;
      if (p == now) { return 1.0; }
      let o = (p & ID_OBJECT) != 0u;
      anyObj = anyObj || o;
      allObj = allObj && o;
    }
  }
  if (mobile) { return 0.0; }
  return select(1.0, ID_REPUBLISHED, select(allObj, !anyObj, (now & ID_OBJECT) != 0u));
}
// the least share of this frame in the history of the craft's pixel (motion w): its outside, unjittered (1); its inside, read at another point
// of the pixel each frame (ship.wgsl fineIn: 0.75) — a long one, that puts its small print together —, its displays there (0.6), that change
// (the head turning, the seat shaking — mv, its motion [px] —: a shorter one, resampled each frame it would soften what it shows)
fn craftAlpha(w: f32, mv: vec2f) -> f32 {
  if (w > 0.9) { return CRAFT_ALPHA; }
  // (a head-up display's figures move with the world behind the deck: nearly this frame's alone)
  if (w < 0.57) { return 0.85; }
  return mix(select(0.1, 0.3, w < 0.7), 0.6, smoothstep(0.03, 1.5, length(mv)));
}
@group(0) @binding(29) var albOut: texture_storage_2d<rgba16float, write>;
fn albHistAt(uv: vec2f, size: vec2f) -> vec2f {
  let sp = uv * size;
  let t1 = floor(sp - 0.5) + 0.5;
  let f = sp - t1;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let t0 = (t1 - 1.0) / size;
  let t3 = (t1 + 2.0) / size;
  let t12 = (t1 + w2 / w12) / size;
  var c = vec2f(0.0);
  c += textureSampleLevel(albPrev, samp, vec2f(t0.x, t0.y), 0.0).rg * w0.x * w0.y;
  c += textureSampleLevel(albPrev, samp, vec2f(t12.x, t0.y), 0.0).rg * w12.x * w0.y;
  c += textureSampleLevel(albPrev, samp, vec2f(t3.x, t0.y), 0.0).rg * w3.x * w0.y;
  c += textureSampleLevel(albPrev, samp, vec2f(t0.x, t12.y), 0.0).rg * w0.x * w12.y;
  c += textureSampleLevel(albPrev, samp, vec2f(t12.x, t12.y), 0.0).rg * w12.x * w12.y;
  c += textureSampleLevel(albPrev, samp, vec2f(t3.x, t12.y), 0.0).rg * w3.x * w12.y;
  c += textureSampleLevel(albPrev, samp, vec2f(t0.x, t3.y), 0.0).rg * w0.x * w3.y;
  c += textureSampleLevel(albPrev, samp, vec2f(t12.x, t3.y), 0.0).rg * w12.x * w3.y;
  c += textureSampleLevel(albPrev, samp, vec2f(t3.x, t3.y), 0.0).rg * w3.x * w3.y;
  return c;
}

// A pixel's direction now (d0, the current camera's) as it was seen from the previous frame's camera:
// what lies at a finite depth [M] moved by the camera's displacement — parallax —, a near body's ground
// carried by the body's own rigid move (R4); the far sky by the turn alone
fn reprojDir(d0: vec3f, depth: f32) -> vec3f {
  if (depth >= 1e8) { return d0; }
  let P = d0 * depth;
  if (TA.cc.w > 0.5 && depth < abs(TA.drift.w)) {
    let rel = P - TA.cc.xyz;
    return normalize(TA.cc.xyz + TA.drift.xyz + vec3f(dot(rel, TA.m0.xyz), dot(rel, TA.m1.xyz), dot(rel, TA.m2.xyz)));
  }
  return normalize(P + TA.drift.xyz);
}
// the current camera's direction through a pixel (its centre + o [px])
fn pixelDir(p: vec2f, size: vec2u) -> vec3f {
  let ndc = vec2f(2.0 * p.x / f32(size.x) - 1.0, 1.0 - 2.0 * p.y / f32(size.y));
  return normalize(TA.fwd.xyz + ndc.x * TA.right.w * TA.up.w * TA.right.xyz + ndc.y * TA.right.w * TA.up.xyz);
}
// where a direction was in the previous frame's image (uv), or −1 behind it
fn prevUv(d: vec3f) -> vec2f {
  let zf = dot(d, TA.pFwd.xyz);
  if (zf <= 1e-3) { return vec2f(-1.0); }
  let xp = dot(d, TA.pRight.xyz) / (zf * TA.pRight.w * TA.pUp.w);
  let yp = dot(d, TA.pUp.xyz) / (zf * TA.pRight.w);
  return vec2f(0.5 * (xp + 1.0), 0.5 * (1.0 - yp));
}

// The camera's motion blur: each pixel smeared along the way its point moved on the image since the
// previous frame (reprojDir — the turn, the parallax, a near ground's move), over the shutter's share
// of it (TA.mb.x); 2–12 taps along it, centred. The craft (in the scene's colour since PLAN-J1 J1-5) by its own motion: sharp as
// the camera moves with it.
@compute @workgroup_size(8, 8)
fn motionBlur(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(dst);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let p = vec2f(gid.xy) + 0.5;
  var uvp = prevUv(reprojDir(pixelDir(p, size), moments[gid.y * size.x + gid.x].y));
  // (a moving mesh's pixel, the craft's — PLAN-J1 J1-5 —: by its own motion, not the ground's behind it)
  let mv = meshMotion(vec2i(gid.xy));
  if (mv.z > 0.5 && all(textureDimensions(motionTex) == size)) { uvp = (p - mv.xy) / vec2f(size); }
  let cur = textureLoad(src, vec2i(gid.xy), 0);
  if (uvp.x < 0.0) {
    textureStore(dst, gid.xy, cur);
    return;
  }
  // (the pixel's travel this frame [px], the shutter's share, at most 40 px)
  var v = (p - uvp * vec2f(size)) * TA.mb.x;
  let lv = length(v);
  if (lv < 0.75) {
    textureStore(dst, gid.xy, cur);
    return;
  }
  v *= min(lv, 40.0) / lv;
  let n = clamp(i32(ceil(min(lv, 40.0))), 2, 12);
  var acc = vec3f(0.0);
  let hi = vec2f(size) - 1.0;
  for (var i = 0; i < n; i++) {
    let f = (f32(i) + 0.5) / f32(n) - 0.5;
    let q = clamp(p + v * f, vec2f(0.0), hi);
    acc += textureLoad(src, vec2i(q), 0).rgb;
  }
  textureStore(dst, gid.xy, vec4f(acc / f32(n), cur.a));
}

@compute @workgroup_size(8, 8)
fn temporal(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(dst);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let cur = textureLoad(src, vec2i(gid.xy), 0);
  // (a moving mesh's motion here — z 1 by it, 2 none —; w 1: the craft's own pixel, drawn into the scene before this pass
  // (PLAN-J1 J1-5 — ship.wgsl composeSurface): whole this frame, unjittered, its history by its own motion, no ground albedo)
  let mv = meshMotion(vec2i(gid.xy));
  let craft = mv.w > 0.5 && all(textureDimensions(motionTex) == size);
  // (RASTER_DETAIL — R.f.z —: this pixel's ground albedo, kept beside the history for the next frame — resampled as it is)
  let aCur = select(0.0, rasterAlb(moments[gid.y * size.x + gid.x].x), R.f.z > 0.5 && R.f.y > 0.5 && !craft);
  textureStore(albOut, gid.xy, vec4f(aCur, select(0.0, 1.0, aCur > 0.0), 0.0, 0.0));
  // (and its accumulated albedo, once the history gives one — below: written over the line above)
  var aAcc = aCur;
  if (TA.k.y < 0.5) {
    textureStore(dst, gid.xy, cur);
    return;
  }
  let W = size.x;
  // (the camera held: the craft's pixels, and those it covered the frame before, this frame's own — the held history keeps
  // where it was)
  if (TA.k.y > 1.5 && (craft || (all(textureDimensions(motionPrevTex) == size) && meshMotionPrev(vec2i(gid.xy)).w > 0.5))) {
    textureStore(dst, gid.xy, vec4f(cur.rgb, 1.0));
    return;
  }
  if (TA.k.y > 1.5) {
    // the camera held after moving: the history where it was (the same pixel); a pixel the refinement has
    // drawn since the hand-over began (mb.z) takes over by its samples against the history's weight,
    // fading (mb.y) — the realtime rays before are in the history already
    let h = textureLoad(addTex, vec2i(gid.xy), 0);
    let idx = gid.y * W + gid.x;
    var c = h.rgb * TA.k.x;
    var n = h.a;
    // (the last realtime frame's stars — the camera has not moved — where the refinement has not drawn its own)
    var a = 0.0;
    if (stamps[idx] >= bitcast<u32>(TA.mb.z)) {
      let nc = accum[idx].a;
      let nh = h.a * TA.mb.y;
      a = nc / max(nc + nh, 1e-6);
      c = mix(c, cur.rgb, a);
      n = nh + nc;
    }
    c += (1.0 - a) * starsAt(idx) * TA.k.x;
    textureStore(dst, gid.xy, vec4f(kept16(c), n));
    return;
  }
  let block = max(R.u.x & 0xffu, 1u);
  // where this pixel's direction was in the previous frame
  let d0 = pixelDir(vec2f(gid.xy) + 0.5, size);
  // (what the pixel shows at a finite depth — a planet's ground under the ship — seen from where the
  // camera was: parallax; the far sky by the turn alone. A pixel reconstructed between rays takes the
  // nearest depth of the fresh samples around it — its own is a frame or more old (UE4's closest depth) —,
  // where a near body's ground is reprojected)
  let isFresh = block <= 1u || stamps[gid.y * W + gid.x] >= R.u.w || craft;
  var depth = moments[gid.y * W + gid.x].y;
  // (a pixel of the raster's — shaded this frame, RASTER_MARK, or left and rebuilt, RASTER_STALE —: its depth is its own,
  // exact at every pixel, and its outline a pixel's; the block's scale is the traced rays')
  let mxp = moments[gid.y * W + gid.x].x;
  // (R.f.y: the raster's rate this frame, 0 without it — marks from before it stopped are not this frame's)
  let rasterPx = R.f.y > 0.5 && (mxp > 1e29 || (R.f.y > 1.5 && mxp < -2.5 && mxp > -3.5));
  if (!isFresh && TA.cc.w > 0.5 && !rasterPx) {
    let stp = i32(max(block / 2u, 1u));
    let hiD = vec2i(size) - 1;
    var dn = 3e38;
    for (var j = -1; j <= 1; j++) {
      for (var i = -1; i <= 1; i++) {
        let qp = clamp(vec2i(gid.xy) + vec2i(i, j) * stp, vec2i(0), hiD);
        let qi = u32(qp.y) * W + u32(qp.x);
        if (stamps[qi] >= R.u.w) { dn = min(dn, moments[qi].y); }
      }
    }
    if (dn < 3e38) { depth = dn; }
  }
  let d = reprojDir(d0, depth);
  let zf = dot(d, TA.pFwd.xyz);
  var alpha = 1.0;
  var hist = cur.rgb;
  var nOut = 0.0;
  // (the near body's ground: drawn afresh — or, the camera carried rigidly with it, where it was: the same
  // pixel — its ridges' edge too: a pixel by the ground (3×3) is carried, or the sky and the ground took
  // it in turn, one clamped, the other not: a checkerboard along the skyline)
  let ground = TA.drift.w != 0.0 && depth < abs(TA.drift.w) && TA.cc.w < 0.5;
  var byGround = ground;
  if (TA.drift.w < 0.0 && !ground) {
    let H = size.y;
    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) {
        let q = clamp(vec2i(gid.xy) + vec2i(dx, dy), vec2i(0), vec2i(i32(W) - 1, i32(H) - 1));
        byGround = byGround || moments[u32(q.y) * W + u32(q.x)].y < -TA.drift.w;
      }
    }
  }
  let carried = byGround && TA.drift.w < 0.0 && !craft;
  // (a moving mesh's pixel — a car, a blade, the craft: its history where its own point was, by its motion, not where the ground's
  // was — mv above)
  // (the raster's own image only — an offline render's target is another size)
  let moved = mv.z > 0.5 && all(textureDimensions(motionTex) == size);
  if ((zf > 1e-3 && !ground) || carried || moved) {
    var uv = prevUv(d);
    if (carried) { uv = (vec2f(gid.xy) + 0.5) / vec2f(size); }
    if (moved) { uv = (vec2f(gid.xy) + 0.5 - mv.xy) / vec2f(size); }
    // (the history from under the cockpit's mask — mask.wgsl −1: not traced since it came on, the cabin there — is
    // stale: a fast roll carries the world out from behind the frame onto it; this frame's rays alone there)
    let up = vec2u(clamp(uv * vec2f(size), vec2f(0.0), vec2f(size) - 1.0));
    let mx = moments[up.y * W + up.x].x;
    let underCabin = mx < -0.5 && mx > -1.5;
    // (where a moving mesh was the frame before and is not now: disoccluded, no history)
    // (and a car its loop took back — z 2 —: none either)
    let left = (!moved && all(textureDimensions(motionPrevTex) == size) && meshMotionPrev(vec2i(up)).z > 0.5) || mv.z > 1.5;
    // (and a mobile surface not there the frame before, or one a new publication brought or took — its identity —: none)
    let idW = select(1.0, identityKept(vec2i(gid.xy), vec2i(up), moved), all(textureDimensions(identTex) == size));
    let same = idW > 0.0;
    let inside = all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0)) && (!underCabin || (craft && mv.w < 0.9)) && !left;
    if (inside && !same) {
      atomicAdd(&idRejects[0], 1u);
      atomicAdd(&idRejects[2], 1u);
    }
    if (inside && same && idW < 1.0) {
      atomicAdd(&idRejects[4], 1u);
      atomicAdd(&idRejects[6], 1u);
    }
    if (inside && same) {
      hist = historyAt(uv, vec2f(size)) * TA.k.x;
      // (the ground's detail: the history's colour is its pixels' albedo resampled — blurred as it is —, swapped for the
      // pixel's accumulated one: its jittered reads blended over a few frames (ALB_ALPHA), sharp and antialiased — the texture
      // as a converged view's, the light the history's. Only where the albedo history is whole there — its coverage 1: not at a
      // silhouette, the sky's pixels none —, written with this history — TA.mb.w)
      // (not where the ground is carried with a held camera — the same pixel, unclamped, α 0.1: nothing resampled, nothing to
      // sharpen, and the swap's feedback there ran away — the paused view black, white crosses over it)
      if (TA.mb.w > 0.5 && aCur > 0.0 && !carried) {
        let ah = albHistAt(uv, vec2f(size));
        if (ah.y > 0.97 && ah.y < 1.03 && ah.x > 0.0) {
          let aH = ah.x / ah.y;
          aAcc = mix(aH, aCur, ALB_ALPHA);
          hist *= albSwap(aAcc, aH);
        }
      }
      // the range of the current frame around the pixel, at the block's scale (mean ± g σ, YCoCg of the
      // tone-mapped values; the fresh samples' alone, R2's suggestion, read the stamps nine times more for
      // +0.3 ms and nothing measurable)
      // (a sky disc's rectangle — the Sun's, the Moon's —: a ray a pixel, its range a pixel's; the sky round it, its range the sky's alone:
      // four or eight pixels off, the disc let its own light of the frame before stay where it no longer was — 27 Dec 2026)
      let ofDisc = mxp > 1e29 && depth > 9e7;
      let st = select(i32(max(block / 2u, 1u)), 1, rasterPx || craft || ofDisc);
      let hi = vec2i(size) - 1;
      var m1 = vec3f(0.0);
      var m2 = vec3f(0.0);
      var ws = 0.0;
      for (var j = -1; j <= 1; j++) {
        for (var i = -1; i <= 1; i++) {
          let qp = clamp(vec2i(gid.xy) + vec2i(i, j) * st, vec2i(0), hi);
          // (the range at this pixel's albedo: its neighbours' texture is theirs — RASTER_DETAIL)
          let sw = select(1.0, albSwap(aAcc, rasterAlb(moments[u32(qp.y) * W + u32(qp.x)].x)), aAcc > 0.0);
          let q = rgbToYcocg(tmFwd(textureLoad(src, qp, 0).rgb * sw));
          m1 += q;
          m2 += q * q;
          ws += 1.0;
        }
      }
      // (by a disc: its body's neighbours left out, the range made again without them — apart from the loop above: a test in it cost every
      // pixel of the image, 0.7 ms at 1080p on an M1)
      if (st > 1 && nearDisc(gid.xy, u32(st))) {
        m1 = vec3f(0.0);
        m2 = vec3f(0.0);
        ws = 0.0;
        for (var n = 0; n < 9; n++) {
          let qp = clamp(vec2i(gid.xy) + (vec2i(n % 3, n / 3) - 1) * st, vec2i(0), hi);
          if (discBody(u32(qp.y) * W + u32(qp.x))) { continue; }
          let q = rgbToYcocg(tmFwd(textureLoad(src, qp, 0).rgb));
          m1 += q;
          m2 += q * q;
          ws += 1.0;
        }
        ws = max(ws, 1.0);
      }
      m1 /= ws;
      var sd = sqrt(max(m2 / ws - m1 * m1, vec3f(0.0)));
      // (a raster pixel left this frame at 1 in 8 or 16: its range from the fresh samples alone round it — this frame's
      // shading, not the blur rebuilt between them, which would pull a sharp history towards itself —, a little wider for
      // their fewness; none fresh enough near: the box above)
      if (rasterPx && mxp < -2.5 && R.f.y > 6.0) {
        var f1 = vec3f(0.0);
        var f2 = vec3f(0.0);
        var fc = 0.0;
        for (var j = -2; j <= 2; j++) {
          for (var i = -2; i <= 2; i++) {
            let qp = clamp(vec2i(gid.xy) + vec2i(i, j), vec2i(0), hi);
            let qi = u32(qp.y) * W + u32(qp.x);
            if (moments[qi].x < 1e29 || stamps[qi] < R.u.w) { continue; }
            let q = rgbToYcocg(tmFwd(textureLoad(src, qp, 0).rgb * albSwap(aAcc, rasterAlb(moments[qi].x))));
            f1 += q;
            f2 += q * q;
            fc += 1.0;
          }
        }
        if (fc >= 2.0) {
          m1 = f1 / fc;
          sd = sqrt(max(f2 / fc - m1 * m1, vec3f(0.0))) * 1.25 + vec3f(0.01);
        }
      }
      let h = rgbToYcocg(tmFwd(hist));
      let g = TA.fwd.w;
      // a ray landed on this pixel this frame, or it was reconstructed between rays
      let fresh = block <= 1u || stamps[gid.y * W + gid.x] >= R.u.w || craft;
      // (the history's accumulated weight, capped: α = w / (n + w) — a pixel's first samples count fully,
      // then less and less, down to 1 / (n_max + 1); between rays w is small: the history kept)
      // (the raster's ground — its least α RASTER_LITE_ALPHA, a third: the history antialiases, it does not carry the
      // image, smeared under the motion near — taken down towards 1/16 where its point barely moves on the image: the far
      // ground near the horizon, under 0.3 px a frame, aliasing at its grazing angle — a row of pixels hundreds of metres of
      // fields, every sub-pixel move of the view changing what a whole row shows — averaged over ~16 frames, not 3; moving
      // over 1.5 px a frame, the third again — docs/progress/HORIZON-FLICKER.md)
      var aMin = TA.k.z;
      // (the craft — PLAN-J1 J1-5 —: its own antialiasing (4× MSAA), unjittered: the history steadies it, it adds no detail — its
      // resampling each frame would soften it; this frame's half at least)
      if (craft) { aMin = select(max(aMin, CRAFT_ALPHA), craftAlpha(mv.w, mv.xy), mv.w < 0.9); }
      if (rasterPx && aMin > RASTER_FAR_ALPHA && (u32(R.f.w) & 2u) != 0u) {
        let mv = length(uv * vec2f(size) - (vec2f(gid.xy) + 0.5));
        aMin = mix(RASTER_FAR_ALPHA, aMin, smoothstep(0.3, 1.5, mv));
      }
      let nMax = 1.0 / max(aMin, 1e-3) - 1.0;
      // (a publication's change — identityKept —: the history's weight cut)
      var nPrev = clamp(textureSampleLevel(addTex, samp, uv, 0.0).a, 0.0, nMax) * idW;
      let w = select(TA.k.w, 1.0, fresh);
      if (carried) {
        // (the ground carried with the camera: its history exact — not clamped to this frame's range, which
        // follows the ridges one ray march finds this frame; refined over ~10 frames: steady. Every pixel
        // alike: the ones between rays, taking half as much, lagged the light a quarter behind — a checkerboard)
        // (J2-6, one long history: the upsampling's — this pass's carried ground at TA.m2.w at least)
        alpha = max(0.1, TA.m2.w);
        nOut = nPrev;
      } else {
        // (clipped towards the mean, not clamped per channel — Salvi —; far outside the range — a
        // disocclusion, a change —, the history's weight cut)
        let lo = m1 - g * sd;
        let hb = m1 + g * sd;
        let dv = h - m1;
        let ext = max(hb - m1, vec3f(1e-5));
        let k = max(max(abs(dv.x) / ext.x, abs(dv.y) / ext.y), abs(dv.z) / ext.z);
        let hc = select(h, m1 + dv / k, k > 1.0);
        if (k > 2.0) { nPrev *= 0.25; }
        hist = tmInv(ycocgToRgb(clamp(hc, lo, hb)));
        alpha = w / (nPrev + w);
        nOut = min(nPrev + w, nMax);
      }
    }
  }
  // (this frame's colour brought to the accumulated albedo too — its own is this frame's jittered read)
  var c = mix(max(hist, vec3f(0.0)), cur.rgb * albSwap(aAcc, aCur), alpha);
  // (a non-finite colour — the history's or the swap's — never kept: it would spread through the history's filter, a cross a
  // frame)
  // (by the exponent's bits: a fast-math compiler may drop c != c)
  if (any((bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u)) || any(abs(c) > vec3f(6e4))) { c = cur.rgb; }
  if (aAcc > 0.0 && aAcc <= 1.0) { textureStore(albOut, gid.xy, vec4f(aAcc, 1.0, 0.0, 0.0)); }
  // (the alpha: the history's weight — the variance the refining passes keep there is not needed while it moves)
  textureStore(dst, gid.xy, vec4f(c, nOut));
}

// The occlusion depth [M] the raster passes test against (the astronaut, the grass, the stones, the vessels, the
// station, the Endurance), at full resolution, written each frame after the temporal pass — moments.y stays the
// depth of field's and the reprojection's. A pixel a ray landed on (or every pixel: one ray each, the refinement
// keeping the nearest of its samples — trace.wgsl), its own depth; one reconstructed between the rays, the
// nearest of the fresh samples that enclose it — the block lattice's four (the resolve's bilinear corners). Its
// own was traced one to b² − 1 frames ago: the ground or the sky behind a trunk that now covers it, and the
// grass 14 m away passed in front of the trunk. (Conservative: the grass may go a block short of a trunk's
// edge, where the colour is reconstructed from the trunk's rays anyway.)
// And the clouds before it (the cloud pass's half-size texels after their history — docs/PLAN-NUAGES-AAA.md N1 —; a 1 × 1 of
// nothing when the pass did not draw this frame): where they cover the pixel more than half, their distance — an airliner, a
// wingman, a contrail behind a cumulus hidden by it, as the traced image already shows the cloud before what lies there.
/** A pixel of the raster's ground by its mark: shaded this frame (RASTER_MARK), or left and rebuilt (RASTER_STALE, −3). */
fn ofRaster(mark: f32) -> bool { return mark > 1e29 || (mark < -2.5 && mark > -3.5); }
@group(0) @binding(24) var<storage, read_write> sceneDepth: array<f32>;
@group(0) @binding(47) var occCloudA: texture_2d<f32>; // light, cover
@group(0) @binding(48) var occCloudB: texture_2d<f32>; // distance, bound, depth [M]
@compute @workgroup_size(8, 8)
fn occlusion(@builtin(global_invocation_id) gid: vec3u) {
  let W = R.u.x >> 16u;
  let H = arrayLength(&sceneDepth) / max(W, 1u);
  if (gid.x >= W || gid.y >= H) { return; }
  let idx = gid.y * W + gid.x;
  let block = max(R.u.x & 0xffu, 1u);
  var depth = moments[idx].y;
  // (the raster's ground has a depth of its own at every pixel; its neighbours' is no bound for the sky beside it — 26 Dec 2026: along the
  // horizon, blocks of sky stood at the trees' 1 500 m, a launch's flames lit them, what flies far off behind was hidden there)
  if (block > 1u && stamps[idx] < R.u.w && !ofRaster(moments[idx].x)) {
    let size = vec2u(W, H);
    let off = vec2i(i32(R.u.y & 0xffu), i32(R.u.z));
    let nb = vec2i((size + block - 1u) / block);
    let b0 = vec2i(floor((vec2f(gid.xy) + 0.5 - (vec2f(off) + 0.5)) / f32(block)));
    let maxP = vec2i(size) - 1;
    var dn = 3e38;
    for (var j = 0; j <= 1; j++) {
      for (var i = 0; i <= 1; i++) {
        let q = vec2u(min(clamp(b0 + vec2i(i, j), vec2i(0), nb - 1) * i32(block) + off, maxP));
        let qi = q.y * W + q.x;
        if (stamps[qi] >= R.u.w && !ofRaster(moments[qi].x)) { dn = min(dn, moments[qi].y); }
      }
    }
    // (none fresh — the first frames after a jump —: its own, as before)
    if (dn < 3e38) { depth = dn; }
  }
  let cn = vec2i(textureDimensions(occCloudA));
  let cq = clamp(vec2i(gid.xy / 2u), vec2i(0), cn - 1);
  let cA = textureLoad(occCloudA, cq, 0).a;
  let cZ = textureLoad(occCloudB, cq, 0).z;
  if (cA > 0.5 && cZ > 0.0) { depth = min(depth, cZ); }
  sceneDepth[idx] = depth;
}

// The cloud pass's history (docs/PLAN-NUAGES-AAA.md N1b — trace.wgsl clouds writes cloudCur, its half-size buffers): each
// texel's clouds where they were in the previous frame — reprojected with **their own** distance (the cloud's, not the
// ground's: no smear of a cumulus over the valley behind it under parallax), the history clamped to the 3 × 3 of this
// frame's texels round it (premultiplied light and cover: a cloud uncovered or gone is not dragged), 15 % of this frame's
// mixed in. Light and cover premultiplied; the distances, this frame's. CT.x: the history valid (0: this frame copied).
@group(0) @binding(40) var cloudCurA: texture_2d<f32>;
@group(0) @binding(41) var cloudCurB: texture_2d<f32>;
@group(0) @binding(42) var cloudHistA: texture_2d<f32>;
@group(0) @binding(43) var cloudHistB: texture_2d<f32>;
@group(0) @binding(44) var cloudDstA: texture_storage_2d<rgba32float, write>;
@group(0) @binding(45) var cloudDstB: texture_storage_2d<rgba32float, write>;
@group(0) @binding(46) var<uniform> CT: vec4f;
// (a non-finite light — a texel without cover may hold one — never premultiplied into the history: by the exponent's bits, a
// fast-math compiler may drop x != x)
fn cloudFinite(c: vec4f) -> bool { return !any((bitcast<vec4u>(c) & vec4u(0x7f800000u)) == vec4u(0x7f800000u)); }
fn cloudLoad(t: texture_2d<f32>, q: vec2i) -> vec4f {
  let a = textureLoad(t, q, 0);
  if (!cloudFinite(a) || a.a <= 0.0) { return vec4f(0.0, 0.0, 0.0, max(select(0.0, a.a, cloudFinite(a)), 0.0)); }
  return a;
}
@compute @workgroup_size(8, 8)
fn cloudTemporal(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(cloudCurA);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let p = vec2i(gid.xy);
  // (Q5, VIPER C2 — CT.y the march amortised, CT.z this frame's checker: a texel in four marched; a texel not marched this
  // frame keeps its last march in the buffer, stale: it is rebuilt from the history, bounded by its marched neighbours)
  let diagonal = CT.y > 1.5;
  let amort = CT.y > 0.5 && !diagonal;
  let odd = ((p.x ^ p.y ^ i32(CT.z+0.5)) & 1) != 0;
  let skip = (diagonal && odd) || (amort && (p.x & 1) + 2 * (p.y & 1) != i32(CT.z + 0.5));
  // The sparse lattice is spaced two texels apart. Never sample stale
  // lanes, including at a clamped border or when reconstructing motion.
  let phase = i32(CT.z + 0.5);
  let parity = vec2i(phase & 1, phase >> 1);
  let offset = (p & vec2i(1)) ^ parity;
  let hiCur = vec2i(textureDimensions(cloudCurA)) - 1;
  var cur = vec4f(0.0);
  var b = vec4f(-1.0);
  var cMax = vec3f(0.0);
  // One gather supplies reconstruction, clipping bounds and variance.
  // Never read a previous frame's raw lane. Only the nearest fresh
  // neighbours participate in hole filling, the wider ring only in bounds.
  let history = CT.x > 0.5 && TA.k.y > 0.5;
  var lo = vec4f(1e30);
  var up = vec4f(-1e30);
  var m1 = vec4f(0.0);
  var m2 = vec4f(0.0);
  var nb = 0.0;
  if (!history && !skip) {
    let a = cloudLoad(cloudCurA,p);
    cur = vec4f(a.rgb*a.a,a.a);
    cMax = a.rgb;
    b = textureLoad(cloudCurB,p,0);
  } else {
    let stride = select(1, 2, amort);
    let begin = select(vec2i(-1), offset - vec2i(2), amort);
    let radius = select(offset,vec2i(1),diagonal);
    var count = 0.0;
    var best = -1.0;
    var depthAt = p;
    for (var j = begin.y; j <= stride; j += stride) {
      for (var i = begin.x; i <= stride; i += stride) {
        let qq = p + vec2i(i,j);
        if (any(qq < vec2i(0)) || any(qq > hiCur)) { continue; }
        if (diagonal && ((qq.x ^ qq.y ^ phase) & 1) != 0) { continue; }
        let a = cloudLoad(cloudCurA,qq);
        let q = vec4f(a.rgb*a.a,a.a);
        lo = min(lo,q);
        up = max(up,q);
        m1 += q;
        m2 += q*q;
        nb += 1.0;
        let fill = select(i==0 && j==0, abs(i)<=radius.x && abs(j)<=radius.y, skip);
        if (fill || a.a > 0.25) { cMax = max(cMax,a.rgb); }
        if (fill) {
          cur += q;
          count += 1.0;
          if (a.a > best) { best = a.a; depthAt = qq; }
        }
      }
    }
    cur /= max(count,1.0);
    if (count > 0.0) { b = textureLoad(cloudCurB,depthAt,0); }
  }
  var out = cur;
  var bOut = b;
  if (history && nb > 0.0) {
    // (the cloud's distance [M], else far: the sky's turn alone)
    let depth = select(1e9, b.z, b.z > 0.0 && cur.a > 0.0);
    let uv = prevUv(reprojDir(pixelDir(vec2f(gid.xy) + 0.5, size), depth));
    if (all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0))) {
      let h = uv * vec2f(size) - 0.5;
      let i0 = vec2i(floor(h));
      let f = h - floor(h);
      let hi = vec2i(size) - 1;
      var hist = vec4f(0.0);
      // (the history's distances — the cloud's along the ray, its depth —, weighted by its light: what its colour is the light of)
      var hz = vec3f(0.0);
      var hw = 0.0;
      for (var j = 0; j < 4; j++) {
        let o = vec2i(j & 1, j >> 1);
        let q = clamp(i0 + o, vec2i(0), hi);
        let a = cloudLoad(cloudHistA, q);
        let wb = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
        hist += wb * vec4f(a.rgb * a.a, a.a);
        let hb = textureLoad(cloudHistB, q, 0);
        let wl = wb * a.a * dot(a.rgb, vec3f(0.2126, 0.7152, 0.0722));
        if (hb.x > 0.0 && hb.z > 0.0 && wl > 0.0) {
          // (z: where its light comes from — Q5 C11 —, the distance the air before it is read at)
          hz += wl * vec3f(hb.xz, select(hb.x, hb.w, hb.w > 0.0));
          hw += wl;
        }
      }
      // (the bounds the 3 × 3's spread — its mean ± 1.25 σ — inside its extremes: a far storm's march is sparse spikes, a
      // tower's core met by one jittered sample in a few frames; min–max let the history hold every spike and grow it in
      // blocks — white squares —, as the image's own history rejects them)
      let mu = m1 / max(nb, 1.0);
      let sg = sqrt(max(m2 / max(nb, 1.0) - mu * mu, vec4f(0.0)));
      // (amortised, the box of the fewer marched texels widened a little — two σ —: a texel's history not cut to one neighbour)
      let ks = select(1.25, 1.65, amort);
      let hc = clamp(hist, max(lo, mu - ks * sg), min(up, mu + ks * sg));
      // (a marched texel's new march weighed a little more when a texel is marched one frame in four — 0.35 left the veils noisy)
      // For a diagonal hole blend a little of the current cross into
      // history. Newly uncovered sky must not borrow a dense old cloud.
      // An isolated stochastic hit is not a disocclusion. React quickly
      // only if the fresh neighbourhood confirms the coverage change.
      let delta = cur.a-hist.a;
      let agreement = (mu.a-hist.a)*sign(delta);
      let changed = smoothstep(0.14,0.65,abs(delta))*smoothstep(0.12,0.48,agreement);
      let fresh = select(select(select(0.15, CT.w, amort), 0.0, skip),
        mix(select(0.16,0.06,skip),0.72,changed),diagonal);
      // Suppress isolated bright hits only inside a continuous cloud.
      // Keep coverage, the silhouette and disocclusions at native precision.
      let interior = select(0.0, 0.66*smoothstep(0.72,0.96,lo.a), amort || diagonal);
      let freshRgb = mix(cur.rgb, min(cur.rgb,mu.rgb + sg.rgb), interior);
      // A single jittered hit can fill an entire low-sample interval.
      // Share premultiplied light and opacity together within the current
      // footprint. Back off at silhouettes and at disocclusions.
      let support = (1.0-smoothstep(0.10,0.42,sg.a)) * (1.0-changed);
      let spatial = select(0.0, select(0.35,0.54,amort)*support, diagonal || amort);
      let sampleNow = mix(vec4f(freshRgb,cur.a),mu,spatial);
      out = mix(hc, sampleNow, fresh);
      // (the cloud's distance and depth averaged as its light is — each frame's texel meets the near base of a storm or, through a
      // gap, a far tower's sunlit side: their light averaged with the near one's distance, the far light composited as if near,
      // through little air — white squares; the reference's average is of the two seen through their own air)
      let wH = (1.0 - fresh) * dot(hc.rgb, vec3f(0.2126, 0.7152, 0.0722));
      let wC = fresh * dot(sampleNow.rgb, vec3f(0.2126, 0.7152, 0.0722));
      if (hw > 0.0 && wH > 0.0) {
        let hzm = hz / hw;
        let curOk = !skip && b.x > 0.0 && b.z > 0.0 && wC > 0.0;
        let zc = select(hzm, vec3f(b.xz, select(b.x, b.w, b.w > 0.0)), curOk);
        let z = (wH * hzm + select(0.0, wC, curOk) * zc) / (wH + select(0.0, wC, curOk));
        bOut = vec4f(z.x, b.y, z.y, z.z);
      }
    }
  }
  // (the light and the cover clamped apart: a bright neighbour's light — a sunlit wisp far off, a few % of cover — over the cover of
  // a dense one: their ratio, the colour, blown to white squares in a storm; held to the brightest colour of the 3 × 3's texels
  // that are covered — over a quarter —, or its own)
  let col = select(vec3f(0.0), min(out.rgb / max(out.a, 1e-6), cMax), out.a > 1e-6);
  textureStore(cloudDstA, p, vec4f(col, out.a));
  textureStore(cloudDstB, p, bOut);
}

// Temporal upsampling (TAAU): the realtime image rendered under the canvas (its render scale) accumulated at the canvas's
// own resolution — each of this frame's samples put where its ray went (the raster's Halton jitter, the rays' Gaussian —
// trace.wgsl rasterJitter, gaussJitter: the same hashes), weighed by its distance to the output pixel's centre, into a
// canvas-sized history reprojected as the native one is (reprojDir); that history clipped to the range of the native
// temporal result about it (lowTex: its 3 × 3 — what the reconstruction trusts, so no ghost outlives it). The native
// result upscaled where there is no history (a jump, a disocclusion, the cockpit's mask). dst: the history (no stars);
// upOut: the image the display shows (the stars splatted over it).
struct Taau {
  s: vec4f, // x: the native result's weight a frame, y: the samples' kernel σ on water [render px], z: elsewhere, w: the history valid (1)
  u: vec4u, // x: this frame's stamp, y: the raster's jitter Halton's (1), z: the stars splatted this frame (1), w: J2-6 — the
            // upsampling's own least α (an f32's bits) when the native pass keeps a short history, 0 shared (TA.k.z)
};
@group(0) @binding(25) var lowTex: texture_2d<f32>;
@group(0) @binding(26) var upOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(27) var<uniform> TU: Taau;
fn taauPcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn taauHalton(i: u32, b: u32) -> f32 {
  var f = 1.0;
  var r = 0.0;
  var n = i;
  while (n > 0u) {
    f /= f32(b);
    r += f * f32(n % b);
    n /= b;
  }
  return r;
}
// where this frame's ray through render pixel q went, from its centre [render px] (trace.wgsl: main, shade)
fn taauJitter(q: vec2u, raster: bool) -> vec2f {
  if (raster && TU.u.y != 0u) {
    let i = TU.u.x % 16u + 1u;
    return vec2f(taauHalton(i, 2u), taauHalton(i, 3u)) - 0.5;
  }
  let h = taauPcg(q.x ^ taauPcg(q.y ^ taauPcg(TU.u.x)));
  let u = vec2f(f32(h >> 8u), f32(taauPcg(h) >> 8u)) * (1.0 / 16777216.0);
  let rad = 0.42 * sqrt(-2.0 * log(max(u.x, 1e-7)));
  return rad * vec2f(cos(6.28318531 * u.y), sin(6.28318531 * u.y));
}
// the native result upscaled (Catmull–Rom, 9 bilinear taps)
fn lowAt(uv: vec2f, size: vec2f) -> vec3f {
  let sp = uv * size;
  let t1 = floor(sp - 0.5) + 0.5;
  let f = sp - t1;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let t0 = (t1 - 1.0) / size;
  let t3 = (t1 + 2.0) / size;
  let t12 = (t1 + w2 / w12) / size;
  var c = vec3f(0.0);
  c += textureSampleLevel(lowTex, samp, vec2f(t0.x, t0.y), 0.0).rgb * w0.x * w0.y;
  c += textureSampleLevel(lowTex, samp, vec2f(t12.x, t0.y), 0.0).rgb * w12.x * w0.y;
  c += textureSampleLevel(lowTex, samp, vec2f(t3.x, t0.y), 0.0).rgb * w3.x * w0.y;
  c += textureSampleLevel(lowTex, samp, vec2f(t0.x, t12.y), 0.0).rgb * w0.x * w12.y;
  c += textureSampleLevel(lowTex, samp, vec2f(t12.x, t12.y), 0.0).rgb * w12.x * w12.y;
  c += textureSampleLevel(lowTex, samp, vec2f(t3.x, t12.y), 0.0).rgb * w3.x * w12.y;
  c += textureSampleLevel(lowTex, samp, vec2f(t0.x, t3.y), 0.0).rgb * w0.x * w3.y;
  c += textureSampleLevel(lowTex, samp, vec2f(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  c += textureSampleLevel(lowTex, samp, vec2f(t3.x, t3.y), 0.0).rgb * w3.x * w3.y;
  return max(c, vec3f(0.0));
}
// (the render pixels round an 8 × 8 group, read once for its 64 pixels, whose 3 × 3 are the same ones over and over: the canvas is
// finer than the render — the pass runs only then —, so a group's pixels span 8 render pixels at most, 10 with their neighbours)
const TAAU_SIDE = 10;
const TAAU_CELLS = 100u;
// the native result in YCoCg of its tone-mapped values, the depth
var<workgroup> taauNear: array<vec4f, TAAU_CELLS>;
// this frame's sample, 1 where it was drawn this frame
var<workgroup> taauSample: array<vec4f, TAAU_CELLS>;
// where its ray went, from the pixel's centre [render px]
var<workgroup> taauOff: array<vec2f, TAAU_CELLS>;
fn taauFill(e: u32, first: vec2i, last: vec2i, hi: vec2i, W: u32) {
  let at = first + vec2i(i32(e) % TAAU_SIDE, i32(e) / TAAU_SIDE);
  if (e >= TAAU_CELLS || any(at > last)) { return; }
  let q = clamp(at, vec2i(0), hi);
  let qi = u32(q.y) * W + u32(q.x);
  let m = moments[qi];
  let fresh = stamps[qi] == TU.u.x;
  taauNear[e] = vec4f(rgbToYcocg(tmFwd(textureLoad(lowTex, q, 0).rgb)), m.y);
  taauSample[e] = vec4f(textureLoad(src, q, 0).rgb, select(0.0, 1.0, fresh));
  if (fresh) { taauOff[e] = taauJitter(vec2u(q), m.x > 1e29); }
}
@compute @workgroup_size(8, 8)
fn taau(@builtin(global_invocation_id) gid: vec3u, @builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_index) li: u32) {
  let size = textureDimensions(upOut);
  let rs = textureDimensions(src);
  let W = rs.x;
  let g0 = vec2f(wid.xy * 8u) + 0.5;
  let hiR = vec2i(rs) - 1;
  let first = clamp(vec2i(floor(g0 / vec2f(size) * vec2f(rs))), vec2i(0), hiR) - 1;
  let last = clamp(vec2i(floor((g0 + 7.0) / vec2f(size) * vec2f(rs))), vec2i(0), hiR) + 1;
  taauFill(li, first, last, hiR, W);
  taauFill(li + 64u, first, last, hiR, W);
  workgroupBarrier();
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let o = vec2f(gid.xy) + 0.5;
  let uvO = o / vec2f(size);
  // (the output pixel's centre on the render grid)
  let c = uvO * vec2f(rs);
  // (within what the group read, whichever way the two roundings go)
  let base = clamp(vec2i(floor(c)), first + 1, last - 1);
  // this frame's samples about it, each where its ray went; the native result's range there
  var sum = vec3f(0.0);
  var wsum = 0.0;
  var m1 = vec3f(0.0);
  var m2 = vec3f(0.0);
  // (the kernel wider on water — the raster's mark 4 + a, trace.wgsl rasterMark —: the sea's glints, rasant far off, under-filtered
  // at σ 0.5 — grainier than the reference, 1.33 of its sharpness; 0.7 there, 1.05 — the land's kept sharp — Q6d)
  let water = moments[u32(base.y) * W + u32(base.x)].x > 3.5e30;
  let sg = select(TU.s.z, TU.s.y, water);
  let inv2s2 = 0.5 / (sg * sg);
  var dn = 3e38;
  // (a moving mesh's pixel: by its motion — the internal image's, scaled to this one; w 1 the craft's — PLAN-J1 J1-5 —, drawn whole
  // this frame and unjittered: its pixels about it this frame's samples, at their centres)
  let md = vec2f(textureDimensions(motionTex));
  let mv = meshMotion(vec2i(o * md / vec2f(size)));
  let craft = mv.w > 0.5 && all(textureDimensions(motionTex) == rs);
  // (the craft's inside: its surfaces' point in the pixel this frame — ship.wgsl fineIn)
  let fine = craft && mv.w < 0.9;
  let ci = TU.u.x % 16u + 1u;
  let craftOff = select(vec2f(0.0), vec2f(taauHalton(ci, 2u), taauHalton(ci, 3u)) - 0.5, fine);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let q = clamp(base + vec2i(i, j), vec2i(0), hiR);
      let cell = base + vec2i(i, j) - first;
      let e = u32(cell.y * TAAU_SIDE + cell.x);
      let near = taauNear[e];
      m1 += near.xyz;
      m2 += near.xyz * near.xyz;
      dn = min(dn, near.w);
      let s = taauSample[e];
      if (s.w > 0.5 || craft) {
        let pos = vec2f(q) + 0.5 + select(taauOff[e], craftOff, craft);
        let d = pos - c;
        let w = exp(-dot(d, d) * inv2s2);
        sum += w * s.rgb;
        wsum += w;
      }
    }
  }
  let bi = u32(base.y) * W + u32(base.x);
  // (the nearest depth about it — UE4's closest depth —: an outline's pixel carried with the ridge, not the far ground behind)
  let depth = dn;
  let mx = moments[bi].x;
  let underCabin = mx < -0.5 && mx > -1.5;
  // (the history where this pixel's point was: as the native pass finds it — the near body's ground drawn afresh has none)
  let ground = TA.drift.w != 0.0 && depth < abs(TA.drift.w) && TA.cc.w < 0.5;
  let carried = TA.drift.w < 0.0 && ground;
  var uv = vec2f(-1.0);
  if (mv.z > 0.5) {
    uv = (o - mv.xy * vec2f(size) / md) / vec2f(size);
  } else if (carried) {
    uv = uvO;
  } else if (!ground) {
    let d = reprojDir(pixelDir(o, size), depth);
    if (dot(d, TA.pFwd.xyz) > 1e-3) { uv = prevUv(d); }
  }
  var outc: vec3f;
  var nOut: f32;
  // (the craft's pixels — PLAN-J1 J1-5 —: this frame's half at least, as the native pass)
  // (J2-6: the upsampling's own least α when the native pass keeps a short history — TU.u.w, its bits; 0: the native's, shared)
  let aT = select(TA.k.z, bitcast<f32>(TU.u.w), TU.u.w != 0u);
  let nMax = 1.0 / max(select(aT, select(max(aT, CRAFT_ALPHA), craftAlpha(mv.w, mv.xy), fine), craft), 1e-3) - 1.0;
  // (where a moving mesh was the frame before and is not now: disoccluded, no history)
  let pmd = vec2f(textureDimensions(motionPrevTex));
  let left = (mv.z < 0.5 && meshMotionPrev(vec2i(uv * pmd)).z > 0.5) || mv.z > 1.5;
  // (and a mobile surface not there the frame before, or one a new publication brought or took — its identity, at the internal
  // pixels —: none)
  let idW = select(1.0, identityKept(base, vec2i(uv * vec2f(rs)), mv.z > 0.5), all(textureDimensions(identTex) == rs));
  let same = idW > 0.0;
  let inside = TU.s.w > 0.5 && (!underCabin || fine) && !left && all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0));
  if (inside && !same) {
    atomicAdd(&idRejects[1], 1u);
    atomicAdd(&idRejects[3], 1u);
  }
  if (inside && same && idW < 1.0) {
    atomicAdd(&idRejects[5], 1u);
    atomicAdd(&idRejects[7], 1u);
  }
  if (inside && same) {
    let hist = historyAt(uv, vec2f(size)) * TA.k.x;
    // (a publication's change — identityKept —: the history's weight cut)
    var nPrev = clamp(textureSampleLevel(addTex, samp, uv, 0.0).a, 0.0, nMax) * idW;
    // (clipped towards the native result's mean about it, within g of its standard deviations — Salvi, as the native pass
    // does —: far outside it, a change, the history's weight cut)
    let h = rgbToYcocg(tmFwd(hist));
    let m = m1 / 9.0;
    let ext = max(TA.fwd.w * sqrt(max(m2 / 9.0 - m * m, vec3f(0.0))), vec3f(1e-4));
    let dv = h - m;
    let k = max(max(abs(dv.x) / ext.x, abs(dv.y) / ext.y), abs(dv.z) / ext.z);
    let hc = select(h, m + dv / k, k > 1.0);
    if (k > 2.0) { nPrev *= 0.25; }
    // (and pulled a little towards the native result each frame — TU.s.x —: where few samples land, the history cannot drift
    // from it however long the turn)
    // (one bilinear read for that pull of a few hundredths, the Catmull–Rom kept where there is no history — Q6c: the pass
    // 1.65 → 1.48 ms at 1600 × 1000, the image the same within the measure's noise, tests/e2e/motion-quality.e2e.test.ts)
    let hcl = mix(tmInv(ycocgToRgb(hc)), textureSampleLevel(lowTex, samp, uvO, 0.0).rgb, TU.s.x);
    if (wsum > 1e-4) {
      let a = wsum / (nPrev + wsum);
      outc = mix(hcl, sum / wsum, a);
      nOut = min(nPrev + wsum, nMax);
    } else {
      outc = hcl;
      nOut = nPrev;
    }
  } else {
    // (no history: the native result upscaled, this frame's samples over it as far as they reach)
    let l = lowAt(uvO, vec2f(rs));
    outc = select(l, mix(l, sum / max(wsum, 1e-6), wsum / (1.0 + wsum)), wsum > 1e-4);
    nOut = 1.0 + wsum;
  }
  outc = kept16(outc);
  textureStore(dst, gid.xy, vec4f(outc, nOut));
  // (the stars splatted on the render grid: the nearest's, its flux kept over the canvas's smaller pixels)
  let sc = f32(rs.x * rs.y) / f32(size.x * size.y);
  textureStore(upOut, gid.xy, vec4f(kept16(outc + starsAt(bi) * sc * f32(TU.u.z)), 1.0));
}
