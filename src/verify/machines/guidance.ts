// The jet's guidance as a declared machine (docs/PLAN-VERIFICATION-REELLE.md, V2b). Built from the game's own arbiter table
// (controller/guidance.ts GUIDANCE — the code that executes): its states are the one automation flying the jet, per craft, and the
// abandoned jet; its events the orders. The real-code explorer (tests/verify/flight-explore.test.ts) checks every step the real
// controller takes is one of its edges: the code refines the machine.
//
// Why a declared machine and not one `guidance` field in place of the 15 (the first idea of V2b): the 15 are read by ~500 lines of
// the game (HUD, saves, network, cockpit), two of them compose by design (the refuelling's rendezvous, the war autopilot's own
// landing), and the arbiter already makes "two at once" unreachable from every start — proved by the explorer, FLT-1. The machine
// adds what the field would have given the reader: one graph of what may follow what, checked against the real code.
import { GUIDANCE, type GuidanceId, guidanceComposed, guidanceOn } from "../../controller/guidance";
import type { CameraController } from "../../controls";
import { fleet } from "../../fleet";
import { defineMachine, type Transition } from "../machine";

type Craft = "f35" | "a320";
const IDS = GUIDANCE.map((g) => g.id);
const ON_A320 = GUIDANCE.filter((g) => !g.f35Only).map((g) => g.id);
/** The orders that are toggles: given again, they let their automation go (intercept.ts icptStart, jetmodes.ts tankerStart
 *  without options, warauto.ts warAutoSet without an argument) — found by the explorer at depth 3, 8 Dec 2026. */
const TOGGLES: readonly GuidanceId[] = ["icpt", "aar", "warAuto", "rwy"];
/** The toggles whose « off » is asked before anything can refuse them (warauto.ts warAutoSet: its `want` first; runwaytakeoff.ts:
 *  the arbiter's refusal cannot refuse the F-35 it flies): given again, always let go — never « refused » (V11 lot 5). */
const ALWAYS_OFF: readonly GuidanceId[] = ["warAuto", "rwy"];
/** The automations an « other » order lets go on the F-35: its autopilot key (controller/jet.ts jetToggle: the formation and the
 *  intercept given back to the holds; a break's, a hold's flying let go with them — NAV's direct-to too, which engages it: the
 *  coast's probe saw the intercept let go so), and the modes' off (jetmodes.ts modesOff — the menu's « Modes off », TARS's
 *  jet_mode off, the crew's « ap.mode off » and its « tankerOff »: the orbit and the refuelling; the crew's explorer caught the
 *  first narrowing, without them). The others — the terrain following, the STOVL, the A320's FMGC keys, a spacecraft's functions
 *  — let none go: the machine's « or idle » from every state was edges the code never takes (V11 lot 5). */
const OTHER_LETS_GO: readonly GuidanceId[] = ["form", "icpt", "hold", "break", "orbit", "aar"];
/** The automations that fly only a jet in the air (the arbiter's `airborne`: refused while rolling, FLT-8), and the orders that
 *  start only from the ground — the runway's run, the B's take-off from the deck (the catapult is not one: it sets the jet on
 *  its shuttle, from the air too — a new flight). From the first, the second can only be refused: the jet is in the air (V11 lot
 *  2: 14 edges the code cannot take, found by the coverage). */
const AIR_ONLY: readonly GuidanceId[] = GUIDANCE.filter((g) => g.airborne).map((g) => g.id);
/** The jet under them is in the air: the air-only ones; the B's deck landing — begun in the air (deckland.ts deckLand refuses a
 *  jet rolling, standing or on a deck) and ended at its touchdown (deckOff), it never flies a jet on the ground —; the formation —
 *  joined in the air (a room's on the ground places the jet beside its leader, in his air: netsession.ts formation), let go on the
 *  ground once its placing's grace is over (jet.ts jetStep: « Formation off — on the ground ») (V11 lot 5: nine edges of a
 *  formation on the ground, no world could reach them — the probes on the runway and the deck were refused). */
