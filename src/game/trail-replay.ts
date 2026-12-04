// The condensation trails played again from a tape (the replay's, game/replay.ts S3; the Studio's recordings, studio/recording.ts —
// PLAN-RENDU-VIDEO-AAA RV7): each frame keeps the trails' step (contrailStep: the time, the body, the carrying, the sources, where the
// craft was) and, every few seconds, their whole state (a snapshot). The trails at frame i: from the last state kept before it, played on
// through each frame's step, then one step of their own between frame i and the next at the very time shown (u) — the smoke's head on
// what makes it, whatever the film's rate —; seen from the craft there (the buffer is the craft's: any camera draws it). Moved from
// main.ts (the replay's trailsAt) so both tapes play them alike.

import { type ContrailSnap, type ContrailStep, Contrails, MAX_SEGMENTS, SEG_FLOATS } from "../contrails";

export interface TrailFrame {
  trail: ContrailStep | null;
  trailSnap?: ContrailSnap;
}

type V3 = [number, number, number];
const lerp3 = (a: readonly number[], b: readonly number[], u: number): V3 => [
  a[0]! + (b[0]! - a[0]!) * u,
  a[1]! + (b[1]! - a[1]!) * u,
  a[2]! + (b[2]! - a[2]!) * u,
];
const unit3 = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export class TrailReplay {
  private trails: Contrails | null = null;
  /** the frame the trails are played up to */
  private i = -1;
  /** the scene time they are stepped up to (a step is never taken back) */
  private now = Number.NEGATIVE_INFINITY;
  private readonly buf = new Float32Array(MAX_SEGMENTS * SEG_FLOATS);
  /** the longest call since read [ms] (the replay's cost, its telemetry) */
  worstMs = 0;

  /** `frame(i)`: the tape's frame i (undefined past its ends) */
  constructor(private frame: (i: number) => TrailFrame | undefined) {}

  /** Begun again (a new tape, a tape opened again). */
  reset() {
    this.trails = null;
    this.i = -1;
    this.now = Number.NEGATIVE_INFINITY;
  }

  /** The trails as they were at frame i (and u of the way to the next), in a buffer of its own (copy it to keep it). */
  at(i: number, u = 0): { data: Float32Array<ArrayBuffer>; n: number } | null {
    const t0 = performance.now();
    try {
      return this.atNow(i, u);
    } finally {
      this.worstMs = Math.max(this.worstMs, performance.now() - t0);
    }
  }

  private atNow(i: number, u: number): { data: Float32Array<ArrayBuffer>; n: number } | null {
    const F = this.frame;
    let k = i;
    while (k >= 0 && k > this.i && !F(k)?.trailSnap) k--;
    // (back in time, or a state kept on the way: begun again from the last state kept)
    if (!this.trails || i < this.i || (k > this.i && F(k)?.trailSnap)) {
      if (i < this.i || !this.trails) {
        k = i;
        while (k >= 0 && !F(k)?.trailSnap) k--;
      }
      this.trails = new Contrails();
      const snap = k >= 0 ? F(k)?.trailSnap : undefined;
      if (snap) this.trails.restore(snap);
      this.i = snap ? k : -1;
      this.now = snap ? snap.tLast : Number.NEGATIVE_INFINITY;
    }
    for (let j = this.i + 1; j <= i; j++) {
      const st = F(j)?.trail;
      if (st && st.now > this.now) {
        this.trails.step(st.now, st.body, st.carry, st.src);
        this.now = st.now;
      }
    }
    this.i = i;
    const a = F(i)?.trail;
    if (!a) return null;
    // (between this frame and the next: a step of its own at the very time shown — the sources where they were then —, seen from
    // the craft there)
    const b = F(i + 1)?.trail;
    let now = a.now,
      x = a.x,
      ax = a.ax;
    if (b && u > 0 && b.body === a.body) {
      now = a.now + (b.now - a.now) * u;
      if (now > this.now) {
        const src = a.src.map((q) => {
          const r = b.src.find((z) => z.key === q.key);
          return r ? { ...q, p: lerp3(q.p, r.p, u), str: q.str + (r.str - q.str) * u } : q;
        });
        this.trails.step(now, a.body, a.carry, src);
        this.now = now;
      }
      x = lerp3(a.x, b.x, u);
      ax = [unit3(lerp3(a.ax[0], b.ax[0], u)), unit3(lerp3(a.ax[1], b.ax[1], u)), unit3(lerp3(a.ax[2], b.ax[2], u))];
    }
    const n = this.trails.view(now, x, ax, this.buf, a.local);
    return n ? { data: this.buf, n } : null;
  }
}
