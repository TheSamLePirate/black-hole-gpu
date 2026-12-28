// The EC130's cockpit in the game (docs/PLAN-NAVETTE-HELICOPTERES.md, H8): assets/ec130/ec130-cockpit.bin (scripts/build-ec130-cockpit.py), as
// src/heli/deck.ts does for the H145 — its rig's properties each frame: its round instruments' needles, its warning panel, its switches' keys;
// its controls onto the game: the switches by the common table (systems.ts), the start selector and the twist grip, the heading's knob, the radio,
// the transponder, the navigator, the VEMD's keys, its breakers — each cuts what is behind it. Pure but for the host.

import type { DeckControl, DeckMesh } from "../a320/deck";
import type { NasalCall } from "../a320/deckctl";
import type { Props } from "../a320/rig";
import { gcCourse, gcDist } from "../game/flightplan";
import { t, tf } from "../i18n";
import type { HeliDeckHost, HeliDeckState } from "./deck";
import type { HeliDuData } from "./du/data";
import { freshPages, type HeliPages, rangeStep, swap, tune } from "./du/pages";
import { busLive, hasSwitch, plateOf, SWITCH_IDS, SWITCHES, switchOf } from "./systems";

/** what the EC130's displays show, beyond the common pages: the VEMD's, the transponder's; the breakers pulled that put one out */
export const VEMD_PAGES = ["VEHICLE", "ENGINE", "WEIGHT"] as const;
export const FUEL_UNITS = ["kg", "%", "L"] as const;
export interface Pages130 extends HeliPages {
  vemd: {
    on: [boolean, boolean];
    page: (typeof VEMD_PAGES)[number];
    /** the first limit's screen under the other's */
    swapped: boolean;
    bright: number;
    fuel: (typeof FUEL_UNITS)[number];
    /** the furthest the engine went over its limits [% of torque, °C], since last forgotten */
    most: { torque: number; tot: number };
  };
  /** the navigator's course needle: the plan's leg, or the course set by hand */
  gps: { needle: "GPS" | "OBS"; course: number };
  xpdr: { code: string; typed: string; mode: "OFF" | "STBY" | "ON" | "ALT"; ident: number };
  /** out by its breaker: the VEMD, the navigator, the radio */
  out: { vemd: boolean; gps: boolean; radio: boolean };
}
export const freshPages130 = (): Pages130 => ({
  ...freshPages(),
  vemd: { on: [true, true], page: "VEHICLE", swapped: false, bright: 1, fuel: "kg", most: { torque: 0, tot: 0 } },
  gps: { needle: "GPS", course: 0 },
  xpdr: { code: "7000", typed: "", mode: "ALT", ident: 0 },
  out: { vemd: false, gps: false, radio: false },
});
/** what this cockpit asks of the game beyond the H145's */
export interface Deck130Host extends HeliDeckHost {
  now(): (HeliDeckState & { fuel: number; stall: number; doors: number[]; search: boolean }) | null;
  landing(): boolean;
  search(): string;
  /** its generator set again after a fault */
  genReset(): string;
}
/** the breakers by their place on the panel (scripts/build-ec130-cockpit.py CB) that cut something of the game's */
const CB = { warning: 2, horizon: 4, gps: 5, light: 12, vemd: 14, radio: 15, instruments: 17 } as const;

/** The leg flown: its course [°], how far off it the craft is [m, + to its right]; null: no plan. */
export function legOf(d: Pick<HeliDuData, "nd" | "lat" | "lon">): { course: number; off: number } | null {
  const nd = d.nd;
  const to = nd && nd.active >= 0 ? nd.route[nd.active] : undefined;
  if (!to) return null;
  const from = nd!.route[nd!.active - 1];
  // (its first point: straight to it)
  const D = 180 / Math.PI;
  if (!from) return { course: gcCourse(d, to) * D, off: 0 };
  const way = gcCourse(from, to);
  return { course: way * D, off: gcDist(from, d) * Math.sin(gcCourse(from, d) - way) };
}

