// The GIS viewer's actions for the automation handle (`__bh.gis`) and TARS (ai/game-tools.ts `gis`): the service's own
// operations (gis/service.ts), the explorer opened or closed — the same actions, states and checks as the panel's.

import { GIS_SAMPLES } from "./samples";
import type { GisService } from "./service";

export interface GisPanelLike {
  readonly isOpen: boolean;
  show(): void;
  hide(): void;
  /** one of the game's examples added (gis/samples.ts) and looked at: its source's id, null when unknown */
  addExample?(id: string): Promise<string | null>;
}

export function gisApi(
  g: GisService,
  panel: GisPanelLike,
  o: {
    why(): string | null;
    marks(): number;
    drape?: () => Record<string, unknown> | null;
    models?: () => Record<string, unknown> | null;
    camera?: () => { p0: number[]; right: number[]; up: number[]; fwd: number[] } | null;
    /** (a measuring lever) the models made in their worker (true) or on the page's thread */
    modelsWorker?: (on?: boolean) => boolean;
  },
) {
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
    }),
    /** the explorer opened (why not, or null) or closed */
    open(on = true): string | null {
      if (!on) {
        panel.hide();
        return null;
      }
      const why = o.why();
      if (why) return why;
      panel.show();
      return null;
    },
    /** a source added by its URL (WMS, WMTS, XYZ template, KML): its id, its state */
    async add(url: string) {
      const id = await g.addUrl(url);
      const s = g.sources.get(id)!;
      return { id, kind: s.kind, title: s.title, state: s.state, error: s.error ?? null, access: s.access, notes: s.notes };
    },
    /** a KML document added as if a file had been chosen */
    async addKml(name: string, text: string) {
      const id = await g.addFile(name, text);
      const s = g.sources.get(id)!;
      return { id, state: s.state, error: s.error ?? null, notes: s.notes };
    },
    /** a file added as if chosen: KML or GeoJSON text, or a KMZ's bytes (G4) */
    async addFile(name: string, data: string | ArrayBuffer | Uint8Array) {
      const id = await g.addFile(name, data);
      const s = g.sources.get(id)!;
      return { id, kind: s.kind, state: s.state, error: s.error ?? null, notes: s.notes };
    },
    /** the network links followed (G4): each folder's state */
    links: () =>
      [...g.links].map(([id, L]) => ({ id, href: L.link.href.slice(0, 200), state: L.state, depth: L.depth, error: L.error ?? null })),
    remove: (sourceId: string) => g.remove(sourceId),
    layers: (sourceId?: string) => [...g.layers.keys()].filter((id) => !sourceId || g.layers.get(id)!.sourceId === sourceId).map(layerRow),
    show: (layerId: string, on = true) => g.setVisible(layerId, on),
    opacity: (layerId: string, v: number) => g.setOpacity(layerId, v),
    move: (layerId: string, by: number) => g.move(layerId, by),
    find: (q: string, max = 50) =>
      g.search(q, max).map((f) => ({ id: f.id, name: f.name, layer: f.layerId, type: f.geom?.type ?? null, at: g.anchorOf(f) })),
    select: (featureId: string | null) => g.select(featureId),
    /** « Aller à »: the free camera framed on a source, a layer or a feature — why not, or null */
    goto: (id: string) => g.goto(id),
    /** the view's camera in the Earth's axes: its place [m] and its right, up, forward — null away from the Earth */
    camera: () => o.camera?.() ?? null,
    /** (a measuring lever — G4-3D, 8th lot) a model's file read and its vertices made in their worker (true, the game's) or on the
     *  page's thread (false); no argument: as it is */
    modelsWorker: (on?: boolean) => o.modelsWorker?.(on) ?? false,
    /** the free camera at a place looking at another (each with its height over the ground [m]): why not, or null */
    look: (from: { lat: number; lon: number; agl: number }, aim: { lat: number; lon: number; agl: number }) => g.look(from, aim),
    /** the features shown near a place (a click), nearest first */
    pick: (lat: number, lon: number, tolM = 50) => g.pick(lat, lon, tolM).map((f) => ({ id: f.id, name: f.name })),
    /** a WMS layer asked what is at a place (GetFeatureInfo), as text */
    info: (layerId: string, lat: number, lon: number, z = 15) => g.featureInfo(layerId, lat, lon, z),
    /** waits for the project to be written (before a reload) */
    flush: () => g.flush(),
    /** the game's examples (3D objects at their real place — gis/samples.ts): their ids, titles, credits */
    examples: () => GIS_SAMPLES.map((s) => ({ id: s.id, title: s.title, credit: s.credit })),
    /** one example added as a file (kept, offline) and looked at, as the panel's « Examples »: its source's id, null unknown */
    example: (id: string) => panel.addExample?.(id) ?? Promise.resolve(null),
    /** a 3D object's extent once made: its outline on the ground (lon, lat [°]) and heights over the ellipsoid [m]; null before */
    extent: (featureId: string) => g.objects?.(featureId) ?? null,
  };
}

export type GisApi = ReturnType<typeof gisApi>;
