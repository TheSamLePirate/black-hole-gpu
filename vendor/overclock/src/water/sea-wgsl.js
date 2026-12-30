// The long waves of a sea on the graphics card: the same waves and the same
// maps as sea.js, evaluated for every cell of a square of the fields, and
// how the live water takes them over near the shore.
//
// Over deep water the waves are drawn as they are and the solver, whose
// long-wave theory would let them all run at one speed, knows nothing of
// them. Where the ground begins to break them a zone follows in which the
// solver is led to carry them, more and more, until on the shore side it is
// left to itself: there they steepen, break, run up and drain by its laws.
// What comes back from the shore is led away in the same zone.
//
// swell: x how far the waves lift the surface (metres), y z their velocity
//        at the surface, w for a live square: share of the waves that is
//        drawn and not simulated (1 over deep water, 0 at the shore); for a
//        square of resting water, which only needs to know how far its mesh is
//        lifted (what one sees of them there each pixel works out for itself:
//        far-sea-wgsl.js): how hard they break
// caps:  live squares only. x how much of the open sea it is: there what floats on the
//        water goes to and fro with it as the waves have it (`rides`), and the live water
//        need not carry it. y z the foam and the turbulence that the waves leave which are
//        too high for their depth, as the live water would have it (surf-wgsl.js);
//        w how hard they break here, all of them together.
// labels: live squares only: which water is over a place now: how many metres on it belongs
//        (x y), and how tightly the waves have drawn it together (z).
// high:  live squares only: how high all of them together are here now, from the
//        level at rest to their crest, without those too short to turn over
//        (barrels-wgsl.js).
// piled: live squares only, for each few cells how much the waves raise the water as a
//        whole; and how deep it is there at rest and how the ground rises, both smoothed
//        over some metres. Where they lose height they push it on, and it runs up until
//        its slope holds against that: so this is what the solver takes its slope from,
//        and not a level that it is led to. When a group of high ones comes in the level
//        takes a while to follow, swings beyond, runs up the beach and out again.
//
// rides: once a frame for a square around the eye. Out where it is deep the water goes round
//        in a circle under each wave, and all that is on it with it: short waves, foam, a boat.
//        So a place asks first which water is over it now, metres on from there (x y), how much
//        of that is told (z: over deep water near the eye all of it, elsewhere none), and how
//        tightly it is drawn together (w). Crests get sharp and troughs flat by that alone.
// packed: beside it, for the foam that floats there (whitecaps.js), whose places are those where
//        the water belongs: how tightly the long waves draw the water of such a place together (x),
//        how much of the open sea it is (y), how hard it blows there (z) and how high the
//        middling waves go (w).
import {commonWgsl,noiseWgsl,dueHere} from './flow-wgsl.js'
import {pickWgsl} from './pick-wgsl.js'
import {windShareWgsl} from './wind-waves-wgsl.js'
import {WANDER,SWELLS,BREAKS_AT,PILES,SINKS,SHALLOWEST,SHALLOWS} from './sea.js'
import {BLOWS,MOST_STORMS} from './sea-winds.js'
import {TILE} from './sea-tile.js'

