// ALT HOLD on the FPV drones (PLAN-DRONE-SIM-AAA DS13, Sam 11 Dec 2026) — Betaflight master's altitude hold for a multirotor, its
// behaviour and its numbers (read in betaflight-sitl, 11 Dec 2026: flight/alt_hold_multirotor.c, flight/autopilot_multirotor.c
// runAltitudeControl, pg/alt_hold_multirotor.c, pg/autopilot.c); the code is ours. Pure.
//
//   - its mode (core.c): armed, the ALT HOLD switch on, an altitude known (a barometer), the throttle raised since arming; it
//     makes Angle (self-levelling) — fc/arming.ts;
//   - engaged: the target is the altitude then, the hover throttle the configured one or, configured 0, the throttle then
//     (clamped 1100–1700 µs);
//   - its task, 100 Hz: the throttle outside a deadband round the hover throttle (20 % of each side's travel) moves the target
//     at up to 5 m/s (alt_hold_climb_rate 50), never more than a second's climb from where it is; a throttle at zero moves
//     nothing;
//   - the control: P on the altitude's error clamped where D holds it at the velocity limit, I relaxed past a 2 m error and
//     held within ±150 µs, D on the vertical speed boosted past 5 m/s, A on the vertical acceleration, F on the target's
//     speed, the hover throttle added; ×1 / max(cos tilt, 0.5); clamped 1100–1900 µs; scaled from min_check (1050) to 2000 as
//     the mixer's throttle [0, 1] — which replaces the pilot's in the mixer (mixer.c).

/** Its configuration: Betaflight's CLI names and defaults (alt_hold_climb_rate, alt_hold_deadband, ap_hover_throttle, ap_alt_*). */
export interface AltHoldConfig {
  /** alt_hold_climb_rate [×0.1 m/s]: 50 = 5 m/s */
  climbRate: number;
  /** alt_hold_deadband [% of the throttle's travel each side of the hover throttle] */
  deadband: number;
  /** ap_hover_throttle [µs]; 0: the throttle at engagement (the game's default — see defaultAltHoldConfig) */
  hoverThrottle: number;
  /** ap_alt_p, ap_alt_i, ap_alt_d, ap_alt_a, ap_alt_f */
  altitudeP: number;
  altitudeI: number;
  altitudeD: number;
  altitudeA: number;
  altitudeF: number;
  /** ap_throttle_min, ap_throttle_max [µs] */
  throttleMin: number;
  throttleMax: number;
  /** min_check [µs] (the receiver's: the throttle's zero) */
  mincheck: number;
}

/** Betaflight's defaults, but for its hover throttle: 1275 µs there (AP_HOVER_THROTTLE_DEFAULT) — a 5″ of its builders' —, 0
 *  here (taken from the throttle at engagement, as Betaflight does when it is set to 0): the game's six airframes hover between
 *  a whoop's and a 7″'s throttles, beyond the integrator's ±150 µs of 1275. */
export function defaultAltHoldConfig(): AltHoldConfig {
  return {
    climbRate: 50,
    deadband: 20,
    hoverThrottle: 0,
    altitudeP: 30,
    altitudeI: 30,
    altitudeD: 30,
    altitudeA: 30,
    altitudeF: 30,
    throttleMin: 1100,
    throttleMax: 1900,
    mincheck: 1050,
  };
}

/** its task's rate [Hz] (ALTHOLD_TASK_RATE_HZ) */
export const ALTHOLD_TASK_HZ = 100;
/** the gains' scales (autopilot_multirotor.c) */
export const ALTITUDE_P_SCALE = 0.018;
export const ALTITUDE_I_SCALE = 0.005;
export const ALTITUDE_D_SCALE = 0.03;
export const ALTITUDE_A_SCALE = 0.006;
export const ALTITUDE_F_SCALE = 0.02;
/** the integrator's bound [µs]; the velocity limit when none is set [cm/s] */
export const ALTITUDE_I_LIMIT = 150;
export const ALTITUDE_VEL_MAX_DEFAULT = 1500;
/** a captured hover throttle's bounds [µs]; Betaflight's own default hover throttle [µs] */
export const HOVER_CAPTURE_MIN = 1100;
export const HOVER_CAPTURE_MAX = 1700;
export const HOVER_THROTTLE_DEFAULT = 1275;

/** What the altitude task reads at each of its runs. */
export interface AltHoldInput {
  /** the throttle channel after its curve [0, 1] (rcCommand[THROTTLE]) */
  rcThrottle: number;
  /** the throttle below min_check (calculateThrottleStatus: THROTTLE_LOW) */
  throttleLow: boolean;
  /** the estimated altitude [cm], vertical speed [cm/s] and acceleration [cm/s²], up + */
  altCm: number;
  velCmS: number;
  accCmS2: number;
  /** cos of the tilt from upright (getCosTiltAngle) */
  cosTilt: number;
  /** the time since its last run [s] */
  dtS: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** scaleRangef */
const scale = (x: number, a0: number, a1: number, b0: number, b1: number) => b0 + ((x - a0) * (b1 - b0)) / (a1 - a0);

/** The altitude hold of one flight controller. */
export class AltHold {
  readonly c: AltHoldConfig;
  /** engaged (altHold.isActive) */
  active = false;
  targetCm = 0;
  /** the target's speed the pilot asks [cm/s] */
  targetVelCmS = 0;
  integral = 0;
  /** the throttle it flies [0, 1] (getAutopilotThrottle), valid once it has run since its engagement */
  throttleOut = 0;
  valid = false;
  private capturedPwm = 0;

