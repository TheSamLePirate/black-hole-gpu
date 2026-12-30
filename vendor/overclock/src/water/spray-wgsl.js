// Water in the air: single drops, and shreds (torn water that is still
// together, a hand to an arm across). One pool on the GPU. What throws them:
//   fallen  the landing of each strip of falling water (falls-wgsl.js), in
//           step with the lumps that arrive there
//   broken  water that breaks, boils on a standing wave or runs into a rock
//   curled  a wave of the sea that turns over (barrels-wgsl.js): what the wind
//           tears off its crest, the edge of its lip, and where that comes down
//   thrown  splashes asked for by the game
// Then `fly` moves all of them, lets them land, and lists the living for one
// indirect draw. Nothing here is shared between players.
//
// The drag of a drop, the minimum size on the screen and the glitter of
// tumbling drops follow Swash by Zicore (src/render/spray), MIT, Copyright
// (c) 2026 Zicore; licence text in LICENSES.md here.
//
// A drop:  p  x y z, radius
//          v  velocity, age
//          k  life (0: free), kind + seed, level of what is under it above
//             the datum, how much of the sun it sees
import {commonWgsl,noiseWgsl} from './flow-wgsl.js'
import {FRONT_BLOCK} from './surf-wgsl.js'
import {FALL_ROWS,FALL_STRIDE,FALL_MOST} from './falls-wgsl.js'
import {crestWgsl,FIRST_PIECES,PIECE_STRIDE} from './barrels-wgsl.js'
import {DROPS_TILE,DROPS_SIZE as SIZE} from './drops.js'

