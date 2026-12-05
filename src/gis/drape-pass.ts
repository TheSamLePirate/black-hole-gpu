// The GIS drape's GPU pass (docs/PLAN-GIS-VIEWER-AAA.md G2; shaders/gis-drape.wgsl; docs/GRAPHICS-PIPELINE.md « gis drape »):
// the atlas's pictures (drape-atlas.ts) in one texture array, laid over the output after the display — after every temporal
// pass, so a line stays sharp and leaves no trail —, on the ground only: tested against the scene's depth and the Earth's
// visibility. Its resources and pipeline are made at its first use: with no GIS layer shown it costs nothing (not encoded).

import shader from "../shaders/gis-drape.wgsl" with { type: "text" };
import { DRAPE_LEVELS, DRAPE_PX, type DrapeGeo, type DrapeLevel, levelKey } from "./drape-math";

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

const U_FLOATS = (9 + DRAPE_LEVELS) * 4;

export class GisDrapePass {
  private tex: GPUTexture | null = null;
  private view: GPUTextureView | null = null;
  private pipes = new Map<GPUTextureFormat, GPURenderPipeline>();
  private module: GPUShaderModule | null = null;
  private ubuf: GPUBuffer | null = null;
  private samp: GPUSampler | null = null;
  private noVis: GPUTexture | null = null;
  /** each level's place its texture layer holds (levelKey), "" none */
  private held: string[] = [];
  frame: DrapeFrame | null = null;
  /** frames drawn, pictures uploaded (the drape's measure) */
  stats = { drawn: 0, uploads: 0 };
  constructor(private device: GPUDevice) {}

  private ensure() {
    const d = this.device;
    if (this.tex) return;
    this.tex = d.createTexture({
      label: "gis drape atlas",
      size: [DRAPE_PX, DRAPE_PX, DRAPE_LEVELS],
      format: "rgba8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.view = this.tex.createView({ dimension: "2d-array" });
    this.ubuf = d.createBuffer({ label: "gis drape", size: U_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.samp = d.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    this.noVis = d.createTexture({ size: [1, 1], format: "rgba32float", usage: GPUTextureUsage.TEXTURE_BINDING });
    this.module = d.createShaderModule({ code: shader, label: "gis drape" });
    this.held = [];
  }

  /** The atlas's new pictures into their layers (`place`: the level's levelKey when it was made). */
  upload(pics: { k: number; canvas: OffscreenCanvas; place: string }[]) {
    if (!pics.length) return;
    this.ensure();
    for (const p of pics) {
      this.device.queue.copyExternalImageToTexture(
        { source: p.canvas },
        { texture: this.tex!, origin: [0, 0, p.k], premultipliedAlpha: true },
        [DRAPE_PX, DRAPE_PX],
      );
      this.held[p.k] = p.place;
      this.stats.uploads++;
    }
  }

  private pipe(format: GPUTextureFormat) {
    let p = this.pipes.get(format);
    if (!p) {
      p = this.device.createRenderPipeline({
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
      });
      this.pipes.set(format, p);
    }
    return p;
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
  ) {
    const F = this.frame;
    if (!F?.levels.length || !this.tex) return;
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
    u.set([jitter[0], jitter[1], 0, 0], 32);
    let any = false;
    for (let k = 0; k < F.levels.length && k < DRAPE_LEVELS; k++) {
      const l = F.levels[k]!;
      const ok = this.held[k] === levelKey(l);
      any ||= ok;
      u.set([l.u, l.v, l.s, ok ? 1 : 0], 36 + k * 4);
    }
    if (!any) return;
    this.device.queue.writeBuffer(this.ubuf!, 0, u);
    const pipe = this.pipe(format);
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
          { binding: 3, resource: this.view! },
          { binding: 4, resource: this.samp! },
        ],
      }),
    );
    pass.draw(3);
    pass.end();
    this.stats.drawn++;
  }

  /** The GPU's resources dropped (the device lost, the drape off for good). */
  dispose() {
    this.tex?.destroy();
    this.ubuf?.destroy();
    this.noVis?.destroy();
    this.tex = null;
    this.ubuf = null;
    this.noVis = null;
    this.pipes.clear();
    this.module = null;
    this.held = [];
  }
}
