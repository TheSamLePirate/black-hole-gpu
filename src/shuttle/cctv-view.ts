// The Shuttle's television drawn (docs/PLAN-NAVETTE-HELICOPTERES.md, N21): what its cameras see (cctv.ts), on panel A3's two monitors. A small
// second view of the same scene — the orbiter, its arm, Hubble (ShipRenderer.drawTv), the station (StationRenderer.drawTv), before the light
// probe's own picture of the Earth and the sky —, its geometry posed and its shadows drawn once, by the main view. One monitor at a time, the
// one that has waited the longest; nothing while neither is seen. Then through its tube (shaders/cctv.wgsl) into its cell of the atlas.

import screenWGSL from "../shaders/cctv.wgsl" with { type: "text" };
import { type M3, type MountPose, shipToCamera } from "../mounts";
import { cctvCam, type CctvCam, type CctvKnobs, cctvLine, type CctvPose, cctvPose, type CctvScene, slew } from "./cctv";

/** the picture's lines: the tube's own; its aspect the monitor's glass (218 × 166 mm) */
const W = 640,
  H = 488;
/** pictures a second, each monitor's */
const HZ = 15;
const TV_BYTES = 80;

/** What draws itself in it: with the camera's uniform, in the pass begun. */
export interface TvDrawer {
  drawTv(rp: GPURenderPassEncoder, tv: GPUBuffer): void;
}
export interface CctvFrame {
  scene: CctvScene;
  knobs: [CctvKnobs, CctvKnobs];
  /** the ship's axes in the main camera (its rows) and the main camera's place in the ship's frame [m] (ship.ts lastCam, camShip) */
  R: M3;
  eye: [number, number, number];
  /** each monitor's cell of the atlas [px] */
  cells: [readonly number[], readonly number[]];
  atlas: GPUTexture;
  /** the atlas's mips over a cell */
  mips(enc: GPUCommandEncoder, r: [number, number, number, number]): void;
  /** seconds: the frame's */
  now: number;
  drawers: TvDrawer[];
}

/** A camera's uniform (ship.wgsl, station.wgsl Tv): the main camera's points into its own, its eye there, its half-field, its near plane.
 *  `R`, `eye`: the ship's axes in the main camera (rows), the main camera in the ship's frame. */
export function tvUniform(pose: CctvPose, R: M3, eye: readonly [number, number, number]): Float32Array<ArrayBuffer> {
  // main camera → ship → television: v = S (Rᵀ p + eye) + t
  const { S, t } = shipToCamera(pose as MountPose);
  const tan = Math.tan((pose.fov * Math.PI) / 360);
  const u = new Float32Array(TV_BYTES / 4);
  for (let r = 0; r < 3; r++) {
    const s = S[r]!;
    for (let c = 0; c < 3; c++) u[4 * r + c] = s[0] * R[c]![0]! + s[1] * R[c]![1]! + s[2] * R[c]![2]!;
    u[4 * r + 3] = s[0] * eye[0] + s[1] * eye[1] + s[2] * eye[2] + t[r]!;
  }
  const e = pose.eye.map((x, i) => x - eye[i]!);
  for (let r = 0; r < 3; r++) u[12 + r] = R[r]![0]! * e[0]! + R[r]![1]! * e[1]! + R[r]![2]! * e[2]!;
  u.set([(tan * W) / H, tan, 0.08], 16);
  return u;
}

export class CctvView {
  /** (tests, captures) pictures drawn; what each monitor shows */
  stats = { drawn: [0, 0] as [number, number], cam: ["", ""] as [string, string], fov: [0, 0] as [number, number] };
  /** (a measure's lever) */
  off = false;
  private color: GPUTexture | null = null;
  private pic: GPUTexture | null = null;
  private depth: GPUTexture | null = null;
  private tv: GPUBuffer[];
  private screen: { u: GPUBuffer; words: GPUTexture; text: string; bind: GPUBindGroup | null }[];
  private pipe: GPURenderPipeline | null = null;
  private samp: GPUSampler;
  private at: [number, number] = [-1e9, -1e9];
  private heads: [{ cam: CctvCam; pose: CctvPose } | null, { cam: CctvCam; pose: CctvPose } | null] = [null, null];
  private dark: [boolean, boolean] = [false, false];
  private atlas: GPUTexture | null = null;
  private pen: OffscreenCanvasRenderingContext2D;

