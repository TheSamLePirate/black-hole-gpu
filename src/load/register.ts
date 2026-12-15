// PLAN-REGLAGES-MACHINES A1 (= PLAN-VERIFICATION-CHARGEMENTS VC5) — the loads' register at run time: what the player suffers
// while the game loads or compiles, judged frame by frame from signals the game already has, and which works were under way.
//
// The four classes (Sam's decisions, 15 Dec 2026 — docs/lore/CARTE-CHARGEMENTS.md §1), from the best to the worst:
// - I, invisible: nothing shows;
// - V, visible but playable: a hitch of 100 ms or more, or a provisional state drawn (the waiting sky, a stand-in kernel);
// - A, blind: the scene's image has not been renewed for 1 s or more while the flight runs;
// - B, unplayable: the game's inputs are held (the entry veil, the GPU's recovery).
//
// Pure: no DOM, no GPU — the loop hands it one sample a frame (main.ts) and the set of works running (the renderer's compiles, the
// loading stages, the tiles); tests drive it with made-up samples. It replaces nothing yet: the four feedback systems stay as they
// are until C1 reads this register instead of them (their retirement dated in the plan, rule 2).

export type LoadClass = "I" | "V" | "A" | "B";

const RANK: Record<LoadClass, number> = { I: 0, V: 1, A: 2, B: 3 };
/** the worse of two classes */
export const worse = (a: LoadClass, b: LoadClass): LoadClass => (RANK[a] >= RANK[b] ? a : b);

/** Sam's thresholds (15 Dec 2026): a hitch is seen from 100 ms, an image frozen from 1 s */
export const HITCH_MS = 100;
export const BLIND_MS = 1000;

/** One frame as the loop saw it. */
export interface LoadSample {
  /** the loop's clock [ms] */
  now: number;
  /** the scene's image was drawn anew this frame (the tracer or the raster ran, or the waiting sky) — false: the last one shown */
  fresh: boolean;
  /** the waiting sky drew the frame (the scene's kernel still compiling) */
  waitingSky?: boolean;
  /** stage 0 drew the frame (no kernel of the scene could — PLAN-REGLAGES-MACHINES B2) */
  stage0?: boolean;
  /** parts drawn by a stand-in kernel, or not at all, while their own compiles */
  standIns?: number;
  /** the flight's step ran this frame (nothing holds the session) */
  simRuns: boolean;
  /** the game's inputs are held: the entry veil, the GPU's recovery */
  inputsHeld?: boolean;
  /** the works under way now: their ids (a compile's label, a loading stage's id, "tiles") */
  works?: readonly string[];
}

/** A work seen under way: a compile, a stage, the tiles. */
export interface LoadWork {
  id: string;
  /** first and last frame it was seen running [ms]; `end` null while it runs */
  start: number;
  end: number | null;
  /** the worst class of the frames it was under way in */
  worst: LoadClass;
}

/** A span of frames of one class V, A or B. */
export interface LoadEpisode {
  cls: LoadClass;
  start: number;
  end: number;
  /** the works under way during it */
  works: string[];
  /** why it has its class: "veil/gpu", "frozen", "hitch", "stage-0", "waiting-sky", "stand-in" */
  why: string;
}

export interface LoadReport {
  /** the class of the last frame */
  now: LoadClass;
  /** the worst class seen since the reset */
  worst: LoadClass;
  frames: number;
  /** frames of each class */
  counts: Record<LoadClass, number>;
  episodes: LoadEpisode[];
  works: LoadWork[];
  /** the longest frozen span while the flight ran [ms] and the longest hitch [ms] */
  longestFrozenMs: number;
  longestHitchMs: number;
  /** events with their time: a settle, a stage, a mark (each occurrence kept — boot-timeline keeps the first only) */
  marks: { name: string; t: number }[];
}

/** what a frame's class is, and why (the rules of the classes above) */
export function classify(s: LoadSample, gapMs: number, frozenMs: number): { cls: LoadClass; why: string } {
  if (s.inputsHeld) return { cls: "B", why: "veil/gpu" };
  if (s.simRuns && frozenMs >= BLIND_MS) return { cls: "A", why: "frozen" };
  if (gapMs >= HITCH_MS) return { cls: "V", why: "hitch" };
  if (s.stage0) return { cls: "V", why: "stage-0" };
  if (s.waitingSky) return { cls: "V", why: "waiting-sky" };
  if ((s.standIns ?? 0) > 0) return { cls: "V", why: "stand-in" };
  return { cls: "I", why: "" };
}

