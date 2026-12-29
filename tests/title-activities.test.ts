import { expect, test } from "bun:test";
import { presets } from "../src/settings";
import { SCENE_THUMBS } from "../src/ui/scene-thumbs";
import { AIRPORTS, localHour, MODES, MORE, type TitleGame, VESSELS } from "../src/ui/title/activities";
import { MODE_ART, TURNTABLES } from "../src/ui/title/art";
import { agoText, saveLine } from "../src/ui/title/title";

// The title screen's catalogue (PLAN-TITRE-AAA E2): every picture and every scene it names exists, every entry
// is in French and English, and each launch reaches the game by the call it says.

test("six modes, each with its picture and its entries, ids unique", () => {
  expect(MODES.map((m) => m.id)).toEqual(["foot", "plane", "drone", "ship", "airport", "free"]);
  const ids = [...MODES.flatMap((m) => m.activities), ...MORE].map((a) => a.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const m of MODES) {
    expect(MODE_ART[m.id].card && MODE_ART[m.id].wide).toBeTruthy();
    // (the airport's entries: its airports offered and its search — PLAN-AEROPORT-AAA V11)
    if (m.id === "airport") {
      expect(AIRPORTS.length).toBeGreaterThanOrEqual(8);
      for (const a of AIRPORTS) expect(/^[A-Z]{4}$/.test(a.code) && a.city.fr && a.city.en).toBeTruthy();
      continue;
    }
    expect(m.activities.length).toBeGreaterThanOrEqual(4);
    for (const a of [...m.activities]) {
      if (a.art) expect(SCENE_THUMBS[a.art]).toBeTruthy();
      for (const t of [a.title, a.hint]) expect(t.fr && t.en).toBeTruthy();
    }
  }
  expect(VESSELS.map((v) => v.id)).toEqual(["ranger", "lander", "endurance", "shuttle"]);
  // (an airport's local hour: Los Angeles at 15:49 UTC, 07:55; Tokyo, 01:08 — night)
  const at = Date.UTC(2026, 10, 26, 15, 49);
  expect(localHour(-118.41, at)).toEqual({ hhmm: "07:55", day: true });
  expect(localHour(139.78, at).day).toBeFalse();
  for (const v of VESSELS) expect(TURNTABLES[v.id].film && TURNTABLES[v.id].first).toBeTruthy();
});

test("a saved game's line: its state and its date in the page's language, the rest as it is", () => {
  expect(saveLine("Gargantua · KERR ORBIT · 2067-01-01 00:00", "en")).toBe("Gargantua · KERR ORBIT · 1 Jan 2067, 00:00");
  expect(saveLine("Earth · IN ORBIT 400 km · 2026-07-14 09:05", "en")).toBe("Earth · IN ORBIT 400 km · 14 Jul 2026, 09:05");
  expect(saveLine("no date here", "fr")).toBe("no date here");
});

test("each launch calls the game as it says; the scenes it names exist", () => {
  const calls: string[] = [];
  const g = new Proxy({} as TitleGame, {
    get:
      (_, k) =>
      (...a: unknown[]) => {
        calls.push(`${String(k)}(${a.map((x) => JSON.stringify(x)).join(",")})`);
        return "";
      },
  });
  for (const a of [...MODES.flatMap((m) => m.activities), ...MORE]) a.run(g, { vessel: "lander" });
  for (const c of calls.filter((c) => c.startsWith("scene("))) expect(presets[JSON.parse(c.slice(6, -1))]).toBeTruthy();
  expect(calls).toContain('walk("moon",0.674,23.473)');
  expect(calls).toContain("jet()");
  // (the craft chosen goes before the orbit)
  expect(calls.indexOf('vessel("lander")')).toBeLessThan(calls.indexOf('orbit("earth",400)'));
  expect(calls).toContain('scenes("hole")');
});

test("how long ago, in a few words", () => {
  expect(agoText(20_000, "fr")).toBe("à l'instant");
  expect(agoText(5 * 60_000, "en")).toBe("5 min ago");
  expect(agoText(3 * 3600_000, "fr")).toBe("il y a 3 h");
  expect(agoText(2 * 86400_000, "en")).toBe("2 d ago");
});
