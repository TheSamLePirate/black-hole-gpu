// The orders a crew may give the Space Shuttle (docs/PLAN-CREW-TOUS-APPAREILS.md L3): what its launch control, its pilot's left hand, its
// flight engineer and its arm's operator do — never its sticks. Each is one of the Shuttle's own actions (the wheel's, its panels', TARS's
// tools), carried out by ui/crew-exec-shuttle.ts. SI and degrees; part of crewcmd.ts's catalogue.
import type { ActSpec } from "./crewcmd";

type W = { fr: string; en: string };
const W = (fr: string, en: string): W => ({ fr, en });
const pick = (words: Record<string, W>, k: unknown) => words[String(k)] ?? W(String(k), String(k));
const NUM = (minimum: number, maximum: number) => ({ type: "number", minimum, maximum }) as const;
const ONE = (words: Record<string, W>) => ({ type: "string", enum: Object.keys(words) }) as const;

/** its whole flights, by itself */
export const STS_PLANS: Record<string, W> = {
  orbit: W("jusqu’à son orbite", "up to its orbit"),
  iss: W("jusqu’à l’ISS, amarrée", "to the ISS, docked"),
  hubble: W("Hubble dans la soute", "Hubble into the bay"),
  letgo: W("Hubble relâché", "Hubble let go"),
  home: W("retour sur une piste", "home, on a runway"),
  stop: W("pilotage tout seul arrêté", "by itself: let go"),
};
/** its pad, its count (controller/launchpad.ts PadDo) */
export const STS_PAD: Record<string, W> = {
  place: W("posée sur son pas de tir", "set on its pad"),
  start: W("compte à rebours lancé", "count started"),
  station: W("compte vers l’ISS", "count for the ISS"),
  hold: W("compte suspendu", "count held"),
  resume: W("compte repris", "count resumed"),
  recycle: W("compte remis au début", "count recycled"),
  "all-clear": W("tours et bras écartés", "towers and arms clear"),
  "all-close": W("tours et bras refermés", "towers and arms closed"),
  "rss-open": W("tour tournante reculée", "rotating tower back"),
  "rss-close": W("tour tournante refermée", "rotating tower closed"),
  "arm-retract": W("passerelle d’équipage reculée", "crew arm back"),
  "arm-extend": W("passerelle d’équipage avancée", "crew arm out"),
  "hood-retract": W("coiffe d’oxygène levée", "oxygen hood up"),
  "hood-extend": W("coiffe d’oxygène posée", "oxygen hood on"),
  "lights-on": W("projecteurs du pas allumés", "pad lights on"),
  "lights-off": W("projecteurs du pas éteints", "pad lights off"),
  "lights-auto": W("projecteurs du pas selon le Soleil", "pad lights by the Sun"),
};
/** its climb */
export const STS_CLIMB: Record<string, W> = {
  auto: W("montée guidée", "climb guided"),
  srb: W("boosters largués", "boosters let go"),
  tank: W("réservoir largué", "tank let go"),
  engineOut: W("panne d’un moteur (exercice)", "an engine lost (training)"),
};
export const STS_ABORTS: Record<string, W> = {
  rtls: W("abandon RTLS : retour à Kennedy", "RTLS abort: back to Kennedy"),
  tal: W("abandon TAL : de l’autre côté de l’Atlantique", "TAL abort: across the Atlantic"),
  aoa: W("abandon AOA : un tour de la Terre", "AOA abort: once around"),
  ato: W("abandon ATO : orbite basse", "ATO abort: a low orbit"),
};
export const STS_ENGINES: Record<string, W> = {
  both: W("les deux moteurs orbitaux", "both orbital engines"),
  left: W("le moteur orbital gauche", "the left orbital engine"),
  right: W("le moteur orbital droit", "the right orbital engine"),
  rcs: W("les petits propulseurs arrière", "the aft thrusters"),
};
/** the orbital autopilot's buttons (controller/shuttleprop.ts DapButton) */
export const STS_DAP = [
  ...["auto", "inrtl", "lvlh", "free", "a", "b", "pri", "alt", "vern", "normz", "lowz", "highz"],
  ...["pitch-disc", "pitch-pulse", "yaw-disc", "yaw-pulse", "roll-disc", "roll-pulse"],
  ...["x-norm", "x-pulse", "y-norm", "y-pulse", "z-norm", "z-pulse"],
] as const;
/** its arm (controller/arm.ts ARM_ORDERS) */
export const STS_RMS: Record<string, W> = {
  deploy: W("bras sorti", "arm out"),
  approach: W("navette sous Hubble", "ship under Hubble"),
  grapple: W("Hubble saisi", "Hubble grappled"),
  berth: W("Hubble posé dans la soute", "Hubble berthed"),
  raise: W("Hubble levé", "Hubble raised"),
  release: W("Hubble lâché", "Hubble released"),
  leave: W("navette éloignée de Hubble", "ship backed away from Hubble"),
  stow: W("bras rangé", "arm stowed"),
  halt: W("bras arrêté", "arm stopped"),
  power: W("alimentation du bras", "arm power"),
  brakes: W("freins du bras", "arm brakes"),
  snare: W("collet du bras", "arm snare"),
  hands: W("bras aux mains du pilote", "arm in the pilot’s hands"),
  point: W("bras vers un point", "arm to a point"),
};
export const STS_CAMS = ["auto", "A", "B", "C", "D", "elbow", "wrist", "centre"] as const;
export const camName = (k: string): W =>
  pick({ auto: W("auto", "auto"), elbow: W("coude", "elbow"), wrist: W("poignet", "wrist"), centre: W("sas", "hatch") }, k);

