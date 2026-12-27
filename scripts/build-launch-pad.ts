// Launch Complex 39's pad as the Shuttle used it (docs/PLAN-NAVETTE-HELICOPTERES.md N5) → assets/launch/*.bin, one mesh a rigid part:
//   lc39-base   the mound, the hardstand, the flame trench and its deflectors, the launcher's pedestals, the pipes on the pad
//   lc39-field  what stands about: the propellants' spheres and their lines, the water tower, the floodlights, the slidewires' landing
//   lc39-mlp    the mobile launcher platform: its holes, its tail service masts, its hold-down posts, its deck's water
//   lc39-fss    the fixed service structure, its lift, its crane, its lightning mast and catenary, the slidewires' baskets
//   lc39-rss    the rotating service structure and its payload changeout room (hinge at its origin)
//   lc39-oaa, lc39-gox, lc39-hood, lc39-vent, lc39-line   the arms, each about its pivot
// All drawn from NASA's published dimensions (src/launch/layout.ts says which) — no file of anyone's: nothing to license.
//   bun scripts/build-launch-pad.ts [--draft] [part…]        (--draft: a coarse occlusion, to look at the shapes)
import {
  FLOODS,
  FSS,
  FT,
  GOX,
  HOLES,
  LH2,
  LOX,
  MLP,
  moundTriangles,
  OAA,
  POSTS,
  RAMP,
  RSS,
  SIDES,
  SKIRT,
  TRENCH,
  trenchFloor,
  VEHICLE,
  VENT,
  type V3,
  WATER,
} from "../src/launch/layout";
import { add, type Col, cross, MAT, mix, mul, Pad, unit } from "./launch/kit";

const STEEL: Col = [156, 159, 156],
  STEEL_D: Col = [118, 121, 120],
  STEEL_L: Col = [184, 186, 181],
  RAILS: Col = [176, 166, 96],
  CONC: Col = [168, 163, 152],
  CONC_D: Col = [132, 127, 117],
  BRICK: Col = [150, 128, 104],
  WHITE: Col = [222, 222, 216],
  PIPE: Col = [178, 180, 180],
  PIPE_W: Col = [214, 214, 208],
  RUST: Col = [120, 84, 62],
  WARM: Col = [255, 236, 205],
  RED: Col = [255, 34, 20];
const draft = process.argv.includes("--draft");
const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));

