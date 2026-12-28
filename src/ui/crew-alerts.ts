// The alerts the pilot's own HUD lights, for the crew's annunciator (docs/PLAN-CREW-TOUS-APPAREILS.md L1): the same ones, by the same rule
// (ui/hud/alerts.ts alertsOf) — a helicopter's its own, the Shuttle's lights, a spacecraft's systems —, their words in both languages
// whichever the pilot plays in; why one is on and what to do, asked by a console that touches it. In the simulator only.
import type { CameraController } from "../controls";
import type { InstrumentAlert } from "../net/instruments";
import { type RangerStatus, rangerStatus } from "../game/status";
import { translateTo } from "../i18n";
import type { Info } from "./flighthud";
import { type Alert, alertsOf } from "./hud/alerts";
import { fmtDur } from "./hudkit";
import { unitsFor } from "./unitsys";

/** the words both ways, kept: a text is looked for among every phrase of the game once */
const said = new Map<string, { fr: string; en: string }>();
export function bothWords(s: string): { fr: string; en: string } {
  let w = said.get(s);
  if (!w) {
    if (said.size > 400) said.clear();
    w = { fr: translateTo(s, "fr"), en: translateTo(s, "en") };
    said.set(s, w);
  }
  return w;
}

/** those an aeroplane's `warn` words already say (ui/crew-feed.ts warnings) */
const TOLD = new Set(["stall", "gear", "bingo", "aoa", "failure", "fuel-low"]);

const alertsNow = (c: CameraController, i: Info, status: RangerStatus | null): Alert[] =>
  alertsOf({ ...i, status, animate: true, fmtM: (x: number) => fmtDur(x, c.s), fPress: unitsFor(c.s).fPress });

/** The alerts lit now, the gravest first (the warnings, the cautions: a state worth knowing only is no alarm). */
export const crewAlerts = (c: CameraController, i: Info, status: RangerStatus | null, warned: boolean): InstrumentAlert[] =>
  alertsNow(c, i, status)
    .filter((a) => a.level !== "advisory" && !(warned && TOLD.has(a.id)))
    .slice(0, 8)
    .map((a) => ({ id: a.id, lv: a.level === "warning" ? "warning" : "caution", ...bothWords(a.text) }));

/** Why each alert is on and what to do, asked by a console that touches one. */
export function crewAlertHelp(c: CameraController) {
  const i = c.flightInfo();
  return alertsNow(c, i, rangerStatus(c.s, c, i, c.nowTime()))
    .slice(0, 16)
    .map((a) => ({ id: a.id, why: bothWords(a.why), todo: bothWords(a.todo) }));
}
