// Lays the water that was let loose in play (floods.js) over the resting
// water of a window (flow-wgsl.js `base`): the same picture as if all of it
// had been described like that. Everything that reads the resting water then
// finds the flood in it, near the eye and far off, live and at rest.
import {commonWgsl,noiseWgsl,tornWgsl} from './flow-wgsl.js'

export const floodWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(1) var base: texture_2d<f32>;
@group(0) @binding(2) var baseOut: texture_storage_2d<rgba32float, write>;
@group(0) @binding(3) var<uniform> F: Flood;
// For each tile of the flood its layers of the pictures at the tick before now
// and at the one after it; -1: nothing is otherwise there than as a rule.
@group(0) @binding(4) var<storage, read> places: array<vec2i>;
@group(0) @binding(5) var pictures: texture_2d_array<f32>;
${noiseWgsl}${commonWgsl}${tornWgsl}
// ---- the ground with a wall or a breach in it (flood-sim.js, shaped)
fn shaped(y: f32, ground: f32, p: vec2f, k: u32) -> f32 {
  let a = F.shape[3u * k];         // from x, z, to x, z
  let b = F.shape[3u * k + 1u];    // how far it reaches from its middle line, how much of it there is, 1: a breach, 1: up or down to a level
  let c = F.shape[3u * k + 2u];    // that level, or how far above the ground
  let way = a.zw - a.xy;
  let l = dot(way, way);
  let t = select(0.0, clamp(dot(p - a.xy, way) / max(l, 1e-6), 0.0, 1.0), l > 0.0);
  let d = length(p - a.xy - t * way) / b.x;
  if (d >= 1.0) { return y; }
  let side = smoothstep(0.0, 1.0, (1.0 - d) * 4.0) * b.y;
  let to = select(ground + c.x, c.x, b.w > 0.5);
  return select(y + max(0.0, to - y) * side, y - max(0.0, y - to) * side, b.z > 0.5);
}

// ---- one cell of the flood
// kind: -1 as ever, nothing is known of it; 0 land where nothing is, 1 land
// where something is, 2 water at rest that stands or runs otherwise now.
struct Cell { level: f32, rise: f32, depth: f32, grows: f32, v: vec2f, kind: i32, walls: i32 }
fn cell_of(c: vec2i) -> Cell {
  let tile = (c >> vec2u(6u)) & vec2i(63);
  let q = places[tile.y * 64 + tile.x];
  var o = Cell(0.0, 0.0, 0.0, 0.0, vec2f(0.0), -1, 0);
  if (q.x < 0) { return o; }
  let i = c & vec2i(63);
  let a = textureLoad(pictures, i, q.x, 0);
  let b = textureLoad(pictures, i, q.y, 0);
  let deep = i32(b.w);
  o.level = mix(a.x, b.x, F.part);
  o.grows = (b.x - a.x) * F.rate;
  o.depth = mix(f32(i32(a.w) & 65535), f32(deep & 65535), F.part) * 0.001;
  o.v = mix(unpack_flow(a.z), unpack_flow(b.z), F.part);
  o.walls = deep >> 16u;
  if (min(a.y, b.y) > -5e5) {
    o.rise = mix(a.y, b.y, F.part);
    o.kind = 2;
  } else {
    o.kind = select(0, 1, min(a.y, b.y) < -1.5e6);
  }
  return o;
}

// ---- what it is at a place
const THIN = 0.012;
// own: how much of what is around it holds water at rest too; rise: how much
// higher that stands; wet: how much of it holds water now; deep: the same, and
// a film counts less; more: how much of it is flood (floods.js, at); any:
// something is otherwise than at rest.
struct Here { level: f32, rise: f32, own: f32, depth: f32, grows: f32, v: vec2f, wet: f32, deep: f32, more: f32, any: bool }
// Where little of what is around holds water its level sinks into the ground (floods.js has the
// same). So a sheet that runs out over land ends somewhere in the last cell and is thin there; it
// would else lie level as far as the next one and end in the air, with the cells' corners.
fn sinks(deep: f32) -> f32 { return 0.25 * (1.0 - smoothstep(0.0, 0.5, deep)); }
fn deep_of(depth: f32) -> f32 { return smoothstep(0.5 * THIN, 2.0 * THIN, depth); }
fn more_of(c: Cell) -> f32 { return select(f32(c.kind == 1), clamp(4.0 * c.rise, 0.0, 1.0), c.kind == 2); }
fn quiet(c: Cell) -> bool { return c.kind < 1 || (c.kind == 2 && c.rise == 0.0 && all(c.v == vec2f(0.0))); }

