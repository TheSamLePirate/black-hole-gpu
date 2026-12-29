// How churned water looks: rapids, rollers, the foot of a fall. There foam is
// no raft of bubbles with lace torn in it (foam-wgsl.js) but the water itself,
// thrown up in lumps that hold so much air that they are white: heads from the
// size of an arm down to a fingertip, one on the other, that turn over
// several times a second. Between them the water shows, milky with the air in it.
//
// One baked picture holds the heads (churnBakeWgsl, one more layer of the foam
// pictures of foam-bake.js); two copies of it, each on its way for less than a
// second, take turns, so that nothing is ever drawn out and nothing repeats.
import {CARRIED,DRIFT_PERIOD} from './fields.js'
export const CHURN_TILE=3.2

// After foamBakeWgsl, whose bindings and helpers it uses.
export const churnBakeWgsl=/* wgsl */`
// Round heads, one a cell, that run into one another.
fn churn_heads(p: vec2f, cells: i32, key: u32) -> f32 {
  let c = vec2i(floor(p));
  var sum = 0.0;
  for (var k = 0; k < 9; k++) {
    let o = c + vec2i(k % 3 - 1, k / 3 - 1);
    let r = foam_rand3(vec2u((o + cells * 8) % cells), key);
    let d = p - vec2f(o) - 0.15 - 0.7 * r.xy;
    let size = 0.5 + 0.45 * r.z;
    let b = size * max(1.0 - dot(d, d) / (size * size), 0.0);
    sum += b * b;
  }
  return sqrt(sum);
}
/** Threads: where a smooth field crosses nought. */
fn churn_threads(uv: vec2f, cells: f32, key: u32) -> f32 {
  let v = 1.0 - min(abs(foam_noise(uv * cells, u32(cells), key)) * 2.2, 1.0);
  return v * v;
}
fn churn_bend(uv: vec2f, cells: f32, key: u32) -> vec2f {
  return vec2f(foam_noise(uv * cells, u32(cells), key), foam_noise(uv * cells, u32(cells), key + 1u)) / cells;
}
// raw = height in metres, 0, 0, how early the white covers a place (not yet ranked)
@compute @workgroup_size(8, 8) fn raster_churn(@builtin(global_invocation_id) id: vec3u) {
  let flat = (vec2f(id.xy) + 0.5) / f32(P.size);
  // The large heads are torn and folded by the eddies.
  let bend = churn_bend(flat, 11.0, 201u);
  let uv = flat + 0.4 * bend + 0.34 * churn_bend(flat, 29.0, 211u) + 0.2 * churn_bend(flat, 67.0, 221u);
  var h = 0.10 * foam_noise(flat * 5.0, 5u, 241u);
  h += P.tile / 12.0 * 0.55 * churn_heads(uv * 12.0, 12, 231u);
  h += P.tile / 25.0 * 0.62 * churn_heads(uv * 25.0, 25, 233u);
  let round = flat + 0.15 * bend;
  h += P.tile / 53.0 * 0.55 * churn_heads(round * 53.0, 53, 235u);
  let coarse = h;
  // Down to the size of a drop it is round, not drawn out: a finger, a bead,
  // and a few threads between them.
  let b = churn_heads(round * 109.0, 109, 237u);
  let c = churn_heads(round * 223.0, 223, 239u);
  let threads = 0.006 * churn_threads(uv, 41.0, 251u) + 0.003 * churn_threads(uv, 83.0, 253u);
  h += P.tile / 109.0 * 0.5 * b + P.tile / 223.0 * 0.5 * c + 0.3 * threads;
  textureStore(rawOut, id.xy, vec4f(h, 0.0, 0.0, clamp(coarse * 1.5 + 0.10 * b + 0.08 * c + threads * 9.0, 0.0, 1.0)));
}
/** dst = gaussian rank of the height, its steepness, the square of the rank. */
@compute @workgroup_size(8, 8) fn finish_churn(@builtin(global_invocation_id) id: vec3u) {
  let n = vec2i(i32(P.size));
  let c = vec2i(id.xy);
  let t = textureLoad(raw, c, 0);
  let G = foam_probit(foam_rank(t.w));
  // Light wanders some two centimetres through water so full of air before
  // it comes out again: it does not see what is smaller.
  let far = max(i32(round(0.02 / P.tile * f32(P.size))), 1);
  var x = 0.0;
  var z = 0.0;
  for (var k = -1; k <= 1; k++) {
    let o = k * far * 2 / 3;
    x += textureLoad(raw, (c + vec2i(far, o) + n) % n, 0).x - textureLoad(raw, (c + vec2i(-far, o) + n) % n, 0).x;
    z += textureLoad(raw, (c + vec2i(o, far) + n) % n, 0).x - textureLoad(raw, (c + vec2i(o, -far) + n) % n, 0).x;
  }
  textureStore(dst, id.xy, vec4f(G, vec2f(x, z) / 3.0 * f32(P.size) / (2.0 * f32(far) * P.tile), G * G));
}
`

