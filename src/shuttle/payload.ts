// What the Shuttle's arm handles (docs/PLAN-NAVETTE-HELICOPTERES.md, N11): Hubble, as Atlantis had it in May 2009 (STS-125) — eleven tons,
// thirteen metres —, upright on its berth across the bay, held by the pin on its side, or let go; what stands round it that the arm must
// not touch. Its mesh (assets/shuttle/hubble.bin): its origin its grapple pin, y its aperture's way, −z into it. Pure: the ship's frame.
import { TriBVH } from "../system/collide";
import { ARM, add, type ArmPose, dot, type End, type Joints, armPose, len, type M3, type V3 } from "./arm";

export const HUBBLE = {
  /** its mass [kg]; its half-length from its middle, its radius [m] */
  kg: 11_110,
  half: 6.69,
  radius: 2.15,
  /** its middle from its pin, on its mesh's axes */
  middle: [1.36, -0.1, -1.25] as V3,
  /** its foot from its pin along its axis */
  foot: -6.79,
  /** the squared radii of gyration about its middle, its mesh's axes [m²] (NASA: 36 000, 87 000, 94 000 kg m²) */
  k2: [7.9, 3.3, 8.4] as V3,
} as const;
/** its two solar arrays, from its middle on its mesh's axes: how far out they begin and end (x), half their length (z), their height, half
 *  their thickness [m] */
const WING = { from: 2.35, to: 5.75, half: 6.4, y: -0.62, thick: 0.13 } as const;
/** What a hull meets of it, on its mesh's axes from its middle [m]: its tube, its two arrays. */
let solid: TriBVH | null = null;
export function hubbleHull(): TriBVH {
  if (solid) return solid;
  const P: number[] = [],
    T: number[] = [];
  // (the tube: 16 sides, a ring every 1.7 m — the other hull's points meet its faces, its own points the other's)
  const N = 16,
    ROWS = 8;
  for (let j = 0; j <= ROWS; j++)
    for (let i = 0; i < N; i++) {
      const a = (2 * Math.PI * i) / N;
      P.push(HUBBLE.radius * Math.cos(a), HUBBLE.half * ((2 * j) / ROWS - 1), HUBBLE.radius * Math.sin(a));
    }
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < N; i++) {
      const [a, b] = [j * N + i, j * N + ((i + 1) % N)];
      T.push(a, b, a + N, b, b + N, a + N);
    }
  for (const j of [0, ROWS]) for (let i = 1; i < N - 1; i++) T.push(j * N, j * N + i, j * N + i + 1);
  // (each array: a sheet of points a metre apart)
  for (const s of [-1, 1]) {
    const at = P.length / 3;
    const [nx, nz] = [4, 13];
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) P.push(s * (WING.from + ((WING.to - WING.from) * i) / nx), WING.y, WING.half * ((2 * j) / nz - 1));
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = at + j * (nx + 1) + i;
        T.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
      }
  }
  return (solid = new TriBVH(new Float32Array(P), new Uint32Array(T)));
}
/** its berth: across the bay there, its platform's top [m] */
export const BERTH = { z: -2, top: 5.4 } as const;

/** its mesh and its berth's (assets/shuttle/hubble.bin, two parts) */
export const PAYLOAD_MESHES = ["hubble", "hubble-berth"] as const;
export type PayloadMeshId = (typeof PAYLOAD_MESHES)[number];

/** a body on the ship's frame: its origin, its axes' images */
export interface Placed {
  at: V3;
  axes: M3;
}
const D = Math.PI / 180;

/** Hubble upright, its middle's column at (x, z), its foot at `foot`, its pin's side turned `psi` from the nose [deg] (its pin faces the
 *  arm's shoulder). */
export function upright(x: number, foot: number, z: number, psi = -15): Placed {
  const u: V3 = [Math.sin(psi * D), 0, -Math.cos(psi * D)];
  const Z: V3 = [-u[0], 0, -u[2]];
  const X: V3 = [Z[2], 0, -Z[0]];
  const at = add(add([x, foot - HUBBLE.foot, z], X, -HUBBLE.middle[0]), Z, -HUBBLE.middle[2]);
  return { at, axes: [X, [0, 1, 0], Z] };
}
export const BERTHED = upright(0, BERTH.top, BERTH.z);
/** held up over the bay, clear of everything: where it is let go, where it is taken */
export const ALOFT = upright(0, 7.8, 2.5, -40);

