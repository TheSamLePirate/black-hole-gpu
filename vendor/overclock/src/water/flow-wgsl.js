// The live water around the eye, as compute shaders: shallow water with
// momentum on a grid that follows the camera, and once a frame the surface,
// the breaking fronts and the foam that come of it.
//
// Adapted from Swash by Zicore (src/sim/water.wgsl and src/sim/surf.wgsl),
// MIT, Copyright (c) 2026 Zicore; the licence text is in LICENSES.md here.
// The scheme is Stelling and Duinmeijer's (2003): momentum-conserving
// upwind advection on a staggered grid, face depths taken upstream, so
// bores, jumps, run-up and drying need no special cases.
// What is different here:
//   - The grid is wrapped and addressed by world cell. When the camera
//     moves nothing is copied; the cells that come into the window are
//     filled from the resting water of the regions (`refill`).
//   - Stones are part of the bed. Things that move press on the water.
//   - Outside the window lies resting water (a river's cooked course, the
//     sea's swell); the rim of the window follows it.
//   - Everything sampled is half float; the rest is read cell by cell, so
//     no optional device feature is needed.
//
// state: x depth, y velocity through the +x face, z through the +z face, w bed
// base:  x bed, y level of the resting water (may lie below the bed; NOWHERE
//        and less: no water near),
//        z its flow (packed), w its foam 0..1 plus, as a whole number of
//        1/63, how firmly the cell is held to all this (springs, open
//        ends, where something is poured out on land), plus 64 where it is half-way down a fall, plus 128 where
//        water that was let loose is or was (flood-wgsl.js), plus 256 x which
//        body of water it belongs to (plan.js `index`, 0: none that can
//        change), plus 8192 x how rough its bed is, in quarters of a
//        doubling (0..15). Less than nothing (the same with a minus) on land
//        that is dry as a rule and that this body can come to
//        (and with it anything that water let loose came to), plus 131072
//        on ground that lies under water as a rule and is dry now
export const MAX_BODIES=24,MAX_IMPULSES=24,MAX_TURNS=32
// How wet the bottom of a lake stays that has run out.
export const RUN_DRY=.85

export const FLOW_FIELDS={
  origin:'vec2i',before:'vec2i',
  offset:'vec2i',cells:'vec2i',reset:'u32',
  dx:'f32',dt:'f32',frameDt:'f32',time:'f32',seen:'vec2f',
  g:'f32',manning:'f32',calm:'f32',celerity:'f32',
  rim:'f32',hold:'f32',datum:'f32',dry:'f32',
  foamGain:'f32',foamLife:'f32',feeds:'f32',driftReset:'u32',fronts:'u32',
  bodies:'u32',impulses:'u32',held:'u32',sand:'f32',
  phases:'vec2f',ages:'vec2f',sea:'u32',swash:'f32',tide:'f32',still:'u32',turn:'f32',born:'vec4i'
}
// A piece of a window that is filled: its corner in cells of the world, how
// many cells. What a region covers of it is all a pass runs over.
export const SPOT_FIELDS={first:'vec2i',size:'vec2i'}
export const EVENT_FIELDS={body:`array<vec4f,${MAX_BODIES*3}>`,push:`array<vec4f,${MAX_IMPULSES*2}>`}
// How each body of water stands against how it was described (turns.js):
// now: x metres it stands higher, y times as fast it runs, z a level it does
// not fall below, w 1 for a sea; was: the same a frame ago. any: whether one
// of them differs, or did a while ago; moving: whether one of them changed
// since that frame. mud: how muddy each is (plan.js), four to a vector.
export const TURN_FIELDS={now:`array<vec4f,${MAX_TURNS}>`,was:`array<vec4f,${MAX_TURNS}>`,mud:`array<vec4f,${MAX_TURNS/4}>`,any:'u32',moving:'u32'}
export const REGION_FIELDS={
  origin:'vec2f',cell:'f32',fine:'f32',
  size:'vec2i',fineSize:'vec2i',
  shift:'f32',foam:'f32',open:'u32'
}

