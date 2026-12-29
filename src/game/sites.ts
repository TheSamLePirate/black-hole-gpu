import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { GRADE_REACH, type Grade, gradeAt } from "./runway-grade";
import { type WeatherPreset, type WeatherState, weatherAt, windFromAt } from "../weather";
import type { WindLevel } from "../wind";
import { LAUNCH_SITES, PAD_FLAG, PAD_STRIP } from "../launch/sites";
import { t } from "../i18n";

// Places to come down on: each world's runways, landing sites and the film's — latitude and east
// longitude [°] (our bodies: on their own turning axes; Gargantua's worlds: on their frames' axes, x away
// from Gargantua, z their pole). The entry autopilot flies to one (the nearest, unless chosen).

export interface Site {
  body: string;
  name: string;
  lat: number;
  lon: number;
  /** a runway (the Ranger glides onto it) or a pad */
  runway?: boolean;
  /** the runway's landing heading [° from north] (its threshold at the place) */
  rwy?: number;
  /** landed the other way (PLAN-METEO W4: into the wind): this is the far end — its threshold, its heading */
  reverse?: boolean;
  /** the airfield's weather station (its METAR: W7) — its own, or the nearest that reports */
  icao?: string;
  /** a runway's level [m above the sea]: the strip and its airfield graded flat there (the median of the real
   * relief under them — Terrarium's tiles, which carry the trees and the roofs: never a runway's own figure) */
  elev?: number;
  /** the runway's length [m] (OurAirports' — the world's runways, PLAN-RADAR-AAA RD13, and the game's sites'; RUNWAY_LENGTH
   *  when not given) */
  len?: number;
  /** the runway's half width [m] (OurAirports' width over 2; RUNWAY_HALF_WIDTH when not given) */
  hw?: number;
  /** the published designations [this end's, the other end's] (OurAirports' end names: "23L", "05R"): a runway's number
   *  is its magnetic heading's — its true heading's tens may differ by one */
  des?: readonly [string, string];
}

/** A site's name as shown: in the player's language where it has one there; the table's own name stays the key. */
export const siteName = (s: Pick<Site, "name">): string => t(s.name);

