// The EOTS's thermal view (docs/PLAN-GUERRE-AAA.md W13b; docs/ANALYSE-W13-PCD-EOTS-2026-12-02.md option (c) — Sam, 2 Dec 2026: the reduced
// thermal pipeline, first). A second, small view of the world from the F-35 along the EOTS's line of sight, drawn in temperature:
//   1. « eots thermal » — the ground: the patch and the rings the main view drew this frame, from the EOTS's eye and axes
//      (TerrainRaster.encodeThermal: their own uniforms — the main view's untouched), each fragment its temperature; then the hot things —
//      the crafts, missiles, vehicles, ships the main view draws (Renderer.shipOthers) — as hot spots of their size, against the ground's
//      depth: an engine's plume, a missile's motor the hottest, a burning wreck, a ship's stack.
//   2. « eots composite » — into the panoramic display's texture (ShipRenderer.jetScreen), on the EOTS page's video rectangle: the
//      temperature through its palette (white-hot or black-hot), the page's own symbology over it (the canvas's pixels there, kept as
//      they were last uploaded: the video area is left transparent by src/f35/pcd.ts while this view runs), then that rectangle's mips.
// Drawn at 20 Hz while the EOTS page is shown; composited every frame (the canvas's uploads must not wipe it); nothing when closed.
// Its own submit after the frame's (the ground's and the ships' uniforms written for the main view are not overwritten).
import type { TerrainCacheSources } from "./terrain-cache";
import type { TerrainRaster } from "./terrain-raster";

type V3 = [number, number, number];
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
const norm = (a: readonly number[]): V3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};

/** What the EOTS looks at, as the PCD's page sets it (src/f35/pcd.ts eotsView): its video rectangle on the display [px], its line of sight
 *  (true heading and elevation [rad]), its horizontal field [°], white-hot */
export interface EotsAsk {
  rect: { x: number; y: number; w: number; h: number };
  hdg: number;
  el: number;
  fov: number;
  whot: boolean;
  /** (W13c) the TV channel: the main view's picture there, not the thermal */
  tv?: boolean;
  /** (W13c) the helmet's inset: the video also in a corner of the final image */
  hmd?: boolean;
  /** (W14h) on the gaze: the renderer turns it to the main view's axis each frame (hdg, el ignored) */
  gaze?: boolean;
}

/** The EOTS's axes in the Earth's (its right, up, line of sight) for an ask, from the main ground frame's reference (the jet's place) and
 *  handedness; its tangents for a `w` × `h` picture. */
export function eotsAxes(m: Float32Array, A: EotsAsk, w: number, h: number) {
  const ref = [m[4]!, m[5]!, m[6]!, m[7]!];
  const E: V3 = [-ref[1]!, ref[0]!, 0];
  const N: V3 = [-ref[2]! * ref[0]!, -ref[2]! * ref[1]!, ref[3]!];
  const U: V3 = [ref[3]! * ref[0]!, ref[3]! * ref[1]!, ref[2]!];
  const ce = Math.cos(A.el);
  const F = norm([
    E[0] * Math.sin(A.hdg) * ce + N[0] * Math.cos(A.hdg) * ce + U[0] * Math.sin(A.el),
    E[1] * Math.sin(A.hdg) * ce + N[1] * Math.cos(A.hdg) * ce + U[1] * Math.sin(A.el),
    E[2] * Math.sin(A.hdg) * ce + N[2] * Math.cos(A.hdg) * ce + U[2] * Math.sin(A.el),
  ]);
  let R = norm(cross(U, F));
  const hand = Math.sign(dot(cross([m[16]!, m[17]!, m[18]!], [m[20]!, m[21]!, m[22]!]), [m[12]!, m[13]!, m[14]!])) || 1;
  if (Math.sign(dot(cross(cross(F, R), F), R)) !== hand) R = [-R[0], -R[1], -R[2]];
  const Up = cross(F, R);
  const upv: V3 = dot(Up, U) < 0 ? [-Up[0], -Up[1], -Up[2]] : Up;
  const tanH = Math.tan(((A.fov * Math.PI) / 180) * 0.5);
  return { R, upv, F, tanH, tanV: (tanH * h) / w };
}

/** The object the EOTS looks at, drawn in temperature (Sam: « montre aussi l'objet 3D ciblé, en température ») — its mesh (positions at 0,
 *  normals at 12, stride 40 — ShipRenderer's), its axes on the Earth's (columns: its x, y, z) and its place from the jet [m], its heat,
 *  whether a jet's engines are at its tail, its length's span along z [m] */
export interface EotsTarget {
  mesh: { vbuf: GPUBuffer; ibuf: GPUBuffer; count: number };
  B: [V3, V3, V3];
  t: V3;
  heat: number;
  jet: boolean;
  z: [number, number];
}

