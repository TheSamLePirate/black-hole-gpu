// The alarm strip (docs/AUDIO.md « Alarmes »): whenever an alarm sounds, what it is — its name, which condition, what to do —, at the
// top of the screen in every view: the cockpit, the drone's camera, the HUD hidden, the time held. It writes the board's frame
// (audio/alarmdesk.ts), the same one the tone is played from: what is heard is what is written, by construction. The gravest in
// full, the others by their names; « Silence » (the acknowledge key too) quiets all that is on until it comes back.

import { ALARMS, type AlarmShown } from "../audio/alarms";
import type { AlarmDesk } from "../audio/alarmdesk";
import { t } from "../i18n";
import { el as h } from "./kit";
import "./alarmstrip.css";

/** past this without a step of the desk [ms] — the game's loop held, its stage failed —, nothing of it is current */
const STALE_MS = 1000;
/** the time to read an alarm [ms]: one over sooner — a chime of half a second — stays written this long, said over */
export const READ_MS = 3000;

const ICON = {
  on: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  off: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
};

/** What is written of a frame: the gravest in full — the one heard first —, the others' names. Pure. */
export function stripOf(shown: readonly AlarmShown[]): { main: AlarmShown | null; rest: AlarmShown[] } {
  const main = shown.find((a) => a.sounding) ?? shown.find((a) => !a.silenced) ?? shown[0] ?? null;
  return { main, rest: shown.filter((a) => a !== main) };
}

/** What is written while nothing is on any more: the last alarm in full, over before it could be read. Pure. */
export class LastAlarm {
  private seen: { a: AlarmShown; at: number } | null = null;

  /** Each frame: the alarms on, the time, when the player last silenced them or left the craft. The one still to be read, null: none. */
  step(shown: readonly AlarmShown[], now: number, silencedAt: number): AlarmShown | null {
    const { main } = stripOf(shown);
    if (main) {
      this.seen = { a: main, at: this.seen?.a.id === main.id ? this.seen.at : now };
      return null;
    }
    if (this.seen && (now - this.seen.at >= READ_MS || silencedAt >= this.seen.at)) this.seen = null;
    return this.seen && { ...this.seen.a, sounding: false };
  }
}

export class AlarmStrip {
  readonly el = h("div");
  private sig = "";
  /** its explanation opened (a click on it) */
  private open = false;
  private last = new LastAlarm();

  constructor(private d: { silence: () => void }) {
    this.el.id = "alarm-strip";
    this.el.dataset.testid = "alarm-strip";
    this.el.setAttribute("role", "alert");
    this.el.hidden = true;
    document.body.append(this.el);
  }

  /** Every frame. `bare`: the interface hidden — written only while it is heard; `film`: a film's frame, nothing on it;
   *  `audible`: the alarms can be heard (the sound on, their channel's level) — said by the icon. */
  update(desk: AlarmDesk, now: number, o: { bare: boolean; film: boolean; audible: boolean }) {
    const F = desk.frame;
    const live = !o.film && now - desk.now < STALE_MS && (!o.bare || F.heard !== null || !F.shown.length);
    const over = live ? this.last.step(F.shown, now, Math.max(desk.silencedAt, desk.leftAt)) : null;
    const shown = over ? [over] : F.shown;
    const show = live && shown.length > 0;
    const sig = show
      ? `${this.open}|${o.audible}|${over ? "over" : ""}|${shown.map((a) => `${a.id}:${a.text ?? ""}:${a.sounding ? 1 : 0}${a.silenced ? 1 : 0}`).join("|")}`
      : "";
    if (sig === this.sig) return;
    this.sig = sig;
    this.el.hidden = !show;
    document.body.classList.toggle("alarm-on", show);
    if (!show) {
      this.open = false;
      this.el.replaceChildren();
      this.room(0);
      return;
    }
    this.draw(shown, o.audible, over !== null);
    this.room(this.el.offsetHeight + 8);
  }

  /** The place it takes under the bar [px]: the loadings' pills, the toasts, the flight's lines go below — its words are never
   *  covered (style.css, --alarm-h). Read only when it is drawn again. */
  private room(px: number) {
    document.documentElement.style.setProperty("--alarm-h", `${px}px`);
  }

  private draw(shown: readonly AlarmShown[], audible: boolean, over: boolean) {
    const { main, rest } = stripOf(shown);
    if (!main) return;
    const A = ALARMS[main.id];
    const row = h("div", `as-main ${A.level}${main.sounding ? " sounding" : ""}${main.silenced || over ? " silenced" : ""}`);
    row.dataset.alarm = main.id;
    const icon = h("i", "as-icon");
    icon.innerHTML = main.silenced || !audible ? ICON.off : ICON.on;
    const words = h("button", "as-words") as HTMLButtonElement;
    words.title = t("Why it is on");
    words.setAttribute("aria-expanded", String(this.open));
    words.onclick = () => {
      this.open = !this.open;
    };
    const head = h("span", "as-head");
    head.append(h("b", "as-name", t(A.name)));
    if (main.text) head.append(h("span", "as-text", main.text));
    words.append(head);
    // (silenced: its name alone, unless opened)
    if (!main.silenced || this.open) words.append(h("span", "as-todo", main.todo ?? t(A.todo)));
    if (this.open) words.append(h("span", "as-why", main.why ?? t(A.why)));
    row.append(icon, words);
    if (over) row.append(h("span", "as-state", t("Over")));
    else if (main.silenced) row.append(h("span", "as-state", t("Silenced")));
    else {
      const b = h("button", "as-silence", t("Silence")) as HTMLButtonElement;
      b.dataset.testid = "alarm-silence";
      b.title = t("Silence what is on now: it rings again only if it comes back");
      b.onclick = () => this.d.silence();
      row.append(b);
    }
    const kids: HTMLElement[] = [row];
    if (rest.length) {
      const more = h("div", "as-rest");
      for (const a of rest) {
        const c = h("span", `as-chip ${a.level}${a.silenced ? " silenced" : ""}`, t(ALARMS[a.id].name));
        c.dataset.alarm = a.id;
        c.title = [a.text, a.why ?? t(ALARMS[a.id].why), `→ ${a.todo ?? t(ALARMS[a.id].todo)}`].filter(Boolean).join("\n");
        more.append(c);
      }
      kids.push(more);
    }
    this.el.replaceChildren(...kids);
  }
}
