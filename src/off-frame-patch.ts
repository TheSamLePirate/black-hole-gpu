// A patch of things placed around the camera, made off the frame (the CPU worker — system/cpu-client.ts): asked again once the camera has
// moved `moveM` over the ground or a setting changed; the patch in place kept, and drawn, until the next one is back — no image without it,
// none held by its making. Asked the sooner the faster the camera goes, by what it covers while one is made: the next is in place by
// `moveM`, not after it (28 Dec 2026: at 300 m/s, 70 m over Edmunds, the last row of trees came 50 m late). One in the making at a time:
// while the camera runs ahead, the next is asked from where it is by then, so nothing queues. An answer is taken by the frame (`update`),
// never between a pass and the next.
import type { Vec3 } from "./physics";

/** a patch made, and what it took [ms] */
export interface Placed<T> {
  patch: T;
  ms: number;
}

/** the most of `moveM` given up to ask ahead: a camera faster still outruns the makings, whatever is asked */
const AHEAD_MAX = 0.75;

/** how far apart two places are over the ground [m], on a radius of `mR` [m] */
function apart(p: Vec3, q: Vec3, mR: number): number {
  const a = Math.hypot(...p) || 1,
    b = Math.hypot(...q) || 1;
  return Math.hypot(p[0] / a - q[0] / b, p[1] / a - q[1] / b, p[2] / a - q[2] / b) * mR;
}

export class OffFramePatch<T> {
  /** the patch in place (null: none yet, or cleared) */
  patch: T | null = null;
  /** where and with which settings the last patch back was made */
  private at: Vec3 | null = null;
  private sig = "";
  /** the one in the making (its own object: an answer to one no longer awaited — cleared since — is dropped) */
  private asked: object | null = null;
  private back: Placed<T> | null = null;
  /** the camera at the last frame [m], when [ms], and its speed over the ground since the one before [m/ms] */
  private seen: Vec3 | null = null;
  private seenAt = 0;
  private speed = 0;
  /** the frame before the last one was asked (the last that could have asked it sooner) [ms], and how long the makings take to be in
   *  place from there: the longest of late, a tenth forgotten at each */
  private askedAt = 0;
  private took = 0;

  constructor(private readonly moveM: number) {}

  /** whether one is in the making */
  get pending(): boolean {
    return this.asked !== null;
  }

  /** Each frame: the patch come back since is put in place and returned (to upload), else null; another is asked if the one in place no
   *  longer stands for this camera (on the body's axes [m], a radius of `mR` [m]) and these settings. `now`: the wall's clock [ms]. */
  update(cam: Vec3, mR: number, sig: string, place: () => Promise<Placed<T>>, now = performance.now()): Placed<T> | null {
    const got = this.back;
    this.back = null;
    if (got) {
      this.patch = got.patch;
      this.took = Math.max(now - this.askedAt, 0.9 * this.took);
    }
    if (this.seen && now > this.seenAt) this.speed = apart(cam, this.seen, mR) / (now - this.seenAt);
    if (!this.asked && !this.stands(cam, mR, sig)) {
      this.askedAt = this.seen ? this.seenAt : now;
      this.ask([...cam], sig, place);
    }
    this.seen = [...cam];
    this.seenAt = now;
    return got;
  }

  /** Nothing in place any more; what is in the making is dropped when it comes. */
  clear(): void {
    this.patch = this.at = this.asked = this.back = this.seen = null;
    this.speed = 0;
  }

  private stands(cam: Vec3, mR: number, sig: string): boolean {
    if (!this.at || this.sig !== sig) return false;
    return apart(cam, this.at, mR) < this.moveM - Math.min(this.speed * this.took, AHEAD_MAX * this.moveM);
  }

  private ask(cam: Vec3, sig: string, place: () => Promise<Placed<T>>): void {
    const mine = {};
    this.asked = mine;
    const done = (got: Placed<T> | null) => {
      if (this.asked !== mine) return;
      this.asked = null;
      this.at = cam;
      this.sig = sig;
      this.back = got;
    };
    place().then(done, (err) => {
      // (not asked again from the same place each frame: from the next move)
      console.error("a patch could not be placed", err);
      done(null);
    });
  }
}
