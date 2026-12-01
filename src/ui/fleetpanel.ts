// The air fleet's panel (docs/PLAN-GUERRE-AAA.md, W2 — Sam: « gestion de flotte : plusieurs avions, en pilote automatique interne à
// l'avion ou en ailier, leur donner des plans de vol, des instructions, et choisir lequel on pilote en temps réel »): the map (ui/mapview.ts)
// with the pilot's craft and each member — its order drawn: its flight plan's legs, its orbit, its point, its field —, the list of the
// fleet (its role, its order, where it is in it, its height and speed), and for the one chosen: take it over, back in the formation,
// hold here, an orbit or a point picked on the map, a flight plan clicked on the map (or the pilot's own copied), follow the pilot, land
// at the nearest field, send it away; craft added. Every action the controller's (controller/airfleet.ts) — the wheel's and TARS's too.

import "./fleetpanel.css";
import type { CameraController } from "../controls";
import type { FleetMember } from "../controller/airfleet";
import type { FleetOrder } from "../game/fleetorders";
import { gcLine, newPlan, type Waypoint } from "../game/flightplan";
import { t, tr } from "../i18n";
import { button, el as h, modal } from "./kit";
import { MapView } from "./mapview";
import { unitsFor } from "./unitsys";

export interface FleetHost {
  camera: CameraController;
  toast(s: string): void;
}

/** What a click on the map does now. */
type Pick = null | "orbit" | "goto" | "route";

const COLOURS = ["#7aa2ff", "#3ddc97", "#ffbd4a", "#a58bff", "#5fd0ff", "#ff8fa3", "#f0e68c", "#e6e9ef"];

export class FleetPanel {
  private map: MapView | null = null;
  private close: (() => void) | null = null;
  private list: HTMLElement | null = null;
  private acts: HTMLElement | null = null;
  private hint: HTMLElement | null = null;
  private sel = 0;
  private pick: Pick = null;
  private draft: Waypoint[] = [];
  private timer = 0;
  private altIn: HTMLInputElement | null = null;
  private spdIn: HTMLInputElement | null = null;

  constructor(private host: FleetHost) {}

  get isOpen() {
    return !!this.close;
  }

  private get c() {
    return this.host.camera;
  }

  open() {
    if (this.close) return;
    const map = (this.map ??= new MapView());
    map.setBody("earth");
    map.overlay = (ctx, toScreen) => this.overlay(ctx, toScreen);
    map.onPick = (lat, lon) => this.picked(lat, lon);
    const root = h("div", "fp");
    const stage = h("div", "fp-map");
    stage.append(map.canvas);
    const side = h("div", "fp-side");
    root.append(stage, side);
    const m = modal({
      title: tr({ fr: "Flotte", en: "Fleet" }),
      body: [root],
      cls: "fp-frame",
      testid: "fleet-panel",
      onClose: () => this.closed(),
    });
    this.close = m.close;
    this.buildSide(side);
    const g = this.c.geoNow();
    // (close enough to tell the formation's craft apart, wide enough for their orders)
    if (g) requestAnimationFrame(() => map.flyTo(g.lat, g.lon, 11, 1));
    this.refresh();
    this.timer = window.setInterval(() => this.refresh(), 700);
  }

  shut() {
    this.close?.();
  }

  private closed() {
    this.close = null;
    clearInterval(this.timer);
    this.list = this.acts = this.hint = null;
    this.pick = null;
  }

  private members(): FleetMember[] {
    return this.c.fleetMembers();
  }

  private say(s: string | null) {
    if (s) this.host.toast(s);
  }

  /** The height and speed asked (the inputs, in the units shown) [m, m/s]; a member's own when left empty. */
  private wanted(m: FleetMember | undefined): { alt: number; spd: number } {
    const U = unitsFor(this.c.s);
    const a = Number(this.altIn?.value),
      v = Number(this.spdIn?.value);
    return {
      alt: Number.isFinite(a) && a > 0 ? a / U.alt(1) : Math.max(600, m?.alt ?? 3000),
      spd: Number.isFinite(v) && v > 0 ? v / U.spd(1) : Math.max(120, Math.min(m?.spd ?? 180, m?.type === "a320" ? 230 : 300)),
    };
  }

  private order(k: number, o: FleetOrder) {
    this.say(this.c.fleetOrder(k, o));
    this.refresh();
  }

