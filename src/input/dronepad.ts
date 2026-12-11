// The drone on a game pad (PLAN-DRONE-SIM-AAA DS3, §8) — the FPV simulators' layout, the pad's standard mapping; pure: the pad's raw
// state in, the drone's sticks and its buttons' presses out.
//
//   the sticks by the stick mode (as a radio's — the player's setting, mode 2 by default):
//     mode 1  left: pitch · yaw        right: throttle · roll
//     mode 2  left: throttle · yaw     right: pitch · roll
//     mode 3  left: pitch · roll       right: throttle · yaw
//     mode 4  left: throttle · roll    right: pitch · yaw
//   the throttle: the right trigger (released 0, pressed full: the pad's springs centre its sticks) — or, as a radio's, the
//   throttle's stick (down 0, up full: its spring holds it at half);
//   A  arm · disarm (U)    X  the flight mode (F)    Y  relaunch (⇧X)    B  the turtle (G — DS4)
// No dead zone beyond the pad's drift (5 %), no curve: Betaflight's rates shape the sticks.

/** the stick mode (a radio's: which stick does what) */
export type StickMode = 1 | 2 | 3 | 4;
export type DroneThrottleSource = "trigger" | "stick";

export interface DronePadOut {
  /** roll right +, pitch forward (nose down) +, yaw right + (Betaflight's sticks) */
  roll: number;
  pitch: number;
  yaw: number;
  /** the throttle 0…1, absolute */
  throttle: number;
  /** (DS7: a photo drone's) the throttle's stick centred [-1, 1], up + — its climb asked —, and the gimbal's tilt asked by the
   *  triggers [-1, 1] (LT up +, RT down −) */
  climb: number;
  gimbal: number;
  /** the buttons newly pressed */
  pressed: DroneAction[];
}

/** a pad's drift taken out (its sticks' rest wanders a few %) */
export const PAD_DRIFT = 0.05;

const drift = (v: number) => (Math.abs(v) <= PAD_DRIFT ? 0 : Math.sign(v) * ((Math.abs(v) - PAD_DRIFT) / (1 - PAD_DRIFT)));

/** which stick (0: left, 1: right) and which of its axes (0: X, 1: Y) each function is on, by mode */
const LAYOUT: Record<StickMode, Record<"pitch" | "roll" | "yaw" | "throttle", [0 | 1, 0 | 1]>> = {
  1: { pitch: [0, 1], yaw: [0, 0], throttle: [1, 1], roll: [1, 0] },
  2: { throttle: [0, 1], yaw: [0, 0], pitch: [1, 1], roll: [1, 0] },
  3: { pitch: [0, 1], roll: [0, 0], throttle: [1, 1], yaw: [1, 0] },
  4: { throttle: [0, 1], roll: [0, 0], pitch: [1, 1], yaw: [1, 0] },
};

/** the drone's own actions (its keys', its pad's, __bh.drone's and TARS's — controller/droneflight.ts droneSystem) */
export type DroneAction = "arm" | "mode" | "relaunch" | "turtle";

const BUTTON: Record<number, DroneAction> = { 0: "arm", 1: "turtle", 2: "mode", 3: "relaunch" };

export class DronePad {
  private before: boolean[] = [];

  /** A frame: the pad's raw axes (standard mapping: 0 LX, 1 LY — down +, 2 RX, 3 RY) and its buttons' values (6 LT, 7 RT). */
  step(axes: readonly number[], buttons: readonly number[], mode: StickMode, source: DroneThrottleSource): DronePadOut {
    const L = LAYOUT[mode] ?? LAYOUT[2];
    const at = ([stick, ax]: [0 | 1, 0 | 1]) => axes[stick * 2 + ax] ?? 0;
    // (a stick's Y is down +: forward, up, is −)
    const throttle =
      source === "trigger" ? Math.min(Math.max(buttons[7] ?? 0, 0), 1) : Math.min(Math.max((1 - (at(L.throttle) ?? 0)) / 2, 0), 1);
    const pressed: DronePadOut["pressed"] = [];
    for (const [i, a] of Object.entries(BUTTON)) {
      const on = (buttons[Number(i)] ?? 0) > 0.5;
      if (on && !this.before[Number(i)]) pressed.push(a);
    }
    this.before = buttons.map((b) => b > 0.5);
    return {
      roll: drift(at(L.roll)),
      pitch: drift(-at(L.pitch)),
      yaw: drift(at(L.yaw)),
      throttle,
      climb: drift(-at(L.throttle)),
      gimbal: Math.min(Math.max(buttons[6] ?? 0, 0), 1) - Math.min(Math.max(buttons[7] ?? 0, 0), 1),
      pressed,
    };
  }

  reset() {
    this.before = [];
  }
}
