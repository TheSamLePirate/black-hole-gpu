// Who has the controls, the pilot or the on-board computer's programs (docs/PLAN-LINUX-OBC.md, lot OBC-23). Pure.
//
// Backspace cuts every automatism (AGENTS: 100 %), and a program of the guest is one: its commands — `/obc/cmd`, the socket, `__bh` and
// the tools through `bh` — are refused from then on, until the pilot turns to the computer again: a program started, a key typed in its
// terminal. A program left running in the background never takes the craft back by itself. Reading is never refused.
import type { ObcTelemetry } from "./types";

export type Activity = ObcTelemetry["activity"];

export const CUT = "the pilot has the controls (Backspace): type in the terminal or start a program to give them back";
const NOT_FLYING: Record<Exclude<Activity, "flight">, string> = {
  free: "no craft is flown: the computer reads, it commands nothing",
  foot: "the pilot is on foot: the computer reads, it commands nothing",
  spectator: "the pilot is a spectator: the computer reads, it commands nothing",
  passenger: "the pilot does not fly this craft (another player's, or abandoned): the computer reads, it commands nothing",
};

export class ObcAuthority {
  private cut = false;
  /** a command was let through since the controls were last given: what Backspace says it let go */
  private used = false;

  /** The pilot takes the controls: whether the computer was using them. */
  take(): boolean {
    const was = this.used && !this.cut;
    this.cut = true;
    this.used = false;
    return was;
  }
  /** The pilot turns to the computer: its programs may command again. */
  give() {
    this.cut = false;
  }
  isCut() {
    return this.cut;
  }
  /** Why a command is refused, or null: it goes through. `flight`: it moves the craft (else it only asks for the pilot's leave). */
  refusal(activity: Activity, flight = true): string | null {
    if (this.cut) return CUT;
    if (flight && activity !== "flight") return NOT_FLYING[activity];
    this.used = true;
    return null;
  }
}