const IN_THE_AIR: readonly GuidanceId[] = [...AIR_ONLY, "deck", "form"];
const GROUND_STARTS: readonly GuidanceId[] = ["rwy", "sto"];
/** The orders refused only off the air (besides the A320 and the ejected jet): tankerStart, aeroStart, breakStart, holdStart,
 *  orbitStart, recoverStart ask nothing else. Given while an air-only automation flies — the jet in the air —, they take it: the
 *  machine's « or refused » there was 36 edges the code cannot take (V11 lot 2). Should one of them gain a condition in the air
 *  (a height for the figures…), the explorer's refinement sees a step outside the machine: widen it then, on purpose. */
const REFUSED_ONLY_ON_GROUND: readonly GuidanceId[] = ["aar", "aero", "break", "hold", "orbit", "recover"];
/** The F-35's version each automation is for (the arbiter's `variant`): in a state of one version's automation, the jet is that
 *  version — no action changes it —, so the other version's orders can only be refused (V11 lot 4: the C's catapult and wires
 *  could not take the B's deck landing or deck take-off, nor the reverse). */
const VARIANT = new Map(GUIDANCE.filter((g) => g.variant).map((g) => [g.id, g.variant!] as const));
/** The carrier's automations: under them the jet is on a deck or off it in the air — never on a runway, so the runway's take-off
 *  is only refused there (V11 lot 4: runwayTakeoff gives way on a deck since — controller/runwaytakeoff.ts onCarrier). */
const CARRIER_OWNED: readonly GuidanceId[] = ["cat", "sto", "deck", "trap"];

export type GuidanceState = `${Craft}:idle` | `${Craft}:${GuidanceId}` | "ejected";
export type GuidanceEvent = `take:${GuidanceId}` | "end" | "release" | "eject" | "switch:a320" | "switch:f35" | "other";

const states: GuidanceState[] = [
  "f35:idle",
  ...IDS.map((id) => `f35:${id}` as const),
  "a320:idle",
  ...ON_A320.map((id) => `a320:${id}` as const),
  "ejected",
];
const events: GuidanceEvent[] = [
  ...IDS.map((id) => `take:${id}` as const),
  "end",
  "release",
  "eject",
  "switch:a320",
  "switch:f35",
  "other",
];

