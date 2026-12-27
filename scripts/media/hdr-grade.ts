// An HDR10 film's look (« Atlantis, la nuit », 27 Dec 2026). The game's two outputs do not draw the dark alike: in SDR its curve (« AgX
// punchy », display.wgsl agx) digs the shadows, in the extended range they stay linear (hdrMap) — a night filmed in HDR10 came out grey.
// (For the films shot before the evening of 27 Dec 2026 alone: since then the game's extended range has SDR's shadows itself — display.wgsl
// agxExt —, a newer take graded here would have them dug twice.)
// hdrMap undone, the light of the scene is had back; from it two 3D LUTs (.cube) for ffmpeg: the SDR image as the game shows it, and
// the HDR10 image with the SDR's shadows, its lights untouched. In: PQ, BT.2020 (the film's); out: sRGB BT.709, or PQ BT.2020.
import { M709_2020, pqDecode, pqEncode, SDR_WHITE_NITS } from "../../src/hdr10";

type V3 = [number, number, number];
const mul = (m: readonly number[], v: V3): V3 => [0, 3, 6].map((i) => m[i]! * v[0] + m[i + 1]! * v[1] + m[i + 2]! * v[2]) as V3;
const inverse = (m: readonly number[]) => {
  const [a, b, c, d, e, f, g, h, i] = m as unknown as [number, number, number, number, number, number, number, number, number];
  const k = 1 / (a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g));
  return [
    e * i - f * h,
    c * h - b * i,
    b * f - c * e,
    f * g - d * i,
    a * i - c * g,
    c * d - a * f,
    d * h - e * g,
    b * g - a * h,
    a * e - b * d,
  ].map((x) => x * k);
};
const M2020_709 = inverse(M709_2020);
const luma = (v: V3) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
const step = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
const spread = (v: V3, l: number, k: number) => v.map((x) => Math.max(l + k * (x - l), 0)) as V3;

/** display.wgsl hdrMap (« AgX punchy »): the scene's light to the extended range (1: SDR white) */
export function hdrMap(c: V3, peak: number): V3 {
  const v = spread(c, luma(c), 1.15);
  const m = Math.max(...v),
    knee = Math.min(0.6, 0.5 * peak);
  if (m <= knee) return v;
  const span = peak - knee,
    m2 = knee + span * (1 - Math.exp(-(m - knee) / span)),
    w = 0.75 * step(0.3, 1, (m2 - knee) / span);
  return v.map((x) => (x * m2 * (1 - w)) / m + m2 * w) as V3;
}
/** …undone: its lights' drift to white left in them (undoing it, a division by a quarter, turned the codec's grain in a lit cloud's heart
 *  into yellow blotches; SDR's curve whitens them all the same) */
export function hdrUnmap(o: V3, peak: number): V3 {
  const m2 = Math.min(Math.max(...o), peak * 0.98),
    knee = Math.min(0.6, 0.5 * peak),
    span = peak - knee;
  let v = o;
  if (m2 > knee) {
    const m = knee - span * Math.log(1 - (m2 - knee) / span);
    v = o.map((x) => (x * m) / m2) as V3;
  }
  return spread(v, luma(v), 1 / 1.15);
}
/** display.wgsl agx, punchy, its shadows not kept: the scene's light to SDR's, linear */
export function agxPunchy(c: V3): V3 {
  const A = [0.842479062253094, 0.0784335999999992, 0.0792237451477643, 0.0423282422610123, 0.878468636469772, 0.0791661274605434];
  const B = [0.0423756549057051, 0.0784336, 0.879142973793104];
  const I = [1.19687900512017, -0.0980208811401368, -0.0990297440797205, -0.0528968517574562, 1.15190312990417, -0.0989611768448433];
  const J = [-0.0529716355144438, -0.0980434501171241, 1.15107367264116];
  const v = mul([...A, ...B], c.map((x) => Math.max(x, 1e-10)) as V3).map((x) => {
    const y = (Math.min(Math.max(Math.log2(x), -12.47393), 4.026069) + 12.47393) / 16.499999;
    const y2 = y * y,
      y4 = y2 * y2;
    return Math.max(15.5 * y4 * y2 - 40.14 * y4 * y + 31.96 * y4 - 6.868 * y2 * y + 0.4298 * y2 + 0.1191 * y - 0.00232, 0) ** 1.35;
  }) as V3;
  const l = luma(v);
  return mul([...I, ...J], v.map((x) => l + 1.4 * (x - l)) as V3).map((x) => Math.min(Math.max(x, 0) ** 2.2, 1)) as V3;
}
/** the extended range with SDR's shadows and its colour: under its middle grey the light SDR gives it, its hue as SDR's curve deepens it
 *  (a cloud lit by the flames beige without), the lights as they were */
export function deepen(o: V3, peak: number): V3 {
  const m = Math.max(...o);
  if (m < 1e-9) return [0, 0, 0];
  const c = hdrUnmap(o, peak),
    g = Math.max(...c),
    k = Math.min(1, agxPunchy([g, g, g])[0] / g);
  const t = k + (1 - k) * step(0.12, 0.7, m);
  const s = agxPunchy(c),
    top = Math.max(...s, 1e-9),
    w = step(0.35, 1.2, m);
  return o.map((x, i) => t * (x * w + ((m * s[i]!) / top) * (1 - w))) as V3;
}

/** one of the two LUTs, n points a side (red fastest); `ev`: the shot's exposure moved [EV], in the scene's light */
export function gradeCube(kind: "sdr" | "hdr10", peak = 4, n = 65, ev = 0): string {
  const lines = [`TITLE "hdr-grade ${kind}"`, `LUT_3D_SIZE ${n}`];
  const lin = Array.from({ length: n }, (_, i) => pqDecode(i / (n - 1)) / SDR_WHITE_NITS);
  for (let b = 0; b < n; b++)
    for (let g = 0; g < n; g++)
      for (let r = 0; r < n; r++) {
        const o = mul(M2020_709, [lin[r]!, lin[g]!, lin[b]!]).map((x) => Math.max(x, 0)) as V3;
        const c = hdrUnmap(o, peak).map((x) => x * 2 ** ev) as V3;
        const out =
          kind === "sdr"
            ? agxPunchy(c).map((x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055))
            : mul(M709_2020, deepen(ev ? hdrMap(c, peak) : o, peak)).map((x) => pqEncode(Math.max(x, 0) * SDR_WHITE_NITS));
        lines.push(out.map((x) => x.toFixed(6)).join(" "));
      }
  return `${lines.join("\n")}\n`;
}
