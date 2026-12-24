// The small lights over the view, moved with the game's images (24 Dec 2026). A CSS animation runs at the screen's rate: over the view,
// it has the whole page put together again at each refresh — 120 a second —, while a hot machine draws 40 images. In flight data always
// comes in: the network's light and the loading dots cost 2.4 images a second (M1 Max, hot, Nice: 38.1 → 40.5, eleven pairs of eleven).
// Here the same animations are held (paused) and their clock moved on the loop's turns that drew an image: the browser computes the
// same curves, at the times that are shown. With no image drawn (a still world), a step every IDLE_MS keeps them alive.

/** what is used of a Web Animation */
export type HeldAnimation = Pick<Animation, "pause" | "cancel" | "currentTime">;

export class ImagePaced {
  static readonly IDLE_MS = 100;
  /** the loading dots' period [ms] (style.css data-pulse) */
  static readonly PULSE_MS = 1200;
  private lit: { anim: HeldAnimation; ms: number; from: number | null } | null = null;
  private last = -Infinity;
  /** the loading dots' clock [ms into their period], asked while they show; null: none shown */
  pulse: ((ms: number) => void) | null = null;

  /** One flash of `ms`, from the next image on; the one before it, if any, ends. */
  flash(anim: HeldAnimation, ms: number) {
    anim.pause();
    this.lit?.anim.cancel();
    this.lit = { anim, ms, from: null };
  }

  /** The loop's turn: `now` [ms], `drawn` whether it sent an image. */
  step(now: number, drawn: boolean) {
    if (!drawn && now - this.last < ImagePaced.IDLE_MS) return;
    this.last = now;
    this.pulse?.(now % ImagePaced.PULSE_MS);
    const f = this.lit;
    if (!f) return;
    f.from ??= now;
    if (now - f.from < f.ms) f.anim.currentTime = now - f.from;
    else {
      f.anim.cancel();
      this.lit = null;
    }
  }
}

/** The page's one: stepped by main.ts. */
export const imagePaced = new ImagePaced();
