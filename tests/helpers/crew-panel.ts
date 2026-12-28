// A craft's panel of orders built with no page (docs/PLAN-CREW-TOUS-APPAREILS.md L6): the console's real parts (src/crew/craft/) given a
// stand-in for the few elements they make, every button they build kept — its act, its arguments, the light it has. What the crew's
// explorer presses: a button added to a panel is explored by itself.
import type { Args } from "../../src/ai/tool-schema";
import type { CraftPart, PanelHost } from "../../src/crew/craft/host";
import type { CrewView } from "../../src/crew/profile";
import { unitsOf } from "../../src/crew/units";
import type { Act } from "../../src/net/crewcmd";
import type { InstrumentSnapshot } from "../../src/net/instruments";

/** An element of a page that is not there: its children, its fields, its handlers — nothing drawn. */
export class El {
  children: El[] = [];
  dataset: Record<string, string> = {};
  style = { setProperty() {} };
  classList = { add() {}, remove() {}, toggle() {} };
  textContent = "";
  className = "";
  id = "";
  title = "";
  hidden = false;
  /** a field's: its text, its list's own first when none is chosen */
  value = "";
  onclick: (() => void) | null = null;
  onchange: (() => void) | null = null;
  oninput: (() => void) | null = null;
  offsetWidth = 0;
  constructor(readonly tag: string) {}
  append(...a: unknown[]) {
    for (const x of a) if (x instanceof El) this.children.push(x);
  }
  prepend(...a: unknown[]) {
    this.append(...a);
  }
  replaceChildren(...a: unknown[]) {
    this.children = [];
    this.append(...a);
  }
  get firstChild(): El | null {
    return this.children[0] ?? null;
  }
  /** this one and all under it */
  all(): El[] {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
  addEventListener() {}
  setAttribute() {}
  removeAttribute() {}
  querySelector(tag: string): El | null {
    for (const c of this.children) {
      const x = c.tag === tag ? c : c.querySelector(tag);
      if (x) return x;
    }
    return null;
  }
}
/** what builds itself with a page, built with none */
export function withPage<T>(f: () => T): T {
  const g = globalThis as { document?: unknown };
  const was = g.document;
  g.document = { createElement: (t: string) => new El(t) };
  try {
    return f();
  } finally {
    g.document = was;
  }
}
export interface Pressed {
  /** its place and its words: « eecom · Portes de soute · Fermées » */
  id: string;
  act: Act;
  args: Args;
  /** lit now: what it asks is so (null: a button with no light) */
  on: (() => boolean) | null;
}

/** Every button of the panels a part has under these views, for the pilot's snapshot and what his game tells now. */
export function buttonsOf(
  part: CraftPart,
  views: readonly CrewView[],
  snap: () => InstrumentSnapshot,
  tell: (what: string) => unknown,
): Pressed[] {
  const was = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = { createElement: (t: string) => new El(t) };
  const out: Pressed[] = [];
  const seen = new Set<string>();
  try {
    for (const view of views) {
      const mine = new Map<El, Pressed>();
      const button = (text: string, act: Act, args: Args | (() => Args) = {}, id = "", on: (() => boolean) | null = null) => {
        const b = new El("button");
        b.textContent = text;
        b.id = id;
        const a = typeof args === "function" ? args() : args;
        mine.set(b, { id: `${act} ${JSON.stringify(a)}`, act, args: a, on });
        return b;
      };
      const host: PanelHost = {
        snap,
        units: () => unitsOf("metric"),
        station: () => "copilot",
        act: (text, act, args, id) => button(text, act, args, id) as never,
        hold: (text, act, args, id) => button(text, act, args, id) as never,
        group: (title, items) => {
          const g = new El("div");
          g.append(...items.map(([text, act, args, on]) => button(`${title} ${text}`, act, args, "", on)));
          return g as never;
        },
        pop: (_title, body) => {
          const d = new El("details");
          d.append(new El("summary"), ...body);
          return d as never;
        },
        lit: (b, on) => {
          const p = mine.get(b as never);
          if (p) p.on = on;
        },
        send: () => {},
        told: <T>(what: string) => tell(what) as T,
      };
      const P = part.panel?.(host, view);
      if (!P) continue;
      const made = P.build() as unknown as El[];
      P.sync?.();
      // (those a finger can reach: put in the panel, not hidden)
      const reached: El[] = [];
      const walk = (e: El) => {
        if (e.hidden) return;
        reached.push(e);
        e.children.forEach(walk);
      };
      made.forEach(walk);
      // (the same order under two views: one button)
      for (const p of reached.flatMap((e) => mine.get(e) ?? [])) if (!seen.has(p.id)) seen.add(p.id), out.push(p);
      for (const e of Object.values(part.pops?.(host) ?? {})) void e;
    }
  } finally {
    (globalThis as { document?: unknown }).document = was;
  }
  return out;
}
