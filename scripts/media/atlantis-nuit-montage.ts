// « Atlantis, la nuit » cut (Sam, 27 Dec 2026): the shots of promo-launch-night.e2e.test.ts end to end on the launch's own clock, the
// title, the game's name (scripts/promo-intro.ts), the credits; its sound — the launch as the sea hears it, late, the game's music, the
// radio's lines (montage-sound.ts). The picture by scripts/promo-cut.ts: an HDR10 master and an SDR one.
//
//   bun scripts/render-music.ts remote-results/music --secs 100 --only orbit-drift
//   bun scripts/media/atlantis-nuit-montage.ts [--sdr | --hdr] --in remote-results/promo-atlantis-nuit --out remote-results/atlantis-nuit
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { $ } from "bun";
import { x265Hdr10Params } from "../../src/hdr10";
import { gradeCube } from "./hdr-grade";
import { type FilmSound, filmSound } from "./montage-sound";

const opt = (k: string, d: string) => {
  const i = process.argv.indexOf(k);
  return i < 0 ? d : process.argv[i + 1]!;
};
const IN = opt("--in", "remote-results/promo-atlantis-nuit");
const OUT = opt("--out", "remote-results/atlantis-nuit");
const MUSIC = opt("--music", "remote-results/music");
const SDR_ONLY = process.argv.includes("--sdr");
mkdirSync(OUT, { recursive: true });
const FPS = 24;
/** the last shot into the black [s] (the shots cut end to end first, below: one piece) */
const TO_BLACK = 2;
const END_S = 12.5;
const TITLE_S = 5.6;
const CREDITS_S = 4;
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/** the take's shots, and (a repair) some frames' exposure moved [their number from 0: EV] */
const { shots, ev: EV = {} } = (await Bun.file(join(IN, "shots.json")).json()) as {
  shots: { name: string; frames: number[] }[];
  ev?: Record<string, number>;
};
const W = opt("--width", "1920"),
  H = String((Number(W) * 9) / 16);
const at: number[] = [];
let t = 0;
const pieces = shots.map((s, i) => {
  const from = (s.frames[0]! - 1) / FPS,
    to = s.frames[2]! / FPS;
  at.push(t);
  t += to - from - (i === shots.length - 1 ? TO_BLACK : 0);
  return { from, to };
});
const black = t;
const total = black + END_S;

const SOUND: FilmSound = {
  music: [
    { theme: "orbit-drift", from: "nuit-1", to: "nuit-1", db: -8, fadeIn: 2.5, fadeOut: 7 },
    { theme: "orbit-drift", from: "nuit-3", to: "noir", db: -5, in: 7, at: 31.5, fadeIn: 7, fadeOut: 0.01 },
  ],
  radio: [
    { shot: "nuit-1", at: 5.6, id: "flight", text: "Ten. Nine. Eight. Seven. We have a go for main engine start." },
    { shot: "nuit-2", at: 6.8, id: "flight", text: "Booster ignition, and lift-off of space shuttle Atlantis." },
  ],
};
// (the black's own silence, a shot like the others for the sound)
const quiet = join(OUT, "noir.wav");
await $`ffmpeg -v error -y -f lavfi -i anullsrc=r=48000:cl=stereo -t ${END_S} ${quiet}`;
const sound = await filmSound({
  sound: SOUND,
  shots: [
    ...shots.map((s, i) => ({
      ...{ name: s.name, wav: join(IN, "film.wav"), from: pieces[i]!.from, at: at[i]!, s: pieces[i]!.to - pieces[i]!.from },
      ...{ fadeIn: i ? 0.01 : 1.5, fadeOut: i === shots.length - 1 ? 5 : 0.01 },
    })),
    { name: "noir", wav: quiet, from: 0, at: black, s: END_S, fadeIn: 0.05, fadeOut: 0.05 },
  ],
  ...{ total, fps: FPS, out: join(OUT, "sound"), music: MUSIC },
});
// (the whole let go under the credits)
const mix = join(OUT, "sound", "final.wav");
await $`ffmpeg -v error -y -i ${sound} -af afade=t=out:st=${total - 4.5}:d=4.5 ${mix}`;

const env = { ...process.env, PROMO_INTRO_W: W, PROMO_INTRO_H: H, PROMO_INTRO_FPS: String(FPS) };
const title = join(OUT, "titre.mov"),
  hero = join(OUT, "kerr.mov"),
  credits = join(OUT, "credits.mov");