// What is made of the water (its surface, the waves of a sea, its foam, how wet the ground is)
// is worked out in groups of 8 x 8 cells: all that one sees in every frame, and what lies
// behind the eye some fifteen times a second, or dry land half as often. The water itself
// runs everywhere all the time. planes: of the view, less than nothing outside; around:
// metres around the eye in which all counts as seen; all: 1 for all of it, every time.
export const DUE_FIELDS={planes:'array<vec4f,6>',eye:'vec2f',around:'f32',all:'u32'}
export const dueWgsl=()=>/* wgsl */`
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(1) var<uniform> D: Due;
@group(0) @binding(2) var<uniform> V: Events;
@group(0) @binding(3) var stood: texture_2d<f32>;
@group(0) @binding(4) var<storage, read_write> due: array<vec4f>;
${commonWgsl}
// How often a group is worked out, seconds: 0 in every frame.
fn turn_every(seen: bool, wet: bool) -> f32 { return select(select(0.134, 0.067, wet), select(0.034, 0.0, wet), seen); }
// By the clock and not by the count of frames; and each at a time of its own, so that every frame
// has as many of them.
fn turn_own(x: f32, y: f32) -> f32 { return fract(x * 0.754878 + y * 0.569840); }
fn turn_comes(own: f32, every: f32, time: f32, past: f32) -> bool {
  return every == 0.0 || floor(time / every + own) != floor((time - past) / every + own);
}
// stood: level and depth of a group a frame ago. due: x over how many seconds it is worked out
// now, less than nothing if it is not; y which copies of the foam's drift begin anew; z w the
// same of what is still to come.
@compute @workgroup_size(8, 8)
fn share_out(@builtin(global_invocation_id) id: vec3u) {
  let n = P.cells / 8;
  let g = vec2i(id.xy);
  if (any(g >= n)) { return; }
  let k = u32(g.y * n.x + g.x);
  let i = window(g * 8);
  let clean = fresh(i);
  let before = due[k];
  let waited = select(before.z, 0.0, clean) + P.frameDt;
  let again = f32(select(u32(before.w), 0u, clean) | P.driftReset);
  var every = 0.0;
  if (D.all == 0u && !clean) {
    var wet = false;
    for (var q = 0; q < 9; q++) {
      if (textureLoad(stood, wrap(g + vec2i(q % 3, q / 3) - 1, n), 0).y > 0.0) { wet = true; }
    }
    let middle = place(i) + 3.5 * P.dx;
    let was = textureLoad(stood, g, 0);
    let at_ = vec3f(middle.x, P.datum + was.x, middle.y);
    // (Its half width, what stands or runs in from beside, and how far aside the light goes on
    // its way down.)
    let reach = 5.7 * P.dx + 2.0 + min(was.y, 6.0);
    var seen = true;
    for (var f = 0; f < 6; f++) { if (dot(D.planes[f].xyz, at_) + D.planes[f].w < -reach) { seen = false; } }
    if (distance(middle, D.eye) < D.around + reach) { seen = true; }
    // (What is thrown into it falls in this frame and not again.)
    for (var q = 0u; q < P.impulses; q++) {
      let a = V.push[q * 2u];
      if (distance(middle, a.xy) < reach + 2.5 * a.z) { seen = true; }
    }
    every = turn_every(seen, wet);
  }
  let now = turn_comes(turn_own(f32(g.x), f32(g.y)), every, P.time, P.frameDt);
  due[k] = select(vec4f(-1.0, 0.0, waited, again), vec4f(waited, again, 0.0, 0.0), now);
}
`
// For the passes that go by it: `group` is the number of their workgroup.
export const dueHere=binding=>/* wgsl */`
@group(0) @binding(${binding}) var<storage, read> due: array<vec4f>;
fn due_here(group: vec2u) -> vec4f { return due[group.y * u32(P.cells.x / 8) + group.x]; }
`

// A velocity in one number, as `pack_flow` and `unpack_flow` below have it.
const pressed=v=>Math.min(4095,Math.max(0,Math.round(Math.sign(v)*Math.sqrt(Math.abs(v))*512)+2048)),freed=q=>{const v=(q-2048)/512;return v*Math.abs(v)}
export const packFlow=(x,z)=>pressed(x)*4096+pressed(z)
export const unpackX=q=>freed(Math.floor(q/4096)),unpackZ=q=>freed(q%4096)

// Numbers that are kept in half floats and change by little in a frame.
export const keptWgsl=/* wgsl */`
// What fades slowly loses less in a frame than a half float has steps, and what becomes of the
// rest is up to the card. One that cuts it off took a whole step each frame: the more frames, the
// sooner foam was gone, mud had settled and wet sand was dry. One that rounds would keep them for
// ever. So it goes to the step below or the one above by chance, r, as often as it takes to be
// right in the mean.
fn halves_kept(v: vec4f, r: f32) -> vec4f {
  let step = exp2(floor(log2(max(abs(v), vec4f(0.0001)))) - 10.0);
  return floor(v / step + r) * step;
}
`
// The number that all cells of a frame go by (`turn`): evenly spread over the frames.
export const turnOf=frame=>(frame*.6180339887)%1

// Hashes and gradient noise (Swash, src/shaders/noise.wgsl), and what is kept in half floats.
export const noiseWgsl=/* wgsl */`
fn hash21(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
${keptWgsl}// (Another number for every cell and every moment. What neighbours must do alike, or it is torn,
// goes by P.turn instead: the same for all of them, and evenly spread over the frames.)
fn by_chance(cell: vec2i, time: f32) -> f32 { return hash21(vec2f(cell) * 0.71 + fract(time * 0.619) * 83.0); }
fn noise_grad(i: vec2f) -> vec2f {
  let a = hash21(i) * 6.2831853;
  return vec2f(cos(a), sin(a));
}
fn gnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(noise_grad(i), f);
  let b = dot(noise_grad(i + vec2f(1.0, 0.0)), f - vec2f(1.0, 0.0));
  let c = dot(noise_grad(i + vec2f(0.0, 1.0)), f - vec2f(0.0, 1.0));
  let d = dot(noise_grad(i + vec2f(1.0, 1.0)), f - vec2f(1.0, 1.0));
  return 1.5 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`

// How hard the ground works a flood that runs over it, 1: as in a river's bed
// (after noiseWgsl; dx: the cells of who asks). Land that no water has washed
// out before is smooth for the most part, and the flood runs brown and whole
// over it; here and there something tears it open, and there a white streak
// begins.
export const tornWgsl=/* wgsl */`
fn torn_open(p: vec2f, dx: f32) -> f32 {
  let fits = clamp(1.5 - 2.0 * dx * vec3f(0.12, 0.35, 0.95), vec3f(0.0), vec3f(1.0));
  let n = dot(fits, vec3f(0.85 * gnoise(p * 0.12 + 3.0), 0.75 * gnoise(p * 0.35 + 17.0), 0.55 * gnoise(p * 0.95 + 7.0)));
  return mix(0.3, 2.0, smoothstep(-0.05, 0.85, n));
}
`

