// The spacecraft (vessels.ts): the one the camera is mounted on and the others near it, rasterized in the
// camera's rest frame — metres to kilometres away, they live in the camera's local, flat patch of
// spacetime — and lit by the light probe the tracer takes around the camera (the lensed disk, Gargantua,
// the sky). One pass draws them all, an instance each (its transform, its kind: the Ranger's procedural
// plating, the Lander's painted maps, the Endurance's parts), their depths shared — reversed, in float:
// exact from a hatch's centimetres to a craft kilometres off.
//
//   envCopy / envDown   light probe (storage buffer) → equirectangular texture + box mips (the
//                       source of filtered importance sampling)
//   envGGX              radiance pre-filtered with the GGX lobe per roughness (one mip per level;
//                       Karis 2013, filtered importance sampling: Křivánek & Colbert 2008)
//   envSH               order-2 spherical harmonics of the probe (Ramamoorthi & Hanrahan 2001:
//                       diffuse irradiance) and the dominant light direction (L1 band)
//   shadowVs            depth of the ship seen from the dominant light (orthographic)
//   vs / fs             shading: painted plating under a clear coat, procedural relief (seams,
//                       rivets, pillowed and slightly tilted panels), baked ambient occlusion,
//                       split-sum reflections with multiple-scattering compensation
//                       (Fdez-Agüera 2019), specular occlusion, specular anti-aliasing (the shape's and the maps'); the key
//                       light (a star near: analytic — trace.wgsl keyLight) in GGX with its own
//                       shadow; the mirror-like layers reflecting the traced image itself where it
//                       holds the reflected direction (screenRefl)
//   compVs / compFs     composite over the traced HDR image (premultiplied alpha)
//
// Camera frame C: x right, y up, z forward (right-handed). The probe's own axes (P: equirectangular
// u = atan2(x, z), v = polar angle from +y; its harmonics too) are fixed while the camera turns:
// S.probeX…Z take C's vectors there.

struct Ship {
  model: mat4x4f,   // ship → camera frame C
  proj: vec4f,      // tan(fov/2)·aspect, tan(fov/2), near, far
  mat: vec4f,       // hull albedo, metalness, roughness scale, specular mip count
  bound: vec4f,     // bounding sphere of the ship in C (centre, radius): the shadow map's box
  light: vec4f,     // gain on the light the hull receives (1: physical; × pre-exposure), clear coat (0…1), pre-exposure
  plasma: vec4f,    // re-entry: the air's flow direction (camera frame), glow level 0…1
  // C's axes (x, y, z) in the light probe's axes: the probe keeps its own axes when the camera turns
  probeX: vec4f,
  probeY: vec4f,
  probeZ: vec4f,
  // the rectangle of the image drawn (the ship's box: its MSAA targets are that small): ndc centre, scale
  view: vec4f,
  // thrusters: jets firing (count), display-referred emission scale (pre-exposure / 2^EV: a flame
  // looks as bright whatever the exposure), time [s], air density (relative to sea level)
  jet: vec4f,
  // the space station's box in the image [px] (x, y, width, height; 0: none) — its depth hides the hull
  box: vec4f,
  // the image's size [px], metres per M, the traced depths bound (1) — what hides the other craft
  img: vec4f,
  // the cockpit: the flight sticks' deflections (forward, to the right, twist) [rad], the throttle; their
  // pivots (ship frame, the left one's x > 0); the dashboard's figures — the local up and the motion in
  // the ship's frame, the speed [km/s], the height [km], the clock [s], the thrust's level
  ctl: vec4f,
  piv0: vec4f,
  piv1: vec4f,
  dash0: vec4f,
  dash1: vec4f,
  dash2: vec4f,
  // the re-entry (written each frame): the motion through the air (ship frame, unit) and the plasma's
  // level 0…1; the shield's and hull's temperatures [K], Mach, the air's density (/ sea level); the
  // gas's glow (linear rgb), 1: the Shuttle's; x: seen from inside (1); the body
  // along the flow (its front and back from the centre [m], its radius across it, the wake's length);
  // the body's centre (ship frame) and a clock [s]
  re0: vec4f,
  re1: vec4f,
  re2: vec4f,
  re3: vec4f,
  re4: vec4f,
  re5: vec4f,
  // the Ranger's landing gear (gear-mesh.ts): out (0…1), each leg's oleo compressed [m] — nose, left, right;
  // each leg's hinge on the hull (ship frame) and its doors' offset from it
  gear: vec4f,
  gearH: array<vec4f, 3>,
  // the cabin's light (cockpit/lights.ts — PLAN-COCKPIT K6): the ceiling lamps' level (the CABIN knob), red
  // (the NIGHT switch), the screens lighting (0: their colours not known yet), the screen lights' count; then
  // each screen light (the screens before the pilots, grouped): its centre (ship frame) and area [m²], its
  // normal (into the cabin), its colour (linear, the displays' mean)
  cab: vec4f,
  scr: array<vec4f, 24>,
  // the flown Ranger's lamps (ship-lights.ts — K6): how many lit; each one's place (ship frame) and lens
  // radius [m], its colour × level (display-referred), its beam (ship frame) and the cone's cosine (−2: all
  // round); after the 16 lamps' slots, the glares out in the scene (a fight's flares — ship-lights.ts Glare): their
  // place on the camera's axes (beam's w −3), their count in lampN.y
  lampN: vec4f,
  lamp: array<vec4f, 192>,
  // the second shadow map's sphere (the nearest carrier's: its own half of the map — writeUniform), in C
  bound2: vec4f,
  // the sea under the craft, for their reflections in it (C: n·p = d its plane — the ellipsoid's h = 0 —, n up;
  // 0: none): its normal, d; its significant height [m], a clock [s], unused × 2
  sea: vec4f,
  seaK: vec4f,
  // the F-35's panoramic display (docs/PLAN-PCD-AAA.md, Q2): the last touch — u, v on the display, its age [s]
  // (−1: none) —, the style (0 realistic, 1 cinematic); its brightness (0…1), the last page change's age [s] (−1:
  // none), unused × 2; the part changed (u0, v0, u1, v1)
  pcd0: vec4f,
  pcd1: vec4f,
  pcd2: vec4f,
  // the A320's windshield from its flight deck (src/a320/glass.ts — a320Wet): the rain's strength (0: none or not
  // inside), a clock [s], the airspeed [m/s], the frost (0…1); each wiper's place on its sweep (0…1) and its rate
  // [travel / s, out > 0]
  wg0: vec4f,
  wg1: vec4f,
  // (decision 42 — the craft's shadow map kept) two axes of the flown craft in C (its x and y): the map's frame about the
  // light tied to the craft, not to the camera — the same map while the head turns; (0,1,0) and (1,0,0) without a flown craft
  shRefA: vec4f,
  shRefB: vec4f,
  // (R4b, contract C0-3) the air's lift of what is seen afar — the scenery's polynomial (renderer.ts sceneryLift): (x + y d) d²
  // [m] at a distance d [m], z the fade's angle [rad], w 1 on —, along the sea's up (sea.xyz)
  lift: vec4f,
  // (PLAN-J3 J3-2) the air between the eye and the craft: z 1 when the tracer's aerial table is written this frame (its reach and the
  // metres per unit in sh[12], from the probe's kernel); x a measuring mask, y the GIS objects' dither's frame, w how shut the flown
  // Shuttle's payload bay is (0: open, or no Shuttle)
  air: vec4f,
  // (24 Nov 2026) the traffic's plain airliners' gear (game/airtypes.ts MESH — scripts/build-traffic-gear.ts): by mesh (0 the A320's,
  // 1 the CRJ's), by leg (the nose, the left main, the right main) its hinge and its angle up [rad] (w), its axis
  tgear: array<vec4f, 12>,
  // and their paint's places (src/traffic/livery.ts — ship.ts TRAFFIC_PAINT_GEO): by mesh (0 the plain A320, 1 the CRJ, 2 the game's
  // A320), three vec4s — its belly's, its windows' and its crown's heights [m], the fin's root (z, its front); the fuselage's
  // half-width, the nacelles' |x| from, to, their bottom; their top, their z from, to, the fin's half-thickness
  tpaint: array<vec4f, 18>,
  // (PLAN-GIS-VIEWER-AAA G4-3D, 7th lot) the scene's shadow from the Sun on the GIS objects — the relief's and the buildings' map seen
  // from the Sun (renderer.ts encodeSunShadow, sunDepth; binding 45): the Earth's axes on C (sunAx[j]: its j-th axis's C coordinates —
  // a point of C on them is (dot(p, sunAx[0]), …)), then the renderer's TABLE_SUN rows as the tracer reads them (R, U, L, the switch —
  // x 0: no map this frame —, up, the incident Sun, the two cascades)
  sunAx: array<vec4f, 3>,
  sunT: array<vec4f, 8>,
  // (PLAN-NAVETTE N5) a launch pad's floodlights: x how lit (0 … 1), y how many; then each cluster's place in C, its w its share — on the
  // pad's parts and the vehicle's (HULL_PAD, HULL_SHUTTLE). (N12) A docking's lamps by night: w the distance [m] they fall by half at
  // (0: a pad's), z how many, first, are in the payload bay
  flood: array<vec4f, 8>,
  // (N32) the Shuttle's flight deck's own lights (src/shuttle/decklights.ts): its thirteen floods' levels, three empty; its legends' by zone, nine
  deckL: array<vec4f, 7>,
};

// A craft drawn: craft → camera frame, then its kind (0 Ranger, 1 Lander, 2 Endurance, 3 F-35), in the shadow
// map (1: the flown craft's, 2: the carrier's — both shadow it), hidden by what the traced image holds nearer
// (bit 0: the craft not flown) and mirrored in the sea (bit 1), and — an F-35 — where its
// parts' maps start in this same array (src/f35/model.ts: one record a part, its map in the first three
// columns of `model`, the translation in the fourth)
struct Inst {
  model: mat4x4f,
  flags: vec4f,
};

// A thruster firing (ship frame, metres): exit centre and level, exhaust direction and kind (0: a
// main engine, 1: an attitude thruster), the exit's half-width and half-height, the plume's length
// and a seed, and the exit's width axis.
struct Jet {
  p: vec4f,
  d: vec4f,
  a: vec4f,
  u: vec4f,
};

const ENV_W = 256u;
const ENV_H = 128u;
const PI = 3.14159265358979;

fn envDir(u: f32, v: f32) -> vec3f {
  let ph = (u - 0.5) * 2.0 * PI;
  let th = v * PI;
  return vec3f(sin(th) * sin(ph), cos(th), sin(th) * cos(ph));
}

fn envUV(d: vec3f) -> vec2f {
  return vec2f(atan2(d.x, d.z) / (2.0 * PI) + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI);
}

// ------------------------------------------------------------------------------------ light probe
@group(0) @binding(0) var<storage, read> envIn: array<vec4f>;
@group(0) @binding(1) var envOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var envSrc: texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> shOut: array<vec4f>; // 9 × rgb, then dominant dir + directionality
@group(0) @binding(4) var envSamp: sampler;
@group(0) @binding(5) var<uniform> G: vec4f; // GGX level: roughness, source mip count, sample count, unused

// the probe's storage scale (trace.wgsl env: envBuf + 8), 1 where none is written
fn probeScaleIn() -> f32 {
  let n = ENV_W * ENV_H;
  if (arrayLength(&envIn) < n + 9u) { return 1.0; }
  let k = envIn[n + 8u].x;
  return select(1.0, k, k > 0.0);
}
@compute @workgroup_size(8, 8)
fn envCopy(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= ENV_W || gid.y >= ENV_H) { return; }
  // (× the probe's scale — the frame's pre-exposure, trace.wgsl env —: in a half float's range at any light; raw, a dusk's radiance fell
  // among its subnormals, the colours in steps — its readers divide: envSpec, character.wgsl envSpecular, trace.wgsl seaSkyRadiance)
  textureStore(envOut, gid.xy, vec4f(envIn[gid.y * ENV_W + gid.x].rgb * probeScaleIn(), 1.0));
}

// 2×2 average, solid-angle weighted (sin θ of the source rows)
@compute @workgroup_size(8, 8)
fn envDown(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(envOut);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let src = vec2i(textureDimensions(envSrc));
  var acc = vec3f(0.0);
  var wsum = 0.0;
  for (var j = 0; j < 2; j++) {
    let y = min(i32(gid.y) * 2 + j, src.y - 1);
    let w = sin((f32(y) + 0.5) / f32(src.y) * PI) + 1e-3;
    for (var i = 0; i < 2; i++) {
      let x = min(i32(gid.x) * 2 + i, src.x - 1);
      acc += w * textureLoad(envSrc, vec2i(x, y), 0).rgb;
      wsum += w;
    }
  }
  textureStore(envOut, gid.xy, vec4f(acc / wsum, 1.0));
}

fn hammersley(i: u32, n: u32) -> vec2f {
  var b = i;
  b = (b << 16u) | (b >> 16u);
  b = ((b & 0x55555555u) << 1u) | ((b & 0xAAAAAAAAu) >> 1u);
  b = ((b & 0x33333333u) << 2u) | ((b & 0xCCCCCCCCu) >> 2u);
  b = ((b & 0x0F0F0F0Fu) << 4u) | ((b & 0xF0F0F0F0u) >> 4u);
  b = ((b & 0x00FF00FFu) << 8u) | ((b & 0xFF00FF00u) >> 8u);
  return vec2f(f32(i) / f32(n), f32(b) * 2.3283064365386963e-10);
}

// GGX pre-filtered radiance (N = V = R), filtered importance sampling from the box-mipped probe
@compute @workgroup_size(8, 8)
fn envGGX(@builtin(global_invocation_id) gid: vec3u) {
  let size = textureDimensions(envOut);
  if (gid.x >= size.x || gid.y >= size.y) { return; }
  let n = envDir((f32(gid.x) + 0.5) / f32(size.x), (f32(gid.y) + 0.5) / f32(size.y));
  let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(n.y) > 0.99);
  let tx = normalize(cross(up, n));
  let ty = cross(n, tx);
  let a = G.x * G.x;
  let count = u32(G.z);
  let texelSolid = 4.0 * PI / f32(ENV_W * ENV_H);
  var acc = vec3f(0.0);
  var wsum = 0.0;
  for (var i = 0u; i < count; i++) {
    let xi = hammersley(i, count);
    let ct = sqrt((1.0 - xi.y) / (1.0 + (a * a - 1.0) * xi.y));
    let st = sqrt(1.0 - ct * ct);
    let ph = 2.0 * PI * xi.x;
    let h = tx * (st * cos(ph)) + ty * (st * sin(ph)) + n * ct;
    let l = 2.0 * dot(n, h) * h - n;
    let nl = dot(n, l);
    if (nl <= 0.0) { continue; }
    // pdf of l (N = V): D(h) / 4 → mip whose texels match the sample's solid angle
    let dd = ct * ct * (a * a - 1.0) + 1.0;
    let d = a * a / (PI * dd * dd);
    let solid = 1.0 / (f32(count) * d * 0.25 + 1e-6);
    let lod = clamp(0.5 * log2(solid / texelSolid) + 1.0, 0.0, G.y - 1.0);
    acc += textureSampleLevel(envSrc, envSamp, envUV(l), lod).rgb * nl;
    wsum += nl;
  }
  textureStore(envOut, gid.xy, vec4f(acc / max(wsum, 1e-6), 1.0));
}

var<workgroup> shAcc: array<array<vec3f, 9>, 64>;

fn shBasis(d: vec3f) -> array<f32, 9> {
  return array<f32, 9>(
    0.282095,
    0.488603 * d.y, 0.488603 * d.z, 0.488603 * d.x,
    1.092548 * d.x * d.y, 1.092548 * d.y * d.z, 0.315392 * (3.0 * d.z * d.z - 1.0),
    1.092548 * d.x * d.z, 0.546274 * (d.x * d.x - d.y * d.y));
}

@compute @workgroup_size(64)
fn envSH(@builtin(local_invocation_id) lid: vec3u) {
  var acc: array<vec3f, 9>;
  let n = ENV_W * ENV_H;
  for (var i = lid.x; i < n; i += 64u) {
    let x = i % ENV_W;
    let y = i / ENV_W;
    let v = (f32(y) + 0.5) / f32(ENV_H);
    let d = envDir((f32(x) + 0.5) / f32(ENV_W), v);
    let dw = (2.0 * PI / f32(ENV_W)) * (PI / f32(ENV_H)) * sin(v * PI); // solid angle
    let L = envIn[i].rgb * dw;
    let b = shBasis(d);
    for (var k = 0u; k < 9u; k++) { acc[k] += L * b[k]; }
  }
  shAcc[lid.x] = acc;
  workgroupBarrier();
  if (lid.x != 0u) { return; }
  var tot: array<vec3f, 9>;
  for (var t = 0u; t < 64u; t++) {
    for (var k = 0u; k < 9u; k++) { tot[k] += shAcc[t][k]; }
  }
  for (var k = 0u; k < 9u; k++) { shOut[k] = vec4f(tot[k], 0.0); }
  // dominant direction of the light (luminance of the L1 band) and how directional it is
  // (|L1| / L0 = √3 for a single distant source)
  let lum = vec3f(0.2126, 0.7152, 0.0722);
  let l1 = vec3f(dot(tot[3], lum), dot(tot[1], lum), dot(tot[2], lum));
  let l0 = max(dot(tot[0], lum), 1e-20);
  let m = length(l1);
  shOut[9] = vec4f(select(vec3f(0.0, 1.0, 0.0), l1 / m, m > 0.0), clamp(m / (1.7320508 * l0), 0.0, 1.0));
  // the key light (the near world's star, analytic — trace.wgsl keyLight — the probe without it): its
  // direction and the disc's angular radius, its irradiance and on (0/1); on, it is the dominant light —
  // the hull's shadow map, its shadow on the ground
  let key = envIn[n + 1u];
  shOut[10] = envIn[n];
  shOut[11] = key;
  // (PLAN-J3 J3-2: the aerial table's reach and the metres per unit — trace.wgsl keyLight —, for shipAir; none where not written)
  shOut[12] = select(vec4f(0.0), envIn[n + 7u], arrayLength(&envIn) >= n + 8u);
  // (the probe's storage scale, for its GGX levels' readers — envSpec)
  shOut[22] = vec4f(probeScaleIn(), 0.0, 0.0, 0.0);
  if (key.w > 0.5) { shOut[9] = vec4f(normalize(envIn[n].xyz), 1.0); }
}


// ------------------------------------------------------------------------------------ the ship
@group(0) @binding(0) var<uniform> S: Ship;
@group(0) @binding(1) var<storage, read> sh: array<vec4f>;
@group(0) @binding(2) var envTex: texture_2d<f32>; // GGX pre-filtered: mip = roughness · (count − 1)
@group(0) @binding(3) var linSamp: sampler;
@group(0) @binding(7) var shadowTex: texture_depth_2d;
@group(0) @binding(8) var shadowSamp: sampler_comparison;
@group(0) @binding(9) var<storage, read> jets: array<Jet>;
// (PLAN-J3 J3-2) the tracer's aerial table (trace.wgsl aerial: rgb the light the air scatters towards the eye × pre-exposure; rgb what
// it lets through), the image's AP_X × AP_Y columns, 32 slices from the eye out to S.air.x
@group(0) @binding(41) var apA: texture_3d<f32>;
@group(0) @binding(42) var apB: texture_3d<f32>;
@group(0) @binding(43) var apSamp: sampler;
@group(0) @binding(10) var scene: texture_2d<f32>; // the traced image the ship is drawn over (× pre-exposure)
@group(0) @binding(11) var<storage, read> sceneDepth: array<f32>; // the traced occlusion depth [M] (post.wgsl occlusion)
@group(0) @binding(12) var<storage, read> inst: array<Inst>;
@group(0) @binding(13) var albedoMap: texture_2d<f32>; // the Lander's paint (sRGB)
@group(0) @binding(14) var normalMap: texture_2d<f32>; // its tangent-space normals (v down the image)
@group(0) @binding(15) var lightsMap: texture_2d<f32>; // its lights' emission
@group(0) @binding(16) var mapSamp: sampler;
// the F-35's maps (scripts/build-f35-maps.py): two layers — the airframe's paint, the atlas of the rest —
// of colour (sRGB; alpha: the glass's cover), normals, metal-roughness (glTF's: g roughness, b metalness)
@group(0) @binding(22) var jetAlbedo: texture_2d_array<f32>;
@group(0) @binding(23) var jetNormal: texture_2d_array<f32>;
@group(0) @binding(24) var jetMr: texture_2d_array<f32>;
// its panoramic cockpit display's picture (src/f35/pcd.ts: drawn on a canvas, sRGB)
@group(0) @binding(25) var jetScreen: texture_2d<f32>;
@group(0) @binding(26) var trafficAlbedo: texture_2d_array<f32>; // the airliners' paint (sRGB; a layer each)
@group(0) @binding(45) var sunMap: texture_depth_2d; // the relief and the buildings seen from the Sun (renderer sunDepth — sceneSun)
@group(0) @binding(44) var gisAlbedo: texture_2d_array<f32>; // the GIS objects' pictures (sRGB; a layer each — ship.ts gisPicture)
@group(0) @binding(46) var gisKtx: texture_2d_array<f32>; // their GPU-compressed pictures, 1024² (KTX2 — ship.ts gisKtxPicture)
// the A320 (docs/PLAN-A320.md — scripts/build-a320-maps.py): its colour (sRGB) and normal maps, three layers — 0 the
// livery's fuselage, 1 the static elements, 2 an atlas of 2048² cells (the livery's engines, the gear / the placards)
@group(0) @binding(27) var a320Albedo: texture_2d_array<f32>;
@group(0) @binding(28) var a320Normal: texture_2d_array<f32>;
@group(1) @binding(0) var stationDepth: texture_2d<f32>; // the station's box: distance [m], coverage

struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) mat: f32,
  @location(3) ao: f32,
  @location(4) uv: vec2f,
};

struct VOut {
  @builtin(position) @invariant clip: vec4f,
  @location(0) p: vec3f,   // camera frame C
  @location(1) n: vec3f,
  @location(2) mat: f32,
  @location(3) ao: f32,
  @location(4) q: vec3f,   // position and normal in the ship's frame (procedural plating)
  @location(5) qn: vec3f,
  @location(6) uv: vec2f,
  @location(7) @interpolate(flat) ii: u32,
};

// the pipeline drawing the craft's images in the sea (ship.ts: pipes.mirror)
override MIRROR: bool = false;
// the F-35's own pipeline (ship.ts: pipes.shipJet): its maps alone, the other craft's procedural plating and grime left out
override HULL_JET: bool = false;
// the A320's own from outside, and the traffic's (ship.ts familyPipes): its maps and its grime, no plating, none of the other craft's
override HULL_A320: bool = false;
// the Space Shuttle's own (ship.ts familyPipes; materials 140–147 — shuttleMat): its maps in the A320's bindings, bound for it
override HULL_SHUTTLE: bool = false;
// the launch pads' own (ship.ts familyPipes; materials 170–180 — padMat, scripts/launch/kit.ts): weathered steel, concrete, brick
override HULL_PAD: bool = false;
// a pipeline of one craft: none of the other craft's procedural plating, none of their materials
override HULL_OWN: bool = HULL_JET || HULL_A320 || HULL_SHUTTLE || HULL_PAD;
// the A320's flight deck's own pipeline (ship.ts familyPipes, with HULL_JET): its materials alone (deckMat), none of the other craft's; its
// shadow read only where the key light reaches; the thrusters' and the lamps' light on the craft's first instance left out (the deck is
// never it) — the same image, 24 Dec 2026
override DECK: bool = false;
// the Shuttle's (with DECK): two sheets alone, drawn (scripts/shuttle/panels.py) — its legends lit by night
override DECK_SHUTTLE: bool = false;
// the H145's cockpit (with DECK): its one sheet (scripts/build-h145-cockpit.py), its legends lit alike by its instrument lights
override DECK_HELI: bool = false;

// the near plane [m] (reversed depth: 1 there, 0 at infinity)
const NEAR = 0.01;

fn project(p0: vec3f) -> vec4f {
  // (R4b: a craft afar seen where the air shows it, lifted as the ground and the scenery about it — the projection's alone)
  var p = p0;
  if (S.lift.w > 0.5 && S.sea.w > -1e8) {
    let d = length(p0);
    let L = (S.lift.x + S.lift.y * d) * d * d;
    p += S.sea.xyz * (L * smoothstep(0.5 * S.lift.z, S.lift.z, L / max(d, 1.0)));
  }
  // same pinhole as the tracer: ndc = (x / (z tan·aspect), y / (z tan)); depth = near / z
  // (then the box's own ndc: ndc' = (ndc − centre) × scale, in clip space)
  let xy = (vec2f(p.x / S.proj.x, p.y / S.proj.y) - S.view.xy * p.z) * S.view.zw;
  return vec4f(xy, NEAR, p.z);
}

// (25 Nov 2026 — PROBLEMES « mont Faron »: the canopy and the flames seen through a near crown) The scene's occlusion distance [m]
// along a camera-frame point or direction — the traced or rastered image's (post.wgsl occlusion): what hides the craft's hull (fs), its
// glass (fsJetGlass) and ends its flames' march (plumeFs). None given (S.img.w 0): infinitely far.
fn sceneDistAt(p: vec3f) -> f32 {
  if (S.img.w <= 0.5) { return 1e30; }
  let px = vec2f((p.x / (p.z * S.proj.x) + 1.0) * 0.5, (1.0 - p.y / (p.z * S.proj.y)) * 0.5) * S.img.xy;
  let q = vec2u(clamp(px, vec2f(0.0), S.img.xy - 1.0));
  return sceneDepth[q.y * u32(S.img.x) + q.x] * S.img.z;
}

/** The flight stick's turn: forward (about the ship's x), to the right (about z), twisted (about y). */
fn stickRot(a: vec3f) -> mat3x3f {
  let cx = cos(a.x); let sx = sin(a.x);
  let cz = cos(a.y); let sz = sin(a.y);
  let cy = cos(a.z); let sy = sin(a.z);
  let Rx = mat3x3f(vec3f(1.0, 0.0, 0.0), vec3f(0.0, cx, sx), vec3f(0.0, -sx, cx));
  let Rz = mat3x3f(vec3f(cz, sz, 0.0), vec3f(-sz, cz, 0.0), vec3f(0.0, 0.0, 1.0));
  let Ry = mat3x3f(vec3f(cy, 0.0, -sy), vec3f(0.0, 1.0, 0.0), vec3f(sy, 0.0, cy));
  return Rz * Rx * Ry;
}

/** A vertex where it is drawn (the cockpit's flight sticks, 72: turned about their pivots as the pilot flies;
 *  the landing gear's pistons and wheels: up by their leg's oleo compression — gear-mesh.ts). */
fn stickPos(v: VIn) -> vec3f {
  if (abs(v.mat - 72.0) < 0.5) {
    let pv = select(S.piv1.xyz, S.piv0.xyz, v.pos.x > 0.0);
    return pv + stickRot(S.ctl.xyz) * (v.pos - pv);
  }
  // (the gear's parts: the material's fraction 0.04 + 0.12 × leg + 0.03 × role; role 1 slides)
  let f = v.mat - floor(v.mat + 0.5);
  if (f > 0.02) {
    let leg = u32(floor((f - 0.035) / 0.12));
    let role = u32(round((f - 0.04 - 0.12 * f32(leg)) / 0.03));
    let H = S.gearH[min(leg, 2u)];
    let up = 1.0 - S.gear.x;
    if (role == 2u) {
      // (a door: closing under the belly as the gear comes up — turned about its top edge, inwards)
      let s = select(-1.0, 1.0, v.pos.x > H.x);
      let e = vec2f(H.x + s * H.w, H.y);
      let a = -s * up * 1.5707963;
      let d = v.pos.xy - e;
      return vec3f(e + vec2f(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)), v.pos.z);
    }
    // (the leg: the oleo compressed, then the whole leg folded forwards about its hinge as it comes up)
    var p = v.pos;
    if (role == 1u) {
      p.y += select(select(S.gear.w, S.gear.z, leg == 1u), S.gear.y, leg == 0u);
    }
    let a = -up * 1.5707963;
    let d = p.yz - H.yz;
    return vec3f(p.x, H.y + d.x * cos(a) - d.y * sin(a), H.z + d.x * sin(a) + d.y * cos(a));
  }
  return v.pos;
}

// ---- the F-35 (docs/PLAN-F35.md): its materials 30–34 (30 the airframe's layer, 31 the atlas's, 32 the
// canopy's glass, 33 the lights, 34 the visor), each vertex's part in the integer of its AO; the part's map
// (its control surface on its hinge, its gear leg on its track…) an instance record after the craft's
// (the A320's too: its materials 100–119, its flight deck's 120–139, their parts their rig's nodes — src/a320/rig.ts —; the Shuttle's
// 140–149 the same — scripts/build-shuttle.py)
fn isJet(m: f32) -> bool { return (m > 29.5 && m < 39.5) || (m > 99.5 && m < 149.5); }
fn jetMap(v: VIn, ii: u32) -> mat4x4f { return inst[u32(inst[ii].flags.w + 0.5) + u32(v.ao)].model; }
// (a traffic airliner drawn as the game's A320: its livery's record, the last of its slot's — ship.ts A320_LIVERY_REC, MAX_PARTS − 1)
const A320_LIVERY_REC = 191u;
/** The A320's texel for a material and a UV in its own image: the layer, the UV in it (a cell of the atlas: its UV
 *  wrapped — the engines' repeat —, kept half a texel off the cell's edges), the cell's scale (the derivatives'). */
fn a320Map(part: u32, uv: vec2f) -> vec4f {
  switch part {
    case 100u, 101u: { return vec4f(0.0, uv, 1.0); }
    case 102u: { return vec4f(1.0, uv, 1.0); }
    case 103u, 104u, 114u, 115u: { return vec4f(2.0, clamp(fract(uv), vec2f(0.0005), vec2f(0.9995)) * 0.5, 0.5); }
    case 112u, 113u: { return vec4f(2.0, vec2f(0.5, 0.0) + clamp(uv, vec2f(0.0005), vec2f(0.9995)) * 0.5, 0.5); }
    case 105u: { return vec4f(2.0, vec2f(0.0, 0.5) + clamp(uv, vec2f(0.0005), vec2f(0.9995)) * 0.5, 0.5); }
    default: { return vec4f(0.0, uv, 1.0); }
  }
}
/** The A320's flight deck by night: 0 in daylight, 1 with no direct light on the craft (the Sun set, eclipsed) — as
 *  the Ranger's cabin judges it (fsCabin). */
fn deckNight() -> f32 {
  let d = vec4f(fromProbe(sh[9].xyz), sh[9].w);
  let Ek = select(irradiance(d.xyz) * d.w * 2.0, sh[11].rgb, sh[11].w > 0.5);
  return 1.0 - smoothstep(0.004, 0.06, dot(Ek, vec3f(0.2126, 0.7152, 0.0722)) * S.light.x);
}
/** The A320's wings bent by their load (docs/PLAN-A320.md, A13 — src/a320/flex.ts): its tip's rise [m] in its first
 *  part record's flags.x (ship.ts); a vertex outboard of the fuselage (|x| > 2 m) and ahead of the tail (z > −10 m) —
 *  the wing, its engine, slats, flaps, ailerons and spoilers — up by the rise × the square of the way to the tip (17 m). */
