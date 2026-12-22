// The flight controller assembled (PLAN-DRONE-SIM-AAA §4.2, DS1): Betaflight's modules, each ported to the bit (rates, rc,
// gyro, pid, mixer — their tests replay the firmware's own vectors), run in the firmware's order at its loop rate, and the
// simulated drone they fly. Pure; no clock but the sim's.
//
// One loop (core.c taskMainPidLoop at the PID rate, gyro and PID at the same rate: pid_process_denom 1):
//   due tasks first — an RX frame (taskUpdateRxMain: rc.onPacket = processRx's refresh rate + updateRcCommands, then the
//   arming's processRx, processRxModes, updateArmingStatus) and the attitude (TASK_ATTITUDE, 100 Hz);
//   then taskFiltering (the motors' DShot telemetry, gyroFiltering), subTaskRcCommand (processRcCommand), subTaskPidController,
//   subTaskMotorUpdate (mixTable → the ESCs' duty).
// The physics then steps one loop period with that duty (DroneSim.step): the gyro of the next loop reads the rates it led to.
//
// The gyro the controller reads is given by its owner (DroneSim, DroneFlight: the chip's noise and the frame's vibration,
// sensors.ts), else the true rates. Declared, not modelled here: the estimator (imu.ts),
// the failsafe's stages while armed (arming.ts), the DShot telemetry's own latency (the rotor speeds are read at the loop).

import type { Airframe } from "../airframe";
import { AltHold, type AltHoldConfig, ALTHOLD_TASK_HZ, defaultAltHoldConfig } from "./althold";
import { defaultEnv, escSense, hoverDuty, type SimEnv, type SimState, newSimState, stepDynamics } from "../dynamics";
import { GyroSensor } from "../sensors";
import { Arming, type ArmingConfig, defaultArmingConfig, noSwitches, type Switches } from "./arming";
import { defaultGyroConfig, Gyro, type GyroConfig } from "./gyro";
import { type Attitude, attitudeOf, newAttitude } from "./imu";
import { defaultMixerConfig, dutyOf, dutyOf3d, Mixer, type MixerConfig } from "./mixer";
import { defaultPidProfile, PidController, type PidProfile } from "./pid";
import { defaultRatesProfile, type RatesProfile } from "./rates";
import { defaultFeedforwardConfig, defaultRxConfig, type FeedforwardConfig, RcProcessor, type RxConfig } from "./rc";

/** Everything the flight controller is configured with: Betaflight's defaults unless a preset says otherwise. */
export interface FcConfig {
  /** the PID loop's period [µs]: 1000, 500, 250, 125 for 1, 2, 4, 8 kHz (Q4, Sam 10 Dec: 8 kHz by default as a modern
   *  flight controller runs, 4 kHz the lighter setting; the response depends on it — docs/analyse-drone-sim/BANC-SITL-DS1) */
  looptimeUs: number;
  /** the radio's frame period [µs] (4000: a 250 Hz link) */
  rxPeriodUs: number;
  rates: RatesProfile;
  pid: PidProfile;
  mixer: MixerConfig;
  gyro: GyroConfig;
  rx: RxConfig;
  feedforward: FeedforwardConfig;
  arming: ArmingConfig;
  /** (DS13) the altitude hold's */
  altHold: AltHoldConfig;
}

export function defaultFcConfig(): FcConfig {
  return {
    looptimeUs: 125,
    rxPeriodUs: 4000,
    rates: defaultRatesProfile(),
    pid: defaultPidProfile(),
    mixer: defaultMixerConfig(),
    gyro: defaultGyroConfig(),
    rx: defaultRxConfig(),
    feedforward: defaultFeedforwardConfig(),
    arming: defaultArmingConfig(),
    altHold: defaultAltHoldConfig(),
  };
}

/** The crash flip's rate limit the game flies with [×10 °/s] — Betaflight's own value in its race-pro build (mixer_init.c,
 *  USE_RACE_PRO; 0, its attenuators off, elsewhere). A key is a stick held full: at 0 a held stick spins the drone over and
 *  over (11 000 °/s, DS4's probe), at 30 its power fades as it turns past 150 °/s and is cut once it is over. */
