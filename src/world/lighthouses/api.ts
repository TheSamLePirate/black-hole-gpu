// The lighthouses' verbs (docs/PLAN-PHARES-AAA.md PH2): one object for `__bh.lighthouses`, TARS's `lighthouses` tool and the
// lighthouse's card — the same state, the same search, the same « go and see it ». It reads the world; it changes nothing of the
// flight (look moves the free camera, as the GIS viewer's examples do).

import { lighthouseStats } from "../../controller/lighthouses";
import type { Settings } from "../../settings";
import { HERITAGE_TOWERS, heritageOf } from "./heritage";
import { lightFacing } from "./lamps";
import { geographicRange, luminousRange } from "./range";
import { type Lighthouse, lighthouseById, lighthouseIndex, lighthousesAbout, lighthouseTilesLoaded, loadTile, tileOf } from "./tiles";

export interface LighthouseSummary {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** from the eye [m] (when asked about it) */
  d?: number;
  /** its lights' notations (canonical), their nominal range [nmi] (null: unknown — assumed) */
  lights: { character: string; colours: string; range: number | null; sector: [number, number] | null; obscured: boolean }[];
  focal: number;
  focalKnown: boolean;
  height: number;
  lit: boolean;
  /** where each field comes from: position, light, height, focal — OpenStreetMap, Wikidata or none */
  sources: { position: string; light: string; height: string; focal: string };
  wikidata?: string;
  osm?: string;
  year?: number;
  colours?: string;
  shape?: string;
  /** (PH6) a heritage lighthouse modelled from its sources: its tower's year and the sources (its height then theirs) */
  heritage?: { year: number; sources: string[] };
}

const SRC: Record<string, string> = { o: "OpenStreetMap", w: "Wikidata", "-": "none" };
const OSM_KIND: Record<string, string> = { n: "node", w: "way", r: "relation" };

export function summary(l: Lighthouse, d?: number): LighthouseSummary {
  const s = l.rec.s;
  const H = heritageOf(l);
  return {
    id: l.id,
    name: l.name,
    lat: l.lat,
    lon: l.lon,
    ...(d !== undefined ? { d: Math.round(d) } : {}),
    lights: l.lights.map((x) => ({
      character: x.ch.text,
      colours: x.ch.colours.join(""),
      range: x.rangeAssumed ? null : (x.rec.r ?? null),
      sector: x.sector,
      obscured: x.obscured,
    })),
    focal: Math.round(l.focal * 10) / 10,
    focalKnown: l.focalKnown,
    height: Math.round((H?.height ?? l.height) * 10) / 10,
    lit: l.lit,
    sources: { position: SRC[s[0]!]!, light: SRC[s[1]!]!, height: SRC[s[2]!]!, focal: SRC[s[3]!]! },
    ...(l.rec.w ? { wikidata: l.rec.w } : {}),
    ...(/^[nwr]\d+$/.test(l.id) ? { osm: `https://www.openstreetmap.org/${OSM_KIND[l.id[0]!]}/${l.id.slice(1)}` } : {}),
    ...(l.rec.y ? { year: l.rec.y } : {}),
    ...(l.rec.co ? { colours: l.rec.co } : {}),
    ...(l.rec.sh ? { shape: l.rec.sh } : {}),
    ...(H ? { heritage: { year: H.year, sources: H.sources } } : {}),
  };
}

/** The names' index (scripts/build-lighthouses.ts names.json: [id, name, lat, lon]) — fetched at the first search. */
let names: [string, string, number, number][] | null = null;
let namesP: Promise<[string, string, number, number][]> | null = null;
let base = "lighthouses/v1/";
export function setLighthouseNamesBase(url: string) {
  base = url.endsWith("/") ? url : `${url}/`;
}
async function getNames() {
  if (names) return names;
  namesP ??= fetch(`${base}names.json`)
    .then((r) => (r.ok ? r.json() : []))
    .then((j: [string, string, number, number][]) => (names = j))
    .catch(() => {
      namesP = null;
      return [];
    });
  return namesP;
}
/** (PH7) the names' index as it is now (null: not fetched yet — asked; `then` told when it arrives): the Atlas's dots */
export function lighthouseNamesNow(then?: () => void): readonly [string, string, number, number][] | null {
  if (!names) void getNames().then((n) => n.length && then?.());
  return names;
}
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** A lighthouse anywhere by its id, its tile fetched (null: none). */
export async function lighthouseAnywhere(id: string, lat?: number, lon?: number): Promise<Lighthouse | null> {
  const kept = lighthouseById(id);
  if (kept) return kept;
  let la = lat,
    lo = lon;
  if (la === undefined || lo === undefined) {
    const hit = (await getNames()).find((n) => n[0] === id);
    if (!hit) return null;
    la = hit[2];
    lo = hit[3];
  }
  const items = await loadTile(tileOf(la, lo));
  return items.find((l) => l.id === id) ?? null;
}

export interface LighthouseDeps {
  settings: Settings;
  /** the eye's place, null off the Earth */
  here(): { lat: number; lon: number } | null;
  /** the free camera `dist` m from a place on a bearing from it, `up` m over its ground, looking at it `aim` m over its ground (GIS
   *  service lookOver): why not, or null */
  lookOver(v: { lat: number; lon: number; dist: number; bearing: number; up: number; aim?: number }): string | null;
  /** (PH7) the lighthouse's card shown in the GIS panel (opened), null: closed; and the one shown */
  showCard?(info: LighthouseInfo | null): void;
  cardShown?(): string | null;
}

