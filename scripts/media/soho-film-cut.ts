// The cut of « SOHO — trente et un ans face au Soleil » (soho-film.ts): its shots from the chapters' folders (promo-soho.e2e.test.ts), its passages,
// its chapters' titles, its captions, its cards, its sound (soho-film-sound.ts), its words beside it (.srt, and a track in the file). Two masters,
// HDR10 (HEVC Main 10, PQ, BT.2020) and SDR (H.264), each made in pieces — a shot's own, a cross-fade's — side by side, joined without coding again: a
// piece already made for the same frames and the same words is kept (OUT/pieces).
//
//   bun scripts/media/soho-film-cut.ts --out <dir> [--sdr | --hdr] [--draft] [--sound] <chapter dir>…     (a shot is taken in the first folder that has it)
//   --short: the version of three minutes and a half (soho-film-short.ts), its names « soho-court-… ».
//   --cards: the titles' pictures alone; --cards-made: those in OUT/cards taken as they are (the Mac mini has no ImageMagick).
//   --where <n,…>: which shot, and which frame of its folder's film (from 0, as odd.json has them), each of the film's frames is.
//   --draft: 720p, fast; the shots not filmed yet left out, said. --sound: the sound alone.
import { existsSync, mkdirSync } from "node:fs";
import { cpus } from "node:os";
import { join, resolve } from "node:path";
import { pqDecode, pqEncode, SDR_WHITE_NITS, x265Hdr10Params } from "../../src/hdr10";
import { mendFilter, oddFramesOf } from "./film-mend";
import { FILM, FILM_SHOTS, lineName, shotSeconds } from "./soho-film";
import { SHORT, SHORT_SCORE } from "./soho-film-short";
import { filmSound, type Placed, SCORE } from "./soho-film-sound";

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const OUT = resolve(args[args.indexOf("--out") + 1]!);
const DRAFT = flag("--draft");
const BRIEF = flag("--short");
const EDIT = BRIEF ? SHORT : FILM_SHOTS.map((x) => ({ ...x, of: x.name, from: 0 }));
const SOURCES = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--out" && args[i - 1] !== "--where").map((d) => resolve(d));
const DATA = process.env.SOHO_DATA ?? `${process.env.HOME}/Documents/DEV/soho-data/film`;
const FPS = 24;
const [W, H] = DRAFT ? [1280, 720] : [1920, 1080];
const PIECES = join(OUT, DRAFT ? "pieces-draft" : "pieces");
for (const d of [OUT, PIECES, join(OUT, "cards")]) mkdirSync(d, { recursive: true });
const takes = (await Bun.file("scripts/media/soho-film-takes.json").json()) as Record<string, number>;

const run = async (cmd: string[]) => {
  const p = Bun.spawn(cmd, { stdout: "ignore", stderr: "pipe" });
  const err = await new Response(p.stderr).text();
  if ((await p.exited) !== 0) throw Error(`${cmd[0]}: ${err.slice(-700)}`);
};
/** some at a time */
async function each<T>(list: T[], n: number, f: (x: T) => Promise<unknown>) {
  let k = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (k < list.length) await f(list[k++]!);
    }),
  );
}

// ---- the shots, where they are
interface Src {
  dir: string;
  shots: { name: string; frames: number[] }[];
  peak: number;
  mend: string;
}
const srcs: Src[] = [];
for (const dir of SOURCES) {
  if (!existsSync(join(dir, "shots.json"))) throw Error(`${dir}: no shots.json`);
  const cuts = await Bun.file(join(dir, "cuts.json")).json();
  srcs.push({ dir, shots: (await Bun.file(join(dir, "shots.json")).json()).shots, peak: cuts.render?.hdr?.peakNits ?? 1000, mend: "" });
}
const sdrOf = (dir: string) => join(dir, existsSync(join(dir, "film-sdr-apercu.mp4")) ? "film-sdr-apercu.mp4" : "film.mp4");
/** a shot begins this many frames after its cut: its first is the last view's, its second blurred by the jump, and for some ten frames the light
 *  settles by fits (its pictures' fade, the foil's reflections) */
