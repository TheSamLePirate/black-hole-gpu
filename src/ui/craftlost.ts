// The craft lost to the air (flightair.ts: its shield or hull burnt through, a load past its structure):
// the time stopped, why, and the ways on — back to the moment before the entry, on without damage,
// the scene again. Shown as the telemetry would: the signal lost, the last words frozen on a screen.
import { tr } from "../i18n";

const T = {
  code: { fr: "TÉLÉMÉTRIE · SIGNAL PERDU", en: "TELEMETRY · SIGNAL LOST" },
  title: { fr: "VAISSEAU PERDU", en: "CRAFT LOST" },
  resume: { fr: "Reprendre avant la rentrée", en: "Resume before the entry" },
  resumeAgo: { fr: "Reprendre {0} s plus tôt", en: "Resume {0} s earlier" },
  undamaged: { fr: "Continuer sans dégâts", en: "Go on without damage" },
  restart: { fr: "Recommencer la scène", en: "Restart the scene" },
};

export interface CraftLostActions {
  /** first of all: the same thing begun again, said so (a helicopter set down again where it took off, its exercise) */
  again?: { label: string; go: () => void } | null;
  /** back to the last point before the air, or a recent one of the same flight (null: none kept) */
  resume: (() => void) | null;
  /** the point a recent one: how long ago [s] (null: the entry's) */
  resumeAgo?: number | null;
  /** on, the damage off (none: not offered — an ejection's debrief) */
  undamaged: (() => void) | null;
  /** the scene from its start */
  restart: (() => void) | null;
}

/** What the screen shows: a loss's, or an ejection's debrief */
export interface CraftLostCard {
  why: string;
  actions: CraftLostActions;
  look?: Parameters<CraftLost["show"]>[2];
}

export class CraftLost {
  private root: HTMLDivElement | null = null;
  /** one of its buttons pressed, before what it does (game/ownloss.ts: no screen waits any more) */
  onPicked: (() => void) | null = null;

  /** `look`: another screen than a loss's — an ejection's debrief (PLAN-GUERRE-AAA W5): its own code and title, its figures, a calm
   *  tint, its resume button's words */
  show(
    why: string,
    a: CraftLostActions,
    look?: { kind: "eject"; code: string; title: string; figures: [string, string][]; resume?: string },
  ) {
    this.hide();
    const r = document.createElement("div");
    r.className = look ? `craft-lost cl-${look.kind}` : "craft-lost";
    const box = document.createElement("div");
    box.className = "cl-box";
    const code = document.createElement("div");
    code.className = "cl-code";
    code.textContent = look?.code ?? tr(T.code);
    const h = document.createElement("div");
    h.className = "cl-title";
    h.textContent = look?.title ?? tr(T.title);
    const p = document.createElement("div");
    p.className = "cl-why";
    p.textContent = why;
    const row = document.createElement("div");
    row.className = "cl-row";
    const btn = (id: string, label: string, fn: (() => void) | null, main = false) => {
      if (!fn) return;
      const b = document.createElement("button");
      b.textContent = label;
      b.dataset.testid = `cl-${id}`;
      if (main) b.className = "cl-main";
      b.onclick = () => {
        this.hide();
        this.onPicked?.();
        fn();
      };
      row.append(b);
    };
    if (a.again) btn("again", a.again.label, a.again.go, true);
    btn(
      "resume",
      look?.resume ?? (a.resumeAgo != null ? tr(T.resumeAgo).replace("{0}", String(a.resumeAgo)) : tr(T.resume)),
      a.resume,
      !a.again,
    );
    btn("undamaged", tr(T.undamaged), a.undamaged);
    btn("restart", tr(T.restart), a.restart);
    // (an ejection's figures: the handle's height and speed, the load, the canopy, the descent, where he landed, the wreck)
    const figs = document.createElement("dl");
    figs.className = "cl-figs";
    for (const [k, v] of look?.figures ?? []) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      figs.append(dt, dd);
    }
    box.append(code, h, p, ...(look?.figures.length ? [figs] : []), row);
    r.append(box);
    document.body.append(r);
    this.root = r;
  }

  hide() {
    this.root?.remove();
    this.root = null;
  }
}
