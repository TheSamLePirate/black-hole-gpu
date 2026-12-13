// Unified AAA Deep-Sky Observatory & Telescope controller + automation API (__bh.telescope / TARS).
// Coordinates:
// - Motorized telescope mount (Equatorial North-up sidereal drive, Alt-Az sidereal drive, body lock, or ground-fixed)
// - Unlimited N-layer astrophotography stack (live CDS HiPS2FITS base + overlay + arbitrary imported FITS/Astro-TIFF layers)
// - Per-layer GPU stretch (linear/asinh/log/sqrt, black/white, gamma, invert), colorization (presets + custom RGB + 8 colormaps),
//   blend modes (add/screen/fade/lighten), multi-band FITS channel mapping & band splitting, Z-order & Solo
// - Persistent TelescopeEyepieceUI and annotated/clean PNG capture.

import { cameraFrame } from "../camera";
import type { CameraController } from "../controls";
import type { Vec3 } from "../physics";
import type { Renderer } from "../renderer";
import { altAzOf, horizonAt, icrsOf, lookOf, raDecOf } from "../skychart";
import { utcOf } from "../system/solar";
import { nextSeen, type Observable } from "../system/observing";
import { BODY_NAMES, onOurSide } from "../targeting";
import { findObservable } from "../ui/observe";
import { drawTelescope, type ReticleStyle } from "../ui/telescope";
import { projectLook } from "../shadow";
import { dot, lin } from "../math/vec3";
import { eclOf } from "../system/orientation";
import { findMessier, fmtDecDms, fmtRaHms, MESSIER, parseRaDec, raDecToHome, raDecToIcrs } from "./messier";
import { DeepSkyLoader, type DeepSkyLoaderState } from "./deep-sky-loader";
import {
  cameraIcrsBasis,
  defaultLayerStyle,
  MAX_DEEP_SKY_LAYERS,
  type DeepSkyBlendMode,
  type DeepSkyCutoutGpu,
  type DeepSkyLayerStyle,
  type DeepSkyRenderParams,
  type DeepSkyStackLayerGpu,
  type LayerBlendMode,
  type LayerColormapId,
  type LayerStretchCurve,
  type OverlayBlendMode,
  type OverlayTintId,
} from "./deep-sky-pass";
import { composeBandMapping, parseAstroFile, type ImportedAstroMeta } from "./astro-import";
import {
  buildLegacySurveyFitsUrl,
  queryCoverageAt,
  querySimbadField,
  resolveObjectName,
  type LegacySurveyLayer,
  type ResolvedAstroObject,
  type SimbadFieldObject,
} from "./astro-services";
import { gisProxyBase } from "../gis/net";
import { buildTanWcs, DEEP_SKY_SURVEYS, getSurvey, renderSyntheticWcsImage, type SurveyId, type TanWcs } from "./surveys";
import { TelescopeEyepieceUI, type DrawerTab, type SkyOptionKey, type TelescopeTelemetry } from "./telescope-ui";

const D = Math.PI / 180;

export type MountMode = "equatorial" | "altaz" | "ground";
export type StackPresetId = "sho" | "hoo" | "rgb" | "natural" | "reset";

export interface ObservatoryLayerSnapshot {
  id: string;
  kind: "survey-base" | "survey-overlay" | "import";
  name: string;
  surveyId?: SurveyId;
  meta?: ImportedAstroMeta;
  style: DeepSkyLayerStyle;
  hasCutout: boolean;
  canSplitBands: boolean;
  soloed: boolean;
}

interface InternalLayer {
  id: string;
  kind: "survey-base" | "survey-overlay" | "import";
  name: string;
  style: DeepSkyLayerStyle;
  meta?: ImportedAstroMeta;
  rawPlanes?: Uint16Array[];
  cutout?: DeepSkyCutoutGpu;
}

export interface TelescopeControllerHost {
  camera: CameraController;
  renderer: Renderer;
  canvas: HTMLCanvasElement;
  getTime(): number;
  getPlace(): { lat: number; lon: number } | null;
  observeAt(o: Observable, at?: number): string | null;
  toggleTelescope(): void;
  setSkyOption(key: SkyOptionKey, on: boolean): void;
  setSkyOpacity(opacity: number): void;
  onSettingsChanged(keys: string[]): void;
  downloadBlob(blob: Blob, filename: string): void;
  touch(): void;
}

