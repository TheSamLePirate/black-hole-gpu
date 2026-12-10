// DS1's validation bench (PLAN-DRONE-SIM-AAA §4.2, DS-S16): the same 5-inch physics (src/drone, DS0) flown by Betaflight's own
// firmware — its SITL build, outside this repository (GPL: never linked, only spoken to over UDP) — and by our TypeScript port
// of it, through the same stick sequence; their traces compared.
//
//   bun scripts/drone-sitl-bench.ts --sitl <SITL binary> --dir <its run directory, eeprom.bin configured> [--out trace.json]
//
// The SITL is built with ENABLE_SIMULATOR_GYROPID_SYNC (one PID loop per physics packet: lockstep, its clock driven by the
// packets' timestamps) and configured once by its CLI: aux 0 0 0 1700 2100 0 0 (arm on AUX1), aux 1 1 1 1700 2100 0 0 (Angle
// on AUX2). Its defaults otherwise — PID loop 1 kHz, PWM motors (so no RPM filter, no dynamic idle): our controller runs the
// same (looptime 1000 µs, RPM filter off).
//
// The SITL's packets (platform/SIMULATOR/target/SITL/target.h, sitl.c): the physics to it on UDP 9003 — fdm_packet, 18 doubles:
// timestamp [s], the gyro in the IMU's FRD frame [rad/s], the specific force FRD [m/s²], the attitude as Gazebo's plugin gives
// it (w, x, −y, −z of body FLU → ENU: sitl_attitude.h turns it into body → NWU), velocity, position, pressure; the radio on
// 9004 — rc_packet: a double and 16 uint16 [µs] (AETR1234); the motors back on 9002 — servo_packet: 4 float32 [0, 1],
// (PWM − 1000)/1000. One loop: the physics' state sent, the SITL's PID loop runs once and answers its motors, the physics
// steps 1 ms in four steps of 250 µs. Our controller: the same, fc.loop then the same four steps.

import { defaultEnv, newSimState, type SimState, stepDynamics } from "../src/drone/dynamics";
import { defaultFcConfig, FlightController, idleRadio, type Radio } from "../src/drone/fc/controller";
import { FPV5_FREESTYLE as af } from "../src/drone/presets";

const arg = (k: string, d?: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1]! : d;
};
const SITL = arg("--sitl");
const DIR = arg("--dir");
const OUT = arg("--out", "drone-sitl-trace.json")!;
/** our controller's configuration changes, as JSON merged into defaultFcConfig() (to match a SITL configured by its CLI) */
const OURS = JSON.parse(arg("--ours", "{}")!);
/** poll the SITL's debug[] by MSP (its TCP port 5761) every few loops: what its debug_mode shows, over the flight */
const MSP_DEBUG = process.argv.includes("--msp-debug");
if (!SITL || !DIR) {
  console.error("usage: bun scripts/drone-sitl-bench.ts --sitl <SITL binary> --dir <run directory> [--out trace.json]");
  process.exit(2);
}

const LOOP_US = 1000;
const SUB = 4;
const RX_US = 4000;

/** The pilot's sticks over time [s] → the radio (normalised sticks, the arm and Angle switches), µs-quantised like a link. */
interface Cue {
  t: number;
  roll?: number;
  pitch?: number;
  yaw?: number;
  throttle?: number;
  arm?: boolean;
  angle?: boolean;
  hand?: boolean;
  label?: string;
}
const HOVER_US = 1232;
const SCRIPT: Cue[] = [
  { t: 0, throttle: 1000, arm: false, hand: true },
  { t: 6.0, arm: true },
  { t: 6.2, throttle: HOVER_US },
  { t: 6.5, hand: false },
  { t: 7.3, roll: 1750, label: "roll +½" },
  { t: 7.55, roll: 1500 },
  { t: 7.9, pitch: 1750, label: "pitch +½" },
  { t: 8.15, pitch: 1500 },
  { t: 8.5, yaw: 1750, label: "yaw +½" },
  { t: 8.9, yaw: 1500 },
  { t: 9.3, roll: 2000, throttle: 1400, label: "roll full (flip)" },
  { t: 9.85, roll: 1500, throttle: HOVER_US },
  { t: 10.4, angle: true, label: "Angle" },
  { t: 10.6, roll: 1750 },
  { t: 11.1, roll: 1500 },
  { t: 11.6 },
];
const END = SCRIPT[SCRIPT.length - 1]!.t;
const usToNorm = (us: number) => (us - 1500) / 500;

