import { visibleTimeout } from "./visible-timeout";

/** An optional resource: explicit terminal failure, bounded waiting (in visible time), no unhandled
 * rejection. A timed-out WebGPU compilation cannot be cancelled: its late result is ignored — unless
 * `lateIsCurrent` says it is still wanted, then a late success makes the resource ready after all. */
export class AsyncResource<T> {
  state: "idle" | "pending" | "ready" | "failed" = "idle";
  value: T | null = null;
  error: string | null = null;
  private task: Promise<void> | null = null;

  constructor(
    private readonly compile: () => Promise<T>,
    private readonly changed: () => void = () => {},
    private readonly timeoutMs = 180_000,
    private readonly lateIsCurrent: () => boolean = () => false,
  ) {}

  start(): Promise<void> {
    if (this.task) return this.task;
    this.state = "pending";
    let timedOut = false;
    this.task = new Promise<void>((resolve) => {
      const finish = (value: T | null, error: string | null) => {
        const late = timedOut && this.state === "failed" && error === null && this.lateIsCurrent();
        if (this.state !== "pending" && !late) return;
        cancel();
        this.value = value;
        this.error = error;
        this.state = error === null ? "ready" : "failed";
        resolve();
        this.changed();
      };
      const cancel = visibleTimeout(this.timeoutMs, () => {
        timedOut = true;
        finish(null, `Compilation timed out after ${this.timeoutMs / 1000} s`);
      });
      void Promise.resolve()
        .then(this.compile)
        .then(
          (value) => finish(value, null),
          (error: unknown) => finish(null, (error instanceof Error ? error.message : String(error)) || "Compilation failed"),
        );
    });
    return this.task;
  }
}

/** Serialises costly specialised compiles. Obsolete queued work is skipped before it starts.
 * A running WebGPU compile cannot be cancelled: it keeps its slot until it settles — or, hung past
 * the stall limit of visible time, the queue moves on without it (onStall told; its result still delivered
 * if it ever lands), so one hung driver compile does not hold every later scene's (audit M7).
 * `learn`: the limit follows the driver — none before a first compile has completed (the 15-min start
 * watchdog covers a hung one), then `stallMs` or 3× the longest compile seen, whichever is longer: a
 * slow D3D12 driver's 3-minute compile (RX 5700 XT) is not taken for a hung one, and a second kernel
 * compiled beside it. */
