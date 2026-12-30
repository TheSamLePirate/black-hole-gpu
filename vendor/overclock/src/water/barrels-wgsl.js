// Waves that rise, throw their lip forward and break, on the graphics card.
//
// A wave that turns over has three levels at one place: no square of cells and
// no solver of shallow water can hold it. So it is not simulated here. Which
// crest breaks where and when stands in a book (barrel-book.js) that is worked
// out from the sea, the ground and the clock alone, and what it looks like at
// that moment stands in a table (barrel-shape.js) that was worked out from the
// equations of water. So all players see the same wave turn over at the same
// moment.
//
//   lines                each crest as a row, column by column of the sea: a page
//                        of the book, brought up to the moment (`tell`, `line_at`)
//   breaks  rgba16float  what of that belongs to each cell of the wider live
//                        square: x metres ahead of the crest, y its stage: how
//                        long it has been breaking, in sqrt(height / g), less
//                        than nothing before; z its height, metres, 0: none
//                        here; w how strongly it breaks: at 1 it throws its lip
//                        far ahead, with less not so far, at a quarter it only
//                        crumbles, and with nothing nothing of all this holds
//   pieces               the crest itself, cut into pieces: six vec4f a piece,
//                        three for each end (`Crest`)
//   leads   rgba16float  where the live water is led (`outer` in sea-wgsl.js):
//                        x metres above its level at rest, y z how fast it
//                        moves, w how strongly, 1 / s
//   curls   rgba16float  what that means for the foam (surf-wgsl.js): x how
//                        much of a front may turn white by itself there, y how
//                        white it is where a lip came down, z w which way it
//                        runs, and how much foam it leaves between its ropes
//
// The picture draws a ribbon over each piece that lies in it (`roll_sees`). The
// live water below goes along: until a crest breaks it keeps to the waves of
// the sea, then to the shape in the table, whose last row is the white step that
// it has become: as that it runs on until it is whole again. Where it gets
// shallow, or something is in the way, the water is left to itself.
import {commonWgsl,noiseWgsl,dueHere} from './flow-wgsl.js'
import {BARREL} from './barrel-shape.js'
import {COLUMNS,CELL} from './barrel-book.js'

// ROLL_ROWS: of points across one piece. PIECES: how many there may be near the
// eye, farther off, far away and in the distance; their lists lie one behind the
// other. (No more than 8192 in all: the picture keeps their numbers in 13 bits.)
export const PIECES=[1024,2048,2048,3072],MOST_PIECES=8192,PIECE_STRIDE=8,ROLL_ROWS=7
export const FIRST_PIECES=PIECES.map((_,k)=>PIECES.slice(0,k).reduce((a,b)=>a+b,0))
// Up to where they are drawn with all their points, with all their rows, and in
// short pieces, metres. From there on a piece is as long as the columns of the
// book are apart.
export const BARREL_NEAR=28,BARREL_MIDDLE=60,BARREL_FAR=110
// From when to when, in stages, the water between two waves that have broken is
// let go: there it finds its own way.
const GO=[2.2,2.7]
// How fast it is brought back to the level that the waves hold up there, 1 / s.
const KEEPS=1

// (How many points of the table lie across the ribbon.)
export const BARREL_POINTS=BARREL.points
export const num=(v,n=8)=>{const t=(+v).toFixed(n);return t.includes('.')?t:t+'.0'}
export const barrelWordsWgsl=/* wgsl */`
const barrel_FIRST: f32 = ${num(BARREL.first)};
const barrel_STEP: f32 = ${num(BARREL.step)};
const barrel_LANDS: f32 = ${num(BARREL.lands)};
const barrel_REACH: f32 = ${num(BARREL.reach)};
const barrel_SPEED: f32 = ${num(BARREL.speed)};     // metres a stage takes, in heights
const barrel_UP: f32 = 0.84;                        // of its height above the level at rest
// The rows of the table that a stage lies between: the first of them, how far on
// from that to the next, and how many stages lie between them.
fn barrel_rows(stage: f32) -> vec3f {
  let a = max((stage - barrel_FIRST) / barrel_STEP, 0.0);
  if (a < ${num(BARREL.stages-1,1)}) { return vec3f(floor(a), fract(a), barrel_STEP); }
  let b = min((a - ${num(BARREL.stages-1,1)}) * ${num(BARREL.step/BARREL.later)}, ${num(BARREL.late-.001,3)});
  return vec3f(${num(BARREL.stages-1,1)} + floor(b), fract(b), ${num(BARREL.later)});
}
`

// How much of the water goes by the table at such a stage, and so far ahead of
// the crest (heights): before and behind, the level of the fields leads up to
// it. And what the table says there (`barrelLines` in barrel-lines.js), heights: top
// (x) and lowest surface (y), how high the live water is to stand (z), and how
// much of what one sees there is white water that stands up (w).
const strongWgsl=/* wgsl */`
// How much of a breaking wave of such a strength holds (see \`breaks\`).
fn holds(strength: f32) -> f32 { return smoothstep(0.0, 0.1, strength); }
// How high what turns over there is, of a wave so high: a weak one breaks at its
// top alone, and what comes down from there grows only slowly down its front. So it
// is a small wave that rides on a large one, with its top where that has its own
// (\`Crest\`).
fn sized(high: f32, stage: f32, strength: f32) -> f32 {
  let a = min(strength / 0.55, 1.0);
  return high * max(a * mix(mix(0.35, 1.0, smoothstep(0.8, 7.5, stage)), 1.0, smoothstep(0.5, 0.85, strength)), 0.03);
}
// How much lower the top of one lies that a beach has taken so much of its strength from. In deep
// water what turns over less is a smaller wave on top of a whole one. On a beach there is none under
// it any more: it comes down to the water that it ran into. (\`sinks\` in barrel-book.js.)
fn front_sinks(high: f32, stage: f32, strength: f32, taken: f32) -> f32 {
  if (taken <= 0.0) { return 0.0; }
  return sized(high, stage, min(strength + taken, 1.0)) - sized(high, stage, strength);
}
// Its stage as far as its shape goes: one that breaks less strongly throws its
// lip less far, and turns white all the same. (x; y: how that goes with the stage.)
// (And where it hardly breaks the wave is a gentle swelling: no step ends there.)
fn shape_stage(stage: f32, strength: f32) -> vec2f {
  let most = mix(mix(-2.4, -0.6, smoothstep(0.04, 0.46, strength)), 3.0, smoothstep(0.46, 0.96, strength));
  let t = clamp(0.5 + (most - stage) / 0.8, 0.0, 1.0);
  return vec2f(mix(most, stage, t) - 0.4 * t * (1.0 - t), t);
}
// From there it goes over into white water, which is the same for all.
fn turned_white(stage: f32) -> f32 { return smoothstep(1.3, 2.5, stage); }
// How much of that form there is over the live water, of the ribbon and of all that gives
// way to it. One that breaks at its top alone shows nothing of it as long as it is not
// white: the live water has the wave, and a smooth low step on its top looked like a pane
// of green glass that lies there. And white water that is weak has no body of its own: it
// lies on the front of its wave, as the foam of the live water does. So what broke thins
// out towards its ends into that. (It goes before its white does, \`skin_torn\`: without
// that one would see a wall of green glass there.)
fn stands_out(stage: f32, strength: f32) -> f32 {
  return mix(holds(strength) * smoothstep(0.45, 0.8, sized(1.0, stage, strength)), smoothstep(0.14, 0.42, strength), turned_white(stage));
}
`
const linesWgsl=/* wgsl */`
// What \`find\` says of a cell, in two whole numbers: metres ahead of the crest that it
// belongs to, that one's stage, its height (0: there is none) and its strength; and how
// much the waves raise the water there.
fn pack_break(v: vec4f, raised: f32) -> vec2u {
  let a = vec3u(clamp(vec3f((v.x + 32.0) * 256.0, (v.y + 8.0) * 128.0, v.z * 256.0), vec3f(0.0), vec3f(16383.0, 4095.0, 4095.0)) + 0.5);
  let b = vec2u(clamp(vec2f(v.w * 255.0, (raised + 1.0) * 512.0), vec2f(0.0), vec2f(255.0, 4095.0)) + 0.5);
  return vec2u(a.x | (a.y << 14u), a.z | (b.x << 12u) | (b.y << 20u));
}
fn unpack_break(v: vec2u) -> vec4f {
  return vec4f(f32(v.x & 16383u) / 256.0 - 32.0, f32(v.x >> 14u) / 128.0 - 8.0, f32(v.y & 4095u) / 256.0, f32((v.y >> 12u) & 255u) / 255.0);
}
fn break_raised(v: vec2u) -> f32 { return f32(v.y >> 20u) / 512.0 - 1.0; }
fn rolls_when(stage: f32) -> f32 { return smoothstep(-2.7, -1.0, stage); }
// Where the foot of the white water is by then, heights ahead of the crest
// (\`whiteToe\` in barrel-after.js).
fn toe_when(stage: f32) -> f32 { return 1.02 + 0.88 * (1.0 - exp(-max(stage - barrel_LANDS, 0.0) / 1.7)); }
// Which of the places before and behind the crest are its own. Once it has come
// down that ends at its foot (at: so far ahead of that, soft: over how much): the
// water that it runs into has waves and a level of its own.
fn come_down(stage: f32) -> f32 { return smoothstep(barrel_LANDS + 0.1, barrel_LANDS + 1.2, stage); }
fn rolls_to(x: f32, stage: f32, at: f32, soft: f32) -> f32 {
  let come = come_down(stage);
  let end = mix(1.75, toe_when(stage) + at, come);
  return 1.0 - smoothstep(end, end + mix(1.2, soft, come), x);
}
// Behind its crest a wave comes down gently into the water that follows it: to less than half of its height
// three heights back. The table still stands at three quarters there. So the ribbon lets go of that
// from the crest on, and it leads the live water only close to the crest: with both of them over one and the
// same stretch the table counted twice there, and at the end of it was a step as high as a man, which
// from high up is a line behind every breaker. White water is as low there as what follows.
fn back_old(stage: f32) -> f32 { return smoothstep(2.0, 3.5, stage); }
fn ribbon_back(x: f32, stage: f32) -> f32 { return smoothstep(-2.7, mix(-0.3, -1.3, back_old(stage)), x); }
fn led_back(x: f32, stage: f32) -> f32 { let old = back_old(stage); return smoothstep(mix(-1.2, -2.7, old), mix(-0.3, -1.3, old), x); }
// Of the live water, that is held down until a bit ahead of the foot; of the mesh
// of the fields, that gets out of the way under the white water and not before it
// (the foot hangs back in places, \`uneven\`); and of the ribbon, that dives under
// the water ahead: where the two meet is the foot.
fn rolls_where(x: f32, stage: f32) -> f32 { return led_back(x, stage) * rolls_to(x, stage, 0.1, 0.25); }
fn clears_where(x: f32, stage: f32) -> f32 { return ribbon_back(x, stage) * rolls_to(x, stage, -0.36, 0.14); }
fn ribbon_where(x: f32, stage: f32) -> f32 { return ribbon_back(x, stage) * (1.0 - (1.0 - come_down(stage)) * smoothstep(1.75, 2.95, x)); }
fn ribbon_ends(x: f32, stage: f32) -> f32 { let end = mix(2.95, toe_when(stage) + 0.17, come_down(stage)); return 1.0 - smoothstep(end, end + 0.02, x); }
fn ribbon_dives(x: f32, stage: f32) -> f32 { return 0.4 * come_down(stage) * smoothstep(toe_when(stage) - 0.02, toe_when(stage) + 0.15, x); }
fn barrel_lines(x: f32, stage: f32) -> vec4f {
  let wide = f32(textureDimensions(barrelLine).x);
  let c = clamp((x / barrel_REACH + 1.0) * 0.5 * wide - 0.5, 0.0, wide - 1.001);
  let r = barrel_rows(stage);
  let i = vec2i(i32(c), i32(r.x));
  let f = vec2f(fract(c), r.y);
  return mix(mix(textureLoad(barrelLine, i, 0), textureLoad(barrelLine, i + vec2i(1, 0), 0), f.x),
             mix(textureLoad(barrelLine, i + vec2i(0, 1), 0), textureLoad(barrelLine, i + vec2i(1, 1), 0), f.x), f.y);
}
// The same for one that breaks so strongly: what it was goes over into white water.
fn broken_lines(x: f32, stage: f32, strength: f32) -> vec4f {
  let white = turned_white(stage);
  var l = vec4f(0.0);
  if (white < 1.0) { l += (1.0 - white) * barrel_lines(x, shape_stage(stage, strength).x); }
  if (white > 0.0) { l += white * barrel_lines(x, stage); }
  return l;
}
`

