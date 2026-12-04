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

/** The engine's calls a film keeps: the continuous (their last call in a frame) and the events (each one). */
export type TapeMethod =
  | "update"
  | "craftFrame"
  | "trafficFrame"
  | "othersFrame"
  | "combatFrame"
  | "combatCue"
  | "boomAt"
  | "thunderAt"
  | "play";

/** the continuous calls — one state a frame: the last kept */
const CONTINUOUS = new Set<TapeMethod>(["update", "craftFrame", "trafficFrame", "othersFrame", "combatFrame"]);
/** the game's own sounds among the cues (engine.ts `play`): the rest — the flight computer's beeps, the interface's clicks — out; « boom »
 *  taped as the `boomAt` it calls (taped twice, it boomed twice) */
export const FILM_CUES = new Set(["transonic", "crash"]);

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

  /** A step made by the film (`__bh.film.frame`): `take` — a frame the director captures (false: a pre-roll's, played unseen). */
  stepped(take: boolean) {
    this.armed = take;
  }

  /** The loop's pass begins (main.ts): the frame stepped since the last pass is taped by this one, nothing else is. */
  pass() {
    this.open = this.armed ? this.taken++ : -1;
    this.armed = false;
  }

  /** A radio line said now: kept with the frame taped now, else the next one captured. */
  voice(v: Omit<TapeVoice, "f">) {
    this.voices.push({ f: this.open >= 0 ? this.open : this.taken, ...v });
  }

  /** A call into the engine — taped if the pass tapes and the call is a film's; the arguments copied as they are now. */
  rec(m: TapeMethod, a: unknown[]) {
    if (this.open < 0) return;
    if (m === "play" && !FILM_CUES.has(String(a[0]))) return;
    // (the gun heard, its missile warning not: an alert)
    const args = m === "combatFrame" ? [a[0], false] : a;
    let copy: unknown[];
    try {
      copy = structuredClone(args);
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

/** The mix a film's sound is rendered with: the player's engines and ambience, nothing else. */
export interface FilmMix {
  master: number;
  engines: number;
  ambience: number;
}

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
    case "combatFrame":
      return e.combatFrame(a[0], a[1]);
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

/** The film's sound: the tape played back on a fresh engine in an OfflineAudioContext, `frames` frames long at `fps`. */
export async function renderTape(
  tape: FilmTape,
  o: { fps: number; frames: number; mix: FilmMix; sampleRate?: number; make: (ctx: BaseAudioContext) => SoundEngine },
): Promise<AudioBuffer> {
  const sampleRate = o.sampleRate ?? 48000;
  const length = Math.max(1, Math.ceil((o.frames / o.fps) * sampleRate));
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length, sampleRate });
  const e = o.make(ctx);
  e.setMix({ master: o.mix.master, engines: o.mix.engines, ambience: o.mix.ambience, beeps: 0, ui: 0, voice: 0, music: 0 }, true);
  await e.ready();
  const byFrame = tape.frames();
  const stops = tapeStops([...byFrame.keys()], o.fps, sampleRate);
  for (const [t, fs] of stops) {
    const play = () => {
      for (const f of fs) for (const r of byFrame.get(f)!) replay(e, r);
    };
    if (t <= 0) play();
    else
      void ctx.suspend(t).then(() => {
        play();
        void ctx.resume();
      });
  }
  const out = await ctx.startRendering();
  e.dispose();
  return out;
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