fn a320Tip(ii: u32) -> f32 { return inst[u32(inst[ii].flags.w + 0.5)].flags.x; }
fn a320Bent(v: VIn) -> bool { return v.mat > 99.5 && v.mat < 119.5; }
fn a320Flex(p: vec3f, tip: f32) -> vec3f {
  let u = clamp((abs(p.x) - 2.0) / 15.0, 0.0, 1.05);
  return p + vec3f(0.0, select(0.0, tip * u * u, p.z > -10.0), 0.0);
}
/** its normals turned with the wing's slope (about the ship's z: the left wing's, x > 0, inboard as it rises) */
fn a320FlexN(p: vec3f, n: vec3f, tip: f32) -> vec3f {
  let u = clamp((abs(p.x) - 2.0) / 15.0, 0.0, 1.05);
  let a = select(0.0, sign(p.x) * atan(2.0 * tip * u / 15.0), p.z > -10.0);
  let c = cos(a);
  let s = sin(a);
  return vec3f(n.x * c - n.y * s, n.x * s + n.y * c, n.z);
}
/** A part of the F-35's or the A320's where it is posed (its rig's map; the A320's wings bent). */
fn jetPos(v: VIn, ii: u32) -> vec3f {
  let p = (jetMap(v, ii) * vec4f(v.pos, 1.0)).xyz;
  if (a320Bent(v)) { return a320Flex(p, a320Tip(ii)); }
  return p;
}
// The missiles' control fins (scripts/build-missiles.ts, src/game/missile-models.ts: materials 93–96, fin k): each turned about
// its hinge — its radial line at roll roll0 + k·90° about z, at the station hingeZ — by its deflection. Their record (ship.ts,
// the instance's flags.w): model[0] the four deflections [rad], model[1].x the hinge's z, .y roll0.
fn isFin(m: f32) -> bool { return m > 92.5 && m < 96.5; }
fn rotAbout(q: vec3f, a: vec3f, t: f32) -> vec3f {
  let c = cos(t);
  let s = sin(t);
  return q * c + cross(a, q) * s + a * dot(a, q) * (1.0 - c);
}
fn finAxis(v: VIn, ii: u32) -> vec4f {
  let R = inst[u32(inst[ii].flags.w + 0.5)].model;
  let k = u32(v.mat - 92.5);
  let phi = R[1].y + f32(k) * 1.5707963;
  return vec4f(cos(phi), sin(phi), 0.0, R[0][k]);
}
fn finPos(v: VIn, ii: u32) -> vec3f {
  let a = finAxis(v, ii);
  let h = vec3f(0.0, 0.0, inst[u32(inst[ii].flags.w + 0.5)].model[1].x);
  return h + rotAbout(v.pos - h, a.xyz, a.w);
}
// The war's ground units (scripts/build-ground-units.ts, src/game/ground-units.ts): the turret (material 75) turned about y at
// z = turretZ; the arm or the gun (76) and the missiles on its rails (78) pitched about x at (armY, armZ), then turned with the
// turret; rail k's missile (its k in uv.x) gone once fired — folded onto the arm's pivot. Their record: model[0] = (yaw, pitch,
// missiles left, burnt), model[1] = (turretZ, armY, armZ).
// (75, 76, 78 alone — 77, the tracks' and tyres' rubber, stays with the hull: it had turned with the turret, the tracks askew
// under it — Sam)
fn isTurret(m: f32) -> bool { return (m > 74.5 && m < 76.5) || (m > 77.5 && m < 78.5); }
fn rotX(q: vec3f, t: f32) -> vec3f { return vec3f(q.x, q.y * cos(t) - q.z * sin(t), q.y * sin(t) + q.z * cos(t)); }
fn rotY(q: vec3f, t: f32) -> vec3f { return vec3f(q.x * cos(t) + q.z * sin(t), q.y, -q.x * sin(t) + q.z * cos(t)); }
fn groundPose(q: vec3f, v: VIn, ii: u32, isNormal: bool) -> vec3f {
  let R = inst[u32(inst[ii].flags.w + 0.5)].model;
  let tp = vec3f(0.0, 0.0, R[1].x);
  let ap = vec3f(0.0, R[1].y, R[1].z);
  var p = q;
  // (the arm's pitch: + its front up — about x, the unit's left)
  if (v.mat > 75.5) { p = select(ap + rotX(p - ap, -R[0].y), rotX(p, -R[0].y), isNormal); }
  return select(tp + rotY(p - tp, R[0].x), rotY(p, R[0].x), isNormal);
}
fn groundPos(v: VIn, ii: u32) -> vec3f {
  let R = inst[u32(inst[ii].flags.w + 0.5)].model;
  // (a missile fired: its rail empty — the vertex folded onto the arm's pivot, nothing drawn)
  if (v.mat > 77.5 && v.uv.x + 0.5 > R[0].z) { return vec3f(0.0, R[1].y, R[1].z); }
  return groundPose(v.pos, v, ii, false);
}
// The traffic's plain airliners' landing gear (src/traffic/airliner-gear.ts, scripts/build-traffic-gear.ts: the game's A320's legs
// baked into the plain meshes — materials 55 its paint, 56 its chrome, 57 its tyres, 58 its hubs; each vertex's leg in its ambient
// occlusion: 1 + leg): turned about its hinge towards its bay by the A320's angle (its position 0.2…0.8 — FlightGear's), shrunk into
// it under 0.6 — at 0 a point, nothing drawn. The position 0…1 in the instance's record (ship.ts: its model[0].x — traffic/livery.ts
// liveryRecord); no record: up (an airliner drawn by a mission, in the air).
fn isTrafficGear(m: f32) -> bool { return m > 54.5 && m < 58.5; }
fn trafficGear(ii: u32) -> f32 {
  return select(0.0, inst[u32(inst[ii].flags.w + 0.5)].model[0].x, inst[ii].flags.w > 0.5);
}
/** the leg's turn — its axis (xyz) and angle [rad] (w) — and its hinge (xyz) and shrink (w) at the instance's gear position */
fn trafficLeg(v: VIn, ii: u32) -> array<vec4f, 2> {
  let kind = u32(inst[ii].flags.x + 0.5);
  let k = min(select(0u, 6u, kind == 5u) + 2u * min(u32(max(v.ao - 0.5, 0.0)), 2u), 10u);
  let g = clamp(trafficGear(ii), 0.0, 1.0);
  let H = S.tgear[k];
  let A = S.tgear[k + 1u];
  return array<vec4f, 2>(vec4f(A.xyz, H.w * (1.0 - clamp((g - 0.2) / 0.6, 0.0, 1.0))), vec4f(H.xyz, smoothstep(0.0, 0.6, g)));
}
fn trafficGearPos(v: VIn, ii: u32) -> vec3f {
  let L = trafficLeg(v, ii);
  return L[1].xyz + rotAbout((v.pos - L[1].xyz) * L[1].w, L[0].xyz, L[0].w);
}

/** A vertex where it is drawn, in its craft's frame (the F-35's parts posed; the Ranger's gear and sticks; a missile's fins; a
 *  ground unit's turret and arm; a plain airliner's gear). */
fn isTrafficRig(m: f32) -> bool { return m >= 150.0 && m <= 161.0; }
fn trafficPart(v: VIn, ii: u32) -> mat4x4f {
  let record = u32(inst[ii].flags.w + 0.5);
  let base = u32(inst[record].flags.x + 0.5);
  return inst[base + u32(v.ao)].model;
}
// (PLAN-GIS-VIEWER-AAA G4-3D, animations) a GIS object's moving part: its pose group in its AO float's eighths (gis/model-mesh.ts —
// 0 still), the group's map now in the instance records from its instance's flags.w (ship.ts GIS_NODE_AT, gis/animation.ts
// instanceMaps), the frame before's GIS_NODES records further (ship.ts writePrevPoses — motionVert)
const GIS_NODES = 192u;
fn isGisMat(m: f32) -> bool { return abs(m - 90.0) < 0.5 || (m > 198.5 && m < 775.5) || (m > 799.5 && m < 1951.5); }
fn gisGroup(v: VIn) -> u32 { return select(0u, u32(max(v.ao, 0.0) * 0.125), isGisMat(v.mat)); }
fn gisAnimated(v: VIn, ii: u32) -> bool { return gisGroup(v) > 0u && inst[ii].flags.w > 0.5; }
fn gisNodeMap(v: VIn, ii: u32, before: bool) -> mat4x4f {
  return inst[u32(inst[ii].flags.w + 0.5) + gisGroup(v) - 1u + select(0u, GIS_NODES, before)].model;
}
// (a normal through an affine map: its 3 × 3's cofactors — the inverse transposed times the determinant —, signed by it)
fn gisNormal(M: mat4x4f, n: vec3f) -> vec3f {
  let a = M[0].xyz;
  let b = M[1].xyz;
  let c = M[2].xyz;
  let r = cross(b, c) * n.x + cross(c, a) * n.y + cross(a, b) * n.z;
  return r * select(1.0, -1.0, dot(a, cross(b, c)) < 0.0);
}
fn shipPos(v: VIn, ii: u32) -> vec3f {
  if (gisAnimated(v, ii)) { return (gisNodeMap(v, ii, false) * vec4f(v.pos, 1.0)).xyz; }
  if (isTrafficRig(v.mat)) { return (trafficPart(v, ii) * vec4f(v.pos, 1.0)).xyz; }
  if (isJet(v.mat)) { return jetPos(v, ii); }
  if (isTrafficGear(v.mat)) { return trafficGearPos(v, ii); }
  if (isFin(v.mat) && inst[ii].flags.w > 0.5) { return finPos(v, ii); }
  if (isTurret(v.mat) && inst[ii].flags.w > 0.5) { return groundPos(v, ii); }
  return stickPos(v);
}
// (the AO float without a part's index: a jet's or a traffic rig's in its whole part, a GIS object's pose group in its eighths)
fn jetAo(v: VIn) -> f32 {
  if (isGisMat(v.mat)) { return v.ao - 8.0 * f32(gisGroup(v)); }
  return select(v.ao, fract(v.ao), isJet(v.mat) || isTrafficRig(v.mat));
}

// the cockpit's controls (cockpit/controls.ts: material 73 — the control's index in uv.x, its part in
// uv.y: 0 the base, still; 1 the arm, 2 the knob, 3 the lit cap, moving): per control its moving part's
// pivot and angle, the axis it turns about, a push, the lamp's light and the hover
struct Controls { pose: array<vec4f, 128> };
@group(0) @binding(20) var<uniform> K: Controls;
// their placards (cockpit/placards.ts: a cell per control, 4 × 8; white text, its alpha)
@group(0) @binding(21) var placardTex: texture_2d<f32>;

// a control vertex's index and part (uv: index + a placard's u × 0.9, part + its v × 0.9 — a margin
// against the interpolation's rounding)
fn ctlIndex(uv: vec2f) -> u32 { return u32(floor(uv.x + 0.002)); }
fn ctlPart(uv: vec2f) -> u32 { return u32(floor(uv.y + 0.002)); }

fn turnAbout(v: vec3f, k: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  return v * c + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - c);
}

@vertex
fn ctlVs(v: VIn, @builtin(instance_index) ii: u32) -> VOut {
  var o: VOut;
  let M = inst[ii].model;
  var pos = v.pos;
  var nrm = v.nrm;
  let kp = ctlPart(v.uv);
  if (kp >= 1u && kp <= 3u) {
    let i = ctlIndex(v.uv) * 4u;
    let P = K.pose[i];
    let A = K.pose[i + 1u].xyz;
    pos = P.xyz + turnAbout(v.pos - P.xyz, A, P.w) + K.pose[i + 2u].xyz;
    nrm = turnAbout(v.nrm, A, P.w);
  }
  let p = (M * vec4f(pos, 1.0)).xyz;
  o.p = p;
  o.clip = project(p);
  o.n = (M * vec4f(nrm, 0.0)).xyz;
  o.mat = v.mat;
  o.ao = v.ao;
  o.q = pos;
  o.qn = nrm;
  o.uv = v.uv;
  o.ii = ii;
  return o;
}

// the depth alone, first (the shading then runs once a pixel — the cabin's surfaces overlap many times);
// the cockpit's glass left out
struct DOut { @builtin(position) @invariant clip: vec4f };
@vertex
fn depthVs(v: VIn, @builtin(instance_index) ii: u32) -> DOut {
  var o: DOut;
  o.clip = depthClip(v, ii);
  return o;
}
fn depthClip(v: VIn, ii: u32) -> vec4f {
  if (abs(v.mat - 71.0) < 0.5) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  // (the A320 exterior placards (105) and flight deck overlays: their alpha holes are cut by the
  // shading, not here)
  if (abs(v.mat - 105.0) < 0.5 || abs(v.mat - 122.0) < 0.5 || abs(v.mat - 133.0) < 0.5 || abs(v.mat - 134.0) < 0.5) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  return project((inst[ii].model * vec4f(shipPos(v, ii), 1.0)).xyz);
}

// (PLAN-GIS-VIEWER-AAA G4-3D, transparency) the depth pre-pass, the shadow map and the motion pass for the meshes holding a cut or
// faded GIS material (ship.ts cutPipes — their own pipelines: the others' keep their fragment-less or discard-free passes): the
// material, its alpha word and its UV carried, the pixels gisCut leaves out
struct CutV {
  @builtin(position) @invariant clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) mw: vec2f, // the material, its alpha word
};
@vertex
fn depthCutVs(v: VIn, @builtin(instance_index) ii: u32) -> CutV {
  return CutV(depthClip(v, ii), v.uv, vec2f(v.mat, jetAo(v)));
}
@fragment
fn depthCutFs(c: CutV) -> @location(0) vec4f {
  if (gisCut(c.mw.x, c.mw.y, c.uv, c.clip.xy)) { discard; }
  return vec4f(0.0);
}
@vertex
fn shadowCutVs(v: VIn, @builtin(instance_index) ii: u32) -> CutV {
  return CutV(shadowClip(v, ii), v.uv, vec2f(v.mat, jetAo(v)));
}
@fragment
fn shadowCutFs(c: CutV) {
  if (gisCut(c.mw.x, c.mw.y, c.uv, c.clip.xy)) { discard; }
}

@vertex
fn vs(v: VIn, @builtin(instance_index) ii: u32) -> VOut { return shipVertex(v, ii); }
// the A320's flight deck's (DECK): its integral lighting's overlay (122) out of the image while it is unlit — by day, or the CABIN knob
// down: each of its pixels was shaded, then left out (deckMat, the same test)
@vertex
fn deckVs(v: VIn, @builtin(instance_index) ii: u32) -> VOut {
  var o = shipVertex(v, ii);
  if (abs(v.mat - 122.0) < 0.5 && S.cab.x * deckNight() < 0.0299) { o.clip = vec4f(2.0, 2.0, 2.0, 1.0); }
  return o;
}
fn shipVertex(v: VIn, ii: u32) -> VOut {
  var o: VOut;
  let M = inst[ii].model;
  let pos = shipPos(v, ii);
  var nrm = v.nrm;
  if (abs(v.mat - 72.0) < 0.5) { nrm = stickRot(S.ctl.xyz) * v.nrm; }
  if (isJet(v.mat)) { nrm = (jetMap(v, ii) * vec4f(v.nrm, 0.0)).xyz; }
  if (isFin(v.mat) && inst[ii].flags.w > 0.5) {
    let a = finAxis(v, ii);
    nrm = rotAbout(v.nrm, a.xyz, a.w);
  }
  if (isTurret(v.mat) && inst[ii].flags.w > 0.5) { nrm = groundPose(v.nrm, v, ii, true); }
  if (isTrafficGear(v.mat)) {
    let L = trafficLeg(v, ii);
    nrm = rotAbout(v.nrm, L[0].xyz, L[0].w);
  }
  if (isTrafficRig(v.mat)) { nrm = (trafficPart(v, ii) * vec4f(nrm, 0.0)).xyz; }
  if (gisAnimated(v, ii)) { nrm = gisNormal(gisNodeMap(v, ii, false), v.nrm); }
  if (a320Bent(v)) { nrm = a320FlexN(pos, nrm, a320Tip(ii)); }
  let p = (M * vec4f(pos, 1.0)).xyz;
  o.p = p;
  o.clip = project(p);
  o.n = (M * vec4f(nrm, 0.0)).xyz;
  o.mat = v.mat;
  o.ao = jetAo(v);
  o.q = pos;
  o.qn = nrm;
  o.uv = v.uv;
  o.ii = ii;
  return o;
}

// The craft mirrored in the sea (S.sea: its plane in C): drawn under it — the camera's view of the image a calm
// sea makes —, its triangles' winding reversed (the pipeline's front faces clockwise); fs shades the real
// point seen from the mirrored camera (MIRROR)
fn seaMirror(p: vec3f) -> vec3f { return p - 2.0 * (dot(S.sea.xyz, p) - S.sea.w) * S.sea.xyz; }
@vertex
fn mirrorVs(v: VIn, @builtin(instance_index) ii: u32) -> VOut {
  var o = shipVertex(v, ii);
  o.p = seaMirror(o.p);
  o.clip = project(o.p);
  return o;
}

// C → the probe's axes, and back
fn toProbe(v: vec3f) -> vec3f { return v.x * S.probeX.xyz + v.y * S.probeY.xyz + v.z * S.probeZ.xyz; }
fn fromProbe(d: vec3f) -> vec3f { return vec3f(dot(d, S.probeX.xyz), dot(d, S.probeY.xyz), dot(d, S.probeZ.xyz)); }

// Orthographic view of the ship from the dominant light (direction sh[9].xyz, towards the light):
// x, y ∈ [−1, 1] across the bounding sphere, depth 0 on the light's side.
// The map is two, side by side (ship.ts: SHADOW × 2): the left half about the flown craft and those near it
// (S.bound), the right about the nearest carrier (S.bound2) — its 300 m there, a texel 15 cm.
fn lightClipB(p: vec3f, b: vec4f) -> vec3f {
  let l = fromProbe(sh[9].xyz);
  // (the map's frame the camera's — as its readers build it: trace.wgsl shipShadow, station.wgsl, the walker's —; attached to the
  // craft's axes — S.shRefA/B, decision 42's first try — it turned the craft's shadow on the ground against theirs, 5 Nov:
  // the key holds the craft's pose in the camera instead — ship.ts)
  let e1 = normalize(cross(l, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(l.y) > 0.9)));
  let e2 = cross(l, e1);
  let q = p - b.xyz;
  let R = b.w;
  return vec3f(dot(q, e1) / R, dot(q, e2) / R, 0.5 - 0.5 * dot(q, l) / R);
}
fn lightClip(p: vec3f) -> vec3f { return lightClipB(p, S.bound); }

@vertex
fn shadowVs(v: VIn, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  return shadowClip(v, ii);
}
// (posed as drawn: the F-35's parts, a missile's fins, a ground unit's turret and gun — their shadows turning with them)
fn castPos(v: VIn, ii: u32) -> vec3f {
  return select(
    select(v.pos, jetPos(v, ii), isJet(v.mat)),
    shipPos(v, ii),
    ((isFin(v.mat) || isTurret(v.mat)) && inst[ii].flags.w > 0.5) || isTrafficGear(v.mat) || isTrafficRig(v.mat) || gisAnimated(v, ii),
  );
}
// The shadow it casts on the sea at rest (S.sea), the way the light comes, in the view's whole image: the near sea reads it under each of its waves
// (near-sea.wgsl inShadow).
@vertex
fn seaShadowVs(v: VIn, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  if (abs(v.mat - 71.0) < 0.5) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  let p = (inst[ii].model * vec4f(castPos(v, ii), 1.0)).xyz;
  let l = fromProbe(sh[9].xyz);
  let h = dot(S.sea.xyz, p) - S.sea.w;
  // (what is under the sea already: straight up to it)
  let q = p - select(S.sea.xyz * h, l * (h / max(dot(l, S.sea.xyz), 0.02)), h > 0.0);
  return vec4f(q.x / S.proj.x, q.y / S.proj.y, NEAR, q.z);
}
@fragment
fn seaShadowFs() -> @location(0) vec4f { return vec4f(1.0); }
fn shadowClip(v: VIn, ii: u32) -> vec4f {
  // (the cockpit's glass lets the light in: out of the map)
  if (abs(v.mat - 71.0) < 0.5) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  let q = castPos(v, ii);
  // (its half: the sphere holds the caster — none crosses into the other)
  let second = inst[ii].flags.y > 1.5;
  let c = lightClipB((inst[ii].model * vec4f(q, 1.0)).xyz, select(S.bound, S.bound2, second));
  return vec4f(c.x * 0.5 + select(-0.5, 0.5, second), c.y, c.z, 1.0);
}

fn irradiance(n: vec3f) -> vec3f {
  // Ramamoorthi & Hanrahan: E(n) = Σ Â_l L_lm Y_lm(n)
  let b = shBasis(toProbe(n));
  let A = array<f32, 9>(PI, 2.094395, 2.094395, 2.094395, 0.785398, 0.785398, 0.785398, 0.785398, 0.785398);
  var e = vec3f(0.0);
  for (var k = 0u; k < 9u; k++) { e += A[k] * b[k] * sh[k].rgb; }
  // (band 4 of the harmonics and the ground's night floor on the craft — PLAN-J3 J3-1, §8 question 7: comparisons, off as drawn — retired
  // with their levers ship.skyBand4 and ship.nightFloor at J5-R, 15 Nov 2026)
  return max(e, vec3f(0.0));
}

fn envSpec(d: vec3f, rough: f32) -> vec3f {
  // (stored × the probe's scale — envCopy —: back to radiance)
  let k = select(1.0, sh[22].x, arrayLength(&sh) >= 23u && sh[22].x > 0.0);
  return textureSampleLevel(envTex, linSamp, envUV(toProbe(d)), rough * (S.mat.w - 1.0)).rgb / k;
}

// An occlusion ao with the light the hollow's own sides send back into it, in their colour A (Jimenez et al. 2016, « Practical
// Realtime Strategies for Accurate Indirect Occlusion »: the fit of the multiple bounces) — a pale nacelle's inside no longer sooty.
fn aoBounced(ao: f32, A: vec3f) -> vec3f {
  let a = 2.0404 * A - 0.3324;
  let b = -4.7951 * A + 0.6417;
  let c = 2.7552 * A + 0.6903;
  return max(vec3f(ao), ((ao * a + b) * ao + c) * ao);
}

// split-sum environment BRDF scale and bias (Karis 2014, analytic fit): F0·x + y
fn envAB(rough: f32, nv: f32) -> vec2f {
  let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022);
  let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
  let r = rough * c0 + c1;
  let a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2f(-1.04, 1.04) * a004 + r.zw;
}

// How much the normals n turn within the pixel, as what it adds to α² (Kaplanyan & Hoffman 2016: half the squared derivatives, held)
fn pixelTurn(n: vec3f) -> f32 {
  let x = dpdx(n);
  let y = dpdy(n);
  return min(0.5 * (dot(x, x) + dot(y, y)), 0.18);
}

// What bare metals mirror at normal incidence, linear (their measured indices over the visible: src/metals.ts, its test)
const ALUMINIUM = vec3f(0.807, 0.823, 0.823);
const STEEL = vec3f(0.552, 0.565, 0.565);

// GGX specular from a disc light (angular radius rs) for the irradiance it gives at normal incidence:
// D · V (height-correlated Smith), the lobe widened by the disc (Karis 2013: α' = α + rs/2 — the
// highlight of a mirror-smooth varnish the Sun's own disc, not a point). Times F, E, n·l by the caller.
fn ggxSpec(nh: f32, nv: f32, nl: f32, rough: f32, rs: f32) -> f32 {
  let a = min(rough * rough + 0.5 * rs, 1.0);
  let aa = a * a;
  let dd = nh * nh * (aa - 1.0) + 1.0;
  let D = aa / (PI * dd * dd);
  let gv = nl * sqrt(nv * nv * (1.0 - aa) + aa);
  let gl = nv * sqrt(nl * nl * (1.0 - aa) + aa);
  let V = 0.5 / max(gv + gl, 1e-6);
  return D * V;
}

// How much of a direction (camera frame) the traced image holds: 1 well inside the frame, fading to 0
// over its last 6 % (and behind the camera)
fn inFrame(d: vec3f) -> f32 {
  if (d.z <= 0.0) { return 0.0; }
  let ndc = vec2f(d.x / (d.z * S.proj.x), d.y / (d.z * S.proj.y));
  let e = 1.0 - max(abs(ndc.x), abs(ndc.y));
  return smoothstep(0.0, 0.12, e);
}

// The far scene reflected along r, from the traced image itself: the world around the ship is at
// infinity next to its metres, so what a mirror shows along r is what the camera sees along r — at the
// image's full resolution (the probe's texels are 1.4° wide: windows and varnish reflected a blur).
// A cone of half-angle a: five taps (the centre, four around it). Radiance (the probe's units), weight.
fn screenRefl(r: vec3f, a: f32) -> vec4f {
  let w = inFrame(r);
  if (w <= 0.0) { return vec4f(0.0); }
  let dims = vec2f(textureDimensions(scene));
  let uv = vec2f(0.5 + 0.5 * r.x / (r.z * S.proj.x), 0.5 - 0.5 * r.y / (r.z * S.proj.y)) * dims;
  // (pixels per radian there)
  let rad = min(a * 0.5 * dims.y / (S.proj.y * r.z * r.z), 24.0);
  var acc = textureLoad(scene, clamp(vec2i(uv), vec2i(0), vec2i(dims) - 1), 0).rgb * 2.0;
  for (var k = 0; k < 4; k++) {
    let o = rad * vec2f(select(-0.7, 0.7, (k & 1) == 1), select(-0.7, 0.7, (k & 2) == 2));
    acc += textureLoad(scene, clamp(vec2i(uv + o), vec2i(0), vec2i(dims) - 1), 0).rgb;
  }
  return vec4f(acc / 6.0 / max(S.light.z, 1e-30), w);
}

// Poisson-disk PCF (8 taps, each a bilinear 2×2 comparison), normal-offset bias — in one half of the map
// (its sphere b: the offsets and the bias in its own texels — the carrier's a hundred times the craft's metres)
fn shadowHalf(p: vec3f, ng: vec3f, l: vec3f, b: vec4f, second: bool) -> f32 {
  if (b.w <= 0.0) { return 1.0; }
  let k = select(1.0, b.w / 20.0, second);
  let q = lightClipB(p + (ng * 0.05 + l * 0.02) * k, b);
  let uv = vec2f(0.5 + 0.5 * q.x, 0.5 - 0.5 * q.y);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  let texel = 1.0 / vec2f(textureDimensions(shadowTex));
  let lo = vec2f(select(0.0, 0.5, second), 0.0) + texel;
  let hi = vec2f(select(0.5, 1.0, second), 1.0) - texel;
  let at = vec2f(uv.x * 0.5 + select(0.0, 0.5, second), uv.y);
  let bias = select(0.0015, 0.12 / (2.0 * b.w), second);
  // (a receiver beyond the map's depth — the deck behind the craft, along the light — is behind all that is in it:
  // held at its far end, it is lit unless something of it stands between; else the map's square fell on the deck)
  let zr = min(q.z, 0.998);
  let taps = array<vec2f, 8>(
    vec2f(-0.613, 0.617), vec2f(0.170, -0.040), vec2f(-0.299, -0.792), vec2f(0.645, 0.493),
    vec2f(-0.651, -0.118), vec2f(0.422, -0.810), vec2f(0.035, 0.950), vec2f(0.934, -0.208));
  var s = 0.0;
  for (var i = 0; i < 8; i++) {
    s += textureSampleCompareLevel(shadowTex, shadowSamp, clamp(at + taps[i] * texel * 2.5, lo, hi), zr - bias);
  }
  return s / 8.0;
}
// (G4-3D, 7th lot) A cascade of the Sun's map read about a point (terrain-raster-hint.ts sunCascadeRead, the raster ground's — its reach
// no nearer march's, the cascade's texels its floor, longer on a face grazed by the Sun): the share of a 3 × 3 of texels with no relief
// nor building more than the reach before it towards the Sun
fn sceneSunRead(k: u32, x: f32, y: f32, dz: f32, H: f32, L: vec4f, nb: vec3f) -> f32 {
  let N = i32(textureDimensions(sunMap).y);
  let cl = clamp(dot(nb, L.xyz), 0.05, 1.0);
  let reach = max(3.0 * H / f32(N), 4.0 * H / f32(N) * sqrt(1.0 - cl * cl) / cl);
  let at = vec2i(vec2f((x * 0.5 + 0.5) * f32(N), (0.5 - y * 0.5) * f32(N))) + vec2i(i32(k) * N, 0);
  let lo = vec2i(i32(k) * N, 0);
  let hi = vec2i(i32(k + 1u) * N - 1, N - 1);
  var lit = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let d = textureLoad(sunMap, clamp(at + vec2i(i, j), lo, hi), 0);
      lit += select(1.0, 0.0, (dz - d) * 2.0 * L.w > reach);
    }
  }
  return lit / 9.0;
}
// The scene's light from the Sun at a point of C (its geometric normal ng): 1 lit, 0 in the shadow of the relief or of a building of the
// map (terrain-raster-hint.ts sunShadowFarAt, the same cascades and their fade); 1 off the map — past its cascades or its depth — or
// with none this frame (sunT[3].x 0)
fn sceneSun(p: vec3f, ng: vec3f) -> f32 {
  if (S.sunT[3].x < 0.5) { return 1.0; }
  let rel = vec3f(dot(p, S.sunAx[0].xyz), dot(p, S.sunAx[1].xyz), dot(p, S.sunAx[2].xyz));
  let nb = vec3f(dot(ng, S.sunAx[0].xyz), dot(ng, S.sunAx[1].xyz), dot(ng, S.sunAx[2].xyz));
  let R = S.sunT[0];
  let U = S.sunT[1];
  let L = S.sunT[2];
  let a = dot(rel, R.xyz);
  let b = dot(rel, U.xyz);
  for (var k = 0u; k < 2u; k++) {
    let C = S.sunT[6u + k];
    if (C.z <= 0.0) { continue; }
    let along = dot(rel, L.xyz) + C.w;
    if (abs(along) >= L.w) { continue; }
    let x = (a - C.x) / C.z;
    let y = (b - C.y) / C.z;
    let m = max(abs(x), abs(y));
    if (m >= 0.98) { continue; }
    var r = sceneSunRead(k, x, y, 0.5 - along / (2.0 * L.w), C.z, L, nb);
    let w = smoothstep(0.82, 0.98, m);
    let C1 = S.sunT[7];
    if (k == 0u && w > 0.0 && C1.z > 0.0) {
      let x1 = (a - C1.x) / C1.z;
      let y1 = (b - C1.y) / C1.z;
      let along1 = dot(rel, L.xyz) + C1.w;
      if (max(abs(x1), abs(y1)) < 0.98 && abs(along1) < L.w) {
        r = mix(r, sceneSunRead(1u, x1, y1, 0.5 - along1 / (2.0 * L.w), C1.z, L, nb), w);
      }
    }
    return r;
  }
  return 1.0;
}

fn shadowAt(p: vec3f, ng: vec3f, l: vec3f) -> f32 {
  return shadowHalf(p, ng, l, S.bound, false) * shadowHalf(p, ng, l, S.bound2, true);
}

fn hash3(p: vec3i) -> f32 {
  var h = u32(p.x) * 374761393u + u32(p.y) * 668265263u + u32(p.z) * 2246822519u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return f32(h ^ (h >> 16u)) / 4294967295.0;
}

fn vnoise(p: vec3f) -> f32 {
  let i = vec3i(floor(p));
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3i(1, 0, 0)), u.x), mix(hash3(i + vec3i(0, 1, 0)), hash3(i + vec3i(1, 1, 0)), u.x), u.y),
    mix(mix(hash3(i + vec3i(0, 0, 1)), hash3(i + vec3i(1, 0, 1)), u.x), mix(hash3(i + vec3i(0, 1, 1)), hash3(i + vec3i(1, 1, 1)), u.x), u.y),
    u.z);
}

// Plating on one projection plane (c in metres). Returns height [m] and, in y, the panel's tone.
// fw: a pixel's footprint [m] — features narrower than a few pixels fade out (no shimmering).
fn plate(c: vec2f, size: vec2f, axis: i32, fw: f32) -> vec2f {
  let g = c / size;
  let cell = floor(g);
  let id = vec3i(vec2i(cell), axis);
  let loc = (g - cell) * size;                      // position in the panel [m]
  let edge = min(loc, size - loc);                  // distances to its borders
  let seam = min(edge.x, edge.y);
  // seam: a 1.2 cm groove, 3 mm deep
  let gw = 0.006;
  let fadeSeam = clamp(gw / (1.5 * fw) - 0.35, 0.0, 1.0);
  var h = -0.003 * fadeSeam * (1.0 - smoothstep(0.0, gw, seam));
  // pillowed panel (4 mm over its span) with a small random tilt: reflections break panel by panel
  let uv = loc / size * 2.0 - 1.0;
  h += 0.004 * (1.0 - uv.x * uv.x) * (1.0 - uv.y * uv.y);
  let tilt = vec2f(hash3(id + vec3i(0, 0, 7)), hash3(id + vec3i(0, 0, 13))) - 0.5;
  h += dot(tilt, loc - 0.5 * size) * 0.012;
  // rivets: rows 4 cm inside the borders, every 12 cm, 8 mm heads
  let fadeRiv = clamp(0.004 / (1.5 * fw) - 0.35, 0.0, 1.0);
  let rx = vec2f(edge.x - 0.04, (fract(loc.y / 0.12) - 0.5) * 0.12);
  let ry = vec2f(edge.y - 0.04, (fract(loc.x / 0.12) - 0.5) * 0.12);
  let rv = min(length(rx), length(ry));
  h += 0.0012 * fadeRiv * (1.0 - smoothstep(0.0, 0.004, rv));
  return vec2f(h, hash3(id));
}


// ------------------------------------------------------------------------------------ the cockpit
// The cabin's surfaces (materials 60–72: scripts/build-cockpit.ts), shaded procedurally — the model came
// without its maps: relief on the dominant projection plane (c, metres), its height [m] by kind.
fn cabinHeight(kind: u32, c: vec2f, fw: f32) -> f32 {
  switch kind {
    // padded walls and ceiling, the airlock: quilted cushions 22 cm, seams between them
    case 61u, 70u: {
      let g = c / 0.22;
      let f = fract(g) * 2.0 - 1.0;
      let seam = clamp(0.004 / (1.5 * fw) - 0.35, 0.0, 1.0);
      return 0.006 * (1.0 - f.x * f.x) * (1.0 - f.y * f.y) - 0.002 * seam * (1.0 - smoothstep(0.0, 0.06, min(1.0 - abs(f.x), 1.0 - abs(f.y))));
    }
    // the floor: diamond plate, 3 cm
    case 60u: {
      let g = c / 0.03;
      let r = vec2f(fract(g.x + g.y) - 0.5, fract(g.x - g.y + 0.5 * floor(g.y)) - 0.5);
      let fade = clamp(0.01 / (1.5 * fw) - 0.35, 0.0, 1.0);
      return 0.0012 * fade * (1.0 - smoothstep(0.08, 0.2, abs(r.x) * abs(r.y) * 8.0));
    }
    // the seats: stitched fabric, 8 cm
    case 63u: {
      let f = fract(c / 0.08) * 2.0 - 1.0;
      return 0.0035 * (1.0 - f.x * f.x) * (1.0 - f.y * f.y);
    }
    // the consoles: panel lines every 12 cm
    case 62u: {
      let f = fract(c / 0.12);
      let e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 0.12;
      let fade = clamp(0.003 / (1.5 * fw) - 0.35, 0.0, 1.0);
      return -0.0008 * fade * (1.0 - smoothstep(0.0, 0.0015, e));
    }
    default: { return 0.0; }
  }
}

