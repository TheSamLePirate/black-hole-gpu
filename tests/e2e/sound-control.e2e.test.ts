import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame } from "./lib/ui";

// The sound's control in the real page (docs/AUDIO.md, 23 Dec 2026) — class: contract. Sam: « absolument tous les sons doivent
// passer par le même système, pour le volume, le mute… ; musique off par défaut ; quand une alarme sonne, on doit savoir ce que
// c'est ». The rules over every sequence of actions are the explorer's (tests/verify/sound-explore.test.ts, a Web Audio graph
// stood in); here, the same rules on Chrome's own graph, by real clicks: the music off at the first start; an alarm (the tank
// empty) heard on the alarms' channel and named on the strip — the HUD hidden too —; « Silence »; the mute, the output at nothing
// and the graph asleep; the Sound panel (a channel muted, its level given back, an alarm listened to); the A320's own chime named;
// the drone's view. In each state `__bh.mixer.check()` (src/verify/sound-invariants.ts) says nothing.
// What it learns: passing, what is heard is what is written, and one switch silences all of it; failing, the state and the rule.
// Shots in remote-results/sound-control/; its report, the frame's automations and the busses' levels, report.json →
// docs/progress/verification/sound-control.json.
// Steps: 1 musique coupée · 2 alarme nommée · 3 interface masquée · 4 Silence · 5 muet · 6 panneau · 7 l'A320 · 8 le drone.
// Duration: ~2 min on the M1 Max (Le Bourget from the e2e cache).
// Done when: the eight steps said, 0 failure, 0 JS error.

const OUT = "remote-results/sound-control";
interface Strip {
  main: string;
  name: string;
  sounding: boolean;
  silenced: boolean;
  rest: string[];
  top: string;
}
const STRIP = `(() => {
  const e = document.getElementById("alarm-strip"), m = e?.querySelector(".as-main");
  if (!e || e.hidden || !m) return null;
  const b = m.getBoundingClientRect(), E = e.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  // (what a click goes through covers words all the same: the pills', the toasts', the flight's lines' boxes)
  const over = [...document.querySelectorAll(".compile-meter, .data-meter, .sp-toasts > *, .fl-warn > *, .fl-dock, #rail-tc > *, .dosd-warn, .tars-presence")]
    .filter((x) => { const r = x.getBoundingClientRect(); return r.width && r.height && !x.hidden && getComputedStyle(x).visibility !== "hidden"
      && r.left < E.right && r.right > E.left && r.top < E.bottom && r.bottom > E.top; }).map((x) => x.className || x.id);
  return { main: m.dataset.alarm, name: m.querySelector(".as-name").textContent, sounding: m.classList.contains("sounding"),
    silenced: m.classList.contains("silenced"), rest: [...e.querySelectorAll(".as-chip")].map((c) => c.dataset.alarm),
    top: over.length ? "words covered by " + over.join(", ") : b.width > 40 && t && m.contains(t) ? "seen" : "covered by " + (t?.id || t?.className || t?.tagName) };
})()`;

