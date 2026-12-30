// Whether the water may run ahead (vendor/overclock water.js runAhead: its last seconds worked out at once, 0.9 s of kerr-mini's card) for the eye that
// comes to it. Thrown elsewhere, the eye must meet water that has been running. Carried along — an aircraft — it must not: the image that ran ahead takes
// a second, the eye is a hundred metres on, that looks like another leap, and it runs ahead again, once a second, for good (off Bormes, 30 Dec 2026). What
// it flies over goes on as it comes; the water runs ahead once, when the eye is slow again. The time is the watch's: the near sea's own clock goes on by a
// tenth of a second an image at most, and an image of 0.95 s at 110 m/s passed for a leap at 1 040 (Edmunds, the same day).

/** faster than this it is carried [m/s]; it stays so until it is slower than that; at this and over it was thrown */
const BORNE = 15,
  STAYS = 8,
  THROWN = 1000;
/** it has stopped once it has been slow for so long: one image that brings no movement does not stop an aircraft [s] */
const STOPPED = 0.3;
/** an image longer than this tells no speed [s] */
const LOST = 5;

export class Carried {
  private last: readonly [number, number] | null = null;
  private at = 0;
  private slow = 0;
  /** seen carried, not only unknown as at the first image */
  private borne = false;
  private carried = false;
  private owes = false;
  /** An image, the eye there [m], at that time [ms]. True: the water owes what it did not run ahead, and may now. */
  step(eye: readonly [number, number], now: number): boolean {
    const past = this.last ? (now - this.at) / 1000 : 0,
      // (the image after some that brought no movement brings theirs too)
      since = past + (this.borne ? this.slow : 0),
      pace = this.last && past > 0 && past < LOST ? Math.hypot(eye[0] - this.last[0], eye[1] - this.last[1]) / since : 0;
    if (pace > (this.borne ? STAYS : BORNE) && pace < THROWN) {
      this.carried = this.borne = true;
      this.slow = 0;
    }
    // (at the first image nobody knows: the second one says)
    else if (!this.last) this.carried = true;
    else {
      this.slow += past;
      if (!this.borne || this.slow > STOPPED || pace >= THROWN) this.carried = this.borne = false;
    }
    this.last = [eye[0], eye[1]];
    this.at = now;
    const due = this.owes && !this.carried;
    if (due) this.owes = false;
    return due;
  }
  /** The water would run ahead now: whether it does. If not, it owes it. */
  asks(): boolean {
    if (this.carried) this.owes = true;
    return !this.carried;
  }
}
