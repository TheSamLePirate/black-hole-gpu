// A television camera's picture on the Shuttle's monitor (src/shuttle/cctv-view.ts): the small view drawn in the scene's light, exposed by
// its own meter, as a tube of the time shows it, into the monitor's cell of the displays' atlas.
struct C {
  a: vec4f,   // the picture's share of its texture (x, y), brightness, contrast
  b: vec4f,   // 1 on, cross-hairs, a clock's phase, unused
};
@group(0) @binding(0) var<uniform> c: C;
@group(0) @binding(1) var pic: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var words: texture_2d<f32>;

struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) gain: f32 };
fn lum(x: vec3f) -> f32 { return dot(x, vec3f(0.2126, 0.7152, 0.0722)); }

@vertex
fn screenVs(@builtin(vertex_index) i: u32) -> V {
  let p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3))[i];
  // (its meter: the picture's mean, its middle weighing the most, the black of the sky the least)
  var s = 0.0;
  var w = 0.0;
  for (var y = 0; y < 8; y++) {
    for (var x = 0; x < 10; x++) {
      let q = (vec2f(f32(x), f32(y)) + 0.5) / vec2f(10.0, 8.0);
      let l = min(lum(textureSampleLevel(pic, smp, q, 0.0).rgb), 60.0);
      let e = q - 0.5;
      let k = exp(-5.0 * dot(e, e)) * mix(0.12, 1.0, smoothstep(0.0, 0.02, l));
      s += k * l;
      w += k;
    }
  }
  return V(vec4f(p, 0, 1), vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5), 0.19 / max(s / max(w, 1e-4), 0.004));
}

fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453); }

@fragment
fn screenFs(v: V) -> @location(0) vec4f {
  // (its picture rounded at its corners, black round it)
  let q = abs(v.uv - 0.5) * 2.0;
  let e = max(q - vec2f(0.94, 0.925), vec2f(0.0)) / vec2f(0.06, 0.075);
  let mask = 1.0 - smoothstep(0.85, 1.0, length(e));
  if (c.b.x < 0.5) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let d = 0.7 / vec2f(textureDimensions(pic));
  // (the lens and the tube: a touch of blur along the lines)
  var p = 0.5 * textureSampleLevel(pic, smp, v.uv, 0.0).rgb;
  p += 0.25 * (textureSampleLevel(pic, smp, v.uv + vec2f(d.x, 0.0), 0.0).rgb + textureSampleLevel(pic, smp, v.uv - vec2f(d.x, 0.0), 0.0).rgb);
  // (a highlight smears a little: the tube's bloom)
  var o = p * v.gain;
  o = o * (1.0 + o * 0.11) / (1.0 + o);
  o = mix(vec3f(lum(o)), o, 0.8);
  var s = pow(max(o, vec3f(0.0)), vec3f(1.0 / 2.2));
  s = (s - 0.42) * mix(0.75, 1.35, c.a.w) + 0.42;
  s *= mix(0.45, 1.18, c.a.z);
  // (its grain the more the darker the scene, its lines)
  let line = floor(v.uv.y * 480.0);
  let n = hash(vec2f(floor(v.uv.x * 512.0) + c.b.z * 91.0, line + c.b.z * 57.0)) - 0.5;
  s += n * (0.035 + 0.05 * smoothstep(2.0, 40.0, v.gain));
  s *= 0.95 + 0.05 * cos(6.2831853 * v.uv.y * 240.0);
  if (c.b.y > 0.5) {
    let r = abs(v.uv - 0.5) * vec2f(4.0, 3.0);
    let on = (r.x < 0.006 && r.y < 1.2) || (r.y < 0.006 && r.x < 1.6);
    s = mix(s, vec3f(0.95), select(0.0, 0.75, on));
  }
  // (the line under it: white letters, their black edge)
  let t = (v.uv - vec2f(0.07, 0.87)) / vec2f(0.86, 0.075);
  if (all(t > vec2f(0.0)) && all(t < vec2f(1.0))) {
    let w = textureSampleLevel(words, smp, t, 0.0);
    s = mix(s, w.rgb / max(w.a, 1e-3), w.a);
  }
  return vec4f(pow(clamp(s, vec3f(0.0), vec3f(1.0)), vec3f(2.2)) * mask, 1.0);
}
