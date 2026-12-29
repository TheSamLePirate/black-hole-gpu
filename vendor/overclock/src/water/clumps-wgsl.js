// White water that stands up is no body with a rough skin. Seen in steps of a
// twelfth of a second it is a crowd of clumps: each comes up out of the mass where
// air was beaten into it, rises a hand or two, tears at its top, and has sunk back
// and melted into the milky water under it after a third of a second or a half,
// while others come up beside it. Nothing of it slides along, and no two of them
// are alike. So it is drawn as such clumps (their pictures: clump-bake.js), over a
// smooth body.
//
// There is no list of them that is carried on from frame to frame. The water has
// cells, and time is cut into pieces for each of them: which clump a cell
// holds, how old it is and where, follows from those numbers alone. So it is the
// same at any frame rate and for everyone, after a jump and in a repeat, and there
// is nothing that comes back.
//
// They come in sizes, each two for the next but one: what is so high throws up clumps from
// half its height down to a tenth, whichever of the sizes those are. So a wave that grows or
// sinks trades large ones for small ones, and none of them changes or slides for it.
//
// Who throws them up lists them: a crest that turns over (clumps-crest-wgsl.js), one that
// breaks out on the sea (clumps-sea-wgsl.js), and any water that is churned near the eye
// (clumps-live-wgsl.js). Here is what all of those share:
//
//   clump_keep   puts one on the list, if one sees it
//   clump_order  sorts them, the farthest first
//   clump_corner, clumped   draw them
//
// There may be CLUMP_BUDGET of them at once, or what the level of quality has for them:
// where more would be seen the smallest are left out, up to a size that suits.
import {CLUMPS} from './clump-bake.js'

// MOST_CLUMPS: what the list holds. They are sorted in groups of as many as the memory of
// one group of a shader does, split by how far off they are: BINS steps of that. (Two
// groups that follow each other always have more than one could hold, or they would be
// one: so twice as many as fill the list are enough. args: what draws them, 4 numbers;
// how many there are; how many in each of the steps; how many each group has found of
// its own; and what lays them over the scene, 4 numbers more.)
export const MOST_CLUMPS=12288,CLUMP_WORDS=12,CLUMP_BUDGET=10000
// They may send so many times as much light of the sky as comes from all around in the mean.
export const CLUMP_SKY=1.6
// Metres of water that light goes through in a clump at least before it comes back out:
// from drop to drop and from bubble to bubble, there and back.
export const CLUMP_FILM=.04
// How much of what lies behind it a cloud of drops hides where it is thickest.
export const CLUMP_THIN=.62
const GROUPS=6,BINS=256,TOTAL=4,STEPS=5,FOUND=STEPS+BINS
export const CLUMP_OVER=FOUND+GROUPS,CLUMP_ARGS=CLUMP_OVER+4,CLUMP_GROUPS=GROUPS

