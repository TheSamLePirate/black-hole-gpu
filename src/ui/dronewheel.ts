// The drone's wheel: Tab held while it is flown — until 29 Dec 2026 it was shown a spacecraft's, most of it refused to it. Its arm switch, its
// modes, its camera, its models, its school and its races; every item one action of the drone's own handle (drone/api.ts: the keys', `__bh.drone`'s,
// TARS's). Pure: the state and the actions in, the items out (ui/wheel.ts draws them).

import type { Text } from "../i18n";
import type { VesselId } from "../vessels";
import type { WheelItem } from "./wheel";

/** What the wheel reads of the drone now. */
export interface DroneWheelState {
  armed: boolean;
  /** a photo drone (it holds its place and its height itself), else an FPV one */
  photo: boolean;
  /** the mode its switches ask: angle, horizon, acro — slow, normal, sport, atti */
  mode: string;
  /** its ALT HOLD switch; null: no barometer */
  altHold: boolean | null;
  turtle: boolean;
  /** the model flown, those there are */
  model: string;
  models: { id: string; name: Text }[];
  lessons: { id: string; name: Text }[];
  races: { id: string; name: Text }[];
  lesson: string | null;
  race: string | null;
  demo: boolean;
  map: boolean;
  vessels: { id: VesselId; name: string }[];
  room: boolean;
}
/** What its items do (main.ts's). */
export interface DroneWheelActions {
  arm(): void;
  mode(m: string): void;
  altHold(): void;
  turtle(): void;
  relaunch(): void;
  model(id: string): void;
  lesson(id: string | null): void;
  race(id: string | null): void;
  demo(): void;
  tilt(up: boolean): void;
  map(): void;
  nextView(): void;
  photo(): void;
  replay(): void;
  settings(): void;
  place(): void;
  vessel(id: VesselId): void;
  roomFleet(): void;
}

const FPV: [string, string, string, string, string][] = [
  ["angle", "Angle", "Angle", "Manches lâchés, il revient à plat : le plus facile", "Sticks let go, it levels itself: the easiest"],
  [
    "horizon",
    "Horizon",
    "Horizon",
    "Il revient à plat, et fait des tonneaux manche à fond",
    "It levels itself, and rolls over at full stick",
  ],
  ["acro", "Acro", "Acro", "Rien ne le redresse : le vol libre", "Nothing levels it: free flight"],
];
const PHOTO: [string, string, string, string, string][] = [
  ["slow", "Lent", "Slow", "Pour filmer", "For filming"],
  ["normal", "Normal", "Normal", "Il tient sa place, manches lâchés", "It holds its place, sticks let go"],
  ["sport", "Sport", "Sport", "Plus rapide", "Faster"],
  ["atti", "ATTI", "ATTI", "Sans position : il dérive avec le vent", "No position: it drifts with the wind"],
];

/** a photo drone's mode, on the touch screen's button */
export const PHOTO_MODE_WORD: Record<string, Text> = Object.fromEntries(
  PHOTO.map(([id, fr, en]) => [id, { fr: fr.toUpperCase(), en: en.toUpperCase() }]),
);

/** The wheel of a drone. */
export function droneWheel(S: DroneWheelState, A: DroneWheelActions): WheelItem[] {
  const modes: WheelItem[] = (S.photo ? PHOTO : FPV).map(([id, fr, en, hfr, hen]) => ({
    label: { fr, en },
    hint: { fr: hfr, en: hen },
    on: S.mode === id,
    run: () => A.mode(id),
  }));
  if (!S.photo) {
    if (S.altHold !== null)
      modes.push({
        label: { fr: "Tenue de hauteur", en: "Height hold" },
        key: "T",
        hint: { fr: "Les gaz font monter ou descendre", en: "The throttle climbs or descends" },
        on: S.altHold,
        run: A.altHold,
      });
    modes.push({
      label: { fr: "Tortue", en: "Turtle" },
      key: "G",
      hint: { fr: "Sur le dos : armer, puis le manche le retourne", en: "Upside down: arm, then the stick turns it over" },
      on: S.turtle,
      run: A.turtle,
    });
  }
  const list = (all: { id: string; name: Text }[], now: string | null, run: (id: string) => void): WheelItem[] =>
    all.map((x) => ({ label: x.name, on: x.id === now, run: () => run(x.id) }));
  const stop = (fr: string, en: string, run: () => void): WheelItem => ({ label: { fr, en }, run });
  return [
    {
      label: S.armed ? { fr: "Désarmer", en: "Disarm" } : { fr: "Armer", en: "Arm" },
      key: "U",
      hint: S.armed ? { fr: "Les moteurs s'arrêtent", en: "The motors stop" } : { fr: "Gaz à zéro, à plat", en: "Throttle at zero, level" },
      on: S.armed,
      run: A.arm,
    },
    { label: { fr: "Mode de vol", en: "Flight mode" }, key: "F", sub: modes },
    {
      label: { fr: "Reposer", en: "Set down again" },
      key: "⇧X",
      hint: { fr: "Au départ, batterie neuve", en: "At its start, a fresh pack" },
      run: A.relaunch,
    },
    { label: { fr: "Modèle", en: "Model" }, key: "[ ]", sub: list(S.models, S.model, A.model) },
    {
      label: { fr: "École", en: "School" },
      on: S.lesson !== null,
      sub: [
        ...(S.lesson !== null ? [stop("Quitter la leçon", "Leave the lesson", () => A.lesson(null))] : []),
        ...list(S.lessons, S.lesson, A.lesson),
      ],
    },
    {
      label: { fr: "Courses", en: "Races" },
      on: S.race !== null,
      sub: [
        ...(S.race !== null
          ? [
              stop("Quitter la course", "Leave the race", () => A.race(null)),
              {
                label: { fr: "Démonstration", en: "Demonstration" },
                hint: { fr: "Il vole le parcours seul", en: "It flies the course by itself" },
                on: S.demo,
                run: A.demo,
              },
            ]
          : []),
        ...list(S.races, S.race, A.race),
      ],
    },
    {
      label: { fr: "Caméra et carte", en: "Camera and map" },
      sub: [
        { label: { fr: "Vue suivante", en: "Next view" }, key: "V", run: A.nextView },
        {
          label: S.photo ? { fr: "Nacelle à l'horizontale", en: "Gimbal level" } : { fr: "Caméra plus haute", en: "Camera tilted up" },
          run: () => A.tilt(true),
        },
        {
          label: S.photo
            ? { fr: "Nacelle vers le sol", en: "Gimbal straight down" }
            : { fr: "Caméra plus basse", en: "Camera tilted down" },
          run: () => A.tilt(false),
        },
        { label: { fr: "Carte tactique", en: "Tactical map" }, on: S.map, run: A.map },
        { label: { fr: "Photo", en: "Photo" }, run: A.photo },
        { label: { fr: "Revoir le vol", en: "Replay" }, run: A.replay },
      ],
    },
    {
      label: { fr: "Partir d'ailleurs", en: "Elsewhere" },
      sub: [
        { label: { fr: "Choisir un lieu", en: "Pick a place" }, run: A.place },
        ...S.vessels.map((v): WheelItem => ({ label: { fr: v.name, en: v.name }, run: () => A.vessel(v.id) })),
        ...(S.room ? [{ label: { fr: "Appareils de la salle", en: "The room's craft" }, run: A.roomFleet }] : []),
      ],
    },
    { label: { fr: "Réglages du drone", en: "Drone settings" }, run: A.settings },
  ];
}
