// PLAN-RENDU-VIDEO-AAA RV2 — the Studio: the player's video, frame by frame, of everything the screen shows but its interface.
// Each frame: one step of the film's clock (film-clock.ts), its image drawn alone, then held — redrawn over the scene as it stands —
// until the world's data for it are in (readiness.ts) and every compile it asked for has landed (renderer.frameCompleteness), each
// wait capped and told; then the live image read back as the screen shows it (renderer.exportRGBA(shown): the view alone, no 2D
// overlay), the cockpit's HUD laid over it when kept (D2), brought to the film's size and encoded.
// The canvas is rendered at the film's size × its ratio while the Studio runs (main.ts's resize: `frame`), the view and the HUD
// letterboxed to the film's shape so the HUD's symbols meet the world they mark.

import { levelOf, type TimedCall } from "../audio/film-sound";
import type { OfflineOptions, Renderer } from "../renderer";
import type { Settings } from "../settings";
import { VideoWriter, type VideoFormat, type VideoRate } from "../video";
import { type ByteSpool, browserFilm, type FilmSink, fileSink, memorySpool, opfsSpool, opfsWritable, sweepSpools } from "../video-file";
import type { FilmClock } from "./film-clock";
import { focusAt, sceneFoci } from "./route";
import { TERRAIN_RASTER_MAX_PIXELS } from "../system/terrain-raster-frame";
import { filmSettings, fitRatio, STUDIO_RASTER_MAX_PIXELS, subSteps } from "./tiers";

export interface StudioDeps {
  renderer: Renderer;
  /** the settings the view draws with (the exported image's tone mapping) */
  settings: () => Settings;
  /** the game's own settings (main.ts `settings`): a film's held settings set there — the view's, a spectator's copy, takes its
   *  other keys from them each frame (spectator.ts) —; default the view's */
  game?: () => Settings;
  clock: FilmClock;
  /** the world's data for the frame: ready, else why (worldReadiness) */
  readiness: () => Promise<{ ready: boolean; why: string[] }>;
  /** what else a still waits for (StillJob): the sea round the eye being made — the image else the water's before it —; null nothing */
  awaited?: () => string | null;
  /** the canvas's render size held (the film's × ratio) and the view letterboxed to its shape, the render scale held at `scale` (1, or
   *  under it for a film past the raster's budget — RV5); null: the window's again */
  frame: (f: { width: number; height: number; ratio: number; scale: number; still?: boolean } | null) => void;
  /** the cockpit's HUD canvas (canvas.fl-hud), shown — null when none is drawn */
  hud: () => HTMLCanvasElement | null;
  /** whether the view is the cockpit's (its HUD, its helmet's symbology: kept by default, D2) */
  inCockpit: () => boolean;
  /** the view's pose of the last image drawn (its numbers), kept in each frame's log */
  sample?: () => Record<string, number> | null;
  /** what the scene drew of the others at the frame (the room's craft as placed from the camera, the others' places): logged in each
   *  frame while `trace` is on — a measuring lever (the e2e's against the screen's) */
  scene?: () => unknown;
  /** the film's sound (RV4): the taped calls played back offline, `seconds` long — the engines, the wind, the game's events; none of
   *  the beeps, voices, music (audio/film-sound.ts) */
  renderSound?: (calls: TimedCall[], seconds: number, preroll: number) => Promise<AudioBuffer>;
  /** the scene's time [M] (sim.time): a converged frame's (RV3) offline render is of the scene at it */
  time?: () => number;
}

/** RV3: a traced frame's convergence — its samples a pixel (and the offline render's other options, film-clock.ts STILL_DEFAULTS),
 *  a frame's convergence at most `capS` [s] (default 120: past it, the frame taken live and told) */
export type StudioConverge = Partial<OfflineOptions> & { spp: number; capS?: number };

/** One image of the scene as it stands (Render › image, where the raster draws the view — it has no offline path): nothing stepped, its
 *  sub-images the antialiasing, its interface the dialog's own. */
export interface StillJob {
  /** how far it is: the sub-images in, of how many, what the next waits for */
  progress: (p: { done: number; of: number; waiting: string }) => void;
  /** the image made: shown — the view held, its pixels to be saved — until this resolves; `missing`: the data that had not come in */
  held: (img: OffscreenCanvas, missing: readonly string[]) => Promise<void>;
  /** its data waited for as long as they come in: given up after this long with nothing new [s] (default 30) — the cap two minutes */
  stallS?: number;
}
const STILL_STALL_S = 30;
const STILL_CAP_S = 120;

