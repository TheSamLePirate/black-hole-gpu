import { expect, test } from "bun:test";
import { saidIn } from "../src/ui/crew-answer";

// The game's answers in the asking console's language (ui/crew-answer.ts): whole, else by their parts; the answers' own words, which the
// dictionaries have for something else (« Arm: » said « Armer : » for the Shuttle's arm, 28 Dec 2026) or not at all.

test("an answer in the console's language, its parts too", () => {
  expect(saidIn("Already so", "fr")).toBe("Déjà fait");
  expect(saidIn("controls released", "fr")).toBe("Commandes relâchées");
  expect(saidIn("Arm: it holds nothing", "fr")).toBe("Bras: il ne tient rien");
  expect(saidIn("By itself: Rentrer et se poser", "fr")).toStartWith("Tout automatique");
  expect(saidIn("Déjà fait", "en")).toBe("Already so");
  // (a phrase of nobody's: as it was)
  expect(saidIn("zz unheard of", "fr")).toBe("zz unheard of");
});
