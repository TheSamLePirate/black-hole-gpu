import { expect, test } from "bun:test";
import {
  AirportAtc,
  type AtcMove,
  atcLang,
  frenchCrew,
  numberFr,
  runwaySpoken,
  runwaySpokenFr,
  spell,
  spellFr,
  telephony,
  telephonyFr,
  towerName,
} from "../src/traffic/atc";

// The airport's radio (docs/PLAN-AEROPORT-AAA.md V10 — src/traffic/atc.ts): the exchanges made from the movements, each said once, in
// ICAO phraseology — the callsigns in radiotelephony, the runways and figures digit by digit.

test("the words: callsigns, runways, the tower's name", () => {
  expect(telephony("DAL2534")).toBe("Delta two five three four");
  expect(telephony("BAW117")).toBe("Speedbird one one seven");
  expect(telephony("SKW225X")).toBe("Skywest two two five X-ray");
  // (a designator unknown, a registration: spelled; a transponder's « 00000000 »: its registration)
  expect(telephony("ZZZ12")).toBe("Zulu Zulu Zulu one two");
  expect(telephony("N302NB")).toBe("November three zero two November Bravo");
  expect(telephony("00000000", "N288AK")).toBe("November two eight eight Alfa Kilo");
  expect(spell("9")).toBe("niner");
  expect(runwaySpoken("24R")).toBe("two four right");
  expect(runwaySpoken("7L")).toBe("zero seven left");
  expect(runwaySpoken("25")).toBe("two five");
  expect(towerName("Los Angeles International Airport")).toBe("Los Angeles");
  expect(towerName("Paris-Charles de Gaulle Airport")).toBe("Paris Charles de Gaulle");
});

test("an arrival and a departure: their exchanges in order, each once", () => {
  const atc = new AirportAtc("Los Angeles");
  const arr: AtcMove = { id: "a", cs: "DAL2534", reg: "N368NB", dep: false, gnd: false, eta: 60, speed: 72, over: 250, runway: "24R" };
  const dep: AtcMove = { id: "d", cs: "SWA4411", reg: "", dep: true, gnd: true, eta: 50, speed: 0, over: 0, runway: "25R" };
  // (far out: nothing yet; the departure lined up and still: ready, line up and wait)
  let L = atc.step([{ ...arr, eta: 140 }, dep]);
  expect(L.map((l) => l.text)).toEqual([
    "Los Angeles Tower, Southwest four four one one, holding short runway two five right, ready for departure.",
    "Southwest four four one one, runway two five right, line up and wait.",
    "Line up and wait runway two five right, Southwest four four one one.",
  ]);
  // (a minute out: its call — 60 s at 72 m/s, two miles —, cleared to land, the read-back; said once)
  L = atc.step([arr, dep]);
  expect(L.map((l) => `${l.who}: ${l.text}`)).toEqual([
    "pilot: Los Angeles Tower, Delta two five three four, two mile final runway two four right.",
    "tower: Delta two five three four, Los Angeles Tower, runway two four right, cleared to land.",
    "pilot: Cleared to land runway two four right, Delta two five three four.",
  ]);
  expect(atc.step([arr, dep])).toEqual([]);
  // (the departure rolling: cleared for takeoff; climbing past 300 m: Departure; the arrival rolled out: Ground)
  expect(atc.step([{ ...dep, speed: 20, eta: 25 }]).map((l) => l.text)[0]).toBe(
    "Southwest four four one one, runway two five right, cleared for takeoff.",
  );
  expect(atc.step([{ ...dep, gnd: false, eta: -30, over: 400, speed: 90 }]).map((l) => l.text)[0]).toBe(
    "Southwest four four one one, contact Departure, good day.",
  );
  expect(atc.step([{ ...arr, gnd: true, eta: -25, speed: 20, over: 0 }]).map((l) => l.who)).toEqual(["tower", "pilot"]);
});

