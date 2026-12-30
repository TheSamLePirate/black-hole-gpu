// Once a frame, after the solver (flow-wgsl.js): the surface that is drawn,
// the faces of breaking fronts, the foam and its drift, and the wet marks
// the water leaves on the ground.
//
// Adapted from Swash by Zicore (src/sim/surf.wgsl), MIT, Copyright (c)
// 2026 Zicore. The film and pore water of the ground and the foam stranded
// on it follow AnyWater by Apekshik Panigrahi (shoreline/drainage.py), MIT,
// Copyright (c) 2026 Apekshik Panigrahi. Licence texts: LICENSES.md here.
//
// The solver catches a bore as a step one or two cells wide, a wall of
// glass. `compose` notes the steep drops per block of cells, `spread` finds
// the fronts among them and marks where their faces go, `faces` lays the
// jump over a face whose width follows its height. A roller travels with a
// breaking one; `foam` sheds foam from it into the current. None of this
// feeds back into the solver.
//
// surface: x level above the datum, y depth (0: not drawn), z w slope
// foam:    x thickness 0..2, y air in the water, z stirred silt, w turbulence
// drift:   how far the foam's pattern has travelled, two phases (metres)
// flow:    x y velocity, z the roller's strength, w how hard it breaks
// damp:    x water in the ground's pores 0..1, y film on it 0..1, z how far
//          above what surface shows here the water reached, w how far
//          above this ground (both -60: it never did)
import {foamWgsl} from './foam-wgsl.js'
import {noiseWgsl,commonWgsl,mudWgsl,tornWgsl,dueHere} from './flow-wgsl.js'

export const FRONT_BLOCK=4
export const surfWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(1) var S: texture_2d<f32>;
@group(0) @binding(2) var loadIn: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
@group(0) @binding(4) var shapeOut: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var shape: texture_2d<f32>;
@group(0) @binding(6) var frontOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var frontIn: texture_2d<f32>;
@group(0) @binding(8) var zoneOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(9) var zoneIn: texture_2d<f32>;
@group(0) @binding(10) var rollerOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(11) var rollerIn: texture_2d<f32>;
@group(0) @binding(12) var surfOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(13) var mipIn: texture_2d<f32>;
@group(0) @binding(14) var mipOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(15) var flowOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(16) var flowIn: texture_2d<f32>;
@group(0) @binding(17) var foam0: texture_2d<f32>;
@group(0) @binding(18) var foam1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(19) var drift0: texture_2d<f32>;
@group(0) @binding(20) var drift1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(21) var raftIn: texture_2d<f32>;
@group(0) @binding(22) var raftOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(23) var damp0: texture_2d<f32>;
@group(0) @binding(24) var damp1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(25) var<uniform> V: Events;
@group(0) @binding(26) var base: texture_2d<f32>;
@group(0) @binding(27) var edgeOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(28) var edgeIn: texture_2d<f32>;
@group(0) @binding(29) var<storage, read_write> landed: array<atomic<u32>>;
@group(0) @binding(30) var veilIn: texture_2d<f32>;
@group(0) @binding(31) var trainIn: texture_2d<f32>;
@group(0) @binding(32) var<uniform> T: Turns;
@group(0) @binding(33) var cameOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(35) var meansOut: texture_storage_2d<rgba32uint, write>;
@group(0) @binding(36) var meansIn: texture_2d<u32>;
${noiseWgsl}
${foamWgsl}
${commonWgsl}${mudWgsl}${tornWgsl}${dueHere(34)}
const FILM = 0.004;
// Less water than this is not drawn (picture-wgsl.js), and leaves the ground as wet as it was.
const SEEN = 0.0012;
// By how much at least what is wet and what is not differ in how far the water reached: the
// edge between the two lies where that is nothing.
const EDGE = 0.003;
const BLOCK = ${FRONT_BLOCK}u;

fn at(i: vec2i) -> vec4f { return textureLoad(S, texel(i), 0); }
// Level (with what bodies press up), depth and bed of a cell.
fn column(i: vec2i) -> vec3f {
  let t = texel(i);
  let s = textureLoad(S, t, 0);
  let h = s.x + textureLoad(loadIn, t, 0).x;
  return vec3f(s.w + h, h, s.w);
}
// Full-precision fields between their cells, by hand: q in texels.
fn state_near(q: vec2f) -> vec4f {
  let g = q - 0.5;
  let a = vec2i(floor(g));
  let f = g - floor(g);
  return mix(mix(textureLoad(S, wrap(a, P.cells), 0), textureLoad(S, wrap(a + vec2i(1, 0), P.cells), 0), f.x),
             mix(textureLoad(S, wrap(a + vec2i(0, 1), P.cells), 0), textureLoad(S, wrap(a + vec2i(1, 1), P.cells), 0), f.x), f.y);
}
fn shape_near(q: vec2f) -> vec2f {
  let g = q - 0.5;
  let a = vec2i(floor(g));
  let f = g - floor(g);
  return mix(mix(textureLoad(shape, wrap(a, P.cells), 0).xy, textureLoad(shape, wrap(a + vec2i(1, 0), P.cells), 0).xy, f.x),
             mix(textureLoad(shape, wrap(a + vec2i(0, 1), P.cells), 0).xy, textureLoad(shape, wrap(a + vec2i(1, 1), P.cells), 0).xy, f.x), f.y);
}
// Catmull-Rom in five bilinear taps keeps foam crisp while it travels. (A
// corner counts as the two sides beside it less the middle. Were it left out,
// or its share given to the middle, waves of a dozen cells would grow by a
// third of a percent with every read: in a minute out of nothing.)
fn sample_sharp(t: texture_2d<f32>, uv: vec2f, size: vec2f) -> vec4f {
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
  return textureSampleLevel(t, smp, vec2f(b.x, a.y), 0.0) * w0.y
       + textureSampleLevel(t, smp, vec2f(a.x, b.y), 0.0) * w0.x
       + textureSampleLevel(t, smp, b, 0.0) * (1.0 - w0.x - w0.y - w3.x - w3.y)
       + textureSampleLevel(t, smp, vec2f(c.x, b.y), 0.0) * w3.x
       + textureSampleLevel(t, smp, vec2f(b.x, c.y), 0.0) * w3.y;
}
// Cubic B-spline in four bilinear taps, smooth to the second derivative.
fn front_smooth(t: texture_2d<f32>, uv: vec2f) -> vec4f {
  let size = vec2f(textureDimensions(t));
  let p = uv * size - 0.5;
  let i = floor(p);
  let f = p - i;
  let f2 = f * f;
  let f3 = f2 * f;
  let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  let w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  let w3 = f3 / 6.0;
  let w2 = 1.0 - w0 - w1 - w3;
  let g0 = w0 + w1;
  let g1 = w2 + w3;
  let a = (i - 0.5 + w1 / g0) / size;
  let c = (i + 1.5 + w3 / g1) / size;
  return (textureSampleLevel(t, smp, a, 0.0) * g0.x + textureSampleLevel(t, smp, vec2f(c.x, a.y), 0.0) * g1.x) * g0.y
       + (textureSampleLevel(t, smp, vec2f(a.x, c.y), 0.0) * g0.x + textureSampleLevel(t, smp, c, 0.0) * g1.x) * g1.y;
}
// The bed drops or climbs steeply here: a stone's flank, a ledge.
fn ledge(i: vec2i, bed: f32) -> bool {
  let e = at(i + vec2i(1, 0)).w;
  let w = at(i + vec2i(-1, 0)).w;
  let s = at(i + vec2i(0, 1)).w;
  let n = at(i + vec2i(0, -1)).w;
  let d = max(max(abs(e - bed), abs(w - bed)), max(abs(s - bed), abs(n - bed)));
  return d > 0.6 * P.dx;
}

