// The tablet: the map's left panel (M, flying) holds one device of pages — the flight COMPUTER (its
// ORBIT, TARGET, LAND, MISSION), the SHIP (its state, the orbit, the target, the pilot), the TELEMETRY (the
// flight's curves, its CSV — ui/telemetry-page.ts), the CHARTS (the approach chart of the site
// flown to — ui/charts-page.ts), the CAMERA and
// the SKY (their panels, moved in from their popovers), the LOG (the journal). One place for what was
// five windows; closing the map gives the camera and the sky back to their popovers.

import { tr, type Text } from "../i18n";
import type { GameLog, LogEvent } from "../game/log";
import { button, el, h } from "./kit";
import { ChartsPage, type ChartsDeps } from "./charts-page";
import { TelemetryPage } from "./telemetry-page";

export type TabletPage = "computer" | "ship" | "systems" | "telemetry" | "charts" | "camera" | "sky" | "log";

/** Each page's sign on the rail. */
const SIGN: Record<TabletPage, string> = {
  computer: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="9.5" ry="4.5" transform="rotate(-28 12 12)"/>',
  ship: '<path d="M12 3l3.4 8.5L20 17h-5l-3 3.5L9 17H4l4.6-5.5z"/>',
  systems:
    '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
  telemetry: '<path d="M3 13h4l2.5-7 4 13 2.5-6h5"/>',
  charts: '<path d="M4 19L20 9"/><path d="M4 19V6M4 19h16"/><circle cx="12" cy="14" r="1.6"/>',
  camera: '<rect x="3" y="7.5" width="18" height="12" rx="2"/><circle cx="12" cy="13.5" r="3.6"/><path d="M8.5 7.5l1.5-3h4l1.5 3"/>',
  sky: '<circle cx="7" cy="8" r="1.3"/><circle cx="16" cy="5.5" r="1.3"/><circle cx="18.5" cy="14" r="1.3"/><circle cx="9" cy="18" r="1.3"/><path d="M8.2 7.7l6.6-1.8M16.4 6.8l1.7 6M17.3 14.4l-7 3.1"/>',
  log: '<path d="M5 6h14M5 10.5h14M5 15h9M5 19.5h6"/>',
};

const PAGES: [TabletPage, Text][] = [
  ["computer", { fr: "Ordinateur", en: "Computer" }],
  ["ship", { fr: "Appareil", en: "Craft" }],
  ["systems", { fr: "Systèmes", en: "Systems" }],
  ["telemetry", { fr: "Télémétrie", en: "Telemetry" }],
  ["charts", { fr: "Cartes", en: "Charts" }],
  ["camera", { fr: "Caméra", en: "Camera" }],
  ["sky", { fr: "Ciel", en: "Sky" }],
  ["log", { fr: "Journal", en: "Log" }],
];

interface Embeddable {
  embed(into: HTMLElement | null): void;
}

export interface TabletDeps {
  /** the ship's state in rows (ui/gametools.ts rangerView) */
  ship(): { el: HTMLElement; live(): void };
  /** a spacecraft's systems (ui/systemspage.ts) */
  systems?(): { el: HTMLElement; live(): void };
  camera: Embeddable;
  sky: Embeddable;
  log: GameLog;
  /** a scene's time as a date */
  dateOf(t: number): string;
  /** the approach charted (ui/charts-page.ts) */
  approach: ChartsDeps["approach"];
}

export class Tablet {
  private strip = h("nav", {
    class: "tb-tabs",
    role: "tablist",
    "aria-label": tr({ fr: "Tablette", en: "Tablet" }),
    "data-nav-zone": "pages",
  });
  private pageEl = h("div", { class: "tb-page", role: "tabpanel" });
  private btns = new Map<TabletPage, HTMLButtonElement>();
  private page: TabletPage = "computer";
  private visible = false;
  private shipView: { el: HTMLElement; live(): void } | null = null;
  private systemsView: { el: HTMLElement; live(): void } | null = null;
  private unLog: (() => void) | null = null;
  private liveAt = 0;
  private telemetry: TelemetryPage | null = null;
  private charts: ChartsPage | null = null;
  private chartsAt = 0;

