// Falling water. Wherever running water comes to an edge that drops away
// faster than the water can follow, it leaves the ground: a height field
// has no picture for that. The passes here find those edges in the live
// window and in the resting water around it, follow each piece of the lip
// down through the air to where it lands, and write one strip of mesh for
// it. Nobody places a waterfall; a river over a ledge has one, and so has a
// flood over a wall, for as long as it runs.
//
// A parcel at height y left the lip tau(y) seconds ago. So whatever pattern
// the water had when it left is found at (along the lip, time - tau): it
// falls, stretches and thins exactly as it does in nature, at no cost.
// (Salmon Run, MIT, (c) 2026 Peter (petergpt) and Salmon Run contributors,
// draws its tributary by time of birth as well.)
//
// A strip: two corners of the lip, each followed down in ROWS steps.
//   rows 0..2   the water before the lip, see below
//   rows 3..15  x y z, time since the lip (+ 100 where it touches rock)
//   row 16      discharge m2/s, height of the lip, foam it brings, height fallen
//   row 17      metres along the lip, metres to where the lip ends (no more
//               than REACH cells; + 16 for every quarter step of the flight after
//               which the strip tears: `torn`), speed at the lip, share (+ 2 for one from
//               the resting water, + 4 for one from the plan)
// (The last number of rows 0 and 1: by how much the water's velocity there, x
// and z, changes with every metre along the lip. Neighbours share it, and so
// they spread and turn alike as they fall: strips that each went by their own
// two corners would look like panes. In row 0 the way of the lip is packed with
// it: `leaning`.)
// The first LEAD rows go up the river from the lip, just under its surface:
// away from the eye the corners of the water's mesh are half a metre to many
// metres apart, and the river would end as much before its lip. They are no
// falling water, but more of the surface to draw (picture.js).
import {commonWgsl,noiseWgsl} from './flow-wgsl.js'
import {FALL_ROWS,FALL_STRIDE,FALL_LEAD,FALL_LIP,LEAD_AT} from './waterfalls.js'

export {FALL_ROWS,FALL_STRIDE,FALL_LEAD}
// FALL_FAR: those the plan knows, beyond the first square.
export const FALL_SHELLS=3,FALL_REST=768,FALL_FAR=512,FALL_MOST=2048
// One step of a parcel's flight, seconds.
export const FALL_STEP=.02
// (And how many of those the first square leaves to it.)
export const FALLS_KNOWN=16
// The speeds, m/s, between which falling water goes over from a torn sheet to
// a cloud of lumps, and its free sides spread.
export const FALL_LATE=['9.0','13.0'],FALL_WIDER=['8.0','12.0']
export const FALLS_FIELDS={live:'vec4f',seen:'vec2f',most:'u32',rest:'u32',far:'u32',known:'u32',cells:'u32',places:`array<vec4f,${FALLS_KNOWN}>`}

