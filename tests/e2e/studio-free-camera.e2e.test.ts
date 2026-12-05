import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { geodeticToCart, WGS84_A, WGS84_F } from "../../src/system/ellipsoid";
import { M_METRES } from "../../src/units";
import { App, E2E, stopServer } from "./lib/app";
import { lookFrom, type PathKey, pathAt } from "./lib/director";

// PLAN-RENDU-VIDEO-AAA RV12 (5 Dec 2026, Sam: « assure-toi que ça fonctionne aussi quand il n'y a pas l'avion : fais une vidéo
// cinématique du pont de SF au coucher de soleil, et du terminateur de la Lune »). The player's path (D6) with no craft at all
// (`settings.ship` off): the free camera moved along a path while ● records — each frame the eye set as the player's free camera is
// (`__bh.film.eye`, a Catmull-Rom path eased in and out, the look held on a point) —, ● again, then Render › Video › the recording,
// filmed by the Studio in Full HD at constant quality, with its sound. Two films:
//   1. the Golden Gate at sunset under the « cloudy » weather (10 Jul 2026, the Sun 2–3° high in the west-north-west — the clouds lit
//      from below, their shafts of light), the eye swept from over the Pacific round to
//      the bridge's south side, the look held between its towers;
//   2. the Moon's terminator in the framing of the game's scene « Moon: the terminator from orbit » (Sam, 5 Dec 2026: its eye 300 km
//      up, the half-lit limb ahead): the scene's camera read back, then glided 150 km on along its heading, 300 → 240 km.
//      (`FREE_ONLY=moon`: this film alone)
// For each: no craft flown (asserted before, during, after); the recording's length and frames; the film's frames all made, its file
// read back (ffprobe: frames, sound, no decoding error); the camera's motion in the film (its first and last stills differ: the
// recording replays the free camera); the stills' brightness (not black, not space); the live view and the film's frames side by side.
// Out: remote-results/studio-free-camera/ (the MP4s, stills, free.json), boards docs/progress/rendu-video/free-golden-gate.jpg and
// free-moon-terminator.jpg. Duration: ~10 min on this Mac.
// Done when: both films whole, sounded, decodable, moving, lit; no craft at any check.

afterAll(stopServer);
const OUT = process.env.FREE_OUT ?? "remote-results/studio-free-camera";
const BOARD = "docs/progress/rendu-video";
mkdirSync(OUT, { recursive: true });
const W = 1600;
const H = 900;
const FPS = 24;
/** the recording's length [s] (the path played in that time, the game at ×1) */
const REC_S = Number(process.env.FREE_REC_S ?? 16);
/** a film's longest run [s]: past it, stopped and told */
const FILM_CAP_S = 900;
/** the path's samples sent to the page (the eye between them linear: a few cm apart) */
const SAMPLES = 400;

type Pose = { lat: number; lon: number; h: number; heading: number; pitch: number; fov: number; roll: number };
/** the path's poses, `u` 0 … 1 (the eye's heights already over the figure; the look from the eye to its target on that figure) */
function poses(keys: PathKey[], a: number, f: number, dh = 0): Pose[] {
  const out: Pose[] = [];
  const rad = Math.PI / 180;
  for (let i = 0; i <= SAMPLES; i++) {
    const u = i / SAMPLES;
    const p = pathAt(keys, u);
    const eyeH = p.at.h + dh;
    if (p.look) {
      const E = geodeticToCart(a, f, p.at.lat * rad, p.at.lon * rad, eyeH);
      const T = geodeticToCart(a, f, p.look.lat * rad, p.look.lon * rad, p.look.h + dh);
      const l = lookFrom(E, T, { a, f });
      out.push({ lat: p.at.lat, lon: p.at.lon, h: eyeH, heading: l.heading, pitch: l.pitch, fov: p.fov, roll: p.roll });
    } else out.push({ lat: p.at.lat, lon: p.at.lon, h: eyeH, heading: p.heading, pitch: p.pitch, fov: p.fov, roll: p.roll });
  }
  return out;
}