// ------------------------------------------------------------ the surface
// A film that dries goes to and fro between a little and none for as long as the solver has any
// of it. Drawn as water or not, whichever it was just then, such a cell flickered, and the edge
// of the water around it leapt by a cell. So a cell is drawn by how much it holds of what would
// stand in it: empty it lies a hair below its ground, full as high as the water around it.
const SKIN = 0.002;
fn wets(h: f32) -> f32 { return smoothstep(DRY, 0.003, h); }
// (On wide cells a film is none: on a boulder it would stand beside the stone as a spike.)
fn wets_wide(h: f32) -> f32 { return select(1.0, smoothstep(0.03 * P.dx, 0.09 * P.dx, h), P.dx > 0.3); }
// Wet cells lightly smoothed; dry cells beside water continue it into a bank or a stone
// (depth -1 - h there: no front runs into a stone), but not out over ground that lies lower.
// x y: level and depth by which fronts are found; z w: as it is drawn, with its end.
fn compose_cell(i: vec2i) -> vec4f {
  let C = column(i);
  let steep = ledge(i, C.z);
  let some = select(1.0, wets_wide(C.y), steep);
  let own = 4.0 * wets(C.y) * some;
  // What stands around it, and what of that its own water is one with (a sheet that spills
  // from above it is not, nor is the pool under the edge it runs over): level, depth, how much.
  var all = vec3f(0.0);
  var same = vec3f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) { continue; }
      let s = column(i + vec2i(x, y));
      let k = f32((2 - abs(x)) * (2 - abs(y))) * wets(s.y);
      if (k <= 0.0) { continue; }
      let there = k * vec3f(s.x, s.y, 1.0);
      // (On ground as high as this a film is one on wide cells too.)
      all += select(wets_wide(s.y), 1.0, abs(s.z - C.z) < 0.6 * P.dx) * there;
      same += smoothstep(-0.002, 0.002, C.x - s.z) * smoothstep(-0.002, 0.002, s.x - C.z) * there;
    }
  }
  if (own + all.z <= 0.0) { return vec4f(C.z, 0.0, C.z - SKIN, 0.0); }
  let mine = max(own, 0.004);
  var c = (same.xy + mine * C.xy) / (same.z + mine);
  if (steep) {
    let sheet = max(c.x - C.z, min(C.y, FILM));
    c = vec2f(C.z + sheet, sheet);
  }
  let z = (all.x + own * C.x) / (all.z + own);
  let h = (all.y + own * C.y) / (all.z + own);
  let full = some * clamp((C.y - DRY) / max(0.8 * min(z - C.z, h), 0.0015), 0.0, 1.0);
  if (full >= 1.0) { return c.xyxy; }
  // (The last film around it has little to say.)
  let much = clamp(all.z, 0.0, 1.0);
  let below = mix(C.z - SKIN, z, much);
  let wall = 0.05 + 0.25 * P.dx;
  if (C.z - z > wall && own <= 0.0) { return vec4f(z, -1.0 - h, below, -1.0 - h * much); }
  // (On a slope water ends on the ground: a sheet of two centimetres that ran down a bank hung
  // nine above the grass there, with the straight sides of the cells. An edge that it falls over
  // is another matter: to there it is level. A film falls over none. And beside a front that
  // stands taller than a finger is long it lies deeper: or the two met so close to the middle of the
  // empty cell that the front had the corners of the cells.)
  let under = C.z - clamp((min(z - C.z, h) - 0.03) * much, SKIN, 0.1);
  let lies = min(below, mix(under, below, smoothstep(P.dx, 2.0 * P.dx, z - h - C.z) * smoothstep(0.01, 0.04, h)));
  let bank = smoothstep(0.0, 0.03, C.z - z);
  let dry = vec4f(mix(C.z, z, bank), h * bank, lies, mix(0.004, h, smoothstep(0.5 * wall, wall, C.z - z)) * much);
  return mix(dry, c.xyxy, full);
}

const FRONT_WET = 0.004;
const FRONT_REACH = 1.6;     // the widest face, metres
const FRONT_SPREAD = 5;      // blocks around a block that spread looks at
const FRONT_TAPS = 16;
const FRONT_SLOPE = 0.2;     // gentler drops are swell and rings, not fronts
// Wide cells smear a front over two or three of themselves.
fn front_blunt() -> f32 { return min(1.0, pow(0.125 / P.dx, 0.6)); }
const FRONT_LIFT = 4096.0;   // levels go into atomics as positive floats
fn front_width(height: f32, strength: f32) -> f32 {
  return clamp(mix(1.5, 2.1, strength) * height + 0.05, 1.5 * P.dx, FRONT_REACH);
}
// Share of the height reached behind the toe: a short concave foot, steepest
// a quarter of the way up, then rounding off into the crest.
fn front_profile(t: f32) -> f32 {
  let s = clamp(t, 0.0, 1.0);
  return s * s * (10.0 + s * (-20.0 + s * (15.0 - 4.0 * s)));
}

var<workgroup> front_cells: array<vec2f, 64>;
var<workgroup> front_high: array<atomic<u32>, 4>;
var<workgroup> front_low: array<atomic<u32>, 4>;
var<workgroup> front_steep: array<atomic<u32>, 4>;
var<workgroup> front_dir: array<atomic<i32>, 8>;
struct FrontSum { high: f32, low: f32, steep: f32, dir: vec2f }
// Water that draws down to an edge it falls over leans as steeply as a front does, and is none:
// a few cells on the ground falls away. i: the lower cell, down: the way it leans.
fn front_brink(i: vec2i, down: vec2i) -> bool {
  let here = at(i).w;
  return here - at(i + 2 * down).w > 0.1 + P.dx || here - at(i + 4 * down).w > 0.1 + 2.0 * P.dx;
}
fn front_pair(s: ptr<function, FrontSum>, a: vec2f, b: vec2f, axis: vec2f) {
  if (min(a.y, b.y) < 0.0) { return; }
  let d = b.x - a.x;
  let top = select(a, b, d > 0.0);
  if (top.y < FRONT_WET || abs(d) < FRONT_SLOPE * front_blunt() * P.dx) { return; }
  // Where the ground falls away under it, it is no wave that stands there.
  if (((b.x - b.y) - (a.x - a.y)) * sign(d) > 0.5 * abs(d)) { return; }
  (*s).high = max((*s).high, top.x);
  (*s).low = min((*s).low, min(a.x, b.x));
  (*s).steep = max((*s).steep, abs(d) / P.dx);
  (*s).dir += axis * d * abs(d);
}
@compute @workgroup_size(8, 8)
fn compose(@builtin(workgroup_id) wid: vec3u, @builtin(global_invocation_id) gid: vec3u, @builtin(local_invocation_id) local: vec3u, @builtin(local_invocation_index) lid: u32) {
  if (due_here(wid.xy).x < 0.0) { return; }
  let i = window(vec2i(gid.xy));
  let both = compose_cell(i);
  var c = both.xy;
  var drawn = both.zw;
  // The waves that are drawn and not simulated: a sea's (sea-wgsl.js), and
  // those that stand in a fast current (train-wgsl.js).
  let w = swell_at(vec2i(gid.xy), i);
  let lift = w.w * w.x + front_smooth(trainIn, (vec2f(gid.xy) + 0.5) / vec2f(P.cells)).x;
  if (c.y > 0.0) { c = vec2f(c.x + lift, max(c.y + lift, 0.002)); }
  if (drawn.y > 0.0) { drawn = vec2f(drawn.x + lift, max(drawn.y + lift, 0.002)); }
  textureStore(shapeOut, vec2i(gid.xy), vec4f(drawn, 0.0, 0.0));
  if (lid < 4u) {
    atomicStore(&front_high[lid], 0u);
    atomicStore(&front_low[lid], 0xffffffffu);
    atomicStore(&front_steep[lid], 0u);
    atomicStore(&front_dir[2u * lid], 0);
    atomicStore(&front_dir[2u * lid + 1u], 0);
  }
  front_cells[lid] = c;
  workgroupBarrier();
  // Every cell pairs with its neighbours in +x and +z, never across the rim.
  var s = FrontSum(-1e4, 1e4, 0.0, vec2f(0.0));
  if (i.x < P.cells.x - 1) {
    var r: vec2f;
    if (local.x < 7u) { r = front_cells[lid + 1u]; } else { r = column(i + vec2i(1, 0)).xy + lift; }
    let up = r.x > c.x;
    if (!front_brink(i + select(vec2i(1, 0), vec2i(0), up), select(vec2i(1, 0), vec2i(-1, 0), up))) { front_pair(&s, c, r, vec2f(1.0, 0.0)); }
  }
  if (i.y < P.cells.y - 1) {
    var r: vec2f;
    if (local.y < 7u) { r = front_cells[lid + 8u]; } else { r = column(i + vec2i(0, 1)).xy + lift; }
    let up = r.x > c.x;
    if (!front_brink(i + select(vec2i(0, 1), vec2i(0), up), select(vec2i(0, 1), vec2i(0, -1), up))) { front_pair(&s, c, r, vec2f(0.0, 1.0)); }
  }
  let block = local.xy / BLOCK;
  let slot = block.x + 2u * block.y;
  if (s.steep > 0.0) {
    atomicMax(&front_high[slot], bitcast<u32>(s.high + FRONT_LIFT));
    atomicMin(&front_low[slot], bitcast<u32>(max(s.low + FRONT_LIFT, 0.0)));
    atomicMax(&front_steep[slot], bitcast<u32>(s.steep));
    atomicAdd(&front_dir[2u * slot], i32(round(clamp(s.dir.x, -30.0, 30.0) * 1e6)));
    atomicAdd(&front_dir[2u * slot + 1u], i32(round(clamp(s.dir.y, -30.0, 30.0) * 1e6)));
  }
  workgroupBarrier();
  if (all(local.xy % BLOCK == vec2u(0u))) {
    let steep = bitcast<f32>(atomicLoad(&front_steep[slot]));
    let dir = vec2f(f32(atomicLoad(&front_dir[2u * slot])), f32(atomicLoad(&front_dir[2u * slot + 1u])));
    var o = vec4f(-1e4, 1e4, 0.0, 0.0);
    if (steep > 0.0) {
      o = vec4f(bitcast<f32>(atomicLoad(&front_high[slot])) - FRONT_LIFT - P.datum, bitcast<f32>(atomicLoad(&front_low[slot])) - FRONT_LIFT - P.datum,
                steep, select(0.0, atan2(-dir.y, -dir.x), dot(dir, dir) > 0.0));
    }
    textureStore(frontOut, gid.xy / BLOCK, o);
  }
}

