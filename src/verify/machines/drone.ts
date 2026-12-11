// The flown drone's arming and its armed states as a declared machine (PLAN-DRONE-SIM-AAA DS1, §4.2): the spec of
// drone/fc/arming.ts — Betaflight's own rules (core.c, rc_controls.c, rc_modes.c), which tests/dronesim-arming.test.ts proves
// frame by frame against the firmware. The machine is what a pilot can count on, whatever the frames bring:
//   - arming always goes through « ready » — a frame with no arming-disabled flag — never from a block in the same frame;
//   - once the throttle was raised, airmode's latch holds until the disarm: « flying » never falls back to « armed »;
//   - the crash flip and launch control are only entered at arming;
//   - a frame without the link (the radio's values held, as the receiver's failsafe holds them) changes no armed state, and
//     blocks arming (RXLOSS). The failsafe's stages while armed (hold, then drop) are not ported in DS1: when they are, the
//     « lost » edges out of the armed states gain their disarm.
// tests/dronesim-machine.test.ts drives the real Arming over random frames and checks that every step is an edge here and
// that every edge is taken.
import type { Arming } from "../../drone/fc/arming";
import { defineMachine, type Transition } from "../machine";

export type DroneArmState = "blocked" | "ready" | "armed" | "flying" | "launch" | "turtle";
export type DroneArmEvent = "rx" | "lost" | "relaunch";

/** The abstract state of an Arming. */
export function droneArmState(a: Arming): DroneArmState {
  if (!a.armed) return a.flags === 0 ? "ready" : "blocked";
  if (a.crashFlip) return "turtle";
  if (a.launchControlActive) return "launch";
  return a.throttleRaised ? "flying" : "armed";
}

const DISARMED = ["blocked", "ready"] as const;

const T: Transition<DroneArmState, DroneArmEvent>[] = [
  { from: "blocked", event: "rx", to: ["=", "ready"], note: "a block lifts (grace over, throttle low, level, switch cycled, link back)" },
  {
    from: "ready",
    event: "rx",
    to: ["=", "blocked", "armed", "launch", "turtle"],
    note: "the arm switch arms the frame after it is seen on: plain, with launch control (Acro), or the crash flip",
  },
  {
    from: "armed",
    event: "rx",
    to: ["=", "flying", ...DISARMED],
    note: "the throttle raised past airmode's threshold; or disarmed by the switch (four frames off)",
  },
  { from: "flying", event: "rx", to: ["=", ...DISARMED], note: "airmode's latch holds until the disarm" },
  {
    from: "launch",
    event: "rx",
    to: ["=", "armed", "flying", ...DISARMED],
    note: "past its trigger throttle (20 %) the launch is triggered: below airmode's 25 % still « armed »",
  },
  {
    from: "turtle",
    event: "rx",
    to: ["=", "armed", "flying", ...DISARMED],
    note: "its switch released: disarmed and blocked (CRASHFLIP), or — auto-rearm — flown on",
  },
  { from: "blocked", event: "lost", to: ["="], note: "RXLOSS blocks arming" },
  { from: "ready", event: "lost", to: ["blocked"], note: "RXLOSS blocks arming" },
  { from: "armed", event: "lost", to: ["="], note: "the values held; no failsafe stage in DS1" },
  { from: "flying", event: "lost", to: ["="] },
  { from: "launch", event: "lost", to: ["="] },
  { from: "turtle", event: "lost", to: ["="] },
  // (the sim's relaunch — DS2e, ⇧X: its arm switch off and the drone disarmed at once, its switches' last frame forgotten — not
  // the firmware's: a disarmed drone stays as it is, an armed one is disarmed, never re-armed by the frame after; and blocked by
  // ARMSWITCH, as at a power-up with the switch on, until the switch is seen off — DS3: a radio's AUX left on)
  { from: "blocked", event: "relaunch", to: ["="], note: "nothing to disarm" },
  { from: "ready", event: "relaunch", to: ["blocked"], note: "ARMSWITCH until the switch is seen off" },
  { from: "armed", event: "relaunch", to: ["blocked"], note: "disarmed at once, ARMSWITCH" },
  { from: "flying", event: "relaunch", to: ["blocked"], note: "disarmed at once, ARMSWITCH" },
  { from: "launch", event: "relaunch", to: ["blocked"], note: "disarmed at once, ARMSWITCH" },
  { from: "turtle", event: "relaunch", to: ["blocked"], note: "disarmed at once, ARMSWITCH" },
];

export const DRONE_ARM_MACHINE = defineMachine<DroneArmState, DroneArmEvent>({
  id: "drone-arming",
  text: "the flown drone's arming and armed states (drone/fc/arming.ts, Betaflight's rules) — one RX frame per step",
  initial: "blocked",
  states: ["blocked", "ready", "armed", "flying", "launch", "turtle"],
  events: ["rx", "lost", "relaunch"],
  transitions: T,
});

