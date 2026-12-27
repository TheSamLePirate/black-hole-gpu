// The Space Shuttle's propulsion in space (docs/PLAN-NAVETTE-HELICOPTERES.md, N4): its two orbital engines, its 44 reaction control
// thrusters, the propellant tank by tank and the valves between them. Pure — the flight's side: controller/shuttleprop.ts.
//
// The thrusters as NASA's own program selects them (rcs-data.ts): a command (forward, up, roll…) fires its few jets; what they also
// turn, the autopilot stops with the rotation jets for the share of the time it takes (« rotational compensation »); what they also
// push stays — turning, the orbiter drifts a little, as the real one. A jet shut off, dry or without pressure: the next of its group.

export type { Cmd } from "./rcs-data";
import {
  type Cmd,
  GROUPS,
  HIGHZ,
  LOADS,
  OMS,
  RCS_BARE,
  RCS_FLOW,
  RCS_ROWS,
  SELECT_ALT,
  SELECT_BURN,
  SELECT_ENTRY,
  SELECT_LOWZ,
  SELECT_P,
  SELECT_V,
  type Select,
} from "./rcs-data";

export type V3 = [number, number, number];
const LBF = 4.4482216;
const LB = 0.45359237;
const IN = 0.0254;
const G0 = 9.80665;

/** the structure's stations [in] ↔ the ship's frame [m] (x left, y up, z the nose): the reference centre of gravity on VESSELS' */
const REF = { sta: 1076.7, wl: 374.1, y: 2.6, z: -2.7 };
export const toShip = ([sta, bl, wl]: V3): V3 => [-bl * IN, REF.y + (wl - REF.wl) * IN, REF.z - (sta - REF.sta) * IN];
/** NASA's body axes (forward, right, down) ↔ the ship's (left, up, nose) */
export const bodyToShip = (v: V3): V3 => [-v[1], -v[2], v[0]];
export const shipToBody = (v: V3): V3 => [v[2], -v[0], -v[1]];

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

export type Module = "F" | "L" | "R";
export type TankId = keyof typeof LOADS;
export const TANKS = Object.keys(LOADS) as TankId[];

export interface RcsJet {
  id: string;
  module: Module;
  /** the manifold that feeds it: its number (5: the verniers') */
  manifold: number;
  vernier: boolean;
  /** its push on the orbiter [N], where [m] (the ship's frame), the torque along it over the push [m] */
  F: V3;
  at: V3;
  C: number;
  /** its nozzle [m], the exhaust's way */
  nozzle: V3;
  out: V3;
  /** its flow [kg/s] */
  flow: number;
}

export const RCS: RcsJet[] = RCS_ROWS.map(([id, F, at, C, nozzle]) => {
  const manifold = Number(id[1]);
  const vernier = manifold === 5;
  // (the pods' primaries: without what their plumes push on the wings and the tail)
  const way = id[2]!;
  const bare = !vernier && id[0] !== "F" ? RCS_BARE[way === "L" || way === "R" ? "S" : way] : undefined;
  const f = bodyToShip(bare ? [bare[0], id[0] === "R" ? -bare[1] : bare[1], bare[2]] : F);
  const l = Math.hypot(...f);
  return {
    id,
    module: id[0] as Module,
    manifold,
    vernier,
    F: bodyToShip(F).map((x) => x * LBF) as V3,
    at: toShip(at),
    C: C * 0.3048,
    nozzle: toShip(nozzle),
    out: f.map((x) => -x / l) as V3,
    flow: (vernier ? RCS_FLOW.vernier : RCS_FLOW.primary) * LB,
  };
});
/** The game's model has its nozzles up to 25 cm from NASA's places: each plume leaves the model's (measured on its mesh, the nose's on the
 *  hull along their thrust; the pods' by letter — left side, x to the left). */
