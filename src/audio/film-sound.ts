// A film's sound (docs/PLAN-VIDEOS-PROMO.md PV3 — Sam, 2 Dec 2026: « juste les sons du jeu (les moteurs, le vent), pas les annonces,
// pas les alertes, pas la musique »). A film is captured frame by frame, far slower than it plays: its sound cannot be heard as it
// is made. So each frame's calls into the sound engine — the continuous ones (the engines, the wind, the airframe; the airliners',
// the others' engines; the gun) and the game's own events (a boom, the transonic shudder, an explosion) — are taped against the
// frame they belong to (`FilmTape`), the beeps, voices, radio, alarms, music and clicks left out; after the capture, a second sound
// engine on an OfflineAudioContext plays the tape back, suspended at each frame's time to take that frame's calls (`renderTape`):
// in step with the picture to the frame, whatever the capture's pace. Its output, 16-bit PCM WAV (`wavOf`), is muxed into the film.
//
// The tape's window: a frame is taped by the loop's first pass after the step that made it (`__bh.film.frame()` arms it — the
// director's pre-rolls, stepped but not captured, do not —) and only by it: the passes the film holds between its frames, the
// frames a capture draws again over the same step (`converge`) tape nothing.

import type { SoundEngine } from "./engine";
import type { Mix } from "./mixer";

/** The engine's calls a film keeps: the continuous (their last call in a frame) and the events (each one). */
export type TapeMethod =
  | "update"
  | "craftFrame"
  | "trafficFrame"
  | "othersFrame"
  | "otherDroneFrame"
  | "otherHeliFrame"
  | "combatFrame"
  | "combatCue"
  | "boomAt"
  | "thunderAt"
  | "launchCue"
  | "worksKnock"
  | "play";

/** the continuous calls — one state a frame: the last kept */
const CONTINUOUS = new Set<TapeMethod>([
  "update",
  "craftFrame",
  "trafficFrame",
  "othersFrame",
  "otherDroneFrame",
  "otherHeliFrame",
  "combatFrame",
]);
/** the game's own sounds among the cues (engine.ts `play`): the rest — the flight computer's beeps, the interface's clicks — out; « boom »
 *  taped as the `boomAt` it calls (taped twice, it boomed twice) */
export const FILM_CUES = new Set(["transonic", "crash", "dock", "undock"]);

export interface TapeRec {
  /** the frame captured it belongs to: 0 the film's first (heard from 0 s) */
  f: number;
  m: TapeMethod;
  a: unknown[];
}

/** A voice line said during a film (the airport's radio): left out of the tape's sound — a film's voices are made after it, from these
 *  lines, in step with their frames (tests/e2e/lib/radio-voices.ts) */
export interface TapeVoice {
  /** the frame it belongs to (the one taped now, else the next captured) */
  f: number;
  who: "tower" | "pilot";
  text: string;
  lang: "fr" | "en";
  /** the movement it is about (one crew, one voice) */
  id: string;
}

export class FilmTape {
  recs: TapeRec[] = [];
  /** the radio's lines said during the film, with their frames */
  voices: TapeVoice[] = [];
  /** the frames captured so far (the next one's index) */
  taken = 0;
  /** a captured frame's step made, its pass not yet come */
  private armed = false;
  /** the pass under way tapes this frame (−1: none) */
  private open = -1;

  /** the step armed is a later sub-image's of the frame taped last (RV6): its pass tapes into that frame */
  private same = false;
  /** the armed step's length [s] (NaN: not said — the frame's time is then its index at the film's rate) */
  private dtArmed = Number.NaN;
  /** (PLAN-REGLAGES-MACHINES RM12) each captured frame's start on the film's time [s], when every step said its length — a film whose
   *  rate changes from shot to shot (the game's, measured at each): its frames do not lie at f/fps */
  at: number[] = [];
  /** the film's time at the end of the last frame captured [s] */
  private end = 0;

