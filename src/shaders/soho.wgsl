// SOHO (src/soho/renderer.ts): assets/soho/soho.bin, drawn as JWST is — into a 4× MSAA depth-tested box, composited into the
// linear HDR image before bloom. Its parts each have their own place (its arrays folding, its antenna turning, its exploded view)
// and their own light (one shown among the others): the vertex's `part.x` reads them in `parts`.
//
// Its surfaces (soho/parts.ts KIND): blankets of black or copper Kapton and of silver foil, creased (three octaves of ridges, faded
// under the pixel); the front panel's mirror tiles; the arrays' cells and their backs; metals; glass; paint.
// Its light: the Sun, shadowed by itself; the light its own sunlit surfaces send back where the sky is hidden (the sky's share,
// baked in each vertex); the stars'; and, when the visit asks for it, a soft light from the camera (`more.x`: said on screen).

struct Part {
  row0: vec4f,
  row1: vec4f,
  row2: vec4f,
  look: vec4f,     // x: shown (0…1), y: how much of its light is kept (1: all)
};

struct U {
  view: vec4f,     // tan(fov/2)·aspect, tan(fov/2), near, far [m]
  box: vec4f,      // the box in the image [px]: x, y, width, height
  img: vec4f,      // image width, height; metres per M; pre-exposure
  sun: vec4f,      // towards the Sun (camera frame); w: its angular radius
  sunE: vec4f,     // its irradiance (rgb, tracer units); w: the stars' share of it
  light: vec4f,    // the probe's centre (camera frame); w: the shadow map's radius [m]
  row0: vec4f,     // model -> camera affine transform (3 rows)
  row1: vec4f,
  row2: vec4f,
  lightM: vec4f,   // towards the Sun in the model frame; w: 1 its self-shadowing on, 0 off
  comp: vec4f,     // x: the image shown's pixels a render pixel (meshbox.ts compositeMeshBox); y: the Centaur's engines' thrust, 0…1;
                   // z: the frost on the Atlas's oxygen tank, 0…1; w: its own engines' thrust
  more: vec4f,     // x: the visit's fill light (share of the Sun's), y: the time [s]; z: the Sun's share the Earth leaves; w: the fill light's own
                   //    strength in its shadow (tracer units)
  parts: array<Part, 37>,   // the probe's 29, then its launcher's 8 (soho/launcher.ts)
  night: vec4f,             // x: how lit its pad's floodlights are (tracer units), y: how many, z: how many of its flames' lights
  lamps: array<vec4f, 7>,   // the floodlights (camera frame [m])
  fires: array<vec4f, 8>,   // the flames' lights; w: their intensity (tracer units × m²)
};

@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> sceneDepth: array<f32>;
@group(0) @binding(2) var shadowTex: texture_depth_2d;
@group(0) @binding(3) var shadowSamp: sampler_comparison;

struct VIn {
  @location(0) p: vec3f,
  @location(1) n: vec4f,
  @location(2) c: vec4f,
  @location(3) part: vec4u,
};

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) p: vec3f,      // camera frame [m]
  @location(1) n: vec3f,
  @location(2) col: vec4f,    // linear colour; the sky's share
  @location(3) @interpolate(flat) kind: vec2u,
  @location(4) q: vec3f,      // the model's frame, as built (its patterns)
  @location(5) m: vec3f,      // the model's frame, as placed (its shadows)
  @location(6) nm: vec3f,
};

fn toCam(x: vec3f, w: f32) -> vec3f {
  let h = vec4f(x, w);
  return vec3f(dot(u.row0, h), dot(u.row1, h), dot(u.row2, h));
}

fn place(i: u32, x: vec3f, w: f32) -> vec3f {
  let h = vec4f(x, w);
  return vec3f(dot(u.parts[i].row0, h), dot(u.parts[i].row1, h), dot(u.parts[i].row2, h));
}

