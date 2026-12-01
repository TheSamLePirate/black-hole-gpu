// The damage an aircraft takes, by zones (docs/PLAN-GUERRE-AAA.md, W4 — Sam, 1 Dec 2026: « dégâts des avions (mitraillette), perte
// de certaines surfaces de vol, feu moteur… »). One owner per aircraft (CLAUDE.md: a common responsibility before several readers):
// the flown craft's (`CameraController.craftDamage`) or a fleet member's (`Wingman.dmg`), passed on with it at a take-over; read by
// the flight models (the flown craft's — flightair.ts, controller/piloting.ts —, the AI's — game/aijet.ts —), the A320's systems (its
// failures: src/a320/failures.ts), the alerts (ui/hud/alerts.ts), the smoke and the fire (controller/computer.ts, controller/combat.ts)
// and the room (controller/wingmen.ts visPack).
//
// The zones: each engine, each half wing (its lift, the ailerons'), the tail's stabilators or elevators, the fin and rudder, the
// fuselage (its tanks, its hydraulics), the gear. A hit lands in the zone its point falls in (the craft's own frame: x its left, y its
// top, z its nose [m], its origin the model's) — a gun's round where it struck, a missile's blast spread about its side. What it does
// to the flight (`effectsOf`): the thrust each engine still gives; the lift each half wing still makes (the roll the halves'
// difference gives — aero's moment, damageAero); the control surfaces' authority on each axis; the drag; the load the structure still
// bears; the fuel leaking; the gear jammed. An engine on fire burns on, eating it, until put out (the extinguisher, or the engine burnt
// out); a tank holed leaks. Pure: the dice are given (`rand`).

/** The zones. An F-35 has one engine (`eng1`); an A320 two (`eng1` the left, `eng2` the right). */
export type DamageZone = "eng1" | "eng2" | "wingL" | "wingR" | "tail" | "fin" | "body" | "gear";

export const ZONES: DamageZone[] = ["eng1", "eng2", "wingL", "wingR", "tail", "fin", "body", "gear"];

/** The types the zones are laid out for. */
export type DamageType = "f35" | "a320";

export interface EngineDamage {
  /** on fire since [s of the state's clock]; null: not burning */
  fire: number | null;
  /** shut down — failed, burnt out —: no thrust */
  out: boolean;
}

export interface DamageState {
  type: DamageType;
  /** each zone's integrity lost, 0 untouched … 1 destroyed */
  hp: Record<DamageZone, number>;
  eng: [EngineDamage, EngineDamage];
  /** the extinguisher's bottles left (the F-35's one; the A320's two an engine — its own systems' agents) */
  bottles: number;
  /** the state's clock [s] (its own: stepped with the craft) */
  t: number;
  /** the A320's failures this damage set on its systems (controller/damage.ts): a fire's dropped by them — its crew's agents — is out */
  sys?: string[];
  /** the hits taken (each its zone, its share, its clock) — the debrief's, the replay's */
  log: { zone: DamageZone; amount: number; t: number; by: string }[];
}

export function freshDamage(type: DamageType): DamageState {
  return {
    type,
    hp: { eng1: 0, eng2: 0, wingL: 0, wingR: 0, tail: 0, fin: 0, body: 0, gear: 0 },
    eng: [
      { fire: null, out: false },
      { fire: null, out: false },
    ],
    bottles: type === "f35" ? 1 : 2,
    t: 0,
    log: [],
  };
}

/** Whether any damage was taken (a state at rest costs nothing to its readers). */
export function damaged(d: DamageState | null | undefined): d is DamageState {
  return !!d && (ZONES.some((z) => d.hp[z] > 0) || d.eng.some((e) => e.out || e.fire !== null));
}

// ---- where a point falls

