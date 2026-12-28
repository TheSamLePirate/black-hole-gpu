import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { courseAside, courseById } from "../../src/drone/courses";
import { App, E2E, stopServer } from "./lib/app";

// journey — A drone race of a room, two pages (PLAN-DRONE-SIM-AAA DS11, its milestone's « e2e à deux pages : une course à deux »):
//   - Ana (an F-35 lined up at Le Bourget) makes a room; Ben (an F-35 parked beside the course) joins it by its code;
//   - Ana starts a « Drone race » on Le Bourget's strip from the room panel (the match tab: its mode and course chosen, « Start »
//     clicked by a real mouse) — its countdown on the room's clock, then each page's drone taken from its seat and set down on the
//     course, Ana in the middle lane, Ben 2 m to her right (game/match.ts droneLane);
//   - each sees the other's drone where it stands — another's drone, its model its airframe's (`drone:fpv5-freestyle`), 2 m off —;
//     armed and lifted, its motors spinning on the other page (the sample's armed flag, its rotors over their hover) and heard there;
//   - each flies the three laps through the pad (a simulated Xbox pad held by a test thumb in the page: the trigger a PI on the
//     height, the right stick a PD to a point before each gate, then past it), each judged on its own page; each result sent,
//     confirmed by the other (its laps the course's, their sum the total), the ranking the same on both pages, the match over.
// Steps: 1 boot, the room · 2 the race started · 3 set down, seen · 4 armed, heard · 5 the laps · 6 the results.
// Shots `match-panel`, `lanes`, `seen`, `away`, `fpv-lap2`, `ranking` in remote-results/drone-room/. Duration: ~11 min on this Mac (Le Bourget from the e2e cache; the laps ~6 min, both pages
// at once). Done when: the steps' checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-room";
const COURSE = courseById("bourget")!;

const FAKE = `(() => {
  const pad = { index: 0, id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", connected: true,
    mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
  window.__btn = (i, on) => { const b = pad.buttons[i]; b.value = on ? 1 : 0; b.pressed = !!on; b.touched = !!on; pad.timestamp = performance.now(); };
  window.__trigger = (v) => { const b = pad.buttons[7]; b.value = v; b.pressed = v > 0.05; pad.timestamp = performance.now(); };
  window.__axes = (o) => { for (const [k, v] of Object.entries(o)) pad.axes[Number(k)] = v; pad.timestamp = performance.now(); };
  navigator.getGamepads = () => [pad];
  return true;
})()`;

// (the thumb, every 20 ms, once `on`: the trigger a PI holding the next gate's height; the right stick a PD to a point 5 m before the
// gate along its way, then — within 2.5 m of it, and within 40 cm of its axis: Ben, from his lane 2 m aside, went for the gate 1 m off its
// middle and leant on its post till his pack was flat — to one 6 m past; a gate missed: back to its point before. Prototyped on the
// controller's own flight first: three laps, ~3 min, the misses recovered. Its gates the course's — drone/courses.ts)
const THUMB = `(() => {
  const GATES = ${JSON.stringify(COURSE.gates)};
  const T = (window.__th = { on: false, i: 0, stage: 0, gate: -1, miss: 0, n: 0, low: 0, rearmAt: 0, relaunches: 0 });
  clearInterval(window.__thT);
  const D = Math.PI / 180, R = 6371008.8, cl = (x, a) => Math.max(-a, Math.min(a, x));
  window.__thT = setInterval(() => {
    T.n++;
    const s = __bh.drone.state();
    const r = s?.race;
    // (down on the ground mid-race — a post struck —: as a player would, ⇧X — the race again from its line —, armed again a
    // second later with the throttle down)
    if (T.rearmAt && T.n > T.rearmAt && s && !s.armed) { __bh.drone.arm(true); T.rearmAt = 0; }
    if (s && s.armed && r && r.status === "run" && (s.agl ?? 0) < 0.2) T.low++; else T.low = 0;
    if (T.low > 150) { T.low = 0; T.relaunches++; __bh.drone.relaunch(); T.rearmAt = T.n + 50; T.gate = -1; }
    if (!s || !s.armed || !T.on || !r || r.status === "done") { window.__trigger(0); window.__axes({ 2: 0, 3: 0 }); return; }
    const miss = __bh.camera.droneRace?.misses ?? 0;
    if (r.gate !== T.gate || miss !== T.miss) { T.gate = r.gate; T.miss = miss; T.stage = 0; }
    const G = GATES[r.gate], gh = G.hdg * D;
    const east = (G.lon - s.lon) * D * R * Math.cos(s.lat * D), north = (G.lat - s.lat) * D * R;
    const along = T.stage === 0 ? -5 : 6;
    const te = east + along * Math.sin(gh), tn = north + along * Math.cos(gh);
    if (T.stage === 0 && Math.hypot(te, tn) < 2.5 && Math.abs(east * Math.cos(gh) - north * Math.sin(gh)) < 0.4) T.stage = 1;
    const v = __bh.camera.droneRun.flight.state.v, h = s.headingDeg * D;
    const fe = te * Math.sin(h) + tn * Math.cos(h), re = te * Math.cos(h) - tn * Math.sin(h);
    const fv = v[0] * Math.sin(h) + v[1] * Math.cos(h), rv = v[0] * Math.cos(h) - v[1] * Math.sin(h);
    const e = G.agl - (s.agl ?? 0);
    T.i = cl(T.i + e * 0.002, 0.3);
    window.__trigger(Math.max(0, Math.min(1, 0.3 + T.i + 0.06 * e - 0.08 * s.climbMs)));
    // (gentle: the page's frames come at some 20 a second here — a stiffer law overshot the far turn's gate into its post)
    window.__axes({ 2: cl(0.07 * re - 0.1 * rv, 0.55), 3: -cl(0.07 * fe - 0.1 * fv, 0.55) });
  }, 20);
  return 1; })()`;

