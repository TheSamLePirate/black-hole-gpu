// The long waves of a sea where nobody runs it, worked out for each pixel of
// the picture (picture-wgsl.js): in the squares of water at rest, whose cells
// are far too wide for them, and from there to the horizon. They are the same
// waves on the same maps as in the squares near the eye (sea-wgsl.js), so a
// crest that leaves those goes on here. A pixel sums them itself, each only as
// far as it is large enough for the pixel; what is too small becomes a part of
// how rough the water is. So there is no border, no grid and no pattern of
// cells, from however high one looks.
//
// Where the waves are too high for their depth they break. Which of them do, and
// what they leave behind, is looked up in the book of breakers (barrel-book.js), as
// far as its page reaches: the same crests that turn over near the eye go on out
// there. From the air one sees their fronts as bright lines, behind each a strip
// that is white all over, some paces wide, then a white field with dark holes in it,
// drawn out along the way the wave went, and as the holes grow a net, and at last
// threads. The front runs on; the foam stays where it is.
// Beyond that page nobody knows single crests, and a law alone says it: each has a
// number, and what it does at a place follows from that number and the place.
// (Where a stretch of it is ready to break before those beside it, it does so
// farther out: that by itself makes the wedge that one sees behind each.)
import {seaMapsWgsl,breakLawWgsl,ridgeWgsl} from './sea-wgsl.js'
import {SHALLOWS} from './sea.js'
import {TILE} from './sea-tile.js'
import {FOURS} from './barrels-wgsl.js'