/** The zone a point of the craft's own frame falls in [m] (x its left, y its top, z its nose — the model's origin). */
export function zoneAt(type: DamageType, p: readonly number[]): DamageZone {
  const x = p[0]!,
    y = p[1]!,
    z = p[2]!;
  const ax = Math.abs(x);
  if (type === "f35") {
    // (15.4 m long, 10.7 m span: its F135 along the aft fuselage, its wings from 1.5 m out, the stabilators and the canted fins
    // aft — vessels.ts f35, its wingtip at 5.4 m, its nozzle at z −6.2)
    if (z < -4.6 && y > 1.9) return "fin";
    if (z < -5.2 && ax > 1.1) return "tail";
    if (ax > 1.6 && z > -5.2 && z < 1.5) return x > 0 ? "wingL" : "wingR";
    if (ax <= 1.6 && z < -1.5) return "eng1";
    if (y < 0.4 && ax < 2 && z > -3 && z < 3.5) return "gear";
    return "body";
  }
  // the A320 (37.6 m long, 35.8 m span: its CFM56s under the wings at x ±5.6, z −1.5 — their nacelles 4 m long, ahead —, the wings
  // to 17 m out, the tail plane and the fin aft of z −13)
  if (z < -12.5 && y > 3.2) return "fin";
  if (z < -13) return "tail";
  if (Math.abs(ax - 5.63) < 1.4 && y < 1.8 && z > -3 && z < 3) return x > 0 ? "eng1" : "eng2";
  if (ax > 2.1 && z > -6 && z < 4) return x > 0 ? "wingL" : "wingR";
  if (y < -0.5 && ax < 3 && z > -5 && z < 2) return "gear";
  return "body";
}

/** How hard a zone feels a hit's share of the craft's whole (`amount` the combat's damage over 100): the small, vital zones more. */
const SENSE: Record<DamageZone, number> = { eng1: 2.5, eng2: 2.5, wingL: 1.6, wingR: 1.6, tail: 2.2, fin: 2.2, body: 1, gear: 1.5 };

/** A hit (`amount`: the combat's damage share, 0…1 — a gun's round 0.09): what it does to its zone, an engine perhaps set on fire or
 *  shut down; what happened, said (an alert's words, English: the caller's t()). An F-35's `eng2` is its one engine. */
export function hitZone(d: DamageState, zone: DamageZone, amount: number, rand: () => number = Math.random, by = "gun"): string[] {
  const z: DamageZone = d.type === "f35" && zone === "eng2" ? "eng1" : zone;
  const was = d.hp[z];
  d.hp[z] = Math.min(1, was + amount * SENSE[z]);
  d.log.push({ zone: z, amount, t: d.t, by });
  if (d.log.length > 200) d.log.shift();
  const said: string[] = [];
  if (z === "eng1" || z === "eng2") {
    const e = d.eng[z === "eng1" ? 0 : 1];
    // (a hit on a running engine: a fire likelier the worse it is — a fuel line, the accessory gearbox)
    if (!e.out && e.fire === null && rand() < 0.15 + 0.6 * d.hp[z]) {
      e.fire = d.t;
      said.push(`${engName(d, z)} FIRE`);
    }
    if (!e.out && d.hp[z] >= 0.75) {
      e.out = true;
      said.push(`${engName(d, z)} FAILED`);
    }
  } else if ((z === "wingL" || z === "wingR") && was < 0.5 && d.hp[z] >= 0.5) said.push(`${z === "wingL" ? "LEFT" : "RIGHT"} WING DAMAGED`);
  else if (z === "tail" && was < 0.4 && d.hp[z] >= 0.4) said.push("PITCH CONTROL DEGRADED");
  else if (z === "fin" && was < 0.4 && d.hp[z] >= 0.4) said.push("YAW CONTROL DEGRADED");
  else if (z === "body" && was < 0.3 && d.hp[z] >= 0.3) said.push("FUEL LEAK");
  else if (z === "gear" && was < 0.5 && d.hp[z] >= 0.5) said.push("GEAR DAMAGED");
  return said;
}

/** A missile's blast beside the craft (`from`: its burst's direction in the craft's frame): its share spread over the zones on that
 *  side — the nearest most. */
