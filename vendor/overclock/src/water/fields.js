// The water around the eye, as every material reads it: nested squares, each
// a layer of the same array textures. The first is the live window
// (flow-window.js); the others hold the water at rest, wider and coarser
// (still-window.js), so near and far are one surface from one shader.
//
//   surface  x level above the datum, y depth (0: nothing drawn), z w slope
//   foam     x thickness 0..2, y air in the water, z stirred silt (below nothing: mud), w turbulence
//   drift    how far the foam's pattern has travelled, two phases, metres
//   flow     x y velocity, z strength of a roller, w how hard it breaks (0..1),
//            below nothing how tightly the crests of open waves pack it; in a
//            square at rest z is 1 where the waves of a sea run, which are
//            not in it (`wr_sea`: far-sea-wgsl.js)
//   came     how far the water has come since the middle of the turn of each of
//            two copies of what it carries for less than a second (CARRIED);
//            live windows only
//   damp     what the water did to the ground (surf-wgsl.js); live windows only
//
// Foam, drift, flow and came are layers of one texture, `state`, four for each
// (of the last only two), so that a material spends one binding on all of them.
//
// Each square wraps: the texel of a place is fract(xz / span).
import * as T from "../../three/build/three.webgpu.js"
import {uniform,texture,sampler,vec2} from "../../three/build/three.tsl.js"
import {sharedTexture} from './gpu-kit.js'

export const DRIFT_PERIOD=1.8
// Patterns that drift with the water start over every so often, in two copies
// by turns. (The longer a turn, the more a current draws them out, and what is
// pulled back into shape slides over the water.) Weight of the second copy, and the seconds since the middle of
// each one's turn: halfway, when it shows most, a copy lies as it was made,
// and what a current beside slower water draws out of it shows least.
export function driftClock(time){
  const phase=((time/DRIFT_PERIOD)%1+1)%1
  return [Math.abs(1-2*phase),(phase-.5)*DRIFT_PERIOD,((phase+.5)%1-.5)*DRIFT_PERIOD]
}
// Whipped water (churn-wgsl.js) turns over while it is carried: its copies last so many
// seconds. How long ago the middle of the turn of each was.
export const CARRIED=.45
export function carriedClock(time){
  const phase=((time/CARRIED)%1+1)%1
  return [(phase-.5)*CARRIED,((phase+.5)%1-.5)*CARRIED]
}

const STATES=['foam','drift','flow','came']
export function waterFields(renderer,{cells=512,layers=4,levels=4}={}){
  if(layers>4)throw RangeError('Up to four squares')
  const maps={surface:sharedTexture(renderer,{name:'water surface',width:cells,layers,mips:levels,nearest:true})}
  // (Its sampler reads all the others. Three binds a sampler together with its texture, and a
  // material may bind 24 of those: this one the light on the water needs anyway.)
  maps.state=sharedTexture(renderer,{name:'water state',width:cells,layers:4*STATES.length-2,levelled:true,anisotropy:8})
  maps.damp=sharedTexture(renderer,{name:'water damp',width:cells,layers:2,nearest:true})
  // Column k: the corner of square k in metres, its span, and 0 (not in
  // use), 1 (at rest) or 2 (live).
  const grids=uniform(new T.Matrix4().set(0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0)),datum=uniform(0)
  // Weight of drift phase B, seconds since the middle of phase A and B, the time.
  const clock=uniform(new T.Vector4(...driftClock(0),0))
  // What lies outside every square: level above the datum, depth (0: nothing).
  const beyond=uniform(new T.Vector2())
  // The sea: its level above the datum, how high its waves are (0: none).
  const tide=uniform(new T.Vector2())
  // (A coordinate of our own, or Three asks the mesh for its uv.)
  const nodes=Object.fromEntries(Object.entries(maps).map(([name,m])=>[name,texture(m.map,vec2(0))]))
  return {
    maps,nodes,cells,layers,levels,grids,datum,clock,beyond,tide,smp:sampler(nodes.state),
    bytes:Object.values(maps).reduce((a,m)=>a+m.bytes,0),
    // The views a window writes and reads, for its layer.
    layer(k){
      const state=n=>maps.state.view(4*n+k)
      return {surface:Array.from({length:levels},(_,l)=>maps.surface.view(k,l)),foam:state(0),drift:state(1),flow:state(2),came:k<2?state(3):null,
        damp:k<2?maps.damp.view(k):null}
    },
    // Where a map of a layer lies, for copies.
    spot(name,k){
      const n=STATES.indexOf(name)
      return n<0?{texture:maps[name].texture,origin:[0,0,k]}:{texture:maps.state.texture,origin:[0,0,4*n+k]}
    },
    // The corner of a square in metres, as if it went with the eye evenly (the
    // window under it moves by cells: up to 1.6 % of its width aside), how wide
    // it is, and what is in it: 0 nothing, 1 water at rest, 2 live.
    place(k,x,z,span,state){const e=grids.value.elements;e[k*4]=x;e[k*4+1]=z;e[k*4+2]=span;e[k*4+3]=state},
    tick(time){
      clock.value.set(...driftClock(time),time%3600)
    },
    dispose(){for(const m of Object.values(maps))m.dispose()}
  }
}

