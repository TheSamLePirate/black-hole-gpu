// The game cannot start — no WebGPU, a graphics device refused, no first image — or stopped for good (main.ts fail()): said on a page
// of its own, in the menus' language: what happened in plain words, what to do, the technical cause under a fold, the diagnostic and
// a reload. Over the page's element #error; the emblem's picture (the black hole's Worker may be what failed).

import markUrl from "../../assets/title/kerr-mark.webp";
import { type Text, tr } from "../i18n";
import { button, el, h } from "./kit";

const T = {
  noGpu: { fr: "Ce navigateur ne peut pas dessiner KERR", en: "This browser cannot draw KERR" },
  noGpuText: {
    fr: "Le jeu trace la lumière sur la carte graphique, par WebGPU. Ouvrez cette page dans un navigateur qui l'a :",
    en: "The game traces light on the graphics card, through WebGPU. Open this page in a browser that has it:",
  },
  browsers: {
    fr: "Chrome ou Edge 113, Safari 26, Firefox 141 — ou plus récents",
    en: "Chrome or Edge 113, Safari 26, Firefox 141 — or later",
  },
  stopped: { fr: "Le jeu n'a pas pu démarrer", en: "The game could not start" },
  stoppedText: {
    fr: "La carte graphique ou le navigateur a refusé une étape du démarrage. Recharger la page suffit souvent ; sinon, mettez à jour le navigateur et le pilote graphique.",
    en: "The graphics card or the browser refused a step of the start. Reloading the page is often enough; if not, update the browser and the graphics driver.",
  },
  lost: { fr: "La carte graphique s'est arrêtée", en: "The graphics card stopped" },
  cause: { fr: "La cause, telle que le navigateur la dit", en: "The cause, as the browser says it" },
  reload: { fr: "Recharger", en: "Reload" },
  diagnostic: { fr: "Télécharger le diagnostic graphique", en: "Download graphics diagnostic" },
} satisfies Record<string, Text>;

/** The page filled and shown; `cause`: the error's own words — `lost` (the game was running): they say what was saved, shown whole. */
export function showStartFailure(root: HTMLElement, cause: string, o: { diagnostic(): void; webgpu?: boolean; lost?: boolean }) {
  const none = o.webgpu === false;
  const reload = button({ label: tr(T.reload), kind: "primary", onClick: () => location.reload() });
  const diag = button({ label: tr(T.diagnostic), onClick: () => o.diagnostic() });
  for (const b of [reload, diag]) b.classList.add("error-reload");
  root.replaceChildren(
    h(
      "div",
      { class: "sf-page", role: "alert" },
      h("img", { class: "sf-mark", src: markUrl, alt: "" }),
      el("h1", "sf-title", tr(o.lost ? T.lost : none ? T.noGpu : T.stopped)),
      el("p", "sf-text", o.lost ? cause : tr(none ? T.noGpuText : T.stoppedText)),
      none && !o.lost ? el("p", "sf-browsers", tr(T.browsers)) : null,
      h("div", { class: "sf-acts" }, reload, diag),
      o.lost ? null : h("details", { class: "sf-cause" }, el("summary", "", tr(T.cause)), el("pre", "", cause)),
    ),
  );
  root.hidden = false;
}
