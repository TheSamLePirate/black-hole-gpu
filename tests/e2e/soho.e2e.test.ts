import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// SOHO's visit, end to end (docs/PLAN-SOHO-AAA.md SO8) — class: contract. Sam, 25 Dec 2026: « une partie visite/documentaire […]
// montrer tous les détails de la mission SOHO ». Begun by its scene as the gallery begins it, flown by its own buttons, its keys and the
// hand on the picture; the probe drawn where JPL Horizons has it, its pictures over the Sun where the Sun is; TARS's tool and
// `__bh.soho.tour` do the same; left, the game is the one it was (the craft, its target, its date, its settings).
// What it learns: passing, the visit works from every entry and gives the game back; failing, the check that broke — each collected,
// said at the end.
// Shots in remote-results/soho-visit/; its report remote-results/soho-visit/report.json.
// Steps: 1 begun by its scene · 2 played (the line, the clock) · 3 the keys and the buttons · 4 the instruments (the list, a name on the
// picture, the drag, the wheel) · 5 the Sun and its pictures · 6 the way flown · 7 a date · 8 TARS · 9 left by Escape.
// Duration: ~50 s on the M1 Max. Done when: every check said, 0 failure, 0 JS error.

const OUT = process.env.SOHO_OUT ?? "remote-results/soho-visit";
const STATE = "__bh.soho.tour.state()";
interface State {
  mode: "off" | "guided" | "free";
  playing: boolean;
  chapterId: string | null;
  shotId: string | null;
  t: number;
  card: string | null;
  explode: number;
  fill: boolean;
  utc: string;
}
const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`  ${ok ? "✓" : "✗"} ${what}`);
};
const id = (x: string) => `[data-testid="${x}"]`;
const GAME = `({ ship: __bh.settings.ship, target: __bh.settings.target, vessel: __bh.settings.vessel, fov: Math.round(__bh.settings.fov), exposure: __bh.settings.exposure, animate: __bh.settings.animate, speed: __bh.settings.timeSpeed, piloting: __bh.camera.piloting, day: __bh.game.date().slice(0, 13) })`;

