// The white of the open sea, remembered where it is. A crest breaks where the waves have drawn
// the water so tightly together that it would have to fall faster than it can. What it leaves
// floats on that water: it goes to and fro with it under the next waves, and stays
// behind when the crest has gone on. So it cannot be known from the waves of this moment, nor
// may it be told by places of the picture: it is kept in a picture of its own, whose
// places are those where the water *belongs* (`rides` in sea-wgsl.js).
//
// Four squares of it lie around the eye, one in the other, of finer and of wider cells. Each cell
// knows how much of its water is
//   W  whipped: white all over, with the crest that breaks there now
//   F  under the foam that it left
//   B  full of its bubbles, a pale green cloud under the foam and longer than that
//   O  under old foam, that the wind draws out into streaks
// as shares of the area, 0 to 1. Each comes from the one before and is gone after its own time.
// In what pattern it lies there is the business of whoever draws it (foam-web-wgsl.js).
//
// A crest that breaks goes on breaking as long as it is steep enough, though not steep enough to
// begin: a cell asks whether the water a pace or two behind it is white already. That is
// what makes one whitecap of it, some metres long, and not a hundred specks.
//
// The crests of long waves are in all four squares, and of short ones as much as makes the
// difference between breaking and not: so out there too one sees whitecaps, each where a crest
// broke, and not an even grey. But a whitecap is some two metres thick in 11 m/s of wind and
// seven in 28, and where one breaks somewhere in a cell of ten metres not all of that is white.
// So wide cells are white in part, and as many more of them are as make up for it.
import {WAVE_TILES} from './wind-waves.js'
import {TILE} from './sea-tile.js'
import {noiseWgsl} from './flow-wgsl.js'
import {webWgsl} from './foam-web-wgsl.js'

// Metres a cell of each square where it has 512 of them each way.
export const SQUARES=Object.freeze([.45,1.25,3.5,10])
// Each is worked out in so many bands of rows, and has so many smaller copies of itself.
export const BANDS=4,FROTH_LEVELS=7
export const MOST_JOBS=SQUARES.length*BANDS
// wind: its way, and how high it makes the first tile of the short waves at the eye.
// numbers: cells of a square, which frame it is and tenths of a second (for the dice).
// drift: how far the wind has carried what floats, metres. jobs: three for each band: which
// square, and in bits above that on which side of its white each of the bands of it has what
// was worked out last; its first row, how many seconds since it was worked out, metres a cell;
// the first cell of its square now and then; the
// first cell of the square around it, metres a cell there, and 1 where there is one, 0 if not,
// or -1 where nothing is known of what was.
export const FROTH_FIELDS={wind:'vec4f',numbers:'vec4f',drift:'vec4f',jobs:`array<vec4f,${3*MOST_JOBS}>`}

const num=v=>v.toFixed(4)
const LASTS=[.9,3.5,5.5,22]
// How tightly packed a crest begins to break and ends, and how much more it takes until all of it does.
const BEGINS=.33,GOES_ON=.2,SOFT=.04
// How fast the wind draws foam out into streaks: a second, for each m/s above CALM.
// (Counted from aircraft: none at 10 m/s, 3.5 % at 13, 7 at 15.5, 11 at 17, 18 at 21.)
const DRAWS=.0195,CALM=9.5
// How thick a whitecap is, metres for each m/s of wind above so many. (Counted in the finest
// square: how white its cells are on the mean where any is, in pieces as large as the wider ones.)
const THICK=.28,THIN=3.5
// And how much less packed a crest may be to break in a cell so many metres wide. (The two wide
// squares ask themselves too whether they were white, and need less.)
const sooner=(cell,square)=>`max(${num(.0225)} * (pow(${cell}, 0.65) - ${num(SQUARES[0]**.65)}) - select(0.0, 0.0125, ${square} > 1), 0.0)`
// In a light breeze a crest gets a little tighter before it breaks. (By so much, below 10 m/s,
// or more of the sea is white than has been measured.)
const LIGHT=.014