/** The arm's end on its pin, `off` metres short of it. */
export function onPin(p: Placed, off = 0): End {
  const dir = p.axes[2].map((x) => -x) as V3;
  return { at: add(p.at, dir, 0.14 - off), dir, up: p.axes[1] };
}
/** What the arm holds, from where its end is. */
export function heldBy(e: End, grip: { at: V3; axes: M3 }): Placed {
  const X = crossed(e);
  const F: M3 = [X, e.up, e.dir.map((x) => -x) as V3];
  const home = (l: V3): V3 => add(add([F[0][0] * l[0], F[0][1] * l[0], F[0][2] * l[0]], F[1], l[1]), F[2], l[2]);
  return { at: add(e.at, home(grip.at)), axes: grip.axes.map(home) as M3 };
}
/** How it is held: its place on the end's own axes (x, its top, back along it). */
export function gripOf(e: End, p: Placed): { at: V3; axes: M3 } {
  const F: M3 = [crossed(e), e.up, e.dir.map((x) => -x) as V3];
  const own = (v: V3): V3 => [dot(v, F[0]), dot(v, F[1]), dot(v, F[2])];
  return { at: own(add(p.at, e.at, -1)), axes: p.axes.map(own) as M3 };
}
const crossed = (e: End): V3 => {
  // (its x: its top × back along it)
  const z = e.dir.map((x) => -x) as V3;
  return [e.up[1] * z[2] - e.up[2] * z[1], e.up[2] * z[0] - e.up[0] * z[2], e.up[0] * z[1] - e.up[1] * z[0]];
};
export const middleOf = (p: Placed): V3 => HUBBLE.middle.reduce((a, k, i) => add(a, p.axes[i]!, k), p.at as V3);

/** What the pin is off the end: across, along (> 0: still ahead), askew [m, deg]. */
export function pinOff(e: End, p: Placed): { across: number; along: number; askew: number } {
  const w = onPin(p);
  const d = add(w.at, e.at, -1);
  const along = dot(d, e.dir);
  const across = Math.sqrt(Math.max(dot(d, d) - along * along, 0));
  const turn = Math.max(Math.acos(Math.min(dot(e.dir, w.dir), 1)), Math.acos(Math.min(Math.max(dot(e.up, w.up), -1), 1)));
  return { across, along, askew: turn / D };
}

// ---- what it must not touch: boxes on the ship's frame [m]
interface Box {
  id: "cabin" | "bay" | "doors" | "pods" | "fin" | "docking" | "berth";
  lo: V3;
  hi: V3;
}
export const ORBITER: Box[] = [
  { id: "cabin", lo: [-2.7, 0, 10.6], hi: [2.7, 7.1, 19] },
  // (the sills and what lies in the bay below them; the arm's own cradles are on the left one)
  { id: "bay", lo: [-2.6, 0, -7.7], hi: [2.6, 3.75, 10.5] },
  { id: "doors", lo: [2.75, 1.5, -7.7], hi: [5.7, 3.95, 7.9] },
  { id: "doors", lo: [-5.7, 1.5, -7.7], hi: [-2.6, 3.95, 10.4] },
  { id: "pods", lo: [-3.7, 2.5, -18], hi: [3.7, 6.9, -9.4] },
  { id: "fin", lo: [-0.6, 5, -19], hi: [0.6, 14, -9.6] },
  { id: "docking", lo: [-1.3, 3, 7.3], hi: [1.3, 5.2, 10.5] },
  { id: "berth", lo: [-2.35, 0, BERTH.z - 1.3], hi: [2.35, 5.1, BERTH.z + 1.3] },
];
const outside = (p: V3, b: Box) => Math.hypot(...([0, 1, 2] as const).map((i) => Math.max(b.lo[i]! - p[i]!, p[i]! - b.hi[i]!, 0)));
const along = (a: V3, b: V3, step: number): V3[] => {
  const n = Math.max(1, Math.ceil(len(add(b, a, -1)) / step));
  return Array.from({ length: n + 1 }, (_, i) => add(a, add(b, a, -1), i / n));
};
/** the booms' and the hand's radii [m] */
const BOOM = 0.17,
  HAND = 0.2;