export class CompileQueue {
  /** compiles queued or running, a stalled one no longer counted */
  pending = 0;
  /** the longest compile completed so far [ms] */
  private longest = 0;
  /** the compiles not started yet, in order; `urgent` ones start first (a frame's own kernels before a still view's) */
  private waiting: Job[] = [];
  /** the compiles holding a slot (one; two when a `preempt` job passes a running one that is not urgent) */
  private running: Job[] = [];
  /** told when no urgent compile is waiting or running any more (renderer: the general kernel's start, held till then) */
  onIdle: () => void = () => {};
  /**
   * Whether a compile that is not urgent may start now (Sam's D38, 16 Dec 2026 — PLAN-REGLAGES-MACHINES B3/J7-7): a pipeline's start
   * freezes the image 58–91 ms on an M1 Max even out of the browser's cache (tests/e2e/probes/anticipation-hitch) — the compiles
   * ahead (calibration, a key ahead, a voyage's, the general kernel) start only at a quiet moment: the game held (a menu, the title,
   * the veil) or the player's hands off for a while (main.ts). An urgent one — the frame's own — never waits for it.
   */
  quiet: () => boolean = () => true;
  /**
   * How many urgent compiles may run side by side (1: one at a time, as always before). 22 Dec 2026 — on a Windows PC, where the
   * browser keeps no large pipeline from one launch to the next, the Earth's kernels came one after another for 330 s, while two
   * compiles side by side did not slow each other (louis-pc, 12 threads): the renderer gives more there (Renderer.compileParallel).
   */
  parallel: () => number = () => 1;
  /** the compiles not urgent held for a quiet moment since the start, each counted once (the gate's count) */
  heldForQuiet = 0;
  private quietRetry: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly stallMs = 60_000,
    private readonly learn = false,
    /** a compile shorter than this came out of the browser's pipeline cache: it says nothing of the driver's pace [ms] */
    private readonly cacheHitMs = 5_000,
  ) {}

  /** the stall limit now [ms] (Infinity: none yet) */
  get stallLimit() {
    if (!this.learn) return this.stallMs;
    return this.longest > 0 ? Math.max(this.stallMs, 3 * this.longest) : Number.POSITIVE_INFINITY;
  }

  /** the longest real compile completed so far (out of the browser's cache ones left out) [ms; 0: none yet] */
  get longestMs() {
    return this.longest;
  }

  /** an urgent compile waits or runs (the frame's own) */
  get urgentPending() {
    return this.waiting.some(isUrgent) || this.running.some(isUrgent);
  }

  /**
   * The next compile into a free slot: the first urgent one waiting, else the first. A second slot only for an urgent
   * `preempt` job (the camera's own tracer) while the running one is not urgent — another key's probe or LUT, the title's —:
   * a WebGPU compile cannot be cancelled, and the scene's image waited minutes behind one no longer wanted
   * (docs/PLAN-LEAN-TRACER-KERNELS.md P1).
   */
  private pump() {
    for (;;) {
      let i: number;
      if (this.running.length === 0) {
        const u = this.waiting.findIndex(isUrgent);
        i = u >= 0 ? u : 0;
      } else if (this.running.length === 1 && !this.running.some(isUrgent)) {
        i = this.waiting.findIndex((j) => j.preempt && isUrgent(j));
        if (i < 0) break;
      } else if (this.running.filter(isUrgent).length < this.parallel() && this.running.length <= this.parallel()) {
        // (a machine that compiles slowly — `parallel` over 1 —: the frame's own kernels side by side, a running one not urgent
        // beside them at most)
        i = this.waiting.findIndex(isUrgent);
        if (i < 0) break;
      } else break;
      // (D38: a compile ahead waits for a quiet moment — checked again in a quarter of a second)
      const next = this.waiting[i];
      if (next && !isUrgent(next) && !this.quiet()) {
        if (!next.heldQuiet) (next.heldQuiet = true), this.heldForQuiet++;
        if (!this.quietRetry) {
          this.quietRetry = setTimeout(() => {
            this.quietRetry = null;
            this.pump();
          }, 250);
        }
        break;
      }
      const job = this.waiting.splice(i, 1)[0];
      if (!job) break;
      this.running.push(job);
      job.start();
    }
    if (!this.urgentPending) this.onIdle();
  }

  /**
   * `urgent`: ahead of every compile not started yet — the realtime image's kernels (the raster's shading among them) past a
   * still view's quality kernel queued during a pause: queued behind it, the flight after the pause drew the near Earth with
   * the traced blocks for the minute it took on an M1. A function: asked when the slot frees (a key compiled ahead urgent
   * once it is the frame's own). `preempt`: may take a second slot beside a running compile that is not urgent.
   */
  run<T>(
    current: () => boolean,
    compile: () => Promise<T>,
    onStall: () => void = () => {},
    urgent: boolean | (() => boolean) = false,
    preempt = false,
  ): Promise<T | null> {
    this.pending++;
    return new Promise<T | null>((resolve, reject) => {
      const job: Job = {
        urgent,
        preempt,
        start: () => {
          let held = true;
          const release = () => {
            if (!held) return;
            held = false;
            this.pending--;
            const k = this.running.indexOf(job);
            if (k >= 0) this.running.splice(k, 1);
            // (after a task, not a microtask: the compile's result reaches its cascade first, whose next compile — the
            // frame's own, urgent — is then queued before the slot is given; a microtask gave it to whatever waited, a key
            // compiled ahead whose tracer ran 91 s before the frame's raster kernels of a second each — kerr-mini)
            setTimeout(() => this.pump(), 0);
          };
          if (!current()) {
            release();
            resolve(null);
            return;
          }
          // (checked every stallMs of visible time against the limit, which may have grown meanwhile)
          let cancel = () => {};
          const arm = (waited: number) => {
            cancel = visibleTimeout(this.stallMs, () => {
              const total = waited + this.stallMs;
              if (total < this.stallLimit) return arm(total);
              release();
              onStall();
            });
          };
          arm(0);
          const t0 = performance.now();
          Promise.resolve()
            .then(compile)
            .then((value) => {
              // (a real compile only: one out of the browser's pipeline cache — 0.2 s — set the limit at its floor, the next
              // real one — 90 s on an M1 Max — taken for hung after 60 s, two more started beside it: 379 s for the three)
              const ms = performance.now() - t0;
              if (ms > this.cacheHitMs) this.longest = Math.max(this.longest, ms);
              return value;
            })
            .finally(() => {
              cancel();
              release();
            })
            .then(resolve, reject);
        },
      };
      this.waiting.push(job);
      queueMicrotask(() => this.pump());
    });
  }
}

interface Job {
  urgent: boolean | (() => boolean);
  preempt: boolean;
  start: () => void;
  /** held once for a quiet moment (D38: counted once) */
  heldQuiet?: boolean;
}
const isUrgent = (j: Job) => (typeof j.urgent === "function" ? j.urgent() : j.urgent);