const PODS: Record<string, V3> = {
  "1A": [2.9, 4.99, -15.11],
  "3A": [3.24, 4.99, -15.11],
  "4S": [3.57, 4.67, -13.92],
  "2S": [3.57, 4.67, -14.22],
  "3S": [3.57, 4.67, -14.51],
  "1S": [3.57, 4.67, -14.81],
  "4U": [3.14, 5.47, -13.81],
  "2U": [3.14, 5.47, -14.1],
  "1U": [3.14, 5.47, -14.4],
  "4D": [2.89, 3.78, -14.11],
  "2D": [2.91, 3.78, -14.4],
  "3D": [2.89, 3.77, -14.69],
  "5S": [3.6, 4.55, -15.02],
  "5D": [2.9, 4.8, -15.0],
};
const NOSE: Record<string, number> = { F1F: 0.04, F2F: 0.08, F3F: 0.14, F1U: 0.03, F2U: 0.03, F3U: 0.06, F5L: -0.26, F5R: -0.26 };
/** Its plumes (vessels.ts jets): the two orbital engines, then its thrusters in RCS' order. */
export const PLUMES = [
  ...[2.22, -2.22].map((x) => ({
    p: [x, 6.0, -15.5] as V3,
    d: [0, 0.2756, -0.9613] as V3,
    half: [0.55, 0.55] as [number, number],
    u: [1, 0, 0] as V3,
    main: true,
  })),
  ...RCS.map((j) => {
    const way = j.id[2]!;
    const at = PODS[j.id[1]! + (way === "L" || way === "R" ? "S" : way)];
    const p: V3 = j.module === "F" ? add(j.nozzle, j.out, NOSE[j.id] ?? -0.03) : [j.module === "R" ? -at![0] : at![0], at![1], at![2]];
    // (the nozzle's own axis across: any at right angles to its plume)
    const side = Math.abs(j.out[2]) > 0.9 ? ([1, 0, 0] as V3) : ([0, 0, 1] as V3);
    const u = add(side, j.out, -(side[0] * j.out[0] + side[1] * j.out[1] + side[2] * j.out[2]));
    const l = Math.hypot(...u);
    const r = j.vernier ? 0.035 : 0.12;
    return {
      p,
      d: j.out,
      half: [r, r] as [number, number],
      u: u.map((x) => x / l) as V3,
      main: false,
      // (870 lbf in a vacuum: a cone some metres long; a vernier's 24, a hand's)
      len: j.vernier ? 0.7 : 5,
    };
  }),
  // (then the ascent's five — controller/ascent.ts ascentLevels —: the three main engines, gimballed some 15° through the stack's centre of
  //  mass; the boosters, at their nozzles' exits)
  ...[
    [0, 4.4],
    [1.5, 1.9],
    [-1.5, 1.9],
  ].map(([x, y]) => ({
    p: [x!, y!, -15.7] as V3,
    d: [0, 0.2588, -0.9659] as V3,
    half: [1.1, 1.1] as [number, number],
    u: [1, 0, 0] as V3,
    main: true,
    launch: true,
    len: 22,
  })),
  ...[6.35, -6.35].map((x) => ({
    p: [x, -5.3, -17.9] as V3,
    d: [0, 0, -1] as V3,
    half: [1.9, 1.9] as [number, number],
    u: [1, 0, 0] as V3,
    main: true,
    solid: true,
    launch: true,
    len: 90,
  })),
];
const INDEX = new Map(RCS.map((j, i) => [j.id, i]));
export const jetIndex = (id: string) => INDEX.get(id) ?? -1;

/** a jet's torque about a point [N m], the ship's axes (right-handed: x left, y up, z nose) */
function torqueOf(j: RcsJet, com: V3): V3 {
  // (C·F: the couple along the thrust; NASA's axes and the ship's both right-handed: a rotation apart)
  return add(cross(add(j.at, com, -1), j.F), j.F, j.C);
}

/** What a command does, its jets firing at full: each jet's share of the time, the push [N], the torque [N m] left. */
export interface Response {
  duty: Float64Array;
  F: V3;
  tau: V3;
  /** the angular acceleration [rad/s²], (pitch up, yaw right, roll right) */
  alpha: V3;
}

export interface Body {
  com: V3;
  /** the inertia on the ship's axes [kg m²] */
  I: [V3, V3, V3];
}

function inverse(m: [V3, V3, V3]): [V3, V3, V3] {
  const [a, b, c] = m;
  const r0 = cross(b, c),
    r1 = cross(c, a),
    r2 = cross(a, b);
  const d = a[0] * r0[0] + a[1] * r0[1] + a[2] * r0[2];
  return [
    [r0[0] / d, r1[0] / d, r2[0] / d],
    [r0[1] / d, r1[1] / d, r2[1] / d],
    [r0[2] / d, r1[2] / d, r2[2] / d],
  ];
}
const mul = (m: [V3, V3, V3], v: V3): V3 => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as V3;

