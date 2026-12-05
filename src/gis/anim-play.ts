// The GIS viewer's animated 3D objects played (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, animations): how an object's glTF animations run —
// its settings (gis/model.ts GisAnimKept: the clip or all of them, looped, once or back and forth, a speed, what starts it, playing or
// paused, its time) from what the player set (kept with the project), else its feature's attributes, else the defaults (all its clips
// looping, always); its clock stepped each frame by the game's (stopped while the game is paused), its trigger read — the camera near,
// the object selected —: a « once » clip played forward while its trigger holds, back to its start once it lets go (a door opened as
// one comes, closed as one leaves). Pure.

import { type ClipTimes, clipTime, type GisClip } from "./animation";
import type { GisAnimKept } from "./model";

export const ANIM_DEFAULT: GisAnimKept = { clip: null, mode: "loop", speed: 1, trigger: "always", near: 150, playing: true, t: 0 };
const MODES = ["loop", "once", "pingpong"] as const;
const TRIGGERS = ["always", "near", "select", "manual"] as const;

/** a frame's step at most [s] (a long frame, a tab hidden: no leap) */
const MAX_STEP_S = 0.25;

/** A setting's value checked: a known clip (its index, or its name), mode, trigger; a speed −10…10; a distance 1 m…100 km. */
export function animPatch(p: Record<string, unknown>, clips: readonly GisClip[]): Partial<GisAnimKept> | string {
  const out: Partial<GisAnimKept> = {};
  if (p.clip !== undefined) {
    const c = p.clip;
    if (c === null || c === "all" || c === "*") out.clip = null;
    else {
      const byName = typeof c === "string" ? clips.findIndex((k) => k.name === c) : -1;
      const k = byName >= 0 ? byName : Number(c);
      if (!Number.isInteger(k) || k < 0 || k >= clips.length) return `no clip ${String(c)} (${clips.length} clips)`;
      out.clip = k;
    }
  }
  if (p.mode !== undefined) {
    if (!MODES.includes(p.mode as never)) return `mode: ${MODES.join(", ")}`;
    out.mode = p.mode as GisAnimKept["mode"];
  }
  if (p.trigger !== undefined) {
    if (!TRIGGERS.includes(p.trigger as never)) return `trigger: ${TRIGGERS.join(", ")}`;
    out.trigger = p.trigger as GisAnimKept["trigger"];
  }
  if (p.speed !== undefined) {
    const s = Number(p.speed);
    if (!Number.isFinite(s) || Math.abs(s) > 10) return "speed: −10…10";
    out.speed = s;
  }
  if (p.near !== undefined) {
    const d = Number(p.near);
    if (!Number.isFinite(d) || d < 1 || d > 100_000) return "near: 1…100 000 m";
    out.near = d;
  }
  if (p.playing !== undefined) out.playing = !!p.playing;
  if (p.t !== undefined) {
    const t = Number(p.t);
    if (!Number.isFinite(t)) return "t: a time [s]";
    out.t = t;
  }
  return out;
}

/**
 * The settings a feature's attributes give (KML ExtendedData, GeoJSON properties — the player's own over them): `animation` (a clip's
 * name or index, `all`, or `none`: paused), `animation_mode` (loop, once, pingpong), `animation_speed`, `animation_trigger` (always,
 * near, select, manual — `near:200` its distance too), `animation_near` [m]. A value not understood: left out.
 */
export function animFromProps(props: Record<string, string>, clips: readonly GisClip[]): Partial<GisAnimKept> {
  const get = (...k: string[]) => {
    for (const key of k) {
      const v = props[key] ?? props[key.toUpperCase()] ?? props[key[0]!.toUpperCase() + key.slice(1)];
      if (v !== undefined && v.trim() !== "") return v.trim();
    }
    return undefined;
  };
  const raw: Record<string, unknown> = {};
  const a = get("animation", "anim");
  if (a !== undefined) {
    if (/^(none|off|no|stop)$/i.test(a)) raw.playing = false;
    else raw.clip = /^\d+$/.test(a) ? Number(a) : a;
  }
  const m = get("animation_mode", "anim_mode");
  if (m !== undefined) raw.mode = m.toLowerCase();
  const s = get("animation_speed", "anim_speed");
  if (s !== undefined) raw.speed = s;
  const tr = get("animation_trigger", "anim_trigger");
  if (tr !== undefined) {
    const [kind, dist] = tr.toLowerCase().split(":");
    raw.trigger = kind;
    if (dist !== undefined) raw.near = dist;
  }
  const n = get("animation_near", "anim_near");
  if (n !== undefined) raw.near = n;
  const out: Partial<GisAnimKept> = {};
  // (each attribute on its own: a wrong one leaves out only itself)
  for (const [k, v] of Object.entries(raw)) {
    const r = animPatch({ [k]: v }, clips);
    if (typeof r !== "string") Object.assign(out, r);
  }
  return out;
}

/** what starts an object's clip this frame: the camera within its `near`, the object selected */
export interface AnimCue {
  near: boolean;
  selected: boolean;
}

/** An object's animations as they play: its settings, its time, whether its clock ran at the last step. */
export class AnimPlayer {
  set: GisAnimKept;
  /** its clock ran at the last step (its trigger held, or a « once » clip going back) */
  running = false;
  constructor(
    readonly clips: readonly GisClip[],
    set: Partial<GisAnimKept> = {},
  ) {
    this.set = { ...ANIM_DEFAULT, ...set };
  }
  /** the time over which its clip (or the longest of all) runs [s] */
  get duration(): number {
    const c = this.set.clip;
    if (c !== null) return this.clips[c]?.duration ?? 0;
    return this.clips.reduce((m, k) => Math.max(m, k.duration), 0);
  }
  /** whether its trigger holds */
  active(cue: AnimCue): boolean {
    const tr = this.set.trigger;
    return tr === "always" || tr === "manual" || (tr === "near" ? cue.near : cue.selected);
  }
  /** Its clock stepped by `dt` [s] (the game's, 0 while paused): whether its time changed. */
  step(dt: number, cue: AnimCue): boolean {
    const S = this.set;
    const before = S.t;
    this.running = false;
    if (!S.playing || dt <= 0) return false;
    const d = Math.min(dt, MAX_STEP_S) * S.speed;
    const on = this.active(cue);
    if (on) S.t += d;
    // (a « once » clip let go by its trigger: back to its start)
    else if (S.mode === "once") S.t -= Math.abs(d);
    // (looped, back and forth: its time unbounded — each clip folds it on its own period, a double's precision for years)
    if (S.mode === "once") S.t = Math.min(Math.max(S.t, 0), this.duration);
    this.running = S.t !== before;
    return this.running;
  }
  /** The clips played and each one's time (all of them: each on its own period). */
  times(): ClipTimes {
    const S = this.set;
    if (S.clip !== null) {
      const c = this.clips[S.clip];
      return c ? [{ clip: S.clip, t: clipTime(c.duration, S.t, S.mode) }] : [];
    }
    return this.clips.map((c, clip) => ({ clip, t: clipTime(c.duration, S.t, S.mode) }));
  }
}
