import { afterEach, expect, test } from "bun:test";
import { type Param, checkArgs } from "../src/ai/tool-schema";
import { checkSetting } from "../src/ai/settings-tools";
import { gameTools } from "../src/ai/game-tools";
import type { Done } from "../src/crew/actions";
import { CommandDeck } from "../src/crew/command";
import { CrewCommands } from "../src/crew/commands";
import { setLang } from "../src/crew/lang";
import { unitsOf } from "../src/crew/units";
import { CREW_TOOLS, type CrewTool, crewSetting, readCrewCmd, type WheelNode } from "../src/net/crewcmd";
import { defaultSettings } from "../src/settings";
import { crewSettings, crewTools } from "../src/ui/crew-exec";
import { VESSELS } from "../src/vessels";
import { type El, withPage } from "./helpers/crew-panel";

// The « Commande » view against what carries its orders out (docs/PLAN-CREW-TOUS-APPAREILS.md L6 — src/crew/command.ts, commands.ts): the
// pages build themselves with a stand-in for the page, every control is worked, and what each sends is read by the pilot's own checks:
// the order's catalogue, the tool's schema, the setting's range. A value offered and refused there is a fault.

afterEach(() => setLang("en"));
type Sent = { act: string; args: Record<string, unknown> };
function deck() {
  const sent: Sent[] = [];
  const hear: ((m: { from: number; ev: Record<string, unknown> }) => void)[] = [];
  const net = { room: { slot: 2 }, on: (_: string, f: (typeof hear)[number]) => void hear.push(f), event() {} };
  const model = { selected: 0 };
  const actions = {
    send: async (act: string, args: Record<string, unknown>): Promise<Done> => (sent.push({ act, args }), { ok: true, msg: "✓" }) as never,
  };
  const page = <T>(f: () => T) => withPage(f);
  const tools = page(() => new CrewCommands(net as never, model as never, actions as never));
  const D = page(() => new CommandDeck(net as never, model as never, actions as never, tools, () => unitsOf("metric")));
  const tell = (ev: Record<string, unknown>) => page(() => hear.forEach((f) => f({ from: 0, ev: { to: 2, ...ev } })));
  const root = D.root as unknown as El;
  return { D, tools, sent, tell, page, all: () => root.all(), box: tools.box as unknown as El };
}
const taken = (s: Sent) => {
  const r = readCrewCmd({ v: 1, id: "a", to: 0, ...s });
  if (!r.ok) throw new Error(`${s.act} ${JSON.stringify(s.args)}: ${r.error}`);
};
const tabs = (d: ReturnType<typeof deck>) =>
  d
    .all()
    .filter((e) => e.className === "cmd-tab")
    .map((e) => e.dataset.tab);

test("its pages by craft: the fleet an aeroplane's, the settings every craft's, none on foot", () => {
  const d = deck();
  const at = (plane: boolean, id: string) => (d.page(() => d.D.setCraft(plane, id)), tabs(d));
  expect(at(true, "f35")).toEqual(["wheel", "fleet", "aircraft", "tools"]);
  expect(at(false, "h145")).toEqual(["wheel", "aircraft", "tools"]);
  // (a page open that the next craft has not: the wheel's)
  d.page(() => d.D.setTab("aircraft"));
  expect(at(false, "walker")).toEqual(["wheel", "tools"]);
  expect(d.D.tab).toBe("wheel");
});

test("the settings: every switch, choice and end of a range of every craft, taken by the pilot's own check; gone at the change", async () => {
  let worked = 0;
  for (const id of Object.keys(VESSELS)) {
    const S = defaultSettings();
    const d = deck();
    d.page(() => (d.D.show(true), d.D.setCraft(id === "f35" || id === "a320", id), d.D.setTab("aircraft")));
    const list = JSON.parse(JSON.stringify(crewSettings(S, id))) as { key: string; type: string; min?: number; max?: number }[];
    d.tell({ kind: "crew-settings", list });
    const rows = d.all().filter((e) => e.className === "cmd-set");
    // (grouped: the same ones, in another order)
    expect([id, rows.map((r) => r.dataset.key).sort()]).toEqual([id, list.map((x) => x.key).sort()]);
    for (const row of rows) {
      const said = d.sent.length;
      for (const e of row.all()) {
        if (e.tag === "button") d.page(() => e.onclick!());
        else if (e.tag === "input") {
          const { min, max, step } = e as unknown as { min: string; max: string; step: string };
          expect([row.dataset.key, Number(step) > 0]).toEqual([row.dataset.key, true]);
          for (const v of [min, max]) d.page(() => ((e.value = v), e.oninput!(), e.onchange!()));
        }
      }
      expect([row.dataset.key, d.sent.length > said]).toEqual([row.dataset.key, true]);
    }
    for (const s of d.sent) {
      worked++;
      taken(s);
      expect(s.act).toBe("set.aircraft");
      const { key, value } = s.args as { key: string; value: string };
      expect([id, key, crewSetting(key, id)]).toEqual([id, key, true]);
      const r = checkSetting(key, value, S);
      expect([id, key, value, r.ok ? "" : r.error]).toEqual([id, key, value, ""]);
    }
    // (another craft followed: these are not its settings)
    d.page(() => d.D.setCraft(false, "other"));
    expect(d.all().filter((e) => e.className === "cmd-set")).toEqual([]);
  }
  console.log(`  ${worked} settings sent`);
  expect(worked).toBeGreaterThan(200);
});

