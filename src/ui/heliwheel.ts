// The helicopters' wheel (docs/PLAN-NAVETTE-HELICOPTERES.md, H9): Tab held in the H145, the EC130 — before it they were shown a spacecraft's.
// The easy things first: what it flies by itself — up, down here, home, the nearest airfield, the plan, a ship —, its autopilot, its help, then
// its work, its engines, its school. Every item one order of the controller's, the keys', `__bh.heli`'s and TARS's own. Pure: the state and
// the actions in, the items out (ui/wheel.ts draws them).

import type { TourAsk } from "../controller/heliaids";
import type { HeliAction, HeliAsk, LineAction } from "../controller/heliflight";
import type { AfcsMode } from "../heli/afcs";
import type { HeliTaskId } from "../heli/tasks";
import type { VesselId } from "../vessels";
import type { WheelItem } from "./wheel";

/** What the wheel reads of the helicopter now. */
export interface HeliWheelState {
  onGround: boolean;
  lost: boolean;
  /** its heading [°], its airspeed [m/s], its height over the sea, over the ground [m] */
  heading: number;
  air: number;
  alt: number;
  agl: number;
  /** what its autopilot holds; where it goes by itself; round what */
  ap: { hdg: number | null; ias: number | null; alt: number | null; vs: number | null; crht: number | null } | null;
  go: { land: boolean; name: string } | null;
  tour: boolean;
  mode: AfcsMode;
  guard: boolean;
  /** a flight plan to fly; a ship at sea; over water, its floats armed, out */
  plan: boolean;
  ship: boolean;
  armed: boolean;
  floats: boolean;
  /** its hoist, if it has one; what hangs from which */
  hoist: boolean;
  line: { from: "hook" | "hoist"; out: boolean } | null;
  search: boolean;
  doors: boolean;
  engines: boolean[];
  landingLights: boolean;
  failures: number;
  /** the exercise flown, those there are */
  task: string | null;
  tasks: { id: HeliTaskId; kind: "lesson" | "rescue"; title: string }[];
  /** the craft one can fly instead */
  vessels: { id: VesselId; name: string }[];
  vessel: VesselId;
  mapOpen: boolean;
  room: boolean;
  /** (A5) the room's players in the air: on whose wing it can fly itself, whose it is on */
  wings?: { slot: number; name: string; on: boolean }[];
  /** speeds, heights as the player reads them */
  spd(v: number): string;
  len(m: number): string;
}
/** What its items do (main.ts's). */
export interface HeliWheelActions {
  system(a: HeliAction): void;
  ap(ask?: HeliAsk): void;
  apOff(): void;
  tour(o?: TourAsk): void;
  wing?(slot: number): void;
  propose?(id: HeliTaskId): void;
  help(m: AfcsMode): void;
  line(a: LineAction, kind?: "crate" | "bucket"): void;
  arm(on: boolean): void;
  lights(): void;
  ack(): void;
  task(id: HeliTaskId | null): void;
  challenges(): void;
  vessel(id: VesselId): void;
  map(): void;
  route(): void;
  place(): void;
  hub(): void;
  hudKind(): void;
  nextView(): void;
  photo(): void;
  replay(trailer: boolean): void;
  roomFleet(): void;
}

const HELP: [AfcsMode, string, string, string, string][] = [
  [
    "gtc",
    "Stationnaire tenu",
    "Hover held",
    "Commandes lâchées, il reste sur place : le plus facile",
    "Hands off, it stays where it is: the easiest",
  ],
  ["att", "Assiette tenue", "Attitude held", "Commandes lâchées, il revient à plat", "Hands off, it comes back level"],
  ["sas", "Amorti", "Damped", "Ses rotations calmées, rien n'est tenu", "Its turns calmed, nothing held"],
  ["off", "Nu", "Bare", "Il se pilote sans arrêt", "To be flown all the time"],
];
const both = (s: string) => ({ fr: s, en: s });
const wrap = (x: number) => ((Math.round(x) % 360) + 360) % 360;

