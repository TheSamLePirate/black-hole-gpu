// PLAN-PONT-ROUTES-AAA B3 (24 Nov 2026) — a small catalogue of famous bridges, their structures drawn by bridge-notable.ts over the
// deck the scene builds (scenery-worker.ts). Neither source names a structure (OpenMapTiles' transportation has no bridge:structure,
// the BD TOPO none), so the figures are the references' — each cited —, kept to what they give:
//  - spans, heights, widths, clearances: Wikipedia's articles (their infoboxes and text) and Structurae, as fetched on 24 Nov 2026;
//    a figure one source gives and another contradicts is noted where it is used;
//  - the towers' places: NO source publishes them. They are DERIVED — from OpenStreetMap's deck geometry (its pylon vertices, its
//    anchorage nodes) or from the bridge's centre and its bearing with its main span — to about ±20–50 m, not checked against imagery:
//    the e2e's views judge them. The ends (anchorages, abutments) derived from the towers and the side spans the same way.
//  - the cables' and suspenders' diameters and spacings: commonly cited figures, not in the pages fetched (an order of size: their
//    pixel's coverage is what the eye sees of them);
//  - heights are over the mean sea level (the scene adds the geoid's N): a tower « above the water » taken as over the MSL — the high
//    tide's metre or two within the sources' own spread.
// Not catalogued: the Øresund's cable-stayed span (its pylons' places unknown), the San Francisco–Oakland Bay Bridge (centres only),
// Tower Bridge (a bascule's family the structures here do not draw).
//
// Map data © OpenStreetMap contributors (ODbL) — the derived places; figures © their sources.

import { BridgePaint, type NotableBridge } from "./bridge-notable";

