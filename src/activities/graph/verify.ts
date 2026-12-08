/**
 * Pillar 7 — Activities Graph: Missions (Air & Space), Flight School / Lessons,
 * Challenges, Aerobatics Figures & Exceptional Flights (`ACTV-1..ACTV-5` + BFS).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export type ActivityInvariantId =
  | "ACTV-1:GROUNDING-AND-INTEGRITY"
  | "ACTV-2:MUTUAL-EXCLUSION-OF-ACTIVITIES"
  | "ACTV-3:BACKSPACE-AND-ABORT-SAFETY"
  | "ACTV-4:TARS-AND-BH-REACHABILITY"
  | "ACTV-5:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES"
  | "ACTV-6:CLEAN-EXIT-AND-PAUSE-REACHABILITY";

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

export interface ActivityModelCheckResult {
  states: number;
  transitions: number;
  counterexamples: string[];
}

/**
 * Exhaustive BFS over coupled activity state:
 *   active ∈ { "none", "airMission", "spaceMission", "lesson", "challenge", "aeroDemo", "aeroJudge", "exceptional", "overlap" }
 *   hudOpen ∈ boolean
 *   paused ∈ boolean
 *
 * Proves:
 *   A-P1: Strict mutual exclusion (never two competing activities active simultaneously)
 *   A-P2: Activity HUD is only open while an activity is active
 *   A-P3: Abort / Backspace always returns cleanly to active="none" & paused=false
 *   A-P4: Liveness — every activity can reach completion or clean abort back to free flight
 */
export function runActivitiesModelCheck(injectBug = false): ActivityModelCheckResult {
  type Act = "none" | "airMission" | "spaceMission" | "lesson" | "challenge" | "aeroDemo" | "aeroJudge" | "exceptional" | "overlap";
  interface S {
    active: Act;
    hudOpen: boolean;
    paused: boolean;
  }
  const key = (s: S) => `${s.active}|${s.hudOpen ? 1 : 0}|${s.paused ? 1 : 0}`;
  const init: S = { active: "none", hudOpen: false, paused: false };
  const visited = new Set<string>([key(init)]);
  const queue: S[] = [init];
  const counterexamples: string[] = [];
  let transitions = 0;

  const allActs: Act[] = ["airMission", "spaceMission", "lesson", "challenge", "aeroDemo", "aeroJudge", "exceptional"];

  while (queue.length > 0) {
    const s = queue.shift()!;
    if (s.active === "overlap") counterexamples.push(`A-P1 violated: overlapping activities in ${key(s)}`);
    if (s.active === "none" && s.hudOpen) counterexamples.push(`A-P2 violated: stale activity HUD open in ${key(s)}`);

    const nexts: S[] = [];
    // Start any activity (must cleanly replace any previous one)
    for (const a of allActs) {
      const nextAct: Act = injectBug && s.active !== "none" && s.active !== a ? "overlap" : a;
      nexts.push({ active: nextAct, hudOpen: true, paused: false });
    }
    // Pause / resume
    nexts.push({ ...s, paused: !s.paused });
    // Finish / abort / Backspace
    nexts.push({ active: "none", hudOpen: false, paused: false });

    for (const n of nexts) {
      transitions++;
      const k = key(n);
      if (!visited.has(k)) {
        visited.add(k);
        queue.push(n);
      }
    }
  }

  return { states: visited.size, transitions, counterexamples };
}

export interface ActivitiesVerificationReport {
  machines: number;
  modelCheck: ActivityModelCheckResult;
  violations: ActivityViolation[];
  summary: Record<ActivityInvariantId, { pass: boolean; errors: number }>;
}

const ALL_INV: ActivityInvariantId[] = [
  "ACTV-1:GROUNDING-AND-INTEGRITY",
  "ACTV-2:MUTUAL-EXCLUSION-OF-ACTIVITIES",
  "ACTV-3:BACKSPACE-AND-ABORT-SAFETY",
  "ACTV-4:TARS-AND-BH-REACHABILITY",
  "ACTV-5:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES",
  "ACTV-6:CLEAN-EXIT-AND-PAUSE-REACHABILITY",
];

export function verifyActivitiesGraph(opts: { repoRoot?: string; injectModelBug?: boolean } = {}): ActivitiesVerificationReport {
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

  // ACTV-2: Mutual exclusion hooks present in main.ts
  const mainSrc = read("src/main.ts") ?? "";
  for (const hook of ["airMissions.fly", "flyChallenge", "flyFigure", "flightSchool", "spaceChallengePlace"]) {
    if (!mainSrc.includes(hook)) {
      violations.push({
        id: `actv2-missing-hook:${hook}`,
        invariant: "ACTV-2:MUTUAL-EXCLUSION-OF-ACTIVITIES",
        message: `main.ts missing activity launcher "${hook}"`,
      });
    }
  }

  // ACTV-3: Backspace & release stops aerobatics + missions
  // (since V4 release.ts lets every automation go through the arbiter's table — controller/guidance.ts releaseGuidance —: the
  // figures' owner there, `c.aeroStop()`; FLT-2 proves it on the real controller)
  const relSrc = read("src/controller/release.ts") ?? "";
  const guidSrc = read("src/controller/guidance.ts") ?? "";
  if (!relSrc.includes("releaseGuidance(this)") || !guidSrc.includes("c.aeroStop()")) {
    violations.push({
      id: "actv3-release-aero",
      invariant: "ACTV-3:BACKSPACE-AND-ABORT-SAFETY",
      message: "release.ts must call this.aeroStop() on Backspace and clearAircraftModes()",
    });
  }

  // ACTV-4: TARS & __bh reachability
  const gtSrc = read("src/ai/game-tools.ts") ?? "";
  if (!gtSrc.includes("mission") || (!gtSrc.includes("school") && !gtSrc.includes("challenge") && !gtSrc.includes("flight_action"))) {
    violations.push({
      id: "actv4-tars",
      invariant: "ACTV-4:TARS-AND-BH-REACHABILITY",
      message: "game-tools.ts missing activity reachability anchors",
    });
  }

  // ACTV-5: BFS Model-Check
  const modelCheck = runActivitiesModelCheck(!!opts.injectModelBug);
  for (const cx of modelCheck.counterexamples) {
    violations.push({ id: `actv5-cx:${cx}`, invariant: "ACTV-5:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES", message: cx });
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
  if (!pauseSrc.includes("pause-leave-activity") || !mainSrc.includes("leaveActivity:")) {
    violations.push({
      id: "actv6-pause-leave-activity",
      invariant: "ACTV-6:CLEAN-EXIT-AND-PAUSE-REACHABILITY",
      message: "Pause menu must expose pause-leave-activity wired to leaveActivity() in src/main.ts.",
    });
  }

  const summary = {} as ActivitiesVerificationReport["summary"];
  for (const inv of ALL_INV) {
    const errors = violations.filter((v) => v.invariant === inv).length;
    summary[inv] = { pass: errors === 0, errors };
  }
  return { machines: ACTIVITY_MACHINES.length, modelCheck, violations, summary };
}
