// The glitter of the sun. A place of the water sends the sun into the eye
// where a ripple leans just so, and the ripples that do most of it are smaller
// than a pixel. All together they are a sheen (liquid-glint.js). But of them
// a pixel holds few: some tens in the middle of the sun's path, one now and
// then at its rim. So the sheen falls apart into sparks that come and go, the
// more of them the closer to the middle, and only from far away it is even.
// Between them the water is as dark as beside the sun's path: a spark is a hundred times
// as bright as the sheen that they all make up together.
import {wgslFn} from "../../three/build/three.tsl.js"

// Mirrors for the sun on a square metre in the middle of its path. (Slopes of
// ripples of some centimetres lie so close together that about a thousand
// facets do; but they differ in size, and a few of them have most of the light. Counted in
// photographs of a rough sea near the eye: one in ten to fifty places as large as our pixels is lit.)
export const SPARKS=70
// That is a sea all of whose slopes are too fine to be seen (their mean square, twice), and
// pixels of so many metres. The less of the slopes is hidden in a pixel, the more facets lean the
// same way: what is smooth throws one whole glint. And smaller pixels show smaller ones, too.
const ROUGH=.08,WIDE=.03
// How often a second one place has new ones.
const PACE=4.5

const glitterCall=wgslFn(/* wgsl */`
fn water_glitter(p: vec2f, dx: vec2f, dy: vec2f, cosine: f32, width: f32, time: f32) -> f32 {
  let area = max(abs(dx.x * dy.y - dx.y * dy.x), 1e-10);
  // (Closer than this the ripples themselves can be seen, and each has its own spark.)
  let share = smoothstep(0.002, 0.008, sqrt(area));
  if (share <= 0.0) { return 1.0; }
  let c2 = clamp(cosine, 0.0, 1.0) * clamp(cosine, 0.0, 1.0);
  let w = max(width, 0.045);
  let lean = min((1.0 - c2) / (max(c2, 1e-6) * w * w * w * w), 30.0);
  if (lean > 9.0) { return 1.0; }
  let many = ${SPARKS}.0 * max(${ROUGH} / (w * w * w * w), 1.0) * max(${WIDE} / sqrt(area), 1.0);
  let mean = max(many * area * exp(-lean), 0.04);
  if (mean > 400.0) { return 1.0; }
  // One draw for each place as wide as a pixel. (Where the eye looks flat over the water, two or
  // three pixels: a ripple is bent less along its crest than across it, and its sparks are dashes.)
  let short = max(min(length(dx), length(dy)), 1e-4);
  let l = log2(short * clamp(0.8 * sqrt(max(length(dx), length(dy)) / short), 0.8, 2.4));
  // Places of two sizes: a large one is one, or falls apart into its four, by its own dice.
  var q = water_glitter_dice(p, floor(l) + 1.0);
  if (f32(q.x >> 16u) / 65536.0 >= fract(l)) { q = water_glitter_dice(p, floor(l)); }
  let turn = time * ${PACE} * (0.7 + 0.6 * f32(q.x & 0xffffu) / 65536.0) + f32(q.y & 0xffffu) / 65536.0;
  var sum = 0.0;
  // Each has two sparks by turns, one coming up as the other goes.
  for (var j = 0; j < 2; j++) {
    let life = turn + 0.5 * f32(j);
    var r = (q ^ vec2u((2u * u32(i32(floor(life))) + u32(j)) * 0x27d4eb2du)) * vec2u(0x9e3779b1u, 0x85ebca77u);
    r = r ^ (r >> vec2u(15u));
    r = r * vec2u(0xc2b2ae3du, 0x27d4eb2fu);
    r = r ^ (r >> vec2u(13u));
    // (23 bits: with one more the half is rounded up, and now and then u is 1.)
    let u = (vec2f(r >> vec2u(9u)) + 0.5) / 8388608.0;
    // How many there are now, of a Poisson law (a normal one for many).
    var k = 0.0;
    if (mean > 4.0) { k = max(mean + sqrt(mean) * 0.5513 * log(u.x / (1.0 - u.x)), 0.0); }
    else {
      var chance = exp(-mean);
      var below = chance;
      for (var n = 1; n < 12; n++) {
        if (u.x <= below) { break; }
        k = f32(n);
        chance *= mean / k;
        below += chance;
      }
    }
    // A lone one may be bright or faint, many together are alike.
    let bright = 1.0 + (-log(u.y) - 1.0) / sqrt(max(k, 1.0));
    let swell = sin(3.14159265 * fract(life));
    sum += swell * swell * k / mean * max(bright, 0.0);
  }
  return mix(1.0, sum, share);
}
fn water_glitter_dice(p: vec2f, level: f32) -> vec2u {
  let cell = vec2u(bitcast<vec2u>(vec2i(floor(p * exp2(-level))))) ^ vec2u(u32(i32(level) + 64) * 0x85ebca6bu);
  var q = cell * 1664525u + 1013904223u;
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  q = q ^ (q >> vec2u(16u));
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  return q ^ (q >> vec2u(16u));
}`)
// p: the place, metres; dx, dy: what one pixel to the right and down is there;
// cosine: between the surface and what would mirror the sun; width: roughness.
export const glitter=inputs=>glitterCall(inputs)
