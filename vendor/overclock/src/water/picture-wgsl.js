// What each pixel of the picture shows of the water, worked out in compute
// passes before anything is lit (picture.js says in which order and why).
//
//   away    r32float   metres from the eye to the water, along the view; 0: none
//   look    rgba32uint the shape of the water there and what is in it (`Look`)
//   white   rg32uint   the foam on it, where `look` says that there is some
//   seen    r32uint    what it mirrors: how much of it, and how far away
//   ray     rg32uint   the same for one pixel of four, and the slope that found it
//
// The numbers of a pixel are packed as tightly as one can without seeing it:
// all of them together take thirty-four bytes.
import {pickWgsl} from './pick-wgsl.js'
import rotorWashWgsl from "../../../../src/shaders/rotor-wash.wgsl" with {type:"text"}
import {readWgsl} from './fields.js'
import {readWindWgsl} from './wind-waves-wgsl.js'
import {readRippleWgsl} from './ripple-wgsl.js'
import {foamWgsl} from './foam-wgsl.js'
import {churnWgsl} from './churn-wgsl.js'
import {lookWgsl} from './foam-look.js'
import {lookPartWgsl} from './look-maps.js'
import {placeWgsl,readsWgsl,HEAPS_FAR} from './tiles.js'
import {mirrorWgsl,SKY_AWAY} from './mirror.js'
import {skylineWgsl,besideWgsl} from './skyline.js'
import {TOPS} from './scene-copy.js'
import {noiseWgsl} from './flow-wgsl.js'
import {farSeaWgsl} from './far-sea-wgsl.js'
import {rollWgsl} from './barrels-wgsl.js'
import {clumpsWgsl} from './clumps-wgsl.js'
import {crestClumpsWgsl} from './clumps-crest-wgsl.js'
import {liveClumpsWgsl} from './clumps-live-wgsl.js'
import {seaClumpsWgsl} from './clumps-sea-wgsl.js'
import {strewnWgsl} from './strewn-wgsl.js'
import {webWgsl} from './foam-web-wgsl.js'
import {readFrothWgsl} from './whitecaps-wgsl.js'
import {FALL_ROWS,FALL_STRIDE,FALL_LEAD} from './waterfalls.js'

export const PICTURE_FIELDS={
  world:'mat4x4f',view:'mat4x4f',proj:'mat4x4f',grids:'mat4x4f',blur:'mat4x4f',
  // The way through the corner of the picture, and what one pixel to the right
  // and one down add to it; eye and, last, how many pixels wide a thing is
  // that is as wide as it is far away.
  corner:'vec4f',right:'vec4f',down:'vec4f',eye:'vec4f',
  clock:'vec4f',tiles:'vec4f',rough:'vec4f',gust:'vec4f',caps:'vec4f',rows:'vec4f',ripples:'vec4f',sun:'vec4f',madeA:'vec4f',madeB:'vec4f',lies:'vec4f',stands:'vec4f',over:'vec4f',
  inland:'vec4f',lap:'vec4f',beyond:'vec2f',tide:'vec2f',creep:'vec2f',centre:'vec2f',drawnOut:'vec2f',lead:'vec2f',
  datum:'f32',shelter:'f32',small:'f32',fine:'f32',rain:'f32',foamGain:'f32',grain:'f32',far:'f32',ior:'f32',reach:'f32',phase:'f32',noise:'f32',heaps:'f32',
  // How many clumps of white water there may be (clumps-wgsl.js).
  crowd:'f32',
  // A rotor's wash: x, z of its middle, the rotor's radius, its height over the water; how hard it blows (0: none); its way over the water, and the air's past the rotor.
  wash:'vec4f',washGo:'vec4f',washes:'f32',
  march:'i32',copied:'u32',most:'u32'
}

// From here on (metres) the white of a wave that turned over tells how much of it is
// the foam of the sea around it.
export const WHITE_FAR=42
// The picture in columns, for what there is to mirror (`sort`).
export const COLUMNS=128

// Packing and unpacking; the passes and three's material both use it.
export const packWgsl=/* wgsl */`
// Either sign, finer near nothing; from nothing up, the same; by octaves.
fn pack_signed(x: f32, most: f32, steps: f32) -> u32 { return u32(round(sign(x) * sqrt(min(abs(x) / most, 1.0)) * steps) + steps); }
fn open_signed(q: u32, most: f32, steps: f32) -> f32 { let v = f32(q) / steps - 1.0; return v * abs(v) * most; }
fn pack_root(x: f32, most: f32, steps: f32) -> u32 { return u32(round(sqrt(clamp(x / most, 0.0, 1.0)) * steps)); }
fn open_root(q: u32, most: f32, steps: f32) -> f32 { let v = f32(q) / steps; return v * v * most; }
fn pack_log(x: f32, low: f32, octaves: f32, steps: f32) -> u32 { return u32(round(clamp((log2(max(x, 1e-20)) - low) / octaves, 0.0, 1.0) * steps)); }
fn open_log(q: u32, low: f32, octaves: f32, steps: f32) -> f32 { return exp2(low + octaves * f32(q) / steps); }

// slope: of the surface as the eye sees it, small waves and all. unseen: the
// variance of the slopes that are too small for a pixel. depth: metres of water
// there, over what is drawn under it. level: slope of the water without its
// waves. silt: below nothing the mud of a flood. supply, wild, share: foam for
// foam-look.js, how churned the water is, how much of the pixel all that
// covers. cling: 0 where it is a skin on a wall. restless: how little it looks
// like itself a moment ago. bare: nothing at all is drawn behind it.
// rolled: a wave that turns over (barrels-wgsl.js), whose face may be upright or
// hang over. Then slope is the way it faces (oct_pack), and level: how many
// metres under the top of the wave the water lies that one looks into, and how
// much of the sky it sees; cling: how much of a thin lip it is there, that the
// sky shines through; before: how white the water is that it runs into.
// floats: what the crests of the open sea have left (whitecaps-wgsl.js). Of that it is known
// already where in the pixel it lies: share is how much of it is white, supply how thick.
struct Look {
  slope: vec2f, level: vec2f, unseen: f32, depth: f32, air: f32, silt: f32,
  supply: f32, share: f32, wild: f32, cling: f32, restless: f32, bare: bool, foam: bool, rolled: bool, floats: bool, before: f32
}
// A direction as two numbers from -1 to 1: finest and without a seam upwards.
fn oct_pack(n: vec3f) -> vec2f {
  let p = n.xz / (abs(n.x) + abs(n.y) + abs(n.z));
  return select((1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)), p, n.y >= 0.0);
}
fn oct_open(p: vec2f) -> vec3f {
  let y = 1.0 - abs(p.x) - abs(p.y);
  let q = select((1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)), p, y >= 0.0);
  return normalize(vec3f(q.x, y, q.y));
}
// Which way it faces there.
fn look_up(rolled: bool, slope: vec2f) -> vec3f {
  if (rolled) { return oct_open(slope); }
  return normalize(vec3f(-slope.x, 1.0, -slope.y));
}
// White water that stands up (of a wave that turns over: \`rolled\`) is lit
// through and through. What falls into it wanders some way before it comes out
// again, the red of it least: what lies in shade is lit from the sunny side of
// the same heap, blue and green, and no crease is so deep that it is black.
// sees: how far a place is turned to the sun, 1 to -1; below nothing it lies in
// shade, and the lower the farther from what is lit. fades: how fast light of
// each colour does in there, 1/metres. deep: metres under its top, thin: how
// much of a lip it is, that has the light behind it.
// among: how much there is around it that is as white, which throws light over to it.
// (Less than a third of all that gets round to its own shade: the fronts of real waves with the
// sun behind them send back half of what their tops do, and are grey, not blue.)
fn bulk_sun(sees: f32, fades: vec3f, deep: f32, thin: f32, among: f32) -> vec3f {
  let shaded = smoothstep(0.45, -0.1, sees);
  let beside = 0.17 * exp(-0.12 * fades * max(-sees, 0.0)) + 0.83 * max(sees, 0.0) + 0.2 * among * among * exp(-0.05 * fades) + 0.12 * exp(-fades * max(deep, 0.02)) * shaded;
  return mix(0.3, 1.0, smoothstep(-0.1, 0.5, sees)) * beside + 0.3 * thin * exp(-0.1 * fades) * shaded;
}
// And of the sky. open: how much of it is seen between the heaps, white: how
// much light those send back, that goes on from one to the next.
fn bulk_sky(open: f32, white: vec3f) -> vec3f { return open / (1.0 - white * (1.0 - open)); }
fn pack_look(l: Look) -> vec4u {
  return vec4u(
    pack2x16float(l.slope),
    pack_log(l.unseen, -20.0, 20.0, 255.0) | (pack_log(l.depth, -10.0, 18.0, 16383.0) << 8u) | (pack_signed(l.level.x, 4.0, 511.0) << 22u),
    select(pack_signed(l.level.y, 4.0, 511.0), u32(round(clamp(l.level.y, 0.0, 1.0) * 63.0)) | (u32(round(clamp(l.before, 0.0, 1.0) * 15.0)) << 6u), l.rolled) | (pack_root(l.air, 1.5, 255.0) << 10u) | (pack_signed(select(l.silt / 24.0, l.silt, l.silt > 0.0), 1.0, 127.0) << 18u) | (select(0u, 1u, l.bare) << 26u) | (select(0u, 1u, l.foam) << 27u) | (select(0u, 1u, l.rolled) << 28u) | (select(0u, 1u, l.floats) << 29u),
    1u | (pack_root(l.supply, 2.0, 255.0) << 1u) | (pack_root(l.share, 1.0, 127.0) << 9u) | (u32(round(clamp(l.wild / 1.2, 0.0, 1.0) * 63.0)) << 16u)
       | (u32(round(clamp(l.cling, 0.0, 1.0) * 63.0)) << 22u) | (u32(round(clamp(l.restless, 0.0, 1.0) * 15.0)) << 28u));
}
fn open_look(q: vec4u) -> Look {
  let silt = open_signed((q.z >> 18u) & 255u, 1.0, 127.0);
  let rolled = (q.z & (1u << 28u)) != 0u;
  return Look(
    unpack2x16float(q.x), vec2f(open_signed(q.y >> 22u, 4.0, 511.0), select(open_signed(q.z & 1023u, 4.0, 511.0), f32(q.z & 63u) / 63.0, rolled)),
    open_log(q.y & 255u, -20.0, 20.0, 255.0), open_log((q.y >> 8u) & 16383u, -10.0, 18.0, 16383.0), open_root((q.z >> 10u) & 255u, 1.5, 255.0), select(24.0 * silt, silt, silt > 0.0),
    open_root((q.w >> 1u) & 255u, 2.0, 255.0), open_root((q.w >> 9u) & 127u, 1.0, 127.0), f32((q.w >> 16u) & 63u) / 63.0 * 1.2,
    f32((q.w >> 22u) & 63u) / 63.0, f32(q.w >> 28u) / 15.0, (q.z & (1u << 26u)) != 0u, (q.z & (1u << 27u)) != 0u, rolled, (q.z & (1u << 29u)) != 0u, select(0.0, f32((q.z >> 6u) & 15u) / 15.0, rolled));
}
// cover: how much of the pixel is white. slope: of its bubbles and lumps
// (where it is rolled: five times the way they face, as above).
// glint: of the sun in its films. light, shade: what of the sky and of the
// sun comes to it between its lumps. (Where the water is \`rolled\` shade is how
// far it is turned to the sun instead, 0 to 1 for bulk_sun's -1 to 1.) rests: how much of
// what is white on such a wave is foam that lies there, as on any water, and no mass that stands.
struct White { slope: vec2f, cover: f32, albedo: f32, glint: f32, light: f32, shade: f32, rests: f32 }
fn pack_white(w: White, rolled: bool) -> vec2u {
  let films = select(pack_root(w.glint, 4.0, 1023.0), pack_root(w.glint, 4.0, 63.0) | (u32(round(clamp(w.rests, 0.0, 1.0) * 15.0)) << 6u), rolled);
  return vec2u(
    pack_root(w.cover, 1.0, 1023.0) | (u32(round(clamp(w.albedo, 0.0, 1.0) * 255.0)) << 10u) | (u32(round(clamp(w.light, 0.0, 1.0) * 127.0)) << 18u) | (u32(round(clamp(w.shade, 0.0, 1.0) * 127.0)) << 25u),
    pack_signed(w.slope.x, 5.0, 1023.0) | (pack_signed(w.slope.y, 5.0, 1023.0) << 11u) | (films << 22u));
}
fn open_white(q: vec2u, rolled: bool) -> White {
  return White(vec2f(open_signed(q.y & 2047u, 5.0, 1023.0), open_signed((q.y >> 11u) & 2047u, 5.0, 1023.0)),
    open_root(q.x & 1023u, 1.0, 1023.0), f32((q.x >> 10u) & 255u) / 255.0, select(open_root(q.y >> 22u, 4.0, 1023.0), open_root((q.y >> 22u) & 63u, 4.0, 63.0), rolled), f32((q.x >> 18u) & 127u) / 127.0, f32(q.x >> 25u) / 127.0, select(0.0, f32(q.y >> 28u) / 15.0, rolled));
}

// How much of the scene it mirrors, and how far away that is, metres. (The
// last bit tells tools which pixels looked for themselves.)
fn pack_seen(s: vec2f, own: u32) -> u32 { return pack_log(s.y, -4.0, 19.0, 65535.0) | (u32(round(clamp(s.x, 0.0, 1.0) * 255.0)) << 16u) | (own << 24u); }
fn open_seen(q: u32) -> vec2f { return vec2f(f32((q >> 16u) & 255u) / 255.0, open_log(q & 0xffffu, -4.0, 19.0, 65535.0)); }

// What the eye sees of it faces it, more or less: the corners of the mesh are
// farther apart than the bends of the water, and where its slope says that
// this is the far side of a crest the eye would look at a mirror from behind.
// view: how steeply the eye looks down (a tangent).
fn faced(x: f32, view: f32) -> f32 {
  let least = clamp(0.5 * abs(view), 0.001, 0.08);
  return 0.5 * (x + sqrt(x * x + least * least));
}
// Of slopes too gentle to hide anything each is seen as it is. Seen from low down the sides
// of small waves that face the eye fill the picture, and their backs are lines between them:
// as many of all the places it shows have to be so steep as there would be of those that it
// would see. lean: how steep a place is that way, spread: how much that varies around here,
// flat: the tangent of how far down the eye looks on them. (Of normal slopes it sees each
// (flat + lean) times as often: this follows the way from the one share of them to the other,
// within a sixth of the spread.)
fn faced_by(lean: f32, flat: f32, spread: f32) -> f32 {
  if (spread < 1e-4) { return lean; }
  let m = min(flat / spread, 8.0);
  let y = lean / spread + m + 0.62 * exp(-0.45 * m);
  return spread * (0.5 * y + sqrt(0.25 * y * y + mix(0.58, 0.45, min(m / 3.0, 1.0))) - m);
}
// What lies one pixel to the right (xy) and one down (zw) on the water, metres:
// where the ways through those pixels meet the plane of this slope.
fn footprint(dir: vec3f, right: vec3f, down: vec3f, away: f32, slope: vec2f) -> vec4f {
  let run = max(length(dir.xz), 1e-5);
  let view = -dir.y / run;
  let up = vec3f(-slope.x, 1.0, -slope.y) / (run * faced(view + dot(slope, dir.xz) / run, view));
  return away * vec4f(right.xz + dir.xz * dot(up, right), down.xz + dir.xz * dot(up, down));
}
// How firmly it lies there and mirrors: see \`cling\`.
fn clings(l: Look) -> f32 { return select(l.cling, 1.0, l.rolled); }
`

