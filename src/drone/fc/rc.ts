// The flown drone's stick processing, faithful to Betaflight (PLAN-DRONE-SIM-AAA §4.1, §4.2, DS1, DS-S2): fc/rc.c of master
// e1187fde5 — the link's rate measured and smoothed, the sticks' deadbands and the yaw's sign, the throttle curve, the rates
// (rates.ts), the RC smoothing (PT3s whose cutoff follows the link's rate), the feedforward (setpoint speed, its boost, the
// jitter attenuator, the duplicate-packet interpolation, the max-rate limit, yaw hold, the averaging) — written from the source
// in float32 (f32.ts).
//
// The game's « radio link »: one packet per rendered frame (§4.2: the input is read at the image's time, no latency added),
// timed by the simulation's clock; Betaflight measures its rate and adapts its smoothing as it does for a real receiver. The
// protocol is CRSF by default (ExpressLRS, the commonest link): feedforward interpolation is then off, as Betaflight sets it.
//
// The call order is Betaflight's main loop's: per packet `onPacket` (processRx → updateRcRefreshRate, then updateRcCommands),
// per PID loop `process` (processRcCommand). Bit-exact with the source: tests/dronesim-rc.test.ts.

import { clampf, f } from "./f32";
import { type Pt1, type Pt3, pt1, pt1Apply, pt3, pt3Apply, pt3Gain } from "./filters";
import { applyRates, lookupThrottle, type RatesProfile, throttleTable } from "./rates";

/** The receiver's and the sticks' settings (rxConfig, rcControlsConfig), Betaflight's numbers. */
export interface RxConfig {
  rcSmoothing: boolean;
  rcSmoothingAutoFactorRpy: number;
  rcSmoothingAutoFactorThrottle: number;
  rcSmoothingSetpointCutoff: number;
  rcSmoothingThrottleCutoff: number;
  /** [µs] */
  midrc: number;
  mincheck: number;
  deadband: number;
  yawDeadband: number;
  yawControlReversed: boolean;
  /** the link is CRSF (ExpressLRS, Crossfire): feedforward interpolation off */
  crsf: boolean;
}

export function defaultRxConfig(): RxConfig {
  return {
    rcSmoothing: true,
    rcSmoothingAutoFactorRpy: 30,
    rcSmoothingAutoFactorThrottle: 30,
    rcSmoothingSetpointCutoff: 0,
    rcSmoothingThrottleCutoff: 0,
    midrc: 1500,
    mincheck: 1050,
    deadband: 0,
    yawDeadband: 0,
    yawControlReversed: false,
    crsf: true,
  };
}

export type FeedforwardAveraging = "off" | "2_point" | "3_point" | "4_point";

/** The feedforward's settings (from the PID profile). */
export interface FeedforwardConfig {
  transition: number;
  averaging: FeedforwardAveraging;
  smoothFactor: number;
  jitterFactor: number;
  boost: number;
  maxRateLimit: number;
  yawHoldGain: number;
  yawHoldTime: number;
}

export function defaultFeedforwardConfig(): FeedforwardConfig {
  return {
    transition: 0,
    averaging: "2_point",
    smoothFactor: 65,
    jitterFactor: 7,
    boost: 15,
    maxRateLimit: 90,
    yawHoldGain: 15,
    yawHoldTime: 100,
  };
}

const RX_INTERVAL_MIN_US = 800;
const RX_INTERVAL_MAX_US = 65500;
const AVERAGING: Record<FeedforwardAveraging, number> = { off: 0, "2_point": 1, "3_point": 2, "4_point": 3 };
const rcUsToNorm = (us: number) => f(f(f(us - 1500) * 2) / 1000);
const rcUsSpanToNorm = (us: number) => f(f(f(us) * 2) / 1000);
const pt1GainFromDelay = (delay: number, dT: number) => (delay <= 0 ? 1 : f(f(dT) / f(f(dT) + f(delay))));

/** quickMedianFilter7 on integers */
function median7(v: Int32Array): number {
  const p = Array.from(v);
  const s = (a: number, b: number) => {
    if (p[a]! > p[b]!) {
      const t = p[a]!;
      p[a] = p[b]!;
      p[b] = t;
    }
  };
  s(0, 5), s(0, 3), s(1, 6), s(2, 4), s(0, 1), s(3, 5), s(2, 6), s(2, 3), s(3, 6), s(4, 5), s(1, 4), s(1, 3), s(3, 4);
  return p[3]!;
}

