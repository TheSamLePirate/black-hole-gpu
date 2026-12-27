// The xenon lights behind the landing Shuttle on the runway, the land and the haze (docs/PLAN-NAVETTE-HELICOPTERES.md N18): one draw over the
// image, by night, on a Shuttle's final and its rollout, by the scene's depths (src/shaders/runway-flood.wgsl). The orbiter takes the same
// lamps where it is drawn (ship.ts ShipView.flood).

import type { Vec3 } from "../math/vec3";
import shader from "../shaders/runway-flood.wgsl" with { type: "text" };
import { BEAM, XENON } from "./runway-lights";

/** The lit runway, on the camera's axes [m] from where what is about the view is given (renderer.othersEye), 0 … 1 how lit. */
export interface RunwayFlood {
  level: number;
  /** the threshold landed over, the runway's axes there, its length, half its width */
  at: Vec3;
  along: Vec3;
  right: Vec3;
  up: Vec3;
  len: number;
  halfWidth: number;
  lamps: [Vec3, Vec3];
  /** each lamp's light on the craft, 0 … 1: its beam there */
  onCraft: [number, number];
  /** what the air scatters [1/m] */
  haze: number;
}

/** What it is drawn from: the flood from the eye itself, the craft that casts its shadow. */
export interface XenonView extends RunwayFlood {
  fov: number;
  /** a display-referred light in the image's units, as lit as the lamps are */
  light: number;
  mPerM: number;

  hull: { at: Vec3; axes: [Vec3, Vec3, Vec3] } | null;
  depth: GPUBuffer;
  depthSize: [number, number];
}

const LABEL = "shuttle: xenon lights";

/** The shader's uniform (runway-flood.wgsl U) for an image `aspect` wide for its height: twelve vec4. */
export function xenonUniform(V: Omit<XenonView, "depth">, aspect: number, into: Float32Array = new Float32Array(48)): Float32Array {
  const ty = Math.tan((V.fov * Math.PI) / 360);
  const H = V.hull;
  into.fill(0);
  into.set([...V.depthSize, ty * aspect, ty]);
  into.set([...V.at, V.mPerM, ...V.along, V.len, ...V.right, V.halfWidth, ...V.up, V.light], 4);
  into.set([...V.lamps[0], XENON.reach, ...V.lamps[1], V.haze], 20);
  if (H) into.set([...H.at, 1, ...H.axes[0], 0, ...H.axes[1], 0, ...H.axes[2], 0], 28);
  into.set([0, BEAM[0], BEAM[1], 0], 44);
  return into;
}

export class XenonRenderer {
  private pipe: GPURenderPipeline | null = null;
  private asked = false;
  private uni: GPUBuffer;
  private U = new Float32Array(4 * 12);

  constructor(private device: GPUDevice) {
    this.uni = device.createBuffer({ size: this.U.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: LABEL });
  }
  get ready() {
    return !!this.pipe;
  }

  /** Compiled when first asked for: until then the image goes without. */
  private prepare() {
    if (this.asked) return;
    this.asked = true;
    const module = this.device.createShaderModule({ code: shader, label: LABEL });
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
        (e) => console.error("xenon lights:", e),
      );
  }

  /** `T`: the scene, before the craft is drawn into it, before its history. */
  encode(enc: GPUCommandEncoder, V: XenonView, T: GPUTexture, stamp: (name: string) => unknown) {
    this.prepare();
    if (!this.pipe || !(V.light > 0)) return;
    this.device.queue.writeBuffer(this.uni, 0, xenonUniform(V, T.width / T.height, this.U) as Float32Array<ArrayBuffer>);
    const bind = this.device.createBindGroup({
      layout: this.pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uni } },
        { binding: 1, resource: { buffer: V.depth } },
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
