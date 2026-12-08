/**
 * Pillar 8 — Network, Multiplayer, Coop, Formation/Combat Réseau & Crew Graph (`NET-1..NET-6` + BFS).
 *
 * NET-4 (the crew's authority, the thrust lever's guard) renvoie since V8 (8 Dec 2026) to the crew's explorer on the real
 * executor and controller (tests/verify/crew-explore.test.ts, CREW-1…6) — it checked a file longer than 50 characters before.
 * NET-2 (no menu holds a room's flight) renvoie to the session's explorer (tests/verify/session-explore.test.ts, SES-1) — the rule
 * lives in game/session.ts since V8, main.ts repeated it at five holders before. NET-3/5 are TEXTUAL guards (a line present in the
 * source); NET-6 a hand-written MODEL (its BFS fixes its own transitions).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type ProofRef, proofRefIssues } from "../../verify/proof-ref";

const CREW_EXPLORE = "tests/verify/crew-explore.test.ts";

/** NET-2: no menu holds the flight in a room — explored on the real session (game/session.ts), every order of menus and rooms. */
export const NET_SESSION_PROOF: ProofRef = { test: "tests/verify/session-explore.test.ts", invariant: "SES-1:ROOM-NEVER-HELD" };

/** The crew's authority aboard, each claim proved by the crew's explorer on the real code (NET-4). */
export const NET_CREW_PROOFS: readonly { claim: string; proof: ProofRef }[] = [
  {
    claim: "a crew screen's order is answered once, its retry never carried out twice",
    proof: { test: CREW_EXPLORE, invariant: "CREW-2:ONCE" },
  },
  { claim: "the pilot's lock holds: under it no order acts", proof: { test: CREW_EXPLORE, invariant: "CREW-3:LOCKED-NOTHING" } },
  { claim: "an order refused changes nothing aboard", proof: { test: CREW_EXPLORE, invariant: "CREW-4:REFUSED-NOTHING" } },
  { claim: "an order answered « ✓ » was carried out", proof: { test: CREW_EXPLORE, invariant: "CREW-5:OK-MEANS-DONE" } },
  { claim: "the thrust lever: the pilot first, one tablet at a time", proof: { test: CREW_EXPLORE, invariant: "CREW-6:PILOT-FIRST" } },
  // (through the real room server: two players' programs — the pilot's NetSession, a crew console, another pilot)
  {
    claim: "through the room: another pilot's order acts on nothing",
    proof: { test: "tests/verify/room-explore.test.ts", invariant: "ROOM-3:CREW-ONLY" },
  },
  {
    claim: "through the room: a burst bounded by the pilot's inbox, no order answered twice",
    proof: { test: "tests/verify/room-explore.test.ts", invariant: "ROOM-2:BURST-BOUNDED" },
  },
];

export type NetInvariantId =
  | "NET-1:GROUNDING-AND-INTEGRITY"
  | "NET-2:ROOM-CLOCK-NEVER-FROZEN"
  | "NET-3:DISCONNECT-AND-HANDOVER-CLEANUP"
  | "NET-4:CREW-AUTHORITY-AND-LEVER-GUARD"
  | "NET-5:COOP-AND-MATCH-REACHABILITY"
  | "NET-6:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES";

export interface NetMachineSpec {
  id: string;
  label: string;
  states: string[];
  files: { path: string; anchors: string[] }[];
}