// The page of the book (`sheet` in barrel-book.js): way: where most waves go;
// column: metres from one to the next along the crests, first: the number of the
// first one here; base: metres along the way that places are counted from. ago: how
// much of a step of time it lies ahead of now, step: seconds; share: how much of all
// that holds. reach: metres around the eye that it covers, far: up to where its
// crests are drawn as ribbons. lasts: how far foam reaches behind breakers on such a sea,
// torn: how its edges are torn, metres (sea.js `surfFoam`).
export const PAGE_FIELDS={eye:'vec4f',way:'vec2f',column:'f32',base:'f32',first:'i32',columns:'i32',rows:'i32',ago:'f32',step:'f32',share:'f32',reach:'f32',far:'f32',lasts:'f32',torn:'f32'}
// Numbers by fours of each place in it.
export const FOURS=CELL/4
// For whoever reads it. page, lines: the numbers of their bindings.
export const crestLinesWgsl=(page,lines)=>/* wgsl */`
@group(0) @binding(${page}) var<uniform> B: Page;
@group(0) @binding(${lines}) var<storage, read> lines: array<vec4f>;
// One place of a crest. s: metres along the crests of the sea, all over the world
// the same. at: metres along the way, its stage, its height (0: it is not there)
// and how strongly it breaks; grows: how the first three change with s. u: its
// number. behind: metres to the crest that follows it, before: to the one ahead of
// it. down: seconds since it came down there, less than nothing: until it will;
// over: since it was whole again; was: both of another time that it broke. much: how
// much foam each of them left. speed: metres a second along the way. bend: how it
// bends, 1 / m. raised: metres that the waves hold the water up there (\`raisedBy\` in
// sea.js): so much higher all of it stands than over the level at rest. taken: how much of its
// strength a beach has taken from it.
// Where a wave only just breaks, and towards the ends of what broke, it does so in
// patches, and between them the water is whole: how strongly it breaks at such a place of
// its crest. s: metres along it, u: its number. The patches are of fixed sizes, a few
// times as long as the wave is high, and those of a higher wave are twice as long (as
// \`skin_step\`): else they would slide along it. While it runs they come and go, or what it
// leaves would end along straight lines. (The same as \`ragged\` in barrel-book.js.)
fn ragged(strength: f32, s: f32, u: f32, stage: f32, high: f32) -> f32 {
  let late = smoothstep(0.9, 2.4, stage);
  if (strength <= 0.0 || strength >= 0.6 || late <= 0.0) { return strength; }
  let l = log2(clamp(high, 0.25, 16.0));
  let k = floor(l);
  let f = smoothstep(0.15, 0.85, l - k);
  let x = s * exp2(-k) / 8.0;
  let v = 1.9 * u + 0.35 * stage;
  let n = 1.35 * mix(gnoise(vec2f(x + 3.0 * k, v)), gnoise(vec2f(0.5 * x + 3.0 * k + 3.0, v)), f) / sqrt(f * f + (1.0 - f) * (1.0 - f));
  return strength * mix(1.0, smoothstep(-1.0, 1.0, n + mix(-0.8, 2.0, smoothstep(0.0, 0.6, strength))), late);
}
struct Line { at: vec4f, grows: vec3f, u: f32, behind: f32, before: f32, down: f32, over: f32, speed: f32, bend: f32, was: vec2f, much: vec2f, raised: f32, taken: f32 }
// (The last two in one number, for there is no room for more.)
fn raised_kept(raised: f32, taken: f32) -> f32 { return floor(clamp(taken, 0.0, 1.0) * 1023.0 + 0.5) + clamp((raised + 8.0) / 16.0, 0.0, 0.9999); }
fn raised_read(v: f32) -> vec2f { return vec2f(fract(v) * 16.0 - 8.0, floor(v) / 1023.0); }
fn line_first(row: i32, i: i32) -> u32 { return ${FOURS}u * u32(row * ${COLUMNS} + i); }
// Between column i (t = 0) and the next (t = 1).
fn line_in(row: i32, i: i32, t: f32) -> Line {
  let k = line_first(row, i);
  let a = lines[k];
  let b = lines[k + ${FOURS}u];
  if (min(a.z, b.z) <= 0.0) { return Line(vec4f(0.0), vec3f(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, vec2f(0.0), vec2f(0.0), 0.0, 0.0); }
  let a1 = lines[k + 1u];
  let b1 = lines[k + ${FOURS+1}u];
  let c = mix(lines[k + 2u], lines[k + ${FOURS+2}u], t);
  let d = mix(lines[k + 3u], lines[k + ${FOURS+3}u], t);
  let a4 = lines[k + 4u];
  let b4 = lines[k + ${FOURS+4}u];
  let u = 1.0 - t;
  let which = mix(a1.w, b1.w, t);
  var at = vec4f((1.0 + 2.0 * t) * u * u * a.xyz + t * u * u * a1.xyz + t * t * (3.0 - 2.0 * t) * b.xyz - t * t * u * b1.xyz, (1.0 + 2.0 * t) * u * u * max(a.w, 0.0) + t * u * u * a4.z + t * t * (3.0 - 2.0 * t) * max(b.w, 0.0) - t * t * u * b4.z);
  at.w = ragged(at.w, (f32(i + B.first) + t) * B.column, which, at.y, at.z);
  let held = mix(raised_read(a4.w), raised_read(b4.w), t);
  return Line(at, (6.0 * t * u * (b.xyz - a.xyz) + u * (1.0 - 3.0 * t) * a1.xyz + t * (3.0 * t - 2.0) * b1.xyz) / B.column, which, c.x, c.y, c.z, c.w, d.x, d.y, d.zw, mix(a4.xy, b4.xy, t), held.x, held.y);
}
fn line_at(row: i32, s: f32) -> Line {
  let c = s / B.column - f32(B.first);
  let i = clamp(i32(floor(c)), 0, B.columns - 2);
  return line_in(row, i, clamp(c - f32(i), 0.0, 1.0));
}
// Only where the crest of a row lies there: metres across, how that changes along it, and how
// it bends, 1 / m. (1e6: nowhere.)
fn line_goes(row: i32, s: f32) -> vec3f {
  let c = s / B.column - f32(B.first);
  let i = clamp(i32(floor(c)), 0, B.columns - 2);
  let t = clamp(c - f32(i), 0.0, 1.0);
  let k = line_first(row, i);
  let a = lines[k];
  let b = lines[k + ${FOURS}u];
  if (min(a.z, b.z) <= 0.0) { return vec3f(1e6, 0.0, 0.0); }
  let a1 = lines[k + 1u].x;
  let b1 = lines[k + ${FOURS+1}u].x;
  let u = 1.0 - t;
  return vec3f((1.0 + 2.0 * t) * u * u * a.x + t * u * u * a1 + t * t * (3.0 - 2.0 * t) * b.x - t * t * u * b1,
    (6.0 * t * u * (b.x - a.x) + u * (1.0 - 3.0 * t) * a1 + t * (3.0 * t - 2.0) * b1) / B.column,
    ((12.0 * t - 6.0) * (a.x - b.x) + (6.0 * t - 4.0) * a1 + (6.0 * t - 2.0) * b1) / (B.column * B.column));
}
// How far ahead of the crest of a row a place lies, straight from it (x), and that crest where
// this comes from: s metres along the crests, y across them.
// (As \`crest_\` in barrel-book.js has it.)
struct Ahead { x: f32, at: f32, l: Line }
fn ahead_of(row: i32, s: f32, y: f32) -> Ahead {
  var at = s;
  var g = line_goes(row, at);
  let far = abs(y - g.x);
  if (abs(g.y) * far > 0.02 * (1.0 + g.y * g.y)) {
    // (Before the hollow of a bend several places of it face this one. So first which part
    // of it is near, then just where.)
    var by = far * far;
    for (var j = -2; j <= 2; j++) {
      if (j == 0) { continue; }
      let to = s + 0.42 * f32(j) * far;
      let m = line_goes(row, to);
      let off = (s - to) * (s - to) + (y - m.x) * (y - m.x);
      if (off < by) { by = off; at = to; g = m; }
    }
    for (var k = 0; k < 2 && g.x < 1e5; k++) {
      let steep = 1.0 + g.y * g.y;
      let on = ((s - at) + g.y * (y - g.x)) / max(steep - g.z * (y - g.x), 0.35 * steep);
      if (abs(on) < 0.02) { break; }
      at += clamp(on, -0.4 * far, 0.4 * far);
      g = line_goes(row, at);
    }
  }
  let l = line_at(row, at);
  return Ahead(((y - l.at.x) - l.grows.x * (s - at)) / sqrt(1.0 + l.grows.x * l.grows.x), at, l);
}
// Towards the end of the page its ribbons give way to the look of the far sea.
fn line_fades(p: vec2f) -> f32 { return 1.0 - smoothstep(B.far - 60.0, B.far, distance(vec3f(p.x, B.eye.w, p.y), B.eye.xyz)); }
// Whether what stands in a column is a crest, and not only the foam of one that has
// gone since: that goes on in thought, so that one knows how old it is.
fn line_lives(a: vec4f, b: vec4f) -> bool { return min(a.w, b.w) >= 0.0; }
// How much of a crest was broken \`ago\` seconds ago (less than nothing: will be),
// size: sqrt(height / g). Towards the ends of what broke it is less.
fn broke(l: Line, ago: f32, size: f32) -> f32 {
  let a = smoothstep(vec4f(-0.7), vec4f(0.3), (vec4f(l.down, l.over, l.was) - ago) / size);
  return max(l.much.x * a.x * (1.0 - a.y), l.much.y * a.z * (1.0 - a.w));
}
// How much of the sea is white with the foam that a crest has left, d metres behind it, the
// mean of so many metres of its way (box). s: metres along it, u: its number, was: how much
// of it was broken when it went by there. (Some stretches of a crest leave much behind them,
// others less, and one that only crumbles as much at first as one that throws its lip.)
// The numbers are such that it comes to what the foam of the live water (surf-wgsl.js) covers
// behind breakers, counted in four seas: so a surf is as white from a cliff as from the beach.
fn foam_left(s: f32, d: f32, box: f32, was: f32, u: f32, high: f32, speed: f32) -> f32 {
  let long = mix(11.5, 20.5, clamp(0.5 + 0.9 * gnoise(vec2f(s / 34.0, 1.7 * u + 9.0)), 0.0, 1.0)) * speed * sqrt(high / 9.81) * B.lasts;
  return 0.985 * was * (2.0 - was) * (1.0 - smoothstep(12.0, 19.5, max(d, 0.0) / speed)) * long / box * (asinh(max(d + 0.5 * box, 0.0) / long) - asinh(max(d - 0.5 * box, 0.0) / long));
}
`
export const barrelsWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> P: Flow;
${crestLinesWgsl(1,2)}
@group(0) @binding(3) var base: texture_2d<f32>;
@group(0) @binding(4) var swell: texture_2d<f32>;
@group(0) @binding(5) var highs: texture_2d<f32>;
@group(0) @binding(6) var barrelLine: texture_2d<f32>;
@group(0) @binding(7) var breakOut: texture_storage_2d<rg32uint, write>;
@group(0) @binding(8) var leadOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(9) var curlOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(10) var<storage, read_write> pieces: array<vec4f>;
struct Drawn { corners: u32, count: atomic<u32>, first: u32, base: u32, from_: u32 }
@group(0) @binding(11) var<storage, read_write> drawn: array<Drawn, 4>;
@group(0) @binding(12) var<storage, read> given: array<vec4f>;
@group(0) @binding(13) var<storage, read_write> told: array<vec4f>;
${noiseWgsl}${commonWgsl}${dueHere(14)}${barrelWordsWgsl}${strongWgsl}
// A page is made for a moment that is still to come, and says how much changed
// since the one before it: from that follows how it is now, and from what stands
// beside each other how it changes along a crest.
fn given_at(k: u32) -> vec4f {
  let a = given[k];
  let b = a - B.ago * given[k + 1u];
  return vec4f(b.xy, max(b.z, 1e-3), select(clamp(b.w, 0.0, 1.0) * B.share, -1.0, a.w < 0.0));
}
@compute @workgroup_size(64)
fn tell(@builtin(global_invocation_id) id: vec3u) {
  let i = i32(id.x);
  let row = i32(id.y);
  if (i >= B.columns || row >= B.rows) { return; }
  let k = line_first(row, i);
  if (given[k].z <= 0.0) { told[k] = vec4f(0.0); return; }
  let here = given_at(k);
  var one = here;
  var two = here;
  var n = 0.0;
  if (i > 0) { if (given[k - ${FOURS}u].z > 0.0) { one = given_at(k - ${FOURS}u); n += 1.0; } }
  if (i + 1 < B.columns) { if (given[k + ${FOURS}u].z > 0.0) { two = given_at(k + ${FOURS}u); n += 1.0; } }
  let c = given[k + 2u];
  let d = given[k + 3u];
  let past = B.ago * B.step;
  told[k] = here;
  told[k + 1u] = vec4f((two.xyz - one.xyz) / max(n, 1.0), c.x);
  told[k + 2u] = vec4f(c.yz, c.w - past, d.x - past);
  told[k + 3u] = vec4f(max(given[k + 1u].x / B.step, 0.3), select(0.0, (two.x - 2.0 * here.x + one.x) / (B.column * B.column), n > 1.5), d.yz - past);
  // (How strongly it breaks goes on without a kink from one column to the next, and
  // never beyond what either has.)
  let sides = vec2f(max(here.w, 0.0) - max(one.w, 0.0), max(two.w, 0.0) - max(here.w, 0.0));
  told[k + 4u] = vec4f(d.w, given[k + 4u].x, select(0.0, sign(sides.x) * min(0.5 * abs(sides.x + sides.y), 3.0 * min(abs(sides.x), abs(sides.y))), sides.x * sides.y > 0.0), raised_kept(given[k + 4u].y, given[k + 4u].z));
}