export function blastHit(
  d: DamageState,
  from: readonly number[],
  amount: number,
  rand: () => number = Math.random,
  by = "missile",
): string[] {
  const n = Math.hypot(from[0]!, from[1]!, from[2]!) || 1;
  const u = [from[0]! / n, from[1]! / n, from[2]! / n];
  const span = d.type === "f35" ? 5.4 : 17;
  const len = d.type === "f35" ? 7.7 : 18.8;
  // (three fragments' points over the craft's skin on the burst's side, scattered)
  const said: string[] = [];
  for (let k = 0; k < 3; k++) {
    const p = [
      u[0]! * span * (0.3 + 0.7 * rand()) + (rand() - 0.5) * 2,
      u[1]! * 2 + (rand() - 0.5) * 1.5,
      u[2]! * len * (0.4 + 0.6 * rand()) + (rand() - 0.5) * len * 0.6 - (d.type === "f35" ? 1.6 : 0),
    ];
    said.push(...hitZone(d, zoneAt(d.type, p), amount / 3, rand, by));
  }
  return said;
}

function engName(d: DamageState, z: DamageZone) {
  return d.type === "f35" ? "ENGINE" : z === "eng1" ? "ENG 1" : "ENG 2";
}

// ---- in time

/** The extinguisher on the engine(s) burning: a bottle each, the fire out (nine in ten); the engine shut down with it. Whether one was
 *  discharged. */
export function extinguish(d: DamageState, rand: () => number = Math.random, which?: 0 | 1): boolean {
  let used = false;
  d.eng.forEach((e, i) => {
    if (e.fire === null || (which !== undefined && which !== i) || d.bottles <= 0) return;
    d.bottles--;
    used = true;
    e.out = true;
    if (rand() < 0.9) e.fire = null;
  });
  return used;
}

/** `dt` [s] on: the fires burning their engines (5 % a second — out at 75 %, a fire left burnt out after a minute and a half), what
 *  they did said. */
export function stepDamage(d: DamageState, dt: number): string[] {
  d.t += dt;
  const said: string[] = [];
  d.eng.forEach((e, i) => {
    if (e.fire === null) return;
    const z: DamageZone = i === 0 ? "eng1" : "eng2";
    d.hp[z] = Math.min(1, d.hp[z] + 0.05 * dt);
    if (!e.out && d.hp[z] >= 0.75) {
      e.out = true;
      said.push(`${engName(d, z)} FAILED`);
    }
    // (burnt out: nothing left to burn in it)
    if (d.t - e.fire > 90) e.fire = null;
  });
  return said;
}

// ---- what it does

export interface DamageEffects {
  /** the thrust each engine still gives (0…1); `thrust` the craft's whole (their mean) */
  engine: [number, number];
  thrust: number;
  /** the lift each half wing has lost (0…1: of that half's) */
  liftLossL: number;
  liftLossR: number;
  /** the control surfaces' authority left on each axis (pitch, yaw, roll — the ship frame's x, y, z), 0…1 */
  auth: [number, number, number];
  /** the fin's stability left (its side force), 0…1 */
  finKept: number;
  /** the drag added, as a share of the wing's area [–] (its CD's rise) */
  dragCd: number;
  /** the load the structure still bears, a share of the limit's */
  gScale: number;
  /** the fuel leaking [kg/s] */
  leak: number;
  /** the gear jammed where it is */
  gearJammed: boolean;
  /** a fire (the engine burning): its smoke, its flames — each engine's */
  fire: [boolean, boolean];
  /** the smoke from the damage, 0…1 (none, a trail, a thick plume) */
  smoke: number;
}

export const NO_EFFECTS: DamageEffects = {
  engine: [1, 1],
  thrust: 1,
  liftLossL: 0,
  liftLossR: 0,
  auth: [1, 1, 1],
  finKept: 1,
  dragCd: 0,
  gScale: 1,
  leak: 0,
  gearJammed: false,
  fire: [false, false],
  smoke: 0,
};

