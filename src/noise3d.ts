// Tiling 3D noises baked once into a texture (128³ rgba16float, 4 texels per lattice unit, period 32): r a gradient
// noise — the volumetric disk's turbulence reads it, a trilinear fetch instead of 8 hashed gradients a call (its 20–36
// noises a sample were half the cost of the thick disk) —; for the clouds (docs/PLAN-NUAGES-AAA.md N4: Nubis's noises),
// g a Perlin–Worley — a Perlin fBm remapped by an inverted Worley fBm: billowing domes, the cauliflower's —, b and a two
// inverted Worley fBms twice and four times finer — the detail that erodes a cloud's edges into wisps.
// Its depth holds four fields (PLAN-PLANETES-AAA P9 G8): the noises in slices 1–128, a guard on each side (slice 0 a copy
// of the noises' last, 129 of their first: the filtering wraps them as the sampler's repeat did — trace.wgsl noiseAt); then
// the giants' turbulence tile (system/giant-tile.ts) in slices 131–258, its frames in time, a guard on each side again;
// slice 260, a blue noise (scripts/build-blue-noise.ts: four independent channels, read texel by texel — trace.wgsl
// blueDraws, a sample's random numbers beyond its first: PLAN-GEANTES-VOLUME V6). Weather forms occupy the remaining slices.

import blueNoiseUrl from "../assets/noise/blue-noise-128.bin";

const N = 128;
export const NOISE_PERIOD = 32;
/** the blue noise's slice (trace.wgsl BLUE_Z) */
export const BLUE_Z = 260;
/** the giants' tile's first frame's slice and its frames (trace.wgsl TILE_Z0, TILE_FRAMES) */
export const TILE_Z0 = 131;
export const TILE_FRAMES = 128;

