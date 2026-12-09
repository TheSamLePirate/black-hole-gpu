/**
 * Pillar 7 — Activities Graph: Missions (Air & Space), Flight School / Lessons,
 * Challenges, Aerobatics Figures & Exceptional Flights (`ACTV-1..ACTV-6`).
 * Since V10 (9 Dec 2026) the behaviour is proved on the real controller by the activities' explorer
 * (tests/verify/activities-explore.test.ts): ACTV-2, ACTV-3 and ACTV-5 are references to its invariants (ProofRef) — they
 * replaced a hand-written BFS (A-P1…A-P4) that modelled no line of the game and a list of names looked for in main.ts, while
 * the real controller ran 26 pairs of activities at once.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type ProofRef, proofRefIssues } from "../../verify/proof-ref";

export type ActivityInvariantId =
  | "ACTV-1:GROUNDING-AND-INTEGRITY"
  | "ACTV-2:MUTUAL-EXCLUSION-OF-ACTIVITIES"
  | "ACTV-3:BACKSPACE-AND-ABORT-SAFETY"
  | "ACTV-4:TARS-AND-BH-REACHABILITY"
  | "ACTV-5:LEAVE-ALL-ON-THE-REAL-CODE"
  | "ACTV-6:CLEAN-EXIT-AND-PAUSE-REACHABILITY";

const ACTIVITIES_EXPLORE = "tests/verify/activities-explore.test.ts";
/** The properties proved on the real controller: one activity at a time (the last one begun wins, D1), Backspace ending a
 *  lesson TARS flies with the rest, the pause's « leave the activity » leaving none. */
export const ACTIVITY_PROOFS: Record<"mutex" | "release" | "leave", ProofRef> = {
  mutex: { test: ACTIVITIES_EXPLORE, invariant: "ACT-1:ONE-ACTIVITY" },
  release: { test: ACTIVITIES_EXPLORE, invariant: "FLT-2:RELEASE-ALL", definedIn: "src/verify/flight-invariants.ts" },
  leave: { test: ACTIVITIES_EXPLORE, invariant: "ACT-2:LEAVE-ALL" },
};

export interface ActivityMachineSpec {
  id: string;
  label: string;
  states: string[];
  files: { path: string; anchors: string[] }[];
}

export const ACTIVITY_MACHINES: ActivityMachineSpec[] = [
  {
    id: "air-missions",
    label: "Air Missions & Mission Editor (Brief -> Active -> Steps -> Debrief)",
    states: ["idle", "briefing", "active", "stepDone", "won", "failed", "debrief"],
    files: [
      { path: "src/game/airmissions.ts", anchors: ["AIR_MISSIONS"] },
      { path: "src/game/missionedit.ts", anchors: ["MissionSpec"] },
      { path: "src/ui/airmission.ts", anchors: ["briefMission"] },
    ],
  },
  {
    id: "space-missions",
    label: "Space Missions & Orbital Campaigns",
    states: ["idle", "briefing", "active", "objectiveDone", "completed", "aborted"],
    files: [
      { path: "src/game/missions.ts", anchors: ["MISSIONS"] },
      { path: "src/ui/spacemissions.ts", anchors: ["spaceMissionPanel"] },
    ],
  },
  {
    id: "flight-school-lessons",
    label: "Flight School, Lessons & Instructor Coaching (Air & Space)",
    states: ["idle", "catalog", "lessonActive", "evaluating", "passed", "debrief"],
    files: [
      { path: "src/game/lessons.ts", anchors: ["LESSONS"] },
      { path: "src/game/course.ts", anchors: ["course"] },
      { path: "src/game/instructor.ts", anchors: ["instructor"] },
      { path: "src/ui/instructor.ts", anchors: ["flightSchool", "InstructorPanel"] },
    ],
  },
  {
    id: "challenges-aerobatics",
    label: "Air/Space Challenges & Aerobatics Figures (Demo vs Judge)",
    states: ["idle", "challengeActive", "figureDemo", "figureJudge", "scored", "aborted"],
    files: [
      { path: "src/game/challenges.ts", anchors: ["CHALLENGES"] },
      { path: "src/game/aerobatics.ts", anchors: ["FIGURE_ORDER"] },
      { path: "src/controller/aerobatics.ts", anchors: ["aeroStart", "aeroStop", "aeroStep"] },
      { path: "src/controller/spacechallenge.ts", anchors: ["spaceChallengeBegin", "spaceChallengeFrame"] },
      { path: "src/ui/challengepanel.ts", anchors: ["flyChallenge", "flyFigure"] },
    ],
  },
  {
    id: "exceptional-flights",
    label: "Exceptional Flights & Curated Scenarios",
    states: ["idle", "framing", "flying", "paused", "returned"],
    files: [
      { path: "src/ui/views.ts", anchors: ["openViews", "ViewsHost"] },
      { path: "src/ui/missions.ts", anchors: ["MissionSelect"] },
    ],
  },
];

export interface ActivityViolation {
  id: string;
  invariant: ActivityInvariantId;
  message: string;
}

export interface ActivitiesVerificationReport {
  machines: number;
  /** the references to the explorer's invariants, and what is wrong with each (empty: real) */
  proofs: { claim: string; ref: ProofRef; issues: string[] }[];
  violations: ActivityViolation[];
  summary: Record<ActivityInvariantId, { pass: boolean; errors: number }>;
}

