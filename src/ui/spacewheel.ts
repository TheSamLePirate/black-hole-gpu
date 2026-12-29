// The spacecraft's wheel (PLAN-VAISSEAUX X5): Tab held in the Ranger, the Lander, the Endurance — the F-35 has its
// own (main.ts jetWheel). Built from what the craft is and does now (its holds, its autopilots, its systems, its
// docking, its fleet), each craft its own: the Endurance's ring, the Lander's descent, the Ranger's aircraft entries
// only while it flies as a plane. Pure: the state and the actions in, the wheel's items out (ui/wheel.ts draws them).

import type { SpacecraftId, VesselId } from "../vessels";
import type { Auto, Hold } from "../pilot";
import type { DapButton } from "../controller/shuttleprop";
import type { ArmOrder } from "../controller/arm";
import type { AutoPlan } from "../controller/shuttleauto";
import type { ArmNow } from "./armcard";
import type { PadDo, PadNow } from "../controller/launchpad";
import type { Dap, Engines } from "../shuttle/propulsion";
import type { WheelItem } from "./wheel";

export type SpaceAssistLevel = "manual" | "realistic" | "assisted" | "beginner";
export type ComputerTab = "orbit" | "target" | "land" | "mission";

/** What the wheel reads of the flight now. */
export interface SpaceWheelState {
  vessel: SpacecraftId;
  /** the Ranger flown as a plane in the air (its aircraft entries back) */
  planeMode: boolean;
  /** the craft lands (the Lander, the Ranger): its gear, its descent */
  lands: boolean;
  sas: boolean;
  hold: Hold;
  auto: Auto;
  docked: boolean;
  rcsTranslate: boolean;
  gearDown: boolean;
  /** the Space Shuttle's (null: another craft): its payload bay doors asked open, its speed brake out, its drag chute out */
  /** the docking's own cameras: on, or not; none here: undefined */
  dockFilm?: boolean;
  /** the Shuttle's optical alignment sight: the eye behind it, or not; another craft: undefined */
  sight?: boolean;
  shuttle?: {
    bay: boolean;
    brake: boolean;
    chute: boolean;
    prop?: { engines: Engines; dap: Dap; mode: string; fwd?: boolean };
    pad?: PadNow;
    /** the crew may bail out now (controller/bailout.ts) */
    bail?: boolean;
    arm?: ArmNow | null;
    /** flown whole by itself: the plans it could fly from here, the one under way */
    itself?: { plans: AutoPlan[]; now: { plan: AutoPlan; say: string } | null };
    /** on orbit: its inertial units set right by the stars now, or not; undefined: not on orbit */
    aligning?: boolean;
  } | null;
  navLights: boolean;
  landingLights: boolean;
  /** the mission plan's burns */
  nodes: number;
  /** a low-thrust transfer planned, or flown */
  transfer: boolean;
  mapOpen: boolean;
  /** the Endurance's ring [rpm] (null: no ring) */
  ringRpm: number | null;
  /** the craft one can fly instead (the fleet's: docked to us, or near) */
  vessels: { id: VesselId; name: string }[];
  assist: SpaceAssistLevel;
  /** failures under way (X3) */
  failures: number;
  course: boolean;
  challenge: boolean;
  mission: boolean;
  route: boolean;
  ils: boolean;
  /** an aircraft's « Approach » sector (ui/approach-wheel.ts — PLAN-APPROCHES AP8): in place of the « ILS approach » item */
  approach?: WheelItem | null;
  /** in a room (N1: its fleet); another pilot's craft targeted: his name (its orders) */
  room?: boolean;
  netTarget?: string | null;
}

