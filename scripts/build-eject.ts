// The ejection's meshes (docs/PLAN-GUERRE-AAA.md, W5; src/game/eject.ts its sequence), in the craft's mesh format for ship.ts ("TRFC",
// as the missiles' — scripts/build-missiles.ts): procedural, metres, x the left, y up, z ahead; their origin at the boots (the pilot's
// place in eject.ts is where he touches the ground).
//   bun scripts/build-eject.ts
//   ej-seat   the pilot in his seat (a US16E's: its bucket, its headbox, its rocket's nozzle under it) under its drogue streaming above
//   ej-seat0  the seat let go, empty
//   ej-chute  the pilot hanging under his canopy: its gores orange and white, its vent, its suspension lines to his risers
//   ej-ground the pilot standing, his canopy collapsed on the ground beside him
//   ej-water  the pilot in his yellow raft, his canopy spread on the sea
// and the Space Shuttle's crew bailing out (docs/PLAN-NAVETTE-HELICOPTERES.md, N24; src/shuttle/bailout.ts), in their orange suits:
//   bo-fall, bo-chute, bo-ground, bo-water  one falling, his pack on his back; the three others as the pilot's
//   bo-pole   the escape pole out of the side hatch's hole (the orbiter's own axes and origin: src/shuttle/bailout.ts HATCH, POLE_END)
//   bo-hatch  the hatch blown off, about its middle
// Material 92 (ship.wgsl: a flat paint, its sRGB colour in the UV — trfc.flat). Written gzip-compressed (ship.ts inflates them): the
// binaries' budget (docs/ASSETS.md — 700 MB, passed by these five's 250 KB raw on 1 Dec 2026).

import { HATCH, HATCH_TURN, POLE_END } from "../src/shuttle/bailout";
import { box, flat, lathe, mark, type Mesh, mesh, quad, transform, type V3, vert, write } from "./lib/trfc";

const PAINT = 92;
const SUIT = flat(104, 112, 86);
const VEST = flat(70, 74, 60);
const HELMET = flat(86, 90, 96);
const VISOR = flat(28, 30, 34);
const BLACK = flat(30, 30, 32);
const SEAT = flat(58, 60, 62);
const SEATPAD = flat(40, 44, 40);
const YELLOW = flat(226, 186, 40);
const ORANGE = flat(228, 96, 30);
const WHITE = flat(236, 234, 226);
const LINE = flat(210, 206, 196);
const RAFT = flat(240, 190, 30);

/** what one wears: the F-35's pilot; the Shuttle's crew — the orange pressure suit, its white helmet, its dark harness */
type Look = { suit: [number, number]; vest: [number, number]; helmet: [number, number] };
const F35: Look = { suit: SUIT, vest: VEST, helmet: HELMET };
const CREW: Look = { suit: flat(232, 92, 24), vest: flat(48, 54, 48), helmet: flat(232, 232, 228) };
const STEEL = flat(168, 172, 176);
const TILE = flat(214, 214, 208);

/** a lathe about the vertical (built along z, turned so z is up) — a body part */
function upright(m: Mesh, y0: number, y1: number, prof: [number, number][], seg: number, uv: [number, number], at: V3 = [0, 0, 0]) {
  const from = mark(m);
  lathe(m, y0, y1, prof, seg, PAINT, uv);
  // (z → y, y → −z, then placed)
  transform(
    m,
    from,
    (p) => [p[0] + at[0], p[2] + at[1], -p[1] + at[2]],
    (n) => [n[0], n[2], -n[1]],
  );
}

/** a cylinder from a to b, radius r */
function limb(m: Mesh, a: V3, b: V3, r: number, uv: [number, number], seg = 8) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(...d);
  const z: V3 = [d[0] / L, d[1] / L, d[2] / L];
  const t: V3 = Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const x0: V3 = [t[1] * z[2] - t[2] * z[1], t[2] * z[0] - t[0] * z[2], t[0] * z[1] - t[1] * z[0]];
  const xl = Math.hypot(...x0);
  const x: V3 = [x0[0] / xl, x0[1] / xl, x0[2] / xl];
  const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const from = mark(m);
  lathe(
    m,
    0,
    L,
    [
      [0, r],
      [1, r * 0.9],
    ],
    seg,
    PAINT,
    uv,
  );
  transform(
    m,
    from,
    (p) => [
      a[0] + x[0] * p[0] + y[0] * p[1] + z[0] * p[2],
      a[1] + x[1] * p[0] + y[1] * p[1] + z[1] * p[2],
      a[2] + x[2] * p[0] + y[2] * p[1] + z[2] * p[2],
    ],
    (n) => [x[0] * n[0] + y[0] * n[1] + z[0] * n[2], x[1] * n[0] + y[1] * n[1] + z[1] * n[2], x[2] * n[0] + y[2] * n[1] + z[2] * n[2]],
  );
}

