// The intro's pictures (PLAN-TITRE-AAA E1; docs/PLAN-AVANT-JEU-AAA.md): the black hole behind the sequence and the title
// (src/intro/hole.ts, WebGL2, its camera src/intro/path.ts) and the loading orb. Drawn in the intro's Worker (src/intro/worker.ts, on
// OffscreenCanvas: never held up by the main thread compiling), or in the page where there is no OffscreenCanvas. A still sky in 2D
// where there is no WebGL2 — the page then shows its emblem's picture. It keeps to its place: the screen's rate only while the
// camera travels, 30 images a second after, none while a page hides it; its size lowered where the GPU cannot follow.

import { HoleRenderer } from "./hole";
import { drawOrb, type OrbState } from "./orb";
import { holePose, type IntroVersion, lean, pace, travelling } from "./path";

type Canvas2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;

/** the picture's longest side [pixels]: the film's grain and the edges; the hole itself, at most SCENE_MAX (soft by nature) */
const CANVAS_MAX = 2560;
const SCENE_MAX = 1440;
const SCENE_MIN = 0.35;
/** the rate once the camera has settled [images/s] */
const REST_FPS = 30;
/** the GPU time a picture may take [ms]: past it, a smaller one (EXT_disjoint_timer_query_webgl2) */
const BUDGET_MS = 5;

/** Where there is no WebGL2: a still sky in 2D — the haze and the stars, drawn once per size. */
function drawFlatSky(ctx: Canvas2D, w: number, h: number) {
  const g = ctx.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.4, Math.max(w, h) * 0.8);
  g.addColorStop(0, "#1a1008");
  g.addColorStop(0.3, "#070a14");
  g.addColorStop(1, "#010205");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < (w * h) / 900; i++) {
    const a = rnd() ** 4;
    ctx.fillStyle = `rgba(255,${230 + 25 * rnd()},${200 + 55 * rnd()},${0.2 + 0.8 * a})`;
    ctx.fillRect(rnd() * w, rnd() * h, 1 + a, 1 + a);
  }
}

export interface PainterInit {
  bg: AnyCanvas;
  orb: AnyCanvas;
  /** the page's size in CSS pixels, its device pixel ratio, the orb's size in CSS pixels */
  w: number;
  h: number;
  dpr: number;
  orbPx: number;
  /** which sequence plays, and since when [ms since the epoch — the page's clock and the Worker's have their own origins] */
  version: IntroVersion;
  since: number;
}

const epoch = () => performance.timeOrigin + performance.now();

/** The sequence's own clock: the time since the page began, hurried to its end when the player passes it. */
export class SequenceClock {
  private passedAt: number | null = null;
  constructor(
    private since: number,
    private version: IntroVersion,
  ) {}
  /** the time where the sequence's camera has settled [s] */
  private get end() {
    return this.version === "full" ? 6 : 1.8;
  }
  pass(now: number) {
    this.passedAt ??= now;
  }
  /** seconds into the sequence at `now` [ms, epoch] */
  at(now: number): number {
    const t = Math.max(0, (now - this.since) / 1000);
    if (this.passedAt === null) return t;
    const p = Math.max(0, (this.passedAt - this.since) / 1000);
    if (p >= this.end) return t;
    // (passed: what is left of it in 0.8 s)
    const d = Math.max(0, (now - this.passedAt) / 1000);
    const k = (this.end - p) / 0.8;
    return d < 0.8 ? p + d * Math.max(k, 1) : Math.max(this.end + (d - 0.8), p + d);
  }
}

/** The intro's two pictures and their loop. */
export class IntroPainter {
  private hole: HoleRenderer | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private flat: Canvas2D | null = null;
  private flatDrawn = "";
  private orbCtx: Canvas2D;
  private state: OrbState | null = null;
  private orbFade = 0;
  private t0 = performance.now();
  private clock: SequenceClock;
  private dockAt: number | null = null;
  private resting = false;
  private lastBg = -1e9;
  private lastFrame = 0;
  private raf = 0;
  private stopped = false;
  private o: PainterInit;
  /** the GPU's time for the hole [ms], smoothed (0: not measured) */
  gpuMs = 0;
  private timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null;
  private query: WebGLQuery | null = null;
  private late = 0;
  private share = 1;
  /** what drew the background: "webgl2", "2d", or "none" */
  readonly mode: "webgl2" | "2d" | "none";