export interface TelescopeApi {
  state(): {
    open: boolean;
    target: string | null;
    tracking: "body" | "sidereal" | "free";
    mountMode: MountMode;
    siderealTracking: boolean;
    fovDeg: number;
    raDeg: number | null;
    decDeg: number | null;
    altDeg: number | null;
    azDeg: number | null;
    northUp: boolean;
    exposureEv: number;
    autoExposure: boolean;
    reticle: ReticleStyle;
    measures: boolean;
    vignette: boolean;
    cleanView: boolean;
    grids: {
      equatorial: boolean;
      horizontal: boolean;
      ecliptic: boolean;
      constellations: boolean;
      starNames: boolean;
      opacity: number;
    };
    nightVision: boolean;
    drawer: DrawerTab;
    deepSky: DeepSkyLoaderState & DeepSkyRenderParams;
    overlay: DeepSkyLoaderState;
    imported: { base: ImportedAstroMeta | null; overlay: ImportedAstroMeta | null };
    layers: ObservatoryLayerSnapshot[];
    soloLayerId: string | null;
  };
  open(drawer?: DrawerTab): void;
  close(): void;
  drawer(tab: DrawerTab): void;
  aim(query: string, at?: number | "best"): string | null;
  aimRaDec(raDeg: number, decDeg: number, label?: string, fovDeg?: number): void;
  recenter(): void;
  setFov(fovDeg: number): void;
  setNorthUp(on: boolean): void;
  /** Sets the motorized telescope mount mode: equatorial (North up + Earth rotation tracking), altaz (horizon + Earth rotation tracking), or ground (fixed to ground). */
  setMountMode(mode: MountMode): void;
  setExposureEv(ev: number): void;
  setAutoExposure(on: boolean): void;
  setReticle(style: ReticleStyle): void;
  setMeasures(on: boolean): void;
  setVignette(on: boolean): void;
  setCleanView(on: boolean): void;
  setSkyOption(key: SkyOptionKey, on: boolean): void;
  setSkyOpacity(opacity: number): void;
  setNightVision(on: boolean): void;
  deepSky(opts: {
    enabled?: boolean;
    survey?: SurveyId;
    opacity?: number;
    blendMode?: DeepSkyBlendMode;
    brightness?: number;
    contrast?: number;
    saturation?: number;
    splitX?: number;
    splitRight?: boolean;
  }): void;
  /** Configures the simultaneous 2nd spectral overlay layer (backward-compatible legacy control). */
  overlay(opts: {
    enabled?: boolean;
    survey?: SurveyId;
    opacity?: number;
    blendMode?: OverlayBlendMode;
    intensity?: number;
    tint?: OverlayTintId;
  }): void;
  /** Returns all layers in the unified N-layer observatory stack (bottom-to-top Z-order). */
  layers(): ObservatoryLayerSnapshot[];
  /** Imports a FITS or Astro-TIFF ArrayBuffer as a new independent layer in the N-layer stack. */
  importLayerBytes(buf: ArrayBuffer, name: string, style?: Partial<DeepSkyLayerStyle>): ObservatoryLayerSnapshot;
  /** Imports a FITS or Astro-TIFF URL as a new independent layer in the N-layer stack. */
  importLayerUrl(url: string, style?: Partial<DeepSkyLayerStyle>): Promise<ObservatoryLayerSnapshot>;
  /** Updates any visual, colorization, colormap, stretch, or blend setting on a layer by ID. */
  updateLayer(id: string, patch: Partial<DeepSkyLayerStyle>): void;
  /** Re-maps [R, G, B] band plane indices on a multi-band FITS layer (e.g. DESI DR10 griz/grz). */
  setLayerBands(id: string, mapping: [number, number, number]): void;
  /** Splits a multi-band FITS layer into independent colorizable monochrome layers (one per band). */
  splitLayerBands(id: string): ObservatoryLayerSnapshot[];
  /** Moves a layer up (+1, towards front) or down (-1, towards back) in the compositing stack. */
  moveLayer(id: string, delta: -1 | 1): void;
  /** Solos a single layer (or pass null / same id to un-solo). */
  soloLayer(id: string | null): void;
  /** Removes an imported layer by ID. */
  removeLayer(id: string): void;
  /** Clears all imported FITS/Astro-TIFF layers. */
  clearImportedLayers(): void;
  /** Applies an astrophotography colorization preset across imported layers (sho / hoo / rgb / natural / reset). */
  applyStackPreset(preset: StackPresetId): void;
  /** Legacy slot import: imports a FITS/Astro-TIFF URL into Layer 1 ("base") or Layer 2 ("overlay") and adds to stack. */
  importUrl(url: string, slot?: "base" | "overlay"): Promise<ImportedAstroMeta>;
  /** Legacy slot import: imports a FITS/Astro-TIFF ArrayBuffer into Layer 1 ("base") or Layer 2 ("overlay") and adds to stack. */
  importBytes(buf: ArrayBuffer, name: string, slot?: "base" | "overlay"): ImportedAstroMeta;
  /** Imports a live 32-bit FITS cutout from DESI Legacy Survey Viewer at the current telescope aim. */
  importLegacyFits(slot?: "base" | "overlay" | "new", layer?: LegacySurveyLayer): Promise<ImportedAstroMeta>;
  /** Clears an imported FITS/Astro-TIFF from the given legacy slot. */
  clearImport(slot?: "base" | "overlay"): void;
  /** Resolves any astronomical object name via CDS Sesame (SIMBAD / NED / VizieR). */
  resolve(query: string): Promise<ResolvedAstroObject | null>;
  /** Resolves an object via CDS Sesame and slews the telescope onto its J2000 coordinates. */
  aimOnline(query: string, fovDeg?: number): Promise<ResolvedAstroObject | null>;
  /** Queries CDS MocServer for which surveys cover the current telescope aim. */
  coverage(): Promise<SurveyId[]>;
  /** Queries SIMBAD TAP for notable catalogued objects inside the current eyepiece FOV. */
  identifyField(limit?: number): Promise<SimbadFieldObject[]>;
  /** Injects a synthetic WCS starfield for deterministic A/B/C & negative-control (invertRa) verification. */
  injectSynthetic(opts: {
    raDeg: number;
    decDeg: number;
    fovDeg: number;
    size?: number;
    stars: { raDeg: number; decDeg: number; color?: [number, number, number]; radiusPx?: number }[];
    invertRa?: boolean;
  }): TanWcs;
  surveys(): typeof DEEP_SKY_SURVEYS;
  messier(): {
    id: string;
    name: string;
    nameFr: string;
    raDeg: number;
    decDeg: number;
    mag: number;
    sizeArcmin: number;
    type: string;
    con: string;
  }[];
  capture(annotated?: boolean): Promise<void>;
}

const VALID_TINTS = new Set<string>(["none", "red", "green", "blue", "halpha", "oiii", "sii", "hbeta", "ir", "uv", "custom"]);

export class TelescopeController {
  readonly loader: DeepSkyLoader;
  readonly overlayLoader: DeepSkyLoader;
  readonly ui: TelescopeEyepieceUI;
  private reticleStyle: ReticleStyle = "cross";
  private showMeasures = true;
  private vignette = true;
  private nightVision = false;
  private lastTelescopeOpen = false;
  private lastSyncKey = "";
  private lastOverlaySyncKey = "";
  private importedBase: ImportedAstroMeta | null = null;
  private importedOverlay: ImportedAstroMeta | null = null;

  /** Unified N-layer stack ordered bottom-to-top (drawn in this order on GPU). */
  private stack: InternalLayer[] = [];
  private soloId: string | null = null;
  private nextImportSeq = 1;

  constructor(private h: TelescopeControllerHost) {
    // Initialize the 2 built-in live CDS survey layers in the unified stack
    this.stack = [
      {
        id: "survey-base",
        kind: "survey-base",
        name: "DSS2",
        style: defaultLayerStyle({ visible: false, opacity: 0.85, blendMode: "fade" }),
      },
      {
        id: "survey-overlay",
        kind: "survey-overlay",
        name: "H-α",
        style: defaultLayerStyle({ visible: false, opacity: 0.6, blendMode: "screen", intensity: 1.0, tint: "none" }),
      },
    ];

    this.loader = new DeepSkyLoader({
      onCutout: (slot, wcs, src) => {
        this.h.renderer.deepSky.setCutout(slot, wcs, src);
        this.pushStackToGpu();
      },
      onClear: (slot) => {
        if (slot === "all") {
          this.h.renderer.deepSky.clearSlot("primary");
          this.h.renderer.deepSky.clearSlot("fallback");
        } else {
          this.h.renderer.deepSky.clearSlot(slot);
        }
        this.pushStackToGpu();
      },
      onStateChange: () => {
        this.ui?.onDeepSkyStateChange();
      },
      requestRender: () => {
        this.pushStackToGpu();
      },
    });

    this.overlayLoader = new DeepSkyLoader({
      onCutout: (slot, wcs, src) => {
        if (slot === "primary") {
          this.h.renderer.deepSky.setCutout("overlay", wcs, src);
          this.pushStackToGpu();
        }
      },
      onClear: () => {
        this.h.renderer.deepSky.clearSlot("overlay");
        this.pushStackToGpu();
      },
      onStateChange: () => {
        this.ui?.onDeepSkyStateChange();
      },
      requestRender: () => {
        this.pushStackToGpu();
      },
    });
    this.overlayLoader.setSurvey("halpha");

    this.ui = new TelescopeEyepieceUI({
      getTelemetry: () => this.getTelemetry(),
      getPlace: () => this.h.getPlace(),
      getDeepSkyState: () => this.loader.getState(),
      getOverlayState: () => this.overlayLoader.getState(),
      getDeepSkyParams: () => ({ ...this.h.renderer.deepSky.params }),
      getImported: () => ({ base: this.importedBase, overlay: this.importedOverlay }),
      getLayers: () => this.getLayerSnapshots(),
      getSoloLayerId: () => this.soloId,
      setOverlayEnabled: (on) => {
        this.setOverlayLayerEnabled(on);
      },
      setOverlaySurvey: (id) => {
        this.importedOverlay = null;
        this.overlayLoader.setSurvey(id);
        const ov = this.findLayer("survey-overlay");
        if (ov) ov.name = getSurvey(id).shortName;
        this.pushStackToGpu();
      },
      importFile: (file, slot) => (slot === "new" ? this.importLayerFile(file).then((l) => l.meta!) : this.importFile(file, slot)),
      importFiles: (files) => this.importFiles(files),
      importUrl: (url, slot) => (slot === "new" ? this.importLayerUrl(url).then((l) => l.meta!) : this.importUrl(url, slot)),
      importLegacyFits: (slot, layer) => this.importLegacyFits(slot, layer),
      clearImport: (slot) => this.clearImport(slot),
      updateLayer: (id, patch) => this.updateLayer(id, patch),
      setLayerBands: (id, mapping) => this.setLayerBands(id, mapping),
      splitLayerBands: (id) => this.splitLayerBands(id),
      moveLayer: (id, delta) => this.moveLayer(id, delta),
      soloLayer: (id) => this.soloLayer(id),
      removeLayer: (id) => this.removeLayer(id),
      clearImportedLayers: () => this.clearImportedLayers(),
      applyStackPreset: (preset) => this.applyStackPreset(preset),
      resolveOnline: (query) => resolveObjectName(query),
      queryCoverage: () => this.queryCoverage(),
      identifyField: (limit) => this.identifyField(limit),
      aimObservable: (o, at) => this.h.observeAt(o, at),
      aimRaDec: (ra, dec, label, fov) => this.aimRaDec(ra, dec, label, fov),
      recenter: () => this.recenter(),
      setFov: (fov) => {
        const vc = this.h.camera.viewController();
        vc.setFov(fov);
        this.h.touch();
      },
      setTrackingFree: () => this.setMountMode("ground"),
      setMountMode: (mode) => this.setMountMode(mode),
      setNorthUp: (on) => {
        const vc = this.h.camera.viewController();
        vc.rig.northUp = on;
        vc.rig.siderealMount = true;
        this.h.touch();
      },
      setSpot: (on) => {
        const vc = this.h.camera.viewController();
        vc.s.telescopeSpot = this.h.camera.s.telescopeSpot = on;
        this.h.onSettingsChanged(["telescopeSpot"]);
      },
      setAutoExposure: (on) => {
        const vc = this.h.camera.viewController();
        vc.s.autoExposure = this.h.camera.s.autoExposure = on;
        this.h.onSettingsChanged(["autoExposure"]);
      },
      setExposureEv: (ev) => {
        const clamped = Math.max(-4, Math.min(4, ev));
        const vc = this.h.camera.viewController();
        vc.s.exposure = this.h.camera.s.exposure = clamped;
        this.h.onSettingsChanged(["exposure"]);
      },
      setSkyOption: (k, on) => this.h.setSkyOption(k, on),
      setSkyOpacity: (opacity) => this.h.setSkyOpacity(opacity),
      setDeepSkyEnabled: (on) => {
        this.setBaseLayerEnabled(on);
      },
      setSurvey: (id) => {
        this.importedBase = null;
        this.loader.setSurvey(id);
        const base = this.findLayer("survey-base");
        if (base) base.name = getSurvey(id).shortName;
        this.pushStackToGpu();
      },
      setDeepSkyParams: (p) => {
        this.applyLegacyParams(p);
      },
      setReticle: (style) => {
        this.reticleStyle = style;
        this.h.touch();
      },
      setMeasures: (on) => {
        this.showMeasures = on;
        this.h.touch();
      },
      setVignette: (on) => {
        this.vignette = on;
        this.h.touch();
      },
      onCleanViewChange: () => {
        this.h.touch();
      },
      setNightVision: (on) => {
        this.nightVision = on;
        this.h.touch();
      },
      capture: (annotated) => this.capture(annotated),
      exit: () => {
        const vc = this.h.camera.viewController();
        if (vc.s.telescope) this.h.toggleTelescope();
      },
    });
  }

