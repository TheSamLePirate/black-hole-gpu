// Stage 0 (PLAN-REGLAGES-MACHINES B2): the image while no tracer kernel of the scene can draw it — neither its own, the general one,
// a covering one, nor the waiting sky. A few dozen lines compiled at the device's start (about a second with the start's other work, not the tracer's tens of
// seconds): the near body as a lit globe in wireframe (its graticule, finer as the camera comes down), the air's blue over the horizon
// where the body has air, the hole's shadow and a ring where the camera is in its universe, a field of points for the stars. Before
// it, such a frame kept the last image (class A, renderer.traceVariant's last case): a scene chosen in game on a cold cache froze the
// picture 20 s on kerr-mini (A3, 15 Dec 2026). It writes what the tracer writes — accum (colour, weight 1, pre-exposed), moments
// (depth), stamps — so the reconstruction, the TAA and the display take it as any frame.
// D27 → D32 (16 Dec 2026, Q20 — Sam chose the mesh in lines among his mock-ups): its looks (anim.y, renderer.stage0Style): 1 the mesh
// in lines (the default: the Earth's raster's own triangles as edges near the ground — group 1 —, the graticule's globe elsewhere),
// 0 the graticule alone (a lever of measure). On the Earth, its coastlines and land borders over both (D32: « montrer grossièrement
// les formes des continents, pays sur le maillage » — group 1's outlines, system/stage0-geo.ts).

struct Stage0 {
  res: vec4f,    // width, height, frame, what: bit 1 the near body, bit 2 the hole
  right: vec4f,  // the camera's axes in its rest frame (the ZAMO's, as the tracer's P.camRight…), w: tan(fov/2)
  up: vec4f,     // w: aspect
  fwd: vec4f,    // w: gain — pre-exposure ÷ 2^EV of the stage's start: its colours shown as they are written
  centre: vec4f, // the near body's centre, camera rest frame, in its radii; w: 1 with air
  ax0: vec4f,    // the body's own axes (x, y, z north) in the camera's frame; ax0.w: the pixel's angle [rad]
  ax1: vec4f,    // w: the body's albedo
  ax2: vec4f,    // w: the scene's time [s] (mod 4096)
  light: vec4f,  // the direction the light comes from, camera frame; w: the hole shadow's sine of angular radius
  hole: vec4f,   // the hole's direction, camera frame; w: the near body's a/b (its polar squash; 1 a sphere)
  tint: vec4f,   // the body's colour (linear); w: its radius in the tracer's depth unit (moments.y)
  shut: vec4f,   // x: C3's shutters over a spacecraft's windows (0 open … 1 shut — PLAN-REGLAGES-MACHINES, D8); y: C4's fade (1: the
                 // stage alone; below, mixed by that much over the scene's own image come back — its depth and stamp kept); z 1: the
                 // Earth's outlines drawn (the near body the Earth, their map loaded — D32); w unused
  anim: vec4f,   // D27 (Q20): x the wall clock [s] (mod 4096 — no reader since D32); y the look — 1 the mesh in lines, 0 the graticule alone; z 1: the mesh's
                 // lines bound (style 1, the Earth's raster drawn this frame); w metres per depth unit (the raster's distances → moments.y)
}

@group(0) @binding(0) var<uniform> S: Stage0;
@group(0) @binding(1) var<storage, read_write> accum: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> moments: array<vec2f>;
@group(0) @binding(3) var<storage, read_write> stamps: array<u32>;
// D27, style 1 — the mesh in lines: the Earth's patch and rings drawn as their triangles' edges this frame (system/terrain-raster.ts
// encodeWire: r a line, g the mesh — 0 the patch, k the k-th ring — over 16), the visibility's distances (r the ground's, b the nearest
// surface's [m]; a its code and normal) and identities (0 the ground, else a scenery object); 1 × 1 stand-ins when not bound
@group(1) @binding(0) var wireLines: texture_2d<f32>;
@group(1) @binding(1) var wireDist: texture_2d<f32>;
@group(1) @binding(2) var wireId: texture_2d<u32>;
// D32: the Earth's coastlines and land borders (Natural Earth 1:50 M simplified to 0.01°) cut into cells of 1° — row 0 from the north
// pole, column 0 from 180° W, the coasts' cells then the borders' —: a cell's pieces are outlinePieces[outlineCells[c] ..
// outlineCells[c + 1]], each its two ends from the cell's centre in 1e-4 ° (int16 pairs, longitude low), reaching 0.1° of latitude past
// the cell (system/stage0-geo.ts — read only once loaded, shut.z)
@group(1) @binding(3) var<storage, read> outlineCells: array<u32>;
@group(1) @binding(4) var<storage, read> outlinePieces: array<vec2u>;
const SEG_COLS = 360u;
const SEG_ROWS = 180u;
const SEG_UNIT = 1e-4;
const SEG_MARGIN = 0.1;

