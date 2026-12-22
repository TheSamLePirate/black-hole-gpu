// The flight controller's arming and modes (PLAN-DRONE-SIM-AAA §4.2, DS1): Betaflight's rules, ported from master e1187fde5 —
// fc/core.c (updateArmingStatus, tryArm, disarm, processRx's airmode and stabilisation, its launch-control trigger,
// processRxModes's Angle/Horizon/Acro Trainer), fc/rc_controls.c (processRcStickPositions: the arm switch, the disarm's three
// duplicate frames, calculateThrottleStatus), flight/failsafe.c (the RXLOSS arming block). Pure; the clock is the sim's.
//
// The order is the firmware's: an RX frame runs processRx, then processRxModes (the arm switch → tryArm, the modes), then —
// after the sticks' update — updateArmingStatus (tasks.c taskUpdateRxMain's three states).
//
// What is ported: the arming-disabled flags the sim can raise (below), switch arming (the game's radio has an arm switch: stick
// arming is not offered), airmode (FEATURE_AIRMODE, on by default) and its throttle latch, the PID's stabilisation and iTerm
// reset at low throttle, the crash flip (turtle: armed with its switch, the motors reversed, the disarm when released), launch
// control (armed with its switch in Acro, triggered past its throttle), Angle/Horizon/Acro Trainer.
// What is not: stick arming and stick commands, the failsafe's stages while armed (stage 1 hold, stage 2 drop — DS2 with the
// game's radio), auto-disarm (motor_stop only, off by default), GPS rescue, pos hold, BOX3D and switched 3D, prearm, runaway takeoff and
// crash detection (off by default), the gyro's calibration at boot (inside the boot grace), the DShot beacon's arming delay.

import { f } from "./f32";
import { smallAngleCos } from "./imu";
import { DEADBAND3D_THROTTLE_US } from "./mixer";
import type { PidController } from "./pid";

/** The arming-disabled flags the sim raises, with the firmware's bits (runtime_config.h): the lowest set bit is the reason the
 *  OSD shows and the beeper counts. */
export const ARMING_DISABLED = {
  RX_FAILSAFE: 1 << 2,
  NOT_DISARMED: 1 << 3,
  THROTTLE: 1 << 7,
  ANGLE: 1 << 8,
  BOOT_GRACE_TIME: 1 << 9,
  CRASHFLIP: 1 << 25,
  ARM_SWITCH: 1 << 29,
} as const;
export type ArmingDisabledName = keyof typeof ARMING_DISABLED;

/** The firmware's short names of these flags (armingDisableFlagNames: what its OSD and CLI show). */
export const ARMING_DISABLED_NAMES: Readonly<Record<ArmingDisabledName, string>> = {
  RX_FAILSAFE: "RXLOSS",
  NOT_DISARMED: "NOT_DISARMED",
  THROTTLE: "THROTTLE",
  ANGLE: "ANGLE",
  BOOT_GRACE_TIME: "BOOTGRACE",
  CRASHFLIP: "CRASHFLIP",
  ARM_SWITCH: "ARMSWITCH",
};

export interface ArmingConfig {
  /** imu small_angle [°]: no arming tilted further (25) */
  smallAngleDeg: number;
  /** system powerOnArmingGraceTime [s] (5) */
  bootGraceS: number;
  /** FEATURE_AIRMODE (on by default) */
  airmode: boolean;
  /** rx airmode_start_throttle_percent (25) */
  airModeActivateThreshold: number;
  /** rx min_check [µs] (1050): below it the throttle is « low » */
  mincheck: number;
  /** mixer crashflip_auto_rearm (off): the crash flip's end disarms */
  crashflipAutoRearm: boolean;
  /** pid pid_at_min_throttle (on) */
  pidAtMinThrottle: boolean;
  /** pid launch_trigger_throttle_percent (20) and launch_trigger_allow_reset (on) */
  launchControlThrottlePercent: number;
  launchControlAllowTriggerReset: boolean;
  /** failsafe_recovery_delay [s] (0.5): valid frames needed before the RXLOSS block lifts */
  rxRecoveryS: number;
  /** the failsafe module's RXLOSS arming block (on; off only to compare with the firmware's arming harness, which links no
   *  failsafe.c) */
  rxLossBlocks: boolean;
}

export function defaultArmingConfig(): ArmingConfig {
  return {
    smallAngleDeg: 25,
    bootGraceS: 5,
    airmode: true,
    airModeActivateThreshold: 25,
    mincheck: 1050,
    crashflipAutoRearm: false,
    pidAtMinThrottle: true,
    launchControlThrottlePercent: 20,
    launchControlAllowTriggerReset: true,
    rxRecoveryS: 0.5,
    rxLossBlocks: true,
  };
}