const T: Transition<GuidanceState, GuidanceEvent>[] = [];
for (const s of states) {
  if (s === "ejected") continue;
  const craft = s.slice(0, s.indexOf(":")) as Craft;
  const idle = `${craft}:idle` as const;
  for (const id of IDS) {
    const may = craft === "f35" || ON_A320.includes(id);
    if (s === `${craft}:${id}` && TOGGLES.includes(id)) {
      T.push({
        from: s,
        event: `take:${id}`,
        to: ALWAYS_OFF.includes(id) ? [idle] : ["=", idle],
        note: "a toggle: given again, it lets its automation go",
      });
      continue;
    }
    // (the war autopilot, its mission's objective a landing, engages its approach at its NEXT step, not as it is given — the « end »
    //  edge below: V11's coverage found « take:warAuto → ils/trap/deck » never taken from any of 14 states, the machine promising
    //  more than the code does)
    // (a figure is an activity too — controller/activity.ts, V10 lot 4: begun, it ended the mission the war autopilot needs; the
    //  war autopilot is refused from a figure — the edge left out, found by the coverage's ratchet, 9 Dec 2026)
    const blocked = s === "f35:aero" && id === "warAuto";
    const flying = IN_THE_AIR.some((a) => s === `${craft}:${a}`);
    const own = VARIANT.get(s.slice(s.indexOf(":") + 1) as GuidanceId);
    const otherVersion = !!own && !!VARIANT.get(id) && VARIANT.get(id) !== own;
    // (and the reverse: the runway's run is never on a deck — the B's deck take-off, from it, only refused —; nor the ILS: it lands
    //  on a runway, a carrier's recovery is the wires' or the deck's — ils.ts —, so the deck's take-off is only refused under it)
    const atSea =
      (id === "rwy" && CARRIER_OWNED.some((a) => s === `${craft}:${a}`)) ||
      (id === "sto" && (s === `${craft}:rwy` || s === `${craft}:ils`));
    const aloft = (GROUND_STARTS.includes(id) && flying) || otherVersion || atSea;
    const sure = REFUSED_ONLY_ON_GROUND.includes(id) && flying && s !== `${craft}:${id}` && may && !blocked;
    T.push({
      from: s,
      event: `take:${id}`,
      to: sure ? [`${craft}:${id}` as GuidanceState] : may && !blocked && !aloft ? [`${craft}:${id}` as GuidanceState, "="] : ["="],
      note: blocked
        ? "the war autopilot wants a mission: a figure begun has ended it"
        : aloft
          ? otherVersion
            ? "the other F-35 version's order, asked in this version's automation: refused"
            : atSea
              ? "the runway's take-off, asked at sea (a deck, or off it in the air): refused"
              : "a start from the ground, asked of a jet an air automation flies: refused"
          : sure
            ? "an order refused only off the air, given in the air: it alone flies"
            : may
              ? "the last order wins: it alone flies — or it is refused (no runway, no carrier near…) and nothing changes"
              : "the F-35's: refused on the A320",
    });
  }
  T.push({
    from: s,
    event: "end",
    // (the war autopilot reaching its landing objective: its approach engaged under it — WAR_LANDING)
    to: s === "f35:warAuto" ? ["=", idle, "f35:ils", "f35:trap", "f35:deck"] : ["=", idle],
    note: "a moment of flight: the automation flies on, or ends by itself (the war autopilot: begins its landing)",
  });
  T.push({ from: s, event: "release", to: [idle], note: "Backspace: everything let go" });
  const apHeld = craft === "f35" && OTHER_LETS_GO.some((a) => s === `f35:${a}`);
  T.push({
    from: s,
    event: "other",
    to: apHeld ? ["=", idle] : ["="],
    note: apHeld
      ? "the autopilot's key, or the modes' off, lets it go; the other orders leave it"
      : "the AP, NAV, the STOVL, terrain following: they leave it flying",
  });
  T.push({ from: s, event: "eject", to: craft === "f35" ? ["ejected"] : ["="], note: "the A320 has no ejection seat" });
  T.push({ from: s, event: "switch:a320", to: craft === "a320" ? ["="] : ["a320:idle"], note: "a craft changed carries nothing over" });
  T.push({ from: s, event: "switch:f35", to: craft === "f35" ? ["="] : ["f35:idle"], note: "a craft changed carries nothing over" });
}
for (const id of IDS) T.push({ from: "ejected", event: `take:${id}`, to: ["="], note: "the abandoned jet flies nothing more" });
T.push({ from: "ejected", event: "end", to: ["="] });
T.push({ from: "ejected", event: "release", to: ["="] });
T.push({ from: "ejected", event: "other", to: ["="] });
T.push({ from: "ejected", event: "eject", to: ["="] });
T.push({ from: "ejected", event: "switch:a320", to: ["a320:idle", "="], note: "another craft of the fleet taken (or refused)" });
T.push({ from: "ejected", event: "switch:f35", to: ["="] });

export const GUIDANCE_MACHINE = defineMachine<GuidanceState, GuidanceEvent>({
  id: "guidance",
  text: "The one automation flying the jet's path, per craft, and the abandoned jet — implemented by controller/guidance.ts takeGuidance.",
  initial: "f35:idle",
  states,
  events,
  transitions: T,
});

/** The real controller's guidance state, as the machine names it ("f35:ils+orbit" — not a state of the machine — when two fly). */
export function guidanceStateOf(c: CameraController): string {
  if (c.ejection) return "ejected";
  const on = guidanceOn(c).filter((id) => !guidanceComposed(c, id));
  return `${fleet.active}:${on.length ? on.join("+") : "idle"}`;
}