fn i16lo(x: u32) -> f32 { return f32(bitcast<i32>(x << 16u) >> 16u); }
fn i16hi(x: u32) -> f32 { return f32(bitcast<i32>(x) >> 16u); }

// (the distance [° of latitude, east–west shortened by the cosine c] from a point (dx, dy) [°] off a cell's centre to that cell's pieces)
fn cellDistance(cell: u32, dx: f32, dy: f32, c: f32) -> f32 {
  var best = 1e9;
  let q = vec2f(dx * c, dy);
  for (var i = outlineCells[cell]; i < outlineCells[cell + 1u]; i++) {
    let p = outlinePieces[i];
    let a = vec2f(i16lo(p.x) * c, i16hi(p.x)) * SEG_UNIT;
    let b = vec2f(i16lo(p.y) * c, i16hi(p.y)) * SEG_UNIT;
    let e = b - a;
    let t = clamp(dot(q - a, e) / max(dot(e, e), 1e-12), 0.0, 1.0);
    best = min(best, length(q - a - t * e));
  }
  return best;
}

// (D32: the coast's (x) and the border's (y) coverage at a geodetic latitude, longitude [°], for a pixel's footprint fp [°]: a line a
// pixel and a half wide. Its own cell's pieces reach 0.1° past it; a footprint wider than that reads the eight cells round it too; past
// half a degree a pixel — the Earth a few hundred pixels across — the lines fade out)
fn outlines(lat: f32, lon: f32, fp: f32) -> vec2f {
  if (S.shut.z < 0.5 || fp > 0.5) { return vec2f(0.0); }
  let row = u32(clamp(floor(90.0 - lat), 0.0, f32(SEG_ROWS - 1u)));
  let col = u32(clamp(floor(lon + 180.0), 0.0, f32(SEG_COLS - 1u)));
  let c = max(cos(radians(lat)), 1e-3);
  let n = select(0i, 1i, 1.25 * fp > SEG_MARGIN);
  var d = vec2f(1e9);
  for (var j = -n; j <= n; j++) {
    let r = i32(row) + j;
    if (r < 0 || r >= i32(SEG_ROWS)) { continue; }
    for (var i = -n; i <= n; i++) {
      let k = u32((i32(col) + i + i32(SEG_COLS)) % i32(SEG_COLS));
      // (the point off this cell's centre — its longitude the short way round)
      let dx = (lon + 180.0) - (f32(i32(col) + i) + 0.5);
      let dy = lat - (90.0 - (f32(r) + 0.5));
      let cell = u32(r) * SEG_COLS + k;
      d = min(d, vec2f(cellDistance(cell, dx, dy, c), cellDistance(SEG_COLS * SEG_ROWS + cell, dx, dy, c)));
    }
  }
  let px = d / max(fp, 1e-9);
  return clamp(vec2f(1.25) - px, vec2f(0.0), vec2f(1.0)) * (1.0 - smoothstep(0.25, 0.5, fp));
}
// (their ink: the coasts a warm white, the borders amber, dimmer)
fn outlineInk(col: vec3f, o: vec2f) -> vec3f {
  return mix(mix(col, vec3f(1.0, 0.62, 0.28) * 0.8, o.g * 0.8), vec3f(1.0, 0.92, 0.7), o.r);
}