// ------------------------------------------------------------------------------------------------------------------------ the base
function base(): Pad {
  const m = new Pad();
  // (the ground's triangles cut finer: the occlusion under the launcher and along the walls is kept by the vertices)
  const cut = (a: V3, b: V3, c: V3, f: (p: V3) => number, mat: (p: V3) => [number, Col], d = 0) => {
    const L = [
      [a, b],
      [b, c],
      [c, a],
    ].map(([p, q]) => Math.hypot(p![0] - q![0], p![1] - q![1]) > f(mix(p!, q!, 0.5)));
    const [ab, bc, ca] = [mix(a, b, 0.5), mix(b, c, 0.5), mix(c, a, 0.5)];
    const go = (...t: V3[]) => cut(t[0]!, t[1]!, t[2]!, f, mat, d + 1);
    if (d > 7 || !L.some(Boolean)) {
      const [k, col] = mat(mul(add(add(a, b), c), 1 / 3));
      m.tri(a, b, c, k as never, col);
    } else if (L[0] && L[1] && L[2]) {
      go(a, ab, ca);
      go(ab, b, bc);
      go(ca, bc, c);
      go(ab, bc, ca);
    } else if (L[0] && L[1]) {
      go(a, ab, c);
      go(ab, b, bc);
      go(ab, bc, c);
    } else if (L[1] && L[2]) {
      go(b, bc, a);
      go(bc, c, ca);
      go(bc, ca, a);
    } else if (L[2] && L[0]) {
      go(c, ca, b);
      go(ca, a, ab);
      go(ca, ab, b);
    } else if (L[0]) {
      go(a, ab, c);
      go(ab, b, c);
    } else if (L[1]) {
      go(b, bc, a);
      go(bc, c, a);
    } else {
      go(c, ca, b);
      go(ca, a, b);
    }
  };
  const near = (p: V3) => (Math.abs(p[0]) < 48 && p[1] > -70 && p[1] < 66 ? 6 : 26);
  for (const t of moundTriangles())
    cut(t.p[0], t.p[1], t.p[2], near, (p) =>
      t.kind === "floor" ? [MAT.brick, BRICK] : [MAT.concrete, t.kind === "flank" ? CONC_D : CONC],
    );
  // the crawlerway's two lanes of river gravel, 40 ft wide, up the ramp and onto the hardstand
  {
    const { n0, n1 } = RAMP;
    const at = (n: number) => (n >= n0 ? 0 : (SKIRT * (n0 - n)) / (n0 - n1)) + 0.07;
    const N = [-84, n0, -160, -200, -250, -300, -360, n1];
    for (const c of [-14, 14])
      for (let i = 0; i + 1 < N.length; i++)
        for (const [a, b] of [
          [c - 6.1, c],
          [c, c + 6.1],
        ] as const) {
          const [q, r] = [N[i]!, N[i + 1]!];
          m.quad([a, r, at(r)], [b, r, at(r)], [b, q, at(q)], [a, q, at(q)], MAT.gravel, [150, 136, 112]);
        }
  }
  // the trench's walls, brick from its floor up; the outer retaining walls' faces are the flanks'
  const w = TRENCH.half;
  const ns: number[] = [];
  for (let n = TRENCH.south; n <= TRENCH.north + 0.01; n += 5) ns.push(n);
  const levels = [0, 0.33, 0.66, 1];
  for (const s of [1, -1])
    for (let i = 0; i + 1 < ns.length; i++)
      for (let k = 0; k + 1 < levels.length; k++) {
        const at = (n: number, t: number): V3 => [s * w, n, trenchFloor(n) * (1 - t)];
        const [a, b, c, d] = [
          at(ns[i]!, levels[k]!),
          at(ns[i + 1]!, levels[k]!),
          at(ns[i + 1]!, levels[k + 1]!),
          at(ns[i]!, levels[k + 1]!),
        ];
        s > 0 ? m.quad(b, a, d, c, MAT.brick, BRICK) : m.quad(a, b, c, d, MAT.brick, BRICK);
      }
  // (the mouth's wing walls, north, opening onto the ground)
  for (const s of [1, -1]) {
    const a: V3 = [s * w, 61, 0],
      b: V3 = [s * (w + 4), 61, 0],
      c: V3 = [s * (w + 10), 84, SKIRT],
      d: V3 = [s * (w + 0.1), 84, SKIRT],
      e: V3 = [s * w, 61, SKIRT];
    if (s > 0) {
      m.tri(e, a, d, MAT.concrete, CONC_D);
      m.quad(a, b, c, d, MAT.concrete, CONC_D);
    } else {
      m.tri(e, d, a, MAT.concrete, CONC_D);
      m.quad(b, a, d, c, MAT.concrete, CONC_D);
    }
  }
  // a kerb along the trench, its removable handrail
  for (const s of [1, -1]) {
    for (let n = TRENCH.south; n < 60; n += 9)
      m.box([s * (w + 0.35) - 0.35, n, 0], [s * (w + 0.35) + 0.35, Math.min(n + 8.8, 61), 0.32], MAT.concrete, CONC);
    for (const [a, b] of [
      [TRENCH.south, -30],
      [30, 60],
    ] as const)
      m.rail(
        [
          [s * (w + 0.5), a, 0.32],
          [s * (w + 0.5), b, 0.32],
        ],
        MAT.steel,
        RAILS,
      );
  }
  // the deflector: an inverted V across the trench — the main engines' side 38 ft high and 72 ft long to the south, the boosters' 42.5 ft
  // and 42 ft to the north —, plated and coated with refractory concrete
  {
    const top = 1.6,
      apex = 0.2;
    const prof = (L: number, H: number) =>
      Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        return [t * L, H * (1 - t) ** 1.7] as const;
      });
    const f = TRENCH.floor;
    for (const [sg, L, H] of [
      [1, 42 * FT, 42.5 * FT * 0.9],
      [-1, 72 * FT, 38 * FT],
    ] as const) {
      const P = prof(L, H);
      for (let i = 0; i + 1 < P.length; i++) {
        const [a, za] = P[i]!,
          [b, zb] = P[i + 1]!;
        const n0 = apex + sg * (top / 2 + a),
          n1 = apex + sg * (top / 2 + b);
        for (let e = -w; e < w - 0.01; e += w / 3) {
          const q: V3[] = [
            [e, n0, f + za],
            [e + w / 3, n0, f + za],
            [e + w / 3, n1, f + zb + 0.05],
            [e, n1, f + zb + 0.05],
          ];
          sg > 0
            ? m.quad(q[1]!, q[0]!, q[3]!, q[2]!, MAT.brick, [118, 104, 90])
            : m.quad(q[0]!, q[1]!, q[2]!, q[3]!, MAT.brick, [118, 104, 90]);
        }
      }
    }
    m.box([-w, apex - top / 2 - 0.05, f + 9], [w, apex + top / 2 + 0.05, f + 38 * FT + 0.2], MAT.steel, STEEL_D);
    // the two side deflectors, on their rails beside the trench's lips: 19.5 ft high, 44 ft long
    for (const s of [1, -1]) {
      const x = s * (w + 2.2);
      m.obox([x, 5.6, 3.1], [0.35, 6.7, 2.95], MAT.brick, [126, 112, 98], unit([1, 0, s * 0.28]), [0, 1, 0], unit([-s * 0.28, 0, 1]));
      for (const n of [0, 5.6, 11.2]) m.beam([x + s * 3.4, n, 0.2], [x + s * 0.4, n, 5.2], 0.3, 0.3, MAT.steel, STEEL_D);
      m.box([s > 0 ? x - 0.4 : x - 3.9, -1.3, 0.05], [s > 0 ? x + 3.9 : x + 0.4, 12.5, 0.35], MAT.steel, STEEL_D);
    }
  }
  // the launcher's six pedestals, and the four columns raised under it at launch
  for (const e of [-16.6, 16.6])
    for (const n of [-20.4, 0, 20.4]) {
      m.lathe(
        [e, n, 0],
        [
          [1.9, 0],
          [1.9, 0.5],
          [1.25, 0.9],
          [1.05, MLP.bottom - 0.7],
          [1.5, MLP.bottom - 0.3],
          [1.5, MLP.bottom],
        ],
        MAT.steel,
        STEEL,
        20,
      );
      for (let k = 0; k < 4; k++) {
        const t = Math.PI / 4 + (k * Math.PI) / 2;
        m.beam(
          [e + 2.6 * Math.cos(t), n + 2.6 * Math.sin(t), 0],
          [e + 0.9 * Math.cos(t), n + 0.9 * Math.sin(t), 4.6],
          0.28,
          0.28,
          MAT.steel,
          STEEL_D,
        );
      }
    }
  for (const e of [-11.5, 11.5]) for (const n of [-13.5, 13.5]) m.tube([e, n, 0], [e, n, MLP.bottom], 0.55, MAT.steel, STEEL_D, 14);
  // the rotating structure's rail: its arc, its bridge over the trench
  {
    const R = RSS.leg,
      [he, hn] = RSS.pivot;
    const at = (t: number, r: number, z: number): V3 => [he + r * Math.cos(t), hn + r * Math.sin(t), z];
    const N = 44;
    for (let i = 0; i < N; i++) {
      const t0 = (RSS.open * i) / N - 0.06,
        t1 = (RSS.open * (i + 1)) / N - 0.06;
      for (const r of [R - 0.8, R + 0.8]) m.beam(at(t0, r, 0.12), at(t1, r, 0.12), 0.16, 0.22, MAT.metal, [120, 116, 112]);
      const mid = at((t0 + t1) / 2, R, 0);
      if (Math.abs(mid[0]) < w + 2.5) m.beam(at(t0, R, -0.75), at(t1, R, -0.75), 3, 1.4, MAT.steel, STEEL_D);
      else m.beam(at(t0, R, 0), at(t1, R, 0), 3.2, 0.1, MAT.concrete, CONC_D);
    }
  }
  // the pad's piping: the sound suppression water's two mains from the tower's foot to the launcher, the propellants' lines on their
  // stanchions, the nitrogen and the air to the towers
  const mains = (o: number) =>
    m.pipe(
      [
        [WATER.e - 14, 62 + o, -9],
        [44 + o, 56, 0.9],
        [30 + o, 40, 0.9],
        [24.6 + o, 26, 0.9],
        [24.6 + o, 18, 0.9],
        [24.6 + o, 18, 8.4],
        [20.9, 18, 8.4],
      ],
      0.6,
      MAT.metal,
      PIPE,
      14,
    );
  mains(0);
  mains(1.7);
  const line = (path: V3[], r: number, col: Col, posts = 6) => {
    m.pipe(path, r, MAT.metal, col, 10);
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = [path[i]!, path[i + 1]!];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let k = 1; k * posts < L; k++) {
        const p = mix(a, b, (k * posts) / L);
        m.beam([p[0], p[1], 0], [p[0], p[1], p[2] - r], 0.16, 0.16, MAT.steel, STEEL_D, undefined, false);
      }
    }
  };
  line(
    [
      [-64, 40, 1.6],
      [-40, 34, 1.6],
      [-22.2, 14, 1.6],
      [-22.2, -4, 1.6],
      [-22.2, -4, 9],
    ],
    0.26,
    PIPE_W,
  );
  line(
    [
      [44, 38, 1.6],
      [34, 26, 1.6],
      [23.4, 8, 1.6],
      [23.4, -4, 1.6],
      [23.4, -4, 9],
    ],
    0.28,
    PIPE_W,
  );
  for (const [o, r] of [
    [0, 0.12],
    [0.4, 0.09],
    [0.75, 0.07],
  ] as const)
    line(
      [
        [-64, -30 + o, 0.8],
        [-38, -14 + o, 0.8],
        [-37, -2 + o, 0.8],
      ],
      r,
      PIPE,
    );
  // boxes, cabins and cabinets on the hardstand, bollards, the cameras' pedestals (the pads' photographs show such; their places chosen)
  const hut = (e: number, n: number, a: number, b: number, h: number, col: Col, mat = MAT.siding) => {
    m.box([e - a / 2, n - b / 2, 0], [e + a / 2, n + b / 2, h], mat, col, 31);
    m.box([e - a / 2 - 0.12, n - b / 2 - 0.12, h], [e + a / 2 + 0.12, n + b / 2 + 0.12, h + 0.14], MAT.steel, STEEL_D);
    m.box([e - 0.5, n - b / 2 - 0.04, 0], [e + 0.5, n - b / 2, 2.1], MAT.steel, STEEL_D, 12);
  };
  hut(-52, 16, 9, 6, 3.6, STEEL_L);
  hut(-54, -6, 6, 9, 3.2, [150, 152, 144]);
  hut(38, -58, 7, 4.5, 3, STEEL_L);
  hut(37, 14, 5, 7, 3, [150, 152, 144]);
  hut(-46, 34, 4, 3, 2.6, [140, 142, 138]);
  for (const [e, n] of [
    [-34, 38],
    [30, 52],
    [32, -34],
    [-38, -82],
    [28, -78],
  ] as const) {
    m.box([e - 0.8, n - 0.8, 0], [e + 0.8, n + 0.8, 1.1], MAT.concrete, CONC, 31);
    m.box([e - 0.35, n - 0.55, 1.1], [e + 0.35, n + 0.55, 1.75], MAT.paint, WHITE, 31);
    m.tube([e, n, 1.45], [e * 0.955, n * 0.955, 1.62], 0.17, MAT.paint, [40, 42, 44], 10, true);
  }
  // the hardstand's handrail along its walls and slopes
  for (const s of SIDES) {
    const [ax, ay] = s.a,
      [bx, by] = s.b;
    m.rail(
      [
        [ax * 0.995, ay * 0.995, 0],
        [bx * 0.995, by * 0.995, 0],
      ],
      MAT.steel,
      RAILS,
    );
  }
  return m;
}

