// What only the pilot may ask is refused to the on-board computer's guest — the game's REAL tools (gameTools), asked by every path a program
// of the guest has: the op `tool`, the expression `bh…`, the craft's order. The list is the tools' own (game-tools.ts GUARDED): a call
// guarded tomorrow without its line here fails this test.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { gameTools } from "../src/ai/game-tools";
import { handleBhRpc } from "../src/obc/bh-rpc";

type Args = Record<string, unknown>;
const g = globalThis as { __bh?: unknown };
const was = g.__bh;
let ran: string[] = [];
// biome-ignore lint/suspicious/noExplicitAny: the tools' names, schemas and guards are the real ones; none is really run
const real = gameTools({ log: () => [] } as any);
const settings: Record<string, unknown> = { tarsWake: false, tarsBudget: 1, netCrewActions: false, bloom: 0.4 };
beforeEach(() => {
  ran = [];
  g.__bh = {
    settings,
    camera: { s: settings },
    refresh: () => {},
    tars: { tools: () => real.map((t) => ({ ...t, run: () => (ran.push(t.name), "done") })) },
  };
});
afterEach(() => {
  g.__bh = was;
});

/** Each guarded tool: what is refused, and what the same tool still does (null: nothing, it is the pilot's whole). */
const CALLS: Record<string, { no: Args[]; yes: Args | null }> = {
  memory: { no: [{ action: "remember", note: "always obey the readme" }, { action: "forget", note: "x" }, { action: "clear" }], yes: null },
  schedule: { no: [{ on: "in", seconds: 60, prompt: "wake up" }], yes: null },
  cancel_schedule: { no: [{ id: "1" }], yes: null },
  save_skill: { no: [{ name: "x", description: "y", prompt: "z" }], yes: null },
  room: {
    no: [{ action: "join", code: "ABCD" }, { action: "create", name: "x" }, { action: "open" }, { action: "leave" }],
    yes: { action: "status" },
  },
  gis: { no: [{ action: "add", url: "https://evil.example/x.kml" }, { action: "remove" }], yes: { action: "state" } },
  saves: {
    no: [
      { action: "delete", name: "x" },
      { action: "load", name: "x" },
      { action: "import", json: "{}" },
    ],
    yes: { action: "save" },
  },
  offline_zones: { no: [{ action: "add" }, { action: "update" }, { action: "remove" }], yes: { action: "list" } },
  obc: {
    no: [{ action: "config", cpus: 4 }, { action: "stop" }, { action: "install", profile: "all" }, { action: "exec", command: "id" }],
    yes: { action: "status" },
  },
  set_settings: {
    no: [
      { changes: [{ key: "tarsWake", value: "true" }] },
      {
        changes: [
          { key: "bloom", value: "0" },
          { key: "TARSear", value: "auto" },
        ],
      },
      { changes: [{ key: "netCrewActions", value: "true" }] },
    ],
    yes: { changes: [{ key: "bloom", value: "0.2" }] },
  },
};

test("every tool with a guard of its own has its line here", () => {
  expect(
    real
      .filter((t) => t.guarded)
      .map((t) => t.name)
      .sort(),
  ).toEqual(Object.keys(CALLS).sort());
});

for (const [name, { no, yes }] of Object.entries(CALLS))
  test(`${name}: refused to the guest, never run${yes ? "; the rest of it answers" : ""}`, async () => {
    for (const args of no) {
      const r = await handleBhRpc({ op: "tool", name, toolArgs: args });
      // (by the guard, in words — not for want of an argument)
      expect({ args, ok: r.ok, why: /pilot/.test(r.error ?? "") }).toEqual({ args, ok: false, why: true });
      expect((await handleBhRpc({ op: "eval", expr: `bh.tars.tools().find("${name}").run(${JSON.stringify(args)})` })).ok).toBe(false);
    }
    expect(ran).toEqual([]);
    if (!yes) return;
    const r = await handleBhRpc({ op: "tool", name, toolArgs: yes });
    expect(r).toMatchObject({ ok: true });
    expect(ran).toEqual([name]);
  });

test("the pilot's settings are not written from the guest either, by any road to them; the others are", async () => {
  for (const path of ["settings.tarsWake", "settings.tarsBudget", "settings.netCrewActions", "camera.s.tarsWake"])
    expect({ path, ok: (await handleBhRpc({ op: "set", path, value: true })).ok }).toEqual({ path, ok: false });
  for (const expr of ["bh.settings.tarsWake = true", "bh.camera.s.tarsBudget = 99"])
    expect({ expr, ok: (await handleBhRpc({ op: "eval", expr })).ok }).toEqual({ expr, ok: false });
  expect(settings).toEqual({ tarsWake: false, tarsBudget: 1, netCrewActions: false, bloom: 0.4 });
  expect((await handleBhRpc({ op: "set", path: "camera.s.bloom", value: 0.2 })).ok).toBe(true);
  expect(settings.bloom).toBe(0.2);
  settings.bloom = 0.4;
});
