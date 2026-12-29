// A film's light at the montage: SDR made from its HDR10 master (the page's own SDR capture is cut off at white: the flames, the dawn, the Sun's edge
// without their shape), a dark shot's shadows opened — three-dimensional tables for ffmpeg's lut3d, PQ BT.2020 in. Used by soho-film-cut.ts and mer-film-cut.ts.
import { join } from "node:path";
import { pqDecode, pqEncode, SDR_WHITE_NITS } from "../../src/hdr10";

/** BT.2020 → BT.709, linear */
const M2020_709 = [1.660491, -0.587641, -0.07285, -0.12455, 1.1329, -0.008349, -0.018151, -0.100579, 1.11873];
const by = (m: readonly number[], [r, g, b]: number[]) => [0, 3, 6].map((i) => m[i]! * r! + m[i + 1]! * g! + m[i + 2]! * b!);
/** the shadows' gain of a dark shot: `k` at black, 1 past some 60 cd/m² */
const opened = (rgb: number[], k: number) => {
  const l = Math.max(...rgb);
  return rgb.map((x) => x * (1 + (k - 1) * Math.exp(-l / 18)));
};
/** The tables of these lifts, written in `dir`; the file of one of them: `lutFile(dir, kind, lift)` (HDR10 at a lift of 1 needs none). */
export async function writeLuts(dir: string, lifts: readonly number[]) {
  const cube = (name: string, f: (rgb: [number, number, number]) => number[], n = 65) => {
    const lines = [`TITLE "${name}"`, `LUT_3D_SIZE ${n}`];
    const v = Array.from({ length: n }, (_, i) => pqDecode(i / (n - 1)));
    for (let b = 0; b < n; b++)
      for (let g = 0; g < n; g++)
        for (let r = 0; r < n; r++)
          lines.push(
            f([v[r]!, v[g]!, v[b]!])
              .map((x) => x.toFixed(6))
              .join(" "),
          );
    return Bun.write(join(dir, `${name}.cube`), `${lines.join("\n")}\n`);
  };
  for (const k of lifts) {
    await cube(`sdr-${k}`, (rgb) => {
      const c = by(M2020_709, opened(rgb, k)).map((x) => Math.max(0, x / SDR_WHITE_NITS));
      const m = Math.max(...c, 1e-9);
      // (as it is up to seven tenths of white, then bent toward it; the brightest goes to white, as film does)
      const to = m <= 0.7 ? m : 0.7 + 0.3 * (1 - Math.exp(-(m - 0.7) / 0.45));
      const pale = Math.min(1, Math.max(0, (m - 0.9) / 3)) ** 0.7 * 0.7;
      return c.map((x) => {
        const y = ((x / m) * (1 - pale) + pale) * to;
        return y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055;
      });
    });
    if (k !== 1) await cube(`hdr-${k}`, (rgb) => opened(rgb, k).map((x) => pqEncode(x)));
  }
}
export const lutFile = (dir: string, kind: string, lift: number) => join(dir, `${kind}-${lift}.cube`);