/** The radio's switches (Betaflight's mode boxes the sim offers). */
export interface Switches {
  arm: boolean;
  angle: boolean;
  horizon: boolean;
  acroTrainer: boolean;
  /** BOXCRASHFLIP (turtle) */
  crashflip: boolean;
  /** BOXLAUNCHCONTROL */
  launchControl: boolean;
  /** BOXALTHOLD (DS13: Betaflight's altitude hold — fc/althold.ts) */
  altHold: boolean;
}

export function noSwitches(): Switches {
  return { arm: false, angle: false, horizon: false, acroTrainer: false, crashflip: false, launchControl: false, altHold: false };
}

export type LaunchState = "disabled" | "active" | "triggered";
export type DisarmReason = "switch" | "crashflip";

/** One RX frame as the arming reads it. */
export interface RxFrame {
  /** the sim's clock [µs] */
  timeUs: number;
  /** a valid frame arrived (false: the link is lost) */
  receiving: boolean;
  /** the throttle channel normalised [-1, 1] (rcGetChannel(THROTTLE)) */
  throttle: number;
  switches: Switches;
  /** the tilt's cosine (getCosTiltAngle) */
  cosTilt: number;
  /** (DS13) an altitude known — a barometer (isAltitudeAvailable): absent, none */
  altitudeAvailable?: boolean;
}

const rcUsToNorm = (us: number) => f(f(f(us - 1500) * 2) / 1000);
/** (3D) 3d_deadband_throttle as a span of the normalised channel (rcUsSpanToNorm: 50 µs → 0.1) */
const DEADBAND3D_NORM = f(f(DEADBAND3D_THROTTLE_US * 2) / 1000);

/** Betaflight's arming state and flight modes for one drone. */
export class Arming {
  armed = false;
  /** the arming-disabled flags (ARMING_DISABLED bits) */
  flags: number = ARMING_DISABLED.BOOT_GRACE_TIME;
  /** throttle raised past the airmode threshold since arming (wasThrottleRaised) */
  throttleRaised = false;
  airmodeActive = false;
  /** the crash flip (turtle) armed: the motors spin backwards */
  crashFlip = false;
  launch: LaunchState = "disabled";
  angleMode = false;
  horizonMode = false;
  acroTrainer = false;
  /** (DS13) ALT_HOLD_MODE: armed, its switch on, an altitude known, the throttle raised since arming (core.c) */
  altHoldMode = false;
  /** FEATURE_3D (the flight controller's setFeature3d): the throttle's middle is its « low » */
  feature3d = false;
  /** what processRx gives the PID: stabilisation on, iTerm held at zero */
  stabilisation = true;
  itermReset = true;
  wasEverArmed = false;
  lastDisarm: DisarmReason | null = null;
  /** armed by this frame, disarmed by this frame (for the sim's events) */
  justArmed = false;
  justDisarmed = false;

  private readonly c: ArmingConfig;
  private readonly mincheckNorm: number;
  private readonly smallAngleCosZ: number;
  private armSwitchHasBeenOn = false;
  private rcDisarmTicks = 0;
  private hadRx = false;
  private disarmUserRequested = false;
  private validRxAtUs = 0;
  private failedRxAtUs = 0;
  /** the mode boxes as updateActivatedModes last set them: processRx and the arm switch's processing read them before this
   *  frame's update (processRxModes updates them after processRcStickPositions), the modes and updateArmingStatus after */
  private sw: Switches = noSwitches();
  private incoming: Switches = noSwitches();
  private throttle = -1;
  private cosTilt = 1;
  private receiving = false;
  private altitudeAvailable = false;

  constructor(config: ArmingConfig = defaultArmingConfig()) {
    this.c = config;
    this.mincheckNorm = rcUsToNorm(config.mincheck);
    this.smallAngleCosZ = smallAngleCos(config.smallAngleDeg);
  }

  /** The flags set, by name, lowest bit first (the OSD's order). */
  reasons(): ArmingDisabledName[] {
    return (Object.keys(ARMING_DISABLED) as ArmingDisabledName[]).filter((k) => (this.flags & ARMING_DISABLED[k]) !== 0);
  }

  /** isLaunchControlActive */
  get launchControlActive(): boolean {
    return this.launch === "active";
  }

  /** (DS13) the throttle below min_check at the last frame (the altitude hold reads it) */
  get throttleIsLow(): boolean {
    return this.throttleLow();
  }

