// The wind's waves as compute shaders (wind-waves.js explains them): a
// spectrum over wave number, moved on in time, turned into a surface by an
// inverse Fourier transform of 256 x 256, and leaned together so that crests
// are sharp and troughs are flat, as gravity waves are. Three tiles share
// one buffer; every pass handles one line of one tile in a workgroup. A sea has a fourth,
// whose waves everybody knows (sea-tile.js): bands says how high they go in the wind at
// the eye, each length by itself. keeps: 1 where a place remembers the crests that went
// through it, 0 where whitecaps.js does. first: the tile that is worked out first. chop: how
// far the crests of each tile lean together, 1 as in nature; bow: how many metres they lean on
// with the wind for each metre they stand high: it pushes them, so their fronts are steeper
// than their backs, and more so the harder it blows.
import {TILE,BANDS} from './sea-tile.js'
export const WIND_FIELDS={
  dir:'vec2f',kp:'f32',cp:'f32',
  ap:'f32',am:'f32',peak:'f32',wide:'f32',
  age:'f32',drag:'f32',time:'f32',chop:'vec4f',bow:'vec4f',
  tile:'vec4f',low:'vec4f',high:'vec4f',
  seconds:'f32',fades:'f32',round:'vec2f',keeps:'f32',first:'u32',bands:'array<vec4f,8>'
}
// How much of a crest's packing (a share of the water's weight) a place
// forgets in a second, and how much it remembers on average for that, of
// what is usual for the waves of the first and of the second tile.
export const FADES=.015,KEPT=[1.32,1.68]
// How large a patch of wind is, along its way and across it, metres, and how
// many ways there are for them to lie.
export const GUSTS=[380,134],WAYS=24
// The wind that begins to draw floating foam into rows, m/s, the one that has done it, and
// how much then lies in them.
export const ROWS={from:12.5,to:19,lie:.4}
// Places around one that 'crests' takes the mean of: [x, z, weight], about a
// bell curve one wide.
export const AROUND=[[0,0,1],...Array.from({length:6},(_,i)=>[1.1*Math.cos(i*Math.PI/3),1.1*Math.sin(i*Math.PI/3),.55]),...Array.from({length:8},(_,i)=>[2.1*Math.cos((i+.5)*Math.PI/4),2.1*Math.sin((i+.5)*Math.PI/4),.2])]
export const windWgsl=/* wgsl */`
const N = 256u;
const TURN = 6.2831853;
const G = 9.81;
const KM = 370.0;
@group(0) @binding(0) var<uniform> W: Wind;
@group(0) @binding(1) var<storage, read> dice: array<vec2f>;
@group(0) @binding(2) var<storage, read_write> start: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> lines: array<vec4f>;
@group(0) @binding(4) var fieldsA: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(5) var fieldsB: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(6) var smp: sampler;
@group(0) @binding(7) var heights: texture_2d_array<f32>;
@group(0) @binding(8) var leans: texture_2d_array<f32>;
@group(0) @binding(9) var before: texture_2d_array<f32>;
@group(0) @binding(10) var waves: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(11) var mipIn: texture_2d_array<f32>;
@group(0) @binding(12) var mipOut: texture_storage_2d_array<rgba16float, write>;

fn number(x: u32) -> f32 { return f32(x) - select(0.0, f32(N), x >= N / 2u); }
fn celerity(k: f32) -> f32 { return sqrt(G / k * (1.0 + (k / KM) * (k / KM))); }

// ---- the spectrum, once for each wind
fn spectrum(k: vec2f) -> f32 {
  let n = length(k);
  let c = celerity(n);
  let r = sqrt(n / W.kp);
  let far = exp(-1.25 * (W.kp / n) * (W.kp / n));
  let bump = pow(W.peak, exp(-(r - 1.0) * (r - 1.0) / (2.0 * W.wide * W.wide)));
  let long = 0.5 * W.ap * W.cp / c * far * bump * exp(-W.age / 3.1622777 * (r - 1.0));
  let short = 0.5 * W.am * 0.23 / c * far * exp(-0.25 * (n / KM - 1.0) * (n / KM - 1.0));
  // Long waves run with the wind, short ones every way; none against it.
  let spread = tanh(0.1733 + 4.0 * pow(c / W.cp, 2.5) + 0.13 * W.drag / 0.23 * pow(0.23 / c, 2.5));
  let along = dot(k / n, W.dir);
  let ways = (1.0 + spread * (2.0 * along * along - 1.0)) / TURN * (1.0 + tanh(4.0 * along));
  return (long + short) / (n * n * n * n) * ways;
}
@compute @workgroup_size(8, 8)
fn grow(@builtin(global_invocation_id) id: vec3u) {
  let step = TURN / W.tile[id.z];
  let k = vec2f(number(id.x), number(id.y)) * step;
  let n = length(k);
  var out = vec4f(0.0);
  if (n >= W.low[id.z] && n < W.high[id.z]) {
    let base = id.z * N * N;
    let there = ((N - id.y) % N) * N + (N - id.x) % N;
    let a = dice[base + id.y * N + id.x] * 0.5 * step * sqrt(spectrum(k));
    let b = dice[base + there] * 0.5 * step * sqrt(spectrum(-k));
    out = vec4f(a, b.x, -b.y);
  }
  start[id.z * N * N + id.y * N + id.x] = out;
}

// ---- transforms: radix 4, in place, four complex numbers side by side
var<workgroup> a: array<vec4f, 256>;
var<workgroup> b: array<vec4f, 256>;
fn digits(x: u32) -> u32 { return ((x & 3u) << 6u) | ((x & 12u) << 2u) | ((x & 48u) >> 2u) | ((x & 192u) >> 6u); }
fn turned(v: vec4f, w: vec2f) -> vec4f { return vec4f(v.x * w.x - v.y * w.y, v.x * w.y + v.y * w.x, v.z * w.x - v.w * w.y, v.z * w.y + v.w * w.x); }
fn quarter(v: vec4f) -> vec4f { return vec4f(-v.y, v.x, -v.w, v.z); }
fn butterfly(l: u32, m: u32) {
  let p = l % m;
  let i = (l / m) * 4u * m + p;
  let t = TURN * f32(p) / f32(4u * m);
  let w1 = vec2f(cos(t), sin(t));
  let w2 = vec2f(cos(2.0 * t), sin(2.0 * t));
  let w3 = vec2f(cos(3.0 * t), sin(3.0 * t));
  {
    let x0 = a[i];
    let x1 = turned(a[i + m], w1);
    let x2 = turned(a[i + 2u * m], w2);
    let x3 = turned(a[i + 3u * m], w3);
    let s0 = x0 + x2;
    let s1 = x0 - x2;
    let s2 = x1 + x3;
    let s3 = quarter(x1 - x3);
    a[i] = s0 + s2;
    a[i + m] = s1 + s3;
    a[i + 2u * m] = s0 - s2;
    a[i + 3u * m] = s1 - s3;
  }
  {
    let x0 = b[i];
    let x1 = turned(b[i + m], w1);
    let x2 = turned(b[i + 2u * m], w2);
    let x3 = turned(b[i + 3u * m], w3);
    let s0 = x0 + x2;
    let s1 = x0 - x2;
    let s2 = x1 + x3;
    let s3 = quarter(x1 - x3);
    b[i] = s0 + s2;
    b[i + m] = s1 + s3;
    b[i + 2u * m] = s0 - s2;
    b[i + 3u * m] = s1 - s3;
  }
}
fn times(v: vec2f, w: vec2f) -> vec2f { return vec2f(v.x * w.x - v.y * w.y, v.x * w.y + v.y * w.x); }

@compute @workgroup_size(64)
fn rows(@builtin(workgroup_id) line: vec3u, @builtin(local_invocation_index) l: u32) {
  let y = line.x;
  let c = line.y + W.first;
  let step = TURN / W.tile[c];
  let base = (c * N + y) * N;
  for (var q = 0u; q < 4u; q++) {
    let x = l * 4u + q;
    let h0 = start[base + x];
    let to = digits(x);
    if (all(h0 == vec4f(0.0))) { a[to] = vec4f(0.0); b[to] = vec4f(0.0); continue; }
    let k = vec2f(number(x), number(y)) * step;
    let n = length(k);
    // All frequencies are whole turns in ten minutes, so that time can wrap.
    let beat = TURN / 600.0;
    let omega = round(n * celerity(n) / beat) * beat;
    let t = omega * W.time;
    let e = vec2f(cos(t), -sin(t));
    var h = times(h0.xy, e) + times(h0.zw, vec2f(e.x, -e.y));
    if (c == 3u) { h *= W.bands[u32(clamp((log(n / step) - ${BANDS[0].toFixed(7)}) * ${BANDS[1].toFixed(7)}, 0.0, ${(TILE.bands-1).toFixed(1)}))].x; }
    let u = k / n;
    // Height and lean along x; lean along z and its shear; the two slopes;
    // how much the leaning packs the surface along x and z.
    a[to] = vec4f(h * (1.0 - u.x), times(h, vec2f(0.0, u.y * (1.0 - k.x))));
    b[to] = vec4f(times(h, vec2f(-k.y, k.x)), times(h, -vec2f(k.x * u.x, k.y * u.y)));
  }
  workgroupBarrier();
  butterfly(l, 1u); workgroupBarrier();
  butterfly(l, 4u); workgroupBarrier();
  butterfly(l, 16u); workgroupBarrier();
  butterfly(l, 64u); workgroupBarrier();
  for (var q = 0u; q < 4u; q++) {
    let x = l * 4u + q;
    lines[2u * (base + x)] = a[x];
    lines[2u * (base + x) + 1u] = b[x];
  }
}
@compute @workgroup_size(64)
fn columns(@builtin(workgroup_id) line: vec3u, @builtin(local_invocation_index) l: u32) {
  let x = line.x;
  let c = line.y + W.first;
  let base = c * N * N + x;
  for (var q = 0u; q < 4u; q++) {
    let y = l * 4u + q;
    a[digits(y)] = lines[2u * (base + y * N)];
    b[digits(y)] = lines[2u * (base + y * N) + 1u];
  }
  workgroupBarrier();
  butterfly(l, 1u); workgroupBarrier();
  butterfly(l, 4u); workgroupBarrier();
  butterfly(l, 16u); workgroupBarrier();
  butterfly(l, 64u); workgroupBarrier();
  for (var q = 0u; q < 4u; q++) {
    let y = l * 4u + q;
    textureStore(fieldsA, vec2u(x, y), c, a[y]);
    textureStore(fieldsB, vec2u(x, y), c, b[y]);
  }
}

// ---- crests lean together: what stands over this place now?
@compute @workgroup_size(8, 8)
fn crests(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec2f(id.xy) + 0.5) / f32(N);
  let c = i32(id.z + W.first);
  let size = W.tile[c];
  let chop = W.chop[c];
  let bow = W.bow[c] * W.dir;
  var q = p;
  for (var i = 0; i < select(4, 6, W.bow[c] > 0.0); i++) { let t = textureSampleLevel(heights, smp, q, c, 0.0); q = p - (chop * t.yz + t.x * bow) / size; }
  let h = textureSampleLevel(heights, smp, q, c, 0.0);
  let s = textureSampleLevel(leans, smp, q, c, 0.0);
  // (How the place changes with where its water belongs, and what is steep there is here.)
  let x = 1.0 + chop * s.z + bow.x * s.x;
  let z = 1.0 + chop * s.w + bow.y * s.y;
  let xz = chop * h.w + bow.x * s.y;
  let zx = chop * h.w + bow.y * s.x;
  let fold = x * z - xz * zx;
  let slope = vec2f(s.x * z - s.y * zx, s.y * x - s.x * xz) / max(fold, 0.3);
  // How fast the water in a crest falls, against its own weight: where that is
  // too much the crest breaks ('water_caps'). What it leaves floats for a
  // while, so this place remembers the crests that went through it.
  // (The harder it blows the longer are the waves that break, and the more
  // each of its white crests is one piece: 'round' metres along the crest and
  // across it count together there.)
  var packed = s.z + s.w;
  if (c == 0 && W.round.x > 0.0) {
    let across = vec2f(-W.dir.y, W.dir.x) * W.round.x / size;
    let along = W.dir * W.round.y / size;
    packed *= ${(1/5.9).toFixed(5)};
    for (var k = 0; k < 14; k++) {
      let o = around[k];
      let t = textureSampleLevel(leans, smp, q + o.x * across + o.y * along, c, 0.0);
      packed += o.z * (t.z + t.w);
    }
  }
  if (W.keeps > 0.0) { packed = min(packed, W.seconds * W.fades - textureLoad(before, id.xy, c, 0).w); }
  textureStore(waves, id.xy, c, vec4f(h.x, clamp(slope, vec2f(-1.6), vec2f(1.6)), -packed));
  // (Of the waves that a boat rides on one asks too which water is over a place now: how
  // many metres on it belongs, and how much it is drawn together there.)
  if (c == 3) { textureStore(waves, id.xy, 4, vec4f((q - p) * size, -s.z - s.w, 0.0)); }
}
const around = array<vec3f, 14>(${AROUND.slice(1).map(o=>`vec3f(${o[0].toFixed(5)}, ${o[1].toFixed(5)}, ${(o[2]/5.9).toFixed(5)})`).join(', ')});
@compute @workgroup_size(8, 8)
fn reduce(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(mipOut).x;
  if (any(id.xy >= vec2u(size))) { return; }
  let i = id.xy * 2u;
  let c = i32(id.z + W.first);
  textureStore(mipOut, id.xy, c, 0.25 * (textureLoad(mipIn, i, c, 0) + textureLoad(mipIn, i + vec2u(1u, 0u), c, 0) + textureLoad(mipIn, i + vec2u(0u, 1u), c, 0) + textureLoad(mipIn, i + vec2u(1u, 1u), c, 0)));
}
`

