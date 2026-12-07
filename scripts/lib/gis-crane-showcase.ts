// Authored crane meshes for the offline KML examples. glTF coordinates are metres, Y up, jib along +X.
import { type Box, type Channel, type NodeSpec, type V3, writeCraneGlb } from "./gis-crane-model";

enum Mat {
  Paint,
  Brace,
  Trim,
  Steel,
  Galvanised,
  Concrete,
  Glass,
  Seal,
  Cab,
  Hook,
  Lamp,
  White,
}

interface CraneForm {
  mast: number;
  reach: number;
  tail: number;
  foot: number;
  top: number;
  depth: number;
  width: number;
  peak: number;
  base: "fixed" | "rail" | "trestle" | "mobile";
  paint: "yellow" | "red" | "brown" | "green";
  house?: boolean;
  lettering?: "CLYDEPORT" | "28";
  slewAtBase?: boolean;
}

// Dimensions of these source meshes. KML scales height and radius independently to the documented site.
const FORMS = {
  modern: { mast: 36, reach: 46, tail: 13, foot: 1.15, top: 1.05, depth: 2.15, width: 0.96, peak: 0, base: "fixed", paint: "yellow" },
  rail: { mast: 30, reach: 36, tail: 12, foot: 2.8, top: 1.25, depth: 2.2, width: 0.95, peak: 0, base: "rail", paint: "yellow" },
  hensen: {
    mast: 25,
    reach: 37.5,
    tail: 12,
    foot: 3.2,
    top: 1.42,
    depth: 3.6,
    width: 1.32,
    peak: 0,
    base: "rail",
    paint: "yellow",
    house: true,
  },
  wolff: { mast: 35, reach: 60, tail: 21, foot: 1.4, top: 1.4, depth: 2.35, width: 1.03, peak: 9.5, base: "fixed", paint: "red" },
  finnieston: {
    mast: 42,
    reach: 46,
    tail: 27,
    foot: 6.4,
    top: 4.4,
    depth: 10,
    width: 3.5,
    peak: 0,
    base: "trestle",
    paint: "brown",
    house: true,
    lettering: "CLYDEPORT",
  },
  bremerton: {
    mast: 60,
    reach: 63,
    tail: 36,
    foot: 9.6,
    top: 8.6,
    depth: 15.2,
    width: 5.2,
    peak: 0,
    base: "trestle",
    paint: "green",
    house: true,
    lettering: "28",
  },
  vintage: {
    mast: 16,
    reach: 16,
    tail: 5.7,
    foot: 1.0,
    top: 0.42,
    depth: 1.25,
    width: 0.45,
    peak: 1.8,
    base: "mobile",
    paint: "yellow",
    slewAtBase: true,
  },
} satisfies Record<string, CraneForm>;

export type CraneShape = keyof typeof FORMS;
export type CranePaint = CraneForm["paint"] | "grey" | "red-white";
export const defaultCranePaint = (shape: CraneShape): CranePaint => FORMS[shape].paint;
const PAINT: Record<CranePaint, [string, string, string]> = {
  yellow: ["#e8aa26", "#bd781e", "#f7bf46"],
  red: ["#ba3029", "#8d2527", "#d34333"],
  brown: ["#654039", "#4d3534", "#916051"],
  green: ["#688880", "#46645e", "#93a799"],
  grey: ["#888d91", "#626b72", "#b9bdbb"],
  "red-white": ["#be362f", "#972c2a", "#da5142"],
};

const beam = (a: V3, b: V3, w: number, m = Mat.Paint): Box => ({ a, b, w, m });
const round = (a: V3, b: V3, w: number, m: Mat, sides = 8): Box => ({ a, b, w, m, sides });
const box = (lo: V3, hi: V3, m: Mat, bevel?: number): Box => ({ lo, hi, m, bevel });
const mix = (a: number, b: number, s: number) => a + (b - a) * s;
const span = [-1, 1] as const;

