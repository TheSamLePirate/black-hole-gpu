// The sound of SOHO's film (soho-film.ts, soho-film-cut.ts): the narrator's lines at their place, the game's score (scripts/render-music.ts) and the
// launch's own sound taped with it ducked under them, the launch's count over the radio, and five sounds made here from what they stand for:
//   - « cloche »: the Sun's own oscillations — the solar five-minute modes, ν = 135.1 µHz × (n + l/2 + 1.45), their envelope about 3 100 µHz —, made 42 000
//     times faster to be heard (the game's making from published figures, not a recording);
//   - « telemetrie »: a stream of data, cut dead when it is lost; « battement »: a carrier heard a few seconds at each turn;
//   - « radar »: the pulse sent, and its echo ten seconds later — the light's way to L1 and back —, faint;
//   - « protons »: the ticks of a counter in the storm.
// One 48 kHz stereo WAV, −16 LUFS, no true peak over −1.5 dB.
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { radioLine } from "../../tests/e2e/lib/radio-voices";
import { FILM_SHOTS, type FilmShot, lineName } from "./soho-film";

const SR = 48_000;
export interface Placed {
  name: string;
  /** the film's shot it is, or is a part of, where in it [s]; its words */
  of: string;
  into: number;
  shot: FilmShot;
  /** on the cut [s] */
  at: number;
  s: number;
  /** its film's sound, where the shot begins in it [s] */
  wav: string | null;
  from: number;
  fadeIn: number;
  fadeOut: number;
}
/** the score: a theme from a shot's start (+ `in`) to another's end (− `out`), its level [dB], where in the theme it begins [s] */
export interface Cue {
  theme: string;
  from: string;
  to: string;
  db: number;
  in?: number;
  out?: number;
  at?: number;
  fadeIn?: number;
  fadeOut?: number;
}
export const SCORE: Cue[] = [
  { theme: "deep-space", from: "prologue-eclipse", to: "prologue-deux-ans", db: -9, in: 1, fadeIn: 5, fadeOut: 3 },
  { theme: "new-worlds", from: "naissance-toulouse", to: "naissance-questions", db: -13, fadeIn: 3, fadeOut: 3 },
  { theme: "millers-tide", from: "lancement-pas", to: "lancement-allumage", db: -13, out: 6, fadeIn: 3, fadeOut: 3 },
  { theme: "ascent", from: "lancement-castor", to: "lancement-ouverture", db: -10, at: 24, in: -4, fadeIn: 5, fadeOut: 3 },
  { theme: "orbit-drift", from: "lancement-attente", to: "lancement-adieu", db: -10, fadeIn: 2, fadeOut: 3 },
  { theme: "wormhole", from: "voyage-trajet", to: "voyage-halo", db: -14, fadeIn: 3, fadeOut: 3 },
  { theme: "event-horizon", from: "regards-golf-virgo", to: "regards-rotation", db: -13, fadeIn: 4, fadeOut: 3 },
  { theme: "event-horizon", from: "regards-lasco", to: "regards-gouteurs", db: -12, at: 60, fadeIn: 3, fadeOut: 4 },
  { theme: "docking", from: "perdue-routine", to: "perdue-vrille", db: -13, out: 7, fadeIn: 3, fadeOut: 0.4 },
  { theme: "millers-tide", from: "perdue-arecibo", to: "perdue-arecibo", db: -14, fadeIn: 3, fadeOut: 2, out: 5 },
  { theme: "endurance", from: "perdue-battement", to: "perdue-apres", db: -10, fadeIn: 4, fadeOut: 4 },
  { theme: "final-approach", from: "sans-gyro", to: "sans-roulis", db: -13, fadeIn: 3, fadeOut: 3 },
  { theme: "reentry", from: "tempete-eclair", to: "tempete-neige", db: -11, at: 8, fadeIn: 2, fadeOut: 4 },
  { theme: "new-worlds", from: "tempete-vigie", to: "tempete-aurore-sol", db: -10, at: 20, in: 4, fadeIn: 4, fadeOut: 4 },
  { theme: "deep-space", from: "cometes-mcnaught", to: "cometes-amateurs", db: -11, at: 30, fadeIn: 3, fadeOut: 3 },
  { theme: "event-horizon", from: "trente-cycle", to: "trente-tout", db: -9, at: 36, fadeIn: 3, fadeOut: 4 },
  { theme: "orbit-drift", from: "epilogue-visite", to: "epilogue-regarde", db: -8, at: 14, out: -21, fadeIn: 3, fadeOut: 20 },
];