export interface StudioJob {
  still?: StillJob;
  /** the film's size [px] (even) */
  width: number;
  height: number;
  fps?: number;
  /** its frames (a whole number); default 1 s */
  frames?: number;
  /** the shutter, a share of the frame's step (0.5: 180°) */
  shutter?: number;
  /** the image rendered at the film's size × ratio, brought down to it (1: as is; 1 … 4) */
  ratio?: number;
  /** the film's sub-sampling (1, the default: every pixel traced each frame): the game's `realtimeSubsampling` held at it while the
   *  film renders and set back after — a recording never brings its own (rec-session.ts STUDIO_OWNED); PLAN-RENDU-VIDEO-AAA D6 */
  subsampling?: Exclude<Settings["realtimeSubsampling"], "auto">;
  /** what a frame waits for (Sam, 4 Dec 2026: « ne pas forcément attendre toutes les données afin de faire des rendus rapides ») —
   *  "all" (the default): the world's data (readiness: tiles, cells, scenes) and the compiles; "shaders": the compiles alone, the data
   *  as they stand (the route not prepared either) — a quick film, its frames maybe with coarser tiles or a scene still coming */
  wait?: "all" | "shaders";
  /** the HUD laid over: "cockpit" (default: in the cockpit's view only), "all", "off" */
  hud?: "cockpit" | "all" | "off";
  /** a frame's wait for its data and compiles, at most [s] (default 30): past it, the frame taken as it is and told */
  waitCapS?: number;
  format?: VideoFormat;
  /** encode the film (default true); false: the frames only measured and the last one kept */
  encode?: boolean;
  /** each frame done (its index from 0, the frames, its log) */
  onFrame?: (i: number, n: number, log: StudioFrame) => void;
  /** the whole frame (step to encoded) of a frame's composed image: kept for the frames listed (e2e comparison) */
  keep?: number[];
  /** a recording filmed (RV7): its length [s] (the frames: its length × fps unless given) and its state set at a time [s] — in place
   *  of the flight stepped from now */
  source?: {
    seconds: number;
    apply(t: number): void;
    sound?: TimedCall[] | null;
    /** RV8: the view's places [° WGS84] at the film's times [s] — the near scene centred along them (route.ts sceneFoci) */
    places?: readonly { t: number; p: readonly [number, number] }[];
  };
  /** RV8: the world's data along the film's route made before its first frame (readiness.ts prepareRoute) — its progress told, stopped
   *  with the film; run while `Studio.prepRoute` is on */
  prepare?: (
    tell: (what: string) => void,
    signal: AbortSignal,
    near?: { at: readonly [number, number]; made: () => void },
  ) => Promise<StudioPrep>;
  /** the game's sound in the film (RV4, default true): a recording's, else the one taped as the film is stepped; MP4 only */
  sound?: boolean;
  /** RV4: its rate — bits per pixel, or H.264's constant quantizer (video.ts VIDEO_RATES; default 0.25 bit per pixel) */
  rate?: VideoRate;
  /** RV4: where its file goes — a file the player picked at the start (video-file.ts fileSink); default a file of the browser's
   *  own (its memory bounded), else the memory */
  sink?: () => Promise<FilmSink>;
  /** RV4: each frame also written as a PNG into this folder (frame-00000.png …), for a montage elsewhere */
  pngDir?: FileSystemDirectoryHandle | null;
  /** RV5: the film's view — its ground's detail reach, depth of field, lens flares, image profile —, held while it renders and set
   *  back after (Studio.played: the player's own meanwhile); a key not given: the game's as played */
  view?: Partial<Pick<Settings, "detailReach" | "dof" | "lensFlare" | "lookProfile">>;
  /** RV3 (Sam, 4 Dec 2026: « l'idée de "hors ligne", c'est pour donner du temps au tracer de converger ; pour le raster, pas besoin »):
   *  each traced frame — no raster in its view: space, the hole, the far Earth — rendered to convergence once complete, at these
   *  samples a pixel, its image the film's; a frame the raster draws (the near Earth, a near body) stays the live one. None: every frame
   *  live (one sample a pixel at the live steps, blended with the last) */
  converge?: StudioConverge | null;
  /** RV6 (D3): each frame the mean of so many images drawn within its shutter's opening (1, the default: one image, the post pass's
   *  motion blur) — a true motion blur, their jitters an antialiasing; summed on the GPU at the film's size (accumulate.ts). A converged
   *  traced frame keeps its one instant (its samples its antialiasing: K convergences a frame out of reach) */
  subframes?: number;
  /** RV6 (D3): the water at full rate (renderer.waterFullRate: every water pixel each frame) and the clouds' shadow map and light
   *  volume refreshed whole each frame (csmEvery, clvEvery 1) while the film renders — its kernels compiled and waited for before its
   *  first frame; the game's rhythm set back after */
  fullRate?: boolean;
}

/** RV4: a film's file as written — where (a file picked, the browser's own, the memory), its name and size, its picture's bytes
 *  spooled (where: the browser's own file system, else the memory) */
export interface StudioFile {
  kind: FilmSink["kind"];
  name: string | null;
  bytes: number;
  spool: "browser" | "memory";
  videoBytes: number;
}

/** A film's sound as written: its length [s], its level [dBFS], the calls played, the encoder's first packet [µs], its codec. */
export interface StudioSound {
  seconds: number;
  peakDb: number;
  rmsDb: number;
  calls: number;
  firstUs: number | null;
  codec: string;
  bitrate: number;
  renderMs: number;
}