export class Deck130 {
  props: Props = { "sim/current-view/internal": 1 };
  pages: Pages130 = freshPages130();
  /** the figures its displays were last drawn from: its needles read the same */
  seen: HeliDuData | null = null;
  private loaded = false;
  /** the systems it was last shown: another flight, its breakers in again, its guards shut */
  private of: HeliDeckState["sys"] | null = null;
  private last = new Map<string, number>();
  /** the heading set, not held */
  private bug: number | null = null;
  constructor(private host: Deck130Host) {}

  load(m: DeckMesh) {
    if (this.loaded) return;
    this.loaded = true;
    Object.assign(this.props, { ...m.start, ...this.props });
  }
  private pulled = (k: number) => Number(this.props[`heli/cb/${k}`] ?? 0) > 0.5;

  step(): Props {
    const P = this.props;
    const N = this.host.now();
    if (!N) return P;
    const S = N.sys;
    const w = S.sw;
    if (this.of !== S) {
      if (this.of) {
        for (const k of Object.keys(P)) if (/^heli\/(cb\/|.*-guard$)/.test(k)) P[k] = 0;
        this.pages.vemd.most = { torque: 0, tot: 0 };
      }
      this.of = S;
    }
    for (const id of SWITCH_IDS) if (hasSwitch(S, id)) P[SWITCHES[id].prop] = w[id];
    const live = busLive(S, 0);
    P["heli/grip"] = w.engine1 === 1 ? 1 : 0;
    P["heli/fuel-cut"] = S.emer[0] ? 1 : 0;
    // ---- the warning panel; the switches' keys lit
    const L = plateOf(S, {
      ...{ engine: !!N.engines[0], fuel: N.fuel, limit: N.stall > 0.5, doors: N.doors.some((v) => v > 0.02), landing: this.host.landing() },
    });
    const dark = this.pulled(CB.warning);
    for (const [k, v] of Object.entries(L)) P[`heli/warn/${k}`] = v && !dark ? 1 : 0;
    const key = (name: string, v: unknown) => (P[`heli/scu/${name}`] = live && v ? 1 : 0);
    key("batepu", w.battery);
    key("directbat", w.shedBus);
    key("gene", w.generator1);
    key("horn", w.horn);
    key("domelt", w.cabinLights);
    key("avionic", w.avionics1);
    key("acollt", w.beacon);
    key("poslt", w.position);
    key("fuelp", w.prime1);
    key("instl1", w.instrumentLights);
    key("instl2", w.floodlight);
    key("pitot", w.pitotHeat1);
    key("horizon", w.horizon);
    key("gyro", w.gyro);
    key("floatarm", w.floats);
    key("taxilt", N.search);
    key("landinglight", this.host.landing());
    P["heli/elt-lamp"] = w.elt && S.t % 1 < 0.35 ? 1 : 0;
    // ---- the needles
    this.needles(N, live);
    // ---- what it holds in the hand
    P["heli/lever"] = N.blades.collective;
    P["heli/stick-pitch"] = N.blades.fore;
    P["heli/stick-roll"] = -N.blades.left;
    // ---- its light
    const own = this.pulled(CB.instruments) ? 0 : w.instrumentLights * w.instrumentLevel * (P["heli/day-night"] === 2 ? 0.55 : 1);
    P["heli/light"] = live ? Math.min(0.75 * own + 0.7 * w.floodlight * Number(P["heli/flood-level"] ?? 0.6) + 0.2 * w.cabinLights, 1) : 0;
    P["instrumentation/magnetic-compass/indicated-heading-deg"] = N.heading;
    Object.assign(this.pages.out, { vemd: this.pulled(CB.vemd), gps: this.pulled(CB.gps), radio: this.pulled(CB.radio) });
    const most = this.pages.vemd.most;
    const q = this.seen?.torque[0] ?? 0;
    if (q > 100.5) most.torque = Math.max(most.torque, q);
    if (S.tot[0] > 925) most.tot = Math.max(most.tot, S.tot[0]);
    return P;
  }

