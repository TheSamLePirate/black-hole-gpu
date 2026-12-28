import { expect, test } from "bun:test";
import { PRESS_MOST, PressGate, REPEAT, stepWhileHeld } from "../src/crew/press";

// One press is one order (src/crew/press.ts): the two faults the e2e saw on a slow page, injected — a page blocked between the finger down
// and up (its timers due run first, late), a panel due to be drawn again under the finger.

/** a page's clock: its timers run when it is given time; `block`: time gone by with nothing run */
function page() {
  let now = 0;
  let id = 0;
  const due = new Map<number, { at: number; f: () => void }>();
  const T = {
    now: () => now,
    after: (f: () => void, ms: number) => (due.set(++id, { at: now + ms, f }), id),
    drop: (t: unknown) => void due.delete(t as number),
  };
  const run = (to: number) => {
    for (;;) {
      const next = [...due].filter(([, x]) => x.at <= to).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      due.delete(next[0]);
      now = Math.max(now, next[1].at);
      next[1].f();
    }
    now = Math.max(now, to);
  };
  return { T, pass: (ms: number) => run(now + ms), block: (ms: number) => void (now += ms) };
}
const button = () => Object.assign(new EventTarget(), { isConnected: true }) as unknown as HTMLElement;
const send = (b: EventTarget, type: string) => b.dispatchEvent(new Event(type, { cancelable: true }));

test("a short press steps once, even on a page blocked between the finger down and up", () => {
  for (const blocked of [0, 160, 350, 700, 3000]) {
    const P = page();
    const b = button();
    let steps = 0;
    stepWhileHeld(b, () => steps++, P.T);
    send(b, "pointerdown");
    P.block(blocked);
    // (the timers due run before the release is read: how the FCU's three notches made four)
    P.pass(0);
    send(b, "pointerup");
    P.pass(2000);
    expect([blocked, steps]).toEqual([blocked, 1]);
  }
});

test("held, it repeats: after a while, then at its pace, until let go; on a slow page too", () => {
  const P = page();
  const b = button();
  const n: number[] = [];
  stepWhileHeld(b, (k) => n.push(k), P.T);
  // (the press kept from the page: no text selected, no focus moved)
  expect(send(b, "pointerdown")).toBeFalse();
  P.pass(REPEAT.first - 1);
  expect(n).toEqual([0]);
  P.pass(1 + 3 * REPEAT.next);
  expect(n).toEqual([0, 1, 2, 3, 4]);
  // (five images a second: every timer late — it goes on all the same)
  for (let i = 0; i < 12; i++) {
    P.block(200);
    P.pass(0);
  }
  expect(n.length).toBeGreaterThan(9);
  const at = n.length;
  send(b, "pointerleave");
  P.pass(3000);
  expect(n.length).toBe(at);
  // (taken off the page while held: no step more)
  send(b, "pointerdown");
  Object.assign(b, { isConnected: false });
  P.pass(3000);
  expect(n.length).toBe(at + 1);
});

test("a panel is not drawn again under the finger: put off, then done once the click is given", () => {
  const P = page();
  const root = new EventTarget();
  let drawn = 0;
  const redraw = () => void (gate.holds() || drawn++);
  const gate = new PressGate(redraw, root, () => true, P.T);
  redraw();
  expect(drawn).toBe(1);
  send(root, "pointerdown");
  P.pass(300);
  // (the ECAM's list changed: its button would have been another one)
  redraw();
  redraw();
  expect(drawn).toBe(1);
  send(root, "pointerup");
  expect(gate.holds()).toBeTrue();
  send(root, "click");
  P.pass(0);
  expect(drawn).toBe(2);
  // (nothing left over; a press put off by nobody draws nothing)
  P.pass(500);
  send(root, "pointerdown");
  send(root, "pointerup");
  P.pass(500);
  expect(drawn).toBe(2);
  // (a button held on — to talk —: the page lives)
  send(root, "pointerdown");
  P.pass(PRESS_MOST + 1);
  redraw();
  expect(drawn).toBe(3);
});

test("the finger let go off the button, or never heard of again: the page is freed; what is not under it need not wait", () => {
  const P = page();
  const [root, elsewhere, pressed] = [new EventTarget(), new EventTarget(), new EventTarget()];
  let drawn = 0;
  const gate = new PressGate(
    () => void (gate.holds() || drawn++),
    root,
    (t) => t !== elsewhere,
    P.T,
  );
  // (an event as the root hears it from one of its elements)
  const from = (t: EventTarget, type: string) => {
    const e = new Event(type);
    Object.defineProperty(e, "target", { value: t });
    root.dispatchEvent(e);
  };
  const box = (of: EventTarget) => ({ contains: (x: unknown) => x === of }) as unknown as Node;
  from(pressed, "pointerdown");
  expect(gate.holds()).toBeTrue();
  expect(gate.within(box(pressed))).toBeTrue();
  // (the alarms' strip: drawn at once)
  expect(gate.within(box(elsewhere))).toBeFalse();
  from(elsewhere, "pointerup");
  P.pass(100);
  expect([gate.holds(), gate.within(box(pressed)), drawn]).toEqual([false, false, 1]);
  // (its release never heard: a shot, a talk held on, the finger off the page)
  from(pressed, "pointerdown");
  P.pass(PRESS_MOST + 1);
  expect(gate.holds()).toBeFalse();
  P.pass(20_000);
  expect(gate.holds()).toBeFalse();
});

test("a touch that is no control's — the map dragged — puts nothing off", () => {
  const P = page();
  const root = new EventTarget();
  const gate = new PressGate(
    () => {},
    root,
    () => false,
    P.T,
  );
  send(root, "pointerdown");
  expect(gate.holds()).toBeFalse();
});

test("a second finger, a release never given: one repeat runs, not two; each press counts from its own start", () => {
  const P = page();
  const b = button();
  const got: number[] = [];
  stepWhileHeld(b, (n) => void got.push(n), P.T);
  send(b, "pointerdown");
  P.pass(REPEAT.first + 2 * REPEAT.next);
  expect(got).toEqual([0, 1, 2, 3]);
  // (pressed again, the first release lost)
  got.length = 0;
  send(b, "pointerdown");
  P.pass(REPEAT.first + 2 * REPEAT.next);
  expect(got).toEqual([0, 1, 2, 3]);
  send(b, "pointerup");
  P.pass(5000);
  expect(got).toEqual([0, 1, 2, 3]);
});
