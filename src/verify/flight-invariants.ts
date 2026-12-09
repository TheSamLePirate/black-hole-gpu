// The aircraft automations' invariants, read on the live controller (docs/PLAN-VERIFICATION-REELLE.md, lot V1).
import type { CameraController } from "../controls";
import { f35Variant } from "../f35/variant";
import { fleet } from "../fleet";
import { isAircraft } from "../vessels";
import { GUIDANCE_SPEC } from "./flight-spec";
import { GUIDANCE_OWNERS, guidanceComposed, guidanceOn, holdsOn } from "./flight-state";

/** What was just done to the controller — some invariants are post-conditions of one action. */
export interface StepContext {
  action: string;
  /** the craft flown just before the action (a switch to the craft already flown is no switch) */
  craftBefore?: string;
}

export interface FlightInvariant {
  id: string;
  /** what it guarantees, in the player's terms */
  text: string;
  /** null: it holds; else what is wrong */
  check(c: CameraController, ctx: StepContext): string | null;
}

export const FLIGHT_INVARIANTS: readonly FlightInvariant[] = [
  {
    id: "FLT-1:ONE-GUIDANCE",
    text: "At most one automation flies the jet's path at a time (ILS, deck, trap, refuelling, formation, intercept, war autopilot, aerobatics, orbit, hold, break, recovery…).",
    check(c) {
      let on = guidanceOn(c);
      // (the two compositions by design, read from the game's arbiter — controller/guidance.ts guidanceComposed: the
      // refuelling's rendezvous IS an intercept of its own tanker; the war autopilot flies its own landing —; any other pair
      // stays a violation)
      on = on.filter((x) => !guidanceComposed(c, x));
      return on.length > 1 ? `${on.length} flying at once: ${on.join(" + ")}` : null;
    },
  },
  {
    id: "FLT-2:RELEASE-ALL",
    text: "Backspace (releaseAircraft) leaves no automation, hold, NAV, afterburner, terrain following nor pending tanker engaged.",
    check(c, ctx) {
      if (ctx.action !== "release") return null;
      const left = [...guidanceOn(c), ...holdsOn(c)];
      return left.length ? `still engaged after Backspace: ${left.join(", ")}` : null;
    },
  },
  {
    id: "FLT-3:CRAFT-GUARD",
    text: "The A320 never carries an F-35-only automation; the F-35B never the C's wires nor catapult, the C never the B's deck; the F-35 never the A320's take-off, taxi, autopilot nor autothrust.",
    check(c) {
      // (judged by the specification declared apart — src/verify/flight-spec.ts —, not by the table's own flags: V4's bench
      // flipped them unseen while FLT-3 read them)
      if (fleet.active === "f35") {
        const v = f35Variant();
        const bad: string[] = GUIDANCE_OWNERS.filter(
          (g) => GUIDANCE_SPEC[g.id].variant && GUIDANCE_SPEC[g.id].variant !== v && g.on(c),
        ).map((g) => g.id);
        // (and never the A320's own: its easy take-off, its taxi, its FMGC's autopilot or autothrottle — V10, the sim graph's
        //  guard of ac-a320-easy-to and ac-a320-fmgc, until then declared by a flag)
        const F = c.a320Fmgc;
        for (const [on, id] of [
          [!!c.a320To, "a320To"],
          [!!c.a320Taxi, "a320Taxi"],
          [!!(F?.ap1 || F?.ap2), "a320:ap"],
          [!!F?.athr, "a320:athr"],
          [!!F && (F.lat === "NAV" || F.latArmed === "NAV" || F.apprArm || F.locArm), "a320:armed"],
        ] as const)
          if (on) bad.push(id);
        return bad.length ? `F-35${v} with the other version's or the A320's: ${bad.join(", ")}` : null;
      }
      if (fleet.active !== "a320") return null;
      // (the refuelling's owner reads its pending rendezvous too — controller/guidance.ts)
      const bad = GUIDANCE_OWNERS.filter((g) => GUIDANCE_SPEC[g.id].f35Only && g.on(c)).map((g) => g.id);
      return bad.length ? `A320 with F-35 automations: ${bad.join(", ")}` : null;
    },
  },
  {
    id: "FLT-4:SWITCH-CLEARS",
    text: "Changing craft carries no automation, hold, NAV nor autopilot over to the new one.",
    check(c, ctx) {
      if (!ctx.action.startsWith("switch:") || ctx.craftBefore === fleet.active) return null;
      // (the holds too since V4: the bench took clearAircraftModes' lines away one by one, unseen)
      const left = [...guidanceOn(c), ...holdsOn(c)];
      return left.length ? `carried over by ${ctx.action}: ${left.join(", ")}` : null;
    },
  },
  {
    id: "FLT-5:EJECTED-NOTHING",
    text: "Once ejected, nothing flies the abandoned jet for the pilot.",
    check(c) {
      if (!c.ejection) return null;
      // (the holds too since V4: the abandoned jet's autopilot let go — eject.ts clearAircraftModes)
      const left = [...guidanceOn(c), ...holdsOn(c)];
      return left.length ? `automations on after ejection: ${left.join(", ")}` : null;
    },
  },
  {
    id: "FLT-7:NO-SPACECRAFT-ON-AIRCRAFT",
    text: "An aircraft never carries a spacecraft's function: no orbital autopilot, no attitude hold, no RCS translation, no spacecraft recovery.",
    check(c) {
      if (!isAircraft(fleet.active)) return null;
      // (V10: the hub's « engage » and the HUD set them on the F-35 unasked — controller/pilotcmd.ts guards every input now)
      const P = c.pilot;
      const bad: string[] = [];
      if (P.auto !== "none") bad.push(`auto ${P.auto}`);
      if (P.hold !== "none") bad.push(`hold ${P.hold}`);
      if (c.rcsMode === "translate") bad.push("RCS translation");
      if (c.spaceRecover) bad.push("spaceRecover");
      return bad.length ? `${fleet.active} with ${bad.join(", ")}` : null;
    },
  },
  {
    id: "FLT-8:AIRBORNE-ONLY",
    text: "The refuelling, the intercept, the figures, the orbit, the hold, the break and the recovery never fly a jet rolling on the ground.",
    check(c) {
      if (!c.rolling) return null;
      // (judged by the specification — src/verify/flight-spec.ts —, not by the table's own flags: the V4 lesson of FLT-3)
      const bad = GUIDANCE_OWNERS.filter((g) => GUIDANCE_SPEC[g.id].airborne && g.on(c)).map((g) => g.id);
      return bad.length ? `rolling on the ground with ${bad.join(", ")}` : null;
    },
  },
  {
    id: "FLT-6:FINITE",
    text: "The throttle stays within 0…1 and the craft's pose stays finite.",
    check(c) {
      const thr = c.pilot.throttle;
      if (!Number.isFinite(thr) || thr < 0 || thr > 1) return `throttle ${thr}`;
      const p = c.activePoseNow();
      if (p && !p.X.every(Number.isFinite)) return "pose not finite";
      return null;
    },
  },
];

/** Every invariant that fails now. */
export function flightViolations(c: CameraController, ctx: StepContext): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  for (const inv of FLIGHT_INVARIANTS) {
    const why = inv.check(c, ctx);
    if (why) out.push({ id: inv.id, why });
  }
  return out;
}