// How deep water of this discharge (m2/s) is where it leaves a ledge: the
// critical depth. And how far it is only a film there: no thicker than the
// rock is uneven (fl_film). What little falls froths where it lands: thick
// water takes its bubbles down with it.
const filmWgsl=/* wgsl */`
fn deep_at_lip(q: f32) -> f32 { return pow(max(q * q, 1e-7) / 9.81, 0.3333); }
fn film_there(q: f32) -> f32 { return smoothstep(0.35, 0.9, 0.045 / deep_at_lip(q)); }
`
const source={
  // The solver's state as it is.
  live:/* wgsl */`fn src(i: vec2i) -> vec4f { return textureLoad(S, texel(i), 0); }`,
  // Resting water, from the base of a still window.
  rest:/* wgsl */`fn src(i: vec2i) -> vec4f { let r = textureLoad(S, texel(i), 0); return vec4f(max(r.y - r.x, 0.0), unpack_flow(r.z), r.x); }`
}
export const fallsWgsl=kind=>/* wgsl */`
struct Args { indices: u32, instances: atomic<u32>, first: u32, base: u32, start: u32 }
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(1) var S: texture_2d<f32>;
@group(0) @binding(2) var raftIn: texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> strips: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> args: Args;
@group(0) @binding(5) var<storage, read_write> landed: array<atomic<u32>>;
@group(0) @binding(6) var foamIn: texture_2d<f32>;
@group(0) @binding(7) var shownIn: texture_2d<f32>;
${commonWgsl}${filmWgsl}
${source[kind]}
const MOST = ${kind==='live'?FALL_MOST:FALL_REST}u;
const EACH = ${kind==='live'?FALL_SHELLS:1}u;
const STEEP = 0.9;
const STEP = ${FALL_STEP};
const REACH = 4;
// How far to either side of a parcel its neighbours count for where it goes, metres, and how
// many of them at most.
const NEARBY = 1.0;
const BESIDE = 8;
// A drop lower than this is none, metres.
const LOWEST = 0.3;
fn top(s: vec4f) -> f32 { return s.x + s.w; }
fn turned(d: vec2i) -> vec2i { return vec2i(-d.y, d.x); }
// Speed out of a cell through the face on one of its sides.
fn outward(i: vec2i, d: vec2i) -> f32 {
  if (d.x == 1) { return src(i).y; }
  if (d.x == -1) { return -src(i - vec2i(1, 0)).y; }
  if (d.y == 1) { return src(i).z; }
  return -src(i - vec2i(0, 1)).z;
}
// The axis the water runs along here, the same for a whole block of cells:
// a lip that crosses the grid at an angle is one lip.
fn facing(i: vec2i) -> vec2i {
  var v = vec2f(0.0);
  ${kind==='live'?`let r = textureLoad(raftIn, texel(i) / 4, 0);
  if (r.z > 0.02) { v = r.xy; } else { v = src(i).yz; }`:`let edge = top(src(i)) - 0.5;
  for (var k = 0; k < 9; k++) { let s = src(i + vec2i(k % 3, k / 3) - 1); v += s.yz * step(0.003, s.x) * step(edge, top(s)); }`}
  if (dot(v, v) < 1e-6) { return vec2i(0); }
  if (abs(v.x) >= abs(v.y)) { return vec2i(select(-1, 1, v.x > 0.0), 0); }
  return vec2i(0, select(-1, 1, v.y > 0.0));
}
struct Lip { p: vec3f, v: vec2f, q: f32, foam: f32, side: f32, ok: bool }
fn lip(i: vec2i, d: vec2i) -> Lip {
  var l = Lip(vec3f(0.0), vec2f(0.0), 0.0, 0.0, 0.0, false);
  let C = src(i);
  if (C.x < 0.003) { return l; }
  let v = outward(i, d);
  if (v < 0.12) { return l; }
  let z = top(C);
  let below = src(i + d);
  if (z - top(below) < STEEP * P.dx) { return l; }
  // The front of a wave is as steep; water only falls where the ground does.
  // (Water bends down a cell before the edge.)
  if (C.w - min(below.w, src(i + 2 * d).w) < 0.5 * STEEP * P.dx) { return l; }
  // Part of the wall itself: what comes over it left the ground higher up.
  if (top(src(i - d)) - z > STEEP * P.dx) { return l; }
  let s = turned(d);
  let p = place(i);
  l.v = vec2f(d) * v + vec2f(s) * 0.5 * (outward(i, s) + outward(i - s, s));
  l.p = vec3f(p.x, z, p.y);
  l.q = v * min(C.x, max(z - below.w, 0.0));
  l.foam = ${kind==='live'?'textureLoad(foamIn, texel(i), 0).x':'rest_foam(textureLoad(S, texel(i), 0).w)'};
  // What has just come down from a ledge above is white already.
  for (var k = 2; k < 7; k++) {
    let up = src(i - k * d);
    if (up.x > 0.003 && top(up) - z > 0.3 + 0.55 * P.dx * f32(k)) { l.foam = max(l.foam, 1.4 * smoothstep(3.2, 1.2, f32(k) * P.dx)); }
  }
  l.ok = true;
  return l;
}
// The piece of lip beside this one, on side s.
struct Next { i: vec2i, l: Lip }
fn beside(i: vec2i, d: vec2i, s: vec2i, own: Lip) -> Next {
  if (own.ok) {
    for (var k = 0; k < 7; k++) {
      let off = select(-(k / 2), (k + 1) / 2, (k & 1) == 1);
      let j = i + s + d * off;
      let n = lip(j, d);
      if (n.ok && abs(n.p.y - own.p.y) < 0.35 + 0.6 * max(P.dx - 0.125, 0.0) && all(facing(j) == d)) { return Next(j, n); }
    }
  }
  return Next(i, Lip(vec3f(0.0), vec2f(0.0), 0.0, 0.0, 0.0, false));
}
fn blend(a: Lip, b: Lip, w: f32) -> Lip { return Lip(mix(a.p, b.p, w), mix(a.v, b.v, w), mix(a.q, b.q, w), mix(a.foam, b.foam, w), 0.0, true); }
// About how far it is down from a piece of lip.
fn drop(n: Next, d: vec2i) -> f32 {
  var low = n.l.p.y;
  for (var k = 1; k < 7; k++) { low = min(low, top(src(n.i + d * k))); }
  return n.l.p.y - low;
}
// The corner between this piece and the next one. The two beyond them count
// too: a lip that crosses the grid at an angle is a line, not a staircase.
fn corner(own: Lip, next: Lip, behind: Lip, beyond: Lip, s: vec2i) -> Lip {
  if (next.ok) {
    let half = blend(own, next, 0.5);
    if (behind.ok && beyond.ok) { return blend(half, blend(behind, beyond, 0.5), 0.3); }
    return half;
  }
  var l = own;
  var on = vec3f(f32(s.x), 0.0, f32(s.y)) * P.dx;
  if (behind.ok) { on = mix(on, own.p - behind.p, 0.6); }
  l.p += 0.5 * on;
  return l;
}
fn ground(p: vec2f) -> f32 { return top(src(vec2i(floor(p / P.dx)) - P.origin)); }
// How fast the water around it leaves the lip, and where that has got to by now.
// Parcels that leave it side by side in different directions meet in the air:
// after half a second they fall together.
var<private> together: vec2f;
var<private> flown: vec2f;
// A lip that crosses the grid goes back by a cell here and there. The edge of the rock may
// have such steps, a sheet of water that hangs from it has none for long: each would be
// a fold in it all the way down. So this is how far from its own corner a parcel would have
// started had the lip been a line.
var<private> aside: vec2f;
// One step through the air; on rock it slides on. Returns 1 on rock, 2 where
// it has come down.
fn fly(p: ptr<function, vec3f>, v: ptr<function, vec3f>) -> i32 {
  (*v).y -= 9.81 * STEP * (1.0 - min((*v).y * (*v).y / 210.0, 1.0));
  const meet = STEP / 0.35;
  flown += together * STEP;
  let level = mix((*v).xz, together, meet);
  *v = vec3f(level.x, (*v).y, level.y);
  var q = *p + *v * STEP;
  let near = mix(q.xz, flown, meet);
  q = vec3f(near.x, q.y, near.y);
  let on = src(vec2i(floor(q.xz / P.dx)) - P.origin);
  let g = top(on);
  if (q.y > g) { *p = q; return 0; }
  let run = normalize((*v).xz + vec2f(1e-5));
  let ahead = ground(q.xz + run * 2.5 * P.dx);
  let y = min(g, (*p).y);
  // (A pool heaves where water falls into it, and a slope of that is none of rock.)
  let pool = on.x > 0.15 && (*v).y < -2.4 && g - ground(q.xz + run * 8.0 * P.dx) < 0.35 * 8.0 * P.dx;
  if (pool || g - ahead < 0.6 * 2.5 * P.dx) { *p = vec3f(q.x, y, q.z); return 2; }
  (*v).y = max(0.4 * (*v).y, (y - (*p).y) / STEP);
  *p = vec3f(q.x, y, q.z);
  flown = q.xz;
  return 1;
}
// The height at which it goes into the water: that of the surface as it is
// drawn, which the waves and rollers at its foot lift over the plain level.
fn landing(p: vec3f) -> f32 { ${kind==='live'?'return max(p.y, textureLoad(shownIn, texel(vec2i(floor(p.xz / P.dx)) - P.origin), 0).x + P.datum);':'return p.y;'} }
struct Way { steps: i32, last: vec3f }
fn follow(l: Lip) -> Way {
  var p = l.p;
  var v = vec3f(l.v.x, 0.0, l.v.y);
  flown = p.xz + aside;
  var n = 0;
  for (; n < 230; n++) { if (fly(&p, &v) == 2) { break; } }
  return Way(n + 1, p);
}
// So far back from a piece of lip that faces d, just under the surface.
fn before(l: Lip, d: vec2i, far: f32) -> vec3f {
  var p = l.p;
  for (var k = 1; k <= 8; k++) {
    let q = l.p.xz - vec2f(d) * far * f32(k) / 8.0;
    let s = src(vec2i(floor(q / P.dx)) - P.origin);
    if (s.x < 0.003 || abs(top(s) - p.y) > 0.2 + 0.1 * far) { break; }
    p = vec3f(q.x, top(s), q.y);
  }
  return vec3f(p.x, p.y - 0.01, p.z);
}
// The water around a corner of the lip, some pieces of it on either
// side, the nearer the more: xy the sum of their velocities, z of their
// weights; and for how that changes along the lip, those of one side less
// those of the other, with their number. line: with the same weights the sums of how
// far along the lip each of them is, of its square, of how far out it lies, and of both. Cells.
struct Around { sum: vec3f, less: vec3f, line: vec4f }
fn joined(a: ptr<function, Around>, v: vec2f, out: f32, off: f32, reach: f32) {
  if (abs(off) > reach) { return; }
  let w = 1.0 - abs(off) / (reach + 0.5);
  (*a).sum += w * vec3f(v, 1.0);
  (*a).less += sign(off) * vec3f(v, 1.0);
  (*a).line += w * vec4f(off, off * off, out, off * out);
}
fn meant(a: Around) -> vec2f { return a.sum.xy / a.sum.z; }
fn veer(a: Around, reach: f32) -> vec2f {
  return clamp((a.less.xy - a.less.z * meant(a)) / (a.sum.z * (reach + 0.5) * P.dx), vec2f(-3.0), vec2f(3.0));
}
// The line through the lip around a corner (n: the sum of the weights): how far out it passes
// that, and by how much more with every cell along the lip.
fn passes(n: f32, line: vec4f) -> vec2f {
  let wide = n * line.y - line.x * line.x;
  if (wide < 0.01) { return vec2f(line.z / n, 0.0); }
  return vec2f((line.y * line.z - line.x * line.w) / wide, (n * line.w - line.x * line.z) / wide);
}
// That and the change of the velocity in one number (falls.js takes them apart).
fn leaning(slope: f32, turn: f32) -> f32 { return 16.0 * round(64.0 * clamp(slope, -3.0, 3.0)) + turn; }
// A rock that only one side of a strip meets holds that up or throws it out, while the other side falls
// on: there the water tears. (It hung between the two like a curtain, forty times as wide as it had
// left the lip.) For how many steps each of the two sides belongs to the strip; 0: all the way down.
fn torn(a: Lip, wa: Way, toA: vec2f, byA: vec2f, b: Lip, wb: Way, toB: vec2f, byB: vec2f) -> vec2f {
  let unlike = smoothstep(9.0, 17.0, abs(f32(wa.steps - wb.steps)));
  if (unlike <= 0.0) { return vec2f(0.0); }
  var p = a.p;
  var q = b.p;
  var v = vec3f(a.v.x, 0.0, a.v.y);
  var w = vec3f(b.v.x, 0.0, b.v.y);
  var overA = p.xz + byA;
  var overB = q.xz + byB;
  let apart = max(2.0 * distance(p.xz, q.xz), 0.2);
  let least = min(wa.steps, wb.steps);
  var n = 0;
  for (; n < least; n++) {
    together = toA;
    flown = overA;
    _ = fly(&p, &v);
    overA = flown;
    together = toB;
    flown = overB;
    _ = fly(&q, &w);
    overB = flown;
    if (abs(p.y - a.p.y - q.y + b.p.y) > apart) { break; }
  }
  if (n == least && abs(wa.last.y - a.p.y - wb.last.y + b.p.y) <= apart) { return vec2f(0.0); }
  return max(mix(vec2f(f32(wa.steps), f32(wb.steps)), vec2f(f32(n)), unlike), vec2f(1.0));
}
fn write(at: u32, l: Lip, d: vec2i, way: Way, along: f32, share: f32, slope: f32, turn: vec2f, holds: f32) {
  var p = l.p;
  var v = vec3f(l.v.x, 0.0, l.v.y);
  flown = p.xz + aside;
  var k = 0;
  const first = ${FALL_LEAD};
  const late = ${kind==='live'?'0.0':FALL_LIP};
  // (The corners of the mesh are up to a 32nd of the way to the eye apart: right by
  // it they are close enough to follow the water over the edge. From a few steps away the
  // last of them before it leaves a hand's breadth of the rock bare.)
  let eye = distance(p.xz, (vec2f(P.origin) + 0.5 * vec2f(P.cells)) * P.dx);
  let far = min(0.5 + eye / 20.0, 8.0) * step(3.0, eye);
${LEAD_AT.map((v,r)=>`  strips[at + ${r}u] = vec4f(before(l, d, far * ${v.toFixed(2)}), ${['leaning(slope, turn.x)','turn.y','atan2(f32(d.x), -f32(d.y))'][r]});`).join('\n')}
  strips[at + u32(first)] = vec4f(p, late);
  for (var row = first + 1; row < ${FALL_ROWS}; row++) {
    let to = i32(round(f32(way.steps) * f32(row - first) / f32(${FALL_ROWS-1} - first)));
    var rock = 0.0;
    for (; k < to; k++) { rock = select(0.0, 100.0, fly(&p, &v) == 1); }
    strips[at + u32(row)] = vec4f(p, f32(to) * STEP + late + rock);
  }
  strips[at + ${FALL_ROWS}u] = vec4f(l.q, l.p.y, l.foam, l.p.y - landing(way.last));
  strips[at + ${FALL_ROWS+1}u] = vec4f(along, l.side + 16.0 * floor(4.0 * holds), length(l.v), share);
}
@compute @workgroup_size(8, 8)
fn lips(@builtin(global_invocation_id) gid: vec3u) {
  let i = window(vec2i(gid.xy));
  let e = inset(i);
  if (e < ${kind==='live'?'P.rim':'4.0 * P.dx'}) { return; }
  if (src(i).x < 0.003) { return; }
  let d = facing(i);
  if (all(d == vec2i(0))) { return; }
  let own = lip(i, d);
  if (!own.ok) { return; }
  let s = turned(d);
  // The pieces beside it on either side, until the lip ends.
  // (The nearest two of each are looked at more closely.)
  var left: Lip;
  var left2: Lip;
  var right: Lip;
  var right2: Lip;
  var pieces = vec2f(f32(REACH));
  var atA = Around(vec3f(0.0), vec3f(0.0), vec4f(0.0));
  var atB = atA;
  let far = clamp(i32(round(NEARBY / P.dx)), REACH, BESIDE);
  let reach = f32(far);
  joined(&atA, own.v, 0.0, 0.5, reach);
  joined(&atB, own.v, 0.0, -0.5, reach);
  for (var w = 0; w < 2; w++) {
    var last = Next(i, own);
    for (var k = 0; k < far; k++) {
      last = beside(last.i, d, select(s, -s, w == 0), last.l);
      if (!last.l.ok || drop(last, d) < 1.2 * LOWEST) { if (w == 0) { pieces.x = min(pieces.x, f32(k)); } else { pieces.y = min(pieces.y, f32(k)); } break; }
      let off = f32(k) + 0.5;
      let out = f32(dot(last.i - i, d));
      let side = select(1.0, -1.0, w == 0);
      joined(&atA, last.l.v, out, side * (off + f32(w)), reach);
      joined(&atB, last.l.v, out, side * (off + f32(1 - w)), reach);
      switch (2 * k + w) {
        case 0: { left = last.l; }
        case 1: { right = last.l; }
        case 2: { left2 = last.l; }
        case 3: { right2 = last.l; }
        default: {}
      }
    }
  }
  var a = corner(own, left, right, left2, -s);
  var b = corner(own, right, left, right2, s);
  // (Where the cells are larger a side is less well known: it frays wider.)
  let known = P.dx * min(sqrt(0.125 / P.dx), 1.0);
  a.side = min(pieces.x, pieces.y + 1.0) * known;
  b.side = min(pieces.x + 1.0, pieces.y) * known;
  // (No farther from where it is than two cells: there are lips with corners.)
  let toA = passes(atA.sum.z, atA.line);
  let toB = passes(atB.sum.z, atB.line);
  let asideA = vec2f(d) * P.dx * clamp(toA.x - dot(a.p.xz - own.p.xz, vec2f(d)) / P.dx, -2.0, 2.0);
  let asideB = vec2f(d) * P.dx * clamp(toB.x - dot(b.p.xz - own.p.xz, vec2f(d)) / P.dx, -2.0, 2.0);
  together = meant(atA);
  aside = asideA;
  let wa = follow(a);
  together = meant(atB);
  aside = asideB;
  let wb = follow(b);
  let fall = 0.5 * (a.p.y - wa.last.y + b.p.y - wb.last.y);
  if (fall < LOWEST || min(wa.steps, wb.steps) < 7) { return; }
  let k = atomicAdd(&args.instances, EACH) / EACH;
  if (k >= MOST) { return; }
  // Along the lip in metres; the rest keeps two ledges from looking alike.
  // (Neighbours share their corners, and with them these numbers: a jump
  // between two of them would show as the edge of a pane.)
  let along = dot(own.p.xz, vec2f(s));
  // Water that shoots over a step so fast that it hardly bends is still the
  // surface of the stream: that is drawn already.
  let run = 0.5 * (distance(a.p.xz, wa.last.xz) + distance(b.p.xz, wb.last.xz));
  // (Towards the rim it leaves them to others, evenly while the eye moves.)
  let held = smoothstep(${kind==='live'?'P.rim + 0.5, P.rim + 3.5':'4.0, 16.0'}, within(own.p.xz));
  // (Nor does it come away from it over a step no higher than it is deep.)
  let share = held * smoothstep(LOWEST, 1.5 * LOWEST, fall) * smoothstep(0.35, 0.7, fall / max(run, 0.01)) * smoothstep(1.2, 2.6, fall / deep_at_lip(own.q));
  let holds = torn(a, wa, meant(atA), asideA, b, wb, meant(atB), asideB);
  together = meant(atA);
  aside = asideA;
  write(k * ${FALL_STRIDE}u, a, d, wa, along + 0.35 * a.p.y - 0.5 * P.dx, share, toA.y, veer(atA, reach), holds.x);
  together = meant(atB);
  aside = asideB;
  write(k * ${FALL_STRIDE}u + ${FALL_ROWS+2}u, b, d, wb, along + 0.35 * b.p.y + 0.5 * P.dx, share, toB.y, veer(atB, reach), holds.y);
  ${kind==='live'?`// The power it lands with (over density: m5/s3 here, per block later), half of it below
  // each corner: a ledge may hold up one of them. At the rim others give the rest of it, as
  // for what is drawn (joinWgsl).
  let blocks = P.cells.x / 4;
  for (var n = 0; n < 8; n++) {
    let end = select(wa.last, wb.last, n > 3);
    let high = max(select(a.p.y, b.p.y, n > 3) - end.y, 0.0);
    let power = 0.5 * own.q * P.dx * 9.81 * high * held * (1.0 + 3.0 * film_there(own.q));
    let c = (end.xz / P.dx - vec2f(P.origin)) / 4.0 - 0.5;
    let f = fract(c);
    let o = vec2i(n & 1, (n >> 1) & 1);
    let w = mix(1.0 - f.x, f.x, f32(o.x)) * mix(1.0 - f.y, f.y, f32(o.y));
    let t = texel(vec2i(floor(c) * 4.0) + o * 4 + 1) / 4;
    atomicAdd(&landed[u32(t.x + t.y * blocks)], u32(power * w * 4096.0));
    // (And from how high, weighted by it: mist-wgsl.js.)
    atomicAdd(&landed[u32(t.x + (t.y + blocks) * blocks)], u32(power * w * high * 64.0));
  }`:''}
}
`

