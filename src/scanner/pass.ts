// PLAN-SCANNER-AAA SC1 — the scanner's pass: shaders/scanner.wgsl appended to stage0.wgsl (one module, "scanner": stage 0's camera
// uniform, helpers and group 1 reused), laid over the finished image after the light meter (renderer.drawScan, after stage 0 over).
// The inputs are pure (scanInputs, scanWaveRadius, scanEye — tested under Bun); the GPU side writes them, copies the image under it
// (its own copy: stage 0's appearing keeps its own) and dispatches once a frame while the scan shows.

import stage0WGSL from "../shaders/stage0.wgsl" with { type: "text" };
import scannerWGSL from "../shaders/scanner.wgsl" with { type: "text" };
import { STAGE0_FLOATS, type Stage0, type Stage0View, stage0Inputs } from "../system/stage0";
import { LOAD_LEVEL_FLOATS, LOAD_MAP_ROWS, LOAD_MAP_W } from "./load-map";
import { readSamples, SCAN_SAMPLE_FLOATS, SCAN_SAMPLES, type ScanSamples } from "./samples";
import { SCAN_MODES, type ScanMode, type ScanView } from "./state";

type Vec3 = [number, number, number];

/** the scanner's uniform (shaders/scanner.wgsl Scan): 13 vec4 */
export const SCAN_VEC4S = 13;
export const SCAN_FLOATS = SCAN_VEC4S * 4;
/** the orbit's points the space mode may join (shaders/scanner.wgsl spacePts) */
export const SCAN_SPACE_POINTS = 96;

/** shaders/scanner.wgsl SF_*: what is bound and true this frame */
export const SCAN_FLAGS = {
  raster: 1,
  wire: 2,
  load: 4,
  outlines: 8,
  taws: 16,
  body: 32,
  space: 64,
  earth: 128,
  debug: 256,
} as const;

/** the pulse's reach: the horizon from the eye's height h over the ground [m], a body of radius R [m] — √(2Rh + h²), 10 % past it —,
 *  3 km at least (on the ground: the near field), 6 000 km at most (from orbit: the disc's near half) */
export function scanReach(h: number, R: number): number {
  const hh = Math.max(h, 2);
  return Math.min(6e6, Math.max(3000, 1.1 * Math.sqrt(2 * R * hh + hh * hh)));
}

/** where a pulse's front runs out from: the eye's height over the ground halved, 15 m at least */
export function scanStart(h: number): number {
  return Math.max(15, 0.5 * Math.max(h, 0));
}

/** the share of a pulse's run its front takes to reach the horizon; past it, it runs on over the sky (shaders/scanner.wgsl: the
 *  sky's pixels a ring from the screen's centre, from 1 to 1.8 reaches) */
export const SCAN_HORIZON_K = 0.75;

/**
 * The pulse's front at k (0 … 1 of its run): from r0 to the reach by SCAN_HORIZON_K, its radius growing as a power — a constant pace
 * on the screen, where the perspective squeezes distances logarithmically —, eased as it nears the horizon; then on over the sky, to
 * twice the reach. Its width a share of it (≥ 4 m).
 */
export function scanWaveRadius(k: number, r0: number, reach: number): { R: number; width: number } {
  const t = Math.min(1, Math.max(0, k));
  const top = Math.max(reach, r0);
  let R: number;
  if (t <= SCAN_HORIZON_K) {
    const e = 1 - (1 - t / SCAN_HORIZON_K) ** 1.6;
    R = r0 * (top / r0) ** e;
  } else R = top * (1 + (t - SCAN_HORIZON_K) / (1 - SCAN_HORIZON_K));
  return { R, width: Math.max(4, 0.03 * R) };
}

/** the held scan's own front while it eases in (level 0 … 1): the pulse's law, its level for k; held, past everything */
export function scanHeldRadius(level: number, r0: number, reach: number): number {
  return level >= 1 ? reach * 3 : scanWaveRadius(level, r0, reach).R;
}