/**
 * The craft's inside, drawn under the canvas's size (renderer.ts shipFine): each frame its surfaces — their maps, their places, not its
 * outlines — read at another point of the pixel, the upsampling's Halton (post.wgsl taauCraftOff, the same), their maps a level finer
 * (S.pcd1.w: the render's scale): the upsampling puts its small print together at the canvas's own size. S.pcd1.z: the sequence's index, 0 none.
 */
fn halton(i: u32, b: u32) -> f32 {
  var f = 1.0;
  var r = 0.0;
  var n = i;
  while (n > 0u) {
    f /= f32(b);
    r += f * f32(n % b);
    n /= b;
  }
  return r;
}
fn fineIn(in: VOut) -> VOut {
  var o = in;
  let ux = dpdx(in.uv);
  let uy = dpdy(in.uv);
  let px = dpdx(in.p);
  let py = dpdy(in.p);
  let qx = dpdx(in.q);
  let qy = dpdy(in.q);
  if (S.pcd1.z > 0.5 && (DECK || in.ii == 0u)) {
    let i = u32(S.pcd1.z + 0.5);
    let j = vec2f(halton(i, 2u), halton(i, 3u)) - 0.5;
    o.uv += ux * j.x + uy * j.y;
    o.p += px * j.x + py * j.y;
    o.q += qx * j.x + qy * j.y;
  }
  return o;
}
/** Where the four samples of the head-up displays' picture lie in its pixel (a rotated grid): drawn over the finished image, no history to
 *  put its strokes together. */
const FOUR = array<vec2f, 4>(vec2f(-0.125, -0.375), vec2f(0.375, -0.125), vec2f(0.125, 0.375), vec2f(-0.375, 0.125));
/**
 * The F-35's panoramic display's light (docs/PLAN-PCD-AAA.md, Q2): its picture (the canvas, sRGB: linear here) as an
 * LCD panel gives it — up close each pixel three stripes, red, green, blue, in a black matrix (faded out as they
 * shrink under ~3 screen pixels: no moiré); off its axis less contrast and the blacks' faint bluish glow (IPS); a glow
 * about the bright symbols (the picture 8–16× coarser: the light scattered in the glass); the touch under the finger;
 * the brightness (the DAY / NIGHT / NVG knob, or the light's). The cinematic style: a wider glow, a ring at the touch,
 * a new page swept in from its top.
 */
fn pcdLight(uv: vec2f, dx: vec2f, dy: vec2f, cosV: f32) -> vec3f {
  let dims = vec2f(textureDimensions(jetScreen));
  let cine = S.pcd0.w;
  // (the canvas's pixels one screen pixel spans)
  let fp = max(max(length(dx * dims), length(dy * dims)), 1e-4);
  var c = textureSampleGrad(jetScreen, mapSamp, uv, dx, dy).rgb;
  let see = 1.0 - smoothstep(0.1, 0.35, fp);
  if (see > 0.0) {
    let px = uv * dims;
    let texel = textureLoad(jetScreen, vec2i(clamp(px, vec2f(0.0), dims - 1.0)), 0).rgb;
    let f = fract(px);
    let s3 = f.x * 3.0;
    let k = floor(s3);
    let fs = fract(s3);
    let ex = max(0.1, fp * 3.0);
    let ey = max(0.06, fp);
    let ax = smoothstep(0.0, ex, fs) * smoothstep(1.0, 1.0 - ex, fs);
    let ay = smoothstep(0.0, ey, f.y) * smoothstep(1.0, 1.0 - ey, f.y);
    let sel = vec3f(select(0.0, 1.0, k < 0.5), select(0.0, 1.0, k > 0.5 && k < 1.5), select(0.0, 1.0, k > 1.5));
    c = mix(c, texel * sel * (3.0 * ax * ay / ((1.0 - ex) * (1.0 - ey))), see);
  }
  let halo = textureSampleLevel(jetScreen, mapSamp, uv, max(log2(fp), 0.0) + mix(3.0, 4.0, cine)).rgb;
  c += halo * mix(0.06, 0.2, cine);
  // (the panel seen askew: dimmer, its blacks glowing)
  c = c * mix(0.7, 1.0, smoothstep(0.15, 0.85, cosV)) + vec3f(0.35, 0.45, 0.8) * (0.012 * (1.0 - cosV) * (1.0 - cosV));
  // the touch: a soft light under the finger (a ring spreading, cinematic)
  let T = S.pcd0;
  if (T.z >= 0.0 && T.z < 0.6) {
    let d = length((uv - T.xy) * dims) / dims.y;
    let soft = exp(-d * d / 0.0012) * clamp(1.0 - T.z / 0.3, 0.0, 1.0);
    let r = 0.015 + T.z * 0.3;
    let ring = exp(-((d - r) / 0.006) * ((d - r) / 0.006)) * clamp(1.0 - T.z / 0.6, 0.0, 1.0);
    c += vec3f(0.35, 0.75, 0.9) * mix(0.25 * soft, 0.6 * ring + 0.2 * soft, cine);
  }
  // a new page swept in from its top (cinematic): below the sweep the old black, the sweep's line bright
  let P = S.pcd2;
  if (cine > 0.5 && S.pcd1.y >= 0.0 && S.pcd1.y < 0.3 && all(uv >= P.xy) && all(uv <= P.zw)) {
    let y = (uv.y - P.y) / max(P.w - P.y, 1e-4);
    let at = S.pcd1.y / 0.3;
    c = c * select(1.0, 0.08, y > at) + vec3f(0.35, 0.85, 1.0) * (0.9 * exp(-((y - at) / 0.012) * ((y - at) / 0.012)));
  }
  return c * S.pcd1.x;
}

// The real traffic's liveries (src/traffic/livery.ts — Sam, 24 Nov 2026): an airline's colours laid on its airliner's own places
// (ship.ts TRAFFIC_PAINT_GEO, S.tpaint by mesh: its belly's, windows' and crown's heights, its fin, its nacelles) over its white
// map — its windows, doors and panel lines kept by the map's own light against its white (`detail`): its fin; a cheatline under its
// windows; its lower fuselage under them; its upper fuselage over them; all of it; its nacelles. Colours only — no name, no mark.
// The livery's record (traffic/livery.ts liveryRecord): model[0] = (gear, pattern, engine r, g), [1] = (fin rgb, engine b),
// [2] = (cheatline rgb), [3] = (fuselage rgb); pattern 0: none — the map as it is. `fw` the position's footprint (the edges'
// antialiasing).
fn trafficPaint(base: vec3f, q: vec3f, R: mat4x4f, geo: u32, engine: bool, fw: f32) -> vec3f {
  let pattern = u32(R[0].y + 0.5);
  if (pattern == 0u) { return base; }
  let G0 = S.tpaint[geo * 3u];
  let G1 = S.tpaint[geo * 3u + 1u];
  let G2 = S.tpaint[geo * 3u + 2u];
  let eng = vec3f(R[0].z, R[0].w, R[1].w);
  let lum = dot(base, vec3f(0.2126, 0.7152, 0.0722));
  let detail = clamp(lum / 0.72, 0.0, 1.0);
  let aq = abs(q.x);
  // (its nacelles: by their box — the plain meshes' —, or the A320's engines' own material)
  let inNacelle = aq > G1.y && aq < G1.z && q.y > G1.w && q.y < G2.x && q.z > G2.y && q.z < G2.z;
  if (engine || inNacelle) { return eng * mix(0.85, 1.0, detail); }
  // (its fin: over the crown, aft of its root, its thickness)
  let e = max(fw, 0.01);
  if (aq < G2.w && q.z < G0.w) {
    let fin = smoothstep(G0.z, G0.z + 0.08 + e, q.y);
    if (fin > 0.0) { return mix(base, R[1].xyz * mix(0.9, 1.0, detail), fin); }
  }
  // (out of the fuselage — the wings, the tailplane —: the map's)
  if (aq > G1.x) { return base; }
  let w = G0.y;
  let y = q.y;
  // (a band [a, b] of the fuselage's height, its edges antialiased)
  var paint = 0.0;
  var col = R[3].xyz;
  var stripe = 0.0;
  switch pattern {
    case 2u: { stripe = smoothstep(w - 0.66 - e, w - 0.66 + e, y) * (1.0 - smoothstep(w - 0.4 - e, w - 0.4 + e, y)); }
    case 3u: {
      paint = 1.0 - smoothstep(w - 0.52 - e, w - 0.52 + e, y);
      stripe = smoothstep(w - 0.52 - e, w - 0.52 + e, y) * (1.0 - smoothstep(w - 0.4 - e, w - 0.4 + e, y));
    }
    case 4u: {
      paint = smoothstep(w + 0.36 - e, w + 0.36 + e, y);
      stripe = smoothstep(w + 0.26 - e, w + 0.26 + e, y) * (1.0 - paint);
    }
    case 5u: { paint = smoothstep(G0.x + 0.3 - e, G0.x + 0.3 + e, y); }
    default: {}
  }
  // (the belly's own grey under a crown or a cheatline: none — the map's white)
  var c = mix(base, col * detail, paint);
  c = mix(c, R[2].xyz * detail, stripe);
  return c;
}

/** A GIS picture's coordinate along one axis by its addressing (0 repeated — the sampler's —, 1 clamped inside its edge texels,
 *  2 mirrored). */
fn gisWrap(x: f32, mode: u32) -> f32 {
  if (mode == 1u) { return clamp(x, 0.001, 0.999); }
  if (mode == 2u) {
    let t = x - 2.0 * floor(x * 0.5);
    return select(t, 2.0 - t, t > 1.0);
  }
  return x;
}

/** A GIS picture's texel (sRGB → linear, its alpha as is) by its material `part`: 200 + its layer + 64 × its addressing (the 512²
 *  array, binding 44), or 800 + its layer + 128 × its addressing (the GPU-compressed 1024² array, binding 46 — a drone scan's KTX2,
 *  PLAN-DRONE-AAA D4); the UV's derivatives given (read where the control flow is not uniform). */
fn gisTexel(part: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  if (part >= 800u) {
    let k = part - 800u;
    let w = k / 128u;
    let guv = vec2f(gisWrap(uv.x, w / 3u), gisWrap(uv.y, w % 3u));
    return textureSampleGrad(gisKtx, mapSamp, guv, i32(k % 128u), dx, dy);
  }
  let k = part - 200u;
  let w = k / 64u;
  let guv = vec2f(gisWrap(uv.x, w / 3u), gisWrap(uv.y, w % 3u));
  return textureSampleGrad(gisAlbedo, mapSamp, guv, i32(k % 64u), dx, dy);
}
/** a GIS object's picture material: the 512² array's or the compressed one's */
fn gisPicMat(part: u32) -> bool { return (part >= 200u && part < 776u) || (part >= 800u && part < 1952u); }

// (PLAN-GIS-VIEWER-AAA G4-3D, transparency) A GIS object's alpha word, in its vertices' ambient occlusion float (model-mesh.ts
// alphaWord — 1 or less: opaque, the AO itself then): 2 + c, masked (glTF MASK: kept where its picture's alpha ≥ c, the cut-off over
// the base colour's alpha); 4 + a, faded (glTF BLEND, COLLADA transparency: its picture's alpha × a, kept by an ordered dither moving
// each frame — S.air.y — that the scene's history averages: no sorting, its depth, shadow and motion as the opaque's)
fn gisDither(px: vec2f) -> f32 {
  // (interleaved gradient noise — Jimenez 2014 —, shifted along the frames)
  let q = floor(px) + 5.588238 * S.air.y;
  return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715))));
}
/** whether a GIS object's pixel stays: its alpha word, its alpha (its picture's, 1 without), the pixel. (A mask's alpha as glTF
 *  compares it, unraised with the mip level: raised — ×(1 + lod/4), the foliage's trick —, Khronos's AlphaBlendModeTest bars stood
 *  over their marks, e2e gis-alpha 5 Dec 2026.) */
fn gisKeep(word: f32, a: f32, px: vec2f) -> bool {
  if (word < 1.5) { return true; }
  if (word < 3.5) { return a >= word - 2.0; }
  return a * (word - 4.0) > gisDither(px);
}
/** whether a GIS object's pixel is cut (the depth, shadow and motion passes' cut variants): its material, alpha word, UV, pixel */
fn gisCut(mat: f32, word: f32, uv: vec2f, px: vec2f) -> bool {
  let dx = dpdx(uv);
  let dy = dpdy(uv);
  if (word < 1.5) { return false; }
  let part = u32(mat + 0.5);
  var a = 1.0;
  if (gisPicMat(part)) { a = gisTexel(part, uv, dx, dy).a; }
  return !gisKeep(word, a, px);
}

/** The Shuttle's flight deck's floods (ship frame [m]), w their strength: under the glareshield — left, middle left, middle right, right —, over
 *  the seats, over the centre console from either side, on the side walls, at the aft station. */
const DECK_LAMPS = array<vec4f, 13>(
  vec4f(0.99, 4.80, 12.36, 0.07), vec4f(0.23, 4.92, 12.41, 0.07), vec4f(-0.33, 4.92, 12.41, 0.07), vec4f(-1.07, 4.80, 12.36, 0.07),
  vec4f(0.50, 5.63, 11.70, 0.24), vec4f(-0.50, 5.63, 11.70, 0.24), vec4f(0.40, 5.61, 11.80, 0.24), vec4f(-0.40, 5.61, 11.80, 0.24),
  vec4f(1.02, 5.27, 11.94, 0.12), vec4f(-1.02, 5.27, 11.94, 0.12),
  vec4f(0.0, 5.76, 10.80, 0.26), vec4f(1.10, 5.31, 10.86, 0.12), vec4f(-1.10, 5.31, 10.86, 0.12));
/** What they give a surface at q (ship frame), its normal qn: each by its distance and its angle — a lens 20 cm long: no hot spot under it —,
 *  the console's warmer; and what the cabin's walls give back of them all. */
fn deckLamps(q: vec3f, qn: vec3f) -> vec3f {
  var e = vec3f(0.0);
  var all = 0.0;
  for (var i = 0u; i < 13u; i++) {
    let k = S.deckL[i >> 2u][i & 3u];
    let P = DECK_LAMPS[i];
    all += k * P.w;
    let l = P.xyz - q;
    let d2 = dot(l, l);
    let u = inverseSqrt(d2);
    let nl = max((dot(qn, l) * u + 0.25) / 1.25, 0.0);
    // (they look down: hardly any of it on what is above them)
    let down = 0.1 + 1.15 * max(l.y * u, 0.0);
    e += select(vec3f(1.0), vec3f(1.12, 0.92, 0.66), i == 6u || i == 7u) * (k * P.w * nl * down / (d2 + 0.09));
  }
  return e + vec3f(0.17 * all);
}
/** The light through its engraved legends where q is: the overhead (left, right, its middle), the aft station (middle, right), the front, the
 *  consoles. */
fn deckLegend(q: vec3f) -> f32 {
  var z = select(1u, 0u, q.x > 0.0);
  if (q.y > 5.3) { z = select(select(3u, 2u, q.x > 0.0), 4u, abs(q.x) < 0.16); }
  else if (q.z < 11.25) { z = select(7u, 8u, q.x < -0.6); }
  else if (q.z > 12.2 && q.y > 4.45) { z = select(6u, 5u, q.x > -0.2); }
  return S.deckL[4u + (z >> 2u)][z & 3u];
}
/** The A320's flight deck's materials (120–126, 130–134; 127–129 its glass): one text for the hulls' pipeline and for the deck's own (DECK). */
struct DeckMat { albedo: vec3f, metal: f32, rough: f32, coat: f32, emit: vec3f };
fn deckMat(part: u32, uv: vec2f, duvx: vec2f, duvy: vec2f, cosV: f32, q: vec3f) -> DeckMat {
  var m = DeckMat(vec3f(0.0), 0.0, 0.5, 0.0, vec3f(0.0));
  switch part {
    // the A320's flight deck (docs/PLAN-A320.md, A5 — scripts/build-a320-cockpit.py): FlightGear's maps, the A320's
    // array's layers 4–7 (3: the traffic's white livery) (the panels, the other panels, the glareshield, the atlas — their UVs in them) — matte
    // painted panels, the glareshield's fabric, the knobs' satin plastic, the seats' leather; the push-buttons' lights,
    // the INOP placards and the FCU's and radios' displays glowing; no grime inside
    case 120u, 121u, 122u, 123u, 124u, 125u, 131u, 132u, 133u: {
      // (the Shuttle's lamps, drawn while lit: a plain colour's, rgb in the UV as 130's; a sheet's, its plate lit through)
      if ((DECK_SHUTTLE || DECK_HELI) && part == 124u) {
        let g = floor(uv.x / 256.0 + 1e-3);
        m.albedo = vec3f(0.05);
        m.rough = 0.35;
        m.emit = pow(clamp(vec3f((uv.x - 256.0 * g) / 255.0, g / 255.0, uv.y), vec3f(0.0), vec3f(1.0)), vec3f(2.2)) * 0.9;
        break;
      }
      if (DECK_HELI) {
        let c = textureSampleGrad(a320Albedo, mapSamp, uv, 0, duvx, duvy).rgb;
        let lum = dot(c, vec3f(0.2126, 0.7152, 0.0722));
        if (part == 125u) {
          // (a lamp's face: its letters lit, its glass dark)
          m.albedo = c * 0.3;
          m.rough = 0.3;
          m.emit = c * smoothstep(0.02, 0.2, max(c.r, max(c.g, c.b))) * 1.3;
          break;
        }
        m.albedo = c * 1.15;
        m.rough = 0.58;
        // (the engraved legends lit through by night, the panels' paint dark)
        let sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
        m.emit = mix(vec3f(0.9, 0.96, 1.0), vec3f(1.4, 0.16, 0.05), S.cab.y) * smoothstep(0.22, 0.6, lum) * (1.0 - smoothstep(0.1, 0.35, sat)) * S.cab.x * deckNight() * 0.6;
        break;
      }
      if (DECK_SHUTTLE) {
        let sheet = select(0, 1, part == 121u || part == 131u);
        let c = textureSampleGrad(a320Albedo, mapSamp, uv, sheet, duvx, duvy).rgb;
        if (part == 125u || part == 131u) {
          m.albedo = c * 0.3;
          m.rough = 0.35;
          m.emit = c * 0.8;
          break;
        }
        m.albedo = c * 0.62;
        m.rough = 0.6;
        // (its integral lighting: light through the engraved legends, the panels' paint dark)
        let lum = dot(c, vec3f(0.2126, 0.7152, 0.0722));
        m.emit = mix(vec3f(1.0, 0.93, 0.8), vec3f(1.4, 0.16, 0.05), S.cab.y) * smoothstep(0.5, 0.8, lum) * S.cab.x * deckLegend(q) * deckNight() * 0.85;
        break;
      }
      let L = select(7, 4 + i32(part) - 120, part <= 122u);
      let a = textureSampleGrad(a320Albedo, mapSamp, uv, L, duvx, duvy);
      if (a.a < 0.5) { discard; }
      m.albedo = a.rgb;
      // (FlightGear's fd_glare: the integral lighting's overlay — the legends, the knobs' marks, the lit strips —:
      // glowing by night at the CABIN knob's level, left out by day; display-referred, as the cabin's lamps)
      if (part == 122u) {
        let lit = S.cab.x * deckNight();
        if (lit < 0.03) { discard; }
        m.emit = mix(a.rgb, vec3f(1.4, 0.16, 0.05) * dot(a.rgb, vec3f(0.33)), S.cab.y) * lit * 0.6;
        m.albedo = vec3f(0.02);
      }
      let lum = dot(m.albedo, vec3f(0.2126, 0.7152, 0.0722));
      m.metal = 0.0;
      m.coat = 0.0;
      switch part {
        // (FlightGear's panels' paint drawn darker than Airbus's grey-blue — its lightmaps lit it —: a half brighter)
        case 120u, 121u: { m.rough = 0.62; m.albedo *= 1.5; }
        case 122u: { m.rough = 0.9; }
        case 123u: { m.rough = 0.42; m.coat = 0.15; }
        case 124u: { m.rough = 0.35; m.emit = m.albedo * smoothstep(0.25, 0.7, lum) * 2.0; }
        case 125u: { m.rough = 0.5; m.coat = 0.12; }
        case 131u: { m.rough = 0.4; m.emit = m.albedo * 0.6; }
        case 132u: { m.rough = 0.3; m.emit = m.albedo * smoothstep(0.15, 0.6, lum) * 1.5; }
        default: { m.rough = 0.6; }
      }
    }
    // (a display's screen: its picture — the displays' atlas, src/a320/du — as an LCD gives it, behind a dark glass)
    case 126u: {
      m.albedo = vec3f(0.006, 0.007, 0.008);
      m.metal = 0.0;
      m.rough = 0.08;
      m.coat = 0.6;
      // (the Shuttle's dimmer: its tapes, its ball are plain white fields, burnt out at the A320's level)
      m.emit = pcdLight(uv, duvx, duvy, cosV) * select(1.1, 0.55, DECK_SHUTTLE);
    }
    case 130u: {
      let rg = uv.x;
      let g = floor(rg / 256.0 + 1e-3);
      m.albedo = pow(clamp(vec3f((rg - 256.0 * g) / 255.0, g / 255.0, uv.y), vec3f(0.0), vec3f(1.0)), vec3f(2.2));
      m.metal = 0.0;
      m.rough = 0.55;
      m.coat = 0.0;
      // (the Shuttle's: colours read off photographs lit by its lamps: brought down to paint, their yellow with them)
      if (DECK_SHUTTLE) {
        let y = dot(m.albedo, vec3f(0.2126, 0.7152, 0.0722));
        let sat = max(m.albedo.r, max(m.albedo.g, m.albedo.b)) - min(m.albedo.r, min(m.albedo.g, m.albedo.b));
        m.albedo = mix(vec3f(y), m.albedo, mix(0.45, 1.0, smoothstep(0.2, 0.5, sat))) * 0.6;
      }
    }
    // (the deck's texts — the FCU's windows, the radios, the clock: src/a320/du/texts.ts —, their segments lit, cut out
    // of their quad where unlit)
    case 134u: {
      let tx = textureSampleGrad(jetScreen, mapSamp, uv, duvx, duvy);
      if (tx.a < 0.08) { discard; }
      m.albedo = vec3f(0.01);
      m.metal = 0.0;
      m.rough = 0.3;
      m.coat = 0.0;
      m.emit = tx.rgb / max(tx.a, 0.08) * tx.a * 1.4;
    }
    default: {}
  }
  return m;
}

/** The relief a normal map's texel no longer holds — its mips' means, shorter than 1 the more their normals differ (kept so in the
 *  KTX2s) —, as the roughness it is from afar: added to α² (Toksvig 2005). Under 0.6 % short: the compression's own noise. */
var<private> MAP_SPREAD: f32 = 0.0;
fn mapSpread(tn: vec3f) -> f32 { return 2.0 * clamp(1.0 - length(tn) - 0.006, 0.0, 0.1); }
/** A craft's material, and its normal where a map bends it. */
struct HullMat { albedo: vec3f, metal: f32, rough: f32, coat: f32, emit: vec3f, n: vec3f };
/** The F-35's materials (30, 31, 33, 35–37; 32 and 34 its glass): one text for the hulls' pipeline and for its own (HULL_JET). ng: the
 *  geometric normal, n: the one so far. */
fn jetMat(part: u32, uv: vec2f, duvx: vec2f, duvy: vec2f, dpx: vec3f, dpy: vec3f, ng: vec3f, n: vec3f, cosV: f32, grime: f32) -> HullMat {
  var m = HullMat(vec3f(0.0), 0.0, 0.5, 0.0, vec3f(0.0), n);
  switch part {
    // the F-35: its painted maps (the airframe's layer, the atlas's), normals by the same cotangent frame
    // as the Lander's, glTF's metal-roughness; no varnish (its coating is matte); the lights glow
    case 30u, 31u, 33u: {
      let layer = select(1, 0, part == 30u);
      m.albedo = textureSampleGrad(jetAlbedo, mapSamp, uv, layer, duvx, duvy).rgb;
      var tn = textureSampleGrad(jetNormal, mapSamp, uv, layer, duvx, duvy).xyz * 2.0 - 1.0;
      MAP_SPREAD = mapSpread(tn);
      tn.y = -tn.y;
      let d2 = cross(dpy, ng);
      let d1 = cross(ng, dpx);
      let T = d2 * duvx.x + d1 * duvy.x;
      let B = d2 * duvx.y + d1 * duvy.y;
      let im = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-30));
      m.n = normalize(T * im * tn.x + B * im * tn.y + ng * max(tn.z, 0.05));
      let mr = textureSampleGrad(jetMr, mapSamp, uv, layer, duvx, duvy);
      m.rough = max(mr.g, 0.12);
      m.metal = mr.b;
      m.coat = 0.0;
      if (part == 33u) { m.emit = m.albedo * 1.5; }
    }
    // the F-35's panoramic display: its picture's light through an LCD panel under an anti-reflective glass (an
    // avionics display's: F0 0.6 %, 0.4 % diffuse — the cockpit's black kept, the sky seen in it only grazing; the sun
    // on it still washes it out)
    case 36u: {
      m.albedo = vec3f(0.004);
      m.metal = 0.0;
      m.rough = 0.06;
      m.coat = 0.0;
      m.emit = pcdLight(uv, duvx, duvy, cosV) * 1.3;
    }
    // its cockpit's dark hardware (the stick, the throttle: generated)
    case 37u: { m.albedo = vec3f(0.035, 0.036, 0.04); m.metal = 0.1; m.rough = 0.55; m.coat = 0.0; }
    // (the F-35B's lift fan, its well: generated — a plain dark metal)
    case 35u: { m.albedo = vec3f(0.07, 0.07, 0.075); m.metal = 0.85; m.rough = 0.42 + 0.1 * grime; m.coat = 0.0; }
    default: {}
  }
  return m;
}
/** The A320's outside materials (100–105, 110, 112–114): the same, for its own pipeline (HULL_A320). coat: the hulls' varnish. */
fn a320Mat(part: u32, uv: vec2f, duvx: vec2f, duvy: vec2f, dpx: vec3f, dpy: vec3f, ng: vec3f, n: vec3f, q: vec3f, kind: u32, flags: vec4f, coat: f32, grime: f32, fw: f32) -> HullMat {
  var m = HullMat(vec3f(0.0), 0.0, 0.5, coat, vec3f(0.0), n);
  switch part {
    // the A320 (docs/PLAN-A320.md, A1–A2): FlightGear's maps — the livery's paint (glossy on the fuselage, the fin,
    // the doors; matte on the wing and the tailplane), the static elements, the engines (painted, their bare lips
    // chromed, their pylons matte), the gear (painted, its sliding tubes chromed), the placards (decals: their alpha
    // cuts them out), a plain colour (its rgb in the UV); normals from FlightGear's maps by the same cotangent frame
    case 100u, 101u, 102u, 103u, 104u, 105u, 112u, 113u, 114u: {
      let c = a320Map(part, uv);
      let L = i32(c.x + 0.5);
      // (a traffic airliner — its livery's record after its rig's parts, ship.ts A320_LIVERY_REC —: the white livery (layer 3, once in:
      // the record's model[2].w) under its airline's colours; the flown one's, another player's: its own livery)
      var liv = mat4x4f();
      if (kind == 21u && flags.w > 0.5) { liv = inst[u32(flags.w + 0.5) + A320_LIVERY_REC].model; }
      let painted = u32(liv[0].y + 0.5) > 0u;
      let a = textureSampleGrad(a320Albedo, mapSamp, c.yz, select(L, 3, painted && L == 0 && liv[2].w > 0.5), duvx * c.w, duvy * c.w);
      if (part == 105u && a.a < 0.5) { discard; }
      m.albedo = a.rgb;
      if (painted && (part == 100u || part == 103u)) { m.albedo = trafficPaint(m.albedo, q, liv, 2u, part == 103u, fw); }
      var tn = textureSampleGrad(a320Normal, mapSamp, c.yz, L, duvx * c.w, duvy * c.w).xyz * 2.0 - 1.0;
      MAP_SPREAD = mapSpread(tn);
      tn.y = -tn.y;
      let d2 = cross(dpy, ng);
      let d1 = cross(ng, dpx);
      let T = d2 * duvx.x + d1 * duvy.x;
      let B = d2 * duvx.y + d1 * duvy.y;
      let im = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-30));
      m.n = normalize(T * im * tn.x + B * im * tn.y + ng * max(tn.z, 0.05));
      let lum = dot(m.albedo, vec3f(0.2126, 0.7152, 0.0722));
      switch part {
        case 100u: { m.metal = 0.0; m.rough = 0.24 + 0.1 * grime; m.coat = 0.6 * coat; }
        case 101u: { m.metal = 0.25; m.rough = 0.42 + 0.12 * grime; m.coat = 0.0; }
        case 102u: { m.metal = 0.3 * smoothstep(0.2, 0.6, lum); m.rough = 0.5 + 0.15 * grime; m.coat = 0.0; }
        case 103u: { m.metal = 0.0; m.rough = 0.28 + 0.08 * grime; m.coat = 0.5 * coat; }
        case 104u, 113u: { m.metal = 1.0; m.albedo = mix(ALUMINIUM, m.albedo, 0.4) * (0.9 + 0.2 * lum); m.rough = 0.14 + 0.1 * grime; m.coat = 0.0; }
        case 114u: { m.metal = 0.1; m.rough = 0.5 + 0.1 * grime; m.coat = 0.0; }
        case 112u: { m.metal = 0.15; m.rough = 0.42 + 0.15 * grime; m.coat = 0.2 * coat; }
        default: { m.metal = 0.0; m.rough = 0.4; m.coat = 0.2 * coat; }
      }
    }
    case 110u: {
      let rg = uv.x;
      let g = floor(rg / 256.0 + 1e-3);
      m.albedo = pow(clamp(vec3f((rg - 256.0 * g) / 255.0, g / 255.0, uv.y), vec3f(0.0), vec3f(1.0)), vec3f(2.2)) * 0.6;
      m.metal = 0.6;
      m.rough = 0.4 + 0.1 * grime;
      m.coat = 0.0;
    }
    default: {}
  }
  return m;
}

/** A launch pad's materials (scripts/launch/kit.ts MAT: 170 concrete, 171 painted steel, 172 grating, 173 brick, 174 bare metal,
 *  175 profiled sheet, 176 lamps, 177 beacons, 178 smooth paint, 179 the launcher's burnt deck, 180 gravel), their colour packed in
 *  the UV as 90's. q: the point on the part's own axes (y up) [m], qn its normal there; fw the pixel's footprint [m] — every pattern
 *  fades to its mean before it is finer than that. */