// Fixed memory, independent of the number of clouds. A work item builds a whole
// vertical column, so the two hemispheres share a prefix integral. No readback.
export const FORM_Z = BLUE_Z + 1;
export const FORM_LEVELS = 24;
export const FORM_COUNT = 8;
export const FORM_BAKE = `
@group(0) @binding(0) var atlas: texture_storage_3d<rgba16float, write>;

// Periodic jittered sites. Return normalized distance, growth and local offset.
// The nine neighbours include sites across the seam of the tile.
fn site(p: vec2f, cells: u32, salt: u32) -> vec4f {
  let x = p * f32(cells);
  var best = vec4f(9.0);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let g = floor(x) + vec2f(f32(i), f32(j));
      let w = vec2u(vec2i(g) & vec2i(i32(cells)-1));
      var h = (w.x + w.y*cells + salt) * 747796405u + 2891336453u;
      h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
      let r = vec3f(vec3u(h, h >> 8u, h >> 16u) & vec3u(255u)) / 255.0;
      let d = x - g - (0.18 + 0.64*r.xy);
      let rr = dot(d,d);
      if (rr < best.x) { best = vec4f(rr, r.z, d); }
    }
  }
  return vec4f(sqrt(best.x),best.yzw);
}

fn band(h: f32, centre: f32, radius: f32) -> f32 {
  return 1.0 - smoothstep(0.55,1.0,abs(h-centre)/max(radius,0.001));
}

@compute @workgroup_size(8,8)
fn sculpt(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy)+0.5)/128.0;
  let family = id.z+1u;
  let a = site(uv, 4u, family*887u);
  let b = site(uv, 8u, family*1237u);
  let c = site(uv, 16u, family*2659u);
  let cap = sqrt(max(0.0,1.0-3.1*a.x*a.x));
  let lobes = 0.18*(0.5-b.x) + 0.09*(0.5-c.x);
  let rise = cap*(0.44+0.38*a.y) + lobes;
  // Secondary updrafts within the cap. Centre their contribution over this periodic tile
  // so the towers gain rounded summits without lifting the entire cloud deck.
  let bud = sqrt(max(0.0,1.0-4.3*b.x*b.x));
  let crestOffset = cap*(0.22*(bud-0.47)+0.16*(0.4-c.x));
  let wave = sin(6.2831853*(uv.x*3.0+uv.y+0.12*sin(12.56637*uv.y)));
  var column: array<f32,${FORM_LEVELS}>;
  var sum = 0.0;
  for (var k=0u; k<${FORM_LEVELS}u; k++) {
    let h = f32(k)/${FORM_LEVELS - 1}.0;
    var d = 0.0;
    switch family {
      case 1u: { // clustered turrets with a common condensation level
        let turret = 0.42*(rise+crestOffset);
        d = max(band(h,0.13+turret,0.10+turret),0.72*band(h,0.24,0.22-b.x*0.24));
      }
      case 2u: { // shaft and a broad shelf
        d = max(band(h,0.41,0.43)*smoothstep(0.08,0.42,rise),band(h,0.84+lobes+0.36*crestOffset,0.116)*smoothstep(0.0,0.42,cap+0.12));
      }
      case 3u: { // streaks with trailing fall shafts
        let fibre = sin(6.2831853*(14.0*uv.y + 0.4*wave + h*h*1.6));
        d = (0.14+0.48*smoothstep(-0.4,0.9,fibre))*band(h,0.54+wave*0.17+lobes,0.24);
      }
      case 4u: { // stacked wave lenses
        let r = max(0.0,1.0-2.6*a.z*a.z-6.0*a.w*a.w);
        d = max(band(h,0.30+0.14*r,0.14*r),max(band(h,0.52+0.14*r,0.085*r),band(h,0.74+0.1*r,0.06*r)))*smoothstep(0.0,0.2,r);
      }
      case 5u: { // pendant lobes under a common canopy
        let drop = sqrt(max(0.0,1.0-4.7*b.x*b.x))*(0.35+0.25*b.y);
        let underside = 0.59 - drop + 0.045*(c.x-0.4);
        d = smoothstep(underside-0.05,underside+0.08,h)*(1.0-smoothstep(0.78+lobes,0.96+lobes,h));
      }
      case 6u: { d = band(h,0.36+lobes,0.17+0.22*cap+0.095*wave); }
      case 7u: { // wall, tilted updraft and layered rotating shelf
        let r = length(a.zw-vec2f(0.14*(h-0.5),0.0));
        let arm = 0.06*sin(21.0*r+6.2831853*h)*a.z;
        let wall = band(h,0.46,0.45)*(1.0-smoothstep(0.17,0.32,r+arm));
        let shelf = band(h,0.79-0.29*r+arm+lobes,0.085+0.055*cap);
        let crest = band(h,0.78+0.10*rise,0.14)*(1.0-smoothstep(0.10,0.34,r));
        d = max(wall,max(crest,shelf*(1.0-smoothstep(0.46,0.70,r))));
      }
      default: { d = band(h,0.29+0.26*rise,0.24+0.26*rise+0.035*wave); }
    }
    column[k] = d;
    sum += d;
  }
  var below = 0.0;
  for (var k=0u; k<${FORM_LEVELS}u; k++) {
    let d = column[k];
    let above = max(0.0,sum-below-d);
    let vis = 1.0/(1.0+0.24*vec2f(above,below));
    textureStore(atlas,vec3u(id.xy,${FORM_Z}u+id.z*${FORM_LEVELS}u+k),vec4f(d,vis,sum/${FORM_LEVELS}.0));
    below += d;
  }
}`;