// sea: whether there is one, with waves (far-sea-wgsl.js).
export const pictureText=(sea=false)=>/* wgsl */`
@group(0) @binding(0) var<uniform> S: Picture;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var surfaces: texture_2d_array<f32>;
@group(0) @binding(3) var states: texture_2d_array<f32>;
@group(0) @binding(4) var waves: texture_2d_array<f32>;
@group(0) @binding(5) var ripples: texture_2d<f32>;
@group(0) @binding(6) var depths: texture_depth_2d;
@group(0) @binding(7) var pictures: texture_2d_array<f32>;
@group(0) @binding(8) var response: texture_2d<f32>;
@group(0) @binding(9) var made: texture_2d_array<f32>;
@group(0) @binding(10) var aways: texture_2d<f32>;
@group(0) @binding(11) var looks: texture_2d<u32>;
@group(0) @binding(12) var whites: texture_2d<u32>;
@group(0) @binding(13) var lookOut: texture_storage_2d<rgba32uint, write>;
@group(0) @binding(14) var whiteOut: texture_storage_2d<rg32uint, write>;
@group(0) @binding(15) var rayOut: texture_storage_2d<rg32uint, write>;
// Squares of the picture by what is in them: with water (8 pixels wide), from
// S.most on with foam, from twice that on with water once more, 16 wide${sea?`; and from three
// times that on those with water by where it is, three lists one after the other (LOOKS)`:''}.
@group(0) @binding(16) var<storage, read_write> lists: array<u32>;
@group(0) @binding(17) var<storage, read> listed: array<u32>;
// How many: groups in x, y and z, as a dispatch wants them, and the number.
// (No more than 65535 groups go into one row, so they are laid in rows.)
struct Args { x: u32, y: atomic<u32>, z: u32, count: atomic<u32> }
struct Count { x: u32, y: u32, z: u32, count: u32 }
// And for ${COLUMNS} columns side by side how high in the picture something reaches that is not water:
// the row, or NOTHING. Only over those there is more to mirror than the sky. above: a bit for each of them
// where it reaches the upper edge.
struct Lists { many: array<Args, ${sea?5:2}>, tops: array<atomic<u32>, ${COLUMNS}>, above: array<atomic<u32>, ${COLUMNS/32}> }
struct Listed { many: array<Count, ${sea?5:2}>, tops: array<u32, ${COLUMNS}>, above: array<u32, ${COLUMNS/32}> }
const NOTHING: u32 = 0xffffffffu;
@group(0) @binding(18) var<storage, read_write> args: Lists;
@group(0) @binding(19) var<storage, read_write> foamArgs: Args;
@group(0) @binding(20) var<storage, read> counted: Listed;
@group(0) @binding(21) var rays: texture_2d<u32>;
@group(0) @binding(22) var seenOut: texture_storage_2d<r32uint, write>;
@group(0) @binding(23) var<storage, read> strips: array<vec4f>;
@group(0) @binding(24) var colours: texture_2d<f32>;
@group(0) @binding(60) var skyline: texture_2d<f32>;
@group(0) @binding(63) var ceiling: texture_2d<f32>;
@group(0) @binding(61) var<storage, read_write> cutOut: array<vec4f>;
@group(0) @binding(62) var<storage, read> cuts: array<vec4f>;
const ROW: u32 = 256u;
${sea?`// What a pixel of a sea asks for depends on where it lies, and what only others ask for is in
// its way even if it never runs. So \`look\` is made three times: for squares of pixels that all
// lie in the live water near the eye (0), that all lie farther off (1), and for those with some
// of both or with a wave that turns over (2).
override LOOKS: u32 = 2u;
`:''}${pickWgsl}${readWgsl}${readWindWgsl}${readRippleWgsl}${foamWgsl}${churnWgsl}${lookWgsl}${lookPartWgsl}${placeWgsl}${readsWgsl}${mirrorWgsl}${skylineWgsl}${besideWgsl}${packWgsl}${noiseWgsl}${strewnWgsl(40)}${clumpsWgsl()}${sea?farSeaWgsl()+rollWgsl()+crestClumpsWgsl()+webWgsl(56)+readFrothWgsl(55):''}
// How far apart two depths are, metres along the view, that the picture can
// tell from each other so far away: near its far end they are all but one, and
// there a number of 32 bits goes by steps of 2^-24. (Not where the camera
// counts them the other way round.)
fn depth_step(away: f32) -> f32 { return away * away * 5.96e-8 / max(-S.proj[3].z, 1e-3) * select(0.0, 1.0, S.proj[3].z < 0.0); }
fn way_to(at: vec2i) -> vec3f { return S.corner.xyz + S.right.xyz * (f32(at.x) + 0.5) + S.down.xyz * (f32(at.y) + 0.5); }
fn unlist(q: u32) -> vec2i { return vec2i(vec2u(q & 0xffffu, q >> 16u)); }

// ------------------------------------------- where the water is in the picture
// The mesh of tiles.js, with the waves that its corners can follow.
// fall: whether it lies between the water above a fall and that at its foot. rise: how the waves
// lean that the cells do not have, how much too high the mesh lies to cover the edge of thin
// water (\`edge_met\`), and how high those waves stand.
// (deep: how deep the water is there, nothing where there is none.)
struct Corner { @builtin(position) at: vec4f, @location(0) away: f32, @location(1) deep: f32, @location(2) place: vec3f, @location(3) fall: f32, @location(4) quad: f32,
  @location(5) whip: vec3f, @location(6) @interpolate(flat) layer: i32, @location(7) rise: vec4f${sea?', @location(8) under: f32':''} }
