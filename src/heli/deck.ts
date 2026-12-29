// The H145's cockpit in the game (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): assets/h145/h145-cockpit.bin in the flight decks' format (src/a320/deck.ts
// parseDeck — scripts/build-h145-cockpit.py), its rig's properties each frame from the flight and its systems (heli/systems.ts), its controls
// — clicked, turned, touched — onto the game: the switches by one table, the autopilot's panel, the displays' keys, the navigators' glass. The
// game's own state is written back on them each frame: a light put out elsewhere, its switch down. Pure but for the host.

import type { DeckControl, DeckMesh } from "../a320/deck";
import type { NasalCall } from "../a320/deckctl";
import type { Props } from "../a320/rig";
import type { HeliAsk } from "../controller/heliflight";
import { t, tf } from "../i18n";
import { freshPages, type HeliPages, type KeyAsk, keysOf, pressKey, rangeStep, swap, touchGtn, tune } from "./du/pages";
import { type HeliSystems, LAMPS, lampsOf, SWITCH_IDS, SWITCHES, type SwitchId, switchOf } from "./systems";

/** the flight as the cockpit shows it (controller/heliflight.ts heliNow) */
export interface HeliDeckState {
  sys: HeliSystems;
  engines: readonly boolean[];
  nr: number;
  onGround: boolean;
  mode: string;
  holds: { place: boolean };
  ap: { hdg: number | null; ias: number | null; alt: number | null; vs: number | null; crht: number | null } | null;
  heading: number;
  /** the airspeed [m/s], the altitude over the sea, over the ground [m] */
  air: number;
  alt: number;
  agl: number;
  blades: { collective: number; fore: number; left: number };
}
/** what the cockpit does in the game */
export interface HeliDeckHost {
  now(): HeliDeckState | null;
  switch(id: SwitchId, v: number): string;
  fire(k: 0 | 1, bottle: boolean): string;
  ap(ask: HeliAsk | null): string;
  mode(m?: "gtc" | "att" | "sas" | "off"): string;
  order(what: "ap" | "takeoff" | "land" | "plan" | "apOff"): string;
  /** the landing light flipped */
  light(): void;
  /** where the pointer touched a display's glass, 0 … 1 from its upper left */
  touched(): { u: number; v: number } | null;
  /** the messages read: the alarm's sound silenced */
  silence(): void;
  say(what: string): void;
  /** the Linux on-board computer: started, its console of the craft, its picture */
  obc?(what: "boot" | "tui" | "fb"): void;
}

/** a knob's notch: what it moves of the autopilot's figure [°, m/s, m]; the crew's units: a degree, a knot, 100 ft, 100 ft/min, 10 ft */
const NOTCH = { hdg: 1, ias: 1 / 1.943844, alta: 30.48, vs: 0.508, crht: 3.048 } as const;
type ApKnob = keyof typeof NOTCH;
const ASK: Record<ApKnob, keyof HeliAsk> = { hdg: "hdg", ias: "ias", alta: "alt", vs: "vs", crht: "crht" };
const KEYS = ["ftr", "mkr", "dme1", "msg", "hld", "dme2"] as const;

export class HeliDeck {
  props: Props = { "sim/current-view/internal": 1 };
  pages: HeliPages = freshPages();
  private loaded = false;
  /** the figures set on the autopilot's panel, not held yet */
  set: Record<ApKnob, number | null> = { hdg: null, ias: null, alta: null, vs: null, crht: null };
  /** a knob's last place: what it was turned by */
  private last = new Map<string, number>();
  constructor(private host: HeliDeckHost) {}

  load(m: DeckMesh) {
    if (this.loaded) return;
    this.loaded = true;
    Object.assign(this.props, { ...m.start, ...this.props });
  }

  /** The rig's properties now. */
  step(): Props {
    const P = this.props;
    const N = this.host.now();
    if (!N) return P;
    const S = N.sys;
    for (const id of SWITCH_IDS) P[SWITCHES[id].prop] = S.sw[id];
    const L = lampsOf(S, { engines: N.engines, nr: N.nr, onGround: N.onGround, held: N.mode !== "off" });
    for (const k of LAMPS) P[`heli/warn/${k}`] = L[k] ? 1 : 0;
    // ---- the autopilot's panel: what is held lit
    const U = N.ap;
    const live = S.volts.bus.some((v) => v > 20);
    const on = (v: unknown) => (live && v !== null && v !== undefined ? 1 : 0);
    P["heli/ap/hdg-on"] = on(U?.hdg);
    P["heli/ap/ias-on"] = on(U?.ias);
    P["heli/ap/vs-on"] = on(U?.vs);
    P["heli/ap/crht-on"] = on(U?.crht);
    P["heli/ap/alta-on"] = P["heli/ap/alt-on"] = on(U?.alt);
    // (these three say OFF, in yellow, and nothing when on — a dark panel in flight; ALT says ON. Lit the other way round until 29 Dec 2026)
    P["heli/ap/ap1"] = P["heli/ap/ap2"] = live && N.mode === "off" ? 1 : 0;
    P["heli/ap/atrim"] = live && N.mode !== "gtc" && N.mode !== "att" ? 1 : 0;
    P["heli/key/hld"] = N.holds.place ? 1 : 0;
    // (its sticks; its transmitter's lamp, a flash a second)
    P["heli/lever"] = N.blades.collective;
    P["heli/stick-pitch"] = N.blades.fore;
    P["heli/stick-roll"] = -N.blades.left;
    P["heli/elt-lamp"] = S.sw.elt && S.t % 1 < 0.35 ? 1 : 0;
    // (its own light on its panels: the instruments', the flood — ship.wgsl S.cab)
    P["heli/light"] = live
      ? Math.min(0.75 * S.sw.instrumentLights * S.sw.instrumentLevel + 0.5 * S.sw.floodlight + 0.2 * S.sw.cabinLights, 1)
      : 0;
    P["instrumentation/magnetic-compass/indicated-heading-deg"] = N.heading;
    return P;
  }

