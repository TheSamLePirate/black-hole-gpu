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
  /** (PLAN-DRONE-AAA D3) the photos' frames: each its picture (`key` names it: its texture made once), its corners top-left,
   *  top-right, bottom-right, bottom-left relative to the camera [m], its opacity */
  photos?: { key: string; corners: readonly (readonly [number, number, number])[]; opacity: number; bitmap: ImageBitmap }[];
}

/** the photos drawn at most a frame */
export const MAX_PHOTOS = 16;

const U_FLOATS = 7 * 4;

export class GisLinesPass {
  private module: GPUShaderModule | null = null;
  private ubuf: GPUBuffer | null = null;
  private segBuf: GPUBuffer | null = null;
  private veilBuf: GPUBuffer | null = null;
  private noTex: GPUTexture | null = null;
  /** (B5, LOAD-4: compiled asynchronously at their first use — a draw waits for its own, the frame never does; a refusal asked again) */
  private pipes = new Map<string, GPURenderPipeline | null>();
  /** (D3) the photos' pictures on the GPU, by key, with the frame they were last drawn at (dropped 120 frames unused) */
  private photoTex = new Map<string, { tex: GPUTexture; at: number }>();
  private photoBuf: GPUBuffer | null = null;
  private sampler: GPUSampler | null = null;
  frame: LinesFrame | null = null;
  /** measuring levers: the curtains, the lines, the photos drawn (all by default) */
  levers = { veil: true, segs: true, photos: true };
  /** frames drawn, the last one's segments, curtain vertices and photos (the pass's measure), the photos' pictures held */
  stats = { drawn: 0, segs: 0, veil: 0, photos: 0, pictures: 0 };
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

  private pipe(format: GPUTextureFormat, kind: "seg" | "veil" | "photo"): GPURenderPipeline | null {
    const key = `${kind}:${format}`;
    if (!this.pipes.has(key)) {
      this.pipes.set(key, null);
      void this.device
        .createRenderPipelineAsync({
          label: `gis lines ${kind}`,
          layout: "auto",
          vertex: { module: this.module!, entryPoint: `${kind}Vs` },
          fragment: {
            module: this.module!,
            entryPoint: `${kind}Fs`,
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
        })
        .then(
          (p) => this.pipes.set(key, p),
          () => this.pipes.delete(key),
        );
    }
    return this.pipes.get(key) ?? null;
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
    craft?: {
      tex: GPUTexture;
      mask: GPUTexture;
      rect: readonly [number, number, number, number];
      /** its motion pass's target over its box (w: its distance), when drawn this frame */
      dist?: GPUTexture | null;
    } | null,
  ) {
    const F = this.frame;
    const photos = this.levers.photos ? (F?.photos ?? []).slice(0, MAX_PHOTOS) : [];
    if (!F || (!F.nSegs && !F.nVeil && !photos.length)) return;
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
    u.set([F.fadeNear, craft?.dist ? 1 : 0, 0, 0], 24);
    const distView = (craft?.dist ?? this.noTex!).createView();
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
          { binding: 9, resource: distView },
          extra,
        ],
      });
    // (the photos first — their frames' edges, lines, over them —, each its picture: made on the GPU at its first showing)
    if (photos.length) {
      const q = new Float32Array(photos.length * 20);
      photos.forEach((ph, k) => {
        ph.corners.forEach((c, j) => q.set(c, 20 * k + 4 * j));
        q[20 * k + 16] = ph.opacity;
      });
      this.photoBuf = this.buffer(this.photoBuf, q.byteLength, "gis lines photos");
      d.queue.writeBuffer(this.photoBuf, 0, q);
      this.sampler ??= d.createSampler({
        magFilter: "linear",
        minFilter: "linear",
        addressModeU: "clamp-to-edge",
        addressModeV: "clamp-to-edge",
      });
      const p = this.pipe(format, "photo");
      if (p) pass.setPipeline(p);
      if (p)
        photos.forEach((ph, k) => {
          let T = this.photoTex.get(ph.key);
          if (!T) {
            const w = ph.bitmap.width,
              h = ph.bitmap.height;
            const tex = d.createTexture({
              label: `gis photo ${ph.key}`,
              size: [w, h],
              format: "rgba8unorm",
              usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
            });
            d.queue.copyExternalImageToTexture({ source: ph.bitmap }, { texture: tex }, [w, h]);
            T = { tex, at: 0 };
            this.photoTex.set(ph.key, T);
          }
          T.at = this.stats.drawn;
          pass.setBindGroup(
            0,
            d.createBindGroup({
              layout: p.getBindGroupLayout(0),
              entries: [
                { binding: 0, resource: { buffer: this.ubuf! } },
                { binding: 1, resource: { buffer: depth } },
                { binding: 2, resource: (craft?.tex ?? this.noTex!).createView() },
                { binding: 3, resource: (craft?.mask ?? this.noTex!).createView() },
                { binding: 9, resource: distView },
                { binding: 6, resource: T.tex.createView() },
                { binding: 7, resource: this.sampler! },
                { binding: 8, resource: { buffer: this.photoBuf! } },
              ],
            }),
          );
          pass.draw(6, 1, 0, k);
        });
    }
    // (the curtains first: the lines over them)
    const veil = F.nVeil && this.levers.veil ? this.pipe(format, "veil") : null;
    if (veil) {
      const p = veil;
      pass.setPipeline(p);
      pass.setBindGroup(0, common(p, { binding: 5, resource: { buffer: this.veilBuf } }));
      pass.draw(F.nVeil);
    }
    const seg = F.nSegs && this.levers.segs ? this.pipe(format, "seg") : null;
    if (seg) {
      const p = seg;
      pass.setPipeline(p);
      pass.setBindGroup(0, common(p, { binding: 4, resource: { buffer: this.segBuf } }));
      pass.draw(6, F.nSegs);
    }
    pass.end();
    this.stats.drawn++;
    this.stats.segs = F.nSegs;
    this.stats.veil = F.nVeil;
    this.stats.photos = photos.length;
    // (a photo's picture not drawn for 120 frames: freed)
    for (const [k, T] of this.photoTex)
      if (this.stats.drawn - T.at > 120) {
        T.tex.destroy();
        this.photoTex.delete(k);
      }
    this.stats.pictures = this.photoTex.size;
  }

  /** The GPU's resources dropped (the device lost, the lines off for good). */
  dispose() {
    this.ubuf?.destroy();
    this.segBuf?.destroy();
    this.veilBuf?.destroy();
    this.noTex?.destroy();
    this.photoBuf?.destroy();
    for (const T of this.photoTex.values()) T.tex.destroy();
    this.photoTex.clear();
    this.sampler = null;
    this.ubuf = this.segBuf = this.veilBuf = this.photoBuf = null;
    this.noTex = null;
    this.pipes.clear();
    this.module = null;
  }
}