// The falls outside the live window, added to its list: first those that the
// plan knows (each traced as a whole on the finest ground), then what the
// first square of resting water has besides, cell by cell: water that a game
// brought itself, or that runs where no river was. (F.live: the square that
// they give way to, F.seen: its corner as if it went with the eye evenly;
// F.places: where the plan knows of a fall already.) A high one may come down
// in the live window from a lip outside of it: it stirs, foams and throws up
// mist there as those do that the window finds itself.
export const joinWgsl=/* wgsl */`
// (Two draws: the falling water with its shells, and what lies before the lips.)
struct Args { indices: u32, instances: atomic<u32>, first: u32, base: u32, start: u32, corners: u32, leads: u32, corner: u32, lead: u32 }
struct Count { indices: u32, instances: u32, first: u32, base: u32, start: u32 }
@group(0) @binding(0) var<uniform> F: Falls;
@group(0) @binding(1) var<storage, read> rest: array<vec4f>;
@group(0) @binding(2) var<storage, read> count: Count;
@group(0) @binding(3) var<storage, read_write> strips: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> args: Args;
@group(0) @binding(5) var<storage, read_write> landed: array<atomic<u32>>;
${filmWgsl}
// (Half of it below each of its corners, as in \`lips\`.)
fn lands(a: u32, b: u32, share: f32) {
  let side = 4.0 * F.live.z / f32(F.cells);
  let wide = distance(strips[a + ${FALL_LEAD}u].xz, strips[b + ${FALL_LEAD}u].xz);
  let blocks = i32(F.cells / 4u);
  let corner = vec2i(round(F.live.xy / side));
  for (var n = 0; n < 8; n++) {
    let at = select(a, b, n > 3);
    let q = strips[at + ${FALL_ROWS-1}u].xz - F.live.xy;
    if (min(min(q.x, q.y), F.live.z - max(q.x, q.y)) < 2.0 * side) { continue; }
    let what = strips[at + ${FALL_ROWS}u];
    let power = 0.5 * share * what.x * wide * 9.81 * what.w * (1.0 + 3.0 * film_there(what.x));
    let c = q / side - 0.5;
    let f = fract(c);
    let o = vec2i(n & 1, (n >> 1) & 1);
    let w = mix(1.0 - f.x, f.x, f32(o.x)) * mix(1.0 - f.y, f.y, f32(o.y));
    let t = (((corner + vec2i(floor(c)) + o) % blocks) + blocks) % blocks;
    atomicAdd(&landed[u32(t.x + t.y * blocks)], u32(power * w * 4096.0));
    atomicAdd(&landed[u32(t.x + (t.y + blocks) * blocks)], u32(power * w * what.w * 64.0));
  }
}
@compute @workgroup_size(32)
fn join(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= min(count.instances, F.rest)) { return; }
  let from_ = id.x * ${FALL_STRIDE}u;
  let lip = rest[from_ + ${FALL_LEAD}u].xz;
  for (var n = 0u; n < F.known; n++) { if (all(lip > F.places[n].xy) && all(lip < F.places[n].zw)) { return; } }
  var share = 1.0;
  if (F.live.w > 0.0) {
    let q = lip - F.seen;
    let e = min(min(q.x, q.y), F.live.z - max(q.x, q.y));
    share = 1.0 - smoothstep(3.5, 6.5, e);
  }
  if (share <= 0.0) { return; }
  let k = atomicAdd(&args.instances, ${FALL_SHELLS}u) / ${FALL_SHELLS}u;
  if (k >= F.most) { return; }
  let to = k * ${FALL_STRIDE}u;
  for (var n = 0u; n < ${FALL_STRIDE}u; n++) { strips[to + n] = rest[from_ + n]; }
  if (F.live.w > 0.0) { lands(to, to + ${FALL_ROWS+2}u, share * 0.5 * (strips[to + ${FALL_ROWS+1}u].w + strips[to + ${2*FALL_ROWS+3}u].w)); }
  // (What they come from, see above.)
  let far = select(2.0, 4.0, F.far > 0u);
  strips[to + ${FALL_ROWS+1}u].w = strips[to + ${FALL_ROWS+1}u].w * share + far;
  strips[to + ${2*FALL_ROWS+3}u].w = strips[to + ${2*FALL_ROWS+3}u].w * share + far;
}
// More strips than there is room for: draw those that fitted. How many there
// are stands behind the last one; the shells are drawn one after the other.
@compute @workgroup_size(1)
fn bound() {
  let n = min(atomicLoad(&args.instances), F.most * ${FALL_SHELLS}u);
  atomicStore(&args.instances, n);
  args.corners = ${6*(FALL_LEAD+1)}u;
  args.leads = n / ${FALL_SHELLS}u;
  strips[F.most * ${FALL_STRIDE}u] = vec4f(f32(n / ${FALL_SHELLS}u));
}
`