// How muddy the water of a place is by how its body stands now (after
// noiseWgsl and commonWgsl). What a river brings into a lake goes as far as it
// runs there, and its edge is ragged.
export const mudWgsl=/* wgsl */`
fn mud_here(rest: vec4f, p: vec2f) -> f32 {
  if (T.any == 0u) { return 0.0; }
  let b = rest_body(rest.w);
  let m = T.mud[b / 4u][b % 4u];
  if (m >= 0.0) { return m; }
  let runs = length(unpack_flow(rest.z));
  if (runs < 0.01) { return 0.0; }
  // (Only as fine as the cells can hold.)
  let fits = clamp(1.5 - 2.0 * P.dx * vec3f(0.055, 0.15, 0.4), vec3f(0.0), vec3f(1.0));
  return -m * smoothstep(0.03, 0.22, runs * exp2(dot(fits, vec3f(1.3 * gnoise(p * 0.055), 0.9 * gnoise(p * 0.15 + 31.0), 0.6 * gnoise(p * 0.4 + 7.0)))));
}
// The silt a current picks up from its bed and the mud of a flood share one
// number: silt above nothing, mud below. Where there is much mud one does not
// see the silt.
// What waves that break this hard (sea-wgsl.js) keep stirred up.
fn surf_silt(hard: f32, h: f32) -> f32 { return smoothstep(0.8, 1.3, hard) * (0.07 + 0.32 * exp(-h)); }
fn stirred_in(silt: f32, mud: f32) -> f32 { return select(silt, -mud, mud > 0.15 * silt); }
`
export const commonWgsl=/* wgsl */`
const DRY = 0.0004;
const NOWHERE = -9.0e4;
const RUN_DRY = ${RUN_DRY};

// A cell of the window (0..cells-1) and the texel that holds it.
fn window(t: vec2i) -> vec2i {
  let m = t - P.offset;
  return m + select(vec2i(0), P.cells, m < vec2i(0));
}
fn texel(i: vec2i) -> vec2i {
  let c = clamp(i, vec2i(0), P.cells - 1) + P.offset;
  return c - select(vec2i(0), P.cells, c >= P.cells);
}
fn wrap(t: vec2i, n: vec2i) -> vec2i { return ((t % n) + n) % n; }
// How far what happens in one place says something about another, from how much higher that
// one's surface (x) and bed (y) lie. Where water falls, what runs up to the edge and the pool
// below have nothing to do with each other. (Where only the surface is higher a wave comes in,
// where only the bed is there is a stone under water: that is all one water.)
fn one_water(over: vec2f) -> f32 { return 1.0 - smoothstep(0.5, 1.0, max(min(over.x, over.y), -max(over.x, over.y))); }
// World x, z of a cell's middle.
fn place(i: vec2i) -> vec2f { return (vec2f(P.origin + i) + 0.5) * P.dx; }
// The cell was not in the window before this frame, or nothing was known of it.
fn fresh(i: vec2i) -> bool {
  let w = P.origin + i;
  let q = w - P.before;
  return P.reset != 0u || any(q < vec2i(0)) || any(q >= P.cells) || (all(w >= P.born.xy) && all(w < P.born.zw));
}
// Metres to the edge of the window.
fn inset(i: vec2i) -> f32 {
  let e = min(i, P.cells - 1 - i);
  return (f32(min(e.x, e.y)) + 0.5) * P.dx;
}
// The same for a place, but as if the window went with the eye evenly (up to
// half a step of the window more than there is).
fn within(p: vec2f) -> f32 {
  let q = p - P.seen;
  let e = min(q, vec2f(P.cells) * P.dx - q);
  return min(e.x, e.y);
}
// (Slow currents need finer steps than fast ones: a millimetre a second where
// it creeps, a centimetre where it shoots.)
fn pack_flow(v: vec2f) -> f32 {
  let q = clamp(round(sign(v) * sqrt(abs(v)) * 512.0) + 2048.0, vec2f(0.0), vec2f(4095.0));
  return q.x * 4096.0 + q.y;
}
fn unpack_flow(z: f32) -> vec2f {
  let x = floor(z / 4096.0);
  let q = (vec2f(x, z - x * 4096.0) - 2048.0) / 512.0;
  return q * abs(q);
}
fn rest_foam(w: f32) -> f32 { return min(fract(abs(w)) * 1.01, 1.0); }
fn rest_hold(w: f32) -> f32 { return (floor(abs(w)) % 64.0) / 63.0; }
// Half-way down a fall: the falling water shows it, and not the surface.
fn rest_falls(w: f32) -> bool { return u32(floor(abs(w) / 64.0)) % 2u == 1u; }
// Water that was let loose in play has something to say here.
fn rest_loose(w: f32) -> bool { return u32(floor(abs(w) / 128.0)) % 2u == 1u; }
fn rest_body(w: f32) -> u32 { return u32(floor(abs(w) / 256.0)) % 32u; }
// Does ground that stands so much higher than the bed here stop a wave in
// water this deep? What reaches the surface does, and the rest in part.
fn blocks_wave(high: f32, depth: f32) -> f32 { return smoothstep(0.45, 1.05, high / (depth + 0.04)) * smoothstep(0.06, 0.16, high); }
// How much rougher than usual the bed is (Manning's number, as a factor).
fn rest_rough(w: f32) -> f32 { return exp2(0.25 * (floor(abs(w) / 8192.0) % 16.0)); }
// Ground that lies under water as a rule and is dry now: the bottom of a lake
// that has run out, the bed beside a river that was turned down.
fn rest_dried(w: f32) -> bool { return u32(floor(abs(w) / 131072.0)) % 2u == 1u; }
// Manning's number of the bed. Sand that waves run over is packed and smooth,
// and so is the beach above that no water is known to come to.
fn rest_drag(w: f32) -> f32 {
  let b = rest_body(w);
  return P.manning * rest_rough(w) * select(1.0, 0.68, P.sea > 0u && (b == P.sea || b == 0u));
}
fn face_depth(a: vec4f, b: vec4f, vel: f32) -> f32 {
  let bed = max(a.w, b.w);
  let za = a.x + a.w;
  let zb = b.x + b.w;
  let up = select(select(max(za, zb), zb, vel < 0.0), za, vel > 0.0);
  return max(up - bed, 0.0);
}
`