const EPISODES_MAX = 400;
const WORKS_MAX = 600;
const MARKS_MAX = 400;

export class LoadRegister {
  private prevNow: number | null = null;
  private lastFreshAt: number | null = null;
  private cur: LoadEpisode | null = null;
  private episodes: LoadEpisode[] = [];
  private works = new Map<string, LoadWork>();
  private done: LoadWork[] = [];
  private marks: { name: string; t: number }[] = [];
  private counts: Record<LoadClass, number> = { I: 0, V: 0, A: 0, B: 0 };
  private frames = 0;
  private worst: LoadClass = "I";
  private last: LoadClass = "I";
  private longestFrozen = 0;
  private longestHitch = 0;

  /** Forgets everything seen (a measure's start). */
  reset() {
    this.prevNow = null;
    this.lastFreshAt = null;
    this.cur = null;
    this.episodes = [];
    this.works.clear();
    this.done = [];
    this.marks = [];
    this.counts = { I: 0, V: 0, A: 0, B: 0 };
    this.frames = 0;
    this.worst = "I";
    this.last = "I";
    this.longestFrozen = 0;
    this.longestHitch = 0;
  }

  /** An event at a time (a settle, a stage begun or done): every occurrence kept. */
  mark(name: string, t: number) {
    this.marks.push({ name, t });
    if (this.marks.length > MARKS_MAX) this.marks.shift();
  }

  /** One frame. Returns its class. */
  frame(s: LoadSample): LoadClass {
    const gap = this.prevNow === null ? 0 : Math.max(0, s.now - this.prevNow);
    this.prevNow = s.now;
    if (s.fresh || this.lastFreshAt === null) this.lastFreshAt = s.now;
    // (frozen while the flight runs: since the last image drawn; a held flight — a menu, the veil — freezes nothing it should show)
    const frozen = s.simRuns ? s.now - this.lastFreshAt : 0;
    const { cls, why } = classify(s, gap, frozen);
    this.frames++;
    this.counts[cls]++;
    this.worst = worse(this.worst, cls);
    this.last = cls;
    if (frozen > this.longestFrozen) this.longestFrozen = frozen;
    if (gap > this.longestHitch) this.longestHitch = gap;

    // the works: begun, still running, ended
    const ids = new Set(s.works ?? []);
    for (const id of ids) {
      const w = this.works.get(id);
      if (w) w.worst = worse(w.worst, cls);
      else {
        this.works.set(id, { id, start: s.now, end: null, worst: cls });
        this.mark(`work+ ${id}`, s.now);
      }
    }
    for (const [id, w] of this.works)
      if (!ids.has(id)) {
        w.end = s.now;
        this.works.delete(id);
        this.done.push(w);
        if (this.done.length > WORKS_MAX) this.done.shift();
        this.mark(`work- ${id}`, s.now);
      }

    // the episodes: a run of frames of one class V, A or B (an A backdated to the last image drawn: the player saw nothing since)
    if (cls === "I") this.cur = null;
    else {
      const start = cls === "A" ? this.lastFreshAt : cls === "V" && why === "hitch" ? s.now - gap : s.now;
      if (!this.cur || this.cur.cls !== cls || this.cur.why !== why) {
        // (an A backdated over the V frames of the same frozen span overlaps them: both kept, the A says the span was blind)
        this.cur = { cls, start, end: s.now, works: [...ids], why };
        this.episodes.push(this.cur);
        if (this.episodes.length > EPISODES_MAX) this.episodes.shift();
      } else {
        this.cur.end = s.now;
        for (const id of ids) if (!this.cur.works.includes(id)) this.cur.works.push(id);
      }
    }
    return cls;
  }

  report(): LoadReport {
    return {
      now: this.last,
      worst: this.worst,
      frames: this.frames,
      counts: { ...this.counts },
      episodes: this.episodes.map((e) => ({ ...e, works: [...e.works] })),
      works: [...this.done, ...this.works.values()].map((w) => ({ ...w })),
      longestFrozenMs: Math.round(this.longestFrozen),
      longestHitchMs: Math.round(this.longestHitch),
      marks: [...this.marks],
    };
  }

  /** the works running now, with how long [ms] — what C1's readable wait state will say */
  running(now: number): { id: string; ms: number }[] {
    return [...this.works.values()].map((w) => ({ id: w.id, ms: Math.round(now - w.start) }));
  }
}

/** The game's one register (main.ts feeds it; __bh.loads reads it). */
export const loadRegister = new LoadRegister();