  /** A step made by the film (`__bh.film.frame`): `take` — a frame the director captures (false: a pre-roll's, played unseen);
   *  `same` — a later sub-image's step of the frame under way (PLAN-RENDU-VIDEO-AAA RV6): taped into it, not a new frame; `dt` — its
   *  length [s], the frame's share of the film's time. */
  stepped(take: boolean, same = false, dt = Number.NaN) {
    this.armed = take;
    this.same = same;
    this.dtArmed = dt;
  }

  /** The loop's pass begins (main.ts): the frame stepped since the last pass is taped by this one, nothing else is. */
  pass() {
    if (this.armed && !(this.same && this.taken > 0)) {
      // (its time on the film's clock kept while every frame said its length: one not said and the times are the index's again)
      if (Number.isFinite(this.dtArmed) && this.at.length === this.taken) {
        this.at.push(this.end);
        this.end += this.dtArmed;
      }
      this.open = this.taken++;
    } else this.open = this.armed ? this.taken - 1 : -1;
    this.armed = false;
    this.same = false;
  }

  /** A frame's start on the film's time [s]: its own when every frame said its length, else its index at `fps`. */
  timeOf(f: number, fps: number): number {
    return this.at.length === this.taken && f < this.at.length ? this.at[f]! : f / fps;
  }
  /** The film's length [s]: its frames' own lengths summed, else its frames at `fps`. */
  seconds(fps: number): number {
    return this.at.length === this.taken && this.taken > 0 ? this.end : this.taken / fps;
  }

  /** A recording's pass (studio/rec-session.ts, PLAN-RENDU-VIDEO-AAA RV4): every pass tapes, into the frame the recording keeps next —
   *  a pass whose frame is not drawn tapes into the next one drawn (its events kept, its continuous calls the last). */
  openAt(f: number) {
    this.open = f;
    this.armed = false;
    this.taken = Math.max(this.taken, f + 1);
  }

  /** A radio line said now: kept with the frame taped now, else the next one captured. */
  voice(v: Omit<TapeVoice, "f">) {
    this.voices.push({ f: this.open >= 0 ? this.open : this.taken, ...v });
  }

  /** A call into the engine — taped if the pass tapes and the call is a film's; the arguments copied as they are now. */
  rec(m: TapeMethod, a: unknown[]) {
    if (this.open < 0) return;
    if (m === "play" && !FILM_CUES.has(String(a[0]))) return;
    let copy: unknown[];
    try {
      copy = structuredClone(a);
    } catch {
      return;
    }
    if (CONTINUOUS.has(m)) {
      // (a continuous call: one state a frame — the last)
      for (let i = this.recs.length - 1; i >= 0 && this.recs[i]!.f === this.open; i--)
        if (this.recs[i]!.m === m) {
          this.recs[i]!.a = copy;
          return;
        }
    }
    this.recs.push({ f: this.open, m, a: copy });
  }

  /** The tape's frames grouped: each frame with calls, in order. */
  frames(): Map<number, TapeRec[]> {
    const out = new Map<number, TapeRec[]>();
    for (const r of this.recs) {
      const l = out.get(r.f);
      if (l) l.push(r);
      else out.set(r.f, [r]);
    }
    return out;
  }
}

/** The mix a film's sound is rendered with: the player's engines, world and cabin, nothing else (the alarms, the voices, the
 *  beeps, the music left out). */
export type FilmMix = Pick<Mix, "master" | "engines" | "world" | "ambience">;
export const filmMixOf = (m: Mix): FilmMix => ({ master: m.master, engines: m.engines, world: m.world, ambience: m.ambience });