export const NOTABLE_BRIDGES: NotableBridge[] = [
  {
    id: "golden-gate",
    name: "Golden Gate Bridge",
    family: "suspension",
    // (the towers derived from OSM way 537838948's deck axis about Wikipedia's centre 37.81972 N, −122.47861 ± 640 m; the anchorages the
    // side spans out — 343 m each, 1 125 ft: widely cited, not in the pages fetched)
    towers: [
      { lat: 37.81399, lon: -122.47794 },
      { lat: 37.82545, lon: -122.47928 },
    ],
    ends: [
      { lat: 37.81092, lon: -122.47758 },
      { lat: 37.82852, lon: -122.47964 },
    ],
    // (clearance 67.1 m at high tide under the truss 7.6 m deep: the roadway's crest ~77 m; OSM's deck `ele` 62.7–81.3 m)
    deckEnds: [64, 64],
    deckCrest: 77,
    deckWidth: 27.4,
    girderDepth: 7.6,
    truss: true,
    towerTop: 227,
    towerShape: "portal",
    legFoot: [16.5, 10],
    legTop: [9.5, 6],
    legOffset: 14.6,
    struts: [32, 68, 104, 142],
    cableDiameter: 0.92,
    suspenderSpacing: 15.24,
    // (two ropes of 2 11/16 in — 68 mm — a point, drawn as one of their width. Two: worked out, not read — goldengate.org gives 250 pairs,
    // 500 lines, one point every 50 ft; two cables over 1 966 m have 258 points)
    suspenderDiameter: 0.136,
    towerPaint: BridgePaint.InternationalOrange,
    cablePaint: BridgePaint.InternationalOrange,
    girderPaint: BridgePaint.InternationalOrange,
    sources: [
      "https://en.wikipedia.org/wiki/Golden_Gate_Bridge (main span 1 280 m, towers 227 m above the water, clearance 67.1 m, width 27.4 m, International Orange)",
      "https://www.openstreetmap.org/way/537838948 (deck axis — the towers derived)",
      "https://www.goldengate.org/bridge/history-research/statistics-data/design-construction-stats/ (250 pairs of suspender ropes, 2-11/16 in, 50 ft apart)",
    ],
  },
  {
    id: "pont-de-normandie",
    name: "Pont de Normandie",
    family: "cable-stayed",
    // (its pylons where OSM way 440837974's deck outline has its vertex pairs, 856 m apart — the main span; its ends where OpenStreetMap's
    // deck — the A29's two carriageways, 2 149 m: the infobox's 2 141 m — starts and stops, on that axis. 20 Dec 2026: they were
    // Wikipedia's centre ± 1 070 m, 88 and 98 m south of those: the deck set down on the marsh 97 m short of its north end, the BD
    // TOPO's last 80 m of the viaduct over the Canal de Tancarville standing on from there as a hump 11 m high at 27 % — e2e
    // bridges-joints)
    towers: [
      { lat: 49.42841, lon: 0.27457 },
      { lat: 49.43611, lon: 0.27349 },
    ],
    ends: [
      { lat: 49.423462, lon: 0.275259 },
      { lat: 49.442724, lon: 0.272568 },
    ],
    // (its ends on the banks' ground; its crest the deck's 59 m over the Seine — Structurae; Wikipedia's clearance 52 m — within the
    // drivable deck's grade the scene allows: lower where it cannot climb so far)
    deckEnds: [Number.NaN, Number.NaN],
    deckCrest: 59,
    deckWidth: 23.6,
    girderDepth: 3,
    truss: false,
    // (214.77 m in all, 155.70 m over the deck — Structurae)
    towerTop: 214.8,
    towerShape: "inverted-y",
    legFoot: [12, 8],
    legTop: [7, 5],
    legOffset: 13,
    towerRoomM: [30, 12],
    stays: "semi-harp",
    // (184 stays — Structurae —: 23 a side in each of two planes, two pylons)
    staysPerSide: 23,
    stayPlanes: 2,
    stayDiameter: 0.2,
    towerPaint: BridgePaint.Concrete,
    cablePaint: BridgePaint.White,
    girderPaint: BridgePaint.Concrete,
    sources: [
      "https://en.wikipedia.org/wiki/Pont_de_Normandie (main span 856 m, width 23.6 m, inverted-Y pylons, length 2 141.25 m)",
      "https://structurae.net/fr/ouvrages/pont-de-normandie (pylons 214.77 m, 155.70 m above the deck; semi-harp, 184 stays)",
      "https://www.openstreetmap.org/way/440837974 (deck outline — the pylons derived)",
    ],
  },
  {
    id: "pont-de-tancarville",
    name: "Pont de Tancarville",
    family: "suspension",
    // (OSM way 568546496's outline vertex pairs 622 m apart, scaled to the 608 m main span about their middle; anchorages 176 m out —
    // Structurae's side spans. 20 Dec 2026: all four moved 2.3–3.7 m across onto OpenStreetMap's roadway, its bridge's ends' line —
    // the road beyond each end ran into the anchorage's housing, 7 m high, along its edge — e2e bridges-joints)
    towers: [
      { lat: 49.470333, lon: 0.467121 },
      { lat: 49.474887, lon: 0.462448 },
    ],
    ends: [
      { lat: 49.469022, lon: 0.468467 },
      { lat: 49.476198, lon: 0.461102 },
    ],
    // (clearance 50.85 m — Structurae; 50 m — Wikipedia)
    deckEnds: [45, 47],
    deckCrest: 54,
    deckWidth: 12.5,
    girderDepth: 3,
    truss: true,
    towerTop: 123,
    towerShape: "portal",
    legFoot: [8, 6],
    legTop: [5, 4],
    legOffset: 7.5,
    struts: [28, 66],
    cableDiameter: 0.6,
    suspenderSpacing: 12,
    suspenderDiameter: 0.06,
    towerPaint: BridgePaint.Concrete,
    cablePaint: BridgePaint.DarkSteel,
    girderPaint: BridgePaint.Silver,
    sources: [
      "https://en.wikipedia.org/wiki/Pont_de_Tancarville (main span 608 m, width 12.5 m)",
      "https://structurae.net/fr/ouvrages/pont-de-tancarville (side spans 176 m, pylons 123 m, clearance 50.85 m)",
      "https://www.openstreetmap.org/way/568546496 (deck outline — the towers derived, weakly)",
    ],
  },
  {
    id: "viaduc-de-millau",
    name: "Viaduc de Millau",
    family: "cable-stayed",
    // (its seven piers derived along OSM way 440836275's curved outline at 204 + 342 (k − 1) m from its south end; its ends 204 m past
    // the first and the last — 2 460 m in all)
    towers: [
      { lat: 44.0709, lon: 3.0241 },
      { lat: 44.0739, lon: 3.0237 },
      { lat: 44.077, lon: 3.0229 },
      { lat: 44.08, lon: 3.0224 },
      { lat: 44.0831, lon: 3.022 },
      { lat: 44.0861, lon: 3.0216 },
      { lat: 44.0891, lon: 3.0213 },
    ],
    ends: [
      { lat: 44.06907, lon: 3.02434 },
      { lat: 44.09093, lon: 3.02112 },
    ],
    // (its deck from one plateau to the other — their ground —, straight between; 270 m over the Tarn on average)
    deckEnds: [Number.NaN, Number.NaN],
    deckCrest: Number.NaN,
    deckWidth: 32,
    girderDepth: 4.2,
    truss: false,
    towerTop: 0,
    // (the masts 87 m over the deck — Wikipedia)
    towerAboveDeck: 87,
    towerShape: "pier-mast",
    legFoot: [17, 9],
    legTop: [10, 4],
    legOffset: 5,
    towerRoomM: [30, 12],
    stays: "semi-fan",
    // (« 11 pairs of stays » a mast, in one central plane — Wikipedia)
    staysPerSide: 11,
    stayPlanes: 1,
    stayDiameter: 0.25,
    stayReach: 150,
    towerPaint: BridgePaint.White,
    pierPaint: BridgePaint.Concrete,
    cablePaint: BridgePaint.White,
    girderPaint: BridgePaint.Silver,
    sources: [
      "https://en.wikipedia.org/wiki/Millau_Viaduct (2 460 m, spans 204 + 6 × 342 + 204 m, 7 piers, masts 87 m, width 32.05 m)",
      "https://www.openstreetmap.org/way/440836275 (deck outline — the piers derived)",
    ],
  },
  {
    id: "brooklyn-bridge",
    name: "Brooklyn Bridge",
    family: "suspension",
    // (the towers Wikipedia's centre 40.7057 N, −73.9964 ± 243 m along OSM way 46177152's bearing ~316°; the anchorages 283 m out — 930
    // ft side spans, a search summary's, not checked. 20 Dec 2026: all four moved 7.5 m across, onto the middle of OpenMapTiles' two
    // carriageways — 16 m apart, either side of the promenade —: the centre's axis ran 7.5 m south-west of it, the north-east roadway
    // off its deck, into the Manhattan anchorage's housing — e2e bridges-joints)
    towers: [
      { lat: 40.707277, lon: -73.998336 },
      { lat: 40.704117, lon: -73.994376 },
    ],
    ends: [
      { lat: 40.709117, lon: -74.000646 },
      { lat: 40.702277, lon: -73.992066 },
    ],
    // (clearance 38.7 m above the mean high water; towers 82.9 m — the infobox — or 84.8 m — the text)
    deckEnds: [30, 30],
    deckCrest: 43,
    deckWidth: 25.9,
    girderDepth: 4,
    truss: true,
    towerTop: 84,
    towerShape: "gothic",
    legFoot: [16, 12],
    legTop: [12, 9],
    legOffset: 10,
    struts: [28],
    cableDiameter: 0.4,
    suspenderSpacing: 7.6,
    suspenderDiameter: 0.05,
    towerPaint: BridgePaint.Granite,
    cablePaint: BridgePaint.Ochre,
    girderPaint: BridgePaint.Ochre,
    sources: [
      "https://en.wikipedia.org/wiki/Brooklyn_Bridge (main span 486.3 m, towers 82.9/84.8 m, clearance 38.7 m, width 25.9 m)",
      "https://www.openstreetmap.org/way/46177152 (roadway bearing — the towers derived)",
    ],
  },
  {
    id: "akashi-kaikyo",
    name: "Akashi Kaikyō Bridge",
    family: "suspension",
    // (its anchorages OSM way 400448368's end nodes, 3 952 m apart — 3 911 m stated —; its towers their middle ± 995.5 m along them)
    towers: [
      { lat: 34.60955, lon: 135.01478 },
      { lat: 34.62417, lon: 135.02736 },
    ],
    ends: [
      { lat: 34.60235, lon: 135.0086 },
      { lat: 34.63137, lon: 135.03353 },
    ],
    // (clearance 65 m under its truss, ~14 m deep; the anchorages' deck height an assumption)
    deckEnds: [50, 50],
    deckCrest: 80,
    deckWidth: 35.5,
    girderDepth: 14,
    truss: true,
    towerTop: 282.8,
    towerShape: "portal",
    legFoot: [14, 10],
    legTop: [9, 7],
    legOffset: 17,
    towerRoomM: [30, 12],
    struts: [40, 90, 140, 190],
    cableDiameter: 1.12,
    suspenderSpacing: 14.2,
    suspenderDiameter: 0.09,
    towerPaint: BridgePaint.GreyGreen,
    cablePaint: BridgePaint.GreyGreen,
    girderPaint: BridgePaint.GreyGreen,
    sources: [
      "https://en.wikipedia.org/wiki/Akashi_Kaiky%C5%8D_Bridge (main span 1 991 m, side spans 960 m, towers 282.8 m above sea level, clearance 65 m, width 35.5 m)",
      "https://www.openstreetmap.org/way/400448368 (anchorage nodes — the towers derived)",
    ],
  },
  // ---- Luxembourg City iconic viaducts (PLAN-LUXEMBOURG-AAA LU-6; OSM centerlines + ACT 2024 LiDAR MNT/MNS COG verified) ----
  {
    id: "pont-grande-duchesse-charlotte",
    name: "Pont Grande-Duchesse Charlotte (Pont Rouge)",
    family: "viaduct",
    // Exact OSM centerline (Limpertsberg/Glacis -> Kirchberg, 356 m, bearing 77° ENE)
    ends: [
      { lat: 49.61742, lon: 6.12935 },
      { lat: 49.61812, lon: 6.13417 },
    ],
    // Main strut-frame span ~234 m along the 356 m axis
    towers: [
      { lat: 49.61754, lon: 6.13017 },
      { lat: 49.618, lon: 6.13335 },
    ],
    deckEnds: [312.2, 309.5],
    deckCrest: 310.7,
    // (3 Dec 2026: the ACT's LOD3 survey — its roadway straight from 312.2 to 309.6 m, 28.5 m between its screens; the crest's
    // parabola put the deck 0.5 m under it at the quarters)
    deckProfile: [
      [3, 312.2],
      [351, 309.6],
    ],
    deckWidth: 28,
    girderDepth: 4.5,
    truss: false,
    towerTop: 311,
    towerShape: "pier",
    legFoot: [5.5, 3.8],
    legTop: [4.5, 3.2],
    legOffset: 9.5,
    arch: { spanStart: 0.16, spanEnd: 0.84, rise: 38, thickness: 3.4, count: 1, struts: true },
    towerPaint: BridgePaint.InternationalOrange,
    pierPaint: BridgePaint.InternationalOrange,
    cablePaint: BridgePaint.InternationalOrange,
    girderPaint: BridgePaint.InternationalOrange,
    sources: [
      "OSM centerline verified 2026-12-03 (49.61742, 6.12935 -> 49.61812, 6.13417, 356 m)",
      "ACT LiDAR 2024 MNT/MNS COG verified 2026-12-03 (deck MSL 312.2 / 310.7 / 309.5 m; Alzette floor 243.7 m)",
      "ACT LOD3 bridges 2019 (CityGML, CC0), 3 Dec 2026: drawn from its mesh (scripts/build-lux-bridges.ts); its deck 0.02 m off this axis, 28.5 m wide, 312.2 -> 309.6 m",
    ],
  },
  {
    id: "pont-adolphe",
    name: "Pont Adolphe",
    family: "viaduct",
    // Exact OSM centerline (Gare/Bourbon -> Ville Haute, 155 m, bearing 331° NNW)
    ends: [
      { lat: 49.60785, lon: 6.12744 },
      { lat: 49.60907, lon: 6.1264 },
    ],
    towers: [
      { lat: 49.60812, lon: 6.12721 },
      { lat: 49.6088, lon: 6.12663 },
    ],
    deckEnds: [295.2, 295.7],
    deckCrest: 296.0,
    deckWidth: 18.7,
    girderDepth: 4.2,
    truss: false,
    towerTop: 295.5,
    towerShape: "pier",
    legFoot: [8, 14],
    legTop: [7, 14],
    legOffset: 0,
    // Iconic 84.65 m granite masonry arch across the Pétrusse valley
    arch: { spanStart: 0.22, spanEnd: 0.78, rise: 32, thickness: 3.0, count: 1 },
    towerPaint: BridgePaint.Granite,
    pierPaint: BridgePaint.Granite,
    cablePaint: BridgePaint.Granite,
    girderPaint: BridgePaint.Granite,
    sources: [
      "OSM centerline verified 2026-12-03 (49.60785, 6.12744 -> 49.60907, 6.12640, 155 m, main arch 84.65 m)",
      "ACT LiDAR 2024 MNT/MNS COG verified 2026-12-03 (deck MSL 295.2 / 296.0 / 295.7 m; Pétrusse floor 252.1 m)",
      "ACT LOD3 bridges 2019 (CityGML, CC0), 3 Dec 2026: drawn from its mesh (scripts/build-lux-bridges.ts) — twin arches, side arches, arcades, balustrades, the cycle footbridge; its structure centred 0.26 m off this axis (no roadway in the survey: the deck here is drawn)",
    ],
  },
  {
    id: "viaduc-petrusse-passerelle",
    name: "Viaduc de la Pétrusse (Passerelle)",
    family: "viaduct",
    // OSM centerline (Pont Viaduc, 196 m main masonry viaduct over the Pétrusse, N-S) moved 4.47 m east onto the ACT's LOD3 deck
    // (3 Dec 2026: the OSM line ran along its western carriageway)
    ends: [
      { lat: 49.60499, lon: 6.13363 },
      { lat: 49.60675, lon: 6.13362 },
    ],
    towers: [
      { lat: 49.60543, lon: 6.13363 },
      { lat: 49.60587, lon: 6.13362 },
      { lat: 49.60631, lon: 6.13362 },
    ],
    deckEnds: [287.4, 290.0],
    deckCrest: 288.5,
    // (the ACT's LOD3 roadway: level over its first 45 m, then rising to 290.1 m — the crest's parabola was 0.6 m over it there)
    deckProfile: [
      [3, 287.5],
      [27, 287.5],
      [45, 287.6],
      [69, 288.0],
      [93, 288.3],
      [123, 288.9],
      [147, 289.2],
      [171, 289.8],
      [183, 290.1],
    ],
    deckWidth: 15,
    girderDepth: 3.2,
    truss: false,
    towerTop: 288.5,
    towerShape: "pier",
    legFoot: [4.2, 11],
    legTop: [3.4, 10],
    legOffset: 0,
    // Multi-arch granite masonry arcade across the Pétrusse valley
    arch: { spanStart: 0.04, spanEnd: 0.96, rise: 11, thickness: 1.8, count: 10 },
    towerPaint: BridgePaint.Granite,
    pierPaint: BridgePaint.Granite,
    cablePaint: BridgePaint.Granite,
    girderPaint: BridgePaint.Granite,
    sources: [
      "OSM centerline verified 2026-12-03 (Pont Viaduc 49.60499, 6.13357 -> 49.60675, 6.13356, 196 m)",
      "ACT LiDAR 2024 MNT/MNS COG verified 2026-12-03 (deck MSL 287.4 / 288.5 / 290.0 m; Pétrusse floor 251.6 m)",
      "ACT LOD3 bridges 2019 (CityGML, CC0), 3 Dec 2026: drawn from its mesh (scripts/build-lux-bridges.ts); its deck 4.47 m east of the OSM line, 15.1 m wide, the profile above",
    ],
  },
];

