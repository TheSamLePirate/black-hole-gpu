// Foam for the water's material: the foam library (foam-wgsl.js) fed from
// the shared fields (fields.js), its result handed over as what a physical
// material needs. The engine lights it: sun, shadows, sky and lamps are the
// same as on everything else.
//
// The last lines of the light on foam (film reflectance, mirror images)
// follow foam_shade of Swash by Zicore, MIT, Copyright (c) 2026 Zicore.
import {texture,vec2,wgsl} from "../../three/build/three.tsl.js"
import {caller} from './caller.js'
import {foamWgsl} from './foam-wgsl.js'
import {churnWgsl} from './churn-wgsl.js'
import {pickCode} from './pick-wgsl.js'
import {readWgsl} from './fields.js'
import {readRippleWgsl} from './ripple-wgsl.js'
import {readWindWgsl} from './wind-waves-wgsl.js'
import {readCausticWgsl} from './caustics.js'

export const lookWgsl=/* wgsl */`
// In deep surf the eddies are wide as well: they sweep the foam together into
// a net with holes of a metre or two, and only its threads are the lace of
// the pattern. From high above that net is what one sees of it.
const water_NET: f32 = 0.2;
const water_NET_DEEP: f32 = 0.85;
// Between that net and the lace lies another one, with openings as long as an arm. It is what
// one sees of a thick carpet from five to thirty metres: without it that was as smooth as paint, where
// storm surf in photographs is open in small dark places of every size. (Turned, so that the two never line up.)
const water_RIPS: f32 = 0.43;
const water_RIPS_TURN: mat2x2f = mat2x2f(0.7986, 0.6018, -0.6018, 0.7986);
// share: how much of the net (x) and of the openings between (y).
fn foam_gather(i: ptr<function, FoamInput>, pictures: texture_2d_array<f32>, smp: sampler, share: vec2f) {
  let b = (*i).weightB;
  let apart = length((*i).posA - (*i).posB);
  var G = 0.0;
  var slope = vec2f(0.0);
  var varies = 0.0;
  for (var n = 0; n < 4; n++) {
    let rips = n > 1;
    let part = select(share.x, share.y, rips);
    if (part < 0.02) { continue; }
    let size = select(water_NET, water_RIPS, rips);
    let f = size / foam_LACE_TILE;
    let same = foam_likeness(apart * size);
    let whole = part * water_NET_DEEP / sqrt((1.0 - b) * (1.0 - b) + b * b + 2.0 * same * b * (1.0 - b));
    let second = (n & 1) == 1;
    let w = whole * select(1.0 - b, b, second);
    if (!second) { varies += part * water_NET_DEEP * part * water_NET_DEEP; }
    if (w < 0.01) { continue; }
    var J = mat2x2f(select((*i).jacA[0], (*i).jacB[0], second), select((*i).jacA[1], (*i).jacB[1], second));
    var at = select((*i).posA, (*i).posB, second);
    if (rips) { J = water_RIPS_TURN * J; at = water_RIPS_TURN * at; }
    let t = textureSampleGrad(pictures, smp, at * f + select(0.43, 0.19, rips), foam_LACE, J * (*i).dx * f, J * (*i).dy * f);
    G += w * t.x;
    slope += w * (t.yz * J) * size;
  }
  let gathered = exp(clamp(-G - 0.5 * varies, -3.0, 1.1));
  (*i).densitySlope = gathered * ((*i).densitySlope - (*i).density * slope);
  (*i).density = min((*i).density * gathered, 2.0);
}
var<private> wl_slope: vec4f;
// Where the pattern of whipped water is read beside its place, and what lies a
// pixel to the right (xy) and down (zw) of it there more than on level water.
var<private> wl_climb: vec2f;
// How far the foam lies in streaks there, that the water draws out up and down a beach.
var<private> wl_streaks: f32;
var<private> wl_steps: vec4f;
var<private> wl_more: vec4f;
// How thick it is, whipped or not: from below.
var<private> wl_thick: f32;
fn water_foam(pictures: texture_2d_array<f32>, response: texture_2d<f32>, smp: sampler,
              after: f32, p: vec2f, dx: vec2f, dy: vec2f, normal: vec3f, sun: vec3f, view: vec3f, clock: vec4f, gain: f32, grain: f32) -> vec4f {
  var i: FoamInput;
  // (What floats beside whipped water climbs its sides like the rest.)
  let q = p + wl_climb;
  i.xz = q;
  i.posA = q - wr_drift.xy;
  i.posB = q - wr_drift.zw;
  i.jacA = mat2x2f(vec2f(1.0, 0.0) - wr_driftX.xy, vec2f(0.0, 1.0) - wr_driftZ.xy);
  i.jacB = mat2x2f(vec2f(1.0, 0.0) - wr_driftX.zw, vec2f(0.0, 1.0) - wr_driftZ.zw);
  i.weightB = clock.x;
  i.density = clamp(wr_foam.x * gain, 0.0, 2.0);
  i.densitySlope = vec2f(wr_foamX.x, wr_foamZ.x) * gain;
  // What is churned turns over in place, as a roller does; only foam on
  // quieter water is drawn out into threads.
  i.roller = max(wr_flow.z, 0.8 * smoothstep(0.3, 1.0, wr_foam.w));
  i.came = wr_came;
  i.depth = wr_surface.y;
  i.dx = dx + wl_steps.xy;
  i.dy = dy + wl_steps.zw;
  i.sun = sun;
  i.view = view;
  i.time = clock.w;
  i.fine = grain;
  i.streaks = wl_streaks;
  // Where the water is churned its own lumps are white (churn-wgsl.js), and
  // further on they turn into the lace that floats on it.
  let churn = max(smoothstep(0.2, 0.6, wr_foam.w), smoothstep(0.03, 0.25, wr_flow.z));
  // (What breaks is white all over; eddies sweep together what it leaves, and
  // there is no room for wide ones in the thin water of a beach.)
  // (Less so where it lies thick or where new foam still comes up all over, out of water that is full
  // of bubbles. But a carpet that nothing opens is not found on any sea.)
  let calm_ = (1.0 - smoothstep(0.0, 1.5, grain)) * (1.0 - churn);
  let fresh = smoothstep(0.15, 0.6, wr_foam.y);
  // Foam drains: what is no longer fed does not lie thick for long, and comes open. (Until 27 December a storm's
  // carpet was kept as thick as its waves had left it, and lay shut and smooth like paint before the eye. A
  // soft least of what there is and of what stands, and its slope.)
  wl_fresh = smoothstep(0.06, 0.2, wr_foam.y);
  let over = i.density / mix(1.2, 2.0, fresh);
  let shut = 1.0 + over * over * over * over;
  i.density /= sqrt(sqrt(shut));
  i.densitySlope /= shut * sqrt(sqrt(shut));
  let thick_ = smoothstep(0.8, 1.6, i.density);
  let swept = calm_ * vec2f(smoothstep(0.1, 0.7, i.depth) * (1.0 - 0.6 * thick_) * (1.0 - 0.7 * fresh), smoothstep(0.03, 0.25, i.depth) * mix(0.35, 0.8, thick_) * (1.0 - 0.5 * fresh));
  if (i.density > 0.02 && max(swept.x, swept.y) > 0.02) { foam_gather(&i, pictures, smp, swept); }
  var c: Churn;
  // (The face of a strong front is so full of air that no clear water shows.)
  let airy = smoothstep(0.15, 0.7, wr_foam.y);
  if (churn > 0.002 && i.density > 0.02) {
    wc_air = airy;
    wc_drift = wr_drift;
    c = water_churned(pictures, smp, p, dx, dy, wr_flow.xy, wr_came, i.density + 0.8 * smoothstep(0.1, 0.7, wr_flow.z), i.fine, sun, clock.w, wl_climb, wl_steps);
  }
  var f: FoamSurface;
  if (churn < 0.998) { f = foam_surface(pictures, response, smp, i); }
  let still = 1.0 - churn;
  let cover = f.coverage * still + c.cover * churn;
  wl_thick = 0.0;
  if (cover <= 0.0) { wl_slope = vec4f(0.0); wl_more = vec4f(1.0, 1.0, 0.0, 0.0); return vec4f(0.0); }
  let lumps = c.cover * churn / cover;
  wl_thick = mix(f.thickness, 0.4 + 1.3 * c.thick, lumps);
  let films = f.film + f.pit;
  // (xy: on the level of the water; zw: what is churned on a skin of its own.)
  wl_slope = vec4f((f.slope * (f.white + f.dim) + f.filmSlope * films) * still / cover, 0.0, 0.0) + c.slope * lumps;
  let h = normalize(sun + view);
  let mu = max(view.y, 0.15);
  let nf = normalize(normal - vec3f(f.filmSlope.x, 0.0, f.filmSlope.y));
  let nr = normalize(normal - vec3f(f.frothSlope.x, 0.0, f.frothSlope.y));
  let mirrors = foam_spot(nf, h, f.gloss, mu) * films + foam_spot(nr, h, f.frothGloss, mu) * (f.froth * f.white) + f.sparkle;
  let glint = min(foam_film_fresnel(dot(sun, h)) * mirrors, 4.0) * step(0.0, sun.y) * f.shadow * still;
  let albedo = (0.66 * f.white * f.crease + 0.55 * f.film + 0.26 * f.pit + 0.17 * f.dim) * still / cover + mix(mix(0.4, 0.64, airy), 0.74, c.thick) * lumps;
  wl_more = vec4f(mix(f.occlusion, c.occlusion, lumps), mix(f.shadow, c.shadow, lumps), f.height, f.mirror);
  return vec4f(cover, albedo, glint, f.thickness);
}
fn water_foam_slope(after: f32) -> vec4f { return wl_slope; }
// How foam as thick as this looks once it lies on the ground: how much it hides, how
// white it is.
fn water_foam_lies(T: f32) -> vec2f {
  let thick = smoothstep(0.1, 1.1, T);
  return vec2f(smoothstep(-0.06, 0.24, T) * mix(0.42, 0.9, thick), mix(0.42, 0.62, thick));
}
// What the water left of it on the ground: the same lace, where it came down,
// thin enough for the ground to show through. x: how much it hides, y: how
// white it is, z: how much mud was in that water.
fn water_foam_left(pictures: texture_2d_array<f32>, states: texture_2d_array<f32>, smp: sampler, p: vec2f, dx: vec2f, dy: vec2f, grids: mat4x4f, clock: vec4f, gain: f32, grain: f32) -> vec3f {
  var k = 0;
  let c = (p - grids[0].xy) / grids[0].z;
  if (min(min(c.x, c.y), min(1.0 - c.x, 1.0 - c.y)) < 0.02) { k = 1; }
  let g = select(grids[0], grids[1], k == 1);
  if (g.w < 1.5) { return vec3f(0.0); }
  let n = i32(textureDimensions(states).x);
  let q = p * f32(n) / g.z - 0.5;
  let base = vec2i(floor(q));
  let f = q - floor(q);
  var amount = vec2f(0.0);
  var drift = vec4f(0.0);
  var driftX = vec4f(0.0);
  var driftZ = vec4f(0.0);
  for (var a = 0; a < 4; a++) {
    let o = vec2i(a & 1, a >> 1);
    let t = (((base + o) % n) + n) % n;
    let x = select(1.0 - f.x, f.x, o.x == 1);
    let y = select(1.0 - f.y, f.y, o.y == 1);
    let d = textureLoad(states, t, water_DRIFT + k, 0);
    amount += x * y * textureLoad(states, t, water_FOAM + k, 0).xz;
    drift += x * y * d;
    driftX += y * f32(2 * o.x - 1) * d;
    driftZ += x * f32(2 * o.y - 1) * d;
  }
  driftX *= f32(n) / g.z;
  driftZ *= f32(n) / g.z;
  var i: FoamInput;
  i.density = clamp(amount.x * gain, 0.0, 2.0);
  if (i.density < 0.03) { return vec3f(0.0); }
  i.xz = p;
  i.posA = p - drift.xy;
  i.posB = p - drift.zw;
  i.jacA = mat2x2f(vec2f(1.0, 0.0) - driftX.xy, vec2f(0.0, 1.0) - driftZ.xy);
  i.jacB = mat2x2f(vec2f(1.0, 0.0) - driftX.zw, vec2f(0.0, 1.0) - driftZ.zw);
  i.streaks = 1.0 - smoothstep(0.0, 0.5, grain);
  i.weightB = clock.x;
  i.dx = clamp(dx, vec2f(-0.5), vec2f(0.5));
  i.dy = clamp(dy, vec2f(-0.5), vec2f(0.5));
  i.time = clock.w;
  i.fine = grain;
  let s = foam_pattern(pictures, smp, i);
  return vec3f(water_foam_lies(foam_TORN_AT + (s.T - foam_TORN_AT) * mix(foam_TORN, foam_LOOSE, clamp(0.6 * grain, 0.0, 1.0))), max(-amount.y, 0.0));
}
fn water_foam_more(after: f32) -> vec4f { return wl_more; }
fn water_foam_thick(after: f32) -> f32 { return wl_thick; }
`
// What reads the water, and the foam that is worked out from what was read:
// private variables join the two, so each is one code node. A shader that
// only reads takes the first, a third of the text.
export const readCode=wgsl(readWgsl+readWindWgsl+readRippleWgsl+readCausticWgsl,[pickCode])
export const waterCode=wgsl(foamWgsl+churnWgsl+lookWgsl,[readCode])
const call=caller(readCode),look=caller(waterCode)
export const readWater=call('water_read'),readFlow=call('water_flow'),readState=call('water_foam_state'),readDrift=call('water_drift'),readCurrent=call('water_current')
export const readRipple=call('water_ripple'),rippleHeight=call('water_ripple_height'),rippleShare=call('water_near'),rainRings=call('water_rain')
export const readWaves=call('water_waves'),readCaps=call('water_caps'),readCaustic=call('water_caustic')
// What a place gets of each tile, and the height of a corner of the mesh.
export const windShare=call('water_gust'),windRuns=call('water_runs'),belongs=call('water_belongs'),waveGain=call('water_waves_gain'),windBlown=call('water_blown'),waveLift=call('water_waves_lift')
export const foamLeft=look('water_foam_left')
const foamCall=look('water_foam'),slopeCall=look('water_foam_slope'),moreCall=look('water_foam_more'),thickCall=look('water_foam_thick')

// grain: how fine it is (looks.js). Gives
// {cover, albedo, glint, thickness (whipped or not), slope, occlusion, shadow} as nodes.
export function foamLook(textures,smp,inputs){
  const node=t=>texture(t.map,vec2(0))
  const a=foamCall({pictures:node(textures.pictures),response:node(textures.response),smp,...inputs}).toVar()
  const slope=slopeCall({after:a.x}).toVar(),more=moreCall({after:a.x}).toVar()
  return {cover:a.x,albedo:a.y,glint:a.z,thickness:thickCall({after:a.x}),slope:slope.xy,occlusion:more.x,shadow:more.y,height:more.z,mirror:more.w}
}
