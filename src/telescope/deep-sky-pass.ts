// WebGPU render pass for the AAA Telescope deep-sky survey overlay (src/shaders/deep-sky.wgsl).
// Computes float64-precision projective matrices from camera NDC to cutout TAN WCS coordinates
// (including inverse relativistic aberration and inverse Earth atmospheric refraction),
// caches per-format pipelines (fade & screen blend), and encodes zero work when disabled.

import deepSkyWgsl from "../shaders/deep-sky.wgsl" with { type: "text" };
import type { CameraFrame } from "../camera";
import type { Settings } from "../settings";
import type { Vec3 } from "../physics";
import { cross, dot, lin } from "../math/vec3";
import { mouth } from "../wormhole";
import { homeToRep } from "../system/our-side";
import { aberrateRep, onOurSide } from "../targeting";
import { horizonAt, icrsOf } from "../skychart";
import { M_METRES } from "../system/solar";
import { apparentAltitude, drawnRefractivity } from "../system/refraction";
import type { TanWcs } from "./surveys";

const D = Math.PI / 180;

export type DeepSkyBlendMode = "fade" | "screen";
export type OverlayBlendMode = "fade" | "screen" | "add";
export type OverlayTintId = "none" | "halpha" | "oiii" | "sii" | "ir" | "uv";

export const OVERLAY_TINTS: Record<OverlayTintId, { rgb: [number, number, number]; strength: number; label: string; labelFr: string }> = {
  none: { rgb: [1, 1, 1], strength: 0, label: "Natural", labelFr: "Naturelle" },
  halpha: { rgb: [1.0, 0.24, 0.3], strength: 0.92, label: "H-α Red", labelFr: "H-α Rouge" },
  oiii: { rgb: [0.2, 0.9, 1.0], strength: 0.92, label: "OIII Cyan", labelFr: "OIII Cyan" },
  sii: { rgb: [1.0, 0.72, 0.2], strength: 0.92, label: "SII Gold", labelFr: "SII Or" },
  ir: { rgb: [1.0, 0.45, 0.12], strength: 0.85, label: "IR Amber", labelFr: "IR Ambre" },
  uv: { rgb: [0.72, 0.4, 1.0], strength: 0.9, label: "UV Violet", labelFr: "UV Violet" },
};

export interface DeepSkyRenderParams {
  enabled: boolean;
  /** 0..1 (1 = opaque survey, 0 = game sky only) */
  opacity: number;
  blendMode: DeepSkyBlendMode;
  brightness: number;
  contrast: number;
  saturation: number;
  /** -1 = off, 0..1 = interactive split curtain X position */
  splitX: number;
  /** false = survey on left of curtain, true = survey on right */
  splitRight: boolean;
  // Layer 2: Simultaneous Spectral Overlay
  overlayEnabled: boolean;
  overlayOpacity: number;
  overlayBlendMode: OverlayBlendMode;
  overlayIntensity: number;
  overlayTint: OverlayTintId;
}

export interface DeepSkyCutoutGpu {
  wcs: TanWcs;
  texture: GPUTexture;
  view: GPUTextureView;
}

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * Un-refracts an apparent home-frame direction back to its geometric sky direction
 * (exact inverse of Earth atmospheric refraction at height h [m]).
 */
function unRefractHome(dApp: Vec3, zen: Vec3, hMeters: number, N0: number): Vec3 {
  if (!(N0 > 0) || hMeters > 120e3) return dApp;
  const s = Math.max(-1, Math.min(1, dot(dApp, zen)));
  const altApp = Math.asin(s);
  if (altApp < -0.05) return dApp;
  // 3 fixed-point iterations converge to < 1e-10 rad
  let altTrue = altApp;
  for (let i = 0; i < 3; i++) {
    const a = apparentAltitude(altTrue, hMeters, N0);
    altTrue -= a - altApp;
  }
  const h = [dApp[0] - s * zen[0], dApp[1] - s * zen[1], dApp[2] - s * zen[2]] as Vec3;
  const hl = Math.hypot(h[0], h[1], h[2]);
  if (hl < 1e-9) return dApp;
  return unit([
    (h[0] / hl) * Math.cos(altTrue) + zen[0] * Math.sin(altTrue),
    (h[1] / hl) * Math.cos(altTrue) + zen[1] * Math.sin(altTrue),
    (h[2] / hl) * Math.cos(altTrue) + zen[2] * Math.sin(altTrue),
  ]);
}