export const SITES: Site[] = [
  // (the Earth's: each on a real runway — OurAirports' (assets/runways/v1, public domain): the threshold of the end the game
  // lands on, its true heading, its length and half width, its level the mean of its ends' [m above the sea]. Until 2 Nov
  // 2026 they were placed by hand — Le Bourget's "27" 600 m off, 4.5 km long over the Parc Georges-Valbon's trees, Kennedy's
  // threshold at the field's middle, Edwards 18° off —; the spaceports without a runway of their own take the nearest real
  // one: Kourou Cayenne–Félix-Éboué's, Tanegashima the island's airport's. Their heading and length from their two thresholds
  // since 6 Nov 2026 — world/runways.ts runwayAxis —, not OurAirports' published heading: Le Bourget's 249° against its
  // thresholds' 247.81° had the ILS's runway ~60 m beside the one drawn, the F-35 landed in the grass)
  {
    body: "earth",
    name: "Kennedy Space Center, Shuttle Landing Facility",
    lat: 28.6328,
    lon: -80.7061,
    runway: true,
    rwy: 150.02,
    icao: "KTTS",
    elev: 3,
    len: 4580,
    hw: 45.5,
    des: ["15", "33"],
  },
  {
    body: "earth",
    name: "Edwards Air Force Base",
    lat: 34.91886,
    lon: -117.85738,
    runway: true,
    rwy: 238.25,
    icao: "KEDW",
    elev: 699,
    len: 5120,
    hw: 45.5,
    des: ["23L", "05R"],
  },
  {
    body: "earth",
    name: "Kourou – Cayenne-Félix-Éboué",
    lat: 4.81378,
    lon: -52.3735,
    runway: true,
    rwy: 65.27,
    icao: "SOCA",
    elev: 6.5,
    len: 3188,
    hw: 22.5,
    des: ["08", "26"],
  },
  {
    body: "earth",
    name: "Baikonur, Yubileyniy",
    lat: 46.0423,
    lon: 63.22393,
    runway: true,
    rwy: 60.06,
    icao: "UAOO",
    elev: 100,
    len: 4510,
    hw: 42,
    des: ["06", "24"],
  },
  {
    body: "earth",
    name: "Paris – Le Bourget",
    lat: 48.974,
    lon: 2.45825,
    runway: true,
    rwy: 247.81,
    icao: "LFPB",
    elev: 51,
    len: 3002,
    hw: 22.5,
    des: ["25", "07"],
  },
  {
    body: "earth",
    name: "Tanegashima – New Tanegashima Airport",
    lat: 30.6001,
    lon: 131.0,
    runway: true,
    rwy: 302.44,
    icao: "RJFG",
    elev: 234,
    len: 2046,
    hw: 22.5,
    des: ["31", "13"],
  },
  {
    body: "earth",
    name: "Woomera",
    lat: -31.1564,
    lon: 136.811,
    runway: true,
    rwy: 6.91,
    icao: "YPWR",
    elev: 165.5,
    len: 2379,
    hw: 22.5,
    des: ["36", "18"],
  },
  { body: "mars", name: "Jezero crater", lat: 18.44, lon: 77.45 },
  { body: "mars", name: "Gale crater", lat: -5.4, lon: 137.8 },
  { body: "mars", name: "Utopia Planitia", lat: 47.6, lon: 118.0 },
  { body: "moon", name: "Tranquility Base", lat: 0.674, lon: 23.473 },
  { body: "moon", name: "Shackleton crater's rim", lat: -89.5, lon: 0 },
  { body: "titan", name: "Huygens' landing site", lat: -10.25, lon: 192.32 },
  { body: "miller", name: "Miller's shallows (the Ranger's landing)", lat: 0, lon: 20 },
  { body: "mann", name: "Mann's camp", lat: 12, lon: -35 },
  { body: "edmunds", name: "Edmunds' plain (Brand's camp)", lat: -4, lon: 123, runway: true, rwy: 90 },
  { body: "edmunds", name: "Wolf Edmunds' Landing Site", lat: -4.117, lon: 123.092 },
  { body: "edmunds", name: "Grand Canyon Oasis", lat: -54, lon: 174 },
  { body: "edmunds", name: "Turquoise Lagoon Coast", lat: 0, lon: 195.7023 },
  { body: "edmunds", name: "Golden Sand Erg", lat: -18, lon: 126 },
  { body: "edmunds", name: "Alpine Cordillera", lat: -66, lon: 160 },
  { body: "edmunds", name: "Obsidian Basalt Caldera", lat: -34, lon: 216 },
  { body: "edmunds", name: "South Polar Ice Cap", lat: -72, lon: 156 },
];

/** The Shuttle's own runway, where a launch abandoned comes back to. */
export const KENNEDY: Site = SITES[0]!;
/** The runways a launch abandoned over the Atlantic went to (NASA's TAL sites: Istres, Zaragoza, Morón for the station's orbit, Banjul, Dakar), from
 *  OurAirports' thresholds (assets/runways/v1). Not among SITES: they are no destination of the game's lists. */
export const TAL_SITES: readonly Site[] = [
  {
    body: "earth",
    name: "Zaragoza",
    lat: 41.6635,
    lon: -1.04371,
    runway: true,
    rwy: 299.93,
    icao: "LEZG",
    elev: 258,
    len: 3716,
    hw: 22.5,
    des: ["30L", "12R"],
  },
  {
    body: "earth",
    name: "Morón Air Base",
    lat: 37.1596,
    lon: -5.62289,
    runway: true,
    rwy: 19.82,
    icao: "LEMO",
    elev: 84,
    len: 3598,
    hw: 30.5,
    des: ["02", "20"],
  },
  {
    body: "earth",
    name: "Istres-Le Tubé Air Base",
    lat: 43.5378,
    lon: 4.9133,
    runway: true,
    rwy: 152.65,
    icao: "LFMI",
    elev: 21,
    len: 3752,
    hw: 30,
    des: ["15", "33"],
  },
  // (and Africa's, for the orbits flown due east: Banjul, Dakar)
  {
    body: "earth",
    name: "Banjul International Airport",
    lat: 13.3486,
    lon: -16.6648,
    runway: true,
    rwy: 130.66,
    icao: "GBYD",
    elev: 25,
    len: 3599,
    hw: 22.5,
    des: ["14", "32"],
  },
  {
    body: "earth",
    name: "Dakar, Blaise Diagne International Airport",
    lat: 14.6552,
    lon: -17.0727,
    runway: true,
    rwy: 359.52,
    icao: "GOBD",
    elev: 80,
    len: 3497,
    hw: 30,
    des: ["01", "19"],
  },
];
/** The runways of the American and Canadian east coast a launch with two engines lost could glide to (NASA's ECAL sites, and Bermuda), from
 *  OurAirports' thresholds (assets/runways/v1): the longest one of each, its two ends' names. */