// Giant-planet Cloud Lab formation atlas (Jupiter & Saturn): six volumetric families sculpted once on the GPU
// into the shared 3D noise texture (slices GFORM_Z .. NOISE_DEPTH - 1). Each voxel stores:
//   r: sculpted cloud skeleton density [0, 1]
//   g: upper-hemisphere sky aperture 1 / (1 + 0.28 * above)
//   b: lower-hemisphere deep-atmosphere aperture 1 / (1 + 0.28 * below) (warm NH4SH / thermal bounce)
//   a: column optical mass sum / GFORM_LEVELS (thick core sheltering + internal multi-scattering)
// Families (uv.x = zonal/tangential, uv.y = meridional/radial, h = normalized altitude):
//   0: Jovian zone billow mesas (upwelling NH3 cumulus-congestus & terraced domes)
//   1: Zonal jet shear bands (anisotropic Kelvin-Helmholtz billows, chevron wakes & festoon lanes)
//   2: Colossal moist supercell / mushball plume (spiraling updraft, cauliflower turrets, sheared anvil, overshooting dome & mammatus)
//   3: Anticyclonic vortex collar (Great Red Spot / Oval BA / polar cyclone spiral terraced ramparts)
//   4: Deep canyon decks (cavernous NH4SH & H2O undercut banks & overhanging shelves)
//   5: Stratospheric veil & gravity-wave cirrus (high-altitude fibrous ammonia ice streaks)
export const GFORM_Z = FORM_Z + FORM_COUNT * FORM_LEVELS;
export const GFORM_LEVELS = 24;
export const GFORM_COUNT = 6;
export const GIANT_FORM_BAKE = `
@group(0) @binding(0) var atlas: texture_storage_3d<rgba16float, write>;

fn site(p: vec2f, cells: u32, salt: u32) -> vec4f {
  let x = p * f32(cells);
  var best = vec4f(9.0);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let g = floor(x) + vec2f(f32(i), f32(j));
      let w = vec2u(vec2i(g) & vec2i(i32(cells) - 1));
      var h = (w.x + w.y * cells + salt) * 747796405u + 2891336453u;
      h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
      let r = vec3f(vec3u(h, h >> 8u, h >> 16u) & vec3u(255u)) / 255.0;
      let d = x - g - (0.16 + 0.68 * r.xy);
      let rr = dot(d, d);
      if (rr < best.x) { best = vec4f(rr, r.z, d); }
    }
  }
  return vec4f(sqrt(best.x), best.yzw);
}

fn band(h: f32, centre: f32, radius: f32) -> f32 {
  return 1.0 - smoothstep(0.52, 1.0, abs(h - centre) / max(radius, 0.001));
}

@compute @workgroup_size(8, 8)
fn sculptGiant(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / 128.0;
  let fam = id.z;
  let TAU = 6.2831853;
  // Multi-scale isotropic & zonally-stretched Voronoi sites for rich AAA Jovian cloud architecture
  let a = site(uv, 4u, (fam + 11u) * 977u);
  let b = site(uv, 8u, (fam + 11u) * 1543u);
  let c = site(uv, 16u, (fam + 11u) * 3187u);
  let d4 = site(uv, 32u, (fam + 11u) * 6311u);
  let az = site(vec2f(uv.x, fract(uv.y * 2.0)), 4u, (fam + 23u) * 1103u);
  let bz = site(vec2f(uv.x, fract(uv.y * 2.0)), 8u, (fam + 23u) * 2207u);
  let cz = site(vec2f(uv.x, fract(uv.y * 2.0)), 16u, (fam + 23u) * 4421u);
  let cap = sqrt(max(0.0, 1.0 - 2.9 * a.x * a.x));
  let capZ = sqrt(max(0.0, 1.0 - 2.8 * az.x * az.x));
  let micro = 0.06 * (0.5 - d4.x);
  let lobes = 0.21 * (0.5 - b.x) + 0.11 * (0.5 - c.x) + micro;
  let rise = cap * (0.50 + 0.42 * a.y) + lobes;
  let wave = sin(TAU * (uv.y * 3.0 + 0.20 * sin(TAU * (uv.x * 2.0)) + 0.09 * cos(TAU * (uv.x * 4.0 - uv.y * 2.0))));
  var column: array<f32, ${GFORM_LEVELS}>;
  var sum = 0.0;
  for (var k = 0u; k < ${GFORM_LEVELS}u; k++) {
    let h = f32(k) / ${GFORM_LEVELS - 1}.0;
    var d = 0.0;
    switch fam {
      case 0u: {
        // Jovian zone billow mesas: terraced NH3 condensation shelf + colossal multi-tiered cauliflower turrets
        let shelf = band(h, 0.22 + 0.07 * wave + 0.45 * lobes, 0.18 + 0.13 * cap);
        let mesa = band(h, 0.36 + 0.34 * rise, 0.16 + 0.30 * rise) * smoothstep(0.08, 0.38, cap + 0.10);
        let turret = band(h, 0.64 + 0.22 * (1.0 - b.x) + 0.08 * (1.0 - c.x), 0.14 + 0.11 * b.y) * smoothstep(0.26, 0.58, rise);
        let crown = band(h, 0.80 + 0.12 * (1.0 - c.x), 0.09) * smoothstep(0.45, 0.78, rise) * (0.55 + 0.45 * (1.0 - d4.x));
        d = max(shelf * 0.82, max(mesa, max(turret * 0.96, crown * 0.90)));
      }
      case 1u: {
        // Zonal jet shear bands: breaking Kelvin-Helmholtz wave curls, wind-torn streets & chevron wakes
        let curl = 0.26 * sin(TAU * (2.0 * uv.x + 1.10 * h)) + 0.13 * cos(TAU * (4.0 * uv.x - 1.50 * h));
        let kh = sin(TAU * (4.0 * uv.y + curl));
        let breaker = smoothstep(-0.30, 0.68, kh) * band(h, 0.42 + 0.20 * kh + 0.55 * lobes, 0.16 + 0.14 * capZ);
        let street = band(h, 0.55 + 0.15 * wave + 0.10 * (0.5 - bz.x), 0.13 + 0.11 * (1.0 - bz.x)) * (0.25 + 0.75 * capZ);
        let crest = band(h, 0.76 + 0.10 * kh + 0.05 * (0.5 - cz.x), 0.09) * smoothstep(0.18, 0.82, kh);
        d = max(breaker * 0.96, max(street * 0.80, crest * 0.68));
      }
      case 2u: {
        // Colossal Jovian supercell / mushball plume: spiraling updraft, cauliflower flank turrets, sheared anvil, overshooting dome & mammatus
        let shift = vec2f(0.18 * (h - 0.44), 0.07 * sin(TAU * h));
        let r = length(a.zw - shift);
        let spiral = 0.065 * sin(20.0 * r + TAU * h) * a.z;
        let shaft = band(h, 0.36, 0.38) * (1.0 - smoothstep(0.15, 0.35, r + spiral));
        let turret = band(h, 0.48 + 0.18 * (0.5 - b.x) + 0.06 * (0.5 - c.x), 0.24)
          * (1.0 - smoothstep(0.22, 0.48, r)) * (0.62 + 0.38 * (1.0 - b.x));
        // Broad sheared anvil canopy + crisp overshooting dome at the core
        let anvil = band(h, 0.79 - 0.13 * r + 0.55 * lobes, 0.10 + 0.05 * cap) * (1.0 - smoothstep(0.46, 0.76, r));
        let dome = band(h, 0.89 + 0.08 * cap + micro, 0.10) * (1.0 - smoothstep(0.07, 0.27, r));
        // Pendant mammatus pouches hanging under the anvil overhang
        let drop = sqrt(max(0.0, 1.0 - 4.6 * b.x * b.x)) * (0.24 + 0.18 * b.y);
        let mamUnder = 0.70 - drop + 0.045 * (c.x - 0.4);
        let mammatus = smoothstep(mamUnder - 0.045, mamUnder + 0.065, h) * (1.0 - smoothstep(0.76, 0.85, h))
          * smoothstep(0.20, 0.38, r) * (1.0 - smoothstep(0.48, 0.74, r));
        d = max(max(shaft, turret * 0.94), max(max(anvil, dome), mammatus * 0.88));
      }
      case 3u: {
        // Anticyclonic vortex collar: crisp multi-tiered spiral terraced ramparts (Great Red Spot / Oval BA / polar eyewall)
        let groove = sin(TAU * (5.0 * uv.y + 0.36 * sin(TAU * (2.0 * uv.x + 0.40 * h)) + 0.34 * h));
        let step1 = band(h, 0.24 + 0.07 * groove, 0.20 + 0.08 * capZ);
        let step2 = band(h, 0.52 + 0.09 * groove + 0.45 * lobes, 0.16 + 0.08 * (1.0 - bz.x)) * (0.48 + 0.52 * smoothstep(-0.35, 0.72, groove));
        let step3 = band(h, 0.78 + 0.08 * groove + 0.50 * lobes, 0.12 + 0.06 * cap) * smoothstep(-0.15, 0.78, groove + 0.32 * cap);
        let lip = band(h, 0.88 + 0.05 * (0.5 - cz.x), 0.07) * smoothstep(0.25, 0.85, groove);
        d = max(step1 * 0.82, max(step2 * 0.95, max(step3, lip * 0.85)));
      }
      case 4u: {
        // Deep canyon decks (NH4SH & H2O): cavernous undercut cliffs, overhanging arches & layered mesas
        let cut = 0.26 + 0.26 * (1.0 - cap) - 0.11 * (0.5 - b.x) + micro;
        let overhang = smoothstep(cut - 0.05, cut + 0.09, h) * (1.0 - smoothstep(0.75 + lobes, 0.94 + lobes, h));
        let pillar = band(h, 0.40 + 0.16 * rise, 0.34) * smoothstep(0.22, 0.56, cap);
        let ledge = band(h, 0.66 + 0.10 * wave + 0.05 * (0.5 - c.x), 0.13) * (0.48 + 0.52 * (1.0 - b.x));
        d = max(overhang * smoothstep(0.10, 0.44, cap + 0.22 * (1.0 - b.x)), max(pillar * 0.92, ledge * 0.76));
      }
      default: {
        // High-altitude stratospheric ammonia veil & mesoscale gravity-wave cirrus
        let fibre = sin(TAU * (10.0 * uv.y + 0.45 * wave + 1.35 * h * h));
        let grav = sin(TAU * (6.0 * uv.x + 2.0 * uv.y + 0.25 * sin(TAU * 3.0 * uv.y)));
        let sheet = (0.14 + 0.56 * smoothstep(-0.30, 0.85, fibre)) * band(h, 0.52 + 0.16 * wave + 0.5 * lobes, 0.20);
        let ripple = (0.10 + 0.42 * smoothstep(-0.15, 0.90, grav)) * band(h, 0.66 + 0.08 * grav, 0.13);
        d = max(sheet, ripple * 0.78);
      }
    }
    column[k] = clamp(d, 0.0, 1.0);
    sum += column[k];
  }
  var below = 0.0;
  for (var k = 0u; k < ${GFORM_LEVELS}u; k++) {
    let d = column[k];
    let above = max(0.0, sum - below - d);
    let vis = 1.0 / (1.0 + 0.32 * vec2f(above, below));
    textureStore(atlas, vec3u(id.xy, ${GFORM_Z}u + fam * ${GFORM_LEVELS}u + k), vec4f(d, vis, sum / ${GFORM_LEVELS}.0));
    below += d;
  }
}`;