/** The wheel of a helicopter. */
export function heliWheel(S: HeliWheelState, A: HeliWheelActions): WheelItem[] {
  const up = !S.onGround && !S.lost;
  const does = (a: HeliAction, fr: string, en: string, key?: string, hint?: [string, string], on?: boolean): WheelItem => ({
    label: { fr, en },
    ...(key ? { key } : {}),
    ...(hint ? { hint: { fr: hint[0], en: hint[1] } } : {}),
    ...(on !== undefined ? { on } : {}),
    run: () => A.system(a),
  });
  if (S.lost)
    return [
      does("relaunch", "Reposer l'hélicoptère", "Set it down again", "⇧X", [
        "Là où il a décollé, réservoirs pleins",
        "Where it took off, full tanks",
      ]),
      { label: { fr: "Vue suivante", en: "Next view" }, key: "V", run: A.nextView },
    ];
  // ---- it flies itself: a place each
  const itself: WheelItem[] = [
    ...(up
      ? [
          does("land", "Se poser ici", "Land here", "F7", [
            "Il s'arrête, choisit une place libre et se pose",
            "It stops, picks a clear place and lands",
          ]),
          does("home", "Revenir au départ", "Back to the start", undefined, [
            "Là où il a décollé, et s'y poser",
            "Where it took off, and down there",
          ]),
        ]
      : [does("takeoff", "Décoller", "Take off", "U", ["Tout seul, jusqu'au stationnaire", "By itself, up to a hover"])]),
    does("field", "Aérodrome le plus proche", "Nearest airfield", undefined, [
      "Il y va et se pose sur la piste",
      "It goes and lands on the runway",
    ]),
    ...(S.plan
      ? [
          does("plan", "Suivre le plan de vol", "Fly the flight plan", "⇧M", [
            "Point après point, posé au dernier",
            "Point after point, down at the last",
          ]),
        ]
      : []),
    ...(S.ship
      ? [
          does("ship", "Se poser sur le navire", "Land on the ship", undefined, [
            "Le pont suivi, même en route",
            "Its deck followed, even under way",
          ]),
        ]
      : []),
    ...(up
      ? [
          {
            label: { fr: "Tourner autour", en: "Go round a place" },
            hint: { fr: "Pour regarder ou filmer", en: "To look, or to film" },
            on: S.tour,
            sub: [
              { label: { fr: "Grand tour à droite", en: "Wide, to the right" }, run: () => A.tour({ dir: 1 }) },
              { label: { fr: "Grand tour à gauche", en: "Wide, to the left" }, run: () => A.tour({ dir: -1 }) },
              {
                label: { fr: "De près, face au lieu", en: "Close, facing it" },
                hint: { fr: "Autour de ce qui est devant le nez", en: "Round what is before its nose" },
                run: () => A.tour({ facing: true }),
              },
              ...(S.tour ? [{ label: { fr: "Arrêter", en: "Stop" }, run: () => A.tour() }] : []),
            ],
          } satisfies WheelItem,
        ]
      : []),
    ...(S.wings ?? []).map(
      (p): WheelItem => ({
        label: { fr: `Ailier de ${p.name}`, en: `${p.name}'s wingman` },
        hint: { fr: "Il le suit et tient sa place à côté", en: "It follows and keeps its place beside" },
        on: p.on,
        run: () => A.wing?.(p.slot),
      }),
    ),
    ...(S.go || S.tour ? [{ label: { fr: "Arrêter là", en: "Stop there" }, run: () => A.system("recover") }] : []),
  ];
  // ---- its autopilot: each axis its own
  const P = S.ap;
  const hold = (fr: string, en: string, on: boolean, ask: HeliAsk, off: HeliAsk): WheelItem => ({
    label: { fr, en },
    on,
    run: () => A.ap(on ? off : ask),
  });
  const turn = (by: number) => A.ap({ hdg: wrap((P?.hdg ?? S.heading) + by) });
  const pilot: WheelItem[] = [
    does(
      "ap",
      "Tout tenir comme maintenant",
      "Hold all as now",
      "'",
      ["Cap, vitesse, altitude ; encore : tout lâcher", "Heading, speed, height; again: let go"],
      !!P,
    ),
    {
      label: { fr: `Cap ${wrap(P?.hdg ?? S.heading)}°`, en: `Heading ${wrap(P?.hdg ?? S.heading)}°` },
      on: P?.hdg != null,
      sub: [
        hold("Tenir le cap", "Hold the heading", P?.hdg != null, { hdg: S.heading }, { hdg: null }),
        { label: both("−10°"), run: () => turn(-10) },
        { label: both("+10°"), run: () => turn(10) },
        { label: { fr: "Quart de tour à gauche", en: "Left, a quarter turn" }, run: () => turn(-90) },
        { label: { fr: "Quart de tour à droite", en: "Right, a quarter turn" }, run: () => turn(90) },
        { label: { fr: "Demi-tour", en: "Turn back" }, run: () => turn(180) },
      ],
    },
    {
      label: { fr: `Vitesse ${S.spd(P?.ias ?? S.air)}`, en: `Speed ${S.spd(P?.ias ?? S.air)}` },
      on: P?.ias != null,
      sub: [
        hold("Tenir la vitesse", "Hold the speed", P?.ias != null, { ias: Math.max(S.air, 0) }, { ias: null }),
        ...[20, 40, 60].map((v): WheelItem => ({ label: both(S.spd(v)), on: P?.ias === v, run: () => A.ap({ ias: v }) })),
      ],
    },
    {
      label: { fr: "Hauteur", en: "Height" },
      on: P?.alt != null || P?.vs != null || P?.crht != null,
      hint: { fr: `${S.len(S.agl)} au-dessus du sol`, en: `${S.len(S.agl)} over the ground` },
      sub: [
        hold("Tenir l'altitude", "Hold the height", P?.alt != null, { alt: S.alt }, { alt: null }),
        { label: { fr: "Monter", en: "Climb" }, on: (P?.vs ?? 0) > 0, run: () => A.ap({ vs: 4 }) },
        { label: { fr: "Descendre", en: "Come down" }, on: (P?.vs ?? 0) < 0, run: () => A.ap({ vs: -3 }) },
        ...[30, 100, 300].map(
          (h): WheelItem => ({
            label: { fr: `${S.len(h)} du sol`, en: `${S.len(h)} over the ground` },
            hint: { fr: "Il suit le relief", en: "It follows the relief" },
            on: P?.crht === h,
            run: () => A.ap({ crht: h }),
          }),
        ),
      ],
    },
    { label: { fr: "Tout lâcher", en: "Let all go" }, key: "⌫", run: A.apOff },
  ];
  // ---- its work
  const L = S.line;
  const work: WheelItem[] = [
    ...(L?.from === "hook"
      ? [does("hook", "Lâcher la charge", "Let the load go", "P")]
      : [
          { label: { fr: "Caisse au crochet (600 kg)", en: "A crate on the hook (600 kg)" }, key: "P", run: () => A.line("hook", "crate") },
          { label: { fr: "Seau à eau (900 kg)", en: "A water bucket (900 kg)" }, run: () => A.line("hook", "bucket") },
        ]),
    ...(S.hoist
      ? L?.from === "hoist"
        ? [
            { label: { fr: "Remonter le sauveteur", en: "Reel the rescuer in" }, key: "G", run: () => A.line("in") },
            { label: { fr: "Arrêter le treuil", en: "Stop the hoist" }, run: () => A.line("stop") },
            {
              label: { fr: "Couper le câble", en: "Cut the cable" },
              hint: { fr: "En dernier recours", en: "A last resort" },
              run: () => A.line("cut"),
            },
          ]
        : [{ label: { fr: "Descendre le sauveteur", en: "Send the rescuer down" }, key: "G", run: () => A.line("out") }]
      : []),
    does("search", "Projecteur", "Searchlight", "⇧F", ["Il éclaire où vous regardez", "It looks where you look"], S.search),
    does("doors", "Portes coulissantes", "Sliding doors", "⇧B", undefined, S.doors),
    {
      label: { fr: "Armer les flotteurs", en: "Arm the floats" },
      hint: { fr: "Ils sortent seuls sur l'eau", en: "Out by themselves on the water" },
      on: S.armed,
      run: () => A.arm(!S.armed),
    },
    ...(S.armed && !S.floats ? [does("floats", "Sortir les flotteurs", "Floats out", "⇧P")] : []),
  ];
  const kinds = [
    ["rescue", "Secours", "Rescues"],
    ["lesson", "Leçons", "Lessons"],
  ] as const;
  return [
    {
      label: { fr: "Voler tout seul", en: "Fly itself" },
      on: !!S.go || S.tour,
      hint: S.go ? both(S.go.name) : { fr: "Décoller, y aller, se poser", en: "Up, there, down" },
      sub: itself,
    },
    ...(up
      ? [
          does("recover", "Stabiliser", "Steady", "T", [
            "À plat, arrêté, tenu sur place : quand on est perdu",
            "Level, stopped, held there: when lost",
          ]),
          { label: { fr: "Pilote automatique", en: "Autopilot" }, on: !!P, sub: pilot },
        ]
      : []),
    {
      label: { fr: "Aide au pilotage", en: "Flying aid" },
      hint: { fr: HELP.find((h) => h[0] === S.mode)![1], en: HELP.find((h) => h[0] === S.mode)![2] },
      sub: [
        ...HELP.map(
          ([m, fr, en, hf, he]): WheelItem => ({ label: { fr, en }, hint: { fr: hf, en: he }, on: S.mode === m, run: () => A.help(m) }),
        ),
        does(
          "guard",
          "Protections",
          "Protections",
          undefined,
          ["Relief évité, autorotation automatique", "Ground cleared, automatic autorotation"],
          S.guard,
        ),
      ],
    },
    { label: { fr: "Au travail", en: "At work" }, on: !!L || S.search, sub: work },
    {
      label: { fr: "Moteurs et systèmes", en: "Engines & systems" },
      on: S.failures > 0,
      sub: [
        ...S.engines.map((on, k) =>
          does(
            k ? "engine2" : "engine1",
            S.engines.length > 1 ? `Moteur ${k + 1}` : "Moteur",
            S.engines.length > 1 ? `Engine ${k + 1}` : "Engine",
            undefined,
            undefined,
            on,
          ),
        ),
        { label: { fr: "Phares", en: "Landing lights" }, on: S.landingLights, run: A.lights },
        { label: { fr: "Acquitter l'alarme", en: "Acknowledge the alarm" }, run: A.ack },
        does("relaunch", "Reposer au départ", "Set down at the start", "⇧X", ["Réservoirs pleins", "Full tanks"]),
      ],
    },
    {
      label: { fr: "École et secours", en: "School & rescues" },
      on: !!S.task,
      sub: [
        ...(S.task ? [{ label: { fr: "Quitter l'exercice", en: "Leave the exercise" }, run: () => A.task(null) }] : []),
        ...kinds.map(
          ([kind, fr, en]): WheelItem => ({
            label: { fr, en },
            sub: S.tasks
              .filter((x) => x.kind === kind)
              .map((x) => ({ label: both(x.title), on: S.task === x.id, run: () => A.task(x.id) })),
          }),
        ),
        ...(S.room
          ? [
              {
                label: { fr: "Proposer à la salle", en: "Propose to the room" },
                hint: {
                  fr: "Chacun vole le même exercice, la meilleure note en tête",
                  en: "Each flies the same exercise, the best mark first",
                },
                sub: S.tasks.map((x) => ({ label: both(x.title), run: () => A.propose?.(x.id) })),
              } satisfies WheelItem,
            ]
          : []),
        { label: { fr: "Tous les défis", en: "All the challenges" }, run: A.challenges },
      ],
    },
    {
      label: { fr: "Navigation", en: "Navigation" },
      on: S.mapOpen,
      sub: [
        { label: { fr: "Carte", en: "Map" }, key: "M", on: S.mapOpen, run: A.map },
        { label: { fr: "Plan de vol", en: "Flight plan" }, run: A.route },
        { label: { fr: "Placer", en: "Place" }, run: A.place },
        { label: { fr: "Préparer un vol", en: "Prepare a flight" }, run: A.hub },
      ],
    },
    {
      label: { fr: "Appareil", en: "Craft" },
      sub: [
        ...S.vessels.map((v) => ({ label: both(v.name), on: v.id === S.vessel, run: () => A.vessel(v.id) })),
        ...(S.room ? [{ label: { fr: "Flotte de la salle", en: "Room fleet" }, run: A.roomFleet }] : []),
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
  ];
}