// ----------------------------------------------------------------------------------------------------------------------- the field
function field(): Pad {
  const m = new Pad();
  // (the ground about: 12.6 or 14 m under the hardstand — feet down past the deeper)
  const G = -13;
  const sphere = (c: { e: number; n: number; r: number }, towards: V3, col: Col) => {
    const z = G + c.r + 2.6;
    m.ball([c.e, c.n, z], c.r, MAT.paint, col, 48, 24);
    // its columns, tangent to its equator, braced; its girdle, its stairs round it, its crown's walkway
    const N = 12;
    const foot = (k: number, h: number): V3 => {
      const t = (2 * Math.PI * k) / N;
      return [c.e + (c.r + 0.25) * Math.cos(t), c.n + (c.r + 0.25) * Math.sin(t), h];
    };
    for (let k = 0; k < N; k++) {
      m.tube(foot(k, SKIRT - 1), foot(k, z + 1), 0.42, MAT.paint, col, 12, true);
      m.tube(foot(k, G + 0.6), foot(k + 1, z - 1.5), 0.05, MAT.metal, PIPE, 5);
      m.tube(foot(k + 1, G + 0.6), foot(k, z - 1.5), 0.05, MAT.metal, PIPE, 5);
      m.beam(foot(k, z), foot(k + 1, z), 0.5, 0.35, MAT.paint, col);
    }
    const spiral = (t: number): V3 => {
      const a = 0.6 + 2.5 * t,
        lat = -0.12 + t * 1.42;
      const r = (c.r + 0.7) * Math.cos(lat);
      return [c.e + r * Math.cos(a), c.n + r * Math.sin(a), z + (c.r + 0.7) * Math.sin(lat)];
    };
    for (let i = 0; i < 22; i++) {
      const [a, b] = [spiral(i / 22), spiral((i + 1) / 22)];
      m.beam(a, b, 0.9, 0.08, MAT.grating, STEEL_D);
      for (const h of [0.55, 1.05]) m.beam(add(a, [0, 0, h]), add(b, [0, 0, h]), 0.05, 0.05, MAT.steel, STEEL_L, undefined, false);
      m.beam(a, add(a, [0, 0, 1.05]), 0.05, 0.05, MAT.steel, STEEL_L, undefined, false);
    }
    m.lathe(
      [c.e, c.n, z + c.r - 0.25],
      [
        [2.2, 0],
        [2.2, 0.35],
        [0, 0.35],
      ],
      MAT.steel,
      STEEL_L,
      20,
      true,
    );
    m.tube([c.e, c.n, z + c.r], [c.e, c.n, z + c.r + 2.4], 0.3, MAT.metal, PIPE, 10, true);
    // its bund, its pumps and vaporisers, its line to the pad
    m.box([c.e - c.r - 7, c.n - c.r - 7, SKIRT - 1], [c.e + c.r + 7, c.n + c.r + 7, G + 0.35], MAT.concrete, CONC);
    const d = unit([towards[0] - c.e, towards[1] - c.n, 0]);
    const s: V3 = [-d[1], d[0], 0];
    for (let i = -2; i <= 2; i++) {
      const p = add([c.e, c.n, G + 0.35], add(mul(d, c.r + 4), mul(s, i * 2.4)));
      m.obox(add(p, [0, 0, 0.9]), [1.1, 0.7, 0.9], MAT.steel, STEEL_L, d, s);
      m.tube(add(p, [0, 0, 1.8]), add(p, [0, 0, 2.7]), 0.16, MAT.metal, PIPE, 8, true);
    }
    const a = add([c.e, c.n, G + 1.7], mul(d, c.r - 1));
    m.pipe([add(a, [0, 0, 0.9]), a, [towards[0], towards[1], G + 1.7], towards], 0.32, MAT.metal, PIPE_W, 10);
    const L = Math.hypot(towards[0] - a[0], towards[1] - a[1]);
    for (let q = 6; q < L; q += 9) {
      const p = add(a, mul(d, q));
      m.beam([p[0], p[1], SKIRT], [p[0], p[1], p[2] - 0.3], 0.2, 0.2, MAT.steel, STEEL_D, undefined, false);
    }
  };
  sphere(LOX, [-64, 40, 1.6], WHITE);
  sphere(LH2, [44, 38, 1.6], WHITE);
  // the water tower: 290 ft, 300 000 gal — its tank on its column and four legs
  {
    const W = WATER;
    const z1 = G + W.top;
    m.lathe(
      [W.e, W.n, 0],
      [
        // (a bowl, a drum, a dome)
        ...Array.from({ length: 9 }, (_, i) => {
          const t = (Math.PI / 2) * (i / 8);
          return [W.r * Math.sin(t), z1 - 10 - 4.6 * Math.cos(t)] as const;
        }),
        ...Array.from({ length: 9 }, (_, i) => {
          const t = (Math.PI / 2) * (i / 8);
          return [W.r * Math.cos(t), z1 - 4 + 4 * Math.sin(t)] as const;
        }),
      ],
      MAT.paint,
      WHITE,
      48,
    );
    m.lathe(
      [W.e, W.n, z1 - 10.2],
      [
        [W.r, 0],
        [W.r + 1, 0],
        [W.r + 1, 0.15],
        [W.r, 0.15],
      ],
      MAT.grating,
      STEEL_D,
      24,
      true,
    );
    m.tube([W.e, W.n, SKIRT], [W.e, W.n, z1 - 14], 1.15, MAT.paint, WHITE, 20);
    const leg = (k: number, z: number): V3 => {
      const t = Math.PI / 4 + (k * Math.PI) / 2,
        r = W.r + 5.5 * (1 - (z - G) / (z1 - 10 - G));
      return [W.e + r * Math.cos(t), W.n + r * Math.sin(t), z];
    };
    const Z = [SKIRT, G + 14, G + 28, G + 42, G + 56, G + 69, z1 - 9];
    for (let i = 0; i + 1 < Z.length; i++)
      for (let k = 0; k < 4; k++) {
        m.tube(leg(k, Z[i]!), leg(k, Z[i + 1]!), 0.42, MAT.paint, WHITE, 10);
        if (i < 5) m.tube(leg(k, Z[i + 1]!), leg(k + 1, Z[i + 1]!), 0.2, MAT.paint, WHITE, 8);
        m.tube(leg(k, Z[i]!), leg(k + 1, Z[i + 1]!), 0.045, MAT.metal, PIPE, 4);
        m.tube(leg(k + 1, Z[i]!), leg(k, Z[i + 1]!), 0.045, MAT.metal, PIPE, 4);
      }
    m.ball([W.e, W.n, z1 + 0.5], 0.28, MAT.beacon, RED, 10, 6);
    m.pipe(
      [
        [W.e - 3, W.n - 3, G + 1.2],
        [W.e - 14, 62, G + 1.2],
        [W.e - 14, 62, -9],
      ],
      0.75,
      MAT.metal,
      PIPE,
      14,
    );
  }
  // the floodlights: five masts, each a bank of xenon searchlights towards the vehicle
  for (const [e, n, h] of FLOODS) {
    const z = 0;
    m.truss([e, n, z], [e, n, h], 1.7, 1.7, 9, 0.14, 0.07, MAT.steel, STEEL_L);
    m.deck([e - 2.2, n - 1.6], [e + 2.2, n + 1.6], h, 0.12, MAT.grating, STEEL_D);
    m.rail(
      [
        [e - 2.2, n - 1.6, h],
        [e + 2.2, n - 1.6, h],
        [e + 2.2, n + 1.6, h],
        [e - 2.2, n + 1.6, h],
        [e - 2.2, n - 1.6, h],
      ],
      MAT.steel,
      RAILS,
    );
    const aim = unit([-e, -n, 26 - h]);
    const S = unit(cross(aim, [0, 0, 1])),
      U = cross(S, aim);
    for (let i = 0; i < 8; i++) {
      const p = add([e, n, h + 1.7 + (i >> 2) * 1.05], mul(S, ((i % 4) - 1.5) * 1.05));
      m.tube(add(p, mul(aim, -0.35)), add(p, mul(aim, 0.35)), 0.3, MAT.steel, STEEL_D, 12, false, 0.42);
      m.tube(add(p, mul(aim, -0.5)), add(p, mul(aim, -0.35)), 0.18, MAT.steel, STEEL_D, 12, true);
      const c = add(p, mul(aim, 0.3));
      m.quad(
        ...([
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([x, y]) => add(c, add(mul(S, x! * 0.3), mul(U, y! * 0.3)))) as [V3, V3, V3, V3]),
        MAT.lamp,
        WARM,
      );
      m.beam([p[0], p[1], h], p, 0.08, 0.08, MAT.steel, STEEL_D, undefined, false);
    }
  }
  // the slidewires' landing zone, 1 200 ft west: their posts, their nets, the bunker's door in its mound
  for (let k = 0; k < 7; k++) {
    const n = 14 - k * 5.2;
    m.beam([-FT * 1200 - 28, n, SKIRT], [-FT * 1200 - 28, n, G + 3.4], 0.35, 0.35, MAT.steel, STEEL_D);
    for (const h of [0.6, 1.2, 1.8, 2.4])
      m.beam([-FT * 1200 - 6, n - 1.6, G + h], [-FT * 1200 - 6, n + 1.6, G + h], 0.05, 0.05, MAT.steel, RAILS);
    for (const s of [-1.6, 1.6]) m.beam([-FT * 1200 - 6, n + s, SKIRT], [-FT * 1200 - 6, n + s, G + 2.6], 0.12, 0.12, MAT.steel, STEEL_D);
  }
  m.box([-FT * 1200 - 46, -12, SKIRT], [-FT * 1200 - 36, 4, G + 3.2], MAT.concrete, CONC_D);
  // the hypergols' farms, south-west and south-east: a slab, a shed's roof on its posts, their tanks
  for (const [e, n] of [
    [-122, -92],
    [112, -96],
  ] as const) {
    m.box([e - 13, n - 9, SKIRT], [e + 13, n + 9, G + 0.3], MAT.concrete, CONC);
    for (const x of [-11, 0, 11]) for (const y of [-7, 7]) m.beam([e + x, n + y, G], [e + x, n + y, G + 6], 0.26, 0.26, MAT.steel, STEEL);
    m.box([e - 12.4, n - 8.4, G + 6], [e + 12.4, n + 8.4, G + 6.3], MAT.siding, STEEL_L);
    for (const x of [-7, 0, 7]) {
      m.tube([e + x, n - 4.5, G + 2], [e + x, n + 4.5, G + 2], 1.3, MAT.paint, WHITE, 20, true);
      for (const y of [-3, 3]) m.box([e + x - 1, n + y - 0.25, G + 0.3], [e + x + 1, n + y + 0.25, G + 1.2], MAT.concrete, CONC);
    }
  }
  return m;
}

