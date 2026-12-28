// The cadence of a hot machine (Sam, 24 Dec 2026: « Oui, écris-le »): 60 images a second while the chip follows, a steady 30 when it
// slows down, 60 again later. Measured on the M1 Max at Nice, Game quality: drawing at 60 keeps the GPU busy all the time, four minutes
// later the system cuts its clock — to a third, 48 to 53 ms an image, for one or two minutes —; at 30 it rests at every image, and held
// eight minutes without a cut.
//
// The game cannot read the chip's temperature. It reads its clock instead: a pass whose work never changes from one image to the next
// (post.wgsl taau, over the canvas) takes longer only when the chip slows down — 1.17 ms at full speed, 1.29 to 1.42 as the cut begins,
// 3.52 in it (24 Dec 2026, four flights) —, where the image's own time also grows with what is in view.
// Under a light view, at 60 too, a cool chip slows its clock by itself (40 to 70 % of it with the Shuttle in orbit, 28 Dec 2026): the pass
// says something only once the image is late — read afresh from there — and only while it runs: at the canvas's own size it does not, and
// its last time, kept, passed for heat at the first heavy view — a cool M1 Max held at 30 by the station, Hubble and the launch pad.
// At 30 the chip slows its clock by itself, having less to do: the pass says nothing of the heat then. So the return is a try, after a
// hold; a try that fails at once makes the next hold twice as long.
//
// Pure: the time and the measures are given (main.ts, each frame); tests/cadence.test.ts drives it through every order of them.

export const CADENCE = {
  /** the cap it acts on, and the one it takes [images/s] */
  full: 60,
  eased: 30,
  /** the fixed pass this much over its best: the chip slowed down … */
  slowClock: 1.15,
  /** … and the image this much over its interval: the 60 no longer held … */
  late: 1.05,
  /** … both for so long [ms] — short: between the first signs and the cut, ten to thirty seconds were seen */
  sureMs: 3000,
  /** without that pass (or its best never seen — a game begun on a hot machine): an image over 30 images/s' own interval, which loses
   *  nothing at a steady 30, for so long [ms] */
  stuckMs: 1000 / 30,
  stuckForMs: 20_000,
  /** how long the 30 is held before the 60 is tried: at first, and at most [ms] */
  holdMs: 90_000,
  holdMaxMs: 600_000,
  /** a 60 that lasted less: the next hold doubled; more than `longMs`: the first hold again [ms] */
  shortMs: 60_000,
  longMs: 300_000,
  /** what follows a return is not judged: the chip's clock comes back up [ms] */
  graceMs: 2000,
  /** the fixed pass's times averaged (the browser rounds each to 0.1 ms), and how many before they count */
  window: 16,
  least: 8,
  /** a time of it older than this says nothing any more [ms] (one image in eight is timed: 270 ms at 30) */
  staleMs: 1500,
} as const;

export interface CadenceFrame {
  /** the wall's time [ms] */
  now: number;
  /** the machine class's cap (quality/profiles.ts), 0: none */
  cap: number;
  /** the view drawn live, in motion, nothing compiling, the page seen: a time that says something */
  judged: boolean;
  /** the image finished since the last call: its time on the GPU [ms]; null: none */
  imageMs: number | null;
  /** the fixed pass timed since the last call [ms], with what its work depends on (the canvas's size, the image's); null: none */
  clock: { key: string; ms: number } | null;
}

export class HeatCadence {
  /** the 30 in force */
  eased = false;
  /** the wall's time the cadence in force began at [ms] */
  since = -Infinity;
  /** the hold in force, or the next one's basis [ms] */
  holdMs: number = CADENCE.holdMs;
  /** how many times it eased (the note is said at the first) */
  times = 0;
  private image = 0;
  private samples: number[] = [];
  private key = "";
  private timedAt = -Infinity;
  private late = false;
  private best = new Map<string, number>();
  private slowSince: number | null = null;
  private stuckSince: number | null = null;

  /** the chip's slowness: the fixed pass over its best (1: full speed), null while unknown */
  get slowness(): number | null {
    const best = this.best.get(this.key);
    if (!best || this.samples.length < CADENCE.least) return null;
    return this.mean() / best;
  }

  private mean() {
    return this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
  }

  private forget() {
    this.image = 0;
    this.samples = [];
    this.slowSince = this.stuckSince = null;
  }

  /** The machine's cap for this frame [images/s] — the player's own, when set, wins over it (quality-policy effectiveFpsCap). */
  tick(f: CadenceFrame): number {
    if (f.cap !== CADENCE.full) {
      if (this.eased) this.since = f.now;
      this.eased = false;
      this.forget();
      return f.cap;
    }
    if (this.since === -Infinity) this.since = f.now;
    if (this.eased) {
      if (f.now - this.since < this.holdMs) return CADENCE.eased;
      this.eased = false;
      this.since = f.now;
      this.forget();
      return CADENCE.full;
    }
    if (!f.judged || f.now - this.since < CADENCE.graceMs) {
      this.forget();
      return CADENCE.full;
    }
    if (f.imageMs !== null) this.image = this.image ? 0.9 * this.image + 0.1 * f.imageMs : f.imageMs;
    // (late from now on: the clock of a chip that had little to do is not this one's)
    const late = this.image > (1000 / CADENCE.full) * CADENCE.late;
    if ((late && !this.late) || f.now - this.timedAt > CADENCE.staleMs) this.samples = [];
    this.late = late;
    if (f.clock) {
      if (f.clock.key !== this.key) {
        this.key = f.clock.key;
        this.samples = [];
        this.slowSince = null;
      }
      this.samples.push(f.clock.ms);
      this.timedAt = f.now;
      if (this.samples.length > CADENCE.window) this.samples.shift();
      if (this.samples.length >= CADENCE.least) this.best.set(this.key, Math.min(this.best.get(this.key) ?? Infinity, this.mean()));
    }
    const slow = (this.slowness ?? 1) > CADENCE.slowClock && late;
    this.slowSince = slow ? (this.slowSince ?? f.now) : null;
    this.stuckSince = this.image > CADENCE.stuckMs ? (this.stuckSince ?? f.now) : null;
    const sure =
      (this.slowSince !== null && f.now - this.slowSince >= CADENCE.sureMs) ||
      (this.stuckSince !== null && f.now - this.stuckSince >= CADENCE.stuckForMs);
    if (!sure) return CADENCE.full;
    const lasted = f.now - this.since;
    if (this.times > 0 && lasted < CADENCE.shortMs) this.holdMs = Math.min(CADENCE.holdMaxMs, 2 * this.holdMs);
    else if (lasted > CADENCE.longMs) this.holdMs = CADENCE.holdMs;
    this.eased = true;
    this.since = f.now;
    this.times++;
    this.forget();
    return CADENCE.eased;
  }

  /** what it does now, for the tools (__bh.machine().cadence) */
  state(now: number) {
    const s = this.slowness;
    return {
      eased: this.eased,
      times: this.times,
      forS: this.since === -Infinity ? 0 : Math.round((now - this.since) / 1000),
      holdS: this.holdMs / 1000,
      slowness: s === null ? null : +s.toFixed(3),
    };
  }
}

/** The page's one: stepped by main.ts, read by __bh.machine(). */
export const heatCadence = new HeatCadence();