// ------------------------------------------------------------ fronts
var<workgroup> front_raw: array<vec4f, 400>;    // 20 x 20 blocks
var<workgroup> front_found: array<vec4f, 324>;  // 18 x 18: height, direction, speed
var<workgroup> front_strength: array<f32, 324>;
var<workgroup> front_seen: atomic<u32>;
// The water on both sides of the jump, clear of the cells that resolve it:
// how fast the front travels and how strong a roller it can feed. One that
// stands still against a current rolls as well as one that runs.
fn front_motion(b: vec2i, dir: vec2f, height: f32) -> vec2f {
  let centre = (vec2f(b) + 0.5) * f32(BLOCK);
  let away = dir * f32(BLOCK);
  let high = state_near(centre - away);
  let low = state_near(centre + away);
  let jump = min(height, max(high.x + high.w - low.x - low.w, 0.0));
  let h = max(high.x, 0.01);
  let ahead = max(h - jump, 0.0);
  let speed = dot(high.yz, dir) + sqrt(0.5 * P.g * ahead * (h + ahead) / h);
  let backwash = max(-dot(low.yz, dir), 0.0);
  let feed = low.x + min(2.0 * low.x, backwash * backwash / (2.0 * P.g));
  // Water that climbs onto a third more than it runs over stays glassy;
  // onto twice as much it falls over itself all along.
  let strength = smoothstep(0.05, 0.20, jump) * smoothstep(0.01, 0.07, feed)
               * smoothstep(0.12, 0.55, dot(high.yz - low.yz, dir)) * smoothstep(1.24, 1.62, h / max(ahead, 0.01));
  return vec2f(clamp(speed, -4.0, 6.0), strength);
}
@compute @workgroup_size(8, 8)
fn spread(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_id) local: vec3u, @builtin(local_invocation_index) lid: u32) {
  let blocks = P.cells / i32(BLOCK);
  let corner = vec2i(wid.xy * 8u) - FRONT_SPREAD - 1;
  if (lid == 0u) { atomicStore(&front_seen, 0u); }
  for (var k = i32(lid); k < 400; k += 64) {
    front_raw[k] = textureLoad(frontIn, wrap(corner + vec2i(k % 20, k / 20), blocks), 0);
  }
  workgroupBarrier();
  for (var k = i32(lid); k < 324; k += 64) {
    let x = k % 18 + 1;
    let y = k / 18 + 1;
    let c = front_raw[y * 20 + x];
    let dir = vec2f(cos(c.w), sin(c.w));
    let toward = vec2i(round(dir * 1.2));
    let behind = front_raw[(y - toward.y) * 20 + x - toward.x];
    let ahead = front_raw[(y + toward.y) * 20 + x + toward.x];
    // (The bores that run on over a beach are low, and no steeper than their
    // three or four cells let them be.)
    let height = smoothstep(select(0.35, 0.22, P.sea > 0u), select(0.9, 0.55, P.sea > 0u), c.z / front_blunt()) * max(max(c.x, behind.x) - min(c.y, ahead.y) - 0.015, 0.0);
    var motion = vec2f(0.0);
    if (height > 0.05) { motion = front_motion(corner + vec2i(x, y), dir, height); }
    front_found[k] = vec4f(height, dir, motion.x);
    // (A wave of the sea that has not come down yet runs on clear.)
    front_strength[k] = motion.y * curl_at((vec2f(P.origin + (corner + vec2i(x, y)) * i32(BLOCK)) + 0.5 * f32(BLOCK)) * P.dx).x;
    if (height > 0.004) { atomicOr(&front_seen, 1u); }
  }
  workgroupBarrier();
  let b = vec2i(wid.xy * 8u + local.xy);
  let seen = atomicLoad(&front_seen);
  if (any(b >= blocks)) { return; }
  let clean = fresh(window(b * i32(BLOCK)));
  let quick = select(1.0 - exp(-P.frameDt / 0.048), 1.0, clean);
  // What a roller leaves behind it forgets its strength first and its speed
  // later: what is churned there slows down over a metre or two, and is not torn.
  let forget = select(1.0 - exp(-P.frameDt / vec4f(0.2, 0.2, 0.12, 0.2)), vec4f(1.0), clean);
  if (seen == 0u) {
    textureStore(zoneOut, b, textureLoad(zoneIn, b, 0) * (1.0 - quick));
    textureStore(rollerOut, b, textureLoad(rollerIn, b, 0) * (1.0 - forget));
    return;
  }
  let span = P.dx * f32(BLOCK);
  let reach = min(i32(ceil(FRONT_REACH / span + 1.75)), FRONT_SPREAD);
  var coverage = 0.0;
  var sum = vec4f(0.0);
  var moving = vec3f(0.0);
  for (var y = -reach; y <= reach; y++) {
    for (var x = -reach; x <= reach; x++) {
      let j = (i32(local.y) + FRONT_SPREAD + y) * 18 + i32(local.x) + FRONT_SPREAD + x;
      let f = front_found[j];
      if (f.x < 0.004) { continue; }
      let r = -vec2f(f32(x), f32(y)) * span;
      let strength = front_strength[j];
      let width = front_width(f.x, strength);
      let w = (1.0 - smoothstep(width + 0.75 * span, width + 1.75 * span, length(r)))
            * (1.0 - smoothstep(0.75 * span, 1.75 * span, dot(r, f.yz)));
      let weight = w * f.x * f.x / (1.0 + dot(r, r) / (span * span));
      coverage = max(coverage, w);
      sum += vec4f(f.xyz, 1.0) * weight;
      moving += vec3f(f.yz * f.w, strength) * weight;
    }
  }
  let inv = 1.0 / max(sum.w, 1e-8);
  let next = moving * inv;
  let uv = (vec2f(b) + 0.5 - next.xy * next.z * (P.frameDt / span)) / vec2f(blocks);
  let before = textureSampleLevel(zoneIn, smp, uv, 0.0);
  let prior = textureSampleLevel(rollerIn, smp, uv, 0.0);
  let charge = select(1.0 - exp(-P.frameDt / 0.12), 1.0, clean);
  textureStore(zoneOut, b, mix(before, sum * (coverage * inv), quick));
  // (A step too weak to feed a roller leaves alone what floats there. In a river one stands
  // around every stone, and the foam behind it would stand there too.)
  let rolls = coverage * smoothstep(0.12, 0.35, next.z);
  textureStore(rollerOut, b, mix(prior, vec4f(next.xy * rolls, next.z * coverage, rolls), select(forget, vec4f(charge), rolls > prior.w)));
}
fn front_roller(uv: vec2f) -> vec3f {
  let r = front_smooth(rollerIn, uv);
  return vec3f(r.xy / max(r.w, 0.01), r.z);
}
fn front_eddy(p: vec2f, velocity: vec2f, time: f32, scale: f32, period: f32) -> f32 {
  let turn = foam_turn(p, velocity, time, scale, period);
  return dot(turn.weights, vec2f(gnoise(turn.a), gnoise(turn.b)));
}

