// The Shuttle flown whole by itself (docs/PLAN-NAVETTE-HELICOPTERES.md N35), said while it lasts: which plan, what it does now, « Stop ». Over the
// cards of the pad and the arm. The same plans as the wheel's, `__bh.game.auto`'s and TARS's (controller/shuttleauto.ts); read ten times a second
// at most, the page touched only where it changed.
import type { CameraController } from "../controls";
import { t } from "../i18n";

export class AutoStrip {
  readonly root = document.createElement("div");
  private name = document.createElement("b");
  private line = document.createElement("span");
  private last = "";
  private at = 0;
  constructor(
    private c: CameraController,
    notify: (text: string) => void,
  ) {
    this.root.className = "auto-strip";
    this.root.dataset.testid = "auto-strip";
    this.root.setAttribute("role", "status");
    this.root.hidden = true;
    const stop = document.createElement("button");
    stop.type = "button";
    stop.textContent = t("Stop");
    // (the order after next no more; what flies it now goes on: Backspace lets go of all)
    stop.onclick = () => notify(this.c.shuttleAutoSet(null));
    const words = document.createElement("div");
    words.append(this.name, this.line);
    this.root.append(words, stop);
    document.body.append(this.root);
  }
  update(now: number) {
    if (now - this.at < 100) return;
    this.at = now;
    const n = this.c.piloting && !this.c.character.active ? this.c.shuttleAutoNow() : null;
    const key = n ? `${n.plan}|${n.say}` : "";
    if (key === this.last) return;
    this.last = key;
    this.root.hidden = !n;
    document.body.classList.toggle("auto-on", !!n);
    if (!n) return;
    this.name.textContent = n.name;
    this.line.textContent = n.say;
  }
}
