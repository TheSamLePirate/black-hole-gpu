// The flown drone's voice (PLAN-DRONE-SIM-AAA DS9): what each of its rotors sounds like this frame, from the flight's own state —
// no recording, no file. A quad's sound is its props' blade-passing tone and harmonics (the « buzz »), their broadband noise (the
// blades' turbulence, louder in the propwash), the motors' electrical whine (the ESC commutating at the pole pairs' rate), and a
// prop out of balance beating once a turn. Pure (tests/dronesim-sound.test.ts); audio/engine.ts plays it.
//
// The frequencies are physics: a rotor at ω [rad/s] turns f = ω/2π times a second, its blades pass B·f times, its windings are
// switched p·f times (p the motor's pole pairs). The levels are ESTIMATED (no recording of these airframes measured here): the
// tone's amplitude grows as the rotor's speed squared over its hover's (a prop's loading noise follows its thrust), the
// broadband's as its speed to the 2.5 (the blades' turbulence with the tip speed), scaled by the tip's speed against the 5″'s
// cubed (a bigger, faster tip louder) — docs/VOL-DRONES §2, « Le son ».

/** What the voice reads of a drone (drone/flight.ts's state and its airframe). */
export interface DroneSoundIn {
  /** each rotor's speed [rad/s] (≤ 0: still) */
  omega: ArrayLike<number>;
  /** each prop's health (1 whole, 0.6 chipped, 0 broken off) */
  health: ArrayLike<number>;
  /** each rotor's propwash noise (drone/air.ts: its thrust's relative wobble, 0 calm) */
  wash: ArrayLike<number>;
  /** the airframe: its id, its prop's diameter [m], its hover rotor speed [rad/s] */
  id: string;
  diameter: number;
  hoverOmega: number;
}

/** One rotor's voice this frame. */
export interface RotorVoice {
  /** turns a second [Hz]; the blades' passing [Hz]; the windings' switching [Hz] */
  revHz: number;
  bpfHz: number;
  motorHz: number;
  /** the blade tone's amplitude, the motor whine's, the broadband's — linear, 1 ≈ the 5″'s at its hover */
  tone: number;
  whine: number;
  noise: number;
  /** the broadband's centre [Hz] */
  noiseHz: number;
  /** a prop out of balance: its once-a-turn beat's depth 0…1 */
  wobble: number;
}

/** A family's props and motors: its blades and its motors' pole pairs (12N14P: 7; 9N12P: 6), with their sources. */
export const DRONE_ACOUSTICS: Readonly<Record<string, { blades: number; polePairs: number; source: string }>> = {
  "fpv5-freestyle": { blades: 3, polePairs: 7, source: "CONSTANTES-5POUCES P1 (5×4.3×3); 2207, 12N14P" },
  "whoop-65": { blades: 3, polePairs: 6, source: "CONSTANTES-DS8 H1 (GF 1207-3P), W6 (9N12P)" },
  "cinewhoop-3": { blades: 3, polePairs: 7, source: "CONSTANTES-DS8 CW1 (DT76×3); 1404 12N14P (ESTIMATED: the class's)" },
  "longrange-7": { blades: 3, polePairs: 7, source: "CONSTANTES-DS8 H3 (GF 7040-3); 2808 12N14P" },
  "photo-250": { blades: 2, polePairs: 7, source: "CONSTANTES-PHOTO (two-blade props); pole pairs ESTIMATED" },
  "photo-720": { blades: 2, polePairs: 7, source: "CONSTANTES-PHOTO (two-blade props); pole pairs ESTIMATED" },
};
const FALLBACK = { blades: 3, polePairs: 7, source: "" };

/** The 5″'s hover tip speed [m/s] (its hover, √(0.65 g / 4 / k_T) with CONSTANTES-5POUCES P3's k_T: 1 097 rad/s, × its 0.0635 m
 *  radius): the levels' reference. */
const TIP_5 = Math.sqrt((0.65 * 9.80665) / 4 / 1.324e-6) * 0.0635;

/** Each rotor's voice. */
export function droneVoice(d: DroneSoundIn): RotorVoice[] {
  const A = DRONE_ACOUSTICS[d.id] ?? FALLBACK;
  const tipH = d.hoverOmega * (d.diameter / 2);
  const size = (tipH / TIP_5) ** 3;
  const out: RotorVoice[] = [];
  for (let i = 0; i < d.omega.length; i++) {
    const w = Math.max(0, d.omega[i] ?? 0);
    const rev = w / (2 * Math.PI);
    const r = d.hoverOmega > 0 ? w / d.hoverOmega : 0;
    const h = Math.min(1, Math.max(0, d.health[i] ?? 1));
    const wash = Math.max(0, d.wash[i] ?? 0);
    // (a prop broken off: no blades to pass — the motor spins free, its whine left; chipped: a blade short, the tone weaker)
    const blades = h > 0 ? 1 : 0;
    out.push({
      revHz: rev,
      bpfHz: A.blades * rev,
      motorHz: A.polePairs * rev,
      tone: blades * size * h * r * r,
      whine: 0.12 * size * Math.min(r, 2) * (h > 0 ? 1 : 1.6),
      noise: blades * size * h * r ** 2.5 * (1 + 4 * wash),
      noiseHz: 2.5 * A.blades * rev,
      // (chipped: its blades unequal, the thrust beating once a turn — the deeper the more lost; whole or gone: none)
      wobble: h > 0 && h < 1 ? Math.min(1, 1.5 * (1 - h)) : 0,
    });
  }
  return out;
}

/** The loudest rotor's blade-passing frequency [Hz] (the buzz one hears) — for the e2e's spectrum and TARS. */
export function mainBpf(v: readonly RotorVoice[]): number {
  let best = 0;
  let f = 0;
  for (const r of v)
    if (r.tone > best) {
      best = r.tone;
      f = r.bpfHz;
    }
  return f;
}