const G = "shuttle" as const;
const onOff = (on: unknown): W => (on ? W("oui", "on") : W("non", "off"));
export const STS_ACTS = {
  "sts.self": {
    fam: G,
    params: { plan: ONE(STS_PLANS) },
    required: ["plan"],
    say: (a) => pick(STS_PLANS, a.plan),
  },
  "sts.pad": {
    fam: G,
    params: { do: ONE(STS_PAD), pad: { type: "string", enum: ["lc39a", "lc39b"] }, from: NUM(31, 540) },
    required: ["do"],
    say: (a) => {
      const w = pick(STS_PAD, a.do);
      const at = a.pad
        ? ` ${a.pad === "lc39b" ? "39B" : "39A"}`
        : a.from
          ? ` (T−${Math.floor(Number(a.from) / 60)}:${String(Math.round(Number(a.from)) % 60).padStart(2, "0")})`
          : "";
      return W(w.fr + at, w.en + at);
    },
  },
  "sts.climb": { fam: G, params: { do: ONE(STS_CLIMB) }, required: ["do"], say: (a) => pick(STS_CLIMB, a.do) },
  "sts.abort": { fam: G, params: { mode: ONE(STS_ABORTS) }, required: ["mode"], say: (a) => pick(STS_ABORTS, a.mode) },
  "sts.engines": {
    fam: G,
    params: { use: ONE(STS_ENGINES) },
    required: ["use"],
    say: (a) => {
      const w = pick(STS_ENGINES, a.use);
      return W(`poussées : ${w.fr}`, `burns: ${w.en}`);
    },
  },
  "sts.oms": {
    fam: G,
    params: { side: { type: "string", enum: ["left", "right"] }, on: { type: "boolean" } },
    required: ["side", "on"],
    say: (a) =>
      a.side === "left"
        ? W(`OMS gauche ${a.on ? "armé" : "coupé"}`, `left OMS ${a.on ? "armed" : "off"}`)
        : W(`OMS droit ${a.on ? "armé" : "coupé"}`, `right OMS ${a.on ? "armed" : "off"}`),
  },
  "sts.dap": {
    fam: G,
    params: { b: { type: "string", enum: STS_DAP } },
    required: ["b"],
    say: (a) => W(`DAP ${String(a.b).toUpperCase()}`, `DAP ${String(a.b).toUpperCase()}`),
  },
  "sts.fwd": {
    fam: G,
    params: { do: { type: "string", enum: ["arm", "dump", "off"] } },
    required: ["do"],
    say: (a) =>
      pick(
        {
          arm: W("vidange du RCS avant armée", "forward RCS dump armed"),
          dump: W("vidange du RCS avant", "forward RCS dump"),
          off: W("vidange du RCS avant arrêtée", "forward RCS dump off"),
        },
        a.do,
      ),
  },
  "sts.bay": {
    fam: G,
    params: { open: { type: "boolean" } },
    required: ["open"],
    say: (a) => (a.open ? W("portes de soute ouvertes", "payload bay doors open") : W("portes de soute fermées", "payload bay doors shut")),
  },
  "sts.chute": { fam: G, say: () => W("parachute de freinage", "drag chute") },
  // (« SPD BK/THROT »: the climb's power, the glide's speed brake — a lever, no stick; without a place: the computers')
  "sts.lever": {
    fam: G,
    params: { at: NUM(0, 1) },
    say: (a) =>
      a.at === undefined
        ? W("levier rendu aux calculateurs", "lever back to the computers")
        : W(`levier à ${Math.round(Number(a.at) * 100)} %`, `lever at ${Math.round(Number(a.at) * 100)} %`),
  },
  "sts.entryJets": {
    fam: G,
    params: { on: { type: "boolean" } },
    required: ["on"],
    say: (a) => (a.on ? W("propulseurs de lacet remis", "yaw jets on") : W("propulseurs de lacet coupés", "yaw jets off")),
  },
  // (`point`: the arm's end, X Y Z in inches in the ship's axes, then its pitch, yaw and roll in degrees — SPEC 94; never the ship's)
  "sts.rms": {
    fam: G,
    params: {
      do: ONE(STS_RMS),
      on: { type: "boolean" },
      ...{
        x: NUM(-3000, 3000),
        y: NUM(-3000, 3000),
        z: NUM(-3000, 3000),
        rp: NUM(-360, 360),
        ry: NUM(-360, 360),
        rr: NUM(-360, 360),
      },
    },
    required: ["do"],
    say: (a) => {
      const w = pick(STS_RMS, a.do);
      return a.on === undefined ? w : W(`${w.fr} : ${onOff(a.on).fr}`, `${w.en}: ${onOff(a.on).en}`);
    },
  },
  "sts.tv": {
    fam: G,
    params: { n: { ...NUM(1, 2), integer: true }, cam: { type: "string", enum: STS_CAMS } },
    required: ["n", "cam"],
    say: (a) => W(`moniteur ${a.n} : ${camName(String(a.cam)).fr}`, `monitor ${a.n}: ${camName(String(a.cam)).en}`),
  },
  "sts.sight": {
    fam: G,
    params: { at: { type: "string", enum: ["off", "aft", "fwd"] } },
    required: ["at"],
    say: (a) =>
      pick(
        {
          off: W("viseur éteint", "sight off"),
          aft: W("viseur vers le haut", "sight overhead"),
          fwd: W("viseur vers l’avant", "sight ahead"),
        },
        a.at,
      ),
  },
  "sts.align": {
    fam: G,
    params: { on: { type: "boolean" } },
    required: ["on"],
    say: (a) =>
      a.on ? W("centrales recalées sur les étoiles", "inertial units aligned on the stars") : W("recalage arrêté", "alignment let go"),
  },
  "sts.engineer": {
    fam: G,
    params: { on: { type: "boolean" } },
    required: ["on"],
    say: (a) =>
      a.on ? W("mécanicien de bord aux systèmes", "flight engineer on the systems") : W("systèmes à l’équipage", "systems to the crew"),
  },
  // (a switch of its panels by its id — shuttle/systems.ts SWITCHES —, to a place)
  "sts.switch": {
    fam: G,
    params: { id: { type: "string", maxLength: 64 }, at: { ...NUM(-1, 3), integer: true } },
    required: ["id", "at"],
    say: (a) => W(`interrupteur ${String(a.id).split("/").at(-1)} : ${a.at}`, `switch ${String(a.id).split("/").at(-1)}: ${a.at}`),
  },
  "sts.halon": {
    fam: G,
    params: { bay: { ...NUM(1, 3), integer: true } },
    required: ["bay"],
    say: (a) => W(`extincteur de la baie ${a.bay}`, `avionics bay ${a.bay} extinguisher`),
  },
  "sts.backup": {
    fam: G,
    params: { on: { type: "boolean" } },
    required: ["on"],
    say: (a) =>
      a.on ? W("calculateur de secours engagé", "backup computer engaged") : W("calculateur de secours dégagé", "backup computer off"),
  },
  "sts.bail": {
    fam: G,
    params: { confirm: { type: "boolean" } },
    required: ["confirm"],
    say: () => W("évacuation de l’équipage", "crew bails out"),
  },
} satisfies Record<string, ActSpec>;
