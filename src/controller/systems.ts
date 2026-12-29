// The CameraController — a spacecraft's systems (docs/PLAN-VAISSEAUX-AAA.md, X3; game/systems.ts): each craft's
// consumables and failures stepped with the flight's time, their effects on it (the engine, the thrusters, a stuck
// thruster, an IMU drifting, the battery flat), the fixes the checklists end with, the HUD's figures.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { timeRate } from "../clock";
import { fleet } from "../fleet";
import {
  CHECKLISTS,
  effectsOf,
  type FailureKind,
  type FailureRate,
  failNow,
  freshSystems,
  type Lasting,
  lasting,
  O2_PER_DAY,
  SHUTTLE_FAILURES,
  SYSTEMS,
  type SystemsEffects,
  type SystemsState,
  startFix,
  stepSystems,
} from "../game/systems";
import { num, t, tf } from "../i18n";
import type { PilotInput } from "../pilot";
import { VESSELS, type VesselId } from "../vessels";
import type { CameraController } from "../controls";
import { orbiterSafe, REACTANT_KWH, reactantsOf } from "./orbiter";
import { starSteer } from "./startrack";

/** The systems' figures for the HUD and the tablet. */
export interface SystemsInfo {
  vessel: VesselId;
  battery: number;
  batteryKWh: number;
  /** the battery's balance [kW]: + charging */
  balanceKW: number;
  o2Kg: number;
  o2Hours: number;
  scrubDays: number;
  crew: number;
  failures: { kind: FailureKind; fixing: boolean; at: number }[];
  engine: number;
  rcs: number;
  /** a voyage planned or under way longer than one of its stocks lasts: which, for how long, the days to the arrival (null: none) */
  short: (Lasting & { trip: number }) | null;
  /** the Shuttle's (controller/orbiter.ts): `battery` its reactants; what its cells give [kW], the days left at that; its caution lights,
   *  whether their alarm sounds, no main bus alive, a computer that flies */
  shuttle?: { kW: number; days: number; lights: string[]; alarm: boolean; dark: boolean; fly: boolean };
}

declare module "../controls" {
  interface CameraController {
    systemsStep: typeof systemsStep;
    systemsEffects: typeof systemsEffects;
    systemsFix: typeof systemsFix;
    systemsFail: typeof systemsFail;
    systemsInfo: typeof systemsInfo;
    systemsTick: typeof systemsTick;
    systemsFixChecked: typeof systemsFixChecked;
    systemsOf: typeof systemsOf;
    tripShort: typeof tripShort;
    tripWarning: typeof tripWarning;
  }
}

const NONE: SystemsEffects = { engine: 1, rcs: 1, push: [0, 0, 0], drift: [0, 0, 0], powerOut: false };
type SpaceId = keyof typeof SYSTEMS;
const isSpace = (v: VesselId): v is SpaceId => v in SYSTEMS;

/** A craft's systems, made at its first use (its seed the scene's time: a flight replayed fails alike). */
function systemsOf(this: CameraController, v: VesselId): SystemsState | null {
  if (!isSpace(v)) return null;
  const S = (fleet.systems[v] ??= freshSystems(SYSTEMS[v], Math.floor(Math.abs(this.nowTime()) * 1e3) + v.length * 7919));
  // (the Shuttle's: what its tanks hold, from before its first step — the generic battery's 30 kWh read as « REACTANTS 1 % »)
  if (v === "shuttle" && S.t === 0) Object.assign(S, reactantsOf(this.orbiter.state));
  return S;
}

/** The effects now on the flown craft (none for an aircraft, or consumables and failures off). */
function systemsEffects(this: CameraController): SystemsEffects {
  const S = this.systemsOf(fleet.active);
  return S ? effectsOf(S) : NONE;
}

/** The level's failure rate: off for a beginner, as set otherwise. */
function rateNow(c: CameraController): FailureRate {
  const lv = c.assistLevel();
  return lv === "beginner" ? "off" : ((c.s.spaceFailures ?? "off") as FailureRate);
}

/**
 * A frame of the flown craft's systems (before the flight computer's step): stepped with the flight's seconds (the
 * warp's), a failure said as it comes; a stuck thruster's push added to the translation keys.
 */
