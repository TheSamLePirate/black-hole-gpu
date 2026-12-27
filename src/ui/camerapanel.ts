// The camera panel: one place for the camera in every mode. Without the ship: where it stands (around
// the target, following it, free, on a tripod, falling freely), where it looks (locked on the target or
// free), the lens (a focal length, the telescope), the target (a search, the bodies by kind, framing
// it, going there), the relativistic observer's motion and the cinematics. With the ship: its views
// (on board, outside: around it, free, a fly-by) with the same look, lens and target. Opened by the
// toolbar's camera button, the flight HUD's view button, or C / Y / V and Tab from the keyboard.

import { FLY_SPEED_MAX, FLY_SPEED_MIN } from "../camera/speed";
import { EXPOSURE_EV_MAX, EXPOSURE_EV_MIN, focalMmToFov, fovToFocalMm } from "../camera/optics";
import { SHOTS, type Shot } from "../cine/brain";
import { fmtDuration } from "./voyagehud";
import type { CameraController } from "../controls";
import { TELE_MIN } from "../controls";
import { onEscape } from "./keys";
import { cameraFrame } from "../camera";
import { MOUNTS, mountKeys, type Mount } from "../mounts";
import type { Settings, Target } from "../settings";
import { BODY_NAMES, isCraftLike } from "../targeting";
import { SOLAR_BODIES } from "../system/solar";
import { fmtAngle } from "./telescope";
import { el as h } from "./kit";
import { t, tf, tr } from "../i18n";
import { store } from "../util/storage";
import { issCameraList } from "../camera/iss-view";
import type { IssCameraId } from "../system/iss-cameras";
import { fleet } from "../fleet";
import { VESSEL_IDS, VESSELS } from "../vessels";
import { VOYAGE_NUM, VOYAGE_WALLS } from "../settings/bounds";
import { AIRPORT_MODES, type AirportMode } from "../cine/airport";
import { airportByCode, airportMode, airportNext, airportLaunch, airportState, airportStop } from "../controller/airportview";

