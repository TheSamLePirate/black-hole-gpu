// « Release the controls » on an aircraft (audit 2026-11-10, FX-06): one action, the same promise on every craft — you have
// the controls. The key (Backspace), the pause's item and TARS's `release` all go through main.ts's releaseControls, which let go
// the mission, the hold and the spacecraft's autopilot, and then this: on an aircraft the approach (ILS, the deck's), the runway's
// take-off run, the formation, the intercept, the refuelling, the orbit and the terrain following, the flight plan's NAV, and the
// autopilot's holds and the autothrottle (the A320's through its FCU). Before 13 Nov 2026 an F-35's AP, A/THR and NAV flew on
// after the key — and it said « In the air — by hand ».
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import type { CameraController } from "../controls";
import { airportState, airportStop } from "./airportview";
import { fleet } from "../fleet";
import { t } from "../i18n";
import { lessonFlying } from "./course";
import { releaseGuidance } from "./guidance";
import { alignRelease } from "./startrack";
import { isAircraft } from "../vessels";

declare module "../controls" {
  interface CameraController {
    releaseAircraft: typeof releaseAircraft;
    clearAircraftModes: typeof clearAircraftModes;
    releaseFlight: typeof releaseFlight;
    releaseCamera: typeof releaseCamera;
  }
}

/** Silently resets every aircraft-specific automation mode (used by switchVessel & newFlight). */
function clearAircraftModes(this: CameraController): void {
  // (every automation flying the jet: the arbiter's table — controller/guidance.ts, V4 —, the same list Backspace lets go)
  releaseGuidance(this);
  // (a lesson TARS flies ends with the jet left — ejected from, or another craft taken: V10's explorer found it flying on)
  if (lessonFlying(this)) this.courseOff();
  // (the Shuttle's flight by itself: its plan ends with it left, or a new flight)
  this.shuttleAuto = null;
  this.shuttleProp.fwd = { arm: false, dump: false };
  this.a320To = null;
  this.a320Taxi = null;
  this.tank320 = null;
  // (the A320's FMGC too — V10: its AP1 and its NAV armed came back with the A320 taken again after a turn on the F-35)
  this.a320Fmgc?.letGo(this.a320FmgcIn ?? undefined);
  // (and its tug's push stopped — the tow bar left on, to push on or disconnect: V6's ground explorer found the A320 taken
  //  back after a turn on the F-35 pushed on by itself)
  this.a320Push?.stop();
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
  // (a lesson TARS is flying: ended, its fight and its figure with it — the holds it sets came back at its next frame)
  if (lessonFlying(this)) {
    this.courseOff();
    let_.push(t("the lesson"));
  }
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

/**
 * « Release the controls », the flight's part — every craft: the hold, the spacecraft's autopilot, the spacecraft's recovery
 * and the aircraft's, then the aircraft's own modes (releaseAircraft). What was let go. main.ts's releaseControls (Backspace, the
 * pause's item, TARS's `release`) calls it, then lets go what is the page's (the mission, a cinematic, a voyage, the airport
 * view). Here since V6 (8 Dec 2026) so that the explorer (tests/verify/vessel-explore.test.ts) proves it on every craft.
 */
function releaseFlight(this: CameraController): string[] {
  const let_: string[] = [];
  const P = this.pilot;
  if (P.hold !== "none") {
    P.hold = "none";
    let_.push(t("the hold"));
  }
  // (the autopilot given again: off — Pilot.setAuto toggles —, the throttle to idle with it, as the key always did)
  if (P.auto !== "none") {
    P.setAuto(P.auto);
    let_.push(t("autopilot"));
  }
  // (the on-board computer's hand off the stick; its orders refused from now on by main.ts: obc.pilotTakes)
  this.computerStick.vessel = null;
  this.toStation = false;
  this.onceHome = null;
  // (waiting for its window to the station: the time it ran on given back, the count left there, asked for again)
  if (this.pads.count?.held === "window") {
    this.padCount("recycle");
    let_.push(t("the wait for the launch window"));
  }
  // (a launch pad's countdown: held where it is — controller/launchpad.ts)
  if (this.pads.count?.running) {
    this.padCount("hold");
    let_.push(t("the countdown"));
  }
  // (the Shuttle flown whole by itself — controller/shuttleauto.ts —: its plan, before what it had engaged)
  if (this.shuttleAuto) {
    this.shuttleAuto = null;
    let_.push(t("the whole flight by itself"));
  }
  if (this.shuttleProp.fwd.dump) {
    this.shuttleFwd("off");
    let_.push(t("the forward RCS dump"));
  }
  // (the Shuttle's arm — controller/arm.ts —: its sequence, the approach to Hubble; what it holds stays held)
  if (this.armRelease()) let_.push(t("the robot arm"));
  if (alignRelease(this)) let_.push(t("the star trackers' order"));
  if (this.spaceRecover) {
    this.spaceRecover = null;
    let_.push(t("recovery"));
  }
  this.recovering = null;
  // (the drone — PLAN-DRONE-SIM-AAA DSIM-3 —: its turtle (the crash flip, Betaflight's motors reversed to flip it back over)
  // switched off; its flight mode is the pilot's own and stays, as its arm switch)
  const D = this.droneRun;
  if (D?.radio.switches.crashflip) {
    D.radio.switches.crashflip = false;
    let_.push(t("turtle"));
  }
  // (DS13: ALT HOLD — an automatism: its switch off, said; the throttle left where it flew, the pilot's again)
  if (D?.radio.switches.altHold && !D.radioOwns?.includes("altHold")) {
    D.radio.switches.altHold = false;
    let_.push(t("altitude hold"));
  }
  // (DS7: a photo drone's holds — its place, its height, its heading, its loops' memory — let go; its mode stays, and it holds again
  // where it is at its next update: nothing of a hold of before is kept)
  const nav = D?.flight.nav;
  if (nav && (nav.hold || nav.holdH !== null || nav.holdPsi !== null)) {
    nav.release();
    let_.push(t("position hold"));
  }
  // (a helicopter's: its speed, its place and its height no longer held — its attitude only, its lever the pilot's)
  const H = this.flownHeli();
  if (H && this.heliApOff()) let_.push(t("autopilot"));
  if (H?.afcs.mode === "gtc") {
    this.heliMode("att");
    let_.push(t("hands-on hover"));
  }
  // (DS10: a race's demonstration — the course flown through the sticks — let go, the throttle where it held it; the race goes on)
  if (this.droneRace?.demo) {
    this.droneRaceDemo(false);
    let_.push(t("the demonstration"));
  }
  return [...new Set([...let_, ...this.releaseAircraft()])];
}

/** Backspace's camera part — the camera's automations let go: the cinematics (the controller's and the view's — the spectator's),
 *  the cinematic voyage, the relativistic voyage, the free camera's travel, the airport's director. Out of main.ts releaseControls
 *  since 9 Dec 2026 (V10 lot 12: there no explorer could run it), and the travel with them — before, a travel of the free camera
 *  under way flew on after the key. A view chosen (a mount, an ISS camera) is no automation: it stays. */
function releaseCamera(this: CameraController): void {
  if (this.cinematic) this.setCinematic(null);
  const vc = this.viewController();
  if (vc !== this && vc.cinematic) vc.setCinematic(null);
  if (vc.cineVoyage) vc.stopCineVoyage();
  if (vc.voyage) vc.endVoyage(false);
  if (vc.travel) vc.travel = null;
  if (this !== vc && this.travel) this.travel = null;
  if (airportState()) airportStop();
}

export function installRelease(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { releaseAircraft, clearAircraftModes, releaseFlight, releaseCamera });
}