export const ECAL_SITES: readonly Site[] = (
  [
    ["Myrtle Beach International Airport", "KMYR", 33.6925, -78.9315, 168.15, 2890, 46, 6.5, "18", "36"],
    ["Wilmington International Airport", "KILM", 34.2619, -77.9103, 48.38, 2439, 46, 6, "06", "24"],
    ["Cherry Point", "KNKT", 34.9197, -76.9, 135.49, 2738, 61, 7, "14L", "32R"],
    ["Oceana Naval Air Station", "KNTU", 36.8055, -76.0499, 42.07, 3648, 61, 5.5, "05R", "23L"],
    ["Wallops", "KWAL", 37.9271, -75.4709, 32.13, 2661, 46, 10, "04", "22"],
    ["Dover", "KDOV", 39.1393, -75.4861, 125.75, 3932, 46, 7, "14", "32"],
    ["Atlantic City", "KACY", 39.4643, -74.591, 117.99, 3051, 46, 21, "13", "31"],
    ["Gabreski", "KFOK", 40.8362, -72.639, 42.39, 2752, 46, 17.5, "06", "24"],
    ["Cape Cod", "KFMH", 41.6673, -70.5388, 127.35, 2892, 46, 37, "14", "32"],
    ["Pease", "KPSM", 43.0913, -70.8341, 149.21, 3453, 46, 28, "16", "34"],
    ["Halifax", "CYHZ", 44.8686, -63.525, 34.99, 2673, 61, 136, "05", "23"],
    ["St John's", "CYYT", 47.6233, -52.7733, 85.81, 2593, 61, 136.5, "10", "28"],
    ["Gander", "CYQX", 48.9208, -54.5683, 10.94, 3126, 61, 133.5, "03", "21"],
    ["Goose Bay", "CYYR", 53.3039, -60.4481, 54.77, 3377, 64, 48, "08", "26"],
    ["Bermuda", "TXKF", 32.3667, -64.6941, 101.45, 2958, 46, 5, "12", "30"],
  ] as const
).map(([name, icao, lat, lon, rwy, len, wide, elev, a, b]) => ({
  body: "earth",
  name,
  lat,
  lon,
  runway: true,
  rwy,
  icao,
  elev,
  len,
  hw: wide / 2,
  des: [a, b],
}));
/** Where a launch abandoned after one turn of the Earth comes down in New Mexico: Holloman's runway, 30 km from the dry lake of White Sands
 *  the Shuttle had for it (Northrup Strip, STS-3's: its tracks are in no runway data) — OurAirports' threshold (assets/runways/v1). */
export const WHITE_SANDS: Site = {
  body: "earth",
  name: "White Sands, Holloman Air Force Base",
  lat: 32.8462,
  lon: -106.125,
  runway: true,
  rwy: 79.6,
  icao: "KHMN",
  elev: 1241,
  len: 3997,
  hw: 23,
  des: ["07", "25"],
};
/** the runways that turn may end on */
export const ONCE_SITES: readonly Site[] = [KENNEDY, WHITE_SANDS, SITES[1]!];
/** A site by the name a save gives it. */
export const siteNamed = (name: string): Site | null =>
  [...SITES, ...TAL_SITES, ...ECAL_SITES, WHITE_SANDS].find((s) => s.name === name) ?? null;