// What falling water is made of, in one tile (u: 2.4 m along the lip, v:
// 1.6 s of time). Parcels leave the lip a little faster or slower than their
// neighbours and drift a little to the sides, so on the way down they catch
// up with each other: the water gathers in shreds with a sharp front, torn
// open in between, and small drops hang back above them. The passes scatter
// parcels over the tile, move each by its own error, and count where they
// come to lie, for four ages. Stored as sqrt(density / 9); the mean is 1.
export const STRANDS=1024
// Smooth noise that repeats after n cells (after noiseWgsl).
export const tiledWgsl=/* wgsl */`
fn wrapped(p: vec2f, n: vec2f) -> vec2f { return p - n * floor(p / n); }
fn tiled(uv: vec2f, n: vec2f, seed: f32) -> f32 {
  let p = uv * n;
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(noise_grad(wrapped(i, n) + seed), f);
  let b = dot(noise_grad(wrapped(i + vec2f(1.0, 0.0), n) + seed), f - vec2f(1.0, 0.0));
  let c = dot(noise_grad(wrapped(i + vec2f(0.0, 1.0), n) + seed), f - vec2f(0.0, 1.0));
  let d = dot(noise_grad(wrapped(i + vec2f(1.0, 1.0), n) + seed), f - vec2f(1.0, 1.0));
  return 1.5 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`
