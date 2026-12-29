// An aircraft's systems from a crew tablet (docs/PLAN-CREW-COCKPIT.md CK3 — « pages systèmes vivantes, pannes et checklists, actions des
// checklists »): what the pilot's game sends (the A320's ECAM — its E/WD, memos, STATUS, master lights, failures —, its SD's figures, the
// damage by zones), and what a crew member may do: an ECAM procedure's line done (a320/ecam-acts.ts: the overhead's switch it names,
// checked against the E/WD as it is now — the line still there, still cyan, still that text), the ECAM's control panel (CLR, RCL, STS,
// EMER CANC, the master lights), the extinguisher (controller/damage.ts — the F-35's bottle, the A320's agents). One place for the crew's
// orders (ui/crew-exec.ts sys.ecam, sys.extinguish) and TARS's (ai/game-tools.ts ecam, flight_action).

import { tf } from "../i18n";
import { ECAM_PROPS, ecamAction, type EcamRow } from "../a320/ecam-acts";
import { failureById } from "../a320/failures";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import type { InstrumentJsys } from "../net/instruments";

export const ECAM_BUTTONS = ["clr", "rcl", "sts", "emerCanc", "masterWarn", "masterCaut"] as const;
export type EcamButton = (typeof ECAM_BUTTONS)[number];

const rowsOf = (L: { text: string; colour: string }[]): EcamRow[] => L.map((l) => ({ t: l.text, c: l.colour }));

/** The E/WD's left lines now (the warnings and their procedures), the A320's; [] elsewhere. */
export function ecamRows(c: CameraController): EcamRow[] {
  return fleet.active === "a320" && c.a320Ecam ? rowsOf(c.a320Ecam.left()) : [];
}

/** The aircraft's systems now (null: not an aircraft with any — an untouched F-35 has none to say). */
export function jsysState(c: CameraController): InstrumentJsys | null {
  const a320 = fleet.active === "a320" && !!c.a320Ecam;
  const D = c.craftDamage;
  if (!a320 && !D) return null;
  let ecam: InstrumentJsys["ecam"] = null;
  if (a320 && c.a320Ecam) {
    const E = c.a320Ecam;
    const S = E.status();
    ecam = {
      ew: ecamRows(c),
      memo: rowsOf(E.right()),
      sts: { left: rowsOf(S.left), right: rowsOf(S.right) },
      mw: E.masterWarning,
      mc: E.masterCaution,
      page: E.sdPage,
      fails: [...(c.a320Fail?.active ?? [])].map((id) => {
        const F = failureById(id);
        return { id, name: F?.name ?? id, cat: F?.cat ?? "" };
      }),
    };
  }
  let dmg: InstrumentJsys["dmg"] = null;
  if (D) {
    const F = c.damageFx();
    dmg = {
      hp: { ...D.hp },
      fire: D.eng.map((e) => e.fire !== null),
      out: D.eng.map((e) => e.out),
      bottles: D.bottles,
      leak: F.leak,
      gearJammed: F.gearJammed,
    };
  }
  // (the A320's SD figures — its engines, tanks, hydraulics, buses)
  const A = a320 ? c.a320 : null;
  const Sy = a320 ? c.a320Sys : null;
  const figs: InstrumentJsys["a320"] =
    A && Sy
      ? {
          eng: A.engines.map((e) => ({
            n1: Math.round(e.n1 * 10) / 10,
            n2: Math.round(e.n2 * 10) / 10,
            egt: Math.round(e.egt),
            ff: Math.round(e.ff * 3600),
            on: e.running,
          })),
          tanks: A.tanks.map((k) => Math.round(k)),
          hyd: (["green", "blue", "yellow"] as const).map((k) => Math.round(Sy.psi(k))),
          bus: Object.fromEntries(["ac-1", "ac-2", "ac-ess", "dc-1", "dc-2", "dc-ess"].map((k) => [k, Math.round(Sy.bus(k))])),
        }
      : null;
  return { a320: figs, ecam, dmg };
}

/** An ECAM procedure's line done (its index on the E/WD and its text, as the tablet saw them). What was done, or why not. */
export function ecamDo(c: CameraController, a: { line: number; text: string }): string | { ok: false; note: string } {
  if (fleet.active !== "a320" || !c.a320Ecam) return { ok: false, note: tf("The ECAM: the A320's") };
  const rows = ecamRows(c);
  // (the line as the tablet saw it: its index moved — a warning cleared above —, found again by its text)
  const i = rows[a.line]?.t === a.text ? a.line : rows.findIndex((r) => r.t === a.text);
  if (i < 0) return { ok: false, note: tf("No longer on the ECAM: {0}", a.text.trim()) };
  const D = ecamAction(rows, i);
  if (!D) return { ok: false, note: tf("Not a switch: {0}", a.text.trim()) };
  if (D.kind === "pilot") return { ok: false, note: tf("{0}: the pilot's hand (the thrust levers)", D.what) };
  const P = c.a320Props;
  for (const s of D.set) {
    if (!ECAM_PROPS.has(s.prop)) return { ok: false, note: tf("Not an ECAM switch: {0}", s.prop) };
    P[s.prop] = s.value;
    // (a pushbutton let go once the systems have seen it pressed — controller/a320.ts: its next press another edge)
    if (s.pulse) (c.a320Pulses ??= []).push(s.prop);
  }
  return D.what;
}

/** The ECAM's control panel and the master lights. */
export function ecamPress(c: CameraController, b: EcamButton): string | { ok: false; note: string } {
  if (fleet.active !== "a320" || !c.a320Ecam) return { ok: false, note: tf("The ECAM: the A320's") };
  c.a320Ecam.button(b);
  return {
    clr: "ECAM CLR",
    rcl: "ECAM RCL",
    sts: "ECAM STS",
    emerCanc: "EMER CANC",
    masterWarn: "MASTER WARN off",
    masterCaut: "MASTER CAUT off",
  }[b];
}