// How the crests lie to each cell, and where the live water is led there.
const NONE: f32 = 1e9;
${linesWgsl}
@compute @workgroup_size(8, 8)
fn find(@builtin(workgroup_id) wid: vec3u, @builtin(global_invocation_id) gid: vec3u) {
  if (due_here(wid.xy).x < 0.0) { return; }
  let t = vec2i(gid.xy);
  let i = window(t);
  let p = place(i);
  let s = dot(p, vec2f(-B.way.y, B.way.x));
  let y = dot(p, B.way) - B.base;
  // The crest that is nearest, the one that went by here last, and the next.
  let c = s / B.column - f32(B.first);
  let i0 = i32(floor(c));
  let f = c - floor(c);
  var nearest = vec2f(NONE, 0.0);
  var last = vec2f(NONE, -1.0);
  var next = vec2f(NONE, -1.0);
  if (i0 >= 0 && i0 + 1 < B.columns) {
    for (var r = 0; r < B.rows; r++) {
      let k = line_first(r, i0);
      let a = lines[k];
      let b = lines[k + ${FOURS}u];
      if (min(a.z, b.z) <= 0.0) { continue; }
      let d = y - mix(a.x, b.x, f);
      if (!line_lives(a, b)) {
        if (d > 0.0) { continue; }
        // (Only where it still was a crest when it went by.)
        let l = line_in(r, i0, f);
        if (-d / l.speed < l.over) { continue; }
        if (-d < last.x) { last = vec2f(-d, f32(r)); }
        continue;
      }
      if (abs(d) < nearest.x) { nearest = vec2f(abs(d), f32(r)); }
      if (d <= 0.0) { if (-d < last.x) { last = vec2f(-d, f32(r)); } } else if (d < next.x) { next = vec2f(d, f32(r)); }
    }
  }
  // How far ahead of the nearest it lies, straight from it.
  var to_ = vec4f(0.0);
  var raised = 0.0;
  var taken = 0.0;
  var way = B.way;
  if (nearest.x < 24.0) {
    let there = ahead_of(i32(nearest.y), s, y);
    let l = there.l;
    let x = there.x;
    let long = sqrt(1.0 + l.grows.x * l.grows.x);
    if (l.at.z > 0.0 && x > -3.2 * l.at.z && x < 5.0 * l.at.z) {
      way = (B.way - l.grows.x * vec2f(-B.way.y, B.way.x)) / long;
      to_ = vec4f(x, l.at.yzw);
      raised = l.raised;
      taken = l.taken;
    }
  }
  // (So the mesh under it, which goes by its top, comes down with it.)
  textureStore(breakOut, t, vec4u(pack_break(to_, raised - front_sinks(to_.z, to_.y, to_.w, taken)), 0u, 0u));
  // (At its rim the square goes by the waves of the sea alone.)
  let inner = smoothstep(6.0, 14.0, within(p));
  to_.w *= inner;

  let rest = textureLoad(base, t, 0);
  if (rest.y < NOWHERE) { textureStore(leadOut, t, vec4f(0.0)); textureStore(curlOut, t, vec4f(1.0, 0.0, 0.0, 0.0)); return; }
  let drawn_ = textureLoad(swell, t, 0);
  let own = 1.0 - drawn_.w;
  let h = max(rest.y - rest.x, 0.0);
  var to = drawn_.xyz;
  // Outside of where they break it takes the waves over.
  var pull = 5.0 * smoothstep(0.02, 0.4, drawn_.w) * (1.0 - smoothstep(0.8, 1.0, drawn_.w));
  var white = vec2f(1.0, 0.0);
  let high = textureLoad(highs, t, 0).x;
  if (own > 0.0 && high > 0.02 && h > 0.02) {
    // Whether the crest that went by here last had come down by then, and
    // whether the next one will have. (One that is not on the page breaks nowhere.)
    var both = vec2f(0.0);
    var between = 0.5;
    if (last.y >= 0.0) {
      let l = line_at(i32(last.y), s);
      if (last.x < 1.2 * l.behind) {
        both.x = broke(l, last.x / sqrt(9.81 * (h + max(l.raised, 0.0) + barrel_UP * l.at.z)), sqrt(l.at.z / 9.81));
        between = last.x / max(l.behind, 1.0);
      }
    }
    if (next.y >= 0.0) {
      let l = line_at(i32(next.y), s);
      if (next.x < 1.2 * l.before) {
        both.y = broke(l, -next.x / sqrt(9.81 * (h + max(l.raised, 0.0) + barrel_UP * l.at.z)), sqrt(l.at.z / 9.81));
        between = 1.0 - next.x / max(l.before, 1.0);
      }
    }
    var alone = mix(both.x, both.y, smoothstep(0.5, 0.85, between));
    white.x = alone;
    // A rock in the way, or a steep shore: there it finds its own way.
    var clear = smoothstep(0.35, 0.7, h);
    for (var k = 0; k < 16 && clear > 0.0; k++) {
      let a = 0.7854 * f32(k);
      let r = textureLoad(base, texel(i + vec2i(round(vec2f(cos(a), sin(a)) * select(2.2, 4.5, k > 7) / P.dx))), 0);
      clear *= smoothstep(0.3, 0.6, select(max(r.y - r.x, 0.0) / h, 0.0, r.y < NOWHERE));
    }
    var low = 0.0;
    var fine = 0.0;
    var beside = 0.0;
    if (to_.z > 0.0) {
      let size = sized(to_.z, to_.y, to_.w);
      let x = to_.x / size;
      let stage = to_.y;
      let own_ = stands_out(stage, to_.w);
      // (One that runs out on a beach gets lower there, and is let go of. It is as broken as it was,
      // and does not give the water back to the waves of the open sea, which are whole again beside a
      // break in deep water. Without a beach all this is the same.)
      let whole = min(to_.w + taken * inner, 1.0);
      let was = sized(to_.z, stage, whole);
      let top_ = raised + barrel_UP * to_.z - (was - size);
      let far = to_.x / was;
      let part = was / to_.z;
      let near = stands_out(stage, whole) * smoothstep(-3.1, -2.2, far) * (1.0 - smoothstep(3.6, 4.9, far));
      beside = near;
      alone = mix(alone, part * smoothstep(${num(GO[0],2)}, ${num(GO[1],2)}, stage), near);
      white.x = mix(white.x, part * smoothstep(1.35, 1.85, stage), near);
      // Under what stands there white the water is white as well, and stays so
      // when that has gone on.
      white.y = holds(whole) * smoothstep(1.5, 1.85, stage) * (1.0 - 0.35 * smoothstep(6.0, 12.0, stage)) * smoothstep(0.3, 0.8, barrel_lines(far + 0.4, stage).w);
      // (What they raise as a whole does not run along.)
      let runs = way * sqrt(9.81 * (h + max(raised, 0.0) + barrel_UP * to_.z));
      // Before it the water lies low. What the long gentle front of its wave still
      // had there would run away from it as a step of its own.
      low = own_ * rolls_when(stage) * smoothstep(1.3, 2.0, x) * (1.0 - smoothstep(3.6, 4.9, x));
      let trough = top_ - size;
      if (to.x > trough) { to = mix(to, vec3f(trough, runs * (trough - raised) / max(h + trough, 0.15)), low); }
      let held = own_ * rolls_when(stage) * rolls_where(x, stage);
      if (held > 0.0) {
        let top = top_ - (1.0 - broken_lines(x, stage, to_.w).z) * size;
        to = mix(to, vec3f(top, runs * (top - raised) / max(h + top, 0.15)), max(held, 1.0 - to_.w / max(whole, 1e-3)));
        fine = mix(40.0, 16.0, smoothstep(2.6, 4.5, stage)) * held;
      }
    }
    let free = clear * (1.0 - smoothstep(0.8, 1.0, drawn_.w));
    pull = max(pull, max(4.0 * (1.0 - alone), fine) * free);
    // Where they have broken it finds its own way; only the level that they hold up there it
    // keeps, as everybody has it, or it would run off round the ends of a reef and lie half a
    // metre lower behind it. (Gently, and not its speed: \`outer\`.)
    pull = max(pull, ${num(KEEPS,2)} * smoothstep(0.35, 0.9, h) * (1.0 - beside) * free);
    // (There only what stands too high is brought down: it may well lie lower.)
    if (5.0 * low * alone * free > pull) { pull = -5.0 * low * free; }
  }
  textureStore(leadOut, t, vec4f(own * to, pull));
  // (Which way it runs, and how much foam it leaves between the ropes of it: the
  // older it is the less.)
  textureStore(curlOut, t, vec4f(white, B.way * mix(0.5, 0.1, smoothstep(3.0, 8.0, to_.y))));
}

