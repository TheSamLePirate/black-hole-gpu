// The airport's radio in a promo film (VIDEOS-PROMO §10 — Sam, 4 Dec 2026: « garde les UI et le son et la radio (FR) »): the game's
// radio is said by the page's voices (Web Speech, Deepgram's Aura) in real time, which a film captured frame by frame cannot hear. The
// film tapes each line with its frame instead (audio/film-sound.ts `FilmTape.voices`, `__bh.film.radio()`); after the capture each
// line is said again here — the tower by its Aura voice (settings.radioVoiceFr's Agathe), each crew by its own voice kept for the whole
// film (Aura's Hector, the Mac's French voices) —, put through a radio's band (300–3 200 Hz, compressed, a little clipped, its hiss and
// its squelch's tail), and laid into the film's sound at its frame: one speaker at a time (the frequency is shared), the game's sound
// ducked under it.
//
// Deepgram's speech from the key in .env (DEEPGRAM_API_KEY — never written anywhere); without it, or refused, the Mac's `say`.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { voiceHash } from "../../../src/audio/voice";

/** a line of the radio taped with its frame (src/audio/film-sound.ts TapeVoice) */
export interface RadioLine {
  f: number;
  who: "tower" | "pilot";
  text: string;
  lang: "fr" | "en";
  id: string;
}

export type RadioVoice = { kind: "aura"; model: string } | { kind: "say"; voice: string; rate?: number };

/** the tower's voices (the game's radio voices by default: settings.radioVoiceFr / radioVoiceEn) */
const TOWER: Record<RadioLine["lang"], RadioVoice> = {
  fr: { kind: "aura", model: "aura-2-agathe-fr" },
  en: { kind: "aura", model: "aura-2-athena-en" },
};

/** the crews' voices, one per movement (its id hashed): Aura's and the Mac's */
const CREWS: Record<RadioLine["lang"], RadioVoice[]> = {
  fr: [
    { kind: "aura", model: "aura-2-hector-fr" },
    { kind: "say", voice: "Thomas", rate: 205 },
    { kind: "say", voice: "Jacques", rate: 200 },
    { kind: "say", voice: "Eddy (Français (France))", rate: 200 },
    { kind: "say", voice: "Flo (Français (France))", rate: 200 },
    { kind: "say", voice: "Rocko (Français (France))", rate: 195 },
  ],
  en: [
    { kind: "aura", model: "aura-2-apollo-en" },
    { kind: "aura", model: "aura-2-arcas-en" },
    { kind: "aura", model: "aura-2-draco-en" },
    { kind: "aura", model: "aura-2-callista-en" },
    { kind: "aura", model: "aura-2-atlas-en" },
  ],
};

// (the game's own: a crew's voice in the game and in its film drawn by the same number — FNV's bits mixed, its low ones alone gave two
// voices to eight crews)
const hash = voiceHash;

/** a line's voice: the tower's, or its crew's (the same for every line of one movement) */
export function voiceFor(l: Pick<RadioLine, "who" | "lang" | "id">): RadioVoice {
  if (l.who === "tower") return TOWER[l.lang];
  const pool = CREWS[l.lang];
  return pool[hash(l.id) % pool.length]!;
}

/** when each line is heard [s]: at its frame, or once the one before it (and a breath) is over — one speaker at a time; those that would
 *  begin after the film's end left out */
export function schedule(lines: readonly RadioLine[], durations: readonly number[], fps: number, filmS: number, gapS = 0.35) {
  const out: { i: number; at: number }[] = [];
  let free = 0;
  for (let i = 0; i < lines.length; i++) {
    const at = Math.max(lines[i]!.f / fps, free);
    if (at > filmS - 0.5) continue;
    out.push({ i, at });
    free = at + (durations[i] ?? 0) + gapS;
  }
  return out;
}

