// PLAN-REGLAGES-MACHINES B4 (Sam's D10) — the calibration: at the first launch after the shaders changed, the kernels this player is
// likely to need compiled ahead, in the background, while they play (the title, the cockpit), interruptible. "Likely": the keys this
// browser's renderer reached before (B1's census, kept in localStorage with how long each was the camera's), most used first; the
// tracer's source's fingerprint says when they must be compiled again (the browser's shader cache keeps the old ones only). The
// compiles go through the anticipation queue (B3, source "calibration"): a launch's own key passes them (CompileQueue's urgent slot).
// With no key kept (the first launch, or the kept keys all lost to a change of the key's layout), the most likely keys the player's
// actions reach, from B1's explorer (load/reachable-keys.ts, load/reachable.ts firstLaunchKeys — 16 Dec 2026).
// Pure parts here, tested under Bun (tests/calibration.test.ts); main.ts wires them.

import { migrateKeyV1 } from "../system/kernel-key";

/** FNV-1a 32 of a text: the tracer's source's fingerprint */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export interface SeenKey {
  key: number;
  /** frames it was the live key */
  frames: number;
  /** last seen [ms since 1970] */
  last: number;
}

/** what localStorage keeps (CALIBRATION_STORE) */
export interface CalibrationStore {
  /** the fingerprint the keys were last compiled for (the calibration done); "" never */
  calibrated: string;
  keys: SeenKey[];
}

/** v2 since EW2's third lot (16 Dec 2026, Sam's D34: the key's layout changed — the near body's kind 4 bits at 25); the v1 store's
 *  keys read once through migrateKeyV1 (readStore) */
export const CALIBRATION_STORE = "bh.kernelKeys.v2";
export const CALIBRATION_STORE_V1 = "bh.kernelKeys.v1";
/** at most so many keys compiled by a calibration: the most used */
export const CALIBRATION_MAX = 8;
/** a key kept this long unseen at most (60 days) */
export const SEEN_TTL_MS = 60 * 86_400_000;
const KEEP = 32;

export function emptyStore(): CalibrationStore {
  return { calibrated: "", keys: [] };
}

/** a stored value read back, anything malformed dropped */
export function parseStore(raw: string | null): CalibrationStore {
  if (!raw) return emptyStore();
  try {
    const v = JSON.parse(raw) as Partial<CalibrationStore>;
    const keys = Array.isArray(v.keys)
      ? v.keys.filter(
          (k): k is SeenKey => !!k && Number.isInteger(k.key) && k.key >= 0 && Number.isFinite(k.frames) && Number.isFinite(k.last),
        )
      : [];
    return { calibrated: typeof v.calibrated === "string" ? v.calibrated : "", keys };
  } catch {
    return emptyStore();
  }
}

/** a v1 store (the key's layout before EW2's third lot) in today's layout: each key migrated, those that cannot be told dropped
 *  (migrateKeyV1: the old airless kind, the Moon's and Gargantua's worlds' at once; a tune over 31), two that became one merged */
export function migrateStoreV1(v1: CalibrationStore): CalibrationStore {
  const m = new Map<number, SeenKey>();
  for (const k of v1.keys) {
    const key = migrateKeyV1(k.key);
    if (key === null) continue;
    const e = m.get(key);
    if (e) (e.frames += k.frames), (e.last = Math.max(e.last, k.last));
    else m.set(key, { ...k, key });
  }
  return { calibrated: v1.calibrated, keys: [...m.values()].sort((a, b) => b.frames - a.frames) };
}

/** the store as kept: v2, else v1's migrated (null storage: none) */
export function readStore(storage: CalibrationStorage | null): CalibrationStore {
  const raw = storage?.getItem(CALIBRATION_STORE) ?? null;
  if (raw) return parseStore(raw);
  const old = storage?.getItem(CALIBRATION_STORE_V1) ?? null;
  return old ? migrateStoreV1(parseStore(old)) : emptyStore();
}

