// The GIS's lines at their height and their curtains (docs/PLAN-DRONE-AAA.md D1; gis/lines-pass.ts; GRAPHICS-PIPELINE « gis lines »):
// drawn over the canvas after the display — after every temporal pass, as the drape: sharp, no trail —, each fragment hidden where
// the scene's depth is nearer (a ridge, a building, a tree, the scan) and kept off the flown craft's image. A segment is a quad
// widened on the screen (its width in pixels whatever its distance), its core in the line's colour, a dark edge around it.
// Places are relative to the camera, in metres, on the Earth-fixed axes; the camera's axes turn them into its own.

struct U {
  right: vec4f,
  up: vec4f,
  fwd: vec4f,
  /** tan of the half fields (horizontal, vertical), the canvas's size [px] */
  proj: vec4f,
  /** the scene depth's size, metres per unit of it, 1 on an HDR canvas (colours made linear) */
  img: vec4f,
  /** the flown craft's box in the depth's pixels (x, y, w, h; w 0: none) */
  craft: vec4f,
  /** x: lines faded within this distance of the eye [m] (0: none) — the track one plays through */
  misc: vec4f,
}

@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> depth: array<f32>;
@group(0) @binding(2) var craftImg: texture_2d<f32>;
@group(0) @binding(3) var craftIn: texture_2d<f32>;
@group(0) @binding(4) var<storage, read> seg: array<f32>;
@group(0) @binding(5) var<storage, read> veil: array<f32>;

const NEAR = 0.05;

fn toCam(p: vec3f) -> vec3f {
  return vec3f(dot(p, u.right.xyz), dot(p, u.up.xyz), dot(p, u.fwd.xyz));
}

/** Clip space: x, y by the fields; z the distance past the near plane (clipped there by the rasterizer), w the depth. */
fn clipOf(c: vec3f) -> vec4f {
  return vec4f(c.x / u.proj.x, c.y / u.proj.y, c.z - NEAR, c.z);
}

fn toLinear(c: vec3f) -> vec3f {
  return select(c / 12.92, pow((c + 0.055) / 1.055, vec3f(2.4)), c > vec3f(0.04045));
}

/** How much of a fragment at `dist` [m] on the canvas pixel `px` is seen: 0 behind the scene or the craft, else 1 (or the craft's
 *  see-through part). */
fn seen(px: vec2f, dist: f32) -> f32 {
  let f = px / u.proj.zw;
  let q = min(vec2u(f * u.img.xy), vec2u(u.img.xy) - 1u);
  let scene = depth[q.y * u32(u.img.x) + q.x] * u.img.z;
  if (scene > 0.0 && scene < 1e8 && dist > scene * 1.003 + 0.5) {
    return 0.0;
  }
  var keep = 1.0;
  let cr = u.craft;
  let qf = vec2f(q);
  if (cr.z > 0.0 && all(qf >= cr.xy) && all(qf < cr.xy + cr.zw)) {
    let inScene = textureLoad(craftIn, vec2i(q), 0).r > 0.5;
    keep = select(1.0 - clamp(textureLoad(craftImg, vec2i(q), 0).a, 0.0, 1.0), 0.0, inScene);
  }
  if (u.misc.x > 0.0) {
    keep *= smoothstep(0.25 * u.misc.x, u.misc.x, dist);
  }
  return keep;
}

struct SegOut {
  @builtin(position) pos: vec4f,
  @location(0) cam: vec3f,
  /** across the quad [px], 0 on the line */
  @location(1) @interpolate(linear) edge: f32,
  @location(2) @interpolate(flat) half: f32,
  @location(3) @interpolate(flat) col: vec4f,
}