const ROT: [Cmd, Cmd][] = [
  ["+P", "-P"],
  ["+W", "-W"],
  ["+R", "-R"],
];
export const CMDS: Cmd[] = ["+X", "-X", "+Y", "-Y", "+Z", "-Z", "+R", "-R", "+P", "-P", "+W", "-W"];

/**
 * Each command's response with the jets that work: as selected, then its unwanted turning stopped by the rotation commands
 * (`compensate`: NASA's « ROT »). Null: no jet to do it.
 */
export function responses(sel: Select, works: (i: number) => boolean, body: Body, compensate = true): Record<Cmd, Response | null> {
  const Ii = inverse(body.I);
  const raw = {} as Record<Cmd, Response | null>;
  for (const c of CMDS) {
    const duty = new Float64Array(RCS.length);
    let ok = !!sel[c];
    for (const [g, n] of sel[c] ?? []) {
      const on = GROUPS[g]!.map(jetIndex).filter(works).slice(0, n);
      if (!on.length) ok = false;
      for (const i of on) duty[i] = 1;
    }
    raw[c] = ok ? respond(duty, body.com, Ii) : null;
  }
  if (!compensate) return raw;
  const out = {} as Record<Cmd, Response | null>;
  for (const c of CMDS) {
    const r = raw[c];
    if (!r) {
      out[c] = null;
      continue;
    }
    // the axes to still: the two others for a turn, all three for a push
    const own = ROT.findIndex((p) => p.includes(c));
    const axes = [0, 1, 2].filter((a) => a !== own);
    const duty = Float64Array.from(r.duty);
    // (the rotation command of each axis and its share: a linear system, the sign of each taken against what is left)
    let sign: number[] = axes.map((a) => (r.alpha[a]! > 0 ? 1 : 0));
    for (let pass = 0; pass < 8; pass++) {
      const by = axes.map((a, k) => raw[ROT[a]![sign[k]!]!]);
      if (by.some((b) => !b)) break;
      const A = axes.map((a) => by.map((b) => b!.alpha[a]!));
      const x = solve(
        A,
        axes.map((a) => -r.alpha[a]!),
      );
      const wrong = x.findIndex((v) => v < -1e-9);
      if (wrong >= 0 && pass < 7) {
        sign = sign.map((s, k) => (k === wrong ? 1 - s : s));
        continue;
      }
      x.forEach((v, k) => {
        for (let i = 0; i < duty.length; i++) duty[i] = duty[i]! + Math.max(v, 0) * by[k]!.duty[i]!;
      });
      break;
    }
    out[c] = respond(duty, body.com, Ii);
  }
  return out;
}

function respond(duty: Float64Array, com: V3, Ii: [V3, V3, V3]): Response {
  let F: V3 = [0, 0, 0],
    tau: V3 = [0, 0, 0];
  for (let i = 0; i < duty.length; i++) {
    if (!duty[i]) continue;
    F = add(F, RCS[i]!.F, duty[i]);
    tau = add(tau, torqueOf(RCS[i]!, com), duty[i]);
  }
  const a = mul(Ii, tau);
  // (about the ship's left, up and nose axes: a pitch down, a yaw left and a roll to the right)
  return { duty, F, tau, alpha: [-a[0], -a[1], a[2]] };
}

/** a small linear system (2 or 3 unknowns), by elimination */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]!]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(M[k]![i]!) > Math.abs(M[p]![i]!)) p = k;
    [M[i], M[p]] = [M[p]!, M[i]!];
    if (Math.abs(M[i]![i]!) < 1e-12) return b.map(() => 0);
    for (let k = 0; k < n; k++)
      if (k !== i) {
        const f = M[k]![i]! / M[i]![i]!;
        for (let j = i; j <= n; j++) M[k]![j]! -= f * M[i]![j]!;
      }
  }
  return M.map((r, i) => r[n]! / r[i]!);
}

// ------------------------------------------------------------------------------------ the tanks, the valves

