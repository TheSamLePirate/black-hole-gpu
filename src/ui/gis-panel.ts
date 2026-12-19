// The GIS viewer's explorer (docs/PLAN-GIS-VIEWER-AAA.md §4, G1): a panel docked over the view in the free camera without
// a craft — add a service by its URL (WMS, WMTS, XYZ, KML) or a KML file; the tree source → layer/folder → feature, each
// shown or hidden, its opacity and its place among the image layers; « Aller à » on any of them; a feature's card (its
// name, its description as text, its attributes, its place); the 2D map (the Atlas) framed on what is shown. Everything
// it does goes through the one service (gis/service.ts), as TARS's and `__bh.gis`'s do.
// (6 Dec 2026, Sam: « un full GIS Explorer, drag-resizable ») Three tabs — the layers (the tree, its filters, a layer's
// information, shown alone), the catalogue (public layers on the web, gis/catalogue.ts, each added over its place in one
// click), the objects (a vector layer's attribute table, sorted by any column); the panel moved by its head, resized by its
// edges and corner, the card's height by the bar above it, folded to its head, docked again by a double click on its head —
// its place kept in the browser (a convenience: lost with the site's data, never needed).

import "./gis-panel.css";
import { fmtLatLon } from "../game/geo";
import { lang, t, tf } from "../i18n";
import { type UnitSys, type Units, unitsOf } from "./unitsys";
import { type BuildingJoins, type JoinBy, type JoinState, type LayerJoin, rampAt } from "../gis/building-join";
import type { BuildingCard, BuildingSelection } from "../gis/buildings";
import type { LighthouseCardView } from "./lighthouse-card";
import { GIS_BODIES, type GisBody } from "../gis/body";
import { addFromCatalogue, CATALOGUE_THEMES, type CatalogueEntry, catalogueSource, GIS_CATALOGUE } from "../gis/catalogue";
import { parsePlanetaryCoords, searchPlanetaryPlaces } from "../gis/planetary-places";
import type { DrapeTarget, GisFeature, GisLayer, GisSource, ImportOptions, WmsOptions, XyzOptions } from "../gis/model";
import { GIS_SAMPLES, sampleBytes } from "../gis/samples";
import { FILTER_OPS, type FilterOp, fieldsOf, type LayerStyle, toHex } from "../gis/style";
import type { GisService } from "../gis/service";
import type { AnimRow } from "../gis/models3d";
import type { TrackPlayback, TrackPlayRow } from "../gis/track-playback";
import { TRACK_SPEEDS, TRACK_VIEWS, type TrackView } from "../gis/track-play";
import { geocode, parseCoords } from "../game/geocode";
import { button, el, h } from "./kit";
import { onEscape } from "./keys";
import { store } from "../util/storage";
import { wm } from "./wm/window-manager";

/** (E3) a measured length in the player's units: metres to a kilometre, then kilometres (feet, then miles) */
function fmtLen(m: number, U: Units): string {
  if (U.sys === "imperial") return m < 1609.344 ? `${(m / 0.3048).toFixed(0)} ft` : `${(m / 1609.344).toFixed(3)} mi`;
  return m < 1000 ? `${m.toFixed(1)} m` : `${(m / 1000).toFixed(3)} km`;
}
/** (E3) a measured area: m² to a hectare, ha to a km², then km² (ft², acres, mi²) */
function fmtArea(a: number, U: Units): string {
  if (U.sys === "imperial") {
    const ft2 = a / 0.09290304;
    return ft2 < 43560 ? `${ft2.toFixed(0)} ft²` : a < 2589988 ? `${(ft2 / 43560).toFixed(2)} acres` : `${(a / 2589988.11).toFixed(3)} mi²`;
  }
  return a < 1e4 ? `${a.toFixed(0)} m²` : a < 1e6 ? `${(a / 1e4).toFixed(2)} ha` : `${(a / 1e6).toFixed(3)} km²`;
}

export interface GisPanelHost {
  /** (E3) the player's units (metric by default) */
  units?(): UnitSys | undefined;
  /** the 2D map (the Atlas) opened, a box framed */
  openMap(box: { w: number; s: number; e: number; n: number } | null): void;
  /** a message on the screen (a toast) */
  toast(text: string): void;
  /** (G5) the game's building selected in the view: its card shown when no feature is */
  buildings?: BuildingSelection;
  /** (G5, 3rd lot) the vector layers joined to the game's buildings */
  joins?: BuildingJoins;
  /** (G5, 5th lot) the free camera taken back to the building selected: why not, or null */
  buildingBack?: () => string | null;
  /** (G4-3D, animations) a 3D object's animations: its row (null: none, or not made yet), set (its row, or why not) */
  animations?: {
    of(featureId: string): AnimRow | null;
    set(featureId: string, patch: Record<string, unknown> & { restart?: boolean; reset?: boolean }): AnimRow | string;
  };
  /** (PLAN-DRONE-AAA D2) the timed tracks' playbacks: ▶ in the layer's row, the controls in the track's card */
  tracks?: Pick<TrackPlayback, "row" | "play" | "pause" | "stop" | "seek" | "set" | "listen" | "active">;
  /** (PLAN-DRONE-AAA D3) a photo: « voir depuis la photo » (why not, or null), its frame's distance ahead [m] (null: not placed) */
  photos?: {
    view(featureId: string): string | null;
    frameOf(featureId: string): number | null;
    frame(featureId: string, m: number): string | null;
  };
  /** (PLAN-PHARES-AAA PH7) the free camera put to look at a lighthouse from the sea: why not, or null */
  lighthouseLook?: (id: string) => Promise<string | null>;
}

/** a playback's time, m:ss */
const clockOf = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const TRACK_VIEW_LABEL = (v: TrackView) =>
  ({
    gimbal: t("Gimbal camera"),
    around: t("Around"),
    chase: t("Chase"),
    tower: t("Tower"),
    director: t("Director"),
  })[v];

const JOIN_STATES: JoinState[] = ["ok", "ambiguous", "missing", "stale", "nocell", "unsourced"];
const joinStateLabel = (s: JoinState) =>
  ({
    ok: t("joined"),
    ambiguous: t("ambiguous"),
    missing: t("not found"),
    stale: t("stale"),
    nocell: t("not loaded"),
    unsourced: t("no source"),
  })[s];
const rgbCss = (c: readonly number[]) => `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`;

const KIND_LABEL: Record<string, string> = { wms: "WMS", wmts: "WMTS", xyz: "XYZ", kml: "KML", geojson: "GeoJSON", model: "3D" };

/** (E4) an XYZ form's fields as options (`{s}` typed as a list) */
function xyzOf(X: { minZ?: number; maxZ?: number; subdomains?: string; size?: number; credit?: string }): XyzOptions {
  const o: XyzOptions = {};
  if (Number.isFinite(X.minZ)) o.minZ = X.minZ;
  if (Number.isFinite(X.maxZ)) o.maxZ = X.maxZ;
  const s = (X.subdomains ?? "")
    .split(/[\s,;]+/)
    .map((v) => v.trim())
    .filter(Boolean);
  if (s.length) o.subdomains = s;
  if (X.size === 256 || X.size === 512) o.size = X.size;
  if (X.credit !== undefined) o.credit = X.credit;
  return o;
}
const THEME_LABEL = (k: string) =>
  ({
    maps: t("Maps"),
    outdoors: t("Outdoors"),
    risks: t("Risks"),
    history: t("History"),
    city: t("City"),
    sea: t("Sea"),
    world: t("World"),
    science: t("Science"),
    missions: t("Missions"),
  })[k] ?? k;

const BODY_LABEL = (b: GisBody) => (b === "moon" ? t("Moon") : b === "mars" ? t("Mars") : t("Earth"));

