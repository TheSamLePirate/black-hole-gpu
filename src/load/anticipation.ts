// PLAN-REGLAGES-MACHINES B3 (= RM9) — one queue for the kernels compiled ahead. Before it, three paths each kept their own key in
// the renderer's `prewarmKeys` set: the title's Earth flight (prewarmEarthFlight), a voyage's goal (prewarmNear) and the key the
// data about to arrive will ask (aheadKey); none said afterwards whether its compile landed before the camera needed it. Here
// every ask names its source, and the queue keeps what became of it: ready before its first use (in time), used before it was ready
// (late: the frame drew a stand-in or stage 0 meanwhile), or dropped unused (a compile for nothing). The renderer keeps a queued
// compile wanted while its key is here (renderer.wanted). Pure: tested under Bun (tests/anticipation.test.ts).

import { type LoadTrace, loadTrace } from "./trace";

/** who asked a key ahead */
export type AnticipationSource = "title" | "voyage" | "ahead" | "calibration" | "menu";

export interface Anticipation {
  key: number;
  source: AnticipationSource;
  /** when it was asked [ms] */
  askedAt: number;
  /** when its realtime kernel was there [ms]; null: not yet */
  readyAt: number | null;
  /** the first frame the camera's key was it [ms]; null: not yet */
  usedAt: number | null;
  /** dropped (its source gave it up) [ms]; null: still wanted */
  droppedAt: number | null;
}

export interface AnticipationReport {
  /** keys asked since the reset */
  asked: number;
  /** ready before their first use */
  inTime: number;
  /** used before their kernel was there */
  late: number;
  /** ready, then dropped without being used: compiles for nothing */
  wasted: number;
  /** still wanted now */
  wanted: number;
  /** per source: asked, in time, late, wasted */
  bySource: Record<string, { asked: number; inTime: number; late: number; wasted: number }>;
  /** the head start of the keys in time [ms]: from ready to use, median (null: none) */
  headStartMs: number | null;
  entries: Anticipation[];
}

const KEEP = 200;

export class AnticipationQueue {
  private live = new Map<number, Anticipation>();
  private past: Anticipation[] = [];
  /** each key's span in the loads' trace (load/trace.ts, lane « ahead »): from its asking to its kernel ready — or its use, late, or
   *  its drop —, its outcome said */
  private spans = new Map<number, number>();

  constructor(private trace: LoadTrace = loadTrace) {}

  /** a key asked ahead by `source`; asked again (any source), it stays one entry. True when new. */
  ask(source: AnticipationSource, key: number, now: number): boolean {
    if (key < 0) return false;
    const e = this.live.get(key);
    if (e) return false;
    this.live.set(key, { key, source, askedAt: now, readyAt: null, usedAt: null, droppedAt: null });
    this.spans.set(key, this.trace.begin("ahead", `${source} · ${key}`, { source, key }));
    return true;
  }

  /** the key's span closed with its outcome (once) */
  private close(key: number, ok: boolean, outcome: string) {
    const id = this.spans.get(key);
    if (id === undefined) return;
    this.spans.delete(key);
    this.trace.end(id, ok, { outcome });
  }

  /** the keys a source asked given up (the title closed, the voyage over); a key in use stays in the past as used. Their count */
  drop(source: AnticipationSource | "all", now: number, except?: number): number {
    let n = 0;
    for (const [k, e] of this.live) {
      if ((source !== "all" && e.source !== source) || k === except) continue;
      e.droppedAt = now;
      this.live.delete(k);
      this.keep(e);
      if (e.readyAt === null) this.close(k, false, "dropped");
      else this.trace.mark("ahead", `wasted · ${k}`, { source: e.source, key: k });
      n++;
    }
    return n;
  }

  /** the keys a source asked that are not ready yet given up (the calibration stopped, B4: those compiled stay as they are — their
   *  kernels there, not compiles for nothing); their count */
  dropPending(source: AnticipationSource, now: number): number {
    let n = 0;
    for (const [k, e] of this.live) {
      if (e.source !== source || e.readyAt !== null) continue;
      e.droppedAt = now;
      this.live.delete(k);
      this.keep(e);
      this.close(k, false, "dropped");
      n++;
    }
    return n;
  }

  /** whether a queued compile of this key is still wanted */
  has(key: number): boolean {
    return this.live.has(key);
  }

  keys(): number[] {
    return [...this.live.keys()];
  }

  /**
   * Each frame: which asked keys are ready now (`ready(key)`), and which is the camera's. A key used leaves the queue (its own compile
   * is now the camera's).
   */
  frame(now: number, cameraKey: number, ready: (key: number) => boolean) {
    for (const [k, e] of this.live) {
      if (e.readyAt === null && ready(k)) {
        e.readyAt = now;
        this.close(k, true, "ready");
      }
      if (k === cameraKey) {
        e.usedAt = now;
        this.live.delete(k);
        this.keep(e);
        // (used before its kernel was there: late — the span closed at its use; in time: the use marked, with its head start)
        if (e.readyAt === null) this.close(k, true, "late");
        else this.trace.mark("ahead", `used · ${k}`, { source: e.source, key: k, headStartMs: Math.round(now - e.readyAt) });
      }
    }
  }

  private keep(e: Anticipation) {
    this.past.push(e);
    if (this.past.length > KEEP) this.past.splice(0, this.past.length - KEEP);
  }

  reset() {
    this.past = [];
  }

  report(): AnticipationReport {
    const all = [...this.past, ...this.live.values()];
    const bySource: AnticipationReport["bySource"] = {};
    let inTime = 0;
    let late = 0;
    let wasted = 0;
    const heads: number[] = [];
    for (const e of all) {
      const s = (bySource[e.source] ??= { asked: 0, inTime: 0, late: 0, wasted: 0 });
      s.asked++;
      if (e.usedAt !== null && e.readyAt !== null && e.readyAt <= e.usedAt) {
        inTime++;
        s.inTime++;
        heads.push(e.usedAt - e.readyAt);
      } else if (e.usedAt !== null) {
        late++;
        s.late++;
      } else if (e.droppedAt !== null && e.readyAt !== null) {
        wasted++;
        s.wasted++;
      }
    }
    heads.sort((a, b) => a - b);
    return {
      asked: all.length,
      inTime,
      late,
      wasted,
      wanted: this.live.size,
      bySource,
      headStartMs: heads.length ? heads[Math.floor(heads.length / 2)]! : null,
      entries: all,
    };
  }
}
