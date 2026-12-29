// The cut of « KERR — Le bord de mer » (mer-film.ts): its shots from the filming's folders (promo-mer.e2e.test.ts), cut on the bars of the game's own
// score, a place's name now and then, the closing cards, its sound — the score, the helicopter as it was filmed, the surf made here. Two masters: HDR10
// (HEVC Main 10, PQ, BT.2020) and SDR (H.264), made from it (film-lut.ts).
//   bun scripts/media/mer-film-cut.ts --out <dir> --music <dir of the themes' wav> [--sdr | --hdr] [--draft] [--cards | --cards-made] <folder>…
//   (a shot is taken in the first folder that has it — the retakes first; --draft: the shots not filmed yet left out; --cards: the titles' pictures alone,
//   made where ImageMagick is; --cards-made: those in <out>/cards taken as they are)
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { x265Hdr10Params } from "../../src/hdr10";
import { lutFile, writeLuts } from "./film-lut";
import { mendFilter, oddFramesOf } from "./film-mend";
import { BAR, EDIT, FADE_F, HEAD_F } from "./mer-film";

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const value = (f: string) => (args.includes(f) ? args[args.indexOf(f) + 1]! : null);
const OUT = resolve(value("--out") ?? "remote-results/film-mer");
const MUSIC = value("--music") ?? `${process.env.HOME}/Documents/DEV/soho-data/film/musique`;
const VALUED = new Set(["--out", "--music"]);
const SOURCES = args.filter((a, i) => !a.startsWith("--") && !VALUED.has(args[i - 1] ?? "")).map((d) => resolve(d));
const DRAFT = flag("--draft");
const FPS = 24,
  SR = 48_000;
const CARDS = join(OUT, "cards"),
  SOUND = join(OUT, "sound");
for (const d of [OUT, CARDS, SOUND]) mkdirSync(d, { recursive: true });
const run = async (cmd: string[]) => {
  const p = Bun.spawn(cmd, { stdout: "ignore", stderr: "pipe" });
  const err = await new Response(p.stderr).text();
  if ((await p.exited) !== 0) throw Error(`${cmd[0]}: ${err.slice(-900)}`);
  return err;
};

// ---- the titles
const white = (kind: string, k = 1) => {
  const g = Math.round((kind === "hdr" ? 150 : 255) * k);
  return `rgb(${g},${g},${g})`;
};
const text = (font: string, size: number, kern: number, fill: string, grav: string, at: string, x: string) => [
  ...["-gravity", grav, "-font", font, "-pointsize", String(size), "-kerning", String(kern), "-fill", fill, "-annotate", at, x],
];
const CREDITS = [
  "Toutes les images sont rendues par le moteur du jeu KERR, en WebGPU · hélicoptères pilotés par leur autopilote",
  "La mer de près : Overclock.js (licence MIT)",
  "Relief, images et fonds marins : IGN · Copernicus Sentinel-2 (ESA WorldCover, EOX) · EMODnet · NOAA · © OpenStreetMap contributors (ODbL)",
  "Hélicoptères : FlightGear EC145 et EC130 (GNU GPL v2), modifiés",
  "Musique : la partition du jeu",
];
const LAST = [
  { id: "kerr", at: 1.2, s: 5.2 },
  { id: "credits", at: 6.9, s: 5.6 },
];
if (!flag("--cards-made")) {
  const shade = (x: string) => ["(", "mpr:words", "-background", "black", "-shadow", x, ")"];
  const drawn = (file: string, layers: string[]) =>
    run([
      ...["magick", "-size", "1920x1080", "xc:none", ...layers, "-write", "mpr:words", "+delete"],
      ...[...shade("90x22+0+2"), ...shade("80x5+0+2"), "mpr:words", "-background", "none", "-layers", "merge", "+repage"],
      ...["-gravity", "Center", "-extent", "1920x1080", file],
    ]);
  for (const k of ["sdr", "hdr"]) {
    const f = (x: string) => join(CARDS, `${k}-${x}.png`);
    await Promise.all([
      drawn(f("titre"), [
        ...text("Avenir-Light", 176, 92, white(k), "Center", "-8-150", "KERR"),
        ...text("Avenir-Next-Regular", 34, 12, white(k, 0.9), "Center", "+0-24", "Le bord de mer"),
      ]),
      drawn(f("kerr"), [
        ...text("Avenir-Light", 112, 20, white(k), "Center", "+0-40", "Do you KERR ?"),
        ...text("Avenir-Next-Regular", 30, 7, white(k, 0.76), "Center", "+0+70", "samlepirate.org"),
        ...text("Avenir-Next-Regular", 24, 5, white(k, 0.6), "Center", "+0+122", "par SamLePirate"),
      ]),
      drawn(f("credits"), [
        "-interline-spacing",
        "16",
        ...text("Avenir-Next-Regular", 23, 0.4, white(k, 0.8), "Center", "+0+0", CREDITS.join("\n")),
      ]),
      ...EDIT.filter((e) => e.cap).map((e) =>
        drawn(f(`cap-${e.name}`), [
          ...text("Avenir-Next-Demi-Bold", 40, 5, white(k), "SouthWest", "+112+138", e.cap![0]),
          ...text("Avenir-Next-Regular", 26, 2, white(k, 0.92), "SouthWest", "+114+98", e.cap![1]),
        ]),
      ),
    ]);
  }
}
if (flag("--cards")) process.exit(0);