// One cell of the drawn surface: level, depth, the roller's strength and speed.
fn front_face(i: vec2i) -> vec4f {
  let t = texel(i);
  var c = textureLoad(shape, t, 0).xy;
  if (c.y < 0.0) { return vec4f(c.x, -1.0 - c.y, 0.0, 0.0); }
  if (P.fronts == 0u) { return vec4f(c, 0.0, 0.0); }
  var q0 = vec2f(t) + 0.5;
  let uv = q0 / vec2f(P.cells);
  let zn = front_smooth(zoneIn, uv);
  if (zn.w < 0.01) { return vec4f(c, 0.0, 0.0); }
  let height = zn.x / zn.w;
  let facing = zn.yz / zn.w;
  // Where fronts that face different ways meet, leave the surface alone.
  let sure = smoothstep(0.35, 0.7, length(facing)) * smoothstep(0.004, 0.02, height);
  let dir = facing / max(length(facing), 1e-6);
  let roll = front_roller(uv);
  let strength = roll.z * sure * smoothstep(0.005, 0.06, c.y);
  let stone = ledge(i, at(i).w);
  let width = front_width(height, strength);
  // (Only where the water is thin does a stone hold it: one that lies deep
  // below leaves it alone, or there would be a gap in the wave above it.)
  let firm = select(0.0, smoothstep(0.42, 0.2, c.y), stone);
  let lead = width * 0.16 * strength * (1.0 - firm);
  let gap = max(1.2 * P.dx, width / f32(FRONT_TAPS));
  let taps = min(i32(ceil(width / gap)), FRONT_TAPS);
  // It is no straight line: a piece of it runs ahead, the next hangs back.
  let ragged = zn.w * sure * smoothstep(0.1, 0.6, strength) * (1.0 - firm);
  if (ragged > 0.01) {
    let w = place(i);
    let off = (0.24 * width + 0.5 * P.dx) * ragged * (1.3 * front_eddy(w, roll.xy, P.time, 0.42, 1.9) + 0.6 * front_eddy(w, roll.xy, P.time, 1.25, 0.9));
    let moved = q0 + dir * (off / P.dx);
    let there = shape_near(moved);
    if (there.y > DRY) { c = there; q0 = moved; }
  }
  var sum = vec2f(0.0);
  var body = 0.0;
  var overturn = 0.0;
  var done = 0.0;
  var held = c;
  for (var k = 0; k < taps; k++) {
    let near = f32(k) * gap;
    let far = min(near + gap, width);
    let distance = 0.5 * (near + far) - lead;
    let q = shape_near(q0 + dir * (distance / P.dx));
    // (What lies far below the ground here is another water, at the foot of an edge: a front
    // that reached down there would dig a hole into this one.)
    let other = smoothstep(0.1, 0.3, c.x - c.y - q.x - 0.6 * max(distance, 0.0));
    let next = mix(vec2f(q.x, max(q.y, 0.0)), held, max(clamp(-q.y, 0.0, 1.0), other));
    let u = near / width;
    let bell = (held.x - next.x) * (6.75 * u * (1.0 - u) * (1.0 - u));
    body += bell;
    overturn += bell * 1.4 * (1.0 - u);
    held = next;
    let reached = mix(front_profile(far / width), smoothstep(0.0, width, far), 0.68 * strength);
    sum += (reached - done) * held;
    done = reached;
  }
  let fall = c.x - sum.x;
  let drop = mix(fall, min(fall, c.y - sum.y), firm);
  let cut = select(0.0, select(drop - 0.005, drop * drop / 0.02, drop < 0.01), drop > 0.0) * zn.w * sure;
  let core = strength * clamp(body / max(height, 0.05), 0.0, 1.0);
  var surge = 0.0;
  var chop = 0.0;
  if (core > 0.001) {
    let p = place(i);
    let centre = clamp(1.0 - overturn / (1.4 * body), 0.0, 1.0);
    let jump = p + dir * (centre * width - lead);
    surge = front_eddy(jump, roll.xy, P.time, 1.8, 0.95);
    chop = front_eddy(p, roll.xy * foam_TURN_SPEED, P.time, 5.5, foam_TURN_PERIOD);
  }
  let spill = min(max(-fall, 0.0), core * height) * strength * smoothstep(0.0, 0.08, lead / width);
  // The crest of the surf rides high and ragged. A roller that stands in a
  // river has its top where the deep water behind it is, and goes around a
  // stone that stands out of it, not over it.
  let ride = select(min(height, 0.45) * (0.13 + 0.20 * surge + 0.09 * chop), min(height, 0.9) * (0.17 + 0.36 * surge + 0.12 * chop), P.sea > 0u);
  let lift = spill + core * ride * (1.0 - firm);
  let intensity = strength * clamp(overturn / max(height, 0.05), 0.0, 1.0) * max(1.0 + 0.55 * surge + 0.62 * chop, 0.0);
  // (A stone keeps its film, if it had one: what is dry stays dry.)
  let shift = select(lift - cut, max(lift - cut, min(FILM, c.y) - c.y), stone);
  // (Nor does a cell that has water leave the surface: this leads down into the ground there.)
  return vec4f(c.x + shift, max(c.y + shift, min(c.y, 0.004)), intensity, select(0.0, length(roll.xy), strength > 0.005));
}
var<workgroup> front_final: array<vec4f, 100>;
@compute @workgroup_size(8, 8)
fn faces(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_id) local: vec3u, @builtin(local_invocation_index) lid: u32) {
  if (due_here(wid.xy).x < 0.0) { return; }
  // Neighbours in texels are neighbours in the world except across the
  // rim, which is never drawn; no special case is needed for it.
  let corner = vec2i(wid.xy * 8u) - 1;
  for (var k = lid; k < 100u; k += 64u) {
    front_final[k] = front_face(window(wrap(corner + vec2i(i32(k % 10u), i32(k / 10u)), P.cells)));
  }
  workgroupBarrier();
  let t = vec2i(wid.xy * 8u + local.xy);
  let centre = (local.y + 1u) * 10u + local.x + 1u;
  let c = front_final[centre];
  var steep = vec2f(0.0);
  for (var y = 0u; y < 3u; y++) {
    for (var x = 0u; x < 3u; x++) {
      // A cell that is not drawn has its ground's height: no slope to take.
      let q = front_final[centre + y * 10u + x - 11u];
      let o = vec2f(f32(x), f32(y)) - 1.0;
      steep += select(0.0, q.x - c.x, q.y > DRY) * o * (2.0 - abs(o.yx));
    }
  }
  steep /= 8.0 * P.dx;
  textureStore(surfOut, t, vec4f(c.x - P.datum, c.y, clamp(steep, vec2f(-2.0), vec2f(2.0))));
  textureStore(edgeOut, t, vec4f(c.zw, 0.0, 0.0));
}
// Coarser levels follow the wet part, so that a bank does not pull the
// water up along the shore.
@compute @workgroup_size(8, 8)
fn reduce(@builtin(global_invocation_id) gid: vec3u) {
  let o = vec2i(gid.xy);
  if (any(o >= vec2i(textureDimensions(mipOut)))) { return; }
  var sum = vec4f(0.0);
  var dry = vec4f(0.0);
  var depth = 0.0;
  var weight = 0.0;
  // (Nor does the water above a fall count beside that at its foot.)
  let far = 1.3 * P.dx * f32(P.cells.x) / f32(textureDimensions(mipIn).x) + select(0.3, 1.3, P.sea > 0u);
  // (Deep water counts before thin, and that before what a shore carries on.)
  var low = 1e9;
  var most = 0;
  for (var k = 0; k < 4; k++) {
    let q = textureLoad(mipIn, o * 2 + vec2i(k & 1, k >> 1), 0);
    let kind = select(0, 1, q.y > 0.0) + select(0, 1, q.y > 0.002) + select(0, 1, q.y > 0.08);
    if (kind > most) { most = kind; low = q.x; } else if (kind == most) { low = min(low, q.x); }
  }
  for (var k = 0; k < 4; k++) {
    let q = textureLoad(mipIn, o * 2 + vec2i(k & 1, k >> 1), 0);
    let w = select(select(0.0, 0.02, q.y > 0.0), 1.0, q.y > 0.002) * select(0.0, 1.0, abs(q.x - low) < far);
    sum += q * w;
    dry += 0.25 * q;
    depth += 0.25 * q.y;
    weight += w;
  }
  // (Only where there is no water at all does the ground count.)
  sum = select(dry, sum / max(weight, 1e-3), weight > 0.0);
  textureStore(mipOut, o, vec4f(sum.x, depth, sum.zw));
}

