// Contract: what the on-board computer's programs ask of the game exists. The guest's programs — Rust, Node, Python, shell, the pilot kit's
// pages — name the game's tools, the protocol's modes and the craft's orders in plain text, which no compiler checks: before 28 Dec 2026
// the F-35's console asked for `f35_radar` and `f35_weapons`, tools that never were, and its keys did nothing. Every call written there is
// read out here and checked against the game's own tools (their names, their arguments, their enums) and OBC_CRAFT.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { gameTools } from "../src/ai/game-tools";
import { OBC_CRAFT } from "../src/obc/craft";
import { parseObcCommand } from "../src/obc/protocol";

const root = `${import.meta.dir}/..`;
// biome-ignore lint/suspicious/noExplicitAny: only the tools' names and schemas are read, never run
const TOOLS = new Map(gameTools({ log: () => [] } as any).map((t) => [t.name, t]));
const ORDERS = new Set(Object.values(OBC_CRAFT).flatMap((c) => Object.keys(c.orders)));

type Call = { at: string; what: "tool" | "order" | "autopilot" | "hold"; name: string; args: Map<string, string | null> | null };

/** The keys of a literal object written at `i` (`{ "a": "b", c: x }`), each value's text when it is a literal, else null; null: no literal. */
function literal(src: string, i: number): Map<string, string | null> | null {
  const open = /^[\s,]*(?:&?json!\(\s*)?\{/.exec(src.slice(i, i + 40));
  if (!open) return null;
  let k = i + open[0].length;
  const out = new Map<string, string | null>();
  let depth = 0;
  let quote = "";
  let part = "";
  const parts: string[] = [];
  for (; k < src.length; k++) {
    const c = src[k]!;
    if (quote) {
      if (c === quote && src[k - 1] !== "\\") quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if ("{[(".includes(c)) depth++;
    else if ("}])".includes(c)) {
      if (depth-- === 0) break;
    } else if (c === "," && depth === 0) {
      parts.push(part);
      part = "";
      continue;
    }
    part += c;
  }
  parts.push(part);
  for (const p of parts.map((x) => x.trim()).filter(Boolean)) {
    const m = /^["']?([A-Za-z_]\w*)["']?\s*(?::\s*([\s\S]*))?$/.exec(p);
    if (!m) continue;
    const v = (m[2] ?? "").trim();
    out.set(m[1]!, /^(".*"|'.*'|-?\d+(\.\d+)?|true|false|True|False)$/.test(v) ? v.replace(/^['"]|['"]$/g, "") : null);
  }
  return out;
}

export function callsOf(file: string, src: string): Call[] {
  const out: Call[] = [];
  const line = (i: number) => `${file}:${src.slice(0, i).split("\n").length}`;
  for (const m of src.matchAll(/\b(?:tars_tool(?:_result)?|bhTool|bh_tool|barsTool|tool)\(\s*["']([a-z_0-9]+)["']/g))
    out.push({ at: line(m.index), what: "tool", name: m[1]!, args: literal(src, m.index + m[0].length) });
  // (bh-tui's table)
  for (const m of src.matchAll(/QuickExec::Tool \{\s*name: "([a-z_0-9]+)"\.into\(\),\s*args: /g))
    out.push({ at: line(m.index), what: "tool", name: m[1]!, args: literal(src, m.index + m[0].length) });
  // (a shell's line: bh tool approach action=list field=LFPB)
  for (const m of src.matchAll(/\b(?:bh tool|tars --tool) ([a-z_0-9]+)((?: [A-Za-z]+=[^\s`"'|&;)]+)*)/g)) {
    const kv = [...m[2]!.matchAll(/ ([A-Za-z]+)=(\S+)/g)].map((x) => [x[1]!, /[<$[]/.test(x[2]!) ? null : x[2]!] as const);
    out.push({ at: line(m.index), what: "tool", name: m[1]!, args: kv.length ? new Map(kv) : null });
  }
  for (const m of src.matchAll(/\bset_?(autopilot|hold)\(\s*["'](\w+)["']/gi))
    out.push({ at: line(m.index), what: m[1]!.toLowerCase() as "autopilot" | "hold", name: m[2]!, args: null });
  for (const m of src.matchAll(/\border(?:_result)?\(\s*["']([a-z0-9_]+)["']/g))
    out.push({ at: line(m.index), what: "order", name: m[1]!, args: null });
  return out;
}

/** What is wrong with a call; null: nothing. */
export function wrong(c: Call): string | null {
  if (c.what === "order") return ORDERS.has(c.name) ? null : `${c.at}: no craft has the order "${c.name}"`;
  if (c.what !== "tool") return parseObcCommand({ kind: c.what, mode: c.name }) ? null : `${c.at}: no ${c.what} "${c.name}"`;
  const t = TOOLS.get(c.name);
  if (!t) return `${c.at}: no tool "${c.name}"`;
  for (const [k, v] of c.args ?? []) {
    const p = t.params?.[k] as { type: string; enum?: readonly string[]; minimum?: number; maximum?: number } | undefined;
    if (!p) return `${c.at}: ${c.name} takes no "${k}" (${Object.keys(t.params ?? {}).join(", ")})`;
    if (v === null) continue;
    if (p.enum && !p.enum.includes(v)) return `${c.at}: ${c.name} ${k}="${v}" is none of ${p.enum.join(", ")}`;
    if (p.type === "number" && !(Number(v) >= (p.minimum ?? -Infinity) && Number(v) <= (p.maximum ?? Infinity)))
      return `${c.at}: ${c.name} ${k}=${v} is out of bounds`;
  }
  for (const r of t.required ?? []) if (c.args && !c.args.has(r)) return `${c.at}: ${c.name} needs "${r}"`;
  return null;
}

const files = [
  ...new Bun.Glob("rust/obc-suite/crates/**/*.rs").scanSync(root),
  ...new Bun.Glob("scripts/obc/**/*").scanSync(root),
].sort();
const calls = files.flatMap((f) => callsOf(f, readFileSync(`${root}/${f}`, "utf8")));

test("every tool, mode and order the guest's programs name is the game's, its arguments too", () => {
  expect(calls.length).toBeGreaterThan(60);
  expect(calls.map(wrong).filter(Boolean)).toEqual([]);
});

test("the reader sees what it is made for (witnesses: the calls of before, one of each kind)", () => {
  const bad = (src: string) => callsOf("x", src).map(wrong)[0] ?? "nothing seen";
  expect(bad(`bus.tars_tool("f35_radar", &json!({ "action": "lock_next" }))`)).toContain('no tool "f35_radar"');
  expect(bad(`bus.tars_tool("weapons", &json!({ "action": "lock_next" }))`)).toContain("is none of");
  expect(bad(`bus.bhTool("jet_autopilot", { altitude: 3000 })`)).toContain('takes no "altitude"');
  expect(bad(`bus.bh_tool("weapons", {"mode": "RWS"})`)).toContain('needs "action"');
  expect(bad("`bh tool approach action=lists`")).toContain("is none of");
  expect(bad(`bus.set_autopilot("autoland")`)).toContain("no autopilot");
  expect(bad(`bus.order("warp_nine")`)).toContain("no craft has the order");
  // (and lets the right ones pass)
  for (const ok of [
    `bus.tars_tool("weapons", &json!({ "action": "radar", "mode": modes[i] }))`,
    `bus.bhTool("jet_autopilot", { ap: true })`,
    "`bh tool approach action=list field=<ICAO>`",
    `bus.order("gear_down")`,
  ])
    expect(callsOf("x", ok).map(wrong), ok).toEqual([null]);
});
