import { describe, expect, test } from "bun:test";
import { Z_TIER_RANGE } from "../src/ui/graph/schema";
import { barFamily, Z } from "../src/ui/layers";
import { wm } from "../src/ui/wm/window-manager";

// The page's layers and the bar's families of states (docs/PLAN-MENU-HAUT.md MH1; Sam's decisions M3 and M4 of 9 Dec 2026):
// the windows < the top bar and its menus < the modals, one authority (src/ui/layers.ts) read by the WindowManager, the CSS
// and the UI graph. What it proves: the CSS tokens and the bar's rules say ui/layers.ts's numbers; the REAL WindowManager,
// bringing windows forward again and again, never passes the bar; the graph's tiers keep the order; each state lands in
// its family. Fails: a token or a rule edited alone, a window band raised over the bar, a state moved to another family.
// The page itself is measured by the e2e topbar-map (⋯ over a window in front) and topbar-states (the families).

const css = await Bun.file(`${import.meta.dir}/../src/style.css`).text();

/** The declarations of the first rule whose selector is exactly `sel`. */
function rule(sel: string): string {
  const i = css.indexOf(`\n${sel} {`);
  if (i < 0) return "";
  return css.slice(i, css.indexOf("}", i));
}
const token = (name: string) => Number(css.match(new RegExp(`--${name}:\\s*(\\d+);`))?.[1]);

/** The CSS's breaks of the layers (empty: none). */
export function layerBreaks(src: { token: (n: string) => number; rule: (s: string) => string }): string[] {
  const out: string[] = [];
  const want: [string, number][] = [
    ["z-window-max", Z.windowMax],
    ["z-bar", Z.bar],
    ["z-bar-menu", Z.barMenu],
    ["z-modal", Z.modal],
    ["z-full-handle", Z.fullHandle],
  ];
  for (const [n, v] of want) if (src.token(n) !== v) out.push(`--${n} is ${src.token(n)}, ui/layers.ts says ${v}`);
  for (const [sel, v] of [
    ["#topbar", "--z-bar"],
    [".tb-handle", "--z-bar"],
    [".tb-menu", "--z-bar-menu"],
    [".tp-menu", "--z-bar-menu"],
    // (13 Dec 2026: the flight HUD's view and craft menus — in the HUD's root before, at its layer 3, under the windows)
    [".fl-menus", "--z-bar-menu"],
  ] as const)
    if (!src.rule(sel).includes(`z-index: var(${v})`)) out.push(`${sel} is not at var(${v})`);
  return out;
}

class El {
  hidden = false;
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

describe("the layers: windows < the bar and its menus < the modals (M3)", () => {
  test("the CSS says ui/layers.ts's numbers (witness: a token or a rule edited alone is caught)", () => {
    expect(layerBreaks({ token, rule })).toEqual([]);
    // (negative witnesses: the bar back at 30, a window band raised to 49, the ⋯ menu at 45)
    const bad = (t: Record<string, number>, r: Record<string, string>) =>
      layerBreaks({ token: (n) => t[n] ?? token(n), rule: (s) => r[s] ?? rule(s) });
    expect(bad({}, { "#topbar": "z-index: 30" })).toEqual(["#topbar is not at var(--z-bar)"]);
    expect(bad({ "z-window-max": 49 }, {})).toEqual(["--z-window-max is 49, ui/layers.ts says 47"]);
    expect(bad({}, { ".tb-menu": "z-index: 45" })).toEqual([".tb-menu is not at var(--z-bar-menu)"]);
  });

  test("the real WindowManager, windows brought forward 200 times, stays under the bar", () => {
    const els = [0, 1, 2, 3, 4].map(() => new El());
    const off = els.map((el, i) => wm.attach({ id: `lay:${i}`, el: el as never, noDrag: true, noResize: true, lazyPosition: true }));
    const seen = new Set<number>();
    try {
      for (let k = 0; k < 200; k++) {
        wm.focus(`lay:${(k * 3) % 5}`);
        for (const el of els) seen.add(Number(el.style.zIndex));
      }
    } finally {
      for (const o of off) o();
    }
    const zs = [...seen].filter(Number.isFinite);
    expect(zs.length).toBeGreaterThan(1);
    // (positive witness: the band was used up to its top — the rebase keeps the front one under windowMax — : a band
    // that never got there would prove nothing)
    expect(Math.max(...zs)).toBeGreaterThanOrEqual(Z.windowMax - 1);
    expect(Math.min(...zs)).toBeGreaterThanOrEqual(Z.windowMin);
    expect(Math.max(...zs)).toBeLessThan(Z.bar);
  });

  test("the graph's tiers keep the order: window, popover < bar < modal", () => {
    expect(Z_TIER_RANGE.window[1]).toBeLessThan(Z_TIER_RANGE.bar[0]);
    expect(Z_TIER_RANGE.popover[1]).toBeLessThan(Z_TIER_RANGE.bar[0]);
    expect(Z_TIER_RANGE.bar[1]).toBeLessThan(Z_TIER_RANGE.modal[0]);
    expect(Z_TIER_RANGE.bar).toEqual([Z.bar, Z.barMenu]);
  });
});

describe("the bar's families of states (M4)", () => {
  const f = (cls: string[], settings = false) => barFamily(new Set(cls), settings);
  test("full screens: title, replay, airport view, studio (and the mission selector, which marks title-open)", () => {
    for (const c of ["title-open", "replay", "airport-mode", "studio"]) expect(f(["has-topbar", "piloting", c])).toBe("full");
    // (a full screen wins over a menu opened on it: the settings from the title)
    expect(f(["title-open"], true)).toBe("full");
  });
  test("menus: the pause and the settings dim the bar", () => {
    expect(f(["paused"])).toBe("menu");
    expect(f([], true)).toBe("menu");
    expect(f(["telescope-open", "paused"])).toBe("menu");
  });
  test("work views keep it active; play is the rest (negative witnesses: the bar's own marks change nothing)", () => {
    expect(f(["telescope-open"])).toBe("work");
    expect(f(["photo"])).toBe("work");
    expect(f(["has-topbar", "piloting", "jet-hud", "topbar-hidden", "mobile"])).toBe("play");
  });
});
