// Builds SOHO's launcher (assets/soho/atlas.bin): bun scripts/build-atlas-model.ts
//
// The Atlas IIAS AC-121 as it stood on pad 36B: its tank of thin steel, its booster package, one Castor IVA, one half of its fairing with the
// mission's emblem; the Centaur is with the probe (build-soho-model.ts). Sizes: src/soho/atlas.ts (the Atlas Mission Planner's Guide); shapes, colours
// and lettering read on NASA's photographs of this very rocket (KSC-95PC-1746 to 1748, PL95C-11578 to 11596). The organisations' marks on the
// emblem are only spelled out.
//
// In the probe's frame [m]: x up the nose, ±y the sides of the engines and of the emblem, +z the side of the umbilicals (soho/atlas.ts stationX).
// The four Castors are one, built on +z and turned about x where it is drawn (launcher.ts); the fairing's other half is this one, half a turn on.
//
// Out, gzipped, little endian: "SOHL", u32 version 1, u32 groups, u32 levels; per group and level u32 first index, u32 indices; u32 vertices, u32
// indices; vertices × 24 bytes as soho.bin's, their part a launcher part (soho/launcher.ts); indices u32.

import { gzipSync } from "bun";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { RADIUS, SRB_LENGTH, STATION, stationX } from "../src/soho/atlas";
import { LAUNCHER_GROUPS, type LauncherGroup } from "../src/soho/launcher";
import { KIND } from "../src/soho/parts";
import { add, bakeSky, box, cross, disc, hash, ix, lathe, type Mat, mats, mul, surface, tube, unit, type V, vm, vn, vp } from "./soho/mesh";

import { blob, GLYPH, onSkin, type Pt, quad, round, type Skin, strip, stroke, word } from "./soho/lettering";

const S = stationX;
const UP: V = [1, 0, 0];
const hard = (part: LauncherGroup, kind: number, col: V): Mat => ({ part, kind, col });
const WHITE: V = [0.9, 0.9, 0.87];
const white = (g: LauncherGroup) => hard(g, KIND.white, WHITE);
const steel = (g: LauncherGroup) => hard(g, KIND.steel, [0.78, 0.78, 0.8]);
const alu = (g: LauncherGroup) => hard(g, KIND.aluminium, [0.74, 0.74, 0.76]);
const dark = (g: LauncherGroup) => hard(g, KIND.black, [0.1, 0.1, 0.11]);
const bell = (g: LauncherGroup) => hard(g, KIND.titanium, [0.42, 0.39, 0.36]);
const flame = (g: LauncherGroup) => hard(g, KIND.bell, [0.2, 0.18, 0.17]);
const DEG = Math.PI / 180;
const prof = (from: number, pts: [number, number][]): [number, number][] => pts.map(([s, r]) => [s - from, r]);
const shell = (m: Mat, from: number, pts: [number, number][], n = 96, inside = false) =>
  lathe(m, [S(from), 0, 0], UP, prof(from, pts), n, inside);
/** a bell from its throat to its lip: [along, radius] */
const bellOf = (len: number, r0: number, r1: number, k = 0.6): [number, number][] =>
  Array.from({ length: 15 }, (_, i) => [(len * i) / 14, r0 + (r1 - r0) * (i / 14) ** k]);

