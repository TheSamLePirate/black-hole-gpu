import { describe, expect, test } from "bun:test";
import { gameTools } from "../src/ai/game-tools";
import { VESSELS } from "../src/vessels";
import { ACTS, CREW_TOOLS, crewSetting, NEVER, readCrewCmd } from "../src/net/crewcmd";
import { EVENT_MAX } from "../src/net/client";
import { crewSettings, crewTools, wheelAt, wheelTree } from "../src/ui/crew-exec";
import { defaultSettings } from "../src/settings";

// Crew « tout sauf le manche » (docs/PLAN-GUERRE-AAA.md W10, Sam 2 Dec 2026): the console runs any of the game's own tools of CREW_TOOLS
// by the act « tool.run » — never the stick, the throttle, a key, the craft, the time, the saves —, the pilot's wheel (« wheel.run ») and
// the aircraft's settings alone (« set.aircraft »). Each catalogue (`crew-tools`, `crew-settings`) fits one room event.

const host = { camera: {}, settings: {}, tools: {} } as unknown as Parameters<typeof gameTools>[0];

describe("the crew's game tools (W10)", () => {
  test("every tool of CREW_TOOLS exists, none of NEVER is one", () => {
    const names = new Set(gameTools(host).map((t) => t.name));
    for (const n of CREW_TOOLS) expect(names.has(n)).toBe(true);
    for (const n of NEVER) expect((CREW_TOOLS as readonly string[]).includes(n)).toBe(false);
    expect((CREW_TOOLS as readonly string[]).includes("controls")).toBe(false);
  });

  test("the catalogue sent to the console fits one event", () => {
    const list = crewTools(gameTools(host));
    const json = JSON.stringify({ type: "event", ev: { kind: "crew-tools", to: 3, list } });
    console.log(`  ${list.length} tools, ${json.length} characters (at most ${EVENT_MAX})`);
    expect(list.length).toBe(CREW_TOOLS.length);
    expect(json.length + 16).toBeLessThan(EVENT_MAX);
    const fleet = list.find((t) => t.name === "fleet")!;
    expect(fleet.params.action).toBeDefined();
    expect(JSON.stringify(fleet.params)).not.toContain("description");
  });

  test("tool.run: a crew tool by name, its arguments a JSON object; another tool refused at the door", () => {
    expect(ACTS["tool.run"].fam).toBe("game");
    const ok = readCrewCmd({ v: 1, id: "a", to: 0, act: "tool.run", args: { name: "fleet", args: '{"action":"status"}' } });
    expect(ok.ok).toBe(true);
    const no = readCrewCmd({ v: 1, id: "b", to: 0, act: "tool.run", args: { name: "controls", args: '{"throttle":1}' } });
    expect(no.ok).toBe(false);
  });
});

describe("the wheel and the aircraft's settings for the crew (W10)", () => {
  const ran: string[] = [];
  const W = [
    { label: { fr: "Patrouille", en: "Flight" }, sub: [{ label: { fr: "Rejoindre", en: "Rejoin" }, run: () => ran.push("rejoin") }] },
    { label: { fr: "Extincteur", en: "Extinguisher" }, on: true, run: () => ran.push("fire") },
  ];
  test("the wheel told as its tree, a function found by its place", () => {
    const tree = wheelTree(W);
    expect(tree[0]!.s![0]!.l.fr).toBe("Rejoindre");
    expect(tree[0]!.run).toBeUndefined();
    expect(tree[1]!.on).toBe(1);
    expect(wheelAt(W, "0/0")?.label.en).toBe("Rejoin");
    expect(wheelAt(W, "2")).toBeNull();
    expect(wheelAt(W, "0/x")).toBeNull();
  });
  test("only the aircraft's settings, each with its choices or range", () => {
    expect(crewSetting("f35Variant")).toBe(true);
    expect(crewSetting("wingmen")).toBe(true);
    expect(crewSetting("quality")).toBe(false);
    expect(crewSetting("f35")).toBe(false);
    const list = crewSettings(defaultSettings(), "f35");
    console.log(`  ${list.length} aircraft settings; ${JSON.stringify(list).length} characters`);
    expect(list.length).toBeGreaterThan(10);
    expect(list.every((x) => crewSetting(x.key))).toBe(true);
    expect(list.find((x) => x.key === "f35Variant")?.options?.length).toBe(2);
    expect(JSON.stringify({ kind: "crew-settings", to: 3, list }).length + 40).toBeLessThan(EVENT_MAX);
  });
  test("each craft its own settings, never another's; each list fits one room event", () => {
    const of = Object.fromEntries(Object.keys(VESSELS).map((id) => [id, crewSettings(defaultSettings(), id)]));
    for (const [id, list] of Object.entries(of)) {
      expect([id, list.length > 0]).toEqual([id, true]);
      expect(JSON.stringify({ kind: "crew-settings", to: 3, list }).length + 40).toBeLessThan(EVENT_MAX);
    }
    const keys = (id: string) => of[id]!.map((x) => x.key);
    expect(keys("h145")).toEqual(["heliAssist", "heliProtect"]);
    expect(keys("a320").some((k) => k.startsWith("f35"))).toBeFalse();
    expect(keys("ranger")).toContain("spaceAssist");
    expect(keys("shuttle")).toContain("shuttleEngineer");
    expect(crewSetting("f35Variant", "a320")).toBeFalse();
    // (where the Endurance orbits: a place given to it, never the crew's)
    expect(keys("endurance").filter((k) => /Orbit|Phase|Incl|Node|Size/.test(k))).toEqual([]);
    // (a craft not known here: none)
    expect(crewSetting("f35Variant", "x-wing")).toBeFalse();
  });
});
