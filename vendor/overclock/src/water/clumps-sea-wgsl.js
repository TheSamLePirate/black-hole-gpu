// The clumps of a crest that breaks out on the sea (clumps-wgsl.js). No table tells where those
// are (barrels-wgsl.js): that is in the squares of foam, moment by moment (whitecaps-wgsl.js).
// So their cells lie fixed in the world, and each looks whether what breaks is over it
// right now. There too it follows from numbers alone which clump it holds, how old that is and
// where: the same at any frame rate, and nothing is carried on.
//
// The cells of one size are a square that reaches as far ahead of the eye as clumps of that
// size are worth drawing, FIELD of them each way; FIELD_SIZES sizes, each half as large as the
// next but one. Most of them see at once that nothing breaks near them.
//
// A strong wind tears the tops off as well: thin veils of drops that fly on ahead of the crest,
// faster than it runs. FIELD_VEILS more squares are for those.
export const FIELD=256,FIELD_SIZES=5,FIELD_VEILS=2

// (After noiseWgsl, seaMapsWgsl, clumpsWgsl and readFrothWgsl, in the shaders of the picture.)
export const seaClumpsWgsl=/* wgsl */`
// Metres a second that a crest runs whose foam is so heavy (the waves that break in a strong
// wind are not its longest).
const field_RUNS: f32 = 6.5;
// How high what breaks heaps itself up, metres: as the waves are.
fn clump_heap(air: Blow) -> f32 { return clamp(0.25 + 0.11 * W.tall * W.rise * air.level.x, 0.3, 1.3); }
// How much a crest throws about at a place, 0..1, seen so coarsely (metres).
fn field_fresh(p: vec2f, air: Blow, wide: f32) -> f32 { return froth_at(belongs_at(p, air, 0.5).xy, vec2f(wide, 0.0), vec2f(0.0, wide), 0.0).x; }
// Where the water stands there, or far below where there is none.
fn field_level(p: vec2f) -> f32 {
  let found = water_vertex(surfaces, p, 0.25, S.grids, S.beyond);
  return select(-1e4, found.x + S.datum + waves_at(p, 0.25, found), found.y > 0.0);
}
@compute @workgroup_size(8, 8)
fn clump_field(@builtin(global_invocation_id) id: vec3u) {
  let veil = id.z >= ${FIELD_SIZES}u;
  let largest = i32(round(2.0 * log2(clump_heap(sea_blow(S.eye.xz)))));
  let k = clump_kind(select(largest - i32(id.z), largest + 3 - 2 * (i32(id.z) - ${FIELD_SIZES}), veil));
  let least = 6.0 * max(clumpKept[0], 1.0);
  let cell = select(1.3, 1.8, veil) * k.large;
  let reach = clump_shown(k.large, 1.0) / least;
  // (As far ahead as that, but from the eye on: what is near it is what one sees best.)
  let ahead = -vec2f(S.view[0].z, S.view[2].z);
  let half = ${(.95*FIELD/2).toFixed(1)} * cell;
  let i = vec2i(floor((S.eye.xz + ahead * clamp(reach - half, 0.0, half)) / cell)) + vec2i(id.xy) - ${FIELD/2};
  let middle = (vec2f(i) + 0.5) * cell;
  if (distance(middle, S.eye.xz) > reach + cell || !clump_seen(vec3f(middle.x, S.datum + S.tide.x, middle.y), W.tall + 2.0)) { return; }
  let own = k.level + 64;
  let its = clump_dice(i.x, i.y, own, 5);
  let long = select(1.0, 1.7, veil) * k.lasts * mix(0.75, 1.3, its.y);
  let when = S.clock.w / long + 16.0 * its.z;
  let slot = floor(when);
  let age = when - slot;
  let one = clump_dice(i.x, i.y, i32(slot), own);
  let two = clump_dice(i.x, i.y, i32(slot), own + 32);
  let air = sea_blow(middle);
  let way = S.rows.xy;
  if (veil) {
    let blows = smoothstep(13.0, 26.0, air.wind);
    if (one.z > 0.7 * blows) { return; }
    // It flies ahead of the crest that it was torn from: that is so far behind it by now.
    let p = middle + (one.xy - 0.5) * cell + way * 0.55 * air.wind * (age - 0.5) * long;
    let from_ = p - way * max(0.55 * air.wind - field_RUNS, 0.0) * age * long;
    if (froth_read(from_ + sea_rides(from_).xy, vec2f(1.0, 0.0), vec2f(0.0, 1.0), 0.0, false).x < 0.02) { return; }
    let there = smoothstep(0.15, 0.7, field_fresh(from_, air, 0.6));
    let level = field_level(from_);
    if (there <= 0.0 || level < -1e3) { return; }
    let size = k.large * mix(0.7, 1.2, two.x) * mix(0.6, 1.8, sqrt(age));
    let world = vec3f(p.x, max(level + 0.35 * size + (0.1 + 0.5 * two.y) * age * long, field_level(p) + 0.3 * size), p.y);
    if (!clump_seen(world, size)) { return; }
    clump_keep(world, size, k.large, least, two.z, two.w, age, min(there * blows * mix(0.7, 1.7, one.w) * (1.0 - age) * (1.0 - age), 0.7), vec4f(0.8, 0.95, 0.2, 2.0));
    return;
  }
  // (First only whether anything breaks round about.)
  if (froth_read(middle + sea_rides(middle).xy, vec2f(3.0, 0.0), vec2f(0.0, 3.0), 0.0, false).x < 0.01) { return; }
  // It goes with the crest for a while, and that runs on from under it.
  let p = middle + (one.xy - 0.5) * cell + way * 0.5 * field_RUNS * (age - 0.4) * long;
  let high = clump_heap(air);
  // (What comes down is uneven: heaped up here, and there it hardly stands. That goes along with
  // the crest.)
  let q = (p - way * field_RUNS * S.clock.w) / (2.6 * high);
  let heaped = clamp(0.55 + 1.5 * gnoise(q) + 0.7 * gnoise(2.3 * q + 7.0), 0.12, 1.25);
  let there = smoothstep(0.0, 0.3, field_fresh(p, air, 0.4) * clump_share(log2(k.large / (0.56 * high))).x * mix(0.7, 1.3, heaped) - one.z);
  if (there <= 0.0) { return; }
  let level = field_level(p);
  if (level < -1e3) { return; }
  // It is thrown up and falls back.
  let size = k.large * mix(0.7, 1.3, two.x) * (1.0 - 0.6 * exp(-5.0 * age)) * there * mix(0.75, 1.1, heaped);
  let up = ((0.03 * high + 0.3 * k.large) * mix(0.3, 1.5, two.y * two.y) + 0.25 * size) * 4.0 * age * (1.0 - age) * heaped;
  let world = vec3f(p.x, level - 0.5 * size + up, p.y);
  if (!clump_seen(world, size)) { return; }
  let raised = clamp(0.3 + 1.2 * up / k.large, 0.0, 1.0);
  clump_keep(world, size, k.large, least, two.z, two.w, age, 1.0, vec4f(mix(0.4, 1.0, raised), mix(0.8, 1.0, raised), 1.0 - raised, 0.3));
}
`
