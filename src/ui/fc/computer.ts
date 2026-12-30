// The flight computer's interface, over the full-screen map (M): on the left the operations — the
// orbit's (circularize, apoapsis, periapsis, Hohmann, inclination, resonance), the target's (planes,
// rendezvous with its porkchop, intercept, velocities, the closest approach), the landing's (the sites,
// the deorbit and the guided entry), the missions' (the universes' own planners) —, each planned before
// it is flown: its burns, their Δv and duration, the orbit they make, against the propellant left; on the
// right the analysis — the orbit's elements and times, the target's relation (relative inclination,
// phase angle and the window, closest approach), the Δv budget, the plan's burns, each editable to the
// metre per second and the second, snapped to the apsides and nodes.

import "./fc.css";
import "./onboard.css";
import {
  circularize,
  hohmann,
  matchPlanes,
  matchVelocities,
  relation,
  resonant,
  setApoapsis,
  setInclination,
  setPeriapsis,
  transfer,
  fineTune,
  type Burn,
  type FcContext,
  type OpResult,
  type Porkchop,
} from "../../fc/ops";
import { elements, len, nodesAgainst, propagate, timeTo, type Elements, type V3 } from "../../fc/kepler";
import { type Site, siteName } from "../../game/sites";
import type { KerrOrbit } from "../../fc/kerr-ops";
import { alignOverSite, firstReachable, sitePasses, type Pass, type SiteTrack } from "../../fc/land-ops";
import { horizon, isco } from "../../physics";
import { defaultHaloAzM, haloAzRangeM, isLagrangeId, lagrangeStability, lagrangeStabilityText } from "../../system/lagrange";
import { isProbe, PROBES } from "../../system/probes";
import { BODY_NAMES } from "../../targeting";
import { G0 } from "../../units";
import { store } from "../../util/storage";
import { numLocale, t, tf, tr } from "../../i18n";
import { el as h } from "../kit";
import { dur, km, ms, part, rM, transferAt } from "./format";
import { VESSEL_IDS } from "../../vessels";
import type { AirProgram } from "./air";
import { numField } from "./dial";
import { drawClock, drawKerr, drawOrbit, drawPhase, GLYPH, type Glyph } from "./instruments";

/** What the computer needs from the flight (controls.ts). */
export interface FcHost {
  /** why it has nothing to give (the craft flown is no spacecraft: no orbit, no burn); null: a spacecraft */
  shut(): string | null;
  /** a craft of the air's automatisms, in place of the orbit's operations (ui/fc/air.ts) */
  air?(): AirProgram[];
  /** the craft about the body of its sphere: the context (SI), the body's name and radius, the
   *  universe; null far from any body (or about Gargantua itself: see kerr) */
  context(): { ctx: FcContext; body: string; bodyName: string; targetName: string | null; universe: "ours" | "gargantua" } | null;
  /** about Gargantua (Kerr): its own planners */
  kerr(): { r: number; target: string | null } | null;
  /** the Crew engine's low-thrust transfers about Gargantua (controller/lowthrust.ts), days of burning: whether it is the engine, one planned —
   *  its words, and whether the Transfer autopilot has it to fly —, flown */
  lowThrust(): boolean;
  kerrPlan(kind: "circular" | "target" | "wormhole", r?: number): { ok: boolean; note: string };
  flyTransfer(): void;
  /** about Gargantua: the orbit on the geodesics (apsides, times [M, absolute]), now [M], the scene's
   *  seconds and metres per M, the spin */
  kerrInfo(): { o: KerrOrbit; t: number; Msec: number; Mm: number; a: number } | null;
  /** about Gargantua: an orbital operation on the geodesics (fc/kerr-ops.ts) */
  kerrOp(kind: "circ" | "ap" | "pe" | "hohmann" | "inc" | "res" | "plane", x?: number | "now" | "pe" | "ap"): OpResult | string;
  /** an operation previewed — its path drawn on the maps before it is executed —; null: none */
  preview(burns: Burn[] | null, note: string): void;
  /** the plan flown: set (replacing), executed, cleared; the current one as burns (s from now) */
  setPlan(burns: Burn[], note: string): string | null;
  execute(): string | null;
  clear(): void;
  plan(): { burns: Burn[]; note: string; executing: boolean } | null;
  /** the propellant: the Δv left [m/s] and the acceleration at full thrust [m/s²] */
  budget(): { dv: number; accel: number };
  /** landing: the body's sites, the chosen one, the entry flown (planned when engaged) */
  sites(): Site[];
  site(): Site | null;
  setSite(s: Site | null): void;
  /** a site as the LAND tab follows it: where it will be (the body turning it under the orbit), the
   *  craft's reach across its track (fc/land-ops.ts) */
  siteTrack(s: Site): SiteTrack | null;
  /** the MISSION tab: the destinations from here, a mission planned (previewed: its path on the maps),
   *  adopted into the plan */
  missionTargets(): {
    universe: "ours" | "gargantua" | null;
    here: string | null;
    list: { id: string; name: string; group: string; far: string }[];
  };
  missionPlan(spec: {
    target: string;
    arrival?: "orbit" | "flyby" | "freeReturn" | "halo" | "station";
    altKm?: number;
    retKm?: number;
    orbit?: boolean;
  }): Promise<
    | {
        ok: true;
        note: string;
        burns: Burn[];
        dvTotal: number;
        arrive: { body: string; t: number } | null;
        afterText: string;
        warn: string | null;
      }
    | { ok: false; note: string }
  >;
  missionCommit(): string | null;
  /** the current target (the map's, the analysis's) */
  target(): string;
  /** the autopilots — the hub's own buttons do the same: engaged (not toggled), their state (on, why
   *  not); the launch to orbit (its height, its inclination: the hub's TAKE OFF flies them too) */
  engage(a: "hover" | "circularize" | "approach" | "land" | "takeoff" | "entry", now?: boolean): string | null;
  disengage(): void;
  autoState(a: "hover" | "circularize" | "approach" | "land" | "takeoff" | "entry"): { on: boolean; why: string };
  launch(altKm: number | null, incDeg: number | null): string | null;
  launchGoal(): { altKm: number | null; incDeg: number | null };
  say(t: string): void;
}

/** An operation's sign by its name (the same operations about Gargantua, with their own help). */
const glyphOf = (title: string): Glyph | undefined =>
  (
    [
      ["Circularize", "circ"],
      ["Apoapsis", "ap"],
      ["Periapsis", "pe"],
      ["Hohmann transfer", "hohmann"],
      ["Inclination", "inc"],
      ["Resonant orbit", "res"],
    ] as const
  ).find(([k]) => t(k) === title)?.[1];

const AUTO_GLYPH: Record<string, Glyph> = {
  hover: "hold",
  circularize: "circ",
  approach: "target",
  land: "land",
  takeoff: "launch",
  entry: "land",
};

/** the panel's name: a spacecraft's computer, an aircraft's automatisms */
const titleOf = (air: boolean) => (air ? tr({ fr: "Automatismes", en: "Automatisms" }) : t("FLIGHT COMPUTER"));

/** The window's width under which the analysis starts folded [CSS px] (fc.css's own step). */
const NARROW = 1300;
/** The window's height under which no program opens by itself [CSS px]. */
const LOW = 800;

export type Tab = "orbit" | "target" | "land" | "mission";
const D = 180 / Math.PI;
export class FlightComputer {
  readonly root = h("div", "fc-root");
  private ops = h("div", "fc-panel fc-ops");
  private info = h("div", "fc-panel fc-info");
  private tab: Tab = "orbit";
  private tabs: Record<Tab, HTMLButtonElement> = {} as Record<Tab, HTMLButtonElement>;
  private body = h("div", "fc-body");
  private ctxLine = h("div", "fc-ctx");
  private title = h("span", "fc-title", t("FLIGHT COMPUTER"));
  private result = h("div", "fc-result");
  private pending: { r: OpResult; ctx: FcContext } | null = null;
  private infoEls: Record<string, HTMLElement> = {};
  private sel = 0;
  private shown = false;
  private lastInfo = 0;
  private sig = "";
  /** each panel folded or not, as it should be when the map opens */
  private folds: (() => void)[] = [];

