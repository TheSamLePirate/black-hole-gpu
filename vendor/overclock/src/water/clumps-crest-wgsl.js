// The clumps of white water (clumps-wgsl.js) on a wave that turns over, and what tears off its
// lip. Their cells lie on the skin of the wave, along its crest and up from its foot, and
// their time is that for which the wave has been breaking there.
//
//   clump_cells  one piece of a crest (barrels-wgsl.js): which cells on it one sees
//   clump_rise   one of those cells: lists the clumps that rise from it
//
// (Hardly one piece in ten is in the picture, and what a clump looks like takes hundreds of
// times as long to work out as whether one would see it.)
import {num,PIECE_STRIDE} from './barrels-wgsl.js'

// What the list of those cells holds.
export const MOST_CELLS=8192

// (After rollWgsl and clumpsWgsl, whose bindings begin at `first` too.)
export const crestClumpsWgsl=(first=44)=>/* wgsl */`
// The cells: which piece it is, from bit 13 on which size (and 32 more), bit 19: whether to look
// for clumps on its skin, bit 20: on its lip (x); which one it is along the crest (y). And how
// many of them there are, for what starts a group of clump_rise for each.
@group(0) @binding(${first+13}) var<storage, read_write> crestCells: array<vec2i>;
@group(0) @binding(${first+14}) var<storage, read_write> crestGroups: array<atomic<u32>>;
const clump_LANES: i32 = 36;       // cells above one another, from ahead of its foot to far behind its top
const clump_SHEDS: i32 = 15;       // on a lip: three along it, five from its edge back
// The place on top of it that lies so many metres up from its foot: x ahead of the
// crest, y up, heights, and how it slopes there.
fn clump_spot(way: f32, c: Crest) -> vec3f {
  var a = toe_when(c.since) + 0.1;
  var b = a - 4.2;
  for (var i = 0; i < 9; i++) {
    let x = 0.5 * (a + b);
    if (skin_way(x, barrel_lines(x, c.since).x, c) < way) { a = x; } else { b = x; }
  }
  let x = 0.5 * (a + b);
  return vec3f(x, barrel_lines(x, c.since).x, (barrel_lines(x + 0.07, c.since).x - barrel_lines(x - 0.07, c.since).x) / 0.14);
}
// How high the wave stands at x, heights, as it is drawn (roll_corner). e: \`uneven\`.
fn clump_top(x: f32, c: Crest, e: vec2f) -> f32 {
  let w = uneven_where(x, c.since);
  let y = barrel_lines(x - e.x * w.x, c.since).x * mix(1.0, e.y, w.y);
  return y - front_drops(x, c).x * max(1.0 - y, 0.0);
}
fn clump_sunny(at: vec2f, c: Crest, e: vec2f) -> f32 {
  let to = vec2f(dot(S.sun.xz, c.way), S.sun.y);
  var over = 0.0;
  var t = 0.12;
  for (var i = 0; i < 5; i++) {
    let q = at + to * t;
    over = max(over, clump_top(q.x, c, e) - q.y);
    t *= 1.6;
  }
  return exp(-7.0 * over);
}
// Whether the wave itself hides a place on it from the eye (\`eye\`: where that is from
// there, heights), wherever along its crest one looks past it.
fn clump_hidden(at: vec2f, eye: vec2f, c: Crest, e: vec2f) -> bool {
  let long = length(eye);
  var t = 0.1;
  for (var i = 0; i < 6 && t < long; i++) {
    let q = at + eye * (t / long);
    if (clump_top(q.x, c, e) - q.y > 0.1) { return true; }
    t *= 1.7;
  }
  return false;
}
// One of them on a wave. at: where (x ahead of the crest, y up, heights), out: which way
// it faces there, s: metres along the crest from \`c\`, size: heights, turn, shape: 0..1, age,
// cover; raised: how far out of the others it stands, 0..1; soft: how milky.
fn clump_list(k: Kind, c: Crest, least: f32, at: vec2f, out: vec2f, s: f32, size: f32, turn: f32, shape: f32, age: f32, cover: f32, raised: f32, soft: f32) {
  let p = c.at + c.way * at.x * c.high + vec2f(-c.way.y, c.way.x) * s;
  let radius = size * c.high;
  // (Where the body goes over into the live water they lie on that: where it is weak, and behind its crest.)
  var level = S.datum + S.tide.x + c.top - (1.0 - at.y) * c.high;
  let holds_ = select(1.0, c.share, c.white >= 1.0) * ribbon_back(at.x, c.since);
  if (holds_ < 0.99) { level = mix(S.datum + water_vertex(surfaces, p, 0.25, S.grids, S.beyond).x + 0.3 * radius, level, holds_); }
  let world = vec3f(p.x, level, p.y);
  if (!clump_seen(world, radius)) { return; }
  let e = uneven(c);
  if (clump_hidden(at + vec2f(0.0, size), vec2f(dot(S.eye.xz - p, c.way), S.eye.y - world.y) / c.high, c, e)) { return; }
  // (What stands around it is as white, and lights it up where the sun does not. And
  // what is down in a hollow is in the shade of that.)
  let sun = mix(mix(0.15, 1.0, clump_sunny(at + out * 0.06, c, e) * mix(0.2, 1.0, raised)), 0.06, soft);
  let sky = mix(clamp(0.65 + 0.35 * out.y, 0.3, 1.0) * mix(0.7, 1.0, raised), 0.7, soft);
  // (And the foam that the wave runs into throws light up at it: half of what falls on that,
  // of the sun and of the sky.)
  let below = c.before * (0.5 - 0.5 * out.y);
  clump_keep(world, radius, k.large, least, turn, shape, age, cover, vec4f(sun + 0.75 * max(S.sun.y, 0.0) * below, sky + 1.07 * below, 1.0 - raised, soft));
}
// The one that a cell of the skin holds now, if any.
fn clump_put(k: Kind, i: i32, lane: i32, c: Crest, least: f32) {
  let r = log2(k.large / (0.56 * c.high));
  let share = clump_share(r).x;
  if (share <= 0.0) { return; }
  let own = k.level + 32;
  let cell = clump_dice(i, lane, own, 5);
  // (seconds; from then on it goes by stages, of which so many are in one.)
  let pace = sqrt(9.81 / c.tall);
  let long = k.lasts * mix(0.75, 1.3, cell.y);
  let when = S.clock.w / long + 16.0 * cell.z;
  let lasts = long * pace;
  let slot = floor(when);
  let u = i32(round(4.0 * c.u));
  let one = clump_dice(64 * i + lane, i32(slot), own, u);
  let two = clump_dice(64 * i + lane, i32(slot), own + 64, u);
  let t = c.since - barrel_LANDS;
  // How far up from its foot it comes up, heights: its front, then its back. (What
  // is ahead of its foot runs out over the water before it.)
  // (Three rows of them lie along its foot, so that one sees no edge there. That lies
  // farther down where the water before it does: crest_drops.)
  // (And three along its top: what stands there against the sky has no gaps in it.)
  let place = select(select(-1.62 + (f32(lane - 3) + one.x) * ${num(6.2/30,5)}, 0.12 * (f32(lane) + one.x) - 0.32 - c.drop, lane < 3), 0.88 + 0.12 * (f32(lane - 33) + one.x), lane > 32);
  // Under a lip that comes down it begins there and climbs; what only crumbles does
  // so from its top on. What came up there at once was all thrown by the same blow.
  let crumbles = 1.0 - smoothstep(0.4, 0.75, c.strong);
  // (All along where it strikes, and right then.)
  let burst = (1.0 - smoothstep(0.5, 1.5, t)) * (1.0 - smoothstep(0.3, 0.8, place)) * (1.0 - crumbles);
  let begun = t + 0.1 * burst - mix(0.9 * smoothstep(0.35, 1.25, place), 1.2 * (1.0 - smoothstep(0.2, 1.1, place)) - 0.4, crumbles) + 0.1 * cell.w;
  if (begun <= 0.0) { return; }
  let gone_ = (when - slot) * lasts;
  let been = min(gone_, begun);
  let whole = been + lasts - gone_;
  let age = been / whole;
  let front = 1.0 - smoothstep(1.15, 1.9, place);
  // What rides on its front runs down that with the roller; what is behind its top
  // stays behind.
  let way = place + mix(skin_LEAVES, -0.26 * mix(0.6, 1.3, one.y), front) * (been - 0.4 * lasts);
  let masses = skin_hills(c.s, way, c.since, c.u, c.high) + front * (0.45 * c.swell.x + 0.1);
  // Between the masses it is hollow, and lit by the sky alone: what comes up there is
  // soft, half under milky water. (No small ones: those are what the edges of the masses
  // break up into, and alone in a hollow they would lie about like petals.)
  let foot = 1.0 - smoothstep(0.0, 0.3, way + c.drop);
  // (Behind its top they lie in ropes, small and soft, and hardly stand up any more.)
  let soft = mix(0.5, (1.0 - foot) * (1.0 - smoothstep(-1.2, -0.35, masses)) * (1.0 - burst), front);
  let shows = mix(max(smoothstep(-0.55, 0.0, masses), burst), 1.0, smoothstep(-1.4, -0.6, r));
  // (And its foot throws up much here and little there. But nowhere nothing: one would see
  // where the water before it ends.)
  let throws_ = mix(1.0, smoothstep(-1.0, 0.4, masses + 0.6 * c.swell.y), foot);
  // How many there are: all over its front from when the lip comes down, on its back
  // only for a moment.
  // (Where it only just breaks along its crest there are few.)
  let much = share * max(c.white, burst * smoothstep(-0.05, 0.1, t)) * smoothstep(0.03, 0.22, c.strong) * smoothstep(0.25, 0.5, whole / lasts) * mix(smoothstep(-0.45, 0.25, masses) * (1.0 - smoothstep(0.45, 1.0, way / mix(4.7, 3.1, smoothstep(-1.0, 0.0, r)))), (1.0 - 0.35 * smoothstep(5.0, 13.0, t)) * max(shows, foot) * mix(0.75, 1.0, throws_), front)
    * smoothstep(-0.42, -0.3, way + c.drop);
  // (They rise out of what is white, not out of the water beside that.)
  let there = smoothstep(0.0, 0.25, much * skin_torn(c.s + (one.w - 0.5) * k.cell, c.since, c.whole, (way + c.drop) * c.high, c.high, 0.4 * k.large) - one.z);
  if (there <= 0.0) { return; }
  let spot = clump_spot(way * c.high, c);
  // (Towards the end of the white behind it there are fewer and fewer.)
  if (mix(smoothstep(0.1, 0.8, barrel_lines(spot.x, c.since).w * c.share) * (1.0 - smoothstep(1.4, 2.7, way)), 1.0, front) <= fract(29.0 * one.w)) { return; }
  let e = uneven(c);
  let where_ = uneven_where(spot.x, c.since);
  var at = vec2f(spot.x + e.x * where_.x + slumps(spot.x, spot.y, c), spot.y * mix(1.0, e.y, where_.y) - front_drops(spot.x, c).x * max(1.0 - spot.y, 0.0));
  let out = normalize(vec2f(-spot.z, 1.0));
  // It is thrown up and falls back: highest right after the blow.
  let grown = 1.0 - exp(-5.0 * age);
  let large = k.large / c.high;
  let size = large * mix(0.8, 1.5, two.x) * (0.4 + 0.6 * grown) * there * mix(0.5, 1.0, throws_) * mix(mix(0.6, 0.42, smoothstep(-0.8, 0.0, r)), 1.0, front);
  let rise = (0.04 + 0.34 * large) * mix(0.5, 1.5, two.y) * mix(1.9, 0.8, smoothstep(0.3, 1.6, begun - been)) * smoothstep(-0.3, mix(0.5, 0.0, burst), way + c.drop) * mix(0.25, 1.0, front) * (1.0 + 0.25 * burst);
  let up = mix(-0.1, -0.42, front) * size + (rise + 0.3 * size) * (1.0 - 0.7 * soft) * 4.0 * age * (1.0 - age) + skin_stands(way) * masses;
  at += mix(out, vec2f(0.0, 1.0), 0.45) * up;
  clump_list(k, c, least, at, out, (one.w - 0.5) * k.cell, size, two.z, two.w, age, 1.0 - 0.45 * soft, clamp(0.5 + 0.6 * masses + 1.5 * up, 0.0, 1.0), soft);
}
// The edge of a lip that is thrown is torn to shreds all along, more and more of it:
// they hang back in the air while it goes on down.
fn clump_shed(k: Kind, i: i32, which: i32, c: Crest, least: f32) {
  let share = clump_share(log2(k.large / (0.56 * c.high))).y;
  if (share <= 0.0) { return; }
  let own = k.level + 160;
  let lane = which % 5;
  let cell = clump_dice(i, which, own, 5);
  let long = 1.3 * k.lasts * mix(0.7, 1.3, cell.y);
  let when = S.clock.w / long + 16.0 * cell.z;
  let lasts = long * sqrt(9.81 / c.tall);
  let slot = floor(when);
  let age = when - slot;
  let u = i32(round(4.0 * c.u));
  let one = clump_dice(64 * i + which, i32(slot), own, u);
  let two = clump_dice(64 * i + which, i32(slot), own + 64, u);
  let thrown = smoothstep(0.46, 0.8, c.strong) * smoothstep(-0.7, 1.0, c.since);
  let much = share * c.share * thrown * (1.0 - smoothstep(barrel_LANDS - 0.1, barrel_LANDS + 0.3, c.since - age * lasts)) * select(0.55 + 0.9 * gnoise(vec2f(c.s / (0.5 * skin_long()), 1.7 * c.u + 0.8 * c.since)), 1.0, lane < 2);
  let there = smoothstep(0.0, 0.25, much - one.z);
  if (there <= 0.0) { return; }
  // (Once it is down what it was torn into is gone in a moment: the last few of them would
  // hang over the broken wave like balls.)
  let last = 1.0 - smoothstep(barrel_LANDS - 0.15, barrel_LANDS + 0.35, c.since);
  if (last <= 0.0) { return; }
  // (Half of them hang on the edge itself.)
  let back = select(f32(lane - 1) + one.x, 0.35 * one.x, lane < 2);
  let tip = barrel_point(c, 50).xy;
  let r = select(barrel_point(c, 50 - i32(round(2.6 * back))).xy, lip_end(c), lane < 2);
  let on = normalize(tip - barrel_point(c, 44).xy + vec2f(1e-4, 0.0));
  let size = k.large / c.high * mix(0.6, 1.25, two.x) * mix(0.55, 1.0, thrown) * there * mix(0.5, 1.0, age);
  let at = r + on * (0.05 * two.y - 0.16 * age * age) + vec2f(-0.2, 1.0) * (0.02 + 0.09 * age * two.y);
  clump_list(k, c, least, at, normalize(vec2f(0.5, 1.0)), ((f32(which / 5) + one.w) / 3.0 - 0.5) * k.cell, size, two.z, two.w, mix(0.25, 1.0, age), last * mix(1.0, 0.7, smoothstep(0.35, 1.5, back)), 1.0, 0.0);
}
@compute @workgroup_size(64)
fn clump_cells(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= pieceCounts[5u * id.y + 1u]) { return; }
  let n = first_piece(id.y) + id.x;
  let k = ${PIECE_STRIDE}u * n;
  let a = pieces[k + 1u];
  let b = pieces[k + 5u];
  if (max(a.y, b.y) < -1.3 || min(a.y, b.y) > barrel_LANDS + 13.0 || max(a.z, b.z) <= 0.0) { return; }
  let s0 = pieces[k + 2u].w;
  let s1 = pieces[k + 6u].w;
  let middle = 0.5 * (pieces[k].xy + pieces[k + 4u].xy);
  let away = max(distance(vec3f(middle.x, S.eye.y, middle.y), S.eye.xyz) - 0.5 * (s1 - s0), 0.3);
  let one = crest_of(n, 0.0);
  let two = crest_of(n, 1.0);
  let high = vec2f(one.high, two.high);
  // (All that belongs to a place of it lies within so many heights of that.)
  let around = 4.2;
  if (!in_picture(vec3f(middle.x, S.datum + S.tide.x + 0.5 * (one.top + two.top - max(high.x, high.y)), middle.y), 0.5 * (s1 - s0) + around * max(high.x, high.y))) { return; }
  let less = max(clumpKept[0], 1.0);
  // (All sizes that \`clump_share\` has some of for such heights.)
  let last = i32(floor(2.0 * (log2(max(high.x, high.y)) + 0.3)));
  for (var level = i32(ceil(2.0 * (log2(max(min(high.x, high.y), 0.05)) - 2.9))); level <= last; level++) {
    let of_ = clump_kind(level);
    let shown = clump_shown(of_.large, away);
    if (shown < 2.2 * less) { continue; }
    let end = i32(ceil(s1 / of_.cell));
    for (var i = i32(ceil(s0 / of_.cell)); i < end; i++) {
      let c = crest_of(n, clamp((f32(i) * of_.cell - s0) / max(s1 - s0, 1e-3), 0.0, 1.0));
      if (max(c.share, c.white * (c.strong - 0.03)) <= 0.01) { continue; }
      let share = clump_share(log2(of_.large / (0.56 * c.high)));
      var what = 0;
      if (share.x > 0.0 && shown >= 6.0 * less && c.white > 0.01 && c.since >= barrel_LANDS - 0.5) { what = 1; }
      if (share.y > 0.0 && c.strong > 0.46 && c.since > -0.7 && c.since < barrel_LANDS + 0.35) { what += 2; }
      if (what == 0 || !in_picture(vec3f(c.at.x, S.datum + S.tide.x + c.top - 0.5 * c.high, c.at.y), 0.5 * of_.cell + around * c.high)) { continue; }
      let k = atomicAdd(&crestGroups[0], 1u);
      if (k >= ${MOST_CELLS}u) { atomicSub(&crestGroups[0], 1u); return; }
      crestCells[k] = vec2i(i32(n) | ((level + 32) << 13u) | (what << 19u), i);
    }
  }
}
// The crest there: worked out once for all that may rise from the cell.
var<workgroup> clump_crest: Crest;
@compute @workgroup_size(64)
fn clump_rise(@builtin(local_invocation_index) l: u32, @builtin(workgroup_id) g: vec3u) {
  let cell = crestCells[g.x];
  let k = clump_kind(((cell.x >> 13u) & 63) - 32);
  if (l == 0u) {
    let n = u32(cell.x & 8191);
    let s0 = pieces[${PIECE_STRIDE}u * n + 2u].w;
    let s1 = pieces[${PIECE_STRIDE}u * n + 6u].w;
    var c = crest_of(n, clamp((f32(cell.y) * k.cell - s0) / max(s1 - s0, 1e-3), 0.0, 1.0));
    if ((cell.x & (1 << 19u)) != 0) {
      c.drop = crest_drops(c);
      c.swell = skin_swells(c.s, c.since, c.u, c.high);
    }
    clump_crest = c;
  }
  var c = workgroupUniformLoad(&clump_crest);
  let less = max(clumpKept[0], 1.0);
  let lane = i32(l);
  if (lane < clump_LANES) {
    if ((cell.x & (1 << 19u)) != 0) { clump_put(k, cell.y, lane, c, 6.0 * less); }
  } else if (lane < clump_LANES + clump_SHEDS && (cell.x & (1 << 20u)) != 0) {
    c.drop = 0.0;
    c.swell = vec2f(0.0);
    clump_shed(k, cell.y, lane - clump_LANES, c, 2.2 * less);
  }
}
`