/** Betaflight's stick processing for one drone. */
export class RcProcessor {
  /** rcCommand: roll, pitch, yaw [-1, 1], throttle [0, 1] after the curve */
  readonly rcCommand = new Float64Array(4);
  /** the setpoints the PID reads [°/s] (getSetpointRate), the feedforward (getFeedforward), the deflections (getRcDeflection) */
  readonly setpoint = new Float64Array(3);
  readonly feedforward = new Float64Array(3);
  readonly rcDeflection = new Float64Array(3);
  readonly rcDeflectionAbs = new Float64Array(3);
  /** each axis's full-stick rate (maxRcRate) */
  readonly maxRcRate = new Float64Array(3);
  readonly rawSetpoint = new Float64Array(3);
  maxRcDeflectionAbs = 0;
  smoothedRxRateHz = 100;
  /** the throttle stick [0, 1] before the curve, and its raw channel */
  throttleStick = 0;
  /** FEATURE_3D (the flight controller's setFeature3d): the throttle read over the channel's whole travel, not from min_check */
  feature3d = false;
  readonly channels = new Float64Array(4);

  private readonly rx: RxConfig;
  private readonly ff: FeedforwardConfig;
  /** the rates flown (its rate profile: setRates's): read by DSIM-6 — never written but by setRates */
  private rates: RatesProfile;
  private table: Float32Array;
  private readonly dT: number;
  private isRxDataNew = false;
  private cutoffsPending = true;
  private currentRxIntervalUs = 0;
  private currentRxRateHz = 0;
  private isRxRateValid = false;
  private lastRxTimeUs = 0;
  private readonly intervals = new Int32Array(7);
  private intervalIndex = 0;
  private validCount = 0;
  private outlierCount = 0;
  private prevOutlierSign = 0;
  // RC smoothing (rcSmoothingData): PT3s whose gains start at 0 until the first cutoff update
  private readonly smSetpoint: Pt3[] = [0, 1, 2, 3].map(() => pt3(0));
  private readonly smFeedforward: Pt3[] = [0, 1, 2].map(() => pt3(0));
  private readonly smDeflection: Pt3[] = [0, 1].map(() => pt3(0));
  private readonly autoSp: number;
  private readonly autoThr: number;
  private readonly rxDataToSmooth = new Float64Array(4);
  private readonly deflSmoothed = new Float64Array(3);
  // feedforward (feedforwardData)
  private readonly ffSpeed: Pt1[] = [0, 1, 2].map(() => pt1(0));
  private readonly ffDelta: Pt1[] = [0, 1, 2].map(() => pt1(0));
  private readonly prevRcCommand = new Float64Array(3);
  private readonly prevSetpoint = new Float64Array(3);
  private readonly prevRxInterval = new Float64Array(3);
  private readonly prevDuplicate = [false, false, false];
  private readonly prevSpeed = new Float64Array(3);
  private readonly prevSpeedDelta = new Float64Array(3);
  private readonly prevDeltaAbs = new Float64Array(3);
  private readonly ffRaw = new Float64Array(3);
  private readonly ffYawHold: Pt1 = pt1(0);
  private readonly avgWindow: number;
  private readonly avgBuf: Float64Array[];
  private readonly avgSum = new Float64Array(3);
  private readonly avgIndex = new Int32Array(3);
  private readonly avgPrimed = [false, false, false];
  private readonly ffSmoothTau: number;
  private readonly ffJitterInv: number;
  private readonly ffBoost: number;
  private readonly ffTransition: number;
  private readonly ffTransitionInv: number;
  private readonly ffYawHoldTime: number;
  private readonly ffYawHoldGain: number;

  constructor(rates: RatesProfile, rx: RxConfig, ff: FeedforwardConfig, looptimeUs: number) {
    this.rx = rx;
    this.ff = ff;
    this.rates = rates;
    this.table = throttleTable(rates.thrMid, rates.thrExpo, rates.thrHover);
    this.dT = f(looptimeUs * f(1e-6));
    this.autoSp = f(f(1.5) / f(1 + f(rx.rcSmoothingAutoFactorRpy / 10)));
    this.autoThr = f(f(1.5) / f(1 + f(rx.rcSmoothingAutoFactorThrottle / 10)));
    // pidInitConfig's feedforward runtime
    this.ffTransition = f(ff.transition / 100);
    this.ffTransitionInv = ff.transition === 0 ? 0 : f(100 / ff.transition);
    const scaled = f(f(0.01) * ff.smoothFactor);
    const rxDt = f(1 / 250);
    this.ffSmoothTau = f(f(rxDt * scaled) / f(1 - scaled));
    this.ffJitterInv = f(1 / rcUsSpanToNorm(f(1 + ff.jitterFactor)));
    this.ffBoost = f(f(0.001) * ff.boost);
    this.ffYawHoldTime = f(f(0.001) * ff.yawHoldTime);
    let gain = ff.yawHoldGain;
    if (ff.yawHoldTime < 100) gain = f(gain * f(f(150) / f(ff.yawHoldTime + 50)));
    this.ffYawHoldGain = f(gain);
    this.avgWindow = AVERAGING[ff.averaging] + 1;
    this.avgBuf = [0, 1, 2].map(() => new Float64Array(this.avgWindow));
    this.setRates(rates);
  }