// ------------------------------------------------------------------------------------ the Atlas: the tank, the interstage
const from: Record<string, number> = {};
from.atlas = ix.length;
{
  const g = "atlas" as const;
  const r = RADIUS.tank;
  // the tank: steel sheets welded in rings; the bulkheads' ends
  const rings = 17;
  for (let i = 0; i < rings; i++) {
    const a = STATION.tank + ((STATION.isa - STATION.tank) * i) / rings;
    const b = STATION.tank + ((STATION.isa - STATION.tank) * (i + 1)) / rings;
    shell(
      steel(g),
      a,
      [
        [a, r],
        [b - 0.012, r],
      ],
      128,
    );
    shell(
      hard(g, KIND.steel, [0.6, 0.6, 0.62]),
      b - 0.012,
      [
        [b - 0.012, r],
        [b - 0.006, r + 0.004],
        [b, r],
      ],
      128,
    );
  }
  shell(
    alu(g),
    STATION.tank - 0.55,
    [
      [STATION.tank - 0.55, 0.35],
      [STATION.tank - 0.45, 0.9],
      [STATION.tank - 0.2, 1.34],
      [STATION.tank, r],
    ],
    96,
  );
  // the ring its four Castors are held to
  shell(
    white(g),
    9.75,
    [
      [9.75, r],
      [9.75, r + 0.05],
      [9.95, r + 0.05],
      [9.95, r],
    ],
    128,
  );
  // the interstage: skin and stringers, 72 of them, its two rings
  shell(
    hard(g, KIND.white, [0.86, 0.86, 0.84]),
    STATION.isa,
    [
      [STATION.isa, r + 0.012],
      [STATION.centaur, r + 0.012],
    ],
    144,
  );
  shell(
    hard(g, KIND.black, [0.3, 0.3, 0.31]),
    STATION.isa,
    [
      [STATION.isa, r - 0.03],
      [STATION.centaur, r - 0.03],
    ],
    96,
    true,
  );
  for (const [a, b] of [
    [STATION.isa - 0.02, STATION.isa + 0.07],
    [STATION.centaur - 0.52, STATION.centaur],
  ] as const)
    shell(
      white(g),
      a,
      [
        [a, r],
        [a, r + 0.045],
        [b, r + 0.045],
        [b, r],
      ],
      144,
    );
  for (let i = 0; i < 72; i++) {
    const a = ((i + 0.5) / 72) * 2 * Math.PI;
    const n: V = [0, Math.cos(a), Math.sin(a)];
    const t: V = [0, -Math.sin(a), Math.cos(a)];
    box(
      white(g),
      add([S((STATION.isa + 0.07 + STATION.centaur - 0.52) / 2), 0, 0], n, r + 0.026),
      [(STATION.centaur - 0.59 - STATION.isa) / 2, 0.02, 0.022],
      { ax: [UP, n, t], r: 0.006 },
    );
  }
  // the two equipment pods, on the engines' sides: a fairing 7.9 m long over the insulated boxes
  for (const s of [1, -1]) {
    const c = (st: number, h: number): V => [S(st), s * h, 0];
    const cone: [number, number][] = [
      [10.95, 0.5],
      [11.4, 0.44],
      [11.9, 0.29],
      [12.25, 0.14],
      [12.4, 0.03],
      [12.41, 0],
    ];
    const hub = r + 0.12;
    lathe(white(g), c(10.65, hub), UP, [[0, 0.51], ...cone.map(([a, q]): [number, number] => [a - 10.65, q])], 48);
    lathe(
      hard(g, KIND.black, [0.24, 0.17, 0.1]),
      c(4.55, hub),
      UP,
      [
        [0, 0.3],
        [0.02, 0.5],
        [6.1, 0.5],
      ],
      48,
    );
    for (const st of [5.9, 7.4, 8.9])
      lathe(
        hard(g, KIND.black, [0.36, 0.28, 0.18]),
        c(st, hub),
        UP,
        [
          [0, 0.5],
          [0.01, 0.512],
          [0.05, 0.512],
          [0.06, 0.5],
        ],
        48,
      );
    for (const z of [0.28, -0.28])
      box(hard(g, KIND.black, [0.16, 0.12, 0.08]), [S(10.0), s * (hub + 0.42), z * 0.75], [0.42, 0.02, 0.12], { r: 0.01 });
    // its cable tunnel, up to the interstage, a slim cap at its head
    box(white(g), [S(18.4), s * (r + 0.05), 0], [6.1, 0.055, 0.1], { r: 0.03 });
    lathe(
      white(g),
      [S(24.3), s * (r + 0.03), 0],
      UP,
      [
        [0, 0.13],
        [0.6, 0.13],
        [1.5, 0.05],
        [1.9, 0],
      ],
      24,
    );
  }
  // the lines outside: the oxygen's down to the engines, two pressure lines
  const lox = 128 * DEG;
  tube(white(g), round(4.2, lox, r + 0.24), round(11.7, lox, r + 0.24), 0.19, 24);
  lathe(
    white(g),
    round(11.7, lox, r + 0.24),
    unit([0.75, -Math.cos(lox) * 0.66, -Math.sin(lox) * 0.66]),
    [
      [0, 0.19],
      [0.3, 0.17],
      [0.36, 0],
    ],
    24,
  );
  for (const st of [5.2, 7.2, 9.2, 11.2]) shell2(alu(g), st, lox, r + 0.24, 0.205);
  for (const a of [52, 232]) {
    tube(alu(g), round(4.7, a * DEG, r + 0.05), round(24.6, a * DEG, r + 0.05), 0.032, 12);
    for (let st = 6; st < 24.5; st += 1.5) box(alu(g), round(st, a * DEG, r + 0.03), [0.04, 0.05, 0.05], { r: 0.008 });
  }
  // the interstage's roll thrusters, its vents
  for (const a of [38, 142, 218, 322]) {
    const n: V = [0, Math.cos(a * DEG), Math.sin(a * DEG)];
    box(white(g), round(26.2, a * DEG, r + 0.1), [0.28, 0.11, 0.14], { ax: [UP, n, cross(UP, n)], r: 0.03 });
    disc(dark(g), round(26.0, a * DEG, r + 0.215), n, 0.055, 16);
  }
  for (const a of [75, 255]) disc(dark(g), round(25.7, a * DEG, r + 0.032), [0, Math.cos(a * DEG), Math.sin(a * DEG)], 0.07, 20);
  // the retrorockets that pull it back, eight, under small covers
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * 2 * Math.PI;
    const o = round(4.75, a, r + 0.09);
    lathe(
      white(g),
      o,
      UP,
      [
        [-0.02, 0],
        [0, 0.085],
        [0.42, 0.085],
        [0.6, 0.02],
        [0.61, 0],
      ],
      16,
    );
  }
  // the sustainer: its chamber, its bell, alone in the middle once the package has gone
  const e: V = [S(3.9), 0, 0];
  lathe(
    alu(g),
    e,
    [-1, 0, 0],
    [
      [-0.2, 0],
      [-0.2, 0.34],
      [0.35, 0.34],
      [0.5, 0.22],
      [0.95, 0.2],
      [1.2, 0.115],
    ],
    40,
  );
  lathe(
    bell(g),
    e,
    [-1, 0, 0],
    bellOf(2.55, 0.115, 0.61).map(([a, q]) => [a + 1.2, q]),
    72,
  );
  lathe(
    flame(g),
    e,
    [-1, 0, 0],
    bellOf(2.55, 0.105, 0.6).map(([a, q]) => [a + 1.2, q]),
    72,
    true,
  );
  for (const t of [1.0, 1.7, 2.3]) {
    const q = 0.115 + 0.495 * (t / 2.55) ** 0.6;
    lathe(
      bell(g),
      add(e, UP, -(1.2 + t)),
      [-1, 0, 0],
      [
        [0, q],
        [0.015, q + 0.025],
        [0.05, q + 0.025],
        [0.065, q],
      ],
      72,
    );
  }
  // the lettering of the interstage, both sides: MARTIN, downwards
  for (const side of [23, 203]) {
    const skin = onSkin(side * DEG, 0, () => r + 0.052);
    word(hard(g, KIND.white, [0.05, 0.05, 0.06]), skin, "MARTIN", [-0.2, 28.02 - 0.37], 0.33, 0.065, { down: 0.47, wide: 0.36 });
  }
}
function shell2(m: Mat, st: number, a: number, r: number, q: number) {
  lathe(
    m,
    round(st, a, r),
    UP,
    [
      [0, q - 0.02],
      [0, q + 0.02],
      [0.06, q + 0.02],
      [0.06, q - 0.02],
    ],
    24,
  );
}

