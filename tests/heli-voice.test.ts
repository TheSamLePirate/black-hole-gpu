import { expect, test } from "bun:test";
import { heliVoice, type HeliSoundIn } from "../src/audio/heli-voice";
import { FENESTRON, H145_MAIN } from "../src/heli/h145";

// The H145's voice (src/audio/heli-voice.ts): its tones where its blades pass, its slap where a helicopter slaps, silence stopped.
const hover: HeliSoundIn = {
  ...{ omega: H145_MAIN.omega, blades: H145_MAIN.blades, fanOmega: FENESTRON.omega, fanBlades: FENESTRON.blades },
  ...{ load: 1, pedal: 0.45, air: 0, climb: 0, ring: 0, power: [0.6, 0.6] },
};
test("the tones are the blades' passing: 32 Hz for the rotor, some 600 Hz for the fan", () => {
  const v = heliVoice(hover);
  expect(v.beatHz).toBeWithin(31, 34);
  expect(v.fanHz).toBeWithin(570, 620);
  expect(v.turbineHz).toBeWithin(2300, 4300);
});
test("it slaps coming down through its own wake, not in a cruise", () => {
  const cruise = heliVoice({ ...hover, air: 50 });
  const down = heliVoice({ ...hover, air: 30, climb: -4 });
  expect(down.slap).toBeGreaterThan(2 * cruise.slap);
  expect(heliVoice({ ...hover, load: 1.8, air: 40 }).slap).toBeGreaterThan(cruise.slap);
  expect(heliVoice({ ...hover, ring: 1 }).slap).toBeGreaterThan(heliVoice(hover).slap);
});
test("stopped, it is silent; an engine out, its whine halves", () => {
  const off = heliVoice({ ...hover, omega: 0, fanOmega: 0, power: [null, null] });
  expect([off.beat, off.slap, off.wash, off.fan, off.turbine]).toEqual([0, 0, 0, 0, 0]);
  const one = heliVoice({ ...hover, power: [0.6, null] });
  expect(one.turbine).toBeCloseTo(heliVoice(hover).turbine / 2, 5);
});
test("every level stays in its bounds, whatever the flight", () => {
  for (const omega of [0, 20, 41, 50])
    for (const air of [-10, 0, 30, 90])
      for (const climb of [-15, -4, 0, 10])
        for (const load of [0, 1, 2.5]) {
          const v = heliVoice({ ...hover, omega, air, climb, load, ring: 1, power: [1.6, null] });
          for (const k of ["slap", "wash", "fan", "turbine"] as const) expect(v[k]).toBeWithin(0, 1.0001);
          expect(v.beat).toBeWithin(0, 2.5);
        }
});
