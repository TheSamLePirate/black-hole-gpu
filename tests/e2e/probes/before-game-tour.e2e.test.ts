import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "../lib/app";

// Every page before the game, pictured: the intro moment by moment, the title (loading, then over the live scene), each way to
// play's screen and its tabs, More…, the credits, the scene loading screen — on a desktop, a small window and a telephone. A
// tool to look at a change of the title (docs/MENUS.fr.md), its pictures under TOUR_DIR (remote-results/before-game by default),
// ONLY=intro,title,modes,more,settings,entry,small to do a part.
// Done when: every page of the parts asked is pictured, without an error of the page.
// Duration: ~3 min.

const DIR = process.env.TOUR_DIR ?? "remote-results/before-game";
const ONLY = (process.env.ONLY ?? "intro,title,modes,more,settings,entry,small").split(",");
const W = Number(process.env.TOUR_W ?? 1440);
const H = Number(process.env.TOUR_H ?? 900);
const LANG = (process.env.TOUR_LANG ?? "fr") as "fr" | "en";

describe.skipIf(!E2E)("the pages before the game", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ fullIntro: true, telemetry: false, width: W, height: H, lang: LANG });
    // (the focus drawn whether or not the window has it)
    await app.cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  const shot = async (name: string) => {
    const r = await app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "jpeg", quality: 88 });
    await Bun.write(`${DIR}/${name}.jpg`, Buffer.from(r.data, "base64"));
  };
  /** a page at the app, the graphics held `slow` s, the intro whole (or short); not waited for */
  const open = async (o: { full: boolean; slow?: number }) => {
    await app.js(o.full ? "(localStorage.removeItem('kerr.intro.seen'), true)" : "(localStorage.setItem('kerr.intro.seen','1'), true)");
    const origin = await app.js<number>("performance.timeOrigin");
    await app.cdp.send("Page.navigate", { url: `${app.url}?e2e=${Math.random()}${o.slow ? `#slowboot=${o.slow}` : ""}` });
    await app.waitFor(`performance.timeOrigin !== ${origin} && !!document.querySelector("#loading")`, 30_000);
  };
  const at = (ms: number) => app.waitFor(`performance.now() >= ${ms}`, 60_000);
  const screen = (id: string) => app.waitFor(`!!document.querySelector("[data-screen='${id}']")`, 5000);
  const click = (testid: string) => app.js(`(document.querySelector("[data-testid='${testid}']").click(), true)`);
  const back = async (id = "title") => {
    await app.press("Escape");
    await screen(id);
    await Bun.sleep(500);
  };

  test.skipIf(!ONLY.includes("intro"))(
    "the intro, moment by moment",
    async () => {
      await open({ full: true, slow: 22 });
      for (const ms of [500, 900, 1300, 1800, 2400, 2900, 3300, 3700, 4200, 4800, 5300, 5800, 6300, 6700, 7100, 7600, 9000]) {
        await at(ms);
        await shot(`intro-${String(ms).padStart(5, "0")}`);
      }
      await app.waitFor(`!document.querySelector("#loading")`, 90_000);
    },
    180_000,
  );

  test.skipIf(!ONLY.includes("title"))(
    "the title over the live scene",
    async () => {
      await app.waitFor(`!!document.querySelector("[data-testid=title]")`, 20_000);
      await Bun.sleep(1500);
      await shot("title-1");
      for (const [i, m] of ["plane", "drone", "ship", "free"].entries()) {
        if (!(await app.js(`!!document.querySelector("[data-testid=title-mode-${m}]")`))) continue;
        await app.js(`(document.querySelector("[data-testid=title-mode-${m}]").focus(), true)`);
        await Bun.sleep(700);
        await shot(`title-${i + 2}-${m}`);
      }
    },
    120_000,
  );

  test.skipIf(!ONLY.includes("modes"))(
    "each way to play",
    async () => {
      await app.waitFor(`!!document.querySelector("[data-testid=title]")`, 20_000);
      for (const m of ["foot", "plane", "drone", "ship", "free", "airport"]) {
        if (!(await app.js(`!!document.querySelector("[data-testid=title-mode-${m}]")`))) continue;
        await click(`title-mode-${m}`);
        await screen(`mode:${m}`);
        await Bun.sleep(900);
        const tabs = await app.js<number>(`document.querySelectorAll("[data-screen='mode:${m}'] .tt-tab").length`);
        await shot(`mode-${m}-1`);
        for (let i = 2; i <= tabs; i++) {
          await app.press("KeyE", "e");
          await Bun.sleep(700);
          await shot(`mode-${m}-${i}`);
        }
        await back();
      }
    },
    180_000,
  );

  test.skipIf(!ONLY.includes("more"))(
    "More…, the credits",
    async () => {
      await click("title-more");
      await Bun.sleep(900);
      await shot("more-1");
      await app.js(`(document.querySelector("[data-testid*=credits]")?.click(), true)`);
      await Bun.sleep(2500);
      await shot("credits-1");
      await Bun.sleep(5000);
      await shot("credits-2");
      await app.press("Escape");
      await Bun.sleep(700);
      await app.press("Escape");
      await screen("title");
    },
    60_000,
  );

  test.skipIf(!ONLY.includes("settings"))(
    "the settings, from the title",
    async () => {
      await click("title-settings");
      await Bun.sleep(1200);
      await shot("settings-1");
      await app.press("KeyE", "e");
      await Bun.sleep(700);
      await shot("settings-2");
      await app.press("Escape");
      await screen("title");
      await Bun.sleep(900);
      await shot("settings-back");
    },
    60_000,
  );

  test.skipIf(!ONLY.includes("entry"))(
    "the way in: the loading screen",
    async () => {
      await app.js("(__bh.entry.compile(6000), true)");
      await click("title-mode-ship");
      await screen("mode:ship");
      await Bun.sleep(600);
      await click("title-ship-dest-earth-orbit");
      await Bun.sleep(300);
      await shot("entry-1");
      await app.waitOptional(`!!document.querySelector("[data-testid=entry-loading]")`, 6000);
      await Bun.sleep(1500);
      await shot("entry-2");
      await app.waitFor(`!__bh.entry.busy`, 100_000);
      await shot("entry-3");
    },
    180_000,
  );

  test.skipIf(!ONLY.includes("small"))(
    "a small window, a telephone",
    async () => {
      for (const [name, width, height, mobile] of [
        ["small", 1024, 640, false],
        ["phone", 390, 844, true],
        ["phone-wide", 844, 390, true],
        ["wide", 2560, 1080, false],
      ] as const) {
        await app.cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
        await open({ full: false, slow: 8 });
        await at(3200);
        await shot(`${name}-title-loading`);
        await app.waitFor(`!document.querySelector("#loading")`, 90_000);
        await Bun.sleep(600);
        await shot(`${name}-title`);
        for (const m of ["plane", "ship"]) {
          await click(`title-mode-${m}`);
          await screen(`mode:${m}`);
          await Bun.sleep(800);
          await shot(`${name}-${m}`);
          await back();
        }
      }
      expect(app.cdp.errors).toEqual([]);
    },
    400_000,
  );
});