/** The local radius of curvature [m] at geodetic latitude `lat` [rad] of an ellipsoid a, f — Gauss's, √(M N). */
export function curvatureRadius(a: number, f: number, lat: number): number {
  if (f === 0) return a;
  const e2 = f * (2 - f);
  const s = Math.sin(lat);
  const W = Math.sqrt(1 - e2 * s * s);
  return Math.sqrt(((a * (1 - e2)) / (W * W * W)) * (a / W));
}

/** the eye on its body, as the scanner reads it */
export interface ScanEye {
  /** the eye's height [m] — over the sea on the Earth (h − N), over the figure elsewhere */
  height: number;
  /** the eye's height over the ground under it [m] */
  agl: number;
  /** the local up at the eye (camera frame) */
  up: Vec3;
  /** the body's local radius of curvature [m] */
  radius: number;
}

/** what a frame of the scan draws */
export interface ScanFrame {
  view: ScanView;
  /** the eye on its near body, or null (no near body: the sky's ring only) */
  eye: ScanEye | null;
  /** the craft's height [m] (the eye's datum) when it flies — TAWS's reference; null none */
  craft: number | null;
  /** 0.2 … 1 (settings.scannerIntensity) */
  intensity: number;
  /** the live target's size (the scene's depth) and metres per depth unit */
  depthW: number;
  depthH: number;
  mPerM: number;
  flags: number;
  /** SC3: the load map written this frame (ScanPass.writeLoad: its levels) and its tiles counted; the scene's kernel (0 its own, 1 a
   *  stand-in, 2 stage 0, 3 the waiting sky) */
  load?: { levels: number; waiting: number; inFlight: number; failed: number } | null;
  kernel?: number;
  /** SC6: the rings' direction (camera frame), their angular radii as sines (≤ 4), the orbit's points, the prograde, the sphere of
   *  influence's sine */
  rings?: { dir: Vec3; sines: number[] } | null;
  orbitPoints?: number;
  prograde?: Vec3 | null;
  soi?: number;
  /** SC6 about the hole: its spin a (0 … 1), the camera's r [M], the shadow's mean critical impact [M], the spin axis (camera frame) —
   *  the ergosphere's and the horizon's outlines, the sky's grid bent by the lens; null: not about the hole */
  hole?: { spin: number; r: number; bCrit: number; axis: Vec3 } | null;
  time: number;
  frame: number;
}

/** the mode's index (shaders/scanner.wgsl MODE_*) */
export const scanModeIndex = (m: ScanMode): number => SCAN_MODES.indexOf(m);

/** the scanner's uniform's floats */
export function scanInputs(f: ScanFrame, out: Float32Array<ArrayBuffer> = new Float32Array(SCAN_FLOATS)): Float32Array<ArrayBuffer> {
  const set = (i: number, x: number, y: number, z: number, w: number) => out.set([x, y, z, w], i * 4);
  const v = f.view;
  const e = f.eye;
  const agl = e ? Math.max(e.agl, 0) : 1e6;
  const R = e?.radius ?? 6.371e6;
  const reach = scanReach(agl, R);
  const r0 = scanStart(agl);
  const w = v.wave ? scanWaveRadius(v.wave.k, r0, reach) : { R: 0, width: Math.max(4, 0.03 * r0) };
  set(0, w.R, w.width, v.wave ? v.wave.k : -1, v.wave ? scanModeIndex(v.wave.mode) : -1);
  const phase = v.heldPhase === "in" ? 1 : v.heldPhase === "on" ? 2 : v.heldPhase === "out" ? 3 : 0;
  set(1, v.held, phase, scanModeIndex(v.mode), Math.min(1, Math.max(0.2, f.intensity)));
  set(2, e?.height ?? 0, f.craft ?? e?.height ?? 0, R, reach);
  set(3, ...(e?.up ?? [0, 0, 1]), scanHeldRadius(v.held, r0, reach));
  set(4, f.depthW, f.depthH, f.mPerM, f.flags);
  const L = f.load;
  set(5, L?.levels ?? 0, L?.waiting ?? 0, L?.inFlight ?? 0, L?.failed ?? 0);
  set(6, f.kernel ?? 0, 0, 0, 0);
  const r = f.rings;
  set(7, ...(r?.dir ?? [1, 0, 0]), f.orbitPoints ?? 0);
  set(8, r?.sines[0] ?? 0, r?.sines[1] ?? 0, r?.sines[2] ?? 0, r?.sines[3] ?? 0);
  set(9, ...(f.prograde ?? [0, 0, 0]), f.soi ?? 0);
  // (the ground under the eye: the ground's shell — the air's depth told from the ground's, shaders/scanner.wgsl shellHit)
  set(10, f.time % 4096, f.frame % 16777216, v.wave ? v.wave.k : 0, e ? e.height - Math.max(e.agl, 0) : 0);
  const ho = f.hole;
  set(11, ho?.spin ?? 0, ho?.r ?? 0, ho?.bCrit ?? 0, ho ? 1 : 0);
  set(12, ...(ho?.axis ?? [0, 0, 1]), 0);
  return out;
}

