// The interface's language: French for a French browser, English otherwise — or the one chosen and
// kept (kerr.lang). Texts are pairs written where they are used: tr({ fr: "…", en: "…" }).
import { store } from "./util/storage";
import frBodies from "./i18n/fr-bodies";
import frFc from "./i18n/fr-fc";
import frHud from "./i18n/fr-hud";
import frPlace from "./i18n/fr-place";
import frAssist from "./i18n/fr-assist";
import frPwa from "./i18n/fr-pwa";
import frMain from "./i18n/fr-main";
import frSettings from "./i18n/fr-settings";
import frCockpit from "./i18n/fr-cockpit";
import frTars from "./i18n/fr-tars";
import frVoices from "./i18n/fr-voices";
import frModes from "./i18n/fr-modes";
import frRoute from "./i18n/fr-route";
import frNet from "./i18n/fr-net";
import frAero from "./i18n/fr-aero";
import frRadar from "./i18n/fr-radar";
import frFlight from "./i18n/fr-flight";
import frMission from "./i18n/fr-mission";
import frProcedures from "./i18n/fr-procedures";
import frAar from "./i18n/fr-aar";
import frWar from "./i18n/fr-war";
import frGiants from "./i18n/fr-giants";
import frInstructor from "./i18n/fr-instructor";
import frCopilot from "./i18n/fr-copilot";
import frCourse from "./i18n/fr-course";
import frRadio from "./i18n/fr-radio";
import frViews from "./i18n/fr-views";
import frSound from "./i18n/fr-sound";
import frCamera from "./i18n/fr-camera";
import frJetpad from "./i18n/fr-jetpad";
import frReplay from "./i18n/fr-replay";
import frNetSpace from "./i18n/fr-netspace";
import frSpaceMissions from "./i18n/fr-spacemissions";
import frSpaceSchool from "./i18n/fr-spaceschool";
import frTools from "./i18n/fr-tools";
import frA320 from "./i18n/fr-a320";
import frA320Deck from "./i18n/fr-a320-deck";
import frA320Ground from "./i18n/fr-a320-ground";
import frShuttle from "./i18n/fr-shuttle";
import frDrone from "./i18n/fr-drone";
import frObc from "./i18n/fr-obc";
import frPupitre from "./i18n/fr-pupitre";
import frGis from "./i18n/fr-gis";
import frScanner from "./i18n/fr-scanner";
import frSoho from "./i18n/fr-soho";
import frHeli from "./i18n/fr-heli";
import frLighthouses from "./i18n/fr-lighthouses";

export type Lang = "fr" | "en";
export type Text = Record<Lang, string>;

function initial(): Lang {
  const kept = store.get("kerr.lang");
  if (kept === "fr" || kept === "en") return kept;
  const nav = typeof navigator !== "undefined" ? navigator.language : "en";
  return (nav ?? "en").toLowerCase().startsWith("fr") ? "fr" : "en";
}

export let lang: Lang = initial();
// (the page says its language: screen readers, hyphenation, the browser's translation offer)
if (typeof document !== "undefined") document.documentElement.lang = lang;

const langListeners = new Set<(l: Lang) => void>();

/** Chooses the language (kept for the next visits): the page says it, the menus listening redraw themselves
 *  (PLAN-TITRE-AAA E9b — what was built before in the other language follows at the next load). */
export function setLang(l: Lang) {
  if (l === lang) return;
  lang = l;
  store.set("kerr.lang", l);
  if (typeof document !== "undefined") document.documentElement.lang = l;
  for (const f of [...langListeners]) f(l);
}

/** Told when the language changes (a menu redrawing itself); the unsubscription returned. */
export function onLangChange(f: (l: Lang) => void): () => void {
  langListeners.add(f);
  return () => langListeners.delete(f);
}

/** A text in the interface's language. */
export const tr = (t: Text) => t[lang];

// ------------------------------------------------------------------------------------ the dictionary
// The interface's long-standing English texts (the settings, the help, the messages) are translated in
// dictionaries keyed by the English (src/i18n/*.ts): t("…") gives the French where there is one, the
// English otherwise — a text not yet translated still shows, in English.

const FR = new Map<string, string>();
/** The French dictionary (read by the tests). */
export const FRENCH: ReadonlyMap<string, string> = FR;

/** Adds French for English texts. */
export function addFrench(d: Record<string, string>) {
  for (const [k, v] of Object.entries(d)) FR.set(k, v);
}

/** An English text of the interface, in its language. */
export const t = (en: string) => (lang === "fr" ? (FR.get(en) ?? en) : en);