// ------------------------------------------------------------ foam
fn eddies(p: vec2f, time: f32) -> f32 {
  return gnoise(p * 0.75 + vec2f(time * 0.31, -time * 0.22)) + 0.55 * gnoise(p * 1.7 - vec2f(time * 0.47, time * 0.38)) + 0.3 * gnoise(p * 3.6 + vec2f(-time * 0.8, time * 0.6));
}
// What runs up a beach draws out what floats on it: its tip runs faster than the water
// behind it, and on the way back the lower part does. So its lace lies in streaks there,
// up and down the beach. How far from its place a pattern that begins anew starts: for one
// that is two and a half times as long as wide within reach of the waves, and as it is farther out.
// (The water draws it out further by itself.)
fn laid_out(i: vec2i) -> vec2f {
  if (P.sea == 0u) { return vec2f(0.0); }
  let b = pile_at(i);
  let steep = length(b.zw);
  let share = smoothstep(0.012, 0.035, steep) * (1.0 - smoothstep(0.3, 1.6, b.y));
  if (share <= 0.0) { return vec2f(0.0); }
  let slope = max(steep, 0.03);
  let up = (-b.y - 0.3 * P.swash) / slope;
  let q = up / min((0.25 + 0.55 * P.swash) / slope, 10.0);
  return 0.6 * share * up / sqrt(sqrt(1.0 + q * q * q * q)) * b.zw / steep;
}
// How sure it is that a front runs over the ground with the speed that its step tells, and
// is not one that stands in a stream: past that the water runs faster than any front does
// that comes with it.
fn front_leads(ran: vec2f, vel: vec2f) -> f32 {
  let pace = length(ran);
  return smoothstep(0.4, 1.2, pace) * (1.0 - smoothstep(1.0, 1.4, length(vel) / max(pace, 0.01)));
}
// How what one sees of a cell moves, how its water does, and how much of either counts.
// (lies: how high its surface and its bed lie, over P.datum.)
struct Moves { shown: vec2f, own: vec2f, wet: f32, lies: vec2f }
// mine: over how many seconds it is worked out (x), which copies of the drift begin anew (y).
fn foam_cell(t: vec2i, mine: vec4f) -> Moves {
  let i = window(t);
  let size = vec2f(P.cells);
  let uv = (vec2f(t) + 0.5) / size;
  let rest = textureLoad(base, t, 0);
  let resting = rest_foam(rest.w);
  let murky = mud_here(rest, place(i));
  let surf = surf_at(t);
  let still = foam_around(i, vec4f(max(resting, surf.x), max(0.5 * resting, 0.9 * min(surf.x * surf.x, 1.0)), stirred_in(surf_silt(surf.z, max(rest.y - rest.x, 0.0)), murky), max(0.5 * resting, surf.y)));
  if (fresh(i)) {
    textureStore(foam1, t, still);
    textureStore(drift1, t, drift_around(i, unpack_flow(rest.z).xyxy * P.phases.xxyy + laid_out(i).xyxy));
    let runs = unpack_flow(rest.z);
    textureStore(flowOut, t, vec4f(runs, 0.0, 0.0));
    let there = at(i);
    return Moves(runs, runs, smoothstep(DRY, 0.004, there.x), vec2f(there.x + there.w, there.w) - P.datum);
  }
  let C = at(i);
  let E = at(i + vec2i(1, 0));
  let W = at(i + vec2i(-1, 0));
  let So = at(i + vec2i(0, 1));
  let No = at(i + vec2i(0, -1));
  let dt = mine.x;
  let vel = 0.5 * vec2f(W.y + C.y, No.z + C.z);
  let h = C.x;
  let speed = length(vel);

  // How fast the surface rises against the local wave speed tells bores
  // from swell.
  let rise = -(face_depth(C, E, C.y) * C.y - face_depth(W, C, W.y) * W.y
             + face_depth(C, So, C.z) * C.z - face_depth(No, C, No.z) * No.z) / P.dx;
  let celerity = sqrt(P.g * max(h, 0.03));
  let z = C.x + C.w;
  let zx = select(z, E.x + E.w, E.x > DRY) - select(z, W.x + W.w, W.x > DRY);
  let zz = select(z, So.x + So.w, So.x > DRY) - select(z, No.x + No.w, No.x > DRY);
  let steep = length(vec2f(zx, zz)) / (2.0 * P.dx);
  let soft = sqrt(front_blunt());
  // (A step that is low against the water it runs over stays glassy. Its front
  // is some five cells long: momentum in flow-wgsl.js sees to that.)
  let uphill = vec2i(round(3.0 * vec2f(zx, zz) / max(length(vec2f(zx, zz)), 1e-5)));
  let behind = at(i + uphill);
  let before = at(i - uphill);
  // A small one breaks without taking air in: its own skin holds it.
  let high = max(behind.x + behind.w - before.x - before.w, 0.0);
  let step = high / max(before.x, 0.01);
  // (And a wave of the sea not before it is as far.)
  let curling = curl_at(place(i));
  let breaking = curling.x * smoothstep(0.10 * soft, 0.36 * soft, rise / celerity) * smoothstep(0.10 * soft, 0.34 * soft, steep) * smoothstep(0.004, 0.03, h) * smoothstep(0.24, 0.62, step) * smoothstep(0.012, 0.05, high);
  // A jump that stands still in a running stream: fast shallow water climbs
  // its own surface. Nothing rises there, and it still boils. (Not much
  // faster than its waves it only swings up and down, clear as glass.)
  let ahead = vel / max(speed, 0.05);
  let climb = dot(vec2f(zx, zz), ahead) / (2.0 * P.dx);
  let above = at(i - vec2i(round(ahead * 2.0)));
  let swift = max(length(above.yz) / sqrt(P.g * max(above.x, 0.02)), speed / celerity);
  // White water comes in bursts, a hand to an arm across, that change
  // several times a second; an even supply would paint a white strip.
  let p = place(i);
  let burst = 1.6 * smoothstep(-0.25, 0.55, gnoise(p * 2.6 - vel * P.time * 1.3) + 0.6 * gnoise(p * 1.1 + vec2f(P.time * 0.8, -P.time * 0.6)));
  var standing = burst * smoothstep(0.06, 0.24, climb) * smoothstep(1.15, 1.6, swift) * smoothstep(0.04, 0.12, h) * smoothstep(0.45, 1.1, speed);
  // The crests of standing waves that are too steep to stand.
  standing = max(standing, burst * smoothstep(0.24, 0.44, front_smooth(trainIn, uv).y));
  // (Nor does the back of a wave of the sea that has yet to break.)
  standing *= curling.x;
  // Down a steep bed water churns so hard that its surface cannot keep the
  // air out: white all over, whatever its shape. How hard, says the drag of
  // the bed on it (its shear velocity).
  // (No bed is equally rough: here a stone just under the surface tears it
  // open, there it runs whole, and behind each lies a streak of its own.)
  let loose = rest.w < 0.0 && rest_loose(rest.w);
  var uneven = max(1.0 + 0.9 * gnoise(p * 0.5) + 0.5 * gnoise(p * 1.4 + 7.0), 0.1);
  if (loose) { uneven = torn_open(p, P.dx); }
  let shear = sqrt(P.g) * rest_drag(rest.w) * speed / pow(max(h, 0.02), 1.0 / 6.0) * uneven;
  let churn = (0.35 + 0.65 * burst) * smoothstep(0.42, 1.0, shear) * smoothstep(0.015, 0.08, h);
  // Thrown against something solid. The wall's direction comes from all
  // the ground around that stands out of the water, and the speed from the
  // water some way off: along a bank that crosses the grid at an angle
  // every other cell looks like a wall, and nothing is thrown at it.
  var wall = vec2f(0.0);
  var block = vec2f(0.0);
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      if (x == 0 && y == 0) { continue; }
      let o = vec2f(f32(x), f32(y));
      let ground = at(i + vec2i(x, y)).w;
      wall += o / dot(o, o) * smoothstep(0.02, 0.12, ground - z);
      block += o / dot(o, o) * blocks_wave(ground - C.w, h);
    }
  }
  let rf = front_smooth(raftIn, uv);
  let coming = rf.xy / max(rf.z, 1e-3);
  let into = dot(coming, wall) / max(length(wall), 1e-3) * smoothstep(0.3, 1.2, length(wall));
  let slam = burst * smoothstep(0.35, 1.3, into) * smoothstep(0.015, 0.08, h);
  // Thin water shot over a lip and falling onto the water below.
  let over = max(max(select(-1e4, W.w + W.x, W.x > DRY), select(-1e4, E.w + E.x, E.x > DRY)),
                 max(select(-1e4, So.w + So.x, So.x > DRY), select(-1e4, No.w + No.x, No.x > DRY)));
  let plunge = (0.4 + 0.6 * burst) * smoothstep(0.12, 0.5, over - z) * smoothstep(0.03, 0.12, h);
  // Water that falls in drives the surface away from where it lands
  // (mist-wgsl.js), faster than the water below it moves.
  let qx = vec2f(f32(BLOCK) / size.x, 0.0);
  let qz = vec2f(0.0, f32(BLOCK) / size.y);
  var push = -vec2f(front_smooth(veilIn, uv + qx).w - front_smooth(veilIn, uv - qx).w, front_smooth(veilIn, uv + qz).w - front_smooth(veilIn, uv - qz).w)
           / (2.0 * f32(BLOCK) * P.dx) * smoothstep(0.02, 0.15, h);
  // (But not the water above the edge it falls from, which has it a metre or less away.)
  var lands = rf.w;
  if (lands > 0.02 || dot(push, push) > 4e-4) {
    var below = 1.0;
    for (var k = 0; k < 8; k++) {
      let way = select(vec2f(1.0, 0.0), vec2f(0.0, 1.0), (k & 2) != 0) * f32(1 - 2 * (k & 1));
      let n = at(i + vec2i(way) * select(4, 8, k > 3));
      let over = vec2f(n.x + n.w - z, n.w - C.w);
      below *= one_water(min(over, vec2f(0.0)));
      // (And along the foot of the wall, not into it.)
      push -= way * max(dot(push, way), 0.0) * (1.0 - one_water(max(over, vec2f(0.0)))) * select(1.0, 0.5, k > 3);
    }
    push *= below;
    lands *= below;
  }
  // What comes down through the air (falls-wgsl.js), by the power it lands
  // with: how much a litre gets is a matter of how far it fell.
  let pour = (0.45 + 0.55 * burst) * (1.0 - exp(-0.32 * lands)) * smoothstep(0.01, 0.06, h);
  // The advancing wet edge.
  let dryNear = f32(E.x < DRY) + f32(W.x < DRY) + f32(So.x < DRY) + f32(No.x < DRY);
  // (Dust and straw make froth of the edge of a flood.)
  // (And what floats on the sea is faster than the water under it: it gathers there, as
  // long as the edge moves on.)
  // (All that is of the sea here goes as far up as its waves do, and not where another
  // water runs: a brook that crosses the beach is fresh, and has no foam along its banks.)
  var sea = select(0.0, 1.0 - smoothstep(1.0, 1.5, (C.w - P.tide) / max(P.swash, 0.1)), P.sea > 0u);
  if (sea > 0.0) {
    var others = 0.0;
    for (var k = 0; k < 9; k++) {
      let a = 0.7854 * f32(k);
      let o = select(vec2i(round(vec2f(cos(a), sin(a)) * 4.0)), vec2i(0), k == 8);
      let body = rest_body(textureLoad(base, texel(i + o), 0).w);
      others += select(0.0, 1.0, body != 0u && body != P.sea);
    }
    sea *= 1.0 - smoothstep(0.0, 4.0, others);
  }
  let slow = mix(1.0, 0.4, sea);
  let tip = select(0.0, smoothstep(0.25 * slow, 0.9 * slow, speed) * smoothstep(0.015 * slow, 0.1 * slow, rise), dryNear > 0.5 && h > DRY) * select(mix(1.0, 1.5, sea), 5.0, loose);
  let curl = abs((E.z - W.z) - (So.y - No.y)) / (2.0 * P.dx);

  if (dot(push, push) > 4e-4) {
    // The push does not run smoothly: eddies as wide as an arm roll along in it.
    let e = 0.12;
    let stir = vec2f(eddies(p + vec2f(0.0, e), P.time) - eddies(p - vec2f(0.0, e), P.time), eddies(p - vec2f(e, 0.0), P.time) - eddies(p + vec2f(e, 0.0), P.time)) / (2.0 * e);
    push += stir * min(length(push), 1.2) * 0.75;
  }
  let waves = swell_at(t, i);
  let surface = vel * (1.0 + 0.12 * breaking) + push + waves.w * waves.yz;
  let cell = P.dx * size;
  let came = uv - surface * dt / cell;
  var f = sample_sharp(foam0, came, size);
  // (Never less silt or mud than around there: at the edge of a cloud of silt
  // it would be less than none, and that is mud.)
  let around = textureGather(2, foam0, smp, came);
  f.z = clamp(f.z, min(min(around.x, around.y), min(around.z, around.w)), max(max(around.x, around.y), max(around.z, around.w)));
  // (Less than nothing is mud, too fine to settle: it thins out as it goes.)
  let mud = max(clamp(-f.z, 0.0, 16.0) * exp(-dt / 60.0), murky);
  f = max(f, vec4f(0.0));

  let face = textureLoad(edgeIn, t, 0).xy;
  // (Where a roller was a moment ago. One that stands in a river leaves nothing behind: the
  // water runs through it and takes its foam along.)
  // (It goes over into nothing beyond the block where it was found. To ask that block alone put a
  // step into what is shown of the current.)
  var trail = vec3f(0.0);
  if (P.fronts > 0u) {
    let r = front_smooth(rollerIn, uv);
    let ran = r.xy / max(r.w, 0.004);
    trail = vec3f(ran, smoothstep(-4.6, -0.7, log(max(r.w, 1e-4))) * front_leads(ran, vel));
  }
  var direct = breaking;
  var carry = vec2f(0.0);
  var follow = 0.0;
  var rolling = 0.0;
  if (face.y > 0.0 && h > DRY) {
    let roll = front_roller(uv);
    let leads = front_leads(roll.xy, vel);
    carry = mix(0.3 * vel, roll.xy, leads);
    // (All of it at one speed: where that differs from place to place, what
    // is churned is drawn out into threads from its toe to its crest.)
    // (One that stands in a river tumbles where it is; what lies beside it runs on.)
    rolling = smoothstep(0.0, 0.15, roll.z) * mix(smoothstep(0.05, 0.3, face.x), 1.0, leads);
    follow = 0.85 * smoothstep(0.0, 0.45, face.x);
    // The top of the roller runs over the returning current and brings its
    // foam along; the air and silt under it follow the water.
    f.x = mix(f.x, textureSampleLevel(foam0, smp, uv - carry * dt / cell, 0.0).x, follow);
    direct *= 1.0 - smoothstep(0.0, 0.65, roll.z) * smoothstep(0.005, 0.06, h);
    // Its crest is closed white, its toe in tongues; and churned from the
    // first moment, not foam that floats there.
    // (Bubbles in fresh water are large, and gone from it sooner.)
    let capacity = vec3f(2.2 * P.foamGain, select(0.7, 0.9, P.sea > 0u), 1.15) * smoothstep(0.04, 0.55, face.x);
    let fill = max(capacity - f.xyw, vec3f(0.0)) * (1.0 - exp(-dt / 0.05));
    f = vec4f(f.xy + fill.xy, f.z, f.w + fill.z);
  }
  // Where the lip of a wave came down all is white at once. As it runs on some
  // places along it stay fuller than others: so what it leaves lies in ropes,
  // that reach back from it the way it came, with torn lace between them.
  if (curling.y > 0.0) {
    let lumps = 1.0 + 0.5 * gnoise(p * 1.3 - vel * P.time) + 0.35 * gnoise(p * 3.7 + vec2f(0.0, P.time));
    let between = max(length(curling.zw), 0.02);
    let s = dot(p, vec2f(-curling.w, curling.z)) / between;
    let rope = smoothstep(0.1, 0.8, max(1.0 - 2.4 * abs(gnoise(vec2f(s / 1.1, P.time / 1.9))), 0.85 - 2.0 * abs(gnoise(vec2f(s / 0.45 + 31.0, P.time / 1.1)))));
    // (The bubbles that it drove down lie in clouds, a pace or two wide.)
    let clouds = max(0.75 + 0.9 * gnoise(p * 0.62 + vec2f(0.4 * P.time, 0.0)) + 0.4 * gnoise(p * 1.7), 0.15);
    let much = vec3f(mix(between, 1.0, rope) * lumps, mix(0.6, 1.0, rope) * clouds, mix(0.5, 1.0, max(rope, 2.0 * between - 0.2)) * lumps);
    let fill = max(vec3f(2.2 * P.foamGain, 1.1, 0.85) * curling.y * much - f.xyw, vec3f(0.0)) * (1.0 - exp(-dt / 0.035));
    f = vec4f(f.xy + fill.xy, f.z, f.w + fill.z);
  }
  // A wave that runs into something solid has nowhere to go but up: the water
  // there rises all at once (and does not where a river leans on a stone or a
  // swell climbs it). It strikes as fast as such a wave runs, with a step as
  // high as the level rises while the front goes by.
  var struck = 0.0;
  if (rise > 0.15 && dot(wall, wall) + dot(block, block) > 0.09) {
    // What stands up from the bed in the way of the whole wave ...
    let upright = length(block) > length(wall);
    let to = select(wall, block, upright);
    let n = to / length(to);
    let behind = at(i - vec2i(round(n * 4.0)));
    // ... or the side of a rock that it climbs, and not a beach.
    let climbs = (at(i + vec2i(round(n * 2.0))).w - behind.w) / (6.0 * P.dx);
    let runs = max(dot(behind.yz, n), 0.0) + sqrt(P.g * max(behind.x, 0.03));
    struck = runs * smoothstep(0.3, 1.2, length(to)) * select(smoothstep(0.3, 0.7, climbs), 1.0, upright)
           * smoothstep(0.07, 0.24, 3.0 * P.dx * rise / runs) * smoothstep(0.08, 0.4, dot(behind.yz, n)) * smoothstep(0.02, 0.1, h);
  }
  // Floating foam gathers where the flow converges.
  let div = (C.y - W.y + C.z - No.z) / P.dx;
  // (Where it is drawn out it thins, but less so in what runs up a beach: that is
  // full of air, and goes on making foam of it. And behind great breakers it lies so thick
  // that it stays closed as far as the water is less than knee deep.)
  let sheet = sea * smoothstep(mix(0.30, 0.9, 2.0 * P.feeds), mix(0.12, 0.35, 2.0 * P.feeds), h);
  f.x *= 1.0 - (1.0 - follow) * clamp(div * dt, -0.10, 0.10) * smoothstep(0.0, 0.01, h) * select(1.0, 1.0 - 0.7 * sheet, div > 0.0);
  // What runs up a beach turns over all the time and takes air in: it is white from its
  // edge back to the sea, as long as it runs. (Seen from above in films: denser towards
  // the edge, and still half white where it turns round.)
  if (sea > 0.0) {
    let bed = pile_at(i).zw;
    let climbs = length(bed);
    let runs = dot(vel, bed) / max(climbs, 0.01) * smoothstep(0.012, 0.035, climbs);
    let goes = sea * smoothstep(0.3, 1.3, runs) * smoothstep(0.35, 0.18, h) * smoothstep(0.003, 0.012, h);
    // (Some paces of it are full, the next are nearly bare: no wave comes in the same all along.)
    let lumps = clamp(1.0 + 1.1 * gnoise(p * 0.21 + vec2f(0.13 * P.time, -0.09 * P.time)) + 0.5 * gnoise(p * 0.8 + vec2f(0.0, 0.3 * P.time)) + 0.4 * gnoise(p * 2.7 - vec2f(0.5 * P.time, 0.0)), 0.3, 1.45);
    f.x += max(1.3 * P.foamGain * lumps - f.x, 0.0) * (1.0 - exp(-3.5 * goes * dt));
  }
  f.x += ((direct * 9.0 + standing * 3.4 + plunge * 5.0 + pour * 5.0 + churn * 2.4) * P.foamGain + slam * 2.2 + tip * 1.6) * dt;
  f.y += (direct * 5.0 + standing * 2.6 + plunge * 5.0 + slam * 1.5 + pour * 7.0 + churn * 3.0) * dt;
  // Over sand a thin fast current is cloudy; the gravel of a stream is not.
  f.z += smoothstep(0.35, 1.5, speed) * smoothstep(0.6, 0.03, h) * smoothstep(DRY, 0.01, h) * 1.1 * min(4.0 * P.sand, 1.0) * dt;
  // A roller digs into the sand below it, less the deeper it is.
  f.z += (direct * 3.0 + face.x * 2.2) * exp(-h / max(P.sand, 0.01)) * dt;
  f.w += (direct * 5.0 + standing * 2.5 + plunge * 4.0 + slam * 2.0 + pour * 8.0 + churn * 2.6 + 0.35 * smoothstep(0.6, 3.0, curl) + face.x * 3.0) * dt;
  // What was thrown up comes down again and takes air along.
  f += vec4f(12.0 * P.foamGain, 3.5, 0.0, 14.0) * min(struck, 1.5) * dt;

  for (var k = 0u; k < P.impulses; k++) {
    let a = V.push[k * 2u];
    let b = V.push[k * 2u + 1u];
    let d = p - a.xy;
    let r2 = dot(d, d) / max(a.z * a.z, 1e-4);
    // (Bubbles in the water, that rise and are gone; little of it is foam.)
    if (r2 < 6.0 && h > 0.002) { let w = exp(-r2) * b.w; f.x += 0.4 * w; f.y += w; f.w += w; }
  }
  for (var k = 0u; k < P.bodies; k++) {
    // Something that ploughs through froths the water on the side it pushes
    // against, once the hill of water there topples (a metre a second and
    // more). A long hull parts it instead.
    let a = V.body[k * 3u];
    let b = V.body[k * 3u + 1u];
    let c = V.body[k * 3u + 2u];
    let away = p - a.xy;
    let half = max(b.zw, vec2f(0.4 * P.dx));
    if (dot(away, away) > dot(half, half) + 2.0 * length(half) + 1.0 || h < 0.02 || a.z > z) { continue; }
    let q = vec2f(dot(away, c.xy), dot(away, vec2f(-c.y, c.x)));
    let run = b.xy - vel;
    let own = vec2f(dot(run, c.xy), dot(run, vec2f(-c.y, c.x))) * min(1.2 * half.yx / half, vec2f(1.0));
    let hit = max(dot(own, normalize(q / (half * half) + vec2f(1e-5))), 0.0);
    let gap = length(max(abs(q) - half, vec2f(0.0)));
    let wide = 0.10 + 0.05 * hit;
    let work = exp(-gap * gap / (wide * wide)) * smoothstep(0.9, 2.6, hit) * c.w;
    f.x += work * 1.7 * dt;
    f.y += work * 3.0 * dt;
    f.w += work * 4.0 * dt;
  }

  // Thick foam falls together within a second or two; the lace it leaves
  // lasts for much longer, and longest on the water of a flood, that is
  // full of what the land gave it. Residue on the ground goes sooner; but
  // the lace of a swash lasts while the sheet under it runs up and back.
  // (Within a second or two after it has stopped running up half of it is gone, and what the
  // edge has pushed together stands out as a bright line.)
  let pace = 5.5 / P.foamLife * mix(mix(2.2, 1.0, smoothstep(0.0, 0.05, h)), mix(mix(1.8, select(1.25, 0.4, dryNear > 0.5), smoothstep(0.001, 0.008, h)), 1.0, smoothstep(0.03, 0.2, h)), sea);
  f.x = min(f.x, 2.0);
  // (And the finer bubbles of the sea hold on to each other for longer.)
  f.x = f.x * exp(-dt * pace * (mix(mix(0.11, 0.075, sea), 0.03, min(mud, 1.0)) + mix(0.45, 0.32, sea) * f.x)) - 0.012 * dt;
  // (Bubbles are finer in salt water, and stay down for longer.)
  // (Out of a film a hand deep it is gone at once. In the sea all that comes up is
  // foam then: that is what keeps a sheet white that runs up a beach.)
  // (Behind a great breaker, that drives them down deep, they go on coming up for seconds.)
  let rises = 0.25 * max(1.0 / (h + 0.01) - 8.0, 0.0);
  f.x = min(f.x + 1.5 * sea * P.foamGain * min(f.y, 1.5) * (1.0 - exp(-dt * (rises + P.feeds * (0.22 + 0.35 * min(f.y, 1.5))))), 2.0);
  // (The bubbles of fresh water are large ones, those of the sea fine: large ones rise by a
  // forearm a second, so a brook is clear again a step or two on, and a deep pool stays milky.)
  f.y = min(f.y, 1.5) * exp(-dt * (mix(clamp(0.22 / (h + 0.05), 0.2, 2.5), 0.22 + 0.35 * f.y, sea) + rises));
  // (Down to what the surf there keeps stirred up at all times.)
  let deep = smoothstep(0.02, 0.5, h);
  f.z = mix(max(still.z, 0.0) * deep, min(f.z, 1.0), exp(-dt / mix(1.2, select(5.0, 8.0 + 4.0 * P.sand, P.sand > 0.0), deep)));
  // (Water that runs faster and faster, down a tongue or over a stone, is drawn out: what
  // was wild in it lies down, and it comes there as smooth as glass, with what floats on it in
  // threads along its way.)
  let after = at(i + vec2i(round(ahead * 2.0)));
  let gains = select(0.0, max(length(after.yz) - length(above.yz), 0.0) / (4.0 * P.dx), min(after.x, above.x) > DRY) * smoothstep(0.4, 1.0, speed);
  f.w = min(f.w, 1.2) * exp(-dt * (1.0 / mix(1.4, 0.95, sea) + 1.6 * min(gains, 6.0) * (1.0 - sea)));
  f = max(f, vec4f(0.0));
  f.z = stirred_in(f.z, mud);

  // Inside stones the foam goes on as it is around them, up to the contact line.
  let solid = textureLoad(shape, t, 0).y < 0.0;
  if (solid) {
    var around = vec4f(0.0);
    var weight = 0.0;
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let w = select(0.02, 1.0, at(i + vec2i(x, y)).x > DRY);
        around += textureLoad(foam0, texel(i + vec2i(x, y)), 0) * w;
        weight += w;
      }
    }
    f = around / weight;
  }
  let led = max(1.0 - inset(i) / P.rim, rest_hold(rest.w));
  if (led > 0.0) { f = mix(f, still, led * (1.0 - exp(-dt * 3.0))); }
  textureStore(foam1, t, halves_kept(f, by_chance(P.origin + i, P.time)));
  // The surface runs on a little way into the bank and into stones; so
  // does its motion, or a rim of glass would lie around every stone.
  // Where a wave breaks one sees its roller, which runs with it and not with
  // the water below: moved with that, what is churned would be drawn out
  // into threads from its toe to its crest.
  // (And everywhere it is smoothed a little: what is carried for
  // half a second by speeds that differ from cell to cell comes out as
  // threads and curls, like paint. But no more than that, or foam slides over
  // the water: check-water-foam.js measures it.)
  let along = max(max(smoothstep(DRY, 0.004, h), f32(solid)), smoothstep(0.5, 0.9, rf.z)) * smoothstep(0.02, 0.1, rf.z);
  let even = select(0.3, 0.65, solid || h < 0.01);
  // (Where it is deep the waves carry the pattern as well, sea-wgsl.js knows how far: here
  // only what else moves it counts.)
  let own = mix(vel + push + waves.w * (1.0 - caps_at(t, i)) * waves.yz, rf.xy / max(rf.z, 1e-3), even * along);
  let shown = mix(mix(select(own, rf.xy / max(rf.z, 0.25), h < DRY), trail.xy, trail.z), carry, rolling);
  // (More than one: how fast it runs into something solid, for the spray.)
  let hard = max(min(max(max(breaking, standing), 0.8 * slam), 1.0), select(0.0, 1.0 + struck, struck > 0.02));
  textureStore(flowOut, t, vec4f(shown, face.x, hard));

  // The pattern moves as a raft: with the water smoothed over a few
  // decimetres. Dry ground keeps its pattern, so stranded foam stays put.
  let raftVel = foam_raft_goes(surface, rf.xy / max(rf.z, 1e-3), along);
  // (A front takes its foam along but leaves the pattern behind: what it
  // churns has one of its own, and carried with it this one would be drawn
  // out into threads where the front lets go of it.)
  let drifting = raftVel;
  let upstream = uv - drifting * dt / cell;
  let reach = max(foam_drift_reach(dt), P.dx);
  let o = reach / cell;
  let c = textureSampleLevel(drift0, smp, upstream, 0.0);
  let de = mix(c, textureSampleLevel(drift0, smp, upstream + vec2f(o.x, 0.0), 0.0), smoothstep(DRY, 0.004, E.x));
  let dw = mix(c, textureSampleLevel(drift0, smp, upstream - vec2f(o.x, 0.0), 0.0), smoothstep(DRY, 0.004, W.x));
  let ds = mix(c, textureSampleLevel(drift0, smp, upstream + vec2f(0.0, o.y), 0.0), smoothstep(DRY, 0.004, So.x));
  let dn = mix(c, textureSampleLevel(drift0, smp, upstream - vec2f(0.0, o.y), 0.0), smoothstep(DRY, 0.004, No.x));
  // (By the second, not by the frame: where the step is shorter than a cell
  // it gives way by less, and with the clock at rest not at all.)
  let part = foam_drift_reach(dt) / reach;
  let d = mix(c, foam_drift_relax(c, de, dw, ds, dn, reach), part * part) + vec4f(drifting, drifting) * dt;
  // A copy that starts over begins as far back as it will come in half its
  // turn. (Among waves that is not far: they carry it to and fro.)
  let anew = u32(mine.y);
  let again = vec4<bool>(vec2<bool>((anew & 1u) != 0u), vec2<bool>((anew & 2u) != 0u));
  var begins = drifting.xyxy * P.phases.xxyy * select(1.0, 0.3, P.sand > 0.0);
  if (any(again)) { begins += laid_out(i).xyxy; }
  // (Some metres in half floats go by steps of millimetres, and what water runs in a frame is no
  // more. With the rest cut off each time the foam of a beach fell behind: at 120 frames a second
  // it went at .7 of the water's speed, and check-water-foam.js saw it only there.)
  textureStore(drift1, t, halves_kept(clamp(select(d, begins, again), vec4f(-60.0), vec4f(60.0)), P.turn));
  return Moves(shown, vel, smoothstep(DRY, 0.004, h), vec2f(z, C.w) - P.datum);
}
var<workgroup> foam_moves: array<vec4f, 64>;
var<workgroup> foam_wet: array<vec3f, 64>;
@compute @workgroup_size(8, 8)
fn foam(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_id) local: vec3u, @builtin(local_invocation_index) lid: u32) {
  let mine = due_here(wid.xy);
  if (mine.x < 0.0) { return; }
  let m = foam_cell(vec2i(wid.xy * 8u + local.xy), mine);
  foam_moves[lid] = vec4f(m.shown, m.own);
  foam_wet[lid] = vec3f(m.lies, m.wet);
  workgroupBarrier();
  // What moves in each block of cells, for the raft. (With a fall in it: what moves above.)
  const across = 8u / BLOCK;
  if (lid >= across * across) { return; }
  let b = vec2u(lid % across, lid / across);
  var high = vec2f(-1e9);
  for (var k = 0u; k < BLOCK * BLOCK; k++) {
    let c = b * BLOCK + vec2u(k % BLOCK, k / BLOCK);
    let there = foam_wet[c.y * 8u + c.x];
    if (there.z > 0.0 && there.x > high.x) { high = there.xy; }
  }
  var sum = vec4f(0.0);
  var lies = vec2f(0.0);
  var wet = 0.0;
  var count = 0.0;
  for (var k = 0u; k < BLOCK * BLOCK; k++) {
    let c = b * BLOCK + vec2u(k % BLOCK, k / BLOCK);
    let there = foam_wet[c.y * 8u + c.x];
    let w = there.z * one_water(high - there.xy);
    sum += w * foam_moves[c.y * 8u + c.x];
    lies += w * there.xy;
    wet += there.z;
    count += w;
  }
  let each = 1.0 / max(count, 1e-6);
  let share = wet / f32(BLOCK * BLOCK);
  let block = vec2i(wid.xy * across + b);
  // (Below a roller it is the water's own speed that counts.)
  let below = front_smooth(rollerIn, (vec2f(block) + 0.5) * f32(BLOCK) / vec2f(P.cells)).w > 0.008;
  textureStore(meansOut, block, vec4u(pack2x16float(select(sum.xy, sum.zw, below) * each * share), pack2x16float(lies * each), bitcast<u32>(share), 0u));
}

