// The GIS drape's GPU pass (docs/PLAN-GIS-VIEWER-AAA.md G2; shaders/gis-drape.wgsl; docs/GRAPHICS-PIPELINE.md « gis drape »):
// the atlas's pictures (drape-atlas.ts) in one texture array, laid over the output after the display — after every temporal
// pass, so a line stays sharp and leaves no trail —, on the ground only: tested against the scene's depth and the Earth's
// visibility. Its resources and pipeline are made at its first use: with no GIS layer shown it costs nothing (not encoded).
// (G5, 4th lot) Three targets, one texture array each — the ground's, the roofs', the decks' (model.ts DrapeTarget) —, made at
// their first picture: each pixel classified by what the raster drew there (its code) and read from its target's array only.

import shader from "../shaders/gis-drape.wgsl" with { type: "text" };
import { DRAPE_LEVELS, DRAPE_PX, type DrapeGeo, type DrapeLevel, levelKey } from "./drape-math";
import { DRAPE_TARGETS, type DrapeTarget } from "./model";

type Vec3 = [number, number, number];

/** What the pass needs of the frame, set by the page (main.ts) before the renderer draws. */
export interface DrapeFrame {
  /** the camera's right, up, forward in Earth-fixed axes */
  right: Vec3;
  up: Vec3;
  fwd: Vec3;
  geo: DrapeGeo;
  /** the vertical field [°] */
  fov: number;
  levels: DrapeLevel[];
  /** the far fade [m] */
  fade: [number, number];
}

const U_FLOATS = (10 + DRAPE_LEVELS) * 4;

export class GisDrapePass {
  /** each target's texture array (null: none yet — the empty one bound) */
  private tex: (GPUTexture | null)[] = [null, null, null];
  private views: (GPUTextureView | null)[] = [null, null, null];
  private empty: GPUTexture | null = null;
  private emptyView: GPUTextureView | null = null;
  /** (B5, LOAD-4: compiled asynchronously at its first use — the drape waits for it, the frame never does; a refusal asked again) */
  private pipes = new Map<GPUTextureFormat, GPURenderPipeline | null>();
  private module: GPUShaderModule | null = null;
  private ubuf: GPUBuffer | null = null;
  private samp: GPUSampler | null = null;
  private noVis: GPUTexture | null = null;
  /** each target's levels: the place its texture layer holds (levelKey), "" none */
  private held: string[][] = [[], [], []];
  frame: DrapeFrame | null = null;
  /** frames drawn, pictures uploaded (the drape's measure) */
  stats = { drawn: 0, uploads: 0 };
  constructor(private device: GPUDevice) {}

