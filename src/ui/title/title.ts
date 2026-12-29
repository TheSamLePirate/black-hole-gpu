// The title screen (PLAN-TITRE-AAA E2): built at the page's start, before the graphics — usable while the game
// loads. The emblem and the name (the intro's, glided here), Continue, the four ways to play as cards, More… and
// Settings; a mode's screen lists what to launch in it. A launch chosen before the game is there is kept and run
// as soon as it is (attach(): before the first image — its scene then the only one compiled), the intro saying it
// meanwhile. Screens by ui/menu/router.ts (the focus in two dimensions, Escape / B back, the controller's every
// button), prompts by the device used last.

import type { HeliTaskId } from "../../heli/tasks";
import markUrl from "../../../assets/title/kerr-mark.webp";
import { dayU, lang, onLangChange, setLang, t, tr, type Text } from "../../i18n";
import { autosave, type GameSave, slots } from "../../game/save";
import { button, el, h } from "../kit";
import type { MenuAction } from "../menu/actions";
import { glyph, onInputChange, watchInput } from "../menu/glyphs";
import { type MenuScreen, MenuRouter } from "../menu/router";
import { SCENE_THUMBS } from "../scene-thumbs";
import { AIRPORTS, type Activity, localHour, MODES, type ModeId, MORE, type Mode, type TitleGame, type VesselChoice } from "./activities";
import { geocode, parseCoords } from "../../game/geocode";
import { aircraftArt, FIELD_ART, hourArt, MODE_ART, sceneArt, type Turntable, turntable, weatherArt } from "./art";
import {
  type FootChoice,
  type FootPlace,
  footLine,
  HOUR_OF,
  keepFoot,
  kindName,
  lastFoot,
  placeCoords,
  placesOf,
  WORLDS,
  type World,
} from "./foot";
import { FREE_TABS, type FreeTab, freeScenes, sceneSlug } from "./free";
import {
  AIRCRAFT,
  airportSearch,
  challengeItems,
  combatItems,
  cycle,
  FIELDS,
  fieldLabel,
  FIGURE_HOWS,
  type FigureHow,
  type FlightChoice,
  FUELS,
  flightLine,
  HOURS,
  keepFlight,
  LESSON_HOWS,
  type LessonHow,
  lastFlight,
  lessonItems,
  type PlaneItem,
  startsOf,
  WEATHERS,
} from "./plane";
import { type Globe, globe } from "./globe";
import { AIRPORT_ART, planeArt } from "./key-art";
import { stage, type StagePicture } from "./stage";
import type { EntryShow } from "../entry";
import type { TipSet } from "../pausemenu";
import { CREDITS, whoOf } from "./credits";
import { CRAFT, launchShip, type ShipItem, sheetLines, shipItems } from "./ship";
import { DRONES, type DroneItem, droneItems, droneSheetLines, launchDrone } from "./drone";
import type { DronePresetId } from "../../drone/tuning";
import { gpuChoice } from "../../gpu-choice";
import { gpuHelp, gpuTitleCard } from "../gpu-tip";

/** By plane's tabs (E4) */
type PlaneTab = "free" | "combat" | "school" | "challenges";
const PLANE_TABS: { id: PlaneTab; label: Text }[] = [
  { id: "free", label: { fr: "Vol libre", en: "Free flight" } },
  { id: "combat", label: { fr: "Combat", en: "Combat" } },
  { id: "school", label: { fr: "École de vol", en: "Flight school" } },
  { id: "challenges", label: { fr: "Défis", en: "Challenges" } },
];
const P = {
  aircraft: { fr: "Avion", en: "Aircraft" },
  field: { fr: "Aérodrome", en: "Airfield" },
  start: { fr: "Départ", en: "Start" },
  hour: { fr: "Heure", en: "Hour" },
  weather: { fr: "Météo", en: "Weather" },
  fuel: { fr: "Carburant", en: "Fuel" },
  fly: { fr: "Lancer le vol", en: "Fly" },
  flyHint: { fr: "L'avion choisi, là et comme réglé", en: "The aircraft chosen, there and as set" },
  how: { fr: "Comment", en: "How" },
  tab: { fr: "Onglet", en: "Tab" },
  search: { fr: "Chercher un aéroport du monde (OACI, IATA, nom, ville)", en: "Find an airport of the world (ICAO, IATA, name, town)" },
  fieldTitle: { fr: "L'aérodrome", en: "The airfield" },
  sites: { fr: "Sites du jeu", en: "The game's sites" },
  world: { fr: "Aéroports du monde", en: "Airports of the world" },
  anyCode: { fr: "Ce code, tel quel", en: "This code, as it is" },
  anyCodeHint: {
    fr: "N'importe quel aérodrome du monde par son code (OurAirports)",
    en: "Any airfield of the world by its code (OurAirports)",
  },
  freeText: {
    fr: "L'avion choisi à l'aérodrome choisi — n'importe quel aéroport du monde —, aligné sur sa piste en service, en finale ou en croisière, à l'heure de son propre jour, sous la météo choisie.",
    en: "The aircraft chosen at the airfield chosen — any airport of the world —, lined up on its runway in use, on final or cruising, at the hour of its own day, under the weather chosen.",
  },
} satisfies Record<string, Text>;

/** a way to play's tips on the way in (E10): By plane's the F-35's */
const TIPS_OF: Record<ModeId, TipSet> = { foot: "foot", plane: "jet", drone: "drone", ship: "ship", free: "free", airport: "free" };

/** On foot's and the free camera's words (E6) */
const F = {
  world: { fr: "Monde", en: "World" },
  place: { fr: "Lieu", en: "Place" },
  hour: { fr: "Heure", en: "Hour" },
  weather: { fr: "Météo", en: "Weather" },
  go: { fr: "Marcher", en: "Walk" },
  goHint: { fr: "Le vaisseau posé à côté, l'astronaute dehors", en: "The ship set down beside, the astronaut outside" },
  atlas: { fr: "Choisir sur l'Atlas…", en: "Choose on the Atlas…" },
  atlasHint: { fr: "La carte du monde : n'importe où, n'importe quelle adresse", en: "The world's map: anywhere, any address" },
  search: { fr: "Un lieu, une adresse, des coordonnées…", en: "A place, an address, coordinates…" },
  searchOff: { fr: "Un lieu, des coordonnées…", en: "A place, coordinates…" },
  placeTitle: { fr: "Le lieu", en: "The place" },
  addresses: { fr: "Adresses", en: "Addresses" },
  searching: { fr: "Recherche des adresses…", en: "Searching the addresses…" },
  noAddress: { fr: "Aucune adresse trouvée", en: "No address found" },
  point: { fr: "Ces coordonnées", en: "These coordinates" },
  view: { fr: "Voir", en: "View" },
  tab: { fr: "Onglet", en: "Tab" },
} satisfies Record<string, Text>;

/** More…'s and the credits' words (E7) */
const M = {
  play: { fr: "Jouer", en: "Play" },
  make: { fr: "Créer", en: "Create" },
  together: { fr: "Ensemble", en: "Together" },
  learn: { fr: "Apprendre", en: "Learn" },
  measure: { fr: "Mesurer", en: "Measure" },
  game: { fr: "Le jeu", en: "The game" },
  howTo: { fr: "Comment jouer", en: "How to play" },
  howToHint: { fr: "Le guide, mode par mode (une page à part)", en: "The guide, mode by mode (a page of its own)" },
  guides: { fr: "Guides des appareils", en: "Craft guides" },
  guidesHint: {
    fr: "Un guide complet par appareil : poste, HUD, touches, automatismes, procédures, modes de jeu (une page à part)",
    en: "A complete guide for each craft: cockpit, HUD, keys, autopilots, procedures, game modes (a page of its own, in French)",
  },
  discover: { fr: "Découvrir", en: "Discover" },
  discoverHint: {
    fr: "La physique derrière les images : Kerr, le disque, le trou de ver",
    en: "The physics behind the pictures: Kerr, the disk, the wormhole",
  },
  credits: { fr: "Crédits", en: "Credits" },
  creditsHint: { fr: "Qui a fait le jeu, et tout ce sur quoi il repose", en: "Who made the game, and everything it is built on" },
  language: { fr: "Langue", en: "Language" },
  languageHint: {
    fr: "Les menus changent tout de suite ; le HUD et les panneaux du jeu déjà ouverts, au prochain chargement",
    en: "The menus change at once; the game's HUD and panels already built, at the next load",
  },
  benchTitle: { fr: "Kerr Bench", en: "Kerr Bench" },
  benchText: {
    fr: "La page va se recharger pour mesurer cette machine : le tracé de rayons à chaque profondeur, puis les mondes, les vaisseaux, la météo et les vols. La partie en cours est sauvegardée.",
    en: "The page will reload to measure this machine: the ray tracer at each depth, then the worlds, the craft, the weather and the flights. The game in progress is saved.",
  },
  benchGo: { fr: "Lancer la mesure", en: "Start measuring" },
  cancel: { fr: "Annuler", en: "Cancel" },
  thanks: { fr: "Merci d'avoir joué", en: "Thank you for playing" },
  skip: { fr: "Passer", en: "Skip" },
} satisfies Record<string, Text>;

/** By drone's words (DS14) */
const DR = {
  where: { fr: "Où voler", en: "Where to fly" },
  races: { fr: "Courses", en: "Races" },
  lessons: { fr: "Leçons", en: "Lessons" },
  more: { fr: "Plus", en: "More" },
  drone: { fr: "Drone", en: "Drone" },
  controls: { fr: "Commandes", en: "Controls" },
  controlsHint: {
    fr: "Le clavier, la manette, la radio FPV, la Flypad : leurs touches pour le drone",
    en: "The keyboard, the pad, the FPV radio, the Flypad: their keys for the drone",
  },
} satisfies Record<string, Text>;

/** By ship's words (E5) */
const S = {
  where: { fr: "Destinations", en: "Destinations" },
  missions: { fr: "Missions", en: "Missions" },
  scenes: { fr: "Scènes", en: "Scenes" },
  more: { fr: "Ailleurs", en: "Elsewhere" },
  craft: { fr: "Vaisseau", en: "Craft" },
} satisfies Record<string, Text>;