/** the panel's place: docked on the right (the view's height), or free; its size; the card's height; folded; the tab */
export interface PanelGeometry {
  dock: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  card: number;
  folded: boolean;
  tab: PanelTab;
}
type PanelTab = "layers" | "order" | "catalogue" | "objects";
const isTab = (v: unknown): v is PanelTab => v === "layers" || v === "order" || v === "catalogue" || v === "objects";
const GEO_KEY = "gis.panel.v1";
const GEO0: PanelGeometry = { dock: true, x: 0, y: 0, w: 400, h: 600, card: 260, folded: false, tab: "layers" };
const MIN_W = 300,
  MIN_H = 220,
  MAX_ROWS = 400;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class GisPanel {
  readonly root = h("aside", { class: "gis", "data-testid": "gis-panel", "aria-label": "GIS" });
  private tree = el("div", "gis-tree");
  private card = el("section", "gis-card");
  private status = el("div", "gis-status");
  private body = el("div", "gis-body");
  private paneLayers = el("section", "gis-pane");
  private paneCat = el("section", "gis-pane");
  private paneObj = el("section", "gis-pane");
  private paneOrder = el("section", "gis-pane");
  private orderBox = el("div", "gis-tree gis-order");
  private globalOp = h("input", {
    type: "range",
    min: "0",
    max: "100",
    class: "gis-op",
    "data-testid": "gis-global-op",
  }) as HTMLInputElement;
  private globalOpLabel = el("span", "gis-op-val");
  /** (E1) the row of the order to focus again once drawn (moved by the keyboard) */
  private orderFocus: string | null = null;
  private catList = el("div", "gis-tree");
  private objTable = el("div", "gis-tree gis-table-wrap");
  private catFilter = h("input", { class: "gis-filter", type: "search", "data-testid": "gis-cat-filter" }) as HTMLInputElement;
  private catTheme = "";
  private objLayer = h("select", { class: "gis-obj-layer", "data-testid": "gis-obj-layer" }) as HTMLSelectElement;
  private objFilter = h("input", { class: "gis-filter", type: "search", "data-testid": "gis-obj-filter" }) as HTMLInputElement;
  private objSort: { key: string; dir: 1 | -1 } = { key: "", dir: 1 };
  private split = h("div", { class: "gis-split", role: "separator", "aria-orientation": "horizontal", "data-testid": "gis-split" });
  private tabs = new Map<PanelGeometry["tab"], HTMLButtonElement>();
  private foldBtn!: HTMLButtonElement;
  /** only the layers shown (and their groups) in the tree */
  private onlyShown = false;
  /** a source's layers filtered by their title or name (a WMTS of 1 338 layers) */
  private layerFilters = new Map<string, string>();
  /** the layers whose information is open */
  private infoOpen = new Set<string>();
  /** the catalogue's entries being added */
  private adding = new Set<string>();
  geo: PanelGeometry = { ...GEO0 };
  private filter = h("input", { class: "gis-filter", type: "search", "data-testid": "gis-filter" }) as HTMLInputElement;
  private url = h("input", { class: "gis-url", type: "url", "data-testid": "gis-url", spellcheck: "false" }) as HTMLInputElement;
  private file = h("input", {
    type: "file",
    accept:
      ".kml,.kmz,.geojson,.json,.gpx,.csv,.tsv,.wkt,.txt,.glb,.gltf,.dae,model/gltf-binary,model/gltf+json,model/vnd.collada+xml,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz,application/geo+json,application/gpx+xml,text/csv",
    multiple: true,
    hidden: true,
    "data-testid": "gis-file",
  }) as HTMLInputElement;
  private openFolders = new Set<string>();
  /** (G5, 3rd lot) the vector layers whose join form is open */
  private joinForms = new Set<string>();
  /** (E2) the vector layers whose look form is open */
  private bodyBtns = new Map<GisBody, HTMLButtonElement>();
  private styleForms = new Set<string>();
  private unEscape: (() => void) | null = null;
  /** a place clicked in the view and what the services said of it (GetFeatureInfo — G2), shown when no feature is selected */
  private info: { lat: number; lon: number; rows: { layer: string; text: string }[]; asking: boolean } | null = null;
  /** (PLAN-PHARES-AAA PH7) a lighthouse's card (its tower clicked in the view, or opened by __bh / TARS), over the rest */
  private lighthouse: LighthouseCardView | null = null;

  constructor(
    private g: GisService,
    private host: GisPanelHost,
  ) {
    this.url.placeholder = t("URL of a WMS, WMTS, XYZ tiles, KML, KMZ or GeoJSON…");
    // (E4) the URLs added lately, offered as one types
    this.url.setAttribute("list", "gis-recent-urls");
    this.renderRecent();
    this.filter.placeholder = t("Find a layer or a feature (name, attribute)…");
    const add = button({ label: t("Add"), kind: "primary", testid: "gis-add", onClick: () => this.addUrl() });
    const fileBtn = button({
      label: t("File…"),
      title: t("A KML, KMZ or GeoJSON file"),
      testid: "gis-file-btn",
      onClick: () => this.file.click(),
    });
    this.url.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === "Enter") this.addUrl();
    };
    this.filter.onkeydown = (e) => e.stopPropagation();
    this.filter.oninput = () => this.render();
    this.file.onchange = () => void this.addFiles();
    // (the game's examples — gis/samples.ts: 3D objects at their real place)
    const examples = h(
      "select",
      { class: "gis-examples", "data-testid": "gis-examples", title: t("Examples shipped with the game") },
      h("option", { value: "" }, t("Examples…")),
      ...GIS_SAMPLES.map((s) => h("option", { value: s.id }, t(s.title))),
    ) as HTMLSelectElement;
    examples.onchange = () => {
      const id = examples.value;
      examples.value = "";
      if (id) void this.addExample(id);
    };
    const close = button({ icon: "close", title: t("Close the GIS (layers stay shown)"), testid: "gis-close", onClick: () => this.hide() });
    const map = button({ label: t("2D map"), testid: "gis-map", onClick: () => this.host.openMap(this.g.shownBox()) });
    this.foldBtn = button({
      label: "▁",
      title: t("Fold to its head"),
      testid: "gis-fold-panel",
      onClick: () => this.setFolded(!this.geo.folded),
    });
    const bodyBar = h("div", { class: "gis-bodies", role: "group", "aria-label": t("Body") });
    for (const b of GIS_BODIES) {
      const btn = h(
        "button",
        { type: "button", class: "gis-chipbtn", "data-testid": `gis-body-${b}`, "aria-pressed": String(b === this.g.body) },
        BODY_LABEL(b),
      ) as HTMLButtonElement;
      btn.onclick = () => this.g.setBody(b);
      this.bodyBtns.set(b, btn);
      bodyBar.append(btn);
    }
    const dock = button({ label: "⇥", title: t("Dock on the right"), testid: "gis-dock", onClick: () => this.dock() });
    const head = h("header", { class: "gis-head" }, el("h2", "", t("GIS viewer")), bodyBar, map, dock, this.foldBtn, close);
    // (the tabs)
    const nav = h("nav", { class: "gis-tabs", role: "tablist" });
    for (const [k, label] of [
      ["layers", t("Layers")],
      ["order", t("Order")],
      ["catalogue", t("Catalogue")],
      ["objects", t("Objects")],
    ] as const) {
      const b = h("button", { type: "button", class: "gis-tab", role: "tab", "data-testid": `gis-tab-${k}` }, label) as HTMLButtonElement;
      b.onclick = () => this.setTab(k);
      this.tabs.set(k, b);
      nav.append(b);
    }
    // (the layers: add, the filters, the tree)
    const only = h("label", { class: "gis-check", title: t("Only the layers shown") }) as HTMLLabelElement;
    const onlyBox = h("input", { type: "checkbox", "data-testid": "gis-only-shown" }) as HTMLInputElement;
    onlyBox.onchange = () => {
      this.onlyShown = onlyBox.checked;
      this.render();
    };
    only.append(onlyBox, t("shown"));
    const importBtn = button({
      label: "⋯",
      title: t("Import: its type, title, options, the proxy, a WFS, pasted text"),
      testid: "gis-import-btn",
      onClick: () => {
        this.importBox.hidden = !this.importBox.hidden;
        if (!this.importBox.hidden) this.renderImport();
      },
    });
    this.paneLayers.append(
      h("div", { class: "gis-add" }, this.url, importBtn, add, this.recent),
      this.importBox,
      h("div", { class: "gis-add2" }, fileBtn, examples, this.file, this.filter, only),
      this.tree,
    );
    // (the catalogue: its filter, its themes, its entries)
    this.catFilter.placeholder = t("Find in the catalogue…");
    this.catFilter.onkeydown = (e) => e.stopPropagation();
    this.catFilter.oninput = () => this.renderCatalogue();
    const themes = h("div", { class: "gis-chips", "data-testid": "gis-cat-themes" });
    for (const k of ["", ...CATALOGUE_THEMES]) {
      const c = h("button", { type: "button", class: "gis-chipbtn", "data-theme": k }, k ? THEME_LABEL(k) : t("All")) as HTMLButtonElement;
      c.onclick = () => {
        this.catTheme = k;
        for (const x of themes.children) x.classList.toggle("on", (x as HTMLElement).dataset.theme === k);
        this.renderCatalogue();
      };
      if (!k) c.classList.add("on");
      themes.append(c);
    }
    this.paneCat.append(
      el("p", "gis-note", t("Public layers on the web, each read from its own server and shown over a place where it says something.")),
      this.catFilter,
      themes,
      this.catList,
    );
    // (the objects: a vector layer's table)
    this.objFilter.placeholder = t("Filter the rows…");
    this.objFilter.onkeydown = (e) => e.stopPropagation();
    this.objFilter.oninput = () => this.renderObjects();
    this.objLayer.onchange = () => {
      this.objSort = { key: "", dir: 1 };
      this.renderObjects();
    };
    this.paneObj.append(h("div", { class: "gis-add" }, this.objLayer, this.objFilter), this.objTable);
    // (E1, the order: the whole GIS's opacity, then the layers drawn, top first)
    this.globalOp.oninput = () => {
      this.globalOpLabel.textContent = `${this.globalOp.value} %`;
      this.g.setGlobalOpacity(Number(this.globalOp.value) / 100);
    };
    this.paneOrder.append(
      h("div", { class: "gis-add gis-order-head" }, el("span", "gis-name", t("Whole GIS")), this.globalOp, this.globalOpLabel),
      el("p", "gis-note", t("Top first: a layer is drawn over those under it. Drag ⠿, or Alt+↑/↓ on a row.")),
      this.orderBox,
    );
    this.body.append(this.paneLayers, this.paneOrder, this.paneCat, this.paneObj);
    // (the grips: the left, right and bottom edges, the two bottom corners)
    const grips = (["l", "r", "b", "bl", "br"] as const).map((k) => {
      const gr = h("div", { class: `gis-grip gis-grip-${k}`, "data-testid": `gis-grip-${k}` });
      this.dragOn(gr, (dx, dy, g0) => this.resizeBy(k, dx, dy, g0));
      return gr;
    });
    this.dragOn(
      head,
      (dx, dy, g0) => this.moveBy(dx, dy, g0),
      (e) => !(e.target as HTMLElement).closest("button,select,input"),
    );
    head.addEventListener("dblclick", (e) => {
      if (!(e.target as HTMLElement).closest("button")) this.dock();
    });
    this.dragOn(this.split, (_dx, dy, g0) => {
      this.geo.card = g0.card - dy;
      this.applyGeo();
    });
    this.root.append(head, nav, this.navBar(), this.status, this.body, this.split, this.card, this.foot, ...grips);
    this.root.hidden = true;
    this.geo = loadGeo();
    // (the game's keys skip what one types here; the wheel scrolls the panel, not the camera)
    this.root.addEventListener("keydown", (e) => e.stopPropagation());
    this.root.addEventListener("wheel", (e) => e.stopPropagation(), { passive: true });
    this.root.addEventListener("pointerdown", (e) => e.stopPropagation());
    // (E4) files dropped on the panel, several at once
    this.root.addEventListener("dragover", (e) => {
      if (![...(e.dataTransfer?.types ?? [])].includes("Files")) return;
      e.preventDefault();
      this.root.classList.add("gis-drop");
    });
    this.root.addEventListener("dragleave", (e) => {
      if (e.target === this.root) this.root.classList.remove("gis-drop");
    });
    this.root.addEventListener("drop", (e) => {
      this.root.classList.remove("gis-drop");
      const files = e.dataTransfer?.files;
      if (!files?.length) return;
      e.preventDefault();
      void this.addFiles(files);
    });
    addEventListener("resize", () => {
      if (!this.root.hidden) this.applyGeo();
    });
    g.on((e) => {
      // (a picture come in: nothing in the panel changed)
      if (this.root.hidden || e === "image") return;
      if (e === "animation-ready") return this.renderCard();
      this.renderNav();
      if (e === "view") return;
      if (e === "selected") this.renderCard();
      this.renderPane();
    });
    host.buildings?.listen(() => {
      if (!this.root.hidden) this.renderCard();
    });
    // (PLAN-DRONE-AAA D2: a playback started, paused, ended — the layer's ▶ and the card's controls)
    host.tracks?.listen(() => {
      if (this.root.hidden) return;
      this.renderCard();
      this.renderPane();
    });
    host.joins?.listen(() => {
      if (this.root.hidden) return;
      this.render();
      this.renderCard();
    });
    wm.attach({
      id: "gis-panel",
      el: this.root,
      noDrag: true,
      noResize: true,
      lazyPosition: true,
      isOpen: () => !this.root.hidden,
    });
  }

  get isOpen() {
    return !this.root.hidden;
  }

  show() {
    if (!this.root.isConnected) document.body.append(this.root);
    this.root.hidden = false;
    wm.focus("gis-panel");
    this.g.open = true;
    this.unEscape?.();
    this.unEscape = onEscape(() => this.hide(), this.root);
    this.setTab(this.geo.tab);
    // (the bar as the project is now: a project read while the panel was closed — its views, the history — told no one)
    this.renderNav();
    this.renderCard();
  }

  // ---------------------------------------------------------------- the panel's place and size

  /** a drag on an element (the pointer captured): `on(dx, dy, the geometry at its start)` as it moves; kept once let go */
  private dragOn(
    target: HTMLElement,
    on: (dx: number, dy: number, g0: PanelGeometry) => void,
    when: (e: PointerEvent) => boolean = () => true,
  ) {
    target.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !when(e)) return;
      e.preventDefault();
      const g0 = { ...this.geo, ...this.rect() };
      const x0 = e.clientX,
        y0 = e.clientY;
      target.setPointerCapture(e.pointerId);
      this.root.classList.add("gis-dragging");
      const move = (m: PointerEvent) => on(m.clientX - x0, m.clientY - y0, g0);
      const up = () => {
        target.removeEventListener("pointermove", move);
        target.removeEventListener("pointerup", up);
        target.removeEventListener("pointercancel", up);
        this.root.classList.remove("gis-dragging");
        saveGeo(this.geo);
      };
      target.addEventListener("pointermove", move);
      target.addEventListener("pointerup", up);
      target.addEventListener("pointercancel", up);
    });
  }

  /** the panel's rectangle as drawn */
  private rect() {
    const b = this.root.getBoundingClientRect();
    return { x: b.left, y: b.top, w: b.width, h: b.height };
  }

  private moveBy(dx: number, dy: number, g0: PanelGeometry) {
    Object.assign(this.geo, { dock: false, x: g0.x + dx, y: g0.y + dy, w: g0.w, h: g0.folded ? this.geo.h : g0.h });
    this.applyGeo();
  }

  private resizeBy(k: "l" | "r" | "b" | "bl" | "br", dx: number, dy: number, g0: PanelGeometry) {
    const G = this.geo;
    if (k === "l" || k === "bl") {
      const w = clamp(g0.w - dx, MIN_W, g0.x + g0.w - 4);
      G.x = g0.x + g0.w - w;
      G.w = w;
    }
    if (k === "r" || k === "br") G.w = g0.w + dx;
    // (a docked panel keeps its height and its right edge, as long as only its width changes)
    if (k === "b" || k === "bl" || k === "br") {
      Object.assign(G, { dock: false, folded: false, x: k === "b" || k === "br" ? g0.x : G.x, y: g0.y, h: g0.h + dy });
      if (k === "b") G.w = g0.w;
    } else if (k === "r") Object.assign(G, { dock: false, x: g0.x, y: g0.y, h: g0.h });
    this.applyGeo();
  }

  /** the panel's geometry (and its rectangle as drawn), set from a patch first (dock, x, y, w, h, card, folded, tab) */
  geometry(patch?: Record<string, unknown>) {
    if (patch) {
      const G = this.geo;
      for (const k of ["x", "y", "w", "h", "card"] as const) if (Number.isFinite(patch[k])) G[k] = Number(patch[k]);
      if (typeof patch.dock === "boolean") G.dock = patch.dock;
      if (typeof patch.folded === "boolean") G.folded = patch.folded;
      if (isTab(patch.tab)) this.setTab(patch.tab);
      this.applyGeo();
      saveGeo(G);
    }
    return { ...this.geo, rect: this.root.hidden ? null : this.rect(), card: this.card.hidden ? null : this.geo.card };
  }

  /** the panel docked on the right again, the view's height */
  dock() {
    Object.assign(this.geo, { dock: true, folded: false });
    this.applyGeo();
    saveGeo(this.geo);
  }

  setFolded(on: boolean) {
    this.geo.folded = on;
    this.applyGeo();
    saveGeo(this.geo);
  }

  /** the geometry laid out, kept in the viewport (a panel never lost off screen: its head at least 80 px in) */
  applyGeo() {
    const G = this.geo,
      vw = innerWidth,
      vh = innerHeight;
    const top = (Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tb-h")) || 52) + 10;
    G.w = clamp(G.w, MIN_W, Math.max(MIN_W, vw - 20));
    const s = this.root.style;
    if (G.dock) {
      G.x = vw - G.w - 10;
      G.y = top;
      G.h = vh - top - 10;
    } else {
      G.h = clamp(G.h, MIN_H, Math.max(MIN_H, vh - 20));
      G.x = clamp(G.x, 80 - G.w, vw - 80);
      // (its bottom edge kept in the view, its grips with it; folded, its head)
      G.y = clamp(G.y, 0, Math.max(0, vh - (G.folded ? 40 : G.h) - 10));
    }
    s.left = `${G.x}px`;
    s.top = `${G.y}px`;
    s.width = `${G.w}px`;
    s.height = G.folded ? "auto" : `${G.h}px`;
    s.right = s.bottom = "auto";
    this.root.classList.toggle("gis-folded", G.folded);
    this.root.classList.toggle("gis-docked", G.dock);
    this.foldBtn.querySelector("span")!.textContent = G.folded ? "▢" : "▁";
    this.foldBtn.title = G.folded ? t("Unfold") : t("Fold to its head");
    // (the card: at least 80 px, the lists keep 140)
    G.card = clamp(G.card, 80, Math.max(80, G.h - 240));
    this.card.style.height = `${G.card}px`;
    this.split.hidden = this.card.hidden || G.folded;
  }

  setTab(k: PanelGeometry["tab"]) {
    this.geo.tab = k;
    saveGeo(this.geo);
    for (const [x, b] of this.tabs) {
      b.classList.toggle("on", x === k);
      b.setAttribute("aria-selected", String(x === k));
    }
    this.paneLayers.hidden = k !== "layers";
    this.paneOrder.hidden = k !== "order";
    this.paneCat.hidden = k !== "catalogue";
    this.paneObj.hidden = k !== "objects";
    if (this.geo.folded) this.setFolded(false);
    this.applyGeo();
    this.renderPane();
  }

  /** the tab shown drawn again (the others when they are shown) */
  private renderPane() {
    if (this.root.hidden) return;
    if (this.geo.tab === "layers") this.render();
    else if (this.geo.tab === "order") this.renderOrder();
    else if (this.geo.tab === "catalogue") this.renderCatalogue();
    else this.renderObjects();
  }

  hide() {
    this.root.hidden = true;
    this.unEscape?.();
    this.unEscape = null;
  }

  toggle() {
    if (this.isOpen) this.hide();
    else this.show();
  }

  // ---------------------------------------------------------------- (E3) going places, the views, the measure, the pointer

  private gotoBox = h("input", {
    class: "gis-filter gis-goto",
    type: "search",
    spellcheck: "false",
    "data-testid": "gis-goto",
  }) as HTMLInputElement;
  private backBtn!: HTMLButtonElement;
  private fwdBtn!: HTMLButtonElement;
  private selBtn!: HTMLButtonElement;
  private distBtn!: HTMLButtonElement;
  private areaBtn!: HTMLButtonElement;
  /** (E5) the sketch tools: a point, a line, an area to draw; moving vertices; the draft's state and its tools */
  private drawBtns: Partial<Record<"point" | "line" | "area", HTMLButtonElement>> = {};
  private vertexBtn!: HTMLButtonElement;
  private sketchUndoBtn!: HTMLButtonElement;
  private drawText = h("span", { class: "gis-measure", "data-testid": "gis-draw-state" });
  private drawTools = h("span", { class: "gis-measure-tools" });
  private sketchSeen = false;
  /** (E5) the layers whose export choice is open */
  private exportForms = new Set<string>();
  /** (E5) the last file exported (its name, size), for the automation */
  lastExport: { name: string; bytes: number } | null = null;
  private viewSel = h("select", { class: "gis-obj-layer", "data-testid": "gis-views", title: "" }) as HTMLSelectElement;
  private viewName = h("input", { class: "gis-filter gis-view-name", type: "text", "data-testid": "gis-view-name" }) as HTMLInputElement;
  private foot = h("div", { class: "gis-foot", "data-testid": "gis-foot" });
  private pointerText = h("span", { class: "gis-pointer", "data-testid": "gis-pointer" });
  private pointerAt: { lat: number; lon: number } | null = null;
  private measureText = h("span", { class: "gis-measure", "data-testid": "gis-measure" });
  private measureTools = h("span", { class: "gis-measure-tools" });

  /** the bar under the tabs: a place or coordinates to go to, back and forward, framings, the measure, the named views */
  private navBar(): HTMLElement {
    this.gotoBox.placeholder = t("A place, or 45.92 6.87 · 45°55′N 6°52′E");
    this.gotoBox.onkeydown = (e) => {
      if (e.key === "Enter") void this.gotoTyped(this.gotoBox.value);
    };
    this.backBtn = button({ label: "←", title: t("The view before"), testid: "gis-back", onClick: () => this.sayWhy(this.g.stepView(-1)) });
    this.fwdBtn = button({ label: "→", title: t("The view after"), testid: "gis-forward", onClick: () => this.sayWhy(this.g.stepView(1)) });
    const all = button({
      label: "⛶",
      title: t("Frame everything shown"),
      testid: "gis-frame-all",
      onClick: () => this.sayWhy(this.g.frameAll()),
    });
    this.selBtn = button({
      label: "◱",
      title: t("Frame the selection"),
      testid: "gis-frame-sel",
      onClick: () => this.sayWhy(this.g.frameSelection()),
    });
    const measure = (m: "distance" | "area") => () => {
      this.g.setMeasure(this.g.measure.mode === m ? null : m);
      this.say(this.g.measure.mode ? t("Click the ground: a point per click; ↶ takes the last one back") : "");
    };
    this.distBtn = button({
      label: "📏",
      title: t("Measure a distance on the ground"),
      testid: "gis-measure-dist",
      onClick: measure("distance"),
    });
    this.areaBtn = button({ label: "⬠", title: t("Measure an area on the ground"), testid: "gis-measure-area", onClick: measure("area") });
    // (E5) the sketches
    const draw = (k: "point" | "line" | "area") => () => {
      this.g.setDraw(this.g.draw.mode === k ? null : k);
      this.say(
        this.g.draw.mode === "point"
          ? t("Click the ground: a point per click")
          : this.g.draw.mode
            ? t("Click the ground: a vertex per click; ✓ ends it, ↶ takes the last one back")
            : "",
      );
    };
    this.drawBtns = {
      point: button({ label: "✎•", title: t("Draw points in « Mes croquis »"), testid: "gis-draw-point", onClick: draw("point") }),
      line: button({ label: "✎〰", title: t("Draw a line in « Mes croquis »"), testid: "gis-draw-line", onClick: draw("line") }),
      area: button({ label: "✎▱", title: t("Draw an area in « Mes croquis »"), testid: "gis-draw-area", onClick: draw("area") }),
    };
    this.vertexBtn = button({
      label: "✥",
      title: t("Move a sketch's vertices: click one, then its new place"),
      testid: "gis-vertex",
      onClick: () => {
        this.g.setVertexMode(!this.g.vertexMode);
        this.say(this.g.vertexMode ? t("Select a sketch, click one of its vertices, then its new place") : "");
      },
    });
    this.sketchUndoBtn = button({
      label: "⟲",
      title: t("Undo the sketches' last change"),
      testid: "gis-sketch-undo",
      onClick: () => this.sayWhy(this.g.undoSketch() ? null : "nothing to undo"),
    });
    this.viewName.placeholder = t("View's name");
    this.viewName.onkeydown = (e) => {
      if (e.key === "Enter") saveView();
    };
    const saveView = () => {
      const why = this.g.saveView(this.viewName.value);
      this.sayWhy(why, t("View kept with the project"));
      if (!why) this.viewName.value = "";
    };
    this.viewSel.title = t("The named views");
    this.viewSel.onchange = () => {
      if (this.viewSel.value) this.sayWhy(this.g.gotoView(this.viewSel.value));
    };
    const drop = button({
      label: "🗑",
      title: t("Forget this view"),
      testid: "gis-view-drop",
      onClick: () => this.viewSel.value && this.g.dropView(this.viewSel.value),
    });
    this.foot.append(
      this.pointerText,
      button({ label: "⧉", title: t("Copy these coordinates"), testid: "gis-pointer-copy", onClick: () => this.copyPointer() }),
      this.measureText,
      this.measureTools,
      this.drawText,
      this.drawTools,
    );
    this.renderNav();
    return h(
      "div",
      { class: "gis-nav" },
      h("div", { class: "gis-row" }, this.gotoBox, this.backBtn, this.fwdBtn, all, this.selBtn),
      h(
        "div",
        { class: "gis-row" },
        this.distBtn,
        this.areaBtn,
        this.viewSel,
        this.viewName,
        button({ label: "＋", title: t("Keep this view under its name"), testid: "gis-view-save", onClick: saveView }),
        drop,
      ),
      h(
        "div",
        { class: "gis-row gis-draw" },
        this.drawBtns.point!,
        this.drawBtns.line!,
        this.drawBtns.area!,
        this.vertexBtn,
        this.sketchUndoBtn,
      ),
    );
  }

  private sayWhy(why: string | null, ok = "") {
    if (why) this.say(t(why), true);
    else this.say(ok);
  }

  /** a place typed: coordinates (decimal, DMS, or planetary 0..360°), else a feature of the project by name, else local IAU nomenclature (Moon/Mars) or Photon (Earth) */
  private async gotoTyped(q: string) {
    const s = q.trim();
    if (!s) return;
    const c = parseCoords(s) ?? (this.g.body !== "earth" ? parsePlanetaryCoords(s) : null);
    if (c)
      return this.sayWhy(this.g.gotoPlace(c.lat, c.lon), tf("Going to {0}", fmtLatLon(c.lat, c.lon, 5, [t("N"), t("S"), t("E"), t("W")])));
    const f = this.g.search(s, 1)[0];
    if (f?.geom) {
      this.g.select(f.id);
      return this.sayWhy(this.g.goto(f.id), f.name);
    }
    if (this.g.body !== "earth") {
      const p = searchPlanetaryPlaces(this.g.body, s, 1)[0];
      if (!p) return this.say(tf("« {0} »: no place found", s), true);
      const dist = Math.max(4000, Math.min(400_000, p.diamKm * 1800));
      return this.sayWhy(this.g.gotoPlace(p.lat, p.lon, dist), `${p.name} (${p.kind})`);
    }
    this.say(t("Looking for the place…"));
    // (an answer within 12 s, else said not found: a geocoder that hangs leaves no « Looking… » for good)
    const p = (await geocode(s, { lang, fallback: true, signal: AbortSignal.timeout(12_000) }).catch(() => []))[0];
    if (!p) return this.say(tf("« {0} »: no place found", s), true);
    this.sayWhy(this.g.gotoPlace(p.lat, p.lon, 4000), p.name);
  }

  /** the bar's state: back and forward, the selection's framing, the measure's buttons, the named views */
  private renderNav() {
    for (const [b, btn] of this.bodyBtns) {
      btn.classList.toggle("on", b === this.g.body);
      btn.setAttribute("aria-pressed", String(b === this.g.body));
    }
    const st = this.g.viewSteps();
    this.backBtn.disabled = st.back === 0;
    this.fwdBtn.disabled = st.forward === 0;
    this.selBtn.disabled = this.g.selection.length === 0;
    this.distBtn.classList.toggle("on", this.g.measure.mode === "distance");
    this.areaBtn.classList.toggle("on", this.g.measure.mode === "area");
    // (E5) the sketch tools; « Mes croquis » opened in the list the first time it is seen
    for (const [k, b] of Object.entries(this.drawBtns)) b.classList.toggle("on", this.g.draw.mode === k);
    if (this.g.sources.has("sketch") && !this.sketchSeen) {
      this.sketchSeen = true;
      this.openFolders.add("sketch");
    }
    this.vertexBtn.classList.toggle("on", this.g.vertexMode);
    this.drawTools.replaceChildren();
    const D = this.g.draw;
    if (D.mode && D.mode !== "point") {
      const min = D.mode === "line" ? 2 : 3;
      this.drawText.textContent = tf("{0} vertices ({1} at least)", D.pts.length, min);
      const end = button({ label: "✓", title: t("End the sketch"), testid: "gis-draw-end", onClick: () => this.g.drawFinish() });
      end.disabled = D.pts.length < min;
      this.drawTools.append(
        end,
        button({ label: "↶", title: t("The last vertex back"), testid: "gis-draw-undo", onClick: () => this.g.drawUndo() }),
        button({ label: "✕", title: t("Stop drawing"), testid: "gis-draw-stop", onClick: () => this.g.setDraw(null) }),
      );
    } else this.drawText.textContent = this.g.grab ? t("Click the vertex's new place") : "";
    const cur = this.viewSel.value;
    this.viewSel.replaceChildren(
      h("option", { value: "" }, this.g.views.length ? tf("{0} views", this.g.views.length) : t("No view kept")),
      ...this.g.views.map((v) => h("option", { value: v.name }, v.name)),
    );
    this.viewSel.value = this.g.views.some((v) => v.name === cur) ? cur : "";
    // (the measure)
    const m = this.g.measureResult();
    const U = unitsOf(this.host.units?.());
    this.measureTools.replaceChildren();
    if (!m.mode) this.measureText.textContent = "";
    else {
      this.measureText.textContent =
        m.mode === "area"
          ? m.area === null
            ? tf("{0} points: 3 at least", m.points)
            : `${fmtArea(m.area, U)} · ${t("perimeter")} ${fmtLen(m.length, U)}`
          : `${fmtLen(m.length, U)} · ${tf("{0} points", m.points)}`;
      this.measureTools.append(
        button({ label: "↶", title: t("The last point back"), testid: "gis-measure-undo", onClick: () => this.g.measureUndo() }),
        button({ label: "✕", title: t("End the measure"), testid: "gis-measure-end", onClick: () => this.g.setMeasure(null) }),
      );
    }
  }

  /** (E3) the ground under the pointer (null: none there) */
  pointer(at: { lat: number; lon: number } | null) {
    this.pointerAt = at;
    this.pointerText.textContent = at ? fmtLatLon(at.lat, at.lon, 5, [t("N"), t("S"), t("E"), t("W")]) : "—";
    this.pointerText.dataset.lat = at ? at.lat.toFixed(6) : "";
    this.pointerText.dataset.lon = at ? at.lon.toFixed(6) : "";
  }

  /** (E3) the foot as shown: the ground under the pointer [°] and its text, the text last copied */
  pointerState() {
    return {
      at: this.pointerAt ? { ...this.pointerAt } : null,
      text: this.pointerText.textContent ?? "",
      copied: this.foot.dataset.copied ?? null,
      measure: this.measureText.textContent ?? "",
    };
  }

  private copyPointer() {
    const p = this.pointerAt;
    if (!p) return;
    const text = `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`;
    this.foot.dataset.copied = text;
    void navigator.clipboard?.writeText(text).then(
      () => this.say(tf("Copied: {0}", text)),
      () => this.say(tf("Not copied (the browser refused): {0}", text), true),
    );
  }

  private say(text: string, bad = false) {
    this.status.textContent = text;
    this.status.classList.toggle("bad", bad);
  }

  // ---------------------------------------------------------------- (E4) the import: type, title, options, proxy, WFS, text, drops

  private recent = h("datalist", { id: "gis-recent-urls", "data-testid": "gis-recent" }) as HTMLDataListElement;
  private importBox = h("div", { class: "gis-import", "data-testid": "gis-import", hidden: true });
  private imp: {
    kind: string;
    title: string;
    proxy: boolean;
    wms: WmsOptions;
    xyz: { minZ?: number; maxZ?: number; subdomains?: string; size?: number; credit?: string };
    wfsTypes: { name: string; title: string }[];
    wfsType: string;
    text: string;
  } = { kind: "", title: "", proxy: false, wms: {}, xyz: {}, wfsTypes: [], wfsType: "", text: "" };
  /** (E4) the WMS and XYZ sources whose options form is open */
  private optForms = new Set<string>();

  private static RECENT = "gis.recent.v1";
  private recentUrls(): string[] {
    const v = store.getJSON<unknown>(GisPanel.RECENT, []);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 12) : [];
  }
  private keepRecent(u: string) {
    const list = [u, ...this.recentUrls().filter((x) => x !== u)].slice(0, 12);
    store.setJSON(GisPanel.RECENT, list);
    this.renderRecent();
  }
  private renderRecent() {
    this.recent.replaceChildren(...this.recentUrls().map((u) => h("option", { value: u })));
  }

  /** the import's form: type forced, title, proxy; the WMS's or the XYZ's options; a WFS's types; pasted text */
  private renderImport() {
    const I = this.imp;
    const field = (testid: string, value: string, on: (v: string) => void, o: { ph?: string; type?: string; title?: string } = {}) => {
      const e = h("input", {
        class: "gis-filter",
        type: o.type ?? "text",
        "data-testid": testid,
        spellcheck: "false",
        placeholder: o.ph ?? "",
        title: o.title ?? o.ph ?? "",
      }) as HTMLInputElement;
      e.value = value;
      e.oninput = () => on(e.value);
      e.onkeydown = (ev) => ev.stopPropagation();
      return e;
    };
    const pick = (testid: string, value: string, opts: [string, string][], on: (v: string) => void, title = "") => {
      const s = h("select", { class: "gis-obj-layer", "data-testid": testid, title }) as HTMLSelectElement;
      s.append(...opts.map(([v, l]) => h("option", { value: v }, l)));
      s.value = value;
      s.onchange = () => on(s.value);
      return s;
    };
    const kind = pick(
      "gis-imp-kind",
      I.kind,
      [
        ["", t("Type: found by itself")],
        ["wms", "WMS"],
        ["wmts", "WMTS"],
        ["xyz", t("XYZ tiles")],
        ["wfs", "WFS"],
        ["kml", "KML / KMZ"],
        ["geojson", "GeoJSON"],
        ["gpx", "GPX"],
        ["csv", "CSV"],
        ["model", t("3D model")],
      ],
      (v) => {
        I.kind = v;
        this.renderImport();
      },
      t("Its type, forced"),
    );
    const proxy = h("label", { class: "gis-check", title: t("Through the game's proxy at once (a server refusing the page)") });
    const pb = h("input", { type: "checkbox", "data-testid": "gis-imp-proxy" }) as HTMLInputElement;
    pb.checked = I.proxy;
    pb.onchange = () => (I.proxy = pb.checked);
    proxy.append(pb, t("proxy"));
    const rows: HTMLElement[] = [
      h(
        "div",
        { class: "gis-row" },
        kind,
        field("gis-imp-title", I.title, (v) => (I.title = v), { ph: t("Title (its own if empty)") }),
        proxy,
      ),
    ];
    const xyzish = I.kind === "xyz" || (!I.kind && /\{z\}/.test(this.url.value));
    if (I.kind === "wms") rows.push(this.wmsFields(I.wms, field, pick));
    if (xyzish) rows.push(this.xyzFields(I.xyz, field, pick));
    if (I.kind === "wfs") {
      const read = button({
        label: t("Read its types"),
        testid: "gis-imp-wfs-read",
        onClick: async () => {
          const u = this.url.value.trim();
          if (!u) return this.say(t("Its URL first"), true);
          this.say(t("Reading the service…"));
          try {
            const c = await this.g.wfsTypes(u, { proxy: I.proxy });
            I.wfsTypes = c.types.map((x) => ({ name: x.name, title: x.title }));
            I.wfsType = I.wfsTypes[0]?.name ?? "";
            this.say(tf("{0}: {1} feature types{2}", c.title, I.wfsTypes.length, c.json ? "" : t(" (no GeoJSON announced)")));
          } catch (e) {
            this.say(tf("Not read: {0}", (e as Error).message), true);
          }
          this.renderImport();
        },
      });
      rows.push(
        h(
          "div",
          { class: "gis-row" },
          read,
          pick(
            "gis-imp-wfs-type",
            I.wfsType,
            I.wfsTypes.map((x) => [x.name, x.title === x.name ? x.name : `${x.title} (${x.name})`] as [string, string]),
            (v) => (I.wfsType = v),
            t("Its feature type"),
          ),
        ),
      );
    }
    const go = button({ label: t("Import the URL"), kind: "primary", testid: "gis-imp-go", onClick: () => void this.addUrl() });
    rows.push(h("div", { class: "gis-row" }, go));
    // (pasted text)
    const ta = h("textarea", {
      class: "gis-imp-text",
      rows: "3",
      spellcheck: "false",
      "data-testid": "gis-imp-text",
      placeholder: t("Or paste here GeoJSON, KML, GPX, a CSV of places or WKT lines"),
    }) as HTMLTextAreaElement;
    ta.value = I.text;
    ta.oninput = () => (I.text = ta.value);
    ta.onkeydown = (e) => e.stopPropagation();
    const addText = button({ label: t("Add the text"), testid: "gis-imp-text-add", onClick: () => void this.addPasted() });
    rows.push(ta, h("div", { class: "gis-row" }, addText));
    this.importBox.replaceChildren(...rows);
  }

  private wmsFields(
    W: WmsOptions,
    field: (id: string, v: string, on: (v: string) => void, o?: { ph?: string; type?: string; title?: string }) => HTMLInputElement,
    pick: (id: string, v: string, opts: [string, string][], on: (v: string) => void, title?: string) => HTMLSelectElement,
    pre = "gis-imp",
  ) {
    return h(
      "div",
      { class: "gis-imp-opts", "data-testid": `${pre}-wms` },
      pick(
        `${pre}-wms-version`,
        W.version ?? "",
        [
          ["", t("Version: its own")],
          ["1.3.0", "1.3.0"],
          ["1.1.1", "1.1.1"],
        ],
        (v) => (W.version = (v || undefined) as WmsOptions["version"]),
        t("The WMS version asked"),
      ),
      field(`${pre}-wms-format`, W.format ?? "", (v) => (W.format = v || undefined), { ph: "image/png" }),
      field(`${pre}-wms-style`, W.style ?? "", (v) => (W.style = v), { ph: t("Style (its default)") }),
      pick(
        `${pre}-wms-crs`,
        W.crs ?? "",
        [
          ["", t("System: its own")],
          ["EPSG:3857", "EPSG:3857"],
          ["EPSG:4326", "EPSG:4326"],
          ["CRS:84", "CRS:84"],
        ],
        (v) => (W.crs = (v || undefined) as WmsOptions["crs"]),
        t("The system asked"),
      ),
      field(`${pre}-wms-time`, W.time ?? "", (v) => (W.time = v), { ph: "TIME (2026-12-01)" }),
    );
  }

  private xyzFields(
    X: { minZ?: number; maxZ?: number; subdomains?: string; size?: number; credit?: string },
    field: (id: string, v: string, on: (v: string) => void, o?: { ph?: string; type?: string; title?: string }) => HTMLInputElement,
    pick: (id: string, v: string, opts: [string, string][], on: (v: string) => void, title?: string) => HTMLSelectElement,
    pre = "gis-imp",
  ) {
    const num = (v: string) => (v.trim() === "" ? undefined : Number(v));
    return h(
      "div",
      { class: "gis-imp-opts", "data-testid": `${pre}-xyz` },
      field(`${pre}-xyz-min`, X.minZ?.toString() ?? "", (v) => (X.minZ = num(v)), { ph: t("first level"), type: "number" }),
      field(`${pre}-xyz-max`, X.maxZ?.toString() ?? "", (v) => (X.maxZ = num(v)), { ph: t("last level"), type: "number" }),
      field(`${pre}-xyz-sub`, X.subdomains ?? "", (v) => (X.subdomains = v), { ph: "{s}: a,b,c" }),
      pick(
        `${pre}-xyz-size`,
        String(X.size ?? 256),
        [
          ["256", "256 px"],
          ["512", "512 px"],
        ],
        (v) => (X.size = Number(v)),
        t("Its tiles' size"),
      ),
      field(`${pre}-xyz-credit`, X.credit ?? "", (v) => (X.credit = v), { ph: t("Credit") }),
    );
  }

  /** the import's choices as the service takes them (null: the import closed — none) */
  private importOptions(): ImportOptions | null {
    if (this.importBox.hidden) return null;
    const I = this.imp;
    const o: ImportOptions = {};
    if (I.kind) o.kind = I.kind as ImportOptions["kind"];
    if (I.title.trim()) o.title = I.title.trim();
    if (I.proxy) o.proxy = true;
    if (I.kind === "wms") o.wms = { ...I.wms };
    if (I.kind === "xyz" || (!I.kind && /\{z\}/.test(this.url.value))) o.xyz = xyzOf(I.xyz);
    if (I.kind === "wfs") o.wfsType = I.wfsType;
    return o;
  }

  private async addPasted() {
    const text = this.imp.text;
    if (!text.trim()) return;
    this.say(t("Reading the text…"));
    try {
      const k = this.imp.kind;
      const kind = k === "geojson" || k === "kml" || k === "gpx" || k === "csv" ? k : undefined;
      const id = await this.g.addText(text, { kind, title: this.imp.title });
      const s = this.g.sources.get(id);
      if (s?.state === "error") this.say(tf("Not added: {0}", s.error ?? "?"), true);
      else if (s) {
        this.say(tf("{0} added", s.title));
        this.openFolders.add(id);
        this.imp.text = "";
        this.renderImport();
      }
    } catch (e) {
      this.say(tf("Not added: {0}", (e as Error).message), true);
    }
  }

  /** (E4) a WMS's or an XYZ's options form, under its source's head */
  private optionsForm(s: GisSource): HTMLElement {
    const field = (testid: string, value: string, on: (v: string) => void, o: { ph?: string; type?: string; title?: string } = {}) => {
      const e = h("input", { class: "gis-filter", type: o.type ?? "text", "data-testid": testid, spellcheck: "false" }) as HTMLInputElement;
      e.placeholder = o.ph ?? "";
      e.value = value;
      e.oninput = () => on(e.value);
      e.onkeydown = (ev) => ev.stopPropagation();
      return e;
    };
    const pick = (testid: string, value: string, opts: [string, string][], on: (v: string) => void, title = "") => {
      const x = h("select", { class: "gis-obj-layer", "data-testid": testid, title }) as HTMLSelectElement;
      x.append(...opts.map(([v, l]) => h("option", { value: v }, l)));
      x.value = value;
      x.onchange = () => on(x.value);
      return x;
    };
    const box = h("div", { class: "gis-imp gis-src-opts", "data-testid": "gis-src-opts" });
    if (s.kind === "wms") {
      const l = [...this.g.layers.values()].find((x) => x.sourceId === s.id && x.image?.wms)?.image?.wms;
      const W: WmsOptions = { ...(s.opts?.wms ?? {}) };
      W.version ??= l?.version;
      W.format ??= l?.format;
      W.style ??= l?.style;
      W.crs ??= l?.crs;
      W.time ??= l?.dims.TIME ?? "";
      box.append(this.wmsFields(W, field, pick, "gis-opt"));
      box.append(
        button({
          label: t("Apply"),
          kind: "primary",
          testid: "gis-opt-apply",
          onClick: () => {
            this.g.setWmsOptions(s.id, W);
            this.say(t("Options applied: its tiles asked again"));
          },
        }),
      );
    } else {
      const X0 = s.opts?.xyz ?? {};
      const X = { ...X0, subdomains: X0.subdomains?.join(",") };
      box.append(this.xyzFields(X, field, pick, "gis-opt"));
      box.append(
        button({
          label: t("Apply"),
          kind: "primary",
          testid: "gis-opt-apply",
          onClick: () => {
            this.g.setXyzOptions(s.id, xyzOf(X));
            this.say(t("Options applied: its tiles asked again"));
          },
        }),
      );
    }
    return box;
  }

  private async addUrl() {
    const u = this.url.value.trim();
    if (!u) return;
    const o = this.importOptions() ?? {};
    if (o.kind === "wfs" && !o.wfsType) return this.say(t("A WFS: read its types and choose one first"), true);
    this.say(t("Reading the service…"));
    try {
      const id = await this.g.addUrl(u, o);
      const s = this.g.sources.get(id);
      if (s?.state === "error") this.say(tf("Not added: {0}", s.error ?? "?"), true);
      else {
        this.keepRecent(u);
        this.url.value = "";
        this.say(
          s
            ? tf(
                "{0} added ({1}, {2})",
                s.title,
                KIND_LABEL[s.kind] ?? s.kind,
                s.access === "proxy" ? t("through the game's proxy") : t("direct"),
              )
            : "",
        );
        if (s) this.openFolders.add(s.id);
      }
    } catch (e) {
      this.say(tf("Not added: {0}", (e as Error).message), true);
    }
  }

  /** Adds one of the game's examples (as a file: kept in the project, offline), then looks at it. Its source's id, or null. */
  async addExample(id: string): Promise<string | null> {
    const s = GIS_SAMPLES.find((x) => x.id === id);
    if (!s) return null;
    const b = s.body ?? "earth";
    this.g.setBody(b);
    this.say(tf("Reading {0}…", t(s.title)));
    try {
      const sid = await this.g.addExample(s, () => sampleBytes(s));
      if (!sid) return null;
      const src = this.g.sources.get(sid);
      if (src?.state === "error") {
        this.say(tf("Not added: {0}", src.error ?? "?"), true);
        return sid;
      }
      for (const layer of src?.layers ?? []) if (!this.g.shown(layer, b)) this.g.setVisible(layer, true);
      this.openFolders.add(sid);
      this.say(tf("{0} added", t(s.title)));
      const why = this.g.look(s.view.from, s.view.aim, b);
      if (why) this.say(why, true);
      return sid;
    } catch (e) {
      this.say(tf("Not added: {0}", (e as Error).message), true);
      return null;
    }
  }

  /** files chosen or dropped (several at once): each added, the import's title on a single one */
  async addFiles(list: Iterable<File> = this.file.files ?? []) {
    const files = [...list];
    const I = this.importOptions();
    for (const f of files) {
      this.say(tf("Reading {0}…", f.name));
      try {
        const k = I?.kind;
        const kind = k === "geojson" || k === "kml" || k === "gpx" || k === "csv" ? k : undefined;
        const id = await this.g.addFile(f.name, await f.arrayBuffer(), { kind, title: files.length === 1 ? I?.title : undefined });
        const s = this.g.sources.get(id);
        if (s?.state === "error") this.say(tf("Not added: {0}", s.error ?? "?"), true);
        else {
          this.say(tf("{0} added", f.name));
          this.openFolders.add(id);
        }
      } catch (e) {
        this.say(tf("Not added: {0}", (e as Error).message), true);
      }
    }
    this.file.value = "";
  }

  private goto(id: string) {
    const why = this.g.goto(id);
    if (why) this.say(why, true);
  }

  // ---------------------------------------------------------------- the catalogue

  /** An entry of the catalogue added (its layer alone, the camera over its place), as its « Add » does: why not, or null. */
  async addCatalogue(id: string): Promise<{ sourceId: string | null; why: string | null }> {
    const e = GIS_CATALOGUE.find((x) => x.id === id);
    this.adding.add(id);
    this.renderPane();
    this.say(tf("Reading {0}…", e?.title ?? id));
    try {
      const r = await addFromCatalogue(this.g, id);
      if (r.sourceId) this.openFolders.add(r.sourceId);
      const s = r.sourceId ? this.g.sources.get(r.sourceId) : null;
      if (r.why) this.say(r.why, true);
      else
        this.say(
          s
            ? tf(
                "{0} added ({1}, {2})",
                s.title,
                KIND_LABEL[s.kind] ?? s.kind,
                s.access === "proxy" ? t("through the game's proxy") : t("direct"),
              )
            : "",
        );
      return r;
    } finally {
      this.adding.delete(id);
      this.renderPane();
    }
  }

  // ---------------------------------------------------------------- the order (E1): every layer drawn, top first

  private renderOrder() {
    if (this.root.hidden || this.geo.tab !== "order") return;
    const G = Math.round(this.g.globalOpacity * 100);
    if (document.activeElement !== this.globalOp) this.globalOp.value = String(G);
    this.globalOpLabel.textContent = `${G} %`;
    // (a slider of the list being dragged: the rows kept — drawn again, it would be let go)
    const a = document.activeElement as HTMLInputElement | null;
    if (a && a.type === "range" && this.orderBox.contains(a)) return;
    const list = this.g.orderList().reverse();
    this.orderBox.replaceChildren();
    if (!list.length) this.orderBox.append(el("p", "gis-count", t("No layer shown yet: switch one on in Layers or the Catalogue.")));
    list.forEach((l, k) => this.orderBox.append(this.orderRow(l, k, list.length)));
    if (this.orderFocus) {
      const r = this.orderBox.querySelector<HTMLElement>(`[data-id="${CSS.escape(this.orderFocus)}"]`);
      this.orderFocus = null;
      r?.focus();
    }
  }

  /** a layer's kind as the order shows it: its service, its format, 3D */
  private kindOf(l: GisLayer): string {
    const s = this.g.sources.get(l.sourceId);
    if (s?.kind === "model") return "3D";
    if (!l.image && [...this.g.features.values()].some((f) => f.layerId.startsWith(`${l.sourceId}/`) && f.model)) return "3D";
    return (s?.kind ?? "").toUpperCase();
  }

  /** a row of the order (k: its place, top first, among n) */
  private orderRow(l: GisLayer, k: number, n: number) {
    const s = this.g.sources.get(l.sourceId);
    const row = h("div", { class: "gis-row gis-ord", tabindex: "0", "data-testid": `gis-ord-${l.id}` }) as HTMLDivElement;
    row.dataset.id = l.id;
    const shown = this.g.shown(l.id);
    row.classList.toggle("off", !shown);
    const grip = h("span", { class: "gis-ord-grip", title: t("Drag to another place"), "data-testid": "gis-ord-grip" }, "⠿");
    const eye = h("input", { type: "checkbox", title: t("Shown"), "data-testid": "gis-ord-eye" }) as HTMLInputElement;
    eye.checked = shown;
    eye.onchange = () => this.g.setVisible(l.id, eye.checked);
    const name = s && s.title !== l.title ? `${s.title} › ${l.title}` : l.title;
    const op = h("input", {
      type: "range",
      min: "0",
      max: "100",
      value: String(Math.round(l.opacity * 100)),
      title: tf("Opacity {0} %", Math.round(l.opacity * 100)),
      class: "gis-op",
      "data-testid": "gis-ord-op",
    }) as HTMLInputElement;
    op.oninput = () => {
      op.title = tf("Opacity {0} %", op.value);
      this.g.setOpacity(l.id, Number(op.value) / 100);
    };
    const kind = this.kindOf(l);
    if (kind === "3D") op.title = t("Opacity of its marks and outlines (its 3D objects keep their materials)");
    // (top first in the list, bottom first in the service: k's place is n − 1 − k)
    const to = (top: number) => this.g.reorder(l.id, n - 1 - top);
    row.onkeydown = (e) => {
      if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      e.preventDefault();
      e.stopPropagation();
      this.orderFocus = l.id;
      to(e.key === "ArrowUp" ? k - 1 : k + 1);
    };
    // (a drag by its grip: the row followed under the pointer, a line where it would go; placed once let go)
    grip.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      grip.setPointerCapture(e.pointerId);
      row.classList.add("dragging");
      let at = k;
      const rows = [...this.orderBox.querySelectorAll<HTMLElement>(".gis-ord")];
      const place = (y: number) => {
        at = rows.length - 1;
        for (let i = 0; i < rows.length; i++) {
          const b = rows[i]!.getBoundingClientRect();
          if (y < b.top + b.height / 2) {
            at = i > k ? i - 1 : i;
            break;
          }
        }
        for (let i = 0; i < rows.length; i++) {
          rows[i]!.classList.toggle("drop-above", i !== k && i === (at < k ? at : -1));
          rows[i]!.classList.toggle("drop-below", i !== k && i === (at > k ? at : -1));
        }
      };
      const move = (ev: PointerEvent) => place(ev.clientY);
      const up = (ev: PointerEvent) => {
        grip.removeEventListener("pointermove", move);
        grip.removeEventListener("pointerup", up);
        grip.removeEventListener("pointercancel", up);
        place(ev.clientY);
        for (const r of rows) r.classList.remove("drop-above", "drop-below", "dragging");
        if (at !== k) to(at);
      };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("pointerup", up);
      grip.addEventListener("pointercancel", up);
    });
    row.append(
      grip,
      eye,
      el("span", "gis-badge", kind),
      h("span", { class: "gis-name", title: name }, name),
      op,
      button({ label: "▲", title: t("Over the others"), testid: "gis-ord-up", onClick: () => to(k - 1) }),
      button({ label: "▼", title: t("Under the others"), testid: "gis-ord-down", onClick: () => to(k + 1) }),
      button({ label: "◎", title: t("Show it alone (the others hidden)"), testid: "gis-ord-solo", onClick: () => this.g.solo(l.id) }),
      button({
        label: "✕",
        title: t("Take it out of the view (its source stays)"),
        testid: "gis-ord-remove",
        onClick: () => this.g.unlist(l.id),
      }),
    );
    return row;
  }

  private renderCatalogue() {
    if (this.root.hidden || this.geo.tab !== "catalogue") return;
    const q = this.catFilter.value.trim().toLowerCase();
    this.catList.replaceChildren();
    const list = GIS_CATALOGUE.filter(
      (e) =>
        (e.body ?? "earth") === this.g.body &&
        (!this.catTheme || e.theme === this.catTheme) &&
        (!q || `${e.title} ${t(e.why)} ${e.url} ${e.layer ?? ""} ${THEME_LABEL(e.theme)}`.toLowerCase().includes(q)),
    );
    this.catList.append(el("p", "gis-count", tf("{0} sources", list.length)));
    for (const e of list) this.catList.append(this.catalogueRow(e));
  }

  private catalogueRow(e: CatalogueEntry) {
    const box = el("div", "gis-cat");
    box.dataset.testid = `gis-cat-${e.id}`;
    const sid = catalogueSource(this.g, e);
    const kind = /\{z\}/.test(e.url)
      ? "XYZ"
      : /wmts/i.test(e.url)
        ? "WMTS"
        : /service=wfs/i.test(e.url)
          ? "WFS"
          : /wms|mapserv|services\?/i.test(e.url)
            ? "WMS"
            : "GeoJSON";
    const busy = this.adding.has(e.id);
    const go = button({
      label: busy ? t("Reading…") : sid ? t("See it") : t("Add"),
      kind: sid ? "plain" : "primary",
      title: e.view ? t("Add it, show this layer alone and look at its place") : t("Add it (the 2D map shows it whole)"),
      testid: "gis-cat-add",
      onClick: () => void this.addCatalogue(e.id),
    });
    go.disabled = busy;
    const head = el("div", "gis-row");
    head.append(
      el("span", "gis-badge", kind),
      el("span", "gis-name", e.title),
      sid ? el("span", "gis-tag gis-tag-on", t("added")) : "",
      go,
    );
    let host = "";
    try {
      host = e.url.startsWith("kerr:") ? t("offline") : new URL(e.url).host;
    } catch {}
    box.append(
      head,
      el("p", "gis-desc", t(e.why)),
      el("p", "gis-src-line", `${THEME_LABEL(e.theme)} · ${host}${e.layer ? ` · ${e.layer}` : ""}`),
      el("p", "gis-src-line gis-attr", e.credit),
    );
    return box;
  }

  // ---------------------------------------------------------------- the objects: a vector layer's attribute table

  private renderObjects() {
    if (this.root.hidden || this.geo.tab !== "objects") return;
    // (the vector layers with features on the active body, by source)
    const vec = [...this.g.layers.values()].filter((l) => !l.image && (l.features ?? 0) > 0 && this.g.bodyOf(l.id) === this.g.body);
    const cur = this.objLayer.value;
    this.objLayer.replaceChildren();
    if (!vec.length) {
      this.objLayer.append(h("option", { value: "" }, t("No vector layer")));
      this.objTable.replaceChildren(
        el("p", "gis-empty", t("Add a KML, GeoJSON or WFS layer: its objects are listed here, sortable by their attributes.")),
      );
      return;
    }
    for (const l of vec) {
      const s = this.g.sources.get(l.sourceId);
      const o = h(
        "option",
        { value: l.id },
        `${s && s.title !== l.title ? `${s.title} › ` : ""}${l.title} (${l.features})`,
      ) as HTMLOptionElement;
      this.objLayer.append(o);
    }
    this.objLayer.value = vec.some((l) => l.id === cur) ? cur : vec[0]!.id;
    const feats = this.g.featuresOf(this.objLayer.value).filter((f) => this.g.keeps(f));
    // (the columns: the name, then the attributes most often given — at most 8)
    const freq = new Map<string, number>();
    for (const f of feats.slice(0, 2000)) for (const k of Object.keys(f.props)) freq.set(k, (freq.get(k) ?? 0) + 1);
    const cols = [...freq]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([k]) => k);
    const q = this.objFilter.value.trim().toLowerCase();
    let rows = q ? feats.filter((f) => `${f.name} ${Object.values(f.props).join(" ")}`.toLowerCase().includes(q)) : feats;
    const { key, dir } = this.objSort;
    if (key) {
      const val = (f: GisFeature) => (key === "\u0000name" ? f.name : (f.props[key] ?? ""));
      rows = [...rows].sort((a, b) => {
        const x = val(a),
          y = val(b);
        const nx = Number(x),
          ny = Number(y);
        const c =
          x !== "" && y !== "" && Number.isFinite(nx) && Number.isFinite(ny) ? nx - ny : x.localeCompare(y, undefined, { numeric: true });
        return c * dir;
      });
    }
    const tb = el("table", "gis-table");
    tb.dataset.testid = "gis-table";
    const hr = el("tr");
    // (the name's column only when some have one: a GeoJSON's features are often all unnamed)
    const named = feats.some((f) => f.name);
    for (const [k, label] of [...(named ? [["\u0000name", t("Name")] as const] : []), ...cols.map((c) => [c, c] as const)]) {
      const th = el("th", key === k ? "on" : "", `${label}${key === k ? (dir > 0 ? " ▴" : " ▾") : ""}`);
      th.title = t("Sort by this column");
      th.onclick = () => {
        this.objSort = { key: k, dir: this.objSort.key === k ? (-this.objSort.dir as 1 | -1) : 1 };
        this.renderObjects();
      };
      hr.append(th);
    }
    tb.append(h("thead", {}, hr));
    const body = el("tbody");
    for (const f of rows.slice(0, 500)) {
      const tr = el("tr", f.id === this.g.selected ? "on" : "");
      tr.dataset.testid = "gis-table-row";
      if (named) tr.append(el("td", "", f.name || t("(unnamed)")));
      for (const c of cols) tr.append(el("td", "", f.props[c] ?? ""));
      tr.onclick = () => {
        this.g.select(f.id);
        if (f.geom) this.goto(f.id);
      };
      body.append(tr);
    }
    tb.append(body);
    this.objTable.replaceChildren(
      el("p", "gis-count", rows.length > 500 ? tf("{0} rows (the first 500 shown)", rows.length) : tf("{0} rows", rows.length)),
      tb,
    );
  }

  // ---------------------------------------------------------------- the tree

  render() {
    if (this.root.hidden) return;
    const q = this.filter.value.trim();
    this.tree.replaceChildren();
    if (!this.g.sources.size) {
      this.tree.append(el("p", "gis-empty", t("No layer yet: paste a service's URL, or open a KML, KMZ or GeoJSON file.")));
      return;
    }
    this.rows = 0;
    if (q) {
      // (the layers whose title or name holds it, then the features)
      const ql = q.toLowerCase();
      const layers = [...this.g.layers.values()].filter((l) => `${l.title} ${l.name}`.toLowerCase().includes(ql)).slice(0, 60);
      const found = this.g.search(q, 200);
      if (layers.length) {
        this.tree.append(el("p", "gis-count", tf("{0} layers", layers.length >= 60 ? "60+" : layers.length)));
        for (const l of layers) this.tree.append(this.layerRow(l, 0, true)!);
      }
      this.tree.append(el("p", "gis-count", tf("{0} found", found.length >= 200 ? "200+" : found.length)));
      for (const f of found) this.tree.append(this.featureRow(f, 0));
      return;
    }
    for (const s of this.g.bodySources()) {
      if (this.onlyShown && !s.layers.some((id) => this.anyShown(id))) continue;
      this.tree.append(this.sourceRow(s));
    }
    if (this.rows > MAX_ROWS) this.tree.append(el("p", "gis-note", t("… more layers: filter them by name")));
  }

  /** the rows drawn in the tree (a capabilities of a thousand layers listed a few hundred at a time) */
  private rows = 0;

  /** whether a layer or one under it is shown */
  private anyShown(id: string): boolean {
    const l = this.g.layers.get(id);
    if (!l) return false;
    if (this.g.shown(id) && (l.image || l.features)) return true;
    return l.visible && l.children.some((c) => this.anyShown(c));
  }

  /** (PLAN-DRONE-AAA D2) the ▶/⏸ of the first timed track whose layer `mine` accepts — the drone flown again along it, the camera on
   *  it in the view chosen —; null: none there */
  private trackPlayButton(mine: (layerId: string) => boolean): HTMLElement | null {
    const T = this.host.tracks;
    const f0 = T ? this.g.trackFeatures().find((f) => mine(f.layerId)) : undefined;
    const r = f0 && T ? T.row(f0.id) : null;
    if (!T || !f0 || !r) return null;
    const on = T.active === f0.id && (r.state === "playing" || r.state === "preparing");
    const b = button({
      label: on ? "⏸" : "▶",
      title: on ? t("Pause the flight") : t("Play the flight: the camera on the drone"),
      testid: "gis-track-play-btn",
      onClick: () => {
        const out = on ? T.pause() : T.play(f0.id);
        if (typeof out === "string") this.host.toast(out);
      },
    });
    if (on) b.classList.add("on");
    b.setAttribute("aria-pressed", String(on));
    return b;
  }

  private sourceRow(s: GisSource) {
    const open = this.openFolders.has(s.id);
    const box = el("div", `gis-src gis-${s.state}`);
    box.dataset.testid = `gis-source-${s.id}`;
    const head = el("div", "gis-row gis-src-head");
    const fold = button({ label: open ? "▾" : "▸", title: open ? t("Fold") : t("Unfold"), onClick: () => this.fold(s.id) });
    fold.classList.add("gis-fold");
    const all = [...this.g.layers.values()].filter((l) => l.sourceId === s.id);
    const vis = h("input", {
      type: "checkbox",
      title: t("All its layers shown or hidden"),
      "data-testid": "gis-source-vis",
    }) as HTMLInputElement;
    const on = s.layers.filter((id) => this.anyShown(id)).length;
    vis.checked = on > 0;
    vis.indeterminate = on > 0 && all.some((l) => (l.image || l.features) && !this.g.shown(l.id));
    vis.onchange = () => this.g.showSource(s.id, vis.checked);
    const copy = button({
      label: "⧉",
      title: t("Copy its URL"),
      onClick: () =>
        void navigator.clipboard?.writeText(s.url).then(
          () => this.say(t("URL copied")),
          () => this.say(s.url),
        ),
    });
    // (E4) a WMS's or an XYZ's options
    const opt =
      s.kind === "wms" || s.kind === "xyz"
        ? button({
            label: "⚙",
            title: t("Its options (version, format, style, system, TIME; levels, {s}, tile size, credit)"),
            testid: "gis-src-opt",
            onClick: () => {
              if (this.optForms.has(s.id)) this.optForms.delete(s.id);
              else this.optForms.add(s.id);
              this.render();
            },
          })
        : "";
    head.append(
      fold,
      vis,
      el("span", "gis-badge", s.format ? s.format.toUpperCase() : (KIND_LABEL[s.kind] ?? s.kind)),
      el("span", "gis-name", s.title),
      all.length > 1 ? el("small", "gis-n", String(all.length)) : "",
      s.access === "proxy" ? el("span", "gis-tag", t("proxy")) : "",
      // (a drone's package, a KML with timed tracks: its first flight's ▶ on its own row, folded or not)
      this.trackPlayButton((id) => this.g.layers.get(id)?.sourceId === s.id) ?? "",
      opt,
      copy,
      button({ label: "⌖", title: t("Go to (frame it)"), testid: "gis-src-goto", onClick: () => this.goto(s.id) }),
      button({ icon: "close", title: t("Remove this source"), onClick: () => this.g.remove(s.id) }),
    );
    head.title = s.url.startsWith("file:") ? s.url.slice(5) : s.url;
    box.append(head);
    if (this.optForms.has(s.id) && s.state === "ready" && (s.kind === "wms" || s.kind === "xyz")) box.append(this.optionsForm(s));
    if (s.state === "loading") box.append(el("p", "gis-note", t("Reading…")));
    if (s.state === "error") box.append(el("p", "gis-note bad", s.error ?? "?"));
    if (open && s.attribution) box.append(el("p", "gis-note gis-attr", `© ${s.attribution}`));
    if (s.notes.length && open) {
      const n = el("details", "gis-notes");
      n.append(el("summary", "", tf("{0} not drawn or limited", s.notes.length)));
      for (const x of s.notes) n.append(el("p", "", x));
      box.append(n);
    }
    if (!open) return box;
    // (a source of many layers: filtered by their title or name, the matches listed flat)
    const lf = this.layerFilters.get(s.id) ?? "";
    if (all.length > 12) {
      const f = h("input", {
        class: "gis-filter gis-layer-filter",
        type: "search",
        placeholder: tf("Filter its {0} layers…", all.length),
        "data-testid": "gis-layer-filter",
      }) as HTMLInputElement;
      f.value = lf;
      f.onkeydown = (e) => e.stopPropagation();
      f.oninput = () => {
        this.layerFilters.set(s.id, f.value);
        const pos = f.selectionStart;
        this.render();
        const again = this.tree.querySelector<HTMLInputElement>(`[data-testid="gis-source-${CSS.escape(s.id)}"] .gis-layer-filter`);
        again?.focus();
        if (again && pos !== null) again.setSelectionRange(pos, pos);
      };
      box.append(f);
    }
    if (lf.trim()) {
      const ql = lf.trim().toLowerCase();
      const hits = all.filter((l) => `${l.title} ${l.name}`.toLowerCase().includes(ql));
      box.append(el("p", "gis-count", tf("{0} layers", hits.length)));
      for (const l of hits.slice(0, 120)) box.append(this.layerRow(l, 1, true)!);
      return box;
    }
    for (const id of s.layers) {
      if (this.rows > MAX_ROWS) break;
      const r = this.layerRow(this.g.layers.get(id)!, 1);
      if (r) box.append(r);
    }
    return box;
  }

  private fold(id: string) {
    if (this.openFolders.has(id)) this.openFolders.delete(id);
    else this.openFolders.add(id);
    this.render();
  }

  /** a layer's rows: its switch, name, count, information and « go to »; once shown, its tools (opacity, order, alone, drape
   *  target, join); open, its children and features. `flat`: a filter's match, its groups' path in its name. Null: hidden by
   *  « only the layers shown » */
  private layerRow(l: GisLayer, depth: number, flat = false): HTMLElement | null {
    if (!flat && this.onlyShown && !this.anyShown(l.id)) return null;
    this.rows++;
    const wrap = el("div", "gis-layer");
    const row = el("div", "gis-row");
    row.style.paddingLeft = `${depth * 12}px`;
    row.dataset.testid = `gis-layer-${l.name || l.id}`;
    const kids = !flat && (l.children.length > 0 || (l.features ?? 0) > 0);
    const open = this.openFolders.has(l.id);
    const shown = this.g.shown(l.id);
    const vis = h("input", { type: "checkbox", title: t("Shown") }) as HTMLInputElement;
    vis.checked = l.visible;
    // (switched on but under a hidden group: drawn as « not seen »)
    if (l.visible && !shown) row.classList.add("gis-unseen");
    vis.onchange = () => this.g.setVisible(l.id, vis.checked);
    const fold = button({ label: kids ? (open ? "▾" : "▸") : "·", onClick: () => kids && this.fold(l.id) });
    fold.classList.add("gis-fold");
    let name = l.title || l.name;
    if (flat)
      for (let p = l.parent ? this.g.layers.get(l.parent) : undefined; p; p = p.parent ? this.g.layers.get(p.parent) : undefined)
        name = `${p.title} › ${name}`;
    const nm = el("span", "gis-name", name);
    nm.title = l.name && l.name !== l.title ? `${l.title}\n${l.name}` : l.title;
    row.append(fold, vis, nm);
    if (l.features) row.append(el("small", "gis-n", String(l.features)));
    if (l.image && l.queryable) row.append(el("span", "gis-tag", "i"));
    const info = button({
      label: "ⓘ",
      title: t("About this layer"),
      testid: "gis-layer-info",
      onClick: () => {
        if (this.infoOpen.has(l.id)) this.infoOpen.delete(l.id);
        else this.infoOpen.add(l.id);
        this.render();
      },
    });
    if (this.infoOpen.has(l.id)) info.classList.add("on");
    row.append(info);
    if (l.box || l.features) row.append(button({ label: "⌖", title: t("Go to (frame it)"), onClick: () => this.goto(l.id) }));
    wrap.append(row);
    // (its tools, once it is switched on)
    const J = this.host.joins;
    if (l.visible && (l.image || l.features || l.parent === null)) {
      const tools = el("div", "gis-row gis-tools");
      tools.style.paddingLeft = `${depth * 12 + 40}px`;
      if (this.g.orderable(l)) {
        const op = h("input", {
          type: "range",
          min: "0",
          max: "100",
          value: String(Math.round(l.opacity * 100)),
          title: tf("Opacity {0} %", Math.round(l.opacity * 100)),
          class: "gis-op",
        }) as HTMLInputElement;
        op.oninput = () => {
          op.title = tf("Opacity {0} %", op.value);
          this.g.setOpacity(l.id, Number(op.value) / 100);
        };
        tools.append(
          op,
          button({ label: "▲", title: t("Over the others"), onClick: () => this.g.move(l.id, 1) }),
          button({ label: "▼", title: t("Under the others"), onClick: () => this.g.move(l.id, -1) }),
          button({
            label: "◎",
            title: t("Show it alone (the other image layers hidden)"),
            testid: "gis-solo",
            onClick: () => this.g.solo(l.id),
          }),
        );
      }
      // (G5, 4th lot) what the layer is draped on: the ground, the roofs, the decks
      const sel = h("select", { class: "gis-target", title: t("Draped on") }) as HTMLSelectElement;
      sel.dataset.testid = "gis-target";
      const cur = this.g.drapeTarget(l.id);
      for (const [v, label] of [
        ["ground", t("ground")],
        ["roofs", t("roofs")],
        ["decks", t("decks")],
      ] as const) {
        const o = h("option", { value: v }, label) as HTMLOptionElement;
        o.selected = v === cur;
        sel.append(o);
      }
      sel.onchange = () => this.g.setDrapeTarget(l.id, sel.value as DrapeTarget);
      tools.append(sel);
      {
        // (V1: drawn in flight or not — with « GIS data » on, a craft flying)
        const b = button({
          label: "✈",
          title:
            l.flight === false
              ? t("Not drawn in flight: draw it with a craft too")
              : t("Drawn in flight (« GIS data » on): hide it with a craft"),
          testid: "gis-flight-btn",
          onClick: () => this.g.setLayerFlight(l.id, l.flight === false),
        });
        b.classList.add(l.flight === false ? "off" : "on");
        b.setAttribute("aria-pressed", String(l.flight !== false));
        tools.append(b);
      }
      {
        // (its first track: in the layer itself or in a folder under it)
        const b = this.trackPlayButton((id) => {
          for (let p = this.g.layers.get(id); p; p = p.parent ? this.g.layers.get(p.parent) : undefined) if (p.id === l.id) return true;
          return false;
        });
        if (b) tools.append(b);
      }
      if (!l.image && l.features !== undefined && this.g.orderOf(l.id) === l.id) {
        const b = button({
          label: "🎨",
          title: t("Its look: colours, widths, labels, colour by an attribute, filter"),
          testid: "gis-style-btn",
          onClick: () => {
            if (this.styleForms.has(l.id)) this.styleForms.delete(l.id);
            else this.styleForms.add(l.id);
            this.render();
          },
        });
        if (l.style) b.classList.add("on");
        tools.append(b);
      }
      if (!l.image && l.features !== undefined && this.g.orderOf(l.id) === l.id) {
        const b = button({
          label: "⤓",
          title: t("Export it: GeoJSON or KML"),
          testid: "gis-export-btn",
          onClick: () => {
            if (this.exportForms.has(l.id)) this.exportForms.delete(l.id);
            else this.exportForms.add(l.id);
            this.render();
          },
        });
        tools.append(b);
      }
      if (!l.image && l.features)
        tools.append(
          button({
            label: "▦",
            title: t("Its attribute table"),
            testid: "gis-table-btn",
            onClick: () => {
              this.objLayer.value = l.id;
              this.objSort = { key: "", dir: 1 };
              this.setTab("objects");
            },
          }),
        );
      if (J && !l.image && l.features) {
        const b = button({
          label: "⌂",
          title: t("Join to the game's buildings (by cleabs, RNB id or place) and colour them"),
          testid: "gis-join-btn",
          onClick: () => {
            if (this.joinForms.has(l.id)) this.joinForms.delete(l.id);
            else this.joinForms.add(l.id);
            this.render();
          },
        });
        if (J.joins.has(l.id)) b.classList.add("on");
        tools.append(b);
      }
      wrap.append(tools);
    }
    if (this.infoOpen.has(l.id)) wrap.append(this.layerInfo(l, depth));
    if (J && this.joinForms.has(l.id)) wrap.append(this.joinForm(l, J, depth));
    if (this.styleForms.has(l.id) && !l.image) wrap.append(this.styleForm(l, depth));
    // (E5) its export: GeoJSON or KML, downloaded
    if (this.exportForms.has(l.id) && !l.image)
      wrap.append(
        h(
          "div",
          { class: "gis-row gis-export", "data-testid": "gis-export" },
          button({ label: "GeoJSON", testid: "gis-export-geojson", onClick: () => this.exportLayer(l.id, "geojson") }),
          button({ label: "KML", testid: "gis-export-kml", onClick: () => this.exportLayer(l.id, "kml") }),
        ),
      );
    if (l.legend && l.visible && (open || this.infoOpen.has(l.id))) {
      const img = h("img", { class: "gis-legend", alt: t("Legend"), src: l.legend, loading: "lazy", referrerpolicy: "no-referrer" });
      wrap.append(img);
    }
    if (open && kids) {
      for (const c of l.children) {
        if (this.rows > MAX_ROWS) break;
        const cl = this.g.layers.get(c);
        const r = cl && this.layerRow(cl, depth + 1);
        if (r) wrap.append(r);
      }
      // (a document's objects by kind — its photos, its 3D objects, its tracks —: those of a kind shown or hidden at once)
      const own = [...this.g.features.values()].filter((f) => f.layerId === l.id);
      for (const [label, of, testid] of [
        [t("All its photos"), (f: GisFeature) => !!f.photo, "photos"],
        [t("All its 3D objects"), (f: GisFeature) => !!f.model, "models"],
        [t("All its tracks"), (f: GisFeature) => !!f.track?.length, "tracks"],
      ] as const) {
        const fs = own.filter(of);
        if (fs.length < 2) continue;
        const on = fs.filter((f) => !this.g.hiddenFeatures.has(f.id)).length;
        const all = h("input", { type: "checkbox", title: t("Shown"), "data-testid": `gis-kind-vis-${testid}` }) as HTMLInputElement;
        all.checked = on === fs.length;
        all.indeterminate = on > 0 && on < fs.length;
        all.onchange = () =>
          this.g.setFeaturesVisible(
            fs.map((f) => f.id),
            all.checked,
          );
        const row = el("div", "gis-row gis-kind");
        row.style.paddingLeft = `${(depth + 1) * 12 + 18}px`;
        row.append(all, el("span", "gis-name", label), el("small", "gis-n", `${on}/${fs.length}`));
        wrap.append(row);
      }
      // the layer's own features (a folder's), at most 300 listed
      let n = 0;
      for (const f of this.g.features.values()) {
        if (f.layerId !== l.id) continue;
        if (++n > 300) {
          wrap.append(el("p", "gis-note", t("… more: find them by name above")));
          break;
        }
        wrap.append(this.featureRow(f, depth + 1));
      }
    }
    return wrap;
  }

  /** a layer's information: its service name, its abstract (as text), its extent, what it answers, its credit */
  private layerInfo(l: GisLayer, depth: number): HTMLElement {
    const box = el("div", "gis-layer-about");
    box.dataset.testid = "gis-layer-about";
    box.style.marginLeft = `${depth * 12 + 18}px`;
    const rows: [string, string][] = [];
    if (l.name) rows.push([t("Name"), l.name]);
    const I = l.image;
    const kind = I
      ? I.wms
        ? `WMS ${I.wms.version} · ${I.wms.crs} · ${I.wms.format}`
        : I.wmts
          ? `WMTS · ${I.wmts.matrixSet} · ${I.wmts.format}`
          : "XYZ"
      : l.features !== undefined
        ? t("vector")
        : t("group");
    rows.push([t("Kind"), kind]);
    if (l.features !== undefined) rows.push([t("Features"), String(l.features)]);
    if (l.box) rows.push([t("Extent"), `${l.box.w.toFixed(3)}°, ${l.box.s.toFixed(3)}° → ${l.box.e.toFixed(3)}°, ${l.box.n.toFixed(3)}°`]);
    if (l.image) rows.push([t("Answers a click"), l.queryable ? t("yes (GetFeatureInfo)") : t("no")]);
    if (l.children.length) rows.push([t("Holds"), tf("{0} layers", l.children.length)]);
    if (l.attribution) rows.push([t("Credit"), l.attribution]);
    const tb = el("table", "gis-props");
    for (const [k, v] of rows) tb.append(h("tr", {}, el("th", "", k), el("td", "", v)));
    // (a service's abstract as text: inert data)
    if (l.abstract) box.append(el("p", "gis-desc", l.abstract.slice(0, 1200)));
    box.append(tb);
    return box;
  }

  /** (G5, 3rd lot) a vector layer's join: how (auto, cleabs, RNB id, place), coloured by which attribute; its counts and legend */
  private joinForm(l: GisLayer, J: BuildingJoins, depth: number): HTMLElement {
    const box = el("div", "gis-join");
    box.dataset.testid = "gis-join";
    box.style.marginLeft = `${depth * 12 + 18}px`;
    const cur = J.joins.get(l.id);
    const by = h(
      "select",
      { title: t("Join by"), "data-testid": "gis-join-by" },
      ...(
        [
          ["auto", t("Auto (cleabs, else RNB, else place)")],
          ["cleabs", "cleabs"],
          ["rnb", t("RNB id")],
          ["space", t("By its place")],
        ] as [JoinBy, string][]
      ).map(([v, s]) => h("option", { value: v }, s)),
    ) as HTMLSelectElement;
    by.value = cur?.opts.by ?? "auto";
    const feats = this.g.featuresOf(l.id);
    const keys = new Set<string>();
    for (const f of feats.slice(0, 500)) for (const k of Object.keys(f.props)) keys.add(k);
    const field = h(
      "select",
      { title: t("Colour by"), "data-testid": "gis-join-field" },
      h("option", { value: "" }, t("The layer's colour")),
      ...[...keys].sort().map((k) => h("option", { value: k }, k)),
    ) as HTMLSelectElement;
    field.value = cur?.opts.field ?? "";
    const run = button({
      label: cur ? t("Join again") : t("Join the buildings"),
      kind: "primary",
      testid: "gis-join-run",
      onClick: async () => {
        this.say(t("Joining to the buildings…"));
        try {
          const r = await J.join(l.id, { by: by.value as JoinBy, field: field.value || null });
          this.say(tf("{0} buildings coloured of {1} features", r.counts.coloured, r.hits.length));
        } catch (e) {
          this.say(tf("Not joined: {0}", (e as Error).message), true);
        }
      },
    });
    box.append(h("div", { class: "gis-join-row" }, by, field, run));
    if (cur) {
      box.append(button({ label: t("Take off"), testid: "gis-join-clear", onClick: () => J.clear(l.id) }), this.joinSummary(cur));
    }
    return box;
  }

  /** (E2) a vector document's look: its colours, widths, point size, labels, colour by an attribute, filter — each change kept */
  private styleForm(l: GisLayer, depth: number): HTMLElement {
    const box = el("div", "gis-join gis-style");
    box.dataset.testid = "gis-style";
    box.style.marginLeft = `${depth * 12 + 18}px`;
    const s = this.g.styleOf(l.id) ?? {};
    const set = (p: Partial<LayerStyle> | null) => this.g.setStyle(l.id, p);
    const feats = this.g.featuresOf(l.id);
    const fields = fieldsOf(feats);
    const colour = (v: string | undefined, dflt: string, testid: string, title: string, on: (c: string) => void) => {
      const i = h("input", { type: "color", title, "data-testid": testid, value: toHex(v) ?? dflt }) as HTMLInputElement;
      i.onchange = () => on(i.value);
      return i;
    };
    const range = (v: number, min: number, max: number, step: number, testid: string, title: string, on: (x: number) => void) => {
      const i = h("input", {
        type: "range",
        min: String(min),
        max: String(max),
        step: String(step),
        value: String(v),
        title,
        class: "gis-op",
      });
      (i as HTMLInputElement).dataset.testid = testid;
      i.onchange = () => on(Number((i as HTMLInputElement).value));
      return i as HTMLInputElement;
    };
    const pick = (opts: [string, string][], v: string, testid: string, title: string, on: (x: string) => void) => {
      const sel = h(
        "select",
        { title, "data-testid": testid },
        ...opts.map(([k, label]) => h("option", { value: k }, label)),
      ) as HTMLSelectElement;
      sel.value = v;
      sel.onchange = () => on(sel.value);
      return sel;
    };
    const fieldOpts = (none: string): [string, string][] => [
      ["", none],
      ...fields.map((k): [string, string] => [k, k === "name" ? t("its name") : k]),
    ];
    const lbl = (text: string) => el("span", "gis-style-k", text);
    const filled = h("input", { type: "checkbox", "data-testid": "gis-style-filled", title: t("Areas filled") }) as HTMLInputElement;
    filled.checked = s.filled !== false;
    filled.onchange = () => set({ filled: filled.checked });
    box.append(
      h(
        "div",
        { class: "gis-join-row" },
        lbl(t("Lines")),
        colour(s.line, "#ffb000", "gis-style-line", t("Lines' colour"), (c) => set({ line: c })),
        range(s.lineWidth ?? 2, 0.5, 12, 0.5, "gis-style-width", t("Lines' width"), (x) => set({ lineWidth: x })),
      ),
      h(
        "div",
        { class: "gis-join-row" },
        lbl(t("Areas")),
        filled,
        colour(s.fill, "#ffb000", "gis-style-fill", t("Areas' colour"), (c) => set({ fill: c })),
        range(s.fillOpacity ?? 0.6, 0, 1, 0.05, "gis-style-fill-op", t("Areas' opacity"), (x) => set({ fillOpacity: x })),
      ),
      h(
        "div",
        { class: "gis-join-row" },
        lbl(t("Points")),
        colour(s.pointColour, "#ffc846", "gis-style-point", t("Points' colour"), (c) => set({ pointColour: c })),
        range(s.pointSize ?? 4.5, 1, 20, 0.5, "gis-style-size", t("Points' size"), (x) => set({ pointSize: x })),
      ),
      h(
        "div",
        { class: "gis-join-row" },
        lbl(t("Labels")),
        pick(fieldOpts(t("its name")), s.label ?? "", "gis-style-label", t("The attribute shown as label"), (k) =>
          set({ label: k || null } as never),
        ),
      ),
      h(
        "div",
        { class: "gis-join-row" },
        lbl(t("Colour by")),
        pick(fieldOpts(t("none")), s.by?.field ?? "", "gis-style-by", t("Colour by an attribute"), (k) =>
          set({ by: k ? { field: k, mode: s.by?.mode ?? "classes" } : null }),
        ),
        pick(
          [
            ["classes", t("classes")],
            ["ramp", t("ramp")],
          ],
          s.by?.mode ?? "classes",
          "gis-style-mode",
          t("Its values as classes, or numbers along a ramp"),
          (m) => s.by && set({ by: { field: s.by.field, mode: m as "classes" | "ramp" } }),
        ),
      ),
    );
    // (the filter: an attribute, a comparison, a value — applied at Enter or on leaving the field)
    const fval = h("input", {
      type: "text",
      class: "gis-filter",
      placeholder: t("value"),
      "data-testid": "gis-style-fval",
      value: s.filter?.value ?? "",
    }) as HTMLInputElement;
    const ffield = pick(fieldOpts(t("no filter")), s.filter?.field ?? "", "gis-style-ffield", t("Keep the features whose attribute…"), () =>
      apply(),
    );
    const fop = pick(
      FILTER_OPS.map((o): [string, string] => [o, o === "contains" ? t("contains") : o === "!contains" ? t("lacks") : o]),
      s.filter?.op ?? "=",
      "gis-style-fop",
      t("Comparison"),
      () => apply(),
    );
    const apply = () => set({ filter: ffield.value ? { field: ffield.value, op: fop.value as FilterOp, value: fval.value } : null });
    fval.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === "Enter") apply();
    };
    fval.onchange = () => apply();
    box.append(h("div", { class: "gis-join-row" }, lbl(t("Filter")), ffield, fop, fval));
    if (s.filter) {
      const kept = feats.filter((f) => this.g.keeps(f)).length;
      box.append(el("p", "gis-note", tf("{0} of {1} features kept", kept, feats.length)));
    }
    // (the legend of the colour by an attribute)
    const L = this.g.legend(l.id);
    if (L) {
      const leg = el("div", "gis-join-sum");
      leg.dataset.testid = "gis-style-legend";
      if (L.mode === "ramp" && L.max >= L.min) {
        const bar = el("div", "gis-legend-ramp");
        bar.style.background = `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((x) => rgbCss(rampAt(x))).join(",")})`;
        leg.append(el("small", "", `${L.field} ${fmtN(L.min)}`), bar, el("small", "", fmtN(L.max)));
      } else
        for (const c of L.classes.slice(0, 24)) {
          const chip = el("span", "gis-chip", `${c.value} (${c.count})`);
          chip.style.borderLeftColor = c.colour;
          leg.append(chip);
        }
      box.append(leg);
    }
    box.append(button({ label: t("Its own look again"), testid: "gis-style-reset", onClick: () => set(null) }));
    return box;
  }

  private joinSummary(J: LayerJoin): HTMLElement {
    const s = el("div", "gis-join-sum");
    s.dataset.testid = "gis-join-sum";
    const parts = JOIN_STATES.filter((k) => J.counts[k] > 0).map((k) => `${joinStateLabel(k)} ${J.counts[k]}`);
    s.append(el("p", "gis-note", parts.join(" · ") || t("No feature")));
    if (J.left) s.append(el("p", "gis-note", tf("{0} more features left out", J.left)));
    if (J.counts.ambiguous) s.append(el("p", "gis-note", t("Ambiguous features colour nothing: their building cannot be told apart.")));
    if (J.counts.stale)
      s.append(el("p", "gis-note", t("Stale: the source changed since these buildings were drawn — not coloured until made again.")));
    const L = J.legend;
    if (L.kind === "ramp") {
      const bar = el("div", "gis-legend-ramp");
      bar.style.background = `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map((x) => rgbCss(rampAt(x))).join(",")})`;
      s.append(el("small", "", `${L.field} ${fmtN(L.min!)}`), bar, el("small", "", fmtN(L.max!)));
    } else if (L.kind === "classes") {
      for (const c of L.classes ?? []) {
        const chip = el("span", "gis-chip", c.value);
        chip.style.borderLeftColor = rgbCss(c.colour);
        s.append(chip);
      }
    }
    return s;
  }

  private featureRow(f: GisFeature, depth: number) {
    const row = el("div", `gis-row gis-feat${f.id === this.g.selected ? " on" : ""}`);
    row.style.paddingLeft = `${depth * 12 + 18}px`;
    row.dataset.testid = "gis-feature";
    // (its own switch: a document's objects — a drone package's track, photos, scans — shown or hidden one by one)
    const vis = h("input", { type: "checkbox", title: t("Shown"), "data-testid": "gis-feature-vis" }) as HTMLInputElement;
    vis.checked = !this.g.hiddenFeatures.has(f.id);
    if (!vis.checked) row.classList.add("off");
    vis.onchange = () => this.g.setFeatureVisible(f.id, vis.checked);
    row.append(vis);
    const kind = f.photo
      ? "▣"
      : f.model
        ? "⬢"
        : f.track?.length
          ? "✈"
          : f.geom?.type === "Point"
            ? "•"
            : f.geom?.type === "LineString"
              ? "∿"
              : f.geom?.type === "Polygon"
                ? "▱"
                : f.geom
                  ? "◇"
                  : "∅";
    const name = el("button", "gis-name gis-pick", `${kind} ${f.name || t("(unnamed)")}`);
    name.type = "button";
    name.onclick = () => this.g.select(f.id);
    row.append(name);
    if (f.geom) row.append(button({ label: "⌖", title: t("Go to (frame it)"), onClick: () => (this.g.select(f.id), this.goto(f.id)) }));
    return row;
  }

  /** A place clicked in the view: the services' answers there (null: none shown); asked → given as they come. */
  showInfo(info: { lat: number; lon: number; rows: { layer: string; text: string }[]; asking: boolean } | null) {
    this.info = info;
    if (this.isOpen) this.renderCard();
  }

  /** (PH7) a lighthouse's card shown (null: closed) */
  showLighthouse(card: LighthouseCardView | null) {
    this.lighthouse = card;
    if (this.isOpen) this.renderCard();
  }
  get lighthouseShown(): string | null {
    return this.lighthouse?.id ?? null;
  }

  private renderLighthouse() {
    const L = this.lighthouse!;
    this.card.hidden = false;
    this.card.dataset.testid = "gis-lighthouse";
    this.card.dataset.id = L.id;
    this.card.append(
      h(
        "header",
        { class: "gis-card-head" },
        el("h3", "", L.title),
        this.host.lighthouseLook
          ? button({
              label: "⌖",
              title: t("Look at it from the sea"),
              testid: "gis-lighthouse-look",
              onClick: async () => {
                const why = await this.host.lighthouseLook?.(L.id);
                if (why) this.say(why, true);
              },
            })
          : "",
        button({ icon: "close", title: t("Close"), onClick: () => this.showLighthouse(null) }),
      ),
    );
    const tb = el("table", "gis-props");
    for (const [k, v] of L.rows) tb.append(h("tr", {}, el("th", "", k), el("td", "", v)));
    this.card.append(tb);
    if (L.sectors.length) {
      this.card.append(el("p", "gis-src-line", t("Sectors (bearings from seaward)")));
      const ul = el("ul", "gis-lh-list");
      ul.dataset.testid = "gis-lighthouse-sectors";
      for (const x of L.sectors) ul.append(el("li", "", x));
      this.card.append(ul);
    }
    if (L.heritage.length) {
      this.card.append(el("p", "gis-src-line", t("Tower modelled from")));
      const ul = el("ul", "gis-lh-list");
      for (const x of L.heritage) ul.append(el("li", "", x));
      this.card.append(ul);
    }
    const links = el("p", "gis-src-line");
    for (const k of L.links) {
      const a = el("a", "", k.label) as HTMLAnchorElement;
      a.href = k.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      links.append(a, " ");
    }
    this.card.append(el("p", "gis-src-line", L.sources), links, el("p", "gis-src-line", L.attribution));
  }

  private renderInfo() {
    const I = this.info!;
    this.card.hidden = false;
    this.card.dataset.testid = "gis-info";
    this.card.append(
      h(
        "header",
        { class: "gis-card-head" },
        el("h3", "", t("At this place")),
        button({ icon: "close", title: t("Close"), onClick: () => this.showInfo(null) }),
      ),
      el("p", "gis-at", fmtLatLon(I.lat, I.lon, 5, [t("N"), t("S"), t("E"), t("W")])),
    );
    if (I.asking) this.card.append(el("p", "gis-desc", t("Asking the services…")));
    else if (!I.rows.length) this.card.append(el("p", "gis-desc", t("Nothing here in the shown layers.")));
    // (the services' answers as text: inert data, never markup)
    for (const r of I.rows) this.card.append(el("p", "gis-src-line", r.layer), el("pre", "gis-info-text", r.text));
  }

  /** (G5) the game's building selected: its source's identity (cleabs, RNB), what the source says of it, its record */
  private renderBuilding(c: BuildingCard | null) {
    const B = this.host.buildings!;
    this.card.hidden = false;
    this.card.dataset.testid = "gis-building";
    const title = c?.props.nature ?? c?.record?.usage ?? t("Building");
    this.card.append(
      h(
        "header",
        { class: "gis-card-head" },
        el("h3", "", title),
        this.host.buildingBack
          ? button({
              label: "⌖",
              title: t("Back to this building"),
              testid: "gis-building-back",
              onClick: () => {
                const why = this.host.buildingBack?.();
                if (why) this.say(why, true);
              },
            })
          : "",
        button({ icon: "close", title: t("Deselect"), onClick: () => void B.select(null) }),
      ),
    );
    if (!c) {
      this.card.append(el("p", "gis-desc", t("Reading its source…")));
      return;
    }
    const state: Record<string, string> = {
      ok: "",
      moved: t("The source changed since this building was drawn: its attributes are the source's now."),
      ambiguous: t("Its key is shared by several buildings of the source (a collision): none chosen."),
      missing: t("The source has no building with this identity any more (or could not be read)."),
      unsourced: t("No source attributes kept for this building (its cell's source keeps none, or the cell is not prepared)."),
    };
    if (state[c.state]) this.card.append(el("p", "gis-desc", state[c.state]!));
    if (c.stale && c.state === "ok") this.card.append(el("p", "gis-desc", t("The drawn building is older than its source.")));
    const rows: [string, string][] = [];
    if (c.cleabs) rows.push(["cleabs", c.cleabs]);
    if (c.rnb.length) rows.push(["RNB", c.rnb.join(", ")]);
    for (const [k, v] of Object.entries(c.props)) if (k !== "cleabs" && k !== "identifiants_rnb") rows.push([k, v]);
    if (!c.cleabs && c.record) {
      rows.push([t("Height"), `${c.record.eave.toFixed(1)} m`], [t("Use"), c.record.usage], [t("Storeys"), String(c.record.storeys)]);
    }
    if (rows.length) {
      const tb = el("table", "gis-props");
      for (const [k, v] of rows.slice(0, 60)) tb.append(h("tr", {}, el("th", "", k), el("td", "", v)));
      this.card.append(tb);
    }
    this.card.append(
      el(
        "p",
        "gis-src-line",
        tf("Source: {0} — cell {1}, rank {2}, generation {3}", c.source, `${c.pick.x}/${c.pick.y}`, c.pick.rank, c.cellGeneration),
      ),
    );
  }

  private renderCard() {
    this.renderCardBody();
    this.split.hidden = this.card.hidden || this.geo.folded;
  }

  private renderCardBody() {
    const f = this.g.selected ? this.g.features.get(this.g.selected) : null;
    this.card.replaceChildren();
    this.card.hidden = !f;
    // (E3) several features selected: their list over the card — each shown by a click, taken off by ✕ —, framed or let go
    if (f && this.g.selection.length > 1) {
      const box = el("div", "gis-selection");
      box.dataset.testid = "gis-selection";
      box.append(
        h(
          "div",
          { class: "gis-row" },
          el("span", "gis-name", tf("{0} selected", this.g.selection.length)),
          button({ label: t("Frame"), testid: "gis-sel-frame", onClick: () => this.sayWhy(this.g.frameSelection()) }),
          button({ label: t("Let go"), testid: "gis-sel-clear", onClick: () => this.g.select(null) }),
        ),
      );
      for (const id of this.g.selection) {
        const x = this.g.features.get(id);
        if (!x) continue;
        const row = el("div", `gis-row gis-sel-row${id === f.id ? " on" : ""}`);
        row.dataset.testid = "gis-sel-row";
        row.dataset.id = id;
        const name = el("button", "gis-name gis-pick", x.name || t("(unnamed)"));
        name.type = "button";
        name.onclick = () => this.g.focus(id);
        row.append(name, button({ label: "✕", title: t("Take it off the selection"), onClick: () => this.g.toggleSelect(id) }));
        box.append(row);
      }
      this.card.append(box);
    }
    const B = this.host.buildings;
    if (!f && this.lighthouse) return this.renderLighthouse();
    if (!f && B?.pick) return this.renderBuilding(B.card);
    if (!f && this.info) return this.renderInfo();
    if (!f) return;
    this.card.dataset.testid = "gis-card";
    const at = this.g.anchorOf(f);
    const src = this.g.sources.get(this.g.layers.get(f.layerId)?.sourceId ?? "");
    this.card.append(
      h(
        "header",
        { class: "gis-card-head" },
        el("h3", "", f.name || t("(unnamed)")),
        button({ icon: "close", title: t("Deselect"), onClick: () => this.g.select(null) }),
      ),
      // (the description as text: a KML's HTML never rendered — inert data)
      f.description ? el("p", "gis-desc", f.description) : "",
      at ? el("p", "gis-at", fmtLatLon(at[0], at[1], 5, [t("N"), t("S"), t("E"), t("W")])) : "",
      el("p", "gis-alt", altitudeText(f)),
    );
    const props = Object.entries(f.props);
    const si = this.g.sketchIndex(f.id);
    if (si !== null) this.card.append(this.sketchForm(si));
    else if (props.length) {
      const tb = el("table", "gis-props");
      for (const [k, v] of props.slice(0, 60)) tb.append(h("tr", {}, el("th", "", k), el("td", "", v)));
      this.card.append(tb);
    }
    // (G5, 3rd lot: its join to the game's buildings — the building selected from here)
    const hit = this.host.joins?.hitOf(f.id);
    if (hit) {
      const line = el("p", "gis-desc", `${t("Building")} · ${joinStateLabel(hit.state)}${hit.cleabs ? ` · ${hit.cleabs}` : ""}`);
      line.dataset.testid = "gis-card-join";
      this.card.append(line);
      if (hit.state === "ok" && hit.pick && this.host.buildings) {
        const B = this.host.buildings;
        const p = hit.pick;
        this.card.append(button({ label: t("Select the building"), onClick: () => (this.g.select(null), void B.select(p)) }));
      }
    }
    this.renderAnimation(f);
    this.renderTrack(f);
    this.renderPhoto(f);
    if (src) this.card.append(el("p", "gis-src-line", tf("Source: {0}", src.title)));
    if (f.geom) this.card.append(button({ label: t("Go to"), kind: "primary", testid: "gis-card-goto", onClick: () => this.goto(f.id) }));
  }

  /** (E5) a sketch's attributes edited in its card (name first, a row per attribute, one more empty), kept, or the sketch deleted */
  private sketchForm(i: number): HTMLElement {
    const S = this.g.sketch[i]!;
    const rows: [string, string][] = Object.entries(S.props);
    if (!rows.some(([k]) => k === "name")) rows.unshift(["name", ""]);
    rows.push(["", ""]);
    const box = h("div", { class: "gis-imp gis-sketch-form", "data-testid": "gis-sketch-form" });
    const inputs: [HTMLInputElement, HTMLInputElement][] = [];
    for (const [k, v] of rows) {
      const key = h("input", { class: "gis-filter", "data-testid": "gis-sketch-key", placeholder: t("attribute") }) as HTMLInputElement;
      const val = h("input", { class: "gis-filter", "data-testid": "gis-sketch-val", placeholder: t("value") }) as HTMLInputElement;
      key.value = k;
      val.value = v;
      for (const e of [key, val]) e.onkeydown = (ev) => (ev.stopPropagation(), ev.key === "Enter" && keep());
      inputs.push([key, val]);
      box.append(h("div", { class: "gis-row" }, key, val));
    }
    const keep = () => {
      const P: Record<string, string> = {};
      for (const [k, v] of inputs) if (k.value.trim()) P[k.value.trim()] = v.value;
      this.g.setSketchProps(i, P);
      this.say(t("Attributes kept"));
    };
    box.append(
      h(
        "div",
        { class: "gis-row" },
        button({ label: t("Keep"), kind: "primary", testid: "gis-sketch-keep", onClick: keep }),
        button({
          label: t("Delete the sketch"),
          testid: "gis-sketch-delete",
          onClick: () => {
            this.g.deleteSketch(i);
            this.say(t("Sketch deleted (⟲ brings it back)"));
          },
        }),
        el(
          "span",
          "gis-n",
          `${S.kind === "point" ? t("point") : S.kind === "line" ? t("line") : t("area")} · ${tf("{0} vertices", S.pts.length)}`,
        ),
      ),
    );
    return box;
  }

  /** (E5) a layer's features downloaded as GeoJSON or KML */
  private exportLayer(layerId: string, format: "geojson" | "kml") {
    const x = this.g.exportLayer(layerId, format);
    if (!x) return;
    const url = URL.createObjectURL(new Blob([x.text], { type: x.type }));
    const a = h("a", { href: url, download: x.name }) as HTMLAnchorElement;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    this.lastExport = { name: x.name, bytes: new TextEncoder().encode(x.text).length };
    this.say(tf("{0} exported", x.name));
  }

  /** (PLAN-DRONE-AAA D3) a photo's card: « voir depuis la photo » — the camera at its pose, the photo over the view — and its frame's
   *  distance in the scene */
  private renderPhoto(f: GisFeature) {
    const P = this.host.photos;
    if (!P || !f.photo) return;
    const box = h("div", { class: "gis-anim gis-photo" });
    box.dataset.testid = "gis-card-photo";
    const m0 = P.frameOf(f.id);
    const dist = h("input", {
      type: "range",
      min: "2",
      max: "200",
      step: "1",
      value: String(Math.round(m0 ?? 20)),
      title: t("The photo's frame: its distance ahead"),
    }) as HTMLInputElement;
    dist.dataset.testid = "gis-photo-frame";
    const lab = el("span", "gis-n", "");
    const show = () => (lab.textContent = tf("Frame at {0} m", dist.value));
    show();
    dist.oninput = () => {
      const why = P.frame(f.id, Number(dist.value));
      if (why) this.host.toast(why);
      show();
    };
    box.append(
      button({
        label: t("View from the photo"),
        kind: "primary",
        testid: "gis-photo-view",
        onClick: () => {
          const why = P.view(f.id);
          if (why) this.host.toast(why);
        },
      }),
      h("label", { class: "gis-row" }, lab, dist),
    );
    this.card.append(box);
  }

  /** (PLAN-DRONE-AAA D2) a timed track's playback in its card: ▶/⏸, from the start, stop, its time dragged, speed, loop, the view,
   *  « heure du vol »; a line of its state — time, height over the ground, speed in the player's units — kept fresh while shown */
  private renderTrack(f: GisFeature) {
    const T = this.host.tracks;
    const r0 = T?.row(f.id);
    if (!T || !r0) return;
    const U = unitsOf(this.host.units?.());
    const box = h("div", { class: "gis-anim gis-track" });
    box.dataset.testid = "gis-card-track";
    const fail = (out: TrackPlayRow | string | null) => {
      if (typeof out === "string") this.host.toast(out);
    };
    const stateName = (r: TrackPlayRow) =>
      ({
        idle: t("stopped"),
        preparing: t("preparing the scene…"),
        playing: t("playing"),
        paused: t("paused"),
        ended: t("ended"),
        refused: t("refused"),
      })[r.state];
    const line = el("p", "gis-desc", "");
    line.dataset.testid = "gis-track-line";
    const info = el("p", "gis-n", "");
    info.dataset.testid = "gis-track-info";
    const time = h("input", {
      type: "range",
      min: "0",
      max: String(r0.duration),
      step: "0.1",
      class: "gis-track-time",
      title: t("The flight's time: drag"),
    }) as HTMLInputElement;
    time.dataset.testid = "gis-track-time";
    let dragging = false;
    time.oninput = () => {
      dragging = true;
      fail(T.seek(Number(time.value), f.id));
    };
    time.onchange = () => (dragging = false);
    const fresh = () => {
      const r = T.row(f.id);
      if (!r) return;
      line.textContent = `${t("Flight")} · ${clockOf(r.t)} / ${clockOf(r.duration)} · ${stateName(r)}${r.why ? ` — ${r.why}` : ""}`;
      const p = r.pose;
      info.textContent = p
        ? `${p.agl !== null ? `${t("over the ground")} ${U.fAlt(p.agl)} · ` : ""}${U.fSpd(p.gs)}${p.gap ? ` · ${t("gap in the record")}` : ""}${r.missing ? ` · ${r.missing}` : ""}`
        : "";
      if (!dragging) time.value = String(r.t);
    };
    fresh();
    // (kept fresh while the card shows it — its time, its height, its speed —, stopped once the card is made again)
    const tick = setInterval(() => (box.isConnected ? fresh() : clearInterval(tick)), 250);
    const r = r0;
    const on = r.state === "playing" || r.state === "preparing";
    const pick = (cls: string, title: string, opts: [string, string][], cur: string, set: (v: string) => void) => {
      const sel = h("select", { class: cls, title }) as HTMLSelectElement;
      for (const [v, label] of opts) {
        const o = h("option", { value: v }, label) as HTMLOptionElement;
        o.selected = v === cur;
        sel.append(o);
      }
      sel.dataset.testid = cls;
      sel.onchange = () => set(sel.value);
      return sel;
    };
    const toggle = (label: string, title: string, testid: string, value: boolean, key: "loop" | "flightTime") => {
      const b = button({ label, title, testid, onClick: () => fail(T.set({ [key]: !value }, f.id)) });
      b.classList.add(value ? "on" : "off");
      b.setAttribute("aria-pressed", String(value));
      return b;
    };
    box.append(
      line,
      button({
        label: on ? "⏸" : "▶",
        title: on ? t("Pause") : t("Play: the camera on the drone"),
        testid: "gis-track-card-play",
        onClick: () => fail(on && T.active === f.id ? T.pause() : T.play(f.id)),
      }),
      button({ label: "⏮", title: t("From the start"), testid: "gis-track-restart", onClick: () => fail(T.seek(0, f.id)) }),
      button({ label: "⏹", title: t("Stop: the camera stays where it is"), testid: "gis-track-stop", onClick: () => T.stop() }),
      time,
      pick(
        "gis-track-speed",
        t("Speed"),
        TRACK_SPEEDS.map((s) => [String(s), `×${s}`] as [string, string]),
        String(r.settings.speed),
        (v) => fail(T.set({ speed: Number(v) }, f.id)),
      ),
      pick(
        "gis-track-view",
        t("The camera's view"),
        TRACK_VIEWS.map((v) => [v, TRACK_VIEW_LABEL(v)] as [string, string]),
        r.settings.view,
        (v) => fail(T.set({ view: v }, f.id)),
      ),
      toggle("↻", t("Loop: from the start again at its end"), "gis-track-loop", r.settings.loop, "loop"),
      toggle(
        "☀",
        t("The flight's time: the scene's date and the Sun follow the flight"),
        "gis-track-flighttime",
        r.settings.flightTime,
        "flightTime",
      ),
      info,
    );
    this.card.append(box);
  }

  /** (G4-3D, animations) an animated object's controls in its card: play or pause, from the start, its clip, mode and trigger */
  private renderAnimation(f: GisFeature) {
    const A = this.host.animations;
    const r = A?.of(f.id);
    if (!A || !r) return;
    const set = (p: Record<string, unknown> & { restart?: boolean; reset?: boolean }) => {
      const out = A.set(f.id, p);
      if (typeof out === "string") this.host.toast(out);
      this.renderCard();
    };
    const box = h("div", { class: "gis-anim" });
    box.dataset.testid = "gis-card-anim";
    const S = r.settings;
    const pick = (cls: string, title: string, opts: [string, string][], cur: string, on: (v: string) => void) => {
      const sel = h("select", { class: cls, title }) as HTMLSelectElement;
      for (const [v, label] of opts) {
        const o = h("option", { value: v }, label) as HTMLOptionElement;
        o.selected = v === cur;
        sel.append(o);
      }
      sel.onchange = () => on(sel.value);
      return sel;
    };
    box.append(
      el(
        "p",
        "gis-desc",
        `${t("Animation")} · ${r.clips.length === 1 ? r.clips[0]!.name : tf("{0} clips", r.clips.length)} · ${S.playing ? t("playing") : t("paused")}`,
      ),
      button({
        label: S.playing ? "⏸" : "▶",
        title: S.playing ? t("Pause") : t("Play"),
        testid: "gis-anim-play",
        onClick: () => set({ playing: !S.playing }),
      }),
      button({ label: "⏮", title: t("From the start"), testid: "gis-anim-restart", onClick: () => set({ restart: true }) }),
      pick(
        "gis-anim-clip",
        t("Clip"),
        [["all", t("all clips")], ...r.clips.map((c, i) => [String(i), `${c.name} (${c.duration.toFixed(1)} s)`] as [string, string])],
        S.clip === null ? "all" : String(S.clip),
        (v) => set({ clip: v === "all" ? null : Number(v) }),
      ),
      pick(
        "gis-anim-mode",
        t("Mode"),
        [
          ["loop", t("loop")],
          ["once", t("once")],
          ["pingpong", t("back and forth")],
        ],
        S.mode,
        (v) => set({ mode: v }),
      ),
      pick(
        "gis-anim-trigger",
        t("Starts"),
        [
          ["always", t("always")],
          ["near", tf("within {0} m", Math.round(S.near))],
          ["select", t("when selected")],
          ["manual", t("on demand")],
        ],
        S.trigger,
        (v) => set({ trigger: v }),
      ),
    );
    if (r.from === "player") box.append(button({ label: t("Its own settings"), onClick: () => set({ reset: true }) }));
    this.card.append(box);
  }
}

