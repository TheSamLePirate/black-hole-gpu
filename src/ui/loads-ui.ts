// PLAN-REGLAGES-MACHINES B4 and C1 — the loads on the screen.
//
// - `CalibNotice`: the calibration announced in the compile meter (main.ts), a second line under its compiles — « Preparing shaders ·
//   game updated · 3 of 8 · ~1:20 » with a thin progress bar and its Stop, « Shaders ready » a few seconds once all are in. Its button
//   calls the loads' one action (load/loads-summary.ts LoadsAction.stopCalibration, as __bh.loads.calibrationStop and TARS's `loads`).
//   Shown at the title and in play alike (the meter is over the title screen); hidden with the interface (⇧H).
// - `LabLoadsView`: the Labo's « Loads » group (Render tab, read-only): the register A1 — the frames' shares by class I/V/A/B, the
//   class now and the worst, the longest frozen span and hitch —, the one wait state C1 now, the works running, the last ones ended
//   and the last episodes. Refreshed by main.ts twice a second while the Labo shows it.
// The words are load/loads-summary.ts's (both languages, tested under Bun).

import "./loads-ui.css";
import { tr } from "../i18n";
import type { CalibrationNotice } from "../load/calibration";
import { CLASS_NAMES, type LoadsSummary, noticeLines, WAIT_NAMES, WORLD_NAMES } from "../load/loads-summary";
import type { LoadClass } from "../load/register";
import { clock } from "../loading";
import { el, h } from "./kit";

const CLASSES: readonly LoadClass[] = ["I", "V", "A", "B"];

/** the calibration's line in the compile meter */
export class CalibNotice {
  readonly el: HTMLElement;
  private title = el("b", "cn-title");
  private detail = el("span", "cn-detail");
  private bar = el("i", "cn-fill");
  private stop: HTMLButtonElement;
  private last = "";

  constructor(onStop: () => void) {
    this.stop = h(
      "button",
      {
        type: "button",
        class: "cn-stop",
        dataset: { testid: "calib-notice-stop" },
        onclick: (e: Event) => {
          e.stopPropagation();
          onStop();
        },
      },
      "",
    );
    this.el = h(
      "div",
      { class: "cm-calib", dataset: { testid: "calib-notice", phase: "idle" }, role: "status", "aria-live": "polite", hidden: true },
      this.title,
      this.detail,
      h("span", { class: "cn-bar", "aria-hidden": "true" }, this.bar),
      this.stop,
    );
  }

  /** the notice now (twice a second); nothing written when nothing changed */
  update(n: CalibrationNotice) {
    const { title, detail } = noticeLines(n);
    const key = `${n.shown}|${n.phase}|${tr(title)}|${tr(detail)}`;
    if (key === this.last) return;
    this.last = key;
    this.el.hidden = !n.shown;
    this.el.dataset.phase = n.phase;
    this.el.dataset.left = String(n.left);
    this.title.textContent = tr(title);
    this.detail.textContent = tr(detail);
    this.bar.style.width = `${n.total ? Math.round((100 * n.ready) / n.total) : 0}%`;
    this.stop.hidden = n.phase !== "running";
    this.stop.textContent = tr({ fr: "Arrêter", en: "Stop" });
    this.stop.title = tr({
      fr: "Arrêter la préparation : les shaders restants se compileront quand une scène les demandera, et elle reprendra au prochain lancement",
      en: "Stop preparing: the shaders left compile when a scene asks for them, and it resumes at the next launch",
    });
  }
}

/** the Labo's « Loads » group (Render tab): the register A1 and the wait state C1, read-only */
export class LabLoadsView {
  readonly el: HTMLElement;
  private stack = el("div", "ll-stack");
  private legend = el("div", "ll-legend");
  private facts = el("div", "ll-facts");
  private wait = el("div", "ll-wait");
  private lists = el("div", "ll-lists");
  private title = el("span", "sp-gtitle");

  constructor() {
    this.el = h(
      "section",
      { class: "sp-group lab-loads", dataset: { testid: "lab-loads" } },
      h("header", { class: "sp-ghead" }, this.title),
      h("div", { class: "sp-rows ll-rows" }, this.stack, this.legend, this.facts, this.wait, this.lists),
    );
  }

