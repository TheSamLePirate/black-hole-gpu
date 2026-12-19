// The pass « lighthouse beams » (docs/PLAN-PHARES-AAA.md PH5, docs/GRAPHICS-PIPELINE.md « Feux des phares »): one full-screen triangle
// adding the beams' scattered light (shaders/lighthouse-beams.wgsl; its reference world/lighthouses/beams.ts beamRadiance) to the
// image after the temporal histories, the scene's depth stopping each ray. Its pipeline compiled at the first beams (the frame never
// waits); none drawn before.

import shader from "../../shaders/lighthouse-beams.wgsl" with { type: "text" };
import { type Beam, HAZE_G, MAX_BEAMS } from "./beams";

export class LighthouseBeamRenderer {
  private pipeline: GPURenderPipeline | null = null;
  private pending = false;
  private uniform: GPUBuffer | null = null;
  private beams: GPUBuffer | null = null;
  constructor(private device: GPUDevice) {}
  /** `scale`: the radiance's unit [cd/m²] in the target's (the scene's per nit × the pre-exposure); `sigma` the haze's extinction
   *  [1/m]; `eye` the eye's offset from the view's origin [m, the camera's axes]; `mPerM` the depth's unit [m] */
  encode(
    enc: GPUCommandEncoder,
    target: GPUTexture,
    depth: GPUBuffer,
    beams: readonly Beam[],
    fov: number,
    mPerM: number,
    scale: number,
    sigma: number,
    eye: readonly number[],
    stamp: GPURenderPassTimestampWrites | undefined,
    depthSize: readonly number[],
  ) {
    if (!beams.length) return;
    const d = this.device;
    if (!this.pipeline && !this.pending) {
      this.pending = true;
      const module = d.createShaderModule({ code: shader, label: "lighthouse beams" });
      void d
        .createRenderPipelineAsync({
          label: "lighthouse beams",
          layout: "auto",
          vertex: { module, entryPoint: "vs" },
          fragment: {
            module,
            entryPoint: "fs",
            targets: [
              {
                format: "rgba16float",
                blend: {
                  color: { srcFactor: "one", dstFactor: "one", operation: "add" },
                  alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
                },
              },
            ],
          },
          primitive: { topology: "triangle-list" },
        })
        .then(
          (p) => {
            this.pipeline = p;
            this.pending = false;
          },
          () => {
            this.pending = false;
          },
        );
      this.uniform ??= d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.beams ??= d.createBuffer({ size: MAX_BEAMS * 64, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    }
    if (!this.pipeline) return;
    const n = Math.min(MAX_BEAMS, beams.length);
    const data = new Float32Array(n * 16);
    for (let i = 0; i < n; i++) {
      const b = beams[i]!;
      data.set([...b.o, b.intensity, ...b.axis, b.sh, ...b.up, b.sv, ...b.rgb, b.h], i * 16);
    }
    const tan = Math.tan((fov * Math.PI) / 360);
    d.queue.writeBuffer(
      this.uniform!,
      0,
      new Float32Array([
        (tan * target.width) / target.height,
        tan,
        target.width,
        target.height,
        mPerM,
        scale,
        sigma,
        HAZE_G,
        depthSize[0]!,
        depthSize[1]!,
        n,
        0,
        eye[0]!,
        eye[1]!,
        eye[2]!,
        0,
      ]),
    );
    d.queue.writeBuffer(this.beams!, 0, data);
    const bind = d.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform! } },
        { binding: 1, resource: { buffer: this.beams! } },
        { binding: 2, resource: { buffer: depth } },
      ],
    });
    const pass = enc.beginRenderPass({
      label: "lighthouse beams",
      colorAttachments: [{ view: target.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
      timestampWrites: stamp,
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, bind);
    pass.draw(3);
    pass.end();
  }
}
