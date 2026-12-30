// The game tools' window (F2, or the 🛠 button of the mission bar): the Ranger's state, placing it,
// the target and the spheres of influence, time, saved games, the audit and the journal — over the
// same tools as the console's __bh.game (src/game/tools.ts).

import { numLocale, dayU, yearU, auU, t, tf } from "../i18n";
import type { GameTools } from "../game/tools";
import { fmtDate } from "../game/tools";
import { defaultAltKm, universeOf } from "../game/place";
import { SOLAR_BODIES } from "../system/solar";
import { solidBody } from "../system/our-surface";
import { autosave, slots } from "../game/save";
import type { AuditReport, Verdict } from "../game/audit";
import type { LogKind } from "../game/log";
import type { Settings } from "../settings";
import { GroundTrack } from "./groundtrack";
import { store } from "../util/storage";
import { isSpacecraft } from "../vessels";
import { onEscape } from "./keys";
import { el as h } from "./kit";

type Tab = "ranger" | "place" | "target" | "time" | "saves" | "perf" | "audit" | "journal";
const TABS: [Tab, string][] = [
  ["ranger", t("The craft")],
  ["place", t("Place")],
  ["target", t("Target · SOI")],
  ["time", t("Time")],
  ["saves", t("Saves")],
  ["perf", t("Perf")],
  ["audit", t("Audit")],
  ["journal", t("Journal")],
];

/** the audit's verdicts, the journal's kinds, as shown */
const VERDICT: Record<Verdict, string> = { pass: t("PASS"), warn: t("TO WATCH"), fail: t("FAIL"), skip: t("SKIPPED") };
const KIND: Record<LogKind | "all", string> = {
  all: t("everything"),
  info: t("information"),
  pilot: t("pilot's actions"),
  phase: t("flight phase"),
  soi: t("sphere of influence"),
  status: t("flight state"),
  place: t("place"),
  save: t("saved game"),
  audit: t("audit"),
  warn: t("warning"),
  error: t("error"),
};

/** landing sites (latitude, east longitude) */
const SITES: Record<string, [string, number, number][]> = {
  earth: [
    [t("Kennedy Space Center"), 28.573, -80.649],
    [t("Baikonur"), 45.965, 63.305],
    ["Kourou", 5.236, -52.769],
    ["Paris", 48.857, 2.352],
  ],
  moon: [
    [t("Apollo 11 · Tranquility Base"), 0.674, 23.473],
    [t("Shackleton crater (south pole)"), -89.9, 0],
    ["Tycho", -43.31, -11.36],
  ],
  mars: [
    [t("Jezero crater"), 18.38, 77.58],
    ["Olympus Mons", 18.65, -133.8],
    [t("Gale crater"), -5.4, 137.8],
  ],
  titan: [[t("Huygens site"), -10.25, 167.7]],
  europa: [["Conamara Chaos", 9.7, -86.6]],
};

const btn = (text: string, onClick: () => void, cls = "") => {
  const b = h("button", `gt-btn ${cls}`, text) as HTMLButtonElement;
  b.onclick = onClick;
  return b;
};
const num = (v: number, step = "any") => {
  const i = h("input", "gt-in") as HTMLInputElement;
  i.type = "number";
  i.step = step;
  i.value = String(v);
  return i;
};
const field = (label: string, el: HTMLElement) => {
  const f = h("label", "gt-field");
  f.append(h("span", "", label), el);
  return f;
};
const select = (opts: [string, string][], value?: string) => {
  const s = h("select", "gt-in") as HTMLSelectElement;
  for (const [v, text] of opts) {
    const o = h("option", "", text) as HTMLOptionElement;
    o.value = v;
    s.append(o);
  }
  if (value !== undefined) s.value = value;
  return s;
};

const fmtKm = (km: number) =>
  !Number.isFinite(km)
    ? "∞"
    : Math.abs(km) >= 1e7
      ? `${(km / 1.495978707e8).toFixed(3)} ${auU()}`
      : Math.abs(km) >= 1e4
        ? `${Math.round(km).toLocaleString(numLocale())} km`
        : `${km.toFixed(1)} km`;
