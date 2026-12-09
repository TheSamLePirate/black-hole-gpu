// The keyboard as the player sets it, for the input explorer (tests/verify/input-explore.test.ts): a key press made from a
// binding's key, the dispatch as main.ts does it in each context, the invariants INP-1…4 read on the real bindings, the
// alphabet of rebinds. No top-level await (docs/E2E.md §9).
import {
  customised,
  effectiveBindings,
  flightHeldCodes,
  freeCameraKeys,
  heldCode,
  type KeyRef,
  rebind,
  type Remappable,
  remappables,
  resetBindings,
} from "../../src/input/bindings";
import { BINDINGS, type KeyBind, matchKey } from "../../src/input/keymap";

/** A key press from a key as a binding holds it (QWERTY's letters: the code's letter, the letter's code). */
export function pressOf(k: KeyRef, shiftKey: boolean) {
  if (k.code) {
    const c = k.code;
    const key = /^Key[A-Z]$/.test(c) ? c.slice(3).toLowerCase() : /^Digit\d$/.test(c) ? c.slice(5) : c === "Space" ? " " : c;
    return { code: c, key, shiftKey };
  }
  const key = k.key!;
  const code = /^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key;
  return { code, key, shiftKey };
}

/** The binding of the keymap a remappable stands for. */
const BY_ID = new Map(BINDINGS.map((b) => [`${b.layer}:${b.do}:${b.arg ?? ""}:${b.code?.[0] ?? b.key?.[0] ?? ""}`, b]));
const bindOf = (r: Remappable): KeyBind | undefined => BY_ID.get(r.id);

/** The key dispatched as main.ts does it, in a context (`list`: the bindings as set, read once per check). */
function dispatch(e: ReturnType<typeof pressOf>, ctx: "fly" | "free" | "foot", list = effectiveBindings()): KeyBind | undefined {
  const camKey = e.code in freeCameraKeys();
  return ctx === "fly"
    ? matchKey(e, true, camKey, list, false)
    : ctx === "foot"
      ? matchKey(e, false, camKey, list, true)
      : matchKey(e, false, camKey, list, false);
}
const same = (a: KeyBind | undefined, b: KeyBind) => !!a && a.layer === b.layer && a.do === b.do && (a.arg ?? "") === (b.arg ?? "");

/** Where a binding of a layer is used: the contexts the player presses it in. */
const ctxsOf = (b: KeyBind): ("fly" | "free" | "foot")[] =>
  b.layer === "flight" ? ["fly"] : b.layer === "character" ? ["foot"] : b.layer === "scene" ? ["free"] : ["fly", "free"];

