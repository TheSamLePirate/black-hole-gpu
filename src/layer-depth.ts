// One depth for the raster layers drawn after the scene's occlusion depth (PLAN-EDMUNDS-AAA E1, 21 Dec 2026; layer-depth.wgsl).
//
// Edmunds' decors, forest and Brand's camp were each tested against the ground alone (`sceneDepth`), and the astronaut and the
// living ground after them too: a tree behind a strider covered it, the grass covered the trunks and the legs standing in it.
// Each opaque layer now writes its distance into `sceneDepth` once drawn (the nearer kept), so what comes after sees it.
// `merges` counts the merges encoded (the e2e's witness: the layers drawn, their depth given); `skip` (a measuring lever) drops
// them all — the old behaviour, the negative witness.

/** A merge's slot: its own uniform, so that several merges in one frame each read theirs (`writeBuffer`s land before the work). */
export type LayerDepthSlot = 0 | 1 | 2 | 3;
const SLOTS = 4;

export class LayerDepth {
  ready = false;
  private preparing: Promise<void> | null = null;
  private gpu: { box: GPUComputePipeline; log: GPUComputePipeline; uniforms: GPUBuffer[] } | null = null;
  private binds: ({ g: GPUBindGroup; tex: GPUTexture; depth: GPUBuffer } | null)[] = Array(SLOTS).fill(null);
  /** the merges encoded since the last reset (by kind) — a witness for the e2e */
  stats = { box: 0, log: 0, failed: 0 };
  /** a measuring lever: no merge (each layer tested against the ground alone, as before 21 Dec 2026) */
  skip = false;

  constructor(
    private device: GPUDevice,
    private wgsl: string,
  ) {}

  prepare(): Promise<void> {
    if (this.ready) return Promise.resolve();
    return (this.preparing ??= (async () => {
      try {
        const d = this.device;
        const module = d.createShaderModule({ code: this.wgsl, label: "layer depth" });
        const [box, log] = await Promise.all([
          d.createComputePipelineAsync({ label: "layer depth: box", layout: "auto", compute: { module, entryPoint: "mergeBox" } }),
          d.createComputePipelineAsync({ label: "layer depth: log", layout: "auto", compute: { module, entryPoint: "mergeLog" } }),
        ]);
        const uniforms = Array.from({ length: SLOTS }, (_, i) =>
          d.createBuffer({ label: `layer depth ${i}`, size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
        );
        this.gpu = { box, log, uniforms };
        this.ready = true;
      } catch (e) {
        this.stats.failed++;
        console.error("layer depth:", e);
      } finally {
        this.preparing = null;
      }
    })());
  }

  private bind(slot: LayerDepthSlot, pipe: GPUComputePipeline, binding: 2 | 3, tex: GPUTexture, depth: GPUBuffer): GPUBindGroup {
    const b = this.binds[slot];
    if (b && b.tex === tex && b.depth === depth) return b.g;
    const g = this.device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.gpu!.uniforms[slot]! } },
        { binding: 1, resource: { buffer: depth } },
        { binding, resource: tex.createView() },
      ],
    });
    this.binds[slot] = { g, tex, depth };
    return g;
  }

  private write(slot: LayerDepthSlot, W: number, H: number, x0: number, y0: number, b: number[], c: number[]) {
    const buf = new ArrayBuffer(48);
    new Uint32Array(buf, 0, 4).set([W, H, x0, y0]);
    new Float32Array(buf, 16, 8).set([...b, ...c]);
    this.device.queue.writeBuffer(this.gpu!.uniforms[slot]!, 0, buf);
  }

  /** A meshbox's resolved distance (`resDepth`: r over its coverage g, metres), its corner at (x0, y0) of the W × H image,
   *  into `sceneDepth` (M; mPerM metres a unit). */
  mergeBox(
    enc: GPUCommandEncoder,
    slot: LayerDepthSlot,
    sceneDepth: GPUBuffer,
    W: number,
    H: number,
    tex: GPUTexture,
    x0: number,
    y0: number,
    mPerM: number,
  ) {
    if (this.skip) return;
    if (!this.ready) {
      void this.prepare();
      return;
    }
    const g = this.gpu!;
    this.write(slot, W, H, Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0)), [mPerM, 0, 0, 0], [0, 0, 0, 0]);
    const pass = enc.beginComputePass({ label: "layer depth: box" });
    pass.setPipeline(g.box);
    pass.setBindGroup(0, this.bind(slot, g.box, 2, tex, sceneDepth));
    pass.dispatchWorkgroups(Math.ceil(tex.width / 8), Math.ceil(tex.height / 8));
    pass.end();
    this.stats.box++;
  }

  /** A depth target of the image's size written as log2(z / near) / log2(far / near) over the view's z (edmunds-forest.wgsl
   *  clipDepth), into `sceneDepth`: z → the distance along the pixel's ray (tanHA = tan(fov/2)·aspect, tanH = tan(fov/2)). */
  mergeLog(
    enc: GPUCommandEncoder,
    slot: LayerDepthSlot,
    sceneDepth: GPUBuffer,
    tex: GPUTexture,
    mPerM: number,
    tanHA: number,
    tanH: number,
    near: number,
    far: number,
  ) {
    if (this.skip) return;
    if (!this.ready) {
      void this.prepare();
      return;
    }
    const g = this.gpu!;
    this.write(slot, tex.width, tex.height, 0, 0, [mPerM, tanHA, tanH, 0], [near, Math.log2(far / near), 0, 0]);
    const pass = enc.beginComputePass({ label: "layer depth: log" });
    pass.setPipeline(g.log);
    pass.setBindGroup(0, this.bind(slot, g.log, 3, tex, sceneDepth));
    pass.dispatchWorkgroups(Math.ceil(tex.width / 8), Math.ceil(tex.height / 8));
    pass.end();
    this.stats.log++;
  }
}