  private needles(N: HeliDeckState, live: boolean) {
    const P = this.props;
    const d = this.seen;
    const w = N.sys.sw;
    if (!d) return;
    // (the air's own: they need no current)
    P["heli/ind/ias"] = d.ias;
    P["heli/ind/alt"] = d.alt;
    P["heli/ind/vs"] = d.vs;
    // (the radio altimeter: past its reach, its needle hides at the end)
    P["heli/ind/ra"] = live ? (d.ra ?? 2600) : 2600;
    P["heli/ind/nr"] = d.nr * 3.86;
    P["heli/ind/nf"] = (d.engines[0] ? Math.max(d.nr, w.engine1 === 2 ? 100 : 70) : Math.min(d.nr, N.sys.n1[0])) * 3.86;
    // (the horizon's gyroscope: stopped, it stays as it fell)
    if (live && w.horizon && !this.pulled(CB.horizon)) {
      P["heli/ind/roll"] = d.roll;
      P["heli/ind/pitch"] = d.pitch;
    }
    P["heli/ind/slip"] = Math.max(Math.min(d.slip * 4, 6), -6);
    const h = d.date;
    const s = h.getUTCHours() * 3600 + h.getUTCMinutes() * 60 + h.getUTCSeconds();
    P["heli/ind/hour"] = s / 120;
    P["heli/ind/minute"] = (s / 10) % 360;
    P["heli/ind/second"] = (s * 6) % 360;
    // ---- the compass card, its bug, its course and how far off it
    const card = live && w.gyro ? d.heading : Number(P["heli/ind/card"] ?? d.heading);
    P["heli/ind/card"] = card;
    P["heli/ind/gyro-ok"] = live && w.gyro ? 1 : 0;
    P["heli/ind/bug"] = card - (d.ap?.hdg ?? this.bug ?? 0);
    const G = this.pages.gps;
    const leg = d.power[0] && !this.pages.out.gps && G.needle === "GPS" ? legOf(d) : null;
    P["heli/ind/course"] = card - (leg?.course ?? G.course);
    // (its full scale: 2 km each side)
    P["heli/ind/dev"] = leg ? Math.max(Math.min(-leg.off / 2000, 1), -1) : 0;
    P["heli/ind/nav-ok"] = leg ? 1 : 0;
    P["heli/ind/slaving"] = Number(P["heli/slaved"] ?? 1) ? Math.sin(N.sys.t * 1.7) * 0.4 : 0;
  }