/** the raster's textures the scan reads (the Earth near the ground): its lines (structure, drawn this frame), distances, identities */
export interface ScanRaster {
  wire: GPUTexture | null;
  distance: GPUTexture;
  identity: GPUTexture;
}

/** The scanner's pipeline, its uniforms, its copy of the image under it, its stand-ins. */
export class ScanPass {
  pipeline: GPUComputePipeline | null = null;
  compileMs = 0;
  failed = false;
  private layout0: GPUBindGroupLayout;
  private layout2: GPUBindGroupLayout;
  /** stage 0's uniform (its camera) — the scanner's own copy — and the scanner's */
  private camUniform: GPUBuffer;
  private uniform: GPUBuffer;
  private camFloats = new Float32Array(STAGE0_FLOATS);
  /** the uniform's floats written at the last frame (scanInputs) — the fronts the overlay's labels follow */
  readonly floats = new Float32Array(SCAN_FLOATS);
  /** the orbit's points (SC6) */
  readonly spacePts: GPUBuffer;
  /** the image under it, copied each frame it draws (8 bytes a pixel — let go once the scan is off: release) */
  private under: GPUTexture | null = null;
  private noDepth: GPUBuffer;
  private noMask: GPUTexture;
  /** SC3: the load map (a row a level, a texel a tile) and its levels' table */
  private loadTex: GPUTexture;
  private levels: GPUBuffer;
  /** SC2, SC4, SC5: the view's samples (scanner/samples.ts) — written by the pass, copied out every few frames, read when mapped */
  private samples: GPUBuffer;
  private staging: { buf: GPUBuffer; state: "free" | "copied" | "mapping"; at: number }[];
  /** the last samples read back, and when their frame was drawn [ms, performance.now()]; null none yet */
  sampled: (ScanSamples & { at: number }) | null = null;
  private binds0 = new WeakMap<GPUTexture, GPUBindGroup>();
  private bind2: { depth: GPUBuffer; mask: GPUTexture; bind: GPUBindGroup } | null = null;

