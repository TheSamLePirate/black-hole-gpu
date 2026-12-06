import { AirportMap } from "./airportmap";
import { actionLabel } from "./airportactions";
import { trafficPresented } from "../controller/traffic";
import type { AirportNet } from "../game/airportnet";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import "./airportui.css";
// The airport mode's interface (docs/PLAN-AEROPORT-AAA.md V8, AAA-3). V8 (Sam, 26 Nov 2026: « dans ce mode, pas de HUD ni d'UI, à part le
// menu du haut qui se masque comme d'habitude ; une UI avec la liste des avions, les files — sélectionnables pour voir leurs infos et les
// suivre — ; le bandeau télé »): the game's HUD and panels hidden (body.airport-mode), this overlay alone. AAA-3 (Sam, 2 Dec 2026:
// « améliore l'ui/ux de la vue airport view, fais la AAA, et avec des toggles, une super manière de montrer les infos des vols, avions,
// leur status »): a broadcast's graphics —
// - the airport's identity at the top left (its code, its name, LIVE with the traffic's delay, its local time, its weather in one chip);
// - a row of toggles at the top right, each layer shown or not and remembered (the flight's strap, the movements board, the plan, the
//   radio, the tags over the aircraft, the weather, the director's desk, the cinema bars), and « Clean » — the picture and the strap;
// - the flight filmed as a broadcast's lower third: its airline's colour, its callsign, airline, aircraft and registration, its status
//   (FINAL, LANDED, LINED UP, TAKE-OFF ROLL…) and the countdown to its event, its movement's steps, its figures, where its data come
//   from (ADS-B and the report's age, or reconstructed);
// - the movements as an airport's board: arrivals, departures, about the airport, each row its airline's colour, its type, its runway,
//   its status chip, its countdown — chosen to follow it;
// - tags over the aircraft in the scene (ui/overlay.ts draws them, hidden behind buildings and relief).
// Its columns built once (the plan's canvas kept), their contents rebuilt four times a second at most, only when what they show changed.

import { AIRPORT_MODES } from "../cine/airport";
import {
  type Arrival,
  airportCraft,
  airportHooks,
  airportFollow,
  airportMode,
  airportNext,
  airportState,
  airportStop,
  callsignOf,
} from "../controller/airportview";
import type { TrafficCraft } from "../controller/traffic";
import tzLookup from "tz-lookup";
import { WEATHER_PRESETS, type WeatherPreset, type WeatherState } from "../weather";
import { WEATHER_NAMES } from "./weatherpanel";
import { t, tf, tr } from "../i18n";
import { liveryOf } from "../traffic/livery";
import { airlineName, typeName } from "../traffic/airlines";
import { AIRPORT_MODE_HELP, AIRPORT_MODE_LABEL } from "./camerapanel";
import { el as h } from "./kit";
import { onEscape } from "./keys";
import { unitsFor } from "./unitsys";
import { type AirportTag, countdown, type MovementStatus, movementStatus } from "./airportstatus";

const PHASE_LABEL: Record<string, string> = {
  parked: t("parked"),
  taxi: t("taxiing"),
  takeoff: t("take-off roll"),
  landing: t("landing"),
  approach: t("approach"),
  climb: t("climbing"),
  cruise: t("cruising"),
  descent: t("descending"),
  rotor: t("rotorcraft"),
};