const HEAD = 11;
const cut = EDIT.flatMap(({ name, chapter, first, shot, of, from }) => {
  const src = srcs.find((s) => s.shots.some((x) => x.name === of));
  if (!src) {
    if (!DRAFT) throw Error(`${name}: in no folder`);
    console.log(`(left out: ${name})`);
    return [];
  }
  const f = src.shots.find((x) => x.name === of)!.frames;
  const want = Math.round(shotSeconds(name, shot, takes) * FPS);
  const whole = f[2]! - f[0]! + 1 - HEAD;
  const into = Math.max(0, from < 0 ? whole + Math.round(from * FPS) : Math.round(from * FPS));
  if (whole - into < want - HEAD - 1) console.log(`! ${name}: ${whole - into} frames filmed, ${want} asked by its words`);
  return [{ name, chapter, first, shot, src, of, into, a: f[0]! - 1 + HEAD + into, n: Math.min(whole - into, want) }];
});
await Promise.all(
  srcs.map(async (s) => {
    if (flag("--cards")) return;
    const heads = new Set(s.shots.flatMap((x) => Array.from({ length: HEAD }, (_, k) => x.frames[0]! - 1 + k)));
    // (odd.json: a frame seen at the review, too little unlike to be told — from 0)
    const seen = existsSync(join(s.dir, "odd.json")) ? ((await Bun.file(join(s.dir, "odd.json")).json()) as number[]) : [];
    const odd = [...new Set([...(await oddFramesOf(sdrOf(s.dir))), ...seen])].filter((n) => !heads.has(n)).sort((x, y) => x - y);
    s.mend = mendFilter(odd, FPS);
    if (odd.length) console.log(`${s.dir.split("/").pop()}: frames mended ${odd.map((n) => n + 1).join(", ")}`);
  }),
);

// ---- the times, in frames
const XF = 20; // a cross-fade
const OUT_F = 26; // a fade to black, and from it
const GAP = 16; // the black between two chapters
const LEAD = 36; // the black before the first
const start: number[] = [];
{
  let t = LEAD;
  cut.forEach((c, i) => {
    start.push(t);
    const next = i === cut.length - 1 ? "fadeblack" : (c.shot.next ?? "fade");
    t += c.n + (next === "fadeblack" ? GAP : next === "cut" ? 0 : -XF);
  });
}
const passage = (i: number) => (i < 0 || i === cut.length - 1 ? "fadeblack" : (cut[i]!.shot.next ?? "fade"));
const showEnd = start.at(-1)! + cut.at(-1)!.n;
/** the closing cards: from the end of the last shot [s], how long */
const CARDS = [
  { id: "hommage", at: 0.6, s: 6.4, big: "À celles et ceux qui l'ont construite, perdue et retrouvée", small: "", size: 46 },
  { id: "kerr", at: 7.4, s: 4.4, big: "Do you KERR ?", small: "KERR · par SamLePirate", size: 112 },
  { id: "credits", at: 12.2, s: 9.5, big: "", small: "", size: 0 },
];
const TOTAL_F = showEnd + Math.round(22.4 * FPS);
const sec = (f: number) => f / FPS;

