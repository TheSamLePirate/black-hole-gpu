import { describe, expect, test } from "bun:test";
import { escapeKey, escapeStack, onEscape, onEscapePriority, STAYS, type EscapeOutcome } from "../../src/ui/keys";
import { wm } from "../../src/ui/wm/window-manager";
import { ESCAPE_MACHINE, type EscapeEvent, type EscapeState } from "../../src/verify/machines/escape";
import { coverageOf, edgeKey } from "../../src/verify/coverage";
import { type ExploreAction, explore } from "./explorer";

/** (V11) the Escape machine's edges the real keys.ts and WindowManager walked — the main exploration's, not a witness's */
const escapeEdges = new Set<string>();
let recording = false;

// The Escape key over the REAL ui/keys.ts and the REAL WindowManager (docs/PLAN-VERIFICATION-REELLE.md, V5). The surfaces are
// registered exactly as the game's are — a window as camerapanel.ts/skypanel.ts (wm.attach, then onEscape(close, its element) when
// it opens), a modal as kit/index.ts (wm.attach without z, onEscape(close)), the pause as its menu's router (onEscape(close)), an
// inner tool as missioneditor.ts (onEscapePriority) — over a stand-in for the few DOM members they touch. The explorer goes
// through every sequence of the player's actions to a depth, checks Escape closes the surface in FRONT (the WindowManager's z,
// the modals' and the pause's layer — what the player sees on top), one at a time, and that every step is an edge of the
// declared machine (src/verify/machines/escape.ts, built from ESCAPE_RULES).
//
// Not here (they need a real page — the Chrome explorer of V5, tests/e2e): the text fields (Escape clears a full one first), the
// real surfaces' own wiring (that each passes its element) — guarded by META-8 in the meantime.

/** The DOM members wm.attach, focus and the surfaces use — nothing else. */
class El {
  hidden = true;
  isConnected = true;
  offsetWidth = 400;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  private cls = new Set<string>();
  classList = {
    add: (...c: string[]) => c.forEach((x) => this.cls.add(x)),
    remove: (...c: string[]) => c.forEach((x) => this.cls.delete(x)),
    toggle: (c: string, on?: boolean) => ((on ?? !this.cls.has(c)) ? this.cls.add(c) : this.cls.delete(c), this.cls.has(c)),
    contains: (c: string) => this.cls.has(c),
  };
  addEventListener() {}
  removeEventListener() {}
  querySelector() {
    return null;
  }
  getBoundingClientRect() {
    return { left: 100, top: 100, width: 400, height: 300 };
  }
}

/** The layer of the modals and the pause (style.css --z-modal): above every window (the WindowManager's band, 40..49). */
const Z_MODAL = 50;
const WINDOWS = ["w1", "w2", "w3"] as const;
type Win = (typeof WINDOWS)[number];

interface World {
  win: Record<Win, { el: El; un?: () => void; detach: () => void; seq: number }>;
  modal: { el: El; un?: () => void; detach?: () => void; seq: number } | null;
  pause: { un: () => void; seq: number } | null;
  tool: (() => void) | null;
  seq: number;
  last: EscapeOutcome | null;
  /** something under way inside the modal that its own Escape stops, the modal still open (pads-screen.ts: a button awaited, a
   *  calibration; bench.ts and livecapture.ts: their run) */
  inner?: boolean;
  /** the witness: windows registered without their element, as before V5 */
  bare?: boolean;
  /** the witness: the modal stays open without saying so, as before 29 Dec 2026 */
  mute?: boolean;
}

const winOpen = (w: World, id: Win) => !w.win[id].el.hidden;