// ------------------------------------------------------------------ solver
export const solverWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(1) var S0: texture_2d<f32>;
@group(0) @binding(2) var S1: texture_storage_2d<rgba32float, write>;
@group(0) @binding(3) var base: texture_2d<f32>;
@group(0) @binding(4) var baseOut: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var loadIn: texture_2d<f32>;
@group(0) @binding(6) var loadOut: texture_storage_2d<r32float, write>;
@group(0) @binding(7) var<uniform> V: Events;
@group(0) @binding(8) var<uniform> R: Region;
@group(0) @binding(9) var regionBed: texture_2d<f32>;
@group(0) @binding(10) var regionFlow: texture_2d<f32>;
@group(0) @binding(11) var<uniform> O: Outer;
@group(0) @binding(12) var outerState: texture_2d<f32>;
@group(0) @binding(13) var raftIn: texture_2d<f32>;
@group(0) @binding(14) var<uniform> W: Spot;
@group(0) @binding(15) var<uniform> T: Turns;
@group(0) @binding(16) var before: texture_2d<f32>;   // base as it was a frame ago
${commonWgsl}
${noiseWgsl}
fn at(i: vec2i) -> vec4f { return textureLoad(S0, texel(i), 0); }

// Courant number of the gravity waves above which they are slowed: the
// forward-backward scheme on this grid holds up to 1/sqrt(2).
const WAVE_COURANT = 0.66;
// Cells a step the flow may cross: thin water as much as the swash needs,
// deep water less, or its fronts pile up into walls one cell wide.
const FLOW_COURANT_THIN = 0.45;
const FLOW_COURANT_DEEP = 0.3;
// The front of a wave that does not break: its length for the water's depth, squared.
const FRONTS = 0.25;
const DEEP_FLOW = 1.5;
fn deep_share(h: f32) -> f32 { return smoothstep(0.6, DEEP_FLOW, h); }

// The faces carry depth times velocity. A boat or splash only sets the top
// layer in motion. Average that momentum over the column, or the same boat
// raises a taller wall the deeper the sea. Keep full coupling in the shallows,
// extending the layer for a deep hull or a broad impact.
fn surface_share(depth: f32, reach: f32) -> f32 {
  return min(1.0, max(DEEP_FLOW, reach) / depth);
}

// Gravity on a face: less than the true one only where the water is so deep
// that its waves would cross too much of a cell in a step, or run faster
// than this window lets them (a pond's ripples are not long waves).
fn face_gravity(a: vec4f, b: vec4f, k: f32) -> f32 {
  let h = max(max(a.x + a.w, b.x + b.w) - max(a.w, b.w), 1e-4);
  return min(P.g, min(WAVE_COURANT * WAVE_COURANT / (k * k), P.celerity * P.celerity) / h);
}
// What drives water through a face: how much higher it stands on one side.
// What runs off an edge does not feel the depth of the drop below it, only
// its own height over that edge, or as much as two cells of a steep slope.
fn face_drop(a: vec4f, b: vec4f, headA: f32, headB: f32) -> f32 {
  let d = headB - headA;
  let most = max(2.0 * P.dx, select(a.x, b.x, d > 0.0));
  return clamp(d, -most, most);
}
// Depth of the water that a face moves: of both sides together, or, where
// one hangs over the other, of what runs over the edge.
fn face_column(a: vec4f, b: vec4f, h: f32) -> f32 {
  let apart = abs(a.w - b.w) > P.dx && min(a.x + a.w - b.w, b.x + b.w - a.w) < 0.0;
  return max(select(0.5 * (a.x + b.x), h, apart), 0.5 * h);
}
fn finite(x: f32) -> bool { return (bitcast<u32>(x) & 0x7f800000u) != 0x7f800000u; }

