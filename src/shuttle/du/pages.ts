// What the crew asks of the Shuttle's displays (docs/PLAN-NAVETTE-HELICOPTERES.md, N9): each display's menu and page, turned by its six edge
// keys (the Shuttle Crew Operations Manual, 2.7); the computers' pages asked on the three keyboards (2.6) — a scratch pad, SPEC … PRO,
// RESUME, SYS SUMM —, the left one feeding CRT 1 or 3, the right one CRT 2 or 3 as the centre panel's switches say, the aft one CRT 4. Pure.

import { EventTimer } from "../timers";
import type { SmPage } from "./sm";

export type MduShow = "pfd" | "orbit" | "oms" | "hyd" | "spi" | "dps" | "obc";
export type MduMenu = "main" | "flight" | "subsystem" | "dps" | "obc";
/** what a display's key asks of the Linux on-board computer: started, its console of the craft, its picture */
export type ObcAsk = "boot" | "tui" | "fb";
export type DpsPage = "main" | "horiz" | "rcs" | "rel" | "imu" | "trk" | SmPage;
export interface MduState {
  show: MduShow;
  menu: MduMenu;
}
export interface DpsState {
  page: DpsPage;
  /** the scratch pad's line, the message under it */
  pad: string;
  message: string;
}

const START: Record<string, MduState> = {
  L1: { show: "pfd", menu: "flight" },
  L2: { show: "spi", menu: "subsystem" },
  C1: { show: "dps", menu: "dps" },
  C2: { show: "oms", menu: "subsystem" },
  C3: { show: "dps", menu: "dps" },
  C4: { show: "dps", menu: "dps" },
  C5: { show: "hyd", menu: "subsystem" },
  R1: { show: "spi", menu: "subsystem" },
  R2: { show: "pfd", menu: "flight" },
  A6: { show: "dps", menu: "dps" },
  R11: { show: "orbit", menu: "flight" },
};
/** the display processor feeding each display's computer page: 1 to 4 */
export const IDP: Record<string, number> = { L1: 3, L2: 1, C1: 1, C2: 1, C3: 3, C4: 2, C5: 3, R1: 2, R2: 3, A6: 4, R11: 4 };

/** the menus' labels over the six keys (the first: up) */
export const MENUS: Record<MduMenu, { title: string; keys: string[] }> = {
  main: { title: "MAIN MENU", keys: ["", "FLT|INST", "SUBSYS|STATUS", "DPS", "OBC|LINUX", ""] },
  flight: { title: "FLIGHT INSTRUMENT MENU", keys: ["UP", "A/E|PFD", "ORBIT|PFD", "", "", ""] },
  subsystem: { title: "SUBSYSTEM MENU", keys: ["UP", "OMS|MPS", "HYD|APU", "SPI", "", ""] },
  dps: { title: "DPS MENU", keys: ["UP", "", "", "", "", ""] },
  obc: { title: "ON-BOARD COMPUTER", keys: ["UP", "ORDERS", "PICTURE", "", "", ""] },
};
const SHOWN: Partial<Record<MduMenu, (MduShow | null)[]>> = {
  flight: [null, "pfd", "orbit"],
  subsystem: [null, "oms", "hyd", "spi"],
};
/** the key lit: the page shown */
export const litKey = (s: MduState): number => SHOWN[s.menu]?.indexOf(s.show) ?? -1;

const SPECS: Record<string, DpsPage> = {
  ...{ "0": "main", "21": "imu", "22": "trk", "23": "rcs", "33": "rel", "50": "horiz", "94": "pdrs", "169": "rms" },
  ...{ "66": "env", "67": "elec", "68": "cryo", "78": "sm", "79": "sm2", "86": "apu", "88": "therm" },
};

export class MedsPages {
  /** its event timer (panels C2, F7, A4) */
  readonly timer = new EventTimer();
  readonly mdu: Record<string, MduState> = structuredClone(START);
  readonly dps: DpsState[] = [
    { page: "main", pad: "", message: "" },
    { page: "horiz", pad: "", message: "" },
    { page: "sm", pad: "", message: "" },
    { page: "main", pad: "", message: "" },
  ];
  /** « ITEM n EXEC » on a page, or « ITEM n +v » — each value after the first to the next item —: done, or not (deckgame.ts shuttleItem) */
  item: ((n: number, page: DpsPage, v?: number) => boolean) | null = null;
  /** « GPC/CRT g c EXEC »: that display processor given to that computer, or not (computers.ts giveCrt) */
  give: ((gpc: number, crt: number) => boolean) | null = null;
  /** the Linux on-board computer asked (docs/PLAN-LINUX-OBC.md, lot OBC-24) */
  obc: ((what: ObcAsk) => void) | null = null;

