// Who lost the GPU device: the page itself, or the browser (PLAN-REGLAGES-MACHINES §0 ter, 9 Dec 2026).
//
// WebGPU gives a lost device a reason, "destroyed" or "unknown". The renderer used to read "destroyed" as its own
// release (the page going away) and skip the recovery. But Safari (iOS 27.2, the iPad M1) reports a real loss — the
// GPU process reset under the page — with "destroyed" and no message: the game then ran on a dead device, its image
// frozen, its top bar see-through, never recovering. The reason does not say who destroyed the device; only the page
// knows what it did. So the page marks each device it destroys on purpose, and every other loss is a real one,
// whatever the browser calls it.

import { store } from "./util/storage";

/** Why a device the page holds stopped: its own release, a test's simulated loss, or a loss it did not ask for. */
export type LossKind = "released" | "simulated" | "lost";
/** What the page meant when it destroyed a device itself. */
export type LossIntent = "released" | "simulated";

const intents = new WeakMap<object, LossIntent>();

/** The page destroys this device on purpose (the page going away, a start abandoned): not to be recovered. */
export function markReleased(device: object) {
  if (!intents.has(device)) intents.set(device, "released");
}
/** A test destroys this device to see the recovery (`__bh.gpu.lose()`): told and recovered as a real loss. */
export function markSimulated(device: object) {
  intents.set(device, "simulated");
}

/** The loss's kind from what the page meant (if anything) — never from the browser's reason. */
export function classifyLoss(intent: LossIntent | undefined, _reason: string): LossKind {
  return intent ?? "lost";
}
/** The loss's kind of this device, from the marks the page left on it. */
export function lossKind(device: object, reason: string): LossKind {
  return classifyLoss(intents.get(device), reason);
}
/** A loss the game recovers from (a new device, the flight going on): every one but its own release. */
export const recovers = (kind: LossKind) => kind !== "released";

/**
 * A real loss remembered past the page's reload, a day: a start that then finds the processor in the card's place is a browser that lost
 * the card, not a machine that never had one (ui/startfail.ts — Chrome on Linux after three losses, 30 Dec 2026).
 */
const LOST_AT = "kerr.gpu-lost-at";
const LOST_KEPT_MS = 24 * 3600_000;
export const rememberLoss = (now = Date.now()) => store.setJSON(LOST_AT, now);
export const lostLately = (now = Date.now()): boolean => {
  const at = store.getJSON<unknown>(LOST_AT, null);
  return typeof at === "number" && now >= at && now - at < LOST_KEPT_MS;
};

/**
 * The last way back, when no new device can be made in the page — Safari after a real loss gives the page no adapter
 * any more (the iPad, 9 Dec 2026: none in 8 s; on a healthy page it gives them at once, even beside a live device): the
 * page reloaded with `#resume=1`, the flight saved at the loss resumed at once, no title. At most RELOADS_MAX such
 * reloads in RELOADS_WINDOW_MS — past that, a device that keeps failing: the reload offered, not forced (no loop).
 */
export const RELOADS_MAX = 2;
export const RELOADS_WINDOW_MS = 5 * 60_000;
export const RESUME_HASH = "resume=1";
/** Whether one more recovering reload may happen now, given the times of the earlier ones [ms since the epoch]. */
export function reloadAllowed(earlier: readonly number[], now: number): boolean {
  return earlier.filter((t) => now - t < RELOADS_WINDOW_MS).length < RELOADS_MAX;
}

/** The waits before each new ask for an adapter [ms] (~8 s in all): Safari (the iPad, 9 Dec 2026) gave none at once after a
 *  loss — the recovery gave up on « No WebGPU adapter found » though the GPU came back. */
export const ADAPTER_WAITS = [250, 500, 1000, 2000, 4000] as const;

/**
 * An adapter asked again until one comes (`ask(k)`: the k-th try, 0 first — the last ones may ask with fewer
 * preferences), waiting `waits[k]` before the try k + 1; null when none came. `said(k, ms)`: each new try, for the
 * diagnostic.
 */
export async function adapterPatiently<A>(
  ask: (k: number) => Promise<A | null>,
  waits: readonly number[] = ADAPTER_WAITS,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  said: (k: number, ms: number) => void = () => {},
): Promise<A | null> {
  for (let k = 0; ; k++) {
    const a = await ask(k).catch(() => null);
    if (a) return a;
    if (k >= waits.length) return null;
    said(k, waits[k]!);
    await sleep(waits[k]!);
  }
}