  constructor(private device: GPUDevice) {
    const d = device;
    const buf = (size: number, label: string) => d.createBuffer({ label, size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.tv = [0, 1].map(() => buf(TV_BYTES, "shuttle: television camera"));
    this.screen = [0, 1].map(() => ({
      u: buf(32, "shuttle: television screen"),
      words: d.createTexture({
        label: "shuttle: television line",
        size: [512, 32],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      }),
      text: "",
      bind: null,
    }));
    this.pen = new OffscreenCanvas(512, 32).getContext("2d")!;
    this.samp = d.createSampler({ magFilter: "linear", minFilter: "linear" });
    const module = d.createShaderModule({ code: screenWGSL, label: "shuttle: television screen" });
    void d
      .createRenderPipelineAsync({
        label: "shuttle: television screen",
        layout: "auto",
        vertex: { module, entryPoint: "screenVs" },
        fragment: { module, entryPoint: "screenFs", targets: [{ format: "rgba8unorm-srgb" }] },
        primitive: { topology: "triangle-list" },
      })
      .then(
        (p) => (this.pipe = p),
        (e) => console.warn("the Shuttle's television refused:", e),
      );
  }

  private targets() {
    const d = this.device;
    this.color ??= d.createTexture({
      label: "shuttle: television",
      size: [W, H],
      format: "rgba16float",
      sampleCount: 4,
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.depth ??= d.createTexture({ size: [W, H], format: "depth32float", sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    this.pic ??= d.createTexture({
      size: [W, H],
      format: "rgba16float",
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
  }

  /** The line under the picture, written when it changes. */
  private write(k: 0 | 1, s: string) {
    const T = this.screen[k]!;
    if (T.text === s) return;
    T.text = s;
    const x = this.pen;
    x.clearRect(0, 0, 512, 32);
    x.font = "bold 24px ui-monospace, Menlo, Consolas, monospace";
    x.textBaseline = "middle";
    x.lineWidth = 4;
    x.strokeStyle = "#000";
    x.strokeText(s, 4, 17);
    x.fillStyle = "#e8ece6";
    x.fillText(s, 4, 17);
    this.device.queue.copyExternalImageToTexture({ source: x.canvas }, { texture: T.words, premultipliedAlpha: true }, [512, 32]);
  }

  /** The monitor due drawn, if one is. */
  encode(enc: GPUCommandEncoder, F: CctvFrame) {
    if (!this.pipe || this.off) return;
    if (F.atlas !== this.atlas) {
      this.atlas = F.atlas;
      this.dark = [false, false];
    }
    const k = (F.now - this.at[0] >= F.now - this.at[1] ? 0 : 1) as 0 | 1;
    const dt = Math.min(F.now - this.at[k], 0.5);
    if (dt < 1 / HZ - 0.004 && dt >= 0) return;
    this.at[k] = F.now;
    const K = F.knobs[k];
    if (!K.power && this.dark[k]) return;
    this.dark[k] = !K.power;
    this.targets();
    const d = this.device;
    if (K.power) {
      const cam = cctvCam(K.source, k, F.scene);
      const want = cctvPose(cam, F.scene);
      const was = this.heads[k];
      // (the arm's own are fixed on it; a bay camera's head turns)
      const pose = was?.cam === cam && !want.up ? slew(was.pose, want, Math.max(dt, 0)) : want;
      this.heads[k] = { cam, pose };
      this.stats.cam[k] = cam;
      this.stats.fov[k] = pose.fov;
      this.stats.drawn[k]++;
      this.write(k, cctvLine(cam, pose));
      d.queue.writeBuffer(this.tv[k]!, 0, tvUniform(pose, F.R, F.eye));
      const rp = enc.beginRenderPass({
        label: "shuttle: television",
        colorAttachments: [
          {
            view: this.color!.createView(),
            resolveTarget: this.pic!.createView(),
            loadOp: "clear",
            storeOp: "discard",
            clearValue: [0, 0, 0, 1],
          },
        ],
        depthStencilAttachment: { view: this.depth!.createView(), depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "discard" },
      });
      for (const x of F.drawers) x.drawTv(rp, this.tv[k]!);
      rp.end();
    }
    const T = this.screen[k]!;
    d.queue.writeBuffer(
      T.u,
      0,
      new Float32Array([1, 1, K.brightness, K.contrast, K.power ? 1 : 0, K.cross ? 1 : 0, (F.now * 7.13) % 1, 0]),
    );
    T.bind ??= d.createBindGroup({
      layout: this.pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: T.u } },
        { binding: 1, resource: this.pic!.createView() },
        { binding: 2, resource: this.samp },
        { binding: 3, resource: T.words.createView() },
      ],
    });
    const [x, y, w, h] = F.cells[k]! as [number, number, number, number];
    const sp = enc.beginRenderPass({
      label: "shuttle: television screen",
      colorAttachments: [{ view: F.atlas.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
    });
    sp.setPipeline(this.pipe);
    sp.setBindGroup(0, T.bind);
    sp.setViewport(x, y, w, h, 0, 1);
    sp.setScissorRect(x, y, w, h);
    sp.draw(3);
    sp.end();
    F.mips(enc, [x, y, w, h]);
  }
}