// first: the number of its first binding, map: that of the map of the winds, carried: that
// of the picture of which water is where. (After windShareWgsl, pickWgsl, with the picture
// of the wind's waves as `waves` and its sampler as `smp`.)
export const farSeaWgsl=(first=25,map=41,carried=54)=>/* wgsl */`
@group(0) @binding(${first}) var<uniform> W: Waves;
@group(0) @binding(${first+1}) var soft: sampler;
@group(0) @binding(${first+2}) var coastMap: texture_2d_array<f32>;
@group(0) @binding(${first+3}) var farMap: texture_2d_array<f32>;
@group(0) @binding(${first+4}) var coastSurf: texture_2d<f32>;
@group(0) @binding(${first+5}) var farSurf: texture_2d<f32>;
@group(0) @binding(${first+6}) var coastMap0: texture_2d_array<f32>;
@group(0) @binding(${first+7}) var farMap0: texture_2d_array<f32>;
@group(0) @binding(${first+8}) var coastSurf0: texture_2d<f32>;
@group(0) @binding(${first+9}) var farSurf0: texture_2d<f32>;
@group(0) @binding(${map}) var windMap: texture_2d<f32>;
@group(0) @binding(${carried}) var rides: texture_2d<f32>;
${seaMapsWgsl}${breakLawWgsl}${ridgeWgsl}
// slope: of the waves as this pixel sees them, lift: metres; hidden: the variance
// of the slopes too small for it. on: how many metres on the water belongs that is there
// now, packs: how tightly it is drawn together. surf: foam of
// broken waves: how thick, air, turbulence, how much of the pixel it covers.
struct FarSea { slope: vec2f, lift: f32, hidden: f32, on: vec2f, packs: f32, surf: vec4f }
// The middling waves (sea-tile.js) over the water that belongs at x, for a pixel that covers
// so much of it: how high they lift it and how steep they are (if anybody asks: \`steep\`),
// how many metres on it belongs because of them, and how tightly they draw it together.
struct Middle { high: f32, slope: vec2f, on: vec2f, packs: f32 }
fn far_middle(x: vec2f, dx: vec2f, dy: vec2f, steep: bool) -> Middle {
  let q = x / ${TILE.size.toFixed(1)};
  let u = ww_patches(q);
  let level = clamp(log2(max(min(dot(dx, dx), dot(dy, dy)), 1e-6)) * 0.5 + ${Math.log2(TILE.cells/TILE.size).toFixed(4)}, 0.0, 6.0);
  var r = Middle(0.0, vec2f(0.0), vec2f(0.0), 0.0);
  for (var k = 0; k < 3; k++) {
    let w = pick3(u.share, k);
    if (w <= 0.0) { continue; }
    let uv = q + ww_shift(u, k);
    if (steep) {
      let t = textureSampleGrad(waves, smp, uv, 3, dx / ${TILE.size.toFixed(1)}, dy / ${TILE.size.toFixed(1)});
      r.high += w * t.x;
      r.slope += w * t.yz;
    }
    let l = textureSampleLevel(waves, smp, uv, 4, level);
    r.on += w * l.xy;
    r.packs += w * l.z;
  }
  return r;
}

// One octave of a pattern: cells of this size, and what a pixel sees of them (x), and
// the variance of what is too small for it (y).
fn far_octave(q: vec2f, size: vec2f, pixel: vec2f, sum: ptr<function, vec2f>, high: f32) {
  let blur = pixel / size;
  let f = exp(-2.2 * dot(blur, blur));
  if (f > 0.02) { (*sum).x += high * f * gnoise(q / size); }
  (*sum).y += 0.11 * high * high * (1.0 - f * f);
}
// How much of a pixel foam covers where this much of the water is under it. It lies
// there as a net: where the pattern is near nothing, along the lines that part its
// hills from its hollows. Much of it leaves dark holes, little of it threads. (Of
// something normally distributed, of variance \`all\`: of all three octaves together. So it
// is as much from however far.)
fn far_net(mean: f32, seen: vec2f, all: f32) -> f32 {
  let m = clamp(mean, 0.0, 0.985);
  let wide = 4.91 * (pow(0.5 + 0.5 * m, 0.14) - pow(0.5 - 0.5 * m, 0.14)) * sqrt(all);
  let k = 1.702 / sqrt(seen.y + 0.012 * all);
  return 1.0 / (1.0 + exp(k * (seen.x - wide))) - 1.0 / (1.0 + exp(k * (seen.x + wide)));
}
// What broken waves have left at a place: bare: how much of it is free of their foam,
// front: how much of it their fronts cover, fresh: how fresh it is, air: how many
// bubbles are left in the water. clear: how much is free of it around there, on average.
struct Left { bare: f32, front: f32, fresh: f32, air: f32, clear: f32 }
// How much of all this shows, where the live water with foam of its own goes over into it: less of it
// is a thinner net, not a veil.
var<private> far_share: f32 = 1.0;
// One more of them: its crest is \`d\` metres on from here and goes on at that speed.
// q: the place, metres along the way and along the crests; pixel: how much of both a
// pixel covers. was: how much of it was broken when it went by, u: its number; white: how
// far its front reaches ahead of it and behind it, metres; undrawn: how much of that no ribbon
// shows; shift: where in the pattern its foam lies. The front runs on, and the foam
// stays: so all of this but its age hangs on the place.
fn leave(o: ptr<function, Left>, q: vec2f, d: f32, was: f32, u: f32, high: f32, speed: f32, white: vec2f, undrawn: f32, shift: vec2f, pixel: vec2f) {
  // Metres that it goes while it falls once as high as it is.
  let one = speed * sqrt(high / 9.81);
  // Of all that the pixel covers the mean.
  let box = max(pixel.x, 0.05);
  let mean = foam_left(q.y, d, box, was, u, high, speed);
  // (Before its crest the water is only churned where its front stands white on it: a ribbon
  // has that by itself.)
  let ahead = clamp((d + 0.5 * box + min(white.x, undrawn * max(white.x, 0.0))) / box, 0.0, 1.0);
  let fresh = was * ahead * exp(-max(d, 0.0) / (5.0 * one));
  var threads = 0.0;
  if (mean > 0.003) {
    // Its cells are drawn out along the way that the wave went, and get coarser with
    // time: the small ones go first.
    let size = clamp(sqrt(W.usual / 1.6), 0.7, 1.9);
    let at = q + shift;
    let old = 1.0 - exp(-max(d, 0.0) / (9.0 * one * B.lasts));
    (*o).clear *= 1.0 - mean;
    let high_ = mix(vec3f(0.5, 0.8, 0.55), vec3f(1.0, 0.55, 0.25), old);
    var seen = vec2f(0.0);
    far_octave(at, size * vec2f(5.2, 2.6), pixel, &seen, high_.x);
    threads = seen.x / high_.x;
    far_octave(at + 91.0, size * vec2f(2.1, 1.25), pixel, &seen, high_.y);
    far_octave(at + 37.0, vec2f(0.75, 0.6), pixel, &seen, high_.z);
    // (Here more of it, there less.)
    var uneven = vec2f(0.0);
    far_octave(at - 53.0, size * vec2f(24.0, 13.0), pixel, &uneven, 1.0);
    (*o).bare *= 1.0 - far_net(1.0 - pow(1.0 - mean, far_share * exp(1.6 * uneven.x - 0.12)), seen, 0.11 * dot(high_, high_));
  }
  (*o).front = max((*o).front, undrawn * was * clamp((min(d + 0.5 * box, white.y) - max(d - 0.5 * box, -white.x)) / box, 0.0, 1.0));
  (*o).fresh = max((*o).fresh, fresh);
  // (Its bubbles are thickest under the foam.)
  (*o).air = max((*o).air, was * ahead * exp(-max(d, 0.0) / (7.0 * one)) * mix(0.35 + 0.65 * exp(-7.0 * threads * threads), 1.0, fresh));
}
// By the page of the book. h: metres of water at rest there. pixel: what a pixel
// covers of the level sea along the way of the waves and across it.
fn far_book(p: vec2f, h: f32, pixel: vec2f) -> Left {
  var o = Left(1.0, 0.0, 0.0, 0.0, 1.0);
  let q = vec2f(dot(p, B.way), dot(p, vec2f(-B.way.y, B.way.x)));
  let y = q.x - B.base;
  // (No foam ends along a line: what it was that went by is asked a little beside.)
  var ragged = vec2f(0.0);
  far_octave(q + 13.0, vec2f(12.0, 8.0), pixel, &ragged, 3.4);
  far_octave(q - 29.0, vec2f(3.4, 2.7), pixel, &ragged, 1.5);
  far_octave(q + 71.0, vec2f(41.0, 27.0), pixel, &ragged, B.torn);
  let c = (q.y + ragged.x) / B.column - f32(B.first);
  let i = i32(floor(c));
  if (i < 0 || i + 1 >= B.columns) { return o; }
  let f = c - floor(c);
  let undrawn = 1.0 - line_fades(p);
  for (var r = 0; r < B.rows; r++) {
    let k = line_first(r, i);
    let a = lines[k];
    let b = lines[k + ${FOURS}u];
    let high = max(a.z, b.z);
    let on = mix(a.x, b.x, f) - y;
    if (min(a.z, b.z) <= 0.0 || on < -2.5 * high - 0.5 * pixel.x || on > 180.0 + 0.5 * pixel.x) { continue; }
    let l = line_in(r, i, f);
    let d = l.at.x - y;
    let speed = 0.5 * (l.speed + sqrt(9.81 * (h + 0.84 * l.at.z)));
    let was = broke(l, (d + 0.7 * ragged.x) / speed, sqrt(l.at.z / 9.81));
    if (was <= 0.0) { continue; }
    let size = sized(l.at.z, l.at.y, l.at.w);
    // (Where two crests meet the number goes from the one's to the other's between two
    // columns: there is no pattern between two patterns.)
    let toe = 1.02 + 0.88 * (1.0 - exp(-max(l.at.y - 1.76, 0.0) / 1.7));
    leave(&o, q, d, was, l.u, l.at.z, speed, select(vec2f(-1.0, 0.0), size * vec2f(toe, 1.1), l.at.y > 1.76), undrawn * holds(l.at.w), round(l.u) * vec2f(31.0, 17.0), pixel);
  }
  return o;
}
// How far that page reaches: 1 within it, 0 beyond.
fn far_known(p: vec2f) -> f32 {
  let s = dot(p, vec2f(-B.way.y, B.way.x));
  let left = f32(B.first) * B.column;
  let e = min(min(s - left, left + f32(B.columns - 1) * B.column - s), B.reach - abs(dot(p, B.way) - B.base));
  return select(0.0, smoothstep(5.0, 45.0, e), B.columns > 0);
}
// And by the law alone. all: how high all waves together would be here if none ever
// broke, and how much they raise the water (sea_left), ground: what the maps say
// (sea_surf). crest: all of them as one, its height turned by its phase. main: the phase
// of the one by which crests are counted.
fn far_law(p: vec2f, h: f32, all: vec3f, ground: vec4f, crest: vec2f, main: f32, pixel: vec2f) -> Left {
  var o = Left(1.0, 0.0, 0.0, 0.0, 1.0);
  let q = vec2f(dot(p, W.way), dot(p, vec2f(-W.way.y, W.way.x)));
  let period = 6.2831853 * sqrt(W.slow);
  let long = 6.2831853 / local_number(1.0 / sqrt(W.slow), as_deep(h));
  // How long ago the last crest went by, in periods; its front is a little
  // ahead of it and never quite straight.
  let since = fract((0.55 + 0.1 * gnoise(vec2f(q.y / 11.0, q.x / 60.0)) + 0.035 * gnoise(vec2f(q.y / 3.1, q.x / 25.0)) - atan2(crest.y, crest.x)) / 6.2831853);
  // Which one that was: how often the greatest of the waves had gone by here
  // then. (No whole number: crests get out of step with it, slowly. So what
  // depends on it changes slowly along a crest and with time, nowhere at once.)
  let which = -main / 6.2831853 - since - f32(W.turns);
  for (var j = 0; j < 2; j++) {
    let u = which - f32(j);
    // Metres inside the stretch that is broken: the higher it would be, the farther out
    // it broke.
    let breaks = crest_breaks(q.y, u);
    let edge = (all.x / max(ground.z * h * breaks, 0.01) - 1.0) * h / 0.025;
    let was = smoothstep(-2.5 - 0.5 * pixel.y, 2.5 + 1.8 * (since + f32(j)) * period + 0.5 * pixel.y, edge);
    if (was <= 0.0) { continue; }
    let deep = h + max(all.z, 0.0);
    let tall = clamp(crest_stands(all.x, max(ground.z * deep, 0.01) * breaks, ground.w * deep), 0.1, 0.9 * max(deep, 0.2));
    leave(&o, q, (since + f32(j)) * long, was, u, tall, long / period, vec2f(0.0, 1.1 * tall), 1.0, vec2f(137.0 * f32(j)), pixel);
  }
  return o;
}
// Its foam as one sees it: how thick, how many bubbles are under it and beside it,
// how churned the water is, and how much of the pixel it covers.
fn far_foam(o: Left) -> vec4f {
  // (Where there is much of it, it lies thick.)
  return vec4f(mix(0.8, 1.5, max(o.fresh, smoothstep(0.45, 0.1, o.clear))), 0.62 * o.air, 1.1 * o.fresh * o.fresh, max(1.0 - o.bare, far_share * o.front));
}
// The same for a pixel that covers such a piece of the level sea.
fn far_across(dx: vec2f, dy: vec2f) -> vec2f {
  let side = vec2f(-W.way.y, W.way.x);
  return vec2f(length(vec2f(dot(dx, W.way), dot(dy, W.way))), length(vec2f(dot(dx, side), dot(dy, side))));
}

// Whether it is so deep there that nothing breaks. h: metres of water at rest, air: how hard
// it blows.
fn far_deep(h: f32, air: Blow) -> bool { return h > 4.0 * W.tall * air.level.x + 1.0; }

// p: the place, o: the same from the corner the phases count from. dx, dy:
// what a pixel covers of the level sea. h: metres of water at rest. air: how hard it
// blows there, at: what the maps say, open: how much of the open sea it is (sea_open), ride:
// which water is there now (sea_rides).
fn far_sea(p: vec2f, o: vec2f, dx: vec2f, dy: vec2f, h: f32, air: Blow, at: SeaPlace, open: vec2f, ride: vec4f) -> FarSea {
  var r = FarSea(vec2f(0.0), 0.0, 0.0, vec2f(0.0), 0.0, vec4f(0.0));
  let wide = max(dot(dx, dx), dot(dy, dy));
  let least = min(dot(dx, dx), dot(dy, dy));
  let to = o + ride.xy;
  var off = vec2f(0.0);
  var ups = vec2f(0.0);
  var falls = vec2f(0.0);
  var draws = vec2f(0.0);
  var bent = vec3f(0.0);
  var packs = 0.0;
  var crest = vec2f(1e-9, 0.0);
  var main = vec2f(0.0);
  // The long ones as one: as this pixel sees them, and how that changes from
  // place to place; as they are; and their wave numbers by their height.
  var rolls = vec2f(1e-9, 0.0);
  var here = vec2f(0.0);
  var there = vec2f(0.0);
  var sheer = vec2f(1e-9, 0.0);
  var bend = vec2f(0.0, 1e-9);
  // (Most places lie in one of the maps: the others are not asked for wave after wave.)
  var used = 0u;
  var maps = 0u;
  for (var m = 0; m < 5; m++) {
    if (select(pick4(at.shares, m), at.open, m == 4) > 0.0) { used |= u32(m) << (4u * maps); maps++; }
  }
  for (var q = 0u; q < W.count; q++) {
    let w0 = W.wave[2u * q];
    let w1 = W.wave[2u * q + 1u];
    let grown = W.rise * sea_gain(air, q) * sea_stays(q, open.x);
    if (grown <= 0.0 && q != W.main) { continue; }
    // (Too small for the pixel whichever way it lies.)
    if (w1.w * w1.w * least > 40.0) {
      let full = w1.z * w1.z * w0.w * grown / 9.81;
      r.hidden += 0.5 * full * full;
      continue;
    }
    let mood = sea_mood(at, q);
    let turn = dot(to, w0.xy) + w0.z + mood.x;
    let number = local_number(w1.z, max(h, ${SHALLOWS}));
    let whole = exp(-0.72 * number * number);
    var tall = vec2f(0.0);
    for (var j = 0u; j < maps; j++) {
      let m = i32((used >> (4u * j)) & 7u);
      let s = select(pick4(at.shares, m), at.open, m == 4);
      let l = sea_map(at, m, q);
      let high = s * w0.w * mood.y * l.z * grown;
      let co = cos(l.w);
      let si = sin(l.w);
      let way = number * vec2f(w1.x * co - w1.y * si, w1.x * si + w1.y * co);
      let across = vec2f(dot(way, dx), dot(way, dy));
      let f = exp(-0.125 * dot(across, across));
      let phase = turn + l.x + l.y;
      let k = cos(phase);
      let n = sin(phase);
      let sharp = (1.0 - ride.z) * min(1.1 * w1.w * w0.w * mood.y * l.z * grown, 0.22);
      let alone = high * f * (1.0 - whole);
      r.slope -= alone * n * (1.0 + 4.0 * sharp * f * f * f * k) * way;
      r.lift += alone * k;
      let c = high * vec2f(k, n);
      rolls += f * whole * c;
      here -= f * whole * c.y * way;
      there += f * whole * c.x * way;
      sheer += whole * c;
      bend += whole * high * vec2f(number, 1.0);
      if (ride.z > 0.0) {
        off += c.y * w1.xy;
        ups += c.x * w1.xy;
        falls += c.y * w0.xy;
        draws += c.x * w0.xy;
        bent += c.x * w1.w * vec3f(w1.x * w1.x, w1.x * w1.y, w1.y * w1.y);
        packs += c.x * w1.w;
      }
      crest += c;
      tall += high * vec2f(1.0, f);
      if (q == W.main && s > main.y) { main = vec2f(phase, s); }
    }
    let steep = 0.5 * number * number * (tall.x * tall.x - tall.y * tall.y);
    r.hidden += max(steep, 0.0);
  }
  // (As in the squares near the eye: sea-wgsl.js 'waves'.)
  off *= ride.z;
  r.lift += 0.5 * (ride.z * dot(ups, draws) + dot(off, falls)) - dot(falls, off - ride.xy);
  // They stand no higher than the ground lets them.
  let ground = sea_surf(at);
  let number = bend.x / bend.y;
  let left_ = sea_left(length(sheer), number, h, p, main.x, ground.z, ground.w);
  let share = left_.y / left_.x;
  let less = share * share;
  r.slope *= share;
  r.lift *= share;
  r.hidden *= less;
  rolls *= share;
  here *= share;
  there *= share;
  crest *= share;
  {
    // They stand up as one (no narrower than this pixel can see).
    let tall = length(rolls);
    let as_is = share * length(sheer);
    let own = ridge_of(as_is, number, h + max(left_.z, 0.0), left_.y, ride.z);
    let narrow = min(own.y, max(1.0, 4.0 / max(number * number * wide, 1e-6)));
    let a = tall * own.x / as_is;
    let d = max(tall + rolls.x + narrow * (tall - rolls.x), 1e-9);
    let high = ridge(rolls, tall, vec2f(a, narrow));
    let grows = (rolls.x * here + rolls.y * there) / tall;
    r.lift += high;
    r.slope += 4.0 * a * narrow / (d * d) * (tall * here - rolls.x * grows) + high / tall * grows;
  }
  r.on = off;
  r.packs = ride.z * packs;
  // Where it is deep the middling ones ride on them.
  let made = sea_middling(air);
  let much = open.x * open.y * W.rise * made.x;
  if (much > 0.0) {
    // (What a pixel does not see of them, by what most of them are long.)
    let seen = exp(-0.014 * wide);
    let there_ = open.x * open.y * W.rise;
    let m = far_middle(p + off, dx, dy, true);
    let high = much * sea_squeezed(ride.z * packs);
    r.lift += high * m.high;
    r.slope += high * m.slope;
    r.hidden += there_ * there_ * made.w * (1.0 - seen * seen);
    r.on += much * m.on;
    r.packs += much * m.packs;
  }
  // (Where water is drawn together what is steep gets steeper.)
  if (ride.z > 0.0) {
    let a = 1.0 - ride.z * bent.x;
    let b = ride.z * bent.y;
    let c = 1.0 - ride.z * bent.z;
    r.slope = vec2f(c * r.slope.x + b * r.slope.y, a * r.slope.y + b * r.slope.x) / max(a * c - b * b, 0.2);
  }
  // (Where it is that deep none of it is left.)
  if (far_deep(h, air)) { return r; }
  let across = far_across(dx, dy);
  let known = far_known(p);
  var left = Left(1.0, 0.0, 0.0, 0.0, 1.0);
  if (known > 0.0) { left = far_book(p, h, across); }
  if (known < 1.0) {
    var by_law = Left(1.0, 0.0, 0.0, 0.0, 1.0);
    if (left_.x > 0.3 * ground.z * h) { by_law = far_law(p, h, left_, ground, crest, main.x, across); }
    left = Left(mix(by_law.bare, left.bare, known), mix(by_law.front, left.front, known), mix(by_law.fresh, left.fresh, known), mix(by_law.air, left.air, known), mix(by_law.clear, left.clear, known));
  }
  r.surf = far_foam(left);
  return r;
}
`
