// The Ranger's own lights (PLAN-COCKPIT K6): the navigation lights — red on the left wingtip, green on the
// right, white aft —, the white strobes at the wingtips (a double flash every 1.2 s), the two landing lights
// under the nose, ahead and a little down. Each set on the hull where a ray from outside meets it (its mesh:
// assets/ranger/ranger.bin — a delta, its tips at x ±4.1 m), a few centimetres out. Pure: their places,
// what each shows now (the cockpit's switches, the strobes' rhythm), the uniform ship.wgsl reads (S.lampN,
// S.lamp: its lenses lit on the hull, their glare drawn with the flames).
//
// The ship's frame: x to the left, y up, z the nose.

type V3 = [number, number, number];

/** (the A320's — docs/PLAN-A320.md, A2 —: its red anticollision beacons, its nose gear's taxi and runway turn-off
 *  lights, its wings' inspection lights) */
export type LampKind = "nav" | "strobe" | "landing" | "beacon" | "taxi" | "turnoff" | "wing";

export interface LampDef {
  id: string;
  kind: LampKind;
  /** roughly where (the ship's frame) [m], and the way out of the hull there: the ray comes in along −out */
  at: V3;
  out: V3;
  /** its colour (linear) and strength: the glare's display-referred brightness */
  colour: V3;
  /** a beam's direction (the landing lights'), its half-angle's cosine; none: all round */
  beam?: V3;
  cone?: number;
}

const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export const RANGER_LAMPS: LampDef[] = [
  { id: "navLeft", kind: "nav", at: [4.1, 0.45, -0.05], out: [1, 0, 0], colour: [3, 0.18, 0.09] },
  { id: "navRight", kind: "nav", at: [-4.05, 0.6, -0.05], out: [-1, 0, 0], colour: [0.24, 3, 0.9] },
  { id: "navTail", kind: "nav", at: [0.06, 0.5, -5.3], out: [0, 0, -1], colour: [2.4, 2.3, 2] },
  { id: "strobeLeft", kind: "strobe", at: [4.0, 0.45, -0.45], out: [1, 0, 0], colour: [4, 4, 4.4] },
  { id: "strobeRight", kind: "strobe", at: [-3.95, 0.6, -0.45], out: [-1, 0, 0], colour: [4, 4, 4.4] },
  {
    id: "landingLeft",
    kind: "landing",
    at: [1.1, 0.3, 6.2],
    out: [0, -1, 0],
    colour: [6, 5.8, 5.2],
    beam: norm([0, -0.14, 1]),
    cone: Math.cos((14 * Math.PI) / 180),
  },
  {
    id: "landingRight",
    kind: "landing",
    at: [-1.1, 0.3, 6.2],
    out: [0, -1, 0],
    colour: [6, 5.8, 5.2],
    beam: norm([0, -0.14, 1]),
    cone: Math.cos((14 * Math.PI) / 180),
  },
];

/** The F-35's (docs/PLAN-F35.md, F2): the navigation lights at its wingtips (the model's red and green lenses,
 *  scripts/build-f35.py), white anticollision strobes on its fins' tips and wingtips, the taxi and landing
 *  light on the nose gear's leg — lit with the gear down (ship.ts). */
export const F35_LAMPS: LampDef[] = [
  { id: "navLeft", kind: "nav", at: [5.36, 1.16, -2.75], out: [1, 0, 0], colour: [3, 0.18, 0.09] },
  { id: "navRight", kind: "nav", at: [-5.36, 1.16, -2.75], out: [-1, 0, 0], colour: [0.24, 3, 0.9] },
  { id: "navTail", kind: "nav", at: [0, 1.25, -7.0], out: [0, 0, -1], colour: [2.4, 2.3, 2] },
  { id: "strobeLeft", kind: "strobe", at: [2.0, 2.8, -5.35], out: [0, 1, 0], colour: [4, 4, 4.4] },
  { id: "strobeRight", kind: "strobe", at: [-2.0, 2.8, -5.35], out: [0, 1, 0], colour: [4, 4, 4.4] },
  {
    id: "landing",
    kind: "landing",
    at: [0, -0.4, 4.15],
    out: [0, 0, 1],
    colour: [6, 5.8, 5.2],
    beam: norm([0, -0.08, 1]),
    cone: Math.cos((12 * Math.PI) / 180),
  },
];

/** The lamps the shader takes (ship.wgsl S.lamp: three vec4s each — an A320 at night lights thirteen). */
export const MAX_LAMPS = 16;
/** After them, the glares out in the scene the same pass draws (a fight's flares — PLAN-RADAR-AAA RD8a): at most. */
export const MAX_GLARES = 48;

/** A glare out in the scene: where it is on the camera's axes [m] (the view's frame), its size [m], its colour
 *  (display-referred, as the lamps'). */