/** a place [°] in a famous bridge's plan frame: `s` along its axis from its first end, `d` off it [m], `L` its length — or null (ends
 *  too close) */
function alongNotable(nb: NotableBridge, lat: number, lon: number): { s: number; d: number; L: number; dir: [number, number] } | null {
  // (LU-V V2: along its axis's chords — its ends through its towers, a curved viaduct's centre line —, the nearest chord's; the
  // first and last carried on past the ends)
  const D = Math.PI / 180;
  const nodes = [nb.ends[0], ...nb.towers, nb.ends[1]];
  const a0 = nodes[0]!;
  const k = 111_320 * Math.cos(a0.lat * D);
  const px = (lon - a0.lon) * k,
    py = (lat - a0.lat) * 111_320;
  let acc = 0,
    best: { s: number; d: number; dir: [number, number] } | null = null;
  for (let i = 1; i < nodes.length; i++) {
    const ax = (nodes[i - 1]!.lon - a0.lon) * k,
      ay = (nodes[i - 1]!.lat - a0.lat) * 111_320,
      bx = (nodes[i]!.lon - a0.lon) * k,
      by = (nodes[i]!.lat - a0.lat) * 111_320;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-6) continue;
    const ux = (bx - ax) / len,
      uy = (by - ay) / len;
    let t = (px - ax) * ux + (py - ay) * uy;
    if (i > 1) t = Math.max(0, t);
    if (i < nodes.length - 1) t = Math.min(len, t);
    // (a straight axis — one chord, carried on both ways —: the distance across it, as before)
    const dd = Math.hypot(px - (ax + ux * t), py - (ay + uy * t));
    if (!best || dd < best.d) best = { s: acc + t, d: dd, dir: [ux, uy] };
    acc += len;
  }
  if (acc < 1 || !best) return null;
  return { ...best, L: acc };
}

