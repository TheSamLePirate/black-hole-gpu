// Basic fighter manoeuvres — the combat AI's brain (docs/PLAN-GUERRE-AAA.md, W6: « adversaires sur AiJet (vrai modèle) ; BFM : break,
// ciseaux, yo-yo, extension, gestion de l'énergie ; niveaux ; ailiers en combat sur la même IA »). Given its own state and a bandit's in a
// local frame (east, north, up [m], [m/s]), it reads the fight's geometry as a pilot does — the range, the angle off its own nose to the
// bandit (ATA), the bandit's aspect (AA: 0° its dead six, 180° head-on), his angle off his nose to it (his ATA: is he pointing at me?),
// the closure, the speed against its corner speed — and picks a manoeuvre: a pursuit (pure, lead for the guns, lag to hold off an
// overshoot), a high yo-yo (closing too fast inside his turn: the lift above his plane, trading speed for height, then down onto him),
// a low yo-yo (too slow or outside his turn: nose low inside it, speed and angles gained), a break (him on its six, close: the lift on him,
// all the g it has), the rolling scissors (both slow, side by side: the reversals each time he crosses its 3–9 line), an extension
// (slow and not threatened: unloaded, the afterburner, speed back), a missile's defence (beamed, decoys) and a recovery (the ground near).
// It flies them as a pilot does: the lift vector — its direction — and the load asked, the speed (the corner's in the fight), the
// afterburner; and fires the gun in its envelope. Its level: how hard it pulls, how fast it decides, how well it aims, which
// manoeuvres it knows. Pure (its memory in `BfmState`): the caller turns its output into its flight model's commands
// (game/aijet.ts AiCmd: the bank, the load — `bfmToCmd`).

type V3 = [number, number, number];

const G = 9.80665;
const D = Math.PI / 180;

export type BfmMove =
  | "pursuit"
  | "lead"
  | "lag"
  | "highYoyo"
  | "lowYoyo"
  | "break"
  | "scissors"
  | "extend"
  | "guns"
  | "defendMissile"
  | "recover";

export type BfmLevel = "novice" | "normal" | "ace";

/** each level: its share of its load limit, its decision's period [s], its aim's error [rad], what it knows */
export const BFM_LEVELS: Record<
  BfmLevel,
  { gFrac: number; decide: number; aim: number; yoyo: boolean; scissors: boolean; extend: boolean }
> = {
  novice: { gFrac: 0.65, decide: 1.2, aim: 3 * D, yoyo: false, scissors: false, extend: false },
  normal: { gFrac: 0.85, decide: 0.6, aim: 1.2 * D, yoyo: true, scissors: false, extend: true },
  ace: { gFrac: 1, decide: 0.25, aim: 0.4 * D, yoyo: true, scissors: true, extend: true },
};

/** its memory: the manoeuvre flown, since when, the last decision, the scissors' side */
export interface BfmState {
  move: BfmMove;
  since: number;
  decidedAt: number;
  /** the rolling scissors: the side its lift goes (+1 right of the line to him, −1 left), the last reversal */
  side: 1 | -1;
  reversedAt: number;
  /** the manoeuvres flown (their counts) — the tests', the debrief's */
  seen: Partial<Record<BfmMove, number>>;
  /** its last decoy dropped [s of the fight] */
  decoyAt: number;
}

export const bfmState = (): BfmState => ({
  move: "pursuit",
  since: -Infinity,
  decidedAt: -Infinity,
  side: 1,
  reversedAt: -Infinity,
  decoyAt: -Infinity,
  seen: {},
});

export interface BfmSelf {
  p: V3;
  v: V3;
  /** its load limit [g] (its type's, its damage's), its corner speed [m/s] (the slowest at which it reaches it) */
  nMax: number;
  corner: number;
  /** its height over the ground [m] */
  agl: number;
}

export interface BfmBandit {
  p: V3;
  v: V3;
}

