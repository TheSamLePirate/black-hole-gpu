// Lot 5: AAA volumetric 3D clouds, rain shafts, valley fog & volumetric volcanic geyser steam plumes for Edmunds
// (src/shaders/edmunds-clouds.wgsl). Driven by Earth's full weather system (weatherHere + weatherGpu -> P.wx),
// lazily compiled & allocated ONLY when approaching Edmunds (< 180 km), zero GPU cost elsewhere.
import type { Vec3 } from "./physics";

export interface EdmundsCloudsView {
  camR: Vec3;
  camU: Vec3;
  camF: Vec3;
  tanH: number;
  aspect: number;
  mPerM: number;
  /** Unit surface normal at camera (body-fixed axes), planet radius [m], and exact float64 camera altitude [m]. */
  up: Vec3;
  mR: number;
  camH: number;
  /** K2 star direction in body-fixed axes, irradiance (tracer units), pre-exposure. */
  sunDir: Vec3;
  sunE: Vec3;
  pre: number;
  frame: number;
  /** Wind drift [m] on body-fixed axes + rain intensity (0..1). */
  drift: Vec3;
  rain: number;
  /** Packed weatherGpu params (16 floats: wx0..wx3). */
  wx: Float32Array;
  detail: number;
  timeS: number;
  /** Up to 2 nearby volcanic geyser vent offsets from camera [m] (body-fixed) + plume height [m]. */
  geysers?: readonly { rel: Vec3; height: number }[];
}

interface Gpu {
  uniform: GPUBuffer;
  marchPipe: GPUComputePipeline;
  skyPipe: GPUComputePipeline;
  skyUniform: GPUBuffer;
  compPipe: GPURenderPipeline;
  sampler: GPUSampler;
}

/** the sky's image for the sea [texels], and how often it is made [ms] */
const SKY = [128, 64] as const;
const SKY_EVERY_MS = 1500;

/** Whether there is anything in the air to draw. */
const holds = (v: EdmundsCloudsView) =>
  !!v.geysers?.length ||
  (v.wx[0]! > 0.005 && (v.wx[6]! > 0.005 || v.wx[10]! > 0.005 || v.wx[14]! > 0.005 || v.wx[2]! > 1e-6 || v.rain > 0.02));

export class EdmundsCloudsRenderer {
  ready = false;
  preparing: Promise<void> | null = null;
  private gpu: Gpu | null = null;
  private tex: GPUTexture | null = null;
  private texSize: [number, number] = [0, 0];
  private marchBind: { g: GPUBindGroup; sceneDepth: GPUBuffer; tex: GPUTexture } | null = null;
  private compBind: { g: GPUBindGroup; tex: GPUTexture } | null = null;
  stats = { prepared: 0, draws: 0 };

  constructor(
    private device: GPUDevice,
    private wgsl: string,
  ) {}

  prepare(): Promise<void> {
    if (this.ready) return Promise.resolve();
    return (this.preparing ??= (async () => {
      try {
        const d = this.device;
        if (!this.gpu) {
          const module = d.createShaderModule({ code: this.wgsl, label: "edmunds volumetric clouds" });
          const [marchPipe, skyPipe, compPipe] = await Promise.all([
            d.createComputePipelineAsync({
              label: "edmunds clouds march",
              layout: "auto",
              compute: { module, entryPoint: "marchCs" },
            }),
            d.createComputePipelineAsync({
              label: "edmunds clouds for the sea",
              layout: "auto",
              compute: { module, entryPoint: "skyCs" },
            }),
            d.createRenderPipelineAsync({
              label: "edmunds clouds composite",
              layout: "auto",
              vertex: { module, entryPoint: "compVs" },
              fragment: {
                module,
                entryPoint: "compFs",
                targets: [
                  {
                    format: "rgba16float",
                    blend: {
                      color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
                      alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
                    },
                  },
                ],
              },
              primitive: { topology: "triangle-list" },
            }),
          ]);
          const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === "error");
          if (errors.length)
            throw new Error(`edmunds-clouds.wgsl: ${errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join("; ")}`);
          this.gpu = {
            uniform: d.createBuffer({ size: 15 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
            marchPipe,
            skyPipe,
            skyUniform: d.createBuffer({ size: 15 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
            compPipe,
            sampler: d.createSampler({ magFilter: "linear", minFilter: "linear" }),
          };
        }
        this.ready = true;
        this.stats.prepared++;
      } finally {
        this.preparing = null;
      }
    })());
  }

  release() {
    if (this.preparing || !this.tex) return;
    const t = this.tex;
    this.tex = null;
    this.texSize = [0, 0];
    this.marchBind = null;
    this.compBind = null;
    void this.device.queue.onSubmittedWorkDone().then(() => t.destroy());
  }

  private skyTex: GPUTexture | null = null;
  private skyAt = -1e9;
  private skyGain = 0;
  /**
   * The clouds as the sea mirrors them (the light probe has none of them: the sea shone black under a bright sky, 30 Dec 2026): an image of the whole
   * sky on the axes of the place, made anew every second and a half. `east` and `south`: the place's ways, on the body's axes.
   */
  encodeSky(enc: GPUCommandEncoder, v: EdmundsCloudsView, east: Vec3, south: Vec3, now: number) {
    const g = this.gpu;
    if (!this.ready || !g || !holds(v)) {
      this.skyGain = 0;
      return;
    }
    if (this.skyGain && now - this.skyAt < SKY_EVERY_MS) return;
    this.skyAt = now;
    const d = this.device;
    this.skyTex ??= d.createTexture({
      label: "edmunds clouds for the sea",
      size: [...SKY],
      format: "rgba16float",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    });
    const gain = Math.max(...v.sunE, 1e-30);
    d.queue.writeBuffer(g.skyUniform, 0, this.packed({ ...v, camR: east, camF: south, pre: 1 / gain, frame: 0 }, [...SKY, ...SKY], 1));
    const cp = enc.beginComputePass({ label: "edmunds clouds for the sea" });
    cp.setPipeline(g.skyPipe);
    cp.setBindGroup(
      0,
      d.createBindGroup({
        layout: g.skyPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: g.skyUniform } },
          { binding: 2, resource: this.skyTex.createView() },
        ],
      }),
    );
    cp.dispatchWorkgroups(SKY[0] / 8, SKY[1] / 8);
    cp.end();
    this.skyGain = gain;
  }
  /** that image, and what gives its numbers their light back [the tracer's units]; null: nothing in the air */
  get sky(): { texture: GPUTexture; gain: number } | null {
    return this.skyTex && this.skyGain ? { texture: this.skyTex, gain: this.skyGain } : null;
  }

