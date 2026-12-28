// What the player is doing, for the panel, and the page the game puts forward then (docs/PLAN-PUPITRE-CPX.md §4): one line a mode — a mode
// added without its own does not compile. In a craft flown the page is one of the craft's own; elsewhere (on foot, a menu, a pause) the
// mode has its pages. Pure: sense.ts reads the game.
import type { Text } from "../i18n";
import type { KeyAction } from "../input/keymap";
import { CRAFT_PAGES, pagesOf } from "./crafts";
import { beat, C, type Paint } from "./draw";
import type { Act, Page, PupitreMode, View } from "./view";

export interface ModeInput {
  title: boolean;
  /** a menu open · the game held by the pause */
  menu: boolean;
  paused: boolean;
  photo: boolean;
  ejected: boolean;
  lost: boolean;
  onFoot: boolean;
  /** another player's craft followed or ridden in */
  follows: boolean;
  piloting: boolean;
  spectating: boolean;
  inRoom: boolean;
  /** the activity under way (controller/activity.ts) */
  activity: "mission" | "combat" | "course" | "challenge" | "qual" | "aero" | "spaceMission" | "spaceChal" | "spaceCourse" | null;
  refuelling: boolean;
  task: boolean;
  race: boolean;
  lesson: boolean;
  onGround: boolean;
  /** the Shuttle's: on its pad, climbing; an entry's autopilot or its heat */
  launch: boolean;
  entry: boolean;
  docking: boolean;
  /** near Gargantua, in the wormhole */
  blackhole: boolean;
  aircraft: boolean;
  /** a runway ahead, the gear out or low */
  runway: boolean;
  heightM: number;
  climbMps: number;
}

export function modeOf(x: ModeInput): PupitreMode {
  if (x.title) return "title";
  if (x.photo) return "photo";
  if (x.menu) return "menu";
  if (x.paused) return "pause";
  if (x.ejected) return "ejected";
  if (x.lost) return "crash";
  if (x.onFoot) return "foot";
  if (x.follows) return "follow";
  if (!x.piloting || x.spectating) return x.inRoom ? "room" : "free";
  if (x.refuelling) return "refuel";
  if (x.activity === "combat") return "combat";
  if (x.activity === "aero") return "aerobatics";
  if (x.lesson || x.activity === "course" || x.activity === "spaceCourse") return "school";
  if (x.race) return "race";
  if (x.task) return "rescue";
  if (x.activity) return "challenge";
  if (x.docking) return "docking";
  if (x.launch) return "launch";
  if (x.entry) return "entry";
  if (x.blackhole) return "blackhole";
  if (x.onGround) return "ground";
  if (x.runway) return "approach";
  if (x.aircraft && x.heightM < 600 && x.climbMps > 2) return "takeoff";
  return "cruise";
}

export interface ModeLine {
  name: Text;
  /** in a craft: the page put forward, by its id — the first of these the craft has */
  craft?: readonly string[];
  /** elsewhere: the mode's own pages */
  own?: readonly Page[];
}

const press = (fr: string, en: string, key: KeyAction, seen: Act["seen"], arg?: string): Act => ({
  name: { fr, en },
  do: arg ? { key, arg } : { key },
  seen,
  safe: true,
});
const own = (id: string, fr: string, en: string, a: Act, draw: Page["draw"], more: Partial<Page> = {}): Page => ({
  id,
  name: { fr, en },
  a,
  draw,
  ...more,
});

/** the disc round its shadow: two lights turning, the far one dimmer; `slow` stretches the time */
const disc = (p: Paint, v: View, slow = 1) => {
  const a = (v.now * 40 * slow) % 360;
  p.all(C.violet, 0.12);
  p.toward(a, C.amber, 0.9, 60);
  p.toward(a + 180, C.violet, 0.8, 60);
};
const breath = (p: Paint, v: View) => p.all(C.blue, 0.12 + 0.35 * beat(v.now, 0.2));
/** the way the view looks, the north marked */
const compass = (p: Paint, v: View) => {
  p.all(C.blue, 0.08);
  p.toward(-v.t.attitude.heading_deg, C.white);
};
const less = press("Temps plus lent", "Time slower", "warp", (v) => v.t.warp, "-1");
const more = press("Temps plus vite", "Time faster", "warp", (v) => v.t.warp, "1");
const menu = (fr: string, en: string, m: "ok" | "next" | "back"): Act => ({
  name: { fr, en },
  do: { menu: m },
  seen: () => null,
  safe: true,
});
const OK = menu("Valider", "Choose", "ok");
const NEXT = menu("Suivant", "Next", "next");
const RESUME = menu("Reprendre", "Resume", "back");
const NEXT_VIEW = press("Vue suivante", "Next view", "nextView", (v) => v.mount);
/** red going out in three seconds, then a watch */
const wreck = (p: Paint, v: View) => p.all(C.dim, 0.6 + 0.4 * beat(v.now, 0.3));

