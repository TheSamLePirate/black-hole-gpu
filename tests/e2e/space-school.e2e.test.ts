import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// PLAN-VAISSEAUX X9: the space flight school in the real page, real clicks — the school opened in a spacecraft lists
// its twenty space lessons first; the holds lesson's card, its demonstration: the scene set up (a 400 km orbit), TARS
// flying every step (the SAS, prograde, retrograde, normal, let go), the lesson's report at its end. Then the Shuttle's (PLAN-NAVETTE
// N14): its first lesson demonstrated — the bay, the turn, the orbital engines' burn planned by the page —, the landing's set up over
// Edwards, STS-125 begun from its card. ~3 min.

describe.skipIf(!E2E)("the space flight school (X9)", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis" });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the school: the space lessons first in a spacecraft; the holds lesson demonstrated to its report", async () => {
    await app.js(`(__bh.flight.school.open(), 1)`);
    await app.waitFor(`document.querySelectorAll('[data-testid^="space-lesson-"]').length === 20`, 5000);
    // (in a spacecraft: the space school's heading first)
    const first = await app.js<string>(`document.querySelector('[data-testid="flight-school"] h4')?.textContent ?? ""`);
    expect(first).toBe("The space school");
    await app.click('[data-testid="space-lesson-holds"]');
    await app.waitFor(`!!document.querySelector('[data-testid="space-lesson-card"]')`, 5000);
    await app.click('[data-testid="space-lesson-demo"]');
    await app.waitFor(`!!__bh.camera.spaceCourse`, 15_000);
    const said: string[] = [];
    await app.js(
      `(() => { window.__said = []; const prev = __bh.camera.onLessonSay; __bh.camera.onLessonSay = (w) => { window.__said.push(w); prev?.(w); }; return 1; })()`,
    );
    await app.waitFor(`__bh.camera.spaceCourse === null`, 120_000);
    said.push(...(await app.js<string[]>(`window.__said`)));
    console.log(`  said: ${said.join(" | ")}`);
    await app.waitFor(`!!document.querySelector('[data-testid="flight-report"]:not([hidden])')`, 5000);
    const card = await app.js<string>(`document.querySelector('[data-testid="flight-report"]').textContent`);
    expect(card).toMatch(/Lesson · The holds and the SAS/);
    expect(card).toMatch(/20\.0 \/ 20/);
    expect(app.cdp.errors).toEqual([]);
  }, 180_000);

  const lesson = async (id: string, mode: "demo" | "try") => {
    await app.js(`(__bh.flight.school.open(), 1)`);
    await app.click(`[data-testid="space-lesson-${id}"]`);
    await app.waitFor(`!!document.querySelector('[data-testid="space-lesson-card"]')`, 5000);
    await app.click(`[data-testid="space-lesson-${mode}"]`);
    await app.waitFor(`__bh.camera.spaceCourse?.lesson.id === "${id}"`, 40_000);
    expect(await app.js<string>(`__bh.settings.vessel`)).toBe("shuttle");
  };
  test("the Shuttle's: in orbit, demonstrated — the bay, the turn, the burn planned and flown", async () => {
    await lesson("shuttle-orbit", "demo");
    // (the doors take a minute each way: eight times as fast)
    await app.js(`(__bh.settings.timeSpeed *= 8, __bh.refresh(), 1)`);
    for (const step of [1, 2, 3]) await app.waitFor(`(__bh.camera.spaceCourse?.step ?? 9) >= ${step}`, 55_000);
    await app.waitFor(`__bh.camera.plan.nodes.length > 0 || __bh.camera.spaceCourse === null`, 20_000);
    await app.waitFor(`__bh.camera.spaceCourse === null`, 58_000);
    const r = await app.js<{ card: string; ap: number }>(
      `({ card: document.querySelector('[data-testid="flight-report"]').textContent, ap: __bh.game.status().orbit.apKm })`,
    );
    console.log(`  ${r.card.slice(0, 160)} · apoapsis ${r.ap.toFixed(0)} km`);
    expect(r.card).toMatch(/20\.0 \/ 20/);
    expect(r.ap).toBeWithin(380, 420);
    expect(app.cdp.errors).toEqual([]);
  }, 300_000);

  test("the Shuttle's landing lesson set up over Edwards; STS-125 begun from its card, its arm in sight", async () => {
    await lesson("shuttle-landing", "try");
    const g = await app.js<{ km: number; mach: number }>(
      `({ km: __bh.camera.geoNow().alt / 1000, mach: __bh.camera.airFlight.last?.out.mach ?? 0 })`,
    );
    expect(g.km).toBeWithin(20, 27);
    expect(g.mach).toBeWithin(2, 3);
    await app.js(`(__bh.flight.spaceMissions.open(), 1)`);
    await app.waitFor(`!!document.querySelector('[data-testid="space-mission-sts-125"]')`, 5000);
    if (process.env.E2E_SHOTS) await app.shot(`${process.env.E2E_SHOTS}/n14-missions.png`);
    await app.click('[data-testid="space-mission-sts-125"]');
    await app.waitFor(`__bh.camera.spaceMission?.M.id === "sts-125"`, 40_000);
    await app.waitFor(`!!document.querySelector('[data-testid="arm-card"]:not([hidden])')`, 20_000);
    await app.click('[data-testid="arm-approach"]');
    expect(await app.js<boolean>(`__bh.camera.arm.approach`)).toBe(true);
    if (process.env.E2E_SHOTS) await app.shot(`${process.env.E2E_SHOTS}/n14-sts125.png`);
    expect(app.cdp.errors).toEqual([]);
  }, 200_000);
});