const fmtMs = (v: number) => (!Number.isFinite(v) ? "—" : Math.abs(v) >= 1e4 ? `${(v / 1e3).toFixed(2)} km/s` : `${v.toFixed(1)} m/s`);
export const fmtS = (s: number) => {
  if (!Number.isFinite(s)) return "∞";
  const a = Math.abs(s);
  const sign = s < 0 ? "−" : "";
  if (a < 120) return `${sign}${a.toFixed(0)} s`;
  if (a < 7200) return `${sign}${Math.floor(a / 60)} min ${Math.round(a % 60)} s`;
  if (a < 2 * 86400) return `${sign}${Math.floor(a / 3600)} h ${Math.round((a % 3600) / 60)} min`;
  if (a < 800 * 86400) return `${sign}${(a / 86400).toFixed(1)} ${dayU()}`;
  return `${sign}${(a / (365.25 * 86400)).toFixed(2)} ${yearU()}`;
};

export class GameToolsWindow {
  readonly root = h("div", "gt-root fl-panel");
  private body = h("div", "gt-body");
  private tab: Tab = "ranger";
  private tabEls = new Map<Tab, HTMLButtonElement>();
  private live: (() => void) | null = null;
  private at = 0;
  open = false;

  /** the place picker (the Place tab): the chosen world as a globe or a planisphere */
  private picker: GroundTrack;

  constructor(
    private g: GameTools,
    settings: Settings,
  ) {
    this.picker = new GroundTrack(settings);
    const head = h("div", "gt-head");
    head.append(
      h("div", "fl-title", t("Game tools")),
      btn("×", () => this.toggle(false), "gt-x"),
    );
    const tabs = h("div", "gt-tabs");
    for (const [id, label] of TABS) {
      const b = btn(label, () => this.show(id), "gt-tab");
      this.tabEls.set(id, b);
      tabs.append(b);
    }
    this.root.append(head, tabs, this.body);
    this.root.hidden = true;
    document.body.append(this.root);
    this.g.log.on(() => {
      if (this.open && this.tab === "journal") this.show("journal");
    });
    const kept = store.get("kerr.tools-tab") as Tab | null;
    if (kept && TABS.some(([id]) => id === kept)) this.tab = kept;
  }

  private unEscape?: () => void;
  toggle(on = !this.open) {
    this.open = on;
    this.root.hidden = !on;
    this.unEscape?.();
    this.unEscape = on ? onEscape(() => this.toggle(false), this.root) : undefined;
    if (on) this.show(this.tab);
  }

  /** Called from the frame loop: refreshes the live figures (4 times a second). */
  tick() {
    if (!this.open || !this.live) return;
    const now = performance.now();
    if (now - this.at < 250) return;
    this.at = now;
    try {
      this.live();
    } catch (e) {
      console.warn(e);
    }
  }

  private run(f: () => unknown) {
    try {
      const r = f();
      if (r instanceof Promise) r.catch((e) => this.fail(e));
      return r;
    } catch (e) {
      this.fail(e);
      return undefined;
    }
  }
  private fail(e: unknown) {
    const msg = (e as Error).message ?? String(e);
    this.g.log.add("warn", msg);
    const n = h("div", "gt-err", msg);
    this.body.prepend(n);
    setTimeout(() => n.remove(), 6000);
  }

  show(tab: Tab) {
    this.tab = tab;
    store.set("kerr.tools-tab", tab);
    this.tabEls.forEach((b, id) => b.classList.toggle("on", id === tab));
    this.body.replaceChildren();
    this.live = null;
    const views: Record<Tab, () => void> = {
      ranger: () => this.ranger(),
      place: () => this.place(),
      target: () => this.target(),
      time: () => this.time(),
      saves: () => this.saves(),
      perf: () => this.perf(),
      audit: () => this.audit(),
      journal: () => this.journal(),
    };
    views[tab]();
    (this.live as (() => void) | null)?.(); // (set by the view)
  }

  // ------------------------------------------------------------------------------ the craft
  private ranger() {
    const v = rangerView(this.g);
    const copy = btn(t("Copy as JSON"), () => this.run(() => navigator.clipboard.writeText(JSON.stringify(this.g.status(), null, 1))));
    this.body.append(v.el, h("div", "gt-row", ""), copy);
    this.live = () => {
      this.g.watch(this.g.status());
      v.live();
    };
  }