function systemsStep(this: CameraController, inp: PilotInput, dt: number) {
  const v = fleet.active;
  const S = this.systemsOf(v);
  if (!S) return;
  const s = this.s;
  const sec = s.animate ? timeRate(s) * dt * 4.925490947e-6 * s.massSolar : 0;
  const effort = Math.max(this.pilot.fired.rcs, this.pilot.fired.turn);
  // (the Shuttle's consumables: its own systems' — controller/orbiter.ts —, its scrubbers' days alone counted here)
  const own = v === "shuttle";
  const consumables = s.spaceConsumables !== false;
  const f = stepSystems(
    SYSTEMS[v as SpaceId],
    S,
    sec,
    { effort },
    {
      consumables: consumables && !own,
      rate: rateNow(this),
      ...(own ? { kinds: SHUTTLE_FAILURES } : {}),
    },
  );
  if (own) {
    if (consumables && !S.failures.some((q) => q.kind === "scrubber" && !q.fixed)) S.scrub = Math.max(0, S.scrub - sec / 86400);
    this.orbiterStep(S, sec);
    this.armFly(inp, sec);
    if (sec > 0) starSteer(this, inp);
  }
  if (f) this.onPilotMessage?.(tf("Master caution: {0} — its checklist on the HUD and the tablet (Systems)", t(CHECKLISTS[f.kind].title)));
  const e = effectsOf(S);
  if (e.push.some((x) => x !== 0) && !e.powerOut) {
    inp.tx = Math.max(-1, Math.min(1, inp.tx + e.push[0]));
    inp.ty = Math.max(-1, Math.min(1, inp.ty + e.push[1]));
    inp.tz = Math.max(-1, Math.min(1, inp.tz + e.push[2]));
  }
}

/** A failure's checklist's last step taken: its fix under way. What to say. */
function systemsFix(this: CameraController, kind: FailureKind): string {
  const S = this.systemsOf(fleet.active);
  if (!S || !startFix(S, kind)) return t("Nothing to fix");
  if (fleet.active === "shuttle") orbiterSafe(this, S.failures.find((f) => f.kind === kind && !f.fixed)!);
  return tf("{0}: under way", t(CHECKLISTS[kind].action));
}

/** A failure's checklist step ticked or not (the crew's console, the tablet — one list for both). What to say. */
function systemsTick(this: CameraController, kind: FailureKind, step: number, on: boolean): string {
  const L = CHECKLISTS[kind];
  if (!L || !Number.isInteger(step) || step < 0 || step >= L.steps.length) return t("No such step");
  const S = this.systemsOf(fleet.active);
  if (!S?.failures.some((f) => f.kind === kind && !f.fixed)) return t("Nothing to fix");
  const key = `f:${kind}`;
  const done = this.sysTicks.get(key) ?? new Set<number>();
  this.sysTicks.set(key, done);
  if (on) done.add(step);
  else done.delete(step);
  return tf("{0}: {1}/{2}", t(L.title), done.size, L.steps.length);
}

/** A failure's action given, once its checklist is all ticked (the crew's discipline — its order refused before). */
function systemsFixChecked(this: CameraController, kind: FailureKind): string {
  const L = CHECKLISTS[kind];
  const done = this.sysTicks.get(`f:${kind}`);
  if (!L || !done || done.size < L.steps.length) return t("The checklist first: every step ticked");
  this.sysTicks.delete(`f:${kind}`);
  return this.systemsFix(kind);
}

/** A failure now (a scenario's, a test's, the crew's drill). */
function systemsFail(this: CameraController, kind: FailureKind): string {
  const S = this.systemsOf(fleet.active);
  if (!S) return t("Systems: a spacecraft's");
  failNow(S, kind);
  return tf("Master caution: {0} — its checklist on the HUD and the tablet (Systems)", t(CHECKLISTS[kind].title));
}

/** Its stocks a voyage of so many days outlasts, the electricity then the first to go (none: consumables off, no spacecraft's systems). */
function tripShort(this: CameraController, days: number): Lasting[] {
  const v = fleet.active;
  const S = this.s.spaceConsumables === false ? null : this.systemsOf(v);
  if (!S || !Number.isFinite(days)) return [];
  // (the Shuttle's cells drink its oxygen: its reactants' days for both)
  const all: Lasting[] =
    v === "shuttle"
      ? [
          { what: "battery" as const, days: this.orbiterInfo()?.daysLeft ?? Number.POSITIVE_INFINITY },
          { what: "scrubbers" as const, days: S.scrub },
        ].sort((a, b) => a.days - b.days)
      : lasting(SYSTEMS[v as SpaceId], S);
  // (the electricity first: without it the craft no longer turns its nose — the rest is its crew's)
  const short = all.filter((l) => l.days < days);
  return [...short.filter((l) => l.what === "battery"), ...short.filter((l) => l.what !== "battery")];
}

