import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { CURRENT_UI_GRAPH } from "../../src/ui/graph/current";
import { App, E2E, stopServer } from "./lib/app";
import { stopRender } from "./lib/render-chip";
import { assertInGame, menusUp } from "./lib/ui";

// The top bar measured in the real page (docs/PLAN-VERIFICATION-REELLE.md, V10 lot 5) — class: contract. Sam, 9 Dec 2026: the
// verification is the groundwork to reorganise the menus, the top bar first. The UI graph declares the bar by hand
// (src/ui/graph/current.ts CURRENT_UI_GRAPH.topbar: each entry's slot, the modes it shows in, the surface it opens); nothing
// held it to the page. Here, with the Ranger (Artemis) then the F-35, in each mode (F1–F4) and at two widths (1440, 1024 px):
// every entry the bar really shows, in the bar or in its ⋯ menu; then each one clicked for real (CDP, through ⋯ when it is
// there): what it opens (the __bh.ui surfaces, the WindowManager's windows, the body's flags), the layer it opens at, whether
// the real Escape closes it, whether a second click does, what stays open. Compared with the declared graph: entries the page
// shows and the graph does not know, entries declared and absent, modes, surfaces.
// What it learns: passing, the measured map (remote-results/topbar-map/report.json, copied to
// docs/progress/verification/topbar-map.json) is complete and the bar's entries open and close cleanly; failing, which entry
// leaves something open, or opens nothing the graph says it opens.
// Done when: 2 crafts × 4 modes × 2 widths inventoried, every clickable entry clicked once per craft and mode — 0 JS error.
// Duration: 15 to 20 min on kerr-mini. One entry alone, one craft (~2 min):
//   TOPBAR_ONLY=topbar-capture bun run e2e topbar-map -t "1. the Ranger"

const OUT = "remote-results/topbar-map";
const ONLY = process.env.TOPBAR_ONLY;
const WIDTHS = [1440, 1024] as const;
const MODES = ["ship", "foot", "free", "photo"] as const;

interface Item {
  key: string;
  id: string;
  testid: string;
  sel: string | null;
  label: string;
  group: string;
  inMore: boolean;
  /** the named menu that holds it (PLAN-MENU-HAUT MH3: topbar-menu-world, topbar-menu-image), "" for ⋯ */
  menu: string;
  shown: boolean;
}
interface Effect {
  key: string;
  craft: string;
  mode: string;
  opened: string[];
  windows: string[];
  flags: string[];
  actions: string[];
  z: number | null;
  escCloses: boolean | null;
  /** its button still under the pointer while what it opened is open (null: it opened nothing) */
  reachable: boolean | null;
  clickCloses: boolean | null;
  /** it began an offline render (the capture): waited for its end [s] */
  render?: number;
  left: string[];
  error?: string;
  /** (Sam's M6, PLAN-MENU-HAUT MH3) in a named menu, not offered now — it cannot serve here: absent from its menu, not clicked */
  notOffered?: boolean;
}