function openWin(w: World, id: Win) {
  const x = w.win[id];
  if (!x.el.hidden) return;
  x.seq = ++w.seq;
  // (camerapanel.ts toggle(true): shown, then on the stack with its element — the WindowManager brings it to the front)
  x.el.hidden = false;
  x.un = onEscape(() => closeWin(w, id), w.bare ? undefined : (x.el as unknown as Element));
}
function closeWin(w: World, id: Win) {
  const x = w.win[id];
  x.el.hidden = true;
  x.un?.();
  x.un = undefined;
}
function openModal(w: World) {
  if (w.modal) return;
  const el = new El();
  el.hidden = false;
  const m: NonNullable<World["modal"]> = { el, seq: ++w.seq };
  // (kit/index.ts modal(): attached without z — the overlay's layer —, on the stack without element)
  m.detach = wm.attach({ id: "vfy:modal", el: el as never, manageZ: false, noDrag: true, noResize: true, lazyPosition: true });
  m.un = onEscape(() => {
    if (!w.inner) return closeModal(w);
    w.inner = false;
    if (!w.mute) return STAYS;
  });
  w.modal = m;
}
function closeModal(w: World) {
  const m = w.modal;
  if (!m) return;
  w.modal = null;
  w.inner = false;
  m.detach?.();
  m.un?.();
  // (its inner tool ends with it — missioneditor.ts)
  w.tool?.();
  w.tool = null;
}
function openPause(w: World) {
  if (w.pause) return;
  const p = { seq: ++w.seq, un: () => {} };
  // (the pause menu's router: one entry for its whole stack of screens — ui/menu/router.ts)
  p.un = onEscape(() => {
    w.pause = null;
  });
  w.pause = p;
}
function startTool(w: World) {
  if (!w.modal || w.tool) return;
  let un = () => {};
  un = onEscapePriority(() => {
    un();
    w.tool = null;
    return true;
  });
  w.tool = () => un();
}

/** What the player sees on top: the highest layer — the modal and the pause over the windows, the later of the two over the
 *  other; among windows the WindowManager's z. Null: nothing open. */
function front(w: World): string | null {
  const c: [string, number][] = [];
  for (const id of WINDOWS) if (winOpen(w, id)) c.push([id, Number(w.win[id].el.style.zIndex || 40)]);
  if (w.modal) c.push(["modal", Z_MODAL + w.modal.seq / 1000]);
  if (w.pause) c.push(["pause", Z_MODAL + w.pause.seq / 1000]);
  c.sort((a, b) => b[1] - a[1]);
  return c[0]?.[0] ?? null;
}
const openSet = (w: World) =>
  [...WINDOWS.filter((id) => winOpen(w, id)), ...(w.modal ? ["modal"] : []), ...(w.pause ? ["pause"] : [])].sort();
const stateOf = (w: World): EscapeState =>
  w.tool ? "tool" : WINDOWS.some((id) => winOpen(w, id)) || w.modal ? "surfaces" : w.pause ? "pause" : "game";
/** The stack's entries named — a window by its element; those without element (the modal, the pause, and the witness's bare
 *  windows) by their opening order — and the front one (the one Escape closes). */
function stackNames(w: World): { names: string[]; top: string | null } {
  const s = escapeStack();
  const bareOrder = [
    ...WINDOWS.filter((id) => w.bare && winOpen(w, id)).map((id) => [id, w.win[id].seq] as [string, number]),
    ...(w.modal ? [["modal", w.modal.seq] as [string, number]] : []),
    ...(w.pause ? [["pause", w.pause.seq] as [string, number]] : []),
  ].sort((a, b) => a[1] - b[1]);
  let k = 0;
  const names = s.map((x) =>
    x.el ? (WINDOWS.find((id) => (w.win[id].el as unknown as Element) === x.el) ?? "?") : (bareOrder[k++]?.[0] ?? "?"),
  );
  const f = s.findIndex((x) => x.front);
  return { names, top: f >= 0 ? names[f]! : null };
}

function setup(): World {
  if (escapeStack().length) throw new Error(`the Escape stack is not empty at setup: ${escapeStack().length}`);
  const w = { seq: 0, modal: null, pause: null, tool: null, last: null } as unknown as World;
  w.win = {} as World["win"];
  for (const id of WINDOWS) {
    const el = new El();
    w.win[id] = {
      el,
      seq: 0,
      detach: wm.attach({ id: `vfy:${id}`, el: el as never, noDrag: true, noResize: true, lazyPosition: true, isOpen: () => !el.hidden }),
    };
  }
  return w;
}
function teardown(w: World) {
  closeModal(w);
  for (const id of WINDOWS) {
    closeWin(w, id);
    w.win[id].detach();
  }
  w.pause?.un();
  w.pause = null;
}

const escEvent = () => ({ key: "Escape", target: null, preventDefault() {}, stopImmediatePropagation() {} }) as unknown as KeyboardEvent;