  /** The rate profile it flies (DSIM-6 reads it: the rates set are those flown). */
  get flownRates(): RatesProfile {
    return this.rates;
  }

  /** New rates or throttle curve (initRcProcessing's part): taken at the next packet, as Betaflight's profile change. */
  setRates(rates: RatesProfile): void {
    this.rates = rates;
    this.table = throttleTable(rates.thrMid, rates.thrExpo, rates.thrHover);
    rates.axes.forEach((ax, a) => {
      this.maxRcRate[a] = applyRates(rates.type, ax, 1, rates.quickRcExpo);
    });
  }

  /**
   * A packet from the radio at `timeUs` (the sim's clock): the four sticks as Betaflight's channels normalise them, [-1, 1]
   * (roll right, pitch forward, yaw right, throttle up are +). processRx's refresh-rate update, then updateRcCommands.
   */
  onPacket(timeUs: number, roll: number, pitch: number, yaw: number, throttle: number): void {
    const ch = this.channels;
    ch[0] = f(Number.isFinite(roll) ? roll : 0);
    ch[1] = f(Number.isFinite(pitch) ? pitch : 0);
    ch[2] = f(Number.isFinite(yaw) ? yaw : 0);
    ch[3] = f(Number.isFinite(throttle) ? throttle : -1);
    // updateRcRefreshRate (receiving)
    let delta = 0;
    if (this.lastRxTimeUs) delta = timeUs - this.lastRxTimeUs;
    this.lastRxTimeUs = timeUs;
    this.currentRxIntervalUs = Math.max(RX_INTERVAL_MIN_US, Math.min(RX_INTERVAL_MAX_US, delta));
    this.currentRxRateHz = f(f(1e6) / this.currentRxIntervalUs);
    this.isRxRateValid = delta === this.currentRxIntervalUs;
    // updateRcCommands
    const mid = rcUsToNorm(this.rx.midrc);
    for (let a = 0; a < 3; a++) {
      let rc = clampf(f(ch[a]! - mid), -1, 1);
      let db: number;
      if (a < 2) db = rcUsSpanToNorm(this.rx.deadband);
      else {
        db = rcUsSpanToNorm(this.rx.yawDeadband);
        rc = f(rc * -(this.rx.yawControlReversed ? -1 : 1));
      }
      const v = Math.abs(rc) < db ? 0 : rc >= 0 ? f(rc - db) : f(rc + db);
      this.rcCommand[a] = f(v / f(1 - db));
    }
    // (FEATURE_3D: the channel's whole travel, its middle the mixer's no thrust — mixer.ts endpoints3d)
    const mincheck = this.feature3d ? -1 : rcUsToNorm(this.rx.mincheck);
    const thr = this.feature3d ? f(f(clampf(ch[3]!, -1, 1) + 1) / 2) : f(f(clampf(ch[3]!, mincheck, 1) - mincheck) / f(1 - mincheck));
    this.throttleStick = thr;
    this.rcCommand[3] = lookupThrottle(this.table, thr);
    this.isRxDataNew = true;
  }

