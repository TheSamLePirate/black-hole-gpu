// Who lost the GPU device: the page itself, or the browser (PLAN-REGLAGES-MACHINES §0 ter, 9 Dec 2026).
//
// WebGPU gives a lost device a reason, "destroyed" or "unknown". The renderer used to read "destroyed" as its own
// release (the page going away) and skip the recovery. But Safari (iOS 27.2, the iPad M1) reports a real loss — the
// GPU process reset under the page — with "destroyed" and no message: the game then ran on a dead device, its image
// frozen, its top bar see-through, never recovering. The reason does not say who destroyed the device; only the page
// knows what it did. So the page marks each device it destroys on purpose, and every other loss is a real one,
// whatever the browser calls it.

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