// ----------------------------------------------------------------------------------------------------------------- the launcher
function mlp(): Pad {
  const m = new Pad();
  const { halfE: E, halfN: N, bottom: Z0, top: Z1 } = MLP;
  // its hull: decks top and bottom with the three holes through, its sides framed, two levels of doors and galleries
  m.deck([-E, -N], [E, N], Z1, 0.3, MAT.burnt, [96, 92, 88], HOLES);
  m.deck([-E, -N], [E, N], Z0 + 0.3, 0.3, MAT.burnt, [84, 80, 78], HOLES);
  for (const [e0, e1, n0, n1] of HOLES) {
    const c: V3[] = [
      [e0, n0, 0],
      [e1, n0, 0],
      [e1, n1, 0],
      [e0, n1, 0],
    ];
    c.forEach((a, i) => {
      const b = c[(i + 1) % 4]!;
      // (their faces look into the hole)
      m.quad([b[0], b[1], Z0], [a[0], a[1], Z0], [a[0], a[1], Z1], [b[0], b[1], Z1], MAT.burnt, [70, 64, 60]);
      m.beam([a[0], a[1], Z1 + 0.12], [b[0], b[1], Z1 + 0.12], 0.35, 0.24, MAT.burnt, [80, 76, 72]);
    });
  }
  const wall = (a: V3, b: V3) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.round(L / 3);
    m.quad(a, b, [b[0], b[1], Z1 - 0.3], [a[0], a[1], Z1 - 0.3], MAT.steel, STEEL);
    const out = unit(cross(unit([b[0] - a[0], b[1] - a[1], 0]), [0, 0, 1]));
    for (let i = 0; i <= n; i++) {
      const p = add(mix(a, b, i / n), mul(out, 0.1));
      m.beam(p, [p[0], p[1], Z1 - 0.3], 0.2, 0.25, MAT.steel, STEEL);
    }
    for (const z of [Z0 + 0.35, (Z0 + Z1) / 2, Z1 - 0.35])
      m.beam([a[0] + out[0] * 0.12, a[1] + out[1] * 0.12, z], [b[0] + out[0] * 0.12, b[1] + out[1] * 0.12, z], 0.24, 0.3, MAT.steel, STEEL);
    // (a gallery half way up, its handrail, its doors)
    const g = 1.2,
      zg = (Z0 + Z1) / 2;
    const o = mul(out, g);
    m.beam(add([a[0], a[1], zg], mul(out, g / 2)), add([b[0], b[1], zg], mul(out, g / 2)), g, 0.08, MAT.grating, STEEL_D);
    m.rail([add([a[0], a[1], zg], o), add([b[0], b[1], zg], o)], MAT.steel, RAILS);
    for (let i = 1; i < n; i += 4) {
      const p = add(mix([a[0], a[1], 0], [b[0], b[1], 0], (i + 0.5) / n), mul(out, 0.03));
      m.obox([p[0], p[1], zg + 1.1], [0.03, 0.55, 1.05], MAT.steel, STEEL_D, out, unit(cross([0, 0, 1], out)));
    }
  };
  wall([-E, -N, Z0], [E, -N, Z0]);
  wall([E, -N, Z0], [E, N, Z0]);
  wall([E, N, Z0], [-E, N, Z0]);
  wall([-E, N, Z0], [-E, -N, Z0]);
  // the deck's edge: its handrail, let down at the vehicle's side for launch — kept, at its places
  m.rail(
    [
      [-E, -N, Z1],
      [E, -N, Z1],
      [E, N, Z1],
      [-E, N, Z1],
      [-E, -N, Z1],
    ],
    MAT.steel,
    RAILS,
  );
  // the boosters' hold-down posts, four each: their haunches in the hole's corners, their studs
  const skirt = VEHICLE[1] + 5.3;
  for (const e of [-6.35, 6.35])
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const p: V3 = [e + a * 2.05, skirt + b * 2.05, Z1];
        const wall0 = e + a * 3.1;
        m.obox([(p[0] + wall0) / 2 + a * 0.35, p[1], Z1 - 0.25], [1, 0.5, 0.55], MAT.burnt, [88, 84, 80]);
        m.obox([p[0], p[1], Z1 + POSTS / 2], [0.42, 0.42, POSTS / 2 - 0.05], MAT.steel, STEEL_L);
        m.obox([p[0], p[1], Z1 + POSTS - 0.08], [0.55, 0.55, 0.08], MAT.metal, PIPE);
        m.tube([p[0], p[1], Z1 + POSTS], [p[0], p[1], Z1 + POSTS + 0.5], 0.09, MAT.metal, PIPE, 8, true);
      }
  // the tail service masts, either side of the main engines: 15 × 9 ft, 31 ft high, their bonnets towards the orbiter's tail
  for (const s of [1, -1]) {
    const n0 = VEHICLE[1] - 5.6;
    const [e0, e1] = s > 0 ? [5.6, 8.4] : [-8.4, -5.6];
    m.box([e0, n0 - 2.3, Z1], [e1, n0 + 2.3, Z1 + 7.6], MAT.siding, WHITE, 31);
    const q = (e: number, z: number): V3 => [e, 0, Z1 + z];
    const prof =
      s > 0
        ? [q(5.6, 7.6), q(8.4, 7.6), q(8.4, 8.4), q(6.8, 31 * FT), q(5.6, 31 * FT)]
        : [q(-5.6, 7.6), q(-5.6, 31 * FT), q(-6.8, 31 * FT), q(-8.4, 8.4), q(-8.4, 7.6)];
    const at = (p: V3, n: number): V3 => [p[0], n, p[2]];
    for (let i = 0; i < prof.length; i++) {
      const [a, b] = [prof[i]!, prof[(i + 1) % prof.length]!];
      m.quad(at(a, n0 - 2.3), at(a, n0 + 2.3), at(b, n0 + 2.3), at(b, n0 - 2.3), MAT.paint, WHITE);
    }
    for (let i = 1; i + 1 < prof.length; i++) {
      m.tri(at(prof[0]!, n0 - 2.3), at(prof[i]!, n0 - 2.3), at(prof[i + 1]!, n0 - 2.3), MAT.paint, WHITE);
      m.tri(at(prof[0]!, n0 + 2.3), at(prof[i + 1]!, n0 + 2.3), at(prof[i]!, n0 + 2.3), MAT.paint, WHITE);
    }
    m.obox([s * 5.2, n0, Z1 + 6.6], [0.45, 1.3, 1.5], MAT.steel, STEEL_L);
    m.pipe(
      [
        [s * 8.4, n0, Z1 + 1.2],
        [s * 12, n0, Z1 + 1.2],
        [s * 12, n0 - 6, Z1 + 1.2],
        [s * 12, n0 - 6, Z1],
      ],
      0.3,
      MAT.metal,
      PIPE_W,
      10,
    );
    m.stairs([s * 9.2, n0 - 2.2, Z1], [s * 9.2, n0 + 2.2, Z1 + 4], 0.8, MAT.grating, MAT.steel, STEEL_D);
  }
  // the « rainbirds »: six nozzles 12 ft high, their mains round the holes
  for (const [e, n] of [
    [-13.5, 13.5],
    [0, 14.5],
    [13.5, 13.5],
    [-13.5, 1.5],
    [13.5, 1.5],
    [0, -14.5],
  ] as const) {
    m.tube([e, n, Z1], [e, n, Z1 + 2.7], 0.42, MAT.metal, PIPE, 14);
    m.tube([e, n, Z1 + 2.7], [e, n, Z1 + 12 * FT], 0.42, MAT.metal, PIPE, 14, true, 0.95);
    m.lathe(
      [e, n, Z1],
      [
        [0.75, 0],
        [0.75, 0.12],
        [0.42, 0.12],
      ],
      MAT.metal,
      PIPE,
      14,
      true,
    );
  }
  const loop: V3[] = [
    [19, -16, Z1 + 0.55],
    [19, 17, Z1 + 0.55],
    [-19, 17, Z1 + 0.55],
    [-19, -16, Z1 + 0.55],
  ];
  m.pipe(loop, 0.45, MAT.metal, PIPE, 12);
  for (const n of [13.5, 1.5])
    for (const s of [1, -1])
      m.pipe(
        [
          [s * 19, n, Z1 + 0.55],
          [s * 13.5, n, Z1 + 0.55],
        ],
        0.32,
        MAT.metal,
        PIPE,
        10,
      );
  // the engines' hole's sparklers, on their booms (the hydrogen burnt off before the start)
  for (const s of [1, -1])
    for (const n of [-8.5, -2.5]) {
      m.beam([s * 4.9, n, Z1 + 0.2], [s * 4.2, n, Z1 + 1.3], 0.1, 0.1, MAT.steel, STEEL_D);
      m.tube([s * 4.2, n, Z1 + 1.3], [s * 3.8, n, Z1 + 1.45], 0.09, MAT.steel, [40, 40, 42], 8, true);
    }
  // cabinets, hatches and vents on the deck
  for (const [e, n, a, b, h] of [
    [-16, -20, 3.2, 1.6, 1.8],
    [15, -20.5, 4, 1.4, 1.6],
    [-15.5, 21, 5, 1.4, 1.5],
    [14, 21, 3, 1.8, 2],
    [0, -21, 2.4, 1.4, 1.3],
  ] as const)
    m.box([e - a / 2, n - b / 2, Z1], [e + a / 2, n + b / 2, Z1 + h], MAT.steel, STEEL_L, 31);
  return m;
}