/** (3 Dec 2026) the famous bridge (NOTABLE_BRIDGES) whose structure holds a place [°] — within its deck's width and `sideM` of its axis,
 *  between its ends and `pastM` past them —, or null */
export function notableBridgeAt(lat: number, lon: number, pastM = 100, sideM = 60, list = NOTABLE_BRIDGES): NotableBridge | null {
  for (const nb of list) {
    const at = alongNotable(nb, lat, lon);
    if (at && at.s > -pastM && at.s < at.L + pastM && at.d < nb.deckWidth / 2 + sideM) return nb;
  }
  return null;
}

/** (3 Dec 2026) whether a place [°] lies on a famous bridge's structure (notableBridgeAt: its deck's width and 60 m of its axis, its ends
 *  and 100 m past them) */
export function onNotableBridge(lat: number, lon: number): boolean {
  return notableBridgeAt(lat, lon) !== null;
}

/** the room round a tower's legs its outline takes [m], along the deck and across it: its pier and fender with it */
const TOWER_ROOM: [number, number] = [12, 8];

/**
 * (31 Dec 2026 — PROBLEMES « Des façades de bâtiment sur la tour nord ») The outlines ([lon, lat] [°]) round the towers of the suspension and
 * cable-stayed bridges drawn: the data have those towers as buildings too — stacked boxes, windows and all, over the orange steel. A
 * building whose centre falls inside is left out (building-masks.ts, with the lighthouses' towers: main.ts gisMask). Only the towers: under
 * the deck stand true buildings (Fort Point). Always the same outlines — a mask that changed would have the cells put again.
 */
