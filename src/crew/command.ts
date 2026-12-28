// The crew's « Commande » view (docs/PLAN-GUERRE-AAA.md W10 — Sam, 2 Dec 2026: « dans Crew, chaque fonction de la roue, réglage avions,
// flotte, dans des super UI AAA »). Four pages over the view's stage, each fed by the pilot followed on demand and acted on through the
// crew's own acts (src/net/crewcmd.ts) — the very functions the pilot's wheel, settings and TARS run:
//   Roue     — the wheel the pilot would open now (`crew-wheel`): its sectors as tiles, a menu opened in place, a function run (« wheel.run »:
//              its place and label checked — the wheel changed meanwhile, refused, never another run).
//   Flotte   — the air fleet live (`crew-fleet`, every second): a card each — type, callsign, role, order, height, speed, distance, damage,
//              an engine burning —, its orders (formation, hold, orbit where it is, land, home, sent away, taken over), craft added, a real
//              flight taken (the tool « fleet »).
//   Réglages — the settings of the craft flown (`crew-settings`), an aeroplane's, a helicopter's, a drone's, a spacecraft's — switches,
//              choices, ranges (« set.aircraft »).
//   Outils   — any tool of the game a crew may run, its form from its schema (./commands.ts).
import type { Units } from "../ui/unitsys";
import type { NetClient } from "../net/client";
import type { WheelNode } from "../net/crewcmd";
import type { CrewActions, Done } from "./actions";
import type { CrewCommands } from "./commands";
import { fmt } from "./draw/kit";
import { L, lang } from "./lang";
import type { CrewModel } from "./model";

type Tab = "wheel" | "fleet" | "aircraft" | "tools";
interface FleetRow {
  k: number;
  name: string;
  type: "f35" | "a320";
  alive: boolean;
  you: boolean;
  dist: number;
  role: "wing" | "auto";
  order: string;
  phase: string;
  lat: number;
  lon: number;
  alt: number;
  spd: number;
  dmg: number;
  fire: boolean;
  tk: boolean;
  ty: string | null;
}
interface SettingRow {
  key: string;
  l: { fr: string; en: string };
  g: { fr: string; en: string };
  type: "number" | "boolean" | "choice";
  value: unknown;
  min?: number;
  max?: number;
  step?: number;
  /** its unit, as the settings' panel writes it */
  u?: string;
  options?: { v: unknown; l: { fr: string; en: string } }[];
}

const T = (x: { fr: string; en: string }) => (lang() === "fr" ? x.fr : x.en);
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const btn = (text: string, cls: string, run: () => void) => {
  const b = h("button", cls, text);
  b.type = "button";
  b.onclick = run;
  return b;
};
/** the time asked again for each page's data [ms] */
const EVERY: Record<Exclude<Tab, "tools">, number> = { wheel: 2000, fleet: 1000, aircraft: 3000 };

export class CommandDeck {
  readonly root = h("div", "cmd-deck");
  tab: Tab = "wheel";
  wheel: WheelNode[] | null = null;
  fleet: FleetRow[] | null = null;
  settings: SettingRow[] | null = null;
  /** the pages open to the craft followed: the fleet's an aeroplane's alone (docs/PLAN-CREW-TOUS-APPAREILS.md L1), the settings any
   *  craft's — none to a pilot on foot */
  private plane = true;
  private craft = "";
  private open = (k: Tab) => (k === "fleet" ? this.plane : k === "aircraft" ? this.craft !== "walker" : true);
  setCraft(plane: boolean, craft: string) {
    if (plane === this.plane && craft === this.craft) return;
    this.plane = plane;
    // (another craft: the settings told were the last one's)
    if (craft !== this.craft) {
      this.settings = null;
      this.asked.aircraft = 0;
    }
    this.craft = craft;
    if (!this.open(this.tab)) return this.setTab("wheel");
    this.renderTabs();
    this.render();
  }
  /** the wheel's menu opened (its places from the root) */
  path: number[] = [];
  private of: number | null = null;
  private asked: Record<string, number> = {};
  private keys: Record<string, string> = {};
  private tabs = h("nav", "cmd-tabs");
  private body = h("div", "cmd-body");
  private toast = h("div", "cmd-toast");