const wavOf = (L: Float32Array, R: Float32Array) => {
  const b = Buffer.alloc(44 + L.length * 4);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + L.length * 4, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(L.length * 4, 40);
  for (let i = 0; i < L.length; i++) {
    b.writeInt16LE(Math.round(32767 * Math.max(-1, Math.min(1, L[i]!))), 44 + 4 * i);
    b.writeInt16LE(Math.round(32767 * Math.max(-1, Math.min(1, R[i]!))), 46 + 4 * i);
  }
  return b;
};
/** the same numbers each time */
const seeded = (s: number) => () => {
  s = (s * 1664525 + 1013904223) >>> 0;
  return s / 4294967296;
};
const made = (seconds: number, f: (t: number, i: number) => [number, number]) => {
  const n = Math.round(seconds * SR);
  const L = new Float32Array(n),
    R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [a, b] = f(i / SR, i);
    L[i] = a;
    R[i] = b;
  }
  return wavOf(L, R);
};
const soft = (t: number, s: number, a: number, b: number) => Math.min(1, Math.max(0, t / a)) * Math.min(1, Math.max(0, (s - t) / b));

/** The Sun's modes, sped up: their beating is the Sun's own */
export function sunBell(s: number) {
  const rnd = seeded(7);
  const M: { f: number; a: number; p: number; q: number }[] = [];
  for (let l = 0; l <= 3; l++)
    for (let n = 14; n <= 28; n++) {
      const nu = 135.1 * (n + l / 2 + 1.45) - l * (l + 1) * 1.5; // [µHz]
      M.push({
        f: nu * 1e-6 * 42_000,
        a: Math.exp(-(((nu - 3100) / 420) ** 2)) * [1, 1.2, 0.7, 0.2][l]!,
        p: 6.283 * rnd(),
        q: 6.283 * rnd(),
      });
    }
  const sum = M.reduce((x, m) => x + m.a, 0);
  return made(s, (t) => {
    let a = 0,
      b = 0;
    for (const m of M) {
      a += m.a * Math.sin(6.28318 * m.f * t + m.p);
      b += m.a * Math.sin(6.28318 * m.f * t + m.q);
    }
    const k = (2.2 * soft(t, s, 2.5, 3)) / sum;
    return [a * k, b * k];
  });
}
/** A stream of data: two tones a bit, a little hiss, dead at its end */
function telemetry(s: number) {
  const rnd = seeded(21);
  const bits = Array.from({ length: Math.ceil(s * 46) }, () => rnd() > 0.5);
  let ph = 0;
  return made(s, (t) => {
    ph += (6.28318 * (bits[Math.floor(t * 46)] ? 1180 : 890)) / SR;
    const x = 0.05 * Math.sin(ph) * Math.min(1, t / 2.5) + 0.006 * (rnd() - 0.5);
    return [x, x * 0.8];
  });
}
/** A carrier heard a few seconds at each turn */
function heartbeat(s: number) {
  const rnd = seeded(5);
  return made(s, (t) => {
    const k = Math.max(0, Math.sin((6.28318 * t) / 5.3 - 1.2)) ** 3;
    const x = 0.075 * k * Math.sin(6.28318 * 660 * t) + 0.02 * (0.35 + k) * (rnd() - 0.5);
    return [x, x];
  });
}
/** The radar's pulse, or its echo */
function pulse(echo: boolean) {
  const rnd = seeded(11);
  const s = echo ? 3 : 2.4;
  return made(s, (t) => {
    const e = Math.exp(-t * (echo ? 1.5 : 1.9)) * Math.min(1, t / 0.012);
    const x =
      e * Math.sin(6.28318 * (echo ? 523 : 523) * t) * (echo ? 0.16 : 0.3) + (echo ? 0.012 * (rnd() - 0.5) * soft(t, s, 0.4, 1) : 0);
    return [x, x];
  });
}
/** The protons on the counter: more and more */
function protons(s: number) {
  const rnd = seeded(33);
  let a = 0,
    b = 0;
  return made(s, (t) => {
    const rate = 14 + 260 * Math.min(1, t / (0.5 * s)) ** 2;
    if (rnd() < rate / SR) rnd() > 0.5 ? (a = 0.22 * (0.3 + rnd())) : (b = 0.22 * (0.3 + rnd())), 0;
    a *= -0.93;
    b *= -0.93;
    const k = soft(t, s, 0.5, 2);
    return [a * k, b * k];
  });
}

