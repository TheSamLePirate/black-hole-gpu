/** The geodetic unit direction [Earth's axes] of the point `e` m east and `n` m north of a place [° WGS84]. */
export function flatDir(lat: number, lon: number, e: number, n: number): [number, number, number] {
  const D = Math.PI / 180;
  const la = (lat + n / 110_840) * D,
    lo = (lon + e / (111_320 * Math.cos(lat * D))) * D;
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
}