export const sitesOf = (body: string) => SITES.filter((s) => s.body === body);

/** A site's unit direction on its body's own axes. */
export function siteDir(s: { lat: number; lon: number }): [number, number, number] {
  const D = Math.PI / 180;
  return [Math.cos(s.lat * D) * Math.cos(s.lon * D), Math.cos(s.lat * D) * Math.sin(s.lon * D), Math.sin(s.lat * D)];
}

/**
 * How a point of the Earth is graded by a runway (geodetic unit direction on the Earth's own axes):
 * - `flat`, 0…1: the drawn detail taken off — from 3 km before each runway's threshold (its approach's
 *   clear zone: no procedural hill under the final) to 3 km past its far end, 280 m either side of its axis
 *   (the strip, the taxiway, the apron, the buildings) — faded to none 60 m further across and 300 m further
 *   along;
 * - `level`, 0…1: the relief itself brought to the runway's level `elev` — the strip, 300 m past either end,
 *   its airfield 320 m either side —, eased back to the relief over 600 m along and 300 m across (an
 *   embankment, a cutting: a few per cent). The real relief under an airfield carries its trees and roofs,
 *   and slopes: a runway on it was not flat — the gear met bumps of metres (Le Bourget's strip read 36 to
 *   52 m, Tanegashima's 1 to 40).
 */
export interface RunwayFrame {
  site: Site;
  /** its threshold's geodetic unit direction, the landing direction and its right (unit tangents) */
  p: [number, number, number];
  along: [number, number, number];
  across: [number, number, number];
  /** threshold on the WGS84 surface, body-fixed metres */
  origin: [number, number, number];
  /** its level [m above the sea] (Site.elev; a world runway's: the median of the relief under it, measured) */
  elev: number;
  /** its length [m] (threshold to threshold) and half its width [m] */
  len: number;
  halfWidth: number;
  /** the shader's flags beyond the landing end (trace.wgsl runwayFlags): its surface's class << 1 (0 paved, 1 grass,
   *  2 dirt, 4 snow), 16 a world runway (OurAirports: no made-up taxiway, apron, terminal), 32 lit */
  flags: number;
  /** a world runway (src/world/runways3d.ts — PLAN-RADAR-AAA RD13): its airfield's code; its level being measured
   *  (left out of the grading meanwhile: the relief under it read bare) */
  world?: {
    field: string;
    measuring: boolean;
    measured?: number /** its published height [m over the sea] (world/runways3d.ts) */;
    published?: number;
  };
}
/** A runway as drawn [m] (trace.wgsl: runwayShade): the graded strip's paved middle, 4.5 km from its threshold. */
export const RUNWAY_LENGTH = 4500;
export const RUNWAY_HALF_WIDTH = 30;
/** A runway's frame from its threshold's place and landing heading (its site's), its length, half width, flags. */
export function runwayFrame(s: Site, len = RUNWAY_LENGTH, halfWidth = RUNWAY_HALF_WIDTH, flags = 0): RunwayFrame {
  const D = Math.PI / 180;
  const la = s.lat * D,
    lo = s.lon * D;
  const p: [number, number, number] = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  const north: [number, number, number] = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const east: [number, number, number] = [-Math.sin(lo), Math.cos(lo), 0];
  const h = (s.rwy ?? 0) * D;
  const along = north.map((n, i) => n * Math.cos(h) + east[i]! * Math.sin(h)) as [number, number, number];
  const across = north.map((n, i) => -n * Math.sin(h) + east[i]! * Math.cos(h)) as [number, number, number];
  return { site: s, p, along, across, origin: geodeticToCart(WGS84_A, WGS84_F, la, lo, 0), elev: s.elev ?? 0, len, halfWidth, flags };
}
/** A runway's designation as written on it and spoken: its published one when known, else its heading's tens (2 digits). */
export function runwayDesignation(s: { rwy?: number; des?: readonly string[] }): string {
  return s.des?.[0] ?? String(Math.round(((((s.rwy ?? 0) % 360) + 360) % 360) / 10) % 36 || 36).padStart(2, "0");
}
/** The game's own runways (the eight sites — their lights, ILS, procedures, buildings): fixed. */
// (their own length and width; real airfields — 16: no made-up taxiway, apron, terminal or windsock, their scenery's buildings
// instead, the relief levelled under the strip alone —, lit — 32)
const SITE_RUNWAYS: RunwayFrame[] = SITES.filter((s) => s.body === "earth" && s.runway).map((s) =>
  runwayFrame(s, s.len ?? RUNWAY_LENGTH, s.hw ?? RUNWAY_HALF_WIDTH, 16 | 32),
);
/** The Earth's runways graded and drawn: the sites', then the world's near the eye (setWorldRunways). */
export const EARTH_RUNWAYS: RunwayFrame[] = [...SITE_RUNWAYS];
/** The launch pads' ground (src/launch/sites.ts — PLAN-NAVETTE N5): levelled as a runway's strip is, by the same calculation for the
 *  gear, the scenery and the drawn ground, to the marsh's own level — the mound, its ramps and its flame trench are the pad's mesh, the
 *  relief's own mound under it taken off. No runway: not among EARTH_RUNWAYS (nothing lands there, nothing is painted or lit). */