const ACTIONS: ExploreAction<World>[] = [
  ...WINDOWS.map((id) => ({ id: `open:${id}`, run: (w: World) => openWin(w, id) })),
  ...WINDOWS.map((id) => ({ id: `front:${id}`, run: () => wm.focus(`vfy:${id}`) })),
  ...WINDOWS.map((id) => ({ id: `close:${id}`, run: (w: World) => closeWin(w, id) })),
  { id: "open:modal", run: openModal },
  { id: "close:modal", run: closeModal },
  { id: "tool", run: startTool },
  // (begun inside the modal already open: for the machine as a click in it — the surfaces as they were)
  { id: "front:inner", run: (w: World) => void (w.inner = !!w.modal && !w.tool) },
  {
    id: "esc",
    run: (w: World) => {
      w.last = escapeKey(escEvent());
      // (the key not swallowed: the keymap's Escape — input/keymap.ts "pause" — opens the pause)
      if (w.last === "pass-to-pause") openPause(w);
    },
  },
];
const eventOf = (a: string): EscapeEvent => (a === "esc" ? "esc" : a === "tool" ? "tool" : (a.split(":")[0] as EscapeEvent));

interface Before {
  front: string | null;
  open: string[];
  state: EscapeState;
  tool: boolean;
}

function check(w: World, action: string, b?: unknown): { id: string; why: string }[] {
  const v: { id: string; why: string }[] = [];
  const open = openSet(w);
  const { names, top } = stackNames(w);
  // UI-ESC-3: the stack is exactly the open surfaces — no stale entry, none missing
  if ([...names].sort().join() !== open.join()) v.push({ id: "UI-ESC-3:STACK-IS-OPEN", why: `stack [${names}] ≠ open [${open}]` });
  // UI-ESC-4: what Escape would close is what the player sees on top
  if (!w.tool && top !== front(w)) v.push({ id: "UI-ESC-4:TOP-IS-FRONT", why: `Escape would close ${top}, in front: ${front(w)}` });
  const bf = b as Before | undefined;
  if (bf && action === "esc") {
    const closed = bf.open.filter((x) => !open.includes(x));
    const opened = open.filter((x) => !bf.open.includes(x));
    // UI-ESC-1: Escape closes the surface that was in front
    if (closed.length && closed[0] !== bf.front) v.push({ id: "UI-ESC-1:CLOSES-FRONT", why: `closed ${closed}, in front was ${bf.front}` });
    // UI-ESC-2: one at a time; nothing open → the pause, and only it
    if (closed.length > 1) v.push({ id: "UI-ESC-2:ONE-AT-A-TIME", why: `closed ${closed}` });
    if (!bf.open.length && opened.join() !== "pause") v.push({ id: "UI-ESC-2:ONE-AT-A-TIME", why: `from nothing: ${opened}` });
    // UI-ESC-5: an inner tool active: Escape cancels it, closes nothing
    if (bf.tool && (closed.length || w.last !== "intercepted"))
      v.push({ id: "UI-ESC-5:TOOL-FIRST", why: `tool active: ${w.last}, closed ${closed}` });
  }
  // UI-ESC-6: a window just opened comes in front of the other windows — the player sees what they opened (the WindowManager's
  // link, escapeLink: without it a window reopened stayed behind the one clicked last)
  if (bf && /^open:w\d$/.test(action)) {
    const id = action.slice(5) as Win;
    const others = WINDOWS.filter((x) => x !== id && winOpen(w, x));
    const z = (x: Win) => Number(w.win[x].el.style.zIndex || 40);
    if (!bf.open.includes(id) && winOpen(w, id) && others.some((x) => z(x) > z(id)))
      v.push({ id: "UI-ESC-6:OPENED-IN-FRONT", why: `${id} opened behind ${others.filter((x) => z(x) > z(id))}` });
  }
  // MCH: the step is an edge of the declared machine
  if (bf) {
    const ev = eventOf(action);
    if (!ESCAPE_MACHINE.allows(bf.state, ev, stateOf(w)))
      v.push({ id: `MCH:escape ${action}`, why: `${bf.state} --${ev}--> ${stateOf(w)} not an edge` });
    // (V11: the edge walked)
    else if (recording) escapeEdges.add(edgeKey(bf.state, ev, stateOf(w)));
  }
  return v;
}

const spec = (depth: number, bare = false, mute = false) => ({
  setup: () => Object.assign(setup(), { bare, mute }),
  teardown,
  actions: ACTIONS,
  key: (w: World) => JSON.stringify({ s: stackNames(w), f: front(w), t: !!w.tool, i: !!w.inner, p: !!w.pause }),
  before: (w: World): Before => ({ front: front(w), open: openSet(w), state: stateOf(w), tool: !!w.tool }),
  check,
  settle: () => {},
  depth,
});

