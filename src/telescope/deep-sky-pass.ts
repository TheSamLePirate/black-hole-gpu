// Unified N-layer WebGPU render pass for the AAA Observatory & Telescope (src/shaders/deep-sky.wgsl).
// Renders up to 16 simultaneous deep-sky survey / FITS / Astro-TIFF layers bottom-to-top in ONE
// render pass using 256-byte aligned uniform slices (zero binding explosion, lazy blend pipelines,
// zero work when disabled). Computes exact float64 2x2 affine TAN WCS matrices (with inverse
// relativistic aberration and inverse Earth atmospheric refraction), real-time GPU astrophotographic
// stretch (linear/asinh/log/sqrt + black/white points + gamma + invert), 8 analytical scientific
// colormaps, and arbitrary per-layer custom RGB colorization.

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
import { wcsAffine, type TanWcs } from "./surveys";

const D = Math.PI / 180;
export const MAX_DEEP_SKY_LAYERS = 16;
const LAYER_UNIFORM_BYTES = 256; // 16 vec4f = 256 bytes (WebGPU minUniformBufferOffsetAlignment)

export type DeepSkyBlendMode = "fade" | "screen";
export type OverlayBlendMode = "fade" | "screen" | "add";
export type LayerBlendMode = "fade" | "screen" | "add" | "lighten";
export type LayerStretchCurve = "linear" | "asinh" | "log" | "sqrt";
export type LayerColormapId = "none" | "inferno" | "magma" | "viridis" | "plasma" | "cyanhot" | "fire" | "cool" | "gray";
export type OverlayTintId = "none" | "red" | "green" | "blue" | "halpha" | "oiii" | "sii" | "hbeta" | "ir" | "uv" | "custom";

export interface TintPreset {
  rgb: [number, number, number];
  hex: string;
  strength: number;
  label: string;
  labelFr: string;
}

export const OVERLAY_TINTS: Record<OverlayTintId, TintPreset> = {
  none: { rgb: [1, 1, 1], hex: "#ffffff", strength: 0, label: "Natural", labelFr: "Naturelle" },
  red: { rgb: [1.0, 0.14, 0.14], hex: "#ff2424", strength: 1.0, label: "Red (R/i/z)", labelFr: "Rouge (R/i/z)" },
  green: { rgb: [0.16, 1.0, 0.24], hex: "#29ff3d", strength: 1.0, label: "Green (G/r)", labelFr: "Vert (G/r)" },
  blue: { rgb: [0.18, 0.48, 1.0], hex: "#2e7aff", strength: 1.0, label: "Blue (B/g)", labelFr: "Bleu (B/g)" },
  halpha: { rgb: [1.0, 0.2, 0.28], hex: "#ff3347", strength: 0.95, label: "H-α Crimson", labelFr: "H-α Carmin" },
  oiii: { rgb: [0.12, 0.92, 1.0], hex: "#1febff", strength: 0.95, label: "OIII Cyan", labelFr: "OIII Cyan" },
  sii: { rgb: [1.0, 0.72, 0.16], hex: "#ffb829", strength: 0.95, label: "SII Gold", labelFr: "SII Or" },
  hbeta: { rgb: [0.28, 0.72, 1.0], hex: "#47b8ff", strength: 0.92, label: "H-β Sky", labelFr: "H-β Azur" },
  ir: { rgb: [1.0, 0.45, 0.12], hex: "#ff731f", strength: 0.88, label: "IR Amber", labelFr: "IR Ambre" },
  uv: { rgb: [0.72, 0.36, 1.0], hex: "#b85cff", strength: 0.92, label: "UV Violet", labelFr: "UV Violet" },
  custom: { rgb: [1, 1, 1], hex: "#60a5fa", strength: 1.0, label: "Custom", labelFr: "Perso" },
};

export interface ColormapInfo {
  id: LayerColormapId;
  gpuId: number;
  label: string;
  labelFr: string;
  gradient: string;
}