  // ------------------------------------------------------------------------------ Place
  private place() {
    const st = this.g.status();
    const uni = select(
      [
        ["ours", t("Our universe (solar system)")],
        ["gargantua", t("Gargantua's system")],
      ],
      st.side === "ours" ? "ours" : "gargantua",
    );
    const bodySel = h("select", "gt-in") as HTMLSelectElement;
    const mode = select([
      ["orbit", t("In orbit")],
      ["ground", t("On the ground")],
    ]);
    const pe = num(400, "1"),
      ap = num(400, "1"),
      inc = num(0, "0.1"),
      raan = num(0, "1"),
      argPe = num(0, "1"),
      nu = num(0, "1"),
      rM = num(12, "0.1");
    const retro = h("input") as HTMLInputElement;
    retro.type = "checkbox";
    // (Gargantua's own: an element has one place in the page — shared, the orbit's box lost them)
    const az = num(0, "1");
    const retroH = h("input") as HTMLInputElement;
    retroH.type = "checkbox";
    const lat = num(0, "0.001"),
      lon = num(0, "0.001");
    const site = h("select", "gt-in") as HTMLSelectElement;
    const orbitBox = h("div", "gt-grid"),
      groundBox = h("div", "gt-grid"),
      holeBox = h("div", "gt-grid");
    orbitBox.append(
      field(t("Periapsis alt. [km]"), pe),
      field(t("Apoapsis alt. [km]"), ap),
      field(t("Inclination [°]"), inc),
      field(t("Node Ω [°]"), raan),
      field(t("Periapsis ω [°]"), argPe),
      field(t("True anomaly ν [°]"), nu),
      field(t("Retrograde"), retro),
    );
    holeBox.append(field(t("Radius [M]"), rM), field(t("Azimuth [°]"), az), field(t("Retrograde"), retroH));
    groundBox.append(field(t("Site"), site), field(t("Latitude [°]"), lat), field(t("East longitude [°]"), lon));
    // the picker: a click on the world — on the ground, the place; in orbit, the orbit passing over it now
    // (its node and anomaly found when the Ranger is placed, the inclination raised to the latitude)
    const P = this.picker;
    const pickBox = h("div", "gt-pick");
    const pickBar = h("div", "gt-row gt-pickbar");
    const pickNote = h("span", "gt-picknote");
    const views: Record<string, HTMLButtonElement> = {};
    for (const [m, label] of [
      ["globe", t("Globe")],
      ["map", t("Planisphere")],
    ] as const) {
      views[m] = btn(label, () => {
        P.mode = m;
        for (const [k, b] of Object.entries(views)) b.classList.toggle("on", k === m);
        drawPick();
      });
      views[m].classList.toggle("on", P.mode === m);
    }
    pickBar.append(views.globe!, views.map!, pickNote);
    pickBox.append(pickBar, P.stage);
    /** the orbit over the place picked (in orbit): its latitude, longitude */
    let over: [number, number] | null = null;
    const D = Math.PI / 180;
    const dir = (la: number, lo: number): [number, number, number] => [
      Math.cos(la * D) * Math.cos(lo * D),
      Math.cos(la * D) * Math.sin(lo * D),
      Math.sin(la * D),
    ];
    const pickable = () => bodySel.value !== "gargantua" && bodySel.value !== "sun";
    const drawPick = () => {
      pickBox.hidden = !pickable();
      if (pickBox.hidden) return;
      P.drawWorld(bodySel.value, this.g.now());
      pickNote.textContent =
        mode.value === "ground"
          ? t("Click the world: the place to land")
          : over
            ? tf("Over {0}°, {1}° now — Ω and ν found when placed", over[0].toFixed(2), over[1].toFixed(2))
            : t("Click the world: the orbit passes over it now");
    };
    const setPick = (la: number, lo: number, centre = false) => {
      P.pick = dir(la, lo);
      if (centre) P.centre(P.pick);
    };
    P.onPick = (q) => {
      const la = Math.asin(Math.max(-1, Math.min(1, q[2]))) / D,
        lo = Math.atan2(q[1], q[0]) / D;
      lat.value = la.toFixed(3);
      lon.value = lo.toFixed(3);
      site.value = site.options[0]?.value ?? "";
      if (mode.value === "orbit") {
        over = [la, lo];
        raan.classList.add("gt-auto"), nu.classList.add("gt-auto");
        raan.title = nu.title = t("Found when the Ranger is placed: the orbit passes over the place picked (type a value: back to it)");
        // (the inclination shown as it will be: raised to the latitude)
        if (Math.abs(la) > +inc.value && Math.abs(la) <= 90) inc.value = (Math.ceil(Math.abs(la) * 10) / 10).toFixed(1);
      }
      drawPick();
    };
    const clearOver = () => {
      over = null;
      raan.classList.remove("gt-auto"), nu.classList.remove("gt-auto");
      drawPick();
    };
    raan.oninput = nu.oninput = clearOver;
    const fillBodies = () => {
      const ours = uni.value === "ours";
      bodySel.replaceChildren();
      const list: [string, string][] = ours
        ? SOLAR_BODIES.map((b) => [b.id, `${b.parent && b.parent !== "sun" ? "  · " : ""}${t(b.name)}`])
        : [
            ["gargantua", t("Gargantua (Kerr orbit)")],
            ["miller", "Miller"],
            ["mann", "Mann"],
            ["edmunds", "Edmunds"],
          ];
      for (const [v, text] of list) {
        const o = h("option", "", text) as HTMLOptionElement;
        o.value = v;
        bodySel.append(o);
      }
      const want = ours ? (st.side === "ours" ? st.soi : "earth") : st.side === "gargantua" ? st.soi : "miller";
      bodySel.value = list.some(([v]) => v === want) ? want : list[0]![0];
      fillBody();
    };
    const fillBody = () => {
      const id = bodySel.value;
      const ours = universeOf(id) === "ours";
      const alt = ours ? defaultAltKm(id) : 100;
      pe.value = ap.value = String(alt);
      const canLand = ours ? solidBody(id) : id !== "gargantua";
      mode.disabled = !canLand;
      if (!canLand) mode.value = "orbit";
      site.replaceChildren();
      for (const [name, la, lo] of [["—", 0, 0] as [string, number, number], ...(SITES[id] ?? [])]) {
        const o = h("option", "", name) as HTMLOptionElement;
        o.value = `${la},${lo}`;
        site.append(o);
      }
      P.pick = null;
      over = null;
      raan.classList.remove("gt-auto"), nu.classList.remove("gt-auto");
      layout();
    };
    const layout = () => {
      const hole = bodySel.value === "gargantua";
      orbitBox.hidden = hole || mode.value !== "orbit";
      holeBox.hidden = !hole;
      groundBox.hidden = hole || mode.value !== "ground";
      if (mode.value === "ground" && over) clearOver();
      drawPick();
    };
    site.onchange = () => {
      const [la, lo] = site.value.split(",").map(Number);
      lat.value = String(la);
      lon.value = String(lo);
      if (site.selectedIndex > 0) setPick(la!, lo!, true);
      drawPick();
    };
    lat.oninput = lon.oninput = () => {
      setPick(+lat.value, +lon.value);
      drawPick();
    };
    uni.onchange = fillBodies;
    bodySel.onchange = fillBody;
    mode.onchange = layout;
    const go = btn(
      t("PLACE THE RANGER"),
      () =>
        this.run(() => {
          const id = bodySel.value;
          if (id === "gargantua") return this.g.orbit(id, { rM: +rM.value, nu: +az.value, retrograde: retroH.checked });
          if (mode.value === "ground") return this.g.land(id, +lat.value, +lon.value);
          const o = { peKm: +pe.value, apKm: +ap.value, inc: +inc.value, argPe: +argPe.value, retrograde: retro.checked };
          if (over) return this.g.orbitOver(id, over[0], over[1], o);
          return this.g.orbit(id, { ...o, raan: +raan.value, nu: +nu.value });
        }),
      "gt-primary",
    );
    const quick = h("div", "gt-row");
    quick.append(
      btn(t("Orbit the target"), () => this.run(() => this.g.orbitTarget())),
      btn(t("Low Earth orbit"), () => this.run(() => this.g.orbit("earth", { altKm: 400 }))),
      btn(t("KSC pad"), () => this.run(() => this.g.land("earth", 28.573, -80.649))),
      btn(t("Low lunar orbit"), () => this.run(() => this.g.orbit("moon", { altKm: 100 }))),
    );
    const g2 = h("div", "gt-grid");
    g2.append(field(t("Universe"), uni), field(t("Body"), bodySel), field(t("Where"), mode));
    this.body.append(
      h(
        "p",
        "gt-note",
        t(
          "Puts the Ranger there now, its flight started afresh (engine off, no plan). Altitudes above the mean radius; inclination from the body's equator. Click the world to choose the place.",
        ),
      ),
    );
    this.body.append(g2, pickBox, orbitBox, holeBox, groundBox, go, quick);
    fillBodies();
    // (the world turns, the Sun with the time: redrawn every second)
    let at = 0;
    this.live = () => {
      const n = performance.now();
      if (n - at < 1000) return;
      at = n;
      drawPick();
    };
  }