export const strandsWgsl=/* wgsl */`
@group(0) @binding(0) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(1) var raw: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> pile: array<atomic<u32>>;
${noiseWgsl}
${tiledWgsl}
const SIZE = ${STRANDS}u;
// The error of one parcel at age 1: metres to the side, seconds late.
fn error(uv: vec2f) -> vec2f {
  var e = vec2f(0.040, 0.0100) * vec2f(tiled(uv, vec2f(9.0, 9.0), 1.0), tiled(uv, vec2f(8.0, 15.0), 11.0));
  e += vec2f(0.013, 0.0062) * vec2f(tiled(uv, vec2f(26.0, 25.0), 3.0), tiled(uv, vec2f(29.0, 37.0), 13.0));
  e += vec2f(0.0045, 0.0030) * vec2f(tiled(uv, vec2f(61.0, 67.0), 5.0), tiled(uv, vec2f(71.0, 89.0), 15.0));
  return e / vec2f(2.4, 1.6);
}
// It leaves the lip in lumps: how much water a parcel is, as a power.
fn lumps(uv: vec2f) -> f32 {
  return 1.7 * tiled(uv, vec2f(11.0, 7.0), 21.0) + 1.9 * tiled(uv, vec2f(29.0, 23.0), 23.0) + 1.7 * tiled(uv, vec2f(67.0, 59.0), 25.0) + 1.2 * tiled(uv, vec2f(151.0, 139.0), 27.0);
}
@compute @workgroup_size(8, 8)
fn scatter(@builtin(global_invocation_id) id: vec3u) {
  let size = f32(SIZE);
  for (var k = 0u; k < 8u; k++) {
    let seed = vec2f(id.xy) + f32(k) * vec2f(17.31, 5.77);
    let r = vec4f(hash21(seed), hash21(seed + 191.7), hash21(seed + 431.3), hash21(seed + 877.9));
    let uv = (vec2f(id.xy) + r.xy) / size;
    let e = error(uv);
    let l = lumps(uv);
    // One in three is a small drop: it wanders more, and the air holds it back.
    let small = r.z < 0.3;
    let loose = (vec2f(r.w, fract(r.w * 57.3)) - 0.5) * select(vec2f(0.004, 0.0015), vec2f(0.035, 0.003), small) / vec2f(2.4, 1.6);
    let late = select(0.0, -log(max(fract(r.z * 311.7), 0.02)) * 0.016 / 1.6, small);
    for (var age = 0u; age < 4u; age++) {
      let a = array<f32, 4>(0.3, 0.7, 1.2, 1.8)[age];
      let power = array<f32, 4>(0.35, 0.75, 1.1, 1.4)[age];
      let q = uv + a * e + a * 0.5 * loose + vec2f(0.0, a * a * 0.3 * late);
      let t = vec2u(fract(q) * size) % SIZE;
      atomicAdd(&pile[(t.x + t.y * SIZE) * 4u + age], u32(256.0 * exp(power * l - 0.5 * power * power * 0.62)));
    }
  }
}
fn piled(t: vec2i) -> vec4f {
  let w = vec2u((t + vec2i(i32(SIZE))) % vec2i(i32(SIZE)));
  let k = (w.x + w.y * SIZE) * 4u;
  return vec4f(f32(atomicLoad(&pile[k])), f32(atomicLoad(&pile[k + 1u])), f32(atomicLoad(&pile[k + 2u])), f32(atomicLoad(&pile[k + 3u]))) / (8.0 * 256.0);
}
@compute @workgroup_size(8, 8)
fn strands(@builtin(global_invocation_id) id: vec3u) {
  var sum = vec4f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      sum += piled(vec2i(id.xy) + vec2i(x, y)) * f32((2 - abs(x)) * (2 - abs(y))) / 16.0;
    }
  }
  textureStore(dst, id.xy, sqrt(clamp(sum / 9.0, vec4f(0.0), vec4f(1.0))));
}
// What has fallen for a second and more has gathered in larger lumps: a dense
// head, sharp below where it runs into the air, and above it a soft tail of
// what the air holds back. They come in bunches, one before the other, and
// shade what is just under them.
struct Lumps { thick: f32, light: f32 }
fn comets(uv: vec2f, n: vec2f, wide: f32, high: f32, strong: f32, few: f32, seed: f32, before: Lumps) -> Lumps {
  var o = before;
  let g = uv * n;
  let i = floor(g);
  for (var b = -3; b <= 1; b++) {
    for (var a = -2; a <= 2; a++) {
      let c = i + vec2f(f32(a), f32(b));
      let w = wrapped(c, n);
      let r = vec4f(hash21(w + seed), hash21(w + seed + 57.1), hash21(w + seed + 131.7), hash21(w + seed + 233.9));
      let d = (g - c - r.xy) / n * vec2f(12.0, 2.4);
      let size = 0.4 + 1.1 * r.z * r.z * r.z;
      let y = d.y / (high * size);
      if (y > 1.0 || y < -0.3) { continue; }
      let much = strong * smoothstep(few - 0.35, few + 0.35, 0.325 + 0.9 * tiled((w + r.xy) / n, vec2f(7.0, 4.0), seed + 3.3) + 0.35 * r.w);
      if (y < 0.0) {
        let q = d.x / (wide * size);
        o.light *= 1.0 - 0.5 * much * exp(-1.2 * q * q) * smoothstep(-0.30, -0.02, y);
        continue;
      }
      let q = d.x / (wide * size * pow(min(y / 0.4, 1.0), 0.7) * (1.0 + 0.6 * y) + 1e-4);
      let shape = exp(-1.6 * q * q) * smoothstep(0.0, 0.05, y) * pow(1.0 - y, 1.5);
      o.light = mix(o.light, 0.60 + 0.52 * pow(max(1.0 - 2.2 * y, 0.0), 1.5), min(1.2 * shape, 1.0) * much);
      o.thick += 1.4 * shape * much;
    }
  }
  return o;
}
// Threads in the tails, crumbs in the heads. mean: of the thickness.
fn finished(l: Lumps, uv: vec2f, at: vec2f, threads: f32, mean: f32) -> Lumps {
  let f = 0.7 * tiled(uv, vec2f(70.0, 12.0), 7.0) + 0.5 * tiled(uv, vec2f(150.0, 34.0), 8.0) + 0.35 * tiled(at, vec2f(370.0, 120.0), 9.0);
  let crumbs = clamp(0.5 + 1.1 * tiled(uv, vec2f(120.0, 130.0), 12.0) + 0.6 * tiled(at, vec2f(250.0, 260.0), 13.0), 0.0, 1.0) - 0.5;
  let head = smoothstep(0.72, 1.0, l.light);
  return Lumps(l.thick * exp(threads * f) * (1.0 + 0.5 * head * crumbs) / mean, l.light * (1.0 + 0.35 * head * crumbs));
}
// x y: how thick after one second and after two and more, as sqrt(it / 6),
// the mean is 1; z w: the light on them, over 1.25.
@compute @workgroup_size(8, 8)
fn lumps_late(@builtin(global_invocation_id) id: vec3u) {
  let at = (vec2f(id.xy) + 0.5) / f32(SIZE);
  let uv = at + 0.012 * vec2f(tiled(at, vec2f(5.0, 7.0), 4.0), tiled(at, vec2f(9.0, 5.0), 6.0)) + 0.005 * vec2f(tiled(at, vec2f(17.0, 23.0), 5.0), tiled(at, vec2f(41.0, 19.0), 7.0))
    + 0.006 * vec2f(tiled(at, vec2f(43.0, 31.0), 14.0), tiled(at, vec2f(37.0, 47.0), 15.0)) + 0.003 * vec2f(tiled(at, vec2f(110.0, 80.0), 16.0), tiled(at, vec2f(90.0, 120.0), 17.0));
  var a = Lumps(0.35, 0.52);
  a = comets(uv, vec2f(16.0, 16.0), 0.36, 0.17, 0.8, 0.45, 3.0, a);
  a = comets(uv, vec2f(30.0, 32.0), 0.19, 0.10, 0.8, 0.55, 34.0, a);
  a = comets(uv, vec2f(60.0, 56.0), 0.09, 0.05, 0.6, 0.62, 65.0, a);
  a = finished(a, uv, at, 0.45, 0.662);
  var b = Lumps(0.30, 0.50);
  b = comets(uv, vec2f(8.0, 9.0), 0.80, 0.42, 0.7, 0.45, 11.0, b);
  b = comets(uv, vec2f(16.0, 18.0), 0.42, 0.24, 0.85, 0.5, 42.0, b);
  b = comets(uv, vec2f(34.0, 34.0), 0.18, 0.12, 0.8, 0.6, 73.0, b);
  b = finished(b, uv, at, 0.3, 0.927);
  textureStore(dst, id.xy, clamp(vec4f(sqrt(a.thick / 6.0), sqrt(b.thick / 6.0), a.light / 1.25, b.light / 1.25), vec4f(0.0), vec4f(1.0)));
}
@compute @workgroup_size(8, 8)
fn mip(@builtin(global_invocation_id) id: vec3u) {
  let o = vec2i(id.xy);
  if (any(o >= vec2i(textureDimensions(dst)))) { return; }
  let last = vec2i(textureDimensions(raw)) - 1;
  var sum = vec4f(0.0);
  for (var k = 0; k < 4; k++) { let t = textureLoad(raw, min(o * 2 + vec2i(k & 1, k >> 1), last), 0); sum += t * t; }
  textureStore(dst, o, sqrt(0.25 * sum));
}
`

