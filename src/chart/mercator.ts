// Web Mercator (EPSG:3857), the charts' projection: the longitudes and latitudes as shares 0…1 of the world's square, and what a pixel is
// worth. Pure; the game's charts, the drone's and the crew's console read it here.
const R_EQ = 6_378_137;

export const mercX = (lon: number) => (lon + 180) / 360;
export const mercY = (lat: number) => {
  const s = Math.sin((Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
export const unMercX = (x: number) => x * 360 - 180;
export const unMercY = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
/** metres a pixel at a latitude and zoom (256-px tiles) */
export const metresPerPx = (lat: number, z: number) => (2 * Math.PI * R_EQ * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z);
