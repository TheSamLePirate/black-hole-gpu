// Flight HUD of the Ranger — laid out like a game's: the centre of the screen stays clear, the
// instruments live on its edges.
//
//  mission bar (top)        modes (SAS / hold / autopilot), time warp, the ship's clock τ against the
//                           distant clock t and their ratio, the tools menu
//  tapes (left / right)     speed (relative to the ZAMO, autopilot target bug) and altitude on a log
//                           scale (horizon, photon orbit, ISCO, periapsis / apoapsis, the star's orbit)
//                           with a vertical-speed bar
//  view markers             the nose, prograde / retrograde, burn, velocity relative to the target
//  target (top left)        distance, range rate, closest approach
//  telemetry (top right)    the last minute of speed, altitude, clock rate and thrust
//  orbit (bottom left)      the effective potential of the ship's orbit (Kerr, with L and Carter's Q):
//                           the energy line, the turning points, the region it can reach
//  cockpit (bottom centre)  the attitude ball inside throttle and g-load arcs, holds and autopilots
//  map (bottom right)       the real motions (centre-of-mass frame), attach points of the camera
//
// N cycles the density: full · minimal (tapes, cockpit, mission bar) · clean (markers only).

import { dockPhaseWords } from "../docking-guidance";
import { keyFor } from "../input/bindings";
import { ChartWeather } from "./chart/weather";
import type { PadState } from "../gamepad";
import { MapPad } from "../input/mappad";
import { glyph, noteInput } from "./menu/glyphs";
import { panelKey } from "./padnav";
import { JetMap } from "./jetmap";
import { isMobile } from "./mobile";
import type { Settings, Target } from "../settings";
import type { CameraController } from "../controls";
import { AUTO_NAMES, HOLD_NAMES, type Auto, type Hold } from "../pilot";
import { MOUNT_KEYS, MOUNTS, mountKeys, type Mount } from "../mounts";
import { isAircraft, isHeli, isSpacecraft, VESSEL_IDS, VESSELS, type VesselId } from "../vessels";
import { DRONE_PRESET_IDS, type DronePresetId, presetOf } from "../drone/tuning";
import { DRONE_PRESET_TEXT } from "./schema";
import { fleet } from "../fleet";
import { bodyCentre, BODY_NAMES, starOrbitRadius } from "../targeting";
import { EARTH_IRRADIANCE, type PlanetProbe } from "../system/planet-probe";
import { daysOf, solarState } from "../system/solar";
import type { Arrival } from "../system/our-plan";
import type { RangerStatus } from "../game/status";
import { fmtS } from "./gametools";
import { blinkOn } from "./clock";
import { cpuProf } from "../perf";
import { drawSymbology, hudHits, paintBoom, paintMotor, radarRelief, scopeRange } from "./hud/symbology";
import { SpeedFx, speedFxLevel } from "./speedfx";
import { Map3D } from "./map3d/map3d";
import type { WeatherState } from "../weather";
import { GroundTrack } from "./groundtrack";
import { AMBER, COL, CYAN, FONT, fmtDist, fmtDur, fmtShort, GREEN, marker, MONO, OUR_COLOURS, RED } from "./hudkit";
import { AU_M, C_MPS, G0, M_METRES, M_SECONDS } from "../units";
import { unitsFor } from "./unitsys";
import { sub } from "../math/vec3";
import { store } from "../util/storage";
import { onEscape } from "./keys";
import { wm } from "./wm/window-manager";
import { el as h } from "./kit";
import { alertsOf } from "./hud/alerts";
import { alarms } from "../audio/alarmdesk";

import { hudShownFor } from "./hud/declutter";
import { HudKindChooser, hudInView, hudKindName, type HudKind } from "../game/hudkind";
import type { BarPiece } from "./topbar";
import { safeFrame } from "./hud/safe";
import { type Box, fit, remeasure } from "./hud/layout";
import { noteUnclonable } from "./hud/clone-probe";
import { hudMode, nearGround, shownHeight, shownSpeed } from "./hud/model";
import { numLocale, t, tf, tr, dayU, auU } from "../i18n";
import { drawGraph, type AssistGraph, type GraphPalette } from "./hud/graph";
import type { Shown } from "../game/ownloss";
import type { FlightReport } from "../game/report";
import { Trends } from "./hud/trend";

/** where the pad begins in the onboard computer: the program open, the first one, else the page's first key */
const PANEL_START = [".fc-ops .fc-op.open .fc-op-t", ".fc-ops .fc-op-t", ".fc-ops .tb-page button", ".fc-ops .tb-tabs .on"];
/** the HUD's colours for the assistants' graphs: the corridor green, the trace white, the dot's verdict */
const HUD_GRAPH: GraphPalette = {
  bg: null,
  grid: "rgba(160, 210, 255, 0.16)",
  text: "#e8f0fa",
  dim: "rgba(190, 215, 240, 0.7)",
  ideal: "rgba(120, 255, 170, 0.85)",
  corridor: "rgba(120, 255, 170, 0.14)",
  flown: "#ffffff",
  on: GREEN,
  off: AMBER,
  wait: CYAN,
  font: "Rajdhani, Inter, system-ui, sans-serif",
};

/** (with the target planet's light probe, from the renderer: see system/planet-probe.ts) */
export type Info = ReturnType<CameraController["flightInfo"]> & {
  probe?: PlanetProbe | null;
  status?: RangerStatus | null;
  /** the scope's relief drawn by the page for the symbology (hud/symbology.ts SymInfo.reliefImg) */
  reliefImg?: HTMLCanvasElement | OffscreenCanvas | ImageBitmap | null;
};
type V3 = [number, number, number];

/** The top bar's box on the screen (ui/topbar.ts), null when hidden: the HUD's panels keep below it. */
const topBar = () => {
  const e = typeof document === "undefined" ? null : document.getElementById("topbar");
  if (!e || e.hidden) return null;
  const r = e.getBoundingClientRect();
  return r.height > 0 ? r : null;
};

/** Where a menu of the HUD opens from: its button, or the top bar's ⋯ button when the button is in that menu. */
const menuAnchor = (b: HTMLElement) => {
  const more = document.querySelector<HTMLElement>("#topbar .tb-more");
  return (b.getClientRects().length || !more ? b : more).getBoundingClientRect();
};