export const GAME_CRASHFLIP_RATE = 30;

/** The flight controller the game flies: Betaflight's defaults, its crash flip's attenuators on (GAME_CRASHFLIP_RATE). */
export function gameFcConfig(): FcConfig {
  const c = defaultFcConfig();
  c.mixer.crashflipRate = GAME_CRASHFLIP_RATE;
  return c;
}

/** The pilot's radio: four sticks normalised [-1, 1] (roll right, pitch forward, yaw right, throttle up +), the switches, the
 *  link. */
export interface Radio {
  roll: number;
  pitch: number;
  yaw: number;
  throttle: number;
  switches: Switches;
  /** the link is up (false: frames lost) */
  link: boolean;
}

export function idleRadio(): Radio {
  return { roll: 0, pitch: 0, yaw: 0, throttle: -1, switches: noSwitches(), link: true };
}

const ATTITUDE_PERIOD_US = 10_000;
const ALTHOLD_PERIOD_US = 1e6 / ALTHOLD_TASK_HZ;

/** (DS13) The altitude the controller is given by its owner (a barometer fused with the accelerometer — drone/altitude.ts): its
 *  estimate [cm], vertical speed [cm/s] and acceleration [cm/s²], up +. */
export interface AltitudeSample {
  altCm: number;
  velCmS: number;
  accCmS2: number;
}
const DEG = 180 / Math.PI;

/** Betaflight's flight controller for one quad. */
export class FlightController {
  readonly config: FcConfig;
  readonly rc: RcProcessor;
  readonly gyro: Gyro;
  readonly pid: PidController;
  readonly mixer: Mixer;
  readonly arming: Arming;
  /** (DS13) its altitude hold, and the altitude its owner gives it each loop (null: no barometer — ALT HOLD unavailable) */
  readonly altHold: AltHold;
  altitude: AltitudeSample | null = null;
  readonly attitude: Attitude = newAttitude();
  /** the ESCs' duty after the last loop [0, 1] */
  readonly duty = new Float64Array(4);
  /** the ESCs' sense the last loop asked: reversed — the crash flip's (DShot's reversed direction), or 3D's lower range */
  reversed = false;
  /** the controller's clock [µs] (an integer: the loop's period added each loop) */
  timeUs = 0;
  loops = 0;

  private nextRxUs = 0;
  private nextAttitudeUs = 0;
  private nextAltUs = 0;
  private readonly rates = new Float64Array(3);
  private readonly att = new Int32Array(2);
  private readonly modes = { angle: false, horizon: false, acroTrainer: false, launchControl: false };

  constructor(config: FcConfig = defaultFcConfig()) {
    this.config = config;
    const lt = config.looptimeUs;
    this.rc = new RcProcessor(config.rates, config.rx, config.feedforward, lt);
    this.gyro = new Gyro(config.gyro, lt);
    this.pid = new PidController(config.pid, lt);
    this.mixer = new Mixer(config.mixer, lt);
    this.arming = new Arming(config.arming);
    this.altHold = new AltHold(config.altHold);
    this.mixer.onDynLpf = (t) => {
      this.gyro.dynLpfGyroUpdate(t);
      this.pid.dynLpfDTermUpdate(t);
    };
  }

  /**
   * (DS6) A setting changed in flight, as Betaflight takes it: new rates and throttle curve (its rate profile changed —
   * initRcProcessing, at the next packet), or new gains (pidInitConfig — its OSD's, MSP's and adjustments' path: the filters and
   * the integrators kept). Their configuration's part replaced by `c`'s.
   */
  retune(part: "rates" | "gains", c: FcConfig): void {
    if (part === "rates") {
      this.config.rates = c.rates;
      this.rc.setRates(c.rates);
    } else {
      this.config.pid = c.pid;
      this.pid.setGains(c.pid);
    }
  }

  /** FEATURE_3D on the flight controller (Betaflight's `feature 3D`, taken at its reboot: here only disarmed — false when armed,
   *  nothing changed). Its throttle's middle is then no thrust, its lower half the motors reversed (mixer.ts). */
  setFeature3d(on: boolean): boolean {
    if (this.mixer.feature3d === on) return true;
    if (this.arming.armed) return false;
    this.mixer.set3d(on);
    this.rc.feature3d = on;
    this.arming.feature3d = on;
    return true;
  }

