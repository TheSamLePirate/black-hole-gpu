// The Space Shuttle's terminal area energy management and landing (docs/PLAN-NAVETTE-HELICOPTERES.md, N2–N3; Shuttle Crew Operations Manual,
// 6 — Entry): from Mach 2.5, 25 km up and 110 km of way to go, with no engine: the heading alignment cone — a circle tangent to the runway's
// axis 13 km before the threshold, tightening as it is flown — chosen on the side and with the turns whose way fits the energy left, the
// height kept to the way's own, the speed brake on the energy; then the final: 20° down to an aim point 2.2 km short of the runway, a
// pull-up at 600 m onto 1.5°, the flare, 200 kt at the wheels. Pure: the runway's frame in, the path, the bank and the brake out.

import { type LandingSpec, landingProfile } from "../controller/landing-profile";

const G0 = 9.81;
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const lerp = (a: number, b: number, k: number) => a + (b - a) * clamp(k, 0, 1);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const TAU = 2 * Math.PI;

/** Its landing: the touchdown 760 m past the threshold (2 500 ft), the inner slope 1.5°, the outer 20° (18° when heavy), the pull-up 2.8 km
 *  long begun at 585 m — aimed 2.24 km before the threshold (7 500 ft). */
export const SHUTTLE_LANDING: LandingSpec = { td: 760, gi: (1.5 * Math.PI) / 180, hF: 9, hC: 75, goMax: 0.349, goNom: 0.349 };
const FIX = { go: SHUTTLE_LANDING.goNom, lb: 2800 };
export const shuttleProfile = (x: number, h = 0) => landingProfile(x, h, 160, FIX, SHUTTLE_LANDING);

/** The cone: its circles leave the axis at `near`/`far` before the threshold [m]; its radius, 5 km at the axis, grows with the turn left
 *  (0.093 ft/°²: 1.6 km more at 240°). */
export const HAC = { far: 13e3, near: 9e3, r: 5000, r2: 93, rMax: 9000 } as const;
const radiusAt = (psi: number) => Math.min(HAC.r + HAC.r2 * psi * psi, HAC.rMax);
/** its arc's length from `psi` to go [m] */
function arc(psi: number): number {
  const p = Math.min(psi, Math.sqrt((HAC.rMax - HAC.r) / HAC.r2));
  return HAC.r * p + (HAC.r2 * p ** 3) / 3 + (psi - p) * HAC.rMax;
}

/** The nominal descent by the way left to the threshold: its height [m] over it, its slope, its speed [m/s]. */
export function nominal(s: number): { h: number; slope: number; v: number; e: number } {
  // (the final's to 13 km; its slope kept to 35 km, eased by 47 km to the supersonic glide's)
  let h: number, slope: number;
  if (s <= HAC.far) {
    const P = shuttleProfile(-s);
    h = P.h;
    slope = -P.slope;
  } else {
    const h13 = shuttleProfile(-HAC.far).h;
    const steep = 0.345,
      flat = 0.165,
      a = 35e3,
      b = 47e3;
    const x = s;
    const k = clamp((x - a) / (b - a), 0, 1);
    slope = steep + (flat - steep) * k;
    h = h13 + steep * (Math.min(x, a) - HAC.far);
    if (x > a) h += (b - a) * (steep * k + ((flat - steep) * k * k) / 2);
    if (x > b) h += flat * (x - b);
  }
  const v = s < 41e3 ? lerp(178, 300, (s - 10e3) / 31e3) : s < 111e3 ? lerp(300, 745, (s - 41e3) / 70e3) : 745 + (s - 111e3) * 0.0075;
  return { h, slope, v, e: h + (v * v) / (2 * G0) };
}

/** The way the energy height `e` [m] is worth on the nominal descent [m]. */
export function wayFor(e: number): number {
  let lo = 0,
    hi = 400e3;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (nominal(m).e < e) lo = m;
    else hi = m;
  }
  return lo;
}

export interface TaemIn {
  /** along the runway from the threshold, across it to the right [m]; the height over the threshold, over the ground below [m] */
  along: number;
  across: number;
  h: number;
  agl: number;
  /** the course from the runway's [rad, + right], the path's angle [rad]; the speeds: over the ground, through the air, equivalent [m/s] */
  chi: number;
  gam: number;
  speed: number;
  air: number;
  eas: number;
  mach: number;
  dt: number;
}