// The crests as pieces of ribbon: from column to column in as many as one can
// see of them. (By the same line, so that no two of them ever come apart.)
struct End { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
fn end_at(row: i32, i: i32, t: f32) -> End {
  let l = line_in(row, i, t);
  let s = (f32(i + B.first) + t) * B.column;
  let side = vec2f(-B.way.y, B.way.x);
  let long = sqrt(1.0 + l.grows.x * l.grows.x);
  let p = side * s + B.way * (l.at.x + B.base);
  return End(vec4f(p, (B.way - l.grows.x * side) / long),
    vec4f(l.at.zy, l.at.w * line_fades(p), clamp(-l.bend / (long * long * long), -0.5, 0.5)), vec4f(l.grows.yz / long, l.u, s), vec4f(l.raised, 0.0, l.taken, 0.0));
}
// How white the water is that a crest runs into, up to six times its height ahead of it:
// with the foam of those that went by there before. Half of the light that falls on it
// goes up at the front of the wave. (Threads of it send little: so its square.)
fn white_before(row: i32, i: i32, t: f32) -> f32 {
  let own = line_in(row, i, t);
  var bare = 1.0;
  for (var r = 0; r < B.rows; r++) {
    let k = line_first(r, i);
    let a = lines[k];
    let b = lines[k + ${FOURS}u];
    let on = mix(a.x, b.x, t) - own.at.x;
    if (r == row || min(a.z, b.z) <= 0.0 || on < 2.0 || on > 180.0) { continue; }
    let l = line_in(r, i, t);
    let d = l.at.x - own.at.x - 3.5 * own.at.z;
    bare *= 1.0 - foam_left((f32(i + B.first) + t) * B.column, d, 5.0 * own.at.z, broke(l, max(d, 0.0) / l.speed, sqrt(l.at.z / 9.81)), l.u, l.at.z, l.speed);
  }
  return (1.0 - bare) * (1.0 - bare);
}
// In how many straight pieces a crest goes from one column to the next. long: metres,
// size: how long one may be there. bends: how much its way changes its slope between the
// two columns (metres a column, for each column), steep: how much one looks down on it. From
// above one sees every corner: so many pieces that none lies more than half a pixel beside
// the bend, which is an eighth of bends over their number squared. (Seen from low down a
// bend is hardly there.)
fn pieces_between(long: f32, size: f32, bends: f32, steep: f32, away: f32) -> u32 {
  return clamp(u32(ceil(max(long / size - 0.1, sqrt(bends * steep / max(0.004 * away, 0.1))))), 1u, 24u);
}
@compute @workgroup_size(8)
fn lay(@builtin(global_invocation_id) gid: vec3u) {
  let i = i32(gid.x);
  let row = i32(gid.y);
  if (i + 1 >= B.columns || row >= B.rows) { return; }
  let k = line_first(row, i);
  let a = lines[k];
  let b = lines[k + ${FOURS}u];
  // (Long before, the squares have it alone: rolls_when.)
  if (min(a.z, b.z) <= 0.0 || max(a.w, b.w) <= 0.0 || max(a.y, b.y) < barrel_FIRST) { return; }
  var one = end_at(row, i, 0.0);
  var two = end_at(row, i, 1.0);
  if (max(one.b.z, two.b.z) <= 0.0) { return; }
  one.d.y = white_before(row, i, 0.0);
  two.d.y = white_before(row, i, 1.0);
  let long = distance(one.a.xy, two.a.xy);
  let centre = 0.5 * (one.a.xy + two.a.xy);
  let away = distance(vec3f(centre.x, B.eye.w, centre.y), B.eye.xyz) - 0.5 * long;
  // Which of the lists, how long the pieces in it are, and how many it holds.
  var list = 0u;
  var size = 0.5;
  var room = ${PIECES[0]}u;
  var first = 0u;
  if (away > ${num(BARREL_FAR,1)}) { list = 3u; size = max(0.02 * away, 4.0); room = ${PIECES[3]}u; first = ${FIRST_PIECES[3]}u; }
  else if (away > ${num(BARREL_MIDDLE,1)}) { list = 2u; size = 2.0; room = ${PIECES[2]}u; first = ${FIRST_PIECES[2]}u; }
  else if (away > ${num(BARREL_NEAR,1)}) { list = 1u; size = 1.0; room = ${PIECES[1]}u; first = ${FIRST_PIECES[1]}u; }
  let on = 6.0 * (b.x - a.x);
  let slopes = vec2f(lines[k + 1u].x, lines[k + ${FOURS+1}u].x);
  let bends = max(abs(on - 4.0 * slopes.x - 2.0 * slopes.y), abs(on - 2.0 * slopes.x - 4.0 * slopes.y));
  let parts = pieces_between(long, size, bends, clamp((B.eye.y - B.eye.w) / max(away, 1.0), 0.0, 1.0), away);
  let n = atomicAdd(&drawn[list].count, parts);
  if (n + parts > room) { atomicSub(&drawn[list].count, parts); return; }
  var e = one;
  for (var j = 1u; j <= parts; j++) {
    var then = two;
    if (j < parts) {
      then = end_at(row, i, f32(j) / f32(parts));
      then.d = vec4f(then.d.x, mix(one.d.yz, two.d.yz, f32(j) / f32(parts)), 0.0);
    }
    let to = ${PIECE_STRIDE}u * (first + n + j - 1u);
    pieces[to] = e.a;
    pieces[to + 1u] = e.b;
    pieces[to + 2u] = e.c;
    pieces[to + 3u] = e.d;
    pieces[to + 4u] = then.a;
    pieces[to + 5u] = then.b;
    pieces[to + 6u] = then.c;
    pieces[to + 7u] = then.d;
    e = then;
  }
}
`

// ------------------------------------------------------- one piece of a crest
// What draws it and what throws drops from it need to know (after noiseWgsl).
// piecesAt, tableAt: the bindings of the pieces and of the table.
export const crestWgsl=(piecesAt,tableAt)=>/* wgsl */`
@group(0) @binding(${piecesAt}) var<storage, read> pieces: array<vec4f>;
@group(0) @binding(${tableAt}) var barrelTable: texture_2d<i32>;
${barrelWordsWgsl}
${strongWgsl}
// One place of a crest, between the two ends of its piece. s: metres along it.
// stage: as far as its shape goes (\`shape_stage\`), and since: how long it has been
// breaking. share: how much of it holds, strong: how strongly it breaks, whole: how strongly it
// would if no beach had taken any of that (its white is torn by this one, \`skin_torn\`).
// white: how far it has turned into white water. later, grow: how its stage and
// its height change along it. fan: how its way turns. tall: the height of its whole wave,
// top: metres that its highest place lies above the sea at rest, tops: how that changes
// along it. drop: how much
// lower than the trough of its wave its foot has to reach (\`crest_drops\`), heights.
// swell: \`skin_swells\` there. before: how white the water is that it runs into. even: \`stage\` and
// \`later\` without the lobes of its lip (\`lip_part\`).
struct Crest { at: vec2f, way: vec2f, fan: f32, high: f32, tall: f32, top: f32, tops: f32, stage: f32, since: f32, share: f32, strong: f32, later: f32, grow: f32, u: f32, s: f32, white: f32, drop: f32, swell: vec2f, before: f32, even: vec2f, whole: f32 }
// The lip does not come down everywhere at once: some of it hurries, some of it
// hangs back, in lobes from a hand's breadth to a few paces wide.
fn lobes(s: f32, u: f32) -> f32 {
  return 0.3 * gnoise(vec2f(s / 4.1 + 23.0, 2.3 * u)) + 0.16 * gnoise(vec2f(s / 0.95, 3.1 * u)) + 0.07 * gnoise(vec2f(s / 0.31 + 11.0, 5.3 * u));
}
fn crest_of(n: u32, f: f32) -> Crest {
  let k = ${PIECE_STRIDE}u * n;
  let a0 = pieces[k];
  let a1 = pieces[k + 1u];
  let a2 = pieces[k + 2u];
  let b0 = pieces[k + 4u];
  let b1 = pieces[k + 5u];
  let b2 = pieces[k + 6u];
  let more = mix(pieces[k + 3u].xyz, pieces[k + 7u].xyz, f);
  let way = normalize(mix(a0.zw, b0.zw, f));
  let one = mix(a1, b1, f);
  let two = mix(a2, b2, f);
  let long = max(distance(a0.xy, b0.xy), 0.05);
  let grow = (sized(b1.x, b1.y, b1.z) - sized(a1.x, a1.y, a1.z)) / long;
  let sunk = vec2f(front_sinks(a1.x, a1.y, a1.z, pieces[k + 3u].z), front_sinks(b1.x, b1.y, b1.z, pieces[k + 7u].z));
  var c = Crest(mix(a0.xy, b0.xy, f), way, one.w, sized(one.x, one.y, one.z), one.x, more.x + barrel_UP * one.x - mix(sunk.x, sunk.y, f), barrel_UP * two.y - (sunk.y - sunk.x) / long, one.y, one.y, 0.0, one.z, two.x, grow, two.z, two.w, 0.0, 0.0, vec2f(0.0), more.y, vec2f(one.y, two.x), one.z + more.z);
  let when = smoothstep(-0.3, 0.6, c.since) * (1.0 - smoothstep(2.0, 2.6, c.since));
  if (when > 0.0) {
    let l = lobes(c.s, c.u);
    c.later += when * 20.0 * (lobes(c.s + 0.05 * (b2.w - a2.w) / long, c.u) - l);
    c.since += when * l;
  }
  let far = shape_stage(c.since, c.strong);
  let even = shape_stage(c.even.x, c.strong);
  c.white = turned_white(c.since);
  c.share = stands_out(c.since, c.strong);
  c.stage = select(far.x, c.since, c.white >= 1.0);
  c.later *= mix(far.y, 1.0, c.white);
  c.even = vec2f(select(even.x, c.even.x, c.white >= 1.0), c.even.y * mix(even.y, 1.0, c.white));
  return c;
}
// How much of those lobes a point of the ribbon has: all of them the lip, and none the back of the
// wave and the face below it. There they were upright stripes, one beside the other, all along it. (x;
// y: how that changes from point to point.)
fn lip_part(p: f32, white: f32) -> vec2f {
  let a = clamp((p - 12.0) / 18.0, 0.0, 1.0);
  let b = clamp((p - 62.0) / 26.0, 0.0, 1.0);
  let part = a * a * (3.0 - 2.0 * a) * (1.0 - b * b * (3.0 - 2.0 * b));
  return vec2f(mix(part, 1.0, white), (1.0 - white) * (a * (1.0 - a) / 3.0 - 3.0 * b * (1.0 - b) / 13.0));
}
fn barrel_texel(p: i32, k: i32) -> vec4i { return textureLoad(barrelTable, vec2i(clamp(p, 0, ${BARREL.points-1}), k), 0); }
// A corner of the ribbon: x, y and which water it is, heights.
fn barrel_corner(stage: f32, p: i32) -> vec3f {
  let r = barrel_rows(stage);
  let k = i32(r.x);
  return ${num(BARREL.scale)} * mix(vec3f(barrel_texel(p, k).xyz), vec3f(barrel_texel(p, k + 1).xyz), r.y);
}
fn barrel_point(c: Crest, p: i32) -> vec3f {
  let r = barrel_corner(mix(c.even.x, c.stage, lip_part(f32(p), c.white).x), p);
  if (c.white <= 0.0 || abs(c.since - c.stage) < 0.01) { return r; }
  return mix(r, barrel_corner(c.since, p), c.white);
}
// Where the lip ends. (In a bulb: at first its front goes farthest, then the middle.)
fn lip_end(c: Crest) -> vec2f { return mix(barrel_point(c, 55).xy, barrel_point(c, 60).xy, smoothstep(0.8, 1.3, c.since)); }
`

// ------------------------------------------------------------ in the picture
const four=f=>[0,1,2,3].map(f).join('\n    ')
// What the picture's shaders need to draw it and to know what they drew
// (after readWgsl, noiseWgsl, packWgsl and the sea's `W`). first: its first binding.
// page, lines: those of the page of the book, that the far sea reads as well.
export const rollWgsl=(first=35,page=42,lines=43,counts=49,seen=59)=>/* wgsl */`
@group(0) @binding(${first+2}) var barrelLine: texture_2d<f32>;
@group(0) @binding(${first+3}) var breaks: texture_2d<u32>;
@group(0) @binding(${first+4}) var rolled: texture_2d<u32>;
// How many pieces each of the four lists holds. And those of them that lie in the picture:
// five numbers a list for what draws them, then which ones they are.
@group(0) @binding(${counts}) var<storage, read> pieceCounts: array<u32>;
@group(0) @binding(${seen}) var<storage, read_write> rollsOut: array<atomic<u32>>;
@group(0) @binding(${seen}) var<storage, read> rollsSeen: array<u32>;
${crestLinesWgsl(page,lines)}
${crestWgsl(first,first+1)}
${linesWgsl}
// The breaking wave that a place belongs to (of): how far ahead of its crest it
// lies, its stage, its height (0: none), and how much of it holds here; and how much the
// waves raise the water there. Outside of the live squares that is looked up in the page
// of the book.
struct Beside { there: vec4f, raised: f32 }
fn breaks_beyond(p: vec2f) -> Beside {
  let none = Beside(vec4f(0.0), 0.0);
  let s = dot(p, vec2f(-B.way.y, B.way.x));
  let y = dot(p, B.way) - B.base;
  let c = s / B.column - f32(B.first);
  let i = i32(floor(c));
  if (i < 0 || i + 1 >= B.columns || abs(y) > B.reach + 40.0) { return none; }
  let f = c - floor(c);
  var nearest = vec2f(30.0, -1.0);
  for (var r = 0; r < B.rows; r++) {
    let k = line_first(r, i);
    let a = lines[k];
    let b = lines[k + ${FOURS}u];
    if (min(a.z, b.z) <= 0.0 || max(a.w, b.w) <= 0.0) { continue; }
    let d = abs(y - mix(a.x, b.x, f));
    if (d < nearest.x) { nearest = vec2f(d, f32(r)); }
  }
  if (nearest.y < 0.0) { return none; }
  // (Straight from it, as the ribbon is laid. With the way across alone the mesh went down
  // beside the ribbon where a crest bends, and one saw the bed there, in dark lines along it.)
  let there = ahead_of(i32(nearest.y), s, y);
  let l = there.l;
  let x = there.x;
  if (l.at.z <= 0.0 || x < -3.2 * l.at.z || x > 5.0 * l.at.z) { return none; }
  return Beside(vec4f(x, l.at.yz, l.at.w * line_fades(p)), l.raised - front_sinks(l.at.z, l.at.y, l.at.w, l.taken));
}
fn breaks_at(p: vec2f) -> Beside {
  let g = S.grids[1];
  let o = p - g.xy;
  if (g.w < 1.5 || min(min(o.x, o.y), min(g.z - o.x, g.z - o.y)) < 3.0) { return breaks_beyond(p); }
  let n = i32(textureDimensions(breaks).x);
  let q = p * f32(n) / g.z - 0.5;
  let a = vec2i(floor(q));
  let f = q - floor(q);
  var sum = vec4f(0.0);
  var lifts_ = 0.0;
  var whole = 0.0;
  var most = vec2f(0.0);
  for (var k = 0; k < 4; k++) {
    let c = vec2i(k & 1, k >> 1);
    let packed = textureLoad(breaks, (((a + c) % n) + n) % n, 0).xy;
    let s = unpack_break(packed);
    if (s.z <= 0.0) { continue; }
    let w = select(1.0 - f.x, f.x, c.x == 1) * select(1.0 - f.y, f.y, c.y == 1);
    // (Not between one that is over and one that has not begun.)
    if (whole > 0.0 && abs(s.y - most.y) > 4.0) { if (w <= most.x) { continue; } sum = vec4f(0.0); lifts_ = 0.0; whole = 0.0; }
    if (w > most.x || whole <= 0.0) { most = vec2f(w, s.y); }
    sum += w * s;
    lifts_ += w * break_raised(packed);
    whole += w;
  }
  if (whole <= 0.0) { return Beside(vec4f(0.0), 0.0); }
  return Beside(vec4f(sum.xyz / whole, sum.w), lifts_ / whole);
}
// Where the mesh of the fields has to lie there. Under the wave it goes down, so
// that it stays inside of it: to which level (x), and how much of the way (y).
// Under the foot of white water it lies as it does ahead of that, and not as the live water comes up there: at
// which level (z), and how much so (w). quad: metres between its corners, reads: how wide a piece
// of the live water each of them reads.
// How far it has gone down where so much of the ribbon's shape holds: it does so inside of the ribbon only.
fn gives_way(share: f32) -> f32 { return clamp((share - 0.1) / 0.5, 0.0, 1.0); }
fn roll_under(p: vec2f, quad: f32, reads: f32) -> vec4f {
  let found = breaks_at(p);
  let r = found.there;
  if (r.z <= 0.0) { return vec4f(0.0); }
  let size = sized(r.z, r.y, r.w);
  let x = r.x / size;
  var much = gives_way(stands_out(r.y, r.w) * rolls_when(r.y));
  // (Farther off its corners are paces apart. Each goes down only where those on both sides of it, along
  // the crest, do so too: or the quad between one that lies level and one below the ribbon would stand
  // beside the end of the wave, like a pane of glass.)
  if (quad > 0.3 && much > 0.0) {
    for (var j = -1.0; j < 1.5; j += 2.0) {
      let b = breaks_at(p + j * quad * vec2f(-B.way.y, B.way.x)).there;
      much = min(much, select(0.0, gives_way(stands_out(b.y, b.w) * rolls_when(b.y)), b.z > 0.0));
    }
  }
  let toe = toe_when(r.y);
  var o = vec4f(0.0, 0.0, 0.0, much * come_down(r.y) * smoothstep(toe - 1.6, toe - 1.2, x) * (1.0 - smoothstep(toe + 0.1, toe + 0.36, x)));
  if (o.w > 0.0) { o.z = S.datum + water_vertex(surfaces, p + B.way * (toe + 0.55 - x) * size, reads, S.grids, S.beyond).x; }
  o.y = much * clears_where(x, r.y);
  if (o.y <= 0.0) { return o; }
  let d = quad / size + 0.12;
  let here = broken_lines(x, r.y, r.w);
  let low = min(here.y, min(broken_lines(x - d, r.y, r.w).y, broken_lines(x + d, r.y, r.w).y));
  o.x = S.datum + S.tide.x + found.raised + barrel_UP * r.z - (1.06 + 0.36 * here.w - low) * size;
  // (In the body of white water it comes up right behind its front.)
  o.x = mix(o.x, min(o.x, o.z), o.w);
  return o;
}
// The water before white water may lie lower than the trough of its wave would: so
// much farther down its front has to reach, heights.
fn crest_drops(c: Crest) -> f32 {
  let come = come_down(c.since) * c.white;
  if (come <= 0.0) { return 0.0; }
  let before = water_vertex(surfaces, c.at + c.way * (toe_when(c.since) + 0.35) * c.high, 0.25, S.grids, S.beyond).x - S.tide.x;
  return clamp((c.top - before) / c.high - 1.0, 0.0, 1.5) * come;
}
// All of it is so much taller: how much of that a place has that lies so far ahead
// (x), and how that changes (y).
fn front_drops(x: f32, c: Crest) -> vec2f {
  let t = clamp((x - toe_when(c.since) + 1.0) / 0.6, 0.0, 1.0);
  return c.drop * vec2f(t * t * (3.0 - 2.0 * t), 10.0 * t * (1.0 - t));
}
// What tells the places along a crest apart must not go by how high the wave is that
// very moment and there: that grows and sinks, and all that is on it would slide along
// with that. So its patterns are of fixed sizes, each twice the one before, and where
// the wave outgrows one that goes over into the next.
// x: metres that the one is long which suits it, y: which of them that is, z: how much
// there is of the next.
fn skin_step(high: f32) -> vec3f {
  let l = log2(max(high, 0.1));
  return vec3f(0.8 * exp2(floor(l)), floor(l), smoothstep(0.15, 0.85, fract(l)));
}
// No stretch of white water is like the next. Here it stands high and closed, there it lies
// low and open (x), and its front runs ahead or stays behind (y): over some three wave
// heights, and over ten. About -1..1.
fn skin_swells(s: f32, since: f32, u: f32, high: f32) -> vec2f {
  let k = skin_step(high);
  var o = vec2f(0.0);
  for (var i = 0.0; i < 1.5; i += 1.0) {
    let share = select(1.0 - k.z, k.z, i > 0.5);
    if (share < 0.005) { continue; }
    let x = s / (k.x * exp2(i));
    let v = 2.3 * u + 0.16 * since + 3.7 * (k.y + i);
    o += share * (1.9 * vec2f(gnoise(vec2f(x / 9.0, v)), gnoise(vec2f(x / 9.0 + 57.0, v))) + 1.5 * vec2f(gnoise(vec2f(x / 3.4 + 31.0, 1.7 * v)), gnoise(vec2f(x / 3.4 + 83.0, 1.7 * v))));
  }
  return o / sqrt(k.z * k.z + (1.0 - k.z) * (1.0 - k.z));
}
// A line that runs unevenly, in lobes from a wave's height to two of them long. -1..1.
fn skin_lobes(s: f32, high: f32, turns: f32, seed: f32) -> f32 {
  let l = floor(log2(max(high, 0.1)));
  var h = 0.0;
  for (var k = 0; k < 3; k++) {
    let level = l + f32(k);
    let x = exp2(level) / max(high, 0.1);
    h += smoothstep(0.5, 1.0, x) * (1.0 - smoothstep(2.0, 4.0, x)) * gnoise(vec2f(s * exp2(-level) + seed + 5.3 * level, 1.3 * turns));
  }
  return h;
}
// White water is no wall. Along the crest its foot runs ahead here and stays
// behind there (x, heights), and it stands high and low (y, so many times).
fn uneven(c: Crest) -> vec2f {
  let turns = 1.7 * c.u + 0.12 * c.since;
  let much = c.share * smoothstep(barrel_LANDS, barrel_LANDS + 1.2, c.since);
  return vec2f(much * (0.21 * skin_lobes(c.s, c.high, turns, 0.0) + 0.16 * c.swell.y),
    mix(1.0, mix(0.72, 1.0, smoothstep(0.5, 0.93, c.strong)) * (1.0 + 0.165 * skin_lobes(c.s, c.high, turns, 57.0) + 0.14 * clamp(c.swell.x, -1.6, 1.6)), much));
}
// Which places of its skin go along with that: from the slope behind it to a bit
// ahead of its foot.
fn uneven_where(x: f32, since: f32) -> vec2f {
  let toe = toe_when(since);
  return vec2f(smoothstep(toe - 1.1, toe - 0.35, x) * (1.0 - smoothstep(toe + 0.03, toe + 0.8, x)), smoothstep(-0.9, 0.5, x));
}
// (As \`whiteTop\` in barrel-after.js has it, to a few hundredths.)
fn white_top(since: f32) -> f32 {
  let t = max(since - barrel_LANDS, 0.0);
  let climbs = 1.0 - min(t / 4.2, 1.0);
  return 1.22 - 1.12 * climbs * sqrt(climbs) - 0.24 * smoothstep(4.2, 8.5, t);
}
// The front of white water is no wall as it is in the table: it slumps, and its foot
// runs out ahead of it. How much farther ahead a place of it lies, heights.
fn slumps(x: f32, y: f32, c: Crest) -> f32 {
  let much = 0.5 * (1.0 + 0.6 * c.drop) * c.white * smoothstep(barrel_LANDS + 0.1, barrel_LANDS + 1.6, c.since);
  if (much <= 0.0) { return 0.0; }
  let top = white_top(c.since);
  let toe = toe_when(c.since);
  let low = clamp(1.0 - y / top, 0.0, 1.0);
  return much * low * sqrt(low) * smoothstep(toe - 0.35 - 0.38 * top, toe - 0.12, x);
}
// How far up its skin a place lies, from its foot over the top and back, metres,
// and where that parts. (Counted from where its foot would be if it had not to
// reach farther down.)
fn skin_way(x: f32, y: f32, c: Crest) -> f32 {
  let top = white_top(c.since);
  let toe = toe_when(c.since);
  let front = 0.2 + 0.38 * top;
  let back = max(toe - front - x, 0.0);
  let low = front_drops(x, c).x * max(1.0 - y, 0.0);
  let to = vec2f(min(toe - x, front), mix(y - low, top, smoothstep(0.0, 0.6, back)) + c.drop);
  let on = vec2f(max(to.x, 0.0), to.y);
  return c.high * (length(on) * (1.0 + 0.14 * on.x / front) + min(to.x, 0.0) + 1.15 * back - 0.09 * (1.0 - exp(-back / 0.3)) - c.drop);
}
// How much of it stands up in heaps, of so much white water at such a stage.
fn stands_up(white: f32, since: f32) -> f32 { return white * mix(0.5, 0.8, smoothstep(barrel_LANDS + 0.4, barrel_LANDS + 1.7, since)) * smoothstep(barrel_LANDS - 0.1, barrel_LANDS + 0.35, since); }
// The same between its points, for one pixel: how it goes on to the next point
// (along) and with the stage (later); how far it is through the water behind
// it, heights, how much of the sky it sees, and how deep under the top of the
// wave the water lies that one looks into there, heights.
struct Curve { at: vec3f, along: vec3f, later: vec3f, thick: f32, sky: f32, deep: f32 }
fn barrel_curve(stage: f32, q: f32) -> Curve {
  let rows = barrel_rows(stage);
  let k = i32(rows.x);
  let g = rows.y;
  let i = clamp(i32(floor(q)), 0, ${BARREL.points-2});
  let t = clamp(q - f32(i), 0.0, 1.0);
  let w = 0.5 * vec4f(((-t + 2.0) * t - 1.0) * t, (3.0 * t - 5.0) * t * t + 2.0, ((-3.0 * t + 4.0) * t + 1.0) * t, (t - 1.0) * t * t);
  let d = 0.5 * vec4f((-3.0 * t + 4.0) * t - 1.0, (9.0 * t - 10.0) * t, (-9.0 * t + 8.0) * t + 1.0, (3.0 * t - 2.0) * t);
  ${four(j=>`let a${j} = barrel_texel(i + ${j-1}, k);
    let b${j} = barrel_texel(i + ${j-1}, k + 1);`)}
  let now = ${[0,1,2,3].map(j=>`w.${'xyzw'[j]} * vec3f(a${j}.xyz)`).join(' + ')};
  let next = ${[0,1,2,3].map(j=>`w.${'xyzw'[j]} * vec3f(b${j}.xyz)`).join(' + ')};
  let along = ${[0,1,2,3].map(j=>`d.${'xyzw'[j]} * mix(vec3f(a${j}.xyz), vec3f(b${j}.xyz), g)`).join(' + ')};
  let lit = vec4<u32>(vec4i(a1.w, a2.w, b1.w, b2.w)) & vec4<u32>(0xffffu);
  let share = vec4f((1.0 - t) * (1.0 - g), t * (1.0 - g), (1.0 - t) * g, t * g);
  let thick = vec4f(lit >> vec4<u32>(10u)) / 63.0;
  return Curve(${num(BARREL.scale)} * mix(now, next, g), ${num(BARREL.scale)} * along, ${num(BARREL.scale)} / rows.z * (next - now),
    4.0 * dot(share, thick * thick), dot(share, vec4f((lit >> vec4<u32>(5u)) & vec4<u32>(31u))) / 31.0, 0.04 * dot(share, vec4f(lit & vec4<u32>(31u))));
}
fn curve_of(c: Crest, q: f32) -> Curve {
  let lip = lip_part(q, c.white);
  var a = barrel_curve(mix(c.even.x, c.stage, lip.x), q);
  a.along += (c.stage - c.even.x) * lip.y * a.later;
  if (c.white <= 0.0 || abs(c.since - c.stage) < 0.01) { return a; }
  let b = barrel_curve(c.since, q);
  return Curve(mix(a.at, b.at, c.white), mix(a.along, b.along, c.white), mix(a.later, b.later, c.white), mix(a.thick, b.thick, c.white), mix(a.sky, b.sky, c.white), mix(a.deep, b.deep, c.white));
}

// The ribbon over one piece of a crest: ${BARREL.points} points of the table by ${ROLL_ROWS} rows.
// edge: metres along the crest, which breaker, stage, height. back: how far it is from
// there to the end of the lip in a straight line, heights: about as far on top of it as
// beneath.
struct Rolling { @builtin(position) at: vec4f, @location(0) away: f32, @location(1) point: f32, @location(2) along: f32, @location(3) share: f32, @location(4) @interpolate(flat) piece: u32, @location(5) edge: vec4f, @location(6) back: f32 }
// (The threads that a lip tears into: as fine as they are on most waves of this sea.)
fn skin_long() -> f32 { return 0.8 * max(W.usual, 0.3); }
// The edge of the lip tears into strands, farther and farther back while it falls:
// whether it is gone here. back: metres from its end. (What is gone somewhere is gone
// from there to its end, or one would see a row of holes with a rim below them. And
// not before it hangs over: until then this is the front of the wave itself.)
// (Once it is down there is no gap between it and what it struck.) fine: metres to a pixel.
fn torn_away(edge: vec4f, back: f32, fine: f32) -> bool {
  let size = sqrt(skin_long());
  let reach = 0.22 * edge.w * smoothstep(0.7, 1.6, edge.z) * (1.0 - smoothstep(barrel_LANDS - 0.1, barrel_LANDS + 0.12, edge.z));
  if (back >= reach) { return false; }
  let a = edge.x / size;
  let b = back / size;
  let n = 0.6 * gnoise(vec2f(a / 0.5 + 3.0, 1.9 * edge.y + 0.3 * edge.z)) + 0.5 * gnoise(vec2f(a / 0.12, 2.9 * edge.y + 0.6 * edge.z + b / 1.2)) * (1.0 - smoothstep(0.3, 0.9, fine / (0.12 * size)))
    + 0.45 * gnoise(vec2f(a / 0.04 + 7.0, 4.1 * edge.y + edge.z + b / 0.5)) * (1.0 - smoothstep(0.3, 0.9, fine / (0.04 * size)));
  return n < mix(-1.3, 0.8, pow(1.0 - back / reach, 1.4));
}
// White water does not stand evenly: here it heaps up, there it is hollow, a wave's
// height from one to the next, and that comes and goes as fast as what flies up
// from it (clumps-wgsl.js). s: metres along the crest, way: heights up from its
// foot. About -1..1.
// Behind its top it leaves behind what it was: ridges, side by side, each from one
// blow of what comes down in front. So what came down at one moment lies in one
// line there, along the crest where that broke as a whole, and slantwise where it
// broke place after place.
// (Here they crowd together and there they stand far apart, or it would be a row of keys.)
fn skin_hills_of(x: f32, way: f32, since: f32, u: f32) -> f32 {
  let q = vec2f(x + 1.3 * gnoise(vec2f(x / 2.9, 3.7 * u)), way);
  let behind = smoothstep(1.1, 1.7, way);
  var h = 0.0;
  if (behind < 1.0) {
    let t = since * 0.55;
    h += (1.0 - behind) * (1.5 * gnoise(vec2f(q.x / 0.95 + 0.7 * t + 7.1 * u, q.y / 0.8 - 0.8 * t)) + 1.5 * gnoise(vec2f(q.x / 0.85 - 0.7 * t - 3.3 * u, q.y / 0.75 + 31.0 - 0.6 * t)));
  }
  if (behind > 0.0) {
    let left = (since - way / skin_LEAVES) * skin_LEAVES;
    h += behind * (1.7 * gnoise(vec2f(q.x / 1.2 + 5.3 * u, left / 0.24 + 1.1 * gnoise(vec2f(q.x / 0.6, 3.1 * u + 0.7 * left)))) + 1.1 * gnoise(vec2f(q.x / 0.33 - 3.7 * u, left / 0.17 + 17.0)));
  }
  return h;
}
fn skin_hills(s: f32, way: f32, since: f32, u: f32, high: f32) -> f32 {
  let k = skin_step(high);
  var h = 0.0;
  if (k.z < 0.995) { h += (1.0 - k.z) * skin_hills_of(s / k.x + 7.3 * k.y, way, since, u); }
  if (k.z > 0.005) { h += k.z * skin_hills_of(0.5 * s / k.x + 7.3 * (k.y + 1.0), way, since, u); }
  return h / sqrt(k.z * k.z + (1.0 - k.z) * (1.0 - k.z));
}
const skin_SOFT: f32 = 0.022;       // heights that these puffs seem to stand out of it
const skin_LEAVES: f32 = 0.85;      // heights that what lies behind its top falls back in a stage
// How far they stand out of it, heights: less behind its top.
fn skin_stands(way: f32) -> f32 { return mix(0.05, 0.022, smoothstep(1.1, 1.7, way)); }
// And what drifts over its front, finer and softer: puffs that come and go. -1..1.
fn skin_haze(x: f32, way: f32, since: f32, u: f32) -> f32 {
  let q = vec2f(x, way + 0.26 * since);
  let t = 0.6 * since;
  return 1.3 * (gnoise(vec2f(q.x / 0.36 + t + 3.7 * u, q.y / 0.30 - 0.5 * t)) + gnoise(vec2f(q.x / 0.33 - t - 5.1 * u, q.y / 0.28 + 11.0 + 0.4 * t)))
    + 0.9 * (gnoise(vec2f(q.x / 0.15 + 2.1 * t, q.y / 0.13 + 1.3 * u)) + gnoise(vec2f(q.x / 0.14 - 2.0 * t + 9.0, q.y / 0.12 - 2.3 * u)));
}
// The same as it looks from the side. They stand out of it, so nobody ever sees them
// drawn together to upright streaks as what is painted on a wall would be. long: how
// long they have to be along the crest for that and for such a wave: 2 to so many metres.
fn skin_puffs(s: f32, way: f32, since: f32, u: f32, long: f32) -> f32 {
  let low = floor(long);
  let part = smoothstep(0.15, 0.85, long - low);
  var h = 0.0;
  if (part < 0.995) { h += (1.0 - part) * skin_haze(s * exp2(-low) + 7.3 * low, way, since, u); }
  if (part > 0.005) { h += part * skin_haze(s * exp2(-low - 1.0) + 7.3 * (low + 1.0), way, since, u); }
  return h / sqrt(part * part + (1.0 - part) * (1.0 - part));
}
// Where it breaks but weakly, and towards the ends of what breaks (\`ragged\`), its white is
// torn: how much there is of it. Its lower edge climbs from the foot to the crest, over five
// to nine times the height of the wave: at the very end it is a thin white line along the
// crest, and hangs down the front from there in tongues, with the green front going on below.
// (So it is in films. Else a break looks like a slab of something, cut off at both ends.)
// What runs out on a beach gets lower and stays white to its toe: strong: without what the beach took.
// s, since: metres along the crest, its stage; up: metres up from its foot, high: how high
// the wave is, fine: metres to a pixel.
fn skin_torn(s: f32, since: f32, strong: f32, up: f32, high: f32, fine: f32) -> f32 {
  let late = smoothstep(barrel_LANDS + 0.2, barrel_LANDS + 1.1, since);
  if (late <= 0.0 || strong >= 0.56) { return 1.0; }
  // How far it is from the end, 0 to 1: that is how the strength grows from there on (\`ends_\`
  // in barrel-book.js).
  let inwards = 1.0 - sqrt(max(1.0 - strong / 0.56, 0.0));
  let k = skin_step(high);
  let way = up / max(high, 0.05);
  var n = 0.0;
  for (var i = 0.0; i < 1.5; i += 1.0) {
    let share = select(1.0 - k.z, k.z, i > 0.5);
    if (share < 0.005) { continue; }
    let size = k.x * exp2(i);
    let v = 5.1 * (k.y + i);
    n += share * (0.9 * gnoise(vec2f(s / (0.6 * size) + v, up / (1.6 * size) - 0.35 * since)) + 1.1 * gnoise(vec2f(s / (0.19 * size) - v, up / (0.45 * size) - 0.8 * since)));
  }
  n = n / sqrt(k.z * k.z + (1.0 - k.z) * (1.0 - k.z))
    + 0.7 * gnoise(vec2f(s / 0.17, up / 0.2 - 1.4 * since)) * (1.0 - smoothstep(0.05, 0.15, fine))
    + 0.5 * gnoise(vec2f(s / 0.06 + 5.0, up / 0.06 - 2.7 * since)) * (1.0 - smoothstep(0.02, 0.05, fine));
  // (Heights from its edge inwards, up its front or over its back.)
  let inside = min(way - mix(1.0, -0.5, inwards), mix(1.4, 5.5, inwards) - way);
  return smoothstep(-0.2, 0.2, inside + 0.4 * n + 3.0 * (1.0 - late));
}
// A corner of it: where it lies (at: x ahead, y up, heights), without its heaps;
// much: how much of it stands up in those; out: which way it faces there; way: how
// far up it that is (\`skin_way\`).
struct Skin { at: vec2f, much: f32, out: vec2f, way: f32 }
fn roll_skin(c: Crest, point: i32, r: vec3f) -> Skin {
  var one = barrel_point(c, max(point - 1, 0)).xy;
  var two = barrel_point(c, min(point + 1, ${BARREL.points-1})).xy;
  // (Where the lip went in many of them lie on one spot for a moment.)
  for (var wide = 4; wide < 40 && distance(one, two) < 0.012; wide *= 3) {
    one = barrel_point(c, max(point - wide, 0)).xy;
    two = barrel_point(c, min(point + wide, ${BARREL.points-1})).xy;
  }
  var s = Skin(r.xy, 0.0, vec2f(one.y - two.y, two.x - one.x) / max(distance(one, two), 1e-5), 0.0);
  if (c.white > 0.0) {
    let e = uneven(c);
    let there = uneven_where(r.x, c.since);
    s.at = vec2f(r.x + e.x * there.x + slumps(r.x, r.y, c), r.y * mix(1.0, e.y, there.y));
    // (Where its foot has dived under the water ahead nothing stands on it any more.)
    let toe = toe_when(c.since);
    let dives = come_down(c.since);
    s.much = stands_up(barrel_lines(r.x, c.since).w * c.share, c.since) * (1.0 - smoothstep(toe + mix(0.002, 0.06, dives), toe + mix(0.05, 0.15, dives), r.x));
    s.way = skin_way(r.x, r.y, c);
  }
  return s;
}
// Close to the eye the ribbon gives way to the live water, and the mesh of the fields does not
// go down there: the waterline on the lens (below.js) is that of the mesh. The two differ by a
// hand on the back of a wave, and as that passed over the eye one looked into it, and through it
// down onto the bed. level: of the live water.
fn roll_far_off(p: vec2f, level: f32) -> f32 { return smoothstep(0.3, 2.0, distance(vec3f(p.x, S.datum + level, p.y), S.eye.xyz)); }
// Where in the world that is, and how much of its shape holds there. b: the same without that.
fn roll_spot(c: Crest, x: f32, up: f32, b: f32) -> vec4f {
  let p = c.at + c.way * x * c.high;
  let found = water_vertex(surfaces, p, 0.25, S.grids, S.beyond);
  let own = S.tide.x + c.top - (1.0 - up) * c.high;
  // (Not the lip over the head of whoever stands in the tube.)
  let lip = smoothstep(-0.3, 0.1, x) * smoothstep(0.35, 0.7, abs(own - found.x));
  let share = b * mix(roll_far_off(p, found.x), 1.0, lip);
  // (The small waves lift both sides of a lip alike.)
  return vec4f(p.x, S.datum + mix(found.x, own, share)
    + waves_at(p, 0.25, found) + water_ripple_height(ripples, smp, p, 0.25, S.ripples), p.y, share);
}
fn roll_corner(i: u32, n: u32) -> Rolling {
  let point = i32(i % ${BARREL.points}u);
  let along = f32(i / ${BARREL.points}u) / ${num(ROLL_ROWS-1,1)};
  var c = crest_of(n, along);
  c.drop = crest_drops(c);
  c.swell = skin_swells(c.s, c.since, c.u, c.high);
  let r = barrel_point(c, point);
  let b = c.share * rolls_when(c.since) * ribbon_where(r.x, c.since);
  var x = r.x;
  var up = r.y;
  var over = 0.0;
  if (c.white > 0.0) {
    let s = roll_skin(c, point, r);
    over = c.white * b * (1.0 - smoothstep(-0.35, 0.0, r.x - toe_when(c.since))) * c.high;
    x = s.at.x;
    up = s.at.y;
    if (s.much > 0.0) {
      let way = s.way / c.high;
      let h = s.much * skin_stands(way) * skin_hills(c.s, way, c.since, c.u, c.high);
      x += s.out.x * h;
      up += s.out.y * h;
    }
    // Its foot reaches down to the water before it, and there it dives.
    up -= ribbon_dives(r.x, c.since) + front_drops(r.x, c).x * max(1.0 - r.y, 0.0);
  }
  let lies = roll_spot(c, x, up, b);
  let v = S.view * vec4f(lies.xyz, 1.0);
  var spot = S.proj * v;
  if (S.proj[3].z < 0.0) { spot.z -= 1.8e-7 * spot.w; }
  // (The water that runs along under white water does not come up through it: that lies
  // over whatever is no more than a hand higher. So it counts as nearer than it is.)
  let near = min(min(0.08 / max((S.eye.y - lies.y) / max(-v.z, 1.0), 0.12), 0.4) * over, -0.3 * v.z);
  if (near > 0.0) {
    let one = S.proj * (v + vec4f(0.0, 0.0, near, 0.0));
    spot.z = one.z / one.w * spot.w;
  }
  return Rolling(spot, -v.z, f32(point), along, lies.w * ribbon_ends(r.x, c.since), n, vec4f(c.s, c.u, c.since, c.high), distance(r.xy, lip_end(c)));
}
// Where each of the lists begins.
fn first_piece(list: u32) -> u32 { return select(select(select(0u, ${FIRST_PIECES[1]}u, list == 1u), ${FIRST_PIECES[2]}u, list == 2u), ${FIRST_PIECES[3]}u, list == 3u); }
// Whether any of a ball lies in the picture.
fn in_picture(world: vec3f, radius: f32) -> bool {
  let v = S.view * vec4f(world, 1.0);
  if (-v.z < -radius) { return false; }
  let clip = S.proj * v;
  let x = S.proj[0].x;
  let y = S.proj[1].y;
  return abs(clip.x) <= clip.w + radius * sqrt(1.0 + x * x) + 0.2 && abs(clip.y) <= clip.w + radius * sqrt(1.0 + y * y) + 0.2;
}
// Which pieces lie in the picture: hardly one in ten. (A crest is some hundred metres long and
// goes past on both sides of the eye, and each piece near it has nine hundred corners.)
@compute @workgroup_size(64)
fn roll_sees(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= pieceCounts[5u * id.y + 1u]) { return; }
  let first = first_piece(id.y);
  let one = crest_of(first + id.x, 0.0);
  let two = crest_of(first + id.x, 1.0);
  // (What has no share in the water yet would be left out pixel by pixel: roll_gone.)
  if (max(one.share, two.share) * rolls_when(max(one.since, two.since)) < 0.004) { return; }
  // (It reaches three heights ahead of its crest and as many behind it.)
  let high = max(one.high, two.high);
  let middle = 0.5 * (one.at + two.at);
  if (!in_picture(vec3f(middle.x, S.datum + S.tide.x + 0.5 * (one.top + two.top - high), middle.y), 0.5 * distance(one.at, two.at) + 3.5 * high + 0.3)) { return; }
  let n = atomicAdd(&rollsOut[5u * id.y + 1u], 1u);
  atomicStore(&rollsOut[20u + first + n], first + id.x);
}
@vertex
fn roll_near(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Rolling { return roll_corner(i, rollsSeen[20u + n]); }
@vertex
fn roll_middle(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Rolling { return roll_corner(i, rollsSeen[20u + first_piece(1u) + n]); }
@vertex
fn roll_far(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Rolling { return roll_corner(i, rollsSeen[20u + first_piece(2u) + n]); }
@vertex
fn roll_distant(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Rolling { return roll_corner(i, rollsSeen[20u + first_piece(3u) + n]); }
struct Rolls { @location(0) away: f32, @location(1) which: u32 }
fn roll_gone(c: Rolling) -> bool {
  return c.share < 0.004 || (c.edge.z < 2.2 && torn_away(c.edge, c.back * c.edge.w, c.away / S.eye.w));
}
fn roll_mark(c: Rolling, point: f32) -> u32 {
  return (c.piece << 19u) | ((1u + u32(round(clamp(point / ${num(BARREL.points-1,1)}, 0.0, 1.0) * 8190.0))) << 6u) | u32(round(clamp(c.along, 0.0, 1.0) * 63.0));
}
@fragment
fn rolls(c: Rolling) -> Rolls {
  if (roll_gone(c)) { discard; }
  return Rolls(c.away, roll_mark(c, c.point));
}
// What a pixel of the ribbon shows. from_: which water it is, as a place on the
// level of the fields. n: the way its surface faces, over: along the wave's
// back and front, on to the tip and back; side: along the crest. long: how much
// the water there is drawn out along \`over\`. share: how much of all this holds,
// nothing where the ribbon lies on the level of the fields. thick, deep: metres.
// stage: how long it has been breaking. white: how much of it is white water
// that stands up, skin: how far up that a place lies (\`skin_way\`). crest: metres along
// it, and which it is. goes: how far one gets in the table for a step along \`over\`.
// patches: \`skin_torn\`.
struct Roll { from_: vec2f, way: vec2f, n: vec3f, over: vec3f, side: vec3f, long: f32, share: f32, thick: f32, deep: f32, sky: f32, stage: f32, strong: f32, high: f32, x: f32, y: f32, point: f32, sinks: f32, white: f32, skin: f32, crest: vec2f, goes: vec2f, patches: f32 }
// Once a wave has come down the water does not go with it any more. What floats in its way goes
// a little forward on its front, the higher up the farther, and so it lies drawn out over that
// front: where it lies at rest, for a place x heights ahead and y up; and how far on from there
// it is a step along the wave farther (go). (Were it the place straight below, a steep front
// would show one and the same all the way down: foam hung there in stripes, like a curtain.)
const barrel_LEADS: f32 = 0.72;
fn lies_for(at: vec2f, much: f32) -> f32 { return at.x - barrel_LEADS * much * max(at.y, 0.0) * smoothstep(-1.6, 0.9, at.x); }
fn lies_on(at: vec2f, go: vec2f, much: f32) -> f32 {
  let t = clamp((at.x + 1.6) / 2.5, 0.0, 1.0);
  return go.x - barrel_LEADS * much * (go.y * t * t * (3.0 - 2.0 * t) + max(at.y, 0.0) * 2.4 * t * (1.0 - t) * go.x);
}
// from_: where the water is from that one sees there, own: how much so. (Where the wave
// has long come down it is what lies there anyway.)
struct Rolled { c: Crest, r: Curve, off: f32, from_: vec2f, own: f32, point: f32 }
// q: what \`rolls\` left there, place: where in the world the pixel is.
fn roll_open(q: u32, place: vec3f) -> Rolled {
  // (The picture keeps to a centimetre or so where along its piece it is: where
  // in the world it is tells the rest. A look that went on into the heaps can
  // have come out beside it.)
  let k = ${PIECE_STRIDE}u * (q >> 19u);
  let a = pieces[k];
  let b = pieces[k + 4u];
  var f = f32(q & 63u) / 63.0;
  for (var i = 0; i < 2; i++) {
    let ahead = normalize(mix(a.zw, b.zw, f));
    let along = vec2f(-ahead.y, ahead.x);
    let to = place.xz - mix(a.xy, b.xy, f);
    f = clamp(f + clamp(dot(to, along) / max(dot(b.xy - a.xy, along) + dot(b.zw - a.zw, along) * dot(to, ahead), 0.05), -0.6, 0.6), -0.7, 1.7);
  }
  var c = crest_of(q >> 19u, f);
  c.drop = crest_drops(c);
  c.swell = skin_swells(c.s, c.since, c.u, c.high);
  let point = (f32((q >> 6u) & 8191u) - 1.0) / 8190.0 * ${num(BARREL.points-1,1)};
  var r = curve_of(c, point);
  let side = vec2f(-c.way.y, c.way.x);
  let off = dot(place.xz - c.at, side);
  // (Across it the picture knows it to a centimetre or two as well. With the eye a hand above
  // the water that showed, as small tiles one beside the other. There too the place tells the
  // rest, on all but the steepest of it.)
  let rest = clamp((dot(place.xz - c.at, c.way) / c.high - r.at.x) * r.along.x / max(dot(r.along.xy, r.along.xy), 1e-8), -0.05, 0.05);
  r.at += rest * r.along;
  // (Once it has come down the water is mixed up: there it is what is there.)
  let much = c.share * rolls_when(c.since) * ribbon_where(r.at.x, c.since);
  let own = much * smoothstep(2.4, 1.4, c.since);
  return Rolled(c, r, off, c.at + c.way * mix(lies_for(r.at.xy, much), r.at.z, own) * c.high + side * off, own, point + rest);
}
// level, lean: of the fields there, above the sea at rest: before and behind the
// wave and at its ends the ribbon goes over into that. fine: metres to a pixel.
fn roll_face(o: Rolled, level: f32, lean: vec2f, fine: f32) -> Roll {
  let c = o.c;
  let r = o.r;
  let way = vec3f(c.way.x, 0.0, c.way.y);
  let side = vec3f(-c.way.y, 0.0, c.way.x);
  let when = c.share * rolls_when(c.since);
  let b = when * ribbon_where(r.at.x, c.since);
  let over = 25.0 * when * (ribbon_where(r.at.x + 0.02, c.since) - ribbon_where(r.at.x - 0.02, c.since)) * (r.at.y - 1.0 + (c.top - level) / c.high);
  let drops = front_drops(r.at.x, c);
  let below = max(1.0 - r.at.y, 0.0);
  let on_ = vec3f(0.0, b * (r.along.y * (1.0 + select(0.0, drops.x, below > 0.0)) - below * drops.y * r.along.x) + ((1.0 - b) * dot(lean, c.way) + over) * r.along.x, 0.0);
  var along = way * r.along.x + on_;
  var turns = c.high * mix(c.even.y, c.later, lip_part(o.point, c.white).x) * r.later.xy + c.grow * vec2f(r.at.x, r.at.y - 1.0) + vec2f(0.0, c.tops);
  var white = 0.0;
  var leans = 0.0;
  if (c.white > 0.0) {
    white = barrel_lines(r.at.x, c.since).w * c.share;
    let on = r.along.xy * (0.02 / max(length(r.along.xy), 1e-4));
    leans = (slumps(r.at.x + on.x, r.at.y + on.y, c) - slumps(r.at.x - on.x, r.at.y - on.y, c)) * 25.0 * length(r.along.xy);
    var beside = c;
    beside.s += 0.1;
    let there = uneven_where(r.at.x, c.since);
    // (Its light comes from deep within: folds that run all the way down it show less.)
    turns += (uneven(beside) - uneven(c)) * (10.0 - 6.0 * white) * c.high * vec2f(there.x, r.at.y * there.y);
  }
  along += way * leans;
  let across = side * (1.0 + c.fan * r.at.x * c.high) + way * turns.x + vec3f(0.0, b * turns.y + (1.0 - b) * dot(lean, side.xz), 0.0);
  let whole = length(along);
  let on_there = mix(abs(lies_on(r.at.xy, r.along.xy, b)), r.along.z, smoothstep(2.4, 1.4, c.since));
  let skin = skin_way(r.at.x, r.at.y, c);
  let patches = skin_torn(c.s, c.since, c.whole, skin + c.drop * c.high, c.high, fine);
  return Roll(o.from_, c.way, normalize(cross(across, along)), along / max(whole, 1e-6), side, mix(1.0, clamp(whole / max(on_there, 0.2 * whole), 0.6, 5.0), b), b,
    r.thick * c.high, r.deep * c.high, r.sky, c.since, c.strong, c.high, r.at.x, r.at.y, o.point, smoothstep(1.4, 2.2, c.since), white * patches, skin, vec2f(c.s, c.u), r.along.xy / max(whole, 1e-6), patches);
}
// The heaps of its white water, for one pixel. much: how much of them there is,
// behind: how much of that lies behind its top. lean: how they do, along the crest (x)
// and up the skin (y), raw: how high it is among them. open: how much of the sky it
// sees between them, lit: how much of the sun. haze: the puffs that drift over it.
// at: the place on the skin as it is
// spread out, metres along the crest and metres up it, run: how fast what lies there
// is left behind; right, down: what lies a pixel to the right of it and one down; sun:
// where that stands, seen from the skin. steep: metres up it for one along \`over\`.
struct Heaps { much: f32, behind: f32, lean: vec2f, raw: f32, haze: f32, open: f32, lit: f32, at: vec2f, run: f32, right: vec2f, down: vec2f, sun: vec3f, steep: f32 }
fn roll_heaps(o: Rolled, r: Roll, n: vec3f, dir: vec3f, right: vec3f, down: vec3f, away: f32, sun: vec3f) -> Heaps {
  let steep = clamp((r.skin - skin_way(r.x + 0.03 * r.goes.x, r.y + 0.03 * r.goes.y, o.c)) / (0.03 * r.high), 0.2, 1.3);
  let sinks = min(dot(n, dir), -0.06 * length(dir));
  let a = away * (right - dir * dot(n, right) / sinks);
  let b = away * (down - dir * dot(n, down) / sinks);
  let way = r.skin / r.high;
  let behind = smoothstep(1.1, 1.8, way);
  let much = stands_up(r.white, r.stage);
  let here = skin_hills(r.crest.x, way, r.stage, r.crest.y, r.high);
  let raw = here + 0.45 * (1.0 - behind) * o.c.swell.x;
  var lean = skin_stands(way) * vec2f(skin_hills(r.crest.x + 0.08 * r.high, way, r.stage, r.crest.y, r.high) - here, skin_hills(r.crest.x, way + 0.08, r.stage, r.crest.y, r.high) - here) / 0.08;
  var haze = 0.0;
  if (behind < 1.0) {
    let eye = dir / length(dir);
    let broad = length(r.side - eye * dot(r.side, eye));
    let drawn = clamp(log2(length(r.over - eye * dot(r.over, eye)) / max(broad, 0.05)), 0.0, 3.0);
    let long = drawn + log2(0.8 * max(r.high, 0.1));
    haze = skin_puffs(r.crest.x, way, r.stage, r.crest.y, long);
    lean += (1.0 - behind) * skin_SOFT * vec2f(skin_puffs(r.crest.x + 0.05 * r.high, way, r.stage, r.crest.y, long) - haze, skin_puffs(r.crest.x, way + 0.05, r.stage, r.crest.y, long) - haze) / 0.05;
  }
  // (Its hollows are dark, and all of it towards its foot: there the wave itself stands
  // before most of the sky.)
  let high = smoothstep(-1.0, 0.8, raw) * mix(0.55, 1.0, smoothstep(0.0, 0.9, way));
  return Heaps(much, behind, much * lean, raw, haze, clamp(mix(0.35 + 0.65 * high, 0.72 + 0.3 * here, behind), 0.3, 1.0), clamp(mix(0.4 + 0.6 * high, 0.8 + 0.35 * here, behind), 0.3, 1.0),
    vec2f(r.crest.x, r.skin), behind * skin_LEAVES * sqrt(9.81 * r.high), vec2f(dot(a, r.side), -dot(a, r.over) * steep), vec2f(dot(b, r.side), -dot(b, r.over) * steep),
    vec3f(dot(sun, r.side), dot(sun, n), -dot(sun, r.over) * steep), steep);
}
// How it faces there: n without them, lean: of the skin.
fn heaps_up(r: Roll, n: vec3f, lean: vec2f, steep: f32) -> vec3f { return n - r.side * lean.x + r.over * lean.y * steep; }
// The white on it, how much (x) and how churned (y): torn lace along its crest
// and on top of the lip as that is thrown, and once it has come down all that is
// ahead of where it struck, until the top is white as well.
fn roll_white(r: Roll) -> vec2f {
  let torn = gnoise(r.from_ * 1.3) + 0.6 * gnoise(r.from_ * 3.4 + 11.0);
  let rim = smoothstep(43.0, 48.0, r.point) * (1.0 - smoothstep(50.0, 51.5, r.point));
  let top = smoothstep(27.0, 38.0, r.point) * (1.0 - smoothstep(50.0, 51.5, r.point));
  let lace = max(rim * smoothstep(-1.2, 0.2, r.stage) * (0.34 + 0.5 * torn), top * smoothstep(-0.1, 1.3, r.stage) * (0.42 + 0.55 * torn + 0.5 * smoothstep(0.9, 1.8, r.stage)));
  // The edge of the lip itself is white from the moment that it is thrown, more
  // and more of it, and up its curtain that gets less and less.
  let s = r.crest.x / sqrt(skin_long());
  let behind = select(0.0184 * (r.point - 50.0), 0.018 * (50.0 - r.point), r.point < 50.0);
  let streak = gnoise(vec2f(s / 0.31, behind / 0.5)) + 0.35 * gnoise(vec2f(s / 0.09 + 9.0, behind / 0.4));
  let wide = mix(0.05, 0.42, smoothstep(-0.4, 1.6, r.stage)) * (1.0 + 0.4 * streak + 0.35 * torn);
  let edge = pow(clamp(1.0 - behind / max(wide, 0.01), 0.0, 1.0), 1.3) * smoothstep(-0.7, 0.0, r.stage);
  // (Some of it comes down sooner, so its edges are ragged too.)
  // (And what it strikes ahead of it is white at once.)
  let down = max(smoothstep(1.55, 2.0, r.stage + 0.22 * torn), smoothstep(0.7, 0.8, r.x) * smoothstep(barrel_LANDS - 0.02, barrel_LANDS + 0.05, r.stage));
  let toe = toe_when(r.stage);
  let back = mix(0.75, -0.35, smoothstep(1.7, 3.0, r.stage));
  let whole = max(down * smoothstep(back, back + 0.3, r.x + 0.12 * torn) * (1.0 - smoothstep(toe - 0.01, toe + 0.04, r.x + 0.05 * torn)), smoothstep(0.0, 0.8, r.white + (0.2 * torn + 1.5 * skin_hills(r.crest.x, r.skin / r.high, r.stage, r.crest.y, r.high)) * r.white * (1.0 - r.white)));
  // What throws no lip to speak of crumbles: from its crest down over its front.
  let foot = 44.0 + 30.0 * smoothstep(-0.2, 1.9, r.stage) + 5.0 * torn;
  let crumbs = (1.0 - smoothstep(0.4, 0.75, r.strong)) * smoothstep(-0.4, 0.5, r.stage) * smoothstep(34.0, 42.0, r.point + 3.0 * torn) * (1.0 - smoothstep(foot - 4.0, foot + 3.0, r.point));
  let all = max(max(whole, crumbs), edge) * r.patches;
  return r.share * vec2f(max(clamp(lace, 0.0, 1.0), 1.7 * all), 1.15 * all);
}
// How much of what lies behind its crest is the foam of the sea beside it: all of it
// where that is drawn as seen from afar, apart: how much so (look_at).
fn roll_left(r: Roll, apart: f32) -> f32 {
  return apart * (1.0 - smoothstep(-0.45, 0.05, r.x)) * smoothstep(0.0, 0.3, r.white);
}
// What lies a pixel to the right (xy) and one down (zw) of it there, metres of
// the level of the fields (as \`footprint\` in picture-wgsl.js has it).
fn roll_foot(r: Roll, n: vec3f, dir: vec3f, right: vec3f, down: vec3f, away: f32) -> vec4f {
  let sinks = min(dot(n, dir), -0.06 * length(dir));
  let a = away * (right - dir * dot(n, right) / sinks);
  let b = away * (down - dir * dot(n, down) / sinks);
  return vec4f(r.side.xz * dot(a, r.side) + r.way * dot(a, r.over) / r.long, r.side.xz * dot(b, r.side) + r.way * dot(b, r.over) / r.long);
}
// Its face with small waves on it. slope: theirs, on the level of the fields.
fn roll_up(r: Roll, slope: vec2f) -> vec3f {
  return normalize(r.n - r.side * dot(slope, r.side.xz) - r.over * dot(slope, r.way) / r.long);
}
`
