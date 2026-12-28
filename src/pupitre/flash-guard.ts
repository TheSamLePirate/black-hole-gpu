// Never more than three flashes a second on a light, whatever is asked (photosensitivity: WCAG 2.2, 2.3.1 — a flash is a pair of opposed
// changes): the last thing before the board, so no page, no noisy figure, no future drawing can do otherwise. Pure.
import { LEDS, type Ring } from "./protocol";

/** a change smaller than this is not one (a tenth of the range) */
export const FLASH_STEP = 26;
const PER_SECOND = 6;

export class FlashGuard {
  private shown = new Uint8Array(LEDS * 3);
  private ext = new Uint8Array(LEDS * 3);
  private dir = new Int8Array(LEDS * 3);
  /** when each light turned back, the last second's */
  private turns: number[][] = Array.from({ length: LEDS }, () => []);

  pass(want: Ring, now: number): Ring {
    for (let i = 0; i < LEDS; i++) {
      const T = this.turns[i]!;
      while (T.length && now - T[0]! > 1000) T.shift();
      const back = [0, 1, 2].some((k) => {
        const c = i * 3 + k;
        return this.dir[c]! * (this.ext[c]! - want[c]!) >= FLASH_STEP;
      });
      if (back) {
        // (one turn too many: the light stays as it is)
        if (T.length >= PER_SECOND) continue;
        T.push(now);
      }
      for (let c = i * 3; c < i * 3 + 3; c++) {
        const w = want[c]!;
        if (this.dir[c] === 0) {
          if (Math.abs(w - this.ext[c]!) >= FLASH_STEP) {
            this.dir[c] = Math.sign(w - this.ext[c]!);
            this.ext[c] = w;
          }
        } else if (this.dir[c]! * (this.ext[c]! - w) >= FLASH_STEP) {
          this.dir[c] = -this.dir[c]!;
          this.ext[c] = w;
        } else if (this.dir[c]! * (w - this.ext[c]!) > 0) this.ext[c] = w;
        this.shown[c] = w;
      }
    }
    return this.shown.slice();
  }
}