export interface BfmOut {
  move: BfmMove;
  /** the lift's direction wanted (unit, across the velocity: where the top of the craft points) and the load asked [g] */
  lift: V3;
  n: number;
  /** the speed asked [m/s] (the autothrottle's), the afterburner */
  spd: number;
  ab: boolean;
  /** the gun's trigger (the bandit within its envelope and its pipper on him) */
  gun: boolean;
  /** decoys to drop (a missile's defence) */
  decoy: boolean;
  /** the geometry read: range [m], its ATA, his aspect, his ATA [rad], the closure [m/s] */
  geo: { range: number; ata: number; aa: number; bata: number; vc: number };
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const ang = (a: V3, b: V3) => Math.acos(clamp(dot(unit(a), unit(b)), -1, 1));
const UP: V3 = [0, 0, 1];

/** The fight's geometry from `me` on `b`. */
export function bfmGeometry(me: { p: V3; v: V3 }, b: BfmBandit) {
  const R = sub(b.p, me.p);
  const range = len(R);
  const los = unit(R);
  const ata = ang(me.v, los);
  // (his aspect: the angle at him between his tail and the line to me — 0 me on his dead six, 180° nose to nose)
  const aa = ang(b.v, los);
  // (his ATA: the angle off his nose to me — small, he points at me)
  const bata = ang(b.v, mul(los, -1));
  const vc = -dot(sub(b.v, me.v), los);
  return { range, los, ata, aa, bata, vc };
}

/**
 * The lift and the load that turn the velocity `v` towards `want` (a direction) at up to `aMax` [m/s²] across it — gravity counted:
 * the lift holds the weight's part across the path too (a level turn's 1/cos φ).
 */
function liftToward(v: V3, want: V3, aMax: number, rate = 1.2): { lift: V3; n: number } {
  const u = unit(v);
  const sp = Math.max(len(v), 50);
  const w = unit(want);
  let t = sub(w, mul(u, dot(w, u)));
  // (straight behind — or ahead —: no side to turn by; up and over, the way a pilot pulls when he cannot tell)
  if (len(t) < 1e-3 && dot(w, u) < 0) t = sub(UP, mul(u, dot(UP, u)));
  const tl = len(t);
  // (the turn asked: the angle to it closed in some `rate` seconds, at most aMax)
  const aTurn = tl > 1e-6 ? Math.min(aMax, (sp * ang(u, w)) / rate) : 0;
  const turn = tl > 1e-6 ? mul(unit(t), aTurn) : ([0, 0, 0] as V3);
  // (the weight's part across the path, held up)
  const gPerp = sub(mul(UP, G), mul(u, dot(mul(UP, G), u)));
  const L = add(turn, gPerp);
  const ll = len(L);
  return { lift: ll > 1e-6 ? unit(L) : unit(gPerp), n: ll / G };
}

/**
 * A step of the brain at `t` [s]: the manoeuvre (decided every level's period, held at least two seconds unless the threat changes),
 * its lift, load, speed and trigger. `threat`: a missile coming at it (its place) — defended first.
 */
export function bfmStep(S: BfmState, me: BfmSelf, b: BfmBandit, level: BfmLevel, t: number, threat?: { p: V3 } | null): BfmOut {
  const Lv = BFM_LEVELS[level];
  const g = bfmGeometry(me, b);
  const sp = len(me.v);
  const u = unit(me.v);
  const gMax = me.nMax * Lv.gFrac;
  // (the energy: below its corner speed it no longer pulls all it has — the g bleeds the speed — but as the speed allows; an ace's
  // judgement: its share of the full load falls with the speed it lost; a novice pulls what it pulls)
  const energy = level === "novice" ? 1 : clamp((sp - 0.6 * me.corner) / (0.4 * me.corner), 0.25, 1);
  const aFull = (gMax - 1) * G;
  const aMax = aFull * energy;
  // (the missile it defended against gone — exploded, decoyed —: decided again at once, its defence let go)
  if (!threat && S.move === "defendMissile") {
    S.decidedAt = -Infinity;
    S.since = -Infinity;
  }
  // the decision: the most urgent first
  if (t - S.decidedAt >= Lv.decide) {
    S.decidedAt = t;
    let m: BfmMove;
    const behindMe = g.ata > 100 * D;
    const onMySix = g.bata < 35 * D && g.range < 3500 && behindMe;
    const slow = sp < 0.7 * me.corner;
    // (the hard deck: the height in eight seconds at this descent — the time to pull out of it)
    const vz = me.v[2];
    const deck = me.agl + Math.min(vz, 0) * 8;
    const high = me.agl > 2500;
    // (out of speed — nose high, near the stall: the energy first, whatever else)
    const spent = sp < 0.45 * me.corner;
    if (threat) m = "defendMissile";
    else if (me.agl < 700 || deck < 600 || (S.move === "recover" && (me.agl < 1500 || vz < -5))) m = "recover";
    else if (spent && !(onMySix && g.range < 900)) m = "extend";
    else if (onMySix) m = Lv.scissors && slow && g.range < 900 ? "scissors" : "break";
    else if (Lv.scissors && S.move === "scissors" && g.range < 1200 && g.ata > 40 * D) m = "scissors";
    else if (g.range < 1400 && g.ata < 25 * D) m = "guns";
    else if (Lv.extend && slow && !(g.bata < 60 * D && g.range < 5000)) m = "extend";
    else if (Lv.extend && S.move === "extend" && sp < 1.05 * me.corner && !(g.bata < 60 * D && g.range < 5000)) m = "extend";
    else if (Lv.yoyo && sp > me.corner && g.range < 3500 && g.vc > 90 && g.ata > 30 * D) m = "highYoyo";
    else if (Lv.yoyo && high && g.ata > 45 * D && (g.vc < -20 || sp < me.corner) && g.range < 6000) m = "lowYoyo";
    else if (g.range > 3500) m = "pursuit";
    else if (g.vc > 60) m = "lag";
    else m = "lead";
    // (held two seconds, unless the threat or the ground asks — a manoeuvre is flown, not flickered)
    const urgent = m === "defendMissile" || m === "recover" || m === "break";
    // (its first decision counted too, whatever it is)
    if (S.since === -Infinity || (m !== S.move && (urgent || t - S.since > 2))) {
      S.move = m;
      S.since = t;
      S.seen[m] = (S.seen[m] ?? 0) + 1;
    }
  }
  // (behind him: his speed and the closure the range asks — 600 m the gun's distance —, never under its corner speed while turning)
  const chase = Math.max(me.corner, len(b.v) + clamp((g.range - 600) * 0.05, -30, 90));
  // (the gun's lead: the rounds' time of flight — 1 040 m/s out of its muzzle plus its own speed along the line to him —, his place
  // then, and the rounds' fall over it made up — the pipper a little above him)
  const vr = 1040 + dot(me.v, g.los);
  const tof = clamp(g.range / Math.max(vr, 600), 0, 1.5);
  const lead = add(add(b.p, mul(b.v, tof)), [0, 0, 0.5 * G * tof * tof]);
  let want: V3;
  let n = 0;
  let lift: V3 = UP;
  let spd = me.corner;
  let ab = true;
  let decoy = false;
  const fly = (w: V3, a = aMax, rate = 1.2) => {
    const L = liftToward(me.v, w, a, rate);
    lift = L.lift;
    n = Math.min(L.n, gMax);
  };
  switch (S.move) {
    case "defendMissile": {
      // (the missile on its beam: perpendicular to its line, level or a little down, all the g; a decoy each second)
      const los = unit(sub(threat ? threat.p : b.p, me.p));
      const side = unit(cross(los, UP));
      want = unit(add(dot(side, u) > 0 ? side : mul(side, -1), [0, 0, me.agl > 2500 ? -0.1 : 0.05]));
      fly(want, aFull, 0.6);
      // (once a second of the fight's clock, whatever its steps: tested as « a second's boundary within the last 0.05 s », it dropped one
      // each step inside that window — two or three a second at the game's frame rate, the missiles drawn off far more than in the tests)
      decoy = t - S.decoyAt >= 1;
      if (decoy) S.decoyAt = t;
      break;
    }
    case "recover":
      // (the ground: wings level, nose up, all the g it has)
      want = unit(add([u[0], u[1], 0], [0, 0, 0.9]));
      fly(want, aFull, 0.5);
      break;
    case "break": {
      // (the lift on him — his plane —, all the g it has: his angles taken away, the speed spent)
      want = unit(sub(b.p, me.p));
      fly(want, aFull, 0.3);
      n = Math.max(n, gMax);
      break;
    }
    case "scissors": {
      // (rolling reversals: the lift towards him, then the other way as he crosses its 3–9 line — slow, nose high, each trying to
      // fall behind the other)
      const right = unit(cross(u, UP));
      const crossNow = Math.sign(dot(sub(b.p, me.p), right)) as 1 | -1;
      if (crossNow !== S.side && t - S.reversedAt > 1.5) {
        S.side = crossNow || 1;
        S.reversedAt = t;
      }
      want = unit(add(add(u, mul(right, S.side * 1.2)), [0, 0, 0.35]));
      fly(want, aMax * 0.8, 0.5);
      spd = 0.6 * me.corner;
      ab = sp < 0.5 * me.corner;
      break;
    }
    case "guns": {
      // (lead pursuit: the pipper on where he will be; fine tracking; his speed matched — a gun's distance held)
      fly(sub(lead, me.p), aFull, 0.5);
      spd = len(b.v) + clamp((g.range - 500) * 0.08, -40, 40);
      ab = spd > sp + 10;
      break;
    }
    case "lead":
      fly(sub(lead, me.p));
      spd = chase;
      break;
    case "lag": {
      // (behind him: aimed at a point 600 m behind his tail — closing without overshooting)
      fly(sub(sub(b.p, mul(unit(b.v), 600)), me.p), aMax * 0.85);
      spd = chase;
      break;
    }
    case "pursuit":
      fly(sub(b.p, me.p), aMax * 0.7, 2);
      spd = chase;
      break;
    case "highYoyo": {
      // (closing too fast inside his turn: the lift above his plane — up out of it, the speed traded for height —, then down on him)
      const toB = unit(sub(b.p, me.p));
      want = unit(add(toB, [0, 0, 0.6]));
      fly(want, aMax * 0.75, 1);
      spd = me.corner;
      ab = false;
      break;
    }
    case "lowYoyo": {
      // (too slow, or outside his turn: nose low inside it — speed gained, the angle cut — then up onto him)
      const toB = unit(sub(lead, me.p));
      want = unit(add(toB, [0, 0, -0.6]));
      fly(want, aMax, 0.9);
      break;
    }
    case "extend": {
      // (unloaded — half a g —, nose a little low, the afterburner: the speed back, then turn again)
      // (out of speed: the nose down to the horizon or under it — gravity's help —, as low as the height allows)
      const flat: V3 = unit([u[0], u[1], 0]);
      const down = sp < 0.45 * me.corner ? (me.agl > 1500 ? -0.35 : -0.05) : me.agl > 2500 ? -0.08 : 0.02;
      want = unit(add(len([u[0], u[1], 0]) > 0.1 ? flat : u, [0, 0, down]));
      fly(want, 0.5 * G, 2);
      n = Math.min(n, 0.6);
      spd = 1.15 * me.corner;
      break;
    }
  }
  // (its gun: within 1 000 m, the lead within its aim's error and a degree)
  const offLead = ang(me.v, sub(lead, me.p));
  const gun = S.move === "guns" && g.range < 1000 && g.range > 150 && offLead < 1 * D + Lv.aim;
  return { move: S.move, lift, n, spd, ab, gun, decoy, geo: { range: g.range, ata: g.ata, aa: g.aa, bata: g.bata, vc: g.vc } };
}

/**
 * The brain's output as a flight model's commands (game/aijet.ts AiCmd): the bank that puts the lift where it is wanted (right wing down
 * +, about the velocity, from its wings-level lift — the vertical's part across the path), the load, the speed, the afterburner.
 */
export function bfmToCmd(o: BfmOut, v: V3): { bank: number; gamma: number; n: number; spd: number; ab: boolean } {
  const u = unit(v);
  let r0 = cross(u, UP);
  if (len(r0) < 1e-6) r0 = [1, 0, 0];
  r0 = unit(r0);
  const l0 = cross(r0, u);
  const bank = Math.atan2(dot(o.lift, r0), dot(o.lift, l0));
  return { bank, gamma: Math.asin(clamp(u[2], -1, 1)), n: o.n, spd: o.spd, ab: o.ab };
}
