// The CameraController — the damage by zones (docs/PLAN-GUERRE-AAA.md, W4; game/damage.ts its model): the flown craft's own
// (`craftDamage`) and each fleet member's (`Wingman.dmg`), passed on at a take-over. A hit lands in a zone (a gun's round where it
// struck, a missile's blast on its side — game/combat.ts gives the point); each frame its effects go where they act: the flown
// craft's air forces (flightair.ts AirFlight.damage: the lift each half wing lost — the roll —, the drag, the fin), its surfaces'
// authority and its load limit (controller/piloting.ts), its engine's thrust (controller/plan.ts thrustMax), its fuel leaking; an
// A320's systems failed as the hit's zone says (its engine's fire and failure, a tank's leak, a hydraulic system, the stabiliser,
// the yaw dampers, the gear — src/a320/failures.ts: its ECAM, its laws, its FADEC read them); a member's AI flight model
// (game/aijet.ts AiJet.damage). The alerts (ui/hud/alerts.ts), the smoke and the fire (controller/computer.ts, controller/combat.ts)
// read `damageInfo`. (Methods installed on the controller's prototype — `this` the controller.)

import {
  blastHit,
  type DamageEffects,
  type DamageState,
  type DamageType,
  type DamageZone,
  damaged,
  effectsOf,
  extinguish as putOut,
  freshDamage,
  hitZone,
  NO_EFFECTS,
  smokePoints,
  stepDamage,
  ZONES,
} from "../game/damage";
import type { Vec3 } from "../math/vec3";
import { earthView } from "./netcraft";
import { poseOf } from "./wingmen";
import { fleet } from "../fleet";
import { t, tr } from "../i18n";
import type { CameraController } from "../controls";
import { memberName, typeOf } from "./wingmen";

declare module "../controls" {
  interface CameraController {
    /** the flown craft's damage (game/damage.ts); null: untouched */
    craftDamage?: DamageState | null;
    damageHit: typeof damageHit;
    damageBlast: typeof damageBlast;
    damageMember: typeof damageMember;
    damageFrame: typeof damageFrame;
    damageFx: typeof damageFx;
    damageInfo: typeof damageInfo;
    extinguish: typeof extinguish;
    damageRepair: typeof damageRepair;
    damageGlares: typeof damageGlares;
  }
}

/** Which A320's systems a damage's failures were set on (the craft's systems object): another, its list afresh. */
const damageSysOf = new WeakMap<DamageState, unknown>();

/** The flown craft's type for the zones (an A320 or an F-35; null: another — no zones). */
function ownType(): DamageType | null {
  return fleet.active === "f35" ? "f35" : fleet.active === "a320" ? "a320" : null;
}

/** The flown craft's state (made at its first hit; a craft of another type: afresh). */
function own(c: CameraController): DamageState | null {
  const T = ownType();
  if (!T) return null;
  if (!c.craftDamage || c.craftDamage.type !== T) c.craftDamage = freshDamage(T);
  return c.craftDamage;
}

/** A hit on the flown craft: `zone`, its share of the craft (0…1: a gun's round 0.09), by what; `opts.fire` an engine hit set on fire
 *  for certain. What happened, said (and on the pilot's line). */
function damageHit(this: CameraController, zone: DamageZone, amount: number, by = "gun", opts: { fire?: boolean } = {}): string[] {
  if (!this.damageOn) return [];
  const D = own(this);
  if (!D) return [];
  // (`fire`: an engine hit set on fire whatever the dice — a test's, a mission's scripted hit)
  const said = hitZone(D, zone, amount, opts.fire ? () => 0 : Math.random, by);
  this.damageA320();
  for (const s of said) this.onPilotMessage?.(t(s));
  return said;
}