/** RV8: the route prepared before a film's first frame — its points, and per kind of cell the ones wanted, made (or found made),
 *  failed and the time [ms]; the whole time [ms]. */
export interface StudioPrep {
  route: number;
  ms: number;
  cells: Record<string, { wanted: number; made: number; failed: number; ms: number }>;
}

/** A film's progress: the frames done, of how many, the time spent and left [s], what the frame under way waits for. */
export interface StudioProgress {
  done: number;
  frames: number;
  elapsedS: number;
  etaS: number;
  waiting: string;
}

/** What one frame waited for and cost. */
export interface StudioFrame {
  i: number;
  /** from the step to the image encoded [ms] */
  ms: number;
  /** its first draw [ms] */
  drawMs: number;
  /** held frames drawn while it waited */
  held: number;
  /** waited for [ms], and on what (the readiness's and completeness's reasons, each once) */
  waitMs: number;
  waits: string[];
  /** the wait by reason [ms] (RV8): each held frame's time counted under every reason the frame was waiting on then */
  waitBy: Record<string, number>;
  /** taken at the cap with these still missing */
  incomplete: string[];
  /** stand-ins drawn in its image (a kernel's variant missing) */
  standIns: string[];
  /** the view as its image was drawn (deps.sample: the view's pose — a measure of what was filmed against what was asked) */
  at?: Record<string, number> | null;
  /** what the scene drew of the others (deps.scene), while `Studio.trace` is on */
  scene?: unknown;
  /** RV3: its convergence — the offline render's time [ms] and samples a pixel reached; "raster": left live (the raster in its view);
   *  an error: left live, why */
  still?: { ms: number; spp: number } | "raster" | { error: string };
  /** RV6: the sub-images its image is the mean of (1: one image) */
  sub?: number;
}

export interface StudioResult {
  frames: number;
  width: number;
  height: number;
  /** the scene's internal render size (the live target's: the canvas's × the render scale) */
  render: [number, number];
  /** the image read back, as the screen shows it (the canvas's size) */
  shown: [number, number];
  fps: number;
  seconds: number;
  format: VideoFormat | null;
  blob: Blob | null;
  log: StudioFrame[];
  kept: Map<number, OffscreenCanvas>;
  stopped: boolean;
  error: string | null;
  wallS: number;
  /** the route prepared before its first frame (RV8), null when none was */
  prep: StudioPrep | null;
  /** RV8: the near scenes the film's route asked (route.ts sceneFoci: its stretches; 0 — no places, or the lever off) */
  foci: number;
  /** the quality it was rendered at (D6): its sub-sampling and ratio (RV5: the asked one lowered to fit the device's textures and the
   *  raster's pixel budget — `ratioLowered` —, its render scale under 1 past that budget), what its frames waited for; its traced
   *  frames' samples a pixel (RV3; 0: live); its shutter (0: no blur) */
  quality: {
    subsampling: number;
    ratio: number;
    scale: number;
    ratioLowered: boolean;
    wait: "all" | "shaders";
    spp: number;
    shutter: number;
    /** RV6: the sub-images a frame (1: none) */
    subframes: number;
    /** RV6: the raster's pixel budget it rendered within (the film's, else the game's after a refusal) and the canvas's pixels; the
     *  device's refusal at its start, null when none (the film then drawn within the game's budget) */
    rasterBudget: number;
    canvasPixels: number;
    memoryFallback: string | null;
    /** RV6: the water and the clouds at full rate */
    fullRate: boolean;
  };
  /** RV6: the time before its first frame [ms] — the canvas at the film's size, its kernels (the full rate's) compiled — and what it
   *  waited for then */
  preroll: { ms: number; waits: string[]; incomplete: string[] };
  /** RV5: the settings it held while it rendered (its view's, the blur's gate, the sub-sampling) */
  held: Partial<Settings>;
  /** its sound, null when none (why: `soundError`) */
  sound: StudioSound | null;
  soundError: string | null;
  /** RV4: its file as written (null: none made — stopped, failed, or `encode: false`), the rate it was encoded at, PNGs written */
  file: StudioFile | null;
  rate: VideoRate | null;
  png: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** the sound engine run before the film's first instant, then cut [s] (its gains settled: no fade-in the game never had) */
const SOUND_PREROLL_S = 1;

/** a reason without its numbers (« tiles 12 + orthophotos 3 pending » → « tiles n + orthophotos n pending »): one key a kind */
const reasonKey = (w: string) => w.replace(/\d+(\.\d+)?/g, "n");
/** RV8: a stretch of the route held by one near scene — its places within this share of the scene's radius of its centre (the game's
 *  lead: 0.6 of it ahead at most, renderer.ts) */
const FOCUS_HOLD = 0.6;

export class Studio {
  private run: {
    stop: boolean;
    i: number;
    n: number;
    started: number;
    abort: AbortController;
    still?: StillJob;
    /** a still's sub-images in, of how many; held between two */
    sub: [number, number];
    paused: boolean;
  } | null = null;
  /** RV8: a film's route prepared before its first frame when it has one (a lever: off, the frames wait for what they need as they
   *  come — the baseline) */
  prepRoute = true;
  /** RV8 (5 Dec 2026): a film's near scene centred along its route (route.ts sceneFoci — one scene for a short take) when its source
   *  has places; a lever: off, the game's own centring (ahead of the craft by its speed — none in a film) */
  focusRoute = true;
  /** the last film's report, whoever asked it (its frames' log: __bh.studio.state() reads it) */
  last: StudioResult | null = null;
  /** a measuring lever: each frame's log keeps what the scene drew of the others (deps.scene) */
  trace = false;
  /** RV4 (5 Dec 2026), a measuring lever: the picture spooled into the browser's own file system as it is encoded (default true where
   *  it has one — the memory bounded); false: kept in the memory until the end, as before */
  spoolToDisk = true;
  private shown: [number, number] = [0, 0];
  /** the film's progress told as it goes (the Studio's bar, studio-bar.ts): each frame done, each wait; null at its end */
  watch: ((p: StudioProgress | null) => void) | null = null;
  /** what the frame under way waits for (the last told) */
  private waitingNow = "";
  private tell(waiting = "") {
    const r = this.run;
    this.waitingNow = waiting;
    if (r?.still) return r.still.progress({ done: r.sub[0], of: r.sub[1], waiting });
    if (!r || !this.watch) return;
    const s = (performance.now() - r.started) / 1000;
    this.watch({ done: r.i, frames: r.n, elapsedS: s, etaS: r.i > 0 ? (s / r.i) * (r.n - r.i) : Number.NaN, waiting });
  }
  constructor(private d: StudioDeps) {}

