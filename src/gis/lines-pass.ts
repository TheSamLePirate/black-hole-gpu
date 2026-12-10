// The GIS's lines at their height, their GPU pass (docs/PLAN-DRONE-AAA.md D1; shaders/gis-lines.wgsl; docs/GRAPHICS-PIPELINE.md
// « gis lines »): the timed tracks' lines and curtains over the canvas after the display and the drape, hidden by the scene's depth
// and kept off the flown craft. Made at its first use, encoded only while a line is shown: with none it costs nothing.

import shader from "../shaders/gis-lines.wgsl" with { type: "text" };

type Vec3 = [number, number, number];

/** What the pass needs of the frame, set by the page (main.ts) before the renderer draws. */
export interface LinesFrame {
  /** the camera's right, up, forward in Earth-fixed axes */
  right: Vec3;
  up: Vec3;
  fwd: Vec3;
  /** the vertical field [°] */
  fov: number;
  /** segments (gis/lines.ts packLines: SEG_FLOATS each) and curtain vertices (VEIL_FLOATS each), relative to the camera */
  segs: Float32Array;
  nSegs: number;
  veil: Float32Array;
  nVeil: number;
  /** lines faded within this distance of the eye [m] (0: none) */
  fadeNear: number;
}

const U_FLOATS = 7 * 4;

export class GisLinesPass {
  private module: GPUShaderModule | null = null;
  private ubuf: GPUBuffer | null = null;
  private segBuf: GPUBuffer | null = null;
  private veilBuf: GPUBuffer | null = null;
  private noTex: GPUTexture | null = null;
  private pipes = new Map<string, GPURenderPipeline>();
  frame: LinesFrame | null = null;
  /** measuring levers: the curtains, the lines drawn (both by default) */
  levers = { veil: true, segs: true };
  /** frames drawn, the last one's segments and curtain vertices (the pass's measure) */
  stats = { drawn: 0, segs: 0, veil: 0 };
  constructor(private device: GPUDevice) {}

  private ensure() {
    if (this.ubuf) return;
    const d = this.device;
    this.ubuf = d.createBuffer({ label: "gis lines", size: U_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.noTex = d.createTexture({ label: "gis lines none", size: [1, 1], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING });
    this.module = d.createShaderModule({ code: shader, label: "gis lines" });
  }

  /** A storage buffer at least `bytes` long (grown by doubling; never below 4 KiB). */
  private buffer(cur: GPUBuffer | null, bytes: number, label: string): GPUBuffer {
    if (cur && cur.size >= bytes) return cur;
    cur?.destroy();
    let size = 4096;
    while (size < bytes) size *= 2;
    return this.device.createBuffer({ label, size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  }

  private pipe(format: GPUTextureFormat, kind: "seg" | "veil") {
    const key = `${kind}:${format}`;
    let p = this.pipes.get(key);
    if (!p) {
      p = this.device.createRenderPipeline({
        label: `gis lines ${kind}`,
        layout: "auto",
        vertex: { module: this.module!, entryPoint: kind === "seg" ? "segVs" : "veilVs" },
        fragment: {
          module: this.module!,
          entryPoint: kind === "seg" ? "segFs" : "veilFs",
          targets: [
            {
              format,
              blend: {
                color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
                alpha: { srcFactor: "zero", dstFactor: "one" },
              },
            },
          ],
        },
        primitive: { topology: "triangle-list" },
      });
      this.pipes.set(key, p);
    }
    return p;
  }

  /**
   * Draws the lines over `out` (the canvas: its format and size), hidden by the scene's depth (`depth`, depthW × depthH, in units of
   * `mPerM` metres) and kept off the flown craft (`craft`, as the drape's).
   */
  encode(
    enc: GPUCommandEncoder,
    out: GPUTextureView,
    format: GPUTextureFormat,
    outW: number,
    outH: number,
    depth: GPUBuffer,
    depthW: number,
    depthH: number,
    mPerM: number,
    hdr: boolean,
    stamp?: () => GPURenderPassTimestampWrites | undefined,
    craft?: { tex: GPUTexture; mask: GPUTexture; rect: readonly [number, number, number, number] } | null,
  ) {
    const F = this.frame;
    if (!F || (!F.nSegs && !F.nVeil)) return;
    this.ensure();
    const d = this.device;
    const u = new Float32Array(U_FLOATS);
    u.set(F.right, 0);
    u.set(F.up, 4);
    u.set(F.fwd, 8);
    const tan = Math.tan((F.fov * Math.PI) / 360);
    u.set([(tan * outW) / outH, tan, outW, outH], 12);
    u.set([depthW, depthH, mPerM, hdr ? 1 : 0], 16);
    u.set(craft ? craft.rect : [0, 0, 0, 0], 20);
    u.set([F.fadeNear, 0, 0, 0], 24);
    d.queue.writeBuffer(this.ubuf!, 0, u);
    this.segBuf = this.buffer(this.segBuf, Math.max(16, F.nSegs * 48), "gis lines segments");
    this.veilBuf = this.buffer(this.veilBuf, Math.max(16, F.nVeil * 32), "gis lines curtains");
    if (F.nSegs) d.queue.writeBuffer(this.segBuf, 0, F.segs.buffer, F.segs.byteOffset, F.nSegs * 48);
    if (F.nVeil) d.queue.writeBuffer(this.veilBuf, 0, F.veil.buffer, F.veil.byteOffset, F.nVeil * 32);
    const pass = enc.beginRenderPass({
      label: "gis lines",
      colorAttachments: [{ view: out, loadOp: "load", storeOp: "store" }],
      timestampWrites: stamp?.(),
    });
    const common = (p: GPURenderPipeline, extra: GPUBindGroupEntry) =>
      d.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.ubuf! } },
          { binding: 1, resource: { buffer: depth } },
          { binding: 2, resource: (craft?.tex ?? this.noTex!).createView() },
          { binding: 3, resource: (craft?.mask ?? this.noTex!).createView() },
          extra,
        ],
      });
    // (the curtains first: the lines over them)
    if (F.nVeil && this.levers.veil) {
      const p = this.pipe(format, "veil");
      pass.setPipeline(p);
      pass.setBindGroup(0, common(p, { binding: 5, resource: { buffer: this.veilBuf } }));
      pass.draw(F.nVeil);
    }
    if (F.nSegs && this.levers.segs) {
      const p = this.pipe(format, "seg");
      pass.setPipeline(p);
      pass.setBindGroup(0, common(p, { binding: 4, resource: { buffer: this.segBuf } }));
      pass.draw(6, F.nSegs);
    }
    pass.end();
    this.stats.drawn++;
    this.stats.segs = F.nSegs;
    this.stats.veil = F.nVeil;
  }

  /** The GPU's resources dropped (the device lost, the lines off for good). */
  dispose() {
    this.ubuf?.destroy();
    this.segBuf?.destroy();
    this.veilBuf?.destroy();
    this.noTex?.destroy();
    this.ubuf = this.segBuf = this.veilBuf = null;
    this.noTex = null;
    this.pipes.clear();
    this.module = null;
  }
}