  private findLayer(id: string): InternalLayer | undefined {
    return this.stack.find((l) => l.id === id);
  }

  private setBaseLayerEnabled(on: boolean): void {
    this.h.renderer.setDeepSkyParams({ enabled: on });
    this.loader.setEnabled(on);
    const base = this.findLayer("survey-base");
    if (base) base.style.visible = on;
    this.pushStackToGpu();
  }

  private setOverlayLayerEnabled(on: boolean): void {
    this.h.renderer.setDeepSkyParams({ overlayEnabled: on });
    this.overlayLoader.setEnabled(on);
    const ov = this.findLayer("survey-overlay");
    if (ov) ov.style.visible = on;
    this.pushStackToGpu();
  }

  private applyLegacyParams(p: Partial<DeepSkyRenderParams>): void {
    this.h.renderer.setDeepSkyParams(p);
    const base = this.findLayer("survey-base");
    if (base) {
      if (p.enabled !== undefined) base.style.visible = p.enabled;
      if (p.opacity !== undefined) base.style.opacity = p.opacity;
      if (p.blendMode !== undefined) base.style.blendMode = p.blendMode;
      if (p.brightness !== undefined) base.style.brightness = p.brightness;
      if (p.contrast !== undefined) base.style.contrast = p.contrast;
      if (p.saturation !== undefined) base.style.saturation = p.saturation;
    }
    const ov = this.findLayer("survey-overlay");
    if (ov) {
      if (p.overlayEnabled !== undefined) ov.style.visible = p.overlayEnabled;
      if (p.overlayOpacity !== undefined) ov.style.opacity = p.overlayOpacity;
      if (p.overlayBlendMode !== undefined) ov.style.blendMode = p.overlayBlendMode;
      if (p.overlayIntensity !== undefined) ov.style.intensity = p.overlayIntensity;
      if (p.overlayTint !== undefined) ov.style.tint = p.overlayTint;
    }
    this.pushStackToGpu();
  }

  /** Pushes the unified N-layer stack to DeepSkyPass so the GPU draws every visible layer bottom-to-top. */
  private pushStackToGpu(): void {
    const pass = this.h.renderer.deepSky;
    const gpuLayers: DeepSkyStackLayerGpu[] = [];
    for (const l of this.stack) {
      const effectiveVisible = this.soloId ? l.id === this.soloId : l.style.visible;
      if (!effectiveVisible || l.style.opacity <= 0.001) continue;
      if (l.kind === "survey-base") {
        if (!pass.primary && !pass.fallback) continue;
        gpuLayers.push({ primary: pass.primary, fallback: pass.fallback, style: l.style });
      } else if (l.kind === "survey-overlay") {
        if (!pass.overlay) continue;
        gpuLayers.push({ primary: pass.overlay, fallback: null, style: l.style });
      } else if (l.cutout) {
        gpuLayers.push({ primary: l.cutout, fallback: null, style: l.style });
      }
    }
    pass.setStack(gpuLayers);
    this.h.renderer.markDeepSkyDirty();
    this.h.touch();
  }

  getLayerSnapshots(): ObservatoryLayerSnapshot[] {
    const pass = this.h.renderer.deepSky;
    return this.stack.map((l) => {
      let hasCutout = false;
      let surveyId: SurveyId | undefined;
      if (l.kind === "survey-base") {
        hasCutout = !!(pass.primary || pass.fallback);
        surveyId = this.loader.getState().surveyId;
      } else if (l.kind === "survey-overlay") {
        hasCutout = !!pass.overlay;
        surveyId = this.overlayLoader.getState().surveyId;
      } else {
        hasCutout = !!l.cutout;
      }
      return {
        id: l.id,
        kind: l.kind,
        name: l.name,
        surveyId,
        meta: l.meta,
        style: { ...l.style },
        hasCutout,
        canSplitBands: !!(l.rawPlanes && l.rawPlanes.length > 1),
        soloed: this.soloId === l.id,
      };
    });
  }

  setMountMode(mode: MountMode): void {
    const vc = this.h.camera.viewController();
    if (mode === "ground") {
      vc.rig.siderealMount = false;
      vc.rig.star = null;
      if (vc.s.lookAt) vc.setLookAt(false);
    } else {
      vc.rig.siderealMount = true;
      vc.rig.northUp = mode === "equatorial";
      if (!vc.s.lookAt && !vc.rig.star) {
        // Lock current sky direction immediately so Earth rotation is compensated right away
        const w = vc.rigWorld();
        if (w?.ours) {
          vc.rig.star = [...w.fwd];
          vc.rig.lookKey = "";
        }
      }
    }
    this.h.touch();
  }

