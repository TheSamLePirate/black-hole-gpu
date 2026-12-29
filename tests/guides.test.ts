import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  agrandirAt,
  boldWords,
  buildGuide,
  drawnLabel,
  gameWords,
  GUIDES,
  GUIDES_DIR,
  keyMismatch,
  parseKey,
} from "../scripts/build-guides";

// The craft's guides (docs/guides/, scripts/build-guides.ts): every key they name is what the game does with it (KEYMAP, HELD_DEFAULTS),
// on the three keyboards; every picture, anchor and link is there; the pages are the ones their sources make.

test("the check sees a key that does something else (witness), and lets a right one through", () => {
  expect(keyMismatch("KeyG", "gear")).toBeNull();
  expect(keyMismatch("KeyH", "gear")).toContain("KeyG");
  expect(keyMismatch("S-KeyZ", "jetSystem:ab")).toBeNull();
  // (without Shift, the same key is the full throttle)
  expect(keyMismatch("KeyZ", "jetSystem:ab")).not.toBeNull();
  expect(keyMismatch("KeyW", "held:pitchDown")).toBeNull();
  expect(keyMismatch("KeyW", "held:pitchUp")).not.toBeNull();
  expect(keyMismatch("'m", "map")).toBeNull();
  expect(keyMismatch("KeyG", "noSuchAction")).not.toBeNull();
  expect(() => parseKey("KeyÉ")).toThrow();
});

test("the drawn keyboards: the corner key and the one beside W where each has them", () => {
  // (a French Apple keyboard: @ under Esc, < beside W; a French PC: ² and <; QWERTY: `)
  expect([drawnLabel("mac", 1, 0), drawnLabel("mac", 4, 1), drawnLabel("mac", 4, 2)]).toEqual(["@", "<", "W"]);
  expect([drawnLabel("pc", 1, 0), drawnLabel("pc", 4, 1), drawnLabel("pc", 4, 2)]).toEqual(["²", "<", "W"]);
  expect([drawnLabel("qw", 1, 0), drawnLabel("qw", 4, 2), drawnLabel("qw", 2, 1)]).toEqual(["`", "Z", "Q"]);
});

test("the interface's words: a label the game shows is known, an invented one is not (witnesses)", () => {
  expect(gameWords().has("réglages")).toBe(true);
  expect(boldWords("<p><b>Réglages</b> puis <b>Paramètres du jeu</b></p>")).toEqual({ shown: ["Réglages"], others: ["Paramètres du jeu"] });
});

test("a guide to come: said on its card, linked from nowhere; published: linked", () => {
  const links = (h: string) => h.includes('href="lander.html');
  const later = buildGuide("index", new Set(["lander"]));
  expect(links(later.html)).toBe(false);
  expect(later.html).toContain("Guide à venir");
  expect(links(buildGuide("f35", new Set(["lander"])).html)).toBe(false);
  const out = buildGuide("index", new Set());
  expect(links(out.html)).toBe(true);
  expect(out.html).not.toContain("à venir");
});

test("a plate's « Agrandir » hides no point: the corner without one", () => {
  expect(agrandirAt([[10, 50]])).not.toContain("bas");
  expect(agrandirAt([[95, 10]])).toContain('"agrandir bas"');
  expect(
    agrandirAt([
      [95, 10],
      [95, 90],
    ]),
  ).toContain('"agrandir bas gauche"');
});

for (const { id } of [{ id: "index" }, ...GUIDES])
  test(`the guide « ${id} »: no problem in its source, its page up to date`, () => {
    const b = buildGuide(id);
    expect(b.problems).toEqual([]);
    const page = join(GUIDES_DIR, `${id}.html`);
    expect(existsSync(page)).toBe(true);
    // (bun scripts/build-guides.ts <id>)
    expect(readFileSync(page, "utf8") === b.html).toBe(true);
  });

test("every chapter a guide must have is there", () => {
  const must = [
    "appareil",
    "premier-vol",
    "monter-a-bord",
    "cockpit",
    "hud",
    "touches",
    "piloter",
    "automatismes",
    "procedures",
    "systemes",
    "jouer",
    "autour",
    "pieges",
    "fiche",
  ];
  for (const { id } of GUIDES) {
    const { html } = buildGuide(id);
    expect({ id, missing: must.filter((m) => !html.includes(`<section id="${m}"`)) }).toEqual({ id, missing: [] });
  }
});