function solidFoot(f: CraneForm): Box[] {
  const out: Box[] = [];
  if (f.base === "rail") {
    // Wheel bogies under a portal base. The rails beyond the wheels are scenery and have no inferred alignment here.
    for (const z of span) {
      const rail = z * (f.foot + 0.95);
      out.push(box([-3.45, 0, rail - 0.13], [3.45, 0.15, rail + 0.13], Mat.Steel, 0.035));
      out.push(box([-3.25, 0.45, rail - 0.37], [3.25, 0.91, rail + 0.37], Mat.Steel, 0.1));
      for (const x of [-2.7, -1.78, 1.78, 2.7]) {
        out.push(round([x, 0.55, rail - 0.28], [x, 0.55, rail + 0.28], 0.8, Mat.Steel, 12));
        out.push(round([x, 0.55, rail - 0.35], [x, 0.55, rail + 0.35], 0.24, Mat.Galvanised));
      }
      for (const x of span) out.push(beam([x * 2.65, 0.83, rail], [x * f.foot, 2.45, z * f.foot], 0.62, Mat.Brace));
    }
    out.push(beam([-3.1, 1.65, 0], [3.1, 1.65, 0], 0.76));
    return out;
  }

  if (f.base === "mobile") {
    out.push(box([-1.9, 0, -0.51], [1.9, 0.36, 0.51], Mat.Steel, 0.09));
    out.push(box([-2.3, 0.32, -1.22], [2.4, 0.67, 1.22], Mat.Steel, 0.15));
    for (const x of [-1.76, 1.8]) for (const z of span) out.push(round([x, 0.58, z * 0.94], [x, 0.58, z * 1.42], 0.92, Mat.Seal, 12));
    return out;
  }

  for (const x of span)
    for (const z of span) {
      const X = f.foot * x;
      const Z = f.foot * z;
      const pad = f.base === "trestle" ? 1.03 : 0.63;
      out.push(box([X - pad, 0, Z - pad], [X + pad, 0.4, Z + pad], Mat.Concrete, 0.13));
      out.push(box([X - pad * 0.79, 0.4, Z - pad * 0.79], [X + pad * 0.79, 0.62, Z + pad * 0.79], Mat.Steel, 0.07));
      for (const dx of span)
        for (const dz of span) {
          const u = X + dx * pad * 0.6;
          const v = Z + dz * pad * 0.6;
          out.push(round([u, 0.61, v], [u, 0.72, v], 0.15, Mat.Galvanised, 6));
        }
    }
  if (f.base === "fixed") {
    out.push(beam([-f.foot, 0.62, -f.foot], [f.foot, 0.62, f.foot], 0.36, Mat.Steel));
    out.push(beam([-f.foot, 0.62, f.foot], [f.foot, 0.62, -f.foot], 0.36, Mat.Steel));
    out.push(box([-0.52, 0.57, -1.6], [0.52, 1.46, -1.23], Mat.Cab, 0.06));
  }
  return out;
}

