// The panel put in the game (docs/PLAN-PUPITRE-CPX.md §1): what a contact asks goes where the keys go — the same actions, the same refusals,
// the same words on the screen —, to the game's tools, checked as TARS's are, to the cockpit's switches, to the menus as a controller does.
import type { Tool } from "../ai/agent";
import { checkArgs } from "../ai/tool-schema";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import type { KeyAction } from "../input/keymap";
import { radAttitudeToDeg } from "../obc/sim-adapter";
import type { ObcTelemetry } from "../obc/types";
import type { Settings } from "../settings";
import { isLocalFlyer } from "../vessels";
import { PupitreHost } from "./host";
import { type PageState, Reading, senseView } from "./sense";
import type { Do, View } from "./view";

export interface PupitrePageDeps {
  camera: CameraController;
  settings: Settings;
  telemetry(): ObcTelemetry;
  page(): PageState;
  key(a: KeyAction, arg?: string): void;
  cockpit(id: "landingLights"): void;
  menu(what: "ok" | "next" | "back"): void;
  tools(): Tool[];
  /** an offline render running, the controls' menus open: nothing is asked of the craft; null: it may be */
  closed(): string | null;
  toast(text: string): void;
  setBright(percent: number): void;
}

/** what a tool says when it refuses, if it does: thrown, or `{ error }` alone or under the tool's own words (game-tools.ts act) */
function refusalOf(r: unknown): string | null {
  const o = r && typeof r === "object" ? (r as { error?: unknown; result?: unknown }) : null;
  const e = o?.error ?? (o?.result && typeof o.result === "object" ? (o.result as { error?: unknown }).error : undefined);
  return typeof e === "string" ? e : null;
}

export function askGame(d: PupitrePageDeps, what: Do, v: View): string | null {
  if ("menu" in what) return d.menu(what.menu), null;
  const closed = d.closed();
  if (closed) return d.toast(closed), closed;
  if ("key" in what) return d.key(what.key, what.arg), null;
  if ("cockpit" in what) return d.cockpit(what.cockpit), null;
  const args = what.args(v);
  if (!args) return "not now";
  const tool = d.tools().find((t) => t.name === what.tool);
  if (!tool) return `no tool ${what.tool}`;
  const chk = checkArgs(tool, args);
  if (!chk.ok) return chk.error;
  void (async () => {
    try {
      const no = refusalOf(await tool.run(chk.args, new AbortController().signal));
      if (no) d.toast(no);
    } catch (e) {
      d.toast(e instanceof Error ? e.message : String(e));
    }
  })();
  return null;
}

export function makePupitre(d: PupitrePageDeps): PupitreHost {
  const S = d.settings;
  const reading = new Reading(
    (now) => senseView(d.camera, S, d.telemetry(), d.page(), now),
    () => (d.camera.piloting && !isLocalFlyer(fleet.active) ? radAttitudeToDeg(d.camera.attitudeNow()) : null),
  );
  const P = new PupitreHost({
    view: (now) => reading.view(now),
    ask: (what, v) => {
      reading.asked(v.now);
      return askGame(d, what, v);
    },
    config: () => ({
      on: S.pupitre,
      bright: Math.round(S.pupitreBright * 2.55),
      autoLight: S.pupitreAutoLight,
      tilt: S.pupitreTilt,
      sound: S.pupitreSound,
    }),
    onBright: (x) => d.setBright(Math.min(Math.max(S.pupitreBright + Math.sign(x) * 4, 1), 100)),
    vessel: () => fleet.active,
    hidden: () => document.hidden,
  });
  // (the board tilted: a stick among the player's own, read each frame with them — input/devices.ts)
  d.camera.padControls.panel = () => (d.closed() ? null : P.stick());
  return P;
}

/** The panel for TARS and `__bh`: its state, its pages, its lights' test — never its port, which only the player's click opens. */
export function pupitreApi(P: PupitreHost) {
  return {
    status: () => P.status(),
    /** the pages of the moment and what A does on each */
    pages: () => P.pages(),
    /** the page put on (its id); null: the game's choice again. False: no such page now, or no panel there */
    page: (id: string | null) => P.page(id),
    test: () => P.test(),
  };
}
export type PupitreApi = ReturnType<typeof pupitreApi>;
