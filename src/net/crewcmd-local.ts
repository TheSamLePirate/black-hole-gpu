// The orders a crew may give a drone, and to a pilot on foot (docs/PLAN-CREW-TOUS-APPAREILS.md L4): what a spotter does beside a drone's pilot
// — its switches, its camera's tilt, its races and lessons —, never its sticks; out of the craft and back aboard, never a step (Sam:
// « tout sauf le manche »). Each is the game's own tool « drone » or « character », carried out by ui/crew-exec-local.ts.
import type { ActSpec } from "./crewcmd";

type W = { fr: string; en: string };
const W = (fr: string, en: string): W => ({ fr, en });
const D = "drone" as const;
const G = "game" as const;
const BOOL = { type: "boolean" } as const;
const ID = { type: "string", maxLength: 32 } as const;
/** an exercise's title as the console shows it, for the word said of the order (as `school.start`'s) */
const NAME = { type: "string", maxLength: 80 } as const;
export const DRONE_MODES = ["angle", "horizon", "acro", "slow", "normal", "sport", "atti"] as const;
const MODE: Record<string, W> = {
  angle: W("Angle (se remet à plat)", "Angle (levels itself)"),
  horizon: W("Horizon", "Horizon"),
  acro: W("Acro", "Acro"),
  slow: W("Ciné (lent)", "Cine (slow)"),
  normal: W("Normal", "Normal"),
  sport: W("Sport", "Sport"),
  atti: W("ATTI (sans GPS)", "ATTI (no GPS)"),
};
export const modeWords = (k: string): W => MODE[k] ?? W(k, k);

export const LOCAL_ACTS = {
  "dr.arm": {
    fam: D,
    params: { on: BOOL },
    required: ["on"],
    say: (a) => (a.on ? W("drone armé", "drone armed") : W("drone désarmé", "drone disarmed")),
  },
  "dr.mode": {
    fam: D,
    params: { mode: { type: "string", enum: DRONE_MODES } },
    required: ["mode"],
    say: (a) => W(`mode ${modeWords(String(a.mode)).fr}`, `mode ${modeWords(String(a.mode)).en}`),
  },
  "dr.hold": {
    fam: D,
    params: { on: BOOL },
    required: ["on"],
    say: (a) => (a.on ? W("tenue de hauteur", "height hold on") : W("tenue de hauteur coupée", "height hold off")),
  },
  "dr.turtle": {
    fam: D,
    params: { on: BOOL },
    required: ["on"],
    say: (a) => (a.on ? W("mode tortue", "turtle mode") : W("mode tortue coupé", "turtle mode off")),
  },
  "dr.gimbal": {
    fam: D,
    params: { deg: { type: "number", minimum: -90, maximum: 60 } },
    required: ["deg"],
    say: (a) => W(`caméra à ${Math.round(Number(a.deg))}°`, `camera at ${Math.round(Number(a.deg))}°`),
  },
  "dr.relaunch": { fam: D, say: () => W("drone reposé, batterie neuve", "drone set down again, a fresh pack") },
  "dr.race": {
    fam: D,
    params: { id: ID, name: NAME },
    required: ["id"],
    say: (a) => W(`course : ${String(a.name ?? a.id)}`, `race: ${String(a.name ?? a.id)}`),
  },
  "dr.raceStop": { fam: D, say: () => W("course quittée", "race left") },
  "dr.demo": {
    fam: D,
    params: { on: BOOL },
    required: ["on"],
    say: (a) => (a.on ? W("démonstration de la course", "the race’s demonstration") : W("démonstration arrêtée", "demonstration stopped")),
  },
  "dr.lesson": {
    fam: D,
    params: { id: ID, name: NAME },
    required: ["id"],
    say: (a) => W(`leçon : ${String(a.name ?? a.id)}`, `lesson: ${String(a.name ?? a.id)}`),
  },
  "dr.lessonStop": { fam: D, say: () => W("leçon quittée", "lesson left") },
  // (a pilot out of his landed craft, and back)
  "foot.out": { fam: G, say: () => W("sortie à pied", "out on foot") },
  "foot.board": { fam: G, say: () => W("retour à bord", "back aboard") },
} satisfies Record<string, ActSpec>;