export function notableTowerMaskRings(list: readonly NotableBridge[] = NOTABLE_BRIDGES): [number, number][][] {
  const D = Math.PI / 180;
  return list
    .filter((nb) => nb.family !== "viaduct")
    .flatMap((nb) => {
      const line = [nb.ends[0], ...nb.towers, nb.ends[1]];
      return nb.towers.map((c, i): [number, number][] => {
        const k = 111_320 * Math.cos(c.lat * D);
        const a = line[i]!,
          b = line[i + 2]!;
        const e = (b.lon - a.lon) * k,
          n = (b.lat - a.lat) * 111_320;
        const len = Math.hypot(e, n);
        const u = [e / len, n / len] as const;
        const [room, side] = nb.towerRoomM ?? TOWER_ROOM;
        const along = nb.legFoot[0] / 2 + room,
          across = nb.legOffset + nb.legFoot[1] / 2 + side;
        return (
          [
            [1, 1],
            [1, -1],
            [-1, -1],
            [-1, 1],
          ] as const
        ).map(([s, d]) => [c.lon + (s * along * u[0] - d * across * u[1]) / k, c.lat + (s * along * u[1] + d * across * u[0]) / 111_320]);
      });
    });
}

/**
 * (3 Dec 2026 — PROBLEMES « Golden Gate : flotteurs noirs, second tablier ») Whether a data bridge's line [°] doubles a famous bridge
 * built in the scene (`built`): half its length or more along that bridge's axis, between its ends, within its deck's width and `sideM`
 * of it. The registry's test (lineUnderDeck: 10 m of the deck in plan) missed the data's pieces drawn beside or under the catalogue's
 * deck — the OSM sidewalks, split pieces, the approaches' ramps on its line —: they were built at the data's own heights, dark slabs
 * under the orange truss. A line that only crosses the corridor (a road under its end) or continues past its ends (the approach
 * viaducts) keeps its share under half and stays.
 */