/** a line (a suspension line, a riser): two thin crossed ribbons — seen from anywhere */
function line(m: Mesh, a: V3, b: V3, w: number, uv: [number, number]) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(...d) || 1;
  const u: V3 = [d[0] / L, d[1] / L, d[2] / L];
  for (const s of [[1, 0, 0] as V3, [0, 0, 1] as V3]) {
    const c0: V3 = [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]];
    const cl = Math.hypot(...c0) || 1;
    const c: V3 = [(c0[0] / cl) * w, (c0[1] / cl) * w, (c0[2] / cl) * w];
    quad(
      m,
      [
        [a[0] - c[0], a[1] - c[1], a[2] - c[2]],
        [b[0] - c[0], b[1] - c[1], b[2] - c[2]],
        [b[0] + c[0], b[1] + c[1], b[2] + c[2]],
        [a[0] + c[0], a[1] + c[1], a[2] + c[2]],
      ],
      c0,
      PAINT,
      uv,
    );
  }
}

/** a pilot standing (his boots at `at`, facing z); `arms`: his hands raised to the risers (under a canopy) or down */
function pilot(m: Mesh, at: V3, arms: "up" | "down", { suit: SUIT, vest: VEST, helmet: HELMET }: Look = F35) {
  const [x, y, z] = at;
  for (const s of [1, -1]) limb(m, [x + 0.11 * s, y + 0.02, z], [x + 0.12 * s, y + 0.86, z], 0.085, SUIT);
  // (boots)
  for (const s of [1, -1])
    box(m, [x + 0.05 * s - 0.06, y, z - 0.06], [x + 0.05 * s + 0.06 + 0.06 * s * 0, y + 0.12, z + 0.16], PAINT, BLACK);
  upright(
    m,
    0.84,
    1.5,
    [
      [0, 0.17],
      [0.4, 0.2],
      [0.85, 0.22],
      [1, 0.12],
    ],
    12,
    SUIT,
    [x, y, z],
  );
  // (the vest, the harness)
  upright(
    m,
    1.05,
    1.42,
    [
      [0, 0.215],
      [1, 0.228],
    ],
    12,
    VEST,
    [x, y, z],
  );
  // (the helmet, its visor)
  upright(
    m,
    1.5,
    1.82,
    [
      [0, 0.1],
      [0.3, 0.145],
      [0.75, 0.13],
      [1, 0.02],
    ],
    12,
    HELMET,
    [x, y, z],
  );
  box(m, [x - 0.1, y + 1.6, z + 0.1], [x + 0.1, y + 1.7, z + 0.14], PAINT, VISOR);
  for (const s of [1, -1]) {
    const sh: V3 = [x + 0.24 * s, y + 1.42, z];
    if (arms === "up") limb(m, sh, [x + 0.3 * s, y + 2.05, z + 0.04], 0.055, SUIT);
    else limb(m, sh, [x + 0.28 * s, y + 0.82, z + 0.04], 0.055, SUIT);
  }
}

/** a canopy's gores (orange and white), its apex up at `top`, its skirt `R` wide; both faces drawn (seen from under it) */
function canopy(m: Mesh, c: V3, R: number, H: number, gores = 24, vent = 0.35) {
  const prof: [number, number][] = [
    [0, R * 0.97],
    [0.25, R],
    [0.55, R * 0.86],
    [0.8, R * 0.55],
    [1, vent],
  ];
  const P = (k: number, i: number): V3 => {
    const th = (2 * Math.PI * k) / gores;
    const [t, r] = prof[i]!;
    return [c[0] + Math.cos(th) * r, c[1] + t * H, c[2] + Math.sin(th) * r];
  };
  for (let k = 0; k < gores; k++) {
    const uv = k % 2 ? WHITE : ORANGE;
    for (let i = 0; i + 1 < prof.length; i++) {
      const a = P(k, i),
        b = P(k + 1, i),
        d = P(k + 1, i + 1),
        e = P(k, i + 1);
      const mid: V3 = [(a[0] + d[0]) / 2 - c[0], (a[1] + d[1]) / 2 - c[1] + H * 0.2, (a[2] + d[2]) / 2 - c[2]];
      quad(m, [a, b, d, e], mid, PAINT, uv);
    }
  }
  return (k: number): V3 => P(k, 0);
}