export const PAD_GRADES: readonly RunwayFrame[] = LAUNCH_SITES.map((p) =>
  runwayFrame(
    { body: "earth", name: p.name, lat: p.lat - PAD_STRIP.south / 110_840, lon: p.lon, rwy: 0, elev: p.ground, icao: "KTTS" },
    PAD_STRIP.length,
    PAD_STRIP.half,
    16 | PAD_FLAG,
  ),
);
/** A place as it was at a visit's date (SOHO's pad — controller/soho-pad.ts): its ground levelled while the view is there, as a pad's; nothing of
 *  today's on it (renderer.ts sceneryExclusions). */
let visitGround: RunwayFrame | null = null;
export const visitGroundNow = () => visitGround;
export function setVisitGround(
  g: { name: string; lat: number; lon: number; heading: number; elev: number; length: number; halfWidth: number; flags: number } | null,
) {
  const old = visitGround;
  visitGround = g
    ? runwayFrame({ body: "earth", name: g.name, lat: g.lat, lon: g.lon, rwy: g.heading, elev: g.elev }, g.length, g.halfWidth, g.flags)
    : null;
  runwaysRev++;
  // (the scenes about it made again: their feet on the ground it has now)
  const f = visitGround ?? old;
  if (f) runwayLevelsMoved(f, old ? f.elev : f.elev - 5, visitGround ? f.elev : f.elev - 5);
}
/** All that grades the Earth's ground: the runways and the launch pads. */
export const gradedGrounds = (): readonly RunwayFrame[] => [...EARTH_RUNWAYS, ...PAD_GRADES, ...(visitGround ? [visitGround] : [])];
/** The world's runways near the eye (src/world/runways3d.ts — PLAN-RADAR-AAA RD13) put after the sites'. */
export function setWorldRunways(frames: RunwayFrame[]) {
  EARTH_RUNWAYS.length = SITE_RUNWAYS.length;
  EARTH_RUNWAYS.push(...frames);
  runwaysRev++;
}
/** EARTH_RUNWAYS' revision (setWorldRunways): the near lists rebuilt after it */
let runwaysRev = 0;
/** (3 Dec 2026) the world runways' levels' revision: bumped when one moved (world/runways3d.ts, measured again as the relief came) —
 *  a near scene graded its trees and buildings by the level it had when asked: Toulon-Hyères's trees left ~14 m in the air, over a
 *  runway first measured on the coarse relief (14.6 m) then on the fine one (0.5 m), promo-runway runs 4–5. The scene's key keeps it. */
let levelsRev = 0;
export const runwayLevelsRev = () => levelsRev;
/** (RV8, 5 Dec 2026) the last moves of the world runways' levels: which runway, from and to [m], at which revision — a scene asks
 *  again only for those that grade its own ground (scenery.ts levelsGen): over Paris a film's first full scene, 20 s of work, was made
 *  twice because a level moved somewhere within 25 km of the eye (studio-rv8, 5 Dec 2026) */
