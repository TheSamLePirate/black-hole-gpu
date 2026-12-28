import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildGuide, GUIDES, GUIDES_DIR, keyMismatch, parseKey } from "../scripts/build-guides";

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