// ---- ej-chute: the pilot under his canopy (7.4 m wide, its skirt 6.3 m over his boots); bo-chute: one of the crew
for (const [name, look] of [
  ["ej-chute", F35],
  ["bo-chute", CREW],
] as const) {
  const m = mesh();
  pilot(m, [0, 0, 0], "up", look);
  const skirt = canopy(m, [0, 6.3, 0], 3.7, 2.6);
  // (the risers from his shoulders to the confluence; the lines from there to the skirt — every other gore's seam)
  for (const s of [1, -1]) {
    line(m, [0.24 * s, 1.45, 0], [0.4 * s, 2.3, 0], 0.025, BLACK);
    for (let k = 0; k < 24; k += 2) {
      const p = skirt(k);
      if (Math.sign(p[0]) !== s && Math.abs(p[0]) > 0.3) continue;
      line(m, [0.4 * s, 2.3, 0], p, 0.012, LINE);
    }
  }
  await write(name, m, "assets/traffic", true);
}

/** the seat (a US16E's): its bucket, its headbox and drogue's housing, its rocket under it, its pads; `withPilot` him in it */
function seat(m: Mesh, withPilot: boolean) {
  box(m, [-0.27, 0, -0.32], [0.27, 0.12, 0.3], PAINT, SEAT);
  box(m, [-0.27, 0.12, -0.38], [0.27, 1.05, -0.26], PAINT, SEAT);
  box(m, [-0.29, 0.12, -0.32], [-0.25, 0.5, 0.28], PAINT, SEAT);
  box(m, [0.25, 0.12, -0.32], [0.29, 0.5, 0.28], PAINT, SEAT);
  box(m, [-0.18, 1.05, -0.4], [0.18, 1.36, -0.18], PAINT, SEAT);
  box(m, [-0.22, 0.14, -0.26], [0.22, 0.98, -0.2], PAINT, SEATPAD);
  // (the yellow and black handle between his knees)
  box(m, [-0.06, 0.16, 0.26], [0.06, 0.24, 0.32], PAINT, YELLOW);
  // (the rocket's nozzle under it)
  upright(
    m,
    -0.16,
    0,
    [
      [0, 0.06],
      [1, 0.09],
    ],
    10,
    BLACK,
  );
  if (!withPilot) return;
  // (seated: his thighs forward, his shins down, his back against the pad, his hands on the handle)
  for (const s of [1, -1]) {
    limb(m, [0.11 * s, 0.22, -0.15], [0.12 * s, 0.24, 0.32], 0.09, SUIT);
    limb(m, [0.12 * s, 0.24, 0.34], [0.12 * s, -0.25, 0.42], 0.075, SUIT);
    box(m, [0.12 * s - 0.06, -0.33, 0.36], [0.12 * s + 0.06, -0.22, 0.56], PAINT, BLACK);
  }
  upright(
    m,
    0.2,
    0.82,
    [
      [0, 0.18],
      [0.5, 0.21],
      [1, 0.13],
    ],
    12,
    SUIT,
    [0, 0, -0.02],
  );
  upright(
    m,
    0.4,
    0.76,
    [
      [0, 0.216],
      [1, 0.228],
    ],
    12,
    VEST,
    [0, 0, -0.02],
  );
  upright(
    m,
    0.82,
    1.14,
    [
      [0, 0.1],
      [0.3, 0.145],
      [0.75, 0.13],
      [1, 0.02],
    ],
    12,
    HELMET,
    [0, 0, -0.02],
  );
  box(m, [-0.1, 0.92, 0.08], [0.1, 1.02, 0.12], PAINT, VISOR);
  for (const s of [1, -1]) limb(m, [0.23 * s, 0.74, -0.02], [0.05 * s, 0.24, 0.28], 0.05, SUIT);
}

// ---- ej-seat: the pilot in his seat under its drogue (a 1.5 m canopy 5 m above the headbox)
{
  const m = mesh();
  seat(m, true);
  const sk = canopy(m, [0, 5.6, -0.3], 0.75, 0.6, 12, 0.12);
  for (let k = 0; k < 12; k += 2) line(m, [0, 1.36, -0.3], sk(k), 0.012, LINE);
  await write("ej-seat", m, "assets/traffic", true);
}