@vertex fn segVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SegOut {
  var out: SegOut;
  let o = ii * 12u;
  var a = toCam(vec3f(seg[o], seg[o + 1u], seg[o + 2u]));
  var b = toCam(vec3f(seg[o + 3u], seg[o + 4u], seg[o + 5u]));
  if (a.z < NEAR && b.z < NEAR) {
    // (behind the eye: nothing — a degenerate point out of the clip volume)
    out.pos = vec4f(2.0, 2.0, -1.0, 1.0);
    return out;
  }
  // (a segment through the near plane cut there)
  if (a.z < NEAR) {
    a = mix(a, b, (NEAR - a.z) / (b.z - a.z));
  }
  if (b.z < NEAR) {
    b = mix(b, a, (NEAR - b.z) / (a.z - b.z));
  }
  let ca = clipOf(a);
  let cb = clipOf(b);
  let halfPx = 0.5 * u.proj.zw;
  let sa = ca.xy / ca.w * halfPx;
  let sb = cb.xy / cb.w * halfPx;
  let d0 = sb - sa;
  let len = length(d0);
  let d = select(vec2f(1.0, 0.0), d0 / max(len, 1e-6), len > 1e-4);
  let n = vec2f(-d.y, d.x);
  let w = seg[o + 10u];
  // (its core, a dark edge of 1 px, half a pixel of smoothing)
  let half = 0.5 * w + 1.5;
  // the quad's corners: (end, side) — a⁻ b⁻ a⁺, a⁺ b⁻ b⁺ —, each end pushed out by `half` (round enough caps)
  var ends = array<u32, 6>(0u, 1u, 0u, 0u, 1u, 1u);
  var sides = array<f32, 6>(-1.0, -1.0, 1.0, 1.0, -1.0, 1.0);
  let e = ends[vi];
  let sd = sides[vi];
  let c = select(ca, cb, e == 1u);
  let along = select(-1.0, 1.0, e == 1u) * half;
  let off = (n * sd * half + d * along) / halfPx;
  out.pos = vec4f(c.xy + off * c.w, c.z, c.w);
  out.cam = select(a, b, e == 1u);
  out.edge = sd * half;
  out.half = 0.5 * w;
  out.col = vec4f(seg[o + 6u], seg[o + 7u], seg[o + 8u], seg[o + 9u]);
  return out;
}

@fragment fn segFs(i: SegOut) -> @location(0) vec4f {
  let k = seen(i.pos.xy, length(i.cam));
  if (k <= 0.002) {
    discard;
  }
  let a = abs(i.edge);
  let core = 1.0 - smoothstep(i.half - 0.5, i.half + 0.5, a);
  let ring = 1.0 - smoothstep(i.half + 0.75, i.half + 1.5, a);
  let rgb0 = mix(vec3f(0.03), i.col.rgb, core);
  let alpha = max(core, 0.7 * ring) * i.col.a * k;
  if (alpha <= 0.002) {
    discard;
  }
  let rgb = select(rgb0, toLinear(rgb0), u.img.w > 0.5);
  return vec4f(rgb * alpha, alpha);
}

struct VeilOut {
  @builtin(position) pos: vec4f,
  @location(0) cam: vec3f,
  @location(1) share: f32,
  @location(2) @interpolate(flat) col: vec3f,
}

@vertex fn veilVs(@builtin(vertex_index) vi: u32) -> VeilOut {
  var out: VeilOut;
  let o = vi * 8u;
  let c = toCam(vec3f(veil[o], veil[o + 1u], veil[o + 2u]));
  out.pos = clipOf(c);
  out.cam = c;
  out.share = veil[o + 3u];
  out.col = vec3f(veil[o + 4u], veil[o + 5u], veil[o + 6u]);
  return out;
}

@fragment fn veilFs(i: VeilOut) -> @location(0) vec4f {
  let k = seen(i.pos.xy, length(i.cam));
  // (a veil: thicker under the line, thinning to the ground)
  let alpha = mix(0.05, 0.24, clamp(i.share, 0.0, 1.0)) * k;
  if (alpha <= 0.002) {
    discard;
  }
  let rgb = select(i.col, toLinear(i.col), u.img.w > 0.5);
  return vec4f(rgb * alpha, alpha);
}
