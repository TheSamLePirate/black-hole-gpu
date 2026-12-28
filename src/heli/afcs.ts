// The H145's automatic flight control system (docs/PLAN-NAVETTE-HELICOPTERES.md, H2–H3): what stands between the pilot's sticks and the
// blades. Four ways of flying, from the bare helicopter to the one that hovers by itself:
//   « off »  the sticks are the blades' pitch: a helicopter without its stabilisation, to be flown all the time;
//   « sas »  its turns damped: the stick asks a rate, let go the attitude drifts but does not run away;
//   « att »  its attitude held: the stick asks a bank and a pitch, let go it comes back to its trim — the real one's basic way;
//   « gtc »  the stick asks a speed over the ground, let go it is kept — none: the place itself held —, the lever a climb, let go the height
//            held: after Helionix's « ground trajectory command », the way everyone can fly it, on a keyboard too.
// Over them its upper modes, each on its own axis (H3 — the real panel's HDG, IAS, ALT, V/S, CR.HT): a heading, an airspeed, a height over the
// sea, a climb, a height over the ground held in « att » and « gtc », the hand on that axis letting it go; and a guide (heli/nav.ts) that flies
// all four: a velocity over the ground, a heading, a climb.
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
  /** an engine at least gives its power (not said: one does) */
  power?: boolean;
}
export interface Blades {
  collective: number;
  fore: number;
  left: number;
  pedal: number;
}
/** The upper modes engaged (null: not): on the roll and the yaw a heading [rad], on the pitch an airspeed [m/s], on the lever one of a height
 *  over the flight's reference [m], a climb [m/s], a height over the ground [m] */
export interface Upper {
  hdg: number | null;
  ias: number | null;
  alt: number | null;
  vs: number | null;
  crht: number | null;
}
export const noUpper = (): Upper => ({ hdg: null, ias: null, alt: null, vs: null, crht: null });
/** what a guide asks: a velocity over the ground, east and north [m/s], a heading [rad], a climb [m/s] */
export interface Guide {
  east: number;
  north: number;
  heading: number;
  climb: number;
}
/** What its protections ask of a flight in the pilot's hands (heli/nav.ts `keepClear`): no less climb than this, no more speed over the
 *  ground [m/s] */
export interface Shield {
  climb: number;
  speed: number;
}
export interface AfcsState {
  mode: AfcsMode;
  up: Upper;
  guide: Guide | null;
  /** its protections (null: none asks anything now) */
  shield: Shield | null;
  /** it comes down by itself when no engine gives anything (« gtc », « att »): its autorotation; how far that is */
  saves: boolean;
  /** where it turns to for that, its stick let go: the heading of the clearest strip (heli/nav.ts clearStrip) [rad]; null: straight on */
  strip: number | null;
  fall: "glide" | "flare" | "down" | null;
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
  /** the speed asked a step ago [m/s] (null: none), how fast it is gathered [m/s²]: flown ahead of the error, never learnt from */
  was: number | null;
  gather: number;
  iBank: number;
}
export const freshAfcs = (mode: AfcsMode = "gtc"): AfcsState => ({
  ...{ up: noUpper(), guide: null, shield: null, saves: false, strip: null, fall: null },
  ...{ mode, fore: 0, left: 0, pedal: 0.3, lever: 0, trimPitch: 0.06, heading: null, course: null },
  ...{ ahead: 0, right: 0, place: null, height: null, stopped: false, iPitch: 0, iBank: -0.06, was: null, gather: 0 },
});

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
/** the attitude it flies level at, by its airspeed [rad, nose up] (trim.ts at 2 700 kg, within a degree): what `iPitch` is learnt from */
export const levelPitch = (air: number) => 0.083 - 4.15e-5 * Math.max(air, 0) ** 2;
/** a stick let go */
const STILL = 0.03;
const G = 9.81;
/** what the sticks ask at full travel: bank, pitch [rad]; the rates « sas » gives [rad/s]; the turn on the spot [rad/s] */
export const ASKED = { bank: 0.6, pitch: 0.35, rollRate: 0.9, pitchRate: 0.55, turn: 0.7, climb: 7, sink: 5 };
/** « gtc »: the speeds it keeps [m/s] — ahead, back, aside —, the speed past which it banks to turn, the way it gathers speed [m/s²] */
export const TRACK = { fast: 69, back: -9, side: 9, banks: 18, gather: 3.2 };

/** an upper mode holds the lever */
export const vertical = (A: AfcsState) =>
  A.mode !== "off" && A.mode !== "sas" && (A.up.alt !== null || A.up.vs !== null || A.up.crht !== null);

