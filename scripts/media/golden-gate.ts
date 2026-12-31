#!/usr/bin/env bun
/**
 * The Golden Gate at the golden hour, a few clouds (Sam, 31 Dec 2026: « teste une vue cinematique du pont de san fransisco sur le cloud pc,
 * avec des nuages parsemes, golden hour, beautiful »): three framings, one slow move filmed frame by frame, the same move played live and
 * its true rate. The films' own director (tests/e2e/lib/director.ts) on any Chrome driven over DevTools — this machine's (--rehearse) or
 * kerr-cloud's (docs/VIDEOS-PROMO.md §17).
 *
 *   bun scripts/media/golden-gate.ts --rehearse --scout [--shots a,b,c]        three pictures of each framing (its start, middle, end)
 *   bun scripts/media/golden-gate.ts [--port 9222 --url http://localhost:3078/ --gpu nvidia] --film a [--seconds 18] [--fps 24] [--stills g:0.5,h:1]
 *       --out <folder>: golden-gate.mp4 (--max-mb 20), the stills, live.json; the frames in --work (/tmp/golden-gate)
 *   --budget-s 1150: what is left of the machine's time; the film first, then the live play, then the stills
 */
import { copyFileSync, existsSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Director, type PathKey, pathAt } from "../../tests/e2e/lib/director";
import { effectSun, sunsetMoment } from "../../tests/e2e/lib/promo-earth-effects";
import { rehearsal, RemoteChrome, say, seconds } from "../lib/remote-chrome";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? (process.argv[i + 1] ?? d) : d;
};
const has = (k: string) => process.argv.includes(`--${k}`);

const sky = (o: Record<string, number>) => ({
  ...{
    wxFogTop: 0,
    wxVisibility: 45000,
    wxSpeed: 4,
    wxGust: 0,
    wxTurbulence: 0,
    wxShear: 0,
    wxRain: 0,
    wxLightning: 0,
    wx1Cover: 0,
    wx2Cover: 0,
    wx3Cover: 0,
  },
  ...o,
});
interface Framing {
  label: string;
  /** the evening — `rise`: the morning —, and the Sun's height over the bridge at the shot's start [°] */
  day: string;
  rise?: boolean;
  sun: number;
  sky: Record<string, number>;
  ev: number;
  shafts: number;
  keys: PathKey[];
}
const place = (lat: number, lon: number, h: number) => ({ lat, lon, h });
export const FRAMINGS: Record<string, Framing> = {
  a: {
    label: "from the ocean up past the north tower, the city behind",
    day: "2026-07-10",
    sun: 7,
    sky: sky({ wx1Base: 1200, wx1Depth: 650, wx1Cover: 26 }),
    ev: 0,
    shafts: 100,
    keys: [
      { u: 0, at: place(37.8222, -122.4925, 38), look: place(37.8203, -122.4786, 112), fov: 38 },
      { u: 0.5, at: place(37.8246, -122.4902, 95), look: place(37.8186, -122.4758, 100), fov: 38 },
      { u: 1, at: place(37.8266, -122.4872, 185), look: place(37.8165, -122.47, 88), fov: 38 },
    ],
  },
  b: {
    label: "against the light, from the bay, the Sun under the main cable",
    day: "2026-07-10",
    sun: 5,
    sky: sky({ wxVisibility: 32000, wx1Base: 1300, wx1Depth: 900, wx1Cover: 32 }),
    ev: 0,
    shafts: 100,
    keys: [
      { u: 0, at: place(37.8128, -122.4592, 22), look: place(37.8197, -122.4787, 104), fov: 38 },
      { u: 1, at: place(37.8146, -122.4644, 40), look: place(37.8197, -122.4787, 112), fov: 38 },
    ],
  },
  c: {
    label: "from over the Marin Headlands, the raking light of October, the city beyond",
    day: "2026-10-10",
    sun: 7,
    sky: sky({ wx1Base: 1100, wx1Depth: 600, wx1Cover: 26 }),
    ev: 0,
    shafts: 100,
    keys: [
      { u: 0, at: place(37.8335, -122.494, 350), look: place(37.8155, -122.4745, 60), fov: 36 },
      { u: 1, at: place(37.8322, -122.4885, 300), look: place(37.8145, -122.4738, 70), fov: 36 },
    ],
  },
};

