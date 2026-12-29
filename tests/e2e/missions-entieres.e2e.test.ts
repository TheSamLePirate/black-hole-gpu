import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The spacecraft's missions flown whole as a player does (docs/PROBLEMES-A-REGLER.md, 29 Dec 2026): from the missions' panel, by a
// real click, then by the keys their briefs and the help name —
//   1 chapter 2: the ring spun up by ⇧], the departure to Saturn planned in the flight computer's MISSION tab;
//   2 chapter 3: the target held, full throttle, the time sped up: through the wormhole;
//   3 the ISS: B, the rendezvous planned and flown, then docked;
//   4 the rescue: not won at its start, B, docked to the turning Endurance.
// Each ends on its report, every objective reached. Shots in remote-results/missions-entieres/. Duration: ~5 min.
const OUT = "remote-results/missions-entieres";

describe.skipIf(!E2E)("the spacecraft's missions, whole", () => {
  let app: App;
  const shot = (name: string) => app.shot(`${OUT}/${name}.png`);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", lang: "fr" });
    app.steps(["l'Endurance", "le trou de ver", "l'ISS", "le secours"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** chosen in the panel, set up, begun: its objective not yet reached */
  const begin = async (id: string, done: number) => {
    await app.js(`(localStorage.setItem("kerr.space.campaign", "${done}"), __bh.flight.spaceMissions.open(), 1)`);
    await app.waitFor(`!!document.querySelector('[data-testid="space-mission-${id}"]:not([disabled])')`, 5000);
    await app.click(`[data-testid="space-mission-${id}"]`);
    await app.waitFor(`__bh.camera.spaceMission?.M.id === "${id}"`, 40_000);
    await Bun.sleep(1500);
    expect(await app.js<number | null>("__bh.camera.spaceMission?.i ?? null")).toBe(0);
    expect(await app.js<boolean>(`document.body.classList.contains("map-open")`)).toBe(false);
    await shot(`${id}-1-depart`);
  };
  /** its report: every objective reached */
  const whole = async (id: string) => {
    await app.waitFor(`!!document.querySelector('[data-testid="flight-report"]:not([hidden])')`, 15_000);
    await Bun.sleep(600);
    await shot(`${id}-3-compte-rendu`);
    const card = await app.js<string>(`document.querySelector('[data-testid="flight-report"]').textContent`);
    console.log(`  ${id}: ${card.slice(0, 220)}`);
    expect(card).toContain("✓");
    expect(card).not.toContain("✗");
    expect(await app.js<unknown>("__bh.camera.spaceMission")).toBeNull();
    await app.js(`(document.querySelector('[data-testid="flight-report"] button')?.click(), 1)`);
  };
  /** waited by turns of 50 s, the flight told */
  const until = async (js: string, turns: number) => {
    for (let k = 0; k < turns; k++) {
      if (
        await app.waitFor(js, 50_000).then(
          () => true,
          () => false,
        )
      )
        return;
      console.log(
        `   … ${await app.js<string>(`JSON.stringify([__bh.camera.pilot.auto, __bh.camera.spaceMission?.i, __bh.camera.plan.nodes.length, __bh.settings.timeSpeed])`)}`,
      );
    }
    throw new Error(`never: ${js}`);
  };

  test("chapter 2: the ring spun up, the departure planned", async () => {
    await app.step("l'Endurance");
    await begin("c2-endurance", 1);
    for (let k = 0; k < 5; k++) await app.press("BracketRight", "}", { shift: true });
    await until("__bh.camera.spaceMission?.i === 1", 2);
    await app.press("KeyO");
    await app.waitFor(`document.querySelectorAll(".fc-dest").length > 3`, 10_000);
    await app.js(`([...document.querySelectorAll(".fc-dest")].find((b) => /Saturn/.test(b.textContent)).click(), 1)`);
    await Bun.sleep(400);
    const button = (words: string) =>
      app.js<boolean>(
        `(() => { const b = [...document.querySelectorAll(".fc-ops .fc-go, .fc-result .fc-go")].find((x) => x.offsetParent && x.textContent.trim() === ${JSON.stringify(words)}); b?.click(); return !!b; })()`,
      );
    expect(await button("PLANIFIER")).toBe(true);
    // (refused from one point of the orbit in three until 29 Dec 2026: the error waited for too, and told)
    await app.waitFor(
      `[...document.querySelectorAll(".fc-go")].some((x) => x.offsetParent && x.textContent.trim() === "AU PLAN") || !!document.querySelector(".fc-result .fc-err")`,
      55_000,
    );
    expect(await app.js<string>(`document.querySelector(".fc-result .fc-err")?.textContent ?? ""`)).toBe("");
    await shot("c2-endurance-2-plan");
    // (nothing of the plan's card out of the panel: its burns' sizes and times were cut at the right until 29 Dec 2026)
    expect(
      await app.js<number>(`(() => { const c = document.querySelector(".fc-result .fc-card"); return c.scrollWidth - c.clientWidth; })()`),
    ).toBe(0);
    // (and its buttons in sight, without scrolling)
    const low =
      "(() => { const b = document.querySelector('.fc-result .fc-exec').getBoundingClientRect(), p = document.querySelector('.fc-ops').getBoundingClientRect(); return p.bottom - b.bottom; })()";
    expect(await app.js<number>(low)).toBeGreaterThan(0);
    expect(await app.js<string>(`document.querySelector(".fc-result .fc-burnlist").textContent`)).toMatch(/Départ.*km\/s/);
    expect(await button("AU PLAN")).toBe(true);
    await whole("c2-endurance");
  }, 240_000);

  test("chapter 3: through the wormhole", async () => {
    await app.step("le trou de ver");
    await begin("c3-wormhole", 2);
    // (the autopilot that holds it there let go, the nose on the target, full throttle, the time sped up)
    await app.press("Backspace");
    await app.press("Digit7", "7");
    expect(await app.js<string>("__bh.camera.pilot.hold")).toBe("target");
    await Bun.sleep(4000);
    await app.press("KeyZ");
    for (let k = 0; k < 14 && (await app.js<number>("__bh.settings.timeSpeed * 492.5")) < 900; k++) await app.press("Period", ".");
    await Bun.sleep(1500);
    await shot("c3-wormhole-2-en-route");
    console.log(
      `  warp ×${await app.js<number>("Math.round(__bh.settings.timeSpeed * 492.5)")}, dv ${await app.js<number>("Math.round(__bh.camera.spent * 299792.458)")} km/s`,
    );
    await until("!__bh.camera.spaceMission", 4);
    await whole("c3-wormhole");
  }, 330_000);

  test("the ISS: the rendezvous, docked", async () => {
    await app.step("l'ISS");
    await begin("iss", 0);
    await app.press("KeyB");
    await until("__bh.camera.spaceMission?.i === 1", 5);
    await shot("iss-2-approche");
    await until("!__bh.camera.spaceMission", 6);
    await whole("iss");
  }, 560_000);

  test("the rescue: the turning Endurance", async () => {
    await app.step("le secours");
    await begin("rescue", 0);
    await app.press("KeyB");
    // (on its way: seen from under 120 m)
    await app.waitOptional("(__bh.camera.dockInfo?.range ?? 1e9) < 120", 60_000);
    await shot("rescue-2-approche");
    await until("!__bh.camera.spaceMission", 6);
    await whole("rescue");
    expect(app.cdp.errors).toEqual([]);
  }, 400_000);
});