  constructor(
    private net: NetClient,
    private model: CrewModel,
    private actions: CrewActions,
    private tools: CrewCommands,
    private units: () => Units,
  ) {
    this.root.hidden = true;
    this.root.dataset.test = "crew-command";
    this.root.append(this.tabs, this.body, this.toast);
    net.on("event", ({ from, ev }) => {
      if (ev.to !== this.net.room?.slot || from !== this.model.selected) return;
      if (ev.kind === "crew-wheel" && Array.isArray(ev.tree)) this.wheel = ev.tree as WheelNode[];
      else if (ev.kind === "crew-fleet" && Array.isArray(ev.list)) this.fleet = ev.list as FleetRow[];
      else if (ev.kind === "crew-settings" && Array.isArray(ev.list)) this.settings = ev.list as SettingRow[];
      else return;
      this.render();
    });
    this.renderTabs();
  }

  show(on: boolean) {
    this.root.hidden = !on;
    if (on) {
      this.asked = {};
      this.sync();
      this.render(true);
    }
  }

  /** each refresh (4 Hz): the page's data asked of the pilot followed when due; all dropped when another is followed */
  sync() {
    const to = this.model.selected;
    if (to !== this.of) {
      this.of = to;
      this.wheel = this.fleet = this.settings = null;
      this.path = [];
      this.render(true);
    }
    if (this.root.hidden || to === null || !this.net.room) return;
    if (this.tab === "tools") return this.tools.sync();
    const now = Date.now();
    if (now - (this.asked[this.tab] ?? 0) < EVERY[this.tab]) return;
    this.asked[this.tab] = now;
    this.net.event({ kind: "crew-tools-ask", to, what: this.tab === "aircraft" ? "settings" : this.tab });
  }

  setTab(t: Tab) {
    this.tab = t;
    this.asked[t] = 0;
    this.renderTabs();
    this.render(true);
    this.sync();
  }

  private renderTabs() {
    const items: [Tab, string][] = [
      ["wheel", L("Roue", "Wheel")],
      ["fleet", L("Flotte", "Fleet")],
      ["aircraft", L("Réglages", "Settings")],
      ["tools", L("Outils", "Tools")],
    ];
    this.tabs.replaceChildren(
      ...items
        .filter(([k]) => this.open(k))
        .map(([k, t]) => {
          const b = btn(t, "cmd-tab", () => this.setTab(k));
          b.dataset.tab = k;
          b.setAttribute("aria-pressed", String(this.tab === k));
          return b;
        }),
    );
  }

  /** the page drawn again when its data changed (or `force`): a page being used — a field typed in — is not rebuilt under the finger */
  private render(force = false) {
    if (this.root.hidden) return;
    const data =
      this.tab === "wheel" ? [this.wheel, this.path] : this.tab === "fleet" ? this.fleet : this.tab === "aircraft" ? this.settings : 0;
    const key = `${this.tab}|${lang()}|${this.units().sys}|${JSON.stringify(data)}`;
    if (!force && this.keys[this.tab] === key) return;
    this.keys[this.tab] = key;
    const page =
      this.tab === "wheel"
        ? this.wheelPage()
        : this.tab === "fleet"
          ? this.fleetPage()
          : this.tab === "aircraft"
            ? this.aircraftPage()
            : this.tools.box;
    this.body.replaceChildren(page);
  }

  private waiting() {
    return h(
      "p",
      "cmd-wait",
      this.model.selected === null ? L("Aucun pilote suivi.", "No pilot followed.") : L("En attente du pilote…", "Waiting for the pilot…"),
    );
  }

  /** an act sent: its answer flashed on the button and in the deck's toast; the page's data asked again at once */
  private async act(b: HTMLElement | null, p: Promise<Done>) {
    b?.setAttribute("data-busy", "1");
    const r = await p;
    if (b) {
      b.removeAttribute("data-busy");
      b.dataset.state = r.ok ? "ok" : "ko";
      setTimeout(() => b.removeAttribute("data-state"), 1600);
    }
    this.toast.textContent = r.msg || (r.ok ? L("Fait", "Done") : L("Refusé", "Refused"));
    this.toast.dataset.state = r.ok ? "ok" : "ko";
    this.toast.classList.remove("show");
    void this.toast.offsetWidth;
    this.toast.classList.add("show");
    this.asked[this.tab] = 0;
    this.sync();
    return r;
  }

  // ---- the wheel

