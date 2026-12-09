import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { assertInGame } from "./lib/ui";

// The settings' parity by the real call, in the real page (docs/PLAN-VERIFICATION-REELLE.md V9 — « la parité par appel réel dans
// la page ») — class: contract. Every row of the player's Settings, on every tab: changed by the REAL key (→ on the focused row,
// CDP), then given back by TARS's own tool (`set_settings`, the function the agent calls — __bh.tars.tools()), read each time by
// __bh (the settings) and by the open panel's row (its aria-valuetext, what a player and a screen reader see). Judged:
//   PV-1  what the row sets, TARS accepts as such: the value the key gave, sent back to set_settings, is taken unchanged;
//   PV-2  what TARS sets is the state: set_settings's value back is __bh's;
//   PV-3  the open panel shows what TARS set: the row's text back to its text before the key (no stale row under TARS).
// What it learns: passing, the three ways onto a setting meet on the same value in the page itself — not only in the unit tests'
// stand-in (tests/verify/settings-parity.test.ts PAR-1..4); failing, which row, which way, with the values.
// Done when: every enabled row of every tab probed — 0 JS error. Report: remote-results/settings-parity/report.json.
// Duration: ~2 min.

const OUT = "remote-results/settings-parity";

interface Row {
  tab: string;
  key: string;
  disabled: boolean;
  before: unknown;
  byKey: unknown;
  text0: string;
  textKey: string;
  tars?: unknown;
  back?: unknown;
  textBack?: string;
  issues: string[];
}

