// Persistent non-modal AAA Telescope Eyepiece UI.
// Top observation bar, bottom floating dock, single lateral drawer (Targets / Deep Sky / Instrument),
// interactive A/B split curtain handle, Blink toggle, Night Vision red mode, Favorites, and Capture.

import "./telescope-ui.css";
import { t } from "../i18n";
import { nextSeen, seenAt, skyLight, spotOf, type Observable } from "../system/observing";
import { observeCatalog, windowText, type ObserveItem } from "../ui/observe";
import { fmtAngle, focalLength, type ReticleStyle } from "../ui/telescope";
import { onEscape } from "../ui/keys";
import { findMessier, fmtDecDms, fmtRaHms, MESSIER_BY_ID, parseRaDec, raDecToHome, type MessierObject } from "./messier";
import { DEEP_SKY_SURVEYS, getSurvey, type SurveyGroup, type SurveyId } from "./surveys";
import {
  LAYER_COLORMAPS,
  OVERLAY_TINTS,
  type DeepSkyBlendMode,
  type DeepSkyLayerStyle,
  type DeepSkyRenderParams,
  type LayerBlendMode,
  type LayerColormapId,
  type LayerStretchCurve,
  type OverlayBlendMode,
  type OverlayTintId,
} from "./deep-sky-pass";
import type { DeepSkyLoaderState } from "./deep-sky-loader";
import type { ImportedAstroMeta } from "./astro-import";
import type { LegacySurveyLayer, ResolvedAstroObject, SimbadFieldObject } from "./astro-services";
import type { MountMode, ObservatoryLayerSnapshot, StackPresetId } from "./controller";

export type DrawerTab = "targets" | "deepsky" | "instrument" | null;
export type SkyOptionKey = "skyLines" | "starNames" | "gridEquatorial" | "gridHorizontal" | "skyEcliptic";

export interface TelescopeTelemetry {
  targetName: string | null;
  tracking: "body" | "sidereal" | "free";
  mountMode: MountMode;
  siderealTracking: boolean;
  canRecenter: boolean;
  fovDeg: number;
  raDeg: number | null;
  decDeg: number | null;
  altDeg: number | null;
  azDeg: number | null;
  utcMs: number;
  onGround: boolean;
  northUp: boolean;
  spotOn: boolean;
  autoExposure: boolean;
  exposureEv: number;
  skyLines: boolean;
  starNames: boolean;
  gridEquatorial: boolean;
  gridHorizontal: boolean;
  skyEcliptic: boolean;
  skyChartOpacity: number;
}

export interface TelescopeFavorite {
  id: string;
  label: string;
  key?: string;
  raDeg: number;
  decDeg: number;
  fovDeg: number;
  surveyId: SurveyId;
  deepSkyOn: boolean;
  opacity: number;
}

export interface TelescopeUiHost {
  getTelemetry(): TelescopeTelemetry;
  getPlace(): { lat: number; lon: number } | null;
  getDeepSkyState(): DeepSkyLoaderState;
  getOverlayState(): DeepSkyLoaderState;
  getDeepSkyParams(): DeepSkyRenderParams;
  getImported(): { base: ImportedAstroMeta | null; overlay: ImportedAstroMeta | null };
  getLayers(): ObservatoryLayerSnapshot[];
  getSoloLayerId(): string | null;
  setOverlayEnabled(on: boolean): void;
  setOverlaySurvey(id: SurveyId): void;
  importFile(file: File, slot: "base" | "overlay" | "new"): Promise<ImportedAstroMeta>;
  importFiles(files: FileList | File[]): Promise<ObservatoryLayerSnapshot[]>;
  importUrl(url: string, slot: "base" | "overlay" | "new"): Promise<ImportedAstroMeta>;
  importLegacyFits(slot: "base" | "overlay" | "new", layer?: LegacySurveyLayer): Promise<ImportedAstroMeta>;
  clearImport(slot: "base" | "overlay"): void;
  updateLayer(id: string, patch: Partial<DeepSkyLayerStyle>): void;
  setLayerBands(id: string, mapping: [number, number, number]): void;
  splitLayerBands(id: string): ObservatoryLayerSnapshot[];
  moveLayer(id: string, delta: -1 | 1): void;
  soloLayer(id: string | null): void;
  removeLayer(id: string): void;
  clearImportedLayers(): void;
  applyStackPreset(preset: StackPresetId): void;
  resolveOnline(query: string): Promise<ResolvedAstroObject | null>;
  queryCoverage(): Promise<SurveyId[]>;
  identifyField(limit?: number): Promise<SimbadFieldObject[]>;
  aimObservable(o: Observable, at?: number): string | null;
  aimRaDec(raDeg: number, decDeg: number, label?: string, fovDeg?: number): void;
  recenter(): void;
  setFov(fovDeg: number): void;
  setTrackingFree(): void;
  setMountMode(mode: MountMode): void;
  setNorthUp(on: boolean): void;
  setSpot(on: boolean): void;
  setAutoExposure(on: boolean): void;
  setExposureEv(ev: number): void;
  setSkyOption(key: SkyOptionKey, on: boolean): void;
  setSkyOpacity(opacity: number): void;
  setDeepSkyEnabled(on: boolean): void;
  setSurvey(id: SurveyId): void;
  setDeepSkyParams(p: Partial<DeepSkyRenderParams>): void;
  setReticle(style: ReticleStyle): void;
  setMeasures(on: boolean): void;
  setVignette(on: boolean): void;
  onCleanViewChange(clean: boolean): void;
  setNightVision(on: boolean): void;
  capture(annotated: boolean): Promise<void>;
  exit(): void;
}

const FAV_KEY = "kerr.telescope.favorites.v1";
const PANEL_RECT_KEY = "kerr.telescope.panel.v1";