/** The HUD's line icons (24 × 24, stroked with the text's colour). */
const ICONS: Record<string, string> = {
  path: '<path d="M3 19c4-1 5-6 9-7s6-6 9-8" /><circle cx="3" cy="19" r="1.4" class="f" /><circle cx="21" cy="4" r="1.4" class="f" />',
  sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" class="f" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" class="f" /><path d="M16 9.5l5 5M21 9.5l-5 5" />',
  music: '<path d="M9 18V6l11-2v12" /><circle cx="6.5" cy="18" r="2.5" class="f" /><circle cx="17.5" cy="16" r="2.5" class="f" />',
  tools: '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.6 2.6-2.8-.6-.6-2.8z" />',
  density: '<rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M3.5 9h17M8 9v10.5" />',
  more: '<circle cx="5" cy="12" r="1.6" class="f" /><circle cx="12" cy="12" r="1.6" class="f" /><circle cx="19" cy="12" r="1.6" class="f" />',
  camera: '<path d="M3.5 8.5h3l2-2.5h7l2 2.5h3v10h-17z" /><circle cx="12" cy="13" r="3.4" />',
  plan: '<circle cx="6" cy="17" r="2" /><circle cx="18" cy="7" r="2" /><path d="M7.6 15.6C10 9 14 13 16.4 8.4" stroke-dasharray="2 2.2" />',
  chevron: '<path d="M7 10l5 5 5-5" />',
  place: '<path d="M12 21s-6-5.6-6-10.5a6 6 0 0 1 12 0C18 15.4 12 21 12 21z" /><circle cx="12" cy="10.5" r="2.2" />',
  weather:
    '<path d="M7 17h10a4 4 0 0 0 .6-7.96A5.5 5.5 0 0 0 7.1 9.6 3.75 3.75 0 0 0 7 17z" /><path d="M9 20l-1 2M13 20l-1 2M17 20l-1 2" />',
  eclipse: '<circle cx="12" cy="12" r="7.5" /><path d="M14.6 5.2a7.5 7.5 0 0 1 0 13.6A7.5 7.5 0 0 0 14.6 5.2z" class="f" />',
  ship: '<path d="M12 3.5l2.2 6.5 6.3 3.2-6.3 1.6L12 20.5l-2.2-5.7-6.3-1.6 6.3-3.2z" /><circle cx="12" cy="12" r="1.3" class="f" />',
};
const icon = (name: string, cls = "fl-ic") => {
  const e = document.createElement("span");
  e.className = cls;
  e.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name] ?? ""}</svg>`;
  return e;
};
/** A panel's collapsed state, remembered (the header's chevron, or a click on it). */
const COLLAPSED_KEY = "kerr.hud-collapsed";
function collapsedSet(): Set<string> {
  return new Set(store.getJSON<string[]>(COLLAPSED_KEY, []));
}
/** A panel's header: its title (a span, rewritable) and a chevron that folds the panel. */
/** The map's views, drawn. */
const MAP_ICON = {
  orbit:
    '<circle cx="12" cy="12" r="2.6" class="f"/><ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(-24 12 12)"/><circle cx="19.8" cy="7.6" r="1.7" class="f"/>',
  globe: '<circle cx="12" cy="12" r="8.6"/><ellipse cx="12" cy="12" rx="3.8" ry="8.6"/><path d="M3.8 9.3h16.4M3.8 14.7h16.4"/>',
  map: '<rect x="2.8" y="6" width="18.4" height="12" rx="1.5"/><path d="M2.8 12h18.4M9 6v12M15 6v12"/>',
  tac: '<path d="M12 4.5l4.6 13L12 14.8l-4.6 2.7z" class="f"/><path d="M4.4 7.4a9.4 9.4 0 0 0 0 9.2M19.6 7.4a9.4 9.4 0 0 1 0 9.2"/>',
  weather:
    '<path d="M7.2 15.5a3.7 3.7 0 0 1 .3-7.4 5 5 0 0 1 9.4 1.3 3.1 3.1 0 0 1-.3 6.1z"/><path d="M9 18.5l-.8 2M13 18.5l-.8 2M17 18.5l-.8 2"/>',
  tablet: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 7.5h7M8.5 11h7M8.5 14.5h4"/>',
  full: '<path d="M4.5 9.5v-5h5M19.5 9.5v-5h-5M4.5 14.5v5h5M19.5 14.5v5h-5"/>',
};

function panelHead(panel: HTMLElement, key: string, title: string) {
  const head = h("div", "fl-title fl-head");
  const ht = h("span", "fl-htext", title);
  const fold = icon("chevron", "fl-fold");
  head.append(ht, fold);
  head.title = t("Fold / unfold");
  if (collapsedSet().has(key)) panel.classList.add("collapsed");
  head.onclick = (e) => {
    if ((e.target as HTMLElement).closest("button")) return;
    panel.classList.toggle("collapsed");
    const set = collapsedSet();
    if (panel.classList.contains("collapsed")) set.add(key);
    else set.delete(key);
    store.setJSON(COLLAPSED_KEY, [...set]);
  };
  return { head, text: ht };
}

/** What each figure of the panels means (their tooltips). */
const ROW_TIPS: Record<string, string> = {
  dist: t("Distance to the target, centre to centre"),
  rate: t("How fast the distance changes — negative: closing in"),
  ca: t("The closest the path comes to the target, and when"),
  light: t("The light falling on the target's surface, and its equilibrium temperature"),
  alt: t("Height above the ground under the ship"),
  vv: t("Speed up or down, relative to the ground"),
  vh: t("Speed along the ground"),
  twr: t("The engine's full thrust over the local weight — above 1, it can lift off"),
  soi: t("The body whose gravity dominates: the orbit is reckoned around it"),
  pe: t("The orbit's lowest point: its height above the surface"),
  ap: t("The orbit's highest point"),
  inc: t("The orbit's tilt to the body's equator"),
  ecc: t("0: circular · below 1: an ellipse · 1 and above: escaping"),
  tpe: t("Time until the next periapsis"),
  palt: t("Height above its surface"),
  spd: t("Orbital speed, and the vertical speed under it"),
  pa: t("Periapsis · apoapsis heights: the orbit's lowest and highest points"),
  ie: t("Inclination to the body's equator · eccentricity (0: circular)"),
  per: t("The time one orbit takes"),
  next: t("The next event on the path: a sphere change, an impact, a node"),
  tgt: t("The selected target and its distance"),
};

const HOLD_KEYS: [Hold, string, string][] = [
  ["prograde", "PRO", "1"],
  ["retrograde", "RETRO", "2"],
  ["radialOut", "RAD+", "3"],
  ["radialIn", "RAD−", "4"],
  ["normal", "NRM+", "5"],
  ["antinormal", "NRM−", "6"],
  ["target", "TGT", "7"],
  ["antiTarget", "ANTI", ""],
  ["maneuver", "NODE", ""],
];
const AUTO_KEYS: [Auto, string, string][] = [
  ["hover", t("HOLD POS"), "8"],
  ["circularize", "CIRC", "9"],
  ["approach", t("APPROACH"), "0"],
  ["orbit", t("ORBIT"), "⇧0"],
  ["land", t("LAND"), "F7"],
  ["takeoff", t("TAKE OFF"), "U"],
  ["entry", t("ENTRY"), "⇧G"],
  ["dock", t("DOCK"), "B"],
  ["keep", t("KEEP"), "⇧8"],
];

/** An orbit's markers, drawn on the view for a spacecraft. */
const ORBITAL_MARKS = ["prograde", "retrograde", "burn", "maneuver", "tgtPrograde", "tgtRetrograde", "dock"] as const;
const GLYPH: Record<string, string> = {
  prograde: "prograde",
  retrograde: "retrograde",
  // (each pair its own shape — the colour alone does not tell them apart for every eye)
  radialOut: "radialOut",
  radialIn: "radialIn",
  normal: "normal",
  antinormal: "antinormal",
  target: "target",
  burn: "burn",
  tgtPrograde: "prograde",
  tgtRetrograde: "retrograde",
  antiTarget: "retrograde",
  maneuver: "burn",
};

export interface FlightHudActions {
  /** the game tools' window */
  tools(): void;
  /** a key's action, as the keyboard runs it (the aircraft's chips — AP, A/THR, gear, NAV —: PLAN-MENU-HAUT MH4) */
  key?(a: import("../input/keymap").KeyAction, arg?: string): void;
  /** the tactical map's picture (ui/jetmap.ts — PLAN-RADAR-AAA RD15): null away from the Earth's air */
  jetMap?(): import("./jetmap").JetMapData | null;
  /** a track clicked on the tactical map: selected (null: the selection let go) */
  selectTrack?(id: string | null): void;
  /** (W13e) a target given from the tactical map's track card: to a member (null: shared out), let go (null target) */
  assignTarget?(member: string | null, target: string | null | undefined): void;
  /** an airfield's card on the tactical map: flown direct, added to the flight plan (RD11) */
  fieldAction?(action: "direct" | "add", f: import("../world/runways").Airfield): void;
  /** the tactical map's approaches (PLAN-APPROCHES AP4): an action on a field's approach, a field's card's approaches */
  approachAction?(action: import("./jetmap").ApproachAction, field: string, arg?: string): void;
  /** a place clicked on the tactical map: flown to, added to the plan */
  placeAction?(action: import("./jetmap").PlaceAction, name: string, lat: number, lon: number): void;
  fieldCard?(f: import("../world/runways").Airfield): import("../world/approach-draw").FieldCard | null;
  /** a player's setting changed from a screen (the map's PROF): written */
  prefChanged?(): void;
  /** the flown craft's tank filled from a docked craft (controller/refuel.ts) */
  refuel?(): void;
  /** the HUD's kind: the next of automatic, atmosphere, space, approach (⇧²) */
  hudKind?(): void;
  /** the future path in the view, on / off */
  pathInView(): void;
  /** the sound, on / off */
  sound(): void;
  /** our universe: an orbit around the reference body, a transfer to the target or the mouth */
  planOur(kind: "orbit" | "target" | "wormhole", arrival: Arrival, altKm: number, retKm: number): void;
  align(goal: "orbit" | "star" | "wormhole"): void;
  addNode(): void;
  nudge(i: number, dv: V3, dt: number): void;
  deleteNode(i: number): void;
  clearPlan(): void;
  execute(): void;
  hold(h: Hold): void;
  auto(a: Auto): void;
  sas(): void;
  roll(): void;
  warp(dir: 1 | -1): void;
  /** the app's camera panel (its views, the look, the lens, the target) — else the HUD's own menu */
  camera?(): void;
  mount(m: Mount): void;
  /** the spectator: a free camera away from the ship (it flies on), or back */
  spectator(): void;
  /** the spectator following the ship (carried with it) or free */
  spectatorFollow(on: boolean): void;
  /** the autopilots assisted (the pilot flies, the director shows their commands) or flying */
  assist(): void;
  /** Time warp managed by the hub or by the user below its ceiling. */
  hubWarp(): void;
  /** the spectator away to a body (free, around it) */
  spectatorGoTo(b: Target): void;
  /** fly another craft of the fleet */
  vessel(id: VesselId): void;
  /** (13 Dec 2026) the drone flown: the model it flies (null: none flown), and another model flown — set down again as it, as
   *  ⇧X does, said */
  droneModel?(): DronePresetId | null;
  droneModelSet?(id: DronePresetId): void;
  lookAhead(): void;
  throttle(t: number): void;
  /** lets go of the space station */
  undock(): void;
  /** the docking filmed by its own cameras (controller/rdvcine.ts): on now or not; null: none here */
  dockFilm?: { on(): boolean | null; toggle(): void };
  /** a body clicked on the map: make it the target */
  select(body: string): void;
  /** a manoeuvre node at a time of the path (scene time) */
  addNodeAt(t: number): void;
  /** the navball's speed: orbit ↔ target */
  speedMode(): void;
}

/** (si: our universe or a planet's frame — speed in m/s, altitude in km — else c and M) */
interface Sample {
  w: number;
  /** the scene's time [s], the speed as the tape shows it [c] */
  ts: number;
  v: number;
  speed: number;
  r: number;
  dtau: number;
  g: number;
  si: boolean;
}

/** a report's curve as a small inline SVG (its title, its axis's ends) */
function reportCurve(c: FlightReport["curve"] | null, esc: (s: string) => string): string {
  if (!c || c.pts.length < 3) return "";
  const xs = c.pts.map((p) => p[0]),
    ys = c.pts.map((p) => p[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs, x0 + 1),
    y0 = Math.min(0, ...ys),
    y1 = Math.max(...ys, y0 + 1e-6);
  const W = 260,
    H = 70;
  const pts = c.pts.map(([x, y]) => `${(((x - x0) / (x1 - x0)) * W).toFixed(1)},${(H - ((y - y0) / (y1 - y0)) * H).toFixed(1)}`).join(" ");
  const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));
  return (
    `<div class="fl-rp-curve" data-testid="report-curve"><div class="fl-rp-ctitle">${esc(c.title)} · ${esc(c.unit)} · ${fmt(y1)} max</div>` +
    `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg></div>`
  );
}

export class FlightHud {
  /** the Studio's film (PLAN-RENDU-VIDEO-AAA RV2, main.ts): the HUD drawn at the film's image size [px], in the view's letterboxed box
   *  (body.studio) — its symbols on the world they mark, composed over the film's frames; null: the window's */
  static studioPixels: [number, number] | null = null;
  private root = h("div", "fl-root");
  /** the top bar's menus (the view, the craft): a layer of their own, the HUD's — shown while the HUD is hidden, the drone flown
   *  with its OSD (13 Dec 2026: its craft menu opened inside the hidden HUD, invisible — e2e title-drone) */
  private menus = h("div", "fl-root fl-menus");
  private hud: HTMLCanvasElement;
  private warn = h("div", "fl-warn");
  /** the alert whose explanation is open (a click on its line), "" none */
  private alertOpen = "";
  private alertSig = "";

  private lamp(level: "warning" | "caution") {
    const b = h("button", `al-lamp ${level}`, level === "warning" ? t("MASTER WARNING") : t("MASTER CAUTION")) as HTMLButtonElement;
    b.title = t("Acknowledge (Enter)");
    b.dataset.testid = "master-caution";
    b.onclick = () => void alarms.silence();
    return b;
  }
  /** the air data (in the air): the flight law, the flow, the load, the skin, the configuration */
  private airData = h("div", "fl-airdata");
  private airKey = "";
  /** the ship's groups of the top bar (ui/topbar.ts): the chips, the clocks, the craft and the views */
  readonly bar = {
    modes: h("div", "fl-mgroup fl-mg-modes"),
    clocks: h("div", "fl-mgroup fl-mg-clocks"),
    acts: h("div", "fl-mgroup fl-mg-acts"),
  };
  /** the docking aid: the station's nearest port and the ship's ring against it */
  private dock = h("div", "fl-dock fl-panel");
  private dockKey = "";
  private missionEls: Record<string, HTMLElement> = {};
  /** the ship's least used controls, which the top bar's ⋯ menu takes when the window is narrow (main.ts) */
  readonly barPieces: BarPiece[] = [];
  private target = h("div", "fl-target fl-panel");
  private targetEls: Record<string, HTMLElement> = {};
  private tel = h("div", "fl-tel fl-panel");
  private telCanvas = h("canvas", "fl-telc");
  /** the Ranger's status (sphere of influence, what it does, orbit, target) */
  private stBox = h("div", "fl-status");
  private stBadge = h("div", "fl-badge");
  private stEls: Record<string, HTMLElement> = {};
  private orbitHead: HTMLElement | null = null;
  /** when each instrument was last drawn (performance.now) */
  private drawnAt: Record<string, number> = {};
  private orbit = h("div", "fl-orbit fl-panel");
  private sel = 0;
  /** the tracer's GPU and its maps, for the map's textured bodies (main.ts) */
  /** The future as the eye sees it, at the times asked [s ahead] (controls.ts futureView): the HUD's
   *  path, its places to come, the impact. */
  future: ((at: number[]) => import("../controls").FutureView | null) | null = null;
  /** The runway in reach as the eye sees it (controls.ts runwayView). */
  runway: (() => import("../controls").RunwayView | null) | null = null;
  /** The hole's orbit (radii [M]: the periapsis, the apoapsis on the geodesic) — the strip's Pe and Ap. */
  kerrApsides: (() => { rp: number; ra: number; fate: string } | null) | null = null;
  mapGpu: { device: GPUDevice; textures(): import("./map3d/gpu").MapTextures | null } | null = null;

  /** Why an autopilot cannot be engaged now (the hub's own reason), "" when it can. */
  /** The tactical map's range now [km] (its path ahead fitted to it). */
  tacRangeKm(): number {
    return this.jetMap?.rangeKm ?? 20;
  }

  /** The chart over the whole screen, the plan beside it; where it cannot be shown, why. */
  openChart(o: { trace?: boolean; mission?: boolean } = {}): string | null {
    if (!this.act.jetMap?.()) return t("Not over the Earth");
    if (!this.mapView) this.toggleMapView();
    store.set(this.tabletKey(), "0");
    this.setMapTab("tac");
    this.syncTablet();
    this.jetMap.draw(this.act.jetMap() ?? null);
    if (o.trace !== undefined) this.jetMap.plan?.setTracing(o.trace);
    if (o.mission) this.jetMap.frameMission();
    return null;
  }
  private mapPad = new MapPad();
  /** The pad while the full-screen map is open: the map's part done, the rest for the craft (null: the map is not open). */
  padStep(pad: PadState, dt: number): PadState | null {
    if (!this.mapView) {
      if (this.mapPad.panel) this.padToPanel(false);
      this.mapPad.reset();
      return null;
    }
    // (the computer put away by another hand: the pad is the map's again)
    if (this.mapPad.panel && this.root.classList.contains("tab-off")) this.padToPanel(false);
    if (pad.active) noteInput("pad", pad.id);
    const o = this.mapPad.step(pad, dt);
    const tac = !!this.mapBody?.classList.contains("tac"),
      ground = !tac && !!this.mapBody?.classList.contains("ground");
    const [x, y] = o.pan;
    const v = 900 * dt;
    if (x || y) {
      if (tac) this.jetMap.padMove(-x * v, y * v);
      else if (ground) this.ground.padMove(-x * v, y * v);
      else this.map3d.padMove(x * v, -y * v);
    }
    if (o.zoom) {
      const k = Math.exp(1.6 * o.zoom * dt);
      if (tac) this.jetMap.padZoom(Math.log2(k));
      else if (ground) this.ground.zoomBy(k);
      else this.map3d.padZoom(k);
    }
    for (const k of o.pressed) {
      if (this.mapPad.panel) {
        if (k === "back") this.padToPanel(false);
        else if (k === "tablet") {
          this.padToPanel(false);
          this.tabletBtn?.click();
        } else if (k !== "me")
          panelKey(this.computerRoot()!, k === "pick" ? "ok" : k === "prev" ? "left" : k === "next" ? "right" : k, PANEL_START);
        continue;
      }
      if (k === "up" || k === "down") continue;
      if (k === "back") {
        if (!(tac && this.jetMap.back())) this.toggleMapView();
      } else if (k === "tablet") this.padToPanel(true);
      else if (k === "me") tac ? this.jetMap.apply({ follow: true }) : ground ? this.ground.home() : this.map3d.setFocus(null);
      else if (k === "pick") {
        if (tac) this.jetMap.padPick();
      } else {
        const L = ["orbit", "globe", "map", "tac"] as const;
        const shown = tac ? "tac" : ground ? this.mapTab : "orbit";
        const can = L.filter((id) => !this.tabBtns[id]?.classList.contains("off"));
        const i = Math.max(0, can.indexOf(shown as (typeof L)[number]));
        this.setMapTab(can[(i + (k === "next" ? 1 : can.length - 1)) % can.length]!);
      }
    }
    return o.rest;
  }
  /** the ground underfoot had a chart at the last look */
  private charted = false;
  private computerRoot = () => this.root.querySelector<HTMLElement>(".fc-root");
  /** The pad given to the onboard computer — brought up, unfolded, its first key lit —, or back to the map. */
  private padToPanel(on: boolean) {
    const root = this.computerRoot();
    if (!root) return;
    this.mapPad.panel = on;
    root.classList.toggle("fc-pad", on);
    if (on) {
      this.showTablet();
      root.querySelector<HTMLElement>(".fc-ops.min > .fc-tab")?.click();
      const [ok, back, away] = (["confirm", "back", "reset"] as const).map((a) => glyph(a, "pad"));
      root.dataset.pad = tr({
        fr: `${ok} choisir · ${back} la carte · ${away} ranger`,
        en: `${ok} choose · ${back} the map · ${away} put away`,
      });
      panelKey(root, "ok", PANEL_START);
    } else if (root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }
  /** What the chart shows of a flight out of the air (ui/groundtrack.ts). */
  chartOver() {
    return this.lastInfo ? this.ground.chartOver(this.lastInfo, this.lastTime) : null;
  }

  /** The tactical map (tests: its hits, its range). */
  get tacMap() {
    return this.jetMap;
  }

  /** The track drawn under a click (CSS px on the view — PLAN-RADAR-AAA RD9): on the HUD's scope, in the view; the
   *  nearest within its reach, else null. */
  pickTrack(x: number, y: number): string | null {
    const dpr = devicePixelRatio;
    const px = x * dpr,
      py = y * dpr;
    let best: string | null = null,
      bd = Infinity;
    // (a track first: the airfields' and the approach's spots — PLAN-APPROCHES AP5 — only where no track is in reach; the TDC
    // steered onto a drone over an airfield picked the airfield)
    for (const pass of [false, true]) {
      for (const h of hudHits) {
        if (/^(field|appr|rwy):/.test(h.id) !== pass) continue;
        const d = Math.hypot(h.x - px, h.y - py);
        if (d <= h.r && d < bd) (bd = d), (best = h.id);
      }
      if (best) break;
    }
    return best;
  }

  autoWhy(a: Auto): string {
    return this.buttons.get(a)?.dataset.why ?? "";
  }
  /** the flight's phase (game/phase.ts), as the watcher last settled it */
  phase: import("../game/phase").FlightPhase | null = null;
  /** the HUD's kind now (game/hudkind.ts: the phase's, held; or forced), and whether the view shows it whole */
  kind: HudKind = "space";
  view: "full" | "bare" = "full";
  private kinds = new HudKindChooser();
  /** the planner's button and key: the flight computer's MISSION tab over the map (main.ts) */
  onPlanner: (() => void) | null = null;
  /**
   * The spectator away from the ship (main sets it each frame): the ship's place in the view camera's axes
   * [m] (null: across the throat, another universe), following it or free.
   */
  spectating: { at: V3 | null; follow: boolean } | null = null;
  /** the spectator's banner: what it is, the ship's distance, following or free, back */
  private spectBar = h("div", "fl-spect");
  private spectText = h("span", "fl-spect-t");
  /** the Place button: placing the ship (ui/placepanel.ts) */
  onPlace: (() => void) | null = null;
  /** the weather (ui/weatherpanel.ts) */
  onWeather: (() => void) | null = null;
  /** the eclipse calculator (PLAN-CIEL C7) */
  onEclipses: (() => void) | null = null;
  /** the music panel (ui/musicpanel.ts) */
  onMusic: (() => void) | null = null;
  private veff = h("canvas", "fl-veff");
  private orbitEls: Record<string, HTMLElement> = {};
  private cockpit = h("div", "fl-cockpit");
  /** the hub's card, beside the ring: the autopilot flying, its phase, figures, prediction */
  private hubCard = h("div", "fl-panel fl-hubcard");
  /** the card's title and its mode's button, kept from one refresh to the next (a click spanning a
   *  refresh would otherwise press one button and release another) */
  private hubHead = h("div", "fl-title");
  private hubTitle = h("span", "fl-hub-t");
  private hubMode = h("button", "fl-hub-mode") as HTMLButtonElement;
  private hubWarp = h("button", "fl-hub-warp") as HTMLButtonElement;
  private hubBody = h("div", "fl-hub-body");
  /** the assistant's graph under the card (ui/hud/graph.ts): folded with its title */
  private hubGraph = h("div", "fl-hub-graph");
  private hubGraphBtn = h("button", "fl-hub-gt") as HTMLButtonElement;
  private hubGraphCv = h("canvas", "fl-hub-gc") as HTMLCanvasElement;
  /** out of the corridor: what to do (the graph's own advice) */
  private hubGraphFix = h("div", "fl-hub-gfix");
  private graphOpen = store.get("kerr.assist-graph") !== "0";
  private hubSig = "";
  /** the card's rows' trends (▲ ▼), the same for every autopilot */
  private trends = new Trends();
  /** the card too tall for the window: its small graph folded away */
  private hubTight = false;
  /** the hub's graph opened large (a click on the small one): its panel, its canvas, the pointer over it,
   *  the graph it shows (the hub's latest), its Escape */
  private big = h("div", "fl-graphbig fl-panel");
  private bigTitle = h("div", "fl-title");
  private bigAbout = h("div", "fl-gb-about");
  private bigCv = h("canvas", "fl-gb-cv") as HTMLCanvasElement;
  private bigHover: { x: number; y: number } | null = null;
  private lastGraph: AssistGraph | null = null;
  private bigClose: (() => void) | null = null;
  /** the flight's report (game/report.ts): its card, its Escape, when it goes */
  private report = h("div", "fl-report fl-panel");
  private reportClose: (() => void) | null = null;
  private reportTimer = 0;
  private ball = h("canvas", "fl-ball");
  private right = h("div", "fl-right fl-panel");
  /** full screen: the flight's essentials in a strip under the map (the HUD's instruments hidden) */
  private strip = h("div", "fl-mapstrip");
  private stripEls: Record<string, HTMLElement> = {};
  private stripBtns = new Map<Auto, HTMLButtonElement>();
  /** the map (3D): the minimap in the right panel, over the whole screen with M */
  private map3d!: Map3D;
  /** the ground track (a globe, a planisphere) of the world the ship orbits; the tab shown and its buttons */
  readonly ground!: GroundTrack;
  /** the real weather for the map's weather layer (main.ts: the camera's, the renderer's mosaic, the model's) */
  mapWeather: {
    real: () => WeatherState | null;
    mosaic: () => { img: ImageBitmap; date: string; layer: string } | null;
    at: (lat: number, lon: number) => WeatherState | null;
  } = { real: () => null, mosaic: () => null, at: () => null };
  private wasLocalGround = false;
  private mapTab: "orbit" | "globe" | "map" | "tac" = "orbit";
  /** the tactical map (ui/jetmap.ts — PLAN-RADAR-AAA RD15): the right panel's in the air */
  private jetMap!: JetMap;
  /** the tactical tab taken by itself once this flight in the air (the pilot's choice kept after) */
  private tacAuto = false;
  private tabBtns: Record<string, HTMLButtonElement> = {};
  private mapBody: HTMLElement | null = null;
  private buttons = new Map<string, HTMLButtonElement>();
  private viewMenu: HTMLElement | null = null;
  private craftMenu: HTMLElement | null = null;
  /** the target's and the Ranger's instruments (canvases), and their tooltips' regions (CSS px) */
  private tgtCanvas = h("canvas", "fl-instr fl-tgtc");
  private stCanvas = h("canvas", "fl-instr fl-stc");
  private regions = new Map<HTMLCanvasElement, { x: number; y: number; w: number; h: number; label: string; tip: string }[]>();
  /** the readout above the ball: throttle, g-load, the engine and its tank */
  private ballRead: { thr: HTMLElement; g: HTMLElement; eng: HTMLElement } | null = null;
  private trail: { X: V3; t: number }[] = [];
  private samples: Sample[] = [];
  private ballImg: ImageData | null = null;
  private throttleDrag = false;
  private start: { t: number; tau: number } | null = null;
  private lastInfo: Info | null = null;

  /** the map over the whole screen (M) */
  mapView = false;
  /** the 3D map's view (automation) */
  mapCamera() {
    return this.map3d?.view ?? null;
  }
  /** Another layer over the HUD (the flight computer's), shown with it. */
  attach(el: HTMLElement) {
    this.root.append(el);
  }
  private unEscapeMap?: () => void;
  drawLocalMap() {
    const place = this.ground.localPlace();
    if (!place) return;
    // (on foot on the Earth, the Moon or Mars: the chart; elsewhere the ground's own picture)
    const chart = this.act.jetMap?.() ?? null;
    // (at first, and on another world that has a chart, or none: the tab goes to what it has; the player's own choice kept meanwhile)
    if (!this.wasLocalGround || this.charted !== !!chart) this.setMapTab(chart ? "tac" : "map");
    this.wasLocalGround = true;
    this.charted = !!chart;
    this.syncMapTab();
    if (this.mapTab === "tac" && chart) this.jetMap.draw(chart);
    else if (this.mapTab === "map") this.ground.drawLocal(place);
  }
  /** Someone on foot has the map: the craft's computer, its strip and its 3D system are not theirs. */
  onFoot(on: boolean) {
    if (this.root.classList.contains("map-foot") === on) return;
    this.root.classList.toggle("map-foot", on);
    this.jetMap.stage.classList.toggle("foot", on);
  }
  toggleMapView() {
    this.mapView = !this.mapView;
    this.unEscapeMap?.();
    // (its layer: the flight's own, under every window — counted a modal, Escape closed the map under the panel in front, 30 Dec 2026)
    this.unEscapeMap = this.mapView ? onEscape(() => void (this.mapView && this.toggleMapView()), undefined, 3) : undefined;
    this.root.classList.toggle("mapview", this.mapView);
    this.hud.classList.toggle("mapview", this.mapView);
    document.body.classList.toggle("map-open", this.mapView);
    if (!this.mapView) this.jetMap.plan?.named(false);
    this.syncTablet();
    this.drawnAt.map = -1e9;
  }

  /**
   * Full screen: the strip of the flight's essentials under the map — where it is (the state, the body),
   * its height and speed, its apsides — and the autopilots, the hub's own buttons (the same actions).
   */
  private buildStrip(svg: Record<string, string>, tips: Record<string, string>) {
    const S = this.strip;
    const cell = (k: string, label: string) => {
      const c = h("div", "fl-ms-cell");
      const v = h("b", "", "—");
      const l = h("small", "", label);
      c.append(l, v);
      this.stripEls[k] = v;
      this.stripEls[`${k}Label`] = l;
      return c;
    };
    const state = h("div", "fl-ms-state");
    this.stripEls.state = state;
    const read = h("div", "fl-ms-read");
    read.append(cell("alt", t("ALTITUDE")), cell("spd", t("SPEED")), cell("pe", t("PERIAPSIS")), cell("ap", t("APOAPSIS")));
    const autos = h("div", "fl-ms-autos");
    for (const [a, label, key] of AUTO_KEYS) {
      const b = h("button", "fl-ms-auto") as HTMLButtonElement;
      b.innerHTML = `<svg viewBox="-12 -12 24 24">${svg[a] ?? ""}</svg><span>${label}</span>`;
      b.dataset.label = label;
      // (the key as the player set it — input/bindings.ts —: the table's is the default; LAND said "G", the gear's, when
      // F7 lands — audit FX-05)
      const k = keyFor("auto", a) ?? key;
      b.dataset.tip = `${tips[a] ?? ""}${k ? ` (${k})` : ""}`;
      b.onclick = () => this.act.auto(a);
      b.dataset.testid = `strip-${a}`;
      this.stripBtns.set(a, b);
      autos.append(b);
    }
    S.append(state, read, autos);
  }

  /** The hub's card: shown while an autopilot flies — what it does, its figures, what it predicts. */
  /**
   * The flight's report: its grade (the letter, out of 20), each figure judged (green, amber, red); 20 s
   * on screen, or closed by ✕ or Escape.
   */
  showReport(r: FlightReport | null): Shown | null {
    clearTimeout(this.reportTimer);
    const c = this.reportClose;
    this.reportClose = null;
    c?.();
    const R = this.report;
    if (!r) {
      R.hidden = true;
      return null;
    }
    const esc = (x: string) => x.replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[ch]!);
    R.innerHTML =
      // (what it reports on its own line — in the header, "Landing · Paris – Le Bourget" was cut)
      `<div class="fl-title"><span class="fl-htext">${esc(t("Flight report"))}</span><button class="fl-gb-x" type="button" aria-label="${esc(t("Close"))}" title="${esc(t("Close (Esc)"))}">✕</button></div>` +
      `<div class="fl-rp-what">${esc(r.title)}</div>` +
      `<div class="fl-rp-grade g-${r.letter}"><b>${r.letter}</b><span>${r.score.toFixed(1)} / 20</span></div>` +
      `<div class="fl-stgrid">${r.lines.map((l) => `<span>${esc(l.label)}</span><b class="q-${l.q}">${esc(l.value)}</b>`).join("")}</div>` +
      // (the phase's curve — PLAN-VAISSEAUX X8: the ascent's altitude, the entry's load, the rendezvous's Δv)
      reportCurve(r.curve ?? null, esc) +
      `<div class="fl-rp-foot">${esc(t("M › Telemetry: the flight's curves"))}</div>`;
    R.dataset.testid = "flight-report";
    R.setAttribute("role", "dialog");
    R.hidden = false;
    R.querySelector<HTMLButtonElement>(".fl-gb-x")!.onclick = () => this.showReport(null);
    this.reportClose = onEscape(() => void this.showReport(null));
    this.reportTimer = window.setTimeout(() => this.showReport(null), 20_000);
    return { close: () => void this.showReport(null), up: () => !R.hidden };
  }

  /** The hub's graph opened large, or closed (Escape too); the hub without a graph closes it. */
  private openBig(on: boolean) {
    if (on === !this.big.hidden) return;
    this.big.hidden = !on;
    this.bigHover = null;
    if (on) this.bigClose = onEscape(() => this.openBig(false));
    else {
      const c = this.bigClose;
      this.bigClose = null;
      c?.();
    }
  }

  /** The large graph, each frame while open: the hub's latest, at the panel's size. */
  private drawBig() {
    if (this.big.hidden) return;
    const G = this.lastGraph;
    if (!G) return this.openBig(false);
    const head = this.bigTitle.firstElementChild as HTMLElement;
    const title = G.title.toUpperCase();
    if (head.textContent !== title) head.textContent = title;
    const about = G.state === "off" && G.fix ? `${G.about ?? ""} — ${G.fix}` : (G.about ?? "");
    if (this.bigAbout.textContent !== about) this.bigAbout.textContent = about;
    this.bigAbout.classList.toggle("off", G.state === "off");
    // (its place: above the hub's card and the attitude ball, below the mission bar — the canvas shorter
    // when the room is less; placed by a fixed bottom it covered the card's head)
    const room = (sel: string) => this.root.querySelector<HTMLElement>(sel)?.getBoundingClientRect();
    const hubR = this.hubCard.hidden ? null : this.hubCard.getBoundingClientRect();
    const bez = room(".fl-bezel");
    const bar = topBar();
    const floor = Math.min(hubR?.top ?? Infinity, bez?.top ?? Infinity, innerHeight) - 10;
    const ceil = (bar?.bottom ?? 50) + 8;
    const cvH = Math.max(140, Math.min(300, floor - ceil - (this.big.offsetHeight - this.bigCv.offsetHeight)));
    if (this.bigCv.style.height !== `${cvH}px`) this.bigCv.style.height = `${cvH}px`;
    const top = `${Math.round(Math.max(ceil, floor - this.big.offsetHeight))}px`;
    if (this.big.style.top !== top) this.big.style.top = top;
    const cv = this.bigCv;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(cv.clientWidth, 200),
      hh = Math.max(cv.clientHeight, 140);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hh * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(hh * dpr);
    }
    const g = cv.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, cv.width, cv.height);
    const hv = this.bigHover ? { x: this.bigHover.x * dpr, y: this.bigHover.y * dpr } : null;
    drawGraph(g, G, { x: 0, y: 0, w: cv.width, h: cv.height }, HUD_GRAPH, dpr * 1.25, {
      names: true,
      legend: { ideal: t("optimum"), corridor: t("corridor"), flown: t("flown"), now: t("now") },
      hover: hv,
      words: { ideal: t("optimum"), corridor: t("corridor") },
    });
  }

  private drawHubCard(i: Info) {
    const H = i.hub;
    const C = this.hubCard;
    this.lastGraph = H?.graph ?? null;
    this.drawBig();
    if (!H) {
      if (!C.hidden) (C.hidden = true), (this.hubSig = ""), (this.hubBoxH = -1), remeasure();
      return;
    }
    const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
    // (each row's trend, by its name under the card's title: the same name under another autopilot starts afresh)
    const now = performance.now();
    const keys = new Set<string>();
    const arrows = H.rows.map(([k, v]) => {
      const key = `${H.title}/${k}`;
      keys.add(key);
      return this.trends.arrow(key, v, now);
    });
    this.trends.keep(keys);
    const sig = JSON.stringify(H) + arrows.join("") + i.assist + this.s.autoWarp;
    if (sig === this.hubSig && !C.hidden) return;
    this.hubSig = sig;
    C.hidden = false;
    // (the mode: the autopilot flies, or it assists — the pilot flies, its commands the HUD's director)
    const mode = i.assist ? t("ASSISTED") : t("AUTO");
    const tip = i.assist
      ? t("Assisted: you fly, the director shows its commands — click: the autopilot flies (⇧F4)")
      : t("The autopilot flies — click: you fly it, assisted (⇧F4)");
    C.classList.toggle("assist", i.assist);
    this.drawHubGraph(H.graph ?? null);
    if (this.hubTitle.textContent !== H.title) this.hubTitle.textContent = H.title;
    // (a hand-flown final's or descent's card: no autopilot to hand over to)
    const M = this.hubMode;
    M.hidden = i.auto === "none";
    if (M.textContent !== mode) M.textContent = mode;
    if (M.title !== tip) M.title = tip;
    this.hubWarp.textContent = this.s.autoWarp ? t("WARP: HUB") : t("WARP: YOU");
    this.hubWarp.title = this.s.autoWarp
      ? t("Warp managed by the hub — click to control it below the hub's limit")
      : t("Warp managed by you — never above the hub's limit (, and .)");
    this.hubWarp.setAttribute("aria-pressed", String(this.s.autoWarp));
    this.hubWarp.classList.toggle("manual", !this.s.autoWarp);
    this.hubBody.innerHTML =
      `<div class="fl-hub-phase">${esc(H.phase)}</div>` +
      (H.bar !== null ? `<div class="fl-hub-bar"><b style="width:${Math.round(H.bar * 100)}%"></b></div>` : "") +
      (H.rows.length
        ? `<div class="fl-stgrid fl-hub-rows">${H.rows
            .map(([k, v, q], n) => {
              const c = q ? ` class="${q}"` : "";
              const a = arrows[n] ? `<i class="fl-tr">${arrows[n]}</i>` : "";
              return `<span${c}>${esc(k)}</span><b${c}>${esc(v)}${a}</b>`;
            })
            .join("")}</div>`
        : "") +
      (H.next ? `<div class="fl-hub-next">${esc(H.next)}</div>` : "");
    this.boundHubCard();
    // (its box changed — shown, or a row more or less, its top moved: anchored at the bottom, it grows upwards —: the HUD's placing
    // measures the panels again, not in 250 ms — the space scope was placed against the card's old top, a pixel under it, e2e hud-layout
    // « 02-circ », 14 Nov 2026; the layout already flushed above: its height costs nothing more)
    const hh = C.offsetHeight;
    if (hh !== this.hubBoxH) {
      this.hubBoxH = hh;
      remeasure();
    }
  }
  /** the hub card's height when the HUD's placing last measured it [CSS px] */
  private hubBoxH = -1;

  /**
   * The card's height bounded: its top kept under the mission's bar — on a short window, or with a long
   * card (the take-off's, eight rows), the small graph folded away (its title stays: a click opens it
   * large); unfolded again once there is room for it, with a margin (no flicker at the edge).
   */
  private boundHubCard() {
    const C = this.hubCard;
    if (C.hidden || typeof innerHeight !== "number") return;
    const br = topBar();
    const limit = Math.max(br && br.height > 0 ? br.bottom + 10 : 0, 56);
    const top = C.getBoundingClientRect().top;
    const GRAPH = 104; // (the small graph's height in the card, its gap)
    const tight = this.hubTight ? top - GRAPH < limit + 24 : top < limit;
    if (tight !== this.hubTight) {
      this.hubTight = tight;
      C.classList.toggle("tight", tight);
      this.hubSig = "";
    }
  }

  /** The assistant's graph under the hub's card: its title folds it; drawn at the card's width. */
  private drawHubGraph(G: AssistGraph | null) {
    const B = this.hubGraph;
    B.hidden = !G;
    if (!G) return;
    const head = `${this.graphOpen ? "▾" : "▸"} ${G.title.toUpperCase()}`;
    if (this.hubGraphBtn.textContent !== head) this.hubGraphBtn.textContent = head;
    const tip = `${G.about ? `${G.about} — ` : ""}${this.graphOpen ? t("Fold the graph") : t("Show the graph")}`;
    if (this.hubGraphBtn.title !== tip) this.hubGraphBtn.title = tip;
    B.dataset.state = G.state;
    // (out of the corridor: what to do, under the graph — folded or not)
    const fix = G.state === "off" ? (G.fix ?? "") : "";
    if (this.hubGraphFix.textContent !== fix) this.hubGraphFix.textContent = fix;
    this.hubGraphFix.hidden = !fix;
    const cv = this.hubGraphCv;
    cv.hidden = !this.graphOpen || this.hubTight;
    if (cv.hidden) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // (small in the card — its height bounded: the take-off's card stood 368 px tall —, large on a click)
    const w = Math.max(cv.clientWidth, 120),
      hh = 96;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hh * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(hh * dpr);
    }
    const g = cv.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, cv.width, cv.height);
    drawGraph(g, G, { x: 0, y: 0, w: cv.width, h: cv.height }, HUD_GRAPH, dpr);
  }

  private drawStrip(i: Info) {
    const E = this.stripEls;
    const st = i.status;
    const km = (x: number) =>
      !Number.isFinite(x)
        ? "∞"
        : Math.abs(x) >= 1e7
          ? `${(x / 1.495978707e8).toFixed(2)} ${auU()}`
          : Math.abs(x) >= 1e4
            ? `${Math.round(x).toLocaleString("en").replace(/,/g, " ")} km`
            : `${x.toFixed(1)} km`;
    const ms = (v: number) => (!Number.isFinite(v) ? "—" : Math.abs(v) >= 1e4 ? `${(v / 1e3).toFixed(2)} km/s` : `${v.toFixed(1)} m/s`);
    const set = (k: string, v: string) => E[k] && E[k]!.textContent !== v && (E[k]!.textContent = v);
    set("state", st ? `${t(st.label)} · ${st.soiName}` : "—");
    const ht = shownHeight(i);
    set("altLabel", ht.ground ? t("ALTITUDE · GROUND") : t("ALTITUDE"));
    set("alt", st ? (st.kerr ? `r ${st.kerr.r.toFixed(2)} M` : km(ht.m / 1e3)) : "—");
    // (the card's own speed: over the ground or through the air near it — an H145 standing on its pad read 324.1 m/s here,
    // the Earth's turn, 29 Dec 2026)
    const sp = shownSpeed(i, this.phase);
    const surf = sp.mode === "SRF";
    set("spdLabel", surf ? `${t("SPEED")} · ${sp.ref.toUpperCase()}` : t("SPEED"));
    set("spd", st ? ms(surf ? sp.v * C_MPS : st.speed) : "—");
    // (no apsides aboard an aircraft: it flies no orbit)
    const space = isSpacecraft(i.vessel);
    for (const k of ["pe", "ap"]) if (E[k]) E[k]!.parentElement!.hidden = !space;
    const ko = st?.kerr ? this.kerrApsides?.() : null;
    const r = (x: number) => (Number.isFinite(x) ? `${x.toFixed(2)} M` : "∞");
    // (a near-circular orbit: the circle it flies in the mean and its swing — the osculating apsides of
    // a circle stand ~20 km apart in a low orbit; they stay in the status panel's tiles)
    const circ = !ko ? (st?.orbit?.circular ?? null) : null;
    set("peLabel", circ ? t("CIRCULAR (MEAN)") : t("PERIAPSIS"));
    set("apLabel", circ ? t("SWING") : t("APOAPSIS"));
    set("pe", circ ? km(circ.km) : ko ? (ko.fate === "horizon" ? t("horizon") : r(ko.rp)) : st?.orbit ? km(st.orbit.peKm) : "—");
    set("ap", circ ? `± ${km(circ.swingKm)}` : ko ? (ko.fate === "bound" ? r(ko.ra) : t("escape")) : st?.orbit ? km(st.orbit.apKm) : "—");
    for (const [a, b] of this.stripBtns) {
      b.classList.toggle("on", i.auto === a || i.hub?.mode === a);
      const why = this.buttons.get(a)?.dataset.why;
      b.classList.toggle("off", !!why);
      if (why) b.dataset.why = why;
      else delete b.dataset.why;
    }
  }

  /** The panels over the full-screen map's edges [CSS px], measured a few times a second. */
  private insetAt = -1e9;
  private insetVal = { l: 0, r: 0, t: 0, b: 0 };
  private mapInsets() {
    const now = performance.now();
    if (now - this.insetAt < 250) return this.insetVal;
    this.insetAt = now;
    const stage = this.right.getBoundingClientRect();
    const vis = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden" ? r : null;
    };
    const ops = vis(this.root.querySelector(".fc-ops:not([hidden])"));
    const info = vis(this.root.querySelector(".fc-info:not([hidden])"));
    const strip = vis(this.strip);
    const time = this.mapTab === "orbit" ? vis(this.right.querySelector(".m3-time")) : null;
    const tops = [this.right.querySelector(".fl-mapbar"), this.right.querySelector(".fl-maptabs"), this.right.querySelector(".m3-crumbs")]
      .map(vis)
      .filter((r): r is DOMRect => !!r);
    const pad = 12;
    this.insetVal = {
      l: ops ? Math.max(ops.right - stage.left + pad, 0) : pad,
      r: info ? Math.max(stage.right - info.left + pad, 0) : pad,
      t: tops.length ? Math.max(...tops.map((r) => r.bottom - stage.top)) + pad : pad,
      b: Math.max(...[strip, time].filter((r): r is DOMRect => !!r).map((r) => stage.bottom - r.top), 0) + pad,
    };
    return this.insetVal;
  }
  private syncWx: () => void = () => {};
  private tabletBtn: HTMLButtonElement | null = null;
  private tabletKey() {
    return this.lastInfo && !isSpacecraft(this.lastInfo.vessel) ? "kerr.map-tablet.air" : "kerr.map-tablet";
  }
  /** The tablet brought up beside the map (the planner's key, the wheel, TARS: one of its pages asked for). */
  showTablet() {
    store.set(this.tabletKey(), "1");
    this.syncTablet();
  }
  /** The tablet beside the full-screen map: shown or not, as chosen for this kind of craft. */
  private syncTablet() {
    const space = !this.lastInfo || isSpacecraft(this.lastInfo.vessel);
    const on = (store.get(this.tabletKey()) ?? (space ? "1" : "0")) === "1";
    this.root.classList.toggle("tab-off", !on);
    this.root.classList.toggle("map-air", !space);
    this.tabletBtn?.classList.toggle("lit", on);
    this.insetAt = -1e9;
  }
  /** The map's tab: the 3D system, or the ground track (a globe, a planisphere). */
  setMapTab(t: "orbit" | "globe" | "map" | "tac") {
    this.mapTab = t;
    if (t === "globe" || t === "map") this.ground.mode = t;
    store.set("kerr.map-tab", t);
    this.syncMapTab();
    this.drawnAt.map = -1e9;
  }
  /** What the map shows: the ground track needs a world under the ship — else the 3D map, the tab kept. */
  private syncMapTab() {
    const i = this.lastInfo;
    const world = this.ground.localPlace()?.body ?? (i ? this.ground.worldOf(i) : null);
    // (the tactical map: over the Earth in its air — its picture given)
    const tacOk = !!this.act.jetMap?.();
    const tac = this.mapTab === "tac" && tacOk;
    const ground = !tac && this.mapTab !== "orbit" && this.mapTab !== "tac" && !!world;
    this.mapBody?.classList.toggle("ground", ground);
    const was = this.mapBody?.classList.contains("tac");
    this.mapBody?.classList.toggle("tac", tac);
    if (was !== tac) this.syncWx();
    for (const [id, b] of Object.entries(this.tabBtns)) {
      b.classList.toggle("on", id === (tac ? "tac" : ground ? this.mapTab : "orbit"));
      const off = id === "tac" ? !tacOk : id !== "orbit" && !world;
      b.classList.toggle("off", off);
      b.dataset.why = off
        ? id === "tac"
          ? tr({
              fr: "Près de la Terre, de la Lune, de Mars, de Miller, de Mann ou d'Edmunds",
              en: "Near the Earth, the Moon, Mars, Miller, Mann or Edmunds",
            })
          : t("Near a planet or a moon: in its sphere of influence")
        : "";
    }
    return ground;
  }
  /** 0 full · 1 minimal · 2 clean */
  density = 0;
  visible = false;
  /** the planner open */
  planning = false;

  constructor(
    private s: Settings,
    private act: FlightHudActions,
  ) {
    this.hud = h("canvas", "fl-hud");
    // (a phone: the minimal HUD — the full one's panels cover the small screen and the touch controls —
    // until the pilot picks another)
    const small =
      typeof matchMedia !== "undefined" &&
      matchMedia("(pointer: coarse) and (max-height: 560px), (pointer: coarse) and (max-width: 560px)").matches;
    this.density = small ? 1 : 0;
    const saved = store.get("kerr.hud-density");
    if (saved !== null) this.density = Math.min(2, Math.max(0, Number(saved) || 0));

    // ---- mission bar
    // (the modes' lights: a click turns off what is engaged — SAS toggles)
    const chip = (key: string, label: string, tip: string, click: () => void) => {
      const c = h("button", "fl-chip") as HTMLButtonElement;
      c.append(h("i"), h("span", "", label));
      // (every element of the top bar addressable — its map, tests/e2e/topbar-map.e2e.test.ts, V10 lot 5)
      c.dataset.testid = `tb-chip-${key}`;
      c.dataset.label = label;
      c.dataset.tip = tip;
      c.onclick = click;
      this.missionEls[key] = c;
      return c;
    };
    const clock = (key: string, label: string, title: string) => {
      const c = h("div", "fl-clock");
      c.title = title;
      const v = h("b");
      c.append(h("span", "", label), v);
      this.missionEls[key] = v;
      this.barPieces.push({ id: `tb-clock-${key}`, el: c, label, prio: 9, value: v });
      return c;
    };
    const iconBtn = (name: string, title: string, fn: () => void, cls = "") => {
      const b = h("button", `fl-tools ${cls}`) as HTMLButtonElement;
      b.append(icon(name));
      b.title = title;
      b.onclick = fn;
      return b;
    };
    const planBtn = h("button", "fl-tools fl-planbtn") as HTMLButtonElement;
    planBtn.append(icon("plan"), h("span", "", t("Plan")));
    planBtn.title = t("Flight planner: transfers, rendezvous, manoeuvre nodes");
    planBtn.dataset.testid = "tb-plan";
    planBtn.onclick = () => this.onPlanner?.();
    this.missionEls.planBtn = planBtn;
    const pathBtn = iconBtn("path", t("Future path in the view (the cyan tube)"), () => act.pathInView(), "fl-pathbtn");
    this.missionEls.pathBtn = pathBtn;
    const dens = iconBtn("density", t("HUD density: full · minimal · clean"), () => this.cycleDensity());
    dens.dataset.testid = "tb-density";
    // the camera's view on the Ranger: a menu (its attach points, outside: around it, free)
    const viewBox = h("div", "fl-viewbox");
    const viewBtn = h("button", "fl-tools fl-viewbtn") as HTMLButtonElement;
    const viewName = h("span", "fl-viewname", "");
    viewBtn.append(icon("camera"), viewName, icon("chevron", "fl-ic fl-caret"));
    viewBtn.title = t("The camera's view");
    this.missionEls.viewName = viewName;
    const viewMenu = h("div", "fl-menu");
    viewMenu.hidden = true;
    const groups: [string, Mount[]][] = [
      [t("On the ship"), MOUNT_KEYS.filter((m) => !(MOUNTS[m] as { outside?: string }).outside)],
      [t("Outside"), MOUNT_KEYS.filter((m) => !!(MOUNTS[m] as { outside?: string }).outside)],
    ];
    for (const [g, list] of groups) {
      viewMenu.append(h("div", "fl-menu-h", g));
      for (const m of list) {
        const b = h("button", "fl-menu-i") as HTMLButtonElement;
        b.append(h("b", "", MOUNTS[m].short), h("span", "", MOUNTS[m].label));
        b.onclick = () => {
          act.mount(m);
          viewMenu.hidden = true;
        };
        this.buttons.set(`mount:${m}`, b);
        viewMenu.append(b);
      }
    }
    // (the spectator: the camera away from the ship, anywhere — it flies on)
    viewMenu.append(h("div", "fl-menu-h", t("Free")));
    const spect = h("button", "fl-menu-i") as HTMLButtonElement;
    spect.append(h("b", "", t("Spectator")), h("span", "", t("A free camera, anywhere — the ship flies on (F3: the Free camera mode)")));
    spect.dataset.testid = "view-spectator";
    spect.onclick = () => {
      act.spectator();
      viewMenu.hidden = true;
    };
    this.buttons.set("spectator", spect);
    viewMenu.append(spect);
    const ahead = h("button", "fl-menu-i fl-ahead") as HTMLButtonElement;
    ahead.append(h("b", "", "↺"), h("span", "", t("Reset the camera — on the hull, looking ahead (⇧R)")));
    ahead.onclick = () => {
      act.lookAhead();
      viewMenu.hidden = true;
    };
    this.buttons.set("ahead", ahead);
    viewMenu.append(ahead);
    // (the menu lives in the HUD's root: the mission bar's cut-away ends would clip it)
    viewBtn.onclick = () => {
      if (act.camera) return act.camera();
      viewMenu.hidden = !viewMenu.hidden;
      if (viewMenu.hidden) return;
      const r = menuAnchor(viewBtn);
      viewMenu.style.top = `${r.bottom + 8}px`;
      viewMenu.style.left = `${Math.max(8, Math.min(innerWidth - 268, r.left))}px`;
    };
    addEventListener("pointerdown", (e) => {
      if (!viewMenu.hidden && !viewBox.contains(e.target as Node) && !viewMenu.contains(e.target as Node)) viewMenu.hidden = true;
    });
    viewBox.append(viewBtn);
    this.viewMenu = viewMenu;
    // the craft flown: a menu of the fleet — each craft, what it is doing (flown, docked, how far), [ ]
    const craftBox = h("div", "fl-viewbox");
    const craftBtn = h("button", "fl-tools fl-viewbtn fl-craftbtn") as HTMLButtonElement;
    craftBtn.dataset.testid = "tb-craft-btn";
    const craftName = h("span", "fl-viewname", "");
    craftBtn.append(icon("ship"), craftName, icon("chevron", "fl-ic fl-caret"));
    craftBtn.title = t("The craft flown ([ ]): the Ranger, the Lander, the Endurance");
    this.missionEls.craftName = craftName;
    const craftMenu = h("div", "fl-menu fl-craftmenu");
    craftMenu.hidden = true;
    const fillCraft = () => {
      // (the drone flown: its models — the menu of what it can be, not the fleet's aircraft and spacecraft; 13 Dec 2026, Sam)
      const dm = fleet.active === "drone" ? (act.droneModel?.() ?? null) : null;
      if (dm) {
        craftMenu.replaceChildren(h("div", "fl-menu-h", t("Drone · [ ] in turn")));
        for (const id of DRONE_PRESET_IDS) {
          const b = h("button", "fl-menu-i") as HTMLButtonElement;
          b.dataset.testid = `tb-drone-${id}`;
          const state = id === dm ? t("flown") : t("fly it: relaunched");
          b.append(h("b", "", t(DRONE_PRESET_TEXT[id].label)), h("span", "", `${Math.round(presetOf(id).mass * 1000)} g · ${state}`));
          b.classList.toggle("on", id === dm);
          b.onclick = () => {
            if (id !== dm) act.droneModelSet?.(id);
            craftMenu.hidden = true;
          };
          craftMenu.append(b);
        }
        return;
      }
      craftMenu.replaceChildren(h("div", "fl-menu-h", t("Fly · [ ] in turn")));
      const tm = this.lastTime;
      const me = fleet.activePose?.();
      for (const id of VESSEL_IDS) {
        const V = VESSELS[id];
        const b = h("button", "fl-menu-i") as HTMLButtonElement;
        // (what it does now: flown, docked to the flown one, docked elsewhere, coasting — how far)
        const mine = fleet.flownAssembly();
        const p = Number.isFinite(tm) ? fleet.pose(id, tm) : null;
        const far = p && me ? Math.hypot(p.X[0] - me.X[0], p.X[1] - me.X[1], p.X[2] - me.X[2]) * M_METRES : NaN;
        const dist = !Number.isFinite(far)
          ? ""
          : far < 1000
            ? `${far.toFixed(0)} m`
            : `${(far / 1000).toLocaleString(numLocale(), { maximumFractionDigits: far < 1e5 ? 1 : 0 })} km`;
        const docked = fleet.links
          .filter((l) => l.a === id || l.b === id)
          .map((l) => (l.a === id ? l.b : l.a))
          .map((o) => (o === "iss" ? "ISS" : VESSELS[o as VesselId].name));
        const state =
          id === fleet.active
            ? t("flown")
            : mine.includes(id)
              ? t("docked to it")
              : docked.length
                ? `${tf("docked to the {0}", docked.join(", "))}${dist ? ` · ${dist}` : ""}`
                : `${t("coasting")}${dist ? ` · ${dist}` : ""}`;
        b.append(h("b", "", V.name), h("span", "", `${Math.round(V.mass / 1e3)} t · ${state}`));
        b.classList.toggle("on", id === fleet.active);
        b.onclick = () => {
          act.vessel(id);
          craftMenu.hidden = true;
        };
        craftMenu.append(b);
      }
    };
    craftBtn.onclick = () => {
      craftMenu.hidden = !craftMenu.hidden;
      if (craftMenu.hidden) return;
      fillCraft();
      const r = menuAnchor(craftBtn);
      craftMenu.style.top = `${r.bottom + 8}px`;
      craftMenu.style.left = `${Math.max(8, Math.min(innerWidth - 268, r.left))}px`;
    };
    addEventListener("pointerdown", (e) => {
      if (!craftMenu.hidden && !craftBox.contains(e.target as Node) && !craftMenu.contains(e.target as Node)) craftMenu.hidden = true;
    });
    craftBox.append(craftBtn);
    this.craftMenu = craftMenu;
    // (the ship's groups, in the top bar: the place, the weather, the eclipses, the sound, the music and the
    // tools are the bar's own actions, in every mode)
    this.bar.modes.append(
      chip(
        "hudk",
        t("The HUD"),
        t("The ship's HUD: Atmosphere, Space or Approach, chosen by the flight — click: the next, or automatic (⇧²)"),
        () => act.hudKind?.(),
      ),
      chip("sas", t("Stability assist"), t("Holds the attitude, damps any rotation — click to toggle"), () => act.sas()),
      chip("hold", t("Attitude hold"), t("The direction the nose is held along — click to release it"), () => {
        const hd = this.lastInfo?.hold;
        if (hd && hd !== "none") act.hold(hd);
      }),
      chip("auto", t("Autopilot"), t("What the autopilot flies — click to hand the controls back"), () => {
        const a = this.lastInfo?.auto;
        if (a && a !== "none") act.auto(a);
      }),
      // (Sam's M1, PLAN-MENU-HAUT MH4: an aircraft's own chips — the keys' actions, lit as engaged —; the spacecraft's
      //  HUD kind, SAS, hold, autopilot and relativistic clocks are not shown on an aircraft)
      chip("ap", "AP", t("The autopilot: the heading and altitude holds — click to engage or release (')"), () =>
        act.key?.("jetSystem", "ap"),
      ),
      chip("athr", "A/THR", t("The autothrottle: the speed held — click to engage or release (⇧')"), () => act.key?.("jetSystem", "athr")),
      chip("gear", t("GEAR"), t("The landing gear: down or up (G)"), () => act.key?.("gear")),
      chip("nav", "NAV", t("The flight plan's guidance: the route flown — click to engage or release (⇧M)"), () =>
        act.key?.("jetSystem", "nav"),
      ),
    );
    this.bar.clocks.append(
      clock("tau", t("Ship τ"), t("Proper time on the ship since you took the controls")),
      clock("t", t("Far t"), t("Coordinate time: the clocks of distant observers")),
      clock("ratio", "τ / t", t("Time dilation: how fast the ship's clock runs")),
      clock(
        "lost",
        t("Earth +"),
        t(
          "Time gained by the far-away clocks — the Earth's, through the wormhole — over the ship's since you took the controls: t − τ (the two mouths assumed in step)",
        ),
      ),
    );
    // UX-1: viewBox removed from topbar (duplicates invariant btn-camera in topBar.invariantSlot).
    this.bar.acts.append(craftBox, planBtn, pathBtn, dens);
    // (the least used of them, the top bar's ⋯ menu takes first: the clocks, the path, then the craft)
    this.barPieces.push(
      { id: "tb-path", el: pathBtn, label: pathBtn.title, prio: 8, key: "⇧Y", control: pathBtn },
      { id: "tb-craft", el: craftBox, label: craftBtn.title, prio: 7, key: "[ · ]", control: craftBtn },
      // (the HUD's density and the planner too, last of them: a phone upright has no room for them — Sam's M8)
      { id: "tb-density", el: dens, label: dens.title, prio: 6, control: dens },
      { id: "tb-plan", el: planBtn, label: planBtn.title, prio: 4, control: planBtn },
    );
    // (the chips too go into ⋯ when the window is narrow — a phone's one row, Sam's M8 —, the least needed first; their
    //  own label in the menu, a click there their click)
    //  (an aircraft's: the orbital planner, at 4, before them — NAV, then A/THR, then AP and the gear last)
    const chipPrio: Record<string, number> = { hudk: 6, hold: 5, auto: 3, sas: 3, nav: 3, athr: 2, ap: 1, gear: 1 };
    for (const [k, prio] of Object.entries(chipPrio)) {
      const c = this.missionEls[k]!;
      this.barPieces.push({ id: `tb-chip-${k}`, el: c, label: c.dataset.label ?? k, prio, control: c });
    }
    void viewBox;
    void viewBtn;

    // ---- target: its name (the ball's target mark) and range; the rest as tiles
    this.target.append(panelHead(this.target, "target", t("Target")).head);
    const tile = (box: HTMLElement, els: Record<string, HTMLElement>, k: string, label: string, wide = false) => {
      const t = h("div", `fl-tile${wide ? " wide" : ""}`);
      t.append(h("span", "", label));
      const v = h("b");
      t.append(v);
      if (ROW_TIPS[k]) (t.dataset.tip = ROW_TIPS[k]), (t.dataset.label = label);
      els[k] = v;
      box.append(t);
    };
    {
      const nameRow = h("div", "fl-tname");
      const mark = glyphSvg("target", COL.target!);
      const nm = h("b");
      const range = h("em", "fl-trange");
      range.dataset.tip = ROW_TIPS.dist!;
      range.dataset.label = t("Range");
      nameRow.append(mark, nm, range);
      this.targetEls.name = nm;
      this.targetEls.dist = range;
      this.target.append(nameRow);
      const tiles = h("div", "fl-tiles");
      tile(tiles, this.targetEls, "rate", t("Range rate"));
      tile(tiles, this.targetEls, "ca", t("Closest"));
      tile(tiles, this.targetEls, "alt", t("Radar alt."), true);
      tile(tiles, this.targetEls, "vv", t("Vertical"));
      tile(tiles, this.targetEls, "vh", t("Ground"));
      tile(tiles, this.targetEls, "twr", t("Thrust / weight"), true);
      tile(tiles, this.targetEls, "light", t("Light received"), true);
      this.target.append(tiles, this.tgtCanvas);
      nameRow.classList.add("fl-legacy");
      tiles.classList.add("fl-legacy");
    }

    // ---- the Ranger: its status and sphere, its orbit as tiles
    {
      const stHead = h("div", "fl-sthead");
      const soi = h("span", "fl-stsoi");
      soi.dataset.tip = ROW_TIPS.soi!;
      soi.dataset.label = t("Sphere of influence");
      stHead.append(this.stBadge, soi);
      this.stEls.soi = soi;
      const tiles = h("div", "fl-tiles");
      tile(tiles, this.stEls, "palt", t("Altitude"));
      tile(tiles, this.stEls, "spd", t("Speed"));
      tile(tiles, this.stEls, "pe", t("Periapsis"));
      tile(tiles, this.stEls, "ap", t("Apoapsis"));
      tile(tiles, this.stEls, "inc", t("Inclination"));
      tile(tiles, this.stEls, "ecc", t("Eccentricity"));
      tile(tiles, this.stEls, "per", t("Period"));
      tile(tiles, this.stEls, "tpe", t("To periapsis"));
      tile(tiles, this.stEls, "next", t("Next"), true);
      this.stBox.append(stHead, tiles, this.stCanvas);
      tiles.classList.add("fl-legacy");
    }
    const telBody = h("div", "fl-body");
    telBody.append(this.stBox, h("div", "fl-sub", t("Telemetry · the last minute")), this.telCanvas);
    const telHead = panelHead(this.tel, "tel", "Ranger").head;
    this.telTitle = telHead.querySelector(".fl-htext");
    this.tel.append(telHead, telBody);

    // ---- orbit: effective potential + figures
    const oh = panelHead(this.orbit, "orbit", t("Orbit · effective potential"));
    const orbitHead = oh.head;
    this.orbitHead = oh.text;
    const grid = h("div", "fl-grid");
    for (const [k, label] of [
      ["course", t("Course")],
      ["pe", t("Periapsis")],
      ["ap", t("Apoapsis")],
      ["el", "E · L"],
    ] as const) {
      const c = h("div", "fl-cell");
      const v = h("b");
      c.append(h("span", "", label), v);
      this.orbitEls[k] = v;
      grid.append(c);
    }
    // (the figures are drawn in the canvas: its corners — the panel is the plot alone)
    void orbitHead;
    void grid;
    this.orbit.append(this.veff);

    // ---- cockpit: the attitude ball, its controls on a ring around it — the attitude holds on the left
    // arc, the stability assist, the autopilots and the speed mode on the right (names on hover)
    const RING = 118,
      BALL = 88; // (the ring's radius, the ball's, CSS px)
    // (under the ball: its readout — throttle, g-load, the engine)
    const CW = 2 * RING + 44,
      CH = BALL + RING + 70,
      CX = CW / 2,
      CY = CH - BALL - 40;
    this.cockpit.style.width = `${CW}px`;
    this.cockpit.style.height = `${CH}px`;
    this.hubCard.hidden = true;
    this.hubCard.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest(".fl-hub-mode")) act.assist();
    });
    this.hubGraphBtn.dataset.testid = "assist-graph";
    this.hubGraphBtn.onclick = () => {
      this.graphOpen = !this.graphOpen;
      store.set("kerr.assist-graph", this.graphOpen ? "1" : "0");
      this.hubSig = "";
    };
    this.hubGraph.append(this.hubGraphBtn, this.hubGraphCv, this.hubGraphFix);
    // (the small graph clicked: opened large — its axes named, a legend, the reading under the pointer)
    this.hubGraphCv.dataset.testid = "assist-graph-small";
    this.hubGraphCv.title = t("Click: the graph large");
    this.hubGraphCv.onclick = () => this.openBig(true);
    this.big.hidden = true;
    this.report.hidden = true;
    this.big.dataset.testid = "assist-graph-big";
    this.big.setAttribute("role", "dialog");
    const x = h("button", "fl-gb-x", "✕") as HTMLButtonElement;
    x.type = "button";
    x.title = t("Close (Esc)");
    x.setAttribute("aria-label", t("Close"));
    x.onclick = () => this.openBig(false);
    this.bigTitle.append(h("span", "fl-htext"), x);
    this.big.append(this.bigTitle, this.bigAbout, this.bigCv);
    this.bigCv.onpointermove = (e) => {
      const r = this.bigCv.getBoundingClientRect();
      this.bigHover = { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    this.bigCv.onpointerleave = () => (this.bigHover = null);
    this.hubMode.dataset.testid = "hub-assist";
    this.hubWarp.dataset.testid = "hub-warp";
    this.hubWarp.type = "button";
    this.hubWarp.onclick = () => act.hubWarp();
    const hubControls = h("span", "fl-hub-controls");
    hubControls.append(this.hubMode, this.hubWarp);
    this.hubHead.append(this.hubTitle, hubControls);
    this.hubCard.append(this.hubHead, this.hubBody, this.hubGraph);
    this.cockpit.append(this.hubCard);
    const ringBtn = (id: string, label: string, title: string, fn: () => void, deg: number, svgBody: string, col?: string) => {
      const b = h("button", "fl-rb") as HTMLButtonElement;
      const a = (deg * Math.PI) / 180;
      b.style.left = `${CX + RING * Math.cos(a)}px`;
      b.style.top = `${CY - RING * Math.sin(a)}px`;
      b.dataset.label = label;
      b.dataset.tip = title;
      b.setAttribute("aria-label", label);
      b.dataset.testid = `ring-${id}`;
      b.dataset.side = Math.cos(a) < 0 ? "l" : "r";
      b.innerHTML = `<svg viewBox="-12 -12 24 24" style="${col ? `--c:${col}` : ""}">${svgBody}</svg>`;
      b.onclick = fn;
      this.buttons.set(id, b);
      this.cockpit.append(b);
      return b;
    };
    const HOLD_SVG: Record<string, string> = {
      prograde: '<circle r="5"/><path d="M0-5V-10M-5 0H-10M5 0H10"/>',
      retrograde: '<circle r="5"/><path d="M-3.5-3.5L3.5 3.5M3.5-3.5L-3.5 3.5M0 5V10"/>',
      radialOut: '<circle r="4.5"/><path d="M3.3-3.3L7-7M-3.3-3.3L-7-7M3.3 3.3L7 7M-3.3 3.3L-7 7"/>',
      radialIn: '<circle r="7.5"/><path d="M-5.3-5.3L-2-2M5.3-5.3L2-2M-5.3 5.3L-2 2M5.3 5.3L2 2"/>',
      normal: '<path d="M0-7L6.5 5H-6.5Z"/><circle r="1" class="f"/>',
      antinormal: '<path d="M0 7L6.5-5H-6.5Z"/><path d="M0-5V-9M-6.5-5L-9-8M6.5-5L9-8"/>',
      target: '<circle r="5"/><path d="M0-5V-9M0 5V9M-5 0H-9M5 0H9"/>',
      antiTarget: '<circle r="5"/><path d="M-3.5-3.5L3.5 3.5M3.5-3.5L-3.5 3.5M0-5V-9M0 5V9M-5 0H-9M5 0H9"/>',
      maneuver: '<path d="M0-7L7 0L0 7L-7 0Z"/><circle r="1.6" class="f"/>',
    };
    const HOLD_TIPS: Record<string, string> = {
      prograde: t("Nose along the motion — burn to speed up, raise the far side of the orbit"),
      retrograde: t("Nose against the motion — burn to slow down, lower the far side"),
      radialOut: t("Nose away from the body, across the motion — turns the orbit about the ship"),
      radialIn: t("Nose towards the body, across the motion"),
      normal: t("Nose along the orbit's normal — burn to tilt the orbit"),
      antinormal: t("Nose against the orbit's normal — tilts it the other way"),
      target: t("Nose at the target"),
      antiTarget: t("Nose away from the target"),
      maneuver: t("Nose along the next planned burn"),
    };
    HOLD_KEYS.forEach(([hold], j) => {
      ringBtn(
        hold,
        HOLD_NAMES[hold],
        HOLD_TIPS[hold] ?? tf("Points the nose {0} and holds it there", HOLD_NAMES[hold]),
        () => act.hold(hold),
        108 + j * 14.5,
        HOLD_SVG[hold] ?? "",
        COL[hold],
      );
    });
    const AUTO_SVG: Record<string, string> = {
      sas: '<circle r="6.5"/><path d="M-10 0H10M0-3V3"/>',
      roll: '<path d="M-6.5 3A7 7 0 1 1 6.5 3"/><path d="M6.5 3L8.8-.5M6.5 3L2.8 1.8"/>',
      hover: '<path d="M0-9V-3.5M0 3.5V9M-9 0H-3.5M3.5 0H9"/><circle r="1.7" class="f"/>',
      circularize: '<circle r="7"/><circle cx="7" r="1.8" class="f"/>',
      approach: '<path d="M-9 0H2.5M-.5-3.5L3 0L-.5 3.5"/><circle cx="7.5" r="2" class="f"/>',
      orbit: '<circle r="2.6" class="f"/><ellipse rx="9.5" ry="4.6"/><circle cx="9.5" r="1.6" class="f"/>',
      land: '<path d="M0-8V3M-3.5-.5L0 3L3.5-.5M-8 7.5H8"/>',
      takeoff: '<path d="M0 5V-7M-3.5-3.5L0-7L3.5-3.5M-8 8H8"/>',
      entry: '<path d="M-8-7Q-2-6 1 0T4 8M-8 8H8"/><circle cx="1" cy="0" r="2.2" class="f"/>',
      dock: '<rect x="1.5" y="-5" width="7" height="10" rx="1"/><circle cx="5" r="2"/><path d="M-9 0H-1.5M-4.5-3L-1.5 0L-4.5 3"/>',
      speedMode: '<path d="M-8 4A8 8 0 0 1 8 4"/><path d="M0 4L4.5-2.5"/><circle cy="4" r="1.4" class="f"/>',
    };
    const AUTO_TIPS: Record<string, string> = {
      hover: t("Kills the speed relative to the body and holds the place — the flight computer's Hold position"),
      circularize: t(
        "Makes the orbit circular — the cheapest way: a burn at the next apsis above the air (planned, the time sped up to it), then trimmed; after a capture, where the ship is",
      ),
      approach: t("Flies to the target and stops beside it — the flight computer's Approach the target"),
      dock: t("Docks to a free port within 3 km — on the thrusters, to the port's axis, then in along it to the capture"),
      orbit: t("Flies to the target and settles into a low circular orbit around it — the flight computer's Orbit the target"),
      land: t("Descends, kills the horizontal speed, touches down — the flight computer's Land here"),
      takeoff: t("Lifts off and climbs to orbit — the height and inclination the flight computer's LAUNCH sets (its ORBIT tab)"),
      entry: t(
        "From orbit: the deorbit burn, the guided entry (the angle of attack held, the bank flown to the site), the glide and the landing — at the chosen site, or the nearest",
      ),
    };
    this.buildStrip(AUTO_SVG, AUTO_TIPS);
    const rightIds: [string, string, string, () => void][] = [
      ["sas", t("Stability assist"), t("Holds the attitude, damps any rotation"), () => act.sas()],
      ["roll", t("Roll alignment"), t("While the nose is held, the wings stay in the orbital plane"), () => act.roll()],
      ...AUTO_KEYS.map(
        ([a2]) =>
          [a2, AUTO_NAMES[a2], AUTO_TIPS[a2] ?? tf("Autopilot: {0}", AUTO_NAMES[a2]), () => act.auto(a2)] as [
            string,
            string,
            string,
            () => void,
          ],
      ),
      [
        "speedMode",
        t("Speed: orbit"),
        t("The ball's speed and prograde — in orbit, or relative to the target (docking, rendezvous)"),
        () => act.speedMode(),
      ],
    ];
    // (spread down the ring's right side: 15° apart, closer when there are more of them)
    const stepDeg = Math.min(15, 135 / Math.max(rightIds.length - 1, 1));
    rightIds.forEach(([id, label, title, fn], j) => ringBtn(id, label, title, fn, 72 - j * stepDeg, AUTO_SVG[id] ?? ""));
    {
      const NS = "http://www.w3.org/2000/svg";
      const bez = document.createElementNS(NS, "svg");
      bez.setAttribute("class", "fl-bezel");
      bez.setAttribute("width", String(CW));
      bez.setAttribute("height", String(CH));
      const pt = (deg: number, r: number) => [CX + r * Math.cos((deg * Math.PI) / 180), CY - r * Math.sin((deg * Math.PI) / 180)];
      const arc = (d0: number, d1: number, r: number) => {
        const [x0, y0] = pt(d0, r),
          [x1, y1] = pt(d1, r);
        const sweep = d1 < d0 ? 1 : 0;
        return `M${x0} ${y0}A${r} ${r} 0 0 ${sweep} ${x1} ${y1}`;
      };
      // the two sections' bands, then their names: each path runs clockwise (up the left side, down the
      // right one), so the letters stand on the ring, their tops outwards
      bez.innerHTML = `
        <defs>
          <path id="fl-bz-l" d="${arc(222, 112, RING + 23)}"/>
          <path id="fl-bz-r" d="${arc(68, -30, RING + 23)}"/>
        </defs>
        <path class="band" d="${arc(232, 100, RING)}"/>
        <path class="band" d="${arc(80, -44, RING)}"/>
        <path class="edge" d="${arc(232, 100, RING + 17)}"/>
        <path class="edge" d="${arc(80, -44, RING + 17)}"/>
        <path class="edge" d="${arc(232, 100, RING - 17)}"/>
        <path class="edge" d="${arc(80, -44, RING - 17)}"/>
        <text><textPath href="#fl-bz-l" startOffset="50%" text-anchor="middle">ATTITUDE</textPath></text>
        <text><textPath href="#fl-bz-r" startOffset="50%" text-anchor="middle">${t("AUTOPILOT")}</textPath></text>`;
      this.cockpit.append(bez);
    }
    const ballBox = h("div", "fl-ballbox");
    ballBox.style.left = `${CX - BALL}px`;
    ballBox.style.top = `${CY - BALL}px`;
    ballBox.append(this.ball);
    this.cockpit.prepend(ballBox);
    this.cockpit.dataset.testid = "fl-navball-cluster";
    const read = h("div", "fl-bread");
    read.style.left = `${CX}px`;
    read.style.top = `${CY + BALL + 4}px`;
    const thr = h("b", "fl-thr"),
      g = h("b", "fl-g"),
      eng = h("span", "fl-eng");
    const row = h("div");
    row.append(h("i", "", t("THR")), thr, g);
    read.append(row, eng);
    this.ballRead = { thr, g, eng };
    this.cockpit.append(read);
    this.ball.title = t(
      "Attitude: sky (away from the hole) and ground, markers around the nose. Left arc: throttle (drag it) · right arc: g-load",
    );
    this.ball.addEventListener("pointerdown", (e) => this.onBall(e, true));
    this.ball.addEventListener("pointermove", (e) => this.onBall(e, false));
    this.ball.addEventListener("pointerup", () => (this.throttleDrag = false));

    // ---- the map (the camera's view: the mission bar's menu)
    const hud = this;
    this.map3d = new Map3D({
      s: this.s,
      act: this.act,
      get sel() {
        return hud.sel;
      },
      set sel(v: number) {
        hud.sel = v;
      },
      trail: () => this.trail,
      closestApproach: (i, t) => this.closestApproach(i, t),
      mapView: () => this.mapView,
      toggleMapView: () => this.toggleMapView(),
      insets: () => this.mapInsets(),
      gpu: () => this.mapGpu,
    });
    addEventListener(
      "keydown",
      (e: KeyboardEvent) => {
        // Delete: the selected node (map view or planner open). Not Backspace: it cuts every automation, everywhere (CLAUDE.md's
        // rule — before 9 Dec 2026 the map open over a plan took it for the node and the automations ran on: V10 lot 11)
        if (e.key === "Delete" && this.mapView && this.lastInfo?.plan?.nodes.length) {
          const t = e.target as HTMLElement | null;
          if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          this.act.deleteNode(Math.min(this.sel, this.lastInfo.plan.nodes.length - 1));
        }
      },
      true,
    );
    const mapHead = panelHead(this.right, "map", t("Map"));
    const mapBody = h("div", "fl-body fl-mapbody");
    // (the map's tabs: the system in 3D, the globe and the planisphere of the world the ship orbits)
    const tab = store.get("kerr.map-tab");
    if (tab === "globe" || tab === "map" || tab === "tac") this.mapTab = tab;
    this.jetMap = new JetMap(this.s);
    this.jetMap.onSelect = (id) => this.act.selectTrack?.(id);
    this.jetMap.onAssign = (m, tg) => this.act.assignTarget?.(m, tg);
    this.jetMap.onField = (a, f) => this.act.fieldAction?.(a, f);
    this.jetMap.onApproach = (a, field, arg) => this.act.approachAction?.(a, field, arg);
    this.jetMap.fieldInfo = (f) => this.act.fieldCard?.(f) ?? null;
    this.jetMap.weather = new ChartWeather(this.s, {
      days: () => daysOf(this.lastTime),
      real: () => this.mapWeather.real(),
      at: (lat, lon) => this.mapWeather.at(lat, lon),
      mosaic: () => this.mapWeather.mosaic(),
    });
    this.jetMap.onPref = () => this.act.prefChanged?.();
    this.jetMap.onPlace = (a, name, lat, lon) => this.act.placeAction?.(a, name, lat, lon);
    this.jetMap.top = () => {
      const r = this.right.querySelector(".fl-maptabs")?.getBoundingClientRect();
      return r ? r.bottom - this.right.getBoundingClientRect().top + 10 : 100;
    };
    this.ground = new GroundTrack(this.s);
    // (one map into the next: the globe and the planisphere of the Earth, zoomed to their end, the chart there; the chart, out to its end,
    // the globe — PLAN-CARTES-AAA C4)
    this.ground.onDeeper = (lat, lon) => {
      if (!this.act.jetMap?.()) return false;
      this.setMapTab("tac");
      this.jetMap.goTo(lat, lon, 800);
      return true;
    };
    this.jetMap.onWider = () => this.setMapTab("globe");
    this.ground.realWeather = () => this.mapWeather.real();
    this.ground.dayMosaic = () => this.mapWeather.mosaic();
    this.ground.realAt = (lat, lon) => this.mapWeather.at(lat, lon);
    this.ground.weatherLayer = store.get("kerr.map-weather") === "1";
    const tabs = h("div", "fl-maptabs");
    for (const [id, label, tip] of [
      ["orbit", "3D", t("The system in 3D: the orbits, the paths, the nodes")],
      [
        "globe",
        t("Globe"),
        t(
          "The world the ship orbits, as a globe: where it is over the ground, the track left and ahead (drag: turn it, double click: follow the ship)",
        ),
      ],
      ["map", t("Planisphere"), t("The world the ship orbits, flat: the ground track, the day and the night")],
      [
        "tac",
        t("Tactical"),
        t(
          "The tactical map about the craft: its trace and the path ahead, the flight plan, the airfields, the radar's picture (wheel: the range; click: select a track)",
        ),
      ],
    ] as const) {
      const b = h("button") as HTMLButtonElement;
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${MAP_ICON[id]}</svg>`;
      b.append(h("span", "", label));
      b.dataset.label = label;
      b.setAttribute("aria-label", label);
      b.dataset.tip = tip;
      b.dataset.testid = `map-tab-${id}`;
      b.onclick = () => this.setMapTab(id);
      this.tabBtns[id] = b;
      tabs.append(b);
    }
    // (the weather's layer on the globe's flat map — PLAN-METEO W2b: the zones, the wind, the sites' symbols)
    const wx = h("button", "fl-mapwx") as HTMLButtonElement;
    wx.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${MAP_ICON.weather}</svg>`;
    wx.append(h("span", "", t("Weather")));
    wx.dataset.label = t("Weather");
    wx.setAttribute("aria-label", t("Weather"));
    wx.dataset.testid = "map-weather";
    wx.dataset.tip = t("The weather on the planisphere: the wind, the zones of rain, storm and fog, each site's flight category");
    const syncWx = () => {
      const on = this.mapBody?.classList.contains("tac") ? this.jetMap.state().layers.weather : this.ground.weatherLayer;
      wx.classList.toggle("on", on);
      wx.setAttribute("aria-pressed", String(on));
    };
    wx.onclick = () => {
      // (on the chart: its own layer)
      if (this.mapBody?.classList.contains("tac")) {
        this.jetMap.setLayer("weather", !this.jetMap.state().layers.weather);
        return syncWx();
      }
      this.ground.weatherLayer = !this.ground.weatherLayer;
      store.set("kerr.map-weather", this.ground.weatherLayer ? "1" : "0");
      // (seen on the planisphere: shown there)
      if (this.ground.weatherLayer && this.mapTab !== "map") this.setMapTab("map");
      syncWx();
      this.ground.redraw?.();
    };
    syncWx();
    this.syncWx = syncWx;
    this.jetMap.onLayers = syncWx;
    // (the whole screen, from any of the maps: M's)
    const big = h("button", "fl-mapbig") as HTMLButtonElement;
    big.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${MAP_ICON.full}</svg>`;
    big.dataset.testid = "map-full";
    big.dataset.label = t("Full screen");
    big.dataset.tip = tr({ fr: "La carte sur tout l'écran, et retour (M)", en: "The map over the whole screen, and back (M)" });
    big.setAttribute("aria-label", t("Full screen"));
    big.onclick = () => this.toggleMapView();
    // (the tablet — the flight computer, the charts, the telemetry … —: beside the maps on demand; at first a spacecraft's, whose orbits
    // it computes, not an aircraft's)
    const tab2 = h("button", "fl-maptablet") as HTMLButtonElement;
    tab2.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${MAP_ICON.tablet}</svg>`;
    tab2.append(h("span", "", tr({ fr: "Tablette", en: "Tablet" })));
    tab2.dataset.testid = "map-tablet";
    tab2.dataset.tip = tr({
      fr: "L'ordinateur de vol, les systèmes, la télémétrie, les fiches d'approche",
      en: "The flight computer, the systems, the telemetry, the approach charts",
    });
    tab2.setAttribute("aria-label", tr({ fr: "Tablette", en: "Tablet" }));
    tab2.onclick = () => {
      store.set(this.tabletKey(), this.root.classList.contains("tab-off") ? "1" : "0");
      this.syncTablet();
    };
    this.tabletBtn = tab2;
    tabs.append(wx, tab2, big);
    mapBody.append(tabs, this.map3d.bar, this.map3d.stage, this.ground.stage, this.jetMap.stage);
    // (the panel's size: its top-left corner dragged — kept — PLAN-RADAR-AAA RD15)
    const grip = h("div", "fl-grip");
    grip.dataset.testid = "map-grip";
    grip.dataset.tip = t("Drag: the map's size");
    this.right.append(grip);
    const applySize = (w: number, hh: number) => {
      const W = Math.round(Math.min(Math.max(w, 220), innerWidth * 0.7)),
        H = Math.round(Math.min(Math.max(hh, 180), innerHeight * 0.75));
      this.right.style.setProperty("--map-w", `${W}px`);
      this.right.style.setProperty("--map-h", `${H}px`);
      return [W, H];
    };
    const size = (store.get("kerr.map-size") ?? "").split("x").map(Number);
    if (size.length === 2 && size.every((x) => Number.isFinite(x) && x > 0)) applySize(size[0]!, size[1]!);
    grip.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      grip.setPointerCapture(e.pointerId);
      const r = this.right.getBoundingClientRect();
      const st = this.jetMap.stage.getBoundingClientRect();
      const x0 = e.clientX,
        y0 = e.clientY;
      const w0 = r.width,
        h0 = st.height || r.height * 0.8;
      const move = (ev: PointerEvent) => {
        applySize(w0 + (x0 - ev.clientX), h0 + (y0 - ev.clientY));
        this.drawnAt.map = -1e9;
      };
      const up = (ev: PointerEvent) => {
        grip.releasePointerCapture(ev.pointerId);
        grip.removeEventListener("pointermove", move);
        grip.removeEventListener("pointerup", up);
        const [W, H] = applySize(w0 + (x0 - ev.clientX), h0 + (y0 - ev.clientY));
        store.set("kerr.map-size", `${W}x${H}`);
      };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("pointerup", up);
    });
    this.mapBody = mapBody;
    this.right.append(mapHead.head, mapBody);
    wm.attach({ id: "flight-hud", el: this.right, noDrag: true, noResize: true, lazyPosition: true });
    this.setMapTab(this.mapTab);

    // the spectator's banner
    const follow = h("button", "fl-tools fl-spect-b") as HTMLButtonElement;
    follow.dataset.testid = "spect-follow";
    follow.onclick = () => act.spectatorFollow(!this.spectating?.follow);
    const back = h("button", "fl-tools fl-spect-b") as HTMLButtonElement;
    back.textContent = t("Back to the ship");
    back.dataset.testid = "spect-back";
    back.onclick = () => act.spectator();
    // (away to a body: the spectator free, around it)
    const go = h("select", "fl-spect-go") as HTMLSelectElement;
    go.dataset.testid = "spect-goto";
    go.title = t("Go to a body: the camera around it, the ship flying on");
    const opt = (v: string, label: string, parent: HTMLElement) => {
      const o = h("option", "", label) as HTMLOptionElement;
      o.value = v;
      parent.append(o);
    };
    opt("", t("Go to…"), go);
    const ours = h("optgroup") as HTMLOptGroupElement;
    ours.label = t("Solar system");
    for (const b of [
      "sun",
      "mercury",
      "venus",
      "earth",
      "moon",
      "mars",
      "jupiter",
      "saturn",
      "uranus",
      "neptune",
      "pluto",
      "iss",
      "wormhole",
    ])
      opt(b, BODY_NAMES[b as Target] ?? b, ours);
    const theirs = h("optgroup") as HTMLOptGroupElement;
    theirs.label = t("Gargantua's system");
    for (const b of ["hole", "miller", "mann", "edmunds"]) opt(b, BODY_NAMES[b as Target] ?? b, theirs);
    go.append(ours, theirs);
    go.onchange = () => {
      if (go.value) act.spectatorGoTo(go.value as Target);
      go.value = "";
    };
    this.spectBar.append(h("b", "", t("Spectator")), this.spectText, go, follow, back);
    this.spectBar.hidden = true;
    this.root.append(
      this.spectBar,
      this.warn,
      this.airData,
      this.big,
      this.report,
      this.dock,
      this.target,
      this.tel,
      this.orbit,
      this.cockpit,
      this.right,
      this.strip,
    );
    this.menus.append(this.viewMenu!, this.craftMenu!);
    this.ground.insets = () => this.mapInsets();
    this.ground.gpuSource = () => this.mapGpu;
    this.dock.hidden = true;
    document.body.append(this.hud, this.root, this.menus);
    this.initTips();
    this.show(false);
  }

  /**
   * The HUD's tooltips: a name and what it does, shown by whatever the pointer rests on (data-tip, or a
   * title — taken over, so the browser's own does not show too). No keys: the help lists them.
   */
  private initTips() {
    const tip = h("div", "fl-tip");
    tip.hidden = true;
    document.body.append(tip);
    let at: HTMLElement | null = null;
    let timer = 0;
    const show = (el: HTMLElement, rect?: DOMRect) => {
      if (el.title) {
        const t = el.title;
        el.removeAttribute("title");
        const k = t.indexOf(": ");
        if (!el.dataset.label && k > 0 && k < 32) (el.dataset.label = t.slice(0, k)), (el.dataset.tip = t.slice(k + 2));
        else el.dataset.tip = t;
      }
      const label = el.dataset.label ?? "";
      const text = el.dataset.tip ?? "";
      tip.replaceChildren();
      if (label) tip.append(h("b", "", label));
      if (text) tip.append(h("span", "", text));
      if (el.dataset.why) tip.append(h("em", "", el.dataset.why));
      tip.hidden = false;
      const r = rect ?? el.getBoundingClientRect();
      const t = tip.getBoundingClientRect();
      const below = r.top < 140;
      tip.style.left = `${Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2))}px`;
      tip.style.top = `${below ? r.bottom + 10 : r.top - t.height - 10}px`;
      tip.classList.add("show");
    };
    const hide = () => {
      clearTimeout(timer);
      at = null;
      tip.classList.remove("show");
      tip.hidden = true;
    };
    const within = (e: Event) => {
      const el = (e.target as HTMLElement | null)?.closest?.("[data-tip],[title]") as HTMLElement | null;
      if (el?.classList.contains("fl-instr")) return null; // (its regions: below)
      return el && (this.root.contains(el) || this.viewMenu?.contains(el) || this.craftMenu?.contains(el)) ? el : null;
    };
    // the instruments (canvases): a tooltip per region under the pointer
    for (const c of [this.tgtCanvas, this.stCanvas]) {
      let cur = "";
      c.addEventListener("pointermove", (e) => {
        const r = c.getBoundingClientRect();
        const x = e.clientX - r.left,
          y = e.clientY - r.top;
        const reg = (this.regions.get(c) ?? []).find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
        const key = reg ? reg.label : "";
        if (key === cur) return;
        cur = key;
        hide();
        if (!reg) return;
        c.dataset.label = reg.label;
        c.dataset.tip = reg.tip;
        timer = window.setTimeout(() => cur === key && show(c, new DOMRect(r.left + reg.x, r.top + reg.y, reg.w, reg.h)), 250);
      });
      c.addEventListener("pointerleave", () => ((cur = ""), hide()));
    }
    addEventListener("pointerover", (e) => {
      const el = within(e);
      if (el === at) return;
      hide();
      if (!el) return;
      at = el;
      timer = window.setTimeout(() => at === el && show(el), 280);
    });
    addEventListener("pointerdown", hide);
    addEventListener("scroll", hide, true);
  }

  /** UX-3: Show or hide the 3D attitude ball (navball) cluster per settings.showNavball. */
  setNavballVisible(on: boolean) {
    if (this.cockpit.hidden !== !on) this.cockpit.hidden = !on;
  }

  show(on: boolean) {
    this.visible = on;
    if (on) this.drawn = false;
    this.root.hidden = !on;
    this.hud.hidden = !on;
    // (a menu left open closes with the HUD shown or hidden: its craft or view may be another's)
    this.viewMenu!.hidden = this.craftMenu!.hidden = true;
    document.body.classList.toggle("piloting", on);
    this.applyDensity();
    if (!on) (this.trail = []), (this.samples = []), (this.start = null);
  }

  /**
   * The orbit around the body of the sphere of influence, to scale: scale rings, the orbit glowing —
   * bright ahead of the ship, fading behind —, a direction arrow and a tick every twelfth of the period,
   * the body a shaded sphere in its colour, the apsides flagged with their heights, the ship a gold
   * chevron along its motion; a suborbital path: the impact marked where it meets the ground.
   */
  private drawKepler(ctx: CanvasRenderingContext2D, cw: number, ch: number, st: RangerStatus) {
    const o = st.orbit!;
    const dpr = devicePixelRatio;
    const S = (v: number) => v * dpr;
    const R = o.radiusKm; // the body's radius [km]
    const e = o.ecc;
    const bound = e < 1 && Number.isFinite(o.apKm);
    const a = Math.abs(o.aKm);
    const rp = a * Math.abs(1 - e);
    const reach = bound ? a * (1 + e) : Math.max(4 * rp, 3 * R);
    const width = bound ? 2 * a : reach + rp;
    const k = Math.min((cw - S(36)) / width, (ch - S(20)) / (2 * (bound ? a * Math.sqrt(1 - e * e) : reach)), (ch / 2 - S(10)) / R);
    const cx = bound ? cw / 2 + a * e * k : cw / 2 + ((reach - rp) / 2) * k,
      cy = ch / 2;
    // (degenerate elements — resting on the ground, a radial fall —: nothing to draw)
    if (!(Number.isFinite(k) && k > 0 && Number.isFinite(cx) && R > 0)) return;
    const col = OUR_COLOURS[st.soi] ?? "124, 214, 255";
    const p = a * Math.abs(1 - e * e);
    const at = (nu: number) => {
      const r = p / (1 + e * Math.cos(nu));
      return [cx + r * Math.cos(nu) * k, cy - r * Math.sin(nu) * k, r] as const;
    };
    // scale rings round the body (its radius × 2, × 4 … while they fit)
    ctx.strokeStyle = "rgba(124, 214, 255, 0.07)";
    ctx.lineWidth = S(1);
    for (let m = 2; R * m * k < Math.max(cw, ch); m *= 2) {
      ctx.beginPath();
      ctx.arc(cx, cy, R * m * k, 0, 2 * Math.PI);
      ctx.stroke();
    }
    // the ship's true anomaly (from the time to periapsis: the mean anomaly)
    const nuMax = bound ? Math.PI : Math.acos(Math.max(-1, Math.min(1, (p / reach - 1) / e)));
    let nuShip = NaN;
    if (bound && Number.isFinite(o.period)) {
      const M = 2 * Math.PI * (1 - o.tPe / o.period);
      let E = M;
      for (let j = 0; j < 12; j++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      nuShip = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
    } else if (!bound && Number.isFinite(o.tPe)) nuShip = o.tPe > 0 ? -0.6 * nuMax : 0.6 * nuMax;
    const hot = st.status === "suborbital";
    const tone = st.status === "orbit" ? "111, 227, 161" : hot ? "255, 179, 92" : "124, 214, 255";
    // the orbit: segments whose brightness falls off behind the ship (ahead: bright)
    const N = 240;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // (its glow: the whole path once, wide and faint, under the segments)
    ctx.strokeStyle = `rgba(${tone}, 0.12)`;
    ctx.lineWidth = S(6);
    ctx.beginPath();
    let pen = false;
    for (let j = 0; j <= N; j++) {
      const [x, y, r] = at(-nuMax + (2 * nuMax * j) / N);
      if (!(r > 0) || r > 1.01 * reach) {
        pen = false;
        continue;
      }
      if (pen) ctx.lineTo(x, y);
      else ctx.moveTo(x, y), (pen = true);
    }
    ctx.stroke();
    for (let j = 0; j < N; j++) {
      const n0 = -nuMax + (2 * nuMax * j) / N,
        n1 = -nuMax + (2 * nuMax * (j + 1)) / N;
      const [x0, y0, r0] = at(n0),
        [x1, y1] = at(n1);
      if (!(r0 > 0) || r0 > 1.01 * reach) continue;
      let ahead = 1;
      if (Number.isFinite(nuShip)) {
        const d = bound ? (((n0 - nuShip) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) : n0 - nuShip;
        ahead = bound ? 1 - 0.75 * (d / (2 * Math.PI)) : d >= 0 ? 1 : 0.3;
      }
      ctx.strokeStyle = `rgba(${tone}, ${(0.25 + 0.75 * ahead).toFixed(3)})`;
      ctx.lineWidth = S(1 + 1.2 * ahead);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    // a tick every twelfth of the period (equal times, crowding at apoapsis)
    if (bound) {
      ctx.fillStyle = `rgba(${tone}, 0.8)`;
      for (let j = 0; j < 12; j++) {
        const M = (2 * Math.PI * j) / 12;
        let E = M;
        for (let q = 0; q < 10; q++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
        const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
        const [x, y] = at(nu);
        ctx.beginPath();
        ctx.arc(x, y, S(1.3), 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    // the body: a shaded sphere in its colour, its glow
    const Rb = Math.max(R * k, S(3));
    const glow = ctx.createRadialGradient(cx, cy, Rb * 0.9, cx, cy, Rb * 1.5);
    glow.addColorStop(0, `rgba(${col}, 0.28)`);
    glow.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, Rb * 1.5, 0, 2 * Math.PI);
    ctx.fill();
    const shade = ctx.createRadialGradient(cx - Rb * 0.35, cy - Rb * 0.35, Rb * 0.1, cx, cy, Rb);
    shade.addColorStop(0, `rgba(${col}, 0.95)`);
    shade.addColorStop(0.7, `rgba(${col}, 0.45)`);
    shade.addColorStop(1, "rgba(10, 16, 28, 0.9)");
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(cx, cy, Rb, 0, 2 * Math.PI);
    ctx.fill();
    // the impact: where the path meets the ground (the ground holds |ν| < νᵢ round the periapsis: moving
    // on, the ship meets it at −νᵢ)
    if (o.peKm < 0 && e > 0) {
      const nuI = Math.acos(Math.max(-1, Math.min(1, (p / R - 1) / e)));
      const [x, y] = at(-nuI);
      ctx.strokeStyle = "#ff5a46";
      ctx.lineWidth = S(2);
      ctx.beginPath();
      ctx.moveTo(x - S(4), y - S(4));
      ctx.lineTo(x + S(4), y + S(4));
      ctx.moveTo(x + S(4), y - S(4));
      ctx.lineTo(x - S(4), y + S(4));
      ctx.stroke();
    }
    // the apsides: flags with their heights
    const km = (x: number) =>
      Math.abs(x) >= 1e5 ? `${Math.round(x / 1e3).toLocaleString(numLocale())}k` : Math.round(x).toLocaleString(numLocale());
    const flag = (x: number, y: number, txt: string, left: boolean) => {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(x, y - S(3));
      ctx.lineTo(x + S(3), y);
      ctx.lineTo(x, y + S(3));
      ctx.lineTo(x - S(3), y);
      ctx.fill();
      ctx.font = `700 ${S(10)}px ${FONT}`;
      ctx.textAlign = left ? "right" : "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(230, 238, 249, 0.85)";
      ctx.fillText(txt, x + (left ? -S(6) : S(6)), y - S(8));
      ctx.textBaseline = "alphabetic";
    };
    // (where the orbit is lowest and highest over the ground: on the Earth's ellipsoid, not always its apsides)
    if (o.peKm >= 0) flag(...(at(o.peNu).slice(0, 2) as [number, number]), `Pe ${km(o.peKm)}`, false);
    if (bound) flag(...(at(o.apNu).slice(0, 2) as [number, number]), `Ap ${km(o.apKm)}`, true);
    // the ship: a gold chevron along its motion, a direction arrow a little ahead
    if (Number.isFinite(nuShip)) {
      const [x, y] = at(nuShip),
        [x2, y2] = at(nuShip + 0.02);
      const ang = Math.atan2(y2 - y, x2 - x);
      halo(ctx, x, y, S(11), "255, 200, 90", 0.5);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = "#ffc85a";
      ctx.beginPath();
      ctx.moveTo(S(6), 0);
      ctx.lineTo(S(-4), S(-4.5));
      ctx.lineTo(S(-1.5), 0);
      ctx.lineTo(S(-4), S(4.5));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      const [xa, ya] = at(nuShip + (bound ? 0.9 : 0.25)),
        [xb, yb] = at(nuShip + (bound ? 0.92 : 0.26));
      const aa = Math.atan2(yb - ya, xb - xa);
      ctx.save();
      ctx.translate(xa, ya);
      ctx.rotate(aa);
      ctx.strokeStyle = `rgba(${tone}, 0.95)`;
      ctx.lineWidth = S(1.6);
      ctx.beginPath();
      ctx.moveTo(S(-3), S(-3.5));
      ctx.lineTo(S(2), 0);
      ctx.lineTo(S(-3), S(3.5));
      ctx.stroke();
      ctx.restore();
    }
  }

  /** The Ranger's status block (telemetry panel). */
  private drawStatus(st: RangerStatus | null) {
    this.stBox.hidden = !st || !this.s.rangerStatus;
    if (!st || this.stBox.hidden) return;
    const km = (x: number) =>
      !Number.isFinite(x)
        ? "∞"
        : Math.abs(x) >= 1e7
          ? `${(x / 1.495978707e8).toFixed(3)} ${auU()}`
          : Math.abs(x) >= 1e4
            ? `${Math.round(x).toLocaleString("en").replace(/,/g, " ")} km`
            : `${x.toFixed(1)} km`;
    const ms = (v: number) => (!Number.isFinite(v) ? "—" : Math.abs(v) >= 1e4 ? `${(v / 1e3).toFixed(2)} km/s` : `${v.toFixed(1)} m/s`);
    this.stBadge.textContent = t(st.label);
    this.stBadge.dataset.status = st.status;
    const E = this.stEls,
      o = st.orbit;
    E.soi!.textContent = tf("around {0}", st.soiName);
    E.palt!.textContent = st.kerr ? `r ${st.kerr.r.toFixed(3)} M` : km(st.altKm);
    E.spd!.textContent = ms(st.speed);
    E.spd!.parentElement!.dataset.sub = `${st.vVert >= 0 ? "▲" : "▼"} ${ms(Math.abs(st.vVert))}`;
    E.spd!.parentElement!.dataset.own = "1";
    E.pe!.textContent = o ? km(o.peKm) : st.kerr ? `E ${st.kerr.E.toFixed(4)}` : "—";
    E.ap!.textContent = o ? km(o.apKm) : "—";
    E.inc!.textContent = o ? `${o.incDeg.toFixed(1)}°` : "—";
    E.ecc!.textContent = o ? o.ecc.toFixed(3) : "—";
    E.per!.textContent = o && Number.isFinite(o.period) ? fmtS(o.period) : "—";
    E.tpe!.textContent = o && Number.isFinite(o.tPe) ? fmtS(o.tPe) : "—";
    const n = st.next;
    E.next!.textContent = n
      ? `${n.kind === "exit" ? tf("exits {0}", n.name) : n.kind === "enter" ? tf("enters {0}", n.name) : n.kind === "impact" ? tf("IMPACT {0}", n.name) : t("mouth")} · ${fmtS(n.inS)}`
      : "—";
    E.next!.className = n?.kind === "impact" ? "closing" : "";
  }

  /** 0 full · 1 minimal · 2 clean (not remembered: for an automation) */
  setDensity(d: number) {
    this.density = Math.min(2, Math.max(0, Math.round(d)));
    this.applyDensity();
  }

  cycleDensity() {
    this.density = (this.density + 1) % 3;
    store.set("kerr.hud-density", String(this.density));
    this.applyDensity();
    return [t("Full HUD"), t("Minimal HUD"), t("Clean view")][this.density]!;
  }

  private applyDensity() {
    this.root.dataset.density = String(this.density);
  }

  /** Called every frame while piloting. */
  /** drawn at least once since shown */
  drawn = false;
  /** the scene time of the last update (the craft menu's distances) */
  private lastTime = NaN;
  update(info: Info, time: number) {
    this.drawn = true;
    this.updateSpectator();
    // (the HUD's kind — the phase's, held a moment; or forced — and whether this view shows it whole)
    const sf = info.surface;
    const low =
      !!sf && !sf.landed && sf.alt < 300 && sf.vHor < 25 && !(info.air?.inAir && info.air.mode === "plane" && (info.air.speed ?? 0) > 60);
    // (an airless world: its powered descent below 5 km the approach's HUD — the Lander's scope, its descent panel)
    const airless = !info.air?.inAir && !!sf && !sf.landed;
    const lowAirless = airless && sf!.alt < 5000;
    this.kind = this.kinds.step(
      {
        stage: this.phase?.stage ?? null,
        mode: this.phase?.mode ?? null,
        final: !!this.runway?.()?.final,
        low: low || lowAirless,
        airless,
      },
      performance.now() / 1000,
      this.s.hudKind,
    );
    this.view = hudInView(this.s.shipMount, this.s.hudViews, !!this.spectating);
    if (this.root.dataset.view !== this.view) this.root.dataset.view = this.view;
    if (this.root.dataset.kind !== this.kind) this.root.dataset.kind = this.kind;
    // (the Shuttle's flight deck: its displays at the image's foot, the autopilot's card over the empty wall)
    this.root.classList.toggle("deck-shuttle", this.view === "bare" && this.s.vessel === "shuttle");
    // (the craft flown: the F-35's HUD without the rocket's panels — the target among the planets, the orbit's
    // potential, the attitude ball and its holds —: flighthud.css)
    // (a helicopter: the same, its own figures on the symbology — hud/helihud.ts)
    const jet = isAircraft(info.vessel) || isHeli(info.vessel) ? "jet" : "";
    // (the Ranger's nose radar on in the air — PLAN-RADAR-AAA, RD4's leftover —: its scope where the orbit's panel
    // stood, out of the space HUD: symbology.ts)
    const nose = !jet && info.radar?.name === "NOSE" && this.kind !== "space" && this.s.f35Radar !== false ? "nose" : "";
    if (this.root.dataset.craft !== (jet || nose)) {
      this.root.dataset.craft = jet || nose;
      // (the key hints stand above the radar scope: menus.css)
      document.body.classList.toggle("jet-hud", !!(jet || nose));
    }
    this.root.classList.toggle("heli", isHeli(info.vessel));
    this.lastTime = time;
    if (!this.start) this.start = { t: time, tau: info.properTime };
    this.record(info, time);
    this.ground.observe(info, time);
    this.lastInfo = info;
    const local = this.ground.localPlace();
    // (down on the Earth, the Moon or Mars: the chart — a field's runways and taxiways —; elsewhere the ground's own picture)
    if (local && !this.wasLocalGround) this.setMapTab(this.act.jetMap?.() ? "tac" : "map");
    // (the F-35 in the air: the tactical map taken once by itself — the pilot's own choice kept after)
    if ((info.vessel === "f35" || isHeli(info.vessel)) && !this.tacAuto && this.act.jetMap?.()) {
      this.tacAuto = true;
      if (this.mapTab !== "tac") this.setMapTab("tac");
    }
    this.wasLocalGround = !!local;
    const now = performance.now();
    // (the markers follow the view every frame; the instruments at their own pace — the map 20 times
    // a second, the ball 20, the plots 10: a full HUD redrawn 60 times a second cost ~6 ms a frame —,
    // one of them a frame, the most overdue: never all on the same frame, every 100 ms)
    // (full screen: the map, the strip under it — the instruments hidden, not drawn)
    const full = this.mapView;
    if (!full) cpuProf.time("HUD: markers & tapes", () => this.drawHud(info));
    // (a view the HUD does not show in — bare —: the panels its style hides — the air data, the target, the
    // telemetry, the orbit, the mini-map — not drawn either)
    const bare = this.view === "bare" && !full;
    if (!bare) this.drawAirData(info);
    this.drawDock(info);
    const tasks: [string, number, () => void][] = [];
    if (this.density < 2 && !full && !bare && !jet)
      tasks.push(["ball", 20, () => cpuProf.time("HUD: attitude ball", () => this.drawBall(info))]);
    if (full) tasks.push(["strip", 8, () => this.drawStrip(info)]);
    if (this.density === 0 || full) {
      if (!full && !bare) {
        tasks.push([
          "instr",
          15,
          () => cpuProf.time("HUD: target & Ranger", () => (this.drawTargetInstr(info), this.drawRangerInstr(info))),
        ]);
        tasks.push(["tel", 10, () => cpuProf.time("HUD: telemetry", () => this.drawTelemetry())]);
        if (!jet) tasks.push(["orbit", 10, () => cpuProf.time("HUD: orbit panel", () => this.drawPotential(info))]);
      }
      // (the full-screen map, or its animation, every frame; the ground track: the globe dragged)
      // (the F-35's cockpit — a bare view —: its tactical map drawn still)
      const tacShown = this.mapBody?.classList.contains("tac") || (this.syncMapTab(), this.mapBody?.classList.contains("tac"));
      if (bare && !(jet && tacShown)) {
        // (the mini-map's panel hidden: nothing to draw)
      } else if (tacShown) {
        // (the tactical map: ten times a second — PLAN-RADAR-AAA RD15)
        tasks.push([
          "map",
          this.mapView ? 20 : 10,
          () => cpuProf.time("HUD: tactical map", () => this.jetMap.draw(this.act.jetMap?.() ?? null)),
        ]);
      } else if (this.syncMapTab()) {
        if (this.ground.animating) cpuProf.time("HUD: ground track", () => this.ground.draw(info, time));
        else tasks.push(["map", this.mapView ? 30 : 15, () => cpuProf.time("HUD: ground track", () => this.ground.draw(info, time))]);
      } else if (this.mapView || this.map3d.eased) cpuProf.time("HUD: map", () => this.map3d.draw(info, time));
      // (the mini-map: ten times a second — its marks move a few pixels a second; a draw is ~15 ms of
      // ephemerides along the paths)
      else tasks.push(["map", 10, () => cpuProf.time("HUD: map", () => this.map3d.draw(info, time))]);
    }
    tasks.push(["text", 10, () => cpuProf.time("HUD: text panels", () => (this.drawText(info, time), this.tidyRows()))]);
    let pick: (typeof tasks)[number] | null = null,
      late = 1;
    for (const t of tasks) {
      const r = ((now - (this.drawnAt[t[0]] ?? -1e9)) * t[1]) / 1000; // (how many periods since it was drawn)
      if (r >= late) (late = r), (pick = t);
    }
    if (pick) {
      this.drawnAt[pick[0]] = now;
      pick[2]();
    }
  }

  private onBall(e: PointerEvent, down: boolean) {
    const r = this.ball.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width,
      y = (e.clientY - r.top) / r.height;
    if (down) {
      this.throttleDrag = x < 0.3;
      if (this.throttleDrag) this.ball.setPointerCapture(e.pointerId);
    }
    if (!this.throttleDrag) return;
    this.act.throttle(Math.min(1, Math.max(0, (0.93 - y) / 0.86)));
  }

  /** The ship's trail (black hole's frame, with times) and the telemetry (wall clock). */
  private trailContext = "";
  private record(i: Info, t: number) {
    const context = i.map?.context ?? (i.ref ? "ours" : "gargantua");
    if (this.trailContext !== context) {
      this.trail = [];
      this.trailContext = context;
    }
    const w = performance.now() / 1000;
    const lastS = this.samples[this.samples.length - 1];
    if (!lastS || w - lastS.w >= 0.1) {
      const gUnit = 2.99792458e8 ** 2 / (1476.625 * this.s.massSolar) / G0;
      const st = i.status;
      const si = !!st && Number.isFinite(st.altKm) && !st.kerr;
      if (this.samples.length && this.samples[this.samples.length - 1]!.si !== si) this.samples.length = 0; // (new units)
      this.samples.push({
        w,
        ts: t * M_SECONDS,
        v: i.speed,
        speed: si ? st!.speed : i.speed,
        r: si ? st!.altKm : i.region === "hole" ? i.r : NaN,
        dtau: i.dtau,
        g: i.accel * gUnit,
        si,
      });
      while (this.samples.length && w - this.samples[0]!.w > 60) this.samples.shift();
    }
    if (!i.X) return;
    const last = this.trail[this.trail.length - 1];
    if (last && (t < last.t || Math.hypot(i.X[0] - last.X[0], i.X[1] - last.X[1], i.X[2] - last.X[2]) > 30)) this.trail = [];
    const step = Math.max(0.2, (2 * Math.PI * i.r ** 1.5) / 400);
    const prev = this.trail[this.trail.length - 1];
    if (!prev || t - prev.t >= step) this.trail.push({ X: [...i.X] as V3, t });
    if (this.trail.length > 500) this.trail.shift();
  }

  // ------------------------------------------------------------------------------------ text panels
  /** The panels' rows with nothing to say, hidden (no "—" taking room). */
  private tidyRows() {
    const empty = (t: string | null) => !t || t === "—" || t === "–";
    for (const box of this.root.querySelectorAll<HTMLElement>(".fl-tiles")) {
      const tiles = [...box.querySelectorAll<HTMLElement>(".fl-tile")];
      for (const t of tiles) {
        const b = t.querySelector("b")!;
        t.hidden = empty(b.textContent);
        // (a figure with a second part — a time, a rate —: the second part under it, in small)
        const txt = b.textContent ?? "";
        const k = txt.indexOf(" · ");
        if (!t.classList.contains("wide") && k > 0 && t.dataset.split !== "no") {
          b.textContent = txt.slice(0, k);
          t.dataset.sub = txt.slice(k + 3);
        } else if (t.dataset.split !== "keep" && k < 0 && t.dataset.sub && !t.dataset.own) delete t.dataset.sub;
      }
      // (a tile left alone on its row spans it)
      const shown = tiles.filter((t) => !t.hidden);
      let col = 0;
      shown.forEach((t, j) => {
        t.classList.remove("solo");
        if (t.classList.contains("wide")) return void (col = 0);
        if (col === 0) {
          const next = shown[j + 1];
          if (!next || next.classList.contains("wide")) t.classList.add("solo");
          else col = 1;
        } else col = 0;
      });
    }
  }

  /**
   * The view's name and the craft's own group on the top bar (Sam's M1, PLAN-MENU-HAUT MH4: one group per craft): its name and its chips — an
   * aircraft's AP, A/THR, gear and NAV; a spacecraft's HUD kind, SAS, hold, autopilot and relativistic clocks; the drone none of
   * them, its name its model's. Called by the HUD's text, and each frame the drone is flown without its HUD (13 Dec 2026: the bar
   * kept the F-35's name and chips while the drone flew — the HUD, hidden for its OSD, was not drawn).
   */
  barNow(vessel: VesselId) {
    const M = this.missionEls;
    const vn = this.spectating ? t("Spectator") : (MOUNTS[this.s.shipMount as Mount]?.short ?? "");
    if (M.viewName!.textContent !== vn) M.viewName!.textContent = vn;
    const drone = vessel === "drone";
    const dm = drone ? (this.act.droneModel?.() ?? null) : null;
    const cn = dm ? t(DRONE_PRESET_TEXT[dm].label) : VESSELS[vessel].name;
    if (M.craftName!.textContent !== cn) M.craftName!.textContent = cn;
    const air = isAircraft(vessel);
    const space = isSpacecraft(vessel);
    const hide = (el: HTMLElement, h: boolean) => {
      if (el.hidden !== h) el.hidden = h;
    };
    for (const k of ["hold", "auto", "hudk", "sas"]) hide(M[k]!, !space);
    for (const k of ["ap", "athr", "gear", "nav"]) hide(M[k]!, !air);
    for (const k of ["tau", "t", "ratio", "lost"]) hide(M[k]!.parentElement!, !space);
  }

  private drawText(i: Info, time: number) {
    const s = this.s;
    const f = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : "—");
    // mission bar
    const M = this.missionEls;
    const setChip = (k: string, on: boolean, text: string) => {
      M[k]!.classList.toggle("on", on);
      (M[k]!.lastChild as HTMLElement).textContent = text;
    };
    // (a spacecraft's level of assistance named on it: manual — no SAS —, assisted, beginner; the drift held near a craft)
    setChip(
      "sas",
      i.sas,
      (i.rcsTranslate ? `${t("RCS TRANSL.")} · ` : "") +
        (i.spaceAssist === "manual"
          ? t("MANUAL")
          : i.spaceDrift
            ? t("SAS · DRIFT HELD")
            : i.spaceAssist === "assisted"
              ? t("SAS · ASSISTED")
              : i.spaceAssist === "beginner"
                ? t("SAS · BEGINNER")
                : "SAS"),
    );
    // (the HUD's kind: lit when forced, its name; automatic: dim, the phase's)
    setChip("hudk", s.hudKind !== "auto", `HUD ${hudKindName(this.kind).toUpperCase()}`);
    M.pathBtn!.classList.toggle("off", !s.pathInView);
    this.barNow(i.vessel);
    this.drawStatus(i.status ?? null);
    setChip("hold", i.hold !== "none", i.hold === "none" ? t("HOLD") : HOLD_NAMES[i.hold].toUpperCase());
    let auto = "AUTO";
    if (i.auto === "node" && i.plan?.nodes.length) {
      const n = i.plan.nodes[0]!;
      // (CIRC's own burn: named so)
      const nm = i.hub?.mode === "circularize" ? "CIRC" : t("NODE 1");
      // (our side in seconds and m/s — the scene's M and c only near the hole)
      auto = i.plan.burning
        ? `${nm} · ${t("BURN")} Δv ${fmtDvC(Math.max(0, Math.hypot(...n.dv) - i.plan.done))}`
        : `${nm} · T−${i.ref ? fmtDur(Math.max(0, n.t - time), s) : fmtShort(Math.max(0, Math.round(n.t - time)))}`;
    } else if (i.auto !== "none") {
      const phase =
        i.auto === "dock" && i.dockPhase ? dockPhaseWords(i.dockPhase) : i.dirs.burn ? (i.throttle > 0.02 ? t("BURN") : t("ALIGN")) : "RCS";
      auto = `${AUTO_NAMES[i.auto].toUpperCase()} · ${phase}${Number.isFinite(i.dv) ? ` Δv ${fmtDvC(i.dv)}` : ""}`;
    }
    setChip("auto", i.auto !== "none", auto);
    const air = isAircraft(i.vessel);
    if (air) {
      const lit = i.jet?.lit;
      setChip("ap", !!lit?.ap, "AP");
      setChip("athr", !!lit?.athr, "A/THR");
      setChip("gear", i.gear.down, i.gear.down ? t("GEAR DN") : t("GEAR UP"));
      setChip("nav", !!(i.vessel === "a320" ? lit?.nav : i.nav?.on), i.nav?.on ? `NAV · ${i.nav.name}` : "NAV");
    }
    const st = this.start ?? { t: time, tau: i.properTime };
    const dt = time - st.t,
      dtau = i.properTime - st.tau;
    M.tau!.textContent = fmtClock(dtau, s);
    M.t!.textContent = fmtClock(dt, s);
    M.ratio!.textContent = f(i.dtau, 4);
    M.lost!.textContent = fmtClock(dt - dtau, s);
    // target
    const T = this.targetEls;
    const hasTarget = Number.isFinite(i.targetDist) && i.target !== "hole";
    this.target.classList.toggle("empty", !hasTarget);
    T.name!.textContent = `${BODY_NAMES[i.target]}`;
    // (our side in km and AU — M only near the hole)
    T.dist!.textContent = Number.isFinite(i.targetDist) ? fmtDist(i.targetDist, !!i.ref, this.s) : "—";
    // (our universe: solar-system speeds, in km/s)
    const kms = (v: number) =>
      Math.abs(v) * 299792.458 >= 100 ? (Math.abs(v) * 299792.458).toFixed(0) : (Math.abs(v) * 299792.458).toFixed(2);
    T.rate!.textContent = !Number.isFinite(i.targetRate)
      ? "—"
      : i.ref
        ? `${i.targetRate >= 0 ? "▲ +" : "▼ −"}${kms(i.targetRate)} km/s`
        : `${i.targetRate >= 0 ? "▲ +" : "▼ −"}${Math.abs(i.targetRate).toFixed(3)} c`;
    T.rate!.className = i.targetRate < 0 ? "closing" : "";
    const ca = i.ref ? i.ourCa : this.closestApproach(i, time);
    // (a closest approach below the surface: an impact — or, the wormhole, a way into its throat)
    const caTxt = ca && ca.d < 0 ? (i.target === "wormhole" ? t("into the mouth") : t("impact")) : ca ? fmtDist(ca.d, !!i.ref, this.s) : "";
    T.ca!.textContent = ca ? `${caTxt} · ${ca.t > 0 ? `T−${i.ref ? fmtDur(ca.t, this.s) : fmtShort(Math.round(ca.t))}` : t("now")}` : "—";
    // the habitability guard: irradiance (bolometric, along the strongest direction) and equilibrium
    // temperature, from the planet's light probe
    const pr = i.ref ? null : i.probe;
    // in a planet's frame: the landing figures (ground-relative)
    const sf = i.surface;
    for (const k of ["alt", "vv", "vh", "twr"]) T[k]!.parentElement!.hidden = !sf;
    // our universe: the altitude above the body of the sphere of influence, and the radial speed
    if (i.ref && Number.isFinite(i.ourAlt) && !sf) {
      T.alt!.parentElement!.hidden = false;
      T.vv!.parentElement!.hidden = false;
      const km = i.ourAlt * 1.476625e8;
      T.alt!.textContent = `${km >= 1e6 ? `${(km / 1.495978707e8).toFixed(3)} ${auU()}` : `${km.toFixed(km >= 1e4 ? 0 : 1)} km`} · ${BODY_NAMES[i.ref as Target] ?? i.ref}`;
      T.vv!.textContent = `${i.ourVr >= 0 ? "▲" : "▼"} ${kms(i.ourVr)} km/s`;
      T.vv!.className = "";
    }
    if (sf) {
      // (a giant's height over its 1 bar level — its surface's own infinite: no ground)
      const lvl = ("level" in sf ? sf.level : undefined) ?? 0;
      const m = (x: number) =>
        Math.abs(x) >= 1e4 ? `${(x / 1000).toFixed(Math.abs(x) >= 1e5 ? 0 : 1)} km` : `${x.toFixed(Math.abs(x) >= 100 ? 0 : 1)} m`;
      T.alt!.textContent = sf.landed
        ? sf.pad
          ? t("on the launch pad")
          : tf("landed on {0}", BODY_NAMES[sf.body])
        : `${Number.isFinite(sf.alt) ? m(sf.alt) : `${lvl >= 0 ? "+" : "−"}${m(Math.abs(lvl))} · 1 bar`}${sf.air > 1e-6 ? ` · ${t("air")} ${sf.air < 0.01 ? sf.air.toExponential(1) : sf.air.toFixed(2)} kg/m³` : ""}`;
      T.vv!.textContent = `${sf.vVert >= 0 ? "▲" : "▼"} ${m(Math.abs(sf.vVert))}/s`;
      T.vv!.className = sf.vVert < -12 && sf.alt < 2000 ? "closing" : "";
      T.vh!.textContent = `${m(sf.vHor)}/s`;
      T.twr!.textContent = tf("{0} · local {1} g", sf.twr.toFixed(2), sf.gLocal.toFixed(2));
      T.twr!.className = sf.twr < 1 ? "closing" : "";
    }
    T.light!.parentElement!.hidden = !pr && !i.ref;
    // our universe: the Sun's light where the ship is (T_eq of an Earth-like planet, albedo 0.3)
    if (i.ref && i.X) {
      const S = solarState("sun", time).pos;
      const au = (Math.hypot(i.X[0] - S[0], i.X[1] - S[1], i.X[2] - S[2]) * M_METRES) / AU_M;
      const e = EARTH_IRRADIANCE / (au * au);
      const txt = e >= 1e3 ? `${(e / 1e3).toFixed(1)} kW/m²` : `${e.toFixed(e >= 10 ? 0 : 1)} W/m²`;
      const teq = 254.6 / Math.sqrt(au);
      T.light!.textContent = `${txt} (${(1 / (au * au)).toPrecision(2)} ⊕) · T_eq ${Math.round(teq)} K`;
      T.light!.className = teq > 330 || teq < 200 ? "closing" : "";
    }
    if (pr) {
      const e = pr.eBol;
      const txt = e >= 1e6 ? `${(e / 1e6).toFixed(1)} MW/m²` : e >= 1e3 ? `${(e / 1e3).toFixed(1)} kW/m²` : `${e.toFixed(0)} W/m²`;
      T.light!.textContent = `${txt} (${(e / EARTH_IRRADIANCE).toPrecision(2)} ⊕) · T_eq ${Math.round(pr.teq)} K`;
      T.light!.className = pr.teq > 330 || pr.teq < 200 ? "closing" : "";
    }
    // orbit figures
    const O = this.orbitEls;
    const p = i.path;
    let peri = NaN,
      apo = NaN,
      tPe = NaN,
      tAp = NaN;
    if (p && p.pts.length > 2) {
      p.pts.forEach((q, j) => {
        const r = Math.hypot(...q);
        if (!(r >= peri)) (peri = r), (tPe = (j + 1) * p.dt);
        if (!(r <= apo)) (apo = r), (tAp = (j + 1) * p.dt);
      });
      if (i.r < peri) (peri = i.r), (tPe = 0);
      if (i.r > apo) (apo = i.r), (tAp = 0);
    }
    let course = "—",
      hot = false;
    if (p) {
      const tt = p.pts.length * p.dt;
      if (p.fate === "horizon") (course = `${t("HORIZON")} T−${fmtShort(Math.round(tt))}`), (hot = true);
      else if (p.fate === "star")
        (course = `${p.hit && p.hit !== "star" ? BODY_NAMES[p.hit].toUpperCase() : t("STAR")} T−${fmtShort(Math.round(tt))}`), (hot = true);
      else if (p.fate === "wormhole") course = `${t("WORMHOLE")} T−${fmtShort(Math.round(tt))}`;
      else if (p.fate === "escape") course = i.E >= 1 ? t("ESCAPE") : t("LEAVING");
      else course = i.E < 1 ? t("BOUND ORBIT") : t("COASTING");
    }
    O.course!.textContent = course;
    O.course!.classList.toggle("hot", hot);
    O.pe!.textContent = Number.isFinite(peri) ? `${f(peri, 1)} M${tPe > 0 ? ` · T−${fmtShort(Math.round(tPe))}` : ""}` : "—";
    O.ap!.textContent =
      p?.fate === "escape"
        ? "∞"
        : Number.isFinite(apo) && p?.fate === "continues"
          ? `${f(apo, 1)} M${tAp > 0 ? ` · T−${fmtShort(Math.round(tAp))}` : ""}`
          : "—";
    O.el!.textContent = i.region === "hole" ? `${f(i.E, 4)} · ${f(i.L, 2)}` : "—";
    // around a body (ours, or a planet's frame): the Kepler figures
    const ks = i.status;
    const kepler = !!ks && !ks.kerr && ks.side !== "throat";
    if (this.orbitHead) this.orbitHead.textContent = kepler ? tf("Orbit · {0}", ks!.soiName) : t("Effective potential");
    if (ks && kepler) {
      const km = (x: number) =>
        !Number.isFinite(x)
          ? "∞"
          : Math.abs(x) >= 1e7
            ? `${(x / 1.495978707e8).toFixed(2)} ${auU()}`
            : `${Math.round(x).toLocaleString("en").replace(/,/g, " ")} km`;
      O.course!.textContent = `${t(ks.label)} · ${ks.soiName.toUpperCase()}`;
      O.course!.classList.toggle("hot", ks.status === "suborbital" && !!ks.next && ks.next.kind === "impact");
      O.pe!.textContent = ks.orbit ? `${km(ks.orbit.peKm)}${ks.orbit.tPe > 0 ? ` · T−${fmtS(ks.orbit.tPe)}` : ""}` : "—";
      O.ap!.textContent =
        ks.orbit && Number.isFinite(ks.orbit.apKm) ? `${km(ks.orbit.apKm)} · T−${fmtS(ks.orbit.tAp)}` : ks.orbit ? "∞" : "—";
      const circ = ks.orbit?.circular;
      O.el!.textContent = ks.orbit
        ? circ
          ? // (short: the panel's width — "circular 291 km ± 10.2 km (mean) · i 28.5" ran past its edge)
            `${tf("circ. {0} ± {1} km", Math.round(circ.km).toLocaleString(numLocale()), circ.swingKm.toFixed(0))} · i ${ks.orbit.incDeg.toFixed(1)}°`
          : `i ${ks.orbit.incDeg.toFixed(1)}° · e ${ks.orbit.ecc.toFixed(3)}`
        : "—";
    }
    // the alerts (hud/alerts.ts) and the master caution: three lines at most, the gravest first; the lamp lit until acknowledged
    // (Enter, or a click on the lamp). Read here, not made: the alarms' desk has them (audio/alarmdesk.ts), whatever draws them
    const alerts = alarms.alerts;
    const mc = alarms.master;
    const shown = alerts.slice(0, 3);
    const open = alerts.find((x) => x.id === this.alertOpen) ?? null;
    const sig = `${mc.lamp}|${shown.map((x) => `${x.id}:${x.level}:${mc.unacked.has(x.id)}:${x.text}`).join("|")}|${alerts.length}|${open?.id ?? ""}`;
    if (sig !== this.alertSig) {
      this.alertSig = sig;
      this.warn.replaceChildren(
        ...(mc.lamp ? [this.lamp(mc.lamp)] : []),
        ...shown.map((x) => {
          const d = h("div", `al-${x.level}${mc.unacked.has(x.id) ? " fresh" : ""}${open?.id === x.id ? " open" : ""}`, x.text);
          d.dataset.alert = x.id;
          // (its explanation: in the tooltip, and opened under the lines by a click)
          d.title = `${x.why}\n→ ${x.todo}`;
          d.onclick = () => {
            this.alertOpen = this.alertOpen === x.id ? "" : x.id;
            this.alertSig = "";
          };
          return d;
        }),
        ...(alerts.length > 3 ? [h("div", "al-more", `+${alerts.length - 3}`)] : []),
        ...(open
          ? [
              (() => {
                const e = h("div", `al-help al-help-${open.level}`);
                e.append(h("b", "", t("Why")), h("span", "", open.why), h("b", "", t("What to do")), h("span", "", open.todo));
                return e;
              })(),
            ]
          : []),
      );
    }
    // buttons
    this.buttons.get("sas")!.classList.toggle("on", i.sas);
    this.buttons.get("roll")!.classList.toggle("on", i.rollAlign);
    for (const [hold] of HOLD_KEYS) this.buttons.get(hold)!.classList.toggle("on", i.hold === hold);
    // (CIRC lit while its own burn is flown as a node)
    const lit = (a: string) => i.auto === a || i.hub?.mode === a;
    for (const [a] of AUTO_KEYS) this.buttons.get(a)!.classList.toggle("on", lit(a));
    this.drawHubCard(i);
    // what cannot apply now, dimmed (its tooltip says why)
    {
      const nearGround = !!i.surface || (!!i.status && !i.status.kerr && Number.isFinite(i.status.altKm) && i.status.altKm < 300);
      const why: Record<string, string> = {};
      if (!i.dirs.target) why.target = why.antiTarget = why.approach = why.speedMode = t("No target");
      if (!i.dirs.maneuver && !i.plan?.nodes.length) why.maneuver = t("No planned burn");
      if (!i.dirs.prograde)
        for (const k of ["prograde", "retrograde", "radialOut", "radialIn", "normal", "antinormal"])
          why[k] = i.landed ? t("On the ground") : t("No orbit here");
      // (in the air near a ground — a hover — the take-off still climbs to orbit; far from any ground, neither it nor the
      // landing applies. The station keeping's line once sat between this `if` and its `else`: both were dimmed only
      // with a craft within 5 km — and the take-off then even on the ground)
      if (i.landed) why.hover = why.circularize = why.land = t("On the ground");
      else if (!nearGround) {
        why.takeoff = t("Not on the ground");
        why.land = t("No ground near");
      }
      // (station keeping: a craft or the station within 5 km — docked, its key backs off first)
      if (!i.links.length && (!i.dock || i.dock.range > 5000)) why.keep = t("No craft within 5 km");
      for (const [id, b] of this.buttons) {
        if (!b.classList.contains("fl-rb")) continue;
        const r = why[id];
        b.classList.toggle("off", !!r && !b.classList.contains("on"));
        b.setAttribute("aria-pressed", String(b.classList.contains("on")));
        if (r) b.dataset.why = r;
        else delete b.dataset.why;
      }
    }
    {
      const b = this.buttons.get("speedMode")!;
      b.classList.toggle("on", i.speedMode === "target");
      b.dataset.label = i.speedMode === "target" ? t("Speed: target") : t("Speed: orbit");
      b.setAttribute("aria-label", b.dataset.label);
      b.setAttribute("aria-pressed", String(i.speedMode === "target"));
    }
    const own = mountKeys();
    for (const m of MOUNT_KEYS) {
      const b = this.buttons.get(`mount:${m}`)!;
      b.classList.toggle("on", !this.spectating && i.mount === m);
      // (a craft's own views: the A320's window, gear, tail — hidden for the others)
      b.hidden = !own.includes(m);
    }
    this.buttons.get("spectator")!.classList.toggle("on", !!this.spectating);
    this.buttons.get("ahead")!.classList.toggle("on", s.shipLookYaw !== 0 || s.shipLookPitch !== 0);
  }

  /** Closest approach to the target along the predicted path (both moving; black hole's frame). */
  private closestApproach(i: Info, t0: number) {
    const p = i.path;
    if (!p || !i.X || i.target === "hole" || i.target === "barycentre") return null;
    const s = this.s;
    if (i.target === "star" && !s.sun) return null;
    if (i.target === "wormhole" && !s.wormhole) return null;
    const target = i.target;
    const at = (t: number): V3 => bodyCentre(s, target, t) as V3;
    let best = { d: Math.hypot(...sub(i.X, at(t0))), t: 0 };
    p.pts.forEach((q, j) => {
      const d = Math.hypot(...sub(q, at(t0 + (j + 1) * p.dt)));
      if (d < best.d) best = { d, t: (j + 1) * p.dt };
    });
    return best;
  }

  // ------------------------------------------------------------------------------------ full-screen HUD: tapes, markers
  /** The spectator's banner: the ship's distance, following or free. */
  private updateSpectator() {
    const sp = this.spectating;
    this.spectBar.hidden = !sp;
    if (!sp) return;
    const d = sp.at ? Math.hypot(...sp.at) : null;
    this.spectText.textContent =
      d === null ? t("the ship beyond the wormhole") : tf("{0} at {1}", VESSELS[fleet.active].name, this.fmtMetres(d));
    const b = this.spectBar.querySelector<HTMLButtonElement>("[data-testid=spect-follow]")!;
    b.textContent = sp.follow ? t("Following · free it") : t("Free · follow the ship");
    b.classList.toggle("on", sp.follow);
  }

  /**
   * The flight director of an assisted autopilot (pilot.ts: Director): a ring where it would point the nose
   * — amber while the nose is off it, green on it (within 3°) —, a tick towards where the ship's top
   * goes, its thrusters' push as an arrow, the throttle it asks; off the image, an arrow on its edge. (`seat`: from the cockpit, its words
   * under the windshield — over it, they hid the runway —, without its name: the card has it.)
   */
  private drawDirector(ctx: CanvasRenderingContext2D, i: Info, W: number, H: number, dpr: number, tanH: number, asp: number, seat = false) {
    const D = i.director!;
    const on = D.align > 0.99863; // (3°)
    const col = on ? GREEN : AMBER;
    const at = (d: V3) => {
      const z = Math.max(d[2], 1e-6);
      return { x: d[0] / (z * tanH * asp), y: d[1] / (z * tanH), behind: d[2] <= 0 };
    };
    const R = 15 * dpr;
    let cx = W / 2,
      cy = H / 2;
    if (D.nose) {
      const p = at(D.nose);
      let { x, y } = p;
      if (p.behind) (x = -x * 1e3 || 1e3), (y = -y * 1e3);
      const off = p.behind || Math.abs(x) > 0.9 || Math.abs(y) > 0.86;
      const k = off ? Math.min(0.9 / Math.abs(x || 1e-9), 0.86 / Math.abs(y || 1e-9)) : 1;
      cx = ((x * k + 1) / 2) * W;
      cy = ((1 - y * k) / 2) * H;
      for (const [lw, c] of [
        [3.4 * dpr, "rgba(0, 0, 0, 0.45)"],
        [1.8 * dpr, col],
      ] as const) {
        ctx.lineWidth = lw;
        ctx.strokeStyle = c;
        ctx.beginPath();
        if (off) {
          const a = Math.atan2(-(y * k), x * k);
          ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
          ctx.lineTo(cx + Math.cos(a + 2.4) * R, cy + Math.sin(a + 2.4) * R);
          ctx.lineTo(cx + Math.cos(a - 2.4) * R, cy + Math.sin(a - 2.4) * R);
          ctx.closePath();
        } else {
          ctx.arc(cx, cy, R, 0, 2 * Math.PI);
          ctx.moveTo(cx - 0.35 * R, cy);
          ctx.lineTo(cx + 0.35 * R, cy);
          ctx.moveTo(cx, cy - 0.35 * R);
          ctx.lineTo(cx, cy + 0.35 * R);
          // (the top's tick: where the ship's top goes, seen from the nose)
          if (D.up) {
            const u = Math.hypot(D.up[0], D.up[1]);
            if (u > 0.1) {
              ctx.moveTo(cx + (D.up[0] / u) * R, cy - (D.up[1] / u) * R);
              ctx.lineTo(cx + (D.up[0] / u) * 1.7 * R, cy - (D.up[1] / u) * 1.7 * R);
            }
          }
        }
        ctx.stroke();
      }
    }
    // (the thrusters' push: an arrow from the ring, across the image)
    if (D.rcs) {
      const l = Math.hypot(D.rcs[0], D.rcs[1]);
      if (l > 0.05) {
        const L = (1.2 + 1.6 * Math.min(l, 1)) * R;
        const ex = cx + (D.rcs[0] / l) * L,
          ey = cy - (D.rcs[1] / l) * L;
        ctx.lineWidth = 1.6 * dpr;
        ctx.strokeStyle = CYAN;
        ctx.beginPath();
        ctx.moveTo(cx + (D.rcs[0] / l) * 1.1 * R, cy - (D.rcs[1] / l) * 1.1 * R);
        ctx.lineTo(ex, ey);
        const a = Math.atan2(ey - cy, ex - cx);
        ctx.lineTo(ex - Math.cos(a - 0.5) * 0.4 * R, ey - Math.sin(a - 0.5) * 0.4 * R);
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - Math.cos(a + 0.5) * 0.4 * R, ey - Math.sin(a + 0.5) * 0.4 * R);
        ctx.stroke();
      }
    }
    // the throttle it asks, against the one set
    const want = Math.round(D.throttle * 100),
      have = Math.round((i.throttleLever ?? i.throttle) * 100);
    // (the autopilot fires only once its nose is on the burn: turning comes first)
    let say = D.nose && !on ? t("TURN TO THE CUE") : want > 0 ? tf("THROTTLE {0} %", want) : have > 2 ? t("CUT THE THROTTLE") : "";
    // a burn's cue (C1): its ignition counted down, the Δv left as it is flown, the cutoff
    const cue = i.hub?.cue ?? null;
    const ms = (v: number) => (v >= 1e4 ? `${(v / 1e3).toFixed(2)} km/s` : `${v.toFixed(v < 100 ? 1 : 0)} m/s`);
    let info = "";
    if (cue?.cut) say = have > 2 ? t("CUT THE ENGINE") : t("Δv DELIVERED");
    else if (cue && !cue.burning && cue.tIgn < 600) info = tf("IGNITION IN {0}", fmtS(Math.max(cue.tIgn, 0)));
    else if (cue?.burning) info = tf("Δv LEFT {0}", ms(cue.left));
    ctx.font = `700 ${12 * dpr}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
    // (the phase's own countdowns and figures — the climb's —, under the title)
    const infos = cue ? [info] : (i.hub?.say ?? []);
    const lines = [seat ? "" : tf("{0} · ASSISTED", (AUTO_NAMES[i.auto] ?? i.auto).toUpperCase()), ...infos, say].filter(Boolean);
    // (the words kept inside the image, clear of the tapes on its sides: drawn inwards of an edge arrow)
    const lx = Math.min(Math.max(cx + (W / 2 - cx) * 0.22, W * 0.2), W * 0.8);
    // (and below the master caution's banner at the top — below the docking panel when it is up)
    const ly = seat ? H * 0.53 : Math.min(Math.max(cy + (H / 2 - cy) * 0.12 + R, H * (this.dock.hidden ? 0.22 : 0.38)), H * 0.72);
    if (!lines.length) return;
    // (a backdrop: the words over the labels of what is behind them)
    const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16 * dpr;
    ctx.fillStyle = "rgba(4, 10, 18, 0.55)";
    ctx.fillRect(lx - bw / 2, ly + 5 * dpr, bw, (15 * lines.length + 6 + (cue?.burning ? 8 : 0)) * dpr);
    lines.forEach((l, k) => {
      const y = ly + (16 + 15 * k) * dpr;
      ctx.strokeText(l, lx, y);
      const cutting = cue?.cut && have > 2 && l === say;
      ctx.fillStyle =
        k === 0 && !seat
          ? col
          : infos.includes(l)
            ? CYAN
            : cutting
              ? blinkOn()
                ? RED
                : AMBER
              : (D.nose && !on) || (want > 0 && Math.abs(want - have) > 5)
                ? AMBER
                : GREEN;
      ctx.fillText(l, lx, y);
    });
    if (!cue) return;
    // the last ten seconds before the ignition: counted down in large figures over the cue
    if (!cue.burning && cue.tIgn > 0 && cue.tIgn <= 10) {
      ctx.font = `700 ${34 * dpr}px ${MONO}`;
      ctx.lineWidth = 4 * dpr;
      const n = String(Math.ceil(cue.tIgn));
      ctx.strokeText(n, cx, cy - R - 12 * dpr);
      ctx.fillStyle = cue.tIgn <= 3 ? AMBER : CYAN;
      ctx.fillText(n, cx, cy - R - 12 * dpr);
    }
    // burning: the Δv flown against the burn's, a gauge under the words — green when it is done
    if (cue.burning && cue.dv > 0) {
      const bw = 132 * dpr,
        bh = 5 * dpr;
      const bx = lx - bw / 2,
        by = ly + (16 + 15 * lines.length - 6) * dpr;
      const f = Math.min(Math.max(1 - cue.left / cue.dv, 0), 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
      ctx.fillRect(bx - dpr, by - dpr, bw + 2 * dpr, bh + 2 * dpr);
      ctx.fillStyle = cue.cut ? GREEN : AMBER;
      ctx.fillRect(bx, by, bw * f, bh);
    }
  }

  /** a distance [m]: metres, kilometres, then as the HUD writes them (AU) */
  private fmtMetres(d: number) {
    return d < 1e3
      ? `${Math.round(d)} m`
      : d < 1e7
        ? `${(d / 1e3).toFixed(d < 1e4 ? 2 : d < 1e5 ? 1 : 0)} km`
        : fmtDist(d / M_METRES, true, this.s);
  }

  /** The ship in the spectator's view: a diamond where it is (on the image's edge, an arrow, when out of it), its name and distance. */
  private drawShipMark(ctx: CanvasRenderingContext2D, W: number, H: number, dpr: number) {
    const at = this.spectating?.at;
    if (!at) return;
    const d = Math.hypot(...at);
    const tanH = Math.tan((this.s.fov * Math.PI) / 360);
    const asp = W / H;
    // (behind the camera: the direction mirrored, pinned to the edge)
    const z = Math.max(at[2], 1e-6);
    let x = at[0] / (z * tanH * asp),
      y = at[1] / (z * tanH);
    const off = at[2] <= 0 || Math.abs(x) > 0.92 || Math.abs(y) > 0.88;
    if (at[2] <= 0) (x = -x * 1e3), (y = -y * 1e3);
    const k = off ? Math.min(0.92 / Math.abs(x || 1e-9), 0.88 / Math.abs(y || 1e-9)) : 1;
    const px = ((x * k + 1) / 2) * W,
      py = ((1 - y * k) / 2) * H;
    const r = 9 * dpr;
    ctx.lineWidth = 1.6 * dpr;
    for (const [lw, col] of [
      [3.2 * dpr, "rgba(0, 0, 0, 0.45)"],
      [1.6 * dpr, CYAN],
    ] as const) {
      ctx.lineWidth = lw;
      ctx.strokeStyle = col;
      ctx.beginPath();
      if (off) {
        // an arrow towards it
        const a = Math.atan2(-(y * k), x * k);
        ctx.moveTo(px + Math.cos(a) * r, py + Math.sin(a) * r);
        ctx.lineTo(px + Math.cos(a + 2.5) * r, py + Math.sin(a + 2.5) * r);
        ctx.lineTo(px + Math.cos(a - 2.5) * r, py + Math.sin(a - 2.5) * r);
        ctx.closePath();
      } else {
        ctx.moveTo(px, py - r);
        ctx.lineTo(px + r, py);
        ctx.lineTo(px, py + r);
        ctx.lineTo(px - r, py);
        ctx.closePath();
      }
      ctx.stroke();
    }
    ctx.font = `600 ${12 * dpr}px ${MONO}`;
    ctx.fillStyle = CYAN;
    ctx.textAlign = px > W * 0.8 ? "right" : "left";
    ctx.fillText(`${VESSELS[fleet.active].name.toUpperCase()} ${this.fmtMetres(d)}`, px + (px > W * 0.8 ? -1.6 : 1.6) * r, py - 1.2 * r);
  }

  /** the speed's edges, the grey-out (ui/speedfx.ts) */
  private speedFx = new SpeedFx();

  /** The speed felt, under the symbology: the edges darkened with the speed, a hard pull's grey-out. */
  private drawSpeed(ctx: CanvasRenderingContext2D, W: number, H: number, dpr: number, i: Info) {
    const s = this.s;
    const A = i.air;
    // (the air streaming past the eye: not past a still camera — the fly-by, the port's, the free one)
    const still = ["flyby", "free", "station", "around"].includes(String(i.mount));
    const level =
      !A || !A.inAir || still || !s.animate
        ? 0
        : (s.speedLines ?? 0.7) *
          speedFxLevel({ speed: A.speed, rho: A.rho, agl: i.surface?.alt ?? Number.NaN, boost: i.jet?.modes.ab ? 1.5 : 1 });
    if (level <= 0 && !(s.gVignette && A?.inAir)) return;
    // (the F-35's: its own setting — G effects)
    const grey = s.gVignette !== false && (s.vessel !== "f35" || s.f35GEffects);
    this.speedFx.draw(ctx, { W, H, dpr, level, body: i.body ?? null, greyOut: grey });
  }

  private drawHud(i: Info) {
    const c = this.hud;
    // (a film's: the HUD at its image's size over the letterboxed view — its scale the film's pixels to the box's CSS pixels)
    const sp = FlightHud.studioPixels;
    const box = sp ? c.getBoundingClientRect() : null;
    const dpr = sp && box && box.width > 0 ? sp[0] / box.width : devicePixelRatio;
    const W = sp ? sp[0] : Math.round(innerWidth * dpr),
      H = sp ? sp[1] : Math.round(innerHeight * dpr);
    if (c.width !== W || c.height !== H) (c.width = W), (c.height = H);
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, W, H);
    // (a spectator out: the conformal symbology is the ship's eye's — not drawn; the ship marked instead)
    // (the airport view: the picture alone — ui/airportui.ts)
    if (this.spectating) return document.body.classList.contains("airport-mode") ? undefined : this.drawShipMark(ctx, W, H, dpr);
    // the speed felt first, under everything (ui/speedfx.ts) — the eye's, in every view
    this.drawSpeed(ctx, W, H, dpr, i);
    // (a view the HUD does not show in — the cockpit, the film's —: its warnings and cards only, in the DOM —
    // but the F-35's cockpit: its pilot's helmet shows the symbology there, as the real one does)
    const helmet = this.s.vessel === "f35" && (this.s.shipMount === "cockpit" || this.s.shipMount === "cabin");
    const tanH = Math.tan((this.s.fov * Math.PI) / 360);
    const asp = W / H;
    const proj = (d: V3 | null) => {
      if (!d || d[2] <= 0.02) return null;
      const x = d[0] / (d[2] * tanH * asp),
        y = d[1] / (d[2] * tanH);
      if (Math.abs(x) > 1.05 || Math.abs(y) > 1.05) return null;
      return [((x + 1) / 2) * W, ((1 - y) / 2) * H] as const;
    };
    // (the A320's cockpit: the runway and its glide path drawn over the view, the F-35's aid — settings.a320GlideAid)
    if (this.view === "bare" && !helmet && this.s.vessel === "a320" && this.s.a320GlideAid !== false && this.s.shipMount === "cockpit") {
      drawSymbology({
        ctx,
        W,
        H,
        dpr,
        fov: this.s.fov,
        s: this.s,
        i,
        density: this.density,
        show: hudShownFor(this.phase, this.kind),
        kind: this.kind,
        runway: this.runway?.() ?? null,
        outside: false,
        top: (safeFrame().top - 16) * dpr,
        only: "runway",
        // (a film's: the runway's outline and aim, not its card — D8; studio-rv7-a320 saw the card in the film through this call)
        film: !!sp,
      });
      return;
    }
    if (this.view === "bare" && !helmet) {
      // (flown by hand on an autopilot's cue, from its seat: the cue is what there is to fly)
      if (i.director && (this.s.shipMount === "cockpit" || this.s.shipMount === "cabin"))
        this.drawDirector(ctx, i, W, H, dpr, tanH, asp, true);
      // (no symbology in this view but the docking's aid — the docking camera: its guide, the COAS, as its card stays —
      // and what a fight shows in the world: its explosions — they are not the HUD's)
      // (a film's own cameras — the director's —: the picture alone)
      if (((i.dock && i.dockGuide && !i.dock.docked) || i.dockBore) && this.s.shipMount !== "director")
        drawSymbology({
          ctx,
          W,
          H,
          dpr,
          fov: this.s.fov,
          s: this.s,
          i,
          density: this.density,
          show: hudShownFor(this.phase, this.kind),
          kind: this.kind,
          outside: false,
          top: (safeFrame().top - 16) * dpr,
          only: "dock",
        });
      const K = i.combat;
      if (K) {
        const fpx = H / (2 * tanH);
        for (const b of K.booms) {
          const p = proj(b.d);
          if (p) paintBoom(ctx, [p[0], p[1]], b.d[2], fpx, b.size, b.age, W, H, dpr);
        }
        // (the missiles' motors: their glow, as the HUD's)
        for (const m of K.missiles) {
          const p = proj(m.d);
          if (p && m.motor) paintMotor(ctx, [p[0], p[1]], m.d[2], fpx, dpr);
        }
      }
      return;
    }
    // the conformal symbology first, under the rest: horizon, pitch ladder, heading, bank, the markers
    // (the future: +10, +30, +60 s and a quarter of the orbit, when there is one)
    const T = i.status?.orbit?.period;
    const quarter = T && Number.isFinite(T) && T / 4 > 90 ? T / 4 : undefined;
    const fut = this.future?.([10, 30, 60, ...(quarter ? [quarter] : [])]) ?? null;
    // (the scope's relief drawn here, at its last range — its own cache: twice a second at most —: the symbology takes it made, its height
    // sampler needed on the page alone; the first frame — no range yet — it draws its own)
    i.reliefImg = i.relief && this.s.f35RadarRelief !== false && scopeRange.m > 0 ? radarRelief(i.relief, scopeRange.m) : null;
    // (a measure for a HUD drawn in a worker: what of its frame data a structuredClone would refuse — off unless the e2e sets the probe)
    const probe = (globalThis as { __hudCloneProbe?: Set<string> }).__hudCloneProbe;
    if (probe) {
      noteUnclonable({ s: this.s, i, future: fut, runway: this.runway?.() ?? null }, probe);
      // (and what sending it would cost the page: a structuredClone of it, the height sampler and the made image left out — timed)
      const t0 = performance.now();
      structuredClone({
        s: this.s,
        i: { ...i, relief: i.relief ? { ...i.relief, at: undefined } : i.relief, reliefImg: null },
        future: fut,
        runway: this.runway?.() ?? null,
      });
      ((globalThis as { __hudCloneMs?: number[] }).__hudCloneMs ??= []).push(performance.now() - t0);
    }
    drawSymbology({
      ctx,
      W,
      H,
      dpr,
      fov: this.s.fov,
      s: this.s,
      i,
      density: this.density,
      simS: this.lastTime * M_SECONDS,
      // (what the flight's phase and the HUD's kind let it draw — hud/declutter.ts)
      show: hudShownFor(this.phase, this.kind),
      kind: this.kind,
      future: fut,
      quarter,
      runway: this.runway?.() ?? null,
      outside: ["around", "free", "flyby", "station", "director", "target"].includes(String(i.mount)),
      top: (safeFrame().top - 16) * dpr,
      film: !!sp,
    });
    const r = 11 * dpr;
    // (each mark twice: a dark outline under it for the bright sky, then its colour)
    const UNDER = "rgba(0, 0, 0, 0.4)";
    const nose = proj([i.S[0][2], i.S[1][2], i.S[2][2]]);
    if (nose)
      for (const [lw, col] of [
        [4.5, UNDER],
        [2, "rgba(255, 200, 90, 0.95)"],
      ] as const) {
        ctx.lineWidth = lw * dpr;
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(nose[0] - 2.2 * r, nose[1]);
        ctx.lineTo(nose[0] - r, nose[1]);
        ctx.lineTo(nose[0] - 0.5 * r, nose[1] + 0.6 * r);
        ctx.lineTo(nose[0], nose[1]);
        ctx.lineTo(nose[0] + 0.5 * r, nose[1] + 0.6 * r);
        ctx.lineTo(nose[0] + r, nose[1]);
        ctx.lineTo(nose[0] + 2.2 * r, nose[1]);
        ctx.stroke();
      }
    // in the air: the flight path vector — where the craft goes through the air
    const A = i.air;
    if (A && A.u && A.q > 20) {
      const S = i.S;
      const fp = proj([
        S[0][0] * A.u[0] + S[0][1] * A.u[1] + S[0][2] * A.u[2],
        S[1][0] * A.u[0] + S[1][1] * A.u[1] + S[1][2] * A.u[2],
        S[2][0] * A.u[0] + S[2][1] * A.u[1] + S[2][2] * A.u[2],
      ]);
      if (fp)
        for (const [lw, col] of [
          [4.5, UNDER],
          [2, A.stalled ? "rgba(255, 90, 70, 0.95)" : "rgba(120, 255, 170, 0.95)"],
        ] as const) {
          ctx.lineWidth = lw * dpr;
          ctx.strokeStyle = col;
          ctx.beginPath();
          ctx.arc(fp[0], fp[1], 0.62 * r, 0, 2 * Math.PI);
          ctx.moveTo(fp[0] - 0.62 * r, fp[1]);
          ctx.lineTo(fp[0] - 1.7 * r, fp[1]);
          ctx.moveTo(fp[0] + 0.62 * r, fp[1]);
          ctx.lineTo(fp[0] + 1.7 * r, fp[1]);
          ctx.moveTo(fp[0], fp[1] - 0.62 * r);
          ctx.lineTo(fp[0], fp[1] - 1.3 * r);
          ctx.stroke();
        }
    }
    // (the spacecraft's: an aircraft has its flight path marker above — an orbit's yellow one stayed beside it until 29 Dec 2026)
    for (const k of isSpacecraft(i.vessel) ? ORBITAL_MARKS : []) {
      if (k === "maneuver" && i.dirs.burn) continue;
      const p = proj(i.dirs[k]);
      if (!p) continue;
      ctx.lineWidth = 4.5 * dpr;
      marker(ctx, GLYPH[k]!, p[0], p[1], r, UNDER);
      ctx.lineWidth = 2 * dpr;
      marker(ctx, GLYPH[k]!, p[0], p[1], r, COL[k]!);
    }
    // the assisted autopilot's director: where it would point the nose, its top, its throttle, its thrusters
    if (i.director) this.drawDirector(ctx, i, W, H, dpr, tanH, asp);
    // (the F-35's helmet: its own boxed figures — the game's tapes left out)
    if (this.density < 2 && !helmet && isSpacecraft(i.vessel)) {
      // each tape in the free band between the panels above and below it on its side (a phone: between
      // the mission bar and the touch controls, smaller)
      const phone = isMobile();
      const u = phone ? 0.8 * dpr : dpr;
      // (shown: laid out — offsetParent is null for the fixed ones, the touch controls)
      const shown = (e: HTMLElement | null): e is HTMLElement =>
        !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== "none";
      const band = (above: (HTMLElement | null)[], below: (HTMLElement | null)[]) => {
        const top = Math.max(phone ? 0 : 60, ...above.filter(shown).map((e) => e.getBoundingClientRect().bottom)) + (phone ? 30 : 40);
        const bottom =
          Math.min(phone ? innerHeight - 20 : innerHeight - 210, ...below.filter(shown).map((e) => e.getBoundingClientRect().top)) -
          (phone ? 30 : 34);
        if (bottom - top < (phone ? 90 : 110)) return null; // no room (a tall planner): no tape
        const hgt = Math.min(bottom - top, phone ? 250 : 330);
        return { cy: ((top + bottom) / 2 - (box?.top ?? 0)) * dpr, h: hgt * dpr };
      };
      const q = (sel: string) => document.querySelector<HTMLElement>(sel);
      // (upright, the attitude ball stands above the touch controls: the tapes end above it)
      const ball = phone && innerHeight > innerWidth ? this.cockpitEl() : null;
      // (the key hints, shown, stand under the left tape: it ends above them)
      const L = phone ? band([q("#topbar"), this.target], [q(".tf-stick"), ball]) : band([this.target], [this.orbit, q(".kh.show")]);
      const x = (phone ? 16 : 30) * dpr;
      if (L) this.speedTape(ctx, i, x, L.cy, L.h, u);
      const R = phone ? band([q("#topbar"), this.right], [q(".tf-right"), ball]) : band([this.tel], [this.right]);
      // (near a body — ours, or one of Gargantua's —: the height above its ground; else r near the hole)
      const st = i.status;
      if (R && (i.surface || (st && !st.kerr && Number.isFinite(st.altKm)))) this.bodyAltTape(ctx, i, W - x, R.cy, R.h, u);
      else if (R && i.region === "hole") this.altTape(ctx, i, W - x, R.cy, R.h, u);
    }
  }

  /**
   * The air data, in the air (or with the sci-fi computer on): the flight law and its commands, Mach,
   * the dynamic pressure, α, β, the climb angle, the load, the skin's temperatures against their limits,
   * the flaps, gear and brake.
   */
  private drawAirData(i: Info) {
    const A = i.air;
    // (not standing still on the ground: α and β of a craft parked in the wind are noise)
    const parked = !!(i.landed || i.surface?.landed);
    const show =
      !!A &&
      !parked &&
      isSpacecraft(i.vessel) &&
      (A.inAir || A.mode === "sf" || A.margins.shield > 0.4 || A.margins.hull > 0.4) &&
      this.density < 2;
    this.airData.hidden = !show;
    if (!show || !A) return;
    const d = 180 / Math.PI;
    const mode = A.mode === "sf" ? `${t("FLIGHT COMPUTER")}${A.antigrav ? ` · ${t("ANTIGRAVITY")}` : ""}` : A.mode.toUpperCase();
    const q = A.q >= 1000 ? `${(A.q / 1000).toFixed(1)} kPa` : `${A.q.toFixed(0)} Pa`;
    const bar = (x: number) =>
      `<i class="fl-ad-bar${x > 0.85 ? " hot" : x > 0.6 ? " warm" : ""}"><b style="width:${Math.min(x, 1) * 100}%"></b></i>`;
    const flaps = A.flaps === 1 ? t("FULL") : A.flaps === 0.5 ? "½" : t("UP");
    const cmd = A.sf
      ? // (the flight computer's command: a velocity over the ground — its speed, path angle and track, not the nose's heading)
        `<span>CMD GS <b>${A.sf.speed.toFixed(0)} m/s</b> γ <b>${(A.sf.gamma * d).toFixed(0)}°</b> TRK <b>${((((A.sf.heading * d) % 360) + 360) % 360) | 0}°</b></span>`
      : "";
    // (short rows — a block beside the attitude ball, not a band across it: the flow, the attitude to the
    // air, the skin and the load, the configuration and the wind)
    const html =
      `<div class="fl-ad-row"><span class="fl-ad-mode">${mode}</span><span>M <b>${A.mach.toFixed(2)}</b></span><span>q <b>${q}</b></span></div>` +
      (cmd ? `<div class="fl-ad-row">${cmd}</div>` : "") +
      `<div class="fl-ad-row"><span>α <b>${(A.alpha * d).toFixed(1)}°</b></span><span>β <b>${(A.beta * d).toFixed(1)}°</b></span><span><b>${A.g.toFixed(2)}</b> g</span></div>` +
      `<div class="fl-ad-row">${A.shieldMax ? `<span>${t("SHIELD")} <b>${Math.round(A.shield)} K</b>${bar(A.margins.shield)}</span>` : ""}<span>${t("HULL")} <b>${Math.round(A.hull)} K</b>${bar(A.margins.hull)}</span></div>` +
      `<div class="fl-ad-row"><span>${t("LOAD")}${bar(A.margins.g)}</span><span class="${A.flaps ? "on" : ""}">${t("FLAPS")} ${flaps}</span><span class="${A.gear ? "on" : ""}">${t("GEAR")}</span><span class="${A.brake ? "on" : ""}">${t("BRAKE")}</span></div>` +
      // (the wind: where it blows from, its speed — the crosswind a landing has to hold)
      (A.wind && A.wind.speed >= 0.5
        ? `<div class="fl-ad-row"><span>${t("WIND")} <b>${String(Math.round(A.wind.from)).padStart(3, "0")}°/${A.wind.speed.toFixed(0)}</b></span></div>`
        : "");
    if (html !== this.airKey) {
      this.airKey = html;
      this.airData.innerHTML = html;
    }
    this.placeAirData();
  }

  /** The air data's block: left of the attitude ball's ring, its foot level with it; moved up, else left,
   *  out from under any panel (hud/layout.ts) — across the ball and under the hub's card, once. */
  private placeAirData() {
    const E = this.airData;
    const bez = this.root.querySelector<HTMLElement>(".fl-bezel")?.getBoundingClientRect();
    if (!bez || !bez.width) return;
    const w = E.offsetWidth,
      hh = E.offsetHeight;
    const want: Box = { x: bez.left - 10 - w, y: bez.bottom - hh, w, h: hh, id: ".fl-airdata" };
    const at = fit(want, "up", { skip: ".fl-airdata", reach: 260 }) ?? fit(want, "left", { skip: ".fl-airdata", reach: 260 }) ?? want;
    const l = `${Math.round(at.x)}px`,
      tp = `${Math.round(at.y)}px`;
    if (E.style.left !== l) E.style.left = l;
    if (E.style.top !== tp) E.style.top = tp;
  }

  /**
   * The docking aid (the space station within 5 km): the port, the rings' distance, the closing rate,
   * the offset and drift across the port's axis, the nose against it — each green within the capture
   * (30 cm, 10°, under 0.5 m/s); docked, the port and UNDOCK.
   */
  private drawDock(i: Info) {
    const d = i.dock;
    const links = i.links ?? [];
    this.dock.hidden = !d && !links.length;
    // (the alerts' lines moved below the docking panel while it shows — both sat at the top's centre: the panel hid them)
    const below = this.dock.hidden ? "" : `${Math.round(this.dock.offsetTop + this.dock.offsetHeight + 8)}px`;
    if (this.warn.style.top !== below) this.warn.style.top = below;
    // (the flight's report too, given at the contact: it covered UNDOCK and the docking cameras)
    if (this.report.style.top !== below) this.report.style.top = below;
    if (!d && !links.length) return;
    const film = this.act.dockFilm?.on() ?? null;
    const f = (v: number, n = 1) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(2)} km` : `${v.toFixed(n)} m`);
    const ok = (b: boolean) => (b ? "ok" : "");
    const key = [
      `${film}`,
      `${i.ownFuel ?? ""}:${links.map((l) => l.fuel ?? "").join(",")}`,
      links.map((l) => l.title + l.port).join(),
      d
        ? [
            d.target,
            d.port,
            d.range.toFixed(1),
            d.closing.toFixed(2),
            d.lateral.toFixed(2),
            d.lateralRate.toFixed(2),
            d.angle.toFixed(0),
            i.dockPhase,
          ].join()
        : "",
    ].join("|");
    if (key === this.dockKey) return;
    this.dockKey = key;
    this.dock.replaceChildren();
    const row = (label: string, value: string, cls = "") => {
      const r = h("div", "fl-dock-row");
      r.append(h("span", "", label), h("b", cls, value));
      this.dock.append(r);
    };
    // docked: to what, by which port; UNDOCK lets the flown craft go
    if (links.length) {
      this.dock.append(h("div", "fl-title", tf("Docked · {0}", links.map((l) => l.title).join(" · "))));
      for (const l of links)
        this.dock.append(
          h(
            "div",
            "fl-dock-port",
            `${l.title} · ${t(l.port)}${l.fuel != null ? ` · ${t("propellant")} ${Math.round(l.fuel * 100)} %` : ""}`,
          ),
        );
      // (a craft of the fleet with propellant to give, the flown craft's tank not full: REFUEL)
      if (i.ownFuel != null && i.ownFuel < 0.995 && links.some((l) => (l.fuel ?? 0) > 0.001)) {
        const r = h("button", "fl-go", tf("REFUEL · {0} %", Math.round(i.ownFuel * 100))) as HTMLButtonElement;
        r.dataset.testid = "dock-refuel";
        r.onclick = () => this.act.refuel?.();
        this.dock.append(r);
      }
      const b = h("button", "fl-go", t("UNDOCK")) as HTMLButtonElement;
      b.onclick = () => this.act.undock();
      this.dock.append(b);
    }
    const filmKey = () => {
      if (film === null) return;
      const b = h("button", film ? "fl-go on" : "fl-go", t("Docking cameras")) as HTMLButtonElement;
      b.dataset.testid = "dock-film";
      b.onclick = () => this.act.dockFilm?.toggle();
      this.dock.append(b);
    };
    if (!d) return filmKey();
    this.dock.append(h("div", "fl-title", tf("Docking · {0}", d.title)), h("div", "fl-dock-port", t(d.name)));
    row(t("Range"), f(d.range, d.range < 100 ? 2 : 1));
    row(t("Closing"), `${d.closing.toFixed(2)} m/s`, ok(d.closing > 0 && d.closing < 0.5));
    row(t("Offset"), `${f(d.lateral, 2)} · ${d.lateralRate.toFixed(2)} m/s`, ok(d.lateral < 0.3));
    row(t("Ports' axes"), `${d.angle.toFixed(1)}°`, ok(d.angle < 10));
    // (the turns apart — against a turning target, matched to dock)
    if (d.spin >= 0.5) row(t("Turn against it"), `${d.spin.toFixed(1)}°/s`, ok(d.spin < 3));
    // the docking autopilot: what it does; the button that engages or stops it (B)
    if (i.dockPhase) row(t("Autopilot"), dockPhaseWords(i.dockPhase), "ok");
    const b = h("button", "fl-go", i.dockPhase ? t("STOP AUTO-DOCK") : t("AUTO-DOCK · B")) as HTMLButtonElement;
    b.title = t("The docking autopilot: on the thrusters, to the port's axis, then in along it to the capture");
    b.onclick = () => this.act.auto("dock");
    this.dock.append(b);
    filmKey();
  }

  /** the attitude ball's box (the cockpit's drawn ball, not its wide frame) */
  private cockpitEl() {
    return this.root.querySelector<HTMLElement>(".fl-ballbox");
  }

  /** the speed tape's full scale [c], eased towards its goal (a round number over the speed) */
  private tapeMax = 0;
  private tapeGoal = 0;

  /**
   * Speed tape (left): a gauge from 0 at the bottom to a round full scale above the speed (and the
   * autopilot's goal) — in m/s, km/s, or c when relativistic, up to the light barrier — rescaled
   * smoothly when the speed outgrows it or falls well under it; the column filled to the speed, the
   * value box beside it, the autopilot's target bug, the trend.
   */
  private speedTape(ctx: CanvasRenderingContext2D, info: Info, x0: number, cy: number, hgt: number, dpr: number) {
    // (the speed in the mode's frame — hud/model.ts: over the ground or through the air down there)
    const sp = shownSpeed(info, this.phase);
    const i = { ...info, speed: sp.v };
    const wdt = 58 * dpr;
    const C = C_MPS;
    // (the target speed in the tape's own frame: over the ground in SRF, relative to the target in TGT)
    const airborne = !(info.landed || info.surface?.landed) && info.air?.inAir && Number.isFinite(info.air.speed);
    const w0 =
      sp.mode === "SRF"
        ? ((airborne ? info.wantAir : info.wantGround) ?? i.wantSpeed)
        : sp.mode === "TGT"
          ? (info.wantTarget ?? i.wantSpeed)
          : i.wantSpeed;
    const want = Number.isFinite(w0) ? w0 : 0;
    const need = Math.max(i.speed, want, 1e-9);
    // a round number (1, 2, 2.5, 5 × 10ⁿ) at or above x
    const nice = (x: number) => {
      const e = 10 ** Math.floor(Math.log10(x));
      const m = x / e;
      return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e;
    };
    // the unit: c when relativistic (above 1 % of c), km/s above 2 km/s, else m/s (10 m/s at least)
    const rel = need * 1.15 > 0.01;
    const unitK = rel ? 1 : need * C * 1.15 >= 2000 ? C / 1000 : C; // (c → the unit)
    const unit = rel ? "c" : unitK === C ? "m/s" : "km/s";
    const goal = Math.min(rel ? 1 : Infinity, nice(Math.max(need * 1.15 * unitK, rel ? 0.02 : unitK === C ? 10 : 2)) / unitK);
    // (a new scale when the speed nears its top, or falls under a third of it)
    if (!(this.tapeGoal > 0) || need > this.tapeGoal * 0.9 || need < this.tapeGoal * 0.3 || Math.abs(Math.log(goal / this.tapeGoal)) > 3)
      this.tapeGoal = goal;
    this.tapeMax =
      this.tapeMax > 0 ? Math.exp(Math.log(this.tapeMax) + (Math.log(this.tapeGoal) - Math.log(this.tapeMax)) * 0.18) : this.tapeGoal;
    const vmax = this.tapeMax;
    const top = cy - hgt / 2,
      bot = cy + hgt / 2;
    const y = (v: number) => bot - Math.min(Math.max(v / vmax, 0), 1.02) * hgt;
    panelBg(ctx, x0, top, wdt, hgt, dpr);
    // the column filled to the speed
    const g = ctx.createLinearGradient(0, bot, 0, top);
    g.addColorStop(0, "rgba(214, 245, 91, 0.05)");
    g.addColorStop(1, "rgba(214, 245, 91, 0.32)");
    ctx.fillStyle = g;
    ctx.fillRect(x0 + wdt - 7 * dpr, y(i.speed), 5 * dpr, bot - y(i.speed));
    // the scale: 5 labelled steps, a tick between each
    const step = nice((vmax * unitK) / 5) / unitK;
    ctx.strokeStyle = "rgba(230, 236, 245, 0.55)";
    ctx.fillStyle = "rgba(230, 236, 245, 0.78)";
    ctx.lineWidth = 1 * dpr;
    ctx.font = `${10 * dpr}px ${MONO}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const fmt = (v: number) => {
      const u = v * unitK;
      return rel ? u.toFixed(u < 0.1 ? 3 : 2) : u >= 100 || Number.isInteger(u) ? u.toFixed(0) : u.toFixed(1);
    };
    for (let v = 0; v <= vmax * 1.0001; v += step / 2) {
      const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      const yy = y(v);
      ctx.beginPath();
      ctx.moveTo(x0 + wdt, yy);
      ctx.lineTo(x0 + wdt - (major ? 12 : 6) * dpr, yy);
      ctx.stroke();
      if (major) ctx.fillText(fmt(v), x0 + wdt - 15 * dpr, yy);
    }
    // the light barrier, the autopilot's target speed
    if (rel && vmax > 0.9) {
      ctx.fillStyle = "rgba(255, 90, 70, 0.25)";
      ctx.fillRect(x0, y(1), wdt, y(0.95) - y(1));
    }
    if (want > 0) {
      const yy = y(want);
      ctx.fillStyle = CYAN;
      ctx.beginPath();
      ctx.moveTo(x0 + wdt, yy);
      ctx.lineTo(x0 + wdt - 8 * dpr, yy - 5 * dpr);
      ctx.lineTo(x0 + wdt - 8 * dpr, yy + 5 * dpr);
      ctx.fill();
    }
    const yv = y(i.speed);
    // the trend: where the speed will be in 10 s of the scene's time (Airbus's), its rate taken over the
    // last second of samples — the same units as the tape, the warp and a pause taken into account
    const last = this.samples[this.samples.length - 1];
    const s1 = last && this.samples.find((q) => q.w >= last.w - 1);
    if (s1 && last && last.ts - s1.ts > 1e-6) {
      const d = (((last.v - s1.v) / (last.ts - s1.ts)) * 10 * hgt) / vmax;
      if (Math.abs(d) > 2 * dpr) {
        ctx.strokeStyle = "#d6f55b";
        ctx.lineWidth = 3 * dpr;
        ctx.beginPath();
        ctx.moveTo(x0 + wdt + 3 * dpr, yv);
        ctx.lineTo(x0 + wdt + 3 * dpr, Math.max(top, Math.min(bot, yv - d)));
        ctx.stroke();
      }
    }
    const relTo = sp.ref;
    label(ctx, x0, top - 16 * dpr, tf("SPEED · {0}", unit), relTo, dpr);
    // the value, beside the pointer
    const v = i.speed * unitK;
    const main = rel ? i.speed.toFixed(4) : v >= 1000 ? v.toFixed(0) : v >= 100 ? v.toFixed(1) : v.toFixed(2);
    valueBox(
      ctx,
      x0 + wdt + 8 * dpr,
      Math.max(top + 12 * dpr, Math.min(bot - 12 * dpr, yv)),
      main,
      unit,
      rel ? `γ ${i.gamma.toFixed(3)}` : `${i.speed.toExponential(2)} c`,
      "left",
      dpr,
    );
  }

  // ------------------------------------------------------------------------------------ target & Ranger instruments
  /** A canvas sized to its CSS box (device pixels), cleared; its tooltips' regions reset. */
  private instr(c: HTMLCanvasElement, cssH: number) {
    const dpr = devicePixelRatio;
    const w = c.clientWidth || 228;
    const cw = Math.round(w * dpr),
      ch = Math.round(cssH * dpr);
    if (c.width !== cw || c.height !== ch) (c.width = cw), (c.height = ch), (c.style.height = `${cssH}px`);
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, cw, ch);
    const regs: { x: number; y: number; w: number; h: number; label: string; tip: string }[] = [];
    this.regions.set(c, regs);
    return {
      ctx,
      dpr,
      W: w,
      H: cssH,
      reg: (x: number, y: number, ww: number, hh: number, label: string, tip: string) => regs.push({ x, y, w: ww, h: hh, label, tip }),
    };
  }

  /**
   * The target: a bearing scope (the target's angle off the nose — dead ahead at the centre, astern
   * at the rim; hollow when behind), its name and range, the range rate as a two-way bar (closing:
   * left, red; receding: right), the closest approach and when; the light it receives; near the
   * ground, the landing figures.
   */
  private drawTargetInstr(i: Info) {
    const T = this.targetEls;
    const hasGround = !!T.alt?.textContent && T.alt.textContent !== "—";
    const { ctx, dpr, W, reg } = this.instr(this.tgtCanvas, hasGround ? 156 : 126);
    const txt = (k: string) => T[k]?.textContent ?? "";
    const S = (v: number) => v * dpr;
    ctx.textBaseline = "alphabetic";
    // the scope
    const R = 42,
      cx = R + 2,
      cy = R + 4;
    ctx.save();
    ctx.translate(S(cx), S(cy));
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, S(R));
    g.addColorStop(0, "rgba(111, 210, 255, 0.10)");
    g.addColorStop(1, "rgba(111, 210, 255, 0.02)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, S(R), 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = "rgba(111, 210, 255, 0.35)";
    ctx.lineWidth = S(1);
    ctx.stroke();
    ctx.strokeStyle = "rgba(111, 210, 255, 0.16)";
    for (const f of [0.25, 0.5, 0.75]) {
      ctx.beginPath();
      ctx.arc(0, 0, S(R * f), 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(S(-R), 0);
    ctx.lineTo(S(R), 0);
    ctx.moveTo(0, S(-R));
    ctx.lineTo(0, S(R));
    ctx.stroke();
    // (ticks round the rim every 30°)
    ctx.strokeStyle = "rgba(111, 210, 255, 0.5)";
    for (let a = 0; a < 360; a += 30) {
      const c = Math.cos((a * Math.PI) / 180),
        s2 = Math.sin((a * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(S(c * R), S(s2 * R));
      ctx.lineTo(S(c * (R - 4)), S(s2 * (R - 4)));
      ctx.stroke();
    }
    // the nose at the centre
    ctx.strokeStyle = "#ffc85a";
    ctx.lineWidth = S(1.5);
    ctx.beginPath();
    ctx.moveTo(S(-6), 0);
    ctx.lineTo(S(-2.5), 0);
    ctx.lineTo(0, S(2.5));
    ctx.lineTo(S(2.5), 0);
    ctx.lineTo(S(6), 0);
    ctx.stroke();
    const d = i.dirs.target;
    if (d) {
      const Sm = i.S;
      const b: V3 = [
        Sm[0][0] * d[0] + Sm[1][0] * d[1] + Sm[2][0] * d[2],
        Sm[0][1] * d[0] + Sm[1][1] * d[1] + Sm[2][1] * d[2],
        Sm[0][2] * d[0] + Sm[1][2] * d[1] + Sm[2][2] * d[2],
      ];
      const ang = Math.acos(Math.max(-1, Math.min(1, b[2])));
      const rr = (ang / Math.PI) * R;
      const dir = Math.atan2(b[1], -b[0]);
      const x = Math.cos(dir) * rr,
        y = -Math.sin(dir) * rr;
      ctx.setLineDash([S(2), S(3)]);
      ctx.strokeStyle = "rgba(255, 148, 102, 0.55)";
      ctx.lineWidth = S(1);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(S(x), S(y));
      ctx.stroke();
      ctx.setLineDash([]);
      halo(ctx, S(x), S(y), S(12), "255, 138, 92", 0.45);
      ctx.beginPath();
      ctx.arc(S(x), S(y), S(4), 0, 2 * Math.PI);
      if (b[2] >= 0) {
        ctx.fillStyle = "#ff9466";
        ctx.fill();
      } else {
        ctx.strokeStyle = "#ff9466";
        ctx.lineWidth = S(1.8);
        ctx.stroke();
      }
      ctx.font = `700 ${S(9.5)}px ${FONT}`;
      ctx.fillStyle = "rgba(255, 148, 102, 0.9)";
      ctx.textAlign = "center";
      ctx.fillText(`${Math.round((ang * 180) / Math.PI)}°`, 0, S(R - 8));
    }
    ctx.restore();
    reg(
      cx - R,
      cy - R,
      2 * R,
      2 * R,
      t("Bearing"),
      t("Where the target lies from the nose: dead ahead at the centre, astern at the rim (hollow: behind)"),
    );
    // the name, the range
    const x0 = 2 * R + 14,
      cw = W - x0 - 2;
    ctx.textAlign = "left";
    ctx.font = `700 ${S(10)}px ${FONT}`;
    ctx.fillStyle = "rgba(176, 196, 222, 0.6)";
    ctx.fillText(t("TARGET"), S(x0), S(13));
    ctx.font = `700 ${S(18)}px ${FONT}`;
    ctx.fillStyle = "#ff9466";
    ctx.fillText(txt("name").toUpperCase(), S(x0), S(30), S(cw));
    ctx.font = `600 ${S(16)}px ${MONO}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(txt("dist"), S(x0), S(50), S(cw));
    reg(x0, 0, cw, 54, t("Range"), t("Distance to the target, centre to centre"));
    // the range rate: a two-way bar round a centre line
    const rate = i.targetRate;
    const yb = 74;
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    ctx.fillRect(S(x0), S(yb), S(cw), S(4));
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.fillRect(S(x0 + cw / 2 - 0.5), S(yb - 3), S(1), S(10));
    if (Number.isFinite(rate) && rate !== 0) {
      const ms = Math.abs(rate) * (i.ref ? 1e3 : C_MPS);
      const f = Math.min(1, Math.log10(1 + ms) / 4.5) * (cw / 2);
      ctx.fillStyle = rate < 0 ? "#ff7a5c" : "#6fd2ff";
      ctx.fillRect(S(rate < 0 ? x0 + cw / 2 - f : x0 + cw / 2), S(yb), S(f), S(4));
    }
    ctx.font = `600 ${S(9.5)}px ${FONT}`;
    ctx.fillStyle = "rgba(176, 196, 222, 0.6)";
    ctx.fillText(t("CLOSING"), S(x0), S(yb + 15));
    ctx.textAlign = "right";
    ctx.fillText(t("RECEDING"), S(x0 + cw), S(yb + 15));
    ctx.textAlign = "center";
    ctx.font = `500 ${S(11)}px ${MONO}`;
    ctx.fillStyle = rate < 0 ? "#ffb0a0" : "#d9efff";
    ctx.fillText(txt("rate").replace(/^[▲▼]\s*/, ""), S(x0 + cw / 2), S(yb - 5));
    reg(
      x0,
      yb - 16,
      cw,
      34,
      t("Range rate"),
      t("How fast the distance changes — the bar grows left when closing in, right when drawing away"),
    );
    // the closest approach
    const ca = txt("ca");
    if (ca && ca !== "—") {
      const k = ca.indexOf(" · ");
      const [cv, ct] = k > 0 ? [ca.slice(0, k), ca.slice(k + 3)] : [ca, ""];
      const yc = 116;
      ctx.textAlign = "left";
      ctx.font = `700 ${S(9.5)}px ${FONT}`;
      ctx.fillStyle = "rgba(176, 196, 222, 0.6)";
      ctx.fillText(t("CLOSEST"), S(x0), S(yc - 12));
      ctx.font = `500 ${S(12)}px ${MONO}`;
      ctx.fillStyle = "#eef4fb";
      ctx.fillText(cv, S(x0), S(yc + 2));
      ctx.textAlign = "right";
      ctx.fillStyle = "#ffc85a";
      ctx.fillText(ct, S(x0 + cw), S(yc + 2));
      reg(x0, yc - 22, cw, 28, t("Closest approach"), t("The closest the path comes to the target, and in how long"));
    }
    // near the ground: the landing figures, one line
    if (hasGround) {
      const yg = 146;
      const items: [string, string][] = [
        ["ALT", txt("alt").split(" · ")[0]!],
        ["V/S", txt("vv")],
        ["GND", txt("vh")],
        ["T/W", txt("twr").split(" · ")[0]!],
      ];
      const colW = W / items.length;
      items.forEach(([l, v], j) => {
        ctx.textAlign = "left";
        ctx.font = `700 ${S(9)}px ${FONT}`;
        ctx.fillStyle = "rgba(176, 196, 222, 0.6)";
        ctx.fillText(l, S(j * colW + 2), S(yg - 11));
        ctx.font = `500 ${S(10.5)}px ${MONO}`;
        ctx.fillStyle = l === "V/S" && T.vv?.classList.contains("closing") ? "#ffb0a0" : "#eef4fb";
        ctx.fillText(v || "—", S(j * colW + 2), S(yg + 2), S(colW - 4));
      });
      reg(0, yg - 22, W, 28, t("Landing"), t("Radar altitude · vertical speed · ground speed · thrust over the local weight"));
    }
  }

  /**
   * The Ranger: its height and speed in large; the apsis bar — the orbit's lowest to highest point,
   * the ship on it (a periapsis under the ground: the ground and IMPACT; open orbits: ∞) —; three
   * dials: the inclination (the orbit's tilt drawn), the eccentricity (the ellipse's true shape), the
   * period (the ring of one orbit, the part flown since periapsis); the next event.
   */
  /** the craft panel's title: the craft flown (and those docked to it, the assembly's mass) */
  private telTitle: HTMLElement | null = null;
  private drawRangerInstr(i: Info) {
    if (this.telTitle) {
      const others = i.assembly.filter((v) => v !== i.vessel);
      const t = `${VESSELS[i.vessel].name}${others.length ? ` + ${others.map((v) => VESSELS[v].name).join(" + ")} · ${Math.round(i.mass / 1e3)} t` : ""}`;
      if (this.telTitle.textContent !== t) this.telTitle.textContent = t;
    }
    const st = i.status;
    if (!st) return;
    // (the F-35: its height and speed — an orbit, its impact and its dials mean nothing to a fighter)
    const o = isSpacecraft(i.vessel) ? st.orbit : null;
    const { ctx, dpr, W, reg } = this.instr(this.stCanvas, o ? (st.next ? 192 : 174) : 70);
    const S = (v: number) => v * dpr;
    const km = (x: number) =>
      !Number.isFinite(x)
        ? "∞"
        : Math.abs(x) >= 1e7
          ? `${(x / 1.495978707e8).toFixed(2)} ${auU()}`
          : Math.abs(x) >= 1e4
            ? `${Math.round(x).toLocaleString("en").replace(/,/g, " ")} km`
            : `${x.toFixed(1)} km`;
    const ms = (v: number) => (!Number.isFinite(v) ? "—" : Math.abs(v) >= 1e4 ? `${(v / 1e3).toFixed(2)} km/s` : `${v.toFixed(1)} m/s`);
    const small = (t: string, x: number, y: number, align: CanvasTextAlign = "left") => {
      ctx.textAlign = align;
      ctx.font = `700 ${S(9.5)}px ${FONT}`;
      ctx.fillStyle = "rgba(176, 196, 222, 0.6)";
      ctx.fillText(t, S(x), S(y));
    };
    const big = (t: string, x: number, y: number, col = "#ffffff", size = 15) => {
      ctx.textAlign = "left";
      ctx.font = `600 ${S(size)}px ${MONO}`;
      ctx.fillStyle = col;
      ctx.fillText(t, S(x), S(y), S(W / 2 - 6));
    };
    // height and speed
    const ht = shownHeight(i);
    small(ht.ground && !st.kerr ? t("ALTITUDE · GROUND") : t("ALTITUDE"), 2, 11);
    big(st.kerr ? `r ${st.kerr.r.toFixed(2)} M` : km(ht.m / 1e3), 2, 29);
    // (the speed the tapes show: over the ground or through the air near it — a Lander standing on its pad
    // once read 408.6 m/s, the Earth's turn —, relative to the body in space)
    const sp = shownSpeed(i, this.phase);
    const surf = sp.mode === "SRF";
    small(surf ? `${t("SPEED")} · ${sp.ref.toUpperCase()}` : t("SPEED"), W / 2 + 4, 11);
    big(ms(surf ? sp.v * C_MPS : st.speed), W / 2 + 4, 29);
    ctx.font = `500 ${S(10)}px ${MONO}`;
    ctx.fillStyle = st.vVert < 0 ? "#ffb0a0" : "#9fe3ff";
    ctx.textAlign = "left";
    if (Number.isFinite(st.vVert)) ctx.fillText(`${st.vVert >= 0 ? "▲" : "▼"} ${ms(Math.abs(st.vVert))}`, S(W / 2 + 4), S(42));
    reg(0, 0, W / 2, 44, t("Altitude"), t("Height above the surface of the body whose gravity dominates"));
    reg(W / 2, 0, W / 2, 46, t("Speed"), t("Speed relative to that body, and the vertical speed under it"));
    if (!o) {
      if (st.kerr) {
        small("E", 2, 58);
        big(st.kerr.E.toFixed(4), 14, 60, "#d9efff", 12);
        small("L", W / 2 + 4, 58);
        big(st.kerr.L.toFixed(3), W / 2 + 16, 60, "#d9efff", 12);
      }
      return;
    }
    // the apsis bar
    const pe = o.peKm,
      ap = o.apKm,
      alt = st.altKm;
    const yb = 62,
      xa = 10,
      xb = W - 10;
    // (the bar spans the orbit's heights, a margin round them — the ground too when it is within)
    const span = Math.max((Number.isFinite(ap) ? ap - pe : pe) * 0.12, Math.abs(alt) * 0.02, 1);
    const lo = Math.min(pe < 0 ? pe : pe - span, alt),
      hi = Number.isFinite(ap) ? Math.max(ap + span, alt) : Math.max(alt * 2, pe * 2, 1);
    const X = (h: number) => xa + ((h - lo) / Math.max(hi - lo, 1e-9)) * (xb - xa);
    // (the rail, faint, then the orbit's span on it)
    ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
    ctx.fillRect(S(xa), S(yb - 1), S(xb - xa), S(2));
    const grd = ctx.createLinearGradient(S(xa), 0, S(xb), 0);
    grd.addColorStop(0, "rgba(111, 210, 255, 0.55)");
    grd.addColorStop(1, Number.isFinite(ap) ? "rgba(111, 210, 255, 0.55)" : "rgba(111, 210, 255, 0)");
    ctx.fillStyle = grd;
    ctx.fillRect(S(X(Math.max(pe, lo))), S(yb - 1), S(X(Number.isFinite(ap) ? ap : hi) - X(Math.max(pe, lo))), S(2));
    const tick = (h: number, col: string) => {
      ctx.fillStyle = col;
      ctx.fillRect(S(X(h) - 0.75), S(yb - 6), S(1.5), S(12));
    };
    if (pe < 0) {
      // the ground inside the orbit: it hits
      ctx.fillStyle = "rgba(255, 90, 70, 0.25)";
      ctx.fillRect(S(X(lo)), S(yb - 5), S(X(0) - X(lo)), S(10));
      tick(0, "#ff5a46");
    } else tick(pe, "#6fd2ff");
    if (Number.isFinite(ap)) tick(ap, "#6fd2ff");
    else {
      ctx.fillStyle = "#6fd2ff";
      ctx.beginPath();
      ctx.moveTo(S(xb + 4), S(yb));
      ctx.lineTo(S(xb - 3), S(yb - 4));
      ctx.lineTo(S(xb - 3), S(yb + 4));
      ctx.fill();
    }
    // the ship on it
    halo(ctx, S(X(alt)), S(yb), S(11), "255, 200, 90", 0.45);
    ctx.save();
    ctx.translate(S(X(alt)), S(yb));
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "#ffc85a";
    ctx.fillRect(S(-3.5), S(-3.5), S(7), S(7));
    ctx.restore();
    small(pe < 0 ? t("IMPACT") : `PE ${o.tPe > 0 && Number.isFinite(o.tPe) ? `· ${fmtS(o.tPe)}` : ""}`, xa - 8, yb + 17);
    ctx.font = `500 ${S(11)}px ${MONO}`;
    ctx.fillStyle = pe < 0 ? "#ff8a70" : "#eef4fb";
    ctx.textAlign = "left";
    ctx.fillText(pe < 0 ? t("below ground") : km(pe), S(xa - 8), S(yb + 30));
    small(Number.isFinite(ap) ? `AP ${Number.isFinite(o.tAp) ? `· ${fmtS(o.tAp)}` : ""}` : t("ESCAPE"), xb + 8, yb + 17, "right");
    ctx.font = `500 ${S(11)}px ${MONO}`;
    ctx.fillStyle = "#eef4fb";
    ctx.textAlign = "right";
    ctx.fillText(Number.isFinite(ap) ? km(ap) : "∞", S(xb + 8), S(yb + 30));
    reg(0, yb - 12, W, 46, t("Apsides"), t("The orbit from its lowest point (periapsis) to its highest (apoapsis), and the ship on it"));
    // the dials
    const yd = 124,
      rd = 15;
    const dial = (cx: number, label: string, value: string, draw: () => void, tipL: string, tip: string) => {
      ctx.save();
      ctx.translate(S(cx), S(yd));
      ctx.strokeStyle = "rgba(111, 210, 255, 0.22)";
      ctx.lineWidth = S(1);
      ctx.beginPath();
      ctx.arc(0, 0, S(rd), 0, 2 * Math.PI);
      ctx.stroke();
      draw();
      ctx.restore();
      small(label, cx, yd + rd + 11, "center");
      ctx.font = `500 ${S(10.5)}px ${MONO}`;
      ctx.fillStyle = "#eef4fb";
      ctx.textAlign = "center";
      ctx.fillText(value, S(cx), S(yd + rd + 23));
      reg(cx - W / 6, yd - rd - 4, W / 3, 2 * rd + 32, tipL, tip);
    };
    const inc = (o.incDeg * Math.PI) / 180;
    dial(
      W / 6,
      "INCL.",
      `${o.incDeg.toFixed(1)}°`,
      () => {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
        ctx.beginPath();
        ctx.moveTo(S(-rd), 0);
        ctx.lineTo(S(rd), 0);
        ctx.stroke();
        ctx.strokeStyle = "#e07bff";
        ctx.lineWidth = S(2);
        ctx.beginPath();
        ctx.moveTo(S(-Math.cos(inc) * rd), S(Math.sin(inc) * rd));
        ctx.lineTo(S(Math.cos(inc) * rd), S(-Math.sin(inc) * rd));
        ctx.stroke();
      },
      t("Inclination"),
      t("The orbit's tilt to the body's equator (the white line): 0° equatorial, 90° polar"),
    );
    dial(
      W / 2,
      "ECC.",
      o.ecc.toFixed(3),
      () => {
        ctx.strokeStyle = "#6fe3a1";
        ctx.lineWidth = S(1.8);
        ctx.beginPath();
        if (o.ecc < 1) {
          const a = rd - 3,
            b = a * Math.sqrt(1 - o.ecc * o.ecc);
          ctx.ellipse(0, 0, S(a), S(b), 0, 0, 2 * Math.PI);
          ctx.stroke();
          ctx.fillStyle = "#6fd2ff";
          ctx.beginPath();
          ctx.arc(S(a * o.ecc), 0, S(2), 0, 2 * Math.PI);
          ctx.fill();
        } else {
          for (let t = -1.2; t <= 1.2; t += 0.05) {
            const x = rd - 4 - (Math.cosh(t) - 1) * 6,
              y = Math.sinh(t) * 6;
            if (t === -1.2) ctx.moveTo(S(x), S(y));
            else ctx.lineTo(S(x), S(y));
          }
          ctx.stroke();
        }
      },
      t("Eccentricity"),
      t("The orbit's shape: 0 a circle, under 1 an ellipse (drawn true), 1 and above an open, escaping path"),
    );
    const frac = Number.isFinite(o.period) && o.period > 0 && Number.isFinite(o.tPe) ? 1 - o.tPe / o.period : NaN;
    dial(
      (5 * W) / 6,
      t("PERIOD"),
      Number.isFinite(o.period) ? fmtS(o.period) : "—",
      () => {
        if (!Number.isFinite(frac)) return;
        ctx.strokeStyle = "#ffc85a";
        ctx.lineWidth = S(2.5);
        ctx.beginPath();
        ctx.arc(0, 0, S(rd), -Math.PI / 2, -Math.PI / 2 + frac * 2 * Math.PI);
        ctx.stroke();
        const a = -Math.PI / 2 + frac * 2 * Math.PI;
        ctx.fillStyle = "#ffc85a";
        ctx.beginPath();
        ctx.arc(S(Math.cos(a) * rd), S(Math.sin(a) * rd), S(3), 0, 2 * Math.PI);
        ctx.fill();
        ctx.font = `700 ${S(8.5)}px ${FONT}`;
        ctx.fillStyle = "rgba(255, 200, 90, 0.9)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${Math.round(frac * 100)}%`, 0, 0);
        ctx.textBaseline = "alphabetic";
      },
      t("Period"),
      t("The time one orbit takes; the ring: the part flown since the last periapsis"),
    );
    // the next event
    if (st.next) {
      const n = st.next;
      const hot = n.kind === "impact";
      const txt = tf(
        "{0} in {1}",
        n.kind === "exit"
          ? tf("Leaves {0}", n.name)
          : n.kind === "enter"
            ? tf("Enters {0}", n.name)
            : n.kind === "impact"
              ? tf("IMPACT · {0}", n.name)
              : t("The mouth"),
        fmtS(n.inS),
      );
      ctx.font = `700 ${S(11)}px ${FONT}`;
      ctx.fillStyle = hot ? "#ff7a5c" : "#ffc85a";
      ctx.textAlign = "left";
      ctx.fillText(`▸ ${txt.toUpperCase()}`, S(2), S(188));
      reg(0, 176, W, 16, t("Next"), t("The next event on the free-fall path"));
    }
  }

  /** the altitude tape's full scale [m], eased towards its goal */
  private altMax = 0;
  private altGoal = 0;

  /**
   * Altitude tape near a body (right): a gauge from its ground at the bottom to a round full scale
   * over the height (and the apoapsis, when near) — m, or km —, rescaled smoothly; the periapsis and
   * apoapsis marked (a periapsis under the ground: IMPACT), the column filled to the height, the
   * vertical speed as a bar beside it.
   */
  private bodyAltTape(ctx: CanvasRenderingContext2D, i: Info, x1: number, cy: number, hgt: number, dpr: number) {
    const wdt = 58 * dpr;
    const x0 = x1 - wdt;
    const st = i.status;
    const sf = i.surface;
    // the height [m] and the vertical speed [m/s]: the ground's figures near it, else the orbit's
    // (a giant's: no ground — its surface's height infinite —: the orbit's figures; an infinite scale's ticks never ended,
    // the page hung in a giant's clouds — P11 D5)
    const near = nearGround(i);
    const alt = Math.max(0, near ? sf!.alt : (st?.altKm ?? 0) * 1e3);
    if (!Number.isFinite(alt)) return;
    const vv = near ? sf!.vVert : (st?.vVert ?? 0);
    const o = st?.orbit;
    const pe = o ? o.peKm * 1e3 : NaN,
      ap = o && Number.isFinite(o.apKm) ? o.apKm * 1e3 : NaN;
    const nice = (x: number) => {
      const e = 10 ** Math.floor(Math.log10(x));
      const m = x / e;
      return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e;
    };
    const need = Math.max(alt, Number.isFinite(ap) && ap < 3 * Math.max(alt, 1) ? ap : 0, 10);
    const goal = nice(need * 1.15);
    if (!(this.altGoal > 0) || need > this.altGoal * 0.9 || need < this.altGoal * 0.3) this.altGoal = goal;
    this.altMax =
      this.altMax > 0 ? Math.exp(Math.log(this.altMax) + (Math.log(this.altGoal) - Math.log(this.altMax)) * 0.18) : this.altGoal;
    const hmax = this.altMax;
    const km = hmax >= 2000;
    const unit = km ? "km" : "m";
    const top = cy - hgt / 2,
      bot = cy + hgt / 2;
    const y = (h: number) => bot - Math.min(Math.max(h / hmax, 0), 1.02) * hgt;
    panelBg(ctx, x0, top, wdt, hgt, dpr);
    // the ground
    ctx.fillStyle = "rgba(150, 105, 60, 0.35)";
    ctx.fillRect(x0, bot - 3 * dpr, wdt, 3 * dpr);
    // the column filled to the height
    const g = ctx.createLinearGradient(0, bot, 0, top);
    g.addColorStop(0, "rgba(111, 210, 255, 0.05)");
    g.addColorStop(1, "rgba(111, 210, 255, 0.32)");
    ctx.fillStyle = g;
    ctx.fillRect(x0 + 2 * dpr, y(alt), 5 * dpr, bot - y(alt));
    // the scale
    const step = nice(hmax / 5);
    ctx.strokeStyle = "rgba(230, 236, 245, 0.55)";
    ctx.fillStyle = "rgba(230, 236, 245, 0.78)";
    ctx.lineWidth = 1 * dpr;
    ctx.font = `${10 * dpr}px ${MONO}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const fmt = (h: number) => {
      const u = km ? h / 1e3 : h;
      return u >= 100 || Number.isInteger(u) ? Math.round(u).toLocaleString(numLocale()) : u.toFixed(1);
    };
    for (let h = 0; h <= hmax * 1.0001; h += step / 2) {
      const major = Math.abs(h / step - Math.round(h / step)) < 1e-6;
      const yy = y(h);
      ctx.beginPath();
      ctx.moveTo(x0, yy);
      ctx.lineTo(x0 + (major ? 12 : 6) * dpr, yy);
      ctx.stroke();
      if (major) ctx.fillText(fmt(h), x0 + 15 * dpr, yy);
    }
    // periapsis, apoapsis (a periapsis under the ground: the impact)
    const mark = (h: number, col: string, txt: string) => {
      if (!Number.isFinite(h) || h > hmax * 1.02) return;
      const yy = y(h);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.moveTo(x0 + wdt - 16 * dpr, yy);
      ctx.lineTo(x0 + wdt, yy);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.textAlign = "right";
      ctx.font = `700 ${10.4 * dpr}px ${FONT}`;
      ctx.fillText(txt, x0 + wdt - 18 * dpr, yy - 6 * dpr);
      ctx.font = `${10 * dpr}px ${MONO}`;
    };
    // (a near-circular orbit: one mark for both)
    const same = Number.isFinite(pe) && Number.isFinite(ap) && pe >= 0 && Math.abs(ap - pe) < hmax * 0.03;
    // (on the ground the orbit's periapsis is deep under it — no impact to warn of, nothing to mark)
    if (Number.isFinite(pe) && !(i.landed || i.surface?.landed))
      mark(Math.max(pe, 0), pe < 0 ? RED : CYAN, pe < 0 ? t("IMPACT") : same ? "Pe·Ap" : "Pe");
    if (Number.isFinite(ap) && !same) mark(ap, CYAN, "Ap");
    // the vertical speed: a bar beside the tape, its length on a log scale (±10 km/s at the ends)
    if (Number.isFinite(vv)) {
      const k = Math.sign(vv) * Math.min(1, Math.log10(1 + Math.abs(vv)) / 4);
      const vy = k * (hgt / 2);
      ctx.fillStyle = vv < 0 ? "rgba(255, 150, 90, 0.9)" : "rgba(124, 214, 255, 0.9)";
      ctx.fillRect(x0 - 7 * dpr, Math.min(cy, cy - vy), 3 * dpr, Math.abs(vy));
      ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
      ctx.fillRect(x0 - 9 * dpr, cy, 7 * dpr, 1 * dpr);
    }
    const body = near ? (BODY_NAMES[sf!.body as Target] ?? sf!.body) : (st?.soiName ?? "");
    label(ctx, x0, top - 16 * dpr, tf("ALTITUDE · {0}", unit), near && sf!.landed ? tf("landed · {0}", body) : tf("above {0}", body), dpr);
    const u = km ? alt / 1e3 : alt;
    const main = u >= 1000 ? Math.round(u).toLocaleString(numLocale()) : u >= 100 ? u.toFixed(0) : u.toFixed(1);
    const vtxt = `${vv >= 0 ? "▲" : "▼"} ${Math.abs(vv) >= 1e3 ? `${(Math.abs(vv) / 1e3).toFixed(2)} km/s` : `${Math.abs(vv).toFixed(1)} m/s`}`;
    valueBox(ctx, x0 - 12 * dpr, Math.max(top + 12 * dpr, Math.min(bot - 12 * dpr, y(alt))), main, unit, vtxt, "right", dpr);
  }

  /** Altitude tape (right): r on a log scale with the orbit's landmarks and a vertical-speed bar. */
  private altTape(ctx: CanvasRenderingContext2D, i: Info, x1: number, cy: number, hgt: number, dpr: number) {
    const wdt = 58 * dpr;
    const x0 = x1 - wdt;
    const perDecade = hgt * 0.75;
    const L = Math.log10(i.r);
    const y = (r: number) => cy - (Math.log10(r) - L) * perDecade;
    panelBg(ctx, x0, cy - hgt / 2, wdt, hgt, dpr);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, cy - hgt / 2, wdt, hgt);
    ctx.clip();
    // the horizon: everything below is black
    const yH = y(i.rH);
    if (yH < cy + hgt / 2) {
      ctx.fillStyle = "rgba(255, 60, 40, 0.28)";
      ctx.fillRect(x0, yH, wdt, cy + hgt / 2 - yH);
    }
    ctx.strokeStyle = "rgba(230, 236, 245, 0.55)";
    ctx.fillStyle = "rgba(230, 236, 245, 0.75)";
    ctx.lineWidth = 1 * dpr;
    ctx.font = `${10 * dpr}px ${MONO}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const lo = L - hgt / 2 / perDecade,
      hi = L + hgt / 2 / perDecade;
    for (let e = Math.floor(lo); e <= Math.ceil(hi); e++) {
      for (const m of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
        const rr = m * 10 ** e;
        const yy = y(rr);
        if (yy < cy - hgt / 2 - 5 || yy > cy + hgt / 2 + 5) continue;
        const major = m === 1 || m === 2 || m === 5;
        ctx.beginPath();
        ctx.moveTo(x0, yy);
        ctx.lineTo(x0 + (major ? 12 : 6) * dpr, yy);
        ctx.stroke();
        if (major) ctx.fillText(`${rr}`, x0 + 15 * dpr, yy);
      }
    }
    // landmarks
    const mark = (rr: number, col: string, txt: string) => {
      const yy = y(rr);
      if (!Number.isFinite(yy) || yy < cy - hgt / 2 || yy > cy + hgt / 2) return;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.moveTo(x0 + wdt - 16 * dpr, yy);
      ctx.lineTo(x0 + wdt, yy);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.textAlign = "right";
      ctx.font = `600 ${10.4 * dpr}px ${FONT}`;
      ctx.fillText(txt, x0 + wdt - 18 * dpr, yy - 6 * dpr);
      ctx.textAlign = "left";
      ctx.font = `${10 * dpr}px ${MONO}`;
    };
    mark(i.rH, RED, t("HORIZON"));
    mark(i.photon, "#ffdc78", "PHOTON");
    mark(i.isco, "#78e696", "ISCO");
    if (this.s.sun) mark(starOrbitRadius(this.s), "#ffd36b", t("STAR"));
    const p = i.path;
    if (p && p.pts.length > 2) {
      const rs = p.pts.map((q) => Math.hypot(...q));
      mark(Math.min(...rs, i.r), CYAN, "Pe");
      if (p.fate === "continues") mark(Math.max(...rs, i.r), CYAN, "Ap");
    }
    ctx.restore();
    // vertical speed (radial 3-velocity), ±0.1 c over half the tape
    if (Number.isFinite(i.vr)) {
      const vy = Math.max(-1, Math.min(1, i.vr / 0.1)) * (hgt / 2);
      ctx.fillStyle = i.vr < 0 ? "rgba(255, 150, 90, 0.9)" : "rgba(124, 214, 255, 0.9)";
      ctx.fillRect(x0 - 7 * dpr, Math.min(cy, cy - vy), 3 * dpr, Math.abs(vy));
      ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
      ctx.fillRect(x0 - 7 * dpr, cy - hgt / 2, 3 * dpr, 1 * dpr);
      ctx.fillRect(x0 - 7 * dpr, cy + hgt / 2, 3 * dpr, 1 * dpr);
    }
    valueBox(ctx, x0 - 12 * dpr, cy, `${i.r.toFixed(2)}`, "M", `v_r ${i.vr >= 0 ? "+" : "−"}${Math.abs(i.vr).toFixed(3)} c`, "right", dpr);
    label(ctx, x0, cy - hgt / 2 - 16 * dpr, tf("ALTITUDE · {0}", "M"), "r · log", dpr);
  }

  // ------------------------------------------------------------------------------------ telemetry sparklines
  private drawTelemetry() {
    const c = this.telCanvas;
    const dpr = devicePixelRatio;
    const cw = Math.round((c.clientWidth || 250) * dpr),
      ch = Math.round((c.clientHeight || 150) * dpr);
    if (c.width !== cw || c.height !== ch) (c.width = cw), (c.height = ch);
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, cw, ch);
    const S = this.samples;
    if (S.length < 2) return;
    const w1 = S[S.length - 1]!.w;
    const si = S[S.length - 1]!.si;
    const rows: [keyof Sample, string, string, (v: number) => string][] = [
      [
        "speed",
        t("SPEED"),
        "#d6f55b",
        (v) => (si ? (v >= 1e4 ? `${(v / 1e3).toFixed(2)} km/s` : `${v.toFixed(1)} m/s`) : `${v.toFixed(3)} c`),
      ],
      [
        "r",
        "ALT",
        CYAN,
        (v) =>
          si
            ? Math.abs(v) >= 1e4
              ? `${Math.round(v).toLocaleString("en").replace(/,/g, " ")} km`
              : `${v.toFixed(1)} km`
            : `${v.toFixed(1)} M`,
      ],
      ["dtau", "dτ/dt", "#e07bff", (v) => v.toFixed(4)],
      ["g", t("THRUST"), AMBER, (v) => fmtG(v)],
    ];
    const rh = ch / rows.length;
    rows.forEach(([key, name, col, fmt], j) => {
      const y0 = j * rh;
      const vals = S.map((q) => q[key] as number).filter(Number.isFinite);
      if (!vals.length) return;
      let lo = Math.min(...vals),
        hi = Math.max(...vals);
      if (hi - lo < 1e-9) (lo -= 0.5 * Math.abs(lo) * 0.01 + 1e-6), (hi += 0.5 * Math.abs(hi) * 0.01 + 1e-6);
      const pad = (hi - lo) * 0.15;
      lo -= pad;
      hi += pad;
      const X = (w: number) => 56 * dpr + ((w - (w1 - 60)) / 60) * (cw - 62 * dpr);
      const Y = (v: number) => y0 + rh - 5 * dpr - ((v - lo) / (hi - lo)) * (rh - 12 * dpr);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
      ctx.lineWidth = 1 * dpr;
      ctx.beginPath();
      ctx.moveTo(56 * dpr, y0 + rh - 1 * dpr);
      ctx.lineTo(cw, y0 + rh - 1 * dpr);
      ctx.stroke();
      // area + line
      const g = ctx.createLinearGradient(0, y0, 0, y0 + rh);
      g.addColorStop(0, hexA(col, 0.28));
      g.addColorStop(1, hexA(col, 0));
      ctx.beginPath();
      let started = false;
      for (const q of S) {
        const v = q[key] as number;
        if (!Number.isFinite(v)) continue;
        if (!started) ctx.moveTo(X(q.w), Y(v)), (started = true);
        else ctx.lineTo(X(q.w), Y(v));
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5 * dpr;
      ctx.stroke();
      ctx.lineTo(X(w1), y0 + rh - 1 * dpr);
      ctx.lineTo(X(S[0]!.w), y0 + rh - 1 * dpr);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = "rgba(200, 208, 222, 0.6)";
      ctx.font = `600 ${10.4 * dpr}px ${FONT}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(name, 2 * dpr, y0 + 4 * dpr);
      ctx.fillStyle = "#fff";
      ctx.font = `500 ${10 * dpr}px ${MONO}`;
      ctx.fillText(fmt(vals[vals.length - 1]!), 2 * dpr, y0 + 16 * dpr);
    });
  }

  // ------------------------------------------------------------------------------------ effective potential
  /**
   * Kerr geodesic, radial equation: (Σ dr/dτ)² = R(r) = [E(r² + a²) − aL]² − Δ[r² + (L − aE)² + Q].
   * V(r): the energy at which r is a turning point (R = 0, future branch) for the ship's L and Q;
   * the ship moves where E ≥ V(r).
   */
  private drawPotential(i: Info) {
    const c = this.veff;
    const dpr = devicePixelRatio;
    const cw = Math.round((c.clientWidth || 290) * dpr),
      ch = Math.round((c.clientHeight || 120) * dpr);
    if (c.width !== cw || c.height !== ch) (c.width = cw), (c.height = ch);
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, cw, ch);
    // (the plot inset from the figures written in its corners)
    const pad = { t: 30 * dpr, b: 30 * dpr };
    ctx.save();
    ctx.translate(0, pad.t);
    const chP = ch - pad.t - pad.b;
    if (i.status?.orbit && !i.status.kerr) this.drawKepler(ctx, cw, chP, i.status);
    else if (i.region === "hole" && Number.isFinite(i.E)) this.drawWell(ctx, cw, chP, i);
    ctx.restore();
    this.drawOrbitText(ctx, cw, ch);
  }

  /** The orbit's figures in the plot's corners: what it is, the course; periapsis, apoapsis; the rest. */
  private drawOrbitText(ctx: CanvasRenderingContext2D, cw: number, ch: number) {
    const dpr = devicePixelRatio;
    const S = (v: number) => v * dpr;
    const O = this.orbitEls;
    const txt = (k: string) => O[k]?.textContent ?? "";
    const m = S(8);
    // (a soft vignette under the corners' text)
    const vg = ctx.createLinearGradient(0, 0, 0, ch);
    vg.addColorStop(0, "rgba(6, 10, 18, 0.55)");
    vg.addColorStop(0.2, "rgba(6, 10, 18, 0)");
    vg.addColorStop(0.8, "rgba(6, 10, 18, 0)");
    vg.addColorStop(1, "rgba(6, 10, 18, 0.55)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, cw, ch);
    ctx.textBaseline = "top";
    // the title: what it shows; its inclination and eccentricity (or E and L) under it
    const head = (this.orbitHead?.textContent ?? t("Orbit")).toUpperCase();
    const k = head.indexOf(" · ");
    ctx.textAlign = "left";
    ctx.font = `700 ${S(9.5)}px ${FONT}`;
    ctx.fillStyle = "rgba(176, 196, 222, 0.6)";
    ctx.fillText(k > 0 ? head.slice(0, k) : head, m, m);
    if (k > 0) {
      ctx.font = `700 ${S(13)}px ${FONT}`;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(head.slice(k + 3), m, m + S(11));
    }
    ctx.font = `500 ${S(10)}px ${MONO}`;
    ctx.fillStyle = "rgba(214, 226, 242, 0.7)";
    ctx.fillText(txt("el"), m, m + S(k > 0 ? 27 : 12));
    // the course: a badge in its colour
    const course = txt("course").toUpperCase();
    const hot = O.course?.classList.contains("hot");
    // (the French too: ORBITE, LIÉE)
    const inOrbit = /ORBIT|BOUND|LIÉE/.test(course);
    const c = hot ? "255, 90, 70" : inOrbit ? "111, 227, 161" : "255, 179, 92";
    ctx.font = `700 ${S(10.5)}px ${FONT}`;
    const tw = ctx.measureText(course).width;
    const bx = cw - m - tw - S(12),
      by = m - S(1);
    ctx.fillStyle = `rgba(${c}, 0.18)`;
    ctx.fillRect(bx, by, tw + S(12), S(16));
    ctx.fillStyle = `rgb(${c})`;
    ctx.fillRect(bx, by, S(2), S(16));
    ctx.textAlign = "right";
    ctx.fillText(course, cw - m - S(4), m + S(2));
    // periapsis and apoapsis: the height in figures, when in small
    const split = (t: string): [string, string] => {
      const j = t.indexOf(" · ");
      return j < 0 ? [t, ""] : [t.slice(0, j), t.slice(j + 3)];
    };
    const [pe, peT] = split(txt("pe")),
      [ap, apT] = split(txt("ap"));
    ctx.textBaseline = "bottom";
    const corner = (lbl: string, t: string, v: string, x: number, align: CanvasTextAlign) => {
      ctx.textAlign = align;
      ctx.font = `700 ${S(9.5)}px ${FONT}`;
      ctx.fillStyle = "rgba(176, 196, 222, 0.6)";
      ctx.fillText(t ? `${lbl} · ${t.toUpperCase()}` : lbl, x, ch - m - S(14));
      ctx.font = `500 ${S(11.5)}px ${MONO}`;
      ctx.fillStyle = "#eef4fb";
      ctx.fillText(v, x, ch - m);
    };
    corner("PE", peT, pe, m, "left");
    corner("AP", apT, ap, cw - m, "right");
  }

  /** The effective potential of the ship's Kerr orbit (L, Q): the well, the energy line, the ship. */
  private drawWell(ctx: CanvasRenderingContext2D, cw: number, ch: number, i: Info) {
    const dpr = devicePixelRatio;
    const a = i.spin,
      L = i.L,
      Q = i.Q,
      E = i.E;
    const V = (r: number) => {
      const r2 = r * r,
        a2 = a * a;
      const del = r2 - 2 * r + a2;
      const A = (r2 + a2) ** 2 - del * a2;
      const B = -4 * a * L * r;
      const C = a2 * L * L - del * (r2 + Q + L * L);
      const disc = B * B - 4 * A * C;
      return disc < 0 ? NaN : (-B + Math.sqrt(disc)) / (2 * A);
    };
    const r0 = i.rH * 1.02;
    const rMax = Math.max(i.r * 2.5, 40);
    const lx0 = Math.log(r0),
      lx1 = Math.log(rMax);
    const X = (r: number) => 30 * dpr + ((Math.log(r) - lx0) / (lx1 - lx0)) * (cw - 36 * dpr);
    const n = 160;
    const pts: [number, number][] = [];
    for (let j = 0; j <= n; j++) {
      const r = Math.exp(lx0 + ((lx1 - lx0) * j) / n);
      pts.push([r, V(r)]);
    }
    // the well: from the potential's minimum (outside the photon orbit) to the escape line and E
    const outer = pts.filter(([r, v]) => r > i.photon * 1.05 && Number.isFinite(v)).map((p) => p[1]);
    const vmin = outer.length ? Math.min(...outer) : E - 0.05;
    let lo = Math.min(vmin, E),
      hi = Math.max(E, 1);
    const span = Math.min(Math.max(hi - lo, 0.02), 0.35);
    lo -= span * 0.25;
    hi = lo + span * 1.5;
    const Y = (v: number) => ch - 16 * dpr - ((v - lo) / (hi - lo)) * (ch - 24 * dpr);
    const yc = (v: number) => Y(Math.min(Math.max(v, lo - span), hi + span));
    // the allowed region (V ≤ E): between the curve and the energy line, where the ship can move
    const g = ctx.createLinearGradient(0, Y(E), 0, Y(lo));
    g.addColorStop(0, "rgba(124, 214, 255, 0.28)");
    g.addColorStop(1, "rgba(124, 214, 255, 0.02)");
    ctx.fillStyle = g;
    let open = false;
    ctx.beginPath();
    for (const [r, v] of pts) {
      const xx = X(r);
      if (Number.isFinite(v) && v < E) {
        if (!open) ctx.moveTo(xx, Y(E)), (open = true);
        ctx.lineTo(xx, yc(v));
      } else if (open) {
        ctx.lineTo(xx, Y(E));
        ctx.closePath();
        open = false;
      }
    }
    if (open) ctx.lineTo(X(rMax), Y(E)), ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    let pen = false;
    for (const [r, v] of pts) {
      if (!Number.isFinite(v)) {
        pen = false;
        continue;
      }
      const yy = yc(v);
      if (!pen) ctx.moveTo(X(r), yy), (pen = true);
      else ctx.lineTo(X(r), yy);
    }
    // (its glow: the same path wide and faint first)
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(200, 225, 255, 0.12)";
    ctx.lineWidth = 6 * dpr;
    ctx.stroke();
    ctx.strokeStyle = "rgba(230, 236, 245, 0.9)";
    ctx.lineWidth = 1.6 * dpr;
    ctx.stroke();
    if (1 > lo && 1 < hi) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
      ctx.setLineDash([3 * dpr, 3 * dpr]);
      ctx.beginPath();
      ctx.moveTo(X(r0), Y(1));
      ctx.lineTo(X(rMax), Y(1));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(255, 255, 255, 0.4)";
      ctx.font = `600 ${10.4 * dpr}px ${FONT}`;
      ctx.textAlign = "right";
      ctx.fillText(t("E = 1 · escape"), cw - 4 * dpr, Y(1) - 8 * dpr);
    }
    ctx.beginPath();
    ctx.moveTo(X(r0), Y(E));
    ctx.lineTo(X(rMax), Y(E));
    ctx.strokeStyle = "rgba(124, 214, 255, 0.16)";
    ctx.lineWidth = 7 * dpr;
    ctx.stroke();
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 1.8 * dpr;
    ctx.stroke();
    // landmarks on the axis, the ship
    ctx.font = `600 ${9.8 * dpr}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const [rr, txt, col] of [
      [i.photon, "γ", "#ffdc78"],
      [i.isco, "ISCO", "#78e696"],
    ] as const) {
      ctx.fillStyle = col;
      ctx.fillRect(X(rr) - 0.5 * dpr, ch - 26 * dpr, 1 * dpr, 5 * dpr);
      ctx.fillText(txt, X(rr), ch - 20 * dpr);
    }
    const sx = X(i.r),
      sy = Y(E);
    halo(ctx, sx, sy, 13 * dpr, "255, 200, 90", 0.5);
    ctx.fillStyle = "#ffc85a";
    ctx.beginPath();
    ctx.arc(sx, sy, 4 * dpr, 0, 2 * Math.PI);
    ctx.fill();
    // which way it moves along r
    if (Number.isFinite(i.vr) && Math.abs(i.vr) > 1e-4) {
      ctx.strokeStyle = "#ffc85a";
      ctx.lineWidth = 1.6 * dpr;
      const d = Math.sign(i.vr) * 12 * dpr;
      ctx.beginPath();
      ctx.moveTo(sx + Math.sign(d) * 6 * dpr, sy);
      ctx.lineTo(sx + d + Math.sign(d) * 6 * dpr, sy);
      ctx.lineTo(sx + d + Math.sign(d) * 2 * dpr, sy - 3 * dpr);
      ctx.moveTo(sx + d + Math.sign(d) * 6 * dpr, sy);
      ctx.lineTo(sx + d + Math.sign(d) * 2 * dpr, sy + 3 * dpr);
      ctx.stroke();
    }
  }

  // ------------------------------------------------------------------------------------ attitude ball + arcs
  private drawBall(i: Info) {
    const c = this.ball;
    // (per-pixel sky/ground in JS: capped at 1.5× CSS resolution, redrawn 20 times a second)
    const dpr = Math.min(devicePixelRatio, 1.5);
    const size = Math.round(176 * dpr);
    if (c.width !== size) (c.width = size), (c.height = size);
    const ctx = c.getContext("2d")!;
    const C0 = size / 2;
    const R0 = size / 2 - 16 * dpr;
    const S = i.S;
    const body = (d: V3): V3 => [
      S[0][0] * d[0] + S[1][0] * d[1] + S[2][0] * d[2],
      S[0][1] * d[0] + S[1][1] * d[1] + S[2][1] * d[2],
      S[0][2] * d[0] + S[1][2] * d[1] + S[2][2] * d[2],
    ];
    if (!this.ballImg || this.ballImg.width !== size) this.ballImg = ctx.createImageData(size, size);
    const img = this.ballImg;
    const up = i.dirs.radialOut ? body(i.dirs.radialOut) : null;
    const px = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5 - C0) / R0,
          v = (C0 - y - 0.5) / R0;
        const q = u * u + v * v;
        const o = (y * size + x) * 4;
        if (q > 1) {
          px[o + 3] = 0;
          continue;
        }
        const d: V3 = [-u, v, Math.sqrt(1 - q)];
        let col: [number, number, number] = [28, 34, 44];
        if (up) {
          const e = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
          col = e > 0 ? [34, 88, 150] : [92, 60, 34];
          const lat = Math.asin(Math.max(-1, Math.min(1, e))) / (Math.PI / 6);
          if (Math.abs(lat - Math.round(lat)) < 0.035 / Math.max(Math.sqrt(1 - q), 0.2))
            col = Math.round(lat) === 0 ? [255, 255, 255] : [200, 206, 218];
        }
        const shade = 0.45 + 0.55 * Math.sqrt(1 - q);
        px[o] = col[0] * shade;
        px[o + 1] = col[1] * shade;
        px[o + 2] = col[2] * shade;
        px[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // the ball's figures: the pitch lines' degrees on the vertical through its centre, the cardinal
    // points on the horizon, the mode its markers are taken in (ORB · SRF · TGT · KERR)
    const north = i.dirs.north ? body(i.dirs.north) : null;
    ctx.font = `600 ${Math.round(10 * dpr)}px ${MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const label = (d: V3, t: string, col: string, dx = 0) => {
      if (d[2] < 0.2) return;
      const x = C0 - d[0] * R0 + dx,
        y = C0 - d[1] * R0;
      ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
      ctx.strokeText(t, x, y);
      ctx.fillStyle = col;
      ctx.fillText(t, x, y);
    };
    if (up) {
      // (the forward way along the ground: the ball's centre brought down to the horizon)
      const f0: V3 = [-up[0] * up[2], -up[1] * up[2], 1 - up[2] * up[2]];
      const fl = Math.hypot(...f0);
      if (fl > 1e-3) {
        const h: V3 = [f0[0] / fl, f0[1] / fl, f0[2] / fl];
        for (const deg of [-60, -30, 30, 60]) {
          const a = (deg * Math.PI) / 180;
          const d: V3 = [
            h[0] * Math.cos(a) + up[0] * Math.sin(a),
            h[1] * Math.cos(a) + up[1] * Math.sin(a),
            h[2] * Math.cos(a) + up[2] * Math.sin(a),
          ];
          // (beside the vertical: the nose's mark and the mode sit on it)
          label(d, String(Math.abs(deg)), "rgba(235, 240, 250, 0.9)", 16 * dpr);
        }
      }
      if (north) {
        const nh: V3 = [north[0] - up[0] * (north[0] * up[0] + north[1] * up[1] + north[2] * up[2]), 0, 0];
        const dn = north[0] * up[0] + north[1] * up[1] + north[2] * up[2];
        nh[1] = north[1] - up[1] * dn;
        nh[2] = north[2] - up[2] * dn;
        const nl = Math.hypot(...nh);
        if (nl > 1e-3) {
          const n: V3 = [nh[0] / nl, nh[1] / nl, nh[2] / nl];
          const e: V3 = [n[1] * up[2] - n[2] * up[1], n[2] * up[0] - n[0] * up[2], n[0] * up[1] - n[1] * up[0]];
          for (const [d, t] of [
            [n, "N"],
            [e, "E"],
            [[-n[0], -n[1], -n[2]] as V3, "S"],
            [[-e[0], -e[1], -e[2]] as V3, "W"],
          ] as [V3, string][])
            label(d, t, t === "N" ? "#ffc85a" : "rgba(235, 240, 250, 0.95)");
        }
      }
    }
    {
      const mode = hudMode(i, this.phase);
      const y = C0 - R0 * 0.62;
      ctx.font = `700 ${Math.round(10 * dpr)}px ${FONT}`;
      const w = ctx.measureText(mode).width + 10 * dpr;
      ctx.fillStyle = "rgba(4, 10, 18, 0.7)";
      ctx.fillRect(C0 - w / 2, y - 7 * dpr, w, 14 * dpr);
      ctx.fillStyle = mode === "TGT" ? COL.target! : "#7fe0ff";
      ctx.fillText(mode, C0, y + 0.5 * dpr);
    }
    const Ra = R0 + 9 * dpr;
    const arcGauge = (a0: number, a1: number, t: number, c0: string, c1: string, ccw: boolean) => {
      ctx.lineCap = "butt";
      ctx.lineWidth = 6 * dpr;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
      ctx.beginPath();
      ctx.arc(C0, C0, Ra, Math.min(a0, a1), Math.max(a0, a1));
      ctx.stroke();
      // ticks every 10 %
      ctx.lineWidth = 1 * dpr;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      for (let j = 0; j <= 10; j++) {
        const a = a0 + ((a1 - a0) * j) / 10;
        const r1 = Ra + (j % 5 === 0 ? 6 : 4) * dpr;
        ctx.beginPath();
        ctx.moveTo(C0 + Math.cos(a) * (Ra + 3 * dpr), C0 + Math.sin(a) * (Ra + 3 * dpr));
        ctx.lineTo(C0 + Math.cos(a) * r1, C0 + Math.sin(a) * r1);
        ctx.stroke();
      }
      if (t > 0.001) {
        const g = ctx.createLinearGradient(0, size, 0, 0);
        g.addColorStop(0, c0);
        g.addColorStop(1, c1);
        ctx.strokeStyle = g;
        ctx.lineWidth = 6 * dpr;
        ctx.beginPath();
        ctx.arc(C0, C0, Ra, a0, a0 + (a1 - a0) * t, ccw);
        ctx.stroke();
      }
    };
    // left: throttle (bottom → top), right: g-load relative to the engine's full thrust
    const thrK = Math.max(0, Math.min(1, i.throttle));
    arcGauge(Math.PI * 0.64, Math.PI * 1.36, thrK, "#ff6a2c", "#ffd27a", false);
    const gl = Math.max(0, Math.min(1, i.accel / Math.max(i.engine.max, 1e-12)));
    arcGauge(Math.PI * 0.36, -Math.PI * 0.36, gl, "#3b8cff", "#9fe3ff", true);
    // (the throttle, the g-load, the engine and the tank: the readout above the ball)
    const gUnit = 2.99792458e8 ** 2 / (1476.625 * this.s.massSolar) / G0;
    const fu = i.engine.fuel;
    const R = this.ballRead;
    if (R) {
      R.thr.textContent = `${Math.round(thrK * 100)}%${i.precision ? ` ${t("FINE")}` : ""}`;
      R.g.textContent = i.accel > 0 ? fmtG(i.accel * gUnit) : "0 g";
      const je = i.engine.jet;
      const hl = i.heli;
      R.eng.textContent = hl
        ? `${tf("TORQUE {0} %", Math.round(Math.max(...hl.torque) * 100))} · ${tf("ROTOR {0} %", Math.round(hl.nr * 100))} · ${tf("FUEL {0} kg", Math.round(hl.fuel))} · ${hl.go ? `${t("AUTO")} → ${hl.go.name}` : hl.ap ? t("AUTOPILOT") : t(HELI_SHORT[hl.mode])}`
        : je
          ? `F135 · ${je.kg <= 0 ? t("FLAMEOUT") : tf("FUEL {0} kg", Math.round(je.kg).toLocaleString(numLocale()))}`
          : `${i.engine.kind === "crew" ? t("CREW") : t("CINEMA")} ${fmtG(i.engine.max * gUnit)}${fu ? ` · ${fu.empty ? t("TANK EMPTY") : `${t("PROP")} ${Math.round(fu.fraction * 100)}% · Δv ${fmtDvLeft(fu.dvLeft)}`}` : ""}`;
      R.eng.classList.toggle("hot", hl ? hl.over > 1.04 || hl.fuel < 48 : !!fu && (fu.empty || fu.fraction < 0.15));
    }
    // rotation rates: short bars (pitch right side, yaw bottom)
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = "rgba(255, 200, 90, 0.9)";
    const w = i.omega;
    const bar = (mid: number, v: number) => {
      const k = Math.max(-1, Math.min(1, v / 0.75)) * 0.4;
      if (Math.abs(k) < 0.01) return;
      ctx.beginPath();
      ctx.arc(C0, C0, R0 - 3 * dpr, Math.min(mid, mid + k), Math.max(mid, mid + k));
      ctx.stroke();
    };
    bar(0, w[0]);
    bar(Math.PI / 2, -w[1]);
    // orbital markers
    const r = 8 * dpr;
    ctx.lineWidth = 1.8 * dpr;
    for (const k of [
      "prograde",
      "retrograde",
      "radialOut",
      "radialIn",
      "normal",
      "antinormal",
      "target",
      "burn",
      "maneuver",
      "tgtPrograde",
    ] as const) {
      if (k === "maneuver" && i.dirs.burn) continue;
      const dd = i.dirs[k];
      if (!dd) continue;
      const b = body(dd);
      let x = -b[0],
        y = b[1];
      let alpha = 1;
      if (b[2] < 0) {
        const l = Math.hypot(x, y) || 1;
        (x /= l), (y /= l), (alpha = 0.4);
      }
      ctx.globalAlpha = alpha;
      marker(ctx, GLYPH[k]!, C0 + x * (R0 - r), C0 - y * (R0 - r), r, COL[k]!);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#ffc85a";
    ctx.lineWidth = 2.2 * dpr;
    ctx.beginPath();
    ctx.moveTo(C0 - 18 * dpr, C0);
    ctx.lineTo(C0 - 7 * dpr, C0);
    ctx.lineTo(C0, C0 + 6 * dpr);
    ctx.lineTo(C0 + 7 * dpr, C0);
    ctx.lineTo(C0 + 18 * dpr, C0);
    ctx.stroke();
  }

  // ------------------------------------------------------------------------------------ map
}

// ------------------------------------------------------------------------------------ drawing helpers

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/**
 * A glow round a point: a radial gradient (rgb "r, g, b"). Never the canvas's shadowBlur — a
 * Gaussian blur the GPU runs per draw, every frame, beside the tracer (240 of them halved the frame rate).
 */
function halo(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number) {
  // (a mark with no place — a direction gone NaN upstream — is not drawn: a drawing never throws)
  if (!Number.isFinite(x) || !Number.isFinite(y) || !(r > 0)) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb}, ${a})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fill();
}

/** A tape's background: a vertical gradient that fades at both ends, corner brackets. */
function panelBg(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, dpr: number) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "rgba(8, 12, 20, 0)");
  g.addColorStop(0.18, "rgba(8, 12, 20, 0.5)");
  g.addColorStop(0.82, "rgba(8, 12, 20, 0.5)");
  g.addColorStop(1, "rgba(8, 12, 20, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(124, 214, 255, 0.35)";
  ctx.lineWidth = 1 * dpr;
  const c = 8 * dpr;
  ctx.beginPath();
  ctx.moveTo(x, y + c);
  ctx.lineTo(x, y);
  ctx.lineTo(x + c, y);
  ctx.moveTo(x + w - c, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + c);
  ctx.moveTo(x, y + h - c);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.moveTo(x + w - c, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - c);
  ctx.stroke();
}

/** The current value of a tape: a pointer box with a big number, its unit and a sub-line. */
/** A Δv given in c, as a pilot reads it: m/s, km/s — c only when relativistic. */
function fmtDvC(c: number) {
  const ms = c * C_MPS;
  if (c >= 0.01) return `${c.toFixed(3)} c`;
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} km/s` : `${ms.toFixed(ms < 10 ? 1 : 0)} m/s`;
}

function valueBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  cy: number,
  value: string,
  unit: string,
  sub2: string,
  side: "left" | "right",
  dpr: number,
) {
  // (as wide as the figures and the unit, side by side: they overlapped when the unit was km/s)
  ctx.font = `600 ${12.2 * dpr}px ${FONT}`;
  const uw = ctx.measureText(unit).width;
  ctx.font = `600 ${17 * dpr}px ${MONO}`;
  const w = ctx.measureText(value).width + uw + 22 * dpr;
  const hgt = 24 * dpr;
  const x0 = side === "left" ? x : x - w;
  const tip = side === "left" ? x0 - 7 * dpr : x0 + w + 7 * dpr;
  ctx.fillStyle = "rgba(6, 10, 18, 0.82)";
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.4 * dpr;
  ctx.beginPath();
  if (side === "left") {
    ctx.moveTo(tip, cy);
    ctx.lineTo(x0, cy - hgt / 2);
    ctx.lineTo(x0 + w, cy - hgt / 2);
    ctx.lineTo(x0 + w, cy + hgt / 2);
    ctx.lineTo(x0, cy + hgt / 2);
  } else {
    ctx.moveTo(tip, cy);
    ctx.lineTo(x0 + w, cy - hgt / 2);
    ctx.lineTo(x0, cy - hgt / 2);
    ctx.lineTo(x0, cy + hgt / 2);
    ctx.lineTo(x0 + w, cy + hgt / 2);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(value, x0 + 8 * dpr, cy + 1 * dpr);
  ctx.fillStyle = AMBER;
  ctx.font = `600 ${12.2 * dpr}px ${FONT}`;
  ctx.textAlign = "right";
  ctx.fillText(unit, x0 + w - 7 * dpr, cy + 1 * dpr);
  ctx.fillStyle = "rgba(220, 228, 240, 0.75)";
  ctx.font = `${10 * dpr}px ${MONO}`;
  ctx.textAlign = side === "left" ? "left" : "right";
  ctx.fillText(sub2, side === "left" ? x0 : x0 + w, cy + hgt / 2 + 10 * dpr);
}

function label(ctx: CanvasRenderingContext2D, x: number, y: number, title: string, sub2: string, dpr: number) {
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = AMBER;
  ctx.font = `700 ${11.6 * dpr}px ${FONT}`;
  ctx.fillText(title, x, y - 10 * dpr);
  ctx.fillStyle = "rgba(200, 208, 222, 0.55)";
  ctx.font = `600 ${10.4 * dpr}px ${FONT}`;
  ctx.fillText(sub2, x, y);
}

/** The marker's glyph as a small SVG, for the buttons. */
function glyphSvg(kind: string, col: string) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "-12 -12 24 24");
  svg.setAttribute("class", "fl-glyph");
  const d =
    kind === "prograde"
      ? "M-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M0 -5V-10M-5 0H-10M5 0H10"
      : kind === "retrograde"
        ? "M-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M-3.5 -3.5L3.5 3.5M3.5 -3.5L-3.5 3.5"
        : kind === "target"
          ? "M-6 -6H6V6H-6Z"
          : "M-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M-4 0H4M0 -4V4";
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", d);
  p.setAttribute("fill", "none");
  p.setAttribute("stroke", col);
  p.setAttribute("stroke-width", "2");
  svg.append(p);
  return svg;
}