/** the meshes drawn at most in a picture */
export const MESH_MAX = 16;

/** a hot thing: its place from the EOTS's eye (the Earth's axes [m]), its size [m], its heat 0…1.3 */
export interface HotSpot {
  p: V3;
  r: number;
  heat: number;
}

export const HOT_WGSL = /* wgsl */ `
struct View { right: vec4f, up: vec4f, forward: vec4f, eye: vec4f };
@group(0) @binding(0) var<uniform> view: View;
struct Spot { @location(0) p: vec4f, @location(1) heat: vec4f };
struct HV { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) heat: f32 };
@vertex fn hotVs(@builtin(vertex_index) i: u32, s: Spot) -> HV {
  let c = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1))[i];
  let q = s.p.xyz;
  let v = vec3f(dot(q, view.right.xyz), dot(q, view.up.xyz), dot(q, view.forward.xyz));
  // (at least a pixel and a half across: far, a hot point still)
  let r = max(s.p.w, 1.5 * v.z * view.up.w / view.eye.w);
  let z = max(v.z - s.p.w, 0.5);
  var o: HV;
  o.clip = vec4f((v.x + c.x * r) / view.right.w * (z / v.z), (v.y + c.y * r) / view.up.w * (z / v.z), view.forward.w, z);
  o.uv = c;
  o.heat = s.heat.x;
  // (behind the eye: out of the clip)
  if (v.z <= 1.0) { o.clip = vec4f(0.0, 0.0, -1.0, 1.0); }
  return o;
}
@fragment fn hotFs(v: HV) -> @location(0) vec4f {
  let k = 1.0 - smoothstep(0.25, 1.0, length(v.uv));
  if (k <= 0.0) { discard; }
  return vec4f(v.heat * k, 0.0, 0.0, 1.0);
}
`;

export const MESH_WGSL = /* wgsl */ `
struct M { r0: vec4f, r1: vec4f, r2: vec4f, n0: vec4f, n1: vec4f, n2: vec4f, k: vec4f, sun: vec4f, view: vec4f };
@group(0) @binding(0) var<uniform> m: M;
struct MV { @builtin(position) clip: vec4f, @location(0) n: vec3f, @location(1) z: f32 };
@vertex fn meshVs(@location(0) p: vec3f, @location(1) n: vec3f) -> MV {
  let q = vec4f(p, 1.0);
  let v = vec3f(dot(m.r0, q), dot(m.r1, q), dot(m.r2, q));
  var o: MV;
  o.clip = vec4f(v.x / m.view.x, v.y / m.view.y, m.view.z, v.z);
  o.n = vec3f(dot(m.n0.xyz, n), dot(m.n1.xyz, n), dot(m.n2.xyz, n));
  o.z = p.z;
  return o;
}
@fragment fn meshFs(v: MV) -> @location(0) vec4f {
  // (its skin warm over the air, a little more on its sunlit side; a jet's tail — its engine, its nozzle — the hottest)
  let lit = max(dot(normalize(v.n), m.sun.xyz), 0.0) * m.sun.w;
  let tail = 1.0 - smoothstep(0.0, 0.3, (v.z - m.k.z) / max(m.k.w - m.k.z, 0.1));
  let t = 0.42 + 0.25 * m.k.x + 0.12 * lit + m.k.y * 0.55 * tail;
  return vec4f(t, 0.0, 0.0, 1.0);
}
`;

/** (W13c) the EOTS's video in a corner of the final image — the helmet's inset: the PCD's video area as composited (its symbology
 *  with it), sampled and framed; written sRGB-encoded (the canvas: 8-bit unorm, or extended float16 — both encoded values) */
export const INSET_WGSL = /* wgsl */ `
struct I { src: vec4f, dst: vec4f };
@group(0) @binding(0) var<uniform> u: I;
@group(0) @binding(1) var screen: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@vertex fn fullVs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3))[i];
  return vec4f(p, 0, 1);
}
@fragment fn insetFs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let q = (pos.xy - u.dst.xy) / u.dst.zw;
  let c = textureSampleLevel(screen, smp, mix(u.src.xy, u.src.zw, q), 0.0).rgb;
  // (its frame: two pixels of the helmet's green)
  let e = min(min(pos.x - u.dst.x, u.dst.x + u.dst.z - pos.x), min(pos.y - u.dst.y, u.dst.y + u.dst.w - pos.y));
  let rgb = select(c, vec3f(0.2, 1.0, 0.35), e < 2.0);
  return vec4f(pow(max(rgb, vec3f(0.0)), vec3f(1.0 / 2.2)), 1.0);
}
`;

