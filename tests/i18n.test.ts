// The French dictionary covers the interface: every English text drawn from the data (the settings,
// the scenes, the keyboard sheet) and every literal t("…") / tf("…") of the source has its French,
// with the same {n} values.

import { expect, test } from "bun:test";
import { allBareWords, bareWords } from "../scripts/check-bare-words";
import { shadowedCalls } from "../scripts/check-i18n-calls";
import { dataStrings, sourceStrings } from "../scripts/i18n-strings";
import { FRENCH, frWith, lang, setLang, tf, translateTo } from "../src/i18n";

test("every interface text has its French", async () => {
  const all = new Set([...dataStrings(), ...(await sourceStrings())]);
  const missing = [...all].filter((en) => !FRENCH.has(en));
  expect(missing).toEqual([]);
}, 60_000);

// English written straight to the player (scripts/check-bare-words.ts). What is left, dated 29 Dec 2026, each with its reason; the list may
// only shorten: a new one is red at once, one put right leaves it.
const BARE: Record<string, string> = {
  "src/ui/crew-": "the crew console's own refusals (Crew's session)",
  "src/net/crewcmd.ts": "the crew console's own refusals (Crew's session)",
  "src/ui/gametools.ts": "the developer's window, English whole (docs/PROBLEMES-A-REGLER.md)",
  "src/system/refraction-weather.ts": "the mirage's reason, read by a developer",
  "src/system/magnetic-fields.ts": "the models' references",
  "src/system/bodies.ts": "a note of the code's",
  "src/gis/catalogue.ts": "the maps' own titles",
  "src/input/profiles.ts": "a device's name",
  "src/ui/atlas.ts": "the images' credits",
  "src/controller/wingmen.ts": "a pair said in both languages beside",
  "src/realweather.ts": "a code",
  "src/ui/hud/symbology.ts": "the F-35's own words, English in the aircraft",
};
test("no sentence is written straight to the player in English, out of the dictionary's reach", async () => {
  const bare = await allBareWords();
  const known = (at: string) => Object.keys(BARE).find((k) => at.startsWith(k));
  expect(bare.filter((b) => !known(b.at))).toEqual([]);
  // (the list only shortens)
  expect(Object.keys(BARE).filter((k) => !bare.some((b) => b.at.startsWith(k)))).toEqual([]);
  expect(bare.length).toBeLessThanOrEqual(39);
}, 60_000);

test("a bare sentence is seen — a value in it, a plain one the dictionary has not —; a translated one, a pair, a code are not", () => {
  const seen = (body: string) => bareWords("src/x.ts", body).map((b) => b.at);
  // (the plan's note, until 29 Dec 2026: « Moon in the orbit's plane in 11.4 d »)
  expect(seen("p.note = `${b.name} in the orbit's plane in ${days(x)}`;")).toEqual(["src/x.ts:1"]);
  expect(seen('const r = { error: ok ? "" : "the zorglub is not in the box" };')).toEqual(["src/x.ts:1"]);
  expect(seen('toast("the zorglub is not in the box");')).toEqual(["src/x.ts:1"]);
  expect(seen('p.note = tf("{0} in the orbit\'s plane in {1} · {2}", a, b, c);')).toEqual([]);
  expect(seen('b.title = fr ? "Le zorglub n\'est pas là" : "the zorglub is not in the box";')).toEqual([]);
  expect(seen('const x = { id: "the zorglub is not in the box", label: "KM/H" };')).toEqual([]);
});

test("a translation keeps the values ({0}, {1}…) of its English", () => {
  const holes = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort();
  const wrong = [...FRENCH].filter(([en, fr]) => holes(en).join() !== holes(fr).join() || !fr.trim());
  expect(wrong).toEqual([]);
});