const T = {
  tagline: { fr: "Un vol à travers l'espace-temps de Kerr — jusqu'à Gargantua", en: "A flight through Kerr spacetime — on to Gargantua" },
  continue: { fr: "Continuer", en: "Continue" },
  more: { fr: "Plus…", en: "More…" },
  settings: { fr: "Réglages", en: "Settings" },
  load: { fr: "Charger une partie", en: "Load a game" },
  loadHint: { fr: "La sauvegarde automatique et les vôtres", en: "The autosave and your own" },
  auto: { fr: "Sauvegarde automatique", en: "Autosave" },
  none: { fr: "Aucune sauvegarde pour l'instant.", en: "No saved game yet." },
  choose: { fr: "Choisir", en: "Choose" },
  launch: { fr: "Lancer", en: "Launch" },
  back: { fr: "Retour", en: "Back" },
  vessel: { fr: "Vaisseau", en: "Craft" },
  menu: { fr: "Menu principal", en: "Main menu" },
  ago: { fr: "il y a {0}", en: "{0} ago" },
  now: { fr: "à l'instant", en: "just now" },
  lead: { fr: "La partie en cours", en: "The game in progress" },
} satisfies Record<string, Text>;

/** how long ago, in a few words */
export function agoText(ms: number, l = lang): string {
  const s = Math.max(0, ms / 1000);
  const fr = l === "fr";
  if (s < 60) return fr ? T.now.fr : T.now.en;
  const v =
    s < 3600
      ? `${Math.round(s / 60)} min`
      : s < 86400
        ? `${Math.round(s / 3600)} h`
        : fr
          ? `${Math.round(s / 86400)} j`
          : `${Math.round(s / 86400)} ${dayU()}`;
  return (fr ? T.ago.fr : T.ago.en).replace("{0}", v);
}

