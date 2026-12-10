// The GIS viewer's actions for the automation handle (`__bh.gis`) and TARS (ai/game-tools.ts `gis`): the service's own
// operations (gis/service.ts), the explorer opened or closed — the same actions, states and checks as the panel's.

import type { GisBody } from "./body";
import type { BuildingJoins, JoinBy, LayerJoin } from "./building-join";
import { sourceKey } from "../system/building-cells";
import type { BuildingKeep } from "./building-keep";
import type { BuildingPick, BuildingSelection } from "./buildings";
import type { DrapeTarget, ImportOptions, WmsOptions, XyzOptions } from "./model";
import { tileRequest } from "./tiles";
import type { AnimRow } from "./models3d";
import type { TrackPlayback, TrackPlayRow } from "./track-playback";
import { addFromCatalogue, catalogueSource, GIS_CATALOGUE } from "./catalogue";
import { GIS_SAMPLES } from "./samples";
import type { GisService } from "./service";
import { trackGaps } from "./track";
import { fieldsOf, type LayerStyle } from "./style";

export interface GisPanelLike {
  readonly isOpen: boolean;
  show(): void;
  hide(): void;
  /** one of the game's examples added (gis/samples.ts) and looked at: its source's id, null when unknown */
  addExample?(id: string): Promise<string | null>;
  /** (6 Dec) an entry of the catalogue added as its « Add » does (gis/catalogue.ts) */
  addCatalogue?(id: string): Promise<{ sourceId: string | null; why: string | null }>;
  /** (6 Dec) the panel's place, size, card height, folded, tab — and set from a patch */
  geometry?(patch?: Record<string, unknown>): Record<string, unknown>;
  /** (E3) the foot as shown: the ground under the pointer, the text copied, the measure */
  pointerState?(): { at: { lat: number; lon: number } | null; text: string; copied: string | null; measure: string };
  /** (E5) the last file the panel exported */
  lastExport?: { name: string; bytes: number } | null;
}