// ---- the shots, where they are, and when: on the bars of each theme
interface Cut {
  name: string;
  dir: string;
  /** its first frame in its folder's film, from 0 */
  a: number;
  /** its place on the cut, its length without its passages [frames] */
  at: number;
  n: number;
  fade: boolean;
  before: boolean;
  /** the shot before going on */
  on: boolean;
  part: keyof typeof BAR;
  surf: number;
  lift: number;
  mend: string;
}
const srcs = await Promise.all(
  SOURCES.map(async (dir) => {
    const film = join(dir, existsSync(join(dir, "film-sdr-apercu.mp4")) ? "film-sdr-apercu.mp4" : "film.mp4");
    const shots = (await Bun.file(join(dir, "shots.json")).json()).shots as { name: string; frames: number[] }[];
    const seen = existsSync(join(dir, "odd.json")) ? ((await Bun.file(join(dir, "odd.json")).json()) as number[]) : [];
    const heads = new Set(shots.flatMap((x) => Array.from({ length: HEAD_F }, (_, k) => x.frames[0]! - 1 + k)));
    const odd = [...new Set([...(await oddFramesOf(film)), ...seen])].filter((n) => !heads.has(n)).sort((x, y) => x - y);
    if (odd.length) console.log(`${dir.split("/").pop()}: frames mended ${odd.join(", ")} (from 0)`);
    const cuts = await Bun.file(join(dir, "cuts.json")).json();
    return { dir, shots, mend: mendFilter(odd, FPS), peak: (cuts.render?.hdr?.peakNits as number) ?? 1000 };
  }),
);
const LEAD = 26, // the black before the first
  GAP = 20; // between the two themes
