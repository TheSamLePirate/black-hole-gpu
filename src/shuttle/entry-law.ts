// The Space Shuttle's entry flown from a state (docs/PLAN-NAVETTE-HELICOPTERES.md, N3): what its guidance reads (entry-guidance.ts) taken from
// where the craft is and where its runway is — the way left round the alignment cone, the course's error —, the angle of attack and the bank
// slewed as the orbiter's autopilot turns. The same for the flight (controller/piloting.ts) and for the falls predicted by the deorbit's
// planner (entry.ts). Pure.

import "./aero";
import type { AeroOut, V3 } from "../aero";
import { type EntryCraft, type EntryEnv, type EntryResult, type EntryState, miss, PLANE_REACH, planDeorbit, predictEntry } from "../entry";
import { add, cross, dot, len, scale } from "../math/vec3";
import { ENTRY_CYCLE, type EntryOut, entryAlpha, entryDeadband, ShuttleEntry, V_TAEM } from "./entry-guidance";
import { HAC, type Way, wayFrom } from "./taem";

const D = Math.PI / 180;
const unit = (a: V3): V3 => scale(a, 1 / (len(a) || 1)) as V3;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
/** how fast the entry's bank and angle of attack turn [rad/s] (the autopilot's: 5 °/s, 2 °/s) */
const BANK_RATE = 5 * D;
/** how fast that turn is begun and ended [rad/s²] */
const BANK_ACC = 0.8 * D;
/** a small change of bank taken over [s] */
const BANK_LAG = 2.5;
const ALPHA_RATE = 2 * D;
/** the terminal area begins this far of the threshold, straight [m]: where the deorbit's planner puts a nominal entry's end */
export const TAEM_SHORT = 88e3;
/** … and by the way round its alignment cone [m]: where the guidance hands over */
const TAEM_WAY = 93e3;
/** the way across the orbit's plane its entry flies to [m] (the orbiter's: 2 000 km; less a margin) */
export const SHUTTLE_REACH = PLANE_REACH.shuttle;

/** the entry interface [m]: 400 000 ft; how steeply its deorbit meets it [rad] (flown: 1.2° to 1.5° down), steeper from a high orbit: its
 *  periapsis no higher than this over the ground [m] — at 1.4° from 400 or 560 km, the air now and then let it out again */
const INTERFACE = { h: 121.9e3, angle: 1.5 * D };
const PERIAPSIS = 20e3;

/** The speed brake's schedule in the entry [0…1 of its travel], by the speed over the ground: shut to Mach 10, then open — it noses the craft
 *  up, the elevons trimmed down where they turn it the best —, 65 % from Mach 3.2 (Shuttle Crew Operations Manual, 7.3). */
export function entryBrake(speed: number): number {
  const v = speed / 0.3048;
  return clamp((10000 - v) / 800, 0, 1) * (0.65 + 0.16 * clamp((v - 3200) / 800, 0, 1));
}

/** The pull-up out of a fall begun over the air and far under an orbit's speed — a return to the launch site, its tank gone 70 km up at Mach 6,
 *  or a contingency's (the crew's « alpha recovery », « Nz hold », « alpha transition »): the nose at 50° until the load comes, the load held
 *  as the air thickens, then the entry's own programme once the fall is broken. Its speed over the ground, its height at least [m/s, m]; the
 *  load [g], as much more as the fall is steep: `more` from `steep` down over the next `over` [m/s] — held at 2 g, a steep one went on down
 *  into 3.8. */
const PULL = {
  v: 6600,
  h: 48e3,
  alpha: 50 * D,
  load: 2,
  more: 1.2,
  steep: -520,
  over: 200,
  rate: 4 * D,
  broken: -40,
  bank: 75 * D,
} as const;

/** The runway in the body's frame, now: its threshold, and a point some km down it. */
export interface RunwayAim {
  p: V3;
  ahead: V3;
}

