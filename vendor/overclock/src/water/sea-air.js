// The air over a rough sea. A strong wind tears drops off the crests and keeps them up: near
// the water it is hazy with them, the more the harder it blows. That is what parts one
// row of waves from the next in a gale, and takes away the horizon. It thins out with height, lies
// in drifting banks, and is as bright as the sky and the sun make it. (Mist of falls and
// breakers hangs where it is made: mist-wgsl.js. This is everywhere over the open sea.)

// thick: how much of the light a metre of it takes, where the sea stands; high: metres until a third of that is
// left. wind: m/s, height: that of the waves (significant), metres.
// From how far one still sees at sea: in a fresh gale (17 m/s) some ten kilometres or more, in a storm
// (24 m/s) three, and in a hurricane a few hundred metres, with the air full of spray.
// Drops torn off the crests grow in number with about the fifth power of the wind.
export function sprayInAir(wind,height){
  const u=Math.max(wind,0),t=Math.min(1,Math.max(0,(u-9)/4)),full=.1*u*u/9.81
  return {thick:u>9?.9e-3*(u/22)**5*t*t*(3-2*t)*Math.sqrt(Math.min(1,height/Math.max(full,1e-3))):0,high:4+1.2*height}
}
// Its banks repeat after so many metres (and the smaller ones in them after a fourth of that).
export const BANKS=240

// spray: thick, one over high, the level that counts from, and how far the banks have
// drifted (they are read a bank further on each). Gives premultiplied light and how much is covered.
export const seaAirWgsl=/* wgsl */`
fn sea_air(glow: texture_2d<f32>, noise: texture_3d<f32>, round_: sampler, eye: vec3f, ray: vec3f, far: f32, spray: vec4f, gone: vec2f, sun: vec3f, light: vec3f, fill: vec3f) -> vec4f {
  if (spray.x <= 0.0) { return vec4f(0.0); }
  // How much lies on the way to so far, told exactly: it thins out evenly with height.
  let here = spray.x * exp(-clamp((eye.y - spray.z) * spray.y, -1.0, 40.0));
  let k = ray.y * spray.y;
  var sum = 0.0;
  var before = 0.0;
  var from_ = 0.0;
  for (var i = 0; i < 4; i++) {
    let to = min(far, select(30.0 * exp2(2.0 * f32(i)), 1e9, i == 3));
    let way = k * to;
    let thick = here * select((1.0 - exp(-clamp(way, -3.0, 60.0))) / k, to * (1.0 - 0.5 * way), abs(way) < 0.02);
    // (Uneven where it is near. Far off one looks through many banks.)
    let at = eye + ray * mix(from_, min(to, 600.0), 0.55);
    let q = vec3f(at.x - gone.x, at.y * 2.0, at.z - gone.y) / ${BANKS.toFixed(1)};
    let n = textureSampleLevel(noise, round_, q, 0.0).r + 0.5 * textureSampleLevel(noise, round_, 4.0 * q + 0.31, 0.0).r - 0.75;
    sum += (thick - before) * exp(select(2.4, 1.0, i == 3) * n - 0.12);
    before = thick;
    from_ = to;
    if (to >= far) { break; }
  }
  let cover = 1.0 - exp(-sum);
  // Fine drops throw the light on, and pass some of it around to all sides.
  let thrown = 0.0796 * (0.55 * 0.6975 / pow(1.3025 - 1.1 * dot(ray, sun), 1.5) + 1.1);
  let deep = spray.x / spray.y;
  return vec4f(cover * (light * step(0.0, sun.y) * mist_sun(vec3f(thrown), deep, sun.y) + (textureLoad(glow, vec2i(0), 0).rgb + fill)), cover);
}
`
