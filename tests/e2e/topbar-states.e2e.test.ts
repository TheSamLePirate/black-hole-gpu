import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame } from "./lib/ui";

// The top bar in the game's other states, measured in the real page (docs/PLAN-VERIFICATION-REELLE.md V10 lot 6) — class:
// contract. topbar-map measured the bar by craft, mode and width (V10 lot 5); Sam, 9 Dec 2026: « ce menu du haut est très
// différent en fonction des états du jeu… on va rendre ça cohérent », the map complete before the reorganisation's questions.
// Here, from the Ranger in the ship mode: the pause, the player's settings, the title, the bar hidden by its button, the
// interface hidden (H), the telescope, the replay, the airport view, a phone upright and on its side. In each: whether the
// bar is drawn, its handle, dimmed, which entries are shown (in it or in ⋯) and which a click can reach.
// UI-STATE: it measures over the pause, the settings and the title on purpose — they are states of the bar; between two
// states it proves the game back in play (assertInGame).
// What it learns: passing, the bar's state map (remote-results/topbar-states/report.json → docs/progress/verification/
// topbar-states.json) is complete and every state is left back to play; failing, which state could not be entered or left.
// Since PLAN-MENU-HAUT MH1 (Sam's M4): each state's family (body[data-bar-family], ui/layers.ts) and its rule in the page —
// a full screen: the bar out, its handle shown and reachable; a menu: the bar dimmed, nothing reachable; play and work
// views: the bar shown, not dimmed, reachable. Failing test 3 names the state and the rule it broke.
// Done when: every state entered (or its refusal said), measured, left — 0 JS error. Duration: ~3 min.

const OUT = "remote-results/topbar-states";

interface Measure {
  state: string;
  refused?: string;
  flags: string[];
  menus: { title: string | null; pause: string | null; settings: string | null; entry: boolean };
  bar: boolean;
  handle: boolean;
  /** the handle on top where it is drawn (a click lands on it) */
  handleReach: boolean;
  /** what is on top at the handle's centre when it is not the handle */
  handleOver?: string;
  family: string;
  /** the bar's box (PLAN-MENU-HAUT MH5: one row on a phone, inside the screen) and the window's width */
  barBox?: { h: number; left: number; right: number; vw: number };
  dimmed: boolean;
  shown: string[];
  more: string[];
  reachable: string[];
  /** each shown entry's left edge and width, px (what a phone's bar pushes out of the screen) */
  widths: Record<string, [number, number]>;
}

const MEASURE = `(() => {
  const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.05; };
  const bar = document.querySelector("#topbar"), handle = document.querySelector("[data-testid=topbar-handle]");
  const shown = [], more = [], reachable = [], widths = {};
  for (const el of document.querySelectorAll("#topbar button, #topbar [id^=tb-clock-]")) {
    const key = el.dataset.testid || el.id; if (!key) continue;
    const off = el.classList.contains("tb-off") || !!el.closest(".tb-off");
    if (off) continue;
    if (el.closest("#topbar .tb-over")) { more.push(key); continue; }
    if (!vis(el)) continue;
    shown.push(key);
    const b = el.getBoundingClientRect(); widths[key] = [Math.round(b.left), Math.round(b.width)]; const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    if (top && (top === el || el.contains(top))) reachable.push(key);
  }
  const f = bar ? getComputedStyle(bar).filter : "none";
  let handleReach = false, handleOver;
  if (handle && vis(handle)) { const b = handle.getBoundingClientRect(); const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    handleReach = !!top && (top === handle || handle.contains(top));
    if (!handleReach && top) handleOver = top.tagName.toLowerCase() + (top.id ? "#" + top.id : "") + (typeof top.className === "string" && top.className ? "." + top.className.split(" ").join(".") : "") + " z " + getComputedStyle(top).zIndex; }
  return { flags: [...document.body.classList].sort(), menus: __bh.menu.state(), bar: vis(bar), handle: vis(handle), handleReach, handleOver,
    family: document.body.dataset.barFamily || "", dimmed: !!f && f !== "none", shown, more, reachable, widths,
    barBox: bar && vis(bar) ? (() => { const b = bar.getBoundingClientRect(); return { h: Math.round(b.height), left: Math.round(b.left), right: Math.round(b.right), vw: innerWidth }; })() : undefined };
})()`;