/** the signed angle [rad, > 0 to the right] at x from the horizontal course v to the great circle towards q */
function bearing(x: V3, v: V3, q: V3): number {
  const up = unit(x);
  const t = add(q, up, -dot(q, up)) as V3;
  return Math.atan2(-dot(cross(v, t), up), dot(v, t));
}

/** The way left to the threshold round the alignment cone [m], and the course's error to its tangent [rad, > 0: the cone to the left]. */
export function entryWay(x: V3, va: V3, aim: RunwayAim, way: Way): { range: number; delaz: number } {
  const up = unit(aim.p);
  const along = unit(add(add(aim.ahead, aim.p, -1), up, -dot(add(aim.ahead, aim.p, -1), up)) as V3);
  const right = cross(along, up);
  const u = unit(x);
  const d = len(aim.p) * Math.acos(clamp(dot(u, up), -1, 1));
  const dir = unit(add(u, up, -dot(u, up)) as V3);
  const a = d * dot(dir, along),
    c = d * dot(dir, right);
  // (the course in the runway's plane: towards the threshold, less its error where the craft is — the great circle unrolled)
  const chi = Math.atan2(-c, -a) - bearing(x, va, aim.p);
  const g = wayFrom(way, { along: a, across: c, chi, speed: 0 });
  return { range: g.toGo, delaz: wrap(chi - g.course) };
}

const SIDES: Way[] = [
  { side: 1, start: HAC.far, turns: 0 },
  { side: -1, start: HAC.far, turns: 0 },
];

/** The shorter of the two ways round, for a craft heading `va`. */
export function wayTo(x: V3, va: V3, aim: RunwayAim): { range: number; delaz: number } {
  const [a, b] = SIDES.map((w) => entryWay(x, va, aim, w)) as [ReturnType<typeof entryWay>, ReturnType<typeof entryWay>];
  return a.range <= b.range ? a : b;
}

/** What a step of the entry gives the guidance: the air's forces, the mass [kg], the height over the runway and the time [s]. */
export interface LawState {
  t: number;
  x: V3;
  /** over the ground, in space [m/s] */
  va: V3;
  v: V3;
  h: number;
  out: Pick<AeroOut, "L" | "D"> | null;
  mass: number;
  /** the bank flown [rad], when it is not the law's own */
  roll?: number;
}

/** a law's fields, its guidance's with them */
export type LawFields = Pick<
  ShuttleEntryLaw,
  "way" | "bank" | "bankRate" | "alpha" | "cmd" | "range" | "delaz" | "pull" | "hold" | "pulled"
> & {
  guid: Partial<ShuttleEntry>;
};

export class ShuttleEntryLaw {
  readonly guid: ShuttleEntry;
  way: Way | null = null;
  bank = 0;
  /** how fast that bank turns now [rad/s] */
  bankRate = 0;
  alpha: number;
  cmd: EntryOut | null = null;
  /** the pull-up under way, null: none, or over */
  pull: "recovery" | "load" | null = null;
  /** the load it holds [g] */
  hold: number = PULL.load;
  /** one was flown */
  pulled = false;
  /** the way left and the course's error as last read (the hub's) */
  range = 0;
  delaz = 0;
  private next = Number.NEGATIVE_INFINITY;
  private last: number | null = null;
  private plane: V3 | null = null;
  /** `canned`: the nominal profile, no range asked — `aim` null: straight along the orbit's plane */
  constructor(canned = false) {
    this.guid = new ShuttleEntry(canned);
    this.alpha = 40 * D;
  }