// How much of the sea is white in a wind of u m/s that has blown for long.
const usualWgsl=/* wgsl */`
fn froth_usual(u: f32) -> vec4f {
  let v = u - vec3f(8.7, 7.2, 6.6);
  return vec4f(vec3f(0.00155, 0.0042, 0.0068) * 0.5 * (v + sqrt(v * v + 0.5)), 0.37 * smoothstep(9.0, 32.5, u));
}
`
export const frothWgsl=/* wgsl */`
@group(0) @binding(17) var leans: texture_2d_array<f32>;
@group(0) @binding(18) var again: sampler;
@group(0) @binding(23) var<storage, read_write> frothState: array<atomic<u32>>;
@group(0) @binding(24) var frothOut: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(25) var<uniform> F: Froth;
@group(0) @binding(26) var packed: texture_2d<f32>;
// (Without the finest level: that is being written.)
@group(0) @binding(27) var frothSeen: texture_2d_array<f32>;
@group(0) @binding(28) var frothFiner: texture_2d_array<f32>;
${usualWgsl}
fn froth_dice(p: vec3u) -> vec3f {
  var v = p * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777216.0;
}
fn froth_wrap(i: vec2i, n: i32) -> vec2i { return ((i % n) + n) % n; }
// A share that takes in \`gains\` of what is left a second and loses \`loses\` of itself, after dt
// seconds of that: the same however many steps they are gone through in.
fn froth_goes(v: f32, gains: f32, loses: f32, dt: f32) -> f32 {
  let all_ = gains + loses;
  return mix(gains / all_, v, exp(-all_ * dt));
}
// Told in steps of a 255th, each place its own way but always the same: what is far more even
// than such a step still comes out right over a few of them.
fn froth_told(v: vec4f, i: vec2u, k: u32) -> vec4f {
  let own = froth_dice(vec3u(i, 77u + k)).x;
  return floor(v * 255.0 + fract(own + vec4f(0.0, 0.25, 0.5, 0.75))) / 255.0;
}
// What 'ride' has worked out of the long waves, between its cells.
fn packed_at(q: vec2f) -> vec4f {
  let size = vec2f(textureDimensions(packed));
  let p = q * size - 0.5;
  let i = floor(p);
  let f = p - i;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let a = (i - 0.5) / size;
  let b = (i + 0.5 + w2 / (w1 + w2)) / size;
  let c = (i + 2.5) / size;
  return textureSampleLevel(packed, soft, vec2f(b.x, a.y), 0.0) * w0.y + textureSampleLevel(packed, soft, vec2f(a.x, b.y), 0.0) * w0.x
    + textureSampleLevel(packed, soft, b, 0.0) * (1.0 - w0.x - w0.y - w3.x - w3.y)
    + textureSampleLevel(packed, soft, vec2f(c.x, b.y), 0.0) * w3.x + textureSampleLevel(packed, soft, vec2f(b.x, c.y), 0.0) * w3.y;
}
// How tightly the waves of a tile draw the water together that belongs at x.
fn packed_by(x: vec2f, size: f32, layer: i32) -> f32 {
  let q = x / size;
  let u = ww_patches(q);
  var sum = 0.0;
  for (var k = 0; k < 3; k++) {
    let w = pick3(u.share, k);
    if (w <= 0.0) { continue; }
    let t = textureSampleLevel(leans, again, q + ww_shift(u, k), layer, 0.0);
    sum -= w * (t.z + t.w);
  }
  return sum;
}
// The long ones by themselves, for places farther off than 'ride' looks.
fn packed_long(q: vec2f, at: SeaPlace, air: Blow, open: f32) -> f32 {
  var packs = 0.0;
  for (var j = 0u; j < W.count; j++) {
    let w0 = W.wave[2u * j];
    let w1 = W.wave[2u * j + 1u];
    let mood = sea_mood(at, j);
    let high = w1.w * w0.w * mood.y * W.rise * sea_gain(air, j) * sea_stays(j, open);
    if (high <= 0.0) { continue; }
    let turn = dot(q - W.ridden.xy, w0.xy) + w0.z + mood.x;
    var s = at.open * cos(turn);
    for (var m = 0; m < 4; m++) {
      let share = pick4(at.shares, m);
      if (share <= 0.0) { continue; }
      let l = sea_map(at, m, j);
      s += share * l.z * cos(turn + l.x + l.y);
    }
    packs += high * s;
  }
  return packs;
}
@compute @workgroup_size(8, 8)
fn froth(@builtin(global_invocation_id) id: vec3u) {
  let job = F.jobs[3u * id.z];
  let where_ = F.jobs[3u * id.z + 1u];
  let around_ = F.jobs[3u * id.z + 2u];
  let n = i32(F.numbers.x);
  let square = i32(u32(job.x) & 3u);
  let sides = u32(job.x) >> 2u;
  let cell = job.w;
  let t = vec2i(id.xy) + vec2i(0, i32(job.y));
  let corner = vec2i(where_.xy);
  let i = corner + froth_wrap(t - corner, n);
  let first = u32(square * n);
  let own_ = 2u * ((first + u32(t.y)) * u32(n) + u32(t.x));
  // (Of what floats, which the wind pushes on; and of the water under it.)
  let floats = (vec2f(i) + 0.5) * cell;
  let z = floats + F.drift.xy;
  let way = F.wind.xy;
  let fixed_ = froth_dice(vec3u(bitcast<vec2u>(i), 991u + u32(square)));
  // How tightly the water is drawn together. (A crest is white on its front: what is asked
  // for is what it was a pace back.)
  let q = z - 1.5 * way;
  var packs = 0.0;
  var open = vec2f(0.0);
  var air: Blow;
  if (square < 2) {
    let v = packed_at((q - W.ridden.xy) * W.ridden.z);
    packs = v.x;
    open = clamp(v.yw, vec2f(0.0), vec2f(1.0, 2.0));
    air = blow_of(v.z);
  } else {
    let there = sea_place(q);
    air = sea_blow(q);
    open = sea_open(there);
    if (open.x > 0.0) { packs = packed_long(q, there, air, open.x); }
  }
  let had = atomicLoad(&frothState[own_]);
  let rest = atomicLoad(&frothState[own_ + 1u]);
  // (Its white is there twice: as it was, for others to read, and as it gets.)
  let kept = 8u * ((sides >> (u32(t.y) * ${BANDS}u / u32(n))) & 1u);
  let side = 8u - kept;
  var v = vec4f(f32((had >> kept) & 255u) / 255.0, vec3f(vec3u(had >> 16u, rest & 65535u, rest >> 16u)) / 65535.0);
  let before = vec2i(where_.zw);
  let new_ = around_.w < 0.0 || any(i < before) || any(i >= before + n);
  if (new_) {
    // A cell that was not there yet: as the square around this one has it, or as it is
    // with such a wind, old foam in some places and not in others.
    let on = dot(floats, way);
    let aside = dot(floats, vec2f(-way.y, way.x));
    v = open.x * froth_usual(air.wind) * vec4f(vec3f(1.0), exp(2.7 * gnoise(vec2f(aside / 24.0, on / 70.0)) + 1.8 * gnoise(vec2f(aside / 9.0, on / 30.0) + 7.0) - 0.55));
    let wider = floats / around_.z;
    if (around_.w > 0.0 && all(wider > around_.xy + 1.0) && all(wider < around_.xy + f32(n) - 1.0)) { v = textureSampleLevel(frothSeen, again, wider / f32(n), square + 1, 0.0); }
  }
  // (A wide cell in which a crest breaks is white only as far as that is thick.)
  let thick = max(${num(THICK)} * (air.wind - ${num(THIN)}), 0.5);
  let part = min((thick + ${num(SQUARES[0])}) / (thick + cell), 1.0);
  let sooner = ${sooner('cell','square')};
  var rate = 0.0;
  if (open.x > 0.0) {
    let made = sea_middling(air);
    if (made.x > 0.0) { packs += open.x * open.y * W.rise * made.x * packed_by(q, ${TILE.size.toFixed(1)}, 3); }
    // The first of the short waves ride on them, and are high where they are steep.
    var lively = F.wind.z;
    if (W.winds.w > 0.0) { lively = mix(W.lively[air.at].x, W.lively[air.at + 1u].x, air.part) / (1.0 + 0.3 * smoothstep(7.0, 16.0, air.wind)); }
    let long = air.level.z * W.rise;
    packs += 0.4 * lively * clamp(1.0 + 6.0 * packs, 0.4, 2.5) / sqrt(1.0 + 36.0 * long * long) * packed_by(z - 0.4 * way, ${WAVE_TILES[0].toFixed(1)}, 0);
    // A crest that breaks goes on breaking as long as it is steep: is the water behind it white
    // already? (Another place behind it each tenth of a second, or it would have straight edges.)
    let dice = froth_dice(vec3u(bitcast<vec2u>(i), 4u * u32(F.numbers.z + fixed_.y) + u32(square)));
    let c = vec2i(floor((floats - max(0.75 + 1.5 * dice.x, 0.7 * cell) * way + (2.4 * dice.y - 1.2) * vec2f(-way.y, way.x)) / cell));
    var white = select(0.0, v.x, square > 1);
    if (all(c >= corner) && all(c < corner + n)) {
      let u = froth_wrap(c, n);
      let there = 8u * ((sides >> (u32(u.y) * ${BANDS}u / u32(n))) & 1u);
      white = max(white, f32((atomicLoad(&frothState[2u * ((first + u32(u.y)) * u32(n) + u32(u.x))]) >> there) & 255u) / 255.0);
    }
    let least = mix(${num(BEGINS)} - sooner, ${num(GOES_ON)} - 0.6 * sooner, smoothstep(0.35, 0.7, white)) + ${num(LIGHT)} * (1.0 - smoothstep(10.0, 18.0, air.wind));
    rate = 12.0 * open.x * clamp((packs - least) / ${num(SOFT)}, 0.0, 1.0);
  }
  // Each comes out of the one before. (In a light wind no streaks are drawn out.)
  let dt = job.z;
  let loses = 1.0 / vec4f(${LASTS.map(v=>v.toFixed(1)).join(', ')});
  v.x = froth_goes(v.x, rate, loses.x, dt);
  v.y = froth_goes(v.y, 1.15 * part * v.x, loses.y, dt);
  v.z = froth_goes(v.z, 1.6 * part * v.x, loses.z, dt);
  v.w = froth_goes(v.w, ${num(DRAWS)} * max(air.wind - ${num(CALM)}, 0.0) * v.y, loses.w, dt);
  // (Rounded by the dice, so that what changes by less than a step in a frame does so too: up
  // or down, as often as it is nearer to the one or the other.)
  let up = froth_dice(vec3u(bitcast<vec2u>(i), 4u * u32(F.numbers.y) + u32(square))).z;
  let s = vec4u(clamp(floor(v * vec4f(255.0, vec3f(65535.0)) + up), vec4f(0.0), vec4f(255.0, vec3f(65535.0))));
  atomicStore(&frothState[own_], (s.x << side) | (select((had >> kept) & 255u, s.x, new_) << kept) | (s.y << 16u));
  atomicStore(&frothState[own_ + 1u], s.z | (s.w << 16u));
  // (Of its white is told only what is fresh: the crest that breaks, and not where it was.)
  textureStore(frothOut, t, square, froth_told(vec4f(part * smoothstep(0.45, 0.85, v.x), v.yzw), bitcast<vec2u>(i), u32(square)));
}
@compute @workgroup_size(8, 8)
fn shrink(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(frothOut);
  if (any(id.xy >= size)) { return; }
  let i = vec2i(id.xy) * 2;
  let k = i32(id.z);
  textureStore(frothOut, id.xy, k, froth_told(0.25 * (textureLoad(frothFiner, i, k, 0) + textureLoad(frothFiner, i + vec2i(1, 0), k, 0) + textureLoad(frothFiner, i + vec2i(0, 1), k, 0) + textureLoad(frothFiner, i + vec2i(1, 1), k, 0)), id.xy, 4u * size.x + id.z));
}
`