/** the Golden Gate between its towers, over the deck (over the sea [m]) */
const GG = { lat: 37.81972, lon: -122.47861, h: 110 };
const GG_KEYS: PathKey[] = [
  { u: 0, at: { lat: 37.8135, lon: -122.515, h: 240 }, look: GG, fov: 40 },
  { u: 0.5, at: { lat: 37.803, lon: -122.497, h: 170 }, look: GG, fov: 40 },
  { u: 1, at: { lat: 37.8015, lon: -122.474, h: 210 }, look: GG, fov: 42 },
];
const GG_UTC = "2026-07-10T03:22:00Z";
/** the Moon's terminator: the game's own scene (settings.ts — its time, its eye 300 km up, the half-lit limb ahead: Sam's framing) */
const MOON_SCENE = "Moon: the terminator from orbit";
/** the glide from the scene's eye: along its heading [m], its height's change [m], the look's turn and lift by the end [°] */
const MOON_GLIDE = { d: 150_000, dh: -60_000, yaw: 6, pitch: 2 };
/** the sunset toward the Sun (`FREE_ONLY=sunset`): the bridge's mid-span; the start (the Sun ~2.5° up) and the time-lapse (×40 while ●
 *  records: 16 s → ~11 min, the Sun to ~0.5°, behind the Marin hills); the eye from 3.7 to 2.6 km off along the Sun's line, its heights
 *  over the sea [m], the look's pitch and field [°] */
const SUN_GG = { lat: 37.8199, lon: -122.4783 };
const SUN_FILM = {
  start: "2026-07-10T03:15:00Z",
  warp: 40,
  d0: 3700,
  d1: 2600,
  h0: 75,
  h1: 45,
  pitch0: 2.5,
  pitch1: 2,
  fov0: 38,
  fov1: 34,
};
/** the raster at its best on the Earth (Sam: never the tracer there), the clouds' subsampling ×1 */
const SUNSET_SET = {
  ship: false,
  traffic: false,
  wind: 1,
  quality: "ultra",
  earthPipeline: "raster",
  earthRasterScale: 1,
  earthRasterShading: "every",
  realtimeSubsampling: 1,
  detailReach: "veryFar",
  earthScenery: "high",
  earthSceneryShadows: true,
  earthOrtho: true,
  earthOverture: true,
  earthDetail: true,
  volumetricClouds: true,
  refraction: true,
};
/** `FREE_ONLY=moon`: the Moon's film alone; `sunset`: the sunset toward the Sun alone */
const ONLY = process.env.FREE_ONLY ?? "";

type Report = {
  running: false;
  frames: number;
  wallS: number;
  error: string | null;
  summary: { median: number; p95: number; waited: number; incomplete: number };
  file: { kind: string; spool: string; bytes: number } | null;
  rate: { bpp?: number; qp?: number } | null;
  sound: { seconds: number; rmsDb: number } | null;
};