  /** RV5: the settings a film holds, as the player had them (null: none held — no film) — the preferences written meanwhile are
   *  these (main.ts's persistence), not the film's */
  private playedValues: Partial<Settings> | null = null;
  played(): Partial<Settings> | null {
    return this.playedValues;
  }
  /** The film's settings set on the game's (and the view's, when a spectator's copy), the player's kept to be put back. */
  private hold(values: Partial<Settings>) {
    const game = (this.d.game?.() ?? this.d.settings()) as unknown as Record<string, unknown>;
    const view = this.d.settings() as unknown as Record<string, unknown>;
    const played: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(values)) {
      played[k] = game[k];
      game[k] = v;
      if (view !== game) view[k] = v;
    }
    this.playedValues = played as Partial<Settings>;
  }
  /** The player's settings put back (the game's and the view's). */
  private release() {
    const played = this.playedValues;
    if (!played) return;
    const game = this.d.game?.() ?? this.d.settings();
    const view = this.d.settings();
    Object.assign(game, played);
    if (view !== game) Object.assign(view, played);
    this.playedValues = null;
  }

  get active() {
    return !!this.run;
  }
  state() {
    const r = this.run;
    return r ? { frame: r.i, frames: r.n, elapsedS: (performance.now() - r.started) / 1000, waiting: this.waitingNow } : null;
  }
  stop() {
    if (!this.run) return;
    this.run.stop = true;
    this.run.abort.abort();
  }
  /** A still held between two of its sub-images, or gone on with. */
  pause(on: boolean) {
    if (this.run) this.run.paused = on;
  }

  /** The frame just stepped drawn, then held until its data and compiles are in (capped): what it waited for. */
  /** `data`: the world's data waited for too (readiness), else the compiles alone; `sub`: a frame's later sub-image (RV6) — its waits
   *  added to the frame's, its first draw the first one's */
  private async settle(before: number, capMs: number, f: StudioFrame, data = true, sub = false) {
    const r = this.d.renderer;
    const t0 = performance.now();
    await this.drawn(before, capMs);
    const drawMs = performance.now() - t0;
    if (!sub) f.drawMs = drawMs;
    const why = new Set<string>(sub ? f.waits : []);
    // (the time since the last look counted under each reason seen then)
    let was: string[] = [];
    let looked = performance.now();
    let redrawn = false;
    const still = this.run?.still;
    let last = "";
    let moved = t0;
    for (;;) {
      const ready = data ? await this.d.readiness() : { ready: true, why: [] as string[] };
      const more = data && still ? this.d.awaited?.() : null;
      if (more) Object.assign(ready, { ready: false, why: [...ready.why, more] });
      const done = r.frameCompleteness();
      const now = performance.now();
      for (const k of was) f.waitBy[k] = (f.waitBy[k] ?? 0) + (now - looked);
      looked = now;
      // (a stand-in drawn while its compile landed — complete now, the image still the stand-in's: one frame more, once)
      if (ready.ready && done.complete && done.standIns.length > 0 && !redrawn) {
        redrawn = true;
        f.held++;
        await this.drawn(this.d.clock.converge(1), 5000);
        continue;
      }
      if (ready.ready && done.complete) {
        f.standIns = done.standIns;
        break;
      }
      was = [...ready.why.map(reasonKey), ...done.compiling.map((c) => `compile ${reasonKey(c)}`)];
      for (const w of was) why.add(w);
      const whyNow = [...ready.why, ...done.compiling].join();
      if (whyNow !== last) {
        last = whyNow;
        moved = performance.now();
      }
      const stalled = !!still && performance.now() - moved > (still.stallS ?? STILL_STALL_S) * 1000;
      if (stalled || performance.now() - t0 > capMs) {
        f.incomplete = [...new Set([...f.incomplete, ...ready.why, ...done.compiling.map((c) => `compile ${c}`)])];
        f.standIns = done.standIns;
        break;
      }
      if (f.held % 10 === 0) this.tell([...ready.why, ...done.compiling.map((c) => `compile ${c}`)].slice(0, 2).join(", "));
      // (one more frame over the scene as it stands: the data in, the compiles landing, its history refining)
      const at = this.d.clock.converge(1);
      f.held++;
      await this.drawn(at, 5000);
    }
    f.waitMs = (sub ? f.waitMs : 0) + performance.now() - t0 - drawMs;
    f.waits = [...why];
  }