interface Pilot {
  us: [number, number, number, number, number, number];
  hand: boolean;
}
function pilotAt(t: number): Pilot {
  const p: Pilot = { us: [1500, 1500, 1000, 1500, 1000, 1000], hand: true };
  for (const c of SCRIPT) {
    if (c.t > t + 1e-9) break;
    if (c.roll !== undefined) p.us[0] = c.roll;
    if (c.pitch !== undefined) p.us[1] = c.pitch;
    if (c.throttle !== undefined) p.us[2] = c.throttle;
    if (c.yaw !== undefined) p.us[3] = c.yaw;
    if (c.arm !== undefined) p.us[4] = c.arm ? 2000 : 1000;
    if (c.angle !== undefined) p.us[5] = c.angle ? 2000 : 1000;
    if (c.hand !== undefined) p.hand = c.hand;
  }
  return p;
}
function radioOf(p: Pilot, r: Radio): Radio {
  r.roll = usToNorm(p.us[0]);
  r.pitch = usToNorm(p.us[1]);
  r.throttle = usToNorm(p.us[2]);
  r.yaw = usToNorm(p.us[3]);
  r.switches.arm = p.us[4] > 1700;
  r.switches.angle = p.us[5] > 1700;
  return r;
}

interface Trace {
  t: number[];
  rate: number[][];
  att: number[][];
  duty: number[][];
  z: number[];
  armed: number[];
}
const newTrace = (): Trace => ({ t: [], rate: [[], [], []], att: [[], []], duty: [[], [], [], []], z: [], armed: [] });

/** The physics shared by both flights: the drone held by a hand until released, 4 steps of 250 µs per loop. */
function physics() {
  const env = defaultEnv();
  const s = newSimState(af);
  const hand = Float64Array.of(0, 0, af.mass * env.g);
  return {
    s,
    env,
    step(duty: ArrayLike<number>, p: Pilot) {
      env.extForce = p.hand ? hand : undefined;
      for (let k = 0; k < SUB; k++) stepDynamics(af, s, duty, env, (LOOP_US * 1e-6) / SUB);
    },
  };
}

function record(tr: Trace, t: number, s: SimState, duty: ArrayLike<number>, armed: boolean) {
  const DEG = 180 / Math.PI;
  tr.t.push(Math.round(t * 1e6) / 1e6);
  for (let a = 0; a < 3; a++) tr.rate[a]!.push(Math.round(s.w[a]! * DEG * 100) / 100);
  // roll and pitch [°] (Betaflight's signs) from the quaternion
  const [w, x, y, z] = s.q;
  const uX = 2 * (x! * z! - w! * y!);
  const uY = 2 * (y! * z! + w! * x!);
  const uZ = 1 - 2 * (x! * x! + y! * y!);
  tr.att[0]!.push(Math.round(Math.atan2(uY, uZ) * DEG * 100) / 100);
  tr.att[1]!.push(Math.round((90 - Math.acos(Math.max(-1, Math.min(1, -uX))) * DEG) * 100) / 100);
  for (let m = 0; m < 4; m++) tr.duty[m]!.push(Math.round(duty[m]! * 1e4) / 1e4);
  tr.z.push(Math.round(s.p[2]! * 1000) / 1000);
  tr.armed.push(armed ? 1 : 0);
}

/** Our controller over the script. */
function flyOurs(): Trace {
  const cfg = defaultFcConfig();
  cfg.looptimeUs = LOOP_US;
  cfg.gyro.rpmHarmonics = 0;
  const merge = (a: Record<string, unknown>, b: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(b))
      if (v && typeof v === "object" && !Array.isArray(v)) merge(a[k] as Record<string, unknown>, v as Record<string, unknown>);
      else a[k] = v;
  };
  merge(cfg as unknown as Record<string, unknown>, OURS);
  const fc = new FlightController(cfg);
  const ph = physics();
  const r = idleRadio();
  const tr = newTrace();
  const rc: number[][] = [];
  const n = Math.round(END / (LOOP_US * 1e-6));
  for (let i = 0; i < n; i++) {
    const t = i * LOOP_US * 1e-6;
    const p = pilotAt(t);
    const duty = fc.loop(ph.s, radioOf(p, r));
    ph.s.reversed = fc.arming.crashFlip;
    ph.step(duty, p);
    record(tr, t, ph.s, duty, fc.arming.armed);
    // the roll's stick processing around the first step: raw setpoint, smoothed setpoint, feedforward
    if (t > 7.28 && t < 7.4) rc.push([t, fc.rc.rawSetpoint[0]!, fc.rc.setpoint[0]!, fc.rc.feedforward[0]!]);
  }
  (tr as Trace & { rc?: number[][] }).rc = rc;
  return tr;
}