/** the census's keys merged into the store: frames added, last seen updated; the oldest past the TTL and beyond 32 dropped */
export function mergeSeen(store: CalibrationStore, seen: { key: number; frames: number }[], now: number): CalibrationStore {
  const m = new Map(store.keys.map((k) => [k.key, { ...k }]));
  for (const s of seen) {
    if (!(s.frames > 0)) continue;
    const k = m.get(s.key);
    if (k) (k.frames += s.frames), (k.last = now);
    else m.set(s.key, { key: s.key, frames: s.frames, last: now });
  }
  const keys = [...m.values()]
    .filter((k) => now - k.last <= SEEN_TTL_MS)
    .sort((a, b) => b.frames - a.frames)
    .slice(0, KEEP);
  return { calibrated: store.calibrated, keys };
}

export interface CalibrationPlan {
  needed: boolean;
  /** "first" (nothing kept yet: the reachable keys' most likely — B1's explorer —, or none when none is given), "changed" (the
   *  shaders changed since), "done" (calibrated for these shaders) */
  reason: "first" | "changed" | "done";
  keys: number[];
}

/**
 * What a launch must compile ahead: the most used keys, when the shaders changed since they were last compiled; with no key kept — a
 * first launch, or every kept key lost to a change of the key's layout (migrateStoreV1) —, `first`: the most likely keys this device
 * can reach (load/reachable.ts firstLaunchKeys over the explorer's list), at most CALIBRATION_MAX, unless these shaders were
 * calibrated already.
 */
export function calibrationPlan(store: CalibrationStore, print: string, first: readonly number[] = []): CalibrationPlan {
  if (store.calibrated === print) return { needed: false, reason: "done", keys: [] };
  if (!store.keys.length) return { needed: first.length > 0, reason: "first", keys: first.slice(0, CALIBRATION_MAX) };
  return { needed: true, reason: "changed", keys: store.keys.slice(0, CALIBRATION_MAX).map((k) => k.key) };
}

/** the time announced [s]: the keys left × the mean of the compiles measured this session (null: none measured yet) */
export function calibrationEstimateS(left: number, compileSeconds: number[]): number | null {
  const s = compileSeconds.filter((x) => x > 0);
  if (!s.length) return null;
  return Math.round((left * s.reduce((a, b) => a + b, 0)) / s.length);
}

/**
 * B4 — each calibration key's time to ready [s] on the reference machine (kerr-mini, Metal, Chrome's shader cache emptied): from
 * its start to its last pipeline in (the realtime `main`, `env`, the deferred shading's, the water's… — a key is ready when all are),
 * the keys a first launch compiles, in their order — tests/e2e/probes/first-launch.e2e.test.ts, the mean of runs
 * 20261216-184851-first-launch-eta and 20261216-190712-first-launch-costs2 (within 1 s of each other).
 * (16 Dec 2026: neither the session's mean compile nor the source's size says a key's time — the eight keys' specialised `main` are
 * 324–391 KB, their time to ready 13–55 s, the title's small kernel learnt a pace that announced 39 s for 195. The keys' ratios hold
 * across machines: the M1 Max, hot, took 2.1–2.6× kerr-mini's on seven keys of eight.) A machine's own times are these × its factor
 * (keyCostEta). A key not here costs the table's mean.
 */
export const KEY_READY_S: ReadonlyMap<number, number> = new Map([
  [1644167904, 23.4],
  [33555168, 12.6],
  [33563360, 22.5],
  [1879048928, 37.1],
  [268436192, 13.0],
  [1677722336, 55.1],
  [201327328, 16.5],
  [67109600, 16.0],
]);
/** the title's own key and its `main` kernel's cold compile on the reference machine [s] (the same runs): the machine's factor
 *  before any calibration key is in */
export const TITLE_MAIN = { key: 134218244, s: 4.9 } as const;
/** a title compile shorter than this came out of the browser's shader cache: it says nothing of the machine's cold pace */
const CACHED_S = 1.5;

/**
 * B4 — the seconds left before the calibration's keys left are ready: each key's time on the reference (KEY_READY_S) × this
 * machine's factor — the time its calibration keys already in took over their reference's, or before any, its title's `main` compile
 * over the reference's (TITLE_MAIN). `left`: each key left, `ranS` how long it has run (the one under way); `took`: the keys in, each
 * its own time; `titleS`: this session's cold compile of the title's `main` (null: not the title's key, or none). Null while nothing
 * says the factor (the caller falls back to the source's size).
 */
