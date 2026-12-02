// The war's mission templates (docs/PLAN-GUERRE-AAA.md W11: « 6 modèles de missions de guerre »): each a whole mission of the France
// theatre — the Charles de Gaulle off Toulon, Cuers-Pierrefeu, the Route Napoléon, the coast — built on the war's units (convoys on their
// roads, anti-aircraft guns, the fleet's cargo, the tanker, fighters sent after a prey, frigates, flight plans), flown as it is or opened in
// the mission editor (src/ui/missioneditor.ts) to be changed. Its words in the player's language when made.
import { type Text, tr } from "../i18n";
import type { MissionSpec } from "./mission";

const L = (fr: string, en: string) => tr({ fr, en });
const CDG = { lat: 42.95, lon: 6.0 };
const CUERS = { lat: 43.247, lon: 6.127 };
const HYERES = { lat: 43.097, lon: 6.146 };

export interface WarTemplate {
  id: string;
  title: Text;
  make(): MissionSpec;
}

export const WAR_TEMPLATES: WarTemplate[] = [
  {
    // (a strike: the column on the Route Napoléon, its gun, a SAM off its flank)
    id: "war-convoi",
    title: { fr: "Frappe sur la route Napoléon", en: "Strike on the Route Napoléon" },
    make: () => ({
      v: 1,
      id: "war-convoi",
      title: L("Frappe sur la route Napoléon", "Strike on the Route Napoléon"),
      brief: L(
        "Une colonne remonte la route Napoléon au nord de Castellane, couverte par un canon antiaérien. Détruisez-la entière ; le SA-6 au sud est en bonus.",
        "A column is climbing the Route Napoléon north of Castellane, covered by an anti-aircraft gun. Destroy all of it; the SA-6 to the south is a bonus.",
      ),
      start: { lat: 43.62, lon: 6.35, alt: 4500, hdg: 20, speed: 230, variant: "B", loadout: "ag", wingmen: 1 },
      time: { localHour: 11 },
      weather: { preset: "fair", wind: 1 },
      units: [
        ...(["tank", "aaa", "tank", "truck"] as const).map((kind, k) => ({
          id: `c${k + 1}`,
          kind,
          name: `${L("Colonne", "Column")} ${k + 1}`,
          road: { id: "napoleon", s: 3000 - 50 * k, speed: 9, convoy: "napoleon" },
        })),
        { id: "sam", kind: "sam" as const, name: "SA-6", at: { lat: 43.8, lon: 6.42 } },
      ],
      objectives: [
        { id: "column", kind: "destroy", units: ["c1", "c2", "c3", "c4"], text: L("Détruire la colonne", "Destroy the column") },
        {
          id: "sam",
          kind: "destroy",
          units: ["sam"],
          optional: true,
          points: 30,
          text: L("Détruire le SA-6 (bonus)", "Destroy the SA-6 (bonus)"),
        },
      ],
      triggers: [],
      limit: 1800,
    }),
  },
  {
    // (an air defence: the base of Cuers, two raids of fighters from the sea)
    id: "war-cuers",
    title: { fr: "Défense de Cuers-Pierrefeu", en: "Defence of Cuers-Pierrefeu" },
    make: () => ({
      v: 1,
      id: "war-cuers",
      title: L("Défense de Cuers-Pierrefeu", "Defence of Cuers-Pierrefeu"),
      brief: L(
        "Deux vagues de chasseurs viennent du large sur la base de Cuers-Pierrefeu. Tenez la tour huit minutes et abattez-les.",
        "Two waves of fighters are coming in from the sea at the Cuers-Pierrefeu base. Hold the tower for eight minutes and shoot them down.",
      ),
      start: { lat: 43.2, lon: 6.1, alt: 5000, hdg: 160, speed: 230, variant: "B", loadout: "aa", wingmen: 1 },
      time: { localHour: 16 },
      weather: { preset: "fair", wind: 1 },
      units: [
        { id: "tower", kind: "bunker", side: "friend", name: L("Tour de Cuers", "Cuers tower"), at: CUERS },
        { id: "w1a", kind: "fighter", name: "RAID 1A", at: { lat: 42.7, lon: 6.3, alt: 6000 }, hdg: 340, speed: 240 },
        { id: "w1b", kind: "fighter", name: "RAID 1B", at: { lat: 42.68, lon: 6.34, alt: 6200 }, hdg: 340, speed: 240 },
        { id: "w2a", kind: "fighter", name: "RAID 2A", at: { lat: 42.6, lon: 6.0, alt: 7000 }, hdg: 10, speed: 250, later: true },
        { id: "w2b", kind: "fighter", name: "RAID 2B", at: { lat: 42.58, lon: 6.04, alt: 7200 }, hdg: 10, speed: 250, later: true },
      ],
      objectives: [
        { id: "hold", kind: "protect", unit: "tower", seconds: 480, text: L("Tenir la tour 8 min", "Hold the tower for 8 min") },
        { id: "raids", kind: "destroy", units: ["w1a", "w1b", "w2a", "w2b"], text: L("Abattre les deux vagues", "Shoot down both waves") },
      ],
      triggers: [
        {
          id: "wave2",
          when: { time: 180 },
          do: [
            { say: L("AWACS : deuxième vague, plein sud, 50 km.", "AWACS: second wave, due south, 50 km.") },
            { spawn: "w2a" },
            { spawn: "w2b" },
          ],
        },
      ],
      limit: 1500,
    }),
  },
  {
    // (an escort and a tanker: the cargo bound out to sea, TEXACO on its racetrack on the way)
    id: "war-ravito",
    title: { fr: "Escorte longue avec ravitaillement", en: "Long escort with refuelling" },
    make: () => ({
      v: 1,
      id: "war-ravito",
      title: L("Escorte longue avec ravitaillement", "Long escort with refuelling"),
      brief: L(
        "Escortez le cargo jusqu'à son rendez-vous au large. TEXACO 11 tient son hippodrome sur la route : ravitaillez-vous (roue › Ravitaillement) avant l'arrivée des chasseurs.",
        "Escort the cargo to its rendezvous out at sea. TEXACO 11 flies its racetrack on the way: refuel (wheel › Air refuelling) before the fighters come.",
      ),
      start: { lat: 43.0, lon: 5.95, alt: 6000, hdg: 115, speed: 220, variant: "B", loadout: "aa", wingmen: 1, fuel: 0.45 },
      time: { localHour: 14 },
      weather: { preset: "fair", wind: 1 },
      units: [
        {
          id: "cargo",
          kind: "airliner",
          fleet: true,
          side: "friend",
          name: "CARGO 02",
          at: { lat: 42.985, lon: 6.02, alt: 6000 },
          hdg: 115,
          speed: 180,
          route: [{ lat: 42.6, lon: 6.9, alt: 6000 }],
        },
        { id: "tk", kind: "airliner", tanker: true, side: "friend", name: "TEXACO 11", at: { lat: 42.9, lon: 6.3, alt: 7000 }, hdg: 115 },
        {
          id: "b1",
          kind: "fighter",
          name: "BANDIT 1",
          at: { lat: 42.4, lon: 7.1, alt: 6500 },
          hdg: 300,
          speed: 240,
          prey: "cargo",
          later: true,
        },
        {
          id: "b2",
          kind: "fighter",
          name: "BANDIT 2",
          at: { lat: 42.38, lon: 7.15, alt: 6800 },
          hdg: 300,
          speed: 240,
          prey: "cargo",
          later: true,
        },
      ],
      objectives: [
        {
          id: "escort",
          kind: "escort",
          unit: "cargo",
          until: { lat: 42.6, lon: 6.9, radius: 15_000 },
          within: 60_000,
          text: L("Escorter le cargo jusqu'au large", "Escort the cargo out to sea"),
        },
        { id: "bandits", kind: "destroy", units: ["b1", "b2"], text: L("Abattre les deux chasseurs", "Shoot down both fighters") },
      ],
      triggers: [
        {
          id: "raid",
          when: { time: 300 },
          do: [
            { say: L("AWACS : deux chasseurs au sud-est, sur le cargo.", "AWACS: two fighters south-east, after the cargo.") },
            { spawn: "b1" },
            { spawn: "b2" },
          ],
        },
      ],
      limit: 2400,
    }),
  },
  {
    // (an interception: an airliner silent off the coast, identified, led to Hyères)
    id: "war-interception",
    title: { fr: "Interception d'un avion de ligne", en: "Intercepting an airliner" },
    make: () => ({
      v: 1,
      id: "war-interception",
      title: L("Interception d'un avion de ligne", "Intercepting an airliner"),
      brief: L(
        "Un avion de ligne ne répond plus au large de Toulon, transpondeur coupé. Identifiez-le de près, puis escortez-le jusqu'à Hyères.",
        "An airliner no longer answers off Toulon, its transponder off. Identify it up close, then escort it to Hyères.",
      ),
      start: { lat: 43.1, lon: 6.15, alt: 6000, hdg: 180, speed: 250, variant: "B", loadout: "aa", wingmen: 1 },
      time: { localHour: 20 },
      weather: { preset: "fair", wind: 1 },
      units: [
        { id: "silent", kind: "airliner", side: "neutral", name: "AZL777", at: { lat: 42.7, lon: 5.6, alt: 10_000 }, hdg: 80, speed: 220 },
      ],
      objectives: [
        { id: "id", kind: "identify", unit: "silent", within: 900, text: L("Identifier l'avion de ligne", "Identify the airliner") },
        {
          id: "lead",
          kind: "escort",
          unit: "silent",
          after: "id",
          until: { ...HYERES, radius: 8000 },
          within: 8000,
          text: L("L'escorter jusqu'à Hyères", "Escort it to Hyères"),
        },
      ],
      triggers: [{ id: "lead-hyeres", when: { done: "id" }, do: [{ course: { unit: "silent", to: { ...HYERES, alt: 3000 } } }] }],
      limit: 2100,
    }),
  },
  {
    // (a naval strike: off the Charles de Gaulle's deck, two frigates with JSMs, back aboard)
    id: "war-navale",
    title: { fr: "Attaque navale", en: "Naval strike" },
    make: () => ({
      v: 1,
      id: "war-navale",
      title: L("Attaque navale", "Naval strike"),
      brief: L(
        "Catapultez-vous du Charles de Gaulle. Deux frégates ennemies croisent au sud-est : coulez-les au JSM, puis appontez.",
        "Catapult off the Charles de Gaulle. Two enemy frigates are cruising to the south-east: sink them with JSMs, then land aboard.",
      ),
      start: { lat: CDG.lat, lon: CDG.lon, alt: 0, hdg: 0, speed: 0, variant: "C", loadout: "as", carrier: "cdg", wingmen: 1 },
      time: { localHour: 9 },
      weather: { preset: "fair", wind: 1 },
      units: [
        { id: "cdg", kind: "carrier", carrier: "cdg", at: CDG },
        { id: "f1", kind: "ship", name: L("Frégate 1", "Frigate 1"), at: { lat: 42.55, lon: 6.7 }, hdg: 250, speed: 8 },
        { id: "f2", kind: "ship", name: L("Frégate 2", "Frigate 2"), at: { lat: 42.5, lon: 6.78 }, hdg: 250, speed: 8 },
      ],
      objectives: [
        { id: "ships", kind: "destroy", units: ["f1", "f2"], text: L("Couler les deux frégates", "Sink both frigates") },
        {
          id: "home",
          kind: "land",
          carrier: "cdg",
          after: "ships",
          text: L("Apponter sur le Charles de Gaulle", "Land aboard the Charles de Gaulle"),
        },
      ],
      triggers: [],
      limit: 2700,
    }),
  },
  {
    // (a combat air patrol on a flight plan: its points over the coast, the bandits that come, home to Hyères)
    id: "war-cap",
    title: { fr: "Patrouille sur la côte", en: "Patrol over the coast" },
    make: () => ({
      v: 1,
      id: "war-cap",
      title: L("Patrouille sur la côte", "Patrol over the coast"),
      brief: L(
        "Patrouillez de Toulon à Saint-Tropez par les îles d'Hyères avec votre ailier ; un drone de reconnaissance suit son plan de vol au large, deux chasseurs viendront le couvrir. Abattez-les tous, puis posez-vous à Hyères.",
        "Patrol from Toulon to Saint-Tropez by the Hyères islands with your wingman; a reconnaissance drone flies its flight plan offshore, two fighters will come to cover it. Shoot them all down, then land at Hyères.",
      ),
      start: { lat: 43.08, lon: 5.95, alt: 5000, hdg: 100, speed: 230, variant: "B", loadout: "aa", wingmen: 1 },
      time: { localHour: 18 },
      weather: { preset: "fair", wind: 1 },
      units: [
        {
          id: "drone",
          kind: "drone",
          name: "RECCE",
          at: { lat: 42.85, lon: 6.2, alt: 4000 },
          hdg: 90,
          speed: 60,
          route: [
            { lat: 42.85, lon: 6.6, alt: 4000 },
            { lat: 43.0, lon: 6.75, alt: 4000 },
            { lat: 42.85, lon: 6.2, alt: 4000 },
          ],
        },
        {
          id: "c1",
          kind: "fighter",
          name: "COVER 1",
          at: { lat: 42.55, lon: 6.9, alt: 7000 },
          hdg: 320,
          speed: 240,
          prey: "drone",
          later: true,
        },
        { id: "c2", kind: "fighter", name: "COVER 2", at: { lat: 42.53, lon: 6.95, alt: 7200 }, hdg: 320, speed: 240, later: true },
      ],
      objectives: [
        { id: "drone", kind: "destroy", units: ["drone"], text: L("Abattre le drone", "Shoot down the drone") },
        { id: "cover", kind: "destroy", units: ["c1", "c2"], text: L("Abattre la couverture", "Shoot down its cover") },
        { id: "home", kind: "land", at: { ...HYERES, radius: 5000 }, after: "cover", text: L("Se poser à Hyères", "Land at Hyères") },
      ],
      triggers: [
        {
          id: "cover",
          when: { time: 240 },
          do: [
            { say: L("AWACS : deux chasseurs couvrent le drone.", "AWACS: two fighters covering the drone.") },
            { spawn: "c1" },
            { spawn: "c2" },
          ],
        },
      ],
      limit: 2400,
    }),
  },
];
