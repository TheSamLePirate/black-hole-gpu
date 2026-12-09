import { describe, expect, test } from "bun:test";
import {
  ADAPTER_WAITS,
  adapterPatiently,
  classifyLoss,
  type LossKind,
  lossKind,
  markReleased,
  markSimulated,
  RELOADS_WINDOW_MS,
  recovers,
  reloadAllowed,
} from "../src/gpu-loss";

// Who lost the GPU device (src/gpu-loss.ts, PLAN-REGLAGES-MACHINES §0 ter): the page's marks decide, never the
// browser's reason. Safari (iOS 27.2) reports a real loss as "destroyed" with no message; the old rule read that as
// the page's own release and never recovered — the iPad's frozen image of 9 Dec 2026.

/** The rule before 9 Dec 2026 (renderer.ts), kept here as the witness the new one must beat. */
const oldRule = (simulated: boolean, reason: string): LossKind => (simulated ? "simulated" : reason === "destroyed" ? "released" : "lost");

describe("a GPU device's loss", () => {
  test("a loss the page did not ask for is recovered, whatever the browser's reason (positive witness: Safari)", () => {
    for (const reason of ["destroyed", "unknown", ""]) {
      expect(classifyLoss(undefined, reason)).toBe("lost");
      expect(recovers(classifyLoss(undefined, reason))).toBe(true);
    }
    // (the old rule fails exactly the iPad's case: it would leave the game on the dead device)
    expect(recovers(oldRule(false, "destroyed"))).toBe(false);
  });

  test("the page's own release is never recovered (negative witness: the page going away)", () => {
    for (const reason of ["destroyed", "unknown"]) {
      expect(classifyLoss("released", reason)).toBe("released");
      expect(recovers(classifyLoss("released", reason))).toBe(false);
    }
  });

  test("a simulated loss is told and recovered as a real one", () => {
    expect(classifyLoss("simulated", "destroyed")).toBe("simulated");
    expect(recovers("simulated")).toBe(true);
  });

  test("the marks are per device: one released, another lost by the browser", () => {
    const page = {};
    const other = {};
    const test = {};
    markReleased(page);
    markSimulated(test);
    expect(lossKind(page, "destroyed")).toBe("released");
    expect(lossKind(other, "destroyed")).toBe("lost");
    expect(lossKind(test, "destroyed")).toBe("simulated");
  });

  test("a simulated loss stays simulated when the page releases it afterwards", () => {
    const d = {};
    markSimulated(d);
    markReleased(d);
    expect(lossKind(d, "destroyed")).toBe("simulated");
  });
});

describe("an adapter asked again after a loss (Safari gave none at once — the iPad, 9 Dec 2026)", () => {
  const noSleep = async () => {};
  test("none at first, one at the third try: it is taken, two waits said", async () => {
    const said: number[] = [];
    const a = await adapterPatiently(
      async (k) => (k >= 2 ? "adapter" : null),
      ADAPTER_WAITS,
      noSleep,
      (_k, ms) => said.push(ms),
    );
    expect(a).toBe("adapter");
    expect(said).toEqual([250, 500]);
  });
  test("never one: null after every wait (negative witness), a throw counted as none", async () => {
    let asks = 0;
    const a = await adapterPatiently(
      async () => {
        asks++;
        throw new Error("GPU process restarting");
      },
      ADAPTER_WAITS,
      noSleep,
    );
    expect(a).toBeNull();
    expect(asks).toBe(ADAPTER_WAITS.length + 1);
  });
  test("one at once: no wait", async () => {
    const said: number[] = [];
    expect(
      await adapterPatiently(
        async () => 1,
        ADAPTER_WAITS,
        noSleep,
        (_k, ms) => said.push(ms),
      ),
    ).toBe(1);
    expect(said).toEqual([]);
  });
});

describe("the reload on the saved flight, when no device can be made in the page (Safari after a real loss)", () => {
  const now = 10_000_000;
  test("the first two in five minutes allowed, the third refused (no loop)", () => {
    expect(reloadAllowed([], now)).toBe(true);
    expect(reloadAllowed([now - 60_000], now)).toBe(true);
    expect(reloadAllowed([now - 60_000, now - 30_000], now)).toBe(false);
  });
  test("an old reload no longer counts", () => {
    expect(reloadAllowed([now - RELOADS_WINDOW_MS - 1, now - 30_000], now)).toBe(true);
  });
});