fn project(q: vec3f) -> vec4f {
  let ndc = vec2f(q.x / (q.z * u.view.x), q.y / (q.z * u.view.y));
  let px = vec2f((ndc.x + 1.0) * 0.5 * u.img.x, (1.0 - ndc.y) * 0.5 * u.img.y) - u.box.xy;
  let nb = vec2f(px.x / u.box.z * 2.0 - 1.0, 1.0 - px.y / u.box.w * 2.0);
  // (a perspective depth, not one linear in the distance: the rasteriser interpolates z/w across the screen — the front panel, two
  // triangles a metre from the eye, had its far corner's depth in its middle, the blanket under it drawn over it)
  let z = u.view.w * (q.z - u.view.z) / (u.view.w - u.view.z);
  return vec4f(nb * q.z, z, q.z);
}

// (the launcher's parts are drawn by their instance: one Castor's mesh for four, one half of the fairing for two)
fn slotOf(part: u32, instance: u32) -> u32 { return select(min(part, 28u), min(instance, 36u), instance > 28u); }

@vertex
fn vs(v: VIn, @builtin(instance_index) inst: u32) -> VOut {
  var o: VOut;
  let i = slotOf(v.part.x, inst);
  let m = place(i, v.p, 1.0);
  let nm = place(i, v.n.xyz, 0.0);
  o.p = toCam(m, 1.0);
  o.n = toCam(nm, 0.0);
  o.col = vec4f(pow(v.c.rgb, vec3f(2.2)), clamp(v.n.w, 0.0, 1.0));
  o.kind = vec2u(u32(v.c.a * 255.0 + 0.5), i);
  o.q = v.p;
  o.m = m;
  o.nm = nm;
  o.pos = project(o.p);
  return o;
}

// The shadow map's clip space, in the model frame: the same map for any camera (redrawn when the Sun or a part moves in it).
fn lightClip(q: vec3f) -> vec3f {
  let l = u.lightM.xyz;
  let e1 = normalize(cross(l, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(l.y) > 0.9)));
  let e2 = cross(l, e1);
  let R = u.light.w;
  return vec3f(dot(q, e1) / R, dot(q, e2) / R, 0.5 - 0.5 * dot(q, l) / R);
}

@vertex
fn shadowVs(v: VIn, @builtin(instance_index) inst: u32) -> @builtin(position) vec4f {
  return vec4f(lightClip(place(slotOf(v.part.x, inst), v.p, 1.0)), 1.0);
}

fn shadowAt(q: vec3f, n: vec3f, turn: f32) -> f32 {
  if (u.lightM.w < 0.5) { return 1.0; }
  let c = lightClip(q + n * 0.008 + u.lightM.xyz * 0.006);
  let uv = vec2f(0.5 + 0.5 * c.x, 0.5 - 0.5 * c.y);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  let texel = 1.0 / vec2f(textureDimensions(shadowTex));
  // (eight taps on a spiral, turned from a pixel to the next: a soft edge of a centimetre)
  var s = 0.0;
  for (var i = 0u; i < 8u; i++) {
    let r = sqrt((f32(i) + 0.5) / 8.0) * 1.7;
    let a = f32(i) * 2.399963 + turn;
    s += textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(cos(a), sin(a)) * r * texel, c.z - 0.0006);
  }
  return s / 8.0;
}

const PI = 3.14159265;

fn ggx(nh: f32, nv: f32, nl: f32, rough: f32, rs: f32) -> f32 {
  let a = min(rough * rough + 0.5 * rs, 1.0);
  let aa = a * a;
  let dd = nh * nh * (aa - 1.0) + 1.0;
  let D = aa / (PI * dd * dd);
  let V = 0.5 / max(nl * sqrt(nv * nv * (1.0 - aa) + aa) + nv * sqrt(nl * nl * (1.0 - aa) + aa), 1e-6);
  return D * V;
}