interface Other {
  id: string;
  mesh: string | null;
  d: number;
  armed: boolean;
  rotors: number[] | null;
}

test.skipIf(!E2E)(
  "a room's drone race: started from the panel, each drone set down in its lane and seen by the other, heard, three laps each, the results confirmed",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const settings = `(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0,
      weather: "fair", damage: false, dronePreset: "fpv5-freestyle", droneThrottle: "trigger", droneStickMode: "2",
      netFreeFight: false, f35AutoProtect: false });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`;
    const a = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    let b: App | null = null;
    a.steps([
      "1 · deux pages, une salle",
      "2 · la course lancée",
      "3 · posés, vus",
      "4 · armés, entendus",
      "5 · les trois tours",
      "6 · les résultats",
    ]);
    const other = (p: App) =>
      p.js<Other | null>(`(() => { __bh.touch();
        const o = __bh.renderer.netOthers.find((x) => x.id === "drone"); if (!o) return null;
        const s = __bh.net.session.ships.find((x) => x.slot === o.slot);
        return { id: o.id, mesh: o.mesh ?? null, d: Math.hypot(...o.rel), armed: !!(s && s.state.flags & 64), rotors: s?.drone?.rotors ?? null }; })()`);
    const race = (p: App) => p.js<{ status: string; lap: number; gate: number } | null>(`(__bh.touch(), __bh.drone.state()?.race ?? null)`);
    const frames = (p: App, n = 4) =>
      p.js(
        `new Promise((ok) => { let k = ${n}; const f = () => (--k <= 0 ? ok(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
      );
    const tap = async (p: App, i: number) => {
      await p.js(`(window.__btn(${i}, true), true)`);
      await frames(p);
      await p.js(`(window.__btn(${i}, false), true)`);
      await frames(p);
    };
    const mount = async (p: App, m: string) => {
      await p.js(`(() => { __bh.settings.shipMount = "${m}"; __bh.refresh(); __bh.touch(); return 1; })()`);
      // (the views' blend: E2E-VOLS §7)
      await Bun.sleep(1500);
    };

    try {
      // ---------------------------------------------------------------- 1
      await a.step("1 · deux pages, une salle");
      await a.js(FAKE);
      await a.js(settings);
      await a.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await a.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.net.setName("Ana"); __bh.touch(); return 1; })()`);
      // (the ground's relief is what the drones need; a few photo tiles may stay stuck — said, not fatal: as drone-race's)
      await a
        .dataSettled("Le Bourget's ground", { maxMs: 90_000 })
        .catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
      await a.js(`__bh.net.create("Drones")`);
      await a.waitFor(`!!__bh.net.net?.room`, 20_000);
      const code = await a.js<string>(`__bh.net.net.room.code`);
      b = await App.boot({ width: 1280, height: 800, hash: `scene=game:artemis&join=${code}`, tiles: true });
      const B = b;
      await B.waitFor(`__bh.net?.net?.room?.code === "${code}"`, 120_000);
      await B.js(FAKE);
      await B.js(settings);
      await B.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      const aside = courseAside(COURSE);
      await B.js(
        `(() => { __bh.game.parkAt("earth", ${aside.lat}, ${aside.lon + 0.0004}, ${aside.hdg}); __bh.net.setName("Ben"); __bh.touch(); return 1; })()`,
      );
      await B.dataSettled("Le Bourget's ground (Ben)", { maxMs: 90_000 }).catch((e) =>
        console.log(`  (not settled: ${String(e).slice(0, 160)})`),
      );
      for (const p of [a, B]) await p.js(THUMB);
      const pilots = await a.js<number>(`__bh.net.net.room.members.filter((m) => m.role === "pilot").length`);
      check(pilots === 2, `two pilots in the room (${pilots})`);
      await a.stepDone(`salle ${code} : Ana et Ben, deux F-35 au Bourget`, problems.length === 0);

      // ---------------------------------------------------------------- 2
      await a.step("2 · la course lancée");
      await a.js(`(() => { __bh.net.open(); __bh.net.panel?.openTab?.("match"); return 1; })()`);
      await a.click(`[data-testid="net-tab-match"]`).catch(() => {});
      await a.waitFor(`!!document.querySelector("[data-testid=nm-mode]") && !!document.querySelector("[data-testid=nm-start]")`, 10_000);
      await a.js(`(() => { const m = document.querySelector("[data-testid=nm-mode]"); m.value = "drone"; m.dispatchEvent(new Event("change"));
        const d = document.querySelector("[data-testid=nm-def]"); d.value = "bourget"; d.dispatchEvent(new Event("change"));
        const L = [...document.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === "600")); L.value = "600"; L.dispatchEvent(new Event("change"));
        return 1; })()`);
      const offered = await a.js<string[]>(`[...document.querySelectorAll("[data-testid=nm-def] option")].map((o) => o.value)`);
      check(offered.includes("bourget") && offered.includes("champ-de-mars"), `the drone courses offered: ${offered.join(", ")}`);
      await a.shot(`${OUT}/match-panel.png`);
      const t0click = Date.now();
      await a.click(`[data-testid="nm-start"]`);
      const diag = () =>
        a.js<string>(`JSON.stringify({ phase: __bh.net.match.phase, mode: __bh.net.match.match?.mode ?? null, log: __bh.net.match.log.slice(-4),
          fail: __bh.net.net.inbound?.lastFailure ?? null, form: __bh.net.match.form ?? null, toast: [...document.querySelectorAll(".toast, [data-testid=toast]")].map((e) => e.textContent).slice(-3) })`);
      console.log(`  the click came back in ${((Date.now() - t0click) / 1000).toFixed(1)} s: ${await diag()}`);
      // (the countdown is 8 s: a loaded page's click may come back after it — the match begun either way)
      await a.waitFor(`__bh.net.match.phase !== "idle"`, 10_000).catch(async (e) => {
        console.log(`  after 10 s: ${await diag()}`);
        throw e;
      });
      await B.waitFor(`__bh.net.match.phase !== "idle"`, 10_000);
      const began = await a.js<{ start: number; now: number }>(`({ start: __bh.net.match.match.start, now: __bh.net.net.roomNow() })`);
      console.log(`  the match starts at the room's ${began.start.toFixed(1)} s (now ${began.now.toFixed(1)} s)`);
      const m = await B.js<{ mode: string; def: string; pilots: number[] }>(`__bh.net.match.match`);
      check(
        m.mode === "drone" && m.def === "bourget" && m.pilots.length === 2,
        `Ben's match: ${m.mode} on ${m.def}, ${m.pilots.length} pilots`,
      );
      await a.stepDone("« Course de drones » lancée du panneau : le compte à rebours chez les deux", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await a.step("3 · posés, vus");
      for (const p of [a, B]) await p.waitFor(`(__bh.touch(), __bh.net.match.phase === "run" && __bh.fleet.active === "drone")`, 20_000);
      for (const p of [a, B]) await p.waitFor(`(__bh.touch(), __bh.drone.state()?.race?.course === "bourget")`, 10_000);
      const at = await Promise.all([a, B].map((p) => p.js<{ lat: number; lon: number }>(`(__bh.touch(), __bh.drone.state())`)));
      const D = Math.PI / 180;
      const gap = Math.hypot(
        (at[1]!.lat - at[0]!.lat) * D * 6_371_008.8,
        (at[1]!.lon - at[0]!.lon) * D * 6_371_008.8 * Math.cos(at[0]!.lat * D),
      );
      check(gap > 1.5 && gap < 2.6, `set down in their lanes, ${gap.toFixed(2)} m apart`);
      for (const [n, p] of [
        ["Ana", a],
        ["Ben", B],
      ] as const) {
        // (first where its pilot's jet stood, then on the line: a moment for the placing to come through the room)
        await p.waitOptional(`(__bh.touch(), __bh.renderer.netOthers.some((x) => x.id === "drone" && Math.hypot(...x.rel) < 4))`, 5_000);
        const o = await other(p);
        check(
          !!o && o.mesh === "drone:fpv5-freestyle" && o.d > 1 && o.d < 4,
          `${n} sees the other's drone: ${o ? `${o.mesh}, ${o.d.toFixed(2)} m off` : "none"}`,
        );
      }
      await mount(a, "chase");
      await a.shot(`${OUT}/lanes.png`);
      await a.stepDone("les deux drones posés côte à côte, chacun voit l'autre", problems.length === 0);

      // ---------------------------------------------------------------- 4
      await a.step("4 · armés, entendus");
      for (const p of [a, B]) {
        await p.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
        await p.js(`(__bh.drone.mode("angle"), true)`);
        await tap(p, 0);
      }
      const armed = await Promise.all([a, B].map((p) => p.js<boolean>(`(__bh.touch(), __bh.drone.state().armed)`)));
      check(armed.every(Boolean), `both armed by A (${armed.join(", ")})`);
      // (Ben lifts first: Ana sees and hears his motors)
      await B.js(`(Object.assign(window.__th, { on: true }), true)`);
      await a.waitOptional(
        `(() => { const o = __bh.renderer.netOthers.find((x) => x.id === "drone"); const s = o && __bh.net.session.ships.find((x) => x.slot === o.slot); return !!s?.drone && s.drone.rotors[0] > 0.8; })()`,
        10_000,
      );
      // (Ben lifting toward the start gate's axis — Ana's lane —: before her chase view, still on the ground)
      await Bun.sleep(1500);
      await a.shot(`${OUT}/seen.png`);
      const seen = await other(a);
      check(
        !!seen?.armed && !!seen.rotors && seen.rotors.every((r) => r > 0.5 && r < 4),
        `Ana sees Ben's drone armed, rotors ${seen?.rotors?.map((r) => r.toFixed(2)).join(" ")} of their hover`,
      );
      const heard = await a.js<{ on: boolean; level: number }>(`({ on: !!__bh.sound?.running, level: __bh.sound?.otherDroneLevel ?? -1 })`);
      if (heard.on) check(heard.level > 0, `Ana hears Ben's drone: its rotors' tone ${heard.level.toFixed(2)}`);
      else console.log(`  (the page's sound not running here — no gesture: its level ${heard.level}, not judged)`);
      await a.js(`(Object.assign(window.__th, { on: true }), true)`);
      await Bun.sleep(4000);
      await a.shot(`${OUT}/away.png`);
      await a.stepDone("armés par A ; Ben vu les moteurs tournants, entendu", problems.length === 0);

      // ---------------------------------------------------------------- 5
      await a.step("5 · les trois tours");
      const t0 = Date.now();
      let midShot = false;
      let waitFrom = [t0, t0];
      for (;;) {
        const r = await Promise.all([race(a), race(B)]);
        if (r.every((x) => x?.status === "done")) break;
        if (!midShot && r[0]?.lap === 2) {
          midShot = true;
          await mount(a, "cockpit");
          await a.shot(`${OUT}/fpv-lap2.png`);
          await mount(a, "chase");
        }
        // (a minute on end before the start gate: said at once, not nine minutes on — a race relaunched after a post struck waits there
        // again, and has its own minute)
        waitFrom = waitFrom.map((at, i) => (r[i]?.status === "wait" ? at : Date.now()));
        const waits = waitFrom.some((at) => Date.now() - at > 60_000);
        if (waits || Date.now() - t0 > 560_000) {
          for (const p of [a, B])
            console.log(
              `  where: ${await p.js<string>(`(() => { const s = __bh.drone.state(); const G = ${JSON.stringify(COURSE.gates[0])}; const D = Math.PI / 180;
                const e = (s.lon - G.lon) * D * 6371008.8 * Math.cos(G.lat * D), n = (s.lat - G.lat) * D * 6371008.8, h = G.hdg * D;
                return \`from gate 0: \${(e * Math.sin(h) + n * Math.cos(h)).toFixed(1)} m along, \${(e * Math.cos(h) - n * Math.sin(h)).toFixed(1)} m across, \${(s.agl ?? 0).toFixed(1)} m up\`; })()`)}`,
            );
          check(
            false,
            `${waits ? "not through the start gate in 60 s" : "the laps not done in 560 s"}: Ana ${JSON.stringify(r[0])}, Ben ${JSON.stringify(r[1])}`,
          );
          break;
        }
        // (each 20 s: where each is — its gate, its height, its thumb's beats, its scene's time, its frames)
        if (Math.floor((Date.now() - t0) / 20_000) !== Math.floor((Date.now() - t0 - 2000) / 20_000))
          for (const [n, p] of [
            ["Ana", a],
            ["Ben", B],
          ] as const)
            console.log(
              `  ${n}: ${await p.js<string>(`(() => { __bh.touch(); const s = __bh.drone.state(); const r = s?.race;
                return \`lap \${r?.lap}/\${r?.laps} gate \${r?.gate} \${r?.status} · \${(s?.agl ?? 0).toFixed(1)} m · armed \${s?.armed} · thumb \${window.__th?.n} on \${window.__th?.on} · t \${__bh.sim.time.toFixed(4)} · hidden \${document.hidden} · focus \${document.hasFocus()}\`; })()`)}`,
            );
        await Bun.sleep(2000);
      }
      const laps = await Promise.all([a, B].map((p) => p.js<number[]>(`__bh.camera.droneRace.judge.laps.slice()`)));
      console.log(`  Ana's laps ${laps[0]!.map((x) => x.toFixed(2)).join(", ")}; Ben's ${laps[1]!.map((x) => x.toFixed(2)).join(", ")}`);
      check(
        laps.every((l) => l.length === 3),
        "three laps each, judged on each page",
      );
      const rel = await Promise.all([a, B].map((p) => p.js<number>(`window.__th.relaunches`)));
      console.log(`  the test pilots' relaunches (⇧X after a post struck): Ana ${rel[0]}, Ben ${rel[1]}`);
      await a.stepDone(`trois tours chacun en ${((Date.now() - t0) / 1000).toFixed(0)} s`, problems.length === 0);

      // ---------------------------------------------------------------- 6
      await a.step("6 · les résultats");
      for (const p of [a, B]) await p.waitOptional(`__bh.net.match.phase === "over"`, 20_000);
      const sheets = await Promise.all(
        [a, B].map((p) =>
          p.js<{ phase: string; rows: { slot: number; result: number | null }[]; lines: string[] }>(`(() => { const M = __bh.net.match;
            return { phase: M.phase, rows: M.sheet.ranking().map((r) => ({ slot: r.slot, result: r.result })), lines: (M.final ?? []).map((x) => x.line) }; })()`),
        ),
      );
      for (const [n, s] of [
        ["Ana", sheets[0]!],
        ["Ben", sheets[1]!],
      ] as const)
        console.log(`  ${n}: ${s.phase}, ${s.rows.map((r) => `${r.slot}: ${r.result?.toFixed(2)}`).join(" · ")} — ${s.lines.join(" · ")}`);
      check(
        sheets.every((s) => s.phase === "over"),
        "the match over on both pages (everyone told)",
      );
      const sums = laps.map((l) => l.reduce((x, y) => x + y, 0));
      for (const s of sheets) {
        check(
          s.rows.length === 2 && s.rows.every((r) => r.result !== null && r.result < 99_999),
          "both results confirmed: none « not confirmed »",
        );
        const got = s.rows.map((r) => r.result!).sort((x, y) => x - y);
        const want = [...sums].sort((x, y) => x - y);
        check(
          got.every((x, i) => Math.abs(x - want[i]!) < 0.01),
          `the times the judges' (${got.map((x) => x.toFixed(2)).join(", ")})`,
        );
      }
      check(
        JSON.stringify(sheets[0]!.rows.map((r) => r.slot)) === JSON.stringify(sheets[1]!.rows.map((r) => r.slot)),
        "the same ranking on both pages",
      );
      // (the end screen over the view — it closes the room's panel itself)
      const end = await a.js<string>(`document.querySelector(".nm-end, [data-testid=nm-close]")?.closest("div")?.textContent ?? ""`);
      console.log(`  Ana's end screen: « ${end.replace(/\s+/g, " ").slice(0, 160)} »`);
      check(
        /Match over|Match terminé/.test(end) && /Drone race|Course de drones/.test(end),
        "the end screen: « Match over », the drone race, its ranking",
      );
      // (its box a card, not the screen's height: the row « nm-me » once took the mission editor's 100vh grid — tests/netmatch-classes)
      const endH = await a.js<number>(`Math.round(document.querySelector(".nm-end")?.getBoundingClientRect().height ?? 0)`);
      check(endH > 80 && endH < 400, `the end screen a card ${endH} px tall`);
      await Bun.sleep(800);
      await a.shot(`${OUT}/ranking.png`);
      await a.stepDone("résultats confirmés, même classement sur les deux pages", problems.length === 0);
    } finally {
      b?.close();
      a.close();
    }
    expect(problems).toEqual([]);
  },
  1_200_000,
);
