// A hand-written finite model of the camera modes, the ISS cameras, the room and the pause (Step S0, 2026-12-06), explored
// breadth-first. It is a MODEL: its transitions are written here, not read from the game — it proves the model, not the
// code (docs/PLAN-VERIFICATION-REELLE.md V10). What is left of it:
//   S-P3 (AirportIssCleanExit): the ship camera never carries an ISS live camera.
//   S-P5 (MultiplayerClockSafety): in a room, a menu's pause never pauses the simulation.
// Retired at V10 (8 Dec 2026), because an explorer now proves them on the real controller:
//   S-P1 Backspace clears the automations → FLT-2:RELEASE-ALL (tests/verify/flight-explore.test.ts), VSL-1:RELEASE-ALL
//        (tests/verify/vessel-explore.test.ts); the airport and ISS cameras' part is NOT proved (sim graph cam-airport-iss:
//        an unproved obligation in the ratchet) — the model set them off itself;
//   S-P2 a change of craft carries nothing → FLT-4:SWITCH-CLEARS, VSL-2:SWITCH-CLEAN, FLEET-3 (fleet-explore);
//   S-P6 nothing flies an ejected jet → FLT-5:EJECTED-NOTHING;
//   S-P4 (spectator authority) was never checked by the model at all (no transition could fail it): dropped, not proved.

export type ModelCam = "ship" | "spectator" | "foot" | "free" | "airport" | "photo";

export interface SimModelState {
  cameraMode: ModelCam;
  issCamOn: boolean;
  inRoom: boolean;
  pauseHolders: 0 | 1 | 2;
  simPaused: boolean;
}

export interface SimModelCheckResult {
  statesExplored: number;
  transitionsExplored: number;
  properties: Record<"S-P3" | "S-P5", boolean>;
  counterexamples: string[];
}

function keyOf(s: SimModelState): string {
  return `${s.cameraMode}|${s.issCamOn ? 1 : 0}|${s.inRoom ? 1 : 0}|${s.pauseHolders}|${s.simPaused ? 1 : 0}`;
}

export function runSimModelCheck(opts: { injectIssLeakBug?: boolean; injectRoomPauseBug?: boolean } = {}): SimModelCheckResult {
  const start: SimModelState = { cameraMode: "ship", issCamOn: false, inRoom: false, pauseHolders: 0, simPaused: false };

  const visited = new Set<string>([keyOf(start)]);
  const queue: SimModelState[] = [start];
  let transitions = 0;

  const props = { "S-P3": true, "S-P5": true };
  const counterexamples: string[] = [];

  const fail = (p: keyof typeof props, msg: string) => {
    if (props[p]) {
      props[p] = false;
      counterexamples.push(`[${p}] ${msg}`);
    }
  };

  const enqueue = (ns: SimModelState) => {
    transitions++;
    const k = keyOf(ns);
    if (!visited.has(k)) {
      visited.add(k);
      queue.push(ns);
    }
  };

  while (queue.length > 0) {
    const s = queue.shift()!;

    if (s.inRoom && s.simPaused) fail("S-P5", `Sim paused while in multiplayer room: ${keyOf(s)}`);
    if (s.cameraMode === "ship" && s.issCamOn) fail("S-P3", `ISS camera leaked into ship mode: ${keyOf(s)}`);

    // Backspace: the airport director and the ISS cameras off (as the model says — not proved on the code)
    enqueue({ ...s, cameraMode: s.cameraMode === "airport" ? "free" : s.cameraMode, issCamOn: false });

    // Camera mode transitions
    for (const nextCam of ["ship", "spectator", "foot", "free", "airport", "photo"] as ModelCam[]) {
      if (nextCam === s.cameraMode) continue;
      const keepsIss = nextCam === "free" || nextCam === "spectator" || (opts.injectIssLeakBug && nextCam === "ship");
      enqueue({ ...s, cameraMode: nextCam, issCamOn: keepsIss ? s.issCamOn : false });
    }

    // ISS live camera toggle (only in free/spectator)
    if (s.cameraMode === "free" || s.cameraMode === "spectator") enqueue({ ...s, issCamOn: !s.issCamOn });

    // Join / leave a multiplayer room
    enqueue({ ...s, inRoom: !s.inRoom, simPaused: !s.inRoom ? false : s.pauseHolders > 0 });

    // Refcounted menu pause open/close
    if (s.pauseHolders < 2) {
      const nextPaused = opts.injectRoomPauseBug ? true : !s.inRoom;
      enqueue({ ...s, pauseHolders: (s.pauseHolders + 1) as 1 | 2, simPaused: nextPaused });
    }
    if (s.pauseHolders > 0) {
      const nextHolders = (s.pauseHolders - 1) as 0 | 1;
      enqueue({ ...s, pauseHolders: nextHolders, simPaused: nextHolders > 0 && !s.inRoom });
    }
  }

  return { statesExplored: visited.size, transitionsExplored: transitions, properties: props, counterexamples };
}