/** The page's helpers: the bar's inventory, a snapshot of what is open, a surface's real z. */
const HELPERS = `(() => {
  const groupOf = (el) => {
    for (let n = el; n && n.id !== "topbar"; n = n.parentElement)
      if (n.classList && n.classList.contains("tb-group")) return [...n.classList].filter((c) => c !== "tb-group").join(" ");
    return el.closest(".tb-menu") ? "more" : "bar";
  };
  const labelOf = (el) => (el.getAttribute("aria-label") || el.dataset.tip || el.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 80);
  window.__tb = {
    items: () => {
      const out = [];
      // (the buttons, and the read-only pieces — the ship's clocks, tb-clock-* —: every element of the bar)
      for (const el of document.querySelectorAll("#topbar button, #topbar [role=button], #topbar [id^=tb-clock-]")) {
        const key = el.dataset.testid || el.id || (el.dataset.action ? "action:" + el.dataset.action : "");
        if (!key) continue;
        const r = el.getBoundingClientRect();
        // (tb-off: not this mode's — topbar.ts setMode —; tb-over: in the ⋯ menu — topbar.ts fit)
        const off = el.classList.contains("tb-off") || !!el.closest(".tb-off");
        const visible = r.width > 0 && r.height > 0 && !el.closest("[hidden]") && getComputedStyle(el).visibility !== "hidden";
        // (in ⋯ itself or inside a piece that went there — the craft's chooser, a box around its button: MH5)
        const over = off ? null : el.closest("#topbar .tb-over");
        const inMore = !!over;
        out.push({ key, id: el.id || "", testid: el.dataset.testid || "",
          sel: el.id ? "#" + CSS.escape(el.id) : el.dataset.testid ? '[data-testid="' + el.dataset.testid + '"]' : null,
          label: labelOf(el), group: groupOf(el), inMore, menu: inMore ? over.dataset.inMenu || "" : "", shown: !off && (visible || inMore) });
      }
      return out;
    },
    snap: () => ({
      open: __bh.ui.state().openSurfaces,
      wins: __bh.ui.wm.state().filter((w) => w.open).map((w) => w.id),
      flags: [...document.body.classList],
      trace: __bh.ui.trace().length,
      esc: __bh.ui.escape(),
    }),
    actionsSince: (n) => __bh.ui.trace().slice(n).map((e) => e.id + (e.ok ? "" : "✗")),
    // (the button under the pointer at its centre — or, in ⋯, the ⋯ button —: a player can click it again)
    reachable: (sel) => {
      let el = document.querySelector(sel);
      if (!el) return false;
      if (el.closest("#topbar .tb-over")) el = document.querySelector("[data-testid=topbar-more]");
      const b = el.getBoundingClientRect();
      const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return !!top && (top === el || el.contains(top));
    },
    frames: (n = 3) => new Promise((r) => { const f = () => (--n <= 0 ? r(true) : requestAnimationFrame(f)); requestAnimationFrame(f); }),
  };
  return true;
})()`;

interface Snap {
  open: string[];
  wins: string[];
  flags: string[];
  trace: number;
  esc: { layer: number; front: boolean; id: string | null }[];
}

/**
 * What this map found in the game and keeps as findings for Sam's reorganisation questions (9 Dec 2026), not failures:
 * each one a rule of the layers or of the surfaces to decide, listed with what was measured.
 * (render-held — the capture kept the page in its offline render after its box was closed by Escape, the only way out the
 *  box opened again and its Close — was one until PLAN-MENU-HAUT MH2, Sam's M5: the box closed, a converged capture ends
 *  by itself, a render still running keeps its chip in the bar. A render still holding the page once the box is closed and
 *  the capture converged is now an error of this test — tests/e2e/topbar-capture.e2e.test.ts proves the chip itself.)
 * (more-under-window — the ⋯ menu at z 45 inside the windows' band 40–49, an entry under a window in front — was one until
 *  PLAN-MENU-HAUT MH1, Sam's M3: the bar's menus now over every window (ui/layers.ts). An entry of ⋯ not clickable is now
 *  an error of this test.)
 */
const FINDINGS: Record<string, (e: { left: string[]; error?: string }) => boolean> = {};
const findingsOf = (e: { left: string[]; error?: string }) => Object.keys(FINDINGS).filter((k) => FINDINGS[k]!(e));

/** The entries that cycle through states, and how many: clicked round. */
const CYCLES: Record<string, number> = { "tb-density": 3, "time-record": 2 };

/** The entries not clicked: the modes' tabs (the mode loop changes them), the bar's own hide, the ⋯ button itself. */
const NOT_CLICKED = /^(mode-|topbar-hide$|topbar-more$|topbar-menu-|topbar-handle$|btn-photo$)/;

