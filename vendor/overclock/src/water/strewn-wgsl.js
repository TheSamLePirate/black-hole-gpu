// White water as one sees it from some metres away or more: drops in the air, one before
// another, until hardly anything is seen between them. They have all sizes. Those that
// are too fine for the eye run together to a haze, and thick ones are rare, so what one
// sees from near are those that are a pixel wide or a few. That is why no soft shape looks
// like it there, however good its outline is. From twenty metres on a pixel is wider than any
// drop but the rarest: then all of it is haze, and one drop is seen only where it flies alone.
//
// So there is one picture of drops of all sizes (drops.js makes it at the start), and it is
// laid on so large that its smallest drops are as fine as the pixels. Each place of
// it says how many of them it takes until one lies there, as the share of all places that
// so many cover. Whatever is less than a number shows drops over just that share: few single
// ones before dark water, or a white cloud with a few holes in it. And where there comes to be
// more or less of it single drops come and go, instead of a white that gets fainter.
//   r, g  drops, some of them in strings, as water is torn (two pictures, not alike)
//   b     threads that hang down (y), with beads on them: the end of a lip
import {noiseWgsl} from './flow-wgsl.js'
import {tiledWgsl} from './falls-wgsl.js'

// Texels, each way.
export const STREWN=512
// How soft the edge of a drop is, as a share of all that lies there.
const SOFT='0.3'
// How wide a drop is that one can still see among many others, metres.
const WIDE='0.006'
// How many throws of the dice for each, and how fine the shares are counted.
const MANY=[300000,300000,60000],MOST=Math.max(...MANY),STEPS=2048
export const STREWN_THROWS=MOST,STREWN_PARTS=MANY.length,STREWN_COUNTS=STEPS*MANY.length

export const strewnBakeWgsl=/* wgsl */`
@group(0) @binding(0) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(1) var<storage, read_write> pile: array<atomic<u32>>;
@group(0) @binding(2) var<storage, read_write> counts: array<atomic<u32>>;
${noiseWgsl}
${tiledWgsl}
const SIZE = ${STREWN};
const PARTS = ${STREWN_PARTS}u;
const STEPS = ${STEPS}u;
const MOST = ${MOST}u;
var<private> dice: u32;
fn roll() -> f32 {
  dice = dice * 747796405u + 2891336453u;
  let w = ((dice >> ((dice >> 28u) + 4u)) ^ dice) * 277803737u;
  return f32(((w >> 22u) ^ w) >> 8u) / 16777216.0;
}
fn dense(uv: vec2f) -> f32 { return clamp(0.5 + 1.3 * (tiled(uv, vec2f(5.0), 1.0) + 0.7 * tiled(uv, vec2f(11.0), 2.0) + 0.5 * tiled(uv, vec2f(24.0), 3.0)), 0.0, 1.0); }
// A drop, texels. The first ones lie on top.
fn lay(c: vec2f, r: f32, part: u32, value: u32) {
  let a = vec2i(floor(c - r - 0.5));
  let b = vec2i(ceil(c + r + 0.5));
  for (var y = a.y; y <= b.y; y++) {
    for (var x = a.x; x <= b.x; x++) {
      if (distance(vec2f(f32(x), f32(y)) + 0.5, c) <= r) { atomicMax(&pile[u32((y + 4 * SIZE) % SIZE * SIZE + (x + 4 * SIZE) % SIZE) * PARTS + part], value); }
    }
  }
}
// (How many are larger than a size falls with its power of three.)
fn between(least: f32, most: f32) -> f32 { return pow(mix(pow(least, -3.0), pow(most, -3.0), roll()), -1.0 / 3.0); }
@compute @workgroup_size(64)
fn strew(@builtin(global_invocation_id) id: vec3u) {
  let part = id.y;
  if (id.x >= select(select(${MANY[0]}u, ${MANY[1]}u, part == 1u), ${MANY[2]}u, part == 2u)) { return; }
  dice = (id.x * PARTS + part) * 747796405u + 2891336453u;
  _ = roll();
  _ = roll();
  let value = MOST - id.x;
  var uv = vec2f(roll(), roll());
  for (var k = 0; k < 8 && roll() > 0.3 + 0.7 * dense(uv); k++) { uv = vec2f(roll(), roll()); }
  var c = uv * f32(SIZE);
  if (part == 2u) {
    let r = roll();
    let long = 8.0 + 70.0 * r * r;
    let wide = 0.5 + 0.5 * roll();
    var leans = 0.5 * (roll() - 0.5);
    let turn = 0.03 * (roll() - 0.5);
    for (var k = 0.0; k < long; k += 0.9) {
      leans += turn + 0.05 * (roll() - 0.5);
      c += 0.9 * vec2f(sin(leans), cos(leans));
      lay(c, max(wide * (1.0 - 0.7 * k / long), 0.5) * select(1.0, 2.0, roll() < 0.04), part, value);
    }
    return;
  }
  var r = between(0.5, 1.6);
  if (roll() > 0.1) {
    lay(c, r, part, value);
    return;
  }
  // A string of them: thick ones first, then finer ones, farther and farther apart.
  var way = 1.5708 + 2.4 * (roll() - 0.5);
  let turn = 0.5 * (roll() - 0.5);
  let many = 3.0 + 9.0 * roll();
  r = min(1.2 * r, 1.5);
  for (var k = 0.0; k < many; k += 1.0) {
    lay(c, r, part, value);
    let next = max(r * (0.65 + 0.4 * roll()), 0.5);
    c += (r + next) * (0.8 + 1.2 * roll()) * vec2f(cos(way), sin(way));
    way += turn;
    r = next;
  }
}
fn step_of(value: u32) -> u32 { return (value * (STEPS - 1u) + MOST - 1u) / MOST; }
@compute @workgroup_size(8, 8)
fn count(@builtin(global_invocation_id) id: vec3u) {
  for (var part = 0u; part < PARTS; part++) { atomicAdd(&counts[part * STEPS + step_of(atomicLoad(&pile[(id.x + id.y * ${STREWN}u) * PARTS + part]))], 1u); }
}
@compute @workgroup_size(1)
fn sum(@builtin(global_invocation_id) id: vec3u) {
  var all_ = 0u;
  for (var k = STEPS; k > 0u; k--) {
    all_ += atomicLoad(&counts[id.x * STEPS + k - 1u]);
    atomicStore(&counts[id.x * STEPS + k - 1u], all_);
  }
}
@compute @workgroup_size(8, 8)
fn draw(@builtin(global_invocation_id) id: vec3u) {
  var o = vec4f(1.0);
  for (var part = 0u; part < PARTS; part++) {
    let share = f32(atomicLoad(&counts[part * STEPS + step_of(atomicLoad(&pile[(id.x + id.y * ${STREWN}u) * PARTS + part]))])) / f32(SIZE * SIZE);
    if (part == 0u) { o.x = share; } else if (part == 1u) { o.y = share; } else { o.z = share; }
  }
  textureStore(dst, id.xy, o);
}
`

