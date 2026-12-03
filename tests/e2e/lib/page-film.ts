// Any e2e filmed (PLAN-VIDEOS-PROMO PV6 — Sam, 3 Dec 2026: « l'outil e2e promo vidéo doit permettre de prendre n'importe quel e2e et
// d'en faire une vidéo »): E2E_RECORD=1, and the page each App boots is filmed as it runs — the frames the game draws as it draws them,
// in real time, given by DevTools' screencast with their times —, encoded at the test's end (App.close) into an MP4. The promo films
// (promo-*.e2e.test.ts) are filmed frame by frame by the director instead (lib/director.ts recordPromo): a test that drives its own
// time cannot be stepped.
//
// The render settings are the promo films' (lib/promo-settings.ts, PROMO_*), applied only when given — any e2e keeps the game's own
// otherwise —, at each load of the page before its tracer compiles:
//   PROMO_RES           the page at 1280×720 or 1920×1080 (else the test's own size)
//   PROMO_PIXEL_RATIO, PROMO_SUBSAMPLING, PROMO_SHADING, PROMO_FLARE   the settings of the same names
//   PROMO_SCALE         settings.earthRasterScale: the raster's scale in motion (real time: the governor's own rule — the camera held,
//                       the full scale)
//   PROMO_FPS           the film's rate: `game` (the default) the frames as they came — the game's cadence, its hitches kept — on a
//                       60 Hz timeline; a number: the frames resampled to it
//   PROMO_HDR           not offered: the screencast is SDR (an HDR canvas would come out clipped) — said, the film SDR
// The film starts at the page's first image (its boot — the title over the tracer's compile — cut off; E2E_RECORD_BOOT=1 keeps it); the
// settings ride in the page's link (read at its start) and are set again once it loaded. At the test's close the capture ends, Chrome
// closes, then the frames are encoded (said, timed).
// Where: E2E_RECORD_DIR (a dashboard run's own folder) or remote-results/recordings/<the test file>; a second boot in the same file: film-2.mp4.
// What the film held — the settings seen each second, the frames' rate — in film.json beside it.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Cdp } from "./cdp";
import { PROMO_FLARE_ON, promoRender } from "./promo-settings";

export const FILM_ON = process.env.E2E_RECORD === "1";

/** the settings a real-time film applies: only those its environment gives (the rest the game's own) */
export function filmSettings(env: Record<string, string | undefined> = process.env): Record<string, unknown> {
  const r = promoRender(env);
  const s: Record<string, unknown> = {};
  if (env.PROMO_PIXEL_RATIO) s.pixelRatio = r.pixelRatio;
  if (env.PROMO_SUBSAMPLING) s.realtimeSubsampling = r.subsampling;
  if (env.PROMO_SHADING) s.earthRasterShading = r.shading;
  if (env.PROMO_SCALE) s.earthRasterScale = r.scale;
  if (env.PROMO_FLARE) s.lensFlare = r.flare > 0 ? PROMO_FLARE_ON : 0;
  return s;
}

/** the page's size for a film: PROMO_RES's, else none (the test's own) */
export function filmSize(env: Record<string, string | undefined> = process.env): { width: number; height: number } | null {
  if (!env.PROMO_RES && env.PROMO_FULL !== "1") return null;
  const r = promoRender(env);
  return { width: r.width, height: r.height };
}

/** the encoder's frame rate filter: `game` — the frames as they came, on a 60 Hz timeline — or the rate asked */
export function filmRate(env: Record<string, string | undefined> = process.env): { fps: number; game: boolean } {
  const f = promoRender(env).fps;
  return f === "game" || !env.PROMO_FPS ? { fps: 60, game: true } : { fps: f, game: false };
}

/** `h` with `want` appended (the test's own hash left as written — a scene's name not re-encoded —; last read wins in the page) */
export function filmHash(h: string, want: Record<string, unknown>): string {
  const add = Object.entries(want)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");
  return add ? (h ? `${h}&${add}` : add) : h;
}

let parts = 0;