/** One way round: the side of the axis its circle lies on (+1 right), where it leaves the axis, its whole turns more. */
export interface Way {
  side: 1 | -1;
  start: number;
  turns: 0 | 1;
}
export interface TaemRun {
  way: Way | null;
  /** off its course to lose what the way and the brake will not (an S-turn) */
  aside?: boolean;
  leg: "acquire" | "cone" | "final";
  trkInt: number;
  gRise?: number;
  aglPrev?: number;
}
export const newTaem = (): TaemRun => ({ way: null, leg: "acquire", trkInt: 0 });

export interface TaemOut {
  leg: TaemRun["leg"];
  bank: number;
  gRef: number;
  gdotRef: number;
  brake: number;
  /** the way left to the threshold [m], the energy height and what that way asks [m]; the height the way asks */
  toGo: number;
  energy: number;
  need: number;
  hRef: number;
  phase?: ReturnType<typeof landingProfile>["phase"];
}

/** A way's geometry from here: the turn left on its circle past the tangent [rad], the way left [m], the course to fly [rad], the offset
 *  from the circle [m] and its radius there. */
export function wayFrom(w: Way, i: Pick<TaemIn, "along" | "across" | "chi" | "speed">, onCone = false) {
  const u = i.along + w.start,
    x = i.across - w.side * HAC.r;
  // (the circle's centre is a final radius off the axis: a wider turn spirals in onto it)
  const d = Math.hypot(u, x);
  // (the turn left where the craft is: 0 on the axis heading down the runway)
  const here = (Math.atan2(-u, -w.side * x) + TAU) % TAU;
  if (onCone) {
    const r = radiusAt(here + w.turns * TAU);
    const course = -w.side * here;
    return { psi: here + w.turns * TAU, toGo: arc(here + w.turns * TAU) + w.start, course, d, r, straight: 0 };
  }
  let psi = here,
    r: number = HAC.r;
  for (let k = 0; k < 3; k++) {
    r = radiusAt(psi + w.turns * TAU);
    psi = (here - Math.acos(clamp(r / Math.max(d, 1), 0, 1)) + 2 * TAU) % TAU;
  }
  const straight = Math.sqrt(Math.max(d * d - r * r, 0));
  const course = wrap(-w.side * psi);
  // (the turn onto that course: its arc more than the straight line, at a 40° bank)
  const dchi = Math.abs(wrap(course - i.chi));
  const rt = (i.speed * i.speed) / (G0 * 0.84);
  const all = psi + w.turns * TAU;
  return { psi: all, toGo: rt * (dchi - Math.sin(dchi) * 0.5) + straight + arc(all) + w.start, course, d, r, straight };
}

const WAYS: Way[] = ([1, -1] as const).flatMap((side) => ([0, 1] as const).map((turns) => ({ side, start: HAC.far, turns })));

/** What the speed brake, full out, loses over a way beyond its nominal descent [m of energy height], to join the final right. */
const brakeable = (toGo: number) => 0.25 * Math.max(toGo - 14e3, 0) + 1500;
/** The energy its best glide needs of the nominal descent's: that one flies a third of its brake out. */
const BEST = 0.8;

/** The way that fits the energy best: past what the nominal descent flies it eats the brake's margin, past its best glide it costs three
 *  times what is missing; too short, what the brake will not lose. */
function choose(R: TaemRun, i: TaemIn, energy: number): Way {
  const able = wayFor(energy),
    most = wayFor(energy / BEST);
  const cost = (w: Way) => {
    const g = wayFrom(w, i);
    const over = energy - nominal(g.toGo).e - brakeable(g.toGo);
    const fit =
      g.toGo > able
        ? 0.3 * (Math.min(g.toGo, most) - able) + 3 * Math.max(g.toGo - most, 0)
        : 0.3 * (able - g.toGo) + 5 * Math.max(over, 0);
    // (inside its circle, it is not to be reached)
    const inside = g.d < g.r * 0.9 ? 30e3 : 0;
    return fit + inside + w.turns * 5e3;
  };
  const best = WAYS.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  const was = R.way && { ...R.way, start: HAC.far };
  const way = was && cost(was) < cost(best) + 6e3 ? was : best;
  // (the nearer start for a craft short of energy alone)
  const short = wayFrom(way, i).toGo - able > (R.way?.start === HAC.near ? 0 : 1500);
  return short ? { ...way, start: HAC.near } : way;
}

