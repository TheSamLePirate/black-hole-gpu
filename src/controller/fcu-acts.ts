// The A320's FCU as an action (docs/PLAN-CREW-COCKPIT.md CK2 — Sam: « FCU/MCP complets, chaque mode, chaque bouton, chaque
// présélection »): its four knobs turned, set, pushed (managed) or pulled (selected), its buttons (AP1, AP2, A/THR, LOC, APPR, EXPED,
// SPD/MACH, HDG-V/S / TRK-FPA, the altitude's step, the FDs) — the same FMGC calls as the cockpit's own FCU (a320/deckgame.ts deckCall) —,
// and what it shows: its windows, its lamps, the FMA's columns. One place for the crew console's order (ui/crew-exec.ts ap.fcu) and TARS's
// tool (ai/game-tools.ts jet_autopilot fcu*). Never the throttle levers.

import { tf } from "../i18n";
import { fleet } from "../fleet";
import type { CameraController } from "../controls";
import { Fmgc } from "../a320/fmgc/fmgc";
import type { FcuState } from "../net/instruments";

export type { FcuState };

export const FCU_KNOBS = ["spd", "hdg", "alt", "vs"] as const;
export const FCU_OPS = ["turn", "set", "push", "pull"] as const;
export const FCU_BUTTONS = ["ap1", "ap2", "athr", "loc", "appr", "exped", "spdMach", "trkFpa", "altStep", "fd1", "fd2"] as const;
export type FcuKnob = (typeof FCU_KNOBS)[number];
export type FcuOp = (typeof FCU_OPS)[number];
export type FcuButton = (typeof FCU_BUTTONS)[number];

/** An FCU ask: a knob and what is done to it (turn: `n` notches, + clockwise; set: its window to `value` — kt or Mach, °, ft, ft/min or
 *  ° of path —, a preselection as a turn makes), or a button pressed. */