// (the raster's octahedral normal — terrain-raster.ts rasterCode: code × 262144 + its two 9-bit halves; none: the zero vector)
fn rasterNormalOf(a: f32) -> vec3f {
  let rem = a - floor(a / 262144.0) * 262144.0;
  if (rem < 513.0) { return vec3f(0.0); }
  let qx = floor(rem / 512.0);
  let q = vec2f(qx, rem - qx * 512.0);
  let o = (q - 1.0) / 510.0 * 2.0 - 1.0;
  var n = vec3f(o, 1.0 - abs(o.x) - abs(o.y));
  if (n.z < 0.0) { n = vec3f((1.0 - abs(n.yx)) * select(vec2f(-1.0), vec2f(1.0), n.xy >= vec2f(0.0)), n.z); }
  return normalize(n);
}


fn hash3(p: vec3u) -> u32 {
  var h = (p.x * 73856093u) ^ (p.y * 19349663u) ^ (p.z * 83492791u);
  h = (h ^ (h >> 13u)) * 1274126177u;
  return h ^ (h >> 16u);
}

// (the stars: a point in a cell of a cube's grid over the directions, one cell in 90 lit)
fn stars(d: vec3f) -> vec3f {
  let q = d * 260.0;
  let c = vec3u(vec3i(floor(q)) + vec3i(1 << 20));
  let h = hash3(c);
  if ((h & 127u) > 1u) { return vec3f(0.0); }
  let f = fract(q) - 0.5;
  let r = dot(f, f);
  let b = f32((h >> 8u) & 255u) / 255.0;
  return vec3f(0.9, 0.95, 1.0) * b * b * 3.0 * exp(-r * 40.0);
}

// (a graticule's line at spacing s [°] — its coverage for a footprint fp [°]: one pixel wide, faded in as its lines part)
fn lines(lat: f32, lon: f32, s: f32, fp: f32) -> f32 {
  let parted = clamp((s / fp - 4.0) / 12.0, 0.0, 1.0);
  if (parted <= 0.0) { return 0.0; }
  let a = abs(fract(lat / s + 0.5) - 0.5) * s;
  let o = abs(fract(lon / s + 0.5) - 0.5) * s * max(cos(radians(lat)), 0.05);
  return parted * clamp(1.0 - min(a, o) / fp, 0.0, 1.0);
}