// (31 Dec 2026, the first scouting: from the ocean the data's own pieces of the bridge show — a building's walls on the north tower, slabs
// under the deck —, against July's Sun the headlands' jagged shore: these three instead, the strait open behind)
Object.assign(FRAMINGS, {
  d: {
    label: "December's Sun going down on the ocean, between the deck and the cables, from the bay",
    day: "2026-12-31",
    sun: 4.2,
    // (clouds strewn on two floors: small cumulus, a mackerel sky over them)
    sky: sky({ wxVisibility: 42000, wx1Base: 1500, wx1Depth: 700, wx1Cover: 24, wx2Base: 4200, wx2Depth: 500, wx2Cover: 30 }),
    ev: 1,
    shafts: 100,
    // (a seam in the game's sea runs from under the camera towards 215°, the wider the lower the eye; higher, a dark band cuts the Sun's
    // path: 24 to 36 m up, the picture's left edge past 220° and its bottom at 11° down leave both out)
    keys: [
      { u: 0, at: place(37.8268, -122.4584, 24), look: place(37.82146, -122.4768, 193), fov: 33 },
      { u: 1, at: place(37.8255, -122.4608, 36), look: place(37.82146, -122.4768, 199), fov: 33 },
    ],
  },
  e: {
    label: "the telephoto from over Marin, the towers before the city",
    day: "2026-10-10",
    sun: 6,
    sky: sky({ wx1Base: 1300, wx1Depth: 600, wx1Cover: 26 }),
    ev: 0,
    shafts: 100,
    keys: [
      { u: 0, at: place(37.8325, -122.4925, 470), look: place(37.8206, -122.4752, 90), fov: 25 },
      { u: 1, at: place(37.8306, -122.4897, 420), look: place(37.8197, -122.4745, 90), fov: 27 },
    ],
  },
  f: {
    label: "high over the bay, October's Sun in the strait, its path under the bridge",
    day: "2026-10-10",
    sun: 5,
    sky: sky({ wxVisibility: 36000, wx1Base: 1500, wx1Depth: 700, wx1Cover: 28 }),
    ev: 1,
    shafts: 100,
    keys: [
      { u: 0, at: place(37.8232, -122.452, 330), look: place(37.8185, -122.4795, 95), fov: 34 },
      { u: 1, at: place(37.8226, -122.4565, 260), look: place(37.8185, -122.4795, 100), fov: 34 },
    ],
  },
} satisfies Record<string, Framing>);
Object.assign(FRAMINGS, {
  g: {
    label: "the telephoto from Alcatraz, October's Sun large between the towers",
    day: "2026-10-10",
    sun: 2.6,
    sky: sky({ wxVisibility: 45000, wx1Base: 1500, wx1Depth: 700, wx1Cover: 20, wx2Base: 4200, wx2Depth: 500, wx2Cover: 26 }),
    ev: 0.8,
    shafts: 100,
    keys: [
      { u: 0, at: place(37.8258, -122.4305, 26), look: place(37.8205, -122.4787, 290), fov: 17 },
      { u: 1, at: place(37.8256, -122.4325, 30), look: place(37.8205, -122.4787, 285), fov: 17 },
    ],
  },
  h: {
    label: "from over Baker Beach, the evening on the bridge's ocean side, the hills beyond",
    day: "2026-10-10",
    sun: 7,
    sky: sky({ wxVisibility: 45000, wx1Base: 1500, wx1Depth: 700, wx1Cover: 24, wx2Base: 4200, wx2Depth: 500, wx2Cover: 24 }),
    ev: 0.3,
    shafts: 100,
    keys: [
      { u: 0, at: place(37.8068, -122.4905, 170), look: place(37.8197, -122.4785, 105), fov: 30 },
      { u: 1, at: place(37.808, -122.4885, 140), look: place(37.8197, -122.4785, 110), fov: 30 },
    ],
  },
} satisfies Record<string, Framing>);
// (31 Dec 2026, Sam's choice: the red bridge in the light, the Sun low behind the camera. At sunrise, then, from the bay: June's Sun rises at 65°,
// the bridge stands towards 250°, the ocean behind it. The data's doubles on the ocean side — a facade on the north tower, slabs — stay hidden, and
// no path of the Sun on the water before the camera: neither its dark band nor its patch at the horizon)
Object.assign(FRAMINGS, {
  i: {
    label: "June's sunrise behind the camera, the red bridge whole in its light, the ocean beyond",
    day: "2026-06-21",
    rise: true,
    sun: 5,
    sky: sky({ wxVisibility: 45000, wx1Base: 1500, wx1Depth: 700, wx1Cover: 22, wx2Base: 4200, wx2Depth: 500, wx2Cover: 24 }),
    ev: 0.3,
    shafts: 100,
    keys: [
      { u: 0, at: place(37.8262, -122.457, 32), look: place(37.8199, -122.4786, 266), fov: 30 },
      { u: 1, at: place(37.8248, -122.4605, 52), look: place(37.8199, -122.4786, 249), fov: 30 },
    ],
  },
  // (nearer, the south tower large and the span going off to the ocean: the ridge of Marin, where the far forest stands over the ground drawn, is
  // out of the picture)
  j: {
    label: "June's sunrise behind the camera, the south tower large, its span going off to the ocean",
    day: "2026-06-21",
    rise: true,
    sun: 5,
    sky: sky({ wxVisibility: 45000, wx1Base: 1500, wx1Depth: 700, wx1Cover: 22, wx2Base: 4200, wx2Depth: 500, wx2Cover: 24 }),
    ev: 0.3,
    shafts: 100,
    keys: [
      { u: 0, at: place(37.8212, -122.464, 30), look: place(37.81434, -122.479, 172), fov: 32 },
      { u: 1, at: place(37.82, -122.4672, 55), look: place(37.8146, -122.479, 165), fov: 32 },
    ],
  },
  // (j's light, the eye kept 30 m up — from 42 m a dark line shows on the horizon —, the picture's bottom at 5.5° down and its left edge past
  // 222°: the seam of the sea stays out; its right edge short of 266°, where Point Bonita's trees stand in the air. The ships off below:
  // eight dark things stood in the sky over the southern road, not known to be theirs)
  k: {
    label: "June's sunrise behind the camera, low over the bay, the south tower and its span going off to the ocean",
    day: "2026-06-21",
    rise: true,
    sun: 5,
    sky: sky({ wxVisibility: 45000, wx1Base: 1500, wx1Depth: 700, wx1Cover: 22, wx2Base: 4200, wx2Depth: 500, wx2Cover: 24 }),
    ev: 0.3,
    shafts: 100,
    keys: [
      { u: 0, at: place(37.8212, -122.464, 30), look: place(37.8152, -122.479, 199), fov: 24 },
      { u: 1, at: place(37.8196, -122.4665, 30), look: place(37.8152, -122.479, 146), fov: 22 },
    ],
  },
} satisfies Record<string, Framing>);
/** other skies over a framing (--try d:beau): what the clouds look like there */
const SKIES: Record<string, Record<string, unknown>> = {
  beau: { ...sky({ wx1Base: 1100, wx1Depth: 500, wx1Cover: 18 }) },
  haut: { ...sky({ wxVisibility: 45000, wx1Base: 1900, wx1Depth: 1100, wx1Cover: 34 }) },
  voile: { ...sky({ wx1Base: 1500, wx1Depth: 700, wx1Cover: 22, wx2Base: 4200, wx2Depth: 500, wx2Cover: 30 }) },
  carte: { weather: "fair", earthClouds: 0.35, cloudForm: "auto" },
  mer: { nearSea: "high" },
  moyenne: { nearSea: "medium" },
  trains: { nearSea: "off", seaFft: false },
  calme: { nearSea: "off", seaFft: true, seaState: "calm" },
  agitee: { nearSea: "off", seaState: "moderate" },
  auto: { nearSea: "off", seaState: "auto", earthRasterShading: "auto" },
  tide: { nearSea: "off", tide: "off" },
};

