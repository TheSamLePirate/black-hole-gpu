// Lightweight offline IAU planetary nomenclature index & verified mission landing-site GeoJSON datasets for the Moon and Mars
// (docs/PLAN-GIS-LUNE-MARS-AAA.md LM3 & LM4; Sam's decision of 6 Dec 2026: embedded lightweight index, 100 % offline & instant).
// Coordinates: planetocentric latitude [-90..90] and east longitude [-180..180] (IAU / NASA PDS / NSSDC). Pure.

import { POIS } from "../game/pois";
import type { GisBody } from "./body";

export interface PlanetaryPlace {
  body: "moon" | "mars";
  name: string;
  kind: string;
  lat: number;
  lon: number;
  /** approximate diameter or span [km], used to pick a sensible framing distance */
  diamKm: number;
}

/** Curated IAU Gazetteer features on the Moon (complementing src/game/pois.ts). */
const MOON_IAU: readonly [string, string, number, number, number][] = [
  // Maria & basins
  ["Mare Tranquillitatis", "mare", 8.5, 31.4, 876],
  ["Mare Imbrium", "mare", 34.7, -14.9, 1145],
  ["Mare Serenitatis", "mare", 27.3, 18.4, 674],
  ["Mare Crisium", "mare", 17.0, 59.1, 556],
  ["Mare Fecunditatis", "mare", -7.8, 53.7, 840],
  ["Mare Nectaris", "mare", -15.2, 34.6, 339],
  ["Mare Nubium", "mare", -20.6, -17.3, 715],
  ["Mare Humorum", "mare", -24.5, -38.6, 420],
  ["Mare Orientale", "mare", -19.9, -94.7, 294],
  ["Oceanus Procellarum", "oceanus", 20.7, -56.7, 2592],
  ["Sinus Iridum", "sinus", 45.0, -31.7, 249],
  ["South Pole-Aitken Basin", "basin", -53.0, -169.0, 2500],
  // Iconic craters
  ["Tycho", "crater", -43.31, -11.36, 85],
  ["Copernicus", "crater", 9.62, -20.08, 96],
  ["Kepler", "crater", 8.12, -38.01, 29],
  ["Aristarchus", "crater", 23.73, -47.49, 40],
  ["Plato", "crater", 51.62, -9.38, 101],
  ["Clavius", "crater", -58.4, -14.4, 231],
  ["Ptolemaeus", "crater", -9.16, -1.84, 154],
  ["Alphonsus", "crater", -13.39, -2.85, 119],
  ["Arzachel", "crater", -18.26, -1.93, 97],
  ["Archimedes", "crater", 29.72, -3.99, 81],
  ["Eratosthenes", "crater", 14.47, -11.32, 59],
  ["Grimaldi", "crater", -5.38, -68.36, 173],
  ["Gassendi", "crater", -17.55, -39.96, 111],
  ["Langrenus", "crater", -8.86, 61.04, 132],
  ["Petavius", "crater", -25.39, 60.78, 184],
  ["Theophilus", "crater", -11.45, 26.28, 99],
  ["Cyrillus", "crater", -13.29, 24.07, 98],
  ["Catharina", "crater", -17.98, 23.55, 99],
  ["Posidonius", "crater", 31.88, 29.99, 95],
  ["Tsiolkovskiy", "crater", -20.38, 128.97, 184],
  ["Von Kármán", "crater", -44.45, 176.25, 186],
  ["Hertzsprung", "crater", 1.37, -128.66, 536],
  ["Korolev", "crater", -4.19, -157.41, 423],
  ["Moscoviense", "mare", 27.3, 148.1, 276],
  // Poles & Artemis III candidate regions
  ["Shackleton", "crater", -89.67, 129.78, 21],
  ["Malapert Massif", "mons", -86.0, 0.0, 50],
  ["Nobile", "crater", -85.28, 53.27, 79],
  ["Cabeus", "crater", -85.33, -42.13, 100],
  ["Peary", "crater", 88.63, 24.4, 79],
  ["Hermite", "crater", 86.17, -93.32, 109],
  // Montes & Rimae
  ["Montes Apenninus", "montes", 19.87, -0.03, 600],
  ["Montes Alpes", "montes", 48.36, -0.58, 334],
  ["Vallis Alpes", "vallis", 49.21, 3.63, 155],
  ["Vallis Schröteri", "vallis", 26.16, -51.62, 185],
  ["Rima Hadley", "rima", 25.72, 3.21, 135],
  ["Rupes Recta", "rupes", -21.67, -7.68, 116],
  ["Mons Huygens", "mons", 19.92, -2.86, 42],
  ["Mons Hadley", "mons", 26.69, 4.12, 25],
  ["Mons Rümker", "mons", 40.76, -58.38, 73],
  ["Reiner Gamma", "albedo", 7.39, -59.1, 73],
  ["Marius Hills", "dome", 14.0, -56.0, 200],
];

