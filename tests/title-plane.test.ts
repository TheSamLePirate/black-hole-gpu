import { expect, test } from "bun:test";
import { HELI_TASKS } from "../src/heli/tasks";
import {
  AIRCRAFT,
  airportSearch,
  challengeItems,
  combatItems,
  cycle,
  FIELDS,
  FIGURE_HOWS,
  flightLine,
  HOURS,
  LESSON_HOWS,
  lastFlight,
  lessonItems,
  startsOf,
  WEATHERS,
} from "../src/ui/title/plane";

// By plane on the title (PLAN-TITRE-AAA E4): the free flight's choices (the Flight hub's own), its line, the
// selectors' round, and the combat, school and challenge tabs' entries, each with the kind its launch reads.

test("the free flight: the F-35 at Edwards on its runway, now, the weather as it is, full — by default", () => {
  const c = lastFlight();
  expect(c).toEqual({ aircraft: "f35", field: "KEDW", start: "runway", hour: "now", weather: null, fuel: 1 });
  expect(FIELDS.length).toBeGreaterThan(5);
  expect(FIELDS.some((f) => f.id === "KEDW")).toBe(true);
  expect(startsOf("f35").map((s) => s.id)).toEqual(["runway", "final", "cruise"]);
  // (as far out as the flight is set: a helicopter's 5 and 15 km — ui/flighthub.ts prepareFlight)
  expect(startsOf("a320").map((s) => s.label.en)).toEqual(["On the runway", "On final (15 km)", "Cruising (40 km out)"]);
  for (const a of ["h145", "ec130"] as const)
    expect(startsOf(a).map((s) => s.label.fr)).toEqual(["Sur la piste", "En finale (5 km)", "En croisière (15 km)"]);
  expect(HOURS).toHaveLength(6);
  expect(WEATHERS[0]!.id).toBeNull();
  expect(flightLine(c, "en")).toMatch(/^F-35 Lightning II — KEDW · .* — On the runway — Now — As it is — 100 % fuel$/);
  expect(flightLine({ ...c, aircraft: "a320", field: "LFPG", fieldName: "Charles de Gaulle International Airport" }, "en")).toMatch(
    /^Airbus A320 — LFPG · Charles de Gaulle International Airport — /,
  );
  expect(flightLine({ ...c, start: "final", hour: "dusk", weather: "fog", fuel: 0.5 }, "fr")).toMatch(
    /En finale \(15 km\) — Crépuscule — Brouillard — 50 % de carburant$/,
  );
});

test("a selector goes round both ways", () => {
  const xs = ["a", "b", "c"];
  expect(cycle(xs, "c", 1)).toBe("a");
  expect(cycle(xs, "a", -1)).toBe("c");
  expect(cycle(xs, "b", 1)).toBe("c");
  // (a value not in the list: from the first)
  expect(cycle(xs, "z", 1)).toBe("b");
});

test("the tabs' entries: missions then fights, the lessons, the challenges then the figures and the box", () => {
  const combat = combatItems();
  expect(combat.filter((x) => x.id.startsWith("mission:")).length).toBeGreaterThanOrEqual(10);
  expect(combat.filter((x) => x.id.startsWith("fight:")).length).toBeGreaterThanOrEqual(3);
  expect(combat.filter((x) => x.group)).toHaveLength(2);
  const lessons = lessonItems();
  expect(lessons.length).toBeGreaterThanOrEqual(6);
  expect(lessons.every((x) => /^(lesson|heli):/.test(x.id) && x.title && x.text)).toBe(true);
  // (the helicopters': their lessons with the lessons, their rescues with the challenges — no place showed them)
  const ids = (xs: { id: string }[]) => xs.filter((x) => x.id.startsWith("heli:")).map((x) => x.id.slice(5));
  expect(ids(lessons)).toEqual(HELI_TASKS.filter((x) => x.kind === "lesson").map((x) => x.id));
  expect(ids(challengeItems())).toEqual(["mountain", "sea", "night"]);
  const ch = challengeItems();
  // (the helicopters' rescues, under their own name — defined, shown nowhere until 29 Dec 2026)
  expect(ch.filter((x) => x.id.startsWith("heli:")).map((x) => x.id)).toEqual(
    HELI_TASKS.filter((x) => x.kind === "rescue").map((x) => `heli:${x.id}`),
  );
  expect(ch.some((x) => x.id === "heli:mountain")).toBe(true);
  expect(ch.some((x) => x.id.startsWith("challenge:"))).toBe(true);
  expect(ch.some((x) => x.id.startsWith("figure:") && x.id !== "figure:box")).toBe(true);
  expect(ch.at(-1)!.id).toBe("figure:box");
  for (const x of [...combat, ...lessons, ...ch]) expect(x.title.length).toBeGreaterThan(2);
  expect(LESSON_HOWS[0]!.id).toBe("guided");
  expect(FIGURE_HOWS.map((x) => x.id)).toEqual(["fly", "watch"]);
});

test("the aircraft: the F-35, the A320, the H145 and the EC130", () => {
  expect(AIRCRAFT.map((a) => a.id)).toEqual(["f35", "a320", "h145", "ec130"]);
});

test("the world's airports found by a code, a name or a town (names.json, served with the runways)", async () => {
  // (the page fetches runways/v1/names.json: here the file itself)
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response(Bun.file("assets/runways/v1/names.json"))) as unknown as typeof fetch;
  try {
    const cdg = await airportSearch("LFPG");
    expect(cdg[0]!.id).toBe("LFPG");
    expect(cdg[0]!.name).toMatch(/Charles de Gaulle/);
    expect((await airportSearch("nice"))[0]!.name).toMatch(/Nice/);
    expect((await airportSearch("narita")).some((x) => x.id === "RJAA")).toBe(true);
    expect((await airportSearch("JFK"))[0]!.id).toBe("KJFK");
    expect((await airportSearch("")).length).toBe(60);
  } finally {
    globalThis.fetch = real;
  }
});
