// The H145's automatic flight control system (docs/PLAN-NAVETTE-HELICOPTERES.md, H2–H3): what stands between the pilot's sticks and the
// blades. Four ways of flying, from the bare helicopter to the one that hovers by itself:
//   « off »  the sticks are the blades' pitch: a helicopter without its stabilisation, to be flown all the time;
//   « sas »  its turns damped: the stick asks a rate, let go the attitude drifts but does not run away;
//   « att »  its attitude held: the stick asks a bank and a pitch, let go it comes back to its trim — the real one's basic way;
//   « gtc »  the stick asks a speed over the ground, let go it is kept — none: the place itself held —, the lever a climb, let go the height
//            held: after Helionix's « ground trajectory command », the way everyone can fly it, on a keyboard too.
// Pure: its own state, stepped with the flight (240 Hz).
//
// Angles: `bank` its right side down, `pitch` its nose up, `heading` clockwise from the north [rad]; rates p (+ right side down), q (+ nose
// DOWN: about the axis to the left), r (+ nose to the LEFT: about the axis up).

export type AfcsMode = "off" | "sas" | "att" | "gtc";
export const AFCS_MODES: readonly AfcsMode[] = ["off", "sas", "att", "gtc"];

/** the pilot's sticks, −1 … 1: right, nose up, turn right; the lever 0 … 1, or its asked climb −1 … 1 (« gtc ») */
export interface Sticks {
  roll: number;
  pitch: number;
  yaw: number;
  lever: number;
  climb: number;
}
/** what its sensors tell */
export interface Sensed {
  bank: number;
  pitch: number;
  heading: number;
  p: number;
  q: number;
  r: number;
  /** over the ground, on its heading: ahead, to the right; its climb [m/s] */
  ahead: number;
  right: number;
  climb: number;
  /** its speed through the air: ahead, to the right [m/s] */
  air: number;
  slip: number;
  /** its place: along, across the reference's axes — east, north — [m], its height over the ground's reference [m] */
  east: number;
  north: number;
  height: number;
  /** its skids over the ground, by its radio altimeter [m] (infinite: not known) */
  radar: number;
  /** the main rotor's torque on the hull over the tail's lever [N]; the density's share */
  antiTorque: number;
  /** the engines' torque, the share of the limit it is given (1: at it) */
  torque: number;
  /** the rotor's speed [share] */
  nr: number;
  onGround: boolean;
}
export interface Blades {
  collective: number;
  fore: number;
  left: number;
  pedal: number;
}
export interface AfcsState {
  mode: AfcsMode;
  /** the integrators: the stick's trims, the pedals', the lever's */
  fore: number;
  left: number;
  pedal: number;
  lever: number;
  /** the attitude held with the stick let go [rad] */
  trimPitch: number;
  heading: number | null;
  /** « gtc », fast: the heading its banks keep */
  course: number | null;
  /** « gtc »: the speed kept on its heading [m/s], the place and the height held */
  ahead: number;
  right: number;
  place: [number, number] | null;
  height: number | null;
  /** « gtc »: the stick, still held, has brought it to a stop */
  stopped: boolean;
  /** the speed loops' integrators [rad] */
  iPitch: number;
  iBank: number;
}
export const freshAfcs = (mode: AfcsMode = "gtc"): AfcsState => ({
  ...{ mode, fore: 0, left: 0, pedal: 0.3, lever: 0, trimPitch: 0.06, heading: null, course: null },
  ...{ ahead: 0, right: 0, place: null, height: null, stopped: false, iPitch: 0.075, iBank: -0.06 },
});

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
/** a stick let go */
const STILL = 0.03;
const G = 9.81;
/** what the sticks ask at full travel: bank, pitch [rad]; the rates « sas » gives [rad/s]; the turn on the spot [rad/s] */
export const ASKED = { bank: 0.6, pitch: 0.35, rollRate: 0.9, pitchRate: 0.55, turn: 0.7, climb: 7, sink: 5 };
/** « gtc »: the speeds it keeps [m/s] — ahead, back, aside —, the speed past which it banks to turn, the way it gathers speed [m/s²] */
export const TRACK = { fast: 69, back: -9, side: 9, banks: 18, gather: 3.2 };