  /** RV3: the frame, complete, rendered to convergence when the raster is not in its view (film-clock.ts `still`): its time and samples
   *  logged; a failure (the cap, an error) logged and the frame left live; a film stopped mid-frame let go. */
  private async converged(c: StudioConverge, f: StudioFrame, signal: AbortSignal) {
    const r = this.d.renderer;
    if (r.rasterInView) {
      f.still = "raster";
      return;
    }
    this.tell(`converging ${c.spp} samples`);
    try {
      f.still = await this.d.clock.still(this.d.settings(), this.d.time?.() ?? 0, c, signal);
    } catch (e) {
      if (signal.aborted) return;
      f.still = { error: (e as Error).message };
    }
  }

  /** Until the renderer has completed a frame past `before` (or the cap). */
  private async drawn(before: number, capMs: number) {
    const t0 = performance.now();
    while (this.d.renderer.completedFrames <= before && performance.now() - t0 < capMs) await sleep(2);
  }

  /** The HUD laid over the film's frame (D2), null when none: the screen's shows it only when the film has it. */
  private hudOf(job: Required<Pick<StudioJob, "hud">>) {
    const hud = job.hud === "off" || (job.hud === "cockpit" && !this.d.inCockpit()) ? null : this.d.hud();
    document.body.classList.toggle("studio-nohud", !hud);
    return hud && hud.width > 0 && hud.height > 0 ? hud : null;
  }