/** The propellant aboard [kg], and what each tank still pushes out without its helium [kg]. */
export interface Tanks {
  kg: Record<TankId, number>;
  gas: Record<TankId, number>;
}
/** the share of a tank its own gas empties, its helium shut (RCS training manual 2102A: a tank under 23 % when shut can be drained) */
export const BLOWDOWN = 0.22;
export const fullTanks = (): Tanks => ({
  kg: { ...LOADS },
  gas: Object.fromEntries(TANKS.map((k) => [k, BLOWDOWN * LOADS[k]])) as Record<TankId, number>,
});
export const PROP_FULL = Object.values(LOADS).reduce((a, b) => a + b, 0);
/** the forward module's tanks, in the ship's frame [m] (between its bulkheads, STA 327 to 378 — under its yaw jets) */
export const FWD_TANK: V3 = toShip([350, 0, 365]);
/** The forward module's four yaw thrusters: both sides together they push nothing and turn nothing. Its propellant left is burnt through them
 *  before the entry, when the centre of gravity asks it (Shuttle Crew Operations Manual, « Reaction control system »). */
export const FWD_YAW: readonly number[] = ["F1L", "F2R", "F3L", "F4R"].map((id) => RCS.findIndex((j) => j.id === id));
export const propLeft = (T: Tanks) => TANKS.reduce((a, k) => a + T.kg[k], 0);

/** The valves shut or open by the crew, by FlightGear's names (« rcs/mfold-left-rcs-valve-1 »); not there: as the flight sets them —
 *  the helium, the tanks and the manifolds open, the crossfeeds shut. */
export type Valves = Record<string, number>;
export const VALVES: string[] = [
  ...["fwd", "left", "right"].flatMap((s) => ["A", "B"].map((v) => `rcs/helium-${s}-rcs-valve-${v}`)),
  "rcs/tank-fwd-rcs-valve-12",
  "rcs/tank-fwd-rcs-valve-345",
  ...["left", "right"].flatMap((s) => ["12", "345A", "345B"].map((v) => `rcs/tank-${s}-rcs-valve-${v}`)),
  ...["fwd", "left", "right"].flatMap((s) => [1, 2, 3, 4, 5].map((v) => `rcs/mfold-${s}-rcs-valve-${v}`)),
  ...["left", "right"].flatMap((s) => ["12", "345"].map((v) => `rcs/crossfeed-${s}-rcs-valve-${v}`)),
  ...["helium", "tank", "crossfeed"].flatMap((k) =>
    ["left", "right"].flatMap((s) => ["A", "B"].map((v) => `oms/${k}-${s}-oms-valve-${v}`)),
  ),
];
export const valveOpen = (V: Valves, id: string) => (V[id] ?? (id.includes("crossfeed") ? 0 : 1)) > 0;

const SIDE = { F: "fwd", L: "left", R: "right" } as const;
/** a tank's helium: on (either valve; the RCS pods' each for one propellant: both) */
export function pressurised(V: Valves, k: TankId): boolean {
  if (k === "rcsF") return valveOpen(V, "rcs/helium-fwd-rcs-valve-A") && valveOpen(V, "rcs/helium-fwd-rcs-valve-B");
  const s = k.endsWith("L") ? "left" : "right";
  const [a, b] = ["A", "B"].map((v) => valveOpen(V, `${k.startsWith("oms") ? "oms" : "rcs"}/helium-${s}-${k.slice(0, 3)}-valve-${v}`));
  return k.startsWith("oms") ? a! || b! : a! && b!;
}
/** a tank that gives: some left, and pushed */
export const gives = (T: Tanks, V: Valves, k: TankId) => T.kg[k] > 1e-6 && (pressurised(V, k) || T.gas[k] > 1e-6);

/** What its gauges read: the share left, its helium's pressure and the propellant's [psi] — the helium bottles filled at 4 800 psi (the
 *  orbital engines') and 3 600 (the thrusters'), a third of it left once the tank is empty; the propellant held at 250, its helium shut:
 *  what the gas over it still pushes. */
export function gaugeOf(T: Tanks, V: Valves, k: TankId): { share: number; he: number; psi: number } {
  const share = T.kg[k] / LOADS[k];
  const full = k.startsWith("oms") ? 4800 : 3600;
  return {
    share,
    he: full * (0.31 + 0.69 * share),
    psi: 250 * (pressurised(V, k) ? 1 : 0.4 + 0.6 * Math.min(T.gas[k] / (BLOWDOWN * LOADS[k]), 1)),
  };
}

const omsOut = (V: Valves, s: "left" | "right") => valveOpen(V, `oms/tank-${s}-oms-valve-A`) || valveOpen(V, `oms/tank-${s}-oms-valve-B`);
const omsCross = (V: Valves, s: "left" | "right") =>
  valveOpen(V, `oms/crossfeed-${s}-oms-valve-A`) || valveOpen(V, `oms/crossfeed-${s}-oms-valve-B`);