// (After noiseWgsl, readWgsl and strewnWgsl, in the shaders of the picture.)
export const clumpsWgsl=(first=44)=>/* wgsl */`
// at: where, and how large its picture is, metres to its edge. is: how it is turned,
// which of the shapes (and, ${CLUMPS.shapes} times, how far off), how old (0..1), how much of it there
// is. lit: how much of the sun reaches it, how much of the sky, how deep under others it
// lies, how soft it is.
struct Clump { at: vec4f, is_: vec4f, lit: vec4f }
@group(0) @binding(${first}) var<storage, read_write> clumpsOut: array<Clump>;
@group(0) @binding(${first+1}) var<storage, read_write> clumpArgs: array<atomic<u32>>;
@group(0) @binding(${first+2}) var<storage, read_write> clumpSorted: array<u32>;
@group(0) @binding(${first+3}) var<storage, read> clumps: array<Clump>;
@group(0) @binding(${first+4}) var<storage, read> clumpOrder: array<u32>;
@group(0) @binding(${first+6}) var clumpSides: texture_2d<f32>;
@group(0) @binding(${first+7}) var clumpFronts: texture_2d<f32>;
// How high the shadow of the land stands over the water near the eye (mist-wgsl.js).
@group(0) @binding(${first+8}) var landShade: texture_2d<f32>;
// How many times larger than usual they have to be to be drawn, so that there are not
// too many: that follows from how many there were, picture by picture.
@group(0) @binding(${first+9}) var<storage, read_write> clumpKept: array<f32>;
fn clump_dice(a: i32, b: i32, c: i32, d: i32) -> vec4f {
  var v = vec4u(vec4i(a, b, c, d)) * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v = v ^ (v >> vec4u(16u));
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return vec4f(v >> vec4u(8u)) / 16777216.0;
}
// One size of them. large: metres from the middle of it to its edge, cell: metres along
// the crest from one of its cells to the next, lasts: seconds, level: which it is.
struct Kind { large: f32, cell: f32, lasts: f32, level: i32 }
// (What is thrown up so high is in the air for so long: that goes with the root of it.)
fn clump_kind(level: i32) -> Kind {
  let large = 0.56 * exp2(0.5 * f32(level));
  return Kind(large, 1.5 * large, 0.64 * sqrt(large), level);
}
// As how large the picture shows what is so large and so far away: pixels of one with
// 1080 rows.
fn clump_shown(large: f32, away: f32) -> f32 { return large / max(away, 0.1) * abs(S.proj[1].y) * 540.0; }
// How much of the sun the land leaves a place.
fn clump_lit(p: vec3f) -> f32 {
  let g = S.grids[0];
  let c = (p.xz - g.xy) / g.z;
  if (g.w < 1.5 || min(min(c.x, c.y), min(1.0 - c.x, 1.0 - c.y)) < 0.02) { return 1.0; }
  let h = textureSampleLevel(landShade, smp, fract(p.xz / g.z), 0.0);
  return smoothstep(-0.4, 0.4, p.y - S.datum - h.x) * h.w;
}
// Puts one on the list, if one sees it. least: pixels that one of its size has to be large.
fn clump_keep(world: vec3f, radius: f32, large: f32, least: f32, turn: f32, shape: f32, age: f32, cover: f32, lit: vec4f) {
  let away = distance(world, S.eye.xyz);
  let seen = cover * smoothstep(least, 1.5 * least, clump_shown(large, away)) * smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(0.75, 1.0, age));
  if (seen < 0.01) { return; }
  let n = atomicAdd(&clumpArgs[${TOTAL}], 1u);
  if (n >= ${MOST_CLUMPS}u) { return; }
  let bin = u32(clamp(24.0 * log2(max(away, 0.25) / 0.25), 0.0, ${BINS-1}.0));
  atomicAdd(&clumpArgs[${STEPS+BINS-1}u - bin], 1u);
  clumpsOut[n] = Clump(vec4f(world, radius), vec4f(6.2832 * turn, floor(shape * ${CLUMPS.shapes-.001}) + ${CLUMPS.shapes}.0 * f32(${BINS-1}u - bin), age, seen), lit);
}
// Whether any of it lies in the picture.
fn clump_seen(world: vec3f, radius: f32) -> bool {
  let v = S.view * vec4f(world, 1.0);
  if (-v.z < -radius) { return false; }
  let clip = S.proj * v;
  let edge = abs(radius * vec2f(S.proj[0].x, S.proj[1].y));
  return abs(clip.x) <= clip.w + edge.x + 0.2 && abs(clip.y) <= clip.w + edge.y + 0.2;
}
// How much there is of a size on a wave (r: doublings of it, from half of its height), so
// that all of them together always cover as much; on its skin (x), and on its lip (y).
fn clump_share(r: f32) -> vec2f {
  return vec2f(smoothstep(-2.6, -2.2, r) * (1.0 - smoothstep(-0.1, 0.3, r)), smoothstep(-2.9, -2.5, r) * (1.0 - smoothstep(-2.15, -1.85, r)));
}
const clump_ROOM: u32 = 4096u;
var<workgroup> clump_keys: array<u32, clump_ROOM>;
// Which steps of distance a group sorts, the farthest first: from one up to another, how
// many clumps lie before those, and in them. (How many there are in each step stands in
// clump_keys then.)
struct Part { first: u32, to: u32, before: u32, count: u32 }
fn clump_part(g: u32) -> Part {
  var p = Part(0u, 0u, 0u, 0u);
  var k = 0u;
  for (var b = 0u; b < ${BINS}u; b++) {
    let n = clump_keys[b];
    if (p.count + n > clump_ROOM && p.count > 0u) {
      if (k == g) { return p; }
      k++;
      p = Part(b, b, p.before + p.count, 0u);
    }
    p.count += n;
    p.to = b + 1u;
  }
  if (k != g) { p.count = 0u; }
  return p;
}
// Sorts its part, the farthest first. (How far off, in steps so fine that hardly two are
// alike, above which of them it is; what is no clump is 0.)
// (Each of its invocations asks for one of the steps and tells the others: as all of them asked
// for all, one after the other, that alone took a quarter of a millisecond.)
@compute @workgroup_size(${BINS})
fn clump_order(@builtin(local_invocation_index) l: u32, @builtin(workgroup_id) g: vec3u) {
  clump_keys[l] = atomicLoad(&clumpArgs[${STEPS}u + l]);
  workgroupBarrier();
  let part = clump_part(g.x);
  workgroupBarrier();
  let listed = atomicLoad(&clumpArgs[${TOTAL}]);
  let all_ = min(listed, ${MOST_CLUMPS}u);
  if (l == 0u && g.x == 0u) {
    atomicStore(&clumpArgs[0], 6u);
    atomicStore(&clumpArgs[1], all_);
    atomicStore(&clumpArgs[${CLUMP_OVER}], 3u);
    atomicStore(&clumpArgs[${CLUMP_OVER+1}], min(all_, 1u));
    clumpKept[0] = clamp(max(clumpKept[0], 1.0) * pow(max(f32(listed) / S.crowd, 0.01), 0.3), 1.0, 12.0);
  }
  // (Only as many as there are, to the next power of two. These numbers are all the room
  // that a group has, so how many that is goes through the first of them.)
  if (l == 0u) {
    var room = 256u;
    while (room < min(part.count, clump_ROOM)) { room *= 2u; }
    clump_keys[0] = select(room, 0u, part.count == 0u);
  }
  let room = workgroupUniformLoad(&clump_keys[0]);
  if (room == 0u) { return; }
  clump_keys[l] = 0u;
  workgroupBarrier();
  for (var i = l; i < all_; i += 256u) {
    let bin = u32(clumpsOut[i].is_.y) / ${CLUMPS.shapes}u;
    if (bin < part.first || bin >= part.to) { continue; }
    let k = atomicAdd(&clumpArgs[${FOUND}u + g.x], 1u);
    if (k < room) { clump_keys[k] = ((u32(clamp(log2(max(distance(clumpsOut[i].at.xyz, S.eye.xyz), 0.1) / 0.1) / 13.0, 0.0, 1.0) * 262142.0) + 1u) << 14u) | i; }
  }
  workgroupBarrier();
  for (var size = 2u; size <= room; size *= 2u) {
    for (var off = size / 2u; off > 0u; off /= 2u) {
      for (var p = l; p < room / 2u; p += 256u) {
        let i = ((p & ~(off - 1u)) << 1u) | (p & (off - 1u));
        let j = select(i + off, i ^ (size - 1u), off * 2u == size);
        let a = clump_keys[i];
        let b = clump_keys[j];
        if (a < b) { clump_keys[i] = b; clump_keys[j] = a; }
      }
      workgroupBarrier();
    }
  }
  // (Should ever more lie equally far off than a group holds, the rest is not drawn.)
  for (var i = l; i < part.count; i += 256u) { clumpSorted[part.before + i] = select(16383u, clump_keys[min(i, room - 1u)] & 16383u, i < room); }
}

struct Clumped { @builtin(position) at: vec4f, @location(0) p: vec2f, @location(1) @interpolate(flat) lit: vec4f, @location(2) @interpolate(flat) is_: vec4f, @location(3) @interpolate(flat) sun: vec3f, @location(4) @interpolate(flat) up: vec3f, @location(5) @interpolate(flat) away: vec4f }
@vertex
fn clump_corner(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Clumped {
  let c = clumps[min(clumpOrder[n], ${MOST_CLUMPS-1}u)];
  let p = vec2f(select(-1.0, 1.0, i == 1u || i == 2u || i == 4u), select(-1.0, 1.0, i == 2u || i == 4u || i == 5u));
  var v = (S.view * vec4f(c.at.xyz, 1.0)).xyz;
  let far = max(-v.z, 0.05);
  // Its picture stands before all of it, as large as it looks from there.
  let nearer = max(far - 0.8 * c.at.w, 0.12) / far;
  var side = p * c.at.w;
  let veil = c.lit.w > 1.5;
  if (veil) {
    // (A veil of drops is no ball: the wind draws it out along its way, it is as wide as the piece of
    // the crest that it came from, and low. What such an ellipsoid covers of the picture is an
    // ellipse: its three axes as one sees them, squared and summed, and the root of that.)
    let a = 2.1 * (S.view * vec4f(S.rows.x, 0.0, S.rows.y, 0.0)).xy;
    let b = 1.35 * (S.view * vec4f(-S.rows.y, 0.0, S.rows.x, 0.0)).xy;
    let d = 0.5 * (S.view * vec4f(0.0, 1.0, 0.0, 0.0)).xy;
    let xx = a.x * a.x + b.x * b.x + d.x * d.x;
    let yy = a.y * a.y + b.y * b.y + d.y * d.y;
    let xy = a.x * a.y + b.x * b.y + d.x * d.y;
    let root = sqrt(max(xx * yy - xy * xy, 1e-6));
    side = vec2f((xx + root) * side.x + xy * side.y, xy * side.x + (yy + root) * side.y) / sqrt(xx + yy + 2.0 * root);
  }
  var spot = S.proj * vec4f((v + vec3f(side, 0.0)) * nearer, 1.0);
  if (clumpOrder[n] >= ${MOST_CLUMPS}u) { spot = vec4f(2.0, 2.0, 2.0, 1.0); }
  let turn = vec2f(cos(c.is_.x), sin(c.is_.x));
  // (As long as what of it reaches this place, squared.)
  let sun = (S.view * vec4f(S.sun.xyz, 0.0)).xyz * sqrt(clump_lit(c.at.xyz));
  let up = (S.view * vec4f(0.0, 1.0, 0.0, 0.0)).xyz;
  // (away: how far it is, how large, how many pixels a texel of it is, 2 to so many. It is
  // read twice as coarse: its shape is soft, what is fine about it are its drops.)
  let texels = ${CLUMPS.size/2}.0 * far / max(c.at.w * S.eye.w, 1e-3);
  return Clumped(spot, p, c.lit, vec4f(turn, f32(u32(c.is_.y) % ${CLUMPS.shapes}u), c.is_.z), vec3f(turn.x * sun.x + turn.y * sun.y, turn.x * sun.y - turn.y * sun.x, sun.z), vec3f(turn.x * up.x + turn.y * up.y, turn.x * up.y - turn.y * up.x, up.z),
    vec4f(far, c.at.w, min(log2(max(texels, select(1.0 + 3.0 * c.lit.w, 2.0, veil))) + 1.3, 4.0), c.is_.w));
}
// Out: how much sunlight it sends (x) and how much light from the sky (y), and how
// much of that went a long way through white water (z), all of it already as much
// less as it covers (w).
@fragment
fn clumped(c: Clumped) -> @location(0) vec4f {
  let q = vec2f(c.is_.x * c.p.x + c.is_.y * c.p.y, c.is_.x * c.p.y - c.is_.y * c.p.x);
  let t = clamp(c.is_.w * ${CLUMPS.ages}.0 - 1.0, 0.0, ${CLUMPS.ages-1}.0);
  let from_ = min(floor(t), ${CLUMPS.ages-2}.0);
  let a = c.is_.z * ${CLUMPS.ages}.0 + from_;
  let row = floor(a / ${CLUMPS.across}.0);
  let uv = (vec2f(a - ${CLUMPS.across}.0 * row, row) + 0.5 + 0.496 * clamp(q, vec2f(-1.0), vec2f(1.0))) / ${CLUMPS.across}.0;
  let on = vec2f(1.0 / ${CLUMPS.across}.0, 0.0);
  let inside = step(max(abs(q.x), abs(q.y)), 1.0);
  let sides = mix(textureSampleLevel(clumpSides, smp, uv, c.away.z), textureSampleLevel(clumpSides, smp, uv + on, c.away.z), t - from_);
  let fronts = mix(textureSampleLevel(clumpFronts, smp, uv, c.away.z), textureSampleLevel(clumpFronts, smp, uv + on, c.away.z), t - from_);
  if (fronts.w * inside < 0.004) { discard; }
  let at = vec2i(c.at.xy);
  let away = c.away.x - (2.0 * fronts.z / fronts.w - 1.0) * c.away.y;
  let water = textureLoad(aways, at, 0).x;
  let solid = S.proj[3].z / (textureLoad(depths, at, 0) + S.proj[2].z);
  let most = min(solid, select(water, 1e9, water <= 0.0));
  // It goes over into the water that it comes out of, and its lower side melts.
  let rests = smoothstep(-0.05, 0.55, (most - away) / c.away.y) * smoothstep(-0.95, 0.1, c.p.y + 0.35 * (fronts.w - 0.5));
  // It is drops, all of it: where it is thin there are fewer of them, and no fainter white.
  // (But what lies half under milky water is as smooth as that. And a veil that the wind tears off
  // is mostly drops too fine to be seen, with threads of larger ones along the wind: 2.)
  // (And at its edge they lie ever farther apart, so that one sees no outline of it.)
  let veil = clamp(c.lit.w - 1.0, 0.0, 1.0);
  // (One sees through such a cloud: beside photographs of broken waves full ones looked like cotton.)
  let all_ = c.away.w * rests * fronts.w * fronts.w * mix(${CLUMP_THIN}, 1.0, veil);
  let fine = c.away.x / S.eye.w;
  let drop = strewn_drop(c.p * c.away.y, fine, fract(vec2f(3.7, 5.3) * c.is_.xy + 0.31 * c.is_.z), vec3f(1.0, 0.0, 0.0));
  let cover = mix(strewn_shown(drop, 0.94 * all_, fine), all_, mix(0.3 * min(c.lit.w, 1.0), 0.75, veil)) / max(fronts.w, 0.02);
  let sun = c.sun * c.sun;
  let sunlit = sun.x * select(sides.y, sides.x, c.sun.x > 0.0) + sun.y * select(sides.w, sides.z, c.sun.y > 0.0) + sun.z * select(fronts.y, fronts.x, c.sun.z > 0.0);
  let open_ = (0.5 + 0.5 * vec3f(c.up)) / 3.0;
  let shut = (0.5 - 0.5 * vec3f(c.up)) / 3.0;
  let sky = (sides.x * open_.x + sides.y * shut.x + sides.z * open_.y + sides.w * shut.y + fronts.x * open_.z + fronts.y * shut.z);
  let low = (sides.x * shut.x + sides.y * open_.x + sides.z * shut.y + sides.w * open_.y + fronts.x * shut.z + fronts.y * open_.z);
  // (Light from all around comes back out of white water nearly undiminished, however
  // often it is thrown back and forth in there: more of it than goes straight in.)
  // And what lies down among them has light from their sunny sides.
  // (The farther in front a drop lies the more light it has. And light gets lost among
  // them: such a crowd is never as white as a skin of foam.)
  // (A veil is as bright all over, about as the foam that it came from.)
  return cover * vec4f(vec2f(mix(1.32 - strewn_front(drop, 0.94 * all_, fine), 1.0, 0.75 * veil)), 1.0, 1.0) * vec4f(sunlit * c.lit.x + fronts.w * (sun.x + sun.y + sun.z) * mix(0.05, 0.16, c.lit.z) * (1.0 - 0.8 * min(c.lit.w, 1.0)), ${(1/CLUMP_SKY).toFixed(4)} * mix(sqrt(fronts.w * (sky + 0.3 * low)) * c.lit.y, fronts.w, veil), 0.5 * fronts.w * mix(0.15, 0.7, c.lit.z) - 0.1 * sunlit, fronts.w);
}
`