describe("the Escape key, explored on the real keys.ts and WindowManager", () => {
  test("Escape closes the surface in front, one at a time; the stack is the open surfaces; the machine holds", () => {
    const depth = Number(process.env.EXPLORE_DEPTH ?? 4);
    recording = true;
    const r = explore(spec(depth));
    recording = false;
    console.log(`  depth ${depth}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
    for (const c of r.counterexamples) console.log(`  ✗ ${c.invariant}: ${c.why} — ${c.path.join(" → ")}`);
    expect(r.thrown).toEqual([]);
    expect(r.counterexamples.map((c) => `${c.invariant} — ${c.path.join(" → ")}`)).toEqual([]);
    expect(ESCAPE_MACHINE.problems()).toEqual([]);
    // (V11: the machine's edges walked by the real keys.ts and WindowManager, the holes listed)
    const cov = coverageOf(ESCAPE_MACHINE, escapeEdges);
    console.log(`  coverage: ${cov.covered.length}/${cov.total} edges of ${cov.machine} walked; ${cov.holes.length} holes`);
    for (const h of cov.holes) console.log(`    hole ${h}`);
    expect(cov.strays).toEqual([]);
    // (every edge walked at the default depth: one lost fails)
    if (depth >= 4) expect(cov.holes).toEqual([]);
  });

  test("positive witness: windows registered without their element (as before V5) are caught — the window behind closed", () => {
    const r = explore(spec(3, true));
    const ids = [...new Set(r.counterexamples.map((c) => c.invariant))];
    console.log(`  caught: ${r.counterexamples.map((c) => `${c.invariant} (${c.path.join(" → ")})`).join(" · ")}`);
    expect(ids).toContain("UI-ESC-4:TOP-IS-FRONT");
    expect(ids).toContain("UI-ESC-1:CLOSES-FRONT");
    // (and the windows opened under the pause or a modal: the pause or the modal first — what the player sees)
    expect(r.counterexamples.some((c) => c.path.join() === "esc,open:w1,esc")).toBe(true);
  });

  test("positive witness: a screen that stops something inside it and stays open, without saying so, is off the stack (the pads' screen before)", () => {
    const r = explore(spec(3, false, true));
    expect(r.counterexamples.map((c) => `${c.invariant} ${c.path.join()}`)).toContain("UI-ESC-3:STACK-IS-OPEN open:modal,front:inner,esc");
  });

  test("the fields: a full search field cleared first, an empty one left and its surface closed; a select, the console keep Escape", () => {
    // (a stand-in of the field the key's target is — what isTyping and the table read: its tag, type, value, closest, blur)
    const G = globalThis as { HTMLInputElement?: unknown };
    const had = G.HTMLInputElement;
    class Input {
      tagName = "INPUT";
      blurred = 0;
      inputs = 0;
      constructor(
        public type: string,
        public value: string,
        private inConsole = false,
      ) {}
      closest(sel: string) {
        return this.inConsole && sel.includes("obc-console") ? this : null;
      }
      blur() {
        this.blurred++;
      }
      dispatchEvent() {
        this.inputs++;
        return true;
      }
    }
    G.HTMLInputElement = Input;
    const closed: string[] = [];
    const un = onEscape(() => void closed.push("surface"));
    try {
      const ev = (target: unknown) =>
        ({ key: "Escape", target, preventDefault() {}, stopImmediatePropagation() {} }) as unknown as KeyboardEvent;
      const full = new Input("search", "paris");
      expect(escapeKey(ev(full))).toBe("clear-field");
      expect([full.value, full.inputs, closed.length]).toEqual(["", 1, 0]);
      const empty = new Input("text", "");
      expect(escapeKey(ev(empty))).toBe("blur-and-close");
      expect([empty.blurred, closed]).toEqual([1, ["surface"]]);
      const un2 = onEscape(() => void closed.push("again"));
      const sel = Object.assign(new Input("", ""), { tagName: "SELECT" });
      expect(escapeKey(ev(sel))).toBe("pass-to-field");
      expect(escapeKey(ev(new Input("text", "ls", true)))).toBe("pass-to-field");
      expect(closed).toEqual(["surface"]);
      un2();
    } finally {
      un();
      G.HTMLInputElement = had;
    }
  });

  test("negative witness (A/A): the same exploration twice finds the same states and nothing", () => {
    const a = explore(spec(3));
    const b = explore(spec(3));
    expect([a.states, a.transitions]).toEqual([b.states, b.transitions]);
    expect(a.counterexamples.length + b.counterexamples.length).toBe(0);
  });
});