  constructor(c: AltHoldConfig = defaultAltHoldConfig()) {
    this.c = c;
  }

  /** autopilotGetEffectiveHoverThrottlePwm [µs] */
  hoverPwm(): number {
    return this.c.hoverThrottle || this.capturedPwm || HOVER_THROTTLE_DEFAULT;
  }

  /** the hover throttle as the throttle channel's [0, 1] (rcUsToThrottle) — the deadband's centre */
  hover01(): number {
    return (this.hoverPwm() - 1000) / 1000;
  }

  /** One run of its task: `on` its flight mode (ALT_HOLD_MODE) this run. */
  update(on: boolean, inp: AltHoldInput): void {
    const c = this.c;
    // altHoldProcessTransitions
    if (on && !this.active) {
      this.integral = 0;
      this.throttleOut = 0;
      this.targetCm = inp.altCm;
      this.targetVelCmS = 0;
      this.capturedPwm = c.hoverThrottle ? 0 : clamp(Math.round(1000 + 1000 * inp.rcThrottle), HOVER_CAPTURE_MIN, HOVER_CAPTURE_MAX);
      this.active = true;
      this.valid = false;
    } else if (!on && this.active) {
      this.integral = 0;
      this.throttleOut = 0;
      this.capturedPwm = 0;
      this.active = false;
      this.valid = false;
    }
    if (!this.active) return;
    const maxClimb = c.climbRate * 10;
    // altHoldUpdateTargetAltitude
    if (c.climbRate) {
      let stick = 0;
      if (c.deadband && !inp.throttleLow) {
        const h = this.hover01();
        const db = c.deadband / 100;
        const low = h - db * h;
        const high = h + db * (1 - h);
        if (inp.rcThrottle < low) stick = scale(inp.rcThrottle, 0, low, -1, 0);
        else if (inp.rcThrottle > high) stick = scale(inp.rcThrottle, high, 1, 0, 1);
      }
      this.targetVelCmS = stick * maxClimb;
      if (Math.abs(inp.altCm - this.targetCm) < maxClimb) this.targetCm += this.targetVelCmS * inp.dtS;
    }
    // runAltitudeControl
    const kp = c.altitudeP * ALTITUDE_P_SCALE;
    const ki = c.altitudeI * ALTITUDE_I_SCALE;
    const kd = c.altitudeD * ALTITUDE_D_SCALE;
    const ka = c.altitudeA * ALTITUDE_A_SCALE;
    const kf = c.altitudeF * ALTITUDE_F_SCALE;
    const err = this.targetCm - inp.altCm;
    const relax = Math.abs(err) < 200 ? 1 : 0.1;
    this.integral = clamp(this.integral + err * ki * relax * inp.dtS, -ALTITUDE_I_LIMIT, ALTITUDE_I_LIMIT);
    const velMax = maxClimb > 1 ? maxClimb : ALTITUDE_VEL_MAX_DEFAULT;
    let p = err * kp;
    if (kd > 0) p = clamp(p, -velMax * kd, velMax * kd);
    const tv = clamp(this.targetVelCmS, -velMax, velMax);
    const av = Math.abs(inp.velCmS);
    const boost = av > 500 ? (3 * (av / 500) - 2) / (av / 500) : 1;
    const out =
      (p + this.integral - inp.velCmS * kd * boost - inp.accCmS2 * ka + tv * kf + (this.hoverPwm() - 1000)) / Math.max(inp.cosTilt, 0.5);
    const us = clamp(1000 + out, c.throttleMin, c.throttleMax);
    const lo = Math.max(c.mincheck, 1000);
    this.throttleOut = clamp((us - lo) / (2000 - lo), 0, 1);
    this.valid = true;
  }
}

/** (DS13, Sam 11 Dec 2026: on a pad, ALT HOLD's height by the left stick, centred by its spring) The throttle channel [0, 1] a
 *  centred stick `c` [-1, 1] asks while ALT HOLD flies: let go (0), the hover throttle — the deadband's middle: the height held —;
 *  up, from the deadband's top to full — a climb up to its rate —; down, from its bottom to just over min_check (a throttle at zero
 *  is « low »: Betaflight then moves nothing). `hover01` the hover throttle [0, 1], `deadbandPct` alt_hold_deadband, `low01`
 *  min_check as the channel's [0, 1]. The channel is the controller's input, so Betaflight's own law reads it. */
export function altHoldStickThrottle(c: number, hover01: number, deadbandPct: number, low01: number): number {
  const k = clamp(c, -1, 1);
  const db = deadbandPct / 100;
  const lo = hover01 - db * hover01;
  const hi = hover01 + db * (1 - hover01);
  if (k > 0) return clamp(hi + k * (1 - hi), 0, 1);
  if (k < 0) return clamp(lo + k * (lo - (low01 + 0.01)), low01 + 0.01, 1);
  return hover01;
}