  /** A property the cockpit set: onto the game (true: the game follows it). */
  changed(prop: string, v: number | string): boolean {
    const id = switchOf(prop);
    if (id) {
      this.host.say(this.host.switch(id, Number(v)));
      return true;
    }
    // (what turns without an end: by how much since last)
    const was = this.last.get(prop) ?? 0;
    this.last.set(prop, Number(v));
    const by = Number(v) - was;
    const ap = /^heli\/ap\/(\w+)-knob$/.exec(prop);
    if (ap) {
      this.turnAp(ap[1] as ApKnob, by);
      return true;
    }
    const mfd = /^heli\/mfd(?:\[(\d)\])?\/knob$/.exec(prop);
    if (mfd) {
      const m = this.pages.mfd[Number(mfd[1] ?? 0) as 0 | 1 | 2];
      if (m.page === "FND") this.turnAp("hdg", by);
      else m.range = rangeStep(m.range, by);
      return true;
    }
    const gtn = /^heli\/gtn(?:\[(\d)\])?\/(mhz|khz)$/.exec(prop);
    if (gtn) {
      tune(this.pages.gtn[Number(gtn[1] ?? 0) as 0 | 1], gtn[2] === "mhz" ? by : 0, gtn[2] === "khz" ? by : 0);
      return true;
    }
    return prop.startsWith("heli/audio/") || prop.startsWith("heli/gtn");
  }

  /** what a figure of the autopilot's is: held, set, or the craft's own now */
  private figure(k: ApKnob): number {
    const N = this.host.now()!;
    const held = N.ap?.[ASK[k] as "alt"] ?? null;
    return held ?? this.set[k] ?? { hdg: N.heading, ias: N.air, alta: N.alt, vs: 0, crht: Math.max(N.agl, 0) }[k];
  }
  private turnAp(k: ApKnob, by: number) {
    const N = this.host.now();
    if (!N) return;
    const step = NOTCH[k];
    let v = (Math.round(this.figure(k) / step) + by) * step;
    if (k === "hdg") v = ((v % 360) + 360) % 360;
    this.set[k] = v;
    // (held: it follows at once)
    const held = N.ap?.[ASK[k] as "alt"] ?? null;
    if (held !== null) this.host.say(this.host.ap({ [ASK[k]]: v }));
    else this.host.say(SET[k](v));
  }

  /** A call of the cockpit's (its controls' scripts: scripts/build-h145-cockpit.py): true, done. */
  call(c: NasalCall): boolean {
    const H = this.host;
    const say = (s: string | null) => (s && H.say(s), true);
    const n = Number(c.args[0]);
    switch (c.fn) {
      case "heli.fire":
        return say(H.fire(n as 0 | 1, false));
      case "heli.bottle":
        return say(H.fire(n as 0 | 1, true));
      case "heli.vent":
        return say(H.switch(n ? "prime2" : "prime1", H.now()?.sys.sw[n ? "prime2" : "prime1"] ? 0 : 1));
      case "heli.light":
        H.light();
        return true;
      case "heli.std":
        return say(H.switch("baro", 1013));
      case "heli.ap": {
        const off = H.now()?.mode === "off";
        return say(H.mode(off ? "gtc" : "off"));
      }
      case "heli.atrim":
        return say(H.mode(H.now()?.mode === "gtc" ? "att" : "gtc"));
      case "heli.apOff":
        return say(H.order("apOff"));
      case "heli.hold":
        return say(this.hold(String(c.args[0])));
      case "heli.key":
        return this.key(String(c.args[0]) as (typeof KEYS)[number]);
      case "heli.map": {
        const m = this.pages.mfd[1];
        m.page = m.page === "DMAP" ? "VMS" : "DMAP";
        return true;
      }
      case "heli.mfd":
        return this.mfdKey(n as 0 | 1 | 2, String(c.args[1]));
      case "heli.swap":
        swap(this.pages.gtn[n as 0 | 1].com);
        return true;
      case "heli.touch": {
        const at = H.touched();
        if (at && touchGtn(this.pages.gtn[n as 0 | 1], at.u, at.v) === "plan") return say(H.order("plan"));
        return !!at;
      }
    }
    return false;
  }