/** A call played back on the offline engine (an A320's voices' ear: its places resolved when taped — `craftFrame`'s `ear.at`). */
function replay(e: SoundEngine, r: TapeRec) {
  const a = r.a as [never, never, never];
  switch (r.m) {
    case "update":
      return e.update(a[0]);
    case "craftFrame": {
      const ear = a[1] as unknown as { inside: boolean; at: ([number, number, number] | null)[] };
      const voices = a[0] as unknown as { pos: [number, number, number] | null }[] | null;
      // (each voice's place as the ear had it, in the order taped)
      const at = new Map<unknown, [number, number, number]>();
      voices?.forEach((v, i) => {
        if (v.pos && ear.at[i]) at.set(v.pos.join(","), ear.at[i]!);
      });
      return e.craftFrame(a[0], { inside: ear.inside, toEar: (p) => at.get(p.join(",")) ?? [0, 0, -1] }, a[2]);
    }
    case "trafficFrame":
      return e.trafficFrame(a[0]);
    case "othersFrame":
      return e.othersFrame(a[0]);
    case "otherDroneFrame":
      return e.otherDroneFrame(a[0]);
    case "otherHeliFrame":
      return e.otherHeliFrame(a[0]);
    case "combatFrame":
      return e.combatFrame(a[0]);
    case "combatCue":
      return e.combatCue(a[0], a[1]);
    case "boomAt":
      return e.boomAt(a[0], a[1]);
    case "thunderAt":
      return e.thunderAt(a[0], a[1]);
    case "play":
      return e.play(a[0], a[1]);
  }
}

/** The times [s] the offline render stops at to take a frame's calls: each frame's own (`f / fps`), on the render's quantum
 *  (128 samples: two stops within one would throw) — a frame sharing a quantum with the one before taken at the same stop. */
export function tapeStops(frames: number[], fps: number, sampleRate: number): Map<number, number[]> {
  const q = 128 / sampleRate;
  const out = new Map<number, number[]>();
  for (const f of [...frames].sort((a, b) => a - b)) {
    const t = Math.round(f / fps / q) * q;
    const l = out.get(t);
    if (l) l.push(f);
    else out.set(t, [f]);
  }
  return out;
}

/** A taped call at its time in the film [s]. */
export interface TimedCall {
  t: number;
  r: TapeRec;
}

/** A film's tape as timed calls: frame f at f / fps. */
export function tapeCalls(tape: FilmTape, fps: number): TimedCall[] {
  return tape.recs.map((r) => ({ t: tape.timeOf(r.f, fps), r }));
}

/** A recording's sound cut for a film of [from, to] of it (PLAN-RENDU-VIDEO-AAA RV4): each call at its frame's time less `from`; before
 *  `from`, only the last of each continuous call, at 0 — the engines already running as the film begins, the events past left out.
 *  `frameT(f)`: the recording's clock at its frame f [s]. */
export function recordingCalls(recs: readonly TapeRec[], frameT: (f: number) => number, from: number, to: number): TimedCall[] {
  const before = new Map<TapeMethod, TapeRec>();
  const out: TimedCall[] = [];
  for (const r of recs) {
    const t = frameT(r.f);
    if (t < from) {
      if (CONTINUOUS.has(r.m)) before.set(r.m, r);
    } else if (t <= to) out.push({ t: t - from, r });
  }
  // (the state before the cut first, in the order the engine first took them)
  const head = [...before.values()].sort((a, b) => a.f - b.f).map((r) => ({ t: 0, r }));
  return [...head, ...out];
}

/** Timed calls played back on a fresh engine in an OfflineAudioContext, `seconds` long: each at its time, on the render's quantum
 *  (128 samples: two stops within one would throw), the calls sharing a quantum taken at one stop in their order. `preroll` [s]: the
 *  engine run that long on the calls at 0 before the film's first instant, then cut — a fresh engine's gains rise from silence over
 *  ~0.6 s (its smoothing), a fade-in the game never had (RV4, measured on studio-rv4's films: −53 dBFS → −27 over 0.6 s). */
