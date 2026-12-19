// The pass « lighthouse glints » (Sam, 19 Dec 2026: the lighthouses' lights reflected on the sea; docs/GRAPHICS-PIPELINE.md « Feux
// des phares »): one full-screen triangle adding each lamp's glitter path on the sea (shaders/lighthouse-glints.wgsl; its reference
// world/lighthouses/glints.ts glintRadiance) to the image after the temporal histories, the scene's depth stopping each ray where
// it meets land. Its pipeline compiled at the first glints (the frame never waits); none drawn before.

import shader from "../../shaders/lighthouse-glints.wgsl" with { type: "text" };
import { type Glint, type GlintSea, MAX_GLINTS } from "./glints";

export class LighthouseGlintRenderer {
  private pipeline: GPURenderPipeline | null = null;
  private pending = false;
  private uniform: GPUBuffer | null = null;
  private glints: GPUBuffer | null = null;
  constructor(private device: GPUDevice) {}
  /** `scale`: the radiance's unit [cd/m²] in the target's; `sigma` the haze's extinction [1/m]; `eye` the eye's offset from the
   *  view's origin [m, the camera's axes]; `mPerM` the depth's unit [m]; `sea` the sea under the eye */
  encode(
    enc: GPUCommandEncoder,
    target: GPUTexture,
    depth: GPUBuffer,
    glints: readonly Glint[],
    sea: GlintSea,
    fov: number,
    mPerM: number,
    scale: number,
    sigma: number,
    eye: readonly number[],
    stamp: GPURenderPassTimestampWrites | undefined,
    depthSize: readonly number[],
  ) {
    if (!glints.length) return;
    const d = this.device;
    if (!this.pipeline && !this.pending) {
      this.pending = true;
      const module = d.createShaderModule({ code: shader, label: "lighthouse glints" });
      void d
        .createRenderPipelineAsync({
          label: "lighthouse glints",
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
      this.uniform ??= d.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.glints ??= d.createBuffer({ size: MAX_GLINTS * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    }
    if (!this.pipeline) return;
    const n = Math.min(MAX_GLINTS, glints.length);
    const data = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
      const g = glints[i]!;
      data.set([...g.o, g.cd, ...g.rgb, 0], i * 8);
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
        n,
        depthSize[0]!,
        depthSize[1]!,
        0,
        0,
        eye[0]!,
        eye[1]!,
        eye[2]!,
        0,
        ...sea.up,
        sea.h,
        sea.R,
        sea.slope2,
        0,
        0,
      ]),
    );
    d.queue.writeBuffer(this.glints!, 0, data);
    const bind = d.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform! } },
        { binding: 1, resource: { buffer: this.glints! } },
        { binding: 2, resource: { buffer: depth } },
      ],
    });
    const pass = enc.beginRenderPass({
      label: "lighthouse glints",
      colorAttachments: [{ view: target.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
      timestampWrites: stamp,
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, bind);
    pass.draw(3);
    pass.end();
  }
}