/** one lighthouse's card: its summary, and from the eye (info) */
export type LighthouseInfo = LighthouseSummary & {
  fromEye?: { d: number; facing: string | null; geographicKm: number; luminousKm: number | null };
};

export function makeLighthouseApi(deps: LighthouseDeps) {
  const info = async (id: string): Promise<LighthouseInfo | null> => {
    const l = await lighthouseAnywhere(id);
    if (!l) return null;
    const h = deps.here();
    const out: LighthouseInfo = summary(l);
    if (h) {
      const near = lighthousesAbout(h.lat, h.lon, 400_000).find((x) => x.l.id === id);
      if (near) {
        const bearing = (Math.atan2(h.lon - l.lon, h.lat - l.lat) * 180) / Math.PI;
        const f = lightFacing(l.lights, (bearing + 360) % 360);
        out.fromEye = {
          d: Math.round(near.d),
          facing: f?.ch.text ?? null,
          geographicKm: Math.round(geographicRange(l.focal, Math.max(lighthouseStats.eyeMsl, 0)) / 100) / 10,
          luminousKm: f ? Math.round(luminousRange(f.intensity, lighthouseStats.visibility) / 100) / 10 : null,
        };
      }
    }
    return out;
  };
  return {
    /** the layer's state: the settings, the frame's counts (about the eye, lamps, lit now), the day's visibility, the tiles */
    state: () => {
      const I = lighthouseIndex();
      return {
        on: deps.settings.lighthouses,
        beams: deps.settings.lighthouseBeams,
        about: lighthouseStats.about,
        lamps: lighthouseStats.lamps,
        lit: lighthouseStats.lit,
        towers: lighthouseStats.towers,
        heritage: lighthouseStats.heritage,
        masks: lighthouseStats.masks,
        card: deps.cardShown?.() ?? null,
        beamsDrawn: lighthouseStats.beams,
        glints: lighthouseStats.glints,
        wind: Math.round(lighthouseStats.wind * 10) / 10,
        sunAlt: Math.round(lighthouseStats.sunAlt * 10) / 10,
        visibility: lighthouseStats.visibility,
        eyeMsl: Math.round(lighthouseStats.eyeMsl * 10) / 10,
        tiles: lighthouseTilesLoaded,
        index: I ? { count: I.count, osm: I.osm, wikidata: I.wikidata, attribution: I.attribution } : null,
      };
    },
    /** (PH6) the heritage lighthouses modelled from their sources: their Wikidata item, name, year, height and sources */
    heritage: () => HERITAGE_TOWERS.map((H) => ({ qid: H.qid, name: H.name, year: H.year, height: H.height, sources: H.sources })),
    /** the nearest lighthouses about the eye (80 km), nearest first */
    near: (n = 8) => {
      const h = deps.here();
      if (!h) return [];
      return lighthousesAbout(h.lat, h.lon, 80_000)
        .slice(0, Math.max(1, Math.min(n, 50)))
        .map(({ l, d }) => summary(l, d));
    },
    /** one lighthouse's card: its summary, and from the eye — its distance, which light faces it, its ranges tonight */
    info,
    /** (PH7) its card opened in the GIS panel (null: closed): why not, or null */
    card: async (id: string | null) => {
      if (!deps.showCard) return "no card in this page";
      if (id == null) {
        deps.showCard(null);
        return null;
      }
      const i = await info(id);
      if (!i) return `no lighthouse ${id}`;
      deps.showCard(i);
      return null;
    },
    /** the lighthouses whose name holds the words (accents and case ignored), the nearest first when the eye is on the Earth */
    find: async (query: string, n = 10) => {
      const q = fold(query).trim();
      if (!q) return [];
      const words = q.split(/\s+/);
      const h = deps.here();
      const hits = (await getNames()).filter((x) => {
        const f = fold(x[1]);
        return words.every((w) => f.includes(w));
      });
      const d = (x: [string, string, number, number]) =>
        h ? Math.hypot(x[2] - h.lat, (x[3] - h.lon) * Math.cos((h.lat * Math.PI) / 180)) * 111_195 : 0;
      return hits
        .sort((a, b) => d(a) - d(b))
        .slice(0, Math.max(1, Math.min(n, 50)))
        .map((x) => ({ id: x[0], name: x[1], lat: x[2], lon: x[3], ...(h ? { d: Math.round(d(x)) } : {}) }));
    },
    /** the free camera put to look at a lighthouse — from the sea's side of its main sector when it has sectors —, `dist` [m] away,
     *  `up` [m] over the ground, its lantern aimed at: why not, or null */
    look: async (id: string, o: { dist?: number; bearing?: number; up?: number } = {}) => {
      const l = await lighthouseAnywhere(id);
      if (!l) return `no lighthouse ${id}`;
      const lit = l.lights.find((x) => x.sector && !x.obscured);
      const height = heritageOf(l)?.height ?? l.height;
      // (the sector's middle, read from seaward: the eye there sees the light at bearing middle + 180 from it)
      const seaward = lit?.sector ? (lit.sector[0] + ((((lit.sector[1] - lit.sector[0]) % 360) + 360) % 360) / 2) % 360 : 200;
      const bearing = o.bearing ?? (seaward + 180) % 360;
      return deps.lookOver({
        lat: l.lat,
        lon: l.lon,
        dist: o.dist ?? Math.max(400, height * 12),
        bearing,
        up: o.up ?? Math.max(30, height * 0.8),
        aim: Math.max(height * 0.7, 5),
      });
    },
  };
}

export type LighthouseApi = ReturnType<typeof makeLighthouseApi>;