/** a card in the game's fonts, drawn by Chrome over nothing, faded in and out: a clip with its alpha (promo-cut.ts `clip`) */
const card = async (file: string, s: number, css: string, html: string) => {
  const page = `${file}.html`,
    png = `${file}.png`;
  await Bun.write(
    page,
    `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="file://${resolve("src/fonts.css")}"><style>
      html, body { margin: 0; width: 1920px; height: 1080px; background: transparent; overflow: hidden; text-align: center; color: #fff;
        font-family: Rajdhani, sans-serif; text-shadow: 0 0 26px rgba(255,190,120,.35), 0 1px 5px rgba(0,0,0,.6); } ${css}</style>${html}`,
  );
  // (Chrome may exit non-zero after writing it: the file decides)
  rmSync(png, { force: true });
  const flags = ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", "--virtual-time-budget=3000"];
  await $`${CHROME} ${flags} --user-data-dir=${resolve(OUT, "chrome")} --default-background-color=00000000 --window-size=1920,1080 --screenshot=${resolve(png)} file://${resolve(page)}`
    .quiet()
    .nothrow();
  if (!existsSync(png)) throw Error(`Chrome wrote no ${png}`);
  const vf = `scale=${W}:${H},format=yuva444p10le,fade=in:st=0:d=1.1:alpha=1,fade=out:st=${s - 1.1}:d=1.1:alpha=1`;
  await $`ffmpeg -v error -y -loop 1 -framerate ${FPS} -t ${s} -i ${png} -vf ${vf} -c:v prores_ks -profile:v 4 ${file}`;
};
await card(
  title,
  TITLE_S,
  `b { display: block; margin-top: 205px; font: 600 118px/1 Rajdhani; letter-spacing: .46em; margin-right: -.46em; }
   i { display: block; margin-top: 26px; font: 500 34px/1 Rajdhani; letter-spacing: .3em; margin-right: -.3em; color: #ffc27a; }`,
  "<b>ATLANTIS</b><i>KENNEDY · PAS DE TIR 39A</i>",
);
await card(
  credits,
  CREDITS_S,
  "p { margin: 0 0 16px; font: 500 28px/1.3 Rajdhani; letter-spacing: .06em; opacity: .85; } p:first-child { margin-top: 440px; font-size: 32px; }",
  `<p>Images calculées une à une par le moteur du jeu, en WebGPU</p>
   <p>Navette : FlightGear, SpaceShuttle (GPL v2) · Relief et images : USGS, Copernicus (ESA WorldCover, EOX)</p>
   <p>© OpenStreetMap contributors (ODbL) · © OpenMapTiles · Overture Maps · Voix de la radio synthétiques</p>`,
);
await $`bun scripts/promo-intro.ts hero ${hero}`.env(env);
const noir = join(OUT, "noir.mp4");
await $`ffmpeg -v error -y -f lavfi -i color=black:s=${W}x${H}:r=${FPS} -t ${END_S} -c:v libx264 -pix_fmt yuv420p ${noir}`;

/** the shots' frames (shots.json) end to end, an HDR10 take graded (hdr-grade.ts), each shot its own exposure moved [EV]: the SDR image, or the HDR10 one with its shadows */
const SHOT_EV: Record<string, number> = { "nuit-1": 0.8 };
const HDR_TAKE = join(IN, "film-hdr.mp4");
const prepared = async (hdr: boolean) => {
  const take = existsSync(HDR_TAKE) ? HDR_TAKE : null;
  const kind = hdr ? "hdr10" : "sdr",
    file = join(OUT, `etalonne-${kind}.mp4`);
  // (the runs of frames of one exposure: a shot, cut where a frame has its own)
  const runs: { a: number; b: number; ev: number }[] = [];
  for (const s of shots)
    for (let n = s.frames[0]! - 1; n < s.frames[2]!; n++) {
      const ev = (SHOT_EV[s.name] ?? 0) + (EV[n] ?? 0),
        last = runs.at(-1);
      if (last && last.b === n && last.ev === ev) last.b = n + 1;
      else runs.push({ a: n, b: n + 1, ev });
    }
  const g: string[] = [
    `[0:v]scale=in_color_matrix=${take ? "bt2020" : "bt709"}:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int,format=gbrp16le,split=${runs.length}${runs.map((_, i) => `[i${i}]`).join("")}`,
  ];
  for (const [i, r] of runs.entries()) {
    const cube = join(OUT, "cubes", `${kind}-${r.ev.toFixed(3)}.cube`);
    if (take) await Bun.write(cube, gradeCube(kind, 4, 65, r.ev));
    g.push(`[i${i}]trim=start_frame=${r.a}:end_frame=${r.b},setpts=PTS-STARTPTS${take ? `,lut3d=${cube}:interp=tetrahedral` : ""}[o${i}]`);
  }
  const out = hdr
    ? "bt2020:out_range=tv,format=yuv420p10le"
    : // (the take's own tags off its frames: the SDR film said PQ, a player would have shown it as such)
      "bt709:out_range=tv:sws_dither=ed,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv,sidedata=mode=delete:type=MASTERING_DISPLAY_METADATA,sidedata=mode=delete:type=CONTENT_LIGHT_LEVEL";
  g.push(`${runs.map((_, i) => `[o${i}]`).join("")}concat=n=${runs.length},setpts=N/${FPS}/TB,scale=out_color_matrix=${out}[v]`);
  const tags = hdr ? ["bt2020", "smpte2084", "bt2020nc"] : ["bt709", "bt709", "bt709"];
  const enc = hdr
    ? ["-c:v", "libx265", "-preset", "ultrafast", "-crf", "7", "-tag:v", "hvc1", "-x265-params", `log-level=error:${x265Hdr10Params(812)}`]
    : ["-c:v", "libx264", "-preset", "fast", "-crf", "8"];
  await $`ffmpeg -v error -y -i ${take ?? join(IN, "film.mp4")} -filter_complex ${g.join(";")} -map [v] -r ${FPS} ${enc} -color_primaries ${tags[0]} -color_trc ${tags[1]} -colorspace ${tags[2]} -color_range tv ${file}`;
  // (every frame there: runs of one frame, their times lost at the join, were dropped — 27 Dec 2026)
  const n = Number.parseInt(await $`ffprobe -v error -show_entries stream=nb_frames -select_streams v -of csv=p=0 ${file}`.text(), 10),
    want = runs.reduce((k, r) => k + r.b - r.a, 0);
  if (n !== want) throw Error(`${file}: ${n} frames, not ${want}`);
  return file;
};