const legOut = (V: Valves, s: "left" | "right", leg: "12" | "345") =>
  leg === "12"
    ? valveOpen(V, `rcs/tank-${s}-rcs-valve-12`)
    : valveOpen(V, `rcs/tank-${s}-rcs-valve-345A`) || valveOpen(V, `rcs/tank-${s}-rcs-valve-345B`);

/** The tanks that feed a jet now, its own first; then by the crossfeed line: the orbital engines' (the interconnect), the other pod's. */
export function feedOf(T: Tanks, V: Valves, j: RcsJet): TankId | null {
  const s = SIDE[j.module];
  if (!valveOpen(V, `rcs/mfold-${s}-rcs-valve-${j.manifold}`)) return null;
  const leg = j.manifold <= 2 ? "12" : "345";
  if (s === "fwd") return valveOpen(V, `rcs/tank-fwd-rcs-valve-${leg}`) && gives(T, V, "rcsF") ? "rcsF" : null;
  const own: TankId = s === "left" ? "rcsL" : "rcsR";
  if (legOut(V, s, leg) && gives(T, V, own)) return own;
  if (!valveOpen(V, `rcs/crossfeed-${s}-rcs-valve-${leg}`)) return null;
  // (the fuller pod first: the two emptied alike)
  const pods = [
    ["omsL", "left"],
    ["omsR", "right"],
  ] as const;
  for (const [k, side] of T.kg.omsR > T.kg.omsL ? [pods[1], pods[0]] : pods)
    if (omsCross(V, side) && omsOut(V, side) && gives(T, V, k)) return k;
  const other = s === "left" ? "right" : "left";
  const theirs: TankId = s === "left" ? "rcsR" : "rcsL";
  return valveOpen(V, `rcs/crossfeed-${other}-rcs-valve-${leg}`) && legOut(V, other, leg) && gives(T, V, theirs) ? theirs : null;
}
/** The tank that feeds an orbital engine: its pod's, else the other's by the two crossfeeds. */
export function omsFeed(T: Tanks, V: Valves, s: "left" | "right"): TankId | null {
  const k: TankId = s === "left" ? "omsL" : "omsR";
  if (omsOut(V, s) && gives(T, V, k)) return k;
  const o = s === "left" ? "right" : "left";
  const ok: TankId = s === "left" ? "omsR" : "omsL";
  return omsCross(V, s) && omsCross(V, o) && omsOut(V, o) && gives(T, V, ok) ? ok : null;
}

/** Propellant drawn from a tank [kg]. */
export function draw(T: Tanks, V: Valves, k: TankId, kg: number) {
  T.kg[k] = Math.max(T.kg[k] - kg, 0);
  T.gas[k] = pressurised(V, k) ? BLOWDOWN * LOADS[k] : Math.max(T.gas[k] - kg, 0);
}

// ------------------------------------------------------------------------------------ the engines for a burn

/** What burns: both orbital engines, one, or the four aft-firing thrusters (« RCS SEL ») — the DEORB MNVR display's items 1 to 4. */
export type Engines = "both" | "left" | "right" | "rcs";
export interface Burn {
  /** the thrust [N], its way (the ship's frame, unit), its flow [kg/s] by tank */
  thrust: number;
  dir: V3;
  flow: Partial<Record<TankId, number>>;
  /** each engine lit: left, right; the jets */
  lit: { left: boolean; right: boolean; jets: number[] };
}
const OMS_N = OMS.thrust * LBF;
const OMS_KG = OMS.flow * LB;
export const OMS_ISP = OMS.thrust / OMS.flow;

