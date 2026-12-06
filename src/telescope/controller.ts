// Unified AAA Deep-Sky Telescope controller & automation API (__bh.telescope / TARS).
// Coordinates the active view's mount (body lock, sidereal tracking, free aim),
// the DeepSkyLoader + DeepSkyPass, the TelescopeEyepieceUI, and annotated/clean PNG capture.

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
  type DeepSkyBlendMode,
  type DeepSkyRenderParams,
  type OverlayBlendMode,
  type OverlayTintId,
} from "./deep-sky-pass";
import { parseAstroFile, type ImportedAstroImage } from "./astro-import";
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
    imported: { base: Omit<ImportedAstroImage, "rgba"> | null; overlay: Omit<ImportedAstroImage, "rgba"> | null };
  };
  open(drawer?: DrawerTab): void;
  close(): void;
  drawer(tab: DrawerTab): void;
  aim(query: string, at?: number | "best"): string | null;
  aimRaDec(raDeg: number, decDeg: number, label?: string, fovDeg?: number): void;
  recenter(): void;
  setFov(fovDeg: number): void;
  setNorthUp(on: boolean): void;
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
  /** Configures the simultaneous 2nd spectral overlay layer (multi-layer compositing). */
  overlay(opts: {
    enabled?: boolean;
    survey?: SurveyId;
    opacity?: number;
    blendMode?: OverlayBlendMode;
    intensity?: number;
    tint?: OverlayTintId;
  }): void;
  /** Imports a FITS or Astro-TIFF image from a URL into Layer 1 ("base") or Layer 2 ("overlay"). */
  importUrl(url: string, slot?: "base" | "overlay"): Promise<Omit<ImportedAstroImage, "rgba">>;
  /** Imports a FITS or Astro-TIFF ArrayBuffer into Layer 1 ("base") or Layer 2 ("overlay"). */
  importBytes(buf: ArrayBuffer, name: string, slot?: "base" | "overlay"): Omit<ImportedAstroImage, "rgba">;
  /** Imports a live 32-bit FITS cutout from DESI Legacy Survey Viewer at the current telescope aim. */
  importLegacyFits(slot?: "base" | "overlay", layer?: LegacySurveyLayer): Promise<Omit<ImportedAstroImage, "rgba">>;
  /** Clears an imported FITS/Astro-TIFF from the given layer. */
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
  private importedBase: Omit<ImportedAstroImage, "rgba"> | null = null;
  private importedOverlay: Omit<ImportedAstroImage, "rgba"> | null = null;

  constructor(private h: TelescopeControllerHost) {
    this.loader = new DeepSkyLoader({
      onCutout: (slot, wcs, src) => {
        this.h.renderer.deepSky.setCutout(slot, wcs, src);
        this.h.renderer.markDeepSkyDirty();
        this.h.touch();
      },
      onClear: (slot) => {
        if (slot === "all") {
          this.h.renderer.deepSky.clearSlot("primary");
          this.h.renderer.deepSky.clearSlot("fallback");
        } else {
          this.h.renderer.deepSky.clearSlot(slot);
        }
        this.h.renderer.markDeepSkyDirty();
        this.h.touch();
      },
      onStateChange: () => {
        this.ui?.onDeepSkyStateChange();
      },
      requestRender: () => {
        this.h.renderer.markDeepSkyDirty();
        this.h.touch();
      },
    });

    this.overlayLoader = new DeepSkyLoader({
      onCutout: (slot, wcs, src) => {
        if (slot === "primary") {
          this.h.renderer.deepSky.setCutout("overlay", wcs, src);
          this.h.renderer.markDeepSkyDirty();
          this.h.touch();
        }
      },
      onClear: () => {
        this.h.renderer.deepSky.clearSlot("overlay");
        this.h.renderer.markDeepSkyDirty();
        this.h.touch();
      },
      onStateChange: () => {
        this.ui?.onDeepSkyStateChange();
      },
      requestRender: () => {
        this.h.renderer.markDeepSkyDirty();
        this.h.touch();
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
      setOverlayEnabled: (on) => {
        this.h.renderer.setDeepSkyParams({ overlayEnabled: on });
        this.overlayLoader.setEnabled(on);
        this.h.touch();
      },
      setOverlaySurvey: (id) => {
        this.importedOverlay = null;
        this.overlayLoader.setSurvey(id);
        this.h.touch();
      },
      importFile: (file, slot) => this.importFile(file, slot),
      importUrl: (url, slot) => this.importUrl(url, slot),
      importLegacyFits: (slot, layer) => this.importLegacyFits(slot, layer),
      clearImport: (slot) => this.clearImport(slot),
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
      setTrackingFree: () => {
        const vc = this.h.camera.viewController();
        vc.rig.star = null;
        if (vc.s.lookAt) vc.setLookAt(false);
        this.h.touch();
      },
      setNorthUp: (on) => {
        const vc = this.h.camera.viewController();
        vc.rig.northUp = on;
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
        this.h.renderer.setDeepSkyParams({ enabled: on });
        this.loader.setEnabled(on);
        this.h.touch();
      },
      setSurvey: (id) => {
        this.importedBase = null;
        this.loader.setSurvey(id);
        this.h.touch();
      },
      setDeepSkyParams: (p) => {
        this.h.renderer.setDeepSkyParams(p);
        this.h.touch();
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
    return {
      reticle: this.reticleStyle,
      showMeasures: this.showMeasures,
      vignette: this.vignette,
      cleanView: this.ui.isCleanView,
      nightVision: this.nightVision,
      splitX: this.ui.splitPosition,
      surveyLabel: st.enabled ? s.name : undefined,
      credit: st.enabled ? s.credit : undefined,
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
    // Celestial North tangent at F in ICRS: N_icrs = [0, 0, 1] - F.z * F
    const nVec: Vec3 = [-F[2] * F[0], -F[2] * F[1], 1 - F[2] * F[2]];
    const nLen = Math.hypot(nVec[0], nVec[1], nVec[2]);
    if (nLen < 1e-5) return { north: null, east: null };
    const N: Vec3 = [nVec[0] / nLen, nVec[1] / nLen, nVec[2] / nLen];
    // Celestial East tangent at F in ICRS: E_icrs = N x F
    const E: Vec3 = [N[1] * F[2] - N[2] * F[1], N[2] * F[0] - N[0] * F[2], N[0] * F[1] - N[1] * F[0]];

    // Project N and E onto screen (NDC x right, NDC y up -> canvas y down!)
    const rLen = Math.hypot(R[0], R[1], R[2]) || 1;
    const uLen = Math.hypot(U[0], U[1], U[2]) || 1;
    const Ru: Vec3 = [R[0] / rLen, R[1] / rLen, R[2] / rLen];
    const Uu: Vec3 = [U[0] / uLen, U[1] / uLen, U[2] / uLen];

    const nx = dot(N, Ru);
    const ny = -dot(N, Uu); // canvas Y is down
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
      targetName = vc.rig.starName || "Sidereal";
    } else if (s.lookAt) {
      tracking = "body";
      targetName = BODY_NAMES[s.target] ?? String(s.target);
    }

    const canRecenter = tracking === "free" && (!!vc.rig.lastSkyTarget || !!s.target);

    return {
      targetName,
      tracking,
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
      // Even off-Earth (in space / free camera), still orient telescope to the sidereal direction!
      const vc = this.h.camera.viewController();
      vc.rig.star = [...v] as Vec3;
      vc.rig.starName = name;
      vc.rig.starKey = obs.id;
      vc.rig.starAng = 0;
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
    if (vc.rig.lastSkyTarget) {
      const lt = vc.rig.lastSkyTarget;
      vc.rig.star = [...lt.v] as Vec3;
      vc.rig.starName = lt.name;
      vc.rig.starKey = lt.key;
      vc.rig.starAng = lt.ang;
      vc.rig.lookKey = "";
      if (vc.s.lookAt) vc.setLookAt(false);
    } else if (vc.s.target) {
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
        // Closing telescope: turn off deep sky so every entry starts clean on the game sky
        this.h.renderer.setDeepSkyParams({ enabled: false, overlayEnabled: false, splitX: -1 });
        this.loader.resetSession();
        this.overlayLoader.resetSession();
        this.lastSyncKey = "";
        this.lastOverlaySyncKey = "";
      }
    }

    if (!isOpen) return;

    this.ui.updateTelemetry(false);

    // Sync deep-sky cutout loaders (Layer 1 Base + Layer 2 Overlay) when camera pose or FOV changed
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

  importBytes(buf: ArrayBuffer, name: string, slot: "base" | "overlay" = "base"): Omit<ImportedAstroImage, "rgba"> {
    const tel = this.getTelemetry();
    const fallback = {
      raDeg: tel.raDeg ?? 83.8221,
      decDeg: tel.decDeg ?? -5.3911,
      fovDeg: tel.fovDeg || 2.0,
    };
    const parsed = parseAstroFile(buf, name, fallback);
    const { rgba, ...meta } = parsed;
    if (slot === "overlay") {
      this.importedOverlay = meta;
      this.h.renderer.setDeepSkyParams({ overlayEnabled: true });
      this.overlayLoader.injectSynthetic(parsed.wcs, rgba);
    } else {
      this.importedBase = meta;
      this.h.renderer.setDeepSkyParams({ enabled: true });
      this.loader.injectSynthetic(parsed.wcs, rgba);
    }
    this.ui.onDeepSkyStateChange();
    this.h.touch();
    return meta;
  }

  async importFile(file: File, slot: "base" | "overlay" = "base"): Promise<Omit<ImportedAstroImage, "rgba">> {
    const buf = await file.arrayBuffer();
    return this.importBytes(buf, file.name, slot);
  }

  async importUrl(url: string, slot: "base" | "overlay" = "base"): Promise<Omit<ImportedAstroImage, "rgba">> {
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
    return this.importBytes(buf, cleanName, slot);
  }

  clearImport(slot: "base" | "overlay" = "base"): void {
    if (slot === "overlay") {
      this.importedOverlay = null;
      this.overlayLoader.setSurvey(this.overlayLoader.getState().surveyId);
    } else {
      this.importedBase = null;
      this.loader.setSurvey(this.loader.getState().surveyId);
    }
    this.ui.onDeepSkyStateChange();
    this.h.touch();
  }

  async importLegacyFits(
    slot: "base" | "overlay" = "base",
    layer: LegacySurveyLayer = "ls-dr10",
  ): Promise<Omit<ImportedAstroImage, "rgba">> {
    const tel = this.getTelemetry();
    if (tel.raDeg == null || tel.decDeg == null) {
      throw new Error("Telescope not aimed at sky coordinates");
    }
    const url = buildLegacySurveyFitsUrl(tel.raDeg, tel.decDeg, Math.max(0.05, Math.min(2.5, tel.fovDeg * 1.15)), layer, 512);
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
      const st = this.loader.getState();
      const survey = getSurvey(st.surveyId);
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
        credit: st.enabled ? `${survey.name} · ${survey.credit}` : undefined,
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
        this.h.camera.viewController().rig.northUp = on;
        this.h.touch();
      },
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
        if (opts.survey !== undefined) this.loader.setSurvey(opts.survey);
        const paramPatch: Partial<DeepSkyRenderParams> = {};
        if (opts.enabled !== undefined) paramPatch.enabled = opts.enabled;
        if (opts.opacity !== undefined) paramPatch.opacity = Math.max(0, Math.min(1, opts.opacity));
        if (opts.blendMode !== undefined) paramPatch.blendMode = opts.blendMode;
        if (opts.brightness !== undefined) paramPatch.brightness = opts.brightness;
        if (opts.contrast !== undefined) paramPatch.contrast = opts.contrast;
        if (opts.saturation !== undefined) paramPatch.saturation = opts.saturation;
        if (opts.splitX !== undefined) paramPatch.splitX = opts.splitX;
        if (opts.splitRight !== undefined) paramPatch.splitRight = opts.splitRight;
        if (Object.keys(paramPatch).length > 0) this.h.renderer.setDeepSkyParams(paramPatch);
        if (opts.enabled !== undefined) this.loader.setEnabled(opts.enabled);
        this.ui.onDeepSkyStateChange();
        this.h.touch();
      },
      overlay: (opts) => {
        if (opts.survey !== undefined) {
          this.importedOverlay = null;
          this.overlayLoader.setSurvey(opts.survey);
        }
        const patch: Partial<DeepSkyRenderParams> = {};
        if (opts.enabled !== undefined) patch.overlayEnabled = opts.enabled;
        if (opts.opacity !== undefined) patch.overlayOpacity = Math.max(0, Math.min(1, opts.opacity));
        if (opts.blendMode !== undefined) patch.overlayBlendMode = opts.blendMode;
        if (opts.intensity !== undefined) patch.overlayIntensity = Math.max(0.1, Math.min(4, opts.intensity));
        if (opts.tint !== undefined) patch.overlayTint = opts.tint;
        if (Object.keys(patch).length > 0) this.h.renderer.setDeepSkyParams(patch);
        if (opts.enabled !== undefined) this.overlayLoader.setEnabled(opts.enabled);
        this.ui.onDeepSkyStateChange();
        this.h.touch();
      },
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
        this.h.renderer.setDeepSkyParams({ enabled: true });
        this.loader.injectSynthetic(wcs, rgba);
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