  step(s: LawState, aim: RunwayAim | null): { alpha: number; bank: number } {
    if (this.last === null && len(s.va) < PULL.v && s.h > PULL.h) this.pull = "recovery";
    if (this.pull) {
      this.pulled = true;
      return this.pullUp(s, aim);
    }
    if (s.t >= this.next) {
      const dt = this.last !== null && Number.isFinite(this.next) ? Math.max(s.t - this.next + ENTRY_CYCLE, 0.5) : ENTRY_CYCLE;
      this.next = s.t + ENTRY_CYCLE;
      this.read(s, aim);
      const up = unit(s.x);
      const L = s.out?.L ?? 0,
        Dr = s.out?.D ?? 0;
      this.cmd = this.guid.step(
        {
          ve: len(s.va),
          vi: len(s.v),
          h: s.h,
          hdot: dot(s.va, up),
          drag: Dr / s.mass,
          load: Math.hypot(L, Dr) / s.mass,
          lod: Dr > 0 ? L / Dr : 1,
          range: this.range,
          delaz: this.delaz,
          roll: s.roll ?? this.bank,
        },
        dt,
      );
    }
    // (taken up in mid-entry — a game loaded, the pilot's own fall —: on its programme at once)
    if (this.last === null) this.alpha = entryAlpha(len(s.va));
    const dt = this.last === null ? 0 : Math.max(s.t - this.last, 0);
    this.last = s.t;
    const c = this.cmd!;
    // (the bank's turn begun and ended no quicker than its four yaw jets bring the nose round with it; a small change taken slowly,
    // over a cycle and more: chased at once, the 0.1° of each cycle fired the yaw jets twice and emptied the aft tanks by Mach 11)
    // (after a pull-up: never turned over to dive — the air thickens at once under a fall so slow, 3.8 g in it)
    const most = this.pulled ? PULL.bank : Math.PI;
    const err = clamp(c.bank, -most, most) - this.bank;
    const want = Math.sign(err) * Math.min(BANK_RATE, Math.sqrt(2 * 0.8 * BANK_ACC * Math.abs(err)), Math.abs(err) / BANK_LAG);
    this.bankRate += clamp(want - this.bankRate, -BANK_ACC * dt, BANK_ACC * dt);
    this.bank += this.bankRate * dt;
    this.alpha += clamp((c.phase === "preentry" ? 40 * D : entryAlpha(len(s.va))) - this.alpha, -ALPHA_RATE * dt, ALPHA_RATE * dt);
    return { alpha: this.alpha, bank: this.bank };
  }

  /** The pull-up: wings level, the angle of attack on the load. Broken, the fall is the guidance's, from this angle. */
  private pullUp(s: LawState, aim: RunwayAim | null): { alpha: number; bank: number } {
    const dt = this.last === null ? 0 : Math.max(s.t - this.last, 0);
    if (this.last === null) this.alpha = PULL.alpha;
    this.last = s.t;
    this.read(s, aim);
    this.cmd ??= { phase: "preentry", alpha: PULL.alpha, bank: 0, dref: 0, hdotRef: 0 };
    const load = s.out ? Math.hypot(s.out.L, s.out.D) / s.mass / 9.80665 : 0;
    const down = dot(s.va, unit(s.x));
    if (this.pull === "recovery") {
      this.hold = PULL.load + PULL.more * clamp((PULL.steep - down) / PULL.over, 0, 1);
      if (load > 0.7 * this.hold) this.pull = "load";
    }
    if (this.pull === "load") {
      const want = clamp(this.alpha * (this.hold / Math.max(load, 0.2)), entryAlpha(len(s.va)), PULL.alpha);
      this.alpha += clamp(want - this.alpha, -PULL.rate * dt, 0.5 * PULL.rate * dt);
      if (down > PULL.broken || (load < 0.5 * PULL.load && s.h < 40e3)) this.pull = null;
    }
    return { alpha: this.alpha, bank: 0 };
  }

  /** the course's error left before the bank changes side [rad], ≤ 0: at its next cycle */
  margin(speed: number): number {
    return entryDeadband(speed) - this.delaz * (Math.sign(this.cmd?.bank ?? 0) || 1);
  }

  /** The law taken up where another was: `o` its fields, as they cross to the planner's worker (structured clone: no methods). */
  static from(o: LawFields): ShuttleEntryLaw {
    const { guid, ...rest } = o;
    const l = Object.assign(new ShuttleEntryLaw(guid.canned), rest);
    Object.assign(l.guid, guid);
    return l;
  }
  fields(): LawFields {
    return structuredClone({ ...this, guid: { ...this.guid } });
  }

