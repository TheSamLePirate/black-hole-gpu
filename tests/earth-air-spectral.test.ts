import { expect, test } from "bun:test";
import { opticalDepthExact } from "../src/system/earth-air";
import { EARTH_RM } from "../src/terrain";

// The low Sun's colour by the whole spectrum (28 Dec 2026, PLAN-BEAUTE-BUDGET-CONSTANT B12), against the three colours the game's air
// carries (system/earth-air.ts): a 5772 K Sun through Rayleigh's λ^−4.08, the ozone's Chappuis band (300 DU, its cross-section
// tabulated below [1e-21 cm²], a few per cent of rounding) and the game's own aerosols, seen by the CIE 1931 observer (Wyman, Sloan and
// Shirley's 2013 fits), in linear sRGB over the Sun's above the air.
const lobe = (x: number, m: number, a: number, b: number) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2);
const cie = (l: number) => [
  1.056 * lobe(l, 599.8, 0.0264, 0.0323) + 0.362 * lobe(l, 442, 0.0624, 0.0374) - 0.065 * lobe(l, 501.1, 0.049, 0.0382),
  0.821 * lobe(l, 568.8, 0.0213, 0.0247) + 0.286 * lobe(l, 530.9, 0.0613, 0.0322),
  1.217 * lobe(l, 437, 0.0845, 0.0278) + 0.681 * lobe(l, 459, 0.0385, 0.0725),
];
const CHAPPUIS = [
  ...[380, 0, 420, 0.03, 440, 0.12, 460, 0.35, 480, 0.7, 500, 1.2, 520, 1.8, 540, 2.9, 560, 3.9, 575, 4.7, 590, 4.6, 603, 5.1],
  ...[620, 4, 640, 3, 660, 2.1, 680, 1.4, 700, 0.9, 740, 0.4, 780, 0.2],
];
const DU300 = 8.07e18 * 1e-21;
const ozone = (l: number) => {
  let k = 2;
  while (CHAPPUIS[k]! < l) k += 2;
  const [a, x, b, y] = CHAPPUIS.slice(k - 2, k + 2) as [number, number, number, number];
  return x + ((y - x) * (l - a)) / (b - a);
};
const rgb = (through: (nm: number) => number) => {
  const c = [0, 0, 0];
  for (let l = 380; l <= 760; l += 2) {
    const s = through(l) / (l ** 5 * (Math.exp(1.4388e7 / (l * 5772)) - 1));
    cie(l).forEach((v, i) => (c[i]! += s * v));
  }
  const [x, y, z] = c as [number, number, number];
  return [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z];
};
const above = rgb(() => 1);
const seen = (through: (nm: number) => number) => rgb(through).map((v, i) => v / above[i]!);

test("the ozone's three depths are the spectrum's, one column to ten", () => {
  for (const columns of [1, 3, 10]) {
    const t = seen((l) => Math.exp(-columns * DU300 * ozone(l))).map((v) => -Math.log(v) / columns);
    [2.64e-6, 1.66e-6, 0].forEach((b, i) => expect(Math.abs(t[i]! - b * 15000)).toBeLessThan(0.001));
  }
});

test("the molecules' three depths are the spectrum's within 6 %, one column to ten (the 680, 550, 440 nm of before: 9 to 11 % off at one)", () => {
  const depth = (columns: number) => seen((l) => Math.exp(-columns * 0.0973 * (550 / l) ** 4.08)).map((v) => -Math.log(v) / columns);
  for (const columns of [1, 3, 10])
    depth(columns).forEach((t, i) => expect(Math.abs(([6.35e-6, 12.41e-6, 29.7e-6][i]! * 8000) / t - 1)).toBeLessThan(0.06));
  depth(1).forEach((t, i) => expect(Math.abs(([5.802e-6, 13.558e-6, 33.1e-6][i]! * 8000) / t - 1)).toBeGreaterThan(0.08));
});

test("the Sun from 30° to 3°: its red over its green within 11 % of the spectrum's (the old ozone: over 30 % too red from 5° down)", () => {
  for (const deg of [30, 15, 10, 5, 3]) {
    const s = Math.sin((deg * Math.PI) / 180);
    // (the slant columns: Kasten and Young's air mass, the ozone's shell at 25 km; the game's: its own integral)
    const air = 1 / (s + 0.50572 * (deg + 6.07995) ** -1.6364);
    const shell = 1 / Math.sqrt(1 - (1 - s * s) * (EARTH_RM / (EARTH_RM + 25e3)) ** 2);
    const [r, g] = seen((l) => Math.exp(-air * (0.0973 * (550 / l) ** 4.08 + 0.028) - shell * DU300 * ozone(l)));
    const game = opticalDepthExact(EARTH_RM, s, 4000).map((t) => Math.exp(-t));
    expect(Math.abs(game[0]! / game[1]! / (r! / g!) - 1)).toBeLessThan(0.11);
    // (the witness: the ozone as it was until 27 Dec 2026, with the molecules)
    const old = [5.802e-6 + 1.22e-6, 13.558e-6 + 3.53e-6].map((b) => Math.exp(-air * (b * 8000 + 0.028)));
    if (deg <= 5) expect(old[0]! / old[1]! / (r! / g!)).toBeGreaterThan(1.3);
  }
});