// Shader side: which square holds a place, and reading it. `water_read`
// leaves what it found in private variables that the other functions use;
// they take its result as an argument only so that they run after it.
export const readWgsl=/* wgsl */`
// Where the foam, its drift and the flow of the first square lie in their texture.
const water_FOAM: i32 = 0;
const water_DRIFT: i32 = 4;
const water_FLOW: i32 = 8;
const water_CAME: i32 = 12;
// So much of its width a square is short of at each edge: see place() above.
const water_EDGE: f32 = 0.022;
fn water_layer(p: vec2f, grids: mat4x4f) -> i32 {
  for (var c = 0; c < 4; c++) {
    let g = pick_column(grids, c);
    if (g.w <= 0.0) { continue; }
    let q = p - g.xy;
    let m = g.z * water_EDGE;
    if (all(q > vec2f(m)) && all(q < vec2f(g.z - m))) { return c; }
  }
  return -1;
}
// Towards its border a square gives way to the wider one it lies in: how
// much of the wider one shows here.
fn water_wider(p: vec2f, c: i32, grids: mat4x4f) -> f32 {
  if (c < 0 || c > 2) { return 0.0; }
  let w = pick_column(grids, c + 1);
  if (w.w <= 0.0) { return 0.0; }
  let g = pick_column(grids, c);
  let q = min(p - g.xy, g.xy + g.z - p);
  let v = min(p - w.xy, w.xy + w.z - p) - w.z * water_EDGE;
  if (min(v.x, v.y) <= 0.0) { return 0.0; }
  return 1.0 - smoothstep(water_EDGE, 0.12, min(q.x, q.y) / g.z);
}
// One level of detail for a corner of the mesh: level, depth, and whether
// there is water in reach. Only cells that hold water count, so nothing dry
// pulls the surface up or down; a corner just beside water takes the level of
// the cells one farther on, and lies half a cell lower: no water is as far as that,
// and where the ground falls away the last squares would hang over it.
// A film that runs down a wall stands high over the pool at its foot, and a
// corner in it would hold up a sheet of water from the one to the other. The
// pool ends at the wall: such a corner takes the level of the pool. (Not near
// the eye, where the corners are as close as the cells of the live square.)
// Farther out, where cells are wide, so does every corner between the water
// above a fall and that at its foot. Last number: 1 at such a corner.
// (What stands high over the water beside it does so on ground that is higher
// than that, or it is the front of a wave: that may be as steep.)
// Near the eye all of this comes and goes by and by, or a corner would leap to
// the foot of a bank and back with every ripple that runs down it. So a cell counts there as far
// as there is a film in it (\`filmed\`), and what is lowest around a corner goes over from one
// cell to the next.
fn filmed(depth: f32) -> f32 { return smoothstep(0.0, 0.004, depth); }
// How low it lies there, for what is to stand at the foot of something: what is only
// a film does not.
fn hollow_of(level: f32, depth: f32) -> f32 {
  return level + 3.0 * (1.0 - smoothstep(0.04, 0.12, depth)) + 30.0 * (1.0 - smoothstep(0.0, 0.04, depth));
}
fn stands_on(level: f32, depth: f32, foot: f32) -> f32 { return filmed(depth) * smoothstep(-0.1, 0.0, level - depth - foot); }
// How much of a corner goes down to that. over: how much higher it would lie than it may; on: how
// far some of its water stands on higher ground; thin: how deep its shallowest cell is, uneven:
// by how much its cells differ, in cells.
fn sinks(over: f32, on: f32, thin: f32, uneven: f32) -> f32 {
  return (1.0 - smoothstep(0.03, 0.07, thin) * (1.0 - smoothstep(0.8, 1.0, uneven))) * on * smoothstep(0.0, 0.2, over);
}
fn water_corner_at(surfaces: texture_2d_array<f32>, p: vec2f, c: i32, g: vec4f, lod: i32) -> vec4f {
  let size = i32(textureDimensions(surfaces).x) >> u32(lod);
  let cell = g.z / f32(size);
  let q = p / cell - 0.5;
  let i = vec2i(floor(q));
  let f = q - floor(q);
  var level = 0.0;
  var depth = 0.0;
  var weight = 0.0;
  var wet = false;
  let fine = cell <= 0.4;
  var pool = vec3f(1e9, 0.0, 0.0);
  var levels = vec4f(0.0);
  var depths = vec4f(0.0);
  var high = -1e9;
  var least = 1e9;
  var ledge = -1e9;
  var thin = 1e9;
  // The four cells around it, and if they are all dry the sixteen around those.
  for (var k = 0; k < 20; k++) {
    if (k == 4 && weight > 0.0) { wet = true; if (c + lod == 0 || depth > 0.08) { break; } }
    let close = k < 4;
    let o = select(vec2i((k - 4) & 3, (k - 4) >> 2) - 1, vec2i(k & 1, k >> 1), close);
    let s = textureLoad(surfaces, (((i + o) % size) + size) % size, c, lod);
    let far = vec2f(o) - f;
    let share = (1.0 - abs(far.x)) * (1.0 - abs(far.y));
    if (close) { depth += share * s.y; thin = min(thin, s.y); }
    if (s.y > 0.0 && !wet) {
      let w = select(1.0 / (0.1 + dot(far, far)), (share + 1e-4) * select(1.0, filmed(s.y) + 1e-4, fine), close);
      level += w * s.x;
      weight += w;
    }
    if (close && s.y > 0.0) {
      let own = vec4i(k) == vec4i(0, 1, 2, 3);
      high = max(high, s.x); least = min(least, s.x); ledge = max(ledge, s.x - s.y);
      levels = select(levels, vec4f(s.x), own); depths = select(depths, vec4f(s.y), own);
    }
    if (s.y > 0.08 && s.x < pool.x) { pool = vec3f(s.x, far); }
  }
  if (fine) {
    if (!wet) { return vec4f(level / max(weight, 1e-6) - 0.5 * cell, 0.0, select(0.0, 1.0, weight > 0.0), 0.0); }
    level /= weight;
    let low = select(vec4f(1e6), vec4f(hollow_of(levels.x, depths.x), hollow_of(levels.y, depths.y), hollow_of(levels.z, depths.z), hollow_of(levels.w, depths.w)), depths > vec4f(0.0));
    let least_ = min(min(low.x, low.y), min(low.z, low.w));
    let near = exp2(-30.0 * (low - least_));
    let foot = dot(near, levels) / dot(near, vec4f(1.0));
    let away = 1.2 * cell * (0.5 + sqrt(vec4f(f.x * f.x, (1.0 - f.x) * (1.0 - f.x), f.x * f.x, (1.0 - f.x) * (1.0 - f.x)) + vec4f(f.y * f.y, f.y * f.y, (1.0 - f.y) * (1.0 - f.y), (1.0 - f.y) * (1.0 - f.y))));
    let lids = low + away;
    let on = max(max(stands_on(levels.x, depths.x, foot), stands_on(levels.y, depths.y, foot)), max(stands_on(levels.z, depths.z, foot), stands_on(levels.w, depths.w, foot)));
    level = mix(level, foot, sinks(level - min(min(lids.x, lids.y), min(lids.z, lids.w)), on, thin, (high - least - 0.05) / cell));
    return vec4f(level, max(depth, 1e-5), 1.0, 0.0);
  }
  var fall = 0.0;
  // (Where the foot has no depth of its own, only what a shore carries on, it
  // is a fall all the same: then what runs above it counts.)
  let shallow = pool.x > 1e8;
  // (One that has the same water on all sides belongs to that, however near its edge is: or a
  // river would end two cells before its lip.)
  let within_ = thin > 0.05 && high - least < 0.9 * cell + 0.05;
  let stands = !within_ && ledge > select(pool.x, least, shallow) - 0.05;
  if (wet && stands && cell > 0.4 && select(high - pool.x > 0.9 * cell + 0.3, high - least > 1.4 * cell + 0.3, shallow)) {
    var low = 0.0;
    var part = 0.0;
    for (var k = 0; k < 4; k++) {
      let o = vec2i(k & 1, k >> 1);
      let s = textureLoad(surfaces, (((i + o) % size) + size) % size, c, lod);
      let far = vec2f(o) - f;
      if (s.y <= 0.0) { continue; }
      if (shallow) { fall = 1.0; if (s.y < 0.002) { continue; } }
      else if (s.x - pool.x > 0.9 * cell * distance(far, pool.yz) + 0.3) { fall = 1.0; continue; }
      let w = (1.0 - abs(far.x)) * (1.0 - abs(far.y)) + 1e-4;
      low += w * s.x;
      part += w;
    }
    if (fall > 0.0) { level = select(select(pool.x, least, shallow), low / part, part > 0.0) * weight; }
  }
  let over = level - (pool.x + 1.2 * (length(pool.yz) + 0.5) * cell) * weight;
  if (wet && over > 0.0 && stands) { level = pool.x * weight; fall = 1.0; }
  return vec4f(level / max(weight, 1e-6) - select(0.5 * cell, 0.0, wet), select(0.0, max(depth, 1e-5), wet), select(0.0, 1.0, weight > 0.0), fall);
}
// Height above the datum, depth, layer + 1 for a corner of the mesh whose
// squares are 'quad' metres wide; whether it lies between two levels.
// (A corner without water in reach still belongs to a square whose edge is
// wet: it takes the level of the nearest water a coarser level knows of.
// Any other level would raise a sheet of water at that edge.)
fn water_corner_of(surfaces: texture_2d_array<f32>, p: vec2f, quad: f32, c: i32, g: vec4f) -> vec4f {
  let top = i32(textureNumLevels(surfaces)) - 1;
  let lod = clamp(log2(quad * f32(textureDimensions(surfaces).x) / g.z), 0.0, f32(top));
  let k = i32(floor(lod + 0.001));
  let share = select(0.0, lod - f32(k), lod - f32(k) > 0.002);
  var s = vec4f(0.0);
  // (One loop with one call in it: what a shader calls is written out in it
  // at every call, and compiling this one six times over took a second.)
  for (var m = k; m <= top; m++) {
    if (s.z > 0.0 && (m > k + 1 || share == 0.0)) { break; }
    let o = water_corner_at(surfaces, p, c, g, m);
    if (m == k) { s = o; }
    else if (m > k + 1 || share == 0.0) { s = vec4f(o.x, 0.0, o.zw); }
    else if (o.z > 0.0) { s = select(vec4f(o.x, o.y * share, 1.0, o.w), mix(s, o, share), s.z > 0.0); }
  }
  return s;
}
fn water_vertex(surfaces: texture_2d_array<f32>, p: vec2f, quad: f32, grids: mat4x4f, beyond: vec2f) -> vec4f {
  let c = water_layer(p, grids);
  if (c < 0) { return vec4f(beyond, 0.0, 0.0); }
  let w = water_wider(p, c, grids);
  var s = vec4f(0.0);
  for (var j = 0; j < 2; j++) {
    if (j == 1 && w <= 0.0) { break; }
    let o = water_corner_of(surfaces, p, quad, c + j, pick_column(grids, c + j));
    if (j == 0) { s = o; }
    else if ((o.y > 0.0 && s.y > 0.0) || s.z == 0.0) { s = mix(s, o, select(w, 1.0, s.z == 0.0)); }
  }
  return vec4f(s.xy, f32(c) + 1.0, s.w);
}

var<private> wr_surface: vec4f;
var<private> wr_flow: vec4f;
var<private> wr_came: vec4f;
var<private> wr_layer: i32;
var<private> wr_foam: vec4f;
var<private> wr_foamX: vec4f;
var<private> wr_foamZ: vec4f;
var<private> wr_drift: vec4f;
var<private> wr_driftX: vec4f;
var<private> wr_driftZ: vec4f;
// How much of the long waves of a sea is still to come here on top of what the
// squares hold: all of it where only squares at rest do, and out to the horizon.
var<private> wr_sea: f32;
// Metres that a pixel covers here, the shorter way. Told before reading.
var<private> wr_pixel: f32 = 0.0;

struct WaterSpline { value: vec4f, dx: vec4f, dz: vec4f }
// Where the two taps of a quadratic B-spline stand, along one side of a cell: the one so far
// before its middle (x), the other behind it (y); and how much the first of them counts (z).
// f: from its middle, -0.5 to 0.5. A card weighs the cells of a tap in steps of 1/256 only, so
// where a cell has a metre what the water carries would go on by four millimetres at a time:
// from a hand away one sees that. So a tap stands where it can be weighed exactly, and the rest
// of the way is made up for by how much each of the two counts.
fn water_taps(f: f32) -> vec3f {
  let a = 0.5 - f;
  let near = round(a * 128.0) / 128.0;
  return vec3f(0.5 * near, 0.5 - 0.5 * near, 2.0 * a - near);
}
// Quadratic B-spline in four bilinear taps with its gradient per texel: the
// cells of the grid do not show.
fn water_spline(t: texture_2d_array<f32>, smp: sampler, uv: vec2f, layer: i32, size: f32) -> WaterSpline {
  let p = uv * size;
  let c = floor(p) + 0.5;
  let f = p - c;
  let across = water_taps(f.x);
  let along = water_taps(f.y);
  let a = vec2f(across.z, along.z);
  let b = 1.0 - a;
  // (A hair farther on, or half of the cards would weigh them one step lower.)
  let lo = (c - vec2f(across.x, along.x) + 0.0009765625) / size;
  let hi = (c + vec2f(across.y, along.y) + 0.0009765625) / size;
  let t00 = textureSampleLevel(t, smp, lo, layer, 0.0);
  let t10 = textureSampleLevel(t, smp, vec2f(hi.x, lo.y), layer, 0.0);
  let t01 = textureSampleLevel(t, smp, vec2f(lo.x, hi.y), layer, 0.0);
  let t11 = textureSampleLevel(t, smp, hi, layer, 0.0);
  let x0 = t00 * a.y + t01 * b.y;
  let x1 = t10 * a.y + t11 * b.y;
  return WaterSpline(x0 * a.x + x1 * b.x, 2.0 * (x1 - x0), 2.0 * ((t01 - t00) * a.x + (t11 - t10) * b.x));
}
// The same out of the nine cells themselves, for lengths of some metres that have
// to be right to the millimetre: how far foam has drifted, close to the eye. (The
// filter of a texture of half floats hands out half floats. From four metres on
// those go in steps of 4 mm, and they lay in the foam as ribs 14 mm apart. Where a
// pixel covers twice as much nobody sees them.)
fn water_spline_fine(t: texture_2d_array<f32>, uv: vec2f, layer: i32, size: f32) -> WaterSpline {
  let p = uv * size;
  let c = floor(p);
  let f = p - c - 0.5;
  let a = 0.5 - f;
  let b = 0.5 + f;
  let n = vec3i(i32(size));
  var x = i32(c.x) + vec3i(-1, 0, 1);
  var z = i32(c.y) + vec3i(-1, 0, 1);
  x += select(vec3i(0), n, x < vec3i(0)) - select(vec3i(0), n, x >= n);
  z += select(vec3i(0), n, z < vec3i(0)) - select(vec3i(0), n, z >= n);
  let wz = vec3f(0.5 * a.y * a.y, 0.75 - f.y * f.y, 0.5 * b.y * b.y);
  let sz = vec3f(-a.y, -2.0 * f.y, b.y);
  var s = WaterSpline(vec4f(0.0), vec4f(0.0), vec4f(0.0));
  for (var j = 0; j < 3; j++) {
    let l = textureLoad(t, vec2i(x.x, z[j]), layer, 0);
    let m = textureLoad(t, vec2i(x.y, z[j]), layer, 0);
    let r = textureLoad(t, vec2i(x.z, z[j]), layer, 0);
    let row = 0.5 * a.x * a.x * l + (0.75 - f.x * f.x) * m + 0.5 * b.x * b.x * r;
    s.value += wz[j] * row;
    s.dx += wz[j] * (b.x * r - 2.0 * f.x * m - a.x * l);
    s.dz += sz[j] * row;
  }
  return s;
}
// foot: metres a pixel covers. Returns level above the datum, depth, slope.
fn water_read(surfaces: texture_2d_array<f32>, states: texture_2d_array<f32>, smp: sampler,
              p: vec2f, foot: f32, grids: mat4x4f, clock: vec4f, beyond: vec2f) -> vec4f {
  let c = water_layer(p, grids);
  if (c < 0) { wr_layer = c; wr_sea = select(0.0, 1.0, beyond.y > 0.0); wr_surface = vec4f(beyond, 0.0, 0.0); return wr_surface; }
  wr_surface = water_level(surfaces, smp, p, foot, pick_column(grids, c), c);
  let w = water_wider(p, c, grids);
  if (w > 0.0) { wr_surface = mix(wr_surface, water_level(surfaces, smp, p, foot, pick_column(grids, c + 1), c + 1), w); }
  water_read_state(states, smp, p, grids, clock);
  return wr_surface;
}
fn water_level(surfaces: texture_2d_array<f32>, smp: sampler, p: vec2f, foot: f32, g: vec4f, c: i32) -> vec4f {
  let n = f32(textureDimensions(surfaces).x);
  let uv = fract(p / g.z);
  let lod = log2(max(foot * n / g.z, 1e-3)) + 0.5;
  var s = vec4f(0.0);
  if (lod < 1.0) { s = water_spline(surfaces, smp, uv, c, n).value; }
  if (lod > 0.0) { s = mix(s, textureSampleLevel(surfaces, smp, uv, c, lod), clamp(lod, 0.0, 1.0)); }
  return s;
}
// All but the level: flow, foam and drift.
fn water_read_state(states: texture_2d_array<f32>, smp: sampler, p: vec2f, grids: mat4x4f, clock: vec4f) {
  let c = water_layer(p, grids);
  wr_layer = c;
  if (c < 0) { return; }
  wr_sea = 0.0;
  water_take(states, smp, p, pick_column(grids, c), c, clock);
  let w = water_wider(p, c, grids);
  if (w > 0.0) {
    let flow = wr_flow; let came = wr_came; let foam = wr_foam; let foamX = wr_foamX; let foamZ = wr_foamZ;
    let drift = wr_drift; let driftX = wr_driftX; let driftZ = wr_driftZ;
    let sea = wr_sea;
    water_take(states, smp, p, pick_column(grids, c + 1), c + 1, clock);
    wr_sea = mix(sea, wr_sea, w);
    wr_flow = mix(flow, wr_flow, w); wr_came = mix(came, wr_came, w); wr_foam = mix(foam, wr_foam, w); wr_foamX = mix(foamX, wr_foamX, w); wr_foamZ = mix(foamZ, wr_foamZ, w);
    wr_drift = mix(drift, wr_drift, w); wr_driftX = mix(driftX, wr_driftX, w); wr_driftZ = mix(driftZ, wr_driftZ, w);
  }
}
// How long ago the middle of the turn of each copy was of what is carried for less than a second.
fn water_ages(time: f32) -> vec2f { return (fract(time / ${CARRIED} + vec2f(0.0, 0.5)) - 0.5) * ${CARRIED}; }
// How far the water at p has come since then, in the square c.
fn water_came(states: texture_2d_array<f32>, smp: sampler, p: vec2f, g: vec4f, c: i32, time: f32) -> vec4f {
  let uv = fract(p / g.z);
  if (g.w > 1.5) { return textureSampleLevel(states, smp, uv, c + water_CAME, 0.0); }
  return textureSampleLevel(states, smp, uv, c + water_FLOW, 0.0).xyxy * water_ages(time).xxyy;
}
fn water_take(states: texture_2d_array<f32>, smp: sampler, p: vec2f, g: vec4f, c: i32, clock: vec4f) {
  let n = f32(textureDimensions(states).x);
  let uv = fract(p / g.z);
  let f = water_spline(states, smp, uv, c + water_FOAM, n);
  let cells = n / g.z;
  wr_foam = vec4f(f.value.xyz, max(f.value.w, 0.0));
  wr_foamX = f.dx * cells;
  wr_foamZ = f.dz * cells;
  let live = g.w > 1.5;
  // Where the water is at rest the drift is the current times the time, and
  // changes from place to place as the current does.
  let goes = c + select(water_FLOW, water_DRIFT, live);
  var d: WaterSpline;
  if (wr_pixel < 0.008) { d = water_spline_fine(states, uv, goes, n); } else { d = water_spline(states, smp, uv, goes, n); }
  if (live) {
    wr_flow = textureSampleLevel(states, smp, uv, c + water_FLOW, 0.0);
    wr_came = textureSampleLevel(states, smp, uv, c + water_CAME, 0.0);
    wr_drift = d.value;
    wr_driftX = d.dx * cells;
    wr_driftZ = d.dz * cells;
    wr_sea = 0.0;
  } else {
    wr_flow = vec4f(d.value.xy, 0.0, d.value.w);
    wr_came = wr_flow.xyxy * water_ages(clock.w).xxyy;
    wr_sea = d.value.z;
    wr_drift = wr_flow.xyxy * clock.yyzz;
    wr_driftX = d.dx.xyxy * cells * clock.yyzz;
    wr_driftZ = d.dz.xyxy * cells * clock.yyzz;
  }
}
// The current alone, for what goes with it.
fn water_current(states: texture_2d_array<f32>, smp: sampler, p: vec2f, grids: mat4x4f) -> vec2f {
  let c = water_layer(p, grids);
  if (c < 0) { return vec2f(0.0); }
  return textureSampleLevel(states, smp, fract(p / pick_column(grids, c).z), c + water_FLOW, 0.0).xy;
}
fn water_flow(after: f32) -> vec4f { return wr_flow; }
fn water_foam_state(after: f32) -> vec4f { return wr_foam; }
fn water_drift(after: f32) -> vec4f { return wr_drift; }
`