describe.skipIf(!E2E)("RV12 — the Studio with no craft: the free camera's films", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: W, height: H, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => app?.close());

  const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
  const fp = Bun.which("ffprobe") ?? "/opt/homebrew/bin/ffprobe";
  const noCraft = () =>
    app.js<{ piloting: boolean; spectating: boolean; ship: boolean }>(
      "({ piloting: !!__bh.camera.piloting, spectating: !!__bh.camera.spectating, ship: !!__bh.settings.ship })",
    );
  /** the luma's mean (0–255) of a still */
  const yavg = (png: string) => {
    const r = Bun.spawnSync([
      ff,
      "-v",
      "info",
      "-i",
      png,
      "-vf",
      "signalstats,metadata=print:key=lavfi.signalstats.YAVG",
      "-f",
      "null",
      "-",
    ]);
    const m = /YAVG=([\d.]+)/.exec(r.stderr.toString());
    return m ? +Number(m[1]).toFixed(1) : Number.NaN;
  };
  /** the PSNR [dB] between two stills (how much the picture changed) */
  const between = (a: string, b: string) => {
    const r = Bun.spawnSync([ff, "-v", "info", "-i", a, "-i", b, "-lavfi", "[0:v][1:v]psnr", "-f", "null", "-"]);
    const m = /average:([\d.]+|inf)/.exec(r.stderr.toString());
    return m ? (m[1] === "inf" ? 99 : +Number(m[1]).toFixed(2)) : Number.NaN;
  };

  /** one film: the eye placed at the path's start (its data and compiles waited), ● with the path played, ●, then filmed */
  const shoot = async (key: string, label: string, path: Pose[], body: string, o: { warp?: number } = {}) => {
    await app.step(`${label} : la caméra libre au départ, les données`);
    const place = (p: Pose) =>
      `__bh.film.eye(${p.lat}, ${p.lon}, ${p.h}, ${p.heading}, ${p.pitch}, ${p.fov}, ${p.roll}, ${JSON.stringify(body)})`;
    expect(await app.js<boolean | undefined>(place(path[0]!))).not.toBe(false);
    await app.dataSettled(`free ${key}`, { maxMs: 90_000 }).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
    await app.settled(120_000);
    await app.js(`(async () => { const f = () => new Promise((q) => requestAnimationFrame(q));
      for (let i = 0; i < 30; i++) { ${place(path[0]!)}; __bh.touch(); await f(); } return 1; })()`);
    await app.shot(`${OUT}/${key}-live-start.png`);
    const nc0 = await noCraft();
    console.log(`  ${key} start: ${JSON.stringify(nc0)} · ${await app.js<string>("__bh.game.date()")}`);
    expect(nc0.piloting).toBe(false);
    expect(nc0.ship).toBe(false);
    await app.stepDone(`posée · aucun appareil · ${await app.js<string>("__bh.game.date()")}`);

    await app.step(`${label} : ● ${REC_S} s, la caméra libre le long du trajet`);
    await app.js(`(() => { window.__freePath = ${JSON.stringify(path)}; window.__freeDone = false; return 1; })()`);
    // (a time-lapse: the game's time run faster while ● records — the film replays the recorded times)
    if (o.warp) await app.js(`__bh.game.warp(${o.warp})`);
    await app.click("[data-testid=time-record]");
    await app.waitFor("__bh.studio.rec.state().on", 5_000);
    // (the path played on the wall's clock, eased in and out as a whole — a crane's move: no start nor stop in a single frame)
    await app.js(`(() => { const P = window.__freePath, n = P.length - 1, t0 = performance.now(), S = ${REC_S} * 1000;
      const ease = (x) => x * x * (3 - 2 * x);
      const tick = () => { const x = Math.min(1, (performance.now() - t0) / S), u = ease(x) * n, i = Math.min(n - 1, Math.floor(u)), w = u - i;
        const a = P[i], b = P[i + 1], m = (k) => a[k] + (b[k] - a[k]) * w;
        const dh = ((b.heading - a.heading + 540) % 360) - 180;
        __bh.film.eye(m("lat"), m("lon"), m("h"), a.heading + dh * w, m("pitch"), m("fov"), m("roll"), ${JSON.stringify(body)});
        if (x < 1) requestAnimationFrame(tick); else window.__freeDone = true; };
      requestAnimationFrame(tick); return 1; })()`);
    for (let s = 0; s < REC_S + 10; s++) {
      await Bun.sleep(1000);
      if (await app.js<boolean>("!!window.__freeDone")) break;
      await app.progress(
        `trajet ${s + 1} / ${REC_S} s`,
        `enregistré ${(await app.js<number>("__bh.studio.rec.state().seconds")).toFixed(1)} s`,
      );
      if (s === Math.round(REC_S / 2)) await app.shot(`${OUT}/${key}-live-mid.png`);
    }
    expect(await app.js<boolean>("!!window.__freeDone")).toBe(true);
    await app.shot(`${OUT}/${key}-live-end.png`);
    await app.click("[data-testid=time-record]");
    await app.waitFor("!__bh.studio.rec.state().on && !!__bh.studio.rec.state().last", 10_000);
    if (o.warp) await app.js(`__bh.game.warp(1)`);
    const last = (await app.js<{ last: { id: string; seconds: number; frames: number } }>("__bh.studio.rec.state()")).last;
    const nc1 = await noCraft();
    console.log(`  ${key} recording: ${JSON.stringify(last)} · ${JSON.stringify(nc1)}`);
    // (the recording's span, its first kept frame to its last: at the raster's best — ~8 images a second here — the first frames after
    // ● come late, 14.8 s of 16 kept, 5 Dec 2026)
    expect(last.seconds).toBeGreaterThan(REC_S - (o.warp ? 2.5 : 1));
    expect(last.frames).toBeGreaterThan(REC_S * 5);
    expect(nc1.piloting).toBe(false);
    await app.stepDone(`${last.seconds.toFixed(1)} s, ${last.frames} images gardées · aucun appareil`);

    await app.step(`${label} : le film (Full HD, qualité constante, son)`);
    const why = await app.js<string | null>(
      `__bh.studio.rec.film({ recording: "${last.id}", fps: ${FPS}, format: "mp4", draft: false, bitrate: "constant", wait: "all" })`,
    );
    if (why) throw new Error(`film refused: ${why}`);
    const t1 = performance.now();
    let seen = false;
    for (;;) {
      await Bun.sleep(1000);
      const st = await app.js<{ running: boolean; frame?: number; frames?: number } | null>("__bh.studio.state()");
      const s = (performance.now() - t1) / 1000;
      if (st?.running) seen = true;
      else if (seen || s > 20) break;
      if (s > FILM_CAP_S) {
        await app.js("__bh.studio.stop()");
        throw new Error(`film not done in ${FILM_CAP_S} s (frame ${st?.frame ?? "?"})`);
      }
      const waiting = await app.js<string>(`JSON.stringify(__bh.studio.state()?.waiting ?? null)`);
      await app.progress(`image ${(st?.frame ?? 0) + 1} / ${st?.frames ?? "?"} · ${s.toFixed(0)} / ${FILM_CAP_S} s`, waiting);
    }
    const rep = await app.js<Report>("__bh.studio.state()");
    const v = await app.js<{ frames: number; bytes: number; width: number; height: number; seconds: number }>(
      "__bh.studio.rec.lastVideo()",
    );
    const parts: Uint8Array[] = [];
    for (let off = 0; off < v.bytes; off += 4 << 20) {
      const b64 = await app.js<string>(`__bh.studio.rec.videoPart(${off}, ${4 << 20})`);
      parts.push(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    }
    const mp4 = `${OUT}/${key}.mp4`;
    await Bun.write(mp4, new Blob(parts as BlobPart[]));
    // (the film's window — its player, « Close » — closed as the player would: left open it lay over the time bar's ●)
    if (await app.js<boolean>("!!document.querySelector('[data-testid=video-preview-close]')"))
      await app.click("[data-testid=video-preview-close]");
    const nc2 = await noCraft();
    const filmS = (performance.now() - t1) / 1000;

    // (the file: its picture's frames, its sound, decoded whole)
    const pr = Bun.spawnSync([
      fp,
      "-v",
      "error",
      "-count_frames",
      "-show_entries",
      "stream=codec_type,codec_name,nb_read_frames,bit_rate,width,height",
      "-of",
      "json",
      mp4,
    ]);
    const streams = (JSON.parse(pr.stdout.toString() || "{}").streams ?? []) as {
      codec_type: string;
      codec_name: string;
      nb_read_frames?: string;
      bit_rate?: string;
      width?: number;
      height?: number;
    }[];
    const vs = streams.find((s) => s.codec_type === "video");
    const as = streams.find((s) => s.codec_type === "audio");
    const dec = Bun.spawnSync([ff, "-v", "error", "-i", mp4, "-f", "null", "-"]);
    const decodeErrors = dec.stderr.toString().trim().split("\n").filter(Boolean).length;
    // (stills at 5, 50 and 95 % of the film)
    const n = Number(vs?.nb_read_frames ?? 0);
    const stills: string[] = [];
    for (const f of [0.05, 0.5, 0.95]) {
      const k = Math.max(0, Math.min(n - 1, Math.round(f * (n - 1))));
      const png = `${OUT}/${key}-film-${Math.round(f * 100)}.png`;
      Bun.spawnSync([ff, "-v", "error", "-y", "-i", mp4, "-vf", `select=eq(n\\,${k})`, "-frames:v", "1", png]);
      stills.push(png);
    }
    const bright = stills.map(yavg);
    const moved = between(stills[0]!, stills[2]!);
    // (the board: the live view at the start, middle and end | the film's frames at 5, 50, 95 %)
    const board = `${BOARD}/free-${key}.jpg`;
    const sc = "scale=960:540:force_original_aspect_ratio=decrease,pad=960:540:(ow-iw)/2:(oh-ih)/2";
    Bun.spawnSync([
      ff,
      "-v",
      "error",
      "-y",
      ...[`${OUT}/${key}-live-start.png`, `${OUT}/${key}-live-mid.png`, `${OUT}/${key}-live-end.png`, ...stills].flatMap((p) => ["-i", p]),
      "-filter_complex",
      `${[0, 1, 2, 3, 4, 5].map((i) => `[${i}:v]${sc}[v${i}]`).join(";")};[v0][v1][v2]hstack=3[t];[v3][v4][v5]hstack=3[b];[t][b]vstack`,
      "-frames:v",
      "1",
      "-q:v",
      "3",
      board,
    ]);
    const res = {
      key,
      recording: last,
      film: {
        wallS: +filmS.toFixed(1),
        report: {
          frames: rep.frames,
          wallS: rep.wallS,
          error: rep.error,
          summary: rep.summary,
          file: rep.file,
          rate: rep.rate,
          sound: rep.sound,
        },
      },
      video: {
        ...v,
        probe: {
          codec: vs?.codec_name,
          frames: n,
          mbps: +(Number(vs?.bit_rate ?? 0) / 1e6).toFixed(2),
          audio: as?.codec_name ?? null,
          w: vs?.width,
          h: vs?.height,
        },
        decodeErrors,
      },
      stills: { bright, moved },
      noCraft: [nc0, nc1, nc2],
      board,
    };
    console.log(`  ${key} film: ${JSON.stringify(res)}`);
    await app.stepDone(
      `${n} images ${vs?.width}×${vs?.height} ${res.video.probe.mbps} Mb/s · ${as?.codec_name ?? "pas de son"} · médiane ${rep.summary?.median} ms, ${rep.summary?.incomplete} incomplètes · ${filmS.toFixed(0)} s · luminance ${bright.join(" / ")} · début/fin ${moved} dB`,
      !rep.error && n === rep.frames && decodeErrors === 0,
    );
    return res;
  };

  test.skipIf(ONLY === "sunset")(
    "the Golden Gate at sunset and the Moon's terminator, filmed from a recording with no craft",
    async () => {
      await app.scenario("RV12 · sans appareil : le Golden Gate au coucher du soleil, le terminateur de la Lune");
      app.steps([
        "aucun appareil",
        "Golden Gate : la caméra libre au départ, les données",
        `Golden Gate : ● ${REC_S} s, la caméra libre le long du trajet`,
        "Golden Gate : le film (Full HD, qualité constante, son)",
        "Lune : la caméra libre au départ, les données",
        `Lune : ● ${REC_S} s, la caméra libre le long du trajet`,
        "Lune : le film (Full HD, qualité constante, son)",
      ]);
      await app.step("aucun appareil");
      // (Sam, 5 Dec 2026: « mets la météo "nuageux" pour avoir des beaux nuages » — the clouds at sunset, their shafts of light)
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, traffic: false, weather: "cloudy", wind: 1,
      detailReach: "veryFar", earthScenery: "high", earthOrtho: true, earthOverture: true }); __bh.game.setDate(${JSON.stringify(GG_UTC)});
      __bh.freeze(false); __bh.refresh(); return 1; })()`);
      await app.waitFor("!__bh.camera.piloting", 20_000);
      await app.stepDone("aucun appareil volé (settings.ship éteint)");

      // (the Golden Gate: heights over the sea, the geoid's N there added — film.eye takes them over WGS84's ellipsoid)
      const N = await app.js<number>(`__bh.sys.geoid(${GG.lat}, ${GG.lon})`);
      const gg = ONLY === "moon" ? null : await shoot("golden-gate", "Golden Gate", poses(GG_KEYS, WGS84_A, WGS84_F, N), "earth");

      // (the Moon — Sam, 5 Dec 2026: « pour la Lune, utilise le cadrage de la scène de terminateur de la Lune » —: the scene applied
      // (its time, its eye 300 km up, the half-lit limb), its camera read back — place, look, roll, field, on the Moon's figure — and the
      // eye glided on from there along its own heading)
      await app.js(
        `(() => { __bh.preset(${JSON.stringify(MOON_SCENE)}); Object.assign(__bh.settings, { ship: false, traffic: false }); __bh.refresh(); return 1; })()`,
      );
      await app.waitFor("!__bh.camera.piloting", 20_000);
      await app.settled(120_000);
      const fig = await app.js<{ a: number; f: number }>(`__bh.sys.figure("moon")`);
      // (the view's eye and its look and up a thousand km on, into the Moon's turning axes [M] at the view's time)
      const cam = await app.js<{ X: number[]; F: number[]; U: number[]; fov: number; date: string }>(`(() => {
      const w = __bh.camera.rigWorld(), t = __bh.viewPose().time, k = 1e6 / ${M_METRES};
      const on = (d) => Array.from(w.X, (x, i) => x + d[i] * k), bf = (p) => Array.from(__bh.sys.bodyFixed("moon", p, t));
      return { X: bf(Array.from(w.X)), F: bf(on(w.fwd)), U: bf(on(w.up)), fov: __bh.viewPose().fov ?? __bh.settings.fov, date: __bh.game.date() }; })()`);
      const E = cam.X.map((x) => x * M_METRES) as [number, number, number];
      const unit = (v: number[]) => {
        const l = Math.hypot(...v);
        return v.map((x) => x / l);
      };
      const f = unit(cam.F.map((x, i) => x * M_METRES - E[i]!));
      const up = unit(cam.U.map((x, i) => x * M_METRES - E[i]!));
      const l0 = lookFrom(E, E.map((x, i) => x + f[i]! * 1e6) as [number, number, number], fig);
      // (the roll: the scene's up about the look against the level one — film.eye's, positive banked right)
      const rad = Math.PI / 180;
      const n = [Math.cos(l0.lat * rad) * Math.cos(l0.lon * rad), Math.cos(l0.lat * rad) * Math.sin(l0.lon * rad), Math.sin(l0.lat * rad)];
      const nf = n.reduce((s, x, i) => s + x * f[i]!, 0);
      const up0 = unit(n.map((x, i) => x - nf * f[i]!));
      const right = [f[1]! * up0[2]! - f[2]! * up0[1]!, f[2]! * up0[0]! - f[0]! * up0[2]!, f[0]! * up0[1]! - f[1]! * up0[0]!];
      const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);
      const roll = Math.atan2(dot(up, right), dot(up, up0)) / rad;
      // (along the great circle of its heading: the place d metres on, and the heading there)
      const R = fig.a;
      const ahead = (d: number) => {
        const [p, q, t, s] = [l0.lat * rad, l0.lon * rad, l0.heading * rad, d / R];
        const p2 = Math.asin(Math.sin(p) * Math.cos(s) + Math.cos(p) * Math.sin(s) * Math.cos(t));
        const q2 = q + Math.atan2(Math.sin(t) * Math.sin(s) * Math.cos(p), Math.cos(s) - Math.sin(p) * Math.sin(p2));
        const back = Math.atan2(Math.sin(q - q2) * Math.cos(p), Math.cos(p2) * Math.sin(p) - Math.sin(p2) * Math.cos(p) * Math.cos(q - q2));
        return { lat: p2 / rad, lon: q2 / rad, heading: (back / rad + 180 + 360) % 360 };
      };
      const mid = ahead(MOON_GLIDE.d / 2);
      const end = ahead(MOON_GLIDE.d);
      const MOON_KEYS: PathKey[] = [
        { u: 0, at: { lat: l0.lat, lon: l0.lon, h: l0.h }, heading: l0.heading, pitch: l0.pitch, fov: cam.fov, roll },
        {
          u: 0.5,
          at: { lat: mid.lat, lon: mid.lon, h: l0.h + MOON_GLIDE.dh / 2 },
          heading: mid.heading + MOON_GLIDE.yaw / 2,
          pitch: l0.pitch + MOON_GLIDE.pitch / 2,
          fov: cam.fov,
          roll,
        },
        {
          u: 1,
          at: { lat: end.lat, lon: end.lon, h: l0.h + MOON_GLIDE.dh },
          heading: end.heading + MOON_GLIDE.yaw,
          pitch: l0.pitch + MOON_GLIDE.pitch,
          fov: cam.fov,
          roll,
        },
      ];
      const moonPlace = { scene: MOON_SCENE, date: cam.date, ...l0, roll, fov: cam.fov, glide: MOON_GLIDE };
      console.log(`  moon: ${JSON.stringify(moonPlace)}`);
      const moon = await shoot("moon-terminator", "Lune", poses(MOON_KEYS, fig.a, fig.f), "moon");

      await Bun.write(`${OUT}/free.json`, `${JSON.stringify({ gg, moon, moonPlace }, null, 1)}\n`);
      for (const r of [gg, moon].filter((x): x is NonNullable<typeof x> => !!x)) {
        expect(r.film.report.error).toBeNull();
        expect(r.video.probe.frames).toBe(r.film.report.frames);
        expect(r.video.probe.frames).toBeGreaterThan((REC_S - 1) * FPS);
        expect(r.video.probe.w).toBe(1920);
        expect(r.video.probe.audio).toBe("aac");
        expect(r.video.decodeErrors).toBe(0);
        for (const nc of r.noCraft) expect(nc.piloting).toBe(false);
        // (lit: not black — the Moon at its terminator mostly dark, its sky black: a lower bar —; moving: the first and last stills not the
        // same picture)
        for (const y of r.stills.bright) expect(y).toBeGreaterThan(r === gg ? 20 : 5);
        expect(r.stills.moved).toBeLessThan(25);
        // (nothing of the Earth's holding a film elsewhere: an Earth tile's stand-in, kept for the camera's return, had held each frame on
        // the Moon 30 s — the cap —, 5 Dec 2026; 61 ms a frame in median since)
        if (r === moon) expect(r.film.report.summary.median).toBeLessThan(5_000);
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    },
    2_400_000,
  );

  // (Sam, 5 Dec 2026: « fais un vrai coucher de soleil (vers le soleil) du pont de SF, raster qualité max, … météo nuages puis fair
  // (couverture nuageuse 0) » — « pour la Terre, uniquement le raster, mais pour les nuages, le subsampling à ×1 ». `FREE_ONLY=sunset`)
  test.skipIf(ONLY !== "sunset")(
    "the Golden Gate's sunset toward the Sun, raster at its best: cloudy, then fair",
    async () => {
      await app.scenario("Coucher de soleil vers le Soleil au Golden Gate : raster au maximum, nuageux puis beau temps, accéléré ×40");
      const skies = [
        { key: "cloudy", label: "nuageux", set: { weather: "cloudy", earthClouds: 1 } },
        { key: "fair", label: "beau temps, sans nuage", set: { weather: "fair", earthClouds: 0 } },
        // (`FREE_SKIES=fair`: those named only)
      ].filter((s) => !process.env.FREE_SKIES || process.env.FREE_SKIES.split(",").includes(s.key));
      app.steps(
        skies.flatMap((s) => [
          `Coucher (${s.label}) : la caméra libre au départ, les données`,
          `Coucher (${s.label}) : ● ${REC_S} s, la caméra libre le long du trajet`,
          `Coucher (${s.label}) : le film (Full HD, qualité constante, son)`,
        ]),
      );
      const rad = Math.PI / 180;
      const N = await app.js<number>(`__bh.sys.geoid(${SUN_GG.lat}, ${SUN_GG.lon})`);
      const results = [];
      for (const sky of skies) {
        await app.js(`(() => { Object.assign(__bh.settings, ${JSON.stringify({ ...SUNSET_SET, ...sky.set })});
        __bh.game.setDate(${JSON.stringify(SUN_FILM.start)}); __bh.freeze(false); __bh.refresh(); return 1; })()`);
        await app.waitFor("!__bh.camera.piloting", 20_000);
        // (the Sun's azimuth over the bridge at the start: the eye on the line from the Sun through the mid-span, the look along it)
        const [d, l] = (await app.js<[number, number]>(`__bh.sys.subsolar("earth")`)).map((x) => x * rad) as [number, number];
        const p = SUN_GG.lat * rad;
        const dl = l - SUN_GG.lon * rad;
        const az =
          (Math.atan2(Math.sin(dl) * Math.cos(d), Math.cos(p) * Math.sin(d) - Math.sin(p) * Math.cos(d) * Math.cos(dl)) / rad + 360) % 360;
        const back = (az + 180) * rad;
        const at = (m: number) => ({
          lat: SUN_GG.lat + (m * Math.cos(back)) / 6_371_000 / rad,
          lon: SUN_GG.lon + (m * Math.sin(back)) / (6_371_000 * Math.cos(p)) / rad,
        });
        const keys: PathKey[] = [
          { u: 0, at: { ...at(SUN_FILM.d0), h: SUN_FILM.h0 }, heading: az, pitch: SUN_FILM.pitch0, fov: SUN_FILM.fov0 },
          { u: 1, at: { ...at(SUN_FILM.d1), h: SUN_FILM.h1 }, heading: az + 1, pitch: SUN_FILM.pitch1, fov: SUN_FILM.fov1 },
        ];
        console.log(`  sunset ${sky.key}: Sun az ${az.toFixed(1)}° · eye ${JSON.stringify(keys.map((k) => k.at))}`);
        results.push(
          await shoot(`golden-gate-sun-${sky.key}`, `Coucher (${sky.label})`, poses(keys, WGS84_A, WGS84_F, N), "earth", {
            warp: SUN_FILM.warp,
          }),
        );
      }
      await Bun.write(`${OUT}/sunset.json`, `${JSON.stringify(results, null, 1)}\n`);
      for (const r of results) {
        expect(r.film.report.error).toBeNull();
        expect(r.video.probe.frames).toBe(r.film.report.frames);
        expect(r.video.probe.w).toBe(1920);
        expect(r.video.decodeErrors).toBe(0);
        for (const nc of r.noCraft) expect(nc.piloting).toBe(false);
        for (const y of r.stills.bright) expect(y).toBeGreaterThan(20);
        expect(r.stills.moved).toBeLessThan(25);
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    },
    2_400_000,
  );
});
