// A measure of speed needs the whole Mac, and the lock only keeps windows away: compilers and test suites of the other sessions made its
// figures wrong, or kept it from ever starting (1 Jan 2027: every session asked by message to stay still, 18 min). The repository's own heavy
// tools look here before they start: while a `lab-run --calm` holds the Mac, they wait. Nothing under way is ended; a CI machine has no lock.
import { type Holder, holder, inside, spoil } from "./chrome-lock";

/**
 * Returns once no measure holds this Mac; `what` is the one that waits, as it says it. What the measure itself starts goes through.
 * KERR_NOT_CALM=1: does not wait — said aloud: that measure is to be thrown away.
 */
export async function afterMeasure(
  what: string,
  o: { now?: () => Holder | null; mine?: () => boolean; sleep?: (ms: number) => Promise<unknown>; say?: (s: string) => void } = {},
): Promise<void> {
  const { now = holder, mine = inside, sleep = Bun.sleep, say = console.error } = o;
  let said = -1;
  for (let s = 0; ; s += 2) {
    const h = now();
    if (!h?.calm || mine()) return;
    const held = `« ${h.label} » measures on this Mac, since ${Math.round((Date.now() - h.since) / 60_000)} min`;
    if (process.env.KERR_NOT_CALM === "1") {
      spoil(what);
      say(`${what}: ${held} — started all the same (KERR_NOT_CALM=1): its figures are worth nothing now, tell its session`);
      return;
    }
    if (said < 0 || s - said >= 60) {
      said = s;
      say(`${what}: waiting — ${held}`);
    }
    await sleep(2000);
  }
}