// The level at a place that water comes to only over a rim, and stands so
// many metres over that now: low ground behind it fills up as that grows.
fn filled(level: f32, bed: f32, over: f32) -> f32 {
  return level - max(level - bed - over, 0.0) * (1.0 - smoothstep(0.0, 0.25, over));
}
// ---- the resting water of a region, into the cells that are new to the window
// or whose region changed. Regions run coarse to fine; the last holds.
@compute @workgroup_size(8, 8)
fn clear(@builtin(global_invocation_id) gid: vec3u) {
  let q = vec2i(gid.xy);
  if (any(q >= W.size)) { return; }
  textureStore(baseOut, texel(W.first - P.origin + q), vec4f(P.dry, 1.1 * NOWHERE, pack_flow(vec2f(0.0)), 0.0));
}
@compute @workgroup_size(8, 8)
fn refill(@builtin(global_invocation_id) gid: vec3u) {
  if (any(vec2i(gid.xy) >= W.size)) { return; }
  let i = W.first - P.origin + vec2i(gid.xy);
  var p = place(i) - R.origin;
  let whole = vec2f(R.size) * R.cell;
  if (any(p < vec2f(0.0)) || any(p >= whole)) {
    if (R.open == 0u) { return; }
    // Out here it goes on as it is along the region's border.
    p = clamp(p, vec2f(0.5 * R.fine), whole - 0.5 * R.fine);
  }
  // The ground, blended between the region's finest cells.
  let q = p / R.fine - 0.5;
  let a = vec2i(floor(q));
  let f = q - floor(q);
  let last = R.fineSize - 1;
  let b00 = textureLoad(regionBed, clamp(a, vec2i(0), last), 0).x;
  let b10 = textureLoad(regionBed, clamp(a + vec2i(1, 0), vec2i(0), last), 0).x;
  let b01 = textureLoad(regionBed, clamp(a + vec2i(0, 1), vec2i(0), last), 0).x;
  let b11 = textureLoad(regionBed, clamp(a + vec2i(1, 1), vec2i(0), last), 0).x;
  // Ground nobody asked for, because no water comes near it.
  if (max(max(b00, b10), max(b01, b11)) > 5e5) { return; }
  let bed = mix(mix(b00, b10, f.x), mix(b01, b11, f.x), f.y) + R.shift;
  // The level, blended between the cells that have one: it runs on a little
  // way under the banks, and the finer ground cuts it. A wide grid reads the
  // region's own averages.
  let m = clamp(i32(round(log2(P.dx / R.cell))), 0, i32(textureNumLevels(regionFlow)) - 1);
  let c = p / (R.cell * f32(1 << u32(m))) - 0.5;
  let end = vec2i(textureDimensions(regionFlow, m)) - 1;
  let d = vec2i(floor(c));
  let e = c - floor(c);
  var sum = vec4f(0.0);
  var weight = 0.0;
  var hold = 0.0;
  var foam = 0.0;
  var rough = 0.0;
  var most = 0.0;
  var body = 0u;
  var reached = false;
  var flooded = 0.0;
  var land = 0.0;
  var risen = 0.0;
  // (A square at rest takes what is half-way down a fall only where there is
  // nothing else.)
  var falls = P.still != 0u;
  if (falls) {
    for (var k = 0; k < 4; k++) {
      let s = textureLoad(regionFlow, clamp(d + vec2i(k & 1, k >> 1), vec2i(0), end), m);
      falls = falls && (s.x < NOWHERE || rest_falls(s.w));
    }
  }
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let s = textureLoad(regionFlow, clamp(d + o, vec2i(0), end), m);
    let w = mix(1.0 - e.x, e.x, f32(o.x)) * mix(1.0 - e.y, e.y, f32(o.y)) + 1e-5;
    hold += rest_hold(s.w) * w;
    rough += floor(s.w / 8192.0) * w;
    if (s.x < NOWHERE || (P.still != 0u && !falls && rest_falls(s.w))) { continue; }
    let b = rest_body(s.w);
    if (w > most) { most = w; body = b; }
    let turn = T.now[b];
    let rise = max(turn.x, turn.z - s.x - R.shift);
    var level = s.x + R.shift + rise;
    // (s.y: its depth at rest, or, less than nothing, how much the water has
    // to rise to come here at all.)
    if (s.y < 0.0) {
      land += w;
      let over = rise + s.y;
      if (over > 0.0) {
        level = filled(level, bed, over);
        reached = true;
        flooded += w;
      }
    } else {
      reached = true;
    }
    sum += vec4f(level, max(s.y, 0.0) + rise, unpack_flow(s.z) * turn.y) * w;
    foam += rest_foam(s.w) * min(turn.y, 1.5) * w;
    risen += rise * w;
    weight += w;
  }
  // (Water that has come over its banks is no longer kept behind them.)
  hold = min(hold, 1.0) * (1.0 - flooded / max(weight, 1e-6));
  let more = floor(hold * 63.0 + 0.5) + select(0.0, 64.0, falls) + 256.0 * f32(body) + 8192.0 * floor(rough + 0.5);
  let mark = select(1.0, -1.0, body > 0u && land > 0.5 * weight);
  var out = vec4f(bed, 1.1 * NOWHERE, pack_flow(vec2f(0.0)), mark * more);
  if (weight > 0.0) {
    let s = sum / weight;
    // Where the finer ground drops away under a blend of two levels (the
    // brink of a fall) there is no column of water that high.
    let level = select(s.x, min(s.x, bed + 1.6 * max(s.y, 0.0) + 0.3), m == 0 && flooded == 0.0);
    // Low ground behind a rim that the water does not come over stays dry.
    let dried = mark > 0.0 && level < bed + 0.06 && level - risen / weight > max(bed, level + 0.02);
    if (reached || level <= bed) { out = vec4f(bed, level, pack_flow(s.zw), mark * (clamp(foam / weight * R.foam, 0.0, 1.0) * 0.99 + more + select(0.0, 131072.0, dried))); }
  }
  textureStore(baseOut, texel(i), out);
}