  // ------------------------------------------------------------------------------ Target · SOI
  private target() {
    const soiBox = h("div", "gt-kv");
    const tbl = h("table", "gt-table");
    this.body.append(h("div", "fl-label", t("Sphere of influence")), soiBox, h("div", "fl-label", t("Bodies — a click: target")), tbl);
    let built = "";
    this.live = () => {
      const soi = this.g.soi();
      soiBox.replaceChildren();
      for (const c of soi.chain)
        soiBox.append(
          h("span", "", c.id === soi.body ? t("▶ in") : t("within")),
          h("b", "", tf("{0} · SOI {1}", t(c.name), fmtKm(c.soiKm))),
        );
      if (!soi.chain.length) soiBox.append(h("span", "", t("▶ in")), h("b", "", t(soi.name)));
      const list = this.g.bodies();
      const tgt = String(this.g.get("target"));
      const key = list.map((b) => b.id).join() + tgt;
      if (key !== built) {
        built = key;
        tbl.replaceChildren();
        const hr = h("tr");
        for (const c of [t("Body"), t("Radius"), t("SOI"), t("Distance")]) hr.append(h("th", "", c));
        tbl.append(hr);
        for (const b of list) {
          const tr = h("tr", b.id === tgt ? "on" : "");
          tr.dataset.id = b.id;
          tr.onclick = () => this.run(() => (this.g.target(b.id), (built = "")));
          tr.append(
            h("td", "", `${b.parent && b.parent !== "sun" && b.parent !== "gargantua" ? "· " : ""}${t(b.name)}`),
            h("td", "", fmtKm(b.radiusKm)),
            h("td", "", "soiKm" in b ? fmtKm(b.soiKm as number) : "—"),
            h("td"),
          );
          tbl.append(tr);
        }
      }
      for (const b of list) {
        const td = tbl.querySelector(`tr[data-id="${b.id}"] td:last-child`);
        if (td) td.textContent = "distKm" in b && Number.isFinite(b.distKm as number) ? fmtKm(b.distKm as number) : "—";
      }
    };
    const extra = h("div", "gt-row");
    extra.append(
      btn(t("Wormhole"), () => this.run(() => this.g.target("wormhole"))),
      btn("Gargantua", () => this.run(() => this.g.target("hole"))),
    );
    this.body.append(extra);
  }

