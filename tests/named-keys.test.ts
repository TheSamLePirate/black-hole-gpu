// A key the game names is the key that does it (29 Dec 2026, found writing the guides: the helicopters' wheel and hints said B for the
// floats — B docks, ⇧P is theirs —, a mission said G to land again — the gear). Every key named in the sources' sentences, on the
// wheels, in the hints' strip and in the missions' lists is pressed on the real keyboard table (input/keymap.ts), and what it does
// must be what the words say (tests/helpers/named-keys.ts). The words that were wrong are the positive witnesses.
import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { MISSIONS } from "../src/game/missions";
import { FRENCH } from "../src/i18n";
import { BINDINGS } from "../src/input/keymap";
import { HINTS, type Hint } from "../src/ui/keyhints";
import { actionsOf, type Craft, keysIn, type Named, namedIn, paired, saysTrue, WORDS } from "./helpers/named-keys";

/** where no sentence speaks to the player: the keyboard's own table, the shaders, a display's pages, the graphs of the proofs */
const NOT_SAID = /\/i18n\/|input\/keymap|\/system\/|\/graph\/|a320\/(du|mcdu)|shuttle\/du|vegetation\/|studio\/accumulate/;
const craftOf = (at: string): Craft => (/heliwheel|heli\//.test(at) ? "heli" : null);
/** flown: the wheels of the crafts, the visual copilot's deck */
const flown = (at: string) => /(heli|a320|space)wheel|visual-assist/.test(at);
const wrong = (n: Named, craft = craftOf(n.at), flying = flown(n.at)) =>
  saysTrue(n.key, n.text, craft, flying)
    ? null
    : `${n.at} [${n.key}] « ${n.text.trim().slice(0, 100)} » — it does: ${
        actionsOf(n.key, flying)
          .map((b) => b.do + (b.arg ? `:${b.arg}` : ""))
          .join(", ") || "nothing"
      }`;

describe("a key the game names is the key that does it", () => {
  test("every sentence and every wheel of the sources", async () => {
    const named: Named[] = [];
    for (const f of [...new Glob("src/**/*.ts").scanSync(".")].sort())
      if (!NOT_SAID.test(f)) named.push(...namedIn(f, await Bun.file(f).text()));
    // (enough of them read: the reader is not blind)
    console.log(`  ${named.length} keys named`);
    expect(named.length).toBeGreaterThan(300);
    expect(named.map((n) => wrong(n)).filter(Boolean)).toEqual([]);
  }, 90_000);

  test("the hints' strip, phase by phase, in both languages", () => {
    const bad: (string | null)[] = [];
    for (const [phase, hints] of Object.entries(HINTS)) {
      const craft: Craft = /^heli/.test(phase) ? "heli" : /^drone/.test(phase) ? "drone" : null;
      const flying = phase !== "free" && phase !== "cinematic";
      const rows: Hint[] = phase === "heli" ? [...HINTS.heli(true), ...HINTS.heli(false)] : (hints as () => Hint[])();
      for (const [keys, what] of rows)
        for (const text of [what.fr, what.en]) for (const n of paired(keys, text, `keyhints ${phase}`)) bad.push(wrong(n, craft, flying));
    }
    expect(bad.filter(Boolean)).toEqual([]);
  });

  test("the missions' keys, in both languages", () => {
    const bad = MISSIONS.flatMap((m) =>
      m.keys.flatMap(([keys, what]) =>
        [what.fr, what.en].flatMap((text) => paired(keys, text, `mission ${m.scene}`).map((n) => wrong(n, null, true))),
      ),
    );
    expect(bad.filter(Boolean)).toEqual([]);
  });

  test("a translation names the keys its English names", () => {
    const bad: string[] = [];
    const same = (k: string) =>
      k.replace("Échap", "Esc").replace("Entrée", "Enter").replace("Espace", "Space").replace("Fin", "End").replace("Maj+", "⇧");
    for (const [en, fr] of FRENCH) {
      const a = keysIn(en).map((n) => same(n.key)),
        b = keysIn(fr).map((n) => same(n.key));
      // (a key's name kept: the others are said otherwise — a sentence turned round)
      if (a.length && b.length && [...a].sort().join() !== [...b].sort().join()) bad.push(`${en} → ${fr}`);
    }
    expect(bad).toEqual([]);
  });

  test("every binding has its words", () => {
    for (const b of BINDINGS) {
      const w = WORDS[b.do] as { is?: unknown } & Record<string, unknown>;
      expect([b.do, b.arg, w.is instanceof RegExp || !!w[b.arg ?? ""]]).toEqual([b.do, b.arg, true]);
    }
  });

  test("witnesses: the words that were wrong are seen, the right ones pass", () => {
    const say = (s: string, flying = false) => keysIn(s).map((n) => saysTrue(n.key, n.text, null, flying));
    // (as they were)
    expect(say("Land again (G)")).toEqual([false]);
    expect(say("Se reposer (G)")).toEqual([false]);
    expect(say("AIM-9X close in, the gun (Ctrl) to finish.")).toEqual([false]);
    expect(say("over a place of a ground, hovering (G lands it)")).toEqual([false]);
    // (a time, no key)
    expect(say("AP1: not now (5 s and 100 ft after the lift-off)")).toEqual([]);
    expect(say("Target (3)", true)).toEqual([false]);
    expect(say("Land (L)", true)).toEqual([false]);
    expect(say("Assist (F4)", true)).toEqual([false]);
    expect(saysTrue("B", "Sortir les flotteurs Floats out", "heli", true)).toBeFalse();
    expect(saysTrue("G", "Guide d'ombre Shadow guide")).toBeFalse();
    expect(saysTrue("R", "vue suivante", null, true)).toBeFalse();
    expect(paired("P · G · B", "hook: take, let go · hoist · floats").map((n) => saysTrue(n.key, n.text, "heli", true))).toEqual([
      true,
      true,
      false,
    ]);
    expect(namedIn("x-wheel.ts", 'does("floats", "Sortir les flotteurs", "Floats out", "B")')).toHaveLength(1);
    expect(saysTrue("⇧5", "the radar")).toBeFalse();
    // (as they are)
    expect(say("Land again (F7)")).toEqual([true]);
    expect(say("Circularize in a low orbit (9)")).toEqual([true]);
    expect(saysTrue("⇧P", "Floats out", "heli", true)).toBeTrue();
    expect(say("The Ranger lands itself (the autopilot: 7); landed, ⇧K takes you out")).toEqual([false, true]);
    expect(say("The Ranger lands itself (the autopilot: F7); landed, ⇧T sets the tripod there")).toEqual([true, true]);
    expect(
      namedIn("deck.ts", 'const key = /^Landing light/.test(raw) ? "L" : null; t("⇧")').map((n) => saysTrue(n.key, n.text, "heli", true)),
    ).toEqual([false]);
    // (values, not keys)
    expect(keysIn("The HUD density (0, 1, 2)")).toEqual([]);
    expect(keysIn("d_max_roll: D raised (0: off)")).toEqual([]);
  });
});
