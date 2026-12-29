/**
 * Pure logic & plain-language status/coaching generator for the Visual Copilot Deck
 * (`src/ui/visual-assist.ts`). Zero DOM dependencies — 100% unit-testable.
 */
import type { FcuAsk } from "../controller/fcu-acts";
import type { Text } from "../i18n";

export type VisualCraftKind = "a320" | "f35" | "space";

export interface VisualAssistSnapshot {
  kind: VisualCraftKind;
  vesselName: string;
  onGround: boolean;
  aglFt: number;
  iasKt: number;
  anyAuto: boolean;
  // A320
  a320?: {
    ap: boolean;
    athr: boolean;
    fd1: boolean;
    fd2: boolean;
    loc: boolean;
    appr: boolean;
    exped: boolean;
    vert: string;
    lat: string;
    spd: number;
    spdManaged: boolean;
    /** the speed's window in Mach (null: in knots) */
    mach: number | null;
    hdg: number;
    alt: number;
    vs: number;
    /** the vertical window in degrees of path (null: in ft/min) */
    fpa: number | null;
    flapLever: number;
    gearDown: boolean;
    speedBrake: number;
    spoilersArmed: boolean;
    autobrake: number;
    reverse: boolean;
    park: boolean;
    easyTakeoff: boolean;
    route: boolean;
    throttle: number;
  };
  // F-35
  f35?: {
    ap: boolean;
    athr: boolean;
    hdg: number | null;
    alt: number | null;
    spd: number | null;
    nav: boolean;
    ils: boolean;
    stovl: boolean;
    ab: boolean;
    gearDown: boolean;
    flaps: number;
    airBrake: number;
    recovering: boolean;
    autoTakeoff: boolean;
  };
  // Spacecraft
  space?: {
    sas: boolean;
    assist: boolean;
    hold: string;
    auto: string;
    rcsMode: "rotate" | "translate";
    hasRing: boolean;
    ringRpm: number;
    recovering: boolean;
    docked: boolean;
  };
}

export interface VisualStatusText {
  summary: Text;
  nextTip: Text | null;
}

type A320Snap = NonNullable<VisualAssistSnapshot["a320"]>;

/** What each button of the deck's FCU asks of the A320's own (controller/fcu-acts.ts fcuAct: typed — a name the FCU does not know
 *  does not compile. Before 29 Dec 2026 it sent the cockpit's Nasal calls by their text: FD, LOC and APPR were none of them). */
export const A320_FCU = {
  ap1: () => [{ button: "ap1" }],
  athr: () => [{ button: "athr" }],
  // (both flight directors as one lamp: the lit ones out, else both on)
  fd: (a) => (["fd1", "fd2"] as const).filter((k) => a[k] === (a.fd1 || a.fd2)).map((button) => ({ button })),
  loc: () => [{ button: "loc" }],
  appr: () => [{ button: "appr" }],
  exped: () => [{ button: "exped" }],
  spdDown: (a) => [{ knob: "spd", op: "turn", n: a.mach === null ? -10 : -1 }],
  spdUp: (a) => [{ knob: "spd", op: "turn", n: a.mach === null ? 10 : 1 }],
  spdPush: () => [{ knob: "spd", op: "push" }],
  spdPull: () => [{ knob: "spd", op: "pull" }],
  hdgDown: () => [{ knob: "hdg", op: "turn", n: -10 }],
  hdgUp: () => [{ knob: "hdg", op: "turn", n: 10 }],
  hdgPush: () => [{ knob: "hdg", op: "push" }],
  hdgPull: () => [{ knob: "hdg", op: "pull" }],
  // (a thousand feet whatever the knob's own step, 100 or 1 000)
  altDown: (a) => [{ knob: "alt", op: "set", value: a.alt - 1000 }],
  altUp: (a) => [{ knob: "alt", op: "set", value: a.alt + 1000 }],
  altPush: () => [{ knob: "alt", op: "push" }],
  altPull: () => [{ knob: "alt", op: "pull" }],
  vsDown: () => [{ knob: "vs", op: "turn", n: -5 }],
  vsUp: () => [{ knob: "vs", op: "turn", n: 5 }],
  vsPush: () => [{ knob: "vs", op: "push" }],
  vsPull: () => [{ knob: "vs", op: "pull" }],
} satisfies Record<string, (a: A320Snap) => FcuAsk[]>;
export type A320FcuKey = keyof typeof A320_FCU;

const FLAP_NAMES = ["UP", "1+F", "2", "3", "FULL"] as const;