export function keyCostEta(
  left: readonly { key: number; ranS: number }[],
  took: readonly { key: number; seconds: number }[],
  titleS: number | null,
  costs: ReadonlyMap<number, number> = KEY_READY_S,
  titleRef: number = TITLE_MAIN.s,
): number | null {
  if (!costs.size) return null;
  let spent = 0;
  let ref = 0;
  for (const c of took) {
    const r = costs.get(c.key);
    if (r === undefined) continue;
    spent += c.seconds;
    ref += r;
  }
  const factor = ref > 0 ? spent / ref : titleS !== null && titleS >= CACHED_S ? titleS / titleRef : null;
  if (factor === null) return null;
  const mean = [...costs.values()].reduce((a, b) => a + b, 0) / costs.size;
  let s = 0;
  for (const k of left) s += Math.max(k.ranS > 0 ? 3 : 0, (costs.get(k.key) ?? mean) * factor - k.ranS);
  return Math.round(s);
}

/** the calibration's counts from the anticipation queue's entries (renderer.calibration): those of source "calibration" — ready (its
 *  kernel there, or used), dropped before ready, left —, the time announced over the session's compiles [s] */
export function calibrationCounts(
  entries: readonly { source: string; readyAt: number | null; usedAt: number | null; droppedAt: number | null }[],
  compileSeconds: number[],
): CalibrationCounts {
  const mine = entries.filter((e) => e.source === "calibration");
  const ready = mine.filter((e) => e.readyAt !== null || e.usedAt !== null).length;
  const dropped = mine.filter((e) => e.droppedAt !== null && e.readyAt === null && e.usedAt === null).length;
  const left = mine.length - ready - dropped;
  return { total: mine.length, ready, left, dropped, estimateS: left ? calibrationEstimateS(left, compileSeconds) : 0 };
}

/** what the calibrator needs of the renderer */
export interface CalibrationTarget {
  readonly traceFingerprint: string;
  readonly keyCensus: { list(): { key: number; frames: number }[] };
  /** the first launch's keys (no key kept): the reachable keys' most likely on this device, those not compiled yet (B1, B4) */
  firstKeys?(): readonly number[];
  calibrate(keys: readonly number[]): number;
  calibration(): CalibrationCounts;
}

/** the calibration's keys as the anticipation queue (B3) keeps them: asked, ready, left to compile, dropped unready; the time
 *  announced [s] (null: no compile measured this session yet) */
export interface CalibrationCounts {
  total: number;
  ready: number;
  left: number;
  dropped: number;
  estimateS: number | null;
}

/** ...and to stop it: its keys left dropped (the compile running finishes — a compile cannot be cancelled); their count */
export interface StoppableTarget extends CalibrationTarget {
  stopCalibration(): number;
}

/** who stopped it: the player (the compile meter's button), an automation (__bh.loads.calibrationStop), TARS (`loads`) */
export type CalibrationStopper = "player" | "bh" | "tars";

/** B4 — what the player is told of a calibration (the compile meter's line, __bh.loads.calibrationNotice(), TARS's `loads`):
 *  idle (none asked), running (keys left: shown, with the stop), done (all in: shown NOTICE_DONE_MS, then gone), stopped (its keys
 *  dropped before they were ready: gone at once — the next session asks them again) */
export type CalibrationPhase = "idle" | "running" | "done" | "stopped";

export interface CalibrationNotice {
  phase: CalibrationPhase;
  /** on the screen now */
  shown: boolean;
  /** why: the shaders changed since this player's keys were compiled ("changed"), a first launch — the reachable keys' most likely
   *  ("first") —, or keys asked by hand (__bh, a test: "asked") */
  reason: "changed" | "first" | "asked";
  total: number;
  ready: number;
  left: number;
  /** the time announced [s]; null: no compile measured yet this session */
  etaS: number | null;
}

/** "Shaders ready" stays this long once the calibration is in [ms] */
export const NOTICE_DONE_MS = 4000;

/** the notice of these counts; `doneAt`: when it was seen done after running (null: not so — a done one never seen running is
 *  not announced) */
export function calibrationNotice(
  c: CalibrationCounts,
  planReason: CalibrationPlan["reason"] | null,
  now: number,
  doneAt: number | null,
): CalibrationNotice {
  const phase: CalibrationPhase = !c.total ? "idle" : c.left > 0 ? "running" : c.dropped > 0 ? "stopped" : "done";
  const shown = phase === "running" || (phase === "done" && doneAt !== null && now - doneAt < NOTICE_DONE_MS);
  return {
    phase,
    shown,
    reason: planReason === "changed" || planReason === "first" ? planReason : "asked",
    total: c.total,
    ready: c.ready,
    left: c.left,
    etaS: phase === "running" ? c.estimateS : null,
  };
}

