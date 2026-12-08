// « Release the controls » on an aircraft (audit 2026-11-10, FX-06): one action, the same promise on every craft — you have
// the controls. The key (Backspace), the pause's item and TARS's `release` all go through main.ts's releaseControls, which let go
// the mission, the hold and the spacecraft's autopilot, and then this: on an aircraft the approach (ILS, the deck's), the runway's
// take-off run, the formation, the intercept, the refuelling, the orbit and the terrain following, the flight plan's NAV, and the
// autopilot's holds and the autothrottle (the A320's through its FCU). Before 13 Nov 2026 an F-35's AP, A/THR and NAV flew on
// after the key — and it said « In the air — by hand ».
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { t } from "../i18n";
import { releaseGuidance } from "./guidance";
import { isAircraft } from "../vessels";

declare module "../controls" {
  interface CameraController {
    releaseAircraft: typeof releaseAircraft;
    clearAircraftModes: typeof clearAircraftModes;
  }
}

/** Silently resets every aircraft-specific automation mode (used by switchVessel & newFlight). */
function clearAircraftModes(this: CameraController): void {
  // (every automation flying the jet: the arbiter's table — controller/guidance.ts, V4 —, the same list Backspace lets go)
  releaseGuidance(this);
  this.a320To = null;
  this.a320Taxi = null;
  this.tank320 = null;
  if (this.tfAgl != null) this.modesOff();
  this.nav.on = { l: false, v: false };
  const m = this.jetModes;
  m.alt = m.hdg = m.spd = null;
  m.ab = false;
  m.bankMax = undefined;
}

/** Every mode flying the aircraft let go; what was let go (empty: nothing was engaged, or not an aircraft). */
function releaseAircraft(this: CameraController): string[] {
  if (!isAircraft(fleet.active)) return [];
  // (every automation flying the jet: the arbiter's table — controller/guidance.ts, V4: before, listed here again by hand)
  const let_ = releaseGuidance(this);
  if (this.a320To || this.a320Taxi) {
    this.a320To = null;
    this.a320Taxi = null;
    let_.push(t("take-off run"));
  }
  if (this.tfAgl != null) {
    this.modesOff();
    let_.push(t("terrain following"));
  }
  if (this.nav.on.l || this.nav.on.v) {
    this.nav.on = { l: false, v: false };
    let_.push(t("NAV"));
  }
  if (fleet.active === "a320") {
    const F = this.a320Fmgc;
    // (armed too — NAV, the LOC, the approach waiting to capture: they would engage on their own after ⌫; the heading pulled
    //  disarms them all — V6)
    const armed = !!F && (F.lat === "NAV" || F.latArmed === "NAV" || F.apprArm || F.locArm);
    if (F && (F.ap1 || F.ap2 || F.athr || armed)) {
      if (F.ap1 || F.ap2 || F.athr) this.apSet({ ap: false, athr: false });
      if (armed && this.a320FmgcIn) F.hdgPull(this.a320FmgcIn);
      let_.push(t("autopilot and autothrottle"));
    }
  } else {
    const m = this.jetModes;
    if (m.alt !== null || m.hdg !== null || m.spd !== null || m.ab) {
      this.apSet({ ap: false, athr: false });
      m.ab = false;
      let_.push(t("autopilot and autothrottle"));
    }
  }
  return [...new Set(let_)];
}

export function installRelease(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { releaseAircraft, clearAircraftModes });
}