const cut: Cut[] = [];
const starts: Record<string, number> = {};
{
  let part = "",
    origin = LEAD,
    bars = 0;
  for (const e of EDIT) {
    const src = srcs.find((s) => s.shots.some((x) => x.name === e.name));
    if (!src) {
      if (!DRAFT) throw Error(`${e.name}: in no folder`);
      console.log(`(left out: ${e.name})`);
      continue;
    }
    const last = cut.at(-1);
    if (e.part !== part) {
      origin = last ? last.at + last.n + (e.on ? 0 : GAP) : LEAD;
      part = e.part;
      bars = 0;
      starts[part] = origin;
    }
    const at = origin + Math.round(bars * BAR[e.part] * FPS);
    bars += e.bars;
    const n = origin + Math.round(bars * BAR[e.part] * FPS) - at;
    const f = src.shots.find((x) => x.name === e.name)!.frames;
    const before = !!last?.fade && last.part === e.part;
    // (the shot before going on: from where it left off)
    const into = e.on && last ? last.a + (last.before ? FADE_F / 2 : 0) + last.n - (f[0]! - 1 + HEAD_F) : 0;
    const have = f[2]! - f[0]! + 1 - HEAD_F - into;
    if (have < n + (e.fade ? FADE_F / 2 : 0) + (before ? FADE_F / 2 : 0)) console.log(`! ${e.name}: ${have} frames filmed for ${n}`);
    cut.push({
      name: e.name,
      dir: src.dir,
      on: !!e.on,
      a: f[0]! - 1 + HEAD_F + into,
      at,
      n,
      fade: !!e.fade,
      before,
      part: e.part,
      surf: e.surf,
      lift: e.lift ?? 1,
      mend: src.mend,
    });
  }
}
const end = cut.at(-1)!.at + cut.at(-1)!.n;
const TOTAL = end + Math.round(13 * FPS);
const sec = (f: number) => (f / FPS).toFixed(4);
console.log(`${cut.length} shots, ${Math.floor(TOTAL / FPS / 60)} min ${((TOTAL / FPS) % 60).toFixed(1)} s`);

// ---- the sound: the score, the helicopter filmed, the surf
const wav = (L: Float32Array, R: Float32Array) => {
  const b = Buffer.alloc(44 + L.length * 4);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + L.length * 4, 4);
  b.write("WAVEfmt ", 8);
  for (const [at, v] of [
    [16, 16],
    [24, SR],
    [28, SR * 4],
    [40, L.length * 4],
  ] as const)
    b.writeUInt32LE(v, at);
  for (const [at, v] of [
    [20, 1],
    [22, 2],
    [32, 4],
    [34, 16],
  ] as const)
    b.writeUInt16LE(v, at);
  b.write("data", 36);
  for (let i = 0; i < L.length; i++) {
    b.writeInt16LE(Math.round(32767 * Math.max(-1, Math.min(1, L[i]!))), 44 + 4 * i);
    b.writeInt16LE(Math.round(32767 * Math.max(-1, Math.min(1, R[i]!))), 46 + 4 * i);
  }
  return b;
};
/** The sea on a shore, over the film's length: a low bed that breathes, and breakers one after the other — each a rumble that swells, breaks white,
 *  then hisses away over the sand —, from one side or the other. How near it is follows the shots. */