  get overlayOptions(): {
    reticle: ReticleStyle;
    showMeasures: boolean;
    vignette: boolean;
    cleanView: boolean;
    nightVision: boolean;
    splitX: number;
    surveyLabel?: string;
    credit?: string;
  } {
    const st = this.loader.getState();
    const s = getSurvey(st.surveyId);
    const activeImports = this.stack.filter((l) => l.kind === "import" && l.style.visible);
    const label = activeImports.length > 0 ? activeImports.map((l) => l.name).join(" + ") : st.enabled ? s.name : undefined;
    return {
      reticle: this.reticleStyle,
      showMeasures: this.showMeasures,
      vignette: this.vignette,
      cleanView: this.ui.isCleanView,
      nightVision: this.nightVision,
      splitX: this.ui.splitPosition,
      surveyLabel: label,
      credit: st.enabled ? s.credit : activeImports[0]?.meta?.origin,
    };
  }

  /** Computes projected screen-space angles [rad] of celestial North and East around the optical center. */
  celestialCompass(cam: ReturnType<typeof cameraFrame>): { north: number | null; east: number | null } {
    const vc = this.h.camera.viewController();
    const s = vc.s;
    if (!onOurSide(s, cam)) return { north: null, east: null };
    const t = this.h.getTime();
    const aspect = this.h.canvas.width / Math.max(this.h.canvas.height, 1);
    const basis = cameraIcrsBasis(s, cam, t, aspect);
    if (!basis) return { north: null, east: null };
    const { F, R, U } = basis;
    const nVec: Vec3 = [-F[2] * F[0], -F[2] * F[1], 1 - F[2] * F[2]];
    const nLen = Math.hypot(nVec[0], nVec[1], nVec[2]);
    if (nLen < 1e-5) return { north: null, east: null };
    const N: Vec3 = [nVec[0] / nLen, nVec[1] / nLen, nVec[2] / nLen];
    const E: Vec3 = [N[1] * F[2] - N[2] * F[1], N[2] * F[0] - N[0] * F[2], N[0] * F[1] - N[1] * F[0]];

    const rLen = Math.hypot(R[0], R[1], R[2]) || 1;
    const uLen = Math.hypot(U[0], U[1], U[2]) || 1;
    const Ru: Vec3 = [R[0] / rLen, R[1] / rLen, R[2] / rLen];
    const Uu: Vec3 = [U[0] / uLen, U[1] / uLen, U[2] / uLen];

    const nx = dot(N, Ru);
    const ny = -dot(N, Uu);
    const ex = dot(E, Ru);
    const ey = -dot(E, Uu);
    return {
      north: Math.atan2(ny, nx),
      east: Math.atan2(ey, ex),
    };
  }

  getTelemetry(): TelescopeTelemetry {
    const vc = this.h.camera.viewController();
    const s = vc.s;
    const t = this.h.getTime();
    const cam = cameraFrame(s);
    const aspect = this.h.canvas.width / Math.max(this.h.canvas.height, 1);
    const basis = cameraIcrsBasis(s, cam, t, aspect);
    let raDeg: number | null = null;
    let decDeg: number | null = null;
    if (basis) {
      const F = basis.F;
      raDeg = (((Math.atan2(F[1], F[0]) / D) % 360) + 360) % 360;
      decDeg = Math.asin(Math.max(-1, Math.min(1, F[2]))) / D;
    }

    const hz = horizonAt(s, cam, t);
    let altDeg: number | null = null;
    let azDeg: number | null = null;
    if (hz && basis) {
      const homeF = eclOf(basis.F);
      const [alt, az] = altAzOf(hz, homeF);
      altDeg = alt;
      azDeg = az;
    }

    let tracking: "body" | "sidereal" | "free" = "free";
    let targetName: string | null = null;
    if (vc.rig.star) {
      tracking = "sidereal";
      targetName = vc.rig.starName || null;
    } else if (s.lookAt) {
      tracking = "body";
      targetName = BODY_NAMES[s.target] ?? String(s.target);
    }

    const mountMode: MountMode = !vc.rig.siderealMount && !s.lookAt && !vc.rig.star ? "ground" : vc.rig.northUp ? "equatorial" : "altaz";

    const canRecenter =
      (tracking === "free" && (!!vc.rig.lastSkyTarget || !!s.target)) ||
      (tracking === "sidereal" && !!vc.rig.lastSkyTarget && !!vc.rig.star && dot(vc.rig.star, vc.rig.lastSkyTarget.v) < 0.999999) ||
      (tracking === "body" && (Math.abs(vc.rig.yawOff) > 1e-4 || Math.abs(vc.rig.pitchOff) > 1e-4));

    return {
      targetName,
      tracking,
      mountMode,
      siderealTracking: tracking !== "free" || vc.rig.siderealMount,
      canRecenter,
      fovDeg: s.fov,
      raDeg,
      decDeg,
      altDeg,
      azDeg,
      utcMs: utcOf(t),
      onGround: !!hz,
      northUp: vc.rig.northUp,
      spotOn: s.telescopeSpot,
      autoExposure: s.autoExposure,
      exposureEv: s.exposure,
      skyLines: s.skyLines,
      starNames: s.starNames,
      gridEquatorial: s.gridEquatorial,
      gridHorizontal: s.gridHorizontal,
      skyEcliptic: s.skyEcliptic,
      skyChartOpacity: s.skyChartOpacity,
    };
  }

  aimRaDec(raDeg: number, decDeg: number, label?: string, fovDeg?: number): void {
    const v = raDecToHome(raDeg, decDeg);
    const name = label ?? `AD ${fmtRaHms(raDeg, 0)} · Dec ${fmtDecDms(decDeg, 0)}`;
    const obs: Observable = { kind: "dso", id: `coord:${raDeg.toFixed(3)},${decDeg.toFixed(3)}`, name, v, angRad: 0 };
    const why = this.h.observeAt(obs);
    if (why) {
      // Even off-Earth (in space / free camera), orient telescope to the sidereal direction and leave orbit mode!
      const vc = this.h.camera.viewController();
      if (vc.s.rotation === "orbit") vc.s.rotation = "free";
      vc.rig.star = [...v] as Vec3;
      vc.rig.starName = name;
      vc.rig.starKey = obs.id;
      vc.rig.starAng = 0;
      vc.rig.siderealMount = true;
      vc.rig.lastSkyTarget = { key: obs.id, name, v: [...v] as Vec3, ang: 0 };
      vc.rig.lookKey = "";
      if (vc.s.lookAt) vc.setLookAt(false);
      if (!vc.s.telescope) vc.setTelescope(true);
    }
    if (fovDeg !== undefined) this.h.camera.viewController().setFov(fovDeg);
    this.h.touch();
  }

  recenter(): void {
    const vc = this.h.camera.viewController();
    vc.rig.yawOff = 0;
    vc.rig.pitchOff = 0;
    if (vc.rig.lastSkyTarget && !vc.s.lookAt) {
      const lt = vc.rig.lastSkyTarget;
      vc.rig.star = [...lt.v] as Vec3;
      vc.rig.starName = lt.name;
      vc.rig.starKey = lt.key;
      vc.rig.starAng = lt.ang;
      vc.rig.siderealMount = true;
      vc.rig.lookKey = "";
      if (vc.s.lookAt) vc.setLookAt(false);
    } else if (vc.s.target) {
      vc.rig.siderealMount = true;
      vc.setLookAt(true);
    }
    this.h.touch();
  }