export function gisApi(
  g: GisService,
  panel: GisPanelLike,
  o: {
    why(): string | null;
    /** (V1) why the explorer cannot open now (else `why`): with a craft, « GIS data » off */
    openWhy?(): string | null;
    /** (V1) « GIS data » in flight: read, set when given */
    flight?(on?: boolean): boolean;
    marks(): number;
    drape?: () => Record<string, unknown> | null;
    models?: () => Record<string, unknown> | null;
    /** (PLAN-DRONE-AAA D1) the lines at their height: shown this frame, segments and curtain vertices, frames drawn */
    lines?: () => Record<string, unknown> | null;
    /** (PLAN-DRONE-AAA D1) the geoid's height N [m] at a place, null before its map (a KML track's heights need it) */
    geoid?: (lat: number, lon: number) => number | null;
    /** (PLAN-DRONE-AAA D2) the tracks' playbacks — the one authority of ▶ (the layer's row, the card, TARS) */
    playback?: TrackPlayback;
    /** (PLAN-DRONE-AAA D3) the photos: their poses, « voir depuis », the overlay's opacity and curtain, their frames' distances */
    photos?: {
      list(): unknown[];
      view(id: string, o?: { opacity?: number; wipe?: number }): string | null;
      set(o: { opacity?: number; wipe?: number }): string | null;
      close(): void;
      frame(id: string, m: number): string | null;
      state(): { viewing: string | null; opacity: number; wipe: number; box: unknown; drawn: number };
    };
    camera?: () => { p0: number[]; right: number[]; up: number[]; fwd: number[] } | null;
    /** (a measuring lever) the models made in their worker (true) or on the page's thread */
    modelsWorker?: (on?: boolean) => boolean;
    /** (G4-3D, animations) the animated 3D objects' rows; one's animations set */
    animations?: (featureId?: string) => AnimRow[];
    animate?: (featureId: string, patch: Record<string, unknown> & { restart?: boolean; reset?: boolean }) => AnimRow | string;
    /** (G5) the game's building selected, the one at a place of the view, the tints kept and drawn */
    buildings?: BuildingSelection;
    /** (G5, 3rd lot) the layers joined to the buildings; the buildings coloured by the selection and the joins */
    joins?: BuildingJoins;
    /** (G5, 5th lot) the selection and the joins kept with the project; the way back to the building */
    keep?: BuildingKeep;
    paint?: () => { selected: number; joined: number; joins: number };
    buildingAt?: (fx: number, fy: number) => Promise<{ kind: string; leaf: number; building: BuildingPick | null } | null>;
    buildingTints?: () => { kept: number; drawn: number; stale: number; far: number };
    buildingGrid?: (
      nx: number,
      ny: number,
      box?: readonly [number, number, number, number],
    ) => Promise<({ fx: number; fy: number; x: number; y: number; rank: number; far: boolean } | null)[]>;
    kindGrid?: (nx: number, ny: number) => Promise<string[]>;
  },
) {
  const buildingRow = () => {
    const B = o.buildings;
    if (!B?.pick) return null;
    const c = B.card;
    return {
      pick: { ...B.pick },
      read: !!c,
      state: c?.state ?? null,
      source: c?.source ?? null,
      cleabs: c?.cleabs ?? null,
      rnb: c?.rnb ?? [],
      stale: c?.stale ?? null,
      key: c?.key ?? null,
      keyed: c?.keyed ?? [],
      at: c?.at ?? null,
      cellGeneration: c?.cellGeneration ?? null,
      tileGeneration: c?.tileGeneration ?? null,
      props: c ? Object.keys(c.props).length : 0,
      error: c?.error ?? null,
    };
  };
  const joinRow = (J: LayerJoin, hits = false) => ({
    layer: J.layerId,
    by: J.opts.by ?? "auto",
    field: J.opts.field ?? null,
    counts: J.counts,
    left: J.left,
    legend: J.legend,
    ms: Math.round(J.ms),
    ...(hits
      ? {
          hits: J.hits.map((h) => ({
            feature: h.featureId,
            by: h.by,
            state: h.state,
            pick: h.pick,
            cleabs: h.cleabs,
            candidates: h.candidates,
            keyed: h.keyed,
            colour: h.colour,
          })),
        }
      : {}),
  });
  /** a source as the handle reports it (E4: its format read into GeoJSON, its import's options) */
  const sourceRow = (id: string) => {
    const s = g.sources.get(id)!;
    return {
      id,
      kind: s.kind,
      format: s.format ?? null,
      title: s.title,
      state: s.state,
      error: s.error ?? null,
      access: s.access,
      notes: s.notes,
      opts: s.opts ?? null,
      attribution: s.attribution ?? null,
      layers: s.layers.length,
    };
  };
  const layerRow = (id: string) => {
    const l = g.layers.get(id)!;
    return {
      id: l.id,
      name: l.name,
      title: l.title,
      parent: l.parent,
      visible: l.visible,
      shown: g.shown(l.id),
      opacity: l.opacity,
      image: !!l.image,
      queryable: l.queryable,
      features: l.features ?? null,
      box: l.box,
      drape: g.drapeTarget(l.id),
    };
  };
  return {
    /** the project told shortly: sources (state, access, notes), what is shown, the selection */
    state: () => ({
      ...g.summary(),
      open: panel.isOpen,
      rev: g.rev,
      marks: o.marks(),
      drape: o.drape?.() ?? null,
      models: o.models?.() ?? null,
      lines: o.lines?.() ?? null,
      // (PLAN-DRONE-AAA D1) the timed tracks shown: each one's feature, name, samples, length [s], quality, start (UTC), whether
      // its package is private; a track not made yet (its KML's heights waiting for the geoid): null
      tracks: g.trackFeatures().map((f) => {
        const geoid = o.geoid;
        const N = geoid ? (lat: number, lon: number) => geoid(lat, lon) ?? Number.NaN : null;
        const T = g.trackOf(f.id, N && Number.isFinite(N(0, 0)) ? N : null);
        const sid = f.layerId.split("/")[0]!;
        return {
          id: f.id,
          name: f.name,
          track: T
            ? {
                n: T.n,
                seconds: T.t[T.n - 1]!,
                quality: T.quality,
                start: Number.isFinite(T.start) ? new Date(T.start).toISOString() : null,
                vfov: T.vfov ?? null,
                gaps: T.t.length > 1 ? trackGaps(T) : [],
              }
            : null,
          private: g.droneOf(sid)?.private ?? null,
        };
      }),
      building: buildingRow(),
      buildingTints: o.buildingTints?.() ?? null,
      joins: o.joins ? [...o.joins.joins.values()].map((J) => joinRow(J)) : [],
      paint: o.paint?.() ?? null,
      kept: o.keep ? { ...g.buildings, restored: { ...o.keep.restored } } : null,
    }),
    /** the explorer opened (why not, or null) or closed */
    open(on = true): string | null {
      if (!on) {
        panel.hide();
        return null;
      }
      const why = o.openWhy ? o.openWhy() : o.why();
      if (why) return why;
      panel.show();
      return null;
    },
    /** a source added by its URL (WMS, WMTS, XYZ template, KML, GeoJSON — E4: GPX, CSV, a WFS's type), with the import's options
     *  (kind forced, title, proxy forced, WMS and XYZ options, `wfsType`): its id, its state */
    async add(url: string, opts: ImportOptions = {}) {
      const id = await g.addUrl(url, opts);
      return sourceRow(id);
    },
    /** (E4) a WFS's feature types (its capabilities read; `proxy`: through the game's proxy at once) */
    wfsTypes: async (url: string, proxy = false) => {
      const c = await g.wfsTypes(url, { proxy });
      return { title: c.title, version: c.version, json: c.json, access: c.access, types: c.types };
    },
    /** (E4) text pasted — GeoJSON, KML, GPX, a CSV of places, WKT lines — added as a document */
    async addText(text: string, opts: { kind?: "geojson" | "kml" | "gpx" | "csv" | "wkt"; title?: string } = {}) {
      return sourceRow(await g.addText(text, opts));
    },
    /** (E4) a WMS source's options (version, format, style, crs, time), set when given; its layers' requests use them */
    wmsOptions(sourceId: string, w?: WmsOptions) {
      if (w) g.setWmsOptions(sourceId, w);
      return g.sources.get(sourceId)?.opts?.wms ?? null;
    },
    /** (E4) an XYZ source's options (minZ, maxZ, subdomains, size 256 | 512, credit), set when given */
    xyzOptions(sourceId: string, x?: XyzOptions) {
      if (x) g.setXyzOptions(sourceId, x);
      return g.sources.get(sourceId)?.opts?.xyz ?? null;
    },
    /** (E4) a layer's tile request as the drape asks it (z, x, y): what an option changes */
    tileUrl(layerId: string, z: number, x: number, y: number) {
      const l = g.layers.get(layerId);
      return l?.image ? tileRequest(l.image, l.name, z, x, y).url : null;
    },
    /** a KML document added as if a file had been chosen */
    async addKml(name: string, text: string) {
      const id = await g.addFile(name, text);
      const s = g.sources.get(id)!;
      return { id, state: s.state, error: s.error ?? null, notes: s.notes };
    },
    /** a file added as if chosen: KML or GeoJSON text, or a KMZ's bytes (G4) — E4: GPX, CSV, WKT; a kind forced, a title */
    async addFile(
      name: string,
      data: string | ArrayBuffer | Uint8Array,
      opts: { kind?: "geojson" | "kml" | "gpx" | "csv" | "wkt"; title?: string } = {},
    ) {
      return sourceRow(await g.addFile(name, data, opts));
    },
    /** the network links followed (G4): each folder's state */
    links: () =>
      [...g.links].map(([id, L]) => ({ id, href: L.link.href.slice(0, 200), state: L.state, depth: L.depth, error: L.error ?? null })),
    remove: (sourceId: string) => g.remove(sourceId),
    /** (E5) the player's sketches (« Mes croquis »): each one's kind, vertices [lon, lat], attributes, feature id; the draft, the
     *  vertices' mode and the vertex grabbed */
    sketch: () => ({
      items: g.sketch.map((s, i) => ({ i, id: `sketch/g#${i}`, kind: s.kind, pts: s.pts.map((p) => [...p]), props: { ...s.props } })),
      draw: { mode: g.draw.mode, pts: g.draw.pts.length },
      vertexMode: g.vertexMode,
      grab: g.grab ? { ...g.grab } : null,
    }),
    /** (E5) a sketch's kind to draw (`point`, `line`, `area`; null: off), as the panel's ✎ buttons */
    draw: (mode: "point" | "line" | "area" | null) => (g.setDraw(mode), g.draw.mode),
    /** (E5) a vertex added to the draft as a click on the ground would (a point made at once): the item made, or null */
    drawAdd: (lat: number, lon: number) => g.drawAdd(lat, lon),
    /** (E5) the draft made (its kind's fewest vertices at least): its index, or null */
    drawFinish: () => g.drawFinish(),
    /** (E5) moving vertices on or off; a click there as the view's (`tolM`: how near a vertex) */
    vertexMode: (on: boolean) => (g.setVertexMode(on), g.vertexMode),
    vertexClick: (lat: number, lon: number, tolM = 30) => g.vertexClick(lat, lon, tolM),
    moveVertex: (item: number, vertex: number, lat: number, lon: number) => g.moveVertex(item, vertex, lat, lon),
    /** (E5) a sketch's attributes replaced, deleted; the last change undone */
    sketchProps: (item: number, props: Record<string, string>) => g.setSketchProps(item, props),
    deleteSketch: (item: number) => g.deleteSketch(item),
    undoSketch: () => g.undoSketch(),
    /** (E5) a vector layer written as GeoJSON or KML (what the panel's ⤓ downloads): its file's name and text; the panel's last
     *  download `{ name, bytes }` */
    exportLayer: (layerId: string, format: "geojson" | "kml") => g.exportLayer(layerId, format),
    lastExport: () => panel.lastExport ?? null,
    /** (V1) « GIS data » with a craft: on or off (set when given); whether a craft flies; the top layers and whether each is drawn
     *  in flight (its ✈) and shown now */
    flight(on?: boolean) {
      const v = o.flight ? o.flight(on) : false;
      return {
        on: v,
        flying: g.flying,
        layers: [...g.layers.values()]
          .filter((l) => !l.parent)
          .map((l) => ({ id: l.id, title: l.title, flight: l.flight !== false, shown: g.shown(l.id) })),
      };
    },
    /** (V1) a layer drawn in flight or not (its ✈) */
    layerFlight: (layerId: string, on: boolean) => g.setLayerFlight(layerId, on),
    /** (E4) every source as `add` reports it: its format read into GeoJSON, its import's options, its credit */
    sources: () => [...g.sources.keys()].map(sourceRow),
    layers: (sourceId?: string) => [...g.layers.keys()].filter((id) => !sourceId || g.layers.get(id)!.sourceId === sourceId).map(layerRow),
    /** a layer, one feature (a document's object: a drone package's track, a photo, a scan) or several features, shown or hidden */
    show: (id: string | string[], on = true) => g.show(id, on),
    /** the features hidden one by one (their own switch off) */
    hiddenFeatures: () => [...g.hiddenFeatures],
    opacity: (layerId: string, v: number) => g.setOpacity(layerId, v),
    move: (layerId: string, by: number) => g.move(layerId, by),
    /** (E1) the layers of the order, top first (hidden ones keep their place); set whole when given (ids, top first) */
    order(ids?: string[]) {
      if (ids) g.setOrder([...ids].reverse());
      return g
        .orderList()
        .reverse()
        .map((l) => ({ id: l.id, title: l.title, kind: l.image ? "image" : "vector", shown: g.shown(l.id), opacity: l.opacity }));
    },
    /** (E1) a layer put at a place of the order (0: the top) */
    reorder: (layerId: string, top: number) => g.reorder(layerId, g.orderList().length - 1 - top),
    /** (E1) a layer taken out of the view (hidden, out of the order; its source stays) */
    unlist: (layerId: string) => g.unlist(layerId),
    /** (E1) the whole GIS's opacity (0…1), set when given */
    globalOpacity(v?: number) {
      if (v !== undefined) g.setGlobalOpacity(v);
      return g.globalOpacity;
    },
    /** (E1) a layer shown alone (the other layers of the order hidden) */
    solo: (layerId: string) => g.solo(layerId),
    /** (E3) the features selected (the last one's card shown); set when given (Shift + click adds one: `toggleSelect`) */
    selection(ids?: string[]) {
      if (ids) g.selectMany(ids);
      return [...g.selection];
    },
    /** (E3) a feature added to the selection, or taken off */
    toggleSelect: (featureId: string) => g.toggleSelect(featureId),
    /** (E3) the free camera framed on several sources, layers or features together; on the selection; on everything shown */
    frame: (ids: string[]) => g.frameIds(ids),
    frameSelection: () => g.frameSelection(),
    frameAll: () => g.frameAll(),
    /** (E3) the free camera over a place [°] (`dist` m away on the south) */
    gotoPlace: (lat: number, lon: number, dist?: number) => g.gotoPlace(lat, lon, dist),
    /** (E3) the view before the last move (-1) or after (1); the steps there are */
    stepView: (dir: -1 | 1) => g.stepView(dir),
    viewSteps: () => g.viewSteps(),
    /** (E3) the named views (kept with the project); one kept under a name, gone to, forgotten */
    views: () => g.views.map((v) => ({ name: v.name, ...v.f })),
    saveView: (name: string) => g.saveView(name),
    gotoView: (name: string) => g.gotoView(name),
    dropView: (name: string) => g.dropView(name),
    /** (E3) the free camera's view now (its place, a point 1 km ahead): what a named view keeps */
    pose: () => g.host?.pose?.() ?? null,
    /** (E3) the measure: its kind set (distance, area, null: off), a point added [°], the last taken back; its figures on the
     *  WGS84 ellipsoid (length [m] — the path's, or the area's perimeter —, area [m²]) */
    measure(mode?: "distance" | "area" | null) {
      if (mode !== undefined) g.setMeasure(mode);
      return { ...g.measureResult(), pts: g.measure.pts.map((p) => [...p]) };
    },
    measureAdd: (lat: number, lon: number) => g.measureAdd(lat, lon),
    measureUndo: (all = false) => g.measureUndo(all),
    /** (E3) the explorer's foot: the ground under the pointer as shown, and the text last copied */
    pointer: () => panel.pointerState?.() ?? null,
    /** (E2) a vector document's look (its root's), changed first when given (merged; a key at null or "" taken off; null: its own
     *  again); with its legend (colour by an attribute), its attributes, its features kept by the filter and in all; null when
     *  not a vector layer */
    style(layerId: string, patch?: Partial<LayerStyle> | null) {
      if (patch !== undefined && !g.setStyle(layerId, patch)) return null;
      const root = g.orderOf(layerId);
      const l = root ? g.layers.get(root) : undefined;
      if (!l || l.image) return null;
      const all = g.featuresOf(root!);
      return {
        layer: root,
        style: g.styleOf(root!),
        legend: g.legend(root!),
        fields: fieldsOf(all),
        kept: all.filter((f) => g.keeps(f)).length,
        features: all.length,
        /** the labels drawn of its first features kept (their name when no label attribute is set) */
        labels: all
          .filter((f) => g.keeps(f))
          .slice(0, 8)
          .map((f) => g.styledFeature(f).style.label ?? f.name),
      };
    },
    /** (G5, 4th lot) what a layer is draped on — the ground, the roofs, the decks —, set when given: the target (its parent's when
     *  unset), null for an unknown layer or target */
    drapeTarget(layerId: string, target?: DrapeTarget): DrapeTarget | null {
      if (!g.layers.has(layerId)) return null;
      if (target !== undefined && !g.setDrapeTarget(layerId, target)) return null;
      return g.drapeTarget(layerId);
    },
    find: (q: string, max = 50) =>
      g.search(q, max).map((f) => ({
        id: f.id,
        name: f.name,
        layer: f.layerId,
        type: f.geom?.type ?? null,
        at: g.anchorOf(f),
        shown: g.featureShown(f.id),
      })),
    select: (featureId: string | null) => g.select(featureId),
    /** « Aller à »: the free camera framed on a source, a layer or a feature — why not, or null */
    goto: (id: string) => g.goto(id),
    /** the view's camera in the Earth's axes: its place [m] and its right, up, forward — null away from the Earth */
    camera: () => o.camera?.() ?? null,
    /** (a measuring lever — G4-3D, 8th lot) a model's file read and its vertices made in their worker (true, the game's) or on the
     *  page's thread (false); no argument: as it is */
    modelsWorker: (on?: boolean) => o.modelsWorker?.(on) ?? false,
    /** (G4-3D, animations) the animated 3D objects made (one's, or all): their clips, their settings and where they come from
     *  (the player's, the attributes', the defaults), whether their clock runs, drawn, the frames posed */
    animations: (featureId?: string) => o.animations?.(featureId) ?? [],
    /** (G4-3D, animations) an object's animations set — clip (index, name; null all), mode (loop, once, pingpong), speed, trigger
     *  (always, near, select, manual), near [m], playing, t [s]; restart; reset (its own settings again) —, kept with the project: its
     *  row, or why not */
    animate: (featureId: string, patch: Record<string, unknown> & { restart?: boolean; reset?: boolean }) =>
      o.animate?.(featureId, patch) ?? "no 3D objects here",
    /** (PLAN-DRONE-AAA D2) a timed track's playback — the drone flown again along it, the camera on it —, the same authority as the
     *  layer's ▶ and TARS. A row: its state (idle, preparing, playing, paused, ended, refused), time, settings, the drone's pose; a
     *  string: why not. */
    track: {
      /** the timed tracks shown, each one's playback */
      list: (): TrackPlayRow[] => {
        const P = o.playback;
        if (!P) return [];
        return g.trackFeatures().flatMap((f) => {
          const r = P.row(f.id);
          return r ? [r] : [];
        });
      },
      /** the playback shown (null: none) */
      active: (): TrackPlayRow | null => (o.playback?.active ? o.playback.row(o.playback.active) : null),
      /** ▶ on a track (its feature; none: the first shown): prepared, then played, the camera on its drone in the view chosen */
      play: (featureId?: string): TrackPlayRow | string => {
        const P = o.playback;
        if (!P) return "no playback here";
        const id = featureId ?? g.trackFeatures()[0]?.id;
        return id ? P.play(id) : "no timed track shown";
      },
      /** ⏸ */
      pause: (): TrackPlayRow | null => o.playback?.pause() ?? null,
      /** stopped (as ⌫): the camera left where it is */
      stop: (): void => o.playback?.stop(),
      /** the time dragged to t [s] (the active playback, or a track's) */
      seek: (t: number, featureId?: string): TrackPlayRow | string =>
        o.playback?.seek(t, featureId ?? o.playback.active ?? g.trackFeatures()[0]?.id) ?? "no playback here",
      /** settings: speed (0.25, 0.5, 1, 2, 4, 8), loop, view (gimbal, around, chase, tower, director), flightTime (the scene's date
       *  follows the flight), t [s] — kept with the project */
      set: (patch: Record<string, unknown>, featureId?: string): TrackPlayRow | string =>
        o.playback?.set(patch, featureId ?? o.playback.active ?? g.trackFeatures()[0]?.id) ?? "no playback here",
    },
    /** (PLAN-DRONE-AAA D3) the photos (KML PhotoOverlays, a drone package's): `list()` each one's pose (its package's or its KML's,
     *  over the ellipsoid), its frame's distance, whether its picture is read; `view(id, { opacity, wipe })` « voir depuis la photo »
     *  — the free camera at its pose with its field, the photo over the view —, `set({ opacity, wipe })`, `close()` (the player's
     *  field back); `frame(id, m)` its frame's distance ahead (2…500 m); `state()` the one seen from, its overlay's box, the frames
     *  drawn. Why not, or null. */
    photos: {
      list: () => o.photos?.list() ?? [],
      // (null is the success: not `?? "…"`, which made it a refusal — e2e drone-photos, 10 Dec 2026)
      view: (id: string, opts?: { opacity?: number; wipe?: number }) => (o.photos ? o.photos.view(id, opts) : "no photos here"),
      set: (opts: { opacity?: number; wipe?: number }) => (o.photos ? o.photos.set(opts) : "no photos here"),
      close: () => o.photos?.close(),
      frame: (id: string, m: number) => (o.photos ? o.photos.frame(id, m) : "no photos here"),
      state: () => o.photos?.state() ?? null,
    },
    /** the free camera at a place looking at another (each with its height over the ground [m]): why not, or null */
    look: (from: { lat: number; lon: number; agl: number }, aim: { lat: number; lon: number; agl: number }) => g.look(from, aim),
    /** the features shown near a place (a click), nearest first */
    pick: (lat: number, lon: number, tolM = 50) => g.pick(lat, lon, tolM).map((f) => ({ id: f.id, name: f.name })),
    /** a WMS layer asked what is at a place (GetFeatureInfo), as text */
    info: (layerId: string, lat: number, lon: number, z = 15) => g.featureInfo(layerId, lat, lon, z),
    /** waits for the project to be written (before a reload) */
    flush: () => g.flush(),
    /** (LM0) active planetary body (`"earth"`, `"moon"`, `"mars"`); set when given */
    body: (b?: GisBody) => {
      if (b) g.setBody(b);
      return g.body;
    },
    /** (6 Dec, LM4) the catalogue of public layers on the web (gis/catalogue.ts), optionally filtered by body */
    catalogue: (body?: GisBody) =>
      GIS_CATALOGUE.filter((e) => !body || (e.body ?? "earth") === body).map((e) => ({
        id: e.id,
        body: e.body ?? "earth",
        theme: e.theme,
        title: e.title,
        url: e.url,
        layer: e.layer ?? null,
        why: e.why,
        credit: e.credit,
        place: !!e.view,
        sourceId: catalogueSource(g, e),
      })),
    /** (6 Dec) an entry of the catalogue added, its layer shown alone in its source, the camera over its place (as the panel's
     *  « Add »): its source's id and why not (null: done) */
    fromCatalogue: (id: string) => (panel.addCatalogue ? panel.addCatalogue(id) : addFromCatalogue(g, id)),
    /** (6 Dec) the explorer's place and size (docked or free, x, y, w, h, the card's height, folded, the tab), set from a patch */
    panel: (patch?: Record<string, unknown>) => panel.geometry?.(patch) ?? null,
    /** the game's examples (3D objects at their real place — gis/samples.ts): their ids, body, titles, credits */
    examples: (body?: GisBody) =>
      GIS_SAMPLES.filter((s) => !body || (s.body ?? "earth") === body).map((s) => ({
        id: s.id,
        body: s.body ?? "earth",
        title: s.title,
        credit: s.credit,
        defaultOn: s.defaultOn === true,
      })),
    /** one example added as a file (kept, offline) and looked at, as the panel's « Examples »: its source's id, null unknown */
    example: (id: string) => panel.addExample?.(id) ?? Promise.resolve(null),
    /** (G5) the game's building at a place of the view (fractions of its width, height): the pixel's kind, its leaf, its J8 cell and
     *  rank (null: not a near mesh cell's building) */
    buildingAt: (fx: number, fy: number) => o.buildingAt?.(fx, fy) ?? Promise.resolve(null),
    /** (G5 — a measure) the game's buildings on a grid of nx × ny points of the view (row by row): each one's cell and rank, or null */
    buildingGrid: (nx = 32, ny = 18, box?: readonly [number, number, number, number]) =>
      o.buildingGrid?.(nx, ny, box) ?? Promise.resolve([]),
    /** (G5, 4th lot — a measure) what the raster drew on a grid of nx × ny points of the view (row by row): each point's kind
     *  (`ground`, `building`, `bridgeMesh`, `bridge`, `tree`, `none`…) — where the drape's targets are judged */
    kindGrid: (nx = 32, ny = 18) => o.kindGrid?.(nx, ny) ?? Promise.resolve([]),
    /** (G5) a game building selected (as a click on it: tinted, its card read from its source — the card's state once read), or let go */
    async selectBuilding(pick: BuildingPick | null) {
      await o.buildings?.select(pick);
      return buildingRow();
    },
    /** (G5) the building selected: its pick, its card's state, cleabs, RNB ids; its attributes with `props` */
    building: (props = false) => {
      const r = buildingRow();
      return r && props ? { ...r, attributes: { ...(o.buildings?.card?.props ?? {}) } } : r;
    },
    /** (G5, 3rd lot) a vector layer joined to the game's buildings — by its features' cleabs, RNB id or place (auto: the first given),
     *  coloured by `field`'s values (else the features' fill) —: the counts by state, the legend, each feature's join (`hits`) */
    async joinBuildings(layerId: string, opts: { by?: JoinBy; field?: string | null } = {}) {
      if (!o.joins) return null;
      if (!g.layers.has(layerId)) return null;
      return joinRow(await o.joins.join(layerId, opts), true);
    },
    /** (G5, 5th lot) « Back to the building »: the free camera framed on the building selected (200 m south, 120 m up) — why not, or
     *  null */
    buildingBack: (): string | null => (o.keep ? o.keep.goBack() : "no buildings here"),
    /** (G5, 5th lot — a test's injection) the kept selection made older than its cell (its generation − 1), as a project kept before
     *  the cell was made again: put back after a reload, its card says it stale */
    agedKept() {
      const s = g.buildings.selected;
      if (!s) return false;
      g.keepBuildings({ ...g.buildings, selected: { ...s, generation: s.generation - 1 } });
      return true;
    },
    /** (G5, 3rd lot) a layer's join taken off (its colours with it) */
    clearJoin: (layerId: string) => (o.joins?.clear(layerId), true),
    /** (G5, 3rd lot) the joins kept: a layer's, with each feature's (`hits`), or all of them shortly */
    joins: (layerId?: string) => {
      const all = o.joins ? [...o.joins.joins.values()] : [];
      return layerId ? all.filter((J) => J.layerId === layerId).map((J) => joinRow(J, true)) : all.map((J) => joinRow(J));
    },
    /** (G5, 3rd lot — a test's injection) a hash collision made: the cleabs `a` given `b`'s key in the joins that follow (null: none) */
    injectKeyCollision(a: string | null, b?: string) {
      if (!o.joins) return false;
      if (!a || !b) o.joins.key = null;
      else {
        const kb = sourceKey(b);
        o.joins.key = (id) => (id === a ? kb : sourceKey(id));
      }
      return true;
    },
    /** a 3D object's extent once made: its outline on the ground (lon, lat [°]) and heights over the ellipsoid [m]; null before */
    extent: (featureId: string) => g.objects?.(featureId) ?? null,
  };
}

export type GisApi = ReturnType<typeof gisApi>;