// ------------------------------------------------------------------------------------------------------- the fixed service structure
function fss(): Pad {
  const m = new Pad();
  const { e: ce, n: cn, half: H } = FSS;
  const X = [ce - H, ce, ce + H],
    Y = [cn - H, cn, cn + H];
  const F = FSS.floors;
  const lv = [0, ...F];
  // eight columns round it, its floors' beams, its bracing on each side
  const ring: [number, number][] = [
    [X[0]!, Y[0]!],
    [X[1]!, Y[0]!],
    [X[2]!, Y[0]!],
    [X[2]!, Y[1]!],
    [X[2]!, Y[2]!],
    [X[1]!, Y[2]!],
    [X[0]!, Y[2]!],
    [X[0]!, Y[1]!],
  ];
  for (const [e, n] of ring) {
    m.box([e - 0.9, n - 0.9, -0.2], [e + 0.9, n + 0.9, 0.45], MAT.concrete, CONC, 31);
    for (let i = 0; i + 1 < lv.length; i++)
      m.ibeam([e, n, lv[i]!], [e, n, lv[i + 1]!], i < 5 ? 0.62 : 0.5, i < 5 ? 0.62 : 0.5, MAT.steel, STEEL);
  }
  const shaft = [ce - 5.4, ce - 0.4, cn - 2.6, cn + 2.6] as const; // the two lifts
  const well = [ce + 0.9, ce + 5.4, cn + 2.2, cn + 5.2] as const; // the stairs
  F.forEach((z, f) => {
    ring.forEach(([e, n], i) => {
      const [e2, n2] = ring[(i + 1) % 8]!;
      m.ibeam([e, n, z - 0.35], [e2, n2, z - 0.35], 0.32, 0.6, MAT.steel, STEEL);
      const z0 = lv[f]!;
      if (f > 0 || i % 2 === 0) {
        const flip = (i + f) % 2 === 0;
        m.beam([flip ? e : e2, flip ? n : n2, z0 + 0.1], [flip ? e2 : e, flip ? n2 : n, z - 0.6], 0.24, 0.24, MAT.steel, STEEL);
      }
    });
    for (const n of [cn - 3, cn + 3]) m.ibeam([X[0]!, n, z - 0.35], [X[2]!, n, z - 0.35], 0.24, 0.45, MAT.steel, STEEL);
    // the floor's grating, galleries out 1.2 m on the west and south, its handrails
    m.deck([X[0]! - 1.2, Y[0]! - 1.2], [X[2]! + 0.2, Y[2]! + 0.4], z, 0.08, MAT.grating, STEEL_D, [shaft, well]);
    m.rail(
      [
        [X[2]! + 0.2, Y[0]! - 1.2, z],
        [X[0]! - 1.2, Y[0]! - 1.2, z],
        [X[0]! - 1.2, Y[2]! + 0.4, z],
        [X[2]! + 0.2, Y[2]! + 0.4, z],
      ],
      MAT.steel,
      RAILS,
    );
    m.rail(
      [
        [X[2]! + 0.2, Y[2]! + 0.4, z],
        [X[2]! + 0.2, cn + 4.4, z],
      ],
      MAT.steel,
      RAILS,
    );
    // its stairs: two flights a floor in their well
    if (f + 1 < F.length) {
      const z1 = F[f + 1]!,
        mid = (z + z1) / 2;
      m.stairs([well[0] + 0.1, well[2] + 0.7, z], [well[1] - 1, well[2] + 0.7, mid], 1, MAT.grating, MAT.steel, STEEL_D);
      m.stairs([well[1] - 1, well[3] - 0.7, mid], [well[0] + 0.1, well[3] - 0.7, z1], 1, MAT.grating, MAT.steel, STEEL_D);
      m.box([well[1] - 1, well[2], mid - 0.08], [well[1], well[3], mid], MAT.grating, STEEL_D);
    }
    // its lamps, its cabinets, its pipes' flanges
    for (const [e, n] of [
      [X[2]! + 0.1, cn - 4],
      [X[2]! + 0.1, cn + 3],
      [X[0]! - 1.1, cn],
      [ce, Y[0]! - 1.1],
    ] as const) {
      m.beam([e, n, z + 2.7], [e, n, z + 2.95], 0.3, 0.18, MAT.lamp, WARM);
      m.beam([e, n, z + 2.95], [e, n, z + 5.4], 0.06, 0.06, MAT.steel, STEEL_D, undefined, false);
    }
    if (f % 2 === 0) m.box([ce + 1.2, cn - 5.6, z], [ce + 3.4, cn - 4.8, z + 1.9], MAT.steel, STEEL_L, 31);
    else m.box([ce + 3.6, cn - 1.2, z], [ce + 4.6, cn + 1.1, z + 1.7], MAT.steel, STEEL_L, 31);
  });
  // the ground's flight to the first floor
  m.stairs([X[0]! - 8, Y[0]! - 1.9, 0], [X[0]! - 1.2, Y[0]! - 1.9, F[0]! / 2], 1.1, MAT.grating, MAT.steel, STEEL_D);
  m.box([X[0]! - 1.2, Y[0]! - 3.8, F[0]! / 2 - 0.08], [X[0]! + 0.4, Y[0]! - 1.3, F[0]! / 2], MAT.grating, STEEL_D);
  m.stairs([X[0]! - 1.2, Y[0]! - 3.2, F[0]! / 2], [X[0]! - 8, Y[0]! - 3.2, F[0]!], 1.1, MAT.grating, MAT.steel, STEEL_D);
  m.box([X[0]! - 9.4, Y[0]! - 3.9, F[0]! - 0.08], [X[0]! - 8, Y[0]! - 1.2, F[0]!], MAT.grating, STEEL_D);
  m.box([X[0]! - 8, Y[0]! - 1.9, F[0]! - 0.08], [X[0]! - 1.2, Y[0]! - 1.2, F[0]!], MAT.grating, STEEL_D);
  for (const e of [X[0]! - 9, X[0]! - 1.4]) m.beam([e, Y[0]! - 3.6, 0], [e, Y[0]! - 3.6, F[0]!], 0.24, 0.24, MAT.steel, STEEL);
  // the lifts' shaft, sheeted, its machinery's house
  m.box([shaft[0], shaft[2], 0], [shaft[1], shaft[3], FSS.top + 3.6], MAT.siding, STEEL_L);
  m.box([shaft[0] - 0.3, shaft[2] - 0.3, FSS.top + 3.6], [shaft[1] + 0.3, shaft[3] + 0.3, FSS.top + 3.8], MAT.steel, STEEL_D);
  // the risers: the propellants', the gases', the cables' trays up its north and west sides
  [
    [ce + 2, Y[2]! + 0.75, 0.22],
    [ce + 2.7, Y[2]! + 0.75, 0.16],
    [ce + 3.2, Y[2]! + 0.75, 0.12],
    [ce - 4.4, Y[2]! + 0.75, 0.16],
    [ce - 3.9, Y[2]! + 0.75, 0.1],
  ].forEach(([e, n, r]) => m.tube([e!, n!, 0.4], [e!, n!, F[10]!], r!, MAT.metal, PIPE_W, 10, true));
  m.box([X[0]! - 1.7, cn + 2, 0], [X[0]! - 1.3, cn + 3.4, F[11]!], MAT.metal, PIPE, 63);
  // the hammerhead crane on its top, its boom south-east over the pad
  {
    const z = FSS.top,
      c: V3 = [ce + 2.4, cn, 0];
    m.truss([c[0], c[1], z], [c[0], c[1], FSS.crane], 2.6, 2.6, 3, 0.26, 0.14, MAT.steel, STEEL_L);
    m.box([c[0] - 1.6, c[1] - 1.6, FSS.crane - 0.2], [c[0] + 1.6, c[1] + 1.6, FSS.crane + 0.1], MAT.steel, STEEL_D);
    const d = unit([-1, 0.55, 0]);
    m.truss(
      add([c[0], c[1], FSS.crane + 1.1], mul(d, -9)),
      add([c[0], c[1], FSS.crane + 1.1], mul(d, 27)),
      1.8,
      2,
      14,
      0.18,
      0.1,
      MAT.steel,
      STEEL_L,
    );
    m.obox(add([c[0], c[1], FSS.crane + 0.9], mul(d, -9.6)), [1.4, 1.2, 1.1], MAT.steel, STEEL_D, d, cross([0, 0, 1], d));
    m.obox(add([c[0], c[1], FSS.crane - 1.2], mul(d, 2.6)), [1, 0.9, 1.05], MAT.siding, WHITE, d, cross([0, 0, 1], d));
    const h = add([c[0], c[1], FSS.crane], mul(d, 20));
    for (const o of [-0.2, 0.2]) m.tube(add(h, [o, 0, 0]), add(h, [o, 0, -7]), 0.02, MAT.metal, PIPE, 4);
    m.obox(add(h, [0, 0, -7.4]), [0.3, 0.2, 0.45], MAT.steel, RAILS);
  }
  // the lightning mast: 80 ft of fibreglass, its rod, its beacons; the catenary wire to its two anchors, 1 000 ft north and south
  {
    const c: V3 = [ce - 2.9, cn, 0];
    const z0 = FSS.mast - 80 * FT;
    m.truss([c[0], c[1], FSS.top + 3.7], [c[0], c[1], z0 + 2.2], 1.8, 1.8, 2, 0.16, 0.09, MAT.steel, STEEL_L);
    m.tube([c[0], c[1], z0], [c[0], c[1], FSS.mast - 1.4], 0.62, MAT.paint, WHITE, 20, true, 0.3);
    m.tube([c[0], c[1], FSS.mast - 1.4], [c[0], c[1], FSS.mast], 0.05, MAT.metal, PIPE, 6, true, 0.015);
    for (const a of [0, 2.1, 4.2])
      m.ball([c[0] + 0.55 * Math.cos(a), c[1] + 0.55 * Math.sin(a), FSS.mast - 2], 0.16, MAT.beacon, RED, 10, 6);
    for (const s of [1, -1])
      m.wire([c[0], c[1], FSS.mast - 1.2], [c[0] - 4, c[1] + s * 305, -12], 9, 0.028, MAT.metal, [90, 92, 94], 24, 4);
  }
  for (const [e, n] of [
    [X[0]! - 1.1, Y[0]! - 1.1],
    [X[2]! + 0.1, Y[2]! + 0.3],
  ] as const)
    for (const z of [F[5]!, F[11]!]) m.ball([e, n, z + 1.3], 0.17, MAT.beacon, RED, 10, 6);
  // the slidewires: seven baskets at the 195 ft level, on its west side, their wires down 1 200 ft to the west
  {
    const z = F[8]! + 1.6 * FT * 0;
    for (let k = 0; k < 7; k++) {
      const n = cn + 5.4 - k * 1.8;
      const e0 = X[0]! - 2;
      m.wire([e0, n, z + 3.3], [-1200 * FT - 28, 14 - k * 5.2, -9.8], 8, 0.02, MAT.metal, [96, 98, 100], 22, 4);
      const c: V3 = [e0 - 0.9, n, z];
      m.box([c[0] - 0.7, c[1] - 0.62, c[2] + 0.1], [c[0] + 0.7, c[1] + 0.62, c[2] + 0.18], MAT.steel, STEEL_D);
      for (const h of [0.55, 1]) {
        for (const s of [-0.62, 0.62])
          m.beam([c[0] - 0.7, c[1] + s, c[2] + h], [c[0] + 0.7, c[1] + s, c[2] + h], 0.05, 0.05, MAT.steel, [200, 150, 40]);
        for (const s of [-0.7, 0.7])
          m.beam([c[0] + s, c[1] - 0.62, c[2] + h], [c[0] + s, c[1] + 0.62, c[2] + h], 0.05, 0.05, MAT.steel, [200, 150, 40]);
      }
      for (const a of [-0.7, 0.7])
        for (const b of [-0.62, 0.62])
          m.beam([c[0] + a, c[1] + b, c[2] + 0.1], [c[0] + a * 0.3, c[1], c[2] + 3.2], 0.04, 0.04, MAT.steel, STEEL_D, undefined, false);
    }
    m.deck([X[0]! - 3.9, cn - 6.6], [X[0]! - 1.2, cn + 6.4], z, 0.08, MAT.grating, STEEL_D);
    m.beam([X[0]! - 2, cn - 6.6, z + 3.4], [X[0]! - 2, cn + 6.4, z + 3.4], 0.3, 0.4, MAT.steel, STEEL);
    for (const n of [cn - 6.4, cn, cn + 6.2]) {
      m.beam([X[0]!, n, z + 3.4], [X[0]! - 2.1, n, z + 3.4], 0.25, 0.3, MAT.steel, STEEL);
      m.beam([X[0]!, n, z - 3.2], [X[0]! - 3.7, n, z - 0.2], 0.2, 0.2, MAT.steel, STEEL);
    }
  }
  // the rotating structure's hinge: its column, tied to the tower
  {
    const [he, hn] = RSS.pivot;
    m.box([he - 1.6, hn - 1.6, -0.2], [he + 1.6, hn + 1.6, 0.6], MAT.concrete, CONC, 31);
    m.tube([he, hn, 0.6], [he, hn, RSS.top - 1], 0.6, MAT.steel, STEEL, 18, true);
    for (const z of F.slice(0, 9)) {
      m.ibeam([he, hn, z - 0.4], [X[2]! - 0.3, Y[0]!, z - 0.4], 0.36, 0.6, MAT.steel, STEEL);
      m.ibeam([he, hn, z - 0.4], [X[1]!, Y[0]!, z - 0.4], 0.36, 0.6, MAT.steel, STEEL);
    }
  }
  // the hydrogen vent arm's haunch, out from the tower at 167 ft
  {
    const [pe, pn, pz] = VENT.pivot;
    for (const n of [pn - 1.4, pn + 1.2]) {
      m.beam([X[2]!, n, pz - 0.3], [pe + 0.6, n, pz - 0.3], 0.3, 0.45, MAT.steel, STEEL);
      m.beam([X[2]!, n, pz - 4.4], [pe + 0.4, n, pz - 0.5], 0.24, 0.24, MAT.steel, STEEL);
    }
    m.deck([X[2]! + 0.2, pn - 1.6], [pe + 0.7, pn + 1.4], pz, 0.08, MAT.grating, STEEL_D);
  }
  return m;
}