// The look of one shell at one place: how much of it is there, how much of
// that is white, how much light reaches it, and which way it faces.
export const fallLookWgsl=/* wgsl */`
var<private> fl_slope: vec4f;
fn fl_ridge(x: f32) -> f32 {
  // The lip is never even: stones on it part the stream, always at the same
  // places.
  return 0.5 + 0.5 * (0.6 * sin(x * 2.31 + 1.7 * sin(x * 0.83)) + 0.4 * sin(x * 6.7 + 2.0 * sin(x * 1.9 + 1.0)));
}
// How thin what goes over the lip is, against how uneven the rock there is
// (four and a half centimetres): with a discharge of .3 m2/s it is .2, with
// a hundredth 2. And how much of it goes over at a place, 1 in the mean: a
// film gathers in the dips and leaves dry what is between them.
fn fl_thin(q: f32) -> f32 { return min(0.045 * pow(9.81 / max(q * q, 1e-6), 0.3333), 3.5); }
fn fl_gather(x: f32, thin: f32, pixel: f32) -> f32 {
  let fits = clamp(1.6 - pixel * vec3f(4.0, 9.0, 19.0), vec3f(0.0), vec3f(1.0));
  let rough = dot(fits * vec3f(0.55, 0.36, 0.22), sin(vec3f(11.3, 26.1, 55.0) * x + vec3f(2.1, 1.9, 2.0) * sin(vec3f(2.7, 6.1, 13.0) * x + vec3f(0.0, 1.0, 2.0))));
  return pow(max(1.0 + thin * rough, 0.0), 1.5) / (1.0 + 0.09 * thin * thin);
}
fn fl_water(tap: vec4f, whole: f32, ages: vec4f) -> f32 { return whole + 9.0 * dot(tap * tap, ages); }
// How far what falls for long has gathered in large lumps, and how much wider
// than its lip it has become by then on a free side, metres. (That goes by its
// speed: 9 m/s after 5 m, 13 after 18. What a stair holds back stays as it
// was.)
fn fl_late(speed: f32) -> f32 { return smoothstep(${FALL_LATE[0]}, ${FALL_LATE[1]}, speed); }
fn fl_wider(speed: f32, fallen: f32) -> f32 { return 0.05 * fallen * smoothstep(${FALL_WIDER[0]}, ${FALL_WIDER[1]}, speed); }
// The lumps of a high fall (x how thick, 1 in the mean, y how light) at a
// place along the lip, metres, for what left it at a time. A tile of them is
// 12 m by 2.4 s, and each is another part of the picture: the next one takes
// over towards its end.
fn fl_lumps(comets: texture_2d<f32>, smp: sampler, s: f32, born: f32, tau: f32, seed: f32, dx: vec2f, dy: vec2f) -> vec2f {
  let u = vec2f(s / 12.0, born / 2.4) + seed;
  let i = floor(u);
  let w = smoothstep(vec2f(0.86), vec2f(1.0), u - i);
  var sum = vec4f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1));
    let share = abs(1.0 - o.x - w.x) * abs(1.0 - o.y - w.y);
    if (share < 0.01) { continue; }
    let r = i + o;
    let t = textureSampleGrad(comets, smp, u + fract(vec2f(r.x * 0.618 + r.y * 0.383, r.x * 0.287 + r.y * 0.711)), dx, dy);
    sum += share * vec4f(t.xy * t.xy, t.zw);
  }
  let older = smoothstep(1.1, 2.4, tau);
  return vec2f(6.0 * mix(sum.x, sum.y, older), 1.25 * mix(sum.z, sum.w, older));
}
// What the water looks like at a place s across the fall, metres, that left the
// lip at a time. ds, db: how both change from pixel to pixel, right and down.
// here: how much there is, over: just above it, lumps: as above.
struct Shreds { here: f32, over: f32, lumps: vec2f, slope: vec2f }
fn fl_shreds(strands: texture_2d<f32>, comets: texture_2d<f32>, smp: sampler, s: f32, ds: vec2f, born: f32, db: vec2f, tau: f32, shell: f32, speed: f32, age: f32, torn: f32, late: f32) -> Shreds {
  var o = Shreds(1.0, 1.0, vec2f(1.0), vec2f(0.0));
  let uv = vec2f(s / 2.4 + 0.37 * shell, born / 1.6 + 0.61 * shell);
  let gx = vec2f(ds.x / 2.4, db.x / 1.6);
  let gy = vec2f(ds.y / 2.4, db.y / 1.6);
  let size = vec2f(2.4, 1.6 * max(speed, 1.0));
  let foot = 0.5 * (length(gx * size) + length(gy * size));
  if (late > 0.01) { o.lumps = fl_lumps(comets, smp, s, born, tau, 0.37 * shell, gx * vec2f(0.2, 0.66667), gy * vec2f(0.2, 0.66667)); }
  let clump = mix(1.0, o.lumps.x, late);
  // Near the lip it is a sheet that comes apart into shreds.
  var shred = 1.0;
  var over = 1.0;
  if (late < 0.99) {
    let whole = max(1.0 - age, 0.0);
    let ages = clamp(1.0 - abs(age - vec4f(1.0, 2.0, 3.0, 4.0)), vec4f(0.0), vec4f(1.0));
    let d = max(vec2f(0.0025, 0.0035), 0.5 * (abs(gx) + abs(gy)));
    let surge = 9.0 * pow(textureSampleGrad(strands, smp, vec2f(s / 8.9 + 0.13 * shell, born / 5.9 + 0.3), gx * 0.27, gy * 0.27).g, 2.0);
    let more = mix(1.0, surge, 0.5 * torn);
    // Seen from near the shreds are strings and drops.
    var fine = vec3f(1.0);
    let near = torn * (1.0 - late) * (1.0 - smoothstep(0.004, 0.012, foot));
    if (near > 0.01) {
      let k = vec2f(3.0, 4.0);
      let u = uv * k + vec2f(0.21, 0.47) * shell;
      let old = clamp(1.0 - abs(max(age, 1.6) - vec4f(1.0, 2.0, 3.0, 4.0)), vec4f(0.0), vec4f(1.0));
      fine.x = fl_water(textureSampleGrad(strands, smp, u, gx * k, gy * k), 0.0, old);
      fine.y = fl_water(textureSampleGrad(strands, smp, u + vec2f(d.x, 0.0) * k, gx * k, gy * k), 0.0, old);
      fine.z = fl_water(textureSampleGrad(strands, smp, u + vec2f(0.0, d.y) * k, gx * k, gy * k), 0.0, old);
      fine = mix(vec3f(1.0), fine, 0.75 * near);
    }
    let sharp = 1.0 - 0.95 * late;
    shred = mix(1.0, more * fine.x * fl_water(textureSampleGrad(strands, smp, uv, gx, gy), whole, ages), sharp);
    let next = clump * mix(vec2f(1.0), more * fine.yz * vec2f(fl_water(textureSampleGrad(strands, smp, uv + vec2f(d.x, 0.0), gx, gy), whole, ages), fl_water(textureSampleGrad(strands, smp, uv + vec2f(0.0, d.y), gx, gy), whole, ages)), sharp);
    o.slope = (exp(-0.8 * clump * shred) - exp(-0.8 * next)) / (d * size) * mix(0.015, 0.034, torn);
    // The water a hand's breadth further up, blurred: it takes the light.
    let hand = 0.05 / size.y;
    over = mix(1.0, more * fl_water(textureSampleGrad(strands, smp, uv + vec2f(0.0, 1.2 * hand), max(abs(gx), vec2f(0.012, 0.0)), max(abs(gy), vec2f(0.0, hand))), whole, ages), sharp);
  }
  // Later the lumps are drops. (Fast water passes a place in less time: they
  // are read more often along the way.)
  var grain = vec3f(1.0);
  if (late > 0.01 && foot < 0.06) {
    let k = vec2f(3.0, 14.0);
    let u = uv * k + vec2f(0.31, 0.17) * shell;
    let e = max(vec2f(0.0010, 0.0004), 0.5 * (abs(gx) + abs(gy)));
    grain.x = 9.0 * pow(textureSampleGrad(strands, smp, u, gx * k, gy * k).a, 2.0);
    grain.y = 9.0 * pow(textureSampleGrad(strands, smp, u + vec2f(e.x, 0.0) * k, gx * k, gy * k).a, 2.0);
    grain.z = 9.0 * pow(textureSampleGrad(strands, smp, u + vec2f(0.0, e.y) * k, gx * k, gy * k).a, 2.0);
    grain = mix(vec3f(1.0), grain, 0.8 * late * (1.0 - smoothstep(0.02, 0.06, foot)));
    o.slope += (exp(-0.8 * grain.x) - exp(-0.8 * grain.yz)) / (e * size) * 0.010;
  }
  o.here = clump * grain.x * shred;
  o.over = clump * over;
  return o;
}
// A film comes down in strands: each stays where it is, for its dip does, and
// has a skin of its own. So it is round glass, white only in streaks, and
// the gaps to the next one open as it falls (Taylor and Culick: the faster
// the thinner it is). x across the fall, metres.
fn fl_film(strands: texture_2d<f32>, smp: sampler, x: f32, dx: vec2f, born: f32, db: vec2f, tau: f32, thin: f32, q: f32, speed: f32, pixel: f32) -> Shreds {
  let gap = 0.12 + min(0.0121 / sqrt(max(q / max(speed, 0.5), 1e-4)), 0.35) * tau * 7.0;
  let a = fl_gather(x, thin, pixel);
  let b = fl_gather(x + 0.004, thin, pixel);
  let core = smoothstep(vec2f(gap), vec2f(gap + 0.7), vec2f(a, b));
  let round = core * sqrt(min(vec2f(a, b), vec2f(3.0)));
  // (The pattern of the shreds, drawn out seven times as long.)
  let gx = vec2f(dx.x / 1.2, db.x * 0.17);
  let gy = vec2f(dx.y / 1.2, db.y * 0.17);
  let d = max(0.0022, 0.5 * (abs(gx.x) + abs(gy.x)));
  let uv = vec2f(x / 1.2, born * 0.17);
  let s = 9.0 * pow(vec2f(textureSampleGrad(strands, smp, uv, gx, gy).g, textureSampleGrad(strands, smp, uv + vec2f(d, 0.0), gx, gy).g), vec2f(2.0));
  let streaks = exp(-0.8 * s);
  return Shreds(core.x, s.x, vec2f(1.0), vec2f((round.y - round.x) / 0.004 * 0.010 + (streaks.x - streaks.y) / (d * 1.2) * 0.005 * core.x, 0.0));
}
// Parcels drift sideways as they left the lip.
fn fl_drift(s: f32, shell: f32, tau: f32) -> f32 { return s + (0.055 * sin(s * 1.9 + shell * 2.1) + 0.018 * sin(s * 6.7 + shell)) * min(tau, 1.6); }
// along: metres along the lip, and deep: out from it, where the water at an end
// of the lip comes down nearer to the wall and the sheet turns towards it;
// turned: how far it does. side: metres to where the lip ends. layer: which
// shell, and as a fraction how much of this fall is too low to be one. faced:
// how far the sheet faces the eye, 0 to 1, and front: how far the whole fall
// does; pixel: metres that one is wide there.
fn fall_look(strands: texture_2d<f32>, comets: texture_2d<f32>, smp: sampler, along: f32, deep_: f32, turned: f32, born: f32, tau: f32, q0: f32, fallen: f32, speed: f32, side: f32, layer: f32, foam0: f32, rock: f32, faced: f32, front: f32, pixel: f32) -> vec4f {
  let shell = floor(layer + 0.02);
  let low = clamp((layer - shell) / 0.9, 0.0, 1.0);
  // How far it is to where the sheet turns away from the eye, metres.
  let fold = faced / max(length(vec2f(dpdx(faced), dpdy(faced))), 1e-5) * pixel;
  let s = fl_drift(along, shell, tau);
  let t = fl_drift(deep_, shell, tau);
  let ds = vec2f(dpdx(s), dpdy(s));
  let dt = vec2f(dpdx(t), dpdy(t));
  let db = vec2f(dpdx(born), dpdy(born));
  // (A film cannot carry thick foam.)
  let foam = foam0 * smoothstep(0.004, 0.07, q0);
  // (In what falls far the gaps it left with open wider.)
  // (A film is one for as long as its strands hold together, a few metres. Its
  // shells have the same dips.)
  let thin = fl_thin(q0);
  let filmy = smoothstep(0.35, 0.9, thin);
  let film = filmy * (1.0 - smoothstep(1.5, 4.0, fallen));
  let ridge = fl_ridge(along + 0.23 * shell * (1.0 - filmy));
  let across = select(along, deep_, turned > 0.65) + 0.006 * sin(11.0 * born + 5.0 * along) * min(tau * 3.0, 1.0);
  let q = q0 * mix(mix(0.4, 1.6, ridge), 2.2 * smoothstep(0.12, 0.75, ridge), 0.7 * smoothstep(12.0, 30.0, fallen)) * mix(0.35 - 0.35 * filmy, 1.0, smoothstep(0.0, 0.3, side))
    * mix(1.0, fl_gather(across, thin, pixel), smoothstep(0.2, 0.5, thin));
  // Where a sheet of this discharge has come apart (Horeni 1956), and how far
  // the parcels have moved from each other.
  let apart = fallen / (6.0 * pow(max(q, 0.002), 0.32));
  let age = clamp(0.4 + apart * 6.0 + 1.1 * foam + 0.6 * rock, 0.0, 4.0);
  let torn = smoothstep(0.02, 0.4, apart + 0.25 * foam);
  // The longer it falls the larger are the lumps it gathers in, up to some
  // metres long (comets, above), and the finer are the drops that fill the
  // air between them: what was cut sharply near the lip has gone soft.
  let late = fl_late(speed);
  var w = Shreds(0.0, 0.0, vec2f(0.0), vec2f(0.0));
  let turn = smoothstep(0.5, 0.8, turned);
  if (film > 0.99) {
    w = Shreds(1.0, 1.0, vec2f(1.0), vec2f(0.0));
  } else if (turn < 0.99) { w = fl_shreds(strands, comets, smp, s, ds, born, db, tau, shell, speed, age, torn, late); }
  if (film <= 0.99 && turn > 0.01) {
    let o = fl_shreds(strands, comets, smp, t, dt, born, db, tau, shell, speed, age, torn, late);
    w = Shreds(mix(w.here, o.here, turn), mix(w.over, o.over, turn), mix(w.lumps, o.lumps, turn), mix(w.slope, o.slope, turn));
  }
  let here = w.here;
  let lumps = w.lumps;
  // The water in the air as lumps, smaller the longer it falls: what they
  // hide is a matter of how much passes and how fast.
  let lump = mix(mix(0.022, 0.006, smoothstep(0.1, 1.6, apart)), 0.003, late);
  let much = 1.5 * q / (max(speed, 0.6) * lump) / ${FALL_SHELLS}.0 * mix(1.0, 1.0 / max(faced, 0.3), late);
  let drops = 1.0 - exp(-much * here);
  let sheet = smoothstep(0.0, 0.35, here) * (1.0 - exp(-q * 160.0));
  var cover = mix(max(sheet, drops), drops, torn);
  // Near the lip only what was foam already is white: it goes over the edge
  // in the streaks it came in, and the water between them is still glass.
  var white = clamp(smoothstep(0.0, 0.22, apart + 0.06 * (here - 1.0) + 0.4 * foam * smoothstep(0.7, 1.7, here + 0.5 * foam) + 0.12 * rock), 0.0, 1.0);
  if (film > 0.01) {
    let f = fl_film(strands, smp, across, ds, born, db, tau, thin, q0, speed, pixel);
    cover = mix(cover, f.here * smoothstep(0.0, 0.004, q), film);
    white = mix(white, mix(0.12, 0.9, smoothstep(0.5, 1.7, f.over)) * smoothstep(0.02, 0.3, apart), film);
    w.slope = mix(w.slope, f.slope, film);
  }
  // Where the lip ends the water's own skin pulls its side in as it falls
  // (Taylor and Culick: the faster the thinner it is), and it frays: the
  // thick shreds stay, what is thin between them goes first. In a high fall
  // the air it drags along throws shreds out instead: there its side is a row
  // of tips that point down.
  let rim = side - min(0.0121 / sqrt(max(q0 / max(speed, 0.5), 1e-4)), 0.35) * tau * (1.0 - late) - 0.02 * shell;
  let wider = fl_wider(speed, fallen) * (1.0 - rock);
  let frays = 0.03 + 0.14 * torn;
  let within = (rim + wider) / (frays + wider);
  cover *= mix(mix(smoothstep(0.1, 0.9, within * (0.35 + here)), smoothstep(0.0, 0.9, within * (1.9 + 0.8 * lumps.x) - 1.0), late), 1.0, smoothstep(0.15, 0.4 + 1.2 * wider, rim));
  // (And so does it where it turns away from an eye in front of it: a cloud of
  // lumps has no edge there.)
  cover *= mix(1.0, smoothstep(0.0, 0.9, clamp((fold - 0.05) / 0.45, 0.0, 1.0) * (1.9 + 0.8 * lumps.x) - 1.0), 0.45 * late * smoothstep(0.3, 0.6, front));
  // What comes down no more than a step is still the surface of the stream,
  // which draws it; from here comes only what is white in it.
  cover *= mix(1.0, white, low);
  // A shred stands out from the water around it and shades what is under it;
  // what lies deeper gets its light through the shells outside.
  let deep = exp(-0.35 * much * (${FALL_SHELLS-1}.0 - shell));
  let open = mix(0.34, 1.0, exp(-0.42 * max(w.over - 0.6 * here, 0.0))) * mix(0.5, 1.0, 1.0 - exp(-1.5 * here)) * mix(1.0, min(0.35 + 1.3 * lumps.y * lumps.y, 1.2), late);
  let light = mix(1.0, open * mix(0.42, 1.0, deep), min(age * 0.6, 1.0));
  fl_slope = vec4f(clamp(w.slope, vec2f(-1.6), vec2f(1.6)), 0.0, 0.0);
  return vec4f(cover, white, light, apart);
}
fn fall_slope(after: f32) -> vec2f { return fl_slope.xy; }
`