  /** Called once per frame from the main loop to reconcile eyepiece UI & deep-sky cutouts with active view. */
  tick(): void {
    const vc = this.h.camera.viewController();
    const s = vc.s;
    const isOpen = !!s.telescope && !this.h.renderer.offlineActive;

    if (isOpen !== this.lastTelescopeOpen) {
      this.lastTelescopeOpen = isOpen;
      this.ui.setOpen(isOpen);
      if (!isOpen) {
        // Closing telescope: turn off live CDS survey layers cleanly (imported FITS layers are preserved for re-entry)
        this.h.renderer.setDeepSkyParams({ enabled: false, overlayEnabled: false, splitX: -1 });
        const base = this.findLayer("survey-base");
        if (base) base.style.visible = false;
        const ov = this.findLayer("survey-overlay");
        if (ov) ov.style.visible = false;
        this.loader.resetSession();
        this.overlayLoader.resetSession();
        this.lastSyncKey = "";
        this.lastOverlaySyncKey = "";
        this.pushStackToGpu();
      } else {
        this.pushStackToGpu();
      }
    }

    if (!isOpen) return;

    this.ui.updateTelemetry(false);

    const baseEnabled = this.loader.getState().enabled;
    const ovEnabled = this.overlayLoader.getState().enabled;
    if (baseEnabled || ovEnabled) {
      const t = this.h.getTime();
      const cam = cameraFrame(s);
      const aspect = this.h.canvas.width / Math.max(this.h.canvas.height, 1);
      const basis = cameraIcrsBasis(s, cam, t, aspect);
      if (basis) {
        const F = basis.F;
        const raDeg = (((Math.atan2(F[1], F[0]) / D) % 360) + 360) % 360;
        const decDeg = Math.asin(Math.max(-1, Math.min(1, F[2]))) / D;
        const key = `${raDeg.toFixed(4)},${decDeg.toFixed(4)},${s.fov.toFixed(4)},${aspect.toFixed(3)}`;
        if (baseEnabled && key !== this.lastSyncKey) {
          this.lastSyncKey = key;
          this.loader.syncView(raDeg, decDeg, F, s.fov, aspect, false);
        }
        if (ovEnabled && key !== this.lastOverlaySyncKey) {
          this.lastOverlaySyncKey = key;
          this.overlayLoader.syncView(raDeg, decDeg, F, s.fov, aspect, false);
        }
      }
    }
  }

  /** Imports a FITS or Astro-TIFF ArrayBuffer as a new independent layer in the N-layer stack. */
  importLayerBytes(buf: ArrayBuffer, name: string, styleOverride?: Partial<DeepSkyLayerStyle>): ObservatoryLayerSnapshot {
    const tel = this.getTelemetry();
    const fallback = {
      raDeg: tel.raDeg ?? 83.8221,
      decDeg: tel.decDeg ?? -5.3911,
      fovDeg: tel.fovDeg || 2.0,
    };
    const parsed = parseAstroFile(buf, name, fallback);
    const { rgba, float16, rawPlanes, ...meta } = parsed;

    // Upload RGBA16F for linear scientific FITS/TIFF (real-time GPU stretch!), RGBA8 for pre-stretched 8-bit
    const cutout = this.h.renderer.deepSky.createCutout(parsed.wcs, float16 ?? rgba);

    const existingImports = this.stack.filter((l) => l.kind === "import");
    // Check if another imported layer overlaps this sky region -> default to additive/screen blend for multi-band stacking!
    const overlapsExisting = existingImports.some((l) => {
      if (!l.meta?.hasWcs || !meta.hasWcs) return false;
      const cosA = dot(l.meta.wcs.center, meta.wcs.center);
      return cosA > Math.cos(2.0 * D);
    });

    const suggestedTint = parsed.suggestedTint && VALID_TINTS.has(parsed.suggestedTint) ? (parsed.suggestedTint as OverlayTintId) : "none";
    const isMono = parsed.channels === 1;
    const defaultBlend: LayerBlendMode = overlapsExisting ? (isMono ? "add" : "screen") : "fade";
    const style = defaultLayerStyle({
      visible: true,
      opacity: overlapsExisting ? 0.85 : 1.0,
      blendMode: defaultBlend,
      stretchCurve: parsed.isLinear ? "asinh" : "linear",
      stretchA: parsed.isLinear ? 10.0 : 8.0,
      tint: isMono ? suggestedTint : "none",
      tintStrength: isMono && suggestedTint !== "none" ? 1.0 : 0.95,
      ...styleOverride,
    });

    const id = `imp-${this.nextImportSeq++}`;
    const layer: InternalLayer = {
      id,
      kind: "import",
      name,
      meta,
      rawPlanes,
      cutout,
      style,
    };

    // Enforce GPU stack cap cleanly
    while (this.stack.length >= MAX_DEEP_SKY_LAYERS) {
      const oldestImpIdx = this.stack.findIndex((l) => l.kind === "import");
      if (oldestImpIdx < 0) break;
      const [removed] = this.stack.splice(oldestImpIdx, 1);
      removed?.cutout?.texture.destroy();
    }

    this.stack.push(layer);
    this.pushStackToGpu();
    this.ui.onDeepSkyStateChange();
    return this.getLayerSnapshots().find((x) => x.id === id)!;
  }

  async importLayerFile(file: File, style?: Partial<DeepSkyLayerStyle>): Promise<ObservatoryLayerSnapshot> {
    const buf = await file.arrayBuffer();
    return this.importLayerBytes(buf, file.name, style);
  }

  async importFiles(files: FileList | File[]): Promise<ObservatoryLayerSnapshot[]> {
    const list = Array.from(files);
    const out: ObservatoryLayerSnapshot[] = [];
    for (const f of list) {
      out.push(await this.importLayerFile(f));
    }
    return out;
  }

  async importLayerUrl(url: string, style?: Partial<DeepSkyLayerStyle>): Promise<ObservatoryLayerSnapshot> {
    const { buf, cleanName } = await this.fetchRemoteAstroBytes(url);
    return this.importLayerBytes(buf, cleanName, style);
  }

