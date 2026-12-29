// The pointer over a menu's item: only when it came there by moving. A page that opens under a still pointer — the one that just
// clicked — sends the item now under it the same event: the page then showed that item's words and picture, while the keyboard's focus
// was on another (settings e2e, 29 Dec 2026).

let at = { x: Number.NaN, y: Number.NaN };
let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  const note = (e: PointerEvent) => void (at = { x: e.clientX, y: e.clientY });
  for (const type of ["pointermove", "pointerdown", "pointerup"] as const) addEventListener(type, note, { capture: true, passive: true });
}

/** `fn` when the pointer comes over `el` by its own move (the event of the arrival comes before the move's: the place noted is the one
 *  it left). */
export function onHover(el: HTMLElement, fn: () => void) {
  watch();
  el.addEventListener("pointerenter", (e) => {
    if (e.clientX === at.x && e.clientY === at.y) return;
    fn();
  });
}