  /** a knob turned: by how much since last */
  private by(prop: string, v: number): number {
    const was = this.last.get(prop) ?? 0;
    this.last.set(prop, v);
    return v - was;
  }
  changed(prop: string, v: number | string): boolean {
    const id = switchOf(prop);
    const x = Number(v);
    if (id) {
      this.host.say(this.host.switch(id, x));
      return true;
    }
    const cb = /^heli\/cb\/(\d+)$/.exec(prop);
    if (cb && Number(cb[1]) === CB.light && x > 0.5 && this.host.landing()) this.host.light();
    const g = this.pages.gtn[0];
    switch (prop) {
      case "heli/ap/hdg-knob": {
        const N = this.host.now();
        if (!N) return true;
        const was = N.ap?.hdg ?? this.bug ?? Math.round(N.heading);
        this.bug = (((Math.round(was) + this.by(prop, x)) % 360) + 360) % 360;
        if (N.ap?.hdg != null) this.host.say(this.host.ap({ hdg: this.bug }));
        else this.host.say(`HDG ${String(this.bug || 360).padStart(3, "0")}°`);
        return true;
      }
      case "heli/obs-knob":
        this.pages.gps.needle = "OBS";
        this.pages.gps.course = (((this.pages.gps.course + this.by(prop, x)) % 360) + 360) % 360;
        this.host.say(`CRS ${String(this.pages.gps.course || 360).padStart(3, "0")}°`);
        return true;
      case "heli/gtn/mhz":
        tune(g, this.by(prop, x), 0);
        return true;
      case "heli/gtn/khz":
        tune(g, 0, this.by(prop, x));
        return true;
      case "heli/nav/mhz":
      case "heli/nav/khz": {
        // (108 to 117.95 MHz, by steps of 50 kHz)
        const n = Math.round((g.nav[1] - 108) * 20) + this.by(prop, x) * (prop.endsWith("mhz") ? 20 : 1);
        g.nav[1] = Math.round((108 + (((n % 200) + 200) % 200) / 20) * 100) / 100;
        return true;
      }
      case "heli/gps/large":
        this.turnPage(this.by(prop, x));
        return true;
      case "heli/gps/small":
        g.range = rangeStep(g.range, this.by(prop, x));
        return true;
    }
    // (what stays on the panel: its guards, its breakers, its lights' and its radios' levels, its compass' slaving)
    return /^heli\/(cb\/|audio\/|.*-guard$|day-night$|flood-level$|tach-light$|slaved$|ind\/horizon-set$)/.test(prop);
  }
  private turnPage(by: number) {
    const g = this.pages.gtn[0];
    const all = ["MAP", "PLAN", "COM", "OBC"] as const;
    g.page = all[(all.indexOf(g.page) + Math.sign(by) + all.length) % all.length]!;
    if (g.page === "OBC") this.host.obc?.("boot");
  }