  private async fetchRemoteAstroBytes(url: string): Promise<{ buf: ArrayBuffer; cleanName: string }> {
    let res: Response | null = null;
    try {
      const r = await fetch(url, { mode: "cors", credentials: "omit" });
      if (r.ok) res = r;
    } catch {
      // Fall through to /gis-proxy
    }
    if (!res) {
      const proxyUrl = `${gisProxyBase()}/gis-proxy?url=${encodeURIComponent(url)}`;
      const r = await fetch(proxyUrl, { credentials: "omit" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      res = r;
    }
    const buf = await res.arrayBuffer();
    const cleanName = url.split("?")[0]?.split("/").pop() || "remote.fits";
    return { buf, cleanName };
  }

  updateLayer(id: string, patch: Partial<DeepSkyLayerStyle>): void {
    const l = this.findLayer(id);
    if (!l) return;
    Object.assign(l.style, patch);
    // Keep legacy renderer.deepSky.params in sync when editing built-in survey layers
    if (l.kind === "survey-base") {
      if (patch.visible !== undefined) this.loader.setEnabled(patch.visible);
      this.h.renderer.setDeepSkyParams({
        enabled: l.style.visible,
        opacity: l.style.opacity,
        brightness: l.style.brightness,
        contrast: l.style.contrast,
        saturation: l.style.saturation,
      });
    } else if (l.kind === "survey-overlay") {
      if (patch.visible !== undefined) this.overlayLoader.setEnabled(patch.visible);
      this.h.renderer.setDeepSkyParams({
        overlayEnabled: l.style.visible,
        overlayOpacity: l.style.opacity,
        overlayIntensity: l.style.intensity,
        overlayTint: l.style.tint,
      });
    }
    this.pushStackToGpu();
    this.ui.onDeepSkyStateChange();
  }

  setLayerBands(id: string, mapping: [number, number, number]): void {
    const l = this.findLayer(id);
    if (!l || !l.rawPlanes || !l.meta || l.rawPlanes.length === 0) return;
    const f16 = composeBandMapping(l.rawPlanes, mapping);
    const next = this.h.renderer.deepSky.createCutout(l.meta.wcs, f16);
    l.cutout?.texture.destroy();
    l.cutout = next;
    l.meta = { ...l.meta, bandMapping: mapping };
    this.pushStackToGpu();
    this.ui.onDeepSkyStateChange();
  }

  splitLayerBands(id: string): ObservatoryLayerSnapshot[] {
    const l = this.findLayer(id);
    if (!l || !l.rawPlanes || !l.meta || l.rawPlanes.length <= 1) return [];
    const created: ObservatoryLayerSnapshot[] = [];
    const count = l.rawPlanes.length;
    const defaultTints: OverlayTintId[] = ["blue", "green", "red", "ir", "halpha", "oiii", "sii", "uv"];

    // Hide the combined source layer so split mono bands compose cleanly without doubling
    l.style.visible = false;

    for (let i = 0; i < count; i++) {
      if (this.stack.length >= MAX_DEEP_SKY_LAYERS) break;
      const bName = l.meta.bandNames?.[i] ?? `B${i}`;
      const f16 = composeBandMapping(l.rawPlanes, [i, i, i]);
      const cutout = this.h.renderer.deepSky.createCutout(l.meta.wcs, f16);
      const lower = bName.toLowerCase();
      let tint: OverlayTintId = defaultTints[i % defaultTints.length]!;
      if (lower === "g" || lower === "b") tint = "blue";
      else if (lower === "r" || lower === "v") tint = "green";
      else if (lower === "i") tint = count >= 4 ? "sii" : "red";
      else if (lower === "z" || lower === "y") tint = "red";

      const newId = `imp-${this.nextImportSeq++}`;
      const child: InternalLayer = {
        id: newId,
        kind: "import",
        name: `${l.name.replace(/\.[^.]+$/, "")} [${bName}]`,
        meta: { ...l.meta, channels: 1, bandNames: [bName], bandMapping: [0, 0, 0] },
        rawPlanes: [l.rawPlanes[i]!],
        cutout,
        style: defaultLayerStyle({
          visible: true,
          opacity: 0.9,
          blendMode: i === 0 ? "fade" : "add",
          stretchCurve: "asinh",
          stretchA: 10.0,
          tint,
          tintStrength: 1.0,
        }),
      };
      this.stack.push(child);
      created.push(this.getLayerSnapshots().find((x) => x.id === newId)!);
    }
    this.pushStackToGpu();
    this.ui.onDeepSkyStateChange();
    return created;
  }

  moveLayer(id: string, delta: -1 | 1): void {
    const idx = this.stack.findIndex((l) => l.id === id);
    if (idx < 0) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= this.stack.length) return;
    const [item] = this.stack.splice(idx, 1);
    this.stack.splice(nextIdx, 0, item!);
    this.pushStackToGpu();
    this.ui.onDeepSkyStateChange();
  }

  soloLayer(id: string | null): void {
    this.soloId = this.soloId === id ? null : id;
    this.pushStackToGpu();
    this.ui.onDeepSkyStateChange();
  }

  removeLayer(id: string): void {
    const idx = this.stack.findIndex((l) => l.id === id);
    if (idx < 0) return;
    const l = this.stack[idx]!;
    if (l.kind !== "import") return;
    l.cutout?.texture.destroy();
    this.stack.splice(idx, 1);
    if (this.soloId === id) this.soloId = null;
    this.pushStackToGpu();
    this.ui.onDeepSkyStateChange();
  }

  clearImportedLayers(): void {
    for (const l of this.stack) {
      if (l.kind === "import") l.cutout?.texture.destroy();
    }
    this.stack = this.stack.filter((l) => l.kind !== "import");
    if (this.soloId && !this.findLayer(this.soloId)) this.soloId = null;
    this.pushStackToGpu();
    this.ui.onDeepSkyStateChange();
  }

  applyStackPreset(preset: StackPresetId): void {
    const imports = this.stack.filter((l) => l.kind === "import");
    if (imports.length === 0) return;

    const palette: Record<Exclude<StackPresetId, "natural" | "reset">, OverlayTintId[]> = {
      // Hubble SHO: SII -> Red/Gold, H-alpha -> Green, OIII -> Blue/Cyan
      sho: ["oiii", "green", "sii", "halpha", "ir", "uv"],
      // HOO bicolor: H-alpha -> Crimson, OIII -> Cyan
      hoo: ["halpha", "oiii", "hbeta", "sii", "ir", "uv"],
      // Classic RGB broadband (B/g -> Blue, G/r -> Green, R/i/z -> Red)
      rgb: ["blue", "green", "red", "sii", "uv", "ir"],
    };

    imports.forEach((l, i) => {
      if (preset === "reset") {
        l.style = defaultLayerStyle({
          visible: true,
          opacity: 1.0,
          blendMode: i === 0 ? "fade" : "add",
          stretchCurve: l.meta?.isLinear ? "asinh" : "linear",
          stretchA: 10.0,
          tint: "none",
          colormap: "none",
        });
      } else if (preset === "natural") {
        l.style.tint = "none";
        l.style.colormap = "none";
        l.style.invert = false;
        l.style.blendMode = i === 0 ? "fade" : "screen";
      } else {
        const tints = palette[preset];
        l.style.colormap = "none";
        l.style.invert = false;
        l.style.tint = tints[i % tints.length]!;
        l.style.tintStrength = 1.0;
        l.style.blendMode = i === 0 ? "fade" : "add";
        l.style.visible = true;
      }
    });
    this.soloId = null;
    this.pushStackToGpu();
    this.ui.onDeepSkyStateChange();
  }

  /** Legacy slot import: preserves full backward compatibility with existing tests & __bh.telescope.importBytes(..., "base"|"overlay"). */
  importBytes(buf: ArrayBuffer, name: string, slot: "base" | "overlay" = "base"): ImportedAstroMeta {
    const tel = this.getTelemetry();
    const fallback = {
      raDeg: tel.raDeg ?? 83.8221,
      decDeg: tel.decDeg ?? -5.3911,
      fovDeg: tel.fovDeg || 2.0,
    };
    const parsed = parseAstroFile(buf, name, fallback);
    const { rgba, float16, rawPlanes: _raw, ...meta } = parsed;
    if (slot === "overlay") {
      this.importedOverlay = meta;
      this.h.renderer.setDeepSkyParams({ overlayEnabled: true });
      const ov = this.findLayer("survey-overlay");
      if (ov) {
        ov.style.visible = true;
        ov.style.stretchCurve = parsed.isLinear ? "asinh" : "linear";
        ov.style.stretchA = 10.0;
        ov.name = name;
      }
      this.overlayLoader.injectSynthetic(parsed.wcs, rgba);
      if (float16) this.h.renderer.deepSky.setCutout("overlay", parsed.wcs, float16);
    } else {
      this.importedBase = meta;
      this.h.renderer.setDeepSkyParams({ enabled: true });
      const base = this.findLayer("survey-base");
      if (base) {
        base.style.visible = true;
        base.style.stretchCurve = parsed.isLinear ? "asinh" : "linear";
        base.style.stretchA = 10.0;
        base.name = name;
      }
      this.loader.injectSynthetic(parsed.wcs, rgba);
      if (float16) this.h.renderer.deepSky.setCutout("primary", parsed.wcs, float16);
    }
    this.pushStackToGpu();
    this.ui.onDeepSkyStateChange();
    return meta;
  }

  async importFile(file: File, slot: "base" | "overlay" = "base"): Promise<ImportedAstroMeta> {
    const buf = await file.arrayBuffer();
    return this.importBytes(buf, file.name, slot);
  }

  async importUrl(url: string, slot: "base" | "overlay" = "base"): Promise<ImportedAstroMeta> {
    const { buf, cleanName } = await this.fetchRemoteAstroBytes(url);
    return this.importBytes(buf, cleanName, slot);
  }

  clearImport(slot: "base" | "overlay" = "base"): void {
    if (slot === "overlay") {
      this.importedOverlay = null;
      const ov = this.findLayer("survey-overlay");
      if (ov) {
        ov.style.stretchCurve = "linear";
        ov.name = getSurvey(this.overlayLoader.getState().surveyId).shortName;
      }
      this.overlayLoader.setSurvey(this.overlayLoader.getState().surveyId);
    } else {
      this.importedBase = null;
      const base = this.findLayer("survey-base");
      if (base) {
        base.style.stretchCurve = "linear";
        base.name = getSurvey(this.loader.getState().surveyId).shortName;
      }
      this.loader.setSurvey(this.loader.getState().surveyId);
    }
    this.pushStackToGpu();
    this.ui.onDeepSkyStateChange();
  }

  async importLegacyFits(slot: "base" | "overlay" | "new" = "new", layer: LegacySurveyLayer = "ls-dr10"): Promise<ImportedAstroMeta> {
    const tel = this.getTelemetry();
    if (tel.raDeg == null || tel.decDeg == null) {
      throw new Error("Telescope not aimed at sky coordinates");
    }
    const url = buildLegacySurveyFitsUrl(tel.raDeg, tel.decDeg, Math.max(0.05, Math.min(2.5, tel.fovDeg * 1.15)), layer, 512);
    if (slot === "new") {
      const snap = await this.importLayerUrl(url);
      return snap.meta!;
    }
    return this.importUrl(url, slot);
  }

  async queryCoverage(): Promise<SurveyId[]> {
    const tel = this.getTelemetry();
    if (tel.raDeg == null || tel.decDeg == null) return [];
    return queryCoverageAt(tel.raDeg, tel.decDeg, Math.max(0.1, Math.min(2, tel.fovDeg * 0.5)));
  }

  async identifyField(limit = 16): Promise<SimbadFieldObject[]> {
    const tel = this.getTelemetry();
    if (tel.raDeg == null || tel.decDeg == null) return [];
    return querySimbadField(tel.raDeg, tel.decDeg, Math.max(0.05, Math.min(2.5, tel.fovDeg * 0.55)), limit);
  }

  handleEscape(): boolean {
    if (!this.ui.isOpen) return false;
    if (this.ui.handleEscape()) return true;
    const vc = this.h.camera.viewController();
    if (vc.s.telescope) {
      this.h.toggleTelescope();
      return true;
    }
    return false;
  }

  async capture(annotated = true): Promise<void> {
    const vc = this.h.camera.viewController();
    const s = vc.s;
    const rgba = await this.h.renderer.exportRGBA(s);
    const cv = document.createElement("canvas");
    cv.width = rgba.width;
    cv.height = rgba.height;
    const ctx = cv.getContext("2d")!;
    const imgData = new ImageData(new Uint8ClampedArray(rgba.data), rgba.width, rgba.height);
    ctx.putImageData(imgData, 0, 0);

    if (annotated) {
      const cam = cameraFrame(s);
      const info = vc.targetInfo();
      const tanH = Math.tan((s.fov * D) / 2);
      const compass = this.celestialCompass(cam);
      let target: { name: string; ang: number; dist?: number; ndc: [number, number] | null } | null = null;
      if (vc.rig.star) {
        const look = lookOf(s, cam, vc.rig.star);
        const ndc = projectLook(cam, look, tanH, cv.width / Math.max(cv.height, 1));
        target = { name: vc.rig.starName || "Sidereal", ang: vc.rig.starAng, ndc: ndc ? [ndc[0], ndc[1]] : null };
      } else if (info) {
        const ndc = projectLook(cam, info.look, tanH, cv.width / Math.max(cv.height, 1));
        target = { name: info.name, ang: info.seen, dist: info.dist, ndc: ndc ? [ndc[0], ndc[1]] : null };
      }
      const ex = this.overlayOptions;
      drawTelescope(ctx, cv.width, cv.height, Math.max(1, cv.width / 1280), {
        fov: s.fov,
        mPerM: 1476.625 * s.massSolar,
        tracking: !!vc.rig.star || s.lookAt,
        spot: s.telescopeSpot && s.autoExposure,
        target,
        reticle: this.reticleStyle,
        showMeasures: this.showMeasures,
        vignette: this.vignette,
        nightVision: this.nightVision,
        northAngleRad: compass.north,
        eastAngleRad: compass.east,
        credit: ex.surveyLabel ? `${ex.surveyLabel}${ex.credit ? ` · ${ex.credit}` : ""}` : ex.credit,
        domHud: false,
      });
    }

    const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/png"));
    if (blob) {
      const tel = this.getTelemetry();
      const slug = (tel.targetName ?? "sky")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const suffix = annotated ? "annotated" : "clean";
      this.h.downloadBlob(blob, `telescope-${slug}-${suffix}.png`);
    }
  }

  /** Automation & TARS API (`__bh.telescope`). */
  api(): TelescopeApi {
    return {
      state: () => {
        const tel = this.getTelemetry();
        return {
          open: this.ui.isOpen,
          target: tel.targetName,
          tracking: tel.tracking,
          mountMode: tel.mountMode,
          siderealTracking: tel.siderealTracking,
          fovDeg: tel.fovDeg,
          raDeg: tel.raDeg,
          decDeg: tel.decDeg,
          altDeg: tel.altDeg,
          azDeg: tel.azDeg,
          northUp: tel.northUp,
          exposureEv: tel.exposureEv,
          autoExposure: tel.autoExposure,
          reticle: this.reticleStyle,
          measures: this.showMeasures,
          vignette: this.vignette,
          cleanView: this.ui.isCleanView,
          grids: {
            equatorial: tel.gridEquatorial,
            horizontal: tel.gridHorizontal,
            ecliptic: tel.skyEcliptic,
            constellations: tel.skyLines,
            starNames: tel.starNames,
            opacity: tel.skyChartOpacity,
          },
          nightVision: this.nightVision,
          drawer: this.ui.currentDrawer,
          deepSky: {
            ...this.loader.getState(),
            ...this.h.renderer.deepSky.params,
          },
          overlay: this.overlayLoader.getState(),
          imported: { base: this.importedBase, overlay: this.importedOverlay },
          layers: this.getLayerSnapshots(),
          soloLayerId: this.soloId,
        };
      },
      open: (drawer) => {
        const vc = this.h.camera.viewController();
        if (!vc.s.telescope) this.h.toggleTelescope();
        this.tick();
        if (drawer !== undefined) this.ui.setDrawer(drawer);
      },
      close: () => {
        const vc = this.h.camera.viewController();
        if (vc.s.telescope) this.h.toggleTelescope();
        this.tick();
      },
      drawer: (tab) => {
        const vc = this.h.camera.viewController();
        if (!vc.s.telescope && tab) this.h.toggleTelescope();
        this.tick();
        this.ui.setDrawer(tab);
      },
      aim: (query, at) => {
        const parsed = parseRaDec(query);
        if (parsed) {
          this.aimRaDec(parsed.raDeg, parsed.decDeg);
          return null;
        }
        const it = findObservable(query);
        if (!it) {
          const m = findMessier(query);
          if (m) {
            return this.h.observeAt({ kind: "dso", id: m.id, name: `${m.id} · ${m.name}`, v: m.v, angRad: m.angRad });
          }
          return `unknown target "${query}"`;
        }
        if (at === "best") {
          const p = this.h.getPlace();
          if (!p) return "not on the Earth's ground";
          const w = nextSeen(it.o, p.lat, p.lon, utcOf(this.h.getTime()), 60);
          return w ? this.h.observeAt(it.o, w.best) : `${it.name} is not seen from here for two months`;
        }
        return this.h.observeAt(it.o, at);
      },
      aimRaDec: (ra, dec, label, fov) => this.aimRaDec(ra, dec, label, fov),
      recenter: () => this.recenter(),
      setFov: (fov) => {
        this.h.camera.viewController().setFov(fov);
        this.h.touch();
      },
      setNorthUp: (on) => {
        const vc = this.h.camera.viewController();
        vc.rig.northUp = on;
        vc.rig.siderealMount = true;
        this.h.touch();
      },
      setMountMode: (mode) => this.setMountMode(mode),
      setExposureEv: (ev) => {
        const clamped = Math.max(-4, Math.min(4, ev));
        const vc = this.h.camera.viewController();
        vc.s.exposure = this.h.camera.s.exposure = clamped;
        this.h.onSettingsChanged(["exposure"]);
      },
      setAutoExposure: (on) => {
        const vc = this.h.camera.viewController();
        vc.s.autoExposure = this.h.camera.s.autoExposure = on;
        this.h.onSettingsChanged(["autoExposure"]);
      },
      setReticle: (style) => {
        this.reticleStyle = style;
        this.ui.syncReticle(style);
        this.h.touch();
      },
      setMeasures: (on) => {
        this.showMeasures = on;
        this.ui.syncMeasures(on);
        this.h.touch();
      },
      setVignette: (on) => {
        this.vignette = on;
        this.ui.syncVignette(on);
        this.h.touch();
      },
      setCleanView: (on) => {
        this.ui.setCleanView(on);
        this.h.touch();
      },
      setSkyOption: (k, on) => this.h.setSkyOption(k, on),
      setSkyOpacity: (opacity) => this.h.setSkyOpacity(opacity),
      setNightVision: (on) => {
        if (this.ui.isNightVision !== on) this.ui.toggleNightVision();
      },
      deepSky: (opts) => {
        if (opts.survey !== undefined) {
          this.importedBase = null;
          this.loader.setSurvey(opts.survey);
          const base = this.findLayer("survey-base");
          if (base) base.name = getSurvey(opts.survey).shortName;
        }
        const paramPatch: Partial<DeepSkyRenderParams> = {};
        if (opts.enabled !== undefined) paramPatch.enabled = opts.enabled;
        if (opts.opacity !== undefined) paramPatch.opacity = Math.max(0, Math.min(1, opts.opacity));
        if (opts.blendMode !== undefined) paramPatch.blendMode = opts.blendMode;
        if (opts.brightness !== undefined) paramPatch.brightness = opts.brightness;
        if (opts.contrast !== undefined) paramPatch.contrast = opts.contrast;
        if (opts.saturation !== undefined) paramPatch.saturation = opts.saturation;
        if (opts.splitX !== undefined) paramPatch.splitX = opts.splitX;
        if (opts.splitRight !== undefined) paramPatch.splitRight = opts.splitRight;
        if (Object.keys(paramPatch).length > 0) this.applyLegacyParams(paramPatch);
        if (opts.enabled !== undefined) this.setBaseLayerEnabled(opts.enabled);
        this.ui.onDeepSkyStateChange();
      },
      overlay: (opts) => {
        if (opts.survey !== undefined) {
          this.importedOverlay = null;
          this.overlayLoader.setSurvey(opts.survey);
          const ov = this.findLayer("survey-overlay");
          if (ov) ov.name = getSurvey(opts.survey).shortName;
        }
        const patch: Partial<DeepSkyRenderParams> = {};
        if (opts.enabled !== undefined) patch.overlayEnabled = opts.enabled;
        if (opts.opacity !== undefined) patch.overlayOpacity = Math.max(0, Math.min(1, opts.opacity));
        if (opts.blendMode !== undefined) patch.overlayBlendMode = opts.blendMode;
        if (opts.intensity !== undefined) patch.overlayIntensity = Math.max(0.1, Math.min(4, opts.intensity));
        if (opts.tint !== undefined) patch.overlayTint = opts.tint;
        if (Object.keys(patch).length > 0) this.applyLegacyParams(patch);
        if (opts.enabled !== undefined) this.setOverlayLayerEnabled(opts.enabled);
        this.ui.onDeepSkyStateChange();
      },
      layers: () => this.getLayerSnapshots(),
      importLayerBytes: (buf, name, style) => this.importLayerBytes(buf, name, style),
      importLayerUrl: (url, style) => this.importLayerUrl(url, style),
      updateLayer: (id, patch) => this.updateLayer(id, patch),
      setLayerBands: (id, mapping) => this.setLayerBands(id, mapping),
      splitLayerBands: (id) => this.splitLayerBands(id),
      moveLayer: (id, delta) => this.moveLayer(id, delta),
      soloLayer: (id) => this.soloLayer(id),
      removeLayer: (id) => this.removeLayer(id),
      clearImportedLayers: () => this.clearImportedLayers(),
      applyStackPreset: (preset) => this.applyStackPreset(preset),
      importUrl: (url, slot = "base") => this.importUrl(url, slot),
      importBytes: (buf, name, slot = "base") => this.importBytes(buf, name, slot),
      importLegacyFits: (slot = "base", layer = "ls-dr10") => this.importLegacyFits(slot, layer),
      clearImport: (slot = "base") => this.clearImport(slot),
      resolve: (query) => resolveObjectName(query),
      aimOnline: async (query, fovDeg) => {
        const res = await resolveObjectName(query);
        if (res) this.aimRaDec(res.raDeg, res.decDeg, res.name, fovDeg);
        return res;
      },
      coverage: () => this.queryCoverage(),
      identifyField: (limit = 16) => this.identifyField(limit),
      injectSynthetic: (opts) => {
        const size = opts.size ?? 512;
        const wcs = buildTanWcs(opts.raDeg, opts.decDeg, opts.fovDeg, size, size);
        const rgba = renderSyntheticWcsImage(
          wcs,
          opts.stars.map((st) => ({
            icrs: raDecToIcrs(st.raDeg, st.decDeg),
            color: st.color,
            radiusPx: st.radiusPx,
          })),
          { invertRa: opts.invertRa },
        );
        this.applyLegacyParams({ enabled: true });
        this.loader.injectSynthetic(wcs, rgba);
        this.pushStackToGpu();
        return wcs;
      },
      surveys: () => DEEP_SKY_SURVEYS,
      messier: () =>
        MESSIER.map((m) => ({
          id: m.id,
          name: m.name,
          nameFr: m.nameFr,
          raDeg: m.raDeg,
          decDeg: m.decDeg,
          mag: m.mag,
          sizeArcmin: m.sizeArcmin,
          type: m.type,
          con: m.con,
        })),
      capture: (annotated = true) => this.capture(annotated),
    };
  }
}

export { icrsOf, lin, raDecOf };
export type { LayerBlendMode, LayerColormapId, LayerStretchCurve };