/** Curated IAU Gazetteer features on Mars (complementing src/game/pois.ts). */
const MARS_IAU: readonly [string, string, number, number, number][] = [
  // Volcanoes
  ["Olympus Mons", "mons", 18.65, -133.8, 624],
  ["Ascraeus Mons", "mons", 11.92, -104.08, 456],
  ["Pavonis Mons", "mons", 1.48, -112.96, 367],
  ["Arsia Mons", "mons", -8.26, -120.09, 470],
  ["Elysium Mons", "mons", 25.02, 147.21, 410],
  ["Alba Mons", "mons", 41.07, -110.72, 1015],
  ["Apollinaris Mons", "mons", -9.2, 174.4, 275],
  ["Tharsis Rise", "region", 0.0, -110.0, 4000],
  // Canyons & valleys
  ["Valles Marineris", "vallis", -13.9, -59.2, 3769],
  ["Coprates Chasma", "chasma", -13.37, -60.74, 958],
  ["Candor Chasma", "chasma", -6.53, -70.78, 811],
  ["Melas Chasma", "chasma", -10.37, -72.54, 564],
  ["Ius Chasma", "chasma", -7.29, -84.39, 840],
  ["Hebes Chasma", "chasma", -1.07, -76.06, 317],
  ["Noctis Labyrinthus", "labyrinthus", -6.36, -101.18, 1190],
  ["Kasei Valles", "vallis", 25.15, -62.88, 1580],
  ["Ares Vallis", "vallis", 10.39, -25.67, 1700],
  ["Ma'adim Vallis", "vallis", -21.98, 177.5, 913],
  ["Neretva Vallis", "vallis", 18.5, 77.2, 17],
  // Craters & basins
  ["Jezero", "crater", 18.38, 77.58, 48],
  ["Gale", "crater", -5.37, 137.81, 154],
  ["Aeolis Mons (Mount Sharp)", "mons", -5.08, 137.85, 89],
  ["Gusev", "crater", -14.59, 175.47, 166],
  ["Hellas Planitia", "planitia", -42.43, 70.5, 2300],
  ["Argyre Planitia", "planitia", -49.68, -43.9, 893],
  ["Isidis Planitia", "planitia", 12.9, 87.0, 1225],
  ["Schiaparelli", "crater", -2.69, 16.79, 459],
  ["Huygens", "crater", -13.88, 55.58, 467],
  ["Korolev (Mars)", "crater", 72.77, -164.58, 81],
  ["Endeavour", "crater", -2.28, -5.23, 22],
  ["Victoria", "crater", -2.05, -5.5, 0.8],
  ["Holden", "crater", -26.04, -34.02, 153],
  ["Eberswalde", "crater", -23.86, -33.28, 65],
  ["Mawrth Vallis", "vallis", 22.43, -16.5, 636],
  ["Oxia Planum", "planum", 18.2, -24.3, 200],
  // Plains, plateaus & polar caps
  ["Chryse Planitia", "planitia", 28.43, -40.31, 1542],
  ["Utopia Planitia", "planitia", 46.74, 117.52, 3560],
  ["Elysium Planitia", "planitia", 3.0, 154.7, 3000],
  ["Arcadia Planitia", "planitia", 46.7, -172.0, 1872],
  ["Acidalia Planitia", "planitia", 49.77, -20.74, 3363],
  ["Amazonis Planitia", "planitia", 25.75, -162.2, 2809],
  ["Meridiani Planum", "planum", -0.2, -2.5, 1059],
  ["Syrtis Major Planum", "planum", 8.41, 69.5, 1215],
  ["Planum Boreum", "planum", 87.32, 15.0, 1120],
  ["Planum Australe", "planum", -83.35, 160.0, 1430],
  ["Cydonia Mensae", "mensa", 40.75, -9.46, 50],
  ["Medusae Fossae", "fossae", -3.2, -162.0, 1000],
];