  get feature3d(): boolean {
    return this.mixer.feature3d;
  }

  /** One PID loop over the drone's state (read only: its rates, attitude, rotors); the duty is left in `duty`. `gyroDps`: the
   *  gyro as its chip reads it (sensors.ts) — absent, the true rates. */
  loop(s: SimState, radio: Radio, gyroDps?: ArrayLike<number>): Float64Array {
    const t = this.timeUs;
    if (t >= this.nextAttitudeUs) {
      attitudeOf(s.q, this.attitude);
      this.nextAttitudeUs += ATTITUDE_PERIOD_US;
    }
    if (t >= this.nextRxUs) {
      if (radio.link) this.rc.onPacket(t, radio.roll, radio.pitch, radio.yaw, radio.throttle);
      this.arming.onRx(
        {
          timeUs: t,
          receiving: radio.link,
          throttle: radio.throttle,
          switches: radio.switches,
          cosTilt: this.attitude.cosTilt,
          altitudeAvailable: this.altitude !== null,
        },
        this.pid,
      );
      this.nextRxUs += this.config.rxPeriodUs;
    }
    const a = this.arming;
    // taskFiltering: the motors' telemetry, the gyro
    this.gyro.updateMotors(s.rotor);
    if (gyroDps) this.gyro.step(gyroDps);
    else {
      this.rates[0] = s.w[0]! * DEG;
      this.rates[1] = s.w[1]! * DEG;
      this.rates[2] = s.w[2]! * DEG;
      this.gyro.step(this.rates);
    }
    // subTaskRcCommand
    this.rc.process(a.horizonMode);
    // (DS13) TASK_ALTHOLD, 100 Hz: the altitude hold's throttle
    if (t >= this.nextAltUs) {
      const h = this.altitude;
      this.altHold.update(a.altHoldMode && h !== null, {
        rcThrottle: this.rc.rcCommand[3]!,
        // (3D: the middle's « low » is no hold's descent — the game's choice, mixer.ts endpoints3d)
        throttleLow: a.throttleIsLow && !a.feature3d,
        altCm: h?.altCm ?? 0,
        velCmS: h?.velCmS ?? 0,
        accCmS2: h?.accCmS2 ?? 0,
        cosTilt: this.attitude.cosTilt,
        dtS: ALTHOLD_PERIOD_US * 1e-6,
      });
      this.nextAltUs += ALTHOLD_PERIOD_US;
    }
    // subTaskPidController
    this.att[0] = this.attitude.roll;
    this.att[1] = this.attitude.pitch;
    this.modes.angle = a.angleMode;
    this.modes.horizon = a.horizonMode;
    this.modes.acroTrainer = a.acroTrainer;
    this.modes.launchControl = a.launchControlActive;
    const pid = this.pid.step({
      setpoint: this.rc.setpoint,
      feedforward: this.rc.feedforward,
      rcDeflection: this.rc.rcDeflection,
      maxRcRate: this.rc.maxRcRate,
      gyro: this.gyro.gyroADCf,
      attitude: this.att,
      modes: this.modes,
    });
    // subTaskMotorUpdate
    const motor = this.mixer.step(
      {
        pid,
        rcThrottle: this.rc.rcCommand[3]!,
        armed: a.armed,
        airmode: this.config.arming.airmode,
        launchControl: a.launchControlActive,
        launchControlPitchOnly: this.config.pid.launchControlMode === "pitchonly",
        crashFlip: a.crashFlip,
        rcDeflection: this.rc.rcDeflection,
        gyro: this.gyro.gyroADCf,
        cosTilt: this.attitude.cosTilt,
        minMotorHz: this.gyro.minMotorHz,
        throttleRaised: a.throttleRaised,
        timeUs: t,
        autopilotThrottle: a.altHoldMode && this.altHold.valid ? this.altHold.throttleOut : null,
      },
      this.pid,
    );
    if (this.mixer.feature3d) {
      // (DShot 3D: the four in the same range — the mixer's sense —, a stopped one in none)
      this.reversed = this.mixer.mixSign < 0;
      for (let m = 0; m < 4; m++) this.duty[m] = Math.abs(dutyOf3d(motor[m]!));
    } else {
      this.reversed = a.crashFlip;
      for (let m = 0; m < 4; m++) this.duty[m] = dutyOf(motor[m]!);
    }
    this.timeUs = t + this.config.looptimeUs;
    this.loops++;
    return this.duty;
  }
}

