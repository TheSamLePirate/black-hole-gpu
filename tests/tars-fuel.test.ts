import { expect, test } from "bun:test";
import { FuelRate, Tars, type Personality, type TarsState } from "../src/game/tars";
import { lang, setLang } from "../src/i18n";

// TARS asked for the fuel without a key (his written answers): a spacecraft's in Δv, an aircraft's in kilograms and minutes — an F-35
// was told « 0.0 metres per second of delta-v » until 29 Dec 2026.

const base = { fuel: 0.62, dv: 0, body: "Earth", altKm: 3, status: null, landed: false, docked: false, speed: 200 };
const state = (o: Partial<TarsState>) => ({ ...base, target: null, next: null, stage: null, auto: "none", dtau: null, ...o }) as TarsState;
const honest = { humour: 0, honesty: 100, chatter: 50 } as unknown as Personality;
const ask = (s: TarsState) => new Tars(1).answer("how much fuel?", s, honest).text;

test("an aircraft's fuel: kilograms and minutes, never a delta-v; a spacecraft's still its delta-v", () => {
  const jet = ask(state({ fuelKg: 3800, fuelMin: 41.6 }));
  expect(jet).toMatch(/3,800 kilograms/);
  expect(jet).toMatch(/42 minutes/);
  expect(jet).not.toMatch(/delta-v/);
  // (just taken over: how fast it drinks not known yet)
  expect(ask(state({ fuelKg: 3800, fuelMin: null }))).not.toMatch(/minutes|delta-v|NaN|null/);
  expect(ask(state({ fuel: 0.06, fuelKg: 370, fuelMin: 4 }))).toMatch(/370 kilograms.*Time to land/);
  // (the witness: a spacecraft's answer is the one an aircraft had)
  expect(ask(state({ dv: 2400 }))).toMatch(/delta-v/);
});

test("how long it lasts, read from the tanks: known in seconds, followed as the throttle moves, forgotten at a refuelling or another craft", () => {
  const R = new FuelRate();
  let kg = 3000;
  let last: number | null = null;
  // (1.5 kg/s for two minutes)
  for (let t = 0; t <= 120; t++) {
    last = R.minutes("f35", kg, t);
    if (t === 3) expect(last).toBeNull();
    if (t === 8) expect(last!).toBeCloseTo(kg / 1.5 / 60, 0);
    kg -= 1.5;
  }
  expect(last!).toBeCloseTo((kg + 1.5) / 1.5 / 60, 0);
  // (the throttle back: 0.5 kg/s, followed within a minute)
  for (let t = 121; t <= 190; t++) {
    last = R.minutes("f35", kg, t);
    kg -= 0.5;
  }
  expect(last!).toBeCloseTo(kg / 0.5 / 60, 0);
  expect(R.minutes("f35", 6000, 191)).toBeNull();
  expect(R.minutes("a320", 6000, 192)).toBeNull();
  // (parked, engine off: nothing drunk, no end to it)
  for (let t = 200; t < 300; t++) last = R.minutes("a320", 6000, t);
  expect(last).toBeNull();
});

test("asked where we are, in French: the state translated, the body's article, the comma of the language", () => {
  const was = lang;
  try {
    setLang("fr");
    const said = new Tars(1).answer("où sommes-nous ?", state({ body: "Terre", altKm: 1.5, status: "IN FLIGHT" }), honest).text;
    expect(said).toBe("1,5 kilomètres au-dessus de la Terre. En vol.");
  } finally {
    setLang(was);
  }
});