export class PageFilm {
  private frames: { file: string; t: number }[] = [];
  /** the first frame kept: the page's first image (its boot cut off — Jupiter's film, 3 Dec 2026: a minute of the title over the
   *  tracer's compile); null until then, all of it with E2E_RECORD_BOOT=1 */
  private from: number | null = process.env.E2E_RECORD_BOOT === "1" ? 0 : null;
  private off: (() => void) | null = null;
  private seen: { t: number; s: Record<string, unknown>; canvas: number[] }[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly want = filmSettings();
  readonly dir: string;
  readonly name: string;

  private constructor(
    private cdp: Cdp,
    file: string,
  ) {
    parts++;
    const stem = file.replace(/\.e2e\.test\.ts$/, "");
    this.dir = process.env.E2E_RECORD_DIR ?? `remote-results/recordings/${stem}`;
    this.name = parts === 1 ? "film" : `film-${parts}`;
    rmSync(join(this.dir, `${this.name}-frames`), { recursive: true, force: true });
    mkdirSync(join(this.dir, `${this.name}-frames`), { recursive: true });
  }

  /** A film of this page from now on (E2E_RECORD=1), its frames as they come. */
  static async start(cdp: Cdp, file: string, js: (e: string) => Promise<unknown>): Promise<PageFilm | null> {
    if (!FILM_ON) return null;
    const f = new PageFilm(cdp, file);
    if (process.env.PROMO_HDR === "1") console.log("  🎬 PROMO_HDR=1: a real-time film is SDR (the screencast) — filmed SDR");
    const size = filmSize();
    if (size) await cdp.send("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor: 1, mobile: false });
    f.off = cdp.on("Page.screencastFrame", (p) => {
      const file2 = join(f.dir, `${f.name}-frames`, `${String(f.frames.length).padStart(6, "0")}.jpg`);
      writeFileSync(file2, Buffer.from(String(p.data), "base64"));
      f.frames.push({ file: file2, t: Number((p.metadata as { timestamp?: number } | undefined)?.timestamp ?? performance.now() / 1000) });
      void cdp.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 92,
      everyNthFrame: 1,
      ...(size ? { maxWidth: size.width, maxHeight: size.height } : {}),
    });
    // (each second: the settings the page holds — a test may set its own: the film says what it showed)
    const t0 = performance.now();
    f.timer = setInterval(() => {
      void js(`(() => { if (typeof __bh === "undefined") return null; const s = __bh.settings, c = document.getElementById("view");
        return { s: { pixelRatio: s.pixelRatio, realtimeSubsampling: s.realtimeSubsampling, earthRasterShading: s.earthRasterShading,
          earthRasterScale: s.earthRasterScale, lensFlare: s.lensFlare, earthPipeline: s.earthPipeline, hdr: s.hdr },
          canvas: c ? [c.width, c.height] : [] }; })()`)
        .then((v) => {
          if (v) f.seen.push({ t: Math.round(performance.now() - t0) / 1000, ...(v as { s: Record<string, unknown>; canvas: number[] }) });
        })
        .catch(() => {});
    }, 1000);
    console.log(
      `  🎬 E2E_RECORD: this page filmed in real time → ${f.dir}/${f.name}.mp4${size ? ` at ${size.width}×${size.height}` : ""}${Object.keys(f.want).length ? ` · ${JSON.stringify(f.want)}` : ""}`,
    );
    return f;
  }

  /** A page's link with the settings asked added to its hash (the page reads them at its start — urlstate's loadFromUrl —: before
   *  this, the first seconds of the film, its loading, were at the game's own settings — 3 Dec 2026, smoke's film: 5 s). */
  hash(h: string): string {
    return filmHash(h, this.want);
  }

  /** The settings asked, set in the page once it started (each load, before its tracer compiles): a scene's own settings undone. */
  apply(js: (e: string) => Promise<unknown>) {
    if (!Object.keys(this.want).length) return Promise.resolve();
    return js(`(() => { Object.assign(__bh.settings, ${JSON.stringify(this.want)}); __bh.refresh(); return 1; })()`).catch(() => {});
  }

  /** The page's first image is up (its first load's end): the film starts at the frame now on screen. */
  ready() {
    if (this.from === null) this.from = Math.max(0, this.frames.length - 1);
  }

  /** The film's capture ended (the test's close, before Chrome closes): no frame more. */
  end() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.off?.();
    this.off = null;
    void this.cdp.send("Page.stopScreencast").catch(() => {});
  }

  /** The film made (after Chrome closed): its frames encoded, film.json beside it. Blocking — the test is ending. */
  encode(): string | null {
    this.end();
    const boot = this.from ?? 0;
    const F = this.frames.slice(boot);
    const rate = filmRate();
    const gaps = F.slice(1)
      .map((f, i) => f.t - F[i]!.t)
      .sort((a, b) => a - b);
    const span = F.length > 1 ? F.at(-1)!.t - F[0]!.t : 0;
    const stats = {
      frames: F.length,
      seconds: Math.round(span * 100) / 100,
      fps: span > 0 ? Math.round(((F.length - 1) / span) * 10) / 10 : null,
      gapMs: gaps.length
        ? {
            median: Math.round(gaps[gaps.length >> 1]! * 1000),
            p95: Math.round(gaps[Math.floor(gaps.length * 0.95)]! * 1000),
            max: Math.round(gaps.at(-1)! * 1000),
          }
        : null,
    };
    writeFileSync(
      join(this.dir, `${this.name}.json`),
      `${JSON.stringify({ realtime: true, asked: { ...this.want, size: filmSize(), fps: rate.game ? "game" : rate.fps }, bootFrames: boot, ...stats, seen: this.seen }, null, 1)}\n`,
    );
    if (F.length < 2) return null;
    const lines: string[] = [];
    for (let i = 0; i < F.length; i++) {
      // (each frame shown until the next came — the game's own cadence; a wait of a minute held at most 2 s)
      const d = i + 1 < F.length ? Math.min(Math.max(F[i + 1]!.t - F[i]!.t, 0.001), 2) : 0.1;
      lines.push(`file '${resolve(F[i]!.file)}'`, `duration ${d.toFixed(4)}`);
    }
    lines.push(`file '${resolve(F.at(-1)!.file)}'`);
    const list = join(this.dir, `${this.name}-frames.txt`);
    writeFileSync(list, `${lines.join("\n")}\n`);
    const out = join(this.dir, `${this.name}.mp4`);
    const ff = Bun.which("ffmpeg") ?? (Bun.file("/opt/homebrew/bin/ffmpeg").size ? "/opt/homebrew/bin/ffmpeg" : null);
    if (!ff) {
      console.log(`  🎬 ${F.length} frames kept (no ffmpeg here): ${this.dir}/${this.name}-frames`);
      return null;
    }
    console.log(`  🎬 encoding ${F.length} frames (${stats.seconds} s of film) → ${out} …`);
    const t0 = performance.now();
    const r = Bun.spawnSync([
      ff,
      "-y",
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      list,
      "-vf",
      `fps=${rate.fps},scale=trunc(iw/2)*2:trunc(ih/2)*2`,
      "-c:v",
      "libx264",
      // (veryfast: a long film's encoding in a minute, not three — the size a little larger at the same quality)
      "-preset",
      "veryfast",
      "-crf",
      "16",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      out,
    ]);
    if (r.exitCode !== 0) {
      console.log(`  🎬 ffmpeg failed: ${r.stderr.toString().slice(0, 300)}`);
      return null;
    }
    // (eight stills kept, evenly spaced — the dashboard's strip —, the frames let go)
    for (let k = 0; k < 8; k++) {
      const f = F[Math.min(F.length - 1, Math.round(((k + 0.5) / 8) * (F.length - 1)))]!;
      writeFileSync(join(this.dir, `${this.name}-still-${k + 1}.jpg`), readFileSync(f.file));
    }
    rmSync(join(this.dir, `${this.name}-frames`), { recursive: true, force: true });
    rmSync(list, { force: true });
    console.log(
      `  🎬 film: ${out} (${F.length} frames over ${stats.seconds} s, ${stats.fps} i/s as they came${rate.game ? "" : `, at ${rate.fps} i/s`}; between frames ${stats.gapMs?.median} ms median, ${stats.gapMs?.p95} p95; encoded in ${Math.round((performance.now() - t0) / 1000)} s)`,
    );
    return out;
  }
}