@compute @workgroup_size(8, 8)
fn stage0(@builtin(global_invocation_id) gid: vec3u) {
  let W = u32(S.res.x);
  let H = u32(S.res.y);
  if (gid.x >= W || gid.y >= H) { return; }
  let idx = gid.y * W + gid.x;
  let ndc = vec2f((f32(gid.x) + 0.5) / f32(W) * 2.0 - 1.0, 1.0 - (f32(gid.y) + 0.5) / f32(H) * 2.0);
  let rd = normalize(S.fwd.xyz + ndc.x * S.right.w * S.up.w * S.right.xyz + ndc.y * S.right.w * S.up.xyz);
  let what = u32(S.res.w);
  var col = stars(rd) * 0.02;
  var depth = 1e9;
  // (the hole: its shadow black, a thin warm ring at its edge)
  if ((what & 2u) != 0u) {
    let c = dot(rd, normalize(S.hole.xyz));
    let s = sqrt(max(1.0 - c * c, 0.0));
    let edge = S.light.w;
    if (c > 0.0 && s < edge) {
      col = vec3f(0.0);
    } else if (c > 0.0) {
      let ring = exp(-pow((s - edge) / max(edge * 0.08, S.ax0.w), 2.0));
      col += vec3f(1.0, 0.55, 0.2) * ring * 0.8;
    }
  }
  if ((what & 1u) != 0u) {
    let C = S.centre.xyz;
    let L = normalize(S.light.xyz);
    // (the body's figure: its axes, its polar axis squashed by a/b — hole.w, the tracer's EARTH_AB, JUPITER_AB… —: in the body's axes
    // stretched along z the figure is the unit sphere. The Earth's sphere of equatorial radius stands 5 km over Paris's ground — a
    // camera low over it was inside, its ground not drawn)
    let ab = max(S.hole.w, 1.0);
    let sq = vec3f(1.0, 1.0, ab);
    let o = vec3f(dot(-C, S.ax0.xyz), dot(-C, S.ax1.xyz), dot(-C, S.ax2.xyz)) * sq;
    let d = vec3f(dot(rd, S.ax0.xyz), dot(rd, S.ax1.xyz), dot(rd, S.ax2.xyz)) * sq;
    let qa = dot(d, d);
    let b = dot(o, d);
    let dq = b * b - qa * (dot(o, o) - 1.0);
    let alt = length(o) - 1.0;
    // (the air's blue over the horizon, the light's side brighter: where the body has air and the camera is in it or near)
    if (S.centre.w > 0.5 && alt < 0.03) {
      let up = -normalize(C);
      let el = dot(rd, up);
      let day = clamp(dot(up, L) * 4.0 + 0.5, 0.0, 1.0);
      let sky = mix(vec3f(0.55, 0.7, 0.9), vec3f(0.18, 0.32, 0.62), clamp(el * 2.0, 0.0, 1.0)) * day;
      col = mix(col, sky, clamp(1.0 - alt / 0.03, 0.0, 1.0) * clamp(el * 40.0 + 1.0, 0.0, 1.0));
    }
    if (dq > 0.0 && -b - sqrt(dq) > 0.0) {
      let t = (-b - sqrt(dq)) / qa;
      // (the point in the stretched axes; the figure's normal — geodetic — back in the camera's frame)
      let p = o + d * t;
      let q = normalize(vec3f(p.x, p.y, p.z * ab));
      let n = normalize(q.x * S.ax0.xyz + q.y * S.ax1.xyz + q.z * S.ax2.xyz);
      let lat = degrees(asin(clamp(q.z, -1.0, 1.0)));
      let lon = degrees(atan2(q.y, q.x));
      // (the pixel's footprint on the globe [°], stretched at grazing incidence)
      let fp = max(degrees(t * S.ax0.w) / max(abs(dot(n, rd)), 0.08), 1e-6);
      var g = 0.0;
      g = max(g, lines(lat, lon, 30.0, fp));
      g = max(g, lines(lat, lon, 10.0, fp) * 0.8);
      g = max(g, lines(lat, lon, 1.0, fp) * 0.6);
      g = max(g, lines(lat, lon, 0.1, fp) * 0.5);
      g = max(g, lines(lat, lon, 0.01, fp) * 0.4);
      g = max(g, lines(lat, lon, 0.001, fp) * 0.3);
      let lit = max(dot(n, L), 0.0);
      let base = S.tint.rgb * S.ax1.w * (lit + 0.04);
      // (the lines lit by day, glowing cyan on the night side: the wireframe read in the dark)
      let wire = mix(vec3f(0.15, 0.75, 0.9) * 0.35, vec3f(0.9, 0.95, 1.0) * (0.4 + lit), clamp(lit * 3.0, 0.0, 1.0));
      col = outlineInk(mix(base, wire, g), outlines(lat, lon, fp));
      // (the depth in the tracer's unit — moments.y, as skyFill writes it)
      depth = t * S.tint.w;
    }
  }
  // (D27 style 1, the mesh in lines: where the Earth's raster drew this frame, its own triangles' edges — the patch's bright, the rings'
  // dimmer by their rank, both fading into the distance's haze —, its faces dark, lit by their own normals; the scenery's objects —
  // buildings, trees — outlined where the nearest surface's distance or identity changes (their silhouettes: their meshes are not
  // drawn again). Elsewhere — the sky, another world, the Earth from orbit (no raster) — the graticule's globe as style 0)
  if (S.anim.z > 0.5) {
    let dims = vec2i(textureDimensions(wireDist));
    let tc = min(vec2i(vec2f(gid.xy) * vec2f(dims) / vec2f(f32(W), f32(H))), dims - 1);
    let vis = textureLoad(wireDist, tc, 0);
    // (the sky over the lines dimmed: the wireframe read against the dark)
    if (vis.b <= 0.0) { col *= 0.35; }
    if (vis.b > 0.0) {
      let dist = vis.b;
      let L = normalize(S.light.xyz);
      let ne = rasterNormalOf(vis.a);
      var nn = -rd;
      if (dot(ne, ne) > 0.5) { nn = normalize(ne.x * S.ax0.xyz + ne.y * S.ax1.xyz + ne.z * S.ax2.xyz); }
      let lit = max(dot(nn, L), 0.0);
      let haze = exp(-dist / 45000.0);
      let w = textureLoad(wireLines, tc, 0);
      let rank = round(w.g * 16.0);
      let line = w.r * mix(1.0, 0.5, clamp(rank / 4.0, 0.0, 1.0)) * (0.25 + 0.75 * haze);
      let id = textureLoad(wireId, tc, 0).r;
      var edge = 0.0;
      var offs = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
      for (var k = 0; k < 4; k++) {
        let q = clamp(tc + offs[k], vec2i(0), dims - 1);
        let ib = textureLoad(wireId, q, 0).r;
        let db = textureLoad(wireDist, q, 0).b;
        if ((id != 0u || ib != 0u) && (ib != id || abs(db - dist) > 0.03 * dist)) { edge = 1.0; }
      }
      let face = vec3f(0.006, 0.012, 0.018) + S.tint.rgb * S.ax1.w * lit * 0.12 * (0.4 + 0.6 * haze);
      let ink = mix(vec3f(0.15, 0.7, 0.9) * 0.6, vec3f(0.85, 0.97, 1.0), clamp(lit * 2.0 + 0.3, 0.0, 1.0));
      col = face + ink * line + vec3f(1.0, 0.7, 0.3) * edge * (0.5 + 0.5 * haze);
      // (D32: the coasts and borders under this pixel — its ground's point from the body's centre, in its radii and own axes; its
      // footprint as the globe's, stretched at grazing incidence)
      if (S.shut.z > 0.5) {
        let ab = max(S.hole.w, 1.0);
        let tr = dist / (S.tint.w * S.anim.w);
        let pc = rd * tr - S.centre.xyz;
        let q = vec3f(dot(pc, S.ax0.xyz), dot(pc, S.ax1.xyz), dot(pc, S.ax2.xyz));
        let lat = degrees(atan2(q.z * ab * ab, length(q.xy)));
        let lon = degrees(atan2(q.y, q.x));
        let fp = max(degrees(tr * S.ax0.w) / max(abs(dot(nn, rd)), 0.08), 1e-9);
        col = outlineInk(col, outlines(lat, lon, fp) * (0.4 + 0.6 * haze));
      }
      depth = dist / S.anim.w;
    }
  }

  // (C3, D8: a spacecraft's shutters drawn where the world would be — dark brushed slats a few tens of pixels apart, a lip of light
  // on each, their seams black; the cockpit's glass, drawn in the scene, shows them as it would show the world)
  if (S.shut.x > 0.0) {
    let f = fract(f32(gid.y) / max(S.res.y / 22.0, 12.0));
    let lip = smoothstep(0.0, 0.18, f) * (1.0 - smoothstep(0.55, 1.0, f));
    let seam = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.95, 1.0, f));
    let brush = 0.92 + 0.08 * f32(hash3(vec3u(gid.x / 2u, gid.y / 20u, 7u)) & 1023u) / 1023.0;
    col = mix(col, vec3f(0.030, 0.034, 0.040) * (0.6 + 0.9 * lip) * seam * brush, S.shut.x);
  }
  // (C4: fading out over the scene's own image — its depth and its stamp, this frame's, left as the tracer wrote them)
  if (S.shut.y < 1.0) {
    accum[idx] = vec4f(mix(accum[idx].rgb, col * S.fwd.w, S.shut.y), 1.0);
    return;
  }
  accum[idx] = vec4f(col * S.fwd.w, 1.0);
  moments[idx] = vec2f(0.0, depth);
  stamps[idx] = u32(S.res.z);
}