// ---- once a frame: new cells, the ground, moving bodies, impulses
fn body_share(k: u32, p: vec2f) -> f32 {
  let a = V.body[k * 3u];       // x, z, underside, top
  let b = V.body[k * 3u + 1u];  // velocity x, z; half length, half width
  let c = V.body[k * 3u + 2u];  // cos, sin of its heading; how solid; foam
  let d = p - a.xy;
  let q = vec2f(d.x * c.x + d.y * c.y, d.y * c.x - d.x * c.y);
  let r = length(q / max(b.zw, vec2f(0.8 * P.dx)));
  return 1.0 - smoothstep(0.72, 1.12, r);
}
@compute @workgroup_size(8, 8)
fn prepare(@builtin(global_invocation_id) gid: vec3u) {
  let t = vec2i(gid.xy);
  let i = window(t);
  let p = place(i);
  let rest = textureLoad(base, t, 0);
  let flow = unpack_flow(rest.z);
  var s = textureLoad(S0, t, 0);
  var press = 0.0;
  let loose = rest_loose(rest.w);
  // (Nor was anything there where no ground was known.)
  if (fresh(i) || s.w > P.dry - 100.0) {
    let w = lead_at(t, i);
    s = vec4f(max(rest.y + w.x - rest.x, 0.0), flow + w.yz, rest.x);
    if (s.x < DRY) { s = vec4f(0.0, 0.0, 0.0, rest.x); }
  } else {
    press = textureLoad(loadIn, t, 0).x;
    // Ground that was changed moves under the water at a pace the waves can follow.
    let step = 6.0 * P.frameDt;
    let bed = clamp(rest.x, s.w - step, s.w + step);
    s.w = select(bed, rest.x, abs(rest.x - s.w) > 40.0);
    // Where its body of water rises or sinks it goes along, waves and all.
    let b = rest_body(rest.w);
    if (T.moving != 0u && b > 0u && rest.y > NOWHERE) {
      let now = T.now[b];
      let was = T.was[b];
      let add = rest.y - max(rest.y - now.x + was.x, was.z);
      if (s.x > DRY && !loose) { s.x = max(s.x + add, 0.0); }
      let faster = clamp((now.y + 0.02) / (was.y + 0.02), 0.8, 1.25);
      s.y *= faster;
      s.z *= faster;
    }
    // On land that is dry as a rule it comes to stand where all agree that it
    // stands, and goes when it goes: what is left of a flood behind a rim
    // would stay there for good. (A sea runs up its shore by itself.) Waves
    // are left alone.
    if (T.any != 0u && rest.w < 0.0 && T.now[b].w == 0.0 && !loose) {
      let off = max(rest.y - rest.x, 0.0) - s.x;
      s.x = max(s.x + off * (1.0 - exp(-P.frameDt * mix(0.15, select(1.5, 2.0, off > 0.0), smoothstep(0.04, 0.25, abs(off))))), 0.0);
    }
    // Water that was let loose (floods.js) is worked out for everybody on wide
    // cells. This water has the ground in all its detail and finds its own way,
    // but keeps to that: where the level changes slowly it goes along, and it
    // comes to stand where it should, the sooner the farther it is off. What
    // comes brings the speed that it has there.
    if (loose) {
      let was = textureLoad(before, t, 0).y;
      if (s.x > DRY && min(was, rest.y) > NOWHERE) {
        // (Not what is only a film: that would be under what counts as water with the next step,
        // come back from beside with the one after, and so on for as long as the level sinks.)
        let add = (rest.y - was) * select(1.0, smoothstep(DRY, 0.01, s.x), rest.y < was);
        s.x = max(s.x + add * (1.0 - smoothstep(0.15, 0.5, abs(add) / max(P.frameDt, 1e-4))), 0.0);
      }
      let off = max(rest.y - rest.x, 0.0) - s.x;
      // (On land that is dry as a rule what seeps away at its rim is missing in the middle soon:
      // there little comes back as fast as it goes.)
      let pace = mix(select(0.15, 0.6, off > 0.0 && rest.w < 0.0), select(1.5, 2.0, off > 0.0), smoothstep(0.04, 0.25, abs(off)));
      var comes = off * (1.0 - exp(-P.frameDt * pace));
      // Dry ground gets wet from where the water is; from below only where it
      // should be deep under it.
      if (off > 0.0 && s.x < 0.01) {
        let far = clamp(i32(ceil(0.5 / P.dx)), 1, 7);
        let near = max(max(at(i + vec2i(far, 0)).x, at(i - vec2i(far, 0)).x), max(at(i + vec2i(0, far)).x, at(i - vec2i(0, far)).x));
        comes *= max(smoothstep(0.01, 0.05, near), smoothstep(0.6, 1.4, off));
      }
      // What runs on over ground that is dry for all seeps away, the sooner the farther that is
      // from where all have water: it ends there as a film does. (Shut off from it cell by cell
      // it piled up against their corners, a hand high and more.)
      if (rest.y <= rest.x) { comes = min(comes, -s.x * (1.0 - exp(-(2.0 + 4.0 * smoothstep(0.0, 0.2, rest.x - rest.y)) * P.frameDt)) - 0.002 * P.frameDt); }
      s.x = max(s.x + comes, 0.0);
      let share = max(clamp(comes / max(s.x, 1e-3), 0.0, 1.0), 1.0 - exp(-P.frameDt * 0.25));
      s.y = mix(s.y, flow.x, share);
      s.z = mix(s.z, flow.y, share);
    }
    // What is left on land where nobody knows of any water seeps away. (A
    // beach has its own way with what the waves leave there.)
    if (rest.y < NOWHERE && !loose && P.sea == 0u) { s.x = max(s.x - 0.0004 * P.frameDt, 0.0); }
    // Water simulated elsewhere (a flood) leads this one gently.
    if (P.hold > 0.0) {
      let keep = 1.0 - exp(-P.frameDt * P.hold);
      s.x = mix(s.x, max(rest.y - rest.x, 0.0), keep);
      s.y = mix(s.y, flow.x, 0.5 * keep);
      s.z = mix(s.z, flow.y, 0.5 * keep);
    }
  }
  // Bodies: what of them is under the surface lifts the pressure head, the
  // water leaves and closes behind; their motion drags on what they touch.
  let level = s.w + press + s.x;
  var want = 0.0;
  var drag = vec3f(0.0);
  for (var k = 0u; k < P.bodies; k++) {
    let a = V.body[k * 3u];
    let b = V.body[k * 3u + 1u];
    let c = V.body[k * 3u + 2u];
    let d = p - a.xy;
    let reach = 1.2 * max(max(b.z, b.w), P.dx) + 2.0 * P.dx;
    if (dot(d, d) > reach * reach) { continue; }
    let w = body_share(k, p);
    let under = clamp(min(a.w, level) - max(a.z, s.w), 0.0, 3.0) * w;
    want = max(want, under * c.z);
    // (Legs that run step over the water more than they take it along.)
    if (under > 0.0) { drag += vec3f(b.xy, 1.0) * w * smoothstep(0.0, 0.12, under) * min(2.0 * c.z, 1.0); }
  }
  let draft = want;
  // Where water falls in, the pool heaves: lumps an arm across that come and
  // go several times a second and send waves out over it.
  let power = textureLoad(raftIn, t / 4, 0).w;
  if (power > 0.3 && s.x > 0.02) {
    let lump = gnoise(p * 1.9 + vec2f(P.time * 1.7, 0.0)) + 0.6 * gnoise(p * 3.7 - vec2f(0.0, P.time * 3.1));
    want = max(want, min(0.05 * log2(1.0 + power), 0.5 * s.x) * max(0.35 + lump, 0.0));
  }
  let follow = 1.0 - exp(-P.frameDt * 9.0);
  let limit = 7.0 * P.frameDt;
  press = max(press + clamp(follow * (want - press), -limit, limit), 0.0);
  if (press < 0.0005 && want == 0.0) { press = 0.0; }
  if (drag.z > 0.0 && s.x > 0.002) {
    let pull = 1.0 - exp(-P.frameDt * 5.0 * min(drag.z, 1.0) * surface_share(s.x, draft));
    s.y = mix(s.y, drag.x / drag.z, pull);
    s.z = mix(s.z, drag.y / drag.z, pull);
  }
  for (var k = 0u; k < P.impulses; k++) {
    let a = V.push[k * 2u];       // x, z, radius, lift
    let b = V.push[k * 2u + 1u];  // push x, push z, away from the middle, foam
    let d = p - a.xy;
    let r2 = dot(d, d) / max(a.z * a.z, 1e-4);
    // (Nothing is poured where no ground is known.)
    if (r2 >= 6.0 || s.w > P.dry - 100.0) { continue; }
    let w = exp(-r2);
    // Water poured on dry ground is water too. A hollow needs some to dig in,
    // and what is dug out stands around it as a rim.
    s.x = max(s.x + a.w * w * select((1.0 - r2) * min(1.0, s.x / 0.05), 1.0, a.w > 0.0), 0.0);
    if (s.x > 0.002) {
      let push = (b.xy + normalize(d + 1e-5) * b.z * sqrt(r2)) * w * surface_share(s.x, a.z);
      s.y += push.x;
      s.z += push.y;
    }
  }
  if (!(finite(s.x) && finite(s.y) && finite(s.z))) { s = vec4f(max(rest.y - rest.x, 0.0), 0.0, 0.0, rest.x); }
  textureStore(S1, t, s);
  textureStore(loadOut, t, vec4f(press, 0.0, 0.0, 0.0));
}