/** Depth including both guards, the giants, blue noise, Earth weather atlas and giant cloud atlas (trace.wgsl NOISE_DZ). */
export const NOISE_DEPTH = GFORM_Z + GFORM_COUNT * GFORM_LEVELS;
const BAKE = `
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn grad(h: u32, d: vec3f) -> f32 {
  let g = vec3f(f32(h & 0x3ffu), f32((h >> 10u) & 0x3ffu), f32((h >> 20u) & 0x3ffu)) * (2.0 / 1023.0) - 1.0;
  return dot(g, d);
}
// (the tracer's gnoise, its lattice wrapped every ${NOISE_PERIOD} units)
fn gnoiseP(p: vec3f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let P = ${NOISE_PERIOD}u;
  let b = vec3u(vec3i(i) % vec3i(i32(P)) + vec3i(i32(P))) % vec3u(P);
  let b1 = (b + 1u) % vec3u(P);
  let z0 = pcg(b.z);
  let z1 = pcg(b1.z);
  let y00 = pcg(b.y ^ z0);
  let y10 = pcg(b1.y ^ z0);
  let y01 = pcg(b.y ^ z1);
  let y11 = pcg(b1.y ^ z1);
  let n0 = grad(pcg(b.x ^ y00), f);
  let n1 = grad(pcg(b1.x ^ y00), f - vec3f(1.0, 0.0, 0.0));
  let n2 = grad(pcg(b.x ^ y10), f - vec3f(0.0, 1.0, 0.0));
  let n3 = grad(pcg(b1.x ^ y10), f - vec3f(1.0, 1.0, 0.0));
  let n4 = grad(pcg(b.x ^ y01), f - vec3f(0.0, 0.0, 1.0));
  let n5 = grad(pcg(b1.x ^ y01), f - vec3f(1.0, 0.0, 1.0));
  let n6 = grad(pcg(b.x ^ y11), f - vec3f(0.0, 1.0, 1.0));
  let n7 = grad(pcg(b1.x ^ y11), f - vec3f(1.0, 1.0, 1.0));
  return 1.6 * mix(mix(mix(n0, n1, u.x), mix(n2, n3, u.x), u.y), mix(mix(n4, n5, u.x), mix(n6, n7, u.x), u.y), u.z);
}
// (Worley: the distance to the nearest of one point a cell — C cells over the period, wrapped —, inverted: 1 at a point, 0
// a cell's width off)
fn worley(p: vec3f, C: u32) -> f32 {
  let q = p * (f32(C) / f32(${NOISE_PERIOD}u));
  let i = vec3i(floor(q));
  let f = q - floor(q);
  var d = 9.0;
  for (var z = -1; z <= 1; z++) {
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let o = vec3i(x, y, z);
        let c = vec3u((i + o + vec3i(i32(C) * 64)) % vec3i(i32(C)));
        let h = pcg(c.x ^ pcg(c.y ^ pcg(c.z ^ (C * 7919u))));
        let pt = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
        d = min(d, length(vec3f(o) + pt - f));
      }
    }
  }
  return clamp(1.0 - d, 0.0, 1.0);
}
fn worleyFbm(p: vec3f, C: u32) -> f32 { return 0.625 * worley(p, C) + 0.25 * worley(p, C * 2u) + 0.125 * worley(p, C * 4u); }
struct Slice { z: f32 };
@group(0) @binding(0) var<uniform> S: Slice;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(uv * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) q: vec4f) -> @location(0) vec4f {
  // (texel centres: the lattice sampled at a quarter unit)
  let p = vec3f(q.xy, S.z + 0.5) * ${NOISE_PERIOD / N};
  // (the Perlin fBm brought to 0…1, remapped by the Worley's — remap(perlin, worley − 1, 1, 0, 1): the Worley's cells cut
  // it into round domes)
  let perlin = clamp(0.5 + 0.5 * (0.6 * gnoiseP(p) + 0.3 * gnoiseP(p * 2.0) + 0.1 * gnoiseP(p * 4.0)), 0.0, 1.0);
  let w0 = worleyFbm(p, 8u);
  let pw = clamp((perlin - (w0 - 1.0)) / (2.0 - w0), 0.0, 1.0);
  return vec4f(gnoiseP(p), pw, worleyFbm(p, 16u), worleyFbm(p, 32u));
}`;