export const churnWgsl=/* wgsl */`
const churn_TILE: f32 = ${CHURN_TILE};
const churn_LAYER: i32 = 3;
/** How long a copy lasts, seconds: as long as such a head does. */
const churn_TURN: f32 = ${CARRIED};
/** The picture once more, this much smaller, for smaller water; and this much smaller for the beads on its heads. */
const churn_FINER: f32 = 3.7;
const churn_BEADS: f32 = 11.0;
const churn_TURNED: mat2x2f = mat2x2f(0.8, 0.6, -0.6, 0.8);
/** The heaps and furrows of a torrent are so many times the size of its heads, and last as long as the lace that drifts with it. */
const churn_VAST: f32 = 5.0;
const churn_LONG: f32 = ${DRIFT_PERIOD.toFixed(2)};
/** Height of the heads for each unit of their rank, metres. */
const churn_HIGH: f32 = 0.055;

struct Churn {
  cover: f32,        // share of the pixel that is white
  thick: f32,        // 0 a veil .. 1 a head one cannot see through
  slope: vec4f,      // of the heads (zw: of those on a skin of their own)
  occlusion: f32,    // share of the sky that gets there
  shadow: f32,       // share of the sun
  rank: f32,         // height, in parts of what is usual
}

/** How long ago the middle of the turn of copy n was: then it lies as it was made. */
fn churn_age(n: i32, time: f32, turn: f32) -> f32 { return (fract(time / turn + 0.5 * f32(n)) - 0.5) * turn; }
/** Copy n of the picture: where it is read, and its weight. came: how far what is at p has come since then. */
fn churn_copy(n: i32, p: vec2f, came: vec2f, time: f32, turn: f32) -> vec3f {
  let t = time / turn + 0.5 * f32(n);
  let a = fract(t) - 0.5;
  let k = floor(t);
  let c = cos(3.14159265 * a);
  return vec3f(p - came + vec2f(fract(k * 0.618034), fract(k * 0.414214)) * 41.0 + f32(n) * 17.0, c * c);
}

/** The picture at q. Far away one would see that it comes back every few metres: there each patch has its own part of it (own: which). */
fn churn_read(pictures: texture_2d_array<f32>, smp: sampler, q: vec2f, gx: vec2f, gy: vec2f, own: f32) -> vec4f {
  let a = floor(own);
  let f = smoothstep(0.2, 0.8, own - a);
  var t = textureSampleGrad(pictures, smp, q + fract(a * vec2f(0.618034, 0.414214)) * 7.0, churn_LAYER, gx, gy);
  if (f <= 0.0) { return t; }
  let u = textureSampleGrad(pictures, smp, q + fract((a + 1.0) * vec2f(0.618034, 0.414214)) * 7.0, churn_LAYER, gx, gy);
  let even = 1.0 / sqrt(f * f + (1.0 - f) * (1.0 - f));
  return vec4f(mix(t.xyz, u.xyz, f) * even, mix(t.w, u.w, f));
}

/**
 * How high the heads stand at p that water_churned draws there, the wide ones,
 * in parts of what is usual (x), and how they lean if one part is churn_HIGH
 * (yz). texel: metres that a pixel covers.
 * (Those narrower than a hand stay a matter of light and shade: they are many
 * times steeper, and what is drawn on them would run down them in streaks.)
 */
const churn_HAND: f32 = 0.042;
fn churn_lumps(pictures: texture_2d_array<f32>, smp: sampler, p: vec2f, came: vec4f, texel: f32, time: f32) -> vec3f {
  let own = select(0.0, 4.0 * smoothstep(0.02, 0.08, texel) * ww_patch(p / 6.0), texel > 0.02);
  let g = max(texel, churn_HAND) / churn_TILE;
  var all = vec3f(0.0);
  var sum = 0.0;
  for (var n = 0; n < 2; n++) {
    let c = churn_copy(n, p, select(came.xy, came.zw, n == 1), time, churn_TURN);
    if (c.z < 0.002) { continue; }
    all += c.z * churn_read(pictures, smp, c.xy / churn_TILE, vec2f(g, 0.0), vec2f(0.0, g), own).xyz;
    sum += c.z * c.z;
  }
  all /= sqrt(max(sum, 0.1));
  // Heads stand up in it, but what lies between them is water: no clefts.
  let bent = sqrt(all.x * all.x + 0.16);
  return vec3f(0.7 * all.x + 0.3 * bent - 0.12, all.yz * (0.7 + 0.3 * all.x / bent));
}

/**
 * velocity: of the water there. came: how far it has come since the middle of the turn of
 * each copy (xy, zw).
 * supply: how much of it there is, 0 to 2 (the foam of the simulation).
 * fine: how many times smaller by half than in a big river (grain in looks.js).
 * climb: where all that is narrower than a hand is read beside its place, so
 * that it does not run down the sides of the lumps in streaks. (The wide ones
 * stay where they stand.) steps: what lies a pixel to the right (xy) and down
 * (zw) of it there more than dx and dy.
 *
 * What stands where is as crisp as water is; the light is not: in water so
 * full of air it wanders a few centimetres before it comes out again, so there
 * are no dark lines between the heads. What one sees sharply on them are the
 * beads and drops they are covered with.
 */
// Where it stands on something steeper than the level of the water: place and
// speed there (wc_place), what lies a pixel to the right and one down
// (wc_steps), and the way to the sun, seen from there (wc_sun; w: how much of
// it lies there already: the rest lies where \`p\` is).
var<private> wc_place: vec4f;
var<private> wc_steps: vec4f;
var<private> wc_sun: vec4f;
var<private> wc_air: f32;       // how full of bubbles the water under it is, 0 to 1
var<private> wc_shut: f32;      // how far those show where nothing white lies on it, too
var<private> wc_heaped: f32;    // how much it stands up in heaps: 1 where fast water runs into slow, 0 where it lies as foam does
var<private> wc_rank: f32;      // (out: its \`rank\`)
var<private> wc_bead: vec3f;    // (out: the beads alone, height and how they lean)
var<private> wc_drift: vec4f;   // how far the two copies of what drifts for longer have gone, as the lace does
fn water_churned(pictures: texture_2d_array<f32>, smp: sampler, p: vec2f, dx: vec2f, dy: vec2f, velocity: vec2f, came: vec4f, supply: f32, fine: f32, sun: vec3f, time: f32, climb: vec2f, steps: vec4f) -> Churn {
  var o: Churn;
  let mine = clamp(wc_sun.w, 0.0, 1.0);
  let there = mine > 0.5;
  let big = exp2(-0.9 * fine);
  let less = sqrt(max(1.0 - big * big, 0.0));
  let apart = dot(climb, climb) > 1e-8;
  let texel = sqrt(length(select(dx, wc_steps.xy, there)) * length(select(dy, wc_steps.zw, there)));
  var soft = 0.0;            // what the light sees
  var lean = vec4f(0.0);     // (of that: xy where p is, zw on the skin of its own)
  var crisp = 0.0;           // how much higher or lower it really is
  var bead = 0.0;
  var beads = vec4f(0.0);
  var second = 0.0;
  var sum = 0.0;
  for (var n = 0; n < 4; n++) {
    let own = n > 1;
    let part = select(1.0 - mine, mine, own);
    if (part < 0.004) { continue; }
    let c = churn_copy(n & 1, select(p, wc_place.xy, own), select(select(came.xy, came.zw, (n & 1) == 1), wc_place.zw * churn_age(n & 1, time, churn_TURN), own), time, churn_TURN);
    if (c.z < 0.002) { continue; }
    let share = c.z * part;
    sum += share * share;
    // (What climbs the sides of the lumps does that on the skin they stand on.)
    let climbs = own == (mine > 0.0);
    let up = select(vec2f(0.0), climb, climbs);
    let ax = select(dx, wc_steps.xy, own);
    let ay = select(dy, wc_steps.zw, own);
    let fx = ax + select(vec2f(0.0), steps.xy, climbs);
    let fy = ay + select(vec2f(0.0), steps.zw, climbs);
    let size = sqrt(length(ax) * length(ay));
    let hand = max(size, churn_HAND);
    let patch_ = select(0.0, 4.0 * smoothstep(0.02, 0.08, size) * ww_patch(select(p, wc_place.xy, own) / 6.0), size > 0.02);
    // The heads, and in smaller water a smaller picture of them.
    for (var k = 0; k < 2; k++) {
      let w = share * select(big, less, k == 1);
      if (w < 0.15 * share) { continue; }
      let f = select(1.0, churn_FINER, k == 1) / churn_TILE;
      let q = c.xy * f + f32(k) * 0.37;
      let t = churn_read(pictures, smp, q + up * f, fx * f, fy * f, patch_);
      let here = churn_read(pictures, smp, q, vec2f(hand * f, 0.0), vec2f(0.0, hand * f), patch_);
      var beside = here.x;
      if (apart) { beside = churn_read(pictures, smp, q + up * f, vec2f(hand * f, 0.0), vec2f(0.0, hand * f), patch_).x; }
      soft += w * here.x;
      lean += w * select(vec4f(here.yz, 0.0, 0.0), vec4f(0.0, 0.0, here.yz), own);
      crisp += w * (t.x - beside);
      second += w * w * max(t.w - t.x * t.x, 0.0);
    }
    // (Where a pixel holds a good part of the picture there is nothing left to
    // see of it but that it comes back every hand.)
    let f = churn_BEADS / churn_TILE;
    if (max(dot(fx, fx), dot(fy, fy)) * f * f < 0.01) {
      let q = churn_TURNED * (c.xy + up);
      let t = churn_read(pictures, smp, q * f, churn_TURNED * fx * f, churn_TURNED * fy * f, 4.0 * ww_patch(q * 3.1));
      let l = t.yz * churn_TURNED;
      bead += share * t.x;
      beads += share * select(vec4f(l, 0.0, 0.0), vec4f(0.0, 0.0, l), own);
    }
  }
  // (Two copies that fade into one another are flatter than one.)
  let even = 1.0 / sqrt(max(sum, 0.1));
  soft *= even;
  lean *= even;
  bead *= even;
  beads *= even;
  crisp *= even;
  second *= even * even;
  var G = soft + crisp + 0.35 * bead;
  // A torrent is white all over, and one still sees it run: its heads come in
  // heaps and furrows, metres long, drawn out along its way.
  let speed = length(velocity);
  // (The heaps of what stands up are there already.)
  let vast = smoothstep(1.2, 4.0, speed) * exp2(-1.5 * fine) * (1.0 - mine);
  if (vast > 0.02) {
    let f = 1.0 / (churn_TILE * churn_VAST);
    let way = velocity / speed * min(0.2 * speed, 1.5);
    let part = select(0.0, 4.0 * ww_patch(p / 31.0 + 5.0), texel > 0.04);
    var heap = vec3f(0.0);
    var both = 0.0;
    for (var k = 0; k < 4; k++) {
      let c = churn_copy(k & 1, p + way * (f32(k >> 1) - 0.5), select(wc_drift.xy, wc_drift.zw, (k & 1) == 1), time, churn_LONG);
      if (c.z < 0.002) { continue; }
      both += 0.5 * c.z * c.z;
      heap += c.z * churn_read(pictures, smp, c.xy * f, dx * f, dy * f, part).xyz;
    }
    heap *= vast / sqrt(max(both, 0.1));
    G += 0.6 * heap.x;
    soft += 0.6 * heap.x;
    lean += vec4f(0.35 * heap.yz, 0.0, 0.0);
  }
  // More of it covers the lower heads too, until all is white.
  let mean = 2.6 * pow(max(supply, 1e-4), 0.6) - 1.9;
  let q = mean + G;
  let edge = 1.5 * sqrt(0.09 + second);
  o.cover = smoothstep(-edge, edge, q) * smoothstep(0.0, 0.08, supply);
  o.thick = smoothstep(-0.4, 1.4, q);
  // Where all is white the light comes back out all over; what lies on top, a
  // bead or a drop, gets more of it than what lies between them.
  // (So it does where only a thin veil lies on water that is itself full of air.)
  let closed = max(smoothstep(0.2, 1.5, mean), 0.85 * wc_air);
  // (What stands up has its shape from its heaps: this is their skin, closed. In rapids there is
  // nothing but this: heaps as steep as in photographs of them, bright on the side of the sun
  // and grey on the other.)
  let heaped = wc_heaped * (1.0 - mine);
  o.slope = (lean * mix(mix(0.65, 0.5, closed), mix(2.7, 2.4, closed), heaped) + beads * mix(0.25, 0.45, heaped)) * (1.0 - 0.4 * mine);
  // (And water full of bubbles is not clear in between, nor dark: it is pale.)
  o.cover = max(o.cover, max(mine, 0.85 * wc_shut * wc_air) * smoothstep(0.6, 1.4, supply));
  o.thick = mix(o.thick, 1.0, 0.7 * mine);
  o.rank = G;
  wc_rank = G;
  wc_bead = vec3f(bead, beads.zw);
  // (Here and there one flashes.)
  let grain = 1.0 + (clamp(0.14 * bead + 0.22 * crisp, -0.45, 0.4) + 0.35 * smoothstep(1.3, 2.4, bead)) * (1.0 - 0.3 * mine);
  o.occlusion = grain * mix(mix(mix(0.5, 0.8, closed), mix(0.3, 0.35, closed), heaped), 1.0, smoothstep(-1.6, 1.3, soft));
  o.shadow = grain;
  let from_ = select(sun, wc_sun.xyz, there);
  let run = length(from_.xz);
  if (run > 0.05 && from_.y > 0.0 && texel < 0.08) {
    let rise = from_.y / run;
    var block = 0.0;
    for (var j = 0; j < 2; j++) {
      let s = select(0.05, 0.13, j == 1) * mix(1.0, 0.5, clamp(0.5 * fine, 0.0, 1.0));
      var H = 0.0;
      for (var n = 0; n < 2; n++) {
        let c = churn_copy(n, select(p, wc_place.xy, there) + select(vec2f(0.0), climb, s < churn_HAND) + from_.xz / run * s, select(select(came.xy, came.zw, n == 1), wc_place.zw * churn_age(n, time, churn_TURN), there), time, churn_TURN);
        H += c.z * textureSampleLevel(pictures, smp, c.xy / churn_TILE, churn_LAYER, log2(max(0.4 * s, texel) * f32(textureDimensions(pictures).x) / churn_TILE)).x;
      }
      block = max(block, smoothstep(-0.15, 0.5, (H * even - soft) * churn_HIGH * big / s - 0.6 * rise));
    }
    // (Half-way from one skin to the other there is none.)
    o.shadow *= 1.0 - mix(mix(0.6, 0.3, closed), mix(0.85, 0.75, closed), heaped) * block * (1.0 - smoothstep(0.03, 0.08, texel)) * abs(2.0 * mine - 1.0);
  }
  return o;
}
`
