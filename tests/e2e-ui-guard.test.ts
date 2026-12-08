import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

// The interface's e2e, kept from measuring over a menu (docs/E2E.md, « Les e2e de l'interface : pièges », Sam 8 Dec 2026:
// « assure-toi que les erreurs faites dans l'écriture des e2e n'arrivent plus »). V5c's first run of ui-explore "left" the title by
// a class that went while the title stayed, and took 40 probes and 144 pairs over it; ui-layout-audit "left" it by hiding its
// DOM and removing the class — the title still open for the game. A file that opens surfaces through __bh.ui proves the state
// it measures in — `assertInGame(` (tests/e2e/lib/ui.ts) — or says in its header which menus it measures over on purpose
// (`UI-STATE:`). And no file fakes the title's leaving: the title closes by the game's own ways (a scene's card, the URL's
// scene), never by its DOM hidden or its body class removed.

const DIR = `${import.meta.dir}/e2e`;
const files = readdirSync(DIR).filter((f) => f.endsWith(".e2e.test.ts") && !f.startsWith("zz-"));

/** What is wrong with an e2e file's text, as the guard reads it (exported to its witnesses). */
export function uiGuardViolations(file: string, text: string): string[] {
  const out: string[] = [];
  const opensUi = /__bh\.ui\.(open|toggle|dispatch)\(/.test(text);
  if (opensUi && !/assertInGame\(/.test(text) && !/^\/\/ UI-STATE:/m.test(text))
    out.push(`${file}: opens surfaces through __bh.ui without proving the state it measures in (assertInGame or a UI-STATE: header)`);
  if (/\.tt-root["'`)\]]*\)?\??\.setAttribute\(\s*["']hidden["']/.test(text) || /classList\.remove\(\s*["']title-open["']\s*\)/.test(text))
    out.push(`${file}: fakes the title's leaving (its DOM hidden, or its body class removed): the title stays open for the game`);
  return out;
}

test("every e2e that opens surfaces through __bh.ui proves the state it measures in; none fakes the title's leaving", () => {
  const v = files.flatMap((f) => uiGuardViolations(f, readFileSync(`${DIR}/${f}`, "utf8")));
  expect(v).toEqual([]);
});

test("witnesses: the first run of ui-explore and the old ui-layout-audit are caught; a file that proves its state is not", () => {
  // (positive: what the faulty files did)
  expect(uiGuardViolations("a", `await app.js(\`__bh.ui.open("atlas")\`);`)).toHaveLength(1);
  expect(
    uiGuardViolations(
      "b",
      `// UI-STATE: x\nawait app.js(\`document.querySelector(".tt-root")?.setAttribute("hidden", "")\`);\nawait app.js(\`document.body.classList.remove("title-open")\`);`,
    ),
  ).toHaveLength(1);
  // (negative: the same opening, the state proved)
  expect(uiGuardViolations("c", `await assertInGame(app, "setup");\nawait app.js(\`__bh.ui.open("atlas")\`);`)).toEqual([]);
});