/** The Δv left in the tank (c) in m/s, km/s — or c, past a hundredth of it. */
function fmtDvLeft(c: number) {
  const v = c * 2.99792458e8;
  return c >= 0.01 ? `${c.toFixed(2)} c` : v >= 1e4 ? `${(v / 1e3).toFixed(1)} km/s` : `${Math.round(v)} m/s`;
}

function fmtG(g: number) {
  // (a residue — a spool's tail, a rounding — is no acceleration)
  if (!(g >= 1e-6)) return "0 g";
  return g >= 1e4 ? `${g.toExponential(1)} g` : g >= 100 ? `${g.toFixed(0)} g` : `${g.toPrecision(3)} g`;
}

/** a helicopter's control system's way, in short */
const HELI_SHORT = { gtc: "HANDS-ON HOVER", att: "ATTITUDE", sas: "DAMPED", off: "BARE" } as const;

/** The flight's alerts this frame (hud/alerts.ts), in the player's units: the alarms' desk's (audio/alarmdesk.ts), each frame. */
export const flightAlerts = (i: Omit<Parameters<typeof alertsOf>[0], "animate" | "fmtM" | "fPress">, s: Settings) =>
  alertsOf({ ...i, animate: s.animate, fmtM: (x) => fmtM(x, s), fPress: unitsFor(s).fPress });

