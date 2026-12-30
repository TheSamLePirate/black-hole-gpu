// The tactical map (docs/PLAN-RADAR-AAA.md RD15, remade: docs/PLAN-CARTES-AAA.md C1–C3): the chart of the flight, in the panel and over the
// whole screen (M). The ground is the game's own hand (ui/chart/: relief, seas, towns, roads and airports, its names upright however it is
// turned); over it the craft's trace coloured by its altitude, its path ahead, the flight plan, the airfields, the approach, the mission's
// places, the tactical picture in the common symbology (radar/symbols.ts). It follows the craft, heading up or north up, its range chosen
// for the speed until the pilot takes it; dragged, it stays where it is put until called back. The terrain at the craft's height is lit.
// Full screen: the plan and the objectives beside, a search, any place clicked flown to or added to the plan, its points dragged.

import type { MissionMark } from "../controller/mission";
import type { TrackPoint } from "../controller/owntrack";
import { mercX, mercY } from "../crew/draw/tiles";
import { gcLine } from "../game/flightplan";
import { planetaryNames, searchPlanetaryPlaces } from "../gis/planetary-places";
import { fmtLatLon, greatCircle } from "../game/geo";
import { parseCoords } from "../game/geocode";
import { POIS, searchPois } from "../game/pois";
import { numLocale, t, tr } from "../i18n";
import { type PicTrack, trailSpan } from "../radar/picture";
import { drawSym, PAL, type SymSide, sideFor, symColour } from "../radar/symbols";
import type { Settings } from "../settings";
import { store } from "../util/storage";
import { drawApproach, drawApproachProfile, type FieldCard, type MapApproach } from "../world/approach-draw";
import { navFind } from "../world/navdb";
import { drawFields } from "../world/runwaydraw";
import { type Airfield, fieldByCode, fieldShown, fieldsNearCached, RUNWAYS_CREDIT, runwayTileListeners } from "../world/runways";
import "./chart/chart.css";
import { ChartGround, offThread, Placer, warnFrom } from "./chart/ground";
import { CATEGORY_COLOUR, type ChartWeather } from "./chart/weather";
import { type ChartPlan, clockOf as hms, fieldPoint } from "./chart/plan";
import type { ChartBase } from "../chart/paint";
import { BODY_RADIUS, type ChartBody } from "../chart/urls";
import { crestsNear, isTheirs, nextWall } from "../chart/worlds";
import { sitesOf } from "../game/sites";
import { autoRange, ChartView, footRange, footZoom, MAX_ZOOM, MIN_ZOOM, stepWords } from "./chart/view";
import { FONT, MONO } from "./hudkit";
import { el as h } from "./kit";
import { longPress, Pinch } from "./pinch";
import { type Units, unitsFor } from "./unitsys";

/** What the map draws (main.ts gathers it from the controller). */
export interface JetMapData {
  lat: number;
  lon: number;
  alt: number;
  /** the heading [rad from true north], the ground speed [m/s] */
  hdg: number;
  gs: number;
  trail: TrackPoint[];
  /** the path ahead (t from now [s]) */
  pred: TrackPoint[];
  /** the tactical picture's tracks */
  tracks: PicTrack[];
  route: { lat: number; lon: number; name: string; active: boolean }[];
  /** the taxi route left on the ground (the A320's — controller/a320taxi.ts: OpenStreetMap's taxiways) */
  taxi?: { lat: number; lon: number }[];
  /** the trails' clock now [s] (the tracks' histories' — RD7) */
  trailT?: number;
  /** the approach engaged or chosen (PLAN-APPROCHES AP4: controller/approach.ts approachMapData) */
  appr?: MapApproach | null;
  /** (W13e) the team (controller/assign.ts): each member's track id, name, the target it is given (its track id; null: none) */
  team?: { id: string; name: string; target: string | null }[];
  /** the height over the ground, the climb [m, m/s] */
  agl?: number;
  vs?: number;
  /** the plan's points may be moved, taken out (a helicopter's way to a place: not) */
  editable?: boolean;
  /** the mission flown: its places and units; the carriers at sea */
  marks?: MissionMark[];
  /** the world under it (the Earth when not given): the Moon and Mars have their chart too */
  body?: ChartBody;
  /** its radius [m] (Gargantua's worlds) */
  radiusM?: number;
  /** Miller: the scene's clock [s], that its walls of water run on */
  tSec?: number;
  /** a spacecraft: a place is landed at, not flown to */
  space?: boolean;
  /** someone on foot, `hdg` the way they look: a place is walked to (the route's one point: where they go) */
  foot?: boolean;
  /** more places marked (on foot: the craft they left) */
  points?: { lat: number; lon: number; name: string; col: string }[];
  /** out of the air: the ground track ahead and the plan's, the sites and the craft on the way (ui/groundtrack.ts chartOver) */
  orbit?: {
    ahead: { lat: number; lon: number }[];
    plan: { lat: number; lon: number }[];
    points: { lat: number; lon: number; name: string; col: string; track?: { lat: number; lon: number }[] }[];
  } | null;
}

/** What the map asks of the approaches (PLAN-APPROCHES AP4): an approach chosen, a runway's end, back to automatic, the approach
 *  armed (engaged), its join by vectors or by its published transition. */
export type ApproachAction = "choose" | "end" | "auto" | "arm" | "vectors" | "iaf";

/** What is asked of a place clicked: flown to, added to the plan, landed at; on foot: walked to, no longer, stood at at once. */
export type PlaceAction = "go" | "add" | "land" | "walk" | "forget" | "stand";

/** The range's steps by their number (automation, tests): the middle to the nearer edge [km] — the wheel is continuous. */
export const JETMAP_RANGES = [2, 5, 10, 20, 40, 80, 160, 320] as const;

/** A walk's pace [m/s]: what a distance on foot takes, standing still. */
const WALK = 1.5;

/** Someone on foot: a dot, the sight's cone before it (`a`: its way on the screen [rad from up]). */
function walker(c: CanvasRenderingContext2D, x: number, y: number, a: number, k: number) {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.scale(k, k);
  const g = c.createRadialGradient(0, 0, 4, 0, 0, 46);
  g.addColorStop(0, "rgba(99, 220, 232, 0.55)");
  g.addColorStop(1, "rgba(99, 220, 232, 0)");
  c.beginPath();
  c.moveTo(0, 0);
  c.arc(0, 0, 46, -Math.PI / 2 - 0.52, -Math.PI / 2 + 0.52);
  c.closePath();
  c.fillStyle = g;
  c.fill();
  c.beginPath();
  c.arc(0, 0, 6.5, 0, 2 * Math.PI);
  c.fillStyle = "#63dce8";
  c.strokeStyle = "#ffffff";
  c.lineWidth = 2.4;
  c.shadowColor = "rgba(0, 0, 0, 0.8)";
  c.shadowBlur = 5;
  c.stroke();
  c.fill();
  c.restore();
}

/** The altitude's colour on the trace [m]: low warm, high cold. */
function altColour(h: number): string {
  const k = Math.max(0, Math.min(1, h / 12_000));
  const r = Math.round(255 - 180 * k),
    g = Math.round(150 + 80 * Math.sin(k * Math.PI)),
    b = Math.round(70 + 185 * k);
  return `rgb(${r}, ${g}, ${b})`;
}

/** A runway's surface, said. */
const SURF: Record<string, () => string> = {
  paved: () => t("paved"),
  grass: () => t("grass"),
  dirt: () => t("dirt"),
  water: () => t("water"),
  snow: () => t("snow"),
  unknown: () => t("unknown surface"),
};

/** What the player may show over the ground, kept in the browser. */
type LayerId = "terrain" | "weather" | "names" | "fields" | "traffic" | "trails" | "rings";
const LAYERS: { id: LayerId; label: string; tip: string }[] = [
  {
    id: "terrain",
    label: tr({ fr: "Alerte relief", en: "Terrain warning" }),
    tip: tr({
      fr: "Le relief à votre hauteur en rouge, juste dessous en ambre",
      en: "The ground at your height in red, just under it in amber",
    }),
  },
  {
    id: "weather",
    label: tr({ fr: "Météo", en: "Weather" }),
    tip: tr({
      fr: "La pluie ou les nuages du jour, le vent, l'état des terrains",
      en: "The rain or the day's clouds, the wind, the airfields' conditions",
    }),
  },
  {
    id: "names",
    label: tr({ fr: "Noms", en: "Names" }),
    tip: tr({ fr: "Villes, sommets, eaux, routes", en: "Towns, summits, waters, roads" }),
  },
  { id: "fields", label: tr({ fr: "Aérodromes", en: "Airfields" }), tip: tr({ fr: "Les pistes du monde", en: "The world's runways" }) },
  {
    id: "traffic",
    label: tr({ fr: "Trafic civil", en: "Civil traffic" }),
    tip: tr({ fr: "Avions et navires neutres", en: "Neutral aircraft and ships" }),
  },
  { id: "trails", label: tr({ fr: "Traces", en: "Trails" }), tip: tr({ fr: "Le chemin laissé par chacun", en: "The way each has come" }) },
  {
    id: "rings",
    label: tr({ fr: "Distances", en: "Range rings" }),
    tip: tr({ fr: "Les cercles de distance et la rose", en: "The range rings and the compass" }),
  },
];
const BASES: { id: ChartBase; label: string }[] = [
  { id: "night", label: tr({ fr: "Nuit", en: "Night" }) },
  { id: "relief", label: tr({ fr: "Relief", en: "Relief" }) },
  { id: "satellite", label: "Satellite" },
];
const ICON = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  needle: '<path class="n" d="M12 3l3.6 9h-7.2z"/><path class="s" d="M12 21l3.6-9h-7.2z"/>',
  me: '<circle cx="12" cy="12" r="5.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>',
  layers: '<path d="M12 4l9 5-9 5-9-5zM3.5 13.5L12 18l8.5-4.5"/>',
  prof: '<path d="M3 19l5-8 4 4 4-9 5 13z"/><path d="M3 6h9"/>',
  find: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
};
const svg = (k: keyof typeof ICON) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const D = Math.PI / 180;
/** the radius of the world shown [m] (its distances) */
let EARTH_R = BODY_RADIUS.earth;
const SIZE: Record<string, number> = { large: 0, medium: 1, small: 2, seaplane: 3, heliport: 4 };
const deg3 = (d: number) => String(((Math.round(d) % 360) + 360) % 360).padStart(3, "0");
const LETTERS = ["N", "E", "S", "W"].map((l) => t(l));

