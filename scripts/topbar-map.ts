#!/usr/bin/env bun
// The top bar's measured map (docs/PLAN-VERIFICATION-REELLE.md V10 lot 5): the e2e topbar-map's report
// (remote-results/topbar-map/report.json) condensed into docs/progress/verification/topbar-map.json — committed, read by
// tests/topbar-measured.test.ts, which holds the UI graph's declared bar (src/ui/graph/current.ts) to it, and by the
// reorganisation's questions to Sam. Usage: bun scripts/topbar-map.ts [--machine NAME]
import { writeFileSync } from "node:fs";

interface Item {
  key: string;
  id: string;
  testid: string;
  label: string;
  group: string;
  inMore: boolean;
  menu?: string;
  shown: boolean;
}
interface Effect {
  key: string;
  craft: string;
  mode: string;
  opened: string[];
  windows: string[];
  flags: string[];
  z: number | null;
  escCloses: boolean | null;
  reachable: boolean | null;
  clickCloses: boolean | null;
  render?: number;
  left: string[];
  error?: string;
}
const r = (await Bun.file("remote-results/topbar-map/report.json").json()) as {
  inventory: { craft: string; mode: string; width: number; refused?: string; items: Item[] }[];
  effects: Effect[];
  errors: unknown[];
};
const machine = process.argv.includes("--machine") ? process.argv[process.argv.indexOf("--machine") + 1] : "M1 Max (this Mac)";
const commit = (await Bun.$`git rev-parse --short HEAD`.text()).trim();

const entries: Record<
  string,
  {
    id: string;
    testid: string;
    label: string;
    group: string;
    /** craft → the modes it is shown in (in the bar or in ⋯) */
    shown: Record<string, string[]>;
    /** craft/mode/width where it is in ⋯ (or in its named menu) */
    inMore: string[];
    /** the named menu that holds it (PLAN-MENU-HAUT MH3), "" for ⋯ or none */
    menu: string;
    /** what a click does, per craft/mode */
    effects: Record<string, Omit<Effect, "key" | "craft" | "mode">>;
  }
> = {};
for (const inv of r.inventory)
  for (const it of inv.items) {
    if (!it.shown) continue;
    const e = (entries[it.key] ??= {
      id: it.id,
      testid: it.testid,
      label: it.label,
      group: it.group,
      shown: {},
      inMore: [],
      menu: "",
      effects: {},
    });
    if (it.menu) e.menu = it.menu;
    const ms = (e.shown[inv.craft] ??= []);
    if (!ms.includes(inv.mode)) ms.push(inv.mode);
    if (it.inMore) e.inMore.push(`${inv.craft}/${inv.mode}/${inv.width}`);
  }
for (const f of r.effects) {
  const { key, craft, mode, ...rest } = f;
  if (entries[key]) entries[key]!.effects[`${craft}/${mode}`] = rest;
}
const out = {
  source: "tests/e2e/topbar-map.e2e.test.ts (remote-results/topbar-map/report.json)",
  date: new Date().toISOString().slice(0, 16) + "Z",
  commit,
  machine,
  states: r.inventory.map((i) => ({
    craft: i.craft,
    mode: i.mode,
    width: i.width,
    refused: i.refused,
    bar: i.items.filter((x) => x.shown && !x.inMore).map((x) => x.key),
    more: i.items.filter((x) => x.inMore).map((x) => x.key),
  })),
  entries,
  errors: r.errors,
};
writeFileSync("docs/progress/verification/topbar-map.json", `${JSON.stringify(out, null, 1)}\n`);
console.log(`topbar-map.json: ${out.states.length} states, ${Object.keys(entries).length} entries, ${r.effects.length} clicks (${commit})`);
for (const [k, e] of Object.entries(entries))
  console.log(
    `  ${k.padEnd(20)} ${e.group.padEnd(22)} ${Object.entries(e.shown)
      .map(([c, m]) => `${c}:${m.join("+")}`)
      .join("  ")}`,
  );

// (the bar in the game's other states — tests/e2e/topbar-states.e2e.test.ts, V10 lot 6 — when its report is there)
const statesFile = Bun.file("remote-results/topbar-states/report.json");
if (await statesFile.exists()) {
  const s = (await statesFile.json()) as {
    measures: {
      state: string;
      refused?: string;
      flags: string[];
      bar: boolean;
      handle: boolean;
      handleReach?: boolean;
      family?: string;
      dimmed: boolean;
      shown: string[];
      more: string[];
      reachable: string[];
    }[];
    errors: unknown[];
  };
  const states = s.measures.map((m) => ({
    state: m.state,
    refused: m.refused,
    flags: m.flags,
    family: m.family,
    bar: m.bar,
    handle: m.handle,
    handleReach: m.handleReach,
    dimmed: m.dimmed,
    shown: m.shown.length,
    more: m.more.length,
    reachable: m.reachable.length,
  }));
  writeFileSync(
    "docs/progress/verification/topbar-states.json",
    `${JSON.stringify({ source: "tests/e2e/topbar-states.e2e.test.ts", date: out.date, commit, machine, states, errors: s.errors }, null, 1)}\n`,
  );
  console.log(`topbar-states.json: ${states.length} states`);
}