function surf(): Buffer {
  const n = Math.round((TOTAL / FPS) * SR);
  const L = new Float32Array(n),
    R = new Float32Array(n);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const level = new Float32Array(n);
  {
    let v = 0;
    const want = (i: number) => {
      const f = (i / SR) * FPS;
      const c = cut.findLast((x) => x.at <= f);
      return c && f < end + 30 ? c.surf : 0;
    };
    const k = 1 - Math.exp(-1 / (0.35 * SR));
    for (let i = 0; i < n; i++) {
      v += (want(i) - v) * k;
      level[i] = v;
    }
  }
  const waves: { at: number; s: number; pan: number; g: number }[] = [];
  for (let t = -3; t < TOTAL / FPS; t += 3.1 + 3.2 * rnd()) waves.push({ at: t, s: 5 + 3 * rnd(), pan: rnd(), g: 0.6 + 0.5 * rnd() });
  const st = [0, 1].map(() => ({ low: 0, mid: 0, hi: 0, b: 0 }));
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let rumble = 0.16 + 0.05 * Math.sin(t * 0.7),
      whiteL = 0.05,
      whiteR = 0.05,
      hiss = 0.03;
    for (const w of waves) {
      const u = (t - w.at) / w.s;
      if (u < 0 || u > 1) continue;
      const rise = Math.min(1, u / 0.3) ** 2,
        fall = u < 0.3 ? 1 : Math.exp(-(u - 0.3) * 6);
      rumble += 0.5 * w.g * rise * fall;
      const crash = u < 0.26 ? 0 : Math.min(1, (u - 0.26) / 0.05) * Math.exp(-(u - 0.26) * 7) * w.g;
      whiteL += crash * (1 - 0.6 * w.pan);
      whiteR += crash * (0.4 + 0.6 * w.pan);
      hiss += u < 0.34 ? 0 : 0.35 * w.g * Math.sin(Math.min(1, (u - 0.34) / 0.66) * Math.PI) ** 1.5 * (1 - u * 0.5);
    }
    for (const [c, s] of st.entries()) {
      const x = rnd() * 2 - 1;
      s.low += (x - s.low) * 0.012;
      s.b += (s.low - s.b) * 0.03;
      s.mid += (x - s.mid) * 0.11;
      s.hi += (x - s.hi) * 0.55;
      const y = s.b * 9 * rumble + (s.mid - s.low) * 1.5 * (c ? whiteR : whiteL) + (x - s.hi) * 0.5 * hiss + (s.hi - s.mid) * 0.22 * hiss;
      (c ? R : L)[i] = y * 0.8 * level[i]!;
    }
  }
  return wav(L, R);
}
await Bun.write(join(SOUND, "vagues.wav"), surf());
interface Lay {
  file: string;
  at: number;
  from: number;
  s: number;
  db: number;
  in: number;
  out: number;
  fx?: string;
}
const lays: Lay[] = [{ file: join(SOUND, "vagues.wav"), at: 0, from: 0, s: TOTAL / FPS, db: -5, in: 1, out: 3 }];
for (const [part, theme, db] of [
  ["jour", "new-worlds", -3],
  ["soir", "final-approach", -3],
] as const) {
  if (starts[part] === undefined) continue;
  const at = starts[part] / FPS,
    list = cut.filter((c) => c.part === part),
    s = (list.at(-1)!.at + list.at(-1)!.n) / FPS - at + (part === "soir" ? 11 : 0.6);
  lays.push({ file: join(MUSIC, `${theme}.wav`), at, from: 0, s, db, in: 0.05, out: part === "soir" ? 9 : 2.2 });
}
for (const c of cut) {
  const file = join(c.dir, "film.wav");
  if (existsSync(file)) lays.push({ file, at: c.at / FPS, from: c.a / FPS, s: c.n / FPS, db: -9, in: 0.35, out: 0.35 });
}
{
  const inputs = lays.flatMap((l) => ["-i", l.file]);
  const g = lays.map(
    (l, k) =>
      `[${k}:a]aformat=sample_rates=${SR}:channel_layouts=stereo,atrim=${l.from.toFixed(3)}:${(l.from + l.s).toFixed(3)},asetpts=PTS-STARTPTS,volume=${l.db}dB,afade=t=in:d=${l.in},afade=t=out:st=${Math.max(0, l.s - l.out).toFixed(3)}:d=${l.out},adelay=${Math.round(l.at * 1000)}:all=1,asetpts=N/SR/TB[a${k}]`,
  );
  g.push(
    `${lays.map((_, k) => `[a${k}]`).join("")}amix=inputs=${lays.length}:normalize=0:duration=longest,apad=whole_dur=${sec(TOTAL)},atrim=0:${sec(TOTAL)}[m]`,
  );
  await Bun.write(join(SOUND, "graph.txt"), g.join(";\n"));
  const mix = join(SOUND, "melange.wav");
  await run([
    "ffmpeg",
    "-v",
    "error",
    "-y",
    ...inputs,
    "-/filter_complex",
    join(SOUND, "graph.txt"),
    "-map",
    "[m]",
    "-c:a",
    "pcm_f32le",
    mix,
  ]);
  const heard = await run(["ffmpeg", "-hide_banner", "-nostats", "-i", mix, "-af", "loudnorm=print_format=json", "-f", "null", "-"]);
  const lufs = Number(heard.match(/"input_i" : "([-\d.]+)"/)?.[1]);
  if (!Number.isFinite(lufs)) throw Error("the mix's loudness: not measured");
  await run([
    ...["ffmpeg", "-v", "error", "-y", "-i", mix, "-af"],
    `volume=${(-16 - lufs).toFixed(2)}dB,aresample=${4 * SR},alimiter=limit=0.8:attack=4:release=80:level=false,aresample=${SR}`,
    ...["-c:a", "pcm_s16le", join(SOUND, "sound.wav")],
  ]);
}
if (flag("--sound")) process.exit(0);