/** With values: {0}, {1}… in the English and in its translation. */
export const tf = (en: string, ...v: (string | number)[]) => {
  let said = t(en);
  if (lang === "fr" && v.some((x) => typeof x === "string" && (ARTICLE[x] || ELIDED.has(x))))
    said = said.replace(/(?<![\p{L}'’])(de|à|sur|sous|vers|dans|avec|depuis) \{(\d)\}/giu, (_, prep: string, i: string) =>
      frWith(prep, String(v[Number(i)])),
    );
  return said.replace(/\{(\d)\}/g, (_, i: string) => String(v[Number(i)]));
};

/** The bodies French gives an article, and those it elides before: « au-dessus de Terre » was read on 29 Dec 2026. */
const ARTICLE: Record<string, "la" | "le"> = { Terre: "la", Lune: "la", Soleil: "le" };
const ELIDED = new Set(["Europe", "Encelade", "Io", "Uranus", "Obéron", "Ariel", "Umbriel"]);
/** A preposition and what follows it, as French says them: « de la Terre », « du Soleil », « au Soleil », « d'Europe ». */
export function frWith(prep: string, x: string): string {
  const a = ARTICLE[x];
  const p = prep.toLowerCase();
  if (a === "le" && p === "de") return `${prep[0]}u ${x}`;
  if (a === "le" && p === "à") return `${prep === "À" ? "Au" : "au"} ${x}`;
  if (a) return `${prep} ${a} ${x}`;
  if (p === "de" && ELIDED.has(x)) return `${prep[0]}'${x}`;
  return `${prep} ${x}`;
}

/** the language's way of writing numbers: « 7,178 » in English, « 7 178 » in French */
export const numLocale = () => (lang === "fr" ? "fr-FR" : "en-US");
/** a number in the interface's language: so many decimals, the thousands apart */
export const num = (x: number, digits = 0) =>
  x.toLocaleString(numLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** the units French writes its own way: a day « j », years « ans », an astronomical unit « UA », a light-year « al » */
export const dayU = () => (lang === "fr" ? "j" : "d");
export const yearU = () => (lang === "fr" ? "ans" : "y");
export const auU = () => (lang === "fr" ? "UA" : "AU");
export const lyU = () => (lang === "fr" ? "al" : "ly");

/** Is there French for it (the tests: what is left to translate). */
export const hasFrench = (en: string) => FR.has(en);

// (built once, at the first need: the French back to its English; the texts with values as patterns both ways)
let back: Map<string, string> | null = null;
let shapes: { en: RegExp; fr: RegExp; enT: string; frT: string }[] | null = null;
const shape = (t: string) => new RegExp(`^${t.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\d)\}/g, "(?<v$1>.+?)")}$`, "s");
/**
 * A text of the game said in another language (`to`), whichever it was written in: a dictionary's English to its French,
 * its French back to its English, a text with values ({0}, {1}…) matched by its pattern and its values carried over. A
 * text the dictionaries do not know comes back as it is. (The crew console's answers in its own language — ui/crew-exec.ts.)
 */
export function translateTo(text: string, to: Lang, depth = 0): string {
  if (!text) return text;
  if (to === "fr" && FR.has(text)) return FR.get(text)!;
  if (!back) {
    back = new Map();
    shapes = [];
    for (const [en, fr] of FR) {
      if (!back.has(fr)) back.set(fr, en);
      if (ARTICLE[fr]) back.set(`${ARTICLE[fr]} ${fr}`, en);
      // (a value twice in one text: no pattern for it — named groups are unique)
      if (/\{\d\}/.test(en))
        try {
          shapes.push({ en: shape(en), fr: shape(fr), enT: en, frT: fr });
        } catch {}
    }
    // (the most telling first: the pattern with the most words of its own — "{0}" alone would take anything)
    const lit = (t: string) => t.replace(/\{\d\}/g, "").length;
    shapes = shapes.filter((x) => lit(x.enT) >= 4).sort((a, b) => lit(b.enT) - lit(a.enT));
  }
  if (to === "en" && back.has(text)) return back.get(text)!;
  if (to === "en" && FR.has(text)) return text;
  if (to === "fr" && back.has(text)) return text;
  for (const s of shapes!) {
    const m = (to === "fr" ? s.en : s.fr).exec(text);
    // (its own words half the text at least: a loose pattern — "{0} the {1}" — never takes a sentence it is not)
    if (!m?.groups || (to === "fr" ? s.enT : s.frT).replace(/\{\d\}/g, "").length < text.length * 0.5) continue;
    const g = m.groups;
    // (its values said in the language too — "right hose" in a tanker's line —, once deep)
    return (to === "fr" ? s.frT : s.enT).replace(/\{(\d)\}/g, (_, i: string) =>
      depth ? (g[`v${i}`] ?? "") : translateTo(g[`v${i}`] ?? "", to, 1),
    );
  }
  return text;
}

addFrench(frSettings);
addFrench(frCamera);
addFrench(frSpaceSchool);
addFrench(frTools);
addFrench(frA320);
addFrench(frA320Deck);
addFrench(frA320Ground);
addFrench(frShuttle);
addFrench(frHeli);
addFrench(frDrone);
addFrench(frSpaceMissions);
addFrench(frNetSpace);
addFrench(frCockpit);
addFrench(frTars);
addFrench(frVoices);
addFrench(frModes);
addFrench(frRoute);
addFrench(frNet);
addFrench(frAero);
addFrench(frRadar);
addFrench(frFlight);
addFrench(frMission);
addFrench(frProcedures);
addFrench(frAar);
addFrench(frWar);
addFrench(frGiants);
addFrench(frInstructor);
addFrench(frCopilot);
addFrench(frCourse);
addFrench(frRadio);
addFrench(frViews);
addFrench(frSound);
addFrench(frJetpad);
addFrench(frReplay);
addFrench(frMain);
addFrench(frHud);
addFrench(frPlace);
addFrench(frAssist);
addFrench(frPwa);
addFrench(frFc);
addFrench(frBodies);
addFrench(frObc);
addFrench(frPupitre);
addFrench(frGis);
addFrench(frScanner);
addFrench(frSoho);
addFrench(frLighthouses);
