// The Escape key's 2-level stack (Lot L0):
//   1. Priority interceptors (onEscapePriority): cancel an active inner tool or key-rebind listener
//      BEFORE closing the enclosing screen/modal (fixes ControlsScreen, NetPanel PTT, MissionEditor).
//   2. Surface stack (onEscape): closes the topmost open surface and swallows the key.
//      If a text/search input inside a modal has focus and is NON-EMPTY, 1st Escape clears it (leaving
//      its own input handler in control); if already EMPTY (e.g. freshly opened Atlas), Escape blurs it
//      and closes the topmost surface cleanly!
import { isTyping } from "../controls";

const priorityStack: (() => boolean)[] = [];
const stack: (() => void)[] = [];

/** Registers a high-priority Escape interceptor (returns true if it consumed Escape, e.g. cancelled a tool/rebind). */
export function onEscapePriority(cancel: () => boolean): () => void {
  priorityStack.push(cancel);
  return () => {
    const i = priorityStack.lastIndexOf(cancel);
    if (i >= 0) priorityStack.splice(i, 1);
  };
}

/** Registers a surface's close on the Escape stack; returns its unregistering (call it on close). */
export function onEscape(close: () => void): () => void {
  stack.push(close);
  return () => {
    const i = stack.lastIndexOf(close);
    if (i >= 0) stack.splice(i, 1);
  };
}

/** Is a surface open that Escape would close? */
export const escapeOpen = () => stack.length > 0 || priorityStack.length > 0;

addEventListener(
  "keydown",
  (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;

    // Level 1: priority interceptors (inner tools / rebind listeners) run even before closing the surface.
    for (let i = priorityStack.length - 1; i >= 0; i--) {
      if (priorityStack[i]!()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
    }

    if (!stack.length) return;

    // Level 2: if typing inside a text/search input, let non-empty inputs clear first;
    // an EMPTY search/text input (like freshly opened Atlas) blurs and closes the topmost surface.
    if (isTyping(e)) {
      const t = e.target as HTMLElement | null;
      // Never intercept Escape inside OBC console or 3D captured cockpit screen (Esc belongs to PTY/vim).
      if (t?.closest('[data-testid="obc-console"]')) return;
      if (t instanceof HTMLInputElement && (t.type === "search" || t.type === "text")) {
        if (t.value.length > 0) {
          t.value = "";
          t.dispatchEvent(new Event("input", { bubbles: true }));
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        t.blur();
      } else {
        return;
      }
    }

    e.preventDefault();
    e.stopImmediatePropagation();
    stack.pop()!();
  },
  true,
);

// A slider, a checkbox or a colour clicked keeps the keyboard's focus: the arrows would then move it
// and the flight keys hesitate — handed back to the page once the pointer is released.
addEventListener("pointerup", (e: PointerEvent) => {
  const t = e.target as HTMLInputElement | null;
  if (t?.tagName === "INPUT" && /^(range|checkbox|radio|color)$/.test(t.type)) requestAnimationFrame(() => t.blur());
});

/** Closes the topmost surface on the Escape stack, as Escape would (TARS's interface tool): whether one was. */
export function closeTop(): boolean {
  const close = stack.pop();
  close?.();
  return !!close;
}
