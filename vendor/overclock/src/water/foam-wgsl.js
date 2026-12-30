// How foam looks, from bubbles of a millimetre to a raft seen from far: pure
// WGSL functions, no bindings. The same for every kind of water.
//
// From Swash by Zicore (src/shaders/foam.wgsl), MIT, Copyright (c) 2026
// Zicore; what was changed for this engine says so. The licence text is in
// LICENSES.md here. The textures it reads are made by foam-bake.js.
import {CARRIED} from './fields.js'
export const foamWgsl=/* wgsl */`
// Foam look: turns the simulated foam density (cells of a few centimetres) into visible foam
// at millimetre scale. Pure functions, no bindings. Textures come from createFoamTextures().
//
// Idea: one continuous field T, the local foam thickness, decides everything.
//   T <= 0        no foam
//   0 .. 0.5      single bubbles, clusters, then a closed raft (each bubble has its own threshold);
//                 on thin foam a bubble is a clear dome with a bright crescent towards the sun
//   0.25 .. 0.95  fine foam fills the gaps: first a veil, then white; up close single small bubbles
//                 of 1 to 2.6 mm (foam_froth), first scattered beads, then a closed grainy sheet
//   > 0.6         the fine foam walls the bubbles in: they open into dark pits; closed white cover
//                 growing into mounds, with sparse large bubbles of 9 to 33 mm standing out
// T is the density compared with a baked lace pattern that moves with the water. Both drift
// phases are blended inside that pattern, before anything is compared, so a phase change never
// shows as a cross-fade.

// How new the foam is, full of what a wave has just beaten into it: no large bubbles lie on that yet.
var<private> wl_fresh: f32;
const foam_RAFT_TILE: f32 = 0.78;
const foam_DOME_TILE: f32 = 1.4;
const foam_LACE_TILE: f32 = 6.4;

/** Range of T and of its spread inside a pixel that the response table covers. */
const foam_T_MIN: f32 = -0.6;
const foam_T_MAX: f32 = 3.4;
const foam_SPREAD_MAX: f32 = 0.8;

/** Height of a foam ridge, and of the lumps in thick foam per unit of the lace field, in metres. */
const foam_RIDGE: f32 = 0.040;
const foam_LUMP: f32 = 0.025;
/** Height of the largest raft bubble and mean diameter of the raft bubbles, in metres. */
const foam_RAFT_HEIGHT: f32 = 0.0027;
const foam_RAFT_BUBBLE: f32 = 0.0053;
/** The lace once more at a smaller scale: how much smaller, its share of the thickness, its share of the relief. */
const foam_CRUMB_SCALE: f32 = 4.5;
const foam_CRUMB: f32 = 0.46;
const foam_CRUMB_RELIEF: f32 = 0.22;
/**
 * How much faster than its thickness the cover of foam comes and goes across the edge of a patch: 1 is the raft of
 * single bubbles of quiet foam. Surf tears its foam, whose edges end within a few bubbles (foam_TORN); the flecks of
 * a brook are thin all over (foam_LOOSE).
 */
const foam_TORN: f32 = 1.9;
const foam_LOOSE: f32 = 1.2;
const foam_TORN_AT: f32 = 0.45;
/** Below this thickness not even the loosest foam shows anything. */
const foam_LEAST: f32 = foam_TORN_AT - foam_TORN_AT / foam_LOOSE;
/** Speed of the overturning surface relative to the speed of the bore, and lifetime in seconds.
 *  (Changed for this engine: it was 1.22 of it. In rapids this lace stands in for the one that is
 *  drawn out, and there it has to go as fast as the water: check-water-foam.js measures it.) */
const foam_TURN_SPEED: f32 = 1.0;
const foam_TURN_PERIOD: f32 = 0.40;

fn foam_turn_share(intensity: f32) -> f32 { return smoothstep(0.025, 0.58, intensity); }
/** Footprint scale for the small bubbles, below 1 = crisper. Temporal anti-aliasing cleans up the rest. */
const foam_SHARP: f32 = 0.55;
/** Large bubbles are spheres whose middle lies this far below the surface, in radii of the circle where they meet the foam. */
const foam_DOME_SINK: f32 = 0.25;
const foam_DOME_R2: f32 = 1.0 + foam_DOME_SINK * foam_DOME_SINK;
/** Share of the area that large bubbles would cover if all candidates were shown, measured on the baked texture. */
const foam_DOME_COVER: f32 = 0.34;
/**
 * The fine foam itself, once its bubbles are larger than a pixel: the raft texture once more, this much
 * smaller (bubbles of 1.0 to 2.6 mm, mean diameter foam_FROTH_BUBBLE) and turned against the raft, so the
 * two never line up. Further away it is the share foam_fine() of the response table, as before.
 */
const foam_FROTH_SCALE: f32 = 0.3;
const foam_FROTH_BUBBLE: f32 = 0.0016;
const foam_FROTH_TURN: mat2x2f = mat2x2f(0.8, 0.6, -0.6, 0.8);
/** Share of the small bubbles that open into tiny dark pits in closed foam. */
const foam_FROTH_PITS: f32 = 0.12;

struct FoamInput {
  xz: vec2f,           // world position, metres
  posA: vec2f,         // material coordinates of both drift phases, metres
  posB: vec2f,
  jacA: mat2x2f,       // d pos / d xz, columns are d/dx and d/dz
  jacB: mat2x2f,
  weightB: f32,        // 0 = only A, 1 = only B
  density: f32,        // bulk amount per cell, from 0 (bare) to 2 (thick and fresh)
  densitySlope: vec2f, // d density / d xz, per metre
  roller: f32,         // how much of what is here is a breaking front, or as churned as one
  came: vec4f,         // how far what is churned has come since the middle of the turn of each of its two copies
  depth: f32,          // water depth, metres
  dx: vec2f,           // world xz covered by one pixel step to the right and down
  dy: vec2f,
  sun: vec3f,          // unit vector towards the sun
  view: vec3f,         // unit vector towards the eye
  time: f32,
  fine: f32,           // how many times smaller by half the pattern is than on a sea: eddies are as large as the
                       // water is deep, and what they tear is no larger (0 surf, 2 a brook)
  streaks: f32,        // 1 where it is drawn out into streaks and stays that way (what runs up a beach), else 0
}

struct FoamSurface {
  coverage: f32,       // share of the pixel that hides the background
  white: f32,          // parts of the coverage: fine white foam,
  film: f32,           //   bubble walls,
  pit: f32,            //   windows of bubbles that sit in thick foam
  dim: f32,            //   shaded far side of single bubbles, nearly black
  height: f32,         // metres above the water
  slope: vec2f,        // d height / d xz of the white foam
  filmSlope: vec2f,    // same for the bubble walls
  occlusion: f32,      // share of the sky that reaches the surface
  shadow: f32,         // share of the sun that reaches the surface (self shadowing only)
  thickness: f32,      // the field T
  gloss: f32,          // radius of curvature of the visible film over the pixel size, 0 = unresolved
  crease: f32,         // light the fine foam keeps in the creases between its own bubbles, mean 1
  froth: f32,          // share of the white that is resolved small bubbles, each with its own mirror image of the sun
  frothSlope: vec2f,   // slope of their caps
  frothGloss: f32,     // their radius of curvature over the pixel size
  sparkle: f32,        // sun glints of bubbles smaller than a pixel: radiance over sun irradiance and film reflectance
  tint: vec3f,         // thin-film colour of the films of large bubbles, mean 1
  mirror: f32,         // share of clear film on large bubbles, which mirrors the sky
}

struct FoamLight {
  sun: vec3f,          // unit vector towards the sun
  sunE: vec3f,         // irradiance facing the sun, scene shadows already applied
  skyE: vec3f,         // irradiance of the open sky on level ground
}

// ------------------------------------------------------------------ small helpers

fn foam_hash21(p: vec2f) -> f32 {
  let q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  let r = q + dot(q, q.yzx + 33.33);
  return fract((r.x + r.y) * r.z);
}

/** Spherical cap over the unit circle that stands 0.62 radii high: 1 in the middle, 0 at the edge. */
fn foam_cap(rho: f32) -> f32 {
  return max(sqrt(max(1.2455 - rho * rho, 0.0)) - 0.496, 0.0) / 0.62;
}

/** Steepness of that cap. */
fn foam_cap_slope(rho: f32) -> f32 {
  let r = min(rho, 1.0);
  return r / sqrt(1.2455 - r * r);
}

/** Slow bend of the material coordinates, so the lace tile never lines up with itself. */
fn foam_warp(p: vec2f) -> vec2f {
  let a = sin(p.yx * vec2f(0.83, 0.71) + vec2f(1.3, 4.1));
  let b = sin(p.yx * vec2f(0.37, 0.43) + a * 0.8 + vec2f(2.7, 0.4));
  return vec2f(a.x * 0.13 + b.x * 0.34, a.y * 0.15 + b.y * 0.31);
}

/**
 * Phase weight at a place. Patches switch one after the other, spread evenly over the half period, so
 * the beach never changes its pattern in step. Where one phase is drawn out much further than the
 * other, the less stretched one takes over earlier, but within half of the spread only: sheared foam
 * does not switch all at once either. Every switch takes 0.4 of the half period and is over a little
 * before the next reset, so the phase that starts anew has no weight in that frame at any frame rate.
 */
fn foam_phase_weight(weightB: f32, xz: vec2f, ratioA: f32, ratioB: f32) -> f32 {
  let s = 0.5 * (sin(xz.x * 5.1 + 2.0 * sin(xz.y * 2.3)) + sin(xz.y * 4.3 + 2.0 * sin(xz.x * 1.9 + 1.7)));
  // Two waves add up to values near zero more often than to the extremes; this evens them out over 0..1.
  let n = 0.5 + 0.5 * s * (1.5 - 0.5 * s * s);
  let lean = log2(ratioB / ratioA);
  let start = 0.04 + 0.52 * mix(n, select(0.0, 1.0, lean > 0.0), 0.5 * smoothstep(0.5, 2.0, abs(lean)));
  return smoothstep(0.0, 1.0, clamp((weightB - start) / 0.4, 0.0, 1.0));
}

// ------------------------------------------------------------------ density to thickness
// T = mean(D) - spread(D) * G. The lace rank G is approximately normal. A pixel that
// covers many holes can therefore recover their mean response from just two moments.
struct FoamProfile {
  mean: f32,
  spread: f32,
  slope: vec2f, // derivatives of mean and spread with respect to the simulated density
}

// Bubbles pile up along cell walls and at junctions. More foam increases the variation
// in thickness as well as the mean, so even a rich raft has thin windows between its
// white mounds. As the raft drains, the same openings widen through the thinner links.
fn foam_profile(D: f32, lacing: f32) -> FoamProfile {
  let d = max(D, 1e-4);
  let k = 1.0 / (1.0 + 0.22 * d);
  let amount = d * k;
  let mean = 1.25 * amount - 0.12 + 0.3 * log(d / (d + 0.15));
  let spread = 0.28 + 0.32 * amount * lacing;
  let slope = vec2f(1.25 * k * k + 0.045 / (d * (d + 0.15)), 0.32 * k * k * lacing);
  return FoamProfile(mean, spread, slope);
}

fn foam_lump(D: f32) -> f32 { return foam_LUMP * smoothstep(0.35, 1.5, D); }

/** Height of the white foam from its thickness and the lace value G. */
fn foam_relief(T: f32, G: f32, lump: f32) -> f32 {
  let t = max(T - 0.3, 0.0);
  return foam_RIDGE * t * t / (0.25 + t * (0.6 + t)) - lump * G;
}

/** d height / d T of the first part. */
fn foam_relief_slope(T: f32) -> f32 {
  let t = max(T - 0.3, 0.0);
  let q = 0.25 + t * (0.6 + t);
  return foam_RIDGE * t * (0.5 + 0.6 * t) / (q * q);
}

// ------------------------------------------------------------------ millimetre scale

struct FoamMicro {
  white: f32, film: f32, pit: f32, dim: f32,
  edge: f32,           // 0 = top .. 1 = foot of the visible dome
  crumb: f32,          // 1 = a lump of fine foam instead of an open bubble
}

/**
 * Share of raft bubbles that are visible at thickness T: more and more until the raft closes, then
 * some drown in fine foam. patch (0..1) makes some areas of thick foam more pitted than others.
 */
fn foam_alive(T: f32, patch01: f32) -> f32 {
  return smoothstep(0.0, 0.5, T) * mix(1.0, mix(0.45, 1.0, patch01), smoothstep(0.55, 1.15, T));
}

/**
 * Level of the fine foam around a raft bubble, 1 = the bubble's top. Above it the bubble shows as a
 * smaller dome, in closed foam as the opening of a cavity whose size follows the bubble.
 */
fn foam_level(T: f32) -> f32 {
  return 0.58 * smoothstep(0.15, 1.15, T) + 0.16 * smoothstep(1.2, 2.6, T);
}

/** Area occupied by fine foam. Up close foam_froth resolves it into its own bubbles. */
fn foam_fine(T: f32) -> f32 { return smoothstep(0.25, 0.95, T); }

// A single layer can cover a cell and still let the water show through. Approximate
// diffuse reflectance by the two-flux law tau / (1 + tau), as seen from below in
// under_foam. Measure thickness from the first fine bubbles and normalise to the
// calibrated white of a thick mound at five scattering lengths.
fn foam_scatter(T: f32) -> f32 {
  let tau = 3.2 * max(T - 0.25, 0.0);
  return min(1.0, 1.2 * tau / (1.0 + tau));
}

/** 1 where the fine foam is thick enough to wall a bubble in: its window then opens into a dark cavity. Never above foam_fine. */
fn foam_closed(T: f32) -> f32 { let f = foam_fine(T); return f * smoothstep(0.4, 0.8, f); }

/**
 * Optics of one small bubble: share of lit film (x), open window (y) and shade (z). Whatever is left
 * of 1 is the fine foam of a cavity wall in plain light.
 * edge: 0 = middle .. 1 = outline, side: +1 towards the sun .. -1 away from it, solid: 1 = sits in closed foam,
 * aa: size of a pixel in bubble radii.
 */
fn foam_bubble(edge: f32, side: f32, solid: f32, aa: f32) -> vec3f {
  // On thin foam a bubble is a clear dome: a faint veil, and a bright crescent where the film near the
  // outline faces the sun. The crescent is the disc minus a smaller one shifted away from the sun,
  // thickest towards the sun, gone on the far side, where a grey line remains.
  let moon = edge * edge + 0.5 * edge * side - 0.5775;
  let k = 0.07 + aa;
  let film0 = 0.03 + 0.97 * smoothstep(0.03 - k, 0.03 + k, moon);
  let shade0 = smoothstep(0.85, 0.97, edge) * (1.0 - smoothstep(-0.4, 0.3, side)) * 0.5;
  // In closed foam the window opens into a cavity: a dark core that fades into its walls, the far
  // wall a little lit by the sun and the near one in shade (foam_surface turns the normal over).
  let toward = smoothstep(-0.5, 0.5, side);
  let wall = smoothstep(0.45, 0.80, edge) * (1.0 - smoothstep(0.85, 1.0, edge));
  let film1 = wall * (1.0 - toward) * 0.45;
  let shade1 = wall * toward * 0.45;
  let core = 1.0 - smoothstep(0.30, 0.95, edge);
  return vec3f(mix(film0, film1, solid), mix(1.0 - film0 - shade0, core, solid), mix(shade0, shade1, solid));
}

/**
 * The same for a large bubble, fitted to large bubbles on a real beach. Sum <= 1, the rest shows what lies
 * behind. Seen across, from the sun to the far side: a crescent as bright as the foam, a grey window,
 * a dark core, and in thick foam a light far rim where the light that went through the bubble lands.
 */
fn foam_bubble_large(edge: f32, side: f32, solid: f32) -> vec3f {
  let s = side * edge;
  // Where the film is clear the lit foam below shows: the far rim, and in thick foam the floor below the sun side.
  let clear = solid * (0.9 * smoothstep(0.5, 0.95, -s) + 0.35 * smoothstep(-0.2, 0.4, s) * (1.0 - smoothstep(0.7, 0.95, s)));
  let rim = smoothstep(0.75, 1.0, edge) * (1.0 - solid);
  let wall = mix(mix(0.16, 0.05, solid) + 0.22 * rim, 0.92, smoothstep(mix(0.52, 0.42, solid), 0.86, s));
  let lee = mix(0.20, 0.60, solid) * (1.0 - smoothstep(-0.42, 0.10, s));
  return vec3f(wall * (1.0 - lee), (1.0 - wall) * (1.0 - lee), lee) * (1.0 - clear);
}

/** In closed foam about a third of the small bubbles are covered by fine foam and show as a crumb. 1 = covered. */
fn foam_covered(order: f32) -> f32 { return smoothstep(0.35, 0.75, sin(order * 173.0)); }

/**
 * One small bubble against the fine foam around it.
 * h is its height at this point, top the height of its middle, side is +1 towards a low sun and
 * -1 away from it, order its pop order, blur is 0 (resolved) .. 1 (smaller than a pixel),
 * aa the size of a pixel in bubble radii.
 */
fn foam_micro(h: f32, top: f32, T: f32, side: f32, order: f32, blur: f32, aa: f32) -> FoamMicro {
  var o: FoamMicro;
  let level = foam_level(T);
  let fine = foam_fine(T);
  let w = 0.05 + 0.3 * blur;
  let a = 0.3 * aa;
  // Height on the bubble's own cap, 1 = its top. A popping bubble shrinks through the second factor.
  let c = h / max(top, 1e-4);
  // The outline itself carries the crescent, so it may only fade over the last sliver.
  // Softened by the pixel size evenly to both sides, so the bubble keeps its area at every distance.
  let bump = smoothstep(level - w * 0.4 - a, level + w + a, c) * smoothstep(0.0, 0.025 + 0.2 * blur, h);
  // What stands out of the fine foam is a smaller dome of the same roundness.
  o.edge = sqrt(1.0 - clamp((c - level) / max(1.0 - level, 0.05), 0.0, 1.0));
  let covered = foam_covered(order) * smoothstep(0.75, 1.0, fine);
  let open = bump * (1.0 - covered);
  o.crumb = bump * covered;
  let closed = foam_closed(T);
  let part = foam_bubble(o.edge, side, closed, aa);
  o.film = open * part.x;
  o.dim = open * part.z;
  o.pit = open * part.y * closed;
  // Apply this before the response bake averages unresolved bubbles and holes.
  o.white = (fine * (1.0 - o.film - o.dim) - o.pit) * foam_scatter(T);
  return o;
}

/** What the flow did to the material around a point. */
struct FoamStrain {
  big: f32,            // strongest compression, 1 = undistorted
  ratio: f32,          // longest over shortest axis
  back: mat2x2f,       // material offset -> world offset, shortest axis keeps its length
}

fn foam_strain(jac: mat2x2f) -> FoamStrain {
  var o: FoamStrain;
  let det = jac[0].x * jac[1].y - jac[1].x * jac[0].y;
  let sum = dot(jac[0], jac[0]) + dot(jac[1], jac[1]);
  let root = sqrt(max(sum * sum - 4.0 * det * det, 0.0));
  o.big = sqrt(max(0.5 * (sum + root), 1e-4));
  o.ratio = o.big / max(sqrt(max(0.5 * (sum - root), 0.0)), 0.05 * o.big);
  let k = select(-1.0, 1.0, det >= 0.0) / max(abs(det), 0.05 * o.big * o.big) * o.big;
  o.back = mat2x2f(vec2f(jac[1].y, -jac[0].y) * k, vec2f(-jac[1].x, jac[0].x) * k);
  return o;
}

/** One drift phase at one point, prepared for the bubble textures. */
struct FoamPhase {
  pos: vec2f,          // position in the bubble pattern, metres
  gx: vec2f,           // pixel footprint in the bubble pattern
  gy: vec2f,
  w: f32,
  round: f32,          // how far a small bubble is pulled back into shape
  size: f32,           // world size of a bubble over its baked size
  back: mat2x2f,
  fwd: mat2x2f,        // world offset -> offset in the bubble pattern
  seam: f32,           // 0 at the border between two copies of the pattern, where a large bubble would be cut
  same: f32,           // 1 = the other phase has its bubbles in the same places
}

fn foam_phase(pos: vec2f, jac: mat2x2f, st: FoamStrain, w: f32, apart: f32, i: FoamInput) -> FoamPhase {
  var p: FoamPhase;
  p.w = w;
  p.same = 1.0 - smoothstep(0.0005, 0.005, apart);
  p.back = st.back;
  // Compressed foam packs more bubbles of the same size, so switch to a coarser copy of the pattern.
  // Steps of a factor 1.41; the border between two steps wanders, so it never shows as a line.
  let wobble = 0.3 * sin(i.xz.x * 9.0 + 2.0 * sin(i.xz.y * 7.0));
  let level = 2.0 * log2(st.big) + 0.5 + wobble;
  let octave = exp2(0.5 * floor(clamp(level, -3.0, 9.0)));
  p.seam = smoothstep(0.03, 0.16, 0.5 - abs(fract(level) - 0.5));
  p.pos = pos / octave + (octave - 1.0) * vec2f(0.37, 0.61);
  p.fwd = jac * (1.0 / octave);
  p.gx = p.fwd * i.dx;
  p.gy = p.fwd * i.dy;
  p.size = min(octave / st.big, 1.25);
  // Stretched foam opens gaps between bubbles; the bubbles themselves stay nearly round.
  let r2 = st.ratio * st.ratio;
  p.round = (max(1.0, r2 / 1.7) - 1.0) / max(r2 - 1.0, 1e-3);
  return p;
}

/** Position inside a bubble in world orientation: xy on the unit circle, z = distance from the middle. */
fn foam_inside(p: FoamPhase, m: vec2f, round: f32) -> vec3f {
  let v = p.back * m;
  let l2 = dot(v, v);
  let m2 = dot(m, m);
  let rho = sqrt(m2 + round * max(l2 - m2, 0.0));
  return vec3f(v * (rho / max(sqrt(l2), 1e-4)), rho);
}

/** Share of the bubbles of one phase so that both phases together keep the number constant. */
fn foam_share(alive: f32, w: f32, same: f32) -> f32 { return alive * mix(pow(w, mix(1.0, 0.6, alive)), 1.0, same); }

struct FoamRaft { h: f32, top: f32, d: vec2f, buried: f32, order: f32 }

// The layers of the pictures of foam (foam-bake.js).
const foam_LACE: i32 = 0;
const foam_RAFT: i32 = 1;
const foam_DOME: i32 = 2;
fn foam_raft(tex: texture_2d_array<f32>, smp: sampler, p: FoamPhase, alive: f32, soft: f32) -> FoamRaft {
  let t = textureSampleGrad(tex, smp, p.pos / foam_RAFT_TILE, foam_RAFT, p.gx * foam_SHARP / foam_RAFT_TILE, p.gy * foam_SHARP / foam_RAFT_TILE);
  let m = t.yz * 2.0 - 1.0;
  let v = foam_inside(p, m, p.round);
  var o: FoamRaft;
  // A popping bubble is gone within a fraction of a second.
  let e = smoothstep(-soft, soft, foam_share(alive, p.w, p.same) * (1.0 + 2.0 * soft) - soft - t.w);
  let cap = foam_cap(v.z);
  let top = t.x / max(foam_cap(length(m)), 0.08);
  o.top = top * e;
  o.h = min(top * cap, top) * e;
  o.d = v.xy / max(v.z, 0.05);
  o.buried = top * foam_cap_slope(v.z);
  o.order = t.w;
  return o;
}

struct FoamFroth {
  cover: f32,          // 1 = fine foam stands here, 0 = open water or the bubble behind shows
  pit: f32,            // part of the cover that is the dark window of an open small bubble
  d: vec2f,            // direction from the middle of the small bubble, world orientation
  tilt: f32,           // steepness of its dome
  tiltSun: f32,        // the same as the mirror sees it: the bead's own cap, not softened by the pixel
  crease: f32,         // 1 in the crease between two small bubbles, 0 on top of one
}

/**
 * Fine foam of one phase at millimetre scale. \`share\` of its bubbles stand, in the order the raft texture
 * gives them, so on average the cover is foam_fine() and nothing changes from afar. Few bubbles stand
 * alone as round beads, many close up into a sheet whose creases are the liquid between them.
 * aa: size of a pixel in small-bubble radii.
 */
fn foam_froth(tex: texture_2d_array<f32>, smp: sampler, p: FoamPhase, share: f32, closed: f32, aa: f32, soft: f32) -> FoamFroth {
  let k = foam_SHARP / (foam_RAFT_TILE * foam_FROTH_SCALE);
  let t = textureSampleGrad(tex, smp, foam_FROTH_TURN * p.pos / (foam_RAFT_TILE * foam_FROTH_SCALE) + vec2f(0.29, 0.53), foam_RAFT,
    foam_FROTH_TURN * p.gx * k, foam_FROTH_TURN * p.gy * k);
  // Back from the turned texture to the pattern (v * M is the transpose).
  let m = (t.yz * 2.0 - 1.0) * foam_FROTH_TURN;
  let rho = length(m);
  var o: FoamFroth;
  let e = smoothstep(-soft, soft, share * (1.0 + 2.0 * soft) - soft - t.w);
  let bead = smoothstep(0.0, 0.06 + 0.25 * aa, t.x);
  o.cover = e * max(bead, smoothstep(0.45, 0.9, share));
  let v = foam_inside(p, m, 1.0);
  o.d = v.xy / max(v.z, 0.05);
  o.tilt = foam_cap_slope(rho) * bead;
  o.tiltSun = foam_cap_slope(rho) * step(1e-4, t.x);
  o.crease = smoothstep(0.7, 1.0, rho);
  // In closed foam some small bubbles have lost their cap of fine foam: a tiny dark window.
  let open = 1.0 - smoothstep(foam_FROTH_PITS - 0.03, foam_FROTH_PITS, fract(t.w * 61.0));
  o.pit = closed * open * (1.0 - smoothstep(0.45 - 0.3 * aa, 0.7 + 0.3 * aa, rho));
  return o;
}

struct FoamDome {
  d: vec2f,            // offset from the middle, unit circle = foot of the dome
  radius: f32,         // world metres
  inside: f32,         // share of the pixel covered by the dome
  n: vec3f,            // normal where the view ray meets it
  h: f32,              // height of that point in radii
  seed: f32,           // 0..1, one value per bubble
}

/**
 * Nearest large bubble of one phase. \`share\` of the candidates is shown, a different choice per tile.
 * The texture only tells where the bubble stands; the view ray is then cut with the real sphere,
 * so bubbles stand up from the surface when seen from the side.
 */
fn foam_dome(tex: texture_2d_array<f32>, smp: sampler, p: FoamPhase, share: f32, i: FoamInput) -> FoamDome {
  // Seen from the side a bubble hides the foam behind it, where the texture already points to its
  // neighbour. Look up a little closer to the eye, about the middle of the area it hides.
  let lift = 0.0032 * max(0.8 * length(i.view.xz) / max(i.view.y, 0.16) - 1.0, 0.0) * normalize(i.view.xz + 1e-5);
  let uv = (p.pos + p.fwd * lift) / foam_DOME_TILE;
  let t = textureSampleGrad(tex, smp, uv, foam_DOME, p.gx / foam_DOME_TILE, p.gy / foam_DOME_TILE);
  var o: FoamDome;
  // Large bubbles form by merging: they grow for a few seconds and then burst.
  let luck = fract(t.w + foam_hash21(floor(uv) + 17.0) - i.time * 0.015);
  let grown = clamp((share - luck) * 16.0, 0.0, 1.0);
  if (grown <= 0.0 || t.z < -20.0) { return o; }
  let r = max(t.z + length(t.xy), 0.5);
  let size = mix(0.45, 1.0, sqrt(grown));
  o.radius = r * size * p.size * 0.001;
  o.seed = fract(t.w * 37.0 + foam_hash21(floor(uv) + 5.0));
  o.d = foam_inside(p, t.xy / r, 1.0).xy / size - lift / o.radius;
  // Cut the view ray with the sphere (unit = radius of the foot circle).
  let foot = vec3f(o.d.x, foam_DOME_SINK, o.d.y);
  let b = dot(foot, i.view);
  let off = dot(foot, foot) - b * b;
  let s = sqrt(max(foam_DOME_R2 - off, 0.0)) - b;
  let wide = 0.6 * length(i.dx) / o.radius;
  let rim = smoothstep(-wide, wide, sqrt(foam_DOME_R2) - sqrt(off));
  let long = 0.6 * sqrt(length(i.dx) * length(i.dy)) / o.radius;
  // Behind its middle the outline of the sphere counts, in front of it the circle where it meets the foam.
  // The new dome starts submerged. Reveal it continuously as the surrounding film drains.
  o.inside = select(smoothstep(-long, long, 1.0 - length(o.d)), rim, b < 0.0) * smoothstep(0.0, 0.35, grown);
  let q = foot + i.view * max(s, 0.0);
  o.n = normalize(vec3f(q.x, max(q.y, 0.25), q.z));
  o.h = max(q.y - foam_DOME_SINK, 0.0);
  return o;
}

// ------------------------------------------------------------------ glints
// Every bubble on top of the foam is a curved water film, a small convex mirror. A sphere of radius R mirrors the
// sun with the same intensity R^2 / 4 * reflectance * irradiance into every direction, from the one point whose
// normal is the half vector. So each bubble carries one tiny image of the sun, and densely packed bubbles of any
// size add up to the same mean sheen (about 0.35 R(theta) E / (4 cos view)); what the size changes is how sparse and
// how bright the single points are. The film has two faces, and its reflectance rises steeply towards grazing
// incidence: with the sun behind the eye the glints are faint, against a low sun every bubble flashes.
// Resolved bubbles get their spot where it is (foam_spot); smaller ones are counted per pixel footprint
// (foam_glitter), with the statistics of the real count, as in glint rendering (Zirr & Kaplanyan 2016,
// Deliot & Belcour 2023), here for spheres, whose number is known, instead of flakes.

/**
 * Width of a glint cell in pixels. Each glint is drawn as a round dot with its glare (foam_glare) at a random place in
 * its cell, so the cell must hold the glare; dots never line up into a grid.
 */
const foam_GLINT_CELL: f32 = 6.0;
/** How often a glint of the unresolved foam lives and fades, per second: bubbles settle, films drain and pop. */
const foam_GLINT_RATE: f32 = 0.5;

/**
 * Shape of a mirror image of the sun on the picture, per pixel at r2 square pixels from its middle, integral 1: a
 * sharp core and the glare around it, as an eye or a lens spreads a bright point. The glare also keeps the light of
 * the point through the temporal resolve, which squashes single bright pixels before it averages them (post.wgsl).
 */
fn foam_glare(r2: f32) -> f32 {
  return 0.55 * exp(-r2 / 0.605) / 1.9007 + 0.45 * exp(-r2 / 3.92) / 12.315;
}

/** Reflectance of a water film in air, both faces, for the cosine of the angle of incidence. */
fn foam_film_fresnel(c: f32) -> f32 {
  let f = 0.02 + 0.98 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0);
  return 2.0 * f / (1.0 + f);
}

/**
 * Mirror image of the sun in a resolved curved film, per unit of reflectance and sun irradiance: a point with its
 * glare (foam_glare) whose energy is that of the sphere (R^2 / 4), seen on a pixel whose area is foreshortened by \`mu\`.
 * n: normal of the film, h: half vector, gloss: radius of curvature over the pixel size, so that \`off\` is the distance
 * from the point in pixels.
 */
fn foam_spot(n: vec3f, h: vec3f, gloss: f32, mu: f32) -> f32 {
  let off = gloss * (n.xz / max(n.y, 0.2) - h.xz / max(h.y, 0.2)) * n.y;
  return 0.25 * min(gloss * gloss, 400.0) * foam_glare(dot(off, off)) / mu;
}

/**
 * Colour of a film \`thick\` micrometres thin at incidence cosine c, mean 1. Thin films show the colours of
 * interference, thicker ones wash out to white, as a band of wavelengths smears the fringes.
 */
fn foam_iridescence(thick: f32, c: f32) -> vec3f {
  let ct = sqrt(1.0 - (1.0 - c * c) / 1.769);
  let phase = 6.2832 * 2.66 * thick * ct / vec3f(0.65, 0.53, 0.45);
  let fade = exp(-0.5 * (phase * 0.08) * (phase * 0.08));
  return 1.0 - 0.75 * cos(phase) * fade;
}

fn foam_pcg2(v: vec2u) -> vec2f {
  var q = v * 1664525u + 1013904223u;
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  q = q ^ (q >> vec2u(16u));
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  q = q ^ (q >> vec2u(16u));
  return vec2f(q) * (1.0 / 4294967296.0);
}

/**
 * Glints of flat films smaller than a pixel, as a draw over their mean (mean 1). \`odds\` is the expected number
 * of glints per area size^2 of the pattern. A cell of foam_GLINT_CELL pixel footprints holds none, one or
 * a few of them, drawn from a hash of the cell, so they ride on the foam. A lone glint is a dot with its glare at a random
 * place in the cell, several spread over it.
 * Nothing switches at once: each glint swells and fades over its life (foam_GLINT_RATE), and the cell draws anew
 * only when it is dark. A film flashes only while the half vector, of slope hs,
 * stays in a bin of foam_FACET_BIN; the bins are shifted per cell, and a flash swells and fades inside its bin, so moving
 * the eye lets single glints come and go instead of changing the foam in step.
 * pos, gx, gy: position and pixel footprint in the pattern.
 */
// (Changed for this engine, where drawing them was the dearest part of all the
// foam: one size of cells at a place instead of a mixture of two, and glints
// go out before the cells change their size, which they do in patches; and
// whether a cell holds any at all is drawn, not how many.)
fn foam_glitter(pos: vec2f, gx: vec2f, gy: vec2f, size: f32, odds: f32, hs: vec2f, time: f32) -> f32 {
  let footprint = sqrt(max(abs(gx.x * gy.y - gx.y * gy.x), 1e-14));
  let l = max(log2(foam_GLINT_CELL * footprint / size), 0.0) + 0.5 + 0.5 * sin(pos.x * 3.1 + 2.0 * sin(pos.y * 2.3));
  let level = floor(l);
  let lambda = odds * exp2(2.0 * level);
  // A cell that holds this many shows nothing but their mean.
  let lone = smoothstep(0.0, 0.15, min(l - level, 1.0 - l + level)) * (1.0 - smoothstep(5.0, 12.0, lambda));
  if (lone <= 0.0 || lambda <= 1e-6) { return 1.0; }
  let cell = size * exp2(level);
  let at = pos / cell;
  let id = bitcast<vec2u>(vec2i(floor(at))) ^ vec2u(0x78dde6e4u, u32(level) * 0x85ebca6bu);
  let r = foam_pcg2(id);
  let b = hs / foam_FACET_BIN + r;
  let life = time * foam_GLINT_RATE + r.y;
  let q = foam_pcg2(id + bitcast<vec2u>(vec2i(floor(b))) * vec2u(0x68e31da4u, 0xb5297a4du) + vec2u(u32(floor(life)) * 0x27d4eb2du, 4u));
  let some = 1.0 - exp(-lambda);
  if (q.x >= some) { return 1.0 - lone; }
  let t = sin(3.14159 * vec3f(fract(b), fract(life)));
  let many = lambda / some;
  let middle = 0.3 + 0.4 * vec2f(q.y, fract(q.y * 977.0));
  let wide = cell / footprint;
  let rr = (fract(at) - middle) * wide;
  return 1.0 - lone + lone / some * 8.0 * t.x * t.x * t.y * t.y * t.z * t.z * mix(1.0, wide * wide * foam_glare(dot(rr, rr)), 1.0 / many);
}

/** Share of the white foam whose top is a nearly flat film between bubbles, and how far those films tilt (GGX roughness). */
const foam_FACETS: f32 = 0.35;
const foam_FACET_TILT: f32 = 0.45;
/** Width of a bin of half-vector slopes: a film bends the sun's image over about this much, and a glint lasts while the half vector stays in it. */
const foam_FACET_BIN: f32 = 0.1;

/**
 * Sun glints of one drift phase, in units of film reflectance times sun irradiance over 4 cos(view).
 * Round bubbles (\`seen\` of their highlights unhidden) give a soft sheen of many faint points, the
 * nearly flat films on top of closed foam the rare bright flashes, as snow does: a film flashes when its normal
 * lies within the bin of the half vector, whose slope over the foam is \`hs\`.
 */
// (Changed for this engine: of bubbles below a pixel a cell nearly always holds
// twenty and more, so they are their mean; only the flat films
// are drawn, and of one drift phase. lively: how far, 0 where the phases
// change over, so that nothing jumps there.)
fn foam_glitters(q: FoamPhase, round: f32, facets: f32, seen: f32, hs: vec2f, hc: f32, time: f32, lively: f32) -> f32 {
  let a2 = foam_FACET_TILT * foam_FACET_TILT;
  let d = (hc * hc * (a2 - 1.0) + 1.0);
  let films = facets * a2 / (3.14159 * d * d);
  var g = 1.0;
  if (films * lively > 0.001) { g = mix(1.0, foam_glitter(q.pos, q.gx, q.gy, foam_FROTH_BUBBLE, films * foam_FACET_BIN * foam_FACET_BIN, hs, time), lively); }
  return 0.345 * seen * round + films * g;
}

// ------------------------------------------------------------------ surface

struct FoamLace {
  G: f32,
  coarse: f32,         // G without the crumbs
  variance: f32,
  slope: vec2f,
}

/** What a sheet of water draws out as it runs up a beach lies in threads a hand apart: half as wide as the lace of the surf. */
const foam_THREADS: f32 = 1.0;
fn foam_small(i: FoamInput) -> f32 { return i.fine + foam_THREADS * i.streaks; }

/** Coarser copies of the lace for compressed foam, finer ones for small water: first copy (x), weight of the next (y). */
fn foam_lace_octave(big: f32, fine: f32) -> vec2f {
  let o = clamp(log2(big) - 0.65, 0.0, 4.0) - fine;
  return vec2f(floor(o), smoothstep(0.15, 0.85, fract(o)));
}

// (Changed for this engine: a pixel seen at a flat angle covers a long strip,
// and filtering eight samples along it for each of up to sixteen reads was
// the dearest thing about foam. Four do for the lace and two for its crumbs;
// the short side of the strip is widened to fit.)
fn foam_strip(gx: vec2f, gy: vec2f, most: f32) -> mat2x2f {
  let a = max(length(gx), 1e-9);
  let b = max(length(gy), 1e-9);
  let least = max(a, b) / most;
  return mat2x2f(gx * max(least / a, 1.0), gy * max(least / b, 1.0));
}

/**
 * Adds one drift phase to the lace. Weights are squared sums, so any mix of phases and copies has
 * the same spread as a single one and thresholds keep their meaning. \`crumbs\`: the second, finer
 * half of it, to be added after the first where it can be seen.
 */
fn foam_lace_add(o: ptr<function, FoamLace>, tex: texture_2d_array<f32>, smp: sampler, pos: vec2f, jac: mat2x2f, big: f32, w: f32, i: FoamInput, crumbs: bool) {
  let oct = foam_lace_octave(big, foam_small(i));
  let split = 1.0 / sqrt(oct.y * oct.y + (1.0 - oct.y) * (1.0 - oct.y));
  let crumb = w * foam_CRUMB * split;
  let norm = w * sqrt(1.0 - foam_CRUMB * foam_CRUMB) * split;
  let p = pos + foam_warp(pos);
  let strip = foam_strip(jac * i.dx, jac * i.dy, select(4.0, 2.0, crumbs));
  for (var k = 0; k < 2; k++) {
    let share = select(1.0 - oct.y, oct.y, k == 1);
    if (share <= 0.0) { continue; }
    // The crumbs follow the same coarser copies, so compressed foam keeps them at their size
    // instead of fading to a smooth sheet.
    let v = select(norm, crumb, crumbs) * share;
    let f = exp2(-oct.x - f32(k)) / foam_LACE_TILE * select(1.0, foam_CRUMB_SCALE, crumbs);
    let g = strip * f;
    // (Smaller than a pixel they are only variance, one for a field of this kind.)
    if (crumbs && max(length(g[0]), length(g[1])) > 0.36) { (*o).variance += v * v; continue; }
    let at = select(vec2f(0.0, 0.37), vec2f(0.71, 0.29), crumbs);
    let t = textureSampleGrad(tex, smp, p * f + at.x + (oct.x + f32(k)) * at.y, foam_LACE, g[0], g[1]);
    (*o).G += v * t.x;
    if (!crumbs) { (*o).coarse += v * t.x; }
    (*o).slope += v * select(1.0, foam_CRUMB_RELIEF, crumbs) * (t.yz * jac) * f * foam_LACE_TILE;
    (*o).variance += v * v * max(t.w - t.x * t.x, 0.0);
  }
}

/** Lace value some way towards the sun, without the crumbs. */
fn foam_lace_tap(tex: texture_2d_array<f32>, smp: sampler, pos: vec2f, offset: vec2f, big: f32, span: f32, reach: f32, fine: f32) -> f32 {
  let oct = foam_lace_octave(big, fine);
  let norm = sqrt((1.0 - foam_CRUMB * foam_CRUMB) / (oct.y * oct.y + (1.0 - oct.y) * (1.0 - oct.y)));
  let p = pos + foam_warp(pos) + offset;
  let texels = f32(textureDimensions(tex).x);
  var G = 0.0;
  for (var k = 0; k < 2; k++) {
    let v = norm * select(1.0 - oct.y, oct.y, k == 1);
    if (v <= 0.0) { continue; }
    let o = oct.x + f32(k);
    let f = exp2(-o) / foam_LACE_TILE;
    G += v * textureSampleLevel(tex, smp, p * f + o * 0.37, foam_LACE, log2(max(reach * span * f * texels, 1.0))).x;
  }
  return G;
}

/** How much the lace resembles itself some metres away. Fitted to the baked texture. */
fn foam_likeness(apart: f32) -> f32 { return exp(-apart / 0.12); }

// At the collision with the backwash the two currents can compress the drift
// many times over. Bubbles made in the overturn haven't lived through that
// strain. Give their smaller clusters a short history in the moving frame.
// As the bore collapses the long-lived drifting pattern shows through again.
const foam_TURN_SCALE = 2.4;
const foam_TURN_JAC = mat2x2f(vec2f(foam_TURN_SCALE, 0.0), vec2f(0.0, foam_TURN_SCALE));
struct FoamTurn { a: vec2f, b: vec2f, weights: vec2f }

// Trace to the centres of two overlapping time intervals. Each phase is
// replaced only at zero weight, keeping travel and coordinates bounded.
fn foam_turn(p: vec2f, velocity: vec2f, time: f32, scale: f32, period: f32) -> FoamTurn {
  let t = time / period;
  let a = fract(t) - 0.5;
  let b = fract(t + 0.5) - 0.5;
  let w = smoothstep(0.0, 0.5, abs(a));
  let travel = velocity * period;
  let u = (p - a * travel) * scale + 31.0 * fract(floor(t) * 0.618034);
  let v = (p - b * travel) * scale + 47.0 * fract(floor(t + 0.5) * 0.414214) + 71.0;
  return FoamTurn(u, v, normalize(vec2f(1.0 - w, w)));
}

// (Changed for this engine: here the way it came is known, followed back from cell to cell
// (\`carry\`, surf-wgsl.js). With the speed at its end times the time, and speeds that differ from
// cell to cell beside a stone, the lace was drawn out there into bars.)
fn foam_turned(p: vec2f, came: vec4f, time: f32, scale: f32) -> FoamTurn {
  let t = time / ${CARRIED};
  let w = smoothstep(0.0, 0.5, abs(fract(t) - 0.5));
  let u = (p - came.xy) * scale + 31.0 * fract(floor(t) * 0.618034);
  let v = (p - came.zw) * scale + 47.0 * fract(floor(t + 0.5) * 0.414214) + 71.0;
  return FoamTurn(u, v, normalize(vec2f(1.0 - w, w)));
}

/** Centimetre scale: both drift phases, the lace they carry and the thickness that follows from it. */
struct FoamPattern {
  A: FoamStrain,
  B: FoamStrain,
  wA: f32,             // weights of the phases, sum = 1
  wB: f32,
  kA: f32,             // share of each phase in the lace
  kB: f32,
  turn: FoamTurn,
  apart: f32,          // distance between the two phases in the pattern, metres
  ratio: f32,
  calm: f32,           // foam drawn into threads lies flat
  lacing: f32,
  profile: FoamProfile,
  T: f32,
  lace: FoamLace,
}

// (Changed for this engine: up to four copies of the lace show at a place, two
// of what turns over in place and the two phases of the drift, and each is
// read twice or more. A compiler writes a function out at every call, and
// eight of them made this the slowest part of the whole surface to compile.
// So they take turns in one loop.)
struct FoamCopy { pos: vec2f, jac: mat2x2f, big: f32, span: f32, w: f32 }
fn foam_copy(n: i32, i: FoamInput, o: ptr<function, FoamPattern>) -> FoamCopy {
  if (n < 2) { return FoamCopy(select((*o).turn.a, (*o).turn.b, n == 1), foam_TURN_JAC, 1.0, foam_TURN_SCALE, select((*o).turn.weights.x, (*o).turn.weights.y, n == 1)); }
  if (n == 2) { return FoamCopy(i.posA, i.jacA, (*o).A.big, (*o).A.big, (*o).kA); }
  return FoamCopy(i.posB, i.jacB, (*o).B.big, (*o).B.big, (*o).kB);
}

fn foam_pattern(pictures: texture_2d_array<f32>, smp: sampler, i: FoamInput) -> FoamPattern {
  var o: FoamPattern;
  o.A = foam_strain(i.jacA);
  o.B = foam_strain(i.jacB);
  o.wB = foam_phase_weight(i.weightB, i.xz, o.A.ratio, o.B.ratio);
  o.apart = length(i.posA - i.posB);
  if (o.apart < 0.0005) { o.wB = 0.0; }
  o.wA = 1.0 - o.wB;
  // In calm water both phases carry nearly the same pattern; the likeness keeps it from counting twice.
  let correlation = foam_likeness(o.apart * exp2(foam_small(i)));
  let norm = 1.0 / sqrt(o.wA * o.wA + o.wB * o.wB + 2.0 * correlation * o.wA * o.wB);
  // Where the drift jumps across cells, transfer unresolved structure into the
  // pixel variance. A compressed raft should keep the same average amount of water
  // showing through as it had when its individual openings were visible.
  o.kA = o.wA * norm * (1.0 - smoothstep(5.0, 13.0, o.A.big));
  o.kB = o.wB * norm * (1.0 - smoothstep(5.0, 13.0, o.B.big));
  var lace: FoamLace;
  lace.variance = max(1.0 - (o.kA * o.kA + o.kB * o.kB + 2.0 * correlation * o.kA * o.kB), 0.0);
  // (Changed for this engine: where both copies are drawn out, the lace of
  // the churned foam stands in for them. Threads as long as an arm look like
  // a photograph taken from a moving car.)
  let drawn = 1.0 / (o.wA / o.A.ratio + o.wB / o.B.ratio);
  // (Most water has the one or the other: only on the way between them both are read. That way must not be
  // narrow. How far it is drawn out comes from the slope of the drift, and a texture unit knows
  // places between two cells only to 1/256: a few percent off, and in strips.)
  // (And where it is pushed together to a small part of its length there is soon no lace left of it, only
  // how much it would hide: an even grey film.)
  let packed = o.wA * smoothstep(2.5, 6.0, o.A.big) + o.wB * smoothstep(2.5, 6.0, o.B.big);
  let turning = max(max(smoothstep(0.35, 0.65, foam_turn_share(i.roller)), packed), smoothstep(1.9 + 2.9 * i.streaks, 3.4 + 4.2 * i.streaks, drawn));
  if (turning > 0.0) {
    let shares = normalize(vec2f(1.0 - turning, turning));
    o.kA *= shares.x;
    o.kB *= shares.x;
    lace.variance *= shares.x * shares.x;
    o.turn = foam_turned(i.xz, i.came, i.time, foam_TURN_SCALE);
    o.turn.weights *= shares.y;
  }
  // The last film drains between the clusters stranded on the sand.
  o.lacing = mix(1.12, 1.0, smoothstep(0.004, 0.05, i.depth));
  o.profile = foam_profile(i.density, o.lacing);
  for (var n = 0; n < 8; n++) {
    // Where the thickest crumb would not lift the foam over nothing there is none.
    if (n == 4 && o.profile.mean - o.profile.spread * (lace.G - 3.0 * (sqrt(lace.variance) + foam_CRUMB)) <= foam_LEAST) { lace.G += 10.0; break; }
    let c = foam_copy(n & 3, i, &o);
    if (c.w > 0.0) { foam_lace_add(&lace, pictures, smp, c.pos, c.jac, c.big, c.w, i, n > 3); }
  }
  o.lace = lace;
  o.ratio = mix(o.A.ratio, o.B.ratio, o.wB);
  // The fresh clusters are smaller, and stand steeper: water in lumps.
  // Small patches are low ones.
  o.calm = mix(1.0 / (1.0 + 0.4 * max(o.ratio - 2.0, 0.0)), 0.85, turning) * exp2(-0.75 * i.fine);
  o.T = o.profile.mean - o.profile.spread * lace.G;
  return o;
}

/**
 * Height of the foam above the water in metres, without single bubbles. Meant for displacing a mesh
 * or tracing the surface: dx and dy of the input are then the distances between neighbouring points.
 */
fn foam_height(pictures: texture_2d_array<f32>, smp: sampler, i: FoamInput) -> f32 {
  if (i.density < 0.1) { return 0.0; }
  let p = foam_pattern(pictures, smp, i);
  return max(foam_relief(p.T, p.lace.G, foam_lump(i.density)), 0.0) * p.calm;
}

fn foam_surface(
  pictures: texture_2d_array<f32>, responseTex: texture_2d<f32>, smp: sampler, i: FoamInput,
) -> FoamSurface {
  var o: FoamSurface;
  o.occlusion = 1.0;
  o.shadow = 1.0;
  o.crease = 1.0;
  o.tint = vec3f(1.0);
  // (Below this not even the thickest knots of the lace hold a bubble.)
  if (i.density < 0.03) { return o; }

  // ---- centimetre scale: thickness and relief
  var p = foam_pattern(pictures, smp, i);
  let torn = mix(foam_TORN, foam_LOOSE, clamp(0.6 * i.fine, 0.0, 1.0));
  let T = foam_TORN_AT + (p.T - foam_TORN_AT) * torn;
  let spread = torn * p.profile.spread * sqrt(p.lace.variance);
  o.thickness = T;
  if (T + 3.0 * spread <= 0.0) { return o; }
  let lump = foam_lump(i.density);
  o.height = foam_relief(p.T, p.lace.G, lump) * p.calm;
  let by = p.profile.slope;
  let gradT = (by.x - by.y * p.lace.G) * i.densitySlope - p.profile.spread * p.calm * p.lace.slope;
  o.slope = gradT * foam_relief_slope(p.T) - lump * p.calm * p.lace.slope;

  let wA = p.wA;
  let wB = p.wB;
  let A = foam_phase(i.posA, i.jacA, p.A, wA, p.apart, i);
  let B = foam_phase(i.posB, i.jacB, p.B, wB, p.apart, i);

  // ---- what the fine structure adds up to when it is smaller than a pixel
  let st = (vec2f((T - foam_T_MIN) / (foam_T_MAX - foam_T_MIN), spread / foam_SPREAD_MAX) * vec2f(63.0, 15.0) + 0.5) / vec2f(64.0, 16.0);
  let far = textureSampleLevel(responseTex, smp, clamp(st, vec2f(0.5 / 64.0, 0.5 / 16.0), vec2f(63.5 / 64.0, 15.5 / 16.0)), 0.0);
  o.white = far.x;
  o.film = far.y;
  o.pit = far.z;
  o.dim = far.w;

  // Metres per pixel, measured against the size that bubbles have here.
  let px = max(sqrt(length(i.dx) * length(i.dy)) / mix(A.size, B.size, wB), 1e-5);
  let blur = smoothstep(0.25 * foam_RAFT_BUBBLE, 0.8 * foam_RAFT_BUBBLE, px);
  // Unresolved walls: the bright ones face the sun on average.
  var micro = -0.16 * i.sun.xz;
  // Domes of the resolved fine foam, for the white only, and as the mirror sees them.
  var tilt = vec2f(0.0);
  var cap = vec2f(0.0);
  let fine = foam_fine(T);
  let grain = smoothstep(0.3 * foam_FROTH_BUBBLE, foam_FROTH_BUBBLE, px);
  let closedT = foam_closed(T);
  // Where fine foam drains away, groups of larger bubbles stand out on the
  // shoulders of the same holes. Use the drifting lace before its ragged edge.
  let exposed = smoothstep(-1.0, 0.8, p.lace.coarse);
  let alive = foam_alive(T, exposed);

  let macroSlope = o.slope;

  // ---- raft of small bubbles
  if (blur < 1.0) {
    let soft = 0.025 + 0.2 * blur;
    var r: FoamRaft;
    for (var n = 0; n < 2; n++) {
      var one = A;
      if (n == 1) { one = B; }
      if (one.w <= 0.0) { continue; }
      let q = foam_raft(pictures, smp, one, alive, soft);
      if (n == 0 || q.h > r.h) { r = q; }
    }
    var m = foam_micro(r.h, r.top, T, dot(r.d, i.sun.xz), r.order, blur, px / (0.5 * foam_RAFT_BUBBLE));
    // The fine foam between the raft bubbles, resolved into its own bubbles: instead of a veil that
    // covers the share foam_fine everywhere, that share of the small bubbles stands fully. Its edge
    // frays into single beads, closed foam gets a grain of domes, creases and tiny pits.
    if (grain < 1.0 && fine > 0.002) {
      let closed = closedT;
      let fsoft = 0.025 + 0.2 * grain;
      let faa = px / (0.5 * foam_FROTH_BUBBLE);
      var f: FoamFroth;
      for (var n = 0; n < 2; n++) {
        var one = A;
        if (n == 1) { one = B; }
        if (one.w <= 0.0) { continue; }
        let q = foam_froth(pictures, smp, one, foam_share(fine, one.w, one.same), closed, faa, fsoft);
        if (n == 0 || q.cover > f.cover) { f = q; }
      }
      let near = 1.0 - grain;
      // m.white and m.pit are shares of the pixel at the mean cover \`fine\`; here the cover is 0 or 1.
      let k = f.cover / fine;
      let pit = m.pit + m.white * f.pit;
      m.white = mix(m.white, k * m.white * (1.0 - f.pit), near);
      m.pit = mix(m.pit, k * pit, near);
      tilt = f.d * f.tilt * 0.45 * near * (1.0 - f.pit);
      cap = f.d * f.tiltSun;
      o.froth = near * f.cover * (1.0 - f.pit) * (1.0 - blur);
      o.frothGloss = 0.56 * foam_FROTH_BUBBLE / px;
      // Mean of \`crease\` over the bubbles is about 0.3, so the foam keeps its brightness on average.
      o.crease = 1.0 - 0.5 * near * (f.crease - 0.3) * (1.0 - f.pit);
    }
    o.white = mix(m.white, o.white, blur);
    o.film = mix(m.film, o.film, blur);
    o.pit = mix(m.pit, o.pit, blur);
    o.dim = mix(m.dim, o.dim, blur);
    // Domes on thin foam, cavities in closed foam.
    let cup = 1.0 - 2.0 * foam_closed(T);
    micro = mix(-r.d * foam_cap_slope(m.edge) * cup, micro, blur);
    // Crumbs, and the bubbles below the fine foam: their shoulders bulge, in closed foam it dips into the cavities.
    o.slope -= r.d * (r.buried * 0.06 * cup + m.crumb * foam_cap_slope(m.edge) * 0.35) * (1.0 - blur);
    o.height += max(r.h - foam_level(T) * r.top, 0.0) * foam_RAFT_HEIGHT;
    o.gloss = 0.34 * foam_RAFT_BUBBLE / px * (1.0 - blur);
  }

  // ---- large bubbles
  // They stay round when the flow draws the foam out, but strong shear tears half of them: drawn-out
  // foam carries no rows of beads.
  // And they need calm water: nothing that large lives where it breaks.
  let many = 0.5 * mix(0.07, 0.23, exposed) * smoothstep(0.06, 0.4, T) * mix(1.0, 0.5, smoothstep(3.0, 6.0, p.ratio)) * (1.0 - smoothstep(0.02, 0.3, i.roller)) * (1.0 - wl_fresh);
  let solid = smoothstep(0.5, 1.0, T);
  let hazy = smoothstep(0.0035, 0.011, px);
  if (hazy < 1.0 && many > 0.0) {
    var e: FoamDome;
    for (var n = 0; n < 2; n++) {
      var one = A;
      if (n == 1) { one = B; }
      if (one.w <= 0.0) { continue; }
      let q = foam_dome(pictures, smp, one, many * mix(one.w, 1.0, one.same) * one.seam, i);
      if (q.inside > e.inside || e.radius == 0.0) { e = q; }
    }
    if (e.radius > 0.0) {
      let inside = e.inside * (1.0 - hazy);
      // The outline is the one this view sees, not the circle where the bubble meets the foam.
      let facing = clamp(dot(e.n, i.view), 0.0, 1.0);
      let edge = min(sqrt(1.0 - facing * facing) / 0.95, 1.0);
      let part = foam_bubble_large(edge, dot(e.n.xz, i.sun.xz) / max(length(e.n.xz), 0.05), solid);
      o.white *= 1.0 - inside * (part.x + part.y + part.z);
      o.film = mix(o.film, part.x, inside);
      o.dim = mix(o.dim, part.z, inside);
      o.pit = mix(o.pit, part.y * solid, inside);
      micro = mix(micro, -e.n.xz / e.n.y, inside);
      o.slope = mix(o.slope, macroSlope * 0.3, inside);
      o.height += inside * e.h * e.radius;
      o.gloss = mix(o.gloss, e.radius / px, inside);
      // Their films are about a micrometre thin, thinner towards the top where they drain, and swirl slowly.
      let thick = mix(0.35, 1.6, e.seed) * (1.0 - 0.45 * smoothstep(0.1, 0.75, e.h)) + 0.12 * sin(i.time * 0.8 + 7.0 * (e.d.x - 0.6 * e.d.y) + 6.2832 * e.seed);
      o.tint = mix(o.tint, foam_iridescence(max(thick, 0.05), facing), inside);
      o.mirror = inside * (part.x + part.y) * (1.0 - solid * 0.5);
      // Shadow that the dome throws onto the foam around it.
      let c = vec3f(-e.d.x, -foam_DOME_SINK, -e.d.y);
      let along = dot(c, i.sun);
      let miss = sqrt(max(dot(c, c) - along * along, 0.0));
      let thrown = (1.0 - inside) * (1.0 - hazy) * step(0.0, along) * (1.0 - smoothstep(0.7, 1.15, miss));
      // A film throws little shadow, most of the light goes through.
      o.shadow *= 1.0 - 0.12 * thrown;
      o.dim += 0.05 * thrown * max(1.0 - o.white - o.film - o.pit - o.dim, 0.0);
    }
  }
  let area = many * foam_DOME_COVER * hazy;
  o.white *= 1.0 - area;
  o.dim *= 1.0 - area;
  o.pit = mix(o.pit, 0.5 * solid, area);
  o.film = mix(o.film, 0.5, area);

  o.filmSlope = o.slope + micro;
  o.frothSlope = o.slope - cap;
  o.slope -= tilt;

  // ---- glints of the bubbles smaller than a pixel, each kind where it is no longer resolved
  let hv = normalize(i.sun + i.view);
  // Caps reach about 64 degrees from the vertical, and neighbours hide what lies lower: with the sun low behind the
  // eye the highlights sit on the hidden flanks, and the round bubbles give no glints at all. That is meant; the flat
  // films (facets) and the resolved spots still follow the half vector.
  let seen = smoothstep(0.42, 0.62, hv.y);
  if (i.sun.y > 0.0) {
    let raftShare = alive * (1.0 - 0.8 * closedT) * blur;
    let frothShare = fine * grain * (1.0 - area);
    let domeShare = many * foam_DOME_COVER * hazy;
    let facets = foam_FACETS * closedT * grain * (1.0 - area);
    // Half vector against the foam's own slope.
    let nf = normalize(vec3f(-o.slope.x, 1.0, -o.slope.y));
    let hc = max(dot(hv, nf), 1e-3);
    let hs = (hv.xz - nf.xz * hc) / hc;
    var q = A;
    if (wB > wA) { q = B; }
    let g = foam_glitters(q, frothShare + raftShare + domeShare, facets, seen, hs, hc, i.time, smoothstep(0.0, 0.3, abs(wA - wB)));
    o.sparkle = g / (4.0 * max(i.view.y, 0.15));
  }
  // Seen at a flat angle the walls of many bubbles line up and the veil looks denser.
  let open = max(1.0 - o.white - o.pit - o.dim, 1e-3);
  o.film = open * (1.0 - pow(max(1.0 - o.film / open, 0.0), 1.0 + 0.45 * (1.0 / max(i.view.y, 0.18) - 1.0)));

  // ---- self shadowing: does a mound towards the sun stand higher than the sun line?
  let run = length(i.sun.xz);
  // (Where a pixel is wider than the way to look there is nothing to find.)
  let texel = sqrt(length(i.dx) * length(i.dy));
  if (T > 0.05 && run > 0.7 && i.sun.y > 0.0 && texel < 0.05) {
    let dir = i.sun.xz / run;
    let rise = i.sun.y / run;
    var block = 0.0;
    let here = foam_relief(p.profile.mean - p.profile.spread * p.lace.coarse, p.lace.coarse, lump);
    for (var k = 0; k < 2; k++) {
      let s = select(0.020, 0.055, k == 1);
      let reach = max(s * 0.45, texel);
      var G = 0.0;
      for (var n = 0; n < 4; n++) {
        let c = foam_copy(n, i, &p);
        if (c.w > 0.0) { G += c.w * foam_lace_tap(pictures, smp, c.pos, c.jac * dir * s, c.big, c.span, reach, foam_small(i)); }
      }
      let D = max(i.density + dot(i.densitySlope, dir) * s, 0.0);
      let q = foam_profile(D, p.lacing);
      block = max(block, smoothstep(-0.10, 0.22, (foam_relief(q.mean - q.spread * G, G, foam_lump(D)) - here) * p.calm / s - rise));
    }
    // Foam is a bright scatterer, a good part of the light finds its way through the mound.
    o.shadow *= 1.0 - 0.80 * block * (1.0 - smoothstep(0.025, 0.05, texel));
  }

  // Crevices see less sky than crests.
  o.occlusion = 1.0 - 0.42 * smoothstep(-1.2, 2.2, p.lace.G) * smoothstep(0.4, 1.0, T) - 0.12 * (1.0 - solid);
  o.coverage = clamp(o.white + o.film + o.pit + o.dim, 0.0, 1.0);
  return o;
}

// ------------------------------------------------------------------ light

/** Radiance of the foam times its coverage (premultiplied), coverage in w. \`normal\` is the water or sand surface below. */
fn foam_shade(f: FoamSurface, normal: vec3f, view: vec3f, light: FoamLight) -> vec4f {
  if (f.coverage <= 0.0) { return vec4f(0.0); }
  let inv = 0.31831;
  let sunE = light.sunE * f.shadow;

  // Fine foam. Light wanders some millimetres inside it, red the farthest: soft, faintly warm terminator.
  let n = normalize(normal - vec3f(f.slope.x, 0.0, f.slope.y));
  let nl = dot(n, light.sun);
  let direct = 0.5 * (nl + sqrt(nl * nl + vec3f(0.024, 0.018, 0.013)));
  // Albedos are calibrated so that flat closed foam is 1.3 to 1.7 times as bright as lit dry sand: a foam layer on water is no deep snow, light leaks into the water below.
  let white = vec3f(0.66, 0.655, 0.645) * inv * (sunE * direct + light.skyE * (f.occlusion * (0.5 + 0.5 * n.y)));

  // Bubble walls: bright arc towards the sun, sky light on the far side.
  let nf = normalize(normal - vec3f(f.filmSlope.x, 0.0, f.filmSlope.y));
  // A film lets part of the light through, so the turn from lit to shaded is gentle.
  let nlf = max((dot(nf, light.sun) + 0.15) / 1.15, 0.0);
  let skyF = light.skyE * (0.45 + 0.45 * nf.y);
  let film = vec3f(0.55, 0.545, 0.535) * inv * (sunE * nlf + skyF);

  // Window of a bubble in thick foam: a cavity, or the floor below a large bubble, lit through films.
  // Seen with the film normal: a cavity's far wall and a dome's sun side catch the most light.
  let pit = vec3f(0.26, 0.265, 0.265) * inv * (sunE * nlf * 0.8 + skyF * 0.8);

  // Mirror images of the sun in the films, see foam_spot and foam_glitter. Their size shrinks with the bubble, their
  // energy is exact. The film reflects far more at grazing incidence: against a low sun the foam glitters.
  let h = normalize(light.sun + view);
  let mu = max(view.y, 0.15);
  let rf = foam_film_fresnel(dot(light.sun, h));
  let nfr = normalize(normal - vec3f(f.frothSlope.x, 0.0, f.frothSlope.y));
  let mirrors = foam_spot(nf, h, f.gloss, mu) * (f.film + f.pit) * f.tint + foam_spot(nfr, h, f.frothGloss, mu) * (f.froth * f.white) + f.sparkle;
  // Clear films of large bubbles mirror the sky as well, most at their rims, in the colours of the film.
  let sheen = foam_film_fresnel(dot(nf, view)) * light.skyE * inv * f.tint * f.mirror;
  // A pixel never shows more than four times the sun's irradiance in glints: at grazing views 1 / mu grows large and
  // the spot of a large bubble would turn into a firefly.
  let glint = sunE * min(rf * mirrors, vec3f(4.0)) + sheen;

  // Far side of a bubble: hardly more than sky light seen through two films.
  let dim = vec3f(0.17, 0.17, 0.165) * inv * (light.skyE * 0.8 + sunE * 0.08);

  return vec4f(white * (f.white * f.crease) + film * f.film + pit * f.pit + dim * f.dim + glint, f.coverage);
}

// ------------------------------------------------------------------ reading the simulation

struct FoamField { value: vec4f, dx: vec4f, dz: vec4f } // derivatives per texel

/**
 * Quadratic B-spline in four bilinear taps, with its exact gradient. Hides the cells of the solver.
 * smp must filter linearly and clamp.
 */
fn foam_spline(tex: texture_2d<f32>, smp: sampler, uv: vec2f) -> FoamField {
  let size = vec2f(textureDimensions(tex));
  let p = uv * size;
  let c = floor(p) + 0.5;
  let f = p - c;
  let a = 0.5 - f;
  let b = 0.5 + f;
  let lo = (c - 0.5 * a) / size;
  let hi = (c + 0.5 * b) / size;
  let t00 = textureSampleLevel(tex, smp, lo, 0.0);
  let t10 = textureSampleLevel(tex, smp, vec2f(hi.x, lo.y), 0.0);
  let t01 = textureSampleLevel(tex, smp, vec2f(lo.x, hi.y), 0.0);
  let t11 = textureSampleLevel(tex, smp, hi, 0.0);
  var o: FoamField;
  let x0 = t00 * a.y + t01 * b.y;
  let x1 = t10 * a.y + t11 * b.y;
  o.value = x0 * a.x + x1 * b.x;
  o.dx = 2.0 * (x1 - x0);
  o.dz = 2.0 * ((t01 - t00) * a.x + (t11 - t10) * b.x);
  return o;
}

/** Builds the input from the simulation textures. uv = position in the domain, cells = texels per metre. */
fn foam_input(foamTex: texture_2d<f32>, driftTex: texture_2d<f32>, clampSmp: sampler, uv: vec2f, cells: f32, xz: vec2f, weightB: f32) -> FoamInput {
  let f = foam_spline(foamTex, clampSmp, uv);
  let d = foam_spline(driftTex, clampSmp, uv);
  var i: FoamInput;
  i.xz = xz;
  i.posA = xz - d.value.xy;
  i.posB = xz - d.value.zw;
  i.jacA = mat2x2f(vec2f(1.0, 0.0) - d.dx.xy * cells, vec2f(0.0, 1.0) - d.dz.xy * cells);
  i.jacB = mat2x2f(vec2f(1.0, 0.0) - d.dx.zw * cells, vec2f(0.0, 1.0) - d.dz.zw * cells);
  i.weightB = weightB;
  i.density = f.value.x;
  i.densitySlope = vec2f(f.dx.x, f.dz.x) * cells;
  return i;
}

// ------------------------------------------------------------------ for the solver

/**
 * Starts a drift phase anew (reset: bit 0 = A, bit 1 = B), always from zero. Foam that floats still or
 * lies on the sand then carries the same pattern in both phases and stops changing, and no border can
 * form between cells that were wet at the reset and cells that were dry.
 */
fn foam_drift_restart(drift: vec4f, reset: u32) -> vec4f {
  return vec4f(select(drift.xy, vec2f(0.0), (reset & 1u) != 0u), select(drift.zw, vec2f(0.0), (reset & 2u) != 0u));
}

/** Same with the arguments of an earlier version; cycle and stranded no longer matter. */
fn foam_drift_reset(drift: vec4f, reset: u32, cycle: f32, stranded: bool) -> vec4f { return foam_drift_restart(drift, reset); }

/**
 * Foam is a raft, not ink: its pattern does not follow every eddy of the water. Two things keep it
 * from being drawn out into threads, both in the solver and in the lab:
 *  - the drift moves with the water smoothed over a few decimetres (\`foam_RAFT_FOLLOW\` of it), which
 *    brings the strain down to that of real swash foam, 0.3 to 0.6 per second;
 *  - where a phase is still stretched beyond about 2 : 1, it slips over the water (foam_drift_relax).
 * The density keeps following the water itself, so swirls stay swirls; only the lace inside them lags.
 * (Changed for this engine: beside a fast current such lace ran at two thirds of the water's speed, and
 * one sees it. So it slips by \`foam_RAFT_SLIPS\` metres a second and no more.)
 */
const foam_RAFT_FOLLOW: f32 = 0.8;
const foam_RAFT_SLIPS: f32 = 0.2;
/** What a raft goes with, of water that runs at \`own\` in the midst of water that runs at \`mean\`. */
fn foam_raft_goes(own: vec2f, mean: vec2f, much: f32) -> vec2f {
  let apart = mean - own;
  return own + apart * (foam_RAFT_FOLLOW * much / (1.0 + foam_RAFT_FOLLOW * length(apart) / foam_RAFT_SLIPS));
}

/** Distance in metres between the drift samples that foam_drift_relax compares, for a step of dt seconds. */
fn foam_drift_reach(dt: f32) -> f32 { return 0.094 * sqrt(dt * 60.0); }

/**
 * Relaxes the drift of both phases where the flow has stretched their pattern: towards the mean around
 * it, harder the more a phase is drawn out, so its lace slips instead of tearing into threads.
 * c is the drift at the cell; e, w, s, n the drift \`reach\` metres away along +x, -x, +z and -z, where a
 * neighbour without water already stands in with c. The reach grows with the step (foam_drift_reach),
 * so the slip per second does not depend on the frame rate.
 */
fn foam_drift_relax(c: vec4f, e: vec4f, w: vec4f, s: vec4f, n: vec4f, reach: f32) -> vec4f {
  let gx = (e - w) / (2.0 * reach);
  let gz = (s - n) / (2.0 * reach);
  let a = foam_strain(mat2x2f(vec2f(1.0, 0.0) - gx.xy, vec2f(0.0, 1.0) - gz.xy)).ratio;
  let b = foam_strain(mat2x2f(vec2f(1.0, 0.0) - gx.zw, vec2f(0.0, 1.0) - gz.zw)).ratio;
  let k = 0.8 * smoothstep(vec2f(1.6), vec2f(3.0), vec2f(a, b));
  return c + vec4f(k.xx, k.yy) * (0.25 * (e + w + s + n) - c);
}

/**
 * Drift for a cell without water: dry sand, or the inside of something solid. Water that is about to
 * arrive brings its pattern along. Otherwise the moving edge mixes in the stale value of the dry cell
 * and its foam gets squeezed into parallel lines. Cells that no water moves towards keep \`own\`.
 * waterTex: x = depth in metres, yz = velocity along world x and z.
 */
fn foam_drift_beside(driftTex: texture_2d<f32>, waterTex: texture_2d<f32>, cell: vec2i, own: vec4f, dry: f32, solid: bool) -> vec4f {
  var sum = vec4f(0.0);
  var weight = 0.0;
  let last = vec2i(textureDimensions(waterTex)) - 1;
  for (var k = 0; k < 25; k++) {
    let o = vec2i(k % 5 - 2, k / 5 - 2);
    let q = clamp(cell + o, vec2i(0), last);
    let water = textureLoad(waterTex, q, 0);
    let r2 = f32(dot(o, o));
    let w = select(max(-dot(water.yz, vec2f(o)), 0.0), 1.0, solid) / (r2 * r2 + 1.0);
    if (water.x <= dry || w <= 0.0) { continue; }
    sum += w * textureLoad(driftTex, q, 0);
    weight += w;
  }
  return select(own, sum / max(weight, 1e-6), weight > 0.005);
}
`
