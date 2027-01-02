import type { CameraController } from "./controls";
import type { OfflineOptions, OfflineStatus, Renderer } from "./renderer";
import type { Settings } from "./settings";
import type { Simulation } from "./sim";
import type { RecordingInfo } from "./studio/recording-store";
import { prepareRoute } from "./studio/readiness";
import type { Studio, StudioSound } from "./studio/studio";
import type { Take, TakeState } from "./take";
import { fmtFactor, fmtWarp, realTimeSpeed, warpLadder } from "./clock";
import { VIDEO_EXT, VIDEO_RATES, VideoWriter, type VideoFormat } from "./video";
import { browserFilm, type FilmSink, fileSink, memorySink, opfsSpool, opfsWritable, sweepSpools } from "./video-file";
import { DRAFT_SPP, draftSize, SHOTS as SHOT_IDS, type Shot, videoFrames, videoName } from "./photo/videoplan";
import {
  convergeOptions,
  fitRatio,
  STUDIO_RASTER_MAX_PIXELS,
  STUDIO_TIERS,
  type StudioTier,
  TIERS,
  type TracedIntegrator,
  tierOf,
  stillByGame,
  stillImages,
} from "./studio/tiers";
import { onEscape } from "./ui/keys";
import { t, tf } from "./i18n";

/** The options' names as shown (their values stay the English keys below). */
const OPTION_TEXT: Record<string, string> = {
  Viewport: t("Viewport"),
  Custom: t("Custom"),
  "Square 2048²": t("Square 2048²"),
  "Square 4096²": t("Square 4096²"),
  "Portrait 2160×3840": t("Portrait 2160×3840"),
  "Reference · Dormand–Prince, tol 1e-6": t("Reference · Dormand–Prince, tol 1e-6"),
  "High · Dormand–Prince, tol 1e-5": t("High · Dormand–Prince, tol 1e-5"),
  "Draft · fixed-step RK4, ε 0.02": t("Draft · fixed-step RK4, ε 0.02"),
  "Video · Full HD frames, motion blur": t("Video · Full HD frames, motion blur"),
  "Mega photo · 8K reference": t("Mega photo · 8K reference"),
  off: t("off"),
  Off: t("Off"),
  "180° (half a frame)": t("180° (half a frame)"),
  "360° (whole frame)": t("360° (whole frame)"),
  "Interactive (30 ms/frame)": t("Interactive (30 ms/frame)"),
  "Balanced (80 ms/frame)": t("Balanced (80 ms/frame)"),
  "Turbo (250 ms/frame)": t("Turbo (250 ms/frame)"),
};

const RESOLUTIONS: Record<string, [number, number] | null> = {
  Viewport: null,
  "HD 1280×720": [1280, 720],
  "Full HD 1920×1080": [1920, 1080],
  "QHD 2560×1440": [2560, 1440],
  "4K UHD 3840×2160": [3840, 2160],
  "5K 5120×2880": [5120, 2880],
  "8K UHD 7680×4320": [7680, 4320],
  "Square 2048²": [2048, 2048],
  "Square 4096²": [4096, 4096],
  "Portrait 2160×3840": [2160, 3840],
  Custom: null,
};

const INTEGRATORS: Record<string, { tolerance: number; eps: number; maxSteps: number }> = {
  "Reference · Dormand–Prince, tol 1e-6": { tolerance: 1e-6, eps: 0.02, maxSteps: 12000 },
  "High · Dormand–Prince, tol 1e-5": { tolerance: 1e-5, eps: 0.02, maxSteps: 8000 },
  "Draft · fixed-step RK4, ε 0.02": { tolerance: 0, eps: 0.02, maxSteps: 6000 },
};

/** Render presets: what each purpose needs from resolution, sampling and integration. */
const PRESETS: Record<string, { res: string; spp: string; integ: string; noise: string; budget: string; video?: boolean } | null> = {
  Custom: null,
  // per frame: enough samples for a clean, temporally stable frame; fixed noise threshold so that
  // successive frames converge alike; motion blur (180° shutter) set in the Video section
  "Video · Full HD frames, motion blur": {
    res: "Full HD 1920×1080",
    spp: "64",
    integ: "High · Dormand–Prince, tol 1e-5",
    noise: "1 %",
    budget: "Turbo (250 ms/frame)",
    video: true,
  },
  // the largest resolution the GPU holds (8K if possible), reference integration, 1024 spp
  "Mega photo · 8K reference": {
    res: "8K UHD 7680×4320",
    spp: "1024",
    integ: "Reference · Dormand–Prince, tol 1e-6",
    noise: "0.2 %",
    budget: "Turbo (250 ms/frame)",
  },
};

/** The video's shots: the scene going on from now (as live), a recorded take, a camera move, the director's cameras. */
const SHOTS: Record<Shot, string> = {
  recording: t("A recording (● in the game)"),
  live: t("Live: the scene goes on from now"),
  take: t("The replay's take"),
  orbit: t("Cinematic orbit around the target"),
  dive: t("Dive to the horizon"),
  journey: t("Journey through the wormhole"),
  director: t("The director's cameras (a ship flown)"),
};
const SHUTTERS: Record<string, number> = { Off: 0, "180° (half a frame)": 0.5, "360° (whole frame)": 1 };

const BUDGETS: Record<string, number> = {
  "Interactive (30 ms/frame)": 30,
  "Balanced (80 ms/frame)": 80,
  "Turbo (250 ms/frame)": 250,
};

function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec)) return "—";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : m ? `${m}m ${String(r).padStart(2, "0")}s` : `${r}s`;
}

interface DialogDeps {
  renderer: Renderer;
  settings: Settings;
  /** the simulation: a video steps it (sim.ts) */
  sim: Simulation;
  /** the take recorded live (take.ts) */
  take: Take;
  /** a take's frame: the renderer's state and the scene's time as recorded */
  applyState: (st: TakeState) => void;
  /** the scene before a video, and back to it after */
  snapshot: () => unknown;
  restore: (snap: unknown) => void;
  time: () => number;
  download: (blob: Blob, name: string) => void;
  /** a file's name before its extension; `size`: the image's (a video's: its own, not the window's it is named after) */
  fileStem: (size?: readonly [number, number]) => string;
  onActiveChange: (active: boolean) => void;
  /** (PLAN-MENU-HAUT MH2, Sam's M5) the render's state for the bar's chip: running with its box closed, its progress */
  onProgress?: (p: RenderProgress) => void;
  camera: CameraController;
  /** the director's cameras: whether they can film (a ship flown), and set — how to put the view back */
  director?: { available(): boolean; set(): () => void };
  /** a video done: shown, saved (else downloaded) */
  onVideo?: (v: VideoDone) => void;
  /** why the renderer cannot be taken now (a live capture grabbing the view), or null */
  busy?: () => string | null;
  /** the player's Studio (PLAN-RENDU-VIDEO-AAA RV2): a shot that goes on from now is filmed by it — the live image, each frame complete,
   *  everything on screen but the interface; a take keeps the traced path until its state tape (RV7) */
  studio?: () => Studio;
  /** an image made by the Studio (startStill): its state at each step */
  onStill?: (st: OfflineStatus) => void;
  /** the game's recordings (● in the game — RV7): their list, and one as the Studio's source from `from` to `to` [s] (why not: a string) */
  recordings?: {
    list(): Promise<RecordingInfo[]>;
    source(
      id: string,
      from: number,
      to?: number,
    ): Promise<
      { seconds: number; apply(t: number): void; begin(): Promise<string | null>; end(): void; track?: [number, number][] } | string
    >;
  };
}

/** A video asked (the dialog's, the photo bar's, TARS's): what is not given, the dialog's fields. */
/** A render's state as the bar's chip shows it (main.ts): on, its box shown, done, 0…1, a video. */
export interface RenderProgress {
  active: boolean;
  boxShown: boolean;
  done: boolean;
  progress: number;
  video: boolean;
}

