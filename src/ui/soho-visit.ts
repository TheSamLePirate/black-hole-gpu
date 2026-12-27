// SOHO's visit on the screen (soho/visit.ts plays it): the line being said, the chapters, the clock; the instruments named on the
// probe and their cards; its way drawn in space; its own pictures laid where they were taken; what it measured that day.

import "./soho-visit.css";
import type { ScriptedEye } from "../controls";
import { lang, t, tf } from "../i18n";
import { cross, dot, sub } from "../math/vec3";
import type { Vec3 } from "../physics";
import { CHAPTERS } from "../soho/chapters";
import { SOHO_BURNS, SOHO_KEYHOLES, SOHO_ROLLS } from "../soho/data";
import { SOHO_IMAGES, type SohoImage, type SohoLayer } from "../soho/images";
import { SOHO_CARDS, sohoCard } from "../soho/instruments";
import { LIVE_LAYERS, liveHour, liveLayer, liveUrl, noPicture } from "../soho/live";
import { partAt } from "../soho/pose";
import type { SohoRecords } from "../soho/records";
import { eventAt, SOHO_EVENTS } from "../soho/timeline";
import { type SohoVisit, solarNorth, standAt } from "../soho/visit";
import { sceneOf, SOHO_T, sohoAxes, sohoCraft, sohoOrbit } from "../system/soho";
import { M_METRES, solarState, utcOf } from "../system/solar";
import { LAUNCH_MS, rocketState, underFairing } from "../system/soho-launch";
import { onEscape } from "./keys";
import { h } from "./kit";
import { Z } from "./layers";
import { type UnitSys, unitsFor } from "./unitsys";

const L = (x: { fr: string; en: string }) => x[lang];
const NAMES: Record<SohoLayer, string> = {
  eit171: "EIT 171 Å",
  eit195: "EIT 195 Å",
  eit284: "EIT 284 Å",
  eit304: "EIT 304 Å",
  c2: "LASCO C2",
  c3: "LASCO C3",
  mdiMag: "MDI",
  mdiInt: "MDI",
};
/** what each layer shows, for its button */
const SHOWS: Record<SohoLayer, string> = {
  mdiInt: "Surface",
  mdiMag: "Magnetic field",
  eit304: "80,000 K",
  eit171: "1 million K",
  eit195: "1.5 million K",
  eit284: "2 million K",
  c2: "Inner corona",
  c3: "Outer corona",
};
const STEPS = ["−1 year", "−1 month", "−1 day", "+1 day", "+1 month", "+1 year"] as const;
/** a date moved by a step of the buttons */
export function stepDate(ms: number, step: (typeof STEPS)[number]): number {
  const d = new Date(ms);
  const k = step.startsWith("−") ? -1 : 1;
  if (step.endsWith("day")) return ms + k * 86400e3;
  // (a month's last days kept within the month gone to)
  const day = d.getUTCDate();
  d.setUTCDate(1);
  if (step.endsWith("month")) d.setUTCMonth(d.getUTCMonth() + k);
  else d.setUTCFullYear(d.getUTCFullYear() + k);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.getTime();
}
const HEAT: Partial<Record<SohoLayer, string>> = {
  eit304: "80 000 K",
  eit171: "1 000 000 K",
  eit195: "1 500 000 K",
  eit284: "2 000 000 K",
  mdiInt: "5 800 K",
};
/** the planets named on LASCO's pictures: where the game's own ephemerides have them */
const PLANETS = ["mercury", "venus", "mars", "jupiter", "saturn"] as const;

const ICON = {
  play: "M7 4l13 8-13 8z",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
  next: "M5 4l10 8-10 8zM17 4h3v16h-3z",
  prev: "M19 4L9 12l10 8zM4 4h3v16H4z",
};
const svg = (d: string) => {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(s.namespaceURI, "path");
  p.setAttribute("d", d);
  s.append(p);
  return s;
};

export interface VisitUiHost {
  /** the scene's time as the frame shows it [M] */
  time(): number;
  /** the records, when they are in */
  records(): SohoRecords | null;
  /** the clock taken to a date of the chronology, the camera before the probe (free) */
  goDate(ms: number): void;
  planetName(id: string): string;
  /** the player's units (ui/unitsys.ts) */
  settings: { units?: UnitSys };
}

/** The way flown, in the frame turning with the Earth and the Sun [thousands of km from the Earth: to the Sun, across, north], a point a
 *  day — six hours for the voyage out. */
interface Way {
  ms: Float64Array;
  p: Float32Array;
}
let way: Way | null = null;
function flownWay(): Way | null {
  if (way) return way;
  const ms: number[] = [];
  const p: number[] = [];
  const end = Date.UTC(2027, 0, 31);
  for (let m = SOHO_T.separation; m < end; m += m < Date.UTC(1995, 11, 4) ? 1800e3 : m < Date.UTC(1996, 2, 1) ? 6 * 3600e3 : 86400e3) {
    const at = sceneOf(m);
    const o = sohoOrbit(at);
    if (!o?.real) {
      if (m === SOHO_T.separation) return null;
      break;
    }
    const F = standAt("space", o, at);
    const d = sub(o.X, F.O);
    ms.push(m);
    p.push(dot(d, F.ax[0]) / F.unit, dot(d, F.ax[1]) / F.unit, dot(d, F.ax[2]) / F.unit);
  }
  way = { ms: Float64Array.from(ms), p: Float32Array.from(p) };
  return way;
}