${sea?`// How much a place lies under the foot of white water is kept where the picture
// has which wave a pixel is of (\`rolled\`): those begin at 64.
struct Off { @location(0) away: f32, @location(1) under: u32 }
fn off_at(c: Corner, away: f32) -> Off { return Off(away, u32(round(63.0 * clamp(c.under, 0.0, 1.0)))); }
`:`fn off_at(c: Corner, away: f32) -> f32 { return away; }
`}// Water that is thrown up in lumps has a rough outline, and one lump stands in
// front of the next. The mesh is far too coarse for them: over such water it
// is lifted to where the highest reach, and each pixel looks from there which
// one it meets (far_heaps), or passes over them all.
const HEAPS_FAR: f32 = ${HEAPS_FAR}.0;
const HEAPS_TOP: f32 = 2.2;
// How high its lumps stand, metres for one part of churn_lumps. hard: of the
// front of a wave. foam: how much there is, how wild the water.
fn whipped(hard: f32, foam: vec2f, depth: f32) -> f32 {
  // (Behind a front it lies down within half a second and stays white.)
  let churn = max(smoothstep(0.35, 1.1, foam.y), smoothstep(0.03, 0.25, hard));
  let tall = churn_HIGH * exp2(-0.9 * S.grain) * churn * smoothstep(0.1, 0.8, foam.x * S.foamGain) * (1.0 + 0.7 * clamp(hard, 0.0, 1.0));
  return min(tall, 0.3 * depth);
}
// The way the water runs there, and that.
fn whipped_at(p: vec2f, layer: f32, depth: f32) -> vec3f {
  let c = i32(layer) - 1;
  if (c < 0) { return vec3f(0.0); }
  let wider = water_wider(p, c, S.grids);
  var flow = vec3f(0.0);
  var foam = vec2f(0.0);
  for (var k = 0; k < 2; k++) {
    let share = select(1.0 - wider, wider, k == 1);
    if (share <= 0.0) { continue; }
    let g = pick_column(S.grids, c + k);
    let uv = fract(p / g.z);
    flow += share * textureSampleLevel(states, smp, uv, c + k + water_FLOW, 0.0).xyz * vec3f(1.0, 1.0, select(0.0, 1.0, g.w > 1.5));
    foam += share * textureSampleLevel(states, smp, uv, c + k + water_FOAM, 0.0).xw;
  }
  return vec3f(flow.xy, whipped(flow.z, foam, depth));
}
${sea?`// The small waves as the wind raises them at a place (wind-waves.js). What the picture was
// told of them is right for the wind at the eye; where it blows otherwise they are as high,
// and break as soon, as that makes them.
struct Raised { blur: mat4x4f, rough: vec4f, fine: f32, rows: vec4f, caps: vec4f }
fn raised_by(air: Blow) -> Raised {
  var r = Raised(S.blur, S.rough, S.fine, S.rows, S.caps);
  if (W.winds.w > 0.0) {
    let lively = mix(W.lively[air.at], W.lively[air.at + 1u], air.part);
    r.blur[0].x = lively.x;
    r.blur[1].x = lively.y;
    r.blur[2].x = lively.z;
    r.blur[3].x = lively.w;
    r.rough.w = air.wind;
    r.fine = air.level.y;
    r.rows.z = water_rows_lie(air.wind);
    r.caps.x = air.level.w;
  }
  return r;
}
// Which water is at p now: where it belongs, how tightly it is drawn together, and how much
// of that is told. (Near the eye, for the corners of the mesh.)
fn belongs_at(p: vec2f, air: Blow, quad: f32) -> vec4f {
  let ride = sea_rides(p);
  if (ride.z <= 0.0) { return vec4f(p, 0.0, 0.0); }
  let much = ride.z * W.rise * sea_middling(air).x;
  if (much <= 0.0) { return vec4f(p + ride.xy, ride.w, ride.z); }
  let m = far_middle(p + ride.xy, vec2f(quad, 0.0), vec2f(0.0, quad), false);
  return vec4f(p + ride.xy + much * m.on, ride.w + much * m.packs, ride.z);
}
`:''}// How high the waves stand at p that the solver does not know of, without
// what is shorter than about two quads. found: as water_vertex gives it.
fn waves_at(p: vec2f, quad: f32, found: vec4f) -> f32 {
${sea?`  let air = sea_blow(p);
  let small = raised_by(air);
`:''}  return water_waves_lift(waves, states, smp, p, ${sea?'belongs_at(p, air, quad)':'vec4f(p, 0.0, 0.0)'}, quad, found.x, found.y, found.z, S.grids, S.clock, S.tide, S.shelter, S.gust, S.tiles, ${sea?'small':'S'}.rough, water_blown(${sea?'small':'S'}.blur, found.x, S.tide, S.inland), S.ripples);
}
// Where thin water ends each pixel says for itself (\`edge_met\`), but only where the mesh covers
// it. That is as coarse as what its corners read, and may lie below the ground where a little
// water stands. So it lies a little too high there. (No higher than where the cells are at work:
// from the wider squares on the water lies still.)
const EDGE_LIVE: i32 = ${sea?2:1};
// How much better than the mesh a pixel can say it. Far off, and where one looks flat over the
// ground, it covers more of that than what a corner of the mesh reads at once: there the mesh says
// it, whole and calm as that is. (Each pixel for itself found scraps of films that came and went.)
fn edge_sees(p: vec3f, reads: f32) -> f32 {
  let sight = p - S.eye.xyz;
  let covers = dot(sight, sight) / (S.eye.w * max(abs(sight.y), 1e-3));
  return 1.0 - smoothstep(0.5, 1.0, covers / max(reads, 1e-3));
}
fn edge_cover(p: vec2f, reads: f32, found: vec4f) -> f32 {
  let c = i32(found.z) - 1;
  if (S.copied == 0u || c < 0 || c >= EDGE_LIVE || found.w > 0.0) { return 0.0; }
  let much = (0.005 + 0.08 * reads) * (1.0 - smoothstep(0.3, 0.6, found.y));
  return much * select(1.0, 1.0 - water_wider(p, c, S.grids), c == EDGE_LIVE - 1);
}
fn corner_at(i: u32, tile: vec4f, lifted: bool) -> Corner {
  let at = water_place(tile, vec2f(f32(i % 9u), f32(i / 9u)), S.centre, S.drawnOut);
  let reads = water_reads(at.xy, tile.z, at.z, S.centre);
  let found = water_vertex(surfaces, at.xy, reads, S.grids, S.beyond);
  var y = found.x + S.datum;
${sea?`  let under = roll_under(at.xy, at.z, reads) * vec2f(1.0, roll_far_off(at.xy, found.x)).xyxy;
  y = mix(y, min(y, under.z), under.w);
`:''}  let level = y;
  if (found.y > 0.0) { y += waves_at(at.xy, at.z, found) + water_ripple_height(ripples, smp, at.xy, at.z, S.ripples); }
  if (S.lap.x > 0.0 && found.z > 0.0 && found.y < 0.35 && at.z < 1.3) {
    let g = pick_column(S.grids, i32(found.z) - 1);
    let runs = length(textureSampleLevel(states, smp, fract(at.xy / g.z), i32(found.z) - 1 + water_FLOW, 0.0).xy);
    let there = smoothstep(1.3, 0.5, at.z) * water_lapped(found.y, runs, found.x, S.tide);
    if (there > 0.0) { y += there * water_laps(at.xy, S.lap); }
  }
  let on = y - level;
  let cover = edge_sees(vec3f(at.x, y, at.y), reads) * edge_cover(at.xy, reads, found)${sea?' * (1.0 - under.y) * (1.0 - under.w)':''};
  y += cover;
${sea?`  // (Where a wave turns over a ribbon is drawn instead, and this goes below it.)
  y = mix(y, under.x, under.y);
`:''}  var whip = vec3f(0.0);
  var rise = vec2f(0.0);
  let far = distance(vec3f(at.x, y, at.y), S.eye.xyz);
  if (lifted && found.y > 0.0 && far < HEAPS_FAR) {
    whip = whipped_at(at.xy, found.z, found.y);
    whip.z *= ${sea?'(1.0 - under.y) * (1.0 - under.w) * ':''}S.heaps * smoothstep(HEAPS_FAR, 0.5 * HEAPS_FAR, far);
    y += HEAPS_TOP * whip.z;
    if (whip.z > 0.0) {
      let quad = max(at.z, 0.6);
      let made = waves_at(at.xy, quad, found);
      rise = 4.0 * (vec2f(waves_at(at.xy + vec2f(0.25, 0.0), quad, found), waves_at(at.xy + vec2f(0.0, 0.25), quad, found)) - made);
    }
  }
  let v = S.view * vec4f(at.x, y, at.y, 1.0);
  var spot = S.proj * v;
  // Two of those steps nearer: or the bed comes up through shallow water in
  // specks where both round to the same one.
  if (S.proj[3].z < 0.0) { spot.z -= 1.2e-7 * spot.w; }
  return Corner(spot, -v.z, select(0.0, max(found.y, 0.01), found.y > 0.0), vec3f(at.x, y, at.y), found.w, reads, whip, i32(found.z) - 1, vec4f(rise, cover, on)${sea?', under.w':''});
}
${liveClumpsWgsl(sea)}${sea?seaClumpsWgsl:''}@vertex
fn corner(@builtin(vertex_index) i: u32, @location(0) tile: vec4f) -> Corner { return corner_at(i, tile, S.heaps > 0.0); }
// The same as it lies, under the one that is lifted: a ray that passes between
// all lumps still comes to water.
@vertex
fn corner_level(@builtin(vertex_index) i: u32, @location(0) tile: vec4f) -> Corner { return corner_at(i, tile, false); }
// The river just before a fall, where the corners of that mesh are too far
// apart to reach its lip, and its first bend over it: the first rows of the
// strips of falls-wgsl.js.
@vertex
fn lead(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Corner {
  let from_ = n * ${FALL_STRIDE}u;
  let a = strips[from_].xyz;
  let along = strips[from_ + ${FALL_LEAD}u].xyz - a;
  // (Its face is up, whichever way along the lip the strip was laid.)
  let turned = cross(along, strips[from_ + ${FALL_ROWS+2}u].xyz - a).y < 0.0;
  let q = i % 6u;
  let side = select(0u, 1u, (q == 2u || q == 3u || q == 5u) != turned);
  let p = strips[from_ + side * ${FALL_ROWS+2}u + i / 6u + select(0u, 1u, q == 1u || q >= 4u)].xyz;
  let v = S.view * vec4f(p, 1.0);
  return Corner(S.proj * v, -v.z, select(0.0, 1.0, length(along) > 0.05), p, 0.0, 0.0, vec3f(0.0), -1, vec4f(0.0)${sea?', 0.0':''});
}
// Where the mesh hangs in the air: it would lean a slope of water against the
// wall of a fall. And where dry rock stands between the water above and that
// below, neither corner knows of the other. (The front of a wave may be as
// steep as that. But all the way down it there is water.) up: across its face.
fn hangs(c: Corner, up: vec3f) -> bool {
  let flat = abs(up.y) / max(length(up), 1e-20);
  if (c.deep <= 0.00001 || (c.fall > 0.001 && flat < 0.8)) { return true; }
  if (c.quad <= 0.4 || flat >= 0.35) { return false; }
  if (c.layer < 0) { return true; }
  let down = normalize(up.xz) * c.quad;
  let span = pick_column(S.grids, c.layer).z;
  for (var k = -2; k <= 2; k++) {
    if (textureSampleLevel(surfaces, smp, fract((c.place.xz + 0.5 * f32(k) * down) / span), c.layer, 0.0).y < 0.02) { return true; }
  }
  return false;
}
// Where the water ends. The corners of the mesh know that only as well as what they read: from ten
// metres off on that are cells half a metre wide and more, and with each that fell dry or got wet
// the edge leapt by as much. It flickered all along a beach and around every pool. So the mesh
// only covers the place, and a pixel asks the finest cells how the water stands at the ground
// that it sees there.
//
// How far the water stands over a place, metres (below nothing: by so much it does not reach it),
// and how sure that is. Only cells count whose own column the place lies in, or nearly: at the
// foot of a rock not those on top of it, and up there not those at its foot. A dry one
// only says that there is none; its ground may well lie higher than the water beside it.
// (Mixed out of the nine cells around with a bell. Out of four, as the card mixes, a front that
// is steep and runs across the cells had a corner for each of them, two centimetres high.)
fn edge_over(p: vec3f, c: i32) -> vec2f {
  let size = i32(textureDimensions(surfaces).x);
  let span = pick_column(S.grids, c).z;
  let cell = span / f32(size);
  // Most places lie between four cells that all hold water, or none of which holds any or lies beside
  // one that does. There one look is enough.
  let uv = fract(p.xz / span);
  let deep = textureGather(1, surfaces, smp, uv, c);
  if (all(deep > vec4f(0.02)) || all(deep == vec4f(0.0))) {
    let s = textureSampleLevel(surfaces, smp, uv, c, 0.0).xy;
    let over = s.x + S.datum - p.y;
    // (However far the ground that one sees lies off that of the cells: dry is dry.)
    if (s.y <= 0.0) { return vec2f(min(over, 0.0) - 0.25 * cell, 1.0); }
    return vec2f(over, 1.0 - smoothstep(0.6 * cell, 1.2 * cell, max(over - s.y, -over)));
  }
  let q = p.xz / cell;
  let i = vec2i(floor(q));
  let f = q - floor(q) - 0.5;
  // (How much a row or a column counts: the one before, that of the place, and the next.)
  let before = 0.5 * (0.5 - f) * (0.5 - f);
  let after = 0.5 * (0.5 + f) * (0.5 + f);
  let in_it = 0.75 - f * f;
  var sum = vec3f(0.0);
  for (var k = 0; k < 9; k++) {
    let o = vec2i(k % 3, k / 3) - 1;
    let s = textureLoad(surfaces, (((i + o) % size) + size) % size, c, 0).xy;
    let share = select(select(in_it.x, after.x, o.x > 0), before.x, o.x < 0) * select(select(in_it.y, after.y, o.y > 0), before.y, o.y < 0);
    let over = s.x + S.datum - p.y;
    let like = share * (1.0 - smoothstep(0.6 * cell, 1.2 * cell, max(over - s.y, -over)));
    let much = like + 0.001 * share;
    sum += vec3f(much * mix(min(over, 0.0) - 0.25 * cell, over, smoothstep(0.0, 0.001, s.y)), much, like);
  }
  return vec2f(sum.x / max(sum.y, 1e-9), sum.z);
}
// The same with the waves on it that only the mesh has, and where one square goes over into the next.
fn edge_known(p: vec3f, c: Corner) -> vec2f {
  let wider = water_wider(p.xz, c.layer, S.grids);
  var over = 0.0;
  var sure = 0.0;
  var all = 0.0;
  for (var k = 0; k < 2; k++) {
    let share = select(1.0 - wider, wider, k == 1);
    if (share <= 0.0 || c.layer + k >= EDGE_LIVE) { continue; }
    let one = edge_over(p - vec3f(0.0, c.rise.w, 0.0), c.layer + k);
    over += share * one.x;
    sure += share * one.y;
    all += share;
  }
  return vec2f(over / max(all, 1e-6), sure);
}
// How far away the water is that a pixel sees, along the view, or -1: there is none.
// up: across the face of the mesh there.
fn edge_met(c: Corner, up: vec3f) -> f32 {
  let way = way_to(vec2i(c.at.xy));
  // (From below it lies as the mesh has it.)
  if (S.copied == 0u || c.layer < 0 || c.layer >= EDGE_LIVE || dot(up, way) * sign(up.y) >= 0.0) { return c.away; }
  let behind = S.proj[3].z / (S.proj[2].z + textureLoad(depths, vec2i(c.at.xy), 0));
  let ground = S.eye.xyz + behind * way;
  // How far the mesh stands over the ground, and what of that is water. Where no cell
  // lies as high as the ground there (the side of a stone, somebody's leg) the mesh has to know.
  let over = c.place.y - dot(up.xz, ground.xz - c.place.xz) / up.y - ground.y;
  var water = over - c.rise.z;
  let sees = edge_sees(c.place, c.quad);
  // (Where that is deeper than the mesh can be wrong it is water all the same. But beside corners
  // that know of no more than a film it may hang half a metre over the ground, on a steep bank.)
  let thin = mix(4.0, clamp(0.6 * c.quad, 0.1, 0.3), smoothstep(0.0, 0.1, c.deep));
  if (water < thin && sees > 0.0) {
    let known = edge_known(ground, c);
    water = mix(water, known.x, sees * smoothstep(0.0, 0.25, known.y) * (1.0 - smoothstep(0.5 * thin, thin, water)));
    if (water <= 0.0) {
      // The ground is dry. What runs up the beach may stand before it all the same.
      // (A look for every half of a cell on the way there. Where that way begins the mesh lies
      // over the water, so a shorter one needs none; near the eye most of them are.)
      let cells = distance(c.place.xz, ground.xz) * f32(textureDimensions(surfaces).x) / pick_column(S.grids, c.layer).z;
      let looks = min(ceil(2.0 * cells), 5.0);
      var last = -0.001;
      for (var k = 1.0; k < looks; k += 1.0) {
        let there = edge_known(mix(c.place, ground, k / looks), c);
        let now = select(-0.1, there.x, there.y > 0.25);
        if (now > 0.0) { return mix(c.away, behind, max(k - now / (now - last), 0.0) / looks); }
        last = now;
      }
      return -1.0;
    }
  }
  if (water <= 0.0) { return -1.0; }
  return mix(c.away, behind, clamp(1.0 - water / over, 0.0, 1.0));
}
@fragment
fn far_off(c: Corner) -> ${sea?'Off':'@location(0) f32'} {
  let up = cross(dpdx(c.place), dpdy(c.place));
  if (hangs(c, up)) { discard; }
  let away = edge_met(c, up);
  if (away < 0.0) { discard; }
  return off_at(c, away);
}

// The same, and in whipped water the first lump that the pixel meets.
@fragment
fn far_heaps(c: Corner) -> ${sea?'Off':'@location(0) f32'} {
  let up = cross(dpdx(c.place), dpdy(c.place));
  if (hangs(c, up)) { discard; }
  if (c.whip.z < 0.003 || c.layer < 0) {
    let level_away = edge_met(c, up);
    if (level_away < 0.0) { discard; }
    return off_at(c, level_away);
  }
  let ray = c.place - S.eye.xyz;
  let whole = length(ray);
  let dir = ray / whole;
  let texel = whole / S.eye.w;
  // (Nothing here may go by the triangle that the pixel lies in: the edges of
  // the mesh would show as scratches.)
  let span = pick_column(S.grids, c.layer).z;
  let here = textureSampleLevel(surfaces, smp, fract(c.place.xz / span), c.layer, 0.0);
  let lean = clamp(here.zw, vec2f(-2.0), vec2f(2.0));
  let sink = max(-dot(dir, normalize(vec3f(-lean.x - c.rise.x, 1.0, -lean.y - c.rise.y))), 0.05);
  // (Down they go but half as far as up: see churn_lumps.)
  let reach = min((1.5 * HEAPS_TOP * c.whip.z + c.rise.z) / sink, 1.5);
  let end = c.place.xz + dir.xz * reach;
  let last_tall = S.heaps * smoothstep(HEAPS_FAR, 0.5 * HEAPS_FAR, whole) * whipped_at(end, f32(c.layer) + 1.0, textureSampleLevel(surfaces, smp, fract(end / span), c.layer, 0.0).y).z;
  let steps = i32(clamp(ceil(reach / max(0.06, 1.5 * texel)), 3.0, 16.0));
  // Step by step until the ray is under them, then once more between the last
  // two places, as straight lines go.
  var last = 0.0;
  var above = 0.0;
  var next = -1.0;
  var under = 0.0;
  var met = -1.0;
  var lump = 0.0;    // how high the one stands that the ray meets
  for (var k = 0; k <= steps + 1; k++) {
    let guess = mix(last, next, above / max(above - under, 1e-6));
    if (next < 0.0 && k > steps) { break; }
    let at = select(reach * f32(k) / f32(steps), guess, next >= 0.0);
    let q = c.place + dir * at;
    let o = q.xz - c.place.xz;
    // (Beside dry ground the level next to it is none: there it goes on as it lies.)
    let there = textureSampleLevel(surfaces, smp, fract(q.xz / span), c.layer, 0.0).xy;
    // (The waves on it go on as they lean there, but no farther than waves do.)
    let level = dot(c.rise.xy, o) / (1.0 + at / 0.7) + select(dot(lean, o), there.x - here.x, min(there.y, here.y) > 0.03);
    let tall = mix(c.whip.z, last_tall, clamp(at / reach, 0.0, 1.0));
    let run = water_came(states, smp, q.xz, pick_column(S.grids, c.layer), c.layer, S.clock.w);
    lump = tall * churn_lumps(pictures, smp, q.xz, run, texel, S.clock.w).x;
    let left = q.y - (c.place.y - c.rise.z - HEAPS_TOP * c.whip.z + level + lump);
    if (next >= 0.0) {
      met = select(mix(at, next, left / max(left - under, 1e-6)), mix(last, at, above / max(above - left, 1e-6)), left <= 0.0);
      break;
    }
    if (left <= 0.0) {
      if (k == 0) { met = 0.0; break; }
      next = at;
      under = left;
    } else {
      last = at;
      above = left;
    }
  }
  // (Past them all, over a crest, or between them: see corner_level.)
  if (met < 0.0) { discard; }
  let away = c.away * (whole + met) / whole;
  if (S.copied != 0u) {
    let behind = S.proj[3].z / (S.proj[2].z + textureLoad(depths, vec2i(c.at.xy), 0));
    if (away > behind) { discard; }
    // (None stands on dry ground: where the pixel sees that, there has to be water under the lump.)
    let hit = c.place + dir * met;
    let ground = c.place + ray * (behind / c.away - 1.0);
    if (c.layer < EDGE_LIVE && hit.y - ground.y < 0.4) {
      let known = edge_known(ground, c);
      if (known.y > 0.1 && known.x <= 0.0) {
        let there = edge_known(hit - vec3f(0.0, lump, 0.0), c);
        if (there.y < 0.1 || there.x < -0.015) { discard; }
      }
    }
  }
  return off_at(c, away);
}

// How the lumps lean at p (after water_read or water_read_state), on top of
// the slope of the water. texel: metres that a pixel covers.
fn lumps_lean(p: vec2f, away: f32, texel: f32, depth: f32) -> vec2f {
  if (S.heaps <= 0.0 || away > HEAPS_FAR) { return vec2f(0.0); }
  let tall = S.heaps * smoothstep(HEAPS_FAR, 0.5 * HEAPS_FAR, away) * whipped(wr_flow.z, wr_foam.xw, depth);
  if (tall < 0.003) { return vec2f(0.0); }
  return clamp(tall / churn_HIGH * churn_lumps(pictures, smp, p, wr_came, texel, S.clock.w).yz, vec2f(-2.5), vec2f(2.5));
}

// One call looks at 16 x 16 pixels.
@compute @workgroup_size(8, 8)
fn sort(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(aways));
  let at = vec2i(id.xy) * 16;
  if (any(at >= size)) { return; }
  var some = false;
  for (var k = 0; k < 4; k++) {
    let o = at + 8 * vec2i(k & 1, k >> 1);
    if (any(o >= size)) { continue; }
    var found = false;
    var top = NOTHING;
${sea?`    var first = 1e9;
    var last = 0.0;
`:''}    for (var n = 0; n < 64; n++) {
      let i = min(o + vec2i(n & 7, n >> 3), size - 1);
      let away = textureLoad(aways, i, 0).x;
      // (What reaches the upper edge goes on above it, the bed under the water as well: mirror.js.)
      if ((away <= 0.0 || i.y == 0) && top == NOTHING && textureLoad(depths, i, 0) < 1.0) { top = u32(i.y); }
      if (away <= 0.0) { continue; }
      found = true;
${sea?`      // (A wave that turns over is in no list but the last.)
      if (textureLoad(rolled, i, 0).x > 63u) { first = 0.0; last = 1e9; continue; }
      first = min(first, away);
      last = max(last, away);
`:''}    }
    if (top != NOTHING) {
      for (var c = o.x * ${COLUMNS} / size.x; c <= min(o.x + 7, size.x - 1) * ${COLUMNS} / size.x; c++) {
        atomicMin(&args.tops[c], top);
        if (top == 0u) { atomicOr(&args.above[c / 32], 1u << u32(c % 32)); }
      }
    }
    if (!found) { continue; }
    some = true;
    let i = atomicAdd(&args.many[0].count, 1u);
    atomicMax(&args.many[0].y, i / ROW + 1u);
    lists[i] = u32(o.x / 8) | (u32(o.y / 8) << 16u);
${sea?`    // (How much farther a pixel is than along the middle of the view: most at a corner.)
    let long = max(max(length(way_to(o)), length(way_to(o + 7))), max(length(way_to(o + vec2i(7, 0))), length(way_to(o + vec2i(0, 7)))));
    var where_ = 2u;
    if (last * long < FAR_FROM && S.grids[1].w > 1.5) { where_ = 0u; } else if (first > max(FAR_FROM, HEAPS_FAR)) { where_ = 1u; }
    let j = atomicAdd(&args.many[2u + where_].count, 1u);
    atomicMax(&args.many[2u + where_].y, j / ROW + 1u);
    lists[(3u + where_) * S.most + j] = lists[i];
`:''}  }
  if (some) {
    let i = atomicAdd(&args.many[1].count, 1u);
    atomicMax(&args.many[1].y, i / ROW + 1u);
    lists[2u * S.most + i] = id.x | (id.y << 16u);
  }
}