// Which of the four cells around a place water gets to from the n-th of them:
// here, along x, along z, both. x0, x1: a way along x in the first and the
// second row; z0, z1: along z in the first and the second column.
fn reached(n: u32, x0: bool, x1: bool, z0: bool, z1: bool) -> vec4f {
  if (n == 0u) { return vec4f(1.0, f32(x0), f32(z0), f32((x0 && z1) || (z0 && x1))); }
  if (n == 1u) { return vec4f(f32(x0), 1.0, f32((x0 && z0) || (z1 && x1)), f32(z1)); }
  if (n == 2u) { return vec4f(f32(z0), f32((z0 && x0) || (x1 && z1)), 1.0, f32(x1)); }
  return vec4f(f32((x1 && z0) || (z1 && x0)), f32(z1), f32(x1), 1.0);
}
fn between(p: vec2f, rest: vec4f) -> Here {
  let u = p / F.cell - 0.5;
  let i = vec2i(floor(u));
  let f = u - floor(u);
  var a = cell_of(i);
  var b = cell_of(i + vec2i(1, 0));
  var c = cell_of(i + vec2i(0, 1));
  var d = cell_of(i + vec2i(1, 1));
  var o = Here(0.0, 0.0, 0.0, 0.0, 0.0, vec2f(0.0), 0.0, 0.0, 0.0, false);
  if (quiet(a) && quiet(b) && quiet(c) && quiet(d)) { return o; }
  o.any = true;
  // Where nothing is known all is as ever.
  let still = rest.y > max(rest.x, NOWHERE);
  let ever = select(rest.x - 0.3, rest.y, still);
  let kind = select(0, 2, still);
  if (a.kind < 0) { a.level = ever; a.kind = kind; a.depth = max(rest.y - rest.x, 0.0); }
  if (b.kind < 0) { b.level = ever; b.kind = kind; b.depth = max(rest.y - rest.x, 0.0); }
  if (c.kind < 0) { c.level = ever; c.kind = kind; c.depth = max(rest.y - rest.x, 0.0); }
  if (d.kind < 0) { d.level = ever; d.kind = kind; d.depth = max(rest.y - rest.x, 0.0); }
  // Water on the two sides of a wall is no slope: only those count that water
  // gets to from the nearest one. And what lies dry behind a bank says nothing
  // about the water before it.
  var w = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  let x0 = (a.walls & 1) == 0;
  let x1 = (c.walls & 1) == 0;
  let z0 = (a.walls & 2) == 0;
  let z1 = (b.walls & 2) == 0;
  // (A film ahead of a flood or left over behind it is none of it.)
  let wet = vec4f(f32(a.depth > THIN), f32(b.depth > THIN), f32(c.depth > THIN), f32(d.depth > THIN));
  let n = u32(f.x > 0.5) + 2u * u32(f.y > 0.5);
  var r = reached(n, x0, x1, z0, z1);
  if (dot(r, wet) == 0.0) {
    let m = w * wet;
    let most = max(max(m.x, m.y), max(m.z, m.w));
    if (most > 0.0) { r = reached(select(select(select(3u, 2u, m.z == most), 1u, m.y == most), 0u, m.x == most), x0, x1, z0, z1); }
  }
  w *= r;
  w /= max(w.x + w.y + w.z + w.w, 1e-6);
  let levels = vec4f(a.level, b.level, c.level, d.level);
  let rises = vec4f(a.rise, b.rise, c.rise, d.rise);
  o.level = dot(w, levels);
  o.grows = dot(w, vec4f(a.grows, b.grows, c.grows, d.grows));
  o.v = w.x * a.v + w.y * b.v + w.z * c.v + w.w * d.v;
  // (The speed is that of the water, right up to its edge.)
  o.wet = dot(w, wet);
  o.deep = dot(w, vec4f(deep_of(a.depth), deep_of(b.depth), deep_of(c.depth), deep_of(d.depth)));
  o.more = dot(w, vec4f(more_of(a), more_of(b), more_of(c), more_of(d)));
  let own = w * vec4f(f32(a.kind == 2), f32(b.kind == 2), f32(c.kind == 2), f32(d.kind == 2));
  o.own = own.x + own.y + own.z + own.w;
  o.rise = dot(own, rises) / max(o.own, 1e-6);
  if (o.wet > 0.0) {
    o.v /= o.wet;
    // (Dry ground beside it does not lift it.)
    o.level = min(o.level, dot(w * wet, levels) / o.wet);
    if (dot(own, wet) > 0.0) { o.rise = min(o.rise, dot(own * wet, rises) / dot(own, wet)); }
  }
  return o;
}
// The same for a window whose cells are wider than those of the flood: the
// mean of what lies in one of them.
fn among(p: vec2f, rest: vec4f) -> Here {
  let n = clamp(i32(round(P.dx / F.cell)), 2, 4);
  var o = Here(0.0, 0.0, 0.0, 0.0, 0.0, vec2f(0.0), 0.0, 1.0, 0.0, false);
  let still = rest.y > max(rest.x, NOWHERE);
  var wets = vec2f(0.0);
  for (var k = 0; k < n * n; k++) {
    var q = cell_of(vec2i(floor((p + P.dx * ((vec2f(f32(k % n), f32(k / n)) + 0.5) / f32(n) - 0.5)) / F.cell)));
    if (q.kind < 0) {
      if (!still) { continue; }
      q.kind = 2;
      q.level = rest.y;
      q.depth = rest.y - rest.x;
    } else if (!quiet(q)) { o.any = true; }
    if (q.kind == 2) { o.own += 1.0; o.rise += q.rise; }
    o.more += more_of(q) / f32(n * n);
    if (q.depth > THIN) {
      o.wet += 1.0; o.level += q.level; o.depth += q.depth; o.v += q.v; o.grows += q.grows;
      if (q.kind == 2) { wets += vec2f(q.rise, 1.0); }
    }
  }
  if (!o.any) { return o; }
  let wet = max(o.wet, 1.0);
  o.level /= wet;
  o.depth /= wet;
  o.v /= wet;
  o.grows /= wet;
  o.rise /= max(o.own, 1.0);
  if (wets.y > 0.0) { o.rise = wets.x / wets.y; }
  o.own /= f32(n * n);
  o.wet /= f32(n * n);
  return o;
}