// ---- momentum
// (Where waves of the sea lose height they push the water on, up a slope: raised_at.)
fn head(i: vec2i, s: vec4f) -> f32 { return s.x + s.w + textureLoad(loadIn, texel(i), 0).x - raised_at(i); }
@compute @workgroup_size(8, 8)
fn momentum(@builtin(global_invocation_id) gid: vec3u) {
  let t = vec2i(gid.xy);
  let i = window(t);
  let C = textureLoad(S0, t, 0);
  let E = at(i + vec2i(1, 0));
  let S = at(i + vec2i(0, 1));
  if (C.x + E.x + S.x < DRY) {
    textureStore(S1, t, vec4f(C.x, 0.0, 0.0, C.w));
    return;
  }
  let W = at(i + vec2i(-1, 0));
  let N = at(i + vec2i(0, -1));
  let EE = at(i + vec2i(2, 0));
  let SS = at(i + vec2i(0, 2));
  let SE = at(i + vec2i(1, 1));
  let NE = at(i + vec2i(1, -1));
  let SW = at(i + vec2i(-1, 1));
  let k = P.dt / P.dx;
  let headC = head(i, C);
  let known = textureLoad(base, t, 0);
  let rough = rest_drag(known.w);
  let grip = P.g * rough * rough;
  // On land grass, stones and dust hold it back, the thinner it is the more: so
  // a flood comes with an edge and not as a film (flood-sim.js, speed).
  let bush = select(0.0, 8.0, known.w < 0.0 && rest_loose(known.w));

  let qxW = face_depth(W, C, W.y) * W.y;
  let hE = face_depth(C, E, C.y);
  let qxC = hE * C.y;
  let qxE = face_depth(E, EE, E.y) * E.y;
  let qzN = face_depth(N, C, N.z) * N.z;
  let hS = face_depth(C, S, C.z);
  let qzC = hS * C.z;
  let qzS = face_depth(S, SS, S.z) * S.z;
  let qzE = face_depth(E, SE, E.z) * E.z;
  let qzNE = face_depth(NE, E, NE.z) * NE.z;
  let qxS = face_depth(S, SE, S.y) * S.y;
  let qxSW = face_depth(SW, S, SW.y) * SW.y;

  // A viscosity on converging flow alone takes out the short waves that
  // shallow-water theory lets run too fast; currents and bores keep theirs.
  // A long wave steepens in this theory until its front is a wall. As long as
  // it does not break, a real one's is about as long as the water is deep: in
  // the sea the viscosity grows with how fast the water comes together there
  // (as von Neumann and Richtmyer have it), which leaves gentle waves alone.
  let unit = P.dt / (P.dx * P.dx);
  let gentle = min(P.calm * unit, 0.07);
  let wall = select(0.0, FRONTS, P.sea > 0u) * unit / P.dx;
  let outC = qxC - qxW + qzC - qzN;
  let outE = qxE - qxC + qzE - qzNE;
  let outS = qxS - qxSW + qzS - qzC;

  var u = 0.0;
  if (hE > DRY) {
    let hm = face_column(C, E, hE);
    let a = 0.5 * (qxW + qxC);
    let b = 0.5 * (qxC + qxE);
    let c = 0.5 * (qzN + qzNE);
    let d = 0.5 * (qzC + qzE);
    let adv = max(a, 0.0) * (C.y - W.y) + min(b, 0.0) * (E.y - C.y)
            + max(c, 0.0) * (C.y - N.y) + min(d, 0.0) * (S.y - C.y);
    u = C.y - k * adv / max(hm, 0.004) - face_gravity(C, E, k) * k * face_drop(C, E, headC, head(i + vec2i(1, 0), E))
      + min(gentle + wall * hm * max(-0.5 * (outE + outC), 0.0), 0.07 * min(1.0, 3.0 - 6.0 * k * k * face_gravity(C, E, k) * hm)) * smoothstep(0.015, 0.12, min(C.x, E.x)) * (outE - outC) / max(hm, 0.004);
    let vm = 0.25 * (C.z + E.z + N.z + NE.z);
    let speed = sqrt(u * u + vm * vm);
    let hf = max(hm, 0.002);
    let thin = max(1.0 - 10.0 * hf, 0.0);
    u /= 1.0 + P.dt * (grip * (1.0 + bush * thin * thin) * speed / pow(hf, 4.0 / 3.0) + 3.0e-6 / (hf * hf));
    let cap = min(mix(FLOW_COURANT_THIN, FLOW_COURANT_DEEP, deep_share(hf)) / k, 3.2 * sqrt(P.g * (hf + 0.02)));
    u = clamp(u, -cap, cap);
  }
  var v = 0.0;
  if (hS > DRY) {
    let hm = face_column(C, S, hS);
    let a = 0.5 * (qzN + qzC);
    let b = 0.5 * (qzC + qzS);
    let c = 0.5 * (qxW + qxSW);
    let d = 0.5 * (qxC + qxS);
    let adv = max(a, 0.0) * (C.z - N.z) + min(b, 0.0) * (S.z - C.z)
            + max(c, 0.0) * (C.z - W.z) + min(d, 0.0) * (E.z - C.z);
    v = C.z - k * adv / max(hm, 0.004) - face_gravity(C, S, k) * k * face_drop(C, S, headC, head(i + vec2i(0, 1), S))
      + min(gentle + wall * hm * max(-0.5 * (outS + outC), 0.0), 0.07 * min(1.0, 3.0 - 6.0 * k * k * face_gravity(C, S, k) * hm)) * smoothstep(0.015, 0.12, min(C.x, S.x)) * (outS - outC) / max(hm, 0.004);
    let um = 0.25 * (C.y + S.y + W.y + SW.y);
    let speed = sqrt(v * v + um * um);
    let hf = max(hm, 0.002);
    let thin = max(1.0 - 10.0 * hf, 0.0);
    v /= 1.0 + P.dt * (grip * (1.0 + bush * thin * thin) * speed / pow(hf, 4.0 / 3.0) + 3.0e-6 / (hf * hf));
    let cap = min(mix(FLOW_COURANT_THIN, FLOW_COURANT_DEEP, deep_share(hf)) / k, 3.2 * sqrt(P.g * (hf + 0.02)));
    v = clamp(v, -cap, cap);
  }
  if (i.x >= P.cells.x - 1) { u = 0.0; }
  if (i.y >= P.cells.y - 1) { v = 0.0; }
  textureStore(S1, t, vec4f(C.x, u, v, C.w));
}

