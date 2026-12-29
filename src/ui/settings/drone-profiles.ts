// The drone's profiles and Betaflight's diff, a screen of Paramètres › Commandes (PLAN-DRONE-SIM-AAA §4.6, DS6): the settings now
// kept under a name, a profile taken back or forgotten; a Betaflight CLI `diff` pasted and taken (what it took, did not model,
// clamped, could not read — said); the settings written as a diff or the profiles as a JSON file; a JSON file's profiles kept;
// every drone setting back to its default. Every act is the drone's handle's (drone/api.ts — `__bh.drone`, TARS's `drone` tool):
// no second path. Its page is built again after each act (the list follows).

import type { DroneApi } from "../../drone/api";
import { TUNING_BY_KEY } from "../../drone/tuning";
import { t, tr, type Text } from "../../i18n";
import { el, h } from "../kit";
import type { MenuScreen } from "../menu/router";

const T = {
  title: { fr: "Drone : profils et Betaflight", en: "Drone: profiles and Betaflight" },
  saveAs: { fr: "Garder ces réglages sous un nom", en: "Keep these settings under a name" },
  namePh: { fr: "Nom du profil (ex. Freestyle nerveux)", en: "Profile name (e.g. Snappy freestyle)" },
  save: { fr: "Garder", en: "Keep" },
  take: { fr: "Prendre « {0} »", en: "Take « {0} »" },
  takeHint: {
    fr: "Ses rates, son contrôleur, son châssis et sa caméra deviennent les réglages du drone",
    en: "Its rates, controller, airframe and camera become the drone's settings",
  },
  forget: { fr: "Oublier", en: "Forget" },
  none: { fr: "Aucun profil gardé.", en: "No profile kept." },
  diff: { fr: "Coller un diff de Betaflight", en: "Paste a Betaflight diff" },
  diffPh: {
    fr: "Le texte de la commande diff (ou diff all) de la CLI de Betaflight",
    en: "The text of Betaflight's CLI diff (or diff all) command",
  },
  diffTake: { fr: "Prendre le diff", en: "Take the diff" },
  diffHint: {
    fr: "Ses rates, PID, filtres et boucle remplacent ceux du drone ; ce qu'il ne nomme pas revient au défaut de Betaflight ; le châssis et la caméra restent.",
    en: "Its rates, PIDs, filters and loop replace the drone's; what it does not name goes back to Betaflight's default; the airframe and camera stay.",
  },
  taken: { fr: "Pris", en: "Taken" },
  unknown: { fr: "Non modélisés par le jeu", en: "Not modelled by the game" },
  clamped: { fr: "Bornés", en: "Clamped" },
  rejected: { fr: "Lignes non lues", en: "Lines not read" },
  exportDiff: { fr: "Écrire les réglages en diff de Betaflight", en: "Write the settings as a Betaflight diff" },
  exportDiffHint: { fr: "À coller dans la CLI de Betaflight ; aussi téléchargé", en: "To paste into Betaflight's CLI; downloaded too" },
  exportJson: { fr: "Exporter les profils (JSON)", en: "Export the profiles (JSON)" },
  importJson: { fr: "Importer des profils (JSON)", en: "Import profiles (JSON)" },
  reset: { fr: "Revenir aux réglages par défaut", en: "Back to the default settings" },
  resetSure: { fr: "Sûr ? Appuyer encore pour tout remettre", en: "Sure? Press again to reset everything" },
  resetHint: {
    fr: "Betaflight par défaut et le 5″ : rates, contrôleur, châssis, caméra",
    en: "Betaflight's defaults and the 5″: rates, controller, airframe, camera",
  },
} satisfies Record<string, Text>;

/** A setting's name for the player: its label (drone/tuning.ts), the kind's and the loop's their own */
function labelOf(key: string): string {
  if (key === "droneRatesType") return t("Rates kind");
  if (key === "droneLoopKhz") return t("Controller loop");
  return t(TUNING_BY_KEY.get(key)?.label ?? key);
}

const fill = (s: string, ...v: string[]) => v.reduce((a, x, i) => a.replace(`{${i}}`, x), s);

