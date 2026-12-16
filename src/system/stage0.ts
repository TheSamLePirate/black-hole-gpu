// Stage 0 (PLAN-REGLAGES-MACHINES B2) — the image while no tracer kernel of the scene can draw it (shaders/stage0.wgsl): a small
// module compiled once at the device's start, its own bind group (a uniform and the target's accum, moments and stamps), dispatched
// by the renderer in traceVariant's last case — where the frame used to keep the last image (class A). The inputs are pure
// (stage0Inputs, tested under Bun); the GPU side only writes them.

import stage0WGSL from "../shaders/stage0.wgsl" with { type: "text" };
import { WGS84_F } from "./ellipsoid";
import { loadStage0Geo } from "./stage0-geo";

type Vec3 = [number, number, number];

/** what the stage draws from: the camera, the near body, the hole */
export interface Stage0View {
  width: number;
  height: number;
  frame: number;
  /** the camera's axes in its rest frame (renderer's CameraFrame right/up/fwd) and tan(fov/2) */
  right: Vec3;
  up: Vec3;
  fwd: Vec3;
  tanH: number;
  /** the near body (system/local-patch.ts LocalPatch), or null */
  near: { centre: Vec3; axes: [Vec3, Vec3, Vec3]; light: Vec3; radius: number } | null;
  /** the near body's look: air, albedo, colour, its figure's a/b (the polar squash; 1 a sphere) */
  body?: Stage0Look;
  /** the camera in the hole's universe: its Boyer–Lindquist r [M] (the shadow's size), null elsewhere */
  holeR: number | null;
  /** the gain that shows the stage's colours as written: pre-exposure ÷ 2^EV, the EV of the stage's start */
  gain: number;
  time: number;
  /** C3 (D8): a spacecraft's shutters closed over the windows, 0 open … 1 shut (drawn where the world would be) */
  shutters?: number;
  /** C4: 1 the stage's image alone (the default); below, mixed over the scene's own image by that much — its fade-out */
  fade?: number;
  /** D27 → D32 (Q20): the look — 1 the mesh in lines (the default), 0 the graticule alone (a lever of measure) */
  style?: Stage0Style;
  /** D32: the near body is the Earth — its coastlines and borders drawn (once their map is loaded) */
  earth?: boolean;
  /** D32: the outlines' map loaded (set by Stage0.encode) */
  outlines?: boolean;
  /** D27: the mesh's lines bound this frame (style 1 and the Earth's raster drawn: TerrainRaster.encodeWire) */
  wire?: boolean;
  /** D27: the wall clock [s] (the mock-ups' sweep and flicker; no reader since D32) */
  wall?: number;
  /** D27: metres per depth unit (the tracer's M — the raster's distances written into moments.y) */
  mPerM?: number;
}

/** D27 → D32 (PLAN-REGLAGES-MACHINES, Q20): stage 0's looks — Sam chose the mesh in lines (16 Dec 2026); the scanner and the hologram,
 *  his other mock-ups, removed; the graticule alone kept as a lever of measure (the wire pass off) */
export const STAGE0_STYLES = ["grid", "mesh"] as const;
export type Stage0Style = 0 | 1;

/** C4: how long stage 0 takes to fade out over the scene's image come back [ms] */
export const STAGE0_FADE_MS = 600;

export const STAGE0_FLOATS = 13 * 4;

/** the shadow's angular radius seen from r [M] (Schwarzschild's: b = 3√3 M; sin α = b √(1 − 2M/r) / r), as a sine */
export function shadowSine(r: number): number {
  if (!(r > 2)) return 1;
  return Math.min(1, ((3 * Math.sqrt(3)) / r) * Math.sqrt(1 - 2 / r));
}

/** the uniform's floats (shaders/stage0.wgsl Stage0) */
export function stage0Inputs(v: Stage0View, out: Float32Array<ArrayBuffer> = new Float32Array(STAGE0_FLOATS)): Float32Array<ArrayBuffer> {
  const what = (v.near ? 1 : 0) | (v.holeR !== null ? 2 : 0);
  const set = (i: number, x: number, y: number, z: number, w: number) => out.set([x, y, z, w], i * 4);
  const n = v.near;
  const b = v.body ?? stage0Look(undefined, false);
  set(0, v.width, v.height, v.frame, what);
  set(1, ...v.right, v.tanH);
  set(2, ...v.up, v.width / Math.max(v.height, 1));
  set(3, ...v.fwd, v.gain);
  set(4, ...(n?.centre ?? [0, 0, 0]), b.air ? 1 : 0);
  set(5, ...(n?.axes[0] ?? [1, 0, 0]), (2 * v.tanH) / Math.max(v.height, 1));
  set(6, ...(n?.axes[1] ?? [0, 1, 0]), b.albedo);
  set(7, ...(n?.axes[2] ?? [0, 0, 1]), v.time % 4096);
  set(8, ...(n?.light ?? [0, 0, 1]), v.holeR !== null ? shadowSine(v.holeR) : 0);
  // (the hole: along −r̂ — the camera's rest frame's axes are the ZAMO's r̂, θ̂, φ̂, as the tracer's —, the camera's motion's
  // aberration left out: a stand-in)
  set(9, -1, 0, 0, b.ab);
  set(10, ...b.tint, n?.radius ?? 1);
  set(11, Math.min(1, Math.max(0, v.shutters ?? 0)), Math.min(1, Math.max(0, v.fade ?? 1)), v.earth && v.outlines ? 1 : 0, 0);
  const style = v.style ?? 1;
  set(12, (v.wall ?? 0) % 4096, style, style === 1 && v.wire ? 1 : 0, v.mPerM ?? 1476.625);
  return out;
}

