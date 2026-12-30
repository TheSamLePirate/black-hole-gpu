// What the water mirrors of the scene around it: a ray from the surface
// through the depth of the scene drawn so far (scene-copy.js). Steps are
// even on the screen, close together near the water and far apart far
// away, so the stone beside it and the wood across the valley cost one march.
// Where it leaves the picture at the side the world goes on as it is at the
// edge of it: a wood does not end there, and the sky in its place would draw
// a pale band down both sides of a lake.
//
// Eight steps are read at once. The march sits in the largest shader of the
// frame, which keeps few pixels in flight, so it is not reading that costs
// but waiting for one step's depth before asking for the next.
import {pickCode} from './pick-wgsl.js'
import {caller} from './caller.js'
import {Fn,bool,float,vec2,vec3,vec4,fract,mix,smoothstep,screenCoordinate,uniform,wgsl,cameraViewMatrix,cameraWorldMatrix} from "../../three/build/three.tsl.js"

// Distance that stands for the sky, and the one for what stands in front of it
// but farther away than the march went: a wood behind a meadow, seen by a
// blade of grass that only looks 120 m around itself.
export const SKY_AWAY=2e4,LAND_AWAY=1.5e4
// Where a ray from the eye goes on to, in view space. From the far side of a
// wave it goes down: it meets the water again and leaves it upwards. (The
// scene that the march reads has no water in it; such a ray would find the
// ground below.)
export const mirrorRay=(origin,normal)=>Fn(()=>{
  const up=cameraViewMatrix.transformDirection(vec3(0,1,0)),ray=origin.normalize().reflect(normal).normalize().toVar()
  return ray.sub(up.mul(ray.dot(up).min(0).mul(2)))
})()
// The same ray in the world, for the sky it meets: a rough surface gathers a
// cone of it, and no part of that cone is below the horizon.
export const skyward=(ray,roughness)=>{
  const to=cameraWorldMatrix.mul(vec4(ray,0)).xyz
  return vec3(to.x,to.y.mul(to.y).add(roughness.pow(4).mul(1.5)).sqrt(),to.z).normalize()
}
// A photographed sky has the sun in it, and around it the glare of the lens.
// The scene has that sun as a light of its own: mirrored from the picture as
// well it would be a soft white spot around the glint. So close to the sun
// (sun: the way to it) the sky counts for no more than ten times what comes
// from all around (around: the mean).
export const sunless=(sky,ray,sun,around)=>{
  const bright=vec3(.2126,.7152,.0722),most=around.dot(bright).mul(10).add(1e-4)
  return sky.mul(mix(float(1),most.div(sky.dot(bright).max(most)),smoothstep(.985,.997,ray.dot(sun))))
}
// cone: how much of the picture's height rough water gathers at once. What it
// asks for above the picture goes on as it is at the picture's edge, too.
// up: the world's, in view space; what stands high at the top of the picture
// goes on above it.
export const mirrorWgsl=/* wgsl */`
fn water_mirror(depths: texture_depth_2d, origin: vec3f, dir: vec3f, proj: mat4x4f, reach: f32, jitter: f32, most: i32, share: f32, cone: f32, up: vec3f) -> vec4f {
  // Where next to nothing of it would show there is nothing to look for.
  if (share < 0.003 || most < 1) { return vec4f(0.0); }
  water_mirror_seen = true;
  water_mirror_row = 0.0;
  var far = reach;
  // A ray that comes back towards the eye ends before it reaches it.
  if (dir.z > 0.0) { far = min(far, max(-origin.z - 0.05, 0.0) / dir.z * 0.95); }
  let a = proj * vec4f(origin, 1.0);
  var d = proj * vec4f(dir * far, 0.0);
  // As far as the ray stays in the picture (and a little beside it).
  let room = vec4f(1.3 * a.w - a.x, 1.3 * a.w + a.x, 1.04 * a.w - a.y, 1.04 * a.w + a.y);
  let lost = vec4f(d.x - 1.3 * d.w, -d.x - 1.3 * d.w, d.y - 1.04 * d.w, -d.y - 1.04 * d.w);
  let ends = select(vec4f(1.0), max(room, vec4f(0.0)) / max(lost, vec4f(1e-6)), lost > vec4f(1e-6));
  let inside = min(min(min(ends.x, ends.y), min(ends.z, ends.w)), 1.0);
  let whole = min(min(ends.z, ends.w), 1.0) / max(inside, 1e-4);
  far *= inside;
  d *= inside;
  let w1 = a.w + d.w;
  let size = vec2f(textureDimensions(depths));
  // As many steps as its way across the picture is worth, and as what it
  // finds will show, in eights.
  let way = length(((a.xy + d.xy) / max(w1, 1e-3) - a.xy / a.w) * 0.5 * size);
  let steps = clamp((i32(way / 22.0 * smoothstep(-0.12, 0.3, share)) + 8) & ~7, 8, max(most & ~7, 8));
  var before = 0.0;
  var last = 1.0;
  var hidden = vec4f(0.0);
  var past = vec4f(0.0);
  var aside = false;
  let clear = select(0.0, 1.0, proj[2].z < -0.5);
  let sky = -0.999 * proj[3].z / (proj[2].z + clear);
  var behind_last = sky;
  var brink = vec4f(0.0);
  var next: MirrorAt;
  var later: vec4f;
  for (var i = 0; i < steps; i += 4) {
    var t = later;
    var at = next;
    if ((i & 4) == 0) {
      // The last of them stands at the end of the ray. Seen from a low bank
      // most of its way lies within a few pixels, and the wood across a wide
      // lake stands in that part.
      t = water_mirror_step(f32(i) + jitter, f32(steps) - 1.0 + jitter, a.w, w1);
      later = water_mirror_step(f32(i) + 4.0 + jitter, f32(steps) - 1.0 + jitter, a.w, w1);
      at = water_mirror_at(depths, a, d, proj, size, t);
      next = water_mirror_at(depths, a, d, proj, size, later);
    }
    let ray = origin.z + dir.z * far * t;
    let gap = at.z - ray;
    let since = vec4f(before, t.xyz);
    let hides = water_mirror_hides(at.z, ray, origin.z, dir.z);
    let hit = (gap > vec4f(0.0)) & (gap < (t - since) * far + 0.5 + 0.03 * abs(ray)) & !hides;
    if (any(hit)) {
      let k = select(select(select(3, 2, hit.z), 1, hit.y), 0, hit.x);
      // Four more between the last step in front and this one, even on the
      // screen as well, and between the two of those that it is, where the
      // straight line says.
      let lo = pick4(since, k);
      let to = pick4(t, k);
      let span = vec2f(lo, to) * w1 / max(a.w + vec2f(lo, to) * (w1 - a.w), vec2f(1e-4));
      let q = mix(vec4f(span.x), vec4f(span.y), vec4f(0.2, 0.4, 0.6, 0.8));
      let m = q * a.w / max(w1 + q * (a.w - w1), vec4f(1e-4));
      let fine = water_mirror_at(depths, a, d, proj, size, m).z;
      let on = origin.z + dir.z * far * m;
      let g = select(fine - on, vec4f(-1.0), water_mirror_hides(fine, on, origin.z, dir.z));
      let behind = g > vec4f(0.0);
      let n = select(select(select(select(4, 3, behind.w), 2, behind.z), 1, behind.y), 0, behind.x);
      let g0 = select(pick4(g, n - 1), -1.0, n == 0);
      let g1 = select(pick4(g, n), pick4(gap, k), n == 4);
      let m0 = select(pick4(m, n - 1), lo, n == 0);
      let m1 = select(pick4(m, n), to, n == 4);
      let part = select(clamp(g0 / (g0 - g1), 0.0, 1.0), 1.0, n == 0 || g1 - g0 > 2.0 * abs(dir.z * far * (m1 - m0)) + 0.3);
      let hi = mix(m0, m1, part);
      let e = a + d * hi;
      let v = e.xy / e.w * vec2f(0.5, -0.5) + 0.5;
      var sound = 1.0;
      // Just above the picture its upper edge has answered: as far as what
      // stands there goes on.
      if (v.y < 0.0) {
        let edge = vec2i(i32(clamp(v.x * size.x, 0.0, size.x - 1.0)), 0);
        sound *= water_mirror_above(depths, size, edge, textureLoad(depths, edge, 0), clear, -v.y, cone, origin, dir, proj, up);
      }
      return vec4f(v, sound * smoothstep(-0.12, 0.0, 1.0 - v.y), hi * far);
    }
    // It went on behind something. If it never comes out again, that is what
    // the water shows: a gap would let the sky through the rock. (Where a thing
    // on this side of the water hides the rest of its way, what the picture
    // shows just before says more than the thing itself; but for the first steps,
    // in which that is still the water. A half: it was the open sky.)
    let front = gap <= vec4f(0.0);
    // One step before a hill and the next in the sky above it, farther away
    // than the hill: it may have gone behind it in between.
    let was = vec4f(behind_last, at.z.xyz);
    let over = (vec4f(last, gap.xyz) <= vec4f(0.0)) & (was > vec4f(sky)) & (at.z <= vec4f(sky)) & (was > ray);
    if (any(over)) {
      let k = select(select(select(0, 1, over.y), 2, over.z), 3, over.w);
      brink = vec4f(pick4(since, k), pick4(t, k), pick4(was, k), 1.0);
    }
    behind_last = at.z.w;
    if (any(front)) {
      let k = select(select(select(0, 1, front.y), 2, front.z), 3, front.w) + 1;
      if (k > 3) { hidden = vec4f(0.0); } else {
        aside = i + k > 2 && pick4(select(vec4f(0.0), vec4f(1.0), hides), k) > 0.5;
        let j = select(k, k - 1, aside);
        hidden = vec4f(pick4(at.x, j), pick4(at.y, j), pick4(t, j) * far, select(1.0, 0.5, pick4(at.z, j) <= sky));
      }
    } else if (hidden.w == 0.0) {
      aside = i > 2 && hides.x;
      hidden = select(vec4f(at.x.x, at.y.x, t.x * far, 1.0), past, aside);
    }
    past = vec4f(at.x.w, at.y.w, t.w * far, select(1.0, 0.5, at.z.w <= sky));
    before = t.w;
    last = gap.w;
  }
  if (hidden.w > 0.0) {
    water_mirror_seen = false;
    if (hidden.w > 0.75) {
      // (Where the picture ends above while a stem right before the eye hides the ray, it is with
      // it as with the rays beside that stem: what the picture shows there goes on above it for a
      // while, and then the sky begins. It counted as met however high the ray was by then, and in
      // a river at dusk stood a dark post, and dark loops lay on the shallows. Scene checker, 25
      // December.)
      if (aside && dir.z < -0.02 && ends.z < 1.0) {
        let there = vec2i(clamp(hidden.xy * size, vec2f(0.0), size - 1.0));
        let z = textureLoad(depths, there, 0);
        let s = (-proj[3].z / (proj[2].z + z) - origin.z) / dir.z;
        let h = proj * vec4f(origin + dir * s, 1.0);
        let over = 0.5 * h.y / h.w - 0.5;
        if (over > 0.0) {
          water_mirror_row = hidden.y;
          let on = 0.96 * water_mirror_above(depths, size, vec2i(there.x, 0), z, clear, over, cone, origin, dir, proj, up);
          return vec4f(clamp(hidden.x, 0.0, 1.0), 0.0, on, min(s, ${LAND_AWAY.toFixed(1)}));
        }
      }
      return vec4f(clamp(hidden.xy, vec2f(0.0), vec2f(1.0)), 0.96 * smoothstep(-0.12, 0.0, 1.0 - hidden.y), hidden.z);
    }
  }
  // Four more between those two steps, and in the stretch that has the rim of
  // the hill in it, as much as lies behind the hill: far steps are wide apart,
  // and a mountain would stand in the lake as a pile of blocks.
  var crest = vec4f(0.0);
  var part = 0.0;
  if (brink.w > 0.0) {
    let span = brink.xy * w1 / max(a.w + brink.xy * (w1 - a.w), vec2f(1e-4));
    let q = mix(vec4f(span.x), vec4f(span.y), vec4f(0.2, 0.4, 0.6, 0.8));
    let m = q * a.w / max(w1 + q * (a.w - w1), vec4f(1e-4));
    let z = water_mirror_at(depths, a, d, proj, size, m).z;
    let hill = (z > vec4f(sky)) & !water_mirror_hides(z, origin.z + dir.z * far * m, origin.z, dir.z);
    let k = select(select(select(select(0, 1, hill.x), 2, hill.y), 3, hill.z), 4, hill.w);
    let c = (select(pick4(z, k - 1), brink.z, k == 0) - origin.z) / (dir.z * far);
    let q0 = mix(span.x, span.y, 0.2 * f32(k));
    let q1 = mix(span.x, span.y, 0.2 * f32(k + 1));
    part = clamp((q1 - c * w1 / max(a.w + c * (w1 - a.w), 1e-4)) / (q1 - q0), 0.0, 1.0);
    let e = a + d * select(pick4(m, k - 1), brink.x, k == 0);
    let v = e.xy / e.w * vec2f(0.5, -0.5) + 0.5;
    crest = vec4f(v, 0.96 * smoothstep(-0.12, 0.0, 1.0 - v.y), c * far);
    if (part > 0.98) { return crest; }
  }
  // Beside the picture: four more, against the column at its edge.
  if (whole > 1.001) {
    let t = 1.0 + (whole - 1.0) * vec4f(0.04, 0.16, 0.42, 1.0);
    let at = water_mirror_at(depths, a, d, proj, size, t);
    let behind = at.z > origin.z + dir.z * far * t;
    if (any(behind)) {
      water_mirror_seen = false;
      let k = select(select(select(3, 2, behind.z), 1, behind.y), 0, behind.x);
      let y = pick4(at.y, k);
      return vec4f(clamp(pick4(at.x, k), 0.0, 1.0), y, 0.96 * smoothstep(-0.12, 0.0, 1.0 - y), pick4(t, k) * far);
    }
  }
  // Above the picture: a hill, a wood or a wall that reaches its upper edge
  // goes on there for a while, and only then the sky begins. (Cut off at the
  // edge it would lie on the waves in shreds; and whoever looks down at a
  // pond would see it as bright as if nothing stood around it.)
  if (dir.z < -0.02 && last <= 0.0 && ends.z < 1.0) {
    let e = a + d * (ends.z / max(inside, 1e-4));
    let x = clamp(e.x / e.w * 0.5 + 0.5, 0.0, 1.0);
    let edge = vec2i(i32(min(x * size.x, size.x - 1.0)), 0);
    let z = textureLoad(depths, edge, 0);
    let s = (-proj[3].z / (proj[2].z + z) - origin.z) / dir.z;
    if (z != clear && s > 0.0) {
      let h = proj * vec4f(origin + dir * s, 1.0);
      let on = 0.96 * water_mirror_above(depths, size, edge, z, clear, max(0.5 * h.y / h.w - 0.5, 0.0), cone, origin, dir, proj, up);
      if (on > 0.0) { water_mirror_seen = false; return vec4f(x, 0.0, on, min(s, ${LAND_AWAY.toFixed(1)})); }
    }
  }
  // Nothing in the way: what lies behind everything at the end of the ray is
  // the sky as it is drawn, with its clouds and between the leaves. It is
  // endlessly far away, and never below the horizon. (So are mountains; and
  // at the side they too go on as they are at the edge.)
  if (dir.z < -0.02 && last <= 0.0) {
    let e = proj * vec4f(dir, 0.0);
    let v = e.xy / max(e.w, 1e-4) * vec2f(0.5, -0.5) + 0.5;
    let rim = min(v, 1.0 - v);
    let edge = vec2i(clamp(v * size, vec2f(0.0), size - 1.0));
    let z = textureLoad(depths, edge, 0);
    let empty = z == clear;
    var shown = smoothstep(-0.5 * cone, max(0.06, 0.5 * cone), rim.y);
    if (!empty) { shown = max(shown, water_mirror_above(depths, size, edge, z, clear, max(-v.y, 0.0), cone, origin, dir, proj, up)); }
    // (A leaf there, on this side of the water, and right before it the open sky.)
    if (!empty && past.w < 0.75 && -proj[3].z / (proj[2].z + z) > origin.z) { shown = 0.0; }
    let beyond = vec4f(v, shown * smoothstep(-0.5, -0.1, rim.x), select(${LAND_AWAY.toFixed(1)}, ${SKY_AWAY.toFixed(1)}, empty));
    // Where the rim of a hill hides a part of that it is something between the
    // two, as the picture shows it. (With the rest of it from the surroundings
    // a bright thread would lie on the lake along every ridge.)
    return vec4f(mix(beyond.xyz, crest.xyz, part), 1.0 / mix(1.0 / beyond.w, 1.0 / max(crest.w, 0.1), part));
  }
  return vec4f(crest.xy, crest.z * part, crest.w);
}
// What is nearer than the water itself is never what a ray meets that goes away
// from the eye: a tree on this side of a lake, or a blade of grass, only hides a
// part of the picture, and the ray goes on behind it. (The steps of a ray that
// goes for kilometres are longer than the way back to that tree. It counted as
// met, there was nothing to mirror in it, and behind its leaves a dark lake was
// as bright as the sky. Scene checker, 25 December.) The water's own edge is as
// near as a hand's breadth or two, and what stands there it does mirror.
fn water_mirror_hides(z: vec4f, ray: vec4f, water: f32, away: f32) -> vec4<bool> {
  return vec4<bool>(away < 0.0) & ((z > vec4f(water + 0.2)) | ((z > vec4f(water)) & (z - ray > 0.5 + 0.03 * abs(ray))));
}
// How surely what the upper edge of the picture cuts off is still there as far
// above it as over says, in heights of the picture. With the sky in its place a
// bright band lies across a lake, through a long lens most of all. How far it
// goes on nobody can say from here. A little way anything does. What stands
// there does for as high as it stands and half as much again, and from three
// times as high on it is the sky; what lies flat at the top of a picture that
// looks down stands for nothing. Where the sky begins beside it, its outline
// goes on slanting, as far up as it is away from there: cut off upright it
// would lie on the lake as a straight edge. And rough water sees that outline
// as softly as all the rest: what counts is how much of its cone lies below it.
// Asked for yes or no it would leave ribbons with hard ends on a far lake. But
// never softer than it is far above the picture: right beside the sky that is
// known there is sky above it too, and land there would be that edge again.
fn water_mirror_above(depths: texture_depth_2d, size: vec2f, edge: vec2i, z: f32, clear: f32, over: f32, cone: f32, origin: vec3f, dir: vec3f, proj: mat4x4f, up: vec3f) -> f32 {
  let at = vec2f(2.0, -2.0) * (vec2f(edge) + 0.5) / size + vec2f(-1.0, 1.0);
  let top = proj[3].z / (proj[2].z + z) * vec3f((at + proj[2].xy) / vec2f(proj[0].x, proj[1].y), -1.0) - origin;
  let stands = dot(top, up) / max(length(top - dot(top, up) * up), 1e-3);
  let climbs = dot(dir, up) / max(length(dir - dot(dir, up) * up), 1e-3);
  let goes = max(1.0 - smoothstep(1.5, 3.0, climbs / max(stands, 1e-4)), 1.0 - smoothstep(0.0, max(0.45, cone), over));
  if (goes <= 0.0) { return 0.0; }
  let soft = clamp(0.5 * cone, 0.3 * over, over) + 1e-4;
  let high = min(water_mirror_rim(depths, size, edge, -1.0, over + soft, clear), water_mirror_rim(depths, size, edge, 1.0, over + soft, clear));
  return goes * smoothstep(over - soft, over + soft, high);
}
// How far from there the sky begins along that edge of the picture, on one side
// (way: -1 left, 1 right), in heights of the picture and up to most: four
// looks, and between the last of them on land and the first in the sky the
// middle, five times.
fn water_mirror_rim(depths: texture_depth_2d, size: vec2f, edge: vec2i, way: f32, most: f32, clear: f32) -> f32 {
  let x = vec4i(clamp(vec4f(f32(edge.x)) + way * most * size.y * vec4f(0.25, 0.5, 0.75, 1.0), vec4f(0.0), vec4f(size.x - 1.0)));
  let sky = vec4f(textureLoad(depths, vec2i(x.x, edge.y), 0), textureLoad(depths, vec2i(x.y, edge.y), 0), textureLoad(depths, vec2i(x.z, edge.y), 0), textureLoad(depths, vec2i(x.w, edge.y), 0)) == vec4f(clear);
  if (!any(sky)) { return most; }
  let k = select(select(select(3.0, 2.0, sky.z), 1.0, sky.y), 0.0, sky.x);
  var land = 0.25 * k * most;
  var open = land + 0.25 * most;
  for (var i = 0; i < 5; i++) {
    let middle = 0.5 * (land + open);
    let there = i32(clamp(f32(edge.x) + way * middle * size.y, 0.0, size.x - 1.0));
    if (textureLoad(depths, vec2i(there, edge.y), 0) == clear) { open = middle; } else { land = middle; }
  }
  return 0.5 * (land + open);
}
// Whether the picture shows what a ray meets. Where it only shows that the ray
// went behind something, or left the picture, the answer is a guess, and heights
// of the land know better (skyline.js).
var<private> water_mirror_seen: bool;
// In which row of the picture (0 the first, 1 the last) stands what goes on above it.
var<private> water_mirror_row: f32;
fn mirror_sky(dir: vec3f, proj: mat4x4f, cone: f32) -> vec4f {
  let e = proj * vec4f(dir, 0.0);
  let v = e.xy / max(e.w, 1e-4) * vec2f(0.5, -0.5) + 0.5;
  let rim = min(v, 1.0 - v);
  return vec4f(v, smoothstep(-0.5 * cone, max(0.06, 0.5 * cone), rim.y) * smoothstep(-0.5, -0.1, rim.x), ${SKY_AWAY.toFixed(1)});
}
struct MirrorAt { x: vec4f, y: vec4f, z: vec4f }
// Four steps from i on: even on the screen, whatever the ray's depth does.
fn water_mirror_step(i: f32, steps: f32, w0: f32, w1: f32) -> vec4f {
  let s = (vec4f(0.0, 1.0, 2.0, 3.0) + i) / steps;
  let q = s * mix(s, vec4f(1.0), 0.45);
  return q * w0 / max(w1 + q * (w0 - w1), vec4f(1e-4));
}
// Where four points of the ray lie in the picture, and what depth it has there.
fn water_mirror_at(depths: texture_depth_2d, a: vec4f, d: vec4f, proj: mat4x4f, size: vec2f, t: vec4f) -> MirrorAt {
  let w = 0.5 / (a.w + d.w * t);
  let x = (a.x + d.x * t) * w + 0.5;
  let y = 0.5 - (a.y + d.y * t) * w;
  let px = vec4i(clamp(x * size.x, vec4f(0.0), vec4f(size.x - 1.0)));
  let py = vec4i(clamp(y * size.y, vec4f(0.0), vec4f(size.y - 1.0)));
  let z = vec4f(textureLoad(depths, vec2i(px.x, py.x), 0), textureLoad(depths, vec2i(px.y, py.y), 0), textureLoad(depths, vec2i(px.z, py.z), 0), textureLoad(depths, vec2i(px.w, py.w), 0));
  return MirrorAt(x, y, -proj[3].z / (proj[2].z + z));
}
// Where a wave stands in the way of what water or wet sand mirrors, metres along the ray; 0: nowhere.
// The march above knows the scene without its water. This one asks the water itself, how far away it is
// in each pixel (aways, 0: none), until the ray has climbed over the tallest of it (climbs: metres up for each metre). So
// the trough before a green wave is as dark as that, and the wet sand before a white one shows it.
// What is farther off than the eye can follow is left to the sky.
fn wave_ahead(aways: texture_2d<f32>, origin: vec3f, dir: vec3f, proj: mat4x4f, climbs: f32, tall: f32, jitter: f32) -> f32 {
  let high = tall * (1.0 - smoothstep(45.0, 80.0, -origin.z));
  if (high < 0.01 || dir.z > -0.1) { return 0.0; }
  let far = min(high / max(climbs, 0.02), 60.0);
  let a = proj * vec4f(origin, 1.0);
  let d = proj * vec4f(dir * far, 0.0);
  let size = vec2f(textureDimensions(aways));
  var before = 0.0;
  for (var i = 0; i < 12; i += 4) {
    let t = water_mirror_step(f32(i) + jitter, 12.0, a.w, a.w + d.w);
    let since = vec4f(before, t.xyz);
    let gap = wave_gap(aways, a, d, size, t);
    let hit = (gap > vec4f(0.15)) & (gap < (t - since) * far + 2.0);
    if (any(hit)) {
      let k = select(select(select(3, 2, hit.z), 1, hit.y), 0, hit.x);
      // Four more on the last step, and between two of them where the straight line says.
      let lo = pick4(since, k);
      let wide = 0.25 * (pick4(t, k) - lo);
      let g = wave_gap(aways, a, d, size, lo + wide * vec4f(1.0, 2.0, 3.0, 4.0));
      let behind = g > vec4f(0.0);
      let n = select(select(select(3, 2, behind.z), 1, behind.y), 0, behind.x);
      let g0 = select(min(pick4(g, n - 1), -0.01), -0.01, n == 0);
      return far * (lo + wide * (f32(n) + clamp(g0 / (g0 - max(pick4(g, n), 0.01)), 0.0, 1.0)));
    }
    before = t.w;
  }
  return 0.0;
}
// How far behind the water that one sees there four points of the ray are, metres.
fn wave_gap(aways: texture_2d<f32>, a: vec4f, d: vec4f, size: vec2f, t: vec4f) -> vec4f {
  let w = a.w + d.w * t;
  let x = (0.5 * (a.x + d.x * t) / w + 0.5) * size.x;
  let y = (0.5 - 0.5 * (a.y + d.y * t) / w) * size.y;
  let px = vec4i(clamp(x, vec4f(0.0), vec4f(size.x - 1.0)));
  let py = vec4i(clamp(y, vec4f(0.0), vec4f(size.y - 1.0)));
  let own = vec4f(textureLoad(aways, vec2i(px.x, py.x), 0).x, textureLoad(aways, vec2i(px.y, py.y), 0).x, textureLoad(aways, vec2i(px.z, py.z), 0).x, textureLoad(aways, vec2i(px.w, py.w), 0).x);
  let there = (own > vec4f(0.0)) & (x >= vec4f(0.0)) & (x <= vec4f(size.x)) & (y >= vec4f(0.0)) & (y <= vec4f(size.y));
  return select(vec4f(-1e9), w - own, there);
}
// The two that mirrorRay below and surface.js say in three's own words.
fn mirror_ray(eye: vec3f, normal: vec3f, up: vec3f) -> vec3f {
  let ray = normalize(reflect(eye, normal));
  return ray - 2.0 * min(dot(ray, up), 0.0) * up;
}
fn mirrored_share(cosine: f32, ior: f32, unseen: f32) -> f32 {
  let f0 = (ior - 1.0) / (ior + 1.0);
  let flat = 1.0 - clamp(cosine, 0.0, 1.0);
  return mix(f0 * f0, 1.0, min(flat * flat * flat * (flat * flat + 3.0 * unseen), 1.0));
}
`
const call=caller(wgsl(mirrorWgsl,[pickCode])),march=call('water_mirror')
export const waveAhead=call('wave_ahead')

// Changes every frame, and only where a temporal filter averages it: how far
// each pixel's steps are moved. Without one it would stay as grain.
export const mirrorPhase=uniform(0),mirrorGrain=uniform(0)
// steps: the most a ray gets. share: how much of what it finds will be seen.
// cone: how rough it is, see above.
export function sceneMirror({depth,origin,ray,projection,steps=24,reach=400,share=1,cone=0}){
  const noise=fract(fract(screenCoordinate.xy.add(vec2(5.588238).mul(mirrorPhase)).dot(vec2(.06711056,.00583715))).mul(52.9829189))
  return march({depths:depth,origin,dir:ray,proj:projection,reach:float(reach),jitter:noise.sub(.5).mul(mirrorGrain).add(.5),most:steps,share:float(share),cone:float(cone),up:cameraViewMatrix.transformDirection(vec3(0,1,0))})
}