export const MAX_THROWS=32
export const SPRAY_FIELDS={eye:'vec3f',time:'f32',wind:'vec2f',dt:'f32',amount:'f32',seed:'u32',most:'u32',throws:'u32',rain:'f32',near:'vec4f',reach:'f32',span:'f32'}
// a: x y z, radius of the ring it starts from. b: direction, speed.
// c: first of its particles, how many, spread 0..1, size of the shreds.
// d: how many of them are shreds, 0..1; radius of a middling drop.
export const THROW_FLOATS=16
export const sprayWgsl=/* wgsl */`
struct Drop { p: vec4f, v: vec4f, k: vec4f }
struct Throw { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(1) var<uniform> F: Spray;
@group(0) @binding(2) var S: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
@group(0) @binding(4) var<storage, read_write> pool: array<Drop>;
@group(0) @binding(5) var<storage, read_write> alive: array<u32>;
@group(0) @binding(6) var<storage, read_write> args: array<atomic<u32>, 5>;
@group(0) @binding(7) var<storage, read_write> head: atomic<u32>;
@group(0) @binding(8) var<storage, read> strips: array<vec4f>;
@group(0) @binding(9) var flow: texture_2d<f32>;
@group(0) @binding(10) var shade: texture_2d<f32>;
@group(0) @binding(11) var<storage, read> throws: array<Throw>;
@group(0) @binding(12) var roller: texture_2d<f32>;
@group(0) @binding(13) var shown: texture_2d<f32>;
@group(0) @binding(16) var<storage, read> drawn: array<u32, 15>;   // of the pieces: how many near ones [1], farther ones [6], far ones [11]
@group(0) @binding(17) var curls: texture_2d<f32>;                 // where a wave turned over (barrels-wgsl.js): once in F.span metres
${commonWgsl}
${noiseWgsl}
${crestWgsl(14,15)}
const BLOCK = ${FRONT_BLOCK}u;
var<private> dice: u32;
fn roll() -> f32 {
  dice = dice * 747796405u + 2891336453u;
  let w = ((dice >> ((dice >> 28u) + 4u)) ^ dice) * 277803737u;
  return f32(((w >> 22u) ^ w) >> 8u) / 16777216.0;
}
fn start(a: u32, b: u32) { dice = a * 747796405u + b * 2891336453u + F.seed * 277803737u + 1u; _ = roll(); _ = roll(); }
fn ball() -> vec3f {
  let y = roll() * 2.0 - 1.0;
  let a = roll() * 6.2831853;
  return vec3f(cos(a) * sqrt(1.0 - y * y), y, sin(a) * sqrt(1.0 - y * y)) * pow(roll(), 0.3333);
}
// So many this frame, on average; never the same number in all of them.
fn some(rate: f32) -> u32 { return min(u32(rate * F.dt + roll()), 40u); }
const DROP = 0.0;
const SHRED = 1.0;
const CLUSTER = 2.0;   // a cloud of drops and threads
const MIST = 4.0;
const VEIL = 3.0;      // one of the finest only, that one sees through
fn born(p: vec3f, v: vec3f, radius: f32, life: f32, kind: f32) {
  // Somewhere within the frame, or a stream of drops has gaps.
  let late = roll() * F.dt;
  let at = atomicAdd(&head, 1u) % F.most;
  pool[at] = Drop(vec4f(p + v * late, radius), vec4f(v - vec3f(0.0, 9.81 * late, 0.0), late), vec4f(life, kind + 0.999 * roll(), -1e3, 1.0));
}
fn cell(p: vec2f) -> vec2i { return vec2i(floor(p / P.dx)) - P.origin; }
fn inside(i: vec2i) -> bool { return all(i >= vec2i(0)) && all(i < P.cells); }

@compute @workgroup_size(64)
fn fallen(@builtin(global_invocation_id) id: vec3u) {
  let n = u32(strips[${FALL_MOST*FALL_STRIDE}u].x);
  if (id.x >= n) { return; }
  let at = id.x * ${FALL_STRIDE}u;
  let a = strips[at + ${FALL_ROWS-1}u];
  let b = strips[at + ${2*FALL_ROWS+1}u];
  let before = strips[at + ${FALL_ROWS-2}u];
  let what = strips[at + ${FALL_ROWS}u];
  let lie = strips[at + ${FALL_ROWS+1}u];
  let away = distance(0.5 * (a.xyz + b.xyz), F.eye);
  // A strip that was torn apart on its way lands nowhere in particular.
  if (away > 90.0 || distance(a.xz, b.xz) > 1.2) { return; }
  start(id.x, 17u);
  let tau = a.w % 100.0;
  let v = (a.xyz - before.xyz) / max(tau - before.w % 100.0, 0.02);
  let speed = length(v);
  let q = what.x * (lie.w % 2.0);
  let out = normalize(vec3f(v.x, 0.0, v.z) + vec3f(1e-4, 0.0, 0.0));
  let i = cell(0.5 * (a.xz + b.xz));
  var depth = 0.5;
  if (inside(i)) { depth = textureLoad(S, texel(i), 0).x; }
  let hard = 1.0 - smoothstep(0.03, 0.25, depth);
  // What arrives now left the lip tau ago, in lumps.
  let birth = F.time - tau;
  let lump = smoothstep(-0.35, 0.6, gnoise(vec2f(lie.x * 1.1, birth * 2.3)) + 0.6 * gnoise(vec2f(lie.x * 3.7, birth * 7.0)));
  let work = F.amount * sqrt(q / 0.3) * speed / 12.0;
  let far = clamp(16.0 / away, 0.12, 1.0);
  let size = 0.034 * sqrt(what.w) * clamp(sqrt(q / 0.25), 0.35, 1.15);
  for (var k = some(42.0 * work * far * (0.3 + 1.4 * lump)); k > 0u; k--) {
    let r = roll();
    let up = speed * (mix(0.06, 0.33, r * sqrt(r)) + 0.08 * hard * roll()) * (0.65 + 0.5 * lump);
    let side = ball();
    let level = out * speed * mix(-0.05, 0.20, roll()) + vec3f(side.x, 0.0, side.z) * speed * 0.11;
    let p = mix(a.xyz, b.xyz, roll()) + vec3f(side.x, 0.0, side.z) * size * 1.5 + vec3f(0.0, 0.3 * size, 0.0);
    born(p, vec3f(level.x, up, level.z), size * mix(0.55, 1.6, roll()) / sqrt(far), clamp(0.21 * up + 0.14, 0.2, 1.5), select(SHRED, CLUSTER, roll() < smoothstep(7.0, 18.0, what.w)));
  }
  for (var k = some(70.0 * work * clamp(1.5 - away / 24.0, 0.0, 1.0) * (0.15 + 1.6 * lump)); k > 0u; k--) {
    let r = roll();
    let up = speed * (mix(0.08, 0.40, r * r) + 0.09 * hard * roll());
    let side = ball();
    let level = out * speed * mix(-0.06, 0.26, roll()) + vec3f(side.x, 0.0, side.z) * speed * 0.18;
    born(mix(a.xyz, b.xyz, roll()) + vec3f(0.0, 0.02, 0.0), vec3f(level.x, up, level.z), 0.0021 * exp(1.1 * (roll() + roll() - 1.0)), 3.0, DROP);
  }
}

// How far a wave that turns over has the water there, from when it stands up until
// long after its lip came down. What flies about that is thrown by \`curled\` and
// tears off it in clumps (clumps-wgsl.js).
fn turns_over(p: vec2f) -> f32 {
  let c = textureLoad(curls, vec2i(fract(p / F.span) * vec2f(textureDimensions(curls))), 0);
  return clamp(1.0 - c.x + 5.0 * c.y, 0.0, 1.0);
}

// The crest of a wave that breaks tears: pieces of it fly up and ahead, as
// high as the wave is, and most of them fall back into it. b: the first
// cell of a block. front: how fast it runs, how hard it breaks, both times
// how much of the block it covers.
fn crest(b: vec2i, front: vec4f) {
  let run = front.xy / max(front.w, 0.01);
  let pace = length(run);
  let side = i32(BLOCK);
  let middle = place(window(b + side / 2));
  let level = textureLoad(shown, b + side / 2, 0).x + P.datum;
  let away = distance(vec3f(middle.x, level, middle.y), F.eye);
  if (pace < 0.6 || away > F.reach) { return; }
  // A square further out leaves to the near one what lies in it.
  if (all(middle > F.near.xy) && all(middle < F.near.zw)) { return; }
  let ahead = run / pace;
  // How high the wave is that runs so fast, and how far its face reaches.
  let high = clamp(0.075 * pace * pace, 0.12, 3.0);
  let blocks = f32(BLOCK) * P.dx / 0.5;
  // It does not throw evenly: here and there a spurt goes up, all of it the
  // same way, and is over in the blink of an eye.
  let spurt = pow(clamp(0.55 + 1.2 * gnoise(middle * 1.6 + vec2f(F.time * 1.3, -F.time * 1.1)), 0.0, 1.5), 4.0);
  let lean = vec2f(gnoise(middle * 2.3 + vec2f(-F.time * 1.7, F.time * 1.9)), gnoise(middle * 2.1 + vec2f(F.time * 1.5, F.time * 1.2) + 17.3));
  // They leave the tops of its lumps, which are drawn so far above it.
  let broken_ = clamp(front.z / max(front.w, 0.01), 0.0, 1.0);
  let lumps = 0.11 * broken_ * smoothstep(0.1, 0.5, high);
  let throws = spurt * front.z * smoothstep(0.2, 0.6, broken_) * blocks * blocks * (1.0 - turns_over(middle));
  // Drops, up to the thickness of a thumb: how many are larger than a size falls
  // with its power of two and a half. Those too small to be seen from here
  // are left out.
  let least = max(0.0011, 0.00021 * away);
  for (var k = some(F.amount * 900.0 * smoothstep(0.08, 0.6, high) * pow(0.0025 / least, 2.5) * throws * clamp(1.6 - away / 20.0, 0.0, 1.0)); k > 0u; k--) {
    let t = b + min(vec2i(vec2f(roll(), roll()) * f32(BLOCK)), vec2i(side - 1));
    if (roll() > 1.1 * textureLoad(flow, t, 0).z) { continue; }
    let p = place(window(t)) + (vec2f(roll(), roll()) - 0.5) * P.dx - ahead * high * mix(0.2, 1.6, roll());
    let i = cell(p);
    if (!inside(i)) { continue; }
    let z = textureLoad(shown, texel(i), 0);
    if (z.y < 0.01) { continue; }
    let r = roll();
    let o = ball();
    let v = vec3f(run.x, 0.0, run.y) * mix(0.85, 1.35, roll()) + vec3f(o.x + 1.6 * lean.x, 0.0, o.z + 1.6 * lean.y) * 0.22 * pace + vec3f(0.0, sqrt(high) * mix(1.5, 4.8, r * r), 0.0);
    born(vec3f(p.x, z.x + P.datum + 0.02 + lumps, p.y), v, min(least * pow(1.0 - 0.995 * roll(), -0.4), 0.0032), 2.0, DROP);
  }
}
// The same for the square around the near one, where waves break further out.
@compute @workgroup_size(8, 8)
fn crests(@builtin(global_invocation_id) gid: vec3u) {
  let front = textureLoad(roller, vec2i(gid.xy), 0);
  if (front.z <= 0.1) { return; }
  start(gid.x + gid.y * 512u, 31u);
  crest(vec2i(gid.xy) * i32(BLOCK), front);
}

// One piece of the crest of a wave that turns over. Its lip tears along the edge
// and throws threads ahead; where it comes down the water in front of it is
// struck up as high as the wave was; and what the crest loses to the air before
// that hangs behind it. (heights and stages: see barrel-shape.js)
@compute @workgroup_size(64)
fn curled(@builtin(global_invocation_id) id: vec3u) {
  let n = id.x;
  if (n >= ${FIRST_PIECES[2]}u) { if (n - ${FIRST_PIECES[2]}u >= drawn[11]) { return; } }
  else if (n >= ${FIRST_PIECES[1]}u) { if (n - ${FIRST_PIECES[1]}u >= drawn[6]) { return; } }
  else if (n >= drawn[1]) { return; }
  start(n, 37u);
  let long = distance(pieces[${PIECE_STRIDE}u * n].xy, pieces[${PIECE_STRIDE}u * n + 4u].xy);
  let one = crest_of(n, 0.5);
  if (one.since < -1.0 || one.since > 3.0 || one.high < 0.2) { return; }
  let sea = P.tide + one.top - one.high;      // where the table has its nothing
  let away = distance(vec3f(one.at.x, P.tide, one.at.y), F.eye);
  if (away > F.reach) { return; }
  let way = vec3f(one.way.x, 0.0, one.way.y);
  let pace = sqrt(9.81 * one.high);
  let run = barrel_SPEED * pace;
  // (Far off one sees no single ones: fewer, and larger.)
  let far = clamp(12.0 / away, 0.12, 1.0);
  let large = one.high / sqrt(far);
  let least = max(0.0011, 0.00021 * away);
  let fine = pow(0.0025 / least, 2.5) * clamp(1.6 - away / 24.0, 0.0, 1.0);
  let much = F.amount * one.share * long / pow(one.high, 0.5);
  let throws = smoothstep(0.54, 0.89, one.strong);
  // What leaves together goes together: jets, that change from blink to blink.
  let jet = clamp(0.5 + 1.1 * gnoise(vec2f(one.s * 1.9, F.time * 2.6)), 0.05, 1.3);
  let lean = vec2f(gnoise(vec2f(one.s * 2.7 + 9.0, F.time * 3.1)), gnoise(vec2f(one.s * 2.3 - 5.0, -F.time * 2.7)));
  // Off the edge of the lip, from the moment that it is thrown.
  // (What is torn off it in pieces, and what goes up as one mass where it comes down,
  // are clumps: clumps-wgsl.js. These are the single drops around them.)
  let lip = smoothstep(0.0, 0.5, one.since) * (1.0 - smoothstep(1.7, 2.0, one.since)) * throws;
  if (lip > 0.0) {
    for (var k = some(much * lip * 1100.0 * fine * jet); k > 0u; k--) {
      let c = crest_of(n, roll());
      let tip = barrel_point(c, 50);
      let next = barrel_corner(c.stage + 0.12, 50);
      let o = ball();
      let v = way * run + vec3f(way.x * (next.x - tip.x), next.y - tip.y, way.z * (next.x - tip.x)) / 0.12 * pace;
      let place = vec3f(c.at.x, sea + tip.y * c.high, c.at.y) + way * tip.x * c.high;
      born(place + o * 0.03 * c.high, v * mix(0.95, 1.15, roll()) + o * 0.3 * pace, min(least * pow(1.0 - 0.995 * roll(), -0.4), 0.0032), 2.0, DROP);
    }
  }
  // Where it comes down: most of it low, some as high again as the wave.
  let down = smoothstep(1.5, 1.8, one.since) * (1.0 - smoothstep(2.4, 3.2, one.since)) * mix(0.15, 1.0, throws);
  if (down > 0.0) {
    for (var k = some(much * down * 3200.0 * fine * jet); k > 0u; k--) {
      let c = crest_of(n, roll());
      let o = ball();
      let r = roll();
      let x = 0.95 + 0.4 * roll() + 0.4 * max(c.since - barrel_LANDS, 0.0);
      let place = vec3f(c.at.x, sea + mix(0.3, 0.8, roll()) * c.high, c.at.y) + way * x * c.high;
      let v = way * run * mix(0.5, 1.5, roll()) + vec3f(o.x + 0.8 * lean.x, 0.0, o.z + 0.8 * lean.y) * 0.4 * pace + vec3f(0.0, pace * mix(0.3, 1.5, r * r), 0.0);
      born(place, v, min(least * pow(1.0 - 0.995 * roll(), -0.4), 0.0034), 3.0, DROP);
    }
  }
  // Off its crest, while it stands up and is thrown, the wind takes some if it
  // blows against it: fine, and left behind. (It runs with most winds of the sea.)
  let blows = smoothstep(1.0, 9.0, -dot(F.wind, one.way));
  let mane = smoothstep(-0.9, 0.4, one.since) * (1.0 - smoothstep(1.9, 2.6, one.since));
  let veils = 120.0 * far * blows;
  let loose = 500.0 * fine * jet * (0.15 + 1.6 * blows);
  for (var k = some(much * mane * (veils + loose)); k > 0u; k--) {
    let c = crest_of(n, roll());
    let top = barrel_corner(c.stage, 40 + i32(8.0 * roll()));
    let o = ball();
    let place = vec3f(c.at.x, sea + top.y * c.high + 0.02, c.at.y) + way * top.x * c.high;
    let v = way * run * mix(0.7, 1.0, roll()) + o * 0.12 * pace + vec3f(0.0, pace * mix(0.1, 0.65, roll() * roll()), 0.0);
    if (roll() * (veils + loose) < veils) { born(place, v, large * mix(0.1, 0.25, roll()), mix(0.5, 1.2, roll()) * sqrt(c.high), VEIL); }
    else { born(place, v, min(least * pow(1.0 - 0.995 * roll(), -0.4), 0.0026), 2.0, DROP); }
  }
}

// A wave runs into something solid, so fast (metres a second): the water goes
// up it, in tongues of an arm's width that tear into threads and drops, and
// falls back. t: the cell, for how many cells it stands.
fn strike(t: vec2i, fast: f32, cells: f32) {
  let i = window(t);
  let s = textureLoad(S, t, 0);
  let top = s.x + s.w;
  var wall = vec2f(0.0);
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      if (x == 0 && y == 0) { continue; }
      let o = vec2f(f32(x), f32(y));
      let ground = textureLoad(S, texel(i + vec2i(x, y)), 0).w;
      wall += o / dot(o, o) * max(blocks_wave(ground - s.w, s.x), smoothstep(0.02, 0.12, ground - top));
    }
  }
  if (dot(wall, wall) < 0.02) { return; }
  let n = normalize(wall);
  let q = place(i);
  let away = distance(vec3f(q.x, top, q.y), F.eye);
  if (away > 90.0) { return; }
  // Along the wall some places throw high and others hardly at all, and that
  // changes from one blink to the next.
  let along = vec2f(q.x + q.y * 0.37, q.y - q.x * 0.21);
  let tongue = clamp(0.55 + 0.9 * gnoise(along * 2.3 + vec2f(F.time * 2.1, -F.time * 1.7)), 0.08, 1.2);
  // What leaves together goes the same way: jets, that lean and fan out.
  let lean = vec2f(gnoise(along * 5.1 + vec2f(-F.time * 4.3, F.time * 3.1)), gnoise(along * 4.7 + vec2f(F.time * 3.7, F.time * 4.9) + 31.7)) * vec2f(1.1, 0.7);
  // (Over a stone that hardly stands out of it the wave runs on.)
  var peak = -1e6;
  for (var k = 1; k <= 4; k++) { peak = max(peak, textureLoad(S, texel(i + vec2i(round(n * 0.5 * f32(k) / P.dx))), 0).w); }
  let whole = mix(0.5, 1.0, smoothstep(0.0, 0.4, peak - top));
  let pace = (fast + 0.35) * whole;
  let far = clamp(16.0 / away, 0.12, 1.0);
  let much = F.amount * cells * P.dx * min(fast * 1.4, 2.0) * tongue * whole;
  // Its body: clouds of drops too many to count.
  for (var k = some(90.0 * much * far * smoothstep(0.35, 1.1, fast)); k > 0u; k--) {
    let r = roll();
    let o = ball();
    let up = pace * tongue * mix(0.3, 1.9, r);
    let side = vec2f(-n.y, n.x) * (lean.x + 0.3 * o.x) + n * (lean.y - 0.1 + 0.25 * o.z);
    let p = q + (vec2f(roll(), roll()) - 0.5) * P.dx;
    let size = mix(0.10, 0.24, roll()) * sqrt(pace);
    born(vec3f(p.x, top - 0.2 * size, p.y), vec3f(side.x * pace, up, side.y * pace), size, clamp(0.2 * up + 0.25, 0.3, 1.3), CLUSTER);
  }
  // Lumps, few of them large: those stay low, what is small flies high.
  for (var k = some(900.0 * much * far); k > 0u; k--) {
    let r = roll();
    let o = ball();
    let small = roll();
    let up = pace * tongue * mix(0.45, 2.1, r * sqrt(r)) * mix(0.7, 1.15, small);
    let side = vec2f(-n.y, n.x) * (lean.x + 0.34 * o.x) + n * (lean.y - 0.12 + 0.30 * o.z);
    let p = q + (vec2f(roll(), roll()) - 0.5) * P.dx + n * P.dx * roll();
    let size = 0.09 * exp(-(1.9 + 0.5 * pace) * sqrt(small)) * sqrt(pace) / sqrt(far);
    born(vec3f(p.x, top + 0.2 * size, p.y), vec3f(side.x * pace, up, side.y * pace), size, clamp(0.2 * up + 0.15, 0.2, 1.3), select(SHRED, CLUSTER, r > 0.35));
  }
  // Drops, up to the thickness of a thumb: how many falls with the third
  // power of their size.
  for (var k = some(2600.0 * much * clamp(1.4 - away / 26.0, 0.0, 1.0)); k > 0u; k--) {
    let r = roll();
    let o = ball();
    let up = pace * tongue * mix(0.5, 2.7, r * r);
    let side = vec2f(-n.y, n.x) * (0.8 * lean.x + 0.55 * o.x) + n * (0.8 * lean.y - 0.15 + 0.45 * o.z);
    let p = q + (vec2f(roll(), roll()) - 0.5) * P.dx;
    born(vec3f(p.x, top + 0.02, p.y), vec3f(side.x * pace, up, side.y * pace), 0.0015 / sqrt(1.0 - 0.978 * roll()), 3.0, DROP);
  }
}

@compute @workgroup_size(8, 8)
fn broken(@builtin(global_invocation_id) gid: vec3u) {
  let b = vec2i(gid.xy) * i32(BLOCK);
  start(gid.x + gid.y * 512u, 29u);
  for (var k = 0; k < 4; k++) {
    let c = b + vec2i(k & 1, k >> 1u) * 2 + vec2i(vec2f(roll(), roll()) * 1.999);
    let fast = textureLoad(flow, c, 0).w - 1.0;
    if (fast > 0.0) { strike(c, fast, 4.0); }
  }
  let t = b + vec2i(vec2f(roll(), roll()) * 3.999);
  if (F.rain > 0.0) {
    // Where rain hits, the water jumps up a hand's breadth.
    let s = textureLoad(S, t, 0);
    let q = place(window(t));
    let near = clamp(1.3 - distance(vec3f(q.x, s.x + s.w, q.y), F.eye) / 9.0, 0.0, 1.0);
    if (s.x > 0.004 && near > 0.0) {
      for (var k = some(F.amount * F.rain * near * near * 3600.0 * P.dx * P.dx); k > 0u; k--) {
        let at = q + (vec2f(roll(), roll()) - 0.5) * P.dx;
        born(vec3f(at.x, s.x + s.w + 0.004, at.y), vec3f(0.5 * (roll() - 0.5), mix(0.5, 1.4, roll()), 0.5 * (roll() - 0.5)), 0.0016 * exp(0.9 * (roll() - 0.5)), 0.35, DROP);
      }
    }
  }
  let front = textureLoad(roller, vec2i(gid.xy), 0);
  if (front.z > 0.1) { crest(b, front); }
  let g = textureLoad(flow, t, 0);
  let f = vec4f(g.xyz, g.w * (1.0 - 0.7 * front.z) * (1.0 - turns_over(place(window(t)))));
  if (f.w < 0.3) { return; }
  let s = textureLoad(S, t, 0);
  if (s.x < 0.01) { return; }
  let i = window(t);
  let p = place(i);
  let here = vec3f(p.x, s.x + s.w, p.y);
  let away = distance(here, F.eye);
  if (away > 60.0) { return; }
  let speed = length(f.xy);
  let hard = smoothstep(0.3, 1.0, f.w);
  let near = clamp(1.4 - away / 28.0, 0.0, 1.0);
  // (In a sea it is fronts that throw something up, crest and the clumps on them: what
  // they leave behind is as wild for a while, but it only lies there.)
  for (var k = some(F.amount * 16.0 * hard * hard * clamp(16.0 / away, 0.15, 1.0) * select(1.0, 0.0, P.sea > 0u)); k > 0u; k--) {
    let side = ball();
    let up = (0.35 + 0.55 * speed) * mix(0.4, 1.5, roll()) * hard;
    let v = vec3f(f.x, 0.0, f.y) * mix(0.4, 1.1, roll()) + vec3f(side.x, 0.0, side.z) * 0.5 * hard + vec3f(0.0, up, 0.0);
    born(here + vec3f(side.x, 0.1, side.z) * 0.2, v, mix(0.016, 0.055, roll() * roll()) * (0.7 + 0.3 * speed), clamp(0.2 * up + 0.12, 0.15, 0.7), SHRED);
  }
  for (var k = some(F.amount * 44.0 * hard * hard * near); k > 0u; k--) {
    let side = ball();
    let r = roll();
    let v = vec3f(f.x, 0.0, f.y) * mix(0.3, 1.2, roll()) + vec3f(side.x, 0.0, side.z) * 0.8 * hard + vec3f(0.0, (0.5 + 0.8 * speed) * mix(0.3, 1.7, r * r) * hard, 0.0);
    born(here + vec3f(side.x, 0.05, side.z) * 0.2, v, 0.0017 * exp(1.1 * (roll() + roll() - 1.0)), 2.0, DROP);
  }
}

@compute @workgroup_size(64)
fn thrown(@builtin(global_invocation_id) id: vec3u) {
  var o = throws[0];
  for (var n = 0u; n < F.throws; n++) { if (f32(id.x) >= throws[n].c.x) { o = throws[n]; } else { break; } }
  if (f32(id.x) >= o.c.x + o.c.y) { return; }
  start(id.x, 43u);
  let a = roll() * 6.2831853;
  let ring = vec3f(cos(a), 0.0, sin(a));
  let shred = roll() < o.d.x;
  let r = roll();
  let pace = o.b.w * mix(0.35, 1.0, r);
  let v = o.b.xyz * pace + ring * pace * o.c.z * mix(0.4, 1.0, roll()) + ball() * 0.18 * o.b.w;
  let p = o.a.xyz + ring * o.a.w * mix(0.6, 1.0, roll()) + vec3f(0.0, 0.02, 0.0);
  if (shred && roll() < o.d.z) { born(p, v * 0.8, o.c.w * mix(0.6, 1.5, roll()), mix(0.9, 2.1, roll()), MIST); }
  else if (shred) { born(p, v * 0.8, o.c.w * mix(0.5, 1.4, roll()), clamp(0.2 * v.y + 0.15, 0.2, 1.4), CLUSTER); }
  else { born(p, v, o.d.y * exp(1.3 * (roll() + roll() - 1.0)), 3.0, DROP); }
}

// How fast the air takes a drop along, per second: the drag of a ball.
fn drag(speed: f32, radius: f32) -> f32 {
  let re = max(2.0 * radius * speed / 1.5e-5, 0.05);
  let cd = max(24.0 / re * (1.0 + 0.15 * pow(re, 0.687)), 0.45);
  return 0.375 * cd * 0.0012 * speed / radius;
}
@compute @workgroup_size(64)
fn fly(@builtin(global_invocation_id) id: vec3u) {
  var d = pool[id.x];
  if (d.k.x <= 0.0) { return; }
  let dt = F.dt;
  d.v.w += dt;
  let kind = floor(d.k.y);
  let air = vec3f(F.wind.x, 0.0, F.wind.y) * 0.6;
  let rel = length(d.v.xyz - air);
  let k = select(0.9 + 0.35 * rel, drag(rel, d.p.w), kind == DROP);
  let hangs = kind == MIST;
  let v = select((d.v.xyz + (k * air - vec3f(0.0, 9.81, 0.0)) * dt) / (1.0 + k * dt), (d.v.xyz + vec3f(0.0, 0.25, 0.0) * dt) / (1.0 + 0.55 * dt), hangs);
  let p = d.p.xyz + v * dt;
  if (kind != DROP) { d.p.w += 0.055 * rel * dt; }
  let i = cell(p.xz);
  var gone = d.v.w > d.k.x;
  if (inside(i)) {
    let s = textureLoad(S, texel(i), 0);
    let top = s.x + s.w;
    // A drop is gone where it lands; a shred sinks in to its middle.
    if (p.y < top - select(0.5 * d.p.w, 0.0, kind == DROP) && (v.y < 0.0 || p.y < top - 0.3)) { gone = true; }
    d.k.z = top - P.datum;
    let h = textureSampleLevel(shade, smp, fract(p.xz / (vec2f(P.cells) * P.dx)), 0.0);
    // (The light a shred stands in, and some of what lights the white water
    // around it.)
    d.k.w = mix(smoothstep(-0.4, 0.4, p.y - P.datum - h.x), 1.0, select(0.2, 0.0, kind == DROP)) * h.w;
  } else if (d.v.w > 1.5) { gone = true; }
  if (gone) { pool[id.x].k.x = 0.0; return; }
  pool[id.x] = Drop(vec4f(p, d.p.w), vec4f(v, d.v.w), d.k);
  alive[atomicAdd(&args[1], 1u)] = id.x;
}
`