  // ------------------------------------------------------------------------------ Time
  private time() {
    const now = h("div", "gt-big");
    const warps = h("div", "gt-row");
    for (const x of [1, 10, 100, 1000, 1e4, 1e5, 1e6])
      warps.append(btn(`×${x >= 1000 ? `${x / 1000}k` : x}`, () => this.run(() => this.g.warp(x))));
    warps.append(
      btn(t("Pause"), () => this.run(() => this.g.pause(true))),
      btn(t("Run"), () => this.run(() => this.g.pause(false))),
    );
    const date = h("input", "gt-in") as HTMLInputElement;
    date.type = "datetime-local";
    date.step = "60";
    date.value = this.g.date().replace(" ", "T");
    const set = btn(t("Set the clock"), () => this.run(() => this.g.setDate(date.value)));
    this.body.append(
      now,
      warps,
      h(
        "p",
        "gt-note",
        t(
          "The clock moves the bodies along their orbits; the ship keeps its place (and speed) in the home frame — re-place it afterwards to be in orbit there.",
        ),
      ),
      field(t("Date (UTC)"), date),
      set,
    );
    this.live = () => (now.textContent = `${this.g.date()} UTC`);
  }

  // ------------------------------------------------------------------------------ Saves
  private saves() {
    const name = h("input", "gt-in") as HTMLInputElement;
    name.placeholder = t("name");
    const list = h("div", "gt-list");
    const refresh = () => {
      list.replaceChildren();
      const auto = autosave.get();
      if (auto) list.append(this.saveRow(auto.name, auto.summary, new Date(auto.savedAt).toLocaleString(), true, refresh));
      for (const g of slots.list()) list.append(this.saveRow(g.name, g.summary, new Date(g.savedAt).toLocaleString(), false, refresh));
      if (!list.children.length) list.append(h("p", "gt-note", t("No saved game yet.")));
    };
    const saveBtn = btn(t("Save"), () => this.run(() => (this.g.save(name.value), (name.value = ""), refresh())), "gt-primary");
    const file = h("input") as HTMLInputElement;
    file.type = "file";
    file.accept = "application/json,.json";
    file.onchange = async () => {
      const f = file.files?.[0];
      if (f) this.run(async () => (this.g.importSave(await f.text()), refresh()));
      file.value = "";
    };
    const row = h("div", "gt-row");
    row.append(name, saveBtn);
    const row2 = h("div", "gt-row");
    row2.append(
      btn(t("Import a file…"), () => file.click()),
      btn(t("Export now"), () => this.run(() => this.g.exportSave())),
      btn(t("Copy a link"), () =>
        this.run(async () => {
          await navigator.clipboard.writeText(this.g.shareLink());
          this.g.log.add("save", t("Link copied (this moment, without the plan)"));
        }),
      ),
    );
    this.body.append(
      h(
        "p",
        "gt-note",
        `${t("A save keeps every setting exactly, the date, the pilot and the flight plan.")} ${
          this.g.get("autosave")
            ? tf("Autosave: every {0} s, resumed at the next visit (settings › Game).", String(this.g.get("autosaveEvery")))
            : t("Autosave: off (settings › Game).")
        }`,
      ),
      row,
      row2,
      list,
    );
    refresh();
  }
  private saveRow(nm: string, summary: string, when: string, auto: boolean, refresh: () => void) {
    const r = h("div", "gt-save");
    const txt = h("div");
    txt.append(h("b", "", auto ? t("Autosave") : nm), h("span", "", `${summary} · ${when}`));
    const acts = h("div", "gt-acts");
    acts.append(
      btn(t("Load the save"), () => this.run(() => this.g.load(nm))),
      btn("⤓", () => this.run(() => this.g.exportSave(nm))),
    );
    if (!auto) acts.append(btn("✕", () => this.run(() => (this.g.deleteSave(nm), refresh()))));
    r.append(txt, acts);
    return r;
  }

