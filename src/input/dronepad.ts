// The drone on a game pad (PLAN-DRONE-SIM-AAA DS3, §8) — the FPV simulators' layout, the pad's standard mapping; pure: the pad's raw
// state in, the drone's sticks and its buttons' presses out.
//
//   the sticks by the stick mode (as a radio's — the player's setting, mode 2 by default):
//     mode 1  left: pitch · yaw        right: throttle · roll
//     mode 2  left: throttle · yaw     right: pitch · roll
//     mode 3  left: pitch · roll       right: throttle · yaw
//     mode 4  left: throttle · roll    right: pitch · yaw
//   the throttle: the right trigger (released 0, pressed full: the pad's springs centre its sticks) — or, as a radio's, the
//   throttle's stick (down 0, up full: its spring holds it at half) — or (21 Dec 2026, Sam: « relâchée à 50 %, du vrai zéro ; vers
//   le bas, inverser ») the stick centred as a 3D drone's: let go no thrust, up the thrust, down the motors reversed — the
//   flight controller in Betaflight's 3D (fc/mixer.ts set3d), its middle's drift taken out as the other sticks';
//   A  arm · disarm (U)    X  the flight mode (F)    Y  relaunch (⇧X)    B  the turtle (G — DS4)
//   (DS13, Sam 11 Dec 2026: every button the drone's)
//   RB  ALT HOLD (T; a photo drone: its next mode)    LB  the next view (V)
//   D-pad ↑ ↓  the FPV camera's tilt ±5° · a photo drone's gimbal level · straight down    D-pad ← →  the map's range out · in
//   L3 (the left stick pressed)  the tactical map on · off    R3  a photo of the view (the PNG's key)
//   View ⧉  ⌫ (the automatisms let go)    Menu ≡  the pause    (the Xbox button: the system's)
// No dead zone beyond the pad's drift (5 %), no curve: Betaflight's rates shape the sticks.

/** the stick mode (a radio's: which stick does what) */
export type StickMode = 1 | 2 | 3 | 4;
export type DroneThrottleSource = "trigger" | "stick" | "centre";

/** (22 Dec 2026) The throttle a pad gives the drone, by its setting: the Parrot Flypad's L2 / R2 are buttons, no travel — its
 *  throttle is then its stick, as a radio's; « centre » flies it in 3D as any pad (its stick sprung to its middle). */
export function padThrottleSource(padId: string | undefined, setting: string, flypadId: string): DroneThrottleSource {
  if (padId === flypadId && setting === "trigger") return "stick";
  return setting === "trigger" || setting === "stick" ? setting : "centre";
}

export interface DronePadOut {
  /** roll right +, pitch forward (nose down) +, yaw right + (Betaflight's sticks) */
  roll: number;
  pitch: number;
  yaw: number;
  /** the throttle 0…1, absolute (« centre »: 0.5 at rest — the 3D drone's no thrust —, 0 full reverse) */
  throttle: number;
  /** (DS7: a photo drone's) the throttle's stick centred [-1, 1], up + — its climb asked —, and the gimbal's tilt asked by the
   *  triggers [-1, 1] (LT up +, RT down −) */
  climb: number;
  gimbal: number;
  /** the buttons newly pressed */
  pressed: DronePadAction[];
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
export type DroneAction = "arm" | "mode" | "relaunch" | "turtle" | "althold";

/** (DS13) the pad's other buttons: the game's own actions for the drone flown (main.ts onDronePadAction) */
export type DronePadGameAction = "view" | "release" | "pause" | "map" | "mapOut" | "mapIn" | "tiltUp" | "tiltDown" | "photo";
export type DronePadAction = DroneAction | DronePadGameAction;

/** the drone's own actions (droneSystem) among a pad's */
export const isDroneAction = (a: DronePadAction): a is DroneAction =>
  a === "arm" || a === "mode" || a === "relaunch" || a === "turtle" || a === "althold";

/** each button of the standard mapping (0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 8 View, 9 Menu, 10 L3, 11 R3, 12–15 the D-pad ↑ ↓ ← →) and
 *  what it does; 6 LT and 7 RT are the throttle and the gimbal, 16 the Xbox button the system's */
export const DRONE_PAD_BUTTONS: Readonly<Record<number, DronePadAction>> = {
  0: "arm",
  1: "turtle",
  2: "mode",
  3: "relaunch",
  4: "view",
  5: "althold",
  8: "release",
  9: "pause",
  10: "map",
  11: "photo",
  12: "tiltUp",
  13: "tiltDown",
  14: "mapOut",
  15: "mapIn",
};

export class DronePad {
  private before: boolean[] = [];

  /** A frame: the pad's raw axes (standard mapping: 0 LX, 1 LY — down +, 2 RX, 3 RY) and its buttons' values (6 LT, 7 RT). */
  step(axes: readonly number[], buttons: readonly number[], mode: StickMode, source: DroneThrottleSource): DronePadOut {
    const L = LAYOUT[mode] ?? LAYOUT[2];
    const at = ([stick, ax]: [0 | 1, 0 | 1]) => axes[stick * 2 + ax] ?? 0;
    // (a stick's Y is down +: forward, up, is −)
    const throttle =
      source === "trigger"
        ? Math.min(Math.max(buttons[7] ?? 0, 0), 1)
        : source === "centre"
          ? Math.min(Math.max((1 + drift(-at(L.throttle))) / 2, 0), 1)
          : Math.min(Math.max((1 - (at(L.throttle) ?? 0)) / 2, 0), 1);
    const pressed: DronePadOut["pressed"] = [];
    for (const [i, a] of Object.entries(DRONE_PAD_BUTTONS)) {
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