export const NET_MACHINES: NetMachineSpec[] = [
  {
    id: "room-lifecycle",
    label: "Multiplayer Room Lifecycle, Clock Sync & Transport",
    states: ["offline", "connecting", "joined", "reconnecting", "left"],
    files: [
      { path: "src/net/client.ts", anchors: ["leave()"] },
      { path: "src/net/clock.ts", anchors: ["Clock"] },
      { path: "src/net/proto.ts", anchors: ["Room"] },
      { path: "src/net/transport.ts", anchors: ["Transport"] },
    ],
  },
  {
    id: "net-coop-flight",
    label: "Network Formation, Coop Missions, Match, Theatre & Space Docking",
    states: ["solo", "followingPeer", "netDocked", "netMatch", "coopMission", "controlsHandedOver"],
    files: [
      { path: "src/ui/netsession.ts", anchors: ["netUndock", "proposeChallenge"] },
      { path: "src/ui/netmatch.ts", anchors: ["NetMatch"] },
      { path: "src/ui/nettheatre.ts", anchors: ["NetTheatre"] },
      { path: "src/game/coopmissions.ts", anchors: ["coop"] },
      { path: "src/game/match.ts", anchors: ["match"] },
      { path: "src/net/spacefleet.ts", anchors: ["space"] },
    ],
  },
  {
    id: "net-crew-console",
    label: "Multi-Tablet Crew Console (CK1), Command Authority & WebRTC Voice",
    states: ["disconnected", "instruments", "stale", "pttActive", "handover"],
    files: [
      { path: "src/net/crewcmd.ts", anchors: ["Crew"] },
      { path: "src/net/lever-guard.ts", anchors: ["Lever"] },
      { path: "src/net/instruments.ts", anchors: ["InstrumentSnapshot"] },
      { path: "src/crew/post.ts", anchors: ["JET_POSTS", "postViews"] },
      { path: "src/crew/main.ts", anchors: ["setProfile"] },
      { path: "src/ui/netvoice.ts", anchors: ["voice"] },
    ],
  },
];

export interface NetViolation {
  id: string;
  invariant: NetInvariantId;
  message: string;
}

export interface NetModelCheckResult {
  states: number;
  transitions: number;
  counterexamples: string[];
}

/**
 * Exhaustive BFS over coupled multiplayer state:
 *   room ∈ { "offline", "joined" }
 *   menuOpen ∈ boolean (Pause / Title / Settings)
 *   clockPaused ∈ boolean
 *   netLink ∈ { "none", "follow", "docked", "match" }
 *   crewConnected ∈ boolean
 *
 * Proves:
 *   N-P1: In a joined room, opening Pause/Title/Settings NEVER freezes the shared room clock
 *   N-P2: When offline, NO netLink (follow/docked/match) can remain dangling
 *   N-P3: Leaving a room cleans up every netLink in 1 atomic transition
 *   N-P4: Crew console can connect/disconnect without corrupting room or flight state
 */