/** where it keeps its store (localStorage in the page; a Map in the tests) */
export interface CalibrationStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

/**
 * The page's calibrator: the store read once, the census's keys merged into it now and then (`save`), the calibration started once
 * a session (`start`, main.ts: the title open some seconds) and marked done for these shaders when its keys are all in.
 */
export class Calibrator {
  plan: CalibrationPlan | null = null;
  startedAt: number | null = null;
  private store: CalibrationStore | null = null;
  private saved = new Map<number, number>();
  constructor(private storage: () => CalibrationStorage | null) {}

  private read(): CalibrationStore {
    if (!this.store) {
      try {
        this.store = readStore(this.storage());
      } catch {
        this.store = emptyStore();
      }
    }
    return this.store;
  }

  /** the calibration started for this session: its plan, the keys asked (0: none needed) */
  start(r: CalibrationTarget, now: number): number {
    if (this.startedAt !== null) return 0;
    this.startedAt = now;
    const store = this.read();
    // (the first launch's keys only asked of the renderer when none is kept: B1's list, filtered by the device)
    this.plan = calibrationPlan(store, r.traceFingerprint, store.keys.length ? [] : (r.firstKeys?.() ?? []));
    return this.plan.needed ? r.calibrate(this.plan.keys) : 0;
  }

  /** the census's new frames merged and kept; the shaders marked calibrated when nothing is left to compile for them */
  save(r: CalibrationTarget, now: number) {
    const s = this.read();
    const delta: { key: number; frames: number }[] = [];
    for (const e of r.keyCensus.list()) {
      // (a census read lower than last time: a new renderer — a GPU loss —, its counts from zero again)
      const prev = this.saved.get(e.key) ?? 0;
      const d = e.frames >= prev ? e.frames - prev : e.frames;
      if (d > 0) delta.push({ key: e.key, frames: d });
      this.saved.set(e.key, e.frames);
    }
    const next = mergeSeen(s, delta, now);
    // (calibrated for these shaders: no calibration was needed — the keys of this session compiled under them —, or its keys are all
    // in; interrupted — keys dropped before they were ready —, the next session asks them again)
    const c = this.plan?.needed ? r.calibration() : null;
    if (this.plan && (!c || (c.left === 0 && c.dropped === 0))) next.calibrated = r.traceFingerprint;
    this.store = next;
    try {
      this.storage()?.setItem(CALIBRATION_STORE, JSON.stringify(next));
    } catch {}
  }

  /** stopped by whom, when [ms]; null: never this session */
  stopped: { by: CalibrationStopper; at: number; keys: number } | null = null;
  private sawRunning = false;
  private doneAt: number | null = null;

  /**
   * B4 — the one action that stops the calibration, behind its three ways in (the compile meter's button, __bh.loads.calibrationStop,
   * TARS's `loads` stop_calibration): its keys left dropped — the compile running finishes —, not marked done (the next session asks
   * them again, `save`). The keys dropped (0: nothing was running).
   */
  stop(r: StoppableTarget, now: number, by: CalibrationStopper): number {
    const n = r.stopCalibration();
    if (n > 0) this.stopped = { by, at: now, keys: n };
    return n;
  }

  /** what the player is told now (read each half second by the meter; "done" shown a few seconds once seen running) */
  notice(r: CalibrationTarget, now: number): CalibrationNotice {
    const c = r.calibration();
    const running = c.total > 0 && c.left > 0;
    if (running) {
      this.sawRunning = true;
      this.doneAt = null;
    } else if (this.sawRunning) {
      this.sawRunning = false;
      this.doneAt = c.total > 0 && c.dropped === 0 ? now : null;
    }
    return calibrationNotice(c, this.plan?.reason ?? null, now, this.doneAt);
  }

  state(r: CalibrationTarget) {
    return {
      plan: this.plan,
      startedAt: this.startedAt,
      stopped: this.stopped,
      fingerprint: r.traceFingerprint,
      stored: this.read(),
      ...r.calibration(),
    };
  }
}

export const calibrator = new Calibrator(() => (typeof localStorage === "undefined" ? null : localStorage));