/** What its items do (main.ts's). */
export interface SpaceWheelActions {
  sas(): void;
  hold(h: Hold): void;
  auto(a: Auto): void;
  keep(): void;
  undock(): void;
  dockFilm?(): void;
  sight?(): void;
  refuel(): void;
  recover(): void;
  computer(tab: ComputerTab): void;
  missionPlan(): void;
  execute(): void;
  gear(): void;
  lights(which: "nav" | "landing"): void;
  rcsMode(): void;
  /** the Space Shuttle's: its payload bay doors, its speed brake, its drag chute */
  shuttle?(which: "bay" | "brake" | "chute"): void;
  /** its propulsion: the engines a burn uses; a button of its orbital autopilot (controller/shuttleprop.ts) */
  shuttleEngines?(e: Engines): void;
  bail?(): void;
  shuttleDap?(b: DapButton): void;
  /** its forward module emptied before the entry, or stopped */
  shuttleFwd?(on: boolean): void;
  /** its launch pad: set on it, its count, its towers and arms (controller/launchpad.ts padDo) */
  pad?(what: PadDo, o?: { pad?: string; from?: number }): void;
  /** the whole of it by itself (controller/shuttleauto.ts) */
  itself?(plan: AutoPlan | null): void;
  /** its arm: what it is asked, its cameras (controller/arm.ts armOrder) */
  arm?(what: ArmOrder): void;
  armView?(mount: "armEnd" | "armElbow" | "cabin"): void;
  /** its inertial units set right by two stars (controller/startrack.ts) */
  align?(): void;
  systems(): void;
  ack(): void;
  ring(dir: 1 | -1): void;
  nextTarget(): void;
  vessel(id: VesselId): void;
  /** the room's fleet (N1): its panel; an order to the pilot targeted */
  roomFleet?(): void;
  fleetOrder?(o: "come" | "hold" | "dock"): void;
  map(): void;
  place(): void;
  assist(level: SpaceAssistLevel): void;
  flightMode(): void;
  hudKind(): void;
  precision(): void;
  school(): void;
  challenges(): void;
  missions(): void;
  nextView(): void;
  photo(): void;
  replay(trailer: boolean): void;
  route(): void;
  missionMap(): void;
  ilsToggle(): void;
  hub(): void;
}

const HOLDS: [Hold, string, string, string][] = [
  ["prograde", "Prograde", "Prograde", "1"],
  ["retrograde", "Rétrograde", "Retrograde", "2"],
  ["radialOut", "Radial extérieur", "Radial out", "3"],
  ["radialIn", "Radial intérieur", "Radial in", "4"],
  ["normal", "Normal", "Normal", "5"],
  ["antinormal", "Anti-normal", "Anti-normal", "6"],
  ["target", "Vers la cible", "To the target", "7"],
  ["antiTarget", "Dos à la cible", "Away from the target", ""],
  ["maneuver", "Nœud de manœuvre", "Manoeuvre node", ""],
];

const ASSISTS: [SpaceAssistLevel, string, string, string, string][] = [
  ["manual", "Manuel", "Manual", "Pas de SAS : la rotation garde son élan", "No SAS: the turn keeps going"],
  ["realistic", "Réaliste", "Realistic", "Le SAS du pilote (T)", "The pilot's SAS (T)"],
  ["assisted", "Assisté", "Assisted", "SAS toujours, la dérive tenue près d'une cible", "SAS always, the drift held near a target"],
  ["beginner", "Débutant", "Beginner", "Le même, des rotations douces, pas de pannes", "The same, gentle turns, no failures"],
];