// ------------------------------------------------- what the water does there
// How steep the ground is that the water lies on, and which way it goes up.
fn floor_lean(p: vec2f) -> vec2f {
  if (wr_layer < 0) { return vec2f(0.0); }
  let g = S.grids[wr_layer];
  let cell = g.z / f32(textureDimensions(surfaces).x);
  var rises = vec2f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = select(vec2f(1.0, 0.0), vec2f(0.0, 1.0), k > 1) * select(1.0, -1.0, (k & 1) == 1);
    let s = textureSampleLevel(surfaces, smp, fract((p + cell * o) / g.z), wr_layer, 0.0);
    rises += o * (s.x - max(s.y, 0.0));
  }
  return rises / (2.0 * cell);
}
fn floor_slope(p: vec2f) -> f32 { return length(floor_lean(p)); }
// How far what laps at the shore of a lake has carried the water here up it, from where it lies at rest.
fn lapped_by(p: vec2f) -> vec2f {
  let up = floor_lean(p);
  return up * water_laps(p, S.lap) / (dot(up, up) + 0.01);
}
// What lies on the ground, pebbles or the pits of a rock, no depth tells of.
// It is seen in the picture of it, where gaps are dark and tops are light.
// Gives how far such a top stands above what is around it. pixel: metres that
// a pixel covers; from farther off than its picture shows them there are none.
fn tops(at: vec2i, pixel: f32) -> f32 {
  let near = smoothstep(0.02, 0.011, pixel);
  if (near <= 0.0) { return 0.0; }
  let uv = (vec2f(at) + 0.5) / vec2f(textureDimensions(depths));
  let level = log2(clamp(0.009 / pixel, 1.0, 20.0));
  let bright = vec3f(0.3, 0.6, 0.1);
  let around = dot(textureSampleLevel(colours, smp, uv, level + 3.0).rgb, bright) + 1e-6;
  return near * clamp(${TOPS} * log(0.05 + 0.95 * dot(textureSampleLevel(colours, smp, uv, level).rgb, bright) / around), 0.0, 0.012);
}
${sea?`// Metres of water at rest at a place that need not be in any square, and
// whether it is the sea's. (The first two squares are live ones.)
fn at_rest(p: vec2f) -> vec2f {
  let c = max(water_layer(p, S.grids), 2);
  let g = pick_column(S.grids, c);
  if (any(p < g.xy) || any(p > g.xy + g.z) || g.w <= 0.0) { return vec2f(S.beyond.y, 1.0); }
  let uv = fract(p / g.z);
  return vec2f(textureSampleLevel(surfaces, smp, uv, c, 1.0).y, textureSampleLevel(states, smp, uv, c + water_FLOW, 0.0).z);
}
`:''}// Whether the surf so many metres away is that of the live water, or as it looks from afar.
const FAR_FROM: f32 = 42.0;
fn far_apart(away: f32) -> f32 { return smoothstep(FAR_FROM, 80.0, away); }
// Of two kinds of foam in one pixel (x: how thick, y: bubbles in the water, z: how
// churned, w: how much of it they cover): what they are together. both: whether they
// are two parts of one, so that their bubbles add up. (Foam half as thick covers about
// half as much of the water that it is on.)
fn foams(a: vec4f, b: vec4f, both: bool) -> vec4f {
  let one = a.w * min(0.8 * a.x, 1.0);
  let two = b.w * min(0.8 * b.x, 1.0);
  let sum = one + two;
  // (Where neither covers anything the bubbles under both are still there.)
  if (sum < 1e-4) { let more = select(b, a, a.x >= b.x); return vec4f(more.x, select(max(a.y, b.y), a.y + b.y, both), more.z, more.w); }
  let x = (one * a.x + two * b.x) / sum;
  let covers = sum - one * two;
  return vec4f(x, select(max(a.y, b.y), a.y + b.y, both), (one * a.z + two * b.z) / sum, min(covers / min(0.8 * x, 1.0), 1.0));
}
// How thick the foam is that a part of it makes: so thick that this and what the rest of it makes,
// one laid over the other, hide as much of the water as all of it did. (Foam so thick hides
// a / (1 + a) of it, a = 7.6 x^2.1: that is \`foam_profile\` within two in a hundred.)
fn thinned(x: f32, part: f32) -> f32 {
  return pow(max(pow(1.0 + 7.6 * pow(max(x, 1e-3), 2.1), part) - 1.0, 0.0) / 7.6, 0.476);
}
// Bubbles rise in billows that go with the water. The squares of the live water know only
// how many there are in half a metre of it: between a lot of them and none lie heads and
// threads of them, down to a hand's width. (Light wanders some centimetres through them:
// nothing finer shows.) They have the shape of those that stand out of whipped water, the
// picture of churn-wgsl.js, half as large again. fine: metres that a pixel covers. soft: over so
// many metres they go over into the water between them.
fn billows(p: vec2f, air: f32, fine: f32, soft: f32) -> f32 {
  let some = smoothstep(0.02, 0.12, air) * (1.0 - smoothstep(1.0, 1.6, air)) * exp(-14.0 * fine * fine);
  if (some <= 0.0 || wr_layer < 0 || wr_sea >= 1.0) { return air; }
  let large = 1.5 * churn_TILE;
  let g = max(fine, soft) / large;
  let own = select(0.0, 4.0 * smoothstep(0.02, 0.08, fine) * ww_patch(p / 9.0), fine > 0.02);
  // (Each turn of a label shows another part of the picture, or the same clouds would come back.)
  let a = churn_copy(0, p, wr_drift.xy, S.clock.w, churn_LONG);
  let b = churn_copy(1, p, wr_drift.zw, S.clock.w, churn_LONG);
  let one = churn_read(pictures, smp, a.xy / large, vec2f(g, 0.0), vec2f(0.0, g), own).x;
  let two = churn_read(pictures, smp, b.xy / large, vec2f(g, 0.0), vec2f(0.0, g), own).x;
  let n = (one * a.z + two * b.z) / sqrt(a.z * a.z + b.z * b.z);
  return air * mix(1.0, exp(1.1 * n - 0.4), some);
}
// Where fast water is full of bubbles it is torn at its skin as well: how far (x), and how much
// air is in it there (y). In patches that end by and by. (When this asked for the billows
// themselves white stood there cut out along the outline of one of them; and where a burst draws
// their pattern out that is a straight line. This goes over within twelve centimetres instead of
// two or three, and makes as much white.) runs: how fast it is. air: with what the billows made of it
// (billowed) of so many bubbles.
fn torn_at(p: vec2f, runs: f32, air: f32, bubbles: f32, billowed: f32, fine: f32) -> vec2f {
  let fast = smoothstep(0.7, 1.8, runs);
  if (fast <= 0.0 || air <= 0.02) { return vec2f(0.0); }
  let full = air * billows(p, bubbles, fine, 0.2) / max(billowed, 1e-4);
  return vec2f(fast * smoothstep(0.05, 0.95, full), full);
}
// Metres over the ground between two places on the water, each so far along the sight to it.
fn over_ground(one: f32, a: vec3f, two: f32, b: vec3f) -> f32 { return length(vec2f(two * b.x - one * a.x, two * b.z - one * a.z)); }
// And from where a pixel meets the water to where the one above it or below it does, whichever
// lies nearer. (Before its slope is read the water counts as level. To a wave that stands before
// the eye that does not apply: at the height of the eye level water is seen on edge, a pixel of
// it would reach right across the wave, and above that height the wave was read too coarsely:
// a level line went across it. Scene checker, 26 December. Down a fall both places are the same:
// a row there counts as wide as a column, look_at.)
fn rows_apart(at: vec2i, away: f32, dir: vec3f) -> f32 {
  var least = 1e9;
  for (var k = -1; k < 2; k += 2) {
    let to = at + vec2i(0, k);
    if (to.y < 0 || to.y >= i32(textureDimensions(aways).y)) { continue; }
    let there = textureLoad(aways, to, 0).x;
    if (there > 0.0) { least = min(least, over_ground(away, dir, there, way_to(to))); }
  }
  return least;
}
fn look_at(at: vec2i) -> bool {
  let away = textureLoad(aways, at, 0).x;
  if (away <= 0.0) { textureStore(lookOut, at, vec4u(0u)); return false; }
  let dir = way_to(at);
  var p = S.eye.xz + away * dir.xz;
  let run = max(length(dir.xz), 1e-5);
  let ahead = dir.xz / run;
  let level = away * run;
  let view = -dir.y / run;
  let eye = -normalize(dir);
  var foot = footprint(dir, S.right.xyz, S.down.xyz, away, vec2f(0.0));
${sea?`  // Of a wave that turns over: which water it is that one sees, and where that
  // would lie.
  let which = textureLoad(rolled, at, 0).x;
  let is_rolled = LOOKS == 2u && which > 63u;
  let under = select(f32(which) / 63.0, 0.0, is_rolled);
  var open_: Rolled;
  var roll: Roll;
  if (is_rolled) { open_ = roll_open(which, S.eye.xyz + away * dir); p = open_.from_; }
  // How hard it blows there, and what small waves that raises.
  let air = sea_blow(p);
  let small = raised_by(air);
`:''}  wr_pixel = min(length(foot.xy), length(foot.zw));
  let stands = min(length(foot.zw), max(length(foot.xy), rows_apart(at, away, dir)));
  var s = water_read(surfaces, states, smp, p, sqrt(length(foot.xy) * stands), S.grids, S.clock, S.beyond);
${sea?`  // (Under the foot of white water it lies as it does ahead of that.)
  s = vec4f(s.xy, s.zw * (1.0 - under));
  wr_foam *= vec4f(1.0 - 0.9 * under, 1.0 - 0.6 * under, 1.0, 1.0 - under);
`:''}  // The long waves of a sea where no square has them.
  var belongs = p;    // the place of the water that is here now, where they carry it to and fro
  var packs = 0.0;    // how tightly it is drawn together
  var surf = vec4f(0.0);
  var buried = 0.0;
  var kept = 1.0;     // how much of the foam of the live water shows
${sea?`  // And from some way off on also their surf where the live water has its own:
  // two kinds of it side by side would show where its square ends.
  var broken = wr_sea;
  let there = sea_place(p);
  let open = sea_open(there);
  let ride = sea_rides(p);
  let much = ride.z * open.y * W.rise * sea_middling(air).x;
  if (s.y > 0.0 && wr_sea < 1.0 && ride.z > 0.0) {
    belongs += ride.xy;
    packs = ride.w;
    if (much > 0.0) {
      let m = far_middle(belongs, foot.xy, foot.zw, false);
      belongs += much * m.on;
      packs += much * m.packs;
    }
  }
  let apart = far_apart(away * length(dir));
  var rest = vec2f(s.y, 1.0);
  if (LOOKS != 0u && wr_sea < 1.0 && apart > 0.0 && s.y > 0.0) {
    rest = at_rest(p);
    broken = mix(1.0, wr_sea, 1.0 - apart * rest.y);
    kept = (1.0 - broken) / (1.0 - wr_sea);
  }
  if (LOOKS != 0u && broken > 0.0 && s.y > 0.0) {
    // As long as the waves stand higher than a row of the picture the eye sees
    // their fronts, and a pixel covers less of those than of a level sea.
    let lie = faced(view, view);
    let stand = air.level.z * W.rise * smoothstep(0.7, 2.5, W.tall * air.level.x * W.rise * S.eye.w / away);
    let below_ = foot.zw * lie / (lie + stand);
    let none = far_deep(rest.x, air);
    far_share = broken;
    if (is_rolled || (wr_sea <= 0.0 && (none || far_known(p) >= 1.0))) {
      // (Its ribbon has the wave, or the live water. What foam older ones left lies on it.)
      if (!none) { surf = far_foam(far_book(p, rest.x, far_across(foot.xy, below_))); }
    } else {
      let sea = far_sea(p, away * dir.xz, foot.xy, below_, rest.x, air, there, open, ride);
      s += wr_sea * vec4f(0.0, max(sea.lift, -0.7 * s.y), sea.slope);
      buried = wr_sea * sea.hidden;
      if (wr_sea > 0.0) { belongs = p + sea.on; packs = sea.packs; }
      surf = sea.surf;
    }
    surf.y *= broken;
  }
`:''}  foot = footprint(dir, S.right.xyz, S.down.xyz, away, s.zw);
  var lump = vec2f(0.0);
  if (${sea?'LOOKS != 1u':'true'}) { lump = lumps_lean(p, away, away / S.eye.w, max(s.y, 0.0)); }
${sea?`  // (Before, behind and beside that wave its ribbon lies on the level of the
  // fields. There it has to look like the water next to it: by its share.)
  var own = 0.0;
  if (is_rolled) {
    roll = roll_face(open_, s.x - S.tide.x, s.zw, away / S.eye.w);
    own = smoothstep(0.0, 0.25, roll.share);
    lump *= mix(1.0, smoothstep(1.7, 2.3, roll.stage), own);
  }
`:''}  if (dot(lump, lump) > 0.0) { foot = footprint(dir, S.right.xyz, S.down.xyz, away, s.zw + lump); }
${sea?`  if (own > 0.0) { foot = mix(foot, roll_foot(roll, roll.n, dir, S.right.xyz, S.down.xyz, away), own); }
`:''}  let dx = foot.xy;
  let dy = foot.zw;
  let depth = max(s.y, 0.0);
  // How much water stands over what is really there, straight down.
  // (A river on a slope is a tilted plane: one can look along it from below.)
  var column = depth;
  var bare = false;
  var least = 0.0012;
  if (S.copied != 0u) {
    let behind = S.proj[3].z / (S.proj[2].z + textureLoad(depths, at, 0));
    column = max(behind - away, 0.0) * length(dir) * max(abs(eye.y), abs(eye.y - dot(s.zw, eye.xz)));
    bare = behind > 0.998 * S.far;
${sea?`    if (own > 0.0) {
      // (As if one looked straight down through as much of it: surface.js.)
      let into = refract(normalize(dir), roll.n, 1.0 / S.ior);
      column = mix(column, max(behind - away, 0.0) * length(dir) * max(-into.y, 0.25), own);
    }
`:''}    // The last of the water runs around the tops of the pebbles.
    if (column < 0.02) { column -= tops(at, away / S.eye.w); }
    // From far off the picture knows too little of depths: there it is as deep
    // as the fields have it, and ends where they do.
    let coarse = ${sea?'(1.0 - own) * ':''}smoothstep(0.05, 0.3, depth_step(away) / max(depth, 0.01));
    if (coarse > 0.0) {
      column = mix(column, depth, coarse);
      if (wr_layer >= 0) { least = mix(least, 0.02 * pick_column(S.grids, wr_layer).z / f32(textureDimensions(surfaces).x), coarse); }
    }
  }
  // Less than a millimetre is a wet place, not water (wet-ground.js).
  if (!(column > least)) { textureStore(lookOut, at, vec4u(0u)); return false; }

  // Small waves: what the wind raises (wind-waves.js), carried with the
  // water like the foam is, and what the water stirs up by itself. Near the
  // eye one map holds them (ripples.js), all but the longest and the finest.
  let speed = length(wr_flow.xy);
  let flat = faced(view + dot(s.zw, ahead), view);
  // Towards the horizon one row of pixels holds many waves. The mesh shows
  // one of them there, its front or its back as it comes, and the next row
  // another; what the eye sees is what all of them look like together.
  let row = level / (S.eye.w * max(flat, 0.002));
  let many = ${sea?'(1.0 - own) * ':''}smoothstep(2.0, 8.0, row);
  let wx = mix(dx, vec2f(-ahead.y, ahead.x) * level / S.eye.w, many);
  let wy = mix(dy, -ahead * max(row, length(dy)), many); // (down in the picture is nearer)
  var near = vec4f(0.0);
  var beyond = 1.0;
  if (${sea?'LOOKS != 1u && ':''}S.ripples.w > 0.0) {
    near = water_ripple(ripples, smp, p, dx, dy, S.ripples);
    beyond = 1.0 - water_near(p, S.ripples);
  }
  let blown = water_blown(${sea?'small':'S'}.blur, s.x, S.tide, S.inland);
  let gain = S.small * vec4f(1.0, beyond, beyond, 1.0)
    * water_waves_gain(max(depth, column), depth, water_runs(speed, depth, s.x, S.tide), wr_foam.w * kept, vec2f(0.0), S.shelter * water_gust(p, S.gust), ${sea?'small':'S'}.rough, blown);
  // A film that runs down a slope is all wrinkles, some centimetres long and
  // less. From near one sees each of them; from afar the sun in them is a
  // sheen, not a bar of light.
  let thin = min(depth, column);
  let plunge = ${sea?'(1.0 - own) * ':''}length(s.zw);
  let ruffled = 0.012 * smoothstep(0.12, 0.03, thin) * smoothstep(0.2, 0.9, plunge);
  ww_way = S.rows.xy;
  ww_under = near.yz;
${sea?`  ww_ride = vec4f(belongs - p, packs, ride.z);
  ww_open = vec2f(open.x, air.level.z * air.level.z * W.rise * W.rise);
`:''}  let raised = water_waves(waves, smp, belongs, wx, wy, gain, wr_drift, S.clock.x, S.tiles, ${sea?'small':'S'}.rough, ${sea?'small':'S'}.blur, ${sea?'small':'S'}.fine, S.creep, ruffled, ${sea?'W.winds.w > 0.0 || ':''}S.caps.x < 4.0);
  let silt = wr_foam.z;
  // Foam, air and turbulence with what the crests of the open water add, and
  // how much of a pixel far away is white at all.
  let bubbles = wr_foam.y;
  let covers = sqrt(length(foot.xy) * length(foot.zw));
  wr_foam.y = billows(p, bubbles, covers, 0.025);
  let billowed = wr_foam.y;
  let live = vec4f(select(wr_foam.x, thinned(wr_foam.x, kept), kept < 1.0), kept * wr_foam.y, wr_foam.w, 1.0);
  // (Where that of the live water goes over into what the far surf leaves they lie side
  // by side; and on both of them what the crests of the open water add.)
  if (kept < 1.0) { wr_foam = vec4f(0.0, 0.0, wr_foam.z, 0.0); }
  var caps = ${sea?'small':'S'}.caps;
  var rows = ${sea?'small':'S'}.rows;
  // (Where a lake gets too shallow for its waves they break, all of them. The sea has its surf for that.)
  if (blown[3].w < -0.1) { caps.x *= mix(0.25, 1.0, smoothstep(0.2, 1.2, -depth / blown[3].w)); }
${sea?`  // (On the open sea it is remembered where they broke: whitecaps-wgsl.js.)
  var floats = Floats(0.0, 0.0, 0.0, 0.0);
  if (open.x > 0.0) {
    caps.x = select(caps.x + open.x, 9.0, open.x > 0.99);
    rows.z *= 1.0 - open.x;
    if (W.foam.z > 0.0) {
      // (The first of the small waves carry it too, together on their crests and apart in between:
      // not quite as far as the water in such waves goes round. They are drawn sharper than such
      // waves are, and leaning over; what floats does not know of it, or it would hang down their
      // backs like curtains, and down their fronts like a comb.)
      let z = belongs - 0.3 * ww_first.yz;
      // (A pixel sees the less of them the more steeply they stand towards it, and the more where
      // the water is drawn together.)
      let drawn = packs + ww_packed;
      let print = footprint(dir, S.right.xyz, S.down.xyz, away, s.zw + ww_first.yz);
      var fx = wx + (1.0 - many) * (print.xy - dx);
      var fy = wy + (1.0 - many) * (print.zw - dy);
      fx += S.rows.xy * dot(S.rows.xy, fx) * clamp(drawn, -0.5, 1.5);
      fy += S.rows.xy * dot(S.rows.xy, fy) * clamp(drawn, -0.5, 1.5);
      let v = open.x * froth_at(z, fx, fy, air.wind);
      if (max(max(v.x, v.y), max(v.z, v.w)) > 0.002) { floats = floats_at(v, drawn, z, fx, fy, S.rows.xy); }
    }
  }
`:''}  var capped = water_caps(raised.x, belongs, wx, wy, caps, rows, vec4f(0.0));
  if (kept < 1.0) { capped = foams(capped, foams(live, surf, true), false); }
  else if (max(surf.x * surf.w, surf.y) > 0.0) { capped = foams(capped, surf, false); }
  // What runs up the shore of a lake is white where it is thin.
  if (S.lap.x > 0.012 && depth < 0.35 && away < 90.0) {
    let there = water_lapped(depth, speed, s.x, S.tide);
    let much = 0.55 * there * smoothstep(0.012, 0.08, S.lap.x) * smoothstep(4.0 * S.lap.x, 0.5 * S.lap.x, column);
    if (much > 0.0) {
      let white = much * water_lap_foam(p, p - there * lapped_by(p), S.lap);
      capped = vec4f(max(capped.x, white), capped.yz, max(capped.w, smoothstep(0.0, 0.1, white)));
    }
  }
${sea?`  if (own > 0.0) {
    // (The lace on its lip lies thinly on it, and is no roller. And far off the foam
    // behind its top is the same as that of the sea beside it.)
    let laid = roll_white(roll) * (1.0 - roll_left(roll, apart));
    capped = vec4f(max(capped.x, laid.x), max(capped.y, 0.5 * laid.x), mix(capped.z, max(laid.y, capped.z * roll.sinks), own), max(capped.w, smoothstep(0.02, 0.1, laid.x)));
  }
`:''}  var ripple = raised.xyz + vec3f(near.yz + lump, near.w + buried);
  if (S.rain > 0.0) { ripple += water_rain(p, S.clock.w, S.rain, max(length(dx), length(dy))); }
  var washed = 0.0;
  if (S.washes > 0.0 && depth > 0.02) {
    let w = rotor_wash(p - S.wash.xy, p, S.clock.w, S.wash.z, S.wash.w, S.washes, S.washGo.xy, S.washGo.zw, min(length(dx), length(dy)), false);
    ripple += vec3f(w.slope, w.rough);
    washed = w.white;
  }

  // A slope that leans away from the eye further than the eye looks down is
  // the back of a wave, hidden behind its crest on a real surface.
  let steep = s.zw + ripple.xy;
  let lean = dot(ripple.xy, ahead);
  // (Of what the map near the eye and the lumps make of it only that much is known.)
  let others = near.yz + lump;
  let shown = faced_by(lean, flat, sqrt(0.5 * ww_spread + 0.35 * dot(others, others)));
  // And of the waves too small to see one by one the eye sees mostly the
  // sides that face it, the more the flatter it looks: far water mirrors not
  // the pale sky over the horizon but what stands well above it.
  // (Normal slopes of variance s, seen from tan(elevation) m: the mean is
  // s F(m) / (m F(m) + sqrt(s) f(m)), which this follows within a few percent.)
  let unseen = 0.5 * ripple.z;
  let tilt = unseen / sqrt(flat * flat + 0.64 * unseen + 1e-8);
  let leant = steep + ahead * (shown - lean + tilt);
  let seen = view + dot(leant, ahead);

  var l: Look;
  l.slope = leant + ahead * (faced(seen, view) - seen);
  l.level = s.zw;
  l.depth = min(max(depth, 0.012), column);
  // What runs down a wall or the side of a stone clings to it. The levels of
  // the fields span from its top to its foot like a sheet of glass: none of
  // that shows. (Where the ground under it is as steep; the front of a wave
  // stands on flat ground.)
  var skin = smoothstep(0.06, 0.015, thin) * smoothstep(0.5, 1.1, plunge);
  if (plunge > 1.2) { skin = max(skin, smoothstep(1.2, 1.7, plunge) * smoothstep(0.8, 1.3, floor_slope(p))); }
  l.cling = 1.0 - skin;
  l.unseen = ripple.z;
  l.air = capped.y${sea?` * smoothstep(-0.1, 0.9, capped.x)`:''};
  ${sea?`// (What is left of the bubbles when their foam has gone is few and deep down.)`:''}
  // The wilder the water, the more of its mud is held up, and the coarser.
  l.silt = select(silt * (1.0 + 1.4 * capped.z), min(silt, 1.0), silt > 0.0);
  // (Not where waves sweep it to and fro.)
  let torn = torn_at(p, water_runs(speed, depth, s.x, S.tide), l.air, bubbles, billowed, covers);
  l.supply = max(capped.x, torn.x * min(1.1 * torn.y, 1.2));
  l.share = capped.w;
  l.wild = max(capped.z, 0.7 * torn.x);
  l.rolled = false;
  l.floats = false;
  if (washed > 0.004) {
    let more = min(2.0 * washed, 1.6);
    l.share = max(l.share, smoothstep(0.004, 0.10, washed));
    l.supply = max(l.supply, more);
    l.wild = max(l.wild, 0.75 * smoothstep(0.35, 0.85, washed));
    l.air = max(l.air, 0.35 * washed);
  }
${sea?`  // What floats on the open sea, and what a boat has left there beside it: whichever is more.
  let other = capped.w * smoothstep(0.02, 0.4, capped.x);
  if (own <= 0.0 && floats.share > other) {
    l.floats = true;
    l.supply = floats.thick;
    l.share = min(S.foamGain, 1.0) * (1.0 - (1.0 - floats.share) * (1.0 - other));
    l.wild = floats.wild;
  }
  // (A gale stirs a haze of fine bubbles into the water, wherever nothing breaks as well.)
  let haze = 0.026 * open.x * smoothstep(8.0, 24.0, air.wind);
  l.air = sqrt(l.air * l.air + floats.air * floats.air + haze * haze);
`:''}${sea?`  if (own > 0.0) {
    var n = roll_up(roll, ripple.xy);
    // (What the eye sees of it faces it.)
    n = normalize(n + eye * max(0.03 - dot(n, eye), 0.0));
    n = normalize(mix(look_up(false, l.slope), n, own));
    l.rolled = true;
    l.slope = oct_pack(n);
    // From there down to the bed, or through its lip and out again.
    l.cling = roll.share * smoothstep(3.0, 1.5, 10.0 * roll.thick / roll.high);
    let sink = max(-refract(normalize(dir), n, 1.0 / S.ior).y, 0.25);
    let under = min(max(S.eye.y + away * dir.y - S.datum - s.x + s.y, 0.012), column);
    l.depth = mix(l.depth, mix(under, min(under, roll.thick * sink), l.cling), own);
    // (Of the sky that a plain slope like that would see.)
    l.level = vec2f(roll.deep, mix(1.0, clamp(roll.sky / max(0.5 + 0.5 * roll.n.y, 0.08), 0.0, 1.0), roll.share));
    l.before = open_.c.before;
  }
`:''}  l.restless = max(smoothstep(0.0002, 0.012, near.w + dot(near.yz, near.yz) + ripple.z + dot(ripple.xy, ripple.xy)), 0.6 * smoothstep(0.05, 0.8, speed));
  l.bare = bare;
  l.foam = select(l.supply * S.foamGain > 0.02 && l.share > 0.002, l.share > 0.002, l.floats);
  if (washed > 0.03 && l.floats) { l.floats = false; l.foam = true; }
  textureStore(lookOut, at, pack_look(l));
  return l.foam;
}
var<workgroup> foamy: atomic<u32>;
@compute @workgroup_size(8, 8)
fn look(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) k: u32) {
  let n = group.y * ROW + group.x;
  let there = n < counted.many[${sea?'2u + LOOKS':'0'}].count;
  var square = 0u;
  if (there) {
    square = lists[${sea?'(3u + LOOKS) * S.most + n':'n'}];
    if (look_at(unlist(square) * 8 + vec2i(l.xy))) { atomicStore(&foamy, 1u); }
  }
  workgroupBarrier();
  if (k == 0u && atomicLoad(&foamy) != 0u) {
    let i = atomicAdd(&foamArgs.count, 1u);
    atomicMax(&foamArgs.y, i / ROW + 1u);
    lists[S.most + i] = square;
  }
}

