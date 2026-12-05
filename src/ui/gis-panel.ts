// The GIS viewer's explorer (docs/PLAN-GIS-VIEWER-AAA.md §4, G1): a panel docked over the view in the free camera without
// a craft — add a service by its URL (WMS, WMTS, XYZ, KML) or a KML file; the tree source → layer/folder → feature, each
// shown or hidden, its opacity and its place among the image layers; « Aller à » on any of them; a feature's card (its
// name, its description as text, its attributes, its place); the 2D map (the Atlas) framed on what is shown. Everything
// it does goes through the one service (gis/service.ts), as TARS's and `__bh.gis`'s do.

import "./gis-panel.css";
import { fmtLatLon } from "../game/geo";
import { t, tf } from "../i18n";
import { type BuildingJoins, type JoinBy, type JoinState, type LayerJoin, rampAt } from "../gis/building-join";
import type { BuildingCard, BuildingSelection } from "../gis/buildings";
import type { DrapeTarget, GisFeature, GisLayer, GisSource } from "../gis/model";
import { GIS_SAMPLES, sampleBytes } from "../gis/samples";
import type { GisService } from "../gis/service";
import type { AnimRow } from "../gis/models3d";
import { button, el, h } from "./kit";
import { onEscape } from "./keys";

export interface GisPanelHost {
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
}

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

export class GisPanel {
  readonly root = h("aside", { class: "gis", "data-testid": "gis-panel", "aria-label": "GIS" });
  private tree = el("div", "gis-tree");
  private card = el("section", "gis-card");
  private status = el("div", "gis-status");
  private filter = h("input", { class: "gis-filter", type: "search", "data-testid": "gis-filter" }) as HTMLInputElement;
  private url = h("input", { class: "gis-url", type: "url", "data-testid": "gis-url", spellcheck: "false" }) as HTMLInputElement;
  private file = h("input", {
    type: "file",
    accept:
      ".kml,.kmz,.geojson,.json,.glb,.gltf,.dae,model/gltf-binary,model/gltf+json,model/vnd.collada+xml,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz,application/geo+json",
    hidden: true,
    "data-testid": "gis-file",
  }) as HTMLInputElement;
  private openFolders = new Set<string>();
  /** (G5, 3rd lot) the vector layers whose join form is open */
  private joinForms = new Set<string>();
  private unEscape: (() => void) | null = null;
  /** a place clicked in the view and what the services said of it (GetFeatureInfo — G2), shown when no feature is selected */
  private info: { lat: number; lon: number; rows: { layer: string; text: string }[]; asking: boolean } | null = null;

  constructor(
    private g: GisService,
    private host: GisPanelHost,
  ) {
    this.url.placeholder = t("URL of a WMS, WMTS, XYZ tiles, KML, KMZ or GeoJSON…");
    this.filter.placeholder = t("Find a feature (name, attribute)…");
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
    this.root.append(
      h("header", { class: "gis-head" }, el("h2", "", t("GIS viewer")), map, close),
      h("div", { class: "gis-add" }, this.url, add),
      h("div", { class: "gis-add2" }, fileBtn, examples, this.file, this.filter),
      this.status,
      this.tree,
      this.card,
    );
    this.root.hidden = true;
    // (the game's keys skip what one types here; the wheel scrolls the panel, not the camera)
    this.root.addEventListener("keydown", (e) => e.stopPropagation());
    this.root.addEventListener("wheel", (e) => e.stopPropagation(), { passive: true });
    this.root.addEventListener("pointerdown", (e) => e.stopPropagation());
    g.on((e) => {
      // (a picture come in: nothing in the panel changed)
      if (this.root.hidden || e === "image") return;
      if (e === "selected") this.renderCard();
      this.render();
    });
    host.buildings?.listen(() => {
      if (!this.root.hidden) this.renderCard();
    });
    host.joins?.listen(() => {
      if (this.root.hidden) return;
      this.render();
      this.renderCard();
    });
  }

  get isOpen() {
    return !this.root.hidden;
  }