  /** rc_controls.c calculateThrottleStatus: below min_check is low — in 3D (no BOX3D, switched_mode3d off), inside the middle's
   *  deadband (3d_deadband_throttle: the motors' no thrust) */
  private throttleLow(): boolean {
    if (this.feature3d) return Math.abs(this.throttle) < DEADBAND3D_NORM;
    return this.throttle < this.mincheckNorm;
  }

  /** core.c calculateThrottlePercentAbs: int8 of fraction × 100 — in 3D, |fraction| of either half past the deadband */
  private throttlePercent(): number {
    const t = this.throttle < -1 ? -1 : this.throttle > 1 ? 1 : this.throttle;
    if (this.feature3d) {
      const db = DEADBAND3D_NORM;
      const fr = t > db ? f(f(t - db) / f(1 - db)) : t < -db ? f(f(t + db) / f(-db + 1)) : 0;
      return Math.abs(Math.trunc(f(fr * 100)));
    }
    let fr = f(f(t - this.mincheckNorm) / f(1 - this.mincheckNorm));
    fr = fr < 0 ? 0 : fr > 1 ? 1 : fr;
    return Math.trunc(f(fr * 100));
  }

  /** One RX frame: the link, processRx, processRxModes, updateArmingStatus. `pid` receives the stabilisation state, the iTerm
   *  reset and the launch trigger's iTerm reset, the acro trainer's init, as the firmware's calls do. */
  onRx(frame: RxFrame, pid: PidController | null): void {
    this.justArmed = false;
    this.justDisarmed = false;
    this.incoming = frame.switches;
    this.throttle = frame.throttle;
    this.cosTilt = frame.cosTilt;
    this.receiving = frame.receiving;
    this.altitudeAvailable = frame.altitudeAvailable === true;
    this.updateLink(frame.timeUs);
    this.processRx(pid);
    this.processRxModes(frame.timeUs, pid);
    this.updateArmingStatus(frame.timeUs);
  }

  /** failsafe.c failsafeOnValidDataReceived / failsafeOnValidDataFailed: the RXLOSS arming block */
  private updateLink(timeUs: number): void {
    if (!this.c.rxLossBlocks) return;
    if (this.receiving) {
      this.validRxAtUs = timeUs;
      if (this.failedRxAtUs === 0) {
        this.failedRxAtUs = this.validRxAtUs || 1;
        this.flags |= ARMING_DISABLED.RX_FAILSAFE;
      }
      if (this.validRxAtUs - this.failedRxAtUs > this.c.rxRecoveryS * 1e6) this.flags &= ~ARMING_DISABLED.RX_FAILSAFE;
    } else {
      this.flags |= ARMING_DISABLED.RX_FAILSAFE;
      this.failedRxAtUs = timeUs || 1;
    }
  }

  /** core.c processRx: airmode's latch, the PID's stabilisation state, launch control's trigger */
  private processRx(pid: PidController | null): void {
    const throttleActive = !this.throttleLow();
    const percent = this.throttlePercent();
    const launchActive = this.launchControlActive;
    if (this.armed) {
      if (percent >= this.c.airModeActivateThreshold) this.throttleRaised = true;
      if (this.c.airmode && !launchActive) this.airmodeActive = this.throttleRaised;
    } else {
      this.throttleRaised = false;
      this.airmodeActive = false;
    }
    if (this.armed && (this.airmodeActive || throttleActive || launchActive)) {
      this.itermReset = false;
      this.stabilisation = true;
    } else {
      this.itermReset = true;
      this.stabilisation = this.c.pidAtMinThrottle;
    }
    if (pid) {
      pid.zeroThrottleItermReset = this.itermReset;
      pid.stabilisationEnabled = this.stabilisation;
    }
    if (this.armed) {
      if (launchActive && percent > this.c.launchControlThrottlePercent) {
        this.launch = "triggered";
        pid?.resetIterm();
      }
    } else if (this.launch === "triggered") {
      if (this.c.launchControlAllowTriggerReset && !this.sw.launchControl) this.launch = "disabled";
    } else {
      this.launch = "disabled";
    }
  }