// ------------------------------------------------------------------------------------ the booster package: skirt, two nacelles, two chambers
from.package = ix.length;
{
  const g = "package" as const;
  const r = RADIUS.tank;
  shell(
    white(g),
    1.35,
    [
      [1.35, r + 0.02],
      [2.52, r + 0.02],
      [2.54, r + 0.045],
      [2.66, r + 0.045],
      [2.68, r + 0.02],
      [4.56, r + 0.02],
      [4.56, r - 0.03],
    ],
    128,
  );
  shell(
    dark(g),
    1.35,
    [
      [1.35, r - 0.02],
      [4.56, r - 0.02],
    ],
    96,
    true,
  );
  for (let i = 0; i < 40; i++) {
    const a = ((i + 0.5) / 40) * 2 * Math.PI;
    if (Math.abs(Math.cos(a)) > 0.86) continue;
    const n: V = [0, Math.cos(a), Math.sin(a)];
    box(white(g), add([S(3.6), 0, 0], n, r + 0.034), [0.9, 0.016, 0.022], { ax: [UP, n, cross(UP, n)], r: 0.005 });
  }
  // (its aft shield, about the sustainer)
  shell(
    alu(g),
    1.35,
    [
      [1.35, 0.78],
      [1.4, 0.8],
      [1.4, r],
    ],
    96,
    true,
  );
  for (const s of [1, -1]) {
    // a nacelle: narrow at the pod's foot, flaring to the bell — a rounded box between four outlines
    const at: [number, number, number, number][] = [
      // station, half width, inner, outer (from the axis)
      [4.55, 0.42, 1.2, 2.16],
      [4.0, 0.47, 1.2, 2.2],
      [2.62, 0.62, 1.2, 2.3],
      [2.6, 0.64, 1.2, 2.32],
      [0.72, 0.72, 1.2, 2.44],
    ];
    const edge = (u: number, k: number): V => {
      const i = Math.min(at.length - 2, Math.floor(k));
      const f = k - i;
      const mix = (j: 0 | 1 | 2 | 3) => at[i]![j] + (at[i + 1]![j] - at[i]![j]) * f;
      const [st, w, a, b] = [mix(0), mix(1), mix(2), mix(3)];
      // (a squared oval about its middle)
      const t = 2 * Math.PI * u;
      const p = 0.42;
      const c = Math.cos(t);
      const q = Math.sin(t);
      const y = (a + b) / 2 + ((b - a) / 2) * Math.sign(c) * Math.abs(c) ** p;
      const z = w * Math.sign(q) * Math.abs(q) ** p;
      return [S(st), s * y, z];
    };
    for (let k = 0; k + 1 < at.length; k++) surface(white(g), (u, v) => edge(u, k + v), 72, 2, { wrap: true, flip: s > 0 });
    surface(
      dark(g),
      (u, v) => {
        const p = edge(u, at.length - 1.0001);
        const c: V = [p[0], s * 1.82, 0];
        return add(mul(p, v), c, 1 - v);
      },
      72,
      1,
      { wrap: true },
    );
    // the access doors, their dark gaps; the number of the flight
    const face: Skin = (u, w, lift) => {
      const st = 1.6 + w;
      const y = 2.32 + ((2.6 - st) / 1.88) * 0.12;
      return [S(st), s * (y + lift + 0.004), s * u];
    };
    quad(
      hard(g, KIND.black, [0.3, 0.22, 0.12]),
      face,
      [
        [-0.32, 0.86],
        [0.32, 0.86],
        [0.32, 1.02],
        [-0.32, 1.02],
      ],
      0.006,
      2,
    );
    word(hard(g, KIND.white, [0.12, 0.12, 0.13]), face, "121", [-0.33, -0.5], 0.44, 0.06, { wide: 0.17, gap: 0.09 });
    // the chamber and its bell, canted out a hair
    const e: V = [S(3.2), s * 1.78, 0];
    lathe(
      alu(g),
      e,
      [-1, 0, 0],
      [
        [-0.3, 0],
        [-0.3, 0.3],
        [0.4, 0.3],
        [0.7, 0.24],
        [0.95, 0.2],
      ],
      40,
    );
    const d = unit([-1, 0.01 * s, 0]);
    lathe(bell(g), add(e, UP, -0.95), d, bellOf(2.25, 0.2, 0.6, 0.62), 80);
    lathe(flame(g), add(e, UP, -0.95), d, bellOf(2.25, 0.19, 0.59, 0.62), 80, true);
    for (const t of [1.3, 1.75, 2.18]) {
      const q = 0.2 + 0.4 * (t / 2.25) ** 0.62;
      lathe(
        bell(g),
        add(add(e, UP, -0.95), d, t),
        d,
        [
          [0, q],
          [0.012, q + 0.028],
          [0.05, q + 0.028],
          [0.062, q],
        ],
        80,
      );
    }
    // the turbine's exhaust, beside it
    tube(bell(g), [S(1.5), s * 1.15, 0.5], [S(0.55), s * 1.2, 0.55], 0.11, 20, false);
  }
}