/** a film's brightest luma, one frame a second, before the credits' white cards */
const brightest = async (file: string) => {
  const said =
    await $`ffmpeg -v error -i ${file} -t ${black - 1} -vf fps=1,signalstats,metadata=print:key=lavfi.signalstats.YMAX:file=- -an -f null -`.text();
  return Math.max(...[...said.matchAll(/YMAX=(\d+)/g)].map((m) => Number(m[1])));
};

for (const hdr of SDR_ONLY ? [false] : process.argv.includes("--hdr") ? [true] : [false, true]) {
  const src = await prepared(hdr);
  const mute = join(OUT, `image-${hdr ? "hdr10" : "sdr"}.mp4`);
  const cut = join(OUT, `cut-${hdr ? "hdr10" : "sdr"}.json`);
  await Bun.write(
    cut,
    JSON.stringify(
      {
        ...{ out: mute, width: Number(W), height: Number(H), fps: FPS, fadeIn: 1.5, hdr },
        pieces: [
          { src, from: 0, to: black + TO_BLACK },
          { src: noir, from: 0, to: END_S, fade: TO_BLACK, transition: "fadeblack" },
        ],
        cards: [
          { at: 1.4, dur: TITLE_S, title: "ATLANTIS", clip: title },
          { at: black + 1.9, dur: 5.4, title: "KERR", clip: hero },
          { at: black + 7.6, dur: CREDITS_S, title: "crédits", clip: credits },
        ],
      },
      null,
      1,
    ),
  );
  await $`bun scripts/promo-cut.ts ${cut}`;
  const out = join(OUT, `atlantis-nuit-${hdr ? "hdr10" : "sdr"}.mp4`);
  await $`ffmpeg -v error -y -i ${mute} -i ${mix} -map 0:v -map 1:a -c:v copy ${hdr ? ["-tag:v", "hvc1"] : []} -c:a aac -b:a 256k -movflags +faststart ${out}`;
  // (every frame there — one black one more at the end, HDR10's last join rounded —, and the lights the graded take has: HDR10 taken for SDR on the way came out at a tenth of them — 27 Dec 2026)
  const n = Number.parseInt(await $`ffprobe -v error -select_streams v -show_entries stream=nb_frames -of csv=p=0 ${out}`.text(), 10);
  if (Math.abs(n - total * FPS) > 1.01) throw Error(`${out}: ${n} frames, not ${Math.round(total * FPS)}`);
  const [is, was] = [await brightest(out), await brightest(src)];
  if (Math.abs(is / was - 1) > 0.05) throw Error(`${out}: its brightest luma ${is}, the graded take's ${was}`);
  const p =
    await $`ffprobe -v error -show_entries format=duration:stream=codec_name,width,height,pix_fmt,color_transfer -of json ${out}`.json();
  console.log(out, JSON.stringify(p.streams), `${p.format.duration} s, ${total.toFixed(2)} s expected`);
}