describe.skipIf(!E2E)("topbar-states: the top bar in the game's other states, in the real page", () => {
  let app: App;
  const measures: Measure[] = [];
  const frames = (n = 4) =>
    app.js(
      `new Promise((r) => { let n = ${n}; const f = () => (--n <= 0 ? r(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
    );

  /** Back to play: Escape while a menu or a surface is up (6 at most), the bar shown, the interface shown. */
  async function backToPlay(after: string) {
    for (let i = 0; i < 6; i++) {
      const m = await app.js<{ title: string | null; pause: string | null; settings: string | null }>("__bh.menu.state()");
      const esc = await app.js<unknown[]>("__bh.ui.escape()");
      if (!m.title && !m.pause && !m.settings && !esc.length) break;
      await app.press("Escape");
      await frames();
    }
    await app.js(`(__bh.mode.hideBar(false), 1)`);
    if (await app.js<boolean>(`document.body.classList.contains("hide-ui")`)) await app.press("KeyH", "H", { shift: true });
    await frames();
    await assertInGame(app, `after ${after}`);
  }

  async function measure(state: string, enter: () => Promise<string | undefined>, leave: () => Promise<void>) {
    await app.progress(state);
    let refused: string | undefined;
    try {
      refused = await enter();
    } catch (e) {
      refused = `threw: ${String(e).slice(0, 160)}`;
    }
    await frames(8);
    // (a menu's View Transition — ui/menu/router.ts — lays the browser's ::view-transition over the page while it runs:
    //  every point then hits <html>, nothing is clickable; measured once it is over — seen 9 Dec 2026, after the title)
    await app.waitOptional(
      `!document.getAnimations().some((a) => String(a.effect?.pseudoElement ?? "").startsWith("::view-transition"))`,
      3_000,
    );
    const m = (await app.js<Omit<Measure, "state">>(MEASURE)) as Measure;
    m.state = state;
    if (refused) m.refused = refused;
    measures.push(m);
    await app.shot(`${OUT}/${state}.png`);
    try {
      await leave();
    } catch {}
    await frames(4);
    await backToPlay(state);
  }

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: false });
    app.steps(["Artemis (Ranger), mode vaisseau", "La barre dans chaque état", "Chaque état mesuré et quitté"]);
    app.estimate(180);
    await app.step("Artemis (Ranger), mode vaisseau");
    await app.waitFor("__bh.camera.piloting && !__bh.menu.state().entry", 60_000);
    await assertInGame(app, "setup");
    await app.stepDone(`en jeu, ${await app.js<string>("__bh.fleet.active")}, mode ${await app.js<string>("__bh.mode.get()")}`);
  }, 180_000);

  afterAll(() => {
    writeFileSync(`${OUT}/report.json`, JSON.stringify({ measures, errors: app?.cdp.errors ?? [] }, null, 1));
    app?.close();
    stopServer();
  });

  test("1. the bar in each state", async () => {
    await app.step("La barre dans chaque état");
    const none = async () => undefined;
    const esc = async () => {
      await app.press("Escape");
    };
    await measure("play", none, none);
    await measure("pause", async () => (await app.js(`(__bh.menu.pause(), 1)`), undefined), esc);
    await measure("settings", async () => (await app.js(`(__bh.menu.settings(), 1)`), undefined), esc);
    // (the title opened in play: its Continue resumes the game left — the player's way out; Escape does not leave the root)
    await measure(
      "title",
      async () => (await app.js(`(__bh.menu.title(), 1)`), undefined),
      async () => {
        await app.click("[data-testid=title-continue]");
        await app.waitOptional(`!__bh.menu.state().title && !__bh.menu.state().entry`, 8_000);
      },
    );
    await measure(
      "bar-hidden",
      async () => (await app.js(`(__bh.mode.hideBar(true), 1)`), undefined),
      async () => void (await app.js(`(__bh.mode.hideBar(false), 1)`)),
    );
    // (H hides the interface — but flying, H is a flight key: keymap.ts « flying, these keys fly »; measured in the free
    //  camera, where it acts, then the ship mode taken back)
    await measure(
      "interface-hidden",
      async () => {
        // (flying the Ranger, ship mode: ⇧H — the system's layer, it flies nothing; H stays the RCS — PLAN-MENU-HAUT MH2,
        //  Sam's M7. Until MH2 the interface could not be hidden while a craft flew: H flew, btn-hide had no element)
        await app.press("KeyH", "H", { shift: true });
        await frames(4);
        return (await app.js<boolean>(`document.body.classList.contains("hide-ui")`)) ? undefined : "⇧H did not hide the interface";
      },
      async () => {
        if (await app.js<boolean>(`document.body.classList.contains("hide-ui")`)) await app.press("KeyH", "H", { shift: true });
      },
    );
    await measure(
      "telescope",
      async () => (await app.js(`(__bh.telescope.open(), 1)`), undefined),
      async () => void (await app.js(`(__bh.telescope.close(), 1)`)),
    );
    await measure(
      "replay",
      async () => {
        // (a tape first: a few seconds of flight)
        await app.waitOptional(`__bh.flight.replay.tape().seconds > 3`, 15_000);
        const r = await app.js<string | null>(
          `(() => { const r = __bh.flight.replay.open(); return typeof r === "string" ? r : null; })()`,
        );
        return r ?? undefined;
      },
      async () => void (await app.js(`(__bh.flight.replay.close(), 1)`)),
    );
    for (const [state, w, h] of [
      ["phone-upright", 390, 844],
      ["phone-side", 844, 390],
    ] as const) {
      await measure(
        state,
        async () => {
          await app.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
          await app.cdp.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true });
          await app.js(`(dispatchEvent(new Event("resize")), 1)`);
          return undefined;
        },
        async () => {
          await app.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
          await app.cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
          await app.js(`(dispatchEvent(new Event("resize")), 1)`);
        },
      );
    }
    // (the airport view last: it takes the free camera over the Earth — what it leaves behind measured after it)
    await measure(
      "airport",
      async () => {
        const r = await app.js<string>(`__bh.airport.start("LFPB").then(() => "", (e) => String(e))`);
        return r || undefined;
      },
      async () => void (await app.js(`(__bh.airport.stop(), 1)`)),
    );
    await measure("after-airport", none, none);
    for (const m of measures)
      console.log(
        `  ${m.state.padEnd(17)} ${m.family.padEnd(5)} bar ${m.bar ? "●" : "○"} handle ${m.handle ? (m.handleReach ? "●" : `◐ under ${m.handleOver}`) : "○"}${m.dimmed ? " dimmed" : ""} shown ${String(m.shown.length).padStart(2)} reachable ${String(m.reachable.length).padStart(2)} ⋯ ${String(m.more.length).padStart(2)}${m.refused ? `  REFUSED ${m.refused}` : ""}  menus ${JSON.stringify(m.menus)}  flags ${m.flags.filter((f) => !["has-topbar", "piloting"].includes(f)).join(" ")}`,
      );
    writeFileSync(`${OUT}/report.json`, JSON.stringify({ measures, errors: app.cdp.errors }, null, 1));
    await app.stepDone(`${measures.length} états mesurés, ${measures.filter((m) => m.refused).length} refusés`);
  }, 600_000);

  test("2. every state measured and left back to play; no JS error", async () => {
    await app.step("Chaque état mesuré et quitté");
    expect(measures.length).toBe(12);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("ok");
  });

  test("3. each state in its family, the family's rule held in the page (M4)", () => {
    const FAMILY: Record<string, string> = {
      play: "play",
      pause: "menu",
      settings: "menu",
      title: "full",
      "bar-hidden": "play",
      "interface-hidden": "play",
      telescope: "work",
      replay: "full",
      "phone-upright": "play",
      "phone-side": "play",
      airport: "full",
      "after-airport": "play",
    };
    const broken: string[] = [];
    for (const m of measures) {
      if (m.family !== FAMILY[m.state]) broken.push(`${m.state}: family ${m.family}, expected ${FAMILY[m.state]}`);
      if (m.family === "full" && (m.bar || !m.handle || !m.handleReach))
        broken.push(`${m.state}: full screen — bar ${m.bar}, handle ${m.handle}, reachable ${m.handleReach}`);
      if (m.state === "bar-hidden" && (m.bar || !m.handle || !m.handleReach))
        broken.push(`bar-hidden: bar ${m.bar}, handle ${m.handle}, reachable ${m.handleReach} (over it: ${m.handleOver})`);
      if (m.family === "menu" && (!m.dimmed || m.reachable.length))
        broken.push(`${m.state}: menu — dimmed ${m.dimmed}, ${m.reachable.length} reachable`);
      if (
        (m.family === "play" || m.family === "work") &&
        !["bar-hidden", "interface-hidden"].includes(m.state) &&
        !m.refused &&
        (m.dimmed || !m.bar || !m.reachable.length)
      )
        broken.push(`${m.state}: ${m.family} — bar ${m.bar}, dimmed ${m.dimmed}, ${m.reachable.length} reachable`);
    }
    expect(broken).toEqual([]);
  });

  test("4. a phone, upright or on its side: the bar on one row, inside the screen, every entry it shows reachable (M8)", () => {
    const phones = measures.filter((m) => m.state.startsWith("phone-"));
    expect(phones.length).toBe(2);
    const broken = phones
      .filter((m) => !m.barBox || m.barBox.h > 50 || m.barBox.left < 0 || m.barBox.right > m.barBox.vw)
      .map((m) => `${m.state}: ${JSON.stringify(m.barBox)}`);
    // (one row is not enough: an entry drawn past the bar's edge is clipped — shown, and no finger reaches it)
    for (const m of phones) {
      const box = m.barBox;
      const lost = m.shown.filter(
        (k) =>
          !m.reachable.includes(k) || (box && m.widths[k] && (m.widths[k]![0] < box.left || m.widths[k]![0] + m.widths[k]![1] > box.right)),
      );
      if (lost.length) broken.push(`${m.state}: not reachable ${lost.map((k) => `${k}@${m.widths[k]?.join("+")}`).join(" ")}`);
      // (what a phone's row gives up goes into ⋯, never out of reach: the date — its window has the warp too)
      if (!m.shown.includes("time-open") && !m.more.includes("time-open")) broken.push(`${m.state}: time-open neither on the bar nor in ⋯`);
    }
    console.log(
      `  phones: ${phones.map((m) => `${m.state} ${JSON.stringify(m.barBox)} shown ${m.shown.length} reachable ${m.reachable.length} ⋯ ${m.more.length}`).join(" · ")}`,
    );
    for (const m of phones) console.log(`  ${m.state} widths ${JSON.stringify(m.widths)}`);
    expect(broken).toEqual([]);
  });
});