// ---- the words on the picture
const CREDITS = [
  "Toutes les images de synthèse sont rendues par le moteur du jeu KERR, en WebGPU, image par image",
  "Trajectoire de SOHO : JPL Horizons (NASA) · lancement calculé et calé sur le film de la NASA",
  "",
  "Images du Soleil et des comètes : SOHO (ESA & NASA), consortiums EIT, LASCO et MDI, par le projet Helioviewer",
  "Catalogue des éjections de masse coronale : CDAW (NASA, Naval Research Laboratory) · particules : COSTEP (université de Kiel)",
  "La perte et le sauvetage : ESA Bulletin 97 (1999), rapport d'enquête ESA/NASA (1998)",
  "",
  "Les étoiles derrière la sonde sont éclaircies : au soleil, une vraie photo n'en montrerait pas",
  "Voix de synthèse · la radio du lancement est reconstituée · le Soleil qui vibre : ses vraies fréquences, 42 000 fois plus rapides",
  "Relief et images de la Terre : IGN · USGS · Copernicus Sentinel-2 (ESA WorldCover, EOX) · © OpenStreetMap contributors (ODbL)",
  "Musique : la partition du jeu",
];
const magick = (...a: string[]) => run(["magick", ...a]);
const white = (g: number, k = 1) => `rgb(${Math.round(g * k)},${Math.round(g * k)},${Math.round(g * k)})`;
async function drawn(file: string, layers: string[], shadow = true) {
  const base = ["-size", "1920x1080", "xc:none", ...layers];
  if (!shadow) return magick(...base, "-resize", `${W}x${H}`, file);
  // (a sharp shadow, and a wide one twice over: read on a sunlit city too)
  const shade = (x: string) => ["(", "mpr:words", "-background", "black", "-shadow", x, ")"];
  await magick(
    ...base,
    ...["-write", "mpr:words", "+delete", ...shade("100x24+0+2"), ...shade("100x24+0+2"), ...shade("90x5+0+2"), "mpr:words"],
    ...["-background", "none", "-layers", "merge", "+repage"],
    ...["-gravity", "Center", "-extent", "1920x1080", "-resize", `${W}x${H}`, file],
  );
}
const text = (font: string, size: number, kern: number, fill: string, grav: string, at: string, x: string) => [
  ...["-gravity", grav, "-font", font, "-pointsize", String(size), "-kerning", String(kern), "-fill", fill, "-annotate", at, x],
];
const TITLE_F = 5.0; // a chapter's title [s]
const CAP_F = 4.2;
interface Over {
  png: string;
  /** on the shot [frames] */
  at: number;
  n: number;
}
const overs = (i: number, kind: string): Over[] => {
  const { name, first, chapter, shot, n, of } = cut[i]!;
  const out: Over[] = [];
  if (of === "prologue-deux-ans") out.push({ png: `${kind}-film.png`, at: n - Math.round(6.9 * FPS), n: Math.round(5.6 * FPS) });
  if (first && chapter.title) out.push({ png: `${kind}-ch-${chapter.id}.png`, at: Math.round(0.9 * FPS), n: Math.round(TITLE_F * FPS) });
  if (shot.cap) {
    const at = Math.max(shot.capIn ?? 1, first && chapter.title ? 0.9 + TITLE_F + 0.3 : 0);
    const s = Math.min(CAP_F, sec(n) - at - 0.9);
    if (s < 2) console.log(`! ${name}: ${s.toFixed(1)} s for its caption`);
    out.push({ png: `${kind}-cap-${name}.png`, at: Math.round(at * FPS), n: Math.round(s * FPS) });
  }
  return out;
};
async function cards(kind: "sdr" | "hdr") {
  if (flag("--cards-made")) return;
  const g = kind === "hdr" ? 150 : 255;
  const f = (x: string) => join(OUT, "cards", `${kind}-${x}.png`);
  const jobs: (() => Promise<void>)[] = [
    () =>
      drawn(f("film"), [
        ...text("Avenir-Light", 190, 74, white(g), "Center", "+0+262", "SOHO"),
        ...text("Avenir-Next-Regular", 34, 9, white(g, 0.86), "Center", "+0+392", "Trente et un ans face au Soleil"),
      ]),
    ...FILM.filter((c) => c.title && cut.some((x) => x.chapter.id === c.id)).map((c) => () => {
      const [n, t] = c.title!.split(" — ") as [string, string];
      return drawn(f(`ch-${c.id}`), [
        ...text("Avenir-Next-Medium", 30, 12, `rgb(${kind === "hdr" ? "152,122,86" : "255,186,110"})`, "SouthWest", "+122+262", n),
        ...text("Avenir-Light", 78, 11, white(g), "SouthWest", "+116+166", t),
      ]);
    }),
    ...cut
      .filter((x) => x.shot.cap)
      .map(
        (x) => () =>
          drawn(f(`cap-${x.name}`), [
            ...text("Avenir-Next-Demi-Bold", 44, 5, white(g), "SouthWest", "+118+146", x.shot.cap![0]),
            ...text("Avenir-Next-Regular", 28, 1.4, white(g, 0.94), "SouthWest", "+120+104", x.shot.cap![1]),
          ]),
      ),
    ...CARDS.map(
      (c) => () =>
        c.id === "credits"
          ? drawn(
              f(c.id),
              ["-interline-spacing", "15", ...text("Avenir-Next-Regular", 24, 0.4, white(g, 0.82), "Center", "+0+0", CREDITS.join("\n"))],
              false,
            )
          : drawn(
              f(c.id),
              [
                ...text("Avenir-Light", c.size, c.size > 60 ? 20 : 3, white(g), "Center", c.small ? "+0-26" : "+0+0", c.big),
                ...(c.small ? text("Avenir-Next-Regular", 30, 8, white(g, 0.72), "Center", "+0+84", c.small) : []),
              ],
              false,
            ),
    ),
  ];
  await each(jobs, 6, (j) => j());
}

