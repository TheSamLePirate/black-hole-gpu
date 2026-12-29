// What a craft's own part of the console is given and gives (docs/PLAN-CREW-TOUS-APPAREILS.md L2): its views drawn, its panel of orders. A
// part is loaded when its craft is followed (craft/index.ts): the console opens as light for a craft it does not show. Types and the small
// controls the parts share; the orders themselves are main.ts's (`act`: busy, answered, refused, locked — one way for every craft).
import type { Args } from "../../ai/tool-schema";
import type { Act } from "../../net/crewcmd";
import type { InstrumentSnapshot } from "../../net/instruments";
import type { Units } from "../../ui/unitsys";
import type { Card } from "../draw/gauges";
import type { Pen, Rect } from "../draw/kit";
import type { Scene } from "../draw/scene";
import { L } from "../lang";
import { stepWhileHeld } from "../press";
import type { CrewView } from "../profile";
import type { StationId } from "../station";

export interface PanelHost {
  /** the pilot's instruments now (null: none), the console's units, its station */
  snap(): InstrumentSnapshot | null;
  units(): Units;
  station(): StationId;
  /** an ordering button: its act, its arguments when pressed, its id */
  act(text: string, act: Act, args?: Args | (() => Args), id?: string, done?: (ok: boolean) => void): HTMLButtonElement;
  /** one that must be held (a cut, a shot) */
  hold(text: string, act: Act, args: () => Args, id: string): HTMLButtonElement;
  /** a group of them, the one that is so lit from the pilot's figures */
  group(title: string, items: [string, Act, Args, () => boolean][]): HTMLElement;
  /** a folded box */
  pop(title: string, body: HTMLElement[]): HTMLElement;
  /** a button lit while `on` */
  lit(b: HTMLElement, on: () => boolean): void;
  /** an order given without a button of its own */
  send(act: Act, args: Args, from?: HTMLElement | null): void;
  /** what the pilot's game tells when asked (ui/crew-exec.ts tools): the last told, asked again when older than `every` ms */
  told<T>(what: string, every?: number): T | null;
}

export interface CraftPart {
  /** a spacecraft's views (craft/space.ts alone) */
  space?: import("./space").SpaceViews;
  /** the system's map in 3D (craft/sysmap.ts alone) */
  sysmap?: import("./sysmap").SystemMapView;
  /** its Systems view's cards, its flight display's annunciator */
  cards?(p: Pen, sc: Scene): Card[];
  fma?(sc: Scene): [string, string, string][];
  /** how high a view of its own needs to be for a width: it scrolls when that is more than its room */
  tall?: Partial<Record<CrewView, (w: number, sc: Scene) => number>>;
  /** its own views, drawn */
  views?: Partial<Record<CrewView, (p: Pen, r: Rect, sc: Scene) => void>>;
  /** boxes of its own put first in the flight computer (a spacecraft's): by their name */
  pops?(h: PanelHost): Record<string, HTMLElement>;
  /** its panel of orders under a view (null: none there), and what it changes by itself (4 Hz); its signature: built again when it changes */
  panel?(h: PanelHost, view: CrewView): { sig: string; build(): HTMLElement[]; sync?(): void } | null;
}

export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** What has a use only now and then — a count without a pad, a race to leave when none is flown —: shown while it has, hidden otherwise.
 *  In a list open under the finger nothing comes nor goes: what has lost its use stays in its place, inert, till the list closes, and what
 *  gains one waits for it — « Leave the race » gone, the list went up under the press and the next lesson began (28 Dec 2026). */
export class Shown {
  private list: [HTMLElement, () => boolean][] = [];
  private closers: { pop: HTMLElement; now: () => string; was: string }[] = [];
  /** the list an exercise is begun from: closed once one begins (`now`: its id, "" for none), it is what is looked at then */
  closes(pop: HTMLElement, now: () => string) {
    this.closers.push({ pop, now, was: now() });
    return pop;
  }
  while<E extends HTMLElement>(on: () => boolean, e: E): E {
    this.list.push([e, on]);
    e.hidden = !on();
    return e;
  }
  sync() {
    for (const c of this.closers) {
      const id = c.now();
      if (id && id !== c.was) (c.pop as HTMLDetailsElement).open = false;
      c.was = id;
    }
    for (const [e, on] of this.list) {
      const use = on();
      const open = !!e.closest?.("details[open]");
      if (!open && e.hidden === use) e.hidden = !use;
      const inert = !use && !e.hidden;
      if (!!e.inert !== inert) e.inert = inert;
    }
  }
}