export interface VideoJob {
  shot: Shot;
  /** its length [s] (a take: its own) */
  seconds?: number;
  fps?: number;
  /** the scene's time: as live, frozen (0), or a warp [M/s] */
  rate?: "live" | number;
  /** the shutter, a fraction of the frame's interval (motion blur) */
  shutter?: number;
  /** a draft: 640×360 at most, 4 samples, the fixed-step integrator — the shot and its timing tested in seconds */
  draft?: boolean;
  format?: VideoFormat;
  /** the scene put back where it was after */
  restore?: boolean;
  /** the game's sound in the film (default true): the engines, the wind, the game's events — no beeps, voices, music (RV4; MP4 only) */
  sound?: boolean;
  /** the Studio's films (a recording, the scene from now): their own sub-sampling (1: every pixel traced each frame, the default) —
   *  the game's own (realtimeSubsampling) set back after; PLAN-RENDU-VIDEO-AAA D6 */
  subsampling?: 1 | 2 | 3 | 4 | 6 | 8;
  /** the Studio's films: each frame drawn at the film's size × this (1 … 2, default 1), brought down to it */
  ratio?: number;
  /** the Studio's films: what each frame waits for — "all" (the default: the world's data and the shaders) or "shaders" (a quick
   *  film: the compiles alone, the data as they stand, the route not prepared) */
  wait?: "all" | "shaders";
  /** a recording's (shot "recording"): its id, from and to [s] of it */
  recording?: string;
  from?: number;
  to?: number;
  /** RV4: its rate — a key of VIDEO_RATES (default "high": 0.5 bit per pixel; a draft "standard") */
  bitrate?: keyof typeof VIDEO_RATES;
  /** RV4: where its file goes — "browser" (written into the browser's own file system as it is made, then downloaded) or "pick" (a
   *  file chosen at the start, written as the film is made: nothing to download) */
  saveTo?: "browser" | "pick";
  /** RV4: each frame also a PNG in a folder chosen at the start */
  png?: boolean;
  /** RV3: the Studio's traced frames (space, the hole, the far Earth: no raster in the view) rendered to convergence at these samples
   *  a pixel, or "live" (the default; one sample a pixel, blended — a draft's always); the raster's frames stay live */
  traced?: "live" | number;
  /** RV5: the film's quality tier (studio/tiers.ts TIERS) — its fields where the job does not give them (TARS's, the photo bar's);
   *  the dialog's jobs give them all */
  tier?: StudioTier;
  /** RV5: the converged traced frames' integrator — "high" (Dormand–Prince 1e-5, the default) or "reference" (1e-6) */
  integrator?: TracedIntegrator;
  /** RV5: the HUD laid over — "cockpit" (in the cockpit's view, the default), "all", "off" */
  hud?: "cockpit" | "all" | "off";
  /** RV5: the film's view, held while it renders and set back after — not given: the game's as played */
  look?: "camera" | "neutral";
  dof?: boolean;
  lensFlare?: number;
  detailReach?: Settings["detailReach"];
  /** RV6: each frame the mean of so many images within its shutter's opening (1: one image, the post pass's blur) */
  subframes?: number;
  /** RV6: the water at full rate and the clouds' maps refreshed whole each frame (the Studio's kernels) */
  fullRate?: boolean;
}

/** RV5: a job's tier (if any) filled in where the job leaves a field unsaid. */
export function withTier(job: VideoJob): VideoJob {
  if (!job.tier) return job;
  const q = TIERS[job.tier];
  const out: VideoJob = { ...job };
  const fill = <K extends keyof VideoJob>(k: K, v: VideoJob[K]) => {
    if (out[k] === undefined && v !== undefined) out[k] = v;
  };
  fill("draft", q.draft);
  fill("ratio", q.ratio);
  fill("subsampling", q.subsampling);
  fill("wait", q.wait);
  fill("traced", q.traced);
  fill("integrator", q.integrator);
  fill("shutter", q.shutter);
  fill("bitrate", q.bitrate);
  fill("detailReach", q.detailReach ?? undefined);
  fill("subframes", q.subframes);
  fill("fullRate", q.fullRate);
  return out;
}

/** A video done: its file and what it is. */
export interface VideoDone {
  /** what was asked (the final from a draft: the same, not a draft) */
  job: VideoJob;
  blob: Blob;
  name: string;
  shot: Shot;
  draft: boolean;
  format: VideoFormat;
  width: number;
  height: number;
  fps: number;
  frames: number;
  seconds: number;
  /** its sound as written (null: none — why in `soundError`) */
  sound?: StudioSound | null;
  soundError?: string | null;
  /** RV4: where it was written — "picked" (the player's file: saved already), "browser" (the browser's own: to download), "memory" */
  saved?: FilmSink["kind"];
}

/** The video rendering now (null: none). */
export interface VideoState {
  shot: Shot;
  draft: boolean;
  format: VideoFormat | null;
  width: number;
  height: number;
  /** the frame being rendered (from 0), of how many */
  frame: number;
  frames: number;
  /** the time left [s] (NaN: not known yet) */
  etaS: number;
}

const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The dialog's page, built in the interface's language (its ids are the dialog's handles, its classes style.css's). */
function mountPanel(): HTMLElement {
  const sec = document.createElement("section");
  sec.id = "render";
  sec.className = "glass";
  sec.hidden = true;
  sec.dataset.testid = "render";
  const L = (label: string, control: string, title?: string) =>
    `<label${title ? ` title="${esc(title)}"` : ""}>${esc(label)}${control}</label>`;
  sec.innerHTML = `
      <header>
        <div>
          <h2>${esc(t("Offline render"))}</h2>
          <p>${esc(t("Scene frozen in time · any resolution · rendered progressively over many frames"))}</p>
        </div>
        <button id="render-close" class="icon" title="${esc(t("Hide (the render keeps running)"))}" aria-label="${esc(t("Hide (the render keeps running)"))}">✕</button>
      </header>
      <div class="form">
        ${L(t("Preset"), '<select id="r-preset"></select>', t("Sets resolution, sampling and integrator for the purpose"))}
        ${L(t("Resolution"), '<select id="r-res"></select>')}
        <div class="pair">
          ${L(t("Width"), '<input id="r-w" type="number" min="16" step="1" />')}
          ${L(t("Height"), '<input id="r-h" type="number" min="16" step="1" />')}
        </div>
        ${L(t("Samples / pixel"), '<select id="r-spp"></select>')}
        ${L(t("Geodesic integrator"), '<select id="r-int"></select>')}
        ${L(t("Adaptive sampling (noise threshold)"), '<select id="r-noise"></select>', t("Stop sampling a pixel once the relative standard error of its mean falls below this value"))}
        ${L(t("Motion-blur shutter [M]"), '<input id="r-shutter" type="number" min="0" step="0.5" value="0" />', t("Exposure time in units of M = GM/c³; samples are spread over it (motion blur of the flow)"))}
        ${L(t("GPU budget"), '<select id="r-budget"></select>')}
      </div>
      <div class="progress"><div id="r-bar"></div></div>
      <div id="r-status" role="status" aria-live="polite"></div>
      <div class="actions">
        <button id="r-start" class="primary">${esc(t("Start render"))}</button>
        <button id="r-pause">${esc(t("Pause"))}</button>
        <button id="r-stop">${esc(t("Close"))}</button>
      </div>
      <details id="r-video">
        <summary>${esc(t("Video"))}</summary>
        <div class="form">
          ${L(t("Shot"), '<select id="v-source"></select>', t("What the video films: the scene as it goes on from now (the camera's mode, the ship and its autopilot, the mission — as live), a take recorded live (● on the time bar), a camera move, or the director's cameras"))}
          ${L(t("Film quality"), '<select id="v-tier" data-testid="video-tier"></select>', t("How well each frame is made — its pixels, what it waits for, the tracer's samples, the motion blur, the file's rate —, the settings below set at once. A setting changed by hand: Custom"))}
          <div id="v-tier-note" class="note" data-testid="video-tier-note"></div>
          <div id="v-recbox" hidden>
            ${L(t("Recording"), '<select id="v-rec"></select>', t("The recordings made with ● on the time bar, the latest first"))}
            <div class="pair">
              ${L(t("From [s]"), '<input id="v-from" type="number" min="0" step="0.1" value="0" />')}
              ${L(t("To [s]"), '<input id="v-to" type="number" min="0" step="0.1" />')}
            </div>
          </div>
          <div class="pair">
            ${L(t("Duration [s]"), '<input id="v-duration" type="number" min="1" max="600" step="1" value="24" />')}
            ${L(t("Frame rate"), '<select id="v-fps"></select>')}
          </div>
          <div class="pair">
            ${L(t("Time"), '<select id="v-rate"></select>', t("The scene's time during the video: the live warp, another one, or frozen (the camera moves in a still instant)"))}
            ${L(t("Shutter"), '<select id="v-shutter"></select>', t("Motion blur of the flow: exposure as a fraction of the frame interval"))}
          </div>
          ${L(t("Format"), '<select id="v-format"></select>', t("MP4 (H.264) plays everywhere; WebM (VP9) is open — the other one when this browser cannot encode it"))}
          <div class="pair">
            ${L(t("Bitrate"), '<select id="v-bitrate" data-testid="video-bitrate"></select>', t("The film's bits per pixel: higher, finer details and gradients, a bigger file. Constant quality: each frame encoded at the same quality, its bits as it needs (H.264)"))}
            ${L(t("Save to"), '<select id="v-save" data-testid="video-save"></select>', t("A file you choose as the render starts: the film written into it as it is made, its memory bounded whatever its length. Else the browser's own storage, then downloaded"))}
          </div>
          <label class="check" title="${esc(t("Each frame also saved as a PNG in a folder you choose as the render starts (frame-00000.png …), for a montage elsewhere"))}"><input id="v-png" type="checkbox" data-testid="video-png" /> ${esc(t("Also the frames as PNGs"))}</label>
          <div class="pair">
            ${L(t("Sub-sampling"), '<select id="v-sub" data-testid="video-sub"></select>', t("The film's own: one pixel in so many traced each frame (1: every one) — whatever the game's quality while it was flown"))}
            ${L(t("Pixel ratio"), '<input id="v-ratio" type="number" min="1" max="2" step="0.1" value="1" data-testid="video-ratio" />', t("Each frame drawn this much larger, then brought down to the film's size (1.2: 44 % more pixels, finer edges)"))}
          </div>
          ${L(t("Wait for"), '<select id="v-wait" data-testid="video-wait"></select>', t("Each frame waits for the world's data (tiles, buildings, forests) and the shaders: complete frames. Or for the shaders alone: a quick film, its frames with the data as they stand"))}
          <div class="pair">
            ${L(t("Traced scenes"), '<select id="v-traced" data-testid="video-traced"></select>', t("The frames the tracer draws alone — space, the black hole, the Earth seen from afar — rendered to convergence at so many samples a pixel: clean, slower. Live: as on screen. The Earth's raster near the ground is always live"))}
            ${L(t("Their integrator"), '<select id="v-integ" data-testid="video-integrator"></select>', t("The converged traced frames' geodesics: Dormand–Prince at 1e-5, or the reference at 1e-6 (slower, the finest rings)"))}
          </div>
          ${L(t("Ground detail reach"), '<select id="v-reach" data-testid="video-reach"></select>', t("How far the ground's detail is drawn (the scenery, the relief's windows) during the film — the game's own setting left as it is"))}
          <div class="pair">
            ${L(t("Sub-images"), '<select id="v-subimg" data-testid="video-subframes"></select>', t("Each frame the mean of so many images drawn within the shutter's opening: a true motion blur, finer edges — the time multiplied as much. The converged traced frames keep one instant"))}
            ${L(t("Water and clouds"), '<select id="v-fullrate" data-testid="video-fullrate"></select>', t("At the game's rhythm (the water's pixels shaded one in two each frame, the clouds' shadows refreshed in turn), or at full rate: every one each frame — a kernel of its own compiled at the film's start"))}
          </div>
          <div class="pair">
            ${L(t("HUD"), '<select id="v-hud" data-testid="video-hud"></select>', t("The helmet's or the head-up display's symbols laid over the film: in the cockpit's view (the default), in every view, or none. The rest of the interface is never filmed"))}
            ${L(t("Look"), '<select id="v-look" data-testid="video-look"></select>', t("The image's profile: the game's, Camera (a discreet footage grade, a light grain, a vignette) or Neutral (physical)"))}
          </div>
          <div class="pair">
            ${L(t("Depth of field"), '<select id="v-dof" data-testid="video-dof"></select>', t("A thin lens's blur in front of and behind the focus — the game's own setting left as it is"))}
            ${L(t("Lens flares"), '<select id="v-flare" data-testid="video-flare"></select>', t("The lens's ghosts and halo around the bright lights"))}
          </div>
          <label class="check" title="${esc(t("The engines, the wind and the game's events, as heard in the game — without the interface's beeps, the voices and the music (MP4)"))}"><input id="v-sound" type="checkbox" checked data-testid="video-sound" /> ${esc(t("The game's sound"))}</label>
          <label class="check" title="${esc(t("After the video, the scene returns to where it was (else it goes on from the video's end)"))}"><input id="v-restore" type="checkbox" checked /> ${esc(t("Return to the start afterwards"))}</label>
          <div id="v-note" class="note"></div>
        </div>
        <div class="actions">
          <button id="v-draft" title="${esc(t("640×360, 4 samples: the shot and its timing in seconds, before the final render"))}">${esc(t("Draft"))}</button>
          <button id="v-start" class="primary">${esc(t("Render video"))}</button>
          <button id="v-stop">${esc(t("Stop"))}</button>
        </div>
      </details>
      <div class="actions exports">
        <span>${esc(t("Export"))}</span>
        <button id="r-png" title="${esc(t("8-bit sRGB, tone-mapped"))}">PNG</button>
        <button id="r-png16" title="${esc(t("16 bits per channel sRGB, tone-mapped, no dithering"))}">${esc(t("PNG 16-bit"))}</button>
        <button id="r-exr" title="${esc(t("Linear scene radiance (half float), no bloom / tone mapping"))}">${esc(t("EXR (HDR)"))}</button>
      </div>`;
  document.body.append(sec);
  return sec;
}