export interface Glare {
  c: V3;
  r: number;
  rgb: V3;
  /** a point of light — a runway's path light —, not a flare: a few pixels however far */
  small?: boolean;
}

/** A lamp set on the hull: its place [m], the hull's normal there. */
export interface PlacedLamp extends LampDef {
  p: V3;
  n: V3;
}

/** Each lamp onto the hull: a ray from 3 m out along `out` back in; where it meets the hull, 6 cm back out
 *  (or where it was said, if the ray misses). */
export function placeLamps(
  hull: { segment(o: V3, e: V3): { t: number; n: V3 } | null } | null,
  defs: LampDef[] = RANGER_LAMPS,
): PlacedLamp[] {
  return defs.map((L) => {
    const o: V3 = [L.at[0] + 3 * L.out[0], L.at[1] + 3 * L.out[1], L.at[2] + 3 * L.out[2]];
    const e: V3 = [L.at[0] - L.out[0], L.at[1] - L.out[1], L.at[2] - L.out[2]];
    const h = hull?.segment(o, e) ?? null;
    if (!h) return { ...L, p: L.at, n: L.out };
    const p: V3 = [o[0] + (e[0] - o[0]) * h.t, o[1] + (e[1] - o[1]) * h.t, o[2] + (e[2] - o[2]) * h.t];
    // (the face's normal, out of the hull: towards where the ray came from)
    const s = h.n[0] * L.out[0] + h.n[1] * L.out[1] + h.n[2] * L.out[2] < 0 ? -1 : 1;
    const n: V3 = [h.n[0] * s, h.n[1] * s, h.n[2] * s];
    // (out along the way the ray came: a thin wingtip's faces point up or down)
    return { ...L, p: [p[0] + 0.06 * L.out[0], p[1] + 0.06 * L.out[1], p[2] + 0.06 * L.out[2]], n };
  });
}

/** The strobes' light at time t [s]: two 50 ms flashes 150 ms apart, every 1.2 s. */
export function strobeAt(t: number): number {
  const f = (((t % 1.2) + 1.2) % 1.2) / 1.2;
  const k = f * 1.2;
  return k < 0.05 || (k >= 0.15 && k < 0.2) ? 1 : 0;
}

/** An anticollision beacon's light at time t [s]: a red flash of 0.12 s every second (the two of an airliner — its
 *  phase — half a second apart), its rise and fall soft (a xenon tube's). */
export function beaconAt(t: number, phase = 0): number {
  const f = (((t + phase) % 1) + 1) % 1;
  return f < 0.12 ? Math.sin((f / 0.12) * Math.PI) ** 0.5 : 0;
}

/** What each lamp shows now: its share of its light (0: off) — the cockpit's switches, the strobes' rhythm (the
 *  beacons with the navigation lights, the taxi and turn-off lights with the landing lights). */
export function lampLevels(
  lamps: LampDef[],
  s: { navLights: boolean; strobeLights: boolean; landingLights: boolean },
  t: number,
): number[] {
  return lamps.map((L, i) =>
    L.kind === "nav"
      ? s.navLights
        ? 1
        : 0
      : L.kind === "strobe"
        ? s.strobeLights
          ? strobeAt(t)
          : 0
        : L.kind === "beacon"
          ? s.navLights
            ? beaconAt(t, i % 2 ? 0.5 : 0)
            : 0
          : L.kind === "wing"
            ? 0
            : s.landingLights
              ? 1
              : 0,
  );
}

/** The lamps' uniform (ship.wgsl S.lampN then S.lamp): the count; per lamp its place and lens radius, its
 *  colour × level, its beam and cone's cosine (−2: all round). Those off left out. */
export function lampUniform(lamps: PlacedLamp[], levels: number[], glares: Glare[] = []): Float32Array<ArrayBuffer> {
  const u = new Float32Array(4 + (MAX_LAMPS + MAX_GLARES) * 12);
  let n = 0;
  lamps.forEach((L, i) => {
    const k = levels[i] ?? 0;
    if (k <= 0 || n >= MAX_LAMPS) return;
    const r = L.kind === "landing" ? 0.09 : 0.05;
    const b = L.beam ?? [0, 0, 0];
    u.set([...L.p, r, L.colour[0] * k, L.colour[1] * k, L.colour[2] * k, 0, ...b, L.beam ? (L.cone ?? 0.9) : -2], 4 + n * 12);
    n++;
  });
  u[0] = n;
  // (the glares after the lamps' slots — their place already the view's: −3 says so —, their count apart: the hull's
  // lenses are lit by the lamps alone)
  const g = Math.min(glares.length, MAX_GLARES);
  for (let j = 0; j < g; j++) {
    const G = glares[j]!;
    u.set([...G.c, G.r, ...G.rgb, 0, 0, 0, 0, G.small ? -4 : -3], 4 + (MAX_LAMPS + j) * 12);
  }
  u[1] = g;
  return u;
}