describe.skipIf(!E2E)("topbar-map: the top bar measured in the real page, every mode, two widths, two crafts", () => {
  let app: App;
  const inventory: { craft: string; mode: string; width: number; refused?: string; items: Item[] }[] = [];
  const effects: Effect[] = [];
  const snap = () => app.js<Snap>("__tb.snap()");
  const frames = (n = 3) => app.js(`__tb.frames(${n})`);
  let base: Snap;

  /** Back to the baseline: Escape while the stack has entries (5 at most), then what is still open closed by the API. */
  async function clean(after: string): Promise<string[]> {
    const held: string[] = [];
    // (the bar's « Hide the interface » — Sam's M7 — hides the bar too: brought back by its key, ⇧H, as a player would)
    if (await app.js<boolean>(`document.body.classList.contains("hide-ui")`)) {
      await app.press("KeyH", "H", { shift: true });
      await frames();
      if (await app.js<boolean>(`document.body.classList.contains("hide-ui")`)) held.push("hide-ui:stuck");
    }
    for (let i = 0; i < 5; i++) {
      const s = await snap();
      if (!s.esc.length) break;
      await app.press("Escape");
      await frames();
    }
    // (Sam's M5: the box closed, a converged capture ends by itself — its PNG saved —; a render still running keeps its
    //  chip in the bar, stopped by its ✕ as a player would. Still holding the page with no chip: an error)
    if (await app.js<boolean>(`document.body.classList.contains("offline")`)) {
      await app.waitOptional(`!document.body.classList.contains("offline")`, 5_000);
      if (await app.js<boolean>(`document.body.classList.contains("offline")`)) {
        const chip = await app.js<boolean>(`!document.querySelector("#tb-render-open")?.parentElement?.hidden`);
        held.push(chip ? "render:running (chip)" : "render:held");
        // (what the render said then — converged or not, the chip's words: seen twice on 9 Dec, F-35 and A320 ship, not
        //  reproduced by topbar-capture's F-35, which resumed 0.5 s after Escape)
        console.log(
          `  render still on 5 s after Escape (${after}): ${JSON.stringify(await app.js(`({ done: !!__bh.renderer.offlineState?.done, progress: __bh.renderer.offlineState?.progress ?? null, chip: document.querySelector("#tb-render-open")?.textContent ?? "" })`))}`,
        );
        if (chip) console.log(`  render ${await stopRender(app)} (${after})`);
        await app.waitOptional(`!document.body.classList.contains("offline")`, 5_000);
      }
    }
    // (a surface that leaves by a transition — the scenes' backdrop — given its time)
    const was = JSON.stringify(base.open);
    await app.waitOptional(`__tb.snap().open.every((x) => ${was}.includes(x))`, 1_500);
    let s = await snap();
    for (const id of s.open.filter((x) => !base.open.includes(x))) await app.js(`__bh.ui.close(${JSON.stringify(id)})`);
    await frames();
    await app.waitOptional(`__tb.snap().open.every((x) => ${was}.includes(x))`, 1_500);
    if (await app.js<boolean>(`!!__bh.menu.state().pause`)) {
      await app.press("Escape");
      await frames();
    }
    s = await snap();
    const up = await menusUp(app);
    if (up.length) {
      await app.shot(`${OUT}/menu-left-after-${after.replace(/[^a-z0-9-]/gi, "_")}.png`);
      throw new Error(`after ${after}: ${up.join(", ")} left up (shot menu-left-after-…)`);
    }
    return [
      ...held,
      ...s.open.filter((x) => !base.open.includes(x)),
      ...s.wins.filter((x) => !base.wins.includes(x)).map((w) => `win:${w}`),
    ];
  }

  async function setMode(m: string): Promise<string | undefined> {
    const r = await app.js<{ ok?: boolean; refused?: string } | string | null>(`__bh.mode.set(${JSON.stringify(m)})`);
    const ok = await app.waitOptional(`document.body.dataset.mode === ${JSON.stringify(m)}`, 8_000);
    if (ok === null) return typeof r === "string" ? r : ((r as { refused?: string } | null)?.refused ?? "the mode did not change");
    await frames(4);
    return undefined;
  }

  async function width(w: number) {
    await app.cdp.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
    await app.js(`(dispatchEvent(new Event("resize")), 1)`);
    await frames(6);
  }

  async function probeCraft(craft: string) {
    const seen = new Set<string>();
    for (const mode of MODES) {
      await app.progress(`${craft} · ${mode}`);
      const refused = await setMode(mode);
      for (const w of WIDTHS) {
        await width(w);
        const items = refused ? [] : await app.js<Item[]>("__tb.items()");
        inventory.push({ craft, mode, width: w, refused, items });
        if (!refused) await app.shot(`${OUT}/${craft}-${mode}-${w}.png`);
      }
      if (refused) continue;
      await width(1440);
      await assertInGame(app, `${craft} ${mode}`);
      base = await snap();
      for (const it of (await app.js<Item[]>("__tb.items()")).filter((i) => i.shown && i.sel && !NOT_CLICKED.test(i.key))) {
        const tag = `${craft}/${mode}/${it.key}`;
        if (seen.has(`${mode}:${it.key}`) || (ONLY && it.key !== ONLY)) continue;
        seen.add(`${mode}:${it.key}`);
        await app.progress(tag);
        const e: Effect = {
          key: it.key,
          craft,
          mode,
          opened: [],
          windows: [],
          flags: [],
          actions: [],
          z: null,
          escCloses: null,
          reachable: null,
          clickCloses: null,
          left: [],
        };
        try {
          const b = await snap();
          await app.click(it.sel!);
          await frames(4);
          // (a cycle — the HUD's density, full · minimal · clean, kept in the browser; the HUD's kind —: clicked round to
          //  where it was, what its first click did measured first)
          const cycle = CYCLES[it.key];
          if (cycle) {
            const a0 = await snap();
            e.windows = a0.wins.filter((x) => !b.wins.includes(x));
            e.opened = a0.open.filter((x) => !b.open.includes(x));
            e.actions = [`cycle of ${cycle}`];
            for (let k = 1; k < cycle; k++) {
              await app.click(it.sel!);
              await frames(4);
            }
            e.left = await clean(tag);
            effects.push(e);
            continue;
          }
          // (the capture: an offline render begun — waited for to converge, as a player would, 60 s at most)
          if (await app.js<boolean>(`document.body.classList.contains("offline")`)) {
            const t0 = performance.now();
            await app.waitOptional(`!!__bh.renderer.offlineState?.done`, 60_000);
            e.render = Math.round((performance.now() - t0) / 100) / 10;
          }
          const a = await snap();
          e.opened = a.open.filter((x) => !b.open.includes(x));
          e.windows = a.wins.filter((x) => !b.wins.includes(x));
          e.flags = [
            ...a.flags.filter((x) => !b.flags.includes(x)).map((x) => `+${x}`),
            ...b.flags.filter((x) => !a.flags.includes(x)).map((x) => `-${x}`),
          ];
          e.actions = await app.js<string[]>(`__tb.actionsSince(${b.trace})`);
          const own = a.esc.length > b.esc.length ? a.esc[a.esc.length - 1] : undefined;
          e.z = own ? own.layer : null;
          if (e.opened.length || e.windows.length) {
            await app.shot(`${OUT}/open-${craft}-${mode}-${it.key.replace(/[^a-z0-9-]/gi, "_")}.png`);
            e.reachable = await app.js<boolean>(`__tb.reachable(${JSON.stringify(it.sel)})`);
            await app.press("Escape");
            await frames(4);
            // (a surface that leaves by a transition — the scenes' backdrop — given its time)
            await app.waitOptional(
              `(() => { const s = __tb.snap(); return ${JSON.stringify(e.opened)}.every((x) => !s.open.includes(x)); })()`,
              1_500,
            );
            const c = await snap();
            e.escCloses = e.opened.every((x) => !c.open.includes(x)) && e.windows.every((x) => !c.wins.includes(x));
            // (its button clicked while what it opened is open — when the player can reach it —: a toggle closes it)
            if (e.escCloses) {
              await app.click(it.sel!);
              await frames(4);
            }
            if (await app.js<boolean>(`__tb.reachable(${JSON.stringify(it.sel)})`)) {
              await app.click(it.sel!);
              await frames(4);
              await app.waitOptional(
                `(() => { const s = __tb.snap(); return ${JSON.stringify(e.opened)}.every((x) => !s.open.includes(x)); })()`,
                1_500,
              );
              const d = await snap();
              e.clickCloses = e.opened.every((x) => !d.open.includes(x)) && e.windows.every((x) => !d.wins.includes(x));
            }
          } else if (e.flags.length) {
            // (a toggle on the body — the sound, the tripod —: clicked again, put back)
            await app.click(it.sel!).catch(() => {});
            await frames(4);
          }
        } catch (err) {
          // (an entry of a named menu that cannot serve now is not in it — Sam's M6 —: the menu opened, the entry absent)
          if (/\.tb-menu \[data-action=.*is not clickable: \(absent\)/.test(String(err)) && it.menu) e.notOffered = true;
          else e.error = String(err).slice(0, 200);
        }
        e.left = await clean(tag);
        effects.push(e);
      }
    }
  }

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: false });
    app.steps([
      "Artemis (Ranger) en jeu",
      "Ranger : 4 modes × 2 largeurs, chaque entrée cliquée",
      "F-35 : idem",
      "A320 : idem",
      "Écart au graphe déclaré",
    ]);
    app.estimate(240);
    await app.step("Artemis (Ranger) en jeu");
    await app.waitFor("__bh.camera.piloting && !__bh.menu.state().entry", 60_000);
    await app.js(HELPERS);
    await assertInGame(app, "setup");
    await app.shot(`${OUT}/setup.png`);
    await app.stepDone(`en jeu, ${await app.js<string>("__bh.fleet.active")}`);
  }, 180_000);

  afterAll(() => {
    writeFileSync(`${OUT}/report.json`, JSON.stringify({ inventory, effects, errors: app?.cdp.errors ?? [] }, null, 1));
    app?.close();
    stopServer();
  });

  test("1. the Ranger: every mode, two widths, every entry clicked", async () => {
    await app.step("Ranger : 4 modes × 2 largeurs, chaque entrée cliquée");
    await probeCraft(await app.js<string>("__bh.fleet.active"));
    await app.stepDone(`${effects.length} entrées cliquées`);
  }, 1_200_000);

  test("2. the F-35: the same", async () => {
    await app.step("F-35 : idem");
    await setMode("ship");
    await app.js(`__bh.settings.vessel = "f35"`);
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await frames(10);
    const n = effects.length;
    await probeCraft("f35");
    await app.stepDone(`${effects.length - n} entrées cliquées`);
  }, 1_200_000);

  test("2b. the A320: the same", async () => {
    await app.step("A320 : idem");
    await setMode("ship");
    await app.js(`__bh.settings.vessel = "a320"`);
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    await frames(10);
    const n = effects.length;
    await probeCraft("a320");
    await app.stepDone(`${effects.length - n} entrées cliquées`);
  }, 1_200_000);

  test("3. against the declared graph; every entry closes what it opened", async () => {
    await app.step("Écart au graphe déclaré");
    // (the graph names an entry by its element's id or its testid — both looked for)
    const declared = new Map(CURRENT_UI_GRAPH.topbar.map((t) => [t.domId, t]));
    const all = inventory.flatMap((i) => i.items);
    const declOf = (x: { key: string; id: string; testid: string }) => declared.get(x.id) ?? declared.get(x.testid) ?? declared.get(x.key);
    const matches = (x: Item, domId: string) => x.id === domId || x.testid === domId || x.key === domId;
    const notDeclared = [...new Set(all.filter((x) => x.shown && !declOf(x) && !/^mode-/.test(x.key)).map((x) => x.key))];
    const absent = [...declared.keys()].filter((k) => !all.some((x) => x.shown && matches(x, k)));
    const modeGaps: string[] = [];
    for (const [k, d] of declared) {
      const shownIn = new Set(inventory.filter((i) => i.items.some((x) => matches(x, k) && x.shown)).map((i) => i.mode));
      for (const m of MODES) {
        const decl = (d.shownInModes as readonly string[]).includes(m);
        if (decl !== shownIn.has(m))
          modeGaps.push(`${k} ${m}: declared ${decl ? "shown" : "hidden"}, measured ${shownIn.has(m) ? "shown" : "hidden"}`);
      }
    }
    const itemOf = (key: string) => all.find((x) => x.key === key)!;
    const surfaceGaps = effects
      .filter((e) => {
        const d = declOf(itemOf(e.key));
        return d?.opensSurface ? !e.opened.includes(d.opensSurface) : e.opened.length > 0;
      })
      .map(
        (e) =>
          `${e.craft}/${e.mode}/${e.key}: declared ${declOf(itemOf(e.key))?.opensSurface ?? "nothing"}, opened [${e.opened}] wins [${e.windows}]`,
      );
    console.log(
      `  inventories: ${inventory.length} (${
        inventory
          .filter((i) => i.refused)
          .map((i) => `${i.craft}/${i.mode}: ${i.refused}`)
          .join("; ") || "none refused"
      })`,
    );
    for (const i of inventory.filter((x) => !x.refused))
      console.log(
        `  ${i.craft}/${i.mode}/${i.width}: ${i.items.filter((x) => x.shown && !x.inMore).length} in the bar, ${i.items.filter((x) => x.inMore).length} in ⋯`,
      );
    for (const e of effects)
      console.log(
        `  ${e.craft}/${e.mode}/${e.key.padEnd(24)} opens [${[...e.opened, ...e.windows.map((w) => `win:${w}`)].join(", ")}]${e.flags.length ? ` flags ${e.flags}` : ""}${e.render !== undefined ? ` render ${e.render} s` : ""} z ${e.z ?? "-"} esc ${e.escCloses ?? "-"} reachable ${e.reachable ?? "-"} click ${e.clickCloses ?? "-"}${e.left.length ? `  LEFT ${e.left}` : ""}${e.error ? `  ERROR ${e.error}` : ""}`,
      );
    console.log(`  not declared: ${notDeclared.join(", ") || "none"}`);
    console.log(`  declared, never shown: ${absent.join(", ") || "none"}`);
    console.log(`  modes differing: ${modeGaps.length}\n    ${modeGaps.join("\n    ")}`);
    console.log(`  surfaces differing: ${surfaceGaps.length}\n    ${surfaceGaps.join("\n    ")}`);
    writeFileSync(`${OUT}/gaps.json`, JSON.stringify({ notDeclared, absent, modeGaps, surfaceGaps }, null, 1));
    // (the hard rules of this first measure: an entry leaves nothing open behind it and raises no error; the gaps to the
    //  declared graph are the map's findings, reported — the graph is corrected from them in the same lot)
    const found = effects.flatMap((e) => findingsOf(e).map((f) => `${f}: ${e.craft}/${e.mode}/${e.key}`));
    console.log(`  findings (kept for Sam): ${found.length}\n    ${found.join("\n    ")}`);
    const other = (e: Effect) => ({
      // (a capture not converged in its 60 s, its chip in the bar — M5 as designed —: not a leftover)
      left: e.left.filter((x) => x !== "render:running (chip)"),
      error: e.error,
    });
    expect(
      effects
        .map((e) => ({ e, o: other(e) }))
        .filter(({ o }) => o.left.length || o.error)
        .map(({ e, o }) => `${e.craft}/${e.mode}/${e.key}: ${o.left} ${o.error ?? ""}`),
    ).toEqual([]);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone(
      `${notDeclared.length} non déclarées, ${absent.length} absentes, ${modeGaps.length} écarts de mode, ${surfaceGaps.length} de surface`,
    );
  }, 120_000);
});