  /** core.c processRxModes: the arm switch (processRcStickPositions), the flight modes */
  private processRxModes(timeUs: number, pid: PidController | null): void {
    if (this.sw.arm) {
      this.armSwitchHasBeenOn = true;
      this.rcDisarmTicks = 0;
      this.tryArm(timeUs, pid);
    } else {
      this.disarmUserRequested = true;
      if (!this.armed) {
        this.armSwitchHasBeenOn = false;
        this.rcDisarmTicks = 0;
      }
      if (this.armed && this.armSwitchHasBeenOn && this.receiving) {
        // three duplicate disarm frames in a row before disarming
        this.rcDisarmTicks++;
        if (this.rcDisarmTicks > 3) this.disarm("switch");
      }
    }
    // updateActivatedModes
    this.sw = { ...this.incoming };
    let canUseHorizon = true;
    // (ALT HOLD makes Angle — its flag of the frame before, as core.c reads it before setting it below)
    if (this.sw.angle || this.altHoldMode) {
      canUseHorizon = false;
      this.angleMode = true;
    } else {
      this.angleMode = false;
    }
    if (this.sw.horizon && canUseHorizon) {
      this.angleMode = false;
      this.horizonMode = true;
    } else {
      this.horizonMode = false;
    }
    // pidSetAcroTrainerState: switched on, its state starts over
    if (this.sw.acroTrainer !== this.acroTrainer) {
      if (this.sw.acroTrainer) pid?.resetAcroTrainer();
      this.acroTrainer = this.sw.acroTrainer;
    }
    // (DS13: ALT_HOLD_MODE — core.c: armed, its switch, an altitude, the throttle raised since arming)
    this.altHoldMode = this.armed && this.sw.altHold && this.altitudeAvailable && this.throttleRaised;
  }

  /** core.c canUseLaunchControl (switch arming, quad, no 3D; airmode or no motor_stop; Acro only) */
  private canUseLaunchControl(): boolean {
    return !this.feature3d && this.sw.launchControl && !this.angleMode && !this.horizonMode;
  }

  /** core.c tryArm */
  private tryArm(timeUs: number, pid: PidController | null): void {
    this.updateArmingStatus(timeUs);
    if (this.flags !== 0 || this.armed) return;
    this.crashFlip = this.sw.crashflip;
    if (!this.crashFlip && this.canUseLaunchControl() && this.launch === "disabled") this.launch = "active";
    this.armed = true;
    this.justArmed = true;
    pid?.resetAcroTrainer();
  }

  /** The sim's relaunch (not the firmware's): disarmed at once, as by the switch — no loop armed on the new place, whatever
   *  the radio's next frame says (controller/droneflight.ts droneRelaunch). */
  relaunchDisarm(): void {
    // (its switches' last frame — read before the new one, as the firmware does — forgotten too: with its arm still set, the next
    // frame armed it again, a few ms of motors on the new place — the e2e drone-model, 10 Dec)
    this.sw = { ...this.sw, arm: false, crashflip: false };
    this.disarm("switch");
    // (and, as at a power-up with the arm switch on, Betaflight's ARMSWITCH: a radio's switch left on must be switched off, then on
    // again — set down anew, it would have armed at the next frame: DS3, a radio's AUX)
    this.flags |= ARMING_DISABLED.ARM_SWITCH;
  }

  /** core.c disarm */
  private disarm(reason: DisarmReason): void {
    this.armSwitchHasBeenOn = false;
    if (!this.armed) return;
    if (!this.crashFlip) this.wasEverArmed = true;
    this.armed = false;
    this.justDisarmed = true;
    this.lastDisarm = reason;
    this.crashFlip = false;
  }

  /** core.c updateArmingStatus */
  private updateArmingStatus(timeUs: number): void {
    const F = ARMING_DISABLED;
    if (this.armed) {
      if (this.crashFlip && !this.sw.crashflip) {
        if (!this.c.crashflipAutoRearm) {
          this.flags |= F.CRASHFLIP;
          this.disarmUserRequested = false;
          this.disarm("crashflip");
        } else {
          this.crashFlip = false;
        }
      }
      return;
    }
    if (this.flags & F.BOOT_GRACE_TIME && timeUs >= this.c.bootGraceS * 1e6) this.flags &= ~F.BOOT_GRACE_TIME;
    const justGotRxBack = !this.hadRx && this.receiving;
    if (justGotRxBack && this.sw.arm) this.flags |= F.NOT_DISARMED;
    else if (this.receiving && !this.sw.arm) this.flags &= ~F.NOT_DISARMED;
    this.hadRx = this.receiving;
    if (this.flags & F.CRASHFLIP && this.disarmUserRequested) this.flags &= ~F.CRASHFLIP;
    if (!this.throttleLow()) this.flags |= F.THROTTLE;
    else this.flags &= ~F.THROTTLE;
    const upright = this.cosTilt > this.smallAngleCosZ;
    if (!upright && !this.sw.crashflip) this.flags |= F.ANGLE;
    else this.flags &= ~F.ANGLE;
    if (this.flags !== 0 && this.sw.arm) this.flags |= F.ARM_SWITCH;
    else if (!this.sw.arm) this.flags &= ~F.ARM_SWITCH;
  }
}
