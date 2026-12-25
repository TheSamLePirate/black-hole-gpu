// SOHO's visit, its verbs: one object for the page (ui/soho-visit.ts), __bh.soho.visit and TARS's `soho`. The game given to the visit —
// set aside as it was, given back as it was — is its host's (main.ts); this file holds the order of things: the trajectory, the model
// and the records first, then the first shot.

import { lang } from "../i18n";
import { sceneOf, sohoOrbit } from "../system/soho";
import { utcOf } from "../system/solar";
import { CHAPTERS } from "./chapters";
import { SOHO_CARDS, sohoCard } from "./instruments";
import { LIVE_LAYERS, liveLayer } from "./live";
import type { SohoRecords } from "./records";
import { eventAt, SOHO_EVENTS } from "./timeline";
import { SohoVisit, type VisitHost } from "./visit";

export interface SohoGame extends Omit<VisitHost, "text" | "probe" | "now" | "today"> {
  /** the scene's time [M] */
  time(): number;
  /** the trajectory, the model, the records: in, or given up */
  orbit(): Promise<unknown>;
  model(): Promise<unknown>;
  records(): Promise<SohoRecords>;
  /** why it cannot begin now (a room joined, a render under way), null: it can */
  refused(): string | null;
  sleep?(ms: number): Promise<void>;
}

/** What a date of the mission had: its place, its event, what was measured. */
export interface SohoDate {
  utc: string;
  /** from JPL Horizons, or computed (before the data is in, after its end) */
  trajectory: "real" | "computed" | "none";
  event: string | null;
  wind: { speedKmS: number; densityCm3: number } | null;
  protons25to41MeV: number | null;
  cmesThatDay: number | null;
  cmesSinceLaunch: number | null;
}

export class SohoApi {
  readonly visit: SohoVisit;
  rec: SohoRecords | null = null;
  /** a start under way: its data on their way */
  loading = false;

  constructor(private game: SohoGame) {
    this.visit = new SohoVisit({
      ...game,
      now: () => utcOf(game.time()),
      today: () => Date.now(),
      probe: (t) => sohoOrbit(t),
      text: (x) => x[lang],
    });
  }

  /** A chapter by its number (from 1), its id or its title; null: none. */
  chapterOf(x: string | number): number | null {
    if (typeof x === "number") return Number.isInteger(x) && CHAPTERS[x - 1] ? x - 1 : null;
    const n = x.trim().toLowerCase();
    if (/^\d+$/.test(n)) return this.chapterOf(Number(n));
    const i = CHAPTERS.findIndex((c) => c.id === n || c.title.fr.toLowerCase() === n || c.title.en.toLowerCase() === n);
    return i < 0 ? null : i;
  }

  /** Begins (or goes to a chapter). Null, or why not. */
  async start(chapter: string | number = 1): Promise<string | null> {
    const k = this.chapterOf(chapter);
    if (k === null) return `no chapter ${chapter}`;
    if (this.visit.mode !== "off") {
      this.visit.toChapter(k);
      return null;
    }
    const why = this.game.refused();
    if (why) return why;
    if (this.loading) return null;
    this.loading = true;
    try {
      const wait = (p: Promise<unknown>, ms: number) => Promise.race([p.catch(() => null), new Promise((r) => setTimeout(r, ms))]);
      // (its figures come when they come: the panel shows them then)
      void this.data();
      await Promise.all([wait(this.game.orbit(), 20_000), wait(this.game.model(), 20_000)]);
      const late = this.game.refused();
      if (late) return late;
      this.visit.start(k);
      return null;
    } finally {
      this.loading = false;
    }
  }
  private async data() {
    try {
      this.rec ??= await this.game.records();
    } catch (e) {
      console.warn("SOHO's records unavailable:", e);
    }
  }
  /** An instrument shown, its card open (the visit begun when it is not); null: the whole probe. */
  async show(id: string | null): Promise<string | null> {
    if (id !== null && !sohoCard(id)) return `no part ${id}: ${SOHO_CARDS.map((c) => c.id).join(", ")}`;
    const why = this.visit.mode === "off" ? await this.start("instruments") : null;
    if (why) return why;
    this.visit.pick(id);
    return null;
  }
  /** Before the probe at a date (UTC ms), the camera free. */
  async goDate(ms: number): Promise<string | null> {
    if (!Number.isFinite(ms)) return "not a date";
    const why = this.visit.mode === "off" ? await this.start("probe") : null;
    if (why) return why;
    return this.visit.goDate(ms) ? null : "before its launch, 2 December 1995";
  }

  /** The Sun as it sees it at a date (UTC ms; none: the date it is), through a layer of its pictures (soho/live.ts). */
  async sun(ms?: number, layer?: string): Promise<string | null> {
    if (layer !== undefined && !liveLayer(layer)) return `no layer ${layer}: ${LIVE_LAYERS.map((l) => l.id).join(", ")}`;
    const why = ms === undefined ? (this.visit.mode === "off" ? await this.start("sun") : null) : await this.goDate(ms);
    if (why) return why;
    this.visit.sun(true, layer);
    return null;
  }

  /** What is known of a date. */
  async at(ms: number): Promise<SohoDate> {
    await this.data();
    const o = sohoOrbit(sceneOf(ms));
    const w = this.rec?.wind(ms) ?? null;
    const d = this.rec?.day(ms) ?? null;
    const e = eventAt(ms);
    return {
      utc: new Date(ms).toISOString(),
      trajectory: o ? (o.real ? "real" : "computed") : "none",
      event: e < 0 ? null : `${SOHO_EVENTS[e]!.at.slice(0, 10)} ${SOHO_EVENTS[e]!.text[lang]}`,
      wind: w && { speedKmS: w.speed, densityCm3: w.density },
      protons25to41MeV: d?.protons ?? null,
      cmesThatDay: d?.cmes ?? null,
      cmesSinceLaunch: this.rec ? this.rec.cmesUntil(ms) : null,
    };
  }

  state() {
    const v = this.visit;
    const s = v.state();
    const c = CHAPTERS[v.chapter]!;
    return {
      ...s,
      loading: this.loading,
      on: s.mode !== "off",
      /** its own look at the Sun, and the picture over it */
      sun: s.mode === "free" && v.free.sun ? v.layer : null,
      chapterId: s.mode === "off" ? null : c.id,
      shotId: v.now?.id ?? null,
      utc: new Date(utcOf(this.game.time())).toISOString(),
      chapters: CHAPTERS.map((x, i) => ({ n: i + 1, id: x.id, title: x.title[lang], shots: x.shots.length })),
      records: !!this.rec,
    };
  }
}