export const COMPOSITE_WGSL = /* wgsl */ `
struct C { rect: vec4f, mode: vec4f, k0: vec4f, k1: vec4f, k2: vec4f, tv: vec4f };
@group(0) @binding(0) var<uniform> c: C;
@group(0) @binding(1) var heat: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var over: texture_2d<f32>;
// (W13c — the TV channel: the main view's last picture — its linear radiance —, the EOTS's directions turned into its camera's: k0..k2 the
// main camera's axes dotted with the EOTS's, tv: its tangents, its exposure, on)
@group(0) @binding(4) var scene: texture_2d<f32>;
@vertex fn fullVs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3))[i];
  return vec4f(p, 0, 1);
}
@fragment fn compositeFs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let px = pos.xy - c.rect.xy;
  let uv = px / c.rect.zw;
  // (the sensor: a touch of blur — its optics —, its grain, its edges' fall-off)
  let d = vec2f(0.6) / c.rect.zw;
  var t = 0.4 * textureSampleLevel(heat, smp, uv, 0.0).r;
  t += 0.15 * (textureSampleLevel(heat, smp, uv + vec2f(d.x, 0), 0.0).r + textureSampleLevel(heat, smp, uv - vec2f(d.x, 0), 0.0).r);
  t += 0.15 * (textureSampleLevel(heat, smp, uv + vec2f(0, d.y), 0.0).r + textureSampleLevel(heat, smp, uv - vec2f(0, d.y), 0.0).r);
  let n = fract(sin(dot(floor(px) + vec2f(c.mode.w * 61.0, c.mode.w * 17.0), vec2f(12.9898, 78.233))) * 43758.5453);
  // (its automatic level — a real FLIR's —: the picture's mean temperature, read from its last mip, at mid-grey; the gain fixed — 0.36,
  // the sea's, in a fixed level, burnt the sunlit Alps white, 2 Dec 2026)
  let mean = textureSampleLevel(heat, smp, vec2f(0.5), c.mode.z).r;
  // (its gain: strong over the ground alone; an object in the field — an aircraft, a ship, a vehicle drawn by its mesh —: what lies
  // between the mean and the hottest spread over the upper half, the skin light grey and the engines alone white — c.mode.y < 0)
  let g = select(c.mode.y, clamp(0.5 / max(1.0 - mean, 0.05), 0.7, 2.2), c.mode.y < 0.0);
  t = clamp((t - mean) * g + 0.5 + 0.02 * (n - 0.5), 0.0, 1.0);
  let e = uv * (1.0 - uv);
  t *= mix(0.82, 1.0, clamp(e.x * e.y * 40.0, 0.0, 1.0));
  if (c.mode.x < 0.5) { t = 1.0 - t; }
  if (c.tv.w > 0.5) {
    // (the TV: the direction of this pixel from the EOTS, in the main camera; its picture there, exposed, in grey — outside its field,
    // no video)
    let tanE = vec2f(c.k0.w, c.k1.w);
    let de = vec3f((uv.x * 2.0 - 1.0) * tanE.x, (1.0 - uv.y * 2.0) * tanE.y, 1.0);
    let dm = vec3f(dot(c.k0.xyz, de), dot(c.k1.xyz, de), dot(c.k2.xyz, de));
    let ndc = dm.xy / max(dm.z, 1e-4) / c.tv.xy;
    let su = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
    if (dm.z <= 0.0 || any(su < vec2f(0.0)) || any(su > vec2f(1.0))) {
      t = 0.12 + 0.05 * n;
    } else {
      let rgb = textureSampleLevel(scene, smp, su, 0.0).rgb * c.tv.z;
      let lum = dot(rgb, vec3f(0.2126, 0.7152, 0.0722));
      // (a plain tone map and the display's encoding — t is a display level: the main view's ground at its grey, not darker)
      t = clamp(pow(lum / (1.0 + lum), 1.0 / 2.2) + 0.015 * (n - 0.5), 0.0, 1.0);
    }
  }
  let o = textureLoad(over, vec2i(px), 0);
  // (the palette's levels are the display's: the target encodes in sRGB — written linear, they came out washed, the frigate lost in it)
  let lin = pow(vec3f(t), vec3f(2.2));
  return vec4f(mix(lin, o.rgb, o.a), 1.0);
}
`;