fn padMat(part: u32, uv: vec2f, q: vec3f, qn: vec3f, n: vec3f, model: mat4x4f, grime: f32, fw: f32) -> HullMat {
  let g = floor(uv.x / 256.0 + 1e-3);
  let c = pow(clamp(vec3f((uv.x - 256.0 * g) / 255.0, g / 255.0, uv.y), vec3f(0.0), vec3f(1.0)), vec3f(2.2));
  var m = HullMat(c, 0.0, 0.7, 0.0, vec3f(0.0), n);
  let flat_ = smoothstep(0.6, 0.85, qn.y);
  // the coordinates on the face: along it, and up it (a wall) or across it (a floor)
  let wallX = select(q.x, q.z, abs(qn.x) > abs(qn.z));
  let f = select(vec2f(wallX, q.y), q.xz, abs(qn.y) > 0.6);
  let near = 1.0 - smoothstep(0.02, 0.3, fw);
  let mid = 1.0 - smoothstep(0.2, 2.0, fw);
  // broad stains, and the rain's streaks down the walls
  let broad = vnoise(q * vec3f(0.11, 0.11, 0.11) + 3.0);
  let streak = mix(0.5, vnoise(vec3f(q.x * 1.9, q.y * 0.13, q.z * 1.9)), mid);
  switch part {
    case 170u: {
      // (slabs 20 ft square, their joints sealed dark; the steam's and the tyres' stains; the walls' formwork every 8 ft)
      let s = select(vec2f(2.44, 2.44), vec2f(6.1, 6.1), abs(qn.y) > 0.6);
      let k = abs(fract(f / s + 0.5) - 0.5) * s;
      let w = 0.02 + 0.6 * fw;
      let joint = (1.0 - smoothstep(w, w + 0.5 * fw + 0.01, min(k.x, k.y))) * min(1.0, 0.03 / w);
      let slab = hash3(vec3i(vec3f(floor(f / s + 0.5), 7.0)));
      m.albedo = c * (0.82 + 0.1 * slab * mid + 0.3 * broad * (0.6 + 0.4 * grime));
      m.albedo *= mix(1.0, 0.72 + 0.4 * streak, 1.0 - flat_);
      m.albedo = mix(m.albedo, m.albedo * vec3f(0.78, 0.7, 0.6), smoothstep(0.55, 0.8, broad) * 0.7);
      m.albedo *= 1.0 - 0.6 * joint;
      m.rough = 0.9;
      m.n = normalize(n + (model * vec4f((vec3f(vnoise(q * 9.0), vnoise(q * 9.0 + 17.0), vnoise(q * 9.0 + 41.0)) - 0.5) * 0.16 * near, 0.0)).xyz);
    }
    case 171u, 175u, 178u: {
      // (paint by the ocean: chalked, rust at its worn places and running down from them)
      // (specks of a few centimetres gathered where the paint is worn, and thin runs under them; from afar, their mean tint)
      let worn = smoothstep(0.52, 0.78, vnoise(q * 0.55 + 11.0));
      let speck = smoothstep(0.6, 0.78, vnoise(q * 5.3) * 0.55 + vnoise(q * 17.0) * 0.45);
      let run = smoothstep(0.62, 0.86, vnoise(vec3f(q.x * 7.0, q.y * 0.55, q.z * 7.0))) * step(abs(qn.y), 0.6);
      let amount = select(select(1.0, 0.45, part == 175u), 0.12, part == 178u);
      let fine = 1.0 - smoothstep(0.05, 0.3, fw);
      let rust = amount * mix(0.1 * worn, worn * max(speck * 0.8, run * 0.5) + 0.12 * speck, fine);
      m.albedo = c * (0.84 + 0.2 * grime) * (0.9 + 0.2 * broad);
      m.albedo = mix(m.albedo, vec3f(0.17, 0.066, 0.028) * (0.6 + 0.8 * grime), clamp(rust, 0.0, 0.8));
      m.rough = mix(select(0.55, 0.34, part == 178u), 0.88, clamp(rust, 0.0, 1.0)) + 0.1 * grime;
      if (part == 175u && abs(qn.y) < 0.6) {
        // (ribs every 30 cm, their flanks catching the light)
        let t = fract(wallX / 0.3);
        let on = 1.0 - smoothstep(0.03, 0.14, fw);
        let slope = (smoothstep(0.1, 0.2, t) - smoothstep(0.3, 0.4, t) - smoothstep(0.6, 0.7, t) + smoothstep(0.8, 0.9, t)) * 0.5;
        let along = normalize(cross(vec3f(0.0, 1.0, 0.0), qn));
        m.n = normalize(n + (model * vec4f(along * slope * on, 0.0)).xyz);
        m.albedo *= 1.0 - 0.18 * on * smoothstep(0.4, 0.5, t) * (1.0 - smoothstep(0.5, 0.6, t));
      }
    }
    case 172u: {
      // (bearing bars 30 mm apart, cross rods every 100: what shows between them is the dark under)
      let on = 1.0 - smoothstep(0.006, 0.03, fw);
      let k = abs(fract(q.xz / vec2f(0.03, 0.1)) - 0.5) * 2.0;
      let bar = max(smoothstep(0.55, 0.7, k.x), smoothstep(0.86, 0.93, k.y));
      m.albedo = c * mix(0.5, mix(0.12, 1.0, bar), on) * (0.75 + 0.4 * grime);
      m.albedo = mix(m.albedo, vec3f(0.13, 0.055, 0.025), 0.35 * smoothstep(0.5, 0.75, broad));
      m.metal = 0.3;
      m.rough = 0.7;
    }
    case 173u: {
      // (fire brick, 9 × 4.5 in, laid in half bond; soot where the flames ran, washed paler above)
      let s = vec2f(0.23, 0.115);
      let row = floor(f.y / s.y);
      let b = vec2f(f.x / s.x + 0.5 * (row - 2.0 * floor(row * 0.5)), f.y / s.y);
      let k = min(fract(b), 1.0 - fract(b)) * s;
      let on = 1.0 - smoothstep(0.03, 0.12, fw);
      let mortar = (1.0 - smoothstep(0.004, 0.012 + fw, min(k.x, k.y))) * on;
      let tone = mix(0.5, hash3(vec3i(vec3f(floor(b), 3.0))), on);
      m.albedo = c * (0.75 + 0.45 * tone) * (0.8 + 0.4 * broad);
      m.albedo = mix(m.albedo, c * 1.15, 0.6 * mortar);
      let soot = smoothstep(0.35, 0.75, broad * 0.6 + 0.5 * streak) * 0.7;
      m.albedo = mix(m.albedo, vec3f(0.05, 0.045, 0.04), soot);
      m.rough = 0.92;
    }
    case 174u: {
      m.albedo = c * (0.8 + 0.25 * grime);
      m.metal = 0.7;
      m.rough = 0.42 + 0.22 * grime;
      let r = smoothstep(0.62, 0.8, vnoise(q * 1.3 + 5.0)) * 0.5;
      m.albedo = mix(m.albedo, vec3f(0.2, 0.1, 0.05), r);
      m.metal *= 1.0 - r;
    }
    case 176u: {
      m.albedo = c * 0.5;
      m.rough = 0.25;
      m.emit = c * 2.6 * S.flood[0].x;
    }
    case 177u: {
      m.albedo = c * 0.35;
      m.rough = 0.2;
      m.emit = c * 2.4 * max(S.flood[0].x, 0.12);
    }
    case 179u: {
      // (the launcher's deck: plates 2.4 × 6 m welded, burnt and repainted, brown and blue-black)
      let s = vec2f(2.4, 6.0);
      let k = abs(fract(f / s) - 0.5) * s;
      let e = s * 0.5 - k;
      let w = 0.012 + 0.5 * fw;
      let seam = (1.0 - smoothstep(w, 2.0 * w, min(e.x, e.y))) * min(1.0, 0.02 / w);
      let plateTone = mix(0.5, hash3(vec3i(vec3f(floor(f / s), 5.0))), mid);
      m.albedo = c * (0.55 + 0.3 * plateTone + 0.35 * grime) * (1.0 - 0.4 * seam);
      m.albedo = mix(m.albedo, vec3f(0.16, 0.07, 0.035), smoothstep(0.45, 0.8, broad * 0.6 + grime * 0.4) * 0.75);
      m.metal = 0.35;
      m.rough = 0.62 + 0.2 * grime;
    }
    case 180u: {
      let st = vnoise(q * 14.0) * near + 0.5 * (1.0 - near);
      m.albedo = c * (0.62 + 0.5 * st) * (0.85 + 0.3 * broad);
      m.rough = 0.95;
      m.n = normalize(n + (model * vec4f((vec3f(vnoise(q * 14.0 + 9.0), 0.5, vnoise(q * 14.0 + 31.0)) - 0.5) * 0.9 * near, 0.0)).xyz);
    }
    default: {}
  }
  return m;
}
/** A launch pad's floodlights on a point (C) of normal n: the light it takes from the clusters round it [display-referred] — each a bank
 *  of searchlights at the vehicle, their beams wide, their fall with the distance softened: they are aimed so —, and what the lit
 *  hardstand and the haze give back. */
fn padFlood(p: vec3f, n: vec3f, ao: f32) -> vec3f {
  var e = 0.0;
  for (var i = 1u; i <= u32(S.flood[0].y); i++) {
    let L = S.flood[i].xyz - p;
    let d2 = dot(L, L);
    let l = L * inverseSqrt(max(d2, 1e-4));
    e += S.flood[i].w * (0.25 * max(dot(n, l) + 0.15, 0.0) + 0.75 * max(dot(n, l), 0.0)) * 3600.0 / (d2 + 900.0);
  }
  return vec3f(1.0, 0.94, 0.84) * (S.flood[0].x * (e * mix(0.45, 1.0, ao) + 0.09 * ao));
}

/** What the payload bay holds, 0 … 1, by the point and its normal in the orbiter's frame: all within its walls; on them and on its doors,
 *  shut, the faces that look at its middle. */
fn bayInside(q: vec3f, n: vec3f) -> f32 {
  let r = q.xy - vec2f(0.0, 3.7);
  let d = length(r);
  let within = 1.0 - smoothstep(2.0, 2.15, d);
  let looks = smoothstep(-0.1, 0.1, -dot(n.xy, r)) * (1.0 - smoothstep(3.3, 3.6, d));
  return max(within, looks) * smoothstep(-8.1, -7.9, q.z) * (1.0 - smoothstep(10.42, 10.5, q.z));
}

/** The payload bay's lamps and the station's on the orbiter (q: the point in its frame): the bay's stay between its walls. */
fn dockLamps(p: vec3f, n: vec3f, q: vec3f, ao: f32) -> vec3f {
  var e = 0.0;
  let R2 = S.flood[0].w * S.flood[0].w;
  let inside = (1.0 - smoothstep(2.5, 2.9, abs(q.x))) * smoothstep(0.7, 1.1, q.y) * smoothstep(-9.5, -8.8, q.z) * (1.0 - smoothstep(10.4, 10.9, q.z));
  for (var i = 1u; i <= u32(S.flood[0].y); i++) {
    let L = S.flood[i].xyz - p;
    let d2 = dot(L, L);
    let l = L * inverseSqrt(max(d2, 1e-4));
    let k = select(1.0, inside, i <= u32(S.flood[0].z));
    e += k * S.flood[i].w * (0.3 * max(dot(n, l) + 0.3, 0.0) + 0.7 * max(dot(n, l), 0.0)) * R2 / (d2 + R2);
  }
  return vec3f(1.0, 0.95, 0.86) * (S.flood[0].x * e * mix(0.3, 1.0, ao));
}

/**
 * The Space Shuttle's skin on its way down [K] (PLAN-NAVETTE N13), from the stagnation point's temperature `Tw`: the nose cap and the wing's
 * leading edges, carbon, the hottest; the black tiles of the belly at the radiative balance of a flow that slows along it (T ∝ q^¼, q ∝ s^−½),
 * a tile a little hotter than the next; what the flow does not meet, cold. `w`: how squarely the skin meets the flow.
 */
fn shuttleSkin(q: vec3f, w: f32, Tw: f32) -> f32 {
  let p = vec2f(abs(q.x), q.z);
  // (the leading edge from above: the glove, the wing — off assets/shuttle/orbiter.bin)
  let a = vec2f(2.7, 8.5);
  let b = vec2f(5.6, -0.8);
  let c = vec2f(11.7, -7.8);
  let ab = b - a;
  let bc = c - b;
  let d1 = length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.35, 1.0));
  let d2 = length(p - b - bc * clamp(dot(p - b, bc) / dot(bc, bc), 0.0, 1.0));
  let edge = (1.0 - smoothstep(0.28, 0.5, min(d1, d2))) * (1.0 - smoothstep(1.7, 2.3, q.y));
  let cap = 1.0 - smoothstep(1.25, 1.4, length(q - vec3f(0.0, 1.5, 18.9)));
  let s = max(18.9 - q.z, 0.0);
  // (its tiles: six inches square, laid askew)
  let t = floor(vec2f(q.x + q.z, q.x - q.z) / 0.2155);
  let own = 0.045 * (fract(sin(dot(t, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5);
  let belly = 0.8 * pow(3.0 / (3.0 + s), 0.125) * (1.0 + own);
  return Tw * mix(belly, 0.98, max(edge, cap)) * pow(clamp(w, 0.02, 1.0), 0.25);
}
/** Its light (display-referred): Wien's fall towards the red end, eased to what a picture holds — the carbon orange, the tiles a dull red. */
fn shuttleGlow(T: f32) -> vec3f {
  return blackbody(max(T, 800.0)) * (0.9 * exp(-12000.0 * (1.0 / max(T, 400.0) - 1.0 / 1800.0)));
}

/** The Space Shuttle's materials (140–147 — scripts/build-shuttle.py), for its own pipeline (HULL_SHUTTLE): its skin over two layers of
 *  its maps (its u over both), the atlas on the third (the tank, the boosters, the arm, the antenna). White tiles and quilted blankets,
 *  matte; black tiles, glazed: a duller gloss. q: the point, ship frame. */
fn shuttleMat(part_: u32, uv: vec2f, duvx: vec2f, duvy: vec2f, dpx: vec3f, dpy: vec3f, ng: vec3f, n: vec3f, q: vec3f, coat: f32, grime: f32, fw: f32) -> HullMat {
  var m = HullMat(vec3f(0.6), 0.0, 0.5, 0.0, vec3f(0.0), n);
  // (the tank's and the boosters', drawn apart from the orbiter's rig: 22 more — ship.ts loadStack)
  let part = select(part_, part_ - 22u, part_ >= 162u);
  switch part {
    case 140u, 141u, 142u, 143u, 145u, 148u, 149u: {
      let atlas = part >= 145u;
      let u2 = clamp(uv.x, 0.0, 0.99999) * 2.0;
      let L = select(i32(u2), 2, atlas);
      let at = select(vec2f(clamp(fract(u2), 0.00013, 0.99987), uv.y), uv, atlas);
      let k = select(vec2f(2.0, 1.0), vec2f(1.0), atlas);
      m.albedo = textureSampleGrad(a320Albedo, mapSamp, at, L, duvx * k, duvy * k).rgb;
      var tn = textureSampleGrad(a320Normal, mapSamp, at, L, duvx * k, duvy * k).xyz * 2.0 - 1.0;
      MAP_SPREAD = mapSpread(tn);
      tn.y = -tn.y;
      let d2 = cross(dpy, ng);
      let d1 = cross(ng, dpx);
      let T = d2 * duvx.x + d1 * duvy.x;
      let B = d2 * duvx.y + d1 * duvy.y;
      let im = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-30));
      m.n = normalize(T * im * tn.x + B * im * tn.y + ng * max(tn.z, 0.05));
      let lum = dot(m.albedo, vec3f(0.2126, 0.7152, 0.0722));
      switch part {
        case 142u: { m.metal = 0.35; m.rough = 0.42 + 0.15 * grime; }
        case 143u: { m.metal = 0.75; m.albedo *= 1.3; m.rough = 0.38 + 0.12 * grime; }
        case 145u: { m.rough = 0.62 + 0.1 * grime; }
        // (Hubble's blankets: silvered film, quilted, its creases)
        case 148u: {
          let near = 1.0 - smoothstep(0.03, 0.2, fw);
          let c = vec3f(vnoise(q * 5.0), vnoise(q * 5.0 + 17.0), vnoise(q * 5.0 + 41.0)) + 0.5 * vec3f(vnoise(q * 14.0), vnoise(q * 14.0 + 9.0), vnoise(q * 14.0 + 23.0)) - 0.75;
          let foil = smoothstep(0.12, 0.3, lum) * (1.0 - smoothstep(0.62, 0.8, lum));
          m.n = normalize(m.n + 0.22 * near * foil * c);
          m.metal = 0.7 * foil;
          m.albedo = mix(m.albedo, vec3f(lum) * vec3f(1.5, 1.52, 1.55), foil);
          m.rough = mix(0.5, 0.3, foil) + 0.1 * grime;
        }
        // (its arrays: blue-black cells in their silver grid on the side its aperture looks to, the map's copper behind)
        case 149u: {
          let cell = q.xz / vec2f(0.21, 0.42);
          let line = min(abs(fract(cell) - 0.5), vec2f(0.5));
          let w = fw / vec2f(0.21, 0.42);
          let grid = max(smoothstep(0.47 - w.x, 0.48 + w.x, line.x), smoothstep(0.48 - w.y, 0.49 + w.y, line.y)) * clamp(0.5 / max(w.x * 12.0, 1.0), 0.05, 1.0);
          let front = step(0.3, n.y);
          let cells = mix(vec3f(0.012, 0.017, 0.045) * (0.8 + 0.4 * vnoise(vec3f(floor(cell), 3.0))), vec3f(0.42, 0.43, 0.45), grid);
          m.albedo = mix(m.albedo * 0.7, cells, front);
          m.n = mix(m.n, n, front);
          m.rough = mix(0.5, 0.16, front);
        }
        // (the glazed black tiles — reaction-cured glass —, the white ones and the blankets duller)
        default: { m.rough = mix(0.4, 0.62, smoothstep(0.03, 0.25, lum)) + 0.1 * grime; }
      }
    }
    // (its plain paints; 92: the drag chute's ribbons)
    case 144u, 92u: {
      let g = floor(uv.x / 256.0 + 1e-3);
      m.albedo = pow(clamp(vec3f((uv.x - 256.0 * g) / 255.0, g / 255.0, uv.y), vec3f(0.0), vec3f(1.0)), vec3f(2.2));
      m.rough = 0.55 + 0.1 * grime;
    }
    // (the airlock's thermal blankets: a beige cloth, its folds; the engines' and payloads' foil)
    case 146u: {
      let near = 1.0 - smoothstep(0.02, 0.12, fw);
      let c = vec3f(vnoise(q * 9.0), vnoise(q * 9.0 + 17.0), vnoise(q * 9.0 + 41.0)) - 0.5;
      m.n = normalize(n + 0.45 * near * c);
      m.albedo = vec3f(0.62, 0.58, 0.5) * (0.85 + 0.2 * grime);
      m.rough = 0.5;
    }
    // (the windows: three panes over a dark cabin)
    case 147u: { m.albedo = vec3f(0.01, 0.012, 0.015); m.rough = 0.03; }
    default: {}
  }
  return m;
}

