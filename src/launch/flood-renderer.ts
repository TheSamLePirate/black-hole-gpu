// A launch pad's floodlights on the land about it (docs/PLAN-NAVETTE-HELICOPTERES.md N16): one draw over the image by night, a pad in sight,
// by the scene's depths (src/shaders/pad-flood.wgsl). The pad's own parts take the same lamps where they are drawn (ship.wgsl padFlood).

import type { Vec3 } from "../math/vec3";
import shader from "../shaders/pad-flood.wgsl" with { type: "text" };

/** nothing lit farther from the pad's middle [m] (pad-flood.wgsl REACH) */
export const FLOOD_REACH = 900;
const LAMPS = 7;

/** What it is drawn from, on the camera's axes (x right, y up, z ahead [m]). */
export interface PadFloodView {
  /** the pad's middle from the eye, its lamps, its east, north and up */
  at: Vec3;
  lamps: Vec3[];
  east: Vec3;
  north: Vec3;
  up: Vec3;
  /** the land about it, over the pad's middle (under it: < 0) [m] */
  land: number;
  fov: number;
  /** a display-referred light in the image's units, times how lit the lamps are */
  level: number;
  mPerM: number;
  depth: GPUBuffer;
  depthSize: [number, number];
}

/** The part of the image the lit land may cover, 0 … 1 (x0, y0, x1, y1): its sphere's box; null: behind the eye or out of the picture. */
export function floodBox(at: readonly number[], reach: number, tx: number, ty: number): [number, number, number, number] | null {
  const [x, y, z] = at as [number, number, number];
  if (Math.hypot(x, y, z) <= reach * 1.02) return [0, 0, 1, 1];
  if (z <= -reach) return null;
  // (seen from outside it: the tangents of each axis' plane)
  const side = (c: number, t: number): [number, number] => {
    const d = Math.hypot(c, z);
    if (d <= reach) return [-1, 1];
    const a = Math.atan2(c, z),
      w = Math.asin(reach / d);
    const edge = (b: number) => (Math.abs(b) >= Math.PI / 2 ? Math.sign(b) : Math.max(-1, Math.min(1, Math.tan(b) / t)));
    return [edge(a - w), edge(a + w)];
  };
  const [l, r] = side(x, tx),
    [b, u] = side(y, ty);
  return r <= l || u <= b ? null : [0.5 + 0.5 * l, 0.5 - 0.5 * u, 0.5 + 0.5 * r, 0.5 - 0.5 * b];
}

export class PadFloodRenderer {
  private pipe: GPURenderPipeline | null = null;
  private asked = false;
  private uni: GPUBuffer;
  private U = new Float32Array(4 * (5 + LAMPS));

  constructor(private device: GPUDevice) {
    this.uni = device.createBuffer({
      size: this.U.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      label: "pad: floodlit land",
    });
  }
  get ready() {
    return !!this.pipe;
  }

  /** Compiled when first asked for: until then the image goes without. */
  private prepare() {
    if (this.asked) return;
    this.asked = true;
    const module = this.device.createShaderModule({ code: shader, label: "pad: floodlit land" });
    this.device
      .createRenderPipelineAsync({
        label: "pad: floodlit land",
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
        (e) => console.error("floodlit land:", e),
      );
  }

  /** `T`: the scene, before the pad and the vehicle are drawn into it, before its history. */
  encode(enc: GPUCommandEncoder, V: PadFloodView, T: GPUTexture, stamp: (name: string) => unknown) {
    this.prepare();
    if (!this.pipe || !(V.level > 0)) return;
    const ty = Math.tan((V.fov * Math.PI) / 360),
      tx = (ty * T.width) / T.height;
    const box = floodBox(V.at, FLOOD_REACH, tx, ty);
    if (!box) return;
    const lamps = V.lamps.slice(0, LAMPS);
    const [w, h] = V.depthSize;

    const over = (a: Vec3) => a[0] * V.at[0] + a[1] * V.at[1] + a[2] * V.at[2];
    this.U.fill(0);
    this.U.set([w, h, tx, ty, ...V.up, -over(V.up) - V.land, ...V.east, V.mPerM, ...V.north, V.level]);
    this.U.set([...V.at, lamps.length], 16);
    lamps.forEach((p, i) => this.U.set(p, 20 + 4 * i));
    this.device.queue.writeBuffer(this.uni, 0, this.U);
    const bind = this.device.createBindGroup({
      layout: this.pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uni } },
        { binding: 1, resource: { buffer: V.depth } },
      ],
    });
    const x0 = Math.max(0, Math.floor(box[0] * T.width)),
      y0 = Math.max(0, Math.floor(box[1] * T.height));
    const x1 = Math.min(T.width, Math.ceil(box[2] * T.width)),
      y1 = Math.min(T.height, Math.ceil(box[3] * T.height));
    if (x1 <= x0 || y1 <= y0) return;
    const rp = enc.beginRenderPass({
      label: "pad: floodlit land",
      colorAttachments: [{ view: T.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
      timestampWrites: stamp("pad: floodlit land") as GPURenderPassTimestampWrites | undefined,
    });
    rp.setPipeline(this.pipe);
    rp.setBindGroup(0, bind);
    rp.setScissorRect(x0, y0, x1 - x0, y1 - y0);
    rp.draw(3);
    rp.end();
  }
}
