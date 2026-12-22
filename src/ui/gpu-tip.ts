// What the player is told when the game draws on a Windows laptop's integrated GPU (gpu-choice.ts, tier.ts
// windowsIntegratedGpu): Chrome on Windows runs WebGPU on the GPU it gave the whole browser, the integrated one on most
// laptops, whatever the page asks — and the page cannot change it. Three ways to the dedicated GPU, the player's to
// pick: Windows' graphics settings (the lasting one, kept through Chrome's updates), Chrome's (or Edge's)
// `#force-high-performance-gpu` flag (copied: a page cannot open chrome:// links), or a .reg file writing Windows'
// setting for Chrome and Edge (and its undo) — made in the page, nothing fetched.
// Shown: a line on the loading screen while the shaders compile (intro.ts gpuNote), a card on the title (until dismissed),
// the Settings › Graphics › Graphics card screen (always), a toast once the game shows in a start without the title — as
// soon as the adapter is known, never waiting for the first image (minutes away on such a chip) —, TARS's state
// (game/tools.ts); "fixed" (the next start on the dedicated GPU) confirmed once by a toast (main.ts).
import { t, type Text, tr } from "../i18n";
import { type GpuVerdict, gpuChoice } from "../gpu-choice";
import { button, el, h } from "./kit";

/** TARS's state and the diagnostic: one line, the way included */
export const gpuTipText = () =>
  t(
    "This PC draws on its integrated graphics: Chrome on Windows does not pick the dedicated GPU by itself. For it — a faster image and much shorter shader compiles —: Windows Settings › System › Display › Graphics › Google Chrome › High performance, then restart Chrome.",
  );

const T = {
  title: { fr: "Ce PC dessine sur sa puce graphique intégrée", en: "This PC draws on its integrated graphics" },
  lead: {
    fr: "Chrome sous Windows ne choisit pas la carte graphique dédiée (NVIDIA, AMD) tout seul, et une page web ne peut pas le faire à sa place. Si ce PC en a une, passez-y : l’image est bien plus fluide et les shaders compilent en quelques secondes au lieu de plusieurs minutes.",
    en: "Chrome on Windows does not pick the dedicated graphics card (NVIDIA, AMD) by itself, and a web page cannot do it for it. If this PC has one, move to it: a much smoother image, and shaders compiled in seconds instead of minutes.",
  },
  now: { fr: "Carte utilisée : {0}", en: "Drawing on: {0}" },
  way1: { fr: "1. Réglage Windows (recommandé, durable)", en: "1. Windows setting (recommended, lasting)" },
  way1Text: {
    fr: "Paramètres Windows › Système › Écran › Graphiques › Google Chrome (ou Microsoft Edge) › Hautes performances. Puis fermez toutes les fenêtres du navigateur et rouvrez-le.",
    en: "Windows Settings › System › Display › Graphics › Google Chrome (or Microsoft Edge) › High performance. Then close every browser window and open it again.",
  },
  way2: { fr: "2. Option du navigateur", en: "2. Browser flag" },
  way2Text: {
    fr: "Collez cette adresse dans la barre d’adresse, passez l’option sur « Enabled », puis « Relaunch » :",
    en: "Paste this address in the address bar, set the flag to « Enabled », then « Relaunch »:",
  },
  copy: { fr: "Copier l’adresse", en: "Copy the address" },
  copied: { fr: "Adresse copiée — collez-la dans la barre d’adresse", en: "Address copied — paste it in the address bar" },
  copyFail: { fr: "Copie impossible — tapez l’adresse à la main", en: "Could not copy — type the address by hand" },
  way3: { fr: "3. Fichier de réglage Windows (.reg)", en: "3. Windows settings file (.reg)" },
  way3Text: {
    fr: "Il écrit le réglage du point 1 pour Chrome et Edge (installés à leur place habituelle). Ouvrez-le, acceptez, puis relancez le navigateur. Windows avertira qu’il modifie le registre ; le second fichier annule.",
    en: "It writes point 1's setting for Chrome and Edge (installed in their usual place). Open it, accept, then restart the browser. Windows will warn that it changes the registry; the second file undoes it.",
  },
  reg: { fr: "Télécharger le .reg", en: "Download the .reg" },
  undo: { fr: "Annuler (.reg)", en: "Undo (.reg)" },
  after: {
    fr: "Au prochain lancement, KERR vous dira si la carte dédiée est bien utilisée.",
    en: "At the next start, KERR tells you whether the dedicated card is in use.",
  },
  dismiss: { fr: "Ne plus afficher", en: "Don't show again" },
  okTitle: { fr: "Carte graphique", en: "Graphics card" },
  okText: { fr: "KERR dessine sur : {0}.", en: "KERR draws on: {0}." },
  fixed: {
    fr: "Carte graphique dédiée activée ✓ — KERR dessine maintenant sur {0}.",
    en: "Dedicated graphics card on ✓ — KERR now draws on {0}.",
  },
  toast: {
    fr: "Ce PC dessine sur sa puce graphique intégrée : Paramètres › Graphismes › Carte graphique pour passer sur la carte dédiée.",
    en: "This PC draws on its integrated graphics: Settings › Graphics › Graphics card to move to the dedicated one.",
  },
  intro: {
    fr: "la première compilation y prend plusieurs minutes. Pour la carte dédiée : Paramètres Windows › Système › Écran › Graphiques › Google Chrome › Hautes performances, puis relancez Chrome (détails : Paramètres › Graphismes › Carte graphique).",
    en: "the first compile takes minutes on it. For the dedicated card: Windows Settings › System › Display › Graphics › Google Chrome › High performance, then restart Chrome (details: Settings › Graphics › Graphics card).",
  },
  rowHint: {
    fr: "Quelle carte dessine le jeu, et comment passer sur la carte dédiée d’un portable Windows.",
    en: "Which card draws the game, and how to move a Windows laptop to its dedicated one.",
  },
} satisfies Record<string, Text>;
export const GPU_TIP_TEXT = T;