// ------------------------------------------------------------------------------------ a Castor IVA, on +z
from.castor = ix.length;
{
  const g = "castor" as const;
  const o: V = [0, 0, RADIUS.srbAt];
  const R = RADIUS.srb;
  const at = (st: number): V => add(o, UP, S(st));
  const f = STATION.srb;
  const nose = f + SRB_LENGTH;
  lathe(
    white(g),
    at(f + 0.95),
    UP,
    [
      [0, R - 0.03],
      [0, R + 0.012],
      [0.1, R + 0.012],
      [0.12, R],
      [4.1, R],
      [4.11, R + 0.006],
      [4.17, R + 0.006],
      [4.18, R],
      [8.42, R],
      [8.43, R + 0.01],
      [8.5, R + 0.01],
    ],
    72,
  );
  // the nose: a cone cut square, tilted a little to the tank in truth — straight here
  lathe(
    white(g),
    at(f + 9.45),
    UP,
    [
      [0, R + 0.01],
      [0.48, R - 0.115],
      [0.49, R - 0.108],
      [0.52, R - 0.108],
      [0.53, R - 0.12],
      [1.6, 0.12],
      [1.72, 0.075],
      [nose - f - 9.45, 0],
    ],
    72,
  );
  // its tail skirt, its bell turned out 11°
  lathe(
    hard(g, KIND.white, [0.7, 0.68, 0.64]),
    at(f + 0.95),
    [-1, 0, 0],
    [
      [0, R - 0.02],
      [0.32, R - 0.02],
      [0.34, 0.36],
    ],
    64,
  );
  const out = unit([-Math.cos(11 * DEG), 0, Math.sin(11 * DEG)]);
  const e = at(f + 1.0);
  lathe(
    hard(g, KIND.black, [0.2, 0.19, 0.18]),
    e,
    out,
    [
      [0.25, 0.2],
      [0.4, 0.27],
      [0.7, 0.38],
      [1.02, 0.47],
      [1.05, 0.47],
    ],
    64,
  );
  lathe(
    flame(g),
    e,
    out,
    [
      [0.25, 0.18],
      [0.4, 0.25],
      [0.7, 0.36],
      [1.05, 0.45],
    ],
    64,
    true,
  );
  // the struts to the rings, the raceway
  for (const st of [9.85, 2.6])
    for (const y of [0.24, -0.24]) box(alu(g), [S(st), y, RADIUS.srbAt - R - 0.06], [0.07, 0.05, 0.13], { r: 0.012 });
  box(white(g), [S(6.2), 0, RADIUS.srbAt - R - 0.03], [3.7, 0.07, 0.035], { r: 0.012 });
}

