// The clumps of white water near the eye that no crest has thrown up: in rapids, where a
// fast stream runs into a slower one, at the foot of a fall, round a stone, at the bow of a
// boat. The live water knows where it is churned (surf-wgsl.js, kernel `foam`), so that is what
// they ask, as those of the open sea ask its foam (clumps-sea-wgsl.js).
//
// Their cells lie fixed in the world too, LIVE_FIELD of them each way around the eye in
// LIVE_SIZES sizes, each half as large as the next but one. Which clump a cell holds, how
// old it is and where follows from numbers alone. While it lasts it goes with the water that it
// came up from.
export const LIVE_FIELD=256,LIVE_SIZES=6

// (After readWgsl, clumpsWgsl and noiseWgsl, in the shaders of the picture. sea: whether there is one:
// where its waves break the clumps are theirs, clumps-wgsl.js.)
export const liveClumpsWgsl=(sea=false)=>/* wgsl */`
// Which way the water runs at a place near the eye, metres a second (xy), and how much
// white water it throws about, 0..1 (z).
fn live_thrown(p: vec2f) -> vec3f {
  let uv = fract(p / S.grids[0].z);
  let f = textureSampleLevel(states, smp, uv, water_FOAM, 0.0);
  let v = textureSampleLevel(states, smp, uv, water_FLOW, 0.0);
  return vec3f(v.xy, max(smoothstep(0.45, 1.0, f.w), smoothstep(0.05, 0.3, v.z)) * smoothstep(0.15, 0.9, f.x * S.foamGain));
}
@compute @workgroup_size(8, 8)
fn clump_live(@builtin(global_invocation_id) id: vec3u) {
  let g = S.grids[0];
  if (g.w < 1.5) { return; }
  let k = clump_kind(-1 - i32(id.z));
  let least = 6.0 * max(clumpKept[0], 1.0);
  let cell = 1.3 * k.large;
  let reach = clump_shown(k.large, 1.0) / least;
  let ahead = -vec2f(S.view[0].z, S.view[2].z);
  let half = ${(.95*LIVE_FIELD/2).toFixed(1)} * cell;
  let i = vec2i(floor((S.eye.xz + ahead * clamp(reach - half, 0.0, half)) / cell)) + vec2i(id.xy) - ${LIVE_FIELD/2};
  let middle = (vec2f(i) + 0.5) * cell;
  let inside = (middle - g.xy) / g.z;
  if (min(min(inside.x, inside.y), min(1.0 - inside.x, 1.0 - inside.y)) < 0.02 || distance(middle, S.eye.xz) > reach + cell) { return; }
  if (live_thrown(middle).z <= 0.0) { return; }
${sea?`  // (Where the waves of the sea break they throw up their own.)
  if (sea_surf(sea_place(middle)).x > 0.02) { return; }
`:''}  let own = k.level + 96;
  let its = clump_dice(i.x, i.y, own, 5);
  let long = k.lasts * mix(0.75, 1.3, its.y);
  let when = S.clock.w / long + 16.0 * its.z;
  let slot = floor(when);
  let age = when - slot;
  let one = clump_dice(i.x, i.y, i32(slot), own);
  let two = clump_dice(i.x, i.y, i32(slot), own + 32);
  let born = middle + (one.xy - 0.5) * cell;
  let p = born + live_thrown(born).xy * (age - 0.4) * long;
  // (A large one comes up only in the midst of much white water.)
  let here = live_thrown(p).z;
  let side = 1.4 * k.large * vec2f(cos(6.2832 * one.w), sin(6.2832 * one.w));
  let much = min(here, min(live_thrown(p + side).z, live_thrown(p - side).z));
  // It boils up now here and now there.
  let boils = clamp(0.6 + 1.3 * gnoise(p * 1.1 + vec2f(0.0, 0.9 * S.clock.w)) + 0.6 * gnoise(p * 2.9 - vec2f(1.3 * S.clock.w, 0.0)), 0.1, 1.2);
  let there = smoothstep(0.0, 0.3, much * mix(0.6, 1.25, boils) - one.z);
  if (there <= 0.0) { return; }
  let found = water_vertex(surfaces, p, 0.125, S.grids, S.beyond);
  if (found.y < 0.03) { return; }
  // (Among the lumps of the water there, not under them.)
  let level = found.x + S.datum + waves_at(p, 0.125, found) + 0.8 * whipped_at(p, found.z, found.y).z * S.heaps;
  // It is thrown up and falls back. (Out of shallow water nothing large comes.)
  let size = min(k.large, 0.5 * found.y + 0.05) * mix(0.7, 1.3, two.x) * (1.0 - 0.6 * exp(-5.0 * age)) * there * mix(0.75, 1.1, boils);
  let up = (0.45 * k.large * mix(0.3, 1.5, two.y * two.y) + 0.25 * size) * 4.0 * age * (1.0 - age) * boils;
  let world = vec3f(p.x, level - 0.5 * size + up, p.y);
  if (!clump_seen(world, size)) { return; }
  let raised = clamp(0.3 + 1.2 * up / k.large, 0.0, 1.0);
  clump_keep(world, size, k.large, least, two.z, two.w, age, 1.0, vec4f(mix(0.4, 1.0, raised), mix(0.8, 1.0, raised), 1.0 - raised, 0.3));
}
`
