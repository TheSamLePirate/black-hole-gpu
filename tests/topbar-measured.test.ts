import { describe, expect, test } from "bun:test";
import { CURRENT_UI_GRAPH } from "../src/ui/graph/current";
import type { TopbarAction, TopbarStateSpec } from "../src/ui/graph/schema";

// The top bar of the UI graph (src/ui/graph/current.ts, written by hand) held to what the real page measured
// (docs/PLAN-VERIFICATION-REELLE.md V10 lot 5, Sam 9 Dec 2026: the map before the reorganisation): the e2e topbar-map —
// the Ranger, the F-35 and the A320, each of the four modes, at 1440 and 1024 px, every entry clicked — condensed by
// scripts/topbar-map.ts into docs/progress/verification/topbar-map.json. A graph that says what the bar does not show or do
// fails. Refresh: bun run e2e topbar-map && bun scripts/topbar-map.ts.

interface Measured {
  states: { craft: string; mode: string; width: number; bar: string[]; more: string[] }[];
  entries: Record<
    string,
    {
      id: string;
      testid: string;
      group: string;
      shown: Record<string, string[]>;
      menu?: string;
      effects: Record<string, { opened: string[]; windows: string[] }>;
    }
  >;
}
const map = (await Bun.file(`${import.meta.dir}/../docs/progress/verification/topbar-map.json`).json()) as Measured;

/** The bar's own chrome — the modes' tabs (the graph's modes), ⋯ and the hide button —: not actions of the graph. */
// (the bar's own chrome: the mode tabs, ⋯, hide, and the named menus' buttons — Monde ▾, Image ▾, PLAN-MENU-HAUT MH3)
const CHROME = /^(mode-(ship|foot|free|photo)|topbar-more|topbar-hide|topbar-menu-(world|image))$/;
const MODES = ["ship", "foot", "free", "photo"];

/** What the graph says of the bar that the page did not show or do. */
export function topbarMismatches(declared: readonly TopbarAction[], m: Measured): string[] {
  const out: string[] = [];
  const keyOf = (d: TopbarAction) =>
    Object.keys(m.entries).find((k) => k === d.domId || m.entries[k]!.id === d.domId || m.entries[k]!.testid === d.domId);
  // (every element measured is declared)
  for (const k of Object.keys(m.entries)) {
    if (CHROME.test(k)) continue;
    const e = m.entries[k]!;
    if (!declared.some((d) => d.domId === k || d.domId === e.id || d.domId === e.testid)) out.push(`${k}: on the bar, not in the graph`);
  }
  const crafts = [...new Set(m.states.map((s) => s.craft))];
  for (const d of declared) {
    // (a group — the time's —: its elements measured, in every mode it says)
    if (d.group) {
      const modes = new Set(
        Object.values(m.entries)
          .filter((e) => e.group.split(" ").includes(d.domId))
          .flatMap((e) => Object.values(e.shown).flat()),
      );
      for (const mo of d.shownInModes)
        if (!modes.has(mo)) out.push(`${d.id}: group declared in ${mo}, none of its elements measured there`);
      continue;
    }
    const k = keyOf(d);
    if (!k) {
      // (an entry on the bar only while something runs — the render's chip —: its own e2e proves it, not the resting map)
      if (!d.shownWhen) out.push(`${d.id} (${d.domId}): in the graph, never on the bar`);
      continue;
    }
    const e = m.entries[k]!;
    // (its modes: the union over the crafts it shows for)
    const shownCrafts = crafts.filter((c) => e.shown[c]?.length);
    const modes = new Set(shownCrafts.flatMap((c) => e.shown[c]!));
    for (const mo of MODES) {
      const decl = (d.shownInModes as readonly string[]).includes(mo);
      if (decl !== modes.has(mo))
        out.push(`${d.id}: graph ${decl ? "shows" : "hides"} it in ${mo}, measured ${modes.has(mo) ? "shown" : "hidden"}`);
    }
    // (its crafts: those declared, or all of them)
    const want = d.crafts ? [...d.crafts] : crafts;
    if (want.join() !== shownCrafts.join()) out.push(`${d.id}: graph crafts [${want}], measured [${shownCrafts}]`);
    // (what a click opens: the surface declared — or nothing —, unless under a condition the graph names)
    for (const [where, f] of Object.entries(e.effects)) {
      const opened = f.opened;
      if (d.opensSurface && !opened.includes(d.opensSurface) && !d.opensWhen)
        out.push(`${d.id} @ ${where}: graph opens ${d.opensSurface}, measured [${opened}]`);
      if (!d.opensSurface && opened.length) out.push(`${d.id} @ ${where}: graph opens nothing, measured [${opened}]`);
    }
    // (slot « more »: always in ⋯ — the bar's secondary actions; slot « world » / « image »: always in its named menu —
    //  PLAN-MENU-HAUT MH3, Sam's M2)
    const states = m.states.filter((s) => s.bar.includes(k) || s.more.includes(k));
    const always = states.length > 0 && states.every((s) => s.more.includes(k));
    const named = d.slot === "world" || d.slot === "image";
    if ((d.slot === "more" || named) !== always)
      out.push(`${d.id}: graph slot "${d.slot}", measured ${always ? "always in a menu" : "in the bar in some states"}`);
    const menu = e.menu ?? "";
    if (named ? menu !== `topbar-menu-${d.slot}` : menu !== "")
      out.push(`${d.id}: graph slot "${d.slot}", measured in ${menu || (always ? "⋯" : "the bar")}`);
  }
  return out;
}