/** A text handed to the player as a file. */
function download(name: string, text: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** The screen; `toast` says an act's result, `prompts` its footer (the settings' own). */
export function droneProfilesScreen(d: DroneApi, host: { toast(text: string): void; refresh(): void; prompts(): HTMLElement }): MenuScreen {
  let sure = false;
  let report: HTMLElement[] = [];
  return {
    id: "settings:drone-profiles",
    build: () => {
      const page = h("div", { class: "tt-page pls-page", "data-testid": "drone-profiles" });
      const list = h("nav", { class: "pls-list", "aria-label": tr(T.title) });
      // (its explanation: the help of the item focused, then the last act's report — kept while the focus moves: the page built
      // again after an act gives the focus back to its button, whose help must not wipe what the act said)
      const help = h("div", {});
      const said = h("div", { "data-testid": "drone-profiles-report" }, ...report);
      const about = h("aside", { class: "pls-explain", "aria-live": "polite", "data-testid": "drone-profiles-about" }, help, said);
      const say = (title: Text, text: Text | string, extra: HTMLElement[] = []) =>
        help.replaceChildren(
          el("h3", "tt-preview-title", tr(title)),
          el("p", "pls-help", typeof text === "string" ? text : tr(text)),
          ...extra,
        );
      const act = (testid: string, label: string, go: () => void, hint?: string) => {
        const b = h(
          "button",
          { class: "m-item tt-act", type: "button", "data-testid": `drone-profiles-${testid}`, "data-focus-id": testid },
          h("span", { class: "tt-act-row" }, el("span", "", label)),
          hint ? el("small", "", hint) : null,
        );
        b.addEventListener("click", go);
        if (hint) b.addEventListener("focus", () => say({ fr: label, en: label }, hint));
        return b;
      };
      const done = (said: string) => {
        host.toast(said);
        host.refresh();
      };
      const rows: HTMLElement[] = [];
      // the settings kept under a name
      rows.push(el("h4", "tt-group", tr(T.saveAs)));
      const name = h("input", {
        class: "tt-search pls-search",
        type: "text",
        maxlength: "40",
        placeholder: tr(T.namePh),
        "data-testid": "drone-profiles-name",
      }) as HTMLInputElement;
      rows.push(
        name,
        act("save", tr(T.save), () => done(d.profile("save", name.value))),
      );
      // the profiles kept
      const names = d.profiles();
      if (!names.length) rows.push(el("p", "tt-empty", tr(T.none)));
      for (const n of names)
        rows.push(
          h(
            "div",
            { class: "pls-pair" },
            act(`take-${n}`, fill(tr(T.take), n), () => done(d.profile("load", n)), tr(T.takeHint)),
            act(`forget-${n}`, tr(T.forget), () => done(d.profile("delete", n))),
          ),
        );
      // Betaflight's diff pasted
      rows.push(el("h4", "tt-group", tr(T.diff)));
      const text = h("textarea", {
        class: "pls-diff",
        rows: "6",
        placeholder: tr(T.diffPh),
        "data-testid": "drone-profiles-diff",
      }) as HTMLTextAreaElement;
      text.addEventListener("focus", () => say(T.diff, T.diffHint));
      rows.push(
        text,
        act(
          "diff-take",
          tr(T.diffTake),
          () => {
            const r = d.importDiff(text.value);
            const part = (label: Text, xs: string[]) =>
              xs.length ? [el("p", "pz-k", `${tr(label)} (${xs.length})`), el("p", "pls-note", xs.join(", "))] : [];
            report = [
              ...part(T.taken, r.taken.map(labelOf)),
              ...part(T.unknown, r.unknown),
              ...part(T.clamped, r.clamped),
              ...part(T.rejected, r.rejected),
            ];
            done(r.said);
          },
          tr(T.diffHint),
        ),
      );
      // written out
      rows.push(
        el("h4", "tt-group", tr(T.exportDiff)),
        act(
          "diff-export",
          tr(T.exportDiff),
          () => {
            const diff = d.exportDiff();
            download("drone-betaflight-diff.txt", diff, "text/plain");
            say(T.exportDiff, T.exportDiffHint, [h("pre", { class: "pls-diff-out", "data-testid": "drone-profiles-diff-out" }, diff)]);
          },
          tr(T.exportDiffHint),
        ),
        act("json-export", tr(T.exportJson), () => download("drone-profiles.json", d.exportProfiles(), "application/json")),
      );
      const file = h("input", {
        type: "file",
        accept: "application/json,.json",
        hidden: "",
        "data-testid": "drone-profiles-file",
      }) as HTMLInputElement;
      file.addEventListener("change", async () => {
        const f = file.files?.[0];
        if (!f) return;
        const r = d.importProfiles(await f.text());
        report = r.problems.length ? [el("p", "pls-note", r.problems.join(" · "))] : [];
        done(r.said);
      });
      rows.push(
        act("json-import", tr(T.importJson), () => file.click()),
        file,
      );
      // back to the defaults (twice: sure)
      rows.push(
        act(
          "reset",
          tr(sure ? T.resetSure : T.reset),
          () => {
            if (!sure) {
              sure = true;
              return host.refresh();
            }
            sure = false;
            done(d.resetTuning());
          },
          tr(T.resetHint),
        ),
      );
      list.replaceChildren(...rows);
      say(T.title, T.diffHint);
      page.append(
        h("header", { class: "pls-head" }, h("h2", { class: "pz-title" }, tr(T.title))),
        h("div", { class: "pls-body" }, h("div", { class: "pls-side" }, list), about),
        host.prompts(),
      );
      return page;
    },
    leave: () => {
      sure = false;
      report = [];
    },
  };
}