export function describeCraftStatus(s: VisualAssistSnapshot): VisualStatusText {
  if (s.kind === "a320" && s.a320) {
    const a = s.a320;
    const frParts: string[] = [];
    const enParts: string[] = [];

    if (a.easyTakeoff) {
      frParts.push("Décollage facile actif (CONF 1+F · TOGA · rotation auto)");
      enParts.push("Easy take-off active (CONF 1+F · TOGA · auto rotation)");
    } else if (s.onGround) {
      frParts.push(a.park ? "Au sol · Frein de parc serré" : "Au sol · Frein de parc desserré");
      enParts.push(a.park ? "On ground · Parking brake set" : "On ground · Parking brake released");
    } else {
      frParts.push(a.ap ? "AP1 engagé" : "Pilotage manuel (AP1 off)");
      enParts.push(a.ap ? "AP1 engaged" : "Manual flight (AP1 off)");
      frParts.push(`Latéral : ${a.lat} (${String(Math.round(a.hdg)).padStart(3, "0")}°)`);
      enParts.push(`Lateral: ${a.lat} (${String(Math.round(a.hdg)).padStart(3, "0")}°)`);
      frParts.push(`Vertical : ${a.vert} (${Math.round(a.alt)} ft)`);
      enParts.push(`Vertical: ${a.vert} (${Math.round(a.alt)} ft)`);
      frParts.push(a.athr ? `A/THR actif (${Math.round(a.spd)} kt ${a.spdManaged ? "géré" : "sélecté"})` : "Poussée manuelle");
      enParts.push(a.athr ? `A/THR active (${Math.round(a.spd)} kt ${a.spdManaged ? "managed" : "selected"})` : "Manual thrust");
    }

    let nextTip: Text | null = null;
    if (s.onGround && !a.easyTakeoff) {
      nextTip = {
        fr: "Astuce : cliquez « Décollage facile » (ou touche U) pour décoller automatiquement, ou réglez Volets 1+F, desserrez le frein de parc et mettez TOGA.",
        en: "Tip: click “Easy take-off” (or press U) for guided takeoff, or set Flaps 1+F, release park brake and apply TOGA.",
      };
    } else if (!s.onGround && !a.ap && s.aglFt < 120) {
      nextTip = {
        fr: `AP1 disponible au-dessus de 100 ft sol (actuellement ${Math.round(s.aglFt)} ft). Gardez le nez à +12° et rentrez le train (G).`,
        en: `AP1 available above 100 ft AGL (currently ${Math.round(s.aglFt)} ft). Hold +12° pitch and retract gear (G).`,
      };
    } else if (!s.onGround && a.gearDown && s.aglFt > 150 && s.iasKt > 140) {
      nextTip = {
        fr: "Train encore sorti en montée — cliquez « Train (G) » pour le rentrer.",
        en: "Landing gear still down in climb — click “Gear (G)” to retract.",
      };
    } else if (!s.onGround && a.ap) {
      nextTip = {
        fr: "FCU : Pousser = mode géré (suit le plan de vol) · Tirer = mode sélecté (suit votre valeur). Backspace coupe tout.",
        en: "FCU: Push = managed (follows flight plan) · Pull = selected (follows your value). Backspace releases all.",
      };
    } else if (!s.onGround && a.flapLever > 0 && s.iasKt > 210) {
      nextTip = {
        fr: `Volets sur ${FLAP_NAMES[a.flapLever] ?? a.flapLever} à ${Math.round(s.iasKt)} kt — rentrez les volets (la roue : Configuration) pour accélérer.`,
        en: `Flaps at ${FLAP_NAMES[a.flapLever] ?? a.flapLever} at ${Math.round(s.iasKt)} kt — retract the flaps (the wheel: Configuration) to accelerate.`,
      };
    }

    return {
      summary: { fr: frParts.join(" · "), en: enParts.join(" · ") },
      nextTip,
    };
  }

  if (s.kind === "f35" && s.f35) {
    const f = s.f35;
    const active: string[] = [];
    if (f.autoTakeoff) active.push("Auto T/O");
    if (f.recovering) active.push("Recovery");
    if (f.ils) active.push("ILS");
    if (f.nav) active.push("NAV");
    if (f.hdg !== null) active.push(`HDG ${Math.round(f.hdg)}°`);
    if (f.alt !== null) active.push(`ALT ${Math.round(f.alt)} m`);
    if (f.spd !== null) active.push(`SPD ${Math.round(f.spd)} m/s`);
    if (f.stovl) active.push("STOVL");
    if (f.ab) active.push("A/B");
    const fr = active.length ? `Engagés : ${active.join(" · ")}` : s.onGround ? "Au sol · Pilotage manuel" : "En vol · Pilotage manuel";
    const en = active.length ? `Engaged: ${active.join(" · ")}` : s.onGround ? "On ground · Manual flight" : "In flight · Manual flight";
    const nextTip: Text | null = s.onGround
      ? { fr: "Cliquez « Décollage auto (U) » ou mettez pleine poussée.", en: "Click “Auto take-off (U)” or apply full throttle." }
      : active.length
        ? {
            fr: "Cliquez une pastille pour basculer un mode, ou Backspace pour tout couper.",
            en: "Click any pill to toggle a mode, or Backspace to release all.",
          }
        : { fr: "Engagez HDG / ALT / SPD ou NAV pour stabiliser le vol.", en: "Engage HDG / ALT / SPD or NAV to stabilize flight." };
    return { summary: { fr, en }, nextTip };
  }

  if (s.kind === "space" && s.space) {
    const sp = s.space;
    const active: string[] = [];
    if (sp.docked) active.push("DOCKED");
    if (sp.sas) active.push("SAS");
    if (sp.assist) active.push("ASSIST");
    if (sp.hold !== "none") active.push(`HOLD ${sp.hold.toUpperCase()}`);
    if (sp.auto !== "none") active.push(`AUTO ${sp.auto.toUpperCase()}`);
    if (sp.recovering) active.push("RECOVER");
    const fr = active.length
      ? `Actifs : ${active.join(" · ")} · RCS ${sp.rcsMode === "translate" ? "Translation" : "Rotation"}`
      : "Vol libre manuel";
    const en = active.length
      ? `Active: ${active.join(" · ")} · RCS ${sp.rcsMode === "translate" ? "Translate" : "Rotate"}`
      : "Manual free flight";
    const nextTip: Text | null = sp.docked
      ? {
          fr: "Amarré — utilisez les commandes d'amarrage ou désamarrez pour manœuvrer.",
          en: "Docked — use docking controls or undock to maneuver.",
        }
      : {
          fr: "SAS stabilise la rotation (T) · Prograde/Rétrograde orientent le vaisseau · Backspace coupe tous les autopilotes.",
          en: "SAS stabilizes rotation (T) · Prograde/Retrograde orient the craft · Backspace releases all autopilots.",
        };
    return { summary: { fr, en }, nextTip };
  }

  return { summary: { fr: s.vesselName, en: s.vesselName }, nextTip: null };
}