@fragment
fn fs(in0: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let in = fineIn(in0);
  // (S.air.x bit 8 — ship.debugFs, a measure —: a flat grey at once, the shading left out: what the geometry, its raster and its MSAA cost alone)
  if ((u32(S.air.x) & 8u) != 0u) { return vec4f(vec3f(0.18) * S.light.x, 1.0); }
  // (the space station before it: hidden there — the station is composited first, into the traced image)
  if (S.box.z > 0.0) {
    let dims = vec2f(textureDimensions(scene));
    let px = vec2f((in.p.x / (in.p.z * S.proj.x) + 1.0) * 0.5, (1.0 - in.p.y / (in.p.z * S.proj.y)) * 0.5) * dims - S.box.xy;
    let sd = vec2i(textureDimensions(stationDepth));
    let q = vec2i(px);
    if (all(q >= vec2i(0)) && all(q < sd)) {
      let st = textureLoad(stationDepth, q, 0);
      if (st.g > 0.5 && st.r / st.g < length(in.p) - 0.05) { discard; }
    }
  }
  let I = inst[in.ii];
  let model = I.model;
  let kind = u32(I.flags.x + 0.5);
  // (mirrored: the real point pR, seen from the mirrored camera — pS from it —; else both in.p)
  var pR = in.p;
  var pS = in.p;
  var seaW = 1.0;
  if (MIRROR) {
    pR = seaMirror(in.p);
    pS = in.p - 2.0 * dot(S.sea.xyz, in.p) * S.sea.xyz;
    // (what was under the sea mirrors nothing)
    let hR = dot(S.sea.xyz, pR) - S.sea.w;
    if (hR < 0.0) { discard; }
    // (the sea met along the ray: there the image shows — where the traced image holds the sea, nothing nearer)
    let u = normalize(in.p);
    let cu = -dot(u, S.sea.xyz);
    if (cu <= 0.0) { discard; }
    let tSea = -S.sea.w / cu;
    if (S.img.w > 0.5) {
      let px = vec2f((in.p.x / (in.p.z * S.proj.x) + 1.0) * 0.5, (1.0 - in.p.y / (in.p.z * S.proj.y)) * 0.5) * S.img.xy;
      let q = vec2u(clamp(px, vec2f(0.0), S.img.xy - 1.0));
      // (the waves' crests nearer than the mean level by their height over the ray's slope: a grazing ray meets
      // them tens of metres short)
      if (sceneDepth[q.y * u32(S.img.x) + q.x] * S.img.z < tSea - (2.0 + 1.5 * S.seaK.x) / max(cu, 0.02)) { discard; }
    }
    // (its share: the water's Fresnel there — 2 % looking down, most of it grazing —; the waves break it into
    // bands, more as they grow and the higher the point stands over the water)
    let F = 0.02 + 0.98 * pow(1.0 - cu, 5.0);
    let hs = max(S.seaK.x, 0.05);
    let band = vnoise(vec3f(in.q.x * 0.05, in.q.y * 1.6 / (0.3 + hs) + in.q.z * 0.05, S.seaK.y * 0.7));
    let rough = clamp(hs / 2.5, 0.0, 1.0);
    seaW = F * exp(-hR * hs / 200.0) * mix(1.0, smoothstep(0.25, 0.65, band), 0.2 + 0.4 * rough);
    if (seaW < 0.003) { discard; }
  } else if ((u32(I.flags.z + 0.5) & 1u) == 1u && S.img.w > 0.5) {
    // (a craft not flown: hidden where the traced image holds something nearer — a planet, the disk)
    let px = vec2f((in.p.x / (in.p.z * S.proj.x) + 1.0) * 0.5, (1.0 - in.p.y / (in.p.z * S.proj.y)) * 0.5) * S.img.xy;
    let q = vec2u(clamp(px, vec2f(0.0), S.img.xy - 1.0));
    let depth = sceneDepth[q.y * u32(S.img.x) + q.x] * S.img.z;
    if (depth > 1.0 && depth < length(in.p) * 0.999) { discard; }
  }
  let side = select(-1.0, 1.0, front);
  let ng = normalize(in.n) * side;       // geometric (smoothed) normal, camera frame
  let qn = normalize(in.qn) * side;      // same, ship frame
  let part = u32(in.mat + 0.5);
  let fw = max(length(fwidth(in.q)), 1e-5);
  // specular anti-aliasing: normal variation within the pixel (until 27 Dec 2026 2·fwidth², 4 to 8 times the paper's: a smooth
  // nose's highlight spread and dimmed)
  let turn = pixelTurn(ng);

  // ---- procedural relief: gradient of the height field by finite differences, in the ship frame
  // plating projected along the dominant axis only (blending projections would cross two seam
  // grids), its plane picked by one-hot weights: one plate per sample, three in all. (No branches:
  // per-pixel branches here measured slower than the arithmetic they skip.)
  // (HULL_JET — the F-35's own pipeline, its maps its relief —: none of it, nor the grime below; TERRE-UNREAL U6)
  var h0 = vec2f(0.0, 0.5);
  var grad = vec3f(0.0);
  if (!HULL_OWN) {
    let aq = abs(qn);
    let w = select(select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), aq.y >= aq.z), vec3f(1.0, 0.0, 0.0), aq.x >= aq.y && aq.x >= aq.z);
    let c = w.x * in.q.zy + w.y * in.q.xz + w.z * in.q.xy;
    let size = w.x * vec2f(1.1, 0.7) + w.y * vec2f(0.7, 1.1) + w.z * vec2f(0.7, 0.7);
    let axis = i32(w.y + 2.0 * w.z);
    let e = max(0.5 * fw, 0.0015);
    h0 = plate(c, size, axis, fw);
    let g = (vec2f(plate(c + vec2f(e, 0.0), size, axis, fw).x, plate(c + vec2f(0.0, e), size, axis, fw).x) - h0.x) / e;
    grad = w.x * vec3f(0.0, g.y, g.x) + w.y * vec3f(g.x, 0.0, g.y) + w.z * vec3f(g.x, g.y, 0.0);
    grad -= dot(grad, qn) * qn;
  }
  let bumpOn = select(0.0, 1.0, kind == 0u && (part == 0u || part == 4u) && !HULL_OWN);
  let qb = normalize(qn - grad * bumpOn);
  var n = normalize((model * vec4f(qb, 0.0)).xyz);
  // (the maps' footprint: the UV's and the position's derivatives, taken here — in uniform control flow)
  let fine = select(1.0, S.pcd1.w, S.pcd1.z > 0.5 && (DECK || in.ii == 0u));
  let duvx = dpdx(in0.uv) * fine;
  let duvy = dpdy(in0.uv) * fine;
  let dpx = dpdx(in0.p) * fine;
  let dpy = dpdy(in0.p) * fine;

  // ---- material
  let tone = h0.y;
  let seamDepth = clamp(-h0.x / 0.003, 0.0, 1.0);
  var grime = 0.5;
  if (!HULL_JET && !DECK) { grime = vnoise(in.q * 1.3) * 0.55 + vnoise(in.q * 6.1) * 0.3 + vnoise(in.q * 23.0) * 0.15; }
  var albedo = vec3f(S.mat.x) * (0.92 + 0.12 * tone) * (1.0 - 0.22 * grime * grime) * mix(1.0, 0.45, seamDepth * bumpOn);
  var metal = S.mat.y;
  var rough = 0.5 + 0.2 * grime;
  var coat = S.light.y; // clear coat over the paint
  var emit = vec3f(0.0);
  if (DECK || (!HULL_OWN && ((part >= 120u && part <= 126u) || (part >= 130u && part <= 134u)))) {
    let m = deckMat(part, in.uv, duvx, duvy, abs(dot(ng, normalize(-pS))), in.q);
    albedo = m.albedo;
    metal = m.metal;
    rough = m.rough;
    coat = m.coat;
    emit = m.emit;
    // (B7 — PLAN-BEAUTE-BUDGET-CONSTANT, 28 Dec 2026 —: a deck lived in, from what its vertices already hold — their occlusion — and one
    // noise of ~11 cm: the hollows and the corners dusty, a little warmer, the open faces rubbed smoother in patches. A factor on the
    // sheet's own colour: a legend and its panel keep their contrast; the screens, the lamps, the lit plates left out)
    if (DECK && (part <= 123u || part == 125u || part == 130u || part == 133u)) {
      let worn = vnoise(in.q * 9.0);
      let hollow = 1.0 - smoothstep(0.15, 0.8, in.ao);
      albedo *= (0.88 + 0.2 * worn) * mix(vec3f(1.0), vec3f(0.7, 0.63, 0.53), hollow * (0.4 + 0.6 * worn));
      rough = clamp(rough + 0.42 * (worn - 0.62) + 0.12 * hollow, 0.18, 0.95);
    }
  } else if (HULL_SHUTTLE) {
    let m = shuttleMat(part, in.uv, duvx, duvy, dpx, dpy, ng, n, in.q, coat, grime, fw);
    albedo = m.albedo;
    metal = m.metal;
    rough = m.rough;
    coat = m.coat;
    emit = m.emit;
    n = m.n;
  } else if (HULL_PAD) {
    let m = padMat(part, in.uv, in.q, qn, n, model, grime, fw);
    albedo = m.albedo;
    metal = m.metal;
    rough = m.rough;
    coat = 0.0;
    emit = m.emit;
    n = m.n;
  } else if (HULL_JET || (!HULL_A320 && (part == 30u || part == 31u || part == 33u || (part >= 35u && part <= 37u)))) {
    let m = jetMat(part, in.uv, duvx, duvy, dpx, dpy, ng, n, abs(dot(ng, normalize(-pS))), grime);
    albedo = m.albedo;
    metal = m.metal;
    rough = m.rough;
    coat = m.coat;
    emit = m.emit;
    n = m.n;
  } else if (HULL_A320 || (part >= 100u && part <= 105u) || part == 110u || (part >= 112u && part <= 114u)) {
    let m = a320Mat(part, in.uv, duvx, duvy, dpx, dpy, ng, n, in.q, kind, I.flags, coat, grime, fw);
    albedo = m.albedo;
    metal = m.metal;
    rough = m.rough;
    coat = m.coat;
    emit = m.emit;
    n = m.n;
  } else {
  switch part {
    case 1u: { albedo = vec3f(0.01, 0.012, 0.015); metal = 0.0; rough = 0.03; coat = 0.0; }        // glass
    case 2u: { albedo = vec3f(0.35, 0.33, 0.31); metal = 1.0; rough = 0.32 + 0.1 * grime; coat = 0.0; } // nozzles
    case 3u: { albedo = vec3f(0.04); metal = 0.0; rough = 0.45; coat = 0.5 * coat; }                // window frames
    case 4u: { albedo *= 0.72; }                                                                     // hatch, airlock
    // the landing gear (gear-mesh.ts): its struts' steel and chromed pistons, the tyres, the hubs
    case 5u: { albedo = STEEL; metal = 1.0; rough = 0.22 + 0.15 * grime; coat = 0.0; }
    case 6u: { albedo = vec3f(0.028, 0.028, 0.03); metal = 0.0; rough = 0.82; coat = 0.0; }
    case 7u: { albedo = vec3f(0.3, 0.31, 0.33); metal = 0.8; rough = 0.4 + 0.15 * grime; coat = 0.0; }
    case 10u: {
      // the Lander: its painted maps — colour, normals (a cotangent frame from the derivatives: Schüler
      // 2013), its lights; plates of painted metal under a thin varnish, the dark ones rougher
      albedo = textureSampleGrad(albedoMap, mapSamp, in.uv, duvx, duvy).rgb;
      var tn = textureSampleGrad(normalMap, mapSamp, in.uv, duvx, duvy).xyz * 2.0 - 1.0;
      MAP_SPREAD = mapSpread(tn);
      tn.y = -tn.y;
      let d2 = cross(dpy, ng);
      let d1 = cross(ng, dpx);
      let T = d2 * duvx.x + d1 * duvy.x;
      let B = d2 * duvx.y + d1 * duvy.y;
      let im = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-30));
      n = normalize(T * im * tn.x + B * im * tn.y + ng * tn.z);
      let lum = dot(albedo, vec3f(0.2126, 0.7152, 0.0722));
      metal = 0.3;
      rough = 0.35 + 0.35 * (1.0 - smoothstep(0.02, 0.3, lum)) + 0.1 * grime;
      coat = 0.35 * coat;
      emit = textureSampleGrad(lightsMap, mapSamp, in.uv, duvx, duvy).rgb;
    }



    // the real traffic's airliners (ship.ts AIRLINERS): their livery's colour (a layer each), a glossy painted
    // skin; their lights' lenses a clear glass
    case 40u, 41u: {
      let layer = select(1, 0, part == 40u);
      albedo = textureSampleGrad(trafficAlbedo, mapSamp, in.uv, layer, duvx, duvy).rgb;
      // (its airline's colours over its white map — its record's: traffic/livery.ts; none, the map's)
      if (I.flags.w > 0.5 && (kind == 4u || kind == 5u)) {
        albedo = trafficPaint(albedo, in.q, inst[u32(I.flags.w + 0.5)].model, kind - 4u, false, fw);
      }
      metal = 0.15;
      rough = 0.32 + 0.1 * grime;
      coat = 0.45 * coat;
    }
    // the tanker (scripts/build-tanker.ts): the A320's map painted over a military grey — its livery's colours and
    // whites the paint, its windows, wheels and dark trims kept dark —, a satin finish
    case 43u: {
      let c = textureSampleGrad(trafficAlbedo, mapSamp, in.uv, 0, duvx, duvy).rgb;
      let hi = max(c.r, max(c.g, c.b));
      albedo = mix(c * 0.6, vec3f(0.165, 0.175, 0.185), smoothstep(0.12, 0.3, hi));
      metal = 0.1;
      rough = 0.45 + 0.12 * grime;
      coat = 0.2 * coat;
    }
    // the ships (scripts/build-ships.ts): the container ship's hull, bridge, containers on their maps (layers 2–4) —
    // painted steel, weathered —; the drawn ships' paints: antifouling, white, navy, deck, sailcloth, steel, orange
    case 44u, 45u, 46u: {
      albedo = textureSampleGrad(trafficAlbedo, mapSamp, in.uv, i32(part) - 42, duvx, duvy).rgb;
      metal = 0.05;
      rough = 0.55 + 0.15 * grime;
      coat = 0.0;
    }
    case 47u: { albedo = vec3f(0.30, 0.05, 0.035); metal = 0.0; rough = 0.7; coat = 0.0; }
    // the plain airliners' gear (scripts/build-traffic-gear.ts — the game's A320's): its painted struts, its chromed sliding tubes,
    // its tyres, its hubs
    case 55u: { albedo = vec3f(0.6, 0.61, 0.62) * (0.9 + 0.12 * grime); metal = 0.1; rough = 0.42 + 0.15 * grime; coat = 0.2 * coat; }
    case 56u: { albedo = STEEL; metal = 1.0; rough = 0.16 + 0.1 * grime; coat = 0.0; }
    case 57u: { albedo = vec3f(0.028, 0.028, 0.03) * (1.0 + 0.4 * grime); metal = 0.0; rough = 0.85; coat = 0.0; }
    case 58u: { albedo = vec3f(0.42, 0.43, 0.44) * (0.85 + 0.2 * grime); metal = 0.6; rough = 0.4 + 0.12 * grime; coat = 0.0; }
    case 48u: { albedo = vec3f(0.72, 0.72, 0.69); metal = 0.0; rough = 0.45 + 0.15 * grime; coat = 0.2 * coat; }
    case 49u: { albedo = vec3f(0.025, 0.045, 0.11); metal = 0.0; rough = 0.4; coat = 0.2 * coat; }
    case 50u: { albedo = vec3f(0.16, 0.19, 0.16); metal = 0.0; rough = 0.8; coat = 0.0; }
    case 51u: { albedo = vec3f(0.82, 0.81, 0.77); metal = 0.0; rough = 0.85; coat = 0.0; }
    case 52u: { albedo = vec3f(0.32, 0.33, 0.35); metal = 0.6; rough = 0.45; coat = 0.0; }
    case 53u: { albedo = vec3f(0.62, 0.22, 0.04); metal = 0.0; rough = 0.5; coat = 0.1 * coat; }
    case 54u: { albedo = vec3f(0.16, 0.17, 0.18); metal = 0.0; rough = 0.55 + 0.15 * grime; coat = 0.1 * coat; }
    // the carriers (scripts/build-carriers.ts): their decks, hulls, islands on their maps (the traffic's array, after
    // its five layers); every other part flat, its colour in its UV (r, g packed in u — 0…255 each —, b in v)
    case 80u, 81u, 82u, 83u, 84u, 85u, 86u, 87u: {
      albedo = textureSampleGrad(trafficAlbedo, mapSamp, in.uv, 8 + i32(part) - 80, duvx, duvy).rgb;
      metal = 0.1;
      rough = 0.6 + 0.15 * grime;
      coat = 0.0;
    }
    case 150u,151u,152u,153u,154u,155u: {
      let layer = 5 + i32((part-150u)%3u);
      albedo = textureSampleGrad(trafficAlbedo,mapSamp,in.uv,layer,duvx,duvy).rgb;
      if (part <= 152u && I.flags.w > 0.5) {
        let outerEngine = part == 152u && abs(abs(in.q.x)-21.23)<1.38 && abs(in.q.y+1.99)<1.4 && in.q.z > -10.77 && in.q.z < -3.98;
        albedo = trafficPaint(albedo, in.q, inst[u32(I.flags.w + 0.5)].model, 3u + part - 150u, outerEngine, fw);
      }
      metal = 0.04; rough = select(0.32, 0.65, part >= 153u); coat *= select(0.6, 0.0, part >= 153u);
    }
    case 160u: {
      albedo = textureSampleGrad(trafficAlbedo,mapSamp,in.uv,1,duvx,duvy).rgb;
      if (I.flags.w > 0.5) { albedo = trafficPaint(albedo, in.q, inst[u32(I.flags.w + 0.5)].model, 1u, false, fw); }
      metal = 0.05; rough = 0.3; coat *= 0.6;
    }
    case 90u,156u,157u,158u,159u,161u: {
      let rg = in.uv.x;
      let g = floor(rg / 256.0 + 1e-3);
      // (the mean of an sRGB map: to linear)
      albedo = pow(clamp(vec3f((rg - 256.0 * g) / 255.0, g / 255.0, in.uv.y), vec3f(0.0), vec3f(1.0)), vec3f(2.2));
      metal = 0.2;
      rough = 0.55;
      coat = 0.0;
      // (a GIS object's flat colour faded or cut by its base colour's alpha — its alpha word: gisKeep)
      if (part == 90u && in.ao > 1.5 && !gisKeep(in.ao, 1.0, in.clip.xy)) { discard; }
      if (part == 158u) { metal = 0.0; rough = 0.09; coat = 1.0; }
      if (part == 159u) { metal = 0.95; rough = 0.16; }
    }
    // (a lamp — the refuelling pod's lights —: its flat colour glowing — display-referred, as the F-35's own lights)
    case 91u: {
      let rg = in.uv.x;
      let g = floor(rg / 256.0 + 1e-3);
      let c = pow(clamp(vec3f((rg - 256.0 * g) / 255.0, g / 255.0, in.uv.y), vec3f(0.0), vec3f(1.0)), vec3f(2.2));
      albedo = c * 0.2;
      metal = 0.0;
      rough = 0.2;
      coat = 0.0;
      emit = c * 3.0;
    }
    // the missiles (scripts/build-missiles.ts): their paint (flat, its colour in its UV as 90's) — a gloss coat, a little metal
    // under it —, the control fins the same; the seeker's dome a dark glass; the nozzle a heat-darkened steel
    case 92u, 93u, 94u, 95u, 96u: {
      let rg = in.uv.x;
      let g = floor(rg / 256.0 + 1e-3);
      albedo = pow(clamp(vec3f((rg - 256.0 * g) / 255.0, g / 255.0, in.uv.y), vec3f(0.0), vec3f(1.0)), vec3f(2.2));
      metal = 0.08;
      rough = 0.32 + 0.1 * grime;
      coat = 0.35 * coat;
    }
    case 97u: { albedo = vec3f(0.015, 0.018, 0.022); metal = 0.0; rough = 0.04; coat = 1.0; }
    // the ground units (scripts/build-ground-units.ts): their paint — a matte military finish, dust over it —, the turret and the
    // arm the same; the tracks' and tyres' rubber; the 9M38s on the rails, white; the concrete
    case 74u, 75u, 76u: {
      let rg = in.uv.x;
      let g = floor(rg / 256.0 + 1e-3);
      albedo = pow(clamp(vec3f((rg - 256.0 * g) / 255.0, g / 255.0, in.uv.y), vec3f(0.0), vec3f(1.0)), vec3f(2.2));
      // (the military greens camouflaged — three tones' blotches, their edges soft, on the posed part: the turret's pattern turns
      // with it —; the dust over it all, more low down)
      if (albedo.g > albedo.r * 1.02 && albedo.g > albedo.b * 1.25) {
        let c1 = smoothstep(0.54, 0.6, vnoise(in.q * 0.42 + vec3f(3.1, 0.0, 1.7)));
        let c2 = smoothstep(0.56, 0.62, vnoise(in.q * 0.5 + vec3f(11.3, 5.2, 7.9)));
        albedo = mix(albedo, vec3f(0.032, 0.036, 0.022), c1);
        albedo = mix(albedo, vec3f(0.13, 0.085, 0.045), c2 * (1.0 - c1));
      }
      let dust = clamp(1.2 - in.q.y * 0.5, 0.0, 1.0);
      albedo = mix(albedo, vec3f(0.36, 0.32, 0.25), (0.15 + 0.25 * dust) * grime);
      metal = 0.05;
      rough = 0.72 + 0.15 * grime;
      coat = 0.0;
    }
    case 77u: { albedo = vec3f(0.035, 0.034, 0.032); metal = 0.0; rough = 0.9; coat = 0.0; }
    case 78u: { albedo = vec3f(0.62, 0.64, 0.6); metal = 0.05; rough = 0.45; coat = 0.2 * coat; }
    case 79u: { albedo = vec3f(0.42, 0.41, 0.38) * (0.85 + 0.3 * grime); metal = 0.0; rough = 0.92; coat = 0.0; }
    case 98u: { albedo = vec3f(0.09, 0.085, 0.08); metal = 0.85; rough = 0.55; coat = 0.0; }
    case 42u: { albedo = vec3f(0.03); metal = 0.0; rough = 0.08; coat = 0.0; }

    // the Endurance's parts (as endurance.wgsl): metal, non-metal panels, glass, tiles, lights, interior,
    // the rolling shuttle
    case 20u: { albedo = vec3f(0.72) * (1.0 - 0.18 * grime); metal = 1.0; rough = 0.38 + 0.12 * grime; coat = 0.0; }
    case 21u: { albedo = vec3f(0.42, 0.42, 0.44) * (1.0 - 0.15 * grime); metal = 0.0; rough = 0.6; coat = 0.3 * coat; }
    case 22u: { albedo = vec3f(0.02); metal = 0.0; rough = 0.06; coat = 0.0; }
    case 23u: { albedo = vec3f(0.82, 0.81, 0.78) * (1.0 - 0.12 * grime); metal = 0.0; rough = 0.75; coat = 0.0; }
    case 24u: { albedo = vec3f(0.1); metal = 0.0; rough = 0.5; coat = 0.0; emit = vec3f(0.35, 0.6, 1.0) * 0.6; }
    case 25u: { albedo = vec3f(0.25); metal = 0.0; rough = 0.8; coat = 0.0; }
    case 26u: { albedo = vec3f(0.62, 0.62, 0.6); metal = 0.3; rough = 0.5; coat = 0.2 * coat; }
    // the GIS viewer's imported objects (PLAN-GIS-VIEWER-AAA G4-3D, src/gis/model-mesh.ts pictureMaterial): a picture of theirs —
    // a layer of the GIS array each, their material 200 + layer + 64 × its addressing (3 × u's + v's: repeated, clamped,
    // mirrored — the sampler repeats, the others folded here, the derivatives the UV's own) —, a matte finish (flat colours: 90)
    default: {
      // (their vertex colours — glTF COLOR_0 —: linear RGB in the UV and the ambient occlusion's float, interpolated as they are)
      if (part == 199u) {
        albedo = clamp(vec3f(in.uv.x, in.uv.y, in.ao), vec3f(0.0), vec3f(1.0));
        metal = 0.0;
        rough = 0.7;
        coat = 0.0;
      }
      if (gisPicMat(part)) {
        let t = gisTexel(part, in.uv, duvx, duvy);
        // (cut or faded: G4-3D's transparency — the pre-pass cut the same pixels, depthCutFs)
        if (!gisKeep(in.ao, t.a, in.clip.xy)) { discard; }
        albedo = t.rgb;
        metal = 0.0;
        rough = 0.7;
        coat = 0.0;
      }
    }
  }
  }
  // (a ground unit destroyed — its record's burnt, 0…1 over its first seconds —: charred, its paint gone to soot)
  if (part >= 74u && part <= 79u && I.flags.w > 0.5) {
    let burnt = inst[u32(I.flags.w + 0.5)].model[0].w;
    albedo = mix(albedo, vec3f(0.025, 0.022, 0.02), 0.9 * burnt);
    rough = mix(rough, 0.95, burnt);
    metal = mix(metal, 0.0, burnt);
  }
  rough = clamp(rough * S.mat.z, 0.03, 1.0);
  let alpha = rough * rough;
  rough = sqrt(sqrt(min(alpha * alpha + turn + MAP_SPREAD, 1.0)));
  metal = clamp(metal, 0.0, 1.0);
  // baked per vertex (≈ 0.45 m triangles): softened a little, and the seams' own cavity added
  let ao = pow(clamp(select(in.ao, 1.0, part == 199u), 0.0, 1.0), 0.8) * mix(1.0, 0.55, seamDepth * bumpOn);

  // ---- lighting
  let v = normalize(-pS);
  let nv = clamp(dot(n, v), 1e-4, 1.0);
  let r = reflect(-v, n);
  // reflections below the geometric surface (bumped normals at grazing angles) fade out
  let horizon = clamp(1.0 + 1.3 * dot(r, ng), 0.0, 1.0);
  let dom = vec4f(fromProbe(sh[9].xyz), sh[9].w);
  // (with a key light the probe holds the surroundings alone — no light in it compact enough to cast
  // the hull's shadow: that is the key's)
  let keyOn = sh[11].w > 0.5;
  let dirW = select(dom.w * smoothstep(-0.1, 0.35, dot(ng, dom.xyz)), 0.0, keyOn);
  let specW = select(dom.w * smoothstep(0.5, 0.95, dot(r, dom.xyz)), 0.0, keyOn);
  // (a craft away from the flown one is not in its shadow map)
  let shOn = I.flags.y > 0.5;
  // (its shadow map read once: the key light below is this same light — its 16 compared taps were read twice)
  var sd = 1.0;
  // (S.air.x: a measuring mask — ship.debugFs, 0 always in play —: 1 no shadow map read, 2 no screen reflection, 4 no probe specular, 8 no
  // shading at all — fs's first line)
  let dbg = u32(S.air.x);
  // (the pipelines of one craft: with a key light the shadow only scales that light — not read on a face it does not reach, the key's
  // own tests below)
  let shRead = !HULL_OWN || !keyOn || (dot(n, dom.xyz) > 0.0 && dot(ng, dom.xyz) > -0.02);
  if (shOn && shRead && (dbg & 1u) == 0u) { sd = shadowAt(pR, ng, dom.xyz); }
  // (G4-3D, 7th lot — flags.z bit 2: a GIS object) the scene's shadow from the Sun on it — the relief's and the buildings' —, where
  // the key light is the Sun the map was drawn from
  if ((u32(I.flags.z + 0.5) & 4u) != 0u && (dbg & 1u) == 0u && S.sunT[3].x > 0.5) {
    let Lc = S.sunT[2].x * S.sunAx[0].xyz + S.sunT[2].y * S.sunAx[1].xyz + S.sunT[2].z * S.sunAx[2].xyz;
    if (dot(Lc, dom.xyz) > 0.995) { sd *= sceneSun(pR, ng); }
  }
  // (the A320's flight deck: its sky seen through its windows, and that light bounced about its grey panels — the
  // ceiling lit from below by the floor and the panels: half the light from all sides alike, whiter, the occlusion
  // softer)
  let deck = DECK || (part >= 120u && part <= 139u);
  // (the Shuttle's payload bay, its doors shut — S.air.w —: neither the sky's light nor its reflections get in)
  var bay = 1.0;
  if (HULL_SHUTTLE && S.air.w > 0.0 && in.ii == 0u) { bay = 1.0 - 0.985 * S.air.w * bayInside(in.q, in.qn); }
  // (a wheel bay's, a seam's own light back from its paint; the flight deck's softened already)
  let occD = mix(1.0, sd, dirW) * bay * select(aoBounced(ao, albedo * (1.0 - metal)), vec3f(mix(0.17, 1.25, ao * sqrt(sqrt(ao)))), deck);
  let so = clamp(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0); // specular occlusion (Lagarde)
  let occS = so * horizon * horizon * mix(1.0, sd, specW) * bay;
  var E = irradiance(n);
  if (deck) {
    // (the irradiance averaged over all directions: the probe's constant term's — π Y₀₀ L₀₀)
    let Eall = max(PI * 0.282095 * sh[0].rgb, vec3f(0.0));
    let Ed = mix(E, Eall, 0.55);
    E = mix(vec3f(dot(Ed, vec3f(0.2126, 0.7152, 0.0722))), Ed, 0.35) * 1.5;
  }

  // base layer: metal/paint, with multiple-scattering energy compensation (Fdez-Agüera 2019)
  let f0 = mix(vec3f(select(0.04, 0.006, part == 36u)), albedo, metal);
  let ab = envAB(rough, nv);
  let fss = f0 * ab.x + ab.y;
  let ess = ab.x + ab.y;
  let fAvg = f0 + (1.0 - f0) / 21.0;
  let fms = fss * fAvg / (1.0 - (1.0 - ess) * fAvg);
  let emsE = (1.0 - ess) * fms;
  let kd = albedo * (1.0 - metal) * (1.0 - (fss + emsE));
  // the mirror-like layers (glass, the varnish) reflect the traced image where it holds the direction,
  // the probe elsewhere; rougher ones the probe (one cone of taps, as sharp as the smoother layer)
  let cr = clamp(0.05 * S.mat.z, 0.03, 1.0);
  let ar = min(rough, cr);
  let sr = select(screenRefl(r, ar * ar), vec4f(0.0), (dbg & 2u) != 0u);
  let wB = sr.w * (1.0 - smoothstep(0.1, 0.3, rough));
  let wC = sr.w * (1.0 - smoothstep(0.1, 0.3, cr));
  let es = select(envSpec(r, rough), E / PI, (dbg & 4u) != 0u);
  var col = mix(es, sr.rgb, wB) * fss * occS + (emsE + kd) * E / PI * occD;

  // the key light (a star, a disc of angular radius rs): Lambert and GGX on the base, the varnish's own
  // sharp highlight on top — shadowed by the hull (its shadow map, from this light)
  var key = vec3f(0.0);
  var keyCoat = vec3f(0.0);
  var keyFc = 0.0;
  if (keyOn) {
    let Ek = sh[11].rgb;
    let rs = sh[10].w;
    let l = dom.xyz;
    let nl = dot(n, l);
    // (the bumped normal facing the light on a face turned away from it: no light)
    let face = smoothstep(-0.02, 0.08, dot(ng, l));
    if (nl > 0.0 && face > 0.0 && dot(Ek, Ek) > 0.0) {
      let vis = sd * face;
      let hv = normalize(l + v);
      let nh = clamp(dot(n, hv), 0.0, 1.0);
      let vh = clamp(dot(v, hv), 0.0, 1.0);
      let fk = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
      // (the star itself in the traced image, reflected there already: its highlight not twice)
      let lf = inFrame(l);
      let sk = ggxSpec(nh, nv, nl, rough, rs) * fk * (1.0 - wB * lf);
      // (the multiple scattering's energy, as for the environment: Fdez-Agüera)
      let ms = 1.0 + f0 * (1.0 - ess) / max(ess, 1e-3);
      let kdk = albedo * (1.0 - metal) * (1.0 - fk) / PI;
      key = (kdk + sk * ms) * Ek * nl * vis;
      let fcv = (0.04 + 0.96 * pow(1.0 - vh, 5.0)) * coat;
      keyFc = fcv;
      // (the varnish's highlight, sharper than any: widened by the hull's own turn within the pixel, no more — it broke into dashes)
      keyCoat = ggxSpec(nh, nv, nl, sqrt(sqrt(cr * cr * cr * cr + turn)), rs) * fcv * Ek * nl * vis * (1.0 - wC * lf);
    }
  }
  // clear coat: a thin varnish (F0 = 0.04, roughness 0.05) that darkens what is below by its Fresnel
  let cab = envAB(cr, nv);
  let fc = (0.04 * cab.x + cab.y) * coat;
  let esC = select(envSpec(r, cr), E / PI, (dbg & 4u) != 0u);
  col = col * (1.0 - fc) + mix(esC, sr.rgb, wC) * fc * occS + key * (1.0 - keyFc) + keyCoat;
  // re-entry: the faces meeting the air glow (visual, driven by ρ v³ — the heat does nothing yet)
  // (a flight deck: no air meets its panels; the glow comes in by the windows ahead and flickers)
  let pl = S.plasma.w;
  if (pl > 0.0 && deck) {
    let ahead = 0.35 + 0.65 * max(dot(n, (S.model * vec4f(0.0, 0.5, 0.87, 0.0)).xyz), 0.0);
    emit += albedo * (1.0 - metal) * vec3f(1.0, 0.42, 0.2) * (pl * pl * 1.5 * ahead * ao * (0.55 + 0.75 * vnoise(vec3f(S.re5.w * 5.0, 0.5, 0.5)) + 0.1 * sin(S.re5.w * 23.0)));
  } else if (HULL_SHUTTLE && in.ii == 0u) {
    let Tw = S.re1.x;
    if (Tw > 750.0 || pl > 0.0) {
      let w = dot(n, (S.model * vec4f(S.re0.xyz, 0.0)).xyz);
      emit += shuttleGlow(shuttleSkin(in.q, w, Tw));
      // (the shock's gas over it, orange, lights what it lies on)
      emit += (albedo * (1.0 - metal) + f0 * 0.25) * S.re2.rgb * (0.55 * pl * pl * smoothstep(-0.35, 0.7, w) * ao);
    }
  } else if (pl > 0.0) {
    // (none within 3 m of the eye on the flown craft: from its cabin, its own skin showed white through the slits of the panels)
    let far = select(1.0, smoothstep(3.0, 5.0, length(pR)), in.ii == 0u);
    let face = max(dot(n, -S.plasma.xyz), 0.0) * far;
    col += vec3f(1.0, 0.42, 0.2) * (8.0 * pl * pl * face * face) * S.light.z / max(S.light.x, 1e-30);
  }
  // the thrusters' own light on the hull (and in the engine bays): display-referred, like the flames
  var jl = vec3f(0.0);
  let dif = albedo * (1.0 - metal) + f0 * 0.25;
  for (var k = 0u; !DECK && k < u32(S.jet.x); k++) {
    let J = jets[k];
    let main = J.d.w < 0.5;
    let src = J.p.xyz + J.d.xyz * select(0.25, 0.9, main);
    let lp = (S.model * vec4f(src, 1.0)).xyz;
    let L = lp - pR;
    let d2 = dot(L, L);
    let ndl = max(dot(n, L * inverseSqrt(d2)), 0.0);
    var tint = select(vec3f(1.0, 0.95, 0.88), vec3f(0.55, 0.72, 1.0), main);
    var lv = J.p.w * select(0.5, 2.2, main);
    // (a jet engine lights its surroundings by its afterburner alone: orange)
    if (J.d.w > 1.5) { tint = vec3f(1.0, 0.6, 0.3); lv = 2.0 * J.u.w; }
    jl += tint * (lv * ndl / (d2 + select(0.08, 0.35, main)));
  }
  // (resolved by the MSAA as c / (1 + L): a highlight's sample no longer outweighs the pixel's others —
  // the hardware's plain mean of HDR values left the lit edges jagged; compFs undoes it)
  // (the thrusters light the flown craft; the lights, display-referred too: seen whatever the exposure)
  let own = select(0.0, 1.0, in.ii == 0u);
  // (the A320's flight deck: its dome and flood lights — a warm fill at the CABIN knob's level, red with the NIGHT
  // switch; faint by day — display-referred, as the Ranger's cabin's)
  if (deck) {
    let lampCol = mix(vec3f(1.0, 0.93, 0.82), vec3f(1.4, 0.16, 0.05), S.cab.y);
    // (the Shuttle's: its fluorescent floods, on through each orbit's night)
    var lampK = vec3f(0.12);
    if (DECK_SHUTTLE) { lampK = deckLamps(in.q, qn); }
    // (few and small, its windows: by day too, its floods light it)
    let byDay = select(0.15, 0.6, DECK_SHUTTLE);
    emit += (albedo * (1.0 - metal) + f0 * 0.2) * lampCol * (lampK * S.cab.x * mix(byDay, 1.0, deckNight())) * mix(0.2, 1.1, ao);
  }
  // (the flown Ranger's lamps: their lenses lit on its hull — their glare is drawn with the flames)
  if (!DECK && in.ii == 0u) {
    for (var i = 0u; i < u32(S.lampN.x); i++) {
      let lp = S.lamp[3u * i];
      emit += S.lamp[3u * i + 1u].rgb * 0.5 * (1.0 - smoothstep(lp.w * 0.6, lp.w * 1.6, length(in.q - lp.xyz)));
    }
  }
  // (a launch pad's floodlights by night, on it and on what stands on it)
  if ((HULL_PAD || HULL_SHUTTLE) && S.flood[0].x > 0.0) {
    if (HULL_SHUTTLE && S.flood[0].w > 0.0) {
      emit += dif * dockLamps(pR, n, in.q, ao) * 0.5;
      // (the chute's cloth, lit from behind: it glows)
      if (part == 92u) { emit += dif * dockLamps(pR, -n, in.q, ao) * 0.3; }
    }
    else { emit += dif * padFlood(pR, n, ao) * 0.26; }
  }
  // (what hangs under a helicopter, in its searchlight; not its own arm, a step from the lamp)
  if (!DECK && !HULL_OWN && in.ii != 0u && S.flood[0].x * S.flood[0].w > 0.0) {
    emit += dif * dockLamps(pR, n, vec3f(0.0), ao) * 0.5 * smoothstep(3.0, 7.0, length(S.flood[1].xyz - pR));
  }
  // (J3-2: the air between it and the eye — nothing within a few metres, the haze of its distance on a far craft)
  let o = shipAir(in.p, vec4f(col * S.light.x + (dif * jl * ao * own + emit * 2.0) * S.jet.y, 1.0)).rgb;
  // (a display's: a hair under opaque — composeColor tells it by it: what changes on it, a short history)
  let live = S.pcd1.z > 0.5 && (part == 126u || part == 36u || part == 134u);
  return vec4f(o / (1.0 + dot(o, vec3f(0.2126, 0.7152, 0.0722))), select(1.0, 0.9995, live)) * seaW;
}

// ------------------------------------------------------------------------------------ thrusters
// Each firing thruster is a glowing volume in a box around its plume, marched along the view ray
// (emission only, added over the hull and the sky; the depth test against the hull hides what is
// behind it). Main engines: a blue-white core, hottest at the exit, a wide faint halo; in vacuum
// long and flaring, in air narrow with shock diamonds. Attitude thrusters: short white puffs.

/** The flown craft's vertex (instance 0): the F-35's parts posed. */
fn flownPos(v: VIn) -> vec3f { return select(v.pos, (jetMap(v, 0u) * vec4f(v.pos, 1.0)).xyz, isJet(v.mat)); }

/** The tracer's pinhole over the whole image (the plumes' half-resolution pass), with a depth. */
fn projectFull(p: vec3f) -> vec4f {
  let near = S.proj.z;
  let far = S.proj.w;
  return vec4f(p.x / S.proj.x, p.y / S.proj.y, (p.z - near) * far / (far - near), p.z);
}

// the hull's depth alone, at the plumes' resolution: what hides them
@vertex
fn hullDepthVs(v: VIn, @builtin(instance_index) ii: u32) -> @builtin(position) @invariant vec4f {
  return projectFull((inst[ii].model * vec4f(shipPos(v, ii), 1.0)).xyz);
}

@fragment
fn hullDepthFs() -> @location(0) vec4f {
  return vec4f(0.0);
}

// the flown craft's own opaque parts alone (ship.ts ownMask: the next frame's cockpit mask, mask.wgsl)
@fragment
fn ownMaskFs() -> @location(0) vec4f {
  return vec4f(1.0);
}

struct POut {
  @builtin(position) clip: vec4f,
  @location(0) q: vec3f, // ship frame
  @location(1) @interpolate(flat) id: u32,
};

const CUBE = array<u32, 36>(0u, 2u, 1u, 1u, 2u, 3u, 4u, 5u, 6u, 5u, 7u, 6u, 0u, 1u, 4u, 1u, 5u, 4u,
  2u, 6u, 3u, 3u, 6u, 7u, 0u, 4u, 2u, 2u, 4u, 6u, 1u, 3u, 5u, 3u, 7u, 5u);

/** The plume's half-extents (along the exit's width and height axes) at a distance s from the exit. */
fn plumeRadius(J: Jet, s: f32) -> vec2f {
  // (a solid motor's: out of a small nozzle, its flame widening fast — the exhaust under-expanded)
  if (J.d.w > 2.5) { return J.a.xy * (1.0 + 0.3 * max(s, 0.0)); }
  // (a jet engine's: a narrow column, its mixing layer widening slowly)
  if (J.d.w > 1.5) { return J.a.xy * (1.0 + 0.05 * max(s, 0.0)); }
  if (J.d.w < 0.5) {
    // (vacuum: the exhaust flares out; in air it stays a column)
    let spread = mix(0.16, 0.03, clamp(S.jet.w, 0.0, 1.0));
    return J.a.xy + vec2f(max(s, 0.0) * spread);
  }
  return J.a.xy + vec2f(max(s, 0.0) * 0.45);
}

// the proxy: a frustum around the plume (its halo included), from just inside the exit to 0.85 × its
// length (the flame has faded by then) — tight, so few pixels run the march
const HALO = 1.45;
fn plumeEnd(J: Jet) -> f32 { return J.a.z * 0.85; }
fn plumeBox(J: Jet) -> vec3f {
  return vec3f(plumeRadius(J, plumeEnd(J)) * HALO, plumeEnd(J));
}

@vertex
fn plumeVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> POut {
  let J = jets[ii];
  let c = CUBE[vi];
  let far = (c & 4u) != 0u;
  let s = select(-0.15, plumeEnd(J), far);
  let b = plumeRadius(J, max(s, 0.0)) * HALO + vec2f(0.05);
  let d = J.d.xyz;
  let u = J.u.xyz;
  let v = cross(d, u);
  let q = J.p.xyz + u * (select(-1.0, 1.0, (c & 1u) != 0u) * b.x) + v * (select(-1.0, 1.0, (c & 2u) != 0u) * b.y) + d * s;
  var o: POut;
  o.q = q;
  // (the whole image's ndc, not the ship's box: the flames reach beyond the hull)
  o.clip = projectFull((S.model * vec4f(q, 1.0)).xyz);
  o.id = ii;
  return o;
}

@fragment
fn plumeFs(in: POut) -> @location(0) vec4f {
  let J = jets[in.id];
  let d = J.d.xyz;
  let u = J.u.xyz;
  let v = cross(d, u);
  let main = J.d.w < 0.5;
  // the camera in the ship's frame (the model is rigid: its inverse is the transpose)
  let R = mat3x3f(S.model[0].xyz, S.model[1].xyz, S.model[2].xyz);
  let cam = -(transpose(R) * S.model[3].xyz);
  let ro = cam - J.p.xyz;
  let rw = normalize(in.q - cam);
  let o = vec3f(dot(ro, u), dot(ro, v), dot(ro, d));
  let r = vec3f(dot(rw, u), dot(rw, v), dot(rw, d));
  let b = plumeBox(J);
  let lo = vec3f(-b.x, -b.y, -0.15);
  let hi = vec3f(b.x, b.y, b.z);
  // (drawn by its front faces, depth-tested against the hull — or, the camera inside it, by its back
  // faces; the march starts at the camera or where the ray enters)
  let inv = 1.0 / select(r, vec3f(1e-6), abs(r) < vec3f(1e-6));
  let t0 = (lo - o) * inv;
  let t1 = (hi - o) * inv;
  let tn = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), max(min(t0.z, t1.z), 0.0));
  let tf = min(min(max(t0.x, t1.x), max(t0.y, t1.y)), max(t0.z, t1.z));
  // (the march ends where the scene holds something nearer — a crown between the eye and the flame —: the camera-frame ray's)
  let tScene = sceneDistAt(R * rw);
  if (tf <= tn || tScene <= tn) { discard; }
  let tEnd = min(tf, tScene);
  let N = 12;
  let dt = (tEnd - tn) / f32(N);
  // (interleaved gradient noise: an even, fine dither of the steps — Jimenez 2014)
  let jit = fract(52.9829189 * fract(dot(in.clip.xy, vec2f(0.06711056, 0.00583715))));
  let L = J.a.z;
  let air = clamp(S.jet.w, 0.0, 1.0);
  let tm = S.jet.z;
  var sum = vec3f(0.0);
  for (var i = 0; i < N; i++) {
    let t = tn + (f32(i) + jit) * dt;
    let x = o + r * t;
    let s = x.z;
    if (s < 0.0) { continue; }
    let rad = plumeRadius(J, s);
    let e = x.xy / rad;
    let q2 = dot(e, e);
    if (q2 > HALO * HALO * 1.2) { continue; }
    // flicker: turbulence carried downstream
    let ph = s * 1.3 - tm * 31.0 + J.a.w * 40.0;
    let fl = 0.8 + 0.2 * sin(ph + 2.1 * x.x) * sin(0.61 * ph + 1.7 * x.y + 1.3);
    var dens: f32;
    var col: vec3f;
    if (J.d.w > 2.5) {
      // a missile's solid motor (src/game/missile-models.ts, ship.ts appendMotors): a white-hot core out of the nozzle, a
      // yellow-orange flame torn by its turbulence, weak shock diamonds, fading into its smoke (the trails' — contrails.ts)
      let Dn = 2.0 * J.a.y;
      let core = exp(-3.2 * q2);
      let fall = exp(-s / (0.38 * L)) * smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.7 * L, 0.95 * L, s));
      let hot = 0.35 + 4.5 * exp(-s / (0.18 * L + Dn));
      let dia = 1.0 + 0.35 * (0.5 + 0.5 * cos(6.2832 * s / (1.4 * Dn + 0.2))) * exp(-s / (0.25 * L));
      let rag = 0.75 + 0.25 * sin(ph * 1.7 + 3.0 * x.y) * sin(0.83 * ph + 2.3 * x.x);
      // (bright enough to read by day: a motor's flame outshines the sky behind it)
      dens = 1.8 * (core * hot * dia * fl * rag + 0.06 * exp(-1.1 * q2)) * fall;
      col = mix(vec3f(1.0, 0.5, 0.16), vec3f(1.0, 0.93, 0.78), clamp(core * hot * 0.28, 0.0, 1.0));
    } else if (J.d.w > 1.5) {
      // an afterburning turbofan (the F-35's F135): dry, only the nozzle's hot throat glows dull; lit, a
      // translucent blue-violet cone at the exit, then the shock diamonds — Mach disks a nozzle diameter
      // and a half apart, yellow-white, fading orange down the column (u.w: the afterburner's share)
      let ab = clamp(J.u.w, 0.0, 1.0);
      let Dn = 2.0 * J.a.y;
      let core = exp(-3.0 * q2);
      let throat = exp(-s / 0.35) * exp(-2.0 * q2) * (0.15 + 0.35 * J.p.w);
      let cone = exp(-s / (0.9 * Dn)) * core;
      let disk = pow(0.5 + 0.5 * cos(6.2832 * (s - 0.6 * Dn) / (1.5 * Dn)), 6.0) * smoothstep(0.3 * Dn, 0.9 * Dn, s) * exp(-s / (2.6 * Dn));
      let tail = exp(-s / (0.35 * L)) * (1.0 - smoothstep(0.6 * L, 0.85 * L, s)) * core;
      dens = throat + ab * fl * (1.6 * cone + 3.0 * disk * core + 0.55 * tail);
      col = mix(vec3f(1.0, 0.45, 0.12), vec3f(1.0, 0.86, 0.6), clamp(disk * 1.5, 0.0, 1.0));
      col = mix(col, vec3f(0.42, 0.45, 1.0), clamp(cone * ab * 1.2 - disk, 0.0, 0.8));
    } else if (main) {
      let fall = exp(-s / (0.28 * L)) * smoothstep(0.0, 0.2, s) * (1.0 - smoothstep(0.65 * L, 0.85 * L, s));
      let core = exp(-4.0 * q2);
      let hot = 0.22 + 5.5 * exp(-s / 1.1);
      // shock diamonds in air (spacing ~ the exit's size)
      let dia = 1.0 + 0.9 * air * (0.5 + 0.5 * cos(6.2832 * s / (1.6 * J.a.y + 0.5))) * exp(-s / (0.3 * L));
      let halo = 0.02 * exp(-1.2 * q2);
      dens = (core * hot * dia * fl + halo) * fall;
      col = mix(vec3f(0.22, 0.38, 1.0), vec3f(0.85, 0.93, 1.0), clamp(core * hot * 0.3, 0.0, 1.0));
    } else {
      let fall = exp(-s / (0.3 * L)) * smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(0.65 * L, 0.85 * L, s));
      dens = (exp(-2.5 * q2) * fl + 0.1 * exp(-1.2 * q2)) * fall;
      col = vec3f(1.0, 0.97, 0.93);
    }
    sum += col * (dens * dt);
  }
  let gain = select(select(2.0, 0.8, main) * J.p.w, 1.2, J.d.w > 1.5);
  // (J3-2: a flame's light dimmed by the air between it and the eye — an emission: its transmittance alone)
  return shipAir((S.model * vec4f(in.q, 1.0)).xyz, vec4f(sum * gain * S.jet.y, 0.0));
}

