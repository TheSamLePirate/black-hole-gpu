import { setHomePose } from "../../src/camera";
import { CameraController } from "../../src/controls";
import { fleet, fleetStart } from "../../src/fleet";
import { advanceFrameClock } from "../../src/frameclock";
import { defaultSettings, presets } from "../../src/settings";
import { gameTimeOf } from "../../src/system/iss";
import { earthStart } from "../../src/system/our-side";
import { M_SECONDS } from "../../src/units";
import { setSceneTime } from "../../src/wormhole";

// The Shuttle under Hubble, 560 km up, on the real controller: its scene as the title starts it (tests/shuttle-arm-flight.test.ts, the
// explorer tests/verify/shuttle-arm-explore.test.ts).

export const HUBBLE_SCENE = "Earth: the Space Shuttle and Hubble";
export function shuttleByHubble() {
  const t0 = gameTimeOf(Date.UTC(2026, 9, 2, 12));
  setSceneTime(t0);
  fleetStart(t0, "shuttle");
  fleet.active = "shuttle";
  const s = { ...defaultSettings(), ...presets[HUBBLE_SCENE]!, timeSpeed: 1 / M_SECONDS, autoWarp: true, animate: true };
  const c = new CameraController({} as HTMLCanvasElement, s, () => {}, true);
  const msgs: string[] = [];
  c.onPilotMessage = (m) => msgs.push(m);
  c.time = t0;
  const P = earthStart(t0, 560, false, -1.3);
  setHomePose(s, P.X, P.fwd, P.up, P.vel);
  c.setPilot(true);
  c.newFlight();
  const x = [0, 1, 2].map((k) => P.up[(k + 1) % 3]! * P.fwd[(k + 2) % 3]! - P.up[(k + 2) % 3]! * P.fwd[(k + 1) % 3]!) as [
    number,
    number,
    number,
  ];
  c.flyFrom({ X: P.X, V: P.vel, ax: [x, P.up, P.fwd] });
  c.settleMount();
  c.sync();
  c.shuttleBay = true;
  c.shuttleProp.dap.lvlh = true;
  c.armFit("free", [1.5, 20, -3]);
  const step = (dt: number) => {
    advanceFrameClock(1000 * dt);
    c.flyShip(dt, null as never);
    if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
    c.stepMount(dt);
  };
  const until = (done: () => boolean, most: number) => {
    let k = 0;
    for (; k < 30 * most && !done(); k++) step(1 / 30);
    return k / 30;
  };
  return { c, s, msgs, step, until };
}
