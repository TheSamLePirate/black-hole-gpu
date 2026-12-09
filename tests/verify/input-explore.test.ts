// The keys as the player sets them, explored on the REAL code (the proofs' map, 9 Dec 2026 — src/input had no explorer): the
// controls screen's rebinding (input/bindings.ts rebind: a key taken from another binding of the same context swaps with it),
// its reset, every sequence up to the depth, over a few bindings of each kind (held flight keys, the free camera's, flight
// actions, the scene's, the time's, the system's) and the keys that make trouble (one another's, Escape, Tab, Space, Backspace,
// a letter of each kind). After each step the keyboard is dispatched as main.ts does it (input/keymap.ts matchKey, the
// bindings as set, in each context: flying, the free camera, on foot). Judged:
//   INP-1  one key, one action: within a context, no two of the player's bindings share a key (and Shift) — but the one
//          override the keymap declares: on foot the character's keys win over the time's (Space jumps, not the pause);
//   INP-2  every binding the player can set is reached by its key now, in its context — never shadowed by a binding the
//          player cannot move (the pause's Escape, the arrows) or by a layer matched before it;
//   INP-3  a key held to fly (pitch, yaw, roll, throttle…) triggers no flight action as well;
//   INP-4  the free camera's keys are the held keys now (its map rebuilt when a key moves);
//   INP-5  « reset » leaves the keymap's own keys, nothing customised.
import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { effectiveBindings, layout, physicalOf, rebind, remappables, resetBindings } from "../../src/input/bindings";
import { store } from "../../src/util/storage";
import { explore } from "./explorer";
import { check, spec } from "./input-world";

setDefaultTimeout(120_000);
afterAll(() => resetBindings());

describe("the keys as the player sets them, explored on the real bindings and dispatch", () => {
  test("the keymap's own keys: every binding reached, one key one action", () => {
    resetBindings();
    expect(check()).toEqual([]);
  });

  test("every sequence of rebinds and resets: one key one action, every binding reached, the held keys and the camera's", () => {
    const r = explore(spec(2, 2));
    const causes = [...new Set(r.counterexamples.map((c) => `${c.invariant}: ${c.why}`))];
    console.log(`  ${r.states} states, ${r.transitions} transitions, ${r.ms} ms; ${causes.length} cause(s)`);
    for (const c of causes.slice(0, 30)) console.log(`  ${c}`);
    expect(r.thrown).toEqual([]);
    expect(causes).toEqual([]);
  });

  // (rule 3: the checks see what they look for — the defects the explorer found on 9 Dec 2026, put back by hand — and stay quiet
  // on the keymap's own keys)
  test("witness INP-1: two of the player's bindings on one physical key — a letter and its code — are seen", () => {
    resetBindings();
    const rs = remappables();
    const flaps = rs.find((r) => r.id === "flight:flaps::KeyP")!;
    const full = rs.find((r) => r.id === "flight:throttleFull::KeyZ")!;
    // (throttleFull given « p » by letter while flaps holds KeyP: the old swap's blind spot)
    const injected = rs.map((r) => (r === full ? { ...r, now: { key: "p" } } : r));
    expect(check(injected).map((x) => x.id)).toContain("INP-1:ONE-KEY");
    expect(flaps).toBeDefined();
  });

  test("witness INP-2: a binding the player cannot move, on a moved one's key, shadows it", () => {
    resetBindings();
    const rs = remappables();
    const sas = rs.find((r) => r.id === "flight:sas::KeyT")!;
    // (the held keys' row kept on T: the defect of the held rows left on their default keys)
    const list = [{ layer: "flight" as const, do: "held" as const, code: ["KeyT"] }, ...effectiveBindings()];
    expect(check(rs, list).map((x) => x.why)).toContain(`${sas.id} on KeyT (fly) dispatches flight:held`);
  });

  test("witness INP-3 and the negative: a held key that also fires a flight action is seen; the keymap's own keys are clean", () => {
    resetBindings();
    const list = [{ layer: "flight" as const, do: "sas" as const, code: ["KeyW"] }, ...effectiveBindings()];
    expect(check(remappables(), list).map((x) => x.id)).toContain("INP-3:HELD-ONLY");
    expect(check()).toEqual([]);
  });

  test("the refusals: a key reserved, a key two bindings hold, a swap onto a twin's key — nothing changed", () => {
    resetBindings();
    const r1 = rebind("flight:sas::KeyT", { code: "Escape" });
    expect(r1.refused?.en).toContain("key reserved");
    // (Space: the pause in every mode and the jump on foot — two holders for a binding of both contexts)
    const r2 = rebind("system:quickSave::F5", { code: "Space" });
    expect(r2.refused === null ? check() : r2.refused?.en).toEqual(r2.refused === null ? [] : expect.stringContaining("key taken by"));
    // (the free camera's Forward on T, where journey and ⇧T stand-on are: two holders)
    const r3 = rebind("held:camForward", { code: "KeyT" });
    expect(r3.refused?.en).toContain("key taken by");
    expect(check()).toEqual([]);
    // (a binding that does not exist: refused, said)
    expect(rebind("flight:nothing::KeyZ", { code: "KeyP" }).refused?.en).toBe("unknown command");
    resetBindings();
  });

  // (the mutation bench's input domain, 9 Dec 2026: a swap turned into a refusal, the store never written, a keyboard's own
  // letters ignored — each left the explorer's runs whole; these see them)
  test("the swaps: both bindings moved and kept in the store", () => {
    // (the browser's storage, as a page has it: bun test has none — the store's writes fail silently there)
    const had = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const mem = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => void mem.set(k, v),
        removeItem: (k: string) => void mem.delete(k),
      },
    });
    try {
      swapOnce();
    } finally {
      if (had) Object.defineProperty(globalThis, "localStorage", had);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  function swapOnce() {
    resetBindings();
    const flight = remappables().filter((r) => r.id.startsWith("flight:") && r.now.code);
    let done = false;
    for (const a of flight) {
      for (const b of flight) {
        if (a === b || physicalOf(a.now) === physicalOf(b.now)) continue;
        const was = { a: physicalOf(a.now), b: physicalOf(b.now) };
        const r = rebind(a.id, b.now);
        if (r.refused) continue;
        expect(r.swapped).not.toBeNull();
        const now = new Map(remappables().map((x) => [x.id, physicalOf(x.now)]));
        expect([now.get(a.id), now.get(b.id)]).toEqual([was.b, was.a]);
        const stored = store.getJSON<Record<string, { code?: string; key?: string }>>("kerr.bindings", {});
        expect(physicalOf(stored[a.id] ?? {})).toBe(was.b);
        expect(check()).toEqual([]);
        done = true;
        break;
      }
      if (done) break;
    }
    expect(done).toBe(true);
    resetBindings();
  }

  test("an AZERTY keyboard's letter is its physical key (the browser's layout map)", () => {
    // (AZERTY: the key the keyboard types « a » with is KeyQ — the browser's layout map —, QWERTY's KeyA without it)
    expect(physicalOf({ key: "a" })).toBe("KeyA");
    layout.set("KeyQ", "A");
    layout.set("KeyA", "Q");
    try {
      expect(physicalOf({ key: "a" })).toBe("KeyQ");
    } finally {
      layout.clear();
    }
  });
});