// ---------------------------------------------------------------------------------------------------- the rotating service structure
/** in its own frame: x along its arm from the hinge, y towards the vehicle when mated, z up */
function rss(): Pad {
  const m = new Pad();
  const R = RSS;
  const cols = [R.a0, R.a0 + 7.8, R.a0 + 15.5, R.a0 + 23.3, R.a1];
  const rows = [R.back, (R.back + R.front) / 2, R.front];
  const lv: number[] = [];
  for (let k = 0; k <= 7; k++) lv.push(R.bottom + ((R.top - R.bottom) * k) / 7);
  // (the lower front bays left open: the orbiter's fin and engine pods stand there)
  const open = (a: number, z: number) => a > R.a0 + 3 && a < R.a0 + 12 && z < 27;
  for (const a of cols)
    for (const b of rows)
      for (let k = 0; k + 1 < lv.length; k++) {
        if (b === R.front && open(a, lv[k]!)) continue;
        m.ibeam([a, b, lv[k]!], [a, b, lv[k + 1]!], 0.45, 0.45, MAT.steel, STEEL);
      }
  lv.forEach((z, k) => {
    for (const b of rows)
      for (let i = 0; i + 1 < cols.length; i++) {
        if (b === R.front && open((cols[i]! + cols[i + 1]!) / 2, z)) continue;
        m.ibeam([cols[i]!, b, z], [cols[i + 1]!, b, z], 0.3, 0.55, MAT.steel, STEEL);
        if (k + 1 < lv.length && b !== rows[1]) {
          const f = (i + k) % 2 === 0;
          m.beam([cols[i + (f ? 0 : 1)]!, b, z + 0.2], [cols[i + (f ? 1 : 0)]!, b, lv[k + 1]! - 0.2], 0.22, 0.22, MAT.steel, STEEL);
        }
      }
    for (const a of cols)
      for (let j = 0; j < 2; j++) {
        m.ibeam([a, rows[j]!, z], [a, rows[j + 1]!, z], 0.3, 0.55, MAT.steel, STEEL);
        if (k + 1 < lv.length && (a === R.a0 || a === R.a1)) {
          const f = (j + k) % 2 === 0;
          m.beam([a, rows[f ? j : j + 1]!, z + 0.2], [a, rows[f ? j + 1 : j]!, lv[k + 1]! - 0.2], 0.22, 0.22, MAT.steel, STEEL);
        }
      }
    // the floors: their galleries, their handrails, their lamps
    if (k < lv.length - 1 || k === 7) {
      const well = [R.a0 + 1.5, R.a0 + 14.5, R.back + 6.2, R.front + 1] as const;
      m.deck(
        [R.a0 - 0.6, R.back - 1.2],
        [R.a1 + 1.2, R.front - (k < 2 ? 0 : 0.2)],
        z + 0.3,
        0.08,
        MAT.grating,
        STEEL_D,
        k < 2 ? [well] : [],
      );
      m.rail(
        [
          [R.a0 - 0.6, R.front, z + 0.3],
          [R.a0 - 0.6, R.back - 1.2, z + 0.3],
          [R.a1 + 1.2, R.back - 1.2, z + 0.3],
          [R.a1 + 1.2, R.front, z + 0.3],
        ],
        MAT.steel,
        RAILS,
      );
      for (const a of [R.a0 + 4, R.a0 + 12, R.a0 + 20, R.a1 - 3])
        m.beam([a, R.back - 1.1, z + 3], [a, R.back - 1.1, z + 3.25], 0.3, 0.18, MAT.lamp, WARM);
      m.beam([R.a1 + 1.1, -4, z + 3], [R.a1 + 1.1, -4, z + 3.25], 0.3, 0.18, MAT.lamp, WARM);
    }
  });
  // the payload changeout room: its walls, its two doors parted, its seals to the bay
  {
    const [a0, a1, z0, z1] = [R.a0 + 2.6, R.a0 + 13, 27.6, 46];
    const [b0, b1] = [R.back + 1.2, R.front - 0.35];
    m.box([a0, b0, z0], [a1, b1, z1], MAT.siding, WHITE);
    for (const a of [a0 + 0.35, a1 - 0.35]) m.box([a - 0.35, b1, z0], [a + 0.35, b1 + 0.55, z1], MAT.paint, [60, 62, 66]);
    for (const z of [z0 + 0.35, z1 - 0.35]) m.box([a0, b1, z - 0.35], [a1, b1 + 0.55, z + 0.35], MAT.paint, [60, 62, 66]);
    const mid = (a0 + a1) / 2;
    for (let i = 0; i < 8; i++) {
      const z = z0 + 0.8 + (i * (z1 - z0 - 1.6)) / 8;
      for (const s of [0, 1])
        m.box(
          [s ? mid + 0.06 : a0 + 0.8, b1, z + 0.05],
          [s ? a1 - 0.8 : mid - 0.06, b1 + 0.14, z + (z1 - z0 - 1.6) / 8 - 0.05],
          MAT.siding,
          [206, 208, 206],
        );
    }
    // the weather doors and the hypergol umbilicals either side, the midbody's unit under
    m.box([a0 - 2.3, b1 - 3, 30], [a0, b1 + 0.2, 44], MAT.siding, STEEL_L);
    m.box([a1, b1 - 3, 30], [a1 + 5, b1, 48], MAT.siding, STEEL_L);
    m.box([mid - 3.4, b1 - 4, 48.1], [mid + 3.4, b1 - 0.2, 54], MAT.siding, WHITE);
    m.box([a1 + 6, R.back + 1, lv[4]! + 0.4], [R.a1 - 0.6, R.back + 6, lv[5]! - 0.6], MAT.siding, STEEL_L);
    m.box([a1 + 6, R.back + 1, lv[1]! + 0.4], [R.a1 - 0.6, R.back + 8, lv[2]! - 0.6], MAT.siding, [150, 152, 146]);
  }
  // its stairs, its lift
  for (let k = 0; k + 1 < lv.length; k++) {
    const [z, z1] = [lv[k]! + 0.3, lv[k + 1]! + 0.3];
    m.stairs(
      [k % 2 ? R.a1 - 1 : R.a1 - 7.6, R.back - 1.9, z],
      [k % 2 ? R.a1 - 7.6 : R.a1 - 1, R.back - 1.9, z1],
      1,
      MAT.grating,
      MAT.steel,
      STEEL_D,
    );
    m.box(
      [k % 2 ? R.a1 - 9 : R.a1 - 1, R.back - 2.6, z1 - 0.08],
      [k % 2 ? R.a1 - 7.6 : R.a1 + 0.4, R.back - 1.2, z1],
      MAT.grating,
      STEEL_D,
    );
  }
  // the truss back to the hinge, two levels, its collars
  for (const z of [R.bottom + 1.5, 36, R.top - 3]) {
    m.truss([0.9, -1.2, z], [R.a0, -4, z], 2.6, 3, 7, 0.3, 0.18, MAT.steel, STEEL);
    m.lathe(
      [0, 0, z - 1.4],
      [
        [0.66, 0],
        [1.15, 0],
        [1.15, 2.8],
        [0.66, 2.8],
      ],
      MAT.steel,
      STEEL_D,
      18,
      true,
    );
  }
  m.beam([1, -1.2, R.bottom + 3], [R.a0, -4, 34], 0.35, 0.35, MAT.steel, STEEL);
  m.beam([1, -1.2, 38], [R.a0, -4, R.top - 4.6], 0.35, 0.35, MAT.steel, STEEL);
  // its two outer legs down to the rail, their eight-wheeled trucks
  for (const b of [R.back + 0.4, R.front - 3.4]) {
    const a = Math.sqrt(R.leg ** 2 - (b + 0) ** 2);
    m.ibeam([a - 0.6, b, 1.9], [Math.min(a - 0.6, R.a1), b, R.bottom], 0.9, 0.9, MAT.steel, STEEL);
    m.beam([a - 0.8, b, 5], [R.a1 - 7.8, b, R.bottom - 0.2], 0.45, 0.45, MAT.steel, STEEL);
    m.box([a - 2.2, b - 1.3, 1], [a + 1, b + 1.3, 1.95], MAT.steel, STEEL_D);
    const tang = unit([-b, a, 0]);
    for (let w = 0; w < 4; w++)
      for (const r of [-0.8, 0.8]) {
        const c = add([a, b, 0.62], add(mul(tang, (w - 1.5) * 0.95), mul(unit([a, b, 0]), r)));
        const ax = mul(unit([a, b, 0]), 0.12);
        m.tube(add(c, mul(ax, -1)), add(c, ax), 0.4, MAT.metal, [92, 90, 88], 14, true);
      }
  }
  m.beam([R.leg - 1.2, R.back + 0.4, 9], [R.leg - 1.2, R.front - 3.4, 9], 0.45, 0.6, MAT.steel, STEEL);
  m.beam([R.leg - 1.2, R.back + 0.4, 2.4], [R.leg - 1.2, R.front - 3.4, 8.8], 0.3, 0.3, MAT.steel, STEEL);
  m.beam([R.leg - 1.2, R.back + 0.4, 9.2], [R.leg - 1.2, R.front - 3.4, R.bottom - 0.2], 0.3, 0.3, MAT.steel, STEEL);
  for (const a of [R.a0, R.a1]) m.ball([a, R.back - 1, R.top + 1.6], 0.17, MAT.beacon, RED, 10, 6);
  return m;
}