export const LAYER_COLORMAPS: ColormapInfo[] = [
  { id: "none", gpuId: 0, label: "None", labelFr: "Aucune", gradient: "linear-gradient(90deg,#111,#888,#fff)" },
  {
    id: "inferno",
    gpuId: 1,
    label: "Inferno",
    labelFr: "Inferno",
    gradient: "linear-gradient(90deg,#000004,#420a68,#932667,#ef6d21,#fcfea4)",
  },
  { id: "magma", gpuId: 2, label: "Magma", labelFr: "Magma", gradient: "linear-gradient(90deg,#000004,#3b0f70,#8c2981,#ed5d5d,#fcfdbf)" },
  {
    id: "viridis",
    gpuId: 3,
    label: "Viridis",
    labelFr: "Viridis",
    gradient: "linear-gradient(90deg,#440154,#3b528b,#21918c,#5ec962,#fde725)",
  },
  {
    id: "plasma",
    gpuId: 4,
    label: "Plasma",
    labelFr: "Plasma",
    gradient: "linear-gradient(90deg,#0d0887,#7e03a8,#cc4778,#f89540,#f0f921)",
  },
  {
    id: "cyanhot",
    gpuId: 5,
    label: "Cyan-Hot",
    labelFr: "Cyan-Chaud",
    gradient: "linear-gradient(90deg,#000,#052e57,#0f94c7,#6bebff,#fff)",
  },
  { id: "fire", gpuId: 6, label: "Fire", labelFr: "Feu", gradient: "linear-gradient(90deg,#000,#6b080a,#e0380a,#ffb81f,#fffad9)" },
  {
    id: "cool",
    gpuId: 7,
    label: "Cool Blue",
    labelFr: "Bleu Froid",
    gradient: "linear-gradient(90deg,#000,#0a1c61,#246bdb,#8cccff,#f5fcff)",
  },
  { id: "gray", gpuId: 8, label: "Grayscale", labelFr: "Niveaux gris", gradient: "linear-gradient(90deg,#000,#777,#fff)" },
];

const COLORMAP_GPU_ID = new Map<LayerColormapId, number>(LAYER_COLORMAPS.map((c) => [c.id, c.gpuId]));