  constructor(o: PainterInit) {
    this.o = o;
    this.clock = new SequenceClock(o.since, o.version);
    const gl = o.bg.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    }) as WebGL2RenderingContext | null;
    let mode: "webgl2" | "2d" | "none" = "none";
    if (gl) {
      try {
        this.hole = new HoleRenderer(gl);
        this.gl = gl;
        this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
        mode = "webgl2";
      } catch (e) {
        console.warn("The intro's black hole could not be drawn:", e);
        this.hole = null;
      }
    } else {
      this.flat = o.bg.getContext("2d") as Canvas2D | null;
      if (this.flat) mode = "2d";
    }
    this.mode = mode;
    this.orbCtx = o.orb.getContext("2d") as Canvas2D;
    this.size(o.w, o.h, o.dpr);
  }

  size(w: number, h: number, dpr: number) {
    Object.assign(this.o, { w, h, dpr });
    const k = Math.min(dpr, 2);
    const f = Math.min(1, CANVAS_MAX / Math.max(w * k, h * k, 1));
    this.o.bg.width = Math.max(2, Math.round(w * k * f));
    this.o.bg.height = Math.max(2, Math.round(h * k * f));
    this.o.orb.width = this.o.orb.height = Math.round(this.o.orbPx * k);
    this.rescale();
    this.lastBg = -1e9;
  }

  private rescale() {
    if (!this.hole) return;
    const most = Math.max(this.o.bg.width, this.o.bg.height);
    this.hole.scale = Math.min(1, SCENE_MAX / most) * this.share;
  }

  /** The Milky Way's picture has come. */
  milkyWay(image: ImageBitmap) {
    this.hole?.milkyWay(image, this.clock.at(epoch()));
  }

  /** The sequence passed: its end soon. */
  skip() {
    this.clock.pass(epoch());
  }

  /** The name handed over to the title: the camera glides to its place there. */
  dock() {
    this.dockAt ??= epoch();
  }

  /** The pointer over the title (none with reduced motion). */
  look(x: number, y: number) {
    if (this.o.version !== "still") this.lookTo = { x, y };
  }
  private lookTo = { x: 0, y: 0 };
  private looked = { x: 0, y: 0 };

  /** Someone is there (a move, a key): its time runs again. */
  wake() {
    this.wokenAt = performance.now();
  }
  private wokenAt = performance.now();
  /** the time it stood still [s]: taken off its clock, so it goes on from where it stopped */
  private stood = 0;

  /** Hidden by a page over it (nothing drawn), or seen again. */
  rest(on: boolean) {
    this.resting = on;
    if (on) this.hole?.rest();
    this.lastBg = -1e9;
  }

  /** The orb's state (null: none — it fades out). */
  setOrb(state: OrbState | null) {
    if (state) this.state = state;
    this.orbTarget = state ? 1 : 0;
  }
  private orbTarget = 1;

  /** The last picture's GPU time, when it is known: the next one smaller past the budget (never larger again: no pumping). */
  private judge() {
    const gl = this.gl!;
    if (!this.query || !this.timer) return;
    if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return;
    const ms = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6;
    const bad = gl.getParameter(this.timer.GPU_DISJOINT_EXT);
    gl.deleteQuery(this.query);
    this.query = null;
    if (bad || !(ms > 0)) return;
    this.gpuMs = this.gpuMs ? this.gpuMs + (ms - this.gpuMs) * 0.15 : ms;
    if (ms > BUDGET_MS) this.late++;
    else this.late = Math.max(0, this.late - 1);
    if (this.late >= 6 && this.share > SCENE_MIN) {
      this.late = 0;
      this.share = Math.max(SCENE_MIN, this.share * Math.max(0.6, Math.sqrt((BUDGET_MS * 0.8) / this.gpuMs)));
      this.rescale();
    }
  }

  /** One frame at `now` [ms, this scope's performance clock]. */
  frame(now: number) {
    const at = performance.timeOrigin + now;
    // (nobody there: its time slows to a stop, and the GPU rests — never while the sequence plays or the title takes it over)
    const run = pace((now - Math.max(this.wokenAt, (this.dockAt ?? at) - performance.timeOrigin)) / 1000);
    this.stood += (1 - run) * Math.min(Math.max(now - this.lastFrame, 0) / 1000, 0.1);
    const t = this.clock.at(at) - this.stood;
    const dock = this.dockAt === null ? null : Math.max(0, (at - this.dockAt) / 1000);
    const { width: w, height: h } = this.o.bg;
    // (the lean: towards the pointer, softly — at the screen's rate while it moves)
    const dt = Math.min((now - this.lastFrame) / 1000, 0.1);
    this.lastFrame = now;
    const k = 1 - Math.exp(-dt * 2.6);
    this.looked.x += (this.lookTo.x - this.looked.x) * k;
    this.looked.y += (this.lookTo.y - this.looked.y) * k;
    const leaning = Math.abs(this.lookTo.x - this.looked.x) + Math.abs(this.lookTo.y - this.looked.y) > 0.02;
    const every = leaning || travelling(t, this.o.version, dock) ? 0 : 1000 / REST_FPS - 2;
    if (!this.resting && (run > 0 || this.lastBg < 0) && now - this.lastBg >= every) {
      this.lastBg = now;
      if (this.hole && this.gl) {
        const gl = this.gl;
        this.judge();
        const q = this.timer && !this.query ? gl.createQuery() : null;
        if (q) gl.beginQuery(this.timer!.TIME_ELAPSED_EXT, q);
        this.hole.draw(w, h, t, lean(holePose(t, this.o.version, dock, w / h), this.looked.x, this.looked.y));
        if (q) {
          gl.endQuery(this.timer!.TIME_ELAPSED_EXT);
          this.query = q;
        }
      } else if (this.flat && this.flatDrawn !== `${w}×${h}`) {
        drawFlatSky(this.flat, w, h);
        this.flatDrawn = `${w}×${h}`;
      }
    }
    if (this.orbTarget === 0 && this.orbFade === 0) return;
    this.orbFade += (this.orbTarget - this.orbFade) * 0.08;
    // (gone: cleared once, then nothing more to draw)
    if (this.orbTarget === 0 && this.orbFade < 0.01) this.orbFade = 0;
    const ctx = this.orbCtx;
    const s = this.o.orb.width;
    ctx.clearRect(0, 0, s, s);
    if (this.state && this.orbFade > 0.01) drawOrb(ctx, this.state, 0, 0, s, (now - this.t0) / 1000, this.orbFade);
  }

  /** Runs the loop (requestAnimationFrame where the scope has it — a Worker in Chrome does —, else a timer). */
  run() {
    const raf: (f: (t: number) => void) => number =
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame
        : (f) => setTimeout(() => f(performance.now()), 16) as unknown as number;
    const loop = (now: number) => {
      if (this.stopped) return;
      this.frame(now);
      this.raf = raf(loop);
    };
    this.raf = raf(loop);
  }

  stop() {
    this.stopped = true;
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(this.raf);
    // (its GPU memory given back at once, not at the next collection)
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