/** The airport's directors: their names and what they film (PLAN-AEROPORT-AAA). */
export const AIRPORT_MODE_LABEL: Record<AirportMode, string> = {
  cinema: t("Cinema"),
  auto: t("Auto"),
  lineup: t("Line-up"),
  wing: t("Wing"),
  tower: t("Tower"),
  threshold: t("Threshold"),
  touchdown: t("Runway side"),
  rotation: t("Rotation"),
  climbout: t("Climb-out"),
  chase: t("Chase"),
  cockpit: t("Cockpit"),
  drone: t("Drone"),
  headon: t("Head-on"),
  wheels: t("Main gear"),
  camcar: t("Camera car"),
  establishing: t("Airport wide"),
  panorama: t("Panorama"),
  stack: t("Stacked finals"),
  apron: t("Apron"),
  holdshort: t("Holding short"),
};
export const AIRPORT_MODE_HELP: Record<AirportMode, string> = {
  cinema: t(
    "The film's director: each phase's shots drawn by turns, held 6 to 12 s — the tower, beside it, behind it, aboard, the drone —, the threshold, the touchdown, the rotation and the climb-out never missed",
  ),
  lineup: t("A departure lined up, from behind it at the runway's start, a long lens down the runway"),
  wing: t("Beside it in formation, out of its wing"),
  auto: t(
    "Cuts between the shots as it comes: a landing from the tower, behind it, under it at the threshold, the touchdown from the runway's side; a take-off from the tower, its rotation from the runway's side, under its climb-out",
  ),
  tower: t("From the control tower, a long lens following it all the way"),
  threshold: t("A spotter under the approach: it passes overhead, wheels and flaps out"),
  touchdown: t("On the runway's side at the touchdown zone: the flare, the smoke of the tyres, the reversers"),
  rotation: t("On the runway's side where it rotates: the nose up, the wheels leaving the runway"),
  climbout: t("Under its climb-out past the runway's end: it comes up, gear folding, overhead"),
  chase: t("Behind it and a little above, its turns followed"),
  cockpit: t("At its pilots' eye, looking down the runway"),
  drone: t("A drone's slow crane round it"),
  headon: t("The final head-on from beyond the runway's end, a long lens: it grows in the frame as it comes"),
  wheels: t("Low beside the touchdown zone, tight on the main gear: the contact, the tyres' smoke"),
  camcar: t("A camera car alongside the roll, at its pace"),
  establishing: t("The airport from high and wide: the runway, the aircraft on its final or its roll"),
  panorama: t("From a terminal's roof: the one filmed and the aircraft about it, all in the frame"),
  stack: t("Beyond the runway's end, a long lens up the approach: the finals one behind the other"),
  apron: t("The airport's life: an aircraft taxiing across the apron, followed from above, the parked ones behind"),
  holdshort: t("Low behind an aircraft holding short: the landing beyond it"),
};
/** Seconds to the event, as m:ss. */
const fmtEta = (s: number) => {
  const x = Math.max(0, Math.round(s));
  return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`;
};

/** The camera's placements without the ship: the rig's four, and falling freely (gravity). */
export type View = Settings["rotation"] | "fall";
export const VIEWS: View[] = ["orbit", "follow", "free", "tripod", "fall"];
export const VIEW_LABEL: Record<View, string> = {
  orbit: t("Around"),
  follow: t("Follow"),
  free: t("Free"),
  tripod: t("Tripod"),
  fall: t("Free fall"),
};
export const VIEW_HELP: Record<View, string> = {
  orbit: t("Circles the target — drag to turn about it, scroll to come closer"),
  follow: t("Moves with the target — drag to look around, fly to shift the camera"),
  free: t("Flies freely, carried by the nearest world — drag to look around"),
  tripod: t("Fixed on the nearest world, turning with it — a time-lapse's camera (⇧T: set down on the ground)"),
  fall: t("A massive body in free fall along its geodesic — the keys thrust"),
};
/** Their glyphs (24 × 24 line icons). */
const VIEW_ICON: Record<View, string> = {
  orbit:
    '<circle cx="12" cy="12" r="2.6" class="f"/><ellipse cx="12" cy="12" rx="9" ry="4.2"/><circle cx="20.2" cy="10.4" r="1.5" class="f"/>',
  follow: '<circle cx="15" cy="12" r="3" class="f"/><path d="M3 12h6M6 9l3 3-3 3"/><path d="M18.5 7.5a6.5 6.5 0 0 1 0 9"/>',
  free: '<path d="M12 3l3 7h6l-5 4 2 7-6-4-6 4 2-7-5-4h6z"/>',
  tripod: '<path d="M12 5v6M12 11l-6 9M12 11l6 9M12 11v9"/><rect x="8.5" y="3" width="7" height="4" rx="1"/>',
  fall: '<circle cx="12" cy="7" r="3" class="f"/><path d="M12 12v8M8 16l4 4 4-4"/><path d="M5 4.5a9 9 0 0 0 0 5M19 4.5a9 9 0 0 1 0 5"/>',
};
const MOUNT_ICON = {
  on: '<path d="M4 16l8-11 8 11-8-3z"/><circle cx="12" cy="10.5" r="1.4" class="f"/>',
  around: VIEW_ICON.orbit,
  free: VIEW_ICON.free,
  flyby: '<path d="M3 17c4-1 8-5 11-10"/><path d="M11 6l3 1 1-3"/><path d="M17 20v-5l-3-2"/><circle cx="17" cy="12" r="1.3" class="f"/>',
  director:
    '<rect x="3" y="8" width="12" height="9" rx="1.5"/><path d="M15 11l6-3v9l-6-3"/><circle cx="7" cy="5" r="2"/><circle cx="12" cy="5" r="2"/>',
  station:
    '<rect x="3" y="9" width="18" height="6" rx="1"/><path d="M8 9V4M16 9V4M8 15v5M16 15v5"/><circle cx="12" cy="12" r="1.5" class="f"/>',
  target: '<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.5" class="f"/>',
  missile: '<path d="M4 20l13-13M17 7l-1 5-4-4 5-1zM4 20l3-1-2-2-1 3z"/>',
};
const ICON = {
  look: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.4" class="f"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/>',
  tele: '<path d="M3 14l13-6 2 4-13 6z"/><path d="M16 8l3-1.5 2 4-3 1.5"/><path d="M9 16l-2 5M11 15l3 6"/>',
  mouse: '<rect x="7" y="3" width="10" height="16" rx="5"/><path d="M12 3v6"/>',
  level: '<path d="M3 13h18"/><path d="M6 17h12" opacity=".5"/><circle cx="12" cy="9" r="2.2"/>',
  ahead: '<path d="M4 12h13M13 7l5 5-5 5"/>',
  frame: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><circle cx="12" cy="12" r="3" class="f"/>',
  go: '<path d="M5 19L19 5M10 5h9v9"/>',
  ground: '<path d="M2 20h20"/><path d="M12 6v6M12 12l-5 8M12 12l5 8"/><rect x="9" y="3" width="6" height="4" rx="1"/>',
  orbit: '<path d="M19.2 8.4A8 8 0 1 1 15.6 4.9"/><circle cx="12" cy="12" r="2.2" class="f"/><circle cx="18" cy="6" r="2" class="f"/>',
  dive: '<path d="M12 3v14"/><path d="M6.5 12.5 12 18l5.5-5.5"/><path d="M5 21h14"/>',
  journey:
    '<ellipse cx="6" cy="12" rx="2.2" ry="6"/><ellipse cx="18" cy="12" rx="2.2" ry="6"/><path d="M6 6c4 3 8 3 12 0M6 18c4-3 8-3 12 0"/>',
};

/** The targets' colours (the list's dots, the toolbar's chip, the markers). */
export const BODY_COLOURS: Record<Target, string> = {
  hole: "255, 179, 92",
  star: "255, 217, 138",
  wormhole: "159, 184, 255",
  barycentre: "235, 240, 255",
  miller: "140, 210, 220",
  mann: "220, 232, 245",
  k2: "255, 190, 120",
  edmunds: "220, 170, 120",
  iss: "95, 255, 208",
  h145: "255, 206, 120",
  ec130: "255, 176, 120",
  jwst: "255, 212, 92",
  soho: "255, 158, 92",
  ranger: "255, 214, 120",
  lander: "255, 160, 200",
  endurance: "200, 225, 255",
  shuttle: "255, 244, 230",
  f35: "190, 200, 210",
  a320: "236, 238, 242",
  drone: "255, 120, 60",
  sun: "255, 236, 170",
  mercury: "190, 180, 170",
  venus: "240, 220, 170",
  earth: "120, 180, 255",
  moon: "210, 210, 210",
  mars: "240, 130, 90",
  phobos: "170, 150, 130",
  deimos: "170, 150, 130",
  ceres: "180, 180, 180",
  jupiter: "230, 200, 160",
  io: "240, 220, 120",
  europa: "220, 210, 190",
  ganymede: "190, 180, 170",
  callisto: "160, 150, 140",
  saturn: "235, 215, 160",
  mimas: "210, 210, 210",
  enceladus: "240, 245, 255",
  tethys: "220, 220, 220",
  dione: "210, 210, 210",
  rhea: "210, 210, 210",
  titan: "235, 170, 90",
  iapetus: "200, 190, 170",
  uranus: "160, 220, 230",
  neptune: "110, 150, 255",
  triton: "220, 210, 220",
  pluto: "220, 190, 160",
  charon: "190, 190, 190",
};

/** The relativistic observer's motion (settings.motion) as offered: the rest are the controller's. */
const OBSERVER: [Settings["motion"], string, string][] = [
  ["static", t("Carried"), t("At rest where the camera is carried (a world, the star's frame, the centre of mass)")],
  ["orbit", t("Orbiting"), t("On a circular orbit: aberration and Doppler of the orbital speed")],
  ["infall", t("Falling"), t("Falling from rest at infinity (the rain frame): the sky crowds ahead")],
  ["forward", t("Boost"), t("Moving forwards at β: the searchlight effect")],
];

/** The worlds one can stand on: our planets and moons with a ground, Gargantua's three. */
const SOLID = new Set<Target>([
  ...SOLAR_BODIES.filter((b) => b.kind === "planet" && b.surface !== "gas").map((b) => b.id as Target),
  "miller",
  "mann",
  "edmunds",
]);

/** A lens's focal lengths on a 35 mm frame [mm], and the telescope's. */
const LENSES = [14, 24, 35, 50, 85, 200, 600];
const SCOPES = [2000, 8000, 20000, 70000];
/** The slider's ranges of focal length [mm]: a lens, the telescope. */
const LENS_RANGE: [number, number] = [8, fovToFocalMm(1)];
const SCOPE_RANGE: [number, number] = [300, fovToFocalMm(TELE_MIN)];

export type CameraPanelTab = "view" | "optics" | "director" | "target";
const CP_TAB_KEY = "kerr.campanel.tab";

const DIRECTOR_SHOT_LABELS: Record<Shot | "auto", { fr: string; en: string }> = {
  auto: { fr: "Auto (Réalisateur)", en: "Auto (Director)" },
  chase: { fr: "Poursuite", en: "Chase" },
  orbit: { fr: "Orbite", en: "Orbit" },
  pass: { fr: "Passage (Fly-by)", en: "Fly-by" },
  tracking: { fr: "Suivi sol", en: "Ground tracking" },
  planet: { fr: "Limbe planète", en: "Planet limb" },
  system: { fr: "Destination", en: "Destination" },
};

export interface CameraPanelDeps {
  settings: Settings;
  camera: CameraController;
  /** the view without the ship: a placement or falling freely */
  view(): View;
  setView(v: View): void;
  setMount(m: Mount): void;
  /** a cinematic started (or stopped) */
  cinematic(c: "orbit" | "dive" | "journey"): void;
  /** the camera taken to a body (anywhere in the world: through the wormhole too); why not, or null */
  goTo(b: Target): string | null;
  /** the camera on a tripod on a world's ground (the target, the nearest), facing the horizon; why not, or null */
  standOn(b?: Target): string | null;
  /** settings the panel changed (routed like the settings panel's) */
  changed(keys: (keyof Settings)[]): void;
  /** (Q6-ISS ISS4) the view through a live stream's camera on the station, or back from it — main.ts issCameraView, TARS's and
   *  __bh's too; why not, or null */
  issCameraView?(id: IssCameraId | "back"): string | null;
  /** (Q6-ISS) the ISS's camera view left by another view chosen: its response off */
  issCameraOff?(): void;
  /** the voyage to a target as the settings would make it, on straight lines (null: none there) */
  voyagePreview?(b: Target): { T: number; Tau: number; betaPeak: number; g: number } | null;
  toast(t: string): void;
  /** the free camera out (F3) or back */
  spectate?(on: boolean): void;
  /** unified telescope toggle (main.ts toggleTelescope: drops tripod on foot, clears sidereal star) */
  toggleTelescope?(): void;
}

const svg = (body: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const fmtFocal = (f: number) => (f >= 1e4 ? `${(f / 1e3).toFixed(f >= 1e5 ? 0 : 1)} m` : `${Math.round(f)} mm`);

export class CameraPanel {
  readonly el = h("div");
  private filter = "";
  private activeTab: CameraPanelTab = "view";
  private statusMode = h("span", "cp-mode");
  private statusText = h("span", "cp-carried");
  private lensValue = h("span", "cp-value");
  private lensRange = h("input") as HTMLInputElement;
  private lastKey = "";

  constructor(private d: CameraPanelDeps) {
    const saved = store.get(CP_TAB_KEY);
    if (saved === "view" || saved === "optics" || saved === "director" || saved === "target") this.activeTab = saved;
    this.el.id = "cam-pop";
    this.el.hidden = true;
    document.body.append(this.el);
  }

  /** Switches the active tab of the Camera panel (programmatic or UI click). */
  setTab(tab: CameraPanelTab) {
    if (this.activeTab === tab) return;
    this.activeTab = tab;
    store.set(CP_TAB_KEY, tab);
    this.lastKey = "";
    this.refresh(true);
  }
  private unEscape?: () => void;

  get open() {
    return !this.el.hidden;
  }

  /**
   * Into a page of the tablet (ui/tablet.ts) — shown there, no Escape of its own (the map's) — or
   * back to its popover, closed (null).
   */
  embed(into: HTMLElement | null) {
    this.unEscape?.();
    this.unEscape = undefined;
    if (into) into.append(this.el);
    else document.body.append(this.el);
    this.el.classList.toggle("embedded", !!into);
    this.el.hidden = !into;
    this.lastKey = "";
    this.refresh();
  }

  toggle(open = this.el.hidden) {
    this.el.hidden = !open;
    this.unEscape?.();
    this.unEscape = open ? onEscape(() => this.toggle(false), this.el) : undefined;
    this.filter = "";
    this.lastKey = "";
    this.refresh();
  }

  /** The view's controller and settings: a spectator's when one is out (the tripod while a ship flies on: its lock,
   *  its telescope, its target are its own — the panel's buttons turned the ship's view, unseen). */
  private viewOf() {
    const c = this.d.camera.viewController();
    return { s: c.s, c };
  }

  /** What the panel shows depends on: rebuilt when it changes (the camera's mode, the target…). */
  private key() {
    const s = this.d.settings,
      c = this.d.camera;
    const v = this.viewOf().s;
    return [
      this.activeTab,
      s.ship,
      c.spectating ? 1 : 0,
      s.shipMount,
      s.cineShot,
      s.cineDynamicFov,
      s.cameraLens,
      s.autoExposure,
      s.dof,
      this.d.view(),
      v.lookAt,
      v.telescope,
      v.telescopeSpot,
      v.target,
      c.flyMode,
      c.cinematic,
      s.motion,
      cameraFrame(s).region,
      c.availableTargets().join(),
      s.voyageBy,
      s.voyageWho,
      s.voyageWall,
      s.subjectView,
      v.issView,
      c.viewController().voyage ? 1 : 0,
      (() => {
        const A = airportState();
        return A ? `${A.code}:${A.dir.mode}:${A.current}:${A.queue.map((q) => q.c.id).join("/")}` : "";
      })(),
    ].join();
  }

  /** Rebuilds the panel (when open); cheap to call often — only its state line moves otherwise. */
  refresh(force = false) {
    if (this.el.hidden) return;
    const k = this.key();
    if (!force && k === this.lastKey) return this.status();
    this.lastKey = k;
    const { settings: s, camera: c } = this.d;
    const el = this.el;
    const scroll = el.scrollTop;
    el.replaceChildren();
    const head = h("div", "fl-title cp-head");
    const shipView = s.ship && !c.spectating;
    head.append(h("span", "fl-htext", shipView ? tf("Camera · {0}", VESSELS[fleet.active]?.name ?? t("Ship")) : t("Camera")));
    const x = h("button", "cp-x", "×");
    x.title = t("Close (Esc)");
    x.onclick = () => this.toggle(false);
    head.append(x);
    const st = h("div", "cp-state");
    st.append(this.statusMode, this.statusText);

    // 4 coherent tabs (CAM-2): View, Optics, Director, Target & Voyage
    const tabs = h("nav", "cp-tabs");
    tabs.setAttribute("role", "tablist");
    for (const [id, label] of [
      ["view", tr({ fr: "Vue", en: "View" })],
      ["optics", tr({ fr: "Optique", en: "Optics" })],
      ["director", tr({ fr: "Réalisateur", en: "Director" })],
      ["target", tr({ fr: "Cible & Voyage", en: "Target & Voyage" })],
    ] as const) {
      const b = h("button", "cp-tab", label) as HTMLButtonElement;
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(this.activeTab === id));
      b.classList.toggle("active", this.activeTab === id);
      b.dataset.testid = `cp-tab-${id}`;
      b.onclick = () => this.setTab(id);
      tabs.append(b);
    }
    el.append(head, st, tabs);

    if (this.activeTab === "view") {
      if (shipView) this.shipViews();
      else this.placements();
      this.looks();
      this.subjectViews();
      if (!shipView) this.motion();
    } else if (this.activeTab === "optics") {
      this.lens();
      this.opticsControls();
    } else if (this.activeTab === "director") {
      this.directorControls();
      this.airport();
      if (!shipView) this.cinematics();
    } else {
      this.targets();
      this.voyage();
    }
    this.status();
    el.scrollTop = scroll;
  }

  // ---------------------------------------------------------------------------------- pieces
  private section(label: string, hint = "") {
    const sec = h("div", "cp-sec");
    const l = h("div", "cp-label", label);
    if (hint) l.append(h("small", "cp-hint", hint));
    sec.append(l);
    this.el.append(sec);
    return sec;
  }

  private tile(icon: string, name: string, desc: string, active: boolean, on: () => void, key = "", testid = "") {
    const b = h("button", "cp-tile");
    if (testid) b.dataset.testid = testid;
    b.classList.toggle("active", active);
    const i = h("span", "cp-ti");
    i.innerHTML = svg(icon);
    const t = h("span", "cp-tt");
    const nm = h("b", "", name);
    if (key) nm.append(h("kbd", "", key));
    t.append(nm, h("small", "", desc));
    b.append(i, t);
    b.onclick = () => {
      on();
      this.refresh(true);
    };
    return b;
  }

  private chip(icon: string, name: string, tip: string, on: boolean, fn: () => void, key = "") {
    const b = h("button", "cp-chip");
    b.classList.toggle("on", on);
    b.innerHTML = svg(icon);
    b.append(h("span", "", name));
    if (key) b.append(h("kbd", "", key));
    b.dataset.tip = tip;
    b.onclick = () => {
      fn();
      this.refresh(true);
    };
    return b;
  }

  private placements() {
    const sec = this.section(t("Placement"), "V · ⇧V");
    const tiles = h("div", "cp-tiles cp-tiles-5");
    const now = this.d.view();
    for (const v of VIEWS)
      tiles.append(this.tile(VIEW_ICON[v], VIEW_LABEL[v], VIEW_HELP[v], now === v, () => this.d.setView(v), "", `cp-view-${v}`));
    const row = h("div", "cp-chips");
    row.append(
      this.chip(
        ICON.ground,
        t("Set down on the ground"),
        t("The tripod on the target's ground when it is a world, else the nearest one's — level, looking at the horizon"),
        false,
        () => {
          const why = this.d.standOn();
          if (why) this.d.toast(why);
        },
        "⇧T",
      ),
    );
    sec.append(tiles, row);
  }

  private shipViews() {
    const s = this.d.settings;
    for (const [g, outside] of [
      [t("On the ship"), false],
      [t("Outside"), true],
    ] as const) {
      const sec = this.section(g, outside ? "" : "V · ⇧V");
      const tiles = h("div", "cp-tiles cp-tiles-3");
      for (const m of mountKeys()) {
        const o = (MOUNTS[m] as { outside?: "around" | "free" | "flyby" | "station" | "director" }).outside;
        if (!!o !== outside) continue;
        tiles.append(
          this.tile(
            o ? MOUNT_ICON[o] : MOUNT_ICON.on,
            MOUNTS[m].short,
            MOUNTS[m].label,
            s.shipMount === m,
            () => this.d.setMount(m),
            "",
            `cp-mount-${m}`,
          ),
        );
      }
      sec.append(tiles);
    }
  }

  private looks() {
    const { s, c } = this.viewOf();
    const sec = this.section(t("View"));
    const row = h("div", "cp-chips");
    const around = !s.ship && this.d.view() === "orbit";
    row.append(
      this.chip(
        ICON.look,
        around ? t("On the target") : t("Look at target"),
        around
          ? t("Around the target the view is always on it (right-drag: an offset)")
          : t("The view locked on the target, wherever the camera goes (drag: where it sits in the view)"),
        around || s.lookAt,
        () => !around && c.setLookAt(!s.lookAt),
        "C",
      ),
      this.chip(
        ICON.tele,
        t("Telescope"),
        t("A long lens down to a 0.02° field, held on the target, with a reticle and the angular scale — the wheel zooms"),
        s.telescope,
        () => (this.d.toggleTelescope ? this.d.toggleTelescope() : c.setTelescope(!s.telescope)),
        "Y",
      ),
    );
    if (s.ship) {
      row.append(
        this.chip(ICON.ahead, t("Look ahead"), t("The camera back along its mount's axis (double-click)"), false, () => c.setLook(0, 0)),
        this.chip(
          ICON.ahead,
          t("Reset camera"),
          t(
            "Back to the craft's attach points as they are: looking ahead, no lock, the outside views' own places — from outside, back on the hull",
          ),
          false,
          () => {
            this.d.toast(c.resetShipView());
            this.refresh?.();
          },
          "⇧R",
        ),
      );
    } else {
      row.append(
        this.chip(
          ICON.mouse,
          t("Mouse look"),
          t("Game-style flight: the mouse turns the camera, the wheel sets the speed (middle click; Esc leaves)"),
          c.flyMode,
          () => c.setFlyMode(!c.flyMode),
        ),
        this.chip(ICON.level, t("Level"), t("Recentre on the target, or level the horizon (⇧R, double-click on the sky)"), false, () =>
          c.resetView(),
        ),
      );
    }
    sec.append(row);
  }

  private lens() {
    const { s, c } = this.viewOf();
    const sec = this.section(s.telescope ? t("Telescope") : t("Lens"), t("wheel · Alt+wheel"));
    const [lo, hi] = s.telescope ? SCOPE_RANGE : LENS_RANGE;
    const r = this.lensRange;
    r.type = "range";
    r.min = "0";
    r.max = "1000";
    r.step = "1";
    r.setAttribute("aria-label", s.telescope ? t("Telescope field") : t("Lens focal length"));
    const toU = (f: number) => Math.round((1000 * Math.log(f / lo)) / Math.log(hi / lo));
    const toF = (u: number) => lo * (hi / lo) ** (u / 1000);
    r.value = String(Math.min(1000, Math.max(0, toU(fovToFocalMm(s.fov)))));
    r.oninput = () => {
      const f = toF(Number(r.value));
      c.setFov(focalMmToFov(f));
    };
    const row = h("div", "cp-speed");
    row.append(r, this.lensValue);
    const presets = h("div", "cp-chips cp-lenses");
    for (const f of s.telescope ? SCOPES : LENSES) {
      const b = h("button", "cp-chip cp-lens", fmtFocal(f));
      b.onclick = () => c.setFov(focalMmToFov(f));
      presets.append(b);
    }
    if (s.telescope) {
      const b = h("button", "cp-chip cp-lens");
      b.innerHTML = svg(ICON.frame);
      b.append(h("span", "", t("Frame the target")));
      b.onclick = () => {
        const info = c.targetInfo();
        if (info && info.seen > 0) c.setFov(Math.min(20, Math.max(TELE_MIN, ((info.seen * 360) / Math.PI) * 3)));
      };
      // (its spot meter: the exposure set by the target's disc alone)
      const spot = h("button", "cp-chip cp-lens", t("Spot meter"));
      spot.classList.toggle("on", s.telescopeSpot);
      spot.setAttribute("aria-pressed", String(s.telescopeSpot));
      spot.setAttribute("data-testid", "cp-tele-spot");
      spot.title = t("The exposure set by the target's disc alone — a faint object drawn bright on the black sky");
      spot.onclick = () => {
        // (a preference: the game's settings — a spectator's copies it each frame)
        this.d.settings.telescopeSpot = s.telescopeSpot = !s.telescopeSpot;
        this.d.changed?.(["telescopeSpot"]);
        this.refresh?.();
      };
      presets.prepend(b, spot);
    }
    sec.append(row, presets);
  }

  /** Unified optics mode, GoPro lens, exposure EV, auto-exposure and depth of field (CAM-2). */
  private opticsControls() {
    const s = this.d.settings;
    const { s: vs, c } = this.viewOf();
    const sec = this.section(tr({ fr: "Optique & Exposition", en: "Optics & Exposure" }));
    const chips = h("div", "cp-chips");
    chips.append(
      this.chip(
        ICON.tele,
        t("Telescope"),
        t("A long lens down to a 0.02° field, held on the target, with a reticle and the angular scale — the wheel zooms"),
        vs.telescope,
        () => (this.d.toggleTelescope ? this.d.toggleTelescope() : c.setTelescope(!vs.telescope)),
        "Y",
      ),
      this.chip(
        ICON.frame,
        tr({ fr: "Lentille GoPro", en: "GoPro lens" }),
        tr({ fr: "Objectif grand-angle 2.39:1 façon caméra d'action", en: "Action-camera 2.39:1 wide-angle lens" }),
        s.cameraLens === "gopro",
        () => {
          s.cameraLens = s.cameraLens === "gopro" ? "standard" : "gopro";
          this.d.changed(["cameraLens"]);
        },
      ),
      this.chip(
        ICON.look,
        tr({ fr: "Auto-expo", en: "Auto-exposure" }),
        tr({
          fr: "Ajuste automatiquement l'exposition sur la luminosité de la scène",
          en: "Automatically adapts exposure to scene luminance",
        }),
        s.autoExposure,
        () => {
          s.autoExposure = !s.autoExposure;
          this.d.changed(["autoExposure"]);
        },
      ),
      this.chip(
        ICON.level,
        tr({ fr: "Profondeur de champ", en: "Depth of field" }),
        tr({ fr: "Flou optique hors plan focal", en: "Optical bokeh outside the focal plane" }),
        s.dof,
        () => {
          s.dof = !s.dof;
          this.d.changed(["dof"]);
        },
      ),
    );
    const evRow = h("div", "cp-speed");
    const ev = h("input") as HTMLInputElement;
    ev.type = "range";
    ev.min = String(EXPOSURE_EV_MIN);
    ev.max = String(EXPOSURE_EV_MAX);
    ev.step = "0.1";
    ev.value = String(s.exposure);
    ev.setAttribute("aria-label", tr({ fr: "Exposition [EV]", en: "Exposure [EV]" }));
    const evVal = h("span", "cp-value", `${s.exposure >= 0 ? "+" : ""}${s.exposure.toFixed(1)} EV`);
    ev.oninput = () => {
      s.exposure = Number(ev.value);
      evVal.textContent = `${s.exposure >= 0 ? "+" : ""}${s.exposure.toFixed(1)} EV`;
      this.d.changed(["exposure"]);
    };
    evRow.append(h("span", "cp-sub", tr({ fr: "Exposition", en: "Exposure" })), ev, evVal);
    sec.append(chips, evRow);
  }

  /** Flight Director controls directly inside CameraPanel (CAM-2: cineShot, cineShake, cineDynamicFov). */
  private directorControls() {
    const s = this.d.settings;
    const sec = this.section(tr({ fr: "Réalisateur (Vol)", en: "Flight Director" }));
    if (s.ship) {
      const act = h("div", "cp-chips");
      act.append(
        this.chip(
          MOUNT_ICON.director,
          s.shipMount === "director"
            ? tr({ fr: "Vue Réalisateur active", en: "Director view active" })
            : tr({ fr: "Activer la vue Réalisateur", en: "Switch to Director view" }),
          tr({
            fr: "Confie la caméra au réalisateur virtuel (6 plans automatiques ou choisis)",
            en: "Hand the camera to the virtual director (6 auto or manual shots)",
          }),
          s.shipMount === "director",
          () => this.d.setMount("director"),
        ),
        this.chip(
          ICON.ahead,
          tr({ fr: "FOV dynamique", en: "Dynamic FOV" }),
          tr({ fr: "Élargit le champ avec la vitesse et la postcombustion", en: "Widens the lens with airspeed and afterburner" }),
          s.cineDynamicFov,
          () => {
            s.cineDynamicFov = !s.cineDynamicFov;
            this.d.changed(["cineDynamicFov"]);
          },
        ),
      );
      sec.append(act);
    }
    const seg = h("div", "cp-seg cp-seg-wrap");
    for (const shot of ["auto", ...SHOTS] as const) {
      const b = h("button", "", tr(DIRECTOR_SHOT_LABELS[shot]));
      b.classList.toggle("on", s.cineShot === shot);
      b.dataset.testid = `cp-cine-${shot}`;
      b.onclick = () => {
        s.cineShot = shot;
        this.d.changed(["cineShot"]);
        this.refresh(true);
      };
      seg.append(b);
    }
    const shakeRow = h("div", "cp-speed");
    const sr = h("input") as HTMLInputElement;
    sr.type = "range";
    sr.min = "0";
    sr.max = "1";
    sr.step = "0.05";
    sr.value = String(s.cineShake);
    sr.setAttribute("aria-label", tr({ fr: "Tremblement réalisateur", en: "Director shake" }));
    const sv = h("span", "cp-value", `${Math.round(s.cineShake * 100)}%`);
    sr.oninput = () => {
      s.cineShake = Number(sr.value);
      sv.textContent = `${Math.round(s.cineShake * 100)}%`;
      this.d.changed(["cineShake"]);
    };
    shakeRow.append(h("span", "cp-sub", tr({ fr: "Tremblement", en: "Shake" })), sr, sv);
    sec.append(seg, shakeRow);
  }

  private targets() {
    const { s, c } = this.viewOf();
    const sec = this.section(t("Target"), t("Tab · click it in the view"));
    const search = h("input", "cp-search") as HTMLInputElement;
    search.type = "search";
    search.placeholder = t("Search a body…");
    search.value = this.filter;
    const acts = h("div", "cp-chips");
    const name = BODY_NAMES[s.target];
    acts.append(
      this.chip(ICON.frame, tf("Frame {0}", name), t("Fly the view to it and frame it (double-click it)"), false, () => {
        if (s.ship) return this.d.toast(t("The Ranger flies there: the planner (O) or the autopilot (0: approach)"));
        if (this.d.view() !== "orbit") this.d.setView("orbit");
        c.selectTarget(s.target, { frame: !c.gravity });
      }),
    );
    if (!s.ship)
      acts.append(
        this.chip(
          ICON.go,
          tf("Go to {0}", name),
          t("Take the camera there — anywhere in the world, through the wormhole too: in orbit around it"),
          false,
          () => {
            const why = this.d.goTo(s.target);
            if (why) this.d.toast(why);
          },
        ),
      );
    if (!s.ship && SOLID.has(s.target))
      acts.append(
        this.chip(
          ICON.ground,
          tf("Stand on {0}", name),
          t("A tripod on its ground, under where the camera is (or on the side facing it), level, looking at the horizon"),
          false,
          () => {
            const why = this.d.standOn(s.target);
            if (why) this.d.toast(why);
          },
          "⇧T",
        ),
      );
    const lists = h("div", "cp-groups");
    const fill = () => {
      lists.replaceChildren();
      const q = this.filter.trim().toLowerCase();
      for (const [g, list] of this.groups(c.availableTargets())) {
        const items = list.filter((b) => !q || BODY_NAMES[b].toLowerCase().includes(q));
        if (!items.length) continue;
        lists.append(h("div", "cp-gname", g));
        const box = h("div", "cp-bodies");
        for (const b of items) {
          const btn = h("button", "cp-body");
          btn.classList.toggle("active", s.target === b);
          const dot = h("i");
          dot.style.background = `rgb(${BODY_COLOURS[b] ?? "200, 200, 200"})`;
          btn.append(dot, h("span", "", BODY_NAMES[b]));
          btn.onclick = () => {
            c.selectTarget(b, { focus: true });
            this.refresh(true);
          };
          btn.ondblclick = () => {
            if (!s.ship) {
              if (this.d.view() !== "orbit") this.d.setView("orbit");
              c.selectTarget(b, { frame: !c.gravity });
            }
          };
          box.append(btn);
        }
        lists.append(box);
      }
    };
    search.oninput = () => {
      this.filter = search.value;
      fill();
    };
    search.onkeydown = (e) => {
      if (e.key === "Escape") (search.value = ""), (this.filter = ""), fill(), search.blur();
      e.stopPropagation();
    };
    fill();
    sec.append(acts, search, lists);
  }

  /** the targets by kind: the worlds here, their moons, what lies beyond the wormhole */
  private groups(list: Target[]): [string, Target[]][] {
    const s = this.d.settings;
    const ours = list.filter((b) => SOLAR_BODIES.some((q) => q.id === b));
    const craft: Target[] = list.filter((b) => b === "iss" || (VESSEL_IDS as string[]).includes(b));
    const theirs = list.filter((b) => !ours.includes(b) && !craft.includes(b));
    const planets = ours.filter((b) => {
      const q = SOLAR_BODIES.find((x) => x.id === b)!;
      return !q.parent || q.parent === "sun";
    });
    const moons = ours.filter((b) => !planets.includes(b));
    const cam = cameraFrame(s);
    const here = cam.region === "throat" && cam.ell < 0;
    const g: [string, Target[]][] = here
      ? [
          [t("The Sun and the planets"), planets],
          [t("Moons"), moons],
          [t("Spacecraft"), craft],
          [t("Beyond the wormhole"), theirs],
        ]
      : [
          [t("Gargantua's system"), theirs],
          [t("Through the wormhole — the Sun and the planets"), planets],
          [t("Moons"), moons],
          [t("Spacecraft"), craft],
        ];
    return g.filter(([, l]) => l.length);
  }

  /** The views about a craft targeted (camera/subjectcam.ts, PLAN-CAMERA-AAA CAM8): around it, chasing it, aboard, a tower. */
  private subjectViews() {
    const s = this.d.settings;
    const { s: vs, c } = this.viewOf();
    if (!isCraftLike(vs.target) || c.piloting) return;
    const sec = this.section(tf("Camera on {0}", BODY_NAMES[vs.target]), t("drag: look · wheel: distance"));
    const seg = h("div", "cp-seg");
    for (const [k, label, tip] of [
      ["around", t("Around"), t("The camera turns about it: drag to go round, wheel for the distance")],
      ["chase", t("Chase"), t("Behind it and above, following its turns with a lag; the wheel sets the distance")],
      ["aboard", t("Cockpit"), t("At its eye — the cockpit, the bridge —, looking ahead; drag to turn the head")],
      ["tower", t("Tower"), t("Set down ahead of its way — on the ground, or in space —, turning to follow it")],
    ] as const) {
      const b = h("button", "", label);
      b.classList.toggle("on", vs.subjectView === k);
      b.dataset.tip = tip;
      b.dataset.testid = `cp-subject-${k}`;
      b.onclick = () => {
        s.subjectView = vs.subjectView = k;
        if (vs.issView !== "off") {
          s.issView = vs.issView = "off";
          // (the view's response off with it — renderer.issViewNow, main.ts issCameraView's)
          this.d.issCameraOff?.();
        }
        // (another view: a cut, on purpose — the camera's sensor told; a free camera following the ship let go: the view
        // is the craft's now)
        c.onCut?.();
        if (k !== "around") this.d.camera.setSpectatorFollow(false);
        c.subject.yaw = c.subject.pitch = 0;
        c.subject.tower = null;
        // (around: the rig's orbit about it)
        if (k === "around" && this.d.view() !== "orbit") this.d.setView("orbit");
        this.d.changed(["subjectView", "issView"]);
        this.refresh(true);
      };
      seg.append(b);
    }
    sec.append(seg);
    // (Q6-ISS ISS4: the live streams' cameras on the station — their native framings; another view above leaves them)
    if (vs.target === "iss" && this.d.issCameraView) {
      const isec = this.section(t("The ISS's live cameras"), t("Sen and NASA's streams, framed as on the station"));
      const list = h("div", "cp-seg cp-seg-2");
      for (const c of issCameraList()) {
        const b = h("button", "", c.label);
        b.classList.toggle("on", vs.issView === c.id);
        b.dataset.tip = c.fovDeg ? tf("{0} · field {1}°", c.status, Math.round(c.fovDeg)) : c.status;
        b.dataset.testid = `cp-iss-${c.id}`;
        b.onclick = () => {
          const why = this.d.issCameraView!(c.id);
          if (why) this.d.toast(why);
          this.refresh(true);
        };
        list.append(b);
      }
      isec.append(list);
      if (vs.issView !== "off") {
        const back = h("button", "cp-chip", t("Back to the view before"));
        back.dataset.testid = "cp-iss-back";
        back.onclick = () => {
          const why = this.d.issCameraView!("back");
          if (why) this.d.toast(why);
          this.refresh(true);
        };
        isec.append(back);
      }
    }
  }

  /** The airport view (controller/airportview.ts): an airport's arrivals and departures filmed one after the other. */
  private airport() {
    const A = airportState();
    const sec = this.section(t("Airport"), t("each airliner landing or taking off there, filmed"));
    sec.dataset.testid = "cp-airport";
    const row = h("div", "cp-airport-row");
    const code = h("input", "cp-search cp-airport-code") as HTMLInputElement;
    code.dataset.testid = "cp-airport-code";
    code.placeholder = t("Code (LFPG, CDG…) — empty: the nearest");
    code.value = A?.code ?? "";
    code.setAttribute("aria-label", t("Airport's code"));
    const go = h("button", "cp-btn", A ? t("Stop") : t("Watch the movements"));
    go.dataset.testid = "cp-airport-go";
    const start = async () => {
      if (airportState()) {
        airportStop();
        this.refresh(true);
        return;
      }
      go.disabled = true;
      try {
        const f = await airportByCode(this.d.camera, code.value || undefined);
        if (!f) return this.d.toast(tf("No airport {0}", code.value || t("near")));
        const why = await airportLaunch(this.d.camera, f, "cinema", () => this.d.spectate?.(true));
        if (why) this.d.toast(why);
        else this.d.toast(tf("Watching the movements at {0}", `${f.icao || f.ident} · ${f.name}`));
      } finally {
        go.disabled = false;
        this.refresh(true);
      }
    };
    go.onclick = () => void start();
    code.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === "Enter") void start();
    };
    row.append(code, go);
    sec.append(row);
    if (!A) return;
    sec.append(h("div", "cp-sub", `${A.code} · ${A.name}`));
    const seg = h("div", "cp-seg cp-seg-wrap");
    for (const m of AIRPORT_MODES) {
      const b = h("button", "", AIRPORT_MODE_LABEL[m]);
      b.classList.toggle("on", A.dir.mode === m);
      b.dataset.tip = AIRPORT_MODE_HELP[m];
      b.dataset.testid = `cp-airport-${m}`;
      b.onclick = () => {
        airportMode(m);
        this.refresh(true);
      };
      seg.append(b);
    }
    sec.append(seg);
    const list = h("div", "cp-airport-queue");
    list.dataset.testid = "cp-airport-queue";
    if (!A.queue.length) list.append(h("div", "cp-sub", t("No movement on its runways yet — the approach watched from the tower")));
    for (const q of A.queue.slice(0, 6)) {
      const li = h("div", "cp-airport-item");
      li.classList.toggle("on", q.c.id === A.current);
      li.append(
        h("b", "", `${q.dep ? "↗" : "↘"} ${q.c.cs || q.c.reg || q.c.id.toUpperCase()}`),
        h("span", "", [q.c.type, q.way.name.split(" ").pop()].filter(Boolean).join(" · ")),
        h("span", "cp-airport-eta", q.c.gnd && q.eta <= 0 ? t("rolling") : q.eta < 0 ? t("airborne") : fmtEta(q.eta)),
      );
      list.append(li);
    }
    sec.append(list);
    const next = h("button", "cp-btn", t("Next movement"));
    next.dataset.testid = "cp-airport-next";
    next.onclick = () => {
      airportNext();
      this.refresh(true);
    };
    sec.append(next);
  }

  /** The voyage (camera/voyager.ts, PLAN-CAMERA-AAA CAM6): who goes, at what pace, played in how long — and go. */
  private voyage() {
    const s = this.d.settings;
    const { s: vs, c } = this.viewOf();
    const sec = this.section(t("Voyage"), "G · ⇧G");
    const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
      s[k] = v;
      vs[k] = v;
      this.d.changed([k]);
      this.refresh(true);
    };
    // who goes: the free camera (the craft flying on), or the craft itself
    if (s.ship) {
      const who = h("div", "cp-seg cp-seg-2");
      for (const [k, label, tip] of [
        ["observer", t("Free camera"), t("The camera goes; the craft flies on where it is (F1: back aboard)")],
        [
          "ship",
          t("The craft itself"),
          t("The craft itself rides the voyage — its crew's clock runs the traveller's time; its mission goes on"),
        ],
      ] as const) {
        const b = h("button", "", label);
        b.classList.toggle("on", s.voyageWho === k);
        b.dataset.tip = tip;
        b.dataset.testid = `cp-voyage-who-${k}`;
        b.onclick = () => set("voyageWho", k);
        who.append(b);
      }
      sec.append(who);
    }
    // the pace: the trip's own, a peak speed, a duration (the traveller's, the world's), an acceleration
    const pace = h("select", "cp-select") as HTMLSelectElement;
    pace.dataset.testid = "cp-voyage-by";
    for (const [k, label] of [
      ["auto", t("By the trip (10⁵ g, up to 0.999 c)")],
      ["beta", t("A peak speed")],
      ["tau", t("A duration — your clock τ")],
      ["t", t("A duration — the world's clock t")],
      ["accel", t("An acceleration")],
    ] as const) {
      const o = h("option", "", label) as HTMLOptionElement;
      o.value = k;
      o.selected = s.voyageBy === k;
      pace.append(o);
    }
    pace.onchange = () => set("voyageBy", pace.value as Settings["voyageBy"]);
    sec.append(pace);
    const num = (k: "voyageBeta" | "voyageSeconds" | "voyageG", label: string, min: number, max: number, step: number) => {
      const row = h("label", "cp-speed");
      const i = h("input") as HTMLInputElement;
      i.type = "number";
      i.min = String(min);
      i.max = String(max);
      i.step = String(step);
      i.value = String(s[k]);
      i.dataset.testid = `cp-${k}`;
      i.onchange = () => {
        const v = Math.min(max, Math.max(min, Number(i.value) || s[k]));
        s[k] = vs[k] = v;
        this.d.changed([k]);
        this.refresh(true);
      };
      row.append(h("span", "cp-sub", label), i);
      sec.append(row);
    };
    // (the bounds: settings/bounds.ts — TARS's set_settings reads the same)
    const B = VOYAGE_NUM;
    if (s.voyageBy === "beta") num("voyageBeta", t("Peak speed [c]"), B.voyageBeta.min, B.voyageBeta.max, B.voyageBeta.step);
    if (s.voyageBy === "tau" || s.voyageBy === "t")
      num("voyageSeconds", t("Duration [s]"), B.voyageSeconds.min, B.voyageSeconds.max, B.voyageSeconds.step);
    if (s.voyageBy === "accel") num("voyageG", t("Acceleration [g]"), B.voyageG.min, B.voyageG.max, B.voyageG.step);
    // played back in…
    const wall = h("select", "cp-select") as HTMLSelectElement;
    wall.dataset.testid = "cp-voyage-wall";
    const wallLabel: Record<(typeof VOYAGE_WALLS)[number], string> = {
      10: t("Played in 10 s"),
      20: t("Played in 20 s"),
      40: t("Played in 40 s"),
      60: t("Played in 1 min"),
      120: t("Played in 2 min"),
      0: t("Played in real time"),
    };
    for (const v of VOYAGE_WALLS) {
      const label = wallLabel[v];
      const o = h("option", "", label) as HTMLOptionElement;
      o.value = String(v);
      o.selected = s.voyageWall === v;
      wall.append(o);
    }
    wall.onchange = () => set("voyageWall", Number(wall.value));
    sec.append(wall);
    // what it would be (straight, without the worlds' bound: an estimate)
    const p = this.d.voyagePreview?.(vs.target);
    if (p)
      sec.append(
        h(
          "div",
          "cp-sub cp-voyage-preview",
          `≈ t ${fmtDuration(p.T)} · τ ${fmtDuration(p.Tau)} · ${p.betaPeak < 0.01 ? p.betaPeak.toExponential(1) : p.betaPeak.toFixed(3)} c · ${p.g >= 1e4 ? p.g.toExponential(1) : Math.round(p.g)} g`,
        ),
      );
    const go = h("div", "cp-chips");
    const on = !!(c.voyage || c.cineVoyage);
    go.append(
      this.chip(
        ICON.go,
        on ? t("Stop the voyage here") : tf("Voyage to {0}", BODY_NAMES[vs.target]),
        on
          ? t("At rest where it is, with what it is near")
          : t("At relativistic speed: the world's clock runs t, yours τ; drag to look around on the way"),
        on,
        () => {
          if (c.cineVoyage || c.voyage) {
            if (c.cineVoyage) c.stopCineVoyage();
            if (c.voyage) c.endVoyage(false);
          } else {
            const why = this.d.goTo(vs.target);
            if (why) this.d.toast(why);
          }
        },
        "G",
      ),
    );
    sec.append(go);
  }

  private motion() {
    const { settings: s, camera: c } = this.d;
    const sec = this.section(t("Motion"));
    const speed = h("div", "cp-speed");
    const r = h("input") as HTMLInputElement;
    r.type = "range";
    r.min = String(Math.log2(FLY_SPEED_MIN));
    r.max = String(Math.log2(FLY_SPEED_MAX));
    r.step = "0.1";
    r.setAttribute("aria-label", t("Flight speed"));
    r.value = String(Math.log2(c.flySpeed));
    const v = h("span", "cp-value", `×${c.flySpeed.toFixed(2)}`);
    r.oninput = () => {
      c.flySpeed = 2 ** Number(r.value);
      v.textContent = `×${c.flySpeed.toFixed(2)}`;
    };
    speed.append(h("span", "cp-sub", t("Flight speed")), r, v);
    sec.append(speed);
    // (the observer's own motion for the relativistic view: near the hole, not falling — a falling
    // camera's is its geodesic's)
    const cam = cameraFrame(s);
    if (cam.region !== "hole" || c.gravity) return;
    const seg = h("div", "cp-seg");
    const cur = s.motion === "orbit" || s.motion === "infall" || s.motion === "forward" ? s.motion : "static";
    for (const [m, label, tip] of OBSERVER) {
      const b = h("button", "", label);
      b.classList.toggle("on", cur === m);
      b.dataset.tip = tip;
      b.onclick = () => {
        s.motion = m;
        s.velR = s.velT = s.velP = 0;
        this.d.changed(["motion"]);
        this.refresh(true);
      };
      seg.append(b);
    }
    sec.append(h("div", "cp-sub", t("The observer's motion (aberration, Doppler)")), seg);
    if (s.motion === "forward") {
      const row = h("div", "cp-speed");
      const br = h("input") as HTMLInputElement;
      br.type = "range";
      br.min = "0";
      br.max = "0.99";
      br.step = "0.01";
      br.setAttribute("aria-label", t("Observer speed β"));
      br.value = String(s.beta);
      const bv = h("span", "cp-value", `β ${s.beta.toFixed(2)}`);
      br.oninput = () => {
        s.beta = Number(br.value);
        bv.textContent = `β ${s.beta.toFixed(2)}`;
        this.d.changed(["beta"]);
      };
      row.append(br, bv);
      sec.append(row);
    }
  }

  private cinematics() {
    const { settings: s, camera: c } = this.d;
    const sec = this.section(t("Cinematics"), t("they run with the time"));
    const row = h("div", "cp-chips");
    row.append(
      this.chip(
        ICON.orbit,
        t("Auto-orbit"),
        t("Circles the target at the cinematic speed"),
        c.cinematic === "orbit",
        () => this.d.cinematic("orbit"),
        "O",
      ),
      this.chip(
        ICON.dive,
        t("Dive"),
        t("Free fall from rest at infinity to the horizon, in the falling frame"),
        c.cinematic === "dive",
        () => this.d.cinematic("dive"),
        "⇧C",
      ),
      this.chip(
        ICON.journey,
        t("Journey"),
        t("Through the wormhole, to the black hole's universe or back"),
        c.cinematic === "journey",
        () => this.d.cinematic("journey"),
        "T",
      ),
    );
    const speed = h("div", "cp-speed");
    const r = h("input") as HTMLInputElement;
    r.type = "range";
    r.min = "0.5";
    r.max = "40";
    r.step = "0.5";
    r.setAttribute("aria-label", t("Cinematic speed"));
    r.value = String(s.cinematicSpeed);
    const v = h("span", "cp-value", `${s.cinematicSpeed}`);
    r.oninput = () => {
      s.cinematicSpeed = Number(r.value);
      v.textContent = `${s.cinematicSpeed}`;
      this.d.changed(["cinematicSpeed"]);
    };
    speed.append(h("span", "cp-sub", t("Speed (°/s · M/s)")), r, v);
    sec.append(row, speed);
  }

  /** The state line and the lens's readout (every few frames). */
  status() {
    if (this.el.hidden) return;
    const { settings: s, camera: c } = this.d;
    const vs = this.viewOf().s;
    const shipView = s.ship && !c.spectating;
    const f = fovToFocalMm(vs.fov);
    this.lensValue.textContent = `${fmtFocal(f)} · ${fmtAngle(vs.fov)}`;
    if (document.activeElement !== this.lensRange) {
      const [lo, hi] = vs.telescope ? SCOPE_RANGE : LENS_RANGE;
      this.lensRange.value = String(Math.min(1000, Math.max(0, Math.round((1000 * Math.log(f / lo)) / Math.log(hi / lo)))));
    }
    const look = vs.lookAt || (!shipView && this.d.view() === "orbit") ? ` · ${tf("on {0}", BODY_NAMES[vs.target])}` : "";
    const scope = vs.telescope ? ` · ${t("telescope")}` : "";
    if (shipView) {
      this.statusMode.textContent = MOUNTS[s.shipMount as Mount]?.short ?? "";
      this.statusText.textContent = `${tf("Target: {0}", BODY_NAMES[vs.target])}${vs.lookAt ? ` · ${t("locked")}` : ""}${scope}`;
      return;
    }
    const v = this.d.view();
    this.statusMode.textContent = VIEW_LABEL[v];
    const rs = c.rigStatus();
    const where = rs
      ? v === "orbit"
        ? tf("around {0} · {1} above it", BODY_NAMES[rs.body], fmtHeight(rs.h * 1476.625 * s.massSolar))
        : tf("by {0} · {1} above it", BODY_NAMES[rs.body], fmtHeight(rs.h * 1476.625 * s.massSolar))
      : v === "orbit"
        ? tf("around {0}", BODY_NAMES[s.target])
        : v === "fall"
          ? t("falling freely")
          : t("in open space");
    const cine = c.cinematic
      ? (({ orbit: t("orbit"), dive: t("dive"), journey: t("journey") } as Record<string, string>)[c.cinematic] ?? c.cinematic)
      : "";
    this.statusText.textContent = where + (v === "orbit" ? "" : look) + scope + (cine ? ` · ${cine}` : "");
  }
}

/** A height [m] as the panel shows it. */
export const fmtHeight = (m: number) =>
  m < 1e3 ? `${m.toFixed(0)} m` : m < 1e6 ? `${(m / 1e3).toFixed(m < 1e4 ? 1 : 0)} km` : `${(m / 1e6).toFixed(1)} Mm`;