/** Parses a CSS hex color ("#ff3347" or "#f34") to linear-range [0..1] RGB. */
export function hexToRgb01(hex: string): [number, number, number] {
  const m = hex.trim().replace(/^#/, "");
  if (m.length === 3) {
    const r = Number.parseInt(m[0]! + m[0]!, 16) / 255;
    const g = Number.parseInt(m[1]! + m[1]!, 16) / 255;
    const b = Number.parseInt(m[2]! + m[2]!, 16) / 255;
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  } else if (m.length === 6) {
    const r = Number.parseInt(m.slice(0, 2), 16) / 255;
    const g = Number.parseInt(m.slice(2, 4), 16) / 255;
    const b = Number.parseInt(m.slice(4, 6), 16) / 255;
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  }
  return [1, 1, 1];
}

export interface DeepSkyLayerStyle {
  visible: boolean;
  opacity: number;
  blendMode: LayerBlendMode;
  intensity: number;
  brightness: number;
  contrast: number;
  saturation: number;
  blackPoint: number;
  whitePoint: number;
  stretchCurve: LayerStretchCurve;
  stretchA: number;
  gamma: number;
  invert: boolean;
  colormap: LayerColormapId;
  tint: OverlayTintId;
  /** Custom hex color used when tint === "custom" (e.g. "#ff4488") */
  tintColor: string;
  /** Colorization strength [0..1] (overrides preset default when tint === "custom") */
  tintStrength: number;
}

export function defaultLayerStyle(overrides: Partial<DeepSkyLayerStyle> = {}): DeepSkyLayerStyle {
  return {
    visible: true,
    opacity: 0.9,
    blendMode: "fade",
    intensity: 1.0,
    brightness: 1.0,
    contrast: 1.0,
    saturation: 1.0,
    blackPoint: 0.0,
    whitePoint: 1.0,
    stretchCurve: "linear",
    stretchA: 8.0,
    gamma: 1.0,
    invert: false,
    colormap: "none",
    tint: "none",
    tintColor: "#60a5fa",
    tintStrength: 0.95,
    ...overrides,
  };
}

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
  // Layer 2: Simultaneous Spectral Overlay (backward-compatible legacy controls)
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

export interface DeepSkyStackLayerGpu {
  primary: DeepSkyCutoutGpu | null;
  fallback: DeepSkyCutoutGpu | null;
  style: DeepSkyLayerStyle;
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

  const F = rayToIcrs(cam.fwd);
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
 * Projects a camera ICRS basis onto a TAN WCS cutout's exact 2x2 affine frame in float64.
 * Returns [colF, colR, colU] as 3 vec4f tuples where:
 *   colF = [dot(F, vecU), dot(F, vecV), dot(F, C), u0]
 *   colR = [dot(R, vecU), dot(R, vecV), dot(R, C), v0]
 *   colU = [dot(U, vecU), dot(U, vecV), dot(U, C), 0]
 */
export function buildWcsUniformCols(basis: { F: Vec3; R: Vec3; U: Vec3 }, wcs: TanWcs): [number[], number[], number[]] {
  const { F, R, U } = basis;
  const { center: C } = wcs;
  const { u0, v0, vecU, vecV } = wcsAffine(wcs);
  return [
    [dot(F, vecU), dot(F, vecV), dot(F, C), u0],
    [dot(R, vecU), dot(R, vecV), dot(R, C), v0],
    [dot(U, vecU), dot(U, vecV), dot(U, C), 0],
  ];
}

export class DeepSkyPass {
  private module: GPUShaderModule | null = null;
  private bgl: GPUBindGroupLayout | null = null;
  private layout: GPUPipelineLayout | null = null;
  /** (B5, LOAD-4: compiled asynchronously at their first use — a layer waits for its own, the frame never does; a refusal asked again) */
  private pipelines = new Map<string, GPURenderPipeline | null>();
  private uniformBuf: GPUBuffer;
  private uniformData = new Float32Array((LAYER_UNIFORM_BYTES / 4) * MAX_DEEP_SKY_LAYERS);
  private sampler: GPUSampler;
  private dummyTex: GPUTexture;
  private dummyView: GPUTextureView;

  primary: DeepSkyCutoutGpu | null = null;
  fallback: DeepSkyCutoutGpu | null = null;
  overlay: DeepSkyCutoutGpu | null = null;
  /** Optional ordered N-layer stack (bottom-to-top). When non-null, supersedes legacy primary/fallback/overlay drawing. */
  private stackLayers: DeepSkyStackLayerGpu[] | null = null;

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
    if (this.stackLayers) {
      return this.stackLayers.some((l) => l.style.visible && l.style.opacity > 0.001 && (!!l.primary || !!l.fallback));
    }
    const baseOn = this.params.enabled && this.params.opacity > 0.001 && (!!this.primary || !!this.fallback);
    const ovOn = this.params.overlayEnabled && this.params.overlayOpacity > 0.001 && !!this.overlay;
    return baseOn || ovOn;
  }

  /** Creates a standalone GPU cutout texture (RGBA8 for ImageBitmap/Uint8Array, RGBA16F for Uint16Array linear data). */
  createCutout(wcs: TanWcs, source: ImageBitmap | Uint8Array | Uint16Array): DeepSkyCutoutGpu {
    if (source instanceof Uint16Array) {
      const tex = this.device.createTexture({
        size: [wcs.width, wcs.height],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      this.device.queue.writeTexture({ texture: tex }, source as Uint16Array<ArrayBuffer>, { bytesPerRow: wcs.width * 8 }, [
        wcs.width,
        wcs.height,
      ]);
      return { wcs, texture: tex, view: tex.createView() };
    }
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
    return { wcs, texture: tex, view: tex.createView() };
  }

  /** Sets the ordered N-layer stack (bottom-to-top). Pass null to return to legacy 2-slot mode. */
  setStack(layers: DeepSkyStackLayerGpu[] | null): void {
    this.stackLayers = layers;
  }

  /** Uploads an ImageBitmap, RGBA8 Uint8Array, or RGBA16F Uint16Array as a GPU cutout texture (legacy slots). */
  setCutout(slot: "primary" | "fallback" | "overlay", wcs: TanWcs, source: ImageBitmap | Uint8Array | Uint16Array): void {
    const next = this.createCutout(wcs, source);
    const old = this[slot];
    this[slot] = next;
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
    this.stackLayers = null;
  }

  private ensurePipeline(format: GPUTextureFormat, blendMode: LayerBlendMode): GPURenderPipeline | null {
    const key = `${format}:${blendMode}`;
    if (this.pipelines.has(key)) return this.pipelines.get(key) ?? null;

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
        ],
      });
      this.layout = this.device.createPipelineLayout({ bindGroupLayouts: [this.bgl] });
    }

    let blend: GPUBlendState;
    if (blendMode === "screen") {
      blend = {
        color: { srcFactor: "one", dstFactor: "one-minus-src", operation: "add" },
        alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
      };
    } else if (blendMode === "add") {
      blend = {
        color: { srcFactor: "one", dstFactor: "one", operation: "add" },
        alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
      };
    } else if (blendMode === "lighten") {
      blend = {
        color: { srcFactor: "one", dstFactor: "one", operation: "max" },
        alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
      };
    } else {
      blend = {
        color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha", operation: "add" },
        alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
      };
    }

    this.pipelines.set(key, null);
    void this.device
      .createRenderPipelineAsync({
        layout: this.layout!,
        vertex: { module: this.module, entryPoint: "vsDeepSky" },
        fragment: {
          module: this.module,
          entryPoint: "fsDeepSky",
          targets: [{ format, blend }],
        },
        primitive: { topology: "triangle-list" },
      })
      .then(
        (p) => this.pipelines.set(key, p),
        () => this.pipelines.delete(key),
      );
    return null;
  }

  private collectDrawList(): DeepSkyStackLayerGpu[] {
    if (this.stackLayers) {
      return this.stackLayers
        .filter((l) => l.style.visible && l.style.opacity > 0.001 && (!!l.primary || !!l.fallback))
        .slice(0, MAX_DEEP_SKY_LAYERS);
    }
    const list: DeepSkyStackLayerGpu[] = [];
    const p = this.params;
    if (p.enabled && p.opacity > 0.001 && (this.primary || this.fallback)) {
      list.push({
        primary: this.primary,
        fallback: this.fallback,
        style: defaultLayerStyle({
          visible: true,
          opacity: p.opacity,
          blendMode: p.blendMode,
          brightness: p.brightness,
          contrast: p.contrast,
          saturation: p.saturation,
        }),
      });
    }
    if (p.overlayEnabled && p.overlayOpacity > 0.001 && this.overlay) {
      list.push({
        primary: this.overlay,
        fallback: null,
        style: defaultLayerStyle({
          visible: true,
          opacity: p.overlayOpacity,
          blendMode: p.overlayBlendMode,
          intensity: p.overlayIntensity,
          tint: p.overlayTint,
        }),
      });
    }
    return list;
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
    const drawList = this.collectDrawList();
    if (drawList.length === 0) return;

    const aspect = (imgW || outW) / Math.max(imgH || outH, 1);
    const basis = cameraIcrsBasis(s, cam, t, aspect);
    if (!basis) return;

    const u = this.uniformData;
    const floatsPerLayer = LAYER_UNIFORM_BYTES / 4; // 64
    const p = this.params;

    for (let idx = 0; idx < drawList.length; idx++) {
      const layer = drawList[idx]!;
      const st = layer.style;
      const off = idx * floatsPerLayer;
      u.fill(0, off, off + floatsPerLayer);

      const premul = st.blendMode !== "fade" ? 1 : 0;
      u.set([outW, outH, 1, hdrActive ? 1 : 0], off + 0);
      u.set(displayView, off + 4);
      u.set([imgW, imgH, hasSceneDepth ? 1 : 0, premul], off + 8);
      u.set(ship ? ship.rect : [0, 0, 0, 0], off + 12);

      if (layer.primary) {
        const [cF, cR, cU] = buildWcsUniformCols(basis, layer.primary.wcs);
        u.set(cF, off + 16);
        u.set(cR, off + 20);
        u.set([cU[0]!, cU[1]!, cU[2]!, st.invert ? 1 : 0], off + 24);
        u.set([layer.primary.wcs.width, layer.primary.wcs.height, 1, st.gamma], off + 28);
      } else {
        u.set([0, 0, 0, st.invert ? 1 : 0], off + 24);
        u.set([0, 0, 0, st.gamma], off + 28);
      }

      const cmId = COLORMAP_GPU_ID.get(st.colormap) ?? 0;
      if (layer.fallback) {
        const [cF, cR, cU] = buildWcsUniformCols(basis, layer.fallback.wcs);
        u.set(cF, off + 32);
        u.set(cR, off + 36);
        u.set(cU, off + 40);
        u.set([layer.fallback.wcs.width, layer.fallback.wcs.height, 1, cmId], off + 44);
      } else {
        u.set([0, 0, 0, cmId], off + 44);
      }

      u.set([st.opacity, st.intensity, st.brightness, st.contrast], off + 48);
      u.set([st.saturation, p.splitX, p.splitRight ? 1 : 0, 1.0], off + 52);

      const curveId = st.stretchCurve === "sqrt" ? 3 : st.stretchCurve === "log" ? 2 : st.stretchCurve === "asinh" ? 1 : 0;
      u.set([st.blackPoint, st.whitePoint, curveId, st.stretchA], off + 56);

      if (st.tint === "custom") {
        const rgb = hexToRgb01(st.tintColor);
        u.set([rgb[0], rgb[1], rgb[2], st.tintStrength], off + 60);
      } else {
        const preset = OVERLAY_TINTS[st.tint] ?? OVERLAY_TINTS.none;
        const strength = st.tint === "none" ? 0 : st.tintStrength > 0 ? st.tintStrength : preset.strength;
        u.set([preset.rgb[0], preset.rgb[1], preset.rgb[2], strength], off + 60);
      }
    }

    this.device.queue.writeBuffer(this.uniformBuf, 0, u.subarray(0, drawList.length * floatsPerLayer));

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

    let lastPipe: GPURenderPipeline | null = null;
    for (let idx = 0; idx < drawList.length; idx++) {
      const layer = drawList[idx]!;
      const pipe = this.ensurePipeline(format, layer.style.blendMode);
      if (!pipe) continue;
      if (pipe !== lastPipe) {
        pass.setPipeline(pipe);
        lastPipe = pipe;
      }
      const bg = this.device.createBindGroup({
        layout: this.bgl!,
        entries: [
          {
            binding: 0,
            resource: { buffer: this.uniformBuf, offset: idx * LAYER_UNIFORM_BYTES, size: LAYER_UNIFORM_BYTES },
          },
          { binding: 1, resource: { buffer: moments } },
          { binding: 2, resource: { buffer: sceneDepth } },
          { binding: 3, resource: ship ? ship.view : this.dummyView },
          { binding: 4, resource: ship ? ship.scene : this.dummyView },
          { binding: 5, resource: layer.primary ? layer.primary.view : this.dummyView },
          { binding: 6, resource: layer.fallback ? layer.fallback.view : this.dummyView },
          { binding: 7, resource: this.sampler },
        ],
      });
      pass.setBindGroup(0, bg);
      pass.draw(3);
    }
    pass.end();
  }

  destroy(): void {
    this.clearAll();
    this.uniformBuf.destroy();
    this.dummyTex.destroy();
  }
}