const PLANS: Record<AutoPlan, [string, string, string, string]> = {
  orbit: ["Jusqu'en orbite", "Up to its orbit", "Le pas de tir, le compte, la montée", "The pad, the count, the climb"],
  iss: ["Jusqu'à l'ISS", "To the ISS", "Amarrage compris", "Docking included"],
  hubble: ["Hubble en soute", "Hubble into the bay", "L'approche, le bras, le berceau", "The approach, the arm, the berth"],
  letgo: ["Relâcher Hubble", "Let Hubble go", "Levé, lâché, la navette s'éloigne", "Raised, released, the ship backs away"],
  home: ["Rentrer et se poser", "Home, on a runway", "De l'orbite à l'arrêt sur la piste", "From orbit to a stop on the runway"],
};
/** Its arm's sector: the card's orders and its cameras. */
function armWheel(n: ArmNow, run: NonNullable<SpaceWheelActions["arm"]>, view: NonNullable<SpaceWheelActions["armView"]>): WheelItem[] {
  const it = (o: ArmOrder, fr: string, en: string, on?: boolean): WheelItem => ({ label: { fr, en }, on, run: () => run(o) });
  const out = n.out === 1 && n.cradle === 1;
  return [
    ...(out ? [] : [it("deploy", "Déployer", "Deploy", n.task === "deploy")]),
    ...(n.load === "free" ? [it("approach", "Approcher Hubble", "Approach Hubble", n.approach && !n.leaving)] : []),
    ...(out && n.load !== "none" && n.load !== "arm" ? [it("grapple", "Saisir Hubble", "Grapple Hubble", n.task === "grapple")] : []),
    ...(n.load === "arm"
      ? [
          it("raise", "Lever Hubble", "Raise Hubble", n.task === "raise"),
          it("berth", "Poser en soute", "Berth Hubble", n.task === "berth"),
          it("release", "Lâcher Hubble", "Release Hubble", n.task === "release"),
        ]
      : []),
    ...(n.load === "free" ? [it("leave", "S'éloigner de Hubble", "Back away from Hubble", n.leaving)] : []),
    ...(out && n.load !== "arm" ? [it("stow", "Ranger", "Stow", n.task === "stow")] : []),
    ...(out ? [it("hands", "Prendre en main", "Take in hand", n.hands)] : []),
    ...(out && n.opr && n.task !== "opr" ? [it("point", "Au point tapé (SPEC 94)", "To the typed point (SPEC 94)")] : []),
    ...(n.task || n.approach ? [it("halt", "Arrêter", "Stop")] : []),
    { label: { fr: "Caméra de la main", en: "Hand camera" }, run: () => view("armEnd") },
    { label: { fr: "Caméra du coude", en: "Elbow camera" }, run: () => view("armElbow") },
  ];
}

