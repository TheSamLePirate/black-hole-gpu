// The CameraController — a spacecraft's attitude holds and autopilots as every input asks them: the keys, the hub's and the
// HUD's buttons, the wheel, the lessons and TARS. One guard for all (PLAN-VERIFICATION-REELLE V10, 8 Dec 2026): before, the
// keys refused them on an aircraft (main.ts jetOnly) and TARS threw, while the hub's « engage » and the HUD set them on the
// F-35 or the A320 unasked; here so that the flight explorer (tests/verify/flight-explore.test.ts, FLT-7) proves it.
// An aircraft's « land » and « take-off » are its own: the deck, the ILS, the runway's or the A320's easy take-off (audit FX-02).
// (Its methods, out of main.ts: installed on its prototype — `this` the controller.)
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import { AUTO_NAMES, type Auto, HOLD_NAMES, type Hold } from "../pilot";
import { isAircraft } from "../vessels";

declare module "../controls" {
  interface CameraController {
    pilotHoldCmd: typeof pilotHoldCmd;
    pilotAutoCmd: typeof pilotAutoCmd;
  }
}

/** Why an aircraft refuses a spacecraft's function (null: not an aircraft). */
function notOnAircraft(): string | null {
  if (!isAircraft(fleet.active)) return null;
  return fleet.active === "f35" ? t("Not on the F-35: a spacecraft's function") : t("Not on the A320: a spacecraft's function");
}

/** An attitude hold toggled (the same again: off). What to say. */
function pilotHoldCmd(this: CameraController, h: Hold): string {
  const P = this.pilot;
  // (letting one go is always allowed — engaging one is a spacecraft's)
  const no = h !== "none" && P.hold !== h ? notOnAircraft() : null;
  if (no) return no;
  P.setHold(h);
  return P.hold === "none" ? t("Attitude hold off") : tf("Hold: {0}", HOLD_NAMES[h]);
}

/**
 * An autopilot toggled (the same again: off). `said`: what to say; `answer`: set when an aircraft's own function answered
 * (its landing, its take-off) — what TARS reports instead of the autopilot's state.
 */
function pilotAutoCmd(this: CameraController, a: Auto): { said: string; answer?: string } {
  const P = this.pilot;
  if (isAircraft(fleet.active) && (a === "land" || a === "takeoff")) {
    if (a === "land") {
      // (the F-35 near a carrier: its deck — controller/deckland.ts, trap.ts —; else, the F-35 and the A320: the ILS
      // to the nearest runway — the A320 through its FMGC — controller/ils.ts)
      const said = (fleet.active === "f35" ? this.deckLand() : null) ?? this.ilsStart();
      return { said, answer: said };
    }
    if (fleet.active === "f35") {
      // (off a carrier's deck, or a runway's automatic take-off — controller/deckland.ts, runwaytakeoff.ts)
      const said = this.deckTakeoff() ?? this.runwayTakeoff();
      if (said) return { said, answer: said };
    }
    if (fleet.active === "a320" && (this.ourLanded || this.rolling)) {
      const said = this.a320EasyTakeoff();
      return { said, answer: said };
    }
    const airborne = !this.ourLanded && !this.rolling;
    const why = airborne
      ? t("Already in the air: U takes off from a runway or a deck")
      : fleet.active === "a320"
        ? t("The A320 takes off by hand — brakes, TOGA, rotate at VR — or through its FMGC (the MCDU)")
        : t("Take-off: line up on a runway first");
    return { said: why, answer: why };
  }
  // (held on a launch pad's posts: no autopilot flies it — the count does)
  if (this.pads.on && a !== "none" && P.auto !== a) {
    const said = t("On the launch pad: the countdown launches it, no autopilot");
    return { said, answer: said };
  }
  // (climbing on its main engines: its own guidance, given and let go — controller/ascent.ts —; no other)
  if (this.ascent && a !== "none") {
    const said =
      a === "takeoff" ? this.ascentFly(P.auto !== "takeoff") : t("The Shuttle is climbing: its own guidance only (U), to the orbit");
    return { said, answer: said };
  }
  // (the orbital autopilots are a spacecraft's: letting one go is always allowed)
  const no = a !== "none" && P.auto !== a ? notOnAircraft() : null;
  if (no) return { said: no, answer: no };
  if (a === "dock" && this.docked)
    return { said: this.netDocked ? t("Docked to another's craft — UNDOCK first") : t("Docked to the ISS — UNDOCK first") };
  // (the station or a craft targeted beyond 3 km: the whole rendezvous, planned and flown, then docked)
  if (a === "dock" && P.auto !== "dock") {
    const said = this.rendezvousStart();
    if (said) return { said };
  }
  P.setAuto(a);
  return { said: P.auto === "none" ? t("Autopilot off") : tf("Autopilot: {0}", AUTO_NAMES[a]) };
}

export function installPilotCmd(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { pilotHoldCmd, pilotAutoCmd });
}