  /** shouldUpdateSmoothing (the link's rate: median of 7, smoothed, outliers counted) */
  private shouldUpdateSmoothing(): boolean {
    if (!this.isRxRateValid) {
      this.validCount = 0;
      this.outlierCount = 0;
      return false;
    }
    // medianRxRateHz
    if (this.intervals[this.intervalIndex] === 0) this.intervals.fill(this.currentRxIntervalUs);
    this.intervals[this.intervalIndex] = this.currentRxIntervalUs;
    this.intervalIndex = (this.intervalIndex + 1) % 7;
    const rate = f(f(1e6) / median7(this.intervals));
    const delta = f(rate - this.smoothedRxRateHz);
    const outlier = Math.abs(delta) > f(this.smoothedRxRateHz * f(0.2));
    if (outlier) {
      const sign = delta < 0 ? -1 : 1;
      if (this.outlierCount === 0) {
        this.prevOutlierSign = sign;
        this.outlierCount++;
      } else if (sign !== this.prevOutlierSign) {
        this.outlierCount = 0;
        this.prevOutlierSign = sign;
      } else this.outlierCount++;
      this.validCount = 0;
    } else {
      this.smoothedRxRateHz = f(this.smoothedRxRateHz + f(f(0.1) * delta));
      this.validCount++;
      this.outlierCount = 0;
    }
    if (this.validCount >= 3) {
      this.validCount = 0;
      return true;
    }
    if (this.outlierCount >= 3) {
      this.smoothedRxRateHz = rate;
      this.outlierCount = 0;
    }
    return false;
  }

  /** processRcCommand, once per PID loop. `horizon`: Horizon mode (its deflections are smoothed). */
  process(horizon: boolean): void {
    if (this.isRxDataNew) {
      const update = this.shouldUpdateSmoothing() || this.cutoffsPending;
      this.cutoffsPending = false;
      if (update) {
        // updateFeedforwardFilters
        const k = pt1GainFromDelay(this.ffSmoothTau, f(1 / this.smoothedRxRateHz));
        for (let a = 0; a < 3; a++) {
          this.ffSpeed[a]!.k = k;
          this.ffDelta[a]!.k = k;
        }
        if (this.rx.rcSmoothing) this.setSmoothingCutoffs();
      }
      this.maxRcDeflectionAbs = 0;
      for (let a = 0; a < 3; a++) {
        const cmd = f(this.rcCommand[a]!);
        this.rcDeflection[a] = cmd;
        const abs = Math.abs(cmd);
        this.rcDeflectionAbs[a] = abs;
        this.maxRcDeflectionAbs = Math.max(this.maxRcDeflectionAbs, abs);
        const ax = this.rates.axes[a]!;
        const angleRate = applyRates(this.rates.type, ax, cmd, this.rates.quickRcExpo);
        const lim = this.rates.rateLimit[a]!;
        this.rawSetpoint[a] = clampf(angleRate, f(-1 * lim), f(1 * lim));
        this.calculateFeedforward(a);
      }
    }
    // processRcSmoothingFilter
    if (this.isRxDataNew) for (let i = 0; i < 4; i++) this.rxDataToSmooth[i] = i === 3 ? this.rcCommand[3]! : this.rawSetpoint[i]!;
    if (this.rx.rcSmoothing) {
      for (let i = 0; i < 4; i++) {
        const v = pt3Apply(this.smSetpoint[i]!, this.rxDataToSmooth[i]!);
        if (i === 3) this.rcCommand[3] = v;
        else this.setpoint[i] = v;
      }
      for (let a = 0; a < 3; a++) {
        this.feedforward[a] = pt3Apply(this.smFeedforward[a]!, this.ffRaw[a]!);
        this.deflSmoothed[a] = horizon && a < 2 ? pt3Apply(this.smDeflection[a]!, this.rcDeflection[a]!) : this.rcDeflection[a]!;
      }
    } else {
      for (let a = 0; a < 3; a++) {
        this.setpoint[a] = this.rawSetpoint[a]!;
        this.feedforward[a] = this.ffRaw[a]!;
        this.deflSmoothed[a] = this.rcDeflection[a]!;
      }
    }
    this.isRxDataNew = false;
  }

  /** getRcDeflection: smoothed when RC smoothing is on */
  deflection(a: number): number {
    return this.rx.rcSmoothing ? this.deflSmoothed[a]! : this.rcDeflection[a]!;
  }

  /** rcSmoothingSetFilterCutoffs */
  private setSmoothingCutoffs(): void {
    const min = f(15);
    // the cutoffs are uint16_t in rcSmoothingFilter_t: the float is truncated (37.5 Hz → 37 Hz)
    const sp = Math.trunc(
      this.rx.rcSmoothingSetpointCutoff === 0 ? Math.max(min, f(this.smoothedRxRateHz * this.autoSp)) : this.rx.rcSmoothingSetpointCutoff,
    );
    const th = Math.trunc(
      this.rx.rcSmoothingThrottleCutoff === 0 ? Math.max(min, f(this.smoothedRxRateHz * this.autoThr)) : this.rx.rcSmoothingThrottleCutoff,
    );
    const kSp = pt3Gain(sp, this.dT);
    const kTh = pt3Gain(th, this.dT);
    for (let i = 0; i < 3; i++) {
      this.smSetpoint[i]!.k = kSp;
      this.smFeedforward[i]!.k = kSp;
    }
    this.smSetpoint[3]!.k = kTh;
    for (let i = 0; i < 2; i++) this.smDeflection[i]!.k = kSp;
  }