export const MAX_WAVES=32
// Cells of a live square, each way, that have one number for how much the waves raise it.
export const PILE_BLOCK=4
// The square of `rides`: cells each way, metres a cell, and how far from the eye it tells all
// and nothing any more.
export const RIDES=Object.freeze({cells:256,cell:3,all:300,none:378})
// Per square: the waves with their phase at its corner now.
// coast, far: corner, metres a cell, 1 if there is one; sizes: cells of both.
// The ones with a 0 are the maps before those; older: the share they still have.
// tall: how high all of them are together in the strongest wind there ever is, usual: how
// high they are as a rule, for what must not grow and shrink with them. main: the one
// that is most like the mean of them, by which the far sea counts its crests,
// turns: how often it went by that corner.
// wander: what each makes of the patterns of a place (sea.js), groups: the first
// one that goes by the next smaller pattern.
// winds: how hard it blows (sea-winds.js): as a rule now, how many storms there are, how
// many steps of the table a metre a second is, and whether any of that is needed: 0 where it
// blows as hard as ever everywhere. airs: where the map of the usual wind lies: its corner,
// and one over its width and height. storms: two for each: its middle, one over its radius
// squared, how much of it is there; its wind. levels: for each wind of the table how high
// all waves are together against the strongest (x), what is too short for whoever asks
// (y: for a square how tightly such waves pack the surface, for the picture how steep they
// are, mean square), how steep the long ones are (z, root mean square), and how
// tightly packed waves break (w, `breaksAt` in wind-waves.js). lively: how high it makes the short ones of
// each tile (wind-waves.js: the first row of `blur`). gains: how high each wave
// goes, two in one: in the wind of the row (x z), and in the next one (y w).
// deeps: how much of each wave is in the tile of middling ones where it is deep
// (sea-tile.js). middling: how wide that is, how high its picture stands now against the
// strongest wind (one over that), and whether there is one. middles: for each wind of the
// table how high they go in it (x), how fast water runs in them for each metre of height
// (y z), and how steep they are (w, mean square). ridden: where `rides` lies: its corner, one
// over its width, and whether there is one.
// squares, foam: where those lie that remember the foam of the open sea (whitecaps-wgsl.js:
// 'froth'), as the wind has carried it, how far that is, and whether there is any.
export const WAVES_FIELDS={coast:'vec4f',far:'vec4f',sizes:'vec4f',coast0:'vec4f',far0:'vec4f',sizes0:'vec4f',older:'f32',count:'u32',live:'u32',shortest:'f32',rise:'f32',slow:'f32',tall:'f32',usual:'f32',way:'vec2f',curl:'f32',main:'u32',turns:'i32',groups:'vec4u',winds:'vec4f',airs:'vec4f',wander:`array<vec4f,${MAX_WAVES}>`,wave:`array<vec4f,${2*MAX_WAVES}>`,deeps:`array<vec4f,${MAX_WAVES/4}>`,middling:'vec4f',ridden:'vec4f',middles:`array<vec4f,${BLOWS+1}>`,storms:`array<vec4f,${2*MOST_STORMS}>`,levels:`array<vec4f,${BLOWS+1}>`,lively:`array<vec4f,${BLOWS+1}>`,squares:'array<vec4f,4>',foam:'vec4f',gains:`array<vec4f,${BLOWS*MAX_WAVES/2}>`}
// When a crest breaks, and how high it is before that and after it: the squares near
// the eye, the look of the far sea and all players go by the same words (sea.js:
// `crestBreaks`, `stands`, `leftOf`; after noiseWgsl, with ridgeWgsl).
export const breakLawWgsl=/* wgsl */`
// How high against the depth a crest gets before it breaks: one of many stretches
// sooner than another. s: metres along the crest, u: its number.
fn crest_breaks(s: f32, u: f32) -> f32 {
  return ${BREAKS_AT} * (1.0 + 0.3 * gnoise(vec2f(s / 110.0, 0.45 * u)) + 0.1 * gnoise(vec2f(s / 37.0 + 31.0, 0.7 * u)));
}
// How high one stands that would be \`free\` metres high if none ever broke. most: how
// high one can be there before it breaks; worn: how high one is at the most that has
// been broken for long.
fn crest_stands(free: f32, most: f32, worn: f32) -> f32 {
  let w = min(worn, 0.9 * most);
  let t = clamp(free / max(most, 1e-4), 0.2, 20.0);
  let broken = sqrt(w * w + (most * most - w * w) / (t * t * t * t * t * t));
  let less = min(free, broken);
  let r = less / max(max(free, broken), 1e-6);
  let r4 = r * r * r * r;
  return less * pow(1.0 + r4 * r4 * r4 * r4, -0.0625);
}
// As deep as the water is for how fast waves run in it (\`asDeep\` in sea.js).
fn as_deep(h: f32) -> f32 {
  let x = min(2.1 * W.tall / max(h, 0.01), 1.0);
  return h * (1.0 + 0.5 * x * sqrt(x));
}
// How much higher than at rest the water stands where they lose height on their way in,
// and how much lower where they are about to (\`raisedBy\` in sea.js).
fn sea_raised(free: f32, deep: f32, breaks: f32) -> f32 {
  let brink = pow(free / breaks, 0.8) * pow(max(deep, ${SHALLOWEST}), 0.2);
  let near = min(free / (${BREAKS_AT} * max(deep, 0.01)), 1.0);
  return ${PILES} * clamp(brink - deep, 0.0, brink / ${(1-PILES).toFixed(4)}) - ${SINKS} * max(deep, 0.0) * near * near;
}
// How high all of them together would be at a place, crest over trough, if none ever
// broke (x), how high they are (y), and how much they raise the water there (z). e: half
// of that as they are summed up, for whatever is long enough (\`ridge\`); number: their
// wave number, h: depth at rest, less than nothing on land; phase: of the one that crests
// are counted by; sill, worn: what the maps say.
fn sea_left(e: f32, number: f32, h: f32, p: vec2f, phase: f32, sill: f32, worn: f32) -> vec3f {
  let free = max(ridge_free(e, ridge_narrow(e, number, h)), 1e-6);
  let deep = select(h, sill * h, h > 0.0);
  if (free < 0.28 * deep) { return vec3f(free, free, sea_raised(free, deep, ${BREAKS_AT})); }
  let breaks = crest_breaks(dot(p, vec2f(-W.way.y, W.way.x)), -phase / 6.2831853 - 0.0875 - f32(W.turns));
  let raised = sea_raised(free, deep, breaks);
  let all = max(h + max(raised, 0.0), 0.0);
  return vec3f(free, crest_stands(free, max(sill * all, 0.01) * breaks, worn * all), raised);
}
`
// What the long waves do together (`ridge` in sea.js, number for number): over
// a shallow a swell stands up as a narrow ridge with a long flat trough before
// it. e: all of them as one, its height turned by its phase; tall: that height.
export const ridgeWgsl=/* wgsl */`
// How narrow it is (the square of that), and its height, crest over trough, for that.
fn ridge_narrow(tall: f32, number: f32, h: f32) -> f32 {
  let x = clamp(number * h, 0.05, 5.0);
  let s = sinh(x);
  let c = cosh(x);
  let u = 0.25 * number * tall * c * (1.0 + 2.0 * c * c) / (s * s * s);
  return min(1.0 + u * (10.3 - 6.3 / (1.0 + 4.0 * u)), 36.0);
}
fn ridge_free(tall: f32, narrow: f32) -> f32 { return 2.0 * tall * (1.0 + 0.3 * smoothstep(2.0, 20.0, narrow)); }
// Half of its height, metres, where it stands so high, and how narrow it is. rides: how much
// of that the water does by itself that is drawn together there.
fn ridge_of(tall: f32, number: f32, h: f32, high: f32, rides: f32) -> vec2f {
  return vec2f(min(0.5 * high, 0.6 * h), mix(ridge_narrow(tall, number, h), 1.0, rides));
}
fn ridge(e: vec2f, tall: f32, r: vec2f) -> f32 {
  let up = tall + e.x;
  return 2.0 * r.x * (up / max(up + r.y * (tall - e.x), 1e-9) - 1.0 / (1.0 + sqrt(r.y)));
}
`
// Where the square lies that a live window reads its waves from.
export const NEST_FIELDS={origin:'vec2i',offset:'vec2i',n:'i32',dx:'f32',nested:'f32'}