/** What to say of a voyage of so many days before it is flown: what runs out on the way, and when. Null: it lasts. */
function tripWarning(this: CameraController, days: number): string | null {
  const short = this.tripShort(days);
  if (!short.length) return null;
  const d = (x: number) => num(x, x < 10 ? 1 : 0);
  const v = VESSELS[fleet.active].name;
  const each = short.map((l) => {
    const has = d(l.days);
    if (l.what === "oxygen") return tf("its oxygen lasts {0} days", has);
    if (l.what === "scrubbers") return tf("its CO₂ scrubbers last {0} days", has);
    return fleet.active === "shuttle"
      ? tf("its fuel cells last {0} days, then no electricity, no thruster", has)
      : tf("its battery lasts {0} days, then it no longer turns its nose (no thruster, no wheel)", has);
  });
  return tf("{0}: a voyage of {1} days, too long for it — {2}", v, d(days), each.join(" · "));
}

/** The days left to the arrival of the voyage planned (its last burn, its meeting); null: none. */
function tripDays(c: CameraController): number | null {
  const N = c.plan.nodes;
  if (!N.length) return null;
  const end = Math.max(N[N.length - 1]!.t, c.ourMission?.tArrive ?? -Infinity, c.issGoal?.tArrive ?? -Infinity);
  const days = ((end - c.nowTime()) * 4.925490947e-6 * c.s.massSolar) / 86400;
  return days > 0 ? days : null;
}

/** The flown craft's systems' figures (null: an aircraft, or another player's craft followed: his are not told). */
function systemsInfo(this: CameraController): SystemsInfo | null {
  if (this.followsOther) return null;
  const v = fleet.active;
  const S = this.systemsOf(v);
  if (!S) return null;
  const spec = SYSTEMS[v as SpaceId];
  const e = effectsOf(S);
  const bus = S.failures.some((f) => f.kind === "bus" && !f.fixed);
  const draw = spec.baseKW * (bus ? 3 : 1) + spec.effortKW * Math.max(this.pilot.fired.rcs, this.pilot.fired.turn);
  const leak = S.failures.some((f) => f.kind === "o2Leak" && !f.fixed);
  const trip = tripDays(this);
  const first = trip === null ? undefined : this.tripShort(trip)[0];
  const short = first ? { ...first, trip: trip! } : null;
  const perH = (spec.crew * O2_PER_DAY) / 24 + (leak ? spec.o2Kg / 6 : 0);
  if (v === "shuttle") {
    // (its reactants for a battery, their days for the oxygen's: the cells drink most of it)
    const I = this.orbiterInfo()!;
    return {
      vessel: v,
      battery: S.battery,
      batteryKWh: REACTANT_KWH,
      balanceKW: -I.kW,
      o2Kg: S.o2,
      o2Hours: I.daysLeft * 24,
      scrubDays: S.scrub,
      crew: spec.crew,
      failures: S.failures.filter((f) => !f.fixed).map((f) => ({ kind: f.kind, fixing: f.fixAt !== undefined, at: f.at })),
      engine: e.engine,
      rcs: e.rcs,
      short,
      shuttle: { kW: I.kW, days: I.daysLeft, lights: I.lights, alarm: I.alarm, dark: this.orbiter.effects.dark, fly: I.computers.fly },
    };
  }
  return {
    vessel: v,
    battery: S.battery,
    batteryKWh: spec.batteryKWh,
    balanceKW: spec.genKW - draw,
    o2Kg: S.o2,
    o2Hours: perH > 0 ? S.o2 / perH : Number.POSITIVE_INFINITY,
    scrubDays: S.scrub,
    crew: spec.crew,
    failures: S.failures.filter((f) => !f.fixed).map((f) => ({ kind: f.kind, fixing: f.fixAt !== undefined, at: f.at })),
    engine: e.engine,
    rcs: e.rcs,
    short,
  };
}

export function installSystems(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    systemsStep,
    systemsEffects,
    systemsFix,
    systemsFail,
    systemsInfo,
    systemsOf,
    tripShort,
    tripWarning,
    systemsTick,
    systemsFixChecked,
  });
}
