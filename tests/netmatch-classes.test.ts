import { describe, expect, test } from "bun:test";
import { Glob } from "bun";

// A match's own screens are styled by their own sheets alone (ui/netmatch.css, the room panel's ui/netpanel.css): a class they make
// that another sheet also styles is styled by both. Found by the e2e drone-room (PLAN-DRONE-SIM-AAA DS11, 11 Dec 2026): the end
// screen's own row had the class « me », which the mission editor's sheet makes a 100vh grid — the ranking ran down the screen,
// in every match since that sheet came. The class is « nm-me » now; this guard keeps the screens' classes theirs.

const OWNERS = new Set(["src/ui/netmatch.css", "src/ui/netpanel.css"]);

/** the classes ui/netmatch.ts makes: every word of the strings given as `h(tag, …)`'s class (its ternaries' both sides) */
async function madeClasses(): Promise<Set<string>> {
  const src = await Bun.file("src/ui/netmatch.ts").text();
  const out = new Set<string>();
  // (its second argument alone — to the first comma outside a string: a ternary has none —, not the text it is given after)
  for (const m of src.matchAll(/\bh\(\s*"[a-z0-9]+"\s*,\s*((?:[^,()"]|"[^"]*")*)/g))
    for (const s of m[1]!.matchAll(/"([^"]*)"/g)) for (const w of s[1]!.split(/\s+/)) if (/^[a-z][\w-]*$/.test(w)) out.add(w);
  return out;
}

/** the stylesheets of src/ that style a class, other than its owners' */
async function strangers(classes: Iterable<string>): Promise<{ cls: string; sheet: string }[]> {
  const sheets: [string, string][] = [];
  for await (const f of new Glob("src/**/*.css").scan(".")) if (!OWNERS.has(f)) sheets.push([f, await Bun.file(f).text()]);
  const out: { cls: string; sheet: string }[] = [];
  for (const cls of classes) {
    const re = new RegExp(`\\.${cls.replace(/[-]/g, "\\-")}(?![\\w-])`);
    for (const [f, text] of sheets) if (re.test(text)) out.push({ cls, sheet: f });
  }
  return out;
}

describe("a match's screens styled by their own sheets", () => {
  test("every class netmatch.ts makes is styled by netmatch.css or netpanel.css alone", async () => {
    const made = await madeClasses();
    // (the classes it makes, read: the end screen's row among them)
    expect(made.has("nm-me")).toBe(true);
    expect(made.has("nm-rank")).toBe(true);
    expect(made.size).toBeGreaterThan(15);
    expect(await strangers(made)).toEqual([]);
  });

  test("its witness: the old « me » is seen styled by the mission editor's sheet; a class of its own is not", async () => {
    expect(await strangers(["me"])).toContainEqual({ cls: "me", sheet: "src/ui/missioneditor.css" });
    expect(await strangers(["nm-me"])).toEqual([]);
  });
});