/**
 * Computes the camera's un-aberrated, un-refracted ICRS basis (F, R, U) in float64,
 * where a ray at NDC (x, y) has ICRS direction proportional to F + x * R + y * U.
 */
export function cameraIcrsBasis(s: Settings, cam: CameraFrame, t: number, aspect: number): { F: Vec3; R: Vec3; U: Vec3 } | null {
  if (!onOurSide(s, cam)) return null;
  const w = mouth(s).w;
  const A = [homeToRep(w, cam.ell, cam.n, [1, 0, 0]), homeToRep(w, cam.ell, cam.n, [0, 1, 0]), homeToRep(w, cam.ell, cam.n, [0, 0, 1])] as [
    Vec3,
    Vec3,
    Vec3,
  ];
  // Inverse of A (columns' dual basis)
  const [a, b, c] = A;
  const bc = cross(b, c);
  const ca = cross(c, a);
  const ab = cross(a, b);
  const det = dot(a, bc);
  if (Math.abs(det) < 1e-18) return null;
  const Ai: [Vec3, Vec3, Vec3] = [
    [bc[0] / det, bc[1] / det, bc[2] / det],
    [ca[0] / det, ca[1] / det, ca[2] / det],
    [ab[0] / det, ab[1] / det, ab[2] / det],
  ];
  const repToHome = (l: Vec3): Vec3 => [dot(Ai[0], l), dot(Ai[1], l), dot(Ai[2], l)];

  const negBeta: Vec3 = [-cam.beta[0], -cam.beta[1], -cam.beta[2]];
  const moving = dot(cam.beta, cam.beta) > 1e-14;

  const hz = horizonAt(s, cam, t);
  const N0 = hz?.body === "earth" && s.refraction !== false ? drawnRefractivity() : 0;
  const hMeters = hz ? (Math.hypot(hz.X[0] - hz.C[0], hz.X[1] - hz.C[1], hz.X[2] - hz.C[2]) - hz.R) * M_METRES : 1e9;

  const rayToIcrs = (repDir: Vec3): Vec3 => {
    const r0 = unit(repDir);
    const rUnab = moving ? aberrateRep(r0, negBeta) : r0;
    const hDir = unit(repToHome(rUnab));
    const hTrue = N0 > 0 && hz ? unRefractHome(hDir, hz.zenith, hMeters, N0) : hDir;
    return unit(icrsOf(hTrue));
  };

  const tanH = Math.tan((s.fov * D) / 2);
  const rx = tanH * aspect;
  const ry = tanH;

  // Exact center direction in ICRS
  const F = rayToIcrs(cam.fwd);
  // Central finite differences in float64 with small step so the tangent Jacobian
  // includes camera roll, aspect, aberration Jacobian, and refraction compression.
  const eps = Math.min(1e-3, Math.max(1e-6, tanH * 0.25));
  const rPlus = rayToIcrs(lin(cam.fwd, 1, cam.right, eps));
  const rMinus = rayToIcrs(lin(cam.fwd, 1, cam.right, -eps));
  const uPlus = rayToIcrs(lin(cam.fwd, 1, cam.up, eps));
  const uMinus = rayToIcrs(lin(cam.fwd, 1, cam.up, -eps));

  const R: Vec3 = [
    ((rPlus[0] - rMinus[0]) / (2 * eps)) * rx,
    ((rPlus[1] - rMinus[1]) / (2 * eps)) * rx,
    ((rPlus[2] - rMinus[2]) / (2 * eps)) * rx,
  ];
  const U: Vec3 = [
    ((uPlus[0] - uMinus[0]) / (2 * eps)) * ry,
    ((uPlus[1] - uMinus[1]) / (2 * eps)) * ry,
    ((uPlus[2] - uMinus[2]) / (2 * eps)) * ry,
  ];

  return { F, R, U };
}

/**
 * Projects a camera ICRS basis onto a TAN WCS cutout's (E, N, C) frame in float64.
 * Returns [colF, colR, colU] as 3 vec4f tuples ready for the uniform buffer.
 */
export function buildWcsUniformCols(basis: { F: Vec3; R: Vec3; U: Vec3 }, wcs: TanWcs): [number[], number[], number[]] {
  const { F, R, U } = basis;
  const { east: E, north: N, center: C } = wcs;
  return [
    [dot(F, E), dot(F, N), dot(F, C), 0],
    [dot(R, E), dot(R, N), dot(R, C), 0],
    [dot(U, E), dot(U, N), dot(U, C), 0],
  ];
}