// ---- the light: SDR made from the HDR10 film (the page's own SDR capture is cut off at white: the flames, the dawn, the Sun's edge without their
// shape), a dark shot's shadows opened — three-dimensional tables, PQ BT.2020 in
const cube = (name: string, f: (rgb: [number, number, number]) => number[], n = 65) => {
  const lines = [`TITLE "${name}"`, `LUT_3D_SIZE ${n}`];
  const v = Array.from({ length: n }, (_, i) => pqDecode(i / (n - 1)));
  for (let b = 0; b < n; b++)
    for (let g = 0; g < n; g++)
      for (let r = 0; r < n; r++)
        lines.push(
          f([v[r]!, v[g]!, v[b]!])
            .map((x) => x.toFixed(6))
            .join(" "),
        );
  return Bun.write(join(OUT, "cards", `${name}.cube`), `${lines.join("\n")}\n`);
};
/** BT.2020 → BT.709, linear */
const M2020_709 = [1.660491, -0.587641, -0.07285, -0.12455, 1.1329, -0.008349, -0.018151, -0.100579, 1.11873];
const by = (m: readonly number[], [r, g, b]: number[]) => [0, 3, 6].map((i) => m[i]! * r! + m[i + 1]! * g! + m[i + 2]! * b!);
/** the shadows' gain of a dark shot: `k` at black, 1 past some 60 cd/m² */
const opened = (rgb: number[], k: number) => {
  const l = Math.max(...rgb);
  return rgb.map((x) => x * (1 + (k - 1) * Math.exp(-l / 18)));
};
const LIFTS = [...new Set(EDIT.map((x) => x.shot.lift ?? 1))];
const lutOf = (kind: string, lift: number) => join(OUT, "cards", `${kind}-${lift}.cube`);
for (const k of LIFTS) {
  await cube(`sdr-${k}`, (rgb) => {
    const c = by(M2020_709, opened(rgb, k)).map((x) => Math.max(0, x / SDR_WHITE_NITS));
    const m = Math.max(...c, 1e-9);
    // (as it is up to seven tenths of white, then bent toward it; the brightest goes to white, as film does)
    const to = m <= 0.7 ? m : 0.7 + 0.3 * (1 - Math.exp(-(m - 0.7) / 0.45));
    const pale = Math.min(1, Math.max(0, (m - 0.9) / 3)) ** 0.7 * 0.7;
    return c.map((x) => {
      const y = ((x / m) * (1 - pale) + pale) * to;
      return y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055;
    });
  });
  if (k !== 1) await cube(`hdr-${k}`, (rgb) => opened(rgb, k).map((x) => pqEncode(x)));
}