// ---- continuity; the rim follows the water outside
@compute @workgroup_size(8, 8)
fn continuity(@builtin(global_invocation_id) gid: vec3u) {
  let t = vec2i(gid.xy);
  let i = window(t);
  let C = textureLoad(S0, t, 0);
  let E = at(i + vec2i(1, 0));
  let S = at(i + vec2i(0, 1));
  var W = at(i + vec2i(-1, 0));
  var N = at(i + vec2i(0, -1));
  if (i.x == 0) { W.y = 0.0; }
  if (i.y == 0) { N.z = 0.0; }
  let out = face_depth(C, E, C.y) * C.y - face_depth(W, C, W.y) * W.y
          + face_depth(C, S, C.z) * C.z - face_depth(N, C, N.z) * N.z;
  var s = C;
  s.x = max(C.x - P.dt / P.dx * out, 0.0);
  let e = inset(i);
  let o = outer(t, i, s, e);
  if (o.w > 0.0) {
    s.x = mix(s.x, max(o.x - s.w, 0.0), o.w);
    s.y = mix(s.y, o.y, o.w);
    s.z = mix(s.z, o.z, o.w);
  }
  textureStore(S1, t, s);
}
`

// What lies outside: a level, a velocity and how strongly the cell is drawn
// to them this step. For water that rests or runs as it was cooked:
export const outerRest=/* wgsl */`
struct Outer { none: vec4f }
fn outer(t: vec2i, i: vec2i, s: vec4f, e: f32) -> vec4f {
  if (e >= P.rim && P.held == 0u) { return vec4f(0.0); }
  let rest = textureLoad(base, t, 0);
  let q = max(1.0 - e / P.rim, rest_hold(rest.w));
  if (q <= 0.0) { return vec4f(0.0); }
  return vec4f(rest.y, unpack_flow(rest.z), 1.0 - exp(-P.dt * 14.0 * q * q));
}
`

// Where there is no sea there are no long waves (sea-wgsl.js has the others),
// and nothing leads the live water to them.
export const noSwell=/* wgsl */`
fn swell_at(t: vec2i, i: vec2i) -> vec4f { return vec4f(0.0); }
fn lead_at(t: vec2i, i: vec2i) -> vec4f { return vec4f(0.0); }
fn raised_at(i: vec2i) -> f32 { return 0.0; }
`