export class SohoVisitUi {
  readonly el: HTMLElement;
  private canvas = h("canvas", { "aria-hidden": "true" });
  private sky = h("div", { class: "sv-sky", "aria-hidden": "true" });
  private veil = h("div", { class: "sv-veil", "aria-hidden": "true" });
  private title = h("div", { class: "sv-title" });
  private line = h("p", { class: "sv-line", "aria-live": "polite", "data-testid": "soho-line" });
  private side = h("aside", { class: "sv-side", hidden: true, "data-testid": "soho-card" });
  private data = h("div", { class: "sv-data", hidden: true, "data-testid": "soho-data" });
  private list = h("div", { class: "sv-list", hidden: true, "data-testid": "soho-list" });
  private cap = h("div", { class: "sv-cap" });
  private clock = h("div", { class: "sv-clock", "data-testid": "soho-clock" });
  /** the last ten seconds before the lift-off */
  private count = h("div", { class: "sv-count", "data-testid": "soho-count", "aria-live": "off" });
  private chapters: HTMLButtonElement[] = [];
  private bPlay = h("button", { type: "button", "data-testid": "soho-play" });
  private bFree = h("button", { type: "button", "data-testid": "soho-free" });
  private bApart = h("button", { type: "button", "data-testid": "soho-apart" }, t("Exploded view"));
  private bFill = h(
    "button",
    { type: "button", "data-testid": "soho-fill", title: t("A soft light by the camera: in truth the shaded sides are black") },
    t("Fill light"),
  );
  private bSun = h("button", { type: "button", "data-testid": "soho-sun" }, t("The Sun that day"));
  /** its look at the Sun on any date: the layers, the date's steps */
  private sun = h("div", { class: "sv-sun", hidden: true, "data-testid": "soho-sun-bar" });
  private layers = new Map<string, HTMLButtonElement>();
  /** the picture asked of Helioviewer: the one shown, the one on its way, the address that failed */
  private live: { shown: HTMLImageElement | null; next: HTMLImageElement | null; failed: string; asked: string; since: number } = {
    shown: null,
    next: null,
    failed: "",
    asked: "",
    since: 0,
  };
  private capKey = "";
  private imgs = new Map<string, HTMLImageElement>();
  private unEscape: (() => void) | null = null;
  private seen = -1;
  private shotKey = "";
  private listed: "instruments" | "dates" | null = null;
  private hits: { id: string; x: number; y: number; w: number; h: number }[] = [];
  private dataAt = 0;

  constructor(
    private visit: SohoVisit,
    private host: VisitUiHost,
    parent: HTMLElement = document.body,
  ) {
    const b = (label: string, icon: keyof typeof ICON, run: () => void, id: string) =>
      h(
        "button",
        { type: "button", "aria-label": label, title: label, onclick: run, "data-testid": id },
        svg(ICON[icon]) as unknown as Node,
      );
    this.bPlay.onclick = () => visit.toggle();
    this.bFree.onclick = () => (visit.mode === "free" ? visit.toggle() : visit.hold());
    this.bApart.onclick = () => visit.setExplode(visit.explode < 0.5);
    this.bFill.onclick = () => visit.setFill(!visit.fill);
    this.bSun.onclick = () => visit.sun(!(visit.mode === "free" && visit.free.sun));
    const chips = h("div", { class: "sv-row", role: "group", "aria-label": t("What the picture shows") });
    for (const l of LIVE_LAYERS) {
      const x = h(
        "button",
        { type: "button", title: NAMES[l.id], onclick: () => visit.sun(true, l.id), "data-testid": `soho-layer-${l.id}` },
        t(SHOWS[l.id]),
      );
      this.layers.set(l.id, x);
      chips.append(x);
    }
    const steps = h("div", { class: "sv-row", role: "group", "aria-label": t("Another date") });
    for (const s of STEPS)
      steps.append(
        h(
          "button",
          { type: "button", onclick: () => host.goDate(stepDate(utcOf(host.time()), s)), "data-testid": `soho-step-${STEPS.indexOf(s)}` },
          t(s),
        ),
      );
    this.sun.append(chips, steps);
    const bar = h("nav", { class: "sv-chapters", "aria-label": t("Chapters") });
    CHAPTERS.forEach((c, i) => {
      const x = h(
        "button",
        { type: "button", title: L(c.title), onclick: () => visit.toChapter(i), "data-testid": `soho-chapter-${c.id}` },
        h("i"),
        h("span", {}, L(c.title)),
      );
      this.chapters.push(x);
      bar.append(x);
    });
    const bInstr = h(
      "button",
      { type: "button", onclick: () => this.open("instruments"), "data-testid": "soho-instruments" },
      t("Instruments"),
    );
    const bDates = h("button", { type: "button", onclick: () => this.open("dates"), "data-testid": "soho-dates" }, t("Chronology"));
    const row = h(
      "div",
      { class: "sv-row" },
      b(t("Previous shot"), "prev", () => visit.prev(), "soho-prev"),
      this.bPlay,
      b(t("Next shot"), "next", () => visit.next(), "soho-next"),
      this.bFree,
      bInstr,
      bDates,
      this.bSun,
      this.bApart,
      this.bFill,
      h("button", { type: "button", onclick: () => visit.stop(), "data-testid": "soho-leave" }, t("Leave")),
      this.clock,
    );
    this.el = h(
      "section",
      { class: "sv", hidden: true, "aria-label": t("SOHO — the visit"), "data-testid": "soho-visit" },
      this.sky,
      this.canvas,
      h("div", { class: "sv-shade", "aria-hidden": "true" }),
      this.title,
      this.line,
      this.cap,
      this.count,
      this.data,
      this.side,
      this.list,
      h("div", { class: "sv-bar" }, this.sun, bar, row),
      this.veil,
    );
    this.el.style.zIndex = String(Z.windowMax);
    parent.append(this.el);
    window.addEventListener("keydown", (e) => this.key(e), true);
    // (a button clicked by the mouse gives the keys back: Space pauses, it does not press it again)
    this.el.addEventListener("click", (e) => {
      if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
    });
  }