fn hash3(p: vec3i) -> f32 {
  var h = u32(p.x) * 374761393u + u32(p.y) * 668265263u + u32(p.z) * 2246822519u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return f32((h ^ (h >> 16u)) & 0xffffu) / 65535.0;
}

// Value noise and its gradient
fn noised(x: vec3f) -> vec4f {
  let i = vec3i(floor(x));
  let f = fract(x);
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let d = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let a = hash3(i);
  let b = hash3(i + vec3i(1, 0, 0));
  let c = hash3(i + vec3i(0, 1, 0));
  let e = hash3(i + vec3i(1, 1, 0));
  let g = hash3(i + vec3i(0, 0, 1));
  let h = hash3(i + vec3i(1, 0, 1));
  let k = hash3(i + vec3i(0, 1, 1));
  let l = hash3(i + vec3i(1, 1, 1));
  let k1 = b - a;
  let k2 = c - a;
  let k3 = g - a;
  let k4 = a - b - c + e;
  let k5 = a - c - g + k;
  let k6 = a - b - g + h;
  let k7 = -a + b + c - e + g - h - k + l;
  let v = a + k1 * w.x + k2 * w.y + k3 * w.z + k4 * w.x * w.y + k5 * w.y * w.z + k6 * w.z * w.x + k7 * w.x * w.y * w.z;
  let dv = d * vec3f(k1 + k4 * w.y + k6 * w.z + k7 * w.y * w.z, k2 + k5 * w.z + k4 * w.x + k7 * w.z * w.x, k3 + k6 * w.x + k5 * w.y + k7 * w.x * w.y);
  return vec4f(2.0 * v - 1.0, 2.0 * dv);
}

// A blanket's creases: the slope of three octaves of ridges (|noise|: flats between sharp folds), each faded as it nears the pixel
fn creases(q: vec3f, px: f32) -> vec3f {
  var g = vec3f(0.0);
  var f = 4.6;
  var a = 0.036;
  // (the cloth pulled one way more than the other)
  var p = q + vec3f(0.31, 0.77, 0.13);
  for (var i = 0; i < 3; i++) {
    let keep = 1.0 - smoothstep(0.18, 0.55, px * f);
    if (keep <= 0.0) { break; }
    let n = noised(p * f);
    // (the fold's edge rounded over a tenth of it)
    let s = n.x / sqrt(n.x * n.x + 0.006);
    g += a * f * keep * s * n.yzw;
    p = p.yzx * vec3f(1.0, 0.82, 1.13) + 0.07 * n.yzw / f + 4.7;
    g = g.xyz;
    f *= 2.3;
    a *= 0.36;
  }
  return g;
}

/// lines of a grid (period 1 in x), `half` their half-width, softened over the pixel `w`
fn gridLine(x: f32, half: f32, w: f32) -> f32 {
  let d = 0.5 - abs(fract(x) - 0.5);
  return (1.0 - smoothstep(half - 0.5 * w, half + 0.5 * w, d)) * min(1.0, 2.0 * half / max(w, 2.0 * half));
}

