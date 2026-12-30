// The chart's files (docs/PLAN-CARTES-AAA.md): the scenery's own sources, written here without its modules — the worker's bundle stays small;
// tests/chart.test.ts holds them equal to system/earth-tiles.ts's.
const wrapX = (z: number, x: number) => ((x % 2 ** z) + 2 ** z) % 2 ** z;
export const vectorUrl = (z: number, x: number, y: number) => `https://tiles.openfreemap.org/planet/latest/${z}/${wrapX(z, x)}/${y}.pbf`;
export const reliefUrl = (z: number, x: number, y: number) =>
  `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${wrapX(z, x)}/${y}.png`;
const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
export const GIBS_URL_MAX = 8;
export const dayUrl = (z: number, x: number, y: number) =>
  `${GIBS}/BlueMarble_NextGeneration/default/default/GoogleMapsCompatible_Level8/${z}/${y}/${wrapX(z, x)}.jpeg`;
export const eoxUrl = (z: number, x: number, y: number) =>
  `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/${z}/${y}/${wrapX(z, x)}.jpg`;

// ---- the Moon's and Mars's (NASA's Moon Trek and Mars Trek, public domain; the heights the game's own server's — system/moon-tiles.ts)
export type ChartBody = "earth" | "moon" | "mars" | "miller" | "mann" | "edmunds";
/** the worlds that have a chart */
export const CHARTED: ReadonlySet<string> = new Set<ChartBody>(["earth", "moon", "mars", "miller", "mann", "edmunds"]);
const TREK = "https://trek.nasa.gov/tiles";
/** a mosaic in degrees: tiles of 180/2^e °, from 180° W and 90° N; its finest level */
export const MOSAICS: Record<
  "moon" | "mars",
  Record<"photo" | "relief", { max: number; url: (e: number, row: number, col: number) => string }>
> = {
  moon: {
    photo: { max: 8, url: (e, r, c) => `${TREK}/Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02/1.0.0/default/default028mm/${e}/${r}/${c}.jpg` },
    relief: {
      max: 5,
      url: (e, r, c) => `${TREK}/Moon/EQ/LRO_LOLA_ClrShade_Global_128ppd_v04/1.0.0/default/default028mm/${e}/${r}/${c}.png`,
    },
  },
  mars: {
    photo: {
      max: 7,
      url: (e, r, c) => `${TREK}/Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m/1.0.0/default/default028mm/${e}/${r}/${c}.jpg`,
    },
    relief: {
      max: 6,
      url: (e, r, c) => `${TREK}/Mars/EQ/Mars_MGS_MOLA_ClrShade_merge_global_463m/1.0.0/default/default028mm/${e}/${r}/${c}.jpg`,
    },
  },
};
/** a tile of measured heights: 2^z °, 256 texels, from 180° W and 90° N */
export const demUrl = (body: "moon" | "mars", z: number, row: number, col: number) =>
  `https://stream.samlepirate.org/svc/v1/${body === "moon" ? "moon/lola" : "mars/dem"}/${z}/${row}/${col}.bin`;
/** (Gargantua's worlds: as the system is made — system/bodies.ts earthLike —; the flight gives its own, that goes first) */
export const BODY_RADIUS: Record<ChartBody, number> = {
  ...{ earth: 6_371_008.8, moon: 1_737_400, mars: 3_389_500 },
  ...{ miller: 6.371e6, mann: 6.371e6, edmunds: 6.371e6 },
};