// Material side. Every tile holds the waves of the open water; 'gain' says
// how much of each this place gets ('water_waves_gain': what the wind raises
// there, and what running water stirs up by itself). 'water_waves_lift' is
// their height for a corner of the mesh. Where the water runs its waves go with
// it, in the two phases of the foam's pattern: 'drift' (metres) and the
// weight of the second one. Returns slope x, z and the variance of what is
// too small to see.
export const windShareWgsl=/* wgsl */`
// A tile laid down again and again shows, most of all in the glitter of the
// sun. So the water is cut into patches about a tile wide, and each takes its
// waves from another place of the tile. Along their borders two or three
// patches go over into each other; waves that know nothing of each other add
// up by their squares.
struct Patches { base: vec2i, far: i32, share: vec3f }
fn ww_patches(q: vec2f) -> Patches {
  let s = vec2f(q.x - 0.57735027 * q.y, 1.1547005 * q.y);
  let i = floor(s);
  let f = s - i;
  let far = f.x + f.y > 1.0;
  let w = select(vec3f(1.0 - f.x - f.y, f.x, f.y), vec3f(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x), far);
  let near = max(w - max(w.x, max(w.y, w.z)) + 0.17, vec3f(0.0));
  return Patches(vec2i(i), select(0, 1, far), near / length(near));
}
// The place of the tile where patch k (0 to 2) begins.
fn ww_shift(o: Patches, k: i32) -> vec2f {
  let v = vec2u((o.base + select(vec2i(2 - k, k - 1), vec2i(o.far), k == 0)) & vec2i(1023));
  var h = v.x * 374761393u + v.y * 668265263u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h = h ^ (h >> 16u);
  return vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65536.0;
}
fn ww_dice(i: vec2i) -> f32 { return ww_dice_of(i, 63); }
// (after: the pattern is the same again after so many cells and one.)
fn ww_dice_of(i: vec2i, after: i32) -> f32 {
  let q = vec2u(i & vec2i(after));
  var h = q.x * 374761393u + q.y * 668265263u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return f32((h ^ (h >> 16u)) & 0xffffu) / 32767.5 - 1.0;
}
fn ww_patch(p: vec2f) -> f32 { return ww_patch_of(p, 63); }
fn ww_patch_of(p: vec2f, after: i32) -> f32 {
  let i = vec2i(floor(p));
  let f = p - floor(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(ww_dice_of(i, after), ww_dice_of(i + vec2i(1, 0), after), u.x), mix(ww_dice_of(i + vec2i(0, 1), after), ww_dice_of(i + vec2i(1, 1), after), u.x), u.y);
}
// The wind presses on the water in patches that travel with it, and between
// them the water is smooth: gusts, and one side of a bay unlike the other.
// They are drawn out along its way. Each of ${WAYS} ways has patches of its own, and those
// never turn: while the wind turns, the ones of one way fade and the ones of the next
// come. (Turned with it they would sweep sideways over a far lake, faster than any
// wind.) So whoever knows the wind of a world, and how far it has blown, has the same.
// gust: the way it blows (gustWay in wind-waves.js); how strong they are; how many metres
// they have come along x and z.
// Each of the five sizes lies turned to the others by an angle that takes whole patches
// to whole ones, and all start anew after 1024. From high up, where one sees hundreds
// of them in the glint of the sun, none of them shows its grid.
fn ww_lean(i: vec2i, after: i32) -> vec2f {
  let q = vec2u(i & vec2i(after));
  var h = q.x * 374761393u + q.y * 668265263u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h = h ^ (h >> 16u);
  return vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 32767.5 - 1.0;
}
fn ww_hills(p: vec2f, after: i32) -> f32 {
  let i = vec2i(floor(p));
  let f = p - floor(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(dot(ww_lean(i, after), f), dot(ww_lean(i + vec2i(1, 0), after), f - vec2f(1.0, 0.0)), u.x),
             mix(dot(ww_lean(i + vec2i(0, 1), after), f - vec2f(0.0, 1.0)), dot(ww_lean(i + vec2i(1, 1), after), f - 1.0), u.x), u.y);
}
fn ww_gusts(p: vec2f, come: vec2f, way: f32) -> f32 {
  let angle = way * ${(2*Math.PI/WAYS).toFixed(9)};
  let along = vec2f(cos(angle), sin(angle));
  let aside = vec2f(-along.y, along.x);
  let size = vec2f(${GUSTS.map(v=>v.toFixed(1)).join(', ')});
  let q = vec2f(dot(p, along), dot(p, aside)) / size - 1024.0 * fract(vec2f(dot(come, along), dot(come, aside)) / size / 1024.0) + vec2f(37.0, 11.0) * way;
  return ww_hills(vec2f(2.0 * q.x + q.y, 2.0 * q.y - q.x), 1023)
    + 0.6 * ww_hills(vec2f(3.0 * q.x - 4.0 * q.y, 4.0 * q.x + 3.0 * q.y) + vec2f(17.0, 5.0), 1023)
    + 0.4 * ww_hills(vec2f(11.0 * q.x - 2.0 * q.y, 2.0 * q.x + 11.0 * q.y) + vec2f(5.0, 11.0), 1023)
    + 0.7 * ww_hills(0.5 * vec2f(q.x + q.y, q.y - q.x) + vec2f(3.0, 9.0), 511)
    + 0.6 * ww_hills(0.0625 * vec2f(2.0 * q.x - q.y, 2.0 * q.y + q.x) + vec2f(7.0, 2.0), 63);
}
fn water_gust(p: vec2f, gust: vec4f) -> f32 {
  let way = floor(gust.x);
  let next = smoothstep(0.25, 0.75, gust.x - way);
  var hills = 0.0;
  if (next < 1.0) { hills = ww_gusts(p, gust.zw, way) * (1.0 - next); }
  if (next > 0.0) { hills += ww_gusts(p, gust.zw, (way + 1.0) % ${WAYS}.0) * next; }
  // (Two that are half there each are together less than a whole one.)
  let v = 0.78 + gust.y * 2.35 * hills / length(vec2f(next, 1.0 - next));
  // (Nowhere none at all: from high up that was a hole with sharp edges in the glint.)
  return 0.32 + 0.44 * (v + sqrt(v * v + 0.06));
}
// How fast a current is that stirs the water up. That of a wave goes to and
// fro with it and stirs up nothing, unless it is shallow. tide: the level of
// the sea above the datum, and how high its waves are (0: there are none).
fn water_runs(speed: f32, depth: f32, level: f32, tide: vec2f) -> f32 {
  if (tide.y <= 0.0) { return speed; }
  return speed * (1.0 - smoothstep(0.35, 1.5, depth) * smoothstep(1.5, 1.0, abs(level - tide.x) / (0.3 + tide.y)));
}
// Where a world has a sea the tiles hold what the wind raised on that. Over a lake it blew for
// some hundred metres: inland says how much of the waves of the first two tiles there is on
// one (wind-waves.js), and how deep it has to be for them. tide: as above. In the last
// place of what it returns: 1 on a sea, and on a lake less than nothing by that depth.
fn water_blown(blur: mat4x4f, level: f32, tide: vec2f, inland: vec4f) -> mat4x4f {
  if (tide.y <= 0.0) { return blur; }
  let away = smoothstep(1.0, 1.5, abs(level - tide.x) / (0.3 + tide.y));
  var b = blur;
  b[0].x *= mix(1.0, inland.x, away);
  b[1].x *= mix(1.0, inland.y, away);
  b[3].w = mix(1.0, -inland.z, away);
  return b;
}
// What is left of a lake's small waves runs up its shore and drops back: its waterline comes and
// goes, by a finger's breadth in a breeze and by a pace in a storm, and not all along it at once.
// lap: how high they get, how far on in its turn the longer one of two is and how far
// the shorter, and how far the groups that they come in have gone (wind-waves.js).
fn water_lap_turn(p: vec2f, lap: vec4f) -> f32 { return lap.y + 5.0 * ww_patch(p / 2.6) + 1.2 * ww_patch(p / 1.1 + 3.7); }
// By how much the water stands higher at p for that.
fn water_laps(p: vec2f, lap: vec4f) -> f32 {
  let a = water_lap_turn(p, lap);
  let b = lap.z + 6.0 * ww_patch(p / 1.7 + 9.1);
  let crowd = 0.7 + 0.5 * ww_patch(p / 5.2 + vec2f(lap.w, -lap.w));
  // (Up fast, and back slowly.)
  return lap.x * crowd * (0.7 * sin(a + 0.6 * sin(a)) + 0.3 * sin(b));
}
// The foam of it. Each time other places get white, while the water rises, and what is left there
// goes little by little until the next time but one. at: where the water that is at p now
// lies at rest.
fn water_lap_foam(p: vec2f, at: vec2f, lap: vec4f) -> f32 {
  // (Whole where the water is lowest.)
  let turns = water_lap_turn(p, lap) / 6.2831853 + 0.25;
  let n = floor(turns);
  let t = turns - n;
  return smoothstep(0.02, 0.2, t) * exp(-1.6 * t) * water_lap_patch(at, n) + smoothstep(1.0, 0.6, t) * exp(-1.6 * (t + 1.0)) * water_lap_patch(at, n - 1.0);
}
fn water_lap_patch(at: vec2f, n: f32) -> f32 {
  // (They are counted to 64: wind-waves.js.)
  let k = n - 64.0 * floor(n / 64.0);
  return max(0.45 + 0.6 * ww_patch(at / 0.7 + k * vec2f(3.7, -2.9)) + 0.45 * ww_patch(at / 2.3 + k * vec2f(-1.3, 4.1)), 0.0);
}
// Where they do: in still water that is no sea, close to its edge and beyond.
fn water_lapped(depth: f32, speed: f32, level: f32, tide: vec2f) -> f32 {
  var there = smoothstep(0.35, 0.02, depth) * smoothstep(0.2, 0.05, speed);
  if (tide.y > 0.0) { there *= smoothstep(1.0, 1.5, abs(level - tide.x) / (0.3 + tide.y)); }
  return there;
}
// How much there is of the longest of the small waves over a bed so far down. A lake's keep their
// height until it is little more than that deep. The sea's make way for its surf farther
// out. shoal: the last place of 'water_blown'.
fn water_deep_enough(room: f32, shoal: f32) -> f32 { return select(smoothstep(0.1, 1.2, room), smoothstep(0.0, max(-shoal, 0.12), room), shoal <= 0.0); }
// A wave much longer than the water is deep cannot stand in it. made: how
// much of the waves that a current stirs up something else makes already.
// Air slower than a metre or two a second slides over the water without
// raising a ripple, so in a light breeze only its gusts roughen it, and
// between them it is glass. A current by itself makes waves of decimetres:
// water runs clear and bent, not chopped, until it is churned or so deep
// and fast that its eddies come up through it (ripple-wgsl.js).
// Churned water is chopped all over, down to a finger's width, as no wind
// chops it: what comes up in it stands as steep as it is wide.
// (And what runs is a river: no wind has so far to blow over one that it raises waves of
// some metres there. The sea runs to and fro.)
fn water_waves_gain(room: f32, depth: f32, speed: f32, turbulence: f32, made: vec2f, wind: f32, rough: vec4f, blur: mat4x4f) -> vec4f {
  let swift = speed / sqrt(9.81 * max(depth, 0.03));
  let churned = vec2f(0.1, 0.17) * smoothstep(0.05, 1.0, turbulence);
  let running = 0.085 * smoothstep(0.25, 1.1, swift) * smoothstep(0.12, 0.8, speed) + 0.04 * smoothstep(0.05, 0.7, speed)
              + 0.34 * smoothstep(0.15, 0.5, 0.14 * speed / pow(max(depth, 0.05), 1.0 / 6.0)) * smoothstep(0.2, 0.8, depth);
  // A thin sheet that runs is ruffled all over, a finger wide and less.
  let sheet = 0.075 * smoothstep(0.14, 0.03, depth) * smoothstep(0.15, 0.6, speed);
  let own = (churned + vec2f(0.5, 0.3) * running * (1.0 - made) + vec2f(0.0, sheet)) / max(rough.yz, vec2f(1e-4));
  let raised = wind * smoothstep(vec3f(0.3, 0.6, 1.4), vec3f(1.6, 2.2, 3.6), vec3f(wind * rough.w));
  let far = 1.0 - (1.0 - max(blur[3].w, 0.0)) * smoothstep(0.08, 0.35, speed);
  return vec4f(blur[0].x * wind * water_deep_enough(room, blur[3].w) * far, (blur[1].x * raised.x + own.x) * smoothstep(0.0, 0.13, room), (blur[2].x * raised.y + own.y) * smoothstep(0.0, 0.02, room), raised.z);
}
`
export const readWindWgsl=windShareWgsl+/* wgsl */`
// How much the slopes vary that were told, both ways together.
var<private> ww_spread: f32;
// What the crests of this place were packed like, the variance of what of that
// is too small to see, and how much of it is a crest that stands here now.
var<private> ww_packed: f32;
var<private> ww_hidden: f32;
var<private> ww_fresh: f32;
var<private> ww_kept: f32;
// The way of the wind, where the caller wants to know what breaks; or nothing.
var<private> ww_way: vec2f;
// Where the long waves of a sea carry the water to and fro p is where that belongs which is
// here now, and the caller says before: how many metres on from here that is (x y), how
// tightly they have drawn it together (z), and how much of all this is told here (w). And how
// much of the open sea it is, with the variance of how tightly they draw it together there.
var<private> ww_ride: vec4f;
var<private> ww_open: vec2f;
// How the waves lean here that the caller draws himself, for the ripples that ride on them.
var<private> ww_under: vec2f;
// How high the first tile stands there and how steep it is, for whoever asks where that
// carries the water (whitecaps-wgsl.js).
var<private> ww_first: vec3f;
// Waves of some metres that ride on such long ones get high and steep where the water is
// drawn together, on their crests, and lie down where it is drawn apart; and what is shorter
// still does the same on both. (As much as makes the crests of a gale as rough as those in
// photographs. Longuet-Higgins and Stewart, J. Fluid Mech. 8 (1960), say why.)
fn ww_grows(packs: f32) -> f32 { return clamp(1.0 + 6.0 * packs, 0.4, 2.5); }
fn ww_finer(packs: f32) -> f32 { return clamp(1.0 + 2.5 * packs, 0.6, 2.5); }
// Ripples are not strewn evenly over the waves that carry them. They come up where one leans
// towards its lee, below its crest, and its back is smooth: so they lie in patches, and those
// in patches again, and the sun's glitter with them. (Half of a wave leans to the lee and half
// away: their mean stays. Cox and Munk, J. Opt. Soc. Am. 44 (1954), found the slopes of the
// sea askew by that.) Told are the slope of what carries them and the way of the wind.
// (However steep that is, the one side never gets as smooth as glass: in a gale the patches
// would end in straight, hard edges.)
fn ww_lee(slope: vec2f, way: vec2f) -> f32 { let y = 12.0 * dot(slope, way); return 1.0 - 0.6 * y / sqrt(1.0 + y * y); }
// How much of the way with the water those go that are shorter than all these: they come up
// anew before a crest has gone by.
const ww_ALONG = 0.4;
fn water_waves(waves: texture_2d_array<f32>, smp: sampler, p: vec2f, dx: vec2f, dy: vec2f, gain: vec4f, drift: vec4f, weightB: f32,
               tiles: vec4f, rough: vec4f, blur: mat4x4f, fine: f32, creep: vec2f, ruffled: f32, open: bool) -> vec4f {
  var slope = vec2f(0.0);
  var hidden = 0.0;
  ww_spread = 0.0;
  ww_first = vec3f(0.0);
  ww_packed = 0.0;
  ww_hidden = 0.0;
  ww_fresh = 0.2;
  ww_kept = 0.0;
  // How tightly the first tile packs against how steep it is, and how much the
  // second has a hand in it.
  let tight = blur[1].w * rough.x;
  // The current draws the pattern out: a pixel covers more of it than of the water.
  let least = 4.0 * max(length(dx), length(dy));
  let sx = clamp(wr_driftX * dx.x + wr_driftZ * dx.y, vec4f(-least), vec4f(least));
  let sy = clamp(wr_driftX * dy.x + wr_driftZ * dy.y, vec4f(-least), vec4f(least));
  let ax = dx - sx.xy;
  let ay = dy - sy.xy;
  let bx = dx - sx.zw;
  let by = dy - sy.zw;
  let wide = mix(length(ax), length(bx), weightB);
  let tall = mix(length(ay), length(by), weightB);
  // The sampler takes up to eight samples along the long side of a pixel.
  let foot = max(min(wide, tall), max(wide, tall) / 8.0);
  let apart = length(drift.xy - drift.zw);
  // In the surf of a sea the water runs to and fro so hard that what it
  // carries is drawn out into swirls within a second. Waves are not carried
  // off like dye, they come up anew: there they keep to their place.
  let torn = select(0.0, smoothstep(0.3, 0.8, mix(length(vec4f(wr_driftX.xy, wr_driftZ.xy)), length(vec4f(wr_driftX.zw, wr_driftZ.zw)), weightB)), open);
  // (Where nobody remembers crests their mean is nothing.)
  let mean = vec2f(${KEPT.join(', ')}) * (1.0 - max(blur[3].w, 0.0));
  // What rides on the long waves: how tightly the first tile draws the water together too,
  // and how far it carries it.
  var tight_ = 0.0;
  var on = 0.6 * ww_ride.xy;
  var lee = ww_lee(ww_under, ww_way);
  for (var c = 0; c < 4; c++) {
    // The finest ripples are the third tile once more, at a seventh of its size.
    let l = min(c, 2);
    var g = pick4(gain, c);
    // (What ruffles a film that runs, ruffled, is no longer than these.)
    if (c == 3) { g = sqrt(g * g * blur[3].x * blur[3].x + ruffled / max(rough.z * rough.z, 1e-8)); }
    if (g <= 0.0) { continue; }
    let size = pick4(tiles, c);
    let fades = pick_column(blur, c);
    var drawn = 1.0;
    if (ww_open.x > 0.0) {
      let packs = ww_ride.z + tight_;
      let steeper = 1.0 / (1.0 - clamp(packs, -0.5, 0.55));
      if (c == 0) {
        g *= 1.0 + ww_ride.w * (ww_grows(packs) / sqrt(1.0 + 26.0 * ww_open.y) * steeper - 1.0);
        drawn = steeper;
      } else {
        // (Where nobody tells which water it is they are as rough as elsewhere on average.)
        let usual = sqrt(1.0 + 6.0 * (ww_open.y + gain.x * gain.x * rough.x * rough.x));
        g *= 1.0 + ww_ride.w * (ww_finer(packs) * steeper - 1.0) + (ww_open.x - ww_ride.w) * (usual - 1.0);
        drawn = 1.0 / (1.0 - ww_ALONG * clamp(packs, -0.5, 0.55));
      }
    }
    if (c >= 2) { g *= sqrt(lee); }
    let rises = g * pick4(rough, l);
    let texels = max(foot * drawn * 256.0 / size, 1e-4);
    let gone = clamp((log2(texels) - fades.y) / (fades.z - fades.y), 0.0, 1.0);
    let own = rises * rises;
    hidden += own * gone;
    ww_spread += own * (1.0 - gone);
    // (Of what they remember the longer pieces outlast the waves themselves.
    // Shorter waves on the first make the edges of its foam ragged.)
    let lasts = select(0.6 * blur[2].w, blur[1].w, c == 0);
    if (c < 2) { ww_hidden += 0.32 * lasts * lasts * own * texels * texels / (texels * texels + 49.0); }
    if (gone >= 1.0) { if (c == 0) { ww_packed = mean.x * g * tight; ww_kept = ww_packed; } continue; }
    // Two copies that have drifted far apart know nothing of each other,
    // and their sum is flatter than either.
    let lost = smoothstep(0.004, 0.03, apart / size);
    let o = p - select(vec2f(0.0), creep, c == 3) - select(on, vec2f(0.0), c == 0);
    // Shares of the two copies, and of the one that keeps to its place.
    var parts = select(vec3f(1.0, 0.0, 0.0), vec3f(vec2f(1.0 - weightB, weightB) / mix(1.0, sqrt((1.0 - weightB) * (1.0 - weightB) + weightB * weightB), lost), 0.0), lost > 0.0);
    if (torn > 0.0) { parts = vec3f(parts.xy * (1.0 - torn), torn) / sqrt((1.0 - torn) * (1.0 - torn) + torn * torn); }
    var s = vec4f(0.0);
    var high = 0.0;
    var q = vec2f(0.0);
    var u: Patches;
    // Up to three patches of each.
    for (var m = 0; m < 9; m++) {
      let copy = m / 3;
      let k = m % 3;
      let part = pick3(parts, copy);
      if (part <= 0.0) { continue; }
      if (k == 0) { q = (o - select(select(drift.xy, drift.zw, copy == 1), vec2f(0.0), copy == 2)) / size; u = ww_patches(q); }
      let w = pick3(u.share, k) * part;
      if (w <= 0.0) { continue; }
      let t = textureSampleGrad(waves, smp, q + ww_shift(u, k), l, select(select(ax, bx, copy == 1), dx, copy == 2) * drawn / size, select(select(ay, by, copy == 1), dy, copy == 2) * drawn / size);
      s += w * vec4f(1.0, t.yzw);
      high += w * t.x;
    }
    slope += g * s.yz;
    lee = min(lee * ww_lee(g * s.yz, ww_way), 4.0);
    if (c == 0) { ww_first = g * vec3f(high, s.yz); }
    if (c == 0 && ww_ride.w > 0.0) {
      // (Its crests lean together too: by how steep it is one knows which way.)
      tight_ = ww_ride.w * g * s.w;
      on += 0.57 * ww_ride.w * g * s.yz;
    }
    // (What crests leave is never less than nothing: its mean stays.)
    // (How a crest is packed goes with how high it stands: blur[0].w a metre.)
    if (c == 0) {
      ww_packed = g * (s.w + mean.x * tight * (1.0 - s.x));
      ww_kept = ww_packed;
      // (It is white all over on top and on its front, not on its back.)
      ww_fresh = smoothstep(0.3, 0.75, g * high * blur[0].w / max(ww_packed, 1e-3));
      if (dot(ww_way, ww_way) > 0.0) { ww_fresh *= smoothstep(0.55, -0.35, dot(s.yz, ww_way) / max(rough.x, 1e-3)); }
      ww_fresh = mix(0.2, ww_fresh, 49.0 / (texels * texels + 49.0));
    }
    if (c == 1) { ww_packed += lasts * g * (s.w - mean.y * rough.y * s.x); }
  }
  return vec4f(slope, hidden + fine * gain.w * lee, 0.0);
}
// From some fifteen metres a second on a wind draws the foam that floats about
// into rows along its way, a few metres apart and very long, which wander,
// meet and break off. rows: the way of the wind, how much foam lies in them.
fn water_rows_lie(wind: f32) -> f32 { return ${ROWS.lie} * smoothstep(${ROWS.from.toFixed(1)}, ${ROWS.to.toFixed(1)}, wind); }
fn water_rows(p: vec2f, dx: vec2f, dy: vec2f, rows: vec4f) -> f32 {
  let across = vec2f(-rows.y, rows.x);
  var q = vec2f(dot(p, across), dot(p, rows.xy));
  q.x += 5.0 * ww_patch(q * vec2f(0.017, 0.006));
  let v = ww_patch(q / vec2f(7.5, 90.0)) + 0.4 * ww_patch(q / vec2f(2.8, 31.0) + 11.0);
  // (A row is a line on which this is nothing, half a metre wide or a pixel.)
  let wide = max(0.08, 0.2 * (abs(dot(dx, across)) + abs(dot(dy, across))));
  return rows.z * 0.08 / wide * exp(-v * v / (wide * wide)) * smoothstep(-0.3, 0.5, ww_patch(q / vec2f(38.0, 130.0) + 5.0));
}
// The white water of crests that break in the open. A crest breaks where the
// long waves (sea-wgsl.js; the flow of the fields carries them as less than
// nothing) and the short ones together let the water fall faster than
// caps.x of its weight. The crest itself is churned and white all over. A
// place forgets caps.y of that a second, so what is more says for how many
// seconds the foam that a crest left behind it will still float: a lace that
// gets thinner till it is gone.
// long: how tightly the long waves pack it that no square holds, as the pixel
// itself worked it out (far-sea-wgsl.js), the variance of what of that is too
// small for it, 1, and how tightly they pack it now; or nothing. Then caps.w
// and caps.z say what they leave on average, and its variance, where no square is.
// Hands the foam on to 'water_foam' and returns foam, air, turbulence, and
// how much of the pixel it covers, where such patches are smaller than that.
fn water_caps(after: f32, p: vec2f, dx: vec2f, dy: vec2f, caps: vec4f, rows: vec4f, long: vec4f) -> vec4f {
  let told = select(select(vec2f(caps.w, caps.z), vec2f(max(-wr_flow.w, 0.0), 0.0), wr_layer >= 0), vec2f(select(0.0, max(-wr_flow.w, 0.0), wr_layer >= 0) + long.x, long.y), long.z > 0.0);
  if (rows.z > 0.0) { wr_foam.x = max(wr_foam.x, water_rows(p, dx, dy, rows) * smoothstep(0.01, 0.05, told.x)); }
  let own = wr_foam;
  let x = ww_packed + told.x - caps.x;
  let wide = sqrt(ww_hidden + told.y + 1e-7);
  if (caps.x > 4.0 || x < -3.5 * wide) { return vec4f(own.xyw, 1.0); }
  // (Of a normal distribution: how much lies above, and how far on average.)
  let z = abs(x) / wide;
  let tail = 0.5 * exp(-z * (0.8 + 0.42 * z));
  let share = select(tail, 1.0 - tail, x > 0.0);
  var life = 0.5 * (x + sqrt(x * x + 2.55 * wide * wide)) / caps.y;
  // (No crest breaks evenly: it is torn into lumps from a few paces down to a
  // hand's breadth, longer along the way of the wind, as far as a pixel sees them.)
  let pixel = max(length(dx), length(dy));
  if (life > 0.03 && life < 14.0 && pixel < 1.6) {
    let q = vec2f(dot(p, vec2f(-rows.y, rows.x)), 0.5 * dot(p, rows.xy));
    var torn = 0.95 * (1.0 - smoothstep(0.6, 1.6, pixel)) * ww_patch(q / 1.7);
    if (pixel < 0.7) { torn += 0.85 * (1.0 - smoothstep(0.25, 0.7, pixel)) * ww_patch(q / 0.66 + 3.0); }
    if (pixel < 0.25) { torn += 0.6 * (1.0 - smoothstep(0.08, 0.25, pixel)) * ww_patch(p / 0.3 + 7.0); }
    if (pixel < 0.12) { torn += 0.4 * (1.0 - smoothstep(0.04, 0.12, pixel)) * ww_patch(p / 0.13 + 19.0); }
    life *= exp(1.25 * torn);
  }
  let hard = smoothstep(0.0, 0.8, life);
  // (Which of them broke here, the long ones or the short? Of the long ones it
  // is known how many seconds ago.)
  let theirs = select(0.0, long.x * long.x / (long.x * long.x + ww_kept * ww_kept + 1e-9), long.z > 0.0);
  let fresh = mix(ww_fresh, 0.15 + 0.85 * smoothstep(-0.7, -0.05, (long.w - long.x) / caps.y), theirs) * hard;
  // (What has just broken is white itself, froth that is torn down to a finger's breadth. Of
  // the bubbles and the drops in it one sees little beside that.)
  var froth = 1.2;
  if (fresh > 0.0 && pixel < 0.12) { froth += 0.7 * (1.0 - smoothstep(0.05, 0.12, pixel)) * ww_patch(p / 0.21 + 5.0); }
  if (fresh > 0.0 && pixel < 0.05) { froth += 0.5 * (1.0 - smoothstep(0.02, 0.05, pixel)) * ww_patch(p / 0.09 + 2.0); }
  let left = max(0.55 * (1.0 - exp(-0.45 * life)), froth * fresh);
  wr_foam.y = max(own.y, 0.3 * share * fresh);
  wr_foam.w = max(own.w, 0.15 * fresh * hard);
  if (own.x > 0.03) { wr_foam.x = max(own.x, left * share); return vec4f(wr_foam.xyw, 1.0); }
  wr_foam.x = left;
  return vec4f(wr_foam.xyw, share);
}
// Which water is at p where the waves of a sea carry it to and fro: the place it belongs at
// (x y), how tightly it is drawn together there (z), and how much of that is told here (w).
// rides: sea-wgsl.js, carried: the
// corner of its square, one over its width, and how high the middling waves go now against
// their picture. quad: metres; of those waves nothing is told that is shorter than two.
fn water_belongs(rides: texture_2d<f32>, waves: texture_2d_array<f32>, smp: sampler, p: vec2f, quad: f32, carried: vec4f) -> vec4f {
  let uv = (p - carried.xy) * carried.z;
  if (carried.z <= 0.0 || min(uv.x, uv.y) < 0.01 || max(uv.x, uv.y) > 0.99) { return vec4f(p, 0.0, 0.0); }
  let ride = textureSampleLevel(rides, smp, uv, 0.0);
  var there = vec4f(p + ride.xy, ride.w, ride.z);
  let much = ride.z * carried.w;
  if (much <= 0.0) { return there; }
  let q = there.xy / ${TILE.size.toFixed(1)};
  let u = ww_patches(q);
  let level = clamp(log2(quad) + ${Math.log2(TILE.cells/TILE.size).toFixed(4)}, 0.0, 6.0);
  for (var k = 0; k < 3; k++) {
    let w = pick3(u.share, k);
    if (w > 0.0) { there += much * w * vec4f(textureSampleLevel(waves, smp, q + ww_shift(u, k), 4, level).xyz, 0.0); }
  }
  return there;
}
// quad: metres between corners of the mesh here. layer: square + 1. near:
// the window of small waves (ripple-wgsl.js), which holds all but the first.
// belongs: which water is at p now, where the waves of a sea carry it to and fro
// ('water_belongs'); or p and nothing.
fn water_waves_lift(waves: texture_2d_array<f32>, states: texture_2d_array<f32>, smp: sampler,
                    p: vec2f, belongs: vec4f, quad: f32, level: f32, depth: f32, layer: f32, grids: mat4x4f, clock: vec4f, tide: vec2f, wind: f32, gust: vec4f, tiles: vec4f, rough: vec4f, blur: mat4x4f, near: vec4f) -> f32 {
  if (depth <= 0.0) { return 0.0; }
  let c = i32(layer) - 1;
  var flow = vec2f(0.0);
  var stir = 0.0;
  var drift = vec4f(0.0);
  if (c >= 0) {
    let wider = water_wider(p, c, grids);
    for (var k = 0; k < 2; k++) {
      let share = select(1.0 - wider, wider, k == 1);
      if (share <= 0.0) { continue; }
      let g = pick_column(grids, c + k);
      let uv = fract(p / g.z);
      let v = textureSampleLevel(states, smp, uv, c + k + water_FLOW, 0.0).xy;
      flow += share * v;
      stir += share * textureSampleLevel(states, smp, uv, c + k + water_FOAM, 0.0).w;
      if (g.w > 1.5) { drift += share * textureSampleLevel(states, smp, uv, c + k + water_DRIFT, 0.0); } else { drift += share * vec4f(v * clock.y, v * clock.z); }
    }
  }
  var gain = water_waves_gain(depth, depth, water_runs(length(flow), depth, level, tide), stir, vec2f(0.0), wind * water_gust(p, gust), rough, blur);
  gain.y *= 1.0 - water_near(p, near);
  if (belongs.w > 0.0) {
    gain.x *= 1.0 + belongs.w * (0.88 * ww_grows(belongs.z) - 1.0);
    gain.y *= 1.0 + belongs.w * (ww_finer(belongs.z) - 1.0);
  }
  let apart = length(drift.xy - drift.zw);
  let b = clock.x;
  var h = 0.0;
  var q = vec2f(0.0);
  var u: Patches;
  for (var m = 0; m < 12; m++) {
    let k = m / 6;
    let size = select(tiles.x, tiles.y, k == 1);
    let g = select(gain.x, gain.y, k == 1);
    let lod = log2(max(quad * 256.0 / size, 1.0)) + 0.4;
    let lost = smoothstep(0.004, 0.03, apart / size);
    let second = m % 6 > 2;
    if (lod > 5.0 || g <= 0.0 || (second && lost <= 0.0)) { continue; }
    if (m % 3 == 0) { q = (mix(p, belongs.xy, select(1.0, ww_ALONG, k == 1)) - select(drift.xy, drift.zw, second)) / size; u = ww_patches(q); }
    let w = pick3(u.share, m % 3);
    if (w <= 0.0) { continue; }
    h += g * w * select(1.0, select(1.0 - b, b, second) / mix(1.0, sqrt((1.0 - b) * (1.0 - b) + b * b), lost), lost > 0.0) * textureSampleLevel(waves, smp, q + ww_shift(u, m % 3), k, lod).x;
  }
  return h;
}
`