const fmtN = (n: number) => (Math.abs(n) >= 1000 || Number.isInteger(n) ? String(Math.round(n)) : n.toPrecision(3));

function altitudeText(f: GisFeature): string {
  switch (f.alt) {
    case "clampToGround":
      return t("On the ground");
    case "relativeToGround":
      return t("Over the ground (the file's heights)");
    case "absolute":
      return t("Absolute heights (over the sea: EGM2008 used, EGM96's difference not corrected)");
    case "ellipsoid":
      return t("Heights over the WGS84 ellipsoid (GeoJSON)");
  }
}

/** the panel's place kept in this browser (a convenience: its default when the storage is refused or empty) */
function loadGeo(): PanelGeometry {
  const j = store.getJSON<Partial<PanelGeometry> | null>(GEO_KEY, null);
  if (j && typeof j === "object") {
    const G = { ...GEO0 };
    for (const k of ["x", "y", "w", "h", "card"] as const) if (Number.isFinite(j[k])) G[k] = j[k]!;
    G.dock = j.dock !== false;
    G.folded = j.folded === true;
    if (isTab(j.tab)) G.tab = j.tab;
    return G;
  }
  return { ...GEO0 };
}

function saveGeo(G: PanelGeometry) {
  store.setJSON(GEO_KEY, G);
}
