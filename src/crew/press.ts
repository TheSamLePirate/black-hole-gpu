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
  const stop = () => {
    T.drop(timer);
    timer = undefined;
  };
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