export function doublesNotable(
  line: readonly { lat: number; lon: number }[],
  built: readonly NotableBridge[],
  sideM = 30,
  stepM = 15,
): NotableBridge | null {
  if (line.length < 2 || built.length === 0) return null;
  const D = Math.PI / 180;
  for (const nb of built) {
    let n = 0,
      hit = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!,
        b = line[i]!;
      const len = Math.hypot((b.lat - a.lat) * 111_320, (b.lon - a.lon) * 111_320 * Math.cos(a.lat * D));
      const k = Math.max(1, Math.ceil(len / stepM));
      for (let j = 0; j < k; j++) {
        const t = (j + 0.5) / k;
        n++;
        const at = alongNotable(nb, a.lat + (b.lat - a.lat) * t, a.lon + (b.lon - a.lon) * t);
        if (at && at.s >= 0 && at.s <= at.L && at.d < nb.deckWidth / 2 + (nb.clipSideM ?? sideM)) hit++;
      }
    }
    if (n > 0 && hit >= 0.5 * n) return nb;
  }
  return null;
}

/** a road's end met at a famous bridge's end (notableEndJoin): the bridge, which of its ends, the place on its end's line where the road
 *  meets it [°], how far the road's end was moved to get there [m] (+ toward the bridge) */
export interface NotableEndJoin {
  nb: NotableBridge;
  end: 0 | 1;
  at: { lat: number; lon: number };
  movedM: number;
}