const OUT = arg("out", "remote-results/golden-gate");
const WORK = arg("work", "/tmp/golden-gate");
const BUDGET_S = Number(arg("budget-s", "7200"));
const FPS = Number(arg("fps", "24"));
let SECONDS = Number(arg("seconds", "18"));
for (const d of [OUT, WORK]) mkdirSync(d, { recursive: true });
const here = has("rehearse") ? await rehearsal("golden-gate") : null;
const c = await RemoteChrome.open(here?.port ?? arg("port", "19222"), OUT, arg("gpu", ""));
const report: Record<string, unknown> = { utc: new Date().toISOString() };
const left = () => BUDGET_S - seconds();
/** (written at each phase: a machine stopped before the end leaves what was done, and says it) */
const told = () => writeFileSync(join(OUT, "report.json"), JSON.stringify({ ...report, seconds: Math.round(seconds()) }, null, 1));

/** the instant of a morning, between two, when the rising Sun stands at `alt` [°] */
function sunriseMoment(eye: PathKey["at"], alt: number, from: number, to: number) {
  let [lo, hi] = [from, to];
  if (effectSun(eye, lo).alt > alt || effectSun(eye, hi).alt < alt)
    throw new Error(`the Sun does not rise past ${alt}° between these hours`);
  while (hi - lo > 100) {
    const mid = (lo + hi) / 2;
    if (effectSun(eye, mid).alt < alt) lo = mid;
    else hi = mid;
  }
  return Math.round(hi);
}
/** the light and sky of its hour, the camera alone over the bridge */
async function stage(f: Framing) {
  const eye = f.keys[0]!.at;
  const ms = f.rise
    ? sunriseMoment({ ...eye, h: 100 }, f.sun, Date.parse(`${f.day}T12:00:00Z`), Date.parse(`${f.day}T18:00:00Z`))
    : sunsetMoment(
        { ...eye, h: 100 },
        f.sun,
        `${new Date(Date.parse(`${f.day}T12:00:00Z`)).toISOString().slice(0, 10)}T00:00:00Z`,
        `${f.day}T03:40:00Z`,
      );
  await c.js(`(() => {
    Object.assign(__bh.settings, { traffic: false, seaLife: false, ship: false, autosave: false, dof: false, tide: "mean", wind: 1, detailReach: "veryFar", earthScenery: "high", earthOrtho: true, earthOverture: true,
      earthPipeline: "raster", weather: "custom", cloudForm: "cumulus", cloudDetail: "ultra", volumetricClouds: true, nearSea: "off", sunShafts: ${f.shafts}, exposure: ${f.ev}, showFps: false }, ${JSON.stringify(f.sky)});
    __bh.renderer.debugSkipShip = true; __bh.renderer.stage0On = false;
    __bh.game.setDate(${JSON.stringify(new Date(ms).toISOString())});
    __bh.game.orbitOver("earth", ${eye.lat}, ${eye.lon}, { altKm: 400, inc: 51.6 }); __bh.game.warp(1); __bh.freeze(true); __bh.refresh(); return 1; })()`);
  say(`« ${f.label} »: ${new Date(ms).toISOString()}, the Sun ${f.sun}° up`);
}
const still = (keys: PathKey[], u: number): PathKey[] => {
  const p = pathAt(keys, u);
  const k = { at: p.at, look: p.look!, fov: p.fov, roll: p.roll };
  return [
    { u: 0, ...k },
    { u: 1, ...k },
  ];
};