  constructor(
    private device: GPUDevice,
    private stage0: Stage0,
  ) {
    const C = GPUShaderStage.COMPUTE;
    this.layout0 = device.createBindGroupLayout({
      label: "scanner",
      entries: [
        { binding: 0, visibility: C, buffer: { type: "uniform" } },
        { binding: 4, visibility: C, storageTexture: { access: "write-only", format: "rgba16float" } },
      ],
    });
    this.layout2 = device.createBindGroupLayout({
      label: "scanner data",
      entries: [
        { binding: 0, visibility: C, buffer: { type: "uniform" } },
        { binding: 1, visibility: C, buffer: { type: "read-only-storage" } },
        { binding: 2, visibility: C, texture: { sampleType: "float" } },
        { binding: 3, visibility: C, buffer: { type: "read-only-storage" } },
        { binding: 4, visibility: C, buffer: { type: "read-only-storage" } },
        { binding: 5, visibility: C, texture: { sampleType: "float" } },
        { binding: 6, visibility: C, buffer: { type: "storage" } },
      ],
    });
    const U = GPUBufferUsage;
    const T = GPUTextureUsage;
    this.camUniform = device.createBuffer({ label: "scanner camera", size: STAGE0_FLOATS * 4, usage: U.UNIFORM | U.COPY_DST });
    this.uniform = device.createBuffer({ label: "scanner uniform", size: SCAN_FLOATS * 4, usage: U.UNIFORM | U.COPY_DST });
    this.spacePts = device.createBuffer({ label: "scanner orbit", size: SCAN_SPACE_POINTS * 16, usage: U.STORAGE | U.COPY_DST });
    this.noDepth = device.createBuffer({ label: "scanner no depth", size: 16, usage: U.STORAGE });
    const sb = SCAN_SAMPLES * SCAN_SAMPLE_FLOATS * 4;
    this.samples = device.createBuffer({ label: "scanner samples", size: sb, usage: U.STORAGE | U.COPY_SRC });
    this.staging = [0, 1].map((i) => ({
      buf: device.createBuffer({ label: `scanner samples read ${i}`, size: sb, usage: U.MAP_READ | U.COPY_DST }),
      state: "free" as "free" | "copied" | "mapping",
      at: 0,
    }));
    this.noMask = device.createTexture({ label: "scanner no craft", size: [1, 1], format: "rgba8unorm", usage: T.TEXTURE_BINDING });
    this.loadTex = device.createTexture({
      label: "scanner load map",
      size: [LOAD_MAP_W, LOAD_MAP_ROWS],
      format: "rgba8unorm",
      usage: T.TEXTURE_BINDING | T.COPY_DST,
    });
    this.levels = device.createBuffer({
      label: "scanner load levels",
      size: LOAD_MAP_ROWS * LOAD_LEVEL_FLOATS * 4,
      usage: U.STORAGE | U.COPY_DST,
    });
  }

  /** SC3: the load map's texels and its levels' table (scanner/load-map.ts buildLoadMap) — 32 KiB, written the frames it shows */
  /** SC6: the orbit's points (scanner/space.ts orbitFigures: x, y, z, w a direction and its look) */
  writeSpace(points: Float32Array<ArrayBuffer>): void {
    this.device.queue.writeBuffer(this.spacePts, 0, points, 0, Math.min(points.length, SCAN_SPACE_POINTS * 4));
  }
  writeLoad(texels: Uint8Array<ArrayBuffer>, table: Float32Array<ArrayBuffer>): void {
    const q = this.device.queue;
    q.writeTexture({ texture: this.loadTex }, texels, { bytesPerRow: LOAD_MAP_W * 4 }, [LOAD_MAP_W, LOAD_MAP_ROWS]);
    q.writeBuffer(this.levels, 0, table);
  }