/**
 * (19 Dec 2026 — Sam: « les routes sont mal connectées au pont », the Golden Gate's ends) Whether a road's end [°] — `p`, its neighbour
 * inside the road `next` — meets one of the famous bridges built (`built`) at that bridge's end: within `reachM` of its end along its axis
 * (outside it, or `insideM` in), within its deck's half width and `sideM` of the axis, the road going away from the bridge. Then the place
 * on the road's line, carried on straight from its end, where it crosses the bridge's end (its axis's normal there): the road's end moved
 * there, the two decks butt. The catalogue's deck ends at its ends (the anchorages); OpenMapTiles' approach viaducts and the roads on
 * from them start near there — cut there by clipNotables, or as written —, up to 15 m short of it (clipNotables' samples): a hole, and the
 * approach at its own ground's height under the deck's 64 m (Fort Point, 19 Dec 2026: 4 m).
 */
export function notableEndJoin(
  p: { lat: number; lon: number },
  next: { lat: number; lon: number },
  built: readonly NotableBridge[],
  reachM = 30,
  insideM = 6,
  sideM = 4,
): NotableEndJoin | null {
  const D = Math.PI / 180;
  const k = 111_320 * Math.cos(p.lat * D);
  for (const nb of built) {
    const at = alongNotable(nb, p.lat, p.lon);
    if (!at || at.d > nb.deckWidth / 2 + sideM) continue;
    const end: 0 | 1 | null = at.s <= insideM && at.s >= -reachM ? 0 : at.s >= at.L - insideM && at.s <= at.L + reachM ? 1 : null;
    if (end === null) continue;
    // (the road away from the bridge: its inner neighbour farther out along the axis than its end)
    const an = alongNotable(nb, next.lat, next.lon);
    if (!an || (end === 0 ? an.s >= at.s : an.s <= at.s)) continue;
    // (the road's line from `next` through `p`, carried on to the end's abscissa: dt along it moves s by dt · (u · axis))
    const ux = (p.lon - next.lon) * k,
      uy = (p.lat - next.lat) * 111_320;
    const ul = Math.hypot(ux, uy);
    if (ul < 0.05) continue;
    const c = (ux * at.dir[0] + uy * at.dir[1]) / ul;
    // (a road meeting the end slantwise — more than ~60° off the axis — is not its continuation)
    if (Math.abs(c) < 0.5) continue;
    const target = end === 0 ? 0 : at.L;
    const dt = (target - at.s) / c;
    if (dt < -insideM - 1 || dt > reachM / Math.abs(c) + 1) continue;
    return {
      nb,
      end,
      at: { lat: p.lat + ((uy / ul) * dt) / 111_320, lon: p.lon + ((ux / ul) * dt) / k },
      movedM: dt,
    };
  }
  return null;
}