export class ThermalView {
  /** (tests, the curious) frames drawn, composites, the last view's size, what it costs to encode [ms] */
  stats = {
    drawn: 0,
    composited: 0,
    /** (W13c) the TV channel's last composite: the main view's exposure, its picture's format, the EOTS's axes' dots with its forward */
    tv: null as { exposure: number; format: string; fwd: number[] } | null,
    w: 0,
    h: 0,
    encodeMs: 0,
    spots: 0,
    target: false,
    meshes: 0,
    gpuThermalMs: -1,
    gpuCompositeMs: -1,
    gpuSamples: 0,
  };
  /** (its GPU cost — the main frame's timer does not see this submit) timestamps of its two passes, one frame in eight, read back: the
   *  thermal view's and the composite's own times, averaged (−1 none yet; nothing without the feature) */
  private qs: GPUQuerySet | null = null;
  private qResolve: GPUBuffer | null = null;
  private qRead: GPUBuffer | null = null;
  private qReading = false;
  private qTick = 0;
  private compWhere = "";
  private compScene: GPUTexture | null = null;
  /** the runways in temperature on the ground (Sam, 2 Dec 2026: « rends les airports visibles dans l'EOTS ») — a switch for comparisons */
  runways = true;
  private heat: GPUTexture | null = null;
  private heatMips = 1;
  /** an object drawn by its mesh in the last picture (the composite's gain then the objects') */
  private objects = false;
  private depth: GPUTexture | null = null;
  private over: GPUTexture | null = null;
  /** the symbology to read again: all of the video area (a new size, a whole upload), or the parts of it the canvas's last uploads
   *  covered — those alone: the rest of the display's rectangle holds the composite's own pixels, read back they froze old pictures
   *  over the new (Sam, 2 Dec 2026: « bcp de flicker dans l'écran EOTS ») */
  private overDirty = true;
  private overParts: { x: number; y: number; w: number; h: number }[] = [];
  private thermalU: GPUBuffer;
  private viewU: GPUBuffer;
  private compU: GPUBuffer;
  private spots: GPUBuffer | null = null;
  private spotsCap = 0;
  private hotPipe: GPURenderPipeline | null = null;
  private meshPipe: GPURenderPipeline | null = null;
  private meshU: GPUBuffer;
  private meshBind: GPUBindGroup | null = null;
  private meshLayout: GPUBindGroupLayout;
  private compPipe: GPURenderPipeline | null = null;
  private compBind: GPUBindGroup | null = null;
  private hotBind: GPUBindGroup | null = null;
  private sampler: GPUSampler;
  private drawnAt = -1e9;
  private ask: EotsAsk | null = null;