/** What the pilot's game tells when asked — its switches, its exercises —: one craft's, never shown for another. Asked again when older than
 *  `every`, at once when the craft followed changes; an answer to what was asked under the craft left is not the new one's. */
export class ToldDesk {
  private has = new Map<string, { key: string; data: unknown }>();
  private asked = new Map<string, { key: string; at: number }>();
  /** the asks not answered yet, in their order: under which pilot's craft each was made */
  private waits = new Map<string, string[]>();
  constructor(
    private ask: (to: number, what: string) => void,
    private now: () => number = Date.now,
  ) {}
  get(to: number, craft: string, what: string, every: number): unknown {
    const key = `${to}:${craft}`;
    const last = this.asked.get(what);
    if (!last || last.key !== key || this.now() - last.at > every) {
      this.asked.set(what, { key, at: this.now() });
      // (an answer lost: the oldest forgotten)
      this.waits.set(what, [...(this.waits.get(what) ?? []), key].slice(-3));
      this.ask(to, what);
    }
    const t = this.has.get(what);
    return t?.key === key ? t.data : null;
  }
  heard(from: number, what: string, data: unknown) {
    const key = this.waits.get(what)?.shift();
    if (key?.startsWith(`${from}:`)) this.has.set(what, { key, data });
  }
}

export interface Knob {
  el: HTMLElement;
  sync(): void;
}
/** A selector: − and + (held: again and again, faster), its value — turned: white until sent, the finger at rest 0.4 s —, held by the pilot's
 *  autopilot: lit —, touched when lit: let go. */
export function knob(
  host: PanelHost,
  o: {
    id: string;
    title: string;
    act: Act;
    /** the value held (null: none), the one it starts from */
    held(): number | null;
    now(): number;
    step(): number;
    lo: number;
    hi: number;
    wrap?: number;
    show(v: number): string;
    args(v: number): Args;
    free(): Args;
  },
): Knob {
  const box = h("div", "knob");
  const out = h("button", "knob-value knob-free", "—");
  out.type = "button";
  out.dataset.act = o.act;
  out.id = `${o.id}-free`;
  let want: number | null = null;
  let at = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const sync = () => {
    const held = o.held();
    const turning = want !== null && performance.now() - at < 2500;
    const v = turning ? want! : (held ?? o.now());
    out.textContent = Number.isFinite(v) ? o.show(v) : "—";
    out.dataset.state = turning ? "turning" : held !== null ? "selected" : "";
    out.setAttribute("aria-label", held !== null ? `${o.title} : ${L("lâcher", "let go")}` : o.title);
  };
  const turn = (dir: number, fast: boolean) => {
    let v = (want ?? o.held() ?? o.now()) + dir * o.step() * (fast ? 10 : 1);
    if (!Number.isFinite(v)) return;
    v = o.wrap ? ((v % o.wrap) + o.wrap) % o.wrap : Math.min(o.hi, Math.max(o.lo, v));
    // (on the step's own marks: 90, 100, 110 — not 87, 97)
    want = Math.round(v / o.step()) * o.step();
    if (!o.wrap) want = Math.min(o.hi, Math.max(o.lo, want));
    at = performance.now();
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (want !== null) host.send(o.act, o.args(want), out);
      setTimeout(() => (want = null), 1500);
    }, 400);
    sync();
  };
  const btn = (dir: number, text: string, label: string) => {
    const b = h("button", "knob-step", text);
    b.type = "button";
    b.dataset.act = o.act;
    b.id = `${o.id}-${dir > 0 ? "inc" : "dec"}`;
    b.setAttribute("aria-label", `${o.title} ${label}`);
    stepWhileHeld(b, (n) => turn(dir, n > 8));
    b.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      turn(dir, e.shiftKey);
    });
    return b;
  };
  out.addEventListener("click", () => {
    if (o.held() !== null) host.send(o.act, o.free(), out);
    else host.send(o.act, o.args(o.now()), out);
  });
  box.append(h("span", "knob-title", o.title), btn(-1, "−", L("moins", "down")), out, btn(1, "+", L("plus", "up")));
  sync();
  return { el: box, sync };
}
