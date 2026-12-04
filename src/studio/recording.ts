// PLAN-RENDU-VIDEO-AAA RV7 — a recording: what the player saw, frame by frame, to be filmed again by the Studio at any quality (Sam,
// D1: a state tape, no deterministic resimulation; D6: « rec » in the game, « stop », then Render › the recording, its settings, the
// render). Each frame keeps what the image and its HUD are drawn from: the settings (their changes since the last frame — the view as
// played, its mount, its lens, the scene's options), the scene's time, the flight as the renderer drew it (the craft and its eye, its
// flames, its moving parts, the others, the wakes, the shake — opaque here, main.ts's), the flight's figures the HUD and the cockpit's
// screens read, and the trails' step (their state every few seconds: game/trail-replay.ts). Played at the film's rate, each film frame
// falls between two recorded ones: the poses interpolated, the rest the earlier frame's.
// Pure: no DOM, no renderer (main.ts captures and applies; studio/recording-store.ts keeps them).

import type { TapeRec } from "../audio/film-sound";
import type { ContrailSnap, ContrailStep } from "../contrails";
import type { Settings } from "../settings";

export interface RecFrame<R = unknown, I = unknown> {
  /** the recording's clock [s]: the loop's time while it ran (a pause in the game is filmed as it was seen) */
  t: number;
  /** the settings changed since the previous frame (all of them in the first) */
  set: Partial<Settings>;
  /** the scene's time [M] */
  time: number;
  /** what the renderer drew of the flight (main.ts's) */
  r: R;
  /** the flight's figures (the HUD's, the cockpit's screens'), null when none is flown */
  info: I | null;
  trail: ContrailStep | null;
  trailSnap?: ContrailSnap;
}

export interface Recording<R = unknown, I = unknown> {
  id: string;
  name: string;
  /** when it began (ISO) */
  created: string;
  seconds: number;
  /** the craft flown (its id), the place (words), the body */
  craft: string | null;
  place: string;
  frames: RecFrame<R, I>[];
  /** the game's sound as its calls into the sound engine, each with the frame it belongs to (RV4: audio/film-sound.ts's tape —
   *  the engines, the wind, the game's events; not the beeps, voices, music); absent in a recording made before it */
  sound?: TapeRec[];
}

/** Ten minutes at most (a recording is for a film, not a flight's log). */
export const REC_MAX_S = 600;
/** the trails' whole state kept every … [s] (a seek plays them on from the last: game/trail-replay.ts) */
export const REC_TRAIL_SNAP_S = 1.5;

/** The settings that change between two frames, and those the first frame keeps (all but the functions and the very large ones). */
function diff(prev: Record<string, unknown> | null, now: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k in now) {
    const v = now[k];
    if (typeof v === "function") continue;
    if (!prev || !same(prev[k], v)) out[k] = typeof v === "object" && v !== null ? structuredClone(v) : v;
  }
  return out;
}
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return Number.isNaN(a) && Number.isNaN(b);
  // (the small objects settings hold — a target, a colour —: by their JSON)
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** The recorder: begun by « rec », fed each frame drawn, ended by « stop » (or its ten minutes). */
export class Recorder<R = unknown, I = unknown> {
  private frames: RecFrame<R, I>[] = [];
  private prev: Record<string, unknown> | null = null;
  private clock = 0;
  private snapAt = -1e9;
  private meta: { craft: string | null; place: string; created: string } | null = null;
  /** ended by its length: told once */
  full = false;

  get active() {
    return !!this.meta;
  }
  get seconds() {
    return this.clock;
  }
  get count() {
    return this.frames.length;
  }
  /** the frame kept last (what is drawn after it in the same pass — the HUD — added to it), null before the first */
  lastFrame(): RecFrame<R, I> | null {
    return this.meta ? (this.frames.at(-1) ?? null) : null;
  }

  start(meta: { craft: string | null; place: string }) {
    this.frames = [];
    this.prev = null;
    this.clock = 0;
    this.snapAt = -1e9;
    this.full = false;
    this.meta = { ...meta, created: new Date().toISOString() };
  }

  /** Whether this frame wants the trails' whole state (every REC_TRAIL_SNAP_S, and the first). */
  wantsTrailSnap() {
    return this.clock - this.snapAt >= REC_TRAIL_SNAP_S || this.frames.length === 0;
  }