fn nightLight(p: vec3f, N: vec3f, V: vec3f, albedo: vec3f, F0: vec3f, nv: f32, rough: f32, sky: f32) -> vec4f {
  var out = vec3f(0.0);
  let open = mix(0.4, 1.0, sky);
  if (u.night.x > 0.0) {
    var e = 0.0;
    var g = 0.0;
    for (var i = 0u; i < u32(u.night.y); i++) {
      let D = u.lamps[i].xyz - p;
      let d2 = max(dot(D, D), 1.0);
      let l = D / sqrt(d2);
      let fall = 3600.0 / (d2 + 900.0);
      let nl = dot(N, l);
      e += fall * (0.25 * max(nl + 0.15, 0.0) + 0.75 * max(nl, 0.0));
      if (nl > 0.0) { g += fall * nl * min(ggx(clamp(dot(N, normalize(l + V)), 0.0, 1.0), nv, nl, max(rough, 0.12), 0.02), 60.0); }
    }
    out += vec3f(1.0, 0.94, 0.84) * u.night.x * open * (albedo * (e + 0.09) + F0 * PI * (g + 0.05));
  }
  for (var i = 0u; i < u32(u.night.z); i++) {
    let D = u.fires[i].xyz - p;
    let d2 = max(dot(D, D), 9.0);
    let l = D / sqrt(d2);
    let nl = dot(N, l);
    // (a flame metres wide: it wraps round what it lights)
    // (and the smoke it lights gives some of it back from all round)
    let wrap = max(nl * 0.75 + 0.25, 0.0) + 0.07;
    let spec = min(ggx(clamp(dot(N, normalize(l + V)), 0.0, 1.0), nv, max(nl, 0.05), max(rough, 0.22), 0.1), 12.0);
    out += vec3f(1.0, 0.74, 0.47) * (u.fires[i].w / d2 * open) * (albedo / PI * wrap + F0 * spec * max(nl, 0.0));
  }
  // (w: how much of the visit's own light it stands for)
  return vec4f(out, max(step(1e-12, u.night.x), 0.2 * step(0.5, u.night.z)));
}

struct FOut {
  @location(0) color: vec4f,
  @location(1) depth: vec4f,
};