/** a data bridge's piece left by clipNotables: its points [°], their surveyed heights (if the line had them), whether its ends are the
 *  line's own (else cut at a famous bridge's corridor) */
export interface NotableClipPiece<P extends { lat: number; lon: number }> {
  points: P[];
  heights?: number[];
  ownStart: boolean;
  ownEnd: boolean;
}

/**
 * (3 Dec 2026 — PROBLEMES « Golden Gate : flotteurs noirs, second tablier », Sam: « une route sous le pont, au niveau de la mer ») A data
 * bridge's line [°] with the stretches that run along a famous bridge built (`built`) cut out: sampled every `stepM`, a sample is cut
 * when it lies between that bridge's ends, within its deck's width and `sideM` of its axis, its segment running along the axis (|cos| ≥
 * 0.85 — a road crossing under it is kept whole). The pieces left of `minM` or more are returned; null when nothing was cut (the line as
 * it is). The Golden Gate's approach on OSM ran on along its north side span to the anchorage: under half of it in the corridor, kept
 * whole (doublesNotable), it was built at the data's heights — a deck on the water under the real one.
 */
export function clipNotables<P extends { lat: number; lon: number }>(
  line: readonly P[],
  heights: readonly number[] | undefined,
  built: readonly NotableBridge[],
  make: (lat: number, lon: number, from: P) => P,
  sideM = 30,
  stepM = 15,
  minM = 30,
): NotableClipPiece<P>[] | null {
  if (line.length < 2 || built.length === 0) return null;
  const D = Math.PI / 180;
  const k = 111_320 * Math.cos(line[0]!.lat * D);
  /** whether a place on a segment of direction (ex, ey) [m] runs along a famous bridge built */
  const along = (lat: number, lon: number, ex: number, ey: number) =>
    built.some((nb) => {
      const at = alongNotable(nb, lat, lon);
      if (!at || at.s < 0 || at.s > at.L || at.d >= nb.deckWidth / 2 + (nb.clipSideM ?? sideM)) return false;
      const c = Math.abs(ex * at.dir[0] + ey * at.dir[1]) / (Math.hypot(ex, ey) || 1);
      return c >= 0.85;
    });
  // (densified: each segment's samples — its start, then every stepM —, the line's last point; each with its height and whether cut)
  const pts: { p: P; h: number; cut: boolean; own: boolean }[] = [];
  let anyCut = false;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!,
      b = line[i + 1]!;
    const ex = (b.lon - a.lon) * k,
      ey = (b.lat - a.lat) * 111_320;
    const n = Math.max(1, Math.ceil(Math.hypot(ex, ey) / stepM));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const lat = a.lat + (b.lat - a.lat) * t,
        lon = a.lon + (b.lon - a.lon) * t;
      const ha = heights?.[i] ?? Number.NaN,
        hb = heights?.[i + 1] ?? Number.NaN;
      const cut = Math.hypot(ex, ey) > 0.5 && along(lat, lon, ex, ey);
      anyCut ||= cut;
      pts.push({ p: j === 0 ? a : make(lat, lon, a), h: ha + (hb - ha) * t, cut, own: i === 0 && j === 0 });
    }
  }
  if (!anyCut) return null;
  const last = line[line.length - 1]!;
  pts.push({ p: last, h: heights?.[line.length - 1] ?? Number.NaN, cut: pts[pts.length - 1]!.cut, own: true });
  const out: NotableClipPiece<P>[] = [];
  let run: typeof pts = [];
  const flush = () => {
    if (run.length >= 2) {
      let len = 0;
      for (let i = 1; i < run.length; i++)
        len += Math.hypot((run[i]!.p.lon - run[i - 1]!.p.lon) * k, (run[i]!.p.lat - run[i - 1]!.p.lat) * 111_320);
      if (len >= minM)
        out.push({
          points: run.map((r) => r.p),
          heights: heights ? run.map((r) => r.h) : undefined,
          ownStart: run[0]!.own && run[0]!.p === line[0],
          ownEnd: run[run.length - 1]!.p === last,
        });
    }
    run = [];
  };
  for (const q of pts) {
    if (q.cut) flush();
    else run.push(q);
  }
  flush();
  return out;
}