// ---- the picture, in pieces
interface Piece {
  file: string;
  frames: number;
  cmd: string[];
}
const peak = Math.max(1000, ...srcs.map((s) => s.peak));
const coded = (kind: "sdr" | "hdr") =>
  kind === "hdr"
    ? [
        ...["-c:v", "libx265", "-preset", DRAFT ? "ultrafast" : "medium", "-crf", "16", "-pix_fmt", "yuv420p10le", "-tag:v", "hvc1"],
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
          DRAFT ? "22" : "16",
          "-pix_fmt",
          "yuv420p",
          "-g",
          "48",
          "-bf",
          "2",
        ],
        ...["-x264-params", "open-gop=0", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"],
      ];
function pieces(kind: "sdr" | "hdr"): Piece[] {
  const pix = kind === "hdr" ? "yuv420p10le" : "yuv420p";
  const film = (s: Src) => join(s.dir, "film-hdr.mp4");
  const list: Piece[] = [];
  const add = (id: string, frames: number, inputs: string[], graph: string) => {
    // (its name the picture's own: its source, its frames, its words — those changed, it is made again)
    const stamp = inputs.filter((x) => x.startsWith("/")).map((x) => `${x}${Bun.file(x).size}${Bun.file(x).lastModified}`);
    const key = Bun.hash(JSON.stringify([kind, W, frames, stamp, inputs, graph, coded(kind)])).toString(36);
    const file = join(PIECES, `${kind}-${String(list.length).padStart(3, "0")}-${id}-${key}.mp4`);
    list.push({
      file,
      frames,
      cmd: [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        ...inputs,
        "-filter_complex",
        graph,
        "-map",
        "[o]",
        "-an",
        "-frames:v",
        String(frames),
        "-r",
        String(FPS),
        ...coded(kind),
        file,
      ],
    });
  };
  const black = (id: string, frames: number, over: Over[]) => {
    const inputs = ["-f", "lavfi", "-i", `color=c=black:s=${W}x${H}:r=${FPS}:d=${sec(frames).toFixed(4)}`];
    add(id, frames, [...inputs, ...cardInputs(over)], `[0:v]format=${pix}[b];${laid("b", over, 1)}`);
  };
  const cardInputs = (over: Over[]) =>
    over.flatMap((o) => ["-loop", "1", "-framerate", String(FPS), "-t", sec(o.n).toFixed(4), "-i", join(OUT, "cards", o.png)]);
  /** the words laid over `from`, each faded in and out: → [o] */
  const laid = (from: string, over: Over[], k0: number) => {
    let last = from;
    const g = over.map((o, j) => {
      const f = Math.min(0.9, sec(o.n) / 4).toFixed(3);
      const s = `[${k0 + j}:v]format=rgba,fade=t=in:st=0:d=${f}:alpha=1,fade=t=out:st=${(sec(o.n) - Number(f)).toFixed(3)}:d=${f}:alpha=1,setpts=PTS-STARTPTS+${sec(o.at).toFixed(4)}/TB[c${j}];[${last}][c${j}]overlay=eof_action=pass:format=auto[p${j}]`;
      last = `p${j}`;
      return s;
    });
    return [
      ...g,
      `[${last}]format=${pix}${kind === "sdr" ? ",setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709" : ""}[o]`,
    ].join(";");
  };
  /** some frames of a shot, from its own first */
  const taken = (i: number, from: number, n: number, k: number, name: string) => {
    const c = cut[i]!;
    const a = c.a + from;
    const lift = c.shot.lift ?? 1;
    const lut = `scale=in_color_matrix=bt2020:in_range=tv:out_range=pc,format=gbrp16le,lut3d=file='${lutOf(kind, lift)}':interp=tetrahedral`;
    const lit =
      kind === "sdr"
        ? `${lut},scale=out_color_matrix=bt709:out_range=tv,`
        : lift === 1
          ? ""
          : `${lut},scale=out_color_matrix=bt2020:out_range=tv,`;
    return `[${k}:v]${c.src.mend ? `${c.src.mend},` : ""}trim=start_frame=${a}:end_frame=${a + n},setpts=PTS-STARTPTS,${DRAFT ? `scale=${W}:${H}:flags=lanczos,setsar=1,` : ""}${lit}format=${pix}[${name}]`;
  };
  black("noir", LEAD, []);
  cut.forEach((c, i) => {
    const before = passage(i - 1);
    const after = passage(i);
    const a = before === "fade" ? XF : 0;
    const z = after === "fade" ? c.n - XF : c.n;
    const over = overs(i, kind).map((o) => ({ ...o, at: o.at - a }));
    for (const o of over)
      if (o.at < 0 || o.at + o.n > z - a) console.log(`! ${c.name}: ${o.png} runs into a passage (${o.at}, ${o.at + o.n} of ${z - a})`);
    const n = z - a;
    const fades = [
      before === "fadeblack" ? `fade=t=in:s=0:n=${i ? OUT_F : 2 * OUT_F}` : "",
      after === "fadeblack"
        ? `fade=t=out:s=${n - (i === cut.length - 1 ? 3 * OUT_F : OUT_F)}:n=${i === cut.length - 1 ? 3 * OUT_F : OUT_F}`
        : "",
    ].filter(Boolean);
    add(
      c.name,
      n,
      ["-i", film(c.src), ...cardInputs(over)],
      `${taken(i, a, n, 0, fades.length ? "q" : "r")};${fades.length ? `[q]${fades.join(",")}[r];` : ""}${laid("r", over, 1)}`,
    );
    if (after === "fade")
      add(
        `${c.name}-x`,
        XF,
        ["-i", film(c.src), "-i", film(cut[i + 1]!.src)],
        `${taken(i, c.n - XF, XF, 0, "u")};${taken(i + 1, 0, XF, 1, "v")};[u]settb=1/${FPS}[u1];[v]settb=1/${FPS}[v1];[u1][v1]blend=all_expr='A*(1-(N+1)/${XF + 1})+B*(N+1)/${XF + 1}',format=${pix}${kind === "sdr" ? ",setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709" : ""}[o]`,
      );
    else if (after === "fadeblack" && i < cut.length - 1) black("noir", GAP, []);
  });
  black(
    "fin",
    TOTAL_F - showEnd,
    CARDS.map((c) => ({ png: `${kind}-${c.id}.png`, at: Math.round(c.at * FPS), n: Math.round(c.s * FPS) })),
  );
  return list;
}