export function bakeNoise3d(device: GPUDevice): GPUTexture {
  const tex = device.createTexture({
    size: [N, N, NOISE_DEPTH],
    dimension: "3d",
    format: "rgba16float",
    // (the giants' tile written in by a compute pass: giant-tile.ts)
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.RENDER_ATTACHMENT |
      GPUTextureUsage.STORAGE_BINDING |
      GPUTextureUsage.COPY_SRC |
      GPUTextureUsage.COPY_DST,
  });
  void bakeInto(device, tex);
  void loadBlueNoise(device, tex);
  return tex;
}

/** the noises and the formations baked into the texture once their three pipelines are in — compiled asynchronously (B5, 16 Dec 2026 —
 *  LOAD-4: synchronously before, at the renderer's creation); until then the texture reads 0, long before the first traced image (its
 *  kernel's compile is seconds) */
async function bakeInto(device: GPUDevice, tex: GPUTexture) {
  const mod = device.createShaderModule({ code: BAKE, label: "noise bake" });
  let pipe: GPURenderPipeline, sculpt: GPUComputePipeline, sculptGiant: GPUComputePipeline;
  try {
    [pipe, sculpt, sculptGiant] = await Promise.all([
      device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module: mod, entryPoint: "vs" },
        fragment: { module: mod, entryPoint: "fs", targets: [{ format: "rgba16float" }] },
        primitive: { topology: "triangle-list" },
      }),
      device.createComputePipelineAsync({
        layout: "auto",
        compute: { module: device.createShaderModule({ code: FORM_BAKE, label: "weather formations" }), entryPoint: "sculpt" },
      }),
      device.createComputePipelineAsync({
        layout: "auto",
        compute: {
          module: device.createShaderModule({ code: GIANT_FORM_BAKE, label: "giant cloud formations" }),
          entryPoint: "sculptGiant",
        },
      }),
    ]);
  } catch (e) {
    console.warn("noise bake: not compiled", e);
    return;
  }
  const bufs: GPUBuffer[] = [];
  const enc = device.createCommandEncoder();
  const view = tex.createView();
  // (slice s the noises' z = s − 1, wrapped: the guards 0 and N + 1 their last and first)
  for (let s = 0; s < N + 2; s++) {
    const buf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buf, 0, new Float32Array([(s + N - 1) % N, 0, 0, 0]));
    bufs.push(buf);
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view, depthSlice: s, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
    });
    pass.setPipeline(pipe);
    pass.setBindGroup(
      0,
      device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: buf } }] }),
    );
    pass.draw(3);
    pass.end();
  }
  const bake = enc.beginComputePass({ label: "weather formations" });
  bake.setPipeline(sculpt);
  bake.setBindGroup(0, device.createBindGroup({ layout: sculpt.getBindGroupLayout(0), entries: [{ binding: 0, resource: view }] }));
  bake.dispatchWorkgroups(N / 8, N / 8, FORM_COUNT);
  bake.end();
  const bakeGiant = enc.beginComputePass({ label: "giant cloud formations" });
  bakeGiant.setPipeline(sculptGiant);
  bakeGiant.setBindGroup(
    0,
    device.createBindGroup({ layout: sculptGiant.getBindGroupLayout(0), entries: [{ binding: 0, resource: view }] }),
  );
  bakeGiant.dispatchWorkgroups(N / 8, N / 8, GFORM_COUNT);
  bakeGiant.end();
  device.queue.submit([enc.finish()]);
  void device.queue.onSubmittedWorkDone().then(() => bufs.forEach((b) => b.destroy()));
}