/** What the damage does to the flight. */
export function effectsOf(d: DamageState | null | undefined): DamageEffects {
  if (!damaged(d)) return NO_EFFECTS;
  const H = d.hp;
  const engOne = (i: 0 | 1) => {
    const e = d.eng[i];
    if (e.out) return 0;
    const h = H[i === 0 ? "eng1" : "eng2"];
    // (a damaged engine gives less — its blades, its compressor's surge margin —; burning, less still)
    return Math.max(0, (1 - 0.6 * h) * (e.fire !== null ? 0.75 : 1));
  };
  const engine: [number, number] = d.type === "f35" ? [engOne(0), 0] : [engOne(0), engOne(1)];
  const thrust = d.type === "f35" ? engine[0] : (engine[0] + engine[1]) / 2;
  // (the hydraulics through the fuselage: holed, the surfaces move slower, weaker)
  const hyd = 1 - 0.45 * Math.max(0, (H.body - 0.4) / 0.6);
  const wingWorst = Math.max(H.wingL, H.wingR);
  // (the roll: the ailerons — an F-35's flaperons — on the wings, the stabilators' differential besides)
  const roll = (1 - 0.55 * wingWorst - (d.type === "f35" ? 0.25 : 0.1) * H.tail) * hyd;
  const pitch = (1 - 0.75 * H.tail) * hyd;
  const yaw = (1 - 0.85 * H.fin) * hyd;
  const fire: [boolean, boolean] = [d.eng[0].fire !== null, d.eng[1].fire !== null];
  const worst = Math.max(...ZONES.map((z) => H[z]));
  return {
    engine,
    thrust,
    // (a half wing destroyed has lost most of its lift — what stays, its root's)
    liftLossL: 0.7 * H.wingL,
    liftLossR: 0.7 * H.wingR,
    auth: [Math.max(0.05, pitch), Math.max(0.05, yaw), Math.max(0.05, roll)],
    finKept: 1 - 0.7 * H.fin,
    dragCd: 0.025 * (H.wingL + H.wingR) + 0.012 * (H.tail + H.fin) + 0.008 * H.body + (H.gear > 0.5 ? 0.006 : 0),
    gScale: 1 - 0.45 * wingWorst - 0.15 * H.body,
    // (the tanks: the fuselage's, the wings' — an A320's wings hold its fuel)
    leak: (d.type === "f35" ? 1.6 : 2.5) * Math.max(0, H.body - 0.25) + (d.type === "a320" ? 4 : 1.2) * Math.max(0, wingWorst - 0.3),
    gearJammed: H.gear >= 0.5,
    fire,
    smoke: Math.min(1, fire[0] || fire[1] ? 1 : worst > 0.25 ? 0.25 + 0.6 * worst : 0),
  };
}

// ---- the air's forces

/**
 * The damage's share of the air's forces (an `aeroForces` result, the craft's frame — x its left, y its top, z its nose —, `u` the
 * motion's direction there): each half wing's lift lost (the half's lift taken off at its arm — the roll the difference gives, a
 * quarter span out), the drag added, the fin's stability lost (its share of the yawing moment). Mutates and returns `out`.
 */
export function damageAero<T extends { F: number[]; M: number[]; L: number; D: number; q: number }>(
  out: T,
  u: readonly number[],
  fx: DamageEffects,
  wing: { S: number; span: number },
): T {
  if (fx === NO_EFFECTS || out.q <= 0) return out;
  // (the lift's direction: across the motion, in the plane of symmetry — aero.ts's own)
  const up = [-u[1]! * u[0]!, 1 - u[1]! * u[1]!, -u[1]! * u[2]!];
  const ul = Math.hypot(up[0]!, up[1]!, up[2]!) || 1;
  const half = out.L / 2;
  const lostL = half * fx.liftLossL,
    lostR = half * fx.liftLossR;
  const y0 = wing.span / 4;
  for (let i = 0; i < 3; i++) out.F[i] = out.F[i]! - ((lostL + lostR) * up[i]!) / ul;
  // (the left half at +y0 on x, the right at −y0: their lift's moment about the nose, z — the left's lost, a roll to the left)
  out.M[2] = out.M[2]! - y0 * lostL + y0 * lostR;
  // (the fin's: its part of the moment about the top, y — the weathercock's — lost with it)
  out.M[1] = out.M[1]! * (0.3 + 0.7 * fx.finKept);
  const dD = out.q * wing.S * fx.dragCd;
  for (let i = 0; i < 3; i++) out.F[i] = out.F[i]! - dD * u[i]!;
  out.L -= lostL + lostR;
  out.D += dD;
  return out;
}