const D = new Director(
  {
    js: <T>(e: string) => c.js<T>(e),
    cdp: {
      send: <T>(m: string, p?: Record<string, unknown>, s?: number) => c.send(m, p ?? {}, s ? s * 1000 : 0) as Promise<T>,
      on: () => () => {},
    },
  },
  { filmDir: WORK, log: (t) => say(t) },
);
let count = 0;
const roll = async (s: number) => {
  await D.roll(s);
  count += Math.round(s * D.fps);
};
const frame = (n: number) => join(WORK, "frames", `${String(n).padStart(5, "0")}.png`);
const ffmpeg = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
const jpeg = (from: string, to: string) => {
  if (existsSync(ffmpeg)) Bun.spawnSync([ffmpeg, "-y", "-v", "error", "-i", from, "-q:v", "1", "-pix_fmt", "yuvj444p", to]);
  else copyFileSync(from, to.replace(/\.jpg$/, ".png"));
};
let bad = 0;
try {
  await c.game(here?.url ?? arg("url", "https://samlepirate.org/"), "game:artemis", "__bh.camera.piloting");
  report.machine = await c.machine();
  await c.card("the game's start");
  const names = has("scout") ? arg("shots", "a,b,c").split(",") : [arg("film", "a")];
  await stage(FRAMINGS[names[0]!]!);
  await D.recordPromo({
    fps: FPS,
    width: 1920,
    height: 1080,
    pixelRatio: 1,
    scale: Number(arg("scale", "1")),
    subsampling: 1,
    shading: "every",
    flare: 0,
    audio: false,
    dataS: 30,
    shotDataS: Number(arg("data-s", "150")),
    shutter: 0.25,
  });
  if (has("scout")) {
    for (const n of names) {
      const f = FRAMINGS[n]!;
      if (n !== names[0]) await stage(f);
      for (const u of arg("at", "0,0.5,1").split(",").map(Number)) {
        await D.play({ kind: "path", keys: still(f.keys, u), hold: 1, label: `${n} ${u}` });
        await D.exposed();
        await roll(12 / FPS);
        jpeg(frame(count), join(OUT, `${n}-${u}.jpg`));
        say(`image: ${OUT}/${n}-${u}.jpg`);
      }
      for (const t of arg("try", "")
        .split(",")
        .filter((x) => x.startsWith(`${n}:`))) {
        const name = t.split(":")[1]!;
        await c.js(`(Object.assign(__bh.settings, ${JSON.stringify(SKIES[name])}), __bh.refresh(), 1)`);
        await D.play({ kind: "path", keys: still(f.keys, Number(arg("try-u", "0.5"))), hold: 1, label: `${n} ${name}` });
        await D.exposed();
        await roll(12 / FPS);
        jpeg(frame(count), join(OUT, `${n}-ciel-${name}.jpg`));
        say(`image: ${OUT}/${n}-ciel-${name}.jpg`);
      }
    }
  } else {
    const n = names[0]!;
    const f = FRAMINGS[n]!;
    // (the move's three places seen before it is filmed: their ground, their buildings asked for and in)
    for (const u of [0, 0.5, 1]) {
      await D.play({ kind: "path", keys: still(f.keys, u), hold: 1, label: `loading ${u}` });
      await roll(1 / FPS);
    }
    // (a still first, whatever comes after)
    await D.exposed();
    // (the first frames wait for the kernels and the data: not timed — 3.2 s a frame told on the L4, 1.3 in truth, 8 s filmed for 18)
    await roll(12 / FPS);
    let t0 = seconds();
    await roll(12 / FPS);
    const perFrame = (seconds() - t0) / 12;
    jpeg(frame(count), join(OUT, `golden-gate-${n}.jpg`));
    report.stills = [`golden-gate-${n}.jpg`];
    // (too slow a card: a shorter move, not one cut — 150 s kept for the film's coding, the live play, the other stills)
    const most = Math.floor((left() - 330) / (perFrame * FPS));
    if (most < SECONDS) say(`${perFrame.toFixed(2)} s a frame: ${Math.max(8, most)} s filmed, not ${SECONDS}`);
    SECONDS = Math.max(8, Math.min(SECONDS, most));
    report.framing = { label: f.label, sPerFrame: +perFrame.toFixed(2) };
    told();
    const from = count;
    await D.play({ kind: "path", keys: f.keys, hold: SECONDS, label: f.label });
    await D.exposed();
    t0 = seconds();
    await roll(SECONDS);
    report.film = { framing: n, seconds: SECONDS, fps: D.fps, frames: count - from, renderS: +(seconds() - t0).toFixed(1) };
    say(`the film: ${count - from} frames in ${(seconds() - t0).toFixed(0)} s`);
    // (light enough for Sam's network: a quality held, a lighter one if it is too big)
    told();
    const mp4 = join(WORK, "golden-gate.mp4");
    for (const crf of [17, 20, 23, 26]) {
      const r = Bun.spawnSync([
        ffmpeg,
        "-y",
        "-v",
        "error",
        "-start_number",
        String(from + 1),
        "-framerate",
        String(D.fps),
        "-i",
        join(WORK, "frames", "%05d.png"),
        "-frames:v",
        String(count - from),
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        String(crf),
        "-pix_fmt",
        "yuv420p",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-movflags",
        "+faststart",
        mp4,
      ]);
      if (r.exitCode) throw new Error(`ffmpeg: ${r.stderr.toString().slice(0, 300)}`);
      const mb = statSync(mp4).size / 1e6;
      Object.assign(report.film as object, { crf, mb: +mb.toFixed(1) });
      if (mb <= Number(arg("max-mb", "20"))) break;
    }
    copyFileSync(mp4, join(OUT, "en-cours.mp4"));
    renameSync(join(OUT, "en-cours.mp4"), join(OUT, "golden-gate.mp4"));
    told();

    // the same move as a player's screen has it: the game's own pace, its settings of the film kept, an image counted when the card has
    // drawn it (completedFrames), over the page's frames
    const live = async (settings: Record<string, unknown>, label: string) => {
      const path = Array.from({ length: 301 }, (_, i) => {
        const p = pathAt(f.keys, i / 300);
        return [p.at.lat, p.at.lon, p.at.h, p.look!.lat, p.look!.lon, p.look!.h, p.fov];
      });
      return c.js<Record<string, unknown>>(`(async () => {
        Object.assign(__bh.settings, ${JSON.stringify(settings)}); __bh.film.stop?.(); __bh.freeze(false); __bh.game.warp(1);
        const P = ${JSON.stringify(path)}, R = __bh.renderer, raf = () => new Promise((q) => requestAnimationFrame(q));
        const eye = (u) => { const x = Math.min(299.999, u * 300), i = Math.floor(x), w = x - i, m = P[i].map((v, k) => v + (P[i + 1][k] - v) * w);
          const [la, lo, h, tla, tlo, th, fov] = m, r = Math.PI / 180, e = (tlo - lo) * 111320 * Math.cos(la * r), n = (tla - la) * 110990;
          __bh.film.eye(la, lo, h - 32, Math.atan2(e, n) / r, Math.atan2(th - h, Math.hypot(e, n)) / r, fov, 0); };
        for (let t = performance.now(); performance.now() - t < 6000; ) { eye(0); await raf(); }
        const at = []; let last = R.completedFrames; const t0 = performance.now();
        for (;;) { const t = performance.now(), u = (t - t0) / ${SECONDS * 1000}; if (u >= 1) break; eye(u); await raf(); const n = R.completedFrames; if (n > last) { at.push(performance.now()); last = n; } }
        const d = at.slice(1).map((v, i) => v - at[i]).sort((a, b) => a - b), g = R.frameTelemetry.durationsMs.slice(-200).sort((a, b) => a - b);
        const q = (a, p) => +(a[Math.min(a.length - 1, Math.floor(p * a.length))] ?? 0).toFixed(1);
        return { label: ${JSON.stringify(label)}, images: at.length, seconds: ${SECONDS}, mean: +(at.length / ${SECONDS}).toFixed(1), medianMs: q(d, 0.5), p95Ms: q(d, 0.95), worstMs: q(d, 1), gpuMedianMs: q(g, 0.5), grain: R.realtimeBlockNow, size: [document.querySelector("#view")?.width, document.querySelector("#view")?.height] };
      })()`);
    };
    await D.stop().catch(() => null);
    await stage(f);
    await c.js(`(document.body.classList.add("hide-ui"), 1)`);
    const lives: unknown[] = [];
    for (const [label, s] of [
      [
        "as a player has it: the game's automatic quality",
        { quality: "game", dynamicResolution: true, realtimeSubsampling: "auto", fpsCap: "off" },
      ],
      ["the film's quality, played live", { dynamicResolution: false, realtimeSubsampling: 1, earthRasterShading: "every", fpsCap: "off" }],
    ] as const) {
      if (left() < SECONDS + 40) break;
      const r = await live(s, label).catch((e: Error) => ({ label, error: e.message.slice(0, 200) }));
      say(JSON.stringify(r));
      lives.push(r);
    }
    report.live = lives;
    told();

    // the stills, last: the film's own framings first
    const wanted = arg("stills", "g:0.5,h:1").split(",");
    count = 0;
    let on = "";
    for (const w of wanted) {
      const [k, u] = w.split(":") as [string, string];
      if (left() < 60) break;
      const g = FRAMINGS[k]!;
      if (k !== on) await stage(g);
      if (!on)
        await D.recordPromo({
          fps: FPS,
          width: 1920,
          height: 1080,
          pixelRatio: 1,
          scale: Number(arg("scale", "1")),
          subsampling: 1,
          shading: "every",
          flare: 0,
          audio: false,
          dataS: 20,
          shotDataS: Math.min(120, Math.max(20, left() - 60)),
          shutter: 0,
        });
      on = k;
      await D.play({ kind: "path", keys: still(g.keys, Number(u)), hold: 1, label: w });
      await D.exposed();
      await roll(6 / FPS);
      jpeg(frame(count), join(OUT, `golden-gate-${k}.jpg`));
      say(`image: ${OUT}/golden-gate-${k}.jpg`);
      (report.stills as string[]).push(`golden-gate-${k}.jpg`);
      told();
    }
  }
  await c.card("the end");
} catch (e) {
  bad = 1;
  report.error = (e as Error).message;
  say(`ERROR: ${(e as Error).stack?.slice(0, 600)}`);
  await c.shot("error").catch(() => {});
} finally {
  told();
  await c.close();
  await here?.stop();
}
process.exit(bad);