// ---- its words beside it
const stamp = (t: number) => new Date(Math.round(t * 1000)).toISOString().slice(11, 23).replace(".", ",");
const lines: { a: number; b: number; text: string }[] = [];
cut.forEach((c, i) =>
  (c.shot.say ?? []).forEach(([t, words], j) => {
    const a = sec(start[i]!) + t;
    const s = takes[lineName(c.name, j)] ?? 3;
    // (a sentence, or two short ones, at a time: each its share of the line's length)
    const parts = words.match(/[^.?!…]+[.?!…]+/g)?.map((x) => x.trim()) ?? [words];
    const shown: string[] = [];
    for (const p of parts) {
      const last = shown.at(-1);
      if (last && last.length + p.length < 84) shown[shown.length - 1] = `${last} ${p}`;
      else shown.push(p);
    }
    const all = shown.reduce((x, p) => x + p.length, 0);
    let at = a;
    for (const p of shown) {
      const d = (s * p.length) / all;
      const half = p.length > 46 ? p.lastIndexOf(" ", Math.ceil(p.length / 2) + 5) : -1;
      lines.push({ a: at, b: at + d - 0.04, text: half > 0 ? `${p.slice(0, half)}\n${p.slice(half + 1)}` : p });
      at += d;
    }
  }),
);
const NAME = BRIEF ? "soho-court" : "soho";
const SRT = join(OUT, `${NAME}.fr.srt`);
await Bun.write(SRT, lines.map((l, i) => `${i + 1}\n${stamp(l.a)} --> ${stamp(l.b)}\n${l.text}\n`).join("\n"));
await Bun.write(
  join(OUT, `${NAME}-chapitres.txt`),
  cut
    .filter((c) => c.first)
    .map((c) => `${stamp(sec(start[cut.indexOf(c)]!)).slice(3, 8)}  ${c.chapter.title ?? "Prologue"}`)
    .join("\n") + "\n",
);