/** A flown drone: its physics and its flight controller, stepped together at the loop's rate. */
export class DroneSim {
  readonly af: Airframe;
  readonly env: SimEnv;
  readonly state: SimState;
  readonly fc: FlightController;
  readonly dt: number;
  /** the gyro as its chip and frame make it (null: the true rates — the SITL bench's, a noiseless test's) */
  readonly sensor: GyroSensor | null;

  constructor(af: Airframe, config: FcConfig = defaultFcConfig(), env: SimEnv = defaultEnv(), sensors = true, seed = 1) {
    this.af = af;
    this.env = env;
    this.state = newSimState(af);
    this.fc = new FlightController(config);
    this.dt = config.looptimeUs * 1e-6;
    this.sensor = sensors ? new GyroSensor(af.imu, 1e6 / config.looptimeUs, seed) : null;
  }

  /** One loop: the controller reads the drone, the drone flies the loop's period. */
  step(radio: Radio): void {
    const g = this.sensor ? this.sensor.sample(this.state, this.dt) : undefined;
    const duty = this.fc.loop(this.state, radio, g);
    // the ESCs' direction: the crash flip's or 3D's, the rotors braked to a stop before they turn the other way (dynamics.ts)
    stepDynamics(this.af, this.state, escSense(this.state, this.fc.reversed, duty), this.env, this.dt);
  }

  /** `seconds` of flight with this radio (a whole number of loops). */
  run(seconds: number, radio: Radio): void {
    const n = Math.round(seconds / this.dt);
    for (let i = 0; i < n; i++) this.step(radio);
  }
}

/**
 * (DS13) An airframe's hover throttle as ALT HOLD reads it (ap_hover_throttle [µs]): the mixer's throttle that gives its motors the
 * duty of a still hover (dynamics.ts hoverDuty) at a pack of `cellV` volts per cell, found by bisection through Betaflight's own
 * mixer (no PID, level), in the throttle channel's µs (1000 + 1000 × the throttle): Betaflight reads the same value as the centre of
 * the stick's deadband (the channel's) and as its output's base — the channel's units keep a stick held at the real hover inside the
 * deadband (the output's, 1272 µs for the 5″, put it under: a slow descent asked, 11 Dec 2026), the integral takes the output's
 * few µs. Betaflight leaves it to the pilot (1275 µs by default, « set it to your quad's hover »): the game sets it for each
 * airframe as its builder would — a centred stick (the Flypad, a pad's stick) engaged ALT HOLD at half throttle and climbed on.
 */
export function hoverPwmOf(af: Airframe, config: FcConfig, env: SimEnv = defaultEnv(), cellV = 3.8): number {
  const target = hoverDuty(af, env, cellV * af.battery.cells).duty;
  const pid = [0, 1, 2].map(() => ({ P: 0, I: 0, D: 0, F: 0, Sum: 0 }));
  const dutyAt = (t: number) => {
    const m = new Mixer(config.mixer, config.looptimeUs);
    const out = m.step(
      {
        pid,
        rcThrottle: t,
        armed: true,
        airmode: config.arming.airmode,
        launchControl: false,
        launchControlPitchOnly: false,
        crashFlip: false,
        rcDeflection: [0, 0, 0],
        gyro: [0, 0, 0],
        cosTilt: 1,
        minMotorHz: 1e6,
        throttleRaised: true,
        timeUs: 0,
        autopilotThrottle: t,
      },
      null,
    );
    return dutyOf(out[0]!);
  };
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (dutyAt(mid) < target) lo = mid;
    else hi = mid;
  }
  return Math.round(1000 + ((lo + hi) / 2) * 1000);
}