// ---- ej-seat0: the seat let go, empty
{
  const m = mesh();
  seat(m, false);
  await write("ej-seat0", m, "assets/traffic", true);
}

/** a canopy lying collapsed: its gores spread flat in a long rumpled fan, a hand's height above the ground or the sea */
function lying(m: Mesh, at: V3, L: number, W: number, gores = 16) {
  for (let k = 0; k < gores; k++) {
    const uv = k % 2 ? WHITE : ORANGE;
    const a = (k / gores - 0.5) * W,
      b = ((k + 1) / gores - 0.5) * W;
    const h = (x: number, z: number) => 0.08 + 0.12 * Math.abs(Math.sin(x * 2.1 + z * 1.3));
    for (let j = 0; j < 4; j++) {
      const z0 = at[2] + (j / 4) * L,
        z1 = at[2] + ((j + 1) / 4) * L;
      const n = 1 - (j + 0.5) / 4;
      const q: V3[] = [
        [at[0] + a * (0.4 + 0.6 * n), at[1] + h(a, z0), z0],
        [at[0] + b * (0.4 + 0.6 * n), at[1] + h(b, z0), z0],
        [at[0] + b * (0.4 + 0.6 * (n - 0.25)), at[1] + h(b, z1), z1],
        [at[0] + a * (0.4 + 0.6 * (n - 0.25)), at[1] + h(a, z1), z1],
      ];
      quad(m, q, [0, 1, 0], PAINT, uv);
    }
  }
}

// ---- ej-ground: standing, his canopy collapsed beside him on the ground, its lines to his harness
for (const [name, look] of [
  ["ej-ground", F35],
  ["bo-ground", CREW],
] as const) {
  const m = mesh();
  pilot(m, [0, 0, 0], "down", look);
  lying(m, [1.2, 0, -7.5], 6.5, 5);
  for (let k = -2; k <= 2; k++) line(m, [0.2, 1.3, 0], [1.2 + k * 0.9, 0.12, -1.2], 0.01, LINE);
  await write(name, m, "assets/traffic", true);
}

// ---- ej-water: in his raft (a yellow ring and floor), his head and shoulders up; his canopy spread on the sea by him
for (const [name, { suit, vest, helmet }] of [
  ["ej-water", { ...F35, suit: VEST }],
  ["bo-water", CREW],
] as const) {
  const [VEST, HELMET] = [name === "ej-water" ? vest : suit, helmet];
  const m = mesh();
  upright(
    m,
    -0.05,
    0.28,
    [
      [0, 0.85],
      [0.5, 0.95],
      [1, 0.82],
    ],
    20,
    RAFT,
  );
  upright(
    m,
    0.28,
    0.95,
    [
      [0, 0.19],
      [0.6, 0.22],
      [1, 0.12],
    ],
    12,
    VEST,
  );
  upright(
    m,
    0.95,
    1.27,
    [
      [0, 0.1],
      [0.3, 0.145],
      [0.75, 0.13],
      [1, 0.02],
    ],
    12,
    HELMET,
  );
  box(m, [-0.1, 1.05, 0.1], [0.1, 1.15, 0.14], PAINT, VISOR);
  lying(m, [-1.5, -0.03, -8], 7, 6);
  // (a sea dye marker's patch: a green stain on the water)
  const c = vert(m, [0, 0.01, 2.5], [0, 1, 0], PAINT, flat(40, 170, 90));
  const ring: number[] = [];
  for (let k = 0; k <= 16; k++) {
    const th = (2 * Math.PI * k) / 16;
    ring.push(vert(m, [Math.cos(th) * 2.2, 0.01, 2.5 + Math.sin(th) * 1.6], [0, 1, 0], PAINT, flat(40, 170, 90)));
  }
  for (let k = 0; k < 16; k++) m.idx.push(c, ring[k + 1]!, ring[k]!, c, ring[k]!, ring[k + 1]!);
  await write(name, m, "assets/traffic", true);
}

