// A timed track played (docs/PLAN-DRONE-AAA.md D2): the ▶ of a GIS track's layer — its clock, its settings, its states. Pure: the
// game (main.ts) asks it for the pose of the instant the frame shows and publishes it as the camera's subject `drn:<layer>`, the
// drone model drawn there.
//
// One authority for the layer's row, its card, `__bh.gis.track` and TARS. Its states, declared as a machine
// (src/verify/machines/track-play.ts, TRACK_PLAY_MACHINE) that every step here stays inside:
//   idle → preparing → playing ⇄ paused → ended, and refused (the preparation failed, its reason said).
// Its clock, as the GIS animations' (gis/anim-play.ts): stepped by the game's (0 while the game is paused), a step at most 0.25 s
// (a long frame, a hidden tab: no leap), times its speed (×0.25…×8). Once, it stops at the end (ended); looped, it starts again.
// « Heure du vol » (Sam's S4, off by default): the scene's date follows the playback — the game sets it to the flight's start plus
// the playback's time each frame (main.ts); the player only keeps the choice.

import { cutLength } from "../game/replay";
import { enuAxes, type Track, type TrackPose, trackDuration, trackPose } from "./track";

export type TrackPlayState = "idle" | "preparing" | "playing" | "paused" | "ended" | "refused";
export type TrackPlayEvent = "play" | "ready" | "refuse" | "pause" | "stop" | "seek" | "step";
/** the camera's view on the drone (S8): its gimbal's camera; around, chase, tower about it; the director's cuts */
export type TrackView = "gimbal" | "around" | "chase" | "tower" | "director";
export const TRACK_VIEWS: readonly TrackView[] = ["gimbal", "around", "chase", "tower", "director"];
/** a shot the director cuts to: one of the drone's own views */
export type DroneShot = Exclude<TrackView, "director">;
const SHOTS: readonly DroneShot[] = ["gimbal", "chase", "around", "tower"];

/**
 * The director's next shot at the flight's time t (D2c): the drone's own views — the flight replay's shots (game/replay.ts) are
 * an aircraft's, 24–35 m off: a 0.35 m drone a few pixels there —, chosen by what the next 3 s hold: the gimbal looking down (a
 * nadir pass — the drone's own picture), a turn (> 30° in 3 s: around it), speed (> 6 m/s over the ground: the chase), a climb or a
 * descent (> 5 m: the tower, from the ground), else each in turn; never the same twice.
 */
export function directorShot(T: Track, t: number, prev: DroneShot | null, k: number): DroneShot {
  const D = trackDuration(T);
  const a = trackPose(T, t),
    b = trackPose(T, Math.min(t + 3, D));
  const [e, n] = enuAxes(a.lat, a.lon);
  const gs = Math.hypot(e[0] * a.v[0] + e[1] * a.v[1] + e[2] * a.v[2], n[0] * a.v[0] + n[1] * a.v[1] + n[2] * a.v[2]);
  const turn = Math.abs(((((b.yaw - a.yaw) % 360) + 540) % 360) - 180);
  let want: DroneShot;
  if (a.camPitch < -60) want = "gimbal";
  else if (turn > 30) want = "around";
  else if (gs > 6) want = "chase";
  else if (Math.abs(b.h - a.h) > 5) want = "tower";
  else want = SHOTS[k % SHOTS.length]!;
  if (want === prev) want = SHOTS[(SHOTS.indexOf(want) + 1) % SHOTS.length]!;
  return want;
}

/** a director's cut's length [s of the flight]: the flight replay's rhythm (3.2–5 s, a little different each time) */
export const directorCut = (k: number) => cutLength(k);
export const TRACK_SPEEDS: readonly number[] = [0.25, 0.5, 1, 2, 4, 8];

/** what the player keeps with the project, per track */
export interface TrackPlayKept {
  /** the playback's time from the flight's start [s] */
  t: number;
  speed: number;
  loop: boolean;
  view: TrackView;
  /** the scene's date follows the playback (S4) */
  flightTime: boolean;
}

export const TRACK_PLAY_DEFAULT: TrackPlayKept = { t: 0, speed: 1, loop: false, view: "gimbal", flightTime: false };

/** a frame's step at most [s] */
const MAX_STEP_S = 0.25;