  constructor(private host: FcHost) {
    // the operations
    const head = h("div", "fc-head");
    head.append(this.title, this.ctxLine);
    // (each panel folds to its edge — the map then takes the room; a click on the tab brings it back)
    const fold = (panel: HTMLElement, side: "l" | "r", label: string) => {
      const b = h("button", "fc-fold", side === "l" ? "‹" : "›");
      b.dataset.tip = tf("Fold the {0} panel to the edge (the map takes the room)", label);
      const tab = h("button", "fc-tab", label);
      const set = (off: boolean) => {
        panel.classList.toggle("min", off);
        this.root.closest(".fl-root")?.classList.toggle(`fc-${side}-off`, off);
      };
      tab.onclick = b.onclick = () => {
        const off = !panel.classList.contains("min");
        set(off);
        store.set(`kerr.fc-${side}`, off ? "0" : "1");
      };
      panel.append(b, tab);
      // (as left; never chosen, the analysis waits at its edge on a narrow window: the map keeps the room)
      this.folds.push(() => {
        const kept = store.get(`kerr.fc-${side}`);
        set(kept === null ? side === "r" && innerWidth <= NARROW : kept === "0");
      });
    };
    fold(this.ops, "l", t("FLIGHT COMPUTER"));
    fold(this.info, "r", t("ANALYSIS"));
    this.info.querySelector(".fc-fold")!.textContent = "›";
    const tb = h("div", "fc-tabs");
    for (const [id, label] of [
      ["orbit", t("ORBIT")],
      ["target", t("TARGET")],
      ["land", t("LAND")],
      ["mission", t("MISSION")],
    ] as [Tab, string][]) {
      const b = h("button", "", label);
      b.onclick = () => this.setTab(id);
      this.tabs[id] = b;
      tb.append(b);
    }
    this.ops.append(head, tb, this.body, this.result);
    // the analysis
    const sec = (title: string, id: string) => {
      const s = h("div", `fc-sec fc-sec-${id}`);
      s.append(h("div", "fc-sec-t", title));
      const b = h("div", "fc-sec-b");
      s.append(b);
      this.infoEls[id] = b;
      return s;
    };
    this.info.append(
      h("div", "fc-info-head", t("ANALYSIS")),
      sec("", "next"),
      sec(t("ORBIT"), "orbit"),
      sec(t("TARGET"), "target"),
      sec(tr({ fr: "Budget Δv", en: "Δv budget" }), "budget"),
      sec("PLAN", "plan"),
    );
    this.info.dataset.navZone = "analysis";
    this.root.append(this.ops, this.info);
    this.root.hidden = true;
    this.setTab("orbit");
  }

  /** The left panel (the tablet's — ui/tablet.ts — pages live in it). */
  get panel(): HTMLElement {
    return this.ops;
  }

  /** A tab brought up (the HUD's planner key: the MISSION tab). */
  openTab(t: Tab) {
    this.setTab(t);
  }

  /** Shown with the full-screen map. */
  show(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.root.hidden = !on;
    if (on) for (const f of this.folds) f();
    if (on) this.setTab(this.tab);
    else this.host.preview(null, "");
  }

  private setTab(t: Tab) {
    this.tab = t;
    for (const [k, b] of Object.entries(this.tabs)) b.classList.toggle("on", k === t);
    this.body.replaceChildren();
    this.result.replaceChildren();
    this.pending = null;
    this.landRefresh = null;
    this.host.preview(null, "");
    // (a craft of the air: its « orbit » was −9 867 m high about the Earth's centre, for a helicopter on its field — 29 Dec 2026)
    const shut = this.host.shut();
    this.info.hidden = !!shut;
    for (const b of Object.values(this.tabs)) b.disabled = !!shut;
    this.ops.classList.toggle("fc-air", !!shut);
    this.title.textContent = titleOf(!!shut);
    this.airRows = [];
    if (shut) {
      const L = this.host.air?.() ?? [];
      if (!L.length) {
        const no = h("div", "fc-empty", shut);
        no.dataset.testid = "fc-shut";
        this.body.append(no);
      }
      for (const p of L) this.airRow(p);
      return;
    }
    const k = this.host.kerr();
    if (k && t !== "land" && t !== "mission") return this.buildKerr(t);
    if (t === "orbit") this.buildOrbit();
    else if (t === "target") this.buildTarget();
    else if (t === "land") this.buildLand();
    else this.buildMission();
  }

  /** The autopilots' rows' buttons, kept up to date (engaged, why not) a few times a second. */
  private autoBtns: {
    a: "hover" | "circularize" | "approach" | "land" | "takeoff" | "entry";
    b: HTMLButtonElement;
    verb: string;
    row: HTMLElement;
  }[] = [];

  /**
   * An autopilot's row — the same as the hub's button: ENGAGE (the hub's lit button the same), its
   * state shown (ENGAGED — a click disengages), dimmed with the hub's reason when it cannot.
   */
  private autoOp(
    a: "hover" | "circularize" | "approach" | "land" | "takeoff" | "entry",
    title: string,
    help: string,
    fields: HTMLElement[] = [],
    go?: () => string | null,
    verb = t("ENGAGE"),
  ) {
    const b = h("button", "fc-go", verb);
    b.onclick = () => {
      const st = this.host.autoState(a);
      if (st.on) {
        this.host.disengage();
        return;
      }
      const e = go ? go() : this.host.engage(a);
      if (e) this.host.say(e);
    };
    const r = this.program(title, help, fields, b, AUTO_GLYPH[a] ?? "hold");
    r.classList.add("fc-auto");
    this.autoBtns.push({ a, b, verb, row: r });
  }

  /**
   * A program of the computer: a line — its sign, its name, its lamp — that opens on what it does, its settings, its key. One open at a
   * time: the whole list stays in view.
   */
  private program(title: string, help: string, fields: HTMLElement[], key: HTMLElement, glyph: Glyph) {
    const r = h("div", "fc-op");
    const head = h("button", "fc-op-t");
    const sign = h("i", "fc-op-g");
    sign.innerHTML = GLYPH[glyph];
    head.append(h("span", "", title), sign, h("b", "fc-lamp"));
    const inner = h("div", "fc-op-b");
    const f = h("div", "fc-op-f");
    f.append(...fields);
    inner.append(h("div", "fc-op-h", help), f, key);
    const show = (on: boolean) => {
      r.classList.toggle("open", on);
      head.setAttribute("aria-expanded", String(on));
    };
    head.onclick = () => {
      const on = !r.classList.contains("open");
      for (const x of this.body.querySelectorAll(".fc-op.open")) {
        x.classList.remove("open");
        x.querySelector(".fc-op-t")?.setAttribute("aria-expanded", "false");
      }
      show(on);
      this.opened[this.tab] = on ? title : "";
      if (on) r.scrollIntoView({ block: "nearest" });
    };
    r.append(head, inner);
    this.body.append(r);
    const was = this.opened[this.tab];
    // (nothing left open yet: the first one — none on a low window, where the list then holds whole and the map keeps the room)
    show(was === undefined ? innerHeight >= LOW && !this.body.querySelector(".fc-op.open") : was === title);
    return r;
  }
  /** the program left open in each tab */
  private opened: Partial<Record<Tab, string>> = {};

  /** A craft of the air's automatisms: their lines, their lamps and what they hold. */
  private airRows: { p: AirProgram; row: HTMLElement; b: HTMLButtonElement; fig: HTMLElement }[] = [];
  private airRow(p: AirProgram) {
    const b = h("button", "fc-go", p.verb);
    b.dataset.testid = `fc-air-${p.id}`;
    b.onclick = () => {
      const why = p.on() ? "" : p.why();
      const said = why || p.run();
      if (said) this.host.say(said);
      this.syncAir();
    };
    const row = this.program(p.title, p.help, p.fields?.() ?? [], b, p.glyph);
    row.classList.add("fc-auto");
    const fig = h("small", "fc-op-v");
    row.querySelector(".fc-op-t span")!.append(fig);
    this.airRows.push({ p, row, b, fig });
    this.syncAir();
  }
  private syncAir() {
    for (const { p, row, b, fig } of this.airRows) {
      const on = p.on(),
        why = on ? "" : p.why();
      row.classList.toggle("lit", on);
      row.classList.toggle("cannot", !!why);
      b.classList.toggle("fc-on", on);
      b.classList.toggle("fc-off", !!why);
      const say = on ? t("ENGAGED — DISENGAGE") : why || p.verb;
      if (b.textContent !== say) b.textContent = say;
      const f = p.figure?.() ?? "";
      if (fig.textContent !== f) fig.textContent = f;
    }
  }

  private syncAutos() {
    for (const { a, b, verb, row } of this.autoBtns) {
      if (!b.isConnected) continue;
      const st = this.host.autoState(a);
      row.classList.toggle("lit", st.on);
      row.classList.toggle("cannot", !st.on && !!st.why);
      const txt = st.on ? t("ENGAGED — DISENGAGE") : verb;
      if (b.textContent !== txt) b.textContent = txt;
      b.classList.toggle("fc-on", st.on);
      b.classList.toggle("fc-off", !st.on && !!st.why);
      if (st.why && !st.on) b.dataset.why = st.why;
      else delete b.dataset.why;
    }
    this.autoBtns = this.autoBtns.filter((x) => x.b.isConnected);
  }

