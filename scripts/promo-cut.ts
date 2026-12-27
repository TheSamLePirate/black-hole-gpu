#!/usr/bin/env bun
// The promo films' montage (docs/PLAN-VIDEOS-PROMO.md PV5 — Sam, 3 Dec 2026: « le titre : KERR, par : SamLePirate » ; the cards « en
// carton, en fondu sur l'image », their lines written from his words): pieces of the films cut and joined by cross-fades, their sound
// (the game's alone) cross-faded with them, title cards faded in and out over the image. ffmpeg has no text filter here (no freetype):
// each card is drawn by Chrome (headless, transparent) into a PNG, laid over the film with its fades.
//
//   bun scripts/promo-cut.ts cut.json
//
// cut.json: { "out": "film.mp4", "width": 1280, "height": 720, "fps": 24, "fade": 0.6,
//   "pieces": [{ "src": "remote-results/…/film.mp4", "from": 2, "to": 9.5 }, …],
//   "cards": [{ "at": 0.5, "dur": 4, "title": "KERR", "sub": "par SamLePirate", "kind": "title" },
//             { "at": 12, "dur": 3.5, "title": "C'est trop réel.", "kind": "line" }] }
// `at` on the montage's clock [s]. A piece without sound gets silence. Encoded H.264 CRF 14 (yuv420p), AAC 192k.
//
// The trailer's look (Sam, 4 Dec 2026: « fais la bande annonce provisoire super stylé ») — all optional:
//   a piece's own `fade` [s] and `transition` (fade | fadeblack | fadewhite | dissolve): the join INTO it (0.04 s: a cut);
//   `letterbox`: the frame masked to that ratio (2.2: bars of 69 px at 720p), the cards kept inside it;
//   `vignette`: the corners darkened a little; `fadeIn` / `fadeOut` [s]: from and to black, the sound with it;
//   `loudness` [LUFS]: the sound brought to it (loudnorm; −16 for the web);
//   a card's kind "tag": a short line in spaced capitals, centred on the frame's lower third;
//   a piece's `sound`: {src, from} — the game's sound from another film under a shot filmed without any.
//   a card's `clip`: a clip with its alpha (scripts/promo-intro.ts, the game's intro filmed) laid over instead of a drawn card.
//
// HDR10 (Sam, 4 Dec 2026: « remonte maintenant en HDR »): `hdr: true` — the montage kept in PQ, BT.2020, 10 bits (the HDR10 finals'
// own signal, PV6), encoded HEVC Main 10 with HDR10's metadata (`hdrPeak` [cd/m²], the finals' 812 unless said). A piece or a card
// in SDR (the intro's cards, a black) is brought there at SDR white — 203 cd/m², as the finals' interface — through a 3D LUT
// (sRGB's curve undone, BT.709 → BT.2020, PQ; ffmpeg here has no zscale). The joins, fades, vignette and cards then work on PQ's
// signal, as a grade in PQ does; a white join flashes to the display's peak.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { M709_2020, pqEncode, SDR_WHITE_NITS, srgbDecodeExt, x265Hdr10Params } from "../src/hdr10";

type Transition = "fade" | "fadeblack" | "fadewhite" | "dissolve";
interface Piece {
  src: string;
  from: number;
  to: number;
  /** the join into this piece [s] (the montage's `fade` unless said) */
  fade?: number;
  transition?: Transition;
  /** its sound taken from another film (the game's own, from a film whose shot has none): from `from` [s] of `src` */
  sound?: { src: string; from: number };
}
interface Card {
  at: number;
  dur: number;
  title: string;
  sub?: string;
  kind?: "title" | "line" | "end" | "tag";
  /** a clip with its alpha laid over instead of a drawn card (scripts/promo-intro.ts: the game's intro filmed) — played from its start,
   *  its own fades; `dur` its length */
  clip?: string;
}
interface Cut {
  out: string;
  width?: number;
  height?: number;
  fps?: number;
  fade?: number;
  pieces: Piece[];
  cards?: Card[];
  letterbox?: number;
  vignette?: boolean;
  fadeIn?: number;
  fadeOut?: number;
  /** the sound's integrated loudness [LUFS] (loudnorm, true peak −1.5 dB, range 11 LU): −16 for the web */
  loudness?: number;
  /** HDR10: the montage in PQ, BT.2020, HEVC Main 10 (the pieces' HDR10 kept, SDR brought to 203 cd/m²) */
  hdr?: boolean;
  /** HDR10's mastering peak and MaxCLL [cd/m²] (the finals': 4 × SDR white, 812) */
  hdrPeak?: number;
}