  /** A knob of the autopilot's pushed: its figure held, or let go. */
  private hold(k: string): string | null {
    const N = this.host.now();
    if (!N) return null;
    if (k === "off") return this.host.order("apOff");
    if (k === "alt") return this.host.ap(N.ap?.alt != null ? { alt: null } : { alt: N.alt });
    if (!(k in ASK)) return null;
    const a = ASK[k as ApKnob];
    return this.host.ap({ [a]: (N.ap?.[a as "alt"] ?? null) !== null ? null : this.figure(k as ApKnob) });
  }
  private key(k: (typeof KEYS)[number]): boolean {
    const P = this.props;
    if (k === "msg") {
      this.host.silence();
      P["heli/key/msg"] = 0;
    } else if (k === "hld") this.host.say(this.host.mode("gtc"));
    // (the force trim released: the stick's own rates)
    else if (k === "ftr") {
      const free = this.host.now()?.mode === "sas";
      this.host.say(this.host.mode(free ? "att" : "sas"));
      P["heli/key/ftr"] = free ? 0 : 1;
    } else P[`heli/key/${k}`] = P[`heli/key/${k}`] ? 0 : 1;
    return true;
  }
  /** A bezel's key: its page's own, or what it asks of the game. */
  mfdKey(k: 0 | 1 | 2, key: string): boolean {
    const H = this.host;
    if (key === "KNOB") {
      const m = this.pages.mfd[k];
      if (m.page !== "FND") {
        m.range = 8;
        return true;
      }
      const said = this.hold("hdg");
      if (said) H.say(said);
      return true;
    }
    const a: KeyAsk | false = pressKey(this.pages.mfd[k], key);
    if (a === false) return false;
    const baro = H.now()?.sys.sw.baro ?? 1013;
    const say = (s: string) => H.say(s);
    if (a === "std") say(H.switch("baro", 1013));
    else if (a === "baro+" || a === "baro-") say(H.switch("baro", baro + (a === "baro+" ? 1 : -1)));
    else if (a === "mode") say(H.mode());
    else if (a === "hover") say(H.mode("gtc"));
    else if (a === "obc:boot" || a === "obc:tui" || a === "obc:fb") H.obc?.(a.slice(4) as "boot");
    else if (a) say(H.order(a));
    return true;
  }
}
const kt = (v: number) => `${Math.round(v * 1.943844)} kt`;
const ft = (v: number) => `${(Math.round((v * 3.28084) / 10) * 10).toLocaleString("en")} ft`;
const SET: Record<ApKnob, (v: number) => string> = {
  hdg: (v) => `HDG ${String(Math.round(v) % 360).padStart(3, "0")}°`,
  ias: (v) => `IAS ${kt(v)}`,
  alta: (v) => `ALT.A ${ft(v)}`,
  vs: (v) => `V/S ${Math.round((v * 196.85) / 100) * 100} ft/min`,
  crht: (v) => `CR.HT ${ft(v)}`,
};

/** A control's name in the player's language: its number, its seat apart (« Engine {0} main switch », « , left seat »). */
export function nameOf(label: string): string {
  const [, body, seat] = /^(.*?)(?:, (left seat|right seat))?$/.exec(label)!;
  const n = /\b([12])\b/.exec(body!)?.[1];
  const said = n && !/hPa/.test(body!) ? tf(body!.replace(/\b[12]\b/, "{0}"), n) : t(body!);
  return seat ? `${said}, ${t(seat)}` : said;
}
/** A control's tooltip: its name, its place — as engraved —, its key; a display's key: what it does on its page now. */
export function heliTip(c: DeckControl, P: Props, pages: HeliPages): { name: string; state: string; key: string | null } {
  const bezel = /^mfd(\d)\.(\w+)$/.exec(c.objects[0] ?? "");
  if (bezel) {
    const m = pages.mfd[Number(bezel[1]) as 0 | 1 | 2];
    const what = { PWR: "Display on or off", LUM: "Display dimmer", BRT: "Display brighter", CTRS: "Display: day or night", knob: "" }[
      bezel[2]!
    ];
    if (bezel[2] === "knob") return { name: t(m.page === "FND" ? "Heading: turn, set; push, hold" : "Map range"), state: "", key: null };
    if (what) return { name: t(what), state: "", key: null };
    const k = m.on ? keysOf(m)[bezel[2]!] : undefined;
    return { name: k ? k.text : t("Nothing on this key now"), state: "", key: null };
  }
  const raw = (c.label ?? "").replace(/: %s$/, "");
  const v = c.labelProp !== undefined ? Number(P[c.labelProp] ?? 0) : null;
  const at = v === null ? "" : (c.states?.[String(Math.round(v * 1000) / 1000)] ?? "");
  const turned = c.type === "knob" && v !== null && !c.states && Math.abs(v) <= 1 ? `${Math.round(v * 100)} %` : "";
  // (no key of its own for the landing light: the wheel, « Engines & systems »)
  const key = /^Autopilot disconnect/.test(raw) ? "'" : null;
  return { name: nameOf(raw), state: at || turned, key };
}