/** The wheel of a spacecraft. */
/** The launch pad's sector: off a pad, the two to stand on; on one, its count and what stands about the vehicle. */
function padWheel(n: PadNow, run: NonNullable<SpaceWheelActions["pad"]>): WheelItem[] {
  const film: WheelItem = { label: { fr: "Caméras du lancement", en: "Launch cameras" }, on: !!n.camera, run: () => run("cameras") };
  if (n.ascent)
    return [
      film,
      n.ascent.auto
        ? { label: { fr: "Piloter à la main", en: "Fly it by hand" }, run: () => run("fly-hand") }
        : { label: { fr: "Rendre au guidage", en: "Back to the guidance" }, run: () => run("fly-auto") },
      ...(n.ascent.stage === "coast"
        ? []
        : [
            ...(n.ascent.enginesOut.length < 2
              ? [{ label: { fr: "Perdre un moteur", en: "Lose an engine" }, run: () => run("engine-out") } satisfies WheelItem]
              : []),
            ...(
              [
                ["rtls", "Retour à Kennedy", "Back to Kennedy"],
                ["tal", "Vers l'Europe", "Across the Atlantic"],
                ["aoa", "Un tour de Terre", "Once around"],
                ["ato", "Orbite basse", "A low orbit"],
              ] as const
            ).map(([m, fr, en]): WheelItem => ({ label: { fr, en }, on: n.ascent!.abort?.mode === m, run: () => run(`abort-${m}`) })),
          ]),
    ];
  if (!n.on)
    return [
      { label: { fr: "Sur 39A", en: "On 39A" }, run: () => run("place", { pad: "lc39a" }) },
      { label: { fr: "Sur 39B", en: "On 39B" }, run: () => run("place", { pad: "lc39b" }) },
    ];
  const p = n.pose!;
  const count: WheelItem[] =
    n.t === null
      ? [
          { label: { fr: "Compte : T−9 min", en: "Count: T−9 min" }, run: () => run("start") },
          { label: { fr: "Vers l'ISS", en: "To the ISS" }, run: () => run("station") },
        ]
      : [
          n.running
            ? { label: { fr: "Arrêter le compte", en: "Hold the count" }, run: () => run("hold") }
            : { label: { fr: "Reprendre le compte", en: "Resume the count" }, on: n.held === "window", run: () => run("resume") },
          { label: { fr: "Remettre au départ", en: "Recycle the count" }, run: () => run("recycle") },
        ];
  return [
    ...count,
    film,
    { label: { fr: "Tour tournante", en: "Rotating tower" }, on: p.rss <= 0.5, run: () => run(p.rss > 0.5 ? "rss-close" : "rss-open") },
    { label: { fr: "Bras d'accès", en: "Access arm" }, on: p.oaa <= 0.5, run: () => run(p.oaa > 0.5 ? "arm-extend" : "arm-retract") },
    { label: { fr: "Coiffe d'évent", en: "Vent hood" }, on: p.hood <= 0.5, run: () => run(p.hood > 0.5 ? "hood-extend" : "hood-retract") },
    { label: { fr: "Projecteurs", en: "Floodlights" }, on: n.lit, run: () => run(n.lit ? "lights-off" : "lights-on") },
  ];
}
export function spaceWheel(S: SpaceWheelState, A: SpaceWheelActions): WheelItem[] {
  const auto = (a: Auto, fr: string, en: string, key?: string, hint?: [string, string]): WheelItem => ({
    label: { fr, en },
    ...(key ? { key } : {}),
    on: S.auto === a,
    run: () => A.auto(a),
    ...(hint ? { hint: { fr: hint[0], en: hint[1] } } : {}),
  });
  const endurance = S.vessel === "endurance";
  const own: WheelItem[] = [
    // (the Space Shuttle's propulsion: which engines burn, its orbital autopilot — panels C3 and A6)
    ...(S.shuttle?.prop && A.shuttleEngines && A.shuttleDap
      ? [
          {
            label: { fr: "Propulsion", en: "Propulsion" },
            hint: { fr: "Moteurs orbitaux, propulseurs", en: "Orbital engines, thrusters" },
            on: S.shuttle.prop.engines !== "both" || S.shuttle.prop.dap.set === "B" || S.shuttle.prop.dap.jets !== "pri",
            sub: [
              ...(
                [
                  ["both", "Deux moteurs OMS", "Both OMS engines"],
                  ["left", "OMS gauche", "Left OMS"],
                  ["right", "OMS droit", "Right OMS"],
                  ["rcs", "Propulseurs arrière", "Aft thrusters"],
                ] as const
              ).map(([e, fr, en]) => ({ label: { fr, en }, on: S.shuttle!.prop!.engines === e, run: () => A.shuttleEngines!(e) })),
              {
                label: { fr: "Rotation lente (DAP B)", en: "Slow turns (DAP B)" },
                hint: { fr: "0,5°/s au lieu de 2°/s", en: "0.5°/s instead of 2°/s" },
                on: S.shuttle.prop.dap.set === "B",
                run: () => A.shuttleDap!(S.shuttle!.prop!.dap.set === "B" ? "a" : "b"),
              },
              {
                label: { fr: "Verniers", en: "Verniers" },
                hint: { fr: "Six petits propulseurs : orientation fine", en: "Six small thrusters: fine pointing" },
                on: S.shuttle.prop.dap.jets === "vern",
                run: () => A.shuttleDap!(S.shuttle!.prop!.dap.jets === "vern" ? "pri" : "vern"),
              },
              {
                label: { fr: "Tenue sur l'horizon", en: "Horizon hold (LVLH)" },
                on: S.shuttle.prop.mode === "lvlh",
                run: () => A.shuttleDap!(S.shuttle!.prop!.mode === "lvlh" ? "inrtl" : "lvlh"),
              },
              ...(S.shuttle.prop.fwd !== undefined && A.shuttleFwd
                ? [
                    {
                      label: { fr: "Vider les propulseurs avant", en: "Empty the forward thrusters" },
                      hint: { fr: "Avant la rentrée : le nez s'allège", en: "Before the entry: a lighter nose" },
                      on: S.shuttle.prop.fwd,
                      run: () => A.shuttleFwd!(!S.shuttle!.prop!.fwd),
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
    // (its launch pads: set on one; on it, the count and the towers — the pad's card's own orders, ui/padcard.ts)
    ...(S.shuttle?.pad && A.pad
      ? [
          {
            label: { fr: "Pas de tir", en: "Launch pad" },
            hint: S.shuttle.pad.on
              ? { fr: "Compte à rebours, tours et bras", en: "Countdown, towers and arms" }
              : { fr: "La navette sur 39A ou 39B", en: "The Shuttle on 39A or 39B" },
            on: !!S.shuttle.pad.on,
            sub: padWheel(S.shuttle.pad, A.pad),
          },
        ]
      : []),
    // (its arm: the card's own orders, ui/armcard.ts)
    ...(S.shuttle?.arm && A.arm && A.armView && !S.shuttle.pad?.on
      ? [
          {
            label: { fr: "Bras robotique", en: "Robot arm" },
            hint: { fr: "Hubble, la soute", en: "Hubble, the payload bay" },
            on: !S.shuttle.arm.stowed,
            sub: armWheel(S.shuttle.arm, A.arm, A.armView),
          },
        ]
      : []),
  ];
  const self = S.shuttle?.itself;
  const items: WheelItem[] = [
    // (the Shuttle's whole flights, one choice each: first)
    ...(self && A.itself && (self.plans.length || self.now)
      ? [
          {
            label: { fr: "Tout automatique", en: "All by itself" },
            hint: self.now ? { fr: self.now.say, en: self.now.say } : { fr: "Un choix, elle fait tout", en: "One choice, it does it all" },
            on: !!self.now,
            sub: [
              ...self.plans.map(
                (p): WheelItem => ({
                  label: { fr: PLANS[p][0], en: PLANS[p][1] },
                  hint: { fr: PLANS[p][2], en: PLANS[p][3] },
                  on: self.now?.plan === p,
                  run: () => A.itself!(p),
                }),
              ),
              ...(self.now ? [{ label: { fr: "Arrêter", en: "Stop" }, run: () => A.itself!(null) }] : []),
            ],
          },
        ]
      : []),
    { label: { fr: "SAS", en: "SAS" }, key: "T", on: S.sas, run: A.sas },
    // (the nine holds and manual)
    {
      label: { fr: "Maintiens", en: "Holds" },
      on: S.hold !== "none",
      sub: [
        ...HOLDS.map(([h, fr, en, key]) => ({ label: { fr, en }, ...(key ? { key } : {}), on: S.hold === h, run: () => A.hold(h) })),
        { label: { fr: "Manuel", en: "Manual" }, on: S.hold === "none", run: () => A.hold("none") },
      ],
    },
    // (every autopilot the craft has: the Endurance neither lands nor takes off)
    {
      label: { fr: "Autopilotes", en: "Autopilots" },
      on: S.auto !== "none",
      sub: [
        auto("circularize", "Circulariser", "Circularize", "9"),
        auto("node", "Exécuter le nœud", "Execute the node", undefined, ["La prochaine poussée du plan", "The plan's next burn"]),
        // (a low-thrust transfer planned: the missions', TARS's — no panel plans one)
        ...(S.transfer ? [auto("transfer", "Transfert", "Transfer")] : []),
        auto("approach", "Approche", "Approach", "0"),
        auto("orbit", "Orbiter la cible", "Orbit the target", "⇧0"),
        {
          label: { fr: "Rendez-vous et amarrage", en: "Rendezvous & docking" },
          key: "B",
          on: S.auto === "dock",
          hint: {
            fr: "Au-delà de 3 km : le rendez-vous planifié, puis l'amarrage",
            en: "Beyond 3 km: the rendezvous planned, then docked",
          },
          run: () => A.auto("dock"),
        },
        { label: { fr: "Maintien à poste", en: "Station keeping" }, key: "⇧8", on: S.auto === "keep", run: A.keep },
        auto("hover", "Stationnaire", "Hover", "8"),
        ...(S.lands
          ? [
              auto("land", "Descente et atterrissage", "Descent & landing", "F7"),
              auto("takeoff", "Décoller vers l'orbite", "Take off to orbit", "U"),
            ]
          : []),
        ...(S.vessel !== "endurance" ? [auto("entry", "Rentrée", "Entry", "⇧G")] : []),
        { label: { fr: "Coupé", en: "Off" }, on: S.auto === "none", run: () => A.auto("none") },
      ],
    },
    // (the flight computer: its tabs, the mission plan, the next burn flown)
    {
      label: { fr: "Ordinateur de vol", en: "Flight computer" },
      on: S.nodes > 0,
      sub: [
        { label: { fr: "ORBITE", en: "ORBIT" }, run: () => A.computer("orbit") },
        { label: { fr: "CIBLE", en: "TARGET" }, run: () => A.computer("target") },
        ...(S.lands ? [{ label: { fr: "ATTERRIR", en: "LAND" }, run: () => A.computer("land") }] : []),
        { label: { fr: "MISSION", en: "MISSION" }, run: () => A.computer("mission") },
        { label: { fr: "Plan de mission", en: "Mission plan" }, key: "⇧O", on: S.nodes > 0, run: A.missionPlan },
        ...(S.nodes > 0
          ? [{ label: { fr: "Exécuter", en: "Execute" }, on: S.auto === "node" || S.auto === "transfer", run: A.execute }]
          : []),
      ],
    },
    // (the Shuttle's own: its propulsion, its pads, its arm — one sector for the three: fourteen were too many to read)
    ...(own.length ? [{ label: { fr: "Navette", en: "Shuttle" }, on: own.some((x) => x.on), sub: own } satisfies WheelItem] : []),
    // (its crew's way out, under 9 km: the same handle as the F-35's ejection)
    ...(S.shuttle?.bail && A.bail
      ? [
          {
            label: { fr: "Évacuer", en: "Bail out" },
            hint: { fr: "Confirmer pour sauter en parachute", en: "Confirm to leave by parachute" },
            sub: [
              {
                label: { fr: "Sauter !", en: "Bail out!" },
                hint: {
                  fr: "Le panneau, la perche, sept parachutes ; la navette perdue",
                  en: "The hatch, the pole, seven canopies; the orbiter lost",
                },
                run: A.bail,
              },
            ],
          },
        ]
      : []),
    // (the systems: the gear, the lights, the RCS's mode, the X3 page, the alarm, the ring)
    {
      label: { fr: "Systèmes", en: "Systems" },
      on: S.failures > 0 || S.rcsTranslate,
      sub: [
        {
          label: { fr: "Mode RCS (translation)", en: "RCS mode (translation)" },
          key: "⇧9",
          on: S.rcsTranslate,
          run: A.rcsMode,
        },
        {
          label: {
            fr: S.failures ? `Systèmes · ${S.failures} panne(s)` : "Systèmes",
            en: S.failures ? `Systems · ${S.failures} failure(s)` : "Systems",
          },
          hint: { fr: "Énergie, oxygène, pannes et checklists", en: "Power, oxygen, failures and checklists" },
          on: S.failures > 0,
          run: A.systems,
        },
        { label: { fr: "Acquitter l'alarme", en: "Acknowledge the alarm" }, run: A.ack },
        { label: { fr: "Stopper la rotation", en: "Stop the tumble" }, key: "⇧X", run: A.recover },
        ...(S.lands ? [{ label: { fr: "Train", en: "Gear" }, key: "G", on: S.gearDown, run: A.gear }] : []),
        ...(S.shuttle && A.shuttle
          ? [
              {
                label: { fr: "Portes de soute", en: "Payload bay doors" },
                hint: { fr: "En orbite seulement ; une minute", en: "In orbit only; a minute" },
                on: S.shuttle.bay,
                run: () => A.shuttle!("bay"),
              },
              { label: { fr: "Aérofreins", en: "Speed brake" }, key: "⇧P", on: S.shuttle.brake, run: () => A.shuttle!("brake") },
              {
                label: { fr: "Parachute de freinage", en: "Drag chute" },
                key: "P",
                hint: { fr: "Sur les roues ; encore : largué", en: "On the wheels; again: let go" },
                on: S.shuttle.chute,
                run: () => A.shuttle!("chute"),
              },
              ...(S.shuttle.aligning !== undefined && A.align
                ? [
                    {
                      label: { fr: "Recaler sur les étoiles", en: "Align on the stars" },
                      hint: { fr: "Les centrales inertielles, sur deux étoiles", en: "The inertial units, on two stars" },
                      on: S.shuttle.aligning,
                      run: A.align,
                    },
                  ]
                : []),
            ]
          : []),
        ...(S.vessel === "ranger"
          ? [
              { label: { fr: "Feux de navigation", en: "Navigation lights" }, on: S.navLights, run: () => A.lights("nav") },
              { label: { fr: "Phares", en: "Landing lights" }, on: S.landingLights, run: () => A.lights("landing") },
            ]
          : []),
        ...(endurance && S.ringRpm !== null
          ? [
              {
                label: { fr: `Anneau + (${S.ringRpm.toFixed(1)} tr/min)`, en: `Ring + (${S.ringRpm.toFixed(1)} rpm)` },
                key: "⇧]",
                run: () => A.ring(1),
              },
              { label: { fr: "Anneau −", en: "Ring −" }, key: "⇧[", run: () => A.ring(-1) },
            ]
          : []),
      ],
    },
    // (docking: the port, the target, keeping station, the propellant)
    {
      label: { fr: "Amarrage", en: "Docking" },
      on: S.docked || S.auto === "dock" || S.auto === "keep",
      sub: [
        ...(S.docked
          ? [
              { label: { fr: "Désamarrer", en: "Undock" }, run: A.undock },
              { label: { fr: "Faire le plein", en: "Refuel" }, run: A.refuel },
              {
                label: { fr: "Désamarrer et tenir à 30 m", en: "Undock, hold 30 m off" },
                key: "⇧8",
                run: A.keep,
              },
            ]
          : [
              { label: { fr: "Amarrer", en: "Dock" }, key: "B", on: S.auto === "dock", run: () => A.auto("dock") },
              { label: { fr: "Maintien à poste", en: "Station keeping" }, key: "⇧8", on: S.auto === "keep", run: A.keep },
            ]),
        ...(S.dockFilm !== undefined && A.dockFilm
          ? [{ label: { fr: "Caméras de l'amarrage", en: "Docking cameras" }, on: S.dockFilm, run: A.dockFilm }]
          : []),
        ...(S.sight !== undefined && A.sight
          ? [{ label: { fr: "Viseur optique (COAS)", en: "Optical sight (COAS)" }, on: S.sight, run: A.sight }]
          : []),
        { label: { fr: "Cible suivante", en: "Next target" }, key: "Tab", run: A.nextTarget },
      ],
    },
    // (the fleet: the craft one can fly instead; in a room, its fleet — N1 — and orders to the pilot targeted)
    {
      label: { fr: "Flotte", en: "Fleet" },
      sub: [
        ...S.vessels.map((v) => ({ label: { fr: v.name, en: v.name }, on: v.id === S.vessel, run: () => A.vessel(v.id) })),
        ...(S.room && A.roomFleet ? [{ label: { fr: "Flotte de la salle", en: "Room fleet" }, run: A.roomFleet }] : []),
        ...(S.netTarget && A.fleetOrder
          ? [
              { label: { fr: `${S.netTarget} : viens`, en: `${S.netTarget}: come to me` }, run: () => A.fleetOrder!("come") },
              { label: { fr: `${S.netTarget} : maintiens`, en: `${S.netTarget}: hold on me` }, run: () => A.fleetOrder!("hold") },
              { label: { fr: `${S.netTarget} : amarre-toi`, en: `${S.netTarget}: dock to me` }, run: () => A.fleetOrder!("dock") },
            ]
          : []),
      ],
    },
    {
      label: { fr: "Navigation", en: "Navigation" },
      on: S.mapOpen || S.route || S.ils,
      sub: [
        { label: { fr: "Carte", en: "Map" }, key: "M", on: S.mapOpen, run: A.map },
        { label: { fr: "Placer", en: "Place" }, run: A.place },
        { label: { fr: "Cible suivante", en: "Next target" }, key: "Tab", run: A.nextTarget },
        // (the aircraft's ways: only while the Ranger flies as a plane)
        ...(S.planeMode
          ? [
              { label: { fr: "Plan de vol", en: "Flight plan" }, on: S.route, run: A.route },
              { label: { fr: "Carte de mission", en: "Mission map" }, on: S.mission, run: A.missionMap },
              ...(S.approach ? [] : [{ label: { fr: "Approche ILS", en: "ILS approach" }, on: S.ils, run: A.ilsToggle }]),
              { label: { fr: "Préparer un vol", en: "Prepare a flight" }, run: A.hub },
            ]
          : []),
      ],
    },
    {
      label: { fr: "École et défis", en: "School & challenges" },
      on: S.course || S.challenge || S.mission,
      sub: [
        { label: { fr: "École de vol", en: "Flight school" }, on: S.course, run: A.school },
        { label: { fr: "Missions", en: "Missions" }, on: S.mission, run: A.missions },
        { label: { fr: "Défis", en: "Challenges" }, on: S.challenge, run: A.challenges },
      ],
    },
    {
      label: { fr: "Caméra", en: "Camera" },
      sub: [
        { label: { fr: "Vue suivante", en: "Next view" }, key: "V", run: A.nextView },
        { label: { fr: "Photo", en: "Photo" }, run: A.photo },
        { label: { fr: "Replay", en: "Replay" }, run: () => A.replay(false) },
        { label: { fr: "Bande-annonce", en: "Trailer" }, run: () => A.replay(true) },
      ],
    },
    // (the craft: its assistance, its flight law in the air, its HUD, the fine controls)
    {
      label: { fr: "Vaisseau", en: "Craft" },
      sub: [
        {
          label: { fr: "Assistance", en: "Assistance" },
          sub: ASSISTS.map(([lv, fr, en, hf, he]) => ({
            label: { fr, en },
            hint: { fr: hf, en: he },
            on: S.assist === lv,
            run: () => A.assist(lv),
          })),
        },
        ...(S.vessel !== "endurance" ? [{ label: { fr: "Mode de vol (air)", en: "Flight mode (air)" }, key: "F", run: A.flightMode }] : []),
        { label: { fr: "HUD suivant", en: "Next HUD" }, key: "⇧²", run: A.hudKind },
        { label: { fr: "Commandes fines", en: "Fine controls" }, key: "Caps", run: A.precision },
      ],
    },
  ];
  // (an aircraft's approach: a sector of its own, at the top)
  if (S.approach) items.unshift(S.approach);
  return items;
}