  private wheelPage() {
    if (!this.wheel) return this.waiting();
    // (the menu opened: its place followed down — a menu gone meanwhile: back to the root)
    let list = this.wheel;
    const crumbs: { name: string; at: number }[] = [{ name: L("Roue", "Wheel"), at: 0 }];
    for (let i = 0; i < this.path.length; i++) {
      const n = list[this.path[i]!];
      if (!n?.s) {
        this.path = this.path.slice(0, i);
        break;
      }
      crumbs.push({ name: T(n.l), at: i + 1 });
      list = n.s;
    }
    const page = h("div", "cmd-page");
    const bar = h("div", "cmd-crumbs");
    for (const c of crumbs) {
      const b = btn(c.name, "cmd-crumb", () => {
        this.path = this.path.slice(0, c.at);
        this.render(true);
      });
      bar.append(b);
    }
    const grid = h("div", "cmd-grid");
    list.forEach((n, i) => {
      const tile = h("button", `cmd-tile${n.on ? " on" : ""}${n.s ? " menu" : ""}`);
      tile.type = "button";
      tile.dataset.path = [...this.path, i].join("/");
      tile.append(h("span", "cmd-tile-label", T(n.l)));
      if (n.h) tile.append(h("span", "cmd-tile-hint", T(n.h)));
      const foot = h("span", "cmd-tile-foot");
      if (n.k) foot.append(h("kbd", "", n.k));
      if (n.on) foot.append(h("span", "cmd-lit", L("ENGAGÉ", "ENGAGED")));
      if (n.s) foot.append(h("span", "cmd-more", `${n.s.length} ›`));
      tile.append(foot);
      tile.onclick = () => {
        if (n.s) {
          this.path = [...this.path, i];
          this.render(true);
        } else if (n.run) void this.act(tile, this.actions.send("wheel.run", { path: [...this.path, i].join("/"), label: n.l.en }));
      };
      grid.append(tile);
    });
    page.append(bar, grid);
    return page;
  }

  // ---- the fleet

  private fleetPage() {
    if (!this.fleet) return this.waiting();
    const U = this.units();
    const page = h("div", "cmd-page");
    const grid = h("div", "cmd-grid fleet");
    for (const m of this.fleet) {
      const card = h("div", `cmd-card${m.you ? " you" : ""}${m.alive ? "" : " lost"}`);
      card.dataset.k = String(m.k);
      const head = h("div", "cmd-card-head");
      head.append(
        h("span", `cmd-type ${m.type}`, m.tk ? "A320 TANKER" : (m.ty ?? (m.type === "a320" ? "A320" : "F-35"))),
        h("strong", "", m.name),
        h("span", `cmd-chip ${m.you ? "you" : m.role}`, m.you ? L("PILOTE", "PILOT") : m.role === "auto" ? "AUTO" : L("AILIER", "WING")),
      );
      const figs = h("div", "cmd-figs");
      const fig = (k: string, v: string) => {
        const f = h("div", "cmd-fig");
        f.append(h("span", "", k), h("b", "", v));
        figs.append(f);
      };
      fig("ALT", U.fAlt(m.alt));
      fig(L("VIT", "SPD"), U.fSpd(m.spd));
      if (!m.you) fig("DIST", U.fDist(m.dist));
      const state = h("div", "cmd-state");
      state.append(h("span", "", m.you ? L("aux commandes", "flying") : `${m.order}${m.phase ? ` · ${m.phase}` : ""}`));
      // (its damage: a bar, its worst zone; an engine burning)
      const dm = h("div", `cmd-dmg${m.dmg > 60 ? " bad" : m.dmg > 20 ? " warn" : ""}`);
      const bar = h("i");
      bar.style.width = `${Math.min(100, m.dmg)}%`;
      dm.append(bar, h("span", "", m.alive ? (m.fire ? L("FEU MOTEUR", "ENGINE FIRE") : `${m.dmg} %`) : L("PERDU", "LOST")));
      card.append(head, figs, state, dm);
      if (!m.you && m.alive) {
        const acts = h("div", "cmd-acts");
        const order = (o: Record<string, unknown>, label: string, cls = "") => {
          const b = btn(label, `cmd-act ${cls}`, () => void this.act(b, this.tool("fleet", { action: "order", k: m.k, ...o })));
          return b;
        };
        acts.append(
          order({ order: "form" }, L("Formation", "Form up")),
          order({ order: "hold" }, L("Attente", "Hold")),
          ...(Number.isFinite(m.lat)
            ? [order({ order: "orbit", lat: m.lat, lon: m.lon, radius: 5000 }, L("Orbite ici", "Orbit here"))]
            : []),
          order({ order: "land" }, L("Atterrir", "Land")),
          order({ order: "rtb" }, "RTB"),
        );
        const take = btn(
          L("Incarner", "Take over"),
          "cmd-act primary",
          () => void this.act(take, this.tool("fleet", { action: "possess", k: m.k })),
        );
        const away = btn(
          L("Retirer", "Send away"),
          "cmd-act danger",
          () => void this.act(away, this.tool("fleet", { action: "remove", k: m.k })),
        );
        acts.append(take, away);
        card.append(acts);
      }
      grid.append(card);
    }
    // (craft added; a real flight taken into the fleet by its callsign)
    const add = h("div", "cmd-card add");
    const cs = h("input");
    cs.placeholder = L("Indicatif (AFR123)", "Callsign (AFR123)");
    cs.maxLength = 12;
    const a320 = btn(L("+ A320", "+ A320"), "cmd-act", () => void this.act(a320, this.tool("fleet", { action: "add", type: "a320" })));
    const f35 = btn(L("+ F-35", "+ F-35"), "cmd-act", () => void this.act(f35, this.tool("fleet", { action: "add", type: "f35" })));
    const take = btn(
      L("Prendre ce vol", "Take this flight"),
      "cmd-act",
      () => void this.act(take, this.tool("fleet", { action: "take", callsign: cs.value.trim().toUpperCase() })),
    );
    add.append(h("strong", "", L("Ajouter à la flotte", "Add to the fleet")), h("div", "cmd-acts", ""), cs, take);
    add.querySelector(".cmd-acts")!.append(a320, f35);
    grid.append(add);
    page.append(grid);
    return page;
  }

