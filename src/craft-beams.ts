// The flown craft's own beams on the world (docs/PLAN-NAVETTE-HELICOPTERES.md H5): a helicopter's searchlight, any craft's landing and taxi
// lights, by night, on the ground, the trees, the buildings, in the haze: one draw over the image, by the scene's depths and its own colours
// (src/shaders/craft-beams.wgsl), before the craft is drawn into it. None lit, or by day: neither pass nor program.

import shader from "./shaders/craft-beams.wgsl" with { type: "text" };
import trace from "./shaders/trace.wgsl" with { type: "text" };
import { wgslClosure } from "./system/wgsl-library";

type V3 = [number, number, number];
/** A beam: its lamp, its way, its cone's cosine, how far its light holds [m] — on the craft's axes, or the camera's. */
export interface CraftBeam {
  p: V3;
  d: V3;
  cone: number;
  reach: number;
}
export const MAX_BEAMS = 4;
/** how far each kind of lamp holds its light [m]: a searchlight's 35 million candelas, a landing light's 600 000, a taxi light's */
export const REACH = { search: 420, landing: 190, taxi: 55, turnoff: 30 } as const;
/** what a clear night's air scatters of them [1/m] */
export const HAZE = 5e-4;
/** a searchlight's cone */
export const SEARCH_CONE = Math.cos((8.5 * Math.PI) / 180);

/** The paved runway about, on the camera's axes: its published frame's way and right, the eye's place in it [m], its size [m], its
 *  designation (1 … 36), how dry it is (0 … 1). */
export interface BeamRunway {
  along: V3;
  across: V3;
  eye: [number, number];
  len: number;
  halfWidth: number;
  number: number;
  dry: number;
}

/** The program, the runway's paint the tracer's own (trace.wgsl runwayPaint): the markings its beads light are the ones drawn. */
export function craftBeamsShader(): string {
  const { functions } = wgslClosure(trace, ["runwayPaint"]);
  return shader.replace(/\/\/ BEGIN_RUNWAY_PAINT[\s\S]*?\/\/ END_RUNWAY_PAINT/, () => [...functions.values()].join("\n"));
}

export interface BeamView {
  /** from the eye, on the camera's axes */
  beams: CraftBeam[];
  up: V3;
  runway: BeamRunway | null;
  fov: number;
  /** a display-referred light in the image's units, 0 by day */
  light: number;
  haze: number;
  mPerM: number;
  depth: GPUBuffer;
  depthSize: [number, number];
  /** the craft's own mask from its cockpit (ship.ts ownMaskOf), its box in the image [px] */
  own: { tex: GPUTexture; rect: ArrayLike<number> };
}
const LABEL = "ship: beams on the world";
/** the beams' first float in the uniform */
const BEAMS_AT = 28;
const FLOATS = BEAMS_AT + MAX_BEAMS * 8;

/** The shader's uniform (craft-beams.wgsl U) for an image `aspect` wide for its height. */
export function beamUniform(
  V: Omit<BeamView, "depth" | "own"> & { own: { rect: ArrayLike<number> } },
  aspect: number,
  into: Float32Array = new Float32Array(FLOATS),
): Float32Array {
  const ty = Math.tan((V.fov * Math.PI) / 360);
  into.fill(0);
  const n = Math.min(V.beams.length, MAX_BEAMS);
  into.set([...V.depthSize, ty * aspect, ty, V.mPerM, V.light, n, V.haze, ...V.up, 0, ...Array.from(V.own.rect)]);
  const R = V.runway;
  if (R) into.set([...R.along, R.eye[0], ...R.across, R.eye[1], R.len, R.halfWidth, R.number, R.dry], 16);
  for (let i = 0; i < n; i++) {
    const b = V.beams[i]!;
    into.set([...b.p, b.reach, ...b.d, b.cone], BEAMS_AT + 8 * i);
  }
  return into;
}

/** The searchlight's way eased to where it is turned to (craft axes), at most `rate` [rad/s]. */
export function turnBeam(now: V3, to: V3, dt: number, rate = 1.6): V3 {
  const c = Math.min(Math.max(now[0] * to[0] + now[1] * to[1] + now[2] * to[2], -1), 1);
  const a = Math.acos(c);
  const k = a < 1e-4 ? 1 : Math.min((rate * dt) / a, 1);
  const v = now.map((x, i) => x + (to[i]! - x) * k) as V3;
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export class CraftBeams {
  private pipe: GPURenderPipeline | null = null;
  private asked = false;
  private uni: GPUBuffer;
  private U = new Float32Array(FLOATS);
  private copy: GPUTexture | null = null;

  constructor(private device: GPUDevice) {
    this.uni = device.createBuffer({ size: this.U.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: LABEL });
  }
  get ready() {
    return !!this.pipe;
  }
  /** its textures' weight [bytes] */
  get bytes() {
    return this.copy ? this.copy.width * this.copy.height * 8 : 0;
  }

  /** Compiled when first asked for: until then the image goes without. */
  private prepare() {
    if (this.asked) return;
    this.asked = true;
    const module = this.device.createShaderModule({ code: craftBeamsShader(), label: LABEL });
    this.device
      .createRenderPipelineAsync({
        label: LABEL,
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: {
          module,
          entryPoint: "fs",
          targets: [
            {
              format: "rgba16float",
              blend: { color: { srcFactor: "one", dstFactor: "one" }, alpha: { srcFactor: "zero", dstFactor: "one" } },
            },
          ],
        },
        primitive: { topology: "triangle-list" },
      })
      .then(
        (p) => void (this.pipe = p),
        (e) => console.error("craft beams:", e),
      );
  }

  /** `T`: the scene, before the craft is drawn into it, before its history. */
  encode(enc: GPUCommandEncoder, V: BeamView, T: GPUTexture, stamp: (name: string) => unknown) {
    if (!(V.light > 0) || !V.beams.length) return;
    this.prepare();
    if (!this.pipe) return;
    if (this.copy?.width !== T.width || this.copy.height !== T.height) {
      this.copy?.destroy();
      this.copy = this.device.createTexture({
        label: `${LABEL}: the image without them`,
        size: [T.width, T.height],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
    }
    enc.copyTextureToTexture({ texture: T, mipLevel: 0 }, { texture: this.copy }, [T.width, T.height]);
    this.device.queue.writeBuffer(this.uni, 0, beamUniform(V, T.width / T.height, this.U) as Float32Array<ArrayBuffer>);
    const bind = this.device.createBindGroup({
      layout: this.pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uni } },
        { binding: 1, resource: { buffer: V.depth } },
        { binding: 2, resource: this.copy.createView() },
        { binding: 3, resource: V.own.tex.createView() },
      ],
    });
    const rp = enc.beginRenderPass({
      label: LABEL,
      colorAttachments: [{ view: T.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
      timestampWrites: stamp(LABEL) as GPURenderPassTimestampWrites | undefined,
    });
    rp.setPipeline(this.pipe);
    rp.setBindGroup(0, bind);
    rp.draw(3);
    rp.end();
  }
}
