// The sea's voice (Sam's near sea, 29 Dec 2026; docs/PLAN-MER-PROCHE-AAA.md « Le son »): what each breaker that is drawn sounds like from where
// one stands — its crash when it falls, its roar while it runs, the hiss it leaves —, the sheet that runs up the sand and draws back, the surf
// farther off, the chop of the open sea, all of it dull under the water. No recording, no file. Pure (tests/sea-voice.test.ts);
// sea/near-sea.ts tells what breaks (heard()), audio/engine.ts plays it.
//
// What is physics: a breaker is heard as late as its sound takes to come (340 m/s); the higher, the deeper its roar; the loudness of surf goes
// as its height to the 1.5 in pressure (its power about as the wave's, H² times its breadth). The levels are ESTIMATED: no recording measured here.

type V3 = [number, number, number];

/** a breaker as the sea has it now */
export interface SeaBreaker {
  /** the crest it belongs to: the same from one reading to the next */
  wave: number;
  /** where, from the ear [m: x right, y up, z behind — Web Audio's listener] */
  at: V3;
  /** its height [m], how much of it shows (0 … 1), how long ago it began to fall [s] (under 0: not yet), its breadth [m] */
  height: number;
  strength: number;
  since: number;
  length: number;
}
/** what there is to hear of the sea at a place */
export interface SeaHeard {
  breakers: readonly SeaBreaker[];
  /** the water's edge nearest: where from the ear, how fast the sheet there rises or falls [m/s], how much of a rock's it is (0 … 1) */
  edge: { at: V3; speed: number; stone: number } | null;
  /** the ear from the shore [m] (0: at it; null: none near), over the water [m], under it */
  shore: number | null;
  up: number;
  under: boolean;
  /** the waves' height out there [m], the wind [m/s] */
  hs: number;
  wind: number;
}

/** a breaker's voice: its place, its crash and roar (deep), its hiss (bright), the roar's highest note [Hz] */
export interface BreakerVoice {
  at: V3;
  roar: number;
  hiss: number;
  cutoff: number;
}
export interface SeaVoice {
  breakers: (BreakerVoice | null)[];
  /** the surf all along the coast, past the breakers that are told one by one */
  surf: number;
  /** the open sea's chop */
  chop: number;
  edge: { at: V3; gain: number; cutoff: number } | null;
  /** the highest note that gets through [Hz]: the air's 18 000, the water's 420 */
  through: number;
}

/** the breakers heard one by one, each from its place */
export const SEA_BREAKERS = 4;
/** the distance a breaker's own level is told at [m]: the engine's panners take it from there */
export const SEA_REF_M = 12;
const SOUND = 340;
const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

/** How loud a breaker is `t` seconds after it began to fall: nothing before, its crash at once, then the roar of what runs in. */
export function crash(t: number): number {
  if (!(t > -0.15)) return 0;
  const rise = clamp((t + 0.15) / 0.3);
  return rise * rise * (3 - 2 * rise) * (0.55 + 0.75 * Math.exp(-Math.max(t - 0.15, 0) / 0.8));
}

/** A breaker's voice as it reaches the ear. */
export function breakerVoice(b: SeaBreaker): BreakerVoice {
  const d = Math.hypot(...b.at);
  const t = b.since - d / SOUND;
  const H = Math.max(b.height, 0);
  // (over the surf's rumble from thirty metres away; the biggest ones press on each other's room, not on the ears)
  const force = 0.8 * (H / 1.5) ** 1.5 * Math.sqrt(clamp(b.length, 4, 80) / 20) * clamp(b.strength) ** 0.7;
  const level = (force / (1 + force / 2)) * crash(t);
  // (what falls is bright; the foam it leaves goes on hissing when the roar is over)
  const bright = 0.3 + 0.45 * Math.exp(-Math.max(t, 0) / 1.2);
  return { at: b.at, roar: level, hiss: level * bright, cutoff: 260 + 420 / Math.max(Math.sqrt(H), 0.45) };
}

/** The ear by the sea: which breaker each voice is on — kept from one reading to the next, a voice never thrown from a wave to another
 *  while it is heard. */
export class SeaEar {
  private on: ({ wave: number; at: V3 } | null)[] = Array(SEA_BREAKERS).fill(null);

  voice(h: SeaHeard): SeaVoice {
    const heard = h.breakers
      .map((b) => ({ b, v: breakerVoice(b) }))
      .map((x) => ({ ...x, loud: (x.v.roar * SEA_REF_M) / Math.max(Math.hypot(...x.b.at), SEA_REF_M) }))
      .filter((x) => x.loud > 1e-4)
      .sort((a, b) => b.loud - a.loud)
      .slice(0, SEA_BREAKERS);
    const out: (BreakerVoice | null)[] = Array(SEA_BREAKERS).fill(null);
    const left = new Set(heard);
    // (the same crest, not a place along it that has nothing to do with the last one)
    this.on = this.on.map((was, k) => {
      if (!was) return null;
      let best: (typeof heard)[number] | null = null,
        by = 40;
      for (const x of left) {
        const far = Math.hypot(x.b.at[0] - was.at[0], x.b.at[1] - was.at[1], x.b.at[2] - was.at[2]);
        if (x.b.wave === was.wave && far < by) (best = x), (by = far);
      }
      if (!best) return null;
      left.delete(best);
      out[k] = best.v;
      return { wave: best.b.wave, at: best.b.at };
    });
    for (const x of left) {
      const k = out.indexOf(null);
      if (k < 0) break;
      out[k] = x.v;
      this.on[k] = { wave: x.b.wave, at: x.b.at };
    }
    const sea = Math.min((Math.max(h.hs, 0) / 1.5) ** 1.5, 5),
      high = 1 / (1 + Math.max(h.up, 0) / 60);
    const e = h.edge,
      far = e ? Math.hypot(...e.at) : 0;
    return {
      breakers: out,
      surf: h.shore === null ? 0 : 0.05 * sea * Math.exp(-Math.abs(h.shore) / 350) * high,
      // (inland the open sea is the surf's alone)
      chop:
        (0.012 + 0.05 * Math.min((Math.max(h.wind, 0) / 10) ** 1.5, 2) + 0.02 * Math.min(h.hs, 3)) *
        Math.exp(-Math.max(h.up, 0) / 25) *
        (h.shore === null ? 1 : clamp(1 + h.shore / 40)),
      // (sand hisses; among rocks the water slaps and gurgles, lower)
      edge: e && far < 80 ? { at: e.at, gain: 0.16 * clamp(Math.abs(e.speed) / 0.35) ** 0.8, cutoff: 6500 - 4300 * clamp(e.stone) } : null,
      through: h.under ? 420 : 18_000,
    };
  }

  forget() {
    this.on.fill(null);
  }
}