/** The hand on a stick takes its axis back from the upper modes; on any, from the guide. */
function hands(A: AfcsState, u: Sticks) {
  const [roll, pitch, yaw, lever] = [u.roll, u.pitch, u.yaw, u.climb].map((x) => Math.abs(x) > STILL) as [
    boolean,
    boolean,
    boolean,
    boolean,
  ];
  if (roll || pitch || yaw || lever) A.guide = null;
  if (roll || yaw) A.up.hdg = null;
  if (pitch) A.up.ias = null;
  if (lever) A.up.alt = A.up.vs = A.up.crht = null;
}

/** « gtc », its attitude: the stick's speed over the ground, the place held at a stop, the heading kept fast — or the guide's velocity, the
 *  upper modes' airspeed and heading. */
function groundTrack(A: AfcsState, i: Sensed, u: Sticks, dt: number, fast: number) {
  const s = Math.sin(i.heading),
    c = Math.cos(i.heading);
  const banks = i.ahead > TRACK.banks;
  const W = A.guide;
  if (i.onGround) Object.assign(A, { ahead: 0, right: 0, place: null });
  else if (W) {
    // (turning onto its way, banked: no braking for what is still aside)
    const along = W.east * s + W.north * c;
    A.ahead = clamp(banks ? Math.max(along, 0.8 * Math.hypot(W.east, W.north)) : along, i.ahead - 6, i.ahead + 6);
    A.right = banks ? 0 : clamp(W.east * c - W.north * s, -TRACK.side, TRACK.side);
  } else {
    // (slowed down to a stop, it stays stopped while the stick is held: let go, then pulled again, it goes back)
    if (Math.abs(u.pitch) <= STILL) A.stopped = false;
    else if (!A.stopped) {
      const next = clamp(A.ahead - u.pitch * TRACK.gather * dt, TRACK.back, TRACK.fast);
      A.stopped = A.ahead * next <= 0 && Math.abs(A.ahead) > 0;
      A.ahead = A.stopped ? 0 : next;
    }
    // (an airspeed held: the ground's the wind's doing)
    if (A.up.ias !== null) A.ahead = i.ahead;
    // (no faster than what is ahead lets it climb over)
    if (A.shield) A.ahead = Math.min(A.ahead, Math.max(A.shield.speed, 0));
    // (never asked far from what it does: the stick let go keeps the speed it has, not the one it was running after)
    A.ahead = clamp(A.ahead, i.ahead - 6, i.ahead + 6);
    // (aside: as fast as the stick leans, let go it stops)
    A.right = banks ? 0 : u.roll * TRACK.side;
  }
  const free = Math.abs(u.pitch) <= STILL && Math.abs(u.roll) <= STILL && !W && A.up.ias === null;
  // (let go nearly still: it stops, and holds the place)
  if (free && !banks && Math.hypot(A.ahead, A.right) < 1.6) A.ahead = A.right = 0;
  const still = free && A.ahead === 0 && A.right === 0;
  let ea = A.up.ias !== null && !W ? A.up.ias - i.air : A.ahead - i.ahead,
    er = A.right - i.right;
  if (still && !i.onGround) {
    if (!A.place && Math.hypot(i.ahead, i.right) < 0.8) A.place = [i.east, i.north];
    if (A.place) {
      const de = clamp(A.place[0] - i.east, -8, 8),
        dn = clamp(A.place[1] - i.north, -8, 8);
      ea += 0.32 * (de * s + dn * c);
      er += 0.32 * (de * c - dn * s);
    }
  } else A.place = null;
  // (slow, tight: a hover; fast, soft)
  const tight = 1 - fast;
  // (speed is gathered with the power the lever leaves: near the limit, the climb first)
  const spare = clamp((1.03 - i.torque) / 0.2, 0, 1) * clamp((i.nr - 0.93) / 0.045, 0, 1);
  const speed = A.up.ias !== null && !W ? A.up.ias : A.ahead;
  if (A.was !== null && dt > 0) A.gather += (clamp((speed - A.was) / dt, -3, 3) - A.gather) * Math.min(1, dt / 0.3);
  A.was = speed;
  const aa = clamp((0.55 + 0.4 * tight) * ea + A.gather, -3.2, 0.4 + 2.8 * spare),
    ar = clamp((0.6 + 0.4 * tight) * er, -3, 3);
  if (!i.onGround) {
    // (learnt with the stick let go, near what is asked: gathering or losing speed teaches it nothing)
    if (Math.abs(u.pitch) <= STILL && Math.abs(ea) < 3 && Math.abs(A.gather) < 0.3) A.iPitch = clamp(A.iPitch - 0.02 * ea * dt, -0.3, 0.3);
    if (!banks) A.iBank = clamp(A.iBank + 0.02 * clamp(er, -4, 4) * dt, -0.3, 0.3);
  }
  const pitch = levelPitch(i.air) + A.iPitch - Math.atan(aa / G);
  let bank: number;
  // (fast: the stick banks it to turn; let go it banks to keep its heading)
  if (banks) {
    const turned = Math.abs(u.roll) > STILL || Math.abs(u.yaw) > STILL;
    const asked = W?.heading ?? A.up.hdg;
    if (turned) A.course = null;
    else if (asked !== null) A.course = asked;
    else if (A.course === null && Math.abs(i.bank) < 0.12) A.course = i.heading;
    // (a heading asked: turned to at 25° of bank at most)
    const most = asked !== null ? 0.44 : 0.3;
    bank = u.roll * ASKED.bank + (A.course !== null ? clamp(1.1 * wrap(A.course - i.heading), -most, most) : 0);
  } else {
    A.course = null;
    bank = A.iBank + Math.atan(ar / G);
  }
  return { pitch, bank, banks };
}