export class DeepSkyPass {
  private module: GPUShaderModule | null = null;
  private bgl: GPUBindGroupLayout | null = null;
  private layout: GPUPipelineLayout | null = null;
  private pipelines = new Map<string, GPURenderPipeline>();
  private uniformBuf: GPUBuffer;
  private uniformData = new Float32Array(20 * 4); // 20 vec4f = 320 bytes
  private sampler: GPUSampler;
  private dummyTex: GPUTexture;
  private dummyView: GPUTextureView;

  primary: DeepSkyCutoutGpu | null = null;
  fallback: DeepSkyCutoutGpu | null = null;
  overlay: DeepSkyCutoutGpu | null = null;
  params: DeepSkyRenderParams = {
    enabled: false,
    opacity: 0.85,
    blendMode: "fade",
    brightness: 1.0,
    contrast: 1.0,
    saturation: 1.0,
    splitX: -1,
    splitRight: false,
    overlayEnabled: false,
    overlayOpacity: 0.6,
    overlayBlendMode: "screen",
    overlayIntensity: 1.0,
    overlayTint: "none",
  };

  constructor(private device: GPUDevice) {
    this.uniformBuf = device.createBuffer({
      size: this.uniformData.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.sampler = device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge",
    });
    this.dummyTex = device.createTexture({
      size: [1, 1],
      format: "rgba8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture({ texture: this.dummyTex }, new Uint8Array([0, 0, 0, 0]), { bytesPerRow: 4 }, [1, 1]);
    this.dummyView = this.dummyTex.createView();
  }

  get active(): boolean {
    const baseOn = this.params.enabled && this.params.opacity > 0.001 && (!!this.primary || !!this.fallback);
    const ovOn = this.params.overlayEnabled && this.params.overlayOpacity > 0.001 && !!this.overlay;
    return baseOn || ovOn;
  }

  /** Uploads an ImageBitmap or raw RGBA buffer as a GPU cutout texture (primary, fallback, or overlay). */
  setCutout(slot: "primary" | "fallback" | "overlay", wcs: TanWcs, source: ImageBitmap | Uint8Array): void {
    const tex = this.device.createTexture({
      size: [wcs.width, wcs.height],
      format: "rgba8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    if (source instanceof Uint8Array) {
      this.device.queue.writeTexture({ texture: tex }, source as Uint8Array<ArrayBuffer>, { bytesPerRow: wcs.width * 4 }, [
        wcs.width,
        wcs.height,
      ]);
    } else {
      this.device.queue.copyExternalImageToTexture({ source }, { texture: tex }, [wcs.width, wcs.height]);
    }
    const old = this[slot];
    this[slot] = { wcs, texture: tex, view: tex.createView() };
    old?.texture.destroy();
  }

  clearSlot(slot: "primary" | "fallback" | "overlay"): void {
    const old = this[slot];
    if (old) {
      this[slot] = null;
      old.texture.destroy();
    }
  }

  clearAll(): void {
    this.clearSlot("primary");
    this.clearSlot("fallback");
    this.clearSlot("overlay");
  }

  private ensurePipeline(format: GPUTextureFormat, blendMode: DeepSkyBlendMode): GPURenderPipeline {
    const key = `${format}:${blendMode}`;
    const existing = this.pipelines.get(key);
    if (existing) return existing;

    if (!this.module) {
      this.module = this.device.createShaderModule({ code: deepSkyWgsl });
      this.bgl = this.device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } },
          { binding: 2, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } },
          { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
          { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
          { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
          { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
          { binding: 7, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
          { binding: 8, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
        ],
      });
      this.layout = this.device.createPipelineLayout({ bindGroupLayouts: [this.bgl] });
    }

    const blend: GPUBlendState =
      blendMode === "screen"
        ? {
            color: { srcFactor: "one", dstFactor: "one-minus-src", operation: "add" },
            alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
          }
        : {
            color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha", operation: "add" },
            alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
          };

    const pipe = this.device.createRenderPipeline({
      layout: this.layout!,
      vertex: { module: this.module, entryPoint: "vsDeepSky" },
      fragment: {
        module: this.module,
        entryPoint: "fsDeepSky",
        targets: [{ format, blend }],
      },
      primitive: { topology: "triangle-list" },
    });
    this.pipelines.set(key, pipe);
    return pipe;
  }

  encode(
    enc: GPUCommandEncoder,
    s: Settings,
    cam: CameraFrame,
    t: number,
    outView: GPUTextureView,
    format: GPUTextureFormat,
    outW: number,
    outH: number,
    displayView: [number, number, number, number],
    moments: GPUBuffer,
    sceneDepth: GPUBuffer,
    imgW: number,
    imgH: number,
    hasSceneDepth: boolean,
    hdrActive: boolean,
    ship: { view: GPUTextureView; scene: GPUTextureView; rect: [number, number, number, number] } | null,
    timestampWrites?: GPURenderPassTimestampWrites,
  ): void {
    if (!this.active) return;
    const aspect = (imgW || outW) / Math.max(imgH || outH, 1);
    const basis = cameraIcrsBasis(s, cam, t, aspect);
    if (!basis) return;

    const u = this.uniformData;
    u.fill(0);
    // out: width, height, maskOn, hdrActive
    u.set([outW, outH, 1, hdrActive ? 1 : 0], 0);
    // view
    u.set(displayView, 4);
    // img
    u.set([imgW, imgH, hasSceneDepth ? 1 : 0, this.primary ? 1 : 0], 8);
    // ship
    u.set(ship ? ship.rect : [0, 0, 0, 0], 12);

    if (this.primary) {
      const [cF, cR, cU] = buildWcsUniformCols(basis, this.primary.wcs);
      u.set(cF, 16);
      u.set(cR, 20);
      u.set(cU, 24);
      u.set([this.primary.wcs.cdeltRad, this.primary.wcs.width, this.primary.wcs.height, 1], 28);
    }
    if (this.fallback) {
      const [cF, cR, cU] = buildWcsUniformCols(basis, this.fallback.wcs);
      u.set(cF, 32);
      u.set(cR, 36);
      u.set(cU, 40);
      u.set([this.fallback.wcs.cdeltRad, this.fallback.wcs.width, this.fallback.wcs.height, 1], 44);
    }

    const p = this.params;
    u.set([p.enabled ? p.opacity : 0, p.blendMode === "screen" ? 1 : 0, p.brightness, p.contrast], 48);
    u.set([p.saturation, p.splitX, p.splitRight ? 1 : 0, 1.0], 52);

    if (this.overlay) {
      const [cF, cR, cU] = buildWcsUniformCols(basis, this.overlay.wcs);
      u.set(cF, 56);
      u.set(cR, 60);
      u.set(cU, 64);
      u.set([this.overlay.wcs.cdeltRad, this.overlay.wcs.width, this.overlay.wcs.height, 1], 68);
    }
    const ovBlend = p.overlayBlendMode === "add" ? 2 : p.overlayBlendMode === "screen" ? 1 : 0;
    u.set([p.overlayOpacity, ovBlend, p.overlayIntensity, p.overlayEnabled ? 1 : 0], 72);
    const tint = OVERLAY_TINTS[p.overlayTint] ?? OVERLAY_TINTS.none;
    u.set([tint.rgb[0], tint.rgb[1], tint.rgb[2], tint.strength], 76);

    this.device.queue.writeBuffer(this.uniformBuf, 0, u);

    const pipe = this.ensurePipeline(format, p.blendMode);
    const bg = this.device.createBindGroup({
      layout: this.bgl!,
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuf } },
        { binding: 1, resource: { buffer: moments } },
        { binding: 2, resource: { buffer: sceneDepth } },
        { binding: 3, resource: ship ? ship.view : this.dummyView },
        { binding: 4, resource: ship ? ship.scene : this.dummyView },
        { binding: 5, resource: this.primary ? this.primary.view : this.dummyView },
        { binding: 6, resource: this.fallback ? this.fallback.view : this.dummyView },
        { binding: 7, resource: this.sampler },
        { binding: 8, resource: this.overlay ? this.overlay.view : this.dummyView },
      ],
    });

    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view: outView,
          loadOp: "load",
          storeOp: "store",
        },
      ],
      ...(timestampWrites ? { timestampWrites } : {}),
    });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, bg);
    pass.draw(3);
    pass.end();
  }

  destroy(): void {
    this.clearAll();
    this.uniformBuf.destroy();
    this.dummyTex.destroy();
  }
}