/** A missile's burst beside the flown craft (`from`: its direction in the craft's frame), its share spread over that side. */
function damageBlast(this: CameraController, from: readonly number[], amount: number, by = "missile"): string[] {
  if (!this.damageOn) return [];
  const D = own(this);
  if (!D) return [];
  const said = blastHit(D, from, amount, Math.random, by);
  this.damageA320();
  for (const s of said) this.onPilotMessage?.(t(s));
  return said;
}

/** A fleet member hit (`zone`, or "blast" from its side): its own state, its AI flown with it; said on the radio. */
function damageMember(this: CameraController, k: number, zone: DamageZone | "blast", amount: number, by = "gun"): string[] {
  const w = this.wing?.list.find((x) => x.k === k && x.alive);
  if (!w) return [];
  const T: DamageType = typeOf(w) === "a320" ? "a320" : "f35";
  if (!w.dmg || w.dmg.type !== T) w.dmg = freshDamage(T);
  const said =
    zone === "blast"
      ? blastHit(w.dmg, [Math.random() - 0.5, 0.2, Math.random() - 0.5], amount, Math.random, by)
      : hitZone(w.dmg, zone, amount, Math.random, by);
  w.jet.damage = effectsOf(w.dmg);
  if (said.length)
    this.onRadio?.(
      tr({ fr: `${memberName(w)} : ${said.map((s) => t(s)).join(", ")}`, en: `${memberName(w)}: ${said.join(", ")}` }),
      "wingman",
    );
  return said;
}

declare module "../controls" {
  interface CameraController {
    damageA320: typeof damageA320;
  }
}

/** The A320 flown: its damage as its systems' failures (its ECAM, its FADEC, its laws read them) — each engine's fire and its failure, a
 *  tank leaking, a hydraulic system lost through the fuselage, the stabiliser jammed, the yaw dampers, the gear; from the state (a hit
 *  just taken, or a damaged A320 taken over). */
function damageA320(this: CameraController) {
  const D = this.craftDamage;
  if (fleet.active !== "a320" || !D || D.type !== "a320" || !this.a320Fail) return;
  const F = this.a320Fail,
    P = this.a320Props;
  D.sys ??= [];
  const fail = (id: string, on: boolean) => {
    // (once only: a fire its crew's agents put out — its failure dropped by its systems — not lit again)
    if (!on || D.sys!.includes(id)) return;
    D.sys!.push(id);
    if (!F.active.has(id)) F.fail(P, id);
  };
  const H = D.hp;
  D.eng.forEach((e, i) => {
    fail(i === 0 ? "eng1-fire" : "eng2-fire", e.fire !== null);
    fail(i === 0 ? "eng1-fail" : "eng2-fail", e.out);
  });
  fail("gear-ext", H.gear >= 0.5);
  fail("fctl-ths", H.tail >= 0.4);
  fail("fctl-yd", H.fin >= 0.4);
  fail("fuel-leak-l", H.wingL >= 0.3);
  fail("fuel-leak-r", H.wingR >= 0.3);
  fail("hyd-g-leak", H.body >= 0.4);
  fail("hyd-b-leak", H.body >= 0.8);
}

/** The flown craft's effects now (none: untouched, or the damage off). */
function damageFx(this: CameraController): DamageEffects {
  return this.damageOn && this.craftDamage && this.craftDamage.type === ownType() ? effectsOf(this.craftDamage) : NO_EFFECTS;
}

/**
 * A frame [s]: the fires burning on (the flown craft's, each member's), the fuel leaking, the effects set where they act — the air's
 * forces (flightair.ts), a member's AI. An A320's fire put out by its crew's agents (its failure cleared by fire.nas): put out here too.
 */