/** The invariants now (`rs`, `list`: the player's bindings and the keymap as set — a witness hands its own). */
export function check(rs: Remappable[] = remappables(), list: KeyBind[] = effectiveBindings()): { id: string; why: string }[] {
  const v: { id: string; why: string }[] = [];
  // INP-1: within a context, one key for one of the player's bindings — grouped by physical key (a letter and its code are one,
  // judged here on QWERTY's letters, apart from bindings.ts physicalOf)
  const byKey = new Map<string, Remappable[]>();
  for (const r of rs) {
    const k = pressOf(r.now, false).code;
    byKey.set(k, [...(byKey.get(k) ?? []), r]);
  }
  for (const group of byKey.values())
    for (let i = 0; i < group.length; i++)
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i]!;
        const b = group[j]!;
        const meet = a.shift === undefined || b.shift === undefined || a.shift === b.shift;
        // (one action on two keys is not two actions on one: toggleUi's h and ⇧H)
        const oneAction = a.id.split(":").slice(1, 3).join(":") === b.id.split(":").slice(1, 3).join(":");
        if (oneAction) continue;
        const layers = [a.id.split(":")[0], b.id.split(":")[0]].sort().join("+");
        if (meet && a.ctx.some((c) => b.ctx.includes(c)) && layers !== "character+time")
          v.push({ id: "INP-1:ONE-KEY", why: `${a.id} and ${b.id} both on ${a.now.code ?? a.now.key}` });
      }
  // INP-2: each binding reached by its key now, in its contexts
  for (const r of rs) {
    if (r.id.startsWith("held:")) continue;
    const b = bindOf(r);
    if (!b) continue;
    for (const ctx of ctxsOf(b)) {
      // (a ground binding — the scene's on a ground — is not one of flight; the character's ground-only too)
      if (b.ground && ctx === "fly") continue;
      const got = dispatch(pressOf(r.now, b.shift === true), ctx, list);
      if (!same(got, b))
        v.push({
          id: "INP-2:REACHED",
          why: `${r.id} on ${r.now.code ?? r.now.key} (${ctx}) dispatches ${got ? `${got.layer}:${got.do}` : "nothing"}`,
        });
    }
  }
  // INP-3: a key held to fly triggers no flight action
  for (const code of flightHeldCodes()) {
    const got = dispatch(pressOf({ code }, false), "fly", list);
    // (the keymap's own row of the held keys — do "held" — is the key held itself)
    if (got?.layer === "flight" && got.do !== "held")
      v.push({ id: "INP-3:HELD-ONLY", why: `${code}, held to fly, also does flight:${got.do}` });
  }
  // INP-4: the free camera's map is the held keys now
  const cam = freeCameraKeys();
  for (const a of ["camForward", "camBack", "camLeft", "camRight", "camUp", "camDown", "camRollLeft", "camRollRight"] as const)
    if (!(heldCode(a) in cam)) v.push({ id: "INP-4:CAMERA-KEYS", why: `${a} on ${heldCode(a)}, not in the free camera's map` });
  if (Object.keys(cam).length !== 8) v.push({ id: "INP-4:CAMERA-KEYS", why: `the free camera's map has ${Object.keys(cam).length} keys` });
  return v;
}

/** The bindings moved: a few of each kind (their ids from the real keymap — the first ones of each group). */
export function alphabet(perGroup: number, keys: KeyRef[]) {
  const rs = remappables();
  const ids: string[] = [];
  for (const g of ["fly-held", "free", "fly", "scene", "time", "system"] as const)
    ids.push(
      ...rs
        .filter((r) => r.group === g)
        .slice(0, perGroup)
        .map((r) => r.id),
    );
  const acts = ids.flatMap((id) =>
    keys
      .filter((k) => !(id.startsWith("held:") && !k.code))
      .map((k) => ({ id: `${id}→${k.code ?? k.key}`, run: () => void rebind(id, k) })),
  );
  return [...acts, { id: "reset", run: () => resetBindings() }];
}

/** The keys tried: each group's defaults (they swap), and the ones only the system holds. */
export const KEYS: KeyRef[] = [
  { code: "KeyW" },
  { code: "KeyT" },
  { code: "KeyV" },
  { code: "KeyE" },
  { code: "Escape" },
  { code: "Tab" },
  { code: "Space" },
  { code: "Backspace" },
  { key: "p" },
  { key: "h" },
];

export const state = () =>
  JSON.stringify(
    remappables()
      .filter((r) => r.now.code !== r.def.code || r.now.key !== r.def.key)
      .map((r) => [r.id, r.now]),
  );

export const spec = (depth: number, perGroup: number) => ({
  setup: () => {
    resetBindings();
    return {};
  },
  actions: alphabet(perGroup, KEYS),
  key: () => state(),
  check: (_w: unknown, action: string) => {
    const v = check();
    // INP-5: reset leaves the keymap's own keys
    if (action.replace(/:settled$/, "") === "reset") {
      if (customised()) v.push({ id: "INP-5:RESET", why: "a key still customised after reset" });
      if (JSON.stringify(effectiveBindings()) !== JSON.stringify(BINDINGS))
        v.push({ id: "INP-5:RESET", why: "the bindings differ from the keymap's after reset" });
    }
    return v;
  },
  settle: () => {},
  depth,
});
