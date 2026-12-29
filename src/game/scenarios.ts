// The F-35's fights (docs/PLAN-F35.md, F10): each over a real range of the Mojave — the R-2508 complex round
// Edwards and China Lake —, its anchor (the local frame's origin), the player's start in it, its loadout, its
// targets (game/combat.ts). Won when every target that counts is destroyed; lost when the player is.

import type { Text } from "../i18n";
import { type Loadout, roadAt, roadLengths, type TargetKind, type TargetSpec } from "./combat";
import ROUTES from "./war-routes.json";

export interface Scenario {
  id: string;
  title: Text;
  brief: Text;
  /** the frame's origin: latitude, longitude [°] */
  anchor: { lat: number; lon: number };
  /** the player's start: east, north [m] from the anchor, its height over the ground [m], heading [°], speed [m/s] */
  start: { e: number; n: number; agl: number; hdg: number; speed: number };
  loadout: Loadout["id"];
  targets: TargetSpec[];
  /** a time limit [s] */
  limit: number;
  /** a mission's fight (controller/mission.ts): won or lost by its objectives, not by its targets all down */
  mission?: boolean;
}

/** The mean radius the fight's frame maps east and north with (controller/combat.ts globeMap, groundAt; CombatWorld.earthOf) [m]. */
const R_MAP = 6_371_008.8;
const RAD = Math.PI / 180;

/** A road of src/game/war-routes.json (scripts/build-war-routes.ts — OpenStreetMap's) in a fight's frame: its points east, north [m] of
 *  the anchor, as the frame maps them. */
export function roadIn(id: keyof typeof ROUTES, anchor: { lat: number; lon: number }): [number, number][] {
  return ROUTES[id].pts.map(([la, lo]) => [
    (lo! - anchor.lon) * RAD * R_MAP * Math.cos(anchor.lat * RAD),
    (la! - anchor.lat) * RAD * R_MAP,
  ]);
}

/** A convoy on a road (W7): its vehicles in a column from `s` metres along it — the first ahead —, `gap` metres apart, at `speed`. */
export function convoy(
  pts: [number, number][],
  name: string,
  kinds: TargetKind[],
  o: { s: number; gap?: number; speed?: number },
): TargetSpec[] {
  const gap = o.gap ?? 45;
  const count: Partial<Record<TargetKind, number>> = {};
  return kinds.map((kind, k) => {
    count[kind] = (count[kind] ?? 0) + 1;
    return {
      kind,
      at: [0, 0, 0],
      name: `${name} ${kind === "aaa" ? "AAA" : kind.toUpperCase()} ${count[kind]}`,
      road: { pts, s: Math.max(o.s - k * gap, 0), speed: o.speed ?? 11, convoy: name },
    };
  });
}

/** A place beside a road: `s` metres along it, `side` metres off to its left (+) or right (−); east, north [m]. */
export function besideRoad(pts: [number, number][], s: number, side: number): [number, number, number] {
  const on = roadAt(pts, roadLengths(pts), s);
  return [on.e - on.dir[1] * side, on.n + on.dir[0] * side, 0];
}

// (the war's French theatre — PLAN-GUERRE-AAA W7 —: the Alps' convoy on the Route Napoléon out of Castellane, the Cuers-Pierrefeu naval
// air base by its runway 11/29 — its axis at 110° —, the frigates off Toulon)
const ALPS = { lat: 43.88, lon: 6.46 };
const NAPOLEON = roadIn("napoleon", ALPS);
const CUERS = { lat: 43.247615, lon: 6.126654 };
const D14 = roadIn("cuers", CUERS);
/** Cuers-Pierrefeu's runway frame: `a` metres along its axis (110°, east-south-east), `n` metres off it to the north-north-east */
const lftf = (a: number, n: number): [number, number, number] => {
  const ax = [Math.sin(110 * RAD), Math.cos(110 * RAD)],
    nx = [Math.sin(20 * RAD), Math.cos(20 * RAD)];
  return [ax[0]! * a + nx[0]! * n, ax[1]! * a + nx[1]! * n, 0];
};