// What is whipped (churn-wgsl.js) goes with the water for less than a second, in two copies.
// How far what is in a cell now has come since the middle of the turn of each: followed back
// with the speed half-way. With that at its end alone, which differs from cell to cell, a
// copy would be drawn out into bars where fast water runs into slow. (Speeds smoothed over
// a cell or two, for the same reason.)
fn goes_there(uv: vec2f) -> vec2f {
  let o = 0.5 / vec2f(P.cells);
  return 0.25 * (textureSampleLevel(flowIn, smp, uv - o, 0.0).xy + textureSampleLevel(flowIn, smp, uv + o, 0.0).xy
    + textureSampleLevel(flowIn, smp, uv + vec2f(o.x, -o.y), 0.0).xy + textureSampleLevel(flowIn, smp, uv + vec2f(-o.x, o.y), 0.0).xy);
}
@compute @workgroup_size(8, 8)
fn carry(@builtin(workgroup_id) wid: vec3u, @builtin(global_invocation_id) gid: vec3u) {
  if (due_here(wid.xy).x < 0.0) { return; }
  let t = vec2i(gid.xy);
  let uv = (vec2f(t) + 0.5) / vec2f(P.cells);
  let half_ = 0.5 * goes_there(uv) / (P.dx * vec2f(P.cells));
  textureStore(cameOut, t, vec4f(P.ages.x * goes_there(uv - P.ages.x * half_), P.ages.y * goes_there(uv - P.ages.y * half_)));
}

