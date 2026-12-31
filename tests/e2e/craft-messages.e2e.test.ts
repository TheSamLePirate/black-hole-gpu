import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — What is written of a craft goes with it: from the Ranger at the station to a dogfight in the F-35, then to the H145. Read at each image:
// the alarms' strip, the subtitle.
// What it learns: passing, the fight's start rings no « Impact in 32 s » (its air not flown yet), Darkstar's bandits and the alarm of the craft
// left are gone with it, and a line of nobody's craft — Houston's — is still said; failing, which words stayed, how long.
// Shots and the log in remote-results/craft-messages/. Duration: ~1 min on kerr-mini.
const OUT = "remote-results/craft-messages";
interface Seen {
  t: number;
  craft: string;
  strip: string;
  sub: string;
}

describe.skipIf(!E2E)("the messages of the craft left", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, hash: `scene=${encodeURIComponent("Earth: docking to the ISS")}`, tiles: false });
    app.steps(["le combat", "l'hélicoptère"]);
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(() => {
      const log = (window.__seen = []);
      let was = "";
      const look = () => {
        requestAnimationFrame(look);
        const A = document.querySelector("#alarm-strip"), S = document.querySelector("[data-testid=subtitles]");
        const e = { craft: __bh.fleet.active, strip: A && !A.hidden ? A.textContent : "", sub: S?.classList.contains("on") ? S.textContent : "" };
        const key = JSON.stringify(e);
        if (key !== was) log.push({ t: Math.round(performance.now()), ...e });
        was = key;
      };
      look();
      return 1;
    })()`);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  const seen = () => app.js<Seen[]>("__seen");

  test("the F-35 put in a dogfight: no collision course; the H145 taken: neither Darkstar nor an alarm of the F-35's, Houston still said", async () => {
    await app.step("le combat");
    await app.js(
      `(Object.assign(__bh.settings, { vessel: "f35", shipMount: "cockpit", flightMode: "plane", weather: "fair", damage: false }), __bh.refresh(), 1)`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 60_000);
    await app.js(`(__bh.game.fight("dogfight"), 1)`);
    await app.waitFor(`/DARKSTAR/.test(document.querySelector("[data-testid=subtitles].on")?.textContent ?? "")`, 60_000);
    await app.shot(`${OUT}/1-combat.png`);
    expect((await seen()).map((e) => e.strip).join("|")).not.toMatch(/COLLISION/);

    await app.step("l'hélicoptère");
    // (an alarm of the F-35's that would be written six seconds; a line of Houston's behind Darkstar's)
    const houston = "Ranger, Houston. Still with you.";
    const at = await app.js<number>(`(() => {
      __bh.alarms.event("launch");
      __bh.voice.say({ text: ${JSON.stringify(houston)}, speaker: "mission", priority: 2, radio: true });
      return performance.now();
    })()`);
    await app.waitFor(`!document.querySelector("#alarm-strip").hidden`, 5000);
    await app.js(`(__bh.camera.combatEnd(), __bh.heli.fly(), 1)`);
    await app.waitFor(`__bh.fleet.active === "h145"`, 60_000);
    await Bun.sleep(4000);
    await app.shot(`${OUT}/2-helicoptere.png`);
    const log = await seen();
    writeFileSync(`${OUT}/seen.json`, log.map((e) => JSON.stringify(e)).join("\n"));
    const after = log.filter((e) => e.craft === "h145");
    const from = after[0]!.t;
    console.log(
      `  the helicopter ${Math.round(from - at)} ms after; then: ${after.map((e) => `${e.t - from} ms « ${e.strip}|${e.sub} »`).join("; ")}`,
    );
    // (a subtitle ends in nine tenths of a second)
    for (const e of after.filter((x) => x.t - from > 1200)) expect(`${e.strip}|${e.sub}`).not.toMatch(/DARKSTAR|MISSILE|COLLISION/);
    expect(after.some((e) => e.sub.includes(houston))).toBe(true);
    expect(app.cdp.errors).toEqual([]);
  }, 240_000);
});
