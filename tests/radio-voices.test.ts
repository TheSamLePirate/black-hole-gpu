import { expect, test } from "bun:test";
import { type RadioLine, schedule, voiceFor } from "./e2e/lib/radio-voices";

// The airport film's radio said after the capture (VIDEOS-PROMO §10): one voice a crew for the whole film, the tower's its own; one
// speaker at a time on the frequency; nothing begun past the film's end.

const line = (f: number, who: RadioLine["who"], id: string, lang: RadioLine["lang"] = "fr"): RadioLine => ({ f, who, id, lang, text: "…" });

test("the tower's voice its own, each crew's the same for all its lines, by language", () => {
  expect(voiceFor(line(0, "tower", "a"))).toEqual({ kind: "aura", model: "aura-2-agathe-fr" });
  expect(voiceFor(line(0, "tower", "a", "en"))).toEqual({ kind: "aura", model: "aura-2-athena-en" });
  expect(voiceFor(line(0, "pilot", "4ca1f2"))).toEqual(voiceFor(line(99, "pilot", "4ca1f2")));
  const many = new Set(["a1", "b2", "c3", "d4", "e5", "f6", "g7", "h8"].map((id) => JSON.stringify(voiceFor(line(0, "pilot", id)))));
  expect(many.size).toBeGreaterThan(2);
  for (const id of ["a1", "b2", "c3"]) {
    const v = voiceFor(line(0, "pilot", id, "en"));
    expect(v.kind === "aura" && v.model.endsWith("-en")).toBe(true);
  }
});

test("one speaker at a time: a line waits for the one before and a breath; none begun past the film's end", () => {
  const L = [line(24, "pilot", "a"), line(30, "tower", "a"), line(240, "pilot", "b"), line(470, "pilot", "c")];
  const s = schedule(L, [3, 2.5, 2, 2], 24, 20);
  expect(s.map((x) => x.i)).toEqual([0, 1, 2]);
  expect(s[0]!.at).toBe(1);
  // (frame 30 is 1.25 s — the pilot speaks until 4 s, a breath: 4.35 s)
  expect(s[1]!.at).toBeCloseTo(4.35, 6);
  expect(s[2]!.at).toBe(10);
});