// How much the normals n turn within the pixel, as what it adds to α² (Kaplanyan & Hoffman 2016: half the squared derivatives, held)
fn pixelTurn(n: vec3f) -> f32 {
  let x = dpdx(n);
  let y = dpdy(n);
  return min(0.5 * (dot(x, x) + dot(y, y)), 0.18);
}
@fragment
fn fs(in: VOut) -> FOut {
  let dist = length(in.p);
  let ip = vec2u(in.pos.xy + u.box.xy);
  let iw = u32(u.img.x);
  let idx = min(ip.y, u32(u.img.y) - 1u) * iw + min(ip.x, iw - 1u);
  if (sceneDepth[idx] * u.img.z < dist * 0.999) { discard; }

  let V = -in.p / dist;
  var N = normalize(in.n);
  var Nm = normalize(in.nm);
  let side = select(1.0, -1.0, dot(N, V) < 0.0);
  N *= side;
  Nm *= side;
  let fw = fwidth(in.q);
  let turn = pixelTurn(in.n);
  let px = max(max(fw.x, fw.y), max(fw.z, 1e-6));

  var base = in.col.rgb;
  var metal = 0.0;
  var rough = 0.5;
  var f0 = 0.04;
  // the slope added by a relief, in the built frame (its parts are only moved or folded: the frame's turn is small enough to skip
  // for the antenna; the arrays have none)
  var slope = vec3f(0.0);
  switch (in.kind.x) {
    case 0u: {
      // black Kapton: a gloss over black
      slope = creases(in.q, px);
      rough = 0.27;
      f0 = 0.055;
      base *= 0.6;
    }
    case 1u: {
      // copper-coloured Kapton over aluminium
      slope = 1.15 * creases(in.q * 1.07 + 3.0, px);
      metal = 1.0;
      rough = 0.2;
    }
    case 2u: {
      slope = 0.9 * creases(in.q * 1.2 + 9.0, px);
      metal = 1.0;
      rough = 0.16;
    }
    case 3u: {
      // mirror tiles, 4 cm by 2 cm, each glued a hair off flat
      let t = in.q.yz * vec2f(25.0, 50.0);
      let e = max(fw.yz * vec2f(25.0, 50.0), vec2f(1e-4));
      let joint = max(gridLine(t.x, 0.012, e.x), gridLine(t.y, 0.024, e.y));
      let id = vec3i(i32(floor(t.x)), i32(floor(t.y)), 7);
      let near = 1.0 - smoothstep(0.3, 1.2, max(e.x, e.y));
      slope = near * 0.010 * vec3f(0.0, hash3(id) - 0.5, hash3(id + vec3i(0, 0, 5)) - 0.5);
      base = mix(base * (0.94 + 0.06 * hash3(id.yxz)), vec3f(0.42, 0.33, 0.2), joint);
      metal = 1.0 - 0.6 * joint;
      rough = mix(0.045, 0.5, joint);
    }
    case 4u: {
      // solar cells, 4 cm by 6 cm under their cover glass: the gaps, the busbars, the fingers as they come near
      let t = in.q.yz * vec2f(25.0, 16.6667);
      let e = max(fw.yz * vec2f(25.0, 16.6667), vec2f(1e-4));
      let gap = max(gridLine(t.x, 0.018, e.x), gridLine(t.y, 0.012, e.y));
      let bars = max(gridLine(t.y * 1.0 + 0.27, 0.010, e.y), gridLine(t.y + 0.73, 0.010, e.y));
      let fingers = 0.55 * gridLine(t.x * 18.0, 0.07, e.x * 18.0);
      let id = vec3i(i32(floor(t.x)), i32(floor(t.y)), 3);
      let tone = 0.75 + 0.5 * hash3(id);
      base = mix(base * tone, vec3f(0.62, 0.63, 0.66), max(bars, fingers) * 0.8);
      base = mix(base, vec3f(0.012, 0.011, 0.010), gap);
      metal = 0.35 * (1.0 - gap);
      rough = mix(0.30, 0.6, gap);
      f0 = 0.05;
    }
    case 5u: {
      // the arrays' backs: carbon cloth under a thin tan coat
      let t = (in.q.yz + in.q.zy * vec2f(1.0, -1.0)) * 180.0;
      let e = (fw.y + fw.z) * 180.0;
      let near = 1.0 - smoothstep(0.25, 0.8, e);
      base *= 1.0 + near * 0.12 * sin(t.x * 2.0 * PI) * sin(t.y * 2.0 * PI);
      rough = 0.5;
    }
    case 6u: {
      metal = 1.0;
      // brushed along the face, whichever it is
      let a = abs(Nm);
      let grain = select(select(vec3f(160.0, 160.0, 4.0), vec3f(4.0, 160.0, 160.0), a.y > 0.7), vec3f(160.0, 160.0, 4.0), a.x > 0.7);
      rough = 0.36 + 0.04 * noised(in.q * grain).x * (1.0 - smoothstep(0.15, 0.5, px * 160.0));
    }
    case 7u: { rough = 0.6; }
    case 8u: { rough = 0.55; f0 = 0.03; base *= 0.5; }
    case 9u: {
      // coated glass over a dark hollow
      base *= 0.15;
      rough = 0.05;
      f0 = 0.07;
    }
    case 10u: { metal = 1.0; rough = 0.24; }
    case 11u: { metal = 1.0; rough = 0.38; }
    case 13u: { metal = 0.75; rough = 0.42; }
    case 14u: {
      // sprayed foam, sanded: matt, its tone uneven by the hand and by the metre
      let n = noised(in.q * 1.7).x * 0.6 + noised(in.q * 9.0).x * 0.4 * (1.0 - smoothstep(0.2, 0.6, px * 9.0));
      base *= 1.0 + 0.10 * n;
      slope = 0.05 * noised(in.q * 40.0).yzw * (1.0 - smoothstep(0.15, 0.5, px * 40.0));
      rough = 0.85;
      f0 = 0.03;
    }
    case 15u: { rough = 0.7; }
    case 16u: {
      // the Atlas's tank, thin steel: bright, drawn lengthwise; the frost the oxygen makes of the night's moist air, from station 12 up,
      // its foot ragged, run down in streaks
      let around = atan2(in.q.z, in.q.y);
      let far = 1.0 - smoothstep(0.02, 0.2, px);
      let run = noised(vec3f(around * 9.0, in.q.x * 0.22, 3.0)).x;
      let fine = noised(in.q * vec3f(7.0, 16.0, 16.0)).x * far;
      metal = 1.0;
      rough = 0.17 + 0.05 * run;
      base *= 1.0 + 0.10 * noised(vec3f(around * 40.0, in.q.x * 0.6, 1.0)).x * far;
      let foot = -25.4 - 1.6 * run - 0.5 * fine;
      let white = u.comp.z * smoothstep(foot - 0.5, foot + 0.7, in.q.x) * (0.86 + 0.14 * run + 0.10 * fine);
      let k = clamp(white, 0.0, 1.0);
      base = mix(base, vec3f(0.74, 0.77, 0.80), k);
      metal = 1.0 - k;
      rough = mix(rough, 0.85, k);
      slope = k * 0.05 * noised(in.q * 21.0).yzw * (1.0 - smoothstep(0.15, 0.5, px * 21.0));
    }
    case 17u: {
      // painted skin on its stringers: a wave every 7 cm round
      let around = atan2(in.q.z, in.q.y) * 90.0;
      let r = max(length(in.q.yz), 0.1);
      let keep = 1.0 - smoothstep(0.5, 2.0, 90.0 * px / r);
      let s = 0.35 * keep * sin(around);
      slope = vec3f(0.0, -in.q.z, in.q.y) / r * s;
      rough = 0.55;
    }
    default: { rough = 0.55; }
  }
  if (any(slope != vec3f(0.0))) {
    let s = slope - Nm * dot(slope, Nm);
    let bent = normalize(Nm - s);
    N = normalize(toCam(bent, 0.0));
    // (a fold turned past the eye: brought back to its edge)
    N = normalize(N + V * max(0.0, 0.02 - dot(N, V)));
  }
  // (the creases gone under the pixel: they widen the gloss)
  if (in.kind.x < 3u) { rough = mix(rough, 0.42, smoothstep(0.004, 0.05, px)); }

  // (and the built shape's own turn within the pixel, added to α² — Kaplanyan & Hoffman 2016)
  rough = sqrt(sqrt(min(rough * rough * rough * rough + turn, 1.0)));

  let nv = clamp(dot(N, V), 1e-3, 1.0);
  let F0 = mix(vec3f(f0), base, metal);
  let albedo = base * (1.0 - metal);
  let E = u.sunE.rgb;
  let sky = in.col.w;
  let Lm = u.lightM.xyz;
  let nmL = dot(normalize(Nm), Lm);

  // what comes from around: the stars where the sky is open; the probe's own sunlit surfaces where it is not — warm (its copper and
  // gold), and only where it can see the side the Sun is on
  let R = reflect(-V, N);
  let own = (1.0 - sky) * (0.35 + 0.65 * smoothstep(-0.6, 0.7, nmL + 0.35)) * vec3f(0.050, 0.041, 0.034);
  let stars = sky * u.sunE.w * mix(vec3f(0.62, 0.72, 0.95), vec3f(1.0, 0.9, 0.75), 0.5 + 0.5 * R.y);
  let Fa = F0 + (max(vec3f(1.0 - rough), F0) - F0) * pow(1.0 - nv, 5.0);
  var col = (albedo + Fa * mix(1.0, 0.55, rough)) * ((own + stars) * u.more.z * E + sky * 0.03 * u.more.w);

  // the Sun
  let L = u.sun.xyz;
  let nl = dot(N, L);
  if (nl > 0.0 && E.x > 0.0 && u.more.z > 0.0) {
    let turn = 6.2831853 * fract(52.9829189 * fract(dot(in.pos.xy, vec2f(0.06711056, 0.00583715))));
    // (a crease of a wall the Sun grazes: lit by its own height, no more than the wall is seen from there)
    let grazed = smoothstep(-0.20, 0.02, nmL);
    let vis = shadowAt(in.m, Nm, turn) * grazed;
    if (vis > 0.0) {
      let H = normalize(L + V);
      let F = F0 + (1.0 - F0) * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0);
      col += (albedo * (1.0 - F) / PI + min(ggx(clamp(dot(N, H), 0.0, 1.0), nv, nl, rough, u.sun.w), 4e3) * F) * E * nl * vis * u.more.z;
    }
  }

  // its pad's floodlights (ship.wgsl padFlood: the same lamps, the same fall), its own flames: a long fire under it, broad in its gloss
  let night = nightLight(in.p, N, V, albedo, F0, nv, rough, sky);
  col += night.rgb;

  // the visit's light, by the camera: broad, white, never sharper than a hand's breadth (its pad lit: it is let down)
  let look = u.parts[in.kind.y].look;
  let fill = u.more.x * (1.0 - 0.9 * night.w);
  if (fill > 0.0) {
    let K = normalize(V + vec3f(0.35, 0.45, 0.0));
    let nk = max(dot(N, K), 0.0);
    let H = normalize(K + V);
    let F = F0 + (1.0 - F0) * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0);
    let spec = min(ggx(clamp(dot(N, H), 0.0, 1.0), nv, max(nk, 1e-3), max(rough, 0.33), 0.0), 6.0);
    col += (albedo / PI + spec * F) * (E * u.more.z + u.more.w) * nk * fill * mix(0.55, 1.0, sky);
  }
  // the inside of a bell while its engine burns: the throat white, the wall red towards its end (hydrogen's flame itself is not seen)
  let push = select(u.comp.y, u.comp.w, in.kind.y > 28u);
  if (in.kind.x == 15u && push > 0.0) {
    // (the Centaur's; the Atlas's own bells, deeper down the rocket: kerosene's)
    let atlas = in.kind.y > 28u;
    let deep = select(clamp((in.q.x + 11.6) / 1.75, 0.0, 1.0), clamp((in.q.x + 37.4) / 2.2, 0.0, 1.0), atlas);
    let hot = mix(vec3f(0.55, 0.10, 0.02), vec3f(1.0, 0.72, 0.45), deep * deep) * (0.25 + 5.0 * deep * deep * deep);
    col += hot * push * E.y * mix(3.2e-5, 0.05, u.more.z);
  }
  // the part shown: its edges drawn in light; the others held back
  col *= look.y;
  if (look.x > 0.0) {
    let edge = pow(1.0 - nv, 2.5);
    let beat = 0.8 + 0.2 * sin(2.4 * u.more.y);
    col += look.x * beat * vec3f(1.0, 0.56, 0.18) * (0.010 + 0.16 * edge) * E.x * u.more.z;
  }

  var o: FOut;
  o.color = vec4f(col * u.img.w, 1.0);
  o.depth = vec4f(dist, 1.0, 0.0, 1.0);
  return o;
}

@group(0) @binding(4) var boxColor: texture_2d<f32>;

struct CompOut {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) scaled: u32,
};

@vertex
fn compVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> CompOut {
  let uv = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  return CompOut(vec4f(uv * 2.0 - 1.0, 0.0, 1.0), ii);
}

fn boxAt(q: vec2i) -> vec4f {
  let dims = vec2i(textureDimensions(boxColor));
  if (any(q < vec2i(0)) || any(q >= dims)) { return vec4f(0.0); }
  return textureLoad(boxColor, q, 0);
}

@fragment
fn compFs(in: CompOut) -> @location(0) vec4f {
  // (into the render's image: its pixel; into the one shown, k times larger: the box read bilinearly)
  let k = select(1.0, max(u.comp.x, 1e-3), in.scaled == 1u);
  let r = in.pos.xy / k - u.box.xy - 0.5;
  let i = vec2i(floor(r));
  let f = r - floor(r);
  let a = mix(boxAt(i), boxAt(i + vec2i(1, 0)), f.x);
  let b = mix(boxAt(i + vec2i(0, 1)), boxAt(i + vec2i(1, 1)), f.x);
  return mix(a, b, f.y);
}