  /** RV6: the frame as the mean of its sub-images (renderer.studioAccumulated: at the film's size), the HUD over it when kept. */
  private async composeAccumulated(job: Required<Pick<StudioJob, "width" | "height" | "hud">>) {
    const img = await this.d.renderer.studioAccumulated();
    const out = new OffscreenCanvas(img.width, img.height);
    const ctx = out.getContext("2d")!;
    ctx.putImageData(
      new ImageData(new Uint8ClampedArray(img.data.buffer as ArrayBuffer, img.data.byteOffset, img.data.length), img.width, img.height),
      0,
      0,
    );
    const hud = this.hudOf(job);
    if (hud) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(hud, 0, 0, img.width, img.height);
    }
    return out;
  }

  /** The image shown, without the page's interface: the view, the HUD over it when kept, at the film's size. */
  private async compose(job: Required<Pick<StudioJob, "width" | "height" | "hud">>) {
    const img = await this.d.renderer.exportRGBA(this.d.settings(), true);
    const src = new OffscreenCanvas(img.width, img.height);
    const sctx = src.getContext("2d")!;
    sctx.putImageData(
      new ImageData(new Uint8ClampedArray(img.data.buffer as ArrayBuffer, img.data.byteOffset, img.data.length), img.width, img.height),
      0,
      0,
    );
    const hud = this.hudOf(job);
    if (hud) sctx.drawImage(hud, 0, 0, img.width, img.height);
    this.shown = [img.width, img.height];
    if (img.width === job.width && img.height === job.height) return src;
    // (a ratio over 1: the image brought down — the browser's high-quality filter, a box of the ratio's width)
    const out = new OffscreenCanvas(job.width, job.height);
    const octx = out.getContext("2d")!;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(src, 0, 0, job.width, job.height);
    return out;
  }

  /** The film's sound rendered and written (RV4): a failure told in `soundError`, the picture kept. */
  private async sound(writer: VideoWriter, o: StudioJob, seconds: number, res: StudioResult) {
    try {
      if (!this.d.renderSound) throw new Error("no sound renderer");
      const calls = o.source ? (o.source.sound ?? null) : this.d.clock.taped();
      if (!calls?.length) throw new Error(o.source ? "the recording has no sound taped" : "no sound taped");
      this.tell("sound");
      const t0 = performance.now();
      const buf = await this.d.renderSound(calls, seconds, SOUND_PREROLL_S);
      const renderMs = performance.now() - t0;
      const w = await writer.addSound(buf);
      const chans = [...Array(buf.numberOfChannels)].map((_, c) => buf.getChannelData(c));
      res.sound = {
        ...levelOf(chans),
        seconds: w.seconds,
        calls: calls.length,
        firstUs: w.firstUs,
        codec: w.codec,
        bitrate: w.bitrate,
        renderMs,
      };
    } catch (e) {
      res.soundError = (e as Error).message;
    }
  }

  /** A film: `frames` steps of 1/fps s from the scene as it is now, each frame complete or told, encoded to H.264 (else VP9). */
  async render(o: StudioJob): Promise<StudioResult> {
    if (this.run) throw new Error("studio: a film is rendering");
    const width = Math.max(16, Math.round(o.width) & ~1);
    const height = Math.max(16, Math.round(o.height) & ~1);
    const fps = o.fps ?? 24;
    const n = Math.max(1, Math.round(o.frames ?? (o.source ? o.source.seconds * fps : fps)));
    // (RV5: the canvas within the device's textures — a 4K film at ratio 2 is 7680×4320 —, the scene's target within the raster's
    // pixel budget: past it the raster idles, the near Earth traced alone. RV6: the film's budget, four times the game's — a 1080p
    // film at its true ratio 2 —, within the device's largest buffer (the live target's accumulation, 16 bytes a pixel); the device's
    // memory checked at the start, the game's budget the fallback)
    const asked = Math.min(4, Math.max(1, o.ratio ?? 1));
    const budget = Math.min(STUDIO_RASTER_MAX_PIXELS, this.d.renderer.maxRender.pixels);
    let fit = fitRatio(width, height, asked, this.d.renderer.maxRender.dimension, budget);
    let ratio = fit.ratio;
    const hud = o.hud ?? "cockpit";
    const capMs = (o.waitCapS ?? (o.still ? STILL_CAP_S : 30)) * 1000;
    const subframes = Math.max(1, Math.min(16, Math.round(o.subframes ?? 1)));
    const run: NonNullable<Studio["run"]> = {
      ...{ stop: false, i: 0, n, started: performance.now(), abort: new AbortController() },
      ...{ still: o.still, sub: [0, subframes] as [number, number], paused: false },
    };
    this.run = run;
    const res: StudioResult = {
      frames: 0,
      width,
      height,
      render: [0, 0],
      shown: [0, 0],
      fps,
      seconds: n / fps,
      format: null,
      blob: null,
      log: [],
      kept: new Map(),
      stopped: false,
      error: null,
      wallS: 0,
      prep: null,
      foci: 0,
      quality: {
        subsampling: o.subsampling ?? 1,
        ratio,
        scale: fit.scale,
        ratioLowered: fit.lowered,
        wait: o.wait ?? "all",
        spp: o.converge?.spp ?? 0,
        shutter: o.shutter ?? 0.5,
        subframes,
        rasterBudget: budget,
        canvasPixels: Math.round(width * ratio) * Math.round(height * ratio),
        memoryFallback: null,
        fullRate: !!o.fullRate,
      },
      preroll: { ms: 0, waits: [], incomplete: [] },
      held: {},
      sound: null,
      soundError: null,
      file: null,
      rate: null,
      png: 0,
    };
    const withSound = o.sound !== false && o.encode !== false;
    /** (RV6) the game's rhythm of the water and the clouds put back — set once the film's is */
    let restoreRhythm: (() => void) | null = null;
    let writer: VideoWriter | null = null;
    let spoolKind: StudioFile["spool"] = "memory";
    const r = this.d.renderer;
    // (the sky chart's words are the interface's: not in the film)
    const words = r.exportWords;
    r.exportWords = null;
    // (D6, RV5: the film's settings — its sub-sampling, its view, the motion blur's gate for its shutter —, not the game's as it is
    // played: held on the game's settings, the player's set back after)
    res.held = filmSettings({
      subsampling: res.quality.subsampling,
      shutter: res.quality.shutter,
      subframes: res.quality.subframes,
      view: o.view,
      played: this.d.game?.() ?? this.d.settings(),
    });
    this.hold(res.held);
    try {
      if (o.encode !== false) {
        const cfg = await VideoWriter.supported(width, height, fps, o.format ?? "mp4", o.rate);
        if (!cfg) throw new Error(`this browser cannot encode a video at ${width}×${height}`);
        // (RV4: the picture spooled on disk as it is encoded — the spools a page closed mid-film left swept first)
        let spool: ByteSpool = memorySpool();
        if (this.spoolToDisk && opfsWritable()) {
          await sweepSpools();
          spool = await opfsSpool(`spool-${Date.now()}.bin`);
          spoolKind = "browser";
        }
        writer = new VideoWriter(cfg, fps, spool);
        res.format = writer.format;
        res.rate = writer.rate;
      }
      // (RV6: the raster's budget the film's while it renders; an allocation the device refuses at the film's size — its canvas's
      // targets, the raster's — counted from here)
      r.rasterMaxPixels = budget;
      // (RV6: the water and the clouds at full rate — the Studio's kernels, compiled below before the first frame)
      const rhythm = { csm: r.csmEvery, clv: r.clvEvery };
      if (o.fullRate) {
        r.waterFullRate = true;
        r.csmEvery = 1;
        r.clvEvery = 1;
      }
      restoreRhythm = () => {
        r.waterFullRate = false;
        r.csmEvery = rhythm.csm;
        r.clvEvery = rhythm.clv;
      };
      if (o.still) r.stillClock = "page";
      const liveHeight = r.size.height;
      const oomBefore = r.gpuOutOfMemory;
      this.d.frame({ width, height, ratio, scale: fit.scale, still: !!o.still });
      // (RV8: the near scene centred along the film's route — the first stretch's asked now, made while the route's cells are)
      const places = this.focusRoute ? (o.source?.places ?? []) : [];
      const foci = places.length ? sceneFoci(places, FOCUS_HOLD * r.earthScenery.nextRadius()) : [];
      r.earthScenery.focus = focusAt(foci, 0);
      res.foci = foci.length;
      // (RV8: the route's data made before the first frame — the frames then wait only for what the route could not tell; the near
      // scene asked once the cells about its first centre are made, its first one complete)
      if (o.prepare && this.prepRoute && res.quality.wait === "all") {
        this.tell("route");
        const at = r.earthScenery.focus;
        r.earthScenery.paused = !!at;
        res.prep = await o.prepare(
          (what) => this.tell(what),
          run.abort.signal,
          at
            ? {
                at,
                made: () => {
                  r.earthScenery.paused = false;
                },
              }
            : undefined,
        );
        r.earthScenery.paused = false;
      }
      // (the sound taped as the film is stepped — a recording brings its own)
      this.d.clock.start({ fps, shutter: res.quality.shutter, audio: withSound && !o.source });
      // (the canvas at its new size: one frame drawn over the scene as it stands before the first step)
      await this.drawn(this.d.clock.converge(1), 5000);
      // (RV6: its memory — a refusal: the film drawn within the game's budget, as RV5's, told; two frames for the errors to come back)
      await this.drawn(this.d.clock.converge(1), 5000);
      if (r.gpuOutOfMemory > oomBefore && budget > TERRAIN_RASTER_MAX_PIXELS) {
        res.quality.memoryFallback = r.gpuOutOfMemoryLast || "out of memory";
        r.rasterMaxPixels = TERRAIN_RASTER_MAX_PIXELS;
        fit = fitRatio(width, height, asked, r.maxRender.dimension, TERRAIN_RASTER_MAX_PIXELS);
        ratio = fit.ratio;
        Object.assign(res.quality, {
          ratio,
          scale: fit.scale,
          ratioLowered: fit.lowered,
          rasterBudget: TERRAIN_RASTER_MAX_PIXELS,
          canvasPixels: Math.round(width * ratio) * Math.round(height * ratio),
        });
        this.d.frame({ width, height, ratio, scale: fit.scale, still: !!o.still });
        this.tell(`memory: ratio ${ratio.toFixed(2)}`);
        await this.drawn(this.d.clock.converge(1), 5000);
      }
      // (RV6: before the first frame, the compiles the film's size and its kernels asked — the full rate's — landed, 120 s at most)
      {
        const p0 = performance.now();
        const pf: StudioFrame = { i: -1, ms: 0, drawMs: 0, held: 0, waitMs: 0, waits: [], waitBy: {}, incomplete: [], standIns: [] };
        await this.settle(this.d.clock.converge(1), 120_000, pf, false);
        res.preroll = { ms: Math.round(performance.now() - p0), waits: pf.waits, incomplete: pf.incomplete };
      }
      // (an image: the night's lamps as large a part of it as of the screen — their whole light kept, whatever the size asked)
      if (o.still) r.lightScale = Math.max(1, r.size.height / Math.max(liveHeight, 1));
      for (let i = 0; i < n && !run.stop; i++) {
        run.i = i;
        this.tell();
        const t0 = performance.now();
        const f: StudioFrame = { i, ms: 0, drawMs: 0, held: 0, waitMs: 0, waits: [], waitBy: {}, incomplete: [], standIns: [] };
        const src = o.source;
        if (foci.length) r.earthScenery.focus = focusAt(foci, i / fps);
        // (RV6: the sub-images — a frame's K images within its shutter's opening, each stepped, complete, then added —; a traced frame
        // to converge — the last one drawn had no raster in view — keeps its one instant)
        const converging = !!o.converge && o.converge.spp > 0;
        const k = converging && !r.rasterInView ? 1 : res.quality.subframes;
        const steps = subSteps(1 / fps, res.quality.shutter, k);
        for (let s = 0; s < k && !run.stop; s++) {
          // (its instant: the frame's, less the steps after it — a recording's state set there, never before its start)
          const t = Math.max(0, i / fps - steps.slice(s + 1).reduce((a, b) => a + b, 0));
          while (run.paused && !run.stop) await sleep(50);
          if (run.stop) break;
          const before =
            o.still || (s > 0 && steps[s]! <= 0)
              ? this.d.clock.converge(1)
              : this.d.clock.frame({ dt: steps[s], sub: s > 0, ...(src ? { apply: () => src.apply(t) } : {}) }).before;
          // (a still: the world's data waited for once — what has not come in that time, a tile the source refuses, will not at the next)
          await this.settle(before, capMs, f, res.quality.wait === "all" && !(o.still && s > 0), s > 0);
          if (o.still && s === 0) r.holdStill();
          if (k > 1) {
            const added = await r.studioAccumulate(this.d.settings(), { width, height }, s === 0);
            this.shown = [added.width, added.height];
          }
          run.sub = [s + 1, k];
          if (o.still) this.tell();
        }
        if (run.stop) break;
        f.sub = k;
        f.at = this.d.sample?.() ?? null;
        if (this.trace) f.scene = this.d.scene?.();
        // (RV3: a traced frame converged offline — its image the one read back; the next step lets it go)
        // (at the film's size: its samples are its antialiasing — the ratio's supersampling is the raster's)
        if (converging && k === 1) await this.converged({ width, height, ...o.converge! }, f, run.abort.signal);
        const img = k > 1 ? await this.composeAccumulated({ width, height, hud }) : await this.compose({ width, height, hud });
        if (i === 0) {
          res.render = [r.size.width, r.size.height];
          res.shown = this.shown;
        }
        if (o.still) await o.still.held(img, f.incomplete);
        if (writer) await writer.addImage(img);
        if (o.pngDir) {
          await writePng(o.pngDir, i, img);
          res.png++;
        }
        if (o.keep?.includes(i)) res.kept.set(i, img);
        f.ms = performance.now() - t0;
        res.log.push(f);
        res.frames = i + 1;
        o.onFrame?.(i, n, f);
      }
      res.stopped = run.stop;
      if (writer && !run.stop) {
        if (withSound) await this.sound(writer, o, n / fps, res);
        // (RV4: the file — a file picked, else one of the browser's own: the film a File on disk, not in the page —, put together)
        this.tell("file");
        const sink = o.sink
          ? await o.sink()
          : opfsWritable()
            ? await fileSink(await browserFilm(`${Date.now()}.${writer.format}`), "browser")
            : undefined;
        const videoBytes = writer.videoBytes;
        res.blob = await writer.finish(sink);
        res.file = { kind: sink?.kind ?? "memory", name: sink?.name ?? null, bytes: res.blob.size, spool: spoolKind, videoBytes };
      }
    } catch (e) {
      res.error = (e as Error).message;
    } finally {
      writer?.close();
      r.studioAccumulateEnd();
      r.rasterMaxPixels = TERRAIN_RASTER_MAX_PIXELS;
      r.lightScale = 1;
      r.stillClock = null;
      restoreRhythm?.();
      r.exportWords = words;
      this.release();
      this.d.clock.stop();
      this.d.frame(null);
      r.earthScenery.focus = null;
      r.earthScenery.paused = false;
      document.body.classList.remove("studio-nohud");
      this.run = null;
      this.watch?.(null);
      res.wallS = (performance.now() - run.started) / 1000;
      this.last = res;
    }
    return res;
  }
}