/** The autorotation it flies by itself: its airspeed down [m/s]; how high over the ground it flares [m], its nose up at the most, for each metre a
 *  second of its way [rad]; the sink it then wants, at the touch and for each metre left [m/s]; the lever's answer to what is missing of it; how
 *  far its tail reaches behind its skids, and over them, the sink seen coming [m, m, s]. (Sought by trials, 110 of them flown down whole by
 *  both, from 60 to 520 m, in the wind, on a slope: tests/heli-aids.test.ts.) */
export const FALL = {
  speed: 33,
  flare: 33,
  nose: 0.285,
  hold: 0.093,
  touch: 0.94,
  sink: 0.77,
  gain: 5.9,
  tail: 7.6,
  off: 0.06,
  soon: 0.44,
} as const;
/** No engine gives anything: the lever down for the rotor's turns, the nose for the speed; near the ground the speed turned into the rotor's
 *  turns, the lever on them last. The stick still turns it, on the way down. */
function fallen(A: AfcsState, i: Sensed, u: Sticks, dt: number) {
  A.guide = null;
  A.up = noUpper();
  A.place = null;
  A.height = null;
  const h = i.radar;
  if (h > FALL.flare && (A.fall === null || A.fall === "glide")) {
    A.fall = "glide";
    A.lever = clamp(A.lever + clamp(4 * (i.nr - 1), -1, 0.3) * dt, 0, 0.35);
    const own = A.strip !== null && Math.abs(u.roll) <= STILL ? clamp(1.1 * wrap(A.strip - i.heading), -0.5, 0.5) : 0;
    return { pitch: clamp(0.02 * (i.air - FALL.speed), -clamp((h - 30) / 250, 0.05, 0.35), 0.2), bank: u.roll * 0.5 + own, lever: A.lever };
  }
  A.fall = h > 6 ? "flare" : "down";
  const more = -FALL.touch - FALL.sink * Math.max(h, 0) - i.climb;
  A.lever = i.onGround ? Math.max(A.lever - 0.4 * dt, 0) : clamp(A.lever + clamp(FALL.gain * more, -1, 2.5) * dt, 0, 1);
  // (its tail kept off the ground it comes to)
  const most = clamp((h + FALL.soon * Math.min(i.climb, 0) + FALL.off) / FALL.tail, 0.02, FALL.nose);
  return { pitch: clamp(FALL.hold * i.ahead, 0.02, most), bank: clamp(-0.08 * i.right, -0.12, 0.12), lever: A.lever };
}