const placed: Placed[] = cut.map((c, i) => ({
  name: c.name,
  of: c.of,
  into: sec(c.into + HEAD),
  shot: c.shot,
  at: sec(start[i]!),
  s: sec(c.n),
  wav: existsSync(join(c.src.dir, "film.wav")) ? join(c.src.dir, "film.wav") : null,
  from: sec(c.a),
  fadeIn: passage(i - 1) === "cut" ? 0.03 : sec(OUT_F),
  fadeOut: passage(i) === "cut" ? 0.03 : sec(OUT_F),
}));
const total = sec(TOTAL_F);
if (flag("--where")) {
  for (const n of args[args.indexOf("--where") + 1]!.split(",").map(Number)) {
    const i = start.findLastIndex((t) => t <= n);
    const c = cut[i];
    console.log(
      c && n < start[i]! + c.n ? `${n}: ${c.name}, ${c.src.dir.split("/").pop()} ${c.a + n - start[i]!}` : `${n}: a card or the black`,
    );
  }
  process.exit(0);
}
console.log(`${cut.length} shots, ${Math.floor(total / 60)} min ${(total % 60).toFixed(0)} s`);
if (flag("--cards")) {
  for (const kind of ["sdr", "hdr"] as const) await cards(kind);
  process.exit(0);
}
const SOUND = await filmSound({
  shots: placed,
  score: BRIEF ? SHORT_SCORE : SCORE,
  total,
  out: join(OUT, `${NAME}-sound`),
  voice: join(DATA, "voix"),
  music: join(DATA, "musique"),
});
if (!flag("--sound"))
  for (const kind of (flag("--sdr") ? ["sdr"] : flag("--hdr") ? ["hdr"] : ["sdr", "hdr"]) as ("sdr" | "hdr")[]) {
    await cards(kind);
    const list = pieces(kind);
    const todo = list.filter((p) => !existsSync(p.file));
    console.log(`${kind}: ${list.length} pieces, ${todo.length} to make`);
    let done = 0;
    await each(todo, Math.max(2, Math.floor(cpus().length / 3)), async (p) => {
      const part = p.file.replace(/\.mp4$/, ".part.mp4");
      await run([...p.cmd.slice(0, -1), part]);
      await run(["mv", part, p.file]);
      if (++done % 20 === 0) console.log(`  ${done}/${todo.length}`);
    });
    const index = join(PIECES, `${NAME}-${kind}.txt`);
    await Bun.write(index, list.map((p) => `file '${p.file}'\n`).join(""));
    const out = join(OUT, `${NAME}-${kind === "hdr" ? "hdr10" : "sdr"}${DRAFT ? "-essai" : ""}.mp4`);
    await run([
      ...[
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        index,
        "-i",
        SOUND,
        "-i",
        SRT,
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-map",
        "2:s",
      ],
      ...[
        "-c:v",
        "copy",
        ...(kind === "hdr" ? ["-tag:v", "hvc1"] : []),
        "-c:a",
        "aac",
        "-b:a",
        "256k",
        "-c:s",
        "mov_text",
        "-metadata:s:s:0",
        "language=fra",
      ],
      ...["-metadata:s:a:0", "language=fra", "-metadata", "title=SOHO — trente et un ans face au Soleil", "-movflags", "+faststart", out],
    ]);
    const p = Bun.spawnSync([
      ...[
        "ffprobe",
        "-v",
        "error",
        "-count_packets",
        "-select_streams",
        "v",
        "-show_entries",
        "stream=nb_read_packets,width,height,pix_fmt,color_transfer",
        "-of",
        "json",
        out,
      ],
    ]);
    const v = JSON.parse(p.stdout.toString()).streams[0];
    if (Number(v.nb_read_packets) !== TOTAL_F) console.log(`! ${v.nb_read_packets} frames, ${TOTAL_F} expected`);
    console.log(`${out}: ${JSON.stringify(v)}`);
  }