function mast(f: CraneForm): Box[] {
  const out: Box[] = [];
  const heavy = f.base === "trestle";
  const y0 = f.base === "rail" ? 2.45 : f.base === "mobile" ? 1 : 0.62;
  const bays = Math.ceil((f.mast - y0) / (heavy ? 6.6 : 3.8));
  const leg = heavy ? 0.56 : 0.24;
  const corner = (bay: number, i: number): V3 => {
    const t = bay / bays;
    const w = mix(f.foot, f.top, t);
    return [w * (i < 2 ? -1 : 1), mix(y0, f.mast, t), w * (i === 0 || i === 3 ? -1 : 1)];
  };
  for (let b = 0; b < bays; b++) {
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const a = corner(b, i),
        c = corner(b, j),
        d = corner(b + 1, i),
        e = corner(b + 1, j);
      out.push(beam(a, d, leg), beam(a, c, leg * 0.64, Mat.Trim));
      out.push(beam(b % 2 ? a : c, b % 2 ? e : d, leg * 0.55, Mat.Brace));
      if (heavy) out.push(beam(b % 2 ? c : a, b % 2 ? d : e, leg * 0.46, Mat.Brace));
      // Splice plates separate the mast sections.
      out.push(
        box(
          [d[0]! - leg * 0.59, d[1]! - 0.12, d[2]! - leg * 0.59],
          [d[0]! + leg * 0.59, d[1]! + 0.12, d[2]! + leg * 0.59],
          Mat.Trim,
          0.044,
        ),
      );
    }
    if (!heavy && b % 3 === 1) {
      const [, y] = corner(b + 1, 0);
      deck(out, -0.75, 0.75, y!, 0.78);
    }
  }
  // Internal service ladder. Two continuous rails and regular rungs stay within the mast instead of projecting off the silhouette.
  const ladderZ = -f.top * 0.73;
  for (const x of span) out.push(beam([x * 0.25, y0, ladderZ], [x * 0.25, f.mast, ladderZ], 0.052, Mat.Galvanised));
  for (let y = y0 + 0.25; y < f.mast; y += heavy ? 0.62 : 0.36) {
    out.push(beam([-0.25, y, ladderZ], [0.25, y, ladderZ], 0.037, Mat.Galvanised));
  }
  if (heavy) {
    out.push(box([-1, 1.3, 0.8], [0.5, f.mast - 1, 2.05], Mat.Steel, 0.12));
    out.push(box([-1.07, f.mast - 4.6, 0.72], [0.58, f.mast - 2.1, 2.15], Mat.Brace, 0.12));
  }
  return out;
}

function deck(out: Box[], a: number, b: number, y: number, half: number, z0 = 0): void {
  out.push(box([a, y - 0.1, z0 - half], [b, y, z0 + half], Mat.Steel, 0.05));
  for (const z of [z0 - half + 0.045, z0 + half - 0.045]) {
    out.push(beam([a, y + 1.02, z], [b, y + 1.02, z], 0.045, Mat.Galvanised));
    out.push(beam([a, y + 0.53, z], [b, y + 0.53, z], 0.035, Mat.Galvanised));
    const posts = Math.ceil((b - a) / 1.55);
    for (let i = 0; i <= posts; i++) {
      const x = mix(a, b, i / posts);
      out.push(beam([x, y, z], [x, y + 1.02, z], 0.049, Mat.Galvanised));
    }
  }
}

function jib(f: CraneForm, twoTone: boolean, sign: -1 | 1): Box[] {
  const out: Box[] = [];
  const heavy = f.base === "trestle";
  const length = sign > 0 ? f.reach : f.tail;
  const bays = Math.ceil(length / (heavy ? 4.9 : 3.05));
  const chord = heavy ? 0.42 : 0.19;
  const p = (i: number, k: number): V3 => {
    const t = i / bays;
    const top = k >= 2;
    const y = top ? f.depth * mix(1, heavy ? 0.24 : 0.25, t) : sign > 0 ? 0 : 0.12;
    const w = f.width * mix(1, heavy ? 0.38 : 0.48, t);
    return [t * length * sign, y, w * (k % 2 ? -1 : 1) * (top && !heavy ? 0.44 : 1)];
  };
  for (let i = 0; i < bays; i++) {
    const band = twoTone && Math.floor(i / 2) % 2 === 1;
    const paint = band ? Mat.White : Mat.Paint;
    const brace = band ? Mat.Cab : Mat.Brace;
    for (let k = 0; k < 4; k++) out.push(beam(p(i, k), p(i + 1, k), chord, paint));
    for (const k of [0, 1]) {
      out.push(beam(p(i, k), p(i, k + 2), chord * 0.8, paint));
      const even = i % 2 === 0;
      out.push(beam(p(i, k + (even ? 0 : 2)), p(i + 1, k + (even ? 2 : 0)), chord * 0.73, brace));
    }
    out.push(beam(p(i, 0), p(i, 1), chord * 0.66, paint), beam(p(i, 2), p(i, 3), chord * 0.6, paint));
    out.push(beam(p(i, 1), p(i + 1, 0), chord * 0.53, brace));
  }
  for (const k of [0, 1]) out.push(beam(p(bays, k), p(bays, k + 2), chord * 0.8, Mat.Trim));
  out.push(beam(p(bays, 0), p(bays, 1), chord, Mat.Trim));
  return out;
}