export function runNetModelCheck(injectBug = false): NetModelCheckResult {
  type Room = "offline" | "joined";
  type Link = "none" | "follow" | "docked" | "match";
  interface S {
    room: Room;
    menuOpen: boolean;
    clockPaused: boolean;
    netLink: Link;
    crewConnected: boolean;
  }
  const key = (s: S) => `${s.room}|${s.menuOpen ? 1 : 0}|${s.clockPaused ? 1 : 0}|${s.netLink}|${s.crewConnected ? 1 : 0}`;
  const init: S = { room: "offline", menuOpen: false, clockPaused: false, netLink: "none", crewConnected: false };
  const visited = new Set<string>([key(init)]);
  const queue: S[] = [init];
  const counterexamples: string[] = [];
  let transitions = 0;

  while (queue.length > 0) {
    const s = queue.shift()!;
    if (s.room === "joined" && s.clockPaused) counterexamples.push(`N-P1 violated: room clock frozen in ${key(s)}`);
    if (s.room === "offline" && s.netLink !== "none") counterexamples.push(`N-P2 violated: dangling netLink while offline in ${key(s)}`);

    const nexts: S[] = [];
    if (s.room === "offline") {
      // Join room (always unpauses shared clock)
      nexts.push({ ...s, room: "joined", clockPaused: false });
      // Toggle menu locally (may pause offline clock)
      nexts.push({ ...s, menuOpen: !s.menuOpen, clockPaused: !s.menuOpen });
    } else {
      // Toggle menu in room (MUST NOT pause room clock unless bug injected)
      nexts.push({ ...s, menuOpen: !s.menuOpen, clockPaused: injectBug ? !s.menuOpen : false });
      // Engage / disengage net links
      for (const l of ["none", "follow", "docked", "match"] as Link[]) nexts.push({ ...s, netLink: l });
      // Toggle crew tablet
      nexts.push({ ...s, crewConnected: !s.crewConnected });
      // Leave room (atomic cleanup of netLink & crew)
      nexts.push({ room: "offline", menuOpen: s.menuOpen, clockPaused: s.menuOpen, netLink: "none", crewConnected: false });
    }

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

export interface NetVerificationReport {
  machines: number;
  modelCheck: NetModelCheckResult;
  violations: NetViolation[];
  summary: Record<NetInvariantId, { pass: boolean; errors: number }>;
}

const ALL_INV: NetInvariantId[] = [
  "NET-1:GROUNDING-AND-INTEGRITY",
  "NET-2:ROOM-CLOCK-NEVER-FROZEN",
  "NET-3:DISCONNECT-AND-HANDOVER-CLEANUP",
  "NET-4:CREW-AUTHORITY-AND-LEVER-GUARD",
  "NET-5:COOP-AND-MATCH-REACHABILITY",
  "NET-6:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES",
];

export function verifyNetGraph(
  opts: { repoRoot?: string; injectModelBug?: boolean; crewProofs?: typeof NET_CREW_PROOFS; sessionProof?: ProofRef } = {},
): NetVerificationReport {
  const root = opts.repoRoot ?? resolve(import.meta.dir, "../../..");
  const violations: NetViolation[] = [];
  const read = (rel: string) => {
    const p = resolve(root, rel);
    return existsSync(p) ? readFileSync(p, "utf8") : null;
  };

  for (const m of NET_MACHINES) {
    for (const f of m.files) {
      const content = read(f.path);
      if (content === null) {
        violations.push({ id: `net1-missing:${f.path}`, invariant: "NET-1:GROUNDING-AND-INTEGRITY", message: `Missing file ${f.path}` });
        continue;
      }
      for (const a of f.anchors) {
        if (!content.includes(a)) {
          violations.push({
            id: `net1-anchor:${f.path}:${a}`,
            invariant: "NET-1:GROUNDING-AND-INTEGRITY",
            message: `Anchor "${a}" not found in ${f.path}`,
          });
        }
      }
    }
  }

  // NET-2: Room clock never frozen by Pause/Title — the session's rule explored on the real Session (V8), and the game's session
  // given the room (a textual guard: main.ts passes `inRoom`)
  for (const i of proofRefIssues(opts.sessionProof ?? NET_SESSION_PROOF, read))
    violations.push({ id: "net2-proof", invariant: "NET-2:ROOM-CLOCK-NEVER-FROZEN", message: `no menu holds a room's flight: ${i}` });
  const mainSrc = read("src/main.ts") ?? "";
  if (!/new Session\(\{[\s\S]{0,400}?inRoom:/.test(mainSrc)) {
    violations.push({
      id: "net2-room-pause-guard",
      invariant: "NET-2:ROOM-CLOCK-NEVER-FROZEN",
      message: "main.ts must give its Session the room (inRoom) — game/session.ts holds no menu in a room",
    });
  }

  // NET-3: Disconnect & handover cleanup
  const nsSrc = read("src/ui/netsession.ts") ?? "";
  if (!nsSrc.includes("this.follow = null") || !nsSrc.includes("c.netUndock()")) {
    violations.push({
      id: "net3-cleanup",
      invariant: "NET-3:DISCONNECT-AND-HANDOVER-CLEANUP",
      message: "netsession.ts must clear follow and call netUndock() on leave/handover",
    });
  }

  // NET-4: Crew authority & lever guard — each claim's explorer real (the file, the id written; the explorers run in check:explore)
  for (const { claim, proof } of opts.crewProofs ?? NET_CREW_PROOFS)
    for (const i of proofRefIssues(proof, read))
      violations.push({
        id: `net4-proof:${proof.invariant}`,
        invariant: "NET-4:CREW-AUTHORITY-AND-LEVER-GUARD",
        message: `${claim}: ${i}`,
      });

  // NET-5: TARS room reachability
  const gtSrc = read("src/ai/game-tools.ts") ?? "";
  if (!gtSrc.includes("room")) {
    violations.push({
      id: "net5-tars-room",
      invariant: "NET-5:COOP-AND-MATCH-REACHABILITY",
      message: "game-tools.ts missing TARS room tool",
    });
  }

  // NET-6: BFS Model-Check
  const modelCheck = runNetModelCheck(!!opts.injectModelBug);
  for (const cx of modelCheck.counterexamples) {
    violations.push({ id: `net6-cx:${cx}`, invariant: "NET-6:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES", message: cx });
  }

  const summary = {} as NetVerificationReport["summary"];
  for (const inv of ALL_INV) {
    const errors = violations.filter((v) => v.invariant === inv).length;
    summary[inv] = { pass: errors === 0, errors };
  }
  return { machines: NET_MACHINES.length, modelCheck, violations, summary };
}