function damageFrame(this: CameraController, dt: number) {
  const D = this.craftDamage;
  if (D && D.type === ownType() && damaged(D) && this.damageOn) {
    const said = stepDamage(D, dt);
    if (fleet.active === "a320" && this.a320Fail) {
      // (its systems made anew — an A320 taken over, controller/a320.ts —: none of the damage's failures on them yet)
      if (damageSysOf.get(D) !== this.a320) {
        damageSysOf.set(D, this.a320);
        D.sys = [];
      }
      // (its fire's agents discharged by the crew — the ECAM's procedure —: its failure dropped by its systems, the fire out here too,
      // the engine with it)
      D.eng.forEach((e, i) => {
        const id = i === 0 ? "eng1-fire" : "eng2-fire";
        if (e.fire !== null && D.sys?.includes(id) && !this.a320Fail!.active.has(id)) {
          e.fire = null;
          e.out = true;
        }
      });
      // (its systems told what is new)
      this.damageA320();
    }
    for (const s of said) this.onPilotMessage?.(t(s));
    const fx = effectsOf(D);
    this.airFlight.damage = fx;
    // (the tanks holed: the F-35's fuel running out — an A320's leak its fuel system's own, its failure's)
    if (fx.leak > 0 && fleet.active === "f35") {
      const left = fleet.fuel.f35 ?? 0;
      if (left > 0 && !this.s.f35InfiniteFuel) fleet.fuel.f35 = Math.max(0, left - fx.leak * dt);
    }
  } else this.airFlight.damage = NO_EFFECTS;
  for (const w of this.wing?.list ?? []) {
    if (!w.dmg || !damaged(w.dmg)) continue;
    const said = w.alive ? stepDamage(w.dmg, dt) : [];
    w.jet.damage = effectsOf(w.dmg);
    if (w.jet.damage.leak > 0) w.jet.fuel = Math.max(0, w.jet.fuel - w.jet.damage.leak * dt);
    if (said.length)
      this.onRadio?.(
        tr({ fr: `${memberName(w)} : ${said.map((s) => t(s)).join(", ")}`, en: `${memberName(w)}: ${said.join(", ")}` }),
        "wingman",
      );
  }
}

/** The flown craft's damage as read by the alerts, the cockpit, the API: each zone's share, the engines, the effects; null: none. */
function damageInfo(this: CameraController) {
  const D = this.craftDamage;
  if (!D || D.type !== ownType() || !damaged(D)) return null;
  const fx = effectsOf(D);
  return {
    type: D.type,
    zones: Object.fromEntries(ZONES.map((z) => [z, Math.round(D.hp[z] * 100) / 100])) as Record<DamageZone, number>,
    engines: D.eng.slice(0, D.type === "f35" ? 1 : 2).map((e) => ({ fire: e.fire !== null, out: e.out })),
    bottles: D.bottles,
    thrust: fx.thrust,
    auth: fx.auth,
    liftLoss: [fx.liftLossL, fx.liftLossR] as [number, number],
    gScale: fx.gScale,
    leak: fx.leak,
    gearJammed: fx.gearJammed,
    smoke: fx.smoke,
    hits: D.log.length,
  };
}

/** The extinguisher on the flown craft's burning engine. The F-35's one bottle: the fire out nine times in ten, the engine shut down. An
 *  A320's: as its crew does it — the engine's FIRE pushbutton pushed, its agent 1 discharged (agent 2 at a second call): its fire system
 *  (src/a320/systems/nasal/fire.ts) puts the fire out within 3 s nine times in ten, its failure dropped — the fire out here then
 *  (damageFrame). Whether an agent was discharged. */