/** a float in [2⁻¹⁴, 1) as a half's bits (rounded to nearest; the two lowest ranks clamped to the smallest normal) */
export function half(x: number): number {
  const v = Math.min(Math.max(x, 2 ** -14), 1 - 2 ** -11);
  const e = Math.floor(Math.log2(v));
  const m = Math.round((v / 2 ** e - 1) * 1024);
  return m === 1024 ? ((e + 16) << 10) | 0 : ((e + 15) << 10) | m;
}

/** the blue noise into its slice: each channel's rank r as (r + ½) / 16 384 — until it lands, the slice reads 0 (the draws
 *  then the golden-ratio walk alone) */
async function loadBlueNoise(device: GPUDevice, tex: GPUTexture) {
  try {
    const ranks = new Uint16Array(await (await fetch(blueNoiseUrl)).arrayBuffer());
    const px = new Uint16Array(ranks.length);
    for (let i = 0; i < ranks.length; i++) px[i] = half((ranks[i]! + 0.5) / (N * N));
    device.queue.writeTexture({ texture: tex, origin: [0, 0, BLUE_Z] }, px, { bytesPerRow: N * 8, rowsPerImage: N }, [N, N, 1]);
  } catch (e) {
    console.warn("blue noise: not loaded", e);
  }
}
