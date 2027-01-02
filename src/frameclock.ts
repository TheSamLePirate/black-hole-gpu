// The flight's own clock for its caches and rhythms [ms]: it advances by the wall's time each frame of
// the loop — the same as performance.now() while playing — and by the step when the flight is stepped
// (__bh.step, the tests, a fixed-step loop). The flight's decisions that waited "100 ms" or "a second"
// on the wall then wait as long in the flight's time, however fast or slow the machine steps it: the
// same flight on every machine. (The interface's own animations keep the wall: ui/clock.ts.)

let now = typeof performance !== "undefined" ? performance.now() : 0;

/** the flight's clock now [ms] */
export const frameNow = () => now;

/** Puts it at a time [ms]: an explorer going back to a state it kept (tests/verify/snapshot.ts) — never the game's own doing. */
export function setFrameClock(ms: number) {
  now = ms;
}

/** A fade-in's share a frame on, `was` at `last`, over `length` ms: by the time gone by — a clock that steps back (a film takes the
 *  renderer's to this one, behind the page's) leaves it where it was, 0 … 1 whatever the clock does. */
export const fadedIn = (was: number, last: number, now: number, length: number) => Math.min(1, was + Math.max(0, now - last) / length);

/** Advances it (the loop: the wall's frame time; a step: its length) [ms]. */
export function advanceFrameClock(ms: number) {
  if (ms > 0 && Number.isFinite(ms)) now += ms;
}