  constructor(
    private device: GPUDevice,
    screenFormat: GPUTextureFormat,
  ) {
    const d = device;
    this.thermalU = d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.viewU = d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.compU = d.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    // (a slot of 256 bytes a mesh — the uniforms' offset alignment —, read by a dynamic offset)
    this.meshU = d.createBuffer({ size: 256 * MESH_MAX, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.meshLayout = d.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
          buffer: { type: "uniform", hasDynamicOffset: true, minBindingSize: 144 },
        },
      ],
    });
    if (d.features.has("timestamp-query")) {
      this.qs = d.createQuerySet({ type: "timestamp", count: 4 });
      this.qResolve = d.createBuffer({ size: 32, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
      this.qRead = d.createBuffer({ size: 32, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    }
    const mesh = d.createShaderModule({ code: MESH_WGSL, label: "eots target mesh" });
    void d
      .createRenderPipelineAsync({
        label: "eots target mesh",
        layout: d.createPipelineLayout({ bindGroupLayouts: [this.meshLayout] }),
        vertex: {
          module: mesh,
          entryPoint: "meshVs",
          buffers: [
            {
              arrayStride: 40,
              attributes: [
                { shaderLocation: 0, offset: 0, format: "float32x3" },
                { shaderLocation: 1, offset: 12, format: "float32x3" },
              ],
            },
          ],
        },
        fragment: { module: mesh, entryPoint: "meshFs", targets: [{ format: "rgba8unorm" }] },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
      })
      .then((p) => (this.meshPipe = p));
    this.sampler = d.createSampler({ magFilter: "linear", minFilter: "linear" });
    const hot = d.createShaderModule({ code: HOT_WGSL, label: "eots hot spots" });
    void d
      .createRenderPipelineAsync({
        label: "eots hot spots",
        layout: "auto",
        vertex: {
          module: hot,
          entryPoint: "hotVs",
          buffers: [
            {
              arrayStride: 32,
              stepMode: "instance",
              attributes: [
                { shaderLocation: 0, offset: 0, format: "float32x4" },
                { shaderLocation: 1, offset: 16, format: "float32x4" },
              ],
            },
          ],
        },
        fragment: {
          module: hot,
          entryPoint: "hotFs",
          targets: [
            {
              format: "rgba8unorm",
              blend: {
                color: { operation: "max", srcFactor: "one", dstFactor: "one" },
                alpha: { operation: "max", srcFactor: "one", dstFactor: "one" },
              },
            },
          ],
        },
        primitive: { topology: "triangle-list" },
        depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater" },
      })
      .then((p) => (this.hotPipe = p));
    const comp = d.createShaderModule({ code: COMPOSITE_WGSL, label: "eots composite" });
    void d
      .createRenderPipelineAsync({
        label: "eots composite",
        layout: "auto",
        vertex: { module: comp, entryPoint: "fullVs" },
        fragment: { module: comp, entryPoint: "compositeFs", targets: [{ format: screenFormat }] },
        primitive: { topology: "triangle-list" },
      })
      .then((p) => (this.compPipe = p));
  }

  /** the PCD's canvas uploaded over parts of the display: its video area's symbology to be read again */
  uploaded(parts: { x: number; y: number; w: number; h: number }[] | null) {
    const r = this.ask?.rect;
    if (!r || !parts) {
      this.overDirty = true;
      return;
    }
    for (const p of parts) {
      const x0 = Math.max(p.x, r.x),
        y0 = Math.max(p.y, r.y),
        x1 = Math.min(p.x + p.w, r.x + r.w),
        y1 = Math.min(p.y + p.h, r.y + r.h);
      if (x1 > x0 && y1 > y0) this.overParts.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
  }

  /** the view's size for a video rectangle: its own, at most 1 024 wide */
  private targets(w: number, h: number) {
    if (this.heat && this.stats.w === w && this.stats.h === h) return;
    this.heat?.destroy();
    this.depth?.destroy();
    this.over?.destroy();
    const d = this.device;
    // (its mips: their last a picture's mean temperature — the sensor's automatic level)
    this.heatMips = Math.floor(Math.log2(Math.max(w, h))) + 1;
    this.heat = d.createTexture({
      size: [w, h],
      format: "rgba8unorm",
      mipLevelCount: this.heatMips,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
    });
    this.depth = d.createTexture({ size: [w, h], format: "depth32float", usage: GPUTextureUsage.RENDER_ATTACHMENT });
    this.over = d.createTexture({
      size: [w, h],
      format: "rgba8unorm-srgb",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.overDirty = true;
    this.compBind = null;
    this.stats.w = w;
    this.stats.h = h;
  }

  /**
   * A frame of the EOTS: drawn (at 20 Hz) and composited into `screen` (the PCD's texture — its mips then made by `mips`). `main`: the main
   * view's ground frame (its axes, its eye's place — TerrainRaster's uniform layout); `jetFromEye`: the jet's place from the main eye (the
   * Earth's axes [m]); `sun`: the Sun in the Earth's axes and the day's 0…1; `spots`: the hot things from the jet (the Earth's axes).
   * Null ask: nothing. Its own encoder, submitted here.
   */
  frame(o: {
    ask: EotsAsk | null;
    now: number;
    terrain: TerrainRaster;
    sources: TerrainCacheSources | null;
    main: Float32Array | null;
    jetFromEye: V3;
    sun: V3;
    day: number;
    spots: HotSpot[];
    /** the objects in its field drawn by their meshes — the one looked at first (Sam: « en plus du point chaud, quand on zoome, on doit voir
     *  l'objet 3D simplifié ») —, at most MESH_MAX */
    targets?: EotsTarget[];
    /** (W13c) the main view's last picture (its linear radiance) and its exposure, for the TV channel */
    scene?: { tex: GPUTexture; exposure: number } | null;
    screen: GPUTexture;
    mips: (tex: GPUTexture, enc: GPUCommandEncoder, rects: [number, number, number, number][]) => void;
  }) {
    this.ask = o.ask;
    this.lastScreen = o.screen;
    if (!o.ask || !o.main || !o.sources || !this.compPipe || !this.hotPipe) return false;
    const t0 = performance.now();
    const A = o.ask;
    const w = Math.max(16, Math.min(1024, Math.round(A.rect.w)));
    const h = Math.max(16, Math.round(A.rect.h));
    this.targets(w, h);
    const d = this.device;
    const enc = d.createCommandEncoder({ label: "eots" });
    const drawNow = o.now - this.drawnAt >= 0.05;
    // (W13c — the TV channel: no thermal picture drawn, the main view's cropped at the same 20 Hz)
    const thermalNow = drawNow && !(A.tv && o.scene);
    const timing = !!this.qs && !this.qReading && thermalNow && this.qTick++ % 8 === 0;
    if (drawNow) this.drawnAt = o.now;
    if (thermalNow) {
      // (the EOTS's axes in the Earth's: its line of sight from its heading and elevation at the jet's place — the main frame's reference —,
      // its up the local vertical's; the main view's handedness kept)
      const m = o.main;
      const { R, upv, F, tanH, tanV } = eotsAxes(m, A, w, h);
      const J = o.jetFromEye;
      const turn = (f: Float32Array<ArrayBuffer>) => {
        const g = new Float32Array(f);
        g[0] = f[0]! - J[0];
        g[1] = f[1]! - J[1];
        g[2] = f[2]! - J[2];
        g.set([...R, tanH], 12);
        g.set([...upv, tanV], 16);
        g[20] = F[0];
        g[21] = F[1];
        g[22] = F[2];
        g[24] = w;
        g[25] = h;
        g[28] = w;
        g[29] = h;
        g[30] = 0;
        g[31] = 0;
        return g;
      };
      d.queue.writeBuffer(
        this.thermalU,
        0,
        new Float32Array([...o.sun, o.day, A.whot ? 1 : 0, (2 * tanV) / h, this.runways ? 1 : 0, o.now % 1000]),
      );
      const pass = enc.beginRenderPass({
        label: "eots thermal",
        colorAttachments: [
          {
            view: this.heat!.createView({ baseMipLevel: 0, mipLevelCount: 1 }),
            loadOp: "clear",
            storeOp: "store",
            clearValue: [0.08, 0, 0, 1],
          },
        ],
        depthStencilAttachment: { view: this.depth!.createView(), depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "store" },
        ...(timing ? { timestampWrites: { querySet: this.qs!, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } } : {}),
      });
      o.terrain.encodeThermal(pass, o.sources, turn, this.thermalU);
      // (the object looked at, its own mesh in temperature — over the ground, its depth written: the hot spots' glow over it)
      const list = (o.targets ?? []).slice(0, MESH_MAX);
      if (list.length && this.meshPipe) {
        const buf = new Float32Array(64 * list.length);
        list.forEach((T, k) => {
          const rows = [R, upv, F].map((e) => [
            dot(e, [T.B[0][0], T.B[0][1], T.B[0][2]]),
            dot(e, [T.B[1][0], T.B[1][1], T.B[1][2]]),
            dot(e, [T.B[2][0], T.B[2][1], T.B[2][2]]),
            dot(e, T.t),
          ]);
          const nrows = [0, 1, 2].map((i) => [T.B[0][i]!, T.B[1][i]!, T.B[2][i]!, 0]);
          buf.set([...rows.flat(), ...nrows.flat(), T.heat, T.jet ? 1 : 0, T.z[0], T.z[1], ...o.sun, o.day, tanH, tanV, m[23]!, 0], 64 * k);
        });
        d.queue.writeBuffer(this.meshU, 0, buf);
        this.meshBind ??= d.createBindGroup({
          layout: this.meshLayout,
          entries: [{ binding: 0, resource: { buffer: this.meshU, size: 144 } }],
        });
        pass.setPipeline(this.meshPipe);
        list.forEach((T, k) => {
          pass.setBindGroup(0, this.meshBind!, [256 * k]);
          pass.setVertexBuffer(0, T.mesh.vbuf);
          pass.setIndexBuffer(T.mesh.ibuf, "uint32");
          pass.drawIndexed(T.mesh.count);
        });
      }
      this.stats.target = list.length > 0;
      this.objects = list.length > 0;
      this.stats.meshes = list.length;
      // (the hot things, from the jet: on the EOTS's axes in the shader)
      const near = m[23]!;
      d.queue.writeBuffer(this.viewU, 0, new Float32Array([...R, tanH, ...upv, tanV, ...F, near, 0, 0, 0, h * 0.5]));
      const n = o.spots.length;
      if (n) {
        if (n > this.spotsCap) {
          this.spots?.destroy();
          this.spotsCap = Math.max(64, n * 2);
          this.spots = d.createBuffer({ size: this.spotsCap * 32, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        }
        const a = new Float32Array(n * 8);
        o.spots.forEach((s, k) => a.set([s.p[0], s.p[1], s.p[2], s.r, s.heat, 0, 0, 0], k * 8));
        d.queue.writeBuffer(this.spots!, 0, a);
        this.hotBind ??= d.createBindGroup({
          layout: this.hotPipe.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: { buffer: this.viewU } }],
        });
        pass.setPipeline(this.hotPipe);
        pass.setBindGroup(0, this.hotBind);
        pass.setVertexBuffer(0, this.spots!);
        pass.draw(6, n);
      }
      pass.end();
      // (its mips down to one texel: the picture's mean, the composite's level)
      o.mips(this.heat!, enc, [[0, 0, w, h]]);
      this.stats.drawn++;
      this.stats.spots = n;
    }
    // (composited only when something changed — a new thermal picture, the canvas uploaded over the video area, the area moved —: the
    // display's texture keeps it between; each frame it cost 1.8 ms on kerr-mini — its whole 2048 × 768 attachment loaded and stored by the
    // tiled GPU for a rectangle —, measured 2 Dec 2026)
    const r = A.rect;
    const where = `${r.x},${r.y},${w},${h}`;
    if (!drawNow && !this.overDirty && !this.overParts.length && where === this.compWhere) {
      d.queue.submit([enc.finish()]);
      this.stats.encodeMs = performance.now() - t0;
      return true;
    }
    this.compWhere = where;
    // (the page's symbology over the video: its pixels as last uploaded, before this composite covers them)
    if (this.overDirty) {
      enc.copyTextureToTexture({ texture: o.screen, origin: { x: r.x, y: r.y } }, { texture: this.over! }, [w, h]);
      this.overDirty = false;
      this.overParts = [];
    }
    for (const p of this.overParts.splice(0)) {
      const pw = Math.min(p.w, r.x + w - p.x),
        ph = Math.min(p.h, r.y + h - p.y);
      if (pw > 0 && ph > 0)
        enc.copyTextureToTexture(
          { texture: o.screen, origin: { x: p.x, y: p.y } },
          { texture: this.over!, origin: { x: p.x - r.x, y: p.y - r.y } },
          [pw, ph],
        );
    }
    // (the sensor's grain: a new pattern ten times a second, not each frame — it shimmered)
    // (the TV channel's turn from the EOTS into the main camera: the main axes dotted with the EOTS's, their tangents)
    const tv = !!A.tv && !!o.scene;
    const ex = eotsAxes(o.main, A, w, h);
    const mm = o.main;
    const MR = [mm[12]!, mm[13]!, mm[14]!],
      MU = [mm[16]!, mm[17]!, mm[18]!],
      MF = [mm[20]!, mm[21]!, mm[22]!];
    const K = [MR, MU, MF].map((a) => [dot(a, ex.R), dot(a, ex.upv), dot(a, ex.F)]);
    d.queue.writeBuffer(
      this.compU,
      0,
      new Float32Array([
        r.x,
        r.y,
        w,
        h,
        A.whot ? 1 : 0,
        this.objects ? -1 : 2.2,
        this.heatMips - 1,
        Math.floor(o.now * 10) % 1000,
        ...K[0]!,
        ex.tanH,
        ...K[1]!,
        ex.tanV,
        ...K[2]!,
        0,
        mm[15]!,
        mm[19]!,
        o.scene?.exposure ?? 1,
        tv ? 1 : 0,
      ]),
    );
    this.stats.tv = tv ? { exposure: o.scene!.exposure, format: o.scene!.tex.format, fwd: K[2]!.map((x) => +x.toFixed(3)) } : null;
    const sceneTex = o.scene?.tex ?? this.heat!;
    if (sceneTex !== this.compScene) this.compBind = null;
    this.compScene = sceneTex;
    this.compBind ??= d.createBindGroup({
      layout: this.compPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.compU } },
        { binding: 1, resource: this.heat!.createView() },
        { binding: 2, resource: this.sampler },
        { binding: 3, resource: this.over!.createView() },
        { binding: 4, resource: sceneTex.createView() },
      ],
    });
    const cp = enc.beginRenderPass({
      label: "eots composite",
      colorAttachments: [{ view: o.screen.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
      ...(timing ? { timestampWrites: { querySet: this.qs!, beginningOfPassWriteIndex: 2, endOfPassWriteIndex: 3 } } : {}),
    });
    cp.setViewport(r.x, r.y, w, h, 0, 1);
    cp.setScissorRect(r.x, r.y, w, h);
    cp.setPipeline(this.compPipe);
    cp.setBindGroup(0, this.compBind);
    cp.draw(3);
    cp.end();
    o.mips(o.screen, enc, [[r.x, r.y, w, h]]);
    if (timing) {
      enc.resolveQuerySet(this.qs!, 0, 4, this.qResolve!, 0);
      enc.copyBufferToBuffer(this.qResolve!, 0, this.qRead!, 0, 32);
    }
    d.queue.submit([enc.finish()]);
    if (timing) {
      this.qReading = true;
      void this.qRead!.mapAsync(GPUMapMode.READ).then(
        () => {
          const t = new BigUint64Array(this.qRead!.getMappedRange().slice(0, 32));
          this.qRead!.unmap();
          this.qReading = false;
          const a = Number(t[1]! - t[0]!) / 1e6,
            b = Number(t[3]! - t[2]!) / 1e6;
          if (a >= 0 && a < 1e3 && b >= 0 && b < 1e3) {
            const k = this.stats.gpuSamples === 0 ? 1 : 0.2;
            this.stats.gpuThermalMs = this.stats.gpuThermalMs < 0 ? a : this.stats.gpuThermalMs + (a - this.stats.gpuThermalMs) * k;
            this.stats.gpuCompositeMs = this.stats.gpuCompositeMs < 0 ? b : this.stats.gpuCompositeMs + (b - this.stats.gpuCompositeMs) * k;
            this.stats.gpuSamples++;
          }
        },
        () => (this.qReading = false),
      );
    }
    this.stats.composited++;
    for (const f of this.afterComposite.splice(0)) f();
    this.stats.encodeMs = performance.now() - t0;
    return true;
  }

  /** (W13c) the helmet's inset: the EOTS's video as last composited into the display `screen`, drawn into `out` at `dst` (pixels) */
  private insetPipes = new Map<GPUTextureFormat, GPURenderPipeline>();
  private insetPending = new Set<GPUTextureFormat>();
  private insetU: GPUBuffer | null = null;
  private insetBind: GPUBindGroup | null = null;
  private insetScreen: GPUTexture | null = null;
  private insetFormat: GPUTextureFormat | null = null;
  insetStats = { drawn: 0 };
  inset(enc: GPUCommandEncoder, out: GPUTexture, screen: GPUTexture, dst: { x: number; y: number; w: number; h: number }) {
    const r = this.ask?.rect;
    if (!r) return false;
    const d = this.device;
    const pipe = this.insetPipes.get(out.format);
    // (its pipeline made in the background at its first ask — for the canvas's format: SDR or extended —, no frame waiting on it)
    if (!pipe) {
      if (this.insetPending.has(out.format)) return false;
      this.insetPending.add(out.format);
      const m = d.createShaderModule({ code: INSET_WGSL, label: "eots inset" });
      const f = out.format;
      void d
        .createRenderPipelineAsync({
          label: "eots inset",
          layout: "auto",
          vertex: { module: m, entryPoint: "fullVs" },
          fragment: { module: m, entryPoint: "insetFs", targets: [{ format: f }] },
          primitive: { topology: "triangle-list" },
        })
        .then((p) => {
          this.insetPipes.set(f, p);
          this.insetBind = null;
        });
      return false;
    }
    this.insetU ??= d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const W = screen.width,
      H = screen.height;
    d.queue.writeBuffer(this.insetU, 0, new Float32Array([r.x / W, r.y / H, (r.x + r.w) / W, (r.y + r.h) / H, dst.x, dst.y, dst.w, dst.h]));
    if (screen !== this.insetScreen || out.format !== this.insetFormat) this.insetBind = null;
    this.insetScreen = screen;
    this.insetFormat = out.format;
    this.insetBind ??= d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.insetU } },
        { binding: 1, resource: screen.createView({ baseMipLevel: 0, mipLevelCount: 1 }) },
        { binding: 2, resource: this.sampler },
      ],
    });
    const p = enc.beginRenderPass({
      label: "eots inset",
      colorAttachments: [{ view: out.createView(), loadOp: "load", storeOp: "store" }],
    });
    p.setViewport(dst.x, dst.y, dst.w, dst.h, 0, 1);
    p.setScissorRect(dst.x, dst.y, dst.w, dst.h);
    p.setPipeline(pipe);
    p.setBindGroup(0, this.insetBind);
    p.draw(3);
    p.end();
    this.insetStats.drawn++;
    return true;
  }

  /** (tests, W13c) the video as last composited into the display — its symbology with it —: its size, its grey level 0…255 row by row */
  async readVideo(): Promise<{ w: number; h: number; t: number[] } | null> {
    // (read just after a composite: between a frame's upload of the canvas — its video area transparent — and the composite, a skipped
    // frame — capped on a slow machine — leaves it black for a moment, never shown: the cockpit is drawn after the composite)
    await new Promise<void>((res) => this.afterComposite.push(res));
    const S = this.lastScreen,
      r = this.ask?.rect;
    if (!S || !r) return null;
    const w = Math.round(Math.min(r.w, 1024)),
      h = Math.round(r.h);
    const row = Math.ceil((w * 4) / 256) * 256;
    const buf = this.device.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: S, origin: { x: Math.round(r.x), y: Math.round(r.y) } }, { buffer: buf, bytesPerRow: row }, [w, h]);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange());
    const t: number[] = new Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * row + x * 4;
        t[y * w + x] = Math.round(0.299 * src[i]! + 0.587 * src[i + 1]! + 0.114 * src[i + 2]!);
      }
    buf.unmap();
    buf.destroy();
    return { w, h, t };
  }
  private lastScreen: GPUTexture | null = null;
  private afterComposite: (() => void)[] = [];

  /** (tests) the last temperature picture read back: its size, its red channel 0…255 row by row (top first) */
  async read(): Promise<{ w: number; h: number; t: number[] } | null> {
    const T = this.heat;
    if (!T) return null;
    const w = T.width,
      h = T.height;
    const row = Math.ceil((w * 4) / 256) * 256;
    const buf = this.device.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: T }, { buffer: buf, bytesPerRow: row }, [w, h]);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange());
    const t: number[] = new Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[y * w + x] = src[y * row + x * 4]!;
    buf.unmap();
    buf.destroy();
    return { w, h, t };
  }

  dispose() {
    this.heat?.destroy();
    this.depth?.destroy();
    this.over?.destroy();
    this.spots?.destroy();
    this.thermalU.destroy();
    this.viewU.destroy();
    this.compU.destroy();
    this.insetU?.destroy();
  }
}