// Painted lettering on the quay-facing machinery rooms, from photographs of the two landmarks.
const GLYPHS: Record<string, string> = {
  C: "011/100/100/100/011",
  L: "100/100/100/100/111",
  Y: "101/101/010/010/010",
  D: "110/101/101/101/110",
  E: "111/100/110/100/111",
  P: "110/101/110/100/100",
  O: "010/101/101/101/010",
  R: "110/101/110/101/101",
  T: "111/010/010/010/010",
  2: "110/001/010/100/111",
  8: "010/101/010/101/010",
};

function lettering(out: Box[], text: string, centre: V3, unit: number): void {
  const [x, y, z] = centre as [number, number, number];
  const width = (text.length * 4 - 1) * unit;
  const facing = Math.sign(z);
  const left = x - (facing * width) / 2;
  Array.from(text).forEach((letter, i) => {
    GLYPHS[letter]!.split("/").forEach((row, j) => {
      for (const match of row.matchAll(/1+/g)) {
        const front = left + facing * (i * 4 + match.index) * unit;
        const back = front + facing * match[0].length * unit;
        const y0 = y + (2 - j) * unit;
        out.push(box([Math.min(front, back), y0, z - 0.012], [Math.max(front, back), y0 + unit, z + 0.012], Mat.White));
      }
    });
  });
}

function machinery(f: CraneForm, twoTone: boolean): Box[] {
  const out = [...jib(f, twoTone, 1), ...jib(f, twoTone, -1)];
  const heavy = f.base === "trestle";
  const w = f.width;
  // Circular slew ring and bolt flanges, separate platforms, hoist drums and grouped ballast.
  const ring = f.top * 2.98;
  if (!f.slewAtBase) {
    out.push(round([0, -0.68, 0], [0, -0.41, 0], ring * 0.92, Mat.Steel, 20));
    out.push(round([0, -0.45, 0], [0, -0.21, 0], ring, Mat.Galvanised, 20));
    out.push(round([0, -0.24, 0], [0, 0.16, 0], ring * 0.87, Mat.Brace, 20));
  }
  deck(out, -f.tail + 0.34, -0.52, 0.56, w + 0.26);
  if (!heavy && f.base !== "mobile") deck(out, -1.55, 1.95, -0.86, 0.56, w + 0.56);

  if (f.house) {
    const x = -f.tail + f.tail * 0.12;
    const y = Math.max(2.2, f.depth * 0.65);
    const length = f.tail * 0.39;
    const side = w * 0.96;
    out.push(box([x, 0.54, -side], [x + length, y, side], Mat.Brace, 0.19));
    out.push(box([x - 0.13, y, -side - 0.14], [x + length + 0.13, y + 0.19, side + 0.14], Mat.Trim, 0.15));
    for (let i = 0; i < 4; i++) {
      const X = x + length * (0.25 + 0.18 * i);
      out.push(box([X - 0.36, y * 0.58, side], [X + 0.36, y * 0.82, side + 0.06], Mat.Glass, 0.03));
    }
    if (f.lettering) {
      const z = f.lettering === "28" ? -side - 0.016 : side + 0.016;
      lettering(out, f.lettering, [x + length * 0.52, y * 0.64, z], f.lettering === "28" ? 0.48 : 0.19);
    }
  } else {
    const x = -f.tail * 0.68;
    out.push(box([x - 0.58, 0.57, -w * 0.85], [x + 0.58, 0.98, w * 0.85], Mat.Steel, 0.08));
    out.push(round([x, 1.15, -w * 0.72], [x, 1.15, w * 0.72], 0.71, Mat.Seal, 12));
    for (const z of span) out.push(round([x, 1.15, z * w * 0.68], [x, 1.15, z * w * 0.76], 0.94, Mat.Galvanised, 12));
    out.push(box([x - 0.72, 0.58, -w], [x - 0.24, 1.63, -w * 0.64], Mat.Cab, 0.05));
  }

  const ballastBottom = heavy ? -3.2 : -1.8;
  for (let i = 0; i < 5; i++) {
    const x = mix(-f.tail + 0.38, -f.tail * 0.77, i / 5);
    const length = (f.tail * 0.23 - 0.38) / 5;
    out.push(box([x, ballastBottom, -w * 0.96], [x + length * 0.9, 0.52, w * 0.96], Mat.Concrete, 0.08));
  }
  if (f.peak > 0) {
    const head = [0.2, f.peak, 0];
    for (const z of span) {
      out.push(beam([-1.3, 0.1, z * w], head, 0.24, Mat.Trim), beam([1.3, 0.08, z * w], head, 0.2));
      out.push(round(head, [-f.tail * 0.92, f.depth * 0.59, z * w * 0.36], 0.085, Mat.Seal));
      out.push(round(head, [f.reach * 0.48, f.depth * 0.66, z * w * 0.34], 0.095, Mat.Steel));
    }
  }
  const lampX = f.reach * 0.98;
  out.push(box([lampX - 0.17, 0.36, -0.15], [lampX + 0.17, 0.54, 0.15], Mat.Steel, 0.05));
  out.push(round([lampX, 0.53, 0], [lampX, 0.69, 0], 0.19, Mat.Lamp, 10));
  return out;
}