/** No way round is within its energy any more, by far: a circle flown again would end short. */
const committed = (i: TaemIn, able: number) =>
  WAYS.every((w) => {
    const g = wayFrom(w, i);
    return g.psi < 1 || 0.5 * g.toGo > able;
  });

/** The step: from the runway's frame to the path angle, the bank and the speed brake asked. */
export function taemStep(R: TaemRun, i: TaemIn): TaemOut {
  const energy = i.h + (i.air * i.air) / (2 * G0);
  const dn = Math.cos(i.chi);
  // the final: on the axis, heading down it, past the circle — or low before the runway
  if (R.leg !== "final") {
    const out = i.along > -(R.way?.start ?? HAC.far) && committed(i, wayFor(energy));
    const lined = Math.abs(i.across) < (out ? 2500 : 1500) && dn > 0.9 && i.along > -(R.way?.start ?? HAC.far) - 6e3 && i.along < 0;
    const left = R.way && R.leg === "cone" ? wayFrom(R.way, i, true).psi : Number.POSITIVE_INFINITY;
    // (too high for it, too low for another turn: straight in all the same, the brake out)
    const low = i.h < nominal(-i.along).h + 1500 || out;
    if (lined && (R.leg === "acquire" || left < 0.12 || left > TAU - 0.5) && low) {
      R.leg = "final";
      R.trkInt = 0;
    }
  }
  if (R.leg === "final") return final(R, i, energy);
  if (R.leg === "acquire" || !R.way) R.way = choose(R, i, energy);
  let g = wayFrom(R.way, i);
  if (R.leg === "acquire" && g.d < g.r + 1500 && Math.abs(wrap(g.course - i.chi)) < 0.5) R.leg = "cone";
  let bank: number;
  if (R.leg === "cone") {
    const was = g;
    g = wayFrom(R.way, i, true);
    // (a whole turn more: flown once the turn left comes round to nothing)
    if (R.way.turns && g.psi - TAU < 0.1) R.way = { ...R.way, turns: 0 };
    // (thrown wide of it: the tangent sought again)
    if (g.d > g.r + 5e3) {
      R.leg = "acquire";
      g = was;
    }
    // round the circle: its tangent's course, turned in by the offset, the turn's own bank fed forward
    const off = g.d - g.r;
    const chi = g.course + R.way.side * Math.atan((1.6 * off) / g.r);
    const ff = R.way.side * Math.atan((i.speed * i.speed) / (G0 * g.r));
    bank = clamp(ff + 1.6 * wrap(chi - i.chi), -0.96, 0.96);
  } else {
    // (to the tangent point: 30° of bank supersonic, 50° under Mach 0.9)
    const max = lerp(0.87, 0.6, (i.mach - 0.9) / 0.6);
    // (turning back: the way the turn has begun, not swung between the two)
    // (more energy than the way and the brake will lose, a turn more too long: an S-turn, out on its circle's side — the way lengthens —,
    // until the rest is the brake's)
    const over = energy - nominal(g.toGo).e - brakeable(g.toGo);
    R.aside = !R.way.turns && g.toGo > 18e3 && over > (R.aside ? -1500 : 0);
    let e = wrap(g.course + (R.aside ? R.way.side : 0) - i.chi);
    if (Math.abs(e) > 2.6) e = Math.abs(e) * R.way.side;
    bank = clamp(1.6 * e, -max, max);
  }
  const N = nominal(g.toGo);
  const excess = energy - N.e;
  // the height: the way's own, closed over ~10 s; the speed's bounds before it — under 115 m/s equivalent the nose down, over 165 up
  let gRef = -Math.atan(N.slope) + clamp((N.h - i.h) / (Math.max(i.speed, 100) * 10), -0.14, 0.2);
  gRef -= clamp((118 - i.eas) * 0.012, 0, 0.25);
  gRef += clamp((i.eas - 162) * 0.012, 0, 0.3);
  gRef = clamp(gRef, -0.5, -0.02);
  // the speed brake: closed supersonic unless there is energy to lose; a third out on the way under it
  const brake = clamp(lerp(0.33, 0, (i.mach - 0.9) / 0.3) + excess / 3500, 0, 1);
  return { leg: R.leg, bank, gRef, gdotRef: 0, brake, toGo: g.toGo, energy, need: N.e, hRef: N.h };
}

