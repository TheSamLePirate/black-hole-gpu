// An FPV radio in the controllers' screen (PLAN-DRONE-SIM-AAA DS3c, ui/pads-screen.ts): its channels as the drone reads them — each
// function's channel and its µs, each switch's range lit when on —, its calibration (the wizard, input/radio-cal.ts: rest, sweep,
// each stick to its end, the arm switch, the mode switch, the turtle's), kept for its model (input/radios.ts), forgotten back to its
// preset. The screen's tick feeds it each frame (observe), its buttons drive the wizard; Escape stops a calibration first.

import { tr, type Text } from "../i18n";
import type { DeviceSnapshot } from "../input/axes";
import { type AuxFn, type RadioChannel, radioChannels, type StickFn } from "../input/radio";
import { CAL_OPTIONAL, CAL_STEPS, type CalStep, RadioCalibration } from "../input/radio-cal";
import type { RadioControls } from "../input/radios";
import { button, el, h } from "./kit";

const T = {
  radio: { fr: "Radio FPV", en: "FPV radio" },
  calibrated: { fr: "calibrée", en: "calibrated" },
  preset: {
    fr: "telle qu'elle vient (AETR, AUX1 armement, AUX2 mode, AUX3 tortue)",
    en: "as it comes (AETR, AUX1 arm, AUX2 mode, AUX3 turtle)",
  },
  calibrate: { fr: "Calibrer la radio", en: "Calibrate the radio" },
  reset: { fr: "Profil d'origine", en: "Original profile" },
  next: { fr: "Suivant", en: "Next" },
  skip: { fr: "Passer", en: "Skip" },
  cancel: { fr: "Annuler", en: "Cancel" },
  saved: { fr: "Radio calibrée : le drone la lit ainsi", en: "Radio calibrated: the drone reads it so" },
  forgot: { fr: "Radio revenue à son profil d'origine", en: "Radio back to its original profile" },
  waiting: { fr: "En attente du geste…", en: "Waiting for the move…" },
  stepOf: { fr: "Étape {n} sur {m}", en: "Step {n} of {m}" },
  help: {
    fr: "Le mode des manches (1 à 4) se règle sur la radio elle-même : ses voies sont déjà les fonctions. Les interrupteurs : armement, mode de vol, tortue, comme dans l'onglet Modes de Betaflight.",
    en: "The stick mode (1 to 4) is set on the radio itself: its channels are the functions already. Its switches: arm, flight mode, turtle, as in Betaflight's Modes tab.",
  },
  reversed: { fr: "inversée", en: "reversed" },
  high: { fr: "en haut", en: "high" },
  low: { fr: "en bas", en: "low" },
  positions: { fr: "{n} positions", en: "{n} positions" },
  channels: { fr: "{n} voies au repos", en: "{n} channels at rest" },
  ends: { fr: "les butées apprises", en: "the ends learnt" },
} satisfies Record<string, Text>;

/** each function's name */
const FN: Record<StickFn | AuxFn, Text> = {
  roll: { fr: "Roulis", en: "Roll" },
  pitch: { fr: "Tangage", en: "Pitch" },
  throttle: { fr: "Gaz", en: "Throttle" },
  yaw: { fr: "Lacet", en: "Yaw" },
  arm: { fr: "Armement", en: "Arm" },
  angle: { fr: "Angle", en: "Angle" },
  horizon: { fr: "Horizon", en: "Horizon" },
  turtle: { fr: "Tortue", en: "Turtle" },
};

/** each step's instruction */
const STEP: Record<Exclude<CalStep, "done">, Text> = {
  rest: {
    fr: "Manches au centre, gaz en bas, interrupteurs en position de repos (désarmé). Puis Suivant.",
    en: "Sticks centred, throttle down, switches at rest (disarmed). Then Next.",
  },
  sweep: {
    fr: "Faites faire aux deux manches le tour complet de leur course, deux ou trois fois. Puis Suivant.",
    en: "Move both sticks round their whole travel, two or three times. Then Next.",
  },
  throttle: { fr: "Gaz à fond (manche des gaz en haut), tenez-le, puis Suivant.", en: "Full throttle (its stick up), hold it, then Next." },
  roll: { fr: "Roulis à fond à droite, tenez-le, puis Suivant.", en: "Roll fully right, hold it, then Next." },
  pitch: {
    fr: "Tangage à fond vers l'avant (manche poussé), tenez-le, puis Suivant.",
    en: "Pitch fully forward (stick pushed), hold it, then Next.",
  },
  yaw: { fr: "Lacet à fond à droite, tenez-le, puis Suivant.", en: "Yaw fully right, hold it, then Next." },
  arm: { fr: "Basculez l'interrupteur d'armement sur « armé », puis Suivant.", en: "Flip the arm switch to “armed”, then Next." },
  mode: {
    fr: "Passez l'interrupteur de mode de vol par toutes ses positions (Angle, Horizon, Acro), puis Suivant — ou Passer.",
    en: "Move the flight mode switch through all its positions (Angle, Horizon, Acro), then Next — or Skip.",
  },
  turtle: {
    fr: "Basculez l'interrupteur du mode tortue, puis Suivant — ou Passer.",
    en: "Flip the turtle mode switch, then Next — or Skip.",
  },
};

const fill = (s: string, v: Record<string, number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => `${v[k] ?? ""}`);