export interface FcuAsk {
  knob?: FcuKnob;
  op?: FcuOp;
  n?: number;
  value?: number;
  button?: FcuButton;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** The FCU now (null: not the A320, or its FMGC not yet up). */
export function fcuState(c: CameraController): FcuState | null {
  if (fleet.active !== "a320") return null;
  const F = c.a320Fmgc;
  if (!F) return null;
  return {
    spd: F.spd,
    mach: F.mach,
    machMode: F.machMode,
    spdManaged: F.spdManaged,
    hdg: F.hdg,
    hdgManaged: F.hdgManaged,
    alt: F.alt,
    altStep: F.altStep,
    vs: F.vs,
    fpa: F.fpa,
    trkFpa: F.trkFpa,
    ap1: F.ap1,
    ap2: F.ap2,
    athr: F.athr,
    athrActive: F.athrActive,
    fd1: F.fd1,
    fd2: F.fd2,
    loc: F.locArm,
    appr: F.apprArm,
    exped: F.exped,
    thrust: F.thrust,
    vert: F.vert,
    vertArmed: [...F.vertArmed, ...(F.desArmed ? ["DES"] : [])].join(" "),
    lat: F.lat,
    latArmed: F.latArmed,
    phase: F.phase,
  };
}

/** An SI figure (m/s, a Mach under 1, °, m over the sea, m/s up, or a path's °) as the FCU's window reads it (kt, Mach, °, ft, ft/min). */
export function fcuWindow(c: CameraController, knob: string, v: number): number {
  const F = c.a320Fmgc;
  if (knob === "spd") return v < 1 ? v : v / 0.514444;
  if (knob === "alt") return v / 0.3048;
  if (knob === "vs") return F?.trkFpa ? v : (v / 0.3048) * 60;
  return v;
}

/** An FCU ask done on the A320's FMGC. What it did, or why not (`ok: false`). */
export function fcuAct(c: CameraController, a: FcuAsk): string | { ok: false; note: string } {
  if (fleet.active !== "a320") return { ok: false, note: tf("The FCU: the A320's") };
  const F = (c.a320Fmgc ??= new Fmgc());
  const i = c.a320FmgcIn ?? undefined;
  if (a.button) {
    const B = a.button;
    const before = JSON.stringify(fcuState(c));
    switch (B) {
      case "ap1":
        F.ap1Toggle(i);
        break;
      case "ap2":
        F.ap2Toggle(i);
        break;
      case "athr":
        F.athrToggle();
        break;
      case "loc":
        F.locToggle();
        break;
      case "appr":
        F.apprToggle();
        break;
      case "exped":
        F.expedToggle();
        break;
      case "spdMach":
        F.spdMachToggle(i);
        break;
      case "trkFpa":
        F.trkFpaToggle();
        break;
      case "altStep":
        F.altStepToggle();
        break;
      case "fd1":
        F.fd1 = !F.fd1;
        break;
      case "fd2":
        F.fd2 = !F.fd2;
        break;
    }
    // (an AP refused — on the ground before the take-off's RWY, under 100 ft after the lift-off —: said so)
    if ((B === "ap1" || B === "ap2") && JSON.stringify(fcuState(c)) === before)
      return { ok: false, note: tf("{0}: not now (5 s and 100 ft after the lift-off)", B.toUpperCase()) };
    const s = fcuState(c)!;
    const lamp: Record<FcuButton, () => string> = {
      ap1: () => `AP1 ${s.ap1 ? "on" : "off"}`,
      ap2: () => `AP2 ${s.ap2 ? "on" : "off"}`,
      athr: () => `A/THR ${s.athr ? "on" : "off"}`,
      loc: () => `LOC ${s.loc ? "armed" : "off"}`,
      appr: () => `APPR ${s.appr ? "armed" : "off"}`,
      exped: () => `EXPED ${s.exped ? "on" : "off"}`,
      spdMach: () => (s.machMode ? `MACH ${s.mach.toFixed(2)}` : `SPD ${s.spd} kt`),
      trkFpa: () => (s.trkFpa ? "TRK-FPA" : "HDG-V/S"),
      altStep: () => `ALT step ${s.altStep} ft`,
      fd1: () => `FD1 ${s.fd1 ? "on" : "off"}`,
      fd2: () => `FD2 ${s.fd2 ? "on" : "off"}`,
    };
    return lamp[B]();
  }
  const K = a.knob;
  if (!K) return { ok: false, note: tf("FCU: a knob or a button") };
  const op = a.op ?? (a.value !== undefined ? "set" : a.n !== undefined ? "turn" : "pull");
  const U = K.toUpperCase();
  if (op === "turn" || op === "set") {
    if (op === "turn") {
      const n = Math.round(clamp(Number(a.n ?? 1), -500, 500));
      if (K === "spd") F.spdTurn(n);
      else if (K === "hdg") F.hdgTurn(n);
      else if (K === "alt") F.altTurn(n);
      else F.vsTurn(n);
    } else {
      const v = Number(a.value);
      if (!Number.isFinite(v)) return { ok: false, note: tf("FCU {0}: a value", U) };
      // (set: the window to it, as so many notches would — the knob's own clamps and steps)
      if (K === "spd") {
        if (F.machMode) F.spdTurn(Math.round((clamp(v, 0.1, 0.99) - F.mach) / 0.01));
        else F.spdTurn(Math.round(clamp(v, 100, 399) - F.spd));
      } else if (K === "hdg") {
        const d = ((((Math.round(v) - F.hdg) % 360) + 540) % 360) - 180;
        F.hdgTurn(d);
      } else if (K === "alt") F.alt = clamp(Math.round(v / 100) * 100, 100, 49_000);
      else if (F.trkFpa) F.vsTurn(Math.round((clamp(v, -9.9, 9.9) - F.fpa) / 0.1));
      else F.vsTurn(Math.round((clamp(v, -6000, 6000) - F.vs) / 100));
    }
    const s = fcuState(c)!;
    const w =
      K === "spd"
        ? s.machMode
          ? `M ${s.mach.toFixed(2)}`
          : `${s.spd} kt`
        : K === "hdg"
          ? `${String(s.hdg).padStart(3, "0")}°`
          : K === "alt"
            ? `${s.alt} ft`
            : s.trkFpa
              ? `${s.fpa.toFixed(1)}°`
              : `${s.vs} ft/min`;
    return `FCU ${U} ${w}`;
  }
  if (op === "push") {
    if (K === "spd") F.spdPush();
    else if (K === "hdg") {
      if (!c.nav.route.wps.length || c.nav.route.wps.length < 2) return { ok: false, note: tf("HDG push (NAV): no flight plan") };
      F.hdgPush();
    } else if (K === "alt") F.altPush(i);
    else F.vsPush(i);
  } else {
    if (K === "spd") F.spdPull(i);
    else if (K === "hdg") F.hdgPull(i);
    else if (K === "alt") F.altPull(i);
    else F.vsPull(i);
  }
  const s = fcuState(c)!;
  return `FCU ${U} ${op === "push" ? "pushed" : "pulled"} — ${s.lat || "—"} / ${s.vert || "—"}${s.latArmed ? ` (${s.latArmed})` : ""}`;
}
