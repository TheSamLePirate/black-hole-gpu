// The sea's voice (src/audio/sea-voice.ts, docs/AUDIO.md « Les sources »): a breaker heard when its sound has come, louder and deeper the higher, a voice kept on
// its wave, nothing where there is no sea, dull under the water. The graph is the explorer sound-explore's; the ear, the e2e near-life's.
import { describe, expect, test } from "bun:test";
import { breakerVoice, crash, SEA_BREAKERS, SEA_REF_M, type SeaBreaker, SeaEar, type SeaHeard } from "../src/audio/sea-voice";

const wave = (o: Partial<SeaBreaker> = {}): SeaBreaker => ({
  wave: 1,
  at: [0, 0, -20],
  height: 1.5,
  strength: 1,
  since: 1,
  length: 20,
  ...o,
});
const sea = (o: Partial<SeaHeard> = {}): SeaHeard => ({ breakers: [], edge: null, shore: 0, up: 2, under: false, hs: 1.5, wind: 6, ...o });

describe("a breaker", () => {
  test("silent until it falls, its crash at once, then its roar, no step on the way", () => {
    expect(crash(-0.2)).toBe(0);
    expect(crash(0.2)).toBeGreaterThan(1);
    expect(crash(6)).toBeCloseTo(0.55, 2);
    for (let t = -1; t < 8; t += 1 / 60) expect(Math.abs(crash(t + 1 / 60) - crash(t))).toBeLessThan(0.15);
  });
  test("heard as late as its sound comes: 170 m away, half a second after it fell", () => {
    expect(breakerVoice(wave({ at: [0, 0, -170], since: 0.2 })).roar).toBe(0);
    expect(breakerVoice(wave({ at: [0, 0, -170], since: 0.7 })).roar).toBeGreaterThan(0.2);
  });
  test("the higher, the louder and the deeper; the broader, the louder; hidden, silent", () => {
    const [small, big] = [breakerVoice(wave({ height: 0.5 })), breakerVoice(wave({ height: 3 }))];
    expect(big.roar).toBeGreaterThan(6 * small.roar);
    expect(breakerVoice(wave({ height: 20, length: 80 })).roar).toBeLessThan(2.7);
    expect(big.cutoff).toBeLessThan(small.cutoff);
    expect(breakerVoice(wave({ length: 60 })).roar).toBeGreaterThan(breakerVoice(wave()).roar);
    expect(breakerVoice(wave({ strength: 0 })).roar).toBe(0);
    // (its hiss brighter as it falls than when it runs in)
    const [now, later] = [breakerVoice(wave({ since: 0.2 })), breakerVoice(wave({ since: 6 }))];
    expect(now.hiss / now.roar).toBeGreaterThan(1.5 * (later.hiss / later.roar));
    for (const h of [0, 0.1, 1, 6, 20])
      for (const v of Object.values(breakerVoice(wave({ height: h }))).flat()) expect(Number.isFinite(v)).toBe(true);
  });
});

describe("the ear by the sea", () => {
  test("a voice stays on its wave as it comes in, whatever breaks beside it", () => {
    const ear = new SeaEar();
    const at = ear.voice(sea({ breakers: [wave({ wave: 7, at: [0, 0, -40] })] })).breakers.findIndex((b) => b);
    for (let d = 39; d > 5; d--) {
      const v = ear.voice(sea({ breakers: [wave({ wave: 8, at: [10, 0, -8], height: 3 }), wave({ wave: 7, at: [0, 0, -d] })] }));
      expect(v.breakers[at]!.at).toEqual([0, 0, -d]);
      expect(v.breakers.filter((b) => b).length).toBe(2);
    }
  });
  // (30 Dec 2026: the surf's rumble covered the waves, the same level on the sand and among them)
  test("a wave that falls thirty metres away stands over the surf's rumble", () => {
    const v = new SeaEar().voice(sea({ shore: 30, breakers: [wave({ at: [0, 0, -30], since: 0.4 })] }));
    expect((Math.max(...v.breakers.map((b) => b?.roar ?? 0)) * SEA_REF_M) / 30).toBeGreaterThan(2 * v.surf);
  });
  test("the loudest are the ones told one by one, no more than there are voices", () => {
    const many = Array.from({ length: 9 }, (_, k) => wave({ wave: k, at: [0, 0, -12 - 12 * k] }));
    const got = new SeaEar().voice(sea({ breakers: many })).breakers;
    expect(got.length).toBe(SEA_BREAKERS);
    expect(got.map((b) => -b!.at[2]).sort((a, b) => a - b)).toEqual([12, 24, 36, 48]);
  });
  test("the surf fades inland and with the height; the open sea has none; the chop stops at the shore", () => {
    const of = (o: Partial<SeaHeard>) => new SeaEar().voice(sea(o));
    expect(of({ shore: -600 }).surf).toBeLessThan(0.25 * of({ shore: 0 }).surf);
    expect(of({ up: 300 }).surf).toBeLessThan(0.25 * of({ up: 2 }).surf);
    expect(of({ shore: null }).surf).toBe(0);
    expect(of({ shore: -100 }).chop).toBe(0);
    expect(of({ shore: null }).chop).toBeGreaterThan(0);
    expect(of({ hs: 4 }).surf).toBeGreaterThan(3 * of({ hs: 1 }).surf);
  });
  test("the edge sounds as its sheet moves, up or down, and is silent at rest; rock is duller than sand", () => {
    const edge = (speed: number, stone = 0) => new SeaEar().voice(sea({ edge: { at: [3, -1, 0], speed, stone } })).edge!;
    expect(edge(0).gain).toBe(0);
    expect(edge(0.3).gain).toBeCloseTo(edge(-0.3).gain, 9);
    expect(edge(9).gain).toBeLessThanOrEqual(0.16);
    expect(edge(0.3, 1).cutoff).toBeLessThan(edge(0.3, 0).cutoff);
  });
  test("under the water only the deep comes through", () => {
    expect(new SeaEar().voice(sea({ under: true })).through).toBeLessThan(600);
    expect(new SeaEar().voice(sea()).through).toBeGreaterThan(15_000);
  });
});