/** The final: the axis joined and held, the profile's height and slope, the flare, the speed on the brake. */
function final(R: TaemRun, i: TaemIn, energy: number): TaemOut {
  const v = Math.max(i.speed, 50);
  const L = shuttleProfile(i.along, i.h);
  // (the lateral loops: the course to the axis atan(across / L), the course's error on the bank, its integral over the wind's shear)
  const kB = 2.5;
  const want = -clamp(Math.atan2(i.across, clamp((2.5 * v * v) / (G0 * kB), 800, 3500)), -0.7, 0.7);
  const bMax = i.agl < 15 ? 0.05 + (0.45 * i.agl) / 15 : 0.6;
  if (i.agl < 600) R.trkInt = clamp(R.trkInt + (i.chi - want) * i.dt, -0.1, 0.1);
  const bank = clamp(-kB * (i.chi - want + R.trkInt / 5), -bMax, bMax);
  // (well over it: down at 28°, which its brake holds)
  const high = i.h - L.h;
  let gRef = clamp(Math.atan(L.slope) + clamp((L.h - i.h) / (v * 4), high > 600 ? -0.2 : -0.1, 0.14), high > 600 ? -0.5 : -0.42, 0.05);
  // (the speed's floor on the steep slope: the nose down before the wing)
  if (i.h > 700) gRef -= clamp((125 - i.eas) * 0.01, 0, 0.12);
  if (i.dt > 0 && R.aglPrev !== undefined) {
    const rise = clamp(i.speed * Math.sin(i.gam) - (i.agl - R.aglPrev) / i.dt, -0.05 * v, 0.05 * v);
    R.gRise = (R.gRise ?? rise) + (rise - (R.gRise ?? rise)) * Math.min(i.dt, 1);
  }
  R.aglPrev = i.agl;
  // (come too high to the runway: on down past its place for it at ten degrees, its speed kept, and the flare from its own sink)
  const long = i.along > -1500 && high > 40;
  if (long) gRef = Math.min(gRef, -0.17 - clamp((120 - i.eas) * 0.01, 0, 0.12));
  // (the last metres: the sink eased from the ground's own slope — 0.6 m/s and the height over 4 s)
  const gS = Math.asin(clamp((R.gRise ?? 0) / v, -0.05, 0.05));
  const ease = gS - Math.asin(Math.min((0.6 + i.agl / 4) / v, 0.5));
  if (L.phase === "flare" || i.agl < 12 || long) gRef = Math.max(gRef, ease);
  if (L.phase === "rollout" && i.agl > 0.2) gRef = Math.min(gRef, gS - Math.asin(Math.min(0.8 / v, 0.5)));
  const ahead = shuttleProfile(i.along + i.speed * 0.5, i.h);
  const gdotRef = (Math.atan(ahead.slope) - Math.atan(L.slope)) / 0.5;
  // the brake: 152 m/s equivalent (295 kt) down the slope; from the pull-up on, the speed down to 102 (198 kt) at the touchdown's place
  const x2 = SHUTTLE_LANDING.td;
  // (a head wind takes the way the speed was kept for: half of it added)
  const head = clamp(0.5 * (i.air - i.speed), 0, 8);
  const vWant = head + (i.along < -4400 ? 155 : lerp(160, 110, ((i.along + 4400) / (x2 + 4400)) ** 1.7));
  const brake =
    i.along < -4400 ? clamp(0.4 + (i.eas - vWant) / 25 + clamp((high - 600) / 400, 0, 1), 0, 1) : clamp((i.eas - vWant) / 12, 0, 1);
  const toGo = Math.max(-i.along, 0);
  return { leg: "final", bank, gRef, gdotRef, brake, toGo, energy, need: nominal(toGo).e, hRef: L.h, phase: L.phase };
}
