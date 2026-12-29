// The Escape key's 2-level stack (Lot L0), its decision a table the listener executes (PLAN-VERIFICATION-REELLE V5):
//   1. Priority interceptors (onEscapePriority): cancel an active inner tool or key-rebind listener
//      BEFORE closing the enclosing screen/modal (fixes ControlsScreen, NetPanel PTT, MissionEditor).
//   2. Surface stack (onEscape): closes the FRONT surface and swallows the key — the highest layer, the latest opened among
//      equals (escapeFront): a window's layer is its z in the WindowManager (40..49, the one clicked on top), a surface without
//      element the modals' (50: the pause, the screens, the kit's modals), unless it says its own (the wheel's 40). Before V5 the
//      stack closed in opening order — a window behind the one clicked, a window opened under the pause before the pause.
//      If a text/search input inside a modal has focus and is NON-EMPTY, 1st Escape clears it (leaving
//      its own input handler in control); if already EMPTY (e.g. freshly opened Atlas), Escape blurs it
//      and closes the front surface cleanly.
//   3. Nothing open: the key goes on to the keymap, whose Escape opens the pause (input/keymap.ts "pause").
import { isTyping } from "../controller/util";
import { escapeLink } from "./wm/escape-link";

/** What a surface's Escape answers when it stopped something inside it and is still open — a pad's button awaited, a calibration, a
 *  bench running —: it keeps its place on the stack, the next Escape its own again. (Before 29 Dec 2026 it was taken off whatever it
 *  did: the next Escape opened the pause over the screen still open.) */
export const STAYS = "stays";
export type EscapeClose = () => void | typeof STAYS;

/** A surface on the Escape stack: its close; for a window of the WindowManager its element (its z is its layer); else its
 *  layer when it is not the modals'. */
interface EscapeEntry {
  close: EscapeClose;
  el?: Element;
  layer?: number;
}

/** style.css: --z-window (the WindowManager's band starts there), --z-modal (the modals, the pause, the screens) */
export const Z_WINDOW = 40;
export const Z_MODAL = 50;

/** An element's layer: the z the page stacks it by — its outermost positioned ancestor's under the body (computed: the CSS's
 *  and the WindowManager's alike) —; without a page (the unit explorer), its own inline z. V5c measured the real ones: the Lab
 *  at 4, the photo bar at 40, the windows 40..49, the telescope at 60 — registered without element, all counted 50. */
function zOf(el: Element): number {
  if (typeof document !== "undefined" && typeof getComputedStyle === "function") {
    let z: number | null = null;
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.position !== "static" && cs.zIndex !== "auto") z = Number(cs.zIndex);
    }
    if (z !== null && Number.isFinite(z)) return z;
  }
  return Number((el as HTMLElement).style?.zIndex) || Z_WINDOW;
}
const layerOf = (x: EscapeEntry) => (x.el ? zOf(x.el) : (x.layer ?? Z_MODAL));

/** The index of the front entry: the highest layer, the latest among equals (-1: none). */
function escapeFront(): number {
  let best = -1;
  for (let i = 0; i < stack.length; i++) if (best < 0 || layerOf(stack[i]!) >= layerOf(stack[best]!)) best = i;
  return best;
}
const closeFront = (): boolean => {
  const x = stack[escapeFront()];
  if (!x) return false;
  if (x.close() === STAYS) return true;
  // (closed: off the stack, if its close has not taken it off itself)
  const i = stack.lastIndexOf(x);
  if (i >= 0) stack.splice(i, 1);
  return true;
};

const priorityStack: (() => boolean)[] = [];
const stack: EscapeEntry[] = [];

/** Registers a high-priority Escape interceptor (returns true if it consumed Escape, e.g. cancelled a tool/rebind). */
export function onEscapePriority(cancel: () => boolean): () => void {
  priorityStack.push(cancel);
  return () => {
    const i = priorityStack.lastIndexOf(cancel);
    if (i >= 0) priorityStack.splice(i, 1);
  };
}

/**
 * Registers a surface's close on the Escape stack; returns its unregistering (call it on close). `el`: the surface's element —
 * a window of the WindowManager's (the one given to wm.attach), or any surface whose layer is not the modals' (the Lab, the
 * photo bar, the telescope): its real z is its layer; `layer`: a surface without element under the modals' layer.
 */
export function onEscape(close: EscapeClose, el?: Element, layer?: number): () => void {
  const entry: EscapeEntry = { close, el, layer };
  stack.push(entry);
  // (a window opened comes to the front of the WindowManager too: on top of the stack, it must be on top of the screen —
  //  V5: a window reopened by its button stayed behind the one last clicked, and Escape closed it first)
  if (el) escapeLink.windowOpened(el);
  return () => {
    const i = stack.lastIndexOf(entry);
    if (i >= 0) stack.splice(i, 1);
  };
}