test("the wheel: a menu opened, a function run by its place and its name; a menu gone meanwhile leaves no dead page", () => {
  const d = deck();
  const w = (en: string, more: Partial<WheelNode> = {}): WheelNode => ({ l: { fr: `${en} (fr)`, en }, ...more });
  const tree = [w("Autopilot", { s: [w("Hold", { run: 1, on: 1 }), w("Off", { run: 1 })] }), w("Lights", { run: 1 })];
  d.page(() => d.D.show(true));
  d.tell({ kind: "crew-wheel", tree });
  const tiles = () => d.all().filter((e) => e.className.startsWith("cmd-tile") && e.tag === "button");
  expect(tiles().map((t) => t.dataset.path)).toEqual(["0", "1"]);
  d.page(() => tiles()[0]!.onclick!());
  expect(tiles().map((t) => t.dataset.path)).toEqual(["0/0", "0/1"]);
  d.page(() => tiles()[1]!.onclick!());
  expect(d.sent).toEqual([{ act: "wheel.run", args: { path: "0/1", label: "Off" } }]);
  d.sent.forEach(taken);
  d.tell({ kind: "crew-wheel", tree: [w("Lights", { run: 1 })] });
  expect(tiles().map((t) => t.dataset.path)).toEqual(["0"]);
});

/** the values a form's field offers: each of its list, the ends of its range, a word */
function offers(e: El, p: Param): string[] {
  if (e.tag === "select") return e.children.map((o) => o.value).filter(Boolean);
  if (e.tag === "textarea") return [p.type === "array" ? "[]" : "{}"];
  const { min, max } = e as unknown as { min?: string; max?: string };
  return p.type === "number" ? [min, max].filter((v): v is string => v !== undefined).concat(min || max ? [] : ["1"]) : ["a"];
}
test("the tools' forms: every value offered, one field at a time, taken by the tool's own schema", async () => {
  const d = deck();
  const specs = gameTools({ camera: {}, settings: {}, tools: {} } as never);
  const list = JSON.parse(JSON.stringify(crewTools(specs))) as CrewTool[];
  expect(new Set(list.map((t) => t.name))).toEqual(new Set(CREW_TOOLS));
  d.tell({ kind: "crew-tools", list });
  const sel = d.box.all().find((e) => e.tag === "select")!;
  let tried = 0;
  for (const T of list) {
    d.page(() => ((sel.value = T.name), sel.onchange!()));
    const rows = d.box.all().filter((e) => e.className === "cmd-field");
    expect(rows.length).toBe(Object.keys(T.params).length);
    const controls = rows.map((r) => {
      const name = r.children[0]!.textContent.replace(" *", "");
      return { name, e: r.children[1]!, p: T.params[name]!, need: T.required.includes(name) };
    });
    for (const c of controls)
      for (const v of offers(c.e, c.p)) {
        for (const o of controls) o.e.value = o.need && o !== c ? offers(o.e, o.p)[0]! : "";
        c.e.value = v;
        const n = d.sent.length;
        await d.tools.send();
        expect([T.name, c.name, v, d.sent.length]).toEqual([T.name, c.name, v, n + 1]);
        const s = d.sent.at(-1)!;
        taken(s);
        const args = JSON.parse(String(s.args.args)) as Record<string, unknown>;
        expect(Object.hasOwn(args, c.name)).toBeTrue();
        const chk = checkArgs(specs.find((x) => x.name === T.name)!, args);
        expect([T.name, c.name, v, chk.ok ? "" : chk.error]).toEqual([T.name, c.name, v, ""]);
        tried++;
      }
  }
  console.log(`  ${tried} values sent by ${list.length} forms`);
  expect(tried).toBeGreaterThan(200);
});

test("witness: a value the form offers and the tool refuses is seen; an unreadable object is said, not sent", async () => {
  const d = deck();
  const T: CrewTool = {
    name: "fleet",
    about: "",
    params: { action: { type: "string", enum: ["never"] }, at: { type: "object", properties: {} } },
    required: [],
  };
  d.tell({ kind: "crew-tools", list: [T] });
  const sel = d.box.all().find((e) => e.tag === "select")!;
  d.page(() => ((sel.value = "fleet"), sel.onchange!()));
  const [action, at] = d.box
    .all()
    .filter((e) => e.className === "cmd-field")
    .map((r) => r.children[1]!);
  action!.value = "never";
  await d.tools.send();
  const spec = gameTools({ camera: {}, settings: {}, tools: {} } as never).find((x) => x.name === "fleet")!;
  expect(checkArgs(spec, JSON.parse(String(d.sent[0]!.args.args))).ok).toBeFalse();
  at!.value = "{ no";
  expect(await d.tools.send()).toBeFalse();
  expect(d.sent.length).toBe(1);
  expect((d.box.all().find((e) => e.className === "cmd-out small") as El).textContent).toBe("Unreadable JSON");
});
