// The waves a fast current holds in place: the trains of standing waves of
// rapids, two metres long and more. The live window (flow-wgsl.js) solves for
// water that is shallow against the length of its waves; there all of them
// run at one speed, and none stands still in water slower than that. These
// run the slower the shorter they are (c = sqrt(g / k tanh(k h))), so a
// current of 2 m/s holds waves of 2.6 m and one of 3 m/s waves of 5.8 m.
//
// Four bands of wavelength like those of the small waves (ripple-wgsl.js
// explains them), on a grid twice as wide as the solver's.
//
// What raises them is what the solver leaves out: water that runs over a
// stone or up a jump is thrown up and down, and its pressure is not that of
// water at rest. With the solver's level and the bed as z(x), a wave eta on
// top of it obeys, to the first order,
//   D2 eta / Dt2 = -g k tanh(k h) eta - (1 - tanh(k h) / (k h)) D2 (z + bed / 2) / Dt2
// (the depth's mean of the pressure takes a third of what the surface is
// accelerated and a sixth of what the bed is). In a steady current D/Dt is
// U d/ds. Where a wave is long against the depth nothing is left out.
//
// A wave cannot stand steeper than about one in seven from trough to crest.
// It topples there: that is where the white of rapids comes from.
import {commonWgsl,keptWgsl} from './flow-wgsl.js'
import {pickWgsl} from './pick-wgsl.js'
import {bandWgsl} from './ripple-wgsl.js'

// bands, close, calm: see rippleBand (ripples.js). pace: circular frequency of each. gain: strength of what raises them.
export const TRAIN_FIELDS={bands:'array<vec4f, 4>',close:'vec4f',calm:'vec4f',pace:'vec4f',gain:'f32',time:'f32'}