  call(c: NasalCall): boolean {
    const H = this.host;
    const S = H.now()?.sys;
    const a = String(c.args[0] ?? "");
    const say = (s: string) => (H.say(s), true);
    if (!S) return true;
    switch (c.fn) {
      case "heli.fire":
        return say(H.fire(0, false));
      case "heli.genReset":
        return say(H.genReset());
      case "heli.search":
        return say(H.search());
      case "heli.light":
        H.light();
        return true;
      case "heli.apOff":
        return say(H.order("apOff"));
      case "heli.grip":
        return S.sw.engine1 ? say(H.switch("engine1", S.sw.engine1 === 1 ? 2 : 1)) : say(t("The start selector first"));
      case "heli.test":
        if (a === "lamps") return say(H.switch("warningTest", S.sw.warningTest ? 0 : 1));
        if (a === "fire") return say(H.switch("fireTest1", S.sw.fireTest1 ? 0 : 2));
        return say(H.switch("hydraulicsTest", S.sw.hydraulicsTest ? 0 : -1));
      case "heli.hold": {
        const N = H.now()!;
        return say(H.ap({ hdg: N.ap?.hdg != null ? null : (this.bug ?? Math.round(N.heading)) }));
      }
      case "heli.swap":
        swap(a === "nav" ? this.pages.gtn[0].nav : this.pages.gtn[0].com);
        return true;
      case "heli.xpdr":
        return this.xpdr(a);
      case "heli.gps":
        return this.gps(a);
      case "heli.touch": {
        const at = H.touched();
        if (!at) return true;
        // (its left: the frequencies, a touch swaps them; the page: the next one, the plan's: flown)
        if (at.u < 0.27) swap(at.v < 0.5 ? this.pages.gtn[0].com : this.pages.gtn[0].nav);
        else if (this.pages.gtn[0].page === "PLAN" && at.v > 0.78) return say(H.order("plan"));
        else this.turnPage(1);
        return true;
      }
      case "heli.vemd":
        return this.vemd(a);
    }
    return false;
  }
  private xpdr(k: string): boolean {
    const X = this.pages.xpdr;
    if (/^\d$/.test(k)) {
      // (four octal figures: the last one typed, the code changes)
      if (Number(k) > 7 || X.mode === "OFF") return true;
      X.typed += k;
      if (X.typed.length === 4) {
        X.code = X.typed;
        X.typed = "";
      }
    } else if (k === "clr") X.typed = X.typed.slice(0, -1);
    else if (k === "vfr") {
      X.code = "7000";
      X.typed = "";
    } else if (k === "ident") X.ident = (this.host.now()?.sys.t ?? 0) + 18;
    else X.mode = { on: "ON", off: "OFF", stby: "STBY", alt: "ALT" }[k] as "ON";
    return true;
  }
  private gps(k: string): boolean {
    const H = this.host;
    const g = this.pages.gtn[0];
    const G = this.pages.gps;
    // (on the computer's page: the knob's « range » and the flight plan's key are its programs)
    if (g.page === "OBC" && (k === "range" || k === "cdi")) H.obc?.(k === "range" ? "fb" : "tui");
    else if (k === "range") {
      const at = H.touched();
      g.range = rangeStep(g.range, at && at.u > 0.5 ? -1 : 1);
      if (!at) g.range = g.range >= 60 ? 2 : g.range;
    } else if (k === "clr") g.page = "MAP";
    else if (k === "fpl") g.page = "PLAN";
    else if (k === "menu") this.turnPage(1);
    else if (k === "msg") H.silence();
    else if (k === "cdi") {
      G.needle = G.needle === "GPS" ? "OBS" : "GPS";
      H.say(G.needle === "GPS" ? t("Course needle: the flight plan") : t("Course needle: the course set"));
    } else if (k === "obs") {
      const nd = this.seen?.nd;
      G.needle = "OBS";
      if (nd && nd.active >= 0) G.course = Math.round(nd.brg);
      H.say(`CRS ${String(G.course || 360).padStart(3, "0")}°`);
    } else if (k === "proc") H.say(H.order("land"));
    else H.say(H.order("plan"));
    return true;
  }
  private vemd(k: string): boolean {
    const V = this.pages.vemd;
    const turn = <T>(all: readonly T[], x: T, by: number) => all[(all.indexOf(x) + by + all.length) % all.length]!;
    if (k === "off1") V.on[0] = !V.on[0];
    else if (k === "off2") V.on[1] = !V.on[1];
    else if (k === "scroll") V.page = turn(VEMD_PAGES, V.page, 1);
    else if (k === "enter") V.page = "VEHICLE";
    else if (k === "select") V.swapped = !V.swapped;
    else if (k === "plus" || k === "minus") V.fuel = turn(FUEL_UNITS, V.fuel, k === "plus" ? 1 : -1);
    else if (k === "reset") V.most = { torque: 0, tot: 0 };
    else V.bright = Math.min(Math.max(V.bright + (k === "brtplus" ? 0.1 : -0.1), 0.2), 1);
    return true;
  }
}

/** A control's tooltip: its name, its place as engraved, its key. */
export function tip130(c: DeckControl, P: Props): { name: string; state: string; key: string | null } {
  const raw = (c.label ?? "").replace(/: %s$/, "");
  const v = c.labelProp !== undefined ? Number(P[c.labelProp] ?? 0) : null;
  const at = v === null ? "" : (c.states?.[String(Math.round(v * 1000) / 1000)] ?? "");
  const turned = c.type === "knob" && v !== null && !c.states && Math.abs(v) <= 1 ? `${Math.round(v * 100)} %` : "";
  const cb = /^Breaker: (.*)$/.exec(raw);
  const x = /^Transponder: (.*)$/.exec(raw);
  const name = cb ? tf("Breaker: {0}", t(cb[1]!)) : x ? tf("Transponder: {0}", x[1]!.toUpperCase()) : t(raw);
  return { name, state: at || turned, key: /^Landing light/.test(raw) ? "L" : /^Autopilot disconnect/.test(raw) ? "'" : null };
}