const levelMoves: { rev: number; frame: RunwayFrame; from: number; to: number }[] = [];
export function runwayLevelsMoved(frame?: RunwayFrame, from = 0, to = 0) {
  levelsRev++;
  if (!frame) return;
  levelMoves.push({ rev: levelsRev, frame, from, to });
  if (levelMoves.length > 64) levelMoves.shift();
}
/** The levels' moves after revision `rev` (none told for a move made without its runway: every scene asks again for it). */
export function runwayLevelMovesSince(rev: number): { rev: number; frame: RunwayFrame | null; from: number; to: number }[] {
  const out: { rev: number; frame: RunwayFrame | null; from: number; to: number }[] = levelMoves.filter((m) => m.rev > rev);
  // (a revision without its move kept — older than the 64 kept, or bumped without a runway —: an unknown move)
  if (levelsRev - rev > out.length) out.push({ rev: levelsRev, frame: null, from: 0, to: 0 });
  return out;
}
// (the runways a graded point can be near — those within their cut and NEAR_CELL of a cell's centre —, the list rebuilt when a
// point is asked more than NEAR_CELL / 2 from it on any axis or the runways change: the relief's samples ask runwayGrade
// hundreds of times a frame about one place, ~60 % of the relief's time spent on the far runways' tests — T8c)
const NEAR_CELL = 8000;
let nearAt: [number, number, number] = [Number.NaN, 0, 0];
let nearRev = -1;
let nearList: RunwayFrame[] = [];
function runwaysNear(p: [number, number, number]): RunwayFrame[] {
  if (
    nearRev !== runwaysRev ||
    !(
      Math.abs(p[0] - nearAt[0]) <= NEAR_CELL / 2 &&
      Math.abs(p[1] - nearAt[1]) <= NEAR_CELL / 2 &&
      Math.abs(p[2] - nearAt[2]) <= NEAR_CELL / 2
    )
  ) {
    nearAt = [p[0], p[1], p[2]];
    nearRev = runwaysRev;
    // (a point within NEAR_CELL / 2 of the centre on each axis is within 0.87 NEAR_CELL of it: a runway in its cut of
    // the point is within its cut and NEAR_CELL of the centre)
    nearList = gradedGrounds().filter(
      (r) => Math.hypot(p[0] - r.origin[0], p[1] - r.origin[1], p[2] - r.origin[2]) <= r.len + GRADE_REACH + NEAR_CELL,
    );
  }
  return nearList;
}
/**
 * A ground point [m, body-fixed] on a runway's pavement or its shoulders (45 m either side of its axis, 60 m past
 * its ends): nothing grows there — the grass round it does (an airfield's).
 */
export function runwayPaved(q: [number, number, number]): boolean {
  for (const r of EARTH_RUNWAYS) {
    const d: [number, number, number] = [q[0] - r.origin[0], q[1] - r.origin[1], q[2] - r.origin[2]];
    if (Math.abs(d[0]) > 6000 || Math.abs(d[1]) > 6000 || Math.abs(d[2]) > 6000) continue;
    const a = d[0] * r.along[0] + d[1] * r.along[1] + d[2] * r.along[2];
    const c = d[0] * r.across[0] + d[1] * r.across[1] + d[2] * r.across[2];
    if (a > -60 && a < r.len + 60 && Math.abs(c) < r.halfWidth + 15) return true;
  }
  return false;
}
export { type Grade, RUNWAY_GRADE } from "./runway-grade";
/** How the ground is graded at a geodetic unit direction by the runways near it (runway-grade.ts gradeAt: flat, level, elev, cut). */
export function runwayGrade(q: [number, number, number]): Grade {
  const point = geodeticToCart(WGS84_A, WGS84_F, Math.atan2(q[2], Math.hypot(q[0], q[1])), Math.atan2(q[1], q[0]), 0);
  return gradeAt(point, runwaysNear(point));
}
/** How much of a point the drawn detail is taken off (runwayGrade's flat). */
export const runwayWeight = (q: [number, number, number]): number => runwayGrade(q).flat;

