import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — On foot, the compass leads back aboard: the walker sent off, then turned to what the on-foot card says of the craft (its text read
// from the page, nothing else) until it says he is there; ⇧K takes him in. The Ranger on the Moon, the F-35 and the A320 at Edwards.
// What it learns: passing, the figure a player follows ends at the hatch, the craft's real hull between them; failing, how far it left him.
// TARS's state says the same distance. Shots in remote-results/foot-way/. Duration: ~2 min on kerr-mini.
const OUT = "remote-results/foot-way";

describe.skipIf(!E2E)("on foot: the way back aboard", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: false });
    app.steps(["Ranger, la Lune", "F-35, Edwards", "A320, Edwards"]);
    await app.waitFor("__bh.camera.piloting", 120_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** The card's words: « 24 m · 301° O ». */
  const said = async () => {
    const text = await app.js<string>(`document.querySelector(".fh-craft b")?.textContent ?? ""`);
    const m = /([\d.]+) m · (\d+)°/.exec(text);
    if (!m) throw new Error(`the card says « ${text} »`);
    return { m: Number(m[1]), deg: Number(m[2]), text };
  };
  async function back(name: string) {
    await app.waitFor(`!!(__bh.camera.ourLanded || __bh.camera.landed)`, 60_000);
    await Bun.sleep(1500);
    expect(await app.js<string | null>(`__bh.camera.character.disembark()`)).toBeNull();
    await app.waitFor(`/\\d m · /.test(document.querySelector(".fh-craft b")?.textContent ?? "")`, 15_000);
    // (off, at a run, then along the craft)
    await app.js(`(__bh.camera.character.move(1, 0, 8, true), 1)`);
    // (4 m a second)
    await app.waitFor(`parseFloat(document.querySelector(".fh-craft b").textContent) > 24`, 30_000);
    await app.js(`(__bh.camera.character.move(0, 1, 2, true), 1)`);
    await Bun.sleep(2500);
    const off = await said();
    await app.shot(`${OUT}/${name}-1-loin.png`);
    const tars = await app.js<number>(
      `Promise.resolve(__bh.tars.tools().find((t) => t.name === "get_state").run({}, new AbortController().signal)).then((r) => r.flight.foot.craft.distM)`,
    );
    expect(Math.abs(tars - (await said()).m)).toBeLessThanOrEqual(1);
    let now = off;
    for (const until = Date.now() + 60_000; now.m > 2 && Date.now() < until; ) {
      const view = await app.js<number>(`__bh.camera.character.place().viewDeg`);
      const turn = (((((now.deg - view) % 360) + 540) % 360) - 180) * (Math.PI / 180);
      await app.js(`(__bh.camera.character.yaw += ${turn}, __bh.camera.character.move(1, 0, ${now.m > 8 ? 0.6 : 0.25}), 1)`);
      await Bun.sleep(now.m > 8 ? 500 : 350);
      now = await said();
    }
    const hatch = await app.js<number>(`__bh.camera.character.accessDistance()`);
    console.log(`  ${name}: ${off.text} → ${now.text}; ${hatch.toFixed(2)} m from the hatch`);
    await app.shot(`${OUT}/${name}-2-porte.png`);
    expect(hatch).toBeLessThan(3);
    await app.press("KeyK", "K", { shift: true });
    await app.waitFor(`!__bh.camera.character.active`, 10_000);
  }

  test("the Ranger on the Moon", async () => {
    await app.step("Ranger, la Lune");
    await app.js(`(__bh.game.land("moon", 0.67, 23.47), 1)`);
    await back("ranger-lune");
  }, 180_000);

  for (const [vessel, name] of [
    ["f35", "F-35"],
    ["a320", "A320"],
  ] as const)
    test(`the ${name} at Edwards`, async () => {
      await app.step(`${name}, Edwards`);
      await app.js(`(__bh.settings.vessel = "${vessel}", __bh.touch?.(), 1)`);
      await app.waitFor(`__bh.fleet.active === "${vessel}"`, 60_000);
      await app.js(`(__bh.game.lineUp("Edwards"), 1)`);
      await back(vessel);
      expect(app.cdp.errors).toEqual([]);
    }, 240_000);
});
