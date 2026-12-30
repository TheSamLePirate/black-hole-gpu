// (rotor wash begin — src/shaders/rotor-wash.wgsl, the same text in trace.wgsl: tests/rotor-wash.test.ts)
// What the wash of a rotor draws on the sea, read off photographs of Seahawks at 10 to 15 m (US Navy, 2005 and 2006): under it an eye of dark
// water, fine rings running out of it; where the air turns and runs along the water the rings steepen and break, a crown of white crests in short
// arcs; beyond, threads of foam drawn out along the wind, a metre or two apart, wandering, over rings that go on running; a haze over all. In
// flight the crown closes up before it and opens behind, and what is white stays where it was made.
// slope: ∂h/∂q; rough: the variance of the slopes the pixel does not hold; white: the share of it that is foam; haze: that the spray over it hides.
struct RotorWash { slope: vec2f, rough: f32, white: f32, haze: f32 }
fn rw_hash(p: vec2f) -> vec3f {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
// smooth noise 0 … 1, its first axis closing after n cells (0: never)
fn rw_noise(p: vec2f, n: f32) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let a = select(vec2f(i.x, i.x + 1.0), (vec2f(i.x, i.x + 1.0) + n) % max(n, 1.0), n > 0.0);
  // (its four corners at once)
  let x = fract(a.xyxy * 0.1031);
  let y = fract((i.y + vec4f(0.0, 0.0, 1.0, 1.0)) * 0.1030);
  let d = x * (y + 33.33) + y * (x + 33.33) + x * (x + 33.33);
  let c = fract((x + y + 2.0 * d) * (x + d));
  return mix(mix(c.x, c.y, u.x), mix(c.z, c.w, u.x), u.y);
}
// how hard the air runs along the water about the foot of the column, under a rotor of radius R held h over it: 1 at its hardest, close over it
fn rotor_wash_ring(R: f32, h: f32) -> f32 { return R * (0.95 + 0.22 * min(h / R, 2.5)); }
fn rotor_wash_hold(R: f32, h: f32, share: f32) -> f32 {
  let x = h / (6.5 * R);
  return share / (1.0 + x * x * (1.0 + x));
}
// what is left of it at an airspeed: past 7 m/s the rotor flies in new air
fn rotor_wash_share(speed: f32) -> f32 {
  return (0.32 + 0.68 * smoothstep(22.0, 7.0, speed)) * smoothstep(45.0, 28.0, speed);
}
// how far out the ring lies that way, of what it is in still air: the wind past the rotor holds it back on one side and draws it out on the other
fn rotor_wash_reach(dir: vec2f, past: vec2f) -> f32 {
  let speed = length(past);
  let s = min(speed / 14.0, 1.0);
  return 1.0 + s * (0.55 * dot(dir, past / max(speed, 0.1)) + 0.12);
}
// noise carried outwards at `pace` [m/s]: two of it by turns, each let go before the ring's widening draws it out into hairs
fn rw_blown(p: vec2f, dir: vec2f, t: f32, pace: f32, size: f32) -> f32 {
  let a = t * pace / (5.0 * size);
  let b = a + 0.5;
  let one = rw_noise(p / size - dir * (fract(a) - 0.5) * 5.0 + 17.3 * (floor(a) % 61.0), 0.0);
  let two = rw_noise(p / size - dir * (fract(b) - 0.5) * 5.0 - 23.9 * (floor(b) % 61.0), 0.0);
  // (the mean of two has less relief than one: given back)
  let w = abs(2.0 * fract(a) - 1.0);
  return 0.5 + (mix(one, two, w) - 0.5) / sqrt(w * w + (1.0 - w) * (1.0 - w));
}
fn rw_torn(p: vec2f, dir: vec2f, t: f32, foot: f32) -> f32 {
  let big = 0.6 * rw_blown(p, dir, t, 2.2, 0.42);
  if (foot >= 0.14) { return 0.2 + big; }
  return big + 0.4 * rw_blown(p, dir, t, 2.6, 0.16);
}
// q: from the column's foot [m]; p: the place on the water, that stays there; t: seconds; share: of the weight the rotor bears; run: the foot's way
// over the water, past: the air's past the rotor [m/s]; foot: metres across the pixel, its shorter way;
// hazy: the spray in the air asked for too (no drops are drawn there)
fn rotor_wash(q: vec2f, p: vec2f, t: f32, R: f32, h: f32, share: f32, run: vec2f, past: vec2f, foot: f32, hazy: bool) -> RotorWash {
  var o: RotorWash;
  let away = length(q);
  let rm = rotor_wash_ring(R, h);
  let hold = rotor_wash_hold(R, h, share);
  if (away > 9.0 * rm || hold < 0.03) { return o; }
  let dir = q / max(away, 1e-3);
  let turn = atan2(q.y, q.x) / 6.2831853 + 0.5;
  let out = smoothstep(0.0, 0.7 * rm, away);
  // (no circle: the column sways and frays, its foot bulges here and draws back there)
  let about = 6.2831853 * turn;
  let frayed = 0.075 * sin(2.0 * about + 0.31 * t) + 0.065 * sin(3.0 * about - 0.23 * t + 1.7) + 0.045 * sin(5.0 * about + 0.47 * t + 4.1)
    + 0.03 * sin(11.0 * about - 0.9 * t + 0.6);
  let r = away / (mix(1.0, rotor_wash_reach(dir, past), out) + out * frayed);
  let x = r / rm;
  if (x > 5.0) { return o; }
  // (gusts: lobes of the ring that swell and fall back, patches that run out over the water, its edge ragged)
  let gust = 0.80 + 0.22 * sin(4.0 * about + 0.6 * t - 0.9 * x) * sin(5.0 * about - 0.45 * t + 2.0) + 0.45 * rw_noise(vec2f(turn * 17.0, r / 2.6 - t * 1.5), 17.0);
  let blows = hold * gust * 2.0 * x * x / (1.0 + x * x * x);
  let at = smoothstep(0.06, 0.38, blows) * smoothstep(5.0, 3.2, x);
  if (at <= 0.0) { return o; }
  // the rings: 30 cm long in the eye, a metre two rotors out; bent by the water they run over, and broken into arcs
  var bend = 0.9 * rw_noise(p / 2.7 + vec2f(3.1, t * 0.21), 0.0) + 0.75 * rw_noise(p / 1.05 - vec2f(t * 0.33, 7.7), 0.0) + 0.27;
  if (foot < 0.12) { bend += 0.30 * rw_noise(p / 0.41 + vec2f(t * 0.6, 1.3), 0.0); }
  let l0 = 0.30;
  let grow = 0.042;
  let long = l0 + grow * r;
  let train = log(1.0 + grow * r / l0) / grow;
  let phase = 6.2831853 * (train - 1.9 * t + 0.95 * bend);
  let arc = smoothstep(0.22, 0.72, rw_noise(vec2f(turn * 30.0 + 0.6 * bend, r / 1.15 - t * 0.9), 30.0));
  let steep = at * mix(0.32, 0.42, smoothstep(0.35, 1.0, blows)) * mix(0.35, 1.0, arc);
  let seen = smoothstep(1.6, 4.5, long / foot);
  let fine = smoothstep(1.6, 4.5, 0.41 * long / foot);
  let cross_ = 6.2831853 * 2.43 * (train - 1.35 * t) + 9.0 * bend;
  o.slope = dir * steep * (cos(phase) * seen + 0.5 * cos(cross_) * fine);
  o.rough = 0.5 * steep * steep * (1.0 - seen * seen + 0.25 * (1.0 - fine * fine)) + 0.012 * at;
  // the white: the crests of the crown first
  let spray = smoothstep(0.38, 0.88, hold);
  if (spray <= 0.0) { return o; }
  let crown = smoothstep(0.66, 1.04, x) * smoothstep(3.1, 1.10, x) * spray * smoothstep(0.35, 1.05, gust + 0.25 * spray);
  let sharp = pow(0.5 + 0.5 * sin(phase - 0.5), 2.2);
  let stands = crown * mix(0.30, sharp, seen) * mix(0.12, 1.0, arc) * (0.45 + 0.85 * smoothstep(1.9, 1.05, x));
  // (what tears the white is asked where there may be some: four noises)
  var torn = -1.0;
  var white = 0.0;
  if (stands > 0.02) {
    torn = rw_torn(p, dir, t, foot);
    white = 0.72 * stands * smoothstep(0.36, 0.74, torn + 0.16 * crown);
  }
  // then the threads: three broods by turns, each drawn out from where the foot was when it began, and left there
  for (var g = 0; g < 3; g++) {
    let turns = t / 2.7 + f32(g) / 3.0;
    let age = fract(turns);
    let lives = sin(3.14159 * age);
    let brood = (floor(turns) % 409.0) * 3.0 + f32(g);
    let from_ = q + run * (age - 0.35) * 2.7;
    let far = length(from_);
    let way = from_ / max(far, 1e-3);
    let ra = far / rotor_wash_reach(way, past);
    if (ra < 0.8 * rm || ra > 4.6 * rm) { continue; }
    let n = 37.0;
    let s = fract(atan2(from_.y, from_.x) / 6.2831853 + 0.5 + 0.0091 * brood) * n;
    let lie = 6.2831853 * far / n;
    for (var k = 0; k < 2; k++) {
      let j = floor(s - 0.5) + f32(k);
      let on = ((j + n) % n) * 5.0 + 0.5;
      let own = rw_hash(vec2f(on, brood));
      let begins = rm * (0.85 + 1.1 * own.y * own.y);
      let ends = rm * (1.8 + 2.2 * own.z);
      let there = smoothstep(begins, begins + 0.5 * rm, ra) * smoothstep(ends, 0.6 * ends, ra) * lives;
      if (there <= 0.02) { continue; }
      let line = brood * 7.0 + on;
      let wide = (0.05 + 0.09 * own.z) * (1.0 + 0.03 * far);
      let shown = max(wide, 0.7 * foot);
      // (how far it wanders at the most: nothing to look for beyond)
      let sways = min(0.8, 1.1 / lie);
      let beside = s - (j + 0.5 + 0.4 * (own.x - 0.5));
      if ((abs(beside) - 0.77 * sways) * lie > 0.55 + 2.0 * shown) { continue; }
      var wander = 0.95 * rw_noise(vec2f(far / 1.9 - age * 1.5, line), 0.0) + 0.42 * rw_noise(vec2f(far / 0.7 - age * 3.0, line + 1.7), 0.0) - 0.68;
      if (foot < 0.12) { wander += 0.16 * rw_noise(vec2f(far / 0.24, line + 3.1), 0.0) - 0.08; }
      let off = abs(beside - wander * sways) * lie;
      if (off > 0.55 + 2.0 * shown) { continue; }
      if (torn < 0.0) { torn = rw_torn(p, dir, t, foot); }
      let beads = smoothstep(0.36, 0.60, 0.5 * rw_noise(vec2f(far / 0.55 - age * 6.0, line + 0.5), 0.0) + 0.5 * torn + 0.10 * lives + 0.10 * sharp);
      let core = 0.5 * smoothstep(1.9 * shown, 0.0, off) * min(1.6 * wide / shown, 1.0) * beads;
      let lace = smoothstep(0.55 + 2.0 * shown, 0.0, off) * smoothstep(0.42, 0.78, torn) * 0.6;
      white = max(white, spray * there * mix(0.4, 1.0, own.x) * (core + lace * (1.0 - core)));
    }
  }
  // and what hangs in the air over them
  if (hazy) { o.haze = 0.24 * spray * spray * smoothstep(0.85, 1.45, x) * smoothstep(3.9, 1.45, x) * smoothstep(0.1, 1.0, rw_blown(p, dir, t, 6.0, 2.6)) * gust; }
  o.white = clamp(white, 0.0, 0.94);
  return o;
}
// (rotor wash end)