// --------------------------------------------------------------------------------------------------------------------- the arms
/** the orbiter access arm, about its hinge: x towards the hatch, y north */
function oaa(): Pad {
  const m = new Pad();
  const L = OAA.length,
    n = OAA.n - OAA.pivot[1];
  const w = 5 * FT + 0.3,
    h = 8 * FT + 0.2;
  // the bridge: its trusses, its floor, its roof and its sheeted sides
  m.truss([0.4, n, h / 2 - 0.1], [L - 3, n, h / 2 - 0.1], w + 0.5, h + 0.5, 12, 0.18, 0.1, MAT.steel, STEEL_L);
  m.box([0.2, n - w / 2, -0.12], [L - 2.8, n + w / 2, 0], MAT.grating, STEEL_D);
  m.box([0.2, n - w / 2, h - 0.2], [L - 2.8, n + w / 2, h - 0.12], MAT.steel, STEEL_L);
  for (const s of [-1, 1]) m.box([2.4, n + (s * w) / 2 - 0.02, 0], [L - 2.8, n + (s * w) / 2 + 0.02, h - 0.2], MAT.siding, WHITE);
  // the white room at its end: its walls, its bellows round the hatch, its lamps
  const e0 = L - 2.8,
    e1 = L - 0.45;
  m.box([e0, n - 1.9, -0.5], [e1, n + 1.9, h + 0.35], MAT.paint, WHITE);
  m.box([e1, n - 1.15, 0.1], [L - 0.02, n + 1.15, 2.3], MAT.paint, [52, 54, 58]);
  m.box([e0 + 0.3, n - 2.35, -0.6], [e1 - 0.3, n - 1.9, -0.45], MAT.grating, STEEL_D);
  // its hinge's frame
  for (const z of [-0.3, h + 0.2]) m.beam([0, 0, z], [0.6, n, z], 0.5, 0.35, MAT.steel, STEEL_D);
  m.tube([0, 0, -1], [0, 0, h + 1], 0.24, MAT.steel, STEEL_D, 14, true);
  m.beam([0, 0, -3.6], [6.5, n, -0.4], 0.24, 0.24, MAT.steel, STEEL_L);
  for (const a of [5, 11]) m.beam([a, n - w / 2 - 0.35, h], [a, n - w / 2 - 0.35, h + 0.2], 0.3, 0.18, MAT.lamp, WARM);
  return m;
}
/** the oxygen vent arm, about its hinge: a truss 65 ft long, its ducts */
function gox(): Pad {
  const m = new Pad();
  const L = GOX.length - 2.2;
  m.truss([0.3, 0, 1.1], [L, 0, 1.1], 1.7, 1.9, 13, 0.16, 0.09, MAT.steel, STEEL_L);
  m.box([0.2, -0.5, 0.12], [L, 0.5, 0.2], MAT.grating, STEEL_D);
  for (const s of [-0.55, 0.55]) m.tube([0.3, s, 1.7], [L + 0.6, s, 1.7], 0.24, MAT.metal, PIPE_W, 12, true);
  m.tube([0, 0, -1.4], [0, 0, 3.6], 0.26, MAT.steel, STEEL_D, 14, true);
  m.beam([0, 0, 3.5], [L * 0.55, 0, 2.1], 0.12, 0.12, MAT.steel, STEEL_L);
  m.beam([0, 0, -1.3], [4, 0, 0.1], 0.2, 0.2, MAT.steel, STEEL_L);
  // (the hood's lifting frame at its end)
  for (const s of [-0.8, 0.8]) m.beam([L, s, 0.2], [L + 2.1, s * 0.6, 3.4], 0.14, 0.14, MAT.steel, STEEL_L);
  m.beam([L + 2.1, -0.5, 3.4], [L + 2.1, 0.5, 3.4], 0.16, 0.16, MAT.steel, STEEL_L);
  return m;
}
/** the « beanie cap », about the tank's axis, at the arm's pivot's height: 13 ft wide, its two seals' skirts */
function hood(): Pad {
  const m = new Pad();
  const z = GOX.tip - GOX.pivot[2];
  m.lathe(
    [0, 0, z],
    [
      [1.7, -2.7],
      [6.5 * FT, -2.5],
      [6.5 * FT, -0.6],
      [1.75, 0.35],
      [1.1, 0.95],
      [0.55, 1.15],
      [0, 1.15],
    ],
    MAT.paint,
    WHITE,
    32,
  );
  m.lathe(
    [0, 0, z],
    [
      [1.7, -2.7],
      [1.62, -0.6],
      [0, 0.3],
    ].reverse() as [number, number][],
    MAT.paint,
    [120, 122, 124],
    24,
  );
  for (const s of [-0.55, 0.55])
    m.pipe(
      [
        [-2.6, s, 1.7],
        [-1.4, s, 1.7],
        [-0.9, s, z + 0.6],
      ],
      0.24,
      MAT.metal,
      PIPE_W,
      10,
    );
  for (const s of [-0.5, 0.5]) m.beam([-0.1, s, z + 1], [-0.1, s, Math.max(z + 2.4, 3.3)], 0.1, 0.1, MAT.steel, STEEL_L);
  return m;
}
/** the hydrogen vent arm, about its pivot */
function vent(): Pad {
  const m = new Pad();
  const L = VENT.reach - 1.1;
  m.truss([0.2, 0, 0.8], [L, 0, 0.8], 1.3, 1.5, 9, 0.14, 0.08, MAT.steel, STEEL_L);
  m.box([0.2, -0.4, 0.02], [L, 0.4, 0.1], MAT.grating, STEEL_D);
  m.tube([0, 0, -0.6], [0, 0, 2.6], 0.24, MAT.steel, STEEL_D, 14, true);
  m.beam([0, 0, 2.5], [L * 0.6, 0, 1.6], 0.1, 0.1, MAT.steel, STEEL_L);
  m.box([L, -0.8, -0.4], [L + 0.35, 0.8, 1.9], MAT.steel, STEEL_D);
  return m;
}
/** the vent's line and its ground umbilical plate, hinged at the arm's end: it falls at the first motion */
function line(): Pad {
  const m = new Pad();
  m.pipe(
    [
      [0, 0, 0],
      [0.45, 0, 0.1],
      [1, 0, 0],
    ],
    0.17,
    MAT.metal,
    PIPE_W,
    12,
  );
  m.obox([1.02, 0, 0], [0.09, 0.42, 0.55], MAT.steel, STEEL_L);
  for (const s of [-0.3, 0.3]) m.beam([0, s, -0.35], [1, s, -0.35], 0.07, 0.07, MAT.steel, STEEL_D);
  return m;
}

// ---------------------------------------------------------------------------------------------------------------------- written
const PARTS = { base, field, mlp, fss, rss, oaa, gox, hood, vent, line } as const;
const made: Partial<Record<keyof typeof PARTS, Pad>> = {};
const get = (k: keyof typeof PARTS) => (made[k] ??= PARTS[k]());
/** what stands round a part, kept in its occlusion: the launcher over the base, the base under it, the tower's floors */
const ABOUT: Partial<Record<keyof typeof PARTS, (keyof typeof PARTS)[]>> = { base: ["mlp"], mlp: ["base"], fss: ["base"] };
let total = 0,
  bytes = 0;
for (const k of Object.keys(PARTS) as (keyof typeof PARTS)[]) {
  if (only.length && !only.includes(k)) continue;
  const t0 = performance.now();
  const r = await get(k).write(`assets/launch/lc39-${k}.bin`, (ABOUT[k] ?? []).map(get), draft ? 6 : 40);
  total += r.tris;
  bytes += r.bytes;
  console.log(`lc39-${k}: ${r.tris} triangles, ${(r.bytes / 1024).toFixed(0)} KiB, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
console.log(`total: ${total} triangles, ${(bytes / 1024).toFixed(0)} KiB`);
void RUST;