export const trainWgsl=/* wgsl */`
@group(0) @binding(0) var<uniform> P: Flow;
@group(0) @binding(1) var<uniform> R: Trains;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var rise0: texture_2d<f32>;
@group(0) @binding(4) var pace0: texture_2d<f32>;
@group(0) @binding(5) var rise1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var pace1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var surf: texture_2d<f32>;
@group(0) @binding(8) var raftIn: texture_2d<f32>;
@group(0) @binding(9) var foamIn: texture_2d<f32>;
@group(0) @binding(10) var base: texture_2d<f32>;
@group(0) @binding(11) var trainOut: texture_storage_2d<rgba16float, write>;
${commonWgsl}${keptWgsl}${pickWgsl}${bandWgsl}
// The way the water takes: its level as the solver has it (what is drawn
// less these waves) and half the ground under it. A stone that stands out of
// the water counts as high as the water; beside the water it goes on level.
fn way_at(uv: vec2f, lod: f32, beside: f32) -> f32 {
  let s = textureSampleLevel(surf, smp, uv, lod);
  return select(beside, 1.5 * s.x - 0.5 * s.y - dot(textureSampleLevel(rise0, smp, uv, 0.0), vec4f(1.0)), s.y > 0.003);
}

@compute @workgroup_size(8, 8)
fn train(@builtin(global_invocation_id) gid: vec3u) {
  let t = vec2i(gid.xy);
  let n = P.cells / 2;
  var i = t - P.offset / 2;
  i += select(vec2i(0), n, i < vec2i(0));
  let uv = (vec2f(t) + 0.5) / vec2f(n);
  let h = textureSampleLevel(surf, smp, uv, 1.0).y;
  let edge = inset(2 * i) / P.rim;
  if (fresh(2 * i) || h < 0.02 || edge < 0.3) {
    textureStore(rise1, t, vec4f(0.0));
    textureStore(pace1, t, vec4f(0.0));
    textureStore(trainOut, t, vec4f(0.0));
    return;
  }
  let raft = textureSampleLevel(raftIn, smp, uv, 0.0);
  let U = raft.xy / max(raft.z, 1e-3);
  let u2 = min(dot(U, U), 30.0);
  let p = (vec2f(P.origin / 2 + i) + 0.5) * 2.0 * P.dx;
  let span = vec2f(P.cells) * P.dx;
  let back = uv - U * P.frameDt / span;
  let going = U / max(sqrt(u2), 0.05);
  let stirred = textureSampleLevel(foamIn, smp, uv, 0.0).w;
  // How uneven the bed is beyond what the grid holds of it, metres.
  let uneven = clamp(1.6 * (rest_drag(textureLoad(base, texel(2 * i), 0).w) - 0.025), 0.0, 0.16);
  var e = cubic(rise0, back);
  var w = cubic(pace0, back);
  let one = 1.0 / vec2f(n);
  let beside = textureSampleLevel(rise0, smp, back + vec2f(one.x, 0.0), 0.0) + textureSampleLevel(rise0, smp, back - vec2f(one.x, 0.0), 0.0)
             + textureSampleLevel(rise0, smp, back + vec2f(0.0, one.y), 0.0) + textureSampleLevel(rise0, smp, back - vec2f(0.0, one.y), 0.0);
  var force = vec4f(0.0);
  var hold = vec4f(0.0);
  var broad = vec4f(0.0);
  var fall = vec4f(0.0);
  for (var b = 0; b < 4; b++) {
    let k = R.bands[b].x;
    let step = R.bands[b].z;
    let d = vec2f(step) / span;
    let mine = only(b);
    let side = dot(mine, textureSampleLevel(rise0, smp, back + vec2f(d.x, 0.0), 0.0) + textureSampleLevel(rise0, smp, back - vec2f(d.x, 0.0), 0.0)
                       + textureSampleLevel(rise0, smp, back + vec2f(0.0, d.y), 0.0) + textureSampleLevel(rise0, smp, back - vec2f(0.0, d.y), 0.0));
    let corner = dot(mine, textureSampleLevel(rise0, smp, back + d, 0.0) + textureSampleLevel(rise0, smp, back + vec2f(-d.x, d.y), 0.0)
                         + textureSampleLevel(rise0, smp, back + vec2f(d.x, -d.y), 0.0) + textureSampleLevel(rise0, smp, back - d, 0.0));
    // Keep tanh in the same safe range as cosh, as in ripple-wgsl.js.
    let deep = tanh(min(k * h, 20.0));
    let stands = dot(mine, e);
    var push = ((4.0 * side + corner - 20.0 * stands) * R.bands[b].y + (dot(mine, beside) - 4.0 * stands) * dot(mine, R.close)) * deep;
    // (This mean is nought for waves of the band's own length and the whole
    // of what is much wider: a band must not carry the level itself. For
    // shorter waves it has the other sign. Taken away as well it raised them,
    // by a third a second, and every deep river stood in waves of its own.)
    let mean = (4.0 * side + corner) / 20.0;
    broad += mine * mean * clamp(2.0 * stands * mean / (stands * stands + mean * mean + 1e-9), 0.0, 1.0);
    fall += mine * k * deep;
    // The share of it that the solver leaves out.
    let own = 1.0 - deep / (k * h);
    // (What bends the way: over .371 of a wavelength.)
    let bend = 2.331 / k;
    let q = vec2f(bend) / span;
    let lod = clamp(log2(0.3 * bend / P.dx), 0.0, 3.0);
    // Each band answers to its own part of the way: what bends over twice
    // its spacing as well is left to the next one. (The second difference
    // over .371 of a wavelength is .622 of the second derivative.)
    let here = way_at(back, lod, 0.0);
    let ends = vec4f(way_at(back + going * q, lod, here), way_at(back - going * q, lod, here), way_at(back + 2.0 * going * q, lod, here), way_at(back - 2.0 * going * q, lod, here)) - here;
    let turn = dot(clamp(ends, vec4f(-0.6 * h), vec4f(0.6 * h)), vec4f(1.0, 1.0, -0.25, -0.25));
    push -= R.gain * u2 * turn / (0.622 * bend * bend) * own;
    // And stones that no grid holds.
    let lattice = 0.42 * 6.2832 / k;
    push -= 0.5 * R.gain * u2 * k * k / cosh(min(k * h, 20.0)) * uneven * bumps(p / lattice + f32(b) * 23.7, 611u + u32(b));
    // Stirred water heaves: they come and go, and never stand quite still.
    let boil = bumps((p - U * R.time) / (1.7 * lattice) + vec2f(R.time * 0.5, -R.time * 0.4), 711u + u32(b)) * bumps(p / (2.3 * lattice) - vec2f(R.time * 0.7, R.time * 0.3), 811u + u32(b));
    push += stirred * stirred * boil * 2.0 / sqrt(k) * own;
    force += mine * push;
    hold += mine * R.bands[b].w * (1.0 + 2.5 * stirred);
  }
  w = (w + force * P.frameDt) * exp(-hold * P.frameDt);
  e = (mix(0.25 * beside, e, exp(-R.calm * P.frameDt)) + w * P.frameDt - broad * min(1.5 * P.frameDt, 0.2)) * exp(-0.3 * hold * P.frameDt);
  let k4 = vec4f(R.bands[0].x, R.bands[1].x, R.bands[2].x, R.bands[3].x);
  let topple = 1.0 / (1.0 + 30.0 * P.frameDt * max(abs(e) * k4 - 0.32, vec4f(0.0)));
  e *= topple;
  w *= topple;
  let keep = smoothstep(0.02, 0.10, h) * smoothstep(0.3, 1.5, edge);
  // (That share of it is left after a thirtieth of a second. Taken in each frame, whoever saw more of
  // them saw lower waves.)
  let stays = pow(mix(0.8, 1.0, keep), 30.0 * P.frameDt);
  e = clamp(e, vec4f(-0.4 * h), vec4f(0.4 * h)) * stays;
  w = clamp(w, vec4f(-6.0), vec4f(6.0)) * stays;
  textureStore(rise1, t, halves_kept(e, P.turn));
  textureStore(pace1, t, halves_kept(w, P.turn));
  // Crests are sharp and troughs are wide: the second order of Stokes' waves.
  let q = w / R.pace;
  let high = dot(e + 0.5 * k4 * (e * e - q * q), vec4f(1.0)) * keep;
  // How hard the water falls away under a crest, in parts of gravity: from
  // about .3 to .5 on it breaks.
  textureStore(trainOut, t, vec4f(clamp(high, -0.45 * h, 0.6 * h), max(dot(e, fall), 0.0) * keep, 0.0, 0.0));
}
`
