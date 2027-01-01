import { expect, test } from "bun:test";
import { BDTOPO_Z, bdtopoHeight, bdtopoNone, bdtopoStands, bdtopoUrl, clipRing, inBdtopoBox, type Point } from "../src/system/bdtopo";
import { bdtopoTiles, sceneryBox, sceneryChains } from "../src/system/scenery-sources";
import { farCellZoneChains } from "../src/system/zones";
import { tilesWithin } from "../src/system/ign-canopy";

const area = (r: Point[]) => {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i]!.x * r[i + 1]!.y - r[i + 1]!.x * r[i]!.y;
  return Math.abs(a) / 2;
};
const square = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
  { x: x0, y: y0 },
];

test("a building's height: its measured hauteur, else its storeys', else OSM's default — clamped as OSM's", () => {
  expect(bdtopoHeight({ hauteur: 34.9, nombre_d_etages: 7 })).toBe(34.9);
  expect(bdtopoHeight({ nombre_d_etages: 7 })).toBe(22);
  expect(bdtopoHeight({ hauteur: null })).toBe(6);
  expect(bdtopoHeight({ hauteur: 0 })).toBe(6);
  expect(bdtopoHeight({ hauteur: 0.8 })).toBe(2);
  expect(bdtopoHeight({ hauteur: 812 })).toBe(500);
});

test("the buildings that stand: in service or being built, not destroyed, a ruin or a project", () => {
  expect(bdtopoStands({ etat_de_l_objet: "En service" })).toBe(true);
  expect(bdtopoStands({ etat_de_l_objet: "En construction" })).toBe(true);
  expect(bdtopoStands({})).toBe(true);
  for (const s of ["Détruit", "En ruine", "En projet"]) expect(bdtopoStands({ etat_de_l_objet: s })).toBe(false);
});

test("a footprint clipped to its tile: inside kept whole, across an edge cut there, outside gone — the two copies' areas the whole's", () => {
  const e = 4096;
  const inside = square(100, 100, 300, 260);
  expect(clipRing(inside, e)).toEqual(inside);
  // (a building across the east edge: this tile's part, and the next tile's — the same ring moved by a tile — make it whole)
  const across = square(4000, 1000, 4200, 1100);
  const here = clipRing(across, e),
    next = clipRing(
      across.map((p) => ({ x: p.x - e, y: p.y })),
      e,
    );
  expect(Math.max(...here.map((p) => p.x))).toBe(e);
  expect(Math.min(...next.map((p) => p.x))).toBe(0);
  expect(area(here) + area(next)).toBeCloseTo(area(across), 6);
  expect(here[0]).toEqual(here.at(-1)!);
  // (in the buffer only: none)
  expect(clipRing(square(4100, 10, 4180, 60), e)).toEqual([]);
  // (an L, concave, across the south edge)
  const L: Point[] = [
    { x: 10, y: 4000 },
    { x: 200, y: 4000 },
    { x: 200, y: 4050 },
    { x: 60, y: 4050 },
    { x: 60, y: 4300 },
    { x: 10, y: 4300 },
    { x: 10, y: 4000 },
  ];
  expect(area(clipRing(L, e))).toBeCloseTo(190 * 50 + 50 * 46, 6);
});

test("the buildings' tiles: z 15, XYZ rows, the disc's nearest first", () => {
  expect(bdtopoUrl(16592, 11272)).toBe("https://data.geopf.fr/tms/1.0.0/BDTOPO/15/16592/11272.pbf");
  const t = tilesWithin(BDTOPO_Z, 48.8487, 2.2846, 3000);
  // (a 0.8 km tile at 48.8°: the 3 km disc's ~28 km² in ~45–70 tiles)
  expect(t.length).toBeGreaterThan(40);
  expect(t.length).toBeLessThan(80);
  expect(t[0]!.d).toBe(0);
  const n = 2 ** BDTOPO_Z;
  expect(t[0]!.x).toBe(Math.floor(((2.2846 + 180) / 360) * n));
  expect(t.map((v) => v.d)).toEqual([...t.map((v) => v.d)].sort((a, b) => a - b));
});