// ------------------------------------------------------------------------------------ half the fairing, on +y: the skin, the emblem, the inside
from.fairing = ix.length;
{
  const g = "fairing" as const;
  const R = RADIUS.fairing;
  const coneR = (st: number) => {
    const capR = 0.52;
    return R + ((capR - R) * (st - STATION.cone)) / (STATION.cap - STATION.cone);
  };
  const skinR = (st: number) =>
    st < STATION.cylinder
      ? 1.565 + ((R - 1.565) * (st - STATION.fairing)) / (STATION.cylinder - STATION.fairing)
      : st < STATION.cone
        ? R
        : st < STATION.cap
          ? coneR(st)
          : 0.52 * Math.sqrt(Math.max(0, 1 - ((st - STATION.cap) / (STATION.nose - STATION.cap)) ** 1.9));
  const half = (m: Mat, a: number, b: number, nv: number, off = 0, inside = false, nu = 96) =>
    surface(m, (u, v) => round(a + (b - a) * v, (u - 0.5) * Math.PI, skinR(a + (b - a) * v) + off), nu, nv, { flip: inside });
  // (frames every so often: a hair proud of the skin)
  const skin = hard(g, KIND.white, [0.9, 0.9, 0.88]);
  half(hard(g, KIND.ribbed, [0.92, 0.92, 0.9]), STATION.fairing + 0.16, STATION.cylinder, 2);
  half(hard(g, KIND.white, [0.84, 0.83, 0.8]), STATION.fairing, STATION.fairing + 0.16, 1);
  half(hard(g, KIND.ribbed, [0.9, 0.9, 0.88]), STATION.cylinder, STATION.cone, 2);
  half(skin, STATION.cone, STATION.cap, 6);
  half(skin, STATION.cap, STATION.nose - 0.002, 16);
  for (const st of [STATION.cylinder, STATION.cone, 41.1, 42.2, 43.3, 44.4, STATION.cap])
    surface(
      hard(g, KIND.white, [0.8, 0.8, 0.78]),
      (u, v) => round(st - 0.02 + 0.04 * v, (u - 0.5) * Math.PI, skinR(st) + 0.007 * Math.sin(Math.PI * v)),
      96,
      2,
    );
  // the inside: the acoustic blankets, their frames
  half(hard(g, KIND.silverMli, [0.8, 0.8, 0.78]), STATION.fairing, STATION.cap, 10, -0.035, true);
  half(hard(g, KIND.silverMli, [0.8, 0.8, 0.78]), STATION.cap, STATION.nose - 0.12, 8, -0.035, true, 48);
  for (let st = STATION.cylinder; st < STATION.cap; st += 0.72)
    surface(alu(g), (u, v) => round(st + 0.05 * v, (u - 0.5) * Math.PI, skinR(st) - 0.036 - 0.03 * Math.sin(Math.PI * v)), 64, 2, {
      flip: true,
    });
  // the edges where the halves part
  for (const s of [1, -1])
    surface(
      alu(g),
      (u, v) => {
        const st = STATION.fairing + (STATION.nose - 0.12 - STATION.fairing) * v;
        return round(st, (s * Math.PI) / 2 + s * 0, Math.max(0, skinR(st) - 0.04 * u));
      },
      1,
      40,
      { flip: s < 0 },
    );
  // the doors of the boattail, its latches; the air's inlet
  for (const a of [-52, -18, 18, 52]) {
    // (a door flush with the skin: its joint alone is seen, and its four screws)
    const t: V = [0, -Math.sin(a * DEG), Math.cos(a * DEG)];
    const door = onSkin(a * DEG, 35.35, skinR);
    const joint = hard(g, KIND.white, [0.5, 0.5, 0.49]);
    const [w, h] = [0.23, 0.2];
    for (const q of [1, -1]) {
      strip(joint, door, [-w, q * h], [w, q * h], 0.014, 0.003);
      strip(joint, door, [q * w, -h], [q * w, h], 0.014, 0.0035);
    }
    for (const d of [-0.12, 0.12]) box(white(g), add(round(34.82, a * DEG, 1.6), t, d), [0.1, 0.03, 0.02], { r: 0.006 });
  }

  // ---- the emblem: 3.07 m square, on the cylinder's middle (photographs 95PC-1746 and PL95C-11578's site view)
  const E = 3.07;
  const em = onSkin(0, STATION.cylinder + 0.37, () => R);
  const navy: V = [0.055, 0.085, 0.2];
  const paint = (col: V) => hard(g, KIND.white, col);
  surface(paint(navy), (u, v) => em((u - 0.5) * E, v * E, 0.005), 40, 2, { flip: true });
  const L = 0.0085;
  // SOHO: its O the Sun, a corona about it
  const heavy = (c: string, x: number, wide: number) => {
    const k = 0.62 / 6;
    const kx = wide / 4;
    for (const line of GLYPH[c]!)
      stroke(
        paint([0.93, 0.93, 0.93]),
        em,
        line.map((p): Pt => [x + p[0] * kx, 0.36 + p[1] * k]),
        0.145,
        L + 0.002,
      );
  };
  heavy("S", -1.35, 0.42);
  heavy("H", 0.2, 0.42);
  blob(
    paint([0.93, 0.93, 0.93]),
    em,
    [1.13, 0.67],
    () => 0.2,
    () => 0.39,
    56,
    L + 0.002,
  );
  const sun: Pt = [-0.42, 0.68];
  const ray = (n: number, a: number, k: number, seed: number) => (t: number) =>
    a * (1 + k * Math.abs(Math.sin((n * t) / 2)) + 0.05 * hash(Math.floor((t * n) / 6.2832), seed, 1, 3));
  blob(paint([0.13, 0.16, 0.29]), em, sun, () => 0, ray(26, 0.55, 0.2, 1), 156, L - 0.0015);
  blob(paint([0.42, 0.33, 0.28]), em, sun, () => 0, ray(22, 0.43, 0.22, 2), 132, L);
  blob(paint([0.9, 0.42, 0.12]), em, sun, () => 0, ray(18, 0.31, 0.3, 3), 108, L + 0.0015);
  blob(
    paint([0.98, 0.72, 0.32]),
    em,
    sun,
    () => 0,
    () => 0.24,
    48,
    L + 0.003,
  );
  blob(
    paint([1, 0.96, 0.84]),
    em,
    sun,
    () => 0,
    () => 0.15,
    40,
    L + 0.0045,
  );
  // the two agencies, spelled: NASA at the left, ESA after a white disc at the right
  word(paint([0.85, 0.87, 0.93]), em, "NASA", [-1.4, 2.66], 0.17, 0.035, { wide: 0.115, gap: 0.05, lift: L });
  blob(
    paint([0.93, 0.93, 0.93]),
    em,
    [0.62, 2.76],
    () => 0,
    () => 0.15,
    36,
    L,
  );
  word(paint([0.93, 0.93, 0.93]), em, "esa", [0.86, 2.68], 0.27, 0.045, { wide: 0.16, gap: 0.06, lift: L });
}