  update(s: LoadsSummary) {
    // (its words in the language of the moment: the group is built once, the language may change since)
    this.title.textContent = tr({ fr: "Chargements (registre)", en: "Loads (register)" });
    this.el.dataset.frames = String(s.frames);
    this.el.dataset.now = s.now;
    this.el.dataset.worst = s.worst;
    this.el.dataset.waiting = s.wait.kind;
    // (the shares, a stacked bar: I, V, A, B)
    this.stack.replaceChildren(
      ...CLASSES.filter((c) => s.counts[c] > 0).map((c) =>
        h("i", { class: `ll-seg ll-${c}`, style: `flex-grow:${s.counts[c]}`, title: `${c} · ${tr(CLASS_NAMES[c])} · ${s.share[c]} %` }),
      ),
    );
    this.legend.replaceChildren(
      ...CLASSES.map((c) =>
        h(
          "span",
          { class: `ll-key ll-${c}`, dataset: { cls: c, count: String(s.counts[c]) } },
          h("b", {}, c),
          ` ${tr(CLASS_NAMES[c])} ${s.counts[c]} (${s.share[c]} %)`,
        ),
      ),
    );
    this.facts.textContent = tr({
      fr: `${s.frames} images · classe ${s.now}, pire ${s.worst} · image figée au plus ${(s.longestFrozenMs / 1000).toFixed(1)} s · à-coup au plus ${s.longestHitchMs} ms`,
      en: `${s.frames} frames · class ${s.now}, worst ${s.worst} · longest frozen ${(s.longestFrozenMs / 1000).toFixed(1)} s · longest hitch ${s.longestHitchMs} ms`,
    });
    const w = s.wait;
    const eta = w.etaS !== null && w.etaS > 0 ? ` · ~${clock(w.etaS)}` : "";
    this.wait.dataset.kind = w.kind;
    this.wait.textContent = w.waiting
      ? tr({
          fr: `Attente : ${tr(WAIT_NAMES[w.kind])} — ${w.what.slice(0, 3).join(", ")} · depuis ${w.forS ?? 0} s${eta} · monde : ${tr(WORLD_NAMES[w.world])}`,
          en: `Waiting: ${tr(WAIT_NAMES[w.kind])} — ${w.what.slice(0, 3).join(", ")} · for ${w.forS ?? 0} s${eta} · world: ${tr(WORLD_NAMES[w.world])}`,
        })
      : tr({
          fr: `Aucune attente · ${w.background} travaux en arrière-plan`,
          en: `No wait · ${w.background} background works`,
        });
    const list = (title: string, rows: string[], testid: string) =>
      rows.length
        ? h("div", { class: "ll-list", dataset: { testid } }, h("small", {}, title), ...rows.map((r) => h("div", { class: "ll-item" }, r)))
        : null;
    const cal = s.calibration;
    this.lists.replaceChildren(
      ...[
        list(
          tr({ fr: "En cours", en: "Running" }),
          s.running.map((r) => `${r.id} · ${r.s} s`),
          "lab-loads-running",
        ),
        list(
          tr({ fr: "Derniers travaux", en: "Recent works" }),
          s.recent.map((r) =>
            tr({ fr: `${r.id} · ${r.s} s · ${r.worst} · il y a ${r.agoS} s`, en: `${r.id} · ${r.s} s · ${r.worst} · ${r.agoS} s ago` }),
          ),
          "lab-loads-recent",
        ),
        list(
          tr({ fr: "Derniers épisodes", en: "Recent episodes" }),
          s.episodes.map((e) =>
            tr({
              fr: `${e.cls} ${e.why} · ${e.s} s · il y a ${e.agoS} s${e.works.length ? ` · ${e.works.slice(0, 2).join(", ")}` : ""}`,
              en: `${e.cls} ${e.why} · ${e.s} s · ${e.agoS} s ago${e.works.length ? ` · ${e.works.slice(0, 2).join(", ")}` : ""}`,
            }),
          ),
          "lab-loads-episodes",
        ),
        cal.phase === "idle"
          ? null
          : list(
              tr({ fr: "Calibration", en: "Calibration" }),
              [tr({ fr: `${cal.phase} · ${cal.ready}/${cal.total}`, en: `${cal.phase} · ${cal.ready}/${cal.total}` })],
              "lab-loads-calibration",
            ),
      ].filter((x): x is HTMLDivElement => x !== null),
    );
  }
}