// Velocity of the foam raft per block of cells: the mean of the water's,
// weighted by how wet each cell is, blurred over the blocks around as far as they are
// one water with this one.
@compute @workgroup_size(8, 8)
fn raft(@builtin(global_invocation_id) gid: vec3u) {
  let blocks = P.cells / i32(BLOCK);
  let side = i32(BLOCK);
  let b = vec2i(gid.xy);
  if (any(b >= blocks)) { return; }
  let mine = textureLoad(meansIn, b, 0);
  var r = vec3f(0.0);
  var count = 0.0;
  for (var k = 0; k < 9; k++) {
    let o = vec2i(k % 3, k / 3) - 1;
    let m = textureLoad(meansIn, wrap(b + o, blocks), 0);
    var w = f32((2 - abs(o.x)) * (2 - abs(o.y)));
    if (mine.z != 0u && m.z != 0u) { w *= one_water(unpack2x16float(m.y) - unpack2x16float(mine.y)); }
    r += w * vec3f(unpack2x16float(m.x), bitcast<f32>(m.z));
    count += w;
  }
  r /= count;
  // The power of falling water, over density, per square metre (m3/s3).
  let k = u32(b.x + b.y * blocks.x);
  let side2 = f32(side) * P.dx;
  let sum = f32(atomicLoad(&landed[k]));
  let power = sum / (4096.0 * side2 * side2);
  atomicStore(&landed[k], 0u);
  // The second half of the list: how far it fell, for the mist (in 1/64 m).
  let high = k + u32(blocks.x * blocks.y);
  atomicStore(&landed[high], u32(4096.0 * f32(atomicLoad(&landed[high])) / max(sum, 1.0)));
  // (What is seen of the flow follows the raft and the raft what is seen: by
  // time, or it would be another at another frame rate.)
  let was = select(textureLoad(raftIn, b, 0), vec4f(r, 0.0), fresh(window(b * side)));
  textureStore(raftOut, b, mix(was, vec4f(r, power), 1.0 - exp(-P.frameDt * vec4f(80.0, 80.0, 80.0, 6.0))));
}

