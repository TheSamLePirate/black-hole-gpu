// Marina Bay Sands (Singapore, 2010): three hotel towers of 55 storeys (194 m), each of two legs — one straight, one curving in
// to meet it — under the SkyPark, 340 m long, ~38 m wide, cantilevered 67 m past the north tower, its infinity pool (Moshe Safdie;
// marinabaysands.com). Set on the three towers' OSM footprints (their centres ~114 m apart on a line at ~23°).
import type { Mesh, V3 } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

export const spec: MonumentSpec = {
  id: "marina-bay-sands",
  name: "Marina Bay Sands",
  nameFr: "Marina Bay Sands",
  place: "Singapore",
  wikidata: "Q548679",
  // (three footprints: set by the middle tower's centre and the line through the three — OSM ways 116801004, 172307472, 172307471)
  at: { lat: 1.283681, lon: 103.86071 },
  heading: 22.6,
  height: 207,
  sources:
    "marinabaysands.com and Safdie Architects: three 55-storey towers of 194 m; SkyPark 340 m long with a 67 m cantilever and 150 m infinity pool; tower centres and line read on the OSM footprints (ways 116801004, 172307472, 172307471).",
  limits:
    "Which leg curves, the legs' thickness and the SkyPark's outline are approached; the podium (casino, mall, ArtScience Museum) is not drawn.",
  build,
};

function build(M: Mesh): void {
  const glass = mat(M, "glassBlue", { rgb: [96, 120, 136] });
  const frame = mat(M, "white", { name: "mbs-frame", rgb: [216, 216, 212] });
  const deck = mat(M, "concrete", { rgb: [190, 190, 186] });
  const water = mat(M, "water", { rgb: [70, 140, 170] });
  const green = mat(M, "grass");
  const H = 194;
  const rings = (x0: (z: number) => number, x1: (z: number) => number, y0: number, y1: number): V3[][] => {
    const out: V3[][] = [];
    for (let k = 0; k <= 14; k++) {
      const z = (H * k) / 14;
      out.push([
        [x0(z), y0, z],
        [x1(z), y0, z],
        [x1(z), y1, z],
        [x0(z), y1, z],
      ]);
    }
    return out;
  };
  for (const ty of [-114, 0, 114]) {
    const y0 = ty - 16,
      y1 = ty + 16;
    // the straight leg (east) and the curving one (west, leaning in to meet it under the SkyPark)
    M.loft(
      glass,
      rings(
        () => 15,
        () => 37,
        y0,
        y1,
      ),
    );
    const lean = (z: number) => -37 + 31 * (z / H) ** 1.6;
    M.loft(
      glass,
      rings(lean, (z) => lean(z) + 22, y0, y1),
    );
    // the floors' white bands on the long faces (every 4 floors)
    for (let z = 14; z < H; z += 14) {
      M.block(frame, 26, ty, z, 22.6, 32.6, 0.8);
      M.block(frame, lean(z) + 11, ty, z, 22.6, 32.6, 0.8);
    }
  }
  // the SkyPark: its deck from 134 m south of the middle tower to 206 m north (67 m past the north tower)
  M.at({ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] }, () => {
    M.box(deck, [-4, -134, H], [34, 206, H + 4]);
    M.taper(
      deck,
      [
        [-4, 150],
        [34, 150],
        [34, 206],
        [-4, 206],
      ],
      [
        [H - 3, 1],
        [H, 1],
      ],
    );
    M.box(water, [-4.6, -120, H + 4], [4, 30, H + 5.2]);
    M.box(frame, [10, -130, H + 4], [32, 200, H + 7]);
    for (let y = -120; y < 190; y += 22) M.sphere(green, [20, y, H + 9], 3, 8, 5);
  });
}
