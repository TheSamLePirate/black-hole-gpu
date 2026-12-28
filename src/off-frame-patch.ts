// A patch of things placed around the camera, made off the frame (the CPU worker — system/cpu-client.ts): asked again once the camera has
// moved `moveM` over the ground or a setting changed; the patch in place kept, and drawn, until the next one is back — no image without it,
// none held by its making. One in the making at a time: while the camera runs ahead, the next is asked from where it is by then, so
// nothing queues. An answer is taken by the frame (`update`), never between a pass and the next.
import type { Vec3 } from "./physics";

/** a patch made, and what it took [ms] */
export interface Placed<T> {
  patch: T;
  ms: number;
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

  constructor(private readonly moveM: number) {}

  /** whether one is in the making */
  get pending(): boolean {
    return this.asked !== null;
  }

  /** Each frame: the patch come back since is put in place and returned (to upload), else null; another is asked if the one in place no
   *  longer stands for this camera (on the body's axes [m], a radius of `mR` [m]) and these settings. */
  update(cam: Vec3, mR: number, sig: string, place: () => Promise<Placed<T>>): Placed<T> | null {
    const got = this.back;
    this.back = null;
    if (got) this.patch = got.patch;
    if (!this.asked && !this.stands(cam, mR, sig)) this.ask([...cam], sig, place);
    return got;
  }

  /** Nothing in place any more; what is in the making is dropped when it comes. */
  clear(): void {
    this.patch = this.at = this.asked = this.back = null;
  }

  private stands(cam: Vec3, mR: number, sig: string): boolean {
    if (!this.at || this.sig !== sig) return false;
    const a = Math.hypot(...cam) || 1,
      b = Math.hypot(...this.at) || 1;
    return Math.hypot(cam[0] / a - this.at[0] / b, cam[1] / a - this.at[1] / b, cam[2] / a - this.at[2] / b) * mR < this.moveM;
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