function cab(w: number, classic: boolean): Box[] {
  const z = w + 0.12;
  const y = classic ? -2.35 : -2.65;
  const out = [
    box([0.24, y, z], [2.04, y + 0.49, z + 1.34], Mat.Cab, 0.18),
    box([0.17, y + 0.45, z - 0.06], [2.13, y + 1.86, z + 1.36], Mat.Glass, 0.22),
    box([0.13, y + 1.82, z - 0.1], [2.18, y + 2.04, z + 1.4], Mat.Cab, 0.2),
    box([0.15, y + 0.44, z - 0.065], [2.15, y + 0.52, z + 1.37], Mat.Seal, 0.21),
    box([0.17, y + 0.5, z + 0.02], [0.42, y + 1.86, z + 1.33], Mat.Cab, 0.09),
    box([0.82, y + 0.54, z + 1.352], [0.91, y + 1.81, z + 1.416], Mat.Seal),
    beam([1.95, y + 0.52, z + 0.57], [1.95, y + 1.82, z + 0.57], 0.065, Mat.Seal),
    beam([0.36, y + 1.6, z + 0.27], [-0.71, y + 2.54, z + 0.27], 0.15, Mat.Steel),
    beam([1.67, y + 1.75, z + 1.14], [0.98, y + 2.49, z + 0.08], 0.13, Mat.Steel),
  ];
  deck(out, -0.72, 0.2, y + 0.12, 0.62, z + 0.66);
  return out;
}