/** Is this film in PQ already? (its value alone on its line: in csv, a film with HDR10's metadata said « smpte2084, » and was taken for
 *  SDR — its 1 055 cd/m² brought to 117, 27 Dec 2026) */
export async function pqOf(src: string): Promise<boolean> {
  const said = await Bun.$`ffprobe -v error -select_streams v:0 -show_entries stream=color_transfer -of default=nw=1:nk=1 ${src}`.text();
  return said.trim() === "smpte2084";
}

/** A 3D LUT (.cube, red fastest) from SDR's sRGB signal to HDR10's: its curve undone, BT.709 → BT.2020, at `white` cd/m², PQ. */
export function sdrPqCube(n = 65, white = SDR_WHITE_NITS): string {
  const M = M709_2020;
  const lines = [`TITLE "sRGB BT.709 to PQ BT.2020 at ${white} cd/m2"`, `LUT_3D_SIZE ${n}`, "DOMAIN_MIN 0 0 0", "DOMAIN_MAX 1 1 1"];
  for (let bi = 0; bi < n; bi++)
    for (let gi = 0; gi < n; gi++)
      for (let ri = 0; ri < n; ri++) {
        const r = srgbDecodeExt(ri / (n - 1)),
          g = srgbDecodeExt(gi / (n - 1)),
          b = srgbDecodeExt(bi / (n - 1));
        const o = [M[0] * r + M[1] * g + M[2] * b, M[3] * r + M[4] * g + M[5] * b, M[6] * r + M[7] * g + M[8] * b];
        lines.push(o.map((x) => pqEncode(Math.max(x, 0) * white).toFixed(6)).join(" "));
      }
  return `${lines.join("\n")}\n`;
}

