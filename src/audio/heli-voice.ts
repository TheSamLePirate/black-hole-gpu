// The helicopters' voice (docs/PLAN-NAVETTE-HELICOPTERES.md, H2, H5): what its rotor, its shrouded tail fan and its turbines sound like this
// frame, from the flight's own state — no recording. Pure (tests/heli-voice.test.ts); audio/engine.ts plays it.
//
// The frequencies are physics: the main rotor's blades pass B·Ω/2π times a second (five at 383 rpm: 32 Hz — a beat more than a note), the
// fan's ten at 3 584 rpm: about 600 Hz, its whine. The levels are ESTIMATED: the beat grows with the blades' load, and slaps when they cut
// their own wake — coming down with some speed ahead, or in a hard turn —; the wash's breath with the thrust; the turbines' whine with their
// gas generators' speed, which follows the power they give.

export interface HeliSoundIn {
  /** the rotor's speed [rad/s], its blades; the fan's, its blades */
  omega: number;
  blades: number;
  fanOmega: number;
  fanBlades: number;
  /** the rotor's thrust over its weight, the fan's pitch −1 … 1 */
  load: number;
  pedal: number;
  /** speed through the air, climb [m/s] */
  air: number;
  climb: number;
  /** how deep in its own ring 0 … 1 */
  ring: number;
  /** each engine's power over its take-off one 0 … (stopped: null) */
  power: readonly (number | null)[];
}
export interface HeliVoice {
  /** the blades' passing [Hz], the beat's level 0 … 1, its slap 0 … 1 */
  beatHz: number;
  beat: number;
  slap: number;
  /** the wash's breath 0 … 1 */
  wash: number;
  /** the fan's whine [Hz], its level */
  fanHz: number;
  fan: number;
  /** the turbines' whine [Hz], its level 0 … 1 */
  turbineHz: number;
  turbine: number;
}
const TAU = 2 * Math.PI;
const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
/** a gas generator's whine [Hz], idling, at take-off power (its 14 000 … 52 000 rpm heard an octave or two under its blades' passing) */
const TURBINE = { idle: 2300, full: 4300 };

export function heliVoice(i: HeliSoundIn, rated = { omega: 40.9, fanOmega: 374 }): HeliVoice {
  const n = clamp(i.omega / rated.omega, 0, 1.2);
  const nf = clamp(i.fanOmega / rated.fanOmega, 0, 1.2);
  // (its own wake cut: sinking 2 … 6 m/s at 15 … 45 m/s ahead)
  const bvi = clamp(1 - Math.abs(-i.climb - 4) / 3.2) * clamp((i.air - 9) / 8) * clamp((56 - i.air) / 14);
  // (the advancing blade near the sound's speed, fast)
  const fast = clamp((i.air - 58) / 20);
  const on = i.power.filter((p): p is number => p !== null);
  const pw = on.length ? on.reduce((a, b) => a + b, 0) / on.length : 0;
  return {
    beatHz: (i.omega * i.blades) / TAU,
    beat: n ** 3 * clamp(0.3 + 0.55 * i.load, 0, 1.4),
    slap: Math.min(1, n ** 3) * clamp(0.12 + 0.75 * bvi + 0.45 * Math.max(0, i.load - 1.15) + 0.5 * fast + 0.4 * i.ring),
    wash: Math.min(1, n ** 2.5) * clamp(0.25 + 0.45 * i.load + 0.35 * i.ring),
    fanHz: (i.fanOmega * i.fanBlades) / TAU,
    fan: Math.min(1, nf ** 3) * clamp(0.25 + 0.75 * Math.abs(i.pedal)),
    turbineHz: TURBINE.idle + (TURBINE.full - TURBINE.idle) * clamp(pw) ** 0.4,
    turbine: on.length ? (on.length / Math.max(i.power.length, 1)) * (0.35 + 0.65 * clamp(pw)) : 0,
  };
}