export const MODE_LINES: Record<PupitreMode, ModeLine> = {
  title: { name: { fr: "Écran-titre", en: "Title" }, own: [own("title", "Gargantua", "Gargantua", OK, (p, v) => disc(p, v), { b: NEXT })] },
  menu: { name: { fr: "Menu", en: "Menu" }, own: [own("menu", "Menu", "Menu", OK, (p, v) => disc(p, v, 0.5), { b: NEXT })] },
  pause: { name: { fr: "Pause", en: "Pause" }, own: [own("pause", "Pause", "Pause", RESUME, breath)] },
  photo: {
    name: { fr: "Photo", en: "Photo" },
    own: [
      own(
        "photo",
        "Cadre",
        "Frame",
        press("Enregistrer l'image", "Save the picture", "png", () => null),
        (p) => {
          for (const i of [1, 3, 6, 8]) p.mix(i, C.white, 0.7);
        },
      ),
    ],
  },
  crash: {
    name: { fr: "Appareil perdu", en: "Craft lost" },
    own: [
      own(
        "crash",
        "Appareil perdu",
        "Craft lost",
        press("Recharger", "Load again", "quickLoad", (v) => v.mode),
        wreck,
      ),
    ],
  },
  ejected: { name: { fr: "Éjection", en: "Ejection" }, own: [own("ejected", "Parachute", "Parachute", NEXT_VIEW, breath)] },
  foot: {
    name: { fr: "À pied", en: "On foot" },
    own: [
      own(
        "foot",
        "Boussole",
        "Compass",
        press("Monter à bord", "Get aboard", "leaveShip", (v) => v.mode),
        compass,
        { less, more },
      ),
    ],
  },
  free: { name: { fr: "Caméra libre", en: "Free camera" }, own: [own("free", "Boussole", "Compass", NEXT_VIEW, compass, { less, more })] },
  follow: {
    name: { fr: "Suivre un joueur", en: "Following a player" },
    own: [own("follow", "Son vol", "Their flight", NEXT_VIEW, (p, v) => p.horizon(v.t.attitude.pitch_deg, v.t.attitude.roll_deg))],
  },
  room: { name: { fr: "Salle", en: "Room" }, own: [own("room", "Salle", "Room", NEXT_VIEW, compass)] },
  ground: { name: { fr: "Au sol", en: "On the ground" }, craft: ["ground", "phase", "rotor", "horizon", "attitude"] },
  takeoff: { name: { fr: "Décollage", en: "Take-off" }, craft: ["thrust", "rotor", "attitude", "horizon"] },
  cruise: { name: { fr: "Croisière", en: "Cruise" }, craft: ["orbit", "horizon"] },
  approach: { name: { fr: "Approche", en: "Approach" }, craft: ["final", "entry", "height", "descent", "horizon", "attitude"] },
  combat: { name: { fr: "Combat", en: "Combat" }, craft: ["combat", "horizon", "attitude"] },
  refuel: { name: { fr: "Ravitaillement", en: "Refuelling" }, craft: ["thrust", "horizon", "attitude"] },
  aerobatics: { name: { fr: "Voltige", en: "Aerobatics" }, craft: ["load", "horizon", "attitude"] },
  docking: { name: { fr: "Amarrage", en: "Docking" }, craft: ["docking", "attitude", "orbit", "horizon"] },
  launch: { name: { fr: "Lancement", en: "Launch" }, craft: ["phase", "thrust", "attitude", "horizon"] },
  entry: { name: { fr: "Rentrée", en: "Entry" }, craft: ["entry", "attitude", "horizon"] },
  rescue: { name: { fr: "Sauvetage, treuil", en: "Rescue, hoist" }, craft: ["cable", "height", "horizon", "attitude"] },
  race: { name: { fr: "Course de drones", en: "Drone race" }, craft: ["race", "horizon", "attitude"] },
  school: { name: { fr: "École", en: "School" }, craft: ["horizon", "attitude"] },
  challenge: { name: { fr: "Défi, mission", en: "Challenge, mission" }, craft: ["horizon", "attitude"] },
  blackhole: { name: { fr: "Gargantua", en: "Gargantua" }, craft: ["orbit", "attitude", "horizon"] },
};

/** what every craft has one of, when the mode names nothing it has */
const FIRST = ["horizon", "attitude", "phase"] as const;

/** The pages one turns through now, and the one put forward. */
export function pagesNow(v: View): { pages: readonly Page[]; forward: number } {
  const L = MODE_LINES[v.mode];
  if (L.own) return { pages: L.own, forward: 0 };
  const pages = pagesOf(v);
  const at = [...(L.craft ?? []), ...FIRST].map((id) => pages.findIndex((p) => p.id === id)).find((i) => i >= 0);
  return { pages: pages.length ? pages : MODE_LINES.free.own!, forward: at ?? 0 };
}
export { CRAFT_PAGES };