/** A step of `dt`: the blades' controls for the sticks and what is sensed. */
export function stepAfcs(A: AfcsState, i: Sensed, u: Sticks, dt: number): Blades {
  if (A.mode === "off") {
    Object.assign(A, { fore: 0, left: 0, lever: u.lever, heading: null, place: null, height: null });
    return { collective: u.lever, fore: -u.pitch, left: -u.roll, pedal: clamp(-u.yaw, -1, 1) };
  }
  const fast = clamp((i.air - 12) / 14, 0, 1);

  // ---- what attitude, what turn is asked
  let bank = 0,
    pitch = 0;
  let rollRate: number, pitchRate: number, turn: number;
  let lever = u.lever;
  if (A.mode === "sas") {
    rollRate = u.roll * ASKED.rollRate;
    pitchRate = -u.pitch * ASKED.pitchRate;
  } else {
    if (A.mode === "att") {
      bank = u.roll * ASKED.bank - 0.06 * (1 - fast);
      pitch = A.trimPitch + u.pitch * ASKED.pitch;
    } else {
      // ---- the ground's track
      const banks = i.ahead > TRACK.banks;
      if (i.onGround) Object.assign(A, { ahead: 0, right: 0, place: null });
      else {
        // (slowed down to a stop, it stays stopped while the stick is held: let go, then pulled again, it goes back)
        if (Math.abs(u.pitch) <= STILL) A.stopped = false;
        else if (!A.stopped) {
          const next = clamp(A.ahead - u.pitch * TRACK.gather * dt, TRACK.back, TRACK.fast);
          A.stopped = A.ahead * next <= 0 && Math.abs(A.ahead) > 0;
          A.ahead = A.stopped ? 0 : next;
        }
        // (never asked far from what it does: the stick let go keeps the speed it has, not the one it was running after)
        A.ahead = clamp(A.ahead, i.ahead - 6, i.ahead + 6);
        // (aside: as fast as the stick leans, let go it stops)
        A.right = banks ? 0 : u.roll * TRACK.side;
      }
      const free = Math.abs(u.pitch) <= STILL && Math.abs(u.roll) <= STILL;
      // (let go nearly still: it stops, and holds the place)
      if (free && !banks && Math.hypot(A.ahead, A.right) < 1.6) A.ahead = A.right = 0;
      const still = free && A.ahead === 0 && A.right === 0;
      let ea = A.ahead - i.ahead,
        er = A.right - i.right;
      if (still && !i.onGround) {
        if (!A.place && Math.hypot(i.ahead, i.right) < 0.8) A.place = [i.east, i.north];
        if (A.place) {
          const s = Math.sin(i.heading),
            c = Math.cos(i.heading);
          const de = clamp(A.place[0] - i.east, -8, 8),
            dn = clamp(A.place[1] - i.north, -8, 8);
          ea += 0.32 * (de * s + dn * c);
          er += 0.32 * (de * c - dn * s);
        }
      } else A.place = null;
      // (slow, tight: a hover; fast, soft)
      const tight = 1 - fast;
      const aa = clamp((0.55 + 0.4 * tight) * ea, -3.2, 3.2),
        ar = clamp((0.6 + 0.4 * tight) * er, -3, 3);
      if (!i.onGround) {
        A.iPitch = clamp(A.iPitch - 0.02 * clamp(ea, -4, 4) * dt, -0.3, 0.3);
        if (!banks) A.iBank = clamp(A.iBank + 0.02 * clamp(er, -4, 4) * dt, -0.3, 0.3);
      }
      pitch = A.iPitch - Math.atan(aa / G);
      // (fast: the stick banks it to turn; let go it banks to keep its heading)
      if (banks) {
        const turned = Math.abs(u.roll) > STILL || Math.abs(u.yaw) > STILL;
        if (turned) A.course = null;
        else if (A.course === null && Math.abs(i.bank) < 0.12) A.course = i.heading;
        bank = u.roll * ASKED.bank + (A.course !== null ? clamp(1.1 * wrap(A.course - i.heading), -0.3, 0.3) : 0);
      } else {
        A.course = null;
        bank = A.iBank + Math.atan(ar / G);
      }
      // ---- the height: the lever's climb, let go it is held
      if (Math.abs(u.climb) > STILL || i.onGround) A.height = null;
      else if (A.height === null && Math.abs(i.climb) < 0.6) A.height = i.height;
      // (down near the ground: slower as it comes, half a metre a second at the touch)
      const sink = -Math.min(ASKED.sink, 0.5 + 0.4 * Math.max(i.radar, 0));
      const vs =
        A.height !== null ? clamp(0.8 * (A.height - i.height), -3, 3) : Math.max(u.climb * (u.climb > 0 ? ASKED.climb : ASKED.sink), sink);
      const ev = vs - i.climb;
      // (on its skids with nothing asked: the lever down; asked up: it comes up as the lever does)
      if (i.onGround && u.climb <= STILL) A.lever = Math.max(A.lever - 0.35 * dt, 0);
      else A.lever = clamp(A.lever + 0.11 * clamp(ev, -4, 4) * dt, 0, 1);
      lever = i.onGround && u.climb <= STILL ? A.lever : A.lever + 0.075 * clamp(ev, -4, 4);
    }
    rollRate = clamp(2.6 * (bank - i.bank), -1.1, 1.1);
    // (+ nose down)
    pitchRate = clamp(-2.2 * (pitch - i.pitch), -0.7, 0.7);
  }
  // ---- the turn: on the spot the pedals' own, let go the heading held; in flight the bank's, no slip
  const pedals = Math.abs(u.yaw) > STILL;
  // (and its nose brought into its own wind)
  const flown = (G * Math.tan(clamp(i.bank, -1.2, 1.2)) + 0.9 * i.slip) / Math.max(i.air, 12);
  if (pedals || i.onGround || fast > 0.5) A.heading = null;
  else if (A.heading === null && Math.abs(i.r) < 0.12) A.heading = i.heading;
  const held = A.heading !== null ? clamp(1.1 * wrap(A.heading - i.heading), -0.5, 0.5) : 0;
  // (clockwise: r is the other way)
  turn = -(u.yaw * ASKED.turn * (1 - 0.6 * fast) + held + (A.heading === null ? flown * fast : 0));

  // ---- the rates, through the blades
  const eq = pitchRate - i.q,
    ep = rollRate - i.p,
    er = turn - i.r;
  if (i.onGround && lever < 0.35) {
    // (light on its skids or heavy: nothing gathered against the ground)
    A.fore *= Math.exp(-dt);
    A.left *= Math.exp(-dt);
    A.pedal += (0 - A.pedal) * Math.min(1, dt);
  } else {
    A.fore = clamp(A.fore + 0.9 * eq * dt, -0.8, 0.9);
    A.left = clamp(A.left - 0.7 * ep * dt, -0.8, 0.8);
    A.pedal = clamp(A.pedal + 1.3 * er * dt, -1, 1);
  }
  const over = Math.max(0, i.torque - 1);
  if (A.mode === "gtc" && over > 0) A.lever = Math.max(A.lever - 1.2 * over * dt, 0);
  // (the lever raised faster than the engines answer: held back as the rotor slows)
  const droop = A.mode === "gtc" ? 3 * Math.max(0, 0.985 - i.nr) : 0;
  return {
    // (the first limit reached, the lever gives no more: its torque governed)
    collective: clamp(lever - 1.5 * over - droop, 0, 1),
    fore: clamp(A.fore + 0.55 * eq, -1, 1),
    left: clamp(A.left - 0.36 * ep, -1, 1),
    pedal: clamp(A.pedal + i.antiTorque + 0.9 * er, -1, 1),
  };
}