export interface Stage0Look {
  air: boolean;
  albedo: number;
  tint: Vec3;
  /** the figure's a/b — the tracer's EARTH_AB, JUPITER_AB, SATURN_AB (trace.wgsl squashOf) —; 1 a sphere */
  ab: number;
}

/** WGS84's a/b — 1/(1 − f), trace.wgsl EARTH_AB */
export const EARTH_AB = 1 / (1 - WGS84_F);
/** trace.wgsl JUPITER_AB, SATURN_AB */
export const JUPITER_AB = 1.0693750560923805;
export const SATURN_AB = 1.1086012802589948;

/** a body's stand-in look, from its id: the Earth's blue, the giants' ochre, the rest grey; the figures the tracer squashes */
export function stage0Look(id: string | undefined, air: boolean): Stage0Look {
  if (id === "earth") return { air, albedo: 0.35, tint: [0.32, 0.45, 0.62], ab: EARTH_AB };
  if (id === "jupiter") return { air, albedo: 0.5, tint: [0.78, 0.66, 0.5], ab: JUPITER_AB };
  if (id === "saturn") return { air, albedo: 0.5, tint: [0.78, 0.66, 0.5], ab: SATURN_AB };
  if (id === "uranus" || id === "neptune") return { air, albedo: 0.5, tint: [0.5, 0.7, 0.8], ab: 1 };
  if (id === "mars") return { air, albedo: 0.25, tint: [0.75, 0.45, 0.3], ab: 1 };
  return { air, albedo: 0.2, tint: [0.62, 0.62, 0.62], ab: 1 };
}