async function aura(model: string, text: string, file: string): Promise<boolean> {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return false;
  try {
    const r = await fetch(`https://api.deepgram.com/v1/speak?model=${model}&encoding=linear16&sample_rate=24000&container=wav`, {
      method: "POST",
      headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) return false;
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    return true;
  } catch {
    return false;
  }
}

function sayMac(voice: string, rate: number, text: string, file: string): boolean {
  const r = Bun.spawnSync(["say", "-v", voice, "-r", String(rate), "--file-format=WAVE", "--data-format=LEI16@24000", "-o", file, text]);
  return r.exitCode === 0;
}

function seconds(ff: string, file: string): number {
  const r = Bun.spawnSync([ff.replace(/ffmpeg$/, "ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Number(r.stdout.toString().trim()) || 0;
}

/** A line said and put through the radio: the band, the compression, a little clipping, the hiss under it, the squelch's tail — mono
 *  48 kHz. Its voice used (the Mac's when Aura's could not be had) and its length [s]. */
export async function radioLine(ff: string, l: RadioLine, dir: string, k: number) {
  const raw = join(dir, `l${String(k).padStart(3, "0")}-raw.wav`);
  const out = join(dir, `l${String(k).padStart(3, "0")}.wav`);
  let v = voiceFor(l);
  let ok = v.kind === "aura" ? await aura(v.model, l.text, raw) : sayMac(v.voice, v.rate ?? 200, l.text, raw);
  if (!ok && v.kind === "aura") {
    v =
      l.lang === "fr" ? { kind: "say", voice: l.who === "tower" ? "Flo (Français (France))" : "Thomas" } : { kind: "say", voice: "Daniel" };
    ok = sayMac(v.voice, 200, l.text, raw);
  }
  if (!ok) return null;
  const d = seconds(ff, raw);
  // (the key's click: 60 ms of hiss before the words; the squelch's tail: 180 ms after them)
  const len = (d + 0.24).toFixed(3);
  const r = Bun.spawnSync([
    ff,
    "-y",
    "-loglevel",
    "error",
    "-i",
    raw,
    "-f",
    "lavfi",
    "-i",
    `anoisesrc=color=white:amplitude=0.05:sample_rate=48000:duration=${len}`,
    "-filter_complex",
    "[0]aresample=48000,aformat=channel_layouts=mono,adelay=60,highpass=f=320,highpass=f=320,lowpass=f=3200,lowpass=f=3200," +
      "acompressor=threshold=0.08:ratio=8:attack=3:release=80:makeup=3,asoftclip=type=tanh,volume=0.9,apad=whole_dur=" +
      `${len}[v];[1]highpass=f=600,lowpass=f=4200,volume=0.55,afade=t=out:st=${(d + 0.12).toFixed(3)}:d=0.12[n];` +
      "[v][n]amix=inputs=2:duration=first:normalize=0",
    "-ac",
    "1",
    out,
  ]);
  if (r.exitCode !== 0) return null;
  return { file: out, seconds: d + 0.24, voice: v.kind === "aura" ? v.model : `say:${v.voice}` };
}

/** Lines already made laid over a film's sound, ducked under them: as long as that sound (the voices' key padded: the compressor ends with
 *  its shortest input, and a film lost its sound after the last line said — « ATLANTIS », 25 s of it, 27 Dec 2026). */
export function layRadio(ff: string, wav: string, lines: readonly { file: string; at: number }[], out: string) {
  const delays = lines.map((l, j) => `[${j + 1}]adelay=${Math.round(l.at * 1000)}:all=1[r${j}]`).join(";");
  const bus = `${lines.map((_, j) => `[r${j}]`).join("")}amix=inputs=${lines.length}:normalize=0:duration=longest,aformat=channel_layouts=stereo,volume=1.4,asplit=2[rs][rm];[rs]apad[rk]`;
  const r = Bun.spawnSync([
    ff,
    "-y",
    "-loglevel",
    "error",
    "-i",
    wav,
    ...lines.flatMap((l) => ["-i", l.file]),
    "-filter_complex",
    `${delays};${bus};[0]aformat=channel_layouts=stereo[g];[g][rk]sidechaincompress=threshold=0.03:ratio=5:attack=30:release=500[gd];` +
      "[gd][rm]amix=inputs=2:normalize=0:duration=first",
    "-ar",
    "48000",
    out,
  ]);
  return r.exitCode === 0 ? null : r.stderr.toString().slice(0, 300);
}

/** The film's sound with its radio: each line said, scheduled at its frame, mixed over the game's (ducked under the voices). The WAV
 *  written and what was said, at what time, by which voice. */
export async function mixRadio(
  ff: string,
  wav: string,
  lines: readonly RadioLine[],
  fps: number,
  filmS: number,
  dir: string,
  log: (s: string) => void = () => {},
) {
  const work = join(dir, "radio");
  mkdirSync(work, { recursive: true });
  const made: ({ file: string; seconds: number; voice: string } | null)[] = [];
  for (let k = 0; k < lines.length; k++) made.push(await radioLine(ff, lines[k]!, work, k));
  const plan = schedule(
    lines,
    made.map((m) => m?.seconds ?? 0),
    fps,
    filmS,
  ).filter((p) => made[p.i]);
  const said = plan.map((p) => ({ at: Math.round(p.at * 100) / 100, ...lines[p.i]!, voice: made[p.i]!.voice }));
  writeFileSync(join(dir, "radio.json"), `${JSON.stringify({ fps, lines, said }, null, 1)}\n`);
  if (!plan.length) return { wav, said };
  const out = join(dir, "film-radio.wav");
  const lost = layRadio(
    ff,
    wav,
    plan.map((p) => ({ file: made[p.i]!.file, at: p.at })),
    out,
  );
  if (lost != null) {
    log(`🎬 ⚠ the radio not mixed: ${lost}`);
    return { wav, said };
  }
  log(`🎬 radio: ${said.length} of ${lines.length} lines said (${[...new Set(said.map((s) => s.voice))].join(", ")})`);
  return { wav: out, said };
}
