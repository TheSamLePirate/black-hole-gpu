import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { ARMS, type Arm, doubts, figures, line, type Row, screenCopyJs, screenCopySameJs } from "../lib/screen-copy";
import { assertInGame } from "../lib/ui";

// What the copy of the cockpit's displays to the GPU costs the main thread, craft by craft (kerr-cloud, Linux, 30 Dec 2026: 12 ms a copy
// for the F-35's; on the Macs?). Each craft lined up on Edwards' runway, at its seat, the place loaded, no cadence cap; then the ways of
// copying in turn (lib/screen-copy.js): the game's own twice (the A/A), with 12 ms injected (the positive witness), none at all (the most
// a better copy can give back), then its two ways, whatever the machine: the plain one, Chrome on Linux's (src/canvas-copy.ts).
// Then the VideoFrame's picture against the game's, texel for texel, and a touch of the F-35's display by real presses, both ways: how
// long until it is sent. An image of each craft's seat, to read before the figures.
// SCREEN_COPY_CRAFTS=f35,a320,h145,ec130,shuttle,ranger (f35,a320; « none »: the pictures
// compared alone), SCREEN_COPY_ROUNDS (3), SCREEN_COPY_ARMS (all),
// SCREEN_COPY_OUT (remote-results/screen-copy). SCREEN_COPY_QUICK=1: does it run at all? — one short round, the place not waited for,
// its figures worth nothing and not judged.
// (« twice », « video », « pack », « soft »: the study's other ways, asked by name in SCREEN_COPY_ARMS.) Last, an image of the seat with the
// Linux way at work: its displays are the ones of the first image.
// Duration: ~3 min (the F-35 and the A320, both Macs, 30 Dec 2026).
// Done when: each craft's figures written (cost.json), the wait seen, the A/A alike, nothing still loading.

const OUT = process.env.SCREEN_COPY_OUT ?? "remote-results/screen-copy";
const CRAFTS = (process.env.SCREEN_COPY_CRAFTS ?? "f35,a320").split(",").filter((c) => c !== "none");
const ROUNDS = Number(process.env.SCREEN_COPY_ROUNDS ?? 3);
const WAYS = (process.env.SCREEN_COPY_ARMS?.split(",") as Arm[] | undefined) ?? ARMS;
const WAIT_MS = 12;
const QUICK = process.env.SCREEN_COPY_QUICK === "1";
const TIMES = QUICK ? { rounds: 1, windowMs: 900, settleMs: 300 } : { rounds: ROUNDS, windowMs: 2300, settleMs: 500 };