  // ------------------------------------------------------------------------------ Perf
  private perf() {
    const head = h("div", "gt-kv");
    const gpu = h("table", "gt-table");
    const cpu = h("table", "gt-table");
    const qual = h("div", "gt-row");
    for (const [q, label] of [
      ["game", t("Game (≈ 60 fps)")],
      ["realtime", t("RT max (sharp, ≈ 30)")],
      ["high", t("High")],
    ] as const) {
      qual.append(btn(label, () => this.run(() => this.g.quality(q))));
    }
    qual.append(
      btn(t("Dynamic resolution on/off"), () => this.run(() => this.g.set("dynamicResolution", !this.g.get("dynamicResolution")))),
    );
    this.body.append(
      head,
      qual,
      h("div", "fl-label", t("GPU passes (ms per frame they run in)")),
      gpu,
      h("div", "fl-label", t("Main thread (ms per loop · worst over 3 s)")),
      cpu,
      h(
        "p",
        "gt-note",
        t(
          "The frame rate is the lower of the GPU's (its passes, two frames in flight) and the display's. A hidden page is throttled by the browser. Settings › Render: quality, pixel ratio, frame budget, dynamic resolution.",
        ),
      ),
    );
    const fill = (tbl: HTMLElement, cols: string[], rows: (string | number)[][]) => {
      tbl.replaceChildren();
      const hr = h("tr");
      for (const c of cols) hr.append(h("th", "", c));
      tbl.append(hr);
      for (const r of rows) {
        const tr = h("tr");
        for (const c of r) tr.append(h("td", "", String(c)));
        tbl.append(tr);
      }
    };
    this.live = () => {
      const p = this.g.perf();
      head.replaceChildren();
      const kv = (k: string, v: string) => head.append(h("span", "", k), h("b", "", v));
      kv(t("Frames rendered"), tf("{0} / s (loop {1} / s)", p.renderFps.toFixed(0), p.loopFps.toFixed(0)));
      kv(t("GPU per frame"), tf("{0} ms · passes {1} ms", p.gpuFrameMs.toFixed(1), p.gpuPassesMs.toFixed(1)));
      kv(t("Image"), tf("{0} · pixel ratio {1} × {2}", p.image, p.pixelRatio, p.renderScale.toFixed(3)));
      kv(t("Quality"), tf("{0} · budget {1} ms · 1 ray / {2}×{2} px", p.quality, p.budgetMs, p.block));
      kv(t("Worst loop"), `${p.worstLoopMs.toFixed(1)} ms`);
      fill(
        gpu,
        [t("Pass"), "ms", t("last")],
        p.gpu.slice(0, 14).map((g) => [g.pass, g.ms.toFixed(2), g.last.toFixed(2)]),
      );
      fill(
        cpu,
        [t("Section"), "ms", t("worst")],
        p.cpu.slice(0, 12).map((c) => [c.section, c.ms.toFixed(2), c.worst.toFixed(1)]),
      );
    };
  }