/** What the last step took, in the player's words. */
export function seenText(cal: RadioCalibration): string {
  const s = cal.seen;
  if (!s) return "";
  if (s.fn === "rest") return fill(tr(T.channels), { n: s.channels ?? 0 });
  if (s.fn === "sweep") return tr(T.ends);
  const name = s.fn in FN ? tr(FN[s.fn as StickFn | AuxFn]) : s.fn === "mode" ? "Mode" : s.fn;
  const ch = s.axis !== undefined ? ` : CH${s.axis + 1}` : "";
  if (s.positions !== undefined) return `${name}${ch}, ${fill(tr(T.positions), { n: s.positions })}`;
  if (s.high !== undefined) return `${name}${ch} ${tr(s.high ? T.high : T.low)}`;
  return `${name}${ch}${s.reversed ? ` (${tr(T.reversed)})` : ""}`;
}

/** A channel's line: function, channel, µs (a switch: its range, lit when on; a reversed stick said). */
export function channelText(c: RadioChannel): string {
  const name = tr(FN[c.fn]);
  const range = c.range ? ` [${c.range[0]}–${c.range[1]}]` : "";
  return `${name} · CH${c.axis + 1} · ${c.us} µs${range}${c.invert ? ` · ${tr(T.reversed)}` : ""}`;
}

export class RadioPanel {
  /** the calibration under way (null: none) */
  cal: RadioCalibration | null = null;
  private table: HTMLElement | null = null;
  private nextBtn: HTMLButtonElement | null = null;
  private waiting: HTMLElement | null = null;

  constructor(
    private radios: RadioControls,
    private host: { rerender(): void; toast(text: string): void; reload?(): void },
  ) {}

  /** Escape while calibrating: the calibration stopped (true: Escape taken). */
  escape(): boolean {
    if (!this.cal) return false;
    this.cal = null;
    this.host.rerender();
    return true;
  }

  /** The radio's editor (the screen's right side). */
  render(dev: DeviceSnapshot): HTMLElement[] {
    const f = this.radios.find();
    const p = f && f.d.model === dev.model ? f.p : null;
    const head = h(
      "div",
      { class: "ps-head" },
      el("b", "", `${tr(T.radio)} · ${dev.name}`),
      el("small", "ps-tag", p?.calibrated ? tr(T.calibrated) : tr(T.preset)),
    );
    if (!this.cal) {
      head.append(
        button({
          label: tr(T.calibrate),
          kind: "primary",
          testid: "radio-calibrate",
          onClick: () => {
            this.cal = new RadioCalibration(dev.model, dev.name);
            this.host.rerender();
          },
        }),
      );
      if (p?.calibrated)
        head.append(
          button({
            label: tr(T.reset),
            testid: "radio-reset",
            onClick: () => {
              this.radios.forget(dev.model);
              this.host.toast(tr(T.forgot));
              this.host.rerender();
            },
          }),
        );
    }
    this.table = h("div", { class: "ps-radio", "data-testid": "radio-channels" });
    const out: HTMLElement[] = [head];
    if (this.cal) out.push(this.wizard());
    else out.push(el("p", "ps-none", tr(T.help)));
    out.push(this.table);
    this.tick(dev);
    return out;
  }

  /** The wizard's step: its instruction, what the last step took, Next (once seen), Skip (an optional step), Cancel. */
  private wizard(): HTMLElement {
    const c = this.cal!;
    const step = c.step as Exclude<CalStep, "done">;
    const n = CAL_STEPS.indexOf(step) + 1;
    this.nextBtn = button({
      label: tr(T.next),
      kind: "primary",
      testid: "radio-cal-next",
      onClick: () => this.next(),
    });
    this.waiting = el("small", "ps-listen", tr(T.waiting));
    const acts = h("div", { class: "ps-head" }, this.nextBtn);
    if (CAL_OPTIONAL.has(step))
      acts.append(
        button({
          label: tr(T.skip),
          testid: "radio-cal-skip",
          onClick: () => {
            c.skip();
            this.after();
          },
        }),
      );
    acts.append(button({ label: tr(T.cancel), testid: "radio-cal-cancel", onClick: () => this.escape() }), this.waiting);
    return h(
      "div",
      { class: "ps-wizard", "data-testid": "radio-wizard", "data-step": step },
      el("small", "ps-tag", fill(tr(T.stepOf), { n, m: CAL_STEPS.length - 1 })),
      el("p", "ps-step", tr(STEP[step])),
      c.seen ? el("p", "ps-seen", `✓ ${seenText(c)}`) : null,
      acts,
    );
  }

  private next() {
    if (!this.cal?.next()) return;
    this.after();
  }

  /** After a step: the wizard done — its profile kept, the drone reading it from now —, else the next step drawn. */
  private after() {
    const c = this.cal!;
    if (c.step === "done") {
      const p = c.profile();
      this.cal = null;
      if (p) {
        this.radios.save(p);
        this.host.toast(tr(T.saved));
      }
    }
    this.host.rerender();
  }

  /** Each frame: the calibration fed, Next lit once its step saw its move, the channels' table read. */
  tick(dev: DeviceSnapshot) {
    if (this.cal) {
      this.cal.observe(dev);
      const ok = this.cal.canNext();
      if (this.nextBtn) this.nextBtn.disabled = !ok;
      this.waiting?.classList.toggle("hidden", ok);
    }
    if (!this.table) return;
    const f = this.radios.find();
    if (!f || f.d.model !== dev.model) return;
    const rows = radioChannels(dev, f.p);
    if (this.table.childElementCount !== rows.length)
      this.table.replaceChildren(...rows.map((r) => el("div", `ps-ch${r.range ? " aux" : ""}`, "")));
    rows.forEach((r, i) => {
      const e = this.table!.children[i] as HTMLElement;
      const text = channelText(r);
      if (e.textContent !== text) e.textContent = text;
      e.classList.toggle("on", !!r.on);
      e.dataset.fn = r.fn;
    });
  }
}