/** The names of a world to write on its map: the gazetteer's features and the landing sites. */
export function planetaryNames(body: "moon" | "mars"): PlanetaryPlace[] {
  const out: PlanetaryPlace[] = (body === "moon" ? MOON_IAU : MARS_IAU).map(([name, kind, lat, lon, diamKm]) => ({
    body,
    name,
    kind,
    lat,
    lon,
    diamKm,
  }));
  for (const m of body === "moon" ? MOON_MISSIONS : MARS_MISSIONS)
    out.push({ body, name: m.name, kind: "landing", lat: m.lat, lon: m.lon, diamKm: 0 });
  return out;
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/**
 * (LM3) Search the embedded offline nomenclature index + POIS for `body` (`"moon"` or `"mars"`).
 * Instant (< 1 ms), accent-insensitive, exact/prefix matches ranked first.
 */
export function searchPlanetaryPlaces(body: "moon" | "mars", query: string, limit = 12): PlanetaryPlace[] {
  const q = fold(query);
  if (!q) return [];
  const all: PlanetaryPlace[] = [];
  const seen = new Set<string>();
  const add = (p: PlanetaryPlace) => {
    const k = fold(p.name);
    if (seen.has(k)) return;
    seen.add(k);
    all.push(p);
  };
  for (const p of POIS) {
    if (p.body !== body) continue;
    const en = typeof p.name === "string" ? p.name : p.name.en;
    const fr = typeof p.name === "string" ? p.name : p.name.fr;
    add({ body, name: en, kind: p.kind, lat: p.lat, lon: p.lon, diamKm: 12 });
    if (fr !== en) add({ body, name: fr, kind: p.kind, lat: p.lat, lon: p.lon, diamKm: 12 });
  }
  const src = body === "moon" ? MOON_IAU : MARS_IAU;
  for (const [name, kind, lat, lon, diamKm] of src) add({ body, name, kind, lat, lon, diamKm });
  const scored: { p: PlanetaryPlace; score: number }[] = [];
  for (const p of all) {
    const k = fold(p.name);
    if (k === q) scored.push({ p, score: 0 });
    else if (k.startsWith(q)) scored.push({ p, score: 1 });
    else if (k.includes(q)) scored.push({ p, score: 2 });
    else if (fold(p.kind).includes(q)) scored.push({ p, score: 3 });
  }
  scored.sort((a, b) => a.score - b.score || b.p.diamKm - a.p.diamKm);
  return scored.slice(0, limit).map((x) => x.p);
}

/** Parse planetary coordinates, including east-positive 0..360° longitudes (normalised to -180..180°). */
export function parsePlanetaryCoords(raw: string): { lat: number; lon: number } | null {
  const m = raw.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*°?\s*([NSns])?\s*[,;\s]\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([EWew])?$/);
  if (!m) return null;
  let lat = Number(m[1]);
  let lon = Number(m[3]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (m[2] && /s/i.test(m[2])) lat = -Math.abs(lat);
  if (m[4] && /w/i.test(m[4])) lon = -Math.abs(lon);
  if (Math.abs(lat) > 90 || lon < -180 || lon > 360) return null;
  if (lon > 180) lon -= 360;
  return { lat, lon };
}

interface MissionSite {
  name: string;
  mission: string;
  agency: string;
  year: number;
  site: string;
  kind: "crewed" | "rover" | "lander" | "sample-return";
  lat: number;
  lon: number;
  notes: string;
}

export const MOON_MISSIONS: readonly MissionSite[] = [
  {
    name: "Apollo 11 (Eagle)",
    mission: "Apollo 11",
    agency: "NASA",
    year: 1969,
    site: "Mare Tranquillitatis",
    kind: "crewed",
    lat: 0.67416,
    lon: 23.47314,
    notes: "First crewed landing — Armstrong, Aldrin",
  },
  {
    name: "Apollo 12 (Intrepid)",
    mission: "Apollo 12",
    agency: "NASA",
    year: 1969,
    site: "Oceanus Procellarum",
    kind: "crewed",
    lat: -3.01239,
    lon: -23.42157,
    notes: "Pinpoint landing 163 m from Surveyor 3 — Conrad, Bean",
  },
  {
    name: "Apollo 14 (Antares)",
    mission: "Apollo 14",
    agency: "NASA",
    year: 1971,
    site: "Fra Mauro",
    kind: "crewed",
    lat: -3.6453,
    lon: -17.47136,
    notes: "Imbrium ejecta highlands — Shepard, Mitchell",
  },
  {
    name: "Apollo 15 (Falcon)",
    mission: "Apollo 15",
    agency: "NASA",
    year: 1971,
    site: "Hadley–Apennine",
    kind: "crewed",
    lat: 26.13222,
    lon: 3.63386,
    notes: "First Lunar Roving Vehicle (27.9 km) — Scott, Irwin",
  },
  {
    name: "Apollo 16 (Orion)",
    mission: "Apollo 16",
    agency: "NASA",
    year: 1972,
    site: "Descartes Highlands",
    kind: "crewed",
    lat: -8.97301,
    lon: 15.50019,
    notes: "Central lunar highlands — Young, Duke",
  },
  {
    name: "Apollo 17 (Challenger)",
    mission: "Apollo 17",
    agency: "NASA",
    year: 1972,
    site: "Taurus–Littrow",
    kind: "crewed",
    lat: 20.1908,
    lon: 30.77168,
    notes: "35.9 km LRV traverse, geologist Harrison Schmitt — Cernan, Schmitt",
  },
  {
    name: "Luna 9",
    mission: "Luna 9",
    agency: "USSR",
    year: 1966,
    site: "Oceanus Procellarum",
    kind: "lander",
    lat: 7.08,
    lon: -64.37,
    notes: "First soft landing on another celestial body",
  },
  {
    name: "Surveyor 1",
    mission: "Surveyor 1",
    agency: "NASA",
    year: 1966,
    site: "Flamsteed P",
    kind: "lander",
    lat: -2.474,
    lon: -43.339,
    notes: "First U.S. soft lunar landing",
  },
  {
    name: "Surveyor 3",
    mission: "Surveyor 3",
    agency: "NASA",
    year: 1967,
    site: "Oceanus Procellarum",
    kind: "lander",
    lat: -3.016,
    lon: -23.418,
    notes: "Visited by Apollo 12 crew 31 months later",
  },
  {
    name: "Luna 16",
    mission: "Luna 16",
    agency: "USSR",
    year: 1970,
    site: "Mare Fecunditatis",
    kind: "sample-return",
    lat: -0.5137,
    lon: 56.3638,
    notes: "First robotic lunar sample return (101 g)",
  },
  {
    name: "Luna 17 / Lunokhod 1",
    mission: "Luna 17",
    agency: "USSR",
    year: 1970,
    site: "Mare Imbrium",
    kind: "rover",
    lat: 38.2378,
    lon: -35.0017,
    notes: "First planetary rover (10.5 km)",
  },
  {
    name: "Luna 21 / Lunokhod 2",
    mission: "Luna 21",
    agency: "USSR",
    year: 1973,
    site: "Le Monnier",
    kind: "rover",
    lat: 25.9994,
    lon: 30.4076,
    notes: "39 km rover traverse",
  },
  {
    name: "Luna 24",
    mission: "Luna 24",
    agency: "USSR",
    year: 1976,
    site: "Mare Crisium",
    kind: "sample-return",
    lat: 12.7145,
    lon: 62.2097,
    notes: "170 g core sample return",
  },
  {
    name: "Chang'e 3 / Yutu",
    mission: "Chang'e 3",
    agency: "CNSA",
    year: 2013,
    site: "Mare Imbrium",
    kind: "rover",
    lat: 44.1214,
    lon: -19.5116,
    notes: "First lunar soft landing since 1976",
  },
  {
    name: "Chang'e 4 / Yutu-2",
    mission: "Chang'e 4",
    agency: "CNSA",
    year: 2019,
    site: "Von Kármán Crater",
    kind: "rover",
    lat: -45.4446,
    lon: 177.5991,
    notes: "First soft landing on the lunar far side",
  },
  {
    name: "Chang'e 5",
    mission: "Chang'e 5",
    agency: "CNSA",
    year: 2020,
    site: "Mons Rümker",
    kind: "sample-return",
    lat: 43.0576,
    lon: -51.9161,
    notes: "1.73 kg young basalt sample return",
  },
  {
    name: "Chandrayaan-3 (Vikram / Pragyan)",
    mission: "Chandrayaan-3",
    agency: "ISRO",
    year: 2023,
    site: "Statio Shiv Shakti",
    kind: "rover",
    lat: -69.373,
    lon: 32.319,
    notes: "First south-polar region soft landing",
  },
  {
    name: "SLIM",
    mission: "SLIM",
    agency: "JAXA",
    year: 2024,
    site: "Shioli Crater",
    kind: "lander",
    lat: -13.316,
    lon: 25.251,
    notes: "Pinpoint landing within 55 m of target",
  },
  {
    name: "IM-1 Odysseus",
    mission: "IM-1",
    agency: "Intuitive Machines / NASA",
    year: 2024,
    site: "Malapert A",
    kind: "lander",
    lat: -80.13,
    lon: 1.44,
    notes: "Southernmost lunar landing (80.1°S)",
  },
  {
    name: "Chang'e 6",
    mission: "Chang'e 6",
    agency: "CNSA",
    year: 2024,
    site: "Apollo Basin (SPA)",
    kind: "sample-return",
    lat: -41.6385,
    lon: -153.9852,
    notes: "First far-side lunar sample return (1.94 kg)",
  },
];

export const MARS_MISSIONS: readonly MissionSite[] = [
  {
    name: "Viking 1",
    mission: "Viking 1",
    agency: "NASA",
    year: 1976,
    site: "Chryse Planitia",
    kind: "lander",
    lat: 22.48,
    lon: -47.97,
    notes: "First long-lived Mars surface lander (2 245 sols)",
  },
  {
    name: "Viking 2",
    mission: "Viking 2",
    agency: "NASA",
    year: 1976,
    site: "Utopia Planitia",
    kind: "lander",
    lat: 47.97,
    lon: 134.26,
    notes: "Northern plains lander (1 281 sols)",
  },
  {
    name: "Mars Pathfinder / Sojourner",
    mission: "Mars Pathfinder",
    agency: "NASA",
    year: 1997,
    site: "Ares Vallis",
    kind: "rover",
    lat: 19.13,
    lon: -33.22,
    notes: "First Mars rover (Sojourner, 100 m)",
  },
  {
    name: "Spirit (MER-A)",
    mission: "MER-A Spirit",
    agency: "NASA",
    year: 2004,
    site: "Gusev Crater",
    kind: "rover",
    lat: -14.5684,
    lon: 175.4726,
    notes: "7.73 km traverse across Columbia Hills",
  },
  {
    name: "Opportunity (MER-B)",
    mission: "MER-B Opportunity",
    agency: "NASA",
    year: 2004,
    site: "Meridiani Planum",
    kind: "rover",
    lat: -1.9462,
    lon: -5.5269,
    notes: "45.16 km marathon traverse to Endeavour Crater",
  },
  {
    name: "Phoenix",
    mission: "Phoenix",
    agency: "NASA",
    year: 2008,
    site: "Vastitas Borealis",
    kind: "lander",
    lat: 68.2188,
    lon: -125.7492,
    notes: "Confirmed shallow subsurface water ice",
  },
  {
    name: "Curiosity (MSL)",
    mission: "Mars Science Laboratory",
    agency: "NASA",
    year: 2012,
    site: "Gale Crater (Bradbury Landing)",
    kind: "rover",
    lat: -4.5895,
    lon: 137.4417,
    notes: "Active nuclear rover climbing Mount Sharp (> 32 km)",
  },
  {
    name: "InSight",
    mission: "InSight",
    agency: "NASA / CNES / DLR",
    year: 2018,
    site: "Elysium Planitia",
    kind: "lander",
    lat: 4.5024,
    lon: 135.6234,
    notes: "First Martian seismometer (SEIS, > 1 300 marsquakes)",
  },
  {
    name: "Perseverance & Ingenuity",
    mission: "Mars 2020",
    agency: "NASA",
    year: 2021,
    site: "Jezero Crater (Octavia E. Butler)",
    kind: "rover",
    lat: 18.4447,
    lon: 77.4508,
    notes: "Active rover caching core samples + 72 helicopter flights",
  },
  {
    name: "Zhurong (Tianwen-1)",
    mission: "Tianwen-1",
    agency: "CNSA",
    year: 2021,
    site: "Utopia Planitia",
    kind: "rover",
    lat: 25.066,
    lon: 109.925,
    notes: "1.92 km traverse in southern Utopia Planitia",
  },
];

function missionsGeoJson(list: readonly MissionSite[]) {
  const colorOf: Record<MissionSite["kind"], string> = {
    crewed: "#ffd166",
    rover: "#4ecdc4",
    "sample-return": "#f77f00",
    lander: "#a8dadc",
  };
  return JSON.stringify({
    type: "FeatureCollection",
    features: list.map((m) => ({
      type: "Feature",
      properties: {
        name: m.name,
        mission: m.mission,
        agency: m.agency,
        year: String(m.year),
        site: m.site,
        kind: m.kind,
        description: m.notes,
        "marker-color": colorOf[m.kind],
      },
      geometry: { type: "Point", coordinates: [m.lon, m.lat] },
    })),
  });
}

export const moonMissionsGeoJson = () => missionsGeoJson(MOON_MISSIONS);
export const marsMissionsGeoJson = () => missionsGeoJson(MARS_MISSIONS);

/** Built-in offline GeoJSON data URLs (`kerr:missions/moon`, `kerr:missions/mars`) resolved without network. */
export function builtinMissionDoc(url: string): { body: GisBody; title: string; text: string } | null {
  if (url === "kerr:missions/moon")
    return { body: "moon", title: "Moon · landing sites (Apollo, Luna, Chang'e…)", text: moonMissionsGeoJson() };
  if (url === "kerr:missions/mars")
    return { body: "mars", title: "Mars · landing sites (Viking, Curiosity, Perseverance…)", text: marsMissionsGeoJson() };
  return null;
}