/**
 * A runway's other end (PLAN-METEO W4): its far threshold — the strip drawn RUNWAY_LENGTH along its heading
 * from the site's (sites' frames: the Earth's ellipsoid; another world's sphere) —, landed the other way:
 * the heading there back down the strip. The same name: the same runway.
 */
export function reciprocal(s: Site): Site {
  if (s.rwy === undefined) return s;
  const D = Math.PI / 180;
  const earth = s.body === "earth";
  const la = s.lat * D,
    lo = s.lon * D;
  const north: [number, number, number] = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const east: [number, number, number] = [-Math.sin(lo), Math.cos(lo), 0];
  const h = s.rwy * D;
  const along = north.map((n, i) => n * Math.cos(h) + east[i]! * Math.sin(h)) as [number, number, number];
  // (another world: a unit sphere, the strip's length in its radii — its own radius unknown here: the far
  // end at the same angle as on the Earth's, the heading's turn over 4.5 km negligible there too)
  const R = earth ? 1 : WGS84_A;
  const A = earth ? geodeticToCart(WGS84_A, WGS84_F, la, lo, 0) : geodeticToCart(R, 0, la, lo, 0);
  const B = A.map((v, i) => v + along[i]! * (s.len ?? RUNWAY_LENGTH)) as [number, number, number];
  const g = earth ? cartToGeodetic(WGS84_A, WGS84_F, B) : cartToGeodetic(R, 0, B);
  // (the heading back: the strip's direction at the far end, on its own north and east)
  const nB = [-Math.sin(g.lat) * Math.cos(g.lon), -Math.sin(g.lat) * Math.sin(g.lon), Math.cos(g.lat)];
  const eB = [-Math.sin(g.lon), Math.cos(g.lon), 0];
  const back = along.map((x) => -x);
  const hd =
    Math.atan2(back[0]! * eB[0]! + back[1]! * eB[1]! + back[2]! * eB[2]!, back[0]! * nB[0]! + back[1]! * nB[1]! + back[2]! * nB[2]!) / D;
  return {
    ...s,
    lat: g.lat / D,
    lon: g.lon / D,
    rwy: ((hd % 360) + 360) % 360,
    reverse: !s.reverse,
    des: s.des ? [s.des[1], s.des[0]] : undefined,
  };
}

/**
 * The end a runway is landed at with the wind from `from` [°, null: none chosen — the fair weather's, the
 * published end as before] at `u10` [m/s]: into it — the other end once the published one would have
 * more than half a metre a second of tail wind (calm: the published one).
 */
export function intoWind(s: Site, from: number | null, u10: number): Site {
  if (!s.runway || s.rwy === undefined || from === null || s.body !== "earth") return s;
  const head = u10 * Math.cos(((from - s.rwy) * Math.PI) / 180);
  return head < -0.5 ? reciprocal(s) : s;
}

/** The wind on a runway's heading: along it (> 0: head wind) and across it (> 0: from the right) [m/s]. */
export function runwayWind(rwy: number, from: number, u10: number): { head: number; cross: number } {
  const a = ((from - rwy) * Math.PI) / 180;
  return { head: u10 * Math.cos(a), cross: u10 * Math.sin(a) };
}

/**
 * The end of a runway landed at now (PLAN-METEO W4): into the weather's wind there — the player's preset,
 * the day's draw, the airfield's report —; in fair weather the published end, as before (the flights flown
 * before, the same). `site` either end: the same runway by its name.
 */
export function landingEnd(
  site: Site,
  s: { weather: WeatherPreset; wind: WindLevel },
  days: number,
  real: WeatherState | null = null,
): Site {
  if (!site.runway || site.body !== "earth") return site;
  const base = site.reverse ? (SITES.find((x) => x.name === site.name && x.body === site.body) ?? reciprocal(site)) : site;
  if (s.weather === "fair") return base;
  const w = weatherAt(s, base, days, real);
  return intoWind(base, windFromAt(w, base, days), w.wind.u10);
}
