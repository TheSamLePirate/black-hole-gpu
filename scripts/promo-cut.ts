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

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

interface Piece {
  src: string;
  from: number;
  to: number;
}
interface Card {
  at: number;
  dur: number;
  title: string;
  sub?: string;
  kind?: "title" | "line" | "end";
}
interface Cut {
  out: string;
  width?: number;
  height?: number;
  fps?: number;
  fade?: number;
  pieces: Piece[];
  cards?: Card[];
}

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** a card's page: transparent, the type set large (title), at the lower third (line), or centred small (end) */
export function cardHtml(c: Card, w: number, h: number): string {
  const kind = c.kind ?? "line";
  const k = h / 720;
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
      ? `position: absolute; left: ${Math.round(72 * k)}px; bottom: ${Math.round(86 * k)}px; text-align: left;`
      : "position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;";
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; width: ${w}px; height: ${h}px; background: transparent; overflow: hidden; }
    .c { ${box} color: #fff; text-shadow: 0 0 ${Math.round(18 * k)}px rgba(0,0,0,0.55), 0 ${Math.round(2 * k)}px ${Math.round(6 * k)}px rgba(0,0,0,0.6); }
    .t { ${title} } .s { ${sub} }
  </style></head><body><div class="c"><div class="t">${esc(c.title)}</div>${c.sub ? `<div class="s">${esc(c.sub)}</div>` : ""}</div></body></html>`;
}

/** the montage's filter graph: the pieces joined by cross-fades (video, sound), the cards laid over with their fades */
export function graph(pieces: { dur: number }[], cards: Card[], fade: number) {
  const f: string[] = [];
  let v = "[v0]";
  let a = "[a0]";
  let t = pieces[0]!.dur;
  for (let i = 1; i < pieces.length; i++) {
    const off = Math.max(0, t - fade);
    f.push(`${v}[v${i}]xfade=transition=fade:duration=${fade}:offset=${off.toFixed(3)}[vx${i}]`);
    f.push(`${a}[a${i}]acrossfade=d=${fade}[ax${i}]`);
    v = `[vx${i}]`;
    a = `[ax${i}]`;
    t = off + pieces[i]!.dur;
  }
  cards.forEach((c, j) => {
    const fi = Math.min(0.8, c.dur / 4);
    const n = pieces.length + j;
    f.push(
      `[${n}:v]format=rgba,fade=t=in:st=0:d=${fi}:alpha=1,fade=t=out:st=${(c.dur - fi).toFixed(3)}:d=${fi}:alpha=1,setpts=PTS+${c.at.toFixed(3)}/TB[c${j}]`,
    );
    f.push(`${v}[c${j}]overlay=0:0:enable='between(t,${c.at.toFixed(3)},${(c.at + c.dur).toFixed(3)})'[vc${j}]`);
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
  // (each piece to the montage's size, rate and sound: H.264 intra-light, PCM — silence where the film has none)
  const pieces: { file: string; dur: number }[] = [];
  for (const [i, p] of C.pieces.entries()) {
    if (!existsSync(p.src)) throw new Error(`no ${p.src}`);
    const probe = await Bun.$`ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 ${p.src}`.text();
    const file = join(work, `p${i}.mkv`);
    const dur = p.to - p.from;
    const audio = probe.trim() ? ["-map", "0:a:0"] : ["-f", "lavfi", "-t", String(dur), "-i", "anullsrc=r=48000:cl=stereo"];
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
      ...(probe.trim() ? [] : audio),
      "-map",
      "0:v:0",
      ...(probe.trim() ? audio : ["-map", "1:a:0"]),
      "-vf",
      `scale=${W}:${H}:flags=lanczos,fps=${FPS},format=yuv420p`,
      "-c:v",
      "libx264",
      "-crf",
      "10",
      "-preset",
      "fast",
      "-c:a",
      "pcm_s16le",
      "-ar",
      "48000",
      "-ac",
      "2",
      file,
    ];
    await Bun.$`ffmpeg ${args}`;
    pieces.push({ file, dur });
    console.log(`  piece ${i + 1}: ${p.src} ${p.from}–${p.to} s`);
  }
  // (the cards drawn by Chrome, transparent)
  const cards = C.cards ?? [];
  const pngs: string[] = [];
  for (const [j, c] of cards.entries()) {
    const html = join(work, `card${j}.html`);
    const png = join(work, `card${j}.png`);
    writeFileSync(html, cardHtml(c, W, H));
    // (Chrome may exit non-zero after writing it — its teardown's watchdog —: the file decides)
    rmSync(png, { force: true });
    await Bun.$`${CHROME} --headless=new --disable-gpu --hide-scrollbars --user-data-dir=${join(work, "chrome")} --default-background-color=00000000 --window-size=${W},${H} --screenshot=${png} file://${html}`
      .quiet()
      .nothrow();
    if (!existsSync(png)) throw new Error(`card ${j + 1}: Chrome wrote no ${png}`);
    pngs.push(png);
    console.log(`  card ${j + 1}: « ${c.title}${c.sub ? ` / ${c.sub}` : ""} » at ${c.at} s for ${c.dur} s`);
  }
  const g = graph(pieces, cards, FADE);
  const ins = [
    ...pieces.flatMap((p) => ["-i", p.file]),
    ...cards.flatMap((c, j) => ["-loop", "1", "-t", String(c.dur), "-framerate", String(FPS), "-i", pngs[j]!]),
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
    "-c:v",
    "libx264",
    "-crf",
    "14",
    "-preset",
    "slow",
    "-pix_fmt",
    "yuv420p",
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
    `montage: ${out} · ${g.length.toFixed(1)} s · ${pieces.length} pieces, ${cards.length} cards · encoded in ${((performance.now() - t0) / 1000).toFixed(1)} s`,
  );
}

if (import.meta.main) await main();