export const SCENARIOS: Scenario[] = [
  {
    id: "drones",
    title: { fr: "Chasse aux drones", en: "Drone hunt" },
    brief: {
      fr: "Cinq drones cibles au-dessus du lac Rogers. Radar (Tab), AIM-120 au-delà de 15 km, AIM-9X de près, canon (Espace) pour finir.",
      en: "Five target drones over Rogers Dry Lake. Radar (Tab), AIM-120 beyond 15 km, AIM-9X close in, the gun (Space) to finish.",
    },
    anchor: { lat: 34.95, lon: -117.8 },
    start: { e: -30_000, n: -22_000, agl: 4500, hdg: 50, speed: 240 },
    loadout: "aa",
    targets: [
      { kind: "drone", at: [0, 0, 4000], hdg: 90, name: "BQM-1" },
      { kind: "drone", at: [6000, 4000, 3000], hdg: 200, name: "BQM-2" },
      { kind: "drone", at: [-5000, 7000, 5500], hdg: 30, name: "BQM-3" },
      { kind: "drone", at: [9000, -6000, 2500], hdg: 300, name: "BQM-4" },
      { kind: "drone", at: [14_000, 9000, 6000], hdg: 160, speed: 160, name: "BQM-5" },
    ],
    limit: 600,
  },
  {
    id: "guns",
    title: { fr: "Duel au canon", en: "Guns only" },
    brief: {
      fr: "Un contre un au-dessus de la vallée de Panamint, au canon seul : l'agresseur tourne serré et tire. Ne restez pas devant lui.",
      en: "One against one over the Panamint Valley, guns only: the aggressor turns hard and shoots. Don't stay before its nose.",
    },
    anchor: { lat: 36.1, lon: -117.25 },
    start: { e: 0, n: -9000, agl: 4000, hdg: 0, speed: 250 },
    loadout: "gun",
    targets: [{ kind: "fighter", at: [1500, 9000, 4200], hdg: 180, speed: 250, name: "BANDIT" }],
    limit: 420,
  },
  {
    // (the war mode's dogfight — PLAN-GUERRE-AAA W6, over the Mediterranean off Toulon: two aggressors on the real flight model, their
    // brain's manoeuvres — game/bfm.ts —, against the pilot and his wingman; guns and short-range missiles)
    id: "dogfight",
    title: { fr: "Dogfight à deux contre deux — Méditerranée", en: "Two-versus-two dogfight — Mediterranean" },
    brief: {
      fr: "Au large de Toulon, deux agresseurs arrivent de face. Votre ailier (réglage Ailiers) engage avec vous. Ils cassent, font des yo-yo et des ciseaux : gardez votre vitesse, coupez à l'intérieur, canon et AIM-9X.",
      en: "Off Toulon, two aggressors come head-on. Your wingman (the Wingmen setting) engages with you. They break, yo-yo and scissor: keep your speed, cut inside, the gun and the AIM-9X.",
    },
    anchor: { lat: 42.95, lon: 6.0 },
    start: { e: 0, n: -14_000, agl: 4500, hdg: 0, speed: 230 },
    loadout: "aa",
    targets: [
      { kind: "fighter", at: [-1500, 9000, 4600], hdg: 180, speed: 230, name: "BANDIT 1" },
      { kind: "fighter", at: [1500, 10_500, 4300], hdg: 180, speed: 230, name: "BANDIT 2" },
    ],
    limit: 600,
  },
  {
    id: "bvr",
    title: { fr: "Interception à deux contre un", en: "Two-ship intercept" },
    brief: {
      fr: "Deux agresseurs armés de missiles infrarouges arrivent du nord. Tirez au-delà de leur portée, leurrez (−) ce qui vous poursuit.",
      en: "Two aggressors with infrared missiles inbound from the north. Shoot beyond their reach, decoy (−) what chases you.",
    },
    anchor: { lat: 35.75, lon: -117.6 },
    start: { e: 0, n: -40_000, agl: 7000, hdg: 0, speed: 260 },
    loadout: "aa",
    targets: [
      { kind: "fighter", at: [-3000, 30_000, 7000], hdg: 180, speed: 260, name: "BANDIT 1" },
      { kind: "fighter", at: [4000, 34_000, 6500], hdg: 180, speed: 260, name: "BANDIT 2" },
    ],
    limit: 600,
  },
  {
    id: "strike",
    title: { fr: "Frappe au sol", en: "Ground strike" },
    brief: {
      fr: "Un site SA-11, ses camions, un bunker près de China Lake. Volez bas sous son radar (150 m), larguez les JDAM (Entrée) sur le verrou.",
      en: "An SA-11 site, its trucks, a bunker near China Lake. Fly low under its radar (150 m), release the JDAMs (Enter) on the lock.",
    },
    anchor: { lat: 35.68, lon: -117.75 },
    start: { e: -2000, n: -45_000, agl: 600, hdg: 5, speed: 240 },
    loadout: "ag",
    targets: [
      { kind: "sam", at: [0, 0, 0], name: "SA-11" },
      { kind: "truck", at: [120, 80, 0], name: "TEL 1" },
      { kind: "truck", at: [-150, 60, 0], name: "TEL 2" },
      { kind: "bunker", at: [1800, -900, 0], name: "BUNKER" },
    ],
    limit: 600,
  },
  {
    // (the war mode — Sam, 6 Nov 2026 —: the National Training Center's range at Fort Irwin, where armour trains: an armoured
    // column on its road, two SA-11 batteries covering it — their launchers' turrets turning onto the jet, their missiles
    // leaving the rails —, the trucks of its supply, two bunkers)
    id: "war",
    title: { fr: "Guerre : colonne blindée", en: "War: armoured column" },
    brief: {
      fr: "Une colonne de chars, ses camions et ses bunkers sur le champ de tir de Fort Irwin, sous la protection de deux batteries SA-11. Restez sous 150 m pour leur échapper, détruisez les lanceurs d'abord, puis la colonne aux JDAM.",
      en: "A column of tanks, its trucks and bunkers on the Fort Irwin range, covered by two SA-11 batteries. Stay under 150 m to slip them, kill the launchers first, then the column with the JDAMs.",
    },
    anchor: { lat: 35.3, lon: -116.62 },
    start: { e: -6000, n: -38_000, agl: 400, hdg: 10, speed: 230 },
    loadout: "ag",
    targets: [
      { kind: "sam", at: [-2500, 3000, 0], hdg: 190, name: "SA-11 NORTH" },
      { kind: "sam", at: [3200, -1500, 0], hdg: 220, name: "SA-11 EAST" },
      ...[0, 1, 2, 3, 4, 5].map((k) => ({
        kind: "tank" as const,
        at: [-400 + 22 * k, -1200 + 60 * k, 0] as [number, number, number],
        hdg: 20,
        name: `TANK ${k + 1}`,
      })),
      ...[0, 1, 2, 3].map((k) => ({
        kind: "truck" as const,
        at: [-480 + 18 * k, -1500 - 45 * k, 0] as [number, number, number],
        hdg: 20,
        name: `TRUCK ${k + 1}`,
      })),
      { kind: "bunker", at: [900, 1800, 0], hdg: 180, name: "BUNKER 1" },
      { kind: "bunker", at: [1100, 1650, 0], hdg: 180, name: "BUNKER 2" },
    ],
    limit: 900,
  },
  {
    // (the war mode's airfield — Sam, 6 Nov 2026: « des bâtiments à détruire, des aéroports » —: Bicycle Lake Army Airfield in
    // the Fort Irwin range, its hardened shelters in a row, its tower, its fuel farm, an SA-11 battery covering it — the
    // bombs' craters left on the ground)
    id: "war-airbase",
    title: { fr: "Guerre : base aérienne", en: "War: airbase" },
    brief: {
      fr: "La base de Bicycle Lake, ses abris durcis, sa tour, ses réserves de carburant, défendue par une batterie SA-11. Neutralisez le lanceur, puis détruisez abris, tour et carburant aux JDAM.",
      en: "Bicycle Lake airbase, its hardened shelters, its tower, its fuel farm, defended by an SA-11 battery. Take out the launcher, then destroy the shelters, the tower and the fuel with the JDAMs.",
    },
    anchor: { lat: 35.2803, lon: -116.6291 },
    start: { e: 3000, n: -32_000, agl: 500, hdg: 355, speed: 230 },
    loadout: "ag",
    targets: [
      { kind: "sam", at: [1800, 2200, 0], hdg: 200, name: "SA-11" },
      ...[0, 1, 2].map((k) => ({
        kind: "bunker" as const,
        at: [-700 + 45 * k, 420, 0] as [number, number, number],
        hdg: 180,
        name: `SHELTER ${k + 1}`,
        mesh: "gu-has",
      })),
      { kind: "bunker", at: [250, 260, 0], hdg: 180, name: "TOWER", mesh: "gu-tower" },
      { kind: "bunker", at: [-1000, -350, 0], hdg: 0, name: "FUEL 1", mesh: "gu-fuel" },
      { kind: "bunker", at: [-975, -385, 0], hdg: 0, name: "FUEL 2", mesh: "gu-fuel" },
      { kind: "truck", at: [-860, -300, 0], hdg: 90, name: "TANKER TRUCK" },
    ],
    limit: 900,
  },
  {
    // (W7 — the Alps: an armoured column on the Route Napoléon — OpenStreetMap's D 4085, out of Castellane over the Col des Lèques —,
    // driving; its anti-aircraft gun in the column, another at the col, an SA-11 above the road)
    id: "alpes-convoi",
    title: { fr: "Guerre : convoi sur la route Napoléon", en: "War: convoy on the Route Napoléon" },
    brief: {
      fr: "Une colonne blindée monte la route Napoléon depuis Castellane vers le col des Lèques. Un canon antiaérien roule avec elle, un autre tient le col, un SA-11 couvre la vallée. Arrivez bas par les gorges, frappez la tête de colonne pour bloquer la route, restez hors des 2,5 km des canons.",
      en: "An armoured column climbs the Route Napoléon from Castellane to the Col des Lèques. An anti-aircraft gun drives with it, another holds the col, an SA-11 covers the valley. Come in low up the gorges, hit the column's head to block the road, stay beyond the guns' 2.5 km.",
    },
    anchor: ALPS,
    start: { e: 4000, n: -38_000, agl: 700, hdg: 355, speed: 230 },
    loadout: "ag",
    targets: [
      ...convoy(NAPOLEON, "COLUMN", ["tank", "tank", "aaa", "tank", "truck", "truck", "tank", "truck"], { s: 2600, speed: 10 }),
      { kind: "aaa", at: besideRoad(NAPOLEON, 9200, 60), hdg: 150, name: "AAA COL" },
      { kind: "sam", at: besideRoad(NAPOLEON, 6200, -700), hdg: 160, name: "SA-11 VERDON" },
    ],
    limit: 900,
  },
  {
    // (W7 — the coast: the Cuers-Pierrefeu naval air base taken — its shelters, its tower, its fuel by its runway 11/29 —, two
    // anti-aircraft guns at its ends, an SA-11 north of it; its supply convoy driving the D 14 from Cuers)
    id: "cuers-base",
    title: { fr: "Guerre : la base de Cuers-Pierrefeu", en: "War: Cuers-Pierrefeu airbase" },
    brief: {
      fr: "La base aéronavale de Cuers-Pierrefeu est tombée : abris, tour et carburant le long de sa piste, deux canons antiaériens à ses extrémités, un SA-11 au nord ; son ravitaillement arrive par la D 14. Venez de la mer, le SA-11 d'abord, puis la base et le convoi.",
      en: "The Cuers-Pierrefeu naval air base has fallen: shelters, tower and fuel along its runway, two anti-aircraft guns at its ends, an SA-11 to the north; its supply comes up the D 14. Come in from the sea, the SA-11 first, then the base and the convoy.",
    },
    anchor: CUERS,
    start: { e: 3000, n: -36_000, agl: 500, hdg: 355, speed: 230 },
    loadout: "ag",
    targets: [
      { kind: "sam", at: lftf(400, 2300), hdg: 200, name: "SA-11 CUERS" },
      { kind: "aaa", at: lftf(-1150, 120), hdg: 200, name: "AAA WEST" },
      { kind: "aaa", at: lftf(1150, -120), hdg: 20, name: "AAA EAST" },
      ...[0, 1, 2].map((k) => ({
        kind: "bunker" as const,
        at: lftf(-500 + 60 * k, 230),
        hdg: 200,
        name: `SHELTER ${k + 1}`,
        mesh: "gu-has",
      })),
      { kind: "bunker", at: lftf(150, 180), hdg: 200, name: "TOWER", mesh: "gu-tower" },
      { kind: "bunker", at: lftf(650, 260), hdg: 0, name: "FUEL 1", mesh: "gu-fuel" },
      { kind: "bunker", at: lftf(690, 280), hdg: 0, name: "FUEL 2", mesh: "gu-fuel" },
      ...convoy(D14, "SUPPLY", ["truck", "truck", "aaa", "truck"], { s: 900, speed: 12 }),
    ],
    limit: 900,
  },
  {
    // (W7 — the sea: two frigates off Toulon, under way, their own surface-to-air missiles; the JSM's)
    id: "fregates",
    title: { fr: "Guerre : frégates au large de Toulon", en: "War: frigates off Toulon" },
    brief: {
      fr: "Deux frégates ennemies font route au large de Toulon, leurs missiles sol-air prêts. Verrouillez-les au radar (Tab) et tirez les JSM de loin, à basse altitude ; gardez les AIM-9X pour l'escorte.",
      en: "Two enemy frigates are under way off Toulon, their surface-to-air missiles ready. Lock them on the radar (Tab) and fire the JSMs from afar, low; keep the AIM-9X for the escort.",
    },
    anchor: { lat: 42.85, lon: 6.05 },
    start: { e: -5000, n: -60_000, agl: 300, hdg: 5, speed: 240 },
    loadout: "as",
    targets: [
      { kind: "ship", at: [0, 0, 0], hdg: 250, speed: 9, name: "FRIGATE 1" },
      { kind: "ship", at: [1800, 1200, 0], hdg: 250, speed: 9, name: "FRIGATE 2" },
    ],
    limit: 900,
  },
];