function extinguish(this: CameraController): boolean {
  const D = this.craftDamage;
  if (!D) return false;
  if (fleet.active === "a320" && this.a320Fail) {
    const P = this.a320Props;
    let used = false;
    D.eng.forEach((e, i) => {
      if (e.fire === null || D.bottles <= 0) return;
      const eng = i === 0 ? "controls/engines/engine" : "controls/engines/engine[1]";
      const agent = `${eng}/${D.bottles >= 2 ? "agent1" : "agent2"}-btn`;
      P[`${eng}/fire-btn`] = 1;
      P[agent] = 1;
      // (the button let go once the systems have seen it — controller/a320.ts: its next push another edge; a timer lost it in a pause)
      (this.a320Pulses ??= []).push(agent);
      D.bottles--;
      used = true;
    });
    this.onPilotMessage?.(used ? t("Agent discharged") : D.bottles <= 0 ? t("No extinguisher left") : t("No fire to put out"));
    return used;
  }
  const used = putOut(D);
  this.onPilotMessage?.(
    used
      ? D.eng.some((e) => e.fire !== null)
        ? t("Extinguisher fired — the fire still burns")
        : t("Extinguisher fired — fire out, the engine shut down")
      : D.bottles <= 0
        ? t("No extinguisher left")
        : t("No fire to put out"),
  );
  return used;
}

/** The damage repaired: the flown craft's (k 1, or no k), or member k's — a new flight, the ground crew. */
function damageRepair(this: CameraController, k?: number) {
  if (k === undefined || k === 1) {
    this.craftDamage = null;
    this.airFlight.damage = NO_EFFECTS;
    return;
  }
  const w = this.wing?.list.find((x) => x.k === k);
  if (w) {
    w.dmg = undefined;
    w.jet.damage = NO_EFFECTS;
  }
}

/** The flames of the engines burning (the flown craft's, each member's): a flickering orange glare at each nozzle, placed from the view's
 *  eye (the flown craft's, or a spectator's — the renderer told so: othersFromView). */
function damageGlares(this: CameraController, view: CameraController = this): { rel: Vec3; r: number; rgb: Vec3 }[] {
  const own = this.damageOn ? smokePoints(this.craftDamage).filter((m) => m.fire) : [];
  const members = (this.wing?.list ?? []).filter((w) => w.alive && w.dmg?.eng.some((e) => e.fire !== null));
  if (!own.length && !members.length) return [];
  // (from the view's eye — the flown craft's, or a spectator's: every view shows the flames)
  const E = earthView(view);
  const O = E ? this.netOwn() : null;
  if (!E || !O) return [];
  const now = performance.now() / 1000;
  const out: { rel: Vec3; r: number; rgb: Vec3 }[] = [];
  const glare = (
    p: { p: readonly number[]; fwd: readonly number[]; up: readonly number[] },
    q: readonly number[],
    seed: number,
    big: number,
  ) => {
    const left = [
      p.up[1]! * p.fwd[2]! - p.up[2]! * p.fwd[1]!,
      p.up[2]! * p.fwd[0]! - p.up[0]! * p.fwd[2]!,
      p.up[0]! * p.fwd[1]! - p.up[1]! * p.fwd[0]!,
    ];
    const e = [0, 1, 2].map((k) => p.p[k]! + left[k]! * q[0]! + p.up[k]! * q[1]! + p.fwd[k]! * q[2]! - E.p0[k]!) as Vec3;
    if (Math.hypot(...e) > 20_000) return;
    const fl = 0.65 + 0.35 * Math.sin(31 * now + seed) * Math.sin(19 * now + 1.7 * seed);
    out.push({ rel: E.toCam(E.toHome(e)), r: big * (0.9 + 0.3 * fl), rgb: [14 * fl, 5.5 * fl, 1.4 * fl] });
  };
  const big = this.craftDamage?.type === "a320" ? 1.6 : 1.1;
  own.forEach((m, i) => glare(O, m.q, i * 3.1, big));
  for (const w of members) {
    const P = poseOf(w);
    smokePoints(w.dmg)
      .filter((m) => m.fire)
      .forEach((m, i) => glare(P, m.q, w.k * 5.3 + i, w.dmg!.type === "a320" ? 1.6 : 1.1));
  }
  return out;
}

export function installDamage(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    damageHit,
    damageBlast,
    damageMember,
    damageFrame,
    damageFx,
    damageInfo,
    extinguish,
    damageRepair,
    damageA320,
    damageGlares,
  });
}