/** A setting's value checked (the API's, TARS's, the card's): a known view, a speed of the list, a time within the flight. */
export function trackPlayPatch(p: Record<string, unknown>, duration: number): Partial<TrackPlayKept> | string {
  const out: Partial<TrackPlayKept> = {};
  if (p.speed !== undefined) {
    const s = Number(p.speed);
    if (!TRACK_SPEEDS.includes(s)) return `speed: ${TRACK_SPEEDS.join(", ")}`;
    out.speed = s;
  }
  if (p.view !== undefined) {
    if (!TRACK_VIEWS.includes(p.view as TrackView)) return `view: ${TRACK_VIEWS.join(", ")}`;
    out.view = p.view as TrackView;
  }
  if (p.loop !== undefined) out.loop = !!p.loop;
  if (p.flightTime !== undefined) out.flightTime = !!p.flightTime;
  if (p.t !== undefined) {
    const t = Number(p.t);
    if (!Number.isFinite(t) || t < 0 || t > duration) return `t: 0…${duration.toFixed(1)} s`;
    out.t = t;
  }
  return out;
}

/** a step the player took: from, event, to — the machine's refinement check reads them (tests, the explorer D6) */
export interface TrackPlayStep {
  from: TrackPlayState;
  event: TrackPlayEvent;
  to: TrackPlayState;
}

export class TrackPlayer {
  state: TrackPlayState = "idle";
  /** why it was refused (the preparation's reason), or null */
  why: string | null = null;
  set: TrackPlayKept;
  /** the steps taken, when someone listens (tests, the explorer) */
  onStep: ((s: TrackPlayStep) => void) | null = null;
  constructor(
    readonly track: Track,
    kept: Partial<TrackPlayKept> = {},
  ) {
    this.set = { ...TRACK_PLAY_DEFAULT, ...kept };
    this.set.t = Math.min(Math.max(this.set.t, 0), this.duration);
  }

  /** the flight's length [s] */
  get duration(): number {
    return trackDuration(this.track);
  }
  /** the drone shown on its track (its subject published, its model drawn): preparing, playing, paused or ended */
  get active(): boolean {
    return this.state === "playing" || this.state === "paused" || this.state === "ended" || this.state === "preparing";
  }

  private go(event: TrackPlayEvent, to: TrackPlayState) {
    const from = this.state;
    this.state = to;
    this.onStep?.({ from, event, to });
  }

  /** ▶: from idle, ended or refused, its preparation starts (ended: from the start again); paused, it plays on. */
  play(): TrackPlayState {
    if (this.state === "paused") this.go("play", "playing");
    else if (this.state === "idle" || this.state === "ended" || this.state === "refused") {
      if (this.state === "ended") this.set.t = 0;
      this.why = null;
      this.go("play", "preparing");
    } else this.go("play", this.state);
    return this.state;
  }
  /** The preparation done (the ground and the scene near the track loaded, or given up waiting with what is missing said). */
  ready(): TrackPlayState {
    this.go("ready", this.state === "preparing" ? "playing" : this.state);
    return this.state;
  }
  /** The preparation failed: refused, with its reason. */
  refuse(why: string): TrackPlayState {
    if (this.state === "preparing") {
      this.why = why;
      this.go("refuse", "refused");
    } else this.go("refuse", this.state);
    return this.state;
  }
  /** ⏸: playing, paused; preparing, back to idle (nothing shown yet). */
  pause(): TrackPlayState {
    this.go("pause", this.state === "playing" ? "paused" : this.state === "preparing" ? "idle" : this.state);
    return this.state;
  }
  /** Stopped (⌫, the layer removed, the SIG hidden, the camera taken off it): idle, its time kept. */
  stop(): TrackPlayState {
    this.go("stop", "idle");
    return this.state;
  }
  /** The time dragged to `t` [s] (clamped to the flight): ended, paused there before its end. */
  seek(t: number): TrackPlayState {
    this.set.t = Math.min(Math.max(Number.isFinite(t) ? t : 0, 0), this.duration);
    this.go("seek", this.state === "ended" && this.set.t < this.duration ? "paused" : this.state);
    return this.state;
  }
  /** The clock stepped by the game's `dt` [s] (0 while the game is paused): whether its time changed. */
  step(dt: number): boolean {
    if (this.state !== "playing" || !(dt > 0)) return false;
    const D = this.duration;
    const before = this.set.t;
    let t = before + Math.min(dt, MAX_STEP_S) * this.set.speed;
    if (t >= D) {
      if (this.set.loop && D > 0) t %= D;
      else {
        this.set.t = D;
        this.go("step", "ended");
        return before !== D;
      }
    }
    this.set.t = t;
    this.go("step", "playing");
    return t !== before;
  }
  /** The drone's pose at the playback's time (or `dt` [s] of playback beyond it — the frame's own instant). */
  pose(dt = 0): TrackPose {
    const t = this.state === "playing" ? Math.min(this.set.t + dt * this.set.speed, this.duration) : this.set.t;
    return trackPose(this.track, t);
  }
  /** The scene's date this playback stands for [UTC ms] */
  get date(): number {
    return this.track.start + this.set.t * 1000;
  }
}