  /** compiled after stage 0's (off the start's path: the scan waits for it, nothing else does) */
  async compile(): Promise<void> {
    const t0 = performance.now();
    try {
      const module = this.device.createShaderModule({ label: "scanner", code: `${stage0WGSL}\n${scannerWGSL}` });
      this.pipeline = await this.device.createComputePipelineAsync({
        label: "scanner",
        layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.layout0, this.stage0.wireLayout, this.layout2] }),
        compute: { module, entryPoint: "scan" },
      });
    } catch (e) {
      this.failed = true;
      console.warn("scanner: compile failed", e);
    }
    this.compileMs = performance.now() - t0;
  }

  get ready(): boolean {
    return !!this.pipeline;
  }

  /** the image's copy let go (the scan off) */
  release(): void {
    this.under?.destroy();
    this.under = null;
    this.sampled = null;
  }

  /**
   * The scan over `image` (rgba16float, mip 0 — the image shown: the temporal upsampling's, else the live target's hdr): the image
   * copied, the scanner reading the copy and writing the image. `cam` is stage 0's view of the frame (its camera, its body, the gain
   * — pre-exposure ÷ 2^EV), `frame` the scan's.
   */
  encode(
    enc: GPUCommandEncoder,
    image: GPUTexture,
    cam: Stage0View,
    frame: ScanFrame,
    depth: GPUBuffer | null,
    raster: ScanRaster | null,
    /** the flown craft where it went into the scene (ship.ts sceneMaskOf), or null */
    craftMask: GPUTexture | null,
    pass: GPUComputePassDescriptor,
  ): boolean {
    const p = this.pipeline;
    if (!p) return false;
    const W = cam.width;
    const H = cam.height;
    if (!this.under || this.under.width !== W || this.under.height !== H) {
      this.release();
      this.under = this.device.createTexture({
        label: "scanner under",
        size: [W, H],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
    }
    enc.copyTextureToTexture({ texture: image, mipLevel: 0 }, { texture: this.under }, [W, H]);
    const q = this.device.queue;
    q.writeBuffer(
      this.camUniform,
      0,
      stage0Inputs({ ...cam, phase: 2, wire: !!raster?.wire, outlines: this.stage0.outlinesReady }, this.camFloats),
    );
    q.writeBuffer(this.uniform, 0, scanInputs(frame, this.floats));
    let b0 = this.binds0.get(image);
    if (!b0) {
      b0 = this.device.createBindGroup({
        label: "scanner",
        layout: this.layout0,
        entries: [
          { binding: 0, resource: { buffer: this.camUniform } },
          { binding: 4, resource: image.createView({ baseMipLevel: 0, mipLevelCount: 1 }) },
        ],
      });
      this.binds0.set(image, b0);
    }
    const dep = depth ?? this.noDepth;
    const mask = craftMask ?? this.noMask;
    if (!this.bind2 || this.bind2.depth !== dep || this.bind2.mask !== mask) {
      this.bind2 = {
        depth: dep,
        mask,
        bind: this.device.createBindGroup({
          label: "scanner data",
          layout: this.layout2,
          entries: [
            { binding: 0, resource: { buffer: this.uniform } },
            { binding: 1, resource: { buffer: dep } },
            { binding: 2, resource: this.loadTex.createView() },
            { binding: 3, resource: { buffer: this.spacePts } },
            { binding: 4, resource: { buffer: this.levels } },
            { binding: 5, resource: mask.createView() },
            { binding: 6, resource: { buffer: this.samples } },
          ],
        }),
      };
    }
    const cp = enc.beginComputePass(pass);
    cp.setPipeline(p);
    cp.setBindGroup(0, b0);
    cp.setBindGroup(1, this.stage0.scanBind(raster, this.under));
    cp.setBindGroup(2, this.bind2.bind);
    cp.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8));
    cp.end();
    // (the samples: those copied at an earlier frame — submitted since — mapped; this frame's copied into a free staging buffer)
    this.pollSamples();
    const st = this.staging.find((s) => s.state === "free");
    if (st) {
      enc.copyBufferToBuffer(this.samples, 0, st.buf, 0, st.buf.size);
      st.state = "copied";
      st.at = performance.now();
    }
    return true;
  }

  /** the staging buffers copied at an earlier frame mapped, read (scanner/samples.ts readSamples), let go */
  private pollSamples(): void {
    for (const st of this.staging) {
      if (st.state !== "copied" || performance.now() - st.at < 1) continue;
      st.state = "mapping";
      const at = st.at;
      st.buf
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          const raw = st.buf.getMappedRange().slice(0);
          st.buf.unmap();
          if (!this.sampled || at > this.sampled.at) this.sampled = { ...readSamples(new Float32Array(raw), new Uint32Array(raw)), at };
        })
        .catch(() => {})
        .finally(() => {
          st.state = "free";
        });
    }
  }

  destroy(): void {
    this.release();
    this.camUniform.destroy();
    this.uniform.destroy();
    this.spacePts.destroy();
    this.noDepth.destroy();
    this.noMask.destroy();
    this.samples.destroy();
    for (const s of this.staging) s.buf.destroy();
    this.loadTex.destroy();
    this.levels.destroy();
  }
}