/** a saved game's line in the page's language: its state's words, its date (the save keeps them as the game wrote them) */
export function saveLine(summary: string, l = lang): string {
  return summary
    .split(" · ")
    .map((p) => {
      const d = /^(\d{4})-(\d\d)-(\d\d) (\d\d:\d\d)$/.exec(p);
      if (d) {
        const day = new Date(Date.UTC(+d[1]!, +d[2]! - 1, +d[3]!));
        const o = { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" } as const;
        return `${day.toLocaleDateString(l === "fr" ? "fr-FR" : "en-GB", o)}, ${d[4]}`;
      }
      const state = /^([A-Z][A-Z ]*[A-Z])( .*)?$/.exec(p);
      return state ? `${t(state[1]!)}${state[2] ?? ""}` : p;
    })
    .join(" · ");
}

/** Continue's two lines: where the craft is; the game's own date, and when it was saved */
function saveParts(summary: string, when: string): { line: string; when: string } {
  const parts = saveLine(summary).split(" · ");
  const date = parts.length > 1 ? parts.pop()! : null;
  return { line: parts.join(" · "), when: date ? `${date} · ${when}` : when };
}

export interface TitleDeps {
  /** the build's version (the foot) */
  version(): string;
  /** the simulation held (true) or running again — once the game is there */
  hold(on: boolean): void;
  /** a launch chosen before the game is there: said meanwhile (null: none any more) */
  waiting(label: string | null): void;
  /** the game in progress, in a line (null: none started yet) */
  current(): string | null;
  /** the way into the game (ui/entry.ts, E10): the launch under a fade to black, a scene loading screen, the HUD's
   *  start — none: at once */
  entry?(show: EntryShow, launch: () => void): Promise<void>;
  /** CM3 (docs/PLAN-CHARGEMENT-MONDE.md): the place a launch would start from, as soon as the title knows it — By plane › Free
   *  flight's airfield (and its start), On foot's place on the Earth —: the Earth's maps and its relief asked meanwhile; null
   *  when none any more (another mode, another tab, the title closed without that launch) */
  depart?(at: TitleDeparture | null): void;
  /** the title closed (the black hole behind it stopped: src/intro/intro.ts) — `aside`: for a moment, open again soon */
  closed?(aside: boolean): void;
  /** the title open (its element) */
  opened?(root: HTMLElement): void;
  /** a screen whose own picture fills the page (the black hole behind it not drawn meanwhile), or not */
  covered?(on: boolean): void;
  /** a short message (the GPU help's "address copied") */
  toast?(text: string): void;
}

/** CM3: a departure known on the title — an airfield (its code, the start chosen) or a place on the Earth [°] */
export type TitleDeparture = { field: string; start: string } | { lat: number; lon: number };

export class TitleScreen {
  private root: HTMLElement | null = null;
  private router: MenuRouter | null = null;
  private game: TitleGame | null = null;
  /** the ship list's kernels last asked ahead (their paths, joined): a focus on the same order asks nothing again */
  private shipAheadSent = "";
  /** a launch chosen before the game was there */
  private queued: { a: Activity; vessel: VesselChoice } | null = null;
  /** a game launched or continued from here (Continue then resumes the game left) */
  private started = false;
  private vessel: VesselChoice = "ranger";
  /** (DS14) By drone's drone chosen */
  private drone: DronePresetId = "fpv5-freestyle";
  /** the mode chosen last (its card's picture grows into its screen) */
  private lastMode: Mode | null = null;
  private unInput: (() => void) | null = null;
  private unLang: (() => void) | null = null;
  /** the GPU's verdict followed (gpu-choice.ts): the title's card comes as soon as the adapter is known */
  private unGpu: (() => void) | null = null;

  constructor(private d: TitleDeps) {}

  get isOpen() {
    return !!this.root;
  }
  /** its element (null: closed) — the intro's black hole goes behind it */
  get host() {
    return this.root;
  }
  /** what was chosen while the game loaded, not yet run */
  get pending() {
    return this.queued?.a ?? null;
  }

  open() {
    if (this.root) return;
    watchInput();
    if (this.game) this.d.hold(true);
    document.body.classList.add("title-open");
    this.root = h("div", { class: "tt-root", role: "dialog", "aria-modal": "true", "aria-label": "KERR", "data-testid": "title" });
    document.body.append(this.root);
    this.d.opened?.(this.root);
    // (a mode's screen opened alone — the pause's Change mode ›: its back closes the title, then goes back there)
    this.router = new MenuRouter(this.root, {
      // (CM3: the departure follows the screen shown)
      onShow: () => {
        this.departNow();
        this.d.covered?.(!!this.root?.querySelector(".tt-page.tt-full"));
      },
      onEmpty: () => {
        const back = this.onBack;
        this.onBack = null;
        this.close();
        back?.();
      },
    });
    this.router.push(this.mainScreen());
    // (the prompts follow the device: a screen redrawn when it changes)
    // (the prompts follow the device: redrawn in place — never the whole page: a page rebuilt between a press and its
    // release, the first click after a key, swallowed the click)
    this.unInput = onInputChange(() => {
      for (const e of this.root?.querySelectorAll<HTMLElement & { refill?: () => void }>(".m-prompts") ?? []) e.refill?.();
    });
    // (the language changed: the screen shown drawn again in it)
    this.unLang = onLangChange(() => this.router?.refresh());
    // (the GPU's verdict: the main page redrawn when it changes — its card; the help put away: back from its screen)
    let first = true;
    this.unGpu = gpuChoice.onChange((v) => {
      if (first) return void (first = false);
      const at = this.router?.current;
      if (at === "title") this.router?.refresh();
      else if (at === "gpu" && (v?.kind !== "integrated" || v.dismissed)) this.router?.back();
    });
  }

  /** `aside`: for the settings, back here after */
  close(aside = false) {
    if (!this.root) return;
    // (CM3: the departure dropped — unless the launch that closes the title starts there)
    if (!this.keepDeparture) this.setDeparture(null);
    this.keepDeparture = false;
    this.onBack = null;
    this.unLang?.();
    this.unLang = null;
    this.unGpu?.();
    this.unGpu = null;
    this.unInput?.();
    this.unInput = null;
    const r = this.router;
    this.router = null;
    r?.close();
    this.root.remove();
    this.root = null;
    this.globe?.dispose();
    this.globe = null;
    this.turn?.release();
    this.turn = null;
    this.d.closed?.(aside);
    document.body.classList.remove("title-open");
    if (this.game) this.d.hold(false);
  }

  /** CM3: the departure said last (its key: said again only when it changes), kept through the launch that closes the title */
  private departKey = "null";
  private keepDeparture = false;
  private setDeparture(at: TitleDeparture | null) {
    const key = JSON.stringify(at);
    if (key === this.departKey) return;
    this.departKey = key;
    this.d.depart?.(at);
  }
  /** CM3: the departure of the screen shown — By plane's free flight (its tab, its airfield picker), On foot on the Earth (its
   *  screen, its place picker) —, none elsewhere */
  private departNow() {
    const s = this.router?.current ?? null;
    if ((s === "mode:plane" && this.planeTab === "free") || s === "plane:field")
      return this.setDeparture({ field: this.flightChoice.field, start: this.flightChoice.start });
    const c = this.foot0;
    if ((s === "mode:foot" || s === "foot:place") && c.world === "earth") {
      const p = c.place.earth;
      return this.setDeparture({ lat: p.lat, lon: p.lon });
    }
    this.setDeparture(null);
  }

  /** the screen shown (its router's: "title", "mode:ship", "plane:field"…), null when closed */
  get screen(): string | null {
    return this.router?.current ?? null;
  }

  /** where the back of a mode's screen opened alone goes (the pause) */
  private onBack: (() => void) | null = null;

  /** A way to play's launch screen alone, over the game (the pause's Change mode ›): its back closes the title,
   *  then `back` (the pause again). */
  openMode(id: ModeId, back?: () => void) {
    this.open();
    this.onBack = back ?? null;
    const m = MODES.find((x) => x.id === id)!;
    this.lastMode = m;
    this.router?.replace(
      id === "plane"
        ? this.planeScreen()
        : id === "drone"
          ? this.droneScreen()
          : id === "ship"
            ? this.shipScreen()
            : id === "foot"
              ? this.footScreen()
              : id === "airport"
                ? this.airportScreen()
                : this.freeScreen(),
    );
  }

  /** The keyboard's focus on the screen's first item (again: the intro, lifting, may have taken it). */
  focusFirst() {
    if (!this.root || this.root.contains(document.activeElement)) return;
    this.root.querySelector<HTMLElement>("[data-autofocus], button")?.focus({ preventScroll: true });
  }

  /** The game is there: what was chosen meanwhile is run now. */
  attach(game: TitleGame) {
    this.game = game;
    if (this.root) this.d.hold(true);
    const q = this.queued;
    this.queued = null;
    if (q) {
      this.d.waiting(null);
      // (before the first image: the intro is the curtain — no entry of its own)
      this.run(q.a, q.vessel, true);
    }
  }

  /** An entry chosen: run now, or kept for when the game is there (the screen goes; the intro says it). */
  private choose(a: Activity) {
    if (!this.game) {
      this.queued = { a, vessel: this.vessel };
      this.close();
      this.d.waiting(tr(a.title));
      return;
    }
    this.run(a, this.vessel);
  }

  private run(a: Activity, vessel: VesselChoice, atOnce = false) {
    const g = this.game!;
    this.started = true;
    // (CM3: the free flight and the walk start where the departure is — kept for the entry's veil)
    this.keepDeparture = a.id === "plane-flight" || a.id === "foot-walk";
    const go = () => {
      this.close();
      try {
        a.run(g, { vessel });
      } catch (e) {
        g.toast((e as Error).message);
      }
    };
    // (a panel opened, not a place reached — or the game behind the screen, Continue —: no curtain)
    if (atOnce || a.opens || a === CONTINUE || !this.d.entry) return go();
    // (the menu slides out while the black comes in: E10)
    this.root?.classList.add("leaving");
    const mode = this.lastMode?.id ?? "ship";
    const art = (a.art && sceneArt(a.art)) || { url: MODE_ART[mode].wide };
    const kicker = tr(MODES.find((m) => m.id === mode)!.title);
    void this.d
      .entry({ title: tr(a.title), kicker, art: art.url, artSmall: art.small, tips: TIPS_OF[mode] }, go)
      .catch((e) => g.toast((e as Error).message));
  }

  // ------------------------------------------------------------------ screens

  private mainScreen(): MenuScreen {
    return {
      id: "title",
      build: () => this.buildMain(),
      // (Escape on the title: nothing — the pause is not under it)
      back: () => false,
    };
  }

  /** the line saying the game to continue (null: nothing to continue) */
  private continueInfo(): { line: string; when: string; art?: string } | null {
    if (this.started) {
      const c = this.d.current();
      return c ? { ...saveParts(c, tr(T.lead)), art: SCENE_THUMBS[FALLBACK_ART] } : null;
    }
    const s: GameSave | null = autosave.get();
    if (!s) return null;
    return {
      ...saveParts(s.summary, agoText(Date.now() - s.savedAt)),
      art: (s.scene && SCENE_THUMBS[s.scene]) || SCENE_THUMBS[FALLBACK_ART],
    };
  }

  private buildMain(): HTMLElement {
    const page = h("div", { class: "tt-page tt-main" });
    const brand = h(
      "header",
      { class: "tt-brand" },
      h("img", { class: "tt-mark", src: markUrl, alt: "" }),
      h("h1", { class: "tt-name", "aria-label": "KERR" }, "KERR"),
      el("p", "tt-tag", tr(T.tagline)),
    );
    const cont = this.continueInfo();
    const contBtn = cont
      ? h(
          "button",
          { class: "tt-continue", type: "button", "data-testid": "title-continue", "data-focus-id": "continue", "data-autofocus": "" },
          h("span", { class: "tt-cont-art", style: cont.art ? `background-image:url("${cont.art}")` : "" }),
          h(
            "span",
            { class: "tt-cont-text" },
            el("b", "", tr(T.continue)),
            el("span", "tt-cont-line", cont.line),
            el("small", "", cont.when),
          ),
        )
      : null;
    contBtn?.addEventListener("click", () => this.choose(CONTINUE));
    const cards = h(
      "nav",
      { class: "tt-modes", "aria-label": tr(T.menu) },
      ...MODES.map((m, i) => {
        const img = h("img", { class: "tt-card-art", src: MODE_ART[m.id].card, alt: "", loading: "eager" }) as HTMLImageElement;
        if (this.lastMode === m) img.style.viewTransitionName = "tt-art";
        const b = h(
          "button",
          {
            class: "tt-card",
            type: "button",
            "data-testid": `title-mode-${m.id}`,
            "data-focus-id": m.id,
            ...(!cont && i === 0 ? { "data-autofocus": "" } : {}),
          },
          img,
          h("span", { class: "tt-card-shade" }),
          h("span", { class: "tt-card-text" }, el("b", "", tr(m.title)), el("small", "", tr(m.pitch))),
        );
        b.addEventListener("click", () => {
          this.lastMode = m;
          img.style.viewTransitionName = "tt-art";
          this.router?.push(
            m.id === "plane"
              ? this.planeScreen()
              : m.id === "drone"
                ? this.droneScreen()
                : m.id === "ship"
                  ? this.shipScreen()
                  : m.id === "foot"
                    ? this.footScreen()
                    : m.id === "airport"
                      ? this.airportScreen()
                      : this.freeScreen(),
          );
        });
        return b;
      }),
    );
    const links = h(
      "div",
      { class: "tt-links" },
      this.link(tr(T.more), "title-more", () => this.router?.push(this.moreScreen())),
      this.link(tr(T.settings), "title-settings", () => {
        // (the game there: its settings over the title, their back the title — no game started by it)
        const g = this.game;
        if (!g) return this.choose({ id: "settings", title: T.settings, hint: T.settings, opens: true, run: (x) => x.settings() });
        // (the black hole put aside meanwhile: there again when they close)
        this.close(true);
        g.settings();
      }),
    );
    // (a Windows laptop drawing on its integrated GPU: said here, before the long compile it would spare — gpu-tip.ts)
    const gpu = gpuTitleCard(gpuChoice.verdict, () => this.router?.push(this.gpuScreen()));
    page.append(brand, h("div", { class: "tt-menu" }, contBtn, cards, links, gpu), this.foot([["confirm", T.choose]], false));
    return page;
  }

  /** the way to the dedicated GPU (gpu-tip.ts): its three ways, "don't show again" */
  private gpuScreen(): MenuScreen {
    return {
      id: "gpu",
      build: () => {
        const help = gpuHelp(gpuChoice.verdict, { toast: (s) => this.d.toast?.(s), dismissable: true });
        help.querySelector<HTMLElement>("button")?.setAttribute("data-autofocus", "");
        return h(
          "div",
          { class: "tt-page tt-gpu", "data-mode": "gpu" },
          this.crumb(tr({ fr: "Carte graphique", en: "Graphics card" })),
          help,
          this.foot([]),
        );
      },
    };
  }

  private link(label: string, testid: string, fn: () => void) {
    const b = button({ label, testid, onClick: fn });
    b.classList.add("m-item", "tt-link");
    return b;
  }

  private foot(prompts: [MenuAction, Text][], back = true) {
    const lp = h(
      "div",
      { class: "tt-lang", role: "group", "aria-label": "Langue · Language" },
      ...(["fr", "en"] as const).map((l) => {
        const b = button({
          label: l.toUpperCase(),
          on: lang === l,
          title: l === "fr" ? "Français" : "English",
          // (the language changed in place: the screens listening redraw themselves — E9b)
          onClick: () => setLang(l),
        });
        b.dataset.navSkip = "";
        return b;
      }),
    );
    const ps = h("div", { class: "m-prompts" }) as HTMLElement & { refill?: () => void };
    ps.refill = () =>
      ps.replaceChildren(
        ...[...prompts, ...(back ? ([["back", T.back]] as [MenuAction, Text][]) : [])].flatMap(([a, label]) => {
          const g = glyph(a);
          return g ? [h("span", { class: "m-prompt" }, el("span", "m-glyph", g), tr(label))] : [];
        }),
      );
    ps.refill();
    return h("footer", { class: "tt-foot" }, el("span", "tt-credit", "© SamLePirate"), lp, ps, el("span", "tt-version", this.d.version()));
  }

  /** a screen's head: the emblem small, the way here */
  private crumb(title: string) {
    return h(
      "header",
      { class: "tt-crumb" },
      h("img", { class: "tt-crumb-mark", src: markUrl, alt: "" }),
      el("span", "tt-crumb-name", "KERR"),
      el("span", "tt-crumb-sep", "›"),
      el("h2", "tt-crumb-title", title),
    );
  }

  /** a page's caption: the thing focused — its name, where or what kind, a line or two, its mark — over the picture's foot */
  private caption(...over: (HTMLElement | null)[]) {
    const title = el("h3", "tt-preview-title", "");
    const kind = el("p", "tt-preview-kind", "");
    const text = el("p", "tt-preview-text", "");
    const mark = el("p", "tt-preview-mark", "");
    const box = h("aside", { class: "tt-preview", "aria-live": "polite" }, ...over, title, kind, text, mark);
    const say = (o: { title: string; text?: string; kind?: string; mark?: string; locked?: boolean }) => {
      title.textContent = o.title;
      kind.textContent = o.kind ?? "";
      text.textContent = o.text ?? "";
      mark.textContent = o.mark ?? "";
      mark.classList.toggle("locked", !!o.locked);
    };
    return { el: box, say };
  }

  /** the craft's turntable on the page shown (by ship), when there is one */
  private turn: Turntable | null = null;

  /** A list of entries over the picture of the one focused. */
  private listPage(id: string, title: string, art: StagePicture, items: Activity[], extra?: HTMLElement): HTMLElement {
    const page = h("div", { class: "tt-page tt-list tt-full", "data-mode": id });
    const st = stage(artOf(items[0]) ?? art);
    const cap = this.caption();
    const show = (a: Activity | null) => {
      st.show(artOf(a) ?? art);
      cap.say({ title: a ? tr(a.title) : title, text: a ? tr(a.hint) : "" });
    };
    const list = h("nav", { class: "tt-acts", "aria-label": title });
    items.forEach((a, i) => {
      const b = h(
        "button",
        {
          class: "m-item tt-act",
          type: "button",
          "data-testid": `title-act-${a.id}`,
          "data-focus-id": a.id,
          ...(i === 0 ? { "data-autofocus": "" } : {}),
        },
        el("span", "", tr(a.title)),
        el("small", "", tr(a.hint)),
      );
      b.addEventListener("click", () => this.choose(a));
      b.addEventListener("focus", () => show(a));
      b.addEventListener("pointerenter", () => show(a));
      list.append(b);
    });
    show(items[0] ?? null);
    page.append(
      st.el,
      this.crumb(title),
      h("div", { class: "tt-list-body" }, h("div", { class: "tt-list-side" }, extra ?? null, list), cap.el),
      this.foot([["confirm", T.launch]]),
    );
    return page;
  }

  // ------------------------------------------------------------------ the airport (PLAN-AEROPORT-AAA V11)

  /** The airport view: busy airports of the world offered (their local hour: the traffic is the real one, now — night there is
   *  night), and any airport searched by its code or its name; chosen: its take-offs and landings filmed. */
  private airportScreen(): MenuScreen {
    return {
      id: "mode:airport",
      build: () => {
        const mode = MODES.find((x) => x.id === "airport")!;
        const act = (code: string, title: string, hint: string): Activity => ({
          id: `airport-${code}`,
          title: { fr: title, en: title },
          hint: { fr: hint, en: hint },
          run: (g) => g.airport(code),
        });
        const items = AIRPORTS.map((a) => {
          const L = localHour(a.lon);
          return act(
            a.code,
            `${a.code} — ${a.name}`,
            `${tr(a.city)} · ${L.hhmm} ${tr(L.day ? { fr: "(jour)", en: "(day)" } : { fr: "(nuit)", en: "(night)" })}`,
          );
        });
        // (any airport: searched as the letters come — its results launched as the offered ones)
        const input = h("input", {
          class: "tt-search",
          type: "search",
          placeholder: tr({
            fr: "Un code, un nom : KLAX, Heathrow, Nice…",
            en: "A code, a name: KLAX, Heathrow, Nice…",
          }),
          "aria-label": tr({ fr: "Chercher un aéroport", en: "Search an airport" }),
          "data-testid": "title-airport-search",
        }) as HTMLInputElement;
        const found = h("nav", { class: "tt-acts tt-fields" });
        let seq = 0;
        input.addEventListener("input", async () => {
          const q = input.value.trim();
          const n = ++seq;
          const hits = q.length >= 2 ? await airportSearch(q, 8) : [];
          if (n !== seq) return;
          found.replaceChildren(
            ...hits.map((x) => {
              const b = h(
                "button",
                { class: "m-item tt-act", type: "button", "data-testid": `title-airport-${x.id}` },
                el("span", "", `${x.id} — ${x.name}`),
                el("small", "", x.line),
              );
              b.addEventListener("click", () => this.choose(act(x.id, `${x.id} — ${x.name}`, x.line)));
              return b;
            }),
          );
        });
        input.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") found.querySelector<HTMLElement>("button")?.click();
        });
        return this.listPage(
          "airport",
          tr(mode.title),
          { url: MODE_ART.airport.wide },
          items,
          h("div", { class: "tt-airport-search" }, input, found),
        );
      },
    };
  }

  // ------------------------------------------------------------------ on foot (E6)

  private foot0: FootChoice = lastFoot();
  /** the world on its page, made the first time it is asked (null: no WebGL2), dropped with the title */
  private globe: Globe | null = null;

  /** On foot: the world (a tab: LB / RB, Q / E), the place on it, the hour of its day, the weather (the Earth's). */
  private footScreen(): MenuScreen {
    return {
      id: "mode:foot",
      build: () => this.buildFoot(),
      // (its world let go with the page: its maps are tens of MB of the GPU's)
      leave: () => {
        this.globe?.dispose();
        this.globe = null;
      },
      action: (a) => {
        if (a !== "tabPrev" && a !== "tabNext") return false;
        const i = WORLDS.findIndex((w) => w.id === this.foot0.world);
        this.foot0.world = WORLDS[(i + (a === "tabNext" ? 1 : WORLDS.length - 1)) % WORLDS.length]!.id;
        keepFoot(this.foot0);
        this.router?.refresh();
        return true;
      },
    };
  }

  private buildFoot(): HTMLElement {
    const c = this.foot0;
    const mode = MODES.find((x) => x.id === "foot")!;
    const page = h("div", { class: "tt-page tt-list tt-full tt-plane tt-walk", "data-mode": "foot", "data-world": c.world });
    const tabs = h(
      "div",
      { class: "tt-tabs", role: "tablist", "aria-label": tr(F.world), "data-nav-skip": "" },
      ...WORLDS.map((w) => {
        const b = button({ label: tr(w.name), on: c.world === w.id, testid: `title-world-${w.id}`, title: tr(w.hint) });
        b.classList.add("tt-tab");
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", String(c.world === w.id));
        b.addEventListener("click", () => {
          c.world = w.id;
          keepFoot(c);
          this.router?.refresh();
        });
        return b;
      }),
    );
    // behind it, the world itself, turned to the place, lit at its hour (globe.ts; no WebGL2: its planisphere) — a point of it
    // clicked is a place too —; the place's name, where it is, why go there, the line
    const g = (this.globe ??= globe());
    const st = h(
      "div",
      { class: "tt-stage tt-preview-frame tt-world", "aria-hidden": "true" },
      g.el,
      h("div", { class: "tt-stage-shade" }),
    );
    const cap = this.caption();
    const show = () => {
      const p = c.place[c.world];
      g.set({ world: c.world, place: p, hour: c.hour === "now" ? null : HOUR_OF[c.hour] });
      cap.say({
        title: tr(p.name),
        kind: [kindName(p), placeCoords(p)].filter(Boolean).join(" · "),
        text: p.about ? tr(p.about) : "",
        mark: footLine(c),
      });
    };
    const changed = () => {
      keepFoot(c);
      show();
      this.departNow();
    };
    const pick = <T>(xs: { id: T; label: Text }[], id: T) => tr(xs.find((x) => x.id === id)?.label ?? xs[0]!.label);
    const places = () => placesOf(c.world).map((x) => x.place);
    const side = h("div", { class: "tt-list-side" });
    const placeRow = this.selector(
      tr(F.place),
      "title-foot-place",
      () => tr(c.place[c.world].name),
      (d) => {
        const xs = places();
        c.place[c.world] = cycle(xs, xs.find((x) => x.id === c.place[c.world].id) ?? xs[0]!, d);
      },
      changed,
      () => this.router?.push(this.placePicker()),
    );
    g.onPick = (at) => {
      const lat = Math.round(at.lat * 1e4) / 1e4;
      const lon = Math.round(at.lon * 1e4) / 1e4;
      c.place[c.world] = { id: `pt:${lat.toFixed(4)},${lon.toFixed(4)}`, name: F.point, lat, lon, kind: "point" };
      placeRow.dispatchEvent(new Event("reread"));
      changed();
    };
    side.append(
      placeRow,
      this.selector(
        tr(F.hour),
        "title-foot-hour",
        () => pick(HOURS, c.hour),
        (d) => (c.hour = cycle(HOURS, HOURS.find((x) => x.id === c.hour)!, d).id),
        changed,
      ),
    );
    if (c.world === "earth")
      side.append(
        this.selector(
          tr(F.weather),
          "title-foot-weather",
          () => pick(WEATHERS, c.weather),
          (d) => (c.weather = cycle(WEATHERS, WEATHERS.find((x) => x.id === c.weather)!, d).id),
          changed,
        ),
      );
    const go = h(
      "button",
      { class: "m-item tt-launch", type: "button", "data-testid": "title-foot-go", "data-focus-id": "go", "data-autofocus": "" },
      el("span", "", tr(F.go)),
      el("small", "", tr(F.goHint)),
    );
    go.addEventListener("click", () => {
      const p = c.place[c.world];
      const s = { world: c.world, lat: p.lat, lon: p.lon, hour: c.hour === "now" ? null : HOUR_OF[c.hour], weather: c.weather };
      this.choose({ id: "foot-walk", title: p.name, hint: F.goHint, run: (g) => g.stroll(s) });
    });
    const atlas = h(
      "button",
      { class: "m-item tt-act", type: "button", "data-testid": "title-foot-atlas", "data-focus-id": "atlas" },
      el("span", "", tr(F.atlas)),
      el("small", "", tr(F.atlasHint)),
    );
    atlas.addEventListener("click", () => this.choose(mode.activities.find((a) => a.id === "foot-atlas")!));
    side.append(go, atlas);
    page.append(
      st,
      this.crumb(tr(mode.title)),
      tabs,
      h("div", { class: "tt-list-body" }, side, cap.el),
      this.foot([
        ["confirm", T.launch],
        ["tabNext", F.world],
      ]),
    );
    show();
    queueMicrotask(() => this.departNow());
    return page;
  }

  /** The places of the world chosen: its destinations by kind, a search (a name, coordinates — and on the Earth an
   *  address, asked of the address service as one types). */
  private placePicker(): MenuScreen {
    const c = this.foot0;
    const world: World = c.world;
    let asked: AbortController | null = null;
    let timer = 0;
    return {
      id: "foot:place",
      build: () => {
        const page = h("div", { class: "tt-page tt-list tt-picker" });
        const ph = tr(world === "earth" ? F.search : F.searchOff);
        const input = h("input", {
          class: "tt-search",
          type: "search",
          placeholder: ph,
          "aria-label": ph,
          "data-testid": "title-place-search",
          "data-autofocus": "",
        }) as HTMLInputElement;
        const list = h("nav", { class: "tt-acts tt-fields", "aria-label": tr(F.placeTitle) });
        const status = el("p", "tt-empty", "");
        const entry = (p: FootPlace, sub: string, testid: string) => {
          const b = h(
            "button",
            { class: "m-item tt-act", type: "button", "data-testid": testid, "data-focus-id": `place-${p.id}` },
            el("span", "", tr(p.name)),
            el("small", "", sub),
          );
          if (p.id === c.place[world].id) b.classList.add("on");
          b.addEventListener("click", () => {
            c.place[world] = p;
            keepFoot(c);
            this.router?.back();
          });
          return b;
        };
        const fill = () => {
          const q = input.value.trim();
          const rows: HTMLElement[] = [];
          const at = parseCoords(q);
          if (at)
            rows.push(
              entry(
                { id: `pt:${at.lat.toFixed(4)},${at.lon.toFixed(4)}`, name: F.point, lat: at.lat, lon: at.lon, kind: "point" },
                placeCoords({ id: "", name: F.point, ...at }),
                "title-place-point",
              ),
            );
          for (const x of placesOf(world, q).slice(0, 80)) {
            if (x.group) rows.push(el("h4", "tt-group", x.group));
            rows.push(entry(x.place, tr(x.place.about ?? { fr: "", en: "" }), `title-place-${x.place.id}`));
          }
          list.replaceChildren(...rows);
          status.textContent = "";
          // (the Earth's addresses: asked once the typing pauses — the newer search supersedes the older)
          asked?.abort();
          clearTimeout(timer);
          if (world !== "earth" || at || q.length < 3) return;
          status.textContent = tr(F.searching);
          timer = window.setTimeout(() => {
            const ctl = new AbortController();
            asked = ctl;
            const near = { lat: c.place[world].lat, lon: c.place[world].lon };
            void geocode(q, { lang, near, signal: ctl.signal })
              .then((found) => {
                if (ctl.signal.aborted || !page.isConnected) return;
                status.textContent = found.length ? "" : tr(F.noAddress);
                if (!found.length) return;
                list.append(
                  el("h4", "tt-group", tr(F.addresses)),
                  ...found.map((g, i) =>
                    entry(
                      {
                        id: `addr:${g.lat.toFixed(4)},${g.lon.toFixed(4)}`,
                        name: { fr: g.name, en: g.name },
                        lat: g.lat,
                        lon: g.lon,
                        kind: "address",
                        about: { fr: g.detail, en: g.detail },
                      },
                      g.detail,
                      `title-place-address-${i}`,
                    ),
                  ),
                );
              })
              .catch(() => {
                if (!ctl.signal.aborted && page.isConnected) status.textContent = tr(F.noAddress);
              });
          }, 450);
        };
        input.addEventListener("input", fill);
        input.addEventListener("keydown", (e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            list.querySelector<HTMLElement>("button")?.focus();
          } else if (e.key === "Enter") {
            e.preventDefault();
            list.querySelector<HTMLElement>("button")?.click();
          }
        });
        fill();
        page.append(
          this.crumb(`${tr(WORLDS.find((w) => w.id === world)!.name)} · ${tr(F.placeTitle)}`),
          h("div", { class: "tt-list-side tt-picker-body" }, input, status, list),
          this.foot([["confirm", T.choose]]),
        );
        return page;
      },
      // (gone: the address asked meanwhile dropped)
      leave: () => {
        clearTimeout(timer);
        asked?.abort();
      },
    };
  }

  // ------------------------------------------------------------------ the free camera (E6)

  private freeTab: FreeTab = "gargantua";

  /** The free camera: the gallery full screen — a tab per kind (LB / RB, Q / E), the scenes as pictures, the one
   *  focused large behind them. */
  private freeScreen(): MenuScreen {
    return {
      id: "mode:free",
      build: () => this.buildFree(),
      action: (a) => {
        if (a !== "tabPrev" && a !== "tabNext") return false;
        const i = FREE_TABS.findIndex((x) => x.id === this.freeTab);
        this.freeTab = FREE_TABS[(i + (a === "tabNext" ? 1 : FREE_TABS.length - 1)) % FREE_TABS.length]!.id;
        this.router?.refresh();
        return true;
      },
    };
  }

  private buildFree(): HTMLElement {
    const mode = MODES.find((x) => x.id === "free")!;
    const page = h("div", { class: "tt-page tt-full tt-free", "data-mode": "free", "data-tab": this.freeTab });
    const tabs = h(
      "div",
      { class: "tt-tabs", role: "tablist", "data-nav-skip": "" },
      ...FREE_TABS.map((x) => {
        const b = button({ label: tr(x.label), on: this.freeTab === x.id, testid: `title-free-tab-${x.id}`, title: tr(x.hint) });
        b.classList.add("tt-tab");
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", String(this.freeTab === x.id));
        b.addEventListener("click", () => {
          this.freeTab = x.id;
          this.router?.refresh();
        });
        return b;
      }),
    );
    const cTitle = el("h3", "tt-preview-title", "");
    const cText = el("p", "tt-preview-text", "");
    const caption = h("div", { class: "tt-free-caption", "aria-live": "polite" }, cTitle, cText);
    const grid = h("nav", { class: "tt-free-grid", "aria-label": tr(FREE_TABS.find((x) => x.id === this.freeTab)!.label) });
    const scenes = freeScenes(this.freeTab);
    const st = stage((scenes[0] && sceneArt(scenes[0].name)) ?? { url: MODE_ART.free.wide });
    const show = (x: (typeof scenes)[number]) => {
      st.show(sceneArt(x.name) ?? { url: MODE_ART.free.wide });
      cTitle.textContent = x.title;
      cText.textContent = x.text;
    };
    scenes.forEach((x, i) => {
      const b = h(
        "button",
        {
          class: "m-item tt-scene",
          type: "button",
          "data-testid": `title-free-${sceneSlug(x.name)}`,
          "data-focus-id": x.name,
          ...(i === 0 ? { "data-autofocus": "" } : {}),
        },
        x.art ? h("img", { src: x.art, alt: "", loading: "lazy" }) : h("span", { class: "tt-scene-none" }),
        el("span", "tt-scene-title", x.title),
      );
      b.addEventListener("focus", () => show(x));
      b.addEventListener("pointerenter", () => show(x));
      b.addEventListener("click", () =>
        this.choose({
          id: `free:${x.name}`,
          title: { fr: x.title, en: x.title },
          hint: { fr: x.text, en: x.text },
          art: x.name,
          run: (g) => g.freeScene(x.name),
        }),
      );
      grid.append(b);
    });
    if (scenes[0]) show(scenes[0]);
    page.append(
      st.el,
      this.crumb(tr(mode.title)),
      tabs,
      caption,
      grid,
      this.foot([
        ["confirm", F.view],
        ["tabNext", F.tab],
      ]),
    );
    return page;
  }

  // ------------------------------------------------------------------ by drone (DS14)

  /** By drone: a tab per drone (LB / RB, Q / E), its sheet; where to fly it (Paris first), its races, its lessons (an FPV
   *  drone's: shown locked, with why, for a photo drone), the controls. The picture: the drone at Paris. */
  private droneScreen(): MenuScreen {
    return {
      id: "mode:drone",
      build: () => this.buildDrone(),
      action: (a) => {
        if (a !== "tabPrev" && a !== "tabNext") return false;
        const i = DRONES.findIndex((d) => d.id === this.drone);
        this.drone = DRONES[(i + (a === "tabNext" ? 1 : DRONES.length - 1)) % DRONES.length]!.id;
        this.router?.refresh();
        return true;
      },
    };
  }

  private buildDrone(): HTMLElement {
    const mode = MODES.find((x) => x.id === "drone")!;
    const d = DRONES.find((x) => x.id === this.drone)!;
    const page = h("div", { class: "tt-page tt-list tt-full tt-plane tt-ship tt-drone", "data-mode": "drone", "data-drone": d.id });
    const tabs = h(
      "div",
      { class: "tt-tabs", role: "tablist", "aria-label": tr(DR.drone), "data-nav-skip": "" },
      ...DRONES.map((x) => {
        const b = button({ label: tr(x.short), on: this.drone === x.id, testid: `title-drone-${x.id}` });
        b.classList.add("tt-tab");
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", String(this.drone === x.id));
        b.addEventListener("click", () => {
          this.drone = x.id;
          this.router?.refresh();
        });
        return b;
      }),
    );
    const sheet = h(
      "section",
      { class: "tt-sheet", "data-testid": "title-drone-sheet", "aria-label": tr(d.name) },
      el("p", "tt-sheet-role", tr(d.role)),
      h(
        "dl",
        { class: "tt-sheet-figs" },
        ...droneSheetLines(d).map(([k, v]) => h("div", { class: "tt-sheet-fig" }, el("dt", "", k), el("dd", "", v))),
      ),
    );
    const st = stage({ url: MODE_ART.drone.wide });
    const cap = this.caption(el("span", "tt-craft-name", tr(d.name)), sheet);
    const show = (title: string, text: string, mark = "", locked = false) => cap.say({ title, text, mark, locked });
    const list = h("nav", { class: "tt-acts", "aria-label": tr(mode.title) });
    const entry = (
      testid: string,
      focusId: string,
      title: string,
      text: string,
      mark: string | null,
      focus: () => void,
      go: () => void,
      first = false,
    ) => {
      const b = h(
        "button",
        {
          class: "m-item tt-act",
          type: "button",
          "data-testid": testid,
          "data-focus-id": focusId,
          ...(first ? { "data-autofocus": "" } : {}),
        },
        h("span", { class: "tt-act-row" }, el("span", "", title), mark ? el("em", "tt-act-mark", mark) : null),
        el("small", "", text),
      );
      b.addEventListener("focus", focus);
      b.addEventListener("pointerenter", focus);
      b.addEventListener("click", go);
      list.append(b);
      return b;
    };
    const item = (x: DroneItem, first: boolean) => {
      const focus = () => show(tr(x.title), tr(x.text), x.locked ? tr(x.locked) : x.mark ? tr(x.mark) : "", !!x.locked);
      const b = entry(
        `title-drone-${x.id.replace(":", "-")}`,
        x.id,
        tr(x.title),
        tr(x.text),
        x.locked ? "✕" : x.mark ? tr(x.mark) : null,
        focus,
        () => {
          if (x.locked) return focus();
          const preset = this.drone;
          this.choose({ id: x.id, title: x.title, hint: x.text, run: (g) => launchDrone(g, x, preset) });
        },
        first,
      );
      if (x.locked) {
        b.classList.add("locked");
        b.setAttribute("aria-disabled", "true");
      }
    };
    const { places, races, lessons } = droneItems(this.drone);
    list.append(el("h4", "tt-group", tr(DR.where)));
    places.forEach((x, i) => item(x, i === 0));
    list.append(el("h4", "tt-group", tr(DR.races)));
    for (const x of races) item(x, false);
    list.append(el("h4", "tt-group", tr(DR.lessons)));
    for (const x of lessons) item(x, false);
    list.append(el("h4", "tt-group", tr(DR.more)));
    entry(
      "title-drone-controls",
      "controls",
      tr(DR.controls),
      tr(DR.controlsHint),
      null,
      () => show(tr(DR.controls), tr(DR.controlsHint)),
      () => this.choose({ id: "drone-controls", title: DR.controls, hint: DR.controlsHint, opens: true, run: (g) => g.controls() }),
    );
    page.append(
      st.el,
      this.crumb(tr(mode.title)),
      tabs,
      h("div", { class: "tt-list-body" }, h("div", { class: "tt-list-side" }, list), cap.el),
      this.foot([
        ["confirm", T.launch],
        ["tabNext", DR.drone],
      ]),
    );
    const p0 = places[0]!;
    show(tr(p0.title), tr(p0.text));
    return page;
  }

  // ------------------------------------------------------------------ by ship (E5)

  /** By ship: the hangar — a tab per craft (LB / RB, Q / E), its sheet, its turntable —, the destinations it can
   *  reach (a ground closed to one that never lands: shown, with why), its missions and scenes, the rest. */
  private shipScreen(): MenuScreen {
    return {
      id: "mode:ship",
      build: () => this.buildShip(),
      // (the list left: its kernels not started dropped — B3)
      leave: () => {
        this.turn?.release();
        this.turn = null;
        this.shipAheadSent = "";
        this.game?.aheadStop?.();
      },
      action: (a) => {
        if (a !== "tabPrev" && a !== "tabNext") return false;
        const i = CRAFT.findIndex((c) => c.id === this.vessel);
        this.vessel = CRAFT[(i + (a === "tabNext" ? 1 : CRAFT.length - 1)) % CRAFT.length]!.id;
        this.router?.refresh();
        return true;
      },
    };
  }

  private buildShip(): HTMLElement {
    const mode = MODES.find((x) => x.id === "ship")!;
    const craft = CRAFT.find((c) => c.id === this.vessel)!;
    const page = h("div", { class: "tt-page tt-list tt-full tt-plane tt-ship", "data-mode": "ship", "data-vessel": craft.id });
    const tabs = h(
      "div",
      { class: "tt-tabs", role: "tablist", "aria-label": tr(S.craft), "data-nav-skip": "" },
      ...CRAFT.map((c) => {
        const b = button({ label: c.name, on: this.vessel === c.id, testid: `title-vessel-${c.id}` });
        b.classList.add("tt-tab");
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", String(this.vessel === c.id));
        b.addEventListener("click", () => {
          this.vessel = c.id;
          this.router?.refresh();
        });
        return b;
      }),
    );
    // the craft's sheet: what it is for, its figures
    const sheet = h(
      "section",
      { class: "tt-sheet", "data-testid": "title-ship-sheet", "aria-label": craft.name },
      el("p", "tt-sheet-role", tr(craft.role)),
      h(
        "dl",
        { class: "tt-sheet-figs" },
        ...sheetLines(craft).map(([k, v]) => h("div", { class: "tt-sheet-fig" }, el("dt", "", k), el("dd", "", v))),
      ),
    );
    // the preview: the turntable (a destination: flown in this craft) or the scene's picture (a mission)
    this.turn?.release();
    this.turn = turntable(this.vessel);
    const st = stage({ url: MODE_ART.ship.wide }, this.turn);
    const cap = this.caption(el("span", "tt-craft-name", craft.name), sheet);
    const show = (title: string, text: string, o: { art?: string; turning: boolean; mark?: string; locked?: boolean }) => {
      if (!o.turning) st.show((o.art && sceneArt(o.art)) || { url: MODE_ART.ship.wide });
      st.el.classList.toggle("turning", o.turning);
      this.turn?.play(o.turning);
      cap.say({ title, text, mark: o.mark, locked: o.locked });
    };
    const list = h("nav", { class: "tt-acts", "aria-label": tr(mode.title) });
    const entry = (
      testid: string,
      focusId: string,
      title: string,
      text: string,
      mark: string | null,
      focus: () => void,
      go: () => void,
      first = false,
    ) => {
      const b = h(
        "button",
        {
          class: "m-item tt-act",
          type: "button",
          "data-testid": testid,
          "data-focus-id": focusId,
          ...(first ? { "data-autofocus": "" } : {}),
        },
        h("span", { class: "tt-act-row" }, el("span", "", title), mark ? el("em", "tt-act-mark", mark) : null),
        el("small", "", text),
      );
      b.addEventListener("focus", focus);
      b.addEventListener("pointerenter", focus);
      b.addEventListener("click", go);
      list.append(b);
      return b;
    };
    const slug = (id: string) =>
      id
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/-$/, "");
    // (B3, 17 Dec 2026: the launches' kernels compiled ahead while the list is open — the one focused first, then the destinations, then
    // the missions; a cold launch to Gargantua's side waited 12.6 s on kerr-mini for a kernel the title had never asked)
    const { destinations, missions } = shipItems(this.vessel);
    const viaOf = (x: ShipItem) => (x.locked ? null : (x.via ?? (x.scene ? `scene:${x.scene}` : null)));
    const vias = [...destinations, ...missions].map(viaOf).filter((v): v is string => !!v);
    const ahead = (first: ShipItem | null) => {
      const f = first ? viaOf(first) : null;
      const order = f ? [f, ...vias.filter((v) => v !== f)] : vias;
      const sent = order.join("|");
      if (sent === this.shipAheadSent) return;
      this.shipAheadSent = sent;
      this.game?.ahead?.(order);
    };
    const item = (x: ShipItem, first: boolean) => {
      const focus = () => {
        show(tr(x.title), tr(x.brief ?? x.text), {
          art: x.art,
          turning: !!x.go,
          mark: x.locked ? tr(x.locked) : x.mark ? tr(x.mark) : "",
          locked: !!x.locked,
        });
        ahead(x);
      };
      const b = entry(
        `title-ship-${slug(x.id)}`,
        x.id,
        tr(x.title),
        tr(x.text),
        x.locked ? "✕" : x.mark ? tr(x.mark) : null,
        focus,
        () => {
          if (x.locked) return focus();
          this.choose({ id: x.id, title: x.title, hint: x.text, art: x.art, craft: !!x.go, run: (g, o) => launchShip(g, x, o.vessel) });
        },
        first,
      );
      if (x.locked) {
        b.classList.add("locked");
        b.setAttribute("aria-disabled", "true");
      }
    };
    list.append(el("h4", "tt-group", tr(S.where)));
    destinations.forEach((x, i) => item(x, i === 0));
    list.append(el("h4", "tt-group", tr(this.vessel === "ranger" ? S.missions : S.scenes)));
    for (const x of missions) item(x, false);
    // (the rest: the craft placed anywhere; every mission's briefing)
    list.append(el("h4", "tt-group", tr(S.more)));
    for (const a of mode.activities.filter((x) => x.opens)) {
      const focus = () => show(tr(a.title), tr(a.hint), { turning: !!a.craft });
      entry(`title-act-${a.id}`, a.id, tr(a.title), tr(a.hint), null, focus, () => this.choose(a));
    }
    page.append(
      st.el,
      this.crumb(tr(mode.title)),
      tabs,
      h("div", { class: "tt-list-body" }, h("div", { class: "tt-list-side" }, list), cap.el),
      this.foot([
        ["confirm", T.launch],
        ["tabNext", S.craft],
      ]),
    );
    const d0 = destinations[0]!;
    show(tr(d0.title), tr(d0.text), { art: d0.art, turning: true });
    ahead(null);
    return page;
  }

  // ------------------------------------------------------------------ by plane (E4)

  private planeTab: PlaneTab = "free";
  /** the preview's picture changed (By plane: the setting focused — the aircraft, the airfield, the hour, the weather) */
  private previewArt: ((url: string) => void) | null = null;
  private flightChoice: FlightChoice = lastFlight();
  private lessonHow: LessonHow = "guided";
  private figureHow: FigureHow = "fly";

  /** By plane: four tabs (LB / RB, Q / E) — a free flight set up, the combat, the school, the challenges. */
  private planeScreen(): MenuScreen {
    return {
      id: "mode:plane",
      build: () => this.buildPlane(),
      action: (a) => {
        if (a !== "tabPrev" && a !== "tabNext") return false;
        const i = PLANE_TABS.findIndex((x) => x.id === this.planeTab);
        this.planeTab = PLANE_TABS[(i + (a === "tabNext" ? 1 : PLANE_TABS.length - 1)) % PLANE_TABS.length]!.id;
        this.router?.refresh();
        return true;
      },
    };
  }

  private buildPlane(): HTMLElement {
    const page = h("div", { class: "tt-page tt-list tt-full tt-plane", "data-mode": "plane", "data-tab": this.planeTab });
    const tabs = h(
      "div",
      { class: "tt-tabs", role: "tablist", "data-nav-skip": "" },
      ...PLANE_TABS.map((x) => {
        const b = button({ label: tr(x.label), on: this.planeTab === x.id, testid: `title-tab-${x.id}` });
        b.classList.add("tt-tab");
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", String(this.planeTab === x.id));
        b.addEventListener("click", () => {
          this.planeTab = x.id;
          this.router?.refresh();
        });
        return b;
      }),
    );
    // the picture behind, and the thing focused said over its foot
    const st = stage({ url: this.planeTab === "free" ? aircraftArt(this.flightChoice.aircraft) : MODE_ART.plane.wide });
    this.previewArt = (url) => st.show({ url, meanwhile: MODE_ART.plane.wide });
    const cap = this.caption();
    const show = (title: string, text: string, mark = "") => cap.say({ title, text, mark });
    const side = h("div", { class: "tt-list-side" });
    if (this.planeTab === "free") this.planeFree(side, show);
    else this.planeList(side, show);
    // (CM3: the tab changed — its page built again —, the departure with it; after the build: the router's screen then shown)
    queueMicrotask(() => this.departNow());
    page.append(
      st.el,
      this.crumb(tr(MODES.find((x) => x.id === "plane")!.title)),
      tabs,
      h("div", { class: "tt-list-body" }, side, cap.el),
      this.foot([
        ["confirm", { fr: "Lancer", en: "Launch" }],
        ["tabNext", P.tab],
      ]),
    );
    return page;
  }

  /** A setting's row: its name, its value between ◂ ▸ — ← → (the D-pad) change it, a click the next, Enter its own
   *  (the airfield: its list). */
  private selector(
    label: string,
    testid: string,
    value: () => string,
    step: (d: number) => void,
    changed: () => void,
    enter?: () => void,
    art?: () => string,
  ) {
    const val = el("b", "", "");
    const b = h(
      "button",
      { class: "m-item tt-sel", type: "button", role: "slider", "aria-label": label, "data-testid": testid, "data-focus-id": testid },
      el("span", "tt-sel-label", label),
      h("span", { class: "tt-sel-val" }, el("i", "", "◂"), val, el("i", "", "▸")),
    );
    const render = () => {
      val.textContent = value();
      b.setAttribute("aria-valuetext", value());
    };
    const showArt = () => {
      if (art) this.previewArt?.(art());
    };
    const go = (d: number) => {
      step(d);
      render();
      changed();
      showArt();
    };
    // (its value changed elsewhere: a point chosen on the globe)
    b.addEventListener("reread", render);
    b.addEventListener("focus", showArt);
    b.addEventListener("pointerenter", showArt);
    b.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      e.stopPropagation();
      go(e.key === "ArrowRight" ? 1 : -1);
    });
    b.addEventListener("click", (e) => {
      if (enter) return enter();
      // (a click on the value's left part: back)
      const r = b.getBoundingClientRect();
      go(e.clientX > 0 && e.clientX < r.left + r.width * 0.55 ? -1 : 1);
    });
    render();
    return b;
  }

  private planeFree(side: HTMLElement, show: (title: string, text: string, mark?: string) => void) {
    const c = this.flightChoice;
    const pick = <T>(xs: { id: T; label: Text }[], id: T) => tr(xs.find((x) => x.id === id)?.label ?? xs[0]!.label);
    const changed = () => {
      keepFlight(c);
      show(tr(PLANE_TABS[0]!.label), tr(P.freeText), flightLine(c));
      this.departNow();
    };
    const field = () => FIELDS.find((f) => f.id === c.field);
    side.append(
      this.selector(
        tr(P.aircraft),
        "title-flight-aircraft",
        () => pick(AIRCRAFT, c.aircraft),
        (d) => (c.aircraft = cycle(AIRCRAFT, AIRCRAFT.find((x) => x.id === c.aircraft)!, d).id),
        changed,
        undefined,
        () => aircraftArt(c.aircraft),
      ),
      this.selector(
        tr(P.field),
        "title-flight-field",
        () => fieldLabel(c),
        (d) => {
          // (◂ ▸: the game's sites; any other airport of the world by the list — Enter)
          c.field = cycle(FIELDS, field() ?? FIELDS[0]!, d).id;
          c.fieldName = undefined;
        },
        changed,
        () => this.router?.push(this.fieldPicker()),
        () => FIELD_ART,
      ),
      this.selector(
        tr(P.start),
        "title-flight-start",
        () => pick(startsOf(c.aircraft), c.start),
        (d) => (c.start = cycle(startsOf(c.aircraft), startsOf(c.aircraft).find((x) => x.id === c.start)!, d).id),
        changed,
      ),
      this.selector(
        tr(P.hour),
        "title-flight-hour",
        () => pick(HOURS, c.hour),
        (d) => (c.hour = cycle(HOURS, HOURS.find((x) => x.id === c.hour)!, d).id),
        changed,
        undefined,
        () => hourArt(c.hour),
      ),
      this.selector(
        tr(P.weather),
        "title-flight-weather",
        () => pick(WEATHERS, c.weather),
        (d) => (c.weather = cycle(WEATHERS, WEATHERS.find((x) => x.id === c.weather)!, d).id),
        changed,
        undefined,
        () => weatherArt(c.weather),
      ),
      this.selector(
        tr(P.fuel),
        "title-flight-fuel",
        () => `${Math.round(c.fuel * 100)} %`,
        (d) => (c.fuel = cycle(FUELS, c.fuel, d)),
        changed,
      ),
    );
    const fly = h(
      "button",
      { class: "m-item tt-launch", type: "button", "data-testid": "title-flight-fly", "data-focus-id": "fly", "data-autofocus": "" },
      el("span", "", tr(P.fly)),
      el("small", "", tr(P.flyHint)),
    );
    fly.addEventListener("click", () => this.choose({ id: "plane-flight", title: P.fly, hint: P.flyHint, run: (g) => g.flight({ ...c }) }));
    side.append(fly);
    changed();
  }

  /** Combat, the school, the challenges: a list (in groups), each entry launched as it says. */
  private planeList(side: HTMLElement, show: (title: string, text: string, mark?: string) => void) {
    const tab = this.planeTab;
    const items: PlaneItem[] = tab === "combat" ? combatItems() : tab === "school" ? lessonItems() : challengeItems();
    if (tab === "school")
      side.append(
        this.selector(
          tr(P.how),
          "title-lesson-how",
          () => tr(LESSON_HOWS.find((x) => x.id === this.lessonHow)!.label),
          (d) => (this.lessonHow = cycle(LESSON_HOWS, LESSON_HOWS.find((x) => x.id === this.lessonHow)!, d).id),
          () => {},
        ),
      );
    if (tab === "challenges")
      side.append(
        this.selector(
          tr(P.how),
          "title-figure-how",
          () => tr(FIGURE_HOWS.find((x) => x.id === this.figureHow)!.label),
          (d) => (this.figureHow = cycle(FIGURE_HOWS, FIGURE_HOWS.find((x) => x.id === this.figureHow)!, d).id),
          () => {},
        ),
      );
    const list = h("nav", { class: "tt-acts", "aria-label": tr(PLANE_TABS.find((x) => x.id === tab)!.label) });
    items.forEach((it, i) => {
      if (it.group) list.append(el("h4", "tt-group", it.group));
      const b = h(
        "button",
        {
          class: "m-item tt-act",
          type: "button",
          "data-testid": `title-plane-${it.id.replace(":", "-")}`,
          "data-focus-id": it.id,
          ...(i === 0 ? { "data-autofocus": "" } : {}),
        },
        h("span", { class: "tt-act-row" }, el("span", "", it.title), it.mark ? el("em", "tt-act-mark", it.mark) : null),
        el("small", "", it.text),
      );
      const focus = () => {
        this.previewArt?.(planeArt(it.id) ?? MODE_ART.plane.wide);
        show(it.title, it.text, it.mark ?? "");
      };
      b.addEventListener("focus", focus);
      b.addEventListener("pointerenter", focus);
      b.addEventListener("click", () => {
        const [kind, id] = it.id.split(":") as [string, string];
        const title = { fr: it.title, en: it.title };
        this.choose({
          id: it.id,
          title,
          hint: { fr: it.text, en: it.text },
          opens: kind === "mission",
          run: (g) =>
            kind === "mission"
              ? g.mission(id)
              : kind === "fight"
                ? g.fight(id)
                : kind === "lesson"
                  ? g.lesson(id, this.lessonHow)
                  : kind === "challenge"
                    ? g.challenge(id)
                    : kind === "heli"
                      ? g.heliTask(id as HeliTaskId)
                      : g.figure(id, this.figureHow),
        });
      });
      list.append(b);
    });
    side.append(list);
    if (items[0]) {
      this.previewArt?.(planeArt(items[0].id) ?? MODE_ART.plane.wide);
      show(items[0].title, items[0].text, items[0].mark ?? "");
    }
  }

  /** The airfields, found by a few letters (ICAO or name), chosen by Enter or a click. */
  private fieldPicker(): MenuScreen {
    return {
      id: "plane:field",
      build: () => {
        const page = h("div", { class: "tt-page tt-list tt-picker" });
        const input = h("input", {
          class: "tt-search",
          type: "search",
          placeholder: tr(P.search),
          "aria-label": tr(P.search),
          "data-testid": "title-field-search",
          "data-autofocus": "",
        }) as HTMLInputElement;
        const list = h("nav", { class: "tt-acts tt-fields", "aria-label": tr(P.fieldTitle) });
        const choose = (id: string, name: string | undefined) => {
          this.flightChoice.field = id;
          this.flightChoice.fieldName = name;
          keepFlight(this.flightChoice);
          this.router?.back();
        };
        const item = (id: string, title: string, sub: string, name: string | undefined) => {
          const b = h(
            "button",
            { class: "m-item tt-act", type: "button", "data-testid": `title-field-${id}`, "data-focus-id": `field-${id}` },
            el("span", "", title),
            el("small", "", sub),
          );
          if (id === this.flightChoice.field) b.classList.add("on");
          b.addEventListener("click", () => choose(id, name));
          return b;
        };
        // (the game's sites first, then the world's airports — searched as the letters come, the last search's kept alone —,
        // and a code typed whole that neither has: kept as it is, siteByName finds it at the launch)
        let seq = 0;
        const fill = async () => {
          const q = input.value.trim();
          const ql = q.toLowerCase();
          const sites = FIELDS.filter((f) => !ql || f.name.toLowerCase().includes(ql) || (f.icao ?? "").toLowerCase().startsWith(ql));
          const n = ++seq;
          const world = await airportSearch(q, 80);
          if (n !== seq) return;
          const siteIds = new Set(sites.map((f) => f.icao ?? f.id));
          // (a code: typed in capitals, or with a figure — a word typed in small letters is a name's search)
          const code = /^[A-Z0-9-]{3,7}$/.test(q) || /^(?=.*\d)[A-Za-z0-9-]{3,7}$/.test(q) ? q.toUpperCase() : null;
          list.replaceChildren(
            ...(sites.length ? [el("h4", "tt-group", tr(P.sites))] : []),
            ...sites.map((f) => item(f.id, f.name, f.icao ?? "", undefined)),
            ...(world.length ? [el("h4", "tt-group", tr(P.world))] : []),
            ...world.filter((x) => !siteIds.has(x.id)).map((x) => item(x.id, x.name, x.line, x.name)),
            ...(code && !world.some((x) => x.id === code) && !sites.some((f) => f.icao === code)
              ? [item(code, `${code} — ${tr(P.anyCode)}`, tr(P.anyCodeHint), code)]
              : []),
          );
        };
        input.addEventListener("input", () => void fill());
        // (↓ from the search: into the list; Enter: the first found)
        input.addEventListener("keydown", (e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            list.querySelector<HTMLElement>("button")?.focus();
          } else if (e.key === "Enter") {
            e.preventDefault();
            list.querySelector<HTMLElement>("button")?.click();
          }
        });
        void fill();
        page.append(
          this.crumb(tr(P.fieldTitle)),
          h("div", { class: "tt-list-side tt-picker-body" }, input, list),
          this.foot([["confirm", { fr: "Choisir", en: "Choose" }]]),
        );
        return page;
      },
    };
  }

  /** More…: the rest of the game, in groups — play (every scene, load a game), create (photos, missions), together,
   *  learn (how to play, discover, the controls), measure (the Kerr Bench, confirmed: the page reloads), the game
   *  (the credits, the language). */
  private moreScreen(): MenuScreen {
    return { id: "more", build: () => this.buildMore() };
  }

  private buildMore(): HTMLElement {
    const page = h("div", { class: "tt-page tt-list tt-full tt-plane tt-more", "data-mode": "more" });
    const a = (id: string) => MORE.find((x) => x.id === id)!;
    const docs = (file: string) => () => window.open(new URL(`docs/${file}`, location.href).href, "_blank", "noopener");
    type Row = { id: string; title: Text; hint: Text; art: StagePicture; go: () => void };
    const run =
      (x: Activity): (() => void) =>
      () =>
        this.choose(x);
    const thumb = (scene: string): StagePicture => sceneArt(scene) ?? { url: MODE_ART.free.wide };
    const groups: [Text, Row[]][] = [
      [
        M.play,
        [
          { ...a("more-scenes"), art: thumb("Interstellar: along the disk (the film's close pass)"), go: run(a("more-scenes")) },
          {
            id: "more-load",
            title: T.load,
            hint: T.loadHint,
            art: thumb("Gargantua under the distant galaxy"),
            go: () => this.router?.push(this.loadScreen()),
          },
        ],
      ],
      [
        M.make,
        [
          { ...a("more-photo"), art: thumb("Earth: Mont Blanc from the Lac Blanc"), go: run(a("more-photo")) },
          { ...a("more-editor"), art: { url: MODE_ART.plane.wide }, go: run(a("more-editor")) },
        ],
      ],
      [
        M.together,
        !this.game || this.game.networkShown()
          ? [{ ...a("more-network"), art: { url: MODE_ART.ship.wide }, go: run(a("more-network")) }]
          : [],
      ],
      [
        M.learn,
        [
          { id: "more-howto", title: M.howTo, hint: M.howToHint, art: { url: MODE_ART.foot.wide }, go: docs("comment-jouer.html") },
          { id: "more-guides", title: M.guides, hint: M.guidesHint, art: { url: MODE_ART.plane.wide }, go: docs("guides/index.html") },
          {
            id: "more-discover",
            title: M.discover,
            hint: M.discoverHint,
            art: thumb("Kerr a=0.94, near edge-on"),
            go: docs("decouvrir.html"),
          },
          { ...a("more-controls"), art: { url: MODE_ART.plane.wide }, go: run(a("more-controls")) },
        ],
      ],
      [M.measure, [{ ...a("more-bench"), art: { url: MODE_ART.free.wide }, go: () => this.router?.push(this.benchScreen()) }]],
      [
        M.game,
        [
          {
            id: "more-credits",
            title: M.credits,
            hint: M.creditsHint,
            art: thumb("Kerr a=0.94, near edge-on"),
            go: () => this.router?.push(this.creditsScreen()),
          },
        ],
      ],
    ];
    const st = stage(groups[0]![1][0]!.art);
    const cap = this.caption();
    const show = (r: Pick<Row, "title" | "hint" | "art">) => {
      st.show(r.art);
      cap.say({ title: tr(r.title), text: tr(r.hint) });
    };
    const list = h("nav", { class: "tt-acts", "aria-label": tr(T.more) });
    let first = true;
    for (const [g, rows] of groups) {
      if (!rows.length) continue;
      list.append(el("h4", "tt-group", tr(g)));
      for (const r of rows) {
        const b = h(
          "button",
          {
            class: "m-item tt-act",
            type: "button",
            "data-testid": `title-act-${r.id}`,
            "data-focus-id": r.id,
            ...(first ? { "data-autofocus": "" } : {}),
          },
          el("span", "", tr(r.title)),
          el("small", "", tr(r.hint)),
        );
        first = false;
        b.addEventListener("focus", () => show(r));
        b.addEventListener("pointerenter", () => show(r));
        b.addEventListener("click", r.go);
        list.append(b);
      }
    }
    // (the language: a row of its own — the menus redrawn in the other one, no reload: E9b)
    const langs = [
      { id: "fr" as const, label: { fr: "Français", en: "Français" } },
      { id: "en" as const, label: { fr: "English", en: "English" } },
    ];
    const langRow = this.selector(
      tr(M.language),
      "title-more-language",
      () => tr(langs.find((x) => x.id === lang)!.label),
      () => setLang(lang === "fr" ? "en" : "fr"),
      () => {},
    );
    const showLang = () => show({ title: M.language, hint: M.languageHint, art: thumb("Earth: the night side, Japan's lights") });
    langRow.addEventListener("focus", showLang);
    langRow.addEventListener("pointerenter", showLang);
    list.append(langRow);
    show(groups[0]![1][0]!);
    page.append(
      st.el,
      this.crumb(tr(T.more)),
      h("div", { class: "tt-list-body" }, h("div", { class: "tt-list-side" }, list), cap.el),
      this.foot([["confirm", T.choose]]),
    );
    return page;
  }

  /** The Kerr Bench confirmed: the page reloads for it. */
  private benchScreen(): MenuScreen {
    return {
      id: "more:bench",
      build: () => {
        const go = button({ label: tr(M.benchGo), kind: "primary", testid: "title-bench-go" });
        go.classList.add("m-item", "tt-launch");
        go.dataset.autofocus = "";
        go.addEventListener("click", () => this.choose(MORE.find((x) => x.id === "more-bench")!));
        const no = button({ label: tr(M.cancel), testid: "title-bench-cancel", onClick: () => this.router?.back() });
        no.classList.add("m-item", "tt-act");
        return h(
          "div",
          { class: "tt-page tt-list tt-confirm", "data-mode": "bench" },
          this.crumb(tr(M.benchTitle)),
          h(
            "div",
            { class: "tt-confirm-body" },
            el("p", "tt-preview-text", tr(M.benchText)),
            h("div", { class: "tt-confirm-acts" }, go, no),
          ),
          this.foot([["confirm", T.choose]]),
        );
      },
    };
  }

  /** The credits: a slow roll — the emblem, who made the game, then every work it is built on, by kind; ↑ ↓, the
   *  wheel or a drag take it over (it goes on by itself after a few seconds), Escape / B leave. */
  private creditsScreen(): MenuScreen {
    return {
      id: "credits",
      build: () => {
        const roll = h("div", {
          class: "tt-roll",
          tabindex: "0",
          "data-testid": "title-credits",
          "data-autofocus": "",
          "aria-label": tr(M.credits),
        });
        const inner = h("div", { class: "tt-roll-inner" });
        inner.append(
          h("img", { class: "tt-roll-mark", src: markUrl, alt: "" }),
          el("p", "tt-roll-name", "KERR"),
          el("p", "tt-roll-tag", tr(T.tagline)),
        );
        for (const sec of CREDITS) {
          const s = h(
            "section",
            { class: `tt-roll-sec tt-roll-${sec.id}`, "data-section": sec.id },
            el("h4", "tt-roll-title", tr(sec.title)),
          );
          for (const c of sec.items)
            s.append(
              h(
                "div",
                { class: "tt-roll-item" },
                el("p", "tt-roll-what", tr(c.what)),
                el("p", "tt-roll-who", whoOf(c)),
                c.licence ? el("p", "tt-roll-lic", c.licence) : null,
              ),
            );
          inner.append(s);
        }
        inner.append(h("img", { class: "tt-roll-mark tt-roll-end", src: markUrl, alt: "" }), el("p", "tt-roll-thanks", tr(M.thanks)));
        roll.append(inner);
        // (by itself: ~38 px a second; a hand on it holds it 3 s; the reduced motion: still)
        const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
        let heldUntil = 0;
        let pos = 0;
        let last = performance.now();
        const hold = () => {
          heldUntil = performance.now() + 3000;
        };
        roll.addEventListener("wheel", hold, { passive: true });
        roll.addEventListener("pointerdown", hold);
        roll.addEventListener("keydown", (e) => {
          const d =
            e.key === "ArrowDown"
              ? 60
              : e.key === "ArrowUp"
                ? -60
                : e.key === "PageDown" || e.key === " "
                  ? roll.clientHeight * 0.8
                  : e.key === "PageUp"
                    ? -roll.clientHeight * 0.8
                    : 0;
          if (!d) return;
          e.preventDefault();
          e.stopPropagation();
          hold();
          roll.scrollBy({ top: d, behavior: "smooth" });
        });
        const step = (now: number) => {
          if (!roll.isConnected) return;
          const dt = Math.min(now - last, 100) / 1000;
          last = now;
          if (now < heldUntil || still) pos = roll.scrollTop;
          else {
            pos += 38 * dt;
            roll.scrollTop = pos;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        return h("div", { class: "tt-page tt-credits", "data-mode": "credits" }, roll, this.foot([], true));
      },
    };
  }

  private loadScreen(): MenuScreen {
    return {
      id: "load",
      build: () => {
        const saves: { name: string; label: string; save: GameSave }[] = [];
        const auto = autosave.get();
        if (auto) saves.push({ name: "autosave", label: tr(T.auto), save: auto });
        for (const s of slots.list()) saves.push({ name: s.name, label: s.name, save: s });
        const items: Activity[] = saves.map((s) => ({
          id: `load-${s.name}`,
          title: { fr: s.label, en: s.label },
          hint: {
            fr: `${saveLine(s.save.summary, "fr")} · ${agoText(Date.now() - s.save.savedAt, "fr")}`,
            en: `${saveLine(s.save.summary, "en")} · ${agoText(Date.now() - s.save.savedAt, "en")}`,
          },
          art: s.save.scene ?? undefined,
          run: (g) => g.toast(g.load(s.name)),
        }));
        const page = this.listPage("load", tr(T.load), sceneArt(FALLBACK_ART)!, items);
        if (!items.length) page.querySelector(".tt-acts")?.append(el("p", "tt-empty", tr(T.none)));
        return page;
      },
    };
  }
}

/** an entry's own picture: its scene's, an airport's (null: none) */
function artOf(a: Activity | null | undefined): StagePicture | null {
  if (!a) return null;
  const field = a.id.startsWith("airport-") ? AIRPORT_ART[a.id.slice(8)] : undefined;
  return field ? { url: field, meanwhile: MODE_ART.airport.wide } : a.art ? sceneArt(a.art) : null;
}

/** a saved game's picture when its scene has none */
const FALLBACK_ART = "Gargantua under the distant galaxy";

/** Continue: the game behind the screen. */
const CONTINUE: Activity = {
  id: "continue",
  title: { fr: "Continuer", en: "Continue" },
  hint: { fr: "", en: "" },
  run: (g) => g.resume(),
};