// What the numbers of the squares look like. (After noiseWgsl, windShareWgsl and webWgsl.)
const floatsWgsl=/* wgsl */`
// What of a pixel is white: how much of it (share), how thickly that lies there (thick, 0 to 2),
// how much of it a crest is throwing about right now (wild), and how full of bubbles the water
// under it is (air, as in \`Look\`).
struct Floats { share: f32, thick: f32, wild: f32, air: f32 }
// More in one place and less in another, never less than nothing, and on the whole the same.
// n: noise, much: how uneven, as long as a pixel sees that.
fn floats_uneven(n: f32, much: f32) -> f32 { return exp(much * (n / 0.33 - 0.5 * much)); }
// How much of a pixel lies under what covers such a share, where the net has the number n; and
// how thick it is there: the more the farther inside.
fn floats_where(share: f32, n: f32, hidden: f32) -> vec2f {
  if (share < 0.0003) { return vec2f(0.0); }
  let line = web_normal(share);
  return vec2f(web_below((1.007 * line - n) / sqrt(hidden + 0.0144)), mix(smoothstep(0.0, 1.2, (line - n) / sqrt(1.0 + hidden)), 0.35, hidden));
}
// v: what the squares say of the place z; packs: how tightly the waves draw the water together
// there; way: that of the wind.
fn floats_at(v: vec4f, packs: f32, z: vec2f, dx: vec2f, dy: vec2f, way: vec2f) -> Floats {
  let turn = mat2x2f(vec2f(-way.y, way.x), way);
  // (All in metres across the wind and along it.)
  let at = (z - W.foam.xy) * turn;
  let ax = dx * turn;
  let ay = dy * turn;
  let pixel = max(length(dx), length(dy));
  let sees = 1.0 / (1.0 + pixel * pixel / vec4f(20.0, 80.0, 4.0, 3.0));
  let cloud = clamp(v.z * (1.0 + 1.5 * sees.w * gnoise(at / vec2f(1.8, 3.4))), 0.0, 1.0);
  var f = Floats(0.0, 0.0, 0.0, 0.068 * pow(cloud, 0.6) + 0.09 * v.x);
  if (max(v.y, v.w) < 0.002) { return f; }
  // What floats does not shrink when the waves draw the water together: it covers more of it, on
  // their crests, and less in between.
  let drawn = clamp(1.0 + 1.2 * packs, 0.4, 2.4);
  // The threads of the lace are lace again, and the threads of those once more, down to flecks a
  // finger wide.
  let l = vec2f(1.1, 0.73);
  let l2 = 4.3 * l;
  let l3 = 4.3 * l2;
  let n = web_at(at * l, ax * l, ay * l, web_LACE);
  let h = web_hidden(ax * l, ay * l, web_LACE);
  let hf = web_hidden(ax * l2, ay * l2, web_LACE);
  let ht = web_hidden(ax * l3, ay * l3, web_LACE).x;
  var nf = vec4f(0.0);
  var nt = 0.0;
  if (hf.x < 0.98) { nf = web_plain(at * l2 + 3.7, ax * l2, ay * l2, web_LACE); }
  if (ht < 0.98) { nt = web_plain(at * l3 + 8.1, ax * l3, ay * l3, web_LACE).x; }
  let own = 0.76 * n.x + 0.52 * nf.x + 0.39 * nt;
  let hides = 0.578 * h.x + 0.27 * hf.x + 0.152 * ht;
  let much = min(v.y * drawn, 1.0);
  let lace = floats_where(min(much * mix(floats_uneven(gnoise(at / vec2f(5.0, 11.0)), 0.8 * sees.x), 1.0, much), 1.0) * 0.93, own, hides);
  var streak = vec2f(0.0);
  if (v.w > 0.004) {
    let far = vec2f(at.x + 4.0 * gnoise(at / vec2f(30.0, 70.0)), at.y) * 0.2 + 5.0;
    let threads = exp(-1.3 * web_at(far, ax * 0.2, ay * 0.2, web_STREAKS).y - 0.845 * (1.0 - web_hidden(ax * 0.2, ay * 0.2, web_STREAKS).y));
    let q = vec2f(at.x + 0.8 * gnoise(at / vec2f(3.0, 6.0)) + 0.25 * gnoise(at / vec2f(0.9, 1.8) + 3.0), at.y) * 0.75;
    let uneven = floats_uneven(gnoise(at / vec2f(6.5, 40.0)), 0.3 * sees.y) * floats_uneven(gnoise(at / vec2f(1.6, 6.0) + 5.0), 0.5 * sees.z);
    streak = floats_where(min(0.18 * v.w * drawn * uneven * threads, 0.5), 0.6 * web_at(q, ax * 0.75, ay * 0.75, web_STREAKS).y + 0.2 * n.x + 0.62 * nf.x + 0.46 * nt,
      0.36 * web_hidden(ax * 0.75, ay * 0.75, web_STREAKS).y + 0.04 * h.x + 0.385 * hf.x + 0.212 * ht);
  }
  f.share = 1.0 - (1.0 - lace.x) * (1.0 - streak.x);
  f.thick = 0.4 + 1.4 * (lace.x * lace.y + streak.x * streak.y) / max(lace.x + streak.x, 1e-4);
  // The crest itself is white all over, heaped up in lumps, and torn at its edges.
  if (v.x > 0.0003) {
    let whipped = web_below((1.05 * web_normal(0.998 * v.x) - 0.6 * own - 0.6 * n.z - 0.4 * nf.z) / sqrt(0.36 * hides + 0.36 * h.z + 0.16 * hf.z + 0.1));
    let all_ = 1.0 - (1.0 - f.share) * (1.0 - whipped);
    f.wild = whipped / max(all_, 1e-4);
    f.thick = mix(f.thick, clamp(1.35 - 0.5 * n.z - 0.45 * nf.z - 0.2 * own, 0.0, 2.0), f.wild);
    f.share = all_;
  }
  return f;
}
`
// The same for a material of three's, which binds nothing by itself: the net, and how far the wind
// has carried what floats, go from hand to hand. (After windShareWgsl.)
export const floatsByHandWgsl=noiseWgsl+(webWgsl(0)+floatsWgsl).replace(/^@group.*$/m,'').replaceAll('W.foam.xy','carried')
  .replace(/(fn )?\b(web_at|web_plain|floats_at)\(/g,(_,fn,name)=>{
    const more=name==='floats_at'
    return fn?`fn ${name}(web: texture_2d<f32>, smp: sampler, ${more?'carried: vec2f, ':''}`:`${name}(web, smp, ${more?'carried, ':''}`
  })

// What reads it in the picture (after noiseWgsl, seaMapsWgsl and webWgsl). binding: that of the squares;
// \`W.squares\` says where each lies: its middle, metres to its edge, one over its width; and
// \`W.foam\` how far the wind has carried it (x y), whether there is any (z).
export const readFrothWgsl=binding=>/* wgsl */`
@group(0) @binding(${binding}) var froth: texture_2d_array<f32>;
${usualWgsl}// Farther off than any square reaches nobody knows where a crest breaks. There whitecaps come and
// go where they like, each for some seconds, as many as there are in such a wind.
fn froth_far(q: vec2f, dx: vec2f, dy: vec2f, wind: f32) -> vec4f {
  var v = froth_usual(wind);
  let cells = 0.11;
  let hides = web_hidden(dx * cells, dy * cells, web_LACE);
  if (v.y < 0.0006 || hides.x > 0.93) { return v; }
  let hidden = 0.56 * hides.z + 0.44 * hides.x;
  var white = vec2f(0.0);
  for (var j = 0; j < 2; j++) {
    let when = S.clock.w / 5.0 + 0.5 * f32(j);
    let slot = floor(when);
    let share = 1.0 - abs(2.0 * (when - slot) - 1.0);
    let n = web_at(q * cells + vec2f(5.7, 9.1) * (slot % 97.0) + 31.0 * f32(j), dx * cells, dy * cells, web_LACE);
    let own = 0.75 * n.z + 0.66 * n.x;
    white += vec2f(web_cover(share * v.x, own, hidden, 0.35), web_cover(share * v.y, own, hidden, 0.9));
  }
  return vec4f(white, v.zw);
}
// What of W is fresh, F, B and O for the water that belongs at z, for a pixel that covers so much
// of it. wind: m/s there, for what lies farther off than any square. torn: a wide cell knows no more than how
// much of it is white, and seen by itself it would be a blot; but white water is as torn at its
// edges out there as it is near the eye, and so it is drawn, as much of it as the cell has.
fn froth_read(z: vec2f, dx: vec2f, dy: vec2f, wind: f32, torn: bool) -> vec4f {
  let q = z - W.foam.xy;
  var sum = vec4f(0.0);
  var left = 1.0;
  for (var k = 0; k < 4 && left > 0.002; k++) {
    let s = W.squares[k];
    let d = abs(q - s.xy) / s.z;
    let share = left * (1.0 - smoothstep(0.85, 1.0, max(d.x, d.y)));
    if (share <= 0.0) { continue; }
    var v = textureSampleGrad(froth, smp, q * s.w, k, dx * s.w, dy * s.w);
    if (torn && k > 0 && v.x + v.y > 0.004) {
      let cells = s.w * f32(textureDimensions(froth).x);
      let hides = web_hidden(dx * cells, dy * cells, web_LACE);
      if (hides.x < 0.98) {
        let n = web_at(q * cells, dx * cells, dy * cells, web_LACE);
        let own = 0.75 * n.z + 0.66 * n.x;
        let hidden = 0.56 * hides.z + 0.44 * hides.x;
        v.x = web_cover(v.x, own, hidden, 0.35);
        v.y = web_cover(v.y, own, hidden, 0.9);
      }
    }
    sum += share * v;
    left -= share;
  }
  if (left <= 0.002) { return sum; }
  if (torn) { return sum + left * froth_far(q, dx, dy, wind); }
  return sum + left * froth_usual(wind);
}
fn froth_at(z: vec2f, dx: vec2f, dy: vec2f, wind: f32) -> vec4f { return froth_read(z, dx, dy, wind, true); }
${floatsWgsl}`