// ------------------------------------------------------------------------------------ the sky's share: the package's and the fairing's insides open
const NV = vp.length / 3;
const groups = LAUNCHER_GROUPS.map((g) => ({ g, first: from[g]! }));
const groupOfTri = (t: number) => {
  let k = 0;
  for (let i = 0; i < groups.length; i++) if (3 * t >= groups[i]!.first) k = i;
  return k;
};
const triGroup = Uint8Array.from({ length: ix.length / 3 }, (_, t) => groupOfTri(t));
const alone = groups.map((_, i) => (t: number) => triGroup[t] === i);
const partOf = (v: number) => groups.findIndex(({ g }) => g === mats[vm[v]!]!.part);
const together = (t: number) => triGroup[t] !== 3;
const sky = bakeSky((v) => (partOf(v) === 3 ? alone[3]! : together));

// ------------------------------------------------------------------------------------ packed
const STRIDE = 24;
const raw = new Uint8Array(NV * STRIDE);
const dv = new DataView(raw.buffer);
for (let v = 0; v < NV; v++) {
  const o = v * STRIDE;
  const m = mats[vm[v]!]!;
  for (let k = 0; k < 3; k++) {
    dv.setFloat32(o + 4 * k, Math.round(vp[3 * v + k]! * 1e4) / 1e4, true);
    dv.setInt8(o + 12 + k, Math.round(vn[3 * v + k]! * 127));
    dv.setUint8(o + 16 + k, Math.round(m.col[k]! * 255));
  }
  dv.setInt8(o + 15, Math.round(sky[v]! * 127));
  dv.setUint8(o + 19, m.kind);
  dv.setUint8(o + 20, partOf(v));
}
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const seen = new Map<string, number>();
const remap = new Uint32Array(NV);
const kept: number[] = [];
for (let v = 0; v < NV; v++) {
  const key = Buffer.from(raw.buffer, v * STRIDE, STRIDE).toString("latin1");
  let id = seen.get(key);
  if (id === undefined) {
    id = kept.length;
    seen.set(key, id);
    kept.push(v);
  }
  remap[v] = id;
}
const pos = new Float32Array(kept.length * 3);
kept.forEach((v, i) => pos.set(vp.slice(3 * v, 3 * v + 3), 3 * i));
const byGroup: number[][] = groups.map(() => []);
for (let t = 0; t < ix.length / 3; t++) {
  const [a, b, c] = [remap[ix[3 * t]!]!, remap[ix[3 * t + 1]!]!, remap[ix[3 * t + 2]!]!];
  if (a !== b && b !== c && c !== a) byGroup[triGroup[t]!]!.push(a, b, c);
}
const levels = byGroup.flatMap((own) => {
  const all = Uint32Array.from(own);
  return [
    all,
    ...(
      [
        [0.2, 0.006],
        [0.04, 0.03],
      ] as const
    ).map(
      ([share, err]) =>
        MeshoptSimplifier.simplify(all, pos, 3, Math.floor((all.length * share) / 3) * 3, err, [
          "Prune",
        ] as never)[0] as Uint32Array<ArrayBuffer>,
    ),
  ];
});
const [re, unique] = MeshoptEncoder.reorderMesh(Uint32Array.from(levels.filter((_, i) => i % 3 === 0).flatMap((l) => [...l])), true, true);
const vb = new Uint8Array(unique * STRIDE);
kept.forEach((v, i) => {
  if (re[i]! !== 0xffffffff) vb.set(raw.subarray(v * STRIDE, (v + 1) * STRIDE), re[i]! * STRIDE);
});
const total = levels.reduce((a, l) => a + l.length, 0);
const idx = new Uint32Array(total);
let at = 0;
const spans = levels.map((l) => {
  l.forEach((i, k) => {
    idx[at + k] = re[i]!;
  });
  at += l.length;
  return [at - l.length, l.length] as const;
});
const head = new DataView(new ArrayBuffer(16 + 8 * spans.length + 8));
new Uint8Array(head.buffer).set(new TextEncoder().encode("SOHL"));
head.setUint32(4, 1, true);
head.setUint32(8, groups.length, true);
head.setUint32(12, 3, true);
spans.forEach(([a, n], i) => {
  head.setUint32(16 + 8 * i, a, true);
  head.setUint32(20 + 8 * i, n, true);
});
head.setUint32(16 + 8 * spans.length, unique, true);
head.setUint32(20 + 8 * spans.length, idx.length, true);
const out = Buffer.concat([new Uint8Array(head.buffer), vb, new Uint8Array(idx.buffer)]);
const gz = gzipSync(out, { level: 9 });
await Bun.write(new URL("../assets/soho/atlas.bin", import.meta.url).pathname, gz);
console.log(
  `${unique} vertices; ${groups
    .map(
      ({ g }, i) =>
        `${g} ${spans
          .slice(3 * i, 3 * i + 3)
          .map((s) => s[1] / 3)
          .join("/")}`,
    )
    .join(", ")} triangles; ${(gz.length / 1e6).toFixed(2)} MB gzip`,
);