/**
 * "Offline" render: the current scene frozen in time, rendered at any resolution over as many
 * frames as needed (bands of rows, progressive passes), with reference integration settings.
 */
export function setupRenderDialog(d: DialogDeps) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const panel = document.getElementById("render") ?? mountPanel();
  const resSel = $<HTMLSelectElement>("r-res");
  const wIn = $<HTMLInputElement>("r-w");
  const hIn = $<HTMLInputElement>("r-h");
  const sppSel = $<HTMLSelectElement>("r-spp");
  const intSel = $<HTMLSelectElement>("r-int");
  const noiseSel = $<HTMLSelectElement>("r-noise");
  const shutterIn = $<HTMLInputElement>("r-shutter");
  const budgetSel = $<HTMLSelectElement>("r-budget");
  const bar = $<HTMLElement>("r-bar");
  const status = $<HTMLElement>("r-status");
  const btnStart = $<HTMLButtonElement>("r-start");
  const btnPause = $<HTMLButtonElement>("r-pause");
  const btnStop = $<HTMLButtonElement>("r-stop");
  const exports = [$<HTMLButtonElement>("r-png"), $<HTMLButtonElement>("r-png16"), $<HTMLButtonElement>("r-exr")];
  const presetSel = $<HTMLSelectElement>("r-preset");
  const videoBox = $<HTMLDetailsElement>("r-video");
  const vSource = $<HTMLSelectElement>("v-source");
  const vDuration = $<HTMLInputElement>("v-duration");
  const vFps = $<HTMLSelectElement>("v-fps");
  const vRate = $<HTMLSelectElement>("v-rate");
  const vRestore = $<HTMLInputElement>("v-restore");
  const vSub = $<HTMLSelectElement>("v-sub");
  const vRatio = $<HTMLInputElement>("v-ratio");
  const vWait = $<HTMLSelectElement>("v-wait");
  const vTraced = $<HTMLSelectElement>("v-traced");
  const vSound = $<HTMLInputElement>("v-sound");
  const vNote = $<HTMLElement>("v-note");
  const vShutter = $<HTMLSelectElement>("v-shutter");
  const vFormat = $<HTMLSelectElement>("v-format");
  const vBitrate = $<HTMLSelectElement>("v-bitrate");
  const vSave = $<HTMLSelectElement>("v-save");
  const vPng = $<HTMLInputElement>("v-png");
  const vDraft = $<HTMLButtonElement>("v-draft");
  const vStart = $<HTMLButtonElement>("v-start");
  const vStop = $<HTMLButtonElement>("v-stop");
  const vTier = $<HTMLSelectElement>("v-tier");
  const vTierNote = $<HTMLElement>("v-tier-note");
  const vInteg = $<HTMLSelectElement>("v-integ");
  const vReach = $<HTMLSelectElement>("v-reach");
  const vSubimg = $<HTMLSelectElement>("v-subimg");
  const vFullRate = $<HTMLSelectElement>("v-fullrate");
  const vHud = $<HTMLSelectElement>("v-hud");
  const vLook = $<HTMLSelectElement>("v-look");
  const vDof = $<HTMLSelectElement>("v-dof");
  const vFlare = $<HTMLSelectElement>("v-flare");
  const vRecBox = $<HTMLElement>("v-recbox");
  const vRec = $<HTMLSelectElement>("v-rec");
  const vFrom = $<HTMLInputElement>("v-from");
  const vTo = $<HTMLInputElement>("v-to");
  /** the recordings (their summaries), refreshed as the video's section opens and as one is made */
  let recList: RecordingInfo[] = [];
  /** `newest`: a recording just made — it chosen, and the shot (the list's own choice kept otherwise) */
  const refreshRecordings = async (newest = false) => {
    try {
      recList = (await d.recordings?.list()) ?? [];
    } catch {
      recList = [];
    }
    // (a recording just made is the one filmed — the choice kept from before put Sam's earlier flight on screen)
    const keep = newest ? (recList[0]?.id ?? "") : vRec.value;
    vRec.innerHTML = recList
      .map(
        (r) =>
          `<option value="${esc(r.id)}">${esc(r.name)} · ${r.seconds.toFixed(1)} s · ${esc(new Date(r.created).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" }))}</option>`,
      )
      .join("");
    if (recList.some((r) => r.id === keep)) vRec.value = keep;
    syncRec();
    fillShots();
    if (newest && recList.length && !video) {
      vSource.value = "recording";
      syncShot();
    }
  };
  const syncRec = () => {
    const r = recList.find((x) => x.id === vRec.value);
    if (!r) return;
    vFrom.max = vTo.max = r.seconds.toFixed(1);
    if (!vTo.value || Number(vTo.value) > r.seconds || vTo.dataset.rec !== r.id) vTo.value = r.seconds.toFixed(1);
    if (vTo.dataset.rec !== r.id) vFrom.value = "0";
    vTo.dataset.rec = r.id;
  };
  vRec.onchange = syncRec;

  const fill = (sel: HTMLSelectElement, opts: string[], selected: string) => {
    sel.innerHTML = opts.map((o) => `<option value="${o}"${o === selected ? " selected" : ""}>${OPTION_TEXT[o] ?? o}</option>`).join("");
  };
  fill(resSel, Object.keys(RESOLUTIONS), "Full HD 1920×1080");
  fill(sppSel, ["16", "64", "256", "1024", "4096"], "256");
  fill(intSel, Object.keys(INTEGRATORS), "High · Dormand–Prince, tol 1e-5");
  fill(noiseSel, ["off", "0.2 %", "0.5 %", "1 %", "2 %"], "0.5 %");
  fill(budgetSel, Object.keys(BUDGETS), "Balanced (80 ms/frame)");
  fill(presetSel, Object.keys(PRESETS), "Custom");
  fill(vFps, ["24", "25", "30", "50", "60"], "24");
  fill(vShutter, Object.keys(SHUTTERS), "180° (half a frame)");
  vSub.innerHTML = ["1", "2", "3", "4", "6", "8"].map((x) => `<option value="${x}">×${x}</option>`).join("");
  vWait.innerHTML = `<option value="all">${esc(t("All the data"))}</option><option value="shaders">${esc(t("The shaders only (quick)"))}</option>`;
  vTraced.innerHTML = [
    ["live", t("Live, as on screen")],
    ["16", tf("Converged, {0} samples / pixel", 16)],
    ["64", tf("Converged, {0} samples / pixel", 64)],
  ]
    .map(([v, l]) => `<option value="${v}">${esc(l!)}</option>`)
    .join("");
  // (live by default: a converged frame costs ~50× a live one — Gargantua 6.6 s against 124 ms, RV3 —; its colour is the screen's
  // since 5 Dec 2026 — the offline image takes the live view's profile, PROBLEMES « Le rendu hors ligne vire au rouge », réglé)
  vTraced.value = "live";
  vFormat.innerHTML = `<option value="mp4">${t("MP4 · H.264")}</option><option value="webm">${t("WebM · VP9")}</option>`;
  vBitrate.innerHTML = [
    ["standard", t("Standard (0.25 bit/pixel)")],
    ["high", t("High (0.5 bit/pixel)")],
    ["higher", t("Very high (1 bit/pixel)")],
    ["constant", t("Constant quality (H.264)")],
  ]
    .map(([v, l]) => `<option value="${v}">${esc(l!)}</option>`)
    .join("");
  vBitrate.value = "high";
  // (RV5: the tiers — the quality's fields set at once —, then the film's own frame: the HUD, its look, its lens)
  const options_ = (sel: HTMLSelectElement, list: [string, string][]) =>
    (sel.innerHTML = list.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join(""));
  const TIER_LABEL: Record<StudioTier | "custom", string> = {
    draft: t("Draft · 640×360, the shot tested"),
    quick: t("Quick · the game's image at its best"),
    balanced: t("Balanced · supersampled, traced scenes converged"),
    maximal: t("Maximal · the finest, long"),
    custom: t("Custom"),
  };
  options_(
    vTier,
    [...STUDIO_TIERS, "custom" as const].map((id) => [id, TIER_LABEL[id]]),
  );
  options_(vInteg, [
    ["high", t("High · Dormand–Prince 1e-5")],
    ["reference", t("Reference · Dormand–Prince 1e-6")],
  ]);
  options_(vReach, [
    ["game", t("As in the game")],
    ["normal", t("Normal")],
    ["far", t("Far")],
    ["veryFar", t("Very far")],
  ]);
  options_(vSubimg, [
    ["1", t("One image")],
    ["2", "2"],
    ["4", "4"],
    ["8", "8"],
    ["16", "16"],
  ]);
  options_(vFullRate, [
    ["game", t("At the game's rhythm")],
    ["full", t("At full rate")],
  ]);
  options_(vHud, [
    ["cockpit", t("In the cockpit's view")],
    ["all", t("In every view")],
    ["off", t("None")],
  ]);
  options_(vLook, [
    ["game", t("As in the game")],
    ["camera", t("Camera")],
    ["neutral", t("Neutral")],
  ]);
  options_(vDof, [
    ["game", t("As in the game")],
    ["on", t("On")],
    ["off", t("Off")],
  ]);
  options_(vFlare, [
    ["game", t("As in the game")],
    ["0", t("None")],
    ["0.3", t("Discreet")],
    ["0.6", t("Strong")],
  ]);
  const shutterKey = (x: number) => Object.keys(SHUTTERS).find((k) => SHUTTERS[k] === x) ?? "Off";
  /** the quality's fields as they stand */
  const quality = () => ({
    ratio: Math.min(2, Math.max(1, Number(vRatio.value) || 1)),
    subsampling: Number(vSub.value) as 1 | 2,
    wait: (vWait.value === "shaders" ? "shaders" : "all") as "all" | "shaders",
    traced: (vTraced.value === "live" ? "live" : Number(vTraced.value)) as "live" | number,
    integrator: vInteg.value as TracedIntegrator,
    shutter: SHUTTERS[vShutter.value] ?? 0,
    bitrate: vBitrate.value as "standard" | "high" | "higher" | "constant",
    detailReach: vReach.value === "game" ? null : (vReach.value as Settings["detailReach"]),
    subframes: Number(vSubimg.value) || 1,
    fullRate: vFullRate.value === "full",
  });
  /** the tier chosen: its fields set */
  const applyTier = (id: StudioTier) => {
    const q = TIERS[id];
    vRatio.value = String(q.ratio);
    vSub.value = String(q.subsampling);
    vWait.value = q.wait;
    vTraced.value = String(q.traced);
    vInteg.value = q.integrator;
    vShutter.value = shutterKey(q.shutter);
    vBitrate.value = q.bitrate;
    vReach.value = q.detailReach ?? "game";
    vSubimg.value = String(q.subframes);
    vFullRate.value = q.fullRate ? "full" : "game";
  };
  /** what the tier makes, said under it: the film's size and its canvas's, its pixels, its waits, its traced frames, its blur, its rate */
  const syncTier = () => {
    const tier = vTier.value as StudioTier | "custom";
    const q = quality();
    const draft = tier === "draft";
    const [fw, fh] = [size[0] & ~1, size[1] & ~1];
    const [w, h] = draft ? draftSize(fw, fh) : [fw, fh];
    const fit = fitRatio(w, h, draft ? 1 : q.ratio, d.renderer.maxRender.dimension, STUDIO_RASTER_MAX_PIXELS);
    const ratio = fit.ratio;
    const drawn = ratio * fit.scale;
    const parts = [
      drawn !== 1 ? tf("{0} × {1}, drawn at {2} × {3}", w, h, Math.round(w * drawn), Math.round(h * drawn)) : `${w} × ${h}`,
      q.subsampling === 1 ? t("every pixel each frame") : tf("one pixel in {0} each frame", q.subsampling),
      q.wait === "all" && !draft ? t("the data and shaders waited for") : t("the shaders waited for"),
      q.traced === "live" || draft
        ? t("traced scenes live")
        : tf("traced scenes at {0} samples", q.traced) + (q.integrator === "reference" ? ` (${t("reference")})` : ""),
      q.shutter > 0 && !draft ? tf("motion blur {0}°", Math.round(q.shutter * 360)) : t("no motion blur"),
      ...(q.subframes > 1 && !draft ? [tf("{0} sub-images a frame", q.subframes)] : []),
      ...(q.fullRate && !draft ? [t("water and clouds at full rate")] : []),
    ];
    vTierNote.textContent = parts.join(" · ") + (fit.lowered && !draft ? ` — ${t("held within the ground raster's pixel budget")}` : "");
  };
  vTier.value = "quick";
  applyTier("quick");
  vTier.onchange = () => {
    if (vTier.value !== "custom") applyTier(vTier.value as StudioTier);
    syncTier();
  };
  // (a quality field edited by hand: the tier it now matches, else Custom)
  for (const el of [vRatio, vSub, vWait, vTraced, vInteg, vShutter, vBitrate, vReach, vSubimg, vFullRate])
    el.addEventListener("change", () => {
      vTier.value = tierOf(quality()) ?? "custom";
      syncTier();
    });
  const canPick = typeof (window as { showSaveFilePicker?: unknown }).showSaveFilePicker === "function";
  vSave.innerHTML = `<option value="browser">${esc(t("The browser, then downloaded"))}</option>${canPick ? `<option value="pick">${esc(t("A file chosen at the start"))}</option>` : ""}`;
  vPng.disabled = typeof (window as { showDirectoryPicker?: unknown }).showDirectoryPicker !== "function";

  presetSel.onchange = () => {
    const p = PRESETS[presetSel.value];
    if (!p) return;
    resSel.value = p.res;
    // mega photo: fall back to the largest resolution this GPU can hold
    const max = d.renderer.maxRender;
    const fits = (r: [number, number] | null) => !!r && r[0] <= max.dimension && r[1] <= max.dimension && r[0] * r[1] <= max.pixels;
    if (!fits(RESOLUTIONS[p.res] ?? null)) {
      resSel.value = ["5K 5120×2880", "4K UHD 3840×2160", "QHD 2560×1440"].find((k) => fits(RESOLUTIONS[k]!)) ?? "Full HD 1920×1080";
    }
    sppSel.value = p.spp;
    intSel.value = p.integ;
    noiseSel.value = p.noise;
    budgetSel.value = p.budget;
    shutterIn.value = "0";
    videoBox.open = !!p.video;
    syncSize();
  };
  // a hand edit leaves the preset
  for (const el of [resSel, sppSel, intSel, noiseSel, budgetSel]) el.addEventListener("change", () => (presetSel.value = "Custom"));

  let size: [number, number] = [1920, 1080];
  const syncSize = () => {
    const preset = RESOLUTIONS[resSel.value];
    if (resSel.value === "Viewport") size = [d.renderer.size.width, d.renderer.size.height];
    else if (preset) size = preset;
    else size = [Math.max(16, Number(wIn.value) | 0), Math.max(16, Number(hIn.value) | 0)];
    wIn.value = String(size[0]);
    hIn.value = String(size[1]);
    const custom = resSel.value === "Custom";
    wIn.disabled = hIn.disabled = !custom;
    const max = d.renderer.maxRender;
    const tooBig = size[0] > max.dimension || size[1] > max.dimension || size[0] * size[1] > max.pixels;
    const mem = (size[0] * size[1] * 24 * 1.5) / 2 ** 20;
    status.textContent = tooBig
      ? `⚠ ${tf("{0} exceeds this GPU's limits (max {1}px, {2} Mpx)", `${size[0]}×${size[1]}`, max.dimension, (max.pixels / 1e6).toFixed(0))}`
      : tf("{0} Mpx · ≈{1} MB of GPU memory", ((size[0] * size[1]) / 1e6).toFixed(1), mem.toFixed(0));
    btnStart.disabled = tooBig;
    // (RV5: the film's size is the picture's: its tier's summary with it)
    syncTier();
  };
  resSel.onchange = syncSize;
  wIn.onchange = hIn.onchange = syncSize;

  // (a capture: the picture saved by itself once converged — the pause menu's, the bar's, TARS's; the box keeps
  // the choice for a render started by hand)
  const autoBox = document.createElement("input");
  autoBox.type = "checkbox";
  autoBox.id = "r-autosave";
  {
    const label = document.createElement("label");
    label.className = "check";
    label.title = t("Once the render has converged, the PNG is saved without a click");
    label.append(autoBox, ` ${t("Save the PNG when done")}`);
    status.after(label);
  }
  /** what the render saves by itself once converged; whether it has */
  let autoSave: "png" | "png16" | "exr" | null = null;
  let autoSaved = false;
  /** a capture's own choice for the start it asks (undefined: the box's) */
  let captureSave: "png" | "png16" | "exr" | null | undefined;

  let active = false;
  /** the offline render paused (its button: Resume) */
  let offPaused = false;
  /** the render's last status (update): done, progress — for the bar's chip */
  let lastDone = false;
  let lastProgress = 0;
  /** a capture's picture being saved (its encode reads the converged render: the render ends after it) */
  let saving: Promise<void> | null = null;
  const report = () => d.onProgress?.({ active, boxShown: !panel.hidden, done: lastDone, progress: lastProgress, video: !!video });
  /** (Sam's M5) a capture converged and saved, its box closed: the game resumes by itself — the render ended */
  const finishCapture = () =>
    void saving?.then(() => {
      if (active && lastDone && autoSaved && panel.hidden && !video) btnStop.click();
    });
  const setActive = (a: boolean) => {
    active = a;
    btnPause.disabled = !a;
    btnStop.textContent = t("Close");
    btnStop.disabled = !a;
    for (const b of exports) b.disabled = !a;
    for (const el of [resSel, wIn, hIn, sppSel, intSel, noiseSel, shutterIn]) el.disabled = a;
    if (!a) syncSize();
    if (!a) (lastDone = false), (lastProgress = 0), (saving = null);
    d.onActiveChange(a);
    report();
  };

  const options = (): OfflineOptions => {
    const integ = INTEGRATORS[intSel.value]!;
    const noise = noiseSel.value === "off" ? 0 : parseFloat(noiseSel.value) / 100;
    return {
      width: size[0],
      height: size[1],
      spp: Number(sppSel.value),
      tolerance: integ.tolerance,
      eps: integ.eps,
      maxSteps: integ.maxSteps,
      noiseThreshold: noise,
      minSpp: 16,
      shutter: Math.max(0, Number(shutterIn.value) || 0),
      budgetMs: BUDGETS[budgetSel.value]!,
    };
  };

  /** the image the Studio is making, or shows made: how to close it, its pixels once there, its end */
  let still: {
    close: () => void;
    img: OffscreenCanvas | null;
    st: OfflineStatus;
    ended: Promise<void>;
    note: string;
    waiting: string;
  } | null = null;
  /**
   * An image near the ground (tiers.ts stillByGame: the offline path traces it ray by ray, without the towns' buildings, the zoom's relief
   * nor its photographs; no traced image near the ground — Sam, 15 Dec 2026): the game's own drawing, by the Studio, at the size asked:
   * the scene as it stands, its data waited for, the mean of several images drawn at twice the size where it fits.
   */
  const startStill = (studio: Studio) => {
    const of = stillImages(Number(sppSel.value));
    const [w, h] = [size[0] & ~1, size[1] & ~1];
    const fit = fitRatio(w, h, 2, d.renderer.maxRender.dimension, Math.min(STUDIO_RASTER_MAX_PIXELS, d.renderer.maxRender.pixels));
    const t0 = performance.now();
    const st: OfflineStatus = {
      ...{ width: w, height: h, progress: 0, spp: 0, targetSpp: of, elapsed: 0, eta: Number.NaN },
      ...{ paused: false, done: false },
    };
    const say = () => {
      st.elapsed = (performance.now() - t0) / 1000;
      st.eta = st.done ? 0 : st.spp > 0 ? (st.elapsed / st.spp) * (of - st.spp) : Number.NaN;
      d.renderer.still = st;
      d.onStill?.(st);
      update(st);
    };
    let close = () => {};
    const closed = new Promise<void>((r) => (close = r));
    const run: NonNullable<typeof still> = {
      ...{ close, img: null, st, ended: Promise.resolve(), waiting: "" },
      note: fit.scale < 1 ? tf("drawn at {0} % of that size, then enlarged", Math.round(fit.scale * 100)) : "",
    };
    still = run;
    setActive(true);
    say();
    run.ended = studio
      .render({
        ...{ width: w, height: h, ratio: 2, fps: 24, frames: 1, shutter: 0, subframes: of },
        ...{ encode: false, sound: false, hud: "off", wait: "all" },
        still: {
          progress: (p) => {
            st.spp = p.done;
            st.progress = Math.min(0.99, p.done / p.of);
            run.waiting = p.waiting;
            say();
          },
          held: async (img, missing) => {
            run.img = img;
            if (missing.length) run.note = [run.note, t("made without all its data: they did not come in")].filter(Boolean).join(" · ");
            st.done = true;
            st.progress = 1;
            say();
            await closed;
          },
        },
      })
      .then((res) => {
        d.renderer.still = null;
        still = null;
        btnStart.textContent = t("Start render");
        bar.style.width = "0%";
        setActive(false);
        if (res.error) status.textContent = `⚠ ${res.error}`;
      });
  };

  btnStart.onclick = () => {
    if (video) return void (status.textContent = `⚠ ${t("A video is rendering: stop it first")}`);
    const busy = d.busy?.();
    if (busy) return void (status.textContent = `⚠ ${busy}`);
    // (started again: the one under way ended first)
    if (still) {
      const again = still.ended;
      btnStop.click();
      return void again.then(() => btnStart.click());
    }
    syncSize();
    const integ = INTEGRATORS[intSel.value]!;
    const noise = noiseSel.value === "off" ? 0 : parseFloat(noiseSel.value) / 100;
    const opts: OfflineOptions = {
      width: size[0],
      height: size[1],
      spp: Number(sppSel.value),
      tolerance: integ.tolerance,
      eps: integ.eps,
      maxSteps: integ.maxSteps,
      noiseThreshold: noise,
      minSpp: 16,
      shutter: Math.max(0, Number(shutterIn.value) || 0),
      budgetMs: BUDGETS[budgetSel.value]!,
    };
    const studio = stillByGame(d.renderer.stillView) ? d.studio?.() : undefined;
    autoSave = captureSave !== undefined ? captureSave : autoBox.checked ? "png" : null;
    captureSave = undefined;
    autoSaved = false;
    offPaused = false;
    btnPause.textContent = t("Pause");
    btnStart.textContent = t("Restart");
    if (studio) return startStill(studio);
    d.renderer.startOffline(d.settings, d.time(), opts);
    setActive(true);
  };
  btnPause.onclick = () => {
    offPaused = !offPaused;
    if (still) {
      still.st.paused = offPaused;
      d.studio?.().pause(offPaused);
      update(still.st);
    } else d.renderer.pauseOffline(offPaused);
    btnPause.textContent = offPaused ? t("Resume") : t("Pause");
  };
  btnStop.onclick = () => {
    autoSave = null;
    if (still) {
      d.studio?.().stop();
      return still.close();
    }
    d.renderer.cancelOffline();
    btnStart.textContent = t("Start render");
    bar.style.width = "0%";
    setActive(false);
  };
  budgetSel.onchange = () => d.renderer.setOfflineBudget(BUDGETS[budgetSel.value]!);

  // ------------------------------------------------------------------ video
  // Each frame is an offline render of the scene at that frame. The shot either goes on from now with
  // the simulation's own step (sim.ts: the camera's mode, the ship and its autopilots, the mission, the
  // cinematics, the director's cameras — as live, the user's keys left out), or replays a take recorded live
  // (take.ts). Frames are encoded (H.264 in an MP4, else VP9 in a WebM) as they come; the scene returns to where
  // it was afterwards. A draft: the same shot small, at 4 samples, the fixed-step integrator — tested in seconds.
  let video: (VideoState & { stop: boolean; label: string; started: number }) | null = null;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  vStop.disabled = true;
  vStop.onclick = () => {
    if (video) video.stop = true;
    d.studio?.().stop();
  };
  /** the shots: their names, whether they can film now */
  const shots = () =>
    SHOT_IDS.map((id) => ({
      id,
      label:
        id === "take"
          ? d.take.ready
            ? tf("The replay's take ({0} s)", d.take.seconds.toFixed(1))
            : t("The replay's take (none: Replay › Video)")
          : id === "recording" && !recList.length
            ? t("A recording (none yet: ● on the time bar)")
            : SHOTS[id],
      available:
        id === "take" ? d.take.ready : id === "recording" ? recList.length > 0 : id === "director" ? !!d.director?.available() : true,
    }));
  const fillShots = () => {
    const keep = vSource.value as Shot;
    const list = shots();
    vSource.innerHTML = list.map((x) => `<option value="${x.id}"${x.available ? "" : " disabled"}>${esc(x.label)}</option>`).join("");
    vSource.value = list.find((x) => x.id === keep)?.available ? keep : recList.length ? "recording" : d.take.ready ? "take" : "live";
    const s = d.settings;
    const rt = realTimeSpeed(s);
    const rates = warpLadder(s).filter((w) => w !== s.timeSpeed);
    const keepRate = vRate.value;
    vRate.innerHTML = [
      `<option value="live">${tf("As live · {0}", fmtWarp(s, false))}</option>`,
      `<option value="0">${t("Frozen · bullet time")}</option>`,
      ...rates.reverse().map((w) => `<option value="${w}">${fmtFactor(w / rt)} · ${+w.toPrecision(3)} M/s</option>`),
    ].join("");
    vRate.value = [...vRate.options].some((o) => o.value === keepRate) ? keepRate : "live";
    syncShot();
  };
  const syncShot = () => {
    const rec = vSource.value === "recording";
    const take = vSource.value === "take" || rec;
    vRecBox.hidden = !rec;
    vRate.disabled = take || !!video;
    if (vSource.value === "take") vDuration.value = d.take.seconds.toFixed(1);
    if (rec) vDuration.value = Math.max(0, Number(vTo.value) - Number(vFrom.value)).toFixed(1);
    vDuration.disabled = take || !!video;
    vDraft.disabled = vStart.disabled = !!video;
    vStop.disabled = !video;
    vNote.textContent = rec
      ? vWait.value === "shaders"
        ? t(
            "The recording is filmed again as you saw it — the views, the craft, the others, the HUD — at the quality chosen, quickly: each frame with the world's data as they stand.",
          )
        : t(
            "The recording is filmed again as you saw it — the views, the craft, the others, the HUD — at the quality chosen, every frame complete.",
          )
      : take
        ? t("The take replays what you did live — camera, ship, time — at the video's frame rate.")
        : vSource.value === "live"
          ? t("The scene goes on from now as it would live: the camera's mode, the ship and its autopilot, the mission, the time.")
          : vSource.value === "director"
            ? t("The director's cameras film the ship flown: chase, orbit, pass, tracking — the cuts its own.")
            : vRate.value === "0"
              ? t("Time frozen: the camera moves through a still instant.")
              : "";
  };
  vSource.onchange = syncShot;
  vWait.onchange = syncShot;
  vRate.onchange = syncShot;
  videoBox.addEventListener("toggle", () => videoBox.open && void refreshRecordings());
  vFrom.onchange = vTo.onchange = syncShot;
  void refreshRecordings();

  /** Waits for the offline frame, then encodes it. */
  // (a draft's frame, its samples in, taken this long after even with the Earth's tiles or scenery still coming: a final frame waits
  // for them — none comes in between two frames —, a draft did as well, 25–45 s a frame in a low flight, the trailer's 240 frames
  // 2–3 hours, 14 Nov 2026)
  const DRAFT_DATA_WAIT_MS = 1500;
  const encodeFrame = async (run: { stop: boolean }, writer: VideoWriter, opts: OfflineOptions, time: number, draft = false) => {
    d.renderer.startOffline(d.settings, time, opts);
    let sampled = 0;
    while (!d.renderer.offlineState?.done && !run.stop) {
      const o = d.renderer.offlineState;
      if (o?.error) throw new Error(o.error);
      if (!d.renderer.offlineActive) throw new Error("Render cancelled");
      if (draft && o && o.progress >= 1) {
        sampled ||= performance.now();
        if (performance.now() - sampled > DRAFT_DATA_WAIT_MS) break;
      }
      await sleep(20);
    }
    if (run.stop) return;
    const px = await d.renderer.exportRGBA(d.settings);
    await writer.addFrame(px.data, px.width, px.height);
  };

  /** The dialog's fields as a video asked (the Draft button's, or the tier's: a draft). */
  const formJob = (draft: boolean): VideoJob => ({
    shot: vSource.value as Shot,
    seconds: Number(vDuration.value) || 24,
    fps: Number(vFps.value),
    rate: vRate.value === "live" ? "live" : Number(vRate.value),
    shutter: SHUTTERS[vShutter.value] ?? 0,
    draft: draft || vTier.value === "draft",
    ...(vTier.value !== "custom" ? { tier: vTier.value as StudioTier } : {}),
    integrator: vInteg.value as TracedIntegrator,
    hud: vHud.value as VideoJob["hud"],
    ...(vReach.value !== "game" ? { detailReach: vReach.value as Settings["detailReach"] } : {}),
    ...(vLook.value !== "game" ? { look: vLook.value as "camera" | "neutral" } : {}),
    ...(vDof.value !== "game" ? { dof: vDof.value === "on" } : {}),
    ...(vFlare.value !== "game" ? { lensFlare: Number(vFlare.value) } : {}),
    format: vFormat.value as VideoFormat,
    restore: vRestore.checked,
    sound: vSound.checked,
    subsampling: Number(vSub.value) as VideoJob["subsampling"],
    ratio: Math.min(2, Math.max(1, Number(vRatio.value) || 1)),
    wait: vWait.value === "shaders" ? "shaders" : "all",
    traced: vTraced.value === "live" ? "live" : Number(vTraced.value),
    bitrate: vBitrate.value as VideoJob["bitrate"],
    subframes: Number(vSubimg.value) || 1,
    fullRate: vFullRate.value === "full",
    saveTo: vSave.value === "pick" ? "pick" : "browser",
    png: vPng.checked && !vPng.disabled,
    ...(vSource.value === "recording" ? { recording: vRec.value, from: Number(vFrom.value) || 0, to: Number(vTo.value) || undefined } : {}),
  });
  vStart.onclick = () => {
    const why = startVideo(formJob(false));
    if (why) status.textContent = `⚠ ${why}`;
  };
  vDraft.onclick = () => {
    const why = startVideo(formJob(true));
    if (why) status.textContent = `⚠ ${why}`;
  };

  /** A video started (the dialog's, the photo bar's, TARS's): why not, or null — it renders on, its end told by
   *  onVideo (else downloaded). */
  function startVideo(asked: VideoJob): string | null {
    if (video) return t("A video is rendering: stop it first");
    const job = withTier(asked);
    const busy = d.busy?.();
    if (busy) return busy;
    if (job.shot === "take" && !d.take.ready) return t("No take: Replay › Video makes one");
    if (job.shot === "recording" && (!job.recording || !d.recordings)) return t("No recording yet: ● on the time bar");
    if (job.shot === "director" && !d.director?.available()) return t("The director's cameras film a ship flown: fly one first (F1)");
    // (a picture rendered or rendering: given way — the video takes the renderer)
    const before = still?.ended;
    if (active) {
      autoSave = null;
      if (still) btnStop.click();
      else d.renderer.cancelOffline();
    }
    // (RV4: the file and the folder asked now, in the click that started the render — a picker needs it; a draft goes to the browser)
    const w = window as {
      showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle>;
      showDirectoryPicker?: (o: unknown) => Promise<FileSystemDirectoryHandle>;
    };
    const fmt = job.format ?? "mp4";
    const file =
      job.saveTo === "pick" && !job.draft && w.showSaveFilePicker
        ? w.showSaveFilePicker({
            suggestedName: `${d.fileStem()}.${VIDEO_EXT[fmt]}`,
            types: [{ description: fmt === "mp4" ? "MP4" : "WebM", accept: { [`video/${fmt}`]: [`.${VIDEO_EXT[fmt]}`] } }],
          })
        : null;
    const folder = job.png && !job.draft && w.showDirectoryPicker ? w.showDirectoryPicker({ mode: "readwrite" }) : null;
    void runVideo(job, { file, folder }, before);
    return null;
  }

  async function runVideo(
    job: VideoJob,
    picked: { file: Promise<FileSystemFileHandle> | null; folder: Promise<FileSystemDirectoryHandle> | null } = {
      file: null,
      folder: null,
    },
    /** the Studio's image given way, ended first: one at a time in the Studio */
    imageEnded?: Promise<void>,
  ) {
    // (RV4: the pickers answered first — one closed without a choice: no render)
    let pickedFile: FileSystemFileHandle | null = null;
    let pngDir: FileSystemDirectoryHandle | null = null;
    try {
      pickedFile = picked.file ? await picked.file : null;
      pngDir = picked.folder ? await picked.folder : null;
    } catch {
      status.textContent = `⚠ ${t("No file chosen: the video was not started")}`;
      return;
    }
    await imageEnded;
    syncSize();
    const shot = job.shot;
    const draft = !!job.draft;
    const fw = size[0] & ~1;
    const fh = size[1] & ~1;
    const [w, h] = draft ? draftSize(fw, fh) : [fw, fh];
    const fps = job.fps ?? 24;
    // (a recording — RV7 —: its state at each frame, from `from` to `to`)
    const recSrc = shot === "recording" && job.recording ? await d.recordings?.source(job.recording, job.from ?? 0, job.to) : null;
    if (typeof recSrc === "string" || (shot === "recording" && !recSrc)) {
      status.textContent = `⚠ ${typeof recSrc === "string" ? recSrc : t("No recording yet: ● on the time bar")}`;
      return;
    }
    const seconds = shot === "take" ? d.take.seconds : recSrc ? recSrc.seconds : Math.min(600, Math.max(1, job.seconds ?? 24));
    let n = shot === "take" ? 0 : videoFrames(seconds, fps);
    const run: NonNullable<typeof video> = {
      shot,
      draft,
      format: null,
      width: w,
      height: h,
      frame: 0,
      frames: n,
      etaS: Number.NaN,
      stop: false,
      label: "",
      started: performance.now(),
    };
    video = run;
    setActive(true);
    syncShot();
    const bits = VIDEO_RATES[job.bitrate ?? (draft ? "standard" : "high")] ?? VIDEO_RATES.high!;
    const cfg = await VideoWriter.supported(w, h, fps, job.format ?? "mp4", bits);
    if (!cfg) {
      video = null;
      setActive(false);
      syncShot();
      status.textContent = `⚠ ${tf("this browser cannot encode a video at {0}", `${w}×${h}`)}`;
      return;
    }
    // (RV4: the paths of the dialog's own writer — a take, a traced shot — spool on disk too; the Studio's films make their own)
    const ownWriter = !recSrc && !(shot !== "take" && d.studio?.());
    if (ownWriter && opfsWritable()) await sweepSpools();
    const writer = new VideoWriter(cfg, fps, ownWriter && opfsWritable() ? await opfsSpool(`spool-${Date.now()}.bin`) : undefined);
    run.format = writer.format;
    /** where the film's file goes: the file picked, else (a final) the browser's own file system, else the memory */
    let sinkKind: FilmSink["kind"] = "memory";
    const sinkFor = async (): Promise<FilmSink> => {
      const s = pickedFile
        ? await fileSink(pickedFile, "picked")
        : !draft && opfsWritable()
          ? await fileSink(await browserFilm(`${Date.now()}.${VIDEO_EXT[writer.format]}`), "browser")
          : memorySink();
      sinkKind = s.kind;
      return s;
    };
    let studioBlob: Blob | null = null;
    let studioSound: { sound: StudioSound | null; soundError: string | null } | null = null;
    const s = d.settings;
    const cam = d.camera;
    const sim = d.sim;
    const before = job.restore !== false ? d.snapshot() : null;
    const undoDirector = shot === "director" ? d.director?.set() : undefined;
    const shutter = job.shutter ?? 0.5;
    // (RV3: the Studio's traced frames converged at the samples asked — live unless asked; a draft's always live; RV5: by the
    // integrator asked)
    const converge =
      !draft && typeof job.traced === "number" && job.traced > 0 ? convergeOptions(job.traced, job.integrator ?? "high") : null;
    // (RV5: the film's view, held by the Studio while it renders — the keys not asked, the game's)
    const view: Partial<Settings> = {
      ...(job.detailReach ? { detailReach: job.detailReach } : {}),
      ...(job.dof !== undefined ? { dof: job.dof } : {}),
      ...(job.lensFlare !== undefined ? { lensFlare: job.lensFlare } : {}),
      ...(job.look ? { lookProfile: job.look } : {}),
    };
    const base: OfflineOptions = draft
      ? {
          width: w,
          height: h,
          spp: DRAFT_SPP,
          tolerance: 0,
          eps: 0.02,
          maxSteps: 6000,
          noiseThreshold: 0,
          minSpp: DRAFT_SPP,
          shutter: 0,
          budgetMs: BUDGETS["Turbo (250 ms/frame)"]!,
        }
      : { ...options(), width: w, height: h };
    let error = "";
    const label = (i: number) => {
      const per = i > 0 ? (performance.now() - run.started) / 1000 / i : Number.NaN;
      run.frame = i;
      run.frames = n;
      run.etaS = per * (n - i);
      run.label = `🎞 ${draft ? `${t("draft")} · ` : ""}${tf("frame {0} / {1} · ETA {2}", i + 1, n, fmtDuration(run.etaS))} · `;
    };
    try {
      if (recSrc) {
        // (a recording: the Studio films it — its craft flown, its state set at each frame, each frame complete)
        const studio = d.studio?.();
        if (!studio) throw new Error("the Studio is not there");
        const why = await recSrc.begin();
        if (why) throw new Error(why);
        cam.enabled = true;
        try {
          const res = await studio.render({
            width: w,
            height: h,
            fps,
            frames: n,
            shutter: draft ? 0 : shutter,
            waitCapS: draft ? 3 : 30,
            // (D6: the film's quality, the render's — not the game's as it was flown)
            subsampling: job.subsampling,
            ratio: draft ? 1 : job.ratio,
            wait: job.wait,
            converge,
            subframes: draft ? 1 : job.subframes,
            fullRate: !draft && !!job.fullRate,
            view,
            hud: job.hud,
            format: job.format,
            source: recSrc,
            // (RV8: its route's cells made before the first frame)
            prepare: recSrc.track?.length ? (tell, signal, near) => prepareRoute(recSrc.track!, tell, signal, near) : undefined,
            sound: job.sound !== false,
            // (RV4: its rate, its file where chosen, its frames as PNGs)
            rate: bits,
            sink: sinkFor,
            pngDir,
            onFrame: (i, total, f) => {
              label(i + 1 < total ? i + 1 : i);
              bar.style.width = `${(((i + 1) / total) * 100).toFixed(2)}%`;
              status.textContent = `${run.label}${f.waits.length ? `${t("waited for")} ${f.waits.slice(0, 2).join(", ")}` : ""}`;
              if (run.stop) studio.stop();
            },
          });
          if (res.error) throw new Error(res.error);
          if (res.stopped) run.stop = true;
          if (!run.stop && res.blob) studioBlob = res.blob;
          studioSound = { sound: res.sound, soundError: res.soundError };
          run.format = res.format;
        } finally {
          recSrc.end();
        }
      } else if (shot === "take") {
        // the take: each video frame, the recorded frame nearest its time
        let prevTime = Number.NaN;
        for (const f of d.take.play(fps)) {
          if (run.stop) break;
          n = f.n;
          label(f.i);
          Object.assign(s, f.settings);
          d.applyState(f.state);
          const dtM = Number.isFinite(prevTime) ? Math.abs(f.state.time - prevTime) : 0;
          prevTime = f.state.time;
          await encodeFrame(run, writer, { ...base, shutter: draft ? 0 : shutter * dtM }, f.state.time, draft);
        }
      } else {
        // the scene goes on: the simulation's step (1/60 s at most), the user's inputs left out
        const rate = job.rate === undefined || job.rate === "live" ? s.timeSpeed : job.rate;
        const frozen = rate === 0;
        s.animate = !frozen;
        if (!frozen) s.timeSpeed = rate;
        cam.bulletTime = frozen;
        cam.scripted = true;
        if (shot === "orbit" || shot === "dive" || shot === "journey") {
          if (shot === "journey") s.journeyDuration = seconds; // (the journey fills the video)
          cam.enabled = true;
          cam.setCinematic(shot);
          cam.enabled = false;
        }
        const studio = d.studio?.();
        if (studio) {
          // (the Studio: each frame the live image of one step of 1/fps s, waited for until its data and compiles are in — a draft's
          // waits short —, the HUD of the cockpit kept, the interface left out; its file made by it)
          cam.enabled = true;
          const res = await studio.render({
            width: w,
            height: h,
            fps,
            frames: n,
            shutter: draft ? 0 : shutter,
            waitCapS: draft ? 3 : 30,
            // (D6: the film's quality, the render's — not the game's as it was flown)
            subsampling: job.subsampling,
            ratio: draft ? 1 : job.ratio,
            wait: job.wait,
            converge,
            subframes: draft ? 1 : job.subframes,
            fullRate: !draft && !!job.fullRate,
            view,
            hud: job.hud,
            format: job.format,
            sound: job.sound !== false,
            rate: bits,
            sink: sinkFor,
            pngDir,
            onFrame: (i, total, f) => {
              label(i + 1 < total ? i + 1 : i);
              bar.style.width = `${(((i + 1) / total) * 100).toFixed(2)}%`;
              status.textContent = `${run.label}${f.waits.length ? `${t("waited for")} ${f.waits.slice(0, 2).join(", ")}` : ""}`;
              if (run.stop) studio.stop();
            },
          });
          if (res.error) throw new Error(res.error);
          if (res.stopped) run.stop = true;
          if (!run.stop && res.blob) studioBlob = res.blob;
          studioSound = { sound: res.sound, soundError: res.soundError };
          run.format = res.format;
        }
        let clock = 0;
        for (let i = 0; i < (studio ? 0 : n) && !run.stop; i++) {
          label(i);
          const frameT = i / fps;
          cam.enabled = true;
          while (clock < frameT - 1e-9) {
            const dt = Math.min(1 / 60, frameT - clock);
            sim.step(dt);
            clock += dt;
          }
          sim.applyRender(cam.piloting && !cam.cinematic ? cam.flightInfo() : null);
          cam.enabled = false;
          await encodeFrame(run, writer, { ...base, shutter: draft ? 0 : shutter * (frozen ? 0 : rate / fps) }, sim.time, draft);
        }
      }
      if (!run.stop) {
        const blob = studioBlob ?? (await writer.finish(await sinkFor()));
        const done: VideoDone = {
          job: { ...job, seconds, fps },
          blob,
          name: pickedFile?.name ?? videoName(d.fileStem([w, h]), shot, seconds, fps, draft, VIDEO_EXT[writer.format]),
          saved: sinkKind,
          shot,
          draft,
          format: writer.format,
          width: w,
          height: h,
          fps,
          frames: n,
          seconds,
          ...(studioSound ?? {}),
        };
        if (d.onVideo) d.onVideo(done);
        else d.download(blob, done.name);
      }
    } catch (e) {
      error = (e as Error).message;
    } finally {
      writer.close();
    }
    cam.scripted = false;
    cam.bulletTime = false;
    video = null;
    d.renderer.cancelOffline();
    btnStart.textContent = t("Start render");
    bar.style.width = "0%";
    if (shot === "orbit" || shot === "dive" || shot === "journey") {
      cam.enabled = true;
      cam.setCinematic(null);
    }
    undoDirector?.();
    if (before) d.restore(before);
    setActive(false);
    syncShot();
    status.textContent = error
      ? `⚠ ${tf("video failed: {0}", error)}`
      : run.stop
        ? t("video stopped")
        : `✔ ${tf("video saved · {0} frames in {1}", n, fmtDuration((performance.now() - run.started) / 1000))}`;
  }

  const stem = () => `${d.fileStem()}-${sppSel.value}spp`;
  const save = async (encode: () => Promise<Blob>, name: string) => {
    try {
      d.download(await encode(), name);
    } catch (error) {
      status.textContent = `⚠ ${error instanceof Error ? error.message : String(error)}`;
    }
  };
  const saveAs = (kind: "png" | "png16" | "exr") => {
    // (the Studio's image, its mean's 16 bits; the linear one, the last of its images as drawn — the mean is of what is shown)
    const img = still?.img;
    return kind === "png"
      ? save(() => (img ? img.convertToBlob({ type: "image/png" }) : d.renderer.exportPNG(d.settings)), `${stem()}.png`)
      : kind === "png16"
        ? save(() => (img ? d.renderer.studioAccumulatedPNG16() : d.renderer.exportPNG16(d.settings)), `${stem()}-16bit.png`)
        : save(() => d.renderer.exportEXR(d.settings), `${stem()}-linear.exr`);
  };
  exports[0]!.onclick = () => saveAs("png");
  exports[1]!.onclick = () => saveAs("png16");
  exports[2]!.onclick = () => saveAs("exr");

  /**
   * A capture (the pause menu's, the top bar's, TARS's): the view now, rendered offline at once with the dialog's
   * settings — or a preset, a size, the samples given —, saved by itself once converged. Why not, or null.
   */
  function capture(o: { preset?: string; width?: number; height?: number; spp?: number; save?: "png" | "png16" | "exr" | null } = {}) {
    if (video) return t("A video is rendering: stop it first");
    const busy = d.busy?.();
    if (busy) return busy;
    toggle(true);
    if (o.preset && o.preset in PRESETS) {
      presetSel.value = o.preset;
      presetSel.onchange?.(new Event("change"));
    }
    if (o.width && o.height) {
      resSel.value = "Custom";
      wIn.value = String(Math.round(o.width));
      hIn.value = String(Math.round(o.height));
    }
    if (o.spp) {
      // (the nearest offered at or above it)
      const offered = [...sppSel.options].map((x) => Number(x.value));
      sppSel.value = String(offered.find((v) => v >= o.spp!) ?? offered[offered.length - 1]);
    }
    syncSize();
    if (btnStart.disabled) return status.textContent;
    captureSave = o.save === undefined ? "png" : o.save;
    btnStart.click();
    return null;
  }
  $<HTMLButtonElement>("render-close").onclick = () => toggle(false);

  let unEscape: (() => void) | undefined;
  function toggle(show?: boolean) {
    const visible = show ?? panel.hidden;
    panel.hidden = !visible;
    unEscape?.();
    unEscape = visible ? onEscape(() => toggle(false), panel) : undefined;
    document.getElementById("btn-render")?.classList.toggle("active", visible || active);
    if (visible) {
      syncSize();
      if (!video) fillShots();
    }
    // (the box closed — Escape, ✕ —: the render goes on, its chip in the bar; a capture already saved ends now)
    if (!visible) finishCapture();
    report();
  }

  function update(st: OfflineStatus) {
    // (the Studio's image: nothing to save before it is made)
    for (const b of exports) b.disabled = !!st.error || (!!still && !st.done);
    // (a capture converged: saved once)
    if (st.done && autoSave && !autoSaved && !video) {
      autoSaved = true;
      saving = saveAs(autoSave);
      finishCapture();
    }
    const was = `${lastDone} ${Math.floor(lastProgress * 100)}`;
    lastDone = st.done;
    lastProgress = st.progress;
    if (was !== `${lastDone} ${Math.floor(lastProgress * 100)}`) report();
    btnPause.disabled = !!st.error;
    if (st.error) {
      status.textContent = `⚠ ${st.error}`;
      return;
    }
    bar.style.width = `${(st.progress * 100).toFixed(2)}%`;
    bar.classList.toggle("done", st.done);
    const state = st.done ? `✔ ${t("done")}` : st.paused ? t("paused") : t("rendering");
    status.textContent =
      (video?.label ?? "") +
      `${state} · ${st.width}×${st.height} · ` +
      (still ? `${tf("{0} / {1} images", st.spp, st.targetSpp)} · ` : `${st.spp.toFixed(1)} / ${st.targetSpp} spp · `) +
      `${(st.progress * 100).toFixed(1)} % · ${tf("elapsed {0}", fmtDuration(st.elapsed))}` +
      (st.done ? "" : ` · ${tf("ETA {0}", fmtDuration(st.eta))}`) +
      (still?.waiting && !st.done ? ` · ${t("waited for")} ${still.waiting}` : "") +
      (still?.note ? ` · ${still.note}` : "");
  }

  setActive(false);
  syncSize();
  fillShots();

  return {
    toggle,
    capture,
    /** a kind of picture saved now; the render stopped */
    save: (kind: "png" | "png16" | "exr") => void saveAs(kind),
    stop: () => btnStop.click(),
    /** the render running, its size, whether it saves itself */
    state: () => ({ active, video: !!video, autoSave, width: size[0], height: size[1], spp: Number(sppSel.value) }),
    /** a video: started (why not, or null), its state, stopped; the shots and whether they can film now */
    startVideo,
    videoState: (): VideoState | null =>
      video
        ? {
            shot: video.shot,
            draft: video.draft,
            format: video.format,
            width: video.width,
            height: video.height,
            frame: video.frame,
            frames: video.frames,
            etaS: video.etaS,
          }
        : null,
    stopVideo: () => {
      if (video) video.stop = true;
    },
    shots,
    /** a take was recorded: offered as the video's shot */
    /** a take (the replay's) or a recording (●) just made: the list refreshed, the new one chosen */
    takeChanged: (what: "take" | "recording" = "take") => {
      if (video) return;
      if (what === "recording") return void refreshRecordings(true);
      fillShots();
      if (d.take.ready) {
        vSource.value = "take";
        syncShot();
      }
    },
    size: () => ({ width: size[0], height: size[1] }),
    update,
  };
}