describe.skipIf(!E2E)("sound-control: one mixer, named alarms, in the real page", () => {
  let app: App;
  const failures: string[] = [];
  const report: Record<string, unknown> = { date: new Date().toISOString() };
  const check = (ok: boolean, what: string) => {
    if (!ok) failures.push(what);
    console.log(`  ${ok ? "✓" : "✗"} ${what}`);
  };
  const strip = () => app.js<Strip | null>(STRIP);
  const sane = async (where: string) => {
    const v = await app.js<{ id: string; why: string }[]>("new Promise((r) => setTimeout(() => r(__bh.mixer.check()), 250))");
    check(v.length === 0, `${where}: the sound's invariants hold ${v.map((x) => `${x.id} ${x.why}`).join(" · ")}`);
  };
  /** the loudest a bus is over a second [dBFS] */
  const loud = (bus: string) =>
    app.js<number>(`(async () => { let m = -200; for (let i = 0; i < 25; i++) { const v = __sound.busLevels().${bus} ?? -200;
      if (v > m) m = v; await new Promise((r) => setTimeout(r, 40)); } return m; })()`);

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: true });
    app.steps([
      "1 · musique coupée",
      "2 · alarme nommée",
      "3 · interface masquée",
      "4 · Silence",
      "5 · muet",
      "6 · panneau",
      "7 · A320",
      "8 · drone",
    ]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    // (the sound starts with a key: the browser's rule)
    await app.press("KeyT");
    await app.press("KeyT");
    await app.waitFor(`__sound.ctx?.state === "running"`, 10_000);
    await assertInGame(app, "after the boot");
  }, 180_000);
  afterAll(async () => {
    writeFileSync(`${OUT}/report.json`, JSON.stringify({ ...report, failures }, null, 1));
    await app?.close();
    stopServer();
  });

  test("the music off, an alarm named and silenced, the mute, the panel", async () => {
    await app.step("1 · musique coupée");
    check(!(await app.js<boolean>("__bh.settings.music")), "the music is off at the first start");
    check((await loud("music")) < -100, "its bus is silent");
    await sane("at rest");
    // (a still flight writes nothing: the automations of two seconds of frames)
    const auto = await app.js<{ n: number; frames: number }>(`(async () => { const a = __sound.automations; let f = 0;
      const t = performance.now(); while (performance.now() - t < 2000) { f++; await new Promise(requestAnimationFrame); }
      return { n: __sound.automations - a, frames: f }; })()`);
    report.automationsPerFrame = +(auto.n / auto.frames).toFixed(2);
    report.awakeAtRest = await app.js("__sound.awake()");
    check(
      auto.n / auto.frames < 8,
      `at rest, ${report.automationsPerFrame} automations a frame, ${JSON.stringify(report.awakeAtRest)} awake`,
    );
    await app.stepDone(`${report.automationsPerFrame} écritures/image`, failures.length === 0);

    await app.step("2 · alarme nommée");
    check((await strip()) === null, "no alarm: no strip");
    await app.js(`(__bh.settings.fuel = true, __bh.camera.spent = 1e12, __bh.touch(), 1)`);
    await app.waitFor(`(${STRIP})?.sounding`, 5000);
    const s = (await strip())!;
    const heard = await app.js<string>("__bh.alarms.frame.heard");
    check(s.main === heard && s.name.length > 3 && s.top === "seen", `heard: ${heard}, written: ${JSON.stringify(s)}`);
    check(s.rest.includes("fuel-empty"), "the other alarm on is written too");
    const lvl = await loud("alerts");
    check(lvl > -50, `heard on the alarms' channel (${lvl.toFixed(0)} dBFS)`);
    await sane("an alarm on");
    await app.click("#alarm-strip .as-words");
    await app.waitFor(`!!document.querySelector("#alarm-strip .as-why")`, 2000);
    await app.snap(`${OUT}/alarm.png`);
    await app.stepDone(s.name, failures.length === 0);

    await app.step("3 · interface masquée");
    await app.js(`(document.body.classList.add("hide-ui"), 1)`);
    await Bun.sleep(300);
    const bare = await strip();
    check(bare?.main === heard && bare.top === "seen", `the interface hidden, still written while it sounds: ${JSON.stringify(bare)}`);
    await app.snap(`${OUT}/alarm-bare.png`);
    await app.stepDone("écrite", failures.length === 0);

    await app.step("4 · Silence");
    await app.click("[data-testid=alarm-silence]");
    await app.waitFor("__bh.alarms.frame.heard === 'fuel-empty' || __bh.alarms.frame.heard === null", 3000);
    await Bun.sleep(400);
    check((await app.js("__bh.alarms.frame.heard")) === null, "all that was on is silent");
    check((await strip()) === null, "nothing written once silent: read, acknowledged");
    await app.js(`(document.body.classList.remove("hide-ui"), 1)`);
    check((await loud("alerts")) < -60, "the alarms' channel is silent");
    check(
      await app.js<boolean>(`!!document.querySelector("[data-alert=fuel-empty]")`),
      "the flight's own line stays while the tank is empty",
    );
    await sane("silenced");
    // (a condition that holds, silenced: its name stays, folded)
    await app.js(
      `(() => { const t0 = performance.now(); const f = () => { __bh.alarms.raise("missile"); if (performance.now() - t0 < 4000) requestAnimationFrame(f); }; f(); return 1; })()`,
    );
    await app.waitFor(`(${STRIP})?.main === "missile" && (${STRIP})?.sounding`, 2000);
    await app.click("[data-testid=alarm-silence]");
    await app.waitFor(`(${STRIP})?.silenced`, 1500);
    check((await app.js("__bh.alarms.frame.heard")) === null, "a condition that holds, silenced: named still, no longer heard");
    await app.snap(`${OUT}/alarm-silenced.png`);
    await app.js(`(__bh.camera.spent = 0, __bh.touch(), 1)`);
    await app.waitFor(`(${STRIP}) === null`, 5000);
    await app.stepDone("silence", failures.length === 0);

    await app.step("5 · muet");
    await app.js(`(__bh.camera.pilot.throttle = 1, 1)`);
    const before = await loud("engine");
    await app.click("[data-testid=topbar-sound]");
    await Bun.sleep(500);
    const out = await app.js<number>("__sound.level()");
    check(out < -90, `muted under full thrust: the output at ${out.toFixed(0)} dBFS (its engine's bus ${before.toFixed(0)} before)`);
    await app.js(`(__bh.camera.spent = 1e12, __bh.touch(), 1)`);
    await app.waitFor(`(${STRIP}) !== null`, 5000);
    check(true, "muted, an alarm is still written");
    await sane("muted");
    await app.waitFor(`__sound.ctx.state === "suspended"`, 8000);
    check(true, "the audio thread asleep");
    await app.js(`(__bh.camera.spent = 0, __bh.touch(), 1)`);
    await app.click("[data-testid=topbar-sound]");
    await app.waitFor(`__sound.ctx.state === "running"`, 4000);
    check((await loud("engine")) > -40, "on again: the engine is back");
    await app.js(`(__bh.camera.pilot.throttle = 0, 1)`);
    await app.stepDone(`${out.toFixed(0)} dBFS`, failures.length === 0);

    await app.step("6 · panneau");
    await app.click("[data-testid=topbar-more]");
    await app.click("[data-testid=topbar-mixer]");
    await app.waitFor(`!!document.querySelector("[data-testid=sound-panel]")?.getBoundingClientRect().height`, 4000);
    const eng0 = await app.js<number>("__bh.settings.soundEngines");
    await app.click("[data-testid=sound-mute-engines]");
    check((await app.js("__bh.settings.soundEngines")) === 0, "a channel muted in the panel is the setting at 0");
    await sane("the engines muted");
    await app.click("[data-testid=sound-mute-engines]");
    check((await app.js("__bh.settings.soundEngines")) === eng0, "unmuted: its level back");
    await app.click("[data-testid=sound-solo-world]");
    await sane("the world alone");
    await app.click("[data-testid=sound-solo-world]");
    await app.snap(`${OUT}/panel.png`);
    await app.click("#sound-pop .sd-all summary");
    await app.js(`(document.querySelector("[data-testid=alarm-listen-missile]").scrollIntoView({ block: "center" }), 1)`);
    const [learn] = await Promise.all([loud("alerts"), app.click("[data-testid=alarm-listen-missile]")]);
    check(learn > -50, `an alarm listened to is heard (${learn.toFixed(0)} dBFS)`);
    await app.snap(`${OUT}/panel-alarms.png`);
    await app.press("Escape");
    await app.waitFor(`!document.querySelector("[data-testid=sound-panel]")?.getBoundingClientRect().height`, 3000);
    await app.stepDone("panneau", failures.length === 0);
    expect(failures).toEqual([]);
  }, 120_000);

  test("the A320's chime is named; the drone's view", async () => {
    await assertInGame(app, "before the A320");
    await app.step("7 · A320");
    await app.js(`(() => { __bh.settings.vessel = "a320"; __bh.settings.a320Start = "ready"; __bh.refresh();
      __bh.game.lineUp("Paris – Le Bourget"); __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.a320Park = true; return 1; })()`);
    await app.waitFor("!!__bh.camera.a320Ecam", 60_000);
    await app.waitFor(`(__sound.spaceState()?.craft?.playing.length ?? 0) > 4`, 60_000);
    // (set on the runway, its warnings light half a second — its own start —: written the time to read it, then gone)
    await app.waitFor(`(() => { const s = ${STRIP}; return s?.main === "a320-crc" && !s.sounding; })()`, 10_000);
    check(true, "a chime of half a second: still written once over, the time to read it");
    // (3 s to read it; more allowed to a loaded machine, whose frames are long)
    const gone = await app
      .waitFor(`(${STRIP}) === null`, 15_000)
      .then(() => "gone")
      .catch(async () => JSON.stringify(await strip()));
    check(gone === "gone", `the time to read it past, nothing written: ${gone}`);
    await app.js(`(__bh.camera.a320Fail.arm("eng1-fire"), 1)`);
    await app.waitFor(`(${STRIP})?.main === "a320-crc" && (${STRIP})?.sounding`, 30_000);
    await Bun.sleep(500);
    const playing = await app.js<string[]>("__sound.spaceState()?.craft?.playing ?? []");
    const s = (await strip())!;
    check(
      playing.some((p) => /crc/i.test(p)),
      `the repeating chime plays, written: ${JSON.stringify(s)}`,
    );
    check(s.top === "seen", `its words uncovered: ${s.top}`);
    check((await app.js("__sound.alarmNow")) === null, "none of our tones over it");
    await sane("the A320's chime");
    await app.snap(`${OUT}/a320.png`);
    await app.click("[data-testid=alarm-silence]");
    await app.waitFor("__bh.alarms.frame.heard !== 'a320-crc'", 3000);
    await Bun.sleep(1200);
    const after = await app.js<string[]>("__sound.spaceState()?.craft?.playing ?? []");
    check(!after.some((p) => /crc/i.test(p)), "« Silence »: the chime stops");
    check(!(await app.js<boolean>("!!__bh.camera.a320Ecam.masterWarning")), "its MASTER WARN put out with it");
    await app.js(`(__bh.camera.a320Fail.clearAll(__bh.camera.a320Props), 1)`);
    await app.stepDone(s.name, failures.length === 0);

    await app.step("8 · drone");
    await app.js(`(() => { __bh.settings.vessel = "drone"; __bh.touch(); return 1; })()`);
    await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone" && !!__bh.camera.droneRun)`, 20_000);
    await app.waitFor(`!__bh.alarms.frame.shown.some((a) => a.id.startsWith("a320"))`, 8000);
    check(true, "the A320 left: none of its alarms left on");
    await app.js(`(__bh.alarms.event("launch"), 1)`);
    await app.waitFor(`(${STRIP})?.main === "launch"`, 3000);
    const d = (await strip())!;
    check(d.top === "seen", `over the drone's view: ${JSON.stringify(d)}`);
    await app.snap(`${OUT}/drone.png`);
    await sane("the drone's view");
    await app.waitFor(`(${STRIP}) === null`, 9000);
    check(true, "a one-shot goes by itself");
    await app.stepDone("drone", failures.length === 0);
    check(app.cdp.errors.length === 0, `no JS error ${app.cdp.errors.slice(0, 3).join(" · ")}`);
    expect(failures).toEqual([]);
  }, 180_000);
});