  constructor(
    private panel: HTMLElement,
    private d: TabletDeps,
  ) {
    for (const [p, label] of PAGES) {
      const b = button({ label: tr(label), testid: `tablet-${p}` });
      b.setAttribute("role", "tab");
      b.insertAdjacentHTML("afterbegin", `<svg viewBox="0 0 24 24" aria-hidden="true">${SIGN[p]}</svg>`);
      b.addEventListener("click", () => this.setPage(p));
      this.btns.set(p, b);
      this.strip.append(b);
    }
    // (at the panel's top, above the computer's own head; the page under it)
    panel.prepend(this.strip);
    this.strip.after(this.pageEl);
    this.setPage("computer");
  }

  get current() {
    return this.page;
  }

  /** The map shown or not (each frame): leaving it, the camera and the sky go back to their popovers. */
  setVisible(on: boolean) {
    if (on === this.visible) return;
    this.visible = on;
    if (!on) this.leave();
    else this.enter();
  }

  setPage(p: TabletPage) {
    if (this.visible) this.leave();
    this.page = p;
    for (const [k, b] of this.btns) {
      b.classList.toggle("on", k === p);
      b.setAttribute("aria-selected", String(k === p));
    }
    // (the computer: its own children; any other page: they step aside for the page)
    this.panel.classList.toggle("tb-away", p !== "computer");
    this.pageEl.hidden = p === "computer";
    this.pageEl.dataset.title = tr(PAGES.find(([k]) => k === p)![1]);
    if (this.visible) this.enter();
  }

  /** A few times a second: the ship's figures. */
  tick(now: number) {
    if (this.visible && this.page === "telemetry") this.telemetry?.draw(now);
    if (this.visible && this.page === "charts" && now - this.chartsAt >= 200) {
      this.chartsAt = now;
      this.charts?.draw();
    }
    if (this.visible && this.page === "systems" && this.systemsView && now - this.liveAt >= 250) {
      this.liveAt = now;
      this.systemsView.live();
    }
    if (!this.visible || this.page !== "ship" || !this.shipView || now - this.liveAt < 250) return;
    this.liveAt = now;
    this.shipView.live();
  }

  private enter() {
    this.pageEl.replaceChildren();
    if (this.page === "ship") {
      this.shipView ??= this.d.ship();
      this.pageEl.append(this.shipView.el);
      this.shipView.live();
    } else if (this.page === "systems") {
      this.systemsView ??= this.d.systems?.() ?? null;
      if (this.systemsView) {
        this.pageEl.append(this.systemsView.el);
        this.systemsView.live();
      }
    } else if (this.page === "telemetry") {
      this.telemetry ??= new TelemetryPage();
      this.pageEl.append(this.telemetry.el);
    } else if (this.page === "charts") {
      this.charts ??= new ChartsPage({ approach: () => this.d.approach() });
      this.pageEl.append(this.charts.el);
      this.charts.draw();
    } else if (this.page === "camera") this.d.camera.embed(this.pageEl);
    else if (this.page === "sky") this.d.sky.embed(this.pageEl);
    else if (this.page === "log") this.logPage();
  }

  private leave() {
    if (this.page === "camera") this.d.camera.embed(null);
    else if (this.page === "sky") this.d.sky.embed(null);
    this.unLog?.();
    this.unLog = null;
  }

  private logPage() {
    const list = h("ol", { class: "tb-log", reversed: true });
    const row = (e: LogEvent) => {
      const li = el("li", `tb-log-${e.kind}`);
      li.append(el("small", "", Number.isFinite(e.t) ? this.d.dateOf(e.t) : new Date(e.at).toLocaleTimeString()), el("span", "", e.text));
      return li;
    };
    for (const e of this.d.log.events.slice(-80).reverse()) list.append(row(e));
    if (!list.children.length) list.append(el("li", "tb-log-empty", tr({ fr: "Rien encore.", en: "Nothing yet." })));
    this.unLog = this.d.log.on((e) => {
      list.querySelector(".tb-log-empty")?.remove();
      list.prepend(row(e));
      while (list.children.length > 80) list.lastElementChild!.remove();
    });
    this.pageEl.append(list);
  }
}