// How one of them looks. q: -1..1 across and along it. Gives how much light
// (x), and how much is covered (y).
export const sprayLookWgsl=/* wgsl */`
fn spray_look(drops: texture_2d<f32>, smp: sampler, q: vec2f, size: vec2f, seed: f32, age: f32, above: f32, cloud: f32, sun: vec2f) -> vec2f {
  let body = 1.0 - dot(q, q);
  if (body <= 0.0) { return vec2f(0.0); }
  if (cloud > 2.5) { return mist_look(drops, smp, q, seed, age, above, body); }
  if (cloud > 1.5) { return veil_look(drops, smp, q, size, seed, age, above, body); }
  // (What rapids and low falls tear off is a small cloud of drops as well. It was cut out of the
  // picture of falling water, and near the eye that was one flat white patch.)
  return cloud_look(drops, smp, q, size, seed, age, above, sun, body);
}
// Mist: drops too fine for a grain, in billows that come apart; thin, many of them over each other.
fn mist_look(drops: texture_2d<f32>, smp: sampler, q: vec2f, seed: f32, age: f32, above: f32, body: f32) -> vec2f {
  let at = vec2f(fract(seed * 91.7), fract(seed * 47.3));
  let big = textureSampleLevel(drops, smp, at + 0.22 * q, 5.0).a;
  let small = textureSampleLevel(drops, smp, at.yx - 0.55 * q, 4.0).a;
  let deep = 0.48 * body * body * smoothstep(0.30 + 0.25 * age, 0.95, 0.62 * big + 0.38 * small + 0.18 * body);
  return vec2f(0.95, (1.0 - exp(-deep)) * smoothstep(0.0, 0.15, age) * smoothstep(1.0, 0.25, age) * smoothstep(0.0, 1.0, above));
}
// The finest drops, that hang in the air for a while: a breath with a grain.
fn veil_look(drops: texture_2d<f32>, smp: sampler, q: vec2f, size: vec2f, seed: f32, age: f32, above: f32, body: f32) -> vec2f {
  let at = vec2f(fract(seed * 91.7), fract(seed * 47.3));
  let p = at + q * size / ${DROPS_TILE};
  let t = textureSampleGrad(drops, smp, p, 0.6 * dpdx(p), 0.6 * dpdy(p));
  let clump = textureSampleLevel(drops, smp, at.yx + 0.13 * q, 5.0).a;
  let deep = body * body * clamp(1.6 * clump - 0.35, 0.0, 1.0) * (0.10 + 1.4 * t.r + 0.5 * t.g);
  return vec2f(0.9, (1.0 - exp(-deep)) * smoothstep(0.0, 0.12, age) * smoothstep(1.0, 0.35, age) * smoothstep(0.0, 1.0, above));
}
// A cloud of drops, too many to be single ones each, cut out of the picture of
// them in drops.js. It shows its drops and nothing between them: wide and thin,
// many of them over each other. What was still together when it left falls apart
// on its way; then only drops are left.
fn cloud_look(drops: texture_2d<f32>, smp: sampler, q: vec2f, size: vec2f, seed: f32, age: f32, above: f32, sun: vec2f, body: f32) -> vec2f {
  let at = vec2f(fract(seed * 91.7), fract(seed * 47.3));
  let turn = 44.0 * seed;
  let p = q * size / (${DROPS_TILE} * (1.0 + 0.35 * age));
  let one = at + vec2f(p.x * cos(turn) - p.y * sin(turn), p.x * sin(turn) + p.y * cos(turn));
  let two = at.yx + 1.6 * vec2f(at.y - one.y, one.x - at.x);
  // (A little sharper than a pixel: in the sun each drop glints.)
  let t = textureSampleGrad(drops, smp, one, 0.6 * dpdx(one), 0.6 * dpdy(one));
  let s = textureSampleGrad(drops, smp, two, 0.6 * dpdx(two), 0.6 * dpdy(two));
  // It is dense here and thin there, in clumps of its own size, and towards its
  // edge the drops do not pale: they get fewer, some places sooner than others.
  let lump = textureSampleLevel(drops, smp, at.yx + 0.9 * (one - at), clamp(log2(size.x * ${SIZE/DROPS_TILE/5}.0), 0.0, 7.0)).a;
  let dense = body * (0.25 + 1.5 * lump * lump);
  let texels = ${SIZE}.0 * max(length(dpdx(one)), length(dpdy(one)));
  let rank = 0.8 * textureSampleLevel(drops, smp, at.yx + vec2f(one.x - at.x, at.y - one.y), log2(max(texels, 8.0))).a;
  let fine = 1.5 * (t.r + s.r) + 2.4 * (t.g + s.g) + 3.0 * t.b;
  // Seen from so far that a pixel holds several of them they are a haze: soft,
  // with no lumps cut out of it.
  let haze = smoothstep(2.0, 9.0, texels);
  let whole = smoothstep(0.72 + 0.5 * age, 0.86 + 0.5 * age, 0.65 * t.a + 0.35 * s.a + 0.25 * (dense - 0.35)) * smoothstep(0.15, 0.5, dense) * (1.0 - 0.75 * haze);
  let deep = fine * smoothstep(rank - mix(0.05, 0.4, haze), rank + mix(0.35, 1.0, haze), 1.25 * dense) * (1.0 - 0.5 * age) + 1.6 * whole;
  // Many drops behind each other are white, and shade those behind them.
  let light = (0.66 + 0.34 * (1.0 - exp(-1.2 * deep))) * (1.0 + 0.3 * dot(q, sun) * min(deep, 1.0));
  return vec2f(light, (1.0 - exp(-deep)) * smoothstep(1.0, 0.6, age) * smoothstep(0.0, 1.0, above));
}
`