/** the bars' height for a letterbox ratio [px, even] (0 without one) */
export function barHeight(w: number, h: number, ratio?: number): number {
  if (!ratio || ratio <= w / h) return 0;
  return Math.max(0, Math.round((h - w / ratio) / 4) * 2);
}

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** a card's page: transparent, the type set large (title), at the lower third (line), or centred small (end) */
export function cardHtml(c: Card, w: number, h: number, bar = 0): string {
  const kind = c.kind ?? "line";
  const k = h / 720;
  if (kind === "tag")
    return `<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; width: ${w}px; height: ${h}px; background: transparent; overflow: hidden; }
    .c { position: absolute; left: 0; right: 0; bottom: ${bar + Math.round(58 * k)}px; text-align: center; color: #fff;
         text-shadow: 0 0 ${Math.round(16 * k)}px rgba(0,0,0,0.6), 0 ${Math.round(1 * k)}px ${Math.round(4 * k)}px rgba(0,0,0,0.7); }
    .t { font: 500 ${Math.round(26 * k)}px/1 "Avenir Next", Futura, sans-serif; letter-spacing: ${Math.round(0.42 * 26 * k)}px;
         margin-right: -${Math.round(0.42 * 26 * k)}px; text-transform: uppercase; }
    .r { width: ${Math.round(46 * k)}px; height: ${Math.max(1, Math.round(1.5 * k))}px; background: rgba(255,255,255,0.8); margin: ${Math.round(14 * k)}px auto 0; }
    .s { font: 400 ${Math.round(17 * k)}px/1.3 "Avenir Next", Futura, sans-serif; letter-spacing: ${Math.round(0.2 * 17 * k)}px; opacity: 0.82; margin-top: ${Math.round(12 * k)}px; }
  </style></head><body><div class="c"><div class="t">${esc(c.title)}</div><div class="r"></div>${c.sub ? `<div class="s">${esc(c.sub)}</div>` : ""}</div></body></html>`;
  const title =
    kind === "title"
      ? // (the spacing after the last letter given back: the word centred on its letters, not on them and a space)
        `font: 600 ${Math.round(150 * k)}px/1 "Avenir Next", Futura, sans-serif; letter-spacing: ${Math.round(0.42 * 150 * k)}px; margin-right: -${Math.round(0.42 * 150 * k)}px;`
      : kind === "end"
        ? `font: 600 ${Math.round(96 * k)}px/1 "Avenir Next", Futura, sans-serif; letter-spacing: ${Math.round(0.35 * 96 * k)}px; margin-right: -${Math.round(0.35 * 96 * k)}px;`
        : `font: 500 ${Math.round(44 * k)}px/1.15 "Avenir Next", Futura, sans-serif; letter-spacing: ${Math.round(0.04 * 44 * k)}px;`;
  const sub = `font: 400 ${Math.round((kind === "line" ? 24 : 28) * k)}px/1.3 "Avenir Next", Futura, sans-serif; letter-spacing: ${Math.round(0.18 * 28 * k)}px; opacity: 0.86; margin-top: ${Math.round(18 * k)}px; text-transform: none;`;
  const box =
    kind === "line"
      ? `position: absolute; left: ${Math.round(72 * k)}px; bottom: ${bar + Math.round(86 * k)}px; text-align: left;`
      : "position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;";
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; width: ${w}px; height: ${h}px; background: transparent; overflow: hidden; }
    .c { ${box} color: #fff; text-shadow: 0 0 ${Math.round(18 * k)}px rgba(0,0,0,0.55), 0 ${Math.round(2 * k)}px ${Math.round(6 * k)}px rgba(0,0,0,0.6); }
    .t { ${title} } .s { ${sub} }
  </style></head><body><div class="c"><div class="t">${esc(c.title)}</div>${c.sub ? `<div class="s">${esc(c.sub)}</div>` : ""}</div></body></html>`;
}

/** the montage's filter graph: the pieces joined by cross-fades (video, sound), the look (letterbox, vignette, fades from and to
 *  black), the cards laid over with their fades */
export function graph(
  pieces: { dur: number; fade?: number; transition?: Transition }[],
  cards: Card[],
  fade: number,
  look: {
    w?: number;
    h?: number;
    letterbox?: number;
    vignette?: boolean;
    fadeIn?: number;
    fadeOut?: number;
    loudness?: number;
    /** the cards' pixel format before their fades (rgba; HDR10: yuva444p10le — already in PQ) */
    cardFormat?: string;
  } = {},
) {
  const f: string[] = [];
  let v = "[v0]";
  let a = "[a0]";
  let t = pieces[0]!.dur;
  for (let i = 1; i < pieces.length; i++) {
    const d = Math.max(0.04, Math.min(pieces[i]!.fade ?? fade, pieces[i]!.dur / 2, t / 2));
    const off = Math.max(0, t - d);
    f.push(`${v}[v${i}]xfade=transition=${pieces[i]!.transition ?? "fade"}:duration=${d.toFixed(3)}:offset=${off.toFixed(3)}[vx${i}]`);
    f.push(`${a}[a${i}]acrossfade=d=${d.toFixed(3)}[ax${i}]`);
    v = `[vx${i}]`;
    a = `[ax${i}]`;
    t = off + pieces[i]!.dur;
  }
  const lookF: string[] = [];
  if (look.vignette) lookF.push("vignette=angle=PI/5.5");
  const bar = barHeight(look.w ?? 1280, look.h ?? 720, look.letterbox);
  if (bar > 0) lookF.push(`drawbox=x=0:y=0:w=iw:h=${bar}:color=black:t=fill`, `drawbox=x=0:y=ih-${bar}:w=iw:h=${bar}:color=black:t=fill`);
  if (look.fadeIn) lookF.push(`fade=t=in:st=0:d=${look.fadeIn}`);
  if (look.fadeOut) lookF.push(`fade=t=out:st=${(t - look.fadeOut).toFixed(3)}:d=${look.fadeOut}`);
  if (lookF.length) {
    f.push(`${v}${lookF.join(",")}[vl]`);
    v = "[vl]";
  }
  const aF: string[] = [];
  if (look.fadeIn) aF.push(`afade=t=in:st=0:d=${look.fadeIn}`);
  if (look.loudness) aF.push(`loudnorm=I=${look.loudness}:TP=-1.5:LRA=11`, "aresample=48000");
  if (look.fadeOut) aF.push(`afade=t=out:st=${(t - look.fadeOut).toFixed(3)}:d=${look.fadeOut}`);
  if (aF.length) {
    f.push(`${a}${aF.join(",")}[al]`);
    a = "[al]";
  }
  const cf = look.cardFormat ?? "rgba";
  cards.forEach((c, j) => {
    const fi = Math.min(0.8, c.dur / 4);
    const n = pieces.length + j;
    f.push(
      c.clip
        ? `[${n}:v]format=${cf},setpts=PTS-STARTPTS+${c.at.toFixed(3)}/TB[c${j}]`
        : `[${n}:v]format=${cf},fade=t=in:st=0:d=${fi}:alpha=1,fade=t=out:st=${(c.dur - fi).toFixed(3)}:d=${fi}:alpha=1,setpts=PTS+${c.at.toFixed(3)}/TB[c${j}]`,
    );
    f.push(`${v}[c${j}]overlay=0:0:eof_action=pass:enable='between(t,${c.at.toFixed(3)},${(c.at + c.dur).toFixed(3)})'[vc${j}]`);
    v = `[vc${j}]`;
  });
  return { filter: f.join(";"), v, a, length: t };
}

async function main() {
  const spec = process.argv[2];
  if (!spec) throw new Error("usage: bun scripts/promo-cut.ts cut.json");
  const C = JSON.parse(readFileSync(spec, "utf8")) as Cut;
  const W = C.width ?? 1280,
    H = C.height ?? 720,
    FPS = C.fps ?? 24,
    FADE = C.fade ?? 0.6;
  const out = resolve(C.out);
  const work = join(dirname(out), ".cut");
  mkdirSync(work, { recursive: true });
  const HDR = !!C.hdr;
  const peak = Math.round(C.hdrPeak ?? 4 * SDR_WHITE_NITS);
  const cube = join(work, "sdr-pq.cube");
  if (HDR) writeFileSync(cube, sdrPqCube());
  // (HDR10: an SDR picture to PQ BT.2020 — its YUV read as BT.709's, the LUT on 16 bits, back to BT.2020's YUV on 10 bits)
  const sdrToPq = (alpha: boolean) =>
    `format=${alpha ? "gbrap16le" : "gbrp16le"},lut3d=file='${cube}':interp=tetrahedral,scale=out_color_matrix=bt2020:out_range=tv,format=${alpha ? "yuva444p10le" : "yuv422p10le"}`;
  // (each piece to the montage's size, rate and sound: H.264 intra-light, PCM — silence where the film has none)
  const pieces: { file: string; dur: number; fade?: number; transition?: Transition }[] = [];
  for (const [i, p] of C.pieces.entries()) {
    if (!existsSync(p.src)) throw new Error(`no ${p.src}`);
    const probe = await Bun.$`ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 ${p.src}`.text();
    const file = join(work, HDR ? `p${i}.mov` : `p${i}.mkv`);
    const dur = p.to - p.from;
    if (p.sound && !existsSync(p.sound.src)) throw new Error(`no ${p.sound.src}`);
    // (its sound: another film's, its own, or silence)
    const own = !p.sound && !!probe.trim();
    const second = p.sound
      ? ["-ss", String(p.sound.from), "-t", String(dur), "-i", p.sound.src]
      : own
        ? []
        : ["-f", "lavfi", "-t", String(dur), "-i", "anullsrc=r=48000:cl=stereo"];
    const args = [
      "-y",
      "-loglevel",
      "error",
      "-ss",
      String(p.from),
      "-t",
      String(dur),
      "-i",
      p.src,
      ...second,
      "-map",
      "0:v:0",
      "-map",
      own ? "0:a:0" : "1:a:0",
      "-vf",
      !HDR
        ? `scale=${W}:${H}:flags=lanczos,fps=${FPS},format=yuv420p`
        : (await pqOf(p.src))
          ? `scale=${W}:${H}:flags=lanczos,fps=${FPS},format=yuv422p10le`
          : `scale=${W}:${H}:flags=lanczos:in_color_matrix=bt709:in_range=tv,fps=${FPS},${sdrToPq(false)}`,
      // (HDR10: ProRes 422 HQ on 10 bits between the steps)
      ...(HDR ? ["-c:v", "prores_ks", "-profile:v", "3"] : ["-c:v", "libx264", "-crf", "10", "-preset", "fast"]),
      "-c:a",
      "pcm_s16le",
      "-ar",
      "48000",
      "-ac",
      "2",
      file,
    ];
    await Bun.$`ffmpeg ${args}`;
    pieces.push({ file, dur, fade: p.fade, transition: p.transition });
    console.log(`  piece ${i + 1}: ${p.src} ${p.from}–${p.to} s${p.sound ? ` (sound: ${p.sound.src} from ${p.sound.from} s)` : ""}`);
  }
  // (the cards drawn by Chrome, transparent)
  const cards = C.cards ?? [];
  const pngs: string[] = [];
  for (const [j, c] of cards.entries()) {
    if (c.clip) {
      if (!existsSync(c.clip)) throw new Error(`card ${j + 1}: no ${c.clip}`);
      if (HDR) {
        // (its alpha kept, its colours brought to PQ at SDR white — once, before the montage)
        const pq = join(work, `card${j}-pq.mov`);
        await Bun.$`ffmpeg -y -loglevel error -i ${c.clip} -vf ${sdrToPq(true)} -c:v prores_ks -profile:v 4 -pix_fmt yuva444p10le ${pq}`;
        pngs.push(pq);
      } else pngs.push(c.clip);
      console.log(`  card ${j + 1}: clip ${c.clip} at ${c.at} s for ${c.dur} s`);
      continue;
    }
    const html = join(work, `card${j}.html`);
    const png = join(work, `card${j}.png`);
    writeFileSync(html, cardHtml(c, W, H, barHeight(W, H, C.letterbox)));
    // (Chrome may exit non-zero after writing it — its teardown's watchdog —: the file decides)
    rmSync(png, { force: true });
    await Bun.$`${CHROME} --headless=new --disable-gpu --hide-scrollbars --user-data-dir=${join(work, "chrome")} --default-background-color=00000000 --window-size=${W},${H} --screenshot=${png} file://${html}`
      .quiet()
      .nothrow();
    if (!existsSync(png)) throw new Error(`card ${j + 1}: Chrome wrote no ${png}`);
    if (HDR) {
      const pq = join(work, `card${j}-pq.mov`);
      await Bun.$`ffmpeg -y -loglevel error -i ${png} -vf ${sdrToPq(true)} -c:v prores_ks -profile:v 4 -pix_fmt yuva444p10le ${pq}`;
      pngs.push(pq);
    } else pngs.push(png);
    console.log(`  card ${j + 1}: « ${c.title}${c.sub ? ` / ${c.sub}` : ""} » at ${c.at} s for ${c.dur} s`);
  }
  const g = graph(pieces, cards, FADE, {
    w: W,
    h: H,
    letterbox: C.letterbox,
    vignette: C.vignette,
    fadeIn: C.fadeIn,
    fadeOut: C.fadeOut,
    loudness: C.loudness,
    cardFormat: HDR ? "yuva444p10le" : "rgba",
  });
  const ins = [
    ...pieces.flatMap((p) => ["-i", p.file]),
    ...cards.flatMap((c, j) =>
      c.clip ? ["-i", pngs[j]!] : ["-loop", "1", "-t", String(c.dur), "-framerate", String(FPS), "-i", pngs[j]!],
    ),
  ];
  const split = pieces.map((_, i) => `[${i}:v]setpts=PTS-STARTPTS[v${i}];[${i}:a]asetpts=PTS-STARTPTS[a${i}]`).join(";");
  const args = [
    "-y",
    "-loglevel",
    "error",
    ...ins,
    "-filter_complex",
    `${split};${g.filter}`,
    "-map",
    g.v,
    "-map",
    g.a,
    ...(HDR
      ? [
          "-c:v",
          "libx265",
          "-crf",
          "14",
          "-preset",
          "medium",
          "-pix_fmt",
          "yuv420p10le",
          "-tag:v",
          "hvc1",
          "-x265-params",
          `log-level=error:${x265Hdr10Params(peak)}`,
          "-color_primaries",
          "bt2020",
          "-color_trc",
          "smpte2084",
          "-colorspace",
          "bt2020nc",
          "-color_range",
          "tv",
        ]
      : ["-c:v", "libx264", "-crf", "14", "-preset", "slow", "-pix_fmt", "yuv420p"]),
    "-r",
    String(FPS),
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    out,
  ];
  const t0 = performance.now();
  await Bun.$`ffmpeg ${args}`;
  console.log(
    `montage: ${out} · ${g.length.toFixed(1)} s · ${pieces.length} pieces, ${cards.length} cards${HDR ? ` · HDR10 (PQ, BT.2020, peak ${peak} cd/m²)` : ""} · encoded in ${((performance.now() - t0) / 1000).toFixed(1)} s`,
  );
}

if (import.meta.main) await main();