// (a help text names a button of ours as the button is written: « le TAKE OFF du hub » beside a button DÉCOLLER, 29 Dec 2026)
const misnamed = (fr: Iterable<[string, string]>) => {
  const dict = [...fr];
  const caps = dict.filter(([en, x]) => /^[A-Z][A-Z ]{3,}$/.test(en) && !x.includes(en)).map(([en]) => en);
  return dict.flatMap(([, x]) =>
    [
      ...x.matchAll(
        /(?:l[e']|la|onglet) ?(?=[A-Z])([A-Z][A-Z ]*[A-Z])(?= (?:du hub|de l'ordinateur de vol))|(?:— |puis )([A-Z]{4,})(?=,|$)/g,
      ),
    ]
      .map((m) => m[1] ?? m[2]!)
      .filter((w) => caps.includes(w))
      .map((w) => `${w}: ${x}`),
  );
};
test("a French help text names our buttons by their French names", () => {
  expect(misnamed(FRENCH)).toEqual([]);
  // (the witnesses: the very text the guides' review met, then its correction)
  const button: [string, string] = ["TAKE OFF", "DÉCOLLER"];
  expect(misnamed([button, ["x", "circulaire à l'altitude — le TAKE OFF du hub fait de même"]])).toHaveLength(1);
  expect(misnamed([button, ["x", "circulaire à l'altitude — le DÉCOLLER du hub fait de même"]])).toEqual([]);
});

test("the dictionaries agree where they share an English text", async () => {
  const seen = new Map<string, string>();
  const clash: string[] = [];
  for await (const f of new Bun.Glob("src/i18n/fr-*.ts").scan(".")) {
    const d: Record<string, string> = (await import(`../${f}`)).default;
    for (const [en, fr] of Object.entries(d)) {
      if (seen.has(en) && seen.get(en) !== fr) clash.push(`${en}: ${seen.get(en)} / ${fr}`);
      seen.set(en, fr);
    }
  }
  expect(clash).toEqual([]);
});

test("every t() / tf() / tr() call reaches the i18n module's (no local t hiding it)", () => {
  expect(shadowedCalls()).toEqual([]);
}, 120_000);

test("a local t hiding the i18n module's is seen, wherever it is declared; the module's own never is", () => {
  const seen = (body: string) => shadowedCalls(new Map([["src/x.ts", `import { t, tf } from "./i18n";\n${body}`]]));
  expect(seen(`export const a = () => t("Land");`)).toEqual([]);
  expect(seen(`export const a = (t: number) => t("Land");`)).toEqual(["src/x.ts:2"]);
  expect(seen(`export function a() { for (const [t] of []) { tf("{0} m", 1); t(name); } }`)).toEqual(["src/x.ts:2"]);
  expect(seen(`export function a() { { const { t } = o; } return t("Land"); }`)).toEqual([]);
  // (no import at all: a literal given to a t of its own)
  expect(shadowedCalls(new Map([["src/y.ts", `const t = (s: string) => s;\nt("Land");`]]))).toEqual(["src/y.ts:2"]);
});

test("the pilot's messages and a loss's cause in his language: none written as a bare literal (audit FX-18)", async () => {
  const bare: string[] = [];
  for await (const f of new Bun.Glob("src/**/*.ts").scan(".")) {
    const src = await Bun.file(f).text();
    src.split("\n").forEach((l, i) => {
      if (/onPilotMessage\?\.\((`|")/.test(l) || /this\.failure = `/.test(l)) bare.push(`${f}:${i + 1}`);
    });
  }
  expect(bare).toEqual([]);
}, 60_000);

test("a body named in a French sentence has its article: « au-dessus de la Terre », « du Soleil », « d'Europe »", () => {
  const was = lang;
  try {
    setLang("fr");
    expect(tf("around {0}", "Terre")).toBe("autour de la Terre");
    expect(tf("around {0}", "Soleil")).toBe("autour du Soleil");
    expect(tf("around {0}", "Europe")).toBe("autour d'Europe");
    expect(tf("around {0}", "Mars")).toBe("autour de Mars");
    expect(frWith("à", "Soleil")).toBe("au Soleil");
    setLang("en");
    expect(tf("around {0}", "Earth")).toBe("around Earth");
  } finally {
    setLang(was);
  }
  // (and back to English, whichever way it was said: the crew console's answers)
  expect(translateTo("autour de la Terre", "en")).toBe("around Earth");
});