// ------------------------------------------------------------ wet ground
// Water in the pores darkens the ground for minutes; the film on top, which
// shines, runs off in seconds; foam that the water leaves behind lies and
// pops. On what is steep a line falls slowly from where the water last
// reached.
@compute @workgroup_size(8, 8)
fn damp(@builtin(workgroup_id) wid: vec3u, @builtin(global_invocation_id) gid: vec3u) {
  let dt = due_here(wid.xy).x;
  if (dt < 0.0) { return; }
  let t = vec2i(gid.xy);
  let i = window(t);
  let C = at(i);
  let shown = textureLoad(shape, t, 0).xy;
  let rest = textureLoad(base, t, 0);
  // Mud stays wet for long.
  let bottom = select(0.0, RUN_DRY, rest_dried(rest.w));
  if (fresh(i)) {
    // As if the water had been here for long: a hand's breadth above it is
    // damp, and a beach as far as its waves run up.
    let level = select(P.tide, rest.y, rest.y > NOWHERE || P.sea == 0u);
    let above = C.w - level;
    let near = max(select(0.0, smoothstep(0.07, 0.0, above), abs(above) < 90.0), select(0.0, smoothstep(1.3 * P.swash, 0.3 * P.swash, C.w - P.tide), P.sea > 0u));
    textureStore(damp1, t, vec4f(max(near, bottom), select(0.0, 1.0, C.x > DRY), select(vec2f(-60.0), vec2f(level - shown.x, -above), above < 0.9)));
    return;
  }
  var d = textureLoad(damp0, t, 0);
  let v = length(0.5 * (C.yz + vec2f(at(i + vec2i(-1, 0)).y, at(i + vec2i(0, -1)).z)));
  let grain = hash21(vec2f(P.origin + i) * 0.37);
  // (Sand holds it for longer. And low on a beach it is full of water all
  // the time: there the shine stays until the next wave.)
  let beach = P.sea > 0u;
  let chance = by_chance(P.origin + i, P.time);
  // Wet is what the water is drawn over.
  let stands = shown.x - C.w;
  let here = C.x > DRY && stands > SEEN;
  let wet = select(0.0, 1.0, here);
  d.x = max(d.x * exp(-dt / (mix(70.0, 130.0, grain) * select(1.0, 3.0, beach))), max(wet, bottom));
  d.y = max(d.y * exp(-dt / (mix(1.6, 3.4, grain) * select(1.0, mix(2.2, 6.0, smoothstep(0.6 * P.swash, 0.0, C.w - P.tide)), beach))), wet);
  // The line is level across the ground's shape: neighbours are compared at
  // their own height, and only those that the water ever reached count.
  // (Of one that has just come into the square nothing is known: its texel still has what
  // lay at the other side of it. A pond that one walked away from left its bank there, a print
  // on dry land that nobody saw, but that counted as wet ground in sight: sight.js.)
  var line = vec2f(0.0);
  var reached = vec3f(0.0);
  var rises = 0.0;
  var leans = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = texel(i + vec2i(x, y));
      let w = select(textureLoad(damp0, q, 0).w, -60.0, fresh(i + vec2i(x, y)));
      let above = textureLoad(S, q, 0).w - C.w;
      rises = max(rises, above);
      leans = max(leans, abs(above));
      if (w > -50.0) { line += vec2f(w + above, 1.0); }
      if (w >= 0.0) { reached += vec3f(w + above, w, 1.0); }
    }
  }
  // (That is so on stones and steep banks, and there it falls. On a beach it stays where the
  // water got to, and what lies beyond that knows nothing of it.)
  let hangs = smoothstep(0.25, 0.7, leans / P.dx);
  if (d.w > -50.0) { d.w = mix(d.w, line.x / line.y, 1.0 - exp(-13.4 * dt * hangs)); }
  d.w = max(halves_kept(vec4f(d.w - 0.004 * dt * hangs), chance).x, -60.0);
  // (Just beyond where it got to it says how much was missing: the edge of what is wet on
  // a beach would be that of the cells. From there it goes no further, or it would run on
  // over flat ground for ever.)
  if (d.w < 0.0 && reached.z > 0.0) {
    let missing = reached.x / reached.z;
    if (missing > -0.3) { d.w = max(d.w, min(missing, -max(reached.y / reached.z, EDGE))); }
  }
  if (here) {
    // (As high as a wave goes up that strikes something here. Water laps at what stands
    // in it, and runs up there by itself; a beach it only wets as far as it comes.)
    let struck = max(textureLoad(flowIn, t, 0).w - 0.65, 0.0) * step(1.0, textureLoad(flowIn, t, 0).w);
    let steep = smoothstep(0.15, 0.5, rises / P.dx);
    let more = steep * (0.03 + min(v * v / P.g, 0.5)) + min(0.10 * struck * struck, 1.2);
    d.w = max(d.w, max(min(stands, C.x), EDGE) + select(0.0, more, C.x > 0.004));
  } else if (shown.y != 0.0) {
    // (Beside it: how far below this ground its level goes on.)
    d.w = max(d.w, min(stands, -EDGE));
  }
  d.z = select(-60.0, C.w + d.w - shown.x, d.w > -50.0);
  // What stands in the water is wet as far as that, and a little farther.
  if (here || shown.y < 0.0) { d.z = max(d.z, 0.0005); }
  d = vec4f(min(halves_kept(d, chance).xy, vec2f(1.0)), d.zw);
  textureStore(damp1, t, d);
}
`
