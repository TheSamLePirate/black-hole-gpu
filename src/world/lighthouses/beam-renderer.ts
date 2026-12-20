// The pass « lighthouse beams » (docs/PLAN-PHARES-AAA.md PH5, docs/GRAPHICS-PIPELINE.md « Feux des phares »): the beams' scattered light
// (shaders/lighthouse-beams.wgsl; its reference world/lighthouses/beams.ts beamRadiance) added to the image after the temporal
// histories, the scene's depth stopping each ray. Since 20 Dec 2026 drawn at half the image's resolution — a quarter of its pixels,
// the pass's cost cut to about it — into its own image (its reach in alpha), then brought up and added by « lighthouse beams: up »
// (shaders/lighthouse-beams-up.wgsl, the depth keeping the outlines); `half` false — a measure's lever — draws it whole as before.
// Its pipelines compiled at the first beams (the frame never waits); none drawn before.

import shader from "../../shaders/lighthouse-beams.wgsl" with { type: "text" };
import upShader from "../../shaders/lighthouse-beams-up.wgsl" with { type: "text" };
import { type Beam, HAZE_G, MAX_BEAMS } from "./beams";

const ADD: GPUBlendState = {
  color: { srcFactor: "one", dstFactor: "one", operation: "add" },
  alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
};

export class LighthouseBeamRenderer {
  /** the full-resolution draw (added), the half-resolution one (written), the bringing up (added) */
  private full: GPURenderPipeline | null = null;
  private halfP: GPURenderPipeline | null = null;
  private up: GPURenderPipeline | null = null;
  private pending = false;
  private uniform: GPUBuffer | null = null;
  private upUniform: GPUBuffer | null = null;
  private beams: GPUBuffer | null = null;
  private halfTex: GPUTexture | null = null;
  constructor(private device: GPUDevice) {}
  /** the half-resolution image's size [px] (0 0: none yet) */
  get halfSize(): [number, number] {
    return this.halfTex ? [this.halfTex.width, this.halfTex.height] : [0, 0];
  }
  private compile() {
    const d = this.device;
    this.pending = true;
    const module = d.createShaderModule({ code: shader, label: "lighthouse beams" });
    const upModule = d.createShaderModule({ code: upShader, label: "lighthouse beams: up" });
    const make = (label: string, m: GPUShaderModule, blend: GPUBlendState | undefined) =>
      d.createRenderPipelineAsync({
        label,
        layout: "auto",
        vertex: { module: m, entryPoint: "vs" },
        fragment: { module: m, entryPoint: "fs", targets: [{ format: "rgba16float", blend }] },
        primitive: { topology: "triangle-list" },
      });
    void Promise.all([
      make("lighthouse beams", module, ADD),
      make("lighthouse beams (half)", module, undefined),
      make("lighthouse beams: up", upModule, ADD),
    ]).then(
      ([f, h, u]) => {
        this.full = f;
        this.halfP = h;
        this.up = u;
        this.pending = false;
      },
      () => {
        this.pending = false;
      },
    );
    this.uniform ??= d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.upUniform ??= d.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.beams ??= d.createBuffer({ size: MAX_BEAMS * 64, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  }
  /** `scale`: the radiance's unit [cd/m²] in the target's (the scene's per nit × the pre-exposure); `sigma` the haze's extinction
   *  [1/m]; `eye` the eye's offset from the view's origin [m, the camera's axes]; `mPerM` the depth's unit [m]; `half` the draw at half
   *  resolution then brought up (`stampUp` its timing), else whole */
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
    half = true,
    stampUp?: GPURenderPassTimestampWrites,
  ) {
    if (!beams.length) return;
    const d = this.device;
    if (!this.full && !this.pending) this.compile();
    if (!this.full || !this.halfP || !this.up) return;
    const n = Math.min(MAX_BEAMS, beams.length);
    const data = new Float32Array(n * 16);
    for (let i = 0; i < n; i++) {
      const b = beams[i]!;
      data.set([...b.o, b.intensity, ...b.axis, b.sh, ...b.up, b.sv, ...b.rgb, b.h], i * 16);
    }
    const W = half ? Math.max(1, Math.ceil(target.width / 2)) : target.width;
    const H = half ? Math.max(1, Math.ceil(target.height / 2)) : target.height;
    const tan = Math.tan((fov * Math.PI) / 360);
    d.queue.writeBuffer(
      this.uniform!,
      0,
      new Float32Array([
        (tan * target.width) / target.height,
        tan,
        W,
        H,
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
      layout: (half ? this.halfP : this.full).getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform! } },
        { binding: 1, resource: { buffer: this.beams! } },
        { binding: 2, resource: { buffer: depth } },
      ],
    });
    const full = target.createView({ baseMipLevel: 0, mipLevelCount: 1 });
    if (!half) {
      const pass = enc.beginRenderPass({
        label: "lighthouse beams",
        colorAttachments: [{ view: full, loadOp: "load", storeOp: "store" }],
        timestampWrites: stamp,
      });
      pass.setPipeline(this.full);
      pass.setBindGroup(0, bind);
      pass.draw(3);
      pass.end();
      return;
    }
    if (!this.halfTex || this.halfTex.width !== W || this.halfTex.height !== H) {
      this.halfTex?.destroy();
      this.halfTex = d.createTexture({
        label: "lighthouse beams (half)",
        size: [W, H],
        format: "rgba16float",
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    }
    const pass = enc.beginRenderPass({
      label: "lighthouse beams",
      colorAttachments: [{ view: this.halfTex.createView(), loadOp: "clear", clearValue: [0, 0, 0, 0], storeOp: "store" }],
      timestampWrites: stamp,
    });
    pass.setPipeline(this.halfP);
    pass.setBindGroup(0, bind);
    pass.draw(3);
    pass.end();
    d.queue.writeBuffer(
      this.upUniform!,
      0,
      new Float32Array([target.width, target.height, 0, 0, W, H, 0, 0, depthSize[0]!, depthSize[1]!, mPerM, 0]),
    );
    const upBind = d.createBindGroup({
      layout: this.up.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.upUniform! } },
        { binding: 1, resource: this.halfTex.createView() },
        { binding: 2, resource: { buffer: depth } },
      ],
    });
    const upPass = enc.beginRenderPass({
      label: "lighthouse beams: up",
      colorAttachments: [{ view: full, loadOp: "load", storeOp: "store" }],
      timestampWrites: stampUp,
    });
    upPass.setPipeline(this.up);
    upPass.setBindGroup(0, upBind);
    upPass.draw(3);
    upPass.end();
  }
}