  // ------------------------------------------------------------------------------ Audit
  private audit() {
    const planner = h("input") as HTMLInputElement;
    planner.type = "checkbox";
    const out = h("div");
    const show = (rep: AuditReport) => {
      out.replaceChildren();
      out.append(
        h(
          "div",
          "gt-note",
          tf(
            "{0} pass · {1} to watch · {2} fail · {3} skipped — {4}",
            rep.counts.pass,
            rep.counts.warn,
            rep.counts.fail,
            rep.counts.skip,
            rep.sceneDate,
          ),
        ),
      );
      const tbl = h("table", "gt-table gt-audit");
      for (const c of rep.checks) {
        const tr = h("tr", c.verdict);
        tr.append(h("td", "gt-v", VERDICT[c.verdict]), h("td", "", c.name), h("td", "", c.detail));
        tbl.append(tr);
      }
      out.append(
        tbl,
        btn(t("Download the report"), () => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([JSON.stringify(rep, null, 1)], { type: "application/json" }));
          a.download = `audit-${rep.at.slice(0, 19).replace(/:/g, "-")}.json`;
          a.click();
        }),
      );
    };
    const go = btn(
      t("RUN THE AUDIT"),
      () =>
        this.run(async () => {
          go.disabled = true;
          go.textContent = t("Running…");
          try {
            show(await this.g.audit({ planner: planner.checked }));
          } finally {
            go.disabled = false;
            go.textContent = t("RUN THE AUDIT");
          }
        }),
      "gt-primary",
    );
    this.body.append(
      h(
        "p",
        "gt-note",
        t(
          "Checks the ephemeris, the ship's state and sphere of influence, the free-fall predictor against Kepler, a save's round trip, the settings, the frame rate, the steadiness of the ship's light and of the auto exposure, the errors — and, ticked, the planner on the target.",
        ),
      ),
      field(t("Include the planner (slow)"), planner),
      go,
      out,
    );
    if (this.g.lastAudit) show(this.g.lastAudit);
  }

  // ------------------------------------------------------------------------------ Journal
  private journal() {
    const kinds: (LogKind | "all")[] = ["all", "pilot", "soi", "status", "place", "save", "audit", "info", "warn", "error"];
    const filter = select(
      kinds.map((k) => [k, KIND[k]]),
      (this.body.dataset.filter as string) || "all",
    );
    const list = h("div", "gt-log");
    const render = () => {
      list.replaceChildren();
      const ev = this.g.log.events
        .filter((e) => filter.value === "all" || e.kind === filter.value)
        .slice(-300)
        .reverse();
      for (const e of ev) {
        const r = h("div", `gt-ev ${e.kind}`);
        r.append(
          h("span", "", new Date(e.at).toLocaleTimeString()),
          h("span", "", Number.isFinite(e.t) ? fmtDate(e.t) : ""),
          h("b", "", KIND[e.kind]),
          h("div", "", e.text),
        );
        list.append(r);
      }
      if (!ev.length) list.append(h("p", "gt-note", t("Nothing yet.")));
    };
    filter.onchange = render;
    const acts = h("div", "gt-row");
    acts.append(
      field(t("Show"), filter),
      btn(t("Copy"), () => this.run(() => navigator.clipboard.writeText(this.g.log.text(fmtDate)))),
      btn(t("Download"), () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([this.g.log.text(fmtDate)], { type: "text/plain" }));
        a.download = "ranger-journal.txt";
        a.click();
      }),
      btn(t("Clear"), () => (this.g.log.clear(), render())),
    );
    this.body.append(acts, list);
    render();
  }
}