/** Is a surface open that Escape would close? */
export const escapeOpen = () => stack.length > 0 || priorityStack.length > 0;

/** The stack as the verification reads it, in opening order: each entry's element (a window) or null, its layer, and whether
 *  it is the front one — the one Escape closes. */
export const escapeStack = () => {
  const f = escapeFront();
  return stack.map((x, i) => ({ el: x.el ?? null, layer: layerOf(x), front: i === f }));
};

/** What Escape meets: an interceptor that consumes it, the focused field, the stack's depth. */
export interface EscapeContext {
  /** an interceptor consumed it (asked last-registered first; asking is consuming) */
  intercepted: boolean;
  depth: number;
  /** the field with the keyboard: none; the OBC console or a captured cockpit screen (Escape is theirs); a text/search
   *  field, full or empty; another typing field (a select, a textarea) */
  typing: "none" | "console" | "text-full" | "text-empty" | "other";
}

/** What Escape does. */
export type EscapeOutcome = "intercepted" | "pass-to-pause" | "pass-to-field" | "clear-field" | "blur-and-close" | "close-front";

/** The rules, in order — the first whose `when` holds decides. Executed by the listener; read by the verification. */
export const ESCAPE_RULES: readonly { outcome: EscapeOutcome; when: (c: EscapeContext) => boolean; why: string }[] = [
  { outcome: "intercepted", when: (c) => c.intercepted, why: "an inner tool or a key rebinding cancelled first" },
  { outcome: "pass-to-pause", when: (c) => c.depth === 0, why: "nothing open: the keymap's Escape opens the pause" },
  { outcome: "pass-to-field", when: (c) => c.typing === "console" || c.typing === "other", why: "the field's own Escape" },
  { outcome: "clear-field", when: (c) => c.typing === "text-full", why: "a full search field cleared first" },
  { outcome: "blur-and-close", when: (c) => c.typing === "text-empty", why: "an empty field: left, its surface closed" },
  { outcome: "close-front", when: () => true, why: "the front surface closed" },
];

export const escapeOutcome = (c: EscapeContext): EscapeOutcome => ESCAPE_RULES.find((r) => r.when(c))!.outcome;

function typingOf(e: KeyboardEvent): EscapeContext["typing"] {
  if (!isTyping(e)) return "none";
  const t = e.target as HTMLElement | null;
  // (never intercepted inside the OBC console or a captured cockpit screen: Escape belongs to the PTY/vim)
  if (!t?.closest || t.closest('[data-testid="obc-console"]')) return "console";
  if (typeof HTMLInputElement !== "undefined" && t instanceof HTMLInputElement && (t.type === "search" || t.type === "text"))
    return t.value.length > 0 ? "text-full" : "text-empty";
  return "other";
}

/** One Escape, as the key does it: what it did. Exported for the verification (tests/verify/ui-escape.test.ts). */
export function escapeKey(e: KeyboardEvent): EscapeOutcome {
  let intercepted = false;
  for (let i = priorityStack.length - 1; i >= 0 && !intercepted; i--) intercepted = priorityStack[i]!();
  const outcome = escapeOutcome({ intercepted, depth: stack.length, typing: intercepted ? "none" : typingOf(e) });
  const swallow = () => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  switch (outcome) {
    case "intercepted":
      swallow();
      break;
    case "clear-field": {
      const t = e.target as HTMLInputElement;
      t.value = "";
      t.dispatchEvent(new Event("input", { bubbles: true }));
      swallow();
      break;
    }
    case "blur-and-close":
      (e.target as HTMLElement).blur();
      swallow();
      closeFront();
      break;
    case "close-front":
      swallow();
      closeFront();
      break;
  }
  return outcome;
}

addEventListener(
  "keydown",
  (e: KeyboardEvent) => {
    if (e.key === "Escape") escapeKey(e);
  },
  true,
);

// A slider, a checkbox or a colour clicked keeps the keyboard's focus: the arrows would then move it
// and the flight keys hesitate — handed back to the page once the pointer is released.
addEventListener("pointerup", (e: PointerEvent) => {
  const t = e.target as HTMLInputElement | null;
  if (t?.tagName === "INPUT" && /^(range|checkbox|radio|color)$/.test(t.type)) requestAnimationFrame(() => t.blur());
});

/** Closes the front surface on the Escape stack, as Escape would (TARS's interface tool): whether one was. */
export function closeTop(): boolean {
  return closeFront();
}