describe("V10 lot 5 — the top bar of the UI graph held to the real page's measure", () => {
  test("the map is whole: 3 crafts × 4 modes × 2 widths, none refused", () => {
    expect(map.states.length).toBe(24);
    expect(new Set(map.states.map((s) => s.craft))).toEqual(new Set(["ranger", "f35", "a320"]));
  });

  test("negative witness: the graph as written says only what the bar shows and does", () => {
    expect(topbarMismatches(CURRENT_UI_GRAPH.topbar, map)).toEqual([]);
  });

  test("positive witnesses: a graph that lies is caught — a mode, a craft, a surface, the ⋯ slot, a missing entry", () => {
    const tb = CURRENT_UI_GRAPH.topbar;
    const patch = (id: string, p: Partial<TopbarAction>) => tb.map((t) => (t.id === id ? { ...t, ...p } : t));
    const cases: [string, TopbarAction[]][] = [
      ["mode", patch("tb-chip-sas", { shownInModes: ["ship", "free"] })],
      ["craft", patch("tb-chip-hold", { crafts: undefined })],
      ["surface", patch("tb-render", { opensSurface: "atlas" })],
      ["slot", patch("tb-music", { slot: "acts" })],
      // (MH3: an entry declared on the bar that the page keeps in Monde ▾, and one put in the wrong named menu)
      ["named menu", patch("tb-weather", { slot: "acts" })],
      ["which menu", patch("tb-capture", { slot: "world" })],
      ["missing", tb.filter((t) => t.id !== "tb-density")],
    ];
    for (const [what, g] of cases) expect([what, topbarMismatches(g, map).length > 0]).toEqual([what, true]);
  });
});

// (V10 lot 6: the bar in the game's other states — tests/e2e/topbar-states.e2e.test.ts — held the same way: each state the
// graph declares (CURRENT_UI_GRAPH.topbarStates) as the page measured it — the bar drawn or hidden, dimmed, its handle, its
// entries reachable, the state refused —, and every state measured declared)
interface StateMeasure {
  state: string;
  refused?: string;
  bar: boolean;
  handle: boolean;
  handleReach?: boolean;
  family?: string;
  dimmed: boolean;
  shown: number;
  reachable: number;
}
const statesMap = (await Bun.file(`${import.meta.dir}/../docs/progress/verification/topbar-states.json`).json()) as {
  states: StateMeasure[];
};

export function topbarStateMismatches(declared: readonly TopbarStateSpec[], measured: readonly StateMeasure[]): string[] {
  const out: string[] = [];
  for (const m of measured) {
    const d = declared.find((x) => x.state === m.state);
    if (!d) {
      out.push(`${m.state}: measured, not in the graph`);
      continue;
    }
    if ((d.bar === "shown") !== m.bar) out.push(`${m.state}: graph bar ${d.bar}, measured ${m.bar ? "shown" : "hidden"}`);
    if (!!d.dimmed !== m.dimmed)
      out.push(`${m.state}: graph ${d.dimmed ? "dimmed" : "not dimmed"}, measured ${m.dimmed ? "dimmed" : "not"}`);
    if (!!d.handle !== m.handle) out.push(`${m.state}: graph handle ${!!d.handle}, measured ${m.handle}`);
    if (d.handle && m.handleReach === false) out.push(`${m.state}: graph handle, measured drawn but not reachable`);
    if (d.family !== m.family) out.push(`${m.state}: graph family ${d.family}, measured ${m.family}`);
    const reach = m.shown > 0 && m.reachable === m.shown ? "all" : m.reachable === 0 ? "none" : "some";
    if (d.reachable !== reach) out.push(`${m.state}: graph reachable ${d.reachable}, measured ${reach} (${m.reachable}/${m.shown})`);
    if (!!d.refused !== !!m.refused)
      out.push(`${m.state}: graph ${d.refused ? "refused" : "entered"}, measured ${m.refused ? `refused (${m.refused})` : "entered"}`);
  }
  for (const d of declared) if (!measured.some((m) => m.state === d.state)) out.push(`${d.state}: in the graph, not measured`);
  return out;
}

describe("V10 lot 6 — the top bar's states held to the real page's measure", () => {
  const declared = CURRENT_UI_GRAPH.topbarStates ?? [];
  test("negative witness: every state as measured", () => {
    expect(statesMap.states.length).toBe(12);
    expect(topbarStateMismatches(declared, statesMap.states)).toEqual([]);
  });
  test("positive witnesses: a state declared wrong is caught — the bar, dimmed, the handle, reachable, refused, missing", () => {
    const patch = (s: string, p: Partial<TopbarStateSpec>) => declared.map((x) => (x.state === s ? { ...x, ...p } : x));
    const cases: [string, TopbarStateSpec[]][] = [
      ["bar", patch("replay", { bar: "shown" })],
      ["dimmed", patch("telescope", { dimmed: true })],
      ["handle", patch("bar-hidden", { handle: false })],
      ["family", patch("settings", { family: "play" })],
      ["handle reached", patch("telescope", { handle: true })],
      ["reachable", patch("pause", { reachable: "all" })],
      // (since MH2 the interface is hidden flying: a refusal declared where the page enters it is caught)
      ["refused", patch("interface-hidden", { refused: "a refusal the page does not make" })],
      ["missing", declared.filter((x) => x.state !== "telescope")],
    ];
    for (const [what, g] of cases) expect([what, topbarStateMismatches(g, statesMap.states).length > 0]).toEqual([what, true]);
  });
});