/** Betaflight's SITL over the script. */
async function flySitl(): Promise<Trace> {
  const proc = Bun.spawn([SITL!], { cwd: DIR, stdout: "pipe", stderr: "pipe" });
  await Bun.sleep(1500);
  let pending: ((d: Float32Array) => void) | null = null;
  let lastMotors = new Float32Array(4);
  const sock = await Bun.udpSocket({
    port: 9002,
    socket: {
      data(_s, buf) {
        if (buf.byteLength < 16) return;
        const m = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + 16));
        lastMotors = m;
        const p = pending;
        pending = null;
        p?.(m);
      },
    },
  });
  // MSP v1: "$M<" size cmd checksum; MSP_DEBUG (254) answers 8 int16
  const debugTrace: number[][] = [];
  let mspT = 0;
  let mspBuf = new Uint8Array(0);
  // (its TCP port binds after its init: retried for 5 s)
  const connect = async <T>(f: () => Promise<T>): Promise<T> => {
    for (let k = 0; ; k++)
      try {
        return await f();
      } catch (e) {
        if (k >= 25) throw e;
        await Bun.sleep(200);
      }
  };
  const msp = MSP_DEBUG
    ? await connect(() =>
        Bun.connect({
          hostname: "127.0.0.1",
          port: 5761,
          socket: {
            data(_s, d) {
              const b = new Uint8Array(mspBuf.length + d.length);
              b.set(mspBuf);
              b.set(d, mspBuf.length);
              mspBuf = b;
              for (;;) {
                const i = mspBuf.findIndex((x, k) => x === 36 && mspBuf[k + 1] === 77 && mspBuf[k + 2] === 62);
                if (i < 0 || mspBuf.length < i + 6) break;
                const size = mspBuf[i + 3]!;
                if (mspBuf.length < i + 6 + size) break;
                if (mspBuf[i + 4] === 254 && size >= 16) {
                  const dv = new DataView(mspBuf.buffer, mspBuf.byteOffset + i + 5, 16);
                  debugTrace.push([mspT, ...Array.from({ length: 8 }, (_, k) => dv.getInt16(2 * k, true))]);
                }
                mspBuf = mspBuf.slice(i + 6 + size);
              }
            },
          },
        }),
      )
    : null;
  const fdm = new ArrayBuffer(18 * 8);
  const fv = new Float64Array(fdm);
  const rc = new ArrayBuffer(40);
  const rcT = new DataView(rc);
  const ph = physics();
  const tr = newTrace();
  const n = Math.round(END / (LOOP_US * 1e-6));
  let timeouts = 0;
  for (let i = 0; i < n; i++) {
    const t = i * LOOP_US * 1e-6;
    const p = pilotAt(t);
    if (i % (RX_US / LOOP_US) === 0) {
      rcT.setFloat64(0, t, true);
      for (let c = 0; c < 16; c++) rcT.setUint16(8 + 2 * c, c < 6 ? p.us[c]! : 1500, true);
      // AETR: roll, pitch, throttle, yaw — our pilot holds them in that order already
      sock.send(new Uint8Array(rc), 9004, "127.0.0.1");
    }
    const s = ph.s;
    fv[0] = t;
    // FLU → FRD (sitl_gyro.h: roll = rpy[0], pitch = −rpy[1], yaw = −rpy[2]; the specific force: x, −y, −z)
    fv[1] = s.w[0]!;
    fv[2] = -s.w[1]!;
    fv[3] = -s.w[2]!;
    // at rest on the hand the specific force is +g up (the hand's push): the accelerometer reads it
    const g = ph.env.g;
    const ax = s.steps ? s.accel[0]! : 0;
    const ay = s.steps ? s.accel[1]! : 0;
    const az = s.steps ? s.accel[2]! : g;
    fv[4] = ax;
    fv[5] = -ay;
    fv[6] = -az;
    fv[7] = s.q[0]!;
    fv[8] = s.q[1]!;
    fv[9] = -s.q[2]!;
    fv[10] = -s.q[3]!;
    fv[11] = s.v[0]!;
    fv[12] = s.v[1]!;
    fv[13] = s.v[2]!;
    fv[14] = s.p[0]!;
    fv[15] = s.p[1]!;
    fv[16] = s.p[2]!;
    fv[17] = 101325;
    let motors: Float32Array | null = null;
    for (let tries = 0; tries < 20 && !motors; tries++) {
      const got = new Promise<Float32Array>((res) => {
        pending = res;
      });
      sock.send(new Uint8Array(fdm), 9003, "127.0.0.1");
      motors = await Promise.race([got, Bun.sleep(25).then(() => null)]);
      if (!motors) timeouts++;
    }
    // (every loop around the first step, every fifth elsewhere)
    if (msp && (i % 5 === 0 || (t > 7.28 && t < 7.4))) {
      mspT = t;
      msp.write(new Uint8Array([36, 77, 60, 0, 254, 254]));
    }
    const duty = Array.from(motors ?? lastMotors, (v) => Math.max(0, Math.min(1, v)));
    ph.step(duty, p);
    // (the SITL's arming isn't sent back: armed when a motor turns)
    record(
      tr,
      t,
      s,
      duty,
      duty.some((d) => d > 0),
    );
  }
  sock.close();
  msp?.end();
  proc.kill();
  (tr as Trace & { debug?: number[][] }).debug = debugTrace;
  const log = await new Response(proc.stdout).text();
  const armLines = log.split("\n").filter((l) => /Arming disabled/.test(l));
  console.log(`SITL: ${n} loops, ${timeouts} timeouts; last arming report: ${armLines.at(-1) ?? "none"}`);
  return tr;
}

const ours = flyOurs();
const sitl = await flySitl();
await Bun.write(OUT, JSON.stringify({ script: SCRIPT, loopUs: LOOP_US, ours, sitl }));
console.log(`written ${OUT}`);