// ---- what it looks like

/** Where the damage smokes and burns (the craft's own frame — x its left, y its top, z its nose [m]): each burning engine's nozzle (a
 *  thick black plume, its flames), each half wing holed (a thinner grey trail), a holed fuselage's tank (a faint one). `fire`: flames
 *  there too. */
export function smokePoints(
  d: DamageState | null | undefined,
): { key: string; q: [number, number, number]; str: number; fire: boolean; kind: 4 | 10 }[] {
  if (!damaged(d)) return [];
  // (kind: the trail's — 10 a burning or wrecked engine's black smoke, 4 a holed wing's white fuel vapour: contrails.ts)
  const out: { key: string; q: [number, number, number]; str: number; fire: boolean; kind: 4 | 10 }[] = [];
  const f35 = d.type === "f35";
  const engines: [number, number, number][] = f35
    ? [[0, 1.05, -6.6]]
    : [
        [5.63, 0.43, -2.2],
        [-5.63, 0.43, -2.2],
      ];
  engines.forEach((q, i) => {
    const e = d.eng[i]!;
    const h = d.hp[i === 0 ? "eng1" : "eng2"];
    if (e.fire !== null) out.push({ key: `e${i}`, q, str: 1, fire: true, kind: 10 });
    else if (e.out || h > 0.3) out.push({ key: `e${i}`, q, str: e.out ? 0.45 : 0.3 + 0.4 * h, fire: false, kind: 10 });
  });
  for (const [z, sx] of [
    ["wingL", 1],
    ["wingR", -1],
  ] as const) {
    const h = d.hp[z];
    if (h > 0.25) out.push({ key: z, q: f35 ? [3.2 * sx, 1.2, -2.6] : [10 * sx, 2.3, -3], str: 0.2 + 0.5 * h, fire: false, kind: 4 });
  }
  if (d.hp.body > 0.4) out.push({ key: "body", q: f35 ? [0, 1.4, -1.5] : [0, 1, -2], str: 0.15 + 0.3 * d.hp.body, fire: false, kind: 4 });
  return out;
}

// ---- for the room

/** A damage as the room sends it (W4 → W10): each zone's share (2 decimals, ZONES' order), then each engine's state (0 sound, 1 out,
 *  2 burning, 3 out and burning); null when untouched. */
export function damagePack(d: DamageState | null | undefined): number[] | null {
  if (!damaged(d)) return null;
  return ZONES.map((z) => Math.round(d.hp[z] * 100) / 100).concat(d.eng.map((e) => (e.out ? 1 : 0) + (e.fire !== null ? 2 : 0)));
}

/** A damage the room sent, read back (untrusted: bounded) — what shows of it (its smoke, its fire) — for a craft of `type`. */
export function damageRead(type: DamageType, s: unknown): DamageState | null {
  if (!Array.isArray(s) || s.length !== ZONES.length + 2 || !s.every((x) => Number.isFinite(x))) return null;
  const d = freshDamage(type);
  ZONES.forEach((z, i) => {
    d.hp[z] = Math.min(Math.max(s[i] as number, 0), 1);
  });
  d.eng.forEach((e, i) => {
    const b = Math.round(s[ZONES.length + i] as number);
    e.out = (b & 1) === 1;
    e.fire = (b & 2) === 2 ? 0 : null;
  });
  return d;
}
