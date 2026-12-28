// The French dictionary covers the interface: every English text drawn from the data (the settings,
// the scenes, the keyboard sheet) and every literal t("…") / tf("…") of the source has its French,
// with the same {n} values.

import { expect, test } from "bun:test";
import { shadowedCalls } from "../scripts/check-i18n-calls";
import { dataStrings, sourceStrings } from "../scripts/i18n-strings";
import { FRENCH } from "../src/i18n";

test("every interface text has its French", async () => {
  const all = new Set([...dataStrings(), ...(await sourceStrings())]);
  const missing = [...all].filter((en) => !FRENCH.has(en));
  expect(missing).toEqual([]);
});

test("a translation keeps the values ({0}, {1}…) of its English", () => {
  const holes = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort();
  const wrong = [...FRENCH].filter(([en, fr]) => holes(en).join() !== holes(fr).join() || !fr.trim());
  expect(wrong).toEqual([]);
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
});