describe.skipIf(!E2E)("SOHO's visit", () => {
  let app: App;
  const state = () => app.js<State>(STATE);
  const frames = (n: number) =>
    app.js(`(async()=>{const f=()=>new Promise(r=>requestAnimationFrame(r));for(let i=0;i<${n};i++) await f();return 1})()`);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1440, height: 900 });
    await app.waitFor("__bh.camera.piloting", 40_000);
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  test("begun, played, handled, left", async () => {
    const before = await app.js(GAME);

    // 1 — its scene is its visit
    await app.js(`(__bh.game.preset("SOHO: thirty years before the Sun"), 1)`);
    await app.waitFor(`${STATE}.on`, 40_000);
    await app.waitFor("__bh.soho.loaded() && __bh.renderer.soho.ready && __bh.renderer.soho.rect[2] > 60", 40_000);
    check((await state()).chapterId === "launch", "begun at its first chapter");
    // (its launch: the pad there, the count, the lift-off heard late from the sea, the rocket off its pad, held then gone back)
    await app.waitFor(
      `__bh.renderer.soho.launcherReady && __bh.renderer.combatOthers.filter((o) => o.id.startsWith("lc36") && __bh.renderer.ship.has(o.id)).length >= 7 && __bh.renderer.launchFxRenderer?.ready`,
      60_000,
    );
    check(
      await app.js<boolean>("__bh.renderer.visitGroundSeen !== null && __bh.settings.earthClouds === 0"),
      "its ground and its sky of that night",
    );
    const at = (s: number) =>
      app.js(`(async()=>{await __bh.soho.tour.goDate(Date.parse("1995-12-02T08:08:00.859Z")+${s * 1e3});return 1})()`);
    const count = () => app.js<string>(`document.querySelector('${id("soho-count")}').textContent`);
    await at(-6.5);
    await frames(5);
    check(/^[4-7]$/.test(await count()), `the count: ${await count()}`);
    await at(4);
    await frames(40);
    const up = await app.js<{ h: number; puffs: number; sound: boolean }>(
      `({h:__bh.soho.launch().now.h,puffs:__bh.renderer.launchFxRenderer.stats.puffs,sound:__bh.settings.sound})`,
    );
    check(up.h > 55 && up.puffs > 200, `it climbs over its smoke (${JSON.stringify(up)})`);
    await app.shot(`${OUT}/0-launch.png`);
    await at(-30);
    await frames(20);
    check(
      (await app.js<number>("__bh.renderer.launchFx?.fx.puffs.length ?? 0")) === 0 && (await count()) === "",
      "gone back before the lift-off: no smoke left, no count",
    );
    await app.click(id("soho-chapter-departure"));
    check(
      await app.js<boolean>(
        `!document.querySelector(".sv").hidden && getComputedStyle(document.querySelector("#topbar")).visibility !== "visible" || document.body.dataset.barFamily === "full"`,
      ),
      "the game's bar out of the picture",
    );

    // 2 — played: its line on the screen, its clock on the day, the trajectory the real one
    await frames(60);
    const a = await state();
    await Bun.sleep(1500);
    const b = await state();
    check(a.playing && b.t > a.t + 1, `it plays (${a.t.toFixed(1)} → ${b.t.toFixed(1)} s)`);
    check(b.utc.startsWith("1995-12-02T09:26"), `its clock: ${b.utc}`);
    const line = await app.js<string>(`document.querySelector(${JSON.stringify(id("soho-line"))}).textContent`);
    check(line.length > 40, `its line: ${line.slice(0, 50)}…`);
    check(
      (await app.js<string>(`document.querySelector(${JSON.stringify(id("soho-clock"))}).textContent`)).includes("JPL Horizons"),
      "the trajectory said real",
    );
    const off = await app.js<number>(
      `(() => { const t = __bh.sim.time, o = __bh.soho.orbit(t), p = __bh.soho.track.peek(t); return Math.hypot(...o.X.map((x, i) => x - p.X[i])) * 1.476625e11; })()`,
    );
    check(off < 0.01, `the probe drawn on its trajectory (${off.toExponential(1)} m off)`);
    await app.shot(`${OUT}/1-departure.png`);

    // 3 — the keys, then the buttons
    await app.press("Space", " ");
    check(!(await state()).playing, "Space: paused");
    await app.press("Space", " ");
    check((await state()).playing, "Space: played");
    await app.press("ArrowRight");
    check((await state()).shotId === "injection", "→: the next shot");
    await app.press("ArrowLeft");
    check((await state()).shotId === "parking", "←: the one before");
    await app.press("KeyM", "m");
    check(
      (await state()).mode !== "off" && !(await app.js<boolean>(`document.body.classList.contains("map-open")`)),
      "the game's keys wait (M opens no map)",
    );
    await app.click(id("soho-chapter-probe"));
    check((await state()).chapterId === "probe", "a chapter clicked");
    await app.click(id("soho-play"));
    check(!(await state()).playing, "the pause clicked");
    await app.click(id("soho-fill"));
    check(!(await state()).fill, "the fill light turned off");
    await app.click(id("soho-fill"));
    await frames(30);
    await app.shot(`${OUT}/2-probe.png`);

    // 4 — the instruments: the list, the card, the hand on the picture
    await app.click(id("soho-instruments"));
    await app.click(id("soho-pick-lasco"));
    await frames(20);
    const l = await state();
    check(l.mode === "free" && l.card === "lasco", "LASCO picked in the list");
    check(
      (await app.js<string>(`document.querySelector(${JSON.stringify(id("soho-card"))}).textContent`)).includes("LASCO"),
      "its card open",
    );
    await app.shot(`${OUT}/3-lasco.png`);
    const az = "__bh.soho.tour.visit.free.az";
    const dist = "__bh.soho.tour.visit.free.dist";
    const az0 = await app.js<number>(az);
    await app.mouse("down", 700, 420);
    for (let i = 1; i <= 8; i++) await app.mouse("move", 700 + 20 * i, 420);
    await app.mouse("up", 860, 420);
    await frames(5);
    const turned = Math.abs((await app.js<number>(az)) - az0);
    check(turned > 5 && turned < 355, `the drag turns about it (${turned.toFixed(0)}°)`);
    const d0 = await app.js<number>(dist);
    await app.mouse("wheel", 720, 420, { deltaY: 240 });
    await frames(10);
    check((await app.js<number>(dist)) > d0 * 1.1, "the wheel draws back");
    await app.click(id("soho-apart"));
    await app.waitOptional("__bh.soho.look().explode > 0.99", 5000);
    const apart = await app.js<number>("__bh.soho.look().explode");
    check(apart > 0.9, `its parts drawn apart (${apart.toFixed(2)}, ${JSON.stringify(await state()).slice(0, 160)})`);
    await app.shot(`${OUT}/4-apart.png`);

    // 5 — the Sun: its pictures where it is
    await app.click(id("soho-chapter-sun"));
    await app.waitFor(
      `[...document.querySelectorAll(".sv-sky img")].some((i) => i.complete && i.naturalWidth > 0 && i.style.opacity === "1")`,
      15_000,
    );
    await frames(90);
    const disc = await app.js<{ dx: number; dy: number; share: number }>(`(() => {
        const i = [...document.querySelectorAll(".sv-sky img")].find((x) => x.style.opacity === "1").getBoundingClientRect();
        return { dx: i.x + i.width / 2 - innerWidth / 2, dy: i.y + i.height / 2 - innerHeight / 2, share: i.height / innerHeight };
      })()`);
    check(
      Math.hypot(disc.dx, disc.dy) < 3 && disc.share > 0.5,
      `the picture on the Sun (${disc.dx.toFixed(1)}, ${disc.dy.toFixed(1)} px off, ${disc.share.toFixed(2)} of the height)`,
    );
    await app.shot(`${OUT}/5-sun.png`);

    // 6 — its way
    await app.click(id("soho-chapter-voyage"));
    await app.js(`(async()=>{const v=__bh.soho.tour.visit;while(v.t<v.now.d*0.6) await new Promise(r=>setTimeout(r,100));return 1})()`);
    await app.shot(`${OUT}/6-voyage.png`);
    check((await state()).utc > "1996-01", `the months go by (${(await state()).utc.slice(0, 10)})`);

    // 7 — a date of the chronology
    await app.click(id("soho-dates"));
    check((await app.js<number>(`document.querySelectorAll('${id("soho-list")} button').length`)) > 30, "the chronology listed");
    await app.press("Escape");
    check(
      (await app.js<boolean>(`document.querySelector('${id("soho-list")}').hidden`)) && (await state()).mode !== "off",
      "Escape: the list shut, the visit goes on",
    );
    await app.js(`__bh.soho.tour.goDate(Date.parse("1998-07-10T12:00:00Z"))`);
    await frames(20);
    check((await app.js<number>("__bh.soho.craft().health")) !== 1 || (await state()).utc.startsWith("1998-07-10"), "lost, in July 1998");
    await app.shot(`${OUT}/7-lost.png`);

    // 7b — the Sun on that date's: none while it was lost, then a day of 2010 — Helioviewer's (its answer waited 25 s; the network's own
    // failure is said on the page, and is not this test's)
    await app.click(id("soho-sun"));
    await frames(10);
    check((await app.js<string>(`document.querySelector(".sv-cap").textContent`)).includes("off then"), "lost: no picture, and why");
    await app.js(`__bh.soho.tour.goDate(Date.parse("2010-08-01T12:00:00Z"))`);
    await app.click(id("soho-layer-c3"));
    await app.waitOptional(`/nearest|does not answer/.test(document.querySelector(".sv-cap").textContent)`, 25_000);
    const cap = await app.js<string>(`document.querySelector(".sv-cap").textContent`);
    check(/nearest 2010-08-01|does not answer/.test(cap), `2010: ${cap}`);
    await app.shot(`${OUT}/7b-that-day.png`);
    await app.click(id("soho-step-5"));
    check((await state()).utc.startsWith("2011-08-01"), "a year on");
    await app.click(id("soho-sun"));

    // 8 — TARS
    const tars = (args: object) =>
      app.js<Record<string, unknown>>(
        `Promise.resolve(__bh.tars.tools().find((t) => t.name === "soho").run(${JSON.stringify(args)}, new AbortController().signal)).then((r) => r.result ?? r)`,
      );
    await tars({ action: "visit", chapter: "storm" });
    check((await state()).chapterId === "storm", "TARS goes to a chapter");
    const day = await tars({ action: "data", utc: "2003-10-28T12:00:00Z" });
    check((day.cmesSinceLaunch as number) > 8000 && day.trajectory === "real", `TARS reads a date (${JSON.stringify(day).slice(0, 140)})`);
    check(String((await tars({ action: "read", id: "golf" })).name) === "GOLF", "TARS reads a card");

    // 9 — left: the game as it was
    await app.press("Escape");
    await app.waitFor(`!${STATE}.on`, 5_000);
    await frames(30);
    const after = await app.js(GAME);
    check(JSON.stringify(after) === JSON.stringify(before), `the game given back: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
    check(
      await app.js<boolean>(`document.querySelector(".sv").hidden && !document.body.classList.contains("soho-visit")`),
      "its page gone",
    );
    check(
      await app.js<boolean>("__bh.renderer.visitGroundSeen === null && !__bh.renderer.combatOthers.some((o) => o.id.startsWith('lc36'))"),
      "its pad and its ground gone with it",
    );
    await app.shot(`${OUT}/8-back.png`);

    // 10 — from the free camera: its mode, its place, its look given back
    await app.js(`__bh.mode.set("free")`);
    await app.waitFor(`document.body.dataset.mode === "free"`, 15_000);
    await frames(30);
    const FREE = `({ mode: document.body.dataset.mode, ship: __bh.settings.ship, piloting: __bh.camera.piloting, at: __bh.camera.spectator ? ["whL", "whTheta", "whPhi"].map((k) => +(__bh.camera.spectator.s[k] ?? 0).toPrecision(6)) : null, lens: Math.round(__bh.camera.spectator?.s.fov ?? 0), fov: Math.round(__bh.settings.fov), target: __bh.settings.target })`;
    const f0 = await app.js(FREE);
    await app.shot(`${OUT}/9-free-before.png`);
    await app.js(`__bh.soho.tour.start(3)`);
    await frames(60);
    await app.click(id("soho-leave"));
    await frames(60);
    const f1 = await app.js(FREE);
    check(JSON.stringify(f0) === JSON.stringify(f1), `the free camera given back: ${JSON.stringify(f0)} → ${JSON.stringify(f1)}`);
    await app.shot(`${OUT}/9-free-after.png`);

    writeFileSync(
      `${OUT}/report.json`,
      JSON.stringify({ date: new Date().toISOString(), failures, gpu: await app.js("__bh.soho.gpu()") }, null, 1),
    );
    expect(app.cdp.errors).toEqual([]);
    expect(failures).toEqual([]);
  }, 150_000);
});