// The patterns of sea.js by which waves wander: two sizes in a column.
const sums=[0,2].map(a=>[0,1,2].map(j=>{
  const four=[0,1].flatMap(s=>WANDER[a+s].sums.map(sum=>sum[j])),of=n=>four.map(v=>v[n].toFixed(n<2?8:6)).join(', ')
  return `sin(p.x * vec4f(${of(0)}) + p.y * vec4f(${of(1)}) + vec4f(${of(2)}))`
}).join('\n    + '))
// How the ground bends them, from the maps of sea.js, and how hard it blows where: 'W' and
// its textures.
export const seaMapsWgsl=/* wgsl */`
// How hard it blows at a place (\`seaWinds\` in sea-winds.js, number for number). at, part:
// between which two winds of the table that is, wind: m/s, level: of W.levels, for it.
struct Blow { at: u32, part: f32, wind: f32, level: vec4f }
fn blow_of(u: f32) -> Blow {
  if (W.winds.w <= 0.0) { return Blow(${BLOWS}u, 0.0, W.winds.x, W.levels[${BLOWS}]); }
  let c = clamp(u * W.winds.z, 0.0, ${BLOWS.toFixed(1)});
  let at = min(u32(c), ${BLOWS-1}u);
  let part = c - f32(at);
  return Blow(at, part, c / W.winds.z, mix(W.levels[at], W.levels[at + 1u], part));
}
fn sea_blow(p: vec2f) -> Blow {
  if (W.winds.w <= 0.0) { return blow_of(0.0); }
  var u = W.winds.x * textureSampleLevel(windMap, soft, vec2f((p.x - W.airs.x) * W.airs.z, (p.y - W.airs.y) * W.airs.w), 0.0).x;
  for (var k = 0u; k < u32(W.winds.y); k++) {
    let a = W.storms[2u * k];
    let b = W.storms[2u * k + 1u];
    let dx = p.x - a.x;
    let dz = p.y - a.y;
    let q = (dx * dx + dz * dz) * a.z;
    u += (b.x - u) * a.w / (1.0 + q * q);
  }
  return blow_of(u);
}
// How high wave q goes in it, against the strongest.
fn sea_gain(b: Blow, q: u32) -> f32 {
  if (b.at >= ${BLOWS}u) { return 1.0; }
  let v = W.gains[b.at * ${MAX_WAVES/2}u + (q >> 1u)];
  let odd = (q & 1u) == 1u;
  return mix(select(v.x, v.z, odd), select(v.y, v.w, odd), b.part);
}
fn sea_wander(p: vec2f) -> mat2x4f {
  return mat2x4f(0.8164966 * (${sums[0]}),
    0.8164966 * (${sums[1]}));
}
// How much a map counts at a place: all of it inside, less along its border.
fn map_share(p: vec2f, m: vec4f, size: vec2f) -> f32 {
  if (m.w <= 0.0) { return 0.0; }
  let q = p - m.xy;
  let far = min(q, size * m.z - q);
  return smoothstep(0.0, 1.0, min(far.x, far.y) / (4.0 * m.z + 16.0));
}
// The number of a wave where the water is so deep. Bound both depth
// factors here and in waves: tanh(20) is 1 in f32, tanh(50) can be NaN.
fn local_number(omega: f32, h: f32) -> f32 {
  let deep = omega * omega / 9.81;
  return deep / sqrt(tanh(clamp(deep * h, 1e-4, 20.0)));
}
// shares: of the maps, coast and far, the same of those before; open: of none
// of them. And where the place lies in each, and what its patterns say.
struct SeaPlace { shares: vec4f, open: f32, a: vec2f, b: vec2f, a0: vec2f, b0: vec2f, wander: mat2x4f }
fn sea_place(p: vec2f) -> SeaPlace {
  let a = map_share(p, W.coast, W.sizes.xy);
  let b = (1.0 - a) * map_share(p, W.far, W.sizes.zw);
  let a0 = select(0.0, map_share(p, W.coast0, W.sizes0.xy), W.older > 0.0);
  let b0 = select(0.0, (1.0 - a0) * map_share(p, W.far0, W.sizes0.zw), W.older > 0.0);
  let new_ = 1.0 - W.older;
  return SeaPlace(vec4f(new_ * a, new_ * b, W.older * a0, W.older * b0), new_ * (1.0 - a - b) + W.older * (1.0 - a0 - b0),
    (p - W.coast.xy) / (W.coast.z * W.sizes.xy), (p - W.far.xy) / (W.far.z * W.sizes.zw),
    (p - W.coast0.xy) / (W.coast0.z * W.sizes0.xy), (p - W.far0.xy) / (W.far0.z * W.sizes0.zw), sea_wander(p));
}
// How far the phase of wave q is ahead at a place, and how high it goes there.
fn sea_mood(o: SeaPlace, q: u32) -> vec2f {
  let m = W.wander[q];
  let two = select(select(select(o.wander[0].xy, o.wander[0].zw, q < W.groups.x), o.wander[1].xy, q < W.groups.y), o.wander[1].zw, q < W.groups.z);
  return vec2f(dot(two, m.xy), ${(1/Math.sqrt(1+SWELLS*SWELLS)).toFixed(6)} + dot(two, m.zw));
}
// How much a wave has a hand in it where crests break.
fn sea_pushes(way: vec2f) -> f32 { let along = max(dot(way, W.way), 0.0); return along * along; }
// Wave q by map m (4: by none): its phase ahead of the open sea's in two
// parts, its height against that, how far it turned.
fn sea_map(o: SeaPlace, m: i32, q: u32) -> vec4f {
  if (m == 0) { return textureSampleLevel(coastMap, soft, o.a, q, 0.0); }
  if (m == 1) { return textureSampleLevel(farMap, soft, o.b, q, 0.0); }
  if (m == 2) { return textureSampleLevel(coastMap0, soft, o.a0, q, 0.0); }
  if (m == 3) { return textureSampleLevel(farMap0, soft, o.b0, q, 0.0); }
  return vec4f(0.0, 0.0, 1.0, 0.0);
}
// How hard the ground breaks them (x), how much the live water has of them (y), and how
// high against the depth one can be there: \`sill\` (z) and \`worn\` (w) in sea.js.
fn sea_surf(o: SeaPlace) -> vec4f {
  var surf = o.open * vec4f(0.0, 0.0, 1.0, 0.5);
  if (o.shares.x > 0.0) { surf += o.shares.x * textureSampleLevel(coastSurf, soft, o.a, 0.0); }
  if (o.shares.y > 0.0) { surf += o.shares.y * textureSampleLevel(farSurf, soft, o.b, 0.0); }
  if (o.shares.z > 0.0) { surf += o.shares.z * textureSampleLevel(coastSurf0, soft, o.a0, 0.0); }
  if (o.shares.w > 0.0) { surf += o.shares.w * textureSampleLevel(farSurf0, soft, o.b0, 0.0); }
  return surf;
}
// The same as high as they go now, in the wind there: the lower they are the farther in
// they break, and there the live water takes them over (\`loosens\` in sea.js).
fn sea_breaks(o: SeaPlace, b: Blow) -> vec4f {
  var surf = sea_surf(o);
  if (b.at < ${BLOWS}u) {
    var steep = 0.0;
    var loose = 0.0;
    let doubled = log2(max(b.level.x, 1e-4));
    for (var m = 0; m < 4; m++) {
      let s = pick4(o.shares, m);
      if (s <= 0.0) { continue; }
      let l = sea_map(o, m, W.count);
      loose += s * smoothstep(l.x - l.y, l.x + l.y, doubled);
      steep += s * l.z;
    }
    surf.x = min(surf.x, b.level.x * steep);
    surf.y = loose;
  }
  surf.x *= W.rise;
  return surf;
}
// How much of the open sea it is, so deep that waves of some dozen metres know nothing of the
// ground (x), and how high those go there, past the land (y): \`opens\` and \`lee\` in sea.js.
fn sea_open(o: SeaPlace) -> vec2f {
  var v = vec2f(o.open);
  for (var m = 0; m < 4; m++) {
    let s = pick4(o.shares, m);
    if (s > 0.0) { v += s * sea_map(o, m, W.count + 1u).xy; }
  }
  return vec2f(min(v.x, 1.0), v.y);
}
// How high wave q still goes there, where others take its place.
fn sea_stays(q: u32, open: f32) -> f32 { return sqrt(max(1.0 - W.deeps[q >> 2u][q & 3u] * open * open, 0.0)); }
// Which water is over a place now: see \`rides\`.
fn sea_rides(p: vec2f) -> vec4f {
  if (W.ridden.w <= 0.0) { return vec4f(0.0); }
  return textureSampleLevel(rides, soft, (p - W.ridden.xy) * W.ridden.z, 0.0);
}
// What the wind makes of the middling waves (sea-tile.js): how high they go against their
// picture (x), how fast water runs in them for each metre of height, how steep they are.
fn sea_middling(b: Blow) -> vec4f {
  let v = mix(W.middles[b.at - select(0u, 1u, b.at >= ${BLOWS}u)], W.middles[min(b.at + 1u, ${BLOWS}u)], select(b.part, 1.0, b.at >= ${BLOWS}u));
  return vec4f(v.x * W.middling.y, v.yzw) * W.middling.w;
}
// How much higher they are where the long ones have drawn the water together.
fn sea_squeezed(packs: f32) -> f32 { return 1.0 + clamp(packs, -0.5, 0.5); }
`
// The middling waves in the squares, from their picture (wind-waves-wgsl.js 'crests').
const middleWgsl=/* wgsl */`
@group(0) @binding(17) var middle: texture_2d_array<f32>;
@group(0) @binding(18) var again: sampler;
// Catmull-Rom in five taps, over the edge of the tile and on.
fn middle_sharp(uv: vec2f, level: i32) -> f32 {
  let size = vec2f(textureDimensions(middle, level));
  let p = uv * size - 0.5;
  let i = floor(p);
  let f = p - i;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let a = (i - 0.5) / size;
  let b = (i + 0.5 + w2 / w12) / size;
  let c = (i + 2.5) / size;
  let l = f32(level);
  return (textureSampleLevel(middle, again, vec2f(b.x, a.y), 3, l) * w0.y
        + textureSampleLevel(middle, again, vec2f(a.x, b.y), 3, l) * w0.x
        + textureSampleLevel(middle, again, b, 3, l) * (1.0 - w0.x - w0.y - w3.x - w3.y)
        + textureSampleLevel(middle, again, vec2f(c.x, b.y), 3, l) * w3.x
        + textureSampleLevel(middle, again, vec2f(b.x, c.y), 3, l) * w3.y).x;
}
// How high they lift the water that belongs at x (x), how many metres on it belongs because
// of them (y z), and how tightly they draw it together (w). dx: the cells of whoever asks.
fn middle_at(x: vec2f, dx: f32) -> vec4f {
  let q = x / ${TILE.size.toFixed(1)};
  let u = ww_patches(q);
  let level = i32(clamp(round(log2(dx / ${(TILE.size/TILE.cells).toFixed(4)})), 0.0, 5.0));
  var sum = vec4f(0.0);
  for (var k = 0; k < 3; k++) {
    let w = pick3(u.share, k);
    if (w <= 0.0) { continue; }
    let uv = q + ww_shift(u, k);
    sum += w * vec4f(middle_sharp(uv, level), textureSampleLevel(middle, again, uv, 4, f32(level)).xyz);
  }
  return sum;
}
`
// What all of that reads.
export const seaReadsWgsl=/* wgsl */`
@group(0) @binding(1) var<uniform> W: Waves;
@group(0) @binding(3) var soft: sampler;
@group(0) @binding(4) var coastMap: texture_2d_array<f32>;
@group(0) @binding(5) var farMap: texture_2d_array<f32>;
@group(0) @binding(6) var coastSurf: texture_2d<f32>;
@group(0) @binding(7) var farSurf: texture_2d<f32>;
@group(0) @binding(10) var coastMap0: texture_2d_array<f32>;
@group(0) @binding(11) var farMap0: texture_2d_array<f32>;
@group(0) @binding(12) var coastSurf0: texture_2d<f32>;
@group(0) @binding(13) var farSurf0: texture_2d<f32>;
@group(0) @binding(16) var windMap: texture_2d<f32>;
@group(0) @binding(19) var rides: texture_2d<f32>;
`
export const wavesWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(2) var base: texture_2d<f32>;
@group(0) @binding(8) var swellOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(9) var capsOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(14) var highOut: texture_storage_2d<r32float, write>;
@group(0) @binding(15) var piledOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(20) var ridesOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(21) var labelsOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(22) var packedOut: texture_storage_2d<rgba16float, write>;
${seaReadsWgsl}
${noiseWgsl}
${commonWgsl}${dueHere(23)}${pickWgsl}${windShareWgsl}${seaMapsWgsl}${ridgeWgsl}${breakLawWgsl}${middleWgsl}
// The waves that stay where it is deep are long: a sum of them for every three metres tells
// where the water of each place belongs, for all who ask in this frame.
@compute @workgroup_size(8, 8)
fn ride(@builtin(global_invocation_id) gid: vec3u) {
  let here = (vec2f(gid.xy) + 0.5) * ${RIDES.cell.toFixed(1)};
  let p = W.ridden.xy + here;
  let near = 1.0 - smoothstep(${RIDES.all.toFixed(1)}, ${RIDES.none.toFixed(1)}, distance(here, vec2f(${(RIDES.cells*RIDES.cell/2).toFixed(1)})));
  let at = sea_place(p);
  let deep = sea_open(at);
  let open = deep.x;
  let told = near * open;
  if (open <= 0.0) { textureStore(ridesOut, gid.xy, vec4f(0.0)); textureStore(packedOut, gid.xy, vec4f(0.0)); return; }
  let air = sea_blow(p);
  var off = vec2f(0.0);
  var bent = vec3f(0.0);           // how that changes from place to place: x by x, x by z, z by z
  var packs = 0.0;
  var turns = vec2f(0.0);          // and how much it is drawn together
  for (var q = 0u; q < W.count; q++) {
    let w0 = W.wave[2u * q];
    let w1 = W.wave[2u * q + 1u];
    let mood = sea_mood(at, q);
    let high = w0.w * mood.y * W.rise * sea_gain(air, q) * sea_stays(q, open);
    if (high <= 0.0) { continue; }
    let turn = dot(here, w0.xy) + w0.z + mood.x;
    var c = at.open * vec2f(cos(turn), sin(turn));
    for (var m = 0; m < 4; m++) {
      let s = pick4(at.shares, m);
      if (s <= 0.0) { continue; }
      let l = sea_map(at, m, q);
      let phase = turn + l.x + l.y;
      c += s * l.z * vec2f(cos(phase), sin(phase));
    }
    c *= high;
    off += c.y * w1.xy;
    bent += c.x * w1.w * vec3f(w1.x * w1.x, w1.x * w1.y, w1.y * w1.y);
    packs += c.x * w1.w;
    turns -= c.y * w1.w * w0.xy;
  }
  textureStore(packedOut, gid.xy, vec4f(packs, open, air.wind, deep.y));
  // (Where it belongs the waves are what carries it here: one step of Newton's.)
  let a = 1.0 - told * bent.x;
  let b = -told * bent.y;
  let c = 1.0 - told * bent.z;
  let to = told * vec2f(c * off.x - b * off.y, a * off.y - b * off.x) / max(a * c - b * b, 0.3);
  textureStore(ridesOut, gid.xy, vec4f(to, told, told * (packs + dot(turns, to))));
}
// The level of the sea is not that of a lake or a river beside it.
fn of_others(rest: vec4f) -> bool { let body = rest_body(rest.w); return body != P.sea && body != 0u; }
@compute @workgroup_size(8, 8)
fn waves(@builtin(workgroup_id) wid: vec3u, @builtin(global_invocation_id) gid: vec3u) {
  if (due_here(wid.xy).x < 0.0) { return; }
  let t = vec2i(gid.xy);
  let i = window(t);
  let p = place(i);
  let here = (vec2f(i) + 0.5) * P.dx;
  let rest = textureLoad(base, t, 0);
  if (rest.y < NOWHERE || of_others(rest)) { textureStore(swellOut, t, vec4f(0.0)); textureStore(capsOut, t, vec4f(0.0)); textureStore(highOut, t, vec4f(0.0)); textureStore(labelsOut, t, vec4f(0.0)); return; }
  let h = max(rest.y - rest.x, 0.0);
  let at = sea_place(p);
  let air = sea_blow(p);
  let open = sea_open(at);
  let ride = sea_rides(p);
  let to = here + ride.xy;
  var y = 0.0;
  var v = vec2f(0.0);
  var off = vec2f(0.0);            // how far the water has come from where it belongs
  var ups = vec2f(0.0);            // the same for their height, each along its way
  var falls = vec2f(0.0);          // how steep they are, downwards
  var draws = vec2f(0.0);          // and how tightly they draw the water together, along each
  var packs = 0.0;
  var crest = vec2f(1e-9, 0.0);    // the waves all together as one: its height, turned by its phase
  var rolls = vec2f(1e-9, 0.0);    // the same without the short ones
  var bend = vec2f(0.0, 1e-9);     // their wave numbers, by how high they are
  var carries = vec2f(0.0);        // and how fast water runs in them, for each metre of height
  var main = vec2f(0.0);           // the phase of the one that crests are counted by
  for (var q = 0u; q < W.count; q++) {
    let w0 = W.wave[2u * q];         // wave number x, z; phase at the corner; amplitude
    let w1 = W.wave[2u * q + 1u];    // direction x, z; angular frequency; wave number
    if (w1.w * W.shortest > 6.2831853) { continue; }
    let mood = sea_mood(at, q);
    let grown = W.rise * sea_gain(air, q) * sea_stays(q, open.x);
    if (grown <= 0.0 && q != W.main) { continue; }
    let turn = dot(to, w0.xy) + w0.z + mood.x;
    let number = local_number(w1.z, max(h, ${SHALLOWS}));
    let whole = exp(-0.72 * number * number);
    var lift = 0.0;
    var push = vec2f(0.0);
    var heft = vec2f(0.0);
    for (var m = 0; m < 5; m++) {
      let s = select(pick4(at.shares, m), at.open, m == 4);
      if (s <= 0.0) { continue; }
      let l = sea_map(at, m, q);
      let high = w0.w * mood.y * l.z * grown;
      let k = cos(turn + l.x + l.y);
      let n = sin(turn + l.x + l.y);
      let c = s * high * vec2f(k, n);
      off += c.y * w1.xy;
      ups += c.x * w1.xy;
      falls += c.y * w0.xy;
      draws += c.x * w0.xy;
      packs += c.x * w1.w;
      crest += c;
      rolls += whole * c;
      let sharp = (1.0 - ride.z) * (1.0 - whole) * min(1.1 * w1.w * high, 0.22);
      lift += s * high * (k + sharp * (2.0 * k * k - 1.0));
      let co = cos(l.w);
      let si = sin(l.w);
      let way = vec2f(w1.x * co - w1.y * si, w1.x * si + w1.y * co);
      push += s * high * k * way;
      bend += whole * s * high * vec2f(number, 1.0);
      heft += whole * s * high * way;
      if (q == W.main && s > main.y) { main = vec2f(turn + l.x + l.y, s); }
    }
    let fast = w1.z / tanh(clamp(local_number(w1.z, h) * h, 0.05, 20.0));
    y += lift;
    v += push * fast;
    carries += heft * fast;
  }
  // (Under a group of high waves a sum of circles would lie lower than between two of them.
  // Water does not. And the last little step to where it belongs, by how steep it is there.)
  off *= ride.z;
  y += 0.5 * (ride.z * dot(ups, draws) + dot(off, falls)) - dot(falls, off - ride.xy);
  // They stand no higher than the ground lets them. (Not wave by wave: all go down
  // together there.)
  let surf = sea_breaks(at, air);
  let number_ = bend.x / bend.y;
  let left = sea_left(length(rolls), number_, rest.y - rest.x, p, main.x, surf.z, surf.w);
  let share = left.y / left.x;
  y *= share;
  v *= share;
  rolls *= share;
  crest *= share;
  // All of the long ones together stand up where it is shallow.
  let tall = length(rolls);
  let stands = ridge(rolls, tall, ridge_of(tall, number_, max(rest.y - rest.x + max(left.z, 0.0), 0.0), left.y, ride.z)) - rolls.x;
  y += stands;
  v += carries / bend.y * stands;
  // Where it is deep the middling ones ride on them.
  var label = vec4f(off, ride.z * packs, 0.0);
  let made = sea_middling(air);
  let much = open.x * open.y * W.rise * made.x;
  if (much > 0.0) {
    let m = middle_at(p + off, P.dx);
    let high = much * sea_squeezed(ride.z * packs);
    y += high * m.x;
    v += high * m.x * made.yz;
    label += vec4f(much * m.yzw, 0.0);
  }
  textureStore(labelsOut, t, label);
  // Where the waves are too high for their depth every crest breaks. (A live
  // square finds that out by itself; new ground in it begins with this.)
  // How high they are here is known wave by wave, and that a shoal takes from
  // those behind it, but as narrow rays: over the ground they lie together.
  let hard = min(W.tall * air.level.x * W.rise / (0.55 * max(h, 0.1)), 1.5 * surf.x + 0.2);
  textureStore(highOut, t, vec4f(tall));
  var broken = vec2f(0.0);
  if (hard > 0.7) {
    let size = smoothstep(0.7, 1.0, hard);
    // The crest that is here or went over this place last: how high it stands
    // for the depth, and by its phase how long ago its front came through. The
    // front is a line, a little ahead of the crest: white and closed right
    // behind it, and what it leaves thins out until the next one comes.
    let high = length(crest) * (1.0 + 0.25 * gnoise(p * 0.09) + 0.2 * gnoise(p * 0.31)) / max(h, 0.1);
    let turns = (0.5 + 0.3 * gnoise(p * 0.17) - atan2(crest.y, crest.x)) / 6.2831853;
    let past = fract(turns + 0.5) - 0.5;
    let turn_ = 6.2831853 * sqrt(W.slow);
    let near_ = smoothstep(-0.7, 0.7, past * 6.2831853 / (local_number(1.0 / sqrt(W.slow), h) * P.dx));
    let since = turn_ * vec2f(max(past, 0.0), past + 1.0);
    // Its lumps leave stripes behind them, along the way it goes.
    let stripes = max(1.0 + 1.3 * gnoise(vec2f(dot(p, vec2f(-W.way.y, W.way.x)) / 9.0, dot(p, W.way) / 46.0)), 0.15);
    // (High waves drive so much air down that it goes on coming up until the next one comes: the
    // surf of a gale never gets clear. See surfFoam in sea.js.)
    let gale = smoothstep(1.2, 3.2, W.tall * air.level.x * W.rise);
    let left = 1.35 * exp(-since / 1.2) + mix(0.42, 1.2, gale) * stripes * exp(-since / mix(5.0, 9.0, gale));
    let wild = 1.15 * exp(-since / 1.0);
    broken = size * smoothstep(0.13, 0.24, high) * vec2f(mix(left.y, left.x, near_), mix(wild.y, wild.x, near_));
    broken.x += mix(0.07, 0.5, gale) * size * stripes;
  }
  textureStore(capsOut, t, vec4f(ride.z, broken, hard));
  // No trough lower than the ground; water thrown up runs slower than it is high.
  y = max(y + left.z, -0.7 * h);
  v = clamp(v * h / max(h + max(y, 0.0), 0.05), vec2f(-4.0), vec2f(4.0));
  textureStore(swellOut, t, vec4f(y, v, 1.0 - surf.y));
}
// All of them at a place, over so much water at rest: how far they lift it, those that
// are long as one, their height turned by their phase, how much each counts there, and
// the phase of the one that crests are counted by; and where the water belongs, how far on
// from there, and how tightly it is drawn together. here: metres from the square's corner,
// open: how much of the open sea it is, ride: which water is there now (\`sea_rides\`).
struct Together { lift: f32, rolls: vec2f, bend: vec2f, main: f32, off: vec2f, packs: f32 }
fn together(at: SeaPlace, air: Blow, here: vec2f, h: f32, open: f32, ride: vec4f) -> Together {
  var y = 0.0;
  var off = vec2f(0.0);
  var ups = vec2f(0.0);
  var falls = vec2f(0.0);
  var draws = vec2f(0.0);
  var packs = 0.0;
  var rolls = vec2f(1e-9, 0.0);
  var bend = vec2f(0.0, 1e-9);
  var main = vec2f(0.0);
  for (var q = 0u; q < W.count; q++) {
    let w0 = W.wave[2u * q];
    let w1 = W.wave[2u * q + 1u];
    // (They are sorted, the longest first.)
    if (w1.w * W.shortest > 6.2831853) { break; }
    let mood = sea_mood(at, q);
    let grown = W.rise * sea_gain(air, q) * sea_stays(q, open);
    if (grown <= 0.0 && q != W.main) { continue; }
    let number = local_number(w1.z, max(h, ${SHALLOWS}));
    let whole = exp(-0.72 * number * number);
    for (var m = 0; m < 5; m++) {
      let s = select(pick4(at.shares, m), at.open, m == 4);
      if (s <= 0.0) { continue; }
      let l = sea_map(at, m, q);
      let high = w0.w * mood.y * l.z * grown;
      let turn = dot(here + ride.xy, w0.xy) + w0.z + mood.x + l.x + l.y;
      let k = cos(turn);
      let c = s * high * vec2f(k, sin(turn));
      off += c.y * w1.xy;
      ups += c.x * w1.xy;
      falls += c.y * w0.xy;
      draws += c.x * w0.xy;
      packs += c.x * w1.w;
      y += s * high * (k + (1.0 - ride.z) * (1.0 - whole) * min(1.1 * w1.w * high, 0.22) * (2.0 * k * k - 1.0));
      rolls += whole * c;
      bend += whole * s * high * vec2f(number, 1.0);
      if (q == W.main && s > main.y) { main = vec2f(turn, s); }
    }
  }
  off *= ride.z;
  y += 0.5 * (ride.z * dot(ups, draws) + dot(off, falls)) - dot(falls, off - ride.xy);
  return Together(y, rolls, bend, main.x, off, ride.z * packs);
}
// For a square of water at rest: how far they lift it.
@compute @workgroup_size(8, 8)
fn lifts(@builtin(global_invocation_id) gid: vec3u) {
  let t = vec2i(gid.xy);
  let i = window(t);
  let rest = textureLoad(base, t, 0);
  if (rest.y < NOWHERE || rest_body(rest.w) != P.sea) { textureStore(swellOut, t, vec4f(0.0)); return; }
  let h = rest.y - rest.x;
  let at = sea_place(place(i));
  let air = sea_blow(place(i));
  let open = sea_open(at);
  let ride = sea_rides(place(i));
  let all = together(at, air, (vec2f(i) + 0.5) * P.dx, h, open.x, ride);
  let surf = sea_breaks(at, air);
  let number = all.bend.x / all.bend.y;
  let left = sea_left(length(all.rolls), number, h, place(i), all.main, surf.z, surf.w);
  let rolls = all.rolls * (left.y / left.x);
  let tall = length(rolls);
  var y = all.lift * left.y / left.x + ridge(rolls, tall, ridge_of(tall, number, max(h + max(left.z, 0.0), 0.0), left.y, ride.z)) - rolls.x + left.z;
  let much = open.x * open.y * W.rise * sea_middling(air).x;
  if (much > 0.0) { y += much * sea_squeezed(all.packs) * middle_at(place(i) + all.off, P.dx).x; }
  let hard = min(W.tall * air.level.x * W.rise / (0.55 * max(h, 0.1)), 1.5 * surf.x + 0.2);
  textureStore(swellOut, t, vec4f(max(y, -0.7 * max(h, 0.0)), 0.0, 0.0, hard));
}
// For a live square, one number for each few cells: how much they raise the water. By how
// deep it is there and some metres around, or each stone would have a heap of its own; and
// on up the beach, as far as that level comes.
@compute @workgroup_size(8, 8)
fn piles(@builtin(global_invocation_id) gid: vec3u) {
  let b = vec2i(gid.xy);
  if (any(b * ${PILE_BLOCK} >= P.cells)) { return; }
  if (due_here(gid.xy * ${PILE_BLOCK}u / 8u).x < 0.0) { return; }
  let i = window(b * ${PILE_BLOCK});
  let far = max(i32(round(2.0 / P.dx)), 1);
  var bed = 0.0;
  var weight = 0.0;
  var lean = vec2f(0.0);
  var middle = vec2f(0.0);
  var wide = vec2f(0.0);
  for (var k = 0; k < 25; k++) {
    let d = vec2i(k % 5, k / 5) - 2;
    let r = textureLoad(base, texel(i + ${PILE_BLOCK/2} + far * d), 0).x;
    if (r > P.dry - 100.0) { continue; }
    let w = f32((3 - abs(d.x)) * (3 - abs(d.y)));
    let o = vec2f(d);
    bed += w * r;
    weight += w;
    lean += w * r * o;
    middle += w * o;
    wide += w * o * o;
  }
  if (weight <= 0.0) { textureStore(piledOut, b, vec4f(0.0)); return; }
  let h = P.tide - bed / weight;
  let here = (vec2f(i) + ${(PILE_BLOCK/2).toFixed(1)}) * P.dx;
  let p = vec2f(P.origin) * P.dx + here;
  let at = sea_place(p);
  let all = together(at, sea_blow(p), here, h, sea_open(at).x, sea_rides(p));
  let surf = sea_surf(at);
  textureStore(piledOut, b, vec4f(sea_left(length(all.rolls), all.bend.x / all.bend.y, h, p, all.main, surf.z, surf.w).z, h, (lean - middle * bed / weight) / max(wide, vec2f(1.0)) / (f32(far) * P.dx)));
}
`

// How much of the open sea it is, where the waves carry what floats and not the live water;
// and what the surf is like in water that has just come in (y z w of 'caps').
export const noCaps='fn caps_at(t: vec2i, i: vec2i) -> f32 { return 0.0; }\nfn surf_at(t: vec2i) -> vec3f { return vec3f(0.0); }\n'
export const capsHere=same=>/* wgsl */`
@group(0) @binding(46) var caps: texture_2d<f32>;
`+(same?/* wgsl */`
fn caps_at(t: vec2i, i: vec2i) -> f32 { return textureLoad(caps, t, 0).x; }
fn surf_at(t: vec2i) -> vec3f { return textureLoad(caps, t, 0).yzw; }
`:/* wgsl */`
fn surf_at(t: vec2i) -> vec3f { return vec3f(0.0); }
fn caps_at(t: vec2i, i: vec2i) -> f32 {
  let q = place(i) / N.dx - 0.5;
  let a = vec2i(floor(q));
  let f = q - floor(q);
  return mix(mix(textureLoad(caps, wrap(a, vec2i(N.n)), 0).x, textureLoad(caps, wrap(a + vec2i(1, 0), vec2i(N.n)), 0).x, f.x),
             mix(textureLoad(caps, wrap(a + vec2i(0, 1), vec2i(N.n)), 0).x, textureLoad(caps, wrap(a + vec2i(1, 1), vec2i(N.n)), 0).x, f.x), f.y);
}
`)

// One of the pictures of the wider live window at a cell of the one within it,
// blended so that no cell of the wider one shows.
const cubicWgsl=(name,picture)=>/* wgsl */`
fn ${name}(t: vec2i, i: vec2i) -> vec4f {
  let size = f32(N.n);
  let p = place(i) / N.dx - 0.5;
  let c = floor(p);
  let f = p - c;
  let f2 = f * f;
  let f3 = f2 * f;
  let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  let w3 = f3 / 6.0;
  let w2 = 1.0 - w0 - w1 - w3;
  let g0 = w0 + w1;
  let g1 = w2 + w3;
  let a = fract((c - 0.5 + w1 / g0) / size);
  let b = fract((c + 1.5 + w3 / g1) / size);
  return (textureSampleLevel(${picture}, soft, a, 0.0) * g0.x + textureSampleLevel(${picture}, soft, vec2f(b.x, a.y), 0.0) * g1.x) * g0.y
       + (textureSampleLevel(${picture}, soft, vec2f(a.x, b.y), 0.0) * g0.x + textureSampleLevel(${picture}, soft, b, 0.0) * g1.x) * g1.y;
}
`
// The waves at a cell of a live window: from its own square, or from the
// wider one around it.
export const swellHere=same=>/* wgsl */`
@group(0) @binding(40) var swell: texture_2d<f32>;
@group(0) @binding(41) var<uniform> N: Nest;
@group(0) @binding(42) var soft: sampler;
`+(same?/* wgsl */`
fn swell_at(t: vec2i, i: vec2i) -> vec4f { return textureLoad(swell, t, 0); }
`:cubicWgsl('swell_at','swell'))

// Where the live water is led, and what that means for its foam: the two
// pictures of barrels-wgsl.js, read as the waves are.
export const leadHere=same=>/* wgsl */`
@group(0) @binding(47) var leads: texture_2d<f32>;
${same?'':`@group(0) @binding(41) var<uniform> N: Nest;
@group(0) @binding(42) var soft: sampler;`}
${same?'fn lead_at(t: vec2i, i: vec2i) -> vec4f { return textureLoad(leads, t, 0); }':cubicWgsl('lead_at','leads')}
`
// How much they raise it, for the slope that the solver goes by (x); how deep it is there
// at rest, less than nothing on land, and how the ground rises, smoothed over some metres
// (y, zw). alone: nothing else of the kernel has the sampler.
export const pileHere=(same,alone=false)=>/* wgsl */`
@group(0) @binding(49) var piled: texture_2d<f32>;
${same&&alone?'@group(0) @binding(42) var soft: sampler;\n':''}fn pile_at(i: vec2i) -> vec4f { return textureSampleLevel(piled, soft, fract(place(i) / ${same?'(vec2f(P.cells) * P.dx)':'(f32(N.n) * N.dx)'}), 0.0); }
fn raised_at(i: vec2i) -> f32 { return pile_at(i).x; }
`
export const noPiles='fn pile_at(i: vec2i) -> vec4f { return vec4f(0.0, 1e3, 0.0, 0.0); }\n'
export const curlHere=same=>/* wgsl */`
@group(0) @binding(48) var curls: texture_2d<f32>;
`+(same?`fn curl_at(p: vec2f) -> vec4f { return textureLoad(curls, texel(vec2i(floor(p / P.dx)) - P.origin), 0); }
`:`fn curl_at(p: vec2f) -> vec4f { return textureSampleLevel(curls, soft, fract(p / (f32(N.n) * N.dx)), 0.0); }
`)
export const noCurls='fn curl_at(p: vec2f) -> vec4f { return vec4f(1.0, 0.0, 0.0, 1.0); }\n'

// The foam that lies around a window: what the wider live one carries, or
// what the resting water had.
export const foamAround=nested=>nested?/* wgsl */`
@group(0) @binding(44) var wideFoam: texture_2d<f32>;
@group(0) @binding(45) var wideDrift: texture_2d<f32>;
fn wide_uv(i: vec2i) -> vec2f { return fract(place(i) / (f32(N.n) * N.dx)); }
fn foam_around(i: vec2i, still: vec4f) -> vec4f {
  if (N.nested <= 0.0) { return still; }
  return max(still, textureSampleLevel(wideFoam, soft, wide_uv(i), 0.0));
}
fn drift_around(i: vec2i, still: vec4f) -> vec4f {
  if (N.nested <= 0.0) { return still; }
  return textureSampleLevel(wideDrift, soft, wide_uv(i), 0.0);
}
`:/* wgsl */`
fn foam_around(i: vec2i, still: vec4f) -> vec4f { return still; }
fn drift_around(i: vec2i, still: vec4f) -> vec4f { return still; }
`
// What the solver of a live window is led by (flow-wgsl.js `outer`): the waves
// of the sea until they break (barrels-wgsl.js `lead`); along its rim the wider
// live window around it, or the water at rest with those waves.
export const outerSea=nested=>/* wgsl */`
struct Outer { none: vec4f }
`+(nested?/* wgsl */`
@group(0) @binding(43) var wideState: texture_2d<f32>;
fn wide_water(i: vec2i) -> vec4f {
  let q = place(i) / N.dx - 0.5;
  let a = vec2i(floor(q));
  let f = q - floor(q);
  var sum = vec4f(0.0);
  var weight = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let s = textureLoad(wideState, wrap(a + o, vec2i(N.n)), 0);
    if (s.x < DRY) { continue; }
    let w = mix(1.0 - f.x, f.x, f32(o.x)) * mix(1.0 - f.y, f.y, f32(o.y)) + 1e-5;
    sum += vec4f(s.x + s.w, s.yz, 1.0) * w;
    weight += w;
  }
  return select(vec4f(0.0), sum / max(weight, 1e-6), weight > 0.0);
}
`:'')+/* wgsl */`
fn outer(t: vec2i, i: vec2i, s: vec4f, e: f32) -> vec4f {
  let rest = textureLoad(base, t, 0);
  if (rest.y < NOWHERE) { return vec4f(0.0); }
  let w = lead_at(t, i);
  var to = vec4f(rest.y + w.x, unpack_flow(rest.z) + w.yz, 0.0);
  let q = max(1.0 - e / P.rim, rest_hold(rest.w));
  // (Less than nothing: what stands higher than that is brought down to it, and
  // the rest is left alone.)
  var pull = select(w.w, -w.w * smoothstep(0.02, 0.12, s.x + s.w - to.x), w.w < 0.0);
  let wide_only = 1.0 - smoothstep(5.0, 8.0, pull);
  if (pull > 0.0 && q <= 0.0 && wide_only > 0.0) {
    // Only what is wide is led: a wake or a ring is so much shorter than such a
    // wave that it goes on, over the mean of a pace or two around. (Of places on
    // a grid of triangles, so weighed that it turns no wave upside down: led
    // by such a mean the short ones would grow and grow.)
    let a = vec2i(max(i32(round(1.25 / P.dx)), 2), 0);
    let b = vec2i(a.x / 2, i32(round(0.866 * f32(a.x))));
    let own = vec3f(s.x + s.w, s.yz);
    var sum = 3.0 * own;
    for (var k = 0; k < 6; k++) {
      let n = at(i + select(-1, 1, k < 3) * select(select(b, a, k % 3 == 0), b - a, k % 3 == 2));
      sum += select(own, vec3f(n.x + n.w, n.yz), n.x > DRY);
    }
    to += vec4f(own - sum / 9.0, 0.0) * wide_only;
  }
  // (Where that is but weak it goes for the level alone, and leaves currents as they are.)
  to = vec4f(to.x, mix(s.yz, to.yz, smoothstep(0.6, 2.0, pull)), 0.0);
  if (q > 0.0) {
    ${nested?'let wide = wide_water(i);\n    if (N.nested > 0.0 && wide.w > 0.0) { to = wide; }':''}
    pull = max(pull, 14.0 * q * q);
  }
  if (pull <= 0.0) { return vec4f(0.0); }
  return vec4f(to.xyz, 1.0 - exp(-P.dt * pull));
}
`