const run = (...a: string[]) => {
  const p = Bun.spawnSync(a);
  if (p.exitCode !== 0) throw Error(`${a[0]}: ${p.stderr.toString().slice(-500)}`);
};
export async function filmSound(o: { shots: Placed[]; score: Cue[]; total: number; out: string; voice: string; music: string }) {
  mkdirSync(o.out, { recursive: true });
  const of = (n: string) => o.shots.find((s) => s.name === n) ?? o.shots.find((s) => s.of === n);
  type Lay = { file: string; at: number; from?: number; s?: number; db: number; fadeIn?: number; fadeOut?: number; loop?: boolean };
  const bed: Lay[] = [];
  const words: Lay[] = [];
  for (const p of o.shots) {
    const { name, shot } = p;
    (shot.say ?? []).forEach(([t], i) => words.push({ file: join(o.voice, `${lineName(name, i)}.wav`), at: p.at + t, db: 0 }));
    // (the launch heard as it was filmed: the rest of the space is silent)
    if (p.wav && p.of.startsWith("lancement-") && shot.frame === "pad" && existsSync(p.wav))
      bed.push({
        file: p.wav,
        at: p.at,
        from: p.from,
        s: p.s,
        db: 3,
        fadeIn: Math.max(p.fadeIn, 0.02),
        fadeOut: Math.max(p.fadeOut, 0.02),
      });
  }
  for (const c of o.score) {
    const a = of(c.from);
    const b = of(c.to);
    if (!a || !b) continue;
    const at = Math.max(0, a.at + (c.in ?? 0));
    const s = b.at + b.s - (c.out ?? 0) - at + (c.out ? 0 : (c.fadeOut ?? 2) * 0.5);
    bed.push({
      file: join(o.music, `${c.theme}.wav`),
      at,
      from: c.at ?? 0,
      s,
      db: c.db,
      fadeIn: c.fadeIn ?? 2,
      fadeOut: c.fadeOut ?? 2,
      loop: true,
    });
  }
  const own = async (id: string, shot: string, t: number, db: number, make: () => Buffer) => {
    const p = of(shot);
    if (!p) return;
    const file = join(o.out, `${id}.wav`);
    await Bun.write(file, make());
    bed.push({ file, at: Math.max(0, p.at + t), db });
  };
  const len = (n: string) => of(n)?.s ?? 0;
  await own("cloche", "regards-mdi", 0.2, -11, () => sunBell(len("regards-mdi") + 6));
  const lostAt = (of("perdue-vrille")?.shot.say?.[1]?.[0] ?? 10) - 1.1;
  await own("telemetrie", "perdue-vrille", 0, -6, () => telemetry(lostAt));
  await own("battement", "perdue-battement", 0, -4, () => heartbeat(len("perdue-battement")));
  await own("echo", "perdue-echo", 1.9, -3, () => pulse(true));
  await own("emission", "perdue-echo", 1.9 - 10, -8, () => pulse(false));
  await own("protons", "tempete-neige", 0, -7, () => protons(len("tempete-neige")));
  // (under it all, the breath of a room: a film gone to digital silence is heard as a fault)
  const air = join(o.out, "souffle.wav");
  run(
    ...["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", `anoisesrc=color=brown:seed=3:r=${SR}:a=0.5:d=${o.total.toFixed(2)}`],
    ...["-af", "lowpass=f=420,highpass=f=40,volume=-34dB", "-ac", "2", air],
  );
  bed.push({ file: air, at: 0, s: o.total, db: 0, fadeIn: 2, fadeOut: 3 });
  // (the count: each figure on its second, then the words of NASA's commentator that night, in French — reconstituted)
  const ignition = of("lancement-allumage");
  if (ignition) {
    const dir = join(o.out, "compte");
    mkdirSync(dir, { recursive: true });
    const zero =
      ignition.at -
      ignition.into +
      (Date.parse("1995-12-02T08:08:00.859Z") - Date.parse(FILM_SHOTS.find((x) => x.name === "lancement-allumage")!.shot.at)) / 1e3;
    const said: [number, string][] = [
      ...["Dix.", "Neuf.", "Huit.", "Sept.", "Six.", "Cinq.", "Quatre.", "Trois.", "Deux.", "Un."].map((x, i): [number, string] => [
        i - 10,
        x,
      ]),
      [1.2, "Décollage de SOHO et de sa fusée Atlas, pour une mission internationale de physique solaire."],
    ];
    await Promise.all(
      said.map(async ([t, text], k) => {
        // (a part of the ignition: the figures said within it)
        if (zero + t < ignition.at + 0.2) return;
        const kept = join(dir, `l${String(k).padStart(3, "0")}.wav`);
        const l = existsSync(kept)
          ? { file: kept }
          : await radioLine("ffmpeg", { f: 0, who: "tower", lang: "fr", id: "nasa", text }, dir, k);
        if (l) words.push({ file: l.file, at: zero + t, db: 1 });
      }),
    );
  }
  const layer = async (list: Lay[], file: string) => {
    const inputs: string[] = [];
    // (each one's time counted again after its delay — asetpts —: else the mix loses the silence before the first of them, all that follows early)
    const g = list.map((l, k) => {
      if (!existsSync(l.file)) throw Error(`${l.file}: missing`);
      inputs.push(...(l.loop ? ["-stream_loop", "-1"] : []), "-i", l.file);
      const s = l.s;
      return (
        `[${k}:a]aformat=sample_rates=${SR}:channel_layouts=stereo${s ? `,atrim=${(l.from ?? 0).toFixed(3)}:${((l.from ?? 0) + s).toFixed(3)},asetpts=PTS-STARTPTS` : ""},volume=${l.db}dB` +
        `${l.fadeIn ? `,afade=t=in:d=${l.fadeIn.toFixed(2)}` : ""}${l.fadeOut && s ? `,afade=t=out:st=${Math.max(0, s - l.fadeOut).toFixed(3)}:d=${l.fadeOut.toFixed(2)}` : ""},adelay=${Math.round(l.at * 1000)}:all=1,asetpts=N/SR/TB[a${k}]`
      );
    });
    g.push(
      `${list.map((_, k) => `[a${k}]`).join("")}amix=inputs=${list.length}:normalize=0:duration=longest,apad=whole_dur=${o.total.toFixed(3)},atrim=0:${o.total.toFixed(3)}[m]`,
    );
    const graph = `${file}.filter`;
    await Bun.write(graph, g.join(";\n"));
    run("ffmpeg", "-v", "error", "-y", ...inputs, "-/filter_complex", graph, "-map", "[m]", "-c:a", "pcm_f32le", "-ar", String(SR), file);
    const made = Number(
      Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).stdout.toString(),
    );
    if (Math.abs(made - o.total) > 0.1) throw Error(`${file}: ${made} s, not ${o.total}`);
  };
  const W = join(o.out, "paroles.wav");
  const B = join(o.out, "fond.wav");
  await Promise.all([layer(words, W), layer(bed, B)]);
  const out = join(o.out, "sound.wav");
  const mix = join(o.out, "melange.wav");
  run(
    ...["ffmpeg", "-v", "error", "-y", "-i", B, "-i", W, "-filter_complex"],
    "[1]acompressor=threshold=0.12:ratio=2.5:attack=8:release=160:makeup=1.6,equalizer=f=180:t=q:w=1:g=-1.5,equalizer=f=3200:t=q:w=1.2:g=1.5,asplit=2[v][k];" +
      "[0][k]sidechaincompress=threshold=0.025:ratio=4:attack=60:release=900:knee=6[d];[d][v]amix=inputs=2:normalize=0:duration=first[m]",
    ...["-map", "[m]", "-ar", String(SR), "-c:a", "pcm_f32le", mix],
  );
  // (one gain for the whole film, measured on it, its peaks held: a level sought as it goes raised every silence, 29 Dec 2026)
  const heard = Bun.spawnSync(["ffmpeg", "-hide_banner", "-nostats", "-i", mix, "-af", "loudnorm=print_format=json", "-f", "null", "-"]);
  const lufs = Number(heard.stderr.toString().match(/"input_i" : "([-\d.]+)"/)?.[1]);
  if (!Number.isFinite(lufs)) throw Error("the mix's loudness: not measured");
  run(
    ...["ffmpeg", "-v", "error", "-y", "-i", mix, "-af"],
    `volume=${(-16 - lufs).toFixed(2)}dB,aresample=${4 * SR},alimiter=limit=0.8:attack=4:release=80:level=false,aresample=${SR}`,
    ...["-c:a", "pcm_s16le", out],
  );
  return out;
}