// ----------------------------------------------------------------- its foam
${sea?`// How what floats rises and falls at a pixel, from how thick it lies in those around it: a
// slope. foot: what a pixel covers.
fn heaped(at: vec2i, foot: vec4f, wild: f32) -> vec2f {
  // (Two fingers apart at least: what is told of it is told in steps.)
  let far = clamp(vec2i(0.02 / vec2f(length(foot.xy), length(foot.zw)) + 0.5), vec2i(1), vec2i(6));
  let last = vec2i(textureDimensions(looks)) - 1;
  var d = vec2f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = select(vec2i(far.x, 0), vec2i(0, far.y), k > 1) * select(1, -1, (k & 1) == 1);
    let t = textureLoad(looks, clamp(at + o, vec2i(0), last), 0);
    if (t.w == 0u || (t.z & (1u << 29u)) == 0u) { continue; }
    let high = open_root((t.w >> 1u) & 255u, 2.0, 255.0) * open_root((t.w >> 9u) & 127u, 1.0, 127.0) * select(1.0, -1.0, (k & 1) == 1);
    d += select(vec2f(high, 0.0), vec2f(0.0, high), k > 1);
  }
  d *= mix(0.014, 0.12, wild) / (2.0 * vec2f(far));
  let area = foot.x * foot.w - foot.y * foot.z;
  let slope = vec2f(d.x * foot.w - d.y * foot.y, d.y * foot.x - d.x * foot.z) / select(-max(-area, 1e-8), max(area, 1e-8), area >= 0.0);
  return slope / sqrt(1.0 + dot(slope, slope));
}
// The white of what floats on the open sea.
fn floating(at: vec2i, q: Look, dir: vec3f, away: f32) -> White {
  let slope = heaped(at, footprint(dir, S.right.xyz, S.down.xyz, away, q.level), q.wild);
  return White(q.slope - (q.slope - q.level) * 0.7 * q.wild + slope, smoothstep(0.0012, 0.012, q.depth) * q.share, mix(0.62 + 0.16 * q.supply, 0.5 + 0.24 * q.supply, q.wild), 0.0, 1.0, 1.0, 0.0);
}
`:''}// The white in one pixel. dir: the way from the eye through it, away: how far
// the water is on that. which: what \`rolls\` left there (barrels-wgsl.js).
${rotorWashWgsl}
fn white_of(q: Look, dir: vec3f, away: f32, which: u32) -> White {
  var p = S.eye.xz + away * dir.xz;
  var foot = footprint(dir, S.right.xyz, S.down.xyz, away, select(q.level, vec2f(0.0), q.rolled));
  let up = look_up(q.rolled, q.slope);
${sea?`  var roll: Roll;
  var heaps: Heaps;
  // (White water has no small waves. Those that are read for it are of the place that
  // its water came from, drawn out all down its front.)
  var smooth_ = up;
  var stays = 1.0;
  var flies = 0.0;
  var dropped = 0.0;
  if (q.rolled) {
    let open_ = roll_open(which, S.eye.xyz + away * dir);
    stays = 1.0 - open_.own;
    roll = roll_face(open_, 0.0, vec2f(0.0), away / S.eye.w);
    smooth_ = normalize(roll.n - normalize(dir) * max(0.03 + dot(roll.n, normalize(dir)), 0.0));
    p = open_.from_;
    foot = mix(foot, roll_foot(roll, roll.n, dir, S.right.xyz, S.down.xyz, away), smoothstep(0.0, 0.25, roll.share));
    // (A gap in the white at the edge of its lip would be a dark hole.)
    wc_shut = open_.own * smoothstep(38.0, 46.0, open_.point);
    if (roll.white > 0.02) {
      heaps = roll_heaps(open_, roll, smooth_, dir, S.right.xyz, S.down.xyz, away, S.sun.xyz);
      wc_place = vec4f(heaps.at, 0.0, heaps.run);
      wc_steps = vec4f(heaps.right, heaps.down);
      wc_sun = vec4f(heaps.sun, smoothstep(0.02, 0.35, roll.white) * (1.0 - roll_left(roll, far_apart(away * length(dir)))));
    }
    flies = open_.own * (1.0 - min(wc_sun.w, 1.0)) * smoothstep(-0.9, 0.2, roll.stage);
  }
`:''}  wr_pixel = min(length(foot.xy), length(foot.zw));
  water_read_state(states, smp, p, S.grids, S.clock);
${sea?`  // (The place it is read at is where the water of a lip came from: there it is,
  // however fast that flies.)
  if (q.rolled) { wr_flow = vec4f(wr_flow.xy * stays, wr_flow.zw); wr_came *= stays; }
`:''}  let lump = lumps_lean(p, away, away / S.eye.w, q.depth);
  if (dot(lump, lump) > 0.0 && wr_layer >= 0 && !q.rolled) {
    // Whipped water is as grainy on the sides of its lumps as on top. Laid on
    // from above the pattern would run down them in streaks, so where a side
    // faces the eye it climbs with it.
    let slope = q.level + lump;
    let level = S.datum + textureSampleLevel(surfaces, smp, fract(p / pick_column(S.grids, wr_layer).z), wr_layer, 3.0).x;
    let climb = 0.65 * dir.xz / dot(dir, dir) * length(dir.xz);
    wl_climb = climb * clamp(S.eye.y + away * dir.y - level, -1.0, 1.0);
    let steps = footprint(dir, S.right.xyz, S.down.xyz, away, slope);
    wl_steps = steps + vec4f(climb * dot(slope, steps.xy), climb * dot(slope, steps.zw)) - foot;
  }
  // (What runs up the shore of a lake takes along what floats on it.)
  if (S.lap.x > 0.012 && q.depth < 0.35 && q.supply > 0.0 && away < 90.0) {
    let goes = water_lapped(q.depth, length(wr_flow.xy), S.eye.y + away * dir.y - S.datum, S.tide) * lapped_by(p);
    wr_drift += goes.xyxy;
    wr_came += goes.xyxy;
  }
  wr_surface = vec4f(0.0, q.depth, select(q.level, vec2f(0.0), q.rolled));
  // (Waves sweep their foam to and fro and it lies flat. A current piles it up. What runs up a
  // beach is the waves' too, however fast and shallow: taken for a current its foam had the dark
  // hollows of rapids. stream: 1 a current, 0 the sea as far up as its waves get.)
  let stream = water_runs(1.0, 1.5, S.eye.y + away * dir.y - S.datum, S.tide);
  wc_heaped = 0.25 + 0.75 * smoothstep(0.3, 1.2, stream * length(wr_flow.xy));
  wr_foam.x = q.supply;
  wr_foam.w = q.wild;
${sea?`  wl_streaks = smoothstep(0.5, 0.2, q.depth) * f32(!q.rolled);
  // (What is thrown has its own air in it, not that of the water below it.)
  if (q.rolled) { wr_foam.y = max(wr_foam.y, q.air); }
`:''}  var grain = S.grain;
  if (S.madeA.w >= 0.0) { grain = look_part(made, smp, p, S.grids, 2, S.madeB).w / max(look_part(made, smp, p, S.grids, 0, S.madeA).w, 1e-5); }
  let f = water_foam(pictures, response, smp, 0.0, p, foot.xy, foot.zw, up, S.sun.xyz, -normalize(dir), S.clock, S.foamGain, grain);
  // (The ground a pixel at a time decides where the water ends, and what
  // floats on it fades out there.)
  let cover = smoothstep(0.0012, 0.012, q.depth) * q.share;
  // (Water that is beaten to foam has no small waves under it.)
  let beaten = (q.slope - q.level) * 0.7 * smoothstep(0.2, 0.6, q.wild);
  var faces = q.slope - beaten + wl_slope.xy;
  var light = wl_more.xy;
  var covers = f.x;
  var white = f.y;
  var glint = f.z;
  var rests = 0.0;
  ${sea?`if (q.rolled) {
    if (away * length(dir) > ${WHITE_FAR-1}.0) { glint = 0.0; }
    // (Behind its crest it is any water with foam on it, and lit as that: one would see a
    // border where the wave ends.)
    rests = mix(1.0 - smoothstep(-0.45, 0.05, roll.x), heaps.behind, smoothstep(0.02, 0.35, roll.white));
    if (away * length(dir) > ${WHITE_FAR}.0) { rests = max(rests, roll_left(roll, far_apart(away * length(dir))) / max(cover, 1e-3)); }
    var faced = up - roll.side * dot(wl_slope.xy, roll.side.xz) - roll.over * dot(wl_slope.xy, roll.way) / roll.long;
    var sees = dot(normalize(faced), S.sun.xyz);
    let fine = away * length(dir) / S.eye.w;
    var grain = 0.0;
    var sunny = 0.4 * flies;
    // How much of it is drops in the air, and how thick they are there.
    var crowd = vec2f(0.0);
    if (flies > 0.0) {
      // What is white on a lip is no skin of foam: it is threads and drops in the air, and
      // one sees the green water between them. They hang from it the way it flies.
      let hangs = strewn_drop(vec2f(roll.crest.x, 0.018 * abs(roll.point - 50.0) * roll.high), fine, vec2f(0.0), vec3f(0.0, 0.0, 1.0));
      let many = smoothstep(0.1, 0.95, covers);
      covers = mix(covers, strewn_shown(hangs, many, fine), flies);
      white = mix(white, 0.96 - 0.5 * strewn_front(hangs, many, fine), flies);
    }
    if (wc_sun.w > 0.0) {
      // What stands there is a cloud of drops, one before another (strewn-wgsl.js), and
      // so thick that most of it is white. In its hollows there are fewer, and between
      // them it is dark: water in its own shade. Before it fly its clumps (clumps-wgsl.js).
      // Behind its top it leaves ridges of foam, with milky water in between.
      // And farther back it is the foam that lies there when it has gone on.
      // (Of a small one that begins right behind its top.)
      let large_ = smoothstep(0.35, 1.0, roll.high);
      let own = min(wc_sun.w, 1.0) * (1.0 - 0.9 * smoothstep(mix(1.05, 1.35, large_), mix(1.6, 2.4, large_), roll.skin / roll.high));
      // (So far off that there are no clumps any more it is as white as they make it.)
      let clumped_ = 1.0 - smoothstep(6.0, 13.0, clump_shown(0.56 * roll.high, away));
      // (And the hollows of a small one are a finger deep, not an arm: no blue in them.)
      let pale = max(clumped_, 1.0 - smoothstep(0.3, 1.0, roll.high));
      // (All along its top it is white.)
      let ridge = mix(smoothstep(-0.4, 0.6, heaps.raw + 0.45 * clamp(wc_rank, -2.0, 2.0)), 1.0, 0.8 * (1.0 - smoothstep(1.4, 2.3, roll.skin / roll.high)));
      let stands = normalize(heaps_up(roll, smooth_, heaps.lean + 0.4 * heaps.behind * mix(0.3, 1.0, ridge) * wl_slope.zw, heaps.steep));
      faced = mix(faced, stands, own);
      sees = mix(sees, dot(stands, S.sun.xyz), own);
      grain = own * mix(0.3, 1.0, ridge) * (0.1 * clamp(wc_rank, -2.0, 2.0) + 0.25 * smoothstep(0.6, 2.0, wc_rank)) * heaps.behind;
      let front = own * heaps.much * (1.0 - heaps.behind);
      // (The more of them the higher up: there they come from, and down there they are few.)
      // (Where it runs into the foam of others it takes that up, and there is no water to be seen
      // between its drops: all of it is white, and its hollows only less so.)
      let rich = smoothstep(0.2, 0.8, q.before);
      let thick = smoothstep(-2.0 - 0.3 * clumped_, 1.0 - 0.2 * clumped_, heaps.raw + 0.6 * heaps.haze + 1.1 * (min(roll.skin / roll.high, 1.3) - 0.5));
      covers = mix(covers * mix(1.0, mix(0.45, 1.0, ridge), own * heaps.much * heaps.behind), 1.0, front);
      white = mix(white, mix(mix(mix(0.34 + 0.11 * pale, 0.62, rich), mix(0.64 + 0.11 * pale, 0.9, rich), thick), 0.8, heaps.behind), own * heaps.much);
      light = mix(light, vec2f(mix(1.0, heaps.open, heaps.much), mix(1.0, heaps.lit, heaps.much)), own);
      crowd = vec2f(front, thick);
      // (And what has come to lie behind its top is drops as well, as on any water that has been
      // beaten: close together on its ropes, and fewer in between.)
      let back = own * heaps.much * heaps.behind;
      if (back > 0.02) {
        let ahead = normalize(vec2f(dot(dir, roll.side), -dot(dir, roll.over)) + vec2f(1e-5, 0.0));
        let down = max(-dot(dir, smooth_) / length(dir), 0.0);
        let one = churn_copy(0, wc_place.xy, wc_place.zw * churn_age(0, S.clock.w, churn_TURN), S.clock.w, churn_TURN);
        let two = churn_copy(1, wc_place.xy, wc_place.zw * churn_age(1, S.clock.w, churn_TURN), S.clock.w, churn_TURN);
        let drop = strewn_rank(strewn_lying(one.xy, ahead, down, fine, 2.0), strewn_lying(two.xy, ahead, down, fine, 3.0), two.z);
        let close = smoothstep(-1.2, 1.9, 1.6 * ridge + clamp(wc_rank, -2.5, 2.5));
        let many = max(0.95 * close, 0.1);
        let lies = strewn_shown(drop, many, fine) * back;
        white = mix(white, strewn_behind(0.25 + 0.5 * close, drop, many, fine), back);
        covers = mix(covers, 1.0, lies);
        white = mix(white, (0.97 - 0.5 * strewn_front(drop, many, fine)) * mix(0.55, 1.0, smoothstep(0.0, 0.8, close)), lies);
        light = mix(light, 0.15 + 0.85 * light, lies);
        dropped = back;
      }
    }
    // Where a lip has just struck all is torn at once, and there is no body of white water
    // yet: drops there too, before the green of the water that they came from.
    let struck = (1.0 - crowd.x) * smoothstep(0.3, 0.9, covers) * smoothstep(0.5, 0.75, roll.x) * smoothstep(barrel_LANDS - 0.05, barrel_LANDS + 0.1, roll.stage) * (1.0 - smoothstep(barrel_LANDS + 0.9, barrel_LANDS + 2.0, roll.stage));
    if (struck > 0.0) {
      let q_ = vec2f(roll.crest.x, 1.3 * roll.skin) / roll.high + vec2f(3.7 * roll.crest.y, -0.7 * roll.stage);
      crowd = vec2f(crowd.x + struck, mix(crowd.y, clamp(0.5 + 1.1 * gnoise(q_ / 0.55) + 0.7 * gnoise(q_ / 0.24 + 5.0), 0.0, 1.0), struck));
      covers = mix(covers, 0.35 * covers, struck);
    }
    if (crowd.x > 0.0) {
      // (As the eye sees them: along its crest, and across that.)
      let across_ = normalize(vec2f(dot(dir.xz, roll.way), dir.y) + vec2f(1e-5, 0.0));
      let up_ = select(-1.0, 1.0, across_.x >= 0.0) * vec2f(-across_.y, across_.x);
      let at_ = vec2f(roll.crest.x, dot(vec2f(roll.x * roll.high, S.eye.y + away * dir.y), up_));
      let drop = strewn_flying(at_, up_.y, S.clock.w, fine);
      let many = crowd.x * mix(0.27, 0.92, crowd.y);
      let thrown = strewn_shown(drop, many, fine);
      let front = strewn_front(drop, many, fine);
      covers = mix(covers, 1.0, thrown);
      white = mix(mix(white, strewn_behind(white, drop, many, fine), min(crowd.x, 1.0)), 0.95 - 0.65 * front, thrown);
      light = mix(light, 0.5 + 0.5 * light, thrown);
      sunny = max(sunny, 0.5 * crowd.x * thrown * (1.0 - front));
    }
    // (All else that is white on its back is live water, and whipped as that is.)
    dropped = 1.0 - stays * (1.0 - min(dropped + crowd.x, 1.0));
    light.y = 0.5 + 0.5 * clamp(mix(min(sees, 0.0) - 0.35, sees, light.y) + 0.2 * grain + sunny, -1.0, 1.0);
    faces = 5.0 * oct_pack(normalize(faced));
  }`:''}
  // Whipped water that lies level is a crowd of drops as well, thick ones before finer
  // ones, over a froth that lets the water through where it is thin (churn-wgsl.js says where it
  // is heaped up, and where there is less of it). And in water that is only full of bubbles
  // one guesses at each of them, from as near as they are larger than a pixel.
  let whips = max(smoothstep(0.2, 0.6, q.wild), smoothstep(0.03, 0.25, wr_flow.z)) * ${sea?'(1.0 - dropped) * ':''}smoothstep(0.02, 0.1, q.supply * S.foamGain);
  let far = length(dir);
  let fine = away * far / S.eye.w;
  let misty = select(smoothstep(0.08, 0.45, q.air) * (1.0 - whips) * smoothstep(0.007, 0.003, fine), 0.0, q.rolled);
  if (max(whips, misty) > 0.0) {
    let ahead = normalize(dir.xz + vec2f(1e-5, 0.0));
    let down = max(dot(up, -dir) / far, 0.0);
    let one = churn_copy(0, p + wl_climb, wr_came.xy, S.clock.w, churn_TURN);
    let two = churn_copy(1, p + wl_climb, wr_came.zw, S.clock.w, churn_TURN);
    let drop = strewn_rank(strewn_lying(one.xy, ahead, down, fine, 0.0), strewn_lying(two.xy, ahead, down, fine, 1.0), two.z);
    if (whips > 0.0) {
      let mean = 2.6 * pow(clamp(q.supply * S.foamGain, 0.0, 2.0) + 0.8 * smoothstep(0.1, 0.7, wr_flow.z), 0.6) - 1.9;
      let dense = smoothstep(-0.9, 0.7, mean);
      // (On the heaps they lie one on the other. In the hollows between those there are few, over
      // a froth so thin that what is under it makes it grey.)
      let thick = dense * smoothstep(-1.2, 1.9, 0.85 * mean + clamp(wc_rank, -2.5, 2.5));
      let many = max(0.95 * thick, 0.1 * dense);
      let thrown = strewn_shown(drop, many, fine) * whips;
      // (On a beach that is no dark water but the foam that lies there, or the sand.)
      let froth = whips * mix(thick, 1.0, stream);
      covers = mix(covers, dense * mix(0.45, 1.0, thick), froth);
      white = mix(white, strewn_behind(0.14 + 0.5 * thick, drop, many, fine), froth);
      covers = mix(covers, 1.0, thrown);
      white = mix(white, (0.97 - 0.5 * strewn_front(drop, many, fine)) * mix(0.55, 1.0, smoothstep(0.0, 0.8, thick)), thrown);
      light = mix(light, 0.15 + 0.85 * light, thrown);
      // (And in one of twenty the sun shows.)
      // (Of a wave that number says something else.)
      glint = mix(glint, light.y * mix(0.04, 1.0 - smoothstep(0.025, 0.06, drop), strewn_single(fine)), ${sea?'select(thrown, 0.0, q.rolled)':'thrown'});
    }
    if (misty > 0.0) {
      let bubble = strewn_bubble(drop, fine, stream);
      let more = misty * bubble.x * (1.0 - covers);
      white = (white * covers + bubble.y * more) / max(covers + more, 1e-3);
      covers += more;
    }
  }
  var over = covers * cover;
${sea?`  // (On a beach it does not fade out: in the last of the water it comes to lie on the
  // sand, and stays there. wet-ground.js goes on with it where there is no water.)
  if (!q.rolled && q.depth < 0.012) {
    let lies = water_foam_lies(f.w);
    let more = lies.x * (1.0 - cover / max(q.share, 1e-3)) * q.share * (1.0 - smoothstep(0.25, 0.6, length(q.level)));
    white = mix(white, lies.y, more / max(over + more, 1e-3));
    over += more;
  }
`:''}  return White(faces, over, white, glint * cover, light.x, light.y, rests);
}
@compute @workgroup_size(8, 8)
fn foam(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) l: vec3u) {
  let n = group.y * ROW + group.x;
  if (n >= counted.many[0].count) { return; }
  let at = unlist(listed[S.most + n]) * 8 + vec2i(l.xy);
  let packed = textureLoad(looks, at, 0);
  if (packed.w == 0u) { return; }
  let q = open_look(packed);
  if (!q.foam) { return; }
${sea?`  if (q.floats) { textureStore(whiteOut, at, vec4u(pack_white(floating(at, q, way_to(at), textureLoad(aways, at, 0).x), false), 0u, 0u)); return; }
`:''}  textureStore(whiteOut, at, vec4u(pack_white(white_of(q, way_to(at), textureLoad(aways, at, 0).x, ${sea?'textureLoad(rolled, at, 0).x':'0u'}), q.rolled), 0u, 0u));
}