  private ensure(t: number) {
    const d = this.device;
    if (!this.ubuf) {
      this.ubuf = d.createBuffer({ label: "gis drape", size: U_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.samp = d.createSampler({
        magFilter: "linear",
        minFilter: "linear",
        addressModeU: "clamp-to-edge",
        addressModeV: "clamp-to-edge",
      });
      this.noVis = d.createTexture({ size: [1, 1], format: "rgba32float", usage: GPUTextureUsage.TEXTURE_BINDING });
      this.empty = d.createTexture({
        label: "gis drape none",
        size: [1, 1, 1],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING,
      });
      this.emptyView = this.empty.createView({ dimension: "2d-array" });
      this.module = d.createShaderModule({ code: shader, label: "gis drape" });
    }
    if (this.tex[t]) return;
    const tex = d.createTexture({
      label: `gis drape atlas ${DRAPE_TARGETS[t]}`,
      size: [DRAPE_PX, DRAPE_PX, DRAPE_LEVELS],
      format: "rgba8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.tex[t] = tex;
    this.views[t] = tex.createView({ dimension: "2d-array" });
    this.held[t] = [];
  }

  /** The atlas's new pictures into their layers (`place`: the level's levelKey when it was made; `target`: the ground's when absent). */
  upload(pics: { target?: DrapeTarget; k: number; canvas: OffscreenCanvas; place: string }[]) {
    if (!pics.length) return;
    for (const p of pics) {
      const t = Math.max(0, DRAPE_TARGETS.indexOf(p.target ?? "ground"));
      this.ensure(t);
      this.device.queue.copyExternalImageToTexture(
        { source: p.canvas },
        { texture: this.tex[t]!, origin: [0, 0, p.k], premultipliedAlpha: true },
        [DRAPE_PX, DRAPE_PX],
      );
      this.held[t]![p.k] = p.place;
      this.stats.uploads++;
    }
  }

  private pipe(format: GPUTextureFormat): GPURenderPipeline | null {
    if (!this.pipes.has(format)) {
      this.pipes.set(format, null);
      void this.device
        .createRenderPipelineAsync({
          label: "gis drape",
          layout: "auto",
          vertex: { module: this.module!, entryPoint: "vs" },
          fragment: {
            module: this.module!,
            entryPoint: "fs",
            // (premultiplied over the image)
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
          (p) => this.pipes.set(format, p),
          () => this.pipes.delete(format),
        );
    }
    return this.pipes.get(format) ?? null;
  }

  /**
   * Draws the drape over `out` (the canvas: its format and size), the scene's depth (`depth`, depthW × depthH, in units of
   * `mPerM` metres) and the Earth's visibility (`vis`, its r the ground's distance [m]; null: the depth alone), drawn with the
   * raster's sub-pixel `jitter` (NDC) this frame.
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
    vis: GPUTexture | null,
    mPerM: number,
    hdr: boolean,
    jitter: readonly [number, number],
    stamp?: () => GPURenderPassTimestampWrites | undefined,
    /** (V1) the flown craft's image composited after the history (the ship renderer's `resolved`, the depth's size), its mask of
     *  the pixels composed into the scene (`scene`: r 1 — a cabin from inside among them, its depth 0) and its box [px] — the drape
     *  kept off both; null: no craft drawn */
    craft?: { tex: GPUTexture; mask: GPUTexture; rect: readonly [number, number, number, number] } | null,
  ) {
    const F = this.frame;
    if (!F?.levels.length || !this.tex[0]) return;
    const u = new Float32Array(U_FLOATS);
    u.set(F.right, 0);
    u.set(F.up, 4);
    u.set(F.fwd, 8);
    const tan = Math.tan((F.fov * Math.PI) / 360);
    u.set([(tan * outW) / outH, tan, outW, outH], 12);
    u.set([depthW, depthH, vis ? vis.width : 0, vis ? vis.height : 0], 16);
    u.set(F.geo.g0, 20);
    u.set([F.geo.g1[0], F.geo.g1[1], F.geo.g1[2], mPerM], 24);
    u.set([F.levels.length, hdr ? 1 : 0, F.fade[0], F.fade[1]], 28);
    u.set([jitter[0], jitter[1], F.geo.a, F.levels[0]?.polar ?? 0], 32);
    // (w: the targets whose picture of the level is in — bit 1 the ground's, 2 the roofs', 4 the decks')
    let any = false;
    for (let k = 0; k < F.levels.length && k < DRAPE_LEVELS; k++) {
      const l = F.levels[k]!;
      const key = levelKey(l);
      let bits = 0;
      for (let t = 0; t < DRAPE_TARGETS.length; t++) if (this.tex[t] && this.held[t]![k] === key) bits |= 1 << t;
      any ||= bits !== 0;
      u.set([l.u, l.v, l.s, bits], 36 + k * 4);
    }
    u.set(craft ? craft.rect : [0, 0, 0, 0], 36 + DRAPE_LEVELS * 4);
    if (!any) return;
    const pipe = this.pipe(format);
    if (!pipe) return;
    this.device.queue.writeBuffer(this.ubuf!, 0, u);
    const pass = enc.beginRenderPass({
      label: "gis drape",
      colorAttachments: [{ view: out, loadOp: "load", storeOp: "store" }],
      timestampWrites: stamp?.(),
    });
    pass.setPipeline(pipe);
    pass.setBindGroup(
      0,
      this.device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.ubuf! } },
          { binding: 1, resource: { buffer: depth } },
          { binding: 2, resource: (vis ?? this.noVis!).createView() },
          { binding: 3, resource: this.views[0] ?? this.emptyView! },
          { binding: 4, resource: this.samp! },
          { binding: 5, resource: this.views[1] ?? this.emptyView! },
          { binding: 6, resource: this.views[2] ?? this.emptyView! },
          { binding: 7, resource: (craft?.tex ?? this.noVis!).createView() },
          { binding: 8, resource: (craft?.mask ?? this.noVis!).createView() },
        ],
      }),
    );
    pass.draw(3);
    pass.end();
    this.stats.drawn++;
  }

  /** The GPU's resources dropped (the device lost, the drape off for good). */
  dispose() {
    for (const t of this.tex) t?.destroy();
    this.empty?.destroy();
    this.ubuf?.destroy();
    this.noVis?.destroy();
    this.tex = [null, null, null];
    this.views = [null, null, null];
    this.empty = null;
    this.emptyView = null;
    this.ubuf = null;
    this.noVis = null;
    this.pipes.clear();
    this.module = null;
    this.held = [[], [], []];
  }
}
