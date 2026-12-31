// PLAN-REGLAGES-MACHINES RM11 (Sam's D17, 16 Dec 2026: « des rails dans le moteur ») — the view while a long wait lasts: a slow,
// cinematic look over what is already there — the cockpit and its windows (a craft flown: its cockpit view, forced by C3), the
// waiting sky and the wireframe ground (the free camera, stage 0 — C4) —, never a step of the simulation (frozen, D7) nor a move of
// the camera's place (a turn only: nothing new to load). One gentle there-and-back of the head over the wait announced (its ETA,
// 8 to 40 s; unknown, 14 s, again while it lasts), its amplitude eased in over the first seconds; the wait over, the view eased back to
// where it was over RETURN_MS. A wait shorter than START_S — a hitch — moves nothing. The player's own look (a mouse, a stick, a key)
// wins: the rail stops where it is and leaves the view to them until this wait ends (yielded). ⌫ and Escape are not this machine's.
// Pure: tested under Bun (tests/wait-rail.test.ts); main.ts applies what it says each frame — to the mount's free look in a cockpit
// (camera.setLook), to the free camera's yaw and pitch otherwise. The verification graph's machine: src/sim/graph/current.ts
// « cam-wait-rail ».

/** what the rail turns: a craft's head on its mount (free look), the free camera's view; none (nothing to turn) */
export type RailChannel = "cockpit" | "free" | "none";

export interface RailInputs {
  now: number;
  /** a wait the world cannot be shown for (the wait state's world "stage0" or "held") */
  worldMissing: boolean;
  /** since when the wait runs [ms] (wait-state since; null: none) */
  waitSince: number | null;
  /** the wait announced [s] (wait-state etaS; null: unknown) */
  etaS: number | null;
  channel: RailChannel;
  /** the look now on that channel [deg]: [yaw, pitch] */
  look: readonly [number, number];
  /** the view's roll now [deg] (the free camera's; none: a head has none). Kept through the rail: a tripod's rig, turning to the look set as
   *  the flight runs again, works its own out — the Moon's horizon was left 7° aslant after a first launch's compile, 31 Dec 2026 */
  roll?: number;
  /** the player's last input [ms, the same clock as `now`] — the camera's activity: a drag, a key, a stick (null: none known) */
  inputAt: number | null;
}

export type RailPhase = "idle" | "rolling" | "returning" | "yielded";

export interface RailState {
  phase: RailPhase;
  channel: RailChannel;
  /** the look when the rail began, given back at the end [deg] */
  base: [number, number] | null;
  /** its roll then [deg] (null: none) */
  roll: number | null;
  /** the look the rail set last [deg] (the player's own told from it) */
  last: [number, number] | null;
  /** when it began / its return began [ms] */
  startedAt: number | null;
  returnAt: number | null;
  /** where the return eases from [deg] */
  returnFrom: [number, number] | null;
  /** one there-and-back's length [s] */
  periodS: number;
}

export interface RailStep {
  state: RailState;
  /** the look to set this frame [deg] (null: none) */
  setLook: [number, number] | null;
  /** the roll to set with it [deg] (null: none) */
  setRoll?: number;
}

/** a wait at least this long before the rail moves anything [s] — unless announced longer than LONG_S */
export const START_S = 2;
/** a wait announced this long or more starts the rail at once (after ENTER_S: the forced cockpit taken first) */
export const LONG_S = 4;
export const ENTER_S = 0.6;
/** the rail's amplitude [deg]: the head turned this far each way, and down this far mid-turn (to the panel, the ground) */
export const YAW_DEG = 24;
export const PITCH_DEG = -8;
/** one there-and-back over the wait announced, within these bounds [s]; an unknown wait's */
export const PERIOD_MIN_S = 8;
export const PERIOD_MAX_S = 40;
export const PERIOD_UNKNOWN_S = 14;
/** the amplitude eased in over these first seconds [s] */
export const EASE_IN_S = 2;
/** the view eased back over this [ms] */
export const RETURN_MS = 700;
/** the player's own look: an input of theirs since the rail began — or the view off the rail's last by more than this [deg],
 *  something else having turned it (a program's aim). Not the view's small lag behind the rail: a camera that eases its view lags it
 *  ~1° on the return — taken for the player at 0.75°, the rail yielded halfway back (tests/wait-rail.test.ts, 16 Dec 2026) —, and a
 *  slow drag of the player's, under a degree a frame, would have been undone each frame */
export const YIELD_DEG = 6;
/** back: the view read back within this of the base [deg], or SETTLE_MS past the return's end [ms] */
export const SETTLED_DEG = 0.1;
export const SETTLE_MS = 600;

export const IDLE: RailState = {
  phase: "idle",
  channel: "none",
  base: null,
  roll: null,
  last: null,
  startedAt: null,
  returnAt: null,
  returnFrom: null,
  periodS: PERIOD_UNKNOWN_S,
};

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** one there-and-back's length for a wait announced [s] */
export function railPeriod(etaS: number | null): number {
  if (etaS === null || !Number.isFinite(etaS) || etaS <= 0) return PERIOD_UNKNOWN_S;
  return Math.min(PERIOD_MAX_S, Math.max(PERIOD_MIN_S, etaS));
}