// ---- the picture
await writeLuts(CARDS, [...new Set(cut.map((c) => c.lift))]);
const hdrThere = cut.every((c) => existsSync(join(c.dir, "film-hdr.mp4")));
for (const kind of flag("--sdr") ? ["sdr"] : flag("--hdr") ? ["hdr"] : hdrThere ? ["sdr", "hdr"] : ["sdr"]) {
  const pix = kind === "hdr" ? "yuv420p10le" : "yuv420p";
  const inputs: string[] = [];
  const g: string[] = [];
  const put = (f: string, more: string[] = []) => inputs.push(...more, "-i", f);
  let k = 0;
  cut.forEach((c, i) => {
    const film = join(c.dir, hdrThere ? "film-hdr.mp4" : "film.mp4");
    put(film);
    const pre = c.before ? FADE_F / 2 : 0,
      post = c.fade ? FADE_F / 2 : 0;
    const lit = !hdrThere
      ? ""
      : kind === "sdr"
        ? `scale=in_color_matrix=bt2020:in_range=tv:out_range=pc,format=gbrp16le,lut3d=file='${lutFile(CARDS, "sdr", c.lift)}':interp=tetrahedral,scale=out_color_matrix=bt709:out_range=tv,`
        : c.lift === 1
          ? ""
          : `scale=in_color_matrix=bt2020:in_range=tv:out_range=pc,format=gbrp16le,lut3d=file='${lutFile(CARDS, "hdr", c.lift)}':interp=tetrahedral,scale=out_color_matrix=bt2020:out_range=tv,`;
    // (its first frame held if it was filmed short)
    g.push(
      `[${k++}:v]${c.mend ? `${c.mend},` : ""}trim=start_frame=${c.a}:end_frame=${c.a + pre + c.n + post},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=2,trim=end_frame=${pre + c.n + post},setpts=PTS-STARTPTS,${lit}scale=1920:1080:flags=lanczos,setsar=1,format=${pix},settb=1/${FPS}[s${i}]`,
    );
  });
  // the parts: shots joined by cuts and passages, black before, between and after
  let last = "",
    n = 0;
  const join2 = (name: string, len: number, fade: boolean) => {
    if (!last) {
      last = name;
      n = len;
      return;
    }
    const o = `j${g.length}`;
    g.push(
      fade
        ? `[${last}][${name}]xfade=transition=fade:duration=${sec(FADE_F)}:offset=${sec(n - FADE_F)},settb=1/${FPS}[${o}]`
        : `[${last}][${name}]concat=n=2:v=1:a=0,settb=1/${FPS}[${o}]`,
    );
    last = o;
    n += len - (fade ? FADE_F : 0);
  };
  const black = (len: number) => {
    const o = `b${g.length}`;
    g.push(`color=c=black:s=1920x1080:r=${FPS}:d=${sec(len)},format=${pix},setsar=1,settb=1/${FPS}[${o}]`);
    join2(o, len, false);
  };
  black(LEAD);
  cut.forEach((c, i) => {
    const pre = c.before ? FADE_F / 2 : 0,
      post = c.fade ? FADE_F / 2 : 0,
      len = pre + c.n + post;
    const opens = !c.on && (!cut[i - 1] || cut[i - 1]!.part !== c.part),
      closes = !cut[i + 1]?.on && (!cut[i + 1] || cut[i + 1]!.part !== c.part);
    let name = `s${i}`;
    if (opens || closes) {
      const o = `f${i}`,
        outF = cut[i + 1] ? 22 : 60;
      g.push(
        `[${name}]${[opens ? `fade=t=in:s=0:n=${i ? 20 : 44}` : "", closes ? `fade=t=out:s=${len - outF}:n=${outF}` : ""].filter(Boolean).join(",")}[${o}]`,
      );
      name = o;
    }
    join2(name, len, c.before);
    if (closes) black(cut[i + 1] ? GAP : TOTAL - end);
  });
  if (n !== TOTAL) throw Error(`the picture: ${n} frames, not ${TOTAL}`);
  const over = (png: string, at: number, s: number, f = 0.8) => {
    put(join(CARDS, `${kind}-${png}.png`), ["-loop", "1", "-framerate", String(FPS), "-t", s.toFixed(3)]);
    const o = `o${g.length}`;
    g.push(
      `[${k++}:v]format=rgba,fade=t=in:st=0:d=${f}:alpha=1,fade=t=out:st=${(s - f).toFixed(3)}:d=${f}:alpha=1,setpts=PTS-STARTPTS+${at.toFixed(4)}/TB[c${o}];[${last}][c${o}]overlay=eof_action=pass:format=auto[${o}]`,
    );
    last = o;
  };
  const first = cut[0]!;
  over("titre", first.at / FPS + 2.4, first.n / FPS - 2.9, 1.3);
  for (const c of cut)
    if (EDIT.find((e) => e.name === c.name)?.cap) over(`cap-${c.name}`, c.at / FPS + 0.7, Math.min(3.8, c.n / FPS - 1.2));
  for (const c of LAST) over(c.id, end / FPS + c.at, c.s);
  g.push(`[${last}]format=${pix}${kind === "sdr" ? ",setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709" : ""}[o]`);
  const graph = join(OUT, `graph-${kind}.txt`);
  await Bun.write(graph, g.join(";\n"));
  const out = join(OUT, `bord-de-mer-${kind === "hdr" ? "hdr10" : "sdr"}${DRAFT ? "-essai" : ""}.mp4`);
  const peak = Math.max(1000, ...srcs.map((s) => s.peak));
  await run([
    ...[
      "ffmpeg",
      "-v",
      "error",
      "-y",
      ...inputs,
      "-i",
      join(SOUND, "sound.wav"),
      "-/filter_complex",
      graph,
      "-map",
      "[o]",
      "-map",
      `${k}:a`,
    ],
    ...["-frames:v", String(TOTAL), "-r", String(FPS)],
    ...(kind === "hdr"
      ? [
          ...["-c:v", "libx265", "-preset", "medium", "-crf", "16", "-pix_fmt", pix, "-tag:v", "hvc1"],
          ...["-x265-params", `${x265Hdr10Params(peak)}:open-gop=0:keyint=48:log-level=error`],
          ...["-color_primaries", "bt2020", "-color_trc", "smpte2084", "-colorspace", "bt2020nc"],
        ]
      : [
          ...[
            "-c:v",
            "libx264",
            "-preset",
            DRAFT ? "veryfast" : "slow",
            "-crf",
            DRAFT ? "20" : "16",
            "-pix_fmt",
            pix,
            "-g",
            "48",
            "-bf",
            "2",
          ],
          ...["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"],
        ]),
    ...["-c:a", "aac", "-b:a", "256k", "-metadata", "title=KERR — Le bord de mer", "-movflags", "+faststart", out],
  ]);
  console.log(out, (Bun.file(out).size / 1e6).toFixed(0), "Mo");
}
