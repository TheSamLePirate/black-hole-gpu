// A finger on the console's controls (docs/CREW.md): one press is one order, whatever the page does meanwhile. Two faults of a slow page,
// seen by the e2e on kerr-mini (28 Dec 2026, there since CK2 and CK3): the panel drawn again between the finger down and up — the button
// under it replaced, its click never given: the ECAM's « AGENT 1 » lost while its countdown changed the list —, and a held button's repeat
// due while the page was blocked — run before the release was read: three notches of the FCU's altitude made four.

type Timers = {
  now(): number;
  after(f: () => void, ms: number): unknown;
  drop(t: unknown): void;
};
const PAGE: Timers = {
  now: () => performance.now(),
  after: (f, ms) => setTimeout(f, ms),
  drop: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
};

/** a held button's: its first repeat, the next ones, how late one may come [ms] */
export const REPEAT = { first: 400, next: 140, late: 90 };

/** A button that steps when pressed, then again and again while held (`n`: 0 the press, 1… the repeats). A repeat that comes late — the
 *  page was blocked — first lets what waits be read: the release may be there. */
export function stepWhileHeld(b: HTMLElement, step: (n: number) => void, T: Timers = PAGE): void {
  let timer: unknown;
  let n = 0;
  const stop = () => T.drop(timer);
  const wait = (ms: number, looked = false) => {
    const due = T.now() + ms;
    timer = T.after(() => {
      if (!b.isConnected) return stop();
      if (!looked && T.now() - due > REPEAT.late) return wait(30, true);
      step(++n);
      wait(REPEAT.next);
    }, ms);
  };
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    stop();
    n = 0;
    step(0);
    wait(REPEAT.first);
  });
  for (const ev of ["pointerup", "pointercancel", "pointerleave", "blur"]) b.addEventListener(ev, stop);
}

/** how long what has left a list keeps its place before another may take it: longer than a finger on its way [ms] */
const PLACE_KEPT = 3000;
/** A list whose items come, go and change order by themselves — the contacts by distance, the failures repaired, the room's pilots. Open under
 *  the finger, each keeps its place: what has left is inert there, what comes goes to the end or to a place left for a while; closed, it is as
 *  given again. (The contact beside the one touched was selected when another came nearer — 28 Dec 2026.) */
export class SteadyList {
  private rows: { key: string; el: HTMLElement; gone: number | null }[] = [];
  private want: [string, HTMLElement][] = [];
  private whole: string | null = null;
  private moved = false;
  constructor(
    private box: HTMLElement,
    private now: () => number = PAGE.now,
    private open: () => boolean = () => !!box.closest("details[open]"),
  ) {}
  /** `items`: their keys ("": a word said for want of any, no place kept); `whole`: another list altogether when it changes */
  set(items: [string, HTMLElement][], whole = "") {
    this.want = items;
    // (a caller that keeps its elements: one that had left is pressed again once back)
    for (const [, el] of items) el.inert = false;
    const other = whole !== this.whole;
    this.whole = whole;
    if (other || !this.open()) return this.plain();
    const next = new Map(items);
    this.rows = this.rows.filter((r) => r.key || next.has(r.key));
    for (const r of this.rows) {
      const el = next.get(r.key);
      if (el) Object.assign(r, { el, gone: null });
      else if (r.gone === null) {
        r.gone = this.now();
        r.el.inert = true;
      }
      next.delete(r.key);
    }
    for (const [key, el] of next) {
      const left = key ? this.rows.find((r) => r.gone !== null && this.now() - r.gone > PLACE_KEPT) : undefined;
      if (left) Object.assign(left, { key, el, gone: null });
      else this.rows.push({ key, el, gone: null });
    }
    this.moved = true;
    this.box.replaceChildren(...this.rows.map((r) => r.el));
  }
  /** once the list is closed: as it was last given */
  sync() {
    if (this.moved && !this.open()) this.plain();
  }
  private plain() {
    this.moved = false;
    this.rows = this.want.map(([key, el]) => ({ key, el, gone: null }));
    this.box.replaceChildren(...this.rows.map((r) => r.el));
  }
}
const lists = new WeakMap<HTMLElement, SteadyList>();
export function steady(box: HTMLElement): SteadyList {
  let s = lists.get(box);
  if (!s) lists.set(box, (s = new SteadyList(box)));
  return s;
}

const CONTROL = "button, input, select, summary, a, label";
/** how long a press keeps the page as it is at most: a button held on (to talk, to shoot) does not stop it [ms] */
export const PRESS_MOST = 1500;

/** While a control is pressed the panels are not drawn again: `holds()` — asked before a redraw — puts it off, done once the click is given. */
export class PressGate {
  private since: number | null = null;
  private on: EventTarget | null = null;
  private late = false;
  constructor(
    private redraw: () => void,
    root: EventTarget,
    private isControl: (t: EventTarget | null) => boolean = (t) => !!(t as Element | null)?.closest?.(CONTROL),
    private T: Timers = PAGE,
  ) {
    root.addEventListener(
      "pointerdown",
      (e) => {
        if (!this.isControl(e.target)) return;
        this.since = this.T.now();
        this.on = e.target;
      },
      true,
    );
    // (wherever the finger leaves — off the button, off the page: the most a press lasts, else)
    // (the click comes after the release — at once with a mouse, a moment later with a finger)
    root.addEventListener("click", () => void this.T.after(() => this.free(), 0), true);
    for (const ev of ["pointerup", "pointercancel"]) root.addEventListener(ev, () => void this.T.after(() => this.free(), 80), true);
  }
  holds(): boolean {
    if (this.since === null || this.T.now() - this.since > PRESS_MOST) return false;
    this.late = true;
    return true;
  }
  /** whether the control pressed is in there: what is elsewhere — an alarm — need not wait */
  within(box: Node): boolean {
    return this.since !== null && box.contains(this.on as Node | null);
  }
  private free() {
    this.since = null;
    if (!this.late) return;
    this.late = false;
    this.redraw();
  }
}