/** « gtc », its lever: the climb asked, let go the height held — or the guide's climb, the upper modes' height, climb, radio height. */
function height(A: AfcsState, i: Sensed, u: Sticks, dt: number): number {
  const U = A.up,
    W = A.guide;
  const upper = !W && (U.alt !== null || U.vs !== null || U.crht !== null);
  if (Math.abs(u.climb) > STILL || i.onGround || W || upper) A.height = null;
  else if (A.height === null && Math.abs(i.climb) < 0.6) A.height = i.height;
  // (down near the ground: slower as it comes, half a metre a second at the touch)
  const sink = -Math.min(W ? 8 : ASKED.sink, 0.5 + 0.4 * Math.max(i.radar, 0));
  let vs: number;
  if (W) vs = Math.max(W.climb, sink);
  else if (U.crht !== null) vs = clamp(0.5 * (U.crht - i.radar), -4, ASKED.climb);
  else if (U.alt !== null) vs = clamp(0.35 * (U.alt - i.height), -ASKED.sink, ASKED.climb);
  // (a climb held never into the ground: 15 m over it, it levels off)
  else if (U.vs !== null) vs = Math.max(U.vs, clamp(0.4 * (15 - i.radar), -ASKED.sink, 2));
  else if (A.height !== null) vs = clamp(0.8 * (A.height - i.height), -3, 3);
  // (up near the ground: slower too — let go at a height, it stops within a metre of it)
  else if (u.climb > 0) vs = u.climb * Math.min(ASKED.climb, 2 + 0.5 * Math.max(i.radar, 0));
  else vs = Math.max(u.climb * ASKED.sink, sink);
  // (its protections: the ground ahead cleared, whatever is held or asked; the height held taken again once over it)
  if (!W && A.shield && !i.onGround) vs = Math.max(vs, A.shield.climb);
  // (more climb than its engines can give is not asked of the blades: their pitch raised on a rotor slowing down keeps it slow, and climbs
  //  no better — the lever waits for the turns to come back)
  const ev = (vs - i.climb) * (vs > i.climb ? clamp((i.nr - 0.972) / 0.02, 0, 1) : 1);
  const rest = i.onGround && (W ? W.climb : upper ? vs : u.climb) <= STILL;
  // (on its skids with nothing asked: the lever down; asked up: it comes up as the lever does)
  if (rest) A.lever = Math.max(A.lever - 0.35 * dt, 0);
  else A.lever = clamp(A.lever + 0.11 * clamp(ev, -4, 4) * dt, 0, 1);
  return rest ? A.lever : A.lever + 0.075 * clamp(ev, -4, 4);
}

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
  } else if (A.saves && i.power === false && (!i.onGround || A.fall)) {
    const F = fallen(A, i, u, dt);
    ({ pitch, bank, lever } = F);
    rollRate = clamp(2.6 * (bank - i.bank), -1.1, 1.1);
    pitchRate = clamp(-2.2 * (pitch - i.pitch), -0.7, 0.7);
  } else {
    if (A.fall) Object.assign(A, { fall: null, ahead: i.ahead, right: i.right, height: null, place: null, was: null });
    hands(A, u);
    const track = A.mode === "gtc" || !!A.guide;
    // (« att »: the axes an upper mode does not hold are the sticks' own)
    const G4 = track || A.up.ias !== null || A.up.hdg !== null ? groundTrack(A, i, u, dt, fast) : null;
    pitch = track || A.up.ias !== null ? G4!.pitch : A.trimPitch + u.pitch * ASKED.pitch;
    bank = track || (A.up.hdg !== null && G4!.banks) ? G4!.bank : u.roll * ASKED.bank - 0.06 * (1 - fast);
    if (track || vertical(A)) lever = height(A, i, u, dt);
    rollRate = clamp(2.6 * (bank - i.bank), -1.1, 1.1);
    // (+ nose down)
    pitchRate = clamp(-2.2 * (pitch - i.pitch), -0.7, 0.7);
  }
  // ---- the turn: on the spot the pedals' own, let go the heading held; in flight the bank's, no slip
  const asked = A.guide?.heading ?? A.up.hdg;
  const pedals = Math.abs(u.yaw) > STILL;
  // (and its nose brought into its own wind)
  const flown = (G * Math.tan(clamp(i.bank, -1.2, 1.2)) + 0.9 * i.slip) / Math.max(i.air, 12);
  if (pedals || i.onGround || fast > 0.5) A.heading = null;
  else if (asked !== null && A.mode !== "sas") A.heading = asked;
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
  const governed = !A.fall && (A.mode === "gtc" || !!A.guide || vertical(A));
  const slow = governed ? Math.max(0, 0.985 - i.nr) : 0;
  if (governed) A.lever = Math.max(A.lever - (1.2 * over + 5 * slow) * dt, 0);
  // (the lever raised faster than the engines answer: held back as the rotor slows)
  const droop = 3 * slow;
  return {
    // (the first limit reached, the lever gives no more: its torque governed)
    collective: clamp(lever - 1.5 * over - droop, 0, 1),
    fore: clamp(A.fore + 0.55 * eq, -1, 1),
    left: clamp(A.left - 0.36 * ep, -1, 1),
    pedal: clamp(A.pedal + i.antiTorque + 0.9 * er, -1, 1),
  };
}
