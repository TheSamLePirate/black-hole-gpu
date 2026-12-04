// PLAN-RENDU-VIDEO-AAA RV7 — records kept by their changes, frame by frame: the A320's moving parts and flight deck (its properties — a
// few hundred numbers —), its displays' data, the F-35's display's data and its pages. Kept whole each frame, ten minutes of them were
// gigabytes; kept by their changes, a frame holds the few that moved. Each channel is a flat record (its keys' values: numbers, small
// objects) or null (absent: the craft not that one, the deck not seen). Pure: no DOM, no renderer.

/** A frame's changes in a channel: the keys changed (undefined: a key gone), null the record gone; a channel absent: unchanged. */
export type Changes = Record<string, unknown> | null;
type Flat = Record<string, unknown>;

/** the two values the same (the small objects by their JSON) */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return Number.isNaN(a) && Number.isNaN(b);
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}
const copy = (v: unknown) => (typeof v === "object" && v !== null ? structuredClone(v) : v);

/** The recording's side: each frame, the channels' records now → their changes since the last frame (none: the channel left out). */
export class ChangesWriter {
  private prev = new Map<string, Flat | null>();

  /** this frame's changes of each channel given (the functions left out; an object that does not clone, left out too) */
  take(now: Record<string, Flat | null | undefined>): Record<string, Changes> | undefined {
    let out: Record<string, Changes> | undefined;
    for (const ch in now) {
      const n = now[ch] ?? null;
      // (undefined: never seen — its first frame kept whole)
      const p = this.prev.get(ch);
      if (!n) {
        if (p !== null) (out ??= {})[ch] = null;
        this.prev.set(ch, null);
        continue;
      }
      const d: Flat = {};
      // (the values compared next: copies — the live records are changed in place)
      const next: Flat = {};
      let any = !p;
      for (const k in n) {
        const v = n[k];
        if (typeof v === "function") continue;
        if (p && k in p && same(p[k], v)) {
          next[k] = p[k];
          continue;
        }
        let c: unknown;
        try {
          c = copy(v);
        } catch {
          continue;
        }
        d[k] = next[k] = c;
        any = true;
      }
      if (p)
        for (const k in p)
          if (!(k in next)) {
            d[k] = undefined;
            any = true;
          }
      this.prev.set(ch, next);
      if (any) (out ??= {})[ch] = d;
    }
    return out;
  }
}

/** The film's side: the channels' records at a frame, their changes applied in order from the first (a step back begins again). Each
 *  channel's revision — the frame it last changed at — tells a reader whether it moved. */
export class ChangesReader {
  private i = -1;
  private state = new Map<string, Flat | null>();
  private revs = new Map<string, number>();
  constructor(private frame: (i: number) => Record<string, Changes> | undefined) {}

  to(i: number) {
    if (i < this.i) {
      this.i = -1;
      this.state.clear();
      this.revs.clear();
    }
    for (let j = this.i + 1; j <= i; j++) {
      const f = this.frame(j);
      if (!f) continue;
      for (const ch in f) {
        const c = f[ch]!;
        if (c === null) this.state.set(ch, null);
        else {
          const s = { ...(this.state.get(ch) ?? {}) };
          for (const k in c) c[k] === undefined ? delete s[k] : (s[k] = c[k]);
          this.state.set(ch, s);
        }
        this.revs.set(ch, j);
      }
    }
    this.i = i;
    return this;
  }

  /** a channel's record at the frame reached (null: absent) — the reader's own: not to be changed */
  get(ch: string): Flat | null {
    return this.state.get(ch) ?? null;
  }
  /** the frame a channel last changed at (−1: never) */
  rev(ch: string) {
    return this.revs.get(ch) ?? -1;
  }
}