const fill = (s: string, ...a: string[]) => a.reduce((x, v, i) => x.replace(`{${i}}`, v), s);

/** the flag's address in the browser it is: Edge's own, else Chrome's */
export const flagUrl = (ua = globalThis.navigator?.userAgent ?? "") =>
  `${/\bEdg\//.test(ua) ? "edge" : "chrome"}://flags/#force-high-performance-gpu`;

/** the browsers' usual places (64-bit Chrome, its older 32-bit place, Edge): a value for a program not there does nothing */
const EXES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];
const REG_KEY = "[HKEY_CURRENT_USER\\Software\\Microsoft\\DirectX\\UserGpuPreferences]";
const regPath = (p: string) => `"${p.replace(/\\/g, "\\\\")}"`;

/** The .reg file: Windows' per-program GPU preference ("GpuPreference=2;": high performance) — the same value Windows'
 *  graphics settings write. The undo deletes those values (the program back to Windows' choice). CRLF, ASCII. */
export function regFile(undo = false): string {
  const lines = [
    "Windows Registry Editor Version 5.00",
    "",
    REG_KEY,
    ...EXES.map((p) => `${regPath(p)}=${undo ? "-" : '"GpuPreference=2;"'}`),
    "",
  ];
  return lines.join("\r\n");
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/octet-stream" }));
  // (clicked unattached: Chrome downloads it — nothing mounted on the page)
  const a = h("a", { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export interface GpuHelpOptions {
  toast(text: string): void;
  /** the "don't show again" button (the title's card); none: the Settings' screen, always there */
  dismissable?: boolean;
}

/** The help's card for a verdict: the three ways (integrated), or the card in use (anything else). */
export function gpuHelp(v: GpuVerdict | null, o: GpuHelpOptions): HTMLElement {
  if (v?.kind !== "integrated")
    return h(
      "section",
      { class: "gpu-help gpu-ok", "data-testid": "gpu-help" },
      el("h3", "", tr(T.okTitle)),
      el("p", "", fill(tr(T.okText), v?.label ?? "?")),
    );
  const url = flagUrl();
  const copy = button({
    label: tr(T.copy),
    testid: "gpu-help-copy",
    onClick: () =>
      void navigator.clipboard?.writeText(url).then(
        () => o.toast(tr(T.copied)),
        () => o.toast(tr(T.copyFail)),
      ),
  });
  const reg = button({
    label: tr(T.reg),
    kind: "primary",
    testid: "gpu-help-reg",
    onClick: () => download("kerr-gpu-dedie.reg", regFile()),
  });
  const undo = button({ label: tr(T.undo), testid: "gpu-help-undo", onClick: () => download("kerr-gpu-annuler.reg", regFile(true)) });
  const dismiss = o.dismissable ? button({ label: tr(T.dismiss), testid: "gpu-help-dismiss", onClick: () => gpuChoice.dismiss() }) : null;
  return h(
    "section",
    { class: "gpu-help", "data-testid": "gpu-help", "data-gpu": v.which },
    el("h3", "", tr(T.title)),
    el("p", "gpu-lead", tr(T.lead)),
    el("p", "gpu-now", fill(tr(T.now), v.label)),
    el("h4", "", tr(T.way1)),
    el("p", "", tr(T.way1Text)),
    el("h4", "", tr(T.way2)),
    el("p", "", tr(T.way2Text)),
    h("div", { class: "gpu-row" }, el("code", "gpu-flag", url), copy),
    el("h4", "", tr(T.way3)),
    el("p", "", tr(T.way3Text)),
    h("div", { class: "gpu-row" }, reg, undo),
    el("p", "gpu-after", tr(T.after)),
    dismiss ? h("div", { class: "gpu-row gpu-end" }, dismiss) : null,
  );
}

/** the short card of the title: the title line and a "how" button opening the full help; null: nothing to say */
export function gpuTitleCard(v: GpuVerdict | null, open: () => void): HTMLElement | null {
  if (v?.kind !== "integrated" || v.dismissed) return null;
  const how = button({ label: tr({ fr: "Comment faire ›", en: "How ›" }), kind: "primary", testid: "title-gpu-how", onClick: open });
  how.classList.add("m-item");
  return h(
    "aside",
    { class: "gpu-card", "data-testid": "title-gpu", role: "note" },
    h(
      "span",
      { class: "gpu-card-text" },
      el("b", "", tr(T.title)),
      el("small", "", tr({ fr: "Une carte dédiée ira bien plus vite.", en: "A dedicated card is much faster." })),
    ),
    how,
  );
}

export const gpuToastText = () => tr(T.toast);
/** the loading screen's line (intro.ts gpuNote): while the shaders compile */
export const gpuIntroText = () => ({ title: tr(T.title), body: tr(T.intro) });
export const gpuFixedText = (label: string) => fill(tr(T.fixed), label);
export const gpuRowHint = () => tr(T.rowHint);