  /** An operation's row: its title, help, fields, and the button that plans it. */
  private op(title: string, help: string, fields: HTMLElement[], plan: () => OpResult | string | null, verb = t("PLAN"), glyph?: Glyph) {
    const b = h("button", "fc-go", verb);
    const r = this.program(
      title,
      help,
      fields,
      b,
      glyph ?? glyphOf(title) ?? (this.tab === "mission" ? "mission" : this.tab === "land" ? "land" : "target"),
    );
    b.onclick = () => {
      // (the result under its operation, in view)
      r.after(this.result);
      const res = plan();
      if (typeof res === "string") this.host.say(res);
      else if (res) this.preview(res);
      this.result.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
  }

  private ctxOrSay(): { ctx: FcContext; R: number } | null {
    const c = this.host.context();
    if (!c) {
      this.host.say(t("The flight computer: near a body (in its sphere of influence)"));
      return null;
    }
    return { ctx: c.ctx, R: c.ctx.R };
  }

  /** The launch to orbit (the hub's TAKE OFF): its height and inclination fields. */
  private launchOp() {
    const g = this.host.launchGoal();
    const alt = numField(t("Orbit altitude"), g.altKm ?? 200, "km", 10, () => {}, { min: 0 });
    const inc = numField(t("Inclination"), g.incDeg ?? 0, "°", 1, () => {}, { min: 0, max: 180, digits: 1 });
    const east = h("label", "fc-check");
    const cb = h("input");
    cb.type = "checkbox";
    cb.checked = g.incDeg === null;
    east.append(cb, h("span", "", t("Due east (the ground's turn given)")));
    this.autoOp(
      "takeoff",
      t("Launch to orbit"),
      t("Straight up through the thick air, the gravity turn, then circular at the height — the hub's TAKE OFF flies the same"),
      [alt.el, inc.el, east],
      () => this.host.launch(alt.get(), cb.checked ? null : inc.get()),
      t("LAUNCH"),
    );
  }

  private buildOrbit() {
    const c = this.host.context();
    const R = c?.ctx.R ?? 6371e3;
    const el = c ? elements(c.ctx.mu, c.ctx.r, c.ctx.v, c.ctx.pole) : null;
    // (what serves now comes first: the launch, until the orbit clears the ground; then it closes the list)
    const up = !!el && el.rp > R;
    if (!up) this.launchOp();
    this.orbitOps(c, R, el);
    if (up) this.launchOp();
  }
  private orbitOps(c: ReturnType<FcHost["context"]>, R: number, el: ReturnType<typeof elements> | null) {
    const alt = (x: number) => Math.max((x - R) / 1e3, 0);
    let where: "ap" | "pe" | "now" = "ap";
    const seg = h("div", "fc-seg");
    for (const [w, l] of [
      ["ap", t("AT AP")],
      ["pe", t("AT PE")],
      ["now", t("NOW")],
    ] as ["ap" | "pe" | "now", string][]) {
      const b = h("button", w === where ? "on" : "", l);
      b.onclick = () => {
        where = w;
        for (const x of seg.children) x.classList.toggle("on", x === b);
      };
      seg.append(b);
    }
    this.op(
      t("Circularize"),
      t(
        "The speed made circular there, the flight path levelled — NOW: the autopilot, closed on the circular speed where the ship is (the hub's CIRC burns at the next apsis above the air)",
      ),
      [seg],
      () => {
        if (where === "now") {
          const e = this.host.engage("circularize", true);
          this.host.say(e ?? t("Circularize NOW: the autopilot closed on the circular speed where the ship is"));
          return null;
        }
        const x = this.ctxOrSay();
        return x && circularize(x.ctx, where);
      },
      undefined,
      "circ",
    );
    const ap = numField(t("Apoapsis"), el ? alt(el.ra === Infinity ? el.rp * 2 : el.ra) : 400, "km", 10, () => {}, { min: 0 });
    this.op(
      t("Apoapsis"),
      t("A burn at the periapsis (or now) raises or lowers the far side"),
      [ap.el],
      () => {
        const x = this.ctxOrSay();
        return x && setApoapsis(x.ctx, x.R + ap.get() * 1e3, "pe");
      },
      undefined,
      "ap",
    );
    const pe = numField(t("Periapsis"), el ? alt(el.rp) : 200, "km", 10, () => {}, { min: -100 });
    this.op(
      t("Periapsis"),
      t("A burn at the apoapsis (or now) raises or lowers the near side — below the air's top: an entry"),
      [pe.el],
      () => {
        const x = this.ctxOrSay();
        return x && setPeriapsis(x.ctx, x.R + pe.get() * 1e3, "ap");
      },
      undefined,
      "pe",
    );
    const ho = numField(t("Altitude"), el ? alt(el.a) * 2 : 1000, "km", 50, () => {}, { min: 0 });
    this.op(
      t("Hohmann transfer"),
      t("Two burns to a circular orbit: from one apsis, circularize at the other"),
      [ho.el],
      () => {
        const x = this.ctxOrSay();
        return x && hohmann(x.ctx, x.R + ho.get() * 1e3);
      },
      undefined,
      "hohmann",
    );
    const inc = numField(t("Inclination"), el ? el.i * D : 0, "°", 1, () => {}, { min: 0, max: 180, digits: 1 });
    this.op(
      t("Inclination"),
      t("The plane turned at the cheaper node (the farther, slower one)"),
      [inc.el],
      () => {
        const x = this.ctxOrSay();
        return x && setInclination(x.ctx, inc.get() / D);
      },
      undefined,
      "inc",
    );
    const rs = numField(t("Period ×"), 1.333, "", 0.25, () => {}, { min: 0.2, max: 20, digits: 3 });
    this.op(
      t("Resonant orbit"),
      t("The period a ratio of this one's — back here every few turns (a constellation's spacing)"),
      [rs.el],
      () => {
        const x = this.ctxOrSay();
        return x && resonant(x.ctx, rs.get());
      },
      undefined,
      "res",
    );
  }

  private buildTarget() {
    this.autoOp("approach", t("Approach the target"), t("Flies to the target and stops beside it, station-keeping — the hub's APPROACH"));
    this.autoOp("hover", t("Hold position"), t("Kills the speed relative to the body and holds the place — the hub's HOLD POS"));
    const c = this.host.context();
    const name = c?.targetName ?? null;
    if (!name || !c?.ctx.target) {
      this.body.append(h("div", "fc-empty", t("No target about this body — pick one (a click on the map: a craft, a moon, the station)")));
      return;
    }
    this.body.append(h("div", "fc-tgt", tf("Target: {0}", name)));
    this.op(t("Match planes"), t("At the next relative node, the orbit turned into the target's plane"), [], () => {
      const x = this.ctxOrSay();
      return x && matchPlanes(x.ctx);
    });
    this.op(
      t("Rendezvous"),
      t("The porkchop of departures × flight times (Lambert's arcs), the cheapest kept: a departure and the velocity matched on arrival"),
      [],
      () => {
        const x = this.ctxOrSay();
        return x && transfer(x.ctx, { rendezvous: true });
      },
    );
    this.op(t("Intercept"), t("The cheapest arc reaching the target (the departure alone — a flyby)"), [], () => {
      const x = this.ctxOrSay();
      return x && transfer(x.ctx, { rendezvous: false });
    });
    this.op(t("Match velocities"), t("At the closest approach, the craft's velocity made the target's"), [], () => {
      const x = this.ctxOrSay();
      return x && matchVelocities(x.ctx);
    });
    const ft = numField(t("Burn in"), 5, "min", 1, () => {}, { min: 0, digits: 1 });
    this.op(t("Fine-tune the approach"), t("A small burn bringing the closest approach nearest"), [ft.el], () => {
      const x = this.ctxOrSay();
      return x && fineTune(x.ctx, ft.get() * 60);
    });
  }

  /**
   * LAND: the world's sites, each with where the orbit leaves it — its next pass within the craft's
   * reach (when, how far across), or how far the closest one misses it —; the site chosen in detail
   * (its next passes, north- or southbound, in reach or not); the plane change that puts a pass over it
   * (previewed, then flown as a burn); the entry autopilot (deorbit, entry, landing) and the landing
   * where the craft is.
   */
  /** the LAND tab's passes redone in place (its sites' lines, the chosen one's card) */
  private landRefresh: (() => void) | null = null;
  private landAt = 0;

  private buildLand() {
    const sites = this.host.sites();
    const cur = this.host.site();
    if (!sites.length) {
      this.autoOp(
        "land",
        t("Land here"),
        t("Down where the ship is: the descent rate held, the sideways speed killed, the touchdown — the hub's LAND"),
      );
      this.body.append(
        h(
          "div",
          "fc-empty",
          t(
            "No landing site on this body for the guided entry — a world with ground and its sites (Earth, Mars, the Moon, Titan, Miller, Mann, Edmunds)",
          ),
        ),
      );
      return;
    }
    // each site's passes over the coming day of orbits (the body turning under the orbit) — redone every
    // two seconds while the tab is open (the countdowns, the orbit changed by a burn)
    const passesOf = () =>
      sites.map((st) => {
        const tr = this.host.siteTrack(st);
        const c = this.host.context();
        const passes = tr && c ? sitePasses(c.ctx, tr, { orbits: 16, perOrbit: 120 }) : [];
        return {
          st,
          tr,
          passes,
          first: tr ? firstReachable(passes, tr.reach) : null,
          closest: passes.length ? Math.min(...passes.map((p) => p.across)) : NaN,
        };
      });
    const info = passesOf();
    const way = info.find((x) => x.tr)?.tr;
    if (way)
      this.body.append(
        h(
          "div",
          "fc-tgt",
          way.lift
            ? tf("Reach across the track: {0} (the entry's lift) · passes over the next 16 orbits", km(way.reach))
            : tf("Reach across the track: {0} (the engines, no air here) · passes over the next 16 orbits", km(way.reach)),
        ),
      );
    const status = (x: (typeof info)[number]) =>
      !x.passes.length
        ? `<i class="fc-dim">${t("no orbit to pass over it")}</i>`
        : x.first
          ? `<i class="fc-okc">${tf("▸ pass in {0} · {1} off", dur(x.first.t), km(x.first.across))}</i>`
          : `<i class="fc-warnc">${tf("out of reach · closest {0}", km(x.closest))}</i>`;
    const nearest = (inf: typeof info) => {
      const soonest = inf.filter((x) => x.first).sort((a, b) => a.first!.t - b.first!.t)[0];
      return soonest
        ? tf("the site the orbit passes nearest — now {0}", siteName(soonest.st).split(",")[0]!)
        : t("the site the orbit passes nearest");
    };
    const list = h("div", "fc-sites");
    const auto = h("button", "fc-site" + (!cur ? " on" : ""));
    auto.innerHTML = `<b>${t("Nearest")}</b><small>${nearest(info)}</small>`;
    auto.onclick = () => {
      this.host.setSite(null);
      this.setTab("land");
    };
    list.append(auto);
    const lines: HTMLElement[] = [];
    for (const x of info) {
      const s = x.st;
      const b = h("button", "fc-site" + (cur && cur.name === s.name ? " on" : ""));
      b.innerHTML = `<b>${siteName(s)}</b><small>${Math.abs(s.lat).toFixed(2)}° ${s.lat >= 0 ? "N" : "S"} · ${Math.abs(s.lon).toFixed(2)}° ${s.lon >= 0 ? "E" : "W"}${s.runway ? ` · ${tf("runway {0}", String(Math.round((s.rwy ?? 0) / 10) % 36 || 36).padStart(2, "0"))}` : ""}</small><small>${status(x)}</small>`;
      lines.push(b.lastElementChild as HTMLElement);
      b.onclick = () => {
        this.host.setSite(s);
        this.setTab("land");
      };
      list.append(b);
    }
    this.body.append(list);
    // the site chosen: its next passes; the plane change over it
    const sel = cur ? info.find((x) => x.st.name === cur.name) : null;
    if (sel && sel.tr) {
      const card = h("div", "fc-card");
      card.append(h("div", "fc-card-t", tf("{0} — the next passes", siteName(sel.st).split(",")[0]!)));
      const tab = h("table", "fc-burns");
      const none = h("div", "fc-after", t("No pass: the craft is not on a closed orbit about this world"));
      const table = (x: (typeof info)[number]) => {
        const rows = x.passes.slice(0, 5);
        tab.innerHTML =
          `<tr><th>${t("in")}</th><th>${t("across")}</th><th>${t("going")}</th><th></th></tr>` +
          rows
            .map(
              (p: Pass) =>
                `<tr><td>${dur(p.t)}</td><td>${km(p.across)}</td><td>${p.north ? t("north") : t("south")}</td><td>${p.across <= x.tr!.reach ? `<b class="fc-okc">${t("in reach")}</b>` : `<span class="fc-warnc">${t("out")}</span>`}</td></tr>`,
            )
            .join("");
        none.hidden = rows.length > 0;
      };
      table(sel);
      card.append(tab, none);
      this.body.append(card);
      this.landRefresh = () => {
        const inf = passesOf();
        auto.lastElementChild!.textContent = nearest(inf);
        inf.forEach((x, i) => (lines[i]!.innerHTML = status(x)));
        const y = inf.find((x) => x.st.name === sel.st.name);
        if (y && y.tr) table(y);
      };
      this.op(
        t("Align the orbit over the site"),
        tf(
          "A plane change that puts a pass right over {0} within a day — the burn's point along the next orbit and the arrival chosen for the least Δv (v Δi, the velocity turned); then the entry finds that pass",
          siteName(sel.st).split(",")[0]!,
        ),
        [],
        () => {
          const c = this.host.context();
          if (!c) return t("The flight computer: near a body (in its sphere of influence)");
          // (the lead: a minute to turn, and half of a plane change's burn — a few km/s — before its centre)
          const a = this.host.budget().accel;
          return alignOverSite(c.ctx, sel.tr!, { orbits: 16, lead: 90 + (a > 0 ? Math.min(1500 / a, 1800) : 120) });
        },
      );
    } else {
      this.body.append(h("div", "fc-empty", t("Choose a site above: its passes, and the plane change that puts one over it")));
      this.landRefresh = () => {
        const inf = passesOf();
        auto.lastElementChild!.textContent = nearest(inf);
        inf.forEach((x, i) => (lines[i]!.innerHTML = status(x)));
      };
    }
    this.autoOp(
      "entry",
      t("Deorbit, entry & landing"),
      t(
        "From orbit: the burn timed and sized for the site (its pass with the least crossrange), the guided entry — the angle of attack held, the bank flown — then the glide and the landing (the Ranger), or the engines' (the Lander) — the hub's ENTRY",
      ),
    );
    this.autoOp(
      "land",
      t("Land here"),
      t("Down where the ship is: the descent rate held, the sideways speed killed, the touchdown — the hub's LAND"),
    );
  }

  /** The mission's choices, kept from one opening to the next. */
  private mis = {
    target: "",
    arrival: "orbit" as "orbit" | "flyby" | "freeReturn" | "halo" | "station",
    altKm: 200,
    haloKm: 260_000,
    /** the Lagrange point haloKm was set for (its default put back when another is chosen) */
    haloFor: "",
    retKm: 200,
    orbit: true,
  };

  /**
   * MISSION: to another body — the destinations from here (grouped, how far), the arrival (an orbit, a
   * flyby, a free return; about Gargantua's worlds: in orbit or beside), PLAN: the mission computed,
   * its path previewed on the maps, its burns and arrival in the card; EXECUTE / TO THE PLAN adopt it.
   */
  private buildMission() {
    const T = this.host.missionTargets();
    if (!T.universe || !T.list.length) {
      this.body.append(h("div", "fc-empty", t("Missions: from an orbit in our solar system, or about Gargantua")));
      return;
    }
    const M = this.mis;
    const ids = T.list.map((x) => x.id);
    if (!ids.includes(M.target) || M.target === T.here) {
      const tg = this.host.target();
      M.target =
        ids.includes(tg) && tg !== T.here
          ? tg
          : (T.list.find((x) => x.id !== T.here && x.group !== t("Planets"))?.id ?? T.list.find((x) => x.id !== T.here)!.id);
    }
    this.body.append(
      h(
        "div",
        "fc-tgt",
        tf(
          "From: {0}",
          T.here
            ? (T.list.find((x) => x.id === T.here)?.name ?? t(BODY_NAMES[T.here as keyof typeof BODY_NAMES] ?? "Sun"))
            : T.universe === "ours"
              ? t("our solar system")
              : t("Gargantua's orbit"),
        ),
      ),
    );
    // the destinations
    const list = h("div", "fc-dests");
    let group = "";
    for (const d of T.list) {
      if (d.group !== group) {
        group = d.group;
        list.append(h("div", "fc-dest-g", group));
      }
      const b = h("button", "fc-dest" + (d.id === M.target ? " on" : "") + (d.id === T.here ? " here" : ""));
      b.innerHTML = `<b>${d.name}</b><small>${d.id === T.here ? t("here") : d.far}</small>`;
      b.disabled = d.id === T.here;
      b.onclick = () => {
        M.target = d.id;
        this.setTab("mission");
      };
      list.append(b);
    }
    this.body.append(list);
    requestAnimationFrame(() => list.querySelector(".fc-dest.on")?.scrollIntoView({ block: "nearest" }));
    // the arrival
    const dest = T.list.find((x) => x.id === M.target)!;
    const craft = dest.id === "iss" || (VESSEL_IDS as string[]).includes(dest.id);
    const isLag = isLagrangeId(dest.id);
    const probe = isProbe(dest.id) ? PROBES[dest.id] : null;
    const fields: HTMLElement[] = [];
    let help = "";
    if (T.universe === "ours" && isLag) {
      if (M.arrival !== "halo" && M.arrival !== "station" && M.arrival !== "flyby") M.arrival = "halo";
      const defAzKm = Math.round(defaultHaloAzM(dest.id) / 1e3);
      // (the point's default when the destination changes — the pilot's own kept across this tab's redraws)
      if (M.haloFor !== dest.id) {
        M.haloFor = dest.id;
        M.haloKm = defAzKm;
      }
      // the amplitudes its orbits can take (Richardson's range about L1–L3, the linear loops' about L4/L5)
      const azR = haloAzRangeM(dest.id);
      const azMinKm = azR ? Math.ceil(azR.minM / 1e3) : 1000;
      const azMaxKm = azR ? Math.floor(azR.maxM / 1e3) : Number.POSITIVE_INFINITY;
      M.haloKm = Math.min(Math.max(M.haloKm, azMinKm), azMaxKm);
      const seg = h("div", "fc-seg");
      for (const [w, l] of [
        ["halo", t("HALO (JWST)")],
        ["station", t("LIBRATION")],
        ["flyby", t("FLYBY")],
      ] as [typeof M.arrival, string][]) {
        const b = h("button", w === M.arrival ? "on" : "", l);
        b.onclick = () => {
          M.arrival = w;
          this.setTab("mission");
        };
        seg.append(b);
      }
      fields.push(seg);
      if (M.arrival === "halo")
        fields.push(
          numField(t("Halo A_z"), M.haloKm, "km", Math.max(1000, Math.round(defAzKm / 10)), (v) => (M.haloKm = v), {
            min: azMinKm,
            max: azMaxKm,
            clamped: (asked, kept) =>
              tf(
                "A_z {0} km is outside this point's orbits ({1}–{2} km): {3} km kept",
                Math.round(asked).toLocaleString(numLocale()),
                azMinKm.toLocaleString(numLocale()),
                azMaxKm.toLocaleString(numLocale()),
                Math.round(kept).toLocaleString(numLocale()),
              ),
          }).el,
        );
      const st = lagrangeStability(dest.id, 0);
      help = st
        ? tf("{0} — N-body transfer & insertion burn, then Halo orbit autopilot / station-keeping", lagrangeStabilityText(st))
        : t("N-body transfer & insertion burn into a 3D Halo orbit (JWST-style) or libration point hold");
    } else if (T.universe === "ours" && probe) {
      help = tf(
        "N-body transfer from orbit to {0} on its Halo orbit about {1} (200 m standoff, then station-keeping)",
        probe.name,
        t(probe.place),
      );
    } else if (T.universe === "ours" && !craft && dest.id !== "wormhole") {
      if (M.arrival === "halo" || M.arrival === "station") M.arrival = "orbit";
      const seg = h("div", "fc-seg");
      for (const [w, l] of [
        ["orbit", t("ORBIT")],
        ["flyby", t("FLYBY")],
        ["freeReturn", t("FREE RETURN")],
      ] as [typeof M.arrival, string][]) {
        const b = h("button", w === M.arrival ? "on" : "", l);
        b.onclick = () => {
          M.arrival = w;
          this.setTab("mission");
        };
        seg.append(b);
      }
      fields.push(
        seg,
        numField(M.arrival === "orbit" ? t("Orbit altitude") : t("Closest approach"), M.altKm, "km", 50, (v) => (M.altKm = v), { min: 10 })
          .el,
      );
      if (M.arrival === "freeReturn") fields.push(numField(t("Back home at"), M.retKm, "km", 50, (v) => (M.retKm = v), { min: 10 }).el);
      help = t(
        "Patched conics aimed with the n-body predictor — the departure in its window, mid-course corrections, the capture; the B-plane aimed at the height asked",
      );
    } else if (craft)
      help = t("A rendezvous 200 m off its free docking port — departure, two corrections, arrival — then the docking autopilot");
    else if (dest.id === "wormhole")
      help =
        T.universe === "ours"
          ? t("Into our mouth: the throat crossed to Gargantua's side")
          : t("A 3-D burn aimed by Newton's method at the mouth's centre");
    else {
      const seg = h("div", "fc-seg");
      for (const [w, l] of [
        [true, t("IN ORBIT")],
        [false, t("BESIDE IT")],
      ] as [boolean, string][]) {
        const b = h("button", w === M.orbit ? "on" : "", l);
        b.onclick = () => {
          M.orbit = w;
          this.setTab("mission");
        };
        seg.append(b);
      }
      fields.push(seg);
      help = t(
        "On Kerr's geodesics: the apsis burn timed for the world to be there, a velocity match at the closest approach — then in orbit about it, or station-keeping beside it",
      );
    }
    this.op(tf("To {0}", dest.name), help, fields, () => {
      this.result.replaceChildren(h("div", "fc-busy", tf("Planning the mission to {0}… (the n-body paths aimed)", dest.name)));
      void this.host
        .missionPlan({
          target: M.target,
          arrival: probe ? "station" : M.arrival,
          altKm: isLag ? M.haloKm : M.altKm,
          retKm: M.retKm,
          orbit: M.orbit,
        })
        .then((r) => {
          if (this.tab !== "mission") return;
          if (!r.ok) {
            if (r.note) this.preview({ ok: false, note: r.note, burns: [], dvTotal: 0 });
            else this.result.replaceChildren();
            return;
          }
          this.preview({ ok: true, note: r.note, burns: r.burns, dvTotal: r.dvTotal, afterText: r.afterText, warn: r.warn, mission: true });
        });
      return null;
    });
  }

  /** About Gargantua itself: the orbital operations on the Kerr geodesics (fc/kerr-ops.ts), the
   *  rendezvous and the wormhole by Gargantua's own planners. */
  private buildKerr(which: Tab) {
    const k = this.host.kerr()!;
    const I = this.host.kerrInfo();
    const o = I?.o;
    // (the Crew engine's own way: no screen planned it until 29 Dec 2026, the wheel's Transfer answering « nothing planned »)
    const low = (kind: "circular" | "target" | "wormhole", r?: () => number) => () => {
      const p = this.host.kerrPlan(kind, r?.());
      const card = h("div", p.ok ? "fc-card" : "fc-err");
      card.dataset.testid = "fc-transfer";
      card.append(h("div", "fc-card-t", p.note));
      if (p.ok) {
        const go = h("button", "fc-go", t("FLY THE TRANSFER"));
        go.onclick = () => this.host.flyTransfer();
        card.append(go);
      }
      this.result.replaceChildren(card);
      return null;
    };
    if (which === "orbit" && this.host.lowThrust()) {
      const to = numField(t("Radius"), Math.round(k.r * 1.5), "M", 1, () => {}, { min: 2, digits: 1 });
      this.op(
        t("Low-thrust transfer: a circle"),
        t("The Crew engine's: a spiral of days to this radius, circular on arrival — flown by the Transfer autopilot"),
        [to.el],
        low("circular", to.get),
      );
    }
    if (which === "target" && this.host.lowThrust()) {
      this.op(
        t("Low-thrust transfer: the target"),
        t("The Crew engine's: the spiral out, the way to the target, then beside it — flown by the Transfer autopilot"),
        [],
        low("target"),
      );
      this.op(
        t("Low-thrust transfer: the wormhole"),
        t("The Crew engine's: the spiral out, then the way to the mouth — flown by the Transfer autopilot"),
        [],
        low("wormhole"),
      );
    }
    if (which === "orbit") {
      if (I) {
        const iscoR = isco(o!.prograde ? Math.abs(I.a) : -Math.abs(I.a));
        this.body.append(
          h(
            "div",
            "fc-tgt",
            tf(
              "1 M = {0} · {1} s — horizon {2} M, ISCO {3} M ({4})",
              km(I.Mm),
              I.Msec.toFixed(0),
              horizon(I.a).toFixed(2),
              iscoR.toFixed(2),
              o!.prograde ? t("prograde") : t("retrograde"),
            ),
          ),
        );
      }
      let where: "ap" | "pe" | "now" = "ap";
      const seg = h("div", "fc-seg");
      for (const [w, l] of [
        ["ap", t("AT AP")],
        ["pe", t("AT PE")],
        ["now", t("NOW")],
      ] as ["ap" | "pe" | "now", string][]) {
        const b = h("button", w === where ? "on" : "", l);
        b.onclick = () => {
          where = w;
          for (const x of seg.children) x.classList.toggle("on", x === b);
        };
        seg.append(b);
      }
      this.op(
        t("Circularize"),
        t(
          "The velocity made the circular orbit's there — tangential, the speed whose free fall has no radial pull (not Kepler's: the hole's own) — NOW: the autopilot (the hub's CIRC)",
        ),
        [seg],
        () => {
          if (where === "now") {
            const e = this.host.engage("circularize");
            this.host.say(e ?? t("Circularize: the autopilot (the hub's CIRC)"));
            return null;
          }
          return this.host.kerrOp("circ", where);
        },
      );
      const fin = (x: number) => (Number.isFinite(x) ? x : 0);
      const ap = numField(t("Apoapsis"), Math.round(fin(o?.ra ?? k.r) * 1.5), "M", 1, () => {}, { min: 2, digits: 1 });
      this.op(t("Apoapsis"), t("A burn at the periapsis: the far side put there — found on the real path (it precesses)"), [ap.el], () =>
        this.host.kerrOp("ap", ap.get()),
      );
      const pe = numField(t("Periapsis"), Math.round(fin(o?.rp ?? k.r) * 0.8), "M", 1, () => {}, { min: 0.5, digits: 1 });
      this.op(t("Periapsis"), t("A burn at the apoapsis: the near side put there — inside the horizon, a plunge"), [pe.el], () =>
        this.host.kerrOp("pe", pe.get()),
      );
      const ho = numField(t("Radius"), Math.round(k.r * 2), "M", 1, () => {}, { min: 2, digits: 1 });
      this.op(
        t("Hohmann transfer"),
        t("From the periapsis (to rise) or the apoapsis (to fall), the far apsis there, circularized on arrival — not below the ISCO"),
        [ho.el],
        () => this.host.kerrOp("hohmann", ho.get()),
      );
      const inc = numField(t("Inclination"), o ? (o.inc * 180) / Math.PI : 0, "°", 1, () => {}, { min: 0, max: 180, digits: 1 });
      this.op(
        t("Inclination"),
        t("To the equator — the disk's, the worlds' — turned at the cheaper crossing of the new plane (0°: into the disk)"),
        [inc.el],
        () => this.host.kerrOp("inc", inc.get()),
      );
      const rs = numField(t("Period ×"), 1.5, "", 0.25, () => {}, { min: 0.2, max: 20, digits: 3 });
      this.op(
        t("Resonant orbit"),
        t("The period a ratio of this one's — back where it is every few turns — on the geodesic's own clock"),
        [rs.el],
        () => this.host.kerrOp("res", rs.get()),
      );
    } else if (which === "target") {
      this.autoOp("approach", t("Approach the target"), t("Flies to the target and stops beside it, station-keeping — the hub's APPROACH"));
      this.autoOp("hover", t("Hold position"), t("Kills the speed relative to the hole's frame and holds the place — the hub's HOLD POS"));
      this.body.append(
        h("div", "fc-tgt", tf("Target: {0}", k.target ? (BODY_NAMES[k.target as keyof typeof BODY_NAMES] ?? k.target) : "—")),
      );
      this.op(t("Match planes"), t("The orbit turned into the target's plane (a world's, the companion's) where it crosses it"), [], () =>
        this.host.kerrOp("plane"),
      );
      // (a rendezvous, the wormhole: the MISSION tab's planner — previewed before it is flown)
      const mission = (target: string, orbit: boolean) => () => {
        this.result.replaceChildren(h("div", "fc-busy", t("Planning on the geodesics…")));
        void this.host.missionPlan({ target, orbit }).then((r) => {
          if (this.tab !== "target") return;
          if (!r.ok) return r.note ? this.preview({ ok: false, note: r.note, burns: [], dvTotal: 0 }) : this.result.replaceChildren();
          this.preview({ ok: true, note: r.note, burns: r.burns, dvTotal: r.dvTotal, afterText: r.afterText, warn: r.warn, mission: true });
        });
        return null;
      };
      const tg = k.target && k.target !== "hole" && k.target !== "barycentre" && k.target !== "wormhole" ? k.target : null;
      if (tg) {
        this.op(
          t("Orbit the target"),
          t("The apsis burn timed for it to be there, a velocity match at the closest approach, then in orbit about it"),
          [],
          mission(tg, true),
        );
        this.op(t("Rendezvous"), t("The same, then beside it, station-keeping"), [], mission(tg, false));
      }
      this.op(t("The wormhole"), t("A 3-D burn aimed by Newton's method at the mouth's centre"), [], mission("wormhole", false));
    } else this.body.append(h("div", "fc-empty", t("About Gargantua: ORBIT and TARGET (Kerr's geodesics)")));
  }

  /** A planned operation, before it is flown: its burns, the orbit after, the budget; its porkchop. */
  private preview(r: OpResult) {
    this.pending = null;
    this.result.replaceChildren();
    if (!r.ok) {
      this.host.preview(null, "");
      this.result.append(h("div", "fc-err", r.note));
      return;
    }
    // (its path on the maps at once — the operation previewed, not yet the plan; a mission: its own,
    // already there)
    if (!r.mission) this.host.preview(r.burns, r.note);
    const c = this.host.context();
    const B = this.host.budget();
    const card = h("div", "fc-card");
    card.append(h("div", "fc-card-t", r.note));
    // (about the hole the burns are fractions of c: their parts in km/s)
    const big = r.burns.some((b) => len(b.dv) >= 1e5);
    // (the normal and radial parts only when a burn has them)
    const top = Math.max(...r.burns.map((b) => len(b.dv)), 1e-9);
    const shown = ["PRO", "NRM", "RAD"]
      .map((x, k) => [x, k] as const)
      .filter(([, k]) => !k || r.burns.some((b) => Math.abs(b.dv[k]!) >= 0.02 * top));
    // (its name, its time, its size; its parts under it for the burns that count: seven columns ran out of the panel's 330 px, the size and
    // the length of each burn out of sight, 29 Dec 2026)
    const list = h("div", "fc-burnlist");
    const parts = (b: Burn) =>
      `<p>${shown.map(([x, k]) => `<span><i>${x}</i> ${part(b.dv[k]!, big)}</span>`).join("")}` +
      `${B.accel > 0 ? `<span><i>${t("BURN")}</i> ${dur(len(b.dv) / B.accel)}</span>` : ""}</p>`;
    list.innerHTML = r.burns
      .map(
        (b, i) =>
          `<div><span>◆${i + 1} ${b.label}</span><small>${dur(b.t)}</small><b>${big ? `${part(len(b.dv), true)} km/s` : ms(len(b.dv))}</b></div>` +
          `${len(b.dv) >= 0.02 * top ? parts(b) : ""}`,
      )
      .join("");
    // (its burns along the time, each as tall as it is strong)
    if (r.burns.length > 1) {
      const end = Math.max(...r.burns.map((q) => q.t), 1);
      const line = h("div", "fc-line");
      r.burns.forEach((q, i) => {
        const e = h("i");
        e.style.left = `${(100 * Math.max(q.t, 0)) / end}%`;
        e.style.height = `${Math.round(5 + 15 * Math.sqrt(len(q.dv) / top))}px`;
        e.dataset.n = String(i + 1);
        line.append(e);
      });
      card.append(line);
    }
    card.append(list);
    const a = r.after;
    if (a && c) {
      const R = c.ctx.R;
      card.append(
        h(
          "div",
          "fc-after",
          tf("After: Pe {0} · Ap {1} · i {2}° · e {3} · T {4}", km(a.rp - R), km(a.ra - R), (a.i * D).toFixed(2), a.e.toFixed(4), dur(a.T)),
        ),
      );
    } else if (r.afterText) card.append(h("div", "fc-after", r.afterText));
    if (r.warn) {
      const w = h("div", "fc-after fc-warnc", `⚠ ${r.warn}`);
      w.dataset.testid = "fc-warn";
      card.append(w);
    }
    const ok = r.dvTotal <= B.dv;
    const bar = h("div", "fc-budget");
    bar.innerHTML = `<i><b style="width:${Number.isFinite(B.dv) ? Math.min(100, (r.dvTotal / Math.max(B.dv, 1e-9)) * 100) : 0}%" class="${ok ? "" : "hot"}"></b></i><span>${Number.isFinite(B.dv) ? tf("{0} of {1} left", ms(r.dvTotal), ms(B.dv)) : tf("{0} · no propellant gauge", ms(r.dvTotal))}</span>`;
    card.append(bar);
    if (r.grid) card.append(this.porkchop(r.grid));
    const row = h("div", "fc-row");
    const fly = h("button", "fc-go fc-exec", t("EXECUTE"));
    const adopt = () => (r.mission ? this.host.missionCommit() : this.host.setPlan(r.burns, r.note));
    fly.onclick = () => {
      const e = adopt() ?? this.host.execute();
      this.host.say(e ?? tf("Executing: {0}", r.note));
    };
    const set = h("button", "fc-go", t("TO THE PLAN"));
    set.onclick = () => this.host.say(adopt() ?? tf("Planned: {0} — the map shows it (EXECUTE, or edit the burns)", r.note));
    const no = h("button", "fc-go fc-no", t("DISCARD"));
    no.onclick = () => {
      this.result.replaceChildren();
      this.host.preview(null, "");
    };
    row.append(fly, set, no);
    card.append(row);
    this.result.append(card);
    this.pending = c ? { r, ctx: c.ctx } : null;
  }

  /** The porkchop: Δv over departure × flight time (log colour), the best marked; a click there plans it. */
  private porkchop(g: Porkchop) {
    const W = 300,
      H = 170;
    const cv = h("canvas", "fc-pork");
    const dpr = devicePixelRatio;
    cv.width = W * dpr;
    cv.height = H * dpr;
    cv.style.width = `${W}px`;
    cv.style.height = `${H}px`;
    const ctx = cv.getContext("2d")!;
    ctx.scale(dpr, dpr);
    const nD = g.dep.length,
      nT = g.tof.length;
    const vals = g.dv.flat().filter(Number.isFinite);
    const lo = Math.log(Math.min(...vals)),
      hi = Math.log(Math.min(Math.max(...vals), Math.min(...vals) * 8));
    const L = 34,
      B = 18;
    const cw = (W - L) / nD,
      ch = (H - B) / nT;
    for (let i = 0; i < nD; i++)
      for (let j = 0; j < nT; j++) {
        const v = g.dv[i]![j]!;
        const x = Number.isFinite(v) ? Math.min(Math.max((Math.log(v) - lo) / (hi - lo), 0), 1) : 1;
        // (cool to hot: the cheap blue-white, the dear dark red)
        const r = Math.round(255 * Math.min(1, 0.15 + 1.6 * x)),
          gg = Math.round(255 * Math.max(0, 0.9 - 1.1 * x) ** 0.8),
          b = Math.round(255 * Math.max(0, 1 - 1.8 * x));
        ctx.fillStyle = Number.isFinite(v) ? `rgb(${r},${gg},${b})` : "#111";
        ctx.fillRect(L + i * cw, (nT - 1 - j) * ch, cw + 0.6, ch + 0.6);
      }
    const bx = L + (g.best.i + 0.5) * cw,
      by = (nT - 1 - g.best.j + 0.5) * ch;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(bx, by, 5, 0, 2 * Math.PI);
    ctx.moveTo(bx - 9, by);
    ctx.lineTo(bx + 9, by);
    ctx.moveTo(bx, by - 9);
    ctx.lineTo(bx, by + 9);
    ctx.stroke();
    ctx.fillStyle = "rgba(205,220,240,0.85)";
    ctx.font = "10px JetBrains Mono, monospace";
    ctx.fillText(t("departure →"), L + 4, H - 5);
    ctx.save();
    ctx.translate(11, H - B - 4);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(t("flight →"), 0, 0);
    ctx.restore();
    ctx.fillText(`${dur(g.dep[nD - 1]!)}`, W - 52, H - 5);
    const wrap = h("div", "fc-porkw");
    wrap.append(h("div", "fc-pork-t", tf("PORKCHOP · best {0} — click a cell to fly it", ms(g.dv[g.best.i]![g.best.j]!))), cv);
    cv.onclick = (e) => {
      const rc = cv.getBoundingClientRect();
      const i = Math.floor((e.clientX - rc.left - L) / cw),
        j = nT - 1 - Math.floor((e.clientY - rc.top) / ch);
      if (i < 0 || i >= nD || j < 0 || j >= nT || !this.pending) return;
      const x = this.pending.ctx;
      const res = transferAt(x, g.dep[i]!, g.tof[j]!, this.pending.r.burns.length > 1);
      if (res) this.preview({ ...res, grid: { ...g, best: { i, j } } });
    };
    return wrap;
  }

  /** Each frame: the analysis (a few times a second). */
  update() {
    if (!this.shown) return;
    const now = performance.now();
    if (now - this.lastInfo < 250) return;
    this.lastInfo = now;
    const shut = this.host.shut();
    if (shut) {
      if (this.sig !== shut) (this.sig = shut), this.setTab(this.tab);
      this.ctxLine.textContent = "";
      this.syncAir();
      return;
    }
    this.syncAutos();
    const c = this.host.context();
    const k = this.host.kerr();
    const sig = `${c?.body}|${c?.targetName}|${!!k}`;
    if (sig !== this.sig) {
      this.sig = sig;
      this.setTab(this.tab);
    }
    if (this.tab === "land" && this.landRefresh && now - this.landAt > 2000) {
      this.landAt = now;
      this.landRefresh();
    }
    this.ctxLine.textContent = c
      ? `${c.bodyName}${c.targetName ? ` · ${tf("target {0}", c.targetName)}` : ""}`
      : k
        ? t("Gargantua · Kerr geodesics")
        : t("far from any body");
    const E = this.infoEls;
    if (c) {
      const x = c.ctx;
      const el = elements(x.mu, x.r, x.v, x.pole);
      const R = x.R;
      const nd = nodesAgainst(el, x.pole ?? [0, 0, 1]);
      const tT = x.target ? elements(x.mu, x.target.r, x.target.v, x.pole) : null;
      const P = this.host.plan();
      if (this.gauges.has("kerr")) this.dropInstruments();
      const O = this.instrument(E.orbit!, "orbit");
      const after = this.result.isConnected && this.result.childElementCount ? (this.pending?.r.after ?? null) : null;
      drawOrbit(O.cv, O.w, 214, {
        el,
        r: x.r,
        v: x.v,
        R,
        name: c.bodyName,
        target: x.target && tT ? { name: c.targetName ?? "", r: x.target.r, el: tT } : null,
        after,
        burns: (P?.burns ?? []).filter((q) => q.t > 0 && q.t < 5 * el.T).map((q) => propagate(x.mu, x.r, x.v, q.t).r),
        km,
      });
      const then = (v: number, was: number) => (Math.abs(v - was) > 50 ? `→ ${km(v - R)}` : "");
      O.set("ap", km(el.ra - R), `T− ${dur(el.e < 1 ? timeTo(el, Math.PI) : Infinity)}`, after ? then(after.ra, el.ra) : "");
      O.set("pe", km(el.rp - R), `T− ${dur(timeTo(el, 0))}`, after ? then(after.rp, el.rp) : "");
      // what comes next: the plan's first burn, else the apsis ahead
      const N = this.instrument(E.next!, "next");
      const b0 = (P?.burns ?? []).find((q) => q.t > 0);
      const tP = timeTo(el, 0),
        tA = el.e < 1 ? timeTo(el, Math.PI) : Infinity;
      const isPe = tP < tA;
      const left = b0 ? b0.t : Math.min(tP, tA);
      drawClock(N.cv, 46, left, b0 ? Math.max(el.T, b0.t) : el.T / 2, !!b0);
      N.set(
        "next",
        `T− ${dur(left)}`,
        b0 ? `${P!.executing ? `${t("EXECUTING")} · ` : ""}${b0.label} · ${ms(len(b0.dv))}` : isPe ? t("Periapsis") : t("Apoapsis"),
      );
      O.set("alt", km(len(x.r) - R));
      O.set("spd", ms(len(x.v)));
      O.set("T", dur(el.T));
      O.set("i", `${(el.i * D).toFixed(2)}°`);
      O.more([
        ["a · e", `${km(el.a)} · ${el.e.toFixed(5)}`],
        [t("Node · periapsis"), `${(el.raan * D).toFixed(2)}° · ${(el.argp * D).toFixed(2)}°`],
        [t("True anomaly"), `${(el.nu * D).toFixed(2)}°`],
        [t("Equator AN · DN"), nd ? `T− ${dur(timeTo(el, nd.an))} · ${dur(timeTo(el, nd.dn))}` : "—"],
      ]);
      const rel = x.target ? relation(x) : null;
      if (rel) {
        const G = this.instrument(E.target!, "target");
        drawPhase(G.cv, 92, rel.phase, rel.phaseWant);
        G.set("name", c.targetName ?? "", km(rel.distance));
        G.set("win", `T− ${dur(rel.window)}`);
        G.set("ca", km(rel.ca.dist), `T− ${dur(rel.ca.t)}`);
        G.more([
          [t("Relative speed"), ms(rel.vRel)],
          [t("Rel. inclination"), `${(rel.relInc * D).toFixed(3)}°`],
          [t("To AN · DN"), `${dur(rel.toAN)} · ${dur(rel.toDN)}`],
          [t("Phase angle"), tf("{0}° (Hohmann: {1}°)", (rel.phase * D).toFixed(1), (rel.phaseWant * D).toFixed(1))],
          [t("Synodic period"), dur(rel.synodic)],
        ]);
      } else this.plain(E.target!, c.targetName ? tf("{0}: not about {1}", c.targetName, c.bodyName) : t("No target"));
    } else if (k && this.host.kerrInfo()) {
      // about the hole: the orbit as its geodesic has it
      const I = this.host.kerrInfo()!;
      const o = I.o;
      const tm = (t: number) => (Number.isFinite(t) ? `T− ${dur((t - I.t) * I.Msec)}` : "—");
      if (this.gauges.has("orbit")) this.dropInstruments();
      const O = this.instrument(E.orbit!, "kerr");
      const co = isco(o.prograde ? Math.abs(I.a) : -Math.abs(I.a)),
        rh = horizon(I.a);
      drawKerr(O.cv, O.w, 214, {
        rp: o.rp,
        ra: o.ra,
        r: o.rNow,
        horizon: rh,
        isco: co,
        advance: o.advance,
        inbound: o.tPe < o.tAp,
        fate: o.fate,
      });
      const M = (r: number) => (Number.isFinite(r) ? `${r.toFixed(2)} M` : "∞");
      O.set("ap", o.fate === "escape" ? t("— (an escape)") : M(o.ra), o.fate === "escape" ? "" : tm(o.tAp));
      O.set("pe", M(o.rp), tm(o.tPe));
      O.set("r", M(o.rNow), km(o.rNow * I.Mm));
      O.set("T", Number.isFinite(o.T) ? dur(o.T * I.Msec) : "—");
      O.set("co", M(co), o.rp < co ? tr({ fr: "le périapside est dessous", en: "the periapsis is under it" }) : "");
      O.set("fate", o.fate === "horizon" ? t("into the horizon") : o.fate === "escape" ? t("an escape") : t("bound"));
      O.more([
        [
          t("Radial period"),
          Number.isFinite(o.Tr) ? tf("{0} · periapsis +{1}°/turn", dur(o.Tr * I.Msec), (o.advance * D).toFixed(1)) : t("— (circular)"),
        ],
        [t("Inclination"), `${(o.inc * D).toFixed(3)}° · ${o.prograde ? t("prograde") : t("retrograde")}`],
        [t("Equator crossings"), o.tNodes.length ? o.tNodes.map(tm).join(" · ") : "—"],
        [tr({ fr: "Horizon", en: "Horizon" }), rM(rh, I.Mm)],
      ]);
      const N = this.instrument(E.next!, "next");
      const isPe = !(o.tAp < o.tPe);
      const left = ((isPe ? o.tPe : o.tAp) - I.t) * I.Msec;
      if (Number.isFinite(left)) {
        drawClock(N.cv, 46, left, (Number.isFinite(o.Tr) ? o.Tr : o.T) * I.Msec * 0.5, false);
        N.set("next", `T− ${dur(left)}`, isPe ? t("Periapsis") : t("Apoapsis"));
      }
      E.target!.innerHTML = `<div class="fc-empty">${k.target && k.target !== "hole" ? tf("Target: {0}", BODY_NAMES[k.target as keyof typeof BODY_NAMES] ?? k.target) : t("No target")}</div>`;
    } else {
      this.dropInstruments();
      E.orbit!.innerHTML = `<div class="fc-empty">${k ? tf("About Gargantua: r = {0} M (the map's apsides)", k.r.toFixed(2)) : t("Far from any body")}</div>`;
      E.target!.innerHTML = "";
    }
    const B = this.host.budget();
    const P = this.host.plan();
    const need = P ? P.burns.reduce((a, b) => a + len(b.dv), 0) : 0;
    const share = Number.isFinite(B.dv) ? Math.min(100, (need / Math.max(B.dv, 1e-9)) * 100) : 0;
    E.budget!.innerHTML =
      `<div class="fc-fuel${need > B.dv ? " hot" : ""}${Number.isFinite(B.dv) ? "" : " none"}"><i style="width:${share.toFixed(1)}%"></i></div>` +
      `<div class="fc-fuelr"><b>${Number.isFinite(B.dv) ? tf("{0} left", ms(B.dv)) : t("no gauge")}</b><span>${tf("plan {0}", ms(need))}</span><span>${(B.accel / G0).toFixed(2)} g</span></div>`;
    this.drawPlan(P);
  }

  /** The instruments of the analysis' two first parts: made once, their figures written in place. */
  private gauges = new Map<
    string,
    {
      cv: HTMLCanvasElement;
      w: number;
      set: (k: string, v: string, sub?: string, next?: string) => void;
      more: (rows: [string, string][]) => void;
    }
  >();
  private dropInstruments() {
    this.gauges.clear();
    this.infoEls.next?.replaceChildren();
  }
  private plain(at: HTMLElement, said: string) {
    this.gauges.delete("target");
    if (at.textContent !== said) at.replaceChildren(h("div", "fc-empty", said));
  }
  private instrument(at: HTMLElement, id: "orbit" | "kerr" | "target" | "next") {
    const had = this.gauges.get(id);
    if (had) {
      had.w = at.clientWidth || had.w;
      return had;
    }
    const cv = h("canvas", `fc-inst fc-inst-${id}`);
    const cells = new Map<string, [HTMLElement, HTMLElement, HTMLElement]>();
    const cell = (k: string, label: string, cls = "") => {
      const e = h("div", `fc-cell ${cls}`);
      const v = h("b"),
        sub = h("small"),
        then = h("em");
      e.append(h("span", "", label), v, then, sub);
      cells.set(k, [v, sub, then]);
      return e;
    };
    const rows = h("div", "fc-kvs");
    const more = h("details", "fc-more") as HTMLDetailsElement;
    const sum = h("summary", "", tr({ fr: "Détails", en: "Details" }));
    // (told to the pad's focus, which looks for a tabindex)
    sum.tabIndex = 0;
    more.append(sum, rows);
    more.open = store.get(`kerr.fc-more.${id}`) === "1";
    more.ontoggle = () => store.set(`kerr.fc-more.${id}`, more.open ? "1" : "0");
    if (id === "orbit" || id === "kerr") {
      const big = h("div", "fc-big");
      big.append(cell("ap", t("Apoapsis")), cell("pe", t("Periapsis")));
      const small = h("div", "fc-cells");
      if (id === "kerr")
        small.append(
          cell("r", t("Radius")),
          cell("T", t("Period")),
          cell("co", tr({ fr: "Dernière orbite stable", en: "Last stable orbit" })),
          cell("fate", t("Fate")),
        );
      else small.append(cell("alt", t("Altitude")), cell("spd", t("Speed")), cell("T", t("Period")), cell("i", t("Inclination")));
      const screen = h("div", "fc-screen");
      screen.append(cv);
      at.replaceChildren(screen, big, small, more);
    } else if (id === "next") {
      const row = h("div", "fc-nextrow");
      row.append(cv, cell("next", "", "fc-nextc"));
      at.replaceChildren(row);
    } else {
      const row = h("div", "fc-tgtrow"),
        side = h("div", "fc-tgtside");
      side.append(cell("name", t("Target"), "fc-tname"), cell("win", t("Window")), cell("ca", t("Closest approach")));
      row.append(cv, side);
      at.replaceChildren(row, more);
    }
    const text = (e: HTMLElement, v: string) => e.textContent !== v && (e.textContent = v);
    const made = {
      cv,
      w: at.clientWidth || 300,
      set: (k: string, v: string, sub = "", next = "") => {
        const e = cells.get(k)!;
        text(e[0], v);
        text(e[1], sub);
        text(e[2], next);
      },
      more: (list: [string, string][]) => {
        if (!more.open) return;
        rows.replaceChildren(
          ...list.map(([a, b]) => {
            const e = h("div", "fc-kv");
            e.append(h("span", "", a), h("b", "", b));
            return e;
          }),
        );
      },
    };
    this.gauges.set(id, made);
    return made;
  }

  private planSig = "";
  /** The plan's burns, each editable: its time, its prograde, normal and radial parts; snapped to the
   *  apsides and nodes; deleted. */
  private drawPlan(P: { burns: Burn[]; note: string; executing: boolean } | null) {
    const E = this.infoEls.plan!;
    const sig = P
      ? `${P.note}|${P.executing}|${P.burns.map((b) => b.dv.map((x) => x.toFixed(2)).join(",") + "@" + Math.round(b.t / 5)).join(";")}`
      : "none";
    if (sig === this.planSig) return;
    this.planSig = sig;
    E.replaceChildren();
    if (!P || !P.burns.length) {
      E.append(h("div", "fc-empty", t("No burns planned")));
      return;
    }
    E.append(h("div", "fc-note", P.note + (P.executing ? ` · ${t("EXECUTING")}` : "")));
    this.sel = Math.min(this.sel, P.burns.length - 1);
    const list = h("div", "fc-nodes");
    P.burns.forEach((b, i) => {
      const r = h("button", "fc-node" + (i === this.sel ? " on" : ""));
      r.innerHTML = `<b>◆${i + 1}</b><span>T− ${dur(b.t)}</span><span>${ms(len(b.dv))}</span><small>${b.label}</small>`;
      r.onclick = () => {
        this.sel = i;
        this.planSig = "";
      };
      list.append(r);
    });
    E.append(list);
    const b = P.burns[this.sel]!;
    // (the hole's burns in km/s)
    const f = P.burns.some((x) => len(x.dv) >= 1e5) ? 1000 : 1;
    const edit = (k: number) => (v: number) => {
      const nb = P.burns.map((x) => ({ ...x, dv: [...x.dv] as V3 }));
      // (edited by hand: flown as given, its goal dropped)
      delete nb[this.sel]!.goal;
      if (k < 3) nb[this.sel]!.dv[k] = v * f;
      else nb[this.sel]!.t = Math.max(v * 60, 0);
      this.host.setPlan(nb, P.note);
      this.planSig = "";
    };
    const box = h("div", "fc-insp");
    box.append(
      numField(t("Prograde"), b.dv[0] / f, f > 1 ? "km/s" : "m/s", 1, edit(0), { digits: 2 }).el,
      numField(t("Normal"), b.dv[1] / f, f > 1 ? "km/s" : "m/s", 1, edit(1), { digits: 2 }).el,
      numField(t("Radial"), b.dv[2] / f, f > 1 ? "km/s" : "m/s", 1, edit(2), { digits: 2 }).el,
      numField(t("Time"), b.t / 60, "min", 1, edit(3), { digits: 2, min: 0 }).el,
    );
    // (snapped to where the orbit is then: its apsides, its equator's nodes, a turn on or back)
    const c = this.host.context();
    const I = c ? null : this.host.kerrInfo();
    const snaps = h("div", "fc-seg fc-snap");
    if (I) {
      // (about the hole: the geodesic's own apsides and equator crossings, its radial period)
      const s = (t: number) => (t - I.t) * I.Msec;
      const opts: [string, number][] = [
        ["AP", s(I.o.tAp)],
        ["PE", s(I.o.tPe)],
        ...I.o.tNodes.map((tn, i) => [i ? t("NODE 2") : t("NODE"), s(tn)] as [string, number]),
      ];
      // (a turn: the radial period — back at the same apsis —, the orbital one for a circle)
      const turn = Number.isFinite(I.o.Tr) ? I.o.Tr : I.o.T;
      if (Number.isFinite(turn)) opts.push([t("+1 ORBIT"), b.t + turn * I.Msec], [t("−1 ORBIT"), b.t - turn * I.Msec]);
      for (const [l, t] of opts) {
        if (!Number.isFinite(t) || t < 0) continue;
        const bt = h("button", "", l);
        bt.onclick = () => edit(3)(t / 60);
        snaps.append(bt);
      }
    }
    if (c) {
      const el = elements(c.ctx.mu, c.ctx.r, c.ctx.v, c.ctx.pole);
      const nd = nodesAgainst(el, c.ctx.pole ?? [0, 0, 1]);
      const opts: [string, number][] = [
        ["AP", el.e < 1 ? timeTo(el, Math.PI) : NaN],
        ["PE", timeTo(el, 0)],
      ];
      if (nd) opts.push(["AN", timeTo(el, nd.an)], ["DN", timeTo(el, nd.dn)]);
      if (Number.isFinite(el.T)) opts.push([t("+1 ORBIT"), b.t + el.T], [t("−1 ORBIT"), b.t - el.T]);
      for (const [l, t] of opts) {
        if (!Number.isFinite(t) || t < 0) continue;
        const bt = h("button", "", l);
        bt.onclick = () => edit(3)(t / 60);
        snaps.append(bt);
      }
    }
    const row = h("div", "fc-row");
    const ex = h("button", "fc-go fc-exec", P.executing ? t("EXECUTING…") : t("EXECUTE"));
    ex.onclick = () => this.host.say(this.host.execute() ?? t("Executing the plan"));
    const del = h("button", "fc-go", t("DELETE BURN"));
    del.onclick = () => {
      const nb = P.burns.filter((_, i) => i !== this.sel);
      if (nb.length) this.host.setPlan(nb, P.note);
      else this.host.clear();
      this.planSig = "";
    };
    const clr = h("button", "fc-go fc-no", t("CLEAR"));
    clr.onclick = () => {
      this.host.clear();
      this.planSig = "";
    };
    row.append(ex, del, clr);
    E.append(box, snaps, row);
  }
}

export type { Elements };
