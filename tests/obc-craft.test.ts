// Every craft has its on-board computer (src/obc/craft.ts, docs/PLAN-LINUX-OBC.md §8.2): one line a craft, and each thing it promises
// exists — its telemetry block, its orders (one of the game's tools, its arguments accepted, never one a guest is refused), its programs
// (in the catalogue, in the files served, known of the Rust binary). A craft added without its line does not compile; these tests see
// the line that promises what is not there.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { Tool } from "../src/ai/agent";
import { gameTools } from "../src/ai/game-tools";
import { checkArgs } from "../src/ai/tool-schema";
import { CUT, ObcAuthority } from "../src/obc/authority";
import { guestRefusal } from "../src/obc/bh-rpc";
import { rpcReads } from "../src/obc/bridge";
import { CRAFT_BLOCKS, craftOf, craftSheet, modeCall, OBC_CRAFT, type ObcCraft, orderCall } from "../src/obc/craft";
import { emptyTelemetry, parseObcCommand } from "../src/obc/protocol";
import { findObcScript, OBC_SCRIPT_FILES } from "../src/obc/scripts-catalog";
import { answerOf } from "../src/obc/sim-adapter";
import { VESSELS, type VesselId } from "../src/vessels";

// biome-ignore lint/suspicious/noExplicitAny: only the tools' names and schemas are read, never run
const TOOLS = new Map<string, Tool>(gameTools({ log: () => [] } as any).map((t) => [t.name, t]));
const RUST = readFileSync(`${import.meta.dir}/../rust/obc-suite/crates/obc-rs/src/main.rs`, "utf8");

/** What a craft's line promises and does not have. */
function holes(C: ObcCraft): string[] {
  const out: string[] = [];
  if (!(C.block in emptyTelemetry())) out.push(`no telemetry block ${C.block}`);
  for (const id of [C.cli, C.tui, C.fb]) {
    const s = findObcScript(id);
    if (!s) out.push(`no program ${id}`);
    else {
      if (!(OBC_SCRIPT_FILES as readonly string[]).includes(s.name)) out.push(`${s.name} is not served`);
      if (!RUST.includes(`("${s.name}"`)) out.push(`${s.name} is not in obc-rs`);
    }
  }
  if (Object.keys(C.orders).length < 8) out.push("fewer than eight orders");
  for (const [id, x] of Object.entries(C.orders)) {
    if (!parseObcCommand({ kind: "order", id, ...(x.value ? { value: x.value.max } : {}) })) out.push(`${id}: refused by the protocol`);
    const tool = TOOLS.get(x.tool);
    if (!tool) {
      out.push(`${id}: no tool ${x.tool}`);
      continue;
    }
    for (const v of x.value ? [x.value.min, x.value.max] : [null]) {
      const args = v === null ? x.args : { ...x.args, [x.value!.arg]: v };
      const chk = checkArgs(tool, args);
      if (!chk.ok) out.push(`${id}: ${chk.error}`);
      else if (guestRefusal(tool, chk.args)) out.push(`${id}: a guest is refused it`);
    }
  }
  return out;
}