  /** An edge key (1…6) of a display: true when it did something. */
  edge(name: string, k: number): boolean {
    const s = this.mdu[name];
    if (!s) return false;
    if (k === 1) {
      if (s.menu === "main") return false;
      s.menu = "main";
      return true;
    }
    if (s.menu === "main") {
      const to = ([null, "flight", "subsystem", "dps", "obc"] as const)[k - 1];
      if (!to) return false;
      s.menu = to;
      s.show = to === "flight" ? "pfd" : to === "subsystem" ? "oms" : to;
      if (to === "obc") this.obc?.("boot");
      return true;
    }
    if (s.menu === "obc") {
      const what = ([null, "tui", "fb"] as const)[k - 1];
      if (what) this.obc?.(what);
      return !!what;
    }
    const show = SHOWN[s.menu]?.[k - 1];
    if (!show) return false;
    s.show = show;
    return true;
  }

  /** A key of a keyboard on a display processor (1…4): "0"…"9", "A"…"F", "+", "-", ".", or a command. */
  key(idp: number, k: string) {
    const D = this.dps[idp - 1];
    if (!D) return;
    if (k.length === 1) {
      if (D.pad.length < 28) D.pad += k;
      return;
    }
    switch (k) {
      case "CLEAR":
        D.pad = D.pad.endsWith(" ") ? "" : D.pad.slice(0, -1);
        break;
      case "MSG RESET":
      case "ACK":
        D.message = "";
        break;
      // (pressed again: the second one)
      case "SYS SUMM":
        D.page = D.page === "sm" ? "sm2" : "sm";
        break;
      case "RESUME":
        D.page = "main";
        D.pad = "";
        break;
      case "OPS":
      case "SPEC":
      case "ITEM":
      case "GPC/CRT":
      case "I/O RESET":
        D.pad = `${k} `;
        break;
      case "PRO": {
        const m = /^SPEC (\d+)$/.exec(D.pad);
        const page = m ? SPECS[String(Number(m[1]))] : undefined;
        if (page) D.page = page;
        else D.message = "ILLEGAL ENTRY";
        D.pad = "";
        break;
      }
      case "EXEC": {
        const G = /^GPC\/CRT (\d)(\d)$/.exec(D.pad.trim());
        if (G) {
          D.message = this.give?.(Number(G[1]), Number(G[2])) ? "" : "ILLEGAL ENTRY";
          D.pad = "";
          break;
        }
        const m = /^ITEM (\d+)((?:[+-]\d*\.?\d+)*)$/.exec(D.pad.trim());
        const values = m?.[2] ? m[2].match(/[+-][\d.]+/g)!.map(Number) : [undefined];
        D.message = m && this.item && values.every((v, k) => this.item!(Number(m[1]) + k, D.page, v)) ? "" : "ILLEGAL ENTRY";
        D.pad = "";
        break;
      }
    }
  }
}

/** A keyboard's object's key (« key_a.001 »): the keyboard (0 the left, 1 the right, 2 the aft one), its key; null: not one. */
export function keyOf(object: string): { board: 0 | 1 | 2; key: string } | null {
  const m = /^key_(.+?)(?:\.00([12]))?$/.exec(object);
  if (!m) return null;
  const NAMES: Record<string, string> = {
    fault: "FAULT SUMM",
    sys: "SYS SUMM",
    msg: "MSG RESET",
    ack: "ACK",
    gpc: "GPC/CRT",
    io_rst: "I/O RESET",
    item: "ITEM",
    exec: "EXEC",
    ops: "OPS",
    spec: "SPEC",
    rsm: "RESUME",
    clear: "CLEAR",
    pro: "PRO",
    plus: "+",
  };
  return { board: (m[2] ? Number(m[2]) : 0) as 0 | 1 | 2, key: NAMES[m[1]!] ?? m[1]!.toUpperCase() };
}
/** An edge key's object (« MFDC3_B2 »; the left ones « MFD1_ », « MFD2_ »): its display, its number; null: not one. */
export function edgeOf(object: string): { name: string; key: number } | null {
  const m = /^MFD([A-Z]*\d+)_B(\d)$/.exec(object);
  return m ? { name: /^\d/.test(m[1]!) ? `L${m[1]}` : m[1]!, key: Number(m[2]) } : null;
}