interface PanelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function loadPanelRect(): PanelRect | null {
  try {
    const raw = localStorage.getItem(PANEL_RECT_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (typeof p?.left === "number" && typeof p?.top === "number" && typeof p?.width === "number" && typeof p?.height === "number") {
      return p;
    }
    return null;
  } catch {
    return null;
  }
}

function savePanelRect(r: PanelRect | null): void {
  try {
    if (!r) localStorage.removeItem(PANEL_RECT_KEY);
    else localStorage.setItem(PANEL_RECT_KEY, JSON.stringify(r));
  } catch {
    // ignore
  }
}

const SVG_PATHS: Record<string, string> = {
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/>',
  sliders:
    '<line x1="4" y1="6" x2="20" y2="6"/><circle cx="9" cy="6" r="2"/><line x1="4" y1="12" x2="20" y2="12"/><circle cx="15" cy="12" r="2"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="11" cy="18" r="2"/>',
  blink: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  split: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="12" y1="4" x2="12" y2="20"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  dock: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="15" y1="4" x2="15" y2="20"/>',
};

function svgIcon(name: keyof typeof SVG_PATHS, cls = "tele-svg"): string {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG_PATHS[name] ?? ""}</svg>`;
}

function loadFavorites(): TelescopeFavorite[] {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveFavorites(list: TelescopeFavorite[]): void {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(list.slice(0, 40)));
  } catch {
    // ignore quota errors
  }
}

function isFr(): boolean {
  return (document.documentElement.lang || "fr").toLowerCase().startsWith("fr");
}

const FOV_PRESETS = [20, 5, 2, 1, 0.5, 0.1, 0.02];

const FEATURED_TARGETS: { key: string; label: string; labelFr: string }[] = [
  { key: "messier:M42", label: "M42 Orion", labelFr: "M42 Orion" },
  { key: "messier:M31", label: "M31 Andromeda", labelFr: "M31 Andromède" },
  { key: "messier:M45", label: "M45 Pleiades", labelFr: "M45 Pléiades" },
  { key: "messier:M51", label: "M51 Whirlpool", labelFr: "M51 Tourbillon" },
  { key: "messier:M1", label: "M1 Crab", labelFr: "M1 Crabe" },
  { key: "messier:M57", label: "M57 Ring", labelFr: "M57 Anneau" },
  { key: "messier:M13", label: "M13 Hercules", labelFr: "M13 Hercule" },
  { key: "messier:M104", label: "M104 Sombrero", labelFr: "M104 Sombrero" },
  { key: "messier:M8", label: "M8 Lagoon", labelFr: "M8 Lagune" },
  { key: "messier:M16", label: "M16 Eagle", labelFr: "M16 Aigle" },
  { key: "jupiter", label: "Jupiter", labelFr: "Jupiter" },
  { key: "saturn", label: "Saturn", labelFr: "Saturne" },
  { key: "moon", label: "Moon", labelFr: "Lune" },
];

const RETICLE_CYCLE: ReticleStyle[] = ["cross", "telrad", "minimal", "off"];

/** Renders a compact 24-hour altitude & sky-darkness SVG chart for a target from a ground site. */
function buildAltitudeSvg(o: Observable, lat: number, lon: number, nowMs: number): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const W = 310;
  const H = 58;
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "tele-alt-chart");

  const N = 48;
  const spanMs = 24 * 3600e3;
  const yOf = (alt: number) => H - 6 - ((Math.max(-30, Math.min(90, alt)) + 30) / 120) * (H - 12);
  const horizonY = yOf(0);

  // Shaded night / twilight background bands
  for (let i = 0; i < N; i++) {
    const t = nowMs + ((i + 0.5) / N) * spanMs;
    const sky = skyLight(lat, lon, t);
    const fill =
      sky === "night" ? "rgba(30, 58, 138, 0.22)" : sky === "twilight" ? "rgba(245, 158, 11, 0.14)" : "rgba(255, 255, 255, 0.04)";
    const rect = document.createElementNS(ns, "rect");
    rect.setAttribute("x", String((i / N) * W));
    rect.setAttribute("y", "0");
    rect.setAttribute("width", String(W / N + 0.5));
    rect.setAttribute("height", String(H));
    rect.setAttribute("fill", fill);
    svg.append(rect);
  }

  // Horizon dashed line (0°)
  const hLine = document.createElementNS(ns, "line");
  hLine.setAttribute("x1", "0");
  hLine.setAttribute("x2", String(W));
  hLine.setAttribute("y1", horizonY.toFixed(1));
  hLine.setAttribute("y2", horizonY.toFixed(1));
  hLine.setAttribute("stroke", "rgba(255,255,255,0.22)");
  hLine.setAttribute("stroke-dasharray", "3 3");
  hLine.setAttribute("stroke-width", "1");
  svg.append(hLine);

  // Sample altitude curve
  const pts: string[] = [];
  let bestX = 0;
  let bestY = H;
  let bestAlt = -90;
  let nowY = horizonY;

  for (let i = 0; i <= N; i++) {
    const t = nowMs + (i / N) * spanMs;
    const sp = spotOf(o, lat, lon, t);
    const alt = sp ? sp.alt : -30;
    const x = (i / N) * W;
    const y = yOf(alt);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    if (i === 0) nowY = y;
    if (alt > bestAlt) {
      bestAlt = alt;
      bestX = x;
      bestY = y;
    }
  }

  const poly = document.createElementNS(ns, "polyline");
  poly.setAttribute("fill", "none");
  poly.setAttribute("stroke", "var(--t-accent)");
  poly.setAttribute("stroke-width", "1.6");
  poly.setAttribute("points", pts.join(" "));
  svg.append(poly);

  // Peak marker
  if (bestAlt > 0) {
    const pk = document.createElementNS(ns, "circle");
    pk.setAttribute("cx", bestX.toFixed(1));
    pk.setAttribute("cy", bestY.toFixed(1));
    pk.setAttribute("r", "3");
    pk.setAttribute("fill", "var(--t-warm)");
    svg.append(pk);
  }

  // Current time marker (x = 0)
  const cur = document.createElementNS(ns, "circle");
  cur.setAttribute("cx", "3");
  cur.setAttribute("cy", nowY.toFixed(1));
  cur.setAttribute("r", "3.2");
  cur.setAttribute("fill", "var(--t-ok)");
  svg.append(cur);

  // Labels: "0°" and "+24h"
  const lbl0 = document.createElementNS(ns, "text");
  lbl0.setAttribute("x", "4");
  lbl0.setAttribute("y", String(horizonY - 2));
  lbl0.setAttribute("fill", "rgba(200,220,245,0.55)");
  lbl0.setAttribute("font-size", "8.5");
  lbl0.textContent = "0°";
  svg.append(lbl0);

  const lbl24 = document.createElementNS(ns, "text");
  lbl24.setAttribute("x", String(W - 24));
  lbl24.setAttribute("y", "11");
  lbl24.setAttribute("fill", "rgba(200,220,245,0.55)");
  lbl24.setAttribute("font-size", "8.5");
  lbl24.textContent = "+24h";
  svg.append(lbl24);

  return svg;
}

export class TelescopeEyepieceUI {
  readonly root: HTMLDivElement;
  private topBar: HTMLDivElement;
  private strip: HTMLDivElement;
  private stripRange: HTMLInputElement;
  private stripBtns = new Map<string, HTMLButtonElement>();
  private dock: HTMLDivElement;
  private drawer: HTMLDivElement;
  private drawerHead: HTMLDivElement;
  private drawerTitle: HTMLSpanElement;
  private drawerTabs = new Map<Exclude<DrawerTab, null>, HTMLButtonElement>();
  private drawerBody: HTMLDivElement;
  private panelRect: PanelRect | null = loadPanelRect();
  private recallBtn: HTMLButtonElement;
  private splitHandle: HTMLDivElement;
  private onKeyDown: (e: KeyboardEvent) => void;

  // Dynamic top-bar spans (updated at bounded cadence without rebuilding DOM)
  private dotEl: HTMLSpanElement;
  private nameEl: HTMLSpanElement;
  private mountBtn: HTMLButtonElement;
  private coordsEl: HTMLSpanElement;
  private fovEl: HTMLSpanElement;
  private utcEl: HTMLSpanElement;
  private recenterBtn: HTMLButtonElement;
  private nightBtn: HTMLButtonElement;
  private cleanBtn: HTMLButtonElement;

  // Dock buttons
  private dockTargets: HTMLButtonElement;
  private dockDeepSky: HTMLButtonElement;
  private dockDeepSkyPill: HTMLSpanElement;
  private dockInstrument: HTMLButtonElement;
  private dockBlink: HTMLButtonElement;
  private dockSplit: HTMLButtonElement;

  // Local UI state
  private open = false;
  private unEscape: (() => void) | null = null;
  /** the drawer's own entry on the Escape stack: Escape closes the drawer first, the telescope at the next (V5c) */
  private unEscapeDrawer: (() => void) | null = null;
  private cleanView = false;
  private nightVision = false;
  private reticle: ReticleStyle = "cross";
  private showMeasures = true;
  private vignette = true;
  private activeTab: DrawerTab = null;
  private blinkHidden = false;
  private blinkSavedOpacity = 0.85;
  private splitActive = false;
  private splitX = 0.5;
  private lastTelemetryAt = 0;

  // Targets drawer state
  private searchQuery = "";
  private category: "all" | "dso" | "planets" | "stars" | "favorites" = "all";
  private visibleOnly = false;
  private selectedKey: string | null = null;
  private favorites: TelescopeFavorite[] = loadFavorites();
  private importSlot: "new" | "base" | "overlay" = "new";
  private expandedLayerId: string | null = null;
  private importUrlDraft = "";
  private importError: string | null = null;
  private importing = false;
  private surveyGroup: "all" | SurveyGroup = "all";
  private coverageIds: SurveyId[] | null = null;
  private coverageLoading = false;
  private coverageKey = "";
  private sesameBusy = false;
  private sesameResult: ResolvedAstroObject | null = null;
  private sesameError: string | null = null;
  private simbadBusy = false;
  private simbadObjects: SimbadFieldObject[] | null = null;
  private simbadError: string | null = null;

  constructor(private host: TelescopeUiHost) {
    this.root = document.createElement("div");
    this.root.className = "tele-root";
    this.root.hidden = true;
    this.root.dataset.testid = "telescope-eyepiece";

    // --- Top Observation Bar ---
    this.topBar = document.createElement("div");
    this.topBar.className = "tele-topbar";

    const badge = document.createElement("div");
    badge.className = "tele-target-badge";
    this.dotEl = document.createElement("span");
    this.dotEl.className = "tele-dot";
    this.nameEl = document.createElement("span");
    this.mountBtn = this.makeTopBtn("EQ", "tele-mount-toggle", () => {
      const cur = this.host.getTelemetry().mountMode;
      const next: MountMode = cur === "equatorial" ? "altaz" : cur === "altaz" ? "ground" : "equatorial";
      this.host.setMountMode(next);
      this.updateTelemetry(true);
      if (this.activeTab === "instrument") this.renderDrawer();
    });
    this.mountBtn.classList.add("tele-mount-pill");
    badge.append(this.dotEl, this.nameEl, this.mountBtn);

    this.coordsEl = document.createElement("span");
    this.coordsEl.className = "tele-mono tele-hide-sm";
    this.fovEl = document.createElement("span");
    this.fovEl.className = "tele-mono";
    this.utcEl = document.createElement("span");
    this.utcEl.className = "tele-mono tele-hide-sm";

    const topActs = document.createElement("div");
    topActs.className = "tele-top-actions";

    this.recenterBtn = this.makeTopBtn(isFr() ? "Recentrer" : "Recenter", "tele-recenter", () => this.host.recenter());
    this.nightBtn = this.makeTopBtn("NV", "tele-night-toggle", () => this.toggleNightVision());
    this.nightBtn.title = isFr() ? "Vision nocturne rouge" : "Red Night Vision";
    this.cleanBtn = this.makeTopBtn(isFr() ? "Épuré" : "Clean", "tele-clean-toggle", () => this.setCleanView(true));
    this.cleanBtn.title = isFr()
      ? "Vue épurée : masque l'interface, le réticule et les mesures [U]"
      : "Clean view: hide UI, reticle and measurements [U]";
    const exitBtn = this.makeTopBtn(isFr() ? "Quitter" : "Exit", "tele-exit", () => this.host.exit());
    exitBtn.classList.add("exit");

    const zoomGroup = document.createElement("div");
    zoomGroup.className = "tele-zoom-group";
    const zoomOut = document.createElement("button");
    zoomOut.type = "button";
    zoomOut.className = "tele-zoom-btn";
    zoomOut.textContent = "−";
    zoomOut.title = isFr() ? "Dézoomer (champ plus large)" : "Zoom out";
    zoomOut.onclick = () => this.host.setFov(Math.min(20, this.host.getTelemetry().fovDeg * 1.6));
    const zoomIn = document.createElement("button");
    zoomIn.type = "button";
    zoomIn.className = "tele-zoom-btn";
    zoomIn.textContent = "+";
    zoomIn.title = isFr() ? "Zoomer (champ plus serré)" : "Zoom in";
    zoomIn.onclick = () => this.host.setFov(Math.max(0.02, this.host.getTelemetry().fovDeg / 1.6));
    zoomGroup.append(zoomOut, this.fovEl, zoomIn);

    topActs.append(this.recenterBtn, this.nightBtn, this.cleanBtn, exitBtn);
    this.topBar.append(
      badge,
      this.makeSep(),
      this.coordsEl,
      this.makeSep("tele-hide-sm"),
      zoomGroup,
      this.makeSep("tele-hide-sm"),
      this.utcEl,
      this.makeSep(),
      topActs,
    );

    // --- Quick Multi-Wavelength Survey Strip ---
    this.strip = document.createElement("div");
    this.strip.className = "tele-strip";
    this.strip.dataset.testid = "tele-survey-strip";

    const offBtn = document.createElement("button");
    offBtn.type = "button";
    offBtn.className = "tele-strip-btn";
    offBtn.textContent = isFr() ? "Jeu" : "Game";
    offBtn.title = isFr() ? "Ciel du jeu seul [0]" : "Game sky only [0]";
    offBtn.onclick = () => {
      this.blinkHidden = false;
      this.host.setDeepSkyEnabled(false);
      this.syncDock();
    };
    this.stripBtns.set("off", offBtn);
    this.strip.append(offBtn);

    const stripIds: SurveyId[] = ["dss2", "desi", "2mass", "allwise", "halpha", "galex", "rosat", "fermi"];
    stripIds.forEach((id, idx) => {
      const s = getSurvey(id);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tele-strip-btn";
      b.dataset.testid = `tele-quick-${s.id}`;
      b.title = `${isFr() ? s.nameFr : s.name} — ${isFr() ? s.bandLabelFr : s.bandLabel}${idx < 6 ? ` [${idx + 1}]` : ""}`;
      b.innerHTML = `<span class="tele-band-swatch" style="background:${s.color}"></span>${s.shortName}`;
      b.onclick = () => {
        this.blinkHidden = false;
        this.host.setSurvey(s.id);
        this.host.setDeepSkyEnabled(true);
        this.syncDock();
        if (this.activeTab === "deepsky") this.renderDrawer();
      };
      this.stripBtns.set(s.id, b);
      this.strip.append(b);
    });

    this.stripRange = document.createElement("input");
    this.stripRange.type = "range";
    this.stripRange.className = "tele-strip-range";
    this.stripRange.min = "0";
    this.stripRange.max = "100";
    this.stripRange.value = "85";
    this.stripRange.title = isFr() ? "Opacité du relevé" : "Survey opacity";
    this.stripRange.oninput = () => {
      this.blinkHidden = false;
      this.host.setDeepSkyParams({ opacity: Number(this.stripRange.value) / 100 });
      this.syncDock();
    };
    this.strip.append(this.makeSep(), this.stripRange);

    // --- Bottom Floating Dock ---
    this.dock = document.createElement("div");
    this.dock.className = "tele-dock";

    this.dockTargets = this.makeDockBtn(isFr() ? "Cibles" : "Targets", "tele-tab-targets", () => this.toggleDrawer("targets"), "target");
    this.dockDeepSky = this.makeDockBtn(
      isFr() ? "Ciel profond" : "Deep Sky",
      "tele-tab-deepsky",
      () => this.toggleDrawer("deepsky"),
      "layers",
    );
    this.dockDeepSkyPill = document.createElement("span");
    this.dockDeepSkyPill.className = "tele-pill";
    this.dockDeepSkyPill.textContent = "OFF";
    this.dockDeepSky.append(this.dockDeepSkyPill);

    this.dockInstrument = this.makeDockBtn(
      isFr() ? "Instrument" : "Instrument",
      "tele-tab-instrument",
      () => this.toggleDrawer("instrument"),
      "sliders",
    );
    this.dockBlink = this.makeDockBtn("Blink", "tele-blink", () => this.toggleBlink(), "blink");
    this.dockBlink.title = isFr() ? "Basculer instantanément Jeu ↔ Relevé [B]" : "Instant blink Game ↔ Survey [B]";

    this.dockSplit = this.makeDockBtn(isFr() ? "Rideau A/B" : "Split A/B", "tele-split", () => this.toggleSplit(), "split");
    const capBtn = this.makeDockBtn(
      isFr() ? "Photo" : "Capture",
      "tele-capture",
      () => {
        void this.host.capture(true);
      },
      "camera",
    );

    this.dock.append(this.dockTargets, this.dockDeepSky, this.dockInstrument, this.makeSep(), this.dockBlink, this.dockSplit, capBtn);

    // --- Draggable & Resizable Floating Observatory Console ---
    this.drawer = document.createElement("div");
    this.drawer.className = "tele-drawer";
    this.drawer.dataset.testid = "tele-console";
    this.drawer.hidden = true;

    this.drawerHead = document.createElement("div");
    this.drawerHead.className = "tele-drawer-head";
    this.drawerHead.dataset.testid = "tele-console-head";
    this.drawerHead.title = isFr()
      ? "Glisser pour déplacer · Double-clic pour ancrer à droite"
      : "Drag to move · Double-click to dock right";

    const grip = document.createElement("div");
    grip.className = "tele-drag-grip";
    grip.innerHTML = "<span></span><span></span><span></span><span></span><span></span><span></span>";

    const tabsWrap = document.createElement("div");
    tabsWrap.className = "tele-drawer-tabs";
    const tabDefs: [Exclude<DrawerTab, null>, string, keyof typeof SVG_PATHS][] = [
      ["targets", isFr() ? "Cibles" : "Targets", "target"],
      ["deepsky", isFr() ? "Spectre" : "Spectrum", "layers"],
      ["instrument", isFr() ? "Optique" : "Optics", "sliders"],
    ];
    for (const [id, lbl, ico] of tabDefs) {
      const tb = document.createElement("button");
      tb.type = "button";
      tb.className = "tele-drawer-tab";
      tb.innerHTML = `${svgIcon(ico)}<span>${lbl}</span>`;
      tb.onclick = (e) => {
        e.stopPropagation();
        this.setDrawer(id);
      };
      this.drawerTabs.set(id, tb);
      tabsWrap.append(tb);
    }

    const headActs = document.createElement("div");
    headActs.className = "tele-drawer-actions";
    const resetPosBtn = this.makeTopBtn("", "tele-console-reset", () => this.resetPanelRect());
    resetPosBtn.innerHTML = svgIcon("dock");
    resetPosBtn.title = isFr() ? "Réinitialiser la position et la taille" : "Reset position & size";
    const closeDrawerBtn = this.makeTopBtn("✕", "tele-drawer-close", () => this.setDrawer(null));
    headActs.append(resetPosBtn, closeDrawerBtn);

    this.drawerTitle = document.createElement("span");
    this.drawerTitle.className = "tele-drawer-title";
    this.drawerHead.append(grip, tabsWrap, headActs, this.drawerTitle);

    this.drawerBody = document.createElement("div");
    this.drawerBody.className = "tele-drawer-body";
    this.drawer.append(this.drawerHead, this.drawerBody);

    // 5 tactile resize handles (west, east, south, south-west, south-east corner)
    this.bindPanelDragAndResize();
    this.applyPanelRect();

    // --- Clean View Recall Button ---
    this.recallBtn = document.createElement("button");
    this.recallBtn.type = "button";
    this.recallBtn.className = "tele-recall";
    this.recallBtn.dataset.testid = "tele-recall";
    this.recallBtn.textContent = isFr() ? "Afficher l'oculaire [U]" : "Show eyepiece [U]";
    this.recallBtn.hidden = true;
    this.recallBtn.onclick = () => this.setCleanView(false);

    // --- Interactive Split Curtain Handle ---
    this.splitHandle = document.createElement("div");
    this.splitHandle.className = "tele-split-handle";
    this.splitHandle.textContent = "◂▸";
    this.splitHandle.hidden = true;
    this.bindSplitDrag();

    // Stop pointer/wheel events on UI controls from reaching the 3D canvas underneath
    for (const el of [this.topBar, this.strip, this.dock, this.drawer, this.recallBtn]) {
      el.addEventListener("pointerdown", (e) => e.stopPropagation());
      el.addEventListener("wheel", (e) => e.stopPropagation(), { passive: true });
    }

    this.root.append(this.topBar, this.strip, this.dock, this.drawer, this.recallBtn, this.splitHandle);
    document.body.append(this.root);

    // Observatory keyboard shortcuts (active only when eyepiece is open and focus is not in a text field)
    this.onKeyDown = (e: KeyboardEvent) => {
      if (!this.open || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      const k = e.key.toLowerCase();
      if (k === "b") {
        e.preventDefault();
        this.toggleBlink();
      } else if (k === "s") {
        e.preventDefault();
        this.toggleSplit();
      } else if (k === "n") {
        e.preventDefault();
        this.toggleNightVision();
      } else if (k === "r") {
        e.preventDefault();
        const next = RETICLE_CYCLE[(RETICLE_CYCLE.indexOf(this.reticle) + 1) % RETICLE_CYCLE.length]!;
        this.reticle = next;
        this.host.setReticle(next);
        if (this.activeTab === "instrument") this.renderDrawer();
      } else if (k === "m") {
        e.preventDefault();
        this.showMeasures = !this.showMeasures;
        this.host.setMeasures(this.showMeasures);
        if (this.activeTab === "instrument") this.renderDrawer();
      } else if (k === "u") {
        e.preventDefault();
        this.setCleanView(!this.cleanView);
      } else if (k === "c") {
        e.preventDefault();
        this.host.recenter();
      } else if (k === "g") {
        e.preventDefault();
        const tel = this.host.getTelemetry();
        if (e.shiftKey) {
          this.host.setSkyOption("gridHorizontal", !tel.gridHorizontal);
        } else {
          this.host.setSkyOption("gridEquatorial", !tel.gridEquatorial);
        }
        if (this.activeTab === "instrument") this.renderDrawer();
      } else if (k === "k") {
        e.preventDefault();
        const tel = this.host.getTelemetry();
        this.host.setSkyOption("skyLines", !tel.skyLines);
        if (this.activeTab === "instrument") this.renderDrawer();
      } else if (k === "0") {
        e.preventDefault();
        this.host.setDeepSkyEnabled(false);
        this.syncDock();
      } else if (k >= "1" && k <= "6") {
        const s = DEEP_SKY_SURVEYS[Number(k) - 1];
        if (s) {
          e.preventDefault();
          this.blinkHidden = false;
          this.host.setSurvey(s.id);
          this.host.setDeepSkyEnabled(true);
          this.syncDock();
          if (this.activeTab === "deepsky") this.renderDrawer();
        }
      }
      if (e.defaultPrevented) {
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener("keydown", this.onKeyDown, true);
  }

  get isOpen(): boolean {
    return this.open;
  }

  get currentDrawer(): DrawerTab {
    return this.activeTab;
  }

  get isNightVision(): boolean {
    return this.nightVision;
  }

  get reticleStyle(): ReticleStyle {
    return this.reticle;
  }

  get isCleanView(): boolean {
    return this.cleanView;
  }

  syncReticle(style: ReticleStyle): void {
    this.reticle = style;
    if (this.activeTab === "instrument") this.renderDrawer();
  }

  syncMeasures(on: boolean): void {
    this.showMeasures = on;
    if (this.activeTab === "instrument") this.renderDrawer();
  }

  syncVignette(on: boolean): void {
    this.vignette = on;
    if (this.activeTab === "instrument") this.renderDrawer();
  }

  get splitPosition(): number {
    return this.splitActive ? this.splitX : -1;
  }

  setOpen(on: boolean): void {
    if (this.open === on) return;
    this.open = on;
    this.root.hidden = !on;
    document.body.classList.toggle("telescope-open", on);
    if (!on) {
      this.unEscape?.();
      this.unEscape = null;
      this.unEscapeDrawer?.();
      this.unEscapeDrawer = null;
      this.activeTab = null;
      this.drawer.hidden = true;
      this.cleanView = false;
      document.body.classList.remove("telescope-clean");
      this.recallBtn.hidden = true;
      this.splitActive = false;
      this.splitHandle.hidden = true;
      this.host.setDeepSkyParams({ splitX: -1 });
    } else {
      this.unEscape?.();
      // (with its root: the telescope's layer is its z — 60, over the modals —, V5c)
      this.unEscape = onEscape(() => this.host.exit(), this.root);
      this.updateTelemetry(true);
      this.syncDock();
    }
  }

  setDrawer(tab: DrawerTab): void {
    this.activeTab = tab;
    if (tab && this.cleanView) this.setCleanView(false);
    this.drawer.hidden = !tab;
    // (the drawer on the Escape stack with its element — the telescope's layer, opened after it: Escape closes the drawer, then
    //  the telescope; before V5c one Escape left the telescope with its drawer)
    if (tab && !this.unEscapeDrawer) this.unEscapeDrawer = onEscape(() => this.setDrawer(null), this.drawer);
    if (!tab) {
      this.unEscapeDrawer?.();
      this.unEscapeDrawer = null;
    }
    this.syncDock();
    if (tab) this.renderDrawer();
  }

  toggleDrawer(tab: Exclude<DrawerTab, null>): void {
    this.setDrawer(this.activeTab === tab ? null : tab);
  }

  setCleanView(clean: boolean): void {
    this.cleanView = clean;
    document.body.classList.toggle("telescope-clean", clean);
    this.topBar.hidden = clean;
    this.strip.hidden = clean;
    this.dock.hidden = clean;
    this.drawer.hidden = clean || !this.activeTab;
    this.recallBtn.hidden = !clean;
    this.host.onCleanViewChange(clean);
  }

  toggleNightVision(): void {
    this.nightVision = !this.nightVision;
    this.root.classList.toggle("tele-night", this.nightVision);
    this.nightBtn.classList.toggle("on", this.nightVision);
    this.host.setNightVision(this.nightVision);
  }

  toggleBlink(): void {
    const p = this.host.getDeepSkyParams();
    if (!p.enabled) {
      this.host.setDeepSkyEnabled(true);
      this.blinkHidden = false;
    } else if (!this.blinkHidden) {
      this.blinkSavedOpacity = p.opacity > 0.05 ? p.opacity : 0.85;
      this.blinkHidden = true;
      this.host.setDeepSkyParams({ opacity: 0 });
    } else {
      this.blinkHidden = false;
      this.host.setDeepSkyParams({ opacity: this.blinkSavedOpacity });
    }
    this.syncDock();
    if (this.activeTab === "deepsky") this.renderDrawer();
  }

  toggleSplit(): void {
    this.splitActive = !this.splitActive;
    if (this.splitActive && !this.host.getDeepSkyParams().enabled) {
      this.host.setDeepSkyEnabled(true);
    }
    this.splitHandle.hidden = !this.splitActive;
    this.splitHandle.style.left = `${(this.splitX * 100).toFixed(2)}%`;
    this.host.setDeepSkyParams({ splitX: this.splitActive ? this.splitX : -1 });
    this.syncDock();
  }

  /** Handles Escape key: closes active drawer first, or exits clean view, or returns false so main can exit telescope. */
  handleEscape(): boolean {
    if (!this.open) return false;
    if (this.activeTab) {
      this.setDrawer(null);
      return true;
    }
    if (this.cleanView) {
      this.setCleanView(false);
      return true;
    }
    return false;
  }

  /** Called from the deep-sky loader when fetch state changes. */
  onDeepSkyStateChange(): void {
    if (!this.open) return;
    this.syncDock();
    if (this.activeTab === "deepsky") this.renderDrawer();
  }

  /** Bounded-cadence telemetry refresh (max ~6 Hz) — never rebuilds inputs or steals focus. */
  updateTelemetry(force = false): void {
    if (!this.open) return;
    const now = performance.now();
    if (!force && now - this.lastTelemetryAt < 160) return;
    this.lastTelemetryAt = now;

    const tel = this.host.getTelemetry();
    const fr = isFr();
    this.dotEl.classList.toggle("tracking", tel.siderealTracking);
    this.nameEl.textContent =
      tel.targetName ?? (tel.siderealTracking ? (fr ? "Suivi sidéral" : "Sidereal track") : fr ? "Sol fixe" : "Ground fixed");

    const mountText =
      tel.mountMode === "equatorial"
        ? fr
          ? "EQ · SUIVI"
          : "EQ · TRACK"
        : tel.mountMode === "altaz"
          ? fr
            ? "ALT-AZ · SUIVI"
            : "ALT-AZ · TRACK"
          : fr
            ? "SOL FIXE"
            : "GROUND";
    this.mountBtn.textContent = mountText;
    this.mountBtn.classList.toggle("on", tel.mountMode !== "ground");
    this.mountBtn.title = fr
      ? "Mode monture : Équatorial (Nord ↑, compense la rotation de la Terre) · Alt-Az (compense la Terre) · Sol fixe — cliquer pour changer"
      : "Mount mode: Equatorial (North ↑, Earth tracking) · Alt-Az (Earth tracking) · Ground fixed — click to cycle";

    const parts: string[] = [];
    if (tel.raDeg != null && tel.decDeg != null) {
      parts.push(`AD ${fmtRaHms(tel.raDeg, 0)} · Dec ${fmtDecDms(tel.decDeg, 0)}`);
    }
    if (tel.onGround && tel.altDeg != null && tel.azDeg != null) {
      parts.push(`Alt ${tel.altDeg.toFixed(1)}° · Az ${tel.azDeg.toFixed(0)}°`);
    }
    this.coordsEl.textContent = parts.join("  |  ");

    const f = focalLength(tel.fovDeg);
    const fStr = f >= 1e4 ? `${(f / 1e3).toFixed(1)} m` : `${Math.round(f)} mm`;
    this.fovEl.innerHTML = `<strong>${fmtAngle(tel.fovDeg)}</strong> · ${fStr}`;

    this.utcEl.textContent = `${new Date(tel.utcMs).toISOString().slice(11, 19)} UTC`;
    this.recenterBtn.hidden = !tel.canRecenter;
  }

  private syncDock(): void {
    const ds = this.host.getDeepSkyState();
    const p = this.host.getDeepSkyParams();
    const importCount = this.host.getLayers().filter((l) => l.kind === "import" && l.style.visible).length;
    this.dockTargets.classList.toggle("active", this.activeTab === "targets");
    this.dockDeepSky.classList.toggle("active", this.activeTab === "deepsky" || ds.enabled || importCount > 0);
    this.dockInstrument.classList.toggle("active", this.activeTab === "instrument");
    this.dockBlink.classList.toggle("active", this.blinkHidden);
    this.dockSplit.classList.toggle("active", this.splitActive);

    if (!ds.enabled && importCount === 0) {
      this.dockDeepSkyPill.textContent = "OFF";
      this.dockDeepSkyPill.classList.remove("tele-loading");
    } else if (ds.enabled && ds.status === "loading") {
      this.dockDeepSkyPill.textContent = "…";
      this.dockDeepSkyPill.classList.add("tele-loading");
    } else if (!ds.enabled && importCount > 0) {
      this.dockDeepSkyPill.textContent = `${importCount} ${isFr() ? (importCount > 1 ? "COUCHES" : "COUCHE") : importCount > 1 ? "LAYERS" : "LAYER"}`;
      this.dockDeepSkyPill.classList.remove("tele-loading");
    } else {
      const s = getSurvey(ds.surveyId);
      const extra = importCount > 0 ? ` +${importCount}` : "";
      this.dockDeepSkyPill.textContent = `${s.id.toUpperCase()} ${Math.round(p.opacity * 100)}%${extra}`;
      this.dockDeepSkyPill.classList.remove("tele-loading");
    }

    // Sync quick survey strip active state & inline opacity slider
    this.stripBtns.get("off")?.classList.toggle("on", !ds.enabled || this.blinkHidden);
    for (const s of DEEP_SKY_SURVEYS) {
      this.stripBtns.get(s.id)?.classList.toggle("on", ds.enabled && !this.blinkHidden && ds.surveyId === s.id);
    }
    const opPct = Math.round(p.opacity * 100);
    this.stripRange.value = String(opPct);
    this.stripRange.style.setProperty("--pct", `${opPct}%`);
    this.stripRange.disabled = !ds.enabled;
    for (const [tabId, btn] of this.drawerTabs) {
      btn.classList.toggle("on", this.activeTab === tabId);
    }
  }

  private renderDrawer(): void {
    const fr = isFr();
    this.drawerBody.innerHTML = "";
    if (this.activeTab === "targets") {
      this.drawerTitle.textContent = fr ? "Cibles & Catalogue Messier" : "Targets & Messier Catalog";
      this.renderTargetsDrawer();
    } else if (this.activeTab === "deepsky") {
      this.drawerTitle.textContent = fr ? "Ciel profond (Relevés CDS)" : "Deep Sky (CDS Surveys)";
      this.renderDeepSkyDrawer();
    } else if (this.activeTab === "instrument") {
      this.drawerTitle.textContent = fr ? "Instrument & Optique" : "Instrument & Optics";
      this.renderInstrumentDrawer();
    }
  }

  private renderTargetsDrawer(): void {
    const fr = isFr();
    const searchWrap = document.createElement("div");
    searchWrap.className = "tele-search-wrap";
    searchWrap.innerHTML = svgIcon("search", "tele-svg tele-search-ico");
    const search = document.createElement("input");
    search.type = "search";
    search.className = "tele-search";
    search.dataset.testid = "tele-target-search";
    search.placeholder = fr ? "M42, NGC 4565, IC 434, Jupiter ou 05h35m…" : "M42, NGC 4565, IC 434, Jupiter or 05h35m…";
    search.value = this.searchQuery;
    searchWrap.append(search);

    // Segmented Category Bar
    const segCats = this.makeSegmented(
      [
        ["all", fr ? "Tout" : "All"],
        ["dso", "Messier"],
        ["planets", fr ? "Solaire" : "Solar"],
        ["stars", fr ? "Étoiles" : "Stars"],
        ["favorites", `★ ${this.favorites.length}`],
      ],
      this.category,
      (id) => {
        this.category = id as typeof this.category;
        this.renderDrawer();
      },
    );

    const place = this.host.getPlace();
    const chips = document.createElement("div");
    chips.className = "tele-chips";
    if (place) {
      const visChip = document.createElement("button");
      visChip.type = "button";
      visChip.className = `tele-chip${this.visibleOnly ? " on" : ""}`;
      visChip.textContent = fr ? "Visible au-dessus de l'horizon" : "Above horizon now";
      visChip.onclick = () => {
        this.visibleOnly = !this.visibleOnly;
        this.renderDrawer();
      };
      chips.append(visChip);
    }

    const detailSlot = document.createElement("div");
    const listEl = document.createElement("div");
    listEl.className = "tele-list";

    const catalog = observeCatalog();
    const now = this.host.getTelemetry().utcMs;

    // Featured "Objets remarquables" quick-pick chips
    const featWrap = document.createElement("div");
    featWrap.className = "tele-chips";
    for (const f of FEATURED_TARGETS) {
      const it = catalog.find((x) => x.key === f.key);
      if (!it) continue;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tele-chip${this.selectedKey === f.key ? " on" : ""}`;
      b.textContent = fr ? f.labelFr : f.label;
      b.onclick = () => {
        this.selectedKey = f.key;
        this.host.aimObservable(it.o);
        rebuildList();
      };
      featWrap.append(b);
    }

    const rebuildList = () => {
      listEl.innerHTML = "";
      detailSlot.innerHTML = "";

      // Check direct RA/Dec coordinate entry
      const parsedCoord = parseRaDec(this.searchQuery);
      if (parsedCoord) {
        const card = document.createElement("div");
        card.className = "tele-card";
        card.innerHTML = `<div class="tele-card-title">${fr ? "Coordonnées J2000" : "J2000 Coordinates"}</div>
          <div class="tele-card-meta">AD ${fmtRaHms(parsedCoord.raDeg)} · Dec ${fmtDecDms(parsedCoord.decDeg)}</div>`;
        const row = document.createElement("div");
        row.className = "tele-btn-row";
        const go = document.createElement("button");
        go.type = "button";
        go.className = "tele-btn primary";
        go.textContent = fr ? "Pointer ces coordonnées" : "Point to coordinates";
        go.onclick = () =>
          this.host.aimRaDec(
            parsedCoord.raDeg,
            parsedCoord.decDeg,
            `${fmtRaHms(parsedCoord.raDeg, 0)} ${fmtDecDms(parsedCoord.decDeg, 0)}`,
          );
        row.append(go);
        card.append(row);
        detailSlot.append(card);
        return;
      }

      if (this.category === "favorites") {
        const saveRow = document.createElement("div");
        saveRow.className = "tele-btn-row";
        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "tele-btn primary";
        saveBtn.textContent = fr ? "+ Enregistrer la vue actuelle" : "+ Save current view";
        saveBtn.onclick = () => this.saveCurrentFavorite();
        saveRow.append(saveBtn);
        detailSlot.append(saveRow);

        for (const fav of this.favorites) {
          const item = document.createElement("div");
          item.className = "tele-item";
          const main = document.createElement("div");
          main.className = "tele-item-main";
          main.innerHTML = `<span class="tele-item-title">${fav.label}</span>
            <span class="tele-item-sub">${fmtAngle(fav.fovDeg)} · ${fav.deepSkyOn ? getSurvey(fav.surveyId).name : fr ? "Jeu seul" : "Game only"}</span>`;
          const del = this.makeTopBtn("✕", "", () => {
            this.favorites = this.favorites.filter((f) => f.id !== fav.id);
            saveFavorites(this.favorites);
            this.renderDrawer();
          });
          item.append(main, del);
          item.onclick = (e) => {
            if (e.target === del) return;
            this.host.aimRaDec(fav.raDeg, fav.decDeg, fav.label, fav.fovDeg);
            this.host.setSurvey(fav.surveyId);
            this.host.setDeepSkyParams({ opacity: fav.opacity });
            this.host.setDeepSkyEnabled(fav.deepSkyOn);
            this.syncDock();
          };
          listEl.append(item);
        }
        return;
      }

      const q = this.searchQuery
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();

      let filtered = catalog.filter((it) => {
        if (this.category === "dso" && it.group !== "dso") return false;
        if (this.category === "planets" && !["sky", "planets", "moons", "far"].includes(it.group)) return false;
        if (this.category === "stars" && it.group !== "stars") return false;
        if (q) {
          const m: MessierObject | undefined = it.key.startsWith("messier:") ? MESSIER_BY_ID.get(it.key.slice(8)) : undefined;
          const hay = [it.name, it.key, m?.nameFr ?? "", m?.ngc ?? "", m?.con ?? ""]
            .join(" ")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (this.visibleOnly && place) {
          const sp = spotOf(it.o, place.lat, place.lon, now);
          if (!sp || sp.alt <= 0) return false;
        }
        return true;
      });

      // Exact Messier match first
      const exactM = q ? findMessier(q) : null;
      if (exactM) {
        filtered = [...filtered].sort((a, b) => (a.key === `messier:${exactM.id}` ? -1 : b.key === `messier:${exactM.id}` ? 1 : 0));
      }

      // Render detail card for selected item
      const selected = filtered.find((x) => x.key === this.selectedKey) ?? null;
      if (selected) this.renderTargetDetail(detailSlot, selected, place, now);

      // CDS Sesame universal name resolver (NGC, IC, Abell, Sharpless, Quasars, Exoplanets…)
      if (this.searchQuery.trim().length >= 2) {
        const sesCard = document.createElement("div");
        sesCard.className = "tele-card";
        const qTxt = this.searchQuery.trim();
        const sesBtn = document.createElement("button");
        sesBtn.type = "button";
        sesBtn.className = "tele-btn primary";
        sesBtn.dataset.testid = "tele-sesame-btn";
        sesBtn.disabled = this.sesameBusy;
        sesBtn.textContent = this.sesameBusy
          ? fr
            ? "Résolution SIMBAD / Sesame…"
            : "Resolving SIMBAD / Sesame…"
          : fr
            ? `Rechercher « ${qTxt} » sur SIMBAD / Sesame`
            : `Resolve "${qTxt}" via SIMBAD / Sesame`;
        sesBtn.onclick = () => {
          this.sesameBusy = true;
          this.sesameError = null;
          this.sesameResult = null;
          rebuildList();
          void this.host
            .resolveOnline(qTxt)
            .then((res) => {
              this.sesameBusy = false;
              this.sesameResult = res;
              if (res) {
                this.host.aimRaDec(res.raDeg, res.decDeg, res.name);
              } else {
                this.sesameError = fr ? "Objet introuvable dans SIMBAD / NED / VizieR." : "Object not found in SIMBAD / NED / VizieR.";
              }
              rebuildList();
            })
            .catch((err) => {
              this.sesameBusy = false;
              this.sesameError = (err as Error).message || "Sesame error";
              rebuildList();
            });
        };
        sesCard.append(sesBtn);
        if (this.sesameResult && this.sesameResult.query.toLowerCase() === qTxt.toLowerCase()) {
          const info = document.createElement("div");
          info.className = "tele-card-meta";
          info.textContent = `${this.sesameResult.name}${this.sesameResult.otype ? ` (${this.sesameResult.otype})` : ""} · AD ${fmtRaHms(this.sesameResult.raDeg, 0)} · Dec ${fmtDecDms(this.sesameResult.decDeg, 0)} · ${this.sesameResult.resolver}`;
          sesCard.append(info);
        } else if (this.sesameError) {
          const err = document.createElement("div");
          err.className = "tele-status-bar err";
          err.textContent = this.sesameError;
          sesCard.append(err);
        }
        detailSlot.append(sesCard);
      }

      // SIMBAD TAP "Identify objects in current eyepiece field"
      const simCard = document.createElement("div");
      simCard.className = "tele-card";
      const simRow = document.createElement("div");
      simRow.className = "tele-btn-row";
      const simBtn = document.createElement("button");
      simBtn.type = "button";
      simBtn.className = "tele-btn";
      simBtn.dataset.testid = "tele-simbad-field";
      simBtn.disabled = this.simbadBusy;
      simBtn.textContent = this.simbadBusy
        ? fr
          ? "Scan SIMBAD…"
          : "Scanning SIMBAD…"
        : fr
          ? "Identifier le champ (SIMBAD)"
          : "Identify field (SIMBAD)";
      simBtn.onclick = () => {
        this.simbadBusy = true;
        this.simbadError = null;
        rebuildList();
        void this.host
          .identifyField(12)
          .then((objs) => {
            this.simbadBusy = false;
            this.simbadObjects = objs;
            rebuildList();
          })
          .catch((err) => {
            this.simbadBusy = false;
            this.simbadError = (err as Error).message || "SIMBAD error";
            rebuildList();
          });
      };
      simRow.append(simBtn);
      simCard.append(simRow);
      if (this.simbadError) {
        const e = document.createElement("div");
        e.className = "tele-status-bar err";
        e.textContent = this.simbadError;
        simCard.append(e);
      } else if (this.simbadObjects) {
        if (this.simbadObjects.length === 0) {
          const empty = document.createElement("div");
          empty.className = "tele-card-meta";
          empty.textContent = fr ? "Aucun objet catalogué dans ce champ." : "No catalogued objects in this field.";
          simCard.append(empty);
        } else {
          const chipsWrap = document.createElement("div");
          chipsWrap.className = "tele-chips";
          for (const obj of this.simbadObjects.slice(0, 12)) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "tele-chip";
            b.title = `${obj.id} (${obj.otype}) · AD ${fmtRaHms(obj.raDeg, 0)} Dec ${fmtDecDms(obj.decDeg, 0)}`;
            b.textContent = `${obj.id}${obj.otype ? ` · ${obj.otype}` : ""}`;
            b.onclick = () => this.host.aimRaDec(obj.raDeg, obj.decDeg, obj.id);
            chipsWrap.append(b);
          }
          simCard.append(chipsWrap);
        }
      }
      detailSlot.append(simCard);

      for (const it of filtered.slice(0, 80)) {
        const m = it.key.startsWith("messier:") ? MESSIER_BY_ID.get(it.key.slice(8)) : undefined;
        const label = m ? `${m.id} · ${fr ? m.nameFr : m.name}` : it.name;
        const sub = m ? `${m.ngc} · ${m.con} · mag ${m.mag.toFixed(1)} · ${m.sizeArcmin.toFixed(1)}′` : it.group.toUpperCase();
        const sp = place ? spotOf(it.o, place.lat, place.lon, now) : null;
        const up = place ? seenAt(it.o, place.lat, place.lon, now) : false;

        const row = document.createElement("button");
        row.type = "button";
        row.className = `tele-item${this.selectedKey === it.key ? " selected" : ""}`;
        row.dataset.testid = `tele-item-${it.key}`;

        const main = document.createElement("div");
        main.className = "tele-item-main";
        const title = document.createElement("span");
        title.className = "tele-item-title";
        title.textContent = label;
        const subEl = document.createElement("span");
        subEl.className = "tele-item-sub";
        subEl.textContent = sub;
        main.append(title, subEl);

        row.append(main);
        if (sp) {
          const tag = document.createElement("span");
          tag.className = `tele-alt-tag${up ? " up" : ""}`;
          tag.textContent = sp.alt > 0 ? `${Math.round(sp.alt)}°` : fr ? "Bas" : "Low";
          row.append(tag);
        }
        row.onclick = () => {
          this.selectedKey = it.key;
          rebuildList();
        };
        row.ondblclick = () => {
          this.host.aimObservable(it.o);
        };
        listEl.append(row);
      }
    };

    search.addEventListener("input", () => {
      this.searchQuery = search.value;
      rebuildList();
    });
    search.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        if (search.value) {
          search.value = this.searchQuery = "";
          rebuildList();
        } else {
          this.setDrawer(null);
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        const parsed = parseRaDec(this.searchQuery);
        if (parsed) {
          this.host.aimRaDec(parsed.raDeg, parsed.decDeg);
          return;
        }
        const firstBtn = listEl.querySelector<HTMLButtonElement>(".tele-item");
        if (firstBtn) {
          firstBtn.click();
          const sel = catalog.find((x) => x.key === this.selectedKey);
          if (sel) this.host.aimObservable(sel.o);
        }
      }
    });

    this.drawerBody.append(searchWrap, segCats, ...(chips.childElementCount ? [chips] : []), featWrap, detailSlot, listEl);
    rebuildList();
    queueMicrotask(() => search.focus());
  }

  private renderTargetDetail(slot: HTMLElement, it: ObserveItem, place: { lat: number; lon: number } | null, now: number): void {
    const fr = isFr();
    const m = it.key.startsWith("messier:") ? MESSIER_BY_ID.get(it.key.slice(8)) : undefined;
    const card = document.createElement("div");
    card.className = "tele-card";

    const head = document.createElement("div");
    head.className = "tele-card-head";
    const title = document.createElement("div");
    title.className = "tele-card-title";
    title.textContent = m ? `${m.id} · ${fr ? m.nameFr : m.name}` : it.name;
    head.append(title);

    const meta = document.createElement("div");
    meta.className = "tele-card-meta";
    const lines: string[] = [];
    if (m) {
      lines.push(`${m.ngc} · ${m.con} · mag ${m.mag.toFixed(1)} · ⌀ ${m.sizeArcmin.toFixed(1)}′`);
      lines.push(`J2000: ${fmtRaHms(m.raDeg, 0)}  ${fmtDecDms(m.decDeg, 0)}`);
    }
    const sp = place ? spotOf(it.o, place.lat, place.lon, now) : null;
    if (sp) {
      lines.push(
        sp.alt > 0
          ? `${fr ? "Maintenant" : "Now"}: Alt ${sp.alt.toFixed(1)}° · Az ${sp.az.toFixed(0)}°`
          : fr
            ? "Actuellement sous l'horizon"
            : "Currently below horizon",
      );
    }
    const win = place ? nextSeen(it.o, place.lat, place.lon, now, it.o.kind === "iss" ? 10 : 60) : null;
    if (win) {
      lines.push(`${fr ? "Fenêtre" : "Window"}: ${windowText(win, now)}`);
    }
    meta.textContent = lines.join("\n");
    meta.style.whiteSpace = "pre-line";

    const btns = document.createElement("div");
    btns.className = "tele-btn-row";

    const pointNow = document.createElement("button");
    pointNow.type = "button";
    pointNow.className = "tele-btn primary";
    pointNow.dataset.testid = "tele-point-now";
    pointNow.textContent = fr ? "Pointer maintenant" : "Point now";
    pointNow.onclick = () => this.host.aimObservable(it.o);
    btns.append(pointNow);

    if (win) {
      const bestTime = new Date(win.best).toISOString().slice(11, 16);
      const goBest = document.createElement("button");
      goBest.type = "button";
      goBest.className = "tele-btn";
      goBest.dataset.testid = "tele-go-best";
      goBest.textContent = fr ? `Meilleur (${bestTime} UTC)` : `Best (${bestTime} UTC)`;
      goBest.onclick = () => this.host.aimObservable(it.o, win.best);
      btns.append(goBest);
    }

    card.append(head, meta);
    if (place) {
      card.append(buildAltitudeSvg(it.o, place.lat, place.lon, now));
    }
    card.append(btns);
    slot.append(card);
  }

  private renderDeepSkyDrawer(): void {
    const fr = isFr();
    const st = this.host.getDeepSkyState();
    const p = this.host.getDeepSkyParams();
    const survey = getSurvey(st.surveyId);

    // Master toggle + status bar
    const topRow = document.createElement("div");
    topRow.className = "tele-btn-row";
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = `tele-btn${st.enabled ? " primary" : ""}`;
    toggleBtn.dataset.testid = "tele-deepsky-toggle";
    toggleBtn.textContent = st.enabled
      ? fr
        ? "Ciel profond : ACTIVÉ"
        : "Deep Sky: ON"
      : fr
        ? "Activer le Ciel profond"
        : "Enable Deep Sky";
    toggleBtn.onclick = () => {
      this.blinkHidden = false;
      this.host.setDeepSkyEnabled(!st.enabled);
      this.syncDock();
      this.renderDrawer();
    };
    topRow.append(toggleBtn);
    this.drawerBody.append(topRow);

    // Status bar
    const statusBar = document.createElement("div");
    const statusCls =
      st.status === "ready"
        ? "ready"
        : st.status === "loading"
          ? "loading"
          : st.status === "out-of-coverage" || st.status === "offline"
            ? "warn"
            : st.status === "error"
              ? "err"
              : "";
    statusBar.className = `tele-status-bar ${statusCls}`;
    const statusLabels: Record<DeepSkyLoaderState["status"], string> = {
      off: fr ? "Couche désactivée — ciel du jeu" : "Layer off — game sky",
      loading: fr ? "Chargement de la découpe CDS…" : "Loading CDS cutout…",
      ready: fr
        ? `Couvert · ${st.lastFetchMs != null ? `${st.lastFetchMs} ms` : "cache"} · ${(st.cacheBytes / 1048576).toFixed(1)} Mo`
        : `Covered · ${st.lastFetchMs != null ? `${st.lastFetchMs} ms` : "cache"} · ${(st.cacheBytes / 1048576).toFixed(1)} MB`,
      "out-of-coverage": fr ? `Hors couverture (${survey.name} : Dec ≥ ${survey.decMin}°)` : `Out of coverage (Dec ≥ ${survey.decMin}°)`,
      offline: fr ? "Hors ligne — cache local uniquement" : "Offline — cached cutouts only",
      error: `${fr ? "Erreur réseau" : "Network error"}: ${st.error ?? ""}`,
    };
    statusBar.textContent = statusLabels[st.status];
    this.drawerBody.append(statusBar);

    // Live CDS MocServer coverage bar for targeted / space-telescope surveys
    const tel = this.host.getTelemetry();
    const covKey = tel.raDeg != null && tel.decDeg != null ? `${tel.raDeg.toFixed(1)},${tel.decDeg.toFixed(1)}` : "";
    if (covKey && covKey !== this.coverageKey && !this.coverageLoading) {
      this.coverageKey = covKey;
      this.coverageLoading = true;
      void this.host
        .queryCoverage()
        .then((ids) => {
          this.coverageIds = ids;
          this.coverageLoading = false;
          if (this.activeTab === "deepsky") this.renderDrawer();
        })
        .catch(() => {
          this.coverageLoading = false;
        });
    }
    const targetedHits = (this.coverageIds ?? []).filter((id) => getSurvey(id).partial);
    if (targetedHits.length > 0 || this.coverageLoading) {
      const covCard = document.createElement("div");
      covCard.className = "tele-card";
      const covLbl = document.createElement("div");
      covLbl.className = "tele-card-meta";
      covLbl.textContent = this.coverageLoading
        ? fr
          ? "Vérification couverture MocServer…"
          : "Checking MocServer coverage…"
        : fr
          ? "Disponible ici (CDS MocServer) :"
          : "Available here (CDS MocServer):";
      covCard.append(covLbl);
      if (targetedHits.length > 0) {
        const covRow = document.createElement("div");
        covRow.className = "tele-chips";
        for (const id of targetedHits) {
          const s = getSurvey(id);
          const b = document.createElement("button");
          b.type = "button";
          b.className = `tele-chip${st.surveyId === id ? " on" : ""}`;
          b.dataset.testid = `tele-cov-${id}`;
          b.innerHTML = `<span class="tele-band-swatch" style="background:${s.color}"></span>${s.shortName}`;
          b.onclick = () => {
            this.host.setSurvey(id);
            if (!this.host.getDeepSkyState().enabled) this.host.setDeepSkyEnabled(true);
            this.syncDock();
            this.renderDrawer();
          };
          covRow.append(b);
        }
        covCard.append(covRow);
      }
      this.drawerBody.append(covCard);
    }

    // Spectral group filter chips (19 verified surveys)
    const grpRow = document.createElement("div");
    grpRow.className = "tele-chips";
    const groups: ["all" | SurveyGroup, string][] = [
      ["all", fr ? `Tous (${DEEP_SKY_SURVEYS.length})` : `All (${DEEP_SKY_SURVEYS.length})`],
      ["optical", fr ? "Optique" : "Optical"],
      ["infrared", fr ? "IR / Sub-mm" : "IR / Sub-mm"],
      ["highenergy", fr ? "UV · X · γ" : "UV · X · γ"],
      ["radio", "Radio"],
      ["space", fr ? "Spatial" : "Space"],
    ];
    for (const [gid, glbl] of groups) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tele-chip${this.surveyGroup === gid ? " on" : ""}`;
      b.textContent = glbl;
      b.onclick = () => {
        this.surveyGroup = gid;
        this.renderDrawer();
      };
      grpRow.append(b);
    }
    this.drawerBody.append(grpRow);

    // Survey selector grid
    const grid = document.createElement("div");
    grid.className = "tele-survey-grid";
    const visibleSurveys = this.surveyGroup === "all" ? DEEP_SKY_SURVEYS : DEEP_SKY_SURVEYS.filter((s) => s.group === this.surveyGroup);
    for (const s of visibleSurveys) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = `tele-survey-card${s.id === st.surveyId ? " on" : ""}`;
      card.style.setProperty("--band-col", s.color);
      card.dataset.testid = `tele-survey-${s.id}`;
      const covBadge = s.partial && this.coverageIds?.includes(s.id) ? " ✓" : "";
      card.innerHTML = `<span class="tele-band-pill"><span class="tele-band-swatch" style="background:${s.color}"></span>${fr ? s.bandLabelFr : s.bandLabel}${covBadge}</span>
        <strong style="font-size:12px">${fr ? s.nameFr : s.name}</strong>
        <span style="font-size:10.5px;color:var(--t-muted)">${s.resArcsec < 10 ? `${s.resArcsec}″/px` : `${Math.round(s.resArcsec / 60)}′/px`}${s.decMin > -90 ? ` · Dec ≥ ${s.decMin}°` : ""}</span>`;
      card.onclick = () => {
        this.host.setSurvey(s.id);
        if (!this.host.getDeepSkyState().enabled) this.host.setDeepSkyEnabled(true);
        this.syncDock();
        this.renderDrawer();
      };
      grid.append(card);
    }
    this.drawerBody.append(grid);

    // Opacity slider + 0% / 50% / 100% quick presets
    this.drawerBody.append(
      this.makeSlider(
        fr ? "Opacité du relevé" : "Survey opacity",
        Math.round(p.opacity * 100),
        0,
        100,
        1,
        (v) => `${v}%`,
        (v) => {
          this.blinkHidden = false;
          this.host.setDeepSkyParams({ opacity: v / 100 });
          this.syncDock();
        },
        "tele-opacity-slider",
      ),
    );

    const opPresets = document.createElement("div");
    opPresets.className = "tele-chips";
    for (const pct of [0, 50, 100]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tele-chip${Math.round(p.opacity * 100) === pct ? " on" : ""}`;
      b.dataset.testid = `tele-opacity-${pct}`;
      b.textContent = `${pct}%`;
      b.onclick = () => {
        this.blinkHidden = false;
        this.host.setDeepSkyParams({ opacity: pct / 100 });
        this.syncDock();
        this.renderDrawer();
      };
      opPresets.append(b);
    }
    this.drawerBody.append(opPresets);

    // Blend Mode (Segmented Switch)
    this.drawerBody.append(
      this.makeSegmented(
        [
          ["fade", fr ? "Fondu (A/B fidèle)" : "Fade (exact A/B)"],
          ["screen", fr ? "Écran (Astrophoto)" : "Screen (Astrophoto)"],
        ],
        p.blendMode,
        (m) => {
          this.host.setDeepSkyParams({ blendMode: m as DeepSkyBlendMode });
          this.renderDrawer();
        },
      ),
    );

    // Collapsible Image Calibration Accordion (keeps console airy, not form-like)
    const calAcc = document.createElement("details");
    calAcc.className = "tele-accordion";
    const calSum = document.createElement("summary");
    calSum.textContent = fr ? "Calibration image (Lum · Cont · Sat)" : "Image calibration (Bright · Cont · Sat)";
    const calBody = document.createElement("div");
    calBody.className = "tele-accordion-body";
    calBody.append(
      this.makeSlider(
        fr ? "Luminosité" : "Brightness",
        Math.round(p.brightness * 100),
        30,
        220,
        5,
        (v) => `${(v / 100).toFixed(2)}×`,
        (v) => this.host.setDeepSkyParams({ brightness: v / 100 }),
        undefined,
        100,
      ),
      this.makeSlider(
        fr ? "Contraste" : "Contrast",
        Math.round(p.contrast * 100),
        40,
        220,
        5,
        (v) => `${(v / 100).toFixed(2)}×`,
        (v) => this.host.setDeepSkyParams({ contrast: v / 100 }),
        undefined,
        100,
      ),
      this.makeSlider(
        fr ? "Saturation" : "Saturation",
        Math.round(p.saturation * 100),
        0,
        200,
        5,
        (v) => `${v}%`,
        (v) => this.host.setDeepSkyParams({ saturation: v / 100 }),
        undefined,
        100,
      ),
    );
    calAcc.append(calSum, calBody);
    this.drawerBody.append(calAcc);

    // Credit footer
    const credit = document.createElement("div");
    credit.className = "tele-credit";
    credit.textContent = `${fr ? "Crédit" : "Credit"} : ${survey.credit} · Alasky HiPS2FITS (ICRS TAN)`;
    this.drawerBody.append(credit);

    // ------------------------------------------------------------------
    // Layer 2: Simultaneous Multi-Layer Spectral Overlay
    // ------------------------------------------------------------------
    const ovSt = this.host.getOverlayState();
    const ovCard = document.createElement("div");
    ovCard.className = "tele-card";

    const ovHead = document.createElement("div");
    ovHead.className = "tele-card-head";
    const ovTitle = document.createElement("div");
    ovTitle.className = "tele-card-title";
    ovTitle.textContent = fr ? "Couche 2 · Superposition spectrale" : "Layer 2 · Spectral Overlay";
    const ovToggle = document.createElement("button");
    ovToggle.type = "button";
    ovToggle.className = `tele-chip${p.overlayEnabled ? " on" : ""}`;
    ovToggle.dataset.testid = "tele-overlay-toggle";
    ovToggle.textContent = p.overlayEnabled ? "ON" : "OFF";
    ovToggle.onclick = () => {
      this.host.setOverlayEnabled(!p.overlayEnabled);
      this.renderDrawer();
    };
    ovHead.append(ovTitle, ovToggle);
    ovCard.append(ovHead);

    const ovSurveys = document.createElement("div");
    ovSurveys.className = "tele-chips";
    for (const s of DEEP_SKY_SURVEYS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tele-chip${ovSt.surveyId === s.id ? " on" : ""}`;
      b.dataset.testid = `tele-ov-survey-${s.id}`;
      b.textContent = s.shortName;
      b.onclick = () => {
        this.host.setOverlaySurvey(s.id);
        if (!p.overlayEnabled) this.host.setOverlayEnabled(true);
        this.renderDrawer();
      };
      ovSurveys.append(b);
    }
    ovCard.append(ovSurveys);

    if (p.overlayEnabled) {
      ovCard.append(
        this.makeSlider(
          fr ? "Opacité couche 2" : "Layer 2 opacity",
          Math.round(p.overlayOpacity * 100),
          0,
          100,
          1,
          (v) => `${v}%`,
          (v) => this.host.setDeepSkyParams({ overlayOpacity: v / 100 }),
          "tele-overlay-opacity",
        ),
        this.makeSlider(
          fr ? "Intensité couche 2" : "Layer 2 intensity",
          Math.round(p.overlayIntensity * 100),
          20,
          300,
          10,
          (v) => `${(v / 100).toFixed(1)}×`,
          (v) => this.host.setDeepSkyParams({ overlayIntensity: v / 100 }),
        ),
      );

      const ovBlendRow = document.createElement("div");
      ovBlendRow.className = "tele-chips";
      const ovModes: [OverlayBlendMode, string][] = [
        ["screen", fr ? "Écran" : "Screen"],
        ["add", fr ? "Additif" : "Additive"],
        ["fade", fr ? "Fondu" : "Fade"],
      ];
      for (const [m, lbl] of ovModes) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `tele-chip${p.overlayBlendMode === m ? " on" : ""}`;
        b.textContent = lbl;
        b.onclick = () => {
          this.host.setDeepSkyParams({ overlayBlendMode: m });
          this.renderDrawer();
        };
        ovBlendRow.append(b);
      }
      ovCard.append(ovBlendRow);

      // False-color spectral tint chips
      const tintRow = document.createElement("div");
      tintRow.className = "tele-chips";
      for (const [tid, tinfo] of Object.entries(OVERLAY_TINTS) as [OverlayTintId, (typeof OVERLAY_TINTS)[OverlayTintId]][]) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `tele-chip${p.overlayTint === tid ? " on" : ""}`;
        b.textContent = fr ? tinfo.labelFr : tinfo.label;
        b.onclick = () => {
          this.host.setDeepSkyParams({ overlayTint: tid });
          this.renderDrawer();
        };
        tintRow.append(b);
      }
      ovCard.append(tintRow);
    }
    this.drawerBody.append(ovCard);

    // ------------------------------------------------------------------
    // AAA Multi-Layer FITS / Astro-TIFF Studio (Unlimited layers, per-layer colorization, colormaps & GPU stretch)
    // ------------------------------------------------------------------
    this.renderMultiLayerStudio(fr);
  }

  private layerSwatchCss(style: DeepSkyLayerStyle): string {
    if (style.colormap !== "none") {
      const cm = LAYER_COLORMAPS.find((c) => c.id === style.colormap);
      if (cm) return cm.gradient;
    }
    if (style.tint === "custom") return style.tintColor;
    if (style.tint !== "none") return OVERLAY_TINTS[style.tint]?.hex ?? "#ffffff";
    return "linear-gradient(135deg,#60a5fa,#34d399,#fbbf24)";
  }

  private renderMultiLayerStudio(fr: boolean): void {
    const layers = this.host.getLayers();
    const importedLayers = layers.filter((l) => l.kind === "import");
    const soloId = this.host.getSoloLayerId();

    const studioCard = document.createElement("div");
    studioCard.className = "tele-card tele-studio-card";
    studioCard.dataset.testid = "tele-multilayer-studio";

    const head = document.createElement("div");
    head.className = "tele-card-head";
    const title = document.createElement("div");
    title.className = "tele-card-title";
    title.textContent = fr
      ? `Studio Multi-Couches FITS / Astro-TIFF (${importedLayers.length})`
      : `Multi-Layer FITS / Astro-TIFF Studio (${importedLayers.length})`;
    head.append(title);
    if (importedLayers.length > 0) {
      const clrAll = this.makeTopBtn(fr ? "Vider" : "Clear", "tele-layers-clear", () => {
        this.host.clearImportedLayers();
        this.expandedLayerId = null;
        this.renderDrawer();
      });
      head.append(clrAll);
    }
    studioCard.append(head);

    // Import target selector (New independent layer by default, or legacy L1/L2 slot)
    studioCard.append(
      this.makeSegmented(
        [
          ["new", fr ? "+ Nouvelle couche" : "+ New layer"],
          ["base", fr ? "Remplacer L1" : "Replace L1"],
          ["overlay", fr ? "Remplacer L2" : "Replace L2"],
        ],
        this.importSlot,
        (slotId) => {
          this.importSlot = slotId as "new" | "base" | "overlay";
          this.renderDrawer();
        },
      ),
    );

    const runMultiFileImport = (files: FileList | File[]) => {
      const arr = Array.from(files);
      if (arr.length === 0) return;
      this.importing = true;
      this.importError = null;
      this.renderDrawer();
      const promise =
        this.importSlot === "new"
          ? this.host.importFiles(arr).then((created) => {
              const last = created[created.length - 1];
              if (last) this.expandedLayerId = last.id;
            })
          : this.host.importFile(arr[0]!, this.importSlot);
      void promise
        .then(() => {
          this.importing = false;
          this.syncDock();
          this.renderDrawer();
        })
        .catch((err) => {
          this.importing = false;
          this.importError = (err as Error).message || "Import failed";
          this.renderDrawer();
        });
    };

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = ".fits,.fit,.fts,.tif,.tiff";
    fileInput.multiple = true;
    fileInput.hidden = true;
    fileInput.onchange = () => {
      if (fileInput.files && fileInput.files.length > 0) runMultiFileImport(fileInput.files);
    };

    const dropzone = document.createElement("div");
    dropzone.className = "tele-dropzone";
    dropzone.dataset.testid = "tele-dropzone";
    dropzone.innerHTML = `${svgIcon("upload")}<span>${fr ? "Glisser 1 ou plusieurs .fits / .tif ici (g, r, i, H-α, OIII…)" : "Drop 1 or multiple .fits / .tif files here (g, r, i, H-α, OIII…)"}</span>`;
    dropzone.onclick = () => fileInput.click();
    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add("over");
    });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("over"));
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove("over");
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) runMultiFileImport(e.dataTransfer.files);
    });
    studioCard.append(dropzone);

    const urlInput = document.createElement("input");
    urlInput.type = "url";
    urlInput.className = "tele-search";
    urlInput.dataset.testid = "tele-import-url";
    urlInput.placeholder = "https://… (.fits, .tif)";
    urlInput.value = this.importUrlDraft;
    urlInput.addEventListener("input", () => {
      this.importUrlDraft = urlInput.value;
    });
    urlInput.addEventListener("keydown", (e) => e.stopPropagation());

    const impBtns = document.createElement("div");
    impBtns.className = "tele-btn-row";
    const pickFileBtn = document.createElement("button");
    pickFileBtn.type = "button";
    pickFileBtn.className = "tele-btn";
    pickFileBtn.disabled = this.importing;
    pickFileBtn.textContent = fr ? "Fichiers locaux…" : "Local files…";
    pickFileBtn.onclick = () => fileInput.click();

    const loadUrlBtn = document.createElement("button");
    loadUrlBtn.type = "button";
    loadUrlBtn.className = "tele-btn primary";
    loadUrlBtn.dataset.testid = "tele-import-url-btn";
    loadUrlBtn.disabled = this.importing;
    loadUrlBtn.textContent = this.importing ? (fr ? "Import…" : "Loading…") : fr ? "Charger URL" : "Load URL";
    loadUrlBtn.onclick = () => {
      const u = this.importUrlDraft.trim();
      if (!u) return;
      this.importing = true;
      this.importError = null;
      this.renderDrawer();
      void this.host
        .importUrl(u, this.importSlot)
        .then(() => {
          this.importing = false;
          const allImp = this.host.getLayers().filter((l) => l.kind === "import");
          if (allImp.length > 0) this.expandedLayerId = allImp[allImp.length - 1]!.id;
          this.syncDock();
          this.renderDrawer();
        })
        .catch((err) => {
          this.importing = false;
          this.importError = (err as Error).message || "URL import failed";
          this.renderDrawer();
        });
    };

    const legacyBtn = document.createElement("button");
    legacyBtn.type = "button";
    legacyBtn.className = "tele-btn";
    legacyBtn.dataset.testid = "tele-import-legacy-fits";
    legacyBtn.disabled = this.importing;
    legacyBtn.textContent = fr ? "FITS DESI DR10 ici" : "DESI DR10 FITS here";
    legacyBtn.onclick = () => {
      this.importing = true;
      this.importError = null;
      this.renderDrawer();
      void this.host
        .importLegacyFits(this.importSlot, "ls-dr10")
        .then(() => {
          this.importing = false;
          const allImp = this.host.getLayers().filter((l) => l.kind === "import");
          if (allImp.length > 0) this.expandedLayerId = allImp[allImp.length - 1]!.id;
          this.syncDock();
          this.renderDrawer();
        })
        .catch((err) => {
          this.importing = false;
          this.importError = (err as Error).message || "DESI FITS import failed";
          this.renderDrawer();
        });
    };

    impBtns.append(pickFileBtn, loadUrlBtn, legacyBtn);
    studioCard.append(fileInput, urlInput, impBtns);

    if (this.importError) {
      const errEl = document.createElement("div");
      errEl.className = "tele-status-bar err";
      errEl.textContent = this.importError;
      studioCard.append(errEl);
    }

    // Legacy slot badges (if user imported into L1/L2 legacy slots)
    const imp = this.host.getImported();
    for (const [slotId, meta] of [
      ["base", imp.base],
      ["overlay", imp.overlay],
    ] as const) {
      if (!meta) continue;
      const badge = document.createElement("div");
      badge.className = "tele-card-meta";
      badge.textContent = `${slotId === "base" ? "L1" : "L2"} · ${meta.name} (${meta.width}×${meta.height}, ${meta.format.toUpperCase()}, ${meta.hasWcs ? "WCS ✓" : fr ? "sans WCS" : "no WCS"})`;
      const row = document.createElement("div");
      row.className = "tele-btn-row";
      if (meta.hasWcs) {
        const go = document.createElement("button");
        go.type = "button";
        go.className = "tele-btn";
        go.textContent = fr ? "Aller à l'image" : "Go to image";
        go.onclick = () => this.host.aimRaDec(meta.wcs.raDeg, meta.wcs.decDeg, meta.objectName || meta.name, meta.wcs.fovDeg * 0.9);
        row.append(go);
      }
      const clr = document.createElement("button");
      clr.type = "button";
      clr.className = "tele-btn";
      clr.textContent = fr ? "Retirer" : "Remove";
      clr.onclick = () => {
        this.host.clearImport(slotId);
        this.renderDrawer();
      };
      row.append(clr);
      studioCard.append(badge, row);
    }

    // One-click astrophotography colorization presets across imported layers
    if (importedLayers.length > 0) {
      const presetRow = document.createElement("div");
      presetRow.className = "tele-chips";
      const presets: [StackPresetId, string][] = [
        ["rgb", "RGB (g·r·i)"],
        ["sho", "Hubble SHO"],
        ["hoo", "HOO Bicolore"],
        ["natural", fr ? "Naturel" : "Natural"],
        ["reset", fr ? "Réinit." : "Reset"],
      ];
      for (const [pid, plbl] of presets) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "tele-chip";
        b.dataset.testid = `tele-stack-preset-${pid}`;
        b.textContent = plbl;
        b.onclick = () => {
          this.host.applyStackPreset(pid);
          this.renderDrawer();
        };
        presetRow.append(b);
      }
      studioCard.append(presetRow);
    }

    // Render layer stack top-to-bottom (frontmost layer first, like Photoshop / Siril / PixInsight)
    const stackList = document.createElement("div");
    stackList.className = "tele-layer-stack";
    stackList.dataset.testid = "tele-layer-stack";

    const displayLayers = [...layers].reverse().filter((l) => l.kind === "import" || l.style.visible || l.hasCutout);
    for (const layer of displayLayers) {
      const expanded = this.expandedLayerId === layer.id;
      const st = layer.style;
      const dimmed = !!soloId && soloId !== layer.id;

      const card = document.createElement("div");
      card.className = `tele-layer-card${expanded ? " expanded" : ""}${!st.visible || dimmed ? " muted" : ""}`;
      card.dataset.testid = `tele-layer-${layer.id}`;

      const row = document.createElement("div");
      row.className = "tele-layer-row";

      const sw = document.createElement("span");
      sw.className = "tele-layer-swatch";
      sw.style.background = this.layerSwatchCss(st);

      const info = document.createElement("div");
      info.className = "tele-layer-info";
      info.onclick = () => {
        this.expandedLayerId = expanded ? null : layer.id;
        this.renderDrawer();
      };
      const nameEl = document.createElement("div");
      nameEl.className = "tele-layer-name";
      nameEl.textContent =
        layer.kind === "survey-base" ? `CDS · ${layer.name}` : layer.kind === "survey-overlay" ? `CDS 2 · ${layer.name}` : layer.name;

      const metaEl = document.createElement("div");
      metaEl.className = "tele-layer-meta";
      if (layer.meta) {
        const m = layer.meta;
        const parts = [`${m.width}×${m.height}`, m.format.toUpperCase()];
        if (m.channels > 1) parts.push(`${m.channels} ch`);
        if (m.bandNames?.length) parts.push(m.bandNames.join("·"));
        if (m.filter) parts.push(m.filter);
        parts.push(m.hasWcs ? "WCS ✓" : fr ? "sans WCS" : "no WCS");
        parts.push(`${Math.round(st.opacity * 100)}% · ${st.blendMode.toUpperCase()}`);
        metaEl.textContent = parts.join(" · ");
      } else {
        metaEl.textContent = `${Math.round(st.opacity * 100)}% · ${st.blendMode.toUpperCase()}`;
      }
      info.append(nameEl, metaEl);

      const acts = document.createElement("div");
      acts.className = "tele-layer-acts";

      const visBtn = document.createElement("button");
      visBtn.type = "button";
      visBtn.className = `tele-mini-btn${st.visible ? " on" : ""}`;
      visBtn.dataset.testid = `tele-layer-vis-${layer.id}`;
      visBtn.title = fr ? "Afficher / masquer cette couche" : "Toggle layer visibility";
      visBtn.textContent = st.visible ? "👁" : "○";
      visBtn.onclick = (e) => {
        e.stopPropagation();
        this.host.updateLayer(layer.id, { visible: !st.visible });
        this.syncDock();
        this.renderDrawer();
      };

      const soloBtn = document.createElement("button");
      soloBtn.type = "button";
      soloBtn.className = `tele-mini-btn${layer.soloed ? " on" : ""}`;
      soloBtn.dataset.testid = `tele-layer-solo-${layer.id}`;
      soloBtn.title = fr ? "Solo (afficher uniquement cette couche)" : "Solo this layer";
      soloBtn.textContent = "S";
      soloBtn.onclick = (e) => {
        e.stopPropagation();
        this.host.soloLayer(layer.id);
        this.renderDrawer();
      };

      acts.append(visBtn, soloBtn);

      if (layer.meta?.hasWcs) {
        const goBtn = document.createElement("button");
        goBtn.type = "button";
        goBtn.className = "tele-mini-btn";
        goBtn.dataset.testid = `tele-layer-goto-${layer.id}`;
        goBtn.title = fr ? "Pointer le télescope sur cette image" : "Slew telescope to this image";
        goBtn.textContent = "⌖";
        goBtn.onclick = (e) => {
          e.stopPropagation();
          const m = layer.meta!;
          this.host.aimRaDec(m.wcs.raDeg, m.wcs.decDeg, m.objectName || layer.name, Math.max(0.03, m.wcs.fovDeg * 0.95));
        };
        acts.append(goBtn);
      }

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "tele-mini-btn";
      upBtn.title = fr ? "Monter la couche (premier plan)" : "Move layer up";
      upBtn.textContent = "▲";
      upBtn.onclick = (e) => {
        e.stopPropagation();
        this.host.moveLayer(layer.id, 1);
        this.renderDrawer();
      };

      const dnBtn = document.createElement("button");
      dnBtn.type = "button";
      dnBtn.className = "tele-mini-btn";
      dnBtn.title = fr ? "Descendre la couche (arrière-plan)" : "Move layer down";
      dnBtn.textContent = "▼";
      dnBtn.onclick = (e) => {
        e.stopPropagation();
        this.host.moveLayer(layer.id, -1);
        this.renderDrawer();
      };
      acts.append(upBtn, dnBtn);

      if (layer.kind === "import") {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "tele-mini-btn danger";
        delBtn.dataset.testid = `tele-layer-del-${layer.id}`;
        delBtn.title = fr ? "Supprimer cette couche" : "Remove layer";
        delBtn.textContent = "✕";
        delBtn.onclick = (e) => {
          e.stopPropagation();
          if (this.expandedLayerId === layer.id) this.expandedLayerId = null;
          this.host.removeLayer(layer.id);
          this.syncDock();
          this.renderDrawer();
        };
        acts.append(delBtn);
      }

      row.append(sw, info, acts);
      card.append(row);

      // Expanded per-layer inspector: Blend, Opacity, Intensity, Custom Colorization, Colormap, GPU Stretch, Multi-Band
      if (expanded) {
        const body = document.createElement("div");
        body.className = "tele-layer-body";

        // Blend Mode
        body.append(
          this.makeSegmented(
            [
              ["add", fr ? "Additif" : "Add"],
              ["screen", fr ? "Écran" : "Screen"],
              ["fade", fr ? "Fondu" : "Fade"],
              ["lighten", "Max"],
            ],
            st.blendMode,
            (m) => {
              this.host.updateLayer(layer.id, { blendMode: m as LayerBlendMode });
              this.renderDrawer();
            },
          ),
        );

        // Opacity & Gain
        body.append(
          this.makeSlider(
            fr ? "Opacité" : "Opacity",
            Math.round(st.opacity * 100),
            0,
            100,
            1,
            (v) => `${v}%`,
            (v) => this.host.updateLayer(layer.id, { opacity: v / 100 }),
            `tele-layer-op-${layer.id}`,
            100,
          ),
          this.makeSlider(
            fr ? "Intensité / Gain" : "Intensity / Gain",
            Math.round(st.intensity * 100),
            10,
            400,
            5,
            (v) => `${(v / 100).toFixed(2)}×`,
            (v) => this.host.updateLayer(layer.id, { intensity: v / 100 }),
            undefined,
            100,
          ),
        );

        // Colorization (Filter Presets + Custom Color Picker + Strength)
        const colLbl = document.createElement("div");
        colLbl.className = "tele-mini-label";
        colLbl.textContent = fr ? "Colorisation de la couche" : "Layer colorization";
        body.append(colLbl);

        const tintChips = document.createElement("div");
        tintChips.className = "tele-chips";
        const tintOrder: OverlayTintId[] = ["none", "red", "green", "blue", "halpha", "oiii", "sii", "hbeta", "ir", "uv"];
        for (const tid of tintOrder) {
          const ti = OVERLAY_TINTS[tid];
          const b = document.createElement("button");
          b.type = "button";
          b.className = `tele-chip${st.tint === tid && st.colormap === "none" ? " on" : ""}`;
          b.dataset.testid = `tele-layer-tint-${layer.id}-${tid}`;
          b.innerHTML =
            tid === "none"
              ? fr
                ? ti.labelFr
                : ti.label
              : `<span class="tele-band-swatch" style="background:${ti.hex}"></span>${fr ? ti.labelFr : ti.label}`;
          b.onclick = () => {
            this.host.updateLayer(layer.id, { tint: tid, colormap: "none", tintStrength: tid === "none" ? 0 : ti.strength });
            this.renderDrawer();
          };
          tintChips.append(b);
        }
        body.append(tintChips);

        // Custom RGB Hex Color Picker row
        const customRow = document.createElement("div");
        customRow.className = "tele-color-row";
        const colorInput = document.createElement("input");
        colorInput.type = "color";
        colorInput.className = "tele-color-picker";
        colorInput.dataset.testid = `tele-layer-color-${layer.id}`;
        colorInput.value = st.tint === "custom" ? st.tintColor : (OVERLAY_TINTS[st.tint]?.hex ?? "#60a5fa");
        colorInput.oninput = () => {
          this.host.updateLayer(layer.id, {
            tint: "custom",
            tintColor: colorInput.value,
            tintStrength: Math.max(0.2, st.tintStrength || 1.0),
            colormap: "none",
          });
          sw.style.background = colorInput.value;
        };
        const customLbl = document.createElement("span");
        customLbl.className = "tele-card-meta";
        customLbl.textContent = fr ? "Couleur libre" : "Custom color";

        const invBtn = document.createElement("button");
        invBtn.type = "button";
        invBtn.className = `tele-chip${st.invert ? " on" : ""}`;
        invBtn.textContent = fr ? "Inverser (Négatif)" : "Invert (Negative)";
        invBtn.onclick = () => {
          this.host.updateLayer(layer.id, { invert: !st.invert });
          this.renderDrawer();
        };
        customRow.append(colorInput, customLbl, invBtn);
        body.append(customRow);

        if (st.tint !== "none") {
          body.append(
            this.makeSlider(
              fr ? "Force de teinte" : "Tint strength",
              Math.round(st.tintStrength * 100),
              0,
              100,
              2,
              (v) => `${v}%`,
              (v) => this.host.updateLayer(layer.id, { tintStrength: v / 100 }),
              undefined,
              95,
            ),
          );
        }

        // Scientific Colormaps
        const cmLbl = document.createElement("div");
        cmLbl.className = "tele-mini-label";
        cmLbl.textContent = fr ? "Palette scientifique (Colormap)" : "Scientific Colormap";
        body.append(cmLbl);

        const cmRow = document.createElement("div");
        cmRow.className = "tele-chips";
        for (const cm of LAYER_COLORMAPS) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `tele-chip${st.colormap === cm.id ? " on" : ""}`;
          b.dataset.testid = `tele-layer-cm-${layer.id}-${cm.id}`;
          b.innerHTML = `<span class="tele-cm-swatch" style="background:${cm.gradient}"></span>${fr ? cm.labelFr : cm.label}`;
          b.onclick = () => {
            this.host.updateLayer(layer.id, {
              colormap: cm.id as LayerColormapId,
              ...(cm.id !== "none" ? { tint: "none" as OverlayTintId } : {}),
            });
            this.renderDrawer();
          };
          cmRow.append(b);
        }
        body.append(cmRow);

        // Real-Time GPU Astrophotographic Stretch & Levels
        const stAcc = document.createElement("details");
        stAcc.className = "tele-accordion";
        stAcc.open = !!layer.meta?.isLinear;
        const stSum = document.createElement("summary");
        stSum.textContent = fr ? "Étirement astrophoto & Niveaux (GPU 60 i/s)" : "Astrophoto stretch & Levels (60 fps GPU)";
        const stBody = document.createElement("div");
        stBody.className = "tele-accordion-body";

        stBody.append(
          this.makeSegmented(
            [
              ["linear", fr ? "Linéaire" : "Linear"],
              ["asinh", "Asinh"],
              ["log", "Log"],
              ["sqrt", "√"],
            ],
            st.stretchCurve,
            (c) => {
              this.host.updateLayer(layer.id, { stretchCurve: c as LayerStretchCurve });
              this.renderDrawer();
            },
          ),
          this.makeSlider(
            fr ? "Point noir" : "Black point",
            Math.round(st.blackPoint * 100),
            0,
            90,
            1,
            (v) => `${v}%`,
            (v) => this.host.updateLayer(layer.id, { blackPoint: v / 100 }),
            undefined,
            0,
          ),
          this.makeSlider(
            fr ? "Point blanc" : "White point",
            Math.round(st.whitePoint * 100),
            10,
            200,
            2,
            (v) => `${v}%`,
            (v) => this.host.updateLayer(layer.id, { whitePoint: v / 100 }),
            undefined,
            100,
          ),
        );
        if (st.stretchCurve === "asinh" || st.stretchCurve === "log") {
          stBody.append(
            this.makeSlider(
              fr ? "Facteur d'étirement (a)" : "Stretch factor (a)",
              Math.round(st.stretchA),
              1,
              100,
              1,
              (v) => `${v}`,
              (v) => this.host.updateLayer(layer.id, { stretchA: v }),
              undefined,
              10,
            ),
          );
        }
        stBody.append(
          this.makeSlider(
            "Gamma",
            Math.round(st.gamma * 100),
            30,
            250,
            5,
            (v) => (v / 100).toFixed(2),
            (v) => this.host.updateLayer(layer.id, { gamma: v / 100 }),
            undefined,
            100,
          ),
          this.makeSlider(
            fr ? "Contraste" : "Contrast",
            Math.round(st.contrast * 100),
            40,
            220,
            5,
            (v) => `${(v / 100).toFixed(2)}×`,
            (v) => this.host.updateLayer(layer.id, { contrast: v / 100 }),
            undefined,
            100,
          ),
          this.makeSlider(
            fr ? "Saturation" : "Saturation",
            Math.round(st.saturation * 100),
            0,
            200,
            5,
            (v) => `${v}%`,
            (v) => this.host.updateLayer(layer.id, { saturation: v / 100 }),
            undefined,
            100,
          ),
        );
        stAcc.append(stSum, stBody);
        body.append(stAcc);

        // Multi-band FITS channel mapping & 1-click Split Bands into Layers
        if (layer.canSplitBands && layer.meta) {
          const mbLbl = document.createElement("div");
          mbLbl.className = "tele-mini-label";
          mbLbl.textContent = fr ? "Bandes FITS multi-canaux" : "Multi-band FITS channels";
          body.append(mbLbl);

          const mbRow = document.createElement("div");
          mbRow.className = "tele-chips";
          const bNames = layer.meta.bandNames ?? Array.from({ length: layer.meta.channels }, (_, i) => `B${i}`);
          const curMap = layer.meta.bandMapping ?? [0, 1, 2];

          const addMapChip = (lbl: string, m: [number, number, number]) => {
            const on = curMap[0] === m[0] && curMap[1] === m[1] && curMap[2] === m[2];
            const b = document.createElement("button");
            b.type = "button";
            b.className = `tele-chip${on ? " on" : ""}`;
            b.textContent = lbl;
            b.onclick = () => {
              this.host.setLayerBands(layer.id, m);
              this.renderDrawer();
            };
            mbRow.append(b);
          };

          if (bNames.length >= 4) {
            addMapChip(`${bNames[3]}-${bNames[1]}-${bNames[0]}`, [3, 1, 0]);
            addMapChip(`${bNames[2]}-${bNames[1]}-${bNames[0]}`, [2, 1, 0]);
            addMapChip(`${bNames[3]}-${bNames[2]}-${bNames[1]}`, [3, 2, 1]);
          } else if (bNames.length === 3) {
            addMapChip(`${bNames[2]}-${bNames[1]}-${bNames[0]}`, [2, 1, 0]);
            addMapChip(`${bNames[0]}-${bNames[1]}-${bNames[2]}`, [0, 1, 2]);
          }
          bNames.forEach((bn, bi) => addMapChip(`${fr ? "Bande" : "Band"} ${bn}`, [bi, bi, bi]));
          body.append(mbRow);

          const splitRow = document.createElement("div");
          splitRow.className = "tele-btn-row";
          const splitBtn = document.createElement("button");
          splitBtn.type = "button";
          splitBtn.className = "tele-btn primary";
          splitBtn.dataset.testid = `tele-layer-split-${layer.id}`;
          splitBtn.textContent = fr
            ? `Séparer les ${bNames.length} bandes en couches indépendantes`
            : `Split ${bNames.length} bands into independent layers`;
          splitBtn.onclick = () => {
            const created = this.host.splitLayerBands(layer.id);
            if (created.length > 0) this.expandedLayerId = created[created.length - 1]!.id;
            this.renderDrawer();
          };
          splitRow.append(splitBtn);
          body.append(splitRow);
        }

        card.append(body);
      }

      stackList.append(card);
    }

    if (displayLayers.length > 0) {
      studioCard.append(stackList);
    }

    this.drawerBody.append(studioCard);
  }

  private renderInstrumentDrawer(): void {
    const fr = isFr();
    const tel = this.host.getTelemetry();

    // 1. Optics & Mount Section
    const optSec = document.createElement("div");
    optSec.className = "tele-section";
    optSec.innerHTML = `<div class="tele-section-head"><span class="tele-section-label">${fr ? "Optique & Monture" : "Optics & Mount"}</span><span class="tele-val-badge">${fmtAngle(tel.fovDeg)}</span></div>`;

    const fovChips = document.createElement("div");
    fovChips.className = "tele-chips";
    for (const f of FOV_PRESETS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tele-chip${Math.abs(tel.fovDeg - f) / f < 0.08 ? " on" : ""}`;
      b.textContent = fmtAngle(f);
      b.onclick = () => {
        this.host.setFov(f);
        this.renderDrawer();
      };
      fovChips.append(b);
    }

    const mountSeg = this.makeSegmented(
      [
        ["equatorial", fr ? "Équatoriale ↑" : "Equatorial ↑"],
        ["altaz", fr ? "Alt-Az (Suivi)" : "Alt-Az (Track)"],
        ["ground", fr ? "Sol fixe" : "Ground fixed"],
      ],
      tel.mountMode,
      (v) => {
        this.host.setMountMode(v as MountMode);
        this.updateTelemetry(true);
        this.renderDrawer();
      },
      (id) => `tele-mount-${id}`,
    );
    const mountHint = document.createElement("div");
    mountHint.className = "tele-card-meta";
    mountHint.textContent =
      tel.mountMode === "equatorial"
        ? fr
          ? "Monture équatoriale motorisée : compense la rotation de la Terre, Nord céleste fixe (zéro rotation de champ)."
          : "Motorized equatorial mount: compensates Earth's rotation, Celestial North locked (zero field rotation)."
        : tel.mountMode === "altaz"
          ? fr
            ? "Monture Alt-Az motorisée : compense la rotation de la Terre, horizon local horizontal."
            : "Motorized Alt-Az mount: compensates Earth's rotation, local horizon level."
          : fr
            ? "Trépied fixe au sol : suit la rotation de la Terre (utile pour paysages et filés d'étoiles)."
            : "Fixed ground tripod: turns with Earth (for landscapes & star trails).";
    optSec.append(fovChips, mountSeg, mountHint);
    this.drawerBody.append(optSec);

    // 2. Reticle & Optical Measurements Section
    const retSec = document.createElement("div");
    retSec.className = "tele-section";
    retSec.innerHTML = `<div class="tele-section-head"><span class="tele-section-label">${fr ? "Réticule & Mesures" : "Reticle & Measures"}</span><span class="tele-kbd">R · M · U</span></div>`;

    retSec.append(
      this.makeSegmented(
        [
          ["cross", fr ? "Croix" : "Cross"],
          ["telrad", "Telrad"],
          ["minimal", "Min"],
          ["off", fr ? "Off" : "Off"],
        ],
        this.reticle,
        (st) => {
          this.reticle = st as ReticleStyle;
          this.host.setReticle(this.reticle);
          this.renderDrawer();
        },
        (id) => `tele-reticle-${id}`,
      ),
    );

    const optGrid = document.createElement("div");
    optGrid.className = "tele-toggle-grid";
    optGrid.append(
      this.makeToggleTile(fr ? "Mesures N/E · Échelle" : "N/E · Scale bar", this.showMeasures, "tele-opt-measures", () => {
        this.showMeasures = !this.showMeasures;
        this.host.setMeasures(this.showMeasures);
      }),
      this.makeToggleTile(fr ? "Vignettage oculaire" : "Eyepiece vignette", this.vignette, "tele-opt-vignette", () => {
        this.vignette = !this.vignette;
        this.host.setVignette(this.vignette);
      }),
    );

    const cleanBtnRow = document.createElement("div");
    cleanBtnRow.className = "tele-btn-row";
    const cleanNowBtn = document.createElement("button");
    cleanNowBtn.type = "button";
    cleanNowBtn.className = "tele-btn";
    cleanNowBtn.dataset.testid = "tele-opt-clean";
    cleanNowBtn.innerHTML = `${fr ? "Vue épurée" : "Clean view"} <span class="tele-kbd">U</span>`;
    cleanNowBtn.onclick = () => this.setCleanView(true);
    cleanBtnRow.append(cleanNowBtn);

    retSec.append(optGrid, cleanBtnRow);
    this.drawerBody.append(retSec);

    // 3. Sky Grids & Celestial Guides Section
    const gridSec = document.createElement("div");
    gridSec.className = "tele-section";
    gridSec.innerHTML = `<div class="tele-section-head"><span class="tele-section-label">${fr ? "Grilles & Repères célestes" : "Sky grids & Guides"}</span><span class="tele-kbd">G · K</span></div>`;

    const gridTiles = document.createElement("div");
    gridTiles.className = "tele-toggle-grid";
    gridTiles.append(
      this.makeToggleTile(fr ? "Équatoriale AD/Dec" : "Equatorial RA/Dec", tel.gridEquatorial, "tele-grid-eq", () =>
        this.host.setSkyOption("gridEquatorial", !tel.gridEquatorial),
      ),
      this.makeToggleTile(fr ? "Azimutale Alt/Az" : "Azimuthal Alt/Az", tel.gridHorizontal, "tele-grid-az", () =>
        this.host.setSkyOption("gridHorizontal", !tel.gridHorizontal),
      ),
      this.makeToggleTile(fr ? "Écliptique" : "Ecliptic", tel.skyEcliptic, "tele-grid-ecliptic", () =>
        this.host.setSkyOption("skyEcliptic", !tel.skyEcliptic),
      ),
      this.makeToggleTile(fr ? "Constellations" : "Constellations", tel.skyLines, "tele-grid-constellations", () =>
        this.host.setSkyOption("skyLines", !tel.skyLines),
      ),
      this.makeToggleTile(fr ? "Noms d'étoiles" : "Star names", tel.starNames, "tele-grid-stars", () =>
        this.host.setSkyOption("starNames", !tel.starNames),
      ),
    );
    gridSec.append(
      gridTiles,
      this.makeSlider(
        fr ? "Opacité grilles" : "Grids opacity",
        Math.round(tel.skyChartOpacity * 100),
        10,
        100,
        5,
        (v) => `${v}%`,
        (v) => this.host.setSkyOpacity(v / 100),
        "tele-grid-opacity",
        70,
      ),
    );
    this.drawerBody.append(gridSec);

    // 4. Exposure & Photometry Section
    const expSec = document.createElement("div");
    expSec.className = "tele-section";
    expSec.innerHTML = `<div class="tele-section-head"><span class="tele-section-label">${fr ? "Exposition & Photométrie" : "Exposure & Photometry"}</span></div>`;

    const expTiles = document.createElement("div");
    expTiles.className = "tele-toggle-grid";
    expTiles.append(
      this.makeToggleTile(fr ? "Mesure spot" : "Spot meter", tel.spotOn, "tele-opt-spot", () => this.host.setSpot(!tel.spotOn)),
      this.makeToggleTile(fr ? "Expo auto" : "Auto exposure", tel.autoExposure, "tele-opt-autoexp", () =>
        this.host.setAutoExposure(!tel.autoExposure),
      ),
    );

    const evPresets = document.createElement("div");
    evPresets.className = "tele-chips";
    for (const ev of [-2, -1, 0, 1, 2]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tele-chip${Math.abs(tel.exposureEv - ev) < 0.06 ? " on" : ""}`;
      b.textContent = `${ev > 0 ? "+" : ""}${ev} EV`;
      b.onclick = () => {
        this.host.setExposureEv(ev);
        this.renderDrawer();
      };
      evPresets.append(b);
    }

    expSec.append(
      expTiles,
      this.makeSlider(
        tel.autoExposure ? (fr ? "Biais d'exposition" : "Exposure bias") : fr ? "Exposition générale" : "General exposure",
        Math.round(tel.exposureEv * 10),
        -40,
        40,
        1,
        (v) => `${v > 0 ? "+" : ""}${(v / 10).toFixed(1)} EV`,
        (v) => this.host.setExposureEv(v / 10),
        "tele-exposure-slider",
        0,
      ),
      evPresets,
    );
    this.drawerBody.append(expSec);

    // 5. Capture Actions
    const capRow = document.createElement("div");
    capRow.className = "tele-btn-row";
    const capAnn = document.createElement("button");
    capAnn.type = "button";
    capAnn.className = "tele-btn primary";
    capAnn.innerHTML = `${svgIcon("camera")}<span>${fr ? "Photo annotée" : "Annotated PNG"}</span>`;
    capAnn.onclick = () => void this.host.capture(true);
    const capClean = document.createElement("button");
    capClean.type = "button";
    capClean.className = "tele-btn";
    capClean.textContent = fr ? "Photo propre" : "Clean PNG";
    capClean.onclick = () => void this.host.capture(false);
    capRow.append(capAnn, capClean);
    this.drawerBody.append(capRow);

    // 6. Collapsible Keyboard Shortcuts Legend
    const kbAcc = document.createElement("details");
    kbAcc.className = "tele-accordion";
    const kbSum = document.createElement("summary");
    kbSum.textContent = fr ? "Raccourcis clavier" : "Keyboard shortcuts";
    const kbBody = document.createElement("div");
    kbBody.className = "tele-accordion-body";
    kbBody.innerHTML = `<div class="tele-card-meta">
      <span class="tele-kbd">B</span> Blink · <span class="tele-kbd">S</span> Rideau A/B · <span class="tele-kbd">N</span> Vision nocturne ·
      <span class="tele-kbd">R</span> Réticule · <span class="tele-kbd">M</span> Mesures · <span class="tele-kbd">G</span> Grille AD/Dec ·
      <span class="tele-kbd">K</span> Constellations · <span class="tele-kbd">U</span> Épuré · <span class="tele-kbd">H</span> Masquer tout ·
      <span class="tele-kbd">0–6</span> Relevés
    </div>`;
    kbAcc.append(kbSum, kbBody);
    this.drawerBody.append(kbAcc);
  }

  private saveCurrentFavorite(): void {
    const tel = this.host.getTelemetry();
    if (tel.raDeg == null || tel.decDeg == null) return;
    const ds = this.host.getDeepSkyState();
    const p = this.host.getDeepSkyParams();
    const fav: TelescopeFavorite = {
      id: `${Date.now()}`,
      label: tel.targetName ?? `${fmtRaHms(tel.raDeg, 0)} ${fmtDecDms(tel.decDeg, 0)}`,
      raDeg: tel.raDeg,
      decDeg: tel.decDeg,
      fovDeg: tel.fovDeg,
      surveyId: ds.surveyId,
      deepSkyOn: ds.enabled,
      opacity: p.opacity,
    };
    this.favorites.unshift(fav);
    saveFavorites(this.favorites);
    this.renderDrawer();
  }

  private bindSplitDrag(): void {
    let dragging = false;
    this.splitHandle.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      dragging = true;
      this.splitHandle.setPointerCapture(e.pointerId);
    });
    this.splitHandle.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      e.stopPropagation();
      this.splitX = Math.max(0.04, Math.min(0.96, e.clientX / Math.max(window.innerWidth, 1)));
      this.splitHandle.style.left = `${(this.splitX * 100).toFixed(2)}%`;
      this.host.setDeepSkyParams({ splitX: this.splitX });
    });
    const end = (e: PointerEvent) => {
      if (!dragging) return;
      e.stopPropagation();
      dragging = false;
    };
    this.splitHandle.addEventListener("pointerup", end);
    this.splitHandle.addEventListener("pointercancel", end);
  }

  private bindPanelDragAndResize(): void {
    // Drag-to-move via console header
    let dragMode: "move" | "w" | "e" | "s" | "sw" | "se" | null = null;
    let startX = 0;
    let startY = 0;
    let startRect = { left: 0, top: 0, width: 392, height: 600 };

    const begin = (mode: NonNullable<typeof dragMode>, e: PointerEvent, captureEl: HTMLElement) => {
      if (mode === "move" && (e.target as HTMLElement)?.closest("button")) return;
      e.preventDefault();
      e.stopPropagation();
      const r = this.drawer.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      startRect = { left: r.left, top: r.top, width: r.width, height: r.height };
      dragMode = mode;
      this.drawer.classList.add(mode === "move" ? "dragging" : "resizing");
      captureEl.setPointerCapture(e.pointerId);
    };

    const move = (e: PointerEvent) => {
      if (!dragMode) return;
      e.stopPropagation();
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const vw = Math.max(window.innerWidth, 360);
      const vh = Math.max(window.innerHeight, 400);
      const minW = 310;
      const maxW = Math.min(720, vw - 24);
      const minH = 300;
      const maxH = vh - 96;

      let { left, top, width, height } = startRect;
      if (dragMode === "move") {
        left = Math.max(12, Math.min(vw - width - 12, startRect.left + dx));
        top = Math.max(56, Math.min(vh - height - 12, startRect.top + dy));
      } else {
        if (dragMode === "e" || dragMode === "se") {
          width = Math.max(minW, Math.min(maxW, startRect.width + dx));
        }
        if (dragMode === "w" || dragMode === "sw") {
          const nextW = Math.max(minW, Math.min(maxW, startRect.width - dx));
          left = Math.max(12, startRect.left + (startRect.width - nextW));
          width = nextW;
        }
        if (dragMode === "s" || dragMode === "sw" || dragMode === "se") {
          height = Math.max(minH, Math.min(maxH, startRect.height + dy));
        }
      }

      this.panelRect = { left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) };
      this.applyPanelRect();
    };

    const end = (e: PointerEvent) => {
      if (!dragMode) return;
      e.stopPropagation();
      dragMode = null;
      this.drawer.classList.remove("dragging", "resizing");
      savePanelRect(this.panelRect);
    };

    this.drawerHead.addEventListener("pointerdown", (e) => begin("move", e, this.drawerHead));
    this.drawerHead.addEventListener("pointermove", move);
    this.drawerHead.addEventListener("pointerup", end);
    this.drawerHead.addEventListener("pointercancel", end);
    this.drawerHead.addEventListener("dblclick", (e) => {
      if ((e.target as HTMLElement)?.closest("button")) return;
      this.resetPanelRect();
    });

    for (const dir of ["w", "e", "s", "sw", "se"] as const) {
      const h = document.createElement("div");
      h.className = `tele-resize tele-resize-${dir}`;
      h.dataset.testid = `tele-resize-${dir}`;
      h.addEventListener("pointerdown", (e) => begin(dir, e, h));
      h.addEventListener("pointermove", move);
      h.addEventListener("pointerup", end);
      h.addEventListener("pointercancel", end);
      this.drawer.append(h);
    }
  }

  private applyPanelRect(): void {
    if (!this.panelRect) {
      this.drawer.style.left = "";
      this.drawer.style.right = "";
      this.drawer.style.top = "";
      this.drawer.style.bottom = "";
      this.drawer.style.width = "";
      this.drawer.style.height = "";
      return;
    }
    const vw = Math.max(window.innerWidth, 360);
    const vh = Math.max(window.innerHeight, 400);
    const w = Math.max(310, Math.min(720, Math.min(vw - 24, this.panelRect.width)));
    const h = Math.max(300, Math.min(vh - 96, this.panelRect.height));
    const l = Math.max(12, Math.min(vw - w - 12, this.panelRect.left));
    const t = Math.max(56, Math.min(vh - h - 12, this.panelRect.top));
    this.drawer.style.left = `${l}px`;
    this.drawer.style.right = "auto";
    this.drawer.style.top = `${t}px`;
    this.drawer.style.bottom = "auto";
    this.drawer.style.width = `${w}px`;
    this.drawer.style.height = `${h}px`;
  }

  private resetPanelRect(): void {
    this.panelRect = null;
    savePanelRect(null);
    this.applyPanelRect();
  }

  private makeSegmented(
    items: [string, string][],
    active: string,
    onSelect: (id: string) => void,
    testidOf?: (id: string) => string,
  ): HTMLDivElement {
    const wrap = document.createElement("div");
    wrap.className = "tele-seg";
    for (const [id, label] of items) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tele-seg-btn${active === id ? " on" : ""}`;
      if (testidOf) b.dataset.testid = testidOf(id);
      b.textContent = label;
      b.onclick = () => onSelect(id);
      wrap.append(b);
    }
    return wrap;
  }

  private makeToggleTile(label: string, on: boolean, testid: string, run: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `tele-toggle${on ? " on" : ""}`;
    b.dataset.testid = testid;
    b.innerHTML = `<span>${label}</span><span class="tele-led"></span>`;
    b.onclick = () => {
      run();
      this.renderDrawer();
    };
    return b;
  }

  private makeTopBtn(label: string, testid: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tele-icon-btn";
    b.textContent = label;
    if (testid) b.dataset.testid = testid;
    b.onclick = onClick;
    return b;
  }

  private makeDockBtn(label: string, testid: string, onClick: () => void, icon?: keyof typeof SVG_PATHS): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tele-dock-btn";
    b.innerHTML = icon ? `${svgIcon(icon)}<span>${label}</span>` : label;
    if (testid) b.dataset.testid = testid;
    b.onclick = onClick;
    return b;
  }

  private makeSep(extra = ""): HTMLSpanElement {
    const s = document.createElement("span");
    s.className = `tele-sep ${extra}`.trim();
    return s;
  }

  private makeSlider(
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    fmt: (v: number) => string,
    onChange: (v: number) => void,
    testid?: string,
    defaultVal?: number,
  ): HTMLDivElement {
    const wrap = document.createElement("div");
    wrap.className = "tele-field";
    const row = document.createElement("div");
    row.className = "tele-field-row";
    const lbl = document.createElement("span");
    lbl.textContent = label;
    const val = document.createElement("span");
    val.className = "tele-val-badge";
    val.textContent = fmt(value);
    row.append(lbl, val);

    const input = document.createElement("input");
    input.type = "range";
    input.className = "tele-range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    const setPct = (n: number) => {
      const pct = max > min ? ((n - min) / (max - min)) * 100 : 0;
      input.style.setProperty("--pct", `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`);
    };
    setPct(value);
    if (testid) input.dataset.testid = testid;
    if (defaultVal !== undefined) {
      input.title = isFr() ? "Double-clic pour réinitialiser" : "Double-click to reset";
      input.ondblclick = () => {
        input.value = String(defaultVal);
        setPct(defaultVal);
        val.textContent = fmt(defaultVal);
        onChange(defaultVal);
      };
    }
    input.oninput = () => {
      const n = Number(input.value);
      setPct(n);
      val.textContent = fmt(n);
      onChange(n);
    };
    wrap.append(row, input);
    return wrap;
  }

  destroy(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    document.body.classList.remove("telescope-open", "telescope-clean");
    this.root.remove();
  }
}

export { raDecToHome, t };