  private tool(name: string, args: Record<string, unknown>) {
    return this.actions.send("tool.run", { name, args: JSON.stringify(args) });
  }

  // ---- the aircraft's settings

  private aircraftPage() {
    if (!this.settings) return this.waiting();
    const page = h("div", "cmd-page");
    const groups = new Map<string, SettingRow[]>();
    for (const s of this.settings) {
      const g = T(s.g);
      groups.set(g, [...(groups.get(g) ?? []), s]);
    }
    for (const [g, rows] of groups) {
      const sec = h("section", "cmd-set-group");
      sec.append(h("h4", "", g));
      for (const s of rows) {
        const row = h("div", "cmd-set");
        row.dataset.key = s.key;
        row.append(h("span", "cmd-set-name", T(s.l)));
        const set = (v: unknown, b: HTMLElement | null) =>
          void this.act(b, this.actions.send("set.aircraft", { key: s.key, value: String(v) }));
        if (s.type === "boolean") {
          const sw = btn(s.value ? L("OUI", "ON") : L("NON", "OFF"), `cmd-switch${s.value ? " on" : ""}`, () => set(!s.value, sw));
          sw.setAttribute("role", "switch");
          sw.setAttribute("aria-checked", String(!!s.value));
          row.append(sw);
        } else if (s.type === "choice" && s.options) {
          const seg = h("div", "cmd-seg");
          for (const o of s.options) {
            const b = btn(T(o.l), String(o.v) === String(s.value) ? "on" : "", () => set(o.v, b));
            seg.append(b);
          }
          row.append(seg);
        } else if (s.type === "number") {
          const r = h("input");
          r.type = "range";
          r.min = String(s.min ?? 0);
          r.max = String(s.max ?? 1);
          r.step = String(s.step ?? ((s.max ?? 1) - (s.min ?? 0)) / 100);
          r.value = String(s.value);
          const digits = s.step ? (String(s.step).split(".")[1]?.length ?? 0) : 2;
          const said = (v: unknown) => `${fmt(Number(v), digits)}${s.u ? ` ${s.u}` : ""}`;
          const out = h("b", "cmd-set-val", said(s.value));
          r.oninput = () => (out.textContent = said(r.value));
          r.onchange = () => set(Number(r.value), out);
          row.append(r, out);
        }
        sec.append(row);
      }
      page.append(sec);
    }
    return page;
  }
}