  private buildSide(side: HTMLElement) {
    const U = unitsFor(this.c.s);
    this.list = h("div", "fp-list");
    this.list.setAttribute("data-testid", "fleet-list");
    const add = h("div", "fp-row");
    add.append(
      button({
        label: tr({ fr: "+ A320", en: "+ A320" }),
        testid: "fleet-add-a320",
        onClick: () => (this.say(this.c.fleetAdd("a320")), this.refresh()),
      }),
      button({
        label: tr({ fr: "+ F-35", en: "+ F-35" }),
        testid: "fleet-add-f35",
        onClick: () => (this.say(this.c.fleetAdd("f35")), this.refresh()),
      }),
    );
    const prm = h("div", "fp-row");
    this.altIn = h("input", "fp-in");
    this.altIn.type = "number";
    this.altIn.placeholder = `${tr({ fr: "altitude", en: "altitude" })} (${U.altName.toLowerCase()})`;
    this.altIn.setAttribute("data-testid", "fleet-alt");
    this.spdIn = h("input", "fp-in");
    this.spdIn.type = "number";
    this.spdIn.placeholder = `${tr({ fr: "vitesse", en: "speed" })} (${U.spdName.toLowerCase()})`;
    this.spdIn.setAttribute("data-testid", "fleet-spd");
    prm.append(this.altIn, this.spdIn);
    this.acts = h("div", "fp-acts");
    this.hint = h("div", "fp-hint");
    side.append(this.list, add, prm, this.acts, this.hint);
  }

  private refresh() {
    if (!this.list) return;
    const U = unitsFor(this.c.s);
    const M = this.members();
    if (!M.some((m) => m.k === this.sel)) this.sel = M[1]?.k ?? 1;
    this.list.replaceChildren(
      ...M.map((m, i) => {
        const r = h("div", `fp-item${m.k === this.sel ? " on" : ""}${m.alive ? "" : " lost"}`);
        r.setAttribute("data-testid", `fleet-member-${m.k}`);
        r.style.setProperty("--fp-c", COLOURS[i % COLOURS.length]!);
        const name = h("b", "", `${m.name} · ${m.type === "a320" ? "A320" : "F-35"}`);
        const what = h(
          "span",
          "fp-what",
          m.you
            ? tr({ fr: "piloté par vous", en: "flown by you" })
            : `${m.role === "auto" ? tr({ fr: "autonome", en: "on its own" }) : tr({ fr: "ailier", en: "wingman" })} · ${m.order}${m.phase ? ` · ${m.phase}` : ""}`,
        );
        const fig = h("span", "fp-fig", Number.isFinite(m.alt) ? `${U.fAlt(m.alt)} · ${U.fSpd(m.spd)}` : "");
        r.append(name, what, fig);
        r.onclick = () => {
          this.sel = m.k;
          this.pick = null;
          this.refresh();
        };
        return r;
      }),
    );
    this.renderActs(M.find((m) => m.k === this.sel));
    this.map?.request();
  }

  private renderActs(m: FleetMember | undefined) {
    if (!this.acts || !this.hint) return;
    this.hint.textContent =
      this.pick === "orbit"
        ? tr({ fr: "Cliquez sur la carte : le centre de l'orbite", en: "Click on the map: the orbit's centre" })
        : this.pick === "goto"
          ? tr({ fr: "Cliquez sur la carte : le point où aller", en: "Click on the map: the point to go to" })
          : this.pick === "route"
            ? tr({
                fr: `Cliquez sur la carte : les points du plan (${this.draft.length}) — puis « Envoyer le plan »`,
                en: `Click on the map: the plan's points (${this.draft.length}) — then « Send the plan »`,
              })
            : "";
    if (!m || m.you) {
      this.acts.replaceChildren(h("div", "fp-hint", tr({ fr: "Choisissez un appareil de la flotte", en: "Choose a craft of the fleet" })));
      return;
    }
    const k = m.k;
    const b = (fr: string, en: string, id: string, f: () => void, kind?: "primary" | "danger") =>
      button({ label: tr({ fr, en }), testid: `fleet-${id}`, kind, onClick: f });
    const g = () => ({ lat: m.lat, lon: m.lon });
    this.acts.replaceChildren(
      b("Incarner", "Take over", "possess", () => (this.say(this.c.possess(k)), this.refresh()), "primary"),
      b("En formation", "In formation", "form", () => this.order(k, { kind: "form" })),
      b("Tenir ici", "Hold here", "hold", () => this.order(k, { kind: "hold", fix: g(), ...this.wanted(m) })),
      b("Orbite…", "Orbit…", "orbit", () => this.choose("orbit")),
      b("Aller à…", "Go to…", "goto", () => this.choose("goto")),
      b("Plan de vol…", "Flight plan…", "route", () => {
        this.draft = [];
        this.choose("route");
      }),
      ...(this.pick === "route"
        ? [
            b("Envoyer le plan", "Send the plan", "route-send", () => {
              const P = newPlan();
              const w = this.wanted(m);
              P.cruiseAlt = w.alt;
              P.cruiseSpd = w.spd;
              P.wps = this.draft.map((x) => ({ ...x }));
              this.pick = null;
              this.order(k, { kind: "route", plan: P });
            }),
          ]
        : []),
      b("Mon plan de vol", "My flight plan", "route-copy", () => {
        const R = this.c.nav.route;
        if (!R.wps.length) return this.say(t("NAV: no flight plan — make one (the plan's panel)"));
        this.order(k, { kind: "route", plan: structuredClone(R) });
      }),
      b("Me suivre", "Follow me", "follow", () => this.order(k, { kind: "follow", target: 1, dist: m.type === "a320" ? 3000 : 1500 })),
      b("Atterrir (le plus proche)", "Land (nearest)", "land", () => (this.say(this.c.fleetLand(k)), this.refresh())),
      b("Retirer", "Send away", "remove", () => (this.say(this.c.fleetRemove(k)), this.refresh()), "danger"),
    );
  }