/**
 * The flown drone in the game (PLAN-DRONE-SIM-AAA DS2f): what the pilot's entries — the keys (U, F, ⇧X, ⌫), the craft's choice,
 * `__bh.drone`, TARS's `drone` tool — do to it, each followed by a moment of its flight. Its states: none (never taken), parked
 * (left for another craft: disarmed, on the ground), disarmed, armed on the ground, airborne (armed, off the ground). The time it
 * flies may lift or land it whatever the entry (« = » or the other of armed / air): the abstraction does not see the throttle's
 * level at each loop. tests/verify/drone-explore.test.ts walks the real controller through every order of them.
 */
export type DroneCraftState = "none" | "parked" | "disarmed" | "armed" | "air";
export type DroneCraftEvent =
  | "take"
  | "jet"
  | "arm"
  | "disarm"
  | "mode"
  | "acro"
  | "relaunch"
  | "release"
  | "thrUp"
  | "thrIdle"
  | "wait"
  | "turtle"
  | "camArm"
  | "fwd"
  | "althold";

const FLOWN = ["disarmed", "armed", "air"] as const;
/** the entries that leave the switches as they are: the flight goes on under them */
const PASSING: DroneCraftEvent[] = ["mode", "acro", "release", "thrUp", "thrIdle", "wait", "turtle", "fwd", "althold"];

export const DRONE_CRAFT_MACHINE = defineMachine<DroneCraftState, DroneCraftEvent>({
  id: "drone-craft",
  text:
    "the flown drone in the game (controller/droneflight.ts, drone/api.ts): taken, parked, armed, flown, relaunched — by the keys, " +
    "the craft's choice, __bh.drone and TARS",
  initial: "none",
  states: ["none", "parked", "disarmed", "armed", "air"],
  // (DS13: althold — its ALT HOLD switch, the key T, the pad's RB, __bh.drone.altHold, TARS's althold —: a switch, the flight on under it)
  events: [
    "take",
    "jet",
    "arm",
    "disarm",
    "mode",
    "acro",
    "relaunch",
    "release",
    "thrUp",
    "thrIdle",
    "wait",
    "turtle",
    "camArm",
    "fwd",
    "althold",
  ],
  transitions: [
    { from: "none", event: "take", to: ["disarmed"], note: "set down before the camera, disarmed" },
    { from: "parked", event: "take", to: ["disarmed"], note: "taken back where it stands (or set down anew if far)" },
    { from: "*", event: "take", to: ["="], note: "already flown" },
    ...FLOWN.map((from) => ({ from, event: "jet" as const, to: ["parked" as const], note: "parked: disarmed at once, set down" })),
    { from: "*", event: "jet", to: ["="] },
    {
      from: "disarmed",
      event: "arm",
      to: ["=", "armed"],
      note:
        "Betaflight arms at its next loop, or refuses (BOOTGRACE, THROTTLE…); never airborne in the same step — the throttle up, " +
        "it refuses (THROTTLE); down, it does not lift",
    },
    { from: "armed", event: "arm", to: ["disarmed"], note: "the switch flipped off" },
    { from: "air", event: "arm", to: ["disarmed"], note: "the switch flipped off: it falls" },
    { from: "*", event: "arm", to: ["="], note: "no drone flown: refused" },
    // (the arm switch set on — `__bh.camera.droneArm(true)` —: as U from disarmed; on already, the flight goes on under it)
    { from: "disarmed", event: "camArm", to: ["=", "armed"], note: "as arm: armed at its next loop, or refused" },
    { from: "armed", event: "camArm", to: ["=", "air"], note: "on already" },
    { from: "air", event: "camArm", to: ["=", "armed"], note: "on already" },
    { from: "*", event: "camArm", to: ["="], note: "no drone flown: refused" },
    { from: "armed", event: "disarm", to: ["disarmed"] },
    { from: "air", event: "disarm", to: ["disarmed"] },
    { from: "*", event: "disarm", to: ["="] },
    ...FLOWN.map((from) => ({ from, event: "relaunch" as const, to: ["disarmed" as const], note: "set down again, disarmed at once" })),
    { from: "*", event: "relaunch", to: ["="], note: "no drone flown: refused" },
    ...PASSING.flatMap((event) => [
      { from: "armed" as const, event, to: ["=" as const, "air" as const], note: "the throttle up lifts it" },
      { from: "air" as const, event, to: ["=" as const, "armed" as const], note: "the throttle down sets it on the ground" },
      { from: "*" as const, event, to: ["=" as const] },
    ]),
  ],
});