/** the rail's offset from its base at `t` s into it [deg]: the head turned right then left and back, down a little while away */
export function railOffset(t: number, periodS: number): [number, number] {
  const env = smooth(t / EASE_IN_S);
  const ph = (2 * Math.PI * t) / periodS;
  return [env * YAW_DEG * Math.sin(ph), env * PITCH_DEG * (0.5 - 0.5 * Math.cos(ph))];
}

/** two looks apart [deg] — the yaw's difference the short way round (a look normalised past ±180° is the same) */
const off = (a: readonly [number, number], b: readonly [number, number]) =>
  Math.hypot(((((a[0] - b[0] + 180) % 360) + 360) % 360) - 180, a[1] - b[1]);

export function waitRailStep(i: RailInputs, s: RailState = IDLE): RailStep {
  const r = railStep(i, s);
  // (the roll the rail began with, with each look it sets — its last one too, the state idle again)
  const roll = s.phase === "idle" ? r.state.roll : s.roll;
  return r.setLook && roll !== null ? { ...r, setRoll: roll } : r;
}

function railStep(i: RailInputs, s: RailState): RailStep {
  const waitedS = i.waitSince === null ? 0 : (i.now - i.waitSince) / 1000;
  const long = i.worldMissing && i.channel !== "none" && (waitedS >= START_S || (waitedS >= ENTER_S && (i.etaS ?? 0) >= LONG_S));
  // (the channel changed under it — the craft left, the camera taken another way —: nothing to give back)
  if (s.phase !== "idle" && i.channel !== s.channel) return { state: IDLE, setLook: null };
  if (s.phase === "idle") {
    if (!long) return { state: IDLE, setLook: null };
    const base: [number, number] = [i.look[0], i.look[1]];
    return {
      state: {
        ...IDLE,
        phase: "rolling",
        channel: i.channel,
        base,
        roll: i.roll ?? null,
        last: base,
        startedAt: i.now,
        periodS: railPeriod(i.etaS),
      },
      setLook: base,
    };
  }
  if (s.phase === "yielded") return { state: i.worldMissing ? s : IDLE, setLook: null };
  // (the player moved the view — or something else did: theirs until this wait ends)
  const input = i.inputAt !== null && s.startedAt !== null && i.inputAt > s.startedAt;
  // (on the way back only an input: as the flight runs again a camera that kept its own view while it was held — the free camera's
  // spectator — writes it back for a frame, a jump that is not the player's: the rail yielded and left the view where it was, wait-rail
  // e2e, 16 Dec 2026)
  const turned = s.phase === "rolling" && s.last && off(i.look, s.last) > YIELD_DEG;
  if (input || turned) return { state: { ...s, phase: "yielded" }, setLook: null };
  if (s.phase === "rolling") {
    if (!i.worldMissing) {
      // (the wait over: eased back from where the rail is)
      // (from where the rail set it last — not from the view read back, which a camera taken up again may have jumped)
      return { state: { ...s, phase: "returning", returnAt: i.now, returnFrom: s.last ?? [i.look[0], i.look[1]] }, setLook: null };
    }
    const t = (i.now - (s.startedAt ?? i.now)) / 1000;
    // (an announced wait taken again each turn: a later ETA lengthens the next one)
    const periodS = t >= s.periodS ? railPeriod(i.etaS) : s.periodS;
    const startedAt = t >= s.periodS ? i.now - (t - s.periodS) * 1000 : s.startedAt;
    const o = railOffset((i.now - (startedAt ?? i.now)) / 1000, periodS);
    const look: [number, number] = [s.base![0] + o[0], s.base![1] + o[1]];
    return { state: { ...s, periodS, startedAt, last: look }, setLook: look };
  }
  // (returning: eased to the base — a new wait meanwhile rolls once it is back, from idle: never a jump)
  const u = smooth((i.now - (s.returnAt ?? i.now)) / RETURN_MS);
  const from = s.returnFrom ?? s.base!;
  const look: [number, number] = [from[0] + (s.base![0] - from[0]) * u, from[1] + (s.base![1] - from[1]) * u];
  // (back: the base held until the view read back is on it — a camera that eases its own view towards what is set lags it: the free
  // camera stopped 0.67° short of its base, its own drift 0.13°, wait-rail e2e, 16 Dec 2026 —, SETTLE_MS more at most)
  if (u >= 1 && (off(i.look, s.base!) <= SETTLED_DEG || i.now - (s.returnAt ?? i.now) >= RETURN_MS + SETTLE_MS))
    return { state: IDLE, setLook: look };
  return { state: { ...s, last: look }, setLook: look };
}

/** The page's rail, kept frame to frame (main.ts) */
export class WaitRail {
  state: RailState = IDLE;
  /** the roll that goes with the look last set [deg] (null: none) */
  roll: number | null = null;
  step(i: RailInputs): [number, number] | null {
    const r = waitRailStep(i, this.state);
    this.state = r.state;
    this.roll = r.setRoll ?? null;
    return r.setLook;
  }
}

export const waitRail = new WaitRail();