const mmss = (s: number) => {
  const x = Math.max(0, Math.round(Math.abs(s)));
  return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`;
};
const nameOf = (c: TrafficCraft) => `${c.provenance === "synthetic" ? `${t("Synthetic")} · ` : ""}${callsignOf(c)}`;
const rgb = (c: readonly number[]) => `rgb(${c[0]},${c[1]},${c[2]})`;
/** an airline's colour for its chip: its fin's, lifted when too dark to read on the overlay's black */
const swatch = (cs: string, reg: string): readonly [number, number, number] => {
  const f = liveryOf(cs, reg).tail;
  const l = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
  if (l >= 70) return f;
  const k = 70 / Math.max(l, 1);
  return [Math.min(255, f[0] * k + 30), Math.min(255, f[1] * k + 30), Math.min(255, f[2] * k + 30)];
};

/** the overlay's layers, each shown or not (remembered in this browser) */
export const AIRPORT_LAYERS = ["flight", "board", "plan", "radio", "tags", "weather", "director", "bars"] as const;
export type AirportLayer = (typeof AIRPORT_LAYERS)[number];
const LAYER_LABEL: Record<AirportLayer, { fr: string; en: string }> = {
  flight: { fr: "Vol", en: "Flight" },
  board: { fr: "Mouvements", en: "Movements" },
  plan: { fr: "Plan", en: "Plan" },
  radio: { fr: "Radio", en: "Radio" },
  tags: { fr: "Étiquettes", en: "Tags" },
  weather: { fr: "Météo", en: "Weather" },
  director: { fr: "Réalisation", en: "Director" },
  bars: { fr: "Bandes", en: "Bars" },
};
const LAYER_HELP: Record<AirportLayer, { fr: string; en: string }> = {
  flight: {
    fr: "Le bandeau du vol filmé : statut, compte à rebours, étapes, chiffres",
    en: "The filmed flight's strap: status, countdown, steps, figures",
  },
  board: {
    fr: "Le tableau des arrivées, des départs et des avions autour de l’aéroport",
    en: "The arrivals, departures and nearby aircraft board",
  },
  plan: { fr: "Le plan de l’aéroport et ses avions", en: "The airport plan and its aircraft" },
  radio: { fr: "Les derniers échanges de la tour", en: "The tower's last exchanges" },
  tags: { fr: "Les étiquettes au-dessus des avions dans l’image", en: "The tags over the aircraft in the picture" },
  weather: { fr: "La météo de l’aéroport et ses réglages", en: "The airport's weather and its settings" },
  director: { fr: "Le pupitre de réalisation : modes et plans", en: "The director's desk: modes and shots" },
  bars: { fr: "Les bandes du cinéma (2,39:1)", en: "The cinema bars (2.39:1)" },
};
const DEFAULT_LAYERS: Record<AirportLayer, boolean> = {
  flight: true,
  board: true,
  plan: true,
  radio: true,
  tags: true,
  weather: false,
  director: true,
  bars: true,
};
/** « Clean »: the picture, the flight's strap and the desk */
const CLEAN: Partial<Record<AirportLayer, boolean>> = { board: false, plan: false, radio: false, tags: false, weather: false };
const STORE = "bh.airport.layers";

export interface AirportUiDeps {
  settings: { units?: "metric" | "imperial"; weather?: WeatherPreset; wind?: 0 | 1 | 2 | 3; trafficDelay?: number };
  network?(): AirportNet | null;
  cameraSettings?(): void;
  changeWeather?(preset: WeatherPreset, wind?: 0 | 1 | 2 | 3): void;
  activity?(enabled?: boolean): { enabled: boolean; network: unknown };
  weather?(): { summary: string; metar: string; state?: WeatherState; direction?: number };
  /** the mode left (the free camera kept where it is) */
  quit(): void;
  /** the radio's last lines (traffic/atc.ts) */
  radio?(): readonly { who: "tower" | "pilot"; text: string }[];
  /** the traffic's present [Unix s] — a film's own clock while one is filmed frame by frame (the wall's otherwise) */
  clock?(): number;
}

export class AirportUi {
  readonly root: HTMLElement;
  private map: AirportMap;
  private key = "";
  private unEscape: (() => void) | null = null;
  private at = -1;
  private interacting = false;
  private transition: HTMLElement;
  private trafficTab = "arr";
  private dockKey = "";
  private dock: HTMLElement | null = null;
  /** the cinema's bars (2.39:1 — the picture letterboxed) */
  private bars: HTMLElement;
  private layers: Record<AirportLayer, boolean>;
  /** the layers before « Clean » (none: not clean) */
  private beforeClean: Record<AirportLayer, boolean> | null = null;
  /** the columns, built once: the left (identity, plan, strap), the right (toggles, weather, radio, board) */
  private left: HTMLElement;
  private headSlot: HTMLElement;
  private strapSlot: HTMLElement;
  private right: HTMLElement;
  private rail: HTMLElement;
  private weatherSlot: HTMLElement;
  private radioSlot: HTMLElement;
  private boardSlot: HTMLElement;
  /** the tags over the aircraft, by id (tagOf) */
  private tags = new Map<string, AirportTag>();

  constructor(private d: AirportUiDeps) {
    this.layers = { ...DEFAULT_LAYERS, ...readLayers() };
    this.bars = h("div", "airport-bars");
    this.bars.append(h("div", "ab-top"), h("div", "ab-bottom"));
    this.bars.hidden = true;
    document.body.append(this.bars);
    this.root = h("aside", "airport-ui");
    this.root.dataset.testid = "airport-ui";
    this.root.hidden = true;
    // (its keys, its clicks: the panel's own — not the flight's, not the camera's drag)
    for (const ev of ["keydown", "pointerdown", "wheel"] as const) this.root.addEventListener(ev, (e) => e.stopPropagation());
    const fade = (this.transition = h("div", "airport-transition"));
    fade.hidden = true;
    fade.setAttribute("aria-live", "polite");
    document.body.append(fade);
    airportHooks.transition = (c) => {
      const al = airlineName(c.cs);
      fade.replaceChildren(
        h("small", "", tr({ fr: "PROCHAIN VOL", en: "NEXT FLIGHT" })),
        h("strong", "", callsignOf(c)),
        h("span", "", [al?.name, typeName(c.type), c.reg].filter(Boolean).join(" · ")),
      );
      fade.style.setProperty("--airline", rgb(swatch(c.cs, c.reg)));
      fade.hidden = false;
      fade.classList.remove("playing");
      void fade.offsetWidth;
      fade.classList.add("playing");
    };
    fade.addEventListener("animationend", () => {
      fade.hidden = true;
    });
    this.root.addEventListener(
      "pointerdown",
      () => {
        this.interacting = true;
      },
      true,
    );
    const release = () => {
      setTimeout(() => {
        this.interacting = false;
      }, 80);
    };
    document.addEventListener("pointerup", release, true);
    document.addEventListener("pointercancel", release, true);
    this.root.addEventListener(
      "keydown",
      () => {
        this.interacting = true;
      },
      true,
    );
    document.addEventListener("keyup", release, true);
    window.addEventListener("blur", () => {
      this.interacting = false;
    });
    this.map = new AirportMap((id) => {
      airportFollow(id);
      this.key = "";
    });
    this.left = h("div", "au-col au-left");
    this.headSlot = h("div", "au-slot-head");
    this.strapSlot = h("div", "au-slot-strap");
    this.left.append(this.headSlot, this.map.root, this.strapSlot);
    this.right = h("div", "au-col au-right");
    this.rail = h("nav", "au-rail");
    this.rail.setAttribute("aria-label", tr({ fr: "Calques de l’interface", en: "Interface layers" }));
    this.rail.dataset.testid = "airport-ui-layers";
    this.weatherSlot = h("div", "au-slot-weather");
    this.radioSlot = h("div", "au-slot-radio");
    this.boardSlot = h("div", "au-slot-board");
    this.right.append(this.rail, this.weatherSlot, this.radioSlot, this.boardSlot);
    this.root.append(this.left, this.right);
    document.body.append(this.root);
    this.buildRail();
  }

  /** whether a layer is shown */
  shown(layer: AirportLayer): boolean {
    return this.layers[layer];
  }

  /** A layer shown or hidden (`on` omitted: switched); « Clean » left when one is shown again. */
  setLayer(layer: AirportLayer, on = !this.layers[layer]) {
    this.layers[layer] = on;
    if (on && this.beforeClean && CLEAN[layer] === false) this.beforeClean = null;
    writeLayers(this.layers);
    this.key = "";
    this.dockKey = "";
    this.buildRail();
    this.build();
  }

  /** « Clean »: the picture, the strap and the desk — again: the layers as they were */
  toggleClean() {
    if (this.beforeClean) {
      this.layers = this.beforeClean;
      this.beforeClean = null;
    } else {
      this.beforeClean = { ...this.layers };
      Object.assign(this.layers, CLEAN);
    }
    writeLayers(this.layers);
    this.key = "";
    this.buildRail();
    this.build();
  }

  /** The tag over an aircraft of the scene (ui/overlay.ts): those in the movements and about the airport — none when the layer is off. */
  tagOf(id: string): AirportTag | null {
    return this.layers.tags && airportState() ? (this.tags.get(id) ?? null) : null;
  }

  /** A frame: shown while the mode is on (body.airport-mode), its contents rebuilt when they changed (4 Hz at most). */
  frame(nowMs: number) {
    const S = airportState();
    document.body.classList.toggle("airport-mode", !!S);
    this.root.hidden = !S;
    this.bars.hidden = !S || !this.layers.bars;
    if (!S) {
      this.unEscape?.();
      this.unEscape = null;
      this.transition.hidden = true;
      this.key = "";
      this.tags.clear();
      return;
    }
    if (!this.unEscape) this.unEscape = onEscape(() => airportStop());
    this.map.root.hidden = !this.layers.plan;
    this.map.update(
      nowMs,
      S.code,
      S.lat,
      S.lon,
      S.ways,
      this.d.network?.() ?? null,
      [...S.queue.map((q) => q.c), ...S.others],
      S.presented?.c.id ?? S.current ?? S.filler,
    );
    if (this.interacting || nowMs - this.at < 250) return;
    this.at = nowMs;
    this.makeTags();
    const clock = this.root.querySelector(".au-clock b");
    if (clock) clock.textContent = this.clockText(S.lat, S.lon);
    if (this.root.contains(document.activeElement) && document.activeElement?.tagName === "SELECT") return;
    const filmed = S.presented?.c.id ?? S.pinned ?? S.current ?? S.filler;
    const cur = filmed ? airportCraft(filmed) : null;
    const U = unitsFor(this.d.settings);
    const key = [
      JSON.stringify(this.d.weather?.()),
      `${this.d.activity?.().enabled}:${this.d.activity?.().network}`,
      S.code,
      S.dir.mode,
      S.shot,
      S.current,
      S.pinned,
      S.queue.map((q) => `${q.c.id}:${Math.round(q.eta)}:${q.c.gnd}:${q.dep}`).join(","),
      S.others.map((c) => `${c.id}:${c.phase}`).join(","),
      cur ? `${Math.round(U.alt(cur.msl) / 10)}:${Math.round(U.spd(Math.hypot(...cur.v)))}:${Math.round(cur.age)}` : "",
      cur ? JSON.stringify(trafficPresented(cur.id)?.pose) : "",
      this.d.radio?.().length ?? 0,
      this.d.radio?.().at(-1)?.text ?? "",
      Math.round(this.d.settings.trafficDelay ?? 0),
    ].join("|");
    if (key === this.key) return;
    this.key = key;
    this.build();
  }

  private clockText(lat: number, lon: number) {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: tzLookup(lat, lon),
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(new Date(((this.d.clock?.() ?? Date.now() / 1000) - Math.max(0, this.d.settings.trafficDelay ?? 0)) * 1000));
  }

  /** the tags over the aircraft: the movements' (their status and countdown), the filmed one's apart, those about the airport */
  private makeTags() {
    const S = airportState();
    this.tags.clear();
    if (!S) return;
    const filmed = S.presented?.c.id ?? S.pinned ?? S.current ?? S.filler;
    for (const q of S.queue) {
      const s = movementStatus(q.c, q);
      this.tags.set(q.c.id, {
        title: callsignOf(q.c),
        sub: [q.c.type, s.label, s.eta === null ? "" : countdown(s)].filter(Boolean).join(" · "),
        tone: q.c.id === filmed ? "filmed" : s.tone,
        colour: swatch(q.c.cs, q.c.reg),
      });
    }
    for (const c of S.others)
      this.tags.set(c.id, {
        title: callsignOf(c),
        sub: [c.type, movementStatus(c, null).label].filter(Boolean).join(" · "),
        tone: c.id === filmed ? "filmed" : "other",
        colour: swatch(c.cs, c.reg),
      });
    if (filmed && !this.tags.has(filmed)) {
      const c = airportCraft(filmed);
      if (c)
        this.tags.set(c.id, {
          title: callsignOf(c),
          sub: [c.type, movementStatus(c, null).label].filter(Boolean).join(" · "),
          tone: "filmed",
          colour: swatch(c.cs, c.reg),
        });
    }
  }

  /** the toggles' row (rebuilt when a layer changes) */
  private buildRail() {
    const items: HTMLElement[] = [];
    for (const layer of AIRPORT_LAYERS) {
      const b = h("button", `au-toggle${this.layers[layer] ? " on" : ""}`, tr(LAYER_LABEL[layer]));
      b.title = tr(LAYER_HELP[layer]);
      b.setAttribute("aria-pressed", String(this.layers[layer]));
      b.dataset.testid = `airport-layer-${layer}`;
      b.onclick = () => this.setLayer(layer);
      items.push(b);
    }
    const clean = h("button", `au-toggle au-clean${this.beforeClean ? " on" : ""}`, tr({ fr: "Épuré", en: "Clean" }));
    clean.title = tr({
      fr: "L’image seule, avec le bandeau du vol et le pupitre",
      en: "The picture alone, with the flight strap and the desk",
    });
    clean.setAttribute("aria-pressed", String(!!this.beforeClean));
    clean.dataset.testid = "airport-ui-fold";
    clean.onclick = () => this.toggleClean();
    this.rail.replaceChildren(clean, h("span", "au-rail-sep"), ...items);
  }

  private build() {
    const S = airportState();
    if (!S) return;
    const U = unitsFor(this.d.settings);
    const L = this.layers;
    this.root.classList.toggle("au-nodock", !L.director);
    // ---- the airport's identity
    {
      const head = h("header", "au-head");
      const top = h("div", "au-eyebrow");
      const live = h("span", "au-live", tr({ fr: "EN DIRECT", en: "LIVE" }));
      const delay = Math.max(0, this.d.settings.trafficDelay ?? 0);
      top.append(live);
      if (delay > 0) {
        const lag = h("span", "au-delay", tr({ fr: "différé {0}", en: "{0} delay" }).replace("{0}", mmss(delay)));
        lag.title = tr({
          fr: "Le trafic est montré avec ce retard sur le temps réel, pour reconstituer chaque atterrissage entre ses relevés",
          en: "The traffic is shown this far behind real time, so each landing can be rebuilt between its reports",
        });
        top.append(lag);
      }
      const title = h("div", "au-title");
      title.append(h("b", "", S.code), h("span", "", S.name));
      const quit = h("button", "au-icon", "×");
      quit.title = t("Leave the airport view");
      quit.setAttribute("aria-label", quit.title);
      quit.dataset.testid = "airport-ui-quit";
      quit.onclick = () => {
        airportStop();
        this.d.quit();
      };
      const row = h("div", "au-head-row");
      const clock = h("div", "au-clock");
      clock.dataset.testid = "airport-ui-clock";
      clock.append(h("b", "", this.clockText(S.lat, S.lon)), h("small", "", tzLookup(S.lat, S.lon).replaceAll("_", " ")));
      row.append(clock);
      const w = this.d.weather?.();
      if (w) {
        const chip = h("button", `au-wx-chip${L.weather ? " on" : ""}`);
        chip.dataset.testid = "airport-ui-weather-chip";
        chip.title = tr({ fr: "Météo de l’aéroport — ouvrir les réglages", en: "The airport's weather — open its settings" });
        chip.setAttribute("aria-pressed", String(L.weather));
        // (no weather drawn — a fair sky —: the preset's name and the sun)
        const st = w.state;
        chip.append(
          weatherIcon(st ?? null),
          h(
            "span",
            "",
            st
              ? [
                  tr(WEATHER_NAMES[st.kind]),
                  `${U.fSpd(st.wind.u10)} ${String(Math.round(w.direction ?? 0)).padStart(3, "0")}°`,
                  st.air ? `${Math.round(st.air.T)} °C` : "",
                  `${(st.visibility / 1000).toFixed(st.visibility < 10_000 ? 1 : 0)} km`,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : tr(WEATHER_NAMES[this.d.settings.weather ?? "fair"]),
          ),
        );
        chip.onclick = () => this.setLayer("weather");
        row.append(chip);
      }
      head.append(top, title, quit, row);
      this.headSlot.replaceChildren(head);
    }
    // ---- the weather (built hidden too: its METAR read by the tests)
    this.weatherSlot.replaceChildren(this.weatherBox(S.code));
    this.weatherSlot.hidden = !L.weather;
    // ---- the radio
    {
      const R = this.d.radio?.() ?? [];
      const box = h("section", "au-radio");
      box.dataset.testid = "airport-ui-radio";
      box.append(h("div", "au-label", `${t("Radio")} · ${towerOf(S.name)}`));
      if (!R.length) box.append(h("div", "au-none", tr({ fr: "Fréquence calme", en: "Frequency quiet" })));
      for (const l of R.slice(-3)) box.append(h("div", `au-radio-line ${l.who}`, l.text));
      this.radioSlot.replaceChildren(box);
      this.radioSlot.hidden = !L.radio;
    }
    // ---- the flight filmed: the broadcast's strap
    {
      const filmed = S.presented?.c.id ?? S.pinned ?? S.current ?? S.filler;
      const cur = filmed ? airportCraft(filmed) : null;
      const q = cur ? (S.presented?.c.id === cur.id ? S.presented : (S.queue.find((x) => x.c.id === cur.id) ?? null)) : null;
      this.strapSlot.replaceChildren(...(cur ? [this.card(cur, q, S.pinned === cur.id, U)] : [this.waitingCard(S.queue)]));
      this.strapSlot.hidden = !L.flight;
    }
    // ---- the board
    {
      const arr = S.queue.filter((q) => !q.dep);
      const dep = S.queue.filter((q) => q.dep);
      const traffic = h("section", "au-traffic");
      traffic.dataset.testid = "airport-ui-board";
      const tabs = h("div", "au-traffic-tabs");
      tabs.setAttribute("role", "tablist");
      for (const [id, label, count] of [
        ["arr", t("Arrivals"), arr.length],
        ["dep", t("Departures"), dep.length],
        ["other", tr({ fr: "Autour", en: "Nearby" }), S.others.length],
      ] as const) {
        const button = h("button", this.trafficTab === id ? "on" : "");
        button.append(h("span", "", label), h("b", "", String(count)));
        button.setAttribute("role", "tab");
        button.setAttribute("aria-selected", String(this.trafficTab === id));
        button.dataset.testid = `airport-ui-tab-${id}`;
        button.onclick = () => {
          this.trafficTab = id;
          this.key = "";
          this.build();
        };
        tabs.append(button);
      }
      traffic.append(tabs);
      const filmed = S.presented?.c.id ?? S.current;
      const lists = [
        this.list("arr", arr, filmed, S.pinned),
        this.list("dep", dep, filmed, S.pinned),
        this.others(S.others, filmed, S.pinned, U),
      ];
      lists.forEach((list, i) => {
        list.hidden = ["arr", "dep", "other"][i] !== this.trafficTab;
        traffic.append(list);
      });
      this.boardSlot.replaceChildren(traffic);
      this.boardSlot.hidden = !L.board;
    }
    // ---- the director's desk
    const dock = this.controls();
    dock.hidden = !L.director;
    if (dock.parentElement !== this.root) {
      this.root.querySelector(".au-director")?.remove();
      this.root.append(dock);
    }
  }

  private weatherBox(code: string) {
    const weather = this.d.weather?.();
    const box = h("section", "au-weather");
    box.dataset.testid = "airport-ui-weather";
    box.append(h("div", "au-label", t("Weather")));
    if (!weather) {
      box.append(h("div", "au-none", "—"));
      return box;
    }
    const raw = h("div", "au-metar", weather.metar);
    raw.dataset.testid = "airport-ui-metar";
    raw.title = weather.summary;
    if (this.d.changeWeather) {
      const controls = h("div", "au-seg");
      for (const real of [true, false]) {
        const b = h("button", "", tr(real ? { fr: "Météo réelle", en: "Live weather" } : { fr: "Météo du jeu", en: "Game weather" }));
        const active = (this.d.settings.weather === "real") === real;
        b.classList.toggle("on", active);
        b.setAttribute("aria-pressed", String(active));
        b.dataset.testid = real ? "airport-weather-real" : "airport-weather-game";
        b.onclick = () => {
          this.d.changeWeather?.(real ? "real" : "fair");
          this.key = "";
          this.build();
        };
        controls.append(b);
      }
      box.append(controls);
      if (this.d.settings.weather !== "real") {
        const select = h("select", "au-select");
        select.setAttribute("aria-label", tr({ fr: "Conditions météo", en: "Weather conditions" }));
        select.dataset.testid = "airport-weather-preset";
        for (const preset of WEATHER_PRESETS.filter((p) => p !== "real")) {
          const option = h("option", "", tr(WEATHER_NAMES[preset]));
          option.value = preset;
          option.selected = preset === this.d.settings.weather;
          select.append(option);
        }
        select.onchange = () => {
          this.d.changeWeather?.(select.value as WeatherPreset);
          this.key = "";
          this.build();
        };
        box.append(select);
        const wind = h("select", "au-select");
        wind.setAttribute("aria-label", tr({ fr: "Vent par temps clair", en: "Fair weather wind" }));
        for (const [i, label] of [
          tr({ fr: "Calme", en: "Calm" }),
          tr({ fr: "Léger", en: "Light" }),
          tr({ fr: "Modéré", en: "Moderate" }),
          tr({ fr: "Fort", en: "Strong" }),
        ].entries()) {
          const o = h("option", "", label);
          o.value = String(i);
          o.selected = i === this.d.settings.wind;
          wind.append(o);
        }
        wind.hidden = this.d.settings.weather !== "fair";
        wind.onchange = () => this.d.changeWeather?.(this.d.settings.weather ?? "fair", Number(wind.value) as 0 | 1 | 2 | 3);
        box.append(wind);
      }
    }
    const w = weather.state;
    if (w) {
      const graphic = h("div", "au-weather-graphic");
      const compass = h("div", "au-compass");
      compass.append(h("span", "", "N"));
      const arrow = h("b", "", "↑");
      arrow.style.transform = `rotate(${weather.direction ?? 0}deg)`;
      compass.append(arrow);
      compass.title = `${Math.round(weather.direction ?? 0)}°`;
      const sky = h("div", "au-sky");
      const symbol = h("strong", "au-weather-symbol");
      symbol.append(weatherIcon(w));
      sky.append(symbol, h("span", "", tr(WEATHER_NAMES[w.kind])));
      const facts = h("div", "au-weather-facts");
      facts.append(
        h("b", "", `${unitsFor(this.d.settings).fSpd(w.wind.u10)} · ${Math.round(weather.direction ?? 0)}°`),
        h("span", "", `VIS ${(w.visibility / 1000).toFixed(1)} km`),
        h("span", "", w.air ? `${w.air.T.toFixed(1)} °C · ${Math.round(w.air.qnh)} hPa` : "—"),
      );
      graphic.append(compass, sky, facts);
      box.append(graphic);
    }
    const details = h("details", "au-weather-details");
    details.open = this.weatherSlot.querySelector<HTMLDetailsElement>(".au-weather-details")?.open ?? false;
    details.append(h("summary", "", `METAR · ${code}`), raw, h("p", "", weather.summary));
    box.append(details);
    return box;
  }

  private controls() {
    const S = airportState()!;
    const activity = this.d.activity?.();
    const key = `${S.dir.mode}|${S.pinned}|${this.layers.bars}|${activity?.enabled}|${!!activity?.network}`;
    if (this.dock && key === this.dockKey) {
      this.dock.querySelector(".au-shot-status")!.textContent = `${AIRPORT_MODE_LABEL[S.dir.mode]} / ${AIRPORT_MODE_LABEL[S.shot]}`;
      return this.dock;
    }
    const dock = h("section", "au-director");
    this.dock = dock;
    this.dockKey = key;
    dock.setAttribute("aria-label", t("Director"));
    dock.dataset.testid = "airport-ui-director";
    const header = h("div", "au-dock-head");
    header.append(
      h("span", "au-label", tr({ fr: "RÉALISATION / CAMÉRAS", en: "DIRECTOR / CAMERAS" })),
      h("span", "au-shot-status", `${AIRPORT_MODE_LABEL[S.dir.mode]} / ${AIRPORT_MODE_LABEL[S.shot]}`),
    );
    const modes = h("div", "au-camera-modes");
    for (const automatic of [true, false]) {
      const group = h("div", "au-seg");
      group.setAttribute(
        "aria-label",
        tr(automatic ? { fr: "Réalisation automatique", en: "Automatic direction" } : { fr: "Angles de caméra", en: "Camera angles" }),
      );
      for (const mode of AIRPORT_MODES.filter((m) => (m === "auto" || m === "cinema") === automatic)) {
        const b = h("button", S.dir.mode === mode ? "on" : "", AIRPORT_MODE_LABEL[mode]);
        b.title = AIRPORT_MODE_HELP[mode];
        b.setAttribute("aria-pressed", String(S.dir.mode === mode));
        b.dataset.testid = `airport-ui-mode-${mode}`;
        b.onclick = () => {
          airportMode(mode);
          this.key = "";
          this.build();
        };
        group.append(b);
      }
      modes.append(group);
    }
    const actions = h("div", "au-dock-actions");
    const action = (label: string, id: string, run: () => void, pressed?: boolean) => {
      const b = h("button", "au-btn", label);
      b.dataset.testid = id;
      if (pressed !== undefined) b.setAttribute("aria-pressed", String(pressed));
      b.onclick = () => {
        run();
        this.key = "";
        this.build();
      };
      actions.append(b);
      return b;
    };
    action(t("Next movement"), "airport-ui-next", () => airportNext());
    const release = action(tr({ fr: "Libérer le suivi", en: "Release tracking" }), "airport-ui-release", () => airportFollow(null));
    release.disabled = !S.pinned;
    action(t(this.layers.bars ? "Cinema bars: on" : "Cinema bars: off"), "airport-ui-bars", () => this.setLayer("bars"), this.layers.bars);
    if (activity)
      action(
        t(activity.enabled ? "Supplemental traffic: on" : "Supplemental traffic: off"),
        "airport-ui-activity",
        () => {
          this.d.activity?.(!activity.enabled);
        },
        activity.enabled,
      ).disabled = !activity.network;
    if (this.d.cameraSettings)
      action(tr({ fr: "Réglages caméra ↗", en: "Camera settings ↗" }), "airport-ui-camera-settings", () => this.d.cameraSettings?.());
    dock.append(header, modes, actions);
    return dock;
  }

  /** a board's row: its airline's colour, its callsign and airline, its type, its runway, its status, its countdown */
  private row(c: TrafficCraft, s: MovementStatus, right: string, rwy: string, cur: string | null, pinned: string | null) {
    const r = h("button", "au-row");
    r.dataset.testid = `airport-ui-row-${c.id}`;
    r.classList.toggle("on", c.id === cur);
    r.classList.toggle("pin", c.id === pinned);
    const sw = h("i", "au-sw");
    sw.style.background = rgb(swatch(c.cs, c.reg));
    const id = h("span", "au-id");
    const al = airlineName(c.cs);
    id.append(h("b", "", nameOf(c)), h("small", "", [al?.name ?? c.reg, c.type].filter(Boolean).join(" · ")));
    if (c.provenance === "reconstructed") {
      const mark = h("span", "au-reconstruction", "●");
      mark.title = tr({ fr: "Trajectoire interpolée ou estimée", en: "Interpolated or estimated trajectory" });
      mark.setAttribute("aria-label", mark.title);
      id.querySelector("b")?.append(mark);
    }
    r.append(sw, id, h("span", "au-rwy", rwy), h("span", `au-chip tone-${s.tone}`, s.label), h("span", "au-eta", right));
    if (c.id === cur) r.append(h("span", "au-onair", tr({ fr: "À L’ÉCRAN", en: "ON AIR" })));
    r.title = c.id === pinned ? t("Followed — click to let the director choose again") : t("Follow it");
    r.setAttribute("aria-pressed", String(c.id === pinned));
    r.onclick = () => {
      airportFollow(c.id === pinned ? null : c.id);
      this.key = "";
    };
    return r;
  }

  private list(id: string, q: Arrival[], cur: string | null, pinned: string | null) {
    const box = h("section", "au-list");
    box.dataset.testid = `airport-ui-${id}`;
    box.setAttribute("role", "tabpanel");
    if (!q.length) box.append(h("div", "au-none", t("none now")));
    for (const x of q.slice(0, 9)) {
      const s = movementStatus(x.c, x);
      box.append(this.row(x.c, s, countdown(s), x.way.name.split(" ").pop() ?? "", cur, pinned));
    }
    return box;
  }

  private others(list: TrafficCraft[], cur: string | null, pinned: string | null, U: ReturnType<typeof unitsFor>) {
    const box = h("section", "au-list");
    box.dataset.testid = "airport-ui-others";
    box.setAttribute("role", "tabpanel");
    if (!list.length) box.append(h("div", "au-none", t("none now")));
    for (const c of list.slice(0, 9)) box.append(this.row(c, movementStatus(c, null), c.gnd ? "—" : U.fAlt(c.msl), "", cur, pinned));
    return box;
  }

  /** no flight to film: the next in the queue, else the tower waiting */
  private waitingCard(queue: Arrival[]) {
    const box = h("section", "au-card au-waiting");
    box.dataset.testid = "airport-ui-card-waiting";
    const next = queue[0];
    box.append(
      h("div", "au-strap-top", tr({ fr: "EN ATTENTE DU PROCHAIN MOUVEMENT", en: "WAITING FOR THE NEXT MOVEMENT" })),
      h(
        "div",
        "au-card-sub",
        next
          ? `${callsignOf(next.c)} · ${next.dep ? t("Departures") : t("Arrivals")} · ${countdown(movementStatus(next.c, next))}`
          : tr({ fr: "Aucun avion aligné sur une piste pour l’instant", en: "No aircraft lined up on a runway yet" }),
      ),
    );
    return box;
  }

  /** the flight filmed as a broadcast's lower third */
  private card(c: TrafficCraft, q: Arrival | null, pinned: boolean, U: ReturnType<typeof unitsFor>) {
    const s = movementStatus(c, q);
    const box = h("section", `au-card tone-${s.tone}`);
    box.dataset.testid = "airport-ui-card";
    box.style.setProperty("--airline", rgb(swatch(c.cs, c.reg)));
    const al = airlineName(c.cs);
    // (its movement and runway, its status chip, where its data come from)
    const top = h("div", "au-strap-top");
    const what = q && !q.free ? (q.dep ? t("Departures") : t("Arrivals")) : t("About the airport");
    const rwy = q && !q.free ? q.way.name.split(" ").pop() : "";
    top.append(
      h("span", `au-chip tone-${s.tone}`, s.label),
      h("span", "au-movement", [what.toUpperCase(), rwy ? `${t("Runway").toUpperCase()} ${rwy}` : ""].filter(Boolean).join(" · ")),
    );
    const src = h(
      "span",
      `au-src ${c.provenance ?? "observed"}`,
      c.provenance === "reconstructed"
        ? tr({ fr: "RECONSTITUÉ", en: "RECONSTRUCTED" })
        : c.provenance === "synthetic"
          ? tr({ fr: "SYNTHÉTIQUE", en: "SYNTHETIC" })
          : `ADS-B · ${Math.round(c.age)} s`,
    );
    src.title =
      c.provenance === "reconstructed"
        ? tr({
            fr: "Position reconstituée entre deux relevés (atterrissage, décollage ou trou de couverture)",
            en: "Position rebuilt between two reports (a landing, a take-off or a coverage gap)",
          })
        : tr({ fr: "Âge du dernier relevé ADS-B reçu pour cet avion", en: "Age of the last ADS-B report received for this aircraft" });
    top.append(src);
    if (pinned) top.append(h("span", "au-pinned", tr({ fr: "SUIVI", en: "FOLLOWED" })));
    // (its identity, its countdown)
    const main = h("div", "au-strap-main");
    const ident = h("div", "au-ident");
    const title = h("div", "au-card-title", nameOf(c));
    if (c.provenance === "reconstructed") {
      const badge = h("span", "au-reconstruction", "●");
      badge.title = tr({ fr: "Trajectoire interpolée ou estimée", en: "Interpolated or estimated trajectory" });
      badge.setAttribute("aria-label", badge.title);
      title.append(badge);
    }
    ident.append(title, h("div", "au-card-sub", [al?.name, typeName(c.type), c.reg].filter(Boolean).join(" · ")));
    if (al?.brands) ident.append(h("div", "au-brands", al.brands));
    main.append(ident);
    if (s.event) {
      const count = h("div", "au-count");
      count.dataset.testid = "airport-ui-countdown";
      count.append(h("small", "", s.event.toUpperCase()), h("b", "", s.eta === null ? "" : mmss(s.eta)));
      main.append(count);
    }
    box.append(top, main);
    // (its movement's steps)
    if (s.steps.length) {
      const steps = h("ol", "au-steps");
      steps.dataset.testid = "airport-ui-steps";
      steps.style.setProperty("--n", String(s.steps.length));
      s.steps.forEach((name, i) => steps.append(h("li", i < s.step ? "done" : i === s.step ? "now" : "", name)));
      box.append(steps);
    }
    // (its figures: the three a viewer reads first, then heading, height and the way to the threshold)
    const geo = cartToGeodetic(WGS84_A, WGS84_F, c.p as [number, number, number]);
    const vertical = [Math.cos(geo.lat) * Math.cos(geo.lon), Math.cos(geo.lat) * Math.sin(geo.lon), Math.sin(geo.lat)];
    const vs = c.gnd ? 0 : c.v.reduce((sum, value, i) => sum + value * vertical[i]!, 0);
    const east = [-Math.sin(geo.lon), Math.cos(geo.lon), 0];
    const north = [-Math.sin(geo.lat) * Math.cos(geo.lon), -Math.sin(geo.lat) * Math.sin(geo.lon), Math.cos(geo.lat)];
    const bearingDeg = (v: readonly number[]) =>
      ((Math.atan2(
        v.reduce((s, x, i) => s + x * east[i]!, 0),
        v.reduce((s, x, i) => s + x * north[i]!, 0),
      ) *
        180) /
        Math.PI +
        360) %
      360;
    const bearing = (v: readonly number[]) => `${bearingDeg(v).toFixed(0).padStart(3, "0")}°`;
    const telemetry = h("div", "au-telemetry");
    for (const [label, value] of [
      [t("Altitude"), c.gnd ? tr({ fr: "AU SOL", en: "ON GROUND" }) : U.fAlt(c.msl)],
      [t("Speed"), U.fSpd(Math.hypot(...c.v))],
      [t("Vertical speed"), U.fVs(vs)],
    ]) {
      const tile = h("div", "");
      tile.append(h("small", "", label), h("strong", "", value));
      telemetry.append(tile);
    }
    box.append(telemetry);
    const more = h("div", "au-more");
    const chip = (k: string, v: string) => {
      const x = h("span", "");
      x.append(h("small", "", k), document.createTextNode(v));
      more.append(x);
    };
    chip(tr({ fr: "CAP", en: "HDG" }), bearing(c.fwd));
    if (!c.gnd) chip(tr({ fr: "HAUTEUR", en: "HEIGHT" }), U.fAlt(c.over));
    if (q && !q.free && !q.dep && !c.gnd && q.a < 0) chip(tr({ fr: "SEUIL", en: "THRESHOLD" }), U.fDist(-q.a));
    if (q && !q.free && c.gnd) chip(tr({ fr: "PISTE", en: "RUNWAY" }), `${U.fDist(Math.max(0, q.a))} / ${U.fDist(q.way.len)}`);
    chip(
      tr({ fr: "TRAIN", en: "GEAR" }),
      c.gear > 0.95 ? tr({ fr: "SORTI", en: "DOWN" }) : c.gear < 0.05 ? tr({ fr: "RENTRÉ", en: "UP" }) : "↕",
    );
    box.append(more);
    // (its configuration and its last actions, estimated)
    const presented = trafficPresented(c.id);
    if (presented) {
      const state = h("div", "au-configuration");
      state.dataset.testid = "airport-configuration";
      const label = tr({ fr: "Configuration estimée", en: "Estimated configuration" });
      state.title = label;
      state.append(
        h("small", "", label),
        h(
          "span",
          "",
          `${tr({ fr: "Train", en: "Gear" })} ${Math.round(c.gear * 100)}% · ${tr({ fr: "Volets", en: "Flaps" })} ${Math.round(presented.pose.flap * 100)}% · ${tr({ fr: "Inverseurs", en: "Reverse" })} ${Math.round(presented.pose.rev * 100)}%`,
        ),
      );
      const events = h("ol", "au-events");
      events.dataset.testid = "airport-events";
      events.setAttribute("aria-label", tr({ fr: "Actions estimées de l’avion", en: "Estimated aircraft actions" }));
      for (const e of presented.journal.history.slice(-3).reverse()) {
        const row = h("li", "");
        row.append(h("span", "", actionLabel(e.key)), h("small", "", `${Math.max(0, Math.floor(presented.at - e.at))}s`));
        events.append(row);
      }
      box.append(state, events);
    }
    const rows: [string, string][] = [
      [t("Phase"), PHASE_LABEL[c.phase] ?? c.phase],
      [tr({ fr: "Adresse ICAO", en: "ICAO address" }), c.id.toUpperCase()],
      [
        tr({ fr: "Position WGS84", en: "WGS84 position" }),
        `${((geo.lat * 180) / Math.PI).toFixed(5)}°, ${((geo.lon * 180) / Math.PI).toFixed(5)}°`,
      ],
      [tr({ fr: "Cap / route", en: "Heading / track" }), `${bearing(c.fwd)} / ${Math.hypot(...c.v) > 1 ? bearing(c.v) : "—"}`],
      [tr({ fr: "Vitesse air estimée", en: "Estimated airspeed" }), c.airspeed === undefined ? "—" : U.fSpd(c.airspeed)],
      [
        tr({ fr: "Assiette / inclinaison", en: "Pitch / bank" }),
        `${((c.pitch * 180) / Math.PI).toFixed(1)}° / ${((c.bank * 180) / Math.PI).toFixed(1)}°`,
      ],
      [tr({ fr: "Crabe", en: "Crab" }), c.crab === undefined ? "—" : `${((c.crab * 180) / Math.PI).toFixed(1)}°`],
      [tr({ fr: "Hauteur sol", en: "Height AGL" }), U.fAlt(c.over)],
      [tr({ fr: "Envergure / longueur", en: "Span / length" }), `${c.span.toFixed(1)} / ${c.len.toFixed(1)} m`],
      [tr({ fr: "Taux de virage", en: "Turn rate" }), c.yawRate === undefined ? "—" : `${((c.yawRate * 180) / Math.PI).toFixed(2)}°/s`],
      [tr({ fr: "Commande du train", en: "Gear target" }), c.gearWanted ? tr({ fr: "Sorti", en: "Down" }) : tr({ fr: "Rentré", en: "Up" })],
      [tr({ fr: "Depuis le toucher", en: "Since touchdown" }), Number.isFinite(c.sinceTd) ? `${Math.round(c.sinceTd)} s` : "—"],
      [tr({ fr: "Données", en: "Data source" }), c.provenance === "reconstructed" ? "●" : (c.provenance ?? "observed")],
      [tr({ fr: "Âge du relevé", en: "Report age" }), `${Math.round(c.age)} s`],
    ];
    if (q && !q.free) {
      rows.push([t("Runway"), q.way.name.split(" ").pop() ?? ""]);
      rows.push(
        q.dep
          ? [t("Lift-off"), q.eta > 0 ? tf("in {0}", mmss(q.eta)) : tf("{0} ago", mmss(q.eta))]
          : [t("Touchdown"), q.eta > 0 ? tf("in {0}", mmss(q.eta)) : tf("{0} ago", mmss(q.eta))],
      );
    }
    const dl = h("dl", "au-facts");
    for (const [k, v] of rows) dl.append(h("dt", "", k), h("dd", v === "●" ? "au-reconstruction" : "", v));
    const details = h("details", "au-flight-details");
    details.open = this.strapSlot.querySelector<HTMLDetailsElement>(".au-flight-details")?.open ?? false;
    details.append(h("summary", "", tr({ fr: "Détails du vol", en: "Flight details" })), dl);
    box.append(details);
    return box;
  }
}

/** the weather's symbol: the sun, a cloud, rain under it */
function weatherIcon(w: WeatherState | null): HTMLElement {
  const i = h("i", "au-wx-icon");
  i.setAttribute("aria-hidden", "true");
  i.innerHTML = `<svg viewBox="0 0 48 40" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${w && (w.rain > 0 || w.layers.length) ? '<path d="M12 27a8 8 0 0 1 0-16 11 11 0 0 1 21-1 8 8 0 0 1 2 17H12Z"/>' : '<circle cx="24" cy="20" r="9"/><path d="M24 2v5m0 26v5M6 20h5m26 0h5M11 7l4 4m18 18 4 4M11 33l4-4M33 11l4-4"/>'}${w && w.rain > 0 ? '<path d="m16 31-3 6m12-6-3 6m12-6-3 6"/>' : ""}</svg>`;
  return i;
}

/** the tower's name for the radio's title: « Hartsfield Jackson Atlanta International Airport » → « Atlanta » when it can */
function towerOf(name: string): string {
  const w = name
    .replace(/\b(International|Intl\.?|Airport|Aéroport|Aeropuerto|Flughafen|Regional|Municipal|Field)\b/gi, "")
    .trim()
    .split(/\s+/);
  return (w.at(-1) || name).toUpperCase();
}

function readLayers(): Partial<Record<AirportLayer, boolean>> {
  try {
    const o = JSON.parse(localStorage.getItem(STORE) ?? "{}") as Record<string, unknown>;
    const out: Partial<Record<AirportLayer, boolean>> = {};
    for (const k of AIRPORT_LAYERS) if (typeof o[k] === "boolean") out[k] = o[k] as boolean;
    return out;
  } catch {
    return {};
  }
}
function writeLayers(L: Record<AirportLayer, boolean>) {
  try {
    localStorage.setItem(STORE, JSON.stringify(L));
  } catch {}
}
