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
}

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

export const COMPOSITE_WGSL = /* wgsl */ `
struct C { rect: vec4f, mode: vec4f };
@group(0) @binding(0) var<uniform> c: C;
@group(0) @binding(1) var heat: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var over: texture_2d<f32>;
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
  t = clamp((t - c.mode.z) * c.mode.y + 0.5 + 0.02 * (n - 0.5), 0.0, 1.0);
  let e = uv * (1.0 - uv);
  t *= mix(0.82, 1.0, clamp(e.x * e.y * 40.0, 0.0, 1.0));
  if (c.mode.x < 0.5) { t = 1.0 - t; }
  let o = textureLoad(over, vec2i(px), 0);
  // (the palette's levels are the display's: the target encodes in sRGB — written linear, they came out washed, the frigate lost in it)
  let lin = pow(vec3f(t), vec3f(2.2));
  return vec4f(mix(lin, o.rgb, o.a), 1.0);
}
`;

export class ThermalView {
  /** (tests, the curious) frames drawn, composites, the last view's size, what it costs to encode [ms] */
  stats = { drawn: 0, composited: 0, w: 0, h: 0, encodeMs: 0, spots: 0 };
  private heat: GPUTexture | null = null;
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
    this.compU = d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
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
    this.heat = d.createTexture({
      size: [w, h],
      format: "rgba8unorm",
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
    screen: GPUTexture;
    mips: (tex: GPUTexture, enc: GPUCommandEncoder, rects: [number, number, number, number][]) => void;
  }) {
    this.ask = o.ask;
    if (!o.ask || !o.main || !o.sources || !this.compPipe || !this.hotPipe) return false;
    const t0 = performance.now();
    const A = o.ask;
    const w = Math.max(16, Math.min(1024, Math.round(A.rect.w)));
    const h = Math.max(16, Math.round(A.rect.h));
    this.targets(w, h);
    const d = this.device;
    const enc = d.createCommandEncoder({ label: "eots" });
    if (o.now - this.drawnAt >= 0.05) {
      this.drawnAt = o.now;
      // (the EOTS's axes in the Earth's: its line of sight from its heading and elevation at the jet's place — the main frame's reference —,
      // its up the local vertical's; the main view's handedness kept)
      const m = o.main;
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
      const tanV = (tanH * h) / w;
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
      d.queue.writeBuffer(this.thermalU, 0, new Float32Array([...o.sun, o.day, A.whot ? 1 : 0, 1, 0.5, o.now % 1000]));
      const pass = enc.beginRenderPass({
        label: "eots thermal",
        colorAttachments: [{ view: this.heat!.createView(), loadOp: "clear", storeOp: "store", clearValue: [0.08, 0, 0, 1] }],
        depthStencilAttachment: { view: this.depth!.createView(), depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "store" },
      });
      o.terrain.encodeThermal(pass, o.sources, turn, this.thermalU);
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
      this.stats.drawn++;
      this.stats.spots = n;
    }
    // (the page's symbology over the video: its pixels as last uploaded, before this composite covers them)
    const r = A.rect;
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
    d.queue.writeBuffer(this.compU, 0, new Float32Array([r.x, r.y, w, h, A.whot ? 1 : 0, 1.6, 0.36, Math.floor(o.now * 10) % 1000]));
    this.compBind ??= d.createBindGroup({
      layout: this.compPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.compU } },
        { binding: 1, resource: this.heat!.createView() },
        { binding: 2, resource: this.sampler },
        { binding: 3, resource: this.over!.createView() },
      ],
    });
    const cp = enc.beginRenderPass({
      label: "eots composite",
      colorAttachments: [{ view: o.screen.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
    });
    cp.setViewport(r.x, r.y, w, h, 0, 1);
    cp.setScissorRect(r.x, r.y, w, h);
    cp.setPipeline(this.compPipe);
    cp.setBindGroup(0, this.compBind);
    cp.draw(3);
    cp.end();
    o.mips(o.screen, enc, [[r.x, r.y, w, h]]);
    d.queue.submit([enc.finish()]);
    this.stats.composited++;
    this.stats.encodeMs = performance.now() - t0;
    return true;
  }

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
  }
}