function hookBlock(heavy: boolean): Box[] {
  const w = heavy ? 0.67 : 0.42;
  const boxes = [box([-w, -0.51, -0.27], [w, 0.02, 0.27], Mat.Hook, 0.12)];
  for (const z of span) {
    boxes.push(round([0, -0.31, z * 0.27], [0, -0.31, z * 0.3], 0.38, Mat.Steel, 12));
    boxes.push(round([0, -0.31, z * 0.29], [0, -0.31, z * 0.34], 0.16, Mat.Galvanised));
  }
  // Faceted curved forged hook and safety latch. The rounded laminations overlap deliberately at the bend.
  const path = [
    [0, -0.48],
    [0, -0.77],
    [-0.14, -0.99],
    [-0.1, -1.22],
    [0.07, -1.36],
    [0.3, -1.31],
    [0.42, -1.17],
    [0.42, -1.0],
  ];
  for (let i = 0; i < path.length - 1; i++)
    boxes.push(round([...path[i]!, 0], [...path[i + 1]!, 0], mix(0.26, 0.105, i / path.length), Mat.Steel));
  boxes.push(beam([0.41, -1.02, 0], [0.12, -0.64, 0], 0.055, Mat.Trim));
  return boxes;
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function rgba(hex: string): number[] {
  return [1, 3, 5].map((at) => toLinear(Number.parseInt(hex.slice(at, at + 2), 16) / 255)).concat(1);
}

export function showcaseCraneGlb(shape: CraneShape, paint?: CranePaint): Uint8Array {
  const f: CraneForm = FORMS[shape];
  const livePaint = paint ?? f.paint;
  const heavy = f.base === "trestle";
  const forward = f.reach;
  const first = forward * 0.24;
  const last = forward * 0.76;
  const dropHigh = f.mast * 0.16;
  const dropLow = f.mast * 0.62;
  const cableTop = -0.82;
  const falls = heavy ? [-0.42, -0.14, 0.14, 0.42] : [-0.15, 0.15];
  const bogie: Box[] = [
    box([-0.64, cableTop, -0.49], [0.64, -0.37, 0.49], Mat.Brace, 0.075),
    box([-0.79, -0.6, -0.37], [0.79, -0.17, 0.37], Mat.Steel, 0.05),
  ];
  for (const x of [-0.54, 0.54]) for (const z of span) bogie.push(round([x, -0.19, z * 0.32], [x, -0.19, z * 0.53], 0.32, Mat.Steel, 10));

  const nodes: NodeSpec[] = [
    { name: "Footing", boxes: solidFoot(f), children: [1] },
    { name: "Base rotation", boxes: f.slewAtBase ? [round([0, 0.65, 0], [0, 1.02, 0], 2.56, Mat.Steel, 16)] : undefined, children: [2] },
    { name: "Tower with access ladder", boxes: mast(f), children: [3] },
    {
      name: "Slewing jib and machine deck",
      t: [0, f.mast, 0],
      boxes: [...machinery(f, livePaint === "red-white"), ...cab(f.width, heavy)],
      children: [4],
    },
    { name: "Travelling trolley", t: [first, 0, 0], boxes: bogie, children: [5, 6] },
    {
      name: "Hoist falls",
      t: [0, cableTop, 0],
      s: [1, dropHigh, 1],
      boxes: falls.map((x) => round([x, -1, 0], [x, 0, 0], heavy ? 0.071 : 0.047, Mat.Seal, 6)),
    },
    { name: "Pulley block and forged hook", t: [0, cableTop - dropHigh, 0], boxes: hookBlock(heavy) },
  ];
  // Separate eased slew, trolley and hoist phases. Cable length and block translation use exactly the same samples.
  const times = Array.from({ length: 49 }, (_, i) => i);
  const smooth = (t: number, a: number, b: number, c: number, d: number) => {
    const s = t < c ? (t - a) / (b - a) : (d - t) / (d - c);
    const v = Math.max(0, Math.min(1, s));
    return v * v * (3 - 2 * v);
  };
  const trolley = (t: number) => mix(first, last, smooth(t, 3, 17, 34, 46));
  const drop = (t: number) => mix(dropHigh, dropLow, smooth(t, 10, 23, 28, 42));
  const channels: Channel[] = [
    {
      node: f.slewAtBase ? 1 : 3,
      path: "rotation",
      interp: "LINEAR",
      times,
      values: times.flatMap((t) => {
        const a = smooth(t, 1, 21, 26, 48) * (heavy ? Math.PI / 7 : Math.PI / 3.25);
        return [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
      }),
    },
    { node: 4, path: "translation", interp: "LINEAR", times, values: times.flatMap((t) => [trolley(t), 0, 0]) },
    { node: 5, path: "scale", interp: "LINEAR", times, values: times.flatMap((t) => [1, drop(t), 1]) },
    { node: 6, path: "translation", interp: "LINEAR", times, values: times.flatMap((t) => [0, cableTop - drop(t), 0]) },
  ];
  const colours = [
    ...PAINT[livePaint],
    "#403c36",
    "#989a92",
    "#aaa395",
    "#33454d",
    "#2c2d2b",
    "#d8d1b6",
    "#b33c2c",
    "#e7a12d",
    "#e4e0d3",
  ].map(rgba);
  return writeCraneGlb(nodes, colours, channels);
}