// ------------------------------------------------------------------------------------ re-entry
// Drawn in the plumes' pass (additive, display-referred, at half resolution): the hull glowing hot (a
// black body at the skin's temperatures — the faces to the flow the hottest), and around the craft the
// shock layer and its wake, marched through: a bow shock standing off before the body (a paraboloid
// about the flow), the hot gas between it and the body, brightest at the stagnation point, the ionized
// wake streaming behind, turbulent; near Mach 1 in dense air, a vapour cone. The march ends at the hull
// (its distance drawn first): nothing is seen through it.

/** A black body's colour (linear rgb, normalized), 800 … 12 000 K (Tanner Helland's fit of the locus). */
fn blackbody(T: f32) -> vec3f {
  let t = T / 100.0;
  var r = 1.0;
  var g: f32;
  var b: f32;
  if (t <= 66.0) { g = 0.39008157 * log(t) - 0.63184144; }
  else {
    r = 1.29293618 * pow(t - 60.0, -0.1332047592);
    g = 1.12989086 * pow(t - 60.0, -0.0755148492);
  }
  if (t >= 66.0) { b = 1.0; } else if (t <= 19.0) { b = 0.0; } else { b = 0.54320678 * log(t - 10.0) - 1.19625408; }
  return pow(clamp(vec3f(r, g, b), vec3f(0.0), vec3f(1.0)), vec3f(2.2));
}

/** The skin's glow at a temperature (display-referred): nothing below ~700 K, dull red, then orange,
 *  yellow-white — the visible part of σT⁴ climbing steeply. */
fn skinGlow(T: f32) -> vec3f {
  let k = max(T - 700.0, 0.0) / 900.0;
  return blackbody(max(T, 800.0)) * (0.35 * k * k * k);
}

struct GOut {
  @builtin(position) @invariant clip: vec4f,
  @location(0) n: vec3f,
  @location(1) q: vec3f,
};

@vertex
fn glowVs(v: VIn) -> GOut {
  var o: GOut;
  let q = flownPos(v);
  o.clip = projectFull((S.model * vec4f(q, 1.0)).xyz);
  o.n = select(v.nrm, (jetMap(v, 0u) * vec4f(v.nrm, 0.0)).xyz, isJet(v.mat));
  o.q = q;
  return o;
}

@fragment
fn glowFs(in: GOut) -> @location(0) vec4f {
  let n = normalize(in.n);
  // the faces to the flow at the skin's hottest (the shield where it faces it, else the bare hull),
  // the lee about half as hot (a twentieth of the flux: T ∝ q^¼); the tiles' and panels' small
  // differences, the hot spots of the flow wandering
  let wind = dot(n, S.re0.xyz);
  let Tw = max(S.re1.x, S.re1.y);
  let nz = vnoise(in.q * 1.7) * 0.6 + vnoise(in.q * 5.3 + vec3f(0.0, 0.0, S.re5.w * 0.7)) * 0.4;
  let T = mix(0.5 * Tw, Tw, smoothstep(-0.2, 0.85, wind)) * (0.94 + 0.1 * nz);
  return vec4f(skinGlow(T) * S.jet.y, 0.0);
}

// the hull's distance from the camera at the plumes' resolution: where a march through the plasma ends
struct DistOut {
  @builtin(position) clip: vec4f,
  @location(0) p: vec3f,
};

@vertex
fn distVs(v: VIn, @builtin(instance_index) ii: u32) -> DistOut {
  var o: DistOut;
  o.p = (inst[ii].model * vec4f(shipPos(v, ii), 1.0)).xyz;
  o.clip = projectFull(o.p);
  return o;
}

@fragment
fn distFs(in: DistOut) -> @location(0) vec4f {
  return vec4f(length(in.p), 0.0, 0.0, 1.0);
}

@group(0) @binding(18) var hullDist: texture_2d<f32>;

/** The flow's frame (ship frame): two axes across it, the motion. */
fn flowBasis() -> mat3x3f {
  let a = S.re0.xyz;
  let h = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(a.y) > 0.9);
  let b1 = normalize(cross(a, h));
  return mat3x3f(b1, cross(a, b1), a);
}

/** The box about the shock and the wake (flow frame): half-width across, the back and the front. */
fn sheathBox() -> vec3f {
  let Rp = S.re4.z;
  return vec3f(max(1.9 * Rp, 0.6 * Rp + 0.08 * S.re4.w) + 1.0, S.re4.y - 1.3 * S.re4.w, S.re4.x + 0.5 * Rp + 0.5);
}

struct SOut {
  @builtin(position) clip: vec4f,
  @location(0) q: vec3f, // ship frame
};

@vertex
fn sheathVs(@builtin(vertex_index) vi: u32) -> SOut {
  let B = flowBasis();
  let bx = sheathBox();
  let c = CUBE[vi];
  let l = vec3f(select(-bx.x, bx.x, (c & 1u) != 0u), select(-bx.x, bx.x, (c & 2u) != 0u), select(bx.y, bx.z, (c & 4u) != 0u));
  var o: SOut;
  o.q = S.re5.xyz + B * l;
  o.clip = projectFull((S.model * vec4f(o.q, 1.0)).xyz);
  return o;
}

/** The plasma's and the vapour's emission at a point of the flow frame (relative to the body's centre). */
fn sheathAt(l: vec3f, tm: f32) -> vec3f {
  let Rp = S.re4.z;
  let sf = S.re4.x;
  let sb = S.re4.y;
  let Lw = S.re4.w;
  let s = l.z;
  let rho = length(l.xy);
  let lev = S.re0.w;
  var e = vec3f(0.0);
  if (lev > 0.0) {
    // the bow shock: a paraboloid standing off the body's front; the hot gas just behind it, thin,
    // brightest at the stagnation point, the outer gas redder (N₂⁺, O), the core whiter
    let Rs = 1.35 * Rp;
    let d = sf + 0.12 * Rp - rho * rho / (2.0 * Rs) - s;
    let axis = exp(-rho * rho / (0.35 * Rp * Rp));
    let side = smoothstep(Rs * 1.35, Rs * 0.55, rho);
    if (d > -0.08 * Rp && side > 0.0) {
      let nz = vnoise(vec3f(l.xy * (2.2 / Rp), l.z * (0.8 / Rp) + tm * 4.0)) * 0.55 + vnoise(vec3f(l.xy * (6.0 / Rp), l.z * (2.0 / Rp) + tm * 9.0)) * 0.45;
      let rim = exp(-pow(d / (0.05 * Rp), 2.0));
      let layer = select(0.0, exp(-d / (0.3 * Rp)), d > 0.0);
      let a = (1.1 * rim + layer * (0.45 + 0.9 * nz)) * (0.6 + 3.0 * axis) * side;
      e += mix(S.re2.rgb * vec3f(1.0, 0.85, 0.75), vec3f(1.0, 0.82, 0.6), clamp(axis * 1.2, 0.0, 0.9)) * a;
    }
    // the wake: ionized gas streaming behind in streaks, narrowing, flickering
    let back = sb - s;
    if (back > -0.5 * Rp) {
      let rw = Rp * (0.5 + 0.05 * max(back, 0.0) / Rp);
      let core = exp(-rho * rho / (rw * rw));
      let fade = exp(-max(back, 0.0) / Lw) * smoothstep(0.2 * Rp, 2.5 * Rp, back);
      // (streaks: a noise stretched along the flow, drifting back)
      let st = vnoise(vec3f(l.xy * (3.0 / Rp), l.z * (0.18 / Rp) + tm * 1.6));
      let st2 = vnoise(vec3f(l.xy * (7.0 / Rp), l.z * (0.35 / Rp) + tm * 3.1));
      e += S.re2.rgb * vec3f(1.0, 0.75, 0.95) * (0.32 * core * fade * (0.1 + 2.2 * pow(st, 4.0) + 0.8 * pow(st2, 3.0)));
    }
    e *= lev * lev * 1.1;
  }
  // the vapour cone: near Mach 1 in dense air, a white shell flaring from the body's widest point
  let M = S.re1.z;
  let vk = (1.0 - smoothstep(0.03, 0.12, abs(M - 0.99))) * smoothstep(0.2, 0.5, S.re1.w);
  if (vk > 0.0) {
    let mid = 0.5 * (sf + sb);
    let aft = mid - s;
    let r = Rp * (0.9 + 0.5 * max(aft, 0.0) / Rp);
    let shell = exp(-pow((rho - r) / (0.25 * Rp), 2.0)) * exp(-max(aft, 0.0) / (1.4 * Rp)) * smoothstep(-0.4 * Rp, 0.2 * Rp, aft);
    e += vec3f(0.9, 0.93, 1.0) * (0.12 * vk * shell * (0.6 + 0.4 * vnoise(l * (3.0 / Rp))));
  }
  return e;
}

/**
 * The Shuttle's shock layer (PLAN-NAVETTE N13) at a point of its own frame: belly first, forty degrees up, its shock lies along the tiles —
 * half a metre off the nose, two metres and more by the tail —, the gas glowing between; past the leading edges it is carried on by the flow
 * and streams up behind them in two veils that fade.
 */
fn shuttleShock(q: vec3f, u: vec3f, tm: f32) -> vec3f {
  let lev = S.re0.w;
  // (followed up the flow to the belly's plane: where that gas came from, how far back)
  let belly = 0.35 + 0.05 * abs(q.x);
  let up = max(-u.y, 0.15);
  let off = q.y - belly;
  let past = max(off, 0.0) / up;
  let p = q + u * past;
  // (the plan's half-width there: the nose, the body, the glove, the wing — off assets/shuttle/orbiter.bin; the tail)
  let z = p.z;
  var W = select(2.7 * sqrt(clamp((19.0 - z) / 7.0, 0.0, 1.0)), 2.7 + (8.5 - z) * 0.312, z < 8.5);
  W = select(W, 5.6 + (-0.8 - z) * 0.88, z < -0.8);
  W = mix(3.2, min(W, 11.9), smoothstep(-13.2, -11.6, z));
  let e = max(abs(p.x) - W, max(z - 19.0, -17.4 - z));
  let s = clamp(19.0 - z, 0.0, 37.0);
  let thick = 0.55 + 0.055 * s;
  let nz = vnoise(vec3f(p.x * 0.55, p.z * 0.4 + tm * 5.0, p.y * 0.5)) * 0.6 + vnoise(vec3f(p.x * 1.7, p.z * 1.1 + tm * 11.0, 3.0)) * 0.4;
  // (hottest under the nose and off the leading edges)
  let hot = exp(-s / 9.0) + 0.4 * exp(-pow(e / 1.1, 2.0)) * smoothstep(-12.0, -6.0, z);
  let r = length(vec2f(max(e, 0.0), min(off, 0.0)));
  var a = exp(-pow(r / thick, 2.0) * 1.4) * (0.35 + 0.35 * nz + 0.9 * hot);
  var wash = 0.0;
  if (off > 0.0) {
    // (over the wing and the body: nothing but what left the edges)
    let veil = exp(-pow((e - 0.12 * past) / (0.55 + 0.1 * past), 2.0));
    a = a * smoothstep(0.0, 0.8, e) * exp(-pow(off / 0.45, 2.0)) + veil * exp(-past / 7.0) * (0.16 + 0.75 * nz * nz) * smoothstep(-13.5, -8.0, z) * 0.8;
    // (round the nose the hottest of it is swept up before the windshield, in gusts: what the crew sees — a glow that swells and
    // sinks, not one that beats: the whole deck's light went up and down by a third within two frames — 28 Dec 2026, tests/plasma-gust.test.ts)
    let bow = exp(-pow((e - 0.5 - 0.1 * past) / (0.9 + 0.12 * past), 2.0)) * smoothstep(12.0, 17.5, z);
    let gust = vnoise(vec3f(p.x * 0.8 + 7.0, past * 0.22 - tm * 1.5, tm * 0.4)) * 0.65 + vnoise(vec3f(p.x * 2.1, past * 0.5 - tm * 3.0, 4.0)) * 0.35;
    wash = bow * exp(-past / 9.0) * (0.07 + 4.6 * pow(gust, 3.0)) * (0.35 + 2.4 * S.re3.x);
  }
  let c = mix(S.re2.rgb * vec3f(1.0, 0.8, 0.72), vec3f(1.0, 0.74, 0.5), clamp(hot * 0.7, 0.0, 0.85));
  return (c * a + vec3f(1.0, 0.36, 0.13) * wash) * (lev * lev * 3.4);
}

@fragment
fn sheathFs(in: SOut) -> @location(0) vec4f {
  let B = flowBasis();
  let R = mat3x3f(S.model[0].xyz, S.model[1].xyz, S.model[2].xyz);
  let cam = -(transpose(R) * S.model[3].xyz);
  let rw = normalize(in.q - cam);
  // (the ray in the flow frame, from the body's centre)
  let o = transpose(B) * (cam - S.re5.xyz);
  let r = transpose(B) * rw;
  let bx = sheathBox();
  let lo = vec3f(-bx.x, -bx.x, bx.y);
  let hi = vec3f(bx.x, bx.x, bx.z);
  let inv = 1.0 / select(r, vec3f(1e-6), abs(r) < vec3f(1e-6));
  let t0 = (lo - o) * inv;
  let t1 = (hi - o) * inv;
  let tn = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), max(min(t0.z, t1.z), 0.0));
  // (drawn by its back faces, wherever the camera is: the march from where the ray enters, or the
  // camera, to where it leaves — or meets the hull)
  let hd = textureLoad(hullDist, vec2i(in.clip.xy), 0).r;
  let tf = min(min(min(max(t0.x, t1.x), max(t0.y, t1.y)), max(t0.z, t1.z)), hd);
  if (tf <= tn) { discard; }
  // (the Shuttle's: a layer a metre or two deep, its own shape; the wake after it, as any craft's)
  let own = S.re2.w > 0.5;
  let N = select(20, 24, own);
  let dt = (tf - tn) / f32(N);
  let jit = fract(52.9829189 * fract(dot(in.clip.xy, vec2f(0.06711056, 0.00583715))));
  let tm = S.re5.w;
  var sum = vec3f(0.0);
  if (own && S.re0.w > 0.0) {
    // (the layer under the belly has its own steps, between its two planes: a metre or two deep, the others passed over it)
    let sy = select(rw.y, 1e-5, abs(rw.y) < 1e-5);
    let ya = (1.6 - cam.y) / sy;
    let yb = (-4.2 - cam.y) / sy;
    let la = max(min(ya, yb), tn);
    let lb = min(max(ya, yb), tf);
    if (lb > la) {
      let dl = (lb - la) / 20.0;
      for (var i = 0; i < 20; i++) { sum += shuttleShock(cam + rw * (la + (f32(i) + jit) * dl), S.re0.xyz, tm) * dl * 1.6; }
    }
  }
  for (var i = 0; i < N; i++) {
    let t = tn + (f32(i) + jit) * dt;
    let l = o + r * t;
    if (own && S.re0.w > 0.0) {
      let q = cam + rw * t;
      if (q.y > 1.6) { sum += shuttleShock(q, S.re0.xyz, tm) * dt * 1.6; }
      if (l.z > S.re4.y - 0.5 * S.re4.z) { continue; }
    }
    sum += sheathAt(l, tm) * dt;
  }
  // (inside the plasma — a camera under the belly — the glow saturates softly rather than blowing out)
  let g = sum / max(S.re4.z, 0.5);
  return vec4f(1.8 * (1.0 - exp(-g / 1.8)) * S.jet.y, 0.0);
}

// ------------------------------------------------------------------------------------ contrails
// The condensation trails (contrails.ts): each segment a ribbon facing the camera, as wide as the trail
// is there; across it the optical depth of a round tube (a soft profile), puffs along it fixed in the
// air. Ice scatters the light it gets — the key light's, strongly forward (the trail bright between the
// camera and the star), and the sky's —: the colour added, the coverage (1 − transmittance) in alpha (the
// display dims what is behind by it). Hidden by the hull (the depth) and by what the traced image holds
// nearer (the ground, a mountain); fading into the distance's haze.

struct Seg {
  a: vec4f, // end a (ship frame), its width [m]
  b: vec4f,
  k: vec4f, // optical depths at a and b, distances along the trail [m]
  m: vec4f, // kind (0 an engine's, 1 a wingtip's, 2 a wing's vapour sheet, 3 a fighter's wingtip thread, 4 a missile's smoke,
            // 5 a flare's, 6 a chaff bundle's cloud, 7 a wet runway's spray, 8 a tyre's smoke, 9 an airliner's wing's
            // veil, 10 a burning engine's, 11 a distress signal's puffs, 12 a short burst's — contrails.ts TrailKind); yzw a sheet's span (ship frame; zero: the ribbon turned to the eye)
};
@group(0) @binding(19) var<storage, read> segs: array<Seg>;

struct TOut {
  @builtin(position) clip: vec4f,
  @location(0) p: vec3f, // camera frame
  @location(1) v: f32,   // across: −1 … 1
  @location(2) tau: f32,
  @location(3) s: f32,
  @location(4) @interpolate(flat) kind: f32,
};

@vertex
fn trailVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> TOut {
  let G = segs[ii];
  let pa = (S.model * vec4f(G.a.xyz, 1.0)).xyz;
  let pb = (S.model * vec4f(G.b.xyz, 1.0)).xyz;
  let E = array<f32, 6>(0.0, 1.0, 0.0, 0.0, 1.0, 1.0);
  let SD = array<f32, 6>(-1.0, -1.0, 1.0, 1.0, -1.0, 1.0);
  let e = E[vi];
  let sd = SD[vi];
  let p = mix(pa, pb, e);
  // (the ribbon's side: across the segment and the line of sight; along it, any)
  var d = pb - pa;
  if (dot(d, d) < 1e-8) { d = vec3f(0.0, 0.0, 1.0); }
  var side = cross(normalize(d), normalize(p));
  if (dot(side, side) < 1e-8) { side = cross(normalize(d), vec3f(0.0, 1.0, 0.0)); }
  // (a sheet — a wing's vapour —: laid along its span, in the wing's plane, not turned to the eye; seen edge-on, a line)
  let span = (S.model * vec4f(G.m.yzw, 0.0)).xyz;
  if (dot(span, span) > 0.25) {
    let sp = span - normalize(d) * dot(span, normalize(d));
    if (dot(sp, sp) > 1e-6) { side = sp; }
  }
  side = normalize(side);
  let w = mix(G.a.w, G.b.w, e);
  var o: TOut;
  o.p = p + side * (sd * w);
  // (a distress signal's smoke, a short burst's: a puff, turned to the eye)
  if (G.m.x > 10.5) {
    let f = normalize(pa);
    let r = normalize(cross(vec3f(0.0, 1.0, 0.0), f));
    o.p = pa + (r * sd + cross(f, r) * (2.0 * e - 1.0)) * G.a.w;
  }
  o.clip = projectFull(o.p);
  // (the ship's near and far planes hold it and its flames, not kilometres of trail: the depth kept
  // within them — before the camera, still hidden by the hull)
  if (o.clip.w > 0.0) { o.clip.z = clamp(o.clip.z, 1e-6 * o.clip.w, 0.99999 * o.clip.w); }
  o.v = sd;
  o.tau = mix(G.k.x, G.k.y, e);
  o.s = mix(G.k.z, G.k.w, e);
  o.kind = G.m.x;
  return o;
}

const XENON_LIGHT = vec3f(0.94, 0.98, 1.08);
// A puff of a distress signal's orange smoke (contrails.ts PUFFS): a ball eaten by the noise, its lit side towards the star, the rest by
// the sky; `room` how much is before it and the ground [m]: it sinks softly into it.
fn smokePuff(in: TOut, room: f32) -> vec4f {
  let id = floor(in.s / 4.0);
  let q = vec2f(in.v, in.s - 4.0 * id - 1.0);
  let r2 = dot(q, q);
  if (r2 >= 1.0) { discard; }
  let z = sqrt(1.0 - r2);
  let f = normalize(in.p);
  let r = normalize(cross(vec3f(0.0, 1.0, 0.0), f));
  let n = r * q.x + cross(f, r) * q.y - f * z;
  let at = vec3f(q, z) * 1.25 + vec3f(id * 1.37, id * 0.73, id * 2.11);
  let nz = 0.55 * vnoise(at) + 0.29 * vnoise(at * 2.3 + 4.7) + 0.16 * vnoise(at * 5.1 + 1.9);
  let body = smoothstep(0.02, 0.5, 1.0 - sqrt(r2) + 1.5 * (nz - 0.56));
  let tau = in.tau * body * z * smoothstep(0.0, 1.0, room) * smoothstep(1.0, 6.0, length(in.p));
  let a = 1.0 - exp(-tau);
  if (a < 2e-3) { discard; }
  let l = fromProbe(sh[9].xyz);
  let Ek = select(irradiance(l) * sh[9].w * 2.0, sh[11].rgb, sh[11].w > 0.5);
  // (its bumps by the noise too: the light wraps round it, dimmed through its thickness)
  let lit = clamp(0.5 + 0.5 * dot(n, l) + 0.9 * (nz - 0.5), 0.0, 1.0);
  let Ea = 0.5 * (irradiance(n) + irradiance(-n));
  // (its dye; a rocket's burst: white)
  let dye = select(vec3f(0.86, 0.2, 0.03), vec3f(0.8), in.kind > 11.5);
  let L = (dye / PI) * (Ek * (0.05 + 0.19 * lit * lit) + 0.7 * Ea);
  return shipAir(in.p, vec4f(L * S.light.x * a, a));
}
@fragment
fn trailFs(in: TOut) -> @location(0) vec4f {
  // hidden where the traced image holds something nearer (the ground below the trail, a ridge)
  let dist = length(in.p);
  var room = 1e6;
  if (S.img.w > 0.5 && in.p.z > 0.0) {
    let px = vec2f((in.p.x / (in.p.z * S.proj.x) + 1.0) * 0.5, (1.0 - in.p.y / (in.p.z * S.proj.y)) * 0.5) * S.img.xy;
    let q = vec2u(clamp(px, vec2f(0.0), S.img.xy - 1.0));
    // (a runway's spray, a tyre's smoke: lying on the ground — the traced depth's coarse steps would cut them, a
    // margin as deep as they are wide)
    let margin = select(0.0, 8.0, in.kind > 6.5 && in.kind < 8.5);
    let depth = sceneDepth[q.y * u32(S.img.x) + q.x] * S.img.z;
    // Unpublished depth (zero during reconstruction) is not an occluder.
    if (depth > 1.0 && depth < dist - margin) { discard; }
    if (depth > 1.0) { room = depth - dist; }
  }
  if (in.kind > 10.5) { return smokePuff(in, room); }
  // across a round tube: the chord through it, a soft edge; puffs along it (fixed in the air) and
  // ragged edges, the wingtips' a twisting thread
  let x = in.v;
  // (a tube's chord; a sheet's flat, its edges soft — the wing's root and tip)
  let sheet = in.kind > 1.5 && in.kind < 2.5;
  let chord = select(sqrt(max(1.0 - x * x, 0.0)), smoothstep(1.0, 0.45, abs(x)), sheet);
  let tip = in.kind > 0.5;
  // (a vapour sheet's: finer, more ragged — it is torn off the wing in tatters)
  // (a missile's smoke: puffs a dozen metres apart, billowing)
  // (a flare's rope: tight puffs a couple of metres apart; a chaff bundle's cloud: clumps of four)
  var sc = select(45.0, select(select(6.0, 2.2, in.kind > 1.5 && in.kind < 2.5), 12.0, in.kind > 3.5), tip);
  if (in.kind > 4.5) { sc = select(2.0, 4.0, in.kind > 5.5); }
  // (a runway's spray: clumps a metre and a half apart; a tyre's smoke: tight puffs)
  if (in.kind > 6.5) { sc = select(1.6, 1.1, in.kind > 7.5); }
  // (a wing's veil: torn in tatters, as a fighter's sheet)
  if (in.kind > 8.5) { sc = 2.2; }
  // (a burning engine's black smoke — W4 —: billowing puffs, as a missile's)
  if (in.kind > 9.5) { sc = 10.0; }

  let nz = vnoise(vec3f(in.s / sc, x * 1.7, in.kind * 7.3)) * 0.65 + vnoise(vec3f(in.s / (0.3 * sc), x * 4.1, 3.1)) * 0.35;
  let edge = smoothstep(0.0, 0.35, chord - 0.25 * (nz - 0.5));
  var tau = in.tau * chord * edge * (0.55 + 0.9 * nz);
  // (a sheet torn into tatters as it thins: holes opening where the noise is low, more of them as it fades — no hard trailing edge)
  if (sheet) { tau *= smoothstep(0.0, 0.45, nz + 0.35 - 0.9 * (1.0 - min(in.tau / 0.9, 1.0))); }
  // (a ribbon passing through the camera — a chase camera in its own trail — faded, not a wall)
  tau *= smoothstep(1.0, 6.0, dist);
  let a = 1.0 - exp(-tau);
  if (a < 1e-4) { discard; }
  // the light it scatters: the key light (a star) or the probe's dominant one, through a phase strongly
  // forward (Henyey–Greenstein, g 0.6, its mean 1: the trail glowing with the star behind it), and the
  // sky's all round
  let vdir = normalize(-in.p);
  let keyOn = sh[11].w > 0.5;
  let l = fromProbe(sh[9].xyz);
  let Ek = select(irradiance(l) * sh[9].w * 2.0, sh[11].rgb, keyOn);
  let g = 0.6;
  let ct = dot(-l, vdir);
  let hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * ct, 1.5);
  let Ea = 0.5 * (irradiance(vdir) + irradiance(-vdir));
  // (a tyre's smoke: a bluish grey — burnt rubber, a duller scatterer than ice or water)
  // (a burning engine's smoke: soot — it scatters little, the sky seen dark through it — W4)
  let alb = vec3f(select(select(0.85, 0.72, in.kind > 7.5 && in.kind < 8.5), 0.07, in.kind > 9.5));
  let L = (alb / PI) * (Ek * (0.35 + 0.65 * hg) + Ea);
  // (the xenon lights behind a landing Shuttle: its tyres' smoke a white cloud in their beams — display-referred, as on its hull)
  var lamps = 0.0;
  if (S.flood[0].w > 0.0) {
    let R2 = S.flood[0].w * S.flood[0].w;
    for (var i = 1u; i <= u32(S.flood[0].y); i++) {
      let d = in.p - S.flood[i].xyz;
      let d2 = dot(d, d);
      let c = 1.0 + g * g - 2.0 * g * dot(d * inverseSqrt(max(d2, 1.0)), vdir);
      lamps += S.flood[i].w * (0.35 + 0.65 * (1.0 - g * g) / (c * sqrt(c))) * R2 / (d2 + R2);
    }
  }
  let own = 0.07 * alb * XENON_LIGHT * lamps * S.flood[0].x * S.jet.y;
  // (J3-2: the air between it and the eye — the haze of its distance, from the aerial table; was exp(−d / 120 km) on its opacity)
  return shipAir(in.p, vec4f((L * S.light.x + own) * a, a));
}

// ------------------------------------------------------------------------------------ the lamps' glare
// The flown Ranger's lamps (ship-lights.ts — K6) as the eye sees a light at night: a sharp core and a halo,
// a few pixels however far, added with the flames (hidden by the hull — a ray from the eye, ship.ts — and
// by what the traced image holds nearer); a landing light blinding seen from within its beam, faint from
// aside.
// the flown craft's own opaque parts in this image, seen from within (ship.ts « own mask »): lampN.z − 1, lampN.w its corner in it [px]; z 0: none
@group(0) @binding(31) var ownTex: texture_2d<f32>;
struct LOut {
  @location(4) @interpolate(flat) seen: f32, // how much of it the craft's panels let through
  @builtin(position) clip: vec4f,
  @location(0) c: vec3f,  // the lamp, camera frame
  @location(1) uv: vec2f, // across the glare: −1 … 1
  @location(2) @interpolate(flat) i: u32,
  @location(3) rpx: f32,  // the glare's radius [px]
};

@vertex
fn lampVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LOut {
  // (the lamps first, then the glares from their own slots on)
  let si = select(16u + ii - u32(S.lampN.x), ii, ii < u32(S.lampN.x));
  let L = S.lamp[3u * si];
  let glare = S.lamp[3u * si + 2u].w < -2.5;
  let c = select((S.model * vec4f(L.xyz, 1.0)).xyz, L.xyz, glare);
  let CX = array<f32, 6>(-1.0, 1.0, -1.0, -1.0, 1.0, 1.0);
  let CY = array<f32, 6>(-1.0, -1.0, 1.0, 1.0, -1.0, 1.0);
  // (a pixel's size there; the glare 20 cm — a landing light's 35 — or 12 px, whichever is more: close by,
  // the lens itself shows on the hull)
  let mpx = 2.0 * max(c.z, 0.05) * S.proj.y / max(S.img.y, 1.0);
  // (a glare: its own size, or 16 px — a flare a burning star at any range)
  let r = select(max(select(0.2, 0.35, S.lamp[3u * si + 2u].w > -1.5), 12.0 * mpx), max(L.w, select(16.0, 7.0, S.lamp[3u * si + 2u].w < -3.5) * mpx), glare);
  var o: LOut;
  // (hidden where the traced image holds something nearer — the lamp's own pixel, read here, once a corner:
  // read by each of the glare's fragments it cost 5 ms; a depth not traced yet — the image starting over as
  // the view moves: 0 — hides nothing)
  o.seen = 1.0;
  let px = vec2f((c.x / (c.z * S.proj.x) + 1.0) * 0.5, (1.0 - c.y / (c.z * S.proj.y)) * 0.5) * S.img.xy;
  if (glare && S.lampN.z > 0.5 && c.z > 0.0) {
    // (its middle and four points about it: fading behind a window's frame, gone behind a panel)
    let D = vec2i(textureDimensions(ownTex));
    var hid = 0.0;
    for (var k = 0; k < 5; k++) {
      let at = vec2f(select(0.0, f32(2 * (k & 1) - 1), k < 4), select(0.0, f32((k & 2) - 1), k < 4)) * 2.5;
      let q = vec2i(px - vec2f(S.lampN.z - 1.0, S.lampN.w) + at);
      if (all(q >= vec2i(0)) && all(q < D)) { hid += textureLoad(ownTex, q, 0).r; }
    }
    o.seen = 1.0 - hid / 5.0;
    if (o.seen < 0.05) {
      o.clip = vec4f(0.0, 0.0, 2.0, 1.0);
      return o;
    }
  }
  if (S.img.w > 0.5 && c.z > 0.0) {
    let q = vec2u(clamp(px, vec2f(0.0), S.img.xy - 1.0));
    let dt = sceneDepth[q.y * u32(S.img.x) + q.x] * S.img.z;
    if (dt > 1.0 && dt < length(c) - 0.5) {
      o.clip = vec4f(0.0, 0.0, 2.0, 1.0);
      return o;
    }
  }
  // (brought 15 cm towards the eye: its own lens does not hide it)
  let p = c - normalize(c) * 0.15 + vec3f(CX[vi], CY[vi], 0.0) * r;
  o.clip = projectFull(p);
  if (o.clip.w > 0.0) { o.clip.z = clamp(o.clip.z, 1e-6 * o.clip.w, 0.99999 * o.clip.w); }
  o.c = c;
  o.uv = vec2f(CX[vi], CY[vi]);
  o.i = si;
  o.rpx = r / mpx;
  return o;
}

