import type { App } from "./app";

// The view about the craft set from a test. The mount first, then its angles two frames on: the frame that changes the mount takes the view
// « from here » (controller/piloting.ts aroundFromHere), and wrote over angles set with it (28 Dec 2026: net-shuttle's orbit seen from behind).

const mounted = `__bh.settings.shipMount = "around"; __bh.refresh();
  for (let k = 0; k < 3; k++) await new Promise((r) => requestAnimationFrame(r));`;

/** The view about the craft: its angles [°] on the craft's own axes, how far [m]. */
export const viewAround = (p: App, yaw: number, pitch: number, dist: number) =>
  p.js(`(async () => { ${mounted} Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); return 1; })()`);

/** From beyond our craft, looking past it to another player's, `aside` and `over` that line [°]: both in the picture. The camera is carried
 *  there over a few seconds from where a placing left it (a picture taken before had neither): waited for. */
export const viewPast = async (p: App, slot: number, dist: number, aside = 24, over = 14) => {
  await p.js(`(async () => { ${mounted}
    const s = __bh.net.session.ships.find((x) => x.slot === ${slot}), ax = __bh.camera.activePoseNow().ax;
    const l = Math.hypot(...s.relHome), D = 180 / Math.PI;
    const e = ax.map((a) => -(a[0] * s.relHome[0] + a[1] * s.relHome[1] + a[2] * s.relHome[2]) / l);
    Object.assign(__bh.camera.outside, { yaw: Math.atan2(e[0], -e[2]) * D + ${aside}, pitch: Math.asin(e[1]) * D + ${over}, dist: ${dist} });
    return 1; })()`);
  await Bun.sleep(3000);
};