// ---- bo-fall: falling, his arms and his knees apart, the parachute's pack and the raft on his back
{
  const m = mesh();
  const L = CREW;
  for (const s of [1, -1]) {
    limb(m, [0.12 * s, 0.86, 0], [0.3 * s, 0.48, 0.24], 0.095, L.suit);
    limb(m, [0.3 * s, 0.48, 0.24], [0.34 * s, 0.1, -0.02], 0.075, L.suit);
    box(m, [0.34 * s - 0.06, 0, -0.08], [0.34 * s + 0.06, 0.12, 0.16], PAINT, BLACK);
    limb(m, [0.22 * s, 1.42, 0], [0.6 * s, 1.46, 0.08], 0.065, L.suit);
    limb(m, [0.6 * s, 1.46, 0.08], [0.8 * s, 1.74, 0.16], 0.052, L.suit);
    box(m, [0.8 * s - 0.05, 1.72, 0.12], [0.8 * s + 0.05, 1.84, 0.22], PAINT, BLACK);
  }
  const body: [number, number][] = [
    [0, 0.17],
    [0.4, 0.2],
    [0.85, 0.22],
    [1, 0.12],
  ];
  upright(m, 0.84, 1.5, body, 14, L.suit);
  upright(
    m,
    1.0,
    1.4,
    [
      [0, 0.212],
      [1, 0.226],
    ],
    14,
    L.vest,
  );
  upright(
    m,
    1.5,
    1.84,
    [
      [0, 0.12],
      [0.3, 0.165],
      [0.75, 0.15],
      [1, 0.02],
    ],
    14,
    L.helmet,
  );
  box(m, [-0.12, 1.6, 0.11], [0.12, 1.74, 0.16], PAINT, VISOR);
  box(m, [-0.21, 0.78, -0.42], [0.21, 1.46, -0.19], PAINT, L.vest);
  await write("bo-fall", m, "assets/traffic", true);
}

/** a disc about `c` facing +x (the orbiter's left), its rim `r` */
function disc(m: Mesh, c: V3, r: number, uv: [number, number], side = 1, seg = 28) {
  const o = vert(m, c, [side, 0, 0], PAINT, uv);
  const ring = Array.from({ length: seg + 1 }, (_, k) => {
    const th = (2 * Math.PI * k) / seg;
    return vert(m, [c[0], c[1] + Math.cos(th) * r, c[2] + Math.sin(th) * r], [side, 0, 0], PAINT, uv);
  });
  for (let k = 0; k < seg; k++) m.idx.push(o, ring[side > 0 ? k : k + 1]!, ring[side > 0 ? k + 1 : k]!);
}

// ---- bo-pole: the hatch's hole (dark, its steel frame) and the pole, 3 m of tube bent down and aft
{
  const m = mesh();
  const from = mark(m);
  disc(m, [0.03, 0, 0], 0.59, STEEL);
  disc(m, [0.045, 0, 0], 0.52, BLACK);
  const [co, si] = [Math.cos(HATCH_TURN), Math.sin(HATCH_TURN)];
  transform(
    m,
    from,
    (p) => [HATCH[0] + p[0] * co - p[2] * si, HATCH[1] + p[1], HATCH[2] + p[0] * si + p[2] * co],
    (n) => [n[0] * co - n[2] * si, n[1], n[0] * si + n[2] * co],
  );
  const a: V3 = [HATCH[0] - 0.2, HATCH[1] + 0.38, HATCH[2]],
    // (straight out first, then bent down)
    b: V3 = [POLE_END[0] - 0.3, HATCH[1] + 0.42, HATCH[2] - 0.35];
  const at = (t: number): V3 => [0, 1, 2].map((k) => (1 - t) ** 2 * a[k]! + 2 * t * (1 - t) * b[k]! + t * t * POLE_END[k]!) as V3;
  for (let i = 0; i < 12; i++) limb(m, at(i / 12), at((i + 1) / 12), 0.045, STEEL, 10);
  await write("bo-pole", m, "assets/traffic", true);
}

// ---- bo-hatch: a metre across, its tiles outside, its window
{
  const m = mesh();
  disc(m, [0.06, 0, 0], 0.51, TILE);
  disc(m, [0.065, 0, 0], 0.13, VISOR);
  disc(m, [-0.06, 0, 0], 0.51, STEEL, -1);
  for (let k = 0; k < 28; k++) {
    const [p, q] = [k, k + 1].map((i) => [Math.cos((2 * Math.PI * i) / 28) * 0.51, Math.sin((2 * Math.PI * i) / 28) * 0.51]) as [
      number[],
      number[],
    ];
    quad(
      m,
      [
        [-0.06, p[0]!, p[1]!],
        [-0.06, q[0]!, q[1]!],
        [0.06, q[0]!, q[1]!],
        [0.06, p[0]!, p[1]!],
      ],
      [0, p[0]!, p[1]!],
      PAINT,
      STEEL,
    );
  }
  await write("bo-hatch", m, "assets/traffic", true);
}