test("in French: numbers, flight numbers by pairs, runways", () => {
  expect([0, 7, 10, 16, 21, 26, 36, 70, 71, 77, 80, 81, 91, 99].map(numberFr)).toEqual([
    "zéro",
    "sept",
    "dix",
    "seize",
    "vingt et un",
    "vingt-six",
    "trente-six",
    "soixante-dix",
    "soixante et onze",
    "soixante-dix-sept",
    "quatre-vingts",
    "quatre-vingt-un",
    "quatre-vingt-onze",
    "quatre-vingt-dix-neuf",
  ]);
  expect(spellFr("1234")).toBe("douze trente-quatre");
  expect(spellFr("117")).toBe("un dix-sept");
  expect(spellFr("0812")).toBe("zéro huit douze");
  expect(spellFr("72AB")).toBe("soixante-douze Alfa Bravo");
  expect(telephonyFr("AFR1234")).toBe("Air France douze trente-quatre");
  expect(telephonyFr("TVF7421")).toBe("France Soleil soixante-quatorze vingt et un");
  expect(telephonyFr("00000000", "F-HBXA")).toBe("Foxtrot Hotel Bravo X-ray Alfa");
  expect(runwaySpokenFr("26L")).toBe("vingt-six gauche");
  expect(runwaySpokenFr("08")).toBe("zéro huit");
  expect(runwaySpokenFr("9R")).toBe("zéro neuf droite");
});

test("the radio's language: French to French crews at a French airfield (auto), or as the setting says", () => {
  expect(frenchCrew("AFR1234")).toBe(true);
  expect(frenchCrew("ZZZ1", "F-GKXA")).toBe(true);
  expect(frenchCrew("DAL2534", "N368NB")).toBe(false);
  expect(atcLang("auto", "LFPG", "AFR1234")).toBe("fr");
  expect(atcLang("auto", "LFPG", "DAL262")).toBe("en");
  expect(atcLang("auto", "KLAX", "AFR66")).toBe("en");
  expect(atcLang("fr", "KLAX", "DAL2534")).toBe("fr");
  expect(atcLang("en", "LFPG", "AFR1234")).toBe("en");
});

test("an arrival and a departure in French: the same moments, the French phraseology", () => {
  const atc = new AirportAtc("Paris Charles de Gaulle", "LFPG", "auto");
  const arr: AtcMove = { id: "a", cs: "AFR1234", reg: "F-GKXA", dep: false, gnd: false, eta: 60, speed: 72, over: 250, runway: "26L" };
  const dep: AtcMove = { id: "d", cs: "DAL263", reg: "N1", dep: true, gnd: true, eta: 50, speed: 0, over: 0, runway: "27L" };
  const L = atc.step([arr, dep]);
  expect(L.map((l) => `${l.lang} ${l.who}: ${l.text}`)).toEqual([
    "fr pilot: Paris Charles de Gaulle Tour, Air France douze trente-quatre, en finale deux nautiques, piste vingt-six gauche.",
    "fr tower: Air France douze trente-quatre, piste vingt-six gauche, autorisé atterrissage.",
    "fr pilot: Autorisé atterrissage vingt-six gauche, Air France douze trente-quatre.",
    "en pilot: Paris Charles de Gaulle Tower, Delta two six three, holding short runway two seven left, ready for departure.",
    "en tower: Delta two six three, runway two seven left, line up and wait.",
    "en pilot: Line up and wait runway two seven left, Delta two six three.",
  ]);
  const fr = new AirportAtc("Los Angeles", "KLAX", "fr");
  const D = { ...dep, cs: "DAL263" };
  expect(fr.step([D]).map((l) => l.text)).toEqual([
    "Los Angeles Tour, Delta deux soixante-trois, au point d'arrêt piste vingt-sept gauche, prêt au départ.",
    "Delta deux soixante-trois, alignez-vous piste vingt-sept gauche et attendez.",
    "On s'aligne et on attend vingt-sept gauche, Delta deux soixante-trois.",
  ]);
  expect(fr.step([{ ...D, speed: 20, eta: 25 }])[0]!.text).toBe("Delta deux soixante-trois, piste vingt-sept gauche, autorisé décollage.");
  expect(fr.step([{ ...D, gnd: false, eta: -30, over: 400, speed: 90 }])[1]!.text).toBe(
    "Avec le Départ, Delta deux soixante-trois, au revoir.",
  );
});