// ------------------------------------------------------- and what it mirrors
// The way from the eye through a pixel to the water it shows, in view space.
fn sight_to(at: vec2i, away: f32) -> vec3f {
  let ndc = vec2f(2.0, -2.0) * (vec2f(at) + 0.5) / vec2f(textureDimensions(aways)) + vec2f(-1.0, 1.0);
  return away * vec3f((ndc + S.proj[2].xy) / vec2f(S.proj[0].x, S.proj[1].y), -1.0);
}
fn world_up() -> vec3f { return vec3f(S.world[0].y, S.world[1].y, S.world[2].y); }
fn bent(origin: vec3f, up: vec3f) -> vec3f { return mirror_ray(normalize(origin), (vec4f(up, 0.0) * S.world).xyz, world_up()); }
// Where in the picture a ray ends, endlessly far away.
fn ends_at(ray: vec3f) -> vec2f {
  let e = S.proj * vec4f(ray, 0.0);
  return e.xy / max(e.w, 1e-4) * vec2f(0.5, -0.5) + 0.5;
}
// Whether anything reaches the upper edge of the picture between a pixel and where a ray from it ends, v: what
// stands there goes on above it (water_mirror_above).
fn stands_above(at: vec2i, v: vec2f, cone: f32) -> bool {
  if (v.y >= max(0.06, 0.5 * cone)) { return false; }
  let size = vec2i(textureDimensions(aways));
  let a = at.x * ${COLUMNS} / size.x;
  let b = i32(clamp(v.x, 0.0, 0.9999) * ${COLUMNS}.0);
  let first = u32(max(min(a, b) - 1, 0));
  let last = u32(min(max(a, b) + 1, ${COLUMNS-1}));
  for (var k = first >> 5u; k <= (last >> 5u); k++) {
    var some = counted.above[k];
    if (k == (first >> 5u)) { some &= 0xffffffffu << (first & 31u); }
    if (k == (last >> 5u)) { some &= 0xffffffffu >> (31u - (last & 31u)); }
    if (some != 0u) { return true; }
  }
  return false;
}
// Whether nothing stands over the water where a ray goes through the picture, from this pixel to
// where it ends: then it finds the sky, and there is no need to look.
fn sees_sky(at: vec2i, ray: vec3f, cone: f32) -> bool {
  if (ray.z > -0.02) { return false; }
  let size = vec2i(textureDimensions(aways));
  let v = ends_at(ray);
  if (v.y * f32(size.y) > f32(at.y) + 1.0) { return false; }
  let a = at.x * ${COLUMNS} / size.x;
  let b = i32(clamp(v.x, 0.0, 0.9999) * ${COLUMNS}.0);
  for (var c = min(a, b); c <= max(a, b); c++) { if (counted.tops[c] <= u32(at.y) + 1u) { return false; } }
  return !stands_above(at, v, cone);
}
// How much there is to see of a wave that a ray meets, that far on: all of one that stands up before it
// or is white. The gentle ones of the open sea are in what rough water gathers from the
// sky already; found one by one they would lie on it as dark blots.
fn wave_stands(origin: vec3f, ray: vec3f, far: f32) -> f32 {
  let e = S.proj * vec4f(origin + ray * far, 1.0);
  let size = vec2f(textureDimensions(aways));
  let v = (e.xy / max(e.w, 1e-4) * vec2f(0.5, -0.5) + 0.5) * size;
  let found = textureLoad(looks, vec2i(clamp(v, vec2f(0.0), size - 1.0)), 0);
  if (found.w == 0u) { return 0.0; }
  let q = open_look(found);
  if (q.rolled) { return 1.0; }
  let on = (S.world * vec4f(ray, 0.0)).xz;
  return max(smoothstep(0.3, 0.7, dot(q.level, on) / max(length(on), 1e-4)), smoothstep(0.3, 0.8, q.air));
}
// What one pixel mirrors: how much of it there is, and how far away.
fn look_into(at: vec2i, origin: vec3f, ray: vec3f, q: Look) -> vec2f {
  let normal = (vec4f(look_up(q.rolled, q.slope), 0.0) * S.world).xyz;
  var share = mirrored_share(-dot(normal, normalize(origin)), S.ior, q.unseen) * clings(q);
  if (q.foam) { share *= 1.0 - open_white(textureLoad(whites, at, 0).xy, q.rolled).cover; }
  let cone = sqrt(1.5 * q.unseen) * abs(S.proj[1].y);
  let noise = fract(52.9829189 * fract(dot(vec2f(at) + 0.5 + 5.588238 * S.phase, vec2f(0.06711056, 0.00583715))));
  let looks_out = share >= 0.003 && S.march > 0 && S.copied != 0u;
  var wave = 0.0;
  var stands = 0.0;
  if (looks_out && share >= 0.04) { wave = wave_ahead(aways, origin, ray, S.proj, dot(ray, world_up()), max(0.5, S.tide.y), (noise - 0.5) * S.noise + 0.5); }
  if (wave > 0.0) { stands = wave_stands(origin, ray, wave); if (stands < 0.03) { wave = 0.0; } }
  // (Where nothing stands over the water there is no need to look for it. What the heights of the
  // land say comes after that all the same: empty columns rule out no peak beside the picture.)
  var met: vec4f;
  if (looks_out && sees_sky(at, ray, cone)) {
    water_mirror_seen = true;
    water_mirror_row = 0.0;
    met = mirror_sky(ray, S.proj, cone);
  } else {
    met = water_mirror(depths, origin, ray, S.proj, select(S.reach, min(S.reach, wave), wave > 0.0), (noise - 0.5) * S.noise + 0.5, select(0, S.march, S.copied != 0u), share, cone, world_up());
  }
  // (Of a wave and a boat before it, or a rock behind which it breaks, the nearer.)
  if (wave > 0.0 && (met.z < 0.02 || met.w > 0.98 * wave)) { return vec2f(stands, wave); }
  // (Nothing at all would read as a pixel without water.)
  if (share < 0.003 || S.march < 1 || S.copied == 0u) { return vec2f(met.z, max(met.w, 0.1)); }
  let seen = mirror_beside(met, origin, ray, q.unseen, (noise - 0.5) * S.noise);
  return vec2f(seen.x, max(seen.y, 0.1));
}
@compute @workgroup_size(8, 8)
fn mirror(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) l: vec3u) {
  let n = group.y * ROW + group.x;
  if (n >= counted.many[1].count) { return; }
  let to = unlist(listed[2u * S.most + n]) * 8 + vec2i(l.xy);
  let size = vec2i(textureDimensions(aways));
  var away = 0.0;
  var packed = vec4u(0u);
  var at = 2 * to;
  for (var k = 0; k < 4; k++) {
    at = 2 * to + vec2i(k & 1, k >> 1);
    if (any(at >= size)) { continue; }
    away = textureLoad(aways, at, 0).x;
    // (Each pixel of a wave that turns over looks for itself.)
    if (away > 0.0) { packed = textureLoad(looks, at, 0); if (packed.w != 0u && (packed.z & (1u << 28u)) == 0u) { break; } }
  }
  if (packed.w == 0u || (packed.z & (1u << 28u)) != 0u || any(to >= vec2i(textureDimensions(rayOut)))) { return; }
  let q = open_look(packed);
  let origin = sight_to(at, away);
  textureStore(rayOut, to, vec4u(pack2x16float(look_into(at, origin, bent(origin, look_up(false, q.slope)), q)), packed.x, 0u, 0u));
}
// Where the four rays around a pixel met the same thing it is what this one
// mirrors too; where one met a stone and the next the sky, or the water leans
// another way than all of them, the pixel looks for itself. (Outlines are what
// one sees of a mirror image: they are as sharp as the picture. Between them
// three rays of four are saved.) z: 1 where it has to look.
fn from_around(at: vec2i, origin: vec3f, ray: vec3f, slope: vec2f, own: u32) -> vec3f {
  let size = vec2i(textureDimensions(rays));
  let q = 0.5 * (vec2f(at) + 0.5) - 0.5;
  let base = vec2i(floor(q));
  let f = q - floor(q);
  var shares = 0.0;
  var weights = 0.0;
  var low = vec4f(1e9, 1e9, 1e9, 1e9);     // least: share, distance, slope
  var high = vec4f(-1e9, -1e9, -1e9, -1e9);
  var near = 1e9;
  var sum = vec2f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let v = textureLoad(rays, clamp(base + o, vec2i(0), size - 1), 0).xy;
    if (v.x == 0u) { continue; }
    let s = unpack2x16float(v.x);
    // (One of these four has looked itself.)
    if (v.y == own && all((at >> vec2u(1u)) == base + o)) { return vec3f(s, 0.0); }
    let t = unpack2x16float(v.y);
    let d = dot(t - slope, t - slope);
    let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1) / (4e-6 + d);
    sum += w * vec2f(s.x, 1.0);
    near = min(near, d);
    low = min(low, vec4f(s, t));
    high = max(high, vec4f(s, t));
    shares += select(0.0, w / s.y, s.x > 0.02);
    weights += select(0.0, w, s.x > 0.02);
  }
  if (sum.y <= 0.0) { return vec3f(0.0, 1.0, 1.0); }
  // As far from all of them as they are from each other, and a pixel's bend more.
  let wide = length(high.zw - low.zw) + 0.004;
  if (near > wide * wide) { return vec3f(0.0, 1.0, 1.0); }
  if (high.x <= 0.02) { return vec3f(0.0, 1.0, 0.0); }
  // How far apart in the picture the nearest and the farthest of them would be.
  let a = S.proj * vec4f(origin + ray * low.y, 1.0);
  let b = S.proj * vec4f(origin + ray * high.y, 1.0);
  let apart = (a.xy / max(a.w, 1e-3) - b.xy / max(b.w, 1e-3)) * 0.5 * vec2f(textureDimensions(aways));
  if (low.x <= 0.02 || dot(apart, apart) > 9.0) { return vec3f(0.0, 1.0, 1.0); }
  return vec3f(sum.x / sum.y, weights / shares, 0.0);
}
var<workgroup> torn: atomic<u32>;
var<workgroup> waits: array<u32, 64>;
@compute @workgroup_size(8, 8)
fn mend(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) k: u32) {
  let n = group.y * ROW + group.x;
  let there = n < counted.many[0].count;
  var first = vec2i(0);
  if (there) {
    first = unlist(listed[n]) * 8;
    let at = first + vec2i(l.xy);
    let packed = textureLoad(looks, at, 0);
    if (packed.w != 0u) {
      let slope = unpack2x16float(packed.x);
      let origin = sight_to(at, textureLoad(aways, at, 0).x);
      var s = vec3f(0.0, 1.0, 1.0);
      if ((packed.z & (1u << 28u)) == 0u) { s = from_around(at, origin, bent(origin, look_up(false, slope)), slope, packed.x); }
      if (s.z > 0.0) { waits[atomicAdd(&torn, 1u)] = k; } else { textureStore(seenOut, at, vec4u(pack_seen(s.xy, 0u))); }
    } else { textureStore(seenOut, at, vec4u(0u)); }
  }
  workgroupBarrier();
  // (Those that wait close ranks, so that they are looked for side by side.)
  if (there && k < atomicLoad(&torn)) {
    let i = waits[k];
    let at = first + vec2i(i32(i & 7u), i32(i >> 3u));
    let q = open_look(textureLoad(looks, at, 0));
    let origin = sight_to(at, textureLoad(aways, at, 0).x);
    textureStore(seenOut, at, vec4u(pack_seen(look_into(at, origin, bent(origin, look_up(q.rolled, q.slope)), q), 1u)));
  }
}
`

export const pictureWgsl=pictureText()

// How much of a pixel its water covers: 0 where it shows none, 1 nearly everywhere. Where one beside it shows none
// the water runs out to nothing on the way there, and its end lies as far off as what is here lasts, if it goes on growing
// less as it does from the pixel on the other side. So much of the ground beside it is drawn over it (wet-ground.js), and the edge is
// smooth without any filter: one that moves by a tenth of a pixel moves in the picture by a tenth.
// (Where something stands before the water that is as deep as it was right up to there.)
export const overWgsl=/* wgsl */`fn water_over(aways: texture_2d<f32>, looks: texture_2d<u32>, at: vec2i) -> f32 {
  let here = water_left(aways, looks, at);
  if (here < 0.0) { return 0.0; }
  if (here > 0.08) { return 1.0; }
  let most = vec2i(textureDimensions(aways)) - 1;
  var falls = 0.0;
  for (var k = 0; k < 2; k++) {
    let one = select(vec2i(1, 0), vec2i(0, 1), k == 1);
    let a = water_left(aways, looks, max(at - one, vec2i(0)));
    let b = water_left(aways, looks, min(at + one, most));
    if (min(a, b) >= 0.0) { continue; }
    falls = max(falls, select(max(a, b) - here, 1.5 * here, max(a, b) < 0.0));
  }
  return clamp(here / max(falls, 1e-6), 0.0, 1.0);
}`
// (Metres of it more than the least that is drawn at all, -1 where there is none.)
export const leftWgsl=packWgsl+/* wgsl */`
fn water_left(aways: texture_2d<f32>, looks: texture_2d<u32>, at: vec2i) -> f32 {
  if (textureLoad(aways, at, 0).x <= 0.0) { return -1.0; }
  let q = textureLoad(looks, at, 0);
  if (q.w == 0u) { return -1.0; }
  return max(open_log((q.y >> 8u) & 16383u, -10.0, 18.0, 16383.0) - 0.0012, 1e-6);
}
`
// For three's material (surface.js): the same numbers, read once and then
// handed out in fours.
export const openWgsl=packWgsl+/* wgsl */`
var<private> pw_look: Look;
var<private> pw_white: White;
// Metres to the water, whether there is any, whether nothing is behind it.
fn picture_open(aways: texture_2d<f32>, looks: texture_2d<u32>, whites: texture_2d<u32>, at: vec2i) -> vec4f {
  let away = textureLoad(aways, at, 0).x;
  if (away <= 0.0) { return vec4f(0.0); }
  let q = textureLoad(looks, at, 0);
  pw_look = open_look(q);
  pw_white = White(pw_look.slope, 0.0, 0.0, 0.0, 1.0, 1.0, 0.0);
  if (pw_look.foam) { pw_white = open_white(textureLoad(whites, at, 0).xy, pw_look.rolled); }
  return vec4f(away, f32(q.w != 0u), f32(pw_look.bare), 0.0);
}
fn picture_shape(after: f32) -> vec4f { return vec4f(pw_look.slope, pw_look.level); }
// Which way it faces there; w: whether it belongs to a wave that turns over.
fn picture_up(after: f32) -> vec4f { return vec4f(look_up(pw_look.rolled, pw_look.slope), f32(pw_look.rolled)); }
fn picture_bubbles(after: f32) -> vec4f { return vec4f(look_up(pw_look.rolled, pw_white.slope * select(1.0, 0.2, pw_look.rolled)), 0.0); }
// The way that the light in it goes by: that of the level without small waves.
fn picture_level(after: f32) -> vec4f {
  if (pw_look.rolled) {
    let n = look_up(true, pw_look.slope);
    return vec4f(normalize(vec3f(-0.3 * n.x, max(n.y, 0.12 + 0.5 * n.y), -0.3 * n.z)), 0.0);
  }
  return vec4f(look_up(false, 0.3 * pw_look.level), 0.0);
}
// How much of a wall the water is there, the front of a wave or of a step: one
// looks into it from the side, and the light comes from above. Then how many
// metres under its top, how much of a thin lip it is, and how much of the sky
// it sees.
fn picture_wall(after: f32) -> vec4f {
  let up = select(1.0 / sqrt(1.0 + dot(pw_look.level, pw_look.level)), look_up(true, pw_look.slope).y, pw_look.rolled);
  return vec4f(smoothstep(0.95, 0.35, up), select(0.0, max(pw_look.level.x, 0.0), pw_look.rolled), select(0.0, pw_look.cling, pw_look.rolled), select(1.0, pw_look.level.y, pw_look.rolled));
}
// What a pixel covers of it, metres to the right and down in the picture: of the
// level water, or unrolled from a wave that turns over.
fn picture_foot(dir: vec3f, right: vec3f, down: vec3f, away: f32) -> vec4f {
  if (!pw_look.rolled) { return footprint(dir, right, down, away, pw_look.level); }
  let n = look_up(true, pw_look.slope);
  let sinks = min(dot(n, dir), -0.06 * length(dir));
  let a = away * (right - dir * dot(n, right) / sinks);
  let b = away * (down - dir * dot(n, down) / sinks);
  return vec4f(a.xz + n.xz * a.y, b.xz + n.xz * b.y);
}
// How white the water is that such a wave runs into.
fn picture_before(after: f32) -> f32 { return pw_look.before; }
fn picture_water(after: f32) -> vec4f { return vec4f(pw_look.unseen, pw_look.depth, pw_look.air, pw_look.silt); }
fn picture_state(after: f32) -> vec4f { return vec4f(pw_look.supply, pw_look.wild, clings(pw_look), pw_look.restless); }
fn picture_foam(after: f32) -> vec4f { return vec4f(pw_white.slope, pw_white.cover, pw_white.glint); }
fn picture_foam_light(after: f32) -> vec4f { return vec4f(pw_white.albedo, pw_white.light, pw_white.shade, pw_white.rests); }
// How far the slope turns from this pixel to the next one beside it (xy) and
// below it (zw). Where that one shows other water, farther off behind a crest,
// or none, the one on the other side says. foot: what a pixel covers, metres.
fn picture_turn(aways: texture_2d<f32>, looks: texture_2d<u32>, at: vec2i, away: f32, foot: vec4f) -> vec4f {
  let most = vec2i(textureDimensions(aways)) - 1;
  var turn = vec4f(0.0);
  var known = vec2<bool>(false);
  for (var k = 0; k < 4; k++) {
    let down = (k & 1) == 1;
    if (select(known.x, known.y, down)) { continue; }
    let to = at + select(vec2i(1, 0), vec2i(0, 1), down) * (1 - 2 * (at & vec2i(1))) * select(1, -1, k > 1);
    if (any(to < vec2i(0)) || any(to > most)) { continue; }
    let there = textureLoad(aways, to, 0).x;
    if (there <= 0.0 || abs(there - away) > 3.0 * length(select(foot.xy, foot.zw, down)) + 0.01 * away) { continue; }
    let q = textureLoad(looks, to, 0);
    if (q.w == 0u) { continue; }
    let other = (q.z & (1u << 28u)) != 0u;
    var turned = unpack2x16float(q.x) - pw_look.slope;
    if (other || pw_look.rolled) { turned = vec2f(distance(look_up(other, unpack2x16float(q.x)), look_up(pw_look.rolled, pw_look.slope)), 0.0); }
    turn = select(vec4f(turned, turn.zw), vec4f(turn.xy, turned), down);
    known = known | vec2<bool>(!down, down);
  }
  return turn;
}
// How much of the scene the water mirrors there, and how far away that is. Each pixel has
// looked along one ray, but it covers all that the water turns through on the way to those
// beside it: so what these see counts as far as the pixel reaches towards them. Else a wood and the
// sky above it would meet in every ripple along the steps of the pixels. soft: how much so.
fn picture_seen(seens: texture_2d<u32>, aways: texture_2d<f32>, at: vec2i, away: f32, foot: vec4f, soft: f32) -> vec2f {
  let own = open_seen(textureLoad(seens, at, 0).x);
  if (soft <= 0.0) { return own; }
  let most = vec2i(textureDimensions(aways)) - 1;
  var share = vec2f(own.x, 1.0);
  var near = vec2f(0.0);
  for (var k = 0; k < 4; k++) {
    let down = (k & 1) == 1;
    let to = at + select(vec2i(1, 0), vec2i(0, 1), down) * select(1, -1, k > 1);
    if (any(to < vec2i(0)) || any(to > most)) { continue; }
    // (Only the same water, as \`picture_turn\` has it, and none that is dry.)
    let there = textureLoad(aways, to, 0).x;
    let q = textureLoad(seens, to, 0).x;
    if (q == 0u || there <= 0.0 || abs(there - away) > 3.0 * length(select(foot.xy, foot.zw, down)) + 0.01 * away) { continue; }
    let s = open_seen(q);
    share += 0.25 * soft * vec2f(s.x, 1.0);
    if (s.x > 0.02) { near += vec2f(1.0 / s.y, 1.0); }
  }
  return vec2f(share.x / share.y, select(own.y, near.y / max(near.x, 1e-6), own.x <= 0.02 && near.y > 0.0));
}
`