/** A coordinate time in M, with its duration for the chosen mass. */
function fmtM(t: number, s: Settings) {
  const sec = t * 4.925490947e-6 * s.massSolar;
  const d =
    sec < 120
      ? `${sec.toFixed(0)} s`
      : sec < 7200
        ? `${(sec / 60).toFixed(0)} min`
        : sec < 172800
          ? `${(sec / 3600).toFixed(1)} h`
          : `${(sec / 86400).toFixed(1)} ${dayU()}`;
  return `${t.toFixed(0)} M (${d})`;
}

/** A clock: elapsed time for the chosen mass, as d hh:mm:ss. */
function fmtClock(tM: number, s: Settings) {
  const sec = Math.max(0, tM * 4.925490947e-6 * s.massSolar);
  // (years for long flights: Julian years)
  if (sec >= 365.25 * 86400) {
    const y = Math.floor(sec / (365.25 * 86400));
    return `${y}y ${Math.floor((sec - y * 365.25 * 86400) / 86400)}d`;
  }
  const d = Math.floor(sec / 86400);
  const hh = Math.floor((sec % 86400) / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  const ss = Math.floor(sec % 60);
  const p = (n: number) => String(n).padStart(2, "0");
  return d > 0 ? `${d}d ${p(hh)}:${p(mm)}` : `${p(hh)}:${p(mm)}:${p(ss)}`;
}