@fragment
fn lampFs(in: LOut) -> @location(0) vec4f {
  let c = in.c;
  if (c.z <= 0.0) { discard; }
  let d = length(in.uv);
  if (d >= 1.0) { discard; }
  let dp = d * in.rpx;
  // (a core of two or three pixels — drawn at half the image's resolution —, a halo round it; a beam's light
  // seen from within it)
  var g = exp(-dp * dp / 12.5) + 0.25 * exp(-4.0 * d);
  let B = S.lamp[3u * in.i + 2u];
  if (B.w > -1.5) {
    let ca = dot(normalize((S.model * vec4f(B.xyz, 0.0)).xyz), normalize(-c));
    g *= 0.06 + 4.0 * smoothstep(B.w - 0.2, 1.0, ca);
  }
  // (J3-2: the glare dimmed by the air between the lamp and the eye)
  return shipAir(in.c, vec4f(S.lamp[3u * in.i + 1u].rgb * g * in.seen * (1.0 - smoothstep(0.7, 1.0, d)) * S.jet.y, 0.0));
}

// ------------------------------------------------------------------------------------ composite
@group(0) @binding(0) var shipTex: texture_2d<f32>;

@vertex
fn compVs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let uv = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  return vec4f(uv * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn compFs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let c = textureLoad(shipTex, vec2i(pos.xy), 0);
  // (the resolve's mean of c / (1 + L) over the covered samples, undone: c' / (1 − L'), premultiplied
  // by the coverage again)
  if (c.a <= 0.0) { return vec4f(0.0); }
  let m = c.rgb / c.a;
  let h = m / max(1.0 - dot(m, vec3f(0.2126, 0.7152, 0.0722)), 1.0 / 60000.0);
  return vec4f(min(h, vec3f(60000.0)) * c.a, c.a); // premultiplied (MSAA-resolved coverage)
}

// ------------------------------------------------------------------------------------ the cabin
// The Ranger's cockpit (materials 60–72: scripts/build-cockpit.ts), its own pipeline: the cabin fills the
// view from inside — a lean shader (no hull plating, no maps, no thrusters, no traced reflections). Its
// screens show the telemetry drawn in a texture (ui/cockpitscreens.ts: 4 × 2 slots); its glass, the
// outside seen through it, in a blended pass.
@group(0) @binding(17) var screenTex: texture_2d<f32>;

fn glyph(p: vec2f, seed: f32) -> f32 {
  // a 3 × 5 cell block of "characters": lit cells by a hash — text, from afar
  let cell = floor(p * vec2f(3.0, 5.0));
  return step(0.45, hash3(vec3i(vec2i(cell), i32(seed * 977.0))));
}


// a 4-tap shadow (the cabin's sun patches)
fn shadowCabin(p: vec3f, ng: vec3f, l: vec3f) -> f32 {
  let q = lightClip(p + ng * 0.05 + l * 0.02);
  let uv = vec2f(0.5 + 0.5 * q.x, 0.5 - 0.5 * q.y);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  let texel = 1.0 / vec2f(textureDimensions(shadowTex));
  var sum = 0.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2f(select(-1.0, 1.0, (i & 1) == 1), select(-1.0, 1.0, (i & 2) == 2)) * 1.2;
    sum += textureSampleCompareLevel(shadowTex, shadowSamp, vec2f(uv.x * 0.5, uv.y) + o * texel, q.z - 0.0015);
  }
  return sum * 0.25;
}

@fragment
fn fsCabin(in: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  return cabinShade(fineIn(in), front, false);
}

// the glass (71): see-through, the lamps' highlights over the view (blended, premultiplied)
@fragment
fn fsCabinGlass(in: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  return cabinShade(in, front, true);
}

fn cabinShade(in: VOut, front: bool, glassPass: bool) -> vec4f {
  let part = u32(in.mat + 0.5);
  if ((part == 71u) != glassPass) { discard; }
  let model = inst[in.ii].model;
  if (glassPass) {
    // the glass, the short way: its Fresnel, the lamps' highlights on it, the outside seen through it
    let gn = normalize(in.n) * select(-1.0, 1.0, front);
    let gv = normalize(-in.p);
    let gnv = clamp(dot(gn, gv), 1e-4, 1.0);
    let F = 0.04 + 0.96 * pow(1.0 - gnv, 5.0);
    let lampsG = array<vec3f, 4>(vec3f(0.0, 2.1, -3.2), vec3f(0.0, 2.15, -0.3), vec3f(0.85, 2.05, 2.4), vec3f(-0.85, 2.05, 2.4));
    var hl = 0.0;
    for (var i = 0; i < 4; i++) {
      let L = (model * vec4f(lampsG[i], 1.0)).xyz - in.p;
      let d2 = dot(L, L);
      let hv = normalize(L * inverseSqrt(d2) + gv);
      hl += pow(clamp(dot(gn, hv), 0.0, 1.0), 400.0) * 60.0 / (d2 + 0.25);
    }
    let og = mix(vec3f(0.85, 0.93, 1.0), vec3f(1.4, 0.16, 0.05), S.cab.y) * (hl * S.cab.x * F + 0.02 * F) * S.jet.y;
    let a = clamp(0.02 + 0.9 * F, 0.0, 1.0);
    return vec4f(og / (1.0 + dot(og, vec3f(0.2126, 0.7152, 0.0722))), a);
  }
  let side = select(-1.0, 1.0, front);
  let ng = normalize(in.n) * side;
  let qn = normalize(in.qn) * side;
  let fw = max(length(fwidth(in.q)), 1e-5);
  // the screens' picture: its slot in the texture (the display the build gave it, by where it is), the
  // derivatives taken here
  let k = floor(in.uv.x * 0.5);
  // (the model's screen UVs: the picture upside down)
  let su = vec2f(in.uv.x - 2.0 * k, in.uv.y);
  let slot = u32(k + 0.5) % 8u;
  let auv = (vec2f(f32(slot % 4u), f32(slot / 4u)) + vec2f(0.02) + su * 0.96) / vec2f(4.0, 2.0);
  // (its maps a level finer while the upsampling puts it together — fineIn)
  let fine = select(1.0, S.pcd1.w, S.pcd1.z > 0.5 && in.ii == 0u);
  let gx = dpdx(auv) * fine;
  let gy = dpdy(auv) * fine;
  // a control's placard: its cell (the derivatives here, in uniform control flow)
  let ci = f32(ctlIndex(in.uv));
  let fu = clamp((in.uv.x - ci) / 0.9, 0.0, 1.0);
  let fv = clamp((in.uv.y - floor(in.uv.y + 0.002)) / 0.9, 0.0, 1.0);
  let puv = (vec2f(ci % 4.0, floor(ci / 4.0)) + vec2f(fu, 1.0 - fv)) / vec2f(4.0, 8.0);
  let legend = select(0.0, textureSampleGrad(placardTex, linSamp, puv, dpdx(puv) * fine, dpdy(puv) * fine).a, part == 73u);
  // relief on the dominant plane
  let aq = abs(qn);
  let w = select(select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), aq.y >= aq.z), vec3f(1.0, 0.0, 0.0), aq.x >= aq.y && aq.x >= aq.z);
  let c = w.x * in.q.zy + w.y * in.q.xz + w.z * in.q.xy;
  let e = max(0.5 * fw, 0.0015);
  let hc = cabinHeight(part, c, fw);
  let gc = (vec2f(cabinHeight(part, c + vec2f(e, 0.0), fw), cabinHeight(part, c + vec2f(0.0, e), fw)) - hc) / e;
  var gr = w.x * vec3f(0.0, gc.y, gc.x) + w.y * vec3f(gc.x, 0.0, gc.y) + w.z * vec3f(gc.x, gc.y, 0.0);
  gr -= dot(gr, qn) * qn;
  let n = normalize((model * vec4f(normalize(qn - gr), 0.0)).xyz);
  // the material
  let grime = vnoise(in.q * 1.3) * 0.55 + 0.25;
  var albedo = vec3f(0.5);
  var metal = 0.0;
  var rough = 0.6;
  var coat = 0.0;
  var emit = vec3f(0.0);
  switch part {
    // the cockpit (each part's tone varied by its hash; the small parts on the consoles: switches, some
    // of them lit)
    case 60u: { albedo = vec3f(0.07, 0.075, 0.085) * (1.0 - 0.3 * grime); metal = 0.6; rough = 0.42 + 0.25 * grime; coat = 0.0; }
    case 61u, 70u: { albedo = vec3f(0.6, 0.62, 0.64) * (0.9 + 0.2 * fract(in.uv.y)) * (1.0 - 0.12 * grime); metal = 0.0; rough = 0.85; coat = 0.0; }
    case 62u: {
      // the consoles: charcoal, their panels' markings silk-screened light grey (labels, lines), the small
      // parts — switches — a little lighter
      let small = floor(in.uv.y) < 4.0;
      // (labels: a line of small text — 3 × 5-cell characters, 4 mm — in one cell of eight on a 6 × 2.5 cm
      // grid; a rule every 20 cm; faded out where a pixel spans them. Solid light strips read as white
      // rectangles all over the consoles: the user's report, K1)
      let gc = c / vec2f(0.06, 0.025);
      let fc = fract(gc);
      let hc = hash3(vec3i(vec2i(floor(gc)), 3));
      let fadeL = clamp(0.0015 / (1.5 * fw) - 0.35, 0.0, 1.0);
      let strip = step(0.87, hc) * step(0.1, fc.x) * step(fc.x, 0.25 + 0.6 * fract(hc * 13.0)) * step(0.4, fc.y) * step(fc.y, 0.6);
      let ch = vec2f(fc.x * 15.0, (fc.y - 0.4) / 0.2);
      let lab = strip * glyph(fract(ch) * vec2f(1.25, 1.0), hc + floor(ch.x) * 0.37) * step(fract(ch.x), 0.8) * fadeL;
      let ruled = (1.0 - smoothstep(0.0, 0.0008, abs(fract(c.y * 5.0 + 0.5) - 0.5) / 5.0)) * fadeL;
      albedo = select(vec3f(0.03, 0.033, 0.036) * (0.85 + 0.3 * fract(in.uv.y)), vec3f(0.07, 0.072, 0.075), small);
      albedo = mix(albedo, vec3f(0.3), clamp(lab * 0.7 + ruled * 0.2, 0.0, 1.0) * select(1.0, 0.0, small));
      metal = 0.0; rough = 0.55 + 0.15 * grime; coat = 0.1 * coat;
    }
    case 63u: { albedo = vec3f(0.04, 0.045, 0.055) * (0.85 + 0.3 * fract(in.uv.y)); metal = 0.0; rough = 0.92; coat = 0.0; }
    case 64u: { albedo = vec3f(0.8, 0.8, 0.78) * (1.0 - 0.08 * grime); metal = 0.0; rough = 0.22; coat = 0.6 * coat; }
    case 65u: { albedo = vec3f(0.37, 0.34, 0.26) * (0.85 + 0.3 * fract(in.uv.y)) * (1.0 - 0.2 * grime); metal = 0.0; rough = 0.95; coat = 0.0; }
    case 66u: {
      // brushed aluminium: streaks along the part's longest axis (the noise stretched)
      let st = vnoise(in.q * vec3f(3.0, 3.0, 3.0) + vec3f(0.0, 0.0, in.q.x * 80.0));
      albedo = ALUMINIUM * (0.92 + 0.08 * st); metal = 1.0; rough = 0.24 + 0.14 * st + 0.1 * grime; coat = 0.0;
    }
    case 67u: { albedo = vec3f(0.03, 0.032, 0.035); metal = 0.2; rough = 0.45; coat = 0.0; }
    case 68u: { albedo = vec3f(0.008); metal = 0.0; rough = 0.35; coat = 0.0; }
    case 69u: { albedo = vec3f(0.16, 0.16, 0.17) * (1.0 - 0.2 * grime); metal = 0.75; rough = 0.38 + 0.2 * grime; coat = 0.0; }
    case 72u: { albedo = vec3f(0.025); metal = 0.0; rough = 0.62; coat = 0.0; }
    // the controls (73): their bases charcoal, the arms brushed steel, the knobs white, the caps lit
    case 73u: {
      let kp = ctlPart(in.uv);
      let L = K.pose[ctlIndex(in.uv) * 4u + 3u];
      switch kp {
        case 0u: { albedo = vec3f(0.035, 0.037, 0.04); metal = 0.0; rough = 0.5; }
        case 1u: { albedo = STEEL; metal = 1.0; rough = 0.3; }
        case 2u: {
          // (a knob: white — the gear's wheel lit red from within while the gear moves)
          albedo = vec3f(0.75, 0.75, 0.72) * (1.0 - 0.6 * max(max(L.r, L.g), L.b)); metal = 0.0; rough = 0.4;
          emit = L.rgb * 1.4;
        }
        case 3u: {
          // (a cap: frosted dark glass, its legend lit by the lamp behind it — faintly when off, so it reads)
          albedo = vec3f(0.025) + L.rgb * 0.05; metal = 0.0; rough = 0.3;
          let on = max(max(L.r, L.g), L.b);
          emit = L.rgb * (0.25 + 0.75 * legend) + vec3f(0.5, 0.52, 0.55) * legend * 0.06 * (1.0 - on);
        }
        default: {
          // (a placard: silk-screened light grey on the panel's charcoal)
          albedo = mix(vec3f(0.03, 0.032, 0.035), vec3f(0.55, 0.56, 0.57), legend); metal = 0.0; rough = 0.6;
        }
      }
      // (under the pointer: a cool glow on what the hand takes — the knob, the cap, the arm; the base not)
      emit += vec3f(0.18, 0.4, 0.6) * L.w * select(0.0, select(0.06, 0.12, kp >= 2u), kp >= 1u && kp <= 3u);
      coat = 0.0;
    }
    // (the glass: no diffuse light of its own — the lamps' highlights only)
    case 71u: { albedo = vec3f(0.0); metal = 0.0; rough = 0.05; coat = 0.0; }
    default: {}
  }
  let tm = S.dash2.x;
  if (part == 68u) {
    // (the telemetry, drawn: display-referred, as bright whatever the exposure)
    emit = textureSampleGrad(screenTex, linSamp, auv, gx, gy).rgb * 2.4;
  } else if ((part == 62u || part == 66u || part == 69u) && floor(in.uv.y) < 2.5 && fract(in.uv.y) > 0.88) {
    // (the tiniest parts — indicators, one in eight lit —: green, amber, a rare red, a few blinking; a
    // quarter of them lit white read as white rectangles everywhere)
    let hh = fract(in.uv.y);
    let led = select(select(vec3f(0.35, 1.0, 0.5), vec3f(1.0, 0.55, 0.12), hh > 0.93), vec3f(1.0, 0.18, 0.08), hh > 0.97);
    let blink = select(1.0, step(0.5, fract(tm * (0.7 + hh) + hh * 7.0)), hh > 0.975);
    emit = led * 0.8 * blink * (0.5 + 0.5 * clamp(dot(n, normalize(-in.p)), 0.0, 1.0));
    albedo = led * 0.15;
  }
  rough = clamp(rough, 0.04, 1.0);
  let ao = pow(clamp(in.ao, 0.0, 1.0), 0.8);
  // the outside's light: only through the windows — the share of the sky each point sees, baked
  let sky = select(select(clamp(in.uv.x, 0.0, 1.0), 0.2, part == 73u), 1.0, part == 68u);
  let v = normalize(-in.p);
  let nv = clamp(dot(n, v), 1e-4, 1.0);
  let r = reflect(-v, n);
  let f0 = mix(vec3f(0.04), albedo, metal);
  let ab = envAB(rough, nv);
  let fss = f0 * ab.x + ab.y;
  let kd = albedo * (1.0 - metal);
  var col = (envSpec(r, rough) * fss * ao + kd * irradiance(n) / PI * aoBounced(ao, kd)) * sky;
  // the Sun (the key light, or the probe's dominant light) through the windows: its patches
  let dom = vec4f(fromProbe(sh[9].xyz), sh[9].w);
  let keyOn = sh[11].w > 0.5;
  let l = dom.xyz;
  let nl = dot(n, l);
  if (nl > 0.0 && dot(ng, l) > 0.0) {
    let vis = shadowCabin(in.p, ng, l);
    let Ek = select(irradiance(l) * dom.w * 2.0, sh[11].rgb, keyOn);
    let hv = normalize(l + v);
    let nh = clamp(dot(n, hv), 0.0, 1.0);
    let vh = clamp(dot(v, hv), 0.0, 1.0);
    let fk = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
    col += (kd * (1.0 - fk) / PI + ggxSpec(nh, nv, nl, rough, sh[10].w) * fk) * Ek * nl * vis;
  }
  // the lamps: cool lights along the ceiling and over the consoles, a soft fill (display-referred: the
  // cabin as lit whatever the exposure the outside sets)
  let lamps = array<vec3f, 4>(vec3f(0.0, 2.1, -3.2), vec3f(0.0, 2.15, -0.3), vec3f(0.85, 2.05, 2.4), vec3f(-0.85, 2.05, 2.4));
  var cl = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let L = (model * vec4f(lamps[i], 1.0)).xyz - in.p;
    let d2 = dot(L, L);
    let lv = L * inverseSqrt(d2);
    let lnl = max(dot(n, lv), 0.0);
    let hv = normalize(lv + v);
    let spec = pow(clamp(dot(n, hv), 0.0, 1.0), 2.0 / max(rough * rough * rough * rough, 1e-4) - 2.0) * (2.0 / max(rough * rough * rough * rough, 1e-4) + 2.0) / (8.0 * PI);
    cl += (kd / PI + f0 * spec) * lnl / (d2 + 0.25);
  }
  // (their level: the CABIN knob; by night — no direct sunlight on the ship: the Sun set, eclipsed, behind
  // the world — dimmed to a third, the screens' own light then seen; red with the NIGHT switch, which is the
  // night's lighting itself: not dimmed further)
  let Ekey = select(irradiance(l) * dom.w * 2.0, sh[11].rgb, keyOn);
  let day = smoothstep(0.004, 0.06, dot(Ekey, vec3f(0.2126, 0.7152, 0.0722)) * S.light.x);
  let lampCol = mix(vec3f(0.85, 0.93, 1.0), vec3f(1.4, 0.16, 0.05), S.cab.y);
  cl = (cl * 3.5 + kd * 0.14) * lampCol * (S.cab.x * mix(mix(0.3, 1.0, day), 1.0, S.cab.y)) * ao;
  // the screens: lights of their own — each group before the pilots a patch of its displays' mean colour
  // (their radiance as drawn: 2.4 × 2 the picture), lighting what faces it; × 6: the eye adapted to the
  // dim cabin (its lamps' light is display-referred: no exposure opens to the screens' glow)
  if (S.cab.z > 0.5) {
    var cs = vec3f(0.0);
    for (var i = 0u; i < u32(S.cab.w); i++) {
      let sc = S.scr[3u * i];
      let L = (model * vec4f(sc.xyz, 1.0)).xyz - in.p;
      let d2 = dot(L, L);
      let lv = L * inverseSqrt(d2);
      let facing = max(dot((model * vec4f(S.scr[3u * i + 1u].xyz, 0.0)).xyz, -lv), 0.0);
      cs += S.scr[3u * i + 2u].rgb * (sc.w * facing * max(dot(n, lv), 0.0) / (d2 + sc.w));
    }
    cl += kd / PI * cs * 4.8 * 6.0 * ao;
  }
  // re-entry: the plasma's light through the windows, flickering
  let pl = S.re0.w;
  if (pl > 0.0) { cl += kd * S.re2.rgb * (pl * pl * 2.4 * sky * ao * (0.92 + 0.08 * sin(S.re5.w * 7.0 + in.p.x))); }
  let o = col * S.light.x + (emit * 2.0 + cl) * S.jet.y;
  return vec4f(o / (1.0 + dot(o, vec3f(0.2126, 0.7152, 0.0722))), select(1.0, 0.9995, S.pcd1.z > 0.5 && part == 68u));
}

// ------------------------------------------------------------------------------------ the F-35's glass
// ------------------------------------------------------------------------- the A320's windshield, from inside
// (docs/PLAN-A320.md, A13 — src/a320/glass.ts): the rain on the flight deck's windows — beads that sit and are renewed,
// runners carried up and out by the air at speed, down by their weight when parked, a wet film —, the wipers' sweeps
// cleared as the arms pass and wetted again by the rain, the frost; each bead a small lens — the scene behind it
// shifted and inverted, its rim darker, a glint —; a hashed grid on the glass (one cell a layer, no loops).
fn a320H22(p: vec2f) -> vec2f {
  let q = vec2f(dot(p, vec2f(127.1, 311.7)), dot(p, vec2f(269.5, 183.3)));
  return fract(sin(q) * 43758.5453);
}

// One layer of drops on the glass's plane [m]: its cells' size, the drops' motion [m/s] (0: they sit), their share
// of the cells, their life [s] (each cell's drop drawn again after it), how they stretch along their motion: the
// bead's height (0…1) and its slope on the glass's axes.
fn a320Drops(p: vec2f, cell: f32, t: f32, vel: vec2f, dens: f32, life: f32, stretch: f32, seed: f32) -> vec3f {
  let pm = p - vel * t;
  let g = pm / cell;
  let id = floor(g);
  let f = fract(g) - 0.5;
  let h0 = a320H22(id + vec2f(seed, seed * 1.7));
  let ph = t / life + h0.x * 7.0;
  let r = a320H22(id * 1.37 + vec2f(floor(ph) * 3.1 + seed, h0.y * 11.0));
  if (r.x > dens) { return vec3f(0.0); }
  let c = (vec2f(r.y, fract(r.x * 17.3)) - 0.5) * 0.5;
  let rad = mix(0.12, 0.26, fract(r.y * 13.1));
  // (stretched along the motion: a runner an oval, its tail a thin trail behind it)
  let sp = length(vel);
  let u = select(vec2f(0.0, 1.0), vel / max(sp, 1e-5), sp > 1e-4);
  let w = vec2f(u.y, -u.x);
  let d = f - c;
  let e = vec2f(dot(d, w), dot(d, u) / stretch);
  let q = length(e) / rad;
  // (a drop fades in as it lands and out as it is renewed)
  let age = fract(ph);
  let fade = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.85, 1.0, age));
  var hgt = 0.0;
  var gr = vec2f(0.0);
  if (q < 1.0) {
    hgt = sqrt(1.0 - q * q) * fade;
    gr = (w * e.x + u * e.y / stretch) / (rad * max(sqrt(1.0 - q * q), 0.08));
  } else if (stretch > 1.05) {
    // (the trail: behind it, narrow, thin)
    let back = -dot(d, u);
    let across = abs(dot(d, w));
    let tl = rad * stretch * 2.5;
    if (back > 0.0 && back < tl && across < rad * 0.28) {
      hgt = 0.25 * (1.0 - back / tl) * (1.0 - across / (rad * 0.28)) * fade;
      gr = w * sign(dot(d, w)) * 0.6;
    }
  }
  return vec3f(hgt, gr);
}

// How wet a point of the glass is behind one wiper (1: untouched): its pivot, its axis, its blade's rest direction (the
// exterior's rig), its place on its 56° sweep and its rate (100 + its time at rest: parked) — src/a320/glass.ts
// sinceWiped, wetAfter.
fn a320Wiped(q: vec3f, c: vec3f, ax: vec3f, tip: vec3f, pos: f32, rate: f32, rain: f32) -> f32 {
  let d = q - c;
  let dp = d - ax * dot(d, ax);
  let rest = normalize((tip - c) - ax * dot(tip - c, ax));
  var up = normalize(cross(ax, rest));
  if (up.y < 0.0) { up = -up; }
  let rr = length(dp);
  if (rr < 0.18 || rr > 0.86) { return 1.0; }
  let s = atan2(dot(dp, up), dot(dp, rest)) / radians(56.0);
  if (s < -0.015 || s > 1.015) { return 1.0; }
  let sc = clamp(s, 0.0, 1.0);
  var t = 1e6;
  if (rate >= 100.0) {
    t = rate - 100.0 + sc / 3.167;
  } else if (abs(rate) > 1e-3) {
    let ar = abs(rate);
    if (rate > 0.0) { t = select((sc + pos) / ar, (pos - sc) / ar, sc <= pos); } else { t = select((2.0 - sc - pos) / ar, (sc - pos) / ar, sc >= pos); }
  }
  return 1.0 - exp(-t * (0.25 + 2.2 * rain));
}

// The scene behind the glass (screenRefl), its odd texels — not finite, absurdly bright — left out: a bead's or the
// frost's light from it.
fn a320Behind(d: vec3f, a: f32) -> vec4f {
  let sr = screenRefl(d, a);
  let cap = 64.0 / max(S.light.x, 1e-30);
  let ok = all(sr.rgb == sr.rgb) && all(abs(sr.rgb) < vec3f(cap)) && sr.w == sr.w;
  return select(vec4f(0.0), vec4f(max(sr.rgb, vec3f(0.0)), clamp(sr.w, 0.0, 1.0)), ok);
}

// The water and the frost on a window of the flight deck: what to lay over the glass (premultiplied — the scene seen
// through each bead, the frost's white), its cover.
fn a320Wet(in: VOut, gn: vec3f, gv: vec3f) -> vec4f {
  let rain = clamp(S.wg0.x, 0.0, 1.3);
  let t = S.wg0.y;
  let V = S.wg0.z;
  let ice = S.wg0.w;
  let q = in.q;
  let qn = normalize(in.qn);
  // (the glass's own axes: up along it, across it)
  let e2 = normalize(vec3f(0.0, 1.0, 0.0) - qn * qn.y + vec3f(0.0, 1e-4, 0.0));
  let e1 = cross(e2, qn);
  let p = vec2f(dot(q, e1), dot(q, e2));
  // (the wipers: the drops cleared behind them — the captain's on the left, x > 0)
  var wet = 1.0;
  if (rain > 0.0) {
    if (q.x > -0.05) {
      wet = min(wet, a320Wiped(q, vec3f(0.119353, 2.938889, 17.4353), vec3f(-0.330189, -0.661803, -0.673047), vec3f(0.843, 2.984, 16.972), S.wg1.x, S.wg1.z, rain));
    }
    if (q.x < 0.05) {
      wet = min(wet, a320Wiped(q, vec3f(-0.119445, 2.93916, 17.4335), vec3f(0.328484, -0.65815, -0.677449), vec3f(-0.843, 2.984, 16.972), S.wg1.y, S.wg1.w, rain));
    }
  }
  var h = vec3f(0.0);
  if (rain > 0.0 && wet > 0.02) {
    let k = clamp(rain, 0.0, 1.0);
    // (the air's stream: past some 15 m/s the runners go up and out, the beads blown off past 90; parked, down)
    let blow = smoothstep(12.0, 45.0, V);
    let outward = sign(dot(e1, vec3f(q.x, 0.0, 0.0)) + 1e-4);
    let vrun = mix(vec2f(0.0, -0.035), vec2f(0.22 * outward, 1.0) * clamp((V - 10.0) * 0.012, 0.0, 1.4), blow);
    let keep = 1.0 - 0.8 * smoothstep(60.0, 110.0, V);
    let beads = a320Drops(p, 0.0075, t, vec2f(0.0), (0.18 + 0.5 * k) * keep * wet, mix(2.5, 0.8, blow), 1.0, 3.0);
    let runners = a320Drops(p, 0.028, t, vrun, (0.1 + 0.2 * k) * wet * mix(1.0, 0.6, blow), mix(5.0, 1.2, blow), mix(1.2, 1.8, blow), 11.0);
    h = select(beads, runners, runners.x > beads.x);
  }
  // (the bead: the scene behind it bent — inverted at its heart —, its rim darker, a glint of the sky on its top)
  var col = vec3f(0.0);
  var a = 0.0;
  if (h.x > 0.0) {
    let m3 = mat3x3f(S.model[0].xyz, S.model[1].xyz, S.model[2].xyz);
    let bend = (m3 * (e1 * h.y + e2 * h.z)) * 0.035;
    let dir = normalize(-gv - bend);
    // (what the bead shows: the scene bent — out of the traced image, the scene straight behind it, dimmed)
    let sr = a320Behind(dir, 0.002);
    let s0 = a320Behind(-gv, 0.002);
    let behind = mix(s0.rgb * 0.8, sr.rgb, sr.w * s0.w) + (1.0 - s0.w) * irradiance(-gn) / PI * 0.5;
    let rim = 1.0 - 0.6 * smoothstep(0.35, 0.95, 1.0 - h.x);
    let gl = pow(max(dot(normalize(vec2f(h.y, h.z) + vec2f(1e-5)), vec2f(0.25, 0.97)), 0.0), 24.0) * smoothstep(0.25, 0.6, 1.0 - h.x);
    let skyE = irradiance(m3 * e2) / PI;
    col = behind * rim * 0.95 + skyE * gl * 0.8;
    a = smoothstep(0.0, 0.2, h.x) * 0.92;
  }
  // (a film of water where the wipers have not been: the view a touch hazier)
  if (rain > 0.0) {
    let film = 0.06 * clamp(rain, 0.0, 1.0) * wet;
    col = col * a + irradiance(gn) / PI * 0.3 * film * (1.0 - a);
    a = a + film * (1.0 - a);
  } else {
    col = col * a;
  }
  // (the frost: rime from the panes' grain, more of it as it thickens — white, lit by the cabin's day; the scene behind
  // it blurred)
  if (ice > 0.0) {
    // (rime: a thin veil first, then crystals — feathered patches growing from the grain of the glass, its plies —
    // the light scattered through it: the scene behind blurred and paled, the cabin's day on it)
    let n = vnoise(q * 45.0 + vec3f(vnoise(q * 140.0) * 2.0)) * 0.6 + vnoise(q * 420.0) * 0.4;
    let crystals = smoothstep(1.05 - ice * 0.75, 1.3 - ice * 0.75, n);
    let fa = (0.5 * smoothstep(0.0, 0.5, ice) + 0.45 * crystals) * smoothstep(0.0, 0.1, ice);
    // (its light: the scene behind it scattered — paled —, its crystals the brighter: the light they catch)
    let sr = a320Behind(-gv, 0.004);
    let L = dot(sr.rgb * sr.w, vec3f(0.2126, 0.7152, 0.0722));
    let fc = mix(sr.rgb * sr.w, vec3f(L), 0.65) * (1.0 + 0.6 * crystals);
    col = fc * fa + col * (1.0 - fa);
    a = fa + a * (1.0 - fa);
  }
  return vec4f(col, a);
}

// The A320's glass (docs/PLAN-A320.md, A2): the windshield (106) — from outside a dark glass mirroring the sky by
// its Fresnel —, the lights' lenses (107 red, 108 green, 109 white: a coloured clear glass over the lamp), the fan's
// blur disc (115: the spinning blades' smear, translucent). Premultiplied, as the canopy's.
/** A helicopter's rotor turning too fast for an image to hold it (material 116 — scripts/build-h145.py disc()): what its blades cover of each
 *  place while the image takes its light — a wedge behind each, as wide as its way — and, half of it, what the eye keeps: their mean over the
 *  turn. in.uv: the radius's share, the azimuth's (0: the first blade); the ways [rad] in the craft's first part's record (ship.ts), and
 *  whose blades they are: 0 the H145's five, 1 the EC130's three, wider, turning the other way, their tips yellow. */
fn rotorBlur(in: VOut, front: bool) -> vec4f {
  let way = inst[u32(inst[in.ii].flags.w + 0.5)].flags;
  let ec = way.w > 0.5;
  let fan = in.q.z < -5.0;
  let n = select(select(5.0, 3.0, ec), 10.0, fan);
  let r = max(in.uv.x, 0.02) * select(select(5.4, 5.345, ec), select(0.571, 0.493, ec), fan);
  let blade = select(0.29 * (1.0 - 0.42 * pow(clamp((in.uv.x - 0.92) / 0.08, 0.0, 1.0), 2.0)), 0.35, ec);
  let chord = select(blade, select(0.078, 0.07, ec), fan) / r;
  let turn = 2.0 * PI / n;
  let mean = clamp(chord / turn, 0.0, 0.9);
  let smear = max(select(way.y, way.z, fan), 1e-3);
  let on = fract(in.uv.y * n);
  let behind = select(1.0 - on, on, ec && !fan) * turn;
  // (a blade of angular width `chord` moved by `smear`: a trapezium)
  let one = clamp(min(behind, chord + smear - behind) / min(chord, smear), 0.0, 1.0) * min(1.0, chord / smear);
  // (the eye keeps more of a dark blade before a bright sky than its share of the time: half as much again)
  let soft = select(0.45, 0.9, fan);
  let a = min(1.5 * mix(one, mean, soft), 0.92) * smoothstep(1.0, 0.985, in.uv.x);
  let n0 = normalize(in.n) * select(-1.0, 1.0, front);
  let gv = normalize(-in.p);
  let tip = select(vec3f(0.55, 0.035, 0.02), vec3f(0.62, 0.34, 0.01), ec);
  let paint = select(vec3f(0.036, 0.038, 0.043), tip, !fan && in.uv.x > select(0.878, 0.887, ec));
  var o = paint * irradiance(n0) / PI;
  // (the light through its thin wake side, and the Sun caught by the blades all round their turn)
  if (sh[11].w > 0.5) {
    let l = fromProbe(sh[9].xyz);
    let h = normalize(l + gv);
    o += sh[11].rgb * 0.012 * pow(clamp(abs(dot(n0, h)), 0.0, 1.0), 24.0);
  }
  o *= S.light.x;
  return vec4f(o * a / (1.0 + dot(o, vec3f(0.2126, 0.7152, 0.0722))), a);
}

