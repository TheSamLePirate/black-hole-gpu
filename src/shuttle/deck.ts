// The Space Shuttle's flight deck (docs/PLAN-NAVETTE-HELICOPTERES.md, N7–N8): assets/shuttle/shuttle-cockpit.bin, in the A320's deck's format
// (src/a320/deck.ts parseDeck). Its properties are FlightGear's paths: the switches at their places at the start (the mesh's `start`, from
// SpaceShuttle-common.xml), then what the flight gives them each frame — the hand controllers, the gear, the phase's lit push-buttons, the
// air. The switches the crew moves are the controls' (src/a320/deckctl.ts), in the same bag. Pure.

import type { DeckMesh } from "../a320/deck";
import type { Props } from "../a320/rig";
import { LIGHTS_AT_START } from "./decklights";

/** What the flight gives the deck each frame. */
export interface ShuttleDeckInputs {
  /** the hand controller's deflection −1…1 (pitch: aft > 0; roll: right > 0), the pedals' (right > 0) */
  stick: [number, number];
  pedals: number;
  throttle: number;
  gear: number;
  /** the General Purpose Computers' major mode: 101–106 ascent, 201–202 on orbit, 301–305 deorbit and entry */
  mode: number;
  mach: number;
  /** dynamic pressure [Pa] */
  q: number;
  /** the pressure altitude's cabin differential is not modelled: the cabin holds 14.7 psi */
}

const S = "fdm/jsbsim/systems/";
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const PSF = 47.88;

/** The computers' major mode for where the craft is: its count (101), under the boosters (102), on the main engines (103), the engines cut
 *  (104); on orbit (201), its deorbit planned (301), burning (302), coasting to the entry (303), the entry (304), the terminal area under
 *  Mach 2.5 to the wheels' stop (305); the return to the launch site: the engines (601), the glide over Mach 3.2 (602), under it (603). */
export function majorMode(i: {
  inAir: boolean;
  mach: number;
  deorbit: "plan" | "wait" | "burn" | "entry" | "glide" | null;
  climb?: "pad" | "boosters" | "engines" | "coast" | null;
  /** on its way back to the launch site */
  rtls?: boolean;
}): number {
  if (i.climb === "pad") return 101;
  if (i.climb === "boosters") return 102;
  if (i.climb === "engines") return i.rtls ? 601 : 103;
  if (i.climb === "coast") return i.rtls ? 602 : 104;
  if (i.rtls && i.inAir) return i.mach > 3.2 ? 602 : 603;
  if (i.inAir) return i.mach > 2.5 ? 304 : 305;
  if (i.deorbit === "burn") return 302;
  if (i.deorbit === "entry" || i.deorbit === "glide") return 303;
  return i.deorbit ? 301 : 201;
}

/** the entry's and the landing's modes: 304, 305, the glides of a return to the launch site */
export const gliding = (mode: number) => mode === 304 || mode === 305 || mode === 602 || mode === 603;

export class ShuttleDeck {
  props: Props = {
    // (seen from inside; the lights' and gauges' power there)
    "sim/current-view/internal": 1,
    [`${S}electrical/total-available-power-kW`]: 21,
    // (the breakers closed)
    [`${S}circuit-breakers/event-timer-aft`]: 1,
    [`${S}circuit-breakers/event-timer-fwd`]: 1,
    [`${S}circuit-breakers/mission-timer-aft`]: 1,
    [`${S}circuit-breakers/mission-timer-fwd`]: 1,
    [`${S}circuit-breakers/rms-oms-qty-gauge`]: 1,
    // (the arm's windows: its hand's place)
    [`${S}rms/parameter-selection-mode`]: 1,
    // (the two head-up displays on)
    [`${S}electrical/hud/cmd-pwr-switch`]: 1,
    [`${S}electrical/hud/plt-pwr-switch`]: 1,
    // (their modes, their brightness by the light outside; the ball on the local horizon, its needles' scales: 10° off, 5°/s)
    [`${S}hud/mode-switch-cdr`]: 1,
    [`${S}hud/mode-switch-plt`]: 1,
    [`${S}light/hud-bright-cmd`]: 1,
    [`${S}light/hud-bright-plt`]: 1,
    [`${S}adi/attitude-select`]: 0,
    [`${S}adi/rate-range-select`]: 0,
    [`${S}adi/error-range-select`]: 1,
    ...LIGHTS_AT_START,
    // (each display at its full brightness)
    ...Object.fromEntries(Array.from({ length: 11 }, (_, k) => [`sim/model/shuttle/controls/PFD/mode${k + 1}`, 10])),
    // (the left keyboard on CRT 1, the right one on CRT 2)
    [`${S}dps/crtl-sel`]: 1,
    [`${S}dps/crtr-sel`]: 0,
    // (the three fuel cells carrying the load)
    [`${S}electrical/fc/fc-ready-for-load`]: 1,
    [`${S}electrical/fc[1]/fc-ready-for-load`]: 1,
    [`${S}electrical/fc[2]/fc-ready-for-load`]: 1,
  };
  private loaded = false;
  /** the game's state on the switches, each frame (src/shuttle/deckgame.ts shuttleDeckSync) */
  sync: ((P: Props) => void) | null = null;

  /** The switches at their places at the start: once, those the game or the crew has not set. */
  load(m: DeckMesh) {
    if (this.loaded) return;
    this.loaded = true;
    this.props = Object.assign(this.props, { ...m.start, ...this.props });
  }

  step(i: ShuttleDeckInputs): Props {
    const P = this.props;
    // (FlightGear's: the elevator > 0 the stick forward)
    P["controls/flight/elevator"] = -clamp(i.stick[0], -1, 1);
    P["controls/flight/aileron"] = clamp(i.stick[1], -1, 1);
    P["controls/flight/rudder"] = clamp(i.pedals, -1, 1);
    P["fdm/jsbsim/fcs/throttle-cmd-norm"] = clamp(i.throttle, 0, 1);
    P["fdm/jsbsim/gear/gear-pos-norm"] = clamp(i.gear, 0, 1);
    P["fdm/jsbsim/velocities/mach"] = i.mach;
    P["fdm/jsbsim/aero/qbar-psf"] = i.q / PSF;
    P[`${S}dps/major-mode`] = i.mode;
    this.sync?.(P);
    return P;
  }
}