  private choose(p: Pick) {
    this.pick = p;
    this.refresh();
  }

  /** A click on the map: the orbit's centre, the point to go to, a plan's next point. */
  private picked(lat: number, lon: number) {
    const m = this.members().find((x) => x.k === this.sel);
    if (!m || m.you || !this.pick) return;
    const w = this.wanted(m);
    if (this.pick === "orbit") {
      this.pick = null;
      this.order(m.k, { kind: "orbit", fix: { lat, lon }, radius: m.type === "a320" ? 7000 : 4000, alt: w.alt, spd: w.spd, dir: 1 });
    } else if (this.pick === "goto") {
      this.pick = null;
      this.order(m.k, { kind: "goto", to: { lat, lon }, alt: w.alt, spd: w.spd });
    } else {
      this.draft.push({ name: `WP${String(this.draft.length + 1).padStart(2, "0")}`, lat, lon, alt: w.alt, spd: w.spd });
      this.refresh();
    }
  }

  // ---------------------------------------------------------------------------- the map
  private overlay(ctx: CanvasRenderingContext2D, toScreen: (lat: number, lon: number) => [number, number]) {
    const M = this.members();
    const line = (pts: { lat: number; lon: number }[], colour: string, dash: number[] = []) => {
      ctx.strokeStyle = colour;
      ctx.setLineDash(dash);
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((p, i) => {
        const [x, y] = toScreen(p.lat, p.lon);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };
    const W = this.c.wing?.list ?? [];
    M.forEach((m, i) => {
      if (!Number.isFinite(m.lat)) return;
      const col = COLOURS[i % COLOURS.length]!;
      // (its order: the plan's legs, the orbit, the point, the field)
      const o = W.find((w) => w.k === m.k)?.order;
      if (o && m.role === "auto") {
        if (o.kind === "route") {
          const pts = [{ lat: m.lat, lon: m.lon }, ...o.plan.wps];
          const path = pts.slice(1).flatMap((p, j) => gcLine(pts[j]!, p));
          line(path, col, [6, 4]);
          for (const p of o.plan.wps) {
            const [x, y] = toScreen(p.lat, p.lon);
            ctx.fillStyle = col;
            ctx.fillRect(x - 3, y - 3, 6, 6);
          }
        } else if (o.kind === "orbit" || o.kind === "goto") {
          const c = o.kind === "orbit" ? o.fix : o.to;
          const [x, y] = toScreen(c.lat, c.lon);
          const [x2] = toScreen(c.lat, c.lon + (o.kind === "orbit" ? o.radius : 3000) / (111_195 * Math.cos((c.lat * Math.PI) / 180)));
          ctx.strokeStyle = col;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(x, y, Math.max(4, Math.abs(x2 - x)), 0, 2 * Math.PI);
          ctx.stroke();
          ctx.setLineDash([]);
          line([{ lat: m.lat, lon: m.lon }, c], col, [2, 6]);
        } else if (o.kind === "land") line([{ lat: m.lat, lon: m.lon }, o.field], col, [8, 4]);
      }
      // (the craft: a dot, its name)
      const [x, y] = toScreen(m.lat, m.lon);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, m.k === this.sel ? 7 : 5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.font = "12px system-ui, sans-serif";
      ctx.fillText(`${m.name}`, x + 9, y - 6);
    });
    // (the plan being clicked)
    if (this.pick === "route" && this.draft.length) {
      const m = M.find((x) => x.k === this.sel);
      const pts = m ? [{ lat: m.lat, lon: m.lon }, ...this.draft] : this.draft;
      line(pts, "#ffffff", [3, 3]);
    }
  }
}
