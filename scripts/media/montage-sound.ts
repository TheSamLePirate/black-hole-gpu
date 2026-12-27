// A documentary's sound (docs/PLAN-VIDEOS-PROMO.md, « Le film de la navette », 27 Dec 2026), for this-is-earth-montage.ts: under each shot the
// game's own sound taped with it (its film.wav), crossfaded with the picture; the game's music (scripts/render-music.ts, one WAV a theme), each
// cue from a shot to another at its own level; the radio's lines (tests/e2e/lib/radio-voices.ts: said, put through a radio's band), the rest
// ducked under them. One 48 kHz stereo WAV, −16 LUFS, no true peak over −1.5 dB.
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { $ } from "bun";
import { mixRadio, type RadioLine } from "../../tests/e2e/lib/radio-voices";

export interface FilmSound {
  /** a theme (src/audio/music/themes.ts id) from a shot's start (+ `in` [s]) to another's end, its level [dB], where it begins in the theme [s] */
  music: { theme: string; from: string; to: string; db: number; in?: number; at?: number; fadeIn?: number; fadeOut?: number }[];
  /** the radio: a shot, how long after its start [s], who (a voice's id: radio-voices.ts CREWS), what */
  radio: { shot: string; at: number; id: string; text: string }[];
  /** the game's sound under a shot, its level [dB] (0) */
  game?: Record<string, number>;
}
/** a shot on the cut: its film's sound, where it begins in it, where on the cut, how long, its fades in and out [s] */
export interface SoundShot {
  name: string;
  wav: string;
  from: number;
  at: number;
  s: number;
  fadeIn: number;
  fadeOut: number;
}

export async function filmSound(o: { sound: FilmSound; shots: SoundShot[]; total: number; fps: number; out: string; music: string }) {
  mkdirSync(o.out, { recursive: true });
  const at = (name: string) => {
    const s = o.shots.find((x) => x.name === name);
    if (!s) throw Error(`sound: no shot « ${name} » in the cut`);
    return s;
  };
  const inputs: string[] = [];
  const g: string[] = [];
  let k = 0;
  const place = (chain: string, start: number) => {
    g.push(`[${k}:a]${chain},adelay=${Math.round(start * 1000)}:all=1[a${k}]`);
    k++;
  };
  for (const s of o.shots) {
    if (!existsSync(s.wav)) throw Error(`${s.wav}: no sound taped with « ${s.name} »`);
    inputs.push("-i", s.wav);
    const db = o.sound.game?.[s.name] ?? 0;
    place(
      `aformat=sample_rates=48000:channel_layouts=stereo,atrim=${s.from.toFixed(3)}:${(s.from + s.s).toFixed(3)},asetpts=PTS-STARTPTS,volume=${db}dB,` +
        `afade=t=in:d=${s.fadeIn.toFixed(2)},afade=t=out:st=${(s.s - s.fadeOut).toFixed(3)}:d=${s.fadeOut.toFixed(2)}`,
      s.at,
    );
  }
  for (const m of o.sound.music) {
    const a = at(m.from),
      b = at(m.to);
    const start = a.at + (m.in ?? 0);
    const len = b.at + b.s - start + (m.fadeOut ?? 2);
    const wav = join(o.music, `${m.theme}.wav`);
    if (!existsSync(wav)) throw Error(`${wav}: rendered by bun scripts/render-music.ts ${o.music} --secs 90 --only ${m.theme}`);
    inputs.push("-stream_loop", "-1", "-i", wav);
    place(
      `aformat=sample_rates=48000:channel_layouts=stereo,atrim=${m.at ?? 0}:${((m.at ?? 0) + len).toFixed(3)},asetpts=PTS-STARTPTS,volume=${m.db}dB,` +
        `afade=t=in:d=${m.fadeIn ?? 2},afade=t=out:st=${Math.max(0, len - (m.fadeOut ?? 2) - 0.01).toFixed(3)}:d=${m.fadeOut ?? 2}`,
      start,
    );
  }
  g.push(
    `${Array.from({ length: k }, (_, i) => `[a${i}]`).join("")}amix=inputs=${k}:normalize=0:duration=longest,apad=whole_dur=${o.total.toFixed(3)},atrim=0:${o.total.toFixed(3)}[bed]`,
  );
  const graph = join(o.out, "sound.filter");
  await Bun.write(graph, g.join(";\n"));
  const bed = join(o.out, "bed.wav");
  await $`ffmpeg -v error -y ${inputs} -/filter_complex ${graph} -map [bed] -c:a pcm_f32le -ar 48000 ${bed}`;
  const lines: RadioLine[] = o.sound.radio
    .map((r) => ({ f: Math.round((at(r.shot).at + r.at) * o.fps), who: "pilot" as const, lang: "en" as const, id: r.id, text: r.text }))
    .sort((a, b) => a.f - b.f);
  const mixed = lines.length ? await mixRadio("ffmpeg", bed, lines, o.fps, o.total, o.out, console.log) : { wav: bed };
  const out = join(o.out, "sound.wav");
  await $`ffmpeg -v error -y -i ${mixed.wav} -af loudnorm=I=-16:TP=-1.5:LRA=14 -ar 48000 -c:a pcm_s16le ${out}`;
  return out;
}