describe("each craft's on-board computer", () => {
  test("every craft has one, and what its line promises exists", () => {
    expect(Object.keys(OBC_CRAFT).sort()).toEqual(Object.keys(VESSELS).sort());
    for (const v of Object.keys(OBC_CRAFT) as VesselId[]) expect({ craft: v, holes: holes(OBC_CRAFT[v]) }).toEqual({ craft: v, holes: [] });
    // (no block nobody fills)
    expect([...new Set(Object.values(OBC_CRAFT).map((c) => c.block))].sort()).toEqual([...CRAFT_BLOCKS].sort());
    // (a cockpit's screen, or why not)
    for (const c of Object.values(OBC_CRAFT)) expect(("at" in c.screen ? c.screen.at : c.screen.none).length).toBeGreaterThan(10);
  });

  test("a line that promises what is not there is seen (witnesses)", () => {
    const C = OBC_CRAFT.h145;
    const bad = (x: Partial<ObcCraft>) => holes({ ...C, ...x }).join("; ");
    expect(bad({ tui: "heli-tui" })).toContain("no program heli-tui");
    expect(bad({ block: "rocket" as never })).toContain("no telemetry block");
    const order = (o: object) => bad({ orders: { ...C.orders, x: { says: "x", tool: "helicopter", args: {}, ...o } } });
    expect(order({ tool: "f35_radar" })).toContain("x: no tool f35_radar");
    expect(order({ args: { action: "fly_away" } })).toContain("x: ");
    expect(order({ args: { action: "ap" }, value: { arg: "hdg", min: 0, max: 9999, unit: "" } })).toContain("x: ");
    expect(order({ tool: "saves", args: { action: "load" } })).toContain("a guest is refused it");
    expect(order({ args: { action: "land" } })).toBe("");
  });

  test("an order carries its number, within its bounds, and nothing else", () => {
    expect(orderCall("h145", "hdg", 270)).toEqual({ tool: "helicopter", args: { action: "ap", hdg: 270 } });
    expect(orderCall("h145", "land")).toEqual({ tool: "helicopter", args: { action: "land" } });
    expect(orderCall("shuttle", "count")).toEqual({ tool: "launch_pad", args: { action: "start" } });
    expect(orderCall("shuttle", "count", 31)).toEqual({ tool: "launch_pad", args: { action: "start", from: 31 } });
    for (const [v, id, n] of [
      ["h145", "hdg", 361],
      ["h145", "hdg", -1],
      ["h145", "hdg", Number.NaN],
      ["h145", "hdg", undefined],
      ["h145", "constructor", 1],
      ["ec130", "doors_open", undefined],
      ["endurance", "land", undefined],
      ["kestrel", "land", undefined],
    ] as const)
      expect(typeof orderCall(v, id, n), `${v} ${id} ${n}`).toBe("string");
  });

  test("the protocol's older words are this craft's own orders, or said why not", () => {
    expect(modeCall("f35", "autopilot", "ils")).toEqual({ tool: "approach", args: { action: "ils" } });
    expect(modeCall("a320", "autopilot", "goAround")).toEqual({ tool: "approach", args: { action: "goaround" } });
    expect(modeCall("f35", "autopilot", "ap")).toEqual({ tool: "jet_autopilot", args: { ap: true } });
    expect(modeCall("f35", "autopilot", "off")).toEqual({ tool: "jet_autopilot", args: { ap: false } });
    expect(modeCall("h145", "autopilot", "none")).toEqual({ tool: "helicopter", args: { action: "ap", release: true } });
    expect(modeCall("drone", "autopilot", "off")).toEqual({ tool: "drone", args: { action: "althold", on: false } });
    expect(modeCall("ranger", "autopilot", "transfer")).toEqual({ tool: "autopilot", args: { mode: "transfer" } });
    expect(modeCall("ranger", "hold", "off")).toEqual({ tool: "hold", args: { direction: "none" } });
    for (const [v, k, m] of [
      ["ranger", "autopilot", "ils"],
      ["a320", "autopilot", "tf"],
      ["f35", "hold", "prograde"],
      ["h145", "autopilot", "circularize"],
      ["nothing", "hold", "prograde"],
    ] as const)
      expect(typeof modeCall(v, k, m), `${v} ${k} ${m}`).toBe("string");
  });

  test("each order's number: its two bounds taken, one step past them refused, none asked for in words", () => {
    for (const [v, C] of Object.entries(OBC_CRAFT))
      for (const [id, o] of Object.entries(C.orders)) {
        if (!o.value) continue;
        const { min, max, arg } = o.value;
        for (const x of [min, max]) expect({ v, id, x, call: orderCall(v, id, x) }).toMatchObject({ call: { args: { [arg]: x } } });
        for (const x of [min - 0.01, max + 0.01])
          expect({ v, id, x, said: typeof orderCall(v, id, x) }).toEqual({ v, id, x, said: "string" });
      }
  });

  test("each order is read whole on its craft's display: its words and its bounds (craft_tui.rs: 50 columns kept for the figures)", () => {
    for (const [v, C] of Object.entries(OBC_CRAFT)) {
      const cols = "term" in C.screen ? C.screen.term?.[0] : undefined;
      if (!cols) continue;
      const room = cols - (cols < 76 ? 4 : 54);
      for (const o of Object.values(C.orders)) {
        const said = `${o.says}${o.value ? `  ${o.value.min}…${o.value.max} ${o.value.unit}`.trimEnd() : ""}`;
        expect({ v, said, fits: said.length <= room }).toEqual({ v, said, fits: true });
      }
    }
  });

  test("the sheet a program reads: its orders, their bounds, no tool's name", () => {
    const s = craftSheet("drone");
    expect(s).toMatchObject({ name: "Drone", block: "drone", stick: false });
    expect(s.orders).toContainEqual({ id: "gimbal", says: "Gimbal tilt (photo drone)", value: { min: -90, max: 60, unit: "deg" } });
    expect(JSON.stringify(s)).not.toContain("tool");
    expect(craftOf("toString")).toBeNull();
  });
});

describe("who has the controls", () => {
  test("Backspace cuts the guest until the pilot turns to it again; it reads all along", () => {
    const a = new ObcAuthority();
    expect(a.take()).toBe(false); // (it commanded nothing: nothing to say)
    a.give();
    expect(a.refusal("flight")).toBeNull();
    expect(a.take()).toBe(true);
    expect(a.isCut()).toBe(true);
    expect(a.refusal("flight")).toBe(CUT);
    expect(a.refusal("flight", false)).toBe(CUT);
    expect(a.take()).toBe(false);
    // (given back, and nothing commanded since: nothing let go)
    a.give();
    expect(a.take()).toBe(false);
    a.give();
    expect(a.refusal("flight")).toBeNull();
  });
  test("it commands the craft flown, no other: on foot, watching, looking round, it reads", () => {
    const a = new ObcAuthority();
    for (const x of ["free", "foot", "spectator", "passenger"] as const) {
      expect(a.refusal(x)).toContain("commands nothing");
      expect(a.refusal(x, false)).toBeNull();
    }
  });
  test("what only reads", () => {
    for (const op of ["ls", "get", "tools", "search", "catalog"] as const) expect(rpcReads({ op })).toBe(true);
    for (const op of ["set", "call", "eval", "order"] as const) expect(rpcReads({ op })).toBe(false);
    expect(rpcReads({ op: "mcdu" })).toBe(true);
    expect(rpcReads({ op: "mcdu", action: "lsk" })).toBe(false);
    expect(rpcReads({ op: "tool", name: "weapons" })).toBe(false);
  });
  test("a tool's answer in a line, with what the game said", () => {
    expect(answerOf("autopilot hover engaged")).toBe("autopilot hover engaged");
    expect(answerOf({ result: "done", game: ["Hover", "Held"] })).toBe("Hover · Held");
    expect(answerOf({ result: "ok", game: ["Held"] })).toBe("ok · Held");
    expect(answerOf(undefined)).toBe("done");
    expect(answerOf("x".repeat(900)).length).toBe(400);
  });
});