  private packed(v: EdmundsCloudsView, img: readonly number[], shown: number) {
    const g0 = v.geysers?.[0],
      g1 = v.geysers?.[1],
      u = new Float32Array(15 * 4);
    u.set([...v.camR, v.tanH * v.aspect], 0);
    u.set([...v.camU, v.tanH], 4);
    u.set([...v.camF, v.mPerM], 8);
    u.set([...v.up, v.mR], 12);
    u.set([...v.sunDir, v.frame % 1024], 16);
    u.set([...v.sunE, v.pre], 20);
    u.set(img, 24);
    u.set([...v.drift, v.rain], 28);
    u.set(v.wx.subarray(0, 16), 32);
    u.set([shown, v.detail, v.timeS, v.camH], 48);
    u.set(g0 ? [...g0.rel, g0.height] : [0, 0, 0, 0], 52);
    u.set(g1 ? [...g1.rel, g1.height] : [0, 0, 0, 0], 56);
    return u;
  }

  encode(enc: GPUCommandEncoder, hdr: GPUTexture, sceneDepth: GPUBuffer, v: EdmundsCloudsView, shown?: GPUTexture) {
    const g = this.gpu;
    if (!this.ready || !g) return;
    if (!holds(v)) return;
    const W = hdr.width,
      H = hdr.height;
    const hw = Math.max(1, Math.ceil(W / 2)),
      hh = Math.max(1, Math.ceil(H / 2));
    if (!this.tex || this.texSize[0] !== hw || this.texSize[1] !== hh) {
      this.tex?.destroy();
      this.tex = this.device.createTexture({
        label: "edmunds clouds half",
        size: [hw, hh],
        format: "rgba16float",
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      });
      this.texSize = [hw, hh];
      this.marchBind = null;
      this.compBind = null;
    }
    const u = this.packed(v, [W, H, hw, hh], shown ? shown.width / W : 1);
    this.device.queue.writeBuffer(g.uniform, 0, u);

    if (this.marchBind?.sceneDepth !== sceneDepth || this.marchBind.tex !== this.tex) {
      this.marchBind = {
        sceneDepth,
        tex: this.tex,
        g: this.device.createBindGroup({
          layout: g.marchPipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: g.uniform } },
            { binding: 1, resource: { buffer: sceneDepth } },
            { binding: 2, resource: this.tex.createView() },
          ],
        }),
      };
    }
    const cp = enc.beginComputePass({ label: "edmunds clouds march" });
    cp.setPipeline(g.marchPipe);
    cp.setBindGroup(0, this.marchBind.g);
    cp.dispatchWorkgroups(Math.ceil(hw / 8), Math.ceil(hh / 8));
    cp.end();

    if (this.compBind?.tex !== this.tex) {
      this.compBind = {
        tex: this.tex,
        g: this.device.createBindGroup({
          layout: g.compPipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: g.uniform } },
            { binding: 3, resource: this.tex.createView() },
            { binding: 4, resource: g.sampler },
          ],
        }),
      };
    }
    const drawComp = (target: GPUTexture, label: string, inst: number) => {
      const rp = enc.beginRenderPass({
        label,
        colorAttachments: [{ view: target.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
      });
      rp.setPipeline(g.compPipe);
      rp.setBindGroup(0, this.compBind!.g);
      rp.draw(3, 1, 0, inst);
      rp.end();
    };
    drawComp(hdr, "edmunds clouds composite", 0);
    if (shown) drawComp(shown, "edmunds clouds composite (shown)", 1);
    this.stats.draws++;
  }
}