export class JetMap {
  readonly stage = h("div", "jm-stage");
  private cv = h("canvas", "jm-cv");
  private view = new ChartView();
  private ground = new ChartGround();
  private put = new Placer();
  private credit = h("div", "jm-credit");
  private card = h("div", "jm-card");
  /** its weather (ui/chart/weather.ts), the page's */
  weather: ChartWeather | null = null;
  /** the flight plan beside the whole screen's map (ui/chart/plan.ts), the page's */
  plan: ChartPlan | null = null;
  private side: HTMLElement | null = null;
  setPlan(p: ChartPlan) {
    this.plan = p;
    this.side = p.el;
    p.el.addEventListener("pointerdown", (e) => e.stopPropagation());
    p.el.addEventListener("wheel", (e) => e.stopPropagation(), { passive: true });
    this.stage.append(p.el);
  }
  private foot = h("div", "jm-foot");
  private tools = h("div", "jm-tools");
  private pop = h("div", "jm-layers");
  private find = h("div", "jm-find");
  private btns: Record<string, HTMLButtonElement> = {};
  northUp = store.get("kerr.jetmap.north") === "1";
  /** the range follows the flight (the panel's map, until the pilot takes it) */
  private auto = store.get("kerr.jetmap.auto") !== "0";
  private on: Record<LayerId, boolean> = {
    terrain: true,
    weather: false,
    names: true,
    fields: true,
    traffic: true,
    trails: true,
    rings: true,
  };
  /** a range asked before the map knows its size, or its latitude [km] */
  private rangeWant: number | null = null;
  /** the panel's zoom, kept while the whole screen has its own */
  private miniZoom: number | null = null;
  private full = false;
  /** where each track was drawn [CSS px on the canvas], for the clicks */
  private hits: { id: string; x: number; y: number }[] = [];
  /** a track clicked (PLAN-RADAR-AAA RD9): null, the void */
  onSelect: (id: string | null) => void = () => {};
  /** (W13e) a target given from a track's card: to a member (its id; null: the fight's targets shared out — `target` unused), the track's
   *  id (null: the member's let go; undefined with a null member: everyone's let go) */
  onAssign: (member: string | null, target: string | null | undefined) => void = () => {};
  /** an airfield's card's action (RD11): flown direct, added to the plan */
  onField: (action: "direct" | "add", f: Airfield) => void = () => {};
  /** a place's: flown to, added to the plan, chosen to land at */
  onPlace: (action: PlaceAction, name: string, lat: number, lon: number) => void = () => {};
  /** where each airfield was drawn [CSS px], for the clicks */
  private fieldHits: { f: Airfield; x: number; y: number }[] = [];
  /** zoomed out past the chart's widest: the globe may take over */
  onWider: () => void = () => {};
  /** an approach's action (AP4): from the card, a click on an approach drawn or a runway's end */
  onApproach: (action: ApproachAction, field: string, arg?: string) => void = () => {};
  /** an airfield's approaches for its card (AP4) */
  fieldInfo: (f: Airfield) => FieldCard | null = () => null;
  /** the whole screen: what the page's own bars take at its top [CSS px] (the host's) */
  top: () => number = () => 100;
  private insetAt = -1e9;
  private inset = { l: 0, r: 0, t: 0, b: 0 };
  /** The panels over the whole screen's edges [CSS px], measured a few times a second. */
  private insets() {
    const now = performance.now();
    if (now - this.insetAt < 250) return this.inset;
    this.insetAt = now;
    // (the plan beside, else what the foot starts after: the tablet)
    const l = this.side?.offsetWidth ? this.side.offsetLeft + this.side.offsetWidth : this.foot.offsetLeft - 14;
    this.inset = { l: l + 14, r: this.tools.offsetWidth + 26, t: this.top(), b: this.foot.offsetHeight + 24 };
    return this.inset;
  }
  /** where the approach's parts were drawn [CSS px], for the clicks */
  private apprHits: { approach?: string; rwy?: string; x: number; y: number }[] = [];
  private wpHits: { i: number; x: number; y: number }[] = [];
  /** the vertical profile shown under the map (AP4; AP8: the player's setting `approachProfile`, PROF sets it) */
  get profile() {
    return !!this.s.approachProfile;
  }
  /** a setting changed here (PROF): written with the player's own */
  onPref: () => void = () => {};
  private last: JetMapData | null = null;
  /** the place clicked, its pin */
  private pin: { lat: number; lon: number; name: string } | null = null;
  private pointer: { x: number; y: number } | null = null;
  private size = { w: 0, h: 0 };
  private raf = 0;
  private drawnAt = 0;
  private handledAt = -1e9;
  private wpDrag: number | null = null;
  /** the last drawing's time [ms] (measures) */
  drawMs = 0;

  constructor(private s: Settings) {
    const S = this.stage;
    S.dataset.testid = "jetmap";
    this.card.dataset.testid = "jm-card";
    this.card.hidden = this.pop.hidden = true;
    this.ground.lang = numLocale() === "fr-FR" ? "fr" : "en";
    const base = store.get("kerr.chart.base") as ChartBase | null;
    if (base && BASES.some((b) => b.id === base)) this.ground.base = base;
    // (the weather: off until it is asked for)
    const off = new Set((store.get("kerr.chart.off") ?? "weather").split(","));
    for (const l of LAYERS) this.on[l.id] = !off.has(l.id);
    const r = Number(store.get("kerr.jetmap.km") ?? Number.NaN);
    if (r > 0) this.rangeWant = r;
    // (before AP8 the browser kept the profile apart — kerr.jetmap.profile —: taken into the setting once)
    if (store.get("kerr.jetmap.profile") === "1") this.s.approachProfile = true;
    store.remove("kerr.jetmap.profile");
    this.buildTools();
    this.buildFind();
    S.append(this.cv, this.tools, this.pop, this.find, this.foot, this.credit, this.card);
    new ResizeObserver(([e]) => {
      this.size = { w: Math.round(e!.contentRect.width), h: Math.round(e!.contentRect.height) };
      this.insetAt = -1e9;
      this.kick();
    }).observe(S);
    this.ground.onLoad = () => this.kick();
    runwayTileListeners.add(() => this.kick());
    this.bind();
  }

  // ------------------------------------------------------------------------------------ its controls
  private buildTools() {
    const b = (id: string, icon: keyof typeof ICON | "", label: string, testid: string, f: () => void, cls = "") => {
      const e = h("button", cls) as HTMLButtonElement;
      e.type = "button";
      if (icon) e.innerHTML = svg(icon);
      e.dataset.tip = label;
      e.dataset.testid = testid;
      e.setAttribute("aria-label", label);
      e.onclick = (ev) => {
        ev.stopPropagation();
        f();
        this.kick();
      };
      this.btns[id] = e;
      this.tools.append(e);
      return e;
    };
    b("in", "plus", t("Range: closer"), "jm-in", () => this.zoomBy(1));
    b("out", "minus", t("Range: farther"), "jm-out", () => this.zoomBy(-1));
    b("up", "needle", t("Heading up or north up"), "jm-up", () => {
      this.northUp = !this.northUp;
      store.set("kerr.jetmap.north", this.northUp ? "1" : "0");
    });
    b("me", "me", tr({ fr: "Suivre l'appareil", en: "Follow the craft" }), "jm-me", () => this.view.recentre());
    const auto = b(
      "auto",
      "",
      tr({ fr: "Portée réglée sur la vitesse", en: "The range set by the speed" }),
      "jm-auto",
      () => {
        this.auto = !this.auto;
        store.set("kerr.jetmap.auto", this.auto ? "1" : "0");
        if (this.auto) this.view.recentre();
      },
      "jm-text",
    );
    auto.textContent = "AUTO";
    b(
      "prof",
      "prof",
      tr({ fr: "Profil vertical : le relief devant, l'approche", en: "The vertical profile: the terrain ahead, the approach" }),
      "jm-prof",
      () => {
        this.s.approachProfile = !this.s.approachProfile;
        this.onPref();
      },
    );
    b("layers", "layers", tr({ fr: "Fond et couches", en: "Ground and layers" }), "jm-layers", () => {
      this.pop.hidden = !this.pop.hidden;
    });
    const bases = h("div", "jm-bases");
    const baseBtns = BASES.map((k) => {
      const e = h("button", `jm-base jm-base-${k.id}`) as HTMLButtonElement;
      e.type = "button";
      e.dataset.testid = `jm-base-${k.id}`;
      e.append(h("i"), h("span", "", k.label));
      e.onclick = (ev) => {
        ev.stopPropagation();
        this.setBase(k.id);
      };
      bases.append(e);
      return [k.id, e] as const;
    });
    const list = h("div", "jm-toggles");
    const boxes = LAYERS.map((l) => {
      const e = h("button", "jm-toggle", l.label) as HTMLButtonElement;
      e.type = "button";
      e.dataset.tip = l.tip;
      e.dataset.testid = `jm-layer-${l.id}`;
      e.onclick = (ev) => {
        ev.stopPropagation();
        this.setLayer(l.id, !this.on[l.id]);
      };
      list.append(e);
      return [l.id, e] as const;
    });
    this.pop.append(bases, list);
    this.syncPop = () => {
      for (const [id, e] of baseBtns) e.classList.toggle("on", id === this.ground.base);
      for (const [id, e] of boxes) {
        e.classList.toggle("on", this.on[id]);
        e.setAttribute("aria-pressed", String(this.on[id]));
      }
      this.credit.textContent = [
        this.ground.credit,
        this.ground.body === "earth" ? RUNWAYS_CREDIT : "",
        this.on.weather ? this.weather?.credit : "",
      ]
        .filter(Boolean)
        .join(" · ");
    };
    this.syncPop();
  }
  private syncPop: () => void = () => {};
  /** a layer shown or put away: the page's own button for the weather follows */
  onLayers: () => void = () => {};

  /** The ground's look (the page's buttons, TARS, the tests). */
  setBase(b: ChartBase) {
    this.ground.base = b;
    store.set("kerr.chart.base", b);
    this.syncPop();
    this.kick();
  }
  setLayer(id: LayerId, on: boolean) {
    this.on[id] = on;
    store.set(
      "kerr.chart.off",
      LAYERS.filter((l) => !this.on[l.id])
        .map((l) => l.id)
        .join(","),
    );
    this.syncPop();
    this.onLayers();
    this.kick();
  }