  /** The visit's own keys, before the game's: Space, the arrows, Enter. */
  private key(e: KeyboardEvent) {
    if (this.visit.mode === "off" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.body.classList.contains("paused") || (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")))
      return;
    // (the browser's own, and Escape: theirs)
    if (/^(Escape|Tab|Enter|F\d+)$/.test(e.code)) return;
    if (e.code === "Space" && e.target instanceof HTMLButtonElement && this.el.contains(e.target)) {
      e.stopImmediatePropagation();
      return;
    }
    // (the game's keys wait: nothing opens over the visit, no craft moves)
    e.stopImmediatePropagation();
    const act = { Space: () => this.visit.toggle(), ArrowRight: () => this.visit.next(), ArrowLeft: () => this.visit.prev() }[e.code];
    if (!act) return;
    e.preventDefault();
    if (!e.repeat) act();
  }

  /** Escape: the list, the card, the visit — one at a time. */
  private back() {
    if (this.listed) this.open(null);
    else if (this.visit.mode === "free" && this.visit.card) this.visit.pick(null);
    else {
      this.visit.stop();
      return;
    }
    this.unEscape = onEscape(() => this.back(), this.el);
  }

  private open(what: "instruments" | "dates" | null) {
    this.listed = this.listed === what ? null : what;
    this.list.replaceChildren();
    this.list.hidden = !this.listed;
    if (this.listed === "instruments") {
      for (const c of SOHO_CARDS)
        this.list.append(
          h(
            "button",
            { type: "button", onclick: () => (this.open(null), this.visit.pick(c.id)), "data-testid": `soho-pick-${c.id}` },
            h("b", {}, c.name),
            L(c.full),
          ),
        );
    } else if (this.listed === "dates") {
      const now = eventAt(utcOf(this.host.time()));
      SOHO_EVENTS.forEach((ev, i) => {
        // (before its orbit the probe is under the fairing: not to be met yet)
        if (Date.parse(ev.at) < SOHO_T.meco1) return;
        this.list.append(
          h(
            "button",
            { type: "button", class: i === now ? "now" : "", onclick: () => (this.open(null), this.host.goDate(Date.parse(ev.at))) },
            h("time", {}, ev.at.slice(0, 10)),
            L(ev.text),
          ),
        );
      });
    }
  }

  /** A click on the picture: an instrument's name, or its place, opens its card. True: taken. */
  click(x: number, y: number): boolean {
    const v = this.visit;
    if (v.mode === "off") return false;
    const r = this.canvas.getBoundingClientRect();
    const k = this.canvas.width / Math.max(r.width, 1);
    const px = (x - r.left) * k;
    const py = (y - r.top) * k;
    const hit = this.hits.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
    if (hit) v.pick(v.card === hit.id && v.mode === "free" ? null : hit.id);
    return !!hit;
  }

  /** A frame. */
  frame() {
    const v = this.visit;
    const on = v.mode !== "off";
    if (this.el.hidden === on) {
      this.el.hidden = !on;
      document.body.classList.toggle("soho-visit", on);
      this.unEscape?.();
      this.unEscape = on ? onEscape(() => this.back(), this.el) : null;
      if (!on) {
        this.open(null);
        this.sky.replaceChildren();
        this.imgs.clear();
        this.live = { shown: null, next: null, failed: "", asked: "", since: 0 };
        this.shotKey = "";
      }
    }
    if (!on) return;
    const s = v.now!;
    const time = this.host.time();
    const ms = utcOf(time);
    const eye = v.eyeAt(time);
    if (v.version !== this.seen) {
      this.seen = v.version;
      this.words();
    }
    const c = CHAPTERS[v.chapter]!;
    const total = c.shots.reduce((a, x) => a + x.d, 0);
    const done = c.shots.slice(0, v.shot).reduce((a, x) => a + x.d, 0) + Math.min(v.t, s.d);
    this.chapters.forEach((b, i) => b.style.setProperty("--k", i < v.chapter ? "1" : i === v.chapter ? (done / total).toFixed(3) : "0"));
    this.title.classList.toggle("on", v.mode === "guided" && v.shot === 0 && v.t > 0.5 && v.t < 5.2);
    // (a cut: a breath of black)
    this.veil.classList.toggle("on", v.mode === "guided" && v.playing && (v.t < 0.16 || (s.d - v.t < 0.2 && v.t < s.d)));
    const R = rocketState(time);
    this.clock.replaceChildren(
      new Date(ms).toISOString().slice(0, 19).replace("T", " "),
      h("em", {}, R ? this.climb(R) : `UTC · ${sohoOrbit(time)?.real ? t("real trajectory, JPL Horizons") : t("computed orbit")}`),
    );
    // (the last ten seconds, large)
    const left = Math.ceil((LAUNCH_MS - ms) / 1e3);
    const count = R && left <= 10 && left > -3 ? (left > 0 ? String(left) : t("Liftoff")) : "";
    if (this.count.textContent !== count) this.count.textContent = count;
    this.pictures(eye, ms);
    this.draw(eye, time);
    if (performance.now() - this.dataAt > 180) {
      this.dataAt = performance.now();
      this.figures(ms);
    }
  }

  /** What changes with a shot or a choice alone. */
  private words() {
    const v = this.visit;
    const s = v.now!;
    const c = CHAPTERS[v.chapter]!;
    const free = v.mode === "free";
    const key = `${c.id}/${s.id}`;
    if (key !== this.shotKey) {
      this.shotKey = key;
      this.title.replaceChildren(h("small", {}, L(c.when)), h("b", {}, L(c.title)));
      this.el.dataset.shot = key;
      this.el.dataset.frame = s.frame;
    }
    this.line.textContent = free ? "" : L(s.say);
    this.el.dataset.mode = v.mode;
    this.chapters.forEach((b, i) => {
      b.classList.toggle("on", i === v.chapter);
      b.setAttribute("aria-current", i === v.chapter ? "true" : "false");
    });
    const label = v.playing ? t("Pause") : free ? t("Resume the visit") : t("Play");
    this.bPlay.replaceChildren(svg(v.playing ? ICON.pause : ICON.play));
    this.bPlay.setAttribute("aria-label", label);
    this.bPlay.title = label;
    this.bFree.textContent = free ? t("Resume the visit") : t("Free camera");
    this.bFree.classList.toggle("on", free);
    this.bApart.classList.toggle("on", v.explode > 0.5);
    this.bFill.classList.toggle("on", v.fill);
    const sun = free && v.free.sun;
    this.bSun.classList.toggle("on", sun);
    this.sun.hidden = !sun;
    this.el.classList.toggle("sun", sun);
    for (const [id, x] of this.layers) {
      x.classList.toggle("on", id === v.layer);
      x.setAttribute("aria-pressed", String(id === v.layer));
    }
    const card = v.card ? sohoCard(v.card) : null;
    this.side.hidden = !card;
    if (card) {
      const over = card.end;
      this.side.replaceChildren(
        h("h2", {}, card.name),
        h("h3", {}, L(card.full)),
        h(
          "span",
          { class: over || card.kind === "craft" ? "state ended" : "state" },
          card.kind === "craft"
            ? L(card.by)
            : over
              ? tf(
                  "Observed until {0}",
                  new Date(over).toLocaleDateString(lang, { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }),
                )
              : t("Still observing"),
        ),
        h("p", {}, L(card.what)),
        h("p", { class: "found" }, L(card.found)),
        h("ul", {}, ...card.facts.map((f) => h("li", {}, L(f))), card.kind === "craft" ? null : h("li", {}, L(card.by))),
      );
      if (free)
        this.side.append(h("button", { type: "button", class: "sv-x", "aria-label": t("Close"), onclick: () => v.pick(null) }, "×"));
    }
  }

  /** The pictures over the Sun: which, how much of each, where they go. */
  private wanted(ms: number): { img: SohoImage; a: number }[] {
    const v = this.visit;
    const s = v.now!;
    if (!s.img || v.mode !== "guided") return [];
    const set = SOHO_IMAGES[s.img] as SohoImage[];
    if (s.img === "day") {
      const by = (l: SohoLayer) => set.find((i) => i.layer === l);
      if (s.id === "corona") return (["c3", "c2", "eit304"] as const).flatMap((l) => (by(l) ? [{ img: by(l)!, a: 1 }] : []));
      const seq = (["mdiInt", "eit304", "eit171", "eit195", "eit284"] as const).flatMap((l) => by(l) ?? []);
      // (its line's own pace: the surface first, then each temperature as it is named)
      const at = [0, 0.42, 0.56, 0.7, 0.85];
      const k = Math.min(1, v.t / s.d);
      let i = 0;
      while (i + 1 < seq.length && k >= at[i + 1]!) i++;
      return [{ img: seq[i]!, a: 1 }];
    }
    let i = 0;
    while (i + 1 < set.length && set[i + 1]!.t * 1e3 <= ms) i++;
    return [{ img: set[i]!, a: 1 }];
  }

  private pictures(eye: ScriptedEye | null, ms: number) {
    const v = this.visit;
    const s = v.now!;
    if (eye && v.mode === "free" && v.free.sun) return this.thatDay(eye, ms);
    for (const el of [this.live.shown, this.live.next]) if (el) el.style.opacity = "0";
    const want = eye ? this.wanted(ms) : [];
    this.sky.classList.toggle("on", want.length > 0);
    this.cap.classList.toggle("on", want.length > 0);
    if (!want.length || !eye) return;
    // (the next ones fetched before they are asked)
    const set = SOHO_IMAGES[s.img!] as SohoImage[];
    for (const i of set) this.image(i);
    this.sky.classList.toggle("disc", want[0]!.img.layer !== "c2" && want[0]!.img.layer !== "c3");
    this.sky.classList.toggle("cut", s.img !== "day" && s.img !== "cycle");
    const lay = this.onSun(eye);
    const shown = new Set(want.map((w) => w.img.url));
    for (const [url, el] of this.imgs) if (!shown.has(url)) el.style.opacity = "0";
    want.forEach((w, i) => {
      const el = this.image(w.img);
      lay(el, w.img.field);
      el.style.opacity = String(w.a);
      // (each coronagraph's picture inside the hole of the one before: C2 to its six radii, the disc to its limb)
      el.dataset.fit = i === 0 ? "" : w.img.layer;
    });
    const top = want[want.length - 1]!.img;
    const names = want.map((w) => NAMES[w.img.layer]).join(" + ");
    const when = new Date(top.t * 1e3).toISOString().slice(0, 16).replace("T", " ");
    this.caption(`${names}${want.length === 1 && HEAT[top.layer] ? ` · ${HEAT[top.layer]}` : ""}`, `${when} UTC`);
  }
  private caption(what: string, when: string) {
    if (this.capKey === what + when) return;
    this.capKey = what + when;
    this.cap.replaceChildren(what, h("em", {}, when), h("em", {}, "SOHO (ESA & NASA) · Helioviewer"));
  }
  /** Lays a picture of a field [arcsec] over the Sun, its up the Sun's north. */
  private onSun(eye: ScriptedEye): (el: HTMLImageElement, field: number) => void {
    const H = this.el.clientHeight || innerHeight;
    const W = this.el.clientWidth || innerWidth;
    const f = H / 2 / Math.tan((eye.fov * Math.PI) / 360);
    const S = solarState("sun", this.host.time()).pos;
    const d = sub(S, eye.X);
    const right = cross(eye.fwd, eye.up);
    const z = dot(d, eye.fwd);
    const cx = W / 2 + (f * dot(d, right)) / z;
    const cy = H / 2 - (f * dot(d, eye.up)) / z;
    // (its up is the Sun's north, as its pictures')
    const n = solarNorth(eye.fwd);
    const turn = Math.atan2(dot(n, right), dot(n, eye.up));
    return (el, field) => {
      const side = 2 * f * Math.tan((field / 2 / 3600) * (Math.PI / 180));
      el.style.width = el.style.height = `${side.toFixed(1)}px`;
      el.style.left = `${(cx - side / 2).toFixed(1)}px`;
      el.style.top = `${(cy - side / 2).toFixed(1)}px`;
      el.style.transform = `rotate(${turn.toFixed(4)}rad)`;
    };
  }
  /** The visitor's date: the picture nearest it, asked of Helioviewer once the date stops moving; the one before shown until it is in. */
  private thatDay(eye: ScriptedEye, ms: number) {
    const v = this.visit;
    const L1 = this.live;
    const layer = liveLayer(v.layer)!;
    const now = performance.now();
    const url = liveUrl(layer, ms) ?? "";
    for (const el of this.imgs.values()) el.style.opacity = "0";
    if (url !== L1.asked) {
      L1.asked = url;
      L1.since = now;
      L1.next?.remove();
      L1.next = null;
    }
    if (url && !L1.next && L1.shown?.src !== new URL(url).href && L1.failed !== url && now - L1.since > 350) {
      const el = h("img", { alt: "", decoding: "async", dataset: { field: String(layer.field), layer: layer.id } });
      el.onload = () => {
        if (L1.next !== el) return;
        L1.shown?.remove();
        L1.shown = el;
        L1.next = null;
      };
      el.onerror = () => {
        if (L1.next !== el) return;
        L1.failed = url;
        L1.next = null;
        el.remove();
      };
      el.src = url;
      el.style.opacity = "0";
      L1.next = el;
      this.sky.append(el);
    }
    const lay = this.onSun(eye);
    const el = L1.shown;
    // (another layer's, or none for the date: not shown for what it is not)
    const good = !!el && !!url && el.dataset.layer === layer.id;
    if (el) {
      lay(el, Number(el.dataset.field));
      el.style.opacity = good ? (L1.next ? "0.55" : "1") : "0";
      el.dataset.fit = "";
    }
    this.sky.classList.add("on", "cut");
    this.sky.classList.toggle("disc", layer.id !== "c2" && layer.id !== "c3");
    this.cap.classList.add("on");
    const none = noPicture(layer, ms);
    const day = new Date(liveHour(ms)).toISOString().slice(0, 10);
    const said = none
      ? { before: t("This instrument has not begun yet"), after: t("This instrument has ended"), off: t("Its instruments were off then") }[
          none
        ]
      : L1.failed === url
        ? t("Helioviewer does not answer")
        : good && !L1.next
          ? tf("the picture nearest {0}", day)
          : t("Asking Helioviewer…");
    this.caption(`${NAMES[layer.id]}${HEAT[layer.id] ? ` · ${HEAT[layer.id]}` : ""}`, said);
  }
  private image(i: SohoImage): HTMLImageElement {
    let el = this.imgs.get(i.url);
    if (!el) {
      el = h("img", { src: i.url, alt: "", decoding: "async" });
      this.imgs.set(i.url, el);
      this.sky.append(el);
    }
    return el;
  }

  /** The canvas: the instruments' names, the way flown, the planets on LASCO's pictures. */
  private draw(eye: ScriptedEye | null, time: number) {
    const v = this.visit;
    const s = v.now!;
    const cv = this.canvas;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = Math.round((this.el.clientWidth || innerWidth) * dpr);
    const H = Math.round((this.el.clientHeight || innerHeight) * dpr);
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const g = cv.getContext("2d")!;
    g.clearRect(0, 0, W, H);
    this.hits = [];
    if (!eye) return;
    const right = cross(eye.fwd, eye.up);
    const f = H / 2 / Math.tan((eye.fov * Math.PI) / 360);
    const at = (X: Vec3): [number, number, number] => {
      const d = sub(X, eye.X);
      const z = dot(d, eye.fwd);
      return [W / 2 + (f * dot(d, right)) / z, H / 2 - (f * dot(d, eye.up)) / z, z];
    };
    g.lineCap = "round";
    g.textBaseline = "middle";
    const free = v.mode === "free";
    if ((free && !v.free.sun) || s.explode) this.names(g, at, time, dpr, W, H);
    if (s.path && !free) this.way(g, at, time, dpr);
    const c3 = free
      ? v.free.sun && v.layer === "c3"
      : s.frame === "eye" && !!s.img && this.wanted(utcOf(time)).some((w) => w.img.layer === "c3");
    if (c3 && eye.fov > 8) {
      for (const id of PLANETS) {
        const [x, y, z] = at(solarState(id, time).pos);
        if (z <= 0 || Math.hypot(x - W / 2, y - H / 2) > 0.48 * H) continue;
        g.strokeStyle = "rgba(255, 214, 160, 0.85)";
        g.lineWidth = 1.2 * dpr;
        g.beginPath();
        g.arc(x, y, 9 * dpr, 0, 2 * Math.PI);
        g.stroke();
        this.text(g, this.host.planetName(id), x + 14 * dpr, y, 13 * dpr, "#ffe3bd");
      }
    }
  }
  /** The climb's figures: its time, its height, its speed over the ground; where they come from — the instants called on NASA's film of this very
   *  flight until its second solids fall, a typical flight's or computed ones after (soho/atlas.ts SEQUENCE). */
  private climb(R: { t: number; h: number; speed: number }) {
    const u = unitsFor(this.host.settings);
    const a = Math.floor(Math.abs(R.t));
    const clock = `T${R.t < 0 ? "−" : "+"}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
    const from = R.t < 122 ? t("computed ascent, timed on NASA's film") : t("computed ascent, typical sequence");
    return R.t <= 0
      ? `UTC · ${clock}`
      : `${clock} · ${(R.h < 9500 ? u.fAlt : u.fDist)(Math.max(R.h - 37, 0))} · ${u.fSpd(R.speed)} · ${from}`;
  }
  private text(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, col: string, weight = 600) {
    g.font = `${weight} ${px}px Rajdhani, system-ui, sans-serif`;
    g.shadowColor = "rgba(0, 0, 0, 0.9)";
    g.shadowBlur = px * 0.4;
    g.fillStyle = col;
    g.fillText(s, x, y);
    g.shadowBlur = 0;
  }

  private names(g: CanvasRenderingContext2D, at: (X: Vec3) => [number, number, number], time: number, dpr: number, W: number, H: number) {
    const v = this.visit;
    const st = sohoOrbit(time);
    const e = v.eyeAt(time);
    // (inside its fairing: nothing of it to be named yet)
    if (!st || !e || underFairing(utcOf(time))) return;
    const F = standAt("probe", st, time);
    const A = sohoAxes(F.O, F.V, time);
    const craft = sohoCraft(F.O, A, time);
    const place = (p: Vec3): Vec3 =>
      [0, 1, 2].map((i) => F.O[i]! + (A[0][i]! * p[0] + A[1][i]! * p[1] + A[2][i]! * p[2]) / M_METRES) as Vec3;
    const c0 = at(F.O);
    const near = v.free.dist < 30 || v.mode === "guided";
    if (!near) return;
    // (a card open: its part alone named — the others are in the list, and all of them on the probe whole or apart)
    const shown = v.card && v.mode === "free" && v.shownExplode < 0.5 ? SOHO_CARDS.filter((c) => c.id === v.card) : SOHO_CARDS;
    const labels = shown
      .map((c) => {
        const p = partAt(c.parts[0]!, craft, v.shownExplode);
        const [x, y, z] = at(place(p));
        return { c, x, y, z, left: x < c0[0] };
      })
      .filter((l) => l.z > 0);
    // (each side's names in a column, in the order of their places: no two cross)
    for (const left of [true, false]) {
      const col = labels.filter((l) => l.left === left).sort((a, b) => a.y - b.y);
      const step = 25 * dpr;
      const y0 = 34 * dpr;
      const far = Math.max(...col.map((l) => Math.abs(l.x - c0[0])), 90 * dpr) + 54 * dpr;
      const room = left ? 90 * dpr : v.card ? 400 * dpr : 90 * dpr;
      const lx = left ? Math.max(room, c0[0] - far) : Math.min(W - room, c0[0] + far);
      let y = y0;
      for (const l of col) {
        y = Math.max(y + step, Math.min(l.y, H * 0.72 - step));
        const on = v.card === l.c.id;
        g.strokeStyle = on ? "rgba(255, 179, 92, 0.95)" : "rgba(255, 236, 210, 0.38)";
        g.lineWidth = (on ? 1.6 : 1) * dpr;
        g.beginPath();
        g.moveTo(l.x, l.y);
        g.lineTo(lx + (left ? 26 : -26) * dpr, y);
        g.lineTo(lx + (left ? 6 : -6) * dpr, y);
        g.stroke();
        g.fillStyle = g.strokeStyle;
        g.beginPath();
        g.arc(l.x, l.y, 2.6 * dpr, 0, 2 * Math.PI);
        g.fill();
        g.textAlign = left ? "right" : "left";
        // (its own organs by their name, the instruments by their letters)
        const word = l.c.kind === "craft" ? L(l.c.full) : l.c.name;
        this.text(g, word, lx, y, (l.c.kind === "craft" ? 14 : 16) * dpr, on ? "#ffb35c" : l.c.kind === "craft" ? "#cfc7b8" : "#f5efe3");
        const w = g.measureText(word).width + 8 * dpr;
        this.hits.push({ id: l.c.id, x: left ? lx - w : lx - 6 * dpr, y: y - step / 2, w: w + 6 * dpr, h: step });
      }
    }
    g.textAlign = "left";
  }

  private way(g: CanvasRenderingContext2D, at: (X: Vec3) => [number, number, number], time: number, dpr: number) {
    const v = this.visit;
    const s = v.now!;
    const w = flownWay();
    const o = sohoOrbit(time);
    if (!w || !o) return;
    const F = standAt("space", o, time);
    const on = (x: number, y: number, z: number): Vec3 =>
      [0, 1, 2].map((i) => F.O[i]! + F.unit * (F.ax[0][i]! * x + F.ax[1][i]! * y + F.ax[2][i]! * z)) as Vec3;
    const now = utcOf(time);
    // (a loop and a half behind it; its first one with the way that led there)
    const from = s.path === "halo" && now > Date.UTC(1997, 0, 1) ? now - 178 * 86400e3 : 0;
    const E = at(F.O);
    // the Moon's way, the Earth, L1
    g.strokeStyle = "rgba(190, 200, 220, 0.35)";
    g.lineWidth = dpr;
    g.beginPath();
    for (let i = 0; i <= 72; i++) {
      const [x, y, z] = at(on(384.4 * Math.cos((i * Math.PI) / 36), 384.4 * Math.sin((i * Math.PI) / 36), 0));
      if (z > 0) i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    g.fillStyle = "#8fc0ff";
    g.beginPath();
    g.arc(E[0], E[1], 4.5 * dpr, 0, 2 * Math.PI);
    g.fill();
    this.text(g, t("Earth"), E[0] + 11 * dpr, E[1], 15 * dpr, "#cfe2ff");
    // its way: what is behind it, faint where long gone
    const step = s.path === "all" ? 2 : 1;
    let prev: [number, number, number] | null = null;
    for (let i = 0; i < w.ms.length; i += step) {
      const m = w.ms[i]!;
      if (m < from) continue;
      if (m > now) break;
      const q = at(on(w.p[3 * i]!, w.p[3 * i + 1]!, w.p[3 * i + 2]!));
      if (prev && q[2] > 0 && prev[2] > 0) {
        const age = (now - m) / (178 * 86400e3);
        const a = s.path === "all" ? Math.max(0.1, 0.9 * Math.exp(-age / 1.2)) : Math.max(0.35, 0.95 - 0.5 * age);
        g.strokeStyle = `rgba(255, 179, 92, ${a.toFixed(3)})`;
        g.lineWidth = (s.path === "all" ? 1.1 : 2) * dpr;
        g.beginPath();
        g.moveTo(prev[0], prev[1]);
        g.lineTo(q[0], q[1]);
        g.stroke();
      }
      prev = q;
    }
    const p = at(o.X);
    if (prev) {
      g.strokeStyle = "rgba(255, 179, 92, 0.95)";
      g.beginPath();
      g.moveTo(prev[0], prev[1]);
      g.lineTo(p[0], p[1]);
      g.stroke();
    }
    // its burns, on the voyage out
    if (s.path === "transfer")
      for (const [sec, , dv] of [[Date.UTC(1995, 11, 4) / 1e3, 0, 4.92] as const, ...SOHO_BURNS]) {
        const m = sec * 1e3;
        if (m > now || m > Date.UTC(1996, 2, 1)) continue;
        let i = 0;
        while (i + 1 < w.ms.length && w.ms[i + 1]! <= m) i++;
        const [x, y] = at(on(w.p[3 * i]!, w.p[3 * i + 1]!, w.p[3 * i + 2]!));
        g.fillStyle = "#fff";
        g.beginPath();
        g.arc(x, y, 3.4 * dpr, 0, 2 * Math.PI);
        g.fill();
        this.text(g, `${dv.toLocaleString(lang, { maximumFractionDigits: 1 })} m/s`, x + 9 * dpr, y - 13 * dpr, 13 * dpr, "#f4ede0");
      }
    const l1 = at(on(1491, 0, 0));
    if (l1[2] > 0) {
      g.strokeStyle = "rgba(255, 255, 255, 0.6)";
      g.lineWidth = dpr;
      const r = 5 * dpr;
      g.beginPath();
      g.moveTo(l1[0] - r, l1[1]);
      g.lineTo(l1[0] + r, l1[1]);
      g.moveTo(l1[0], l1[1] - r);
      g.lineTo(l1[0], l1[1] + r);
      g.stroke();
      this.text(g, "L1", l1[0] + 10 * dpr, l1[1] + 12 * dpr, 13 * dpr, "#dcd5c8");
    }
    g.fillStyle = "#ffb35c";
    g.beginPath();
    g.arc(p[0], p[1], 4.5 * dpr, 0, 2 * Math.PI);
    g.fill();
    this.text(g, "SOHO", p[0] + 11 * dpr, p[1], 16 * dpr, "#ffd39c", 700);
  }

  /** What it measured about the date, the rolls, the loss's clock. */
  private figures(ms: number) {
    const v = this.visit;
    const kind = v.mode === "guided" ? v.now!.data : v.free.sun ? "cme" : undefined;
    const R = this.host.records();
    const n = (x: number, d = 0) => x.toLocaleString(lang, { maximumFractionDigits: d });
    const chart = (vals: (number | null)[], log = false) => {
      const y = vals.map((x) => (x === null ? null : log ? Math.log10(Math.max(x, 1e-6)) : x));
      const ok = y.filter((x): x is number => x !== null);
      if (ok.length < 2) return null;
      const lo = Math.min(...ok);
      const hi = Math.max(...ok, lo + 1e-6);
      let d = "";
      y.forEach((q, i) => {
        if (q === null) return;
        d += `${d && y[i - 1] !== null ? "L" : "M"}${((300 * i) / (y.length - 1)).toFixed(1)} ${(70 - (64 * (q - lo)) / (hi - lo)).toFixed(1)}`;
      });
      const s = svg(d);
      s.setAttribute("viewBox", "0 0 300 74");
      s.setAttribute("preserveAspectRatio", "none");
      const p = s.firstElementChild!;
      for (const [k, q] of Object.entries({
        fill: "none",
        stroke: "#ffb35c",
        "stroke-width": "1.8",
        "vector-effect": "non-scaling-stroke",
      }))
        p.setAttribute(k, q);
      return s as unknown as Node;
    };
    const big = (x: string, unit: string) => h("b", {}, x, h("small", {}, unit));
    let kids: (Node | null)[] = [];
    if (kind === "loss") {
      const rows = SOHO_EVENTS.filter((e) => e.at >= "1998-06-24" && e.at < "1998-10");
      const k = rows.reduce((a, e, i) => (Date.parse(e.at) <= ms + 1000 ? i : a), -1);
      const silent = ms > SOHO_T.lost && ms < Date.UTC(1998, 7, 3, 22, 51);
      kids = [
        h("h4", {}, silent ? t("Days of silence") : t("The loss and the recovery")),
        silent ? big(n(Math.floor((ms - SOHO_T.lost) / 86400e3)), t("days")) : null,
        h(
          "ol",
          {},
          ...rows
            .map((e, i) => ({ e, i }))
            .filter(({ i }) => i <= Math.max(k, 0) + 1 && i >= k - 3)
            .map(({ e, i }) =>
              h("li", { class: i === k ? "now" : i < k ? "past" : "" }, h("time", {}, e.at.slice(5, 16).replace("T", " ")), L(e.text)),
            ),
        ),
        h("p", { class: "sv-src" }, "ESA Bulletin 97, 1999"),
      ];
    } else if (kind === "rolls") {
      const past = SOHO_ROLLS.filter((r) => r[0] * 1e3 <= ms);
      const last = past[past.length - 1];
      const hole = SOHO_KEYHOLES.some((k) => ms >= k[0] * 1e3 && ms <= k[1] * 1e3);
      kids = [
        h("h4", {}, t("180° rolls since July 2003")),
        big(n(past.length), last ? (last[1] ? t("upside down") : t("upright")) : ""),
        h("p", { class: "sv-src" }, hole ? t("Out of reach of the 18 m dishes now (keyhole)") : t("Source: the project's own roll table")),
      ];
    } else if (kind && R) {
      const days = Array.from({ length: 40 }, (_, i) => R.day(ms - (39 - i) * 86400e3));
      if (kind === "wind") {
        const w = R.wind(ms);
        const hours = Array.from({ length: 72 }, (_, i) => R.wind(ms - (71 - i) * 3600e3)?.speed ?? null);
        kids = [
          h("h4", {}, t("The solar wind at the probe")),
          big(w ? n(w.speed) : "—", "km/s"),
          chart(hours),
          h("p", { class: "sv-src" }, t("CELIAS proton monitor, the last 72 hours")),
        ];
      } else if (kind === "particles") {
        const p = R.day(ms)?.protons;
        kids = [
          h("h4", {}, t("Protons of 25 to 41 MeV")),
          big(p ? n(p, p < 0.01 ? 5 : p < 1 ? 3 : 0) : "—", "/cm² s sr MeV"),
          chart(
            days.map((d) => d?.protons ?? null),
            true,
          ),
          h("p", { class: "sv-src" }, t("COSTEP, daily means over 40 days, logarithmic scale")),
        ];
      } else if (kind === "cme") {
        const c = R.recent(ms, 6, 1)[0];
        const long = v.mode === "guided" && v.now!.id === "cycle";
        kids = [
          h("h4", {}, t("Coronal mass ejections catalogued")),
          big(n(R.cmesUntil(ms)), long ? "" : c?.speed ? tf("the last at {0} km/s", n(c.speed)) : ""),
          chart(
            long
              ? Array.from({ length: 120 }, (_, i) => {
                  // (a year's count, sliding)
                  const m = Date.UTC(1996, 0, 11) + ((ms - Date.UTC(1996, 0, 11)) * (i + 1)) / 120;
                  return R.cmesUntil(m) - R.cmesUntil(m - 182 * 86400e3);
                })
              : days.map((d) => d?.cmes ?? null),
          ),
          h(
            "p",
            { class: "sv-src" },
            long ? t("LASCO catalogue (CDAW), per six months") : t("LASCO catalogue (CDAW), per day over 40 days"),
          ),
        ];
      }
    }
    this.data.hidden = kids.length === 0;
    if (kids.length) this.data.replaceChildren(...kids.filter((k): k is Node => k !== null));
  }
}