/** The burn as selected, its engines armed: their thrust through the centre of mass — they are gimballed onto it. */
export function burnOf(T: Tanks, V: Valves, sel: Engines, arm: { left: boolean; right: boolean }, com: V3): Burn {
  const flow: Burn["flow"] = {};
  if (sel === "rcs") {
    const jets = SELECT_BURN.flatMap(([g, n]) =>
      GROUPS[g]!.map(jetIndex)
        .filter((i) => feedOf(T, V, RCS[i]!))
        .slice(0, n),
    );
    let F: V3 = [0, 0, 0];
    for (const i of jets) {
      F = add(F, RCS[i]!.F);
      const k = feedOf(T, V, RCS[i]!)!;
      flow[k] = (flow[k] ?? 0) + RCS[i]!.flow;
    }
    const l = Math.hypot(...F);
    return {
      thrust: l,
      dir: l > 0 ? (F.map((x) => x / l) as V3) : [0, 0, 1],
      flow,
      lit: { left: false, right: false, jets: l > 0 ? jets : [] },
    };
  }
  const on = (["left", "right"] as const).filter((s) => (sel === "both" || sel === s) && arm[s] && omsFeed(T, V, s));
  let at: V3 = [0, 0, 0];
  for (const s of on) {
    const k = omsFeed(T, V, s)!;
    flow[k] = (flow[k] ?? 0) + OMS_KG;
    at = add(at, toShip([OMS.gimbal[0], s === "left" ? -OMS.gimbal[1] : OMS.gimbal[1], OMS.gimbal[2]]), 1 / on.length);
  }
  const d = add(com, at, -1);
  const l = Math.hypot(...d);
  return {
    thrust: on.length * OMS_N,
    dir: on.length ? (d.map((x) => x / l) as V3) : [0, 0, 1],
    flow,
    lit: { left: on.includes("left"), right: on.includes("right"), jets: [] },
  };
}

/** The Δv the engines selected can still give [m/s]: what their tanks hold, at their exhaust's speed. */
export function dvLeft(T: Tanks, sel: Engines, mass: number): { dv: number; full: number; share: number } {
  const [ks, isp]: [TankId[], number] = sel === "rcs" ? [["rcsL", "rcsR"], 280] : [["omsL", "omsR"], OMS_ISP];
  const kg = ks.reduce((a, k) => a + T.kg[k], 0),
    cap = ks.reduce((a, k) => a + LOADS[k], 0);
  const v = isp * G0;
  return { dv: v * Math.log(mass / (mass - kg)), full: v * Math.log((mass - kg + cap) / (mass - kg)), share: kg / cap };
}

// ------------------------------------------------------------------------------------ the digital autopilot

/** The orbital autopilot as its 24 buttons set it (panels C3 and A6). */
export interface Dap {
  /** its two sets of rates, the « A » and « B » */
  set: "A" | "B";
  jets: "pri" | "alt" | "vern";
  z: "norm" | "low" | "high";
  /** a turn's axes (pitch, yaw, roll), a push's (x forward, y right, z down): kept while the stick is held, or one pulse a push */
  rot: ["disc" | "pulse", "disc" | "pulse", "disc" | "pulse"];
  trans: ["norm" | "pulse", "norm" | "pulse", "norm" | "pulse"];
  /** the attitude held turning with the orbit (LVLH), or on the stars */
  lvlh: boolean;
}
export const newDap = (): Dap => ({
  set: "A",
  jets: "pri",
  z: "norm",
  rot: ["disc", "disc", "disc"],
  trans: ["norm", "norm", "norm"],
  lvlh: false,
});
/** its rates [°/s], a turn's pulse [°/s], a push's [m/s]: the game's two settings (each flight had its own in its DAP CONFIG display) */
export const DAP_RATES = {
  A: { pri: 2, vern: 0.2, pulse: 0.1, dv: 0.03 },
  B: { pri: 0.5, vern: 0.05, pulse: 0.04, dv: 0.003 },
} as const;

/** The jets' table of a phase of the flight: in orbit as the autopilot is set, in the air the tail's alone. */
export function selectOf(d: Dap, entry: boolean): Select {
  if (entry) return SELECT_ENTRY;
  // (the verniers do not translate: the primaries do)
  const turn = d.jets === "vern" ? SELECT_V : d.jets === "alt" ? SELECT_ALT : d.z === "low" ? SELECT_LOWZ : SELECT_P;
  const push = d.z === "low" ? SELECT_LOWZ : d.z === "high" ? { ...SELECT_P, ...HIGHZ } : SELECT_P;
  return {
    ...push,
    ...(Object.fromEntries((["+R", "-R", "+P", "-P", "+W", "-W"] as Cmd[]).map((c) => [c, turn[c] ?? push[c]])) as Select),
  };
}

/** In the air, the jets left as the surfaces take over (RCS Workbook, table 3-1): the roll's until 10 lb/ft², the pitch's until 40, the
 *  yaw's until Mach 1. [pitch, yaw, roll] */
export function entryJets(q: number, mach: number): [boolean, boolean, boolean] {
  const psf = q / 47.880259;
  return [psf < 40, psf < 10 || mach > 1, psf < 10];
}