  /** The search (full screen): an airfield by its code, a place of the world, coordinates. */
  private buildFind() {
    const box = h("input") as HTMLInputElement;
    box.type = "search";
    box.placeholder = tr({ fr: "Aérodrome, lieu, coordonnées", en: "Airfield, place, coordinates" });
    box.dataset.testid = "jm-find";
    box.setAttribute("aria-label", box.placeholder);
    const list = h("div", "jm-found");
    const icon = h("i");
    icon.innerHTML = svg("find");
    this.find.append(icon, box, list);
    let asked = 0;
    const go = (name: string, lat: number, lon: number, f?: Airfield) => {
      list.replaceChildren();
      box.value = "";
      box.blur();
      this.view.goTo(lat, lon, Math.max(this.view.zoom, f ? 12 : 10));
      if (f) this.showCard(f);
      else this.showPlace(lat, lon, name);
      this.kick();
    };
    const lang = this.ground.lang;
    const search = async () => {
      const q = box.value.trim();
      const id = ++asked;
      const rows: [string, string, () => void][] = [];
      const at = parseCoords(q);
      if (at) rows.push([fmtLatLon(at.lat, at.lon), t("place"), () => go(fmtLatLon(at.lat, at.lon, 3), at.lat, at.lon)]);
      const f = this.ground.body === "earth" && /^[a-z0-9]{3,4}$/i.test(q) ? await fieldByCode(q.toUpperCase()).catch(() => null) : null;
      if (id !== asked) return;
      if (f) rows.push([`${f.icao || f.ident} · ${f.name}`, f.city || t("airfield"), () => go(f.name, f.lat, f.lon, f)]);
      const at0 = this.last;
      const fix = this.ground.body === "earth" && /^[a-z0-9]{2,5}$/i.test(q) && at0 ? await navFind(q, at0).catch(() => null) : null;
      if (id !== asked) return;
      if (fix)
        rows.push([
          fix.id,
          `${fix.kind} · ${unitsFor(this.s).fDist(greatCircle(at0!.lat, at0!.lon, fix.lat, fix.lon, EARTH_R).dist, 0)}`,
          () => go(fix.id, fix.lat, fix.lon),
        ]);
      if (q.length > 1)
        if (isTheirs(this.ground.body)) {
          for (const p of sitesOf(this.ground.body))
            if (t(p.name).toLowerCase().includes(q.toLowerCase())) rows.push([t(p.name), t("place"), () => go(t(p.name), p.lat, p.lon)]);
        } else if (this.ground.body !== "earth")
          for (const p of searchPlanetaryPlaces(this.ground.body, q, 8))
            rows.push([p.name, `${Math.round(p.diamKm)} km`, () => go(p.name, p.lat, p.lon)]);
        else
          for (const p of searchPois(q, POIS, "earth").slice(0, 8))
            rows.push([p.name[lang], p.about[lang], () => go(p.name[lang], p.lat, p.lon)]);
      list.replaceChildren(
        ...rows.map(([a, b, f2]) => {
          const e = h("button", "jm-hit") as HTMLButtonElement;
          e.type = "button";
          e.append(h("b", "", a), h("small", "", b));
          e.onclick = f2;
          return e;
        }),
        ...(q.length > 1 && !rows.length ? [h("p", "jm-none", tr({ fr: "Rien à ce nom", en: "Nothing by that name" }))] : []),
      );
    };
    box.addEventListener("input", () => void search());
    // (its keys its own: none flies the craft — Escape leaves the field first)
    box.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") (list.querySelector("button") as HTMLButtonElement | null)?.click();
      else if (e.key === "Escape") {
        box.value = "";
        list.replaceChildren();
        box.blur();
      }
    });
    for (const ev of ["pointerdown", "wheel"]) this.find.addEventListener(ev, (e) => e.stopPropagation());
  }

  private zoomBy(dz: number, x?: number, y?: number) {
    if (this.auto) {
      this.auto = false;
      store.set("kerr.jetmap.auto", "0");
    }
    // (against the stop, going out still: the globe)
    if (dz < 0 && this.view.zoom <= MIN_ZOOM + 0.01) return this.onWider();
    this.view.zoomBy(dz, x, y);
    store.set("kerr.jetmap.km", this.rangeKm.toFixed(2));
    this.kick();
  }

  // ------------------------------------------------------------------------------------ the hand
  private bind() {
    const cv = this.cv;
    // (the event kept from the view: the camera's field never moves under the map)
    this.stage.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        const r = cv.getBoundingClientRect();
        const dz = Math.max(-0.8, Math.min(0.8, -e.deltaY * (e.deltaMode === 1 ? 0.06 : 0.004)));
        this.zoomBy(dz, e.clientX - r.left, e.clientY - r.top);
      },
      { passive: false },
    );
    let down: { x: number; y: number; id: number; moved: boolean; t: number; vx: number; vy: number; lx: number; ly: number } | null = null;
    const pinch = new Pinch(cv, {
      start: () => {
        if (down) down.moved = true;
        down = null;
      },
      zoom: (k, x, y) => {
        const r = cv.getBoundingClientRect();
        this.zoomBy(Math.log2(k), x - r.left, y - r.top);
        this.view.zoom = this.view.zoomTo;
      },
      pan: (dx, dy) => {
        this.view.panBy(dx, dy);
        this.kick();
      },
    });
    const pressed = longPress(cv, (e) => {
      const r = cv.getBoundingClientRect();
      this.placeAt(e.clientX - r.left, e.clientY - r.top);
    });
    cv.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      if (e.button !== 0 || pinch.active) return;
      this.view.hold();
      const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left,
        y = e.clientY - r.top;
      cv.setPointerCapture(e.pointerId);
      down = {
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
        moved: false,
        t: performance.now(),
        vx: 0,
        vy: 0,
        lx: e.clientX,
        ly: e.clientY,
      };
      this.wpDrag = this.full && this.last?.editable ? (this.wpHits.find((q) => Math.hypot(q.x - x, q.y - y) < 12)?.i ?? null) : null;
    });
    cv.addEventListener("pointermove", (e) => {
      const r = cv.getBoundingClientRect();
      this.pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (!down || e.pointerId !== down.id || pinch.active) {
        if (this.full) this.kick();
        return;
      }
      if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) return;
      down.moved = true;
      this.handledAt = performance.now();
      const dx = e.clientX - down.lx,
        dy = e.clientY - down.ly;
      down.lx = e.clientX;
      down.ly = e.clientY;
      if (this.wpDrag !== null) {
        const [lat, lon] = this.view.unproject(this.pointer.x, this.pointer.y);
        this.plan?.move(this.wpDrag, { lat, lon, done: false });
        const w = this.last?.route[this.wpDrag];
        if (w) (w.lat = lat), (w.lon = lon);
      } else {
        const now = performance.now();
        const dt = Math.max(1, now - down.t) / 1000;
        down.t = now;
        const k = Math.min(1, dt / 0.06);
        down.vx += (dx / dt - down.vx) * k;
        down.vy += (dy / dt - down.vy) * k;
        this.view.panBy(dx, dy);
      }
      this.kick();
    });
    const up = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const q = down;
      down = null;
      if (this.wpDrag !== null && q.moved) {
        const w = this.last?.route[this.wpDrag];
        if (w) this.plan?.move(this.wpDrag, { lat: w.lat, lon: w.lon, done: true });
      } else if (q.moved && performance.now() - q.t < 60) this.view.fling(q.vx, q.vy);
      if (q.moved) suppress = true;
      this.wpDrag = null;
      this.kick();
    };
    let suppress = false;
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("pointerleave", () => {
      this.pointer = null;
      this.kick();
    });
    cv.addEventListener("click", (e) => {
      e.stopPropagation();
      if (suppress || pressed()) {
        suppress = false;
        return;
      }
      const r = cv.getBoundingClientRect();
      this.click(e.clientX - r.left, e.clientY - r.top);
    });
    cv.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      const r = cv.getBoundingClientRect();
      this.zoomBy(1, e.clientX - r.left, e.clientY - r.top);
    });
    cv.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const r = cv.getBoundingClientRect();
      this.placeAt(e.clientX - r.left, e.clientY - r.top);
    });
    for (const el of [this.tools, this.pop, this.card, this.foot]) el.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.card.addEventListener("wheel", (e) => e.stopPropagation(), { passive: true });
  }

  /** A click: the nearest track; else an approach drawn or a runway's end (AP4); else an airfield's card (RD11); else — the whole screen —
   *  the place itself. */
  private click(x: number, y: number) {
    this.pop.hidden = true;
    const near = <T extends { x: number; y: number }>(l: T[], max: number) => {
      let best: T | null = null,
        d = max;
      for (const q of l) {
        const k = Math.hypot(q.x - x, q.y - y);
        if (k < d) (d = k), (best = q);
      }
      return { best, d };
    };
    const tk = near(this.hits, 16).best;
    if (!tk && this.last?.appr) {
      const a = near(this.apprHits, 12);
      // (an airfield's dot nearer than the part: its card — far out, a runway's end lies on its field's dot)
      const f = near(this.fieldHits, Number.POSITIVE_INFINITY);
      if (a.best && f.d > a.d + 2) {
        const F = this.last.appr.field;
        if (a.best.approach) this.onApproach("choose", F, a.best.approach);
        else if (a.best.rwy) this.onApproach("end", F, a.best.rwy);
        return this.kick();
      }
    }
    if (!tk && this.full && this.plan && !this.last?.foot) {
      const w = near(this.wpHits, 12).best;
      if (w) {
        this.plan.select(w.i);
        return this.kick();
      }
      // (the plan traced: each click a point of it, an airfield's its own)
      if (this.plan.tracing) {
        const f = near(this.fieldHits, 12).best;
        const [lat, lon] = this.view.unproject(x, y);
        if (f) this.plan.add(fieldPoint(f.f));
        else this.plan.addPlace(lat, lon);
        return this.kick();
      }
    }
    if (!tk) {
      const f = near(this.fieldHits, 14).best;
      if (f) return this.showCard(f.f);
    }
    this.card.hidden = true;
    this.pin = null;
    this.onSelect(tk?.id ?? null);
    // (a track's card — W13e, Sam: « la carte tactique aussi doit proposer les mêmes choses » —: the selection's actions, as the PCD's and
    // the wheel's; the others under the click — a base's units drawn on one another — offered on it to pick)
    const T = tk ? this.last?.tracks.find((q) => q.id === tk.id) : undefined;
    if (T)
      this.showTrackCard(
        T,
        this.hits.filter((q) => q.id !== T.id && Math.hypot(q.x - x, q.y - y) < 18).map((q) => q.id),
      );
    else if (this.full) this.placeAt(x, y);
    this.kick();
  }

  /** The place under a point of the map: its card. */
  private placeAt(x: number, y: number) {
    const [lat, lon] = this.view.unproject(x, y);
    // (a mission's mark there: its name, its own place)
    let m: { label: string; lat: number; lon: number } | null = null;
    for (const k of this.last?.marks ?? []) {
      const [a, b] = this.view.project(k.lat, k.lon);
      if (k.kind !== "threat" && Math.hypot(a - x, b - y) < 16) m = k;
    }
    if (m) this.showPlace(m.lat, m.lon, m.label);
    else this.showPlace(lat, lon);
  }

  /** A place's card: where it is, its height, its bearing and distance; flown to, added to the plan. */
  private showPlace(lat: number, lon: number, name = "") {
    const U = unitsFor(this.s);
    const c = this.card;
    this.pin = { lat, lon, name };
    c.replaceChildren();
    const d = this.last;
    const z = this.ground.heightAt(lat, lon);
    const g = d ? greatCircle(d.lat, d.lon, lat, lon, EARTH_R) : null;
    c.append(h("div", "jm-card-code", name || tr({ fr: "Ce lieu", en: "This place" })), h("div", "jm-card-row", fmtLatLon(lat, lon, 4)));
    const facts = [
      g ? `${deg3(g.bearingDeg)}° · ${d!.foot && g.dist < 1000 ? `${Math.round(g.dist)} m` : U.fDist(g.dist, 1)}` : "",
      z !== null ? `${t("Elevation")} ${U.fAlt(this.ground.body === "earth" ? Math.max(z, 0) : z)}` : "",
      g && d?.foot ? hms(g.dist / Math.max(d.gs, WALK)) : g && d && d.gs > 20 ? hms(g.dist / d.gs) : "",
    ].filter(Boolean);
    c.append(h("div", "jm-card-row", facts.join(" · ")));
    const acts = h("div", "jm-card-acts");
    // (a point's name as a plan writes it: 4549N00656E)
    const dm = (v: number, n: number) =>
      `${String(Math.floor(Math.abs(v))).padStart(n, "0")}${String(Math.floor((Math.abs(v) % 1) * 60)).padStart(2, "0")}`;
    // (on foot: the street it is by)
    const say =
      name ||
      (d?.foot
        ? (this.ground.streetBy(lat, lon, 60) ?? fmtLatLon(lat, lon, 4))
        : `${dm(lat, 2)}${lat >= 0 ? "N" : "S"}${dm(lon, 3)}${lon >= 0 ? "E" : "W"}`);
    const b = (label: string, id: string, f: () => void) => {
      const e = h("button", "", label) as HTMLButtonElement;
      e.dataset.testid = id;
      e.onclick = (ev) => {
        ev.stopPropagation();
        f();
        this.closeCard();
      };
      acts.append(e);
    };
    if (d?.foot) {
      b(tr({ fr: "Y aller à pied", en: "Walk there" }), "jm-walk", () => this.onPlace("walk", say, lat, lon));
      b(tr({ fr: "S'y placer", en: "Stand there" }), "jm-stand", () => this.onPlace("stand", say, lat, lon));
      if (d.route.length) b(tr({ fr: "Oublier le but", en: "Forget the goal" }), "jm-forget", () => this.onPlace("forget", say, lat, lon));
    } else if (d?.space) b(tr({ fr: "Atterrir ici", en: "Land here" }), "jm-land", () => this.onPlace("land", say, lat, lon));
    else b(t("Fly to"), "jm-go", () => this.onPlace("go", say, lat, lon));
    if (d?.editable) b(t("Add to the plan"), "jm-add-place", () => this.onPlace("add", say, lat, lon));
    acts.append(this.cross());
    c.append(acts);
    c.hidden = false;
    this.kick();
  }
  private closeCard() {
    this.card.hidden = true;
    this.pin = null;
    this.kick();
  }
  private cross() {
    const x = h("button", "jm-card-x", "×") as HTMLButtonElement;
    x.setAttribute("aria-label", t("Close"));
    x.onclick = (e) => {
      e.stopPropagation();
      this.closeCard();
    };
    return x;
  }

  /** (W13e) A track's card: what it is, where (bearing, range, height), who goes after it; its actions — lock it (the selection touched
   *  again), give it to a member of the team, the fight's targets shared out, all let go. */
  private showTrackCard(T: PicTrack, near: string[] = []) {
    const U = unitsFor(this.s);
    const d = this.last;
    const c = this.card;
    c.replaceChildren();
    const row = (text: string, cls: string) => {
      const e = document.createElement("div");
      e.className = cls;
      e.textContent = text;
      c.append(e);
    };
    const brg = Math.round((((Math.atan2(T.rt[0], T.rt[1]) * 180) / Math.PI) % 360) + 360) % 360;
    row(`${T.name}${T.type ? ` · ${T.type}` : ""}`, "jm-card-code");
    row(
      `${String(brg).padStart(3, "0")}° · ${U.fDist(Math.hypot(T.rt[0], T.rt[1]), 1)} · ${U.fAlt((d?.alt ?? 0) + T.rt[2])} · ${T.iff.toUpperCase()}`,
      "jm-card-row",
    );
    // (others under the click: one each to pick instead — the selection moved to it)
    const others = near.map((id) => d?.tracks.find((q) => q.id === id)).filter((q): q is PicTrack => !!q);
    if (others.length) {
      const r = document.createElement("div");
      r.className = "jm-card-end";
      for (const q of others.slice(0, 12)) {
        const b = document.createElement("button");
        b.className = "jm-chip";
        b.textContent = q.name;
        b.dataset.testid = `jm-pick-${q.id}`;
        b.onclick = (ev) => {
          ev.stopPropagation();
          this.onSelect(q.id);
          this.showTrackCard(q, [T.id, ...near.filter((id) => id !== q.id)]);
          this.kick();
        };
        r.append(b);
      }
      c.append(r);
    }
    const team = d?.team ?? [];
    const on = team.filter((m) => m.target === T.id).map((m) => m.name);
    if (on.length) row(`→ ${on.join(", ")}`, "jm-card-row");
    const acts = document.createElement("div");
    acts.className = "jm-card-acts";
    const btn = (label: string, id: string, f: () => void, lit = false) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.dataset.testid = id;
      if (lit) b.className = "on";
      b.onclick = (ev) => {
        ev.stopPropagation();
        f();
        this.card.hidden = true;
        this.kick();
      };
      acts.append(b);
    };
    btn(tr({ fr: "Verrouiller", en: "Lock" }), "jm-lock", () => this.onSelect(T.id), T.locked);
    // (gone to, as the mission map offered it — PLAN-CARTES-AAA C5 —: a spacecraft goes to none)
    if (!d?.space && T.kind !== "missile" && T.kind !== "flare" && T.kind !== "chaff")
      btn(t("Fly to"), "jm-go", () => this.onPlace("go", T.name, T.lat, T.lon));
    const target = T.iff !== "friend" && T.kind !== "missile" && T.kind !== "flare" && T.kind !== "chaff";
    if (target) for (const m of team) btn(`→ ${m.name}`, `jm-assign-${m.id}`, () => this.onAssign(m.id, T.id), m.target === T.id);
    if (team.length) {
      btn(tr({ fr: "Répartir", en: "Share out" }), "jm-assign-auto", () => this.onAssign(null, null));
      btn(tr({ fr: "Annuler les cibles", en: "Clear targets" }), "jm-assign-clear", () => this.onAssign(null, undefined));
    }
    acts.append(this.cross());
    c.append(acts);
    c.hidden = false;
  }

  /** An airfield's card: its codes, name, town, elevation, runways (their names, lengths, surfaces), its actions. */
  private showCard(f: Airfield) {
    // (on foot: a place like another)
    if (this.last?.foot) return this.showPlace(f.lat, f.lon, f.name);
    const U = unitsFor(this.s);
    const c = this.card;
    this.pin = null;
    c.replaceChildren();
    const row = (t: string, cls: string) => {
      const d = document.createElement("div");
      d.className = cls;
      d.textContent = t;
      c.append(d);
    };
    row(`${f.icao || f.ident}${f.iata ? ` · ${f.iata}` : ""}`, "jm-card-code");
    row(`${f.name}${f.city ? ` — ${f.city}` : ""}`, "jm-card-name");
    row(`${t("Elevation")} ${Math.round(U.alt(f.elev))} ${U.altName}`, "jm-card-row");
    for (const w of f.runways.slice(0, 6))
      row(
        `${w.le}/${w.he} · ${Math.round(U.alt(w.len))} ${U.altName} · ${(SURF[w.surface] ?? SURF.unknown!)()}${w.lit ? " · ☼" : ""}${w.approx ? " ≈" : ""}`,
        "jm-card-row",
      );
    const wx = this.weather?.said(f.lat, f.lon, U);
    if (wx) {
      const e = h("div", "jm-card-wx");
      const k = h("b", "", wx.category);
      k.style.background = CATEGORY_COLOUR[wx.category];
      e.append(k, ...wx.lines.map((l) => h("span", "", l)));
      c.append(e);
    }
    // (its approaches — PLAN-APPROCHES AP4 —: the automatic choice and why; each end, the wind on it, its approaches to choose)
    const info = this.fieldInfo(f);
    const code = f.icao || f.ident;
    const act = (a: ApproachAction, arg?: string) => {
      this.onApproach(a, code, arg);
      this.showCard(f);
      this.kick();
    };
    // (the actions' row here, above the approaches: first in reach — the card long at a big field, its foot under the credits)
    const actsAt = document.createElement("div");
    c.append(actsAt);
    if (info) {
      const sel = info.selected;
      const auto = !sel || (sel.approach === "auto" && sel.rwy === "auto");
      row(`${auto ? "● " : ""}${t("Auto")}: ${info.auto ? info.auto.why : "—"}`, "jm-card-auto");
      const spd = (v: number) => `${Math.round(U.spd(Math.abs(v)))} ${U.spdName}`;
      for (const e of info.ends) {
        const w = e.head === null ? "" : ` · ${e.head >= 0 ? t("head") : t("tail")} ${spd(e.head)}, ${t("across")} ${spd(e.cross ?? 0)}`;
        const r = document.createElement("div");
        r.className = "jm-card-end";
        const lab = document.createElement("span");
        lab.textContent = `${e.rwy}${w}`;
        r.append(lab);
        for (const ap of e.approaches) {
          const b = document.createElement("button");
          b.className = `jm-chip${sel?.approach === ap.id ? " on" : ""}`;
          b.textContent = ap.text;
          b.dataset.testid = `jm-appr-${ap.id}`;
          b.onclick = (ev) => {
            ev.stopPropagation();
            act("choose", ap.id);
          };
          r.append(b);
        }
        c.append(r);
      }
      // (the chosen approach's transitions: by vectors, or by its published transition)
      const chosen = info.ends.flatMap((e) => e.approaches).find((x) => x.id === sel?.approach);
      if (chosen?.vias.length) {
        const r = document.createElement("div");
        r.className = "jm-card-acts";
        for (const [a, label, on] of [
          ["vectors", t("Vectors"), sel?.via === "none"],
          ["iaf", t("By its transition"), sel?.via !== "none"],
        ] as const) {
          const b = document.createElement("button");
          b.textContent = label;
          b.className = on ? "on" : "";
          b.dataset.testid = `jm-${a}`;
          b.onclick = (ev) => {
            ev.stopPropagation();
            act(a);
          };
          r.append(b);
        }
        c.append(r);
      }
    }
    const acts = document.createElement("div");
    acts.className = "jm-card-acts";
    if (info)
      for (const [a, label] of [
        ["arm", t("Arm the approach")],
        ["auto", t("Auto")],
      ] as const) {
        const b = document.createElement("button");
        b.textContent = label;
        b.dataset.testid = `jm-${a}`;
        b.onclick = (e) => {
          e.stopPropagation();
          act(a);
          if (a === "arm") c.hidden = true;
        };
        acts.append(b);
      }
    for (const [a, label] of [
      ["direct", t("Direct")],
      ["add", t("Add to the plan")],
    ] as const) {
      const b = document.createElement("button");
      b.textContent = label;
      b.dataset.testid = `jm-${a}`;
      b.onclick = (e) => {
        e.stopPropagation();
        this.onField(a, f);
        c.hidden = true;
      };
      acts.append(b);
    }
    acts.append(this.cross());
    actsAt.replaceWith(acts);
    c.hidden = false;
  }

  /** Where each airfield was drawn [CSS px] (tests). */
  fieldHitsNow() {
    return this.fieldHits.map((q) => ({ code: q.f.icao || q.f.ident, x: q.x, y: q.y }));
  }

  /** Where a track would be clicked [CSS px on the canvas] (tests). */
  hitsNow() {
    return this.hits.slice();
  }

  /** The range now — the middle to the nearer edge — [km]: where the zoom goes. */
  get rangeKm() {
    if (this.rangeWant !== null) return this.rangeWant;
    return this.view.rangeKm * 2 ** (this.view.zoom - this.view.zoomTo);
  }
  /** A range by its number (JETMAP_RANGES), now. */
  get range() {
    const r = this.rangeKm;
    return JETMAP_RANGES.reduce((b, v, k) => (Math.abs(Math.log(v / r)) < Math.abs(Math.log(JETMAP_RANGES[b]! / r)) ? k : b), 0);
  }
  set range(k: number) {
    this.setRange(JETMAP_RANGES[Math.max(0, Math.min(JETMAP_RANGES.length - 1, k))]!);
  }
  setRange(km: number) {
    this.auto = false;
    this.rangeWant = km;
    this.kick();
  }

  /** when a pad last moved the map: its sight shown a while after */
  private padAt = -1e9;
  /** The sight a pad picks with: the middle of the free part. */
  private get sight(): [number, number] {
    const V = this.view,
      i = V.inset;
    return [i.l + (V.w - i.l - i.r) / 2, i.t + (V.h - i.t - i.b) / 2];
  }
  padMove(dx: number, dy: number) {
    this.padAt = this.handledAt = performance.now();
    this.view.panBy(dx, dy);
    this.kick();
  }
  padZoom(dz: number) {
    this.padAt = performance.now();
    this.zoomBy(dz, ...this.sight);
  }
  /** A: what is under the sight — a card open there: its first action. */
  padPick() {
    this.padAt = performance.now();
    const first = this.card.hidden ? null : this.card.querySelector<HTMLButtonElement>(".jm-card-acts button");
    if (first) return first.click();
    this.click(...this.sight);
  }
  /** B: the card or the layers closed (false: nothing was open). */
  back(): boolean {
    if (this.card.hidden && this.pop.hidden) return false;
    this.pop.hidden = true;
    this.closeCard();
    return true;
  }

  /** What the map shows (tests, `__bh`). */
  state() {
    const V = this.view;
    return {
      body: this.ground.body,
      lat: V.lat,
      lon: V.lon,
      rangeKm: this.rangeKm,
      follow: V.follow,
      northUp: this.northUp,
      auto: this.auto,
      base: this.ground.base,
      layers: { ...this.on },
      complete: this.ground.complete,
      drawMs: this.drawMs,
      worker: offThread(),
      ...this.ground.stats(),
    };
  }
  /** Taken to a place of the world (its range [km] kept unless given). */
  goTo(lat: number, lon: number, km?: number) {
    this.view.goTo(lat, lon, km ? this.view.zoomForRange(km, lat) : undefined);
    this.kick();
  }

  /** A place's point on the page [CSS px] (tests). */
  screenOf(lat: number, lon: number) {
    const r = this.cv.getBoundingClientRect();
    const [x, y] = this.view.project(lat, lon);
    return { x: r.left + x, y: r.top + y };
  }
  /** The craft and the mission's places in one view. */
  frameMission() {
    const d = this.last;
    const M = d?.marks ?? [];
    if (!d || !M.length) return this.view.recentre();
    const la = [d.lat, ...M.map((m) => m.lat)],
      lo = [d.lon, ...M.map((m) => m.lon)];
    const s = Math.min(...la),
      n = Math.max(...la),
      w = Math.min(...lo),
      e = Math.max(...lo);
    const lat = (s + n) / 2;
    const km = Math.max((n - s) * 55.6, ((e - w) * 55.6 * Math.cos(lat * D)) / Math.max(1, this.view.w / this.view.h));
    this.goTo(lat, (w + e) / 2, Math.max(8, km * 1.25));
  }

  /** What TARS and the automation ask of it, in one call. */
  apply(o: { base?: ChartBase; rangeKm?: number; lat?: number; lon?: number; follow?: boolean }) {
    if (o.base) this.setBase(o.base);
    if (o.follow) this.view.recentre();
    if (o.lat !== undefined && o.lon !== undefined) this.goTo(o.lat, o.lon, o.rangeKm);
    else if (o.rangeKm) this.setRange(o.rangeKm);
    this.kick();
  }

  /** The map on this data (null: left as it is); between two, it draws itself while something moves. */
  draw(d: JetMapData | null) {
    if (!d) return;
    this.last = d;
    this.render();
  }

  /** A drawing asked at the next image. */
  private kick() {
    if (this.raf || !this.last) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      // (the panel's: thirty a second are enough — the whole screen's, and a map under the hand, every image)
      const now = performance.now();
      if (!this.full && now - this.handledAt > 400 && now - this.drawnAt < 28) return this.kick();
      this.render();
    });
  }

  private render() {
    const d = this.last;
    // (its size as last told: asked of the page at each drawing, it made the whole page laid out again)
    const { w, h: H } = this.size;
    if (!d || w < 40 || H < 40) return;
    const t0 = performance.now();
    const dt = Math.min(0.1, (t0 - this.drawnAt) / 1000);
    this.drawnAt = t0;
    const V = this.view;
    this.world(d.body ?? "earth", d.radiusM);
    const full = !!this.stage.closest(".mapview");
    if (full !== this.full) this.setFull(full);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const cv = this.cv;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(H * dpr);
    }
    V.w = w;
    V.h = H;
    V.inset = full ? this.insets() : { l: 0, r: 0, t: 0, b: this.profile ? Math.round(H * 0.3) : 0 };
    V.drop = this.northUp ? 0 : 0.17;
    V.track(d.lat, d.lon, this.northUp ? 0 : -d.hdg);
    if (this.rangeWant !== null) {
      V.setZoom(V.zoomForRange(this.rangeWant, d.lat));
      this.rangeWant = null;
    } else if (this.auto && V.follow) {
      // (the range by the speed, moved only once it is a third off: never breathing)
      const want = V.zoomForRange(d.foot ? footRange(d.body ?? "earth") : autoRange(d.gs, d.agl ?? d.alt), d.lat);
      if (Math.abs(want - V.zoomTo) > 0.45) V.zoomBy(want - V.zoomTo);
    }
    let more = V.step(dt);
    const c = cv.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = this.ground.body !== "earth" ? "#14161a" : this.ground.base === "relief" ? "#b4d6e8" : "#0c1a24";
    c.fillRect(0, 0, w, H);
    const under = this.ground.heightAt(d.lat, d.lon);
    // (its height over the ground: the flight's own figure, else the chart's relief)
    if (d.agl === undefined && under !== null && !d.orbit) d.agl = d.alt - Math.max(0, under);
    // (off the Earth the relief's own zero is not the altitude's: the craft placed over the relief by its height on it)
    const off = this.ground.body !== "earth";
    const level = off ? (under ?? 0) + (d.agl ?? d.alt) : d.alt;
    const agl = d.agl ?? d.alt;
    // (nor parked: nothing to warn of)
    const parked = !!d.foot || (agl < 12 && d.gs < 12);
    this.ground.warn = this.on.terrain && !parked && !(off && (under === null || agl > 20_000)) ? { alt: level, agl } : null;
    const wx = this.on.weather && !off ? this.weather : null;
    if (wx) wx.dress(this.ground);
    else this.ground.skin = null;
    more = this.ground.draw(c, V, dpr, t0) || more;
    const U = unitsFor(this.s);
    // (the craft's own place and the map's controls: no name over them)
    this.put.clear();
    const [cx, cy] = V.project(d.lat, d.lon);
    this.put.take(cx - 13, cy - 13, cx + 13, cy + 13);
    this.put.take(w - 40, 0, w, full ? 0 : 60);
    for (const P of d.tracks) {
      const [x, y] = V.project(P.lat, P.lon);
      this.put.take(x - 8, y - 8, x + 8, y + 8);
    }
    if (this.on.names)
      more =
        this.ground.names(c, V, this.put, dt, {
          few: !full && w < 420,
          alt: (m) => `${Math.round(U.alt(m)).toLocaleString(numLocale())}`,
        }) || more;
    if (wx && full) wx.wind(c, V, this.put, this.ground.base === "relief");
    this.overlay(c, d, U, full);
    this.syncDom(d, U, full);
    this.drawMs = performance.now() - t0;
    if (more) this.kick();
  }

  private miniView = new ChartView();
  private miniAt = 0;
  /**
   * The walker's small map (ui/foothud.ts), on its own canvas with this map's ground — its tiles, its names: heading up, the walker at the
   * middle. True while it still changes (a tile coming in, a name fading): to be drawn again.
   */
  mini(cv: HTMLCanvasElement, d: JetMapData, zoom: number): boolean {
    const w = cv.clientWidth,
      H = cv.clientHeight;
    if (w < 20 || H < 20) return true;
    const now = performance.now();
    const dt = Math.min(0.2, (now - this.miniAt) / 1000);
    this.miniAt = now;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(H * dpr);
    }
    this.world(d.body ?? "earth", d.radiusM);
    const V = this.miniView;
    V.k = this.view.k;
    V.w = w;
    V.h = H;
    V.zoom = V.zoomTo = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, footZoom(zoom, d.body ?? "earth")));
    V.track(d.lat, d.lon, -d.hdg);
    V.rot = V.rotTo = -d.hdg;
    V.step(0);
    const c = cv.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = this.ground.body !== "earth" ? "#14161a" : "#0c1a24";
    c.fillRect(0, 0, w, H);
    this.ground.warn = this.ground.skin = null;
    let more = this.ground.draw(c, V, dpr, now);
    const x = w / 2,
      y = H / 2;
    this.put.clear();
    this.put.take(x - 14, y - 14, x + 14, y + 14);
    more = this.ground.names(c, V, this.put, dt, { few: true, alt: (m) => `${Math.round(m)}` }) || more;
    // where they go, what they left: on the disc's rim when it is farther
    const rim = Math.min(w, H) / 2 - 11;
    const goal = d.route[0];
    for (const q of [...(d.points ?? []), ...(goal ? [{ ...goal, col: "#ff5ce1" }] : [])]) {
      const [a, b] = V.project(q.lat, q.lon);
      const l = Math.hypot(a - x, b - y);
      const f = l > rim ? rim / l : 1;
      const px = x + (a - x) * f,
        py = y + (b - y) * f;
      if (q.col === "#ff5ce1") {
        c.beginPath();
        c.setLineDash([5, 5]);
        c.moveTo(x, y);
        c.lineTo(px, py);
        c.strokeStyle = q.col;
        c.lineWidth = 2;
        c.stroke();
        c.setLineDash([]);
      }
      c.beginPath();
      c.arc(px, py, f < 1 ? 4 : 5.5, 0, 2 * Math.PI);
      c.fillStyle = q.col;
      c.strokeStyle = "rgba(3, 8, 12, 0.9)";
      c.lineWidth = 2.5;
      c.stroke();
      c.fill();
    }
    walker(c, x, y, 0, 1);
    return more || !this.ground.complete;
  }

  /** Another world under the craft: its ground, its names, its size; the Earth's own — the plan, the weather — with it. */
  private world(b: ChartBody, radius = BODY_RADIUS[b]) {
    if (b === this.ground.body && Math.abs(radius - this.ground.radius) < 1) return;
    this.ground.body = b;
    this.ground.radius = EARTH_R = radius;
    this.view.k = radius / BODY_RADIUS.earth;
    this.stage.dataset.body = b;
    this.ground.places =
      b === "earth"
        ? []
        : isTheirs(b)
          ? sitesOf(b).map((p) => ({ k: "town", text: t(p.name).split(" (")[0]!, x: mercX(p.lon), y: mercY(p.lat), rank: 40 }))
          : planetaryNames(b).map((p) => ({
              k: p.kind === "landing" ? "town" : p.diamKm > 700 ? "country" : p.diamKm > 250 ? "state" : "village",
              text: p.name,
              x: mercX(p.lon),
              y: mercY(p.lat),
              // (the wide ones from afar, the small ones close in; the landing sites from a continent's view)
              rank: p.kind === "landing" ? 62 : Math.max(0, 110 - 14 * Math.log2(Math.max(p.diamKm, 1) + 1)),
            }));
    const box = this.find.querySelector("input")!;
    box.placeholder =
      b === "earth"
        ? tr({ fr: "Aérodrome, lieu, coordonnées", en: "Airfield, place, coordinates" })
        : isTheirs(b)
          ? tr({ fr: "Site, coordonnées", en: "Site, coordinates" })
          : tr({ fr: "Cratère, site, coordonnées", en: "Crater, site, coordinates" });
    this.closeCard();
    this.syncPop();
  }

  private setFull(full: boolean) {
    this.full = full;
    this.insetAt = -1e9;
    this.stage.classList.toggle("full", full);
    this.pop.hidden = true;
    this.closeCard();
    if (!full) this.plan?.named(false);
    if (full) {
      this.miniZoom = this.view.zoomTo;
    } else {
      if (this.miniZoom !== null) this.view.setZoom(this.miniZoom);
      this.miniZoom = null;
      this.view.recentre();
    }
  }

  /** All that lies over the ground. */
  private overlay(c: CanvasRenderingContext2D, d: JetMapData, U: Units, full: boolean) {
    const V = this.view;
    const { w, h: H } = V;
    const rot = V.rot;
    const at = (lat: number, lon: number) => V.project(lat, lon);
    const mpp = V.mpp;
    const R = V.rangeKm * 1000;
    const [cx, cy] = at(d.lat, d.lon);
    const free = { x0: V.inset.l, y0: V.inset.t, x1: w - V.inset.r, y1: H - V.inset.b };
    c.lineCap = c.lineJoin = "round";
    const day = this.ground.base === "relief";
    /** a line and the dark under it: read over any ground */
    const line = (pts: [number, number][], col: string, lw: number, dash: number[] = [], under = "rgba(3, 8, 12, 0.6)") => {
      if (pts.length < 2) return;
      c.beginPath();
      // (round the back of the world: broken)
      pts.forEach((p, k) => (k && Math.abs(p[0] - pts[k - 1]![0]) < V.scale / 2 ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      c.setLineDash([]);
      c.strokeStyle = under;
      c.lineWidth = lw + 2.4;
      if (!dash.length) c.stroke();
      c.setLineDash(dash);
      c.strokeStyle = col;
      c.lineWidth = lw;
      c.stroke();
      c.setLineDash([]);
    };
    const text = (s: string, x: number, y: number, col: string, size = 11, align: CanvasTextAlign = "left", font = FONT, weight = 700) => {
      c.font = `${weight} ${size}px ${font}`;
      c.textAlign = align;
      c.textBaseline = "middle";
      c.strokeStyle = "rgba(3, 8, 12, 0.85)";
      c.lineWidth = 3;
      c.strokeText(s, x, y);
      c.fillStyle = col;
      c.fillText(s, x, y);
    };
    // Miller's walls of water: each crest where it stands now, the way it goes
    if (d.body === "miller" && d.tSec !== undefined) {
      const reach = Math.min((Math.hypot(w, H) / 2) * mpp * 1.4, 1.2e7);
      for (const k of crestsNear(V.lat, V.lon, d.tSec, EARTH_R, reach)) {
        const pts = k.line.map((q) => at(q[0], q[1]));
        line(pts, "rgba(226, 248, 255, 0.95)", 3, [], "rgba(120, 210, 235, 0.4)");
        const [x, y] = at(k.at[0], k.at[1]);
        const a = k.way * D + rot;
        c.save();
        c.translate(x, y);
        c.rotate(a);
        c.beginPath();
        for (const e of [-34, 0, 34]) {
          c.moveTo(e - 6, -7);
          c.lineTo(e, -14);
          c.lineTo(e + 6, -7);
        }
        c.strokeStyle = "rgba(226, 248, 255, 0.95)";
        c.lineWidth = 2;
        c.stroke();
        c.restore();
      }
    }
    // the range rings about the craft, the compass on the outer one
    if (this.on.rings) this.rings(c, cx, cy, R, mpp, U, full, day);
    // the mission's places: the threats' reach, the objectives
    this.marks(c, d, text);
    // out of the air: the ground track ahead, the plan's, the sites, the station and the craft on their orbits
    if (d.orbit) {
      const run = (l: { lat: number; lon: number }[]) => l.map((q) => at(q.lat, q.lon));
      line([[cx, cy], ...run(d.orbit.ahead)], "#7fdcff", 2, [7, 5]);
      line(run(d.orbit.plan), "#ffb35c", 2, [3, 4]);
      for (const q of d.orbit.points) if (q.track) line(run(q.track), q.col, 1, [4, 5]);
    }
    for (const q of [...(d.orbit?.points ?? []), ...(d.points ?? [])]) {
      const [x, y] = at(q.lat, q.lon);
      c.beginPath();
      c.arc(x, y, 4, 0, 2 * Math.PI);
      c.strokeStyle = "rgba(3, 8, 12, 0.9)";
      c.lineWidth = 4;
      c.stroke();
      c.strokeStyle = q.col;
      c.lineWidth = 1.8;
      c.stroke();
      if (this.put.put(x + 6, y - 8, x + 12 + q.name.length * 6.5, y + 8)) text(q.name, x + 9, y, q.col, 11);
    }
    // the flight plan: its legs on their great circles, the active one bright, its points
    this.wpHits = [];
    if (d.route.length) {
      const P = d.route.map((p) => at(p.lat, p.lon));
      for (let k = 1; k < d.route.length; k++) {
        const a = d.route[k - 1]!,
          b = d.route[k]!;
        const pts =
          greatCircle(a.lat, a.lon, b.lat, b.lon, EARTH_R).dist > 80_000
            ? gcLine(a, b, 25_000).map((q) => at(q.lat, q.lon))
            : [P[k - 1]!, P[k]!];
        line(pts, b.active ? "#ff5ce1" : "rgba(255, 176, 240, 0.85)", b.active ? 3 : 2);
      }
      if (d.route.length === 1) line([[cx, cy], P[0]!], "#ff5ce1", 2.4, [8, 5]);
      d.route.forEach((p, k) => {
        const [x, y] = P[k]!;
        this.wpHits.push({ i: k, x, y });
        const r = p.active ? 7 : 5.5;
        c.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4,
            q = i % 2 ? r * 0.42 : r;
          c.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q);
        }
        c.closePath();
        c.fillStyle = p.active ? "#ff5ce1" : "#ffe3f9";
        c.strokeStyle = "rgba(20, 4, 18, 0.9)";
        c.lineWidth = 2.5;
        c.stroke();
        c.fill();
        // (an airfield's own code is written beside its runways)
        if ((full || p.active) && !(this.on.fields && /^[A-Z]{4}$/.test(p.name)))
          text(p.name.slice(0, d.foot ? 40 : 18), x + 10, y + 11, p.active ? "#ff8dea" : "#ffe3f9", full ? 12 : 10.5);
      });
    }
    // the taxi route: a wide magenta band over the taxiways it rolls along
    if (d.taxi && d.taxi.length > 1)
      line(
        d.taxi.map((p) => at(p.lat, p.lon)),
        "rgba(255, 92, 225, 0.9)",
        4,
      );
    // the trace: coloured by the altitude, fading into the past
    if (this.on.trails) {
      const T = d.trail;
      const pts = T.map((p) => at(p.lat, p.lon));
      pts.push([cx, cy]);
      for (const pass of [0, 1])
        for (let k = 1; k < pts.length; k++) {
          c.globalAlpha = (0.15 + 0.85 * (k / pts.length)) * (pass ? 1 : 0.5);
          c.strokeStyle = pass ? altColour(T[Math.min(k, T.length - 1)]!.alt) : "#02060a";
          c.lineWidth = pass ? 2.6 : 5;
          c.beginPath();
          c.moveTo(pts[k - 1]![0], pts[k - 1]![1]);
          c.lineTo(pts[k]![0], pts[k]![1]);
          c.stroke();
        }
      c.globalAlpha = 1;
    }
    // the path ahead: dashed, a mark each minute (each ten seconds close in), its time at the end
    if (d.pred.length > 1) {
      line(
        d.pred.map((p) => at(p.lat, p.lon)),
        day ? "#0b3c5c" : "#ffffff",
        1.8,
        [7, 5],
      );
      const every = R <= 12_000 ? 10 : 60;
      c.fillStyle = day ? "#0b3c5c" : "#ffffff";
      for (const p of d.pred)
        if (p.t > 0 && Math.abs(p.t / every - Math.round(p.t / every)) < 1e-6) {
          const [x, y] = at(p.lat, p.lon);
          c.beginPath();
          c.arc(x, y, 2.5, 0, 2 * Math.PI);
          c.fill();
        }
      const e = d.pred.at(-1)!;
      const [ex, ey] = at(e.lat, e.lon);
      text(e.t >= 60 ? `+${Math.round(e.t / 60)} min` : `+${Math.round(e.t)} s`, ex + 7, ey - 6, "#ffffff", 10.5, "left", MONO, 600);
    }
    // the world's airfields (src/world/runways.ts — RD11): by the range's level of detail, the nearest first; the
    // flight plan's magenta — over the trace and the path ahead: the runway under the craft never hidden by its own
    // approach's trace
    this.fieldHits = [];
    if (this.on.fields && this.ground.body === "earth") {
      const reach = (Math.hypot(w, H) / 2) * mpp;
      const step = 2 ** Math.round(Math.log2(reach));
      const mine = new Set(d.route.map((p) => p.name.toUpperCase()));
      let fields = fieldsNearCached(
        `tac${step}`,
        V.lat,
        V.lon,
        Math.min(step * 1.42, 2.5e6),
        (f) => fieldShown(f, Math.min(R, 320_000)),
        1000,
      );
      // (a wide view: one here and there, the great ones first; a continent's: the plan's alone)
      if (R > 120_000) {
        const gap = 64,
          kept = new Set<string>();
        fields = fields
          .filter((f) => R < 700_000 || mine.has(f.icao))
          .sort((a, b) => Number(mine.has(b.icao)) - Number(mine.has(a.icao)) || SIZE[a.kind]! - SIZE[b.kind]!)
          .filter((f) => {
            const [x, y] = at(f.lat, f.lon);
            const i = Math.floor(x / gap),
              j = Math.floor(y / gap);
            if (!mine.has(f.icao))
              for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) if (kept.has(`${i + u},${j + v}`)) return false;
            kept.add(`${i},${j}`);
            return true;
          });
      }
      drawFields(c, fields.slice(0, 400), {
        at: (la, lo) => at(la, lo),
        mpp,
        labels: true,
        halo: day ? "rgba(6, 20, 30, 0.8)" : "rgba(3, 8, 12, 0.7)",
        marked: mine,
        box: { x: 0, y: 0, w, h: H },
        hit: (f, x, y) => this.fieldHits.push({ f, x, y }),
      });
      if (this.on.weather) this.weather?.fields(c, this.fieldHits, this.put, U, full);
    }
    // the approach (PLAN-APPROCHES AP4): engaged magenta, chosen cyan — its cone, fixes, join, missed approach, hold; the
    // field's others faint, each a place to click
    this.apprHits = [];
    if (d.appr)
      drawApproach(c, d.appr, {
        at: (la, lo) => at(la, lo),
        from: d.appr.engaged ? [d.lat, d.lon] : undefined,
        alt: (m) => `${Math.round(U.alt(m))} ${U.altName}`,
        hit: (what, x, y) => this.apprHits.push({ ...what, x, y }),
      });
    // the tracks: the common symbology — the IFF as the sensors know it (the truth's faded where they hold nothing)
    this.hits = [];
    for (const P of d.tracks) {
      const [x, y] = at(P.lat, P.lon);
      if (x < -10 || x > w + 10 || y < -10 || y > H + 10) continue;
      const sensed = P.sensors !== 0 && P.state !== "truth";
      // (the civil traffic tells its own place to all — ADS-B —: drawn faint where no sensor holds it)
      if (!sensed && P.kind !== "missile" && P.side !== "traffic") continue;
      if (!this.on.traffic && P.side === "traffic" && !P.selected && !P.locked && !P.tcas) continue;
      const side: SymSide = P.kind === "missile" ? (P.msl?.ours ? "friend" : "hostile") : sideFor(P, false);
      // (its trail — RD7 —: a line fading into the past, the map's style; a missile's its smoke's way)
      const span = trailSpan(P, this.s);
      if (this.on.trails && span > 0 && P.hist && P.hist.length > 1 && d.trailT !== undefined) {
        const pts = P.hist.filter((q) => d.trailT! - q.t <= span);
        c.strokeStyle = symColour({ kind: P.kind, side, colour: side === "player" ? P.colour : undefined });
        c.lineWidth = P.kind === "missile" ? 2 : 1.6;
        for (let k = 1; k < pts.length; k++) {
          const [x0, y0] = at(pts[k - 1]!.lat, pts[k - 1]!.lon),
            [x1, y1] = at(pts[k]!.lat, pts[k]!.lon);
          c.globalAlpha = 0.15 + 0.65 * (1 - (d.trailT - pts[k]!.t) / span);
          c.beginPath();
          c.moveTo(x0, y0);
          c.lineTo(x1, y1);
          c.stroke();
        }
        c.globalAlpha = 1;
      }
      // (a missile ended — RD8 —: SPLASH or MISS where it did, three seconds)
      if (P.msl?.end) {
        c.fillStyle = P.msl.ours ? PAL.friend : PAL.hostile;
        c.font = "700 10px Rajdhani, sans-serif";
        c.textAlign = "center";
        c.fillText(t(P.msl.end === "splash" ? "SPLASH" : "MISS"), x, y + 3);
        continue;
      }
      const trk = Math.hypot(P.v[0], P.v[1]) > 3 ? Math.atan2(P.v[0], P.v[1]) + rot : null;
      drawSym(
        c,
        x,
        y,
        {
          kind: P.kind,
          side,
          colour: side === "player" ? P.colour : undefined,
          state: P.state,
          trk,
          locked: P.locked,
          selected: P.selected,
          age: P.cm ? 5 - P.cm.life : undefined,
          atUs: P.msl?.target === "own",
          tcas: P.tcas,
        },
        P.kind === "flare" || P.kind === "chaff" ? 5 : 6.5,
        1.5,
      );
      if (P.kind !== "flare" && P.kind !== "chaff") this.hits.push({ id: P.id, x, y });
      // (its name, its height over or under ours — the selected one's always, the others' where there is room)
      if (P.kind !== "missile" && P.kind !== "flare" && P.kind !== "chaff") {
        const main = P.selected || P.locked;
        const said = P.name.slice(0, 14);
        const wide = said.length * 6.4;
        if (main || (full && this.put.put(x + 9, y - 15, x + 12 + wide, y + 8))) {
          const col = P.selected
            ? PAL.select
            : main
              ? "#ffffff"
              : symColour({ kind: P.kind, side, colour: side === "player" ? P.colour : undefined });
          text(said, x + 11, y - 9, col, main ? 11.5 : 10.5);
          if (P.kind === "air" && Math.abs(P.rt[2]) >= 100) {
            const v = P.rt[2];
            text(`${v > 0 ? "▲" : "▼"} ${U.fAlt(Math.abs(Math.round(v / 100) * 100))}`, x + 11, y + 3, col, 9.5);
          }
        }
      }
      // (a missile's line to its target and its time to go)
      if (P.msl?.target && P.msl.tti !== null) {
        const tg = P.msl.target === "own" ? null : d.tracks.find((q) => q.id === P.msl!.target);
        const [tx, ty] = tg ? at(tg.lat, tg.lon) : [cx, cy];
        c.strokeStyle = P.msl.ours ? "rgba(95, 210, 255, 0.7)" : "rgba(255, 75, 60, 0.8)";
        c.setLineDash([3, 3]);
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(tx, ty);
        c.stroke();
        c.setLineDash([]);
        c.fillStyle = c.strokeStyle;
        c.font = "600 9px JetBrains Mono, monospace";
        c.fillText(`${Math.round(P.msl.tti)} s`, (x + tx) / 2 + 4, (y + ty) / 2);
      }
      if (P.msl?.decoyed) {
        c.fillStyle = P.msl.ours ? PAL.friend : PAL.hostile;
        c.font = "700 9px Rajdhani, sans-serif";
        c.textAlign = "center";
        c.fillText(t("DECOYED"), x, y + 16);
      }
    }
    // (W13e — the team's targets: a line from each member to its target, the member's name under it)
    for (const m of d.team ?? []) {
      if (!m.target) continue;
      const a = this.hits.find((h) => h.id === m.id),
        b = this.hits.find((h) => h.id === m.target);
      if (!b) continue;
      c.strokeStyle = "rgba(95, 231, 255, 0.85)";
      c.lineWidth = 1.2;
      if (a) {
        c.setLineDash([4, 3]);
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
        c.setLineDash([]);
      }
      const k = (d.team ?? []).filter((x) => x.target === m.target).indexOf(m);
      c.fillStyle = "rgba(95, 231, 255, 1)";
      c.font = "700 10px Rajdhani, sans-serif";
      c.textAlign = "left";
      c.fillText(`→ ${m.name}`, b.x + 10, b.y + 14 + 11 * k);
    }
    // the place clicked
    if (this.pin) {
      const [x, y] = at(this.pin.lat, this.pin.lon);
      line(
        [
          [cx, cy],
          [x, y],
        ],
        "rgba(111, 227, 161, 0.75)",
        1.2,
        [3, 5],
      );
      c.beginPath();
      c.arc(x, y - 11, 6, Math.PI * 0.85, Math.PI * 2.15);
      c.lineTo(x, y);
      c.closePath();
      c.fillStyle = "#6fe3a1";
      c.strokeStyle = "rgba(2, 10, 6, 0.85)";
      c.lineWidth = 2.5;
      c.stroke();
      c.fill();
      c.beginPath();
      c.arc(x, y - 11, 2.2, 0, 2 * Math.PI);
      c.fillStyle = "#04140b";
      c.fill();
    }
    // what lies off the map and matters: at its edge, its way and its distance
    const next = d.route.find((p) => p.active) ?? (d.route.length === 1 ? d.route[0] : undefined);
    const wanted: { lat: number; lon: number; col: string }[] = [];
    if (next) wanted.push({ ...next, col: "#ff8dea" });
    for (const P of d.tracks) if (P.selected || P.locked) wanted.push({ lat: P.lat, lon: P.lon, col: P.locked ? "#ff8a70" : PAL.select });
    if (!V.follow) wanted.push({ lat: d.lat, lon: d.lon, col: "#ffffff" });
    for (const q of wanted)
      this.edge(c, at(q.lat, q.lon), free, q.col, U.fDist(greatCircle(d.lat, d.lon, q.lat, q.lon, EARTH_R).dist, 0), text);
    // a pad's sight
    if (full && performance.now() - this.padAt < 6000) {
      const [x, y] = this.sight;
      for (const pass of [0, 1]) {
        c.strokeStyle = pass ? "#7fdcff" : "rgba(3, 8, 12, 0.8)";
        c.lineWidth = pass ? 1.8 : 4.5;
        c.beginPath();
        c.arc(x, y, 15, 0, 2 * Math.PI);
        for (const [a, b] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          c.moveTo(x + a * 10, y + b * 10);
          c.lineTo(x + a * 21, y + b * 21);
        }
        c.stroke();
      }
    }
    // the craft: its nose its heading; someone on foot: a dot, and what they look at
    if (d.foot) walker(c, cx, cy, d.hdg + rot, full ? 1.25 : 1);
    else {
      c.save();
      c.translate(cx, cy);
      c.rotate(d.hdg + rot);
      c.scale(full ? 1.35 : 1.15, full ? 1.35 : 1.15);
      c.beginPath();
      c.moveTo(0, -10);
      c.lineTo(6.5, 7);
      c.lineTo(0, 3.4);
      c.lineTo(-6.5, 7);
      c.closePath();
      c.strokeStyle = "rgba(2, 8, 12, 0.9)";
      c.lineWidth = 3.4;
      c.stroke();
      c.fillStyle = "#ffffff";
      c.fill();
      c.restore();
    }
    if (this.profile) {
      const bh = full ? 120 : Math.round(H * 0.3) - 18;
      const box = full
        ? { x: free.x0 + 8, y: free.y1 - bh - 10, w: Math.min(620, free.x1 - free.x0 - 16), h: bh }
        : { x: 6, y: H - bh - 18, w: w - 12, h: bh };
      // (the approach's once it is flown or near; the terrain ahead before)
      const A = d.appr;
      const near = A?.profile && (A.engaged || A.fixes.some((q) => greatCircle(d.lat, d.lon, q.lat, q.lon, EARTH_R).dist < 30_000));
      if (near) this.drawProfile(c, d, box);
      else this.terrainProfile(c, d, U, box, R, text);
    }
    this.scaleBar(c, U, mpp, full ? free.x0 + 8 : 8, full ? free.y1 - (this.profile ? 146 : 14) : H - 8, text);
  }

  /** Two rings a round distance apart about the craft; on the outer one the compass. */
  private rings(c: CanvasRenderingContext2D, cx: number, cy: number, R: number, mpp: number, U: Units, full: boolean, day: boolean) {
    const u = U.distM;
    const step = [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].findLast((q) => q * u <= R * 0.52) ?? 0.02;
    const r1 = (step * u) / mpp;
    const ink = day ? "rgba(20, 50, 70, 0.55)" : "rgba(150, 215, 245, 0.42)";
    c.strokeStyle = ink;
    c.lineWidth = 1;
    for (const k of [1, 2]) {
      c.beginPath();
      c.arc(cx, cy, r1 * k, 0, 2 * Math.PI);
      c.stroke();
    }
    const rot = this.view.rot;
    const ro = r1 * 2;
    for (let a = 0; a < 360; a += full ? 10 : 30) {
      const th = a * D + rot;
      const s = Math.sin(th),
        q = -Math.cos(th);
      const l = a % 30 ? 4 : 8;
      c.beginPath();
      c.moveTo(cx + s * ro, cy + q * ro);
      c.lineTo(cx + s * (ro - l), cy + q * (ro - l));
      c.stroke();
      if (a % 90 && !full) continue;
      if (a % 30) continue;
      const main = a % 90 === 0;
      c.font = `700 ${main ? 13 : 10}px ${FONT}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = a === 0 ? "#ffb35c" : day ? "#1f3d50" : "rgba(214, 236, 248, 0.92)";
      c.strokeStyle = day ? "rgba(255, 255, 255, 0.8)" : "rgba(3, 8, 12, 0.8)";
      c.lineWidth = 3;
      const s2 = main ? LETTERS[a / 90]! : String(a / 10);
      c.strokeText(s2, cx + s * (ro - 17), cy + q * (ro - 17));
      c.fillText(s2, cx + s * (ro - 17), cy + q * (ro - 17));
    }
    c.font = `600 10.5px ${FONT}`;
    c.textAlign = "center";
    c.fillStyle = day ? "#1f3d50" : "rgba(190, 226, 244, 0.95)";
    c.strokeStyle = day ? "rgba(255, 255, 255, 0.8)" : "rgba(3, 8, 12, 0.8)";
    c.lineWidth = 3;
    const said = stepWords(step, U);
    c.strokeText(said, cx + r1 * 0.707, cy + r1 * 0.707);
    c.fillText(said, cx + r1 * 0.707, cy + r1 * 0.707);
  }

  private marks(c: CanvasRenderingContext2D, d: JetMapData, text: (s: string, x: number, y: number, col: string, size?: number) => void) {
    const V = this.view;
    for (const m of d.marks ?? []) {
      const [x, y] = V.project(m.lat, m.lon);
      const r = (m.r ?? 0) / V.mpp;
      if (x < -r - 60 || y < -r - 60 || x > V.w + r + 60 || y > V.h + r + 60) continue;
      if (m.kind === "threat") {
        c.beginPath();
        c.arc(x, y, r, 0, 2 * Math.PI);
        c.fillStyle = "rgba(255, 75, 60, 0.13)";
        c.fill();
        c.setLineDash([8, 6]);
        c.strokeStyle = PAL.hostile;
        c.lineWidth = 1.8;
        c.stroke();
        c.setLineDash([]);
        text(m.label, x + r * 0.71 + 4, y - r * 0.71, PAL.hostile, 11);
      } else if (m.kind === "zone") {
        const live = m.state === "active";
        c.globalAlpha = live ? 1 : 0.6;
        c.beginPath();
        c.arc(x, y, Math.max(r, 7), 0, 2 * Math.PI);
        c.setLineDash(live ? [] : [5, 5]);
        c.strokeStyle = "#ffb03a";
        c.lineWidth = 2.4;
        c.stroke();
        c.setLineDash([]);
        text(m.label.slice(0, 34), x + Math.max(r, 7) * 0.71 + 5, y - Math.max(r, 7) * 0.71, "#ffc66e", 11);
        c.globalAlpha = 1;
      } else if (!d.tracks.some((q) => Math.abs(q.lat - m.lat) < 2e-3 && Math.abs(q.lon - m.lon) < 2e-3)) {
        // (a unit the sensors do not hold: known from the briefing)
        const side: SymSide = m.kind === "carrier" ? "carrier" : m.kind === "dead" ? "dead" : m.kind;
        drawSym(
          c,
          x,
          y,
          { kind: m.air ? "air" : "ground", side, state: "datalink", trk: m.air && m.hdg !== undefined ? m.hdg * D + V.rot : null },
          7,
          1.6,
        );
        text(m.label.slice(0, 20), x + 11, y - 8, "#dfe8ee", 10.5);
      }
    }
  }

  /** the arrows drawn at the edge this time */
  private edges: [number, number][] = [];
  /** Something off the free part of the map: an arrow at its edge, its distance. */
  private edge(
    c: CanvasRenderingContext2D,
    p: [number, number],
    f: { x0: number; y0: number; x1: number; y1: number },
    col: string,
    said: string,
    text: (s: string, x: number, y: number, col: string, size?: number, align?: CanvasTextAlign) => void,
  ) {
    const m = 14;
    if (p[0] > f.x0 + 4 && p[0] < f.x1 - 4 && p[1] > f.y0 + 4 && p[1] < f.y1 - 4) return;
    const cx = (f.x0 + f.x1) / 2,
      cy = (f.y0 + f.y1) / 2;
    const dx = p[0] - cx,
      dy = p[1] - cy;
    const k = Math.min(((f.x1 - f.x0) / 2 - m) / Math.max(Math.abs(dx), 1e-6), ((f.y1 - f.y0) / 2 - m) / Math.max(Math.abs(dy), 1e-6));
    let x = cx + dx * k,
      y = cy + dy * k;
    // (two the same way: side by side along the edge)
    const along = Math.abs(dx) * k > (f.x1 - f.x0) / 2 - m - 2;
    while (this.edges.some((q) => Math.hypot(q[0] - x, q[1] - y) < 30)) along ? (y += 32) : (x += 58);
    this.edges.push([x, y]);
    c.save();
    c.translate(x, y);
    c.rotate(Math.atan2(dy, dx));
    c.beginPath();
    c.moveTo(8, 0);
    c.lineTo(-5, 6);
    c.lineTo(-2, 0);
    c.lineTo(-5, -6);
    c.closePath();
    c.strokeStyle = "rgba(3, 8, 12, 0.9)";
    c.lineWidth = 3;
    c.stroke();
    c.fillStyle = col;
    c.fill();
    c.restore();
    const right = dx > 0;
    text(
      said,
      x + (Math.abs(dx) * k > (f.x1 - f.x0) / 2 - m - 2 ? (right ? -10 : 10) : 0),
      y + (dy > 0 ? -13 : 13),
      col,
      10.5,
      Math.abs(dx) * k > (f.x1 - f.x0) / 2 - m - 2 ? (right ? "right" : "left") : "center",
    );
  }

  /** The terrain ahead, in profile: along the path predicted, then straight on; the craft's height and its climb over it. */
  private terrainProfile(
    c: CanvasRenderingContext2D,
    d: JetMapData,
    U: Units,
    b: { x: number; y: number; w: number; h: number },
    R: number,
    text: (s: string, x: number, y: number, col: string, size?: number, align?: CanvasTextAlign) => void,
  ) {
    const reach = Math.min(Math.max(R * 1.2, 4000), 80_000);
    const n = Math.min(160, Math.round(b.w / 3));
    // (the way: the prediction's points by the distance flown, then its last heading kept)
    const way: { lat: number; lon: number; s: number }[] = [{ lat: d.lat, lon: d.lon, s: 0 }];
    for (const p of d.pred.slice(1)) {
      const q = way.at(-1)!;
      way.push({ lat: p.lat, lon: p.lon, s: q.s + greatCircle(q.lat, q.lon, p.lat, p.lon, EARTH_R).dist });
    }
    const e = way.at(-1)!,
      e0 = way.at(-2);
    const hd = e0 && e.s > 1 ? greatCircle(e0.lat, e0.lon, e.lat, e.lon, EARTH_R).bearingDeg * D : d.hdg;
    let k = 0;
    const off = this.ground.body !== "earth";
    const hs: (number | null)[] = [];
    for (let i = 0; i <= n; i++) {
      const s = (reach * i) / n;
      while (k < way.length - 2 && way[k + 1]!.s < s) k++;
      let lat: number, lon: number;
      if (s >= e.s || way.length < 2) {
        const o = s - e.s;
        lat = e.lat + (Math.cos(hd) * o) / 111_195;
        lon = e.lon + (Math.sin(hd) * o) / (111_195 * Math.cos(e.lat * D));
      } else {
        const a = way[k]!,
          z = way[k + 1]!;
        const f = (s - a.s) / Math.max(1e-6, z.s - a.s);
        lat = a.lat + (z.lat - a.lat) * f;
        lon = a.lon + (z.lon - a.lon) * f;
      }
      const v = this.ground.heightAt(lat, lon);
      hs.push(v === null ? null : off ? v : Math.max(0, v));
    }
    // (off the Earth: over the relief's own zero, the lowest ground at the foot)
    const low = off ? Math.min(...hs.filter((v): v is number => v !== null), 0) : 0;
    const alt = off ? (hs[0] ?? 0) + (d.agl ?? 0) : d.alt;
    const top = Math.max(alt - low, ...hs.map((v) => (v ?? low) - low)) * 1.12 + 120;
    const X = (i: number) => b.x + (b.w * i) / n,
      Y = (v: number) => b.y + b.h - (b.h * (v - low)) / top;
    c.save();
    c.fillStyle = "rgba(5, 11, 18, 0.86)";
    c.strokeStyle = "rgba(150, 210, 245, 0.28)";
    c.lineWidth = 1;
    c.beginPath();
    c.roundRect(b.x, b.y, b.w, b.h, 4);
    c.fill();
    c.stroke();
    c.clip();
    const agl = d.agl ?? d.alt - (hs[0] ?? 0);
    const [lo, hi] = warnFrom(alt, agl);
    for (let i = 0; i < n; i++) {
      const v = hs[i],
        z = hs[i + 1];
      if (v === null || v === undefined || z === null || z === undefined) continue;
      const m = Math.max(v, z);
      c.fillStyle = m >= hi ? "#c43a30" : m >= lo ? "#b98433" : "#4c5f63";
      c.beginPath();
      c.moveTo(X(i), Y(low));
      c.lineTo(X(i), Y(v));
      c.lineTo(X(i + 1) + 0.6, Y(z));
      c.lineTo(X(i + 1) + 0.6, Y(low));
      c.fill();
    }
    // (the way flown: the climb kept)
    const slope = d.gs > 20 ? (d.vs ?? 0) / d.gs : 0;
    c.setLineDash([6, 4]);
    c.strokeStyle = "#ffffff";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(X(0) + 12, Y(alt));
    c.lineTo(X(n), Y(alt + slope * reach));
    c.stroke();
    c.setLineDash([]);
    c.beginPath();
    c.moveTo(X(0) + 14, Y(alt));
    c.lineTo(X(0) + 3, Y(alt) - 4.5);
    c.lineTo(X(0) + 3, Y(alt) + 4.5);
    c.closePath();
    c.fillStyle = "#ffffff";
    c.fill();
    text(U.fAlt(d.alt), X(0) + 18, Y(alt) - 9, "#ffffff", 10.5);
    text(U.fDist(reach, 0), b.x + b.w - 5, b.y + 9, "#b9d4e4", 10.5, "right");
    c.restore();
  }

  private scaleBar(
    c: CanvasRenderingContext2D,
    U: Units,
    mpp: number,
    x: number,
    y: number,
    text: (s: string, x: number, y: number, col: string, size?: number) => void,
  ) {
    const u = U.distM;
    const q =
      [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].findLast((v) => (v * u) / mpp <= 90) ?? 0.01;
    const l = (q * u) / mpp;
    c.beginPath();
    c.moveTo(x, y - 5);
    c.lineTo(x, y);
    c.lineTo(x + l, y);
    c.lineTo(x + l, y - 5);
    c.strokeStyle = "rgba(3, 8, 12, 0.8)";
    c.lineWidth = 3.5;
    c.stroke();
    c.strokeStyle = "#e6f1f8";
    c.lineWidth = 1.5;
    c.stroke();
    text(stepWords(q, U), x + l + 6, y - 3, "#e6f1f8", 10.5);
  }

  // ------------------------------------------------------------------------------------ round the map
  private footKey = "";
  private syncDom(d: JetMapData, U: Units, full: boolean) {
    const V = this.view;
    this.btns.me!.classList.toggle("call", !V.follow);
    this.btns.me!.classList.toggle("on", V.follow);
    this.btns.auto!.classList.toggle("on", this.auto);
    this.btns.prof!.classList.toggle("on", this.profile);
    this.btns.up!.classList.toggle("on", !this.northUp);
    (this.btns.up!.firstElementChild as SVGElement).style.transform = `rotate(${(V.rot / D).toFixed(1)}deg)`;
    if (!full) return;
    const i = V.inset;
    this.stage.style.setProperty("--jm-l", `${i.l}px`);
    this.stage.style.setProperty("--jm-t", `${i.t}px`);
    this.plan?.sync(performance.now());
    // the foot: the flight's figures, what is under the pointer
    const next = d.route.find((p) => p.active);
    const g = next ? greatCircle(d.lat, d.lon, next.lat, next.lon, EARTH_R) : null;
    const p = this.pointer && V.unproject(this.pointer.x, this.pointer.y);
    const z = p ? this.ground.heightAt(p[0], p[1]) : null;
    const pg = p ? greatCircle(d.lat, d.lon, p[0], p[1], EARTH_R) : null;
    const cells: [string, string, string?][] = [
      [t("SPEED"), U.fSpd(d.gs)],
      [t("ALTITUDE"), d.alt >= 20_000 ? U.fDist(d.alt, 1) : U.fAlt(d.alt)],
      [
        tr({ fr: "SOL", en: "GROUND" }),
        d.agl !== undefined ? U.fAlt(Math.max(0, d.agl)) : "—",
        d.agl !== undefined && d.agl < 150 ? "low" : "",
      ],
      [tr({ fr: "CAP", en: "HEADING" }), `${deg3(d.hdg / D)}°`],
    ];
    if (next && g)
      cells.push([
        d.foot ? tr({ fr: "BUT", en: "GOAL" }) : tr({ fr: "PROCHAIN POINT", en: "NEXT POINT" }),
        `${next.name} · ${deg3(g.bearingDeg)}° · ${d.foot && g.dist < 1000 ? `${Math.round(g.dist)} m` : U.fDist(g.dist, 1)}${d.foot || d.gs > 20 ? ` · ${hms(g.dist / Math.max(d.gs, WALK))}` : ""}`,
        "next",
      ]);
    if (d.body === "miller" && d.tSec !== undefined) {
      const k = nextWall(d.lat, d.lon, d.tSec, EARTH_R);
      cells.push([
        tr({ fr: "PROCHAINE VAGUE", en: "NEXT WAVE" }),
        `${hms(k.inS)} · ${U.fAlt(k.height)} · ${deg3(k.from)}° · ${U.fDist(k.dist, 0)}`,
        k.inS < 900 ? "low" : "",
      ]);
    }
    if (p && pg)
      cells.push([
        tr({ fr: "SOUS LE CURSEUR", en: "UNDER THE POINTER" }),
        `${z !== null ? `${U.fAlt(Math.max(0, z))} · ` : ""}${deg3(pg.bearingDeg)}° · ${d.foot && pg.dist < 1000 ? `${Math.round(pg.dist)} m` : U.fDist(pg.dist, 1)}`,
        "ptr",
      ]);
    const key = cells.map((q) => q.join("·")).join("|");
    if (key === this.footKey) return;
    this.footKey = key;
    this.foot.replaceChildren(
      ...cells.map(([a, b, cls]) => {
        const e = h("div", `jm-cell ${cls ?? ""}`);
        e.append(h("small", "", a), h("b", "", b));
        return e;
      }),
    );
  }

  /** Where the approach's parts were drawn [CSS px] (tests). */
  approachHitsNow() {
    return this.apprHits.slice();
  }

  /** The approach's vertical profile in a band at the map's foot (AP4 — the shared drawing: world/approach-draw.ts). */
  private drawProfile(c: CanvasRenderingContext2D, d: JetMapData, box: { x: number; y: number; w: number; h: number }) {
    const U = unitsFor(this.s);
    drawApproachProfile(
      c,
      d.appr!,
      box,
      { lat: d.lat, lon: d.lon, alt: d.alt },
      {
        alt: (m) => `${Math.round(U.alt(m))}`,
        label: `${U.dist(25_000).toFixed(0)} ${U.distName} · ${U.altName}`,
      },
    );
  }
}