test("IGN water: same WFS square at all zooms, shared in-flight, no unrelated arm or underground match", async () => {
  const { hydroUrl, hydroForTile } = await import("../src/system/bdtopo");
  const lat = 48.428531,
    lon = 2.137924;
  const x = ((lon + 180) / 360) * 16384,
    y = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 8192;
  const a = Math.floor(x),
    b = Math.floor(y);
  expect(hydroUrl(a, b, 14)).toBe(hydroUrl(a >> 1, b >> 1, 13));
  let calls = 0;
  const line = (name: string, offset: number, position: string, persistence: string) => ({
    geometry: {
      type: "LineString",
      coordinates: [
        [lon - 0.0004, lat + offset],
        [lon + 0.0004, lat + offset],
      ],
    },
    properties: {
      position_par_rapport_au_sol: position,
      classe_de_largeur: "Entre 0 et 5 m",
      cpx_toponyme_de_cours_d_eau: name,
      persistance: persistence,
    },
  });
  const load = async () => {
    calls++;
    return {
      features: [
        line("La Louette", 0, "0", "Permanent"),
        line("Ru", 0.0002, "0", "Intermittent"),
        line("Tunnel", 0.0004, "-1", "Permanent"),
      ],
    };
  };
  const [near, far] = await Promise.all([hydroForTile(a, b, 14, load), hydroForTile(a >> 1, b >> 1, 13, load)]);
  expect(calls).toBe(1);
  expect(near?.(x - a, y - b, "la Louette")).toBe(3);
  expect(far?.(x / 2 - (a >> 1), y / 2 - (b >> 1), "La Louette")).toBe(3);
  expect(near?.(x - a, y - b, "Ru")).toBeUndefined();
  // Near the railway the two source lines diverge. Carry only the nearest matching name.
  const south = (metres: number) => y - b + (metres * 16384) / (40075016.7 * Math.cos((lat * Math.PI) / 180));
  expect(near?.(x - a, south(45), "La Louette")).toBe(3);
  expect(near?.(x - a, south(45), "")).toBeUndefined();
  expect(near?.(x - a, south(70), "La Louette")).toBeUndefined();
  expect(near?.(x - a, y - b - (0.0002 * 8192) / 180 / Math.cos((lat * Math.PI) / 180), "Ru")).toBe(1.5);
  expect(near?.(x - a, y - b - (0.0004 * 8192) / 180 / Math.cos((lat * Math.PI) / 180), "Tunnel")).toBeUndefined();
  expect(await hydroForTile(0, 0, 14, load)).toBeUndefined();
  expect(
    await hydroForTile(a + 8, b, 14, async () => {
      throw new Error("offline");
    }),
  ).toBeUndefined();
});

const cellAt = (lat: number, lon: number): [number, number] => {
  const n = 2 ** BDTOPO_Z;
  return [Math.floor(((lon + 180) / 360) * n), Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n)];
};

test("the BD TOPO is not asked where France is far, and is everywhere it holds something", () => {
  for (const [name, lat, lon] of [
    ["Zermatt", 46.0207, 7.7491],
    ["Riffelsee", 45.9836, 7.7606],
    ["Matterhorn, its Swiss side", 45.985, 7.66],
    ["Cervinia", 45.9336, 7.6293],
    ["Turin", 45.0703, 7.6869],
    ["Bern", 46.948, 7.4474],
    ["Genoa", 44.4056, 8.9463],
    ["Zürich", 47.3769, 8.5417],
  ] as const) {
    expect([name, bdtopoNone(...cellAt(lat, lon))]).toEqual([name, true]);
    // (still the box's: who draws its buildings does not change)
    expect([name, inBdtopoBox(...cellAt(lat, lon))]).toEqual([name, true]);
  }
  for (const [name, lat, lon] of [
    ["Chamonix", 45.9237, 6.8694],
    ["the Mont Blanc", 45.8326, 6.8652],
    ["the Aiguille du Tour, on the border", 45.9947, 7.0106],
    ["Annemasse", 46.1934, 6.2342],
    ["Geneva", 46.2044, 6.1432],
    ["Évian", 46.4013, 6.5896],
    ["Pontarlier", 46.9037, 6.3553],
    ["Saint-Louis", 47.5883, 7.5596],
    ["a Swiss cell with a French road, 11 km in", 46.0313, 7.1246],
    ["Bonifacio", 41.3874, 9.1594],
    ["Bastia", 42.6973, 9.4508],
    ["the Levanna, the Savoie's easternmost", 45.4, 7.18],
    ["Tende", 44.0886, 7.5936],
    ["Menton", 43.7745, 7.4975],
    ["Strasbourg", 48.5734, 7.7521],
    ["Lauterbourg", 48.9747, 8.1786],
    ["the Cap Corse", 43.0, 9.4],
  ] as const)
    expect([name, bdtopoNone(...cellAt(lat, lon))]).toEqual([name, false]);
});

test("the lists of what a scene or a zone asks leave those tiles out, and only those", () => {
  const bd = (chains: string[][]) => chains.flat().filter((u) => u.includes("/BDTOPO/")).length;
  // (round Zermatt, over two thousand tiles asked for nothing)
  const before = tilesWithin(BDTOPO_Z, 46.0207, 7.7491, 25_000).filter((t) => inBdtopoBox(t.x, t.y)).length;
  expect(before).toBeGreaterThan(2000);
  expect(bd(farCellZoneChains(46.0207, 7.7491, 5000))).toBe(0);
  // (over Corsica and Chamonix, every one)
  for (const [lat, lon] of [
    [42.6973, 9.4508],
    [45.9237, 6.8694],
  ] as const)
    expect(bd(farCellZoneChains(lat, lon, 5000))).toBe(tilesWithin(BDTOPO_Z, lat, lon, 25_000).filter((t) => inBdtopoBox(t.x, t.y)).length);
  // (in Chamonix, its scene's tiles, all of them)
  const scene = sceneryChains({ lat: 45.9237, lon: 6.8694, mode: "high", reach: 1, ign: true, satellite: false }).flat();
  const wanted = bdtopoTiles(45.9237, 6.8694, sceneryBox(45.9237, 6.8694, "high", 1).radius, 1);
  expect(wanted.length).toBeGreaterThan(9);
  expect(scene.filter((u) => u.includes("/BDTOPO/"))).toEqual(wanted.map((t) => bdtopoUrl(t.x, t.y)));
});