  /** A frame drawn, `dt` s after the last (0 for the first). False once full. */
  push(dt: number, f: { settings: Settings; time: number; r: R; info: I | null; trail: ContrailStep | null; trailSnap?: ContrailSnap }) {
    if (!this.meta) return false;
    if (this.frames.length) this.clock += Math.max(0, Math.min(dt, 1));
    if (this.clock > REC_MAX_S) {
      this.full = true;
      return false;
    }
    const now = f.settings as unknown as Record<string, unknown>;
    const set = diff(this.prev, now) as Partial<Settings>;
    this.prev = { ...now };
    for (const k in set) {
      const v = (set as Record<string, unknown>)[k];
      if (typeof v === "object" && v !== null) (this.prev as Record<string, unknown>)[k] = structuredClone(v);
    }
    if (f.trailSnap) this.snapAt = this.clock;
    this.frames.push({
      t: this.clock,
      set,
      time: f.time,
      r: f.r,
      info: f.info,
      trail: f.trail,
      ...(f.trailSnap ? { trailSnap: f.trailSnap } : {}),
    });
    return true;
  }

  /** The recording ended: its frames (null when none). */
  stop(name?: string): Recording<R, I> | null {
    const m = this.meta;
    this.meta = null;
    if (!m || this.frames.length < 2) return null;
    const frames = this.frames;
    this.frames = [];
    const seconds = frames.at(-1)!.t;
    return {
      id: `rec-${m.created.replace(/[^0-9]/g, "").slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`,
      name: name ?? m.place,
      created: m.created,
      seconds,
      craft: m.craft,
      place: m.place,
      frames,
    };
  }
}

/** A recording's frames played forward at a film's rate: the frame at or before `t`, the next, and how far between (u: 0 … 1), with the
 *  settings in full at both (their changes applied in order; a step back begins again from the first). */
export class RecordingCursor<R = unknown, I = unknown> {
  private i = -1;
  private s: Record<string, unknown> = {};
  constructor(readonly rec: Recording<R, I>) {}

  /** the recording's index at its time `t` [s] (its last frame past its end) */
  index(t: number) {
    const F = this.rec.frames;
    let lo = 0,
      hi = F.length - 1;
    if (t <= F[0]!.t) return 0;
    if (t >= F[hi]!.t) return hi;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (F[m]!.t <= t) lo = m;
      else hi = m;
    }
    return lo;
  }

  private settingsTo(i: number) {
    if (i < this.i) {
      this.i = -1;
      this.s = {};
    }
    for (let j = this.i + 1; j <= i; j++) Object.assign(this.s, this.rec.frames[j]!.set);
    this.i = i;
    return this.s;
  }

  /** The recording at `t` [s]: its frames a and b about it, u between them, the settings in full at a and at b. */
  at(t: number) {
    const F = this.rec.frames;
    const i = this.index(t);
    const a = F[i]!;
    const b = F[Math.min(i + 1, F.length - 1)]!;
    const u = b === a || b.t <= a.t ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
    const sa = { ...this.settingsTo(i) } as Partial<Settings>;
    const sb = b === a ? sa : ({ ...sa, ...b.set } as Partial<Settings>);
    return { i, a, b, u, sa, sb };
  }
}

/** The settings that make two frames one place (else no view between them: the first frame's) — whL by its side only. */
const SAME_PLACE = ["anchor", "motion", "rotation", "shipMount"] as const;
/** The angles among the view's settings [°]: interpolated the short way round. */
const ANGLES = new Set(["yaw", "pitch", "roll", "azimuth", "inclination", "shipLookYaw", "shipLookPitch"]);
/** The settings that place the view and the craft between two frames: their numbers interpolated (the same place's — its anchor, its
 *  throat's side, its motion, its mount — else the first frame's as it was). */
export function settingsBetween(a: Partial<Settings>, b: Partial<Settings>, u: number, keys: readonly string[]): Partial<Settings> {
  const A = a as Record<string, unknown>,
    B = b as Record<string, unknown>;
  // (whL is the view's place along the wormhole — ℓ, our universe's anchor, changing every frame of a flight —: only its side, its sign,
  // makes one place. Compared as whL itself, no two frames of a flight were the same place and the view was never interpolated, the
  // film stepping from recorded frame to recorded frame: the landscape's jitter Sam saw, 4 Dec)
  for (const k of SAME_PLACE) if (!Object.is(A[k], B[k])) return a;
  const sa = Math.sign(Number(A.whL)),
    sb = Math.sign(Number(B.whL));
  if (!Object.is(sa, sb) && !(Number.isNaN(sa) && Number.isNaN(sb))) return a;
  if (u <= 0) return a;
  const out: Record<string, unknown> = { ...A };
  for (const k of keys) {
    const x = A[k],
      y = B[k];
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    let d = y - x;
    if (ANGLES.has(k)) d = ((((d + 180) % 360) + 360) % 360) - 180;
    out[k] = x + d * u;
  }
  return out as Partial<Settings>;
}
