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
