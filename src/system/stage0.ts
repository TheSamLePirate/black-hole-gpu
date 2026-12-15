// Stage 0 (PLAN-REGLAGES-MACHINES B2) — the image while no tracer kernel of the scene can draw it (shaders/stage0.wgsl): a small
// module compiled once at the device's start, its own bind group (a uniform and the target's accum, moments and stamps), dispatched
// by the renderer in traceVariant's last case — where the frame used to keep the last image (class A). The inputs are pure
// (stage0Inputs, tested under Bun); the GPU side only writes them.

import stage0WGSL from "../shaders/stage0.wgsl" with { type: "text" };
import { WGS84_F } from "./ellipsoid";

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
}

/** C4: how long stage 0 takes to fade out over the scene's image come back [ms] */
export const STAGE0_FADE_MS = 600;

export const STAGE0_FLOATS = 12 * 4;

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
  set(11, Math.min(1, Math.max(0, v.shutters ?? 0)), Math.min(1, Math.max(0, v.fade ?? 1)), 0, 0);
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
  constructor(private device: GPUDevice) {
    this.uniform = device.createBuffer({
      label: "stage 0 uniform",
      size: STAGE0_FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
  }

  /** compiled once, at the device's start: tiny, it is in before any scene asks for it */
  async compile(): Promise<void> {
    const t0 = performance.now();
    try {
      const module = this.device.createShaderModule({ label: "stage 0", code: stage0WGSL });
      this.pipeline = await this.device.createComputePipelineAsync({
        label: "stage 0",
        layout: "auto",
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
  ): boolean {
    const p = this.pipeline;
    if (!p) return false;
    this.device.queue.writeBuffer(this.uniform, 0, stage0Inputs(view, this.floats));
    let bind = this.binds.get(target.accum);
    if (!bind) {
      bind = this.device.createBindGroup({
        label: "stage 0",
        layout: p.getBindGroupLayout(0),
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
    cp.dispatchWorkgroups(Math.ceil(target.width / 8), Math.ceil(target.height / 8));
    cp.end();
    return true;
  }

  destroy() {
    this.uniform.destroy();
  }
}