  show() {
    if (!this.root.isConnected) document.body.append(this.root);
    this.root.hidden = false;
    this.g.open = true;
    this.unEscape?.();
    this.unEscape = onEscape(() => this.hide());
    this.render();
    this.renderCard();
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

  private say(text: string, bad = false) {
    this.status.textContent = text;
    this.status.classList.toggle("bad", bad);
  }

  private async addUrl() {
    const u = this.url.value.trim();
    if (!u) return;
    this.say(t("Reading the service…"));
    try {
      const id = await this.g.addUrl(u);
      const s = this.g.sources.get(id);
      if (s?.state === "error") this.say(tf("Not added: {0}", s.error ?? "?"), true);
      else {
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
    this.say(tf("Reading {0}…", t(s.title)));
    try {
      const sid = await this.g.addFile(s.file, await sampleBytes(s));
      const src = this.g.sources.get(sid);
      if (src?.state === "error") {
        this.say(tf("Not added: {0}", src.error ?? "?"), true);
        return sid;
      }
      this.openFolders.add(sid);
      this.say(tf("{0} added", t(s.title)));
      const why = this.g.look(s.view.from, s.view.aim);
      if (why) this.say(why, true);
      return sid;
    } catch (e) {
      this.say(tf("Not added: {0}", (e as Error).message), true);
      return null;
    }
  }

  private async addFiles() {
    for (const f of this.file.files ?? []) {
      this.say(tf("Reading {0}…", f.name));
      try {
        const id = await this.g.addFile(f.name, await f.arrayBuffer());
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

  // ---------------------------------------------------------------- the tree

  render() {
    if (this.root.hidden) return;
    const q = this.filter.value.trim();
    this.tree.replaceChildren();
    if (!this.g.sources.size) {
      this.tree.append(el("p", "gis-empty", t("No layer yet: paste a service's URL, or open a KML, KMZ or GeoJSON file.")));
      return;
    }
    if (q) {
      const found = this.g.search(q, 200);
      this.tree.append(el("p", "gis-count", tf("{0} found", found.length >= 200 ? "200+" : found.length)));
      for (const f of found) this.tree.append(this.featureRow(f, 0));
      return;
    }
    for (const s of this.g.sources.values()) this.tree.append(this.sourceRow(s));
  }

  private sourceRow(s: GisSource) {
    const open = this.openFolders.has(s.id);
    const box = el("div", `gis-src gis-${s.state}`);
    box.dataset.testid = `gis-source-${s.id}`;
    const head = el("div", "gis-row gis-src-head");
    const fold = button({ label: open ? "▾" : "▸", title: open ? t("Fold") : t("Unfold"), onClick: () => this.fold(s.id) });
    fold.classList.add("gis-fold");
    head.append(
      fold,
      el("span", "gis-badge", KIND_LABEL[s.kind] ?? s.kind),
      el("span", "gis-name", s.title),
      s.access === "proxy" ? el("span", "gis-tag", t("proxy")) : "",
      button({ label: "⌖", title: t("Go to (frame it)"), testid: "gis-goto", onClick: () => this.goto(s.id) }),
      button({ icon: "close", title: t("Remove this source"), onClick: () => this.g.remove(s.id) }),
    );
    box.append(head);
    if (s.state === "loading") box.append(el("p", "gis-note", t("Reading…")));
    if (s.state === "error") box.append(el("p", "gis-note bad", s.error ?? "?"));
    if (s.notes.length && open) {
      const n = el("details", "gis-notes");
      n.append(el("summary", "", tf("{0} not drawn or limited", s.notes.length)));
      for (const x of s.notes) n.append(el("p", "", x));
      box.append(n);
    }
    if (open) for (const id of s.layers) box.append(this.layerRow(this.g.layers.get(id)!, 1));
    return box;
  }

  private fold(id: string) {
    if (this.openFolders.has(id)) this.openFolders.delete(id);
    else this.openFolders.add(id);
    this.render();
  }

  private layerRow(l: GisLayer, depth: number): HTMLElement {
    const wrap = el("div", "gis-layer");
    const row = el("div", "gis-row");
    row.style.paddingLeft = `${depth * 12}px`;
    row.dataset.testid = `gis-layer-${l.name || l.id}`;
    const kids = l.children.length > 0 || (l.features ?? 0) > 0;
    const open = this.openFolders.has(l.id);
    const vis = h("input", { type: "checkbox", title: t("Shown") }) as HTMLInputElement;
    vis.checked = l.visible;
    vis.onchange = () => this.g.setVisible(l.id, vis.checked);
    const fold = button({ label: kids ? (open ? "▾" : "▸") : "·", onClick: () => kids && this.fold(l.id) });
    fold.classList.add("gis-fold");
    row.append(fold, vis, el("span", "gis-name", l.title));
    if (l.features) row.append(el("small", "gis-n", String(l.features)));
    if (l.image) {
      const op = h("input", {
        type: "range",
        min: "0",
        max: "100",
        value: String(Math.round(l.opacity * 100)),
        title: t("Opacity"),
        class: "gis-op",
      }) as HTMLInputElement;
      op.oninput = () => this.g.setOpacity(l.id, Number(op.value) / 100);
      row.append(op);
      if (l.visible) {
        row.append(button({ label: "▲", title: t("Over the others"), onClick: () => this.g.move(l.id, 1) }));
        row.append(button({ label: "▼", title: t("Under the others"), onClick: () => this.g.move(l.id, -1) }));
      }
      if (l.queryable) row.append(el("span", "gis-tag", "i"));
    }
    if (l.image || l.features || l.parent === null) {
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
      row.append(sel);
    }
    if (l.box || l.features) row.append(button({ label: "⌖", title: t("Go to (frame it)"), onClick: () => this.goto(l.id) }));
    const J = this.host.joins;
    if (J && !l.image && l.features) {
      const joined = J.joins.has(l.id);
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
      if (joined) b.classList.add("on");
      row.append(b);
    }
    wrap.append(row);
    if (J && this.joinForms.has(l.id)) wrap.append(this.joinForm(l, J, depth));
    if (l.legend && l.visible && open) {
      const img = h("img", { class: "gis-legend", alt: t("Legend"), src: l.legend, loading: "lazy", referrerpolicy: "no-referrer" });
      wrap.append(img);
    }
    if (open) {
      for (const c of l.children) {
        const cl = this.g.layers.get(c);
        if (cl) wrap.append(this.layerRow(cl, depth + 1));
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
    const kind =
      f.geom?.type === "Point" ? "•" : f.geom?.type === "LineString" ? "∿" : f.geom?.type === "Polygon" ? "▱" : f.geom ? "◇" : "∅";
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
    const f = this.g.selected ? this.g.features.get(this.g.selected) : null;
    this.card.replaceChildren();
    this.card.hidden = !f;
    const B = this.host.buildings;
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
    if (props.length) {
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
    if (src) this.card.append(el("p", "gis-src-line", tf("Source: {0}", src.title)));
    if (f.geom) this.card.append(button({ label: t("Go to"), kind: "primary", testid: "gis-card-goto", onClick: () => this.goto(f.id) }));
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