describe.skipIf(!E2E)("settings-parity: the Settings' rows, the real key, TARS's tool and __bh on one value", () => {
  let app: App;
  const rows: Row[] = [];

  const frames = (n = 2) =>
    app.js(
      `new Promise((r) => { let k = ${n}; const f = () => (--k <= 0 ? r(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
    );

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: false });
    app.steps(["Caméra libre sur la Terre", "Chaque ligne des Paramètres : touche, TARS, __bh"]);
    app.estimate(150);
    await app.step("Caméra libre sur la Terre");
    await app.waitFor("__bh.camera.piloting && !__bh.menu.state().entry", 60_000);
    await app.js(`__bh.mode.set("free")`);
    await app.waitFor(`document.body.dataset.mode === "free"`, 15_000);
    await assertInGame(app, "setup");
    await app.stepDone("caméra libre");
  }, 180_000);

  afterAll(() => {
    writeFileSync(`${OUT}/report.json`, JSON.stringify({ rows, errors: app?.cdp.errors ?? [] }, null, 1));
    // (kept with the proofs, as ui-walk's: the dashboard's Proofs view reads it — scripts/dashboard/behaviour.ts)
    if (rows.length)
      try {
        copyFileSync(`${OUT}/report.json`, "docs/progress/verification/settings-parity.json");
      } catch {}
    app?.close();
    stopServer();
  });

  test("every row of every tab: the key's value taken by TARS, TARS's value the state and the row (PV-1..3)", async () => {
    await app.step("Chaque ligne des Paramètres : touche, TARS, __bh");
    const opened = await app.js<{ ok: boolean; refused?: string }>(
      `(() => { const r = __bh.ui.open("player-settings"); return { ok: r.ok, refused: r.refused }; })()`,
    );
    expect(opened.refused).toBeUndefined();
    await app.waitFor(`!!document.querySelector("[data-testid=settings]")`, 10_000);
    const tabs = await app.js<string[]>(
      `[...document.querySelectorAll("[data-testid^=settings-tab-]")].map((b) => b.dataset.testid.slice("settings-tab-".length))`,
    );
    console.log(`  tabs: ${tabs.join(", ")}`);
    expect(tabs.length).toBeGreaterThan(2);
    const tarsSet = (key: string, value: unknown) =>
      app.js<{ set: Record<string, unknown>; errors?: string[] }>(`(async () => {
        const tool = __bh.tars.tools().find((t) => t.name === "set_settings");
        const r = await tool.run({ changes: [{ key: ${JSON.stringify(key)}, value: ${JSON.stringify(String(value))} }] }, new AbortController().signal);
        const o = r && r.result && r.result.set ? r.result : r;
        return { set: (o && o.set) || {}, errors: o && o.errors };
      })()`);
    const state = (key: string) => app.js<unknown>(`__bh.settings[${JSON.stringify(key)}]`);
    const rowSel = (key: string) => `[data-testid=settings] [data-key="${key}"]`;
    const text = (key: string) =>
      app.js<string>(`document.querySelector(${JSON.stringify(rowSel(key))})?.getAttribute("aria-valuetext") ?? "(absent)"`);
    let n = 0;
    for (const tab of tabs) {
      await app.click(`[data-testid=settings-tab-${tab}]`);
      await frames();
      const keys = await app.js<string[]>(
        `[...document.querySelectorAll("[data-testid=settings] [data-key]")].map((b) => b.dataset.key).filter((k) => !k.startsWith("@") && !k.startsWith("offline-"))`,
      );
      for (const key of keys) {
        await app.progress(`${++n} ${tab} › ${key}`);
        const disabled = await app.js<boolean>(
          `document.querySelector(${JSON.stringify(rowSel(key))})?.getAttribute("aria-disabled") === "true"`,
        );
        const before = await state(key);
        const text0 = await text(key);
        const r: Row = { tab, key, disabled, before, byKey: before, text0, textKey: text0, issues: [] };
        rows.push(r);
        if (disabled) continue;
        // (the real key on the focused row — a player's →)
        await app.js(`document.querySelector(${JSON.stringify(rowSel(key))})?.focus()`);
        await app.press("ArrowRight");
        await frames();
        // (a risky change asks to be kept: kept, the value now the player's)
        if (await app.js<boolean>(`!document.querySelector("[data-testid=settings-keep]")?.hidden`)) {
          await app.click("[data-testid=settings-keep-yes]");
          await frames();
        }
        r.byKey = await state(key);
        r.textKey = await text(key);
        // PV-1: what the key set, TARS takes as such
        const t1 = await tarsSet(key, r.byKey);
        r.tars = t1.set[key];
        if (t1.errors?.length) r.issues.push(`PV-1: TARS refused the key's value ${JSON.stringify(r.byKey)}: ${t1.errors.join("; ")}`);
        else if (JSON.stringify(t1.set[key]) !== JSON.stringify(r.byKey))
          r.issues.push(`PV-1: TARS took ${JSON.stringify(t1.set[key])} for the key's ${JSON.stringify(r.byKey)}`);
        // PV-2 and PV-3: TARS gives the value back — the state, and the open row, follow
        const t2 = await tarsSet(key, before);
        await frames();
        if (await app.js<boolean>(`!document.querySelector("[data-testid=settings-keep]")?.hidden`)) {
          await app.click("[data-testid=settings-keep-yes]");
          await frames();
        }
        r.back = await state(key);
        r.textBack = await text(key);
        if (t2.errors?.length) r.issues.push(`PV-2: TARS refused the value before ${JSON.stringify(before)}: ${t2.errors.join("; ")}`);
        else if (JSON.stringify(r.back) !== JSON.stringify(t2.set[key]))
          r.issues.push(`PV-2: TARS set ${JSON.stringify(t2.set[key])}, __bh reads ${JSON.stringify(r.back)}`);
        if (r.textBack !== text0) r.issues.push(`PV-3: the row shows « ${r.textBack} » after TARS, « ${text0} » before the key`);
      }
    }
    await app.shot(`${OUT}/settings.png`);
    const probed = rows.filter((r) => !r.disabled);
    const moved = probed.filter((r) => JSON.stringify(r.byKey) !== JSON.stringify(r.before));
    const bad = rows.filter((r) => r.issues.length);
    console.log(
      `  ${rows.length} rows on ${tabs.length} tabs, ${probed.length} probed (${moved.length} moved by the key), ${bad.length} with an issue` +
        bad.map((r) => `\n    ${r.tab} › ${r.key}: ${r.issues.join(" · ")}`).join(""),
    );
    await app.stepDone(`${probed.length} lignes, ${bad.length} écart(s)`);
    expect(probed.length).toBeGreaterThan(20);
    expect(bad.map((r) => `${r.tab} › ${r.key}: ${r.issues.join(" · ")}`)).toEqual([]);
    expect(app.cdp.errors).toEqual([]);
  }, 600_000);
});