/** the stage's pipeline and uniform; a bind group a target (its buffers) */
export class Stage0 {
  pipeline: GPUComputePipeline | null = null;
  /** its compile [ms] (performance.now() around createComputePipelineAsync) */
  compileMs = 0;
  failed = false;
  private uniform: GPUBuffer;
  private floats = new Float32Array(STAGE0_FLOATS);
  private binds = new WeakMap<GPUBuffer, GPUBindGroup>();
  /** D27: group 1 — the mesh's lines, the raster's distances and identities (style 1) — its layout, a bind group by lines' target,
   *  and one of 1 × 1 stand-ins (no lines bound) */
  private layout0: GPUBindGroupLayout;
  private layout1: GPUBindGroupLayout;
  private wireBinds = new WeakMap<GPUTexture, { distance: GPUTexture; identity: GPUTexture; bind: GPUBindGroup }>();
  private noWire: GPUBindGroup | null = null;
  /** D32: the Earth's outlines (system/stage0-geo.ts) — their cells' first pieces and the pieces —, empty stand-ins until they load */
  private outlineCells: GPUBuffer;
  private outlinePieces: GPUBuffer;
  private outlinesLoaded = false;
  constructor(private device: GPUDevice) {
    this.uniform = device.createBuffer({
      label: "stage 0 uniform",
      size: STAGE0_FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const C = GPUShaderStage.COMPUTE;
    this.layout0 = device.createBindGroupLayout({
      label: "stage 0",
      entries: [
        { binding: 0, visibility: C, buffer: { type: "uniform" } },
        { binding: 1, visibility: C, buffer: { type: "storage" } },
        { binding: 2, visibility: C, buffer: { type: "storage" } },
        { binding: 3, visibility: C, buffer: { type: "storage" } },
      ],
    });
    this.layout1 = device.createBindGroupLayout({
      label: "stage 0 wire",
      entries: [
        { binding: 0, visibility: C, texture: { sampleType: "float" } },
        { binding: 1, visibility: C, texture: { sampleType: "unfilterable-float" } },
        { binding: 2, visibility: C, texture: { sampleType: "uint" } },
        { binding: 3, visibility: C, buffer: { type: "read-only-storage" } },
        { binding: 4, visibility: C, buffer: { type: "read-only-storage" } },
      ],
    });
    // (the stand-ins: never read — the stage reads the outlines only once loaded, shut.z)
    const empty = (label: string) => device.createBuffer({ label, size: 16, usage: GPUBufferUsage.STORAGE });
    this.outlineCells = empty("stage 0 no outline cells");
    this.outlinePieces = empty("stage 0 no outline pieces");
  }

  /** D32: the Earth's outlines fetched and unpacked off the frame (once, at the device's start — the stage draws without them until
   *  then); the wire bind groups made again with them */
  async loadOutlines(): Promise<void> {
    const geo = await loadStage0Geo(this.device);
    if (!geo) return;
    this.outlineCells.destroy();
    this.outlinePieces.destroy();
    this.outlineCells = geo.cells;
    this.outlinePieces = geo.pieces;
    this.outlinesLoaded = true;
    this.wireBinds = new WeakMap();
    this.noWire = null;
  }
  get outlinesReady(): boolean {
    return this.outlinesLoaded;
  }

  private wireBind(w: { wire: GPUTexture; distance: GPUTexture; identity: GPUTexture } | null): GPUBindGroup {
    const make = (wire: GPUTexture, distance: GPUTexture, identity: GPUTexture) =>
      this.device.createBindGroup({
        label: "stage 0 wire",
        layout: this.layout1,
        entries: [
          { binding: 0, resource: wire.createView() },
          { binding: 1, resource: distance.createView() },
          { binding: 2, resource: identity.createView() },
          { binding: 3, resource: { buffer: this.outlineCells } },
          { binding: 4, resource: { buffer: this.outlinePieces } },
        ],
      });
    if (!w) {
      if (!this.noWire) {
        const tex = (format: GPUTextureFormat) =>
          this.device.createTexture({ label: "stage 0 no wire", size: [1, 1], format, usage: GPUTextureUsage.TEXTURE_BINDING });
        this.noWire = make(tex("rgba8unorm"), tex("rgba32float"), tex("r32uint"));
      }
      return this.noWire;
    }
    const b = this.wireBinds.get(w.wire);
    if (b && b.distance === w.distance && b.identity === w.identity) return b.bind;
    const bind = make(w.wire, w.distance, w.identity);
    this.wireBinds.set(w.wire, { distance: w.distance, identity: w.identity, bind });
    return bind;
  }

  /** compiled once, at the device's start: tiny, it is in before any scene asks for it */
  async compile(): Promise<void> {
    const t0 = performance.now();
    try {
      const module = this.device.createShaderModule({ label: "stage 0", code: stage0WGSL });
      this.pipeline = await this.device.createComputePipelineAsync({
        label: "stage 0",
        layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.layout0, this.layout1] }),
        compute: { module, entryPoint: "stage0" },
      });
    } catch (e) {
      this.failed = true;
      console.warn("stage 0: compile failed", e);
    }
    this.compileMs = performance.now() - t0;
  }

  get ready() {
    return !!this.pipeline;
  }

  encode(
    enc: GPUCommandEncoder,
    target: { accum: GPUBuffer; moments: GPUBuffer; stamps: GPUBuffer; width: number; height: number },
    view: Stage0View,
    pass: GPUComputePassDescriptor,
    /** D27, style 1: the mesh's lines drawn this frame (TerrainRaster.encodeWire), else null */
    wire: { wire: GPUTexture; distance: GPUTexture; identity: GPUTexture } | null = null,
  ): boolean {
    const p = this.pipeline;
    if (!p) return false;
    this.device.queue.writeBuffer(this.uniform, 0, stage0Inputs({ ...view, wire: !!wire, outlines: this.outlinesLoaded }, this.floats));
    let bind = this.binds.get(target.accum);
    if (!bind) {
      bind = this.device.createBindGroup({
        label: "stage 0",
        layout: this.layout0,
        entries: [
          { binding: 0, resource: { buffer: this.uniform } },
          { binding: 1, resource: { buffer: target.accum } },
          { binding: 2, resource: { buffer: target.moments } },
          { binding: 3, resource: { buffer: target.stamps } },
        ],
      });
      this.binds.set(target.accum, bind);
    }
    const cp = enc.beginComputePass(pass);
    cp.setPipeline(p);
    cp.setBindGroup(0, bind);
    cp.setBindGroup(1, this.wireBind(wire));
    cp.dispatchWorkgroups(Math.ceil(target.width / 8), Math.ceil(target.height / 8));
    cp.end();
    return true;
  }

  destroy() {
    this.uniform.destroy();
    this.outlineCells.destroy();
    this.outlinePieces.destroy();
  }
}