export async function renderCalls(
  calls: readonly TimedCall[],
  o: { seconds: number; mix: FilmMix; sampleRate?: number; preroll?: number; make: (ctx: BaseAudioContext) => SoundEngine },
): Promise<AudioBuffer> {
  const sampleRate = o.sampleRate ?? 48000;
  const q = 128 / sampleRate;
  // (whole quanta: the cut falls on a sample)
  const pre = Math.round((o.preroll ?? 0) / q) * q;
  if (pre > 0) {
    const shifted = calls.map((c) => (c.t <= 0 ? c : { t: c.t + pre, r: c.r }));
    const all = await renderCalls(shifted, { ...o, seconds: o.seconds + pre, preroll: 0 });
    const skip = Math.round(pre * sampleRate);
    const length = Math.max(1, Math.ceil(o.seconds * sampleRate));
    const out = new AudioBuffer({ length, numberOfChannels: all.numberOfChannels, sampleRate });
    for (let c = 0; c < all.numberOfChannels; c++) out.copyToChannel(all.getChannelData(c).subarray(skip, skip + length), c);
    return out;
  }
  const length = Math.max(1, Math.ceil(o.seconds * sampleRate));
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length, sampleRate });
  const e = o.make(ctx);
  e.setMix({ ...o.mix, alerts: 0, beeps: 0, ui: 0, voice: 0, music: 0 }, true);
  await e.ready();
  const stops = new Map<number, TapeRec[]>();
  for (const c of [...calls].sort((a, b) => a.t - b.t)) {
    const t = Math.round(c.t / q) * q;
    const l = stops.get(t);
    if (l) l.push(c.r);
    else stops.set(t, [c.r]);
  }
  for (const [t, rs] of stops) {
    const play = () => {
      for (const r of rs) replay(e, r);
    };
    if (t <= 0) play();
    else if (t < o.seconds)
      void ctx.suspend(t).then(() => {
        play();
        void ctx.resume();
      });
  }
  const out = await ctx.startRendering();
  e.dispose();
  return out;
}

/** The film's sound: the tape played back on a fresh engine in an OfflineAudioContext, `frames` frames long at `fps`. */
export function renderTape(
  tape: FilmTape,
  o: { fps: number; frames: number; mix: FilmMix; sampleRate?: number; make: (ctx: BaseAudioContext) => SoundEngine },
): Promise<AudioBuffer> {
  const seconds = o.frames === tape.taken ? tape.seconds(o.fps) : o.frames / o.fps;
  return renderCalls(tapeCalls(tape, o.fps), { seconds, mix: o.mix, sampleRate: o.sampleRate, make: o.make });
}

/** An audio buffer as a 16-bit PCM WAV file (its channels interleaved, clipped to ±1). */
export function wavOf(chans: Float32Array[], sampleRate: number): Uint8Array {
  const n = chans[0]?.length ?? 0;
  const k = chans.length;
  const data = n * k * 2;
  const b = new DataView(new ArrayBuffer(44 + data));
  const str = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) b.setUint8(at + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  b.setUint32(4, 36 + data, true);
  str(8, "WAVE");
  str(12, "fmt ");
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, k, true);
  b.setUint32(24, sampleRate, true);
  b.setUint32(28, sampleRate * k * 2, true);
  b.setUint16(32, k * 2, true);
  b.setUint16(34, 16, true);
  str(36, "data");
  b.setUint32(40, data, true);
  let at = 44;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < k; c++) {
      const x = Math.max(-1, Math.min(1, chans[c]![i]!));
      b.setInt16(at, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      at += 2;
    }
  return new Uint8Array(b.buffer);
}

/** A buffer's level: its peak and RMS [dBFS] over all its channels (the film's sound checked not silent, not clipped). */
export function levelOf(chans: Float32Array[]): { peakDb: number; rmsDb: number } {
  let peak = 0,
    e = 0,
    n = 0;
  for (const c of chans)
    for (const x of c) {
      peak = Math.max(peak, Math.abs(x));
      e += x * x;
      n++;
    }
  const db = (v: number) => (v > 0 ? 20 * Math.log10(v) : -Infinity);
  return { peakDb: db(peak), rmsDb: n ? 10 * Math.log10(e / n + 1e-20) : -Infinity };
}
