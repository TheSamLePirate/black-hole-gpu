// What is said and written of a craft, of a fight, goes with it (31 Dec 2026: « DARKSTAR: 2 bandits » still up in the helicopter taken after the
// fight, the last craft's alarm over the new one's sight). Each frame the craft flown and whether a fight is on; what is over is let go: the lines
// said of it (voice.ts `about`), its alarms (alarmdesk.ts craftLeft). A room's pilots, a mission, TARS, the tower are about neither: they stay.
import type { AlarmDesk } from "./alarmdesk";
import type { LineAbout, Speech } from "./voice";

export class LeftBehind {
  private craft: string | null = null;
  private fight = false;

  constructor(
    private voice: Pick<Speech, "forget">,
    private alarms: Pick<AlarmDesk, "craftLeft">,
  ) {}

  /** `craft`: the one flown now; `fight`: one is on — it goes on in a craft of its fleet taken over. */
  step(craft: string, fight: boolean) {
    const left = this.craft !== null && this.craft !== craft;
    // (both at once: a line of the one is not said while the other's is cut)
    const over: LineAbout[] = [...(this.fight && !fight ? (["fight"] as const) : []), ...(left ? (["craft"] as const) : [])];
    if (over.length) this.voice.forget(over);
    if (left) this.alarms.craftLeft(fight);
    this.craft = craft;
    this.fight = fight;
  }
}