// What reads it. binding: that of the picture; \`smp\` is a sampler that repeats.
export const strewnWgsl=binding=>/* wgsl */`
@group(0) @binding(${binding}) var strewn: texture_2d<f32>;
// Of two pictures laid over each other, the second with a \`share\` of all the drops: what
// share of a place drops cover by the time one lies here.
fn strewn_rank(a: f32, b: f32, share: f32) -> f32 {
  return 1.0 - max(pow(max(1.0 - a, 0.0001), 1.0 / max(1.0 - share, 0.001)), pow(max(1.0 - b, 0.0001), 1.0 / max(share, 0.001)));
}
// How far drops are seen one by one, 1: each for itself, 0: as a haze, by how many there are.
// (fine: metres to a pixel. Laid on large all the same they were flakes from 25 m on, two to five
// times as rough as broken waves are in films and photographs.)
fn strewn_single(fine: f32) -> f32 { return clamp(${WIDE} / max(fine, 0.0004), 0.0, 1.0); }
// How much of it is hidden here where they cover \`much\` of a place. (The eye does not see
// their edges sharp, but they cover no more and no less by that. And a few before dark water
// are seen from everywhere.)
fn strewn_shown(rank: f32, much: f32, fine: f32) -> f32 {
  let one = clamp((much - rank) / clamp(2.0 * min(much, 1.0 - much), 0.0001, ${SOFT}) + 0.5, 0.0, 1.0);
  return mix(much, one, mix(1.0, strewn_single(fine), smoothstep(0.1, 0.5, much)));
}
// How far in front lies what one sees there, as strewn_rank has it: of a haze the middle of it.
fn strewn_front(rank: f32, much: f32, fine: f32) -> f32 { return mix(0.5 * much, rank, strewn_single(fine)); }
// How bright it is behind those in front (white: that in the mean). There lie drops too:
// the next of them nearly as bright, the deepest in the shade of all others. (It was even, and
// from three metres one took it for glass with crumbs on it.)
fn strewn_behind(white: f32, rank: f32, much: f32, fine: f32) -> f32 {
  let deep = clamp((rank - much) / max(1.0 - much, 0.05), 0.0, 1.0);
  return white + 0.7 * strewn_single(fine) * max(min(white, 1.0 - white), 0.0) * (1.0 - 2.0 * deep);
}
// Water that is only full of bubbles: x how much they hide of what one would see in it, y how white
// they are. They are finer than drops that fly, and lie deeper. Drawn like those they were confetti in
// the holes of a storm's foam and sharp flakes over the brown water of rapids. So a place with one is only
// a little whiter than one without, on the sea still less than in a current, and all together
// they are as white as before.
fn strewn_bubble(rank: f32, fine: f32, stream: f32) -> vec2f {
  let there = strewn_shown(rank, 0.4, fine);
  let hides = mix(0.35, 0.6, there);
  let o = mix(vec2f(0.45, 0.218), hides * vec2f(1.0, mix(0.16, 0.9 - 0.5 * rank, there)), mix(0.15, 0.3, stream));
  return vec2f(o.x, o.y / o.x);
}
// The drop that one sees at a place: \`strewn_rank\` of it. The less it is the farther in
// front it lies, and the more light it has. at: metres across and up, as one sees them;
// fine: metres to a pixel; own: where in the picture, 0..1 each way, so that no two places
// look alike; part: which picture of it.
fn strewn_drop(at: vec2f, fine: f32, own: vec2f, part: vec3f) -> f32 {
  // (Two sizes of it, one going over into the other as one walks away. And none is finer
  // than what is left when the edges of the whole picture have been smoothed.)
  let l = log2(1.35 * max(fine, 0.0004));
  let k = floor(l);
  let q = at / (${STREWN}.0 * exp2(k));
  return strewn_rank(dot(textureSampleLevel(strewn, smp, q + own + vec2f(0.37, 0.71) * k, 0.0).xyz, part),
    dot(textureSampleLevel(strewn, smp, 0.5 * q + own + vec2f(0.37, 0.71) * (k + 1.0), 0.0).xyz, part), l - k);
}
// The same on water that lies more or less level. Laid on that they would be dashes, flat ones
// the farther off the more: but they stand on it and fly over it, as round as any. So each
// patch of it, half a metre wide or so, turns its piece of the picture to the eye. label:
// where that water belongs, metres (it goes with it); ahead: the way one looks, over the
// ground, of length 1; down: how steeply one looks down on it (sine).
fn strewn_lying(label: vec2f, ahead: vec2f, down: f32, fine: f32, key: f32) -> f32 {
  let wide = 0.5 * exp2(max(round(log2(max(fine, 0.0004) / 0.008)), 0.0));
  let c = floor(label / wide);
  let own = vec2f(hash21(c + 17.0 * key), hash21(c.yx + 31.0 + 17.0 * key));
  // (By whole steps, and not all at once: it does not stretch while one walks up to it.)
  let flat_ = exp2(-clamp(round(own.x - 0.5 - log2(max(down, 0.06))), 0.0, 3.0));
  let q = label - (c + 0.5) * wide;
  return strewn_drop(vec2f(dot(q, vec2f(-ahead.y, ahead.x)), dot(q, ahead) * flat_), fine, own, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), own.y > 0.5));
}
// The same of drops that are thrown up, blown about and fall, again and again.
// up: how much of upwards one sees from there: 1 from the side, 0 from above. time: seconds.
fn strewn_flying(at: vec2f, up: f32, time: f32, fine: f32) -> f32 {
  var two = vec2f(0.0);
  for (var i = 0; i < 2; i++) {
    let when = time / 0.5 + 0.5 * f32(i);
    let slot = floor(when);
    let t = when - slot;
    let n = 7.3 * slot + 3.1 * f32(i);
    let blow = vec2f(sin(1.7 * at.x + n) + sin(0.9 * at.x - 1.3 * at.y + 2.0 * n), sin(1.4 * at.x - n) + sin(1.1 * at.y + 1.2 * at.x + 3.0 * n));
    let flown = t * vec2f(0.25 * blow.x, up * (0.6 - 1.2 * t) + 0.25 * blow.y);
    let there = strewn_drop(at - flown, fine, fract(vec2f(0.618, 0.414) * (2.0 * slot + f32(i))), select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), i == 1));
    if (i == 0) { two.x = there; } else { two.y = there; }
  }
  // (Each of the two comes and goes, and is nothing when it begins anew.)
  let w = cos(3.14159 * fract(time / 0.5));
  return strewn_rank(two.x, two.y, w * w);
}
`