/** RV4: a film's frame as a PNG in a folder (frame-00000.png …: a montage's image sequence) */
async function writePng(dir: FileSystemDirectoryHandle, i: number, img: OffscreenCanvas) {
  const blob = await img.convertToBlob({ type: "image/png" });
  const h = await dir.getFileHandle(`frame-${String(i).padStart(5, "0")}.png`, { create: true });
  const w = await h.createWritable({ keepExistingData: false });
  await w.write(blob);
  await w.close();
}

/** The frames' costs summed up: median, 95th percentile, max [ms]; how many waited, how many were taken incomplete. */
export function studioSummary(log: readonly StudioFrame[]) {
  const q = (xs: number[], p: number) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]! : 0;
  };
  const ms = log.map((f) => f.ms);
  const waits = new Map<string, number>();
  for (const f of log) for (const w of f.waits) waits.set(w, (waits.get(w) ?? 0) + 1);
  // (RV8: the film's wait by reason [ms], a frame's held time under each reason it waited on then)
  const waitMs: Record<string, number> = {};
  for (const f of log) for (const [k, ms] of Object.entries(f.waitBy ?? {})) waitMs[k] = Math.round((waitMs[k] ?? 0) + ms);
  // (RV3: the converged frames — how many, their offline render's median time [ms], the ones left live by the raster or a failure)
  const stills = log.flatMap((f) => (f.still && typeof f.still === "object" && "ms" in f.still ? [f.still.ms] : []));
  return {
    frames: log.length,
    converged: stills.length,
    convergeMs: Math.round(q(stills, 0.5)),
    liveRaster: log.filter((f) => f.still === "raster").length,
    convergeFailed: log.filter((f) => f.still && typeof f.still === "object" && "error" in f.still).length,
    median: Math.round(q(ms, 0.5)),
    p95: Math.round(q(ms, 0.95)),
    max: Math.round(Math.max(0, ...ms)),
    waited: log.filter((f) => f.waitMs > 1).length,
    held: log.reduce((a, f) => a + f.held, 0),
    incomplete: log.filter((f) => f.incomplete.length > 0).length,
    standIns: log.filter((f) => f.standIns.length > 0).length,
    waits: Object.fromEntries(waits),
    waitMs,
  };
}