  private read(s: LawState, aim: RunwayAim | null) {
    if (!aim) {
      // (no runway: the plane it came in on, a point 60° ahead of it)
      this.plane ??= unit(cross(s.x, s.va));
      const n = this.plane;
      const foot = unit(add(s.x, n, -dot(s.x, n)) as V3);
      const q = add(scale(foot, 0.5) as V3, cross(n, foot), Math.sqrt(3) / 2) as V3;
      this.delaz = -bearing(s.x, s.va, q);
      this.range = 1e6;
      return;
    }
    const both = SIDES.map((w) => ({ w, g: entryWay(s.x, s.va, aim, w) }));
    // (the nearer circle, kept while it is not 20 km the longer)
    const best = both[0]!.g.range <= both[1]!.g.range ? both[0]! : both[1]!;
    const mine = both.find((b) => b.w === this.way);
    const now = mine && mine.g.range < best.g.range + 20e3 ? mine : best;
    this.way = now.w;
    this.range = now.g.range;
    this.delaz = now.g.delaz;
  }
}

/** An entry flown by a law from a state, `t0` s after the aim's own time, to the terminal area. */
export function flyEntry(
  env: EntryEnv,
  c: EntryCraft,
  s: EntryState,
  aim: RunwayAim | null,
  law: ShuttleEntryLaw,
  o: { t0?: number; clock?: number; sample?: number } = {},
): EntryResult {
  const t0 = o.t0 ?? 0,
    clock = o.clock ?? 0;
  return predictEntry(env, c, s, () => 0, {
    handoverV: V_TAEM,
    tMax: 8000,
    sample: o.sample ?? 60,
    fly: (t, x, v, out, h) =>
      law.step(
        { t: clock + t, x, va: add(v, env.ground(x), -1) as V3, v, h, out, mass: c.mass },
        aim && { p: env.carry(aim.p, t0 + t), ahead: env.carry(aim.ahead, t0 + t) },
      ),
  });
}

/**
 * The Shuttle's deorbit (planDeorbit's scan, its own entries): the burn from which the guidance's nominal profile — no range asked of it — ends
 * a terminal area's way short of the runway, turned to it across the track: the flight then has as much to give either way.
 */
export function planShuttleDeorbit(env: EntryEnv, c: EntryCraft, s0: EntryState, aim: RunwayAim, o: { orbits?: number } = {}) {
  return planDeorbit(env, c, s0, aim.p, {
    peH: PERIAPSIS,
    meet: INTERFACE,
    handoverMach: 0,
    short: TAEM_SHORT,
    orbits: o.orbits,
    reach: SHUTTLE_REACH,
    own: (b, tb, nominal) => {
      const res = flyEntry(env, c, b, nominal ? null : aim, new ShuttleEntryLaw(true), { t0: tb });
      // (how far past its mark it ends: the way left, or — the runway passed: along the orbit, or behind its last course; past it by far,
      // the craft has turned back to it — the way past it)
      const p = env.carry(aim.p, tb + res.t);
      const m = miss(b, res.end.x, p);
      const ahead = dot(add(res.end.v, env.ground(res.end.x), -1), add(p, res.end.x, -1));
      return { res, e: TAEM_SHORT + (m.along > TAEM_SHORT || (m.along > 0 && ahead < 0) ? m.dist : -m.dist) };
    },
  });
}

/** The rest of an entry under way, as its law will fly it: where it hands over against where the terminal area begins (the hub, the map). */
export function forecast(env: EntryEnv, c: EntryCraft, s: EntryState, aim: RunwayAim, law: LawFields, clock: number) {
  const l = ShuttleEntryLaw.from(law);
  const r = flyEntry(env, c, s, aim, l, { clock, sample: 30 });
  // (> 0: past it, less way left than its circle's)
  const along = TAEM_WAY - l.range;
  return { path: r.path, track: r.track, miss: { along, across: 0, dist: Math.abs(along) }, t: r.t };
}
