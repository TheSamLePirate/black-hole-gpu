// The intro's camera (src/intro/hole.ts), a pure function of the time: the studio's line of light is the accretion disk seen by its
// edge; the camera comes nearer and rises, gravity lifts the far side of the disk over the shadow, the hole is there; at the
// sequence's end it glides to its place behind the title — to the right of the menu. The page's CSS (intro.css) keeps the same
// clock: the studio's card 0.4–3 s, the name from 3.9 s, the title from 6.5 s. Unit-tested (tests/intro-hole.test.ts).

export type IntroVersion = "full" | "short" | "still";

export interface HolePose {
  /** the camera: its distance [M], its height over the disk's plane [°], its roll [°], its vertical field [°] */
  r: number;
  incl: number;
  roll: number;
  fov: number;
  /** the hole's place in the picture, from the centre, in picture heights (x to the right, y up) */
  x: number;
  y: number;
  /** the disk's light: how far out it has caught (0…1), how bright */
  lit: number;
  gain: number;
  /** the light bent over and under the shadow: none (0) … all of it (1), from the sides to the top */
  arc: number;
  /** the sky's light, and the lens's long streak */
  sky: number;
  streak: number;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
export const smooth = (a: number, b: number, t: number) => {
  const x = clamp((t - a) / (b - a));
  return x * x * x * (x * (6 * x - 15) + 10);
};
/** an exponential ease out: quick, then settling */
const out = (a: number, b: number, t: number) => {
  const x = clamp((t - a) / (b - a));
  return x >= 1 ? 1 : 1 - 2 ** (-9 * x) * (1 - x);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** its place while the sequence shows it: over the name */
export function heroPose(aspect: number): HolePose {
  const tall = aspect < 0.9;
  return {
    r: tall ? 62 : 38,
    incl: 7.5,
    roll: -6,
    fov: 40,
    x: 0,
    y: tall ? 0.1 : 0.115,
    lit: 1,
    gain: 1,
    arc: 1,
    sky: 1,
    streak: 0.35,
  };
}

/** its place behind the title: right of the menu on a wide page, at its head on a tall one */
export function titlePose(aspect: number): HolePose {
  const tall = aspect < 0.9;
  return {
    ...heroPose(aspect),
    r: tall ? 72 : mix(42, 37, clamp((aspect - 1.3) / 1.1)),
    incl: 9,
    roll: -9,
    x: tall ? 0.12 : 0.2 * aspect,
    y: tall ? 0.2 : 0.155,
    gain: tall ? 0.55 : 0.92,
    streak: 0.22,
  };
}

/**
 * The pose `t` seconds into the sequence; `dock` seconds since the name was handed over to the title (null: not yet); `aspect` the
 * page's width over its height.
 */
export function holePose(t: number, version: IntroVersion, dock: number | null, aspect: number): HolePose {
  const hero = heroPose(aspect);
  let p: HolePose;
  if (version === "full") {
    // (0.45 s: the line opens — the disk by its edge, far, none of the bent light yet; 2.7 s: the way in; 3.3 s: the arcs rise)
    const go = smooth(2.35, 5.6, t);
    const up = smooth(2.7, 5.9, t);
    p = {
      r: mix(aspect < 0.9 ? 74 : 56, hero.r, go),
      incl: mix(0.55, hero.incl, up),
      roll: mix(0, hero.roll, up),
      fov: hero.fov,
      x: 0,
      y: mix(0, hero.y, go),
      lit: out(0.45, 2.1, t),
      gain: mix(3.2, 1, smooth(0.6, 3.9, t)) * mix(1, 0.62, smooth(1.0, 1.7, t) * (1 - smooth(2.5, 3.3, t))),
      arc: smooth(2.6, 4.5, t),
      sky: smooth(2.9, 5.6, t),
      streak: mix(1.9, hero.streak, smooth(1.2, 4.2, t)),
    };
  } else if (version === "short") {
    const k = out(0.05, 1.7, t);
    p = {
      ...hero,
      r: mix(hero.r * 1.35, hero.r, k),
      incl: mix(3.5, hero.incl, k),
      lit: out(0, 1.0, t),
      gain: mix(1.7, 1, k) * smooth(0, 0.35, t),
      arc: smooth(0.05, 0.85, t),
      sky: smooth(0.1, 1.2, t),
      streak: mix(0.9, hero.streak, k),
    };
  } else p = { ...hero, gain: smooth(0, 0.4, t), sky: smooth(0, 0.6, t) };
  if (dock !== null) {
    const end = titlePose(aspect);
    const k = version === "still" ? 1 : smooth(0, 2.1, dock);
    for (const key of Object.keys(p) as (keyof HolePose)[]) p[key] = mix(p[key], end[key], k);
  }
  // (it never quite stops: a slow breath of the camera, once the sequence is over)
  if (version !== "still") {
    const live = smooth(version === "full" ? 5 : 1.2, version === "full" ? 9 : 5, t);
    p.incl += live * 1.1 * Math.sin(t * 0.071);
    p.roll += live * 0.9 * Math.sin(t * 0.053 + 1);
    p.r *= 1 + live * 0.022 * Math.sin(t * 0.047 + 2);
  }
  return p;
}

/** The camera leant towards the pointer (−1…1 from the page's middle: x to the right, y up): a degree or two, the hole a little aside. */
export function lean(p: HolePose, x: number, y: number): HolePose {
  return { ...p, incl: p.incl + 1.5 * y, roll: p.roll - 1.1 * x, x: p.x - 0.012 * x, y: p.y - 0.008 * y };
}

/** nobody there for this long [s]: the picture slows to a stop in SLOW_S, then nothing is drawn until someone moves */
export const IDLE_S = 40;
export const SLOW_S = 6;
/** how fast its time runs, `idle` seconds after the player's last move: 1, then down to 0 */
export const pace = (idle: number) => 1 - smooth(IDLE_S, IDLE_S + SLOW_S, idle);

/** whether the camera still travels (the picture then drawn at the screen's rate, else at 30 images a second) */
export const travelling = (t: number, version: IntroVersion, dock: number | null) =>
  version !== "still" && (t < (version === "full" ? 6.2 : 2) || (dock !== null && dock < 2.3));