describe.skipIf(!E2E)("the cockpit's displays: what their copy to the GPU costs", () => {
  let app: App;
  const out: Record<string, unknown> = {};
  const write = () => Bun.write(`${OUT}/cost.json`, JSON.stringify(out, null, 1));
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1600, height: 900, tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(
      `(Object.assign(__bh.settings, { dynamicResolution: false, fpsCap: "off", weather: "clear", traffic: false, autosave: false }), 1)`,
    );
    out.machine = await app.js(
      `({ ua: navigator.userAgent, gpu: __bh.renderer.adapter?.description || __bh.renderer.adapter?.vendor, atlas: __bh.renderer.ship.duAtlas, ratio: devicePixelRatio })`,
    );
    out.commit = (await Bun.$`git rev-parse --short HEAD`.nothrow().quiet().text()).trim();
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  for (const craft of CRAFTS)
    test(`${craft}: the ways of copying, in turn`, async () => {
      await app.scenario(`${craft} · place`);
      await app.js(`(__bh.settings.vessel = ${JSON.stringify(craft)}, 1)`);
      await app.waitFor(`__bh.fleet.active === ${JSON.stringify(craft)}`, 30_000);
      await app.js(
        craft === "ranger"
          ? `(__bh.game.orbit("earth", { altKm: 400, inc: 40 }), 1)`
          : `(__bh.game.setDate("2026-06-21T17:30:00Z"), __bh.game.lineUp("Edwards", 600), 1)`,
      );
      await app.js(`(__bh.settings.shipMount = "cockpit", __bh.refresh(), __bh.camera.viewReset?.(), 1)`);
      await app.settled(120_000);
      if (!QUICK) await app.dataSettled(craft, { maxMs: 90_000 });
      await assertInGame(app, craft);
      await app.shot(`${OUT}/${craft}.png`);
      await app.scenario(`${craft} · copies`);
      const rows = await app.js<Row[]>(await screenCopyJs({ arms: WAYS, ...TIMES, waitMs: WAIT_MS }));
      const F = figures(rows);
      out[craft] = { quick: QUICK, figures: F, doubts: doubts(rows, WAIT_MS), rows };
      await write();
      await app.js(`(__bh.renderer.ship.screenCopy = "frame", 1)`);
      await Bun.sleep(1500);
      await app.shot(`${OUT}/${craft}-linux.png`);
      expect(await app.js<string>(`__bh.renderer.ship.screenCopy`)).toBe("frame");
      await app.js(`(__bh.renderer.ship.screenCopy = "direct", 1)`);
      for (const f of F) console.log(`  ${craft} ${line(f)}`);
      if (QUICK) console.log(`  (quick: not judged) ${doubts(rows, WAIT_MS).join(" · ") || "no doubt"}`);
      else expect(doubts(rows, WAIT_MS)).toEqual([]);
    }, 360_000);

  test("a VideoFrame's picture: the game's own copy's, texel for texel?", async () => {
    // (the F-35's display lit: alone, this test has not sat in it yet)
    await app.js(`(__bh.settings.vessel = "f35", 1)`);
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(`(__bh.settings.shipMount = "cockpit", __bh.refresh(), 1)`);
    await app.waitFor(`!!__bh.pcd.pcd.pcdData`, 30_000);
    await Bun.sleep(1500);
    type Gap = { most: number; share: number; lit: number };
    const same = await app.js<
      Record<"display" | "chart", Record<"whole" | "part" | "same" | "aside", Gap>> & {
        board: Record<"whole" | "same" | "aside", Gap>;
        taken: boolean;
      }
    >(await screenCopySameJs());
    out.video = same;
    await write();
    console.log(`  VideoFrame: ${JSON.stringify(same)}`);
    // (the game's board: the three pictures as three plain copies put them)
    expect(same.taken).toBe(true);
    expect(same.board.whole.most).toBe(0);
    for (const k of ["display", "chart", "board"] as const) {
      // (the comparison's witnesses: something on the picture, the same copy twice the same, a pixel aside seen)
      expect(same[k].same.lit).toBeGreaterThan(0.005);
      expect(same[k].same.most).toBe(0);
      expect(same[k].aside.most).toBeGreaterThan(20);
    }
  }, 60_000);

  test("a touch: the display sent as soon by the Linux way as by the plain one", async () => {
    await app.js(`(() => { Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: 0, shipLookPitch: -26, fov: 70 }); __bh.refresh();
      const p = __bh.pcd.pcd; p.pages = ["TSD", "FCR", "AP", "FUEL"]; p.halves = ["split", "split"]; p.menu = null;
      const S = __bh.renderer.ship, real = S.updateJetScreen; window.__touch = { down: 0, sent: [] };
      addEventListener("pointerdown", (e) => { window.__touch.down = e.timeStamp; }, true);
      S.updateJetScreen = function (...a) { const r = real.apply(this, a), T = window.__touch, L = p.lastTouch;
        // (the first sending after this press was taken by the display)
        if (T.down && L && L.at >= T.down) { T.sent.push(performance.now() - T.down); T.down = 0; } return r; };
      return 1; })()`);
    await Bun.sleep(1500);
    // (the second portal's title: it opens the pages' menu, and closes it)
    const at = await app.js<{ x: number; y: number; err: number }>(`(() => {
      const S = __bh.renderer.ship, f = __bh.pcd.pcd.portals()[1].frame, u = (f.x + f.w / 2 + 30) / 2048, v = (f.y + 23) / 768;
      let b = { e: 1e9, x: 0, y: 0 };
      const look = (x, y) => { const h = S.jetPick(x, y); if (!h?.screen) return; const e = Math.hypot((h.screen.u - u) * 2048, (h.screen.v - v) * 768); if (e < b.e) b = { e, x, y }; };
      for (let y = -1; y <= 1; y += 0.02) for (let x = -1; x <= 1; x += 0.02) look(x, y);
      for (let s = 0.01; s > 0.0005; s /= 2) { const c = { ...b }; for (const [dx, dy] of [[s, 0], [-s, 0], [0, s], [0, -s]]) look(c.x + dx, c.y + dy); }
      const R = [...document.querySelectorAll("canvas")].sort((a, c) => c.width * c.height - a.width * a.height)[0].getBoundingClientRect();
      return { x: R.left + ((b.x + 1) / 2) * R.width, y: R.top + ((1 - b.y) / 2) * R.height, err: b.e }; })()`);
    expect(at.err).toBeLessThan(6);
    const took: Record<"direct" | "frame", number[]> = { direct: [], frame: [] };
    for (let k = 0; k < 24; k++) {
      const way = k % 4 === 0 || k % 4 === 3 ? "direct" : "frame";
      const menu = await app.js<number | null>(
        `(__bh.renderer.ship.screenCopy = "${way}", window.__touch.sent.length = 0, __bh.pcd.pcd.menu)`,
      );
      await app.mouse("move", at.x, at.y);
      await app.mouse("down", at.x, at.y);
      await app.mouse("up", at.x, at.y);
      await app.waitFor("window.__touch.sent.length > 0", 3000);
      took[way].push(await app.js<number>("window.__touch.sent[0]"));
      // (the press did its work: the menu opened, or closed)
      expect(await app.js<number | null>("__bh.pcd.pcd.menu")).toBe(menu === null ? 1 : null);
      await Bun.sleep(150);
    }
    await app.shot(`${OUT}/touch.png`);
    await app.js(`(__bh.renderer.ship.screenCopy = "direct", delete __bh.renderer.ship.updateJetScreen, 1)`);
    const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
    out.touch = took;
    await write();
    console.log(
      `  touch → sent: plain ${mid(took.direct).toFixed(1)} ms (at most ${Math.max(...took.direct).toFixed(1)}), Linux's ${mid(took.frame).toFixed(1)} ms (at most ${Math.max(...took.frame).toFixed(1)})`,
    );
    // (an image's time apart at most)
    expect(Math.abs(mid(took.frame) - mid(took.direct))).toBeLessThan(17);
  }, 60_000);
});