// Metres from a place to the nearest wall or breach.
fn clear_of(p: vec2f) -> f32 {
  var far = 1e3;
  for (var k = 0u; k < F.shapes; k++) {
    let a = F.shape[3u * k];
    let way = a.zw - a.xy;
    let l = dot(way, way);
    let t = select(0.0, clamp(dot(p - a.xy, way) / max(l, 1e-6), 0.0, 1.0), l > 0.0);
    far = min(far, length(p - a.xy - t * way) - F.shape[3u * k + 1u].x);
  }
  return far;
}

// How much of what is poured out comes down at a place: 1 all over the middle of it.
fn poured(p: vec2f) -> f32 {
  var much = 0.0;
  for (var k = 0u; k < F.pours; k++) {
    let a = F.pour[2u * k];         // from x, z, to x, z
    let b = F.pour[2u * k + 1u];    // how wide around that line, how much of it runs still
    let way = a.zw - a.xy;
    let l = dot(way, way);
    let t = select(0.0, clamp(dot(p - a.xy, way) / max(l, 1e-6), 0.0, 1.0), l > 0.0);
    much = max(much, b.y * (1.0 - smoothstep(0.5, 1.0, length(p - a.xy - t * way) / b.x)));
  }
  return much;
}

@compute @workgroup_size(8, 8)
fn lay(@builtin(global_invocation_id) gid: vec3u) {
  let t = vec2i(gid.xy);
  let rest = textureLoad(base, t, 0);
  let p = place(window(t));
  var o = rest;
  // (Where no ground is known nothing can lie on it.)
  if (rest.x > P.dry - 1.0) { textureStore(baseOut, t, o); return; }
  for (var k = 0u; k < F.shapes; k++) { o.x = shaped(o.x, rest.x, p, k); }
  if (any(p < F.box.xy) || any(p > F.box.zw)) { textureStore(baseOut, t, o); return; }
  let wide = P.dx > 1.5 * F.cell;
  var q: Here;
  if (wide) { q = among(p, vec4f(o.x, rest.yzw)); } else {
    // The edge of a flood is no smooth line: here the ground holds it up, there
    // it runs ahead. (What lies on the two sides of a wall is kept apart.)
    let much = smoothstep(0.3, 2.5, clear_of(p)) * clamp(1.5 - 2.0 * P.dx * vec2f(0.3, 0.9), vec2f(0.0), vec2f(1.0));
    let aside = 0.8 * much.x * vec2f(gnoise(p * 0.3), gnoise(p * 0.3 + 19.0)) + 0.4 * much.y * vec2f(gnoise(p * 0.9 + 5.0), gnoise(p * 0.9 + 31.0));
    q = between(p + aside, vec4f(o.x, rest.yzw));
  }
  if (!q.any) { textureStore(baseOut, t, o); return; }
  let known = rest.y > NOWHERE;
  let still = known && rest.y > rest.x;
  // Water that is there at rest stands so much higher or lower than that; on
  // land the level is that of the flood. What lies dry is marked all the same:
  // what the live water left there has to go (flow-wgsl.js, prepare).
  var level = q.level;
  if (known && q.own > 0.0) { level = mix(select(rest.y + q.rise, q.level, q.wet > 0.0), rest.y + q.rise, smoothstep(0.0, 0.5, q.own)); }
  else if (still) { level = max(rest.y, q.level); }
  if (!still) { level -= sinks(q.deep); }
  // (Well under the ground, or it would show through where that is uneven.)
  if (q.wet <= 0.0) { level = select(1.1 * NOWHERE, min(level, o.x - 0.3 - 0.25 * P.dx), known && (still || q.own > 0.0)); }
  // (A wide cell has one place of the ground, and the water runs in a gully.)
  if (wide && q.depth > 0.0 && !still) { o.x = min(o.x, level - q.depth); }
  let h = max(level - o.x, 0.0);
  let v = select(vec2f(0.0), select(vec2f(0.0), unpack_flow(rest.z), still) + q.v, h > 0.0);
  // White where it runs so hard over the ground that the air gets into it,
  // unevenly, for no ground is even; and where it comes rolling in.
  let rough = select(floor(abs(rest.w) / 8192.0) % 16.0, 2.0, !still);
  let shear = sqrt(P.g) * P.manning * exp2(0.25 * rough) * length(v) / pow(max(h, 0.02), 1.0 / 6.0);
  // (It is carried along from where it was made, and gone after a while.)
  var torn = 0.0;
  for (var k = 0; k < 4; k++) { torn = max(torn, smoothstep(0.42, 1.0, shear * torn_open(p - v * 0.45 * f32(k), P.dx)) * exp(-0.5 * f32(k))); }
  let white = max(0.85 * torn, smoothstep(0.25, 1.0, q.grows * torn_open(p, P.dx))) * smoothstep(0.01, 0.07, h);
  // On land, and where a river has swollen, it is the flood's water. (By how much of what is
  // around has risen: beside a high heap of water the level itself is up at once, all along the
  // edges of its cells.)
  let taken = !still || q.more > 0.6;
  let more = floor(abs(rest.w));
  let body = select(floor(more / 256.0) % 32.0, f32(F.body), taken);
  let falls = select(0.0, 64.0, rest_falls(rest.w) && !taken);
  let foam = max(rest_foam(rest.w) * f32(still && h > 0.0), white);
  // (Nothing holds it where a bank did as long as it was dry. But what is poured out on land comes
  // from no side: the live water has it from here, as a river has its water at the spring.)
  let hold = select(floor(63.0 * poured(p) + 0.5), more % 64.0, still);
  // (Where next to nothing of it is left it is wet ground, too.)
  let dried = level < o.x + 0.06 && (still || rest_dried(rest.w));
  o = vec4f(o.x, level, pack_flow(v), select(-1.0, 1.0, still || dried) * (min(foam, 1.0) * 0.99 + select(0.0, 131072.0, dried) + hold + falls + 128.0 + 256.0 * body + 8192.0 * rough));
  textureStore(baseOut, t, o);
}
`