fn a320Glass(in: VOut, front: bool, part: u32, fan: vec4f) -> vec4f {
  if (part == 116u) { return rotorBlur(in, front); }
  let gn = normalize(in.n) * select(-1.0, 1.0, front);
  let gv = normalize(-in.p);
  let gnv = clamp(dot(gn, gv), 1e-4, 1.0);
  let E = irradiance(gn) / PI;
  // (from the flight deck — its windshield set: the wipers' rates never 0 then —, the flown craft's hull glass: its
  // front and fixed side panes — the deck's own sliding windows aft of them — only as their water and frost; the
  // lenses, the fan unseen)
  if (S.wg1.z != 0.0 && in.ii == 0u && part != 127u && part != 128u && part != 129u) {
    if (part != 106u || (abs(in.q.x) > 0.8 && in.q.z < 16.9) || (S.wg0.x <= 0.0 && S.wg0.w <= 0.0)) { return vec4f(0.0); }
    let w = a320Wet(in, gn, gv);
    let wo = w.rgb * S.light.x;
    return vec4f(wo / (1.0 + dot(wo, vec3f(0.2126, 0.7152, 0.0722))), w.a);
  }
  if (part == 115u) {
    let o = fan.rgb * E * S.light.x;
    let a = 0.8;
    return vec4f(o * a / (1.0 + dot(o, vec3f(0.2126, 0.7152, 0.0722))), a);
  }
  let F = 0.04 + 0.96 * pow(1.0 - gnv, 5.0);
  let r = reflect(-gv, gn);
  let sr = screenRefl(r, 0.0004);
  var refl = mix(envSpec(r, 0.02), sr.rgb, sr.w);
  if (sh[11].w > 0.5) {
    let l = fromProbe(sh[9].xyz);
    let hv = normalize(l + gv);
    refl += sh[11].rgb * pow(clamp(dot(gn, hv), 0.0, 1.0), 800.0) * 40.0 * (1.0 - inFrame(l));
  }
  var tint = vec3f(0.006, 0.007, 0.009);
  var cover = 0.9;
  if (part == 107u) { tint = vec3f(0.5, 0.02, 0.02); cover = 0.45; }
  if (part == 108u) { tint = vec3f(0.02, 0.4, 0.06); cover = 0.45; }
  if (part == 109u) { tint = vec3f(0.5, 0.5, 0.5); cover = 0.25; }
  // (from the flight deck: its windows nearly clear — a faint green-grey —, the HUD's combiner, the displays' glass;
  // their reflections the Fresnel's, fainter: the cockpit's dimness, not the sky, behind the eye)
  var fk = 1.0;
  if (part == 127u) { tint = vec3f(0.35, 0.4, 0.37); cover = 0.04; fk = 0.5; }
  if (part == 128u) { tint = vec3f(0.3, 0.45, 0.35); cover = 0.03; fk = 0.3; }
  if (part == 129u) { tint = vec3f(0.0); cover = 0.0; fk = 0.25; }
  var a = clamp(cover + 0.6 * F * fk, 0.0, 0.98);
  var o = (refl * F * fk + tint * E * (1.0 - F) * cover) * S.light.x;
  // (the flight deck's windows: the rain and the frost on them, over the glass — A13)
  if (part == 127u && (S.wg0.x > 0.0 || S.wg0.w > 0.0)) {
    let w = a320Wet(in, gn, gv);
    o = w.rgb * S.light.x + o * (1.0 - w.a);
    a = w.a + a * (1.0 - w.a);
  }
  return vec4f(o / (1.0 + dot(o, vec3f(0.2126, 0.7152, 0.0722))), a);
}

// The canopy's scratches (Q6 I6 A2, decision 40 — on the glass itself, not on the screen): the acrylic's fine hairlines, straight,
// every orientation, a few centimetres long, laid on the canopy at its scale — three projections of the ship's frame [m] (over
// it, its sides, the windscreen ahead), the glass's normal choosing. Each a line scatterer: the light through it (or off it)
// leaves on a cone round its tangent t — seen lit where t · (v + l) ≈ 0 (v to the eye, l to the Sun): near the Sun every one
// (v + l → 0, a glow), farther those across the way to it — the arcs round the Sun real canopies show —, the forward-scattered
// strongest. Its width (25 µm) far under a pixel: its light the pixel's share of it, over the pixel's footprint on the glass f.
fn glassHash(c: vec2f) -> vec4f {
  var p = fract(vec4f(c.xyxy) * vec4f(0.1031, 0.1030, 0.0973, 0.1099));
  p += dot(p, p.wzxy + 33.33);
  return fract((p.xxyz + p.yzzw) * p.zywx);
}
// (a direction of the glass in q's frame → the camera's: through the screen's derivatives of q and p — the part's own transform
// whatever it is —: u = α dq/dx + β dq/dy, the same α, β on dp/dx, dp/dy)
struct GlassD { qx: vec3f, qy: vec3f, px: vec3f, py: vec3f };
fn glassToCam(u: vec3f, g: GlassD) -> vec3f {
  let a = dot(g.qx, g.qx);
  let b = dot(g.qx, g.qy);
  let c = dot(g.qy, g.qy);
  let r = vec2f(dot(g.qx, u), dot(g.qy, u));
  let det = a * c - b * b;
  if (abs(det) < 1e-30) { return vec3f(0.0); }
  let ab = vec2f(c * r.x - b * r.y, a * r.y - b * r.x) / det;
  return ab.x * g.px + ab.y * g.py;
}
// One projection's scratches: the cleaning cloth's swirls — arcs of circles 2–10 cm across, each a part of its turn — and a few
// straight ones, in cells of 12 cm (3 × 3 walked); each lit where its tangent there is across v + l (its lobe: the scratch's
// profile, σ), its light faint — many of them make the rings.
fn scratchSet(c: vec2f, a1: vec3f, a2: vec3f, qn: vec3f, g: GlassD, n: vec3f, w: vec3f, f: f32, seed: f32) -> f32 {
  let cell = 0.06;
  let i0 = floor(c / cell);
  var s = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let k = i0 + vec2f(f32(i), f32(j));
      for (var m = 0; m < 9; m++) {
        let h = glassHash(k + vec2f(f32(m) * 57.31 + seed, f32(m) * 13.17 - seed));
        let o = (k + h.xy) * cell;
        let q = c - o;
        var d: vec2f;
        var e: f32;
        var along: f32;
        if (m < 8) {
          // (a swirl: its radius, its arc — a start and a span of its turn)
          let R = 0.01 + 0.04 * h.z;
          let r = length(q);
          let ang = atan2(q.y, q.x);
          let a0 = h.w * 6.2831853;
          let span = 0.6 + 2.2 * fract(h.x * 7.31);
          let u = fract((ang - a0) / 6.2831853) * 6.2831853;
          if (u > span) { continue; }
          e = abs(r - R);
          d = vec2f(-q.y, q.x) / max(r, 1e-6);
          along = abs(u / span * 2.0 - 1.0);
        } else {
          // (a straight one, 2–8 cm)
          let a = h.z * 3.14159265;
          d = vec2f(cos(a), sin(a));
          let L = 0.01 + 0.03 * h.w;
          let t = clamp(dot(q, d), -L, L);
          e = length(q - d * t);
          along = abs(t) / L;
        }
        let cov = max(0.0, 1.0 - e / f);
        if (cov <= 0.0) { continue; }
        var us = a1 * d.x + a2 * d.y;
        us -= qn * dot(qn, us);
        let ts = glassToCam(us, g);
        if (dot(ts, ts) < 1e-30) { continue; }
        let tt = normalize(ts - n * dot(n, ts));
        let ct = dot(tt, w);
        s += cov * exp(-ct * ct / (2.0 * 0.015 * 0.015)) * (0.25 + 0.75 * fract(h.y * 13.7)) * (1.0 - smoothstep(0.7, 1.0, along));
      }
    }
  }
  return s;
}
fn canopyScratchLight(q: vec3f, qn: vec3f, g: GlassD, n: vec3f, v: vec3f, l: vec3f, f: f32) -> f32 {
  let w = v + l;
  // (the projections by the glass's normal in the ship's frame — y up, x across, z ahead —, each its own pattern)
  let an = abs(qn);
  let wy = pow(an.y, 4.0);
  let wx = pow(an.x, 4.0);
  let wz = pow(an.z, 4.0);
  let sum = max(wx + wy + wz, 1e-4);
  var s = 0.0;
  if (wy / sum > 0.02) { s += wy / sum * scratchSet(q.zx, vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), qn, g, n, w, f, 0.0); }
  if (wx / sum > 0.02) { s += wx / sum * scratchSet(q.zy, vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), qn, g, n, w, f, 3.7); }
  if (wz / sum > 0.02) { s += wz / sum * scratchSet(q.xy, vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), qn, g, n, w, f, 7.9); }
  // (forward-scattered the most: the way to the eye against the Sun's light's)
  let fwd = pow(clamp(0.5 - 0.5 * dot(v, l), 0.0, 1.0), 10.0);
  // (the scratches too fine to see one by one: their sum over every orientation — the share of them lit, ~ σ / |v + l| —, a soft
  // veil round the Sun, falling as 1 / its angle: the milky haze a canopy shows against the Sun)
  let veil = 0.02 / max(length(w), 0.02) * 0.004;
  // (a seen scratch: its width over the footprint; the light spread over the lobe's cone ~ 1 / (2π σ))
  return (s * (20e-6 / max(f, 1e-5)) * 10.0 + veil) * fwd;
}

// The Space Shuttle's two head-up displays (material 127 of its flight deck): their picture focused at infinity — read by the direction of
// the look from the craft's nose axis, not by the place on the glass (src/shuttle/du/hud.ts: its span, its centre under the axis) —, added
// to what is seen through the combiner, its faint green cover. S.wg0.y, z: how bright, the commander's, the pilot's (left: x > 0).
// The crew optical alignment sight's glass (its faces' UV: 2 by the commander's window, along the nose; 3 at the aft station, overhead, along the
// docking axis): a reticle focused at infinity — a cross with a mark each degree, a ring ten degrees across with a mark each ten degrees of
// roll —, read by the direction of the look as the head-up displays' is. S.wg1: its light forward, aft; w: its daylight filter in.
fn coasSight(d: vec3f, aft: bool) -> vec4f {
  let z = select(d.z, d.y, aft);
  let deg = degrees(select(vec2f(-d.x, d.y), vec2f(d.x, d.z), aft) / max(z, 1e-4));
  let px = max(max(length(dpdx(deg)), length(dpdy(deg))), 1e-4);
  let w = max(0.03, 0.4 * px);
  let a = abs(deg);
  let r = length(deg);
  // (the marks: the nearest whole degree along each arm, longer at the ring)
  let near = abs(deg - round(deg));
  let reach = select(vec2f(0.2), vec2f(0.35), a.yx > vec2f(4.5));
  let arm = select(vec2f(1e3), a, a.yx < vec2f(5.0));
  let mark = select(vec2f(1e3), near.yx, (a.yx < vec2f(5.3)) & (a < reach) & (a.yx > vec2f(0.5)));
  let turn = degrees(atan2(deg.y, deg.x)) / 10.0;
  let tick = select(1e3, radians(10.0 * abs(turn - round(turn))) * r, abs(r - 4.85) < select(0.15, 0.3, abs(turn / 3.0 - round(turn / 3.0)) < 0.17));
  let e = min(min(min(arm.x, arm.y), min(mark.x, mark.y)), min(tick, abs(r - 5.0)));
  let on = select(S.wg1.x, S.wg1.y, aft) * step(1e-3, z);
  // (never burnt: a light the eye reads through, whatever the exposure of what is behind)
  let line = (1.0 - smoothstep(0.3 * w, 0.3 * w + 0.9 * px, e));
  let o = vec3f(0.36, 1.0, 0.3) * (line * on * 0.42);
  return vec4f(o / (1.0 + dot(o, vec3f(0.2126, 0.7152, 0.0722))), select(0.05, 0.72, S.wg1.w > 0.5));
}
@fragment
fn fsHud(in: VOut) -> @location(0) vec4f {
  let M = inst[in.ii].model;
  let d = vec3f(dot(M[0].xyz, in.p), dot(M[1].xyz, in.p), dot(M[2].xyz, in.p));
  let sight = coasSight(d, in.uv.x > 2.5);
  let t = vec2f(-d.x, -(d.y + 0.0875 * d.z)) / max(d.z, 1e-4) / 0.3;
  let dx = 0.125 * dpdx(t);
  let dy = 0.125 * dpdy(t);
  if (in.uv.x > 1.5) { return sight; }
  let uv = vec2f(0.875, 0.625) + 0.125 * clamp(t, vec2f(-0.995), vec2f(0.995));
  var c = vec3f(0.0);
  for (var i = 0; i < 4; i++) { c += 0.25 * textureSampleGrad(jetScreen, mapSamp, uv + dx * FOUR[i].x + dy * FOUR[i].y, dx * 0.45, dy * 0.45).rgb; }
  let edge = 1.0 - smoothstep(0.93, 0.99, max(abs(t.x), abs(t.y)));
  let on = select(S.wg0.z, S.wg0.y, in.q.x > 0.0);
  let o = c * (on * edge * step(0.0, d.z) * 1.6);
  return vec4f(o / (1.0 + dot(o, vec3f(0.2126, 0.7152, 0.0722))), 0.06);
}

// The same craft in the Shuttle's television (src/shuttle/cctv-view.ts): the posed geometry, its maps, the light and the shadow map of the main
// view, from another place — C → the television's camera (r: its rows and their translation), its eye in C, its half-field's tangents and its
// near plane (k). Exposed as the main view: the monitor has a meter of its own.
struct Tv { r: array<vec4f, 3>, eye: vec4f, k: vec4f };
@group(0) @binding(47) var<uniform> tv: Tv;
@vertex
fn tvVs(v: VIn, @builtin(instance_index) ii: u32) -> VOut {
  var o = shipVertex(v, ii);
  let p = vec4f(o.p, 1.0);
  let q = vec3f(dot(tv.r[0], p), dot(tv.r[1], p), dot(tv.r[2], p));
  o.clip = vec4f(q.x / tv.k.x, q.y / tv.k.y, tv.k.z, q.z);
  return o;
}
@fragment
fn tvFs(in: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let side = select(-1.0, 1.0, front);
  let ng = normalize(in.n) * side;
  let part = u32(in.mat + 0.5);
  let fw = max(length(fwidth(in.q)), 1e-5);
  let m = shuttleMat(part, in.uv, dpdx(in.uv), dpdy(in.uv), dpdx(in.p), dpdy(in.p), ng, ng, in.q, 0.0, 0.5, fw);
  let ao = pow(clamp(in.ao, 0.0, 1.0), 0.8);
  let v = normalize(tv.eye.xyz - in.p);
  let nv = clamp(dot(m.n, v), 1e-3, 1.0);
  let rough = clamp(m.rough, 0.12, 1.0);
  let f0 = mix(vec3f(0.04), m.albedo, m.metal);
  let ab = envAB(rough, nv);
  let kd = m.albedo * (1.0 - m.metal);
  var shut = 1.0;
  if (S.air.w > 0.0 && in.ii == 0u) { shut = 1.0 - 0.985 * S.air.w * bayInside(in.q, normalize(in.qn) * side); }
  var col = (kd * irradiance(m.n) / PI * aoBounced(ao, kd) + envSpec(reflect(-v, m.n), rough) * (f0 * ab.x + ab.y) * ao) * shut;
  let l = fromProbe(sh[9].xyz);
  let nl = dot(m.n, l);
  if (sh[11].w > 0.5 && nl > 0.0 && dot(ng, l) > -0.02) {
    let h = normalize(l + v);
    let F = f0 + (1.0 - f0) * pow(1.0 - clamp(dot(v, h), 0.0, 1.0), 5.0);
    var sd = 1.0;
    if (inst[in.ii].flags.y > 0.5) { sd = shadowAt(in.p, ng, l); }
    col += (kd * (1.0 - F) / PI + ggxSpec(clamp(dot(m.n, h), 0.0, 1.0), nv, nl, rough, sh[10].w) * F) * sh[11].rgb * (nl * sd);
  }
  var lamps = vec3f(0.0);
  if (S.flood[0].x > 0.0 && S.flood[0].w > 0.0) { lamps = (kd + f0 * 0.25) * dockLamps(in.p, m.n, in.q, ao); }
  return vec4f(col * S.light.x + lamps * S.jet.y, 1.0);
}
// What is behind it all: the probe's picture of the Earth and the sky
struct TvSky { @builtin(position) pos: vec4f, @location(0) d: vec3f };
@vertex
fn tvSkyVs(@builtin(vertex_index) i: u32) -> TvSky {
  let p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3))[i];
  return TvSky(vec4f(p, 0.0, 1.0), p.x * tv.k.x * tv.r[0].xyz + p.y * tv.k.y * tv.r[1].xyz + tv.r[2].xyz);
}
@fragment
fn tvSkyFs(in: TvSky) -> @location(0) vec4f { return vec4f(envSpec(normalize(in.d), 0.0) * S.light.x, 1.0); }

// The canopy and the helmet's visor (materials 32, 34), over what the opaque draws left: premultiplied, both
// faces, their depth not written. The canopy's gold film (its map's colour) tints what is seen through it and
// covers it by its map's alpha; its faces reflect the sky — the traced image where it holds the direction,
// the probe elsewhere — by their Fresnel, and the key light's highlight.
// (GLASS_MODE, the e2e's A/B — ship.ts debugSkip: 1 without the traced image's reflection, 2 a flat tint)
override GLASS_MODE: u32 = 0u;
// (the A320's glass among the craft drawn — ship.ts: its own pipeline —: else its code out, its fan's map not read at each
// of the F-35's canopy's pixels)
override GLASS_A320: bool = false;
@fragment
fn fsJetGlass(in: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let base = textureSample(jetAlbedo, mapSamp, in.uv, 1);
  // (the pixel's footprint on the glass [m] — the canopy's scratches —, taken here: derivatives before any branch)
  let gd = GlassD(dpdx(in.q), dpdy(in.q), dpdx(in.p), dpdy(in.p));
  let qf = max(length(gd.qx), length(gd.qy));
  // (hidden where the scene holds something nearer, as its hull is — fs: the instance's « far » bit, every craft but the one the eye
  // is in)
  if ((u32(inst[in.ii].flags.z + 0.5) & 1u) == 1u && sceneDistAt(in.p) < length(in.p) * 0.999) { discard; }
  // (the A320's deck: the control under the pointer lit over — a soft cyan added, its edges brighter)
  if (GLASS_MODE == 3u) {
    let gv = normalize(-in.p);
    let rim = 1.0 - abs(dot(normalize(in.n), gv));
    let c = vec3f(0.12, 0.3, 0.38) * (0.35 + 0.65 * rim * rim);
    return vec4f(c / (1.0 + dot(c, vec3f(0.2126, 0.7152, 0.0722))), 0.0);
  }
  let part = u32(in.mat + 0.5);
  if (GLASS_A320) {
    // (the A320's fan disc: its blur, in the engines' cell)
    let fanUv = a320Map(115u, in.uv);
    let fan = textureSample(a320Albedo, mapSamp, fanUv.yz, 2);
    if ((part >= 106u && part <= 109u) || part == 115u || part == 116u || (part >= 127u && part <= 129u)) { return a320Glass(in, front, part, fan); }
  }
  if (part != 32u && part != 34u) { discard; }
  if (GLASS_MODE == 2u) { return vec4f(0.002, 0.002, 0.0, 0.1); }
  let gn = normalize(in.n) * select(-1.0, 1.0, front);
  let gv = normalize(-in.p);
  let gnv = clamp(dot(gn, gv), 1e-4, 1.0);
  let F = 0.04 + 0.96 * pow(1.0 - gnv, 5.0);
  let r = reflect(-gv, gn);
  var sr = vec4f(0.0);
  if (GLASS_MODE == 0u) { sr = screenRefl(r, 0.0004); }
  var refl = mix(envSpec(r, 0.02), sr.rgb, sr.w);
  if (sh[11].w > 0.5) {
    let l = fromProbe(sh[9].xyz);
    let hv = normalize(l + gv);
    refl += sh[11].rgb * pow(clamp(dot(gn, hv), 0.0, 1.0), 800.0) * 40.0 * (1.0 - inFrame(l));
  }
  // (the cover: the film's, more at grazing angles; the visor dark — the canopy seen from within it, its
  // film thin against the bright day outside: a faint tint)
  // (from within, the film faint — and its cords, the map's opaque bands, thin lines rather than bars)
  let within = 1.0 - smoothstep(0.9, 2.2, length(in.p));
  let cover = clamp(select(base.a * mix(0.9, 0.1, within), 0.75, part == 34u) + 0.6 * F * mix(1.0, 0.3, within), 0.0, 0.97);
  // (the film's own scattered light, as much as it covers — premultiplied)
  let tint = select(base.rgb, vec3f(0.01), part == 34u) * irradiance(gn) / PI * 0.35 * cover;
  var o = (refl * F * mix(1.0, 0.5, within) + tint * (1.0 - F)) * S.light.x;
  // (the canopy's scratches from within — S.light.w their strength, 0 none —: the key light's, the Sun's)
  if (part == 32u && S.light.w > 0.0 && sh[11].w > 0.5 && within > 0.0) {
    let l = fromProbe(sh[9].xyz);
    o += sh[11].rgb * (S.light.w * within * canopyScratchLight(in.q, normalize(in.qn), gd, gn, gv, l, qf)) * S.light.x;
  }
  // (J3-2: a far canopy through the air of its distance, as its hull — nothing within 50 m: from the cockpit, none)
  o = shipAir(in.p, vec4f(o, cover)).rgb;
  return vec4f(o / (1.0 + dot(o, vec3f(0.2126, 0.7152, 0.0722))), cover);
}

// ---------------------------------------------------------------------------------------------
// PLAN-J1 J1-5 — the craft in the scene, before the history (ship.ts encodeShip's `compose`): its opaque pixels written into
// the scene's colour (hdr) before the temporal passes, with their motion on the image since the frame before, their identity
// and their distance (the occlusion depth); its antialiased edges and its glass over what lies behind stay the display's.
// ---------------------------------------------------------------------------------------------

// The frame before's craft → camera maps, by instance (ship.ts: matched by the craft's key; [3][3] 0 — none: a craft new this
// frame, its pixels without history), and the projection's half tangents then (proj.xy)
struct PrevPose { proj: vec4f, model: array<mat4x4f> };
@group(0) @binding(30) var<storage, read> prevPose: PrevPose;

struct MotV {
  @builtin(position) @invariant clip: vec4f,
  @location(0) p: vec3f, // camera frame C now
  @location(1) q: vec3f, // the same point in the frame before's camera frame
  @location(2) @interpolate(flat) k: vec2f, // the frame before known (1), the instance
};
// the opaque parts as the depth pre-pass draws them (depthVs: its cut-outs)
@vertex
fn motionVs(v: VIn, @builtin(instance_index) ii: u32) -> MotV {
  return motionVert(v, ii);
}
fn motionVert(v: VIn, ii: u32) -> MotV {
  var o: MotV;
  let pos = shipPos(v, ii);
  let p = (inst[ii].model * vec4f(pos, 1.0)).xyz;
  let M = prevPose.model[ii];
  o.p = p;
  // (a GIS object's moving part: where its group's map put it the frame before)
  let before = select(pos, (gisNodeMap(v, ii, true) * vec4f(v.pos, 1.0)).xyz, gisAnimated(v, ii));
  o.q = (M * vec4f(before, 1.0)).xyz;
  o.k = vec2f(M[3][3], f32(ii));
  o.clip = project(p);
  if (abs(v.mat - 71.0) < 0.5 || abs(v.mat - 122.0) < 0.5 || abs(v.mat - 133.0) < 0.5 || abs(v.mat - 134.0) < 0.5) {
    o.clip = vec4f(2.0, 2.0, 2.0, 1.0);
  }
  return o;
}
// (G4-3D, transparency) the motion of a mesh holding a cut or faded GIS material: its cut pixels left out (as depthCutFs)
struct MotCutV {
  @builtin(position) @invariant clip: vec4f,
  @location(0) p: vec3f,
  @location(1) q: vec3f,
  @location(2) @interpolate(flat) k: vec2f,
  @location(3) uv: vec2f,
  @location(4) @interpolate(flat) mw: vec2f,
};
@vertex
fn motionCutVs(v: VIn, @builtin(instance_index) ii: u32) -> MotCutV {
  let m = motionVert(v, ii);
  return MotCutV(m.clip, m.p, m.q, m.k, v.uv, vec2f(v.mat, jetAo(v)));
}
@fragment
fn motionCutFs(i: MotCutV) -> @location(0) vec4f {
  if (gisCut(i.mw.x, i.mw.y, i.uv, i.clip.xy)) { discard; }
  return motionOf(i.p, i.q, i.k);
}
// a point of C on the whole image [px] (the tracer's pinhole, unjittered), half tangents t
fn imagePx(p: vec3f, t: vec2f) -> vec2f {
  let ndc = vec2f(p.x / (p.z * t.x), p.y / (p.z * t.y));
  return vec2f(0.5 + 0.5 * ndc.x, 0.5 - 0.5 * ndc.y) * S.img.xy;
}
// (PLAN-J3 J3-2, the air attributed to each distance) a premultiplied colour at p [m, camera frame] seen through the air between it and
// the eye — the aerial table at its place on the image and its distance (trace.wgsl apSliceZ: AP_T0, sh[12].w, then exponential slices to
// apFar, sh[12].x): c × T + L × alpha; as it was where no table is written (S.air.z 0) or no reach (sh[12].z 0)
fn shipAir(p: vec3f, c: vec4f) -> vec4f {
  let r = sh[12];
  // (within 50 m — the cockpit, the hull about the eye —: the air's share under a thousandth, the table not read — its two reads a pixel
  // over the cockpit's cost 0.25–0.7 ms on J0, kerr-mini, 13 Nov)
  if (S.air.z < 0.5 || r.z < 0.5 || p.z <= 0.0 || dot(p, p) < 2500.0) { return c; }
  let uv = clamp(imagePx(p, S.proj.xy) / S.img.xy, vec2f(0.0), vec2f(1.0));
  let t = length(p) / max(r.y, 1.0);
  let t0 = max(r.w, 5e-7);
  let tf = max(r.x, 2.0 * t0);
  let z = select(min(1.0 + log(t / t0) / log(tf / t0) * 30.0, 31.0), max(t, 0.0) / t0, t <= t0);
  let uvw = vec3f(uv, (z + 0.5) / 32.0);
  let a = textureSampleLevel(apA, apSamp, uvw, 0.0);
  let b = textureSampleLevel(apB, apSamp, uvw, 0.0);
  return vec4f(c.rgb * clamp(b.rgb, vec3f(0.0), vec3f(1.0)) + max(a.rgb, vec3f(0.0)) * c.a, c.a);
}
// xy: its motion on the image since the frame before [px — now minus then, as post.wgsl's history reads it]; z: 1, or 2 none
// (a craft new this frame, behind the camera then, or a jump of over a quarter of the image) + 4 × its instance; w: its
// distance [M] (the occlusion depth's unit — S.img.z metres an M)
@fragment
fn motionFs(i: MotV) -> @location(0) vec4f {
  return motionOf(i.p, i.q, i.k);
}
fn motionOf(p: vec3f, q: vec3f, k: vec2f) -> vec4f {
  let now = imagePx(p, S.proj.xy);
  let then = imagePx(q, prevPose.proj.xy);
  let mv = now - then;
  let none = k.x < 0.5 || q.z <= 1e-3 || dot(mv, mv) > 0.0625 * S.img.x * S.img.x;
  return vec4f(select(mv, vec2f(0.0), none), select(1.0, 2.0, none) + 4.0 * k.y, length(p) / max(S.img.z, 1e-30));
}

// The composition (over the craft's box, a thread a pixel; ship.ts copied its image for the display and cleared the in-scene mask
// before): where its image is opaque — alpha 1, the motion pass's surface there —, its colour into the scene's, its distance into
// the occlusion depth, the stars splatted there removed (they shone over the hull once composited after the history), its motion;
// its image for the display cleared there — the display and the bloom composite only the rest, unchanged — and the in-scene mask
// says where (what it hides — the rain, the scratches, the charts — read from both).
struct Compose {
  box: vec4u, // the box in the image [px]: x0, y0, w, h
  img: vec4u, // the image's W, H; flags: 1 the motion pass drawn (else: inside — none, no history, nearest), 2 the scene's motion
              // target, 4 its identity target, 8 its inside read at another point of the pixel each frame (fineIn), from bit 8 its flight
              // deck's instance; the craft's generation (12 bits)
};
@group(0) @binding(31) var cmpShip: texture_2d<f32>; // the box's image (premultiplied, × pre-exposure)
@group(0) @binding(32) var cmpMot: texture_2d<f32>;  // the box's motion pass (motionFs)
@group(0) @binding(33) var<uniform> CU: Compose;
@group(0) @binding(34) var cmpHdr: texture_storage_2d<rgba16float, write>;
@group(0) @binding(35) var cmpOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(36) var cmpScene: texture_storage_2d<rgba8unorm, write>; // (r 1 where in the scene; cleared before)
@group(0) @binding(37) var<storage, read_write> cmpDepth: array<f32>;
@group(0) @binding(38) var<storage, read_write> cmpStars: array<u32>;
@group(0) @binding(39) var cmpMotion: texture_storage_2d<rgba16float, write>;
@group(0) @binding(40) var cmpIdent: texture_storage_2d<r32uint, write>;

// the motion pass's texel (or, from inside, the stand-in: no history, the nearest, the flown craft)
// (the nearest, and over nothing: 0 is "nothing here" to all who read the scene's distances — the near sea was drawn over the cabin, a
// lamp's beam would be —, 30 Dec 2026, tests/e2e/near-cockpit)
const CABIN_AT = 1.0e-30;
fn composeMot(b: vec2u) -> vec4f {
  if ((CU.img.z & 1u) == 0u) { return vec4f(0.0, 0.0, 2.0, CABIN_AT); }
  return textureLoad(cmpMot, b, 0);
}
// whether the box's pixel b goes into the scene: the image opaque and the motion pass's surface there
fn composeIn(s: vec4f, m: vec4f) -> bool { return s.a > 0.999 && m.z > 0.5; }

@compute @workgroup_size(8, 8)
fn composeColor(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= CU.box.z || gid.y >= CU.box.w) { return; }
  let px = CU.box.xy + gid.xy;
  if (px.x >= CU.img.x || px.y >= CU.img.y) { return; }
  let s = textureLoad(cmpShip, gid.xy, 0);
  if (s.a <= 0.999) { return; }
  let m = composeMot(gid.xy);
  if (!composeIn(s, m)) { return; }
  textureStore(cmpOut, px, vec4f(0.0));
  textureStore(cmpScene, px, vec4f(1.0, 0.0, 0.0, 0.0));
  // (its colour as the resolve's: pre-exposed radiance, the variance unknown)
  textureStore(cmpHdr, px, vec4f(min(s.rgb / s.a, vec3f(60000.0)), -1.0));
  // (its motion — xy [px], z 1, or 2 none; w 1: the craft's — post.wgsl temporal, taau)
  // (w under 0.9: the flown craft's inside, read at another point of the pixel each frame — fineIn —; 0.6 a display's, 0.53 a head-up display's)
  if ((CU.img.z & 2u) != 0u) {
    let ii = u32(m.z + 0.5) >> 2u;
    let own = (CU.img.z & 8u) != 0u && (ii == 0u || ii == CU.img.z >> 8u);
    textureStore(cmpMotion, px, vec4f(m.xy, f32(u32(m.z + 0.5) & 3u), select(1.0, select(select(0.75, 0.6, s.a < 0.9998), 0.53, s.a < 0.9993), own)));
  }
  let idx = px.y * CU.img.x + px.x;
  cmpDepth[idx] = min(cmpDepth[idx], m.w);
  if (arrayLength(&cmpStars) >= 3u * (idx + 1u)) {
    cmpStars[3u * idx] = 0u;
    cmpStars[3u * idx + 1u] = 0u;
    cmpStars[3u * idx + 2u] = 0u;
  }
}

// the same pixels' identity (the object 2²⁰ − 1 − its instance, the craft's generation — surface-id.ts craftSurfaceId)
@compute @workgroup_size(8, 8)
fn composeSurface(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= CU.box.z || gid.y >= CU.box.w) { return; }
  let px = CU.box.xy + gid.xy;
  if (px.x >= CU.img.x || px.y >= CU.img.y) { return; }
  let s = textureLoad(cmpShip, gid.xy, 0);
  if (s.a <= 0.999) { return; }
  let m = composeMot(gid.xy);
  if (!composeIn(s, m)) { return; }
  let object = 0xfffffu - min(u32(m.z + 0.5) >> 2u, 63u);
  textureStore(cmpIdent, px, vec4u(object | ((CU.img.w & 0xfffu) << 20u), 0u, 0u, 0u));
}