const ALL_INV: ActivityInvariantId[] = [
  "ACTV-1:GROUNDING-AND-INTEGRITY",
  "ACTV-2:MUTUAL-EXCLUSION-OF-ACTIVITIES",
  "ACTV-3:BACKSPACE-AND-ABORT-SAFETY",
  "ACTV-4:TARS-AND-BH-REACHABILITY",
  "ACTV-5:LEAVE-ALL-ON-THE-REAL-CODE",
  "ACTV-6:CLEAN-EXIT-AND-PAUSE-REACHABILITY",
];

export function verifyActivitiesGraph(
  opts: { repoRoot?: string; proofs?: Partial<typeof ACTIVITY_PROOFS> } = {},
): ActivitiesVerificationReport {
  const root = opts.repoRoot ?? resolve(import.meta.dir, "../../..");
  const violations: ActivityViolation[] = [];
  const read = (rel: string) => {
    const p = resolve(root, rel);
    return existsSync(p) ? readFileSync(p, "utf8") : null;
  };

  for (const m of ACTIVITY_MACHINES) {
    for (const f of m.files) {
      const content = read(f.path);
      if (content === null) {
        violations.push({ id: `actv1-missing:${f.path}`, invariant: "ACTV-1:GROUNDING-AND-INTEGRITY", message: `Missing file ${f.path}` });
        continue;
      }
      for (const a of f.anchors) {
        if (!content.includes(a)) {
          violations.push({
            id: `actv1-anchor:${f.path}:${a}`,
            invariant: "ACTV-1:GROUNDING-AND-INTEGRITY",
            message: `Anchor "${a}" not found in ${f.path}`,
          });
        }
      }
    }
  }

  // ACTV-2, ACTV-3, ACTV-5: proved on the real controller — the explorer's invariants, their references checked real
  const P = { ...ACTIVITY_PROOFS, ...opts.proofs };
  const claims: [keyof typeof ACTIVITY_PROOFS, ActivityInvariantId, string][] = [
    ["mutex", "ACTV-2:MUTUAL-EXCLUSION-OF-ACTIVITIES", "one activity at a time, the last one begun wins"],
    ["release", "ACTV-3:BACKSPACE-AND-ABORT-SAFETY", "Backspace lets every automation go, a lesson TARS flies with them"],
    ["leave", "ACTV-5:LEAVE-ALL-ON-THE-REAL-CODE", "the pause's « leave the activity » leaves none"],
  ];
  const proofs = claims.map(([k, inv, claim]) => ({ claim, inv, ref: P[k], issues: proofRefIssues(P[k], read) }));
  for (const p of proofs)
    for (const i of p.issues) violations.push({ id: `${p.inv.slice(0, 6).toLowerCase()}-proof:${i}`, invariant: p.inv, message: i });

  // ACTV-4: TARS & __bh reachability — and the page's launchers (main.ts)
  const mainSrc = read("src/main.ts") ?? "";
  for (const hook of ["airMissions.fly", "flyChallenge", "flyFigure", "flightSchool", "spaceChallengePlace"]) {
    if (!mainSrc.includes(hook)) {
      violations.push({
        id: `actv4-missing-hook:${hook}`,
        invariant: "ACTV-4:TARS-AND-BH-REACHABILITY",
        message: `main.ts missing activity launcher "${hook}"`,
      });
    }
  }
  const gtSrc = read("src/ai/game-tools.ts") ?? "";
  if (!gtSrc.includes("mission") || (!gtSrc.includes("school") && !gtSrc.includes("challenge") && !gtSrc.includes("flight_action"))) {
    violations.push({
      id: "actv4-tars",
      invariant: "ACTV-4:TARS-AND-BH-REACHABILITY",
      message: "game-tools.ts missing activity reachability anchors",
    });
  }

  // ACTV-6: Clean lesson/activity exit & Pause menu reachability
  const courseSrc = read("src/controller/course.ts") ?? "";
  const pauseSrc = read("src/ui/pause.ts") ?? "";
  for (const req of ["this.instr = null", "this.combatEnd()", "this.aeroStop()", "this.icptOff()", "this.formOff()", "this.aarOff()"]) {
    if (!courseSrc.includes(req)) {
      violations.push({
        id: `actv6-course-off:${req}`,
        invariant: "ACTV-6:CLEAN-EXIT-AND-PAUSE-REACHABILITY",
        message: `courseOff() in src/controller/course.ts missing ${req}`,
      });
    }
  }
  // (the pause's item wired to the game's one table — controller/activity.ts leaveActivities, what ACT-2 proves)
  if (!pauseSrc.includes("pause-leave-activity") || !/leaveActivity: \(\) => \{[\s\S]{0,600}?leaveActivities\(camera\)/.test(mainSrc)) {
    violations.push({
      id: "actv6-pause-leave-activity",
      invariant: "ACTV-6:CLEAN-EXIT-AND-PAUSE-REACHABILITY",
      message: "Pause menu must expose pause-leave-activity wired to leaveActivity() → leaveActivities(camera) in src/main.ts.",
    });
  }

  const summary = {} as ActivitiesVerificationReport["summary"];
  for (const inv of ALL_INV) {
    const errors = violations.filter((v) => v.invariant === inv).length;
    summary[inv] = { pass: errors === 0, errors };
  }
  return {
    machines: ACTIVITY_MACHINES.length,
    proofs: proofs.map(({ claim, ref, issues }) => ({ claim, ref, issues })),
    violations,
    summary,
  };
}
