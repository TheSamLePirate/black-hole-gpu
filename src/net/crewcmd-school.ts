// The exercises a crew may begin and end (docs/PLAN-CREW-TOUS-APPAREILS.md L5): the craft flown's own — its lessons, its challenges, its
// missions —, never another craft's: a crew does not change the pilot's craft (NEVER, crewcmd.ts). An exercise sets the flight up anew:
// asked for by a button held, and only so (`confirm`). A helicopter's and a drone's keep their own acts (crewcmd-heli.ts, crewcmd-local.ts).
import type { ActSpec } from "./crewcmd";

/** the lists a console asks for, by what its pilot flies */
export const SCHOOL_LISTS = ["lesson", "challenge", "mission", "view", "rescue", "race"] as const;
export type SchoolList = (typeof SCHOOL_LISTS)[number];
export function schoolLists(craft: string | null | undefined): readonly SchoolList[] {
  switch (craft) {
    case "f35":
      return ["lesson", "challenge", "mission", "view"];
    case "ranger":
    case "lander":
    case "endurance":
    case "shuttle":
      return ["lesson", "challenge", "mission"];
    case "h145":
    case "ec130":
      return ["rescue", "lesson"];
    case "drone":
      return ["lesson", "race"];
    default:
      return [];
  }
}
/** an exercise as the console is told it */
export interface SchoolItem {
  id: string;
  l: { fr: string; en: string };
  about: { fr: string; en: string };
  /** how hard (1 … 3), the best kept: its figure as it is read, its medal */
  level?: number;
  best?: string;
  medal?: "gold" | "silver" | "bronze";
  /** why it cannot be begun now */
  lock?: { fr: string; en: string };
}
export const SCHOOL_WAYS = ["guided", "demo", "try"] as const;

const W = (fr: string, en: string) => ({ fr, en });
export const SCHOOL_ACTS = {
  "school.start": {
    fam: "game",
    params: {
      list: { type: "string", enum: ["lesson", "challenge", "mission", "view"] },
      id: { type: "string", maxLength: 60 },
      how: { type: "string", enum: SCHOOL_WAYS },
      name: { type: "string", maxLength: 80 },
      confirm: { type: "boolean" },
    },
    required: ["list", "id", "confirm"],
    say: (a) => {
      const n = String(a.name ?? a.id);
      return a.list === "lesson"
        ? {
            guided: W(`leçon guidée : ${n}`, `guided lesson: ${n}`),
            demo: W(`démonstration : ${n}`, `demonstration: ${n}`),
            try: W(`essai noté : ${n}`, `graded try: ${n}`),
          }[String(a.how ?? "guided") as "try"]
        : a.list === "challenge"
          ? W(`défi : ${n}`, `challenge: ${n}`)
          : W(`mission : ${n}`, `mission: ${n}`);
    },
  },
  "school.leave": {
    fam: "game",
    params: { confirm: { type: "boolean" } },
    required: ["confirm"],
    say: () => W("exercice quitté", "exercise left"),
  },
} satisfies Record<string, ActSpec>;