/** The craft's state in rows — the game tools' craft tab, the tablet's SHIP page: its element, its update. */
export function rangerView(g: GameTools) {
  const grid = h("div", "gt-kv");
  const rows = new Map<string, HTMLElement>();
  const row = (k: string, label: string) => {
    const v = h("b");
    const c = h("div", `gt-c${["next", "target", "tdist", "tca", "date", "pilot"].includes(k) ? " wide" : ""}`);
    c.append(h("span", "", label), v);
    grid.append(c);
    rows.set(k, v);
  };
  const badge = h("div", "gt-badge");
  for (const [k, l] of [
    ["side", t("Universe")],
    ["soi", t("Sphere of influence")],
    ["alt", t("Altitude")],
    ["speed", t("Speed")],
    ["vv", t("Vertical speed")],
    ["pe", t("Periapsis")],
    ["ap", t("Apoapsis")],
    ["inc", t("Inclination · e")],
    ["period", t("Period")],
    ["tpe", t("Next periapsis")],
    ["tap", t("Next apoapsis")],
    ["next", t("Next event")],
    ["target", t("Target")],
    ["tdist", t("Range · rate")],
    ["tca", t("Closest approach")],
    ["date", t("Date · warp")],
    ["pilot", t("Pilot")],
  ] as const)
    row(k, l);
  const el = h("div", "gt-ranger");
  el.append(badge, grid);
  const live = () => {
    const st = g.status();
    badge.textContent = t(st.label);
    badge.dataset.status = st.status;
    // (a line with nothing to say — no orbit in the air, no target —: left out)
    const air = !isSpacecraft(g.settings().vessel);
    const set = (k: string, v: string) => {
      const e = rows.get(k)!;
      if (e.textContent !== v) e.textContent = v;
      e.parentElement!.hidden =
        v === "—" ||
        (st.status === "landed" && ["vv", "tdist", "tca", "speed"].includes(k)) ||
        (air && ["pe", "ap", "inc", "period", "tpe", "tap", "next", "side"].includes(k));
    };
    set("side", st.side === "ours" ? t("Ours (solar system)") : st.side === "throat" ? t("The wormhole's throat") : t("Gargantua's"));
    set("soi", `${st.soiName}${Number.isFinite(st.soiKm) ? ` · r ${fmtKm(st.soiKm)}` : ""}`);
    set("alt", st.kerr ? `r = ${st.kerr.r.toFixed(3)} M` : fmtKm(st.altKm));
    set("speed", fmtMs(st.speed));
    set("vv", fmtMs(st.vVert));
    const o = st.orbit;
    set("pe", o ? fmtKm(o.peKm) : st.kerr ? `E ${st.kerr.E.toFixed(5)}` : "—");
    set("ap", o ? fmtKm(o.apKm) : st.kerr ? `L ${st.kerr.L.toFixed(3)} M` : "—");
    set("inc", o ? `${o.incDeg.toFixed(2)}° · ${o.ecc.toFixed(4)}` : "—");
    set("period", o ? fmtS(o.period) : "—");
    set("tpe", o ? fmtS(o.tPe) : "—");
    set("tap", o && Number.isFinite(o.tAp) ? fmtS(o.tAp) : "—");
    const n = st.next;
    set(
      "next",
      n
        ? tf(
            "{0} · in {1}",
            n.kind === "exit"
              ? tf("leaving the SOI: {0}", n.name)
              : n.kind === "enter"
                ? tf("entering the SOI: {0}", n.name)
                : n.kind === "impact"
                  ? tf("impact: {0}", n.name)
                  : t("into the mouth"),
            fmtS(n.inS),
          )
        : "—",
    );
    const T = st.target;
    set("target", T ? T.name : "—");
    set("tdist", T ? `${fmtKm(T.distKm)} · ${T.rate >= 0 ? "+" : ""}${fmtMs(T.rate)}` : "—");
    set("tca", T && Number.isFinite(T.caKm) ? tf("{0} · in {1}", T.caKm < 0 ? t("impact") : fmtKm(T.caKm), fmtS(T.caIn)) : "—");
    const s = g.settings();
    const warp = s.timeSpeed * 4.925490947e-6 * s.massSolar;
    set("date", `${g.date()} · ${s.animate ? `×${warp >= 10 ? Math.round(warp) : warp.toPrecision(2)}` : t("paused")}`);
    const info = g.pilotState(true);
    set("pilot", info);
  };
  return { el, live };
}