  /** calculateFeedforward */
  private calculateFeedforward(axis: number): void {
    const rxInterval = f(this.currentRxIntervalUs * f(1e-6));
    const cmd = f(this.rcCommand[axis]!);
    const cmdDelta = f(cmd - this.prevRcCommand[axis]!);
    let cmdDeltaAbs = Math.abs(cmdDelta);
    const isDuplicate = cmdDeltaAbs === 0;
    const sp = this.rawSetpoint[axis]!;
    const spDelta = f(sp - this.prevSetpoint[axis]!);
    this.prevRcCommand[axis] = cmd;
    this.prevSetpoint[axis] = sp;
    let rxRate = this.currentRxRateHz;
    let speed = 0;
    if (!this.rx.crsf) {
      const prevInterval = this.prevRxInterval[axis]!;
      if (!isDuplicate) {
        if (this.prevDuplicate[axis]) rxRate = f(1 / f(rxInterval + prevInterval));
        speed = f(spDelta * rxRate);
      } else if (!this.prevDuplicate[axis]) {
        if (Math.abs(sp) < f(f(0.9) * this.maxRcRate[axis]!)) {
          speed = f(this.prevSpeed[axis]! + this.prevSpeedDelta[axis]!);
          cmdDeltaAbs = this.prevDeltaAbs[axis]!;
        }
      } else {
        speed = 0;
        this.prevSpeed[axis] = 0;
      }
      this.prevRxInterval[axis] = rxInterval;
    } else speed = f(spDelta * this.currentRxRateHz);
    this.prevDuplicate[axis] = isDuplicate;
    let jitter = f(f(f(f(cmdDeltaAbs + this.prevDeltaAbs[axis]!) * f(0.5)) + rcUsSpanToNorm(1)) * this.ffJitterInv);
    jitter = Math.min(jitter, 1);
    this.prevDeltaAbs[axis] = cmdDeltaAbs;
    speed = pt1Apply(this.ffSpeed[axis]!, speed);
    let speedDelta = f(speed - this.prevSpeed[axis]!);
    this.prevSpeed[axis] = speed;
    speedDelta = pt1Apply(this.ffDelta[axis]!, speedDelta);
    this.prevSpeedDelta[axis] = speedDelta;
    const boost = f(f(speedDelta * rxRate) * this.ffBoost);
    let ff = speed;
    if (axis < 2) {
      ff = f(ff + boost);
      ff = f(ff * jitter);
      if (this.ff.maxRateLimit && f(ff * sp) > 0) {
        const limit = f(f(this.maxRcRate[axis]! - Math.abs(sp)) * this.ff.maxRateLimit);
        ff = limit > 0 ? clampf(ff, -limit, limit) : 0;
      }
    } else {
      ff = f(ff * jitter);
      this.ffYawHold.k = pt1GainFromDelay(this.ffYawHoldTime, rxInterval);
      const lpf = pt1Apply(this.ffYawHold, sp);
      ff = f(ff + f(this.ffYawHoldGain * f(sp - lpf)));
    }
    if (this.ffTransition !== 0 && this.rcDeflectionAbs[axis]! < this.ffTransition)
      ff = f(ff * f(this.rcDeflectionAbs[axis]! * this.ffTransitionInv));
    if (this.avgWindow > 1) {
      // laggedMovingAverageUpdate
      const buf = this.avgBuf[axis]!;
      const idx = this.avgIndex[axis]!;
      this.avgSum[axis] = f(this.avgSum[axis]! - buf[idx]!);
      buf[idx] = ff;
      this.avgSum[axis] = f(this.avgSum[axis]! + ff);
      let next = idx + 1;
      if (next === this.avgWindow) {
        next = 0;
        this.avgPrimed[axis] = true;
      }
      this.avgIndex[axis] = next;
      const denom = this.avgPrimed[axis] ? this.avgWindow : next;
      ff = f(this.avgSum[axis]! / denom);
    }
    this.ffRaw[axis] = ff;
  }
}
