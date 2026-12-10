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
  // the firmware's: a disarmed drone stays as it is, an armed one is disarmed, never re-armed by the frame after)
  { from: "blocked", event: "relaunch", to: ["="], note: "nothing to disarm" },
  { from: "ready", event: "relaunch", to: ["="], note: "nothing to disarm" },
  { from: "armed", event: "relaunch", to: [...DISARMED], note: "disarmed at once" },
  { from: "flying", event: "relaunch", to: [...DISARMED], note: "disarmed at once" },
  { from: "launch", event: "relaunch", to: [...DISARMED], note: "disarmed at once" },
  { from: "turtle", event: "relaunch", to: [...DISARMED], note: "disarmed at once" },
];

export const DRONE_ARM_MACHINE = defineMachine<DroneArmState, DroneArmEvent>({
  id: "drone-arming",
  text: "the flown drone's arming and armed states (drone/fc/arming.ts, Betaflight's rules) — one RX frame per step",
  initial: "blocked",
  states: ["blocked", "ready", "armed", "flying", "launch", "turtle"],
  events: ["rx", "lost", "relaunch"],
  transitions: T,
});