const toColumn = (p: V3, h: Placed): number => {
  const m = middleOf(h);
  const d = add(p, m, -1);
  const a = dot(d, h.axes[1]);
  const r = Math.sqrt(Math.max(dot(d, d) - a * a, 0));
  return Math.hypot(Math.max(r - HUBBLE.radius, 0), Math.max(Math.abs(a) - HUBBLE.half, 0));
};

/** How far a point is from its arrays [m]. */
const toWings = (p: V3, h: Placed): number => {
  const d = add(p, middleOf(h), -1);
  const x = Math.abs(dot(d, h.axes[0]));
  const y = Math.abs(dot(d, h.axes[1]) - WING.y),
    z = Math.abs(dot(d, h.axes[2]));
  return Math.hypot(Math.max(WING.from - x, x - WING.to, 0), Math.max(y - WING.thick, 0), Math.max(z - WING.half, 0));
};
const WING_AT = [-1, 1].flatMap((s) =>
  [0, 1, 2, 3, 4].flatMap((i) =>
    Array.from({ length: 13 }, (_, k): V3 => [s * (WING.from + ((WING.to - WING.from) * i) / 4), WING.y, WING.half * (k / 6 - 1)]),
  ),
);

/** How near the arm — and what it holds — is to touching something [m], and what; its pedestals and cradles left out. `still`: Hubble when
 *  it does not hold it (it may touch its pin's side with its hand's end alone). */
export function clearance(q: Joints, held: Placed | null, still: Placed | null, berth = true): { gap: number; what: string } {
  const P: ArmPose = armPose(q);
  let gap = Infinity,
    what = "";
  const see = (d: number, w: string) => {
    if (d < gap) (gap = d), (what = w);
  };
  const boxes = ORBITER.filter((b) => berth || b.id !== "berth");
  const links: [V3, V3, number, boolean][] = [
    [add(P.shoulder, add(P.elbow, P.shoulder, -1), 0.12), P.elbow, BOOM, false],
    [P.elbow, P.wrist, BOOM, false],
    [P.wrist, P.at, HAND, true],
  ];
  for (const [a, b, r, hand] of links)
    for (const p of along(a, b, 0.4)) {
      for (const x of boxes) see(outside(p, x) - r, x.id);
      if (still && !(hand && len(add(p, P.at, -1)) < 0.9)) see(toColumn(p, still) - r, "hubble");
      if (still) see(toWings(p, still) - r, "arrays");
    }
  if (held) {
    // (its column: discs along it, their edge towards each box)
    const m = middleOf(held);
    for (const p of along(add(m, held.axes[1], -HUBBLE.half + 0.05), add(m, held.axes[1], HUBBLE.half), 0.6))
      for (const x of boxes) {
        const near = p.map((v, i) => Math.min(Math.max(v, x.lo[i]!), x.hi[i]!)) as V3;
        const d = add(near, p, -1);
        const up = dot(d, held.axes[1]);
        const side = Math.sqrt(Math.max(dot(d, d) - up * up, 0));
        see(Math.hypot(Math.max(side - HUBBLE.radius, 0), up), x.id);
      }
    for (const l of WING_AT) {
      const p = l.reduce((a, k, i) => add(a, held.axes[i]!, k), m);
      for (const x of boxes) see(outside(p, x) - WING.thick, x.id);
    }
    // (and the booms against it)
    for (const [a, b, r, hand] of links)
      for (const p of along(a, b, 0.4)) {
        if (!hand) see(toColumn(p, held) - r, "hubble");
        see(toWings(p, held) - r, "arrays");
      }
  }
  return { gap, what };
}
/** the arm's end over its cradles or anywhere near them: its own sill is no obstacle there */
export const nearCradle = (q: Joints) => Math.abs(q[0]) < 3 && q[1] < 26 && Math.abs(q[1] + q[2]) < 8;
export const ARM_REACH = ARM.upper + ARM.lower + ARM.wrist + ARM.hand;
